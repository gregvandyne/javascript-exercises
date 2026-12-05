// The manipulatives live room across a deploy (docs/decisions.md "Zero-downtime deploys: the manipulatives room's
// handoff (5 Dec 2026)"; services/manip-handoff.js, manip-live.js parkable/restore, manip-socket.js drainLive):
//   - at SIGTERM a room's raised hands, "Check my answers" counts and last "Bring everyone to me" are parked in one
//     manip_handoff row (10 minutes) and forgotten here; every socket closes with 4503 and no 'end'; the session runs on;
//   - the first device back (the socket's gate) or the room page brings them back and deletes the row; the job takes
//     what is left; a student who left the class and a session ended meanwhile get nothing back;
//   - a draining instance never takes one; a row past its 10 minutes is deleted and nothing of it comes back;
//   - nothing of the room (a student's id, a view) in a log line; never in a backup or export copy of the SQLite file.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { sqliteOnly } from './_backend.js';

process.env.BRB_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'brb-manip-handoff-'));
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { q } = await import('../../server/db.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const M = await import('../../server/services/manipulatives.js');
const LIVE = await import('../../server/services/manip-live.js');
const H = await import('../../server/services/manip-handoff.js');
const SOCK = await import('../../server/services/manip-socket.js');
const UP = await import('../../server/services/upgrade.js');
const { lifecycle } = await import('../../server/services/health.js');
const { createApp } = await import('../../server/app.js');

const logs = [];
const keep = (level, msg, fields) => logs.push({ level, msg, fields });
H.hooks.log = keep; SOCK.hooks.log = keep; UP.hooks.log = keep;

let server, base, listener;
test.before(async () => {
  server = createApp().listen(0); server.keepAliveTimeout = 0;
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  listener = UP.attachUpgrades(server, [SOCK.route]);
});
test.after(() => { lifecycle.draining = false; server.off('upgrade', listener); server.close(); });
// Each test starts as a fresh instance: nothing parked, no room in memory.
test.beforeEach(async () => { lifecycle.draining = false; logs.length = 0; await q.run('DELETE FROM manip_handoff'); for (const sid of [...LIVE._rooms.keys()]) LIVE.drop(sid); });

const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const boss = await createUser({ username: 'HandoffBoss', password: 'secret123', role: 'admin' });
let worlds = 0;
async function room() {
  const k = ++worlds;
  const oak = (await S.createSchool(boss, { name: `Handoff Oak ${k}` })).school;
  await S.addMember(boss, oak.id, boss.id, 'teacher', { rosterName: 'Ms Boss' });
  const A = (await S.createClass(boss, oak.id, { name: `5A-${k}` })).class;
  const kid = async name => { const u = (await S.createSchoolAccount(boss, oak.id, { rosterName: name })).user; await S.addToClass(boss, A.id, u.id); return await getUser(u.id); };
  const a1 = await kid('Ada Apple'), a2 = await kid('Abe Acorn');
  const s = (await M.createSession(boss, { classId: A.id, tool: 'base-ten-blocks' })).session;
  await M.join(a1, { code: s.code }); await M.join(a2, { code: s.code });
  return { A, a1, a2, s };
}
/** A socket of who to the room: { ws, got, closed (a promise of the close code) } or { status } when refused. */
const open = (who, sid) => new Promise(async resolve => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/api/manipulatives/ws?s=${sid}`, { headers: { cookie: await cookieFor(who.id), origin: base } });
  const got = [];
  const closed = new Promise(r => ws.on('close', code => r(code)));
  ws.on('message', d => got.push(JSON.parse(String(d))));
  ws.on('open', () => resolve({ ws, got, closed }));
  ws.on('unexpected-response', (req, res) => resolve({ status: res.statusCode }));
  ws.on('error', () => resolve({ status: 0 }));
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const row = async sid => await q.get('SELECT sid, data, created_at, expires_at FROM manip_handoff WHERE sid=?', sid);
const VIEW = { x: 1234, y: 567, w: 800, h: 600 };
/** Hands up (Ada), a check (Abe), a bring: what only memory holds. */
async function busy({ a1, a2, s }) {
  assert.equal(M.handFor(s.id, a1.id, true).ok, true);
  LIVE.setCheck(s.id, a2.id, { right: 3, total: 4 });
  assert.equal((await M.bring(boss, s.id, VIEW)).seq, 1);
  assert.equal((await M.bring(boss, s.id, VIEW)).seq, 2);
}
/** What a log line must never hold: a student's id or a view's number. */
function noRoomInLogs(w) {
  const text = JSON.stringify(logs);
  for (const bad of [w.a1.id, w.a2.id, 'Ada', 'Abe', '1234', '567']) assert.ok(!text.includes(bad), `logs hold ${bad}: ${text}`);
}

test('a deploy parks the room\'s hands, checks and bring; its sockets close with 4503 and no end; the session runs on', async () => {
  const w = await room();
  const T = await open(boss, w.s.id), A = await open(w.a1, w.s.id);
  assert.ok(T.ws && A.ws);
  await busy(w);
  await sleep(50);
  logs.length = 0;
  // SIGTERM: draining (the gate refuses from now on), then index.js stop parks and closes.
  lifecycle.draining = true;
  assert.equal((await open(w.a2, w.s.id)).status, 503, 'no new socket while draining');
  const t0 = Date.now();
  assert.equal(await SOCK.drainLive(), 1);
  assert.deepEqual([await T.closed, await A.closed], [4503, 4503]);
  assert.ok(![...T.got, ...A.got].some(m => m.t === 'end'), 'no end: the pages reconnect');
  const r = await row(w.s.id);
  assert.ok(r, 'parked');
  assert.ok(Number(r.expires_at) - Number(r.created_at) === H.HANDOFF_MS && Number(r.created_at) >= t0);
  assert.ok(!LIVE._rooms.has(w.s.id), 'forgotten by this instance');
  assert.equal((await M.getSession(w.s.id)).status, 'active', 'the room itself is not ended');
  assert.ok(!r.data.includes('cursor') && !/"subs"|"conns"|"timer"/.test(r.data), 'only hands, checks and the bring');
  assert.ok(logs.some(l => l.msg === 'manipulatives room parked'));
  noRoomInLogs(w);
  // A room with nothing only memory holds is not parked.
  const quiet = await room();
  LIVE.setCursor(quiet.s.id, quiet.a1.id, { x: 5, y: 5 });
  assert.equal(await H.park(), 0);
  assert.equal(await row(quiet.s.id), undefined);
  await sleep(30);
  assert.equal(SOCK.socketCount(), 0, 'every socket closed');
});

test('the first device back brings them, as they were, and the row is gone', async () => {
  const w = await room();
  await busy(w);
  lifecycle.draining = true;
  assert.equal(await SOCK.drainLive(), 1);
  // The next instance: nothing of the room in memory, not draining.
  lifecycle.draining = false; logs.length = 0;
  const A = await open(w.a1, w.s.id);
  await sleep(30);
  const hi = A.got.find(m => m.t === 'hi');
  assert.deepEqual(hi.hands.map(h => h.k), [w.a1.id], 'Ada\'s hand is still up');
  assert.equal(hi.bring.seq, 2, 'the bring number goes on (the next one still reaches every page)');
  assert.equal(await row(w.s.id), undefined, 'taken: the row is deleted');
  const T = await open(boss, w.s.id);
  await sleep(30);
  assert.deepEqual(T.got.find(m => m.t === 'hi').hands.map(h => h.k), [w.a1.id]);
  const view = await M.roomFor(boss, w.s.id);
  assert.deepEqual(view.checks[w.a2.id] && [view.checks[w.a2.id].right, view.checks[w.a2.id].total], [3, 4], 'the teacher still sees Abe\'s check');
  assert.deepEqual(view.bring, { seq: 2, view: VIEW });
  assert.equal((await M.bring(boss, w.s.id, VIEW)).seq, 3);
  assert.ok(logs.some(l => l.msg === 'manipulatives room resumed'));
  noRoomInLogs(w);
  A.ws.terminate(); T.ws.terminate();
  await sleep(20);
});

test('a reload (the room page) brings them back too; takers at once share one take', async () => {
  const w = await room();
  await busy(w);
  lifecycle.draining = true;
  await SOCK.drainLive();
  lifecycle.draining = false;
  const [x, y] = await Promise.all([H.resume(w.s.id), H.resume(w.s.id)]);
  assert.equal(x, true); assert.equal(y, true, 'the same take');
  assert.deepEqual(LIVE.handsOf(w.s.id).map(h => h.k), [w.a1.id]);
  // Again, through the page.
  lifecycle.draining = true;
  await SOCK.drainLive();
  lifecycle.draining = false;
  const mine = await M.roomFor(w.a1, w.s.id);
  assert.deepEqual(mine.hands.map(h => h.k), [w.a1.id], 'Ada sees her own hand');
  assert.equal(await row(w.s.id), undefined);
});

test('nothing is taken while draining: not by a page, the socket\'s gate or the job', async () => {
  const w = await room();
  await busy(w);
  lifecycle.draining = true;
  await SOCK.drainLive();
  assert.equal(await H.resume(w.s.id), false);
  await M.roomFor(boss, w.s.id);
  assert.equal(await H.adoptParked(), 0);
  assert.ok(await row(w.s.id), 'still parked');
  assert.deepEqual(LIVE.handsOf(w.s.id), []);
  lifecycle.draining = false;
  assert.equal(await H.adoptParked(), 1, 'the job takes it once this instance runs');
  assert.deepEqual(LIVE.handsOf(w.s.id).map(h => h.k), [w.a1.id]);
});

test('after 10 minutes nothing comes back: the row is deleted and the room carries on with its boards', async () => {
  const w = await room();
  await busy(w);
  lifecycle.draining = true;
  await SOCK.drainLive();
  lifecycle.draining = false; logs.length = 0;
  await q.run('UPDATE manip_handoff SET expires_at=? WHERE sid=?', Date.now() - 1, w.s.id);
  const A = await open(w.a1, w.s.id);
  await sleep(30);
  assert.deepEqual(A.got.find(m => m.t === 'hi').hands, [], 'no hand back');
  assert.equal(await row(w.s.id), undefined, 'deleted');
  assert.deepEqual(LIVE.checksOf(w.s.id), {});
  assert.equal((await M.getSession(w.s.id)).status, 'active', 'the room runs on');
  assert.ok(logs.some(l => l.msg === 'manipulatives room handoff expired'));
  noRoomInLogs(w);
  A.ws.terminate();
  await sleep(20);
});

test('a session ended meanwhile, or a student who left the class, gets nothing back', async () => {
  const w = await room();
  await busy(w);
  M.handFor(w.s.id, w.a2.id, true);
  lifecycle.draining = true;
  await SOCK.drainLive();
  lifecycle.draining = false;
  // Abe leaves the class (his work goes): his hand and his check stay behind; Ada's come back.
  await S.removeFromClass(boss, w.A.id, w.a2.id);
  assert.equal(await H.adoptParked(), 1);
  assert.deepEqual(LIVE.handsOf(w.s.id).map(h => h.k), [w.a1.id]);
  assert.deepEqual(Object.keys(LIVE.checksOf(w.s.id)), []);
  // Ended (and opened again) after the park: nothing of the old room.
  LIVE.drop(w.s.id);
  const v = await room();
  await busy(v);
  lifecycle.draining = true;
  await SOCK.drainLive();
  lifecycle.draining = false;
  await M.end(boss, v.s.id);
  await sleep(5);
  await M.reopen(boss, v.s.id);
  assert.equal(await H.adoptParked(), 0);
  assert.equal(await row(v.s.id), undefined);
  assert.deepEqual(LIVE.handsOf(v.s.id), []);
});

test('backup and export copies of the SQLite file never hold a parked manipulatives room', sqliteOnly('a copy of the SQLite file'), async () => {
  const { db } = await import('../../server/db.js');
  const { scrubSqliteCopy } = await import('../../server/services/live-snapshot.js');
  await q.run("INSERT INTO manip_handoff(sid, data, created_at, expires_at) VALUES ('m1', 'parked-marker-zq9', 1, 2)");
  const file = path.join(os.tmpdir(), `oomba-manip-scrub-${process.pid}.db`);
  try {
    await db.backup(file);
    await scrubSqliteCopy(file);
    const { default: Database } = await import('better-sqlite3');
    const copy = new Database(file, { readonly: true });
    try { assert.equal(copy.prepare('SELECT COUNT(*) n FROM manip_handoff').get().n, 0); } finally { copy.close(); }
    assert.ok(!fs.readFileSync(file).includes('parked-marker-zq9'), 'not in a free page either');
    assert.ok(await row('m1'), 'the live database keeps it');
  } finally { fs.rmSync(file, { force: true }); }
});

test('Postgres keeps the parked rooms out of its write-ahead log (UNLOGGED)', async t => {
  if (process.env.DB_BACKEND !== 'pg') return t.skip('Postgres only');
  const r = await q.get("SELECT relpersistence FROM pg_class WHERE relname='manip_handoff'");
  assert.equal(r.relpersistence, 'u');
});
