// Deleting a whole school (the platform admin only: routes/schools.js /admin/schools/:id/delete). For test schools and
// schools made by mistake: a school that holds a Google domain it should not (schools.settings googleDomains) blocks the
// real school from saving it (services/google.js domainTakenBy), and archiving is not always what is wanted.
//
// One transaction removes the school and everything tied to it:
//   - its classes, with their rosters (class_members), join requests, units, assigned lessons (class_lessons), the
//     students' progress and rubric scores on them, games shared with them (game_classes), Oomba Live teams, support
//     and runs, every classroom-dashboard row (and, after the commit, the dashboard pictures' files) and the Google
//     Classroom link rows (gc_*), the Homeroom seating, groups, teacher's area and live state (homeroom_rooms), the students' desk pads (homeroom_doodles) and their lines on the room (homeroom_marks), the week plans' dated day plans (homeroom_week_days), the teacher's Seen and Snooze marks on Needs a look (homeroom_look), their sign-in settings and picture passwords (homeroom_signins), raised hands, hall passes and desk locks (homeroom_live), the Homeroom handouts' order and grading (homeroom_handouts) and the teacher's comments and stickers on them (homeroom_feedback), the students' reading routines on Reading handouts (homeroom_reading), their K-2 desk settings, attendance marks and questions from home (homeroom_k2, homeroom_attendance, homeroom_asks), the class's aides, sub links and their log (homeroom_aides, homeroom_sub_links, homeroom_sub_log), the students' notebook tabs and pages for the class (notebook_tabs, notebook_pages; their own tabs stay with them), and the shares of
//     teachers' own books with them (made_book_classes; the books stay), flashcard sets shared with them (flash_shares;
//     the sets stay with their owner);
//   - the school's lessons, folders, standards tags and rubrics; quiz sets made at the school stay with their owner,
//     no longer shared (live_sets.school_id NULL);
//   - its memberships (school_members), staff invites, Google invites, announcements to it, billing requests, plan
//     asks, teacher seats, and its billing grants and checkout sessions;
//   - accounts the school made (users.managed_school) are switched off as when they leave the school: banned, signed
//     out, their Google sign-in and family links gone. The rows stay (like any account, the admin deletes it apart).
// Kept: people's own accounts (only their membership goes), Stripe's record of ended subscriptions and their customer
// ids and events (billing_subscriptions, billing_customers, billing_events: ids and money only), the one-trial-ever
// rows (teacher_trials), "Set up my school" requests (their school_id is cleared) and the audit log.
// Refused while the school has a Stripe subscription that will still charge (cancel it first), so nobody is billed for
// a school that no longer exists.
import * as blob from './blobstore.js';
import { forgetSchoolLogos } from './brands.js';
import { audit, qa, txa } from '../db.js';
import { getSchool, settingsOf, classDeleted } from './schools.js';
import { unlinkAll } from './family.js';
import { currentLivemode } from './stripe.js';
import { picKey, pdfKey, hubKey } from './dash.js';

const marks = ids => ids.map(() => '?').join(',');
/** DELETE FROM table WHERE col IN (ids); nothing to do for no ids. -> rows removed */
const delIn = async (table, col, ids) => (ids.length ? (await qa.run(`DELETE FROM ${table} WHERE ${col} IN (${marks(ids)})`, ...ids)).changes : 0);
const countIn = async (table, col, ids) => (ids.length ? (await qa.get(`SELECT COUNT(*) n FROM ${table} WHERE ${col} IN (${marks(ids)})`, ...ids)).n : 0);

// Every table with a school_id, class_id or class_lesson_id column is in exactly one of these lists
// (tests/unit/admin-delete.test.js checks it against the schema, so a new table can't be forgotten).
/** Rows removed by the school's id. */
export const BY_SCHOOL = ['school_members', 'staff_invites', 'staff_email_invites', 'google_invites', 'gc_pending', 'lesson_folders', 'lessons', 'rubrics',
  'announcements', 'billing_requests', 'school_plan_asks', 'teacher_seats'];
/** Rows removed by its classes' ids. */
export const BY_CLASS = ['class_members', 'reading_fluency', 'join_requests', 'class_units', 'game_classes', 'gc_posts', 'gc_links', 'gc_syncs', 'gc_roster',
  'live_class_teams', 'live_class_team_cfg', 'live_support', 'dash_layouts', 'dash_class', 'dash_students', 'dash_links', 'dash_pushes',
  'dash_help', 'dash_checks', 'dash_passes', 'dash_points', 'dash_point_awards', 'dash_class_points', 'dash_moods', 'dash_pictures', 'dash_builds', 'dash_feeds', 'live_runs', 'manip_sessions', 'homeroom_rooms', 'homeroom_doodles', 'homeroom_signins', 'homeroom_live', 'homeroom_handouts', 'homeroom_feedback', 'homeroom_reading', 'homeroom_k2', 'homeroom_attendance', 'homeroom_asks', 'homeroom_aides', 'homeroom_marks', 'homeroom_week_days', 'homeroom_look', 'homeroom_sub_log', 'homeroom_sub_links', 'notebook_pages', 'notebook_tabs', 'made_book_classes', 'flash_shares', 'typing_goals', 'class_lessons'];
