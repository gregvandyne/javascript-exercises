// The Oomba team inbox (docs/decisions.md "Admin messages: the Oomba team inbox"). Team messages live in the same
// chat_messages table as friends' chat, as one thread between a person and the official account (OFFICIAL), so they show
// in the same inbox, badge and thread page, shown as "Oomba team" with a verified tick. Nobody signs in as the official
// account: platform admins write as the team (chat_messages.sent_by says which admin), automatic notices have no sender.
//
// Kinds of team message (chat_messages.kind):
//   team      an admin's own words to one person (body = the text, never translated)
//   notice    an automatic notice, e.g. a review result (body = JSON { k, title, slug, reason, note }; shown in the reader's language)
//   announce  one copy of an announcement (body = JSON { id, text }; announcements has the row)
//   copy      a copy for a child's grown-up of a team message to, or a reply from, that child (body = JSON { child, name, dir, text })
//   text/quick  a person's reply to the team
//
// Children (the safety rule): kids' chat is between kid friends only and an adult never chats with a child
// (services/friends.js samePair, services/chat.js canChat). The one exception is the Oomba team (platform admins: the
// owner's trusted staff, owner's decision November 2026), which may message any kid account. Safeguards: every team
// message to a child, and every reply from the child, is in the audit log with its text; when the child has a linked
// family grown-up or (for school students) school admins, each one gets a copy at once in their team thread; the child
// can report a team message; and the admin page shows whether a child's thread is copied to anyone.
// A child's reply goes through the same filters, pause and rate limits as friends' chat; every team message to a child
// is in the audit log with its text.
import crypto from 'node:crypto';
import { uid, now, audit, setting, qa, txa } from '../db.js';
import { getUser, getUserByName, createUser, OFFICIAL, accountKind, onFirstSignIn, onSignIn } from '../auth.js';
import { onStaffJoin } from './schools.js';
import { onRequestDone } from './school-requests.js';
import { BRAND } from '../views/brand.js';
import { tEn } from '../i18n/index.js';
import { cleanBody as cleanLine, checkText, quickText, pausedUntil, RATE_MAX, RATE_WINDOW, QUICK_IDS, QUICK_EMOJI } from './chat.js';
import { hasProfanity } from './textfilter.js';
import { alert as adminAlert } from './admin-alerts.js';

export const MAX_TEAM_LEN = 1000;          // an admin's message, a grown-up's reply
export const TEAM_DAILY_REPLIES = 40;      // replies a person may send the team per day
export const ANNOUNCE_GAP_MS = 10 * 60e3;  // at most one announcement every 10 minutes (whole site)
export const ANNOUNCE_DAILY = 5;           // and 5 a day (whole site)
export const AUDIENCES = ['all', 'kids', 'grownups', 'staff', 'school'];
export const TEAM_KINDS = ['team', 'notice', 'announce', 'copy'];

/** The official account the team writes as (made here if the seed hasn't run, e.g. in tests). */
export async function teamUser() {
  const u = await getUserByName(OFFICIAL);
  if (u) return u;
  return await createUser({ username: OFFICIAL, password: crypto.randomBytes(24).toString('hex'), displayName: BRAND, avatar: '🎮', color: '#66C792' });
}
export const isTeamName = name => String(name || '').toLowerCase() === OFFICIAL.toLowerCase();

/** A child, for this rule: a kid account (not a grown-up, not school staff, not a platform admin). */
export async function isChild(u) {
  if (!u || u.is_guest) return false;
  if (u.account_type === 'grownup' || u.role === 'admin') return false;
  return (await accountKind(u)) !== 'staff';
}
/** The grown-ups who see a child's team thread: the family grown-up they are linked to (a confirmed link), and for a
 *  school student the active admins of their school. Never a banned account. */
export async function guardiansOf(child) {
  if (!child) return [];
  const rows = await qa.all(`SELECT f.owner_id AS id FROM families f JOIN family_children fc ON fc.family_id=f.id
      WHERE fc.child_id=? AND fc.status='linked' AND fc.unlinked_at IS NULL
    UNION SELECT a.user_id AS id FROM school_members s JOIN school_members a ON a.school_id=s.school_id
      WHERE s.user_id=? AND s.status='active' AND s.role='student' AND a.role='admin' AND a.status='active'`, child.id, child.id);
  return (await Promise.all(rows.map(async r => await getUser(r.id)))).filter(g => g && !g.banned && !g.is_guest && g.id !== child.id);
}

/** A team message or a grown-up's reply keeps its line breaks and blank lines (paragraphs, bullet lines), at most one
 *  blank line in a row; each line is cleaned like chat (control and direction characters out, spaces collapsed). */
export const cleanBody = s => String(s ?? '').replace(/\r\n?/g, '\n').split('\n').map(cleanLine).join('\n')
  .replace(/\n{3,}/g, '\n\n').trim();

