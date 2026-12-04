// Admin moderation: review queue, game reports, chat reports, users, audit log. Every action is audited.
// Approve/reject go through services/publish.js (the only place that moves a version live).
import { now, audit, qa, txa } from '../db.js';
import { unlinkAll } from './family.js';
import { getGame, getVersion, liveClasses } from './games.js';
import * as publish from './publish.js';

/** The names of the classes a waiting 'class' request would reach: the waiting list if there is one, else the current. */
async function classesAsked(g) {
  if (g.pending_visibility !== 'class') return [];
  const ids = publish.pendingClasses(g);
  if (!ids || !ids.length) return (await liveClasses(g.id)).map(c => c.name);
  return (await qa.all(`SELECT name FROM classrooms WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY name COLLATE NOCASE`, ...ids)).map(c => c.name);
}

const parse = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

/** Games waiting for a human: pending_version_id set. audience: what the review is for ('public' | 'school' | 'class' | 'family',
 *  from pending_version_id's pending_visibility); classes: for 'class', the names of the classes it would reach. */
export async function reviewQueue() {
  const rows = await qa.all(`SELECT g.*, u.username AS owner_name, u.display_name AS owner_display, u.avatar AS owner_avatar, u.photo_at AS owner_photo_at, u.color AS owner_color, u.account_type AS owner_type
    FROM games g JOIN users u ON u.id=g.owner_id WHERE g.pending_version_id IS NOT NULL ORDER BY g.updated_at ASC LIMIT 100`);
  return await Promise.all(rows.map(async g => {
    const v = (await getVersion(g.pending_version_id)) || {};
    const live = g.published_version_id ? await getVersion(g.published_version_id) : null;
    return {
      game: g, version: { id: v.id, number: v.number, notes: v.notes, created_at: v.created_at, safety_status: v.safety_status, size: v.html ? Buffer.byteLength(v.html) : 0 },
      isUpdate: g.status === 'published' && !!g.published_version_id && g.published_version_id !== g.pending_version_id, liveNumber: live ? live.number : null,
      liveFor: g.status === 'published' && g.published_version_id ? g.visibility : null,
      audience: g.pending_visibility || 'public', classes: await classesAsked(g),
      safety: parse(v.safety_report), review: parse(v.review_report),
    };
  }));
}
export async function approve(admin, gameId, note = '') { return await publish.approve(admin, gameId, String(note || '').slice(0, 500)); }
/** Send back with a preset reason (chat.js REVIEW_REASONS) and/or a note; with neither, a plain default note. */
export async function reject(admin, gameId, note = '', reason = '') {
  const text = String(note || '').trim().slice(0, 500);
  return await publish.reject(admin, gameId, text || (reason ? '' : 'Needs a few changes before it can be public.'), reason);
}

/** Games with open reports, plus anything hidden by reports or suspended. */
export async function reportedGames() {
  const games = await qa.all(`SELECT g.id, g.slug, g.title, g.icon, g.cover, g.status, g.visibility, g.hidden_reason, g.owner_id, g.updated_at, u.username AS owner_name, u.display_name AS owner_display, u.account_type AS owner_type,
      (SELECT COUNT(*) FROM reports r WHERE r.game_id=g.id AND r.status='open') AS open_reports,
      (SELECT MAX(created_at) FROM reports r WHERE r.game_id=g.id) AS last_report
    FROM games g JOIN users u ON u.id=g.owner_id
    WHERE g.status='suspended' OR g.hidden_reason<>'' OR EXISTS (SELECT 1 FROM reports r WHERE r.game_id=g.id AND r.status='open')
    ORDER BY open_reports DESC, last_report DESC LIMIT 200`);
  return await Promise.all(games.map(async g => ({
    ...g,
    reasons: await qa.all("SELECT reason, COUNT(*) n FROM reports WHERE game_id=? AND status='open' GROUP BY reason ORDER BY n DESC", g.id),
    details: (await qa.all("SELECT details FROM reports WHERE game_id=? AND status='open' AND details<>'' ORDER BY created_at DESC LIMIT 5", g.id)).map(r => r.details)
  })));
}
const resolveReports = async (adminId, gameId, status) => (await qa.run("UPDATE reports SET status=?, resolved_by=?, resolved_at=? WHERE game_id=? AND status='open'", status, adminId, now(), gameId)).changes;
/** Restore & dismiss: the game is shown again and its open reports are closed. */
export async function restoreGame(admin, gameId) {
  const g = await getGame(gameId); if (!g) return null;
  let n = 0;
  await txa(async () => { await qa.run("UPDATE games SET hidden_reason='', updated_at=? WHERE id=?", now(), g.id); n = await resolveReports(admin.id, g.id, 'dismissed'); });
  await audit(admin.id, 'admin.restore_game', g.id, { dismissed: n });
  return await getGame(g.id);
}
export async function suspendGame(admin, gameId, note = '') {
  const g = await getGame(gameId); if (!g) return null;
  let n = 0;
  await txa(async () => {
    await qa.run("UPDATE games SET status='suspended', review_note=?, updated_at=? WHERE id=?", String(note || 'Suspended by the safety team.').slice(0, 500), now(), g.id);
    n = await resolveReports(admin.id, g.id, 'actioned');
  });
  await audit(admin.id, 'admin.suspend_game', g.id, { note, reports: n });
  return await getGame(g.id);
}
export async function unsuspendGame(admin, gameId) {
  const g = await getGame(gameId); if (!g || g.status !== 'suspended') return null;
  await qa.run("UPDATE games SET status=?, hidden_reason='', review_note='', updated_at=? WHERE id=?", g.published_version_id ? 'published' : 'draft', now(), g.id);
  await audit(admin.id, 'admin.unsuspend_game', g.id);
  return await getGame(g.id);
}

