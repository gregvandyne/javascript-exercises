// The owner's "chat audit 7b" (29 Nov; docs/decisions.md "Audit 7b: chat fixes (29 Nov)"), item by item, on the real
// chat path with the AI a stand-in (services/companion.js hooks.create; harness: tests/unit/_companion-actions-harness.js):
//   1a. every official Learn game is findable by the chat's game search (searchGames), with its grade band; Time Master
//       for telling time, clocks or time at K-2;
//   1b. makeBoard makes nothing until the teacher taps Make it (Undo is not consent);
//   1c. "the first one you suggested": the earlier answer's suggestions reach the AI in order, with their ids;
//   2.  a picker clicked after other turns is handled against its own request (an Assign card, nothing made); a list
//       that is out of date says so and gives a fresh one;
//   3.  "Keep your words": the teacher's message is stored and shown as typed, the AI gets only the filtered copy (no
//       roster name, surname included, across turns of history); a picker keeps a teacher's own title intact;
//   4.  the class code: the exact steps and who joins straight away;
//   6a. a navigation to the page the teacher is on is not a failed step.
// The owner's follow-up decisions: titles of the teacher's own things go to the AI filtered like a message (surnames
// too), shown as written, still found by the AI's words; a lesson plan waits for Make it like a board.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const H = await import('./_companion-actions-harness.js');
const { qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const M = await import('../../server/services/manipulatives.js');
const games = await import('../../server/services/games.js');
const GSETS = await import('../../server/services/game-sets.js');
const HELP = await import('../../server/services/companion-help.js');
const { SHELF_INFO } = await import('../../server/learn.js');
const { GAMES_META } = await import('../../server/services/companion-games.js');
const F = await import('../../server/services/figures.js');
const { config } = await import('../../server/config.js');
const C = await import('../../server/services/oomba-chat.js');
const L = await import('../../server/services/lessons.js');
await H.boot();

const gradeOf = n => (n === 0 ? 'K' : String(n));

// ---------------------------------------------------------------- 1a. every official Learn game is findable
test('1a. every official Learn game (learn.js SHELF_INFO) is in the chat\'s game list, findable by its title at its grades', async () => {
  const listed = new Set(GAMES_META.map(m => m.slug));
  const missing = Object.keys(SHELF_INFO).filter(s => !listed.has(s));
  assert.deepEqual(missing, [], 'every Learn game has its companion-games.js entry');
  for (const [slug, band] of Object.entries(SHELF_INFO)) {
    const g = await games.getGameBySlug(slug);
    if (!g || g.status !== 'published') continue;   // not seeded here
    const title = games.localizeGame(g).title;
    for (const grade of [band.from, band.to]) {
      // (a live version is found as the one card of its activity: docs/decisions.md "Chat: activity cards")
      const hit = (await CO.searchGames({ topic: title, grade: gradeOf(grade) })).find(x => x.id === slug || x.liveId === slug);
      assert.ok(hit, `${slug} ("${title}") at grade ${gradeOf(grade)}`);
    }
  }
});

test('1a. Time Master is found for telling time, clocks or time at K-2, with its grade band', async () => {
  for (const [topic, grade] of [['telling time', 'K'], ['clocks', '1'], ['time', '2'], ['telling time', null]]) {
    const hit = (await CO.searchGames({ topic, grade })).find(x => x.id === 'time-master');
    assert.ok(hit, `${topic} at ${grade}`);
    // the band asked (recheck f4e39a2: "Grade K-5" for a K-2 request); its own K-5 with no grade
    assert.equal(hit.grades, grade === null ? 'K-5' : 'K-2');
  }
});

// ---------------------------------------------------------------- helpers
const TM_SET = { b: '35', p: ['l2', 'l4'], n: 4, s: 12 };
const tm = async () => await games.getGameBySlug('time-master');
const boardsOf = async x => (await qa.get('SELECT COUNT(*) n FROM manip_boards WHERE owner_id=?', x.teacher.id)).n;
const made = async x => ({
  boards: await boardsOf(x),
  sheets: (await F.listWorksheets(x.teacher)).length,
  lessons: (await qa.get('SELECT COUNT(*) n FROM lessons WHERE owner_id=?', x.teacher.id)).n
});
const K2 = async x => (await S.createClass({ id: x.teacher.id }, x.s.id, { name: 'Room K2', grade: 'K' })).class;
const BOARD = { title: 'Add 15', steps: ['Add 15 to each number.'], items: [10, 20, 30].map(v => ({ value: v, box: 'answer', label: '+ 15' })) };

// ---------------------------------------------------------------- 1b. a board waits for the teacher's tap
// Boards in the chat now go through #750's plan card (companion-tools.js, COMPANION_TOOLS on by default), which also saves
// nothing before Make it; the audit 7b card is the path behind COMPANION_TOOLS=0, so neither path saves without a tap.
const toolsOff = async fn => { const was = config.companionTools; config.companionTools = false; try { await fn(); } finally { config.companionTools = was; } };
test('1b. the default board path (the plan card) saves nothing with the answer', async () => {
  const x = await H.world();
  const before = await boardsOf(x);
  H.standIn((p, i) => (i === 0 ? H.toolUse('makeBoard', { tool: 'base-ten-blocks', ...BOARD }) : 'Check the plan card.'));
  await H.say(x, 'Make a board with add 15 problems', { type: 'teach' });
  const bot = await H.lastBot(x);
  assert.equal(await boardsOf(x), before, 'no board saved before the tap');
  assert.equal(bot.note.made, undefined);
});
test('1b. makeBoard (COMPANION_TOOLS=0) makes and saves nothing: a Make it card; Make it saves the board (with Undo); Not now saves nothing', () => toolsOff(async () => {
  const x = await H.world();
  const before = await boardsOf(x);
  let calls = H.standIn((p, i) => (i === 0 ? H.toolUse('makeBoard', { tool: 'base-ten-blocks', ...BOARD }) : 'Tap Make it to save it.'));
  await H.say(x, 'Make a board with add 15 problems', { type: 'teach' });
  const r = H.resultOf(calls);
  assert.equal(r.made, false, JSON.stringify(r));
  assert.equal(r.waitingForTeacher, true);
  let bot = await H.lastBot(x);
  assert.equal(bot.note.made, undefined, 'nothing made with the answer');
  assert.equal(bot.note.makeAsk.state, 'open');
  assert.equal(bot.note.makeAsk.title, 'Add 15');
  assert.equal(bot.change, undefined, 'no change and no Undo: nothing happened');
  assert.equal(await boardsOf(x), before, 'no board saved before the tap');
  assert.ok(bot.note.steps.some(s => s.k === 'boardReady'));
  // Make it: saved now, read back, with Undo
  let res = await H.act(x, bot.id, 'makeDo'); assert.equal(res.status, 200, await res.clone().text());
  const done = await H.lastBot(x);
  assert.equal(done.note.made.kind, 'board');
  assert.ok(await M.ownBoard(x.teacher, done.note.made.id));
  assert.equal(await boardsOf(x), before + 1);
  assert.ok(done.change && done.change.canUndo);
  assert.equal((await H.chatOf(x)).turns.find(t => t.id === bot.id).note.makeAsk.state, 'made');
  assert.equal((await H.act(x, bot.id, 'makeDo')).status, 404, 'once');
  await H.undo(x, done.id);
  assert.equal(await M.ownBoard(x.teacher, done.note.made.id), null);
  // Not now: nothing
  calls = H.standIn((p, i) => (i === 0 ? H.toolUse('makeBoard', { tool: 'base-ten-blocks', ...BOARD }) : 'Tap Make it.'));
  await H.say(x, 'Make that board again', { type: 'teach' });
  bot = await H.lastBot(x);
  res = await H.act(x, bot.id, 'makeNo'); assert.equal(res.status, 200);
  assert.equal(await boardsOf(x), before);
  assert.equal((await H.lastBot(x)).note.makeAsk.state, 'declined');
}));

test('1b. two makeBoard calls in one answer (COMPANION_TOOLS=0): no background job, nothing saved, one card', () => toolsOff(async () => {
  const x = await H.world();
  const before = await boardsOf(x);
  H.standIn((p, i) => (i === 0 ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tb1', name: 'makeBoard', input: { tool: 'base-ten-blocks', ...BOARD } }, { type: 'tool_use', id: 'tb2', name: 'makeBoard', input: { tool: 'base-ten-blocks', ...BOARD, title: 'Second' } }] } : 'One card.'));
  await H.say(x, 'Make two boards', { type: 'teach' });
  const bot = await H.lastBot(x);
  assert.equal((bot.note.jobs || []).length, 0);
  assert.equal(bot.note.makeAsk.title, 'Add 15');
  assert.equal(await boardsOf(x), before);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM oomba_jobs WHERE owner_id=?', x.teacher.id)).n, 0);
}));

// ---------------------------------------------------------------- 1. the K-2 request, end to end
test('1. "What could I assign my K2 kids for telling time?": Time Master is found, nothing is made; "assign the first one you suggested" goes to Time Master', async () => {
  const x = await H.world();
  const E = await K2(x);
  const page = { type: 'class', classId: E.id };
  // a K-2 set for a kindergarten class (recheck f4e39a2: a set made for other grades is not put on a class's card)
  await GSETS.save((await tm()).id, x.teacher.id, [{ ...TM_SET, b: 'k2', p: ['k1', 'k2'] }], null, 'time-master', { title: 'TM set 1' });
  const was = await made(x);
  let calls = H.standIn((p, i) => (i === 0 ? H.toolUse('searchGames', { topic: 'telling time', grade: 'K' }) : 'Time Master fits. [[game:time-master]]'));
  await H.say(x, 'My Room K2 kids are 5 and 6 and most can\'t read yet. What could I assign them this week for telling time?', page);
  const found = H.resultOf(calls);
  assert.equal(found.games[0].id, 'time-master', JSON.stringify(found));
  assert.equal(found.games[0].grades, 'K-2');
  const bot = await H.lastBot(x);
  assert.equal(bot.note.cards[0].id, 'time-master');
  assert.deepEqual(await made(x), was, 'nothing made or saved');
  // the follow-up: the earlier answer's suggestions reach the AI in order, with their ids
  calls = H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master' }) : 'Which set?'));
  await H.say(x, 'assign the first one you suggested', page);
  assert.match(JSON.stringify(calls[0].messages), /Shown with this answer, in order: 1\. game \\"Time Master\\" \(id time-master, assign with assign kind game\)/);
  const r = H.resultOf(calls);
  assert.equal(r.waitingForTeacher, true, JSON.stringify(r));
  const asg = (await H.lastBot(x)).note.assign;
  assert.equal(asg.title, 'TM set 1', 'its only saved set, on an Assign card');
  assert.equal(asg.classId, E.id);
  assert.deepEqual(await made(x), was);
});

test('1c. a board offered but not made is in the history as not assignable; a made one says how to assign it', () => {
  assert.match(CO.shownNote({ cards: [], makeAsk: { kind: 'board', title: 'Clock on the hour', state: 'declined' } }), /offered but not made .*it cannot be assigned/);
  assert.match(CO.shownNote({ made: { kind: 'board', title: 'Clock', id: 'b1' } }), /assign with doAction assignBoard/);
  assert.match(CO.shownNote({ cards: [{ kind: 'game', id: 'brain-board', title: 'Brain Board', live: true }] }), /played live: hosted, not assigned/);
  assert.equal(CO.shownNote({}), '');
});

// ---------------------------------------------------------------- 2. a stale picker
async function tmPicker(x, page) {
  const g = await tm();
  await GSETS.save(g.id, x.teacher.id, [TM_SET], null, 'time-master', { title: 'TM set 1' });
  const s2 = await GSETS.save(g.id, x.teacher.id, [{ ...TM_SET, s: 77 }], null, 'time-master', { title: 'TM set 2' });
  H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master' }) : 'Which one?'));
  await H.say(x, 'How do I assign a Time Master set?', page);
  return { card: await H.lastBot(x), s2 };
}
test('2. an old picker clicked after other turns gives the Assign card for that set, and never creates anything', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  const { card } = await tmPicker(x, page);
  const k = card.note.ask;
  assert.equal(k.kind, 'set');
  assert.ok(k.intent && k.intent.tool === 'assign', 'the card carries what it is for');
  const at = k.options.findIndex(o => o.label === 'TM set 2');
  assert.ok(at >= 0, JSON.stringify(k.options));
  // other questions since
  H.standIn(() => 'Figures worksheets can\'t draw clocks.');
  await H.say(x, 'Can Figures draw clocks?', page);
  await H.say(x, 'What about a clock board?', page);
  const calls = H.standIn((p, i) => (i === 0 ? H.toolUse('makeBoard', { tool: 'base-ten-blocks', ...BOARD }) : 'Board!'));
  const was = await made(x);
  const res = await H.act(x, card.id, 'askPick', String(at));
  assert.equal(res.status, 200, await res.clone().text());
  const body = await res.json();
  assert.equal(body.text, undefined, 'never sent on as free text');
  assert.equal(calls.length, 0, 'the AI is not asked: the card knows what it is for');
  const bot = await H.lastBot(x);
  assert.equal(bot.note.assign.title, 'TM set 2', JSON.stringify(bot.note));
  assert.equal(bot.note.assign.classId, x.A.id);
  assert.equal(bot.note.makeAsk, undefined);
  assert.deepEqual(await made(x), was, 'nothing made');
  // and Assign assigns that set
  const r = await H.act(x, bot.id, 'assign'); assert.equal(r.status, 200, await r.clone().text());
  assert.equal((await H.lastBot(x)).change.kind, 'assign');
});

test('2. the same pick on the newest card gives the same Assign card', async () => {
  const x = await H.world();
  const { card } = await tmPicker(x, { type: 'class', classId: x.A.id });
  const at = card.note.ask.options.findIndex(o => o.label === 'TM set 2');
  assert.equal((await H.act(x, card.id, 'askPick', String(at))).status, 200);
  assert.equal((await H.lastBot(x)).note.assign.title, 'TM set 2');
});

test('2. a list that is out of date says so and gives a fresh one; nothing is guessed', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  const { card, s2 } = await tmPicker(x, page);
  H.standIn(() => 'Sure.');
  await H.say(x, 'Thanks', page);
  await GSETS.remove((await tm()).id, x.teacher.id, s2.id);
  const at = card.note.ask.options.findIndex(o => o.label === 'TM set 2');
  const res = await H.act(x, card.id, 'askPick', String(at));
  assert.equal(res.status, 200, await res.clone().text());
  const bot = await H.lastBot(x);
  assert.match(bot.text, /out of date/);
  assert.equal(bot.note.assign, undefined);
  assert.deepEqual(bot.note.ask.options.map(o => o.label), ['TM set 1'], 'a fresh list');
  assert.equal((await H.chatOf(x)).turns.find(t => t.id === card.id).note.ask.state, 'stale');
});

test('2. an askChoice card answered after other turns: the AI gets the card\'s own question and request with the choice', async () => {
  const x = await H.world();
  const page = { type: 'teach' };
  H.standIn((p, i) => (i === 0 ? H.toolUse('askChoice', { question: 'Which grade?', options: ['Grade 1', 'Grade 2'] }) : 'Which grade?'));
  await H.say(x, 'Find me a clocks game', page);
  const card = await H.lastBot(x);
  H.standIn(() => 'Hello.');
  await H.say(x, 'Also, what is a dashboard?', page);
  const res = await (await H.act(x, card.id, 'askPick', '1')).json();
  assert.equal(res.text, 'Grade 2');
  assert.equal(res.answers, card.id, 'the pick carries its card');
  const calls = H.standIn(() => 'Here are clock games for grade 2.');
  const r = await H.post('/api/companion/chat', { text: res.text, page, answers: res.answers }, x.tc);
  assert.equal(r.status, 200);
  await C.allSettled();
  assert.match(JSON.stringify(calls[0].messages.at(-1)), /earlier card that asked \\"Which grade\?\\", in answer to their message: \\"Find me a clocks game\\"/);
  assert.equal((await H.chatOf(x)).turns.filter(t => t.role === 'me').at(-1).text, 'Grade 2', 'stored as tapped');
});

test('2. a card from before cards kept their request, answered after other turns, says it is out of date', async () => {
  const x = await H.world();
  H.standIn((p, i) => (i === 0 ? H.toolUse('askChoice', { question: 'Which grade?', options: ['Grade 1', 'Grade 2'] }) : 'Which grade?'));
  await H.say(x, 'Find me a clocks game', { type: 'teach' });
  const card = await H.lastBot(x);
  H.standIn(() => 'Hello.');
  await H.say(x, 'Hi', { type: 'teach' });
  const row = await qa.get("SELECT id, turns FROM oomba_chats WHERE owner_id=? AND surface='companion' AND ctx_key='main'", x.teacher.id);
  const turns = JSON.parse(row.turns); delete turns.find(t => t.id === card.id).note.ask.request;
  await qa.run('UPDATE oomba_chats SET turns=? WHERE id=?', JSON.stringify(turns), row.id);
  const calls = H.standIn(() => 'x');
  const res = await (await H.act(x, card.id, 'askPick', '0')).json();
  assert.equal(res.text, undefined);
  assert.equal(calls.length, 0);
  assert.match((await H.lastBot(x)).text, /earlier in our chat/);
});

// ---------------------------------------------------------------- 3. Keep your words
test('3. the teacher\'s words are stored and shown as typed; the AI gets only the filtered copy, surname included, across turns of history', async () => {
  const x = await H.world();
  const ava = (await S.createSchoolAccount({ id: x.admin.id }, x.s.id, { rosterName: 'Ava Quillon', grade: '3' })).user;
  await S.addToClass({ id: x.admin.id }, x.A.id, ava.id, 'student');
  const page = { type: 'class', classId: x.A.id };
  const words = ['Did Ava finish it?', 'And did the Quillon twins start?', 'Maya Brook and Leo Stone, please check Ava Quillon\'s work'];
  const calls = H.standIn(() => 'Let me look.');
  for (const w of words) await H.say(x, w, page);
  // stored, shown and in the history exactly as typed
  assert.deepEqual(JSON.parse(await H.storedTurns(x)).filter(t => t.role === 'me').map(t => t.text), words);
  const shown = (await H.chatOf(x)).turns;
  assert.deepEqual(shown.filter(t => t.role === 'me').map(t => t.text), words, 'as the page shows them');
  assert.ok(shown.every(t => t.ai === undefined), 'the AI copy stays on the server');
  // what the AI got: never a roster name, never a surname, in the new message or the history
  assert.equal(calls.length, 3);
  const ai = H.sentToAi(calls);
  for (const name of ['Ava', 'Quillon', 'Maya', 'Brook', 'Leo', 'Stone', ava.username]) assert.doesNotMatch(ai, new RegExp(name), name);
  assert.match(JSON.stringify(calls.at(-1).messages), /Did \[student \d+\] finish it\?/, 'the history is the filtered copy');
  assert.match(JSON.stringify(calls.at(-1).messages), /And did the \[student \d*\]? ?twins start\?|And did the \[student\] twins start\?/);
  // the chat history's title: the teacher's own words
  await H.post('/api/companion/chat/new', {}, x.tc);
  const h = await (await H.get('/api/companion/chats', x.tc)).json();
  assert.equal(h.chats[0].title, words[0]);
});

test('3. only the teacher reads their stored words: another teacher\'s chat never has them', async () => {
  const x = await H.world();
  H.standIn(() => 'Okay.');
  await H.say(x, 'Did Maya Brook finish it?', { type: 'teach' });
  const o = await H.get('/api/companion/chat', await H.cookieFor(x.other.id));
  assert.doesNotMatch(await o.text(), /Maya Brook/);
  const h = await H.get('/api/companion/chats', await H.cookieFor(x.other.id));
  assert.doesNotMatch(await h.text(), /Maya Brook/);
});

test('3. a picker and its Assign card keep the teacher\'s own title intact, a word in it equal to a student\'s surname included', async () => {
  const x = await H.world();
  const g = (await S.createSchoolAccount({ id: x.admin.id }, x.s.id, { rosterName: 'Gina Quillon', grade: '3' })).user;
  await S.addToClass({ id: x.admin.id }, x.A.id, g.id, 'student');
  await GSETS.save((await tm()).id, x.teacher.id, [TM_SET], null, 'time-master', { title: 'Quillon TM set 2' });
  await GSETS.save((await tm()).id, x.teacher.id, [{ ...TM_SET, s: 5 }], null, 'time-master', { title: 'Warm up' });
  const page = { type: 'class', classId: x.A.id };
  H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master' }) : 'Which one?'));
  await H.say(x, 'Assign a Time Master set', page);
  const card = await H.lastBot(x);
  assert.deepEqual(card.note.ask.options.map(o => o.label).sort(), ['Quillon TM set 2', 'Warm up']);
  await H.act(x, card.id, 'askPick', String(card.note.ask.options.findIndex(o => o.label === 'Quillon TM set 2')));
  const asg = (await H.lastBot(x)).note.assign;
  assert.equal(asg.title, 'Quillon TM set 2', 'the Assign card too');
  assert.equal(asg.className, 'Room 12 Owls');
});

// ---------------------------------------------------------------- 4. the class code
test('4. the class code: where students type it, school accounts join straight away, only own accounts wait for approval', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  const calls = H.standIn((p, i) => (i === 0 ? H.toolUse('howTo', { task: 'class-code' }) : 'Here are the steps.'));
  await H.say(x, 'How do students join with the class code?', page);
  assert.match(JSON.stringify(calls[0].tools.find(t => t.name === 'howTo')), /class-code/);
  const steps = H.resultOf(calls).steps.join('\n');
  assert.match(steps, /on their \*\*Home\*\* they type the code under \*\*Join a class\*\*/);   // (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)")
  assert.match(steps, /school account from your school join the class straight away/);
  assert.match(steps, /own Oomba Academy account send a join request/);
  assert.match(await CO.explainFor(x.teacher), /join straight away, with nothing to approve; only students who use their own Oomba Academy account send a join request/);
  // a school with own accounts off: no join requests at all
  await S.updateSchool({ id: x.admin.id }, x.s.id, { settings: { allowOwnAccounts: false } });
  const off = (await HELP.howTo(x.teacher, 'class-code', { page })).steps.join('\n');
  assert.doesNotMatch(off, /send a join request/);
  assert.match(off, /cannot join with the code/);
});

