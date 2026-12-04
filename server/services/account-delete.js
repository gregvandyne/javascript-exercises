// Deleting an account (COPPA 312.6, GDPR Art 17; docs/decisions.md "Parent-made child accounts" B8). A grown-up deletes
// an account their family made (routes/family.js, behind madeOn and step-up); the platform admin deletes a grown-up's or
// teacher's account (adminDeleteAccount at the end, routes/admin.js). One transaction does everything that is in the
// database; the files (Builder uploads, screenshots, the profile photo) go right after it commits.
//
// What happens, in order:
//   1. sessions: every sign-in ends, then the rows go;
//   2. family: every link ends (unlinkAll, reason 'deleted') and the child's link codes go;
//   3. friends: both directions, pending ones too, chat blocks both ways and the chat counters;
//   4. chat: every message to or from the child goes (the other child's thread with them goes too), and the reports the
//      child filed. A message someone else reported keeps its row, with the body blanked, so the report stays for the
//      other child's safety (legal-review item 35);
//   5. the child's games, hard deleted: versions, Builder chats, uploads, saves, scores, plays, ratings, likes, class
//      shares and reports on them;
//   6. the child's rows on other games: saves, scores, ratings and likes (the games' totals adjusted), and their course
//      progress and band (services/courses.js), and the admin's activity rows (sign_ins, user_days); plays and the
//      reports they filed are kept without their user id;
//   7. Builder turns keep only what the family and AI-spend totals add up from (id, user, charged to, day, weight,
//      refunded); their request text goes. The per-day counters (builder_usage, ai_usage) hold no content and stay;
//   8. the profile photo; 9. Google sign-in rows, invites and class join requests, and the teaching loop's settings row;
//   10. the user row becomes a tombstone (like an account merge): deleted_<id>, no password, no friend code, banned.
//       made_by / made_by_family / made_at stay, so the yearly limit and the admin's "accounts this family made" count it;
//   11. the old username is reserved for RESERVE_DAYS (reserved_names), so nobody can sign up as the child;
//   12. one audit entry with ids only.
// Refused while the child is an active member of any school or class: school records belong to the school (FERPA,
// legal-review item 36), and a half-deleted account must not sit in a roster.
import * as blob from './blobstore.js';
import { forgetUserLogos } from './brands.js';
import { now, audit, qa, txa } from '../db.js';
import { getUser, endSessions } from '../auth.js';
import { unlinkAll } from './family.js';
import { inAnySchool } from './schools.js';
import { stillBilling } from './school-delete.js';
import * as photos from './photos.js';
import * as shots from './shots.js';
import { uploadPrefix } from '../builder/uploads.js';
import { forgetUser as forgetLive } from './classlive-results.js';
import { storyPrefix } from './story-jobs.js';
import { forgetUser as forgetClassroom } from './gclassroom.js';
import { forgetUser as forgetDash } from './dash.js';
import { forgetUser as forgetGameSets } from './game-sets.js';
import { forgetUser as forgetManipulatives } from './manipulatives.js';
import { forgetUser as forgetFigures } from './figures.js';
import { forgetUser as forgetCompanion } from './companion.js';
import { forgetUser as forgetStorybooks } from './storybook.js';

const DAY = 86400e3;
/** How long a deleted child's old username can't be taken. */
export const RESERVE_DAYS = 90;
/** The tombstone's look: a neutral picture, nothing of the child's. */
const TOMB = { avatar: '🙂', color: '#64748b' };

/** An active member of any school or class (deleting is refused then). */
export const inSchoolOrClass = async u => (await inAnySchool(u)) || !!(await qa.get("SELECT 1 FROM class_members WHERE user_id=? AND status='active'", u.id));
/** -> { ok, games: [ids] } (the caller stops any build in those games) | { ok:false, code:'notFound'|'inSchool' }
 *  leaveSchools (the platform admin deleting a grown-up's or teacher's account, adminDeleteAccount): instead of the
 *  refusal, the same transaction first ends their school and class memberships (marked 'left', their real name blanked),
 *  drops their staff invites, teacher seats and plan asks, revokes their billing grants and removes their own quiz sets. */
