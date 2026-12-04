// The Oomba chat's one Assign card for every build (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec
// 2026)"): a Figures worksheet, a Manipulatives board's practice, a Builder activity, a saved activity of a set game, a
// lesson plan. The card asks "Who gets it?" (Whole class, A group, Pick students) and a due day; the tap sends
// { to: { kind: 'all' | 'group' | 'students', ids }, due } and everything is checked again here before anything is
// assigned: the class is one the teacher may assign to, a group is one of the class's groups (it becomes its members as
// they are now, as services/homeroom-handouts.js studentsFor makes a hand-out's group), students are current students
// of the class, the day is a real day.
//
// Privacy: the picker's roster (GET /api/companion/assign-targets/:classId, targetsOf below) reaches only the teacher's
// own page; the chat's turns keep student ids and counts only, never names, and the AI's history says only how many
// (services/companion.js appShown). Names on the card are filled in by the browser from the roster.
import * as S from './schools.js';
import * as H from './homeroom.js';
import * as HO from './homeroom-handouts.js';
import * as GC from './gclassroom.js';
import * as GF from './game-folders.js';

import { filterAsync } from '../db/each.js';

const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });
/** At most this many students picked by name on one card (a class's roster is smaller in practice). */
export const PICK_MAX = 200;
export const KINDS = Object.freeze(['all', 'group', 'students']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** May this teacher see this class's roster for an assign card? Staff who manage the class (the class page's own
 *  check: schools.js canManageClass), never an archived class. */
export const mayTarget = async (u, c) => !!(u && c && !u.banned && !c.archived_at && (await S.isSchoolStaff(u)) && (await S.canManageClass(u, c)));

/**
 * The picker's roster for one class: { ok, classId, className, gc (linked to Google Classroom), groups: [{ id, name,
 * color, count, members }], students: [{ id, name }] }. Only what the picker needs: no usernames, emails or scores. A
 * group with nobody in it is listed with count 0 (the card shows it, but it cannot be picked). t: the page's strings
 * (a default group's name follows the teacher's language).
 */
export async function targetsOf(u, classId, t = null) {
  const c = await S.getClass(String(classId || ''));
  if (!(await mayTarget(u, c))) return fail('notFound');
  const room = await H.roomOf(c.id), ids = new Set(room.students.map(s => s.id));
  const groupName = g => String(g.name || '').trim() || (g.key && t ? t(`js.homeroom.groups.${g.key}`) : '') || '';
  const groups = room.groups.map(g => {
    const members = [...ids].filter(id => room.members[id] === g.id);
    return { id: String(g.id), name: groupName(g), color: String(g.color || ''), count: members.length, members };
  });
  return ok({ classId: c.id, className: c.name, gc: !!(await GC.linkOf(c.id)), groups, students: room.students.map(s => ({ id: s.id, name: s.name })) });
}

/**
 * Who a card's tap is for, checked now: -> { ok, students (ids; [] the whole class), kind, n (how many students), group? }
 * | { ok: false, code: 'badTarget' | 'emptyGroup' | 'notInClass' | 'noStudents' | 'tooMany' }.
 */
export async function resolveTo(c, to) {
  const kind = to && KINDS.includes(to.kind) ? to.kind : null;
  if (!kind || !c) return fail('badTarget');
  const ids = Array.isArray(to.ids) ? [...new Set(to.ids.map(String))] : [];
  if (kind === 'all') return ok({ kind, students: [], n: (await H.studentsOf(c.id)).length });
  if (kind === 'group') {
    if (ids.length !== 1) return fail('badTarget');
    const r = await HO.studentsFor(c, { kind: 'group', id: ids[0] });
    if (!r.ok) return fail(r.code === 'emptyGroup' ? 'emptyGroup' : 'badTarget');
    return ok({ kind, students: r.students, n: r.students.length, group: ids[0] });
  }
  if (!ids.length) return fail('noStudents');
  if (ids.length > PICK_MAX) return fail('tooMany');
  const now = new Set((await H.studentsOf(c.id)).map(s => s.id));
  if (!ids.every(id => now.has(id))) return fail('notInClass');
  return ok({ kind, students: ids, n: ids.length });
}

/** A due day from the card: 'YYYY-MM-DD' (a real calendar day) or none. -> { ok, due: iso | null } | { ok: false, code: 'badDate' } */
export function dueOf(v) {
  if (v === undefined || v === null || v === '') return ok({ due: null });
  const s = String(v);
  if (!DAY.test(s)) return fail('badDate');
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s ? ok({ due: s }) : fail('badDate');
}

/** The tap's value (JSON from the card) read: -> { to, due, classId } (classId: the card's class menu, or ''). A tap
 *  with no value (an older page, or the API called as before) takes the card's own who and when: own = { students, due }. */
export function readTap(value, own = {}) {
  let v = null;
  try { v = typeof value === 'string' && value ? JSON.parse(value) : value && typeof value === 'object' ? value : null; } catch { v = null; }
  if (!v || typeof v !== 'object') { const ids = Array.isArray(own.students) ? own.students : []; return { to: { kind: ids.length ? 'students' : 'all', ids }, due: own.due || '', classId: '' }; }
  const to = v.to && typeof v.to === 'object' ? { kind: String(v.to.kind || ''), ids: Array.isArray(v.to.ids) ? v.to.ids.slice(0, PICK_MAX + 1).map(String) : [] } : { kind: 'all', ids: [] };
  return { to, due: typeof v.due === 'string' ? v.due : '', classId: typeof v.classId === 'string' ? v.classId.slice(0, 40) : '' };
}

/** A tap checked against its class: -> { ok, students, kind, n, group?, due } | { ok: false, code } */
export async function checkTap(c, tap) {
  const who = await resolveTo(c, tap.to); if (!who.ok) return who;
  const d = dueOf(tap.due); if (!d.ok) return d;
  return ok({ ...who, due: d.due });
}

/** Open in Hub's class menu (a build card on a page with no class): the teacher's classes whose Hub they run. */
export const hubClasses = async u => (await filterAsync(await GF.assignClasses(u), async c => await H.canUseClass(u, c))).slice(0, 20);
