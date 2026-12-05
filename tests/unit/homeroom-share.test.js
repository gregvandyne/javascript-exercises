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
const { now, q } = await import('../../server/db.js');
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
async function session(u, { device = null } = {}) {
  let cookie = '';
  const sid = await startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, u.id);
  if (device) await q.run('UPDATE sessions SET class_device=? WHERE id=?', device, sid);
  return { cookie, sid };
}
async function call(p, { body, cookie = '' } = {}) {
  const headers = cookie ? { cookie } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, setCookie: r.headers.get('set-cookie') || '' };
}

const boss = await createUser({ username: 'ShBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Share Oak' })).school;
const staff = async name => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id);
const rivera = await staff('Ms Rivera'), kim = await staff('Mr Kim');
await TOOLS.givePlan(rivera.id);
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: rivera.id })).class;
const kidIn = async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); };
const [ava, ben, cleo, dev] = await Promise.all(['Ava', 'Ben', 'Cleo', 'Dev'].map(kidIn));
Object.assign(config, { homeroom: true, homeroomUsers: [rivera.username.toLowerCase()], classShare: true });
assert.ok((await HA.addStaff(rivera, cls, kim.id)).ok);
const teacher = (await session(rivera)).cookie, aide = (await session(kim)).cookie;
const desks = Object.fromEntries(await Promise.all(
  [ava, ben, cleo, dev].map(async u => [u.id, await session(u, { device: cls.id })])
));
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
  await H.setLive(rivera, cls, 'end'); await H.setLive(rivera, cls, 'start');
  for (const u of [ava, ben, cleo, dev]) { desks[u.id] = await session(u, { device: cls.id }); assert.equal((await deskState(u)).status, 200); }
};

test('ask, yes, the picture on the projector and the board, stop by the student', async () => {
  await fresh();
  assert.equal(await HW.seeOf(cls, ava.id), 'room', 'Ava is in the room: the teacher may watch her');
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
  assert.equal(await SH.sharedSid(cls), '');
  // her yes
  const y = await answer(ava, 'yes');
  assert.equal(y.status, 200, y.text);
  assert.deepEqual(y.json.share, { on: true });
  assert.equal(await SH.sharedSid(cls), ava.id);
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
  const home = await session(dev);
  desks[dev.id] = home;
  await q.run('DELETE FROM sessions WHERE user_id=? AND class_device=?', dev.id, cls.id);
  assert.equal((await deskState(dev)).status, 200);
  assert.equal(await HW.seeOf(cls, dev.id), 'none');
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
  assert.equal(await SH.sharedSid(cls), dev.id);
  // his picture reaches the projector and the board, though the teacher may not watch him
  assert.equal(await HW.mayWatch(cls, dev.id), false);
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
  assert.equal(await SH.sharedSid(cls), ava.id);
  assert.equal((await answer(ben, 'yes')).status, 200);
  assert.equal(await SH.sharedSid(cls), ben.id, 'Ben replaces Ava');
  assert.deepEqual((await deskState(ava)).json.share, {});
  assert.deepEqual((await deskState(ben)).json.share, { on: true });
  // asking the one on screen: still on
  assert.equal((await ask(ben)).json.share.on.sid, ben.id);
  // the aide stops it
  const s = await call(`${C}/share`, { cookie: aide, body: { action: 'stop' } });
  assert.equal(s.status, 200, s.text); assert.equal(s.json.share.on, null);
  assert.equal(await SH.sharedSid(cls), '');
});

