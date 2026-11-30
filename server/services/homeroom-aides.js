// Homeroom, step 3c: aides (docs/decisions.md "Homeroom: supports, aides and sub links"). A class's teacher lets another
// adult help in the class's Homeroom: by an invite link (they open it signed in to their own staff account; the teacher
// sends it by email themselves) or by picking a teacher of the same school. An aide opens that class's Homeroom only:
// the desks and their live status, hands and the hall pass, a look at a student's desk, comments and stickers, a
// student's supports (to read, not change). An aide never changes grades or grading, removes handouts, edits groups or
// seating, plans with the AI, sees billing, ends class or reads a notebook: those services ask canUseClass (the class's
// own teachers), and the routes refuse an aide with 403. The aide needs no Teacher plan: the class has Homeroom through
// its own teacher's (services/homeroom.js classHasHomeroom). The teacher removes an aide at any time.
//
// Who can be an aide: staff of the class's own school (an active school_members row of that school, not a student, on
// an adult staff account: auth.js accountKind 'staff'), never a student, a grown-up (family) account, a guest, a banned
// account or staff of another school; never one of the class's own teachers (they already run it). This is checked when
// the invite is taken and again on every read (isAide), so an aide who leaves the school loses access at once.
//
// An aide's access ends by itself one year after they joined (expires_at: the same day one year later; db.js
// aideTermEnd). The teacher sees the end date in the aides list and renews it for another year, or removes the aide at
// any time. An aide who is not staff of the class's school is suspended (suspended 'notAtSchool', never deleted):
// suspendCrossSchool runs at every startup (server/index.js logs hub.aides.crossSchoolSuspended n=X), and the teacher
// sees "Suspended: not at this school" with Remove (docs/decisions.md "Hub privacy: aides, notebooks, watching").
import crypto from 'node:crypto';
import { q, uid, now, audit, aideTermEnd } from '../db.js';
import { accountKind, getUser } from '../auth.js';
import * as S from './schools.js';
import * as H from './homeroom.js';

const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });
/** Aides and open invites a class may have at once. */
export const AIDES_MAX = 10;
/** An invite link works this long, once. */
export const INVITE_MS = 7 * 86400e3;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export const hashOf = token => crypto.createHash('sha256').update(String(token || '')).digest('hex');

/** May this account be an aide at all (an adult staff account)? */
export const adultStaff = u => !!u && !u.is_guest && !u.banned && !u.hrSub && accountKind(u) === 'staff';
/** Is this account staff (a teacher or a school admin, active) of the class's own school? */
export const staffOfSchool = (userId, c) => !!c && !!userId && !!q.get("SELECT 1 FROM school_members WHERE school_id=? AND user_id=? AND status='active' AND role!='student'", c.school_id, userId);
const rowOf = (classId, userId) => q.get("SELECT * FROM homeroom_aides WHERE class_id=? AND user_id=? AND status='active'", classId, userId) || null;
/** Does this aide row give access now: not suspended and not past its end? */
const rowLive = (r, at = now()) => !!r && !r.suspended && (r.expires_at || 0) > at;
/** Is this person an aide of this class now (the class having Homeroom through its own teacher)? Staff of the class's
 *  school only, not suspended, before the end of their term. */
export function isAide(u, c, at = now()) {
  if (!H.on() || !c || c.archived_at || !adultStaff(u) || S.teaches(u, c.id)) return false;
  return rowLive(rowOf(c.id, u.id), at) && staffOfSchool(u.id, c) && H.classHasHomeroom(c);
}
H.onHelper((u, c) => (isAide(u, c) ? 'aide' : null));

const nameOf = r => (r.user_id ? (S.staffName({ id: r.user_id }) || (getUser(r.user_id) || {}).display_name || '') : '');
/** Why an active aide has no access, or '': 'notAtSchool' (suspended, or not staff of the school now) | 'ended'. */
function holdOf(r, c, at) {
  if (r.suspended || !staffOfSchool(r.user_id, c)) return 'notAtSchool';
  return (r.expires_at || 0) > at ? '' : 'ended';
}
/** The class's aides and open invites, for its teacher: [{ id, status: active | invited, name, email, at, until,
 *  ends (an aide: when their access ends), ended (true once it has), suspended ('notAtSchool') }]. */
