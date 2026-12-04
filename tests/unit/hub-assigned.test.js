// The Hub's Assigned drawer (docs/decisions.md "Hub: the Assigned drawer"; public/js/homeroom-assigned-list.js,
// services/homeroom-handouts.js boardView):
//   - the list: with no students a Whole class handout is still there; by who (Whole class, a group, students by name),
//     a lesson plan's versions as one row, progress (done, started, not started), class lessons assigned in Overview
//     on their own;
//   - Take back (POST /api/homeroom/:id/handouts/:clid/remove, every desk): off the desks, the class lesson marked
//     removed, students' saved work kept; Remove from class (POST /api/class-lessons/:id/delete) the same for Overview's;
//   - who may: the class's teachers; another teacher, an aide (who reads the handouts) and a student may not;
//   - a hand-out's answer carries `also` (the Google Classroom line) apart from the toast;
//   - Oomba: the how-to, the chat's links to the drawer, the system prompt.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { qa } = await import('../../server/db.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const HA = await import('../../server/services/homeroom-aides.js');
const SR = await import('../../server/services/student-report.js');
const LS = await import('../../server/services/lessons.js');
const F = await import('../../server/services/game-folders.js');
const games = await import('../../server/services/games.js');
const HELP = await import('../../server/services/companion-help.js');
const ACTS = (await import('../../server/services/companion-actions/homeroom.js')).default;
const { tFor } = await import('../../server/i18n/index.js');
const { assignedList } = await import('../../public/js/homeroom-assigned-list.js');
const { createApp } = await import('../../server/app.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const as = who => async (p, { body } = {}) => {
  const headers = who ? { cookie: await cookieFor(who.id) } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json };
};

const boss = await createUser({ username: 'HasBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Assigned Oak' })).school;
const staff = async name => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id);
const rivera = await staff('Ms Rivera'), other = await staff('Mr Other'), helper = await staff('Mx Helper');
for (const u of [rivera, other]) await TOOLS.givePlan(u.id);
config.homeroom = true; config.homeroomUsers = [rivera, other].map(u => u.username.toLowerCase());
const empty = (await S.createClass(boss, oak.id, { name: 'Room Empty', teacherId: rivera.id })).class;
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9C', teacherId: rivera.id })).class;
const kidIn = async (c, n) => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, c.id, u.id); return await getUser(u.id); };
const kids = await Promise.all(
  ['Ava Stone', 'Ben Hill', 'Cleo Park', 'Dev Rao'].map(async n => await kidIn(cls, n))
);
assert.ok((await HA.addStaff(rivera, cls, helper.id)).ok);

async function made(owner, title, slug) {
  const g = await games.createGame(owner.id, { title });
  const v = await games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: owner.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=? WHERE id=?", v.id, slug, g.id);
  return await games.getGame(g.id);
}
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
const timeMaster = await made(official, 'Time Master', 'time-master-as');
const pizza = await made(official, 'Fraction Pizza', 'fraction-pizza-as');
const ladder = await made(official, 'Word Ladder', 'word-ladder-as');
const maps = await made(official, 'Map Hop', 'map-hop-as');
const room = await H.roomOf(cls.id);
const [stretch] = room.groups;
assert.ok((await H.saveGroups(rivera, cls, { groups: room.groups, members: { [kids[0].id]: stretch.id, [kids[1].id]: stretch.id } })).ok);
const give = (c, body, who = rivera) => as(who)(`/api/homeroom/${c.id}/handouts`, { body });
const listOf = async c => { const r = await H.roomOf(c.id); return assignedList(await HO.boardView(c), { groups: r.groups, members: r.members, students: r.students }); };
const done = async (clId, sid) => { const st = await qa.get("SELECT s.id FROM lesson_steps s JOIN class_lessons cl ON cl.lesson_id=s.lesson_id WHERE cl.id=? AND s.kind='game'", clId);
  await qa.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, started_at, done_at, updated_at) VALUES (?,?,?,'done',?,?,?)", clId, st.id, sid, Date.now(), Date.now(), Date.now()); };
const started = async (clId, sid) => { const st = await qa.get("SELECT s.id FROM lesson_steps s JOIN class_lessons cl ON cl.lesson_id=s.lesson_id WHERE cl.id=? AND s.kind='game'", clId);
  await qa.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, seconds, plays, started_at, updated_at) VALUES (?,?,?,'started',30,1,?,?)", clId, st.id, sid, Date.now(), Date.now()); };

