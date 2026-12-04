// Homeroom (docs/homeroom.md; docs/decisions.md "Homeroom, step 1a"): the board a teacher runs a class from. This step is
// the foundation: the gate, the class's Homeroom tab, the board (built on the Manipulatives live room: its view, its
// teacher's area with notes, text and pen, its cleaning and saving), a desk per student placed where they really sit,
// and the teacher's groups. Handouts and plans come later; quick sign-in is services/homeroom-signin.js (step 1c).
//
// Who gets it (gate): HOMEROOM on (off by default: off means nobody, the platform admin included, as MANIPULATIVES=0),
// then the platform admin, or school staff whose username is in HOMEROOM_USERS ('*': every teacher), Teacher plan or not
// (docs/decisions.md "The Hub is free for every teacher").
// Never a guest, a banned account, a grown-up's account or a student. A class's Homeroom: one of its own teachers (or the
// platform admin), the class not archived. Everyone else gets the normal 404 and sees today's class page unchanged.
//
// What is stored (homeroom_rooms, one row per class): the seating (the preset last picked and each desk's place), the
// groups and who is in which, and the teacher's area. Desks are only ever drawn for the current roster; a student who
// leaves the class loses their desk and group (onClassLeave).
//
// Step 1b (docs/decisions.md "Homeroom, step 1b"): the student desk (canUseDesk: the class's own students, the class
// having Homeroom through one of its teachers), their doodle and working-out pad (homeroom_doodles), live class
// (liveOf / setLive: only the class's teachers change it, students only read it) and what desks and the projector read
// (boardState: the live state and the teacher's area, never a name).
//
// Step 2c (docs/decisions.md "Homeroom, step 2c"): team desks (homeroom_rooms.teams): students who share one desk. The
// teacher makes one in Arrange seats from the desks they pick and splits it again; it sits where it is dragged, shows its
// members' names, and a handout dropped on it goes to every member (services/homeroom-handouts.js studentsFor). Members
// keep their own seats (hidden while they are in a team, so a split puts them back) and share one doodle pad
// (homeroom_doodles, user_id 'team:<id>'): any member draws on it.
import { now, audit, q, tx } from '../db.js';
import { config } from '../config.js';
import { isGrownup, getUser } from '../auth.js';
import * as S from './schools.js';
import { cleanState, textProblem, LIMITS } from './manipulatives.js';
import { cleanShapes, SHAPES_MAX, PALETTE, noteStyle, textStyle, strokeStyle, fracX, fracY } from '../../public/js/board-shapes.js';
import { cleanInk } from '../../public/js/homeroom-ink.js';
import { PRESETS, AREA, NOTE_BOX, DEFAULT_GROUPS, GROUP_COLORS, GROUPS_MAX, GROUP_NAME_MAX, TEAM_MAX, TEAMS_MAX, clampSeat, seatAll, cleanFrame, frameOf, seatsTop } from '../../public/js/homeroom-seats.js';

import { filterAsync, someAsync } from '../db/each.js';

export { PRESETS, AREA };
const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });
const json = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').slice(0, n);
const nameOf = r => r.roster_name || r.display_name;

// ---------------------------------------------------------------- who
export const on = () => !!config.homeroom;
/** On the Homeroom list (HOMEROOM_USERS; '*' is everyone)? */
export const onList = u => !!u && (config.homeroomUsers.includes('*') || config.homeroomUsers.includes(String(u.username || '').toLowerCase()));
/** May this account use Homeroom at all? */
export async function canUse(u) {
  if (!on() || !u || u.is_guest || u.banned || isGrownup(u)) return false;
  if (S.isPlatformAdmin(u)) return true;
  // The Hub is free for every teacher (docs/decisions.md "The Hub is free for every teacher"): school staff on the
  // HOMEROOM_USERS list, Teacher plan or not (the plan's testers' bypass is no longer needed). Never students.
  return (await S.isSchoolStaff(u)) && onList(u);
}
/** May this account open this class's Homeroom? Its own teachers (and the platform admin); never an archived class. */
export async function canUseClass(u, c) {
  if (!c || c.archived_at || !(await canUse(u))) return false;
  return S.isPlatformAdmin(u) || ((await S.teaches(u, c.id)) && !!(await S.membership(c.school_id, u.id)));
}

