// Manipulatives and Figures AI in the Oomba chat (docs/decisions.md "Manipulatives and Figures AI in the chat (29 Nov)";
// services/companion-tools.js). With the companion's AI a stand-in (companion.js hooks.create) and the tools' drafters
// stand-ins (manipulatives.js / figures.js hooks.create, every call kept):
//   - the ask card asks only what the request left out; plan, then one job, then the done card; one item per request;
//   - the job's card follows its steps and picks up again after a reload (the chat and the job view, read again);
//   - Change makes a new version of the same item, with Undo; a change from another page finds the teacher's own item,
//     with a pick card when several fit;
//   - every board through sanitizeDraft / cleanState, every question through repairDraft (a bad one replaced, logged);
//   - the screening classifier stops a bad request, and nothing is made;
//   - no student's name reaches any AI; the class name never goes to the drafter;
//   - the plan gate (no flow for staff without the plan; the plan link stays), and the old endpoints are retired.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const RL = await import('../../server/services/ratelimit.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const CT = await import('../../server/services/companion-tools.js');
const C = await import('../../server/services/oomba-chat.js');
const J = await import('../../server/services/oomba-jobs.js');
const M = await import('../../server/services/manipulatives.js');
const F = await import('../../server/services/figures.js');
const TOOLS = await import('./_tools-plan.js');

