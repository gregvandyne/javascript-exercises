// One My library (docs/decisions.md "One My library (29 Nov)"; services/my-library.js): every kind a teacher makes in one
// list, in one shape, newest first; the type filters and the search; "assigned to this class" for each kind; another
// teacher's things never in it; what a school shares, read only; collections holding any kind in their order; the
// migration keeping the folders a database already had; and every query on an index (EXPLAIN QUERY PLAN).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { sqliteOnly } from './_backend.js';
const dbm = await import('../../server/db.js');
const { q, db } = dbm;
const { config } = await import('../../server/config.js');
const ML = await import('../../server/services/my-library.js');
const F = await import('../../server/services/game-folders.js');
const L = await import('../../server/services/lessons.js');
const S = await import('../../server/services/schools.js');
const SB = await import('../../server/services/storybook.js');
const SETS = await import('../../server/services/classlive-sets.js');
const FS = await import('../../server/services/figures-steps.js');
const R = await import('../../server/services/rubrics.js');
const auth = await import('../../server/auth.js');
const { libraryWorld, oneOfEach, builderGame } = await import('../support/my-library-seed.js');

const w = await libraryWorld();
const { ana, ben, cls, made, school } = w;
const kinds = list => list.map(it => it.kind);

test('a teacher who made one of each kind sees every kind, newest change first, in one shape', async () => {
  const r = await ML.libraryOf(ana);
  assert.deepEqual(kinds(r.items), ['rubric', 'quiz', 'book', 'plan', 'worksheet', 'board', 'activity', 'game']);
  assert.deepEqual(r.kinds, ML.KINDS, 'every kind is one this teacher can make');
  assert.deepEqual(r.filters.map(f => f.key), ['all', 'games', 'activities', 'boards', 'worksheets', 'plans', 'books', 'quizzes', 'rubrics', 'decks']);
  const by = Object.fromEntries(r.items.map(it => [it.kind, it]));
  // The owner's case: the Arithmetic Lab activity is there, with the teacher's own title and what it is.
  assert.equal(by.activity.id, made.activity);
  assert.equal(by.activity.title, 'Smoke test addition');
  assert.equal(by.activity.subtitle, 'Arithmetic Lab set · 10 problems');
  assert.equal(by.activity.openHref, `/play/arithmetic-lab?chapter=${made.activity}&lock=1`);
  assert.equal(by.activity.editHref, '/play/arithmetic-lab?mode=assign');
  assert.deepEqual(by.activity.cover, { gameId: made.lab.id, slug: 'arithmetic-lab' });
  assert.equal(by.board.subtitle, 'Board · Base Ten Blocks');
  assert.equal(by.worksheet.subtitle, 'Worksheet · 1 question');
  assert.equal(by.plan.subtitle, 'Lesson plan · 0 steps');
  assert.equal(by.quiz.subtitle, 'Quiz set · 1 question');
  assert.equal(by.rubric.subtitle, 'Rubric · 1 criterion');
  assert.equal(by.game.title, 'Planet Hop');
  for (const it of r.items) {
    for (const k of ['kind', 'key', 'id', 'title', 'icon', 'subtitle', 'updatedAt', 'openHref', 'editHref', 'readOnly', 'assignable', 'actions']) assert.ok(k in it, `${it.kind} has ${k}`);
    assert.equal(it.key, `${it.kind}:${it.id}`);
    assert.equal(it.readOnly, false, 'all of these are the teacher\'s own');
    assert.ok(it.row && !Object.keys(it).includes('row'), 'the database row is on it, but never in JSON');
  }
  assert.deepEqual(JSON.parse(JSON.stringify(r)).items.length, 8, 'the whole answer is plain JSON');
  // Each kind's own endpoints, only the actions it already has.
  assert.deepEqual(Object.keys(by.game.actions), ['delete']);
  assert.deepEqual(by.activity.actions, { duplicate: { api: `/api/games/${made.lab.id}/sets/${made.activity}/duplicate`, method: 'POST' }, delete: { api: `/api/games/${made.lab.id}/sets/${made.activity}`, method: 'DELETE' } });
  assert.deepEqual(Object.keys(by.worksheet.actions), ['delete'], 'Figures has no Duplicate');
  assert.deepEqual(Object.keys(by.quiz.actions), ['duplicate', 'archive'], 'a quiz set is archived, as on its page');
});