// ---------------------------------------------------------------- helpers: aides and subs (step 3c)
// Other adults who help in a class's Homeroom without running it (docs/decisions.md "Homeroom: supports, aides and sub
// links"): an aide (services/homeroom-aides.js) or a sub through a one-day link (services/homeroom-sub.js). Each module
// registers fn(u, c) -> 'aide' | 'sub' | null, so this module imports neither. canUseClass stays the class's own
// teachers only: everything that changes the class (seating, groups, handouts, grading, plans, the AI) keeps asking it,
// and a helper is let in only where a service asks helperRole for the few things a helper may do.
const helperHooks = [];
export const onHelper = fn => { if (!helperHooks.includes(fn)) helperHooks.push(fn); };
/** 'aide' | 'sub' | null: how this person (or a sub link's actor) helps in this class. Never for its own teachers. */
export async function helperRole(u, c) {
  if (!on() || !u || !c || c.archived_at) return null;
  for (const fn of helperHooks) { const r = await fn(u, c); if (r) return r; }
  return null;
}
/** May this person do what a teacher or a helper of the given roles may (a teacher always may)? */
export const canHelp = async (u, c, roles = ['aide', 'sub']) => (await canUseClass(u, c)) || roles.includes(await helperRole(u, c));

// ---------------------------------------------------------------- the room
const rowOf = async classId => (await q.get('SELECT * FROM homeroom_rooms WHERE class_id=?', classId)) || null;
/** The class's students in roster order: [{ id, name }]. */
export const studentsOf = async classId => (await S.roster(classId)).filter(p => p.role === 'student').map(p => ({ id: p.id, name: nameOf(p) }));
/** The room as the page draws it: every current student seated, the groups (defaults for a new class), who is in which
 *  (only current students, only groups that exist) and the teacher's area. */
export async function roomOf(classId) {
  const r = await rowOf(classId), students = await studentsOf(classId), ids = students.map(s => s.id);
  const preset = r && PRESETS.includes(r.preset) ? r.preset : 'rows';
  const groups = r ? json(r.groups, []) : DEFAULT_GROUPS.map(g => ({ ...g }));
  const gids = new Set(groups.map(g => g.id)), stored = r ? json(r.members, {}) : {};
  const members = {}; for (const id of ids) if (gids.has(stored[id])) members[id] = stored[id];
  const area = r ? json(r.area, {}) : {};
  // (a student who joins sits under the teacher's area, however tall the teacher made it)
  const seats = seatAll(ids, r ? json(r.seats, {}) : {}, preset, seatsTop(frameOf(area)));
  return { students, preset, seats, groups, members, teams: teamsOf(r, ids, seats), area, updatedAt: r ? r.updated_at : 0 };
}
/** The class's team desks as drawn: only current students, a student in one team at most, 2 or more members each. */
function teamsOf(r, ids, seats = {}) {
  const now = new Set(ids), used = new Set(), out = [];
  for (const t of r ? json(r.teams, []) : []) {
    if (!t || typeof t !== 'object' || !Array.isArray(t.members)) continue;
    const m = t.members.filter(id => now.has(id) && !used.has(id));
    if (m.length < 2) continue;
    m.forEach(id => used.add(id));
    const at = clampSeat(t) || seats[m[0]] || { x: 0, y: 0 };
    out.push({ id: String(t.id), members: m, x: at.x, y: at.y });
  }
  return out;
}
/** The team a student of the class is in now, or null. */
export const teamOf = async (classId, userId) => (await roomOf(classId)).teams.find(t => t.members.includes(userId)) || null;
/** The key of a team's shared pad in homeroom_doodles. */
export const teamPadKey = teamId => `team:${teamId}`;
async function save(u, classId, fields) {
  const t = now();
  // One statement for a room nobody made yet (race audit): two first saves at once never both insert.
  await q.run('INSERT INTO homeroom_rooms(class_id, groups, created_at, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id) DO NOTHING', classId, JSON.stringify(DEFAULT_GROUPS), t, t);
  const cols = Object.keys(fields);
  await q.run(`UPDATE homeroom_rooms SET ${cols.map(c => `${c}=?`).join(', ')}, updated_by=?, updated_at=? WHERE class_id=?`, ...cols.map(c => fields[c]), u.id, t, classId);
}

