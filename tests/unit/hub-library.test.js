// The Hub catalog's My library section (docs/decisions.md "Hub catalog: My library section (29 Nov)";
// services/homeroom-library.js, routes/homeroom.js catalogHtml):
//   - the teacher's Arithmetic Lab activity, a lesson plan and a Builder game, newest first, above Lessons and lesson plans;
//   - left out: kinds the Hub can't hand out (a board, a worksheet, a book, a quiz set, a rubric), another teacher's
//     things, a colleague's shared lesson plan, a lesson plan of another school; nothing at all for a student;
//   - what the search, the grade and the chips read on each card (the words, the grades, the kind and the subject);
//   - handing out: the activity as its game opening at the set (and once per desk), the lesson plan as Classroom assigns
//     it; another teacher's activity or lesson plan is refused.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { q } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { getUser } = await import('../../server/auth.js');
const L = await import('../../server/services/lessons.js');
const GS = await import('../../server/services/game-sets.js');
const HLIB = await import('../../server/services/homeroom-library.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const { libraryWorld, builderGame, cookieOf, officialGame } = await import('../support/my-library-seed.js');
const SCH = await import('../../server/services/schools.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

const w = libraryWorld({ assign: false });
const { ana, ben, cls, kid, made, school } = w;
Object.assign(config, { homeroom: true, homeroomUsers: [ana.username.toLowerCase(), ben.username.toLowerCase()] });
// Ben's own things (never in Ana's list), and a lesson plan he shares with the school (read only for Ana: not handed out)
const benGame = builderGame(ben, 'Ben Secret Game');
const benSet = GS.save(made.lab.id, ben.id, [{ k: 'add', p: [[1, 2]], l: 'guided' }], null, 'arithmetic-lab', { title: 'Ben secret sums' }).id;
const benPlan = L.createLesson(ben, school.id, { title: 'Ben shared plan' }).lesson.id;
q.run('UPDATE lessons SET shared=1 WHERE id=?', benPlan);
// A Crossword of Ana's (Words, grades 2 to 8: what the grade select and the chips read), older than the rest
const cw = officialGame('crossword', 'Crossword');
const cross = GS.save(cw.id, ana.id, [{ t: 'Habitats', w: [['desert', 'Dry and sandy'], ['forest', 'Many trees'], ['ocean', 'Salt water']], r: 1, b: true, h: true }], null, 'crossword', { title: 'Habitats crossword' }).id;
q.run('UPDATE game_sets SET updated_at=? WHERE id=?', Date.now() - 3600e3, cross);

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const hub = async who => { const r = await fetch(`${base}/class/${cls.id}/hub`, { headers: { cookie: cookieOf(who.id) }, redirect: 'manual' }); return { status: r.status, text: await r.text() }; };

test('the section lists the teacher\'s lesson plan, Arithmetic Lab activity and game, newest first, and nothing the Hub can\'t hand out', () => {
  const list = HLIB.hubLibrary(getUser(ana.id), cls);
  assert.deepEqual(list.map(x => x.kind), ['plan', 'activity', 'game', 'activity'], 'newest change first: the plan, the activity, the game, the crossword');
  assert.deepEqual(list.map(x => x.id), [`P:${made.plan}`, `A:${made.activity}`, made.game.id, `A:${cross}`], 'each with the pick id its handout takes');
  const act = list[1];
  assert.equal(act.title, 'Smoke test addition', 'the teacher\'s own title');
  assert.equal(act.kindLine, 'Arithmetic Lab activity · 10 problems', 'what it is: My library\'s own line');
  assert.equal(act.grades, undefined, 'Arithmetic Lab has no grades on the shelf: every grade keeps it');
  assert.deepEqual(list[3].grades, { from: 2, to: 8 }, 'a Crossword: its game\'s grades');
  assert.equal(list[3].subject, 'words', 'and its subject, for the subject chips');
  const ids = list.map(x => x.id).join(' ');
  for (const left of [made.board, made.worksheet, made.book, made.quiz, made.rubric]) assert.ok(!ids.includes(left), 'a board, worksheet, book, quiz set or rubric is left out');
  for (const theirs of [benGame.id, benSet, benPlan]) assert.ok(!ids.includes(theirs), 'another teacher\'s things are never here, shared or not');
  // the newest change comes first: the activity edited now goes to the top
  q.run('UPDATE game_sets SET updated_at=? WHERE id=?', Date.now() + 1000, made.activity);
  assert.equal(HLIB.hubLibrary(getUser(ana.id), cls)[0].id, `A:${made.activity}`);
  // a student has no library; nor does a class of another school get this school's lesson plan
  assert.deepEqual(HLIB.hubLibrary(getUser(kid.id), cls), []);
  assert.ok(!HLIB.hubLibrary(getUser(ana.id), { ...cls, school_id: 'elsewhere' }).some(x => x.kind === 'plan'));
});

test('the catalog shows My library directly above Lessons and lesson plans, with what search, grade and chips read', async () => {
  const r = await hub(ana);
  assert.equal(r.status, 200);
  const lib = r.text.indexOf('data-csec="library"'), lessons = r.text.indexOf('data-csec="lessons"'), grammarOrTools = Math.max(r.text.indexOf('data-csec="tools"'), r.text.indexOf('data-csec="grammar"'));
  assert.ok(lib > 0 && lib < lessons, 'My library comes before Lessons and lesson plans');
  assert.ok(grammarOrTools < lib, '... and after the other sections');
  const sec = r.text.slice(lib, lessons);
  assert.match(sec, /<h2 class="hr-cap">My library<\/h2>/);
  assert.match(sec, /data-cseeall/, 'See all, as every section has');
  const card = id => { const i = sec.indexOf(`data-hritem="${id}"`); assert.ok(i > 0, `card ${id}`); return sec.slice(sec.lastIndexOf('<li', i), sec.indexOf('</li>', i)); };
  const act = card(`A:${made.activity}`);
  assert.match(act, /data-k="lib" data-lk="activity"/, 'the chips read its kind');
  assert.match(act, /data-q="smoke test addition arithmetic lab activity · 10 problems activity"/, 'the search reads its title and what it is');
  assert.doesNotMatch(act, /data-gf=/);
  assert.match(card(`A:${cross}`), /data-gf="2" data-gt="8"/, 'the grade select reads a game\'s grades');
  assert.match(act, /class="hr-item hr-give hr-ccard"/, 'the same card as every other handout');
  const plan = card(`P:${made.plan}`);
  assert.match(plan, /data-lk="plan"/);
  assert.doesNotMatch(plan, /data-gf=/, 'no grades: every grade keeps it, as other cards without grades');
  assert.match(card(made.game.id), /data-lk="game"/);
  // (the first test changed the activity last: it is first now)
  const at = id => sec.indexOf(`data-hritem="${id}"`);
  assert.ok(at(`A:${made.activity}`) < at(`P:${made.plan}`) && at(`P:${made.plan}`) < at(made.game.id) && at(made.game.id) < at(`A:${cross}`), 'newest first in the markup too');
  for (const left of [made.board, made.worksheet, made.book, made.quiz, made.rubric, benGame.id, benSet]) assert.ok(!sec.includes(left));
  // Ben, with no library of his own here (his class is not this one): the Hub's gate; a student never gets the catalog
  assert.notEqual((await hub(kid)).text.includes('data-csec="library"'), true);
});

test('an empty library: no section at all', async () => {
  const solo = libraryWorld({ assign: false });
  config.homeroomUsers.push(solo.ben.username.toLowerCase());
  TOOLS.givePlan(solo.ben.id);
  const c2 = SCH.createClass(solo.boss, solo.school.id, { name: 'Room 5', teacherId: solo.ben.id }).class;
  const r = await fetch(`${base}/class/${c2.id}/hub`, { headers: { cookie: cookieOf(solo.ben.id) } });
  const text = await r.text();
  assert.equal(r.status, 200);
  assert.ok(text.includes('data-csec="lessons"') && !text.includes('data-csec="library"'), 'hidden, like any empty section');
});

test('handing out: the activity opens its game at the set, the lesson plan is assigned as Classroom does; others\' are refused', async () => {
  const u = getUser(ana.id);
  const r = HO.handOut(u, cls, { setId: made.activity, to: { kind: 'all' }, grade: 'score' });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.title, 'Smoke test addition');
  const step = q.get("SELECT s.options, s.title, s.game_id FROM class_lessons cl JOIN lesson_steps s ON s.lesson_id=cl.lesson_id WHERE cl.id=?", r.classLesson.id);
  assert.equal(step.game_id, made.lab.id);
  assert.equal(step.options, `chapter=${made.activity}&lock=1`, 'the options its Assign page sends');
  assert.equal(step.title, 'Smoke test addition');
  const card = HO.boardView(cls).handouts.find(x => x.id === r.classLesson.id);
  assert.ok(card, 'a Hub handout on the board');
  assert.equal(card.title, 'Smoke test addition', 'named as the activity, on the board and the desks');
  assert.equal(HO.handOut(u, cls, { setId: made.activity, to: { kind: 'all' } }).code, 'alreadyOnDesk', 'once per desk');
  assert.equal(HO.handOut(u, cls, { setId: benSet, to: { kind: 'all' } }).code, 'pickGame', 'another teacher\'s activity');
  // the lesson plan: a class lesson of the class, as the class page assigns it
  const p = HO.handOutPlan(u, cls, { lessonId: made.plan, to: { kind: 'desk', id: kid.id }, dueAt: '2030-01-10' });
  assert.equal(p.ok, true, p.code);
  assert.equal(p.title, 'Fractions on a number line');
  const cl = q.get('SELECT lesson_id, due_at FROM class_lessons WHERE id=?', p.classLesson.id);
  assert.equal(cl.lesson_id, made.plan);
  assert.ok(cl.due_at);
  assert.deepEqual(q.all('SELECT user_id FROM class_lesson_students WHERE class_lesson_id=?', p.classLesson.id).map(x => x.user_id), [kid.id], 'exactly that desk');
  assert.equal(HO.handOutPlan(u, cls, { lessonId: made.plan, to: { kind: 'all' } }).code, 'planInClass');
  assert.equal(HO.handOutPlan(u, cls, { lessonId: benPlan, to: { kind: 'all' } }).code, 'noPlanHere', 'a colleague\'s plan is copied first');
  // through the Hub's own route, with its message
  const res = await fetch(`${base}/api/homeroom/${cls.id}/handouts`, { method: 'POST', headers: { cookie: cookieOf(ana.id), 'content-type': 'application/json' }, body: JSON.stringify({ planId: made.plan, to: { kind: 'all' } }) });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /already in this class/);
});
