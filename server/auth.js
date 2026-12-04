// Sessions, passwords, guests and the kid-safe username rules. Reused from the starter, renamed and tightened.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { uid, now, today, setting, randomFriendCode, qa, txa } from './db.js';
import { config } from './config.js';
import { cleanName, cleanText } from './services/textfilter.js';
import { tEn, tReq } from './i18n/index.js';
import { isOwnOrigin } from './site.js';
export { cleanName, cleanText };

export const BCRYPT_COST = 11;
// Compared against when a username doesn't exist, so a wrong name takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);
export const COOKIE = 'brb_session';
// SESSION_SECRET, else one kept in the settings table (made on first boot). REQUIRE_SESSION_SECRET=1 forbids the fallback.
if (!config.sessionSecret && config.requireSessionSecret) throw new Error('SESSION_SECRET is not set and REQUIRE_SESSION_SECRET=1: refusing to start. See scripts/export-session-secret.js to carry over the current one.');
let SECRET = config.sessionSecret || (await setting('session_secret'));
/** Where the secret came from: 'env', 'database' or 'new' (just made and stored). */
export const secretSource = config.sessionSecret ? 'env' : SECRET ? 'database' : 'new';
if (!SECRET) { SECRET = crypto.randomBytes(32).toString('hex'); await setting('session_secret', SECRET); }
export const secret = () => SECRET;

export const sign = v => crypto.createHmac('sha256', SECRET).update(String(v)).digest('base64url');
const safeEq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const pack = id => `${id}.${sign(id)}`;
const unpack = tok => { if (!tok) return null; const i = tok.lastIndexOf('.'); if (i < 0) return null; const id = tok.slice(0, i); return safeEq(sign(id), tok.slice(i + 1)) ? id : null; };
/** Short-lived signed tokens (frame URLs). */
export function signToken(payload, ttlSec = 30 * 60) { const body = Buffer.from(JSON.stringify({ ...payload, exp: now() + ttlSec * 1000 })).toString('base64url'); return `${body}.${sign(body)}`; }
export function readToken(tok) {
  if (!tok || typeof tok !== 'string') return null; const i = tok.lastIndexOf('.'); if (i < 0) return null;
  const body = tok.slice(0, i); if (!safeEq(sign(body), tok.slice(i + 1))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > now() ? p : null; } catch { return null; }
}

export function parseCookies(req) {
  const out = {}; const h = req.headers.cookie; if (!h) return out;
  h.split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) { try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch { /* bad cookie */ } } });
  return out;
}
function setCookie(res, name, value, maxAgeSec) {
  const secure = config.env === 'production' ? '; Secure' : '';
  res.append('Set-Cookie', `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`);
}

