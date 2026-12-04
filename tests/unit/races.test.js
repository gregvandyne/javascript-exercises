// The race audit (docs/plans/zero-downtime-deploys.md PR 2e; docs/plans/db-async-rmw.md): a read, then a write that
// depends on it, must stay whole when many calls interleave at their awaits (one instance) and, on Postgres, when they
// run on several instances. Each test fires many calls at once with Promise.all and checks the invariant: an exact
// count, no lost update, the AI asked once. Money and limits first: Builder turns, AI spend, chat limits, the sign-in
// lock and picture passwords. Billing (Stripe events, seats) is in races-billing.test.js.
import './_setup.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const { q, today, now } = await import('../../server/db.js');
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const auth = await import('../../server/auth.js');
const usage = await import('../../server/builder/usage.js');
const aiBudget = await import('../../server/services/ai-budget.js');
const friends = await import('../../server/services/friends.js');
const chat = await import('../../server/services/chat.js');
const signin = await import('../../server/services/homeroom-signin.js');
const move = await import('../../server/services/move.js');
const { EPISODES } = await import('../../server/services/move-data.js');
const stories = await import('../../server/services/story-jobs.js');
const { createApp } = await import('../../server/app.js');
const { LOGIN } = await import('../../server/routes/auth.js');
const bcrypt = (await import('bcryptjs')).default;

const N = 100;
const many = (fn, n = N) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
let k = 0;
const mk = async (p = 'Race') => await auth.createUser({ username: `${p}${++k}`, password: 'secret123' });

let server, base;
before(async () => { server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

test('RACE-1 Builder turns: 100 messages at once from a free builder take exactly the daily turns, never more', async () => {
  const u = await mk('Turn');
  const daily = usage.dailyTurns();
  assert.ok(daily > 0 && daily < N);
  const got = await many(() => usage.takeTurn(u.id));
  assert.equal(got.filter(Boolean).length, daily, 'exactly the daily turns are given');
  assert.equal((await q.get('SELECT turns FROM builder_usage WHERE user_id=? AND day=?', u.id, today())).turns, daily);
  assert.equal(await usage.turnsLeft(u.id), 0);
});

test('RACE-2 AI spend: 100 calls recorded at once add up exactly (the daily, pool and model rows)', async () => {
  const day = '2031-01-02';
  await many(() => aiBudget.recordSpend('race:model', 0.01, 'paid', day));
  const d = await q.get('SELECT usd, calls FROM ai_spend WHERE day=?', day);
  assert.equal(d.calls, N); assert.ok(Math.abs(d.usd - 1) < 1e-9);
  assert.equal((await q.get("SELECT calls FROM ai_spend_pool WHERE day=? AND pool='paid'", day)).calls, N);
});

test('RACE-3 chat limits: 100 messages at once send exactly the per-20-seconds limit; refused words pause chat once', async () => {
  const a = await mk('Cha'), b = await mk('Chb');
  await friends.addByCode(a, b.friend_code); await friends.accept(b, a.id);
  const sent = await many(i => chat.send(a, b, { body: `hi ${i}` }));
  assert.equal(sent.filter(r => r.ok).length, chat.RATE_MAX);
  assert.equal((await q.get('SELECT COUNT(*) n FROM chat_messages WHERE from_id=?', a.id)).n, chat.RATE_MAX);
  assert.equal((await q.get('SELECT sent FROM chat_usage WHERE user_id=? AND day=?', a.id, today())).sent, chat.RATE_MAX);
  // The daily limit: one message short of it, then 100 at once (the per-20-seconds window cleared) send exactly one.
  await q.run('UPDATE chat_messages SET created_at=created_at-60000 WHERE from_id=?', a.id);
  await q.run('UPDATE chat_usage SET sent=? WHERE user_id=? AND day=?', config.chatDailyLimit - 1, a.id, today());
  const last = await many(i => chat.send(a, b, { body: `again ${i}` }));
  assert.equal(last.filter(r => r.ok).length, 1);
  assert.equal((await q.get('SELECT sent FROM chat_usage WHERE user_id=? AND day=?', a.id, today())).sent, config.chatDailyLimit);
  // Refused messages: every one counted, and the pause starts once.
  const c = await mk('Chc'), d = await mk('Chd');
  await friends.addByCode(c, d.friend_code); await friends.accept(d, c.id);
  await many(() => chat.send(c, d, { body: 'add me on snap' }), 5);
  assert.equal((await q.get('SELECT blocked FROM chat_usage WHERE user_id=? AND day=?', c.id, today())).blocked, 5);
  assert.equal((await q.get("SELECT COUNT(*) n FROM audit_log WHERE action='chat.paused' AND target=?", c.id)).n, 1);
});

test('RACE-4 sign-in lock: 100 wrong passwords at once for one name get at most the allowed guesses', async () => {
  const u = await mk('Lock');
  const res = await many(() => fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u.username, password: 'wrong-one' }) }).then(r => r.status));
  assert.equal(res.filter(s => s === 400).length, LOGIN.userFails, 'only the allowed wrong guesses are checked');
  assert.equal(res.filter(s => s === 429).length, N - LOGIN.userFails);
  // Then even the right password is refused until the window ends.
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u.username, password: 'secret123' }) });
  assert.equal(r.status, 429);
});

