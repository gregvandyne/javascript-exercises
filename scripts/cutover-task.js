// The cutover's data tasks, run inside the web service (docs/plans/zero-downtime-deploys.md section 6; docs/decisions.md
// "Zero-downtime deploys: the data copy (5 Dec 2026)"). Render's one-off jobs and pre-deploy step have no access to the
// service's disk, where the SQLite file and the files are, so the service runs them itself: CUTOVER_TASK=<task> on the
// web service makes server/services/cutover-task.js start this script once, in the background, a little after boot, in a
// child process of its own (its memory and event loop apart from the site's). Every line it prints starts with
// "[cutover <task>]" and holds counts, table names, checksums and timings only. Its outcome is also kept in
// <data>/cutover/status.json (no secrets, no rows).
//
//   files-to-r2    every file on the disk to R2 under the same key, size and SHA-256 checked (scripts/files-to-r2.js
//                  --copy); resumable, so it can run the day before and again in the window for what changed since.
//                  Needs BLOB_BUCKET, BLOB_ENDPOINT, BLOB_ACCESS_KEY_ID, BLOB_SECRET_ACCESS_KEY.
//   sqlite-to-pg   a consistent snapshot of the SQLite file (better-sqlite3 backup()), copied into CUTOVER_PG_URL and
//                  verified (scripts/sqlite-to-pg.js), then the live file compared with the snapshot: "no drift" means
//                  nothing was written while the copy ran. Only with MAINTENANCE_MODE=1 and while the app runs on
//                  SQLite. CUTOVER_FORCE_EMPTY_TARGET=1 empties a target that holds rows (a rehearsal run again only).
//                  CUTOVER_LEAVE_TABLES=a,b leaves those SQLite-only tables (leftovers no code uses) out, rows counted.
//                  CUTOVER_REPLACE_NUL=1 turns a NUL in text into U+FFFD (reported) instead of refusing.
//   verify         counts and checksums of the SQLite file (a snapshot when the app has it open) against CUTOVER_PG_URL
//                  (or DATABASE_URL when the app runs on Postgres). Nothing written.
//   pg-to-sqlite   the rollback: the Postgres database (DATABASE_URL) into a new SQLite file, verified, then installed as
//                  the app's SQLite file (the old one kept in <data>/cutover/). Only with MAINTENANCE_MODE=1 and while the
//                  app runs on Postgres (scripts/pg-to-sqlite.js --install).
//
// A task that finished OK is not run again on the next restart (status.json); CUTOVER_TASK_RUN=<any new label> runs it
// again. Remove CUTOVER_TASK once it is done. Exit code: 0 OK, 1 failed or refused (the status says which).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const TASKS = ['files-to-r2', 'sqlite-to-pg', 'verify', 'pg-to-sqlite'];
const flag = v => ['1', 'true', 'yes', 'on'].includes(String(v || '').trim().toLowerCase());

/** The status file: { [task]: { state, run, startedAt, finishedAt, summary } }. */
export function statusPath(dataDir) { return path.join(path.resolve(dataDir), 'cutover', 'status.json'); }
export function readStatus(dataDir) { try { return JSON.parse(fs.readFileSync(statusPath(dataDir), 'utf8')); } catch { return {}; } }
function writeStatus(dataDir, task, entry) {
  const p = statusPath(dataDir);
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  const all = readStatus(dataDir);
  all[task] = entry;
  fs.writeFileSync(p + '.tmp', JSON.stringify(all, null, 2), { mode: 0o600 });
  fs.renameSync(p + '.tmp', p);
}

