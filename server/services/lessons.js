// Lesson plans: each teacher has a library per school (folders inside folders, lessons in the order they choose),
// lessons are lists of steps (play a game, build a game, read, answer a question), and lessons are assigned to classes, grouped in units.
//
// Who can do what:
//   the lesson's owner (while staff of its school) and that school's admins   edit, move, delete, share
//   staff of the school                                                       see lessons shared with the school, copy them
//   a class's teachers / school admins                                        assign lessons to the class, units, order, dates
//   students of the class                                                     see assigned lessons once they are open
// Assigned lessons are live links: editing the lesson changes it for every class. A lesson is in a class at most once;
// removing it from the class keeps the students' work (class_lessons.removed_at), and assigning it again brings it back.
import { uid, now, audit, q, tx } from '../db.js';
import { moveRows } from '../db/merge.js';
import * as S from './schools.js';
import * as games from './games.js';
import * as CSTA from '../standards/csta.js';
import { cleanOptions } from './play-params.js';
import { TEMPLATE_KEYS } from '../builder/catalog.js';
import * as R from './rubrics.js';

import { filterAsync, findAsync, forEachAsync } from '../db/each.js';

export const STEP_KINDS = ['game', 'build', 'text', 'question'];
/** Step kinds that may carry CSTA standards (lesson_steps.standards): a game step evidences them when played, a question
 *  step when answered, a build step when handed in (docs/cs-quest.md). */
export const STANDARDS_KINDS = ['game', 'question', 'build'];
/** Step kinds a teacher marks against a rubric (lesson_steps.rubric; progress.review marks). */
export const RUBRIC_KINDS = ['question', 'build'];
/** A rubric: at most this many lines, each with a short name, the CSTA ids it evidences and up to four level descriptors. */
export const RUBRIC_LIMITS = Object.freeze({ lines: 8, line: 80, levels: 4, level: 200, ids: 8 });
/** A catalogue lesson key (lessons.template_key): "csq-1b-1.2" and the like. */
const TEMPLATE_KEY = /^[a-z0-9][a-z0-9._-]{0,59}$/;
/** A question set as homework (LIVE_HOMEWORK; classlive-sets.homework): made only from a set, with a snapshot of its
 *  items (lesson_steps.items), so later set edits never change work in progress. Its title, text and minutes can be
 *  edited like any step; its questions can't. Answers are checked by the server (progress.quizAnswer). */
export const QUIZ_KIND = 'quiz';
/** Figure questions (services/figures-steps.js): made by Assign in the Figures worksheet builder, or by "Save to lesson"
 *  from the lesson editor's "Figure questions" step (the same gate as /figures: every school staff member), always with a snapshot
 *  of the questions (lesson_steps.items) and the Oomba Figures version they are drawn with (of_version), so later set
 *  edits never change it until the teacher saves again. Never made by addStep; its title, text and minutes can be
 *  edited like a quiz step's. Answers are marked by the server (progress.figuresAnswer); show_answers is the teacher's
 *  "Show answers after the due date". */
export const FIGURES_KIND = 'figures';
/** A Mistake Hunt passage set handed in for a grade (services/proof-steps.js): made only by "Assign to class" with
 *  "Hand in for a grade", always with a snapshot of the passages, their mistakes, keys and why lines
 *  (lesson_steps.items), so later edits to the set never change it. Marked by the server (progress.proofAnswer);
 *  show_answers is the teacher's "Show answers after the due date", as for a figures step. */
export const PROOF_KIND = 'proofread';
/** Manipulatives practice (services/manip-tasks.js; docs/decisions.md "Manipulatives: tasks you can practice and
 *  assign"): made only by a Manipulatives task's Assign (or a Homeroom handout of one), with a snapshot of which tasks and
 *  how many questions of each (lesson_steps.items: { v, tasks: [id], n }). Each student gets their own seeded variations;
 *  the server checks every answer (progress.manipAnswer: marks one character a question, score = % right first time). */
export const MANIP_KIND = 'manip';
/** Grammar Lab work (services/grammar-lab-assign.js): made only by Grammar Lab's Assign (or a Hub handout of a unit),
 *  with a snapshot of what was assigned (lesson_steps.items: { v, what: 'unit' | 'topic' | 'room', unit, band, topic?,
 *  topics }). Done only by the course: a topic when it is mastered, a unit when all its topics are, a room when it is
 *  passed (the server checks it); step_progress is written by the course, never by the student's Mark done. */
export const GRAMMAR_KIND = 'grammar';
/** Step kinds made from a snapshot (never from the step editor): their questions can't be edited there. */
export const SNAPSHOT_KINDS = [QUIZ_KIND, FIGURES_KIND, PROOF_KIND, MANIP_KIND, GRAMMAR_KIND];
/** Snapshot kinds a student hands in once and the server marks (marks '1'/'0', score = % right), with "Show answers
 *  after the due date" (lesson_steps.show_answers). */
export const HANDIN_KINDS = [FIGURES_KIND, PROOF_KIND];
const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = code => ({ ok: false, code });
const clip = (s, n) => String(s == null ? '' : s).replace(/[ \t]+/g, ' ').trim().slice(0, n);
const clipText = (s, n) => String(s == null ? '' : s).replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const nextPos = async (table, where, ...params) => ((await q.get(`SELECT COALESCE(MAX(position), -1) + 1 p FROM ${table} WHERE ${where}`, ...params)).p);
const isStaffOf = async (u, schoolId) => { const r = await S.roleIn(u, schoolId); return r === 'admin' || r === 'teacher'; };

// ---------------------------------------------------------------- lookups
export const getFolder = async id => (id ? await q.get('SELECT * FROM lesson_folders WHERE id=?', id) : null) || null;
export const getLesson = async id => (id ? await q.get('SELECT * FROM lessons WHERE id=?', id) : null) || null;
export const getStep = async id => (id ? await q.get('SELECT * FROM lesson_steps WHERE id=?', id) : null) || null;
export const getUnit = async id => (id ? await q.get('SELECT * FROM class_units WHERE id=?', id) : null) || null;
/** Rows read from class_lessons for display or progress carry tz: the school's time zone (IANA name) or null when it
 *  isn't set, so isOpen() and dueState() count days where the school is. One join per query, never a lookup per row. */
const SCHOOL_OF = 'JOIN classrooms c ON c.id=cl.class_id LEFT JOIN schools sch ON sch.id=c.school_id';
function withZones(rows) {
  const seen = new Map();
  for (const r of rows) {
    const k = r.school_settings || '';
    let tz = seen.get(k); if (tz === undefined) { tz = S.zoneOf({ settings: k }); seen.set(k, tz); }
    r.tz = tz; delete r.school_settings;
  }
  return rows;
}
/** An assignment that is still in its class (removed ones are invisible everywhere except to assign(), which revives them). */
export const getClassLesson = async id => (id ? withZones(await q.all(`SELECT cl.*, sch.settings school_settings FROM class_lessons cl ${SCHOOL_OF} WHERE cl.id=? AND cl.removed_at IS NULL`, id))[0] : null) || null;
export const steps = async lessonId => await q.all(`SELECT s.*, g.slug game_slug, g.title game_title, g.icon game_icon, g.status game_status, g.visibility game_visibility,
    g.owner_id game_owner, g.published_version_id game_live, g.hidden_reason game_hidden, g.source game_source
  FROM lesson_steps s LEFT JOIN games g ON g.id=s.game_id WHERE s.lesson_id=? ORDER BY s.position, s.created_at`, lessonId);

// ---------------------------------------------------------------- permissions
export async function canEditLesson(u, l) {
  if (!u || !l) return false;
  if (await S.canManageSchool(u, l.school_id)) return true;
  return l.owner_id === u.id && (await isStaffOf(u, l.school_id));
}
export const canSeeShared = async (u, l) => !!(u && l && l.shared && !l.archived_at && (await isStaffOf(u, l.school_id)));
const ownsFolder = async (u, f) => !!(u && f && f.owner_id === u.id && (await isStaffOf(u, f.school_id)));

