// Postgres schema changes reach databases that already exist (docs/decisions.md "Postgres schema changes are new
// migration files, never only the baseline (5 Dec 2026)"). tests/fixtures/pg-cutover/ holds server/migrations-pg/ as
// staging and production first ran it (the cutover, 5 Dec 2026). A database migrated with those files and then with
// today's must have the same tables (and their UNLOGGED-ness), columns and indexes as one built from today's files.
// Regenerating 0000_baseline.sql alone changes only the fresh database, and fails here. Postgres run only.
import fs from 'node:fs';
import path from 'node:path';
process.env.BRB_SILENT = '1';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PG } from './_backend.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OLD = path.join(ROOT, 'tests/fixtures/pg-cutover');

test('a database from the cutover\'s migrations, brought up to date, has the schema of a new one', { skip: !PG && 'Postgres run (npm run test:pg)' }, async () => {
  assert.ok(fs.existsSync(path.join(OLD, '0000_baseline.sql')));
  const pg = (await import('pg')).default;
  const { migratePg } = await import('../../server/db/pg-migrate.js');
  const base = process.env.DATABASE_URL;
  const tag = `${String(process.env.PG_TEST_RUN || 'x').replace(/\W/g, '').slice(0, 12)}_${process.pid}`;
  const names = { up: `oomba_t_${tag}_up`, fresh: `oomba_t_${tag}_fr` };
  const admin = new pg.Client({ connectionString: base }); await admin.connect();
  const url = n => { const u = new URL(base); u.pathname = `/${n}`; return u.toString(); };
  const schema = async pool => {
    const t = await pool.query("SELECT c.relname, c.relpersistence FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1");
    const c = await pool.query("SELECT table_name, column_name, data_type, is_nullable, collation_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2");
    const i = await pool.query("SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1");
    return { tables: t.rows.map(r => `${r.relname} ${r.relpersistence}`), columns: c.rows.map(r => Object.values(r).join(' ')), indexes: i.rows.map(r => r.indexdef) };
  };
  try {
    for (const n of Object.values(names)) { await admin.query(`DROP DATABASE IF EXISTS ${n}`); await admin.query(`CREATE DATABASE ${n}`); }
    const up = new pg.Pool({ connectionString: url(names.up) }), fresh = new pg.Pool({ connectionString: url(names.fresh) });
    try {
      assert.deepEqual(await migratePg(up, { dir: OLD }), ['0000_baseline', '0001_sqlite_compat']);
      await migratePg(up);
      await migratePg(fresh);
      const a = await schema(up), b = await schema(fresh);
      assert.deepEqual(a.tables, b.tables, 'tables');
      assert.deepEqual(a.columns, b.columns, 'columns');
      assert.deepEqual(a.indexes, b.indexes, 'indexes');
    } finally { await up.end(); await fresh.end(); }
  } finally {
    for (const n of Object.values(names)) await admin.query(`DROP DATABASE IF EXISTS ${n}`);
    await admin.end();
  }
});
