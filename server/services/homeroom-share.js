// Hub: a student shows their screen to the class (docs/decisions.md "Hub: a student shows their screen to the class (3 Dec
// 2026)"), behind CLASS_SHARE (config.classShare, off by default: off, nothing here answers and no poll carries it).
//   - the class's teachers and aides ask, from look (tapping a student's desk on the Hub): Ask to show to the class. Never
//     a sub's link, a student or the parents' view. Only while class is live and not paused, and only for a student who
//     may be watched now or whose desk is open (services/homeroom-watch.js mayWatch, deskSeen); never one marked Absent
//     or At home (seeOf 'never').
//   - the student's desk asks them ("{teacher} would like to show your screen to the class": Share with the class / Not
//     now). Their yes is its own consent, always needed: a student the teacher may already watch (in the room) taps Share
//     too, and watching consent never stands in for it. Not now is told to the teacher; they may ask again.
//   - one student at a time per class: a new yes replaces the one on the class screen.
//   - it ends at Stop sharing (the student), Stop showing (the teacher or aide), End class, a new live class, Pause
//     screens, the student leaving the class, or being marked Absent or At home (checked on every read).
//   - while it lasts the student's game page sends a picture at SHARE's rate and size (homeroom-watch.js), and the
//     projector (its own route and access) shows it with the student's name as the Hub shows it, the activity's title
//     and the class; a picture older than STALE_MS shows "Waiting for {name}'s screen".
//   - at their desk, on the doodle pad and reading (and in a Manipulatives tool), there is no picture: like watching, the
//     class screen draws it from state (docs/decisions.md "Hub share: the desk, the doodle pad and reading on the class
//     screen (3 Dec 2026)"), the same consent and the same endings: their desk's cards (title, icon, done, Next up only),
//     their pad's strokes, the book, the page and its picture and first words, the board in their tool. Never their
//     notebook (open over the desk: "{name} is on their desk" instead), the teacher's words or feedback on a card, a
//     due date, a practice set's typed answer, a team pad (their teammates drew on it), or anyone else's.
// Memory only, as watching: the requests, the answer and the pictures are never written to the database (never
// homeroom_rooms.present: that one is "nothing about a student"), a log line, the audit or a file. Names never go to an
// AI.
import crypto from 'node:crypto';
import { config } from '../config.js';
import { now } from '../db.js';
import * as H from './homeroom.js';
import * as HW from './homeroom-watch.js';
import * as HO from './homeroom-handouts.js';
import * as S from './schools.js';

const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });
export const shareOn = () => !!config.classShare;
/** A Not now the board hears about (its toast) for this long. */
export const NO_MS = 60e3;

/** The pad counts as where they are for this long after they drew on it (it saved) or their pointer was on it. */
export const PAD_MS = 20e3;
/** Their desk's cards are read again after this long at most (the share's poll comes about every 1.2 s). */
const CARDS_MS = 3000;
/** What their desk's last pulse says (services/homeroom-live.js shareDeskOf registers it): { where, on, book?, board?,
 *  padAt, nb } | null. */
let deskHook = null;
export const onDesk = fn => { deskHook = fn; };
/** classId -> { since (the live class), asks: Map(sid -> { at, by }), nos: Map(sid -> at), on: { sid, at, by } | null,
 *  title: { on, lang, text } | null, cards: { sid, lang, at, list } | null } */
const shares = new Map();
/** For tests. */
export const _reset = () => shares.clear();
export const _shares = shares;

/** The class's teachers, and its aides (never a sub's link): may ask and stop. */
const mayRun = async (u, c) => (await H.canUseClass(u, c)) || (await H.helperRole(u, c)) === 'aide';
/** The asker as their students know them: their real name at the class's school (a teacher's name is on the class list,
 *  schools.js), else their display name. */
const askerName = async (u, c) => { const m = await S.membership(c.school_id, u.id); return String((m && m.roster_name) || (await S.staffName(u)) || u.display_name || '').slice(0, 60); };
const nameOf = async (c, sid) => ((await H.studentsOf(c.id)).find(s => s.id === sid) || {}).name || '';
/** This class's share state for its live class now, or null (not live, paused, flag off). Requests and the share of a
 *  student who may not be asked any more (Absent, At home) go here. */
async function cur(c, at = now(), make = false) {
  if (!shareOn() || !c) return null;
  const live = await H.liveOf(c.id);
  if (!live || live.paused) { shares.delete(c.id); return null; }
  let x = shares.get(c.id);
  if (x && x.since !== live.since) { shares.delete(c.id); x = null; }
  if (!x) { if (!make) return null; x = { since: live.since, asks: new Map(), nos: new Map(), on: null, title: null, cards: null }; shares.set(c.id, x); }
  if (x.on && (await HW.seeOf(c, x.on.sid, at)) === 'never') { x.on = null; x.title = null; x.cards = null; }
  for (const sid of x.asks.keys()) if ((await HW.seeOf(c, sid, at)) === 'never') x.asks.delete(sid);
  for (const [sid, t] of x.nos) if (at - t > NO_MS) x.nos.delete(sid);
  return x;
}
/** The student on the class screen now, or ''. */
export const sharedSid = async (c, at = now()) => { const x = shares.has(c && c.id) ? await cur(c, at) : null; return x && x.on ? x.on.sid : ''; };