// ---------------------------------------------------------------- folders
export const foldersOf = async (ownerId, schoolId) => await q.all('SELECT * FROM lesson_folders WHERE owner_id=? AND school_id=? ORDER BY position, lower(name)', ownerId, schoolId);
/** Folders as a flat list in tree order with depth, for menus. */
export async function folderTree(ownerId, schoolId) {
  const all = await foldersOf(ownerId, schoolId), out = [];
  const walk = (parent, depth) => all.filter(f => (f.parent_id || null) === parent).forEach(f => { out.push({ ...f, depth }); walk(f.id, depth + 1); });
  walk(null, 0);
  return out;
}
export async function createFolder(u, schoolId, { name, parentId = null }) {
  if (!(await isStaffOf(u, schoolId))) return fail('notFound');
  const n = clip(name, 60); if (!n) return fail('folderName');
  if (parentId) { const p = await getFolder(parentId); if (!(await ownsFolder(u, p)) || p.school_id !== schoolId) return fail('notFound'); }
  const id = uid(10);
  await q.run('INSERT INTO lesson_folders(id, school_id, owner_id, parent_id, name, position, created_at) VALUES (?,?,?,?,?,?,?)', id, schoolId, u.id, parentId || null, n,
    await nextPos('lesson_folders', 'owner_id=? AND school_id=? AND parent_id IS NOT DISTINCT FROM ?', u.id, schoolId, parentId || null), now());
  return ok({ folder: await getFolder(id) });
}
export async function renameFolder(u, folderId, name) {
  const f = await getFolder(folderId); if (!(await ownsFolder(u, f))) return fail('notFound');
  const n = clip(name, 60); if (!n) return fail('folderName');
  await q.run('UPDATE lesson_folders SET name=? WHERE id=?', n, f.id);
  return ok();
}
/** Delete a folder: what was inside moves up to its parent (nothing is lost). */
export async function deleteFolder(u, folderId) {
  const f = await getFolder(folderId); if (!(await ownsFolder(u, f))) return fail('notFound');
  await tx(async () => {
    await q.run('UPDATE lesson_folders SET parent_id=? WHERE parent_id=?', f.parent_id || null, f.id);
    await q.run('UPDATE lessons SET folder_id=? WHERE folder_id=?', f.parent_id || null, f.id);
    await q.run('DELETE FROM lesson_folders WHERE id=?', f.id);
  });
  return ok();
}
/** Move a folder into another one (or to the top). Never into itself or its own subfolders. */
export async function moveFolder(u, folderId, parentId) {
  const f = await getFolder(folderId); if (!(await ownsFolder(u, f))) return fail('notFound');
  if (parentId) {
    const p = await getFolder(parentId); if (!(await ownsFolder(u, p)) || p.school_id !== f.school_id) return fail('notFound');
    for (let x = p; x; x = await getFolder(x.parent_id)) if (x.id === f.id) return fail('folderLoop');
  }
  await q.run('UPDATE lesson_folders SET parent_id=?, position=? WHERE id=?', parentId || null, await nextPos('lesson_folders', 'owner_id=? AND school_id=? AND parent_id IS NOT DISTINCT FROM ?', f.owner_id, f.school_id, parentId || null), f.id);
  return ok();
}

// ---------------------------------------------------------------- lessons
const LESSON_COLS = `l.*, (SELECT COUNT(*) FROM lesson_steps s WHERE s.lesson_id=l.id) steps,
  (SELECT COUNT(*) FROM class_lessons cl JOIN classrooms c ON c.id=cl.class_id WHERE cl.lesson_id=l.id AND cl.removed_at IS NULL) assigned`;
export const lessonsIn = async (ownerId, schoolId, folderId = null) => await q.all(`SELECT ${LESSON_COLS} FROM lessons l WHERE l.owner_id=? AND l.school_id=? AND l.folder_id IS NOT DISTINCT FROM ? AND l.archived_at IS NULL
  ORDER BY l.position, l.created_at`, ownerId, schoolId, folderId || null);
export const allLessonsOf = async (ownerId, schoolId) => await q.all(`SELECT ${LESSON_COLS} FROM lessons l WHERE l.owner_id=? AND l.school_id=? AND l.archived_at IS NULL ORDER BY lower(l.title)`, ownerId, schoolId);
/** Lessons that were in a class and were removed (not in it now): any teacher of the class can bring them back. */
export const removedFrom = async classId => await q.all(`SELECT DISTINCT l.id, l.title FROM class_lessons cl JOIN lessons l ON l.id=cl.lesson_id
  WHERE cl.class_id=? AND cl.removed_at IS NOT NULL AND l.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM class_lessons x WHERE x.class_id=cl.class_id AND x.lesson_id=cl.lesson_id AND x.removed_at IS NULL)
  ORDER BY lower(l.title)`, classId);
/** Lessons colleagues shared with the school (not the viewer's own). */
export const sharedLessons = async (u, schoolId) => await q.all(`SELECT ${LESSON_COLS}, COALESCE(NULLIF(m.roster_name,''), u.display_name) owner_name FROM lessons l JOIN users u ON u.id=l.owner_id
  LEFT JOIN school_members m ON m.school_id=l.school_id AND m.user_id=l.owner_id WHERE l.school_id=? AND l.shared=1 AND l.archived_at IS NULL AND l.owner_id!=? ORDER BY l.updated_at DESC LIMIT 200`, schoolId, u.id);
/** A lesson's own fields, cleaned: the given ones over the old row's (a new lesson has no old row). templateKey /
 *  templateVersion say which catalogue lesson (CS Quest) and version a library copy was made from ('' / 0 = none).
 *  -> { ok, v: { title, summary, subject, grade, objectives, shared, template_key, template_version } } | { ok: false, code } */
export function cleanLesson(fields = {}, old = {}) {
  const v = {
    title: fields.title !== undefined ? clip(fields.title, 100) : old.title || '',
    summary: fields.summary !== undefined ? clipText(fields.summary, 600) : old.summary || '',
    subject: fields.subject !== undefined ? clip(fields.subject, 40) : old.subject || '',
    grade: fields.grade !== undefined ? clip(fields.grade, 12) : old.grade || '',
    objectives: fields.objectives !== undefined ? clipText(fields.objectives, 1000) : old.objectives || '',
    shared: fields.shared !== undefined ? (fields.shared ? 1 : 0) : old.shared || 0,
    template_key: fields.templateKey !== undefined ? clip(fields.templateKey, 60).toLowerCase() : old.template_key || '',
    template_version: fields.templateVersion !== undefined ? Math.max(0, Math.floor(+fields.templateVersion || 0)) : old.template_version || 0,
  };
  if (!v.title) return fail('lessonTitle');
  if (v.template_key && !TEMPLATE_KEY.test(v.template_key)) return fail('templateKey');
  if (!v.template_key) v.template_version = 0;
  return ok({ v });
}
/** What a lesson row is (0085_game_folders): 'game' (one assigned game), 'course' (a ready-made course's copy),
 *  'homework' (a live question set sent as homework), 'lesson' (a teacher-made lesson, no longer offered), 'story' (one
 *  Story Library book: services/library.js), 'figures' (a Figures worksheet: services/figures-steps.js). */
