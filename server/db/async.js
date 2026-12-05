// The database API (docs/plans/zero-downtime-deploys.md section 4; docs/decisions.md "Zero-downtime deploys: the async
// database API (3 Dec 2026)" and "Zero-downtime deploys: every call async (4 Dec 2026)"). server/db.js builds it over
// the SQLite adapter (server/db/sqlite.js) and exports it as `q`/`tx`; Postgres (server/db/pg.js, PR 3) is the same API.
//
//   await q.get(sql, ...params)    first row or undefined
//   await q.all(sql, ...params)    every row
//   await q.run(sql, ...params)    { changes, lastInsertRowid }
//   await tx(async () => { ... })  a transaction: commits when the function's promise resolves, rolls back and
//                                  rethrows when it rejects (or throws); resolves to the function's value
//   await q.getForUpdate(sql, ...p) inside a transaction only: a read whose rows the transaction then writes (a
//   await q.allForUpdate(sql, ...p) read-modify-write). Postgres appends FOR UPDATE: the rows stay locked to the
//                                  end of the transaction, so a second transaction's same read waits for this one's
//                                  commit and sees its write. SQLite runs it plain (BEGIN IMMEDIATE already serialises
//                                  every transaction). One table's rows only: no aggregate, GROUP BY, DISTINCT or
//                                  UNION (Postgres refuses FOR UPDATE on those; lock the rows, then count in code).
//   await q.lock(key)             inside a transaction only: a named lock held to the end of the transaction, for a
//                                  check-then-insert where no row exists yet to lock (a limit counted over many rows,
//                                  a first-time insert). Postgres: pg_advisory_xact_lock(hashtextextended(key, 0)).
//                                  SQLite: nothing (BEGIN IMMEDIATE). Keys name what they guard: 'builder-turn',
//                                  `chat-send:${userId}`.
//
// Read-modify-write (PR 2e, docs/plans/db-async-rmw.md): a read, then a write that depends on it, is atomic only in one
// of these forms (in order of preference):
//   1. one statement: UPDATE t SET n=n+1, INSERT ... ON CONFLICT DO UPDATE SET n=n+excluded.n, INSERT ... ON CONFLICT
//      DO NOTHING, each with RETURNING when the caller needs the new value (SQLite 3.35+, Postgres);
//   2. a claim: UPDATE t SET state='taken' WHERE id=? AND state='open', then `changes` says whether this call won
//      (a job, a digest, a seat, a "first time");
//   3. a tx that reads with getForUpdate/allForUpdate (or takes q.lock) before it writes.
// Never hold a transaction across the network or the AI: claim first (form 2), call out, then write the result.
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
//   PR 2e: getForUpdate/allForUpdate/lock above; docs/plans/db-async-rmw.md). BEGIN IMMEDIATE has no equivalent and
//   isn't needed. A single pg client runs one query at a time, so the writes of one transaction are sequential (no
//   Promise.all of writes inside a tx: server/db/each.js mapAsync runs a list one item at a time). `run` returns
//   { changes: rowCount }; `?` placeholders become $1..$n in the adapter. Built (DB_BACKEND=pg; pooledDb below). One
//   difference SQL can't hide: on Postgres a statement that fails inside a transaction aborts it (every later
//   statement fails until the rollback), where SQLite goes on. Code that tries a statement and carries on when it
//   fails, inside a transaction, wraps the try in a nested `tx` (its savepoint takes the failure).
//   `q.dialect` says which ('sqlite' or 'pg'); server/db/dialect.js has the few fragments written per dialect.
//   A nested `tx` that work started inside the transaction (a timer, a job pump) is still running when the function
//   ends: the COMMIT (or the savepoint's release) waits for it, since it runs on the transaction's client.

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
  return adapter.pooled ? pooledDb(adapter) : serialDb(adapter);
}

