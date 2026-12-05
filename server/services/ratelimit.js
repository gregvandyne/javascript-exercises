// Fixed-window rate limits. Two kinds:
// - In memory (allow/count/clear, rateLimit): per instance, reset by a deploy. Everything that only slows a flood
//   (the API's per-route limits, socket limits) stays here.
// - Shared (sharedAllow/sharedCount/sharedClear/sharedTry): the limits that matter for security, in the database's
//   rate_buckets table, so they hold across instances and deploys (docs/plans/zero-downtime-deploys.md section 3,
//   item 5; docs/decisions.md "Zero-downtime deploys: several instances (5 Dec 2026)"): the sign-in lockout per
//   username, the per-address sign-in limits, wrong current passwords (password change, re-auth, the
//   family switch), wrong picture passwords per class code, sign-ups per address, and new guest accounts per address.
//   Each call is one atomic statement (an upsert with RETURNING), so tries at once on any instance are counted
//   exactly. On Postgres the table is UNLOGGED (not in WAL or replicas; emptied by a crash, which only forgets limits);
//   on SQLite an ordinary table. Keys are bucket names (an address, a username in lower case, an account id), never
//   anything a person wrote; rows go once their window has passed (the rate-buckets-prune job).
import { tReq } from '../i18n/index.js';
import { q, now } from '../db.js';
import { register } from './jobs.js';
const buckets = new Map();
export function allow(key, max, windowMs) {
  const t = Date.now(); let b = buckets.get(key);
  if (!b || b.reset < t) { b = { n: 0, reset: t + windowMs }; buckets.set(key, b); }
  b.n++; return b.n <= max;
}
/** Current count in a window without incrementing it (for "check, then only penalise failures" flows; the security
 *  ones, whose check awaits, use sharedTry). */
export function count(key) { const b = buckets.get(key); return b && b.reset > Date.now() ? b.n : 0; }
/** Forget a bucket (e.g. a teacher reset a locked-out child's password). */
export const clear = key => { buckets.delete(key); };
/** The bucket of failed sign-ins for one username (routes/auth.js counts it; a password reset clears it). */
export const loginLockKey = username => `login-user:${String(username || '').trim().toLowerCase().slice(0, 64)}`;
/** Sign-up limits, per address (never per session: a guest cookie is free). Only accounts actually made count toward the
 *  30 an hour, so a class fixing typos and taken names isn't locked out; 2000 tries an hour stops a flood. Shared by the
 *  kid sign-up, the grown-up sign-up and parent-made child accounts (services/family.js). */
export const SIGNUP = { perHour: 30, triesPerHour: 2000 };
/** New guest accounts per address per hour (a whole school of guests playing at once fits). */
export const GUESTS_PER_IP_HOUR = 500;
/**
 * The client address for limits. req.ip is the socket address when `trust proxy` is off (direct, unspoofable) or the
 * real client IP behind a configured proxy. Some proxies (e.g. Azure App Service) add a port ("1.2.3.4:5678"), which
 * would give every connection its own bucket, so the port is dropped.
 */
export function ipOf(req) {
  const ip = String(req.ip || req.socket?.remoteAddress || 'anon');
  const v4 = ip.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/); if (v4) return v4[1];
  const v6 = ip.match(/^\[([0-9a-f:.]+)\](?::\d+)?$/i); if (v6) return v6[1];
  return ip;
}
/**
 * Express middleware: limit per user (or IP) per route name. msgKey: an i18n key for the kid-friendly "slow down" message.
 * byIp: always key on the address, never the session (for sign-in and sign-up, where fresh guest cookies are free).
 */
export function rateLimit(name, max, windowMs, msgKey = 'errors.api.slowDown', { byIp = false } = {}) {
  return (req, res, next) => {
    const who = req.user && !byIp ? req.user.id : ipOf(req);
    if (allow(`${name}:${who}`, max, windowMs)) return next();
    res.status(429).json({ error: tReq(req)(msgKey) });
  };
}
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (b.reset < t) buckets.delete(k); }, 60e3).unref();

// ---------------------------------------------------------------- shared (the security limits; see the header)
// One statement: a new bucket, or the window passed (start again at 1), or one more. RETURNING says the count now.
const BUMP = `INSERT INTO rate_buckets(key, n, reset_at) VALUES (?, 1, ?)
  ON CONFLICT(key) DO UPDATE SET
    n = CASE WHEN rate_buckets.reset_at < ? THEN 1 ELSE rate_buckets.n + 1 END,
    reset_at = CASE WHEN rate_buckets.reset_at < ? THEN excluded.reset_at ELSE rate_buckets.reset_at END
  RETURNING n`;
// Tests: a _reset() not awaited still comes before the next shared call.
let resetting = null;
const bump = async (key, windowMs, t = now()) => { if (resetting) await resetting; return (await q.get(BUMP, key, t + windowMs, t, t)).n; };
/** One more try on a shared bucket. -> true while within max (the try is counted either way, like allow()). */
export async function sharedAllow(key, max, windowMs) { return (await bump(key, windowMs)) <= max; }
/** The count in a shared bucket's window (tries being checked, sharedTry, included), without adding one. */
export async function sharedCount(key) {
  if (resetting) await resetting;
  return (await q.get('SELECT n FROM rate_buckets WHERE key = ? AND reset_at >= ?', key, now()))?.n || 0;
}
/** Forget a shared bucket (a teacher reset a locked-out child's password). */
export async function sharedClear(key) { if (resetting) await resetting; await q.run('DELETE FROM rate_buckets WHERE key = ?', key); }
/**
 * A check-then-count flow (a password checked, then a wrong one counted), on every instance at once. Each key's try is
 * counted first, in the bucket itself (the atomic bump says its place), so tries at once each see one more, exactly as
 * when they came one by one, and a check that awaits can't let them all pass the same count.
 * limits: [[key, max, windowMs], ...] (an empty key is skipped). -> { over, fail(), release() }:
 *   over: some key was already at its limit before this try (the try is then given back: refused tries add nothing);
 *   fail(): the try was wrong: it stays counted (the failure);
 *   release(): it was right, or ended before the check (a missing field, a rule): given back, before the answer goes
 *   out (a quick next try then never sees it). Only the first of the two
 *   calls does anything, so release() can sit in a finally.
 * A process that dies mid-check leaves its try counted until the window ends (it errs on the side of the limit).
 */
export async function sharedTry(limits) {
  const held = [];
  for (const [key, max, windowMs] of limits) { if (key) held.push({ key, max, place: await bump(key, windowMs) }); }
  let done = false;
  const out = {
    over: held.some(h => h.place - 1 >= h.max),
    async fail() { done = true; },
    async release() {
      if (done) return; done = true;
      for (const h of held) await q.run('UPDATE rate_buckets SET n = n - 1 WHERE key = ? AND n > 0', h.key);
    },
  };
  if (out.over) await out.release();
  return out;
}
/** Rows whose window has passed (a scheduled job; one instance runs it). */
export async function pruneShared(t = now()) { return (await q.run('DELETE FROM rate_buckets WHERE reset_at < ?', t)).changes; }
register('rate-buckets-prune', 10 * 60e3, pruneShared);

/** Tests: forget every bucket, the shared ones too. The shared calls wait for it, so a reset not awaited still comes
 *  first. */
export const _reset = () => {
  buckets.clear();
  const wipe = async () => { try { await q.run('DELETE FROM rate_buckets'); } catch { /* closing */ } };
  const r = resetting = wipe().finally(() => { if (resetting === r) resetting = null; });
  return r;
};
