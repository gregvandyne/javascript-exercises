// All SQL for builder_turns (migration 0019): one row per Builder build, its lifecycle (runner.js) and its numbers.
// DB only: no events, no timers. status: queued | running | interrupted | done | failed | cancelled (db.js).
import { uid, now, q, tx } from '../db.js';
import { refundTurn } from './usage.js';
import { mine } from '../db/lease.js';
import { giveBack as giveBackSparks } from '../services/sparks.js';

const LIVE = "('queued','running','interrupted')";
const parse = s => { try { return JSON.parse(s || '{}') || {}; } catch { return {}; } };
/** A row with its request parsed (request is JSON text in the table). */
const row = r => (r ? { ...r, request: parse(r.request) } : null);

export const get = async id => row(await q.get('SELECT * FROM builder_turns WHERE id=?', id));
/** Every unfinished build, oldest first (boot recovery). */
export const live = async () => (await q.all(`SELECT * FROM builder_turns WHERE status IN ${LIVE} ORDER BY created_at, rowid`)).map(row);
/** The unfinished build of a game, or null. */
export const liveFor = async gameId => row(await q.get(`SELECT * FROM builder_turns WHERE game_id=? AND status IN ${LIVE}`, gameId));
/** The game's most recently ended build, or null. */
export const lastEnded = async gameId => row(await q.get(`SELECT * FROM builder_turns WHERE game_id=? AND status NOT IN ${LIVE} ORDER BY ended_at DESC, created_at DESC, rowid DESC LIMIT 1`, gameId));
/** Whether the game has a build newer than this one (any status). */
export const hasNewer = async (gameId, r) => !!(await q.get('SELECT 1 FROM builder_turns WHERE game_id=? AND id!=? AND (created_at>? OR (created_at=? AND rowid>(SELECT rowid FROM builder_turns WHERE id=?)))', gameId, r.id, r.created_at, r.created_at, r.id));

