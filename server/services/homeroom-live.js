// Homeroom, step 3a: live class, watching desks (docs/homeroom.md "Live class"; docs/decisions.md "Homeroom, step 3a").
// While a class is live (services/homeroom.js liveOf) the teacher's board shows, per desk, what the student is on, how
// far along, and a calm status; each student's named cursor moves around their own desk; students raise a hand (a
// question, help, the bathroom through a one-at-a-time hall pass); a 📊 Today panel counts each of today's handouts; and
// the teacher can look at one student's desk in summary and lock it, hide their cursor or say "I'm coming over".
//
// Transport: Homeroom's own polling (docs/decisions.md "Homeroom, step 1b" explains why not the Manipulatives socket).
// A desk (and a handout's game page) sends a small pulse: where it is (desk or game), which handout, how long since the
// last input, a count of the game's own steps forward, and up to SAMPLES cursor samples taken at most 4 times a second.
// The pulse itself never carries keystrokes or words. Watching does send what is on screen (services/homeroom-watch.js:
// a game's small picture, a Manipulatives board with a practice set's typed answer, the reading page, the doodle pad and
// the cursor), and only for a student who may be watched (homeroom-watch.js seeOf); nothing of it is recorded. Pulses,
// statuses and cursors live only in this process's memory for the live class (nothing about activity is written to the
// database); hands, the hall pass and the desk settings are in homeroom_live so a restart mid-class keeps them. End
// class wipes both.
//
// Status rules (statusOf; the same order as checked):
//   1. Not here ('away'): no pulse for HERE_MS (30 s; a desk pulses at least every 10 s while it is open and visible).
//   2. Done ('done'): every handout on their desk is done (at least one).
//   3. Stuck ('stuck', "Needs a look"): their current handout (the one open in the game, else the desk's Next up) is
//      unfinished and nothing moved forward on it for STUCK_MS (3 minutes) since they started on it or came back.
//      Moving forward is the card turning done, a new score, or the game itself saving or scoring (a step); time spent
//      alone is not progress, nor is drawing on the pad.
//   4. Typing ('typing'): any input (a key, a tap, a pen stroke) in the last TYPING_MS (10 s).
//   5. Working ('working'), or At desk ('here') when nothing is on their desk or no input came yet since they arrived.
import * as OP from './homeroom-opened.js';
import { now, audit, q, tx } from '../db.js';
import * as S from './schools.js';
import * as H from './homeroom.js';
import * as HO from './homeroom-handouts.js';
import * as LIB from './library.js';
import * as AT from './homeroom-attendance.js';
import * as HT from './homeroom-tools.js';
import * as HW from './homeroom-watch.js';
import * as SH from './homeroom-share.js';
import * as MT from './manip-tasks.js';
import * as L from './lessons.js';

const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });

export const BEAT_MS = 10e3, HERE_MS = 30e3, TYPING_MS = 10e3, STUCK_MS = 3 * 60e3;
/** Above this many students the board shows presence only (no cursors): spec, "Weak school Wi-Fi". */
export const CURSORS_MAX = 30;
/** Cursor samples kept per student (the newest), and the oldest a sample may be when sent. */
export const SAMPLES = 8, SAMPLE_SPAN = 4000;
export const HAND_KINDS = ['question', 'help', 'bathroom'];
export const PASS_DEFAULT = 5, PASS_MIN = 1, PASS_MAX = 20;
/** "I'm coming over" shows on the student's desk for this long at most. */
export const COMING_MS = 5 * 60e3;
// 'reading': the desk's reading layer is open (docs/decisions.md "Homeroom: reading from the desk"), on a Reading handout
// (on) or reading freely from the dock's Library; it says which book and page, so the board shows "Reading <book>".
// 'tool': a Manipulatives tool handed out is open in the desk's player (services/homeroom-tools.js), on: its handout.
const WHERE = ['desk', 'game', 'reading', 'tool'];
const FLAGS = { lock: 'locked', hide: 'hidden', coming: 'coming_at' };

