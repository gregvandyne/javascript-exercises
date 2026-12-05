// A throwaway Postgres database per process, for the tests on Postgres (`npm run test:pg`, scripts/test-pg.js). With
// DB_BACKEND=pg and BRB_DB=:memory: (what tests/unit/_setup.js sets for SQLite's in-memory database) each process gets
// a database of its own on the server at DATABASE_URL: a copy of a template that has every Postgres migration
// (CREATE DATABASE ... TEMPLATE, tens of milliseconds), dropped again when the process ends. The template's name holds
// a hash of the migration files, so a changed schema builds a new one. Never point DATABASE_URL at a real database for
// this: it creates and drops databases (scripts/test-pg.js refuses a remote host).
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { pgMigrations, migratePg } from './pg-migrate.js';

export const SCRATCH_PREFIX = 'oomba_t_';
// The run a scratch database belongs to (scripts/test-pg.js sets it), so a run drops its own and never another's.
const runPrefix = (run = process.env.PG_TEST_RUN || 'x') => `${SCRATCH_PREFIX}${String(run).replace(/\W/g, '').slice(0, 12)}_`;
export const TEMPLATE_PREFIX = 'oomba_tpl_';

const withDb = (url, name) => { const u = new URL(url); u.pathname = `/${name}`; return u.toString(); };
const quote = s => `"${s.replace(/"/g, '""')}"`;

async function adminClient(url) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  return c;
}

// Test databases only (never a migration): the SQLite catalogue reads the tests use to check a table, an index, a
// column or a foreign key exists, read from Postgres's catalogue: `sqlite_master` (type, name, tbl_name),
// `pragma_table_info(table)` (name, type, dflt_value; the baseline's stand-in `rowid` column left out, as SQLite's
// is) and `pragma_foreign_key_list(table)` (table, from, to, on_delete).
const TEST_SHIM = `
CREATE VIEW sqlite_master AS
  SELECT CASE c.relkind WHEN 'i' THEN 'index' ELSE 'table' END::text AS type, c.relname::text AS name,
    COALESCE(t.relname, c.relname)::text AS tbl_name
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace AND n.nspname='public'
  LEFT JOIN pg_index x ON x.indexrelid=c.oid LEFT JOIN pg_class t ON t.oid=x.indrelid
  WHERE c.relkind IN ('r','i') AND c.relname<>'schema_migrations';
CREATE FUNCTION pragma_table_info(tbl text) RETURNS TABLE(name text, type text, dflt_value text) LANGUAGE sql STABLE AS $$
  SELECT column_name::text, upper(udt_name::text), regexp_replace(column_default, '::[a-z ]+$', '')
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name=tbl AND column_name<>'rowid' ORDER BY ordinal_position $$;
CREATE FUNCTION pragma_foreign_key_list(tbl text) RETURNS TABLE("table" text, "from" text, "to" text, on_delete text)
LANGUAGE sql STABLE AS $$
  SELECT t.relname::text, a.attname::text, b.attname::text,
    CASE k.confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' WHEN 'r' THEN 'RESTRICT' ELSE 'NO ACTION' END
  FROM pg_constraint k JOIN pg_class s ON s.oid=k.conrelid JOIN pg_class t ON t.oid=k.confrelid
  JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=k.conkey[1] JOIN pg_attribute b ON b.attrelid=k.confrelid AND b.attnum=k.confkey[1]
  WHERE k.contype='f' AND s.relname=tbl $$;
`;

/** The template database's name for the current migration files. */
export function templateName() {
  const h = crypto.createHash('sha1').update(TEST_SHIM);
  for (const m of pgMigrations()) h.update(m.name).update('\0').update(m.sql).update('\0');
  return TEMPLATE_PREFIX + h.digest('hex').slice(0, 12);
}

/** Make the template once (one process at a time, under an advisory lock). */
export async function ensureTemplate(url) {
  const name = templateName();
  const admin = await adminClient(url);
  try {
    await admin.query("SELECT pg_advisory_lock(hashtextextended('oomba:scratch-template', 0))");
    try {
      const has = (await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [name])).rowCount;
      if (!has) {
        await admin.query(`CREATE DATABASE ${quote(name + '_new')}`).catch(async e => {
          if (!/already exists/.test(e.message)) throw e;
          await admin.query(`DROP DATABASE ${quote(name + '_new')} WITH (FORCE)`);
          await admin.query(`CREATE DATABASE ${quote(name + '_new')}`);
        });
        const c = new pg.Client({ connectionString: withDb(url, name + '_new') });
        await c.connect();
        try { await migratePg(c); await c.query(TEST_SHIM); } finally { await c.end(); }
        // Built under another name and renamed when complete: a crash halfway never leaves a broken template.
        await admin.query(`ALTER DATABASE ${quote(name + '_new')} RENAME TO ${quote(name)}`);
      }
    } finally {
      await admin.query("SELECT pg_advisory_unlock(hashtextextended('oomba:scratch-template', 0))").catch(() => {});
    }
  } finally { await admin.end(); }
  return name;
}

