// Site visits for the admin stats page, counted without tracking anyone:
// - only daily totals per page area are kept (traffic table);
// - a visitor is counted once per day through a salted hash of (day, IP, browser). The salt is the session secret and
//   changes the hash every day, so visitors cannot be followed across days; the day's hashes are deleted after two days.
// Counted: successful GET page loads (HTML) by people. Not counted: APIs, files, game frames, admin pages, bots.
// Parent and teacher page views also count toward their funnel's first step (services/funnel.js), with the same rules.
import crypto from 'node:crypto';
import { today, q } from '../db.js';
import { config } from '../config.js';
import { register } from './jobs.js';
import { ipOf } from './ratelimit.js';
import * as funnel from './funnel.js';
import { isBot } from '../seo.js';

// Oomba Live (/live, /join) is never counted: guests' visits leave nothing behind (docs/safety.md §12).
const SKIP = /^\/(api|frame|shots|covers|sdk|js|css|fonts|img|health|admin|favicon|robots|manifest|live|join)/;
const BOTS = /bot|crawl|spider|slurp|preview|monitor|uptime|curl|wget|python|node-fetch|headless|lighthouse|render/i;
const AREAS = [[/^\/(play)?$/, 'home'], [/^\/g\//, 'game'], [/^\/play\//, 'play'], [/^\/(build|studio)/, 'build'], [/^\/search/, 'search'],
  [/^\/favorites/, 'favorites'], [/^\/(friends|chat)/, 'friends'], [/^\/u\//, 'profile'], [/^\/me/, 'me'], [/^\/(signup|login)/, 'signup'],
  [/^\/(teach|class|school|classes)\b/, 'school']]; // teacher, class and school pages (lessons and progress live under /teach and /class)
/** A person's browser, not a robot, a link preview or a script (the same rule as visits; the home doors use it too). */
export const isPerson = ua => !!ua && !BOTS.test(String(ua));
/** Is this request a person's click, to count in the funnel (the home doors, /go/<door>; "Who's this for?",
 *  /signup/for/<who>)? Not a prefetch or prerender, and from a browser (every browser says Mozilla/) that isn't a
 *  robot or a link preview. Callers count a GET only, never HEAD (link checkers and scanners send HEAD with
 *  browser-like user agents). */
export function countable(req) {
  const ua = String(req.headers['user-agent'] || '');
  const purpose = String(req.headers['sec-purpose'] || req.headers.purpose || req.headers['x-moz'] || '');
  return /^Mozilla\//.test(ua) && isPerson(ua) && !isBot(ua) && !/prefetch|prerender/i.test(purpose);
}
export const areaOf = path => (AREAS.find(([re]) => re.test(path)) || [null, 'other'])[1];

const salt = () => config.sessionSecret || 'magic-cups';
const visitorHash = (day, ip, ua) => crypto.createHash('sha256').update(`${salt()}|${day}|${ip}|${ua}`).digest('base64url').slice(0, 16);

/** Record one page view (and, if this visitor is new today, one visitor). */
/** funnelSkip: a page load that isn't a new look at the page (the teacher form's own reply, /teachers?sent=1), so it
 *  doesn't add to the funnel's page views. */
export async function recordView(path, ip, ua, day = today(), { funnelSkip = false } = {}) {
  await q.run('INSERT INTO traffic(day, area, views) VALUES (?,?,1) ON CONFLICT(day, area) DO UPDATE SET views=traffic.views+1', day, areaOf(path));
  const step = funnelSkip ? null : funnel.viewStepOf(path);
  if (step) await funnel.bump(step, 1, day);
  const r = await q.run('INSERT INTO visit_seen(day, h) VALUES (?,?) ON CONFLICT DO NOTHING', day, visitorHash(day, ip, ua));
  if (r.changes) await q.run("INSERT INTO traffic(day, area, views) VALUES (?, '_visitors', 1) ON CONFLICT(day, area) DO UPDATE SET views=traffic.views+1", day);
}

/** Express middleware: counts after the response, only for real page views. */
export function countVisits(req, res, next) {
  if (req.method !== 'GET' || SKIP.test(req.path) || !String(req.headers.accept || '').includes('text/html')) return next();
  const ua = String(req.headers['user-agent'] || '');
  if (!isPerson(ua)) return next();
  res.on('finish', async () => {
    if (res.statusCode !== 200 || !String(res.getHeader('content-type') || '').includes('text/html')) return;
    const reply = req.query && (req.query.sent !== undefined || req.query.failed !== undefined);
    try { await recordView(req.path, ipOf(req), ua, today(), { funnelSkip: !!reply }); } catch { /* stats must never break a page */ }
  });
  next();
}

/** Forget visitor hashes older than yesterday. */
export async function pruneVisitors(day = today()) {
  const cut = today(Date.parse(day + 'T00:00:00Z') - 86400e3);
  return (await q.run('DELETE FROM visit_seen WHERE day < ?', cut)).changes;
}
register('prune-visitors', 3600e3, async () => await pruneVisitors());