export async function deleteAccount(
  childId,
  actor,
  { by = 'grownup', parentMade = true, leaveSchools = false } = {}
) {
  const u = await getUser(childId);
  if (!u || !u.password_hash || /^deleted_/.test(u.username)) return { ok: false, code: 'notFound' };
  if (!leaveSchools && (await inSchoolOrClass(u))) return { ok: false, code: 'inSchool' };
  const t = now();
  const gameIds = (await qa.all('SELECT id FROM games WHERE owner_id=?', u.id)).map(r => r.id);
  const storyIds = (await qa.all('SELECT id FROM stories WHERE owner_id=?', u.id)).map(r => r.id);
  const versionIds = gameIds.length ? (await qa.all(`SELECT id FROM game_versions WHERE game_id IN (${gameIds.map(() => '?').join(',')})`, ...gameIds)).map(r => r.id) : [];
  await txa(async () => {
    // 0. (the admin's delete of a grown-up or teacher) their memberships and what they hold as school staff
    if (leaveSchools) {
      await qa.run("UPDATE school_members SET status='left', left_at=? WHERE user_id=? AND status='active'", t, u.id);
      await qa.run("UPDATE school_members SET roster_name='' WHERE user_id=?", u.id);
      await qa.run("UPDATE class_members SET status='left', left_at=? WHERE user_id=? AND status='active'", t, u.id);
      for (const tbl of ['staff_invites', 'teacher_seats']) await qa.run(`DELETE FROM ${tbl} WHERE user_id=?`, u.id);
      await qa.run('DELETE FROM school_plan_asks WHERE teacher_id=?', u.id);
      await qa.run('DELETE FROM live_sets WHERE owner_id=? AND school_id IS NULL', u.id);   // their own quiz sets (a school's stay)
      const fam = await qa.get('SELECT id FROM families WHERE owner_id=?', u.id);
      await qa.run("UPDATE billing_grants SET revoked_at=? WHERE revoked_at IS NULL AND ((owner_kind='teacher' AND owner_id=?) OR (owner_kind='family' AND owner_id=?))", t, u.id, fam ? fam.id : '');
    }
    // 0b. staff invites by email they sent, or that were sent to them (to an address of theirs, or accepted by them)
    const addrs = (await qa.all("SELECT LOWER(email) e FROM google_identities WHERE user_id=? AND email<>'' UNION SELECT LOWER(email) e FROM email_prefs WHERE user_id=? AND email<>''", u.id, u.id)).map(r => r.e);
    await qa.run(`DELETE FROM staff_email_invites WHERE invited_by=? OR used_by=?${addrs.length ? ` OR email IN (${addrs.map(() => '?').join(',')})` : ''}`, u.id, u.id, ...addrs);
    // 1. sessions
    await endSessions(u.id);
    await qa.run('DELETE FROM sessions WHERE user_id=?', u.id);
    // 2. family
    await unlinkAll(u.id, actor ? actor.id : null, 'deleted');
    await qa.run('DELETE FROM family_link_codes WHERE child_id=?', u.id);
    // 3. friends
    await qa.run('DELETE FROM friends WHERE user_id=? OR friend_id=?', u.id, u.id);
    await qa.run('DELETE FROM chat_blocks WHERE user_id=? OR blocked_id=?', u.id, u.id);
    await qa.run('DELETE FROM chat_usage WHERE user_id=?', u.id);
    await qa.run('DELETE FROM stt_usage WHERE user_id=?', u.id);   // speech to text counts (never audio)
    await qa.run('DELETE FROM stt_live WHERE user_id=?', u.id);    // live speech to text session ids (never audio)
    await forgetLive(u.id);                                       // Oomba Live: scores, and anything they hosted
    // 4. chat: reports the child filed go; a message of theirs someone else reported stays, blanked, for that report
    await qa.run('DELETE FROM chat_reports WHERE reporter_id=?', u.id);
    await qa.run("UPDATE chat_messages SET body='' WHERE from_id=? AND id IN (SELECT message_id FROM chat_reports)", u.id);
    await qa.run('DELETE FROM chat_messages WHERE (from_id=? OR to_id=?) AND id NOT IN (SELECT message_id FROM chat_reports)', u.id, u.id);
    // 5. the child's games
    for (const g of gameIds) {
      for (const tbl of ['game_versions', 'builder_chats', 'builder_uploads', 'saves', 'scores', 'plays', 'ratings', 'likes', 'game_classes', 'reports', 'builder_searches', 'game_folder_items']) await qa.run(`DELETE FROM ${tbl} WHERE game_id=?`, g);
      await qa.run('DELETE FROM games WHERE id=?', g);
    }
    // 6. the child's rows on other games
    for (const r of await qa.all('SELECT game_id FROM likes WHERE user_id=?', u.id)) await qa.run('UPDATE games SET likes=MAX(0, likes-1) WHERE id=?', r.game_id);
    for (const r of await qa.all('SELECT game_id, stars FROM ratings WHERE user_id=?', u.id)) await qa.run('UPDATE games SET rating_sum=MAX(0, rating_sum-?), rating_count=MAX(0, rating_count-1) WHERE id=?', r.stars, r.game_id);
    for (const tbl of ['saves', 'scores', 'ratings', 'likes', 'builder_uploads', 'course_progress', 'course_bands', 'course_pending_wins', 'grammar_lab_quiz', 'grammar_lab_place', 'story_reads', 'nq_xp_events', 'nq_daily_goals', 'nq_daily_activity', 'nq_laps', 'nq_placement', 'nq_sort_runs', 'nq_testout', 'user_days', 'sign_ins', 'team_welcomes', 'email_prefs', 'email_log', 'trial_emails', 'trial_nudges', 'oomba_prefs', 'teacher_brands']) await qa.run(`DELETE FROM ${tbl} WHERE user_id=?`, u.id);
    // their game folders (services/game-folders.js): the folders and what they hold; the games themselves are handled above
    await qa.run('DELETE FROM game_folder_items WHERE folder_id IN (SELECT id FROM game_folders WHERE owner_id=?)', u.id);
    await qa.run('DELETE FROM game_folders WHERE owner_id=?', u.id);
    await qa.run('DELETE FROM teacher_decks WHERE owner_id=?', u.id);   // their slide decks
    await qa.run('DELETE FROM stories WHERE owner_id=?', u.id);   // Story Builder videos (their files go after the commit)
    await qa.run('DELETE FROM story_edits WHERE owner_id=?', u.id);   // their story changes (for the daily limits)
    await qa.run('UPDATE plays SET user_id=NULL WHERE user_id=?', u.id);
    await qa.run('UPDATE reports SET user_id=NULL WHERE user_id=?', u.id);
    // 7. Builder turns: totals only
    await qa.run("UPDATE builder_turns SET request='{}' WHERE user_id=?", u.id);
    // 9. Google and class join requests
    for (const tbl of ['google_identities', 'google_invites', 'join_requests']) await qa.run(`DELETE FROM ${tbl} WHERE user_id=?`, u.id);
    await forgetClassroom(u.id);   // Google Classroom: the stored token (revoked at Google best-effort)
    // the teaching loop's row for a teacher (services/teach-loop.js: when they first opened a Check page or hid the card)
    await qa.run('DELETE FROM settings WHERE key=?', `teach.loop:${u.id}`);
    // 10. the tombstone (8: the photo's file goes after the commit, its flag here)
    await qa.run(`UPDATE users SET username=?, display_name='deleted', password_hash=NULL, friend_code=NULL, bio='', banned=1, photo_at=0, avatar=?, color=?,
      chat_enabled=0, lang='', theme='', character_spec=NULL, password_short=0, made_note_seen_at=NULL, pw_reset_note_at=NULL WHERE id=?`, `deleted_${u.id}`, TOMB.avatar, TOMB.color, u.id);
    // 11. the old name, reserved
    await qa.run('INSERT INTO reserved_names(name, until) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET until=excluded.until', u.username, t + RESERVE_DAYS * DAY);
    // 11b. question sets they kept in official games (their links stop opening a set)
    await forgetGameSets(u.id);
    // 11c. virtual math manipulatives: their saved boards, their work in sessions, the sessions they ran
    await forgetManipulatives(u.id);
    // and their solo practice counts on Manipulatives tasks (docs/decisions.md "Manipulatives: tasks you can practice and
    // assign"; their answers on assigned sets are class work in step_progress, kept with the class as every lesson's)
    await qa.run('DELETE FROM manip_practice WHERE user_id=?', u.id);
    // 11c2. Homeroom: their doodle and working-out pads (one per class desk), their class sign-in settings and picture
    // passwords
    await qa.run('DELETE FROM homeroom_doodles WHERE user_id=?', u.id);
    await qa.run('DELETE FROM homeroom_signins WHERE user_id=?', u.id);
    // their raised hand, hall pass and desk settings in a live class (step 3a)
    await qa.run('DELETE FROM homeroom_live WHERE user_id=?', u.id);
    // the teacher's comments and stickers on their finished handouts (step 2c)
    await qa.run('DELETE FROM homeroom_feedback WHERE user_id=?', u.id);
    // their reading routines on Reading handouts (docs/decisions.md "Homeroom: reading from the desk")
    await qa.run('DELETE FROM homeroom_reading WHERE user_id=?', u.id);
    // reading fluency (services/reading-fluency.js): their readings as a student, their passages and scale as a teacher
    await qa.run('DELETE FROM reading_fluency WHERE student_id=?', u.id);
    await qa.run('DELETE FROM reading_passages WHERE owner_id=?', u.id);   // readings keep the title and word count (passage_id: SET NULL)
    await qa.run('DELETE FROM reading_fluency_prefs WHERE user_id=?', u.id);
    // their K-2 desk setting, attendance marks and questions from home (docs/decisions.md "Homeroom: K-2 mode, absent and
    // at home")
    await qa.run('DELETE FROM homeroom_k2 WHERE user_id=?', u.id);
    await qa.run('DELETE FROM homeroom_attendance WHERE user_id=?', u.id);
    await qa.run('DELETE FROM homeroom_asks WHERE user_id=?', u.id);
    // their lines on the room in See the room (docs/decisions.md "Homeroom: touch drag, eraser, resizable area, the
    // whole board")
    await qa.run('DELETE FROM homeroom_marks WHERE user_id=?', u.id);
    // their notebook (docs/decisions.md "Homeroom: the notebook"): every tab and page, their own and their classes'
    await qa.run('DELETE FROM notebook_pages WHERE user_id=?', u.id);
    await qa.run('DELETE FROM notebook_tabs WHERE user_id=?', u.id);
    // their Homeroom lessons (step 2b; the lessons' question sets went with 11b)
    await qa.run('DELETE FROM homeroom_lessons WHERE owner_id=?', u.id);
    // the day plans they saved by name (docs/decisions.md "Homeroom: the day plan"; a class's plan of today stays with
    // the class, as its handouts do)
    await qa.run('DELETE FROM homeroom_day_plans WHERE owner_id=?', u.id);
    // the dated day plans of a week plan they saved for a class (docs/decisions.md "Homeroom: week plans, due dates,
    // copying plans"; they name the teacher's own lessons)
    await qa.run('DELETE FROM homeroom_week_days WHERE created_by=?', u.id);
    // onboarding, Needs a look, Oomba follow-ups (docs/decisions.md "Homeroom: onboarding, Needs a look, Oomba
    // follow-ups"): what they were shown once (the teacher's guide, the student's intro), a student's Seen and Snooze
    // marks on Needs a look, and the teacher's name off the marks they made (the class's other teachers keep them)
    await qa.run('DELETE FROM homeroom_seen WHERE user_id=?', u.id);
    await qa.run('DELETE FROM homeroom_look WHERE user_id=?', u.id);
    await qa.run('UPDATE homeroom_look SET set_by=NULL WHERE set_by=?', u.id);
    // where they helped as an aide (step 3c; the class's sub links and their log stay with the class)
    await qa.run('DELETE FROM homeroom_aides WHERE user_id=?', u.id);
    // what they put on their own desk on a class's board (services/homeroom-staged.js; the class's other teachers keep theirs)
    for (const r of await qa.all('SELECT class_id, staged FROM homeroom_rooms WHERE staged LIKE ?', `%${u.id}%`)) {
      let list = []; try { list = JSON.parse(r.staged) || []; } catch { /* kept as it was */ }
      const left = Array.isArray(list) ? list.filter(x => !x || x.by !== u.id) : [];
      await qa.run('UPDATE homeroom_rooms SET staged=? WHERE class_id=?', JSON.stringify(left), r.class_id);
    }
    // Manipulatives tools handed out (services/homeroom-tools.js): their name off the handouts they gave and off the
    // desks they were on (the handout stays with the class, as a game's does)
    for (const r of await qa.all('SELECT class_id, tools FROM homeroom_rooms WHERE tools LIKE ?', `%${u.id}%`)) {
      let list = []; try { list = JSON.parse(r.tools) || []; } catch { /* kept as it was */ }
      // (a handout that was only theirs goes: an empty list would mean the whole class)
      const left = (Array.isArray(list) ? list : []).filter(x => x && typeof x === 'object' && !(Array.isArray(x.students) && x.students.length === 1 && x.students[0] === u.id))
        .map(x => ({ ...x, by: x.by === u.id ? '' : x.by, students: Array.isArray(x.students) ? x.students.filter(id => id !== u.id) : [] }));
      await qa.run('UPDATE homeroom_rooms SET tools=? WHERE class_id=?', JSON.stringify(left), r.class_id);
    }
    // 11d. Figures: their worksheets (question sets), presets and "Power with AI" switch
    await forgetFigures(u.id);
    // 11e. Oomba, the teaching companion: their conversation, its attached texts and pictures (services/companion.js)
    await forgetCompanion(u.id);
    // 11f. the book maker: their books, the pictures in them, shares, readers' places and chats; their own reading places
    await forgetStorybooks(u.id);
    // 12. the audit (ids only, never the old name)
    await audit(actor ? actor.id : null, 'user.delete', u.id, { by: actor ? actor.id : null, kind: by, ...(parentMade ? { parentMade: true } : {}) });
  });
  // The files, after the commit (a failure here leaves a file without a database row, never the other way round).
  await photos.removePhoto(u.id, actor ? actor.id : u.id);
  await forgetDash(u.id);   // classroom dashboards: their own screens and background pictures
  // Through the blobstore (services/blobstore.js): gone before this returns on the disk; on R2 in the background.
  for (const g of gameIds) blob.discardPrefix(uploadPrefix(g));
  for (const v of versionIds) blob.discard(shots.keyFor(v));
  for (const id of storyIds) blob.discardPrefix(storyPrefix(id));
  forgetUserLogos(u.id);   // their own brand's logo (services/brands.js)
  return { ok: true, games: gameIds };
}

