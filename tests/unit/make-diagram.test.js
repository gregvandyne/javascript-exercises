// Diagrams from the Oomba chat (services/make-diagram.js, makeDiagram; docs/decisions.md "Chat: makeDiagram (4 Dec
// 2026)"): every type the chat may draw has an example that cleans and draws; malformed data goes back to the model with
// what to fix; the drawing is in the teacher's slides brand and its alt text says its numbers; in the chat the tool is
// offered to a teacher with the chat, makes one card per answer (the drawing, its alt, its downloads), is never offered
// to assign, and the system prompt and a how-to name it.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const RL = await import('../../server/services/ratelimit.js');
const S = await import('../../server/services/schools.js');
const MD = await import('../../server/services/make-diagram.js');
const T = await import('../../server/services/deck-theme.js');
const B = await import('../../server/services/brands.js');
const H = await import('../../server/services/companion-help.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');

// ------------------------------------------------------------------------------------------------- the drawing
test('every type the chat may draw: its example cleans and draws, with alt text that says more than the label', () => {
  assert.equal(MD.KIND_NAMES.length, 14);
  for (const k of MD.KIND_NAMES) {
    const r = MD.makeDiagram(MD.KINDS[k].example);
    assert.equal(r.ok, true, k);
    assert.equal(r.diagram.type, k);
    assert.match(r.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="\d+" /, k);
    assert.ok(r.alt.startsWith(r.diagram.label.replace(/[.:;,\s]+$/, '')), `${k}: the alt starts with the label`);
    assert.ok(r.alt.length > r.diagram.label.length + 10, `${k}: and says the drawing's data (${r.alt})`);
    assert.ok(MD.TOOL.description.includes(JSON.stringify(MD.KINDS[k].example)), `${k}: its example is in the tool's description`);
  }
  assert.deepEqual(MD.TOOL.input_schema.properties.type.enum, MD.KIND_NAMES);
});

test('the numbers drawn are the numbers given; the alt says them in words', () => {
  const r = MD.makeDiagram({ type: 'numberline', label: 'Hops from 8', min: 0, max: 20, marks: [{ at: 0, label: '0' }, { at: 8, label: '8' }, { at: 20, label: '20' }], hops: [{ from: 8, to: 11, label: '+3' }] });
  assert.match(r.svg, />8<\/text>/); assert.match(r.svg, />\+3<\/text>/);
  assert.equal(r.alt, 'Hops from 8. A number line from 0 to 20, marked 0, 8 and 20. A hop of +3 from 8 to 11.');
  const bars = MD.makeDiagram({ type: 'bars', label: 'A third', rows: [{ label: '12', parts: [{ w: 1 / 3, label: '4' }, { w: 2 / 3, label: '?', unknown: true }] }] });
  assert.match(bars.alt, /4 and unknown/);
});

test('malformed data goes back with what to fix: an unknown type, no label, a value out of range', () => {
  assert.match(MD.makeDiagram({ type: 'photo', label: 'A cat' }).error, /type must be one of: numberline, bars/);
  assert.match(MD.makeDiagram({ type: 'array', rows: 3, cols: 4 }).error, /label is required/);
  const bad = MD.makeDiagram({ type: 'array', label: 'Too big', rows: 30, cols: 4 });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /could not be drawn[\s\S]*"type":"array"/, 'with the example to follow');
  assert.equal(MD.makeDiagram({ type: 'fraction', label: 'More shaded than cut', rows: [{ label: '5/4', cuts: 4, shaded: 5 }] }).ok, false);
  assert.equal(MD.makeDiagram(null).ok, false);
  assert.equal(MD.makeDiagram(['numberline']).ok, false);
});

