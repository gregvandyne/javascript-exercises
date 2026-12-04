// The Builder in the chat and Studio: audit 6 (docs/decisions.md "Builder in the chat and Studio: audit 6").
// Run the way the live site runs: the arcade side off (ARCADE=0), and the REAL Builder (builder/claude.js) against a
// fake Messages API whose screening classifier (the non-streamed call) answers what each test says. The chat's own AI is
// a stand-in (services/companion.js hooks.create).
//   1. "Make it a live activity" for a game made in the Builder is never sent to its Builder (live play stays hidden for
//      these games): the app says it is not available yet and suggests Oomba Live's Brain Board; nothing offers it (the
//      done card has no Host live, Oomba's prompt says so); the screening classifier's "chat" no longer refuses the
//      app's own live words, while real chat between players is still refused;
//   2. a build the safety check stopped is over for the AI too: the next answer is told nothing is building;
//   3. "I'll just describe it" (Classroom activity) makes "My new activity" with no saved starter, not listed until built,
//      and its first build is Version 1 on the canvas.
process.env.ARCADE = '0';
await import('./_setup.js');
const test = (await import('node:test')).default;
const assert = (await import('node:assert/strict')).default;
const http = await import('node:http');

// ---- a fake Messages API: streamed calls take the next script entry; the screening call answers screenOf(text) -----
const script = [];
let screenOf = () => null;   // text -> a refusal category, or null (allow)
const fake = http.createServer((req, res) => {
  let body = ''; req.on('data', c => (body += c)); req.on('end', () => {
    const b = JSON.parse(body || '{}');
    if (!b.stream) {
      const said = String((b.messages && b.messages[0] && b.messages[0].content) || '').replace(/^<message>\n|\n<\/message>$/g, '');
      const cat = screenOf(said);
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ id: 'msg_x', type: 'message', role: 'assistant', model: b.model, content: [{ type: 'text', text: JSON.stringify(cat ? { verdict: 'refuse', category: cat } : { verdict: 'allow', category: 'none' }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } }));
    }
    const blocks = script.shift() || [{ type: 'text', text: 'Done.' }];
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const out = [];
    const ev = (name, data) => out.push(`event: ${name}\ndata: ${JSON.stringify({ type: name, ...data })}\n\n`);
    ev('message_start', { message: { id: 'msg_s', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 0 } } });
    blocks.forEach((blk, i) => {
      if (blk.type === 'text') { ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }); ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: blk.text } }); }
      else { ev('content_block_start', { index: i, content_block: { type: 'tool_use', id: `tu_${i}_${Math.random().toString(36).slice(2, 8)}`, name: blk.name, input: {} } }); ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(blk.input) } }); }
      ev('content_block_stop', { index: i });
    });
    ev('message_delta', { delta: { stop_reason: blocks.some(x => x.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 42 } });
    ev('message_stop', {});
    res.end(out.join(''));
  });
});
await new Promise(r => fake.listen(0, r));
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${fake.address().port}`;

const { config } = await import('../../server/config.js');
config.anthropicKey = 'sk-ant-test-fake';
config.liveClassroom = true;
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const RL = await import('../../server/services/ratelimit.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const CO = await import('../../server/services/companion.js');
const CB = await import('../../server/services/companion-build.js');
const C = await import('../../server/services/oomba-chat.js');
const J = await import('../../server/services/oomba-jobs.js');
const runner = await import('../../server/builder/runner.js');
const autotest = await import('../../server/builder/autotest.js');
const PT = await import('../../server/services/playthrough.js');
const SC = await import('../../server/builder/screen.js');
const { loadChat } = await import('../../server/builder/chat.js');
const { templateHtml } = await import('../../server/builder/catalog.js');
const { tFor, CODES } = await import('../../server/i18n/index.js');

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { CO.hooks.create = null; CB.hooks.provider = null; PT.hooks.run = null; autotest.hooks.raw = null; await J.idle(); server.close(); fake.close(); });
test.beforeEach(() => { RL._reset(); PT.hooks.run = PASS; CB.hooks.provider = null; script.length = 0; screenOf = () => null; });

const get = (p, cookie = '') => fetch(base + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const post = (p, body, cookie = '') => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body || {}) });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
let n = 0;
const uname = p => `${p}${++n}x${Date.now() % 1000}`.slice(0, 16);
async function world() {
  const admin = await createUser({ username: uname('A6Adm'), password: 'admin-pass-12345' });
  const s = (await S.createSchool({ id: admin.id }, { name: `Audit six ${++n}` })).school;
  await S.addMember({ id: admin.id }, s.id, admin.id, 'admin', { rosterName: 'Ms Admin' });
  const teacher = await createUser({ username: uname('A6T'), password: 'teach-pass-12345' });
  await S.addMember({ id: admin.id }, s.id, teacher.id, 'teacher', { rosterName: 'Mr Teach' });
  config.manipulativesUsers = [...(config.manipulativesUsers || []), (await getUser(teacher.id)).username.toLowerCase()];
  const A = (await S.createClass({ id: teacher.id }, s.id, { name: '4b math', grade: '4' })).class;
  const kid = (await S.createSchoolAccount({ id: admin.id }, s.id, { rosterName: 'Maya Brook', grade: '4' })).user;
  await S.addToClass({ id: admin.id }, A.id, kid.id, 'student');
  return { s, teacher: await getUser(teacher.id), A, tc: await cookieFor(teacher.id) };
}
let tuN = 0;
const uses = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu6_${++tuN}`, name, input }] });
const seen = [];   // every call the chat's AI got: { system, messages }
function standIn(fn) {
  let answerStart = 0, calls = 0;
  CO.hooks.create = async params => {
    seen.push(params);
    const last = params.messages.at(-1);
    if (!(Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result'))) answerStart = calls;
    const r = await fn(params, calls++ - answerStart);
    const res = typeof r === 'string' ? { stop_reason: 'end_turn', content: [{ type: 'text', text: r }] } : r;
    return { model: params.model, usage: { input_tokens: 5, output_tokens: 5 }, ...res };
  };
}
const say = async (x, text, page = { type: 'teach' }) => { const r = await post('/api/companion/chat', { text, page }, x.tc); assert.equal(r.status, 200, await r.clone().text()); await C.allSettled(); return r.json(); };
const chatOf = async cookie => (await (await get('/api/companion/chat', cookie)).json()).chat;
const lastBot = async cookie => (await chatOf(cookie)).turns.filter(t => t.role === 'oomba').at(-1);
const tap = (x, turnId, a, value = '') => post('/api/companion/build/act', { turnId, act: a, value }, x.tc);
const settle = async gameId => { await J.idle(); if (gameId) await runner.idle(gameId); await J.idle(); };
const gamesOf = async u => await qa.all("SELECT * FROM games WHERE owner_id=? AND status<>'deleted' ORDER BY created_at, rowid", u.id);
const turnsOf = async gameId => (await qa.get('SELECT COUNT(*) n FROM builder_turns WHERE game_id=?', gameId)).n;
const PASS = async () => ({ end: true, kind: 'free', ms: 1200, score: 3, endHow: 'played' });
const shot = (at, moved, same = 0.2) => ({ at, t: 0, moved, same });
const good = () => ({
  mode: 'autoplay', started: 'hook', startedAt: 1500, inputs: 40, playMs: 18000, errors: [], kitWarnings: [],
  s0: { hook: true, state: { scene: 'title', score: 0 }, nums: '0' }, s1: { hook: true, state: { scene: 'play', score: 0 }, nums: '0' },
  readings: [{ hook: true, state: { scene: 'play', score: 10 }, nums: '10' }], s2: { hook: true, state: { scene: 'play', score: 30 }, nums: '30' },
  events: [{ type: 'brb:ready', t: 300 }], fps: 55,
  layout: [{ key: 'phone-landscape', label: 'Phone landscape', width: 844, height: 390, problems: [] }],
  shots: [shot('title', null), shot('start', 0.4), shot('idle', 0.03), shot('play', 0.2), shot('play', 0.15)],
});
const tool = (name, input) => ({ type: 'tool_use', name, input });
const edit = (find, replace, notes) => tool('edit_game', { edits: [{ find, replace }], notes });

/** A first build from the chat with the real Builder: a plain classroom quiz (the arcade side off: it cannot be live). */
async function built(x) {
  const { html } = await templateHtml('classquiz');
  const title = /<title>[^<]*<\/title>/.exec(html)[0];
  script.push([tool('start_from_template', { template: 'classquiz' })], [edit(title, '<title>Fruit Market Subtraction</title>', 'Fruit Market Subtraction')], [{ type: 'text', text: 'Your game is ready!' }]);
  autotest.hooks.raw = async () => good();
  standIn((p, i) => (i === 0 ? uses('startBuild', { title: 'Fruit Market Subtraction', grade: '3', topic: 'subtraction facts' }) : 'Sure!'));
  await say(x, 'Make a grade 3 quiz game about subtraction facts for their own devices with hints');
  let bot = await lastBot(x.tc);
  if (bot.note.build.state === 'ask') { assert.equal((await tap(x, bot.id, 'buildPlan', JSON.stringify({ kind: 'game', use: 'devices', help: 'hints' }))).status, 200); bot = await lastBot(x.tc); }
  assert.equal((await tap(x, bot.id, 'buildGo', bot.note.build.words)).status, 200);
  const g = (await gamesOf(x.teacher)).at(-1);
  await settle(g.id);
  const turn = (await chatOf(x.tc)).turns.filter(t => t.role === 'oomba' && t.note && (t.note.jobs || []).some(j => j.kind === 'game' && j.gameId === g.id)).at(-1);
  return { g: await games.getGame(g.id), job: turn.note.jobs.find(j => j.kind === 'game') };
}

test('1. "Make it a live activity" is never sent to the Builder; the app says live play is not available and suggests Brain Board', async () => {
  const x = await world();
  const { g, job } = await built(x);
  assert.equal(job.state, 'done'); assert.equal(job.game.ok, true);
  // Nothing offers live play: the done card carries live: false (the page draws no Host live), and its words name Assign only.
  assert.equal(job.game.live, false);
  assert.equal(job.game.say.includes('Students only see it when you assign it.'), true, job.game.say);
  assert.doesNotMatch(job.game.say, /host it live/);
  assert.equal(await CB.liveHidden(g.id), true);
  const before = await turnsOf(g.id), versions = (await games.listVersions(g.id)).length;
  // Typed in the chat docked in Studio (the audit): the AI calls changeGame; the app answers, nothing reaches the Builder.
  const page = { type: 'game', gameId: g.id };
  standIn((p, i) => (i === 0 ? uses('changeGame', { game: 'last' }) : 'Making it live now!'));
  await say(x, 'Make it a live activity', page);
  const bot = await lastBot(x.tc);
  assert.equal(bot.text, tFor('en')('js.companion-build.reply.noLiveBoard', { title: 'Fruit Market Subtraction' }));
  assert.match(bot.text, /^Live play isn’t available yet for activities made in the Builder/);
  assert.match(bot.text, /Oomba Live: Brain Board with questions on the same topic/);
  assert.doesNotMatch(bot.text, /Making it live/);
  assert.ok(!((bot.note && bot.note.jobs) || []).length, 'no build card');
  await settle(g.id);
  assert.equal(await turnsOf(g.id), before, 'no Builder build started'); assert.equal((await games.listVersions(g.id)).length, versions);
  // The rule is in Oomba's prompt: never offer live play for these games.
  assert.match(seen.at(-1).system, /Live play: activities made in the Builder cannot be played live yet\. Never offer to make one live/);
  // Another language: the AI's own reading (live: true) is enough.
  standIn((p, i) => (i === 0 ? uses('changeGame', { game: 'last', live: true }) : 'ok'));
  await say(x, 'Mach daraus ein Spiel, das die ganze Klasse gleichzeitig spielt', page);
  assert.equal(await turnsOf(g.id), before);
  // Studio's fixed live words (a page loaded before the button was hidden), docked: answered, nothing built.
  for (const text of [tFor('en')('live.entry.studioAskText'), tFor('de')('js.studio.liveLine.make')]) {
    const s = await post('/api/companion/build/studio', { gameId: g.id, text }, x.tc);
    assert.equal(s.status, 200, await s.clone().text());
    const last = (await chatOf(x.tc)).turns.at(-1);
    assert.match(last.text, /^Live play isn’t available yet/);
    await settle(g.id);
    assert.equal(await turnsOf(g.id), before, `no build for "${text}"`);
  }
  // Without Oomba Live for this teacher: the plain line, no Brain Board.
  config.liveClassroom = false;
  try {
    standIn((p, i) => (i === 0 ? uses('changeGame', { game: 'last' }) : 'ok'));
    await say(x, 'Turn this into a live class game', page);
    const t2 = (await lastBot(x.tc)).text;
    assert.equal(t2, tFor('en')('js.companion-build.reply.noLive', { title: 'Fruit Market Subtraction' }));
  } finally { config.liveClassroom = true; }
  // A game that can be live (the arcade side on: a game on the kit's terms) is not blocked: the words go to its Builder.
  config.arcade = true;
  try { assert.equal(await CB.liveHidden(g.id), false); } finally { config.arcade = false; }
});

test('1. what counts as a live request (and what never does)', () => {
  for (const s of ['Make it a live activity', 'make this a live class game please', 'Turn it into a live game', 'Can we host it live?', 'add a multiplayer mode', 'Make this a live class game with Oomba Live', 'Let us play it together']) assert.equal(CB.asksLive(s), true, s);
  for (const s of ['Add a level about where penguins live', 'Give the player 3 lives', 'Make the numbers bigger', 'Add a timer', 'deliver the fruit faster']) assert.equal(CB.asksLive(s), false, s);
  for (const c of CODES) {
    const t = tFor(c);
    assert.equal(CB.asksLive(t('js.studio.liveLine.make')), true, `${c}: Studio's button`);
    assert.equal(CB.asksLive(t('live.entry.studioAskText')), true, `${c}: Studio's live message`);
  }
});

test('1. the screening classifier: live play is not chat; real chat between players is still refused', async () => {
  // The classifier's own instructions now say what chat is, and that playing together live is not it.
  assert.match(SC.CLASSIFIER_SYSTEM, /chat between players \(chat\): players sending each other words, messages, voice or free text/);
  assert.match(SC.CLASSIFIER_SYSTEM, /"make it a live game"/);
  assert.match(SC.CLASSIFIER_SYSTEM, /playing together is not chat/);
  // The live site's case: the word rules never refused it; the model did (category chat). Now the app's own live words
  // are not refused for chat, in every language, while every other category still is.
  assert.equal(SC.prefilter('Make it a live activity'), null); assert.equal(SC.mockClassify('Make it a live activity'), null);
  screenOf = () => 'chat';
  for (const c of CODES) {
    for (const k of ['js.studio.liveLine.make', 'live.entry.studioAskText']) {
      const r = await SC.screenInput(tFor(c)(k), { model: true });
      assert.equal(r.ok, true, `${c} ${k}: ${JSON.stringify(r)}`);
    }
  }
  screenOf = () => 'violence';
  assert.equal((await SC.screenInput('Make it a live activity', { model: true })).ok, false, 'another category from the model still refuses');
  // Real chat is refused as before (and "chat between players" now by the word rules too).
  screenOf = () => 'chat';
  assert.equal((await SC.screenInput('Let the players send each other notes during the game', { model: true })).category, 'chat');
  screenOf = () => null;
  for (const s of ['Make it a live activity with chat between players', 'players can chat with each other', 'add a chat room', 'chat with other players online']) {
    const r = await SC.screenInput(s, { model: true });
    assert.equal(r.ok, false, s); assert.equal(r.category, 'chat', s);
  }
  // Harmless words near "message" stay allowed.
  assert.equal(SC.prefilter('add a message between levels'), null);
});

test('2. a build the safety check stopped is over: the card ends, and the next answer is told nothing is building', async () => {
  const x = await world();
  const { g } = await built(x);
  const page = { type: 'game', gameId: g.id };
  // The Builder's screening refuses this change (the fake model classifier says chat).
  screenOf = text => (/notes to each other/.test(text) ? 'chat' : null);
  standIn((p, i) => (i === 0 ? uses('changeGame', { game: 'last' }) : 'Sending that to the Builder.'));
  await say(x, 'Let players pass notes to each other', page);
  await settle(g.id);
  const turn = (await chatOf(x.tc)).turns.filter(t => t.note && (t.note.jobs || []).some(j => j.mode === 'change')).at(-1);
  const job = turn.note.jobs[0];
  assert.match(turn.text, /Version 2 is building/, 'the chat\'s own words when it was sent');
  assert.equal(job.state, 'done'); assert.equal(job.game.why, 'refused'); assert.equal(job.game.versionId, undefined);
  assert.match(job.game.say, /safety check stopped that message/);
  assert.equal((await games.listVersions(g.id)).length, 1, 'nothing built');
  const view = await (await get(`/api/companion/build/${g.id}`, x.tc)).json();
  assert.equal(view.busy, false); assert.equal(view.rows, null, 'no live rows: the card is over');
  // The next message asks for something else: the AI reads that the build is over and that nothing is building.
  seen.length = 0;
  standIn(() => 'Here is a word list.');
  await say(x, 'Find me a subtraction word list', page);
  const params = seen[0];
  const words = params.messages.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
  assert.match(words, /Version 2 is building on the card below[\s\S]*\[App note, how it stands now: "Fruit Market Subtraction": that build is over: the Builder's safety check stopped that message, so nothing was built\. No new version; nothing is building for it now\.\]/);
  assert.match(params.system, /Building right now: nothing\. Every build in this chat is over/);
  assert.doesNotMatch(params.system, /Building right now: version/);
});

test('2. how a card stands, for the AI', () => {
  assert.equal(CB.jobsNote({ jobs: [{ kind: 'game', title: 'A', state: 'queued', base: 1 }] }), '\n[App note, how it stands now: "A": still building (version 2).]');
  assert.match(CB.jobsNote({ jobs: [{ kind: 'game', title: 'A', state: 'done', game: { versionId: 'v', number: 2 } }] }), /that build is over; it made version 2/);
  assert.match(CB.jobsNote({ jobs: [{ kind: 'game', title: 'A', state: 'failed' }] }), /stopped before it made anything/);
  assert.match(CB.jobsNote({ jobs: [{ kind: 'game', title: 'A', state: 'done', game: { why: 'nothing' } }] }), /saved nothing/);
  assert.equal(CB.jobsNote({ jobs: [{ kind: 'lesson', title: 'L', state: 'queued' }] }), '');
  assert.equal(CB.jobsNote(null), '');
});

test('3. "I\'ll just describe it" (Classroom activity): "My new activity", no saved starter, not listed until built; its first build is Version 1', async () => {
  const x = await world();
  const r = await post('/api/studio/new', { describe: 'activity' }, x.tc);
  assert.equal(r.status, 200, await r.clone().text());
  const { id } = await r.json();
  const g = await games.getGame(id);
  assert.equal(g.title, 'My new activity', 'named as every new game is (it was "Classroom activity")');
  assert.equal(g.current_version_id, null, 'no starter saved as a version'); assert.equal((await games.listVersions(id)).length, 0);
  assert.deepEqual((await loadChat(id)).state.start, { kind: 'activity', chat: true });
  // A teacher's Build list is My library's (docs/decisions.md "My library: no All my lessons row, drag into collections
  // (29 Nov)").
  const list = await (await get('/tools?view=library&type=games', x.tc)).text();
  assert.doesNotMatch(list, new RegExp(`data-id="${id}"`), 'not a draft on /build until something is built');
  assert.doesNotMatch(list, /Classroom activity/);
  // The first message (typed in Studio, or by the chat docked there) builds an activity on the canvas starter, as a
  // draft: one version, Version 1.
  const { html } = await templateHtml('canvas');
  const title = /<title>[^<]*<\/title>/.exec(html)[0];
  script.push([edit(title, '<title>Fraction Pizza</title>', 'Fraction Pizza for grade 5')], [{ type: 'text', text: 'Your game is ready!' }]);
  autotest.hooks.raw = async () => good();
  const s = await runner.submit({ user: x.teacher, game: g, text: 'A game about adding fractions with pizza slices for grade 5' });
  assert.ok(s.job, JSON.stringify(s.body));
  await runner.idle(id);
  const vs = await games.listVersions(id);
  assert.deepEqual(vs.map(v => v.number), [1], 'Version 1, the game made for them (no starter version before it)');
  const v1 = await games.getVersion(vs[0].id);
  assert.match(v1.html, /oomba-canvas/, 'built on the canvas');
  assert.match(v1.html, /<title>Fraction Pizza<\/title>/);
  assert.equal((await loadChat(id)).state.canvas, true);
  const first = (await loadChat(id)).messages.find(m => m.role === 'user');
  assert.equal(first.text, 'A game about adding fractions with pizza slices for grade 5', 'the teacher\'s words, as they are');
  assert.match(await (await get('/tools?view=library&type=games', x.tc)).text(), new RegExp(`data-id="${id}"`), 'listed once built');
  // The other doors are as before: an empty arcade-style game, and the canvas template itself (Studio's own starters).
  const plain = await (await post('/api/studio/new', {}, x.tc)).json();
  assert.equal((await games.getGame(plain.id)).title, 'My new activity'); assert.equal((await loadChat(plain.id)).state.start, undefined);
  // In the teacher's language.
  const de = await post('/api/studio/new?lang=de', { describe: 'activity' }, `${x.tc}; brb_lang=de`);
  assert.equal((await games.getGame((await de.json()).id)).title, 'Meine neue Aktivität');
});

test('strings: the new words in the 12 full locales, translated, no em dashes', () => {
  const FULL = ['en', 'ar', 'de', 'es', 'fr', 'he', 'it', 'ja', 'nl', 'pt', 'ru', 'zh-Hant'];
  const en = tFor('en');
  for (const c of FULL) {
    const t = tFor(c);
    for (const k of ['js.companion-build.reply.noLive', 'js.companion-build.reply.noLiveBoard', 'js.companion-build.say.studentsAssign']) {
      assert.ok(t.own(k), `${c}: ${k}`);
      const v = t(k, { title: 'X' });
      assert.doesNotMatch(v, /—/, `${c}: ${k}`);
      if (c !== 'en') assert.notEqual(v, en(k, { title: 'X' }), `${c}: ${k} is translated`);
      if (k !== 'js.companion-build.say.studentsAssign') assert.match(v, /X/, `${c}: ${k} names the game`);
    }
    assert.match(t('js.companion-build.reply.noLiveBoard', { title: 'X' }), /Oomba Live/, c);
    assert.match(t('js.companion-build.reply.noLiveBoard', { title: 'X' }), new RegExp(t('live.mode.board')), `${c}: Brain Board by its own name`);
  }
});