const insert = async (from, to, kind, body, sentBy = null, at = now()) => {
  const id = uid(14);
  await qa.run('INSERT INTO chat_messages(id, from_id, to_id, body, kind, status, created_at, sent_by) VALUES (?,?,?,?,?,?,?,?)', id, from, to, body, kind, 'ok', at, sentBy);
  return id;
};
const copyTo = async (guardians, child, dir, text, sentBy, { seen = false } = {}) => {
  const team = await teamUser();
  for (const g of guardians) {
    const id = await insert(team.id, g.id, 'copy', JSON.stringify({ child: child.id, name: child.display_name, dir, text }), sentBy);
    // seen: kept in the grown-up's team thread as always, but not counted as new (the automatic welcome: a teacher who
    // makes 25 login cards would otherwise see "9+" on Me, and wonder whether students are writing to them)
    if (seen) await qa.run('UPDATE chat_messages SET read_at=? WHERE id=?', now(), id);
  }
};
const fail = (code, error) => ({ ok: false, code, error });

/** Has the team ever written to this person? (Replies are only for a thread the team started.) */
const teamWrote = async (userId, team) => {
  if (team === undefined)
    team = await teamUser();

  return !!(await qa.get('SELECT 1 FROM chat_messages WHERE from_id=? AND to_id=? LIMIT 1', team.id, userId));
};

/** May an admin send this person a direct message? -> { ok, child, guardians, code, error } (English: admin pages). */
export async function canMessage(user) {
  if (!user) return fail('missing', 'User not found.');
  if (user.is_guest) return fail('guest', 'Guests have no inbox.');
  if (user.username === OFFICIAL) return fail('self', 'That is the team account itself.');
  if (user.banned) return fail('banned', 'This account is banned.');
  const child = await isChild(user);
  const guardians = child ? await guardiansOf(user) : [];
  return { ok: true, child, guardians };
}

/** An admin writes to one person, as the Oomba team. A child's message is copied to their grown-ups and audited with its text. */
export async function sendDirect(admin, user, text) {
  if (!admin || admin.role !== 'admin') return fail('admin', 'Admins only.');
  const c = await canMessage(user); if (!c.ok) return c;
  const body = cleanBody(text);
  if (!body) return fail('empty', 'Write a message first.');
  if (body.length > MAX_TEAM_LEN) return fail('long', `Keep it under ${MAX_TEAM_LEN} characters.`);
  const team = await teamUser();
  let id = '';
  await txa(async () => {
    id = await insert(team.id, user.id, 'team', body, admin.id);
    if (c.child) await copyTo(c.guardians, user, 'to', body, admin.id);
  });
  await audit(admin.id, 'admin.message', user.id, c.child ? { message: id, child: true, copiedTo: c.guardians.map(g => g.id), text: body.slice(0, 500) } : { message: id });
  return { ok: true, id, copiedTo: c.guardians };
}

/** An automatic notice (e.g. a review result). notice: { k, title, slug, reason, note }. Not copied (it is about the
 *  person's own game, the same words the Studio shows). */
export async function notify(userId, notice) {
  const u = await getUser(userId);
  if (!u || u.is_guest || u.username === OFFICIAL) return null;
  return await insert((await teamUser()).id, u.id, 'notice', JSON.stringify(notice));
}

// ---------------------------------------------------------------- replies
/** May this person write to the team now? -> { ok, code, reason } in their language (t). */
export async function canReply(me, t = tEn) {
  const no = code => ({ ok: false, code, reason: t(`team.cant.${code}`) });
  if (!me || me.is_guest) return no('guest');
  if (me.banned) return no('banned');
  if (me.username === OFFICIAL) return no('guest');
  if (!(await teamWrote(me.id))) return no('notYet');
  return { ok: true, code: 'ok', reason: '' };
}