// ---------------------------------------------------------------- the platform admin deletes a grown-up or teacher
// (routes/schools.js /admin/users/:id/delete). Their school and class memberships end first (deleteAccount
// leaveSchools); schools they made are NOT deleted: the confirm page lists them, to delete one by one
// (services/school-delete.js). Refused for a platform admin, for the admin themselves, for children (a family deletes
// a made child; a school account leaves with its school), and while a Stripe subscription of theirs (the Teacher plan,
// or their family's plan) will still charge.
/** A grown-up's or teacher's account: a family account, school staff (now or before), or signed up as a teacher. */
export const isAdultAccount = async u => !!u && !u.is_guest && (u.account_type === 'grownup' || u.signup_as === 'teacher'
  || !!(await qa.get("SELECT 1 FROM school_members WHERE user_id=? AND role!='student'", u.id)));
/** Why the admin may not delete this account, or null. -> null | 'notFound'|'self'|'platformAdmin'|'notAdult'|'billing' */
export async function adminDeleteRefusal(actor, u) {
  if (!u || !u.password_hash || /^deleted_/.test(u.username)) return 'notFound';
  if (actor && actor.id === u.id) return 'self';
  if (u.role === 'admin') return 'platformAdmin';
  if (!(await isAdultAccount(u))) return 'notAdult';
  if ((await billingOf(u)).length) return 'billing';
  return null;
}
/** Their subscriptions that will still charge: the Teacher plan (owner 'teacher') and their family's plan. */
async function billingOf(u) {
  const fam = await qa.get('SELECT id FROM families WHERE owner_id=?', u.id);
  return [...(await stillBilling('teacher', u.id)), ...(fam ? await stillBilling('family', fam.id) : [])];
}
/** What the delete does, for the confirm page. -> null | { user, refusal, schools, createdSchools, classes, children, billing } */
export async function adminDeletePlan(actor, userId) {
  const u = await getUser(userId); if (!u) return null;
  const fam = await qa.get('SELECT id FROM families WHERE owner_id=?', u.id);
  return {
    user: u,
    refusal: await adminDeleteRefusal(actor, u),
    schools: await qa.all(`SELECT s.id, s.name, s.slug, m.role FROM school_members m JOIN schools s ON s.id=m.school_id WHERE m.user_id=? AND m.status='active' ORDER BY s.name COLLATE NOCASE`, u.id),
    createdSchools: await qa.all('SELECT id, name, slug, archived_at FROM schools WHERE created_by=? ORDER BY name COLLATE NOCASE', u.id),
    classes: (await qa.get("SELECT COUNT(*) n FROM class_members WHERE user_id=? AND status='active'", u.id)).n,
    games: (await qa.get("SELECT COUNT(*) n FROM games WHERE owner_id=?", u.id)).n,
    children: fam ? (await qa.get('SELECT COUNT(*) n FROM family_children WHERE family_id=? AND unlinked_at IS NULL', fam.id)).n : 0,
    billing: await billingOf(u),
  };
}
/** The platform admin deletes a grown-up's or teacher's account. -> deleteAccount's result | { ok:false, code } */
export async function adminDeleteAccount(actor, userId) {
  const u = await getUser(userId);
  const no = await adminDeleteRefusal(actor, u);
  if (no) return { ok: false, code: no };
  return await deleteAccount(u.id, actor, { by: 'admin', parentMade: false, leaveSchools: true });
}