test('RACE-5 picture passwords: 100 wrong tries at once count every one and stop at the lock', async () => {
  const kid = await mk('Pic');
  const c = { id: `racecls${++k}`, school_id: 'raceschool', grade: '1' };
  await q.run('INSERT INTO classrooms(id, school_id, name, join_code, created_at) VALUES (?,?,?,?,?)', c.id, c.school_id, 'Race class', `RC${k}${Date.now()}`, now());
  const pics = signin.newPics();
  await q.run('INSERT INTO homeroom_signins(class_id, user_id, mode, pic_hash, pic_at, fails, updated_at) VALUES (?,?,?,?,?,0,?)', c.id, kid.id, 'picture', bcrypt.hashSync(pics.join('.'), 4), now(), now());
  const u = { ...kid, managed_school: c.school_id };
  const bad = [...pics].reverse();   // three different pictures: reversed is always wrong
  const out = await many(() => signin.checkPictures(c, u, bad));
  const row = await q.get('SELECT fails, locked_until FROM homeroom_signins WHERE class_id=? AND user_id=?', c.id, kid.id);
  // One at a time: PIC_SOFT - 1 free wrong tries, the PIC_SOFT-th starts the wait, every later one waits unchecked.
  assert.equal(out.filter(r => r.code === 'wrongPictures').length, signin.PIC_SOFT - 1, 'only the free wrong tries are checked');
  assert.equal(out.filter(r => r.code === 'wait').length, N - signin.PIC_SOFT + 1);
  assert.equal(row.fails, signin.PIC_SOFT, 'every checked wrong try counts, and only those');
  assert.ok(row.locked_until > now());
  // The right pictures are refused while waiting or locked.
  assert.equal((await signin.checkPictures(c, u, pics)).ok, false);
});

test('RACE-6 Move: an episode finished 100 times at once is the first time once', async () => {
  const u = await mk('Move');
  const ep = EPISODES[0];
  const out = await many(() => move.complete(u, ep.id));
  assert.equal(out.filter(r => r.ok && !r.already).length, 1);
  assert.equal((await q.get('SELECT COUNT(*) n FROM move_completions WHERE user_id=?', u.id)).n, 1);
});

test('RACE-7 stories: 100 asked for at once queue exactly the daily limit', async () => {
  const u = await mk('Story');
  const was = config.storyQueueMax; config.storyQueueMax = 1000;
  try {
    const out = await many(i => stories.create(u, { idea: `A fox ${i}` }));
    const limit = await stories.dailyLimit(u);
    assert.equal(out.filter(r => r.ok).length, limit);
    assert.ok(out.filter(r => !r.ok).every(r => r.code === 'limit'));
    assert.equal((await q.get('SELECT COUNT(*) n FROM stories WHERE owner_id=?', u.id)).n, limit);
  } finally { config.storyQueueMax = was; }
});