test('type filters and search (any case, accents ignored), and a cursor that goes on where the page stopped', async () => {
  for (const [type, want] of [['games', ['game']], ['activities', ['activity']], ['boards', ['board']], ['worksheets', ['worksheet']], ['plans', ['plan']], ['books', ['book']], ['quizzes', ['quiz']], ['rubrics', ['rubric']], ['board', ['board']]]) {
    assert.deepEqual(kinds((await ML.libraryOf(ana, { type })).items), want, type);
  }
  assert.deepEqual(kinds((await ML.libraryOf(ana, { type: 'nonsense' })).items).length, 8, 'an unknown type is All');
  assert.deepEqual((await ML.libraryOf(ana, { q: 'SMOKE' })).items.map(it => it.title), ['Smoke test addition']);
  assert.deepEqual((await ML.libraryOf(ana, { q: 'arithmetic lab' })).items.map(it => it.kind), ['activity'], 'what it is counts too');
  assert.deepEqual((await ML.libraryOf(ana, { q: 'base ten' })).items.map(it => it.kind), ['board']);
  assert.deepEqual((await ML.libraryOf(ana, { q: 'fractions', type: 'boards' })).items, [], 'both at once');
  await q.run("UPDATE lessons SET title='Café maths' WHERE id=?", made.plan);
  assert.deepEqual((await ML.libraryOf(ana, { q: 'cafe' })).items.map(it => it.id), [made.plan], 'accents do not matter');
  await q.run("UPDATE lessons SET title='Fractions on a number line' WHERE id=?", made.plan);
  // Pages of 3: the same eight, in the same order, none twice.
  const seen = []; let cursor = null, pages = 0;
  do { const r = await ML.libraryOf(ana, { limit: 3, cursor }); seen.push(...r.items.map(it => it.key)); cursor = r.next; pages++; } while (cursor && pages < 10);
  assert.equal(pages, 3);
  assert.deepEqual(seen, (await ML.libraryOf(ana)).items.map(it => it.key));
});

test('"assigned to this class" is right for every kind that can be assigned', async () => {
  const at = async () => Object.fromEntries((await ML.libraryOf(ana, { classId: cls.id })).items.map(it => [it.kind, it]));
  let by = await at();
  assert.equal(by.activity.assigned, true, 'the owner\'s case: the activity is ✓ Assigned');
  assert.deepEqual(by.activity.assignment, { classLessonId: w.assigned.id });
  assert.equal(by.activity.assignable, 'page', 'assigned again from its own Assign page');
  for (const k of ['game', 'worksheet', 'plan', 'book']) assert.equal(by[k].assigned, false, `${k} not yet`);
  assert.equal(by.board.assignable, 'live'); assert.equal(by.board.assigned, null, 'a board is started live, never assigned');
  assert.equal(by.rubric.assigned, null);
  // Assign each one with its own flow.
  assert.ok((await F.assignGame(ana, cls.id, made.game.id)).ok);
  assert.ok((await FS.assignWorksheet(ana, made.worksheet, cls.id)).ok);
  assert.ok((await L.assign(ana, cls.id, made.plan)).ok);
  assert.ok((await SB.setShared(ana, made.book, [cls.id])).ok);
  by = await at();
  for (const k of ['game', 'activity', 'worksheet', 'plan', 'book']) assert.equal(by[k].assigned, true, `${k} assigned`);
  assert.equal(by.book.assignment, null, 'a book is shared, with no assignment row');
  // Another class has none of them; taking one off shows at once.
  const other = (await S.createClass(ana, school.id, { name: 'Room 5' })).class;
  assert.ok((await ML.libraryOf(ana, { classId: other.id })).items.every(it => it.assigned !== true));
  assert.ok((await L.unassign(ana, by.worksheet.assignment.classLessonId)).ok);
  assert.equal((await at()).worksheet.assigned, false);
  // A quiz set sent as homework (LIVE_HOMEWORK on).
  const was = config.liveHomework; config.liveHomework = true;
  try {
    assert.equal((await at()).quiz.assignable, 'toggle');
    assert.ok((await SETS.homework(ana, made.quiz, cls.id)).ok);
    assert.equal((await at()).quiz.assigned, true);
  } finally { config.liveHomework = was; }
  // assignedIn reads the whole class in two queries, whatever the library holds.
  const have = await ML.assignedIn(cls.id);
  assert.ok(have.has(`activity:${made.activity}`) && have.has(`plan:${made.plan}`) && have.has(`book:${made.book}`));
});

