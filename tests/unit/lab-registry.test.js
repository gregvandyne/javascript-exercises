// Every Science and Math Lab activity, checked against what the pilot playthrough (5 Dec 2026) had to fix, so a new
// activity in a wave can't repeat it (docs/plans/science-and-math-lab.md "Lessons from the pilot"). The activity is
// listed once (labkit/activities.json and its activity.json, read by labkit/registry.js); this walks every one.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { LABS, COLLECTION_SLUGS } = await import('../../labkit/registry.js');
const { LAB_ACTIVITIES, LEARNING, SHELF_INFO, HUBS } = await import('../../server/learn.js');
const { GAMES_META } = await import('../../server/services/companion-games.js');
const { GAMES: TTS } = await import('../../server/services/tts-lines.js');
const LS = await import('../../server/services/lab-starts.js');
const CO = await import('../../server/services/companion.js');
const { tFor } = await import('../../server/i18n/index.js');
const { SEED_GAMES } = await import('../../scripts/seed.js');
const t = tFor('en');
const en = JSON.parse(fs.readFileSync('server/i18n/locales/en.json', 'utf8'));
const STANDARD = /^(?:[K\d]\.[A-Z]+\.[A-Z]\.\d+|\d-[A-Z]+\d-\d|MS-[A-Z]+\d-\d|HS-[A-Z]+\d-\d|HS[A-Z]-[A-Z]+\.[A-Z]\.\d+)$/;

test('one list: every activity folder is in a collection, once, and Learn, the Hub and the chat read the same list', () => {
  const folders = fs.readdirSync('labkit/activities', { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  const listed = Object.values(COLLECTION_SLUGS).flat();
  assert.deepEqual([...listed].sort(), folders, 'labkit/activities.json lists every folder');
  assert.equal(new Set(listed).size, listed.length, 'each once');
  assert.deepEqual(LAB_ACTIVITIES, COLLECTION_SLUGS);
  assert.deepEqual(HUBS.find(h => h.slug === 'science').games, COLLECTION_SLUGS.science);
  assert.deepEqual(HUBS.find(h => h.slug === 'math-lab').games, COLLECTION_SLUGS['math-lab']);
});

for (const l of LABS) {
  test(`${l.slug}: its facts, its seed, Learn, the chat, read aloud and Start at agree`, () => {
    const seed = JSON.parse(fs.readFileSync(`seed-games/${l.slug}.json`, 'utf8'));
    const tags = seed.tags.split(',');
    // activity.json: every field the registry needs
    for (const k of ['emoji', 'short', 'aloud']) assert.ok(typeof l[k] === 'string' && l[k].length > 1, `${l.slug}: ${k}`);
    for (const k of ['teaches', 'search', 'standards']) assert.ok(Array.isArray(l[k]) && l[k].length, `${l.slug}: ${k}`);
    assert.ok(l.about.topics.length >= 4 && l.about.goals.length >= 4, `${l.slug}: About has topics and goals`);
    // the standards are real ids and every one is in the seed's tags (the chat names standards only from these)
    for (const s of l.standards) { assert.match(s, STANDARD, `${l.slug}: ${s} is a standard id`); assert.ok(tags.includes(s), `${l.slug}: ${s} in its tags`); }
    // its own icon on cards and To do (never a generic game pad)
    assert.equal(seed.icon, l.emoji, `${l.slug}: the seed's icon is its emoji`);
    assert.notEqual(l.emoji, '🎮');
    // Hub search and "More like this" work by topic words: the subject and several topics in the tags, every grade
    assert.ok(tags.includes(l.subject === 'math' ? 'math' : 'science'), `${l.slug}: its subject is a tag`);
    assert.ok(tags.filter(x => !/^grade /.test(x) && !STANDARD.test(x)).length >= 5, `${l.slug}: at least five topic tags`);
    for (let g = l.grades[0]; g <= l.grades[1]; g++) assert.ok(tags.includes(`grade ${g}`), `${l.slug}: grade ${g} tag`);
    // Start at: its screens and challenges are in the seed (labkit/build.mjs), at least six challenges, "Challenge" not "Level"
    assert.ok(seed.lab.screens.length >= 1 && seed.lab.challenges.length >= 6, `${l.slug}: screens and six challenges or more`);
    const starts = LS.startChoices(t, { slug: l.slug, source: 'seed' });
    assert.equal(starts.length, 2 + seed.lab.screens.length + seed.lab.challenges.length, `${l.slug}: Start at lists them all`);
    assert.ok(starts.every(c => !/\bLevel\b/.test(c.label)), `${l.slug}: challenges, never levels`);
    // depth parity: a depth.json whose screens are the activity's own
    const depth = JSON.parse(fs.readFileSync(`labkit/activities/${l.slug}/depth.json`, 'utf8'));
    assert.deepEqual(depth.screens.map(s => s.id), seed.lab.screens.map(s => s.id), `${l.slug}: depth.json has every screen`);
    for (const s of depth.screens) assert.ok(s.items.length >= 2, `${l.slug}: ${s.id} lists what it has`);
    assert.ok(Array.isArray(depth.leftOut) && depth.leftOut.every(x => x.item && x.why), `${l.slug}: anything left out has a reason`);
    // Learn: its card's words, shelf and structured data
    assert.ok(en.learn.games[l.key], `${l.slug}: learn.games.${l.key} in en.json`);
    assert.deepEqual(LEARNING[l.slug].teaches, l.teaches);
    assert.deepEqual([SHELF_INFO[l.slug].from, SHELF_INFO[l.slug].to], l.grades);
    // the chat: searched, with its standards; named in LAB_LINE; read aloud by the rule
    const m = GAMES_META.find(x => x.slug === l.slug);
    assert.ok(m, `${l.slug}: in GAMES_META`);
    assert.deepEqual(m.standards, l.standards);
    assert.equal(`${m.grades[0]}-${m.grades[1]}`, seed.about.grades);
    assert.ok(CO.LAB_LINE.includes(`${l.title}, grades ${l.gradesText}`), `${l.slug}: in LAB_LINE`);
    assert.ok(TTS[l.slug] && TTS[l.slug].spoken.test('lead') && TTS[l.slug].spoken.test('goal.1'), `${l.slug}: reads its lead and goals aloud`);
    // seeded, with its cover, share picture and tests
    assert.ok(SEED_GAMES.includes(l.slug), `${l.slug}: in scripts/seed.js SEED_GAMES`);
    assert.ok(fs.existsSync(`public/covers/${l.slug}.jpg`) && fs.existsSync(`public/og/${l.slug}.jpg`), `${l.slug}: a cover and a share picture`);
    assert.ok(fs.existsSync(`scripts/covers/${l.slug}.recipe.js`), `${l.slug}: a cover recipe`);
    assert.ok(fs.existsSync(`tests/unit/labkit-${l.slug}.test.js`), `${l.slug}: a browser playthrough test`);
  });
}