/** Arrange seats: the preset picked and every desk's place. Places for anyone not in the class are dropped; a student
 *  left out keeps their place. -> { ok, seats, preset } */
export async function saveSeats(u, c, { preset, seats } = {}) {
  if (!(await canUseClass(u, c))) return fail('notFound');
  if (preset !== undefined && !PRESETS.includes(preset)) return fail('badPreset');
  if (!seats || typeof seats !== 'object' || Array.isArray(seats)) return fail('badSeats');
  const ids = new Set((await studentsOf(c.id)).map(s => s.id)), moved = {};
  for (const [id, p] of Object.entries(seats).slice(0, 500)) {
    if (!ids.has(id)) continue;
    const at = clampSeat(p); if (!at) return fail('badSeats');
    moved[id] = at;
  }
  // The seats are merged into the room as it is now, read locked (race audit): two teachers moving desks at once keep both.
  let next, pre;
  await tx(async () => {
    await q.run('INSERT INTO homeroom_rooms(class_id, groups, created_at, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id) DO NOTHING', c.id, JSON.stringify(DEFAULT_GROUPS), now(), now());
    await q.getForUpdate('SELECT class_id FROM homeroom_rooms WHERE class_id=?', c.id);
    const cur = await roomOf(c.id);
    next = { ...cur.seats, ...moved }; pre = preset || cur.preset;
    await save(u, c.id, { seats: JSON.stringify(next), preset: pre });
  });
  await audit(u.id, 'homeroom.seats', c.id, { preset: pre });
  return ok({ seats: next, preset: pre });
}

/** The teacher's groups ([{ id, key?, name, color }], 1 to GROUPS_MAX; a default group keeps its key while its name is
 *  empty) and who is in which ({ studentId: groupId }, current students only; no group is fine). -> { ok, groups, members } */
export async function saveGroups(u, c, { groups, members } = {}) {
  if (!(await canUseClass(u, c))) return fail('notFound');
  if (!Array.isArray(groups) || !groups.length || groups.length > GROUPS_MAX) return fail('badGroups');
  const out = [], seen = new Set();
  for (const g of groups) {
    if (!g || typeof g !== 'object') return fail('badGroups');
    const id = clip(g.id, 20).replace(/[^\w-]/g, '');
    if (!id || seen.has(id)) return fail('badGroups');
    const name = clip(g.name, GROUP_NAME_MAX).replace(/\s+/g, ' ').trim();
    const key = DEFAULT_GROUPS.some(d => d.key === g.key) && !name ? g.key : null;
    if (!name && !key) return fail('groupName');
    if (name && textProblem(name)) return fail('words');
    if (!GROUP_COLORS.includes(g.color)) return fail('badGroups');
    seen.add(id); out.push({ id, ...(key ? { key } : {}), name, color: g.color });
  }
  const ids = new Set((await studentsOf(c.id)).map(s => s.id)), m = {};
  if (members && typeof members === 'object' && !Array.isArray(members)) for (const [sid, gid] of Object.entries(members)) if (ids.has(sid) && seen.has(gid)) m[sid] = gid;
  await save(u, c.id, { groups: JSON.stringify(out), members: JSON.stringify(m) });
  await audit(u.id, 'homeroom.groups', c.id, { groups: out.length });
  return ok({ groups: out, members: m });
}

/**
 * Team desks (Arrange seats): { action: 'make', members: [studentId...], x?, y? } puts 2 to TEAM_MAX of the class's
 * students who are in no team yet at one desk (where the first one sat unless x, y are given); { action: 'split', id }
 * ends a team (its shared pad goes; every member is back at their own desk); { action: 'move', id, x, y } moves it.
 * The class's teachers only. -> { ok, teams, team? }
 */