test('End class, a new live class, Pause screens, Absent, At home and leaving the class end it', async () => {
  const on = async u => { assert.equal((await ask(u)).status, 200); assert.equal((await answer(u, 'yes')).status, 200); assert.equal(await SH.sharedSid(cls), u.id); };
  await fresh(); await on(ava);
  await H.setLive(rivera, cls, 'end');
  assert.equal(await SH.sharedSid(cls), ''); assert.equal(SH._shares.has(cls.id), false);
  await fresh(); await on(ava);
  assert.equal((await ask(ben)).status, 200);
  await H.setLive(rivera, cls, 'pause');
  assert.equal(await SH.sharedSid(cls), '');
  assert.equal((await ask(ben)).json.code, 'sharePaused');
  await H.setLive(rivera, cls, 'resume');
  assert.equal(await SH.sharedSid(cls), '', 'not back after Resume');
  assert.deepEqual((await deskState(ben)).json.share, {}, 'the request went with Pause too');
  // a new live class (the old one ran out and another started)
  await on(ava);
  await q.run('UPDATE homeroom_rooms SET live_at=? WHERE class_id=?', now() - 1000, cls.id);
  assert.equal(await SH.sharedSid(cls), '');
  // marked Absent, At home
  await fresh(); await on(ava);
  assert.ok((await AT.mark(rivera, cls, ava.id, 'absent')).ok);
  assert.equal(await SH.sharedSid(cls), '');
  assert.equal((await ask(ava)).json.code, 'shareAway');
  assert.ok((await AT.mark(rivera, cls, ava.id, '')).ok);
  await on(cleo);
  assert.ok((await AT.mark(rivera, cls, cleo.id, 'home')).ok);
  assert.equal(await SH.sharedSid(cls), '');
  assert.ok((await AT.mark(rivera, cls, cleo.id, '')).ok);
  // leaving the class
  await on(ben);
  await S.removeFromClass(boss, cls.id, ben.id);
  assert.equal(await SH.sharedSid(cls), '');
  await S.addToClass(boss, cls.id, ben.id);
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
  assert.equal((await SH.ask(null, cls, ava.id)).code, 'notFound');
  assert.equal((await SH.ask(ben, cls, ava.id)).code, 'notFound');
  // the projector's access: the sub's projector gets the picture
  assert.equal((await ask(ava)).status, 200); assert.equal((await answer(ava, 'yes')).status, 200);
  assert.equal((await snap(ava, 5)).status, 200);
  assert.equal((await call(`${C}/share?sv=`, { cookie: sub })).json.share.img, pic(5));
  assert.equal((await call(`${C}/state?v=`, { cookie: sub })).json.share.name, 'Ava');
  // only a desk's own answer: the teacher can't answer for her
  assert.equal((await call(`${DK}/share`, { cookie: teacher, body: { action: 'yes' } })).status, 404);
  // a student not in the room whose desk isn't open: cannot be asked
  const zed = await kidIn('Zed');
  assert.equal(await HW.seeOf(cls, zed.id), 'none');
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
    assert.equal(await SH.sharedSid(cls), '');
    assert.equal((await snap(ava, 6)).json.watch, '', 'no share picture with the flag off');
    const hub = await call(`/class/${cls.id}/hub`, { cookie: teacher });
    assert.doesNotMatch(hub.text, /"classShare":true/);
  } finally { config.classShare = true; }
  const hub = await call(`/class/${cls.id}/hub`, { cookie: teacher });
  assert.match(hub.text, /"classShare":true/);
});

test('memory only: no share state or picture in the database', async () => {
  await fresh();
  const before = (await q.get('SELECT COUNT(*) n FROM audit_log')).n;
  assert.equal((await ask(ava)).status, 200); assert.equal((await answer(ava, 'yes')).status, 200);
  assert.equal((await snap(ava, 7)).status, 200);
  assert.equal((await proj()).json.share.img, pic(7));
  assert.equal((await q.get('SELECT COUNT(*) n FROM audit_log')).n, before, 'nothing audited');
  const room = await q.get('SELECT * FROM homeroom_rooms WHERE class_id=?', cls.id);
  assert.ok(!room.present, 'homeroom_rooms.present stays empty: nothing about a student');
  // no table holds the picture or her id beside a share
  for (const { name } of await q.all("SELECT name FROM sqlite_master WHERE type='table'")) {
    const cols = (await q.all(`SELECT * FROM pragma_table_info('${name}')`)).filter(c => /TEXT/i.test(c.type || '')).map(c => c.name);
    for (const col of cols) assert.equal((await q.get(`SELECT COUNT(*) n FROM ${JSON.stringify(name)} WHERE ${JSON.stringify(col)} LIKE ?`, `%${pic(7).slice(30, 60)}%`)).n, 0, `${name}.${col}`);
  }
});