/** A teacher or aide asks this student. -> { ok, share: teacherView } | { ok: false, code } */
export async function ask(u, c, studentId, at = now()) {
  if (!shareOn()) return fail('notFound');
  if (!(await mayRun(u, c))) return fail((await H.helperRole(u, c)) ? 'forbidden' : 'notFound');
  const sid = String(studentId || '');
  if (!(await H.studentsOf(c.id)).some(s => s.id === sid)) return fail('notInClass');
  const live = await H.liveOf(c.id); if (!live) return fail('notLive');
  if (live.paused) return fail('sharePaused');
  if ((await HW.seeOf(c, sid, at)) === 'never') return fail('shareAway');
  if (!(await HW.mayWatch(c, sid, at)) && !HW.deskSeen(c, sid, at)) return fail('shareNotHere');
  const x = await cur(c, at, true);
  if (!(x.on && x.on.sid === sid)) { x.asks.set(sid, { at, by: await askerName(u, c) }); x.nos.delete(sid); }
  return ok({ share: await teacherView(c, at) });
}
/** The student answers on their own desk: yes (Share with the class) or Not now. -> { ok, share: deskView } */
export async function answer(u, c, yes, at = now()) {
  if (!shareOn() || !(await H.canUseDesk(u, c))) return fail('notFound');
  if (!(await H.liveOf(c.id))) return fail('notLive');
  const x = await cur(c, at), a = x && x.asks.get(u.id);
  if (!a) return fail('noShareAsk');
  x.asks.delete(u.id);
  if (yes) { x.on = { sid: u.id, at, by: a.by }; x.title = null; x.cards = null; x.nos.delete(u.id); } else x.nos.set(u.id, at);
  return ok({ share: await deskView(c, u.id, at) });
}
/** Stop sharing, on the student's own desk (or their game's page). Always fine: nothing on, nothing to stop. */
export async function stopMine(u, c, at = now()) {
  if (!shareOn() || !(await H.canUseDesk(u, c))) return fail('notFound');
  const x = await cur(c, at);
  if (x && x.on && x.on.sid === u.id) { x.on = null; x.title = null; x.cards = null; }
  return ok({ share: await deskView(c, u.id, at) });
}
/** Stop showing, by the class's teachers or aides: the class screen goes back to what it showed. */
export async function stop(u, c, at = now()) {
  if (!shareOn()) return fail('notFound');
  if (!(await mayRun(u, c))) return fail((await H.helperRole(u, c)) ? 'forbidden' : 'notFound');
  const x = await cur(c, at);
  if (x) { x.on = null; x.title = null; x.cards = null; }
  return ok({ share: await teacherView(c, at) });
}

/** What the student's own desk shows: { ask: true, by } (the card), { on: true } (the red bar), or {}. */
export async function deskView(c, sid, at = now()) {
  const x = await cur(c, at); if (!x) return {};
  if (x.on && x.on.sid === sid) return { on: true };
  const a = x.asks.get(sid);
  return a ? { ask: true, by: a.by } : {};
}
/** What the class's teachers and aides see (the board's poll): { on: { sid, at } | null, asked: { sid: at },
 *  nos: { sid: at } (Not now, lately) }. */
export async function teacherView(c, at = now()) {
  const x = await cur(c, at);
  if (!x) return { on: null, asked: {}, nos: {} };
  return { on: x.on ? { sid: x.on.sid, at: x.on.at } : null, asked: Object.fromEntries([...x.asks].map(([k, v]) => [k, v.at])), nos: Object.fromEntries(x.nos) };
}
/** The title of the activity a picture was drawn in (the student's own card of it), kept while it stays the same. */
async function titleOf(c, x, on, lang) {
  if (!on) return '';
  if (x.title && x.title.on === on && x.title.lang === lang) return x.title.text;
  let text = '';
  try { const card = (await HO.deskView(c, { id: x.on.sid }, lang)).find(k => k.id === on); text = card ? String(card.title || '') : ''; } catch { text = ''; }
  x.title = { on, lang, text };
  return text;
}
/** Their desk's cards as the class screen draws them: the title, the icon, Done and Next up. Never the teacher's words,
 *  feedback or sticker, a due date, progress, Missed while you were out, or a link. */
async function cardsOf(c, x, sid, lang, at) {
  const k = x.cards;
  if (k && k.sid === sid && k.lang === lang && at - k.at < CARDS_MS) return k.list;
  let list = [];
  try {
    list = (await HO.deskView(c, { id: sid }, lang)).map(y => ({ title: String((y.reading && y.reading.book && y.reading.book.title) || y.title || '').slice(0, 120), icon: String(y.icon || '🎮').slice(0, 40),
      kind: y.reading ? 'read' : y.manip || y.tool ? 'tool' : y.lesson || y.page ? 'lesson' : y.grammar ? 'grammar' : 'activity', done: !!y.done, next: !!y.next && !y.done })).slice(0, 40);
  } catch { list = []; }
  x.cards = { sid, lang, at, list };
  return list;
}
/** What the class screen draws of the student when there is no picture (they are not in an activity): from state, as
 *  watching does. -> { kind: desk, cards } | { kind: pad, strokes } | { kind: read, book } | { kind: tool, board } |
 *  { kind: private } ("{name} is on their desk": their notebook is open, or a team's pad) | null (not here: waiting) */