export async function saveTeams(u, c, { action, id = '', members = [], x, y } = {}) {
  if (!(await canUseClass(u, c))) return fail('notFound');
  const room = await roomOf(c.id), teams = room.teams.map(t => ({ ...t }));
  if (action === 'make') {
    const ids = new Set(room.students.map(s => s.id));
    const list = [...new Set(Array.isArray(members) ? members.map(String) : [])];
    if (list.length < 2) return fail('teamTooSmall');
    if (list.length > TEAM_MAX) return fail('teamTooBig');
    if (list.some(sid => !ids.has(sid))) return fail('notInClass');
    if (list.some(sid => teams.some(t => t.members.includes(sid)))) return fail('alreadyInTeam');
    if (teams.length >= TEAMS_MAX) return fail('tooManyTeams');
    const at = (x !== undefined && y !== undefined ? clampSeat({ x, y }) : null) || room.seats[list[0]];
    const team = { id: `t${Math.random().toString(36).slice(2, 10)}`, members: list, x: at.x, y: at.y };
    teams.push(team);
    await save(u, c.id, { teams: JSON.stringify(teams) });
    await audit(u.id, 'homeroom.team', c.id, { action, members: list.length });
    return ok({ teams, team });
  }
  const t = teams.find(z => z.id === String(id || ''));
  if (!t) return fail('noTeam');
  if (action === 'move') {
    const at = clampSeat({ x, y }); if (!at) return fail('badSeats');
    Object.assign(t, at);
    await save(u, c.id, { teams: JSON.stringify(teams) });
    return ok({ teams, team: t });
  }
  if (action === 'split') {
    const rest = teams.filter(z => z !== t);
    await save(u, c.id, { teams: JSON.stringify(rest) });
    await q.run('DELETE FROM homeroom_doodles WHERE class_id=? AND user_id=?', c.id, teamPadKey(t.id));
    await audit(u.id, 'homeroom.team', c.id, { action, members: t.members.length });
    return ok({ teams: rest });
  }
  return fail('badAction');
}

/** Shapes in the teacher's area (public/js/board-shapes.js: every kind the Shapes picker offers, in fractions of the
 *  area, with their style from strict lists: palette colors, weights, dashes, arrowheads, rotation, layer order). */
export { SHAPES_MAX };
const frac = v => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000 : 0; };
const firstById = list => { const m = new Map(); for (const n of Array.isArray(list) ? list : []) if (n && typeof n === 'object' && !m.has(String(n.id))) m.set(String(n.id), n); return m; };
/** The teacher's area: sticky notes, text, pen marks (cleaned as the live room's teacher's area is: services/manipulatives.js
 *  cleanState, the site's word rules included) and shapes, then Homeroom's own fields on them (board-shapes.js: a note's
 *  size and color, a text box's color, weight, alignment and rotation, a pen line's id, weight, dash and layer, a lock),
 *  and the board's own pen lines outside the area (`ink`, public/js/homeroom-ink.js cleanInk).
 *  -> { ok, area } */