export function listFor(c, at = now()) {
  return q.all('SELECT * FROM homeroom_aides WHERE class_id=? ORDER BY created_at', c.id)
    .filter(r => r.status === 'active' || (r.invite_until || 0) > at)
    .map(r => {
      const hold = r.status === 'active' ? holdOf(r, c, at) : '';
      return { id: r.id, status: r.status, name: nameOf(r), email: r.email || '', at: r.joined_at || r.created_at, ...(r.status === 'invited' ? { until: r.invite_until } : { ends: r.expires_at || 0 }),
        ...(hold === 'ended' ? { ended: true } : {}), ...(hold === 'notAtSchool' ? { suspended: 'notAtSchool' } : {}) };
    });
}
/** The school's staff a teacher may add as an aide at once: its other staff, not the class's teachers or aides yet. */
export function staffToAdd(u, c) {
  const aides = q.all("SELECT user_id FROM homeroom_aides WHERE class_id=? AND status='active'", c.id).map(r => r.user_id);
  const taken = new Set([...S.roster(c.id).filter(p => p.role === 'teacher').map(p => p.id), ...aides]);
  return S.members(c.school_id, 'staff').filter(m => !m.banned && m.id !== u.id && !taken.has(m.id))
    .map(m => ({ id: m.id, name: m.roster_name || m.display_name || m.username })).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 200);
}
const room = c => listFor(c).length < AIDES_MAX;
const teacherOnly = (u, c) => (H.canUseClass(u, c) ? null : fail(H.helperRole(u, c) ? 'forbidden' : 'notFound'));

/** An invite link for an aide ({ email }: optional, only to remember who it was for). The class's teachers only.
 *  -> { ok, token, aide } (the token is shown once; only its hash is kept) */
export function invite(u, c, { email = '' } = {}) {
  const no = teacherOnly(u, c); if (no) return no;
  const mail = String(email || '').trim().slice(0, 254);
  if (mail && !EMAIL.test(mail)) return fail('badEmail');
  if (!room(c)) return fail('tooManyAides');
  const token = crypto.randomBytes(24).toString('base64url'), id = uid(12), t = now();
  q.run("INSERT INTO homeroom_aides(id, class_id, user_id, status, invite_hash, invite_until, email, invited_by, created_at) VALUES (?,?,NULL,'invited',?,?,?,?,?)",
    id, c.id, hashOf(token), t + INVITE_MS, mail, u.id, t);
  audit(u.id, 'homeroom.aide_invite', c.id, { aide: id, email: !!mail });
  return ok({ token, aide: listFor(c).find(x => x.id === id) });
}
/** A teacher of the same school as an aide, at once. The class's teachers only. -> { ok, aide } */
export function addStaff(u, c, userId) {
  const no = teacherOnly(u, c); if (no) return no;
  const p = getUser(String(userId || ''));
  if (!p || !staffToAdd(u, c).some(x => x.id === p.id) || !adultStaff(p)) return fail('notStaff');
  if (!room(c)) return fail('tooManyAides');
  const id = uid(12), t = now();
  q.run("INSERT INTO homeroom_aides(id, class_id, user_id, status, invited_by, created_at, joined_at, expires_at) VALUES (?,?,?,'active',?,?,?,?)", id, c.id, p.id, u.id, t, t, aideTermEnd(t));
  audit(u.id, 'homeroom.aide_add', c.id, { aide: id, user: p.id });
  return ok({ aide: listFor(c).find(x => x.id === id) });
}
/** Renew an aide for another year from now (an ended aide too). Never a suspended aide or one who is not staff of the
 *  class's school now (they are suspended then), nor an invite nobody has taken yet ('aideNotYet': there is no one to
 *  renew; the teacher can remove it and make a new link). The class's teachers only. -> { ok, aide } */