// ---------------------------------------------------------------- 6a. no failed step for the page the teacher is on
test('6a. a navigation to the page the teacher is on is no "Couldn\'t find that page" step', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  H.standIn((p, i) => (i === 0 ? H.toolUse('proposeNavigation', { pageType: 'class', id: x.A.id }) : i === 1 ? H.toolUse('classProgress', {}) : 'Here is how the class is doing.'));
  await H.say(x, 'How is my class doing?', page);
  const bot = await H.lastBot(x);
  assert.ok(!bot.note.steps.some(s => s.k === 'navNo'), JSON.stringify(bot.note.steps));
});

// ---------------------------------------------------------------- follow-up 1: titles filtered fully (the owner's decision)
// A title of the teacher's own thing that holds a student's surname on its own ("Quillon TM set 2", Quillon a student's
// surname) never reaches the AI, in a search, a picker, an edit, a build or the history; the teacher sees it as written,
// and finding and editing the thing by the words the AI has (the filtered title) still works.
test('titles: a surname alone in the teacher\'s own titles never reaches the AI (search, pickers, edits, builds, history); the teacher sees them as written and they are still found and changed', async () => {
  const x = await H.world();
  const gq = (await S.createSchoolAccount({ id: x.admin.id }, x.s.id, { rosterName: 'Gina Quillon', grade: '3' })).user;
  await S.addToClass({ id: x.admin.id }, x.A.id, gq.id, 'student');
  const page = { type: 'class', classId: x.A.id };
  await GSETS.save((await tm()).id, x.teacher.id, [TM_SET], null, 'time-master', { title: 'Quillon TM set 2' });
  await GSETS.save((await tm()).id, x.teacher.id, [{ ...TM_SET, s: 5 }], null, 'time-master', { title: 'Warm up' });
  const plan = await L.createLesson(x.teacher, x.s.id, { title: 'Quillon fractions day', grade: '3' });
  const planId = (plan.lesson || plan).id;
  const own = await games.createGame(x.teacher.id, { title: 'Quillon maze' });
  await games.addVersion(own.id, '<!doctype html><title>x</title><p>hi</p>', { createdBy: x.teacher.id, safetyStatus: 'pass' });
  const all = [];
  const run = async (script, words, pg = page) => { const c = H.standIn(script); await H.say(x, words, pg); all.push(...c); return c; };
  // search: findLesson with the words the AI has
  let c = await run((p, i) => (i === 0 ? H.toolUse('findLesson', { name: '[student 1] TM set 2' }) : 'Found it.'), 'Find Quillon TM set 2');
  let r = H.resultOf(c);
  assert.ok(r.yourActivities.some(a => a.title === '[student] TM set 2'), JSON.stringify(r));
  c = await run((p, i) => (i === 0 ? H.toolUse('findLesson', { name: '[student] fractions day' }) : 'Found it.'), 'Find the fractions day plan');
  assert.ok(H.resultOf(c).lessonPlans.some(l => l.title === '[student] fractions day'), 'found by its filtered title');
  // picker: the card shows the title as written; the AI's result is filtered
  c = await run((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master' }) : 'Which one?'), 'Assign a Time Master set');
  let card = (await H.lastBot(x)).note.ask;
  assert.ok(card.options.some(o => o.label === 'Quillon TM set 2'));
  // assign by the filtered title: the Assign card shows it as written
  c = await run((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master', set: '[student 1] TM set 2' }) : 'Tap Assign.'), 'Assign Quillon TM set 2');
  assert.equal(H.resultOf(c).title, '[student] TM set 2');
  assert.equal((await H.lastBot(x)).note.assign.title, 'Quillon TM set 2');
  // edits: found by the filtered title, the card as written, Do it changes it
  const e1 = await H.ask(x, 'editLessonPlan', { lesson: '[student] fractions day', grade: '5' }, page, 'Make the Quillon fractions day plan grade 5');
  all.push(...e1.calls);
  assert.ok(!e1.r.error, JSON.stringify(e1.r));
  assert.match(JSON.stringify(e1.card), /Quillon fractions day/, 'the card: the title as written');
  await H.doIt(x, e1.bot);
  assert.equal((await L.getLesson(planId)).grade, '5');
  const e2 = await H.ask(x, 'editActivity', { activity: '[student 1] TM set 2', problems: 12 }, page, 'Give Quillon TM set 2 twelve problems');
  all.push(...e2.calls);
  assert.ok(!e2.r.error, JSON.stringify(e2.r));
  // builds: the teacher's own game found by its filtered title; the card shows it as written
  c = await run((p, i) => (i === 0 ? H.toolUse('changeGame', { game: '[student] maze' }) : 'Check the card.'), 'Make the Quillon maze red', { type: 'teach' });
  const b = (await H.lastBot(x)).note.build;
  assert.ok(b && b.title === 'Quillon maze', JSON.stringify((await H.lastBot(x)).note));
  // history: one more turn carries every earlier one
  c = await run(() => 'Sure.', 'Thanks');
  // (the app's own turns, like a Do it's change, go with the teacher's messages: "Chat trust fixes (30 Nov)")
  assert.ok(c[0].messages.length >= 5 && /The app, not you/.test(JSON.stringify(c[0].messages)), 'the history went with it');
  const sent = H.sentToAi(all);
  assert.doesNotMatch(sent, /Quillon/, 'never to the AI, in any turn or tool result');
  // the teacher sees their words and titles as written
  assert.match(JSON.stringify((await H.chatOf(x)).turns), /Quillon TM set 2/);
});

// ---------------------------------------------------------------- follow-up 2: lesson plans ask first
test('makeLesson: a Make it card, no lesson plan before the tap; Not now saves nothing; Make it saves it with Undo', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  const plans = async () => (await qa.get("SELECT COUNT(*) n FROM lessons WHERE owner_id=? AND kind!='game'", x.teacher.id)).n;
  const before = await plans();
  let calls = H.standIn((p, i) => (i === 0 ? H.toolUse('makeLesson', { topic: 'telling time', grade: '1' }) : 'Tap Make it to save it.'));
  await H.say(x, 'Make a lesson plan on telling time', page);
  const r = H.resultOf(calls);
  assert.equal(r.made, false); assert.equal(r.waitingForTeacher, true, JSON.stringify(r));
  let bot = await H.lastBot(x);
  assert.equal(bot.note.makeAsk.kind, 'lesson');
  assert.equal(bot.note.made, undefined); assert.equal(bot.change, undefined);
  assert.ok(bot.note.steps.some(s => s.k === 'lessonReady'));
  assert.equal(await plans(), before, 'no plan row before the tap');
  // Not now
  assert.equal((await H.act(x, bot.id, 'makeNo')).status, 200);
  assert.equal(await plans(), before);
  assert.equal((await H.lastBot(x)).note.makeAsk.state, 'declined');
  // Make it: saved, read back, Undo takes it away again
  calls = H.standIn((p, i) => (i === 0 ? H.toolUse('makeLesson', { topic: 'telling time', grade: '1' }) : 'Tap Make it.'));
  await H.say(x, 'Make a lesson plan on telling time again', page);
  bot = await H.lastBot(x);
  assert.equal((await H.act(x, bot.id, 'makeDo')).status, 200);
  const done = await H.lastBot(x);
  assert.equal(done.note.made.kind, 'lesson');
  assert.equal(await plans(), before + 1);
  assert.ok(done.change && done.change.canUndo, JSON.stringify(done.change));
  assert.equal((await H.act(x, bot.id, 'makeDo')).status, 404, 'once');
  await H.undo(x, done.id);
  assert.equal(await plans(), before, 'Undo takes it off again');
  // a plan the teacher changed since is kept by Undo
  calls = H.standIn((p, i) => (i === 0 ? H.toolUse('makeLesson', { topic: 'telling time', grade: '1' }) : 'Tap Make it.'));
  await H.say(x, 'Make one more lesson plan on telling time', page);
  await H.act(x, (await H.lastBot(x)).id, 'makeDo');
  const d2 = await H.lastBot(x);
  L.updateLesson ? await L.updateLesson(x.teacher, d2.note.made.id, { title: 'My own title' }) : await qa.run('UPDATE lessons SET title=? WHERE id=?', 'My own title', d2.note.made.id);
  const u = await H.undo(x, d2.id);
  assert.equal(u.kept, 1, 'changed since: kept');
  assert.ok(await L.getLesson(d2.note.made.id));
});