export async function saveArea(u, c, state) {
  if (!(await canUseClass(u, c))) return fail('notFound');
  if (!state || typeof state !== 'object' || Array.isArray(state)) return fail('badState');
  const ann = state.__ann && typeof state.__ann === 'object' ? state.__ann : {};
  // the pen lines cleanState will keep, in its order (it keeps those with a list of points, up to its limit)
  const strokesIn = (Array.isArray(ann.strokes) ? ann.strokes : []).filter(s => s && Array.isArray(s.pts)).slice(0, LIMITS.strokes);
  const r = cleanState({ v: 2, objects: [], __ann: { notes: ann.notes, texts: ann.texts, strokes: strokesIn } }, { w: AREA.w, h: AREA.h, teacher: true });
  if (!r.ok) return r;
  // Pen lines drawn elsewhere on the board (public/js/homeroom-ink.js), in board pixels; an older board has none.
  const ink = cleanInk(state.ink);
  // The area's size (the teacher resizes it on the board; public/js/homeroom-seats.js frameOf), only when not the default.
  const frame = cleanFrame(state.frame);
  const area = { ...JSON.parse(r.state), shapes: cleanShapes(state.shapes), ...(ink.length ? { ink } : {}), ...(frame ? { frame } : {}) };
  const out = area.__ann || {};
  // Notes, text and pen lines may sit anywhere on the board (docs/decisions.md "Homeroom: touch drag, eraser, resizable
  // area, the whole board"): cleanState keeps the live room's places (inside its area), so the places the teacher gave
  // them come back here, kept inside the board (board-shapes.js fracX / fracY).
  // (a place inside the default area stays exactly as cleanState kept it)
  const ext = (v, cur, f) => { const n = v === null || v === '' || typeof v === 'boolean' ? NaN : Number(v); return Number.isFinite(n) && (n < 0 || n > 1) ? f(n) : cur; };
  const place = (o, n) => { if (o) { n.x = ext(o.x, n.x, fracX); n.y = ext(o.y, n.y, fracY); } };
  // A sticky note's size (resized in both directions on the board), within NOTE_BOX; the live room's notes have none.
  const notes = firstById(ann.notes), texts = firstById(ann.texts);
  for (const n of out.notes || []) {
    const o = notes.get(String(n.id)), w = o ? Number(o.w) : NaN, h = o ? Number(o.h) : NaN;
    if (Number.isFinite(w) && Number.isFinite(h)) { n.w = Math.round(Math.min(NOTE_BOX.wMax, Math.max(NOTE_BOX.wMin, w))); n.h = Math.round(Math.min(NOTE_BOX.hMax, Math.max(NOTE_BOX.hMin, h))); }
    if (o) Object.assign(n, noteStyle(o));
    place(o, n);
  }
  for (const x of out.texts || []) { const o = texts.get(String(x.id)); if (o) { Object.assign(x, textStyle(o)); place(o, x); } }
  (out.strokes || []).forEach((s, i) => {
    const o = strokesIn[i] || {};
    if (Array.isArray(o.pts) && o.pts.length >= s.pts.length) s.pts = s.pts.map((p, k) => ({ x: ext(o.pts[k] && o.pts[k].x, p.x, fracX), y: ext(o.pts[k] && o.pts[k].y, p.y, fracY) }));
    if (!PALETTE.includes(s.c)) s.c = '#141414';
    Object.assign(s, o.id ? { id: clip(o.id, 40) } : {}, strokeStyle(o));
  });
  await save(u, c.id, { area: JSON.stringify(area) });
  return ok({ area });
}

/** The classes this teacher can switch to from Homeroom (their own, not archived), by name. */
export const switchable = async u => (await S.classesOf(u.id, 'teacher')).filter(c => !c.archived_at).map(c => ({ id: c.id, name: c.name }));

// ---------------------------------------------------------------- the student desk and live class (step 1b)
// A class has Homeroom for its students when the flag is on, the class isn't archived, and at least one of its own
// teachers may use Homeroom (canUse: school staff on the list, or the platform admin). Students never see why not:
// anyone else gets the site's 404. A desk is only for the class's own active students.
const teacherIds = async classId => (await q.all("SELECT user_id FROM class_members WHERE class_id=? AND role='teacher' AND status='active'", classId)).map(r => r.user_id);
/** Does this class have Homeroom (for its students)? */
export async function classHasHomeroom(c) {
  if (!on() || !c || c.archived_at) return false;
  return await someAsync(await teacherIds(c.id), async id => await canUse(await getUser(id)));
}
const isStudentOf = async (u, c) => !!u && !u.is_guest && !u.banned && !!c && ((await S.classMember(c.id, u.id)) || {}).role === 'student';
/** May this account open their desk in this class? Its own students, the class having Homeroom. */
export const canUseDesk = async (u, c) => (await isStudentOf(u, c)) && (await classHasHomeroom(c));