test('another teacher\'s things never appear, and students, kids and guests have no library', async () => {
  const benGame = await builderGame(ben, 'Ben private game');
  const theirs = await oneOfEach(ben, school);
  const mine = (await ML.libraryOf(ana)).items.map(it => it.id);
  for (const id of [benGame.id, theirs.activity, theirs.board, theirs.worksheet, theirs.plan, theirs.book, theirs.quiz, theirs.rubric]) assert.ok(!mine.includes(id), `not ${id}`);
  assert.ok(!(await ML.itemOf(ana, 'board', theirs.board)), 'nor one by its id');
  assert.ok(!(await ML.itemOf(ana, 'activity', theirs.activity)));
  assert.equal(await ML.hasLibrary(w.kid), false);
  assert.deepEqual((await ML.libraryOf(w.kid)).items, []);
  const kidMade = await builderGame(w.kid, 'Kid game');
  assert.deepEqual((await ML.libraryOf(w.kid)).items, [], 'not even their own: students keep Build\'s All my games');
  assert.ok(kidMade);
  assert.deepEqual((await ML.libraryOf(null)).items, []);
});

test('what colleagues share with the school is in it, read only, with whose it is', async () => {
  const p = (await L.createLesson(ben, school.id, { title: 'Ben shared plan' })).lesson;
  await L.updateLesson(ben, p.id, { shared: true });
  const quiz = (await SETS.createSet(ben, { title: 'Ben shared quiz', items: [{ q: 'Q?', choices: ['a', 'b'], answer: 0, secs: 20 }], shared: true })).set;
  const rub = (await R.createRubric(ben, school.id, { title: 'Ben shared rubric', levels: [{ label: 'A', points: 1 }, { label: 'B', points: 2 }], criteria: [{ name: 'X', levels: ['a', 'b'] }] })).rubric;
  await R.updateRubric(ben, rub.id, { shared: true });
  const by = Object.fromEntries((await ML.libraryOf(ana, { classId: cls.id })).items.filter(it => it.readOnly).map(it => [it.kind, it]));
  assert.deepEqual(Object.keys(by).sort(), ['plan', 'quiz', 'rubric']);
  for (const it of Object.values(by)) {
    assert.equal(it.owner, 'Ben Patel');
    assert.equal(it.editHref, null, 'no Edit');
    assert.deepEqual(Object.keys(it.actions), ['duplicate'], 'only a copy of one\'s own: no Delete');
  }
  assert.equal(by.plan.assignable, false, 'a colleague\'s lesson plan is copied first, then assigned');
  assert.deepEqual((await ML.libraryOf(ana, { shared: false })).items.filter(it => it.readOnly), [], 'shared: false leaves them out');
  // A teacher of another school never sees them.
  const other = (await S.createSchool(w.boss, { name: 'Elsewhere' })).school;
  const cy = (await S.createSchoolAccount(w.boss, other.id, { rosterName: 'Cy', role: 'teacher' })).user;
  assert.deepEqual((await ML.libraryOf(cy)).items.filter(it => it.readOnly), []);
});

