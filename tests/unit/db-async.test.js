// The async database API beside the sync one (server/db/async.js over server/db/sqlite.js, exported by server/db.js as
// qa/txa; docs/decisions.md "Zero-downtime deploys: the async database API (3 Dec 2026)"): get/all/run, a transaction
// commits and rolls back, nested transactions are savepoints, async transactions never interleave on SQLite, a query
// anywhere inside a transaction uses it, and the sync q/tx keep working beside it without joining someone else's open
// async transaction.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const { db, q, tx, qa, txa, inAsyncTx } = await import('../../server/db.js');
const { asyncDb } = await import('../../server/db/async.js');
const { sqliteAdapter } = await import('../../server/db/sqlite.js');

q.run('CREATE TABLE IF NOT EXISTS async_t (id INTEGER PRIMARY KEY, v TEXT NOT NULL)');
q.run('CREATE TABLE IF NOT EXISTS async_n (k TEXT PRIMARY KEY, n INTEGER NOT NULL)');
const reset = () => { q.run('DELETE FROM async_t'); q.run('DELETE FROM async_n'); };
const vals = () => q.all('SELECT v FROM async_t ORDER BY id').map(r => r.v);
const later = (ms = 5) => new Promise(r => setTimeout(r, ms));
// A helper that knows nothing of transactions: inside one, its write is part of it.
async function addRow(v) { await qa.run('INSERT INTO async_t(v) VALUES (?)', v); }

test('get, all and run are promises with the sync results; a bad statement rejects instead of throwing', async () => {
  reset();
  const p = qa.run('INSERT INTO async_t(v) VALUES (?)', 'a'); // check-awaits: ignore (checks it is a promise, awaited below)
  assert.ok(p instanceof Promise);
  const info = await p;
  assert.equal(info.changes, 1);
  assert.equal(typeof info.lastInsertRowid, 'number');
  await qa.run('INSERT INTO async_t(v) VALUES (?), (?)', 'b', 'c');
  assert.deepEqual(await qa.get('SELECT v FROM async_t WHERE id=?', info.lastInsertRowid), { v: 'a' });
  assert.equal(await qa.get('SELECT v FROM async_t WHERE v=?', 'none'), undefined);
  assert.deepEqual((await qa.all('SELECT v FROM async_t ORDER BY id')).map(r => r.v), ['a', 'b', 'c']);
  assert.deepEqual(await qa.all('SELECT v FROM async_t ORDER BY id'), q.all('SELECT v FROM async_t ORDER BY id'));
  let thrown = null, rejected = null;
  try { await qa.get('SELECT nope FROM nowhere').catch(e => { rejected = e; }); } catch (e) { thrown = e; }
  assert.equal(thrown, null);
  assert.match(String(rejected?.message), /no such table/);
});

test('a transaction commits and resolves to its value; a sync function works too', async () => {
  reset();
  const r = await txa(async () => { await addRow('x'); await addRow('y'); return 42; });
  assert.equal(r, 42);
  assert.deepEqual(vals(), ['x', 'y']);
  assert.equal(await txa(() => 7), 7);
  assert.equal(db.inTransaction, false);
  assert.equal(inAsyncTx(), false);
});

test('a throw rolls the whole transaction back and rethrows (async and sync throws, and a failing statement)', async () => {
  reset();
  await assert.rejects(txa(async () => { await addRow('x'); await later(); throw new Error('boom'); }), /boom/);
  await assert.rejects(txa(() => { q.run('INSERT INTO async_t(v) VALUES (?)', 'sync'); throw new Error('sync boom'); }), /sync boom/);
  await assert.rejects(txa(async () => { await addRow('y'); await qa.run('INSERT INTO async_t(v) VALUES (NULL)'); }), /NOT NULL/);
  assert.deepEqual(vals(), []);
  assert.equal(db.inTransaction, false);
  // The lock was released each time: the next transaction runs.
  await txa(async () => addRow('after'));
  assert.deepEqual(vals(), ['after']);
});

