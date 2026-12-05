// Games in folders, assigned to classes (owner, 17 Nov 2026: "get rid of lessons and instead just have the builder here
// with games that teachers can put in folders and assign", and "the ability to save oomba games to a folder").
//
// A folder belongs to one person (game_folders.owner_id) and holds any game they can see: their own Builder games and
// Oomba's own games. Folders are one level deep and only sort a person's games; putting a game in a folder never
// changes who can play it. Assigning a game to a class is a one-game assignment underneath (a lesson of kind 'game'
// with one game step, assigned with services/lessons.js), so students' scores, due dates, the gradebook and Google
// Classroom all work as they did for lessons.
import { uid, now, audit, q, tx } from '../db.js';
import * as S from './schools.js';
import * as games from './games.js';
import { unlisted } from './game-focus.js';
import * as L from './lessons.js';

import { filterAsync, flatMapAsync, forEachAsync } from '../db/each.js';

const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = code => ({ ok: false, code });
export const MAX_FOLDERS = 100;
export const MAX_IN_FOLDER = 200;
const clean = name => String(name || '').replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);

export const getFolder = async id => (id ? await q.get('SELECT * FROM game_folders WHERE id=?', String(id)) : null) || null;
const owns = (u, f) => !!u && !!f && f.owner_id === u.id;
// ---------------------------------------------------------------- what a folder (a collection) can hold
// docs/decisions.md "One My library (29 Nov)": a collection holds any kind of thing its owner made (services/my-library.js
// says what each kind is). game_folder_items.kind names the kind and game_id the item's id ('game' for every row made
// before, so a folder of games is unchanged). An item that is gone (deleted, archived) is simply not shown or counted.
export const ITEM_KINDS = ['game', 'activity', 'board', 'worksheet', 'plan', 'book', 'quiz', 'rubric'];
/** SQL true when the folder item i still names something that exists (one primary-key lookup per row). */
export const ITEM_EXISTS = `CASE i.kind
  WHEN 'game' THEN EXISTS (SELECT 1 FROM games g WHERE g.id=i.game_id AND g.status!='deleted')
  WHEN 'activity' THEN EXISTS (SELECT 1 FROM game_sets x WHERE x.id=i.game_id)
  WHEN 'board' THEN EXISTS (SELECT 1 FROM manip_boards x WHERE x.id=i.game_id)
  WHEN 'worksheet' THEN EXISTS (SELECT 1 FROM question_sets x WHERE x.id=i.game_id)
  WHEN 'plan' THEN EXISTS (SELECT 1 FROM lessons x WHERE x.id=i.game_id AND x.archived_at IS NULL)
  WHEN 'book' THEN EXISTS (SELECT 1 FROM made_books x WHERE x.id=i.game_id)
  WHEN 'quiz' THEN EXISTS (SELECT 1 FROM live_sets x WHERE x.id=i.game_id AND x.archived_at IS NULL)
  WHEN 'rubric' THEN EXISTS (SELECT 1 FROM rubrics x WHERE x.id=i.game_id)
  ELSE FALSE END`;
/** "kind:id" for an item, or a bare game id (the form a folder's games have always been sent in). -> { kind, id } */
export function refOf(key) {
  const s = String(key || ''), at = s.indexOf(':');
  if (at < 0) return { kind: 'game', id: s };
  const kind = s.slice(0, at);
  return { kind: ITEM_KINDS.includes(kind) ? kind : '', id: s.slice(at + 1) };
}
/** A folder item's key as the page sends it back: the bare id for a game, else "kind:id". */
export const keyOf = (kind, id) => (kind === 'game' ? id : `${kind}:${id}`);
/** Forget an item that was deleted, in every folder that held it (the services that delete things call this). */
export const forgetItem = async (kind, id) => await q.run('DELETE FROM game_folder_items WHERE kind=? AND game_id=?', kind, String(id || ''));

/** A person's folders, in order, each with how many items it holds (`games`, the name it always had; deleted games and
 *  items that are gone are not counted). */
export const foldersOf = async userId => (userId ? await q.all(`SELECT f.*, (SELECT COUNT(*) FROM game_folder_items i
  WHERE i.folder_id=f.id AND ${ITEM_EXISTS}) games FROM game_folders f WHERE f.owner_id=? ORDER BY f.position, f.created_at`, userId) : []);
