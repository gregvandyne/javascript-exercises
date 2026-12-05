// Seed: admin account (ADMIN_USERNAME / ADMIN_PASSWORD), a demo teacher (DEMO_TEACHER_PASSWORD, see seedDemoTeacher), the official "Oomba Academy" builder, and the launch games.
// Safe to re-run.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { audit, setting, q } from '../server/db.js';
import { log } from '../server/services/log.js';
import { config } from '../server/config.js';
import { createUser, getUserByName, setPassword, verifyPassword, OFFICIAL, OFFICIAL_OLD_NAMES } from '../server/auth.js';
import { BRAND } from '../server/views/brand.js';
import { importGame } from './import-game.js';
import * as schools from '../server/services/schools.js';
import * as lessons from '../server/services/lessons.js';
import { getGameBySlug } from '../server/services/games.js';
import { slugHidden } from '../server/services/game-focus.js';
import * as progress from '../server/services/progress.js';
import { smokeSeed } from '../server/services/smoke-seed.js';

import { findAsync, forEachAsync, someAsync } from '../server/db/each.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The demo school's address, from its first name (Magic Cups Demo School).
const DEMO_SLUG = 'magic-cups-demo-school';
// The launch games, imported in this order. The home-page hero is the featured game marked "hero": true in its JSON
// (featured=2), else the most played featured game.
export const SEED_GAMES = ['hero-of-sunvale', 'shark-plank', 'ring-rumble', 'footy-tycoon', 'connect-four', 'happy-putt', 'castle-clash', 'brick-drop', 'word-hunt', 'sum-racer', 'munch-maze', 'word-peek', 'swish-flick', 'loop-lab', 'beat-lanes', 'code-isle', 'quest-race', 'question-battle', 'brain-board', 'atlas-quest', 'would-you-rather', 'gulp-city', 'would-you-rather-live', 'atlas-quest-live', 'packet-post', 'trick-inbox', 'inside-the-machine', 'data-detective', 'robo-route', 'escape-the-post-office', 'fraction-factory', 'tug-of-math', 'remis-quiet-meadow', 'quiet-bounce', 'popcorn-hush', 'doodle-hoot', 'word-trail', 'jungle-cup', 'garden-count', 'lily-hop', 'crate-stacker', 'balance-bridge', 'rocket-supply', 'shape-hunt', 'kitchen-rush', 'lantern-mix', 'sub-zero', 'machine-line', 'scale-scout', 'sky-lines', 'keep-builder', 'launch-lab', 'sudoku', 'sum-spotter', 'algebra-builder', 'arithmetic-lab', 'crossword', 'mistake-hunt', 'typing-zoo', 'flashcards', 'time-master', 'fraction-lab', 'molecule-workshop', 'atom-forge', 'isotope-island', 'phase-station', 'gas-garage', 'reaction-kitchen', 'leftover-lab', 'density-dock', 'buoyancy-bay', 'dissolve-diner', 'salt-and-sugar-splash', 'ph-patrol', 'spring-street', 'energy-workshop', 'slope-slide'];
// Member games the owner asked to take down because an official game replaces them (once each, by key; the game is
// hidden, never deleted, so it can be brought back by clearing hidden_reason): Dinosaur's "Would You Rather" (Nov 2026,
// replaced by the official Would You Rather).
export const REPLACED = [{ key: 'replaced:dinosaur-wyr', owner: 'dinosaur', title: 'would you rather' }];
export async function replaceMemberGames(officialId, say = () => {}) {
  for (const r of REPLACED) {
    if (await setting(r.key)) continue;
    const rows = await q.all(`SELECT g.id, g.title, u.username FROM games g JOIN users u ON u.id=g.owner_id
      WHERE g.owner_id<>? AND lower(g.title) LIKE ? AND (lower(u.username) LIKE ? OR lower(u.display_name) LIKE ?)`, officialId, `%${r.title}%`, `%${r.owner}%`, `%${r.owner}%`);
    for (const g of rows) {
      await q.run("UPDATE games SET visibility='private', featured=0, hidden_reason='replaced', updated_at=? WHERE id=?", Date.now(), g.id);
      await audit(null, 'game.replaced', g.id, { title: g.title, owner: g.username, by: r.key });
      say(`  ✗ hidden (replaced by an official game): ${g.title} by ${g.username}`);
    }
    log(rows.length ? 'info' : 'warn', 'member games replaced', { key: r.key, games: rows.map(g => `${g.id} ${g.title} by ${g.username}`) });
    await setting(r.key, JSON.stringify({ at: Date.now(), games: rows.map(g => g.id) }));
  }
}
/** The platform admin (ADMIN_USERNAME): made if missing, promoted if it is an ordinary account. Exported for tests. */
export async function seedAdmin(say = () => {}) {
  let admin = await getUserByName(config.adminUsername);
  if (!admin) {
    const pw = config.adminPassword || crypto.randomBytes(9).toString('base64url');
    admin = await createUser({ username: config.adminUsername, password: pw, displayName: 'Admin', role: 'admin', avatar: '🛡️', color: '#141414' });
    say(`Created admin "${config.adminUsername}"${config.adminPassword ? '' : ` with password: ${pw}  (set ADMIN_PASSWORD to choose one)`}`);
    if (config.adminPassword) await applyAdminPassword(admin, config.adminPassword);
  } else {
    if (admin.role !== 'admin') await q.run("UPDATE users SET role='admin' WHERE id=?", admin.id);
    if (config.adminPassword && (await applyAdminPassword(admin, config.adminPassword))) say(`Set the admin's password from ADMIN_PASSWORD`);
  }
  // The platform admin is staff: no friends, no requests, no friend code (services/schools.js noFriendsAccount). An
  // account promoted just above may still hold some, so they end here, not the first time someone opens a Friends page.
  if (admin.friend_code || (await q.get('SELECT 1 FROM friends WHERE user_id=? OR friend_id=? LIMIT 1', admin.id, admin.id))) await schools.endFriendships(admin.id);
  return await getUserByName(config.adminUsername);
}
export async function seed({ quiet = false } = {}) {
  const say = (...a) => { if (!quiet) console.log(...a); };
  const admin = await seedAdmin(say);
  const official = await seedOfficial(say);
  const dir = path.join(ROOT, 'seed-games');
  for (const f of SEED_GAMES) {
    const g = await importGame(path.join(dir, `${f}.html`), path.join(dir, `${f}.json`), official.id);
    say(`  ✓ ${g.title}  /g/${g.slug}`);
  }
  // Quest Race and Question Battle were hidden for a while (hidden_reason 'retired'); the import republishes them but
  // keeps that flag, so clear it for the official launch games.
  await q.run("UPDATE games SET hidden_reason='' WHERE hidden_reason='retired' AND owner_id=?", official.id);
  await replaceMemberGames(official.id, say);
  const demo = await seedDemoTeacher(admin, say);
  const bootstrapped = await seedSchools(admin, config.bootstrapSchools, say);
  // The smoke test's accounts (server/services/smoke-seed.js): only with SMOKE_SEED=1, never on production.
  const smoke = await smokeSeed(admin, { say });
  return { admin, official, demo, bootstrapped, smoke };
}

