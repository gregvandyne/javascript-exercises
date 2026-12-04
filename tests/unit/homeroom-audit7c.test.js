// Audit 7c: Hub fixes (docs/decisions.md "Audit 7c: Hub fixes (29 Nov)"), on the server:
//   1. comments and stickers on work assigned from Classroom (a lesson of one game): saved, on the board, the desk and
//      the lesson page, the same rules as on a Hub handout (the class's teachers and aides, finished work, that
//      student only); a Classroom lesson of several steps has no card feedback; the Hub handout path still works;
//   2. renewing an aide who has not accepted yet: a clear "they haven't accepted yet" (409), never "This Hub isn't
//      available"; Remove still works;
//   3. a shared-device desk reloaded after End class goes back to /hr (the class sign-in), never a 404 with "You were
//      signed out"; other signed-out visitors keep the site's 404;
//   4. a desk with no input yet: no made-up "an hour ago" (inputAt 0), At desk rather than Working, look says since when;
//   7. asking to see a student already in view says so;
//   5, 10: the desk panel's words and the tour's sign-in step in every locale.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { qa } = await import('../../server/db.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const P = await import('../../server/services/progress.js');
const H = await import('../../server/services/homeroom.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const HA = await import('../../server/services/homeroom-aides.js');
const HV = await import('../../server/services/homeroom-live.js');
const AT = await import('../../server/services/homeroom-attendance.js');
const games = await import('../../server/services/games.js');
const { createApp } = await import('../../server/app.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
/** A session cookie (and its id); device: opened by the class's sign-in on a shared device. */
async function session(id, device = null) {
  let c = ''; const sid = await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id);
  if (device) await qa.run('UPDATE sessions SET class_device=? WHERE id=?', device, sid);
  return { cookie: c, sid };
}
async function call(p, { body, cookie = '' } = {}) {
  const headers = cookie ? { cookie } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, location: r.headers.get('location') };
}
const as = who => async (p, o = {}) => call(p, { ...o, cookie: who ? (await session(who.id)).cookie : '' });

const boss = await createUser({ username: 'Hr7cBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Audit Oak' })).school;
const staff = async name => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id);
const rivera = await staff('Ms Rivera'), other = await staff('Mr Other'), helper = await staff('Mx Helper');
for (const u of [rivera, other]) await TOOLS.givePlan(u.id);
const cls = (await S.createClass(boss, oak.id, { name: 'Room 7C', teacherId: rivera.id })).class;
const otherCls = (await S.createClass(boss, oak.id, { name: 'Room 7D', teacherId: other.id })).class;
const kidIn = async (c, n) => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, c.id, u.id); return await getUser(u.id); };
const ava = await kidIn(cls, 'Ava Stone'), ben = await kidIn(cls, 'Ben Hill'), cy = await kidIn(cls, 'Cy Park');
await kidIn(otherCls, 'Eli Moss');
config.homeroom = true; config.homeroomUsers = [rivera, other].map(u => u.username.toLowerCase());

async function made(owner, { title = 'G', slug = null } = {}) {
  const g = await games.createGame(owner.id, { title });
  const v = await games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: owner.id, safetyStatus: 'pass' });
  await qa.run(`UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn' WHERE id=?`, v.id, g.id);
  if (slug) await qa.run('UPDATE games SET slug=? WHERE id=?', slug, g.id);
  return await games.getGame(g.id);
}
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
const hop = await made(official, { title: 'Number Hop', slug: 'number-hop-7c' });
const tiles = await made(official, { title: 'Tile Town', slug: 'tile-town-7c' });
const doneAll = async (u, clId) => { for (const s of await L.steps((await L.getClassLesson(clId)).lesson_id)) assert.ok((await P.markDone(u, clId, s.id)).ok); };
const fb = (who, clId, body) => as(who)(`/api/homeroom/${cls.id}/handouts/${clId}/feedback`, { body });

