// Slides from the Oomba chat (services/companion-deck.js, makeDeck; docs/decisions.md "Chat: makeDeck (4 Dec 2026)"):
// the tool's description is written from the decks' layouts and limits; a valid deck is saved as the teacher's own (source
// chat) and its card has the first slides drawn in the teacher's slides brand, Open, Edit and the PowerPoint address; a
// deck over a limit goes back to the model in words and saves nothing; a student's name or placeholder saves nothing;
// one thing made per answer; offered only to a teacher with the chat (the Teacher plan); named in the system prompt,
// explainOomba and a how-to.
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
const DF = await import('../../server/services/deck-format.js');
const DK = await import('../../server/services/companion-deck.js');
const MD = await import('../../server/services/make-diagram.js');
const B = await import('../../server/services/brands.js');
const H = await import('../../server/services/companion-help.js');
const CO = await import('../../server/services/companion.js');
const CS = await import('../../server/services/companion-settings.js');
const C = await import('../../server/services/oomba-chat.js');
const { FRACTIONS } = await import('./_deck-fixture.js');

// ------------------------------------------------------------------------------------------------- the tool
test('the description and schema are written from the layouts and their limits', () => {
  const d = DK.TOOL.description;
  assert.equal(DK.TOOL.name, 'makeDeck');
  assert.deepEqual(DK.TOOL.input_schema.properties.slides.items.properties.layout.enum, DF.LAYOUT_IDS);
  assert.equal(DK.TOOL.input_schema.properties.slides.maxItems, DF.MAX_SLIDES);
  for (const id of DF.LAYOUT_IDS) {
    assert.ok(DK.LAYOUT_USE[id], `${id}: what it is for`);
    const line = d.split('\n').find(l => l.startsWith(`- ${id}: `));
    assert.ok(line, `${id}: a line`);
    const L = DF.LAYOUTS[id];
    for (const [k, n] of Object.entries(L.fields)) assert.ok(line.includes(`${k} (text, up to ${n} characters`), `${id}.${k}`);
    for (const [k, [min, max, each]] of Object.entries(L.lists || {})) assert.ok(line.includes(`${k} (a list of ${min} to ${max} items, each up to ${each} characters`), `${id}.${k}`);
    assert.equal((line.match(/required/g) || []).length, L.need.length, `${id}: its required fields`);
    for (const k of L.need) assert.ok(line.includes(`${k} (`), `${id}.${k}`);
  }
  for (const k of MD.KIND_NAMES) assert.ok(d.includes(k), k);
  assert.ok(!d.includes('—'));
});

test('checkDeck: a valid deck cleans; a problem says which slide and field; a name or placeholder never passes', () => {
  assert.equal(DK.checkDeck(FRACTIONS).ok, true);
  const long = structuredClone(FRACTIONS); long.slides[1].text = 'x'.repeat(300);
  assert.equal(DK.checkDeck(long).error, 'Slide 2 (text): this is too long for the slide: at most 220 characters. Fix it and call makeDeck again with the whole deck. Nothing was saved.');
  const ph = structuredClone(FRACTIONS); ph.slides[4].prompt = 'Help [student 1] multiply.';
  assert.match(DK.checkDeck(ph).error, /never name a student/);
  const nm = structuredClone(FRACTIONS); nm.slides[0].notes = 'Ask Zebulon first.';
  assert.match(DK.checkDeck(nm, [{ name: 'Zebulon' }]).error, /never name a student/);
});

// ------------------------------------------------------------------------------------------------- in the chat
let server, base;
test.before(async () => { server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { CO.hooks.create = null; server.close(); });
test.beforeEach(() => { RL._reset(); });

const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const boss = await createUser({ username: 'DeckBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Deck Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Fran Fractions', role: 'teacher' })).user.id);
const other = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Nell Noplan', role: 'teacher' })).user.id);
await S.createClass(boss, oak.id, { name: '5F', grade: '5', teacherId: teacher.id });
const tc = await cookieFor(teacher.id);
config.manipulativesUsers = [...(config.manipulativesUsers || []), teacher.username.toLowerCase()];   // the chat (a tester)
const decksOf = async u => await qa.all('SELECT id, title, source FROM teacher_decks WHERE owner_id=? ORDER BY created_at', u.id);

