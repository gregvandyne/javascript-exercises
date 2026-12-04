// The Oomba chat knows what students see (CLAUDE.md "Builder and chat guidance"; docs/decisions.md "Students: Home, Study
// tools, Me (30 Nov)"): the system prompt names the students' tabs, Home's parts and when each shows, Study tools'
// tools and their conditions, and the /classes, /build and /hr rules; the how-tos student-home, student-study,
// student-me and class-goal; classProgress with a student placeholder reads that student's Home for the teacher's own
// class, never a name. The AI is a stand-in (services/companion.js hooks.create) that calls the tool the question needs,
// and the test checks the guidance and the tool's result it got.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createUser, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const D = await import('../../server/services/dash.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const RL = await import('../../server/services/ratelimit.js');
const games = await import('../../server/services/games.js');
const GF = await import('../../server/services/game-folders.js');
const { qa } = await import('../../server/db.js');

test.after(() => { CO.hooks.create = null; });
test.beforeEach(() => RL._reset());
const boss = await createUser({ username: 'ViewBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'View Oak' })).school;
const t1 = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Viewer', role: 'teacher' })).user.id);
const t2 = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Mr Other', role: 'teacher' })).user.id);
config.manipulativesUsers = [...config.manipulativesUsers, t1.username.toLowerCase(), t2.username.toLowerCase()];
const mine = (await S.createClass(boss, oak.id, { name: '4V', grade: '4', teacherId: t1.id })).class;
const theirs = (await S.createClass(boss, oak.id, { name: '5X', grade: '5', teacherId: t2.id })).class;
const ava = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ava Applewood' })).user;
await S.addToClass(boss, mine.id, ava.id, 'student');
const ben = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ben Brightwater' })).user;
await S.addToClass(boss, theirs.id, ben.id, 'student');
// One assignment for Ava's class (an Oomba activity, as Assign makes it).
const g = await games.createGame(boss.id, { title: 'Word Hunt', source: 'seed', slug: 'word-hunt' });
const v = await games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: boss.id, safetyStatus: 'pass' });
await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v.id, g.id);