/** A person replies to the team. kind: 'text' | 'quick' (quick phrases for kids). */
export async function reply(me, { kind = 'text', body = '' } = {}, t = tEn) {
  me = me && (await getUser(me.id));
  const c = await canReply(me, t);
  if (!c.ok) return { ok: false, code: c.code, error: c.reason };
  if (!['text', 'quick'].includes(kind)) return { ok: false, code: 'kind', error: t('chat.errors.kind') };
  const team = await teamUser();
  const at = now();
  const recent = (await qa.get('SELECT COUNT(*) n FROM chat_messages WHERE from_id=? AND created_at>?', me.id, at - RATE_WINDOW)).n;
  if (recent >= RATE_MAX) return { ok: false, code: 'rate', error: t('chat.errors.rate') };
  const dayStart = Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth(), new Date(at).getUTCDate());
  if ((await qa.get('SELECT COUNT(*) n FROM chat_messages WHERE from_id=? AND to_id=? AND created_at>=?', me.id, team.id, dayStart)).n >= TEAM_DAILY_REPLIES) return { ok: false, code: 'daily', error: t('chat.errors.daily') };
  const child = await isChild(me);
  let text;
  if (kind === 'quick') {
    text = QUICK_IDS.includes(String(body)) || QUICK_EMOJI.includes(String(body)) ? String(body) : null;
    if (!text) return { ok: false, code: 'quick', error: t('chat.errors.quick') };
  } else if (child) {
    // The same filters as friends' chat (bad words, phone numbers, addresses, links...) and the same pause.
    const p = await pausedUntil(me.id);
    if (p) return { ok: false, code: 'paused', paused: true, until: p, error: t('chat.paused', { minutes: Math.max(1, Math.ceil((p - at) / 60e3)) }) };
    const r = checkText(body, t);
    if (!r.ok) return r;
    text = r.value;
  } else {
    text = cleanBody(body);
    if (!text) return { ok: false, code: 'empty', error: t('chat.errors.empty') };
    if (text.length > MAX_TEAM_LEN) return { ok: false, code: 'long', error: t('chat.errors.long', { max: MAX_TEAM_LEN }) };
    if (hasProfanity(text)) return { ok: false, code: 'words', error: t('chat.blocked.words') };
  }
  let id = '';
  await txa(async () => {
    id = await insert(me.id, team.id, kind, text, null, at);
    if (child) await copyTo(await guardiansOf(me), me, 'from', kind === 'quick' ? quickText(text) : text, null);
  });
  if (child) await audit(me.id, 'team.reply.child', me.id, { message: id, text: (kind === 'quick' ? quickText(text) : text).slice(0, 500) });
  await adminAlert('message', { ref: me.id });   // who wrote, never the text (services/admin-alerts.js); never throws
  return { ok: true, id, message: await qa.get('SELECT * FROM chat_messages WHERE id=?', id) };
}

// ---------------------------------------------------------------- the person's side
/** The team row for a person's inbox, or null when the team never wrote. */
export async function inboxRow(me, t = tEn, present) {
  const team = await teamUser();
  if (!me || me.id === team.id) return null;
  const last = await qa.get(`SELECT * FROM chat_messages m WHERE ((m.from_id=? AND m.to_id=?) OR (m.from_id=? AND m.to_id=?)) AND m.status='ok' ORDER BY m.created_at DESC, m.id DESC LIMIT 1`, team.id, me.id, me.id, team.id);
  if (!last) return null;
  const unread = (await qa.get("SELECT COUNT(*) n FROM chat_messages WHERE from_id=? AND to_id=? AND read_at IS NULL AND status='ok'", team.id, me.id)).n;
  const shown = await present(last, me, t);
  const preview = last.from_id === me.id ? t('chat.inbox.you', { text: shown.body }) : shown.body;
  return { id: team.id, username: team.username, displayName: t('team.name'), avatar: team.avatar, color: team.color, photo_at: 0, photo: '', chatOn: true, team: true, last: last.created_at, preview: preview.slice(0, 140), unread };
}
/** Unread team messages for this person (the grown-up's Family badge; kids' and staff's count in the chat badge). */
export const unreadFor = async userId => (await qa.get("SELECT COUNT(*) n FROM chat_messages m JOIN users u ON u.id=m.from_id WHERE m.to_id=? AND m.read_at IS NULL AND m.status='ok' AND u.username=?", userId, OFFICIAL)).n;

// ---------------------------------------------------------------- the admin's side (English)
/** Threads for the admin's Team inbox: people the team wrote to directly (or copied), or who wrote to the team.
 *  Announcements and automatic notices alone don't make a thread. Unanswered first, then newest. */
export async function adminThreads({ limit = 100 } = {}) {
  const team = await teamUser();
  return await qa.all(`SELECT u.id, u.username, u.display_name, u.avatar, u.color, u.photo_at, u.account_type, u.banned,
      MAX(m.created_at) AS last,
      SUM(CASE WHEN m.from_id=u.id AND m.read_at IS NULL THEN 1 ELSE 0 END) AS unread
    FROM chat_messages m JOIN users u ON u.id = CASE WHEN m.from_id=? THEN m.to_id ELSE m.from_id END
    WHERE (m.from_id=? OR m.to_id=?) AND (m.to_id=? OR m.kind IN ('team','copy'))
    GROUP BY u.id ORDER BY unread>0 DESC, last DESC LIMIT ?`, team.id, team.id, team.id, team.id, limit);
}
/** Every message between the team and one person, oldest first (the admin's thread view). */
export async function adminThread(user, limit = 200) {
  const team = await teamUser();
  return await qa.all(`SELECT * FROM (SELECT m.*, a.username AS admin_name FROM chat_messages m LEFT JOIN users a ON a.id=m.sent_by
      WHERE (m.from_id=? AND m.to_id=?) OR (m.from_id=? AND m.to_id=?) ORDER BY m.created_at DESC, m.id DESC LIMIT ?) ORDER BY created_at ASC, id ASC`,
  team.id, user.id, user.id, team.id, limit);
}
/** The admin opened the thread: the person's messages count as read (for every admin: one team inbox). */
export const markReadByTeam = async user => (await qa.run('UPDATE chat_messages SET read_at=? WHERE from_id=? AND to_id=? AND read_at IS NULL', now(), user.id, (await teamUser()).id)).changes;
/** Team inbox badge: messages to the team nobody opened yet. */
export const adminUnread = async () => (await qa.get('SELECT COUNT(*) n FROM chat_messages WHERE to_id=? AND read_at IS NULL', (await teamUser()).id)).n;