const MSG_USER = 'SELECT id, username, display_name, avatar, color, photo_at, banned, role FROM users WHERE id=?';
/** Open chat reports, each with the message, 5 messages of context on each side, reporter and sender. */
export async function chatReports() {
  const reps = await qa.all("SELECT r.*, m.from_id, m.to_id, m.body, m.kind, m.status AS msg_status, m.created_at AS msg_at FROM chat_reports r JOIN chat_messages m ON m.id=r.message_id WHERE r.status='open' ORDER BY r.created_at ASC LIMIT 100");
  return await Promise.all(reps.map(async r => {
    const pair = [r.from_id, r.to_id, r.to_id, r.from_id];
    const before = (await qa.all('SELECT * FROM chat_messages WHERE ((from_id=? AND to_id=?) OR (from_id=? AND to_id=?)) AND (created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC, id DESC LIMIT 5', ...pair, r.msg_at, r.msg_at, r.message_id)).reverse();
    const after = await qa.all('SELECT * FROM chat_messages WHERE ((from_id=? AND to_id=?) OR (from_id=? AND to_id=?)) AND (created_at>? OR (created_at=? AND id>?)) ORDER BY created_at ASC, id ASC LIMIT 5', ...pair, r.msg_at, r.msg_at, r.message_id);
    const msg = { id: r.message_id, from_id: r.from_id, to_id: r.to_id, body: r.body, kind: r.kind, status: r.msg_status, created_at: r.msg_at };
    return { report: r, message: msg, context: [...before, msg, ...after], sender: await qa.get(MSG_USER, r.from_id), reporter: await qa.get(MSG_USER, r.reporter_id) };
  }));
}
const resolveChat = async (adminId, messageId, status) => (await qa.run("UPDATE chat_reports SET status=?, resolved_by=?, resolved_at=? WHERE message_id=? AND status='open'", status, adminId, now(), messageId)).changes;
const getReport = async id => await qa.get('SELECT * FROM chat_reports WHERE id=?', String(id || ''));
export async function hideMessage(admin, reportId) {
  const r = await getReport(reportId); if (!r) return false;
  await txa(async () => { await qa.run("UPDATE chat_messages SET status='hidden' WHERE id=?", r.message_id); await resolveChat(admin.id, r.message_id, 'actioned'); });
  await audit(admin.id, 'admin.hide_message', r.message_id, { report: r.id });
  return true;
}
export async function dismissChatReport(admin, reportId) {
  const r = await getReport(reportId); if (!r) return false;
  await resolveChat(admin.id, r.message_id, 'dismissed');
  await audit(admin.id, 'admin.dismiss_chat_report', r.message_id, { report: r.id });
  return true;
}
/** Ban the sender of a reported message: hides the message, closes the report, bans the account. */
export async function banSender(admin, reportId) {
  const r = await getReport(reportId); if (!r) return { ok: false, error: 'Report not found.' };
  const m = await qa.get('SELECT * FROM chat_messages WHERE id=?', r.message_id); if (!m) return { ok: false, error: 'Message not found.' };
  const res = await banUser(admin, m.from_id, `chat report ${r.id}`);
  if (!res.ok) return res;
  await txa(async () => { await qa.run("UPDATE chat_messages SET status='hidden' WHERE id=?", m.id); await resolveChat(admin.id, m.id, 'actioned'); });
  return res;
}

