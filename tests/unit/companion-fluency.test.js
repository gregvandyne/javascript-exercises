// The Oomba chat writes reading fluency passages (services/companion-fluency.js, services/companion.js makeFluencyPassage;
// docs/decisions.md "Reading fluency: the chat writes passages (2 Dec 2026)"). The chat's AI and the writer are
// stand-ins (services/companion.js hooks.create, services/companion-fluency.js hooks.create):
//   - offered only while READING_FLUENCY is on, to a class teacher or school admin: never with the flag off, never to an
//     aide alone, a sub (no account), a student; off, nothing in the chat names it;
//   - a student's name never reaches the writer, the passage, its title or the AI's tool result ("for Maya");
//   - the level is measured from the text (readability, levelsOf), never the writer's claim; more than one level group
//     off is written once more with guidance; still off, saved at its measured level and said so on the card;
//   - saved as the teacher's own passage (source 'oomba', owner only): another teacher never sees, opens, edits or removes
//     it, and the page opens it picked (?passage=) or in the editor (&edit=1) for its owner only.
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
const RF = await import('../../server/services/reading-fluency.js');
const ST = await import('../../server/services/reading-fluency-starters.js');
const FL = await import('../../server/services/companion-fluency.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const AIDES = await import('../../server/services/homeroom-aides.js');

let server, base;
test.before(async () => { server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { CO.hooks.create = null; FL.hooks.create = null; config.readingFluency = false; server.close(); });
test.beforeEach(() => { RL._reset(); config.readingFluency = true; });

const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const call = who => async (p, { method, body } = {}) => {
  const headers = { cookie: await cookieFor(who.id) };
  if (body !== undefined) { headers['content-type'] = 'application/json'; headers['sec-fetch-site'] = 'same-origin'; }
  const r = await fetch(base + p, { method: method || (body !== undefined ? 'POST' : 'GET'), headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json };
};
const pageData = text => { const m = /<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(text); return m ? JSON.parse(m[1]) : null; };

const boss = await createUser({ username: 'FlwBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Passage Oak' })).school;
const staff = async (name, role = 'teacher') => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role })).user.id);
const teacher = await staff('Tara Writer');
const other = await staff('Olly Other');
await S.createClass(boss, oak.id, { name: '2W', grade: '2', teacherId: other.id });
const aide = await staff('Ada Helper');
const cls = (await S.createClass(boss, oak.id, { name: '2R', grade: '2', teacherId: teacher.id })).class;
const kid = async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return u; };
const maya = await kid('Maya Quill');
await kid('Ziggy Pemberly');
{
  const r = await AIDES.addStaff(teacher, await S.getClass(cls.id), aide.id);
  if (!r.ok) await qa.run("INSERT INTO homeroom_aides(id, class_id, user_id, status, invited_by, created_at, joined_at, expires_at) VALUES ('flaide',?,?,'active',?,?,?,?)", cls.id, aide.id, teacher.id, Date.now(), Date.now(), Date.now() + 864e5);
}
const tc = await cookieFor(teacher.id);
config.manipulativesUsers = [...(config.manipulativesUsers || []), teacher.username.toLowerCase()];   // the chat (a tester)

// Texts with known measured levels: a starter at Guided Reading K (grade 2), an easy one (G) and a hard one (Z).
const K_TEXT = ST.currentStarters().find(s => s.levels.fp === 'K' && !/Maya|Quill|Ziggy/.test(s.text)).text;
const EASY = 'Ben has a small green garden. He plants seeds in the soft dirt. Every morning he gives the seeds some water. The sun shines on the garden. Soon little leaves pop up. Ben is proud of his plants. He shows his mom the first red tomato. They pick it together and smile. It tastes sweet and good.';
const HARD = 'Scientists have discovered that octopuses possess remarkable intelligence, solving complicated puzzles and recognizing individual people. Their flexible bodies allow them to squeeze through astonishingly narrow openings, escaping predators and investigating unfamiliar environments with considerable curiosity. Researchers continue examining these extraordinary creatures carefully, documenting complicated behaviors that demonstrate sophisticated problem solving abilities across numerous laboratory experiments.';

