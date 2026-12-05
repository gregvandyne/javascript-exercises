// A live room across a deploy (docs/decisions.md "Zero-downtime deploys: live handoff (5 Dec 2026)"; owner decision 4
// of docs/plans/zero-downtime-deploys.md; services/classlive-sessions.js park/resume, services/live-snapshot.js):
//   - the snapshot keeps Maps and Sets and never a socket, a timer or a function; a game's own state stays data;
//   - at SIGTERM a room in play is paused and parked in one live_handoff row (10 minutes), its devices closed with 4503
//     (no bye: they reconnect as after a Wi-Fi blip), no results saved yet, nothing about the room logged;
//   - after a restart (SQLite: one process) the first device back brings it: paused, seats, scores, teams, settings
//     and questions as they were; the host's Resume carries on; the row is gone;
//   - a join by code, the host's next room and the minute's job bring it back too; takers at once get one copy;
//   - a draining instance never takes one; a row past its 10 minutes is ended with its results saved, then deleted.
import { reset, call, socket, open, hostSocket, player, sleep, cookieFor, LS, LSock, teacher, cls, mia, leo, q, logs } from './_live.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sqliteOnly } from './_backend.js';

const { lifecycle } = await import('../../server/services/health.js');
const { pack, unpack } = await import('../../server/services/live-snapshot.js');

test.beforeEach(async () => { reset(); lifecycle.draining = false; await q.run('DELETE FROM live_handoff'); });
test.after(() => { lifecycle.draining = false; });

const row = async sid => await q.get('SELECT sid, code, host_id, created_at, expires_at FROM live_handoff WHERE sid=?', sid);
const ITEMS = [{ q: 'Two plus two?', choices: ['4', '5'], answer: 0, secs: 20 }, { q: 'Three plus three?', choices: ['6', '7'], answer: 0, secs: 20 }];

test('the snapshot: Maps and Sets come back; sockets, timers and functions never go in; a tag in game state stays data', () => {
  const timer = setTimeout(() => {}, 1000); clearTimeout(timer);
  class Sock { send() {} }
  const room = {
    seats: new Map([[1, { no: 1, nick: 'Blue Fox', items: new Map([[0, { ok: true }]]), conn: new Sock() }]]),
    banned: new Set(['x']), t: timer, fn: () => 1, nested: [new Set([1, 2]), null, 3],
    state: { $lv: 'm', v: [[1, 2]] }, n: 0, s: 'text',
  };
  const back = unpack(pack(room));
  assert.ok(back.seats instanceof Map); assert.ok(back.seats.get(1).items instanceof Map);
  assert.deepEqual(back.seats.get(1).items.get(0), { ok: true });
  assert.equal(back.seats.get(1).conn, undefined, 'a socket is not data');
  assert.ok(back.banned instanceof Set); assert.ok(back.banned.has('x'));
  assert.equal(back.t, undefined); assert.equal(back.fn, undefined);
  assert.ok(back.nested[0] instanceof Set); assert.deepEqual(back.nested.slice(1), [null, 3]);
  assert.deepEqual(back.state, { $lv: 'm', v: [[1, 2]] }, 'a game\'s state that looks like a tag stays a plain object');
  assert.equal(back.n, 0); assert.equal(back.s, 'text');
  const loop = { a: 1, shared: { x: 1 } }; loop.self = loop; loop.again = loop.shared;
  assert.deepEqual(unpack(pack(loop)), { a: 1, shared: { x: 1 }, again: { x: 1 } }, 'a cycle is cut; a shared object is written twice');
});