let server, base;
test.before(async () => { server = createApp().listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { CO.hooks.create = null; M.hooks.create = null; F.hooks.create = null; F.hooks.log = null; CT.hooks.screen = null; J.hooks.gate = null; await J.idle(); server.close(); });
test.beforeEach(() => { RL._reset(); CT.hooks.screen = null; J.hooks.gate = null; });

const get = (p, cookie = '') => fetch(base + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const post = (p, body, cookie = '') => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body || {}) });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
let n = 0;
const uname = p => `${p}${++n}x${Date.now() % 1000}`.slice(0, 16);
async function world() {
  const admin = await createUser({ username: uname('CTAdm'), password: 'admin-pass-12345' });
  const s = (await S.createSchool({ id: admin.id }, { name: `Tools ${++n}` })).school;
  await S.addMember({ id: admin.id }, s.id, admin.id, 'admin', { rosterName: 'Ms Admin' });
  const teacher = await createUser({ username: uname('CTT'), password: 'teach-pass-12345' });
  await S.addMember({ id: admin.id }, s.id, teacher.id, 'teacher', { rosterName: 'Mr Teach' });
  config.manipulativesUsers = [...(config.manipulativesUsers || []), (await getUser(teacher.id)).username.toLowerCase()];
  const A = (await S.createClass({ id: teacher.id }, s.id, { name: 'Ospreys 4b', grade: '4' })).class;
  const kid = (await S.createSchoolAccount({ id: admin.id }, s.id, { rosterName: 'Maya Brook', grade: '4' })).user;
  await S.addToClass({ id: admin.id }, A.id, kid.id, 'student');
  return { s, admin, teacher: await getUser(teacher.id), kid: await getUser(kid.id), A, tc: await cookieFor(teacher.id), kc: await cookieFor(kid.id) };
}
let aiCalls = [], drafts = [];
function standIn(script) {
  let answerStart = 0;
  CO.hooks.create = async params => {
    aiCalls.push(JSON.parse(JSON.stringify(params)));
    const last = params.messages.at(-1);
    if (!(Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result'))) answerStart = aiCalls.length - 1;
    const r = await script(params, aiCalls.length - 1 - answerStart);
    const res = typeof r === 'string' ? { stop_reason: 'end_turn', content: [{ type: 'text', text: r }] } : r;
    return { model: params.model, usage: { input_tokens: 5, output_tokens: 5 }, ...res };
  };
}
let tuN = 0;
const uses = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu_${++tuN}`, name, input }] });
const text = t => ({ model: 'x', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: t }] });
// The drafters' stand-ins: a board of base-ten blocks, a worksheet of rectangles (one with a bad answer key).
let board = n0 => ({ title: 'Place value to 100', steps: ['Write the number each set of blocks shows.'], items: Array.from({ length: n0 }, (_, i) => ({ box: 'answer', value: 23 + i * 11 })) });
let sheet = () => ({ title: 'Area of rectangles', items: [
  { kind: 'rectangle', question: 'What is the area of this rectangle?', data: JSON.stringify({ AB: 6, BC: 4, unit: 'cm' }), answerType: 'number', answerKey: 'area', choices: [], correct: 0 },
  { kind: 'rectangle', question: 'What is the area of this one?', data: JSON.stringify({ AB: 9, BC: 3, unit: 'cm' }), answerType: 'number', answerKey: 'volume', choices: [], correct: 0 },
  { kind: 'rectangle', question: 'Find the perimeter.', data: JSON.stringify({ AB: 5, BC: 2, unit: 'cm' }), answerType: 'number', answerKey: 'perimeter', choices: [], correct: 0 },
] });
const lastCount = () => { const m = /Make (\d+) practice items/.exec(drafts.at(-1) || ''); return m ? +m[1] : 4; };
M.hooks.create = async params => { drafts.push(params.messages[0].content); return text(JSON.stringify(board(lastCount()))); };
F.hooks.create = async params => { drafts.push(params.messages[0].content); return text(JSON.stringify(sheet())); };
const repairs = [];
F.hooks.log = f => repairs.push(f);

const say = async (x, words, page = { type: 'teach' }) => { const r = await post('/api/companion/chat', { text: words, page }, x.tc); assert.equal(r.status, 200, await r.clone().text()); await C.allSettled(); return r.json(); };
const chatOf = async cookie => (await (await get('/api/companion/chat', cookie)).json()).chat;
const lastBot = async cookie => (await chatOf(cookie)).turns.filter(t => t.role === 'oomba').at(-1);
const tap = async (x, turnId, a, value = '') => post('/api/companion/tools/act', { turnId, act: a, value }, x.tc);
const jobsOf = async u => await qa.all('SELECT * FROM oomba_jobs WHERE owner_id=? ORDER BY created_at, rowid', u.id);
const boardsOf = async u => await qa.all("SELECT * FROM manip_boards WHERE owner_id=? AND kind='recent'", u.id);
const sheetsOf = async u => await F.listWorksheets(u);
const deferred = () => { let resolve; const p = new Promise(r => { resolve = r; }); p.resolve = resolve; return p; };
/** The done job card of the newest turn that has one of these jobs. */
const doneJob = async x => { await J.idle(); const t = (await chatOf(x.tc)).turns.filter(y => y.note && (y.note.jobs || []).some(j => CT.JOB.board === j.kind || CT.JOB.sheet === j.kind)).at(-1); return t.note.jobs.at(-1); };

test('a board: the ask card asks only what is missing, then the plan, one job and one board, the done card says what was checked', async () => {
  const x = await world(); aiCalls = []; drafts = [];
  standIn((p, i) => (i === 0 ? uses('makeBoard', { grade: '2' }) : 'I made it!'));
  await say(x, 'Make a place value board for grade 2');
  let bot = await lastBot(x.tc);
  assert.equal(bot.text, "A few quick picks and I'll show you a plan. Nothing is made until you say so.", 'the app\'s own words, not the AI\'s claim');
  const card = bot.note.make;
  assert.equal(card.state, 'ask'); assert.equal(card.kind, 'board');
  assert.deepEqual(card.asked, ['count'], 'the tool, the grade and the topic were in the words');
  assert.equal(card.pick.topic, 'place value');
  assert.equal(card.pick.tool, 'base-ten-blocks'); assert.equal(card.pick.grade, '2');
  assert.equal((await boardsOf(x.teacher)).length, 0); assert.equal((await jobsOf(x.teacher)).length, 0); assert.equal(drafts.length, 0, 'nothing drafted before Make it');
  // A pick missing: refused; both: the plan, from the choices only.
  assert.equal((await tap(x, bot.id, 'mkPlan', JSON.stringify({}))).status, 400);
  assert.equal((await tap(x, bot.id, 'mkPlan', JSON.stringify({ count: 6 }))).status, 200);
  bot = await lastBot(x.tc);
  const plan = bot.note.make;
  assert.equal(plan.state, 'plan');
  assert.deepEqual(plan.does.slice(0, 3), ['Students use Base Ten Blocks.', 'They practice: place value.', '6 practice tasks, each different, laid out by the app.']);
  // Make it: one job, the chat free meanwhile.
  const gate = deferred(), started = deferred();
  J.hooks.gate = async () => { started.resolve(); await gate; };
  assert.equal((await tap(x, bot.id, 'mkGo', plan.words)).status, 200);
  await started;
  const running = (await lastBot(x.tc)).note.jobs[0];
  assert.equal(running.kind, 'board-draft'); assert.equal(running.state, 'running');
  // The page reloads: the chat and the job's view come back the same (the card picks up again).
  const view = await (await get(`/api/companion/tools/job/${running.id}`, x.tc)).json();
  assert.equal(view.state, 'running'); assert.deepEqual(view.rows.map(r => r.k), ['safe', 'draft', 'check', 'save']);
  assert.ok(view.eta && view.eta.p75 > 0, 'an estimate from the drafts\' own timings'); assert.ok(view.startedAt);
  assert.equal((await chatOf(x.tc)).turns.filter(y => y.note && y.note.jobs).at(-1).note.jobs[0].state, 'running', 'after a reload');
  assert.equal((await get(`/api/companion/tools/job/${running.id}`, x.kc)).status, 404, 'not a student\'s');
  gate.resolve(); J.hooks.gate = null;
  const j = await doneJob(x);
  assert.equal(j.state, 'done', JSON.stringify(j));
  assert.equal(j.item.ok, true); assert.equal(j.item.kind, 'board'); assert.equal(j.item.version, 1);
  assert.equal(j.item.n, 6); assert.equal(j.item.keyed, 6);
  assert.match(j.item.say, /I made 6 practice tasks on Base Ten Blocks \(version 1\)/);
  assert.match(j.item.say, /6 of 6 have answer keys the app worked out/);
  assert.match(j.item.say, /passed the safety check/);
  assert.equal((await boardsOf(x.teacher)).length, 1, 'one board for one request');
  assert.equal(drafts.length, 1); assert.match(drafts[0], /Make 6 practice items/);
  // The board went through sanitizeDraft and cleanState: a real Base Ten Blocks board with its answer keys.
  const b = await M.ownBoard(x.teacher, j.item.id), st = JSON.parse(b.state);
  assert.equal(b.tool, 'base-ten-blocks');
  assert.equal(st.objects.filter(o => o.k === 'answer' && o.st.key).length, 6);
  // The preview reads it back.
  const pv = await (await get(`/api/companion/tools/item/board/${b.id}`, x.tc)).json();
  assert.equal(pv.items.length, 6); assert.ok(pv.items.every(it => it.answerKey));
});

test('change makes a new version of the same board, with Undo; a change from another page finds the teacher\'s own item, with a pick card when several fit', async () => {
  const x = await world(); drafts = [];
  // Two boards of their own: one made in the chat, one by hand.
  standIn((p, i) => (i === 0 ? uses('makeBoard', { tool: 'base-ten-blocks', grade: '2', topic: 'place value', count: 4 }) : 'ok'));
  await say(x, 'Make a base ten board for grade 2 about place value with 4 practice tasks');
  let bot = await lastBot(x.tc);
  assert.equal(bot.note.make.state, 'plan', 'nothing missing: the plan at once');
  await tap(x, bot.id, 'mkGo', bot.note.make.words);
  const first = await doneJob(x);
  await M.addRecent(x.teacher, 'clock', 'Place value warm-up clocks', JSON.stringify({ v: 2, objects: [] }));
  // From the class page: "several fit" is a pick card; nothing changes before the tap.
  standIn((p, i) => (i === 0 ? uses('changeItem', { kind: 'board', item: 'place value' }) : 'ok'));
  await say(x, 'Add 2 more tasks to my place value board', { type: 'class', classId: x.A.id });
  bot = await lastBot(x.tc);
  assert.equal(bot.note.make.state, 'itemPick'); assert.equal(bot.note.make.items.length, 2);
  assert.equal((await jobsOf(x.teacher)).length, 1);
  assert.equal((await tap(x, bot.id, 'mkItem', first.item.id)).status, 200);
  bot = await lastBot(x.tc);
  assert.equal(bot.note.make.mode, 'change'); assert.equal(bot.note.make.itemId, first.item.id);
  assert.match(bot.note.make.does.at(-1), /version 2\. Undo brings back version 1/);
  board = n0 => ({ title: 'Place value to 100', steps: ['Write the number.'], items: Array.from({ length: 6 }, (_, i) => ({ box: 'answer', value: 40 + i })) });
  const before = (await M.ownBoard(x.teacher, first.item.id)).state;
  assert.equal((await tap(x, bot.id, 'mkGo', bot.note.make.words)).status, 200);
  const second = await doneJob(x);
  assert.equal(second.item.ok, true, JSON.stringify(second)); assert.equal(second.item.id, first.item.id, 'the same board, never a second one');
  assert.equal(second.item.version, 2); assert.equal(second.item.n, 6);
  assert.equal((await boardsOf(x.teacher)).length, 2, 'still the two boards');
  assert.match(drafts.at(-1), /The board is like this now/, 'the drafter sees the board as it is');
  assert.doesNotMatch(drafts.at(-1), /sticky|"notes"|"strokes"/, 'never sticky notes or pen marks');
  // Undo: version 1 is back.
  const holder = (await chatOf(x.tc)).turns.find(t => t.note && (t.note.jobs || []).some(j => j.id === second.id));
  assert.equal((await tap(x, holder.id, 'mkUndo', second.id)).status, 200);
  assert.equal((await M.ownBoard(x.teacher, first.item.id)).state, before);
  assert.equal(await CT.versionOf('board', first.item.id), 1);
  assert.match((await lastBot(x.tc)).text, /Undone: version 1 is back/);
  board = n0 => ({ title: 'Place value to 100', steps: ['Write the number each set of blocks shows.'], items: Array.from({ length: n0 }, (_, i) => ({ box: 'answer', value: 23 + i * 11 })) });
});

test('a worksheet: asked only what is missing, every question repaired and checked, units applied by the app, a new version on change', async () => {
  const x = await world(); drafts = []; repairs.length = 0;
  standIn((p, i) => (i === 0 ? uses('makeWorksheet', { topic: 'area of rectangles' }) : 'Done!'));
  await say(x, 'a worksheet on area of rectangles');
  let bot = await lastBot(x.tc);
  const card = bot.note.make;
  assert.equal(card.kind, 'sheet'); assert.equal(card.pick.purpose, 'worksheet'); assert.equal(card.pick.topic, 'area of rectangles');
  assert.deepEqual(card.asked, ['grade', 'count', 'units'], 'a measuring topic asks for units');
  await tap(x, bot.id, 'mkPlan', JSON.stringify({ grade: '4', count: 3, units: 'in' }));
  bot = await lastBot(x.tc);
  assert.match(bot.note.make.does[0], /A worksheet with 3 questions on area of rectangles/);
  await tap(x, bot.id, 'mkGo', bot.note.make.words);
  const j = await doneJob(x);
  assert.equal(j.item.ok, true, JSON.stringify(j)); assert.equal(j.item.kind, 'sheet'); assert.equal((await sheetsOf(x.teacher)).length, 1);
  assert.equal(j.item.n, 3); assert.equal(j.item.keyed, 3, 'every answer key worked out by the app');
  assert.deepEqual(j.item.replaced, [2], 'the question with a key that is not an OF.solve value was replaced');
  assert.ok(repairs.some(r => r.action === 'replaced by its generator'), 'and logged');
  assert.equal(j.item.units, 'in'); assert.match(j.item.say, /Question 2 couldn't be drawn as written/);
  const items = await F.itemsOf(j.item.id);
  assert.ok(items.every(it => it.data.unit === 'in' || !('unit' in it.data)), 'units applied by the app');
  // The test version of the same request: "a 10-question test on fractions" asks only the grade.
  standIn((p, i) => (i === 0 ? uses('makeWorksheet', {}) : 'ok'));
  await say(x, 'a 10-question test on fractions');
  const t2 = (await lastBot(x.tc)).note.make;
  assert.equal(t2.pick.purpose, 'test'); assert.equal(t2.pick.count, 10); assert.equal(t2.pick.topic, 'fractions'); assert.equal(t2.pick.units, 'none');
  assert.deepEqual(t2.asked, ['grade']);
  // Change from anywhere: one match, straight to the change card; a new version of the same worksheet, Undo puts it back.
  standIn((p, i) => (i === 0 ? uses('changeItem', { kind: 'sheet', item: 'area' }) : 'ok'));
  await say(x, 'change my area worksheet to 8 questions');
  bot = await lastBot(x.tc);
  assert.equal(bot.note.make.mode, 'change'); assert.equal(bot.note.make.itemId, j.item.id);
  const was = (await F.itemsOf(j.item.id)).map(it => it.question);
  await tap(x, bot.id, 'mkGo', bot.note.make.words);
  const k = await doneJob(x);
  assert.equal(k.item.id, j.item.id); assert.equal(k.item.version, 2); assert.equal((await sheetsOf(x.teacher)).length, 1);
  assert.match(drafts.at(-1), /has these questions now/); assert.match(drafts.at(-1), /8 questions/);
  const holder = (await chatOf(x.tc)).turns.find(t => t.note && (t.note.jobs || []).some(y => y.id === k.id));
  assert.equal((await tap(x, holder.id, 'mkUndo', k.id)).status, 200);
  assert.deepEqual((await F.itemsOf(j.item.id)).map(it => it.question), was, 'Undo brings version 1 back');
});

test('the screening classifier stops a bad request: nothing is drafted or made', async () => {
  const x = await world(); drafts = [];
  CT.hooks.screen = async t => (/scary/.test(t) ? { ok: false, category: 'scary', message: 'Let\'s keep it friendly.', suggestion: 'Try a calm topic.' } : { ok: true });
  standIn((p, i) => (i === 0 ? uses('makeBoard', { tool: 'clock', grade: '2', topic: 'telling time', count: 3 }) : 'ok'));
  await say(x, 'Make a scary clock board about telling time for grade 2 with 3 tasks');
  const bot = await lastBot(x.tc);
  await tap(x, bot.id, 'mkGo', bot.note.make.words);
  const j = await doneJob(x);
  assert.equal(j.item.ok, false); assert.equal(j.item.why, 'refused');
  assert.match(j.item.say, /The safety check stopped this request, so nothing was made/);
  assert.equal(drafts.length, 0, 'nothing reached the drafter'); assert.equal((await boardsOf(x.teacher)).length, 0);
  // The drafter's words are screened too.
  CT.hooks.screen = async t => (/Place value/.test(t) ? { ok: false, category: 'other' } : { ok: true });
  standIn((p, i) => (i === 0 ? uses('makeBoard', { tool: 'base-ten-blocks', grade: '2', topic: 'place value', count: 3 }) : 'ok'));
  await say(x, 'Make a base ten board for grade 2 with 3 tasks');
  const b2 = await lastBot(x.tc);
  await tap(x, b2.id, 'mkGo', b2.note.make.words);
  const k = await doneJob(x);
  assert.equal(k.item.why, 'refusedOut'); assert.equal((await boardsOf(x.teacher)).length, 0, 'nothing saved');
});

test('no student name reaches any AI, and the class name never goes to the drafter', async () => {
  const x = await world(); aiCalls = []; drafts = [];
  standIn((p, i) => (i === 0 ? uses('makeWorksheet', { purpose: 'worksheet', grade: '4', topic: 'area of rectangles', count: 3, units: 'cm' }) : 'ok'));
  await say(x, 'A worksheet for Maya Brook on area of rectangles, grade 4, 3 questions, in cm');
  const bot = await lastBot(x.tc);
  assert.doesNotMatch(JSON.stringify(bot.note.make), /Maya|Brook/);
  // The teacher types the name into the plan's box too: it is taken out before it is kept or sent.
  await tap(x, bot.id, 'mkGo', 'Area of rectangles for Maya, 3 questions');
  await doneJob(x);
  const all = JSON.stringify(aiCalls) + JSON.stringify(drafts);
  assert.doesNotMatch(all, /Maya|Brook/, 'never a student\'s name, to the chat\'s AI or the drafter');
  assert.doesNotMatch(JSON.stringify(drafts), /Ospreys/, 'the class name does not go to the drafter');
  assert.doesNotMatch(JSON.stringify((await jobsOf(x.teacher)).map(r => r.input)), /Maya/, 'nor into the job');
});

test('the plan gate: staff without the plan make by hand and get the plan link, never the flow; students never see it', async () => {
  TOOLS.plansOn();
  try {
    const x = await world();
    const free = await getUser((await S.createSchoolAccount({ id: x.admin.id }, x.s.id, { rosterName: 'Fay Free', role: 'teacher' })).user.id);
    assert.equal(await CT.on(free, 'board'), false); assert.equal(await CT.on(free, 'sheet'), false);
    assert.equal(await CT.on(x.kid, 'board'), false);
    assert.equal(await M.canHost(free), true, 'boards by hand stay free'); assert.equal(await F.canMake(free), true);
    const fc = await cookieFor(free.id);
    assert.equal((await post('/api/companion/tools/start', { kind: 'board' }, fc)).status, 404);
    assert.equal((await post('/api/companion/tools/start', { kind: 'board' }, x.kc)).status, 404);
    assert.equal((await post('/api/figures/start', { text: 'Area of rectangles' }, fc)).status, 404);
    assert.match(await (await get('/manipulatives', fc)).text(), /"draftPlan":\{"href":"\/plans"\}/);
    const menu = await (await get('/figures', fc)).text();
    assert.match(menu, /id="fgd-plan"/); assert.doesNotMatch(menu, /id="fgd-form"/);
    // The tester (the plan's flow): the page's button starts the card in the chat, without the AI.
    const r = await (await post('/api/companion/tools/start', { kind: 'board', tool: 'clock' }, x.tc)).json();
    const c = r.chat.turns.at(-1).note.make;
    assert.equal(c.pick.tool, 'clock'); assert.deepEqual(c.asked, ['grade', 'topic', 'count']);
    assert.equal(r.chat.turns.at(-2).text, 'Draft a Clock board with AI');
    const s2 = await (await post('/api/figures/start', { text: 'grade 4 area of rectangles, 8 questions', purpose: 'worksheet' }, x.tc)).json();
    assert.deepEqual(s2.chat.turns.at(-1).note.make.asked, ['units']);
    assert.equal((await sheetsOf(x.teacher)).length, 0, 'nothing made before Make it');
  } finally { TOOLS.plansOn(false); }
});

test('the old endpoints are retired: plain 410 answers, nothing drafted; an old draft job stays readable', async () => {
  const x = await world();
  const w = await F.createWorksheet(x.teacher, { title: 'Old' });
  for (const [p, b] of [['/api/manipulatives/draft', { tool: 'clock', brief: 'Telling time' }], [`/api/figures/worksheets/${w.id}/draft`, { brief: 'Area' }], [`/api/figures/worksheets/${w.id}/draft-test`, { topic: 'Area' }]]) {
    const r = await post(p, b, x.tc);
    assert.equal(r.status, 410, p); assert.equal((await r.json()).code, 'moved');
  }
  assert.equal((await qa.get('SELECT COUNT(*) n FROM manip_drafts WHERE owner_id=?', x.teacher.id)).n, 0);
  assert.equal((await get('/api/manipulatives/draft', x.tc)).status, 200, 'an old draft is still readable until it ends');
  // An old link to a worksheet with Oomba open still opens the worksheet.
  assert.equal((await get(`/figures/worksheets/${w.id}?ai=1`, x.tc)).status, 200);
});

test('no board or worksheet row exists until Make it: a free question, an old-style make with items, two makes in one answer', async () => {
  const x = await world(); aiCalls = []; drafts = [];
  const rows = async () => ({
    boards: (await qa.get('SELECT COUNT(*) n FROM manip_boards WHERE owner_id=?', x.teacher.id)).n,
    sheets: (await qa.get('SELECT COUNT(*) n FROM question_sets WHERE owner_id=?', x.teacher.id)).n,
    jobs: (await jobsOf(x.teacher)).length
  });
  const none = { boards: 0, sheets: 0, jobs: 0 };
  // A free question (audit 7b: "what could I assign K-2 for telling time?" made and saved a board): the AI calls the
  // make tool, as the old one did with its items; only a card comes back.
  const clocks = { tool: 'clock', title: 'Clock on the hour', items: [{ time: '3:00', box: 'answer' }, { time: '7:00', box: 'answer' }] };
  standIn((p, i) => (i === 0 ? uses('makeBoard', clocks) : 'I made a clock board for you!'));
  await say(x, 'what could I assign K-2 for telling time?');
  assert.deepEqual(await rows(), none, 'nothing saved from a question');
  let bot = await lastBot(x.tc);
  assert.equal(bot.note.make.kind, 'board'); assert.ok(['ask', 'plan'].includes(bot.note.make.state));
  assert.doesNotMatch(bot.text, /I made/i, 'never "made" before Make it');
  // The tools the AI is offered take no items any more (so it cannot hand over a finished board or worksheet).
  const tools = aiCalls[0].tools.map(t => t.name);
  assert.ok(!tools.includes('figuresKinds'));
  for (const t of aiCalls[0].tools.filter(y => ['makeBoard', 'makeWorksheet'].includes(y.name))) assert.equal(t.input_schema.properties.items, undefined, t.name);
  // Two makes in one answer (once the "several jobs" path): one card, nothing made, no job.
  standIn((p, i) => (i === 0 ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu_${++tuN}`, name: 'makeBoard', input: clocks }, { type: 'tool_use', id: `tu_${++tuN}`, name: 'makeWorksheet', input: { title: 'Areas', items: [{ gen: 'rectArea' }] } }] } : 'Both are ready!'));
  await say(x, 'A clock board and an area worksheet please');
  assert.deepEqual(await rows(), none, 'nothing saved, nothing queued');
  // Only Make it makes it: one board.
  bot = await lastBot(x.tc);
  standIn(() => 'ok');
  if (bot.note.make.state === 'ask') { await tap(x, bot.id, 'mkPlan', JSON.stringify({ tool: 'clock', grade: '1', topic: 'telling time', count: 4 })); bot = await lastBot(x.tc); }
  assert.deepEqual(await rows(), none, 'not on the plan card either');
  const was = board;
  board = n0 => ({ title: 'Clocks on the hour', steps: ['Write the time.'], items: Array.from({ length: n0 }, (_, i) => ({ box: 'answer', time: `${i + 2}:00` })) });
  try {
    assert.equal((await tap(x, bot.id, 'mkGo', bot.note.make.words)).status, 200);
    await J.idle();
  } finally { board = was; }
  assert.equal((await rows()).boards, 1); assert.equal((await rows()).sheets, 0);
});

