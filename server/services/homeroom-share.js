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
// Memory only, as watching: the requests, the answer and the pictures are never written to the database (never
// homeroom_rooms.present: that one is "nothing about a student"), a log line, the audit or a file. Names never go to an
// AI.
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

/** classId -> { since (the live class), asks: Map(sid -> { at, by }), nos: Map(sid -> at), on: { sid, at, by } | null,
 *  title: { on, lang, text } | null } */
const shares = new Map();
/** For tests. */
export const _reset = () => shares.clear();
export const _shares = shares;

/** The class's teachers, and its aides (never a sub's link): may ask and stop. */
const mayRun = (u, c) => H.canUseClass(u, c) || H.helperRole(u, c) === 'aide';
/** The asker as their students know them: their real name at the class's school (a teacher's name is on the class list,
 *  schools.js), else their display name. */
const askerName = (u, c) => { const m = S.membership(c.school_id, u.id); return String((m && m.roster_name) || S.staffName(u) || u.display_name || '').slice(0, 60); };
const nameOf = (c, sid) => (H.studentsOf(c.id).find(s => s.id === sid) || {}).name || '';
/** This class's share state for its live class now, or null (not live, paused, flag off). Requests and the share of a
 *  student who may not be asked any more (Absent, At home) go here. */
function cur(c, at = now(), make = false) {
  if (!shareOn() || !c) return null;
  const live = H.liveOf(c.id);
  if (!live || live.paused) { shares.delete(c.id); return null; }
  let x = shares.get(c.id);
  if (x && x.since !== live.since) { shares.delete(c.id); x = null; }
  if (!x) { if (!make) return null; x = { since: live.since, asks: new Map(), nos: new Map(), on: null, title: null }; shares.set(c.id, x); }
  if (x.on && HW.seeOf(c, x.on.sid, at) === 'never') { x.on = null; x.title = null; }
  for (const sid of x.asks.keys()) if (HW.seeOf(c, sid, at) === 'never') x.asks.delete(sid);
  for (const [sid, t] of x.nos) if (at - t > NO_MS) x.nos.delete(sid);
  return x;
}
/** The student on the class screen now, or ''. */
export const sharedSid = (c, at = now()) => { const x = shares.has(c && c.id) ? cur(c, at) : null; return x && x.on ? x.on.sid : ''; };

/** A teacher or aide asks this student. -> { ok, share: teacherView } | { ok: false, code } */
export function ask(u, c, studentId, at = now()) {
  if (!shareOn()) return fail('notFound');
  if (!mayRun(u, c)) return fail(H.helperRole(u, c) ? 'forbidden' : 'notFound');
  const sid = String(studentId || '');
  if (!H.studentsOf(c.id).some(s => s.id === sid)) return fail('notInClass');
  const live = H.liveOf(c.id); if (!live) return fail('notLive');
  if (live.paused) return fail('sharePaused');
  if (HW.seeOf(c, sid, at) === 'never') return fail('shareAway');
  if (!HW.mayWatch(c, sid, at) && !HW.deskSeen(c, sid, at)) return fail('shareNotHere');
  const x = cur(c, at, true);
  if (!(x.on && x.on.sid === sid)) { x.asks.set(sid, { at, by: askerName(u, c) }); x.nos.delete(sid); }
  return ok({ share: teacherView(c, at) });
}
/** The student answers on their own desk: yes (Share with the class) or Not now. -> { ok, share: deskView } */
export function answer(u, c, yes, at = now()) {
  if (!shareOn() || !H.canUseDesk(u, c)) return fail('notFound');
  if (!H.liveOf(c.id)) return fail('notLive');
  const x = cur(c, at), a = x && x.asks.get(u.id);
  if (!a) return fail('noShareAsk');
  x.asks.delete(u.id);
  if (yes) { x.on = { sid: u.id, at, by: a.by }; x.title = null; x.nos.delete(u.id); } else x.nos.set(u.id, at);
  return ok({ share: deskView(c, u.id, at) });
}
/** Stop sharing, on the student's own desk (or their game's page). Always fine: nothing on, nothing to stop. */
export function stopMine(u, c, at = now()) {
  if (!shareOn() || !H.canUseDesk(u, c)) return fail('notFound');
  const x = cur(c, at);
  if (x && x.on && x.on.sid === u.id) { x.on = null; x.title = null; }
  return ok({ share: deskView(c, u.id, at) });
}
/** Stop showing, by the class's teachers or aides: the class screen goes back to what it showed. */
export function stop(u, c, at = now()) {
  if (!shareOn()) return fail('notFound');
  if (!mayRun(u, c)) return fail(H.helperRole(u, c) ? 'forbidden' : 'notFound');
  const x = cur(c, at);
  if (x) { x.on = null; x.title = null; }
  return ok({ share: teacherView(c, at) });
}

/** What the student's own desk shows: { ask: true, by } (the card), { on: true } (the red bar), or {}. */
export function deskView(c, sid, at = now()) {
  const x = cur(c, at); if (!x) return {};
  if (x.on && x.on.sid === sid) return { on: true };
  const a = x.asks.get(sid);
  return a ? { ask: true, by: a.by } : {};
}
/** What the class's teachers and aides see (the board's poll): { on: { sid, at } | null, asked: { sid: at },
 *  nos: { sid: at } (Not now, lately) }. */
export function teacherView(c, at = now()) {
  const x = cur(c, at);
  if (!x) return { on: null, asked: {}, nos: {} };
  return { on: x.on ? { sid: x.on.sid, at: x.on.at } : null, asked: Object.fromEntries([...x.asks].map(([k, v]) => [k, v.at])), nos: Object.fromEntries(x.nos) };
}
/** The title of the activity a picture was drawn in (the student's own card of it), kept while it stays the same. */
function titleOf(c, x, on, lang) {
  if (!on) return '';
  if (x.title && x.title.on === on && x.title.lang === lang) return x.title.text;
  let text = '';
  try { const card = HO.deskView(c, { id: x.on.sid }, lang).find(k => k.id === on); text = card ? String(card.title || '') : ''; } catch { text = ''; }
  x.title = { on, lang, text };
  return text;
}
/**
 * What the projector shows: null, or { name, title, v, waiting, every, img?, w?, h? }. have: the version the page has
 * (then no picture comes again). waiting: no fresh picture (not sent yet, the activity closed, or older than STALE_MS).
 */
export function projView(c, have = null, { lang = 'en' } = {}, at = now()) {
  const x = cur(c, at); if (!x || !x.on) return null;
  const sid = x.on.sid, s = HW.snapOf(c.id, sid, at), v = `${x.on.at}:${s ? s.v : 0}`;
  const out = { name: nameOf(c, sid), title: s ? titleOf(c, x, s.on, lang) : '', v, waiting: !s, every: HW.SHARE.every };
  if (s && (have === null || String(have) !== v)) Object.assign(out, { img: s.img, w: s.w, h: s.h });
  return out;
}

HW.onShared((c, sid, at) => !!sid && sharedSid(c, at) === sid);
H.onLive(({ c, action, wasLive }) => {
  if (action === 'end' || action === 'pause' || (action === 'start' && !wasLive)) shares.delete(c.id);
});
S.onClassLeave(({ classId, userId = null } = {}) => {
  if (!classId) return;
  const x = shares.get(classId); if (!x) return;
  if (!userId) { shares.delete(classId); return; }
  x.asks.delete(userId); x.nos.delete(userId);
  if (x.on && x.on.sid === userId) { x.on = null; x.title = null; }
});