/** The folders of this person that hold this game (ids), or this item (kind given). */
export const foldersWith = async (userId, gameId, kind = 'game') => new Set((await q.all('SELECT i.folder_id FROM game_folder_items i JOIN game_folders f ON f.id=i.folder_id WHERE f.owner_id=? AND i.kind=? AND i.game_id=?', userId, kind, gameId)).map(r => r.folder_id));

export async function createFolder(u, name) {
  if (!u) return fail('notFound');
  const n = clean(name); if (!n) return fail('folderName');
  if ((await foldersOf(u.id)).length >= MAX_FOLDERS) return fail('tooManyFolders');
  const id = uid(12), t = now();
  const pos = ((await q.get('SELECT COALESCE(MAX(position),-1) m FROM game_folders WHERE owner_id=?', u.id)).m) + 1;
  await q.run('INSERT INTO game_folders(id, owner_id, name, position, created_at, updated_at) VALUES (?,?,?,?,?,?)', id, u.id, n, pos, t, t);
  await audit(u.id, 'gameFolder.create', id);
  return ok({ folder: await getFolder(id) });
}
export async function renameFolder(u, id, name) {
  const f = await getFolder(id); if (!owns(u, f)) return fail('notFound');
  const n = clean(name); if (!n) return fail('folderName');
  await q.run('UPDATE game_folders SET name=?, updated_at=? WHERE id=?', n, now(), f.id);
  return ok({ folder: await getFolder(f.id) });
}
/** Deletes the folder only: its games stay where they are (in My games, on Oomba, in other folders). */
export async function deleteFolder(u, id) {
  const f = await getFolder(id); if (!owns(u, f)) return fail('notFound');
  await tx(async () => { await q.run('DELETE FROM game_folder_items WHERE folder_id=?', f.id); await q.run('DELETE FROM game_folders WHERE id=?', f.id); });
  await audit(u.id, 'gameFolder.delete', f.id);
  return ok();
}
export async function moveFolder(u, id, dir) {
  const f = await getFolder(id); if (!owns(u, f)) return fail('notFound');
  const list = await foldersOf(u.id), i = list.findIndex(x => x.id === f.id), j = i + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= list.length) return ok();
  [list[i], list[j]] = [list[j], list[i]];
  await tx(async () => await forEachAsync(
    list,
    async (x, k) => await q.run('UPDATE game_folders SET position=? WHERE id=?', k, x.id)
  ));
  return ok();
}

/** A new order for the person's folders, as dragged (ids first to last). Ids that are not theirs are ignored; their
 *  folders left out keep their old order after the ones given. */
export async function orderFolders(u, ids) {
  if (!u || !Array.isArray(ids)) return fail('notFound');
  const list = await foldersOf(u.id), byId = new Map(list.map(x => [x.id, x]));
  const given = [...new Set(ids.map(String))].filter(id => byId.has(id));
  const order = [...given, ...list.map(x => x.id).filter(id => !given.includes(id))];
  await tx(async () => await forEachAsync(
    order,
    async (id, k) => await q.run('UPDATE game_folders SET position=? WHERE id=?', k, id)
  ));
  return ok();
}
/** A new order for the items in one of the person's folders, as dragged (first to last: a game's id, or "kind:id" for
 *  anything else); the same rules. */
export async function orderGames(u, folderId, ids) {
  const f = await getFolder(folderId); if (!owns(u, f) || !Array.isArray(ids)) return fail('notFound');
  const have = (await q.all('SELECT kind, game_id FROM game_folder_items WHERE folder_id=? ORDER BY position, added_at', f.id)).map(r => keyOf(r.kind, r.game_id));
  const set = new Set(have), given = [...new Set(ids.map(String))].filter(id => set.has(id));
  const order = [...given, ...have.filter(id => !given.includes(id))];
  await tx(async () => await forEachAsync(
    order,
    async (key, k) => { const r = refOf(key); await q.run('UPDATE game_folder_items SET position=? WHERE folder_id=? AND kind=? AND game_id=?', k, f.id, r.kind, r.id); }
  ));
  return ok({ folder: f });
}