test('a deploy parks a room in play; after a restart the first device back brings it, paused, as it was; Resume carries on', async () => {
  const s = await open(teacher, { mode: 'battle', items: ITEMS, audience: 'class', classId: cls.id });
  const hostTok = LS.hostToken(s);
  const h = await hostSocket(s, teacher);
  const a = await player(s, mia), b = await player(s, leo);
  h.send({ t: 'h', a: 'start' }); a.send({ t: 'rdy' }); b.send({ t: 'rdy' });
  const q0 = await a.next('q');
  await LS.answer(s, s.seats.get(a.join.seat), { t: 'an', i: 0, c: q0.choices.indexOf('4'), e: 0 }, q0.at + 300);
  const score = s.seats.get(a.join.seat).score, seats = s.seats.size, maxPlayers = s.settings.maxPlayers;
  assert.ok(s.qz.answers.has(a.join.seat), 'an answer given before the deploy');
  logs.length = 0;
  // SIGTERM: the socket layer's drain (index.js stop) parks it, then closes every socket with 4503.
  assert.equal(await LSock.drainLive(), 1);
  assert.equal((await a.next('ph', m => m.phase === 'paused')).phase, 'paused', 'the devices saw it pause');
  assert.deepEqual(await Promise.all([a.closed, b.closed, h.closed]), [4503, 4503, 4503]);
  assert.ok(!a.msgs.some(m => m.t === 'bye'), 'no bye: the device reconnects, as after a Wi-Fi blip');
  assert.equal(LS.get(s.id), null, 'this instance forgot it');
  const r = await row(s.id);
  assert.equal(r.code, s.code); assert.equal(r.host_id, teacher.id);
  assert.equal(Number(r.expires_at) - Number(r.created_at), LS.HANDOFF_MS);
  assert.equal(await q.get('SELECT id FROM live_runs WHERE id=?', s.id), undefined, 'not ended: no results yet');
  const said = JSON.stringify(logs);
  for (const secret of [s.code, 'Mia', 'Leo', 'Two plus two']) assert.ok(!said.includes(secret), `never logged: ${secret}`);

  // A restart (SQLite: one process): memory is gone; the first device back brings the room.
  LS._reset();
  const a2 = socket({ cookie: await cookieFor(mia.id) });
  const wel = await a2.hello(a.join.tok);
  assert.equal(wel.phase, 'paused');
  const back = LS.get(s.id);
  assert.ok(back && back !== s);
  assert.equal(back.seats.size, seats);
  assert.equal(back.seats.get(a.join.seat).score, score, 'the score as it was');
  assert.equal(back.settings.maxPlayers, maxPlayers);
  assert.ok(back.seats instanceof Map && back.banned instanceof Set);
  assert.equal(back.qz.i, 0, 'the question it was on');
  assert.ok(back.qz.answers instanceof Map && back.qz.answers.has(a.join.seat), 'the answer given is kept');
  assert.equal(await row(s.id), undefined, 'the row is deleted when taken');
  assert.equal(LS.byJoinCode(s.code), back, 'its code joins again');
  // The host comes back and resumes: the question goes on.
  const h2 = socket({ cookie: await cookieFor(teacher.id) });
  await h2.hello(hostTok);
  h2.send({ t: 'h', a: 'resume' });
  await a2.next('ph', m => m.phase === 'playing');
  const b2 = socket({ cookie: await cookieFor(leo.id) });
  assert.equal((await b2.hello(b.join.tok)).seat, b.join.seat, 'the other player has the same seat');
  for (const c of [a2, b2, h2]) c.ws.close();
  await LS.endSession(back.id);
});

