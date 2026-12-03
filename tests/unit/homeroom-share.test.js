// Hub: a student shows their screen to the class (docs/decisions.md "Hub: a student shows their screen to the class (3 Dec
// 2026)"; services/homeroom-share.js, routes/homeroom.js /share, the projector's state poll):
//   - the class's teacher or aide asks; the desk shows the request; nothing shows until the student says yes; Not now is
//     told to the board and they may be asked again; consent is its own (a student in the room taps Share too);
//   - one at a time: a new yes replaces the student on the class screen; Stop sharing (student), Stop showing (teacher),
//     End class, a new live class, Pause screens, leaving the class, Absent or At home end it;
//   - the picture: at SHARE's rate and size, to the projector (its access: the teacher, an aide, a sub's link) and the
//     board; "waiting" when it is stale;
//   - never a sub's link or a student asking; never for Absent or At home or a student with no desk open;
//   - CLASS_SHARE off: every route 404, no poll carries share;
//   - memory only: nothing in homeroom_rooms.present, the audit or any table.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { q, now } = await import('../../server/db.js');
const { startSession, getUser, createUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HW = await import('../../server/services/homeroom-watch.js');
const SH = await import('../../server/services/homeroom-share.js');
const HA = await import('../../server/services/homeroom-aides.js');
const AT = await import('../../server/services/homeroom-attendance.js');
const { createApp } = await import('../../server/app.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
function session(u, { device = null } = {}) {
  let cookie = '';
  const sid = startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, u.id);
  if (device) q.run('UPDATE sessions SET class_device=? WHERE id=?', device, sid);
  return { cookie, sid };
}
async function call(p, { body, cookie = '' } = {}) {
  const headers = cookie ? { cookie } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, setCookie: r.headers.get('set-cookie') || '' };
}

