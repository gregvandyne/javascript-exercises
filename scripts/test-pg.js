// The unit and safety suites on Postgres (`npm run test:pg`; docs/plans/zero-downtime-deploys.md PR 3). Every test
// process gets a throwaway database of its own, copied from a template with the Postgres schema
// (server/db/pg-scratch.js); this script builds the template once, runs `node --test` with DB_BACKEND=pg, then drops
// this run's databases (runs side by side never touch each other's).
//
//   PG_TEST_URL=postgres://postgres@127.0.0.1:5432/postgres npm run test:pg            the whole suite
//   PG_TEST_URL=... node scripts/test-pg.js tests/unit/db-async.test.js                some files
//   PG_TEST_URL=... node scripts/test-pg.js --clean ...                                 first drop what crashed runs left
//
// PG_TEST_URL (or DATABASE_URL) must point at a local server you can create databases on: a remote host is refused
// (never a Render database). Without a Postgres server: see docs/plans/zero-downtime-deploys.md "Running the suite on
// Postgres" (apt-get install postgresql, or the postgres:17 Docker image). PG_ERROR_LOG=<file> lists every statement
// Postgres refused (server/db/pg.js).
process.env.DB_BACKEND = 'pg';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = process.env.PG_TEST_URL || process.env.DATABASE_URL;
if (!url) { console.error('test:pg needs PG_TEST_URL (a local Postgres you can create databases on)'); process.exit(2); }
const host = new URL(url).hostname;
if (!['localhost', '127.0.0.1', '::1', '[::1]', ''].includes(host) && process.env.PG_TEST_ANY_HOST !== '1') {
  console.error(`test:pg creates and drops databases: refusing ${host} (a local server only; PG_TEST_ANY_HOST=1 for a CI service container)`);
  process.exit(2);
}
const { ensureTemplate, dropScratch } = await import('../server/db/pg-scratch.js');
const args = process.argv.slice(2);
// --clean: first drop what earlier runs left (a crashed run's databases, old templates). Never while another runs.
if (args.includes('--clean')) await dropScratch(url, { all: true });
const run = String(process.pid);
await ensureTemplate(url);
// A test that starts the real server on a data folder of its own (BRB_DB='') gets that folder's database
// (PG_TEST_FOLDER_DBS: server/db/pg-scratch.js folderDatabase), kept across the server's restarts, never the database
// named in PG_TEST_URL; dropped at the end like the rest.
// Files only SQLite can run: they read the database file or the SQLite catalogue throughout (single tests of that kind
// are skipped in place: tests/unit/_backend.js sqliteOnly).
const SQLITE_ONLY = new Set(['tests/unit/builder-restart.test.js', 'tests/unit/data-size.test.js', 'tests/unit/hot-indexes.test.js']);

const files = args.filter(a => !a.startsWith('--'));
const flags = args.filter(a => a.startsWith('--') && a !== '--clean');
const glob = dir => fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.test.js')).sort().map(f => path.join(dir, f));
const list = files.length ? files : [...glob('tests/unit'), ...glob('tests/safety')].filter(f => !SQLITE_ONLY.has(f));
const env = { ...process.env, DB_BACKEND: 'pg', DATABASE_URL: url, PG_TEST_FOLDER_DBS: '1', PG_TEST_RUN: run, PG_POOL_MAX: process.env.PG_POOL_MAX || '3' };
const child = spawn(process.execPath, ['--test', ...flags, ...list], { cwd: ROOT, env, stdio: 'inherit' });
const code = await new Promise(r => child.on('exit', (c, sig) => r(c ?? (sig ? 1 : 0))));
await dropScratch(url, { run }).catch(e => console.error('dropping the test databases:', e.message));
process.exit(code);