const ANIMALS = ['Fox', 'Panda', 'Otter', 'Koala', 'Tiger', 'Penguin', 'Dolphin', 'Falcon', 'Lynx', 'Yeti', 'Robot', 'Dragon', 'Shark', 'Wolf', 'Comet', 'Rocket'];
export const AVATARS = ['🦊', '🐼', '🦦', '🐨', '🐯', '🐧', '🐬', '🦅', '🐱', '🦖', '🤖', '🐉', '🦈', '🐺', '☄️', '🚀', '🦁', '🐸', '🦄', '👾', '🐙', '🦋', '🐢', '🦉'];
/** A grown-up account's picture: a plain person on a neutral colour, never a kid's animal emoji. */
export const GROWNUP_AVATAR = '👤', GROWNUP_COLOR = '#64748b';
export const COLORS = ['#2f6bff', '#ff5c5c', '#16a34a', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316'];
const pick = a => a[Math.floor(Math.random() * a.length)];
export const friendCode = async () => {
  for (;;) { const c = randomFriendCode(); if (!(await qa.get('SELECT 1 FROM users WHERE friend_code=?', c))) return c; }
};

/** accountType: 'kid' (every player, guest and school account) or 'grownup' (a parent's account: docs/decisions.md
 *  "Paid plans"). Grown-ups get a friend code too, for connections with other grown-ups only (services/friends.js: a
 *  kid's code never finds a grown-up, and a grown-up's never finds a kid). */
export async function createUser(
  { username, password, displayName, role = 'player', isGuest = false, avatar, color, accountType = 'kid' }
) {
  const id = uid(10);
  const hash = password ? bcrypt.hashSync(password, BCRYPT_COST) : null;
  const grownup = accountType === 'grownup' && !isGuest;
  await qa.run('INSERT INTO users(id, username, display_name, password_hash, role, is_guest, avatar, color, friend_code, created_at, last_seen, account_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    id, username, displayName || username, hash, grownup ? 'player' : role, isGuest ? 1 : 0, avatar || (grownup ? GROWNUP_AVATAR : pick(AVATARS)), color || (grownup ? GROWNUP_COLOR : pick(COLORS)), await friendCode(), now(), now(), grownup ? 'grownup' : 'kid');
  return await getUser(id);
}
/** A grown-up account (users.account_type): it can play games, look after a family, build games and connect with other
 *  grown-ups, nothing else (server/routes/family.js). */
export const isGrownup = u => !!u && !u.is_guest && u.account_type === 'grownup';
export async function createGuest() {
  for (let i = 0; i < 40; i++) {
    const animal = pick(ANIMALS), n = Math.floor(100 + Math.random() * 900);
    const username = `${animal}${n}`;
    if (await qa.get('SELECT 1 FROM users WHERE username=?', username)) continue;
    return await createUser({ username, displayName: `Guest ${animal}`, isGuest: true, avatar: AVATARS[ANIMALS.indexOf(animal)] || '🙂' });
  }
  throw new Error('could not create guest');
}
/** Guest -> account upgrade: same user row, so saves, scores, likes and ratings all carry over. */
export async function upgradeGuest(userId, { username, password }) {
  await txa(async () => {
    await qa.run('UPDATE users SET username=?, display_name=?, password_hash=?, is_guest=0 WHERE id=? AND is_guest=1', username, username, bcrypt.hashSync(password, BCRYPT_COST), userId);
  });
  return await getUser(userId);
}
export const getUser = async id => (id ? await qa.get('SELECT * FROM users WHERE id=?', id) : null) || null;
export const getUserByName = async name => (await qa.get('SELECT * FROM users WHERE username=? COLLATE NOCASE', String(name || ''))) || null;
/** The official account (its games are the launch games), and the names it had before: /u/<old name> redirects to it,
 *  and nobody can sign up with one. */
export const OFFICIAL = 'OombaAcademy';
export const OFFICIAL_OLD_NAMES = ['MagicCups', 'MagicCup', 'BRBGaming'];
/** One of the official account's old names (/u/<old name> redirects to its profile: routes/social.js). */
export const isOfficialOldName = name => OFFICIAL_OLD_NAMES.some(o => o.toLowerCase() === String(name || '').toLowerCase());
/** A name nobody can sign up with: an official old name, or a deleted parent-made child's old name, reserved for a while
 *  (reserved_names; services/account-delete.js), so nobody can sign up as that child. Never used for profile
 *  redirects: a reserved name's /u/ page is the normal 404, so it tells nobody the name was a recently deleted account. */
export const isRetiredName = async name => isOfficialOldName(name)
  || !!(await qa.get('SELECT 1 FROM reserved_names WHERE name=? AND until>?', String(name || ''), now()));
// ---- A grown-up's own new username (routes/auth.js "Your name"; docs/decisions.md "Your name for grown-ups").
// Who may is decided by the route (staff, the platform admin, grown-up accounts). Once every USERNAME_EVERY_DAYS; the old
// name is kept from everyone else for USERNAME_HOLD_DAYS (reserved_names), so nobody can take it to pose as them.
export const USERNAME_EVERY_DAYS = 7;
export const USERNAME_HOLD_DAYS = 30;
/** -> { ok: true, username } | { ok: false, code: 'same'|'chars'|'taken'|'tooSoon', error? (from the name rules) } */
export async function changeUsername(u, wanted, { cleanName, t } = {}) {
  const v = String(wanted || '').trim();
  if (!u || u.is_guest) return { ok: false, code: 'chars' };
  if (v === u.username) return { ok: false, code: 'same' };
  const n = cleanName(v, t, { realNames: true });
  if (!n.ok) return { ok: false, code: 'chars', error: n.error };
  // Only the letter case changing (RoxanaG -> roxanag) is their own name, not a taken one.
  const other = await qa.get('SELECT id FROM users WHERE username=? COLLATE NOCASE', v);
  if ((other && other.id !== u.id) || (await isRetiredName(v))) {
    const ownHeld = await qa.get('SELECT 1 FROM audit_log WHERE action=? AND target=? AND details LIKE ?', 'user.username_change', u.id, `%"from":${JSON.stringify(v)}%`);
    if (other || !ownHeld) return { ok: false, code: 'taken' };
  }
  const last = await qa.get('SELECT MAX(created_at) at FROM audit_log WHERE action=? AND target=?', 'user.username_change', u.id);
  if (last && last.at && now() - last.at < USERNAME_EVERY_DAYS * 86400e3) return { ok: false, code: 'tooSoon' };
  const old = u.username;
  await qa.run('UPDATE users SET username=?, display_name=CASE WHEN display_name=? THEN ? ELSE display_name END WHERE id=?', v, old, v, u.id);
  if (old.toLowerCase() !== v.toLowerCase()) await qa.run('INSERT INTO reserved_names(name, until) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET until=excluded.until', old, now() + USERNAME_HOLD_DAYS * 86400e3);
  await qa.run('DELETE FROM reserved_names WHERE name=?', v);
  await qa.run('INSERT INTO audit_log(id, actor_id, action, target, details, created_at) VALUES (?,?,?,?,?,?)', uid(), u.id, 'user.username_change', u.id, JSON.stringify({ from: old, to: v }), now());
  return { ok: true, username: v };
}
export function verifyPassword(user, password) {
  const ok = bcrypt.compareSync(String(password || '').slice(0, 72), (user && user.password_hash) || DUMMY_HASH);
  return !!(user && user.password_hash && ok);
}
/** signOutEverywhere: a changed password ends every session (off for the seed script's idempotent admin reset). */
export async function setPassword(userId, password, { signOutEverywhere = false } = {}) {
  await qa.run('UPDATE users SET password_hash=?, password_short=0 WHERE id=?', bcrypt.hashSync(password, BCRYPT_COST), userId);
  if (signOutEverywhere) await endSessions(userId);
}
/** At sign-in (the only time the password itself is known): staff and the platform admin whose password is shorter than
 *  STAFF_PASSWORD_MIN are asked to choose a longer one until they do (users.password_short, shown by views/layout.js). */
export async function notePasswordLength(u, password) {
  const short = (await longPasswordKind(u)) && String(password || '').length < STAFF_PASSWORD_MIN ? 1 : 0;
  if (short !== (u.password_short || 0)) await qa.run('UPDATE users SET password_short=? WHERE id=?', short, u.id);
}
// The most common passwords: easy to guess, so not allowed.
const COMMON = new Set(['123456', '1234567', '12345678', '123456789', '1234567890', '111111', '000000', '654321', '123123', '121212', '112233', 'password', 'password1', 'passw0rd', 'qwerty', 'qwerty123', 'qwertyuiop', 'abc123', 'abcdef', 'abcd1234', 'letmein', 'welcome', 'iloveyou', 'monkey', 'dragon', 'football', 'baseball', 'soccer', 'princess', 'sunshine', 'superman', 'batman', 'pokemon', 'minecraft', 'fortnite', 'roblox', 'secret', 'master', 'shadow', 'starwars', 'trustno1', 'hello1', 'hello123', 'computer', 'freedom', 'whatever', 'asdfgh', 'zxcvbn', 'aaaaaa', 'gaming', 'brbgaming', 'magiccup', 'magiccups', 'magic123', 'oomba123', 'oombaacademy', 'academy']);
/** -> null when fine, otherwise a kid-friendly message (in the language of t). */
export function checkPassword(p, username = '', t = tEn) {
  p = String(p || '');
  if (p.length < 6) return t('auth.password.short');
  if (p.length > 72) return t('auth.password.long');
  const low = p.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(p)) return t('auth.password.easy');
  if (username && low.includes(String(username).toLowerCase())) return t('auth.password.name');
  return null;
}

// How long a sign-in lasts, by account type (see docs/decisions.md). idle: signed out after this long without activity
// (0 = no idle limit); max: signed out this long after signing in, whatever happens.
//   student   school accounts of students (shared classroom devices)              1 hour idle, 10 hours at most
//   staff     teachers and admins of any school, and the platform admin            12 hours idle, 7 days at most
//   grownup   grown-up (parent) accounts: like staff, they can change a plan       12 hours idle, 7 days at most
//   standard  own accounts and guests                                              60 days
export const SESSION_RULES = {
  student: { idle: 3600e3, max: 10 * 3600e3 },
  staff: { idle: 12 * 3600e3, max: 7 * 86400e3 },
  grownup: { idle: 12 * 3600e3, max: 7 * 86400e3 },
  standard: { idle: 0, max: 60 * 86400e3 },
};
/** Activity is written to a session at most this often, so most requests don't write to the database. */
export const ACTIVITY_EVERY = 60e3;
// Calls a game page makes on its own (a game can save, score or keep playing with nobody at the keyboard). They keep a
// sign-in awake only when the play page marks them X-Brb-Active: the player pressed or tapped something lately.
const PASSIVE = /^\/api\/(games\/[^/]+\/(play|heartbeat|leave|save|score)|progress\/[^/]+\/[^/]+\/game)$/;
/** Whether a request counts as activity for the idle limits, decided here rather than left to the page: opening a page
 *  and requests that change something. Background reads (fetch, polling), anything marked X-Brb-Background and the
 *  passive game calls above don't, so a page or game left open still times out. */
export function isActivity(req) {
  const h = req.headers;
  if (h['x-brb-background'] === '1') return false;
  // Browsers say what a GET is for: only a page opened in the tab counts (not a fetch, an image or the game frame).
  // Without those headers (old browsers) a non-API page counts.
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (h['sec-fetch-dest']) return h['sec-fetch-dest'] === 'document';
    if (h['sec-fetch-mode']) return h['sec-fetch-mode'] === 'navigate';
    return !req.path.startsWith('/api/');
  }
  return !PASSIVE.test(req.path) || h['x-brb-active'] === '1';
}
/** 'student' | 'staff' | 'grownup' | 'standard' (the rows of SESSION_RULES). Staff is the same test as
 *  services/schools.js isStaff, written out here because that module imports this one. */