/** Run one task. -> exit code. env: the process's environment; log(line); fetch: R2's (tests give a fake S3). */
export async function runTask(task, env = process.env, log = l => console.log(l), { fetch: fetchFn } = {}) {
  const say = l => log(`[cutover ${task}] ${l}`);
  if (!TASKS.includes(task)) { say(`unknown task (one of ${TASKS.join(', ')})`); return 1; }
  const { config } = await import('../server/config.js');
  const dataDir = path.resolve(env.BRB_DATA_DIR || config.dataDir);
  const run = String(env.CUTOVER_TASK_RUN || '').trim().slice(0, 64);
  const before = readStatus(dataDir)[task];
  if (before && before.state === 'ok' && (before.run || '') === run) {
    say(`already done at ${before.finishedAt} (CUTOVER_TASK_RUN="${run}"): not run again. Remove CUTOVER_TASK, or set a new CUTOVER_TASK_RUN to run it again.`);
    return 0;
  }
  const onPg = String(env.DB_BACKEND || '').trim().toLowerCase() === 'pg';
  const maintenance = flag(env.MAINTENANCE_MODE);
  const dbEnv = env.BRB_DB !== undefined ? env.BRB_DB : config.db;
  const live = path.resolve(dbEnv && dbEnv !== ':memory:' ? dbEnv : path.join(dataDir, 'brb.db'));
  const startedAt = new Date().toISOString();
  const lines = [];
  const keep = l => { lines.push(l); say(l); };
  writeStatus(dataDir, task, { state: 'running', run, startedAt });
  let code = 1, summary = '';
  try {
    if (task === 'files-to-r2') {
      const { diskBackend } = await import('../server/services/blobstore.js');
      const { r2Backend } = await import('../server/services/blobstore-r2.js');
      const { copyAll } = await import('./files-to-r2.js');
      let target;
      try { target = r2Backend({ env, ...(fetchFn ? { fetch: fetchFn } : {}) }); } catch (e) { summary = 'R2 is not set up'; keep(`refused: ${e.message}`); return (code = 1); }
      const t0 = Date.now();
      const r = await copyAll({ source: diskBackend(dataDir), target, copy: true });
      for (const [kind, k] of Object.entries(r.byKind)) keep(`${kind}: ${k.files} files, ${(k.bytes / 1048576).toFixed(1)} MB; copied ${k.copied}, already there ${k.skipped}, failed ${k.failed}${k.reasons && k.reasons.length ? ` (${k.reasons.join('; ')})` : ''}`);
      summary = `${r.total.files} files: copied ${r.total.copied}, already there ${r.total.skipped}, failed ${r.total.failed} (${Date.now() - t0} ms)`;
      keep(summary);
      code = r.total.failed ? 1 : 0;
    } else if (task === 'sqlite-to-pg') {
      if (!maintenance) { summary = 'refused: MAINTENANCE_MODE is not 1'; keep(`${summary} (set MAINTENANCE_MODE=1 with CUTOVER_TASK, so nothing changes during the copy)`); return (code = 1); }
      if (onPg) { summary = 'refused: the app already runs on Postgres'; keep(`${summary} (DB_BACKEND=pg): the SQLite file is no longer current`); return (code = 1); }
      if (!String(env.CUTOVER_PG_URL || '').trim()) { summary = 'refused: CUTOVER_PG_URL is not set'; keep(summary); return (code = 1); }
      const DC = await import('../server/db/data-copy.js');
      const t0 = Date.now();
      const snap = await DC.snapshotSqlite(live, path.join(dataDir, 'cutover'));
      keep(`snapshot taken in ${Date.now() - t0} ms (${DC.mb(fs.statSync(snap).size)})`);
      try {
        let result = null;
        try {
          result = await DC.sqliteToPg({ sqliteFile: snap, pgUrl: env.CUTOVER_PG_URL.trim(), forceEmptyTarget: flag(env.CUTOVER_FORCE_EMPTY_TARGET), replaceNul: flag(env.CUTOVER_REPLACE_NUL), leaveTables: leaveList(env), log: keep });
        } catch (e) {
          summary = `failed: ${DC.safeError(e)}`; keep(summary);
          for (const l of e.lines || []) keep(`  ${l}`);
          return (code = 1);
        }
        if (!result.ok) { summary = 'failed: the counts or checksums differ'; keep(summary); return (code = 1); }
        // Drift: the live file against the snapshot the copy came from. Maintenance mode stops requests; this shows
        // whether anything else (a timer, a job) wrote while the copy ran.
        const drift = await liveDrift(DC, live, snap, env.CUTOVER_PG_URL.trim(), leaveList(env));
        if (drift.length) { for (const d of drift) keep(`drift: ${d}`); summary = `copied and verified ${result.tables.length} tables, ${result.rows} rows, but ${drift.length} table(s) changed in the SQLite file during the copy`; keep(summary); return (code = 1); }
        summary = `copied and verified ${result.tables.length} tables, ${result.rows} rows in ${result.ms} ms; no drift`;
        keep(summary);
        code = 0;
      } finally { DC.removeSqlite(snap); }
    } else if (task === 'verify') {
      const name = String(env.CUTOVER_PG_URL || '').trim() ? 'CUTOVER_PG_URL' : onPg ? 'DATABASE_URL' : null;
      if (!name) { summary = 'refused: CUTOVER_PG_URL is not set'; keep(summary); return (code = 1); }
      if (!maintenance) keep('MAINTENANCE_MODE is not 1: anything written since the copy shows as a difference');
      const DC = await import('../server/db/data-copy.js');
      let snap = null;
      try {
        // While the app has the file open, read a snapshot of it; on Postgres nothing writes to it.
        if (!onPg) snap = await DC.snapshotSqlite(live, path.join(dataDir, 'cutover'));
        const r = await DC.verifyCopy({ sqliteFile: snap || live, pgUrl: env[name].trim(), replaceNul: flag(env.CUTOVER_REPLACE_NUL), leaveTables: leaveList(env), log: keep });
        summary = r.ok ? `every count and checksum matches (${r.tables.length} tables, ${r.ms} ms)` : `${r.tables.filter(x => !x.ok).length} table(s) differ`;
        keep(summary);
        code = r.ok ? 0 : 1;
      } catch (e) {
        summary = `failed: ${DC.safeError(e)}`; keep(summary);
        for (const l of e.lines || []) keep(`  ${l}`);
        code = 1;
      } finally { if (snap) DC.removeSqlite(snap); }
    } else if (task === 'pg-to-sqlite') {
      if (!maintenance) { summary = 'refused: MAINTENANCE_MODE is not 1'; keep(summary); return (code = 1); }
      if (!onPg) { summary = 'refused: the app runs on SQLite'; keep(`${summary}: the rollback copy runs on the Postgres release`); return (code = 1); }
      const { run: back } = await import('./pg-to-sqlite.js');
      code = await back(['--from-env=DATABASE_URL', '--install'], { ...env, BRB_DATA_DIR: dataDir, BRB_DB: live }, keep);
      summary = code === 0 ? 'copied, verified and installed: deploy the SQLite release now (DB_BACKEND unset)' : 'failed (the app\'s SQLite file was not touched)';
      keep(summary);
    }
    return code;
  } catch (e) {
    const { safeError } = await import('../server/db/data-copy.js');
    summary = `failed: ${safeError(e)}`; keep(summary);
    return (code = 1);
  } finally {
    writeStatus(dataDir, task, { state: code === 0 ? 'ok' : 'failed', run, startedAt, finishedAt: new Date().toISOString(), summary });
  }
}