// ---------------------------------------------------------------- announcements
/** Who an announcement reaches: real (non-guest), not banned accounts, never the team account or the sender. */
function audienceSql(audience, schoolId) {
  const base = "u.is_guest=0 AND u.banned=0 AND u.username<>?";
  const staff = "EXISTS (SELECT 1 FROM school_members sm WHERE sm.user_id=u.id AND sm.status='active' AND sm.role<>'student')";
  if (audience === 'all') return { sql: base, params: [OFFICIAL] };
  if (audience === 'grownups') return { sql: `${base} AND u.account_type='grownup'`, params: [OFFICIAL] };
  if (audience === 'staff') return { sql: `${base} AND u.account_type<>'grownup' AND ${staff}`, params: [OFFICIAL] };
  if (audience === 'kids') return { sql: `${base} AND u.account_type<>'grownup' AND u.role<>'admin' AND NOT ${staff}`, params: [OFFICIAL] };
  if (audience === 'school') return { sql: `${base} AND EXISTS (SELECT 1 FROM school_members sm WHERE sm.user_id=u.id AND sm.school_id=? AND sm.status='active')`, params: [OFFICIAL, schoolId] };
  return null;
}
const recipients = async (audience, schoolId, exceptId) => {
  const a = audienceSql(audience, schoolId);
  return a ? (await qa.all(`SELECT u.id FROM users u WHERE ${a.sql} AND u.id<>?`, ...a.params, exceptId || '')).map(r => r.id) : null;
};
const fingerprint = (audience, schoolId, text) => crypto.createHash('sha256').update(JSON.stringify([audience, schoolId || '', text])).digest('base64url').slice(0, 22);
/** When the next announcement may go out (0 = now), and how many are left today. */
export async function announceLimits(at = now()) {
  const lastRow = await qa.get('SELECT MAX(created_at) t FROM announcements');
  const day = (await qa.get('SELECT COUNT(*) n FROM announcements WHERE created_at>?', at - 24 * 3600e3)).n;
  const nextAt = lastRow && lastRow.t ? lastRow.t + ANNOUNCE_GAP_MS : 0;
  return { nextAt: nextAt > at ? nextAt : 0, leftToday: Math.max(0, ANNOUNCE_DAILY - day) };
}
async function checkAnnouncement(admin, { audience, schoolId, text }) {
  if (!admin || admin.role !== 'admin') return fail('admin', 'Admins only.');
  if (!AUDIENCES.includes(audience)) return fail('audience', 'Pick who it is for.');
  if (audience === 'school' && !(await qa.get('SELECT 1 FROM schools WHERE id=? AND archived_at IS NULL', String(schoolId || '')))) return fail('school', 'Pick a school.');
  const body = cleanBody(text);
  if (!body) return fail('empty', 'Write the announcement first.');
  if (body.length > MAX_TEAM_LEN) return fail('long', `Keep it under ${MAX_TEAM_LEN} characters.`);
  return { ok: true, body, school: audience === 'school' ? String(schoolId) : null };
}
/** Step 1: who it would reach, and the confirm code for step 2 (the same audience and the same words). */
export async function previewAnnouncement(admin, input) {
  const c = await checkAnnouncement(admin, input); if (!c.ok) return c;
  const ids = await recipients(input.audience, c.school, admin.id);
  return { ok: true, count: ids.length, confirm: fingerprint(input.audience, c.school, c.body), limits: await announceLimits() };
}
/** Step 2: send it. confirm must be step 1's code for exactly this audience and text. Rate limited for the whole site. */
export async function sendAnnouncement(admin, input) {
  const c = await checkAnnouncement(admin, input); if (!c.ok) return c;
  if (!input.confirm || input.confirm !== fingerprint(input.audience, c.school, c.body)) return fail('confirm', 'Check who it goes to first (the audience or the words changed).');
  const lim = await announceLimits();
  if (lim.nextAt) return fail('rate', `One announcement every ${ANNOUNCE_GAP_MS / 60e3} minutes. Try again in ${Math.ceil((lim.nextAt - now()) / 60e3)} min.`);
  if (!lim.leftToday) return fail('daily', `At most ${ANNOUNCE_DAILY} announcements a day.`);
  const ids = await recipients(input.audience, c.school, admin.id);
  if (!ids.length) return fail('nobody', 'Nobody is in that group.');
  const team = await teamUser(); const id = uid(12); const at = now();
  const body = JSON.stringify({ id, text: c.body });
  await txa(async () => {
    await qa.run('INSERT INTO announcements(id, sent_by, audience, school_id, body, recipients, created_at) VALUES (?,?,?,?,?,?,?)', id, admin.id, input.audience, c.school, c.body, ids.length, at);
    for (const to of ids) await insert(team.id, to, 'announce', body, admin.id, at);
  });
  await audit(admin.id, 'admin.announce', id, { audience: input.audience, school: c.school || undefined, recipients: ids.length, text: c.body.slice(0, 500) });
  return { ok: true, id, count: ids.length };
}
export const recentAnnouncements = async (limit = 20) => await qa.all(`SELECT a.*, u.username AS admin_name, s.name AS school_name,
    NOT EXISTS (SELECT 1 FROM chat_messages m WHERE m.kind='announce' AND m.status='ok' AND m.body LIKE '{"id":"' || a.id || '"%') AS unsent
    FROM announcements a LEFT JOIN users u ON u.id=a.sent_by LEFT JOIN schools s ON s.id=a.school_id ORDER BY a.created_at DESC LIMIT ?`, limit);

