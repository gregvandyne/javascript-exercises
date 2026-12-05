// How much is on the persistent disk and in the database (docs/plans/zero-downtime-deploys.md, PR 0: "Data size
// isn't recorded anywhere; measuring it is Phase 0"). Used by scripts/data-size.js, which the owner runs from the
// service's shell. It reports sizes and counts only: never a file's name (ids are file names), never a row, never a
// value. Table and column names come from our own schema.
// - Files: per top-level folder of the data folder (avatars, shots, dash-pictures, uploads, stories, tts, backups...):
//   how many files, their bytes, the biggest one's bytes. Folders we did not make are counted together as "other".
// - Database: the file and its -wal/-shm, page size and free pages, and per table its rows and bytes (table plus its
//   indexes, from SQLite's dbstat when it is there), plus the big columns' bytes (the BLOBs and game HTML).
// - The disk: its size and free space (statfs), when the platform has it.
// - On Postgres (DB_BACKEND=pg, or --pg-env=NAME for another database such as the cutover's target): per table its rows
//   and pg_total_relation_size, the database's size and the big columns (measurePg).
// The database is opened read-only (no migrations, no writes); it is safe while the site runs.
import fs from 'node:fs';
import path from 'node:path';

/** Top-level names in the data folder that we make (docs/plans/zero-downtime-deploys.md "Files on /data"). */
export const KNOWN = ['avatars', 'shots', 'dash-pictures', 'uploads', 'stories', 'tts', 'backups', 'move'];
export const DB_FILES = ['brb.db', 'brb.db-wal', 'brb.db-shm'];
/** Columns that hold most of the bytes: [table, column]. */
export const BIG_COLUMNS = [['game_versions', 'html'], ['made_book_pics', 'bytes'], ['flash_pics', 'bytes'], ['oomba_files', 'bytes']];

/** Count and size every file under dir (no symlinks followed). -> { files, bytes, largest } */
export function walk(dir) {
  const out = { files: 0, bytes: 0, largest: 0 };
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const s = walk(p); out.files += s.files; out.bytes += s.bytes; out.largest = Math.max(out.largest, s.largest); }
    else if (e.isFile()) { let size = 0; try { size = fs.statSync(p).size; } catch { /* gone meanwhile */ } out.files++; out.bytes += size; out.largest = Math.max(out.largest, size); }
  }
  return out;
}

/** The data folder, folder by folder. -> { exists, folders: [{ name, files, bytes, largest }], dbFiles: [{ name, bytes }], total: { files, bytes } } */
export function measureFiles(root) {
  const res = { exists: false, folders: [], dbFiles: [], total: { files: 0, bytes: 0 } };
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); res.exists = true; } catch { return res; }
  const other = { name: 'other', files: 0, bytes: 0, largest: 0 };
  for (const e of entries) {
    const p = path.join(root, e.name);
    let s;
    if (e.isDirectory()) s = walk(p);
    else if (e.isFile()) { const size = fs.statSync(p).size; s = { files: 1, bytes: size, largest: size }; }
    else continue;
    if (e.isFile() && DB_FILES.includes(e.name)) res.dbFiles.push({ name: e.name, bytes: s.bytes });
    else if (e.isDirectory() && KNOWN.includes(e.name)) res.folders.push({ name: e.name, ...s });
    else { other.files += s.files; other.bytes += s.bytes; other.largest = Math.max(other.largest, s.largest); }
    res.total.files += s.files; res.total.bytes += s.bytes;
  }
  res.folders.sort((a, b) => KNOWN.indexOf(a.name) - KNOWN.indexOf(b.name));
  if (other.files) res.folders.push(other);
  return res;
}