// ---------------------------------------------------------------- pulses (memory only)
/** classId -> Map(userId -> beat) for live classes. */
const rooms = new Map();
const beatsOf = classId => { let m = rooms.get(classId); if (!m) { m = new Map(); rooms.set(classId, m); } return m; };
/** For tests: forget every pulse. */
export const _reset = () => rooms.clear();
/** Should desks send cursors for this class (CURSORS_MAX)? */
export const cursorsOn = async classId => (await H.studentsOf(classId)).length <= CURSORS_MAX;
const frac = v => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000 : 0; };
/** Cursor samples as sent ([[dt ms from the first, x, y]...], fractions of the desk or the pad) to [[at, x, y]] in this
 *  server's time, the last one at `at`: at most SAMPLES, within SAMPLE_SPAN, in order. */
export function cleanSamples(list, at) {
  if (!Array.isArray(list)) return [];
  const pts = list.slice(-SAMPLES).filter(p => Array.isArray(p) && p.length >= 3 && Number.isFinite(Number(p[0])))
    .map(p => [Math.min(SAMPLE_SPAN, Math.max(0, Math.round(Number(p[0])))), frac(p[1]), frac(p[2])]);
  if (!pts.length) return [];
  const last = Math.max(...pts.map(p => p[0]));
  return pts.sort((a, b) => a[0] - b[0]).map(([dt, x, y]) => [at - (last - dt), x, y]);
}
const handoutIn = async (classId, id) => !!id && !!(await q.get('SELECT 1 FROM homeroom_handouts h JOIN class_lessons cl ON cl.id=h.class_lesson_id AND cl.removed_at IS NULL WHERE h.class_lesson_id=? AND h.class_id=?', String(id), classId));
/** A class lesson of this class on this student's desk (a handout, or a class lesson assigned to them in Classroom:
 *  services/homeroom-handouts.js deskView shows both). */
const onDeskLesson = async (classId, userId, id) => (await handoutIn(classId, id)) || (!!id && !!(await q.get('SELECT 1 FROM class_lessons WHERE id=? AND class_id=? AND removed_at IS NULL', String(id), classId)) && (await L.assignedTo(String(id), userId)));
/** What a student's desk has open now, by its last pulse in this live class: { where, on } or null (not here). The
 *  board's watching desks show a Manipulatives board only while it matches (services/homeroom-tools.js boardsOf). */
export function beatOf(classId, userId, at = now()) {
  const b = rooms.get(classId)?.get(userId);
  return b && at - b.at <= HERE_MS ? { where: b.where, on: b.on } : null;
}

/**
 * A desk's (or a handout's game page's) pulse: { where: desk | game, on: class lesson id or '', idle: seconds since
 * the last input, step: how many times the game moved forward on this page, cur: cursor samples on the desk, pad:
 * samples on the (team) pad }. Only while the class is live (else nothing is kept). -> { ok, live, me, mates? }
 */
