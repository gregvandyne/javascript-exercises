// Several instances on one database (docs/plans/zero-downtime-deploys.md PR 4b; docs/decisions.md "Zero-downtime
// deploys: several instances (5 Dec 2026)"). On Postgres two instances overlap during a deploy; on SQLite there is one
// process, as before. Here:
//   - the scheduled jobs' leader (server/db/leader.js): two electors on their own connections, one leads, the other
//     takes over within its retry once the first lets go; SQLite (no elect) runs the jobs at once;
//   - recovery leases (server/db/lease.js): a row another instance runs (a live lease) is never taken, one whose lease
//     ended or was handed off is, by one taker only; the sweep never takes this instance's own live rows;
//   - the security rate limits' shared buckets (services/ratelimit.js): 100 tries at once give exactly max allowed,
//     and 100 checked tries at once (sharedTry) pass exactly max;
//   - billing's per-subscription sync (server/db/claim.js exclusive): one at a time across callers, every one runs.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PG } from './_backend.js';

const { q, now, _adapter } = await import('../../server/db.js');
const RL = await import('../../server/services/ratelimit.js');
const lease = await import('../../server/db/lease.js');
const { pgLeader } = await import('../../server/db/leader.js');
const { startJobs } = await import('../../server/services/jobs.js');
const { exclusive } = await import('../../server/db/claim.js');
const { createUser } = await import('../../server/auth.js');

const pgOnly = { skip: !PG && 'Postgres only: one SQLite process has no second instance' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const end = Date.now() + ms; while (!(await fn())) { if (Date.now() > end) return false; await sleep(10); } return true; };
let n = 0;

// ---------------------------------------------------------------- the leader
test('scheduled jobs on SQLite (no elect): they run at once and stop() is plain', () => {
  const stop = startJobs();
  assert.equal(typeof stop, 'function');
  assert.equal(stop(), undefined, 'a plain stop, not a promise');
});

test('startJobs with elect: the timers follow the leadership, stop() lets it go', async () => {
  const seen = [];
  let hooks;
  const stop = startJobs({ elect: h => { hooks = h; seen.push('elect'); return { stop: async () => { seen.push('let go'); }, leading: () => false }; } });
  hooks.onGain(); hooks.onLose(); hooks.onGain();
  await stop();
  assert.deepEqual(seen, ['elect', 'let go']);
});

test('two instances: one leads, the other takes over within its retry once the first lets go', pgOnly, async () => {
  const key = `oomba:test-leader:${process.pid}:${++n}`;
  const events = [];
  const mk = name => pgLeader({ connect: () => _adapter.client(), key, retryMs: 40, log: () => {} })({ onGain: () => events.push(`${name} leads`), onLose: () => events.push(`${name} let go`) });
  const a = mk('a');
  assert.ok(await until(() => a.leading()), 'the first leads');
  const b = mk('b');
  await sleep(200);
  assert.equal(b.leading(), false, 'never two leaders');
  await a.stop();
  assert.ok(await until(() => b.leading()), 'the second takes over');
  assert.equal(a.leading(), false);
  await b.stop();
  assert.deepEqual(events, ['a leads', 'a let go', 'b leads', 'b let go']);
});

test('a leader whose connection drops lets go; Postgres frees the lock with the session and the other takes it', pgOnly, async () => {
  const key = `oomba:test-leader:${process.pid}:${++n}`;
  let aClient = null;
  const a = pgLeader({ connect: async () => (aClient = await _adapter.client()), key, retryMs: 40, log: () => {} })({});
  assert.ok(await until(() => a.leading()));
  const b = pgLeader({ connect: () => _adapter.client(), key, retryMs: 40, log: () => {} })({});
  await sleep(120);
  assert.equal(b.leading(), false);
  await aClient.end();   // the old instance's connection is gone (a crash, a network cut)
  assert.ok(await until(() => !a.leading()), 'the first notices');
  assert.ok(await until(() => b.leading()), 'the second leads');
  await a.stop(); await b.stop();
});

