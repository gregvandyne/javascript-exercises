// The Oomba chat's one Assign card (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)";
// services/companion-assign.js, services/companion.js assignAct / actionAct): the roster endpoint (staff of the class
// only, the class APIs' limiter, only what the picker needs), who gets it (Whole class, a group as its members now, some
// students), the due day, every tap checked again on the server, Cancel taking the card and its history away, the done
// card with Undo removing exactly what this assign made, already assigned said plainly, and students' names never in
// what the AI is sent. Harness: tests/unit/_companion-actions-harness.js.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import { someAsync } from '../../server/db/each.js';

const H = await import('./_companion-actions-harness.js');
const { qa } = await import('../../server/db.js');
const RL = await import('../../server/services/ratelimit.js');
const S = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const F = await import('../../server/services/figures.js');
const HR = await import('../../server/services/homeroom.js');
const CA = await import('../../server/services/companion-assign.js');
await H.boot();

async function sheet(x, title = 'Area sheet') {
  const gen = F.genCatalog({ grade: '3' })[0];
  const w = await F.createWorksheet(x.teacher, { title, grade: '3', items: [{ kind: F.genOf(gen.id).kind, gen: gen.id, seed: 3 }] });
  assert.ok(w.ok, JSON.stringify(w));
  return w.id;
}
/** Maya in the Owls (g2), Leo in no group; the Foxes (g1) empty. */
async function groups(x) {
  const t = Date.now();
  await qa.run('INSERT INTO homeroom_rooms(class_id, groups, members, created_at, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(class_id) DO UPDATE SET groups=excluded.groups, members=excluded.members',
    x.A.id, JSON.stringify([{ id: 'g1', name: 'Foxes', color: '#8C6BD1' }, { id: 'g2', name: 'Owls', color: '#1F9D63' }]), JSON.stringify({ [x.maya.id]: 'g2' }), t, t);
}
const tap = (to, due = '', classId = '') => JSON.stringify({ to, due, classId });
const sheetCard = async (x, id) => H.ask(x, 'assignWorksheet', { classRef: 'Room 12 Owls' }, { type: 'figures-sheet', sheetId: id });
const figuresIn = async c => (await L.classLessons(c.id)).filter(cl => cl.kind === 'figures');
const day = ms => (ms === null || ms === undefined ? null : new Date(ms).toISOString().slice(0, 10));

test('the roster: staff of the class only (anyone else 404), the class APIs\' limiter, only what the picker needs', async () => {
  const x = await H.world(); await groups(x);
  const r = await H.get(`/api/companion/assign-targets/${x.A.id}`, x.tc);
  assert.equal(r.status, 200, await r.clone().text());
  const d = await r.json();
  assert.deepEqual(Object.keys(d).sort(), ['classId', 'className', 'gc', 'groups', 'ok', 'students']);
  assert.deepEqual(d.groups.map(g => Object.keys(g).sort()), [['color', 'count', 'id', 'members', 'name'], ['color', 'count', 'id', 'members', 'name']]);
  assert.deepEqual(d.groups.map(g => [g.name, g.count]), [['Foxes', 0], ['Owls', 1]]);
  assert.deepEqual(d.groups[1].members, [x.maya.id]);
  assert.deepEqual(d.students.map(s => Object.keys(s).sort()), [['id', 'name'], ['id', 'name']], 'no usernames, emails or scores');
  assert.deepEqual(d.students.map(s => s.name).sort(), ['Leo Stone', 'Maya Brook']);
  assert.doesNotMatch(JSON.stringify(d), /username|email|score|password/i);
  // another teacher's class, a student, nobody: 404
  assert.equal((await H.get(`/api/companion/assign-targets/${x.O.id}`, x.tc)).status, 404);
  assert.equal((await H.get(`/api/companion/assign-targets/${x.A.id}`, await H.cookieFor(x.maya.id))).status, 404);
  assert.equal((await H.get(`/api/companion/assign-targets/${x.A.id}`)).status, 404);
  assert.equal((await H.get('/api/companion/assign-targets/nope', x.tc)).status, 404);
  // the class APIs' own limiter (homeroom-state): its count goes up, and a full bucket answers 429
  RL._reset();
  await H.get(`/api/companion/assign-targets/${x.A.id}`, x.tc);
  assert.equal(RL.count(`homeroom-state:${x.teacher.id}`), 1);
  while (RL.allow(`homeroom-state:${x.teacher.id}`, 3000, 3600e3));
  assert.equal((await H.get(`/api/companion/assign-targets/${x.A.id}`, x.tc)).status, 429);
});