export async function pulse(u, c, body = {}, at = now()) {
  if (!(await H.canUseDesk(u, c))) return fail('notFound');
  const live = await H.liveOf(c.id);
  if (!live) return ok({ live: null, me: null });
  const m = beatsOf(c.id), old = m.get(u.id) || null, b = old ? { ...old } : {};
  // the page went (closed, hidden: public/js/homeroom-pulse.js bye): what the board kept of it goes now, and the desk
  // reads as away until the next pulse (QA round 2, N8)
  if (body.gone === true) {
    if (old && (body.where === old.where || body.where === 'desk')) { if (old.where === 'tool') MT.forgetLive(c.id, u.id); if (old.where === 'game') HW.forgetSnap(c.id, u.id); m.delete(u.id); }
    return ok({ live, me: null, mates: [] });
  }
  const where = WHERE.includes(body.where) ? body.where : 'desk';
  // (a tool: a tool handout, or a Manipulatives practice set, a handout of its own, open in the player)
  const on = body.on && (where === 'tool' ? (await HT.onDesk(c, u.id, body.on)) || (await onDeskLesson(c.id, u.id, body.on)) : await onDeskLesson(c.id, u.id, body.on)) ? String(body.on) : '';
  // the player closed or moved on (another handout, back to the desk): what the board kept of the old one goes, so look
  // never shows a board or a picture of something that is no longer open (docs/decisions.md "Homeroom: QA fixes for
  // Manipulatives in Homeroom")
  if (old && (old.where !== where || old.on !== on)) { if (old.where === 'tool') MT.forgetLive(c.id, u.id); if (old.where === 'game') HW.forgetSnap(c.id, u.id); }
  // idle: seconds since the page's last input, or null when there was none on it yet (a desk just opened): then the
  // input this live class already knew stays, and none (0) on a fresh start, never "an hour ago" (audit 7c)
  const noInput = body.idle === null, idle = Math.min(3600, Math.max(0, Number(body.idle) || 0));
  const step = Math.max(0, Math.min(1e6, Math.floor(Number(body.step) || 0)));
  // Back after being away (or the first pulse of this live class): a fresh start, so nobody is "stuck" from before.
  const fresh = !old || at - old.at > HERE_MS || old.since < live.since;
  if (fresh) Object.assign(b, { since: at, onSince: at, progAt: at, cardKey: null });
  if (!fresh && (b.on !== on || b.where !== where)) { b.onSince = at; b.progAt = at; }
  // the game's own steps forward (it saved or scored) on this page
  if (!fresh && where === 'game' && b.where === 'game' && b.on === on && step > (b.step || 0)) b.progAt = at;
  Object.assign(b, { at, where, on, step, inputAt: noInput ? (fresh ? 0 : b.inputAt || 0) : at - idle * 1000 });
  if (where === 'tool' && on) OP.mark(c.id, u.id, on);
  const bk = where === 'reading' && body.book ? LIB.getBook(String(body.book)) : null;
  b.book = bk ? { id: bk.id, page: Math.max(0, Math.min(bk.pages.length, Math.floor(Number(body.page) || 0))) } : null;
  // (the desk's notebook is open over it: private, so the class screen shows "{name} is on their desk" instead of their
  // desk; only that it is open, never a word of it: services/homeroom-share.js)
  b.nb = where === 'desk' && body.nb === true;
  // turning a page counts as moving forward (never time alone)
  if (!fresh && bk && b.book && old && old.book && old.book.id === bk.id && b.book.page > old.book.page) b.progAt = at;
  const row = await rowOf(c.id, u.id);
  // (a student marked At home or Absent today shares no cursor: the board shows a chip instead; the board's cursor only
  // for a student who may be watched now, services/homeroom-watch.js seeOf; a team desk's pad cursor stays for teammates)
  if ((await cursorsOn(c.id)) && !(row && row.hidden) && live && !live.paused && !(await AT.statusOf(c.id, u.id, at))) {
    const may = await HW.mayWatch(c, u.id, at), cur = where === 'desk' && may ? cleanSamples(body.cur, at) : [], pad = where === 'desk' ? cleanSamples(body.pad, at) : [];
    if (cur.length) b.cur = cur; else if (!may) b.cur = [];
    if (pad.length) { b.pad = pad; b.padAt = at; }
    if (cur.length || pad.length) b.curAt = at;
  } else { b.cur = []; b.pad = []; }
  m.set(u.id, b);
  // (watching, docs/decisions.md "Homeroom: watching desks and the full catalog": whether the teacher's board shows this
  // desk now, so a game's play page sends its small picture: services/homeroom-watch.js)
  // (CLASS_SHARE: the teacher's request to show this screen to the class, or that it shows now: services/homeroom-share.js)
  return ok({ live, me: await mineOf(c, u.id, at), mates: await matesOf(c, u.id, at), ...(await HW.askFor(c, u.id, at)), ...(SH.shareOn() ? { share: await SH.deskView(c, u.id, at) } : {}) });
}

/** The status of one student from their pulse and their desk's cards (HO.boardView's desks[id]), at a time. Pure, so
 *  the rules are tested on their own. -> { st: away | done | stuck | typing | working | here, on: class lesson id | '' } */