/** The writer: answers in turn (each { title, text, ...extra }), keeping every prompt it was sent. */
function writer(...answers) {
  const calls = [];
  FL.hooks.create = async params => { calls.push(JSON.parse(JSON.stringify(params))); const a = answers[Math.min(calls.length - 1, answers.length - 1)]; return { model: params.model, usage: { input_tokens: 5, output_tokens: 5 }, content: [{ type: 'text', text: JSON.stringify(a) }] }; };
  return calls;
}
/** The chat's AI: calls makeFluencyPassage with input, then says reply. */
function chatAi(input, reply = 'Here is your new passage.') {
  const calls = [];
  CO.hooks.create = async params => {
    calls.push(JSON.parse(JSON.stringify(params)));
    const last = params.messages.at(-1), after = Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result');
    const base0 = { model: params.model, usage: { input_tokens: 5, output_tokens: 5 } };
    if (after) return { ...base0, stop_reason: 'end_turn', content: [{ type: 'text', text: reply }] };
    return { ...base0, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu${calls.length}`, name: 'makeFluencyPassage', input }] };
  };
  return calls;
}
const say = async text => { const r = await fetch(`${base}/api/companion/chat`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: tc, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ text, page: { type: 'teach' } }) }); assert.equal(r.status, 200, await r.clone().text()); await C.allSettled(); };
const lastBot = async () => (await (await fetch(`${base}/api/companion/chat`, { headers: { cookie: tc } })).json()).chat.turns.filter(t => t.role === 'oomba').at(-1);
const lastResult = calls => { for (let i = calls.length - 1; i >= 0; i--) { const m = calls[i].messages.at(-1); if (Array.isArray(m.content) && m.content[0] && m.content[0].type === 'tool_result') return JSON.parse(m.content[0].content); } return null; };
const offered = async u => (await CO.toolsFor({ type: 'teach' }, u)).some(x => x.name === 'makeFluencyPassage');

test('offered only with READING_FLUENCY on, to a class teacher or school admin; never named otherwise', async () => {
  config.readingFluency = false;
  assert.equal(await offered(teacher), false, 'flag off: not offered');
  assert.ok(!(await CO.explainFor(teacher)).includes('makeFluencyPassage') && !(await CO.explainFor(teacher)).includes('Reading fluency'));
  assert.equal((await FL.writePassage(teacher, { grade: '2' })).why, 'notAllowed');
  config.readingFluency = true;
  assert.equal(await offered(teacher), true, 'a class teacher');
  assert.match(await CO.explainFor(teacher), /makeFluencyPassage/);
  const admin = await staff('Sue Admin', 'admin');
  assert.equal(await offered(admin), true, 'a school admin');
  // an aide alone (staff with no class of their own), a sub (no account), a student, a kid, the site admin: never
  for (const who of [aide, null, maya, await createUser({ username: 'FlwKid', password: 'secret123' }), boss]) {
    assert.equal(await offered(who), false, who ? who.username : 'a sub');
    assert.equal(await FL.mayWrite(who), false);
    assert.equal((await FL.writePassage(who, { grade: '2' })).why, 'notAllowed');
    if (who) assert.ok(!(await CO.explainFor(who)).includes('makeFluencyPassage'));
  }
});

test('the chat writes a passage at the level asked, measured from the text, saved as the teacher\'s own; the card', async () => {
  const w = writer({ title: 'Naughty Pup', text: K_TEXT, level: 'Z' });
  const calls = chatAi({ level: 'K', topic: 'a naughty dog', genre: 'fiction' });
  await say('Write me a new level K passage about a naughty dog');
  assert.equal(w.length, 1, 'right the first time: one write');
  const r = lastResult(calls);
  assert.equal(r.made, true); assert.equal(r.off, false); assert.equal(r.level, 'K'); assert.equal(r.scale, 'fp');
  const bot = await lastBot();
  const m = bot.note.made;
  assert.equal(m.kind, 'passage');
  assert.equal(m.href, `/teach/reading-fluency?passage=${m.id}`); assert.equal(m.editHref, `/teach/reading-fluency?passage=${m.id}&edit=1`);
  assert.match(m.levelText, /Passage level \(Guided Reading \(F&P\)\): K \(an estimate\)/);
  assert.match(m.wordsText, /\d+ words/); assert.ok(m.preview.length > 20 && m.preview.length < 220);
  assert.equal(m.offText, undefined);
  assert.deepEqual(bot.verify, { ok: true, landed: 1, notLanded: [] });
  // the row: the teacher's own, source oomba, levels from the text (never the writer's "Z")
  const row = await qa.get('SELECT * FROM reading_passages WHERE id=?', m.id);
  assert.equal(row.owner_id, teacher.id); assert.equal(row.source, 'oomba'); assert.equal(row.body, RF.tidyText(K_TEXT)); assert.equal(row.title, 'Naughty Pup');
  const lv = JSON.parse(row.levels);
  assert.deepEqual({ grade: lv.grade, fp: lv.fp, lexile: lv.lexile }, { grade: ST.levelsOf(K_TEXT).grade, fp: 'K', lexile: ST.levelsOf(K_TEXT).lexile });
  // in the teacher's passage list, grouped by its level like any own passage
  const list = await call(teacher)('/api/reading-fluency/passages');
  assert.ok(list.json.passages.some(p => p.id === m.id && p.levels.fp === 'K' && p.source === 'oomba'));
  // the writer was told the level, the length and the kind; the system prompt names no student
  assert.match(w[0].messages[0].content, /grade 2/); assert.match(w[0].messages[0].content, /fiction/); assert.match(w[0].messages[0].content, /about \d+ words/);
  assert.doesNotMatch(JSON.stringify(w[0]), /Maya|Quill|Ziggy|Tara|2R|Passage Oak/);
});

test('names: a student\'s name never reaches the writer, the passage, its title or the AI', async () => {
  // the chat already holds "Maya Quill" back as a placeholder; the AI passes it on in the topic
  const w = writer({ title: 'Maya and the Dinosaur', text: `Maya Quill went to see a dinosaur. ${K_TEXT}` }, { title: 'The Big Dinosaur Day', text: K_TEXT });
  const calls = chatAi({ grade: '2', topic: 'dinosaurs for [student 1]' });
  await say('Write a grade 2 passage about dinosaurs for Maya Quill');
  assert.doesNotMatch(JSON.stringify(calls[0].messages), /Maya|Quill/, 'the chat\'s AI never had the name');
  for (const c of w) {
    const p = c.messages[0].content;
    assert.match(p, /Topic: dinosaurs\./); assert.doesNotMatch(p, /Maya|Quill|\[student|for\s*\./);
  }
  assert.equal(w.length, 2, 'the passage with a student\'s name was written again');
  const bot = await lastBot();
  assert.equal(bot.note.made.title, 'The Big Dinosaur Day');
  const row = await qa.get('SELECT * FROM reading_passages WHERE id=?', bot.note.made.id);
  assert.doesNotMatch(`${row.title} ${row.body}`, /Maya|Quill/);
  assert.doesNotMatch(JSON.stringify(lastResult(calls)), /Maya|Quill/);
  // a topic that is only "for" a name is no topic at all; a title with a student's name loses it
  assert.equal(FL.cleanTopic('for [student 2]', []), '');
  assert.equal(FL.cleanTopic('frogs for Maya Quill', [{ name: 'maya quill' }, { name: 'maya', part: true }]), 'frogs');
  // both tries name a student: nothing is saved
  const before = (await qa.get("SELECT COUNT(*) n FROM reading_passages WHERE owner_id=? AND source='oomba'", teacher.id)).n;
  writer({ title: 'Ziggy', text: `Ziggy Pemberly ran. ${K_TEXT}` });
  const r = await FL.writePassage(teacher, { grade: '2' });
  assert.equal(r.ok, false);
  assert.equal((await qa.get("SELECT COUNT(*) n FROM reading_passages WHERE owner_id=? AND source='oomba'", teacher.id)).n, before);
});

test('the level is measured, not trusted: off by more than one level, written once more; still off, saved at its level and said so', async () => {
  // too hard, then right: two writes, the second told to use shorter sentences and simpler words
  let w = writer({ title: 'Octopus Minds', text: HARD, level: 'K' }, { title: 'Naughty Pup', text: K_TEXT });
  let r = await FL.writePassage(teacher, { level: 'K' });
  assert.equal(r.ok, true); assert.equal(w.length, 2);
  assert.match(w[1].messages[0].content, /harder than asked\. Use shorter sentences/);
  assert.equal(r.plan.level, 'K'); assert.equal(r.plan.off, false); assert.equal(r.plan.text, RF.tidyText(K_TEXT));
  // too easy, then too hard: never more than two writes; the closer one (G is 4 levels from K, Z far more) is kept
  w = writer({ title: 'Ben\'s Garden', text: EASY }, { title: 'Octopus Minds', text: HARD });
  r = await FL.writePassage(teacher, { level: 'K' });
  assert.equal(w.length, 2); assert.match(w[1].messages[0].content, /easier than asked\. Use longer sentences/);
  assert.equal(r.plan.off, true); assert.equal(r.plan.level, ST.levelsOf(EASY).fp); assert.equal(r.plan.title, 'Ben\'s Garden');
  // through the chat: saved at the measured level, the card and the AI say so
  writer({ title: 'Octopus Minds', text: HARD, level: 'K' });
  const calls = chatAi({ level: 'K' });
  await say('Write a level K passage about octopuses');
  const res = lastResult(calls);
  assert.equal(res.made, true); assert.equal(res.off, true); assert.equal(res.level, 'Z'); assert.match(res.note, /measured level/);
  const m = (await lastBot()).note.made;
  assert.match(m.offText, /You asked for K \(Guided Reading \(F&P\)\)\. The text measured Z, so it is saved at Z\./);
  assert.equal(JSON.parse((await qa.get('SELECT levels FROM reading_passages WHERE id=?', m.id)).levels).fp, 'Z');
  // a level on another scale, or a grade: the target on that scale
  assert.deepEqual(FL.targetOf({ level: '650L' }, 'fp'), { scale: 'lexile', level: '650L', grade: 3 });
  assert.deepEqual(FL.targetOf({ level: '28' }, 'fp'), { scale: 'dra', level: '28', grade: 2.8 });
  assert.deepEqual(FL.targetOf({ grade: '3' }, 'fp'), { scale: 'fp', level: 'N', grade: 3 });
  assert.equal(FL.targetOf({ topic: 'frogs' }, 'fp'), null);
  assert.equal((await FL.writePassage(teacher, { topic: 'frogs' })).why, 'target', 'no level or grade: the chat asks');
  assert.equal(FL.groupsApart('fp', 'K', 'L'), 1); assert.equal(FL.groupsApart('lexile', '600L', '750L'), 1);
});

test('the text is checked: no digits, no dashes, whole sentences; an unsafe topic or passage is never saved', async () => {
  assert.equal(FL.tidy('Sam ran — fast. Then–he sat.'), 'Sam ran, fast. Then, he sat.');
  assert.equal(FL.problemOf(`${K_TEXT} He had 3 bones.`, 79, []), 'digits');
  assert.equal(FL.problemOf(K_TEXT.replace(/[.!?]["”’')]*$/, ' and then'), 79, []), 'sentence');
  assert.equal(FL.problemOf('Sam ran.', 79, []), 'length');
  // digits the first time: written again
  const w = writer({ title: 'Bones', text: `${K_TEXT} He had 3 bones.` }, { title: 'Naughty Pup', text: K_TEXT });
  const r = await FL.writePassage(teacher, { level: 'K' });
  assert.equal(r.ok, true); assert.equal(w.length, 2); assert.match(w[1].messages[0].content, /no digits/);
  // the safety screen: a topic it stops never reaches the writer; a passage it stops is never saved
  FL.hooks.screen = async text => ({ ok: !/scary/.test(text) });
  try {
    const w2 = writer({ title: 'Fine', text: K_TEXT });
    assert.equal((await FL.writePassage(teacher, { level: 'K', topic: 'a scary night' })).why, 'unsafe');
    assert.equal(w2.length, 0, 'the writer was never asked');
    writer({ title: 'Night', text: `${K_TEXT} It was scary.` });
    assert.equal((await FL.writePassage(teacher, { level: 'K' })).why, 'unsafe');
  } finally { FL.hooks.screen = null; }
  // the AI resting: nothing written
  FL.hooks.create = null;
  assert.equal((await FL.writePassage(teacher, { level: 'K' })).why, 'resting');
});

test('private: another teacher never sees, opens, edits or removes it; the page opens it picked, or in the editor, for its owner only', async () => {
  writer({ title: 'Naughty Pup', text: K_TEXT });
  const r = await FL.writePassage(teacher, { level: 'K' });
  const made = await FL.savePlan(teacher, r.plan, x => x);
  const id = made.id;
  const o = call(other);
  assert.ok(!(await o('/api/reading-fluency/passages')).json.passages.some(p => p.id === id), 'not in another teacher\'s list');
  assert.ok(!(await o('/api/reading-fluency/starters')).json.starters.some(p => p.id === id), 'never a starter');
  assert.equal((await o(`/api/reading-fluency/passages/${id}`, { method: 'PATCH', body: { title: 'Mine now' } })).status, 404);
  assert.equal((await o(`/api/reading-fluency/passages/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await o(`/api/reading-fluency/passages/${id}/level`, { body: {} })).status, 404);
  const op = await o(`/teach/reading-fluency?passage=${id}&edit=1`);
  assert.equal(op.status, 200);
  const od = pageData(op.text);
  assert.equal(od.pick.passageId, undefined); assert.ok(!op.text.includes('Naughty Pup'), 'its title is nowhere on their page');
  assert.ok(!od.passages.some(p => p.id === id));
  // the owner: Open in Reading fluency picks it; Edit opens it in the editor
  const mine = pageData((await call(teacher)(`/teach/reading-fluency?passage=${id}`)).text);
  assert.equal(mine.pick.passageId, id); assert.equal(mine.pick.edit, false);
  assert.equal(pageData((await call(teacher)(`/teach/reading-fluency?passage=${id}&edit=1`)).text).pick.edit, true);
  // editable and removable like any own passage
  assert.equal((await call(teacher)(`/api/reading-fluency/passages/${id}`, { method: 'PATCH', body: { title: 'Pup Day' } })).json.passage.title, 'Pup Day');
  assert.equal((await call(teacher)(`/api/reading-fluency/passages/${id}`, { method: 'DELETE' })).status, 200);
  assert.ok(!(await RF.passagesOf(teacher)).some(p => p.id === id));
});
