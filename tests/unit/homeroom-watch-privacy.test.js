// Hub privacy: who may be watched (docs/decisions.md "Hub privacy: aides, notebooks, watching"; services/homeroom-watch.js
// seeOf, routes/homeroom.js watchView, deskLive and the two /see routes):
//   - a student whose desk sessions all came from the class's own quick sign-in today (sessions.class_device), or whom
//     the teacher marked Here in the room today, is watched while class is live ('room');
//   - anyone else (a normal sign-in at home or on a personal device, a session from another day, a second device that
//     is not the class sign-in) shows nothing on the board: no game picture, no Manipulatives board, no pad, no cursor,
//     no reading page, and look has no pad;
//   - opt-in: the teacher (never an aide) asks, the desk shows Allow / Not now, watching starts only after Allow, only
//     for that live class (End class and a new live class forget it), and Stop sharing ends it;
//   - Absent and At home: never watched and never asked;
//   - the indicator: whenever the board shows a desk's screen, that desk's poll says so ({ on }), in the room too, and
//     the desk's page carries "Your teacher can see your screen".
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { now, q } = await import('../../server/db.js');
const { startSession, getUser } = await import('../../server/auth.js');
const { createUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HV = await import('../../server/services/homeroom-live.js');
const HW = await import('../../server/services/homeroom-watch.js');
const HA = await import('../../server/services/homeroom-aides.js');
const AT = await import('../../server/services/homeroom-attendance.js');
const { createApp } = await import('../../server/app.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
/** A session for this account: { cookie, sid }; device: the class whose sign-in opened it; at: when it was opened. */
async function session(u, { device = null, at = null } = {}) {
  let cookie = '';
  const sid = await startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, u.id);
  if (device) await q.run('UPDATE sessions SET class_device=? WHERE id=?', device, sid);
  if (at) await q.run('UPDATE sessions SET created_at=? WHERE id=?', at, sid);
  return { cookie, sid };
}
async function call(p, { body, cookie = '' } = {}) {
  const headers = cookie ? { cookie } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json };
}

const boss = await createUser({ username: 'HpBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Privacy Oak' })).school;
const staff = async name => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id);
const rivera = await staff('Ms Rivera'), kim = await staff('Mr Kim');
await TOOLS.givePlan(rivera.id);
const cls = (await S.createClass(boss, oak.id, { name: 'Room 7', teacherId: rivera.id })).class;
const kidIn = async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); };
const [ava, ben, cleo, dev] = await Promise.all(['Ava Stone', 'Ben Hill', 'Cleo Park', 'Dev Rao'].map(kidIn));
Object.assign(config, { homeroom: true, homeroomUsers: [rivera.username.toLowerCase()] });
assert.ok((await HA.addStaff(rivera, cls, kim.id)).ok);
const teacher = (await session(rivera)).cookie, aide = (await session(kim)).cookie;
const C = `/api/homeroom/${cls.id}`, DK = `/api/desk/${cls.id}`;
const deskState = s => call(`${DK}/state`, { cookie: s.cookie });
const board = (ids, extra = '') => call(`${C}/pulse?hv=&w=${ids.map(u => u.id).join(',')}${extra}`, { cookie: teacher });
const pad = async u => await q.run('INSERT INTO homeroom_doodles(class_id, user_id, strokes, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id, user_id) DO UPDATE SET strokes=excluded.strokes, updated_at=excluded.updated_at', cls.id, u.id, JSON.stringify([{ c: '#141414', pts: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }] }]), Date.now());
const PIC = 'data:image/webp;base64,' + 'A'.repeat(2000);
const snap = s => call(`${DK}/snap`, { cookie: s.cookie, body: { img: PIC, w: 240, h: 150, cur: [0.5, 0.5], on: '' } });
for (const u of [ava, ben, cleo, dev]) await pad(u);