export function statusOf(beat, cards = [], at = now()) {
  const open = cards.filter(x => !x.done);
  const cur = beat && beat.on && open.find(x => x.id === beat.on) || open.find(x => x.next) || open.find(x => !x.locked) || null;
  const on = cur ? cur.id : '';
  if (!beat || at - beat.at > HERE_MS) return { st: 'away', on: beat && beat.on && cards.some(x => x.id === beat.on) ? beat.on : on };
  if (cards.length && !open.length) return { st: 'done', on: '' };
  if (cur && at - Math.max(beat.progAt || 0, beat.onSince || 0, beat.since || 0) >= STUCK_MS) return { st: 'stuck', on };
  if (at - (beat.inputAt || 0) <= TYPING_MS) return { st: 'typing', on };
  // (no input at all since they came, inputAt 0: At desk, not Working: they have only just signed in)
  return { st: cards.length && beat.inputAt ? 'working' : 'here', on };
}
/** Needs a look (services/homeroom-look.js): since when a student has gone without a step forward on what they are on
 *  (the same moment statusOf counts Stuck from), or null with no pulse in this live class. */
export function stuckFrom(classId, userId) {
  const b = rooms.get(classId)?.get(userId);
  return b ? Math.max(b.progAt || 0, b.onSince || 0, b.since || 0) : null;
}
/** A card's state that counts as moving forward when it changes (done, a new score; never the time spent). */
const cardKey = c => (c ? `${c.id}:${c.done ? 1 : 0}:${c.score ?? ''}` : '');

// ---------------------------------------------------------------- hands, the hall pass, desk settings (homeroom_live)
const rowOf = async (classId, userId) => (await q.get('SELECT * FROM homeroom_live WHERE class_id=? AND user_id=?', classId, userId)) || null;
async function setRow(classId, userId, fields) {
  const t = now();
  await q.run('INSERT INTO homeroom_live(class_id, user_id, updated_at) VALUES (?,?,?) ON CONFLICT(class_id, user_id) DO NOTHING', classId, userId, t);
  const cols = Object.keys(fields);
  await q.run(`UPDATE homeroom_live SET ${cols.map(k => `${k}=?`).join(', ')}, updated_at=? WHERE class_id=? AND user_id=?`, ...cols.map(k => fields[k]), t, classId, userId);
}
/** How long the hall pass lasts in this class, in minutes. */
export const passMinutes = async classId => { const r = await q.get('SELECT pass_minutes m FROM homeroom_rooms WHERE class_id=?', classId); return r && r.m >= PASS_MIN && r.m <= PASS_MAX ? r.m : PASS_DEFAULT; };
const isStudent = async (classId, id) => (await H.studentsOf(classId)).some(s => s.id === id);
/** The class's rows, current students only. */
async function rowsOf(classId) {
  const ids = new Set((await H.studentsOf(classId)).map(s => s.id));
  return (await q.all('SELECT * FROM homeroom_live WHERE class_id=? ORDER BY rowid', classId)).filter(r => ids.has(r.user_id));
}
const lineOf = async classId => (await rowsOf(classId)).filter(r => r.pass === 'line').sort((a, b) => (a.pass_at || 0) - (b.pass_at || 0));
/** Whoever is next in line gets the pass when nobody has it (one student out at a time). */
async function moveLine(classId) {
  // One out at a time, checked and sent under the class's hall-pass lock (race audit): two moves at once send one.
  await tx(async () => {
    await q.lock(`hall-pass:${classId}`);
    if ((await rowsOf(classId)).some(r => r.pass === 'out')) return;
    const next = (await lineOf(classId))[0];
    if (next) await setRow(classId, next.user_id, { pass: 'out', out_at: now() });
  });
}
/** What a student sees of their own live desk: their hand, their place with the hall pass, and their desk's settings.
 *  Never anyone else's. */