export const LESSON_KINDS = ['lesson', 'game', 'course', 'homework', 'story', 'figures', 'proofread', 'manip', 'grammar'];
export async function createLesson(
  u,
  schoolId,
  { title, folderId = null, summary = '', subject = '', grade = '', objectives = '', templateKey = '', templateVersion = 0, kind = '' }
) {
  if (!(await isStaffOf(u, schoolId))) return fail('notFound');
  const c = cleanLesson({ title, summary, subject, grade, objectives, templateKey, templateVersion }); if (!c.ok) return c;
  if (folderId) { const f = await getFolder(folderId); if (!(await ownsFolder(u, f)) || f.school_id !== schoolId) return fail('notFound'); }
  const id = uid(10), t = now(), v = c.v;
  await q.run(`INSERT INTO lessons(id, school_id, owner_id, folder_id, title, summary, subject, grade, objectives, position, created_at, updated_at, template_key, template_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, schoolId, u.id, folderId || null, v.title, v.summary, v.subject, v.grade, v.objectives,
    await nextPos('lessons', 'owner_id=? AND school_id=? AND folder_id IS NOT DISTINCT FROM ?', u.id, schoolId, folderId || null), t, t, v.template_key, v.template_version);
  const k = LESSON_KINDS.includes(kind) ? kind : v.template_key ? 'course' : 'lesson';
  if (k !== 'lesson') await q.run('UPDATE lessons SET kind=? WHERE id=?', k, id);
  await audit(u.id, 'lesson.create', id, { school: schoolId, ...(v.template_key ? { template: v.template_key, version: v.template_version } : {}) });
  return ok({ lesson: await getLesson(id) });
}
export async function updateLesson(u, lessonId, fields = {}) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  const c = cleanLesson(fields, l); if (!c.ok) return c;
  const v = c.v;
  // A rubric for the whole lesson (services/rubrics.js): one the teacher can edit, from the lesson's school; '' takes it off.
  const rubricId = await R.attachId(u, l.school_id, fields.rubricId, l.rubric_id || null);
  if (rubricId === false) return fail('rubricPick');
  await q.run('UPDATE lessons SET title=?, summary=?, subject=?, grade=?, objectives=?, shared=?, template_key=?, template_version=?, rubric_id=?, updated_at=? WHERE id=?',
    v.title, v.summary, v.subject, v.grade, v.objectives, v.shared, v.template_key, v.template_version, rubricId, now(), l.id);
  return ok({ lesson: await getLesson(l.id) });
}
const touch = async lessonId => await q.run('UPDATE lessons SET updated_at=? WHERE id=?', now(), lessonId);
/** Delete a lesson, its steps, and its assignments to classes. */
export async function deleteLesson(u, lessonId) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  await tx(async () => {
    await q.run('DELETE FROM step_progress WHERE class_lesson_id IN (SELECT id FROM class_lessons WHERE lesson_id=?)', l.id);
    await R.forgetLesson(l.id);
    await q.run('DELETE FROM gc_posts WHERE class_lesson_id IN (SELECT id FROM class_lessons WHERE lesson_id=?)', l.id); // Google Classroom posts
    await q.run('DELETE FROM gc_grades WHERE class_lesson_id IN (SELECT id FROM class_lessons WHERE lesson_id=?)', l.id); // and the grades they sent
    await q.run('DELETE FROM class_lessons WHERE lesson_id=?', l.id); await q.run('DELETE FROM lesson_steps WHERE lesson_id=?', l.id); await q.run('DELETE FROM lessons WHERE id=?', l.id);
    await q.run("DELETE FROM game_folder_items WHERE kind='plan' AND game_id=?", l.id);   // out of every collection (game-folders.js)
    await q.run('DELETE FROM lesson_standards WHERE lesson_id=?', l.id);
    // A Figure step's questions while they were edited (question_sets of purpose 'lesson', services/figures-steps.js).
    await q.run("DELETE FROM question_set_items WHERE set_id IN (SELECT id FROM question_sets WHERE lesson_id=? AND purpose='lesson')", l.id);
    await q.run("DELETE FROM question_sets WHERE lesson_id=? AND purpose='lesson'", l.id);
  });
  await audit(u.id, 'lesson.delete', l.id, { title: l.title });
  return ok();
}
export async function moveLesson(u, lessonId, folderId) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l)) || l.owner_id !== u.id) return fail('notFound');
  if (folderId) { const f = await getFolder(folderId); if (!(await ownsFolder(u, f)) || f.school_id !== l.school_id) return fail('notFound'); }
  await q.run('UPDATE lessons SET folder_id=?, position=? WHERE id=?', folderId || null, await nextPos('lessons', 'owner_id=? AND school_id=? AND folder_id IS NOT DISTINCT FROM ?', l.owner_id, l.school_id, folderId || null), l.id);
  return ok();
}
/** Swap an item with its neighbour (dir -1 = up, 1 = down) among rows that share the same scope. */
async function shift(table, id, dir, scopeSql, scopeParams) {
  const rows = await q.all(`SELECT id, position FROM ${table} WHERE ${scopeSql} ORDER BY position, rowid`, ...scopeParams);
  const i = rows.findIndex(r => r.id === id), j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= rows.length) return false;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  await tx(async () => await forEachAsync(
    rows,
    async (r, k) => await q.run(`UPDATE ${table} SET position=? WHERE id=?`, k, r.id)
  ));
  return true;
}
export async function reorderLesson(u, lessonId, dir) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  await shift('lessons', l.id, dir, 'owner_id=? AND school_id=? AND folder_id IS NOT DISTINCT FROM ? AND archived_at IS NULL', [l.owner_id, l.school_id, l.folder_id || null]);
  return ok();
}
export async function reorderFolder(u, folderId, dir) {
  const f = await getFolder(folderId); if (!(await ownsFolder(u, f))) return fail('notFound');
  await shift('lesson_folders', f.id, dir, 'owner_id=? AND school_id=? AND parent_id IS NOT DISTINCT FROM ?', [f.owner_id, f.school_id, f.parent_id || null]);
  return ok();
}
/** A quiz step's snapshot of a set's items: text, choices and the answer, plus the CSTA id (cat) and the seconds each
 *  item carries, so an exit ticket keeps its standard tag (P4). Anything else on an item is left behind. */
export function quizSnapshot(items) {
  return JSON.stringify((Array.isArray(items) ? items : []).map(it => ({
    q: it.q, choices: it.choices, answer: it.answer,
    ...(typeof it.cat === 'string' && it.cat.trim() ? { cat: it.cat.trim().slice(0, 40) } : {}),
    ...(Number.isFinite(+it.secs) && +it.secs > 0 ? { secs: Math.round(+it.secs) } : {}),
  })));
}
/** A quiz step's items regenerated from the question set it came from (set_id), when that set still exists and is still
 *  complete; else the step's own snapshot (a copy never loses its questions). */
async function quizItemsFor(step) {
  if (step.set_id) {
    const set = await q.get('SELECT items FROM live_sets WHERE id=? AND archived_at IS NULL', step.set_id);
    let items = null; try { items = set ? JSON.parse(set.items) : null; } catch { items = null; }
    const complete = it => it && typeof it.q === 'string' && it.q.trim() && Array.isArray(it.choices) && it.choices.length >= 2 && Number.isInteger(it.answer) && it.answer >= 0 && it.answer < it.choices.length;
    if (Array.isArray(items) && items.length && items.every(complete)) return quizSnapshot(items);
  }
  return step.items || '';
}
/** Copy a lesson (own, or shared by a colleague) into the user's library: every step with its lesson parameters,
 *  standards (CSTA and Common Core tags), Studio template and rubric; quiz steps keep their set and get fresh items from it (P8). The copy remembers
 *  the catalogue lesson the original came from (template_key / template_version). */
export async function copyLesson(u, lessonId, { folderId } = {}) {
  const l = await getLesson(lessonId);
  if (!l || !((await canEditLesson(u, l)) || (await canSeeShared(u, l)))) return fail('notFound');
  // A copy of your own lesson lands next to it (same folder); a colleague's lesson goes to the top of your library.
  if (folderId === undefined) folderId = l.owner_id === u.id ? l.folder_id || null : null;
  const r = await createLesson(u, l.school_id, { title: l.owner_id === u.id ? `${l.title} (2)` : l.title, folderId, summary: l.summary, subject: l.subject, grade: l.grade, objectives: l.objectives,
    templateKey: l.template_key || '', templateVersion: l.template_version || 0 });
  if (!r.ok) return r;
  // Library rubrics come along: one the copier can edit stays attached; a colleague's is copied into their library once.
  const rubricMap = new Map();
  const rubricFor = async id => {
    if (!id) return null;
    if (!rubricMap.has(id)) { const rb = await R.getRubric(id); rubricMap.set(id, !rb ? null : (await R.canEditRubric(u, rb)) ? rb.id : ((await R.copyRubric(u, rb.id, { force: true })).rubric || {}).id || null); }
    return rubricMap.get(id);
  };
  await tx(async () => {
    await q.run('UPDATE lessons SET copied_from=?, rubric_id=? WHERE id=?', l.id, await rubricFor(l.rubric_id), r.lesson.id);
    const stepIds = new Map([['', '']]);
    for (const s of await steps(l.id)) {
      const id = uid(10); stepIds.set(s.id, id);
      await q.run(`INSERT INTO lesson_steps(id, lesson_id, position, kind, title, body, game_id, minutes, created_at, set_id, items, options, standards, template, rubric, rubric_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, r.lesson.id, s.position, s.kind, s.title, s.body, s.game_id, s.minutes, now(),
        SNAPSHOT_KINDS.includes(s.kind) ? s.set_id || null : null, s.kind === QUIZ_KIND ? await quizItemsFor(s) : HANDIN_KINDS.includes(s.kind) || s.kind === MANIP_KIND || s.kind === GRAMMAR_KIND ? s.items || '' : '', s.options || '', s.standards || '', s.template || '', s.rubric || '',
        R.STEP_KINDS.includes(s.kind) ? await rubricFor(s.rubric_id) : null);
      // A figures step keeps its snapshot as it is (the worksheet may have changed since), its version and its switch.
      if (HANDIN_KINDS.includes(s.kind)) await q.run('UPDATE lesson_steps SET of_version=?, show_answers=? WHERE id=?', s.of_version || '', s.show_answers ? 1 : 0, id);
    }
    // Common Core tags (lesson_standards, services/standards-ccss.js) come along, on the copied steps.
    for (const t of await q.all('SELECT step_id, framework, code FROM lesson_standards WHERE lesson_id=?', l.id)) {
      if (!stepIds.has(t.step_id)) continue;
      await q.run('INSERT INTO lesson_standards(lesson_id, step_id, framework, code, added_by, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING', r.lesson.id, stepIds.get(t.step_id), t.framework, t.code, u.id, now());
    }
  });
  await audit(u.id, 'lesson.copy', r.lesson.id, { from: l.id });
  return ok({ lesson: await getLesson(r.lesson.id) });
}

// ---------------------------------------------------------------- steps
/** A step's CSTA standards: a comma list or an array of ids -> the canonical comma list; null when an id is unknown. */
export function cleanStandards(input) {
  const text = Array.isArray(input) ? input.join(',') : input;
  const { ids, bad } = CSTA.parseList(text);
  if (bad.length || ids.length > 40) return null;
  return ids.join(',');
}
/** A step's rubric (JSON text or an array of lines) -> canonical JSON text ('' when empty); null when it is not a rubric.
 *  A line: { line: 'Plan' (1-80 chars), ids: ['1B-AP-13', ...] (CSTA ids, optional), levels: ['...', x4] (optional). } */