/** A class left live ends by itself after this long (a teacher who forgot End class). */
export const LIVE_MAX_MS = 6 * 3600e3;
const LIVE_ACTIONS = ['start', 'bring', 'back', 'pause', 'resume', 'end'];
/** What a sub may do to live class (an aide changes none of it: docs/decisions.md "Homeroom: supports, aides and sub
 *  links"). */
export const SUB_LIVE = ['start', 'bring', 'back', 'pause', 'resume', 'end'];
// Told after a teacher starts or ends live class (services/homeroom-signin.js: starting opens the class sign-in, End
// class closes it and signs out the class's shared devices): fn({ by, c, action }).
const liveHooks = [];
export const onLive = fn => { if (!liveHooks.includes(fn)) liveHooks.push(fn); };
/** The class's live state: null (not live) or { since, bring, paused }. */
export async function liveOf(classId) {
  const r = await rowOf(classId);
  if (!r || !r.live_at || now() - r.live_at > LIVE_MAX_MS) return null;
  return { since: r.live_at, bring: !!r.live_bring, paused: !!r.live_paused };
}
/** Live class, by the class's teachers only: start (Everyone to Homeroom), bring / back (Bring everyone to me, and
 *  back to desks), pause / resume (Pause screens), end (End class). -> { ok, live } */
export async function setLive(u, c, action) {
  if (!(await canUseClass(u, c))) {
    if ((await helperRole(u, c)) !== 'sub') return fail((await helperRole(u, c)) ? 'forbidden' : 'notFound');
    if (!SUB_LIVE.includes(action)) return fail('forbidden');
  }
  if (!LIVE_ACTIONS.includes(action)) return fail('badAction');
  const cur = await liveOf(c.id);
  if (action === 'start') {
    if (!cur) await save(u, c.id, { live_at: now(), live_bring: 0, live_paused: 0 });
  } else if (action === 'end') {
    if (await rowOf(c.id)) await save(u, c.id, { live_at: null, live_bring: 0, live_paused: 0 });
  } else {
    if (!cur) return fail('notLive');
    const f = { bring: { live_bring: 1 }, back: { live_bring: 0 }, pause: { live_paused: 1 }, resume: { live_paused: 0 } }[action];
    await save(u, c.id, f);
  }
  await audit(u.id, 'homeroom.live', c.id, { action });
  // (pause too: watching desks forgets its pictures, services/homeroom-watch.js)
  if (action === 'start' || action === 'end' || action === 'pause') for (const fn of liveHooks) await fn({ by: u, c, action, wasLive: !!cur });
  return ok({ live: await liveOf(c.id) });
}
/** What a desk or the projector reads every few seconds: the live state and, when it changed since version v (the
 *  room's updated_at the page last saw), the teacher's area. Never a name, a seat or anyone's work. */
export async function boardState(classId, v = null) {
  const r = await rowOf(classId), ver = r ? r.updated_at : 0;
  return { live: await liveOf(classId), v: ver, ...(String(v) === String(ver) ? {} : { area: r ? json(r.area, {}) : {} }) };
}
/** The live classes this student is in that have Homeroom: [{ id, name, since }] (the "Your class is in Homeroom" prompt). */
export async function liveDesksFor(u) {
  if (!on() || !u || u.is_guest) return [];
  const rows = await q.all(`SELECT c.* FROM class_members m JOIN classrooms c ON c.id=m.class_id JOIN homeroom_rooms h ON h.class_id=c.id
    WHERE m.user_id=? AND m.role='student' AND m.status='active' AND h.live_at IS NOT NULL AND h.live_at>?`, u.id, now() - LIVE_MAX_MS);
  return await Promise.all(
    (await filterAsync(rows, async c => await canUseDesk(u, c))).map(async c => ({
      id: c.id,
      name: c.name,
      since: ((await liveOf(c.id)) || {}).since || 0
    }))
  );
}
/** Might this student ever get the prompt (one cheap query: a class of theirs has a Homeroom room)? Pages load the
 *  prompt's script only then. */
