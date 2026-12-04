// Homeroom: watching desks (docs/decisions.md "Homeroom: watching desks and the full catalog"). The owner: "I want to make
// sure that teachers can see what students are doing in oomba at their desks. This should look exactly like
// manipulatives." The Manipulatives live room shows each student's board in its square because the board's state is
// shared, never pixels; Homeroom does the same wherever it can and sends a small picture only where it can't:
//   - at their desk, on the doodle pad and reading: the board draws it from what it already has (their cards, their pad's
//     strokes, the book and the page: state, as Manipulatives does);
//   - a Manipulatives tool: the student's square in that tool's live room, drawn by the tool's own code from its saved
//     board (services/homeroom-tools.js boardsOf), with their cursor;
//   - a game in the in-desk player: the game runs in a sandboxed frame on another origin, so nothing outside it can read
//     it. The frame's own SDK (public/sdk/brb-sdk.js, "Homeroom: a small picture") draws a small picture of the game
//     when the play page asks, and the play page (public/js/homeroom-pulse.js) sends it here: this file.
// Pictures are asked for only while the teacher's board is on screen and polling (it says which desks are in view, and
// which one is open large in "look"), so a desk nobody is looking at sends nothing. Limits (WATCH):
//   - a desk in view: one picture every TILE.every (5 s), at most TILE.w pixels wide and TILE.bytes;
//   - the desk open large (look): one every LOOK.every (1.5 s), at most LOOK.w wide and LOOK.bytes;
//   - a student showing their screen on the class screen (CLASS_SHARE; services/homeroom-share.js, only after their own
//     yes): one every SHARE.every (1.2 s), at LOOK's size, for the projector and the class's teachers;
//   - a picture sooner than 80% of that, bigger, of another kind than a picture (data:image/webp|jpeg|png), or while
//     nobody watches is refused; only while class is live; only for a student who may be watched (seeOf, below: never
//     one marked absent or at home), never while Pause screens is on.
// Memory only: the newest picture per student, gone after STALE_MS (30 s), at End class, a new live class, or when the
// student leaves the class. Never written to the database, a log line or a file; never recorded. Only the class's
// teachers and aides get them (the board's pulse poll behind the Homeroom gate); never a student, a classmate, the
// projector, parents or a sub's link. No camera, no photos: it is a drawing of the game's own page.
//
// Who may be watched (seeOf; docs/decisions.md "Hub privacy: aides, notebooks, watching"). Watching is everything the
// board shows of what a student has on screen: the game's picture, their Manipulatives board and its cursor, the page
// they are reading, their doodle pad, and their cursor on the board. While class is live it is allowed only for:
//   - 'room': a student in the room. Either every desk session of theirs seen in the last SEEN_MS was opened through the
//     class's own quick sign-in (the class code or QR on the board, then their password, picture password or Google:
//     sessions.class_device = the class, opened today in the school's time zone and not ended; End class ends them),
//     or, with no desk seen lately (closed, or not opened yet), such a session of theirs is still on (classSignIns), or
//     the class's teacher marked them Here in the room today (services/homeroom-attendance.js 'present');
//   - 'allowed': any other student who said Allow on their desk to the teacher's request, for this live class only
//     (until End class, a new live class, or Stop sharing on their desk; kept in memory only).
// Anyone else is never watched: not asked yet ('none'), asked and not answered ('asked'), Not now ('declined'). A student
// marked Absent or At home, or with no live class, is never watched and cannot be asked ('never'). Whenever the board
// shows a desk that may be watched (deskView), its own poll says so and the desk shows "Your teacher can see your
// screen".
import { now, qa } from '../db.js';
import * as H from './homeroom.js';
import * as AT from './homeroom-attendance.js';
import * as S from './schools.js';

const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });
export const TILE = Object.freeze({ w: 240, bytes: 24000, every: 5000 });
export const LOOK = Object.freeze({ w: 640, bytes: 110000, every: 1500 });
/** A student showing their screen on the class screen (services/homeroom-share.js, CLASS_SHARE): look's size, a little
 *  more often (the class reads it live); about 3,000 an hour at most, the snap route's limit. */
export const SHARE = Object.freeze({ w: 640, bytes: 110000, every: 1200 });
/** A board that stopped asking (hidden, closed, another view) is watching nobody after this long. */
export const WATCH_MS = 7000;
/** A picture older than this is not shown. */
export const STALE_MS = 30e3;
/** Desks a board may watch at once (the ones in its view). */
export const TILES_MAX = 40;
const IMG_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;

