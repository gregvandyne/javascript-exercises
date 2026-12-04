// Homeroom, step 2b (docs/decisions.md "Homeroom, step 2b"; services/homeroom-lessons.js, public/js/homeroom-lesson-make.js):
//   - the builder's settings: Arithmetic Lab, Algebra Builder and Crossword problems made from a seed pass the games'
//     own set cleaners; a version per group is a suggested easier / harder copy; the paper crossword's layout prints;
//   - a lesson is real question sets (one per version) linked by homeroom_lessons: create, edit (a set an assignment
//     opens is never changed under it), duplicate, delete (sets in use stay), only the owner (everyone else 404);
//   - handing out: each student gets their group's version (?chapter=s-...&lock=1 in the step's options), the base for
//     anyone without a group or version; Whole class with one version stays the whole class; refused twice; Score by
//     default; removing every desk takes all the versions handed out together;
//   - the desk card says Lesson and how many problems; scores flow into the Score (Arithmetic Lab: right of N;
//     Crossword: won); the preview and Print (owner only); an In order handout waits on the lesson page, the To do link
//     and the play page; the account's lessons go with it;
//   - Flashcards: the cards through the game's own cleanFlashItems, the study sheet as the worksheet, a desk card of
//     cards ('cards'), the set opens in Flashcards, a Test's % right is that share of the cards in the Score.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { qa } = await import('../../server/db.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const P = await import('../../server/services/progress.js');
const H = await import('../../server/services/homeroom.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const HL = await import('../../server/services/homeroom-lessons.js');
const G = await import('../../server/services/game-sets.js');
const M = await import('../../public/js/homeroom-lesson-make.js');
const { PRINTERS } = await import('../../server/services/game-print.js');
const games = await import('../../server/services/games.js');
const AD = await import('../../server/services/account-delete.js');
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

const boss = await createUser({ username: 'HlBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Lesson Oak' })).school;
const staff = async name => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id);
const rivera = await staff('Ms Rivera'), other = await staff('Mr Other'), noPlan = await staff('Ms Noplan');
for (const u of [rivera, other]) await TOOLS.givePlan(u.id);
const cls = (await S.createClass(boss, oak.id, { name: 'Room 5', teacherId: rivera.id })).class;
const cls2 = (await S.createClass(boss, oak.id, { name: 'Room 6', teacherId: rivera.id })).class;
const otherCls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: other.id })).class;
const kidIn = async (c, n) => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, c.id, u.id); return await getUser(u.id); };
const kids = await Promise.all(['Ava', 'Ben', 'Cleo', 'Dev', 'Eli'].map(async n => await kidIn(cls, n)));
const kids2 = await Promise.all(['Fay', 'Gus'].map(async n => await kidIn(cls2, n)));
config.homeroom = true; config.homeroomUsers = [rivera, other, noPlan].map(u => u.username.toLowerCase());

const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
async function made(title, slug) {
  const g = await games.createGame(official.id, { title });
  const v = await games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=? WHERE id=?", v.id, slug, g.id);
  return await games.getGame(g.id);
}
const LAB = await made('Arithmetic Lab', 'arithmetic-lab'), AB = await made('Algebra Builder', 'algebra-builder'), CW = await made('Crossword', 'crossword'), FC = await made('Flashcards', 'flashcards');
// Groups in Room 5: Stretch (Ava, Ben), On track (Cleo), Building (Dev); Eli in none.
const room = await H.roomOf(cls.id), [stretch, onTrack, building] = room.groups;
assert.ok((await H.saveGroups(rivera, cls, { groups: room.groups, members: { [kids[0].id]: stretch.id, [kids[1].id]: stretch.id, [kids[2].id]: onTrack.id, [kids[3].id]: building.id } })).ok);
const api = (c = cls) => `/api/homeroom/${c.id}`;
const WORDS = [['habitat', 'Where an animal lives'], ['predator', 'An animal that hunts'], ['prey', 'An animal that is hunted'], ['forest', 'Lots of trees together']];
const ident = g => M.groupIdent(g);
const versionsFor = (slug, b) => room.groups.map((g, i) => ({ key: ident(g), label: g.key, s: M.suggest(slug, b, M.leanOf(i, room.groups.length), 100 + i) }));