export async function accountKind(u) {
  if (!u || u.is_guest) return 'standard';
  if (u.account_type === 'grownup') return 'grownup';
  if (u.role === 'admin' || (await qa.get("SELECT 1 FROM school_members WHERE user_id=? AND status='active' AND role!='student'", u.id))) return 'staff';
  return u.managed_school ? 'student' : 'standard';
}
/** School students' passwords are looked after by their teacher, and guests have none. */
export const canChangePassword = async u => !!u && !u.is_guest && (await accountKind(u)) !== 'student';
/** Staff and the platform admin can see children's data, and grown-ups look after a family, so their new passwords are
 *  longer. */
export const STAFF_PASSWORD_MIN = 12;
/** A new staff account's password (the teacher sign-ups): the staff length, the rules every password has, and on top
 *  of them nothing that is only digits, one short piece said again and again ("abcabcabcabc"), or easy passwords put
 *  end to end ("passwordpassword", "qwerty123456"). These accounts hold students' roster names and login cards.
 *  -> an error message, or null. short: the caller's own "too short" message. */
export function checkStaffPassword(p, username = '', t = tEn, short = null) {
  p = String(p || '');
  if (p.length < STAFF_PASSWORD_MIN) return short || t('me.password.staffShort', { n: p.length, min: STAFF_PASSWORD_MIN });
  const basic = checkPassword(p, username, t);
  if (basic) return basic;
  const low = p.toLowerCase();
  const easy = /^\d+$/.test(p) || /^(.{1,6})\1+$/.test(low) || madeOfCommon(low);
  return easy ? t('auth.password.easy') : null;
}
/** Is this text nothing but easy passwords (and runs of digits) end to end? */
function madeOfCommon(low) {
  const ok = new Array(low.length + 1).fill(false); ok[0] = true;
  for (let i = 0; i < low.length; i++) {
    if (!ok[i]) continue;
    if (/\d/.test(low[i])) ok[i + 1] = true;
    for (const w of COMMON) if (low.startsWith(w, i)) ok[i + w.length] = true;
  }
  return ok[low.length];
}
/** Accounts whose passwords must be at least STAFF_PASSWORD_MIN characters. */
export const longPasswordKind = async u => ['staff', 'grownup'].includes(await accountKind(u));