// ---------------------------------------------------------------- unsend
// An admin takes back a team message (a typo, a blank left in): it disappears from the person's inbox (status
// 'unsent'; chat shows only 'ok' messages), and so do the copies their grown-ups got. The admin's thread still shows it,
// marked unsent, and the audit log keeps the text. Replies and automatic notices can't be unsent here.
export async function unsendDirect(admin, messageId) {
  if (!admin || admin.role !== 'admin') return fail('admin', 'Admins only.');
  const team = await teamUser();
  const m = await qa.get('SELECT * FROM chat_messages WHERE id=?', String(messageId || ''));
  if (!m || m.from_id !== team.id || m.kind !== 'team') return fail('missing', 'No such team message.');
  if (m.status === 'unsent') return { ok: true, id: m.id, copies: 0, already: true };
  let copies = 0;
  await txa(async () => {
    await qa.run("UPDATE chat_messages SET status='unsent' WHERE id=?", m.id);
    // The copies sent with it: same team sender and admin, within a few seconds, about this child, the same words.
    for (const c of await qa.all("SELECT id, body FROM chat_messages WHERE from_id=? AND kind='copy' AND status='ok' AND created_at BETWEEN ? AND ?", team.id, m.created_at - 5000, m.created_at + 5000)) {
      let b = null; try { b = JSON.parse(c.body); } catch { b = null; }
      if (b && b.child === m.to_id && b.dir === 'to' && b.text === m.body) { await qa.run("UPDATE chat_messages SET status='unsent' WHERE id=?", c.id); copies++; }
    }
  });
  await audit(admin.id, 'admin.message.unsend', m.to_id, { message: m.id, copies, text: String(m.body).slice(0, 500) });
  return { ok: true, id: m.id, copies };
}
export async function unsendAnnouncement(admin, announcementId) {
  if (!admin || admin.role !== 'admin') return fail('admin', 'Admins only.');
  const a = await qa.get('SELECT * FROM announcements WHERE id=?', String(announcementId || ''));
  if (!a) return fail('missing', 'No such announcement.');
  const n = (await qa.run(`UPDATE chat_messages SET status='unsent' WHERE from_id=? AND kind='announce' AND status='ok' AND body LIKE ?`, (await teamUser()).id, `{"id":"${a.id}"%`)).changes;
  await audit(admin.id, 'admin.announce.unsend', a.id, { removed: n, text: String(a.body).slice(0, 500) });
  return { ok: true, id: a.id, removed: n };
}

