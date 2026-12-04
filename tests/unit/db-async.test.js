// The database API (server/db/async.js over server/db/sqlite.js, exported by server/db.js as q/tx; docs/decisions.md
// "Zero-downtime deploys: the async database API (3 Dec 2026)"): get/all/run, a transaction commits and rolls back,
// nested transactions are savepoints, transactions never interleave on SQLite, a query anywhere inside a transaction
// uses it, and a write from outside waits for the open one.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const { db, q, tx, inTx } = await import('../../server/db.js');
const { sqliteAdapter } = await import('../../server/db/sqlite.js');

await q.run('CREATE TABLE IF NOT EXISTS async_t (id INTEGER PRIMARY KEY, v TEXT NOT NULL)');
await q.run('CREATE TABLE IF NOT EXISTS async_n (k TEXT PRIMARY KEY, n INTEGER NOT NULL)');
const reset = async () => { await q.run('DELETE FROM async_t'); await q.run('DELETE FROM async_n'); };
const vals = async () => (await q.all('SELECT v FROM async_t ORDER BY id')).map(r => r.v);
const later = (ms = 5) => new Promise(r => setTimeout(r, ms));
// A helper that knows nothing of transactions: inside one, its write is part of it.
async function addRow(v) { await q.run('INSERT INTO async_t(v) VALUES (?)', v); }

test('get, all and run are promises; a bad statement rejects instead of throwing', async () => {
  await reset();
  const p = q.run('INSERT INTO async_t(v) VALUES (?)', 'a'); // check-awaits: ignore (checks it is a promise, awaited below)
  assert.ok(p instanceof Promise);
  const info = await p;
  assert.equal(info.changes, 1);
  assert.equal(typeof info.lastInsertRowid, 'number');
  await q.run('INSERT INTO async_t(v) VALUES (?), (?)', 'b', 'c');
  assert.deepEqual(await q.get('SELECT v FROM async_t WHERE id=?', info.lastInsertRowid), { v: 'a' });
  assert.equal(await q.get('SELECT v FROM async_t WHERE v=?', 'none'), undefined);
  assert.deepEqual((await q.all('SELECT v FROM async_t ORDER BY id')).map(r => r.v), ['a', 'b', 'c']);
  let thrown = null, rejected = null;
  try { await q.get('SELECT nope FROM nowhere').catch(e => { rejected = e; }); } catch (e) { thrown = e; }
  assert.equal(thrown, null);
  assert.match(String(rejected?.message), /no such table/);
});

test('a transaction commits and resolves to its value; a sync function works too', async () => {
  await reset();
  const r = await tx(async () => { await addRow('x'); await addRow('y'); return 42; });
  assert.equal(r, 42);
  assert.deepEqual(await vals(), ['x', 'y']);
  assert.equal(await tx(() => 7), 7);
  assert.equal(db.inTransaction, false);
  assert.equal(inTx(), false);
});

test('a throw rolls the whole transaction back and rethrows (async and sync throws, and a failing statement)', async () => {
  await reset();
  await assert.rejects(tx(async () => { await addRow('x'); await later(); throw new Error('boom'); }), /boom/);
  await assert.rejects(tx(() => { throw new Error('sync boom'); }), /sync boom/);
  await assert.rejects(tx(async () => { await addRow('y'); await q.run('INSERT INTO async_t(v) VALUES (NULL)'); }), /NOT NULL/);
  assert.deepEqual(await vals(), []);
  assert.equal(db.inTransaction, false);
  // The lock was released each time: the next transaction runs.
  await tx(async () => addRow('after'));
  assert.deepEqual(await vals(), ['after']);
});