/** A fresh database for this process. -> its connection string. Dropped when the process ends. */
export async function scratchDatabase(url) {
  const tpl = await ensureTemplate(url);
  const name = `${runPrefix()}${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const admin = await adminClient(url);
  try {
    for (let i = 0; ; i++) {
      try { await admin.query(`CREATE DATABASE ${quote(name)} TEMPLATE ${quote(tpl)}`); break; }
      catch (e) {
        // Another process copying the template at the same moment: try again shortly.
        if (i > 50 || !/being accessed by other users/.test(e.message)) throw e;
        await new Promise(r => setTimeout(r, 50 + Math.random() * 100));
      }
    }
  } finally { await admin.end(); }
  // Dropped once the process has exited, by a detached process of its own: `beforeExit` comes whenever the event loop
  // runs dry, which a test file's gaps can do with work still to come (its database then vanished under it).
  process.once('exit', () => {
    try {
      spawn(process.execPath, [fileURLToPath(import.meta.url)], {
        detached: true, stdio: 'ignore', env: { ...process.env, PG_SCRATCH_DROP_URL: url, PG_SCRATCH_DROP: name },
      }).unref();
    } catch { /* scripts/test-pg.js drops what is left at the end of the run */ }
  });
  return withDb(url, name);
}

// `PG_SCRATCH_DROP=<name> PG_SCRATCH_DROP_URL=<url> node server/db/pg-scratch.js`: drop one scratch database (above).
if (process.env.PG_SCRATCH_DROP && process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = process.env.PG_SCRATCH_DROP;
  if (name.startsWith(SCRATCH_PREFIX)) {
    const a = await adminClient(process.env.PG_SCRATCH_DROP_URL);
    try { await a.query(`DROP DATABASE IF EXISTS ${quote(name)} WITH (FORCE)`); } catch { /* left for test-pg.js */ } finally { await a.end(); }
  }
}

/** The database of a data folder, for the tests that start the real server on a folder of their own (a restart keeps
 *  it, like brb.db in the folder): `oomba_t_<run>_f_<hash of the folder>`, made from the template the first time.
 *  scripts/test-pg.js turns this on (PG_TEST_FOLDER_DBS=1) and drops them at the end. -> its connection string. */
export async function folderDatabase(url, dir) {
  const tpl = await ensureTemplate(url);
  const name = `${runPrefix()}f_${crypto.createHash('sha1').update(String(dir)).digest('hex').slice(0, 16)}`;
  const admin = await adminClient(url);
  try {
    for (let i = 0; ; i++) {
      if ((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [name])).rowCount) break;
      try { await admin.query(`CREATE DATABASE ${quote(name)} TEMPLATE ${quote(tpl)}`); break; }
      catch (e) {
        if (/already exists/.test(e.message)) break;
        if (i > 50 || !/being accessed by other users/.test(e.message)) throw e;
        await new Promise(r => setTimeout(r, 50 + Math.random() * 100));
      }
    }
  } finally { await admin.end(); }
  return withDb(url, name);
}

/** Drop one run's scratch databases (scripts/test-pg.js, at the end of its run), or with `all` every scratch database
 *  and every template but the current one (`node scripts/test-pg.js --clean`: what crashed runs left; never while
 *  another run is going). */
export async function dropScratch(url, { run = null, all = false } = {}) {
  const admin = await adminClient(url);
  try {
    const keep = templateName(), mine = runPrefix(run ?? undefined);
    const rows = (await admin.query("SELECT datname FROM pg_database WHERE datname LIKE 'oomba\\_t%'")).rows;
    for (const { datname } of rows) {
      const drop = all ? (datname.startsWith(SCRATCH_PREFIX) || (datname.startsWith(TEMPLATE_PREFIX) && datname !== keep))
        : datname.startsWith(mine);
      if (drop) await admin.query(`DROP DATABASE IF EXISTS ${quote(datname)} WITH (FORCE)`);
    }
  } finally { await admin.end(); }
}