export const mayGetPrompt = async u => on() && !!u && !u.is_guest && !!(await q.get(`SELECT 1 FROM class_members m JOIN homeroom_rooms h ON h.class_id=m.class_id
  WHERE m.user_id=? AND m.role='student' AND m.status='active' LIMIT 1`, u.id));

/** See the room, for a student: every desk where the teacher seated it, with the name classmates see on the class page
 *  (display names; the roster's real names stay the teacher's) and no work. Group colors only on their own desk. */
export async function roomForStudent(c, u) {
  const room = await roomOf(c.id), names = new Map((await S.roster(c.id)).filter(p => p.role === 'student').map(p => [p.id, p.display_name]));
  const g = room.groups.find(x => x.id === room.members[u.id]);
  // A team desk (step 2c) is drawn once, with its members' names, where the teacher put it.
  const inTeam = new Map(room.teams.flatMap(t => t.members.map(m => [m, t])));
  const mine = inTeam.get(u.id) || null;
  const desks = room.students.filter(s => !inTeam.has(s.id)).map(s => ({ id: s.id, name: names.get(s.id) || '', ...room.seats[s.id], ...(s.id === u.id ? { me: true } : {}) }));
  const teams = room.teams.map(t => ({ id: t.id, names: t.members.map(m => names.get(m) || ''), x: t.x, y: t.y, ...(t === mine ? { me: true } : {}) }));
  return { desks, teams, color: g ? g.color : null, team: mine ? { id: mine.id, names: mine.members.filter(m => m !== u.id).map(m => names.get(m) || '') } : null };
}

/** The doodle and working-out pad: pen strokes in fractions of a DOODLE.w x DOODLE.h page, a pen color each. */
export const DOODLE = { w: 900, h: 600, strokes: 150, points: 400, total: 15000, bytes: 400000 };
export const DOODLE_COLORS = ['#141414', '#1E88E5', '#1F9D63', '#FF6B4A', '#8C6BD1'];
const padRow = async (classId, key) => (await q.get('SELECT strokes, updated_at FROM homeroom_doodles WHERE class_id=? AND user_id=?', classId, key)) || null;
/** Whose pad a student draws on: their team's (step 2c: shared by every member) or their own. */
export const padKeyFor = async (classId, userId) => { const t = await teamOf(classId, userId); return t ? teamPadKey(t.id) : userId; };
export const doodleOf = async (classId, userId) => json(((await padRow(classId, await padKeyFor(classId, userId))) || {}).strokes, []);
/** The pad's version (when it was last saved; 0: never): a team's desks ask for it to see each other's drawing. */
export const padVersion = async (classId, userId) => ((await padRow(classId, await padKeyFor(classId, userId))) || {}).updated_at || 0;
/** Pen strokes as the pad keeps them (also a notebook page's drawing): at most lim.strokes strokes and lim.total points,
 *  each point inside the page, a known pen color; a stroke of one point is dropped. -> { ok, strokes } | padFull | badState */
export function cleanStrokes(strokes, lim = DOODLE) {
  if (!Array.isArray(strokes)) return fail('badState');
  if (strokes.length > lim.strokes) return fail('padFull');
  const out = []; let total = 0;
  for (const s of strokes) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.pts)) return fail('badState');
    const pts = s.pts.slice(0, lim.points).map(p => ({ x: frac(p && p.x), y: frac(p && p.y) }));
    if (pts.length < 2) continue;
    total += pts.length; if (total > lim.total) return fail('padFull');
    out.push({ c: DOODLE_COLORS.includes(s.c) ? s.c : DOODLE_COLORS[0], pts });
  }
  if (JSON.stringify(out).length > lim.bytes) return fail('padFull');
  return ok({ strokes: out });
}
/** Save a student's pad (theirs, or their team's: any member writes it; in a class with Homeroom): at most DOODLE.strokes
 *  strokes and DOODLE.total points, each point inside the page, a known pen color; a stroke of one point is dropped.
 *  base: the pad version the page last saw; on a team pad another member may have saved since, and then nothing is
 *  saved and the current pad comes back (padChanged) so the page adds its new strokes to it and saves again.
 *  -> { ok, strokes, pv } */
