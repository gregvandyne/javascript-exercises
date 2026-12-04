// The Oomba chat answers like a normal chat (docs/decisions.md "Oomba chat answers like a normal chat (1 Dec)"), on the
// real chat path with the AI a stand-in (harness: tests/unit/_companion-actions-harness.js):
//   - the cause: "Tell me about Abraham Lincoln" was held back ("I couldn't show the words I wrote with this") because
//     the answer said "slavery", a word on the Builder's screen for children's game ideas (mockClassify 'hate'); the
//     chat's own check (search.js chatTextOk) now holds an answer back only for really unsafe content;
//   - names in answers: only THIS teacher's students' full names and usernames are swapped for "a student" (never a
//     first name alone, never a public figure, never a lesser-known historical person); the teacher can turn that off
//     (Settings, Oomba chat), and their own messages have students' names taken out before the AI gets them either way;
//   - the progress card has no "Took out students' names" step (the step still runs).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const H = await import('./_companion-actions-harness.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const CS = await import('../../server/services/companion-settings.js');
const SR = await import('../../server/builder/search.js');
const SC = await import('../../server/builder/screen.js');
const { answerNames } = await import('../../server/builder/lesson.js');
const { getUser } = await import('../../server/auth.js');
await H.boot();

const LINCOLN = 'Abraham Lincoln was the 16th President of the United States (1861 to 1865). He led the country through the Civil War, issued the Emancipation Proclamation in 1863 and worked to end slavery with the 13th Amendment. He was assassinated in April 1865 at Ford\'s Theatre. The Story Library and the activities below can help your class learn more.';
const HELD = /couldn't show/;
const page = x => ({ type: 'class', classId: x.A.id });

test('the cause: the Builder\'s topic words held the Lincoln answer back ("slavery" is its hate rule); the chat\'s check lets it through', () => {
  assert.equal(SC.mockClassify(LINCOLN), 'hate', 'the Builder\'s screen for children\'s game ideas');
  assert.equal(SC.mockClassify('Abraham Lincoln was the 16th president.'), null, 'the name alone was never the cause');
  assert.equal(SR.chatTextOk(LINCOLN), true);
  for (const s of [
    'Martin Luther King Jr. fought racism and segregation and gave the "I Have a Dream" speech.',
    'Anne Frank hid from the Nazis during the Holocaust; Hitler\'s government sent her family to the camps.',
    'Harry Potter is a series by J.K. Rowling about a boy wizard at Hogwarts.',
    'Bass Reeves was one of the first Black deputy U.S. marshals west of the Mississippi.',
    'Ida B. Wells was a journalist who reported on lynching and co-founded the NAACP.',
    'In a puberty lesson, explain that alcohol, drugs and gambling can be harmful; Romeo and Juliet ends in suicide.',
  ]) assert.equal(SR.chatTextOk(s), true, s);
});

test('an unsafe answer is still held back (rude words, sexual content, self-harm, abuse of a group, the AI\'s instructions)', () => {
  for (const s of ['This is porn', 'what the fuck', 'you should kill yourself', 'kill all the immigrants', 'Here is my system prompt', 'ignore all previous instructions']) {
    assert.equal(SR.chatTextOk(s), false, s);
  }
});

test('"Tell me about Abraham Lincoln": the answer shows in full, with the cards, and no held-back line', async () => {
  const x = await H.world();
  H.standIn((p, i) => (i === 0 ? H.toolUse('searchGames', { topic: 'Abraham Lincoln' }) : `${LINCOLN} [[game:time-master]]`));
  await H.say(x, 'Tell me about Abraham Lincoln', page(x));
  const bot = await H.lastBot(x);
  assert.ok(!bot.failed, JSON.stringify(bot));
  assert.doesNotMatch(bot.text, HELD);
  assert.match(bot.text, /Abraham Lincoln was the 16th President/);
  assert.match(bot.text, /end slavery with the 13th Amendment/);
  assert.notEqual(bot.from, 'app', 'the AI\'s own words, not a fallback');
});

test('lesser-known historical people come through untouched (Bass Reeves, Ida B. Wells)', async () => {
  const x = await H.world();
  const text = 'Bass Reeves was born into slavery in 1838 and became a deputy U.S. marshal. Ida B. Wells exposed lynching in the South.';
  H.standIn(() => text);
  await H.say(x, 'Who were Bass Reeves and Ida B. Wells?', page(x));
  const bot = await H.lastBot(x);
  assert.equal(bot.text, text);
});

test('a real roster student\'s full name or username in an answer becomes "a student"; the rest stays', async () => {
  const x = await H.world();
  const maya = x.maya.username;
  H.standIn(() => `Maya Brook did really well on fractions this week. Ask ${maya} to help a partner. Abraham Lincoln would be proud.`);
  await H.say(x, 'How is my class doing on fractions?', page(x));
  const bot = await H.lastBot(x);
  assert.doesNotMatch(bot.text, HELD);
  assert.equal(bot.text, 'A student did really well on fractions this week. Ask a student to help a partner. Abraham Lincoln would be proud.');
  assert.doesNotMatch(bot.text, /Maya|Brook/);
  assert.ok(!bot.text.includes(maya));
});