test('the builder\'s settings: made from a seed, the games\' own cleaners keep them, versions lean easier and harder', () => {
  for (const op of M.ARITH.ops) for (const [size] of M.ARITH.sizes[op]) for (const method of M.ARITH.methods[op]) {
    const s = M.fill('arithmetic-lab', { op, size, method, count: 20, level: 'guided', seed: 11 });
    assert.equal(s.problems.length, 20, `${op} ${size}`);
    assert.ok(HL.cleanSettings('arithmetic-lab', s).ok, `${op} ${size} ${method}`);
  }
  for (const mode of M.ALGEBRA.modes) for (const level of M.ALGEBRA.levels) {
    const s = M.fill('algebra-builder', { mode, level, count: 10, seed: 5 });
    assert.equal(s.problems.length, 10); assert.ok(HL.cleanSettings('algebra-builder', s).ok, `${mode} ${level}`);
  }
  // The same seed, the same problems (the preview and the saved set agree); a changed count makes them again.
  assert.deepEqual(M.fill('arithmetic-lab', { op: 'divide', size: '3/1', count: 10, seed: 3 }).problems, M.fill('arithmetic-lab', { op: 'divide', size: '3/1', count: 10, seed: 3 }).problems);
  const b = M.defaults('arithmetic-lab', 9);
  assert.equal(b.size, '3/1'); assert.equal(b.level, 'guided');
  const harder = M.suggest('arithmetic-lab', b, 1, 2), easier = M.suggest('arithmetic-lab', b, -1, 3);
  assert.equal(harder.size, '4/1'); assert.equal(harder.level, 'onMyOwn');
  assert.equal(easier.size, '2/1'); assert.equal(easier.level, 'countUp');
  assert.deepEqual([M.leanOf(0, 3), M.leanOf(1, 3), M.leanOf(2, 3), M.leanOf(0, 1)], [1, 0, -1, 0]);
  assert.equal(M.suggest('algebra-builder', M.defaults('algebra-builder', 4), 1, 5).level, 'medium');
  assert.equal(M.suggest('crossword', { words: WORDS, bank: true, hints: true, seed: 2 }, 1).bank, false);
  // The paper crossword: every word down, and the game's own printer takes the layout.
  const lay = M.crossLayout(WORDS.map(w => w[0]), 4);
  assert.equal(lay.e.length, WORDS.length);
  assert.ok(PRINTERS.get('crossword').clean({ t: 'Habitats', w: WORDS, g: lay }).ok);
  // A group's identity: its name, or an unnamed default group's key.
  assert.equal(ident(stretch), 'k:stretch'); assert.equal(ident({ name: ' Tigers ' }), 'n:tigers');
  assert.equal(M.algebraText('x^2-3x-18'), 'x² − 3x − 18');
  // Crossword: a word without a clue, too few words, unkind words: refused.
  assert.equal(HL.cleanSettings('crossword', { words: WORDS.slice(0, 2) }).code, 'fewWords');
  assert.equal(HL.cleanSettings('crossword', { words: [...WORDS.slice(0, 3), ['ocean', '']] }).code, 'missingClue');
  assert.equal(HL.cleanSettings('crossword', { words: [...WORDS.slice(0, 3), ['ocean', 'Call 555-123-4567 now']] }).code, 'words');
});