/** Insert a row. Throws when the game already has an unfinished build (unique index builder_turns_one_live). */
export async function create(
  { id = uid(16), gameId, userId, status = 'queued', request = {}, locale = 'en', pro = false, chain = 0, attempt = 0, chargedDay = null, provider = '', baseVersion = null, startedAt = null, chargedTo = 'free', weight = 1 }
) {
  // A row created already charged (a follow-up build, runner.carryOver) is measured from the start, like markRunning.
  // This instance runs it (server/db/lease.js): its lease is renewed while the build is in the runner.
  await q.run('INSERT INTO builder_turns(id, game_id, user_id, status, request, locale, pro, chain, attempt, charged_day, provider, base_version, created_at, started_at, charged_to, weight, usd_known, owner_instance, lease_until) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, gameId, userId, status, JSON.stringify(request || {}), locale, pro ? 1 : 0, chain, attempt, chargedDay, provider, baseVersion, now(), startedAt, chargedTo, weight, chargedDay ? 1 : 0, ...mine());
  return await get(id);
}
/** Screened and charged: the provider starts (the same transaction as the charge and the user entry, agent.js).
 *  chargedTo / weight: the allowance source that paid and the turns it used (usage.takeTurn). From here the row's
 *  cost is measured (usd_known). */
export async function markRunning(
  id,
  { chargedDay, provider, attempt = 1, baseVersion = null, startedAt = now(), chargedTo = 'free', weight = 1 }
) {
  await q.run("UPDATE builder_turns SET status='running', charged_day=?, provider=?, attempt=?, base_version=?, started_at=?, charged_to=?, weight=?, usd_known=1 WHERE id=?",
    chargedDay, provider, attempt, baseVersion, startedAt, chargedTo, weight, id);
}
/** One more go at this row, written before it runs, so a crash during the run still counts (runner.recover). */
export const bump = async id => await q.run('UPDATE builder_turns SET attempt=attempt+1 WHERE id=?', id);
/** A resumed attempt starts: running again, one attempt more, on the provider that runs it now. */
export const resumeRow = async (id, provider) => await q.run("UPDATE builder_turns SET status='running', attempt=attempt+1, provider=? WHERE id=?", provider, id);
/** Handed off at shutdown: decided at the next boot. */
export async function interrupt(id, { durationMs = 0, modelCalls = 0, versions = 0 } = {}) {
  await q.run("UPDATE builder_turns SET status='interrupted', end_reason='restart', duration_ms=?, model_calls=model_calls+?, versions=? WHERE id=?", durationMs, modelCalls, versions, id);
}
/** One model call of this build was paid (US dollars): written at once, so a crash, a hand-off or a call that ends
 *  after the build was closed keeps every cost, added up over attempts. */
export const addCost = async (id, usd) => { if (+usd > 0) await q.run('UPDATE builder_turns SET usd=usd+? WHERE id=?', +usd, id); };
/** The build ended. model_calls adds up over attempts (a resume gets the rounds that are left); the cost is written
 *  per call (addCost). */
export async function finish(
  id,
  { status, end, versions = 0, modelCalls = 0, tokensIn = 0, tokensOut = 0, durationMs = 0, canContinue = 0 }
) {
  await q.run('UPDATE builder_turns SET status=?, end_reason=?, versions=?, model_calls=model_calls+?, tokens_in=tokens_in+?, tokens_out=tokens_out+?, duration_ms=?, can_continue=?, ended_at=? WHERE id=?',
    status, end, versions, modelCalls, tokensIn, tokensOut, durationMs, canContinue ? 1 : 0, now(), id);
}
export const setContinue = async (id, on) => await q.run('UPDATE builder_turns SET can_continue=? WHERE id=?', on ? 1 : 0, id);
/** Give the build's turns back, once (idempotent; the day and the weight it was charged with, to the source that paid:
 *  the daily count always, and a Spark Pack's credits too). -> true when it gave them back now. */
export async function refund(id) {
  return await tx(async () => {
    const r = await q.getForUpdate('SELECT user_id, charged_day, refunded, weight, charged_to FROM builder_turns WHERE id=?', id);
    if (!r || r.refunded || !r.charged_day) return false;
    await refundTurn(r.user_id, r.charged_day, r.weight);
    // A Spark Pack message: its credits go back to the packs it took them from (services/sparks.js).
    if (String(r.charged_to).startsWith('spark:')) await giveBackSparks(id);
    await q.run('UPDATE builder_turns SET refunded=1 WHERE id=?', id);
    return true;
  });
}
/** The newest version number of a game (NULL when it has none): a build's base_version. */
export const newestVersion = async gameId => (await q.get('SELECT MAX(number) n FROM game_versions WHERE game_id=?', gameId)).n ?? null;
/** Versions saved since base (all when base is NULL), oldest first. */
export const versionsSince = async (gameId, base) => await q.all('SELECT id, number, notes, safety_status FROM game_versions WHERE game_id=? AND number>? ORDER BY number', gameId, base ?? 0);

// ---- What the owner's lists say (/build, the Me page) and the one-time "ready" note (views/layout.js).
const WEEK = 7 * 86400e3;
// The newest build of each game (a newer build replaces what an older one said).
const NEWEST = 't.rowid = (SELECT t2.rowid FROM builder_turns t2 WHERE t2.game_id = t.game_id ORDER BY t2.created_at DESC, t2.rowid DESC LIMIT 1)';
/** How a build ended, for the owner: 'building' | 'stopped' (time cap, or a restart it couldn't carry on from, even when
 *  versions were saved: it didn't finish) | 'ready' (finished with a new version) | 'question' (finished without one) |
 *  null (refused, no turns left, cancelled, or an error: nothing to tell). First match wins. */
export function statusOf(r) {
  if (['queued', 'running', 'interrupted'].includes(r.status)) return 'building';
  if (r.status === 'failed' && r.can_continue) return 'stopped';
  if (r.status === 'done' && r.end_reason === 'ok') return r.versions > 0 ? 'ready' : 'question';
  return null;
}
/** The owner's games with news: Map gameId -> 'building' | 'stopped' | 'ready' | 'question'. Builds an admin runs in the
 *  owner's game count too (the game is joined on its owner). An ended build stays news for 7 days, until the owner sees
 *  it (markSeen). */
export async function buildStatus(ownerId, t = now()) {
  const rows = await q.all(`SELECT t.game_id, t.status, t.end_reason, t.versions, t.can_continue FROM builder_turns t JOIN games g ON g.id = t.game_id
    WHERE g.owner_id = ? AND g.status != 'deleted' AND ${NEWEST} AND (t.status IN ${LIVE} OR (t.ended_at >= ? AND t.seen_at IS NULL))`, ownerId, t - WEEK);
  const out = new Map();
  for (const r of rows) { const st = statusOf(r); if (st) out.set(r.game_id, st); }
  return out;
}
/** The owner saw how the game's builds ended (opened its Studio, or watched one end on a live stream). */
export const markSeen = async gameId => await q.run('UPDATE builder_turns SET seen_at=? WHERE game_id=? AND seen_at IS NULL AND ended_at IS NOT NULL', now(), gameId);
/** The one-time note: builds the owner sent themselves (an admin's test build never tells the child) that ended with
 *  news in the last 7 days, not seen and not told yet. -> [{ id, gameId, title, kind: 'ready'|'question'|'stopped' }] */
export async function notices(userId, t = now()) {
  return (await q.all(`SELECT t.id, t.game_id, t.status, t.end_reason, t.versions, t.can_continue, g.title FROM builder_turns t JOIN games g ON g.id = t.game_id
    WHERE t.user_id = ? AND g.owner_id = t.user_id AND g.status != 'deleted' AND t.notified_at IS NULL AND t.seen_at IS NULL AND t.ended_at >= ? AND ${NEWEST}
    ORDER BY t.ended_at DESC LIMIT 20`, userId, t - WEEK))
    .map(r => ({ id: r.id, gameId: r.game_id, title: r.title, kind: statusOf(r) })).filter(r => r.kind && r.kind !== 'building');
}
/** The note was shown (on this page view only). */
export async function markNotified(ids) {
  if (!ids.length) return;
  const t = now(); await tx(async () => { for (const id of ids) await q.run('UPDATE builder_turns SET notified_at=? WHERE id=? AND notified_at IS NULL', t, id); });
}

/** Retention (a scheduled job, runner.startRunner): the message text goes 7 days after the end, the row after 35. */
export async function forget(t = now()) {
  await q.run("UPDATE builder_turns SET request='{}' WHERE ended_at IS NOT NULL AND ended_at<? AND request!='{}'", t - 7 * 86400e3);
  await q.run('DELETE FROM builder_turns WHERE ended_at IS NOT NULL AND ended_at<?', t - 35 * 86400e3);
}