test('nested transactions are savepoints: an inner throw caught by the outer undoes only the inner work', async () => {
  reset();
  await txa(async () => {
    await addRow('outer1');
    await assert.rejects(txa(async () => { await addRow('inner-gone'); throw new Error('inner'); }), /inner/);
    const v = await txa(async () => { await addRow('inner-kept'); return txa(async () => { await addRow('deep'); return 'deep-ok'; }); });
    assert.equal(v, 'deep-ok');
    await addRow('outer2');
  });
  assert.deepEqual(vals(), ['outer1', 'inner-kept', 'deep', 'outer2']);
  // An outer throw undoes the inner transactions that committed to it.
  reset();
  await assert.rejects(txa(async () => { await txa(async () => addRow('inner')); throw new Error('outer'); }), /outer/);
  assert.deepEqual(vals(), []);
});

test('nested transactions started together run one at a time, and the parent\'s writes wait for a running one', async () => {
  reset();
  const order = [];
  await txa(async () => {
    await Promise.all([
      txa(async () => { order.push('a+'); await addRow('a'); await later(); order.push('a-'); throw new Error('a fails'); }).catch(() => {}),
      txa(async () => { order.push('b+'); await addRow('b'); await later(); order.push('b-'); }),
      later(2).then(() => { order.push('parent'); return addRow('parent'); }), // while a runs: waits for a, then b
    ]);
  });
  assert.deepEqual(order, ['a+', 'parent', 'a-', 'b+', 'b-']);
  assert.deepEqual(vals(), ['b', 'parent']); // a's savepoint rolled back without taking b or the parent's row with it
});

test('concurrent async transactions are serialised: a read-modify-write in each loses no update', async () => {
  reset();
  q.run("INSERT INTO async_n(k, n) VALUES ('c', 0)");
  const events = [];
  await Promise.all(Array.from({ length: 10 }, (_, i) => txa(async () => {
    events.push(`+${i}`);
    const { n } = await qa.get("SELECT n FROM async_n WHERE k='c'");
    await later(1); // the event loop turns here: another transaction must still not start
    await qa.run("UPDATE async_n SET n=? WHERE k='c'", n + 1);
    events.push(`-${i}`);
  })));
  assert.equal(q.get("SELECT n FROM async_n WHERE k='c'").n, 10);
  for (let i = 0; i < events.length; i += 2) assert.equal(events[i].slice(1), events[i + 1].slice(1), `no interleaving: ${events.join(' ')}`);
});

test('a query anywhere inside a transaction uses it; one left running after it ended does not', async () => {
  reset();
  let late = null;
  await assert.rejects(txa(async () => {
    assert.equal(inAsyncTx(), true);
    await addRow('helper'); // deep in another function, no connection passed
    await new Promise(r => setTimeout(r, 1)).then(() => addRow('after-timer'));
    assert.deepEqual((await qa.all('SELECT v FROM async_t ORDER BY id')).map(r => r.v), ['helper', 'after-timer']);
    late = later(10).then(() => addRow('fire-and-forget'));
    throw new Error('undo');
  }), /undo/);
  assert.deepEqual(vals(), []);
  await late; // started inside, ran after the rollback: outside the transaction, so it is kept
  assert.deepEqual(vals(), ['fire-and-forget']);
  assert.equal(db.inTransaction, false);
});

test('outside a transaction, an async write waits for the open one; an async read does not', async () => {
  reset();
  const events = [];
  let outside = null, read = null;
  // Another request: started outside the transaction (a timer set inside one would belong to it), runs while it's open.
  setTimeout(() => {
    outside = qa.run('INSERT INTO async_t(v) VALUES (?)', 'outside').then(() => events.push('outside-write')); // check-awaits: ignore (awaited below)
    read = qa.get('SELECT COUNT(*) c FROM async_t').then(r => { events.push('outside-read'); return r.c; }); // check-awaits: ignore (awaited below)
  }, 5);
  await assert.rejects(txa(async () => {
    await addRow('in-tx');
    await later(25);
    events.push('tx-end');
    throw new Error('rollback');
  }), /rollback/);
  assert.equal(await read, 1); // it ran at once, on the shared connection (an uncommitted row is visible on SQLite)
  await outside;
  assert.deepEqual(events, ['outside-read', 'tx-end', 'outside-write']);
  assert.deepEqual(vals(), ['outside']); // the outside write was not swept into the rollback
});