export function cleanRubric(input) {
  let lines = input;
  if (typeof input === 'string') { if (!input.trim()) return ''; try { lines = JSON.parse(input); } catch { return null; } }
  if (lines == null) return '';
  if (!Array.isArray(lines) || lines.length > RUBRIC_LIMITS.lines) return null;
  const out = [];
  for (const x of lines) {
    if (!x || typeof x !== 'object') return null;
    const line = clip(x.line, RUBRIC_LIMITS.line); if (!line) return null;
    const ids = cleanStandards(x.ids === undefined ? '' : x.ids); if (ids === null) return null;
    const idList = ids ? ids.split(',') : [];
    if (idList.length > RUBRIC_LIMITS.ids) return null;
    const levels = x.levels === undefined || x.levels === null ? [] : x.levels;
    if (!Array.isArray(levels) || levels.length > RUBRIC_LIMITS.levels || levels.some(s => typeof s !== 'string')) return null;
    out.push({ line, ids: idList, levels: levels.map(s => clip(s, RUBRIC_LIMITS.level)) });
  }
  return out.length ? JSON.stringify(out) : '';
}
/** A step's rubric lines as data ([] when it has none or the text is unreadable). */
export const rubricOf = step => { try { const x = JSON.parse((step && step.rubric) || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
/** The step's quiz items ([{ q, choices, answer, cat?, secs? }]; [] when none). */
export const quizItemsOf = step => { try { const x = JSON.parse((step && step.items) || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
async function cleanStep(u, input, old = {}, schoolId = null) {
  const kind = input.kind !== undefined ? input.kind : old.kind;
  if (!STEP_KINDS.includes(kind) && !(SNAPSHOT_KINDS.includes(kind) && old.kind === kind)) return fail('stepKind');
  // A figures step stays a figures step (its questions are its snapshot's).
  if (HANDIN_KINDS.includes(old.kind) && kind !== old.kind) return fail('stepKind');
  const v = {
    kind,
    title: input.title !== undefined ? clip(input.title, 100) : old.title || '',
    body: input.body !== undefined ? clipText(input.body, 4000) : old.body || '',
    minutes: input.minutes !== undefined ? Math.max(0, Math.min(240, Math.round(+input.minutes || 0))) : old.minutes || 0,
    game_id: input.gameId !== undefined ? (input.gameId || null) : old.game_id || null,
    // CS Quest (docs/cs-quest.md): lesson parameters for the game, CSTA ids, the Studio template a build starts from, a rubric.
    options: input.options !== undefined ? cleanOptions(input.options) : old.options || '',
    standards: input.standards !== undefined ? cleanStandards(input.standards) : old.standards || '',
    template: input.template !== undefined ? clip(input.template, 20).toLowerCase() : old.template || '',
    rubric: input.rubric !== undefined ? cleanRubric(input.rubric) : old.rubric || '',
    // A library rubric (services/rubrics.js) the teacher scores this step's work with: question and build steps only.
    rubric_id: await R.attachId(u, schoolId, input.rubricId, old.rubric_id || null),
  };
  // A field that does not belong to this kind is dropped before it is checked (a text step sent a template is not refused);
  // on the kinds that keep it, a bad value refuses the step so a catalogue mistake shows up.
  if (kind !== 'game') { v.game_id = null; v.options = ''; }
  if (kind !== 'build') v.template = '';
  if (!STANDARDS_KINDS.includes(kind)) v.standards = '';
  if (!RUBRIC_KINDS.includes(kind)) v.rubric = '';
  if (!R.STEP_KINDS.includes(kind)) v.rubric_id = null;
  if (v.rubric_id === false) return fail('rubricPick');
  if (v.options === null) return fail('stepOptions');
  if (v.standards === null) return fail('stepStandards');
  if (v.rubric === null) return fail('stepRubric');
  if (v.template && !TEMPLATE_KEYS.includes(v.template)) return fail('stepTemplate');
  if (kind === 'game') {
    if (!v.game_id) return fail('pickGame');
    const g = await games.getGame(v.game_id);
    if (!g || g.status === 'deleted' || !((await games.canView(u, g)) || g.owner_id === u.id)) return fail('pickGame');
  }
  if (kind === 'build' && !v.body) return fail('buildPrompt');
  if (kind === 'text' && !v.body && !v.title) return fail('stepText');
  if (kind === 'question' && !v.body) return fail('questionText');
  return ok({ v });
}
export async function addStep(u, lessonId, input) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  if ((await q.get('SELECT COUNT(*) n FROM lesson_steps WHERE lesson_id=?', l.id)).n >= 40) return fail('tooManySteps');
  const c = await cleanStep(u, input || {}, {}, l.school_id); if (!c.ok) return c;
  const id = uid(10);
  await q.run('INSERT INTO lesson_steps(id, lesson_id, position, kind, title, body, game_id, minutes, created_at, options, standards, template, rubric, rubric_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, l.id, await nextPos('lesson_steps', 'lesson_id=?', l.id), c.v.kind, c.v.title, c.v.body, c.v.game_id, c.v.minutes, now(), c.v.options, c.v.standards, c.v.template, c.v.rubric, c.v.rubric_id);
  await touch(l.id);
  return ok({ step: await getStep(id) });
}
/** A quiz step from a question set (the set's items as they are now, with each item's cat and secs). -> { ok, step } */
export async function addQuizStep(u, lessonId, { title = '', setId, items, minutes = 0, body = '' }) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  if (!Array.isArray(items) || !items.length) return fail('stepKind');
  const id = uid(10);
  await q.run('INSERT INTO lesson_steps(id, lesson_id, position, kind, title, body, game_id, minutes, created_at, set_id, items) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    id, l.id, await nextPos('lesson_steps', 'lesson_id=?', l.id), QUIZ_KIND, clip(title, 100), clipText(body, 4000), null, Math.max(0, Math.min(240, Math.round(+minutes || 0))), now(), setId || null,
    quizSnapshot(items));
  await touch(l.id);
  return ok({ step: await getStep(id) });
}
/** A figures step from a Figures worksheet's snapshot (services/figures-steps.js snapshot). -> { ok, step } */
export async function addFiguresStep(
  u,
  lessonId,
  { title = '', setId = null, items, ofVersion = '', showAnswers = false, minutes = 0, body = '' }
) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  if (!Array.isArray(items) || !items.length || !ofVersion) return fail('stepKind');
  const id = uid(10);
  await q.run('INSERT INTO lesson_steps(id, lesson_id, position, kind, title, body, game_id, minutes, created_at, set_id, items, of_version, show_answers) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, l.id, await nextPos('lesson_steps', 'lesson_id=?', l.id), FIGURES_KIND, clip(title, 100), clipText(body, 4000), null, Math.max(0, Math.min(240, Math.round(+minutes || 0))), now(), setId || null,
    JSON.stringify(items), String(ofVersion), showAnswers ? 1 : 0);
  await touch(l.id);
  return ok({ step: await getStep(id) });
}
/** A proofread step from a Mistake Hunt passage set's snapshot ({ tell, passages }: services/proof-steps.js snapshotOf). -> { ok, step } */
export async function addProofStep(
  u,
  lessonId,
  { title = '', setId = null, items, showAnswers = false, minutes = 0, body = '' }
) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  if (!items || !Array.isArray(items.passages) || !items.passages.length) return fail('stepKind');
  const id = uid(10);
  await q.run('INSERT INTO lesson_steps(id, lesson_id, position, kind, title, body, game_id, minutes, created_at, set_id, items, show_answers) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    id, l.id, await nextPos('lesson_steps', 'lesson_id=?', l.id), PROOF_KIND, clip(title, 100), clipText(body, 4000), null, Math.max(0, Math.min(240, Math.round(+minutes || 0))), now(), setId || null,
    JSON.stringify(items), showAnswers ? 1 : 0);
  await touch(l.id);
  return ok({ step: await getStep(id) });
}
/** A Manipulatives practice step from its snapshot ({ v, tasks, n }: services/manip-tasks.js). -> { ok, step } */
export async function addManipStep(u, lessonId, { title = '', items, minutes = 0, body = '' }) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  if (!items || !Array.isArray(items.tasks) || !items.tasks.length || !(items.n > 0)) return fail('stepKind');
  const id = uid(10);
  await q.run('INSERT INTO lesson_steps(id, lesson_id, position, kind, title, body, game_id, minutes, created_at, items) VALUES (?,?,?,?,?,?,?,?,?,?)',
    id, l.id, await nextPos('lesson_steps', 'lesson_id=?', l.id), MANIP_KIND, clip(title, 100), clipText(body, 4000), null, Math.max(0, Math.min(240, Math.round(+minutes || 0))), now(), JSON.stringify(items));
  await touch(l.id);
  return ok({ step: await getStep(id) });
}
/** A Grammar Lab step from its snapshot ({ v, what, unit, band, topic?, topics }: services/grammar-lab-assign.js). */
export async function addGrammarStep(u, lessonId, { title = '', items, body = '' }) {
  const l = await getLesson(lessonId); if (!(await canEditLesson(u, l))) return fail('notFound');
  if (!items || typeof items.unit !== 'string' || !['unit', 'topic', 'room'].includes(items.what)) return fail('stepKind');
  const id = uid(10);
  await q.run('INSERT INTO lesson_steps(id, lesson_id, position, kind, title, body, game_id, minutes, created_at, items) VALUES (?,?,?,?,?,?,?,?,?,?)',
    id, l.id, await nextPos('lesson_steps', 'lesson_id=?', l.id), GRAMMAR_KIND, clip(title, 100), clipText(body, 4000), null, 0, now(), JSON.stringify(items));
  await touch(l.id);
  return ok({ step: await getStep(id) });
}
export async function updateStep(u, stepId, input) {
  const s = await getStep(stepId); const l = s && (await getLesson(s.lesson_id)); if (!(await canEditLesson(u, l))) return fail('notFound');
  const c = await cleanStep(u, input || {}, s, l.school_id); if (!c.ok) return c;
  await q.run('UPDATE lesson_steps SET kind=?, title=?, body=?, game_id=?, minutes=?, options=?, standards=?, template=?, rubric=?, rubric_id=? WHERE id=?',
    c.v.kind, c.v.title, c.v.body, c.v.game_id, c.v.minutes, c.v.options, c.v.standards, c.v.template, c.v.rubric, c.v.rubric_id, s.id);
  await touch(l.id);
  return ok();
}
export async function deleteStep(u, stepId) {
  const s = await getStep(stepId); const l = s && (await getLesson(s.lesson_id)); if (!(await canEditLesson(u, l))) return fail('notFound');
  await tx(async () => {
    await q.run('DELETE FROM step_progress WHERE step_id=?', s.id); await R.forgetStep(s.id); await q.run('DELETE FROM lesson_standards WHERE step_id=?', s.id); await q.run('DELETE FROM lesson_steps WHERE id=?', s.id);
    // A Figure step's own lesson set goes with it (a worksheet or a test it was assigned from stays).
    if (s.kind === FIGURES_KIND && s.set_id) { await q.run("DELETE FROM question_set_items WHERE set_id IN (SELECT id FROM question_sets WHERE id=? AND purpose='lesson' AND lesson_id=?)", s.set_id, l.id); await q.run("DELETE FROM question_sets WHERE id=? AND purpose='lesson' AND lesson_id=?", s.set_id, l.id); }
  }); await touch(l.id);
  return ok();
}
export async function reorderStep(u, stepId, dir) {
  const s = await getStep(stepId); const l = s && (await getLesson(s.lesson_id)); if (!(await canEditLesson(u, l))) return fail('notFound');
  await shift('lesson_steps', s.id, dir, 'lesson_id=?', [l.id]); await touch(l.id);
  return ok();
}

// ---------------------------------------------------------------- games for steps
/** Can the class's students open this game? Live, not hidden, and public, shared with this school, or (classId)
 *  shared with this class ('class' games are never playable without knowing the class). */
export async function playableBy(step, schoolId, classId = null) {
  if (!step.game_id) return true;
  if (step.game_status !== 'published' || !step.game_live || step.game_hidden) return false;
  if (step.game_visibility === 'public') {
    // PUBLIC_GAMES off: a player's game left at 'public' reaches the classes its maker is in (services/games.js).
    const g = { id: step.game_id, visibility: 'public', source: step.game_source, owner_id: step.game_owner };
    return classId ? await games.publicReachesClass(g, classId) : games.openToAll(g) || !!(await S.membership(schoolId, step.game_owner));
  }
  if (step.game_visibility === 'school') {
    const g = { id: step.game_id, visibility: 'school', source: step.game_source, owner_id: step.game_owner };
    if (games.legacySchool(g) && classId) return await games.publicReachesClass(g, classId);
    return !!(await S.membership(schoolId, step.game_owner));
  }
  if (step.game_visibility === 'class') return !!classId && (await games.gameLiveInClass(step.game_id, classId));
  return false;
}
/** Games a teacher can put in a lesson: their own, ones shared in the school, ones shared with a class they teach
 *  (classes), and the site's public games. Only school + site go to the AI lesson-draft catalog. */
export async function gamesForPicker(u, schoolId) {
  const sel = 'SELECT g.id, g.title, g.icon, g.slug, g.status, g.visibility, g.source FROM games g';
  const mine = await q.all(`${sel} WHERE g.owner_id=? AND g.status!='deleted' AND g.current_version_id IS NOT NULL ORDER BY g.updated_at DESC LIMIT 100`, u.id);
  const school = await q.all(`${sel} WHERE g.status='published' AND g.hidden_reason='' AND g.visibility IN ('school','public') AND g.owner_id!=?
    AND g.owner_id IN (SELECT user_id FROM school_members WHERE school_id=? AND status='active') ORDER BY g.published_at DESC LIMIT 100`, u.id, schoolId);
  const classes = (await games.classGamesForTeacher(u.id, schoolId)).map(({ published_at, ...g }) => g);
  const seen = new Set([...mine, ...school, ...classes].map(g => g.id));
  const site = (await q.all(`${sel} WHERE g.status='published' AND ${games.OPEN_SQL()} AND g.hidden_reason='' ORDER BY g.featured DESC, g.plays DESC LIMIT 150`)).filter(g => !seen.has(g.id));
  return { mine, school, classes, site };
}

// ---------------------------------------------------------------- class lessons
export const unitsOf = async classId => await q.all('SELECT * FROM class_units WHERE class_id=? ORDER BY position, created_at', classId);
export const classLessons = async classId => withZones(await q.all(`SELECT cl.*, l.title, l.summary, l.subject, l.grade, l.owner_id, l.school_id, l.kind, sch.settings school_settings,
    (SELECT s.game_id FROM lesson_steps s WHERE s.lesson_id=l.id AND s.kind='game' ORDER BY s.position LIMIT 1) first_game,
    (SELECT s.story_id FROM lesson_steps s WHERE s.lesson_id=l.id AND s.kind='story' ORDER BY s.position LIMIT 1) first_story,
    (SELECT COUNT(*) FROM lesson_steps s WHERE s.lesson_id=l.id) steps, (SELECT COALESCE(SUM(minutes),0) FROM lesson_steps s WHERE s.lesson_id=l.id) minutes,
    (SELECT COUNT(*) FROM class_lesson_students x WHERE x.class_lesson_id=cl.id) picked
  FROM class_lessons cl JOIN lessons l ON l.id=cl.lesson_id ${SCHOOL_OF} WHERE cl.class_id=? AND cl.removed_at IS NULL ORDER BY cl.position, cl.assigned_at`, classId));

// ---------------------------------------------------------------- some students (class_lesson_students, 0120)
// A class lesson is for the whole class (no rows: every assignment made before this) or for the students listed. Every
// place a student sees or works on assigned lessons asks assignedTo / assignedSql / classPlan({ userId }); the class's
// staff still see every lesson, and the gradebook shows "not assigned" in the other students' cells (progress.js).
// The list holds only active students of the class when it is set; a student who leaves keeps their row (taking it
// away could turn the lesson into a whole-class one), and stops seeing the class anyway.
/** SQL that is true when the student in userCol (a column) is assigned the class lesson in clCol: whole class, or listed. */
export const assignedSql = (clCol, userCol) => `(NOT EXISTS (SELECT 1 FROM class_lesson_students cls WHERE cls.class_lesson_id=${clCol})
  OR EXISTS (SELECT 1 FROM class_lesson_students cls WHERE cls.class_lesson_id=${clCol} AND cls.user_id=${userCol}))`;
/** The students a class lesson is assigned to, by id; [] = the whole class. */
export const studentsOfLesson = async clId => (clId ? (await q.all('SELECT user_id FROM class_lesson_students WHERE class_lesson_id=?', clId)).map(r => r.user_id) : []);
/** Is this student assigned the class lesson (the whole class's, or one listing them)? */
export async function assignedTo(clId, userId) {
  const ids = await studentsOfLesson(typeof clId === 'object' && clId ? clId.id : clId);
  return !ids.length || ids.includes(userId);
}
/** The class's lessons assigned to some students: Map clId -> Set of student ids (one query for the class). */
export async function picksIn(classId) {
  const out = new Map();
  for (const r of await q.all('SELECT x.class_lesson_id cl, x.user_id u FROM class_lesson_students x JOIN class_lessons c ON c.id=x.class_lesson_id WHERE c.class_id=? AND c.removed_at IS NULL', classId)) {
    let set = out.get(r.cl); if (!set) out.set(r.cl, set = new Set()); set.add(r.u);
  }
  return out;
}
/** At most this many students in one list (a class is never bigger). */
export const MAX_PICKED = 500;
/** "Assign to" from a form or the API: who 'all' = the whole class ([]), 'some' = the ids in students (one id or a
 *  list; none ticked is an error), nothing sent = students as given (an API call), or undefined (unchanged; for a new
 *  assignment, the whole class). -> { ok, students: [ids] | undefined } | { ok: false, code: 'pickStudents' | 'badRequest' } */
export function studentsInput({ who, students } = {}) {
  const list = students === undefined || students === null || students === '' ? [] : [].concat(students);
  if (list.some(x => typeof x !== 'string' || !x || x.length > 64) || list.length > MAX_PICKED) return fail('badRequest');
  const ids = [...new Set(list)];
  if (who === 'all') return ok({ students: [] });
  if (who === 'some') return ids.length ? ok({ students: ids }) : fail('pickStudents');
  if (who !== undefined && who !== null && who !== '') return fail('badRequest');
  return ok({ students: students === undefined ? undefined : ids });
}
/** Only active students of the class may be listed: anyone else (a teacher, another class's student, an unknown id)
 *  is refused, never left out quietly. -> code | null */
async function checkStudents(classId, ids) {
  if (!ids.length) return null;
  if (ids.length > MAX_PICKED) return 'badRequest';
  const inClass = new Set((await S.roster(classId)).filter(p => p.role === 'student').map(p => p.id));
  return ids.every(id => inClass.has(id)) ? null : 'notInClass';
}
const writeStudents = async (clId, ids) => await tx(async () => {
  await q.run('DELETE FROM class_lesson_students WHERE class_lesson_id=?', clId);
  for (const id of ids) await q.run('INSERT INTO class_lesson_students(class_lesson_id, user_id) VALUES (?,?)', clId, id);
});
/** Set who a class lesson is for: [] = the whole class, else these students of the class (the class's managers only).
 *  -> { ok, students } | { ok: false, code: notFound | notInClass | badRequest } */
export async function setStudents(u, clId, students) {
  const cl = await getClassLesson(clId); if (!cl || !(await managed(u, cl.class_id))) return fail('notFound');
  if (!Array.isArray(students) || students.some(x => typeof x !== 'string')) return fail('badRequest');
  const ids = [...new Set(students)];
  const bad = await checkStudents(cl.class_id, ids); if (bad) return fail(bad);
  await writeStudents(cl.id, ids);
  await audit(u.id, 'lesson.students', cl.class_id, { classLesson: cl.id, students: ids.length });
  return ok({ students: ids });
}
// ---------------------------------------------------------------- how a class lesson is graded (Homeroom, 0125)
// A game handed out from Homeroom (services/homeroom-handouts.js) is graded the way the teacher picked: 'score' (as every
// lesson is), 'completion' (done or not done) or 'none' (not graded: practice). Every other class lesson has no row and
// is graded as it always was. The gradebook (services/progress.js classProgress) and the Google Classroom grade sync
// (services/gclassroom.js sendGrades) read it here, so neither needs to know about Homeroom.
export const GRADE_MODES = ['score', 'completion', 'none'];
/** Map clId -> 'score' | 'completion' | 'none' for the class's lessons that have a grading choice. */
export const gradeModes = async classId => new Map((await q.all('SELECT class_lesson_id id, grade FROM homeroom_handouts WHERE class_id=?', classId)).map(r => [r.id, r.grade]));
/** One class lesson's grading choice, or null (graded as every lesson is). */
export const gradeModeOf = async clId => (clId ? ((await q.get('SELECT grade FROM homeroom_handouts WHERE class_lesson_id=?', clId)) || {}).grade || null : null);
// The play page (routes/games.js) asks here how a game opened from a class lesson is framed: where Back goes, and a
// note from the teacher at the top of the game. A feature that hands games out registers fn(u, cl, step) -> { backHref,
// backLabel, note, script?, data? } | null (Homeroom: "Back to my desk" and the handout's instructions; step 3a: a script
// for the page and its page data, the desk's pulse); null keeps the lesson's own.
const frames = [];
export const onPlayFrame = fn => { if (!frames.includes(fn)) frames.push(fn); };
export async function playFrame(u, cl, step, t) {
  for (const fn of frames) { const r = await fn(u, cl, step, t); if (r) return r; }
  return null;
}
// A class lesson that is not open to this student yet although it is assigned to them (Homeroom: an In order handout
// waiting for the ones before it on their desk). The lesson page and the play page ask here first; a feature registers
// fn(u, cl, t) -> { title, text, backHref, backLabel } | null, and the page shows that calm message instead.
const waits = [];
export const onLessonWait = fn => { if (!waits.includes(fn)) waits.push(fn); };
export async function lessonWait(u, cl, t) {
  for (const fn of waits) { const r = await fn(u, cl, t); if (r) return r; }
  return null;
}
// The teacher's note on a student's own finished class lesson (Homeroom, step 2c: a short comment and a sticker). The
// lesson page shows it to that student; a feature registers fn(u, cl) -> { comment, src, sticker } | null.
const notes = [];
export const onLessonNote = fn => { if (!notes.includes(fn)) notes.push(fn); };
export async function lessonNote(u, cl) {
  for (const fn of notes) { const r = await fn(u, cl); if (r) return r; }
  return null;
}
// A 'story' class lesson that a feature runs itself (Homeroom's Reading handouts: the desk's reading routine, Read, Quiz
// and 3 notes). The lesson page asks where a student opening it should go (fn(u, cl) -> an address | null), and the
// lesson's results page asks for its own page (fn(req, res, c, cl) -> true when it answered); null / false keeps the
// Story Library's own.
const storyOpens = [], storyPages = [];
export const onStoryOpen = fn => { if (!storyOpens.includes(fn)) storyOpens.push(fn); };
export async function storyOpen(u, cl) {
  for (const fn of storyOpens) { const r = await fn(u, cl); if (r) return r; }
  return null;
}
export const onStoryResults = fn => { if (!storyPages.includes(fn)) storyPages.push(fn); };
export async function storyResults(req, res, c, cl) {
  for (const fn of storyPages) if (await fn(req, res, c, cl)) return true;
  return false;
}
// A school account merged into the student's own one (schools.mergeIntoAccount): their place on lists moves with them.
S.onAccountMerge(async ({ from, into }) => {
  await moveRows('class_lesson_students', ['class_lesson_id'], into, from);
  await q.run('DELETE FROM class_lesson_students WHERE user_id=?', from);
});

// ---------------------------------------------------------------- days in the school's time zone
// opens_at / due_at are stored as the calendar day at 00:00 UTC and mean "this date". With a school time zone, the date
// starts at that zone's local midnight; without one, days are counted in UTC with a 36-hour grace (see dueState).
const DAY = 24 * 3600e3;
const dtfs = new Map();
const dtf = tz => { let f = dtfs.get(tz); if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); dtfs.set(tz, f); } return f; };
/** The zone's wall clock at instant t, as numbers { year, month, day, hour, minute, second }. */
function wall(tz, t) { const p = {}; for (const x of dtf(tz).formatToParts(new Date(t))) if (x.type !== 'literal') p[x.type] = +x.value; return p; }
/** The zone's UTC offset (ms) at instant t: its wall clock read as UTC, minus t. */
const offsetAt = (tz, t) => { const p = wall(tz, t); return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(t / 1000) * 1000; };
/** The calendar day (as a 00:00 UTC value) that instant t falls on in the zone. */
const localDay = (tz, t) => { const p = wall(tz, t); return Date.UTC(p.year, p.month - 1, p.day); };
/** The instant a stored day starts in a zone (its local midnight). DST: the offset at the first guess is read and the
 *  guess adjusted once; on the rare day a zone moves its clocks at midnight itself, the earliest instant that is on
 *  the date wins (so a date that starts at 01:00 still starts when it begins). */