// The cookie outlives its session by a day, so a device that comes back to an ended sign-in (even the next morning) is
// told so, and the next person to sign in there isn't sent to the last one's page.
const COOKIE_GRACE = 86400;
/** How a sign-in happened, for the admin's user analytics (sign_ins.method). */
export const SIGN_IN_METHODS = ['password', 'google', 'switch', 'signup'];
/** A real account was used on this UTC day (user_days: "days active" and DAU / WAU / MAU on the admin pages). */
export const noteActiveDay = async (userId, t = now()) => await qa.run('INSERT OR IGNORE INTO user_days(user_id, day) VALUES (?,?)', userId, today(t));
/** via: 'switch' for a sign-in a grown-up's Switch started (routes/family.js; req.sessionVia), else nothing. method: how
 *  they signed in (SIGN_IN_METHODS; default 'password'). Every real account's sign-in is noted for the admin's analytics
 *  (users.last_login_at, one sign_ins row with the method only: no IP, no browser); guests' never are. */
// Told after an account's first sign-in ever, and after every sign-in (services/team.js sends new people the team's
// welcome message: fn(user, { teacherWay }), teacherWay: the account was made on its way from a teacher door).
const firstSignInListeners = [], signInListeners = [];
export function onFirstSignIn(fn) { firstSignInListeners.push(fn); }
export function onSignIn(fn) { signInListeners.push(fn); }
// "I'm a teacher" (/signup/for/teacher) or a "Set up my school" request sent signed out remembers, on this browser only,
// that whoever signs up here next is probably a teacher: one functional cookie ('1', nothing about who), read and cleared
// by the sign-up routes, so a teacher whose account starts out looking like a kid's never gets the kids' welcome.
export const TEACHER_WAY = 'brb_teacher';
export const TEACHER_WAY_DAYS = 30;
export const noteTeacherWay = res => setCookie(res, TEACHER_WAY, '1', TEACHER_WAY_DAYS * 86400);
export const cameTeacherWay = req => parseCookies(req)[TEACHER_WAY] === '1';
export function clearTeacherWay(req, res) { if (cameTeacherWay(req)) setCookie(res, TEACHER_WAY, '', 0); }
export async function startSession(
  res,
  userId,
  ua = '',
  { via = null, method = 'password', teacherWay = false } = {}
) {
  const id = uid(32); const t = now(); const u = await getUser(userId); const { max } = SESSION_RULES[await accountKind(u)];
  const first = !!u && !u.is_guest && !u.last_login_at;
  await qa.run('INSERT INTO sessions(id, user_id, created_at, expires_at, ua, last_active, via) VALUES (?,?,?,?,?,?,?)', id, userId, t, t + max, String(ua).slice(0, 200), t, via === 'switch' ? 'switch' : null);
  if (u && !u.is_guest) {
    await qa.run('UPDATE users SET last_login_at=? WHERE id=?', t, userId);
    await qa.run('INSERT INTO sign_ins(user_id, at, method) VALUES (?,?,?)', userId, t, via === 'switch' ? 'switch' : SIGN_IN_METHODS.includes(method) ? method : 'password');
    await noteActiveDay(userId, t);
  }
  if (first) for (const fn of firstSignInListeners) { try { await fn(await getUser(userId), { teacherWay: !!teacherWay }); } catch { /* a welcome never blocks signing in */ } }
  else if (u && !u.is_guest) for (const fn of signInListeners) { try { await fn(await getUser(userId)); } catch { /* nor here */ } }
  setCookie(res, COOKIE, pack(id), Math.floor(max / 1000) + COOKIE_GRACE);
  return id;
}
// Set when a sign-in ends on its own (timed out, or ended from another device): who was signed in on this device ('-'
// when that session was already swept). Signing in as someone else then ignores the old page's ?next= (routes/auth.js).
const ENDED = 'brb_ended';
/** -> the id of who was signed in here when a sign-in ended, '' if unknown, null if no sign-in ended here. */
export function endedUser(req) {
  const v = req.sessionEnded ? req.endedUser : unpack(parseCookies(req)[ENDED]);
  return v === null || v === undefined ? null : v === '-' ? '' : v;
}
export function clearEnded(req, res) { if (req.sessionEnded || parseCookies(req)[ENDED]) setCookie(res, ENDED, '', 0); }
// Told when sessions end here (sign out, sign out everywhere, a password change), so open live streams can close at once
// (builder/live.js). Sessions deleted elsewhere (a ban, a school removal, an account merge) are noticed by the stream's
// own 15-second check instead.
const endedListeners = [];
/** fn({ sessionId }) after one session ended, or fn({ userId, except }) after all of a user's sessions (but except). */
export function onSessionsEnded(fn) { endedListeners.push(fn); }
function sessionsEnded(what) { for (const fn of endedListeners) { try { fn(what); } catch { /* a listener never stops a sign-out */ } } }
export async function endSession(req, res) {
  const id = unpack(parseCookies(req)[COOKIE]);
  if (id) await qa.run('DELETE FROM sessions WHERE id=?', id);
  setCookie(res, COOKIE, '', 0);
  if (id) sessionsEnded({ sessionId: id });
}
/** End someone's sessions on every device, or all but one (except: a session id). -> how many ended. They are marked
 *  ended rather than deleted, so a device that comes back to one still knows whose it was (see ENDED). */