/** Rows removed by its classes' assigned lessons. */
export const BY_CLASS_LESSON = ['step_progress', 'class_lesson_students', 'rubric_scores', 'gc_grades', 'lessons_retired', 'proof_insights'];
/** Rows kept, with why (handled apart or history). */
export const KEPT = {
  schools: 'the school row itself, deleted last',
  classrooms: 'the classes, deleted by school_id after their rows',
  live_sets: 'the owner keeps their quiz set; school_id is cleared and it is no longer shared',
  school_requests: 'the request stays as a record; its school_id is cleared',
  teacher_trials: 'one free trial ever per school/teacher/email (no school data)',
  game_folders: 'the owner keeps their folder of games; school_id is cleared and it is no longer shared',
};

/** Stripe subscriptions of an owner that will still charge: live mode always, test mode when the site runs on a test
 *  key; not ended (canceled, incomplete_expired), not orphaned, not already set to end at the period's end. */
export async function stillBilling(kind, id) {
  return await qa.all(`SELECT stripe_subscription_id, plan, status, livemode, current_period_end FROM billing_subscriptions
    WHERE owner_kind=? AND owner_id=? AND (livemode=1 OR livemode=?) AND orphaned_at IS NULL AND cancel_at_period_end=0
      AND status NOT IN ('canceled', 'incomplete_expired')`, kind, String(id), currentLivemode());
}

async function idsOf(schoolId) {
  const classIds = (await qa.all('SELECT id FROM classrooms WHERE school_id=?', schoolId)).map(r => r.id);
  const classLessonIds = classIds.length ? (await qa.all(`SELECT id FROM class_lessons WHERE class_id IN (${marks(classIds)})`, ...classIds)).map(r => r.id) : [];
  const lessonIds = (await qa.all('SELECT id FROM lessons WHERE school_id=?', schoolId)).map(r => r.id);
  const pictureIds = classIds.length ? (await qa.all(`SELECT id FROM dash_pictures WHERE class_id IN (${marks(classIds)})`, ...classIds)).map(r => r.id) : [];
  const schoolAccounts = (await qa.all('SELECT id FROM users WHERE managed_school=?', schoolId)).map(r => r.id);
  return { classIds, classLessonIds, lessonIds, pictureIds, schoolAccounts };
}

/** What deleting the school would remove (for the confirm page). -> null | { school, domains, classes, counts, billing } */
export async function schoolDeletePlan(schoolId) {
  const school = await getSchool(schoolId); if (!school) return null;
  const ids = await idsOf(school.id), s = school.id;
  const n = async (sql, ...a) => (await qa.get(sql, ...a)).n;
  const domains = settingsOf(school).googleDomains;
  return {
    school,
    domains: Array.isArray(domains) ? domains : [],
    classes: await qa.all('SELECT id, name, archived_at FROM classrooms WHERE school_id=? ORDER BY name COLLATE NOCASE', s),
    counts: {
      staff: await n("SELECT COUNT(*) n FROM school_members WHERE school_id=? AND role!='student' AND status='active'", s),
      students: await n("SELECT COUNT(*) n FROM school_members WHERE school_id=? AND role='student' AND status='active'", s),
      memberRows: await n('SELECT COUNT(*) n FROM school_members WHERE school_id=?', s),
      schoolAccounts: ids.schoolAccounts.length,
      classes: ids.classIds.length,
      classMembers: await countIn('class_members', 'class_id', ids.classIds),
      joinRequests: await countIn('join_requests', 'class_id', ids.classIds),
      assignments: ids.classLessonIds.length,
      progress: (await countIn('step_progress', 'class_lesson_id', ids.classLessonIds)) + (await countIn('rubric_scores', 'class_lesson_id', ids.classLessonIds)),
      lessons: ids.lessonIds.length,
      rubrics: await n('SELECT COUNT(*) n FROM rubrics WHERE school_id=?', s),
      gameShares: await countIn('game_classes', 'class_id', ids.classIds),
      invites: (await n('SELECT COUNT(*) n FROM google_invites WHERE school_id=?', s)) + (await n('SELECT COUNT(*) n FROM staff_invites WHERE school_id=?', s))
        + (await n('SELECT COUNT(*) n FROM staff_email_invites WHERE school_id=?', s)),
      dashboards: (await countIn('dash_layouts', 'class_id', ids.classIds)) + (await countIn('dash_class', 'class_id', ids.classIds)),
      liveRuns: await countIn('live_runs', 'class_id', ids.classIds),
      googleClassroom: await countIn('gc_links', 'class_id', ids.classIds),
      billingRows: (await n('SELECT COUNT(*) n FROM billing_requests WHERE school_id=?', s)) + (await n('SELECT COUNT(*) n FROM teacher_seats WHERE school_id=?', s))
        + (await n("SELECT COUNT(*) n FROM billing_grants WHERE owner_kind='school' AND owner_id=?", s)) + (await n('SELECT COUNT(*) n FROM school_plan_asks WHERE school_id=?', s)),
    },
    billing: await stillBilling('school', s),
  };
}