export async function mineOf(c, userId, at = now()) {
  const r = (await rowOf(c.id, userId)) || {}, line = r.pass === 'line' ? await lineOf(c.id) : [];
  return { hand: r.hand || '', pass: r.pass || '', ...((await AT.statusOf(c.id, userId, at)) ? { home: true } : {}), ...(r.pass === 'line' ? { place: line.findIndex(x => x.user_id === userId) + 1 } : {}),
    ...(r.pass === 'out' ? { outAt: r.out_at } : {}), minutes: await passMinutes(c.id), locked: !!r.locked, hidden: !!r.hidden,
    coming: !!r.coming_at && at - r.coming_at < COMING_MS, cursors: await cursorsOn(c.id), now: at };
}
/** A desk's own live view without a pulse (the desk's state poll): { me, mates }. */
export const deskLiveOf = async (c, u, at = now()) => ({
  me: await mineOf(c, u.id, at),
  mates: await matesOf(c, u.id, at)
});
/** A team desk's members' cursors on the shared pad (step 3a: the only cursors a student sees): [{ name, pts }]. */
async function matesOf(c, userId, at = now()) {
  const team = await H.teamOf(c.id, userId); if (!team || !(await cursorsOn(c.id))) return [];
  const m = rooms.get(c.id), names = new Map((await S.roster(c.id)).map(p => [p.id, p.display_name])), out = [];
  for (const id of team.members) {
    if (id === userId) continue;
    const b = m && m.get(id), r = await rowOf(c.id, id);
    if (!b || !b.pad || !b.pad.length || r && r.hidden || at - (b.curAt || 0) > SAMPLE_SPAN + 6000) continue;
    out.push({ id, name: names.get(id) || '', pts: b.pad.map(([t, x, y]) => [at - t, x, y]) });
  }
  return out;
}

/** A student raises their hand: question, help or bathroom (the hall pass). Live class only; one hand at a time (a new
 *  kind replaces the old one). -> { ok, me } */
export async function raiseHand(u, c, kind) {
  if (!(await H.canUseDesk(u, c))) return fail('notFound');
  if (!(await H.liveOf(c.id))) return fail('notLive');
  if (!HAND_KINDS.includes(kind)) return fail('badKind');
  // at home (or marked absent): no hands or hall pass; a question goes to the teacher as a note (AT.ask)
  if (await AT.statusOf(c.id, u.id)) return fail('atHome');
  const r = await rowOf(c.id, u.id);
  if (kind === 'bathroom' && r && (r.pass === 'line' || r.pass === 'out')) return fail('passAlready');
  if (!r || r.hand !== kind) await setRow(c.id, u.id, { hand: kind, hand_at: now() });
  return ok({ me: await mineOf(c, u.id) });
}
/** A student puts their hand down (and leaves the hall pass line), or says they're back with the pass. -> { ok, me } */
export async function lowerHand(u, c, { back = false } = {}) {
  if (!(await H.canUseDesk(u, c))) return fail('notFound');
  const r = await rowOf(c.id, u.id);
  if (r) {
    if (back && r.pass === 'out') { await setRow(c.id, u.id, { pass: '', out_at: null, pass_at: null }); await moveLine(c.id); }
    else if (!back) await setRow(c.id, u.id, { hand: '', hand_at: null, ...(r.pass === 'line' ? { pass: '', pass_at: null } : {}) });
  }
  return ok({ me: await mineOf(c, u.id) });
}

/**
 * The teacher's answers (the class's teachers only):
 *   answer { studentId }            a question or help: Answered (the hand goes down);
 *   pass { studentId }              a bathroom hand: the hall pass now, or next in line when someone has it;
 *   notNow { studentId }            a bathroom hand put down without the pass;
 *   back { studentId }              they're back: the pass goes to whoever is next in line; out of the line otherwise;
 *   minutes { minutes }             how long the pass lasts (PASS_MIN to PASS_MAX).
 * -> { ok, ...teacherView }
 */
export async function teacherHands(u, c, { action, studentId = '', minutes } = {}) {
  // (step 3c: an aide and a sub answer hands and the hall pass too; the pass's length is the teacher's or an aide's)
  if (!(await H.canHelp(u, c))) return fail('notFound');
  if (action === 'minutes') {
    if (!(await H.canHelp(u, c, ['aide']))) return fail('forbidden');
    const n = Math.round(Number(minutes));
    if (!Number.isFinite(n) || n < PASS_MIN || n > PASS_MAX) return fail('badMinutes');
    await q.run('UPDATE homeroom_rooms SET pass_minutes=? WHERE class_id=?', n, c.id);
    return ok(await handsView(c));
  }
  if (!(await H.liveOf(c.id))) return fail('notLive');
  const sid = String(studentId || '');
  if (!(await isStudent(c.id, sid))) return fail('notInClass');
  const r = await rowOf(c.id, sid);
  if (action === 'answer' || action === 'notNow') {
    if (!r || !r.hand) return fail('noHand');
    await setRow(c.id, sid, { hand: '', hand_at: null });
  } else if (action === 'pass') {
    if (!r || r.hand !== 'bathroom') return fail('noHand');
    const someoneOut = (await rowsOf(c.id)).some(x => x.pass === 'out' && x.user_id !== sid);
    await setRow(c.id, sid, { hand: '', hand_at: null, ...(someoneOut ? { pass: 'line', pass_at: now() } : { pass: 'out', out_at: now(), pass_at: now() }) });
  } else if (action === 'back') {
    if (!r || !r.pass) return fail('noPass');
    await setRow(c.id, sid, { pass: '', out_at: null, pass_at: null });
    await moveLine(c.id);
  } else return fail('badAction');
  return ok(await handsView(c));
}
/** The class's teachers set one student's desk: lock (they see "Your teacher locked your desk for a moment"), hide
 *  (their cursor isn't shared), coming ("Your teacher is coming over"). -> { ok, flags } */