async function viewOf(c, x, sid, d, lang, at) {
  if (!d) return null;
  if (d.where === 'reading') return d.book ? { kind: 'read', book: d.book } : null;
  if (d.where === 'tool') return d.board ? { kind: 'tool', board: d.board } : null;
  if (d.where !== 'desk') return null;
  if (d.nb) return { kind: 'private' };
  // (a team's pad is their teammates' drawing too: never on the class screen by one student's yes)
  const team = !!(await H.teamOf(c.id, sid)), pv = team ? 0 : await H.padVersion(c.id, sid);
  if ((pv && at - pv < PAD_MS) || (d.padAt && at - d.padAt < PAD_MS)) return team ? { kind: 'private' } : { kind: 'pad', strokes: await H.doodleOf(c.id, sid) };
  return { kind: 'desk', cards: await cardsOf(c, x, sid, lang, at) };
}
const keyOf = v => crypto.createHash('sha1').update(JSON.stringify(v)).digest('base64url').slice(0, 12);
/** The shared student's screen now: { sid, s (a fresh picture of an activity) | null, view (else: from state) | null,
 *  v (changes whenever what shows changes) }. */
async function screenOf(c, x, lang, at) {
  const sid = x.on.sid, s0 = HW.snapOf(c.id, sid, at), d = deskHook ? await deskHook(c, sid, at) : null;
  // (a picture is of the activity open now: back at the desk, reading or in a tool, the desk's own view)
  const s = s0 && (!d || d.where === 'game') ? s0 : null;
  const view = s ? null : await viewOf(c, x, sid, d, lang, at);
  return { sid, s, view, v: `${x.on.at}:${s ? s.v : 0}:${view ? keyOf(view) : '-'}` };
}
/** Its subtitle's data: the activity's title (the student's own card of it), the book's, the tool's; '' for the desk and
 *  the pad (the page says "Their desk", "Doodle pad"). */
const subOf = async (c, x, sc, lang) => (sc.s ? await titleOf(c, x, sc.s.on, lang) : sc.view && sc.view.kind === 'read' ? sc.view.book.title : sc.view && sc.view.kind === 'tool' ? sc.view.board.title : '');
/**
 * What the projector shows: null, or { name, title, kind, v, waiting, every, img?, w?, h?, view? }. kind: 'pic' (an
 * activity's picture) or the view's (desk, pad, read, tool, private), '' while waiting. have: the version the page has
 * (then the picture or the view does not come again). waiting: nothing to show (no fresh picture of an activity and the
 * desk not seen lately).
 */
export async function projView(c, have = null, { lang = 'en' } = {}, at = now()) {
  const x = await cur(c, at); if (!x || !x.on) return null;
  const sc = await screenOf(c, x, lang, at), s = sc.s;
  const out = { name: await nameOf(c, sc.sid), title: await subOf(c, x, sc, lang), kind: s ? 'pic' : sc.view ? sc.view.kind : '', v: sc.v, waiting: !s && !sc.view, every: HW.SHARE.every };
  if (have === null || String(have) !== sc.v) {
    if (s) Object.assign(out, { img: s.img, w: s.w, h: s.h });
    else if (sc.view) out.view = sc.view;
  }
  return out;
}
/** The board's part (its pulse, the class's teachers and aides): the same view of the shared student while there is no
 *  picture, so look and their desk show what the class screen shows. -> { sid, vv, kind, view? } | null. have: the
 *  version the board has. */
export async function boardView(c, have = null, { lang = 'en' } = {}, at = now()) {
  const x = await cur(c, at); if (!x || !x.on) return null;
  const sc = await screenOf(c, x, lang, at);
  if (!sc.view) return null;
  return { sid: sc.sid, vv: sc.v, kind: sc.view.kind, ...(have !== null && String(have) === sc.v ? {} : { view: sc.view }), ...(sc.view.kind === 'read' || sc.view.kind === 'tool' ? { title: await subOf(c, x, sc, lang) } : {}) };
}

HW.onShared(async (c, sid, at) => !!sid && (await sharedSid(c, at)) === sid);
H.onLive(({ c, action, wasLive }) => {
  if (action === 'end' || action === 'pause' || (action === 'start' && !wasLive)) shares.delete(c.id);
});
S.onClassLeave(({ classId, userId = null } = {}) => {
  if (!classId) return;
  const x = shares.get(classId); if (!x) return;
  if (!userId) { shares.delete(classId); return; }
  x.asks.delete(userId); x.nos.delete(userId);
  if (x.on && x.on.sid === userId) { x.on = null; x.title = null; x.cards = null; }
});