export async function findUser(username) {
  const u = await qa.get('SELECT * FROM users WHERE username=? COLLATE NOCASE', String(username || '').trim());
  if (!u) return null;
  const games = (await qa.get('SELECT COUNT(*) n FROM games WHERE owner_id=?', u.id)).n;
  const friendsN = (await qa.get("SELECT COUNT(*) n FROM friends WHERE user_id=? AND status='accepted'", u.id)).n;
  const reportsAgainst = (await qa.get('SELECT COUNT(*) n FROM chat_reports r JOIN chat_messages m ON m.id=r.message_id WHERE m.from_id=?', u.id)).n;
  return { id: u.id, username: u.username, display_name: u.display_name, avatar: u.avatar, color: u.color, photo_at: u.photo_at, role: u.role, managed_school: u.managed_school || '', is_guest: !!u.is_guest, account_type: u.account_type || 'kid', billing_tester: !!u.billing_tester, banned: !!u.banned, chat_enabled: !!u.chat_enabled, created_at: u.created_at, last_seen: u.last_seen, games, friends: friendsN, chatReports: reportsAgainst };
}
/** Ban: account paused, every session ended. Admins cannot be banned from here. */
export async function banUser(admin, userId, reason = '') {
  const u = await qa.get('SELECT * FROM users WHERE id=?', userId);
  if (!u) return { ok: false, error: 'User not found.' };
  if (u.role === 'admin') return { ok: false, error: 'Admins cannot be banned here.' };
  // Family links and requests of a banned account (as a child or a grown-up) end in the same transaction.
  await txa(async () => { await qa.run('UPDATE users SET banned=1 WHERE id=?', u.id); await qa.run('DELETE FROM sessions WHERE user_id=?', u.id); await unlinkAll(u.id, admin.id, 'ban'); });
  await audit(admin.id, 'admin.ban', u.id, { username: u.username, reason });
  return { ok: true };
}
export async function unbanUser(admin, userId) {
  const u = await qa.get('SELECT * FROM users WHERE id=?', userId); if (!u) return { ok: false, error: 'User not found.' };
  await qa.run('UPDATE users SET banned=0 WHERE id=?', u.id);
  await audit(admin.id, 'admin.unban', u.id, { username: u.username });
  return { ok: true };
}

/** Lookups for the audit log: one query per table for all the ids on the page (IN (...)), never one per row. */
const CHUNK = 900; // under SQLite's variable limit (999 on old builds), so even a very long page still works; a 200-row page is one query per table
const ID_SHAPE = /^[A-Za-z0-9_-]{6,40}$/; // what an id looks like (uid() is 10-12 alphanumerics); skips free text such as notes
async function lookup(sql, ids, key = 'id') {
  const out = new Map();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    for (const r of await qa.all(sql.replace('(?)', `(${part.map(() => '?').join(',')})`), ...part)) out.set(r[key], r);
  }
  return out;
}
const clipText = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
/** Latest audit entries with readable actor and target names (games, users, schools, classes) and a short readable
 *  details line where ids are shown as @username / school / class names. */
export async function auditLog(limit = 200) {
  const rows = await qa.all('SELECT a.*, u.username AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT ?', limit);
  // 1. parse details once, collect every id-shaped value on the page
  const parsed = rows.map(r => { if (!r.details) return null; try { const o = JSON.parse(r.details); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; } });
  const ids = new Set();
  rows.forEach((r, i) => {
    if (r.target && ID_SHAPE.test(r.target)) ids.add(r.target);
    for (const v of Object.values(parsed[i] || {})) for (const x of Array.isArray(v) ? v : [v]) if (typeof x === 'string' && ID_SHAPE.test(x)) ids.add(x);
  });
  const all = [...ids];
  // 2. at most one query per table
  const games = all.length ? await lookup('SELECT id, title FROM games WHERE id IN (?)', all) : new Map();
  const users = all.length ? await lookup('SELECT id, username FROM users WHERE id IN (?)', all) : new Map();
  const schools = all.length ? await lookup('SELECT id, name FROM schools WHERE id IN (?)', all) : new Map();
  const classes = all.length ? await lookup('SELECT c.id, c.name, s.name AS school FROM classrooms c LEFT JOIN schools s ON s.id=c.school_id WHERE c.id IN (?)', all) : new Map();
  const name = id => {
    if (games.has(id)) return `🎮 ${games.get(id).title}`;
    if (users.has(id)) return `@${users.get(id).username}`;
    if (schools.has(id)) return `🏫 ${schools.get(id).name}`;
    if (classes.has(id)) { const c = classes.get(id); return `🧑‍🏫 ${c.name}${c.school ? ` (${c.school})` : ''}`; }
    return null;
  };
  const plain = id => (users.has(id) ? `@${users.get(id).username}` : schools.has(id) ? schools.get(id).name : classes.has(id) ? classes.get(id).name : games.has(id) ? games.get(id).title : null);
  const value = v => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return plain(v) || clipText(v, 80);
    // A list (e.g. the classes a game was shared with): each id as its name.
    if (Array.isArray(v) && v.every(x => typeof x === 'string')) return clipText(v.map(x => plain(x) || x).join(', '), 120);
    if (typeof v === 'object') return clipText(JSON.stringify(v), 80);
    return String(v);
  };
  // 3. label each row
  return rows.map((r, i) => {
    const o = parsed[i];
    const detailsLabel = o ? clipText(Object.entries(o).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}: ${value(v)}`).join(' · '), 240)
      : clipText(r.details, 240);
    return { ...r, targetLabel: (r.target && name(r.target)) || r.target, detailsLabel };
  });
}
export const counts = async () => ({
  queue: (await qa.get('SELECT COUNT(*) n FROM games WHERE pending_version_id IS NOT NULL')).n,
  reports: (await qa.get("SELECT COUNT(DISTINCT game_id) n FROM reports WHERE status='open'")).n,
  chat: (await qa.get("SELECT COUNT(*) n FROM chat_reports WHERE status='open'")).n
});
