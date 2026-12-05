// Copies the SQLite database into Postgres and verifies the copy (docs/plans/zero-downtime-deploys.md section 4 "Data
// copy and verification" and section 6, PR 5; docs/decisions.md "Zero-downtime deploys: the data copy (5 Dec 2026)").
// The work is server/db/data-copy.js; on Render it runs inside the web service (the only place with the disk) through
// CUTOVER_TASK=sqlite-to-pg (scripts/cutover-task.js), but it is an ordinary script for a rehearsal on any machine.
//
//   node scripts/sqlite-to-pg.js                       copy <BRB_DATA_DIR>/brb.db (or BRB_DB) into $CUTOVER_PG_URL
//   node scripts/sqlite-to-pg.js --verify-only         counts and checksums of both sides, nothing written
//   Options: --from=<sqlite file>   --to-env=<NAME of the variable holding the Postgres URL> (default CUTOVER_PG_URL)
//            --no-snapshot           read the file itself (only when nothing writes to it); by default a consistent
//                                    snapshot (better-sqlite3 backup()) goes to --snapshot-dir (default <data>/cutover)
//                                    first and is removed afterwards
//            --force-empty-target    TRUNCATE a target that already holds rows (a rehearsal run again); refused when
//                                    the target is the database this process's app runs on (DB_BACKEND=pg)
//            --replace-nul           a NUL character in text becomes U+FFFD (counted and reported) instead of a refusal
//
// The target's schema is server/migrations-pg/ (migrated here first, under its advisory lock). The URL is read from the
// environment, never from the command line (ps shows arguments), and never printed. Output: table names, row counts,
// checksums and timings only. Exit 0 when every count and checksum matches, 1 on any mismatch, refusal or failure,
// 2 for a usage error.
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function parseArgs(argv) {
  const o = { from: null, toEnv: 'CUTOVER_PG_URL', snapshot: true, snapshotDir: null, force: false, replaceNul: false, verifyOnly: false, bad: [] };
  for (const a of argv) {
    if (a.startsWith('--from=')) o.from = a.slice(7);
    else if (a.startsWith('--to-env=')) o.toEnv = a.slice(9);
    else if (a === '--no-snapshot') o.snapshot = false;
    else if (a.startsWith('--snapshot-dir=')) o.snapshotDir = a.slice(15);
    else if (a === '--force-empty-target') o.force = true;
    else if (a === '--replace-nul') o.replaceNul = true;
    else if (a === '--verify-only') o.verifyOnly = true;
    else o.bad.push(a);
  }
  if (!/^[A-Z][A-Z0-9_]*$/.test(o.toEnv)) o.bad.push('--to-env');
  return o;
}

/** Run with these arguments and environment. -> exit code. log(line) gets every line of output. */
export async function run(argv, env = process.env, log = l => console.log(l)) {
  const o = parseArgs(argv);
  if (o.bad.length) { log(`Unknown or bad option(s): ${o.bad.join(' ')} (see the top of scripts/sqlite-to-pg.js)`); return 2; }
  const { config } = await import('../server/config.js');
  const DC = await import('../server/db/data-copy.js');
  const url = (env[o.toEnv] || '').trim();
  if (!url) { log(`${o.toEnv} is not set: it must hold the target Postgres connection string`); return 2; }
  const dataDir = env.BRB_DATA_DIR || config.dataDir, dbEnv = env.BRB_DB !== undefined ? env.BRB_DB : config.db;
  const from = path.resolve(o.from || (dbEnv && dbEnv !== ':memory:' ? dbEnv : path.join(dataDir, 'brb.db')));
  if (!fs.existsSync(from)) { log('The SQLite file is not there'); return 2; }
  if (o.force && env.DB_BACKEND === 'pg' && (env.DATABASE_URL || '').trim() === url) {
    log(`Refusing --force-empty-target: ${o.toEnv} is the database this app runs on (DB_BACKEND=pg, DATABASE_URL)`);
    return 1;
  }
  let snap = null;
  try {
    let source = from;
    if (o.snapshot) {
      const t0 = Date.now();
      snap = await DC.snapshotSqlite(from, path.resolve(o.snapshotDir || path.join(dataDir, 'cutover')));
      source = snap;
      log(`snapshot taken in ${Date.now() - t0} ms (${DC.mb(fs.statSync(snap).size)})`);
    }
    const r = o.verifyOnly
      ? await DC.verifyCopy({ sqliteFile: source, pgUrl: url, replaceNul: o.replaceNul, log })
      : await DC.sqliteToPg({ sqliteFile: source, pgUrl: url, forceEmptyTarget: o.force, replaceNul: o.replaceNul, log });
    log(r.ok ? `OK: ${r.tables.length} tables${r.rows !== undefined ? `, ${r.rows} rows` : ''}, every count and checksum matches (${r.ms} ms)` : 'FAILED: the counts or checksums differ');
    return r.ok ? 0 : 1;
  } catch (e) {
    log(`FAILED: ${DC.safeError(e)}`);
    for (const l of e.lines || []) log(`  ${l}`);
    return 1;
  } finally {
    if (snap) DC.removeSqlite(snap);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exit(await run(process.argv.slice(2)));