test('who gets it: a group becomes its members now, some students, a due day; all checked again on the server', async () => {
  const x = await H.world(); await groups(x);
  const id = await sheet(x);
  // a group: the Owls (Maya), due on a day
  let { bot, card } = await sheetCard(x, id);
  assert.equal(card.asg.what, 'sheet'); assert.equal(card.asg.classId, x.A.id); assert.match(card.asg.sub, /Worksheet · 1 question/);
  // checked on the server: an empty group, a group of another class, a student from another class, a bad day, nobody
  const no = async (v, code) => { const r = await H.act(x, bot.id, 'actionDo', v); assert.equal(r.status, 400, await r.clone().text()); assert.equal((await r.json()).code, code); };
  await no(tap({ kind: 'group', ids: ['g1'] }), 'emptyGroup');
  await no(tap({ kind: 'group', ids: ['nope'] }), 'badTarget');
  await no(tap({ kind: 'students', ids: [x.leo.id, (await H.world()).maya.id] }), 'notInClass');
  await no(tap({ kind: 'students', ids: [] }), 'noStudents');
  await no(tap({ kind: 'nobody', ids: [] }), 'badTarget');
  await no(tap({ kind: 'all', ids: [] }, '2026-02-30'), 'badDate');
  assert.equal((await H.act(x, bot.id, 'actionDo', tap({ kind: 'all', ids: [] }, '', x.O.id))).status, 404, 'a class not on the card');
  assert.equal((await figuresIn(x.A)).length, 0, 'nothing assigned by a refused tap');
  assert.equal((await H.chatOf(x)).turns.find(t => t.id === bot.id).note.action.state, 'open', 'the card stays open');
  const done = await H.doIt(x, bot, tap({ kind: 'group', ids: ['g2'] }, '2026-12-04'));
  let cl = (await figuresIn(x.A))[0];
  assert.deepEqual(await L.studentsOfLesson(cl.id), [x.maya.id]); assert.equal(day(cl.due_at), '2026-12-04');
  assert.deepEqual(done.change.done.to, { kind: 'group', n: 1, group: 'g2' });
  assert.deepEqual(done.change.done.ids, [x.maya.id]);
  assert.equal((await H.chatOf(x)).turns.find(t => t.id === bot.id).note.action.state, 'done', 'the AI\'s answer keeps its words; its card is done');
  // Undo removes exactly what this assign made
  await H.undo(x, done.id);
  assert.equal((await figuresIn(x.A)).length, 0);
  // some students: Leo only, no due day
  ({ bot } = await sheetCard(x, id));
  const d2 = await H.doIt(x, bot, tap({ kind: 'students', ids: [x.leo.id] }));
  cl = (await figuresIn(x.A))[0];
  assert.deepEqual(await L.studentsOfLesson(cl.id), [x.leo.id]); assert.equal(cl.due_at, null);
  assert.deepEqual(d2.change.done.to, { kind: 'students', n: 1 });
  // the whole class
  ({ bot } = await sheetCard(x, id));
  const d3 = await H.doIt(x, bot, tap({ kind: 'all', ids: [] }));
  assert.deepEqual(d3.change.done.to.kind, 'all');
  assert.ok(await someAsync(await figuresIn(x.A), async c => !(await L.studentsOfLesson(c.id)).length));
});

test('Cancel takes the card and its history away; names never reach the AI; already assigned is said plainly', async () => {
  const x = await H.world();
  const id = await sheet(x);
  const { bot } = await sheetCard(x, id);
  const r = await H.act(x, bot.id, 'actionNo');
  assert.equal(r.status, 200);
  const after = await H.chatOf(x);
  // the AI's answer keeps its words, the card goes; the next message's history has no card
  assert.ok(!(after.turns.find(t => t.id === bot.id) || { note: {} }).note.action);
  const calls = H.standIn(() => 'OK.');
  await H.say(x, 'Thanks', { type: 'teach' });
  assert.doesNotMatch(H.sentToAi(calls), /assign worksheet|Not now was tapped|declined/i);
  // assigned to Maya by name on the card: her name never reaches the AI, only a count
  const card2 = await sheetCard(x, id);
  await H.doIt(x, card2.bot, tap({ kind: 'students', ids: [x.maya.id] }));
  const calls2 = H.standIn(() => 'OK.');
  await H.say(x, 'What did I just do?', { type: 'teach' });
  const sent = H.sentToAi(calls2);
  assert.doesNotMatch(sent, /Maya|Brook/);
  assert.doesNotMatch(await H.storedForAi(x), /Maya|Brook/, 'only ids and counts are kept');
  // a lesson plan already in the class: the tap says so and assigns nothing
  const les = (await L.createLesson(x.teacher, x.s.id, { title: 'My Fractions Lesson' })).lesson;
  const { bot: lb } = await H.ask(x, 'assignLesson', { lesson: 'fractions', classRef: 'Room 14 Foxes' });
  assert.ok((await L.assign(x.teacher, x.B.id, les.id, {})).ok);
  const rr = await H.act(x, lb.id, 'actionDo', tap({ kind: 'all', ids: [] }));
  assert.equal(rr.status, 400); const body = await rr.json();
  assert.equal(body.code, 'alreadyAssigned'); assert.match(body.error, /already has it assigned/);
});

test('resolveTo and dueOf (services/companion-assign.js)', async () => {
  const x = await H.world(); await groups(x);
  assert.deepEqual(await CA.resolveTo(x.A, { kind: 'all' }), { ok: true, kind: 'all', students: [], n: 2 });
  assert.deepEqual(await CA.resolveTo(x.A, { kind: 'group', ids: ['g2'] }), { ok: true, kind: 'group', students: [x.maya.id], n: 1, group: 'g2' });
  assert.equal((await CA.resolveTo(x.A, { kind: 'group', ids: ['g1'] })).code, 'emptyGroup');
  assert.equal((await CA.resolveTo(x.A, { kind: 'students', ids: ['x'] })).code, 'notInClass');
  // a student who left the class is no longer one of its students
  await S.removeFromClass({ id: x.admin.id }, x.A.id, x.leo.id);
  assert.equal((await CA.resolveTo(x.A, { kind: 'students', ids: [x.leo.id] })).code, 'notInClass');
  assert.equal((await HR.studentsOf(x.A.id)).length, 1);
  assert.deepEqual(CA.dueOf('2026-12-04'), { ok: true, due: '2026-12-04' });
  assert.deepEqual(CA.dueOf(''), { ok: true, due: null });
  assert.equal(CA.dueOf('2026-13-01').code, 'badDate');
  assert.equal(CA.dueOf('Friday').code, 'badDate');
});