export async function endSessions(userId, { except = null } = {}) {
  const t = now();
  const n = (except ? await qa.run('UPDATE sessions SET expires_at=? WHERE user_id=? AND expires_at>? AND id!=?', t, userId, t, except)
    : await qa.run('UPDATE sessions SET expires_at=? WHERE user_id=? AND expires_at>?', t, userId, t)).changes;
  sessionsEnded({ userId, except });
  return n;
}
/** A session row and its user when the sign-in still counts: not ended, not past its idle limit or its maximum length,
 *  and the user is not banned. -> { s, u } or { s } (s: the row, if any). */
async function liveSession(id, t) {
  const s = await qa.get('SELECT * FROM sessions WHERE id=?', id);
  const u = s && s.expires_at > t ? await getUser(s.user_id) : null;
  const rule = u && SESSION_RULES[await accountKind(u)];
  return u && !u.banned && !(rule.idle && t - (s.last_active || s.created_at) > rule.idle) && t - s.created_at <= rule.max ? { s, u } : { s };
}
/** The user signed in with a session id, by the same rules as every request (sessionMiddleware), or null. Read-only:
 *  it never ends a session or counts as activity (builder/live.js re-checks open streams with it). */
export async function sessionUser(id) { return id ? (await liveSession(id, now())).u || null : null; }
/** The sign-in a request's cookie names, by the same rules as every request. Read-only (no cookie, no activity):
 *  sessionMiddleware uses it, and so does the live speech to text socket (services/stt-live.js), which has no response
 *  to set cookies on. -> { id, s, u }: the session id (null without a valid cookie), its row, and the user if it counts. */