// ---------------------------------------------------------------- automatic welcomes
// The owner's welcome messages, sent automatically from the Oomba team, one text per audience (docs/decisions.md
// "Automatic welcome from the Oomba team"):
//   kid      a kid account, at its first sign-in (signing up, or the first time a kid made by a grown-up or a school
//            signs in); copied to the kid's grown-ups like any team message
//   grownup  a grown-up account (parents) at its first sign-in
//   teacher  a teacher or school admin: when an account becomes staff (schools.js onStaffJoin: added as staff, a school
//            account made as staff, a Google staff invite, a role changed to staff), at a first sign-in that is already
//            staff, when a "Set up my school" request an adult account sent is marked done (school-requests.js
//            onRequestDone), and at the first sign-in of a grown-up who signed up on a teacher's way (auth.TEACHER_WAY)
// Each goes at most once per account and audience (team_welcomes), only to accounts made in the last WELCOME_DAYS (an
// old account whose first sign-in or promotion comes late gets nothing), never to guests, banned accounts or platform
// admins. A grown-up who got the parents' welcome and later has a school set up also gets the teachers'. {name} becomes
// the first word of their display name. Audited ('team.welcome' with the audience), unsendable, replies allowed.
// Teachers whose account looks like a kid's at first: a kid-type account made on a teacher's way waits
// TEACHER_WAIT_DAYS for the kid welcome (if it becomes staff meanwhile it gets the teachers' one instead; if not, the
// kid one goes at a sign-in after the wait), and a kid welcome already sent is taken back (unsent, audited) when the
// account becomes staff, unless they wrote to the team or a grown-up got a copy.
// Settings: 'team.welcome' (kids, as in the first version), 'team.welcome.grownup', 'team.welcome.teacher', each
// { on, text }; on by default with its DEFAULT_WELCOMES text. Only the admin's own words are stored as text: a saved
// default (today's or a former one) follows today's default (isDefaultText).
export const WELCOME_DAYS = 30;
export const TEACHER_WAIT_DAYS = 3;
export const WELCOME_AUDIENCES = ['kid', 'grownup', 'teacher'];
export const WELCOME_KEYS = { kid: 'team.welcome', grownup: 'team.welcome.grownup', teacher: 'team.welcome.teacher' };
// update (Nov 2026): the three default welcomes no longer offer the courses (COURSES is off) or the arcade's math
// racing, use the tab names of today (Learn, Read, Build), and say "lesson" for a teacher's single game (the owner's
// naming). An admin-saved text on the Team inbox tab still wins over these.
// update (Nov 2026, welcome refresh): each matches the product as the homepage describes it ("The one classroom tool for
// everything"). Kids: what they can play, read and build, and their desk in the Hub when they are in a class; never a
// price, a plan or chat between players. Parents: what their child can do, what they can see, and how safety works
// (the Safety page). Teachers: what to do first (a class, the Hub, a handout, a manipulative, Ask Oomba), with the
// Teacher plan's tools named as "available with the Teacher plan" and no prices (those are only on /plans).
// update (2 Dec 2026, docs/decisions.md "Welcome messages: today's app, and a saved default follows the new one"):
// kids and students have Home, Study tools and Me (no Learn, Read or Build tab): Play and Read are reached from Home,
// Build an activity is in Study tools, To do and My desk are on Home, and a class's students join live activities from
// their desk. Parents: the same places for their child. Teachers: activity, lesson plan, worksheet (never "lesson" for
// an activity), live activities start in the Hub, a manipulative's Start with my class, the Class screen by its name,
// one how-to video per tool (not per task), and the Oomba chat only as part of the Teacher plan.
export const DEFAULT_WELCOME = `Hi {name}! 👋

Welcome to Oomba Academy! I'm Greg from the Oomba team, and I'm so glad you're here.

Here are a few fun things to try:
• Play: on your Home page, tap Play activities. Try Typing Zoo, Sudoku or chess puzzles in Castle Clash.
• Read: tap Read stories and pick a picture book. Read it on your own, or tap Read to me.
• Build: open Study tools and tap Build an activity. Tell the Builder your idea, and it makes an activity for you to play.

In a class? Your To do list on Home shows the work from your teacher. When your class is on, open My desk, and join live activities right from your desk.

Got a question, or something that felt confusing? Just write back here. I read every message!

Greg & the Oomba team`;
export const DEFAULT_WELCOME_GROWNUP = `Hi {name}! 👋

Welcome to Oomba Academy! I'm Greg from the Oomba team, and I wanted to say hello personally.

A few things your family can try:
• Play: on their Home page, learning activities for math, words, typing (Typing Zoo) and maps (Atlas Quest).
• Read: the picture-book library, with Read to me and a few questions at the end.
• Build: in Study tools, they describe an activity idea in their own words and our AI Builder makes it, ready to play.

From your Family page you can add your kids or link the accounts they already have. It shows which children are linked to you, and if our team ever writes to your child, you get a copy.

Kids sign up with a made-up name and no email, every activity is checked, and there are no ads. Our Safety page explains how we keep kids safe: oomba.ai/safety

Any questions? Just reply here. A real person reads every message.

Greg & the Oomba team`;
export const DEFAULT_WELCOME_TEACHER = `Hi {name}! 👋

Welcome to Oomba Academy, the one classroom tool for everything! I'm Greg from the Oomba team, and I'm glad you're here.

Here's what to do first:
• Make a class. Students join with its code or a printed login card, no emails needed.
• Open the Hub, your class board with a desk for every student.
• Hand out an activity, a lesson plan or a worksheet to a desk, a group or the whole class.
• Start a live activity from the Hub. Students join from their desks.
• Try a manipulative: 18 tools with how-to videos. Start with my class puts it on every desk.

The Hub, the Manipulatives, Figures and the Class screen are free for every teacher. The Oomba chat, which plans your day and makes worksheets with you, is part of the Teacher plan.

Would a quick demo or a training session for you or your staff help? Reply here with a couple of times that work and I'll set it up.

For anything time-sensitive, email me directly at Greg@oomba.ai.

Greg & the Oomba team`;
// The defaults these replaced, as sha256 (first 16 hex) of the text with every run of white space made one space (the
// first kids' version of 8 Nov, then 17, 26, 27 and 30 Nov). The Team inbox's Save stores whatever text the box shows,
// so an admin who only switched a welcome on or off froze that day's default (a student got the 8 Nov text on 2 Dec).
// A saved text that is one of these, word for word, was never the admin's own: it gives way to today's default.
const FORMER_DEFAULTS = {
  kid: ['80944a8051d6dad6', '1a367308ab4d147a', '6d4ae780a9c9e38c', '07034eddecb3613b'],
  grownup: ['763013855c46c90e', '0016d0a43489c167', 'd81be349dcfe22a3', '0fa7449c968b75ce'],
  teacher: ['32673a7a26451776', '2b838d281e89a519', '9881f57b2954b61e', 'c2584297355fbb0b', 'f53b9191d8317c4b'],
};
const textKey = s => crypto.createHash('sha256').update(String(s ?? '').replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 16);
/** Is this saved text a default (today's or a former one), not the admin's own words? */
export const isDefaultText = (audience, text) => {
  const k = textKey(text);
  return k === textKey(DEFAULT_WELCOMES[audience]) || (FORMER_DEFAULTS[audience] || []).includes(k);
};
/** The name a welcome greets: the first word of the name; a title keeps the word after it ("Ms Rivera", never
 *  "Hi Ms!"); a name that is only a title, or empty, is greeted as "there". */