// ---------------------------------------------------------------- leases
async function jobRow({ owner = null, until: leaseUntil = null } = {}) {
  const u = await createUser({ username: `Lease${process.pid % 1000}x${++n}`, password: 'lease-pass-12345' });
  const chat = `chat-${process.pid}-${n}`, id = `job-${process.pid}-${n}`;
  await q.run("INSERT INTO oomba_chats(id, owner_id, surface, ctx_key, updated_at) VALUES (?,?,?,?,?)", chat, u.id, 'test', chat, now());
  await q.run("INSERT INTO oomba_jobs(id, owner_id, chat_id, kind, state, attempt, created_at, owner_instance, lease_until) VALUES (?,?,?,'makeWorksheet','running',1,?,?,?)", id, u.id, chat, now(), owner, leaseUntil);
  return id;
}

test('leases: SQLite takes every unfinished row (one process); Postgres only a free one', async () => {
  const t = now();
  const live = await jobRow({ owner: 'other-instance:1:abc', until: t + 30e3 });
  const ended = await jobRow({ owner: 'other-instance:1:abc', until: t - 1 });
  const handed = await jobRow({ owner: 'other-instance:1:abc', until: 0 });
  const none = await jobRow();
  assert.equal(await lease.take('oomba_jobs', live), !PG, PG ? 'another instance\'s live lease is left alone' : 'SQLite: the stopped process\'s');
  for (const id of [ended, handed, none]) assert.equal(await lease.take('oomba_jobs', id), true, id);
  const r = await q.get('SELECT owner_instance, lease_until FROM oomba_jobs WHERE id=?', ended);
  assert.equal(r.owner_instance, lease.INSTANCE);
  assert.ok(Number(r.lease_until) > t, 'a fresh lease');
});

test('leases: ten takers of one expired row at once (as instances sweeping), one wins', pgOnly, async () => {
  const id = await jobRow({ owner: 'gone:1:abc', until: now() - 5 });
  let got = [];
  // Inside a sweep a lease this instance holds is not free, so the takers race as separate instances would.
  await lease.tick({ sweep: [async () => { got = await Promise.all(Array.from({ length: 10 }, () => lease.take('oomba_jobs', id))); }] });
  assert.equal(got.filter(Boolean).length, 1, got.join(','));
});

test('leases: renewal keeps a row; once renewal stops and the lease ends, another instance takes it', pgOnly, async () => {
  const id = await jobRow({ owner: lease.INSTANCE, until: now() + 100 });
  assert.equal(await lease.renew('oomba_jobs', [id]), 1);
  const r = await q.get('SELECT lease_until FROM oomba_jobs WHERE id=?', id);
  assert.ok(Number(r.lease_until) >= now() + lease.LEASE.ttlMs - 1000, 'renewed for the whole ttl');
  // As another instance sees it: not yet; after the lease ends, yes.
  await q.run("UPDATE oomba_jobs SET owner_instance='someone-else:1:abc' WHERE id=?", id);
  assert.equal(await lease.take('oomba_jobs', id), false);
  await q.run('UPDATE oomba_jobs SET lease_until=? WHERE id=?', now() - 1, id);
  assert.equal(await lease.take('oomba_jobs', id), true);
});

test('leases: a hand-off frees the row at once', pgOnly, async () => {
  const id = await jobRow({ owner: lease.INSTANCE, until: now() + 30e3 });
  await lease.handOff('oomba_jobs', [id]);
  await q.run("UPDATE oomba_jobs SET owner_instance='next-instance:1:abc' WHERE id=? AND lease_until=0", id);   // as the next instance would see it
  assert.equal(Number((await q.get('SELECT lease_until FROM oomba_jobs WHERE id=?', id)).lease_until), 0);
  assert.equal(await lease.take('oomba_jobs', id), true, 'free for the next instance');
});

test('leases: the sweep never takes this instance\'s own live row (it may be starting here); boot recovery does', pgOnly, async () => {
  const id = await jobRow({ owner: lease.INSTANCE, until: now() + 30e3 });
  let swept = null;
  await lease.tick({ sweep: [async () => { swept = await lease.take('oomba_jobs', id); }] });
  assert.equal(swept, false, 'the sweep leaves it');
  assert.equal(await lease.take('oomba_jobs', id), true, 'recover() outside the sweep (a restart test) still takes its own');
});