export async function userFromRequest(req, t = now()) {
  const id = unpack(parseCookies(req)[COOKIE]);
  return id ? { id, ...(await liveSession(id, t)) } : { id: null, s: null, u: null };
}
let lastSweep = 0;
export async function sessionMiddleware(req, res, next) {
  const t = now();
  // Ended sessions are kept a day (as long as their cookie), then swept.
  if (t - lastSweep > 3600e3) { lastSweep = t; await qa.run('DELETE FROM sessions WHERE expires_at<?', t - COOKIE_GRACE * 1000); }
  req.user = null; req.sessionId = null; req.sessionEnded = false; req.endedDevice = null; req.sessionVia = null; req.madeCardOk = false;
  const { id, s, u } = await userFromRequest(req, t);
  if (id) {
    if (u) {
      req.user = u; req.sessionId = id; req.sessionVia = s.via || null; req.madeCardOk = !!s.made_card_ok;
      if (t - s.last_active > ACTIVITY_EVERY && isActivity(req)) await qa.run('UPDATE sessions SET last_active=? WHERE id=?', t, id);
      if (t - u.last_seen > 60e3) {
        await qa.run('UPDATE users SET last_seen=? WHERE id=?', t, u.id);
        if (!u.is_guest && today(t) !== today(u.last_seen)) await noteActiveDay(u.id, t);   // the first visit of a UTC day
      }
    } else {
      // Timed out, or ended from another device: signed out from here on, and pages can say so (once: the cookie goes).
      if (s) await qa.run('DELETE FROM sessions WHERE id=?', id);
      setCookie(res, COOKIE, '', 0);
      req.sessionEnded = true; req.endedUser = s ? s.user_id : '-';
      // (a class's shared-device sign-in, services/homeroom-signin.js: which class, so its desk can go back to /hr)
      req.endedDevice = (s && s.class_device) || null;
      setCookie(res, ENDED, pack(req.endedUser), 86400);
    }
  }
  next();
}
const isApi = req => req.originalUrl.startsWith('/api/');
/** The sign-in page, coming back here afterwards; signedout=1 when a session just ended, so it can say so. */
const signInAgain = req => `/login?next=${encodeURIComponent(req.originalUrl)}${req.sessionEnded ? '&signedout=1' : ''}`;
/** The 401 reply: "you were signed out" (signedOut: true, so pages can keep what was typed) when a session just ended. */
const signedOutReply = (req, key) => (req.sessionEnded ? { error: tReq(req)('errors.api.signedOut'), signedOut: true } : { error: tReq(req)(key) });
export function requireUser(req, res, next) {
  if (req.user) return next();
  if (isApi(req)) return res.status(401).json(signedOutReply(req, 'errors.api.signInFirst'));
  res.redirect(signInAgain(req));
}
/** A real (non-guest) kid account: the Builder, Studio, friends and chat. Grown-ups get a 404, like a page that isn't
 *  there (server/routes/family.js also turns them away from everything they don't need, before any route). */