test('a collection holds any kind, in its order, reordered by its keys; shared collections stay read only', async () => {
  const f = (await F.createFolder(ana, 'Fractions week')).folder;
  for (const [k, id] of [['plan', made.plan], ['game', made.game.id], ['board', made.board], ['activity', made.activity], ['worksheet', made.worksheet], ['book', made.book]]) assert.ok((await F.addItem(ana, f.id, k, id)).ok, k);
  assert.equal((await F.addItem(ana, f.id, 'board', made.board)).already, true, 'once each');
  const order = async () => (await ML.collectionOf(ana, f.id)).items.map(it => it.kind);
  assert.deepEqual(await order(), ['plan', 'game', 'board', 'activity', 'worksheet', 'book']);
  assert.equal((await F.foldersOf(ana.id)).find(x => x.id === f.id).games, 6, 'every kind counts');
  // Reordered as dragged: a game by its id, the rest as kind:id.
  assert.ok((await F.orderGames(ana, f.id, [`book:${made.book}`, made.game.id, `plan:${made.plan}`])).ok);
  assert.deepEqual(await order(), ['book', 'game', 'plan', 'board', 'activity', 'worksheet']);
  assert.ok((await F.removeItem(ana, f.id, 'board', made.board)).ok);
  assert.deepEqual(await order(), ['book', 'game', 'plan', 'activity', 'worksheet']);
  // Someone else's thing can't go in, and one deleted leaves every collection.
  const benBoard = (await oneOfEach(ben, school)).board;
  assert.equal((await F.addItem(ana, f.id, 'board', benBoard)).ok, false);
  assert.equal((await F.addItem(ben, f.id, 'game', made.game.id)).ok, false, 'not into someone else\'s folder');
  const spare = await auth.createUser({ username: `sparebook${Date.now() % 1e5}`, password: 'secret123' });
  assert.ok(spare);
  // Shared with the school: Ben sees what he can open (games he can see; none of Ana's private things), read only.
  await F.addGame(ana, f.id, made.lab.id);
  await F.shareFolder(ana, f.id, school.id);
  const asBen = await ML.collectionOf(ben, f.id);
  assert.equal(asBen.own, false);
  assert.ok(asBen.items.every(it => it.kind === 'game'), 'Ben sees only the games in it');
  assert.ok(asBen.items.every(it => it.readOnly), 'read only');
  assert.equal((await F.sharedWith(ben)).find(x => x.id === f.id).games, asBen.items.length, 'the count is what he can open');
  const copy = await F.copyFolder(ben, f.id);
  assert.ok(copy.ok);
  assert.deepEqual((await ML.collectionOf(ben, copy.folder.id)).items.map(it => it.id), asBen.items.map(it => it.id));
  // Deleting a thing takes it out of every collection.
  assert.ok((await L.deleteLesson(ana, made.plan)).ok);
  assert.ok(!(await order()).includes('plan'));
  assert.equal((await q.get("SELECT COUNT(*) n FROM game_folder_items WHERE kind='plan' AND game_id=?", made.plan)).n, 0);
});

