// dryRun (services/verify-change.js; docs/plans/zero-downtime-deploys.md PR 2d): the dry run keeps nothing,
// returns what fn returned, rethrows fn's own error, and inside an open transaction undoes only its own work.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { q, tx } = await import('../../server/db.js');
const { dryRun } = await import('../../server/services/verify-change.js');

await q.run('CREATE TABLE IF NOT EXISTS dry_async (k TEXT PRIMARY KEY)');

test('nothing a dry run writes is kept; its result comes back', async () => {
  const r = await dryRun(async () => {
    await q.run("INSERT INTO dry_async(k) VALUES ('a')");
    return (await q.get("SELECT COUNT(*) n FROM dry_async WHERE k='a'")).n;
  });
  assert.equal(r, 1, 'read back inside the dry run');
  assert.equal((await q.get("SELECT COUNT(*) n FROM dry_async WHERE k='a'")).n, 0, 'gone after');
});

test('fn\'s own error is rethrown, and nothing is kept', async () => {
  await assert.rejects(dryRun(async () => { await q.run("INSERT INTO dry_async(k) VALUES ('b')"); throw new Error('boom'); }), /boom/);
  assert.equal((await q.get("SELECT COUNT(*) n FROM dry_async WHERE k='b'")).n, 0);
});

test('inside an open transaction it undoes only its own work', async () => {
  await tx(async () => {
    await q.run("INSERT INTO dry_async(k) VALUES ('keep')");
    await dryRun(async () => { await q.run("INSERT INTO dry_async(k) VALUES ('drop')"); });
  });
  assert.equal((await q.get("SELECT COUNT(*) n FROM dry_async WHERE k='keep'")).n, 1);
  assert.equal((await q.get("SELECT COUNT(*) n FROM dry_async WHERE k='drop'")).n, 0);
});
