// Copies the Postgres database back into a new SQLite file and verifies it: the rollback after the cutover
// (docs/plans/zero-downtime-deploys.md section 6 step 5, PR 5; docs/decisions.md "Zero-downtime deploys: the data copy
// (5 Dec 2026)"). The work is server/db/data-copy.js pgToSqlite; on Render it runs inside the web service through
// CUTOVER_TASK=pg-to-sqlite (scripts/cutover-task.js).
//
//   node scripts/pg-to-sqlite.js                       $CUTOVER_PG_URL (or DATABASE_URL when DB_BACKEND=pg) into
//                                                      <data>/cutover/brb-from-pg-<time>.db
//   Options: --from-env=<NAME of the variable holding the Postgres URL>
//            --to=<new file>      never an existing file
//            --install            after a verified copy, put it where the app's SQLite file lives: the old brb.db (and
//                                 its -wal/-shm) moves to <data>/cutover/brb-before-rollback-<time>.db, never deleted.
//                                 Only while this app runs on Postgres (DB_BACKEND=pg), so nothing holds the file open.
//
// The new file is built by server/db.js migrate() (so it is exactly what the SQLite release expects), the rows its
// migrations insert removed, then every table copied from one REPEATABLE READ snapshot of Postgres, AUTOINCREMENT
// counters kept at least at Postgres's sequences, foreign keys and quick_check run, and the counts and checksums
// compared. A Postgres-only migration made after the cutover makes the schemas differ: refused (it needs its own way
// back). Prints table names, counts, checksums and timings only. Exit 0 when everything matches, 1 otherwise, 2 for a
// usage error.
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function parseArgs(argv) {
  const o = { fromEnv: null, to: null, install: false, bad: [] };
  for (const a of argv) {
    if (a.startsWith('--from-env=')) o.fromEnv = a.slice(11);
    else if (a.startsWith('--to=')) o.to = a.slice(5);
    else if (a === '--install') o.install = true;
    else o.bad.push(a);
  }
  if (o.fromEnv && !/^[A-Z][A-Z0-9_]*$/.test(o.fromEnv)) o.bad.push('--from-env');
  return o;
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

/** Run with these arguments and environment. -> exit code. */
export async function run(argv, env = process.env, log = l => console.log(l)) {
  const o = parseArgs(argv);
  if (o.bad.length) { log(`Unknown or bad option(s): ${o.bad.join(' ')} (see the top of scripts/pg-to-sqlite.js)`); return 2; }
  const { config } = await import('../server/config.js');
  const DC = await import('../server/db/data-copy.js');
  const onPg = (env.DB_BACKEND || '').trim().toLowerCase() === 'pg';
  const name = o.fromEnv || ((env.CUTOVER_PG_URL || '').trim() ? 'CUTOVER_PG_URL' : onPg ? 'DATABASE_URL' : 'CUTOVER_PG_URL');
  const url = (env[name] || '').trim();
  if (!url) { log(`${name} is not set: it must hold the Postgres connection string to copy from`); return 2; }
  const dataDir = path.resolve(env.BRB_DATA_DIR || config.dataDir), dbEnv = env.BRB_DB !== undefined ? env.BRB_DB : config.db;
  const live = path.resolve(dbEnv && dbEnv !== ':memory:' ? dbEnv : path.join(dataDir, 'brb.db'));
  const dir = path.join(dataDir, 'cutover');
  const to = path.resolve(o.to || path.join(dir, `brb-from-pg-${stamp()}.db`));
  if (fs.existsSync(to)) { log('The new SQLite file is already there: refusing to overwrite it'); return 2; }
  if (o.install && !onPg) { log('Refusing --install: this app runs on SQLite (it holds the file open). Install only from the Postgres release, in maintenance mode.'); return 1; }
  if (o.install && to === live) { log('Refusing --install with --to the live file'); return 2; }
  // Room on the disk: about the size of Postgres's tables (an estimate on the high side: SQLite is denser).
  try {
    const c = await DC.connectPg(url, 'oomba-data-copy-size');
    let need = 0;
    try { need = Number((await c.query("SELECT COALESCE(SUM(pg_total_relation_size(c.oid)), 0) AS b FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace AND n.nspname='public' WHERE c.relkind='r'")).rows[0].b); }
    finally { await c.end().catch(() => {}); }
    fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    const free = DC.freeBytes(path.dirname(to));
    if (free !== null && free < need + 16 * 1048576) { log(`Not enough disk: Postgres holds about ${DC.mb(need)}, ${DC.mb(free)} free`); return 1; }
    const r = await DC.pgToSqlite({ pgUrl: url, sqliteFile: to, log });
    if (!r.ok) { log('FAILED: the counts or checksums differ (the new file was removed)'); return 1; }
    fs.chmodSync(to, 0o600);
    log(`OK: ${r.tables.length} tables, ${r.rows} rows, every count and checksum matches (${r.ms} ms); written to ${path.basename(to)}`);
    if (o.install) {
      const aside = path.join(dir, `brb-before-rollback-${stamp()}.db`);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const s of ['', '-wal', '-shm']) if (fs.existsSync(live + s)) fs.renameSync(live + s, aside + s);
      fs.renameSync(to, live);
      log(`installed: the new file is now ${path.basename(live)}; the old one is ${path.relative(dataDir, aside)}`);
    }
    return 0;
  } catch (e) {
    log(`FAILED: ${DC.safeError(e)}`);
    for (const l of e.lines || []) log(`  ${l}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exit(await run(process.argv.slice(2)));
