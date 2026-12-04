// Teachers' words (docs/decisions.md "Teachers say lessons", then "Teachers say activities (30 Nov 2026)"): games were
// renamed "activities" everywhere on 30 Nov 2026 (live games and live lessons are "live activities"), and a teacher's
// pages, which had called a playable thing a "lesson", now say "activity" too; a multi-step lesson is a "lesson plan".
// Shared strings have a teacher variant (<key>ForTeachers, in the teacher's register) that school staff see, on the
// server and in the page's browser strings.
//   - the teacher's key pages: the teacher home, the class page, Homeroom's left panel (and its browser strings), /build
//     and the Live host page say "activity", and their visible text has no "game" (games students built and shared keep
//     theirs);
//   - a student's desk and their To do (the Class tab) say "activity", and a kid's /build builds activities;
//   - the mechanism: teacherT, the browser strings, and every teacher variant has its key in every locale.
import { reset, call, open, config, teacher, cls, mia, kid, mum, S, auth, q, games, official, qa } from './_live.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const TOOLS = await import('./_tools-plan.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const I = await import('../../server/i18n/index.js');
const { flatten } = I;

TOOLS.plansOn();
await TOOLS.givePlan(teacher.id);
const tia = await auth.getUser(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [tia.username.toLowerCase()] });
const made = async (title, slug) => {
  const g = await games.createGame(official.id, { title, icon: '🍕' });
  const v = await games.addVersion(g.id, '<!doctype html><title>x</title><p>Game</p><script>1</script>', { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=?, plays=1 WHERE id=?", v.id, slug, g.id);
  return games.getGame(g.id);
};
const pizza = await made('Fraction Pizza', 'fraction-pizza-sl');
assert.ok((await HO.handOut(tia, await S.getClass(cls.id), { gameId: pizza.id, to: { kind: 'all' } })).ok);

// What a person reads: the page without scripts and styles, tags and the site's footer, plus aria-labels, titles,
// placeholders and alt text.
const visible = html => {
  const body = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<footer[\s\S]*?<\/footer>/g, ' ');
  const attrs = [...body.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]*)"/g)].map(m => m[1]);
  return [body.replace(/<[^>]+>/g, ' '), ...attrs].join(' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
};
const strings = html => JSON.parse(/<script type="application\/json" id="i18n">([\s\S]*?)<\/script>/.exec(html)[1]).strings;
// Games a student built and shared with the class keep their word, for the teacher too.
const STUDENT_GAMES = /Activities students shared(\s+\d+\s*,\s*\d+ games?)?|From our class\s+\d+\s*,\s*\d+ games?/g;
const noGame = (text, where) => assert.doesNotMatch(text.replace(STUDENT_GAMES, ''), /\bgames?\b/i, `${where}: no "game"`);

test('a teacher\'s key pages say "activity", never "game" (and never "lesson" for an activity)', async () => {
  reset();
  // the teacher home
  const home = await call('/teach?all=1', { user: tia });   // one class: ?all=1 keeps the home (not straight to the class)
  assert.equal(home.status, 200);
  assert.match(visible(home.text), /My library/); noGame(visible(home.text), '/teach');
  // the class page (Classroom view): its Activities and Lesson plans tabs, Build new activity, Find Oomba activities
  const page = await call(`/class/${cls.id}`, { user: tia });
  const v = visible(page.text);
  for (const w of ['Build new activity', 'Find Oomba activities', 'Activities for this class', '1 item, in the order students see it']) assert.ok(v.includes(w), `class page: ${w}`);
  noGame(v, 'class page');
  // Homeroom: the left panel, and the strings its scripts show
  const hr = await call(`/class/${cls.id}/hub`, { user: tia });
  assert.equal(hr.status, 200);
  const panel = visible(hr.text.slice(hr.text.indexOf('class="hr-panel'), hr.text.indexOf('</aside>', hr.text.indexOf('class="hr-panel'))));
  for (const w of ['Tap an activity, then a desk', 'My lesson plans', 'Activities', 'Activities and lesson plans', 'Start a live activity']) assert.ok(panel.includes(w), `Homeroom panel: ${w}`);
  // (the owner named Find lessons' official games "Games", and its live ones "Live games": docs/decisions.md "Homeroom:
  // live games inside Homeroom, a simpler Find lessons"; every other word there is "lesson")
  noGame(panel.replace(/\b(Games|More games|Live games?)\b/g, ''), 'Homeroom panel');
  const js = strings(hr.text);
  assert.equal(js['js.homeroom-lessons.build'], 'Build a lesson plan');
  assert.equal(js['js.homeroom.ho.eyebrow'], 'Activity · free play');
  assert.equal(js['js.homeroom.ho.lesson'], 'Lesson plan');
  noGame(Object.entries(js).filter(([k]) => /^js\.homeroom/.test(k)).map(([, s]) => s.replace(/\{\w+\}/g, '')).join(' '), 'Homeroom browser strings (placeholders aside)');
  // Teaching tools' My library (/build for staff: docs/decisions.md "Teaching tools holds Build and My library")
  const build = await call('/tools?view=library', { user: tia });
  // My library's list names each kind of thing it holds (its Games chip, as on the class page: docs/decisions.md "One My
  // library (29 Nov)"), so the words checked are the rest of the page.
  const b = visible(build.text.replace(/<div class="ml-pane">[\s\S]*?<\/section>/, '</section>'));
  // My library is Build's list (no All my lessons: the owner, 29 Nov; docs/decisions.md "My library: no All my lessons row, drag into collections (29 Nov)").
  for (const w of ['Teaching tools', 'New activity', 'My library', 'Find Oomba activities']) assert.ok(b.includes(w), `/tools: ${w}`);
  assert.ok(!/All my (lessons|activities)/.test(b), '/build: no All my activities row');
  noGame(b, '/build');
  // the live setup (in the Hub's layer: docs/decisions.md "Live games start in the Hub") and the host page (the
  // projector: a join code, not a "lesson code")
  const live = await call('/live?in=hr', { user: tia });
  assert.match(visible(live.text), /Host a live activity/);
  const s = await open(tia, { mode: 'battle', audience: 'class', classId: cls.id, starter: 'bank:mixed:a8:5' });
  const host = await call(`/live/host/${s.id}`, { user: tia });
  assert.equal(host.status, 200);
  const h = visible(host.text);
  for (const w of ['Live activity', 'Join code', 'End activity', 'Activity settings', 'Activity controls']) assert.ok(h.includes(w), `host page: ${w}`);
  assert.doesNotMatch(h, /\blessons?\b/i, 'Live host page: no "lesson" for the activity');
  noGame(h.replace(/Question Battle/g, ''), 'Live host page');
});

test('a student\'s desk and To do, and a kid\'s /build, say "activity" (games were renamed activities)', async () => {
  reset();
  const desk = await call(`/class/${cls.id}/desk`, { user: mia });
  assert.equal(desk.status, 200);
  assert.match(visible(desk.text), /Skip to the activities/);   // (no search in a student's bar now)
  assert.doesNotMatch(visible(desk.text), /Search lessons|Lesson Folder/);
  // Their Home (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)"): To do and the Play activities link.
  const todo = await call('/home', { user: mia });
  assert.equal(todo.status, 200);
  const t = visible(todo.text);
  assert.match(t, /To do/); assert.match(t, /Play activities/);
  assert.doesNotMatch(t, /Oomba lessons|lesson plan|Live lesson/i);
  const page = await call(`/class/${cls.id}`, { user: mia });
  assert.match(visible(page.text), /Assigned activities/); assert.doesNotMatch(visible(page.text), /Assigned lessons|Find Oomba lessons/);
  // A kid's Build is Study tools (Make, and My activities).
  const kb = visible((await call('/study', { user: kid })).text) + visible((await call('/study/mine', { user: kid })).text);
  assert.match(kb, /Build an activity/); assert.match(kb, /New activity/); assert.match(kb, /My activities/);
  assert.doesNotMatch(kb, /lesson/i);
  // a family grown-up and a teacher both read "Live activity" now (it was Live game and Live lesson)
  assert.equal(I.tEn('live.host.title'), 'Live activity');
  assert.equal(I.teacherT(I.tEn)('live.host.title'), 'Live activity');
  assert.ok(!(await auth.getUser(mum.id)).is_guest && !(await S.isSchoolStaff(await auth.getUser(mum.id))), 'a grown-up is not school staff');
});

test('the mechanism: teacherT picks <key>ForTeachers where there is one; browser strings follow; every variant has its key everywhere', () => {
  const t = I.teacherT(I.tFor('de'));
  assert.equal(t('build.title'), 'Aktivitäten bauen'); assert.equal(I.tFor('de')('build.title'), 'Aktivität bauen');
  assert.equal(t('build.rename'), I.tFor('de')('build.rename'), 'a key with no variant is the same');
  assert.equal(I.teacherT(t), t, 'once is enough');
  assert.equal(t.locale, 'de'); assert.ok(t.has('build.title'));
  const plain = I.clientStrings('en', ['js.build']), staff = I.clientStrings('en', ['js.build'], { teacher: true });
  assert.equal(plain['js.build.deleted'], 'Activity deleted'); assert.equal(staff['js.build.deleted'], 'Activity deleted');
  const hero = I.clientStrings('en', ['build.hero']), heroStaff = I.clientStrings('en', ['build.hero'], { teacher: true });
  assert.equal(hero['build.hero.heading'], 'Make your own activity by chatting!'); assert.equal(heroStaff['build.hero.heading'], 'Make an activity by chatting!');
  // every ForTeachers key belongs to a key, in English and in every locale that has it
  const dir = new URL('../../server/i18n/locales/', import.meta.url);
  const en = flatten(JSON.parse(fs.readFileSync(new URL('en.json', dir), 'utf8')));
  const variants = Object.keys(en).filter(k => k.endsWith(I.TEACHER_SUFFIX));
  assert.ok(variants.length > 50, 'the teacher variants are there');
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.json'))) {
    const loc = flatten(JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')));
    for (const k of Object.keys(loc).filter(x => x.endsWith(I.TEACHER_SUFFIX))) assert.ok(k.slice(0, -I.TEACHER_SUFFIX.length) in en, `${f}: ${k} has its key`);
    // a locale that translates a shared string also translates its teacher variant, so a teacher never sees English
    if (f !== 'en.json' && f !== 'en-GB.json') for (const k of variants) { const base = k.slice(0, -I.TEACHER_SUFFIX.length); if (loc[base]) assert.ok(loc[k], `${f}: ${k}`); }
  }
  // no em dashes in the teachers' words
  for (const k of variants) assert.doesNotMatch(en[k], /—/, k);
  // a teacher variant says activity for a playable thing: "lesson" only in "lesson plan" ("Teachers say activities")
  for (const k of variants) assert.doesNotMatch(en[k].replace(/\blesson plans?\b/gi, ''), /\blessons?\b/i, k);
});