test('leases: the sweep runs only on Postgres and never while draining', async () => {
  let runs = 0;
  await lease.tick({ sweep: [async () => { runs++; }] });
  assert.equal(runs, PG ? 1 : 0);
  await lease.tick({ sweep: [async () => { runs++; }], draining: () => true });
  assert.equal(runs, PG ? 1 : 0);
});

// ---------------------------------------------------------------- shared rate buckets
test('rate buckets: 100 tries at once give exactly max allowed, and the count says 100', async () => {
  await RL._reset();
  const key = `login-ip:203.0.113.${++n}`;
  const got = await Promise.all(Array.from({ length: 100 }, () => RL.sharedAllow(key, 10, 60e3)));
  assert.equal(got.filter(Boolean).length, 10);
  assert.equal(await RL.sharedCount(key), 100);
  await RL.sharedClear(key);
  assert.equal(await RL.sharedCount(key), 0);
});

test('rate buckets: 100 checked tries at once (a password check between count and verdict) pass exactly max', async () => {
  await RL._reset();
  const key = `lock:${++n}`, ip = `ipfail:${n}`, max = 7;
  const outcome = await Promise.all(Array.from({ length: 100 }, async () => {
    const held = await RL.sharedTry([[key, max, 60e3], [ip, 1000, 60e3]]);
    try {
      if (held.over) return 'refused';
      await sleep(5);                                     // the password check: wrong
      await held.fail();
      return 'checked';
    } finally { await held.release(); }
  }));
  assert.equal(outcome.filter(o => o === 'checked').length, max, outcome.join(','));
  assert.equal(await RL.sharedCount(key), max, 'the failures stay, refused tries are given back');
  assert.equal(await RL.sharedCount(ip), max, 'a refused try is given back on every key');
  // Right passwords at once give their tries back.
  const k2 = `lock:${++n}`;
  const right = await Promise.all(Array.from({ length: 20 }, async () => {
    const held = await RL.sharedTry([[k2, max, 60e3]]);
    try { if (held.over) return 'refused'; await sleep(5); return 'in'; } finally { await held.release(); }
  }));
  assert.ok(right.filter(r => r === 'in').length >= max, right.join(','));
  assert.equal(await RL.sharedCount(k2), 0, 'nothing left counted');
});

test('rate buckets: a window that passed starts again; pruning forgets old rows', async () => {
  await RL._reset();
  const key = `signup:198.51.100.${++n}`;
  assert.equal(await RL.sharedAllow(key, 1, 60e3), true);
  assert.equal(await RL.sharedAllow(key, 1, 60e3), false);
  await q.run('UPDATE rate_buckets SET reset_at=? WHERE key=?', now() - 1, key);
  assert.equal(await RL.sharedCount(key), 0, 'an ended window counts nothing');
  assert.equal(await RL.sharedAllow(key, 1, 60e3), true, 'and starts again at one');
  await q.run('UPDATE rate_buckets SET reset_at=? WHERE key=?', now() - 1, key);
  assert.ok((await RL.pruneShared()) >= 1);
  assert.equal(await q.get('SELECT 1 AS x FROM rate_buckets WHERE key=?', key), undefined);
});

test('rate buckets: the table is UNLOGGED on Postgres (never in the WAL: no replica, no backup)', pgOnly, async () => {
  const r = await q.get("SELECT relpersistence FROM pg_class WHERE relname='rate_buckets'");
  assert.equal(r.relpersistence, 'u');
});

// ---------------------------------------------------------------- one at a time across instances
test('exclusive: the same key runs one at a time, every caller runs', async () => {
  const key = `test-exclusive:${process.pid}:${++n}`;
  let inside = 0, most = 0, ran = 0;
  await Promise.all(Array.from({ length: 5 }, () => exclusive(key, async () => {
    inside++; most = Math.max(most, inside);
    await sleep(15);
    inside--; ran++;
  }, { poll: 5 })));
  assert.equal(most, 1);
  assert.equal(ran, 5);
});