/** classId -> { tiles: Map(sid -> at), look: Map(sid -> at), snaps: Map(sid -> { img, at, v, cur, on, w, h }), v } */
const rooms = new Map();
const roomOf = classId => { let r = rooms.get(classId); if (!r) { r = { tiles: new Map(), look: new Map(), snaps: new Map(), v: 0 }; rooms.set(classId, r); } return r; };
/** For tests. */
export const _reset = () => { rooms.clear(); consents.clear(); desks.clear(); };
export const _rooms = rooms;

// ---------------------------------------------------------------- who may be watched
/** A desk session not seen for this long no longer counts for where the student is. */
export const SEEN_MS = 30e3;
/** classId -> Map(sid -> Map(sessionId -> { room, at })): the sessions each student's desk polled from lately. */
const desks = new Map();
/** classId -> { since (the live class), m: Map(sid -> { state: asked | allowed | declined, at }) }: memory only. */
const consents = new Map();
/** Was this session opened by the class's own quick sign-in today, and is it still on? */
async function roomSession(c, sessionId, at) {
  const r = sessionId ? await qa.get('SELECT class_device, created_at, expires_at FROM sessions WHERE id=?', sessionId) : null;
  if (!r || r.class_device !== c.id || r.expires_at <= at) return false;
  const zone = await AT.zoneFor(c);
  return AT.localDay(zone, r.created_at) === AT.localDay(zone, at);
}
/** The student's desk polled from this session (the desk's state poll, its page, a game's picture). -> in the room by
 *  the class sign-in? */
export async function noteDesk(c, sid, sessionId, at = now()) {
  if (!c || !sid || !sessionId) return false;
  let m = desks.get(c.id); if (!m) { m = new Map(); desks.set(c.id, m); }
  let s = m.get(sid); if (!s) { s = new Map(); m.set(sid, s); }
  const room = await roomSession(c, sessionId, at);
  s.set(sessionId, { room, at });
  for (const [k, v] of s) if (at - v.at > SEEN_MS) s.delete(k);
  return room;
}
/** The students of this class with a class-sign-in session opened today and still on (the class code or QR at /hr, with
 *  a password, a picture password or Google: services/homeroom-signin.js markDevice), whether or not their desk is open.
 *  One query for the whole class. -> Set of student ids */
export async function classSignIns(c, at = now()) {
  const zone = await AT.zoneFor(c), day = AT.localDay(zone, at), out = new Set();
  for (const r of await qa.all('SELECT user_id, created_at FROM sessions WHERE class_device=? AND expires_at>?', c.id, at)) if (AT.localDay(zone, r.created_at) === day) out.add(r.user_id);
  return out;
}
/** In the room by the class sign-in: every desk session of this student seen lately came from it; or, with no desk
 *  open (nothing seen lately: the desk closed, or not opened yet after /hr), they signed in with it today and that
 *  session is still on (the auditor's 08:55 /hr sign-in read "didn't sign in with the class sign-in" at 08:56 because
 *  only open desks counted). A desk seen lately on another session (at home, a normal sign-in) still says no. */
async function signedInHere(c, sid, at, signIns) {
  const s = desks.get(c.id)?.get(sid);
  let any = false;
  if (s) for (const v of s.values()) { if (at - v.at > SEEN_MS) continue; if (!v.room) return false; any = true; }
  return any || (signIns || (await classSignIns(c, at))).has(sid);
}
const consentOf = (c, live) => { let x = consents.get(c.id); if (!x || x.since !== live.since) { x = { since: live.since, m: new Map() }; consents.set(c.id, x); } return x.m; };
/** How this student may be watched now: 'room' | 'allowed' (watched) or 'none' | 'asked' | 'declined' | 'never' (not).
 *  pre: what a caller already read for the whole class ({ live, att: AT.marksToday, present: AT.presentToday,
 *  signIns: classSignIns }). */
export async function seeOf(c, sid, at = now(), pre = null) {
  const live = pre ? pre.live : await H.liveOf(c.id);
  if (!live || (pre ? pre.att[sid] : await AT.statusOf(c.id, sid, at))) return 'never';
  if ((pre ? pre.present[sid] : await AT.presentOf(c.id, sid, at)) || (await signedInHere(c, sid, at, pre && pre.signIns))) return 'room';
  const x = consentOf(c, live).get(sid);
  return x ? x.state : 'none';
}
/** Is this student's screen on the class screen now (services/homeroom-share.js registers the check; with CLASS_SHARE
 *  off nobody is)? Their yes there is its own consent: their picture goes to the class's teachers and the projector
 *  while it lasts, whether or not they may be watched. */