test('in the slides brand: the site\'s green becomes the theme\'s; text is escaped', () => {
  const ex = MD.KINDS.numberline.example;
  assert.match(MD.makeDiagram(ex).svg, /#1F9D63/i, 'no theme: the site\'s own green');
  const th = T.themeFor({ preset: 'playful', colors: ['#7A1FA2'] });
  const out = MD.makeDiagram(ex, { theme: th }).svg;
  assert.doesNotMatch(out, /#1F9D63/i);
  assert.match(out, new RegExp(`#${th.diagram.accent}`));
  const r = MD.makeDiagram({ type: 'table', label: 'Tags <b>', head: ['<i>', 'x&y'], rows: [['<s>', '2']] });
  assert.equal(r.ok, true);
  assert.doesNotMatch(r.svg, /<i>|<s>|<b>/, 'no markup from the data reaches the drawing');
});

// ------------------------------------------------------------------------------------------------- in the chat
let server, base;
test.before(async () => { server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { CO.hooks.create = null; server.close(); });
test.beforeEach(() => { RL._reset(); });

const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const boss = await createUser({ username: 'DiaBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Diagram Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Dee Drawer', role: 'teacher' })).user.id);
await S.createClass(boss, oak.id, { name: '4D', grade: '4', teacherId: teacher.id });
const tc = await cookieFor(teacher.id);
config.manipulativesUsers = [...(config.manipulativesUsers || []), teacher.username.toLowerCase()];   // the chat (a tester)

/** The chat's AI: calls makeDiagram with each input in turn (one per model turn), then says reply. */
function chatAi(inputs, reply = 'Here is your diagram.') {
  const calls = [];
  let n = 0;
  CO.hooks.create = async params => {
    calls.push(JSON.parse(JSON.stringify(params)));
    const base0 = { model: params.model, usage: { input_tokens: 5, output_tokens: 5 } };
    if (n >= inputs.length) return { ...base0, stop_reason: 'end_turn', content: [{ type: 'text', text: reply }] };
    const input = inputs[n++];
    return { ...base0, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu${calls.length}`, name: 'makeDiagram', input }] };
  };
  return calls;
}
const say = async text => { const r = await fetch(`${base}/api/companion/chat`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: tc, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ text, page: { type: 'teach' } }) }); assert.equal(r.status, 200, await r.clone().text()); await C.allSettled(); };
const lastBot = async () => (await (await fetch(`${base}/api/companion/chat`, { headers: { cookie: tc } })).json()).chat.turns.filter(t => t.role === 'oomba').at(-1);
const results = calls => calls.flatMap(c => { const m = c.messages.at(-1); return Array.isArray(m.content) ? m.content.filter(x => x.type === 'tool_result').map(x => JSON.parse(x.content)) : []; });

test('offered to a teacher with the chat; named in the system prompt, explainOomba and a how-to', async () => {
  assert.ok((await CO.toolsFor({ type: 'teach' }, teacher)).some(x => x.name === 'makeDiagram'));
  assert.ok(!(await CO.toolsFor({ type: 'teach' }, null)).some(x => x.name === 'makeDiagram'), 'nobody signed in: not offered');
  const calls = chatAi([]);
  await say('hello');
  const sys = JSON.stringify(calls[0].system);
  assert.ok(sys.includes('call makeDiagram'), 'the system prompt names it');
  assert.ok((await CO.explainFor(teacher)).includes(CO.DIAGRAM_LINE));
  assert.ok((await H.tasksFor(teacher)).includes('diagrams'));
  assert.ok((await H.tasksFor(teacher)).includes('slides-brand'));
});

test('a diagram: one card with the drawing, its alt, its downloads\' data, in the teacher\'s brand; never offered to assign', async () => {
  await B.saveOwnBrand(teacher, { preset: 'chalkboard' });
  const calls = chatAi([MD.KINDS.fraction.example]);
  await say('fraction bars for 1/2, 2/4 and 4/8');
  const [res] = results(calls);
  assert.equal(res.made, true); assert.equal(res.type, 'fraction');
  assert.match(res.note, /Download PNG, Download SVG and Download as PowerPoint/);
  const bot = await lastBot();
  const m = bot.note.made;
  assert.equal(m.kind, 'diagram'); assert.equal(m.title, 'Equivalent fractions');
  assert.match(m.svg, /^<svg /); assert.match(m.alt, /a bar cut into 8 equal parts, 4 shaded/);
  assert.equal(m.theme.id, 'chalkboard', 'drawn in the teacher\'s slides brand');
  assert.match(m.svg, new RegExp(`#${m.theme.diagram.panel}`));
  assert.deepEqual(bot.verify, { ok: true, landed: 1, notLanded: [] });
  // The next answer is told what was shown: a diagram, not something to assign.
  const next = chatAi([]);
  await say('thanks');
  assert.match(JSON.stringify(next[0].messages), /diagram \\"Equivalent fractions\\" that you drew \(a picture to download; it is never assigned\)/);
  await B.clearOwnBrand(teacher);
});

test('malformed data goes back to the model, which fixes it; one diagram per answer', async () => {
  let calls = chatAi([{ type: 'array', label: 'Too many rows', rows: 40, cols: 3 }, { type: 'array', label: '4 rows of 3', rows: 4, cols: 3 }]);
  await say('an array of 4 rows of 3');
  let rs = results(calls);
  assert.equal(rs[0].made, false); assert.match(rs[0].error, /could not be drawn/);
  assert.equal(rs[1].made, true);
  assert.equal((await lastBot()).note.made.title, '4 rows of 3');
  calls = chatAi([MD.KINDS.array.example, MD.KINDS.tally.example]);
  await say('two diagrams please');
  rs = results(calls);
  assert.equal(rs[0].made, true);
  assert.match(rs[1].error, /One thing made per answer/);
});