function standIn(script, reply = 'Okay.') {
  const calls = [];
  CO.hooks.create = async p => {
    calls.push(JSON.parse(JSON.stringify(p)));
    const afterTool = Array.isArray(p.messages.at(-1).content) && p.messages.at(-1).content.some(c => c.type === 'tool_result');
    const tc = afterTool ? null : script(p);
    if (tc) return { model: p.model, usage: {}, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu${calls.length}`, name: tc[0], input: tc[1] }] };
    return { model: p.model, usage: {}, stop_reason: 'end_turn', content: [{ type: 'text', text: reply }] };
  };
  return calls;
}
const sys = p => (Array.isArray(p.system) ? p.system.map(x => x.text || '').join('\n') : String(p.system || ''));
const userText = p => { const m = p.messages[0]; return typeof m.content === 'string' ? m.content : m.content.map(x => x.text || '').join(' '); };
const results = calls => calls.flatMap(p => p.messages.flatMap(m => (Array.isArray(m.content) ? m.content.filter(c => c.type === 'tool_result') : []))).map(c => JSON.parse(c.content));
async function ask(who, text, page = { type: 'class', classId: mine.id }) {
  const r = await CO.send(who, { text, page, lang: 'en' });
  assert.ok(r.ok, JSON.stringify(r));
  await C.allSettled();
  return (await CO.current(who)).chat;
}
const reset = async who => { await C.allSettled(); await CO.reset(who); };

test('"What does Ava see on her Home?": classProgress with her placeholder reads her To do, desk and points for the teacher\'s own class; her name never goes to the AI', async () => {
  // Assign an activity as Learn's Assign does (services/game-folders.js assignGame).
  assert.ok((await GF.assignGame(t1, mine.id, g.id)).ok);
  const calls = standIn(p => { const m = /\[student \d+\]/.exec(userText(p)); return p.messages.length === 1 && m ? ['classProgress', { student: m[0] }] : null; }, 'They have one thing to do.');
  await ask(t1, 'What does Ava Applewood see on her Home?');
  const sent = JSON.stringify(calls);
  assert.ok(!sent.includes('Ava') && !sent.includes('Applewood'), 'the name never reaches the AI');
  const r = results(calls).at(-1);
  assert.ok(r.home, JSON.stringify(r));
  assert.ok(Array.isArray(r.home.toDo));
  assert.match(r.home.myDesk, /none|greyed|open/);
  assert.match(r.note, /this class only/);
  // Another teacher's class is not theirs to read (classProgress reads only the teacher's own classes).
  await reset(t1);
  const c2 = standIn(p => (p.messages.length === 1 ? ['classProgress', { student: '[student 1]', classRef: '5X' }] : null));
  await ask(t1, 'What does Ben Brightwater see on Home?');
  const r2 = results(c2).at(-1);
  assert.ok(r2.error || r2.askedWhich || !r2.home, 'never another teacher\'s class');
  await reset(t1);
});

test('"Why can\'t my students see the Crossword?" and "Where do students join a live activity?": the prompt and the how-tos say it', async () => {
  const calls = standIn(p => (p.messages.length === 1 ? ['howTo', { task: 'student-study' }] : null), 'Here is why.');
  await ask(t1, 'Why can\'t my students see the Crossword?');
  const s = sys(calls[0]);
  assert.match(s, /students and kids have three tabs, Home, Study tools and Me/);
  assert.match(s, /Crossword, Mistake Hunt, Algebra Builder and Typing Zoo while each activity is turned on/);
  assert.match(s, /Manipulatives \(only when one of their teachers has Manipulatives\)/);
  assert.match(s, /Story Builder \(only while the Story Builder is turned on\)/);
  assert.match(s, /oomba\.ai\/hr \(always say the whole address to a teacher, never just \/hr\), takes a student who is already signed in straight to their desk/);
  const how = results(calls).at(-1);
  assert.match(how.steps.join('\n'), /Crossword, Mistake Hunt, Algebra Builder and Typing Zoo while each is turned on/);
  await reset(t1);
  const c2 = standIn(p => (p.messages.length === 1 ? ['howTo', { task: 'student-home' }] : null), 'On Home.');
  await ask(t1, 'Where do students join a live activity?');
  assert.match(sys(c2[0]), /Join a live activity \(the class's own students join a live activity from their desk, with no code, from the Join banner on Home \("Your teacher started a live activity!", shown while their class has one running\), or by typing a code here under Join a live activity on Home or through Learn's "Join an activity" door; guests have no student Home: guests and anyone outside the class use the Share link, the QR code, or the code at \/join/);
  assert.doesNotMatch(sys(c2[0]), /anyone else types/);
  const join = results(c2).at(-1).steps.find(x => /Join a live activity/.test(x));
  assert.match(join, /^\d+\. \*\*Join a live activity\*\*: your students join a live activity from their desk \(no code\), from the Join banner on their \*\*Home\*\* \(\*\*Join now\*\*\), or by typing a code under \*\*Join a live activity\*\* on \*\*Home\*\* or through Learn's \*\*Join an activity\*\* door\. Guests have no student \*\*Home\*\*: guests and anyone outside the class use the \*\*Share\*\* link, the QR code, or the code at \/join\./);
  assert.doesNotMatch(join, /[Aa]nyone else types/);
  assert.doesNotMatch(join, /don't need a code/);
  await reset(t1);
});

test('"Why is the desk greyed out?" and "How do students see the class goal?": the steps say when, and the chat can set the goal', async () => {
  const calls = standIn(p => (p.messages.length === 1 ? ['howTo', { task: 'student-home' }] : null), 'Because class is not started.');
  await ask(t1, 'Why is the desk greyed out on my students\' Home?');
  assert.match(results(calls).at(-1).steps.join('\n'), /\*\*My desk\*\*: only in a class with the Hub\. It is dark with \*\*Open my desk\*\* once you tap Start class in the class's Hub; until then it is greyed out/);
  await reset(t1);
  const c2 = standIn(p => (p.messages.length === 1 ? ['howTo', { task: 'class-goal' }] : null), 'Like this.');
  await ask(t1, 'How do students see the class goal?');
  const steps = results(c2).at(-1).steps.join('\n');
  assert.match(steps, new RegExp(`/class/${mine.id}/dashboard`));
  assert.match(steps, /\*\*Set a class goal\*\*[\s\S]*\*\*My points\*\* on their \*\*Home\*\*/);
  assert.match(sys(c2[0]), /doAction setClassGoal/);
  await reset(t1);
  // The chat sets it: doAction setClassGoal plans a card; nothing changes until Do it.
  const c3 = standIn(p => (p.messages.length === 1 ? ['doAction', { action: 'setClassGoal', params: { name: 'a pajama day', target: 30 } }] : null), 'Tap Do it.');
  await ask(t1, 'Set a class goal: a pajama day at 30 points');
  assert.equal(await D.goalView(await S.getClass(mine.id)), null, 'nothing set before the tap');
  assert.ok(results(c3).length);
  await reset(t1);
});

test('the chat dates things as the screens do: the goal\'s "since" in the school\'s time zone, a due date as its stored day', async () => {
  // 10:42 PM on Mon 30 Nov in New York is already 1 Dec in UTC: every screen says "since Mon, Nov 30".
  await S.updateSchool(boss, oak.id, { settings: { timeZone: 'America/New_York' } });
  const c = await S.getClass(mine.id);
  await D.goalAction(t1, c, { action: 'set', name: 'a pajama day', target: 30 });
  await D.restoreGoal(c, { ...(await D.goalRaw(c)), at: Date.UTC(2026, 11, 1, 3, 42) });
  await qa.run('UPDATE class_lessons SET due_at=? WHERE class_id=?', Date.UTC(2026, 11, 4), mine.id);   // due Fri 4 Dec (a stored day)
  const calls = standIn(p => { const m = /\[student \d+\]/.exec(userText(p)); return p.messages.length === 1 && m ? ['classProgress', { student: m[0] }] : null; }, 'Okay.');
  await ask(t1, 'What does Ava Applewood see on her Home?');
  const r = results(calls).at(-1);
  assert.equal(r.home.classGoal.since, 'Mon, Nov 30', 'the school\'s day as the screens write it, not UTC\'s Dec 1 and never an ISO date');
  assert.ok(r.home.toDo.every(x => x.due === '2026-12-04'), 'a due date is its own calendar day in any time zone');
  await reset(t1);
  await D.goalAction(t1, c, { action: 'clear' });
});