test('with no students: a Whole class handout is listed, its answer carries also apart from the toast', async () => {
  assert.equal((await listOf(empty)).count, 0);
  const r = await give(empty, { gameId: timeMaster.id, to: { kind: 'all' }, instructions: 'Set the clocks to the times on the card.', dueAt: '2026-12-04' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.also, '');
  const L = await listOf(empty);
  assert.equal(L.count, 1);
  assert.equal(L.sections.length, 1); assert.equal(L.sections[0].kind, 'all');
  const it = L.sections[0].items[0];
  assert.equal(it.title, 'Time Master'); assert.equal(it.students, 0); assert.ok(it.due, 'its due date');
  assert.match(it.instructions, /Set the clocks/);
  assert.equal(it.progress, null, 'nobody to count yet');
});

test('by who: Whole class, the group, then students by name; progress; Overview\'s class lessons on their own', async () => {
  const all = await give(cls, { gameId: timeMaster.id, to: { kind: 'all' } });
  assert.equal(all.status, 200, all.text);
  const grp = await give(cls, { gameId: pizza.id, to: { kind: 'group', id: stretch.id } });
  assert.equal(grp.status, 200, grp.text);
  const one = await give(cls, { gameId: ladder.id, to: { kind: 'desk', id: kids[3].id } });
  assert.equal(one.status, 200, one.text);
  // assigned in Overview (a game's Assign: a class lesson that is not a Hub handout)
  const ov = await F.assignGame(rivera, cls.id, maps.id, {}); assert.ok(ov.ok, ov.code);
  const tm = (await HO.boardView(cls)).handouts.find(h => h.title === 'Time Master');
  await done(tm.id, kids[0].id); await started(tm.id, kids[1].id);

  const L = await listOf(cls);
  assert.deepEqual(L.sections.map(s => s.kind), ['all', 'group', 'students']);
  assert.equal(L.sections[1].groupId, stretch.id);
  assert.deepEqual(L.sections[2].ids, [kids[3].id]);
  assert.deepEqual(L.sections[0].items.map(x => x.title), ['Time Master']);
  assert.deepEqual(L.sections[0].items[0].progress, { done: 1, started: 1, notStarted: 2 });
  assert.deepEqual(L.sections[1].items.map(x => [x.title, x.students]), [['Fraction Pizza', 2]]);
  assert.deepEqual(L.overview.map(x => x.title), ['Map Hop']);
  assert.equal(L.count, 4);
  // a group whose members changed since: the students it is for, by name
  assert.ok((await H.saveGroups(rivera, cls, { groups: (await H.roomOf(cls.id)).groups, members: { [kids[0].id]: stretch.id } })).ok);
  const L2 = await listOf(cls);
  assert.ok(L2.sections.some(s => s.kind === 'students' && s.items.some(x => x.title === 'Fraction Pizza')));
  assert.ok((await H.saveGroups(rivera, cls, { groups: (await H.roomOf(cls.id)).groups, members: { [kids[0].id]: stretch.id, [kids[1].id]: stretch.id } })).ok);
});

test('a lesson plan\'s versions handed out together are one row', () => {
  const view = { handouts: [
    { id: 'a', title: 'Fractions plan', icon: '📘', target: 'all', batch: 'b1', ids: [kids[0].id, kids[1].id], lesson: true },
    { id: 'b', title: 'Fractions plan', icon: '📘', target: 'all', batch: 'b1', ids: [kids[2].id, kids[3].id], lesson: true },
  ], desks: { [kids[0].id]: [{ id: 'a', done: true }], [kids[2].id]: [{ id: 'b', done: false, pct: 0 }] }, tools: [] };
  const L = assignedList(view, { groups: [], members: {}, students: [] });
  assert.equal(L.count, 1);
  assert.deepEqual(L.sections[0].items[0].ids, ['a', 'b']);
  assert.deepEqual(L.sections[0].items[0].progress, { done: 1, started: 0, notStarted: 1 });
});

test('who may take back or remove: not another teacher, an aide or a student', async () => {
  const hs = (await HO.boardView(cls)).handouts, tm = hs.find(h => h.title === 'Time Master'), ov = hs.find(h => h.title === 'Map Hop');
  const take = who => as(who)(`/api/homeroom/${cls.id}/handouts/${tm.id}/remove`, { body: {} });
  const drop = who => as(who)(`/api/class-lessons/${ov.id}/delete`, { body: {} });
  assert.equal((await take(other)).status, 404);
  assert.equal((await take(helper)).status, 403, 'an aide reads the handouts but never removes one');
  assert.equal((await take(kids[0])).status, 404);
  assert.equal((await as(helper)(`/api/homeroom/${cls.id}/handouts`)).status, 200);
  for (const who of [other, helper, kids[0]]) assert.notEqual((await drop(who)).status, 200);
  assert.ok(!(await qa.get('SELECT removed_at FROM class_lessons WHERE id=?', tm.id)).removed_at);
  assert.ok(!(await qa.get('SELECT removed_at FROM class_lessons WHERE id=?', ov.id)).removed_at);
});

test('Take back: off every desk, the class lesson removed, students\' saved work kept; Remove from class the same', async () => {
  const hs = (await HO.boardView(cls)).handouts, tm = hs.find(h => h.title === 'Time Master'), ov = hs.find(h => h.title === 'Map Hop');
  const r = await as(rivera)(`/api/homeroom/${cls.id}/handouts/${tm.id}/remove`, { body: {} });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.toast, /every desk/);
  assert.ok((await qa.get('SELECT removed_at FROM class_lessons WHERE id=?', tm.id)).removed_at);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM step_progress WHERE class_lesson_id=?', tm.id)).n, 2, 'their saved work stays');
  assert.equal((await HO.deskView(cls, kids[0])).some(x => x.id === tm.id), false);
  const L = assignedList(r.json, { ...(await H.roomOf(cls.id)) });
  assert.equal(L.sections.some(s => s.items.some(x => x.title === 'Time Master')), false);

  const d = await as(rivera)(`/api/class-lessons/${ov.id}/delete`, { body: {} });
  assert.equal(d.status, 200, d.text);
  assert.ok((await qa.get('SELECT removed_at FROM class_lessons WHERE id=?', ov.id)).removed_at);
  assert.deepEqual((await listOf(cls)).overview, []);
});