test('a join by code, the host\'s next room and the job bring a parked room back; takers at once get one copy', async () => {
  const s1 = await open(teacher, { mode: 'battle', items: ITEMS, audience: 'open' });
  await LS.drainLiveSessions();
  LS._reset();
  const j = await call('/api/live/join', { method: 'POST', body: { code: s1.code } });
  assert.equal(j.status, 200, j.text);
  assert.ok(LS.get(s1.id)); assert.equal(await row(s1.id), undefined);
  await LS.endSession(s1.id);

  const s2 = await open(teacher, { mode: 'battle', items: ITEMS, audience: 'open' });
  await LS.drainLiveSessions(); LS._reset();
  const again = await LS.createSession(teacher, { mode: 'battle', items: ITEMS, audience: 'open' });
  assert.equal(again.code, 'hasOpen', 'never two open rooms'); assert.equal(again.sid, s2.id);
  await LS.endSession(s2.id);

  const s3 = await open(teacher, { mode: 'battle', items: ITEMS, audience: 'open' });
  await LS.drainLiveSessions(); LS._reset();
  const got = await Promise.all([LS.resume(s3.id), LS.resume(s3.id), LS.resumeCode(s3.code), LS.resume(s3.id)]);
  assert.ok(got[0]); assert.ok(got.every(x => x === got[0]), 'one copy');
  await LS.endSession(s3.id);

  const s4 = await open(teacher, { mode: 'battle', items: ITEMS, audience: 'open' });
  await LS.drainLiveSessions(); LS._reset();
  assert.equal(await LS.adoptParked(), 1, 'the minute\'s job');
  assert.ok(LS.get(s4.id)); assert.equal(LS.hostSession(teacher.id), LS.get(s4.id));
  await LS.endSession(s4.id);
});

test('a draining instance never takes a parked room; a row past its 10 minutes is ended with its results saved, then deleted', async () => {
  const s = await open(teacher, { mode: 'battle', items: ITEMS, audience: 'class', classId: cls.id });
  const h = await hostSocket(s, teacher); const a = await player(s, mia);
  h.send({ t: 'h', a: 'start' }); a.send({ t: 'rdy' });
  await a.next('q');
  await LS.drainLiveSessions(); LS._reset();
  lifecycle.draining = true;
  assert.equal(await LS.resume(s.id), null);
  assert.equal(await LS.adoptParked(), 0);
  assert.ok(await row(s.id), 'left for the next instance');
  lifecycle.draining = false;
  await q.run('UPDATE live_handoff SET expires_at=? WHERE sid=?', Date.now() - 1, s.id);
  await LS.adoptParked();
  const back = LS.get(s.id);
  assert.equal(back.phase, 'ended'); assert.equal(back.why, 'restart');
  assert.ok(await q.get('SELECT id FROM live_runs WHERE id=?', s.id), 'its results are saved');
  assert.equal(await row(s.id), undefined);
  h.ws.close(); a.ws.close();
});

test('a room still loading comes back loading and counts down again', async () => {
  const s = await open(teacher, { mode: 'battle', items: ITEMS, audience: 'open' });
  const h = await hostSocket(s, teacher); const a = await player(s);
  h.send({ t: 'h', a: 'start' });
  await a.next('ph', m => m.phase === 'loading');
  await LSock.drainLive(); LS._reset();
  const a2 = socket();
  assert.equal((await a2.hello(a.join.tok)).phase, 'loading');
  a2.send({ t: 'rdy' });
  await a2.next('q', null, 3000);
  a2.ws.close();
  await sleep(10);
  await LS.endSession(s.id);
});

test('backup and export copies of the SQLite file never hold a parked room', sqliteOnly('a copy of the SQLite file'), async () => {
  const { db } = await import('../../server/db.js');
  const { scrubSqliteCopy } = await import('../../server/services/live-snapshot.js');
  await q.run("INSERT INTO live_handoff(sid, code, host_id, data, created_at, expires_at) VALUES ('s1', '1234567', 'h', 'seat Blue Fox', 1, 2)");
  const file = path.join(os.tmpdir(), `oomba-scrub-${process.pid}.db`);
  try {
    await db.backup(file);
    await scrubSqliteCopy(file);
    const { default: Database } = await import('better-sqlite3');
    const copy = new Database(file, { readonly: true });
    try { assert.equal(copy.prepare('SELECT COUNT(*) n FROM live_handoff').get().n, 0); } finally { copy.close(); }
    assert.ok(!fs.readFileSync(file).includes('Blue Fox'), 'not in a free page either');
    assert.ok(await row('s1'), 'the live database keeps it');
  } finally { fs.rmSync(file, { force: true }); }
});