test('migration 0153 on a database that already has folders: every folder and its order kept, items become kind game', async () => {
  const entry = dbm.MIGRATIONS.find(m => m[0] === '0153_one_library');
  assert.ok(entry, 'listed');
  const old = new Database(':memory:');
  // The tables 0153 touches, as they were before it.
  old.exec(`CREATE TABLE games (id TEXT PRIMARY KEY, owner_id TEXT, updated_at INTEGER);
    CREATE TABLE game_sets (id TEXT PRIMARY KEY, owner_id TEXT, updated_at INTEGER);
    CREATE TABLE lessons (id TEXT PRIMARY KEY, owner_id TEXT, kind TEXT, updated_at INTEGER);
    CREATE TABLE rubrics (id TEXT PRIMARY KEY, owner_id TEXT, updated_at INTEGER);
    CREATE TABLE live_sets (id TEXT PRIMARY KEY, owner_id TEXT, updated_at INTEGER);
    CREATE TABLE class_lessons (id TEXT PRIMARY KEY, lesson_id TEXT);
    CREATE TABLE game_folders (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, from_lesson TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, school_id TEXT, shared_at INTEGER);
    CREATE TABLE game_folder_items (folder_id TEXT NOT NULL, game_id TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, added_at INTEGER NOT NULL, PRIMARY KEY (folder_id, game_id));
    CREATE INDEX game_folder_items_game ON game_folder_items(game_id);
    INSERT INTO game_folders VALUES ('f1', 'u1', 'Spelling', 0, NULL, 1, 1, NULL, NULL), ('f2', 'u1', 'Maths', 1, NULL, 1, 1, 's1', 5);
    INSERT INTO game_folder_items VALUES ('f1', 'g3', 0, 10), ('f1', 'g1', 1, 11), ('f1', 'g2', 2, 12), ('f2', 'g1', 0, 13);`);
  old.transaction(() => old.exec(entry[1]))();
  assert.deepEqual(old.prepare('SELECT id, name, position, school_id FROM game_folders ORDER BY position').all(), [{ id: 'f1', name: 'Spelling', position: 0, school_id: null }, { id: 'f2', name: 'Maths', position: 1, school_id: 's1' }]);
  assert.deepEqual(old.prepare('SELECT folder_id, kind, game_id, position, added_at FROM game_folder_items ORDER BY folder_id, position').all(), [
    { folder_id: 'f1', kind: 'game', game_id: 'g3', position: 0, added_at: 10 }, { folder_id: 'f1', kind: 'game', game_id: 'g1', position: 1, added_at: 11 },
    { folder_id: 'f1', kind: 'game', game_id: 'g2', position: 2, added_at: 12 }, { folder_id: 'f2', kind: 'game', game_id: 'g1', position: 0, added_at: 13 }]);
  // The new key: the same id may be in a folder once per kind, and an old-style insert (no kind) is a game.
  old.prepare("INSERT INTO game_folder_items(folder_id, kind, game_id, position, added_at) VALUES ('f1', 'board', 'g3', 3, 14)").run();
  old.prepare("INSERT INTO game_folder_items(folder_id, game_id, position, added_at) VALUES ('f2', 'g9', 1, 15)").run();
  assert.equal(old.prepare("SELECT kind FROM game_folder_items WHERE game_id='g9'").get().kind, 'game');
  assert.throws(() => old.prepare("INSERT INTO game_folder_items(folder_id, kind, game_id, position, added_at) VALUES ('f1', 'game', 'g3', 9, 16)").run(), /UNIQUE/);
  assert.ok(old.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='game_folder_items_game'").get(), 'its index is back');
  old.close();
  // And this database ran it once.
  if (q.dialect === 'sqlite') assert.ok(await q.get("SELECT 1 FROM migrations WHERE name='0153_one_library'"));
});

test('every query My library makes uses an index (no full scan of a big table), and none per row', sqliteOnly('EXPLAIN QUERY PLAN'), async () => {
  const seen = [];
  const orig = { all: q.all, get: q.get };
  q.all = (sql, ...p) => { seen.push([sql, p]); return orig.all(sql, ...p); };
  q.get = (sql, ...p) => { seen.push([sql, p]); return orig.get(sql, ...p); };
  try {
    await ML.libraryOf(ana, { classId: cls.id });
    const n1 = seen.length;
    // Twice as many things: the same number of queries.
    await oneOfEach(ana, school);
    seen.length = 0;
    await ML.libraryOf(ana, { classId: cls.id });
    assert.ok(seen.length <= n1 + 2, `no query per row (${n1} then ${seen.length})`);
  } finally { q.all = orig.all; q.get = orig.get; }
  const BIG = /^(SCAN) (games|game_sets|manip_boards|question_sets|question_set_items|lessons|lesson_steps|made_books|made_book_classes|live_sets|rubrics|class_lessons|game_folder_items|homeroom_lessons|school_members|users)\b(?! USING)/;
  const mine = seen.filter(([sql]) => /game_sets|manip_boards|question_sets|lessons|made_book|live_sets|rubrics|class_lessons|homeroom_lessons|FROM games/.test(sql));
  assert.ok(mine.length >= 8, 'the library\'s own queries were seen');
  for (const [sql, p] of mine) {
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...p).map(r => r.detail);
    if (process.env.ML_PLANS) console.log(sql.replace(/\s+/g, ' ').slice(0, 100), '\n   ', plan.join(' | '));
    for (const d of plan) assert.doesNotMatch(d, BIG, `${sql.replace(/\s+/g, ' ').slice(0, 120)}: ${plan.join(' | ')}`);
  }
});