// What Take back and Remove from class promise ("Their work is kept, and it comes back if you hand it out again"):
// the work stays findable (the student report lists it as Taken back or Removed, never a desk), and the same activity
// handed out or assigned again brings back that class lesson with its work (services/lessons.js assignAgain).
const gameLessons = async (c, g) => await qa.all(`SELECT cl.id, cl.removed_at FROM class_lessons cl JOIN lesson_steps s ON s.lesson_id=cl.lesson_id AND s.kind='game'
  WHERE cl.class_id=? AND s.game_id=?`, c.id, g.id);
test('taken back and removed work stays in the student report, marked, and never on a desk', async () => {
  const [tm] = await gameLessons(cls, timeMaster), [ov] = await gameLessons(cls, maps);
  assert.ok(tm.removed_at && ov.removed_at);
  await done(ov.id, kids[0].id);
  const rep = await SR.studentReport(cls.id, kids[0].id);
  const tb = rep.removed.find(x => x.id === tm.id), rm = rep.removed.find(x => x.id === ov.id);
  assert.deepEqual([tb.title, tb.done, tb.total, tb.takenBack], ['Time Master', 1, 1, true]);
  assert.deepEqual([rm.title, rm.done, rm.takenBack], ['Map Hop', 1, false]);
  assert.equal(rep.lessons.some(x => x.cl.id === tm.id), false, 'not counted in Work done or the Score');
  const page = await as(rivera)(`/class/${cls.id}/student/${kids[0].id}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /Taken back or removed/);
  assert.match(page.text, /Time Master<\/th>[\s\S]*?1\/1[\s\S]*?Taken back/);
  assert.match(page.text, /Map Hop<\/th>[\s\S]*?Removed/);
  const at = page.text.indexOf('id="sp-removed-h"'), sec = page.text.slice(at, page.text.indexOf('</table>', at));
  assert.doesNotMatch(sec, /\u2014|\u2013/, 'no em or en dashes in the new lines');
  // a student with no work on it has nothing listed; still only the class's staff see the report
  assert.deepEqual((await SR.studentReport(cls.id, kids[3].id)).removed.map(x => x.id).filter(id => id === tm.id), []);
  assert.equal((await as(other)(`/class/${cls.id}/student/${kids[0].id}`)).status, 404);
  assert.equal((await as(kids[0])(`/class/${cls.id}/student/${kids[0].id}`)).status, 404);
  for (const k of kids) assert.equal((await HO.deskView(cls, k)).some(x => x.id === tm.id || x.id === ov.id), false);
});

test('Take back, then hand the same activity out again: the same class lesson comes back with its work, no duplicate', async () => {
  const [tm] = await gameLessons(cls, timeMaster);
  // another teacher may not hand it out here, and brings nothing back
  assert.equal((await give(cls, { gameId: timeMaster.id, to: { kind: 'all' } }, other)).status, 404);
  assert.ok((await gameLessons(cls, timeMaster))[0].removed_at);
  const r = await give(cls, { gameId: timeMaster.id, to: { kind: 'all' }, instructions: 'Finish the clocks.', order: 'any', grade: 'score' });
  assert.equal(r.status, 200, r.text);
  const all = await gameLessons(cls, timeMaster);
  assert.deepEqual(all.map(x => [x.id, x.removed_at]), [[tm.id, null]], 'the old class lesson, not a fresh one');
  assert.equal((await qa.get('SELECT COUNT(*) n FROM step_progress WHERE class_lesson_id=?', tm.id)).n, 2);
  const it = (await listOf(cls)).sections[0].items.find(x => x.title === 'Time Master');
  assert.deepEqual(it.progress, { done: 1, started: 1, notStarted: 2 }, 'the work is back, not "4 not started"');
  assert.match(it.instructions, /Finish the clocks/);
  const h = await qa.get('SELECT in_order, grade, target FROM homeroom_handouts WHERE class_lesson_id=?', tm.id);
  assert.deepEqual({ ...h }, { in_order: 0, grade: 'score', target: 'all' }, "this hand-out's settings");
  assert.ok((await HO.deskView(cls, kids[0])).some(x => x.id === tm.id));
  assert.equal((await SR.studentReport(cls.id, kids[0].id)).removed.some(x => x.id === tm.id), false, 'back in the class, so no longer listed as taken back');
  // while it is on the desks, the same activity for the same students is still refused (no second copy)
  assert.equal((await give(cls, { gameId: timeMaster.id, to: { kind: 'all' } })).json.code, 'alreadyOnDesk');
  // taken back again, then handed to one group: the same class lesson, for exactly them
  assert.equal((await as(rivera)(`/api/homeroom/${cls.id}/handouts/${tm.id}/remove`, { body: {} })).status, 200);
  const g = await give(cls, { gameId: timeMaster.id, to: { kind: 'group', id: stretch.id } });
  assert.equal(g.status, 200, g.text);
  assert.deepEqual((await gameLessons(cls, timeMaster)).map(x => x.id), [tm.id]);
  assert.deepEqual((await LS.studentsOfLesson(tm.id)).sort(), [kids[0].id, kids[1].id].sort());
});

test('Remove from class, then assign the same activity again (Classroom, or the Hub): its work comes back', async () => {
  const [ov] = await gameLessons(cls, maps);
  assert.ok(ov.removed_at);
  const a = await F.assignGame(rivera, cls.id, maps.id, {});
  assert.ok(a.ok && a.restored && a.workBack, a.code);
  assert.equal(a.classLesson.id, ov.id);
  assert.deepEqual((await gameLessons(cls, maps)).map(x => [x.id, x.removed_at]), [[ov.id, null]]);
  assert.deepEqual((await listOf(cls)).overview.map(x => x.title), ['Map Hop']);
  // removed again, then handed out in the Hub: the same class lesson, now a handout
  assert.equal((await as(rivera)(`/api/class-lessons/${ov.id}/delete`, { body: {} })).status, 200);
  const r = await give(cls, { gameId: maps.id, to: { kind: 'desk', id: kids[0].id } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual((await gameLessons(cls, maps)).map(x => x.id), [ov.id]);
  assert.ok(await HO.handoutOf(cls, ov.id));
  assert.equal((await qa.get('SELECT COUNT(*) n FROM step_progress WHERE class_lesson_id=?', ov.id)).n, 1);
});

test('Oomba: the how-to, the chat\'s cards link to the drawer, the prompt names it', async () => {
  const h = HELP.HELP['hub-assigned'];
  assert.ok(h && h.when === 'hub');
  assert.ok(HELP.TASKS.includes('hub-assigned'));
  const t = tFor('en');
  for (const id of ['handOut', 'takeBack']) {
    const a = ACTS.find(x => x.id === id);
    const v = await a.doneView(rivera, { classId: cls.id, title: 'Time Master', to: { kind: 'all' } }, t);
    assert.ok(v.links.some(l => l.href === `/class/${cls.id}/hub?drawer=assigned` && l.label === "See what's assigned"), id);
  }
  const src = (await import('node:fs')).readFileSync(new URL('../../server/services/companion.js', import.meta.url), 'utf8');
  assert.match(src, /Assigned \(everything students have from the class now/);
  assert.match(src, /hub-assigned/);
});