/** A locked read or a named lock needs a transaction (FOR UPDATE outside one locks nothing on Postgres). */
const AGGREGATE = /\b(GROUP\s+BY|DISTINCT|UNION|COUNT\s*\(|SUM\s*\(|MAX\s*\(|MIN\s*\(|AVG\s*\(|TOTAL\s*\()/i;
function api({ exec, tx, live, adapter, afterCommit }) {
  function needTx(what) {
    if (!live()) throw new Error(`${what} is only for inside tx: outside a transaction it locks nothing (server/db/async.js).`);
  }
  async function forUpdate(kind, sql, params) {
    needTx(kind === 'get' ? 'q.getForUpdate' : 'q.allForUpdate');
    if (AGGREGATE.test(sql)) throw new Error('FOR UPDATE locks rows: no aggregate, GROUP BY, DISTINCT or UNION (Postgres refuses it). Lock the rows, then count in code.');
    return exec(kind, adapter.forUpdate ? adapter.forUpdate(sql) : sql, params);
  }
  return {
    q: {
      get: (sql, ...p) => exec('get', sql, p),
      all: (sql, ...p) => exec('all', sql, p),
      run: (sql, ...p) => exec('run', sql, p),
      getForUpdate: (sql, ...p) => forUpdate('get', sql, p),
      allForUpdate: (sql, ...p) => forUpdate('all', sql, p),
      lock: async key => {
        needTx('q.lock');
        if (typeof key !== 'string' || !key) throw new Error('q.lock needs a key');
        if (adapter.lockKey) await adapter.lockKey(key, live().conn);
      },
      /** 'sqlite' or 'pg': for the few statements written per dialect (server/db/dialect.js). */
      dialect: adapter.dialect,
    },
    tx,
    /** Run fn once the open transaction has committed (a job runner woken for rows the transaction queued), outside
     *  any transaction; at once (next turn) outside one. SQLite: setImmediate, as before (its transactions end within
     *  the turn). Postgres: after the COMMIT (dropped on a rollback); a timer started inside would join the open
     *  transaction, or find its rows not committed yet. { always: true }: also after a rollback (work that must start
     *  either way and finds out itself that its rows are gone: a Builder job already in the runner's map). */
    afterCommit,
    /** True inside a live async transaction (for tests and asserts). */
    inTx: () => !!live(),
    adapter,
  };
}

/** SQLite: one synchronous connection; transactions serialised by a lock (see the header). */
function serialDb(adapter) {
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

  return api({ exec, tx, live, adapter, afterCommit: fn => { setImmediate(fn); } });   // { always } is moot: next turn either way
}

/** Postgres: a pool; a transaction checks a client out and every q call inside it runs on that client (see the
 *  header). No global lock: transactions run in parallel. */
function pooledDb(adapter) {
  const als = new AsyncLocalStorage();
  let seq = 0;
  // The transaction's function has ended: a nested tx it started without awaiting (a timer, a job pump) and that is
  // still running on this client ends first, then nothing more joins it (a later one is a transaction of its own).
  const settle = async ctx => { if (!ctx.done) { const release = await ctx.lock(); ctx.done = true; release(); } };
  const live = () => { const c = als.getStore(); return c && !c.done ? c : null; };

  async function exec(kind, sql, params) {
    const c = live();
    if (!c) return adapter[kind](sql, params, null);
    if (!c.child) return adapter[kind](sql, params, c.conn);
    // A nested transaction is running on this client: the parent's own statements wait for it to end.
    const release = await c.lock();
    try { return await adapter[kind](sql, params, c.conn); } finally { release(); }
  }

  async function tx(fn) {
    const parent = live();
    if (parent) {
      const release = await parent.lock();
      const ctx = { root: parent.root, conn: parent.conn, lock: makeLock(), child: false, done: false };
      const name = `brb_async_sp${++seq}`;
      parent.child = true;
      try {
        await adapter.savepoint(parent.conn, name);
        let r;
        try { r = await als.run(ctx, fn); } catch (e) { await settle(ctx); await adapter.rollbackTo(parent.conn, name); throw e; }
        await settle(ctx);
        await adapter.release(parent.conn, name);
        return r;
      } finally { ctx.done = true; parent.child = false; release(); }
    }
    const conn = await adapter.connect();
    const ctx = { conn, lock: makeLock(), child: false, done: false };
    ctx.root = ctx;
    let broken = false;
    try {
      await adapter.begin(conn);
      let r;
      try { r = await als.run(ctx, fn); }
      catch (e) {
        await settle(ctx);
        try { await adapter.rollback(conn); } catch { broken = true; }
        for (const a of ctx.after || []) if (a.always) later(a.fn);
        throw e;
      }
      // Work the function left running no longer belongs to the transaction (it runs on the pool).
      await settle(ctx);
      try { await adapter.commit(conn); } catch (e) { broken = true; throw e; }
      for (const a of ctx.after || []) later(a.fn);
      return r;
    } finally { ctx.done = true; adapter.done(conn, broken); }
  }
  const later = fn => als.exit(() => setImmediate(fn));
  function afterCommit(fn, { always = false } = {}) {
    const c = live();
    if (!c) later(fn); else (c.root.after ||= []).push({ fn, always });
  }

  return api({ exec, tx, live, adapter, afterCommit });
}
