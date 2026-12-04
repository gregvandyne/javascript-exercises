// The auditor's two display issues after #765 (docs/decisions.md "Chat steps and set labels (30 Nov)"), on the real
// chat path with the AI a stand-in (harness: tests/unit/_companion-actions-harness.js):
//   1. a failed first try that the same answer then does right leaves no "Couldn't assign that" step (addStep); the
//      root case: a tap on an old AI-made picker of sets ("Recheck KR clocks (3-5)") went to the AI, whose assign with
//      that label failed before it found the set. The label now finds the set the first time (pickSet), and a genuine
//      failure step is kept (the page shows it with a warning, never a tick: companion-browser.test.js);
//   2. a picker of the teacher's sets is the app's own card: each set's title as written, with the grades it is made
//      for and "already assigned" in the app's words (12 locales), never the AI's "Recheck clocks set again (3-5)".
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const H = await import('./_companion-actions-harness.js');
const { qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const SA = await import('../../server/services/set-assign.js');
const GF = await import('../../server/services/game-folders.js');
const games = await import('../../server/services/games.js');
const GSETS = await import('../../server/services/game-sets.js');
const C = await import('../../server/services/oomba-chat.js');
const { tFor } = await import('../../server/i18n/index.js');
await H.boot();

const tm = async () => await games.getGameBySlug('time-master');
const TM_35 = { b: '35', p: ['l2', 'l4'], n: 4, s: 12 };
const TM_K2 = { b: 'k2', p: ['k1', 'k2'], n: 4, s: 12 };
const LANGS = ['en', 'en-GB', 'ar', 'de', 'es', 'fr', 'he', 'it', 'ja', 'nl', 'pt', 'ru', 'zh-Hant'];
const rowOf = async x => await qa.get("SELECT id, turns FROM oomba_chats WHERE owner_id=? AND surface='companion' AND ctx_key='main'", x.teacher.id);
const putTurns = async (x, turns) => await qa.run('UPDATE oomba_chats SET turns=? WHERE id=?', JSON.stringify(turns), (await rowOf(x)).id);

/** Room 4R (grade 4) with two 3-5 sets, "Recheck clocks set" assigned to it, "Recheck KR clocks" not; a K-2 set too. */
async function room4R() {
  const x = await H.world();
  const R4 = (await S.createClass({ id: x.teacher.id }, x.s.id, { name: 'Room 4R', grade: '4' })).class;
  const g = await tm();
  const mine = await GSETS.save(g.id, x.teacher.id, [TM_35], null, 'time-master', { title: 'Recheck clocks set' });
  const kr = await GSETS.save(g.id, x.teacher.id, [{ ...TM_35, s: 50 }], null, 'time-master', { title: 'Recheck KR clocks' });
  const k2 = await GSETS.save(g.id, x.teacher.id, [TM_K2], null, 'time-master', { title: 'Little clocks' });
  assert.ok((await GF.assignGame(x.teacher, R4.id, g.id, { options: SA.setOptions(mine.id), title: 'Recheck clocks set' })).ok);
  return { x, R4, mine, kr, k2, page: { type: 'class', classId: R4.id } };
}
/** A tap on an AI-made choice card: the option goes back as the teacher's message, answering that card. */
async function tapAndSend(x, card, i, page) {
  const pr = await (await H.act(x, card.id, 'askPick', String(i))).json();
  assert.equal(typeof pr.text, 'string', JSON.stringify(pr));
  const r = await H.post('/api/companion/chat', { text: pr.text, page, answers: pr.answers }, x.tc);
  assert.equal(r.status, 200, await r.clone().text());
  await C.allSettled();
  return H.lastBot(x);
}
/** The auditor's old picker, as an answer before this fix stored it: the AI's own options. */
async function oldPicker(x, page) {
  H.standIn(() => 'Which one?');
  await H.say(x, 'Assign a telling time set', page);
  const row = await rowOf(x), turns = JSON.parse(row.turns), bot = turns.at(-1);
  bot.note = { ...(bot.note || {}), ask: { id: 'oldask0001', question: 'Which set?', options: [{ label: 'Recheck clocks set again (3-5)' }, { label: 'Recheck KR clocks (3-5)' }], request: 'Assign a telling time set', page, lang: 'en', state: 'open' } };
  await putTurns(x, turns);
  H.standIn(() => 'Sure.');
  await H.say(x, 'Thanks', page);
  return bot;
}

// ---------------------------------------------------------------- 1. steps
test('1. addStep: a tool\'s failed try is taken back when the same tool then works; any other failure stays', () => {
  const run = list => { const steps = [], of = new WeakMap(); for (const [tool, k] of list) CO.addStep(steps, { k }, tool, of); return steps.map(s => s.k); };
  assert.deepEqual(run([['assign', 'assignNo'], ['assign', 'assign']]), ['assign']);
  assert.deepEqual(run([['assign', 'assignNo'], ['assign', 'assignNo'], ['assign', 'which']]), ['which'], 'asked which class after: no failure left');
  assert.deepEqual(run([['assign', 'assign'], ['assign', 'assignNo']]), ['assign', 'assignNo'], 'a failure after it worked (a second assign) is real');
  assert.deepEqual(run([['searchGames', 'games'], ['assign', 'assignNo']]), ['games', 'assignNo']);
  assert.deepEqual(run([['doAction', 'actionNo'], ['assign', 'assign']]), ['actionNo', 'assign'], 'another tool\'s failure stays');
  assert.equal(CO.failedStep({ k: 'assignNo' }), true);
  assert.equal(CO.failedStep({ k: 'pointEmpty' }), false);
  assert.equal(CO.failedStep({ k: 'assign' }), false);
});

test('1. an old AI-made picker: the tap on "Recheck KR clocks (3-5)" gives a working Assign card, with no "Couldn\'t assign that" step', async () => {
  const { x, R4, kr, page } = await room4R();
  const card = await oldPicker(x, page);
  // the AI copies the card's label, note and all, as the set (what it did on staging)
  const calls = H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master', set: 'Recheck KR clocks (3-5)' }) : 'It is ready: tap Assign on the card.'));
  const bot = await tapAndSend(x, card, 1, page);
  assert.equal(calls.length, 2, 'one assign call, right the first time');
  assert.equal(bot.note.assign.title, 'Recheck KR clocks');
  assert.equal(bot.note.assign.classId, R4.id);
  assert.equal(bot.note.assign.opts, SA.setOptions(kr.id));
  assert.deepEqual(bot.note.steps.map(s => s.k), ['assign']);
});

test('1. a first try that failed, then the right one in the same answer: only the step that worked', async () => {
  const { x, page } = await room4R();
  H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master', set: 'Quarter past' }) : i === 1 ? H.toolUse('assign', { kind: 'game', id: 'time-master', set: 'Recheck KR clocks' }) : 'Ready: tap Assign.'));
  await H.say(x, 'Assign Recheck KR clocks', page);
  const bot = await H.lastBot(x);
  assert.equal(bot.note.assign.title, 'Recheck KR clocks');
  assert.deepEqual(bot.note.steps.map(s => s.k), ['assign']);
});

test('1. a genuine failure keeps its step', async () => {
  const { x, page } = await room4R();
  H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master', set: 'Quarter past' }) : 'None of your sets is called that.'));
  await H.say(x, 'Assign Quarter past', page);
  const bot = await H.lastBot(x);
  assert.equal(bot.note.assign, undefined);
  assert.deepEqual(bot.note.steps.map(s => s.k), ['assignNo']);
});

// ---------------------------------------------------------------- 2. the set picker's words
test('2. the AI offers the teacher\'s sets on a choice card: the app\'s own set card, with grades and "already assigned" in its own words', async () => {
  const { x, R4, mine, kr, page } = await room4R();
  const calls = H.standIn((p, i) => (i === 0 ? H.toolUse('askChoice', { question: 'Which set?', options: ['Recheck clocks set again (3-5)', 'Recheck KR clocks (3-5)'] }) : 'Which one?'));
  await H.say(x, 'What\'s a good telling-time set for this class?', page);
  const card = await H.lastBot(x), k = card.note.ask;
  assert.equal(k.kind, 'set');
  assert.equal(k.intent.tool, 'assign');
  assert.deepEqual(k.options, [{ label: 'Recheck clocks set', set: mine.id, grades: '3-5', here: true }, { label: 'Recheck KR clocks', set: kr.id, grades: '3-5' }]);
  assert.ok(!k.options.some(o => /again/i.test(o.label)), 'never the AI\'s "again"');
  assert.deepEqual(card.note.steps.map(s => s.k), ['assignPick']);
  assert.match(H.resultOf(calls).note, /which ones this class already has/);
  // the AI later reads what the card showed, in the app's words
  const later = H.standIn(() => 'Okay.');
  await H.say(x, 'Which of those does the class have?', page);
  assert.match(H.sentToAi(later), /Recheck clocks set\\?" \(grades 3-5, already assigned to the class\)/);
  // a tap on the one not assigned: its Assign card at once, without the AI
  const none = H.standIn(() => 'x');
  assert.equal((await H.act(x, card.id, 'askPick', '1')).status, 200);
  assert.equal(none.length, 0, 'no AI');
  const bot = await H.lastBot(x);
  assert.equal(bot.note.assign.title, 'Recheck KR clocks');
  assert.equal(bot.note.assign.classId, R4.id);
});

test('2. a tap on the set already assigned: said plainly, nothing assigned twice, never "out of date"', async () => {
  const { x, page } = await room4R();
  H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master' }) : 'Which one?'));
  await H.say(x, 'Assign a Time Master set', page);
  const card = await H.lastBot(x);
  const at = card.note.ask.options.findIndex(o => o.label === 'Recheck clocks set');
  assert.equal(card.note.ask.options[at].here, true, 'the assign tool\'s own card says it too');
  assert.equal((await H.act(x, card.id, 'askPick', String(at))).status, 200);
  const bot = await H.lastBot(x);
  assert.equal(bot.note && bot.note.assign, undefined);
  assert.equal(bot.text, '“Recheck clocks set” is already assigned to this class, so nothing was assigned twice.');
});

test('2. a choice card that is not the teacher\'s sets stays the AI\'s own', async () => {
  const { x, page } = await room4R();
  H.standIn((p, i) => (i === 0 ? H.toolUse('askChoice', { question: 'Which part?', options: ['Reading clocks', 'Elapsed time'] }) : 'Which part?'));
  await H.say(x, 'Help me plan telling time', page);
  const k = (await H.lastBot(x)).note.ask;
  assert.equal(k.kind, undefined);
  assert.deepEqual(k.options.map(o => o.label), ['Reading clocks', 'Elapsed time']);
});

test('2. the card\'s words in all 12 locales: grades and "already assigned", no em dashes, never "again"', () => {
  for (const lang of LANGS) {
    const t = tFor(lang);
    const both = t('js.companion.asg.setGradesHere', { g: '3-5' }), grades = t('js.companion.asg.setGrades', { g: '3-5' }), here = t('js.companion.asg.setHere');
    for (const s of [both, grades, here, t('js.companion.asg.already', { title: 'X' }), t('js.companion.step.assignPick')]) {
      assert.ok(s && !s.startsWith('js.'), `${lang}: ${s}`);
      assert.doesNotMatch(s, /—/, `${lang}: no em dash`);
    }
    assert.match(both, /3-5/); assert.match(grades, /3-5/);
    if (lang.startsWith('en')) { assert.equal(both, '(grades 3-5, already assigned)'); assert.doesNotMatch(both, /again/); }
  }
});