/** The chat's AI: calls makeDeck with each input in turn (one per model turn), then says reply. */
function chatAi(inputs, reply = 'Here are your slides.') {
  const calls = [];
  let n = 0;
  CO.hooks.create = async params => {
    calls.push(JSON.parse(JSON.stringify(params)));
    const base0 = { model: params.model, usage: { input_tokens: 5, output_tokens: 5 } };
    if (n >= inputs.length) return { ...base0, stop_reason: 'end_turn', content: [{ type: 'text', text: reply }] };
    const [name, input] = Array.isArray(inputs[n]) ? inputs[n] : ['makeDeck', inputs[n]];
    n++;
    return { ...base0, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu${calls.length}`, name, input }] };
  };
  return calls;
}
const say = async text => { const r = await fetch(`${base}/api/companion/chat`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: tc, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ text, page: { type: 'teach' } }) }); assert.equal(r.status, 200, await r.clone().text()); await C.allSettled(); };
const lastBot = async () => (await (await fetch(`${base}/api/companion/chat`, { headers: { cookie: tc } })).json()).chat.turns.filter(t => t.role === 'oomba').at(-1);
const results = calls => calls.flatMap(c => { const m = c.messages.at(-1); return Array.isArray(m.content) ? m.content.filter(x => x.type === 'tool_result').map(x => JSON.parse(x.content)) : []; });

test('Teacher plan only: offered and named for a teacher with the chat, never for one without it', async () => {
  assert.equal(await CS.companionFor(teacher), true);
  assert.equal(await CS.companionFor(other), false, 'this teacher has no chat');
  assert.ok((await CO.toolsFor({ type: 'teach' }, teacher)).some(x => x.name === 'makeDeck'));
  assert.ok(!(await CO.toolsFor({ type: 'teach' }, other)).some(x => x.name === 'makeDeck'), 'no Teacher plan: not offered');
  assert.ok(!(await CO.toolsFor({ type: 'teach' }, null)).some(x => x.name === 'makeDeck'), 'nobody signed in: not offered');
  assert.ok((await CO.explainFor(teacher)).includes(CO.DECK_LINE));
  assert.ok(!(await CO.explainFor(other)).includes(CO.DECK_LINE));
  const calls = chatAi([]);
  await say('hello');
  const sys = JSON.stringify(calls[0].system);
  assert.ok(sys.includes('call makeDeck'), 'the system prompt names it');
  assert.ok(sys.includes('Never say you cannot make slides or a PowerPoint'));
  assert.ok((await H.tasksFor(teacher)).includes('make-slides'));
  // and the chat itself refuses a teacher without it: nothing is made
  const r = await fetch(`${base}/api/companion/chat`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: await cookieFor(other.id), 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ text: 'slides on fractions', page: { type: 'teach' } }) });
  assert.notEqual(r.status, 200);
  assert.deepEqual(await decksOf(other), []);
});

test('a valid deck is saved as the teacher\'s own, and its card has the first slides in the brand, Open, Edit and PowerPoint', async () => {
  await B.saveOwnBrand(teacher, { preset: 'chalkboard' });
  const calls = chatAi([FRACTIONS]);
  await say('Build me a PowerPoint for multiplying fractions. A step by step guide for this.');
  const [res] = results(calls);
  assert.equal(res.made, true); assert.equal(res.slides, 9); assert.equal(res.title, 'Multiplying fractions');
  assert.match(res.note, /Open, Edit, Download as PowerPoint and Open in Hub/);
  const [row] = await decksOf(teacher);
  assert.equal(row.source, 'chat'); assert.equal(row.title, 'Multiplying fractions');
  const bot = await lastBot();
  const m = bot.note.made;
  assert.equal(m.kind, 'deck'); assert.equal(m.id, row.id); assert.equal(m.n, 9);
  assert.equal(m.href, `/decks/${row.id}`); assert.equal(m.editHref, `/decks/${row.id}/edit`); assert.equal(m.pptx, `/api/decks/${row.id}/pptx`);
  assert.equal(m.thumbs.length, DK.THUMBS, 'the first slides, the rest counted');
  assert.match(m.thumbs[0], /class="tds tds-title[^"]*"[^>]*aria-label="Slide 1 of 9"/);
  assert.match(m.thumbs[2], /<svg /, 'the diagram slide drawn');
  const theme = (await import('../../server/services/deck-theme.js')).themeFor({ preset: 'chalkboard' });
  assert.ok(m.vars.includes(`--tds-bg:#${theme.bg}`), 'in the teacher\'s slides brand');
  assert.deepEqual(bot.verify, { ok: true, landed: 1, notLanded: [] });
  // the slideshow, the editor and the PowerPoint address are the teacher's
  for (const p of [m.href, m.editHref, m.pptx]) assert.equal((await fetch(base + p, { headers: { cookie: tc } })).status, 200, p);
  // The next answer is told what was shown: slides, never something to assign.
  const next = chatAi([]);
  await say('thanks');
  assert.match(JSON.stringify(next[0].messages), /slides \\"Multiplying fractions\\" that you made \(9 slides, saved to the teacher's My library; slides are never assigned\)/);
  await B.clearOwnBrand(teacher);
});

test('a deck over a limit goes back to the model with what to fix, saving nothing; the fixed one is saved', async () => {
  const before = (await decksOf(teacher)).length;
  const bad = structuredClone(FRACTIONS); bad.slides[3].steps = ['a', 'b', 'c', 'd', 'e', 'f'];
  const calls = chatAi([bad]);
  await say('slides on multiplying fractions');
  const [r1] = results(calls);
  assert.equal(r1.made, false);
  assert.equal(r1.error, 'Slide 4 (steps): at most 5 items fit on this slide: split it, or move some to the next slide. Fix it and call makeDeck again with the whole deck. Nothing was saved.');
  assert.equal((await decksOf(teacher)).length, before, 'nothing saved');
  assert.ok(!(await lastBot()).note.made, 'no card');
  const again = chatAi([bad, FRACTIONS]);
  await say('slides on multiplying fractions');
  const rs = results(again);
  assert.equal(rs[0].made, false); assert.equal(rs[1].made, true);
  assert.equal((await decksOf(teacher)).length, before + 1);
});

test('one thing made per answer', async () => {
  const before = (await decksOf(teacher)).length;
  let calls = chatAi([FRACTIONS, FRACTIONS]);
  await say('two decks please');
  let rs = results(calls);
  assert.equal(rs[0].made, true);
  assert.match(rs[1].error, /One thing made per answer/);
  assert.equal((await decksOf(teacher)).length, before + 1);
  calls = chatAi([['makeDiagram', MD.KINDS.fraction.example], FRACTIONS]);
  await say('a diagram and slides');
  rs = results(calls);
  assert.equal(rs[0].made, true);
  assert.match(rs[1].error, /One thing made per answer/);
  assert.equal((await decksOf(teacher)).length, before + 1, 'no second thing saved');
});
