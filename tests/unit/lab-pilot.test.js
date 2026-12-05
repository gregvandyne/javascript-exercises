// The Science and Math Lab pilot playthrough (5 Dec 2026): what a teacher and the chat got wrong, fixed.
//   - Start at (services/lab-starts.js): a lab activity's screens and challenges from its seed, as lesson step options.
//   - Assign after a handout to some students widens that same assignment (never a refusal, never twice).
//   - The chat: searchGames gives a lab activity's about and every standard; who has an assignment (a count).
//   - GAMES_META agrees with each lab activity's seed about (grades, minutes, standards).
//   - "More like this" puts the activities that share tags first.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { createUser } = await import('../../server/auth.js');
const { q } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const F = await import('../../server/services/game-folders.js');
const LS = await import('../../server/services/lab-starts.js');
const CO = await import('../../server/services/companion.js');
const { GAMES_META } = await import('../../server/services/companion-games.js');
const { LAB_ACTIVITIES } = await import('../../server/learn.js');
const { tFor } = await import('../../server/i18n/index.js');
const t = tFor('en');

const owner = await createUser({ username: 'LabOwner', password: 'owner-pass-12345', role: 'admin' });
/** An official activity with this slug and these tags (published, public, as the seed makes them). */
async function official(slug, title, tags) {
  const g = await games.createGame(owner.id, { title, category: 'learning' });
  const v = await games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: owner.id, safetyStatus: 'pass' });
  await q.run("UPDATE games SET status='published', visibility='public', source='seed', slug=?, tags=?, published_version_id=? WHERE id=?", slug, tags, v.id, g.id);
  return await games.getGame(g.id);
}
const SPRING = await official('spring-street', 'Spring Street', JSON.parse(fs.readFileSync('seed-games/spring-street.json', 'utf8')).tags);

test('Start at: the whole activity, each screen, all the challenges and each challenge, as the shell reads them', () => {
  const c = LS.startChoices(t, SPRING);
  assert.deepEqual(c.slice(0, 8).map(x => [x.value, x.label, x.opts]), [
    ['', 'The whole activity', ''],
    ['screen:intro', 'Intro screen', 'chapter=intro&lock=1'],
    ['screen:forces', 'Forces screen', 'chapter=forces&lock=1'],
    ['screen:energy', 'Energy screen', 'chapter=energy&lock=1'],
    ['screen:lab', 'Lab screen', 'chapter=lab&lock=1'],
    ['screen:stretch', 'Stretch screen', 'chapter=stretch&lock=1'],
    ['screen:teams', 'Teams screen', 'chapter=teams&lock=1'],
    ['challenges', 'All the challenges', 'chapter=challenge&lock=1'],
  ]);
  const levels = JSON.parse(fs.readFileSync('seed-games/spring-street.json', 'utf8')).lab.challenges.length;
  assert.deepEqual(c.slice(8).map(x => x.value), Array.from({ length: levels }, (_, i) => `challenge:${i + 1}`));
  assert.equal(c[9].label, 'Challenge 2: Mystery crate');
  assert.deepEqual(LS.startOf(t, SPRING, 'challenge:2'), { opts: 'chapter=challenge&level=2&lock=1', title: 'Spring Street: Challenge 2: Mystery crate' });
  assert.deepEqual(LS.startOf(t, SPRING, ''), { opts: '', title: '' });
  assert.equal(LS.startOf(t, SPRING, 'challenge:99'), null);
  assert.equal(LS.startOf(t, SPRING, 'chapter=intro'), null, 'only its own choices');
  assert.deepEqual(LS.startChoices(t, { slug: 'spring-street', source: 'user' }), [], 'only the official activity');
  assert.deepEqual(LS.startChoices(t, { slug: 'sum-racer', source: 'seed' }), [], 'only a lab activity');
});