export async function saveDoodle(u, c, strokes, { base = null } = {}) {
  if (!(await canUseDesk(u, c))) return fail('notFound');
  const key = await padKeyFor(c.id, u.id), team = key !== u.id;
  const cl = cleanStrokes(strokes); if (!cl.ok) return cl;
  const out = cl.strokes, text = JSON.stringify(out);
  // The version is checked and the strokes written in one transaction under the pad's lock (race audit): two teammates
  // saving on the same version at once can't both win; the second is told the pad changed.
  return await tx(async () => {
    await q.lock(`doodle:${c.id}:${key}`);
    const cur = await padRow(c.id, key);
    if (team && base !== null && cur && String(base) !== String(cur.updated_at)) return { ok: false, code: 'padChanged', strokes: json(cur.strokes, []), pv: cur.updated_at };
    // A version that always moves on (two saves in one millisecond still differ).
    const t = Math.max(now(), cur ? cur.updated_at + 1 : 0);
    await q.run(`INSERT INTO homeroom_doodles(class_id, user_id, strokes, updated_at) VALUES (?,?,?,?)
      ON CONFLICT(class_id, user_id) DO UPDATE SET strokes=excluded.strokes, updated_at=excluded.updated_at`, c.id, key, text, t);
    return ok({ strokes: out, pv: t });
  });
}

// A student leaves a class (or the class goes): their desk, group and pad go with them.
S.onClassLeave(async ({ classId, userId = null } = {}) => {
  if (!classId) return;
  if (!userId) { await q.run('DELETE FROM homeroom_doodles WHERE class_id=?', classId); await q.run('DELETE FROM homeroom_feedback WHERE class_id=?', classId); return; }
  await q.run('DELETE FROM homeroom_doodles WHERE class_id=? AND user_id=?', classId, userId);
  await q.run('DELETE FROM homeroom_feedback WHERE class_id=? AND user_id=?', classId, userId);
  const r = await rowOf(classId); if (!r) return;
  const seats = json(r.seats, {}), members = json(r.members, {}), teams = json(r.teams, []);
  // Their team loses them; a team left with one member is split (its shared pad goes).
  const inTeam = teams.some(t => t && Array.isArray(t.members) && t.members.includes(userId));
  if (!(userId in seats) && !(userId in members) && !inTeam) return;
  delete seats[userId]; delete members[userId];
  const left = [];
  for (const t of teams) {
    if (!t || !Array.isArray(t.members)) continue;
    const m = t.members.filter(id => id !== userId);
    if (m.length >= 2) left.push({ ...t, members: m }); else await q.run('DELETE FROM homeroom_doodles WHERE class_id=? AND user_id=?', classId, teamPadKey(t.id));
  }
  await q.run('UPDATE homeroom_rooms SET seats=?, members=?, teams=? WHERE class_id=?', JSON.stringify(seats), JSON.stringify(members), JSON.stringify(left), classId);
});

// A school account merged into the student's own account: their pad moves with the class membership.
S.onAccountMerge(async ({ from, into } = {}) => {
  if (!from || !into) return;
  await q.run('UPDATE OR IGNORE homeroom_doodles SET user_id=? WHERE user_id=?', into, from);
  await q.run('DELETE FROM homeroom_doodles WHERE user_id=?', from);
  await q.run('UPDATE OR IGNORE homeroom_feedback SET user_id=? WHERE user_id=?', into, from);
  await q.run('DELETE FROM homeroom_feedback WHERE user_id=?', from);
  // their place on team desks
  for (const r of await q.all("SELECT class_id, teams FROM homeroom_rooms WHERE teams LIKE ?", `%${from}%`)) {
    const teams = json(r.teams, []).map(t => (t && Array.isArray(t.members) ? { ...t, members: [...new Set(t.members.map(m => (m === from ? into : m)))] } : t));
    await q.run('UPDATE homeroom_rooms SET teams=? WHERE class_id=?', JSON.stringify(teams), r.class_id);
  }
});
