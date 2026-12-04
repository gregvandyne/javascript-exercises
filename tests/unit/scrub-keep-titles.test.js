// The owner's rule (29 Nov): a student's name that is part of the teacher's class or school name stays in that name when
// it goes to the AI ("Smoke Test Class" with a student called Smoke reached the AI as "[student] Test Class"). The name
// on its own is still taken out, and a class or school named exactly as a student is not kept (lesson.js withKeep).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const H = await import('./_companion-actions-harness.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const { scrub, namesFrom, withKeep, wholeNames, studentNames } = await import('../../server/builder/lesson.js');
await H.boot();

test('a student\'s name inside a class or school name stays; on its own it is still taken out', () => {
  const names = withKeep(namesFrom(['Smoke Student', 'Rose']), ['Smoke Test Class', 'Smoke Academy']);
  assert.equal(scrub('Your class, Smoke Test Class, has 1 student. Smoke did well.', names).text,
    'Your class, Smoke Test Class, has 1 student. [student] did well.');
  assert.equal(scrub('smoke  test class', names).text, 'smoke  test class', 'any case and spacing');
  assert.equal(scrub('Smoke Academy: Smoke Student', names).text, 'Smoke Academy: [student]');
  assert.equal(scrub('Smoke Test Classes', names).text, '[student] Test Classes', 'only the whole class name');
  assert.equal(scrub('Smoke Test Class', wholeNames(names), { contacts: false }).text, 'Smoke Test Class', 'titles keep it too');
  assert.equal(scrub('Smoke Test Class: Smoke', names, { token: () => '[student 1]' }).text, 'Smoke Test Class: [student 1]', 'the chat\'s numbered placeholders');
});

test('a class or school named exactly as a student is not kept', () => {
  const names = withKeep(namesFrom(['Rose Smith']), ['Rose', 'Rose Smith', 'Rose Class']);
  assert.deepEqual(names.keep, ['Rose Class']);
  assert.equal(scrub('Rose and Rose Smith in Rose Class', names).text, '[student] and [student] in Rose Class');
});

test('studentNames keeps the teacher\'s class and school names, and the chat sends them whole', async () => {
  const x = await H.world();
  const admin = { id: x.admin.id };
  for (const rosterName of ['Rory Owls', 'Chat Brown']) {
    const kid = (await S.createSchoolAccount(admin, x.s.id, { rosterName, grade: '3' })).user;
    await S.addToClass(admin, x.A.id, kid.id, 'student');
  }
  const keep = (await studentNames(x.teacher)).keep;
  assert.ok(keep.includes('Room 12 Owls') && keep.includes(x.s.name), 'the class and the school');
  assert.equal(await CO.cleanText(x.teacher, `Room 12 Owls at ${x.s.name}: Rory Owls and Chat`), `Room 12 Owls at ${x.s.name}: [student] and [student]`);
  const calls = H.standIn(() => 'OK.');
  await H.say(x, 'How is Room 12 Owls doing? Rory needs help.', { type: 'teach' });
  const sent = H.sentToAi(calls);
  assert.match(sent, /How is Room 12 Owls doing\? \[student \d+\] needs help\./);
  assert.ok(!sent.includes('Rory'), 'the student\'s own name never');
});