test('the chat\'s how-to (hub-share) is named only while CLASS_SHARE is on', async () => {
  const HELP = await import('../../server/services/companion-help.js');
  assert.ok((await HELP.tasksFor(rivera)).includes('hub-share'));
  const h = await HELP.howTo(rivera, 'hub-share', { page: { classId: cls.id } });
  assert.ok(!h.error, h.error);
  assert.match(h.steps.join('\n'), /\*\*Ask to show to the class\*\*/);
  assert.match(h.steps.join('\n'), /\*\*Share with the class\*\*/);
  assert.match(h.steps.join('\n'), /\*\*Stop showing\*\*/);
  assert.doesNotMatch(h.steps.join('\n'), /\bgame\b|—/);
  config.classShare = false;
  try {
    assert.ok(!(await HELP.tasksFor(rivera)).includes('hub-share'));
    assert.ok((await HELP.howTo(rivera, 'hub-share', { page: { classId: cls.id } })).error);
  } finally { config.classShare = true; }
});

// ---------------------------------------------------------------- at the desk, on the pad, reading, in a tool
// (docs/decisions.md "Hub share: the desk, the doodle pad and reading on the class screen (3 Dec 2026)"): no picture
// there, so the class screen draws it from state, as watching does; only while shared, only hers, never what watching
// withholds, gone at every ending.
test('at the desk, on the pad, reading and in a tool: drawn from state, only while shared, only hers, nothing withheld', async () => {
  const games = await import('../../server/services/games.js');
  const { OFFICIAL, getUserByName } = await import('../../server/auth.js');
  const HO = await import('../../server/services/homeroom-handouts.js');
  const HT = await import('../../server/services/homeroom-tools.js');
  const M = await import('../../server/services/manipulatives.js');
  const LIB = await import('../../server/services/library.js');
  const NB = await import('../../server/services/notebook.js');
  const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
  const g = await games.createGame(official.id, { title: 'Sum Racer' });
  const gv = await games.addVersion(g.id, '<title>Sum Racer</title><p>7 + 5</p>', { createdBy: official.id, safetyStatus: 'pass' });
  await q.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug='sum-racer-shv', icon='🏎️' WHERE id=?", gv.id, g.id);
  await fresh();
  assert.ok((await HO.handOut(rivera, cls, { gameId: g.id, to: { kind: 'desk', id: ava.id }, instructions: 'TEACHER-WORDS-FOR-AVA' })).ok);
  assert.ok((await HO.handOut(rivera, cls, { gameId: g.id, to: { kind: 'desk', id: ben.id }, instructions: 'TEACHER-WORDS-FOR-BEN' })).ok);
  const pulseAs = (u, body) => call(`${DK}/pulse`, { cookie: deskOf(u), body: { idle: 1, ...body } });
  const shv = async (have = '') => (await call(`${C}/share?sv=${encodeURIComponent(have)}`, { cookie: teacher })).json.share;
  await pulseAs(ava, { where: 'desk' });
  await pulseAs(ben, { where: 'desk' });
  // not shared: nothing of her desk on the projector or in the board's share
  assert.equal((await proj()).json.share, null);
  assert.equal((await pulse()).json.share.see, null);
  // her yes
  assert.equal((await ask(ava)).status, 200); assert.equal((await answer(ava, 'yes')).status, 200);
  // ---- at her desk: her cards (title, icon, Next up), never the teacher's words
  let p = await shv();
  assert.equal(p.kind, 'desk'); assert.equal(p.waiting, false); assert.equal(p.img, undefined); assert.equal(p.title, '');
  assert.deepEqual(p.view.cards, [{ title: 'Sum Racer', icon: '🏎️', kind: 'activity', done: false, next: true }]);
  assert.doesNotMatch(JSON.stringify(p), /TEACHER-WORDS|href|instructions|"fb"|due/);
  // the same on the state poll; the version it has: not again
  assert.deepEqual((await proj()).json.share.view, p.view);
  const again = await shv(p.v);
  assert.equal(again.view, undefined); assert.equal(again.kind, 'desk'); assert.equal(again.v, p.v);
  // the board's pulse: the same view, for the class's teachers and aides
  const bd = (await pulse()).json.share.see;
  assert.equal(bd.sid, ava.id); assert.equal(bd.kind, 'desk'); assert.deepEqual(bd.view, p.view);
  assert.equal((await call(`${C}/pulse?hv=&shv=${encodeURIComponent(bd.vv)}`, { cookie: teacher })).json.share.see.view, undefined, 'not again');
  assert.deepEqual((await call(`${C}/pulse?hv=`, { cookie: aide })).json.share.see.view, p.view);
  // ---- her notebook open over the desk: "Ava is on their desk", never a word of it
  const nb = await NB.mine(ava);
  assert.notEqual(nb.ok, false, 'Ava has a notebook');
  assert.ok((await NB.savePage(ava, nb.tabs[0].pages[0].id, '<p>NOTEBOOK-SECRET</p>')).ok);
  await pulseAs(ava, { where: 'desk', nb: true });
  p = await shv();
  assert.deepEqual(p.view, { kind: 'private' }); assert.equal(p.kind, 'private');
  assert.doesNotMatch(JSON.stringify(p), /NOTEBOOK-SECRET|Sum Racer/);
  assert.doesNotMatch(JSON.stringify((await pulse()).json), /NOTEBOOK-SECRET/);
  // ---- the doodle pad: she draws (it saves), her strokes
  await pulseAs(ava, { where: 'desk' });
  const stroke = { c: '#141414', pts: [{ x: 0.1, y: 0.2 }, { x: 0.6, y: 0.7 }] };
  const sd = await call(`${DK}/doodle`, { cookie: deskOf(ava), body: { strokes: [stroke] } });
  assert.equal(sd.status, 200, sd.text);
  p = await shv();
  assert.equal(p.kind, 'pad'); assert.equal(p.title, ''); assert.equal(p.view.strokes.length, 1); assert.deepEqual(p.view.strokes[0].pts[1], { x: 0.6, y: 0.7 });
  // a while after she stopped drawing: her desk again
  await q.run('UPDATE homeroom_doodles SET updated_at=? WHERE class_id=? AND user_id=?', now() - SH.PAD_MS - 1000, cls.id, ava.id);
  assert.equal((await shv()).kind, 'desk');
  // ---- reading: the book, the page, its picture and first words; Ben reads too, never on the screen
  const [bookA, bookB] = LIB.books().filter(b => b.pages.length >= 4 && b.pages.every(x => x.image));
  await pulseAs(ava, { where: 'reading', book: bookA.id, page: 2 });
  await pulseAs(ben, { where: 'reading', book: bookB.id, page: 3 });
  p = await shv();
  assert.equal(p.kind, 'read'); assert.equal(p.title, bookA.title);
  assert.equal(p.view.book.id, bookA.id); assert.equal(p.view.book.page, 2); assert.equal(p.view.book.pages, bookA.pages.length);
  assert.ok(p.view.book.pic); assert.equal(typeof p.view.book.words, 'string');
  assert.ok(!JSON.stringify(p).includes(bookB.id)); assert.ok(!JSON.stringify(p).includes(ben.id));
  // ---- an activity: its picture, and back
  await pulseAs(ava, { where: 'game', on: '' });
  p = await shv();
  assert.equal(p.waiting, true, 'in an activity, before its first picture: waiting'); assert.equal(p.view, undefined);
  assert.equal((await snap(ava, 9)).status, 200);
  p = await shv();
  assert.equal(p.kind, 'pic'); assert.equal(p.img, pic(9)); assert.equal(p.view, undefined);
  assert.equal((await pulse()).json.share.see, null, 'a picture: the board has it already');
  await pulseAs(ava, { where: 'desk' });
  p = await shv();
  assert.equal(p.kind, 'desk'); assert.equal(p.img, undefined, 'back at her desk: the old picture goes');
  // ---- a Manipulatives tool: her board, as watching draws it (never a typed answer or the teacher's words)
  const r = await call(`${C}/handouts`, { cookie: teacher, body: { tool: 'base-ten-blocks', to: { kind: 'desk', id: ava.id }, instructions: 'TOOL-WORDS' } });
  assert.equal(r.status, 200, r.text);
  const item = r.json.tools[0];
  assert.ok((await M.join(ava, { id: item.session })).ok);
  assert.ok((await M.submitWork(ava, item.session, JSON.stringify({ objects: [], pieces: [{ id: 'p1', kind: 'rod', x: 40, y: 40, rot: 0, color: '#1E88E5', label: '10', value: 10, w: 20, h: 200 }] }))).ok);
  await pulseAs(ava, { where: 'tool', on: item.id });
  p = await shv();
  assert.equal(p.kind, 'tool'); assert.equal(p.view.board.tool, 'base-ten-blocks'); assert.ok(p.title);
  assert.equal(JSON.parse(p.view.board.state).pieces.length, 1); assert.ok(p.view.board.space.w > 100);
  assert.doesNotMatch(JSON.stringify(p), /TOOL-WORDS|TEACHER-WORDS|"prob"|"box"|"key"/);
  assert.ok((await HT.removeTool(rivera, cls, item.id)).ok);
  await pulseAs(ava, { where: 'desk' });
  // ---- only hers: Ben's desk, pad and book never come, whoever asks
  await q.run('INSERT INTO homeroom_doodles(class_id, user_id, strokes, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id, user_id) DO UPDATE SET strokes=excluded.strokes, updated_at=excluded.updated_at', cls.id, ben.id, JSON.stringify([{ c: '#141414', pts: [{ x: 0.9, y: 0.9 }, { x: 0.8, y: 0.8 }] }]), now());
  for (const x of [await shv(), (await proj()).json.share, (await pulse()).json.share.see]) assert.doesNotMatch(JSON.stringify(x), /TEACHER-WORDS-FOR-BEN|0\.9|0\.8/);
  // ---- Stop sharing: the projector and the board get none of it
  assert.equal((await answer(ava, 'stop')).status, 200);
  assert.equal((await proj()).json.share, null);
  assert.equal(await shv(), null);
  assert.equal((await pulse()).json.share.see, null);
  // Ben shares: only his now (his pad changed a moment ago)
  assert.equal((await ask(ben)).status, 200); assert.equal((await answer(ben, 'yes')).status, 200);
  await pulseAs(ben, { where: 'desk' });
  p = await shv();
  assert.equal(p.name, 'Ben'); assert.equal(p.kind, 'pad');
  assert.doesNotMatch(JSON.stringify(p), /0\.6|0\.7|TEACHER-WORDS-FOR-AVA/);
  // Stop showing, Pause screens and End class end it
  assert.equal((await call(`${C}/share`, { cookie: teacher, body: { action: 'stop' } })).status, 200);
  assert.equal(await shv(), null);
  assert.equal((await ask(ben)).status, 200); assert.equal((await answer(ben, 'yes')).status, 200);
  assert.ok((await shv()).view);
  await H.setLive(rivera, cls, 'pause');
  assert.equal((await proj()).json.share, null);
  await H.setLive(rivera, cls, 'resume');
  assert.equal(await shv(), null, 'not back after Resume');
  assert.equal((await ask(ben)).status, 200); assert.equal((await answer(ben, 'yes')).status, 200);
  assert.ok((await shv()).view);
  await H.setLive(rivera, cls, 'end');
  assert.equal(await SH.projView(cls), null); assert.equal(await SH.boardView(cls), null);
  // memory only: nothing of it audited
  assert.equal((await q.get("SELECT COUNT(*) n FROM audit_log WHERE action LIKE '%share%'")).n, 0);
});

