// A teacher who made one of each kind of thing My library holds (services/my-library.js), for tests/unit/my-library*.js
// and the screenshots: a Builder game, an Arithmetic Lab activity (assigned to their class: the owner's case, "Assigned
// 1: Smoke test addition" with an empty My library), a Manipulatives board, a Figures worksheet, a lesson plan, a book,
// a live quiz set and a rubric. Call after the database is set up (tests/unit/_setup.js); it turns the Manipulatives and
// Figures on for the teacher (as a tester), the way their own tests do.
import fs from 'node:fs';
import path from 'node:path';
import { q } from '../../server/db.js';
import { config } from '../../server/config.js';
import * as auth from '../../server/auth.js';
import * as S from '../../server/services/schools.js';
import * as games from '../../server/services/games.js';
import * as GS from '../../server/services/game-sets.js';
import * as M from '../../server/services/manipulatives.js';
import * as Fig from '../../server/services/figures.js';
import * as L from '../../server/services/lessons.js';
import * as SETS from '../../server/services/classlive-sets.js';
import * as R from '../../server/services/rubrics.js';
import * as F from '../../server/services/game-folders.js';
import { setOptions } from '../../server/services/set-assign.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
let n = 0;
const tag = () => `${Date.now() % 1e6}${++n}`;

/** An official game from its seed page (the Arithmetic Lab its activities open in), made once. */
export function officialGame(slug, title) {
  const have = q.get("SELECT * FROM games WHERE slug=? AND source='seed'", slug);
  if (have) return have;
  const official = auth.getUserByName('OombaAcademy') || auth.createUser({ username: 'OombaAcademy', password: 'secret123' });
  const g = games.createGame(official.id, { title, source: 'seed', slug });
  const file = path.join(ROOT, 'seed-games', `${slug}.html`);
  const v = games.addVersion(g.id, fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '<title>x</title><p>x</p>', { createdBy: official.id, safetyStatus: 'pass' });
  q.run("UPDATE games SET status='published', visibility='public', published_version_id=?, current_version_id=?, source='seed', slug=? WHERE id=?", v.id, v.id, slug, g.id);
  return games.getGame(g.id);
}
/** A teacher's own published Builder game. */
export function builderGame(owner, title) {
  const g = games.createGame(owner.id, { title });
  const v = games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: owner.id, safetyStatus: 'pass' });
  q.run("UPDATE games SET status='published', visibility='public', published_version_id=?, current_version_id=? WHERE id=?", v.id, v.id, g.id);
  return games.getGame(g.id);
}
const at = (table, id, t) => q.run(`UPDATE ${table} SET updated_at=? WHERE id=?`, t, id);

/** One of each kind for `teacher` (made at the times given, newest first: the rubric ... the game). */
export function oneOfEach(teacher, school, { t0 = Date.now() } = {}) {
  config.manipulatives = true; config.figures = true;
  if (!config.manipulativesUsers.includes(teacher.username.toLowerCase())) config.manipulativesUsers.push(teacher.username.toLowerCase());
  const lab = officialGame('arithmetic-lab', 'Arithmetic Lab');
  const game = builderGame(teacher, 'Planet Hop');
  const activity = GS.save(lab.id, teacher.id, [{ k: 'divide', p: [[84, 4], [96, 3], [72, 6], [65, 5], [92, 4], [88, 8], [75, 3], [96, 6], [84, 7], [90, 5]], l: 'guided' }], null, 'arithmetic-lab', { title: 'Smoke test addition' }).id;
  const board = M.saveBoard(teacher, { tool: 'base-ten-blocks', title: 'Place value warm-up', state: {} }).board.id;
  const worksheet = Fig.createWorksheet(teacher, { title: 'Angles in triangles', items: [Fig.starterItem(Fig.KINDS[0].id)] }).id;
  const plan = L.createLesson(teacher, school.id, { title: 'Fractions on a number line' }).lesson.id;
  const book = `mlbook${tag()}`;
  q.run('INSERT INTO made_books(id, owner_id, title, kind, source, setup, book, rev, created_at, updated_at) VALUES (?,?,?,?,?,?,?,0,?,?)', book, teacher.id, 'The Brave Little Seed', 'linear', 'upload', '{}',
    JSON.stringify({ title: 'The Brave Little Seed', kind: 'linear', start: 'p1', cast: [], pages: [{ id: 'p1', text: 'A little seed fell into the ground.' }] }), t0, t0);
  const quiz = SETS.createSet(teacher, { title: 'Capital cities', items: [{ q: 'The capital of France?', choices: ['Paris', 'Rome'], answer: 0, secs: 20 }] }).set.id;
  const rubric = R.createRubric(teacher, school.id, { title: 'Persuasive writing', levels: [{ label: 'Developing', points: 1 }, { label: 'Secure', points: 2 }], criteria: [{ name: 'Ideas', levels: ['Some', 'Clear'] }] }).rubric.id;
  // Newest first: rubric, quiz, book, plan, worksheet, board, activity, game (a minute apart).
  at('games', game.id, t0 - 7 * 60e3); at('game_sets', activity, t0 - 6 * 60e3);
  q.run('UPDATE manip_boards SET created_at=?, updated_at=? WHERE id=?', t0 - 5 * 60e3, t0 - 5 * 60e3, board);
  at('question_sets', worksheet, t0 - 4 * 60e3); at('lessons', plan, t0 - 3 * 60e3); at('made_books', book, t0 - 2 * 60e3); at('live_sets', quiz, t0 - 60e3); at('rubrics', rubric, t0);
  return { lab, game, activity, board, worksheet, plan, book, quiz, rubric };
}
/** A school, its head, two teachers (Ana, who made one of each, and Ben), Ana's class with a student. */
export function libraryWorld({ assign = true } = {}) {
  const boss = auth.createUser({ username: `MlBoss${tag()}`, password: 'secret123', role: 'admin' });
  const school = S.createSchool(boss, { name: 'Maple Elementary' }).school;
  const head = S.createSchoolAccount(boss, school.id, { rosterName: 'Head', role: 'admin' }).user;
  const ana = S.createSchoolAccount(head, school.id, { rosterName: 'Ana Rivera', role: 'teacher' }).user;
  const ben = S.createSchoolAccount(head, school.id, { rosterName: 'Ben Patel', role: 'teacher' }).user;
  const cls = S.createClass(ana, school.id, { name: 'Room 4' }).class;
  const kid = S.createSchoolAccount(ana, school.id, { rosterName: 'Kid One' }).user; S.addToClass(ana, cls.id, kid.id);
  const made = oneOfEach(ana, school);
  // The owner's case: the Arithmetic Lab activity assigned to the class, as the Assign page does it.
  const assigned = assign ? F.assignGame(ana, cls.id, made.lab.id, { options: setOptions(made.activity), title: 'Smoke test addition', summary: 'Long division' }).classLesson : null;
  return { boss, school, head, ana, ben, cls, kid, made, assigned };
}
/** A session cookie "name=value" for a user (to open pages as them). */
export function cookieOf(id) { let c = ''; auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; }
