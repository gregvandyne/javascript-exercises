// Postgres schema migrations (docs/plans/zero-downtime-deploys.md "Schema and dialect", PR 3). The schema is the files
// in server/migrations-pg/, run in name order, each once, each in its own transaction, recorded in schema_migrations.
// 0000_baseline.sql is the final SQLite schema (scripts/pg-baseline.js); every later change is a new Postgres-only
// file (expand/contract: it must keep the release before it working). The SQLite MIGRATIONS in server/db.js are frozen
// once production is on Postgres. A session advisory lock lets one process migrate at a time (two instances booting
// at once, or a test run's processes building the template); PR 4 moves the run to the deploy's pre-deploy step
// (scripts/migrate.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations-pg');

/** The migration files, in order: [{ name, sql }]. */
export function pgMigrations(dir = MIGRATIONS_DIR) {
  return fs.readdirSync(dir).filter(f => /^\d{4}_[\w-]+\.sql$/.test(f)).sort()
    .map(f => ({ name: f.replace(/\.sql$/, ''), sql: fs.readFileSync(path.join(dir, f), 'utf8') }));
}

/** Run the migrations not yet applied, on a pg Pool or Client. -> the names applied now. */
export async function migratePg(pool, { dir = MIGRATIONS_DIR, now = Date.now } = {}) {
  const client = typeof pool.totalCount === 'number' ? await pool.connect() : pool; // a Pool, or a connected Client
  const ran = [];
  try {
    await client.query("SELECT pg_advisory_lock(hashtextextended('oomba:schema_migrations', 0))");
    try {
      await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL)');
      const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));
      for (const m of pgMigrations(dir)) {
        if (done.has(m.name)) continue;
        await client.query('BEGIN');
        try {
          await client.query(m.sql);
          await client.query('INSERT INTO schema_migrations(name, applied_at) VALUES ($1, $2)', [m.name, now()]);
          await client.query('COMMIT');
        } catch (e) {
          await client.query('ROLLBACK').catch(() => {});
          throw new Error(`Postgres migration ${m.name} failed: ${e.message}`);
        }
        ran.push(m.name);
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock(hashtextextended('oomba:schema_migrations', 0))").catch(() => {});
    }
  } finally {
    if (client !== pool) client.release();
  }
  return ran;
}