function dayStart(day, tz) {
  const a = day - offsetAt(tz, day), b = day - offsetAt(tz, a);
  if (a === b) return a;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return localDay(tz, lo) === day ? lo : hi;
}
const boundsCache = new Map();
/** For a stored day and an IANA zone: { start, end } = when that date starts there and when the next one does (ms). */
export function dayBounds(day, tz) {
  day = Math.floor(day / DAY) * DAY;
  const key = `${tz}|${day}`;
  let r = boundsCache.get(key);
  if (!r) { if (boundsCache.size > 20000) boundsCache.clear(); r = { start: dayStart(day, tz), end: dayStart(day + DAY, tz) }; boundsCache.set(key, r); }
  return r;
}
/** The row's school zone (rows from classLessons / getClassLesson / assignedClasses carry tz), only if Node knows it. */
const zoneFor = cl => (cl && typeof cl.tz === 'string' && S.isZone(cl.tz) ? cl.tz : null);
/** Open from local midnight of opens_at where the school is; from 00:00 UTC without a zone. No opens_at: always open. */
export function isOpen(cl, t = now()) {
  if (!cl.opens_at) return true;
  const tz = zoneFor(cl);
  return (tz ? dayBounds(cl.opens_at, tz).start : cl.opens_at) <= t;
}
/** With a school time zone: 'today' during the due day there, 'late' from the next local midnight, 'upcoming' before.
 *  Without one: 'today' during the due day (UTC); 'due' after it; 'late' only once the due day is over everywhere
 *  (+36h), so nobody is late on the due day in any time zone. null when there is no due date. */