export function renew(u, c, aideId, at = now()) {
  const no = teacherOnly(u, c); if (no) return no;
  const r = q.get('SELECT * FROM homeroom_aides WHERE id=? AND class_id=?', String(aideId || ''), c.id);
  if (!r) return fail('notFound');
  if (r.status !== 'active') return fail('aideNotYet');
  if (r.suspended || !staffOfSchool(r.user_id, c)) {
    if (!r.suspended) q.run("UPDATE homeroom_aides SET suspended='notAtSchool', suspended_at=? WHERE id=?", at, r.id);
    return fail('aideSuspended');
  }
  q.run('UPDATE homeroom_aides SET expires_at=? WHERE id=?', aideTermEnd(at), r.id);
  audit(u.id, 'homeroom.aide_renew', c.id, { aide: r.id });
  return ok({ aide: listFor(c, at).find(x => x.id === r.id) });
}
/** Startup (server/index.js): every active aide who is not staff of the class's school is suspended, kept for the
 *  teacher to see and remove. -> how many were suspended now */
export function suspendCrossSchool(at = now()) {
  return q.run(`UPDATE homeroom_aides SET suspended='notAtSchool', suspended_at=? WHERE status='active' AND suspended='' AND user_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM classrooms c JOIN school_members m ON m.school_id=c.school_id AND m.user_id=homeroom_aides.user_id AND m.status='active' AND m.role!='student'
      WHERE c.id=homeroom_aides.class_id)`, at).changes;
}
/** Remove an aide (or an open invite) now. The class's teachers only. -> { ok } */
export function remove(u, c, aideId) {
  const no = teacherOnly(u, c); if (no) return no;
  const r = q.run('DELETE FROM homeroom_aides WHERE id=? AND class_id=?', String(aideId || ''), c.id);
  if (!r.changes) return fail('notFound');
  audit(u.id, 'homeroom.aide_remove', c.id, { aide: String(aideId) });
  return ok();
}

// ---------------------------------------------------------------- the invite link
/** The open invite a token is for: { row, c } or null (used, ended, removed, the class gone or archived). */
export function inviteOf(token, at = now()) {
  if (!token || String(token).length > 100) return null;
  const r = q.get("SELECT * FROM homeroom_aides WHERE invite_hash=? AND status='invited'", hashOf(token));
  if (!r || (r.invite_until || 0) <= at) return null;
  const c = S.getClass(r.class_id);
  return c && !c.archived_at ? { row: r, c } : null;
}
/** May this signed-in person take this class's invite? '' (yes), 'notAdult' (not an adult staff account) or
 *  'notThisSchool' (staff, but not of the class's school). */
export const whyNot = (u, c) => (!adultStaff(u) ? 'notAdult' : staffOfSchool(u.id, c) ? '' : 'notThisSchool');
/** The signed-in person takes the invite: they become the class's aide for one year from now (the link then stops
 *  working). Only an adult staff account of the class's own school; one of the class's own teachers is simply sent to
 *  the class. Someone refused leaves the invite as it was. -> { ok, c } */
export function accept(u, token) {
  const x = inviteOf(token); if (!x) return fail('inviteGone');
  if (S.teaches(u, x.c.id)) return ok({ c: x.c, teacher: true });
  const why = whyNot(u, x.c); if (why) return fail(why);
  const t = now(), had = rowOf(x.c.id, u.id);
  if (had) {
    // already an aide here (ended, perhaps): this invite renews them
    q.run('DELETE FROM homeroom_aides WHERE id=?', x.row.id);
    q.run("UPDATE homeroom_aides SET expires_at=?, suspended='', suspended_at=NULL WHERE id=?", aideTermEnd(t), had.id);
  } else q.run("UPDATE homeroom_aides SET user_id=?, status='active', invite_hash=NULL, invite_until=NULL, joined_at=?, expires_at=? WHERE id=?", u.id, t, aideTermEnd(t), x.row.id);
  audit(u.id, 'homeroom.aide_join', x.c.id, { aide: had ? had.id : x.row.id });
  return ok({ c: x.c });
}
/** The classes this person helps in as an aide now: [{ id, name }] (their own list of where to go). */
export const classesFor = u => (adultStaff(u) ? q.all("SELECT c.id, c.name FROM homeroom_aides a JOIN classrooms c ON c.id=a.class_id WHERE a.user_id=? AND a.status='active' AND c.archived_at IS NULL ORDER BY c.name", u.id)
  .filter(c => isAide(u, S.getClass(c.id))) : []);

// A class deleted: its aides go (its rows also go with the class row itself).
S.onClassLeave(({ classId, userId = null } = {}) => { if (classId && !userId) q.run('DELETE FROM homeroom_aides WHERE class_id=?', classId); });