const TITLES = /^(mr|mrs|ms|miss|mx|dr|prof|sr|sra|srta|mme|mlle|m|herr|frau|sig|sra)\.?$/i;
export function greetName(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'there';
  if (!TITLES.test(words[0])) return words[0];
  return words[1] ? `${words[0]} ${words[1]}` : 'there';
}
export const DEFAULT_WELCOMES = { kid: DEFAULT_WELCOME, grownup: DEFAULT_WELCOME_GROWNUP, teacher: DEFAULT_WELCOME_TEACHER };
const DAY = 86400e3;
const audienceOf = a => (WELCOME_AUDIENCES.includes(a) ? a : 'kid');
/** -> { audience, on, text, custom }. custom: the admin's own saved words; otherwise text is today's default (nothing
 *  saved, or a saved text that is a default, today's or a former one: isDefaultText). */
export async function welcomeSettings(audience = 'kid') {
  const a = audienceOf(audience);
  let v = null; try { v = JSON.parse((await setting(WELCOME_KEYS[a])) || 'null'); } catch { v = null; }
  const custom = !!(v && typeof v.text === 'string' && v.text.trim() && !isDefaultText(a, v.text));
  return { audience: a, on: v ? v.on !== false : true, text: custom ? v.text : DEFAULT_WELCOMES[a], custom };
}
/** Saves a welcome's on/off and text. A text that is a default (or reset: "Use the default text") is not stored, so the
 *  welcome follows the default as it changes; only the admin's own words are kept as theirs. */
export async function saveWelcome(admin, { on, text, audience = 'kid', reset = false }) {
  if (!admin || admin.role !== 'admin') return fail('admin', 'Admins only.');
  if (!WELCOME_AUDIENCES.includes(audience)) return fail('audience', 'Choose which welcome.');
  const body = reset ? DEFAULT_WELCOMES[audience] : cleanBody(text);
  if (!body) return fail('empty', 'Write the welcome message first.');
  if (body.length > MAX_TEAM_LEN) return fail('long', `Keep it under ${MAX_TEAM_LEN} characters.`);
  const custom = !reset && !isDefaultText(audience, body);
  const value = custom ? { on: !!on, text: body } : { on: !!on };
  await setting(WELCOME_KEYS[audience], JSON.stringify(value));
  await audit(admin.id, 'admin.team.welcome', WELCOME_KEYS[audience], { audience, on: value.on, text: custom ? body.slice(0, 500) : '(the default text)' });
  return { ok: true, audience, on: value.on, text: custom ? body : DEFAULT_WELCOMES[audience], custom };
}
/** A teacher or school admin of a school now (a platform admin is the team itself and is never welcomed). */
export const isTeacherNow = async u => !!u && !u.is_guest && u.role !== 'admin'
  && !!(await qa.get("SELECT 1 FROM school_members WHERE user_id=? AND status='active' AND role IN ('teacher','admin')", u.id));
const welcomeRow = async (userId, audience) => (await qa.get('SELECT * FROM team_welcomes WHERE user_id=? AND audience=?', userId, audience)) || null;
const setRow = async (userId, audience, state, messageId = null, at = now()) => await qa.run(`INSERT INTO team_welcomes(user_id, audience, state, message_id, at) VALUES (?,?,?,?,?)
  ON CONFLICT(user_id, audience) DO UPDATE SET state=excluded.state, message_id=COALESCE(excluded.message_id, team_welcomes.message_id), at=excluded.at`, userId, audience, state, messageId, at);
const isNew = (u, at = now()) => u.created_at > at - WELCOME_DAYS * DAY;
/** Which welcome an account's first sign-in gets: 'teacher' for school staff (and a grown-up who signed up on a
 *  teacher's way), 'grownup' for other grown-ups, 'kid' for kids; null for guests, banned accounts and platform admins. */