/** Delete the school and everything tied to it (see the top of this file). by: the platform admin.
 *  -> { ok:true, counts } | { ok:false, code:'notFound'|'billing', subscriptions? } */
export async function deleteSchool(by, schoolId) {
  const school = await getSchool(schoolId); if (!school) return { ok: false, code: 'notFound' };
  const subs = await stillBilling('school', school.id);
  if (subs.length) return { ok: false, code: 'billing', subscriptions: subs.map(r => r.stripe_subscription_id) };
  const s = school.id;
  const { classIds, classLessonIds, lessonIds, pictureIds, schoolAccounts } = await idsOf(s);
  const counts = {};
  await txa(async () => {
    // Rows hanging off the classes' assigned lessons, dashboards and live runs first (they are found through them).
    for (const tbl of BY_CLASS_LESSON) counts[tbl] = await delIn(tbl, 'class_lesson_id', classLessonIds);
    const pushIds = classIds.length ? (await qa.all(`SELECT id FROM dash_pushes WHERE class_id IN (${marks(classIds)})`, ...classIds)).map(r => r.id) : [];
    const checkIds = classIds.length ? (await qa.all(`SELECT id FROM dash_checks WHERE class_id IN (${marks(classIds)})`, ...classIds)).map(r => r.id) : [];
    const runIds = classIds.length ? (await qa.all(`SELECT id FROM live_runs WHERE class_id IN (${marks(classIds)})`, ...classIds)).map(r => r.id) : [];
    await delIn('dash_push_hidden', 'push_id', pushIds); await delIn('dash_answers', 'check_id', checkIds);
    await delIn('live_run_scores', 'run_id', runIds); await delIn('live_run_log', 'run_id', runIds);
    for (const tbl of BY_CLASS) counts[tbl] = await delIn(tbl, 'class_id', classIds);
    // The school's lessons: their steps and standards tags; a quiz set made from one keeps its items.
    await delIn('lesson_steps', 'lesson_id', lessonIds); await delIn('lesson_standards', 'lesson_id', lessonIds);
    if (lessonIds.length) await qa.run(`UPDATE live_sets SET lesson_id=NULL WHERE lesson_id IN (${marks(lessonIds)})`, ...lessonIds);
    await qa.run('UPDATE live_sets SET school_id=NULL, shared=0 WHERE school_id=?', s);
    await qa.run('UPDATE game_folders SET school_id=NULL, shared_at=NULL WHERE school_id=?', s);   // a teacher's folder stays theirs, unshared
    // Accounts the school made: switched off, as when they leave the school (schools.js removeMember).
    for (const id of schoolAccounts) {
      await qa.run('UPDATE users SET banned=1 WHERE id=?', id); await qa.run('DELETE FROM sessions WHERE user_id=?', id);
      await unlinkAll(id, by.id, 'school_delete');
      await qa.run('DELETE FROM google_identities WHERE user_id=?', id);
    }
    for (const tbl of BY_SCHOOL) counts[tbl] = (await qa.run(`DELETE FROM ${tbl} WHERE school_id=?`, s)).changes;
    await qa.run("DELETE FROM billing_grants WHERE owner_kind='school' AND owner_id=?", s);
    await qa.run("DELETE FROM billing_checkouts WHERE owner_kind='school' AND owner_id=?", s);
    await qa.run('UPDATE school_requests SET school_id=NULL WHERE school_id=?', s);
    for (const c of classIds) await classDeleted(c);   // other modules' per-class rows (schools.js onClassLeave)
    await qa.run('DELETE FROM classrooms WHERE school_id=?', s);
    await qa.run('DELETE FROM schools WHERE id=?', s);
    // Ids and counts only: never the school's name, its domains or anyone's name.
    await audit(by.id, 'school.delete', s, { classes: classIds.length, members: counts.school_members, schoolAccounts: schoolAccounts.length });
  });
  // A dash_pictures row is a picture (<id>.jpg), a Class Board PDF (<id>.pdf) or a Hub file (<id>.file): every file goes.
  for (const id of pictureIds) for (const k of [picKey(id), pdfKey(id), hubKey(id)]) blob.discard(k);   // services/blobstore.js
  forgetSchoolLogos(s);   // the school's brand's logo (services/brands.js)
  return { ok: true, counts };
}