export async function setFlag(u, c, studentId, flag, on) {
  // (step 3c: an aide may say "I'm coming over"; locking a desk and hiding a cursor stay the teacher's)
  if (!(await H.canUseClass(u, c))) { if (!(await H.canHelp(u, c, ['aide']))) return fail((await H.helperRole(u, c)) ? 'forbidden' : 'notFound'); if (flag !== 'coming') return fail('forbidden'); }
  if (!(await H.liveOf(c.id))) return fail('notLive');
  if (!FLAGS[flag]) return fail('badAction');
  const sid = String(studentId || '');
  if (!(await isStudent(c.id, sid))) return fail('notInClass');
  await setRow(c.id, sid, { [FLAGS[flag]]: flag === 'coming' ? (on ? now() : null) : on ? 1 : 0 });
  if (flag === 'hide' && on) { const b = rooms.get(c.id)?.get(sid); if (b) { b.cur = []; b.pad = []; } }
  if (flag !== 'coming') await audit(u.id, 'homeroom.desk', c.id, { student: sid, flag, on: !!on });
  return ok({ flags: flagsOf(await rowOf(c.id, sid)) });
}
const flagsOf = r => ({ locked: !!(r && r.locked), hidden: !!(r && r.hidden), coming: !!(r && r.coming_at && now() - r.coming_at < COMING_MS) });

/** The Hands panel: hands up in the order raised (the roster's names: this is the teacher's screen), and the hall pass
 *  (who has it since when, who waits in line, how long it lasts). */
export async function handsView(c) {
  const names = new Map((await H.studentsOf(c.id)).map(s => [s.id, s.name])), rows = await rowsOf(c.id);
  const hands = rows.filter(r => r.hand).sort((a, b) => (a.hand_at || 0) - (b.hand_at || 0)).map(r => ({ id: r.user_id, name: names.get(r.user_id) || '', kind: r.hand, at: r.hand_at }));
  const out = rows.find(r => r.pass === 'out');
  const asks = (await AT.openAsks(c.id)).map(x => ({ ...x, name: names.get(x.sid) || '' }));
  return { hands, asks, pass: { minutes: await passMinutes(c.id), out: out ? { id: out.user_id, name: names.get(out.user_id) || '', at: out.out_at } : null,
    line: (await lineOf(c.id)).map(r => ({ id: r.user_id, name: names.get(r.user_id) || '', at: r.pass_at })) } };
}

/**
 * What the teacher's board asks for every 2 seconds while live: each desk's status, current handout, last pulse, hand,
 * pass, settings and cursor samples (ages in ms, so the page plays them back), the Hands panel, and whether cursors are
 * shown at all. The class's teachers only (the route's gate). Never sent to a desk or the projector.
 */