let labLesson, cwLesson;
test('create, list and edit a lesson: real question sets, one per version; only the owner', async () => {
  const baseS = M.defaults('arithmetic-lab', 21);
  const r = await as(rivera)(`${api()}/lessons`, { body: { slug: 'arithmetic-lab', title: 'Long division practice', instructions: 'Show every step.', base: baseS, versions: versionsFor('arithmetic-lab', baseS) } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.toast, /Saved to My lesson plans/);
  labLesson = await HL.getMine(rivera, r.json.id);
  assert.equal(labLesson.versions.length, 3);
  const sets = [labLesson.base.set, ...labLesson.versions.map(v => v.set)];
  assert.equal(new Set(sets).size, 4, 'four sets');
  for (const s of sets) { const set = await G.get(LAB.id, s); assert.equal(set.ownerId, rivera.id); assert.equal(set.items[0].k, 'divide'); }
  assert.deepEqual((await G.get(LAB.id, labLesson.base.set)).items[0].p, baseS.problems, 'the exact problems of the preview');
  assert.equal((await G.get(LAB.id, labLesson.versions[0].set)).items[0].l, 'onMyOwn', 'Stretch: less help');
  assert.match((await G.get(LAB.id, labLesson.versions[0].set)).title, /Long division practice · stretch/);
  const list = r.json.lessons;
  assert.equal(list.length, 1); assert.equal(list[0].n, 10); assert.equal(list[0].versions.length, 3);
  // The board's page carries My lessons and the lesson games.
  const page = await as(rivera)(`/class/${cls.id}/hub`);
  assert.match(page.text, /id="hr-lessons"/); assert.match(page.text, /Long division practice/); assert.match(page.text, /"lessonGames":\[\{"slug":"arithmetic-lab"/);
  // Edit: a new name and an easier base; the sets stay the same (nothing opens them yet).
  const easier = M.fill('arithmetic-lab', { ...baseS, size: '2/1', problems: null });
  const e = await as(rivera)(`${api()}/lessons`, { body: { id: labLesson.id, slug: 'arithmetic-lab', title: 'Division practice', instructions: 'Show every step.', base: easier, versions: labLesson.versions.map(v => ({ key: v.key, label: v.label, s: v.s })) } });
  assert.equal(e.status, 200, e.text);
  const ed = await HL.getMine(rivera, labLesson.id);
  assert.equal(ed.base.set, labLesson.base.set); assert.equal(ed.title, 'Division practice');
  assert.deepEqual((await G.get(LAB.id, ed.base.set)).items[0].p, easier.problems);
  labLesson = ed;
  // Refusals: no name, a bad word, another game, someone else's lesson, a student, no plan.
  assert.equal((await as(rivera)(`${api()}/lessons`, { body: { slug: 'arithmetic-lab', title: ' ', base: baseS } })).json.code, 'needTitle');
  assert.equal((await as(rivera)(`${api()}/lessons`, { body: { slug: 'arithmetic-lab', title: 'Call 555-123-4567', base: baseS } })).json.code, 'words');
  assert.equal((await as(rivera)(`${api()}/lessons`, { body: { slug: 'sudoku', title: 'X', base: baseS } })).json.code, 'badGame');
  assert.equal((await as(rivera)(`${api()}/lessons`, { body: { slug: 'arithmetic-lab', title: 'X', base: baseS, versions: [{ key: 'bad', label: 'x', s: baseS }] } })).json.code, 'settings');
  assert.equal((await as(other)(`${api(otherCls)}/lessons`, { body: { id: labLesson.id, slug: 'arithmetic-lab', title: 'Mine now', base: baseS } })).status, 404);
  assert.deepEqual((await as(other)(`${api(otherCls)}/lessons`)).json.lessons, [], 'nobody else\'s lessons');
  for (const who of [kids[0], noPlan, null]) assert.equal((await as(who)(`${api()}/lessons`)).status, 404);
  // The same lessons from another of the teacher's classes.
  assert.equal((await as(rivera)(`${api(cls2)}/lessons`)).json.lessons.length, 1);
});

test('Crossword and Algebra Builder lessons; the preview; duplicate and delete', async () => {
  const cw = await as(rivera)(`${api()}/lessons`, { body: { slug: 'crossword', title: 'Habitats', base: { words: WORDS, bank: true, hints: true, seed: 3 } } });
  assert.equal(cw.status, 200, cw.text);
  cwLesson = await HL.getMine(rivera, cw.json.id);
  assert.equal((await G.get(CW.id, cwLesson.base.set)).items[0].t, 'Habitats', 'the puzzle\'s own title is the lesson\'s name');
  const ab = await as(rivera)(`${api()}/lessons`, { body: { slug: 'algebra-builder', title: 'Solve it', base: M.defaults('algebra-builder', 8) } });
  assert.equal(ab.status, 200, ab.text);
  const abl = await HL.getMine(rivera, ab.json.id);
  assert.equal((await G.get(AB.id, abl.base.set)).items.length, 5);
  // The preview: the game's own printer (Arithmetic Lab's), the lesson's name on top.
  const pv = await as(rivera)(`${api()}/lessons/preview`, { body: { slug: 'arithmetic-lab', title: 'Draft', instructions: 'Go!', settings: M.defaults('arithmetic-lab', 4) } });
  assert.equal(pv.status, 200, pv.text); assert.match(pv.json.html, /class="cwp bbp"/); assert.match(pv.json.html, /<h1>Draft<\/h1>/); assert.match(pv.json.html, /Go!/);
  const pa = await as(rivera)(`${api()}/lessons/preview`, { body: { slug: 'algebra-builder', title: 'A', settings: M.defaults('algebra-builder', 4) } });
  assert.match(pa.json.html, /abp-list/); assert.match(pa.json.html, /Solve for x/);
  const pc = await as(rivera)(`${api()}/lessons/preview`, { body: { slug: 'crossword', title: 'Habitats', settings: { words: WORDS, seed: 2 } } });
  assert.match(pc.json.html, /cwp-grid/); assert.match(pc.json.html, /Where an animal lives/);
  assert.equal((await as(kids[0])(`${api()}/lessons/preview`, { body: { slug: 'crossword', settings: {} } })).status, 404);
  // Duplicate: new sets; delete: the sets go too.
  const d = await as(rivera)(`${api()}/lessons/${abl.id}/duplicate`, { body: {} });
  assert.equal(d.status, 200, d.text);
  const copy = await HL.getMine(rivera, d.json.id);
  assert.equal(copy.title, 'Copy of Solve it'); assert.notEqual(copy.base.set, abl.base.set);
  assert.equal((await as(other)(`${api(otherCls)}/lessons/${abl.id}/delete`, { body: {} })).status, 404);
  const del = await as(rivera)(`${api()}/lessons/${copy.id}/delete`, { body: {} });
  assert.equal(del.status, 200); assert.equal(await HL.getMine(rivera, copy.id), null); assert.equal(await G.get(AB.id, copy.base.set), null);
});

test('handing a lesson out: each student gets their group\'s version; Score by default; a desk card; never twice', async () => {
  const give = body => as(rivera)(`${api()}/handouts`, { body });
  const r = await give({ lessonId: labLesson.id, to: { kind: 'all' } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.toast, /Division practice is on 5 desks, with a version for each group/);
  const hs = r.json.handouts.filter(h => h.lesson);
  assert.equal(hs.length, 4, 'three groups and the base (Eli has no group)');
  assert.ok(hs.every(h => h.grade === 'score' && h.title === 'Division practice' && h.batch === hs[0].batch));
  const setOf = async kid => { const c = (await HO.deskView(cls, kid))[0]; return /chapter=(s-[a-z0-9]{10})&lock=1/.exec(c.href)[1]; };
  const v = k => labLesson.versions.find(x => x.key === k).set;
  assert.equal(await setOf(kids[0]), v('k:stretch')); assert.equal(await setOf(kids[1]), v('k:stretch'));
  assert.equal(await setOf(kids[2]), v('k:onTrack')); assert.equal(await setOf(kids[3]), v('k:building'));
  assert.equal(await setOf(kids[4]), labLesson.base.set, 'no group: the lesson as built');
  const card = (await HO.deskView(cls, kids[0]))[0];
  assert.equal(card.lesson, true); assert.equal(card.n, 10); assert.equal(card.unit, 'problems'); assert.equal(card.title, 'Division practice');
  assert.equal(card.instructions, 'Show every step.');
  assert.match(card.href, /^\/play\/arithmetic-lab\?lesson=.+&step=.+&chapter=s-[a-z0-9]{10}&lock=1$/);
  // The student's own desk never shows a group name or another version.
  const st = await as(kids[3])(`/api/desk/${cls.id}/state`);
  assert.doesNotMatch(st.text, /stretch|onTrack|building|Stretch|Building/);
  // Twice for anyone: refused. Free play of the same game is still its own thing.
  const again = await give({ lessonId: labLesson.id, to: { kind: 'desk', id: kids[2].id } });
  assert.equal(again.json.code, 'lessonOnDesk'); assert.match(again.json.error, /already has this lesson/);
  assert.equal((await give({ gameId: LAB.id, to: { kind: 'desk', id: kids[2].id } })).status, 200);
  // Someone else's lesson, a bad grade: refused.
  assert.equal((await as(other)(`${api(otherCls)}/handouts`, { body: { lessonId: labLesson.id, to: { kind: 'all' } } })).json.code, 'noLesson');
  assert.equal((await give({ lessonId: cwLesson.id, to: { kind: 'all' }, grade: 'stars' })).json.code, 'badGrade');
  // Whole class with one version for everyone stays the whole class; Completion when picked.
  const cwr = await give({ lessonId: cwLesson.id, to: { kind: 'all' }, order: 'any', grade: 'completion' });
  assert.equal(cwr.status, 200, cwr.text);
  const cwh = cwr.json.handouts.find(h => h.title === 'Habitats');
  assert.deepEqual(await L.studentsOfLesson(cwh.id), []); assert.equal(cwh.grade, 'completion'); assert.equal(cwh.unit, 'words'); assert.equal(cwh.n, 4);
  // Another class: the same versions by the groups' identities (its default groups).
  const room2 = await H.roomOf(cls2.id);
  assert.ok((await H.saveGroups(rivera, cls2, { groups: room2.groups, members: { [kids2[0].id]: room2.groups[2].id } })).ok);
  assert.equal((await as(rivera)(`${api(cls2)}/handouts`, { body: { lessonId: labLesson.id, to: { kind: 'all' } } })).status, 200);
  assert.equal(/chapter=(s-[a-z0-9]{10})/.exec((await HO.deskView(cls2, kids2[0]))[0].href)[1], v('k:building'));
  assert.equal(/chapter=(s-[a-z0-9]{10})/.exec((await HO.deskView(cls2, kids2[1]))[0].href)[1], labLesson.base.set);
});

test('editing a lesson that is on desks never changes their sets; deleting keeps the sets in use', async () => {
  const was = await HL.getMine(rivera, labLesson.id);
  const s = M.fill('arithmetic-lab', { ...was.base.s, count: 5, problems: null });
  const r = await as(rivera)(`${api()}/lessons`, { body: { id: was.id, slug: 'arithmetic-lab', title: was.title, instructions: was.instructions, base: s, versions: [] } });
  assert.equal(r.status, 200, r.text);
  const now2 = await HL.getMine(rivera, was.id);
  assert.notEqual(now2.base.set, was.base.set, 'a new set; the old one stays for the desks');
  assert.equal((await G.get(LAB.id, was.base.set)).items[0].p.length, 10);
  for (const v of was.versions) assert.ok(await G.get(LAB.id, v.set), 'versions on desks stay');
  // Deleting the Crossword lesson: its set is on desks, so it stays.
  assert.equal((await as(rivera)(`${api()}/lessons/${cwLesson.id}/delete`, { body: {} })).status, 200);
  assert.ok(await G.get(CW.id, cwLesson.base.set));
  assert.equal((await HO.deskView(cls, kids[0])).find(x => x.title === 'Habitats').ready, true);
});

test('scores flow: Arithmetic Lab right of N, Crossword won, played without finishing is not scored', async () => {
  const gb = async () => await P.classProgress(cls.id);
  const lab = (await HO.deskView(cls, kids[0]))[0], step = (await L.steps((await L.getClassLesson(lab.id)).lesson_id))[0];
  assert.ok((await P.gameScore(kids[0], lab.id, step.id, 7)).ok);
  let g = await gb(); const col = g.lessons.findIndex(l => l.id === lab.id);
  const ava = g.students.find(p => p.id === kids[0].id);
  assert.deepEqual([ava.cells[col].score.earned, ava.cells[col].score.possible, ava.cells[col].score.pct], [7, 10, 70]);
  // the play page's end with won (Crossword finishes only when every word is right): all of it
  const cw = (await HO.deskView(cls, kids[1])).find(x => x.title === 'Habitats'), cstep = (await L.steps((await L.getClassLesson(cw.id)).lesson_id))[0];
  const end = await as(kids[1])(`/api/progress/${cw.id}/${cstep.id}/game`, { body: { event: 'end', score: null, won: true } });
  assert.equal(end.status, 200, end.text);
  // (Completion-graded: no Score item; make a score-graded copy to check the rule)
  await qa.run("UPDATE homeroom_handouts SET grade='score' WHERE class_lesson_id=?", cw.id);
  g = await gb();
  const ben = g.students.find(p => p.id === kids[1].id), ccol = g.lessons.findIndex(l => l.id === cw.id);
  assert.equal(ben.cells[ccol].score.pct, 100);
  // two minutes of play, no result: done, not scored
  assert.ok((await P.gameTime(kids[2], cw.id, cstep.id, 60)).ok); assert.ok((await P.gameTime(kids[2], cw.id, cstep.id, 60)).ok);
  g = await gb();
  const cleo = g.students.find(p => p.id === kids[2].id);
  assert.equal(cleo.cells[ccol].done, 1); assert.equal(cleo.cells[ccol].score, null);
});

test('Print worksheet: each version, the owner only; the answer key for Arithmetic Lab', async () => {
  const l = await HL.getMine(rivera, labLesson.id);
  const r = await as(rivera)(`${api()}/lessons/${l.id}/print`, { body: { version: '', key: true } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.html, /<h1>Division practice<\/h1>/); assert.match(r.json.html, /cwp-key/);
  assert.match(r.json.html, new RegExp(G.codeOf(l.base.set)));
  assert.doesNotMatch(r.json.html, /stretch|Stretch/, 'no group name on paper');
  assert.equal((await as(rivera)(`${api()}/lessons/${l.id}/print`, { body: { version: 'k:nope' } })).status, 404);
  assert.equal((await as(other)(`${api(otherCls)}/lessons/${l.id}/print`, { body: {} })).status, 404);
  assert.equal((await as(kids[0])(`${api()}/lessons/${l.id}/print`, { body: {} })).status, 404);
  assert.equal((await as(null)(`${api()}/lessons/${l.id}/print`, { body: {} })).status, 404);
});

test('an In order handout waits: the To do link and the play link show "Finish the one before it first"', async () => {
  // Eli: the base lesson (in order, not done) then the crossword (any order) then a new In order lesson.
  const ab = (await HL.listMine(rivera)).find(x => x.slug === 'algebra-builder');
  const r = await as(rivera)(`${api()}/handouts`, { body: { lessonId: ab.id, to: { kind: 'desk', id: kids[4].id } } });
  assert.equal(r.status, 200, r.text);
  const desk = await HO.deskView(cls, kids[4]), waiting = desk.find(x => x.title === 'Solve it');
  assert.equal(waiting.locked, true);
  assert.ok((await P.toDoFor(cls.id, kids[4].id)).some(x => x.id === waiting.id), 'it is on the To do list');
  const page = await as(kids[4])(`/class/${cls.id}/lessons/${waiting.id}`);
  assert.equal(page.status, 200); assert.match(page.text, /Finish the one before it on your desk first/); assert.match(page.text, new RegExp(`href="/class/${cls.id}/desk"`));
  assert.doesNotMatch(page.text, /\/play\/algebra-builder/);
  const step = (await L.steps((await L.getClassLesson(waiting.id)).lesson_id))[0];
  const play = await as(kids[4])(`/play/algebra-builder?lesson=${waiting.id}&step=${step.id}`);
  assert.match(play.text, /Finish the one before it on your desk first/); assert.doesNotMatch(play.text, /class="playbar"/);
  // The ones before it done: it opens.
  for (const c of desk.slice(0, desk.indexOf(waiting))) assert.ok((await P.markDone(kids[4], c.id, (await L.steps((await L.getClassLesson(c.id)).lesson_id))[0].id)).ok);
  const open = await as(kids[4])(`/class/${cls.id}/lessons/${waiting.id}`);
  assert.doesNotMatch(open.text, /Finish the one before it on your desk first/); assert.match(open.text, /\/play\/algebra-builder/);
  // The teacher opening the lesson page is never stopped.
  assert.doesNotMatch((await as(rivera)(`/class/${cls.id}/lessons/${waiting.id}`)).text, /Finish the one before it/);
});

test('Remove from every desk takes all the versions handed out together; the account\'s lessons go with it', async () => {
  const lab = (await HO.boardView(cls)).handouts.find(h => h.lesson && h.title === 'Division practice');
  const r = await as(rivera)(`${api()}/handouts/${lab.id}/remove`, { body: {} });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.handouts.filter(h => h.batch === lab.batch).length, 0);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM homeroom_handouts h JOIN class_lessons cl ON cl.id=h.class_lesson_id WHERE h.batch=? AND cl.removed_at IS NULL', lab.batch)).n, 0);
  // The account goes: its lessons and their sets.
  const t = await staff('Ms Gone'); await TOOLS.givePlan(t.id); config.homeroomUsers.push(t.username.toLowerCase());
  assert.ok((await HL.saveLesson(t, { slug: 'algebra-builder', title: 'Mine', base: M.defaults('algebra-builder', 2) })).ok);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM homeroom_lessons WHERE owner_id=?', t.id)).n, 1);
  const res = await AD.deleteAccount(t.id, boss, { by: 'admin', parentMade: false, leaveSchools: true });
  assert.ok(res.ok, JSON.stringify(res));
  assert.equal((await qa.get('SELECT COUNT(*) n FROM homeroom_lessons WHERE owner_id=?', t.id)).n, 0);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM game_sets WHERE owner_id=?', t.id)).n, 0);
});

const CARDS = [['habitat', 'Where an animal lives'], ['predator', 'An animal that hunts'], ['prey', 'An animal that is hunted'], ['forest', 'Lots of trees together'], ['pond', 'A small body of still water']];
test('Flashcards: cleanSettings uses the game\'s own cleanFlashItems; refusals; the builder\'s paste reader', () => {
  assert.ok(M.LESSON_SLUGS.includes('flashcards'));
  const c = HL.cleanSettings('flashcards', { cards: CARDS, a: 'd', seed: 4 }, '  Habitat   words ');
  assert.ok(c.ok, JSON.stringify(c));
  assert.deepEqual(c.items, G.cleanFlashItems([{ t: 'Habitat words', c: CARDS, a: 'd' }]), 'one item { t, c, a }, exactly the game\'s own clean set');
  assert.deepEqual(c.items[0].c[0], ['habitat', 'Where an animal lives', ''], 'cards come back as [term, definition, emoji]');
  assert.equal(c.items[0].t, 'Habitat words'); assert.equal(c.items[0].a, 'd');
  assert.equal(c.s.cards.length, 5); assert.equal(M.countOf('flashcards', c.s), 5); assert.equal(M.unitOf('flashcards'), 'cards');
  // an emoji on the front is kept; an unknown answer side reads as the term; empty rows are left out
  const e = HL.cleanSettings('flashcards', { cards: [['sun', 'Our star', '☀️'], ['moon', 'It goes around Earth'], ['', ''], ['', '  ']], a: 'x' });
  assert.ok(e.ok, JSON.stringify(e)); assert.equal(e.items[0].a, 't'); assert.equal(e.items[0].c[0][2], ''); assert.equal(e.items[0].c.length, 2); // an old emoji is accepted, not kept
  assert.equal(HL.cleanSettings('flashcards', { cards: CARDS.slice(0, 1) }).code, 'fewCards');
  assert.equal(HL.cleanSettings('flashcards', { cards: [...CARDS.slice(0, 2), ['ocean', '']] }).code, 'missingDef');
  assert.equal(HL.cleanSettings('flashcards', { cards: [...CARDS.slice(0, 2), ['Habitat', 'again']] }).code, 'sameCard');
  assert.equal(HL.cleanSettings('flashcards', { cards: [...CARDS.slice(0, 2), ['ocean', 'Call 555-123-4567 now']] }).code, 'words');
  assert.equal(HL.cleanSettings('flashcards', 'nope').code, 'settings');
  // at most 50 cards (fill keeps the first 50), and a version for a group starts as the same cards
  const many = Array.from({ length: 60 }, (_, i) => [`term ${i}`, `meaning ${i}`]);
  assert.equal(HL.cleanSettings('flashcards', { cards: many }).items[0].c.length, 50);
  assert.deepEqual(M.suggest('flashcards', { cards: CARDS, a: 't' }, 1).cards.map(x => x.slice(0, 2)), CARDS);
  assert.deepEqual(M.defaults('flashcards', 3), { cards: [], a: 't', seed: 3 });
  // the builder's paste reader: tab, " - ", ": ", the first comma; bullets, numbers and a header row go; no term twice
  assert.deepEqual(M.parseCards('Term, Definition\n- habitat - where an animal lives\n2. prey: an animal that is hunted\nforest\tlots of trees\nroot, holds the plant, in soil\nhabitat, again\nlonely'),
    [['habitat', 'where an animal lives'], ['prey', 'an animal that is hunted'], ['forest', 'lots of trees'], ['root', 'holds the plant, in soil'], ['lonely', '']]);
});

test('Flashcards lessons: saved as a Flashcards set, the study sheet, a desk card of cards, the Score from a Test', async () => {
  const r = await as(rivera)(`${api()}/lessons`, { body: { slug: 'flashcards', title: 'Habitat words', instructions: 'Learn until every card is mastered.', base: { cards: CARDS, a: 't', seed: 2 } } });
  assert.equal(r.status, 200, r.text);
  const l = await HL.getMine(rivera, r.json.id), set = await G.get(FC.id, l.base.set);
  assert.equal(set.ownerId, rivera.id); assert.equal(set.items[0].t, 'Habitat words'); assert.deepEqual(set.items[0].c.map(x => x[0]), CARDS.map(x => x[0]));
  const row = r.json.lessons.find(x => x.id === l.id);
  assert.equal(row.n, 5); assert.equal(row.slug, 'flashcards');
  // refusals come back as words for the teacher
  const few = await as(rivera)(`${api()}/lessons`, { body: { slug: 'flashcards', title: 'X', base: { cards: CARDS.slice(0, 1) } } });
  assert.equal(few.json.code, 'fewCards'); assert.match(few.json.error, /at least 2 cards/);
  assert.match((await as(rivera)(`${api()}/lessons`, { body: { slug: 'flashcards', title: 'X', base: { cards: [['a', 'b'], ['c', '']] } } })).json.error, /Every card needs a definition/);
  // the preview and Print: Flashcards' study sheet, the cards in a table, never an answer key
  const pv = await as(rivera)(`${api()}/lessons/preview`, { body: { slug: 'flashcards', title: 'Habitat words', instructions: 'Study!', settings: { cards: CARDS } } });
  assert.equal(pv.status, 200, pv.text); assert.match(pv.json.html, /fcp-table/); assert.match(pv.json.html, /Where an animal lives/); assert.match(pv.json.html, /Study!/);
  const pr = await as(rivera)(`${api()}/lessons/${l.id}/print`, { body: { version: '', key: true } });
  assert.equal(pr.status, 200, pr.text); assert.match(pr.json.html, new RegExp(G.codeOf(l.base.set))); assert.doesNotMatch(pr.json.html, /cwp-key/);
  // handed out to Ava's desk, graded by Score: the card says cards, the step opens the set in Flashcards
  const h = await as(rivera)(`${api()}/handouts`, { body: { lessonId: l.id, to: { kind: 'desk', id: kids[0].id } } });
  assert.equal(h.status, 200, h.text);
  const hh = h.json.handouts.find(x => x.title === 'Habitat words');
  assert.equal(hh.unit, 'cards'); assert.equal(hh.n, 5); assert.equal(hh.grade, 'score');
  const card = (await HO.deskView(cls, kids[0])).find(x => x.title === 'Habitat words');
  assert.equal(card.lesson, true); assert.equal(card.unit, 'cards'); assert.equal(card.n, 5); assert.equal(card.instructions, 'Learn until every card is mastered.');
  assert.match(card.href, new RegExp(`^/play/flashcards\\?lesson=.+&step=.+&chapter=${l.base.set}&lock=1$`));
  // a Match round alone (won, no number): done, not scored; then a Test at 60 %: 3 of the 5 cards
  const step = (await L.steps((await L.getClassLesson(card.id)).lesson_id))[0];
  const cellOf = async () => { const g = await P.classProgress(cls.id), col = g.lessons.findIndex(x => x.id === card.id); return g.students.find(p => p.id === kids[0].id).cells[col]; };
  assert.ok((await P.gameScore(kids[0], card.id, step.id, null, 'won')).ok);
  assert.equal((await cellOf()).done, 1); assert.equal((await cellOf()).score, null);
  assert.ok((await P.gameScore(kids[0], card.id, step.id, 60)).ok);
  assert.deepEqual([(await cellOf()).score.earned, (await cellOf()).score.possible, (await cellOf()).score.pct], [3, 5, 60]);
  // Learn until every card is mastered ends with 100: all of them
  assert.ok((await P.gameScore(kids[0], card.id, step.id, 100)).ok);
  assert.equal((await cellOf()).score.pct, 100);
});