// ---------------------------------------------------------------- sharing a folder with colleagues
/** The schools this person is staff of (teacher or admin): where they may share a folder. */
export const staffSchools = async u => (u ? (await S.schoolsOf(u.id)).filter(s => s.role === 'teacher' || s.role === 'admin') : []);
/** May this person open this folder? Its owner, or staff of the school it is shared with. */
export const canSee = async (u, f) => owns(u, f) || (!!u && !!f && !!f.school_id && (await staffSchools(u)).some(s => s.id === f.school_id));
/** Share a folder with one of the owner's schools (schoolId), or stop sharing it (schoolId empty). */
export async function shareFolder(u, id, schoolId) {
  const f = await getFolder(id); if (!owns(u, f)) return fail('notFound');
  const sid = String(schoolId || '');
  if (!sid) { await q.run('UPDATE game_folders SET school_id=NULL, shared_at=NULL WHERE id=?', f.id); await audit(u.id, 'gameFolder.unshare', f.id); return ok({ folder: await getFolder(f.id) }); }
  if (!(await staffSchools(u)).some(s => s.id === sid)) return fail('notFound');
  await q.run('UPDATE game_folders SET school_id=?, shared_at=? WHERE id=?', sid, now(), f.id);
  await audit(u.id, 'gameFolder.share', f.id, { school: sid });
  return ok({ folder: await getFolder(f.id) });
}
/** Folders colleagues shared with this person's schools (never their own), newest first, with the owner's name and how
 *  many of the games this person can open. */
export async function sharedWith(u) {
  const ids = (await staffSchools(u)).map(s => s.id); if (!ids.length) return [];
  const rows = await q.all(`SELECT f.*, s.name school_name, COALESCE(NULLIF(m.roster_name,''), us.display_name, us.username) owner_name FROM game_folders f
    JOIN schools s ON s.id=f.school_id JOIN users us ON us.id=f.owner_id LEFT JOIN school_members m ON m.school_id=f.school_id AND m.user_id=f.owner_id
    WHERE f.school_id IN (${ids.map(() => '?').join(',')}) AND f.owner_id!=? AND f.shared_at IS NOT NULL ORDER BY f.shared_at DESC LIMIT 200`, ...ids, u.id);
  return await Promise.all(rows.map(async f => ({
    ...f,
    games: (await gamesIn(u, f.id)).length + (await othersIn(u, f.id)).length
  })));
}
/** Copy a folder this person can see into their own folders: the same name, the games they can open. */
export async function copyFolder(u, id) {
  const f = await getFolder(id); if (!(await canSee(u, f))) return fail('notFound');
  const list = await gamesIn(u, f.id);
  const made = await createFolder(u, f.name); if (!made.ok) return made;
  for (const g of list.slice(0, MAX_IN_FOLDER)) await addGame(u, made.folder.id, g.id);
  // Its other items this person can open too (a colleague's shared lesson plan, quiz set or rubric), in their order.
  const more = (await othersIn(u, f.id)).slice(0, Math.max(0, MAX_IN_FOLDER - list.length));
  for (const r of more) await addItem(u, made.folder.id, r.kind, r.id);
  await audit(u.id, 'gameFolder.copy', made.folder.id, { from: f.id });
  return ok({ folder: made.folder, count: Math.min(list.length + more.length, MAX_IN_FOLDER) });
}

/** A game a person may put in a folder: one they can see that is not deleted (their own drafts included). */
const saveable = async (u, g) => !!g && g.status !== 'deleted' && (await games.canView(u, g));
export async function addGame(u, folderId, gameId) {
  const f = await getFolder(folderId); if (!owns(u, f)) return fail('notFound');
  const g = await games.getGame(String(gameId || '')); if (!(await saveable(u, g))) return fail('pickGame');
  if (await q.get("SELECT 1 FROM game_folder_items WHERE folder_id=? AND kind='game' AND game_id=?", f.id, g.id)) return ok({ already: true, folder: f, game: g });
  const n = (await q.get('SELECT COUNT(*) n FROM game_folder_items WHERE folder_id=?', f.id)).n;
  if (n >= MAX_IN_FOLDER) return fail('folderFull');
  const p = ((await q.get('SELECT COALESCE(MAX(position), -1) m FROM game_folder_items WHERE folder_id=?', f.id)).m) + 1;
  await q.run("INSERT INTO game_folder_items(folder_id, kind, game_id, position, added_at) VALUES (?,'game',?,?,?) ON CONFLICT(folder_id, kind, game_id) DO NOTHING", f.id, g.id, Math.max(n, p), now());
  await q.run('UPDATE game_folders SET updated_at=? WHERE id=?', now(), f.id);
  return ok({ folder: f, game: g });
}
export async function removeGame(u, folderId, gameId) {
  const f = await getFolder(folderId); if (!owns(u, f)) return fail('notFound');
  await q.run("DELETE FROM game_folder_items WHERE folder_id=? AND kind='game' AND game_id=?", f.id, String(gameId || ''));
  return ok({ folder: f });
}
/** The games in a folder (its owner's, or one shared with them), in the order they were added, that this person can open.
 *  A hidden official game (ARCADE off) only when one of their classes has it assigned (game-focus.js mayListHidden): it
 *  stays in the folder and comes back when the arcade does. */