export async function liveView(c, board, at = now()) {
  if (board === undefined)
    board = await HO.boardView(c);

  const live = await H.liveOf(c.id);
  if (!live) return { live: null, desks: {}, ...(await handsView(c)), cursors: false, now: at };
  const m = beatsOf(c.id), rows = new Map((await rowsOf(c.id)).map(r => [r.user_id, r])), cursors = await cursorsOn(c.id), desks = {}, att = board.att || (await AT.marksToday(c.id, at));
  // what each desk's live view has now (the board asks for the new ones of the desks it shows): a game's picture (sv),
  // a Manipulatives board (mv); services/homeroom-watch.js, services/homeroom-tools.js
  const sv = HW.versionsOf(c, at), mv = await HT.versionsOf(c), tools = new Map((board.tools || []).map(x => [x.id, x]));
  // Manipulatives practice sets handed out: watched like a tool (their own board in the player)
  for (const h of board.handouts || []) if (h.manip) tools.set(h.id, { tool: h.manip.slug, title: h.title, icon: h.icon });
  const pre = { live, att, present: board.present || (await AT.presentToday(c.id, at)), signIns: await HW.classSignIns(c, at) };
  for (const s of await H.studentsOf(c.id)) {
    const b = m.get(s.id), cards = board.desks[s.id] || [];
    // Absent today: a dimmed desk, never Stuck, Not here or counted (docs/decisions.md "Homeroom: K-2 mode, absent and at
    // home"); At home: their status as always, an At home chip and no cursor.
    if (att[s.id] === 'absent') { desks[s.id] = { st: 'absent', on: '', where: '', at: b ? b.at : 0, hand: '', pass: '', absent: true, ...flagsOf(rows.get(s.id)) }; continue; }
    // a card that moved forward (done, a new score) counts as progress for Stuck
    if (b) { const k = cardKey(cards.find(x => x.id === b.on) || cards.find(x => x.next)); if (b.cardKey !== k) { if (b.cardKey !== null && b.cardKey !== undefined) b.progAt = at; b.cardKey = k; } }
    const { st: st0, on } = statusOf(b, cards, at), r = rows.get(s.id) || {};
    // (in a Manipulatives tool with nothing else on their desk: working, not "At desk")
    const st = st0 === 'here' && b && b.where === 'tool' ? 'working' : st0;
    const bk = b && st !== 'away' && b.where === 'reading' && b.book ? LIB.getBook(b.book.id) : null;
    const home = att[s.id] === 'home';
    // who may be watched (services/homeroom-watch.js seeOf): see says which ('room' | 'allowed' watched; 'none' | 'asked'
    // | 'declined' not, and the board offers Ask to see their screen); only a watched desk sends its screen, its reading
    // page and its cursor
    const see = await HW.seeOf(c, s.id, at, pre), watched = see === 'room' || see === 'allowed';
    desks[s.id] = { st, on, where: b && st !== 'away' ? b.where : '', at: b ? b.at : 0, hand: home ? '' : r.hand || '', pass: home ? '' : r.pass || '', ...flagsOf(r), ...(home ? { home: true } : {}), see,
      ...(bk ? { book: { id: bk.id, title: bk.title, cover: bk.cover.src, pages: bk.pages.length, ...(watched ? { page: b.book.page, ...pageOf(bk, b.book.page) } : {}) } } : {}),
      ...(b && st !== 'away' && b.where === 'tool' && tools.get(b.on) ? { tool: { id: b.on, slug: tools.get(b.on).tool, title: tools.get(b.on).title, icon: tools.get(b.on).icon } } : {}),
      ...(watched && sv[s.id] ? { sv: sv[s.id] } : {}), ...(watched && mv.has(s.id) ? { mv: mv.get(s.id) } : {}),
      ...(cursors && watched && b && !home && !r.hidden && st !== 'away' && b.cur && b.cur.length && at - (b.curAt || 0) < SAMPLE_SPAN + 6000 ? { cur: b.cur.map(([t, x, y]) => [at - t, x, y]) } : {}) };
  }
  return { live, desks, ...(await handsView(c)), cursors, now: at };
}

/** The page a student has open in the reader (watching desks: the board draws it as they see it): its picture and the
 *  start of its words. Page 0 is the cover. */
function pageOf(bk, page) {
  const p = page > 0 ? bk.pages[Math.min(bk.pages.length, page) - 1] : null;
  const img = p ? (typeof p.image === 'string' ? p.image : p.image && p.image.src) : bk.cover.src;
  return { pic: img || bk.cover.src, words: p ? String(p.text || '').slice(0, 160) : '' };
}
/** Look at one student's desk (the teacher's panel): what the server already knows, and their pad as a read-only
 *  drawing (only for a student who may be watched now: services/homeroom-watch.js seeOf; see says which). Never their
 *  keys. */