test('a team desk: the team pad is never on the class screen by one student\'s yes', async () => {
  await fresh();
  const t = await H.saveTeams(rivera, cls, { action: 'make', members: [cleo.id, dev.id] });
  assert.ok(t.ok, t.code);
  try {
    await q.run('INSERT INTO homeroom_doodles(class_id, user_id, strokes, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id, user_id) DO UPDATE SET strokes=excluded.strokes, updated_at=excluded.updated_at', cls.id, H.teamPadKey(t.team.id), JSON.stringify([{ c: '#141414', pts: [{ x: 0.3, y: 0.3 }, { x: 0.4, y: 0.4 }] }]), now());
    assert.equal((await ask(cleo)).status, 200); assert.equal((await answer(cleo, 'yes')).status, 200);
    await call(`${DK}/pulse`, { cookie: deskOf(cleo), body: { where: 'desk', idle: 1 } });
    let p = (await call(`${C}/share?sv=`, { cookie: teacher })).json.share;
    assert.equal(p.kind, 'desk', 'a teammate drew lately: still her desk');
    // her pointer on the team pad: "Cleo is on their desk", never the team's strokes
    await call(`${DK}/pulse`, { cookie: deskOf(cleo), body: { where: 'desk', idle: 1, pad: [[0, 0.5, 0.5], [100, 0.6, 0.6]] } });
    p = (await call(`${C}/share?sv=`, { cookie: teacher })).json.share;
    assert.equal(p.kind, 'private');
    assert.doesNotMatch(JSON.stringify(p), /strokes|0\.3/);
  } finally { await H.saveTeams(rivera, cls, { action: 'split', id: t.team.id }); await H.setLive(rivera, cls, 'end'); }
});