export const LATE_AFTER = 36 * 3600e3;
export function dueState(cl, t = now()) {
  if (!cl || !cl.due_at) return null;
  const tz = zoneFor(cl);
  if (tz) { const { start, end } = dayBounds(cl.due_at, tz); return t >= end ? 'late' : t >= start ? 'today' : 'upcoming'; }
  if (t >= cl.due_at + LATE_AFTER) return 'late';
  if (t >= cl.due_at + DAY) return 'due';
  if (t >= cl.due_at) return 'today';
  return 'upcoming';
}
/** The instant from which work on this lesson is late (the same boundary dueState uses for 'late'): the local midnight
 *  after the due day in the school's zone; without a zone, the due day + 36 hours. null with no due date. */
export function lateFrom(cl) {
  if (!cl || !cl.due_at) return null;
  const tz = zoneFor(cl);
  return tz ? dayBounds(cl.due_at, tz).end : cl.due_at + LATE_AFTER;
}
/** Units in order, each with its lessons; lessons without a unit come first (unit null). openOnly: what students see. */
/** userId: only the lessons that student is assigned (the whole class's and those listing them), for what a student sees. */
export async function classPlan(classId, { openOnly = false, userId = null } = {}) {
  const picks = userId ? await picksIn(classId) : null;
  const ls = (await classLessons(classId)).filter(cl => (!openOnly || isOpen(cl)) && (!picks || !picks.has(cl.id) || picks.get(cl.id).has(userId)));
  const groups = [{ unit: null, lessons: ls.filter(cl => !cl.unit_id) }];
  for (const u of await unitsOf(classId)) groups.push({ unit: u, lessons: ls.filter(cl => cl.unit_id === u.id) });
  return openOnly ? groups.filter(g => g.lessons.length) : groups;
}
const managed = async (u, classId) => { const c = await S.getClass(classId); return c && (await S.canManageClass(u, c)) ? c : null; };
/** 'YYYY-MM-DD' (or any date Date.parse reads) -> that calendar day at 00:00 UTC; '' -> null; unreadable -> undefined. */
const dateOrNull = v => { if (v === null || v === '' || v === undefined) return null; const t = Date.parse(String(v).length === 10 ? `${v}T00:00:00Z` : v); return Number.isFinite(t) ? Math.floor(t / DAY) * DAY : undefined; };
export async function createUnit(u, classId, name) {
  const c = await managed(u, classId); if (!c) return fail('notFound');
  const n = clip(name, 60); if (!n) return fail('unitName');
  const id = uid(10);
  await q.run('INSERT INTO class_units(id, class_id, name, position, created_at) VALUES (?,?,?,?,?)', id, c.id, n, await nextPos('class_units', 'class_id=?', c.id), now());
  return ok({ unit: await getUnit(id) });
}
export async function renameUnit(u, unitId, name) {
  const un = await getUnit(unitId); if (!un || !(await managed(u, un.class_id))) return fail('notFound');
  const n = clip(name, 60); if (!n) return fail('unitName');
  await q.run('UPDATE class_units SET name=? WHERE id=?', n, un.id);
  return ok();
}
/** Delete a unit: its lessons stay in the class, without a unit. */
export async function deleteUnit(u, unitId) {
  const un = await getUnit(unitId); if (!un || !(await managed(u, un.class_id))) return fail('notFound');
  // Its lessons go after the lessons already outside a unit, in their order (so positions never tie).
  await tx(async () => {
    let p = await nextPos('class_lessons', 'class_id=? AND unit_id IS NULL AND removed_at IS NULL', un.class_id);
    for (const r of await q.all('SELECT id FROM class_lessons WHERE unit_id=? AND removed_at IS NULL ORDER BY position, assigned_at', un.id)) await q.run('UPDATE class_lessons SET unit_id=NULL, position=? WHERE id=?', p++, r.id);
    await q.run('UPDATE class_lessons SET unit_id=NULL WHERE unit_id=?', un.id);
    await q.run('DELETE FROM class_units WHERE id=?', un.id);
  });
  return ok();
}
export async function reorderUnit(u, unitId, dir) {
  const un = await getUnit(unitId); if (!un || !(await managed(u, un.class_id))) return fail('notFound');
  await shift('class_units', un.id, dir, 'class_id=?', [un.class_id]);
  return ok();
}
/** Assign a lesson to a class. The teacher must be able to edit the lesson or see it shared in the class's school. */
/** students: who it is for ([] or left out = the whole class; else ids of the class's active students, checked first,
 *  so a refused list assigns nothing). */
