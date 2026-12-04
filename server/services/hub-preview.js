// A teacher trying an activity in a Hub window never saves (docs/plans/hub-teacher-area.md section 4 "Teacher play never
// saves"; docs/decisions.md "Hub: games, quiet games and live in windows (3 Dec 2026)"), behind HUB_WINDOWS
// (services/hub-windows.js). The Hub's windows (public/js/homeroom-player.js) open an activity's play page with
//   ?in=hr&hpv=1               the preview: the teacher's own path (a "Who's playing?" chooser stays), nothing saved;
//   ?in=hr&hras=1&hrc=<class>  As a student: the student's path (the token's st, as the Studio's "As a student"),
//                              nothing saved; only for a teacher of that class (homeroom.js canUseClass).
// Both are honoured only for someone who may use the Hub (homeroom.js canUse: never a student, a child, a guest or a
// family grown-up) with HUB_WINDOWS on for them; for anyone else they are ignored and the page is exactly as without.
// "Nothing saved" twice over: the play page and its frame are told they cannot save (page-data canSave, the frame's
// INIT canSave and save), and the server refuses the writes such a page would make (refuseHubPreview below), so a game
// that tries anyway changes nothing: its save, score, play count, poll vote, question sets, lesson or course progress.
import { canUse, canUseClass } from './homeroom.js';
import { getClass } from './schools.js';
import { hubWindowsFor } from './hub-windows.js';

const CLASS_ID = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * The play page's mode (routes/games.js): null (as before), 'preview' or 'student'. q: req.query; u: the viewer;
 * ctx: { lesson, inMatch } (a lesson step or an online match is never a preview: they keep their own rules).
 */
export async function hubPreviewMode(q, u, { lesson = null, inMatch = null } = {}) {
  if (!q || q.in !== 'hr' || lesson || inMatch) return null;
  const pv = q.hpv === '1', as = q.hras === '1';
  if (!pv && !as) return null;
  if (!u || u.is_guest || !(await canUse(u)) || !hubWindowsFor(u)) return null;
  if (as) {
    const c = CLASS_ID.test(String(q.hrc || '')) ? await getClass(String(q.hrc)) : null;
    if (c && (await canUseClass(u, c))) return 'student';
  }
  return 'preview';
}

/** Is this request from a Hub preview page (its address, same origin: the site's Referrer-Policy is same-origin)? */
export async function fromHubPreview(req) {
  const ref = req.get && req.get('referer');
  if (!ref) return false;
  let url;
  try { url = new URL(ref); } catch { return false; }
  if (url.host !== req.get('host') || !url.pathname.startsWith('/play/')) return false;
  return (await hubPreviewMode(Object.fromEntries(url.searchParams), req.user)) !== null;
}

// The writes a play page makes (public/js/play.js): its game's save, score, play count and poll vote, question sets
// (save, delete, rename, copy), a lesson step's progress, a course step's completion, a Grammar Lab room's hand-in.
const WRITES = [
  /^\/api\/games\/[^/]+\/(save|score|play|poll|sets)(\/.*)?$/,
  /^\/api\/progress\//,
  /^\/api\/courses\/.+\/(complete|room)$/,
];
export const isPreviewWrite = (method, p) => method !== 'GET' && method !== 'HEAD' && WRITES.some(r => r.test(p));

/** App middleware (server/app.js): a Hub preview page's writes are refused; everything else goes on. */
export async function refuseHubPreview(req, res, next) {
  if (!isPreviewWrite(req.method, req.path) || !(await fromHubPreview(req))) return next();
  res.status(403).json({ error: req.t ? req.t('errors.api.badRequest') : 'Forbidden', code: 'preview' });
}
