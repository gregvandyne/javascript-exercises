// Recovery leases (docs/plans/zero-downtime-deploys.md section 3, item 3; PR 4b): who runs an unfinished piece of
// background work, and until when. The work is a row (builder_turns, manip_drafts, oomba_turns, oomba_jobs) with
// `owner_instance` (this process: INSTANCE) and `lease_until` (ms). The instance running it renews the lease every
// LEASE.renewMs while the work is in its memory; a shutdown hands it off (lease_until 0, with the row's own
// 'interrupted' state); a crash just stops renewing. recover() takes a row only when it is free:
//   - Postgres (several instances may run during a deploy): no owner, this instance, a lease that ended, or one handed
//     off. A new instance starting while the old one still runs never takes its live work; it takes it once the old
//     one hands it off or stops renewing, through the periodic sweep (startLeases: every renewMs, the recover()s again).
//   - SQLite (one process on the disk, as before): every unfinished row at start-up was left by the process that
//     stopped, so all are taken, and there is no sweep. Leases are still written, so the rows say who ran them.
// Taking a row is one conditional UPDATE (its `changes` says who won), so two instances never both take it.
// The periodic sweep never takes this instance's own rows while their lease runs: a run being started here may be in
// the database a moment before it is in memory (the Builder's row is written before its job is made), and only a
// lease that ended or was handed off is free. Boot's recover() (a new INSTANCE: no row is its own) is unchanged.
import os from 'node:os';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { q, now } from '../db.js';
import { log } from '../services/log.js';

/** This process: the Render instance (or host), the pid and a random part (a restart on the same host is another). */
export const INSTANCE = `${String(process.env.RENDER_INSTANCE_ID || os.hostname()).slice(0, 40)}:${process.pid}:${crypto.randomBytes(3).toString('hex')}`;
/** renewMs: how often this instance renews its leases (and, on Postgres, sweeps); ttlMs: how long a lease lasts
 *  without renewal (three renewals: a slow event loop never loses one). */
export const LEASE = { renewMs: 15e3, ttlMs: 45e3 };
const DEFAULTS = { ...LEASE };
/** Leases are honoured (several instances may share the database): Postgres. */
export const shared = () => q.dialect === 'pg';
/** [owner_instance, lease_until] for a row this instance starts or takes now. */
export const mine = (t = now()) => [INSTANCE, t + LEASE.ttlMs];
const sweeping = new AsyncLocalStorage();
/** A row this instance may take (SQL condition and its parameters), for recover()'s queries. */
export function takeable(t = now()) {
  if (!shared()) return { sql: '1=1', params: [] };
  if (sweeping.getStore()) return { sql: '(owner_instance IS NULL OR lease_until IS NULL OR lease_until < ?)', params: [t] };
  return { sql: '(owner_instance IS NULL OR owner_instance = ? OR lease_until IS NULL OR lease_until < ?)', params: [INSTANCE, t] };
}
const TABLES = new Set(['builder_turns', 'manip_drafts', 'oomba_turns', 'oomba_jobs']);
const table = t => { if (!TABLES.has(t)) throw new Error(`no lease on ${t}`); return t; };
/** Take the row with this id (and, when given, the extra SQL condition) for this instance. -> true when taken. */
export async function take(tbl, id, { where = '1=1', params = [] } = {}, t = now()) {
  const k = takeable(t);
  return (await q.run(`UPDATE ${table(tbl)} SET owner_instance=?, lease_until=? WHERE id=? AND ${where} AND ${k.sql}`, ...mine(t), id, ...params, ...k.params)).changes === 1;
}
/** Renew this instance's leases on these rows. */
export async function renew(tbl, ids, t = now()) {
  const list = [...ids]; if (!list.length) return 0;
  let n = 0;
  for (let i = 0; i < list.length; i += 200) {
    const part = list.slice(i, i + 200);
    n += (await q.run(`UPDATE ${table(tbl)} SET lease_until=? WHERE owner_instance=? AND id IN (${part.map(() => '?').join(',')})`, t + LEASE.ttlMs, INSTANCE, ...part)).changes;
  }
  return n;
}
/** Hand these rows off (shutdown): free for any instance at once. */
export async function handOff(tbl, ids) {
  for (const id of ids) await q.run(`UPDATE ${table(tbl)} SET lease_until=0 WHERE id=? AND owner_instance=?`, id, INSTANCE);
}

// ---------------------------------------------------------------- the keeper
const kept = [];   // { table, ids: () => iterable }
/** A module's running work: ids() lists the rows it runs now (renewed every renewMs). */
export function keep(tbl, ids) { table(tbl); if (!kept.some(k => k.table === tbl)) kept.push({ table: tbl, ids }); }
let timer = null, ticking = false;
/** One renewal (and, on Postgres, one sweep: each recover() in turn). -> { renewed } */
export async function tick({ sweep = [], draining = () => false } = {}) {
  if (ticking) return { renewed: 0, skipped: true };
  ticking = true;
  let renewed = 0;
  try {
    for (const k of kept) { try { renewed += await renew(k.table, k.ids()); } catch (e) { log('error', 'lease renewal failed', { table: k.table, error: e.message }); } }
    if (shared() && !draining()) for (const fn of sweep) { try { await sweeping.run(true, fn); } catch (e) { log('error', 'lease sweep failed', { error: e.message }); } }
  } finally { ticking = false; }
  return { renewed };
}
/** Start renewing (and sweeping on Postgres) every renewMs. sweep: the recover() functions. -> stop() */
export function startLeases({ sweep = [], draining = () => false } = {}) {
  if (timer) clearInterval(timer);
  timer = setInterval(() => { tick({ sweep, draining }); }, LEASE.renewMs);
  timer.unref?.();
  return () => { clearInterval(timer); timer = null; };
}
/** Tests: the defaults back, the keeper's list kept. */
export function _reset() { Object.assign(LEASE, DEFAULTS); if (timer) { clearInterval(timer); timer = null; } }
