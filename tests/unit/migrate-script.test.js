// scripts/migrate.js (docs/plans/zero-downtime-deploys.md PR 4): the migrations run, then the process exits, so it can
// be the deploy's pre-deploy step; a second run applies nothing. On SQLite a database file of its own; on Postgres
// (npm run test:pg) an empty database of its own on the test server, dropped afterwards.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'brb-migrate-test-'));
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1';
process.env.BRB_DATA_DIR = path.join(TMP, 'data');
import test from 'node:test';
import assert from 'node:assert/strict';
import { PG } from './_backend.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const run = env => execFileSync(process.execPath, ['scripts/migrate.js'], { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 120e3 });
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('migrate.js on SQLite: every migration on a new file, then nothing; the file is ready for the app', { skip: PG && 'SQLite run' }, async () => {
  const file = path.join(TMP, 'm.db');
  const env = { DB_BACKEND: 'sqlite', BRB_DB: file, BRB_DATA_DIR: TMP };
  const first = run(env);
  assert.match(first, /^migrate: SQLite \(file\), applied \d+: 0001_init/);
  assert.ok(first.includes('0166_claims'));
  assert.equal(run(env).trim(), 'migrate: SQLite, nothing to apply');
  const Database = (await import('better-sqlite3')).default;
  const d = new Database(file, { readonly: true });
  try { assert.ok(d.prepare("SELECT 1 FROM migrations WHERE name='0001_init'").get()); } finally { d.close(); }
});

test('migrate.js on Postgres: the files in order on an empty database, then nothing; never prints the address', { skip: !PG && 'Postgres run (npm run test:pg)' }, async () => {
  const pg = (await import('pg')).default;
  const base = process.env.DATABASE_URL;
  const name = `oomba_t_${String(process.env.PG_TEST_RUN || 'x').replace(/\W/g, '').slice(0, 12)}_mig${process.pid}`;
  const admin = new pg.Client({ connectionString: base }); await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name}`); await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(base); u.pathname = `/${name}`;
  try {
    const first = run({ DB_BACKEND: 'pg', DATABASE_URL: u.toString(), PG_TEST_FOLDER_DBS: '' });
    assert.match(first, /^migrate: Postgres, applied \d+: 0000_baseline, 0001_sqlite_compat/);
    assert.ok(!first.includes(u.host), 'no address in the output');
    assert.equal(run({ DB_BACKEND: 'pg', DATABASE_URL: u.toString(), PG_TEST_FOLDER_DBS: '' }).trim(), 'migrate: Postgres, nothing to apply');
    const c = new pg.Client({ connectionString: u.toString() }); await c.connect();
    try { assert.ok((await c.query("SELECT 1 FROM schema_migrations WHERE name='0000_baseline'")).rows.length); } finally { await c.end(); }
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).catch(() => {});
    await admin.end();
  }
});

test('migrate.js without DATABASE_URL on Postgres: a clear failure, exit 1', { skip: !PG && 'Postgres run (npm run test:pg)' }, () => {
  assert.throws(() => run({ DB_BACKEND: 'pg', DATABASE_URL: '' }), e => e.status === 1 && /DATABASE_URL/.test(String(e.stderr)));
});