let sharedHook = null;
export const onShared = fn => { sharedHook = fn; };
const shared = async (c, sid, at) => !!(sharedHook && (await sharedHook(c, sid, at)));
/** Was this student's desk (or a game's page of theirs) seen in the last SEEN_MS? */
export function deskSeen(c, sid, at = now()) {
  const s = desks.get(c.id)?.get(sid);
  if (s) for (const v of s.values()) if (at - v.at <= SEEN_MS) return true;
  return false;
}
/** May the board show this student's screen now? */
export const mayWatch = async (c, sid, at = now()) => { const v = await seeOf(c, sid, at); return v === 'room' || v === 'allowed'; };
/** The class's teachers ask a student who is not in the room to share their screen (their desk asks them). Never a
 *  student marked Absent or At home, never outside live class. -> { ok, see } */
export async function askToSee(u, c, studentId, at = now()) {
  if (!(await H.canUseClass(u, c))) return fail((await H.helperRole(u, c)) ? 'forbidden' : 'notFound');
  const sid = String(studentId || '');
  if (!(await H.studentsOf(c.id)).some(s => s.id === sid)) return fail('notInClass');
  const live = await H.liveOf(c.id); if (!live) return fail('notLive');
  const v = await seeOf(c, sid, at);
  if (v === 'never') return fail('watchAway');
  if (v === 'none' || v === 'declined') consentOf(c, live).set(sid, { state: 'asked', at });
  return ok({ see: await seeOf(c, sid, at) });
}
/** The student answers on their own desk: allow (true) or Not now (false); Stop sharing (false) once allowed. Only
 *  their own, only while asked or allowed in this live class. -> { ok, see } */
export async function answerSee(u, c, allow, at = now()) {
  if (!(await H.canUseDesk(u, c))) return fail('notFound');
  const live = await H.liveOf(c.id); if (!live) return fail('notLive');
  const m = consentOf(c, live), x = m.get(u.id);
  if (!x || (x.state !== 'asked' && !(x.state === 'allowed' && !allow))) return fail('noAsk');
  m.set(u.id, { state: allow && x.state === 'asked' ? 'allowed' : 'declined', at });
  if (!(await mayWatch(c, u.id, at))) forget(c.id, u.id);
  return ok({ see: await seeOf(c, u.id, at), screen: await deskView(c, u.id, at) });
}
/** What the student's own desk shows about watching: { ask: true } (the teacher's request: Allow / Not now), { on: true,
 *  room, allowed } (watched now: "Your teacher can see your screen"; allowed: it was their choice, so Stop sharing),
 *  or {}. */
export async function deskView(c, sid, at = now()) {
  const v = await seeOf(c, sid, at);
  if (v === 'asked') return { ask: true };
  // (in view on the board, Pause screens or not: the board may show their pad or board then)
  const r = rooms.get(c.id), shown = !!r && at - Math.max(r.look.get(sid) || 0, r.tiles.get(sid) || 0) < WATCH_MS;
  if ((v === 'room' || v === 'allowed') && shown) return { on: true, ...(v === 'allowed' ? { allowed: true } : { room: true }) };
  return v === 'allowed' ? { allowed: true } : {};
}

/** The teacher's board says which desks it shows now (tiles) and which one is open large (look). */
export async function watch(c, { tiles = [], look = '' } = {}, at = now()) {
  const ids = new Set((await H.studentsOf(c.id)).map(s => s.id)), r = roomOf(c.id);
  for (const sid of [...new Set(tiles)].slice(0, TILES_MAX)) if (ids.has(sid)) r.tiles.set(sid, at);
  if (look && ids.has(look)) r.look.set(look, at);
}
/** What this student's desk is asked for now: 'look' | 'tile' | ''. */
export async function watchOf(c, sid, at = now()) {
  const r = rooms.get(c.id);
  const live = await H.liveOf(c.id);
  if (!live || live.paused) return '';
  // (on the class screen: the projector shows it whether or not a board looks)
  if (await shared(c, sid, at)) return 'share';
  if (!r || !(await mayWatch(c, sid, at))) return '';
  if (at - (r.look.get(sid) || 0) < WATCH_MS) return 'look';
  if (at - (r.tiles.get(sid) || 0) < WATCH_MS) return 'tile';
  return '';
}
const limitsOf = mode => (mode === 'share' ? SHARE : mode === 'look' ? LOOK : TILE);
const frac = v => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000 : 0; };

/**
 * A student's play page sends a picture of their game: { img (a data: picture), w, h (its size), cur ([x, y] fractions,
 * or none), on (the handout) }. Their own desk only (the desk gate), while live and watched, within the limits.
 * -> { ok, watch } | { ok: false, code: notFound | notLive | notWatched | tooBig | badImage | slow }
 */