export async function gamesIn(u, folderId) {
  const f = await getFolder(folderId); if (!(await canSee(u, f))) return [];
  return await filterAsync(
    await q.all(`SELECT g.* FROM game_folder_items i JOIN games g ON g.id=i.game_id WHERE i.folder_id=? AND i.kind='game' AND g.status!='deleted' ORDER BY i.position, i.added_at`, f.id),
    async g => (await games.canView(u, g)) && !(await unlisted(u, g))
  );
}

// ---------------------------------------------------------------- other kinds of items in a folder
/** May this person put this item in a folder, or open it in someone's shared folder? Their own (the item's owner), or,
 *  for the kinds a school shares (lesson plans, quiz sets, rubrics), one shared with a school they are staff of: the
 *  rules those pages already have. Never a game (games.canView decides those). */
export async function canOpenItem(u, kind, id) {
  if (!u || !ITEM_KINDS.includes(kind) || kind === 'game') return false;
  const sid = String(id || '');
  if (kind === 'activity') return !!(await q.get('SELECT 1 FROM game_sets WHERE id=? AND owner_id=?', sid, u.id));
  if (kind === 'board') return !!(await q.get('SELECT 1 FROM manip_boards WHERE id=? AND owner_id=?', sid, u.id));
  if (kind === 'worksheet') return !!(await q.get("SELECT 1 FROM question_sets WHERE id=? AND owner_id=? AND purpose IN ('worksheet','test')", sid, u.id));
  if (kind === 'book') return !!(await q.get('SELECT 1 FROM made_books WHERE id=? AND owner_id=?', sid, u.id));
  const r = kind === 'plan' ? await q.get("SELECT owner_id, school_id, shared FROM lessons WHERE id=? AND kind='lesson' AND archived_at IS NULL", sid)
    : kind === 'quiz' ? await q.get('SELECT owner_id, school_id, shared FROM live_sets WHERE id=? AND archived_at IS NULL', sid)
      : await q.get('SELECT owner_id, school_id, shared FROM rubrics WHERE id=?', sid);
  return !!r && (r.owner_id === u.id || (!!r.shared && !!r.school_id && (await staffSchools(u)).some(s => s.id === r.school_id)));
}
/** The items in a folder that are not games, in its order, that this person can open: [{ kind, id, position }]. */
export async function othersIn(u, folderId) {
  const f = await getFolder(folderId); if (!(await canSee(u, f))) return [];
  return await filterAsync(
    await q.all(`SELECT i.kind, i.game_id id, i.position FROM game_folder_items i WHERE i.folder_id=? AND i.kind!='game' AND ${ITEM_EXISTS} ORDER BY i.position, i.added_at`, f.id),
    async r => await canOpenItem(u, r.kind, r.id)
  );
}
/** Every item in a folder, in its order (games and the rest), that this person can open: [{ kind, id }]. */
export async function itemsIn(u, folderId) {
  const f = await getFolder(folderId); if (!(await canSee(u, f))) return [];
  const gameIds = new Set((await gamesIn(u, f.id)).map(g => g.id)), others = new Set((await othersIn(u, f.id)).map(r => `${r.kind}:${r.id}`));
  return (await q.all('SELECT kind, game_id id FROM game_folder_items WHERE folder_id=? ORDER BY position, added_at', f.id))
    .filter(r => (r.kind === 'game' ? gameIds.has(r.id) : others.has(`${r.kind}:${r.id}`)));
}
/** Put one of one's things (any kind; a game goes through addGame) in one of one's folders, at the end. */
export async function addItem(u, folderId, kind, id) {
  if (kind === 'game') return await addGame(u, folderId, id);
  const f = await getFolder(folderId); if (!owns(u, f)) return fail('notFound');
  if (!(await canOpenItem(u, kind, id))) return fail('pickGame');
  const sid = String(id);
  if (await q.get('SELECT 1 FROM game_folder_items WHERE folder_id=? AND kind=? AND game_id=?', f.id, kind, sid)) return ok({ already: true, folder: f });
  if ((await q.get('SELECT COUNT(*) n FROM game_folder_items WHERE folder_id=?', f.id)).n >= MAX_IN_FOLDER) return fail('folderFull');
  const p = ((await q.get('SELECT COALESCE(MAX(position), -1) m FROM game_folder_items WHERE folder_id=?', f.id)).m) + 1;
  await q.run('INSERT INTO game_folder_items(folder_id, kind, game_id, position, added_at) VALUES (?,?,?,?,?) ON CONFLICT(folder_id, kind, game_id) DO NOTHING', f.id, kind, sid, p, now());
  await q.run('UPDATE game_folders SET updated_at=? WHERE id=?', now(), f.id);
  return ok({ folder: f });
}
/** Take an item out of one of one's folders (the item itself stays). */
export async function removeItem(u, folderId, kind, id) {
  if (kind === 'game') return await removeGame(u, folderId, id);
  const f = await getFolder(folderId); if (!owns(u, f) || !ITEM_KINDS.includes(kind)) return fail('notFound');
  await q.run('DELETE FROM game_folder_items WHERE folder_id=? AND kind=? AND game_id=?', f.id, kind, String(id || ''));
  return ok({ folder: f });
}