// ---------------------------------------------------------------- 1. feedback on Classroom-assigned work
test('1: a comment and sticker on a finished Classroom-assigned card: saved, shown to that student only, same rules', async () => {
  // a lesson of one game, assigned on the class page (not through the Hub)
  const l = (await L.createLesson(rivera, oak.id, { title: 'Hop practice' })).lesson;
  assert.ok((await L.addStep(rivera, l.id, { kind: 'game', gameId: hop.id, body: 'Play it' })).ok);
  const a = await L.assign(rivera, cls.id, l.id, {}); assert.ok(a.ok, a.code);
  const clId = a.classLesson.id;
  const card = (await HO.boardView(cls)).handouts.find(x => x.id === clId);
  assert.ok(card && card.cls && !card.page, 'the board shows it as a Classroom card of its own');
  await doneAll(ava, clId);
  // before the fix: 404 notFound ("This Hub isn't available")
  let r = await fb(rivera, clId, { studentId: ava.id, comment: 'Lovely hopping', sticker: 'star' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.feedback.comment, 'Lovely hopping'); assert.equal(r.json.feedback.sticker, 'star');
  assert.ok(r.json.desks[ava.id].find(x => x.id === clId).fb, 'the board shows it on the card');
  // the student's own desk and the lesson page show it; a classmate never sees it
  assert.equal((await HO.deskView(cls, ava)).find(x => x.id === clId).fb.comment, 'Lovely hopping');
  assert.ok(!(await HO.deskView(cls, ben)).find(x => x.id === clId).fb);
  const lp = await as(ava)(`/class/${cls.id}/lessons/${clId}`);
  assert.equal(lp.status, 200); assert.match(lp.text, /id="teacher-note"/); assert.match(lp.text, /Lovely hopping/);
  assert.doesNotMatch((await as(ben)(`/class/${cls.id}/lessons/${clId}`)).text, /Lovely hopping|teacher-note/);
  assert.doesNotMatch((await as(ben)(`/api/desk/${cls.id}/state`)).text, /Lovely hopping/);
  // the same rules: unfinished work, not on the desk, bad sticker, someone else's class, a student, signed out
  assert.equal((await fb(rivera, clId, { studentId: ben.id, comment: 'x' })).json.code, 'notFinished');
  assert.equal((await fb(rivera, clId, { studentId: ava.id, sticker: 'selfie' })).json.code, 'badSticker');
  for (const who of [ava, other, null]) assert.equal((await fb(who, clId, { studentId: ava.id, comment: 'Hi' })).status, 404);
  assert.equal((await HO.setFeedback(other, otherCls, clId, ava.id, { comment: 'x' })).code, 'notFound', 'never through another class');
  // only some students: on the desk of those only
  const l2 = (await L.createLesson(rivera, oak.id, { title: 'Tiles for Cy' })).lesson;
  await L.addStep(rivera, l2.id, { kind: 'game', gameId: tiles.id });
  const a2 = await L.assign(rivera, cls.id, l2.id, { students: [cy.id] }); assert.ok(a2.ok, a2.code);
  assert.equal((await fb(rivera, a2.classLesson.id, { studentId: ava.id, comment: 'x' })).json.code, 'notOnDesk');
  // both empty removes it
  r = await fb(rivera, clId, { studentId: ava.id, comment: '', sticker: '' });
  assert.equal(r.json.feedback, null); assert.equal(await HO.feedbackFor(clId, ava.id), null);
  // a Classroom lesson of several steps opens the lesson page: no card feedback (the board offers no button)
  const l3 = (await L.createLesson(rivera, oak.id, { title: 'Fractions week' })).lesson;
  await L.addStep(rivera, l3.id, { kind: 'text', title: 'Read this', body: 'Halves.' });
  await L.addStep(rivera, l3.id, { kind: 'text', title: 'Then this', body: 'Thirds.' });
  const a3 = await L.assign(rivera, cls.id, l3.id, {}); assert.ok(a3.ok);
  await doneAll(ava, a3.classLesson.id);
  assert.equal((await fb(rivera, a3.classLesson.id, { studentId: ava.id, comment: 'x' })).status, 404);
  // removed in Classroom: gone
  assert.ok((await L.unassign(rivera, clId)).ok);
  assert.equal((await fb(rivera, clId, { studentId: ava.id, comment: 'x' })).status, 404);
});

test('1: the Hub handout path still works (success, shown on the desk and the lesson page)', async () => {
  const g = await as(rivera)(`/api/homeroom/${cls.id}/handouts`, { body: { gameId: tiles.id, to: { kind: 'desk', id: ben.id } } });
  assert.equal(g.status, 200, g.text);
  const clId = g.json.handouts.find(h => h.title === 'Tile Town' && !h.cls).id;
  assert.ok(await qa.get('SELECT 1 FROM homeroom_handouts WHERE class_lesson_id=?', clId));
  await doneAll(ben, clId);
  const r = await fb(rivera, clId, { studentId: ben.id, comment: 'Great tiles', sticker: 'rocket' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.feedback.sticker, 'rocket');
  assert.equal((await HO.deskView(cls, ben)).find(x => x.id === clId).fb.comment, 'Great tiles');
  assert.match((await as(ben)(`/class/${cls.id}/lessons/${clId}`)).text, /Great tiles/);
});

// ---------------------------------------------------------------- 2. renewing an invite nobody took yet
test('2: renewing an aide who has not accepted yet says so; Remove still works', async () => {
  const inv = await as(rivera)(`/api/homeroom/${cls.id}/aides`, { body: { action: 'invite', email: 'helper@example.org' } });
  assert.equal(inv.status, 200, inv.text);
  const id = inv.json.aides.find(x => x.status === 'invited').id;
  const r = await as(rivera)(`/api/homeroom/${cls.id}/aides`, { body: { action: 'renew', id } });
  assert.equal(r.status, 409, r.text);
  assert.equal(r.json.code, 'aideNotYet');
  assert.match(r.json.error, /haven't accepted/);
  assert.doesNotMatch(r.json.error, /isn't available/);
  assert.equal((await HA.renew(rivera, cls, id)).code, 'aideNotYet');
  // an aide who took it renews as before; a made-up id is still notFound
  const added = await HA.addStaff(rivera, cls, helper.id); assert.ok(added.ok, added.code);
  assert.ok((await HA.renew(rivera, cls, added.aide.id)).ok);
  assert.equal((await HA.renew(rivera, cls, 'nope')).code, 'notFound');
  const rm = await as(rivera)(`/api/homeroom/${cls.id}/aides`, { body: { action: 'remove', id } });
  assert.equal(rm.status, 200, rm.text);
  assert.ok(!rm.json.aides.some(x => x.id === id));
});

// ---------------------------------------------------------------- 3. a shared device's desk after End class
test('3: a shared-device desk reloaded after End class goes back to /hr; other signed-out visits keep the 404', async () => {
  await H.setLive(rivera, cls, 'start');
  const dev = await session(ava.id, cls.id), plain = await session(ben.id), elsewhere = await session(cy.id, otherCls.id);
  assert.equal((await call(`/class/${cls.id}/desk`, { cookie: dev.cookie })).status, 200);
  await H.setLive(rivera, cls, 'end');
  // End class signs the class's shared devices out: the reload goes to the class sign-in
  const r = await call(`/class/${cls.id}/desk`, { cookie: dev.cookie });
  assert.equal(r.status, 302); assert.equal(r.location, '/hr?ended=1');
  const hr = await call('/hr?ended=1');
  assert.equal(hr.status, 200); assert.match(hr.text, /hs-ended/); assert.doesNotMatch(hr.text, /notice warn pagenote/);
  // the desk's poll keeps its own answer (the desk page itself goes to /hr on it)
  const dev2 = await session(ava.id, cls.id); await qa.run('UPDATE sessions SET expires_at=? WHERE id=?', Date.now() - 1, dev2.sid);
  assert.equal((await call(`/api/desk/${cls.id}/state`, { cookie: dev2.cookie })).status !== 302, true);
  // an ordinary sign-in that ended, or a shared device of another class: the site's 404 as before
  await qa.run('UPDATE sessions SET expires_at=? WHERE id IN (?,?)', Date.now() - 1, plain.sid, elsewhere.sid);
  assert.equal((await call(`/class/${cls.id}/desk`, { cookie: plain.cookie })).status, 404);
  assert.equal((await call(`/class/${cls.id}/desk`, { cookie: elsewhere.cookie })).status, 404);
  assert.equal((await call(`/class/${cls.id}/desk`)).status, 404, 'signed out from the start');
});

// ---------------------------------------------------------------- 4. no input yet
test('4: a desk with no input yet has no made-up hour of idle: At desk, and look says since when', async () => {
  const l = (await L.createLesson(rivera, oak.id, { title: 'Live hop' })).lesson;
  await L.addStep(rivera, l.id, { kind: 'game', gameId: hop.id });
  assert.ok((await L.assign(rivera, cls.id, l.id, {})).ok);
  await H.setLive(rivera, cls, 'start');
  const t0 = Date.now();
  // the desk just opened: no input on the page yet (public/js/homeroom-pulse.js sends idle: null)
  assert.ok((await HV.pulse(cy, cls, { where: 'desk', idle: null }, t0)).ok);
  const inputOf = async () => (await HV.lookAt(rivera, cls, cy.id)).inputAt;
  assert.equal(await inputOf(), 0, 'never "an hour ago" (before the fix: at - 3,600,000)');
  const look = await HV.lookAt(rivera, cls, cy.id);
  assert.ok(look.ok); assert.equal(look.inputAt, 0); assert.ok(look.since >= t0 - 1000, 'since when they are here');
  assert.equal(look.st, 'here', 'At desk, not Working, before any input');
  // a tap: typing; a new page with no input of its own keeps what was known
  await HV.pulse(cy, cls, { where: 'desk', idle: 1 }, t0 + 5e3);
  assert.equal(await inputOf(), t0 + 4e3);
  await HV.pulse(cy, cls, { where: 'desk', idle: null }, t0 + 10e3);
  assert.equal(await inputOf(), t0 + 4e3);
  // a number still means seconds since the last input (older pages, the game's frame)
  await HV.pulse(cy, cls, { where: 'desk', idle: 40 }, t0 + 20e3);
  assert.equal(await inputOf(), t0 - 20e3);
  // the rule itself: no input at all is At desk; input a while ago is Working
  const cards = [{ id: 'a', done: false, next: true }];
  assert.equal(HV.statusOf({ at: t0, since: t0, onSince: t0, progAt: t0, inputAt: 0 }, cards, t0 + 1e3).st, 'here');
  assert.equal(HV.statusOf({ at: t0, since: t0, onSince: t0, progAt: t0, inputAt: t0 - 60e3 }, cards, t0 + 1e3).st, 'working');
  await H.setLive(rivera, cls, 'end');
});

// ---------------------------------------------------------------- 7. asking to see someone already in view
test('7: asking to see a student already in view says they are in view; someone at a distance is asked', async () => {
  await H.setLive(rivera, cls, 'start');
  assert.ok((await AT.mark(rivera, cls, ava.id, 'present')).ok);
  let r = await as(rivera)(`/api/homeroom/${cls.id}/see`, { body: { studentId: ava.id } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.see, 'room');
  assert.match(r.json.toast, /already in view/); assert.doesNotMatch(r.json.toast, /once they allow/);
  r = await as(rivera)(`/api/homeroom/${cls.id}/see`, { body: { studentId: ben.id } });
  assert.equal(r.json.see, 'asked'); assert.match(r.json.toast, /once they allow/);
  await H.setLive(rivera, cls, 'end');
});

// ---------------------------------------------------------------- 5, 10: words in every locale
const LOCALES = ['en', 'ar', 'de', 'es', 'fr', 'he', 'it', 'ja', 'nl', 'pt', 'ru', 'zh-Hant'];
const read = l => JSON.parse(fs.readFileSync(new URL(`../../server/i18n/locales/${l}.json`, import.meta.url), 'utf8'));
const at = (d, k) => k.split('.').reduce((o, x) => (o && typeof o === 'object' ? o[x] : undefined), d);
const DESK_PANEL = ['js.homeroom-helpers.att.today', 'js.homeroom-helpers.att.here', 'js.homeroom-helpers.att.absent', 'js.homeroom-helpers.att.home', 'js.homeroom-helpers.k2.desk',
  'js.homeroom-helpers.k2.on', 'js.homeroom-helpers.k2.off', 'js.homeroom-helpers.supports', 'js.homeroom-helpers.sup.time', 'js.homeroom-helpers.sup.read', 'js.homeroom-helpers.sup.off',
  'js.homeroom-helpers.supLead', 'js.homeroom-helpers.saveSupports', 'js.homeroom-helpers.handouts', 'homeroom.catalog.search', 'js.manip-room.teacherArea', 'js.manip-room.teacherAreaNote',
  'js.homeroom-live.att.here', 'js.homeroom-live.att.absent', 'js.homeroom-live.st.absent', 'js.homeroom.helpers.deskMenu', 'js.homeroom.k2.on',
  'homeroom.errors.aideNotYet', 'homeroom.see.inRoom', 'homeroom.see.allowed', 'js.homeroom-live.look.justIn', 'js.homeroom-live.look.noInput'];
test('5: the desk panel, the catalog search and the teacher\'s area are translated in every locale; no em dashes', () => {
  const en = read('en');
  for (const l of LOCALES.filter(x => x !== 'en')) {
    const d = read(l);
    for (const k of DESK_PANEL) {
      const v = at(d, k);
      assert.equal(typeof v, 'string', `${l} ${k}`);
      if (!/x150|x200/.test(k)) assert.notEqual(v, at(en, k), `${l} ${k} is still English`);
    }
  }
  for (const l of [...LOCALES, 'en-GB']) for (const k of DESK_PANEL) assert.doesNotMatch(String(at(read(l), k) ?? ''), /—/, `${l} ${k}`);
});
test('10: the tour\'s sign-in step reads naturally in every locale (no "sign in in")', () => {
  for (const l of LOCALES) {
    const v = at(read(l), 'js.homeroom-look.tour.goliveText');
    assert.equal(typeof v, 'string', l);
    assert.doesNotMatch(v, /sign in in|—/i, l);
    // (the sign-in code is on the Hub's dock now: docs/decisions.md "Hub layout: rail, drawers and dock"; the whole
    // address, this site's own, fills {address}, never a bare /hr: "Hub: the class sign-in's whole address (2 Dec 2026)")
    assert.match(v, /\{address\}/, l); assert.doesNotMatch(v, /\/hr|⋯/, l);
  }
  assert.equal(at(read('en'), 'js.homeroom-look.tour.goliveText'), 'Tap Start class in the dock to begin. On a shared device, students open {address} and type your class\'s sign-in code. Tap Sign-in code in the dock to show the code on screen.');
});