/** Tables whose rows changed in the live SQLite file since the snapshot. -> [line]. */
/** CUTOVER_LEAVE_TABLES=a,b: tables only the SQLite file has (leftovers no code uses) that the copy leaves behind. */
export function leaveList(env) { return String(env.CUTOVER_LEAVE_TABLES || '').split(',').map(s => s.trim()).filter(s => /^[a-z_][a-z0-9_]{0,62}$/.test(s)); }

async function liveDrift(DC, live, snap, pgUrl, leave = []) {
  const Database = (await import('better-sqlite3')).default;
  const c = await DC.connectPg(pgUrl);
  let plan;
  const a = new Database(snap, { readonly: true, fileMustExist: true });
  try { plan = DC.makePlan(DC.sqliteSchema(a), await DC.pgSchema(c), leave); } finally { await c.end().catch(() => {}); }
  const sa = DC.sqliteChecksums(a, plan);
  a.close();
  const b = new Database(live, { readonly: true, fileMustExist: true });
  let sb;
  try { sb = DC.sqliteChecksums(b, plan); } finally { b.close(); }
  return DC.compare(plan, sa, sb).tables.filter(x => !x.ok).map(x => `${x.name}: ${x.sourceRows} rows in the copy, ${x.targetRows} now`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exit(await runTask(String(process.argv[2] || process.env.CUTOVER_TASK || '').trim()));
}