test('in the room: the class sign-in today, or marked Here; everyone else shows nothing on the board', async () => {
  await H.setLive(rivera, cls, 'start');
  const avaRoom = await session(ava, { device: cls.id });        // the class code or QR, then her picture password
  const benHome = await session(ben);                             // signed in at home on his own device
  const cleoOld = await session(cleo, { device: cls.id, at: now() - 86400e3 });   // a class sign-in from another day
  const devHome = await session(dev);
  for (const s of [avaRoom, benHome, devHome]) assert.equal((await deskState(s)).status, 200);
  // (a student's sign-in lasts 10 hours at most, so the site itself ends that one; the watch check refuses it anyway)
  await q.run('UPDATE sessions SET expires_at=? WHERE id=?', now() + 3600e3, cleoOld.sid);
  assert.equal(await HW.noteDesk(cls, cleo.id, cleoOld.sid), false);
  assert.ok((await AT.mark(rivera, cls, dev.id, 'present')).ok, 'the teacher marks Dev Here in the room');
  assert.equal(await HW.seeOf(cls, ava.id), 'room');
  assert.equal(await HW.seeOf(cls, ben.id), 'none');
  assert.equal(await HW.seeOf(cls, cleo.id), 'none', 'a sign-in from another day is not today\'s class');
  assert.equal(await HW.seeOf(cls, dev.id), 'room');
  for (const [u, s] of [[ava, avaRoom], [ben, benHome], [dev, devHome]]) await call(`${DK}/pulse`, { cookie: s.cookie, body: { where: 'desk', idle: 1, cur: [[0, 0.2, 0.3], [200, 0.4, 0.5]] } });
  const b = await board([ava, ben, cleo, dev]);
  assert.equal(b.status, 200);
  assert.deepEqual(Object.keys(b.json.pads).sort(), [ava.id, dev.id].sort(), 'pads of the students in the room only');
  assert.equal(b.json.desks[ava.id].see, 'room'); assert.equal(b.json.desks[ben.id].see, 'none');
  assert.ok(b.json.desks[ava.id].cur, 'a cursor in the room'); assert.equal(b.json.desks[ben.id].cur, undefined, 'never one from home');
  // look: the pad only in the room
  const la = await call(`${C}/look/${ava.id}`, { cookie: teacher }), lb = await call(`${C}/look/${ben.id}`, { cookie: teacher });
  assert.equal(la.json.strokes.length, 1); assert.equal(la.json.see, 'room');
  assert.deepEqual(lb.json.strokes, []); assert.equal(lb.json.see, 'none');
  // a game's picture: Ava's is taken, Ben's is refused
  await call(`${DK}/pulse`, { cookie: avaRoom.cookie, body: { where: 'game', idle: 1 } });
  await call(`${DK}/pulse`, { cookie: benHome.cookie, body: { where: 'game', idle: 1 } });
  await board([ava, ben]);
  assert.equal((await snap(avaRoom)).json.ok, true);
  assert.equal((await snap(benHome)).json.code, 'notWatched');
  assert.deepEqual(Object.keys((await board([ava, ben])).json.screens), [ava.id]);
  // a second device that is not the class sign-in: not in the room any more (both sessions must be the room's)
  const avaPhone = await session(ava);
  await deskState(avaPhone);
  assert.equal(await HW.seeOf(cls, ava.id), 'none');
  assert.equal((await snap(avaRoom)).json.code, 'notWatched');
  assert.ok(!((await board([ava])).json.pads || {})[ava.id]);
  await q.run('DELETE FROM sessions WHERE id=?', avaPhone.sid);
  await H.setLive(rivera, cls, 'end');
});

test('the indicator: a watched desk always hears it, in the room too; the desk page carries the words', async () => {
  await H.setLive(rivera, cls, 'start');
  const s = await session(ava, { device: cls.id });
  assert.deepEqual((await deskState(s)).json.screen, {}, 'nobody looks yet');
  await board([ava]);
  assert.deepEqual((await deskState(s)).json.screen, { on: true, room: true });
  // Pause screens: no game picture is taken, and while the board still shows the desk the desk still says so
  await H.setLive(rivera, cls, 'pause');
  await board([ava]);
  assert.equal((await snap(s)).json.code, 'notWatched');
  assert.deepEqual((await deskState(s)).json.screen, { on: true, room: true });
  await H.setLive(rivera, cls, 'resume');
  // the board stops looking (another view, closed): after a few seconds the desk stops saying so
  assert.deepEqual(await HW.deskView(cls, ava.id, now() + HW.WATCH_MS + 1000), {});
  const page = await call(`/class/${cls.id}/desk`, { cookie: s.cookie });
  assert.equal(page.status, 200);
  assert.match(page.text, /Your teacher can see your screen/); assert.match(page.text, /Your teacher wants to see your screen/);
  await H.setLive(rivera, cls, 'end');
  assert.equal((await deskState(s)).json.screen, undefined, 'no live class: nothing');
});