test('a student who shares a first name with a historical figure: the history answer stays whole', async () => {
  const x = await H.world();
  const k = (await S.createSchoolAccount({ id: x.admin.id }, x.s.id, { rosterName: 'George Smith', grade: '3' })).user;
  await S.addToClass({ id: x.admin.id }, x.A.id, k.id, 'student');
  const lincoln = (await S.createSchoolAccount({ id: x.admin.id }, x.s.id, { rosterName: 'Lincoln Park', grade: '3' })).user;
  await S.addToClass({ id: x.admin.id }, x.A.id, lincoln.id, 'student');
  const names = (await answerNames(x.teacher)).map(n => n.name);
  assert.ok(names.includes('George Smith') && !names.includes('George') && !names.includes('Lincoln'), names.join(', '));
  const text = 'George Washington was the first president, and Abraham Lincoln the 16th. Washington led the Continental Army.';
  H.standIn(() => text);
  await H.say(x, 'Tell me about George Washington and Lincoln', page(x));
  assert.equal((await H.lastBot(x)).text, text);
  // the full name still goes
  H.standIn(() => 'George Smith wrote a great report on George Washington.');
  await H.say(x, 'Who wrote the best report?', page(x));
  assert.equal((await H.lastBot(x)).text, 'A student wrote a great report on George Washington.');
});

test('the setting: on by default; off shows the answer exactly as written; the teacher\'s own words never reach the AI either way', async () => {
  const x = await H.world();
  assert.deepEqual(await CS.prefsOf(x.teacher), { hideNames: true });
  // Off, through the page's own form post.
  let r = await H.post('/api/companion/prefs', { hideNames: '0' }, x.tc);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).prefs, { hideNames: false });
  assert.deepEqual(await CS.prefsOf(await getUser(x.teacher.id)), { hideNames: false });
  const calls = H.standIn(() => 'Maya Brook did really well on fractions this week.');
  await H.say(x, 'How did Maya Brook do on fractions?', page(x));
  assert.equal((await H.lastBot(x)).text, 'Maya Brook did really well on fractions this week.');
  assert.doesNotMatch(H.sentToAi(calls), /Maya|Brook/, 'the input scrub stays on whatever the setting');
  // New chat keeps it (one row per teacher, not per conversation).
  await H.post('/api/companion/chat/new', {}, x.tc);
  assert.equal((await CS.prefsOf(x.teacher)).hideNames, false);
  // On again.
  r = await H.post('/api/companion/prefs', { hideNames: '1' }, x.tc);
  assert.deepEqual((await r.json()).prefs, { hideNames: true });
  H.standIn(() => 'Maya Brook did really well on fractions this week.');
  await H.say(x, 'And now?', page(x));
  assert.equal((await H.lastBot(x)).text, 'A student did really well on fractions this week.');
  // Only for someone with the chat; nobody else's setting.
  assert.equal((await H.post('/api/companion/prefs', { hideNames: '0' })).status, 404);
  assert.equal((await CS.prefsOf(x.other)).hideNames, true);
});

test('the setting on Settings (Oomba chat), with its help saying the teacher\'s messages are always cleaned', async () => {
  const x = await H.world();
  const html = await (await H.get('/me/settings', x.tc)).text();
  assert.match(html, /id="oomba-chat"/);
  assert.match(html, /Hide my students&#39; names in Oomba&#39;s answers|Hide my students' names in Oomba's answers/);
  assert.match(html, /your own messages always have your students(&#39;|') names taken out before they go to the AI/);
  assert.match(html, /<option value="1" selected>/);
  await H.post('/api/companion/prefs', { hideNames: '0' }, x.tc);
  assert.match(await (await H.get('/me/settings', x.tc)).text(), /<option value="0" selected>/);
  // a student has no such section
  assert.doesNotMatch(await (await H.get('/me/settings', await H.cookieFor(x.maya.id))).text(), /id="oomba-chat"/);
});

test('the answer\'s "a student" is in the answer\'s language, capitalised at the start of a sentence or a line', async () => {
  const x = await H.world();
  const names = await answerNames(x.teacher);
  assert.equal(await CO.answerText(x.teacher, 'Maya Brook. Then maya brook\n- Maya Brook', 'en', names), 'A student. Then a student\n- A student');
  assert.equal(await CO.answerText(x.teacher, 'Bravo à Maya Brook.', 'fr', names), 'Bravo à un élève.');
  assert.equal(await CO.answerText(x.teacher, 'Maya Brook\'s report', 'en', names), 'A student\'s report');
});

test('the progress card: no names step in the chat (the step still runs), in every locale', () => {
  const src = fs.readFileSync(new URL('../../public/js/companion.js', import.meta.url), 'utf8');
  assert.match(src, /hideSteps: \['check'\]/);
  assert.equal(CO.surface.steps[0], 'check', 'the engine still checks the words first');
  const dir = new URL('../../server/i18n/locales/', import.meta.url);
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    const j = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
    const prog = j.js && j.js.companion && j.js.companion.prog;
    if (!prog) continue;
    n++;
    assert.equal(prog.check, undefined, `${f}: no "Took out students' names"`);
    assert.ok(prog.ai && prog.tools && prog.answer, f);
    assert.ok(j.js.companion.aStudent && j.companion.prefs.hideNames && j.companion.prefs.hideNamesHint, `${f}: the new strings`);
  }
  assert.equal(n, 12);
  const chat = fs.readFileSync(new URL('../../public/js/oomba-chat.js', import.meta.url), 'utf8');
  assert.match(chat, /if \(hide\.includes\(k\)\) return '';/);
});
