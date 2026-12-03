// The async database API (docs/plans/zero-downtime-deploys.md section 4, PR 2b; docs/decisions.md "Zero-downtime
// deploys: the async database API (3 Dec 2026)"). It sits beside the synchronous `q`/`tx` of server/db.js, which keep
// working for every existing call site until the codemod (PRs 2c and 2d) moves them here; then `q`/`tx` go and these
// take their names. server/db.js builds it over the SQLite adapter (server/db/sqlite.js) and exports it as `qa`/`txa`.
//
//   await qa.get(sql, ...params)    first row or undefined
//   await qa.all(sql, ...params)    every row
//   await qa.run(sql, ...params)    { changes, lastInsertRowid }
//   await txa(async () => { ... })  a transaction: commits when the function's promise resolves, rolls back and
//                                   rethrows when it rejects (or throws); resolves to the function's value
//
// Every promise must be awaited (or returned, or handed to Promise.all/allSettled/race/any that is): an unawaited one
// can fail unseen, or run after its transaction ended. scripts/check-awaits.js fails `npm test` when one isn't.
//
// Semantics (the same on both drivers unless said otherwise)
// - The transaction context is carried by AsyncLocalStorage: any `qa`/`txa` call made, however deep, from code awaited
//   inside the function uses the transaction (on Postgres, its checked-out client), and so does work it starts (a
//   timer, a callback) while it is open. A promise left running after the transaction ended (a fire-and-forget) no
//   longer belongs to it: its queries run as if outside any transaction.
// - Nested `txa` is a SAVEPOINT: its throw rolls back only its own work (and rejects into the parent, which may catch
//   it and go on). Nested transactions of one parent run one at a time, and the parent's own writes wait for a running
//   child, so a write never lands in a sibling's savepoint.
// - SQLite (one connection, synchronous driver): top-level async transactions are serialised by a promise-chained lock
//   and open with BEGIN IMMEDIATE, so two never interleave. A write through `qa` outside any transaction (a statement
//   that isn't readonly) waits for the open transaction to finish, then autocommits, so it can't be swept into another
//   request's transaction or its rollback. A read through `qa` outside a transaction doesn't wait: it runs at once on
//   the shared connection, so while a transaction is open it can see that transaction's uncommitted rows (Postgres
//   would show only committed ones). Inside the transaction the old sync `q`/`tx` are fine (same connection; a sync `tx`
//   becomes a savepoint). Outside it, a sync write or sync `tx` while an async transaction is open would join that
//   transaction on SQLite, so server/db.js asks `syncWrite()` first: it throws in development and tests, and logs a
//   warning in production. Keep a transaction's body to database work: awaiting the network or a timer inside one
//   holds every other async write back, and gives sync code from elsewhere a turn on the open connection.
// - Postgres mapping (server/db/pg.js, PR 3): `qa` outside a transaction takes any pool client; `txa` checks one out,
//   BEGIN (READ COMMITTED), the context holds that client, COMMIT/ROLLBACK and release it; nested is SAVEPOINT on the
//   same client. No global lock: concurrent transactions run in parallel and rows lock as they're written, so a
//   read-modify-write needs an atomic UPDATE, an upsert or SELECT ... FOR UPDATE inside the transaction (the race audit,
//   PR 2e). BEGIN IMMEDIATE has no equivalent and isn't needed. `run` returns { changes: rowCount }; `?` placeholders
//   become $1..$n in the adapter. syncWrite() goes away with the sync API.

import { AsyncLocalStorage } from 'node:async_hooks';

/** A promise-chained lock: `const release = await lock(); try { ... } finally { release(); }`. Waiters go in order. */
export function makeLock() {
  let tail = Promise.resolve();
  return () => {
    let release;
    const held = new Promise(r => { release = r; });
    const ready = tail.then(() => release);
    tail = tail.then(() => held);
    return ready;
  };
}

/** The async API over a driver adapter. strict: a sync write during an async transaction throws (else `warn`). */
export function asyncDb(adapter, { strict = true, warn = () => {} } = {}) {
  const als = new AsyncLocalStorage();
  const lock = makeLock();
  let open = null; // the open top-level transaction's context
  let seq = 0;
  const live = () => { const c = als.getStore(); return c && !c.done ? c : null; };

  async function exec(kind, sql, params) {
    const c = live();
    if (c) {
      if (!c.child || adapter.readonly(sql)) return adapter[kind](sql, params);
      const release = await c.lock();
      try { return adapter[kind](sql, params); } finally { release(); }
    }
    if (!open || adapter.readonly(sql)) return adapter[kind](sql, params);
    const release = await lock();
    try { return adapter[kind](sql, params); } finally { release(); }
  }

  async function tx(fn) {
    const parent = live();
    if (parent) {
      const release = await parent.lock();
      const ctx = { root: parent.root, lock: makeLock(), child: false, done: false };
      const name = `brb_async_sp${++seq}`;
      parent.child = true;
      try {
        adapter.savepoint(name);
        try { const r = await als.run(ctx, fn); adapter.release(name); return r; }
        catch (e) { adapter.rollbackTo(name); throw e; }
      } finally { ctx.done = true; parent.child = false; release(); }
    }
    const release = await lock();
    const ctx = { lock: makeLock(), child: false, done: false };
    ctx.root = ctx;
    try {
      adapter.begin();
      open = ctx;
      try { const r = await als.run(ctx, fn); adapter.commit(); return r; }
      catch (e) { adapter.rollback(); throw e; }
    } finally { ctx.done = true; if (open === ctx) open = null; release(); }
  }

  /** Called by the sync API before a write (stmt: a prepared statement, or none for a sync `tx`). */
  function syncWrite(stmt) {
    if (!open || (stmt && stmt.readonly)) return;
    const c = live();
    if (c && c.root === open) return;
    const msg = 'A synchronous database write ran while an async transaction was open: on SQLite it would join that transaction. Await the async API (qa/txa) instead (docs/decisions.md "Zero-downtime deploys: the async database API").';
    if (strict) throw new Error(msg);
    warn(msg);
  }

  return {
    q: {
      get: (sql, ...p) => exec('get', sql, p),
      all: (sql, ...p) => exec('all', sql, p),
      run: (sql, ...p) => exec('run', sql, p),
    },
    tx,
    syncWrite,
    /** True inside a live async transaction (for tests and asserts). */
    inTx: () => !!live(),
  };
}