// ---------------------------------------------------------------- assigning a game to a class
/** The classes this person may assign to: the ones they teach, then the classes of schools they run. */
export async function assignClasses(u) {
  const mine = await S.classesOf(u.id, 'teacher');
  const more = (await flatMapAsync(await S.adminSchools(u), async s => await S.classesOfSchool(s.id))).filter(c => !mine.some(m => m.id === c.id));
  return await filterAsync(
    [...mine, ...more],
    async c => !c.archived_at && (await S.canManageClass(u, c))
  );
}
/** Can this class play this game? An Oomba game (published, public, not course-only), or the teacher's own Builder game
 *  once it is published: public, school-wide, or for classes (then this class is added to its list). A draft, or one
 *  kept private, must be published first. -> { ok, game, share? } | { ok: false, code } */
export async function assignable(u, g, c) {
  if (!g || g.status === 'deleted' || !(await games.canView(u, g))) return fail('pickGame');
  if (g.source === 'seed') return g.status === 'published' && g.visibility === 'public' && !g.course_only ? ok({ game: g }) : fail('pickGame');
  if (g.status !== 'published' || !g.published_version_id || g.hidden_reason) return fail('publishFirst');
  if (g.visibility === 'public' && (await games.publicReachesClass(g, c.id))) return ok({ game: g });
  if (g.visibility === 'school') return (games.legacySchool(g) ? await games.publicReachesClass(g, c.id) : await S.membership(c.school_id, g.owner_id)) ? ok({ game: g }) : fail('publishFirst');
  if (g.visibility === 'class') return g.owner_id === u.id || (await games.gameLiveInClass(g.id, c.id)) ? ok({ game: g, share: !(await games.gameLiveInClass(g.id, c.id)) }) : fail('publishFirst');
  return fail('publishFirst');
}
/** The open assignment of this game in this class, if there is one. */
export const assignmentOf = async (classId, gameId, options = null) => (await q.get(`SELECT cl.* FROM class_lessons cl JOIN lessons l ON l.id=cl.lesson_id JOIN lesson_steps s ON s.lesson_id=l.id
  WHERE cl.class_id=? AND cl.removed_at IS NULL AND l.kind='game' AND s.kind='game' AND s.game_id=?${options === null ? '' : ' AND s.options=?'} LIMIT 1`, classId, gameId, ...(options === null ? [] : [options]))) || null;
/** Assign one game to a class (optionally due on a day): a 'game' lesson with the game as its one step. Assigning the same
 *  game to the same class again is refused (alreadyAssigned), so a class never has it twice. students: [] (the whole
 *  class) or ids of the class's students (lessons.assign checks them; a refused list leaves nothing behind).
 *  -> { ok, classLesson, game } | { ok: false, code, className? } */
/** body: the teacher's words on the game step (Homeroom's instructions; the lesson page shows them). again: the caller
 *  checked for itself that no student gets the game twice (Homeroom hands a game to one group today, another tomorrow). */
