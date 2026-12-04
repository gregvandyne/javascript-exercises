// The database API (docs/plans/zero-downtime-deploys.md section 4; docs/decisions.md "Zero-downtime deploys: the async
// database API (3 Dec 2026)" and "Zero-downtime deploys: every call async (4 Dec 2026)"). server/db.js builds it over
// the SQLite adapter (server/db/sqlite.js) and exports it as `q`/`tx`; Postgres (server/db/pg.js, PR 3) is the same API.
//
//   await q.get(sql, ...params)    first row or undefined
//   await q.all(sql, ...params)    every row
//   await q.run(sql, ...params)    { changes, lastInsertRowid }
//   await tx(async () => { ... })  a transaction: commits when the function's promise resolves, rolls back and
//                                  rethrows when it rejects (or throws); resolves to the function's value
//
// Every promise must be awaited (or returned, or handed to Promise.all/allSettled/race/any that is): an unawaited one
// can fail unseen, or run after its transaction ended. scripts/check-awaits.js fails `npm test` when one isn't.
//
// Semantics (the same on both drivers unless said otherwise)
// - The transaction context is carried by AsyncLocalStorage: any `q`/`tx` call made, however deep, from code awaited
//   inside the function uses the transaction (on Postgres, its checked-out client), and so does work it starts (a
//   timer, a callback) while it is open. A promise left running after the transaction ended (a fire-and-forget) no
//   longer belongs to it: its queries run as if outside any transaction.
// - Nested `tx` is a SAVEPOINT: its throw rolls back only its own work (and rejects into the parent, which may catch
//   it and go on). Nested transactions of one parent run one at a time, and the parent's own writes wait for a running
//   child, so a write never lands in a sibling's savepoint.
// - SQLite (one connection, synchronous driver): top-level transactions are serialised by a promise-chained lock, in
//   call order, and open with BEGIN IMMEDIATE, so two never interleave. A write through `q` outside any transaction (a
//   statement that isn't readonly) waits for the open transaction to finish, then autocommits, so it can't be swept
//   into another request's transaction or its rollback. A read through `q` outside a transaction doesn't wait: it runs
//   at once on the shared connection, so while a transaction is open it can see that transaction's uncommitted rows
//   (Postgres would show only committed ones). Keep a transaction's body to database work: awaiting the network or a
//   timer inside one holds every other write back. The raw handle (`db` in server/db.js) is only for the SQLite-only
//   code at import (migrate()) and SQLite's own statistics: a write through it would skip the lock.
// - Postgres mapping (server/db/pg.js, PR 3): `q` outside a transaction takes any pool client; `tx` checks one out,
//   BEGIN (READ COMMITTED), the context holds that client, COMMIT/ROLLBACK and release it; nested is SAVEPOINT on the
//   same client. No global lock: concurrent transactions run in parallel and rows lock as they're written, so a
//   read-modify-write needs an atomic UPDATE, an upsert or SELECT ... FOR UPDATE inside the transaction (the race audit,
//   PR 2e: docs/plans/db-async-rmw.md). BEGIN IMMEDIATE has no equivalent and isn't needed. `run` returns
//   { changes: rowCount }; `?` placeholders become $1..$n in the adapter.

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

/** The database API over a driver adapter. */
export function asyncDb(adapter) {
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

  return {
    q: {
      get: (sql, ...p) => exec('get', sql, p),
      all: (sql, ...p) => exec('all', sql, p),
      run: (sql, ...p) => exec('run', sql, p),
    },
    tx,
    /** True inside a live async transaction (for tests and asserts). */
    inTx: () => !!live(),
  };
}