export async function lookAt(u, c, studentId, locale = 'en') {
  if (!(await H.canHelp(u, c, ['aide']))) return fail((await H.helperRole(u, c)) ? 'forbidden' : 'notFound');
  const sid = String(studentId || ''), s = (await H.studentsOf(c.id)).find(x => x.id === sid);
  if (!s) return fail('notInClass');
  const board = await HO.boardView(c, locale), view = await liveView(c, board), d = view.desks[sid] || { st: 'away', on: '' };
  const cards = board.desks[sid] || [], card = cards.find(x => x.id === d.on) || null, h = card ? board.handouts.find(x => x.id === card.id) : null;
  const b = rooms.get(c.id)?.get(sid);
  // Manipulatives tools on their desk (open practice: never counted in done / total), and the one open now
  const tools = (board.tools || []).filter(x => !x.ids || x.ids.includes(sid)).map(x => ({ id: x.id, title: x.title, icon: x.icon, open: x.open, session: x.session, now: !!(d.tool && d.tool.id === x.id) }));
  return ok({ id: sid, name: s.name, st: d.st, where: d.where || '', at: d.at || 0, inputAt: b && b.inputAt > 0 ? Math.round(b.inputAt) : 0, since: b && b.since ? Math.round(b.since) : 0, flags: { locked: !!d.locked, hidden: !!d.hidden, coming: !!d.coming },
    hand: d.hand || '', pass: d.pass || '', on: card ? { id: card.id, title: h ? h.title : '', icon: h ? h.icon : '🎮', pct: card.pct, done: card.done, locked: !!card.locked } : null,
    tools, done: cards.filter(x => x.done).length, total: cards.length, team: !!(await H.teamOf(c.id, sid)), see: d.see || (await HW.seeOf(c, sid)), strokes: (await HW.mayWatch(c, sid)) ? await H.doodleOf(c.id, sid) : [] });
}

/**
 * What the class screen may draw of the student showing their screen (services/homeroom-share.js calls it, only while
 * their share is on, for that one student): where their desk is (desk, game, reading, tool) by its last pulse, the book
 * and the page they read (its picture and first words, as watching draws it), the Manipulatives board open in their
 * player (never a practice set's typed answer or the problem's key), when their pointer was last on the pad, and whether
 * their notebook is open over the desk (never what is in it). -> { where, on, book?, board?, padAt, nb } | null (not here)
 */
export async function shareDeskOf(c, sid, at = now()) {
  const b = rooms.get(c.id)?.get(sid);
  if (!b || at - b.at > HERE_MS) return null;
  const out = { where: b.where, on: b.on, padAt: b.padAt || 0, nb: !!b.nb };
  const bk = b.where === 'reading' && b.book ? LIB.getBook(b.book.id) : null;
  if (bk) out.book = { id: bk.id, title: bk.title, cover: bk.cover.src, pages: bk.pages.length, page: b.book.page, ...pageOf(bk, b.book.page) };
  if (b.where === 'tool') {
    const x = (await HT.boardsOf(c, [sid], s => beatOf(c.id, s, at))).get(sid);
    if (x) out.board = { tool: x.tool, state: x.state, v: x.v, space: x.space, on: x.on, title: x.title || '' };
  }
  return out;
}
SH.onDesk(shareDeskOf);

// ---------------------------------------------------------------- cleaning up
/** End class (or a new live class): every hand, pass, lock and pulse of the class goes. */
export async function clearClass(classId) {
  await q.run('DELETE FROM homeroom_live WHERE class_id=?', classId);
  rooms.delete(classId);
  MT.forgetLive(classId);
}
H.onLive(async ({ c, action, wasLive }) => { if (action === 'end' || (action === 'start' && !wasLive)) await clearClass(c.id); });
S.onClassLeave(async ({ classId, userId = null } = {}) => {
  if (!classId) return;
  if (!userId) { await clearClass(classId); return; }
  await q.run('DELETE FROM homeroom_live WHERE class_id=? AND user_id=?', classId, userId);
  rooms.get(classId)?.delete(userId);
  await moveLine(classId);
});
S.onAccountMerge(async ({ from } = {}) => { if (from) await q.run('DELETE FROM homeroom_live WHERE user_id=?', from); });