/**
 * ADMIN_PASSWORD is applied when it is new or has changed, not on every start, so a password the admin changes on the Me
 * page survives restarts and deploys. A bcrypt hash of the value last applied is kept in settings; to reset a forgotten
 * password, set ADMIN_PASSWORD to a new value. -> true when the password was set.
 */
export async function applyAdminPassword(admin, password) {
  const last = await setting('admin_password_applied');
  if (last && verifyPassword({ password_hash: last }, password)) return false;
  await setPassword(admin.id, password);
  await setting('admin_password_applied', (await q.get('SELECT password_hash FROM users WHERE id=?', admin.id)).password_hash);
  return true;
}

/**
 * BOOTSTRAP_SCHOOLS: schools to create at start-up, each with an existing account as its school admin, for setting up
 * a school without the admin pages (e.g. when only the hosting dashboard is at hand). JSON:
 *   [{"name":"Donaldson Way Elementary School","admin":"MsJVD"}]
 * A school is found by its name (any case) or created; the account (by username, any case) becomes its admin. A school
 * admin can also create classes and teaches the classes they create. Safe to re-run and to leave set; a bad value or
 * a missing account is reported and skipped, never stopping the start.
 */
export async function seedSchools(by, raw, say = () => {}) {
  if (!raw || !String(raw).trim()) return [];
  let list;
  try { list = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { say('BOOTSTRAP_SCHOOLS is not valid JSON: skipped'); return []; }
  if (!Array.isArray(list)) list = [list];
  const done = [];
  for (const item of list) {
    const name = String((item && item.name) || '').trim(), adminName = String((item && item.admin) || '').trim();
    if (name.length < 2 || !adminName) { say('BOOTSTRAP_SCHOOLS: each entry needs a "name" and an "admin" username: one skipped'); continue; }
    const user = await getUserByName(adminName);
    if (!user || user.is_guest) { say(`BOOTSTRAP_SCHOOLS: no account called "${adminName}": "${name}" skipped`); continue; }
    let school = await q.get('SELECT * FROM schools WHERE lower(name)=lower(?) ORDER BY archived_at IS NOT NULL, created_at LIMIT 1', name);
    if (school && school.archived_at) { say(`BOOTSTRAP_SCHOOLS: "${name}" is archived: skipped`); continue; }
    if (!school) {
      const r = await schools.createSchool(by, { name });
      if (!r.ok) { say(`BOOTSTRAP_SCHOOLS: could not create "${name}" (${r.code})`); continue; }
      school = r.school; say(`Created the school "${school.name}" (/school/${school.slug})`);
    }
    const m = await schools.membership(school.id, user.id);
    if (m && m.role === 'admin') { done.push({ school: school.id, user: user.id }); continue; }
    const r = await schools.addMember(by, school.id, user.id, 'admin');
    if (!r.ok) { say(`BOOTSTRAP_SCHOOLS: could not make @${user.username} an admin of "${school.name}" (${r.code})`); continue; }
    say(`Made @${user.username} a school admin of "${school.name}"`);
    done.push({ school: school.id, user: user.id });
  }
  return done;
}

/** The official builder account (owner of the launch games). It was called BRBGaming, then MagicCup, then MagicCups,
 *  before the site became Oomba Academy: an old one is renamed in place so its games keep their owner (/u/<old name>
 *  redirects, see OFFICIAL_OLD_NAMES in server/auth.js). Safe to re-run. */
export async function seedOfficial(say = () => {}) {
  // The official account is the one that owns the launch games: a player who took a free name (the new one before launch,
  // or an old one after a rename) is never mistaken for it.
  const ownsLaunchGames = async u => !!(u && (await q.get("SELECT 1 FROM games WHERE owner_id=? AND source='seed' LIMIT 1", u.id)));
  const holder = await getUserByName(OFFICIAL);
  if (!(await ownsLaunchGames(holder))) {
    const legacy = await findAsync(await Promise.all(OFFICIAL_OLD_NAMES.map(n => getUserByName(n))), ownsLaunchGames);
    if (legacy) {
      if (holder) {
        let spare = ''; for (let i = 1; !spare; i++) if (!(await getUserByName(`${OFFICIAL}_${i}`))) spare = `${OFFICIAL}_${i}`;
        await q.run('UPDATE users SET username=? WHERE id=?', spare, holder.id); await audit(null, 'user.rename', holder.id, { from: holder.username, to: spare });
        say(`Moved the player @${holder.username} to @${spare}: the name belongs to the official account`);
      }
      await q.run('UPDATE users SET username=? WHERE id=?', OFFICIAL, legacy.id); say(`Renamed the official account @${legacy.username} to @${OFFICIAL}`);
    }
  }
  let official = await getUserByName(OFFICIAL);
  if (!official) { official = await createUser({ username: OFFICIAL, password: crypto.randomBytes(24).toString('hex'), displayName: BRAND, avatar: '🎮', color: '#66C792' }); say(`Created the official ${BRAND} builder account`); }
  await q.run('UPDATE users SET display_name=?, bio=?, color=? WHERE id=?', BRAND, 'Games made by the Oomba Academy team. Play them, then build your own!', '#66C792', official.id);
  return await getUserByName(OFFICIAL);
}

/** With DEMO_TEACHER_PASSWORD set: an "Oomba Academy Demo School" with the teacher DemoTeacher (that password, reset on
 *  every boot like the admin's) and a starter class. Without it, nothing happens. Safe to re-run. */
export async function seedDemoTeacher(admin, say = () => {}) {
  const pw = process.env.DEMO_TEACHER_PASSWORD;
  if (!pw) return null;
  const name = `${BRAND} Demo School`;
  // Found by its address, which keeps the first name so links to it still work; an older name is updated in place. An
  // archived school is left alone (a new one is made, at that address only while it is free).
  const atSlug = await schools.getSchoolBySlug(DEMO_SLUG);
  let school = (atSlug && !atSlug.archived_at ? atSlug : null)
    || (await q.get('SELECT * FROM schools WHERE name IN (?,?) AND archived_at IS NULL ORDER BY created_at LIMIT 1', name, 'Magic Cups Demo School'));
  if (school && school.name !== name) { await q.run('UPDATE schools SET name=? WHERE id=?', name, school.id); school = await schools.getSchool(school.id); say(`Renamed the demo school to "${name}"`); }
  if (!school) {
    school = (await schools.createSchool(admin, { name })).school;
    if (!atSlug) { await q.run('UPDATE schools SET slug=? WHERE id=?', DEMO_SLUG, school.id); school = await schools.getSchool(school.id); }
    say(`Created "${name}"`);
  }
  let teacher = await getUserByName('DemoTeacher');
  if (!teacher) { teacher = await createUser({ username: 'DemoTeacher', password: pw, displayName: 'Demo Teacher', avatar: '🍎', color: '#2f6bff' }); say('Created the demo teacher DemoTeacher'); }
  else await setPassword(teacher.id, pw);
  if ((await schools.roleIn(teacher, school.id)) !== 'teacher') await schools.addMember(admin, school.id, teacher.id, 'teacher', { rosterName: 'Demo Teacher' });
  if (!(await schools.classesOf(teacher.id, 'teacher')).some(c => c.school_id === school.id)) await schools.createClass(teacher, school.id, { name: 'Demo Class', grade: '4' });
  const cls = (await schools.classesOf(teacher.id, 'teacher')).find(c => c.school_id === school.id);
  // A student to sign in as (DemoStudent, same password) and four classmates, so the class looks lived in.
  let student = await getUserByName('DemoStudent');
  if (!student) {
    student = await createUser({ username: 'DemoStudent', password: pw, displayName: 'DemoStudent', avatar: '🐙', color: '#e0457b' });
    await q.run('UPDATE users SET managed_school=? WHERE id=?', school.id, student.id);
    await schools.addMember(teacher, school.id, student.id, 'student', { rosterName: 'Demo Student', grade: '4' });
    if (cls) await schools.addToClass(teacher, cls.id, student.id);
    for (const n of ['Ava Lopez', 'Noah Kim', 'Mia Patel', 'Leo Chen']) {
      const r = await schools.createSchoolAccount(teacher, school.id, { rosterName: n, grade: '4' });
      if (r.ok && cls) await schools.addToClass(teacher, cls.id, r.user.id);
    }
    say('Created the demo student DemoStudent and four classmates');
  } else await setPassword(student.id, pw);
  // Sample lessons, only while the teacher's library is empty (so demo edits are kept).
  if (cls && !(await lessons.allLessonsOf(teacher.id, school.id)).length) await seedDemoLessons(teacher, school, cls);
  if (cls) await seedDemoQuestions(teacher, school);
  await swapHiddenDemoSteps(teacher, school);
  if (cls) await seedDemoProgress(teacher, cls);
  return { school, teacher, student };
}

// The sample lessons use only games that are on the site (services/game-focus.js): Sum Racer and Loop Lab are hidden
// while the arcade is off, so the fractions warm-up is a Sudoku and the loops draft has a text step instead.
const SUDOKU_WARMUP = { title: 'Number-puzzle warm-up', minutes: 8, body: 'Solve a Sudoku. Tell a partner one trick that helped you find a number.' };
const LOOP_TEXT = { title: 'Spot the loop', minutes: 12, body: 'Think of a game or a song that repeats the same steps. Where does the repeat start, and how many times does it go round?' };
/** Demo lessons made before that (on the live site's demo school): a game step on a hidden game becomes the Sudoku
 *  warm-up (Sum Racer) or a text step (any other), in place, so the demo class never shows a hidden game. Runs on every
 *  start; nothing to do once done. */
export async function swapHiddenDemoSteps(teacher, school) {
  const sudoku = await getBySlugPublished('sudoku');
  for (const l of await lessons.allLessonsOf(teacher.id, school.id)) {
    for (const st of await lessons.steps(l.id)) {
      if (st.kind !== 'game' || !st.game_id) continue;
      const g = await q.get('SELECT slug, source FROM games WHERE id=?', st.game_id);
      if (!g || g.source !== 'seed' || !slugHidden(g.slug)) continue;
      if (g.slug === 'sum-racer' && sudoku) await q.run('UPDATE lesson_steps SET game_id=?, title=?, body=? WHERE id=?', sudoku, SUDOKU_WARMUP.title, SUDOKU_WARMUP.body, st.id);
      else if (g.slug === 'loop-lab') await q.run("UPDATE lesson_steps SET kind='text', game_id=NULL, title=?, body=? WHERE id=?", LOOP_TEXT.title, LOOP_TEXT.body, st.id);
      else await q.run("UPDATE lesson_steps SET kind='text', game_id=NULL WHERE id=?", st.id);
    }
  }
}
const getBySlugPublished = async slug => { const g = await getGameBySlug(slug); return g && g.status === 'published' ? g.id : null; };
export async function seedDemoLessons(teacher, school, cls) {
  const game = async slug => { const g = await getGameBySlug(slug); return g && g.status === 'published' ? g.id : null; };
  const make = async (folderId, l, steps) => {
    const r = await lessons.createLesson(teacher, school.id, { folderId, ...l }); if (!r.ok) return null;
    for (const st of steps) if (st.kind !== 'game' || st.gameId) await lessons.addStep(teacher, r.lesson.id, st);
    return r.lesson;
  };
  const term = (await lessons.createFolder(teacher, school.id, { name: 'Term 1' })).folder;
  const math = (await lessons.createFolder(teacher, school.id, { name: 'Math', parentId: term && term.id })).folder;
  const fractions = await make(math && math.id, {
    title: 'Adding fractions with the same denominator', subject: 'Math', grade: '4',
    summary: 'Students add fractions that share a denominator using pizza drawings, warm up with a quick math game, then build their own fraction quiz.',
    objectives: 'Explain what the numerator and denominator mean\nAdd two fractions with the same denominator\nCheck an answer with a drawing',
  }, [
    { kind: 'text', title: 'Warm-up: slices of pizza', minutes: 5, body: 'A pizza is cut into 8 equal slices. You eat 3 slices and your friend eats 2.\n\nWhat fraction did you eat? What fraction did your friend eat? How much did you eat together? Draw the pizza and shade the slices.' },
    { kind: 'text', title: 'Keep the bottom, add the top', minutes: 10, body: 'The bottom number (the denominator) tells how many equal parts make a whole. The top number (the numerator) tells how many parts we have.\n\nWhen the bottom numbers match, the parts are the same size, so we just add the tops: 3/8 + 2/8 = 5/8.\n\nTry these: 1/4 + 2/4, 2/6 + 3/6, 3/10 + 4/10.' },
    { kind: 'game', ...SUDOKU_WARMUP, gameId: await game('sudoku') },
    { kind: 'build', title: 'Build your fraction quiz', minutes: 15, body: 'a quiz with 8 questions about adding fractions with the same denominator, like 2/5 + 1/5, with a happy message for each right answer' },
    { kind: 'text', title: 'Wrap-up: swap and play', minutes: 4, body: 'Swap with a partner and play each other\'s quizzes. Finish this sentence in your notebook: When I add fractions with the same denominator, I add the ___ and keep the ___ the same.' },
  ]);
  const ela = (await lessons.createFolder(teacher, school.id, { name: 'Reading and writing', parentId: term && term.id })).folder;
  const words = await make(ela && ela.id, {
    title: 'Word detectives: spelling patterns', subject: 'English', grade: '4',
    summary: 'Students spot common spelling patterns, hunt for words in a game and make their own word puzzle.',
    objectives: 'Spot words that share a spelling pattern\nSpell new words using a pattern',
  }, [
    { kind: 'text', title: 'Pattern hunt', minutes: 8, body: 'Look at these words: light, night, bright, might.\n\nWhat do they share? Write three more words with the same pattern.' },
    { kind: 'game', title: 'Find the words', minutes: 10, gameId: await game('word-hunt'), body: 'Play Word Hunt. Write down two words you found that follow a pattern.' },
    { kind: 'build', title: 'Make a word puzzle', minutes: 15, body: 'a word game where you unscramble words that end in -ight, with 6 levels that get harder' },
  ]);
  await make(null, {
    title: 'Coding with loops (draft)', subject: 'Computer science', grade: '4',
    summary: 'A first look at loops: doing something again and again.', objectives: 'Say what a loop does\nSpot a loop in a game',
  }, [
    { kind: 'text', title: 'Again and again', minutes: 5, body: 'Think of something you do again and again, like brushing your teeth or skipping rope. In code, a loop repeats steps for us.' },
    { kind: 'text', ...LOOP_TEXT },
  ]);
  const day = 86400000, iso = t => new Date(t).toISOString().slice(0, 10);
  const u1 = (await lessons.createUnit(teacher, cls.id, 'Fractions')).unit;
  const u2 = (await lessons.createUnit(teacher, cls.id, 'Words')).unit;
  if (fractions) await lessons.assign(teacher, cls.id, fractions.id, { unitId: u1 && u1.id, dueAt: iso(Date.now() + 7 * day) });
  if (words) await lessons.assign(teacher, cls.id, words.id, { unitId: u2 && u2.id, dueAt: iso(Date.now() + 14 * day) });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { await seed(); console.log('Seed done.'); }

/** Written questions in the sample lessons (added once; demos made before questions existed get them too). */
export async function seedDemoQuestions(teacher, school) {
  const add = async (title, step) => {
    const l = (await lessons.allLessonsOf(teacher.id, school.id)).find(x => x.title === title);
    if (!l || (await lessons.steps(l.id)).some(s => s.kind === 'question')) return;
    const r = await lessons.addStep(teacher, l.id, step);
    // before the last step (the wrap-up)
    if (r.ok) await lessons.reorderStep(teacher, r.step.id, -1);
  };
  await add('Adding fractions with the same denominator', { kind: 'question', title: 'Exit ticket', minutes: 4, body: 'Explain in your own words why 2/8 + 3/8 = 5/8. Draw a picture if it helps.' });
  await add('Word detectives: spelling patterns', { kind: 'question', title: 'Use the pattern', minutes: 5, body: 'Write one sentence that uses at least two words ending in -ight.' });
}

/** Sample progress for the demo classmates (once), so the gradebook has something to show. DemoStudent starts fresh. */
export async function seedDemoProgress(teacher, cls) {
  const plan = (await lessons.classPlan(cls.id)).flatMap(g => g.lessons);
  if (!plan.length) return;
  const kids = (await schools.roster(cls.id)).filter(p => p.role === 'student' && p.username !== 'DemoStudent');
  if (!kids.length || (await someAsync(
    plan,
    async cl => Object.keys(await progress.forStudent(cl.id, kids[0].id)).length
  ))) return;
  const answers = {
    'Adding fractions with the same denominator': ['Because the eighths are the same size, so you just count them: 2 eighths and 3 more eighths make 5 eighths.', 'The bottom number stays 8 because the pizza is still cut into 8 slices. You add the top: 2 + 3 = 5.', 'I drew a bar with 8 parts and coloured 2 then 3. That is 5 out of 8.', '2 slices and 3 slices is 5 slices of the same pizza.'],
    'Word detectives: spelling patterns': ['The night was so bright that it gave me a fright!', 'I might fly my kite tonight if the light is right.', 'My flashlight is bright.', 'Turn right at the light.'],
  };
  await forEachAsync(kids, async (k, ki) => await forEachAsync(plan, async (cl, li) => {
    const st = await lessons.steps(cl.lesson_id);
    const howFar = li === 0 ? [st.length, st.length - 1, 3, 2][ki % 4] : [2, 1, 0, st.length][ki % 4];
    await forEachAsync(st.slice(0, howFar), async (s, si) => {
      if (s.kind === 'game') { await progress.gameStarted(k, cl.id, s.id); await progress.gameScore(k, cl.id, s.id, [42, 35, 51, 28][ki % 4] + si); }
      else if (s.kind === 'question') { const list = answers[cl.title] || answers['Word detectives: spelling patterns']; await progress.answer(k, cl.id, s.id, list[ki % list.length]); if (ki === 0) await progress.review(teacher, cl.id, s.id, k.id, 'Lovely explanation, and great use of a drawing!'); }
      else if (s.kind === 'build') { /* a hand-in needs a real game: left for the demo */ }
      else await progress.markDone(k, cl.id, s.id);
    });
  }));
}