export async function assign(
  u,
  classId,
  lessonId,
  { unitId = null, opensAt = null, dueAt = null, students = [] } = {}
) {
  const c = await managed(u, classId); if (!c) return fail('notFound');
  const l = await getLesson(lessonId);
  // Assigned before and removed: bring it back with its students' work (any teacher of the class may undo a removal).
  const old = l && (await q.get('SELECT id FROM class_lessons WHERE class_id=? AND lesson_id=? AND removed_at IS NOT NULL ORDER BY removed_at DESC LIMIT 1', c.id, l.id));
  // Otherwise only lessons you can edit (yours, or any in the school for its admins): a colleague's lesson is copied first.
  if (!l || l.school_id !== c.school_id || !(old || (await canEditLesson(u, l)))) return fail('notFound');
  if (unitId) { const un = await getUnit(unitId); if (!un || un.class_id !== c.id) return fail('notFound'); }
  const o = dateOrNull(opensAt), d = dateOrNull(dueAt);
  if (o === undefined || d === undefined) return fail('badDate');
  // Checked and added under the class and lesson's lock, in one transaction (race audit): two taps at once assign once.
  const done = await tx(async () => {
    await q.lock(`assign:${c.id}:${l.id}`);
    if (await q.get('SELECT 1 FROM class_lessons WHERE class_id=? AND lesson_id=? AND removed_at IS NULL', c.id, l.id)) return { ok: false, code: 'alreadyAssigned', className: c.name };
    const picked = Array.isArray(students) ? [...new Set(students.map(String))] : [];
    const bad = await checkStudents(c.id, picked); if (bad) return fail(bad);
    const pos = await nextPos('class_lessons', 'class_id=? AND unit_id IS NOT DISTINCT FROM ? AND removed_at IS NULL', c.id, unitId || null);
    const id = old ? old.id : uid(10);
    if (old) await q.run('UPDATE class_lessons SET removed_at=NULL, unit_id=?, position=?, opens_at=?, due_at=?, assigned_by=?, assigned_at=? WHERE id=?', unitId || null, pos, o, d, u.id, now(), id);
    else await q.run('INSERT INTO class_lessons(id, class_id, lesson_id, unit_id, position, opens_at, due_at, assigned_by, assigned_at) VALUES (?,?,?,?,?,?,?,?,?)', id, c.id, l.id, unitId || null, pos, o, d, u.id, now());
    // A lesson brought back is for whoever this assign says (an earlier list is replaced).
    if (old || picked.length) await writeStudents(id, picked);
    return { id, picked };
  });
  if (!done.id) return done;
  const { id, picked } = done;
  await audit(u.id, 'lesson.assign', c.id, { lesson: l.id, restored: !!old, ...(picked.length ? { students: picked.length } : {}) });
  // restored: the row came back; workBack: and students had work in it.
  const workBack = !!old && !!(await q.get('SELECT 1 FROM step_progress WHERE class_lesson_id=? LIMIT 1', id));
  return ok({ classLesson: await getClassLesson(id), restored: !!old, workBack });
}
/** How a unit's lessons are spaced (assignUnitWithCadence). */
export const CADENCES = ['daily', 'weekdays', 'weekly', 'twice-weekly'];
const isoDay = t => new Date(t).toISOString().slice(0, 10);
/**
 * The calendar days n lessons open on from start ('YYYY-MM-DD' or a stored day; today when empty), spaced by cadence:
 * daily (every day), weekdays (Monday to Friday, weekends skipped), weekly (every 7 days), twice-weekly (3 then 4 days
 * apart, so the same two weekdays each week). -> [day at 00:00 UTC, ...]; null when start is unreadable or the cadence unknown.
 */
export function cadenceDates(start, n, cadence = 'weekdays') {
  if (!CADENCES.includes(cadence)) return null;
  const first = start === undefined || start === null || start === '' ? Math.floor(now() / DAY) * DAY : typeof start === 'number' ? Math.floor(start / DAY) * DAY : dateOrNull(start);
  if (first === undefined || first === null) return null;
  const out = []; let d = first, i = 0;
  const weekday = t => { const w = new Date(t).getUTCDay(); return w !== 0 && w !== 6; };
  if (cadence === 'weekdays') while (!weekday(d)) d += DAY;
  for (let k = 0; k < Math.max(0, Math.floor(n)); k++) {
    out.push(d);
    if (cadence === 'daily') d += DAY;
    else if (cadence === 'weekly') d += 7 * DAY;
    else if (cadence === 'twice-weekly') { d += (i % 2 === 0 ? 3 : 4) * DAY; i++; }
    else { d += DAY; while (!weekday(d)) d += DAY; }
  }
  return out;
}
/**
 * Assign a unit's lessons to a class in one go (CS Quest P17): lesson k opens on the k-th cadence day from start and is
 * due dueDays after it opens, or, without dueDays, the day before the next lesson opens (the last one a week after it
 * opens). Lessons go through assign() one by one (same permissions; a removed one comes back with its work); a lesson
 * already in the class or refused is reported in skipped, the rest are assigned. unitId: an existing unit of the class.
 * -> { ok: true, assigned: [{ lessonId, classLesson, opensAt, dueAt }], skipped: [{ lessonId, code }] } | { ok: false, code }
 */