test('Assign after a handout to one student widens it to the whole class (once); a part of the activity is its own', async () => {
  const boss = await createUser({ username: 'LabBoss', password: 'secret12345', role: 'admin' });
  const school = (await S.createSchool(boss, { name: 'Lab Middle' })).school;
  const teacher = await (await import('../../server/auth.js')).getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms Lab', role: 'teacher' })).user.id);
  const cls = (await S.createClass(boss, school.id, { name: '8 Science', teacherId: teacher.id })).class;
  const kids = [];
  for (const n of ['Ada One', 'Ben Two', 'Cy Three']) { const k = (await S.createSchoolAccount(teacher, school.id, { rosterName: n })).user; await S.addToClass(teacher, cls.id, k.id); kids.push(k); }
  const pickedOf = async clId => (await q.all('SELECT user_id FROM class_lesson_students WHERE class_lesson_id=?', clId)).map(r => r.user_id).sort();

  const one = await F.assignGame(teacher, cls.id, SPRING.id, { students: [kids[0].id] });
  assert.equal(one.ok, true);
  // the chat hears it is one student's, not the class's
  const ctx = { page: { classId: cls.id }, names: [] };
  assert.deepEqual((await CO.classAssignedFor(teacher, ctx, ['spring-street'])).map(x => x.who), ['only 1 student, not the whole class']);
  const more = await F.assignGame(teacher, cls.id, SPRING.id, { students: [kids[0].id, kids[1].id] });
  assert.equal(more.ok, true); assert.equal(more.widened, true); assert.equal(more.classLesson.id, one.classLesson.id, 'the same assignment');
  assert.deepEqual(await pickedOf(one.classLesson.id), [kids[0].id, kids[1].id].sort());
  assert.equal((await F.assignGame(teacher, cls.id, SPRING.id, { students: [kids[1].id] })).code, 'alreadyAssigned', 'everyone picked has it');
  const all = await F.assignGame(teacher, cls.id, SPRING.id, {});
  assert.equal(all.ok, true); assert.equal(all.classLesson.id, one.classLesson.id);
  assert.deepEqual(await pickedOf(one.classLesson.id), [], 'the whole class now');
  assert.deepEqual((await CO.classAssignedFor(teacher, ctx, ['spring-street'])).map(x => x.who), ['the whole class']);
  assert.equal((await F.assignGame(teacher, cls.id, SPRING.id, {})).code, 'alreadyAssigned');
  // Challenge 2 alone is its own assignment, named after it
  const part = LS.startOf(t, SPRING, 'challenge:2');
  const two = await F.assignGame(teacher, cls.id, SPRING.id, { options: part.opts, title: part.title });
  assert.equal(two.ok, true); assert.notEqual(two.classLesson.id, one.classLesson.id);
  assert.equal((await q.get('SELECT s.options FROM lesson_steps s JOIN class_lessons cl ON cl.lesson_id=s.lesson_id WHERE cl.id=?', two.classLesson.id)).options, 'chapter=challenge&level=2&lock=1');
});

test('the chat: a lab activity comes with its about and every standard; the prompt says to name standards only from it', async () => {
  const hit = (await CO.searchGames({ topic: 'springs forces', grade: '8' })).find(x => x.id === 'spring-street');
  assert.ok(hit, 'found by topic');
  assert.deepEqual(hit.standards, ['MS-PS2-2', 'MS-PS3-1', 'MS-PS3-2', 'MS-PS3-5', 'HS-PS2-1', 'HS-PS3-1', 'HS-PS3-2']);
  assert.ok(hit.about.goals.length >= 3 && hit.about.topics.includes('Forces and balance'));
  assert.match(hit.lab, /challenges/);
  assert.deepEqual(CO.labAbout('sum-racer'), {}, 'nothing for any other activity');
  assert.match(CO.LAB_LINE, /never from memory/);
  assert.match(CO.LAB_LINE, /howTo lab-activity/);
});

test('GAMES_META agrees with each lab activity\'s seed about: grades, minutes and every standard in its tags', () => {
  for (const slug of Object.values(LAB_ACTIVITIES).flat()) {
    const seed = JSON.parse(fs.readFileSync(`seed-games/${slug}.json`, 'utf8')), m = GAMES_META.find(x => x.slug === slug);
    assert.ok(m, `${slug} is in GAMES_META`);
    assert.equal(`${m.grades[0]}-${m.grades[1]}`, seed.about.grades, `${slug} grades`);
    assert.equal(m.minutes, seed.about.minutes, `${slug} minutes`);
    const tags = seed.tags.split(',');
    for (const s of m.standards) assert.ok(tags.includes(s), `${slug}: ${s} in its tags`);
    assert.ok(seed.lab && seed.lab.screens.length && seed.lab.challenges.length, `${slug}: the seed's lab`);
  }
});

test('More like this: activities that share tags come first', async () => {
  await official('pop-quiz-a', 'Pop Quiz A', 'words,spelling,grade 2');
  await official('ramp-roll', 'Ramp Roll', 'science,physics,forces,energy,grade 7');
  await q.run('UPDATE games SET plays=500 WHERE slug=?', 'pop-quiz-a');
  const more = await games.similar(null, SPRING, 2);
  assert.equal(more[0].slug, 'ramp-roll');
});