test('My library (#749) lists what the chat makes; its Duplicate and Delete work with the chat\'s versions', async () => {
  const ML = await import('../../server/services/my-library.js');
  const x = await world(); drafts = [];
  standIn((p, i) => (i === 0 ? uses('makeBoard', { tool: 'base-ten-blocks', grade: '2', topic: 'place value', count: 4 }) : 'ok'));
  await say(x, 'Make a base ten board for grade 2 about place value with 4 practice tasks');
  let bot = await lastBot(x.tc);
  await tap(x, bot.id, 'mkGo', bot.note.make.words);
  const b = (await doneJob(x)).item;
  standIn((p, i) => (i === 0 ? uses('makeWorksheet', { purpose: 'worksheet', grade: '4', topic: 'area of rectangles', count: 3, units: 'none' }) : 'ok'));
  await say(x, 'a worksheet on area of rectangles, grade 4, 3 questions');
  bot = await lastBot(x.tc);
  if (bot.note.make.state === 'ask') { await tap(x, bot.id, 'mkPlan', JSON.stringify({ units: 'none' })); bot = await lastBot(x.tc); }
  await tap(x, bot.id, 'mkGo', bot.note.make.words);
  const w = (await doneJob(x)).item;
  assert.ok(w.ok, JSON.stringify(w));
  const lib = await ML.libraryOf(x.teacher, { type: 'all' });
  const keys = (lib.items || lib).map(it => `${it.kind}:${it.id}`);
  assert.ok(keys.includes(`board:${b.id}`), 'the chat\'s board is in My library');
  assert.ok(keys.includes(`worksheet:${w.id}`), 'the chat\'s worksheet is in My library');
  const bItem = await ML.itemOf(x.teacher, 'board', b.id);
  assert.equal(bItem.assignable, 'live', 'a board goes live from the library');
  assert.equal((await ML.itemOf(x.teacher, 'worksheet', w.id)).assignable, 'toggle', 'a worksheet assigns from the library');
  // Duplicate (the library's own action): a new board, with no versions of its own; the original keeps its version.
  const dup = await post(bItem.actions.duplicate.api, {}, x.tc);
  assert.equal(dup.status, 200, await dup.clone().text());
  assert.equal(await CT.versionOf('board', b.id), 1);
  // Delete (the library's own actions): the board and the worksheet go, and their versions with them.
  assert.equal((await post(bItem.actions.delete.api, {}, x.tc)).status, 200);
  assert.equal((await post(`/api/figures/worksheets/${w.id}/delete`, {}, x.tc)).status, 200);
  assert.equal(await CT.versionOf('board', b.id), 0); assert.equal(await CT.versionOf('sheet', w.id), 0);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM chat_item_versions WHERE item_id IN (?, ?)', b.id, w.id)).n, 0);
});