test('nested transactions are savepoints: an inner throw caught by the outer undoes only the inner work', async () => {
  await reset();
  await tx(async () => {
    await addRow('outer1');
    await assert.rejects(tx(async () => { await addRow('inner-gone'); throw new Error('inner'); }), /inner/);
    const v = await tx(async () => { await addRow('inner-kept'); return tx(async () => { await addRow('deep'); return 'deep-ok'; }); });
    assert.equal(v, 'deep-ok');
    await addRow('outer2');
  });
  assert.deepEqual(await vals(), ['outer1', 'inner-kept', 'deep', 'outer2']);
  // An outer throw undoes the inner transactions that committed to it.
  await reset();
  await assert.rejects(tx(async () => { await tx(async () => addRow('inner')); throw new Error('outer'); }), /outer/);
  assert.deepEqual(await vals(), []);
});

test('nested transactions started together run one at a time, and the parent\'s writes wait for a running one', async () => {
  await reset();
  const order = [];
  await tx(async () => {
    await Promise.all([
      tx(async () => { order.push('a+'); await addRow('a'); await later(); order.push('a-'); throw new Error('a fails'); }).catch(() => {}),
      tx(async () => { order.push('b+'); await addRow('b'); await later(); order.push('b-'); }),
      later(2).then(() => { order.push('parent'); return addRow('parent'); }), // while a runs: waits for a, then b
    ]);
  });
  assert.deepEqual(order, ['a+', 'parent', 'a-', 'b+', 'b-']);
  assert.deepEqual(await vals(), ['b', 'parent']); // a's savepoint rolled back without taking b or the parent's row with it
});

test('concurrent async transactions are serialised: a read-modify-write in each loses no update', async () => {
  await reset();
  await q.run("INSERT INTO async_n(k, n) VALUES ('c', 0)");
  const events = [];
  await Promise.all(Array.from({ length: 10 }, (_, i) => tx(async () => {
    events.push(`+${i}`);
    const { n } = await q.get("SELECT n FROM async_n WHERE k='c'");
    await later(1); // the event loop turns here: another transaction must still not start
    await q.run("UPDATE async_n SET n=? WHERE k='c'", n + 1);
    events.push(`-${i}`);
  })));
  assert.equal((await q.get("SELECT n FROM async_n WHERE k='c'")).n, 10);
  for (let i = 0; i < events.length; i += 2) assert.equal(events[i].slice(1), events[i + 1].slice(1), `no interleaving: ${events.join(' ')}`);
});

test('a query anywhere inside a transaction uses it; one left running after it ended does not', async () => {
  await reset();
  let late = null;
  await assert.rejects(tx(async () => {
    assert.equal(inTx(), true);
    await addRow('helper'); // deep in another function, no connection passed
    await new Promise(r => setTimeout(r, 1)).then(() => addRow('after-timer'));
    assert.deepEqual((await q.all('SELECT v FROM async_t ORDER BY id')).map(r => r.v), ['helper', 'after-timer']);
    late = later(10).then(() => addRow('fire-and-forget'));
    throw new Error('undo');
  }), /undo/);
  assert.deepEqual(await vals(), []);
  await late; // started inside, ran after the rollback: outside the transaction, so it is kept
  assert.deepEqual(await vals(), ['fire-and-forget']);
  assert.equal(db.inTransaction, false);
});

test('outside a transaction, an async write waits for the open one; an async read does not', async () => {
  await reset();
  const events = [];
  let outside = null, read = null;
  // Another request: started outside the transaction (a timer set inside one would belong to it), runs while it's open.
  setTimeout(() => {
    outside = q.run('INSERT INTO async_t(v) VALUES (?)', 'outside').then(() => events.push('outside-write')); // check-awaits: ignore (awaited below)
    read = q.get('SELECT COUNT(*) c FROM async_t').then(r => { events.push('outside-read'); return r.c; }); // check-awaits: ignore (awaited below)
  }, 5);
  await assert.rejects(tx(async () => {
    await addRow('in-tx');
    await later(25);
    events.push('tx-end');
    throw new Error('rollback');
  }), /rollback/);
  assert.equal(await read, 1); // it ran at once, on the shared connection (an uncommitted row is visible on SQLite)
  await outside;
  assert.deepEqual(events, ['outside-read', 'tx-end', 'outside-write']);
  assert.deepEqual(await vals(), ['outside']); // the outside write was not swept into the rollback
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
