// Chat edits from anywhere (docs/decisions.md "Chat edits from anywhere (29 Nov)"): the Oomba chat changes what a teacher
// made from any page, through the same code the item's own editor uses, with a card before anything changes.
//   - Arithmetic Lab and Time Master activities (companion-actions/edits.js editActivity; the game's own generator and
//     checks), lesson plans (editLessonPlan: lessons.js updateLesson, updateStep), games built in the Builder
//     (companion-build.js changeTool: a confirm card, then the same change job);
//   - for each: found from another page; several fit: a pick card; confirm, then apply, then the new version (the same
//     item, never a second one), Undo; an invalid change refused in plain words; another teacher's item not found;
//     no student's name reaches the AI (what the stand-in AI received);
//   - the title fix: a student whose username shares a word with the title ("smoke_teacher", "Smoke test addition").
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.BRB_MOCK_DELAY_MS = '0';
const H = await import('./_companion-actions-harness.js');
await H.boot();
const { qa } = await import('../../server/db.js');
const { createUser, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const GF = await import('../../server/services/game-folders.js');
const SA = await import('../../server/services/set-assign.js');
const games = await import('../../server/services/games.js');
const GSETS = await import('../../server/services/game-sets.js');
const AC = await import('../../server/services/companion-actions/index.js');
const CO = await import('../../server/services/companion.js');
const CB = await import('../../server/services/companion-build.js');
const C = await import('../../server/services/oomba-chat.js');
const J = await import('../../server/services/oomba-jobs.js');
const agent = await import('../../server/builder/agent.js');
const runner = await import('../../server/builder/runner.js');
const PT = await import('../../server/services/playthrough.js');
const { studentNames } = await import('../../server/builder/lesson.js');
const LOGIC = await import('../../tools/box-by-box/src/lib/logic.ts');

const AL = async () => await games.getGameBySlug('arithmetic-lab');
const TM = async () => await games.getGameBySlug('time-master');
const ADD1 = { k: 'add', p: [[23, 45]], l: 'guided' };
const activity = async (x, title, item = ADD1, u = x.teacher, g) => {
  if (g === undefined)
    g = await AL();

  return (await GSETS.save(g.id, u.id, [item], null, g.slug, { title })).id;
};
const setOf = async (id, g) => { if (g === undefined) g = await AL(); return GSETS.get(g.id, id); };
const setsCount = async (u, g) => {
  if (g === undefined)
    g = await AL();

  return (await qa.get('SELECT COUNT(*) n FROM game_sets WHERE owner_id=? AND game_id=?', u.id, g.id)).n;
};
/** The tool result the AI got (the first doAction or changeGame call of the answer). */
const results = calls => calls.flatMap(c => c.messages.flatMap(m => (Array.isArray(m.content) ? m.content.filter(x => x.type === 'tool_result').map(x => JSON.parse(x.content)) : [])));
/** A student whose username shares a word with the teacher's title (the owner's live case). */
async function smokeStudent(x) {
  const u = await createUser({ username: `smoke_teacher${Math.floor(Math.random() * 1e6)}`.slice(0, 20), password: 'kid-pass-12345' });
  await S.addMember({ id: x.admin.id }, x.s.id, u.id, 'student', { rosterName: 'Jamie Okafor' });
  await S.addToClass({ id: x.admin.id }, x.A.id, u.id, 'student');
  return await getUser(u.id);
}

// ---------------------------------------------------------------- the title fix
// The owner's decision after audit 7b ("filter titles fully"; docs/decisions.md "Audit 7b: chat fixes (29 Nov)"): a title
// goes to the AI filtered like a message, a username part ("smoke" of smoke_teacher) included. The teacher sees it as
// written, and it is still found by the words the AI has.
test('the title rule: a student\'s username part ("smoke_teacher") is taken out of a title the AI reads; the thing is still found by the AI\'s words', async () => {
  const x = await H.world();
  const kid = await smokeStudent(x);
  await activity(x, 'Smoke test addition');
  const calls = H.standIn((p, i) => (i === 0 ? H.toolUse('findLesson', { name: '[student 1] test addition' }) : 'Found it.'));
  await H.say(x, 'Find the smoke test addition game', { type: 'build' });
  const r = H.resultOf(calls);
  assert.equal(r.yourActivities[0].title, '[student] test addition', 'found, and filtered for the AI');
  const sent = H.sentToAi(calls);
  assert.ok(!sent.includes('Smoke test addition'), 'the title as written never reaches the AI');
  assert.ok(!sent.includes(kid.username), 'the student\'s username never reaches the AI');
  assert.ok(!/Jamie|Okafor/.test(sent), 'nor their name');
  // A whole name in a title still comes out.
  await activity(x, 'Jamie Okafor sums');
  const c2 = H.standIn((p, i) => (i === 0 ? H.toolUse('findLesson', { name: 'sums' }) : 'Found it.'));
  await H.say(x, 'Find my sums activity', { type: 'build' });
  assert.ok(!/Jamie|Okafor/.test(H.sentToAi(c2)));
  assert.equal(await CO.titleText(x.teacher, 'Smoke test addition'), '[student] test addition', 'a title is filtered like a message');
  assert.equal(await CO.cleanText(x.teacher, 'Smoke test addition'), '[student] test addition');
});

// ---------------------------------------------------------------- Arithmetic Lab
test('Arithmetic Lab from the Lessons page: found, a card first, then the same activity with 8 problems (the game\'s own generator), Undo', async () => {
  const x = await H.world();
  await smokeStudent(x);
  const id = await activity(x, 'Smoke test addition');
  // The editor's own list keeps the activity in the teacher's game save, in step with the saved set.
  const local = { id: 'a1', savedAt: 1, title: 'Smoke test addition', kind: 'add', problems: [[23, 45]], settings: { level: 'guided', custom: LOGIC.parseFlags(null), perStudent: false, method: 'standard' }, plan: { count: 1, tops: [100, 999], bottoms: [100, 999] }, setId: id, shared: JSON.stringify((await setOf(id)).items[0]) };
  await games.putSave((await AL()).id, x.teacher.id, { 'box-by-box-activities-v1': JSON.stringify([local]) });
  const before = await setsCount(x.teacher);
  const { calls, r, card, bot } = await H.ask(x, 'editActivity', { activity: '[student 1] test addition', problems: 8 }, { type: 'build' }, 'Let\'s change the smoke test addition game to include 8 questions.');
  assert.equal(r.waitingForTeacher, true, JSON.stringify(r));
  assert.match(r.what, /Arithmetic Lab activity "\[student\] test addition": problems 1 to 8/, 'found by the AI\'s words; filtered for it');
  assert.equal(card.action, 'editActivity');
  assert.equal(card.title, 'Change “Smoke test addition” (Arithmetic Lab)?');
  assert.deepEqual(card.lines, ['Problems: 1 → 8', 'Keeps the problems it has and adds 7 new ones of the same kind.']);
  assert.equal((await setOf(id)).items[0].p.length, 1, 'nothing changes before Do it');
  assert.ok(!H.sentToAi(calls).includes('Smoke test addition'), 'the title as written never reaches the AI');
  const done = await H.doIt(x, bot);
  const now = (await setOf(id)).items[0];
  assert.equal(now.p.length, 8);
  assert.deepEqual(now.p[0], [23, 45], 'the problem it had is kept, first');
  for (const [a, b] of now.p) assert.equal(LOGIC.checkProblem('add', a, b), null, `${a} + ${b} is a problem the game works`);
  assert.equal(new Set(now.p.map(p => p.join('+'))).size, 8, 'no problem twice');
  assert.ok(GSETS.cleanBoxItems([now]), 'the server\'s own cleaner takes it');
  assert.equal(await setsCount(x.teacher), before, 'the same activity, never a second one');
  assert.deepEqual(done.change.lines.slice(0, 2), ['Changed “Smoke test addition”.', 'Problems: 1 → 8']);
  assert.deepEqual(done.change.links.map(l => l.href), [`/play/arithmetic-lab?chapter=${id}`, `/teach/assign?id=${(await AL()).id}&opts=${encodeURIComponent(SA.setOptions(id))}`]);
  // The editor opens it as it is now (its own list came along), never the old problem to save back over it.
  const kept = JSON.parse((await games.getSave((await AL()).id, x.teacher.id))['box-by-box-activities-v1'])[0];
  assert.equal(kept.problems.length, 8); assert.equal(kept.shared, JSON.stringify(now));
  assert.deepEqual(LOGIC.toItem({ ...kept, settings: { ...kept.settings, custom: LOGIC.parseFlags(null) } }), now);
  // Undo: the one problem again, in the set and in the editor's list.
  await H.undo(x, done.id);
  assert.deepEqual((await setOf(id)).items[0], ADD1);
  assert.equal(JSON.parse((await games.getSave((await AL()).id, x.teacher.id))['box-by-box-activities-v1'])[0].problems.length, 1);
});

test('Arithmetic Lab: the mode, a new set for each student and the name, from a class page; assigned classes are told', async () => {
  const x = await H.world();
  const id = await activity(x, 'Division warm-up', { k: 'divide', p: [[96, 4], [85, 5]], l: 'watch' });
  const a = await GF.assignGame(x.teacher, x.A.id, (await AL()).id, { options: SA.setOptions(id), title: 'Division warm-up' });
  assert.ok(a.ok, JSON.stringify(a));
  const { card, bot, r } = await H.ask(x, 'editActivity', { activity: 'division warm up', level: 'onMyOwn', perStudent: true, newTitle: 'Division check' }, { type: 'class', classId: x.A.id });
  assert.ok(card, JSON.stringify(r));
  assert.deepEqual(card.lines, ['Mode: Watch → On my own', 'A new set of problems for each student', 'Name: “Division warm-up” → “Division check”', 'It is assigned to 1 class: students get the change the next time they open it.']);
  await H.doIt(x, bot);
  const s = await setOf(id);
  assert.equal(s.title, 'Division check');
  assert.equal(s.items[0].l, 'onMyOwn'); assert.equal(s.items[0].d, 1); assert.deepEqual(s.items[0].p, [[96, 4], [85, 5]]);
  assert.equal(s.items[0].g.count, 2, 'a fresh set of the same size for each student (the editor\'s plan)');
});

test('Arithmetic Lab: several fit, so a pick card; the tap shows that one\'s card', async () => {
  const x = await H.world();
  const a = await activity(x, 'Addition warm-up'), b = await activity(x, 'Addition review');
  const { r, bot, calls } = await H.ask(x, 'editActivity', { activity: 'addition', problems: 5 }, { type: 'teach' });
  assert.equal(r.askedWhich, true, JSON.stringify(r));
  const k = bot.note.ask;
  assert.equal(k.question, 'Which one do you mean?');
  assert.deepEqual(k.options.map(o => o.label).sort(), ['Addition review', 'Addition warm-up']);
  assert.ok(k.options.every(o => o.kindText === 'Arithmetic Lab'));
  assert.equal(bot.note.action, undefined, 'no change card before the pick');
  const i = k.options.findIndex(o => o.label === 'Addition review');
  const res = await H.act(x, bot.id, 'askPick', String(i));
  assert.equal(res.status, 200, await res.clone().text());
  const next = await H.lastBot(x);
  assert.equal(next.note.action.action, 'editActivity');
  assert.equal(next.note.action.title, 'Change “Addition review” (Arithmetic Lab)?');
  assert.equal(calls.length, 2, 'the pick needs no second answer from the AI');
  await H.doIt(x, next);
  assert.equal((await setOf(b)).items[0].p.length, 5);
  assert.equal((await setOf(a)).items[0].p.length, 1, 'the other one is untouched');
});

test('Arithmetic Lab, Time Master and a crossword: an invalid change is refused truthfully, with the closest option', async () => {
  const x = await H.world();
  await activity(x, 'Smoke test addition');
  await H.refused(x, 'editActivity', { activity: 'smoke test addition', problems: 500 }, /cannot have 500 problems/);
  await H.refused(x, 'editActivity', { activity: 'smoke test addition', level: 'custom' }, /modes are Watch, Count up, Guided and On my own/);
  await H.refused(x, 'editActivity', { activity: 'smoke test addition', problems: 1 }, /already like that/);
  // Time Master: the same number in each part (4, 5, 6, 8, 10 or 12), so 7 problems in 3 parts cannot be.
  const tm = await activity(x, 'Clock practice', { b: 'k2', p: ['k1', 'k2', 'gm'], n: 0, s: 5 }, x.teacher, await TM());
  const r = await H.refused(x, 'editActivity', { activity: 'clock practice', problems: 7 }, /3 parts, so it can have 12, 15, 18, 24, 30, 36 problems/);
  assert.ok(r.error);
  const ok = await H.ask(x, 'editActivity', { activity: 'clock practice', problems: 12 });
  await H.doIt(x, ok.bot);
  assert.equal((await setOf(tm, await TM())).items[0].n, 4, 'Time Master\'s editor: 4 problems in each of the 3 parts');
  assert.equal(GSETS.timeTotal((await setOf(tm, await TM())).items[0]), 12);
  // A crossword's questions are the teacher's own words: not made up by the chat; its editor is offered.
  const cw = await games.getGameBySlug('crossword');
  await GSETS.save(cw.id, x.teacher.id, [{ t: 'Habitats', w: [['desert', 'Dry and sandy'], ['forest', 'Many trees'], ['ocean', 'Salt water']], r: 1, b: true, h: true }], null, 'crossword');
  const before = JSON.stringify(await GSETS.listMine(cw.id, x.teacher.id, 'crossword'));
  await H.refused(x, 'editActivity', { activity: 'habitats', problems: 10 }, /teacher's own words and questions, so the chat cannot add or take away questions.*\[Open it\]\(\/play\/crossword\?chapter=s-/);
  assert.equal(JSON.stringify(await GSETS.listMine(cw.id, x.teacher.id, 'crossword')), before, 'nothing changed');
  // ...but it can be renamed (game-sets.js rename: the puzzle's title too).
  const rn = await H.ask(x, 'editActivity', { activity: 'habitats', newTitle: 'Habitats quiz' });
  await H.doIt(x, rn.bot);
  assert.equal((await GSETS.listMine(cw.id, x.teacher.id, 'crossword'))[0].items[0].t, 'Habitats quiz');
});

test('Arithmetic Lab: another teacher\'s activity can\'t be edited (it is not found among this teacher\'s)', async () => {
  const x = await H.world();
  const theirs = await activity(x, 'Other sums', ADD1, x.other);
  await activity(x, 'My sums');
  await H.refused(x, 'editActivity', { activity: 'other sums', problems: 8 }, /None of the teacher's saved activities has that name/);
  await H.refused(x, 'editActivity', { activity: theirs, problems: 8 }, /None of the teacher's saved activities/);
  assert.deepEqual((await setOf(theirs)).items[0], ADD1);
  // Even a card made for this teacher's own does nothing to another's set when tapped (run reads the owner's own only).
  assert.equal(await GSETS.oneMine((await AL()).id, x.teacher.id, theirs, 'arithmetic-lab'), null);
});

test('Arithmetic Lab: no student name reaches the AI (titles keep only what is not a whole name)', async () => {
  const x = await H.world();
  await smokeStudent(x);
  await activity(x, 'Maya Brook extra practice');
  await activity(x, 'Smoke test addition');
  const { calls, card, bot } = await H.ask(x, 'editActivity', { activity: '[student 1] extra practice', problems: 4 }, { type: 'build' }, 'Give Maya Brook extra practice 4 problems');
  assert.equal(card.title, 'Change “Maya Brook extra practice” (Arithmetic Lab)?', 'the teacher\'s own page shows the title');
  const sent = H.sentToAi(calls);
  assert.ok(!/Maya|Brook|Jamie|Okafor|smoke_teacher/.test(sent), sent.slice(0, 400));
  assert.match(sent, /\[student\] extra practice/);
  await H.doIt(x, bot);
  // The next answer reads the conversation so far: still no name in it.
  const next = H.standIn(() => 'Done.');
  await H.say(x, 'Thanks', { type: 'build' });
  assert.ok(!/Maya|Brook|Jamie|Okafor|smoke_teacher/.test(H.sentToAi(next)));
});

// ---------------------------------------------------------------- lesson plans
test('lesson plans from another page: the title, grade and a step\'s minutes, the same lesson plan changed; Undo', async () => {
  const x = await H.world();
  const l = (await L.createLesson(x.teacher, x.s.id, { title: 'Regrouping with Addition', grade: '3' })).lesson;
  await L.addStep(x.teacher, l.id, { kind: 'text', title: 'Warm up', body: 'Count by tens', minutes: 5 });
  const lessonsBefore = (await qa.get('SELECT COUNT(*) n FROM lessons WHERE owner_id=?', x.teacher.id)).n;
  const { r, card, bot } = await H.ask(x, 'editLessonPlan', { lesson: 'the regrouping lesson plan', grade: '4', step: 1, minutes: 10 }, { type: 'class', classId: x.A.id });
  assert.equal(r.waitingForTeacher, true, JSON.stringify(r));
  assert.equal(card.title, 'Change the lesson plan “Regrouping with Addition”?');
  assert.deepEqual(card.lines, ['Grade: 3 → 4', 'Step 1: 5 → 10 minutes']);
  assert.equal((await L.getLesson(l.id)).grade, '3', 'nothing before Do it');
  const done = await H.doIt(x, bot);
  assert.equal((await L.getLesson(l.id)).grade, '4');
  assert.equal((await L.steps(l.id))[0].minutes, 10);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM lessons WHERE owner_id=?', x.teacher.id)).n, lessonsBefore, 'never a second lesson plan');
  assert.deepEqual(done.change.links.map(k => k.href), [`/teach/lessons/${l.id}`, `/teach/lessons/${l.id}#assign`]);
  await H.undo(x, done.id);
  assert.equal((await L.getLesson(l.id)).grade, '3'); assert.equal((await L.steps(l.id))[0].minutes, 5);
});

test('lesson plans: several fit (a pick card); an invalid change refused; another teacher\'s not found, a school admin\'s role may edit it', async () => {
  const x = await H.world();
  await L.createLesson(x.teacher, x.s.id, { title: 'Fractions day 1' });
  const two = (await L.createLesson(x.teacher, x.s.id, { title: 'Fractions day 2' })).lesson;
  const { bot } = await H.ask(x, 'editLessonPlan', { lesson: 'fractions', newTitle: 'Fractions again' });
  assert.deepEqual(bot.note.ask.options.map(o => o.label).sort(), ['Fractions day 1', 'Fractions day 2']);
  const i = bot.note.ask.options.findIndex(o => o.label === 'Fractions day 2');
  assert.equal((await H.act(x, bot.id, 'askPick', String(i))).status, 200);
  const next = await H.lastBot(x);
  assert.deepEqual(next.note.action.lines, ['Name: “Fractions day 2” → “Fractions again”']);
  await H.doIt(x, next);
  assert.equal((await L.getLesson(two.id)).title, 'Fractions again');
  await H.refused(x, 'editLessonPlan', { lesson: 'fractions again', grade: '13' }, /A grade is K or 1 to 12/);
  await H.refused(x, 'editLessonPlan', { lesson: 'fractions again', step: 3, minutes: 5 }, /has 0 steps/);
  await H.refused(x, 'editLessonPlan', { lesson: 'fractions again', step: 1 }, /Say what to change/);
  const theirs = (await L.createLesson(x.other, x.s.id, { title: 'Bears reading day' })).lesson;
  await H.refused(x, 'editLessonPlan', { lesson: 'bears reading day', grade: '2' }, /None of the lesson plans the teacher may change has that name/);
  assert.equal((await L.getLesson(theirs.id)).grade, '');
  // The school's admin may edit every lesson plan of the school (lessons.js canEditLesson): it is found for them.
  const admin = await getUser(x.admin.id);
  const p = await AC.planAction(admin, { user: admin, page: { type: 'school' }, lang: 'en', names: await studentNames(admin), meta: {}, who: {}, history: [], links: new Set() }, 'editLessonPlan', { lesson: 'bears reading day', grade: '2' });
  assert.ok(p.plan, JSON.stringify(p));
  assert.equal(p.plan.data.lessonId, theirs.id);
});

test('lesson plans: no student name reaches the AI', async () => {
  const x = await H.world();
  await L.createLesson(x.teacher, x.s.id, { title: 'Leo Stone catch-up' });
  const { calls, card } = await H.ask(x, 'editLessonPlan', { lesson: '[student 1] catch-up', grade: '3' }, { type: 'teach' }, 'Make the Leo Stone catch-up lesson plan grade 3');
  assert.equal(card.title, 'Change the lesson plan “Leo Stone catch-up”?');
  assert.ok(!/Leo|Stone|Maya|Brook/.test(H.sentToAi(calls)));
});

// ---------------------------------------------------------------- games built in the Builder
const GAME = '<title>Farm Sums</title><style>b{}</style><canvas></canvas><script>let s = 1; BRB.sfx.play("win"); BRB.gameOver({ won: true, score: 3 })</script>';
const PASS = async () => ({ end: true, kind: 'free', ms: 1200, score: 3, endHow: 'played' });
let sentBuilder = [];
agent.registerProvider('cegate', {
  async run(ctx) {
    sentBuilder.push({ text: ctx.text, game: ctx.game && ctx.game.id });
    ctx.steps.start('write');
    await ctx.tools.exec('write_game', { html: GAME, notes: 'Eight questions now' });
    ctx.emit('text', { text: 'Done.' });
    return { model: 'cegate', tokensIn: 0, tokensOut: 0 };
  },
});
CB.hooks.provider = 'cegate';
PT.hooks.run = PASS;
test.after(async () => { CB.hooks.provider = null; PT.hooks.run = null; await J.idle(); });
/** A game the teacher built in Studio (not in this chat), with its first version. */
async function studioGame(u, title) {
  const g = await games.createGame(u.id, { title });
  await games.addVersion(g.id, GAME, { notes: 'First version', createdBy: u.id, safetyStatus: 'pass' });
  return await games.getGame(g.id);
}
const tapBuild = (x, turnId, a, value = '') => H.post('/api/companion/build/act', { turnId, act: a, value }, x.tc);
const settle = async gameId => { await J.idle(); await runner.idle(gameId); await J.idle(); };

test('a Builder game from the Classroom home: found by its title, a card with the teacher\'s words first, then one new version', async () => {
  const x = await H.world(); sentBuilder = [];
  const g = await studioGame(x.teacher, 'Farm Sums');
  const words = 'Change my farm sums game to have 8 questions';
  const calls = H.standIn((p, i) => (i === 0 ? H.toolUse('changeGame', { game: 'farm sums' }) : 'Check the card.'));
  await H.say(x, words, { type: 'teach' });
  const bot = await H.lastBot(x);
  const card = bot.note.build;
  assert.equal(card.state, 'change');
  assert.equal(card.title, 'Farm Sums'); assert.equal(card.words, words); assert.equal(card.version, 1);
  assert.equal(bot.text, 'This is your activity “Farm Sums”. Check your words on the card, then tap Send to the Builder. Nothing changes until you do.');
  assert.equal(results(calls)[0].confirm, true);
  assert.equal(sentBuilder.length, 0, 'nothing sent before the tap');
  assert.equal((await qa.get('SELECT COUNT(*) n FROM oomba_jobs WHERE owner_id=?', x.teacher.id)).n, 0);
  const res = await tapBuild(x, bot.id, 'buildSend');
  assert.equal(res.status, 200, await res.clone().text());
  const after = await H.lastBot(x);
  assert.equal(after.note.jobs[0].kind, 'game'); assert.equal(after.note.jobs[0].mode, 'change'); assert.equal(after.note.jobs[0].gameId, g.id);
  await settle(g.id);
  assert.equal(sentBuilder.at(-1).text, words, 'the teacher\'s words, verbatim, to that game\'s Builder');
  const chat = await H.chatOf(x);
  const job = chat.turns.flatMap(t => (t.note && t.note.jobs) || []).find(j => j.kind === 'game');
  assert.equal(job.state, 'done'); assert.equal(job.game.number, 2);
  assert.deepEqual(job.game.changed, ['Eight questions now'], 'what changed');
  assert.deepEqual((await games.listVersions(g.id)).map(v => v.number).sort(), [1, 2], 'version 1 stays in Versions; the same game');
  assert.equal((await qa.get("SELECT COUNT(*) n FROM games WHERE owner_id=? AND status<>'deleted'", x.teacher.id)).n, 1, 'never a second game');
  const sent = chat.turns.find(t => t.id === bot.id);
  assert.equal(sent.note.build.state, 'changeSent');
});

test('a Builder game: several fit (a pick card, then the confirm card); Not now sends nothing; another teacher\'s game is not found; no names to any AI', async () => {
  const x = await H.world(); sentBuilder = [];
  await studioGame(x.teacher, 'Fraction Pizza'); const b = await studioGame(x.teacher, 'Fraction Race');
  const calls = H.standIn((p, i) => (i % 2 === 0 ? H.toolUse('changeGame', { game: 'fraction' }) : 'Pick one.'));
  await H.say(x, 'Make the fraction game harder for Maya Brook', { type: 'library' });
  const bot = await H.lastBot(x);
  assert.equal(bot.note.build.state, 'gamePick');
  assert.deepEqual(bot.note.build.games.map(g => g.title).sort(), ['Fraction Pizza', 'Fraction Race']);
  assert.ok(!/Maya|Brook/.test(H.sentToAi(calls)), 'no name to the chat\'s AI');
  assert.equal((await tapBuild(x, bot.id, 'buildGame', b.id)).status, 200);
  const conf = await H.lastBot(x);
  assert.equal(conf.note.build.state, 'change'); assert.equal(conf.note.build.gameId, b.id);
  assert.ok(!/Maya|Brook/.test(conf.note.build.words), 'the words go on as the chat scrubbed them');
  assert.equal((await tapBuild(x, conf.id, 'buildSkip')).status, 200);
  assert.equal((await H.chatOf(x)).turns.find(t => t.id === conf.id).note.build.state, 'changeNo');
  assert.equal(sentBuilder.length, 0, 'Not now sends nothing');
  assert.equal((await tapBuild(x, conf.id, 'buildSend')).status, 404, 'a card answered once is done');
  // Another teacher's game: not found, nothing sent.
  const theirs = await studioGame(x.other, 'Bear Count');
  const c2 = H.standIn((p, i) => (i === 0 ? H.toolUse('changeGame', { game: 'bear count' }) : 'Not found.'));
  await H.say(x, 'Change the bear count game', { type: 'teach' });
  const r = results(c2)[0];
  assert.match(r.error, /None of the teacher's own activities built in the Builder has that name/);
  assert.ok(!r.error.includes('Bear Count'));
  assert.equal((await games.listVersions(theirs.id)).length, 1);
});