export async function welcomeAudience(u, { teacherWay = false } = {}) {
  if (!u || u.is_guest || u.banned || u.role === 'admin') return null;
  if (await isTeacherNow(u)) return 'teacher';
  if (u.account_type === 'grownup') return teacherWay ? 'teacher' : 'grownup';
  return (await isChild(u)) ? 'kid' : null;
}
/** Send this audience's welcome to this person now (if it is on, they fit the audience, the account is new and they
 *  haven't had it). -> message id or null. */
export async function sendWelcome(user, audience = 'kid', at = now()) {
  const a = audienceOf(audience);
  const u = user && (await getUser(user.id));
  if (!u || u.is_guest || u.banned || u.role === 'admin' || !isNew(u, at)) return null;
  if (a === 'kid' && !(await isChild(u))) return null;
  if (a === 'grownup' && (u.account_type !== 'grownup' || (await isTeacherNow(u)))) return null;
  if (a === 'teacher' && !((await isTeacherNow(u)) || u.account_type === 'grownup')) return null;
  const row = await welcomeRow(u.id, a);
  if (row && row.state !== 'wait') return null;
  const w = await welcomeSettings(a); if (!w.on) return null;
  const team = await teamUser();
  const first = greetName(u.display_name || u.username);
  const body = cleanBody(w.text.replace(/\{name\}/g, first)).slice(0, MAX_TEAM_LEN);
  const guardians = a === 'kid' ? await guardiansOf(u) : [];
  let id = '';
  await txa(async () => {
    id = await insert(team.id, u.id, 'team', body, null, at);
    // A school account's welcome isn't a new-message badge either: it pulls a student away from class work.
    if (a === 'kid' && u.managed_school) await qa.run('UPDATE chat_messages SET read_at=? WHERE id=?', at, id);
    if (guardians.length) await copyTo(guardians, u, 'to', body, null, { seen: true });
    await setRow(u.id, a, 'sent', id, at);
  });
  await audit(null, 'team.welcome', u.id, { audience: a, message: id, child: a === 'kid', copiedTo: guardians.map(g => g.id), text: body.slice(0, 500) });
  return id;
}
/** Someone just became a teacher or school admin: a kid welcome they got (their account looked like a kid's at first)
 *  is taken back unless they wrote to the team or a grown-up got a copy, one still waiting is dropped, and the
 *  teachers' welcome goes. -> message id or null. */
export async function welcomeTeacher(userOrId, at = now()) {
  const u = await getUser(typeof userOrId === 'string' ? userOrId : userOrId && userOrId.id);
  if (!u || !(await isTeacherNow(u))) return null;
  const kid = await welcomeRow(u.id, 'kid');
  if (kid && kid.state === 'wait') await setRow(u.id, 'kid', 'skipped', null, at);
  if (kid && kid.state === 'sent' && kid.message_id) {
    const team = await teamUser();
    const wrote = await qa.get('SELECT 1 FROM chat_messages WHERE from_id=? AND to_id=? LIMIT 1', u.id, team.id);
    const copied = await qa.get("SELECT 1 FROM chat_messages WHERE from_id=? AND kind='copy' AND body LIKE ? LIMIT 1", team.id, `{"child":${JSON.stringify(u.id)},%`);
    if (!wrote && !copied && (await qa.run("UPDATE chat_messages SET status='unsent' WHERE id=? AND status='ok'", kid.message_id)).changes) {
      await setRow(u.id, 'kid', 'withdrawn', null, at);
      await audit(null, 'team.welcome.withdraw', u.id, { audience: 'kid', message: kid.message_id, reason: 'became school staff' });
    }
  }
  return await sendWelcome(u, 'teacher', at);
}
// First sign-in: the welcome for who they are now. A kid-type account made on a teacher's way waits.
onFirstSignIn(async (u, { teacherWay = false } = {}) => {
  const a = await welcomeAudience(u, { teacherWay });
  if (a === 'kid' && teacherWay) { if (isNew(u)) await setRow(u.id, 'kid', 'wait'); return; }
  if (a) await sendWelcome(u, a);
});
// A later sign-in: a kid welcome that waited goes once the wait is over (if they are still a kid and still new).
onSignIn(async u => {
  if (!u || u.is_guest || !isNew(u)) return;
  const row = await welcomeRow(u.id, 'kid');
  if (!row || row.state !== 'wait' || now() - row.at < TEACHER_WAIT_DAYS * DAY) return;
  if (await isTeacherNow(u)) { await setRow(u.id, 'kid', 'skipped'); return; }
  await sendWelcome(u, 'kid');
});
onStaffJoin(async userId => { await welcomeTeacher(userId); });
// A "Set up my school" request is done: the adult account that sent it (a grown-up, or staff of another school) gets
// the teachers' welcome.
onRequestDone(async r => {
  const u = r && r.user_id ? await getUser(r.user_id) : null;
  if (u && (u.account_type === 'grownup' || (await isTeacherNow(u)))) await sendWelcome(u, 'teacher');
});