export async function putSnap(u, c, body = {}, at = now()) {
  if (!(await H.canUseDesk(u, c))) return fail('notFound');
  if (!(await H.liveOf(c.id))) return fail('notLive');
  const mode = await watchOf(c, u.id, at);
  if (!mode) return fail('notWatched');
  const L = limitsOf(mode), img = typeof body.img === 'string' ? body.img : '';
  if (img.length > L.bytes) return fail('tooBig');
  if (!IMG_RE.test(img)) return fail('badImage');
  const w = Math.round(Number(body.w) || 0), h = Math.round(Number(body.h) || 0);
  if (w < 16 || h < 16 || w > L.w || h > L.w * 2) return fail('badImage');
  const r = roomOf(c.id), old = r.snaps.get(u.id);
  if (old && at - old.at < L.every * 0.8) return fail('slow');
  const cur = Array.isArray(body.cur) && body.cur.length === 2 ? [frac(body.cur[0]), frac(body.cur[1])] : null;
  r.snaps.set(u.id, { img, at, v: ++r.v, cur, on: typeof body.on === 'string' ? body.on.slice(0, 40) : '', w, h, mode });
  return ok({ watch: mode, every: L.every, w: L.w });
}
/** What the desk's pulse answer says about watching: { watch, every, w } (the play page's loop reads it). */
export async function askFor(c, sid, at = now()) {
  const mode = await watchOf(c, sid, at);
  return mode ? { watch: mode, every: limitsOf(mode).every, w: limitsOf(mode).w } : { watch: '' };
}
/**
 * The pictures the board does not have yet, for the desks it watches: { sid: { img, v, age, cur, on, w, h } }; have:
 * { sid: v } (what it has). Pictures of a student who may not be watched now (seeOf), or older than STALE_MS, are not
 * sent.
 */
export async function snapsFor(c, have = {}, at = now()) {
  const r = rooms.get(c.id), out = {}, live = await H.liveOf(c.id); if (!r || !live || live.paused) return out;
  for (const [sid, s] of r.snaps) {
    if (at - s.at > STALE_MS) { r.snaps.delete(sid); continue; }
    const watched = at - Math.max(r.tiles.get(sid) || 0, r.look.get(sid) || 0) < WATCH_MS;
    // (a student who may not be watched now: their picture goes at once)
    if (!(await mayWatch(c, sid, at)) && !(await shared(c, sid, at))) { r.snaps.delete(sid); continue; }
    if (!watched || Number(have[sid]) === s.v) continue;
    out[sid] = { img: s.img, v: s.v, age: at - s.at, cur: s.cur, on: s.on, w: s.w, h: s.h };
  }
  return out;
}
/** The newest picture of one student, if fresh (the class screen while they show it: services/homeroom-share.js). */
export function snapOf(classId, sid, at = now()) {
  const s = rooms.get(classId)?.snaps.get(sid);
  return s && at - s.at <= STALE_MS ? s : null;
}
/** Versions of the fresh pictures (no picture itself): { sid: v }. */
export function versionsOf(c, at = now()) {
  const r = rooms.get(c.id), out = {}; if (!r) return out;
  for (const [sid, s] of r.snaps) if (at - s.at <= STALE_MS) out[sid] = s.v;
  return out;
}
/** End class, a new class, the student leaving: forget. */
export function clearClass(classId) { rooms.delete(classId); }
/** End class, a new live class, the class gone: every request and answer goes, and where desks signed in from. */
function clearConsents(classId) { consents.delete(classId); desks.delete(classId); }
/** The student's game closed or another opened (services/homeroom-live.js pulse): its picture goes. */
export function forgetSnap(classId, sid) { const r = rooms.get(classId); if (r) r.snaps.delete(sid); }
export function forget(classId, sid) { const r = rooms.get(classId); if (r) { r.snaps.delete(sid); r.tiles.delete(sid); r.look.delete(sid); } }
H.onLive(({ c, action, wasLive }) => {
  if (action === 'end' || (action === 'start' && !wasLive) || action === 'pause') clearClass(c.id);
  if (action === 'end' || (action === 'start' && !wasLive)) clearConsents(c.id);
});
S.onClassLeave(({ classId, userId = null } = {}) => {
  if (!classId) return;
  if (userId) { forget(classId, userId); consents.get(classId)?.m.delete(userId); desks.get(classId)?.delete(userId); } else { clearClass(classId); clearConsents(classId); }
});