test('opt-in: the teacher asks, the desk says Allow or Not now; watching starts after Allow, for this live class only', async () => {
  await H.setLive(rivera, cls, 'start');
  const s = await session(ben);
  await deskState(s);
  assert.equal(await HW.seeOf(cls, ben.id), 'none');
  // an aide cannot ask (the gate), nor anyone else; a student can't answer what was never asked
  assert.equal((await call(`${C}/see`, { cookie: aide, body: { studentId: ben.id } })).status, 403);
  assert.equal((await call(`${DK}/see`, { cookie: s.cookie, body: { allow: true } })).json.code, 'noAsk');
  assert.equal(await HW.seeOf(cls, ben.id), 'none');
  // the teacher asks: the desk shows the request, the board still shows nothing
  const a = await call(`${C}/see`, { cookie: teacher, body: { studentId: ben.id } });
  assert.equal(a.status, 200); assert.equal(a.json.see, 'asked'); assert.match(a.json.toast, /Asked to see their screen/);
  assert.deepEqual((await deskState(s)).json.screen, { ask: true });
  assert.ok(!((await board([ben])).json.pads || {})[ben.id]);
  // Not now: still private
  const no = await call(`${DK}/see`, { cookie: s.cookie, body: { allow: false } });
  assert.equal(no.status, 200); assert.equal(await HW.seeOf(cls, ben.id), 'declined');
  assert.ok(!((await board([ben])).json.pads || {})[ben.id]);
  assert.deepEqual((await deskState(s)).json.screen, {});
  // asked again, Allow: watched, and the desk says so with Stop sharing
  assert.equal((await call(`${C}/see`, { cookie: teacher, body: { studentId: ben.id } })).json.see, 'asked');
  const yes = await call(`${DK}/see`, { cookie: s.cookie, body: { allow: true } });
  assert.equal(yes.status, 200); assert.equal(await HW.seeOf(cls, ben.id), 'allowed');
  assert.ok((await board([ben])).json.pads[ben.id], 'his pad now');
  assert.deepEqual((await deskState(s)).json.screen, { on: true, allowed: true });
  assert.equal((await call(`${C}/look/${ben.id}`, { cookie: teacher })).json.strokes.length, 1);
  // Stop sharing: private again at once
  assert.equal((await call(`${DK}/see`, { cookie: s.cookie, body: { allow: false } })).status, 200);
  assert.equal(await HW.seeOf(cls, ben.id), 'declined');
  assert.deepEqual((await call(`${C}/look/${ben.id}`, { cookie: teacher })).json.strokes, []);
  // allowed again, then End class and a new live class: forgotten
  await HW.askToSee(rivera, cls, ben.id); assert.ok((await HW.answerSee(ben, cls, true)).ok);
  assert.equal(await HW.seeOf(cls, ben.id), 'allowed');
  await H.setLive(rivera, cls, 'end'); await H.setLive(rivera, cls, 'start');
  await deskState(s);
  assert.equal(await HW.seeOf(cls, ben.id), 'none', 'only for that live class');
  // not live: nobody is asked
  await H.setLive(rivera, cls, 'end');
  assert.equal((await HW.askToSee(rivera, cls, ben.id)).code, 'notLive');
});

test('Absent and At home: never watched and never asked, whatever the sign-in', async () => {
  await H.setLive(rivera, cls, 'start');
  const s = await session(cleo, { device: cls.id });
  await deskState(s);
  assert.equal(await HW.seeOf(cls, cleo.id), 'room');
  for (const st of ['home', 'absent']) {
    assert.ok((await AT.mark(rivera, cls, cleo.id, st)).ok);
    assert.equal(await HW.seeOf(cls, cleo.id), 'never');
    assert.equal(await HW.mayWatch(cls, cleo.id), false);
    const r = await call(`${C}/see`, { cookie: teacher, body: { studentId: cleo.id } });
    assert.equal(r.status, 400); assert.equal(r.json.code, 'watchAway');
    assert.ok(!((await board([cleo])).json.pads || {})[cleo.id]);
    assert.deepEqual((await deskState(s)).json.screen, {});
  }
  // Here again (the teacher's mark): in the room
  assert.ok((await AT.mark(rivera, cls, cleo.id, 'present')).ok);
  assert.equal(await HW.seeOf(cls, cleo.id), 'room');
  assert.equal(await AT.statusOf(cls.id, cleo.id), '', 'Here is not an absence');
  assert.deepEqual((await AT.marksToday(cls.id))[cleo.id], undefined);
  assert.equal((await AT.presentToday(cls.id))[cleo.id], true);
  // only the class's teachers mark Here (an aide never marks; a sub marks Absent and At home only)
  assert.equal((await AT.mark(kim, cls, cleo.id, 'present')).code, 'forbidden');
  await H.setLive(rivera, cls, 'end');
});