test('sync and async interleave safely: the sync API works between async calls and joins an async transaction only from inside it', async () => {
  reset();
  // Between async calls, the sync API is unchanged.
  await addRow('a1');
  q.run('INSERT INTO async_t(v) VALUES (?)', 's1');
  tx(() => { q.run('INSERT INTO async_t(v) VALUES (?)', 's2'); });
  await addRow('a2');
  assert.deepEqual(vals(), ['a1', 's1', 's2', 'a2']);
  assert.deepEqual(await qa.all('SELECT v FROM async_t ORDER BY id'), q.all('SELECT v FROM async_t ORDER BY id'));

  // Inside an async transaction, old sync code (q, and tx as a savepoint) is part of it.
  reset();
  await assert.rejects(txa(async () => {
    q.run('INSERT INTO async_t(v) VALUES (?)', 'sync-in');
    tx(() => { q.run('INSERT INTO async_t(v) VALUES (?)', 'sync-tx-in'); });
    assert.equal(q.all('SELECT v FROM async_t').length, 2);
    throw new Error('undo');
  }), /undo/);
  assert.deepEqual(vals(), []);

  // From outside, while one is open: a sync write or tx would join it, so it throws here (development and tests); a
  // sync read is allowed.
  reset();
  const seen = [];
  setTimeout(() => { // another request, started outside the transaction
    try { q.run('INSERT INTO async_t(v) VALUES (?)', 'sync-out'); } catch (e) { seen.push(e.message); }
    try { tx(() => q.run('INSERT INTO async_t(v) VALUES (?)', 'sync-tx-out')); } catch (e) { seen.push(e.message); }
    try { q.get("INSERT INTO async_t(v) VALUES ('ret') RETURNING id"); } catch (e) { seen.push(e.message); }
    seen.push(`read ${q.get('SELECT COUNT(*) c FROM async_t').c}`);
  }, 5);
  await txa(async () => {
    await addRow('tx');
    // A timer set inside the transaction belongs to it: its sync write is part of the transaction.
    await new Promise(r => setTimeout(() => { q.run('INSERT INTO async_t(v) VALUES (?)', 'timer-in'); r(); }, 1));
    await later(25);
  });
  assert.equal(seen.length, 4);
  for (const m of seen.slice(0, 3)) assert.match(m, /synchronous database write ran while an async transaction was open/);
  assert.equal(seen[3], 'read 2');
  assert.deepEqual(vals(), ['tx', 'timer-in']);
  // Once it ended, the sync API writes again.
  q.run('INSERT INTO async_t(v) VALUES (?)', 'sync-after');
  assert.deepEqual(vals(), ['tx', 'timer-in', 'sync-after']);
});

test('outside development and tests (strict off), a sync write during an async transaction is logged, not refused', async () => {
  const conn = new Database(':memory:');
  conn.exec('CREATE TABLE t (v TEXT)');
  const warned = [];
  const a = asyncDb(sqliteAdapter(conn), { strict: false, warn: m => warned.push(m) });
  setTimeout(() => a.syncWrite(conn.prepare("INSERT INTO t VALUES ('x')")), 5); // from outside, while it's open
  await a.tx(async () => {
    await a.q.run("INSERT INTO t VALUES ('in')");
    await later(25);
  });
  assert.equal(warned.length, 1);
  a.syncWrite(null); // nothing open: silent
  assert.equal(warned.length, 1);
  assert.deepEqual(await a.q.all('SELECT v FROM t'), [{ v: 'in' }]);
  conn.close();
});

test('the adapter: BEGIN IMMEDIATE takes the write lock at the start; readonly tells reads from writes', () => {
  const conn = new Database(':memory:');
  const ad = sqliteAdapter(conn);
  ad.run('CREATE TABLE t (v TEXT)', []);
  assert.equal(ad.readonly('SELECT * FROM t'), true);
  assert.equal(ad.readonly('INSERT INTO t VALUES (?)'), false);
  ad.begin();
  assert.equal(ad.inTransaction(), true);
  ad.savepoint('s1'); ad.run('INSERT INTO t VALUES (?)', ['x']); ad.rollbackTo('s1');
  ad.run('INSERT INTO t VALUES (?)', ['y']);
  ad.commit();
  assert.deepEqual(ad.all('SELECT v FROM t', []), [{ v: 'y' }]);
  ad.rollback(); // nothing open: a no-op, not an error
  conn.close();
});