/** restore: bring back the class lesson this game (with these options) had in the class before it was removed, with its
 *  students' work (lessons.js assignAgain), instead of making a fresh one; a function (classLessonId) -> bool picks
 *  which removed ones may come back (Homeroom: a handout's own, a Homeroom lesson's own versions). The result has
 *  restored: true then. */
export async function assignGame(
  u,
  classId,
  gameId,
  { dueAt = null, opensAt = null, options = '', title: named = '', summary = '', students = [], body = '', again = false, restore = true } = {}
) {
  const c = await S.getClass(String(classId || ''));
  if (!c || c.archived_at || !(await S.canManageClass(u, c))) return fail('notFound');
  const g = await games.getGame(String(gameId || ''));
  const a = await assignable(u, g, c); if (!a.ok) return a;
  // A game that opens at a teacher's problem or question set (options; Algebra Builder) may be in a class once per
  // problem or set, named after it (named); any other game once.
  const had = again ? null : await assignmentOf(c.id, g.id, options ? options : null);
  if (had) {
    // Already there for some students only (a Hub handout to a desk or a group, an Assign to some students): the class
    // never gets it twice, so the same assignment is widened to the whole class, or to the students added (the pilot
    // playthrough, 5 Dec 2026: a one-student handout made Assign to the whole class refuse). Refused only when everyone
    // picked already has it.
    const now_ = (await q.all('SELECT user_id FROM class_lesson_students WHERE class_lesson_id=?', had.id)).map(r => r.user_id);
    const add = (students || []).filter(id => !now_.includes(id));
    if (!now_.length || (students && students.length && !add.length)) return { ok: false, code: 'alreadyAssigned', className: c.name };
    const r = await L.updateAssignment(u, had.id, { students: students && students.length ? [...now_, ...add] : [], ...(dueAt ? { dueAt } : {}), ...(opensAt ? { opensAt } : {}) });
    if (!r.ok) return r;
    if (!(students && students.length)) await q.run("UPDATE homeroom_handouts SET target='all' WHERE class_lesson_id=?", had.id);
    await audit(u.id, 'lesson.assignGame', had.lesson_id, { game: g.slug || g.id, class: c.id, widened: true });
    return ok({ classLesson: (await L.getClassLesson(had.id)) || had, game: g, class: c, widened: true });
  }
  const title = String(named || g.title).slice(0, 100);
  // summary: a line under the title on the class and progress pages (an Arithmetic Lab activity's own name is the title,
  // and "Long division, 16 problems, Guided" this line)
  const back = restore ? await L.assignAgain(u, c.id, { kind: 'game', stepKind: 'game', gameId: g.id, options },
    { title, summary: String(summary || ''), body, dueAt, opensAt, students, ...(typeof restore === 'function' ? { restore } : {}) }) : null;
  if (back && !back.ok) return back;
  if (back) {
    if (a.share) await S.setGameClasses(g.id, [...new Set([...(await q.all('SELECT class_id FROM game_classes WHERE game_id=? AND removed_at IS NULL', g.id)).map(x => x.class_id), c.id])], u.id);
    await audit(u.id, 'lesson.assignGame', back.classLesson.lesson_id, { game: g.slug || g.id, class: c.id, restored: true });
    return ok({ classLesson: back.classLesson, game: g, class: c, restored: true, workBack: back.workBack });
  }
  const made = await L.createLesson(u, c.school_id, { title, summary: String(summary || '').slice(0, 200), kind: 'game' });
  if (!made.ok) return made;
  const step = await L.addStep(u, made.lesson.id, { kind: 'game', gameId: g.id, title, options, ...(body ? { body } : {}) });
  if (!step.ok) { await L.deleteLesson(u, made.lesson.id); return step; }
  const r = await L.assign(u, c.id, made.lesson.id, { dueAt, opensAt, students });
  if (!r.ok) { await L.deleteLesson(u, made.lesson.id); return r; }
  if (a.share) await S.setGameClasses(g.id, [...new Set([...(await q.all('SELECT class_id FROM game_classes WHERE game_id=? AND removed_at IS NULL', g.id)).map(x => x.class_id), c.id])], u.id);
  await audit(u.id, 'lesson.assignGame', made.lesson.id, { game: g.slug || g.id, class: c.id });
  return ok({ classLesson: r.classLesson, game: g, class: c });
}