/** The disk holding dir: { bytes, free } or null. */
export function measureDisk(dir) {
  try { const s = fs.statfsSync(dir); return { bytes: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch { return null; }
}

const ident = s => `"${String(s).replace(/"/g, '""')}"`;
/** The database, table by table, from an open better-sqlite3 handle. Read-only queries. */
export function measureDb(db) {
  const pragma = n => db.pragma(n, { simple: true });
  const res = { pageSize: pragma('page_size'), pages: pragma('page_count'), freePages: pragma('freelist_count'), tables: [], bigColumns: [], dbstat: false };
  res.bytes = res.pageSize * res.pages;
  const objects = db.prepare("SELECT type, name, tbl_name FROM sqlite_master WHERE type IN ('table','index') AND name NOT LIKE 'sqlite_%'").all();
  const tableOf = new Map(objects.map(o => [o.name, o.tbl_name]));
  const bytes = new Map();
  try {
    for (const r of db.prepare('SELECT name, SUM(pgsize) AS b FROM dbstat GROUP BY name').all()) {
      const t = tableOf.get(r.name);
      if (t) bytes.set(t, (bytes.get(t) || 0) + r.b);
    }
    res.dbstat = true;
  } catch { /* SQLite built without dbstat: rows only */ }
  for (const o of objects) {
    if (o.type !== 'table') continue;
    let rows = null;
    try { rows = db.prepare(`SELECT COUNT(*) AS n FROM ${ident(o.name)}`).get().n; } catch { /* a virtual table we cannot count */ }
    res.tables.push({ name: o.name, rows, bytes: res.dbstat ? bytes.get(o.name) || 0 : null });
  }
  res.tables.sort((a, b) => (b.bytes || 0) - (a.bytes || 0) || (b.rows || 0) - (a.rows || 0) || a.name.localeCompare(b.name));
  const has = new Set(res.tables.map(t => t.name));
  for (const [t, c] of BIG_COLUMNS) {
    if (!has.has(t)) continue;
    try {
      const r = db.prepare(`SELECT COUNT(${ident(c)}) AS n, COALESCE(SUM(LENGTH(${ident(c)})), 0) AS b, COALESCE(MAX(LENGTH(${ident(c)})), 0) AS m FROM ${ident(t)}`).get();
      res.bigColumns.push({ table: t, column: c, rows: r.n, bytes: r.b, largest: r.m });
    } catch { /* column not there (an older schema) */ }
  }
  return res;
}

/** Open the database file read-only and measure it; null when there is no file. */
export async function measureDbFile(file) {
  if (!file || file === ':memory:' || !fs.existsSync(file)) return null;
  const { default: Database } = await import('better-sqlite3');
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try { return measureDb(db); } finally { db.close(); }
}

/** The Postgres database at url (DB_BACKEND=pg, or the cutover's target), table by table: rows (an exact count, as on
 *  SQLite), bytes from pg_total_relation_size (the table, its indexes and TOAST), and the big columns' bytes
 *  (octet_length). Read-only queries; the URL is never part of the report. */
export async function measurePg(url) {
  const { default: pg } = await import('pg');
  const c = new pg.Client({ connectionString: url, application_name: 'oomba-data-size' });
  c.on('error', () => {});
  await c.connect();
  try {
    const res = { engine: 'postgres', tables: [], bigColumns: [], dbstat: true };
    res.bytes = Number((await c.query('SELECT pg_database_size(current_database()) AS b')).rows[0].b);
    const rel = (await c.query(`SELECT c.relname AS name, pg_total_relation_size(c.oid) AS b FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace AND n.nspname='public' WHERE c.relkind='r' ORDER BY c.relname`)).rows;
    for (const r of rel) {
      const rows = Number((await c.query(`SELECT COUNT(*) AS n FROM ${ident(r.name)}`)).rows[0].n);
      res.tables.push({ name: r.name, rows, bytes: Number(r.b) });
    }
    res.tables.sort((a, b) => (b.bytes || 0) - (a.bytes || 0) || (b.rows || 0) - (a.rows || 0) || a.name.localeCompare(b.name));
    const has = new Set(res.tables.map(t => t.name));
    for (const [t, col] of BIG_COLUMNS) {
      if (!has.has(t)) continue;
      try {
        const r = (await c.query(`SELECT COUNT(${ident(col)}) AS n, COALESCE(SUM(octet_length(${ident(col)})), 0) AS b, COALESCE(MAX(octet_length(${ident(col)})), 0) AS m FROM ${ident(t)}`)).rows[0];
        res.bigColumns.push({ table: t, column: col, rows: Number(r.n), bytes: Number(r.b), largest: Number(r.m) });
      } catch { /* column not there */ }
    }
    return res;
  } finally { await c.end().catch(() => {}); }
}

/** Everything, for the report. With pgUrl the database is that Postgres one, not the file. */
export async function measure({ dataDir, dbFile, pgUrl = null }) {
  return { at: new Date().toISOString(), disk: measureDisk(dataDir), files: measureFiles(dataDir), db: pgUrl ? await measurePg(pgUrl) : await measureDbFile(dbFile) };
}

export const mb = b => (b == null ? '-' : (b / 1048576).toFixed(1) + ' MB');
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

/** The report as plain text. */
export function format(r) {
  const out = [`Data size report, ${r.at}`, ''];
  if (r.disk) out.push(`Disk: ${mb(r.disk.bytes)}, free ${mb(r.disk.free)}`, '');
  out.push('Files in the data folder:');
  if (!r.files.exists) out.push('  (no data folder)');
  for (const f of r.files.dbFiles) out.push(`  ${pad(f.name, 16)} ${lpad(mb(f.bytes), 12)}`);
  for (const f of r.files.folders) out.push(`  ${pad(f.name + '/', 16)} ${lpad(mb(f.bytes), 12)} ${lpad(f.files, 8)} files, biggest ${mb(f.largest)}`);
  out.push(`  ${pad('total', 16)} ${lpad(mb(r.files.total.bytes), 12)} ${lpad(r.files.total.files, 8)} files`, '');
  if (!r.db) { out.push('Database: (no database file)'); return out.join('\n'); }
  if (r.db.engine === 'postgres') out.push(`Database (Postgres): ${mb(r.db.bytes)}; bytes per table include its indexes and TOAST`);
  else out.push(`Database: ${mb(r.db.bytes)} (${r.db.pages} pages of ${r.db.pageSize} bytes, ${r.db.freePages} free)`);
  if (!r.db.dbstat) out.push('  (this SQLite has no dbstat: rows only, no bytes per table)');
  out.push(`  ${pad('table', 34)} ${lpad('rows', 10)} ${lpad('bytes', 12)}`);
  for (const t of r.db.tables) out.push(`  ${pad(t.name, 34)} ${lpad(t.rows == null ? '-' : t.rows, 10)} ${lpad(mb(t.bytes), 12)}`);
  if (r.db.bigColumns.length) {
    out.push('', 'Big columns (bytes of the values, not counting indexes):');
    for (const c of r.db.bigColumns) out.push(`  ${pad(c.table + '.' + c.column, 34)} ${lpad(c.rows, 10)} ${lpad(mb(c.bytes), 12)}, biggest ${mb(c.largest)}`);
  }
  return out.join('\n');
}