export async function assignUnitWithCadence(
  u,
  classId,
  lessonIds,
  { unitId = null, start = null, cadence = 'weekdays', dueDays = null } = {}
) {
  const c = await managed(u, classId); if (!c) return fail('notFound');
  const all = Array.isArray(lessonIds) ? [...new Set(lessonIds.map(String).filter(Boolean))] : [];
  if (!all.length || all.length > 60) return fail('badRequest');
  if (unitId) { const un = await getUnit(unitId); if (!un || un.class_id !== c.id) return fail('notFound'); }
  // Only a lesson assign() will take gets a day (the same rule: this school's, and editable by the teacher or coming back
  // after a removal); the rest are reported as not found and the following lessons keep their dates. A lesson already in
  // the class keeps its day (it is there on that day anyway).
  const takes = async id => { const l = await getLesson(id); return !!l && l.school_id === c.school_id && !!((await canEditLesson(u, l)) || (await q.get('SELECT 1 FROM class_lessons WHERE class_id=? AND lesson_id=? AND removed_at IS NOT NULL', c.id, l.id))); };
  const ids = await filterAsync(all, takes);
  const skipped = all.filter(id => !ids.includes(id)).map(lessonId => ({ lessonId, code: 'notFound' }));
  const days = cadenceDates(start, ids.length, cadence);
  if (!days) return fail(CADENCES.includes(cadence) ? 'badDate' : 'badCadence');
  const dd = dueDays === null || dueDays === undefined || dueDays === '' ? null : Math.floor(+dueDays);
  if (dd !== null && !(Number.isInteger(dd) && dd >= 0 && dd <= 365)) return fail('badDate');
  const assigned = [];
  await forEachAsync(ids, async (lessonId, k) => {
    const opens = days[k];
    const due = dd !== null ? opens + dd * DAY : k + 1 < days.length ? Math.max(opens, days[k + 1] - DAY) : opens + 7 * DAY;
    const r = await assign(u, c.id, lessonId, { unitId, opensAt: isoDay(opens), dueAt: isoDay(due) });
    if (r.ok) assigned.push({ lessonId, classLesson: r.classLesson, opensAt: opens, dueAt: due, restored: r.restored });
    else skipped.push({ lessonId, code: r.code });
  });
  return ok({ assigned, skipped });
}
/** students: undefined = unchanged, [] = the whole class, else these students of the class (checked before anything
 *  changes). */
export async function updateAssignment(u, clId, { unitId, opensAt, dueAt, students } = {}) {
  const cl = await getClassLesson(clId); if (!cl || !(await managed(u, cl.class_id))) return fail('notFound');
  if (students !== undefined) {
    if (!Array.isArray(students)) return fail('badRequest');
    const bad = await checkStudents(cl.class_id, [...new Set(students.map(String))]); if (bad) return fail(bad);
  }
  const v = { unit_id: cl.unit_id, opens_at: cl.opens_at, due_at: cl.due_at, position: cl.position };
  if (unitId !== undefined) {
    if (unitId) { const un = await getUnit(unitId); if (!un || un.class_id !== cl.class_id) return fail('notFound'); }
    if ((unitId || null) !== cl.unit_id) { v.unit_id = unitId || null; v.position = await nextPos('class_lessons', 'class_id=? AND unit_id IS NOT DISTINCT FROM ? AND removed_at IS NULL', cl.class_id, v.unit_id); }
  }
  if (opensAt !== undefined) { const o = dateOrNull(opensAt); if (o === undefined) return fail('badDate'); v.opens_at = o; }
  if (dueAt !== undefined) { const d = dateOrNull(dueAt); if (d === undefined) return fail('badDate'); v.due_at = d; }
  await q.run('UPDATE class_lessons SET unit_id=?, position=?, opens_at=?, due_at=? WHERE id=?', v.unit_id, v.position, v.opens_at, v.due_at, cl.id);
  if (students !== undefined) return await setStudents(u, cl.id, students.map(String));
  return ok();
}
export async function unassign(u, clId) {
  const cl = await getClassLesson(clId); if (!cl || !(await managed(u, cl.class_id))) return fail('notFound');
  // Students' work is kept: the assignment is only marked removed, and assigning the lesson again brings it back.
  await q.run('UPDATE class_lessons SET removed_at=? WHERE id=?', now(), cl.id);
  await audit(u.id, 'lesson.unassign', cl.class_id, { lesson: cl.lesson_id });
  return ok();
}
/**
 * The same one-step activity given to a class again (a game or a teacher's set, Manipulatives practice, Grammar Lab
 * work: each makes a hidden lesson of its own every time, so assign alone never finds the old one): bring back the class
 * lesson it had before, which was removed (taken back in the Hub, or Remove from class), with its students' work,
 * instead of making a fresh one. The same activity is a removed class lesson of this class whose lesson has this kind
 * and exactly one step of this step kind, game, options and items (a set's options; a snapshot's items). The newest
 * removed one wins; restore(classLessonId) lets the caller skip some (a Homeroom lesson's versions are their own).
 * The lesson and step take the new title, summary and the teacher's words; dates and students are assign's (the list
 * is replaced). -> null (nothing to bring back: the caller makes a fresh one) | assign's result ({ restored: true, workBack, stepId })
 */
export async function assignAgain(
  u,
  classId,
  { kind, stepKind, gameId = null, options = '', items = '' },
  { title, summary = null, body = '', dueAt = null, opensAt = null, students = [], restore = () => true } = {}
) {
  const opts = (stepKind === 'game' ? cleanOptions(options) : null) ?? String(options || '');
  const twins = await q.all(`SELECT cl.id, cl.lesson_id, s.id step_id FROM class_lessons cl JOIN lessons l ON l.id=cl.lesson_id AND l.kind=? AND l.archived_at IS NULL
    JOIN lesson_steps s ON s.lesson_id=l.id AND s.kind=? AND s.game_id IS NOT DISTINCT FROM ? AND COALESCE(s.options,'')=? AND COALESCE(s.items,'')=?
    WHERE cl.class_id=? AND cl.removed_at IS NOT NULL AND (SELECT COUNT(*) FROM lesson_steps x WHERE x.lesson_id=l.id)=1
      AND NOT EXISTS (SELECT 1 FROM class_lessons y WHERE y.class_id=cl.class_id AND y.lesson_id=cl.lesson_id AND y.removed_at IS NULL)
    ORDER BY cl.removed_at DESC, cl.id`, kind, stepKind, gameId || null, opts, String(items || ''), classId);
  const twin = await findAsync(twins, async x => await restore(x.id)); if (!twin) return null;
  const r = await assign(u, classId, twin.lesson_id, { dueAt, opensAt, students });
  if (!r.ok) return r;
  if (title) await q.run('UPDATE lessons SET title=?, updated_at=? WHERE id=?', clip(title, 100), now(), twin.lesson_id);
  if (summary !== null) await q.run('UPDATE lessons SET summary=? WHERE id=?', clip(summary, 200), twin.lesson_id);
  await q.run('UPDATE lesson_steps SET title=COALESCE(?, title), body=? WHERE id=?', title ? clip(title, 100) : null, clipText(body, 4000), twin.step_id);
  return ok({ ...r, classLesson: await getClassLesson(twin.id), stepId: twin.step_id });
}
export async function reorderAssignment(u, clId, dir) {
  const cl = await getClassLesson(clId); if (!cl || !(await managed(u, cl.class_id))) return fail('notFound');
  await shift('class_lessons', cl.id, dir, 'class_id=? AND unit_id IS NOT DISTINCT FROM ? AND removed_at IS NULL', [cl.class_id, cl.unit_id || null]);
  return ok();
}
/** A lesson as a class sees it: for the class's managers, or its students once open. */
export async function canViewClassLesson(u, cl) {
  if (!u || !cl) return false;
  const c = await S.getClass(cl.class_id); if (!c) return false;
  if (await S.canManageClass(u, c)) return true;
  return (await S.canViewClass(u, c)) && isOpen(cl) && (await assignedTo(cl.id, u.id));
}
/** Classes (managed by u) that a lesson is assigned to. */
export const assignedClasses = async lessonId => withZones(await q.all(`SELECT cl.id, cl.class_id, cl.opens_at, cl.due_at, c.name, c.archived_at, sch.settings school_settings FROM class_lessons cl ${SCHOOL_OF} WHERE cl.lesson_id=? AND cl.removed_at IS NULL ORDER BY c.name`, lessonId));
/** How much student work a delete would lose: students with any progress on a step / in a lesson (all its classes). */
export const stepWork = async stepId => (await q.get('SELECT COUNT(DISTINCT user_id) n FROM step_progress WHERE step_id=?', stepId)).n;
export const lessonWork = async lessonId => (await q.get('SELECT COUNT(DISTINCT p.user_id) n FROM step_progress p JOIN class_lessons cl ON cl.id=p.class_lesson_id WHERE cl.lesson_id=?', lessonId)).n;
/** Classes a lesson is in now (any teacher's), for the delete warning. */
export const lessonClassCount = async lessonId => (await q.get('SELECT COUNT(*) n FROM class_lessons cl JOIN classrooms c ON c.id=cl.class_id WHERE cl.lesson_id=? AND cl.removed_at IS NULL', lessonId)).n;
/** Students who have started any of these class lessons (for the editor's "live" notice). */
export const startedIn = async clIds => (clIds.length ? (await q.get(`SELECT COUNT(DISTINCT user_id) n FROM step_progress WHERE class_lesson_id IN (${clIds.map(() => '?').join(',')})`, ...clIds)).n : 0);
/** How many lessons colleagues share in a school (the viewer's own are not counted). */
export const sharedCount = async (u, schoolId) => (await q.get('SELECT COUNT(*) n FROM lessons WHERE school_id=? AND shared=1 AND archived_at IS NULL AND owner_id!=?', schoolId, u.id)).n;