const boss = createUser({ username: 'ShBoss', password: 'secret123', role: 'admin' });
const oak = S.createSchool(boss, { name: 'Share Oak' }).school;
const staff = name => getUser(S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' }).user.id);
const rivera = staff('Ms Rivera'), kim = staff('Mr Kim');
TOOLS.givePlan(rivera.id);
const cls = S.createClass(boss, oak.id, { name: 'Room 9', teacherId: rivera.id }).class;
const kidIn = n => { const u = getUser(S.createSchoolAccount(boss, oak.id, { rosterName: n }).user.id); S.addToClass(boss, cls.id, u.id); return getUser(u.id); };
const [ava, ben, cleo, dev] = ['Ava', 'Ben', 'Cleo', 'Dev'].map(kidIn);
Object.assign(config, { homeroom: true, homeroomUsers: [rivera.username.toLowerCase()], classShare: true });
assert.ok(HA.addStaff(rivera, cls, kim.id).ok);
const teacher = session(rivera).cookie, aide = session(kim).cookie;
const desks = Object.fromEntries([ava, ben, cleo, dev].map(u => [u.id, session(u, { device: cls.id })]));
const C = `/api/homeroom/${cls.id}`, DK = `/api/desk/${cls.id}`;
const deskOf = u => desks[u.id].cookie;
const deskState = u => call(`${DK}/state`, { cookie: deskOf(u) });
const ask = (u, cookie = teacher) => call(`${C}/share`, { cookie, body: { action: 'ask', studentId: u.id } });
const answer = (u, action) => call(`${DK}/share`, { cookie: deskOf(u), body: { action } });
const proj = (cookie = teacher, sv = '') => call(`${C}/state?v=&sc=${sv !== '' ? `&sv=${encodeURIComponent(sv)}` : ''}`, { cookie });
const pic = n => 'data:image/webp;base64,' + String.fromCharCode(65 + (n % 26)).repeat(3000);
const snap = (u, n = 0) => call(`${DK}/snap`, { cookie: deskOf(u), body: { img: pic(n), w: 640, h: 400, cur: [0.5, 0.5], on: '' } });
const pulse = (cookie = teacher) => call(`${C}/pulse?hv=`, { cookie });
// (End class ends the class sign-in's sessions: each desk signs in again, through the class sign-in)
const fresh = async () => {
  H.setLive(rivera, cls, 'end'); H.setLive(rivera, cls, 'start');
  for (const u of [ava, ben, cleo, dev]) { desks[u.id] = session(u, { device: cls.id }); assert.equal((await deskState(u)).status, 200); }
};

test('ask, yes, the picture on the projector and the board, stop by the student', async () => {
  await fresh();
  assert.equal(HW.seeOf(cls, ava.id), 'room', 'Ava is in the room: the teacher may watch her');
  // being in the room is not consent to the class screen: nothing shows before her yes
  assert.equal((await snap(ava)).json.watch, '', 'nobody watches, nothing shared: no picture taken');
  const a = await ask(ava);
  assert.equal(a.status, 200, a.text);
  assert.deepEqual(a.json.share.on, null);
  assert.ok(a.json.share.asked[ava.id]);
  const st = await deskState(ava);
  assert.equal(st.json.share.ask, true);
  assert.equal(st.json.share.by, 'Ms Rivera');
  assert.equal((await proj()).json.share, null, 'the projector shows nothing before the yes');
  assert.equal(SH.sharedSid(cls), '');
  // her yes
  const y = await answer(ava, 'yes');
  assert.equal(y.status, 200, y.text);
  assert.deepEqual(y.json.share, { on: true });
  assert.equal(SH.sharedSid(cls), ava.id);
  assert.equal((await deskState(ava)).json.watch.watch, 'share', 'her game page is asked for pictures at the share rate');
  assert.equal((await deskState(ava)).json.watch.every, HW.SHARE.every);
  // waiting until a picture comes
  let p = (await proj()).json.share;
  assert.equal(p.name, 'Ava'); assert.equal(p.waiting, true); assert.equal(p.img, undefined);
  const s1 = await snap(ava, 1);
  assert.equal(s1.status, 200, s1.text); assert.equal(s1.json.watch, 'share');
  p = (await proj()).json.share;
  assert.equal(p.waiting, false); assert.equal(p.img, pic(1)); assert.equal(p.w, 640);
  // the version the projector has: no picture again
  const again = (await proj(teacher, p.v)).json.share;
  assert.equal(again.img, undefined); assert.equal(again.v, p.v);
  // the fast picture poll, for the projector's viewers (teacher, aide)
  assert.equal((await call(`${C}/share?sv=`, { cookie: aide })).json.share.img, pic(1));
  // too soon for the share rate
  assert.equal((await snap(ava, 2)).status, 429);
  // too big for it
  const big = await call(`${DK}/snap`, { cookie: deskOf(ava), body: { img: 'data:image/webp;base64,' + 'A'.repeat(HW.SHARE.bytes + 10), w: 640, h: 400 } });
  assert.equal(big.status, 413);
  // the board: the share, and her picture on her desk tile
  const b = await call(`${C}/pulse?hv=&w=${ava.id}`, { cookie: teacher });
  assert.deepEqual(b.json.share.on.sid, ava.id);
  assert.equal(b.json.screens[ava.id].img, pic(1));
  // stale: the projector waits
  const r = HW._rooms.get(cls.id); r.snaps.get(ava.id).at = now() - HW.STALE_MS - 1000;
  p = (await proj()).json.share;
  assert.equal(p.waiting, true); assert.equal(p.img, undefined); assert.equal(p.name, 'Ava');
  // she stops
  const stop = await answer(ava, 'stop');
  assert.equal(stop.status, 200); assert.deepEqual(stop.json.share, {});
  assert.equal((await proj()).json.share, null);
  assert.equal((await deskState(ava)).json.share.on, undefined);
});

test('Not now is told to the board; ask again; a student not watched may still share with her yes', async () => {
  await fresh();
  // Dev signed in at home: not in the room, not watched, but his desk is open
  const home = session(dev);
  desks[dev.id] = home;
  q.run('DELETE FROM sessions WHERE user_id=? AND class_device=?', dev.id, cls.id);
  assert.equal((await deskState(dev)).status, 200);
  assert.equal(HW.seeOf(cls, dev.id), 'none');
  assert.equal((await ask(dev)).status, 200);
  const no = await answer(dev, 'no');
  assert.equal(no.status, 200); assert.deepEqual(no.json.share, {});
  const b = await pulse();
  assert.ok(b.json.share.nos[dev.id], 'the board hears Not now');
  assert.deepEqual(b.json.share.asked, {});
  // answering twice: nothing asked any more
  assert.equal((await answer(dev, 'yes')).status, 400);
  // ask again: yes
  assert.equal((await ask(dev)).status, 200);
  assert.equal((await pulse()).json.share.nos[dev.id], undefined);
  assert.equal((await answer(dev, 'yes')).status, 200);
  assert.equal(SH.sharedSid(cls), dev.id);
  // his picture reaches the projector and the board, though the teacher may not watch him
  assert.equal(HW.mayWatch(cls, dev.id), false);
  assert.equal((await snap(dev, 3)).json.watch, 'share');
  assert.equal((await proj()).json.share.img, pic(3));
  const t = await call(`${C}/pulse?hv=&w=${dev.id}`, { cookie: teacher });
  assert.equal(t.json.screens[dev.id].img, pic(3));
  // never his pad or board for that
  assert.deepEqual(t.json.pads, {});
  // stopped: the picture goes from the board (not watched)
  assert.equal((await call(`${C}/share`, { cookie: teacher, body: { action: 'stop' } })).status, 200);
  assert.equal((await snap(dev, 4)).json.watch, '');
  const t2 = await call(`${C}/pulse?hv=&w=${dev.id}`, { cookie: teacher });
  assert.equal(t2.json.screens[dev.id], undefined);
});

test('one at a time: a new yes replaces; the aide asks and stops; Stop showing', async () => {
  await fresh();
  assert.equal((await ask(ava)).status, 200);
  assert.equal((await ask(ben, aide)).status, 200, 'an aide may ask');
  assert.equal((await answer(ava, 'yes')).status, 200);
  assert.equal(SH.sharedSid(cls), ava.id);
  assert.equal((await answer(ben, 'yes')).status, 200);
  assert.equal(SH.sharedSid(cls), ben.id, 'Ben replaces Ava');
  assert.deepEqual((await deskState(ava)).json.share, {});
  assert.deepEqual((await deskState(ben)).json.share, { on: true });
  // asking the one on screen: still on
  assert.equal((await ask(ben)).json.share.on.sid, ben.id);
  // the aide stops it
  const s = await call(`${C}/share`, { cookie: aide, body: { action: 'stop' } });
  assert.equal(s.status, 200, s.text); assert.equal(s.json.share.on, null);
  assert.equal(SH.sharedSid(cls), '');
});

test('End class, a new live class, Pause screens, Absent, At home and leaving the class end it', async () => {
  const on = async u => { assert.equal((await ask(u)).status, 200); assert.equal((await answer(u, 'yes')).status, 200); assert.equal(SH.sharedSid(cls), u.id); };
  await fresh(); await on(ava);
  H.setLive(rivera, cls, 'end');
  assert.equal(SH.sharedSid(cls), ''); assert.equal(SH._shares.has(cls.id), false);
  await fresh(); await on(ava);
  assert.equal((await ask(ben)).status, 200);
  H.setLive(rivera, cls, 'pause');
  assert.equal(SH.sharedSid(cls), '');
  assert.equal((await ask(ben)).json.code, 'sharePaused');
  H.setLive(rivera, cls, 'resume');
  assert.equal(SH.sharedSid(cls), '', 'not back after Resume');
  assert.deepEqual((await deskState(ben)).json.share, {}, 'the request went with Pause too');
  // a new live class (the old one ran out and another started)
  await on(ava);
  q.run('UPDATE homeroom_rooms SET live_at=? WHERE class_id=?', now() - 1000, cls.id);
  assert.equal(SH.sharedSid(cls), '');
  // marked Absent, At home
  await fresh(); await on(ava);
  assert.ok(AT.mark(rivera, cls, ava.id, 'absent').ok);
  assert.equal(SH.sharedSid(cls), '');
  assert.equal((await ask(ava)).json.code, 'shareAway');
  assert.ok(AT.mark(rivera, cls, ava.id, '').ok);
  await on(cleo);
  assert.ok(AT.mark(rivera, cls, cleo.id, 'home').ok);
  assert.equal(SH.sharedSid(cls), '');
  assert.ok(AT.mark(rivera, cls, cleo.id, '').ok);
  // leaving the class
  await on(ben);
  S.removeFromClass(boss, cls.id, ben.id);
  assert.equal(SH.sharedSid(cls), '');
  S.addToClass(boss, cls.id, ben.id);
});

test('who: never a sub\'s link or a student asking; never a student with no desk open; flag off is 404', async () => {
  await fresh();
  // a student asks for a classmate: the teacher's address is not theirs
  assert.equal((await call(`${C}/share`, { cookie: deskOf(ben), body: { action: 'ask', studentId: ava.id } })).status, 404);
  // a sub's link: the projector, and nothing else
  const lk = await call(`${C}/sub-links`, { cookie: teacher, body: { action: 'create', day: 'today' } });
  assert.equal(lk.status, 200, lk.text);
  const open = await call(`/sub/${lk.json.url.split('/sub/')[1]}`);
  const sub = (open.setCookie.match(/hr_sub=[^;]*/) || [''])[0];
  assert.ok(sub);
  assert.equal((await call(`${C}/share`, { cookie: sub, body: { action: 'ask', studentId: ava.id } })).status, 403);
  assert.equal((await call(`${C}/share`, { cookie: sub, body: { action: 'stop' } })).status, 403);
  assert.equal(SH.ask(null, cls, ava.id).code, 'notFound');
  assert.equal(SH.ask(ben, cls, ava.id).code, 'notFound');
  // the projector's access: the sub's projector gets the picture
  assert.equal((await ask(ava)).status, 200); assert.equal((await answer(ava, 'yes')).status, 200);
  assert.equal((await snap(ava, 5)).status, 200);
  assert.equal((await call(`${C}/share?sv=`, { cookie: sub })).json.share.img, pic(5));
  assert.equal((await call(`${C}/state?v=`, { cookie: sub })).json.share.name, 'Ava');
  // only a desk's own answer: the teacher can't answer for her
  assert.equal((await call(`${DK}/share`, { cookie: teacher, body: { action: 'yes' } })).status, 404);
  // a student not in the room whose desk isn't open: cannot be asked
  const zed = kidIn('Zed');
  assert.equal(HW.seeOf(cls, zed.id), 'none');
  assert.equal((await ask(zed)).json.code, 'shareNotHere');
  // not in the class
  assert.equal((await ask(rivera)).json.code, 'notInClass');
  // CLASS_SHARE off: nothing answers, no poll carries it
  config.classShare = false;
  try {
    assert.equal((await ask(ava)).status, 404);
    assert.equal((await call(`${C}/share?sv=`, { cookie: teacher })).status, 404);
    assert.equal((await answer(ava, 'stop')).status, 404);
    assert.equal('share' in (await proj()).json, false);
    assert.equal('share' in (await deskState(ava)).json, false);
    assert.equal('share' in (await pulse()).json, false);
    assert.equal(SH.sharedSid(cls), '');
    assert.equal((await snap(ava, 6)).json.watch, '', 'no share picture with the flag off');
    const hub = await call(`/class/${cls.id}/hub`, { cookie: teacher });
    assert.doesNotMatch(hub.text, /"classShare":true/);
  } finally { config.classShare = true; }
  const hub = await call(`/class/${cls.id}/hub`, { cookie: teacher });
  assert.match(hub.text, /"classShare":true/);
});

test('memory only: no share state or picture in the database', async () => {
  await fresh();
  const before = q.get('SELECT COUNT(*) n FROM audit_log').n;
  assert.equal((await ask(ava)).status, 200); assert.equal((await answer(ava, 'yes')).status, 200);
  assert.equal((await snap(ava, 7)).status, 200);
  assert.equal((await proj()).json.share.img, pic(7));
  assert.equal(q.get('SELECT COUNT(*) n FROM audit_log').n, before, 'nothing audited');
  const room = q.get('SELECT * FROM homeroom_rooms WHERE class_id=?', cls.id);
  assert.ok(!room.present, 'homeroom_rooms.present stays empty: nothing about a student');
  // no table holds the picture or her id beside a share
  for (const { name } of q.all("SELECT name FROM sqlite_master WHERE type='table'")) {
    const cols = q.all(`PRAGMA table_info(${JSON.stringify(name)})`).filter(c => /TEXT/i.test(c.type || '')).map(c => c.name);
    for (const col of cols) assert.equal(q.get(`SELECT COUNT(*) n FROM ${JSON.stringify(name)} WHERE ${JSON.stringify(col)} LIKE ?`, `%${pic(7).slice(30, 60)}%`).n, 0, `${name}.${col}`);
  }
});

test('the chat\'s how-to (hub-share) is named only while CLASS_SHARE is on', async () => {
  const HELP = await import('../../server/services/companion-help.js');
  assert.ok(HELP.tasksFor(rivera).includes('hub-share'));
  const h = HELP.howTo(rivera, 'hub-share', { page: { classId: cls.id } });
  assert.ok(!h.error, h.error);
  assert.match(h.steps.join('\n'), /\*\*Ask to show to the class\*\*/);
  assert.match(h.steps.join('\n'), /\*\*Share with the class\*\*/);
  assert.match(h.steps.join('\n'), /\*\*Stop showing\*\*/);
  assert.doesNotMatch(h.steps.join('\n'), /\bgame\b|—/);
  config.classShare = false;
  try {
    assert.ok(!HELP.tasksFor(rivera).includes('hub-share'));
    assert.ok(HELP.howTo(rivera, 'hub-share', { page: { classId: cls.id } }).error);
  } finally { config.classShare = true; }
});