export function requireAccount(req, res, next) {
  if (isGrownup(req.user)) return isApi(req) ? res.status(404).json({ error: tReq(req)('errors.api.notFound') }) : res.status(404).send('Not found');
  if (req.user && !req.user.is_guest) return next();
  if (isApi(req)) return req.user ? res.status(403).json({ error: tReq(req)('errors.api.needAccount') }) : res.status(401).json(signedOutReply(req, 'errors.api.needAccount'));
  res.redirect(req.sessionEnded ? signInAgain(req) : '/signup?next=' + encodeURIComponent(req.originalUrl));
}
/** A real account that may build: a kid's or a grown-up's (never a guest). The Builder, the Studio and the friend-code
 *  APIs (a grown-up's are connections with other grown-ups); chat, profiles and the /friends page stay requireAccount. */
export function requireBuilder(req, res, next) {
  if (req.user && !req.user.is_guest) return next();
  if (isApi(req)) return req.user ? res.status(403).json({ error: tReq(req)('errors.api.needAccount') }) : res.status(401).json(signedOutReply(req, 'errors.api.needAccount'));
  res.redirect(req.sessionEnded ? signInAgain(req) : '/signup?next=' + encodeURIComponent(req.originalUrl));
}
/** Any real account, grown-ups too (signing out everywhere, changing the password). */
export function requireAnyAccount(req, res, next) {
  if (req.user && !req.user.is_guest) return next();
  if (isApi(req)) return req.user ? res.status(403).json({ error: tReq(req)('errors.api.needAccount') }) : res.status(401).json(signedOutReply(req, 'errors.api.needAccount'));
  res.redirect(req.sessionEnded ? signInAgain(req) : '/login?next=' + encodeURIComponent(req.originalUrl));
}
export function requireAdmin(req, res, next) {
  if (req.user && req.user.role === 'admin') return next();
  if (isApi(req)) return res.status(404).json({ error: tReq(req)('errors.api.notFound') });
  res.status(404).send('Not found');
}
export function csrfCheck(req, res, next) {
  // Same-origin check for state-changing requests: browsers send Sec-Fetch-Site (and Origin); non-browser clients send neither.
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const site = req.headers['sec-fetch-site'];
    const blocked = () => res.status(403).json({ error: tReq(req)('errors.api.crossSite') });
    if (site && site !== 'same-origin' && site !== 'none') return blocked();
    const origin = req.headers.origin;
    if (!site && origin && origin !== 'null') {
      if (!isOwnOrigin(req, origin)) return blocked();
    }
  }
  next();
}
export function publicUser(u) {
  if (!u) return null;
  return { id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar, color: u.color, isGuest: !!u.is_guest, role: u.role, lang: u.lang || '' };
}
/** The domain move (routes/handoff.js): the same session, now also on this host, for as long as it has left. */
export function attachSession(res, sessionId, expiresAt) {
  setCookie(res, COOKIE, pack(sessionId), Math.max(0, Math.floor((expiresAt - now()) / 1000)) + COOKIE_GRACE);
}
