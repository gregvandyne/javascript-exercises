// The data copy between SQLite and Postgres (docs/plans/zero-downtime-deploys.md section 4 "Data copy and
// verification", PR 5; docs/decisions.md "Zero-downtime deploys: the data copy (5 Dec 2026)"). Used by
// scripts/sqlite-to-pg.js (the cutover), scripts/pg-to-sqlite.js (the rollback), scripts/cutover-task.js (both run
// inside the web service, which has the disk) and scripts/export-data.js on Postgres.
//
// sqliteToPg: every table of a SQLite file into a Postgres database whose schema is server/migrations-pg/ (run here
//   first; it must hold no rows unless forceEmptyTarget). One transaction: the foreign keys are dropped, the tables
//   copied in foreign-key order (parents first) with multi-row INSERTs, the foreign keys added back (Postgres checks
//   every row then), the identity sequences set past the largest id and rowid; any failure rolls it all back, leaving
//   the target as empty as it was. SQLite's hidden rowid goes into each table's `rowid` column (scripts/pg-baseline.js).
// pgToSqlite: the reverse, into a new SQLite file built by server/db.js migrate() (server/db/fresh-sqlite.js).
// verifyCopy: counts and checksums of both sides, from scratch.
//
// Checks before a row moves (a problem stops the copy; nothing is half written):
//   - both schemas have the same tables and columns (the SQLite file must be at the release the baseline came from);
//   - every SQLite value has the storage class its column's Postgres type takes (SQLite is dynamically typed: text in
//     an INTEGER column, a real in an INTEGER column, a blob in a TEXT column are counted per column and refused), and
//     no NULL where Postgres says NOT NULL (SQLite lets a non-integer PRIMARY KEY hold NULL);
//   - text is valid UTF-8 (read as bytes and decoded strictly, so nothing is replaced on the way) and has no NUL
//     character, which Postgres text cannot hold. A NUL is reported per column and refused; with replaceNul each one
//     becomes U+FFFD instead, counted and reported, never dropped silently (the checksums then compare the replaced text).
//
// The checksum (the same code reads both sides, so it is computed the same way): per table the row count and the sum,
// modulo 2^128, of the first 16 bytes of each row's SHA-256, so the order rows come back in does not matter. A row is
// its columns in the Postgres table's column order (the rowid column included), each value normalised by the kind of
// its Postgres column:
//   NULL                     N;
//   bigint/integer/smallint  I<decimal>;      exact (SQLite read with safeIntegers, Postgres as text: no float on the way)
//   boolean                  I1; or I0;       (none in the baseline; SQLite has no booleans)
//   double/real              F<shortest JS form>;   -0, Infinity and -Infinity kept; NaN cannot come from SQLite
//   text/citext/varchar      T<byte length>:<UTF-8 bytes>
//   bytea                    B<byte length>:<bytes>
// Nothing here prints or logs a value or a row: only table and column names (our schema), counts, checksums and
// timings. Errors are reduced by safeError() to a code and schema names (Postgres puts values in error details).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import pg from 'pg';
import { migratePg } from './pg-migrate.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const qi = s => `"${String(s).replace(/"/g, '""')}"`;

/** An error whose message holds no data (schema names, counts): safe to print and log. */
export class CopyError extends Error { constructor(message, lines = []) { super(message); this.safe = true; this.lines = lines; } }

/** An error as a line safe to log: never a value, a row or a connection string. */
export function safeError(e) {
  if (!e) return 'unknown error';
  if (e.safe) return e.message;
  if (typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code) && e.severity) {
    // A Postgres error: its message and detail can quote a value ("Key (id)=(...)", "invalid input syntax: ..."), so
    // only the code and the names of what it is about.
    return `Postgres error ${e.code}${e.table ? ` on table ${e.table}` : ''}${e.column ? `, column ${e.column}` : ''}${e.constraint ? `, constraint ${e.constraint}` : ''}`;
  }
  if (typeof e.code === 'string') return `${e.name || 'Error'} ${e.code}`; // SQLITE_BUSY, ENOSPC, ECONNREFUSED...
  return e.name || 'Error';
}

// ---------------------------------------------------------------- Postgres connections
// Every value as Postgres's text, bytea as a Buffer: exact integers (no Number on the way), floats as written.
const RAW_TYPES = { getTypeParser: oid => (oid === 17 ? pg.types.getTypeParser(17, 'text') : v => v) };
export async function connectPg(url, applicationName = 'oomba-data-copy') {
  if (!url) throw new CopyError('No Postgres connection string');
  const c = new pg.Client({ connectionString: url, types: RAW_TYPES, application_name: applicationName });
  c.on('error', () => {}); // a dropped connection fails the next query instead of the process
  await c.connect();
  return c;
}

// ---------------------------------------------------------------- the two schemas
const SQLITE_KIND = { INTEGER: ['int', 'bool'], REAL: ['float'], TEXT: ['text'], BLOB: ['bytes'] };
const PG_KIND = { int2: 'int', int4: 'int', int8: 'int', bool: 'bool', float4: 'float', float8: 'float', text: 'text', varchar: 'text', citext: 'text', bytea: 'bytes' };

/** SQLite's tables: Map name -> { name, cols: [{ name, type }], withoutRowid, rowidAlias, autoincrement }. */
export function sqliteSchema(db) {
  const out = new Map();
  const tables = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name <> 'migrations' ORDER BY name").all();
  for (const t of tables) {
    const cols = db.prepare('SELECT name, type, pk FROM pragma_table_xinfo(?) WHERE hidden = 0 ORDER BY cid').all(t.name)
      .map(c => ({ name: c.name, type: String(c.type).toUpperCase(), pk: c.pk }));
    const pk = cols.filter(c => c.pk);
    const withoutRowid = /WITHOUT\s+ROWID\s*$/i.test(t.sql);
    const rowidAlias = pk.length === 1 && !withoutRowid && pk[0].type === 'INTEGER';
    out.set(t.name, { name: t.name, cols, withoutRowid, rowidAlias, autoincrement: /\bAUTOINCREMENT\b/i.test(t.sql) });
  }
  return out;
}

/** Postgres's tables (public schema, not schema_migrations): { tables: Map name -> { name, cols: [{ name, typname,
 *  kind, notNull, identity }] }, fks: [{ name, table, parent, def }] }. */
export async function pgSchema(c) {
  const rows = (await c.query(`SELECT c.relname AS t, a.attname AS col, ty.typname, a.attnotnull AS nn, a.attidentity AS ident
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace AND n.nspname='public'
    JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
    JOIN pg_type ty ON ty.oid=a.atttypid
    WHERE c.relkind='r' AND c.relname<>'schema_migrations' ORDER BY c.relname, a.attnum`)).rows;
  const tables = new Map();
  for (const r of rows) {
    if (!tables.has(r.t)) tables.set(r.t, { name: r.t, cols: [] });
    tables.get(r.t).cols.push({ name: r.col, typname: r.typname, kind: PG_KIND[r.typname] || null, notNull: r.nn === 't', identity: !!r.ident });
  }
  const fks = (await c.query(`SELECT k.conname AS name, s.relname AS t, p.relname AS parent, pg_get_constraintdef(k.oid) AS def
    FROM pg_constraint k JOIN pg_class s ON s.oid=k.conrelid JOIN pg_class p ON p.oid=k.confrelid
    JOIN pg_namespace n ON n.oid=s.relnamespace AND n.nspname='public'
    WHERE k.contype='f' ORDER BY s.relname, k.conname`)).rows.map(r => ({ name: r.name, table: r.t, parent: r.parent, def: r.def }));
  return { tables, fks };
}

/** Tables parents first (Kahn's order over the foreign keys, ties by name; a cycle's tables go last, by name: the
 *  copy drops the foreign keys while it runs, so the order is for readability and smaller checks, not correctness). */
export function fkOrder(names, fks) {
  const set = new Set(names);
  const deps = new Map(names.map(n => [n, new Set()]));
  for (const f of fks) if (set.has(f.table) && set.has(f.parent) && f.table !== f.parent) deps.get(f.table).add(f.parent);
  const out = [], done = new Set();
  for (;;) {
    const ready = names.filter(n => !done.has(n) && [...deps.get(n)].every(p => done.has(p))).sort();
    if (!ready.length) break;
    for (const n of ready) { out.push(n); done.add(n); }
  }
  for (const n of [...names].sort()) if (!done.has(n)) out.push(n);
  return out;
}

/** What to copy: { tables: [{ name, cols: [{ name, kind, rowid, identity, notNull, sqliteType }], rowidAlias,
 *  autoincrement }], problems: [line] }. Both schemas must match exactly (the stand-in rowid column aside). */
export function makePlan(sq, pgs, leave = []) {
  const problems = [], left = [];
  // Tables named to be left behind (CUTOVER_LEAVE_TABLES: leftovers of an old feature that no code uses) are not
  // copied when Postgres has no such table; they stay in the SQLite file and its backups. Only an explicit list, so a
  // table that is missing by mistake still stops the copy.
  if (leave.length) { sq = new Map(sq); for (const n of leave) if (sq.has(n) && !pgs.tables.has(n)) { sq.delete(n); left.push(n); } }
  const sqNames = [...sq.keys()], pgNames = [...pgs.tables.keys()];
  for (const n of sqNames) if (!pgs.tables.has(n)) problems.push(`table ${n} is in SQLite but not in Postgres`);
  for (const n of pgNames) if (!sq.has(n)) problems.push(`table ${n} is in Postgres but not in SQLite`);
  const tables = [];
  for (const name of fkOrder(sqNames.filter(n => pgs.tables.has(n)), pgs.fks)) {
    const s = sq.get(name), p = pgs.tables.get(name);
    const sCols = new Map(s.cols.map(c => [c.name, c]));
    const hasRowid = !s.withoutRowid && !s.rowidAlias && !sCols.has('rowid');
    const cols = [];
    for (const pc of p.cols) {
      if (pc.name === 'rowid' && hasRowid) {
        if (pc.kind !== 'int') problems.push(`${name}.rowid: Postgres type ${pc.typname} is not an integer`);
        cols.push({ name: 'rowid', kind: 'int', rowid: true, identity: pc.identity, notNull: true, sqliteType: 'INTEGER' });
        continue;
      }
      const sc = sCols.get(pc.name);
      if (!sc) { problems.push(`column ${name}.${pc.name} is in Postgres but not in SQLite`); continue; }
      if (!pc.kind) problems.push(`column ${name}.${pc.name}: Postgres type ${pc.typname} is not one the copy knows`);
      else if (!(SQLITE_KIND[sc.type] || []).includes(pc.kind)) problems.push(`column ${name}.${pc.name}: SQLite ${sc.type} does not match Postgres ${pc.typname}`);
      cols.push({ name: pc.name, kind: pc.kind, rowid: false, identity: pc.identity, notNull: pc.notNull, sqliteType: sc.type });
    }
    for (const sc of s.cols) if (!p.cols.some(pc => pc.name === sc.name)) problems.push(`column ${name}.${sc.name} is in SQLite but not in Postgres`);
    if (s.withoutRowid && p.cols.some(pc => pc.name === 'rowid') && !sCols.has('rowid')) problems.push(`${name}: Postgres has a rowid column, SQLite's table is WITHOUT ROWID`);
    tables.push({ name, cols, rowidAlias: s.rowidAlias, autoincrement: s.autoincrement });
  }
  return { tables, problems, left };
}

// ---------------------------------------------------------------- values
/** A float as Postgres reads it back to the same double (JS's shortest round-trip form; -0 kept). */
export const floatText = n => (Object.is(n, -0) ? '-0' : String(n));

/** The checksum of a row of normalised values (in column order): the first 16 bytes of its SHA-256, as a BigInt. */
function digestRow(cols, vals) {
  const h = crypto.createHash('sha256');
  for (let i = 0; i < cols.length; i++) {
    const v = vals[i];
    if (v === null || v === undefined) { h.update('N;'); continue; }
    switch (cols[i].kind) {
      case 'int': h.update(`I${typeof v === 'bigint' ? v.toString() : String(v)};`); break;
      case 'bool': h.update(`I${v ? 1 : 0};`); break;
      case 'float': h.update(`F${floatText(v)};`); break;
      case 'text': { const b = Buffer.from(v, 'utf8'); h.update(`T${b.length}:`); h.update(b); break; }
      case 'bytes': h.update(`B${v.length}:`); h.update(v); break;
      default: throw new CopyError(`no checksum for kind ${cols[i].kind}`);
    }
  }
  const d = h.digest();
  return (d.readBigUInt64BE(0) << 64n) | d.readBigUInt64BE(8);
}
const MOD = 1n << 128n;
/** A running per-table checksum: add(cols, vals) per row; result() -> { rows, sum } (sum: 32 hex digits). */
export function checksum() {
  let rows = 0, sum = 0n;
  return {
    add(cols, vals) { rows++; sum = (sum + digestRow(cols, vals)) % MOD; },
    result: () => ({ rows, sum: sum.toString(16).padStart(32, '0') }),
  };
}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** SQLite reading: the SELECT for a table (text read as its bytes, the hidden rowid named) and a converter from a raw
 *  row (safeIntegers) to normalised values, counting problems per column into `issues` (Map 'table.col' -> {what: n}). */
function sqliteReader(t, { replaceNul = false, issues }) {
  const sel = t.cols.map(c => (c.rowid ? 'rowid' : c.kind === 'text' ? `CAST(${qi(c.name)} AS BLOB)` : qi(c.name)));
  const sql = `SELECT ${sel.join(', ')} FROM ${qi(t.name)}`;
  const note = (c, what) => { const k = `${t.name}.${c.name}`; const m = issues.get(k) || {}; m[what] = (m[what] || 0) + 1; issues.set(k, m); };
  const convert = raw => {
    const out = new Array(t.cols.length);
    let bad = false;
    for (let i = 0; i < t.cols.length; i++) {
      const c = t.cols[i], v = raw[i];
      if (v === null) { out[i] = null; continue; }
      switch (c.kind) {
        case 'int': out[i] = typeof v === 'bigint' ? v : BigInt(v); break;
        case 'bool': out[i] = v ? 1 : 0; break;
        case 'float': out[i] = typeof v === 'bigint' ? Number(v) : v; break;
        case 'bytes': out[i] = v; break;
        case 'text': {
          let s;
          try { s = utf8.decode(v); } catch { note(c, 'invalid UTF-8'); bad = true; out[i] = null; break; }
          if (s.includes('\0')) {
            if (replaceNul) { s = s.replace(/\0/g, '�'); note(c, 'NUL replaced by U+FFFD'); }
            else { note(c, 'NUL character'); bad = true; }
          }
          out[i] = s; break;
        }
        default: out[i] = v;
      }
    }
    return { vals: out, bad };
  };
  return { sql, convert };
}

/** The storage classes SQLite has in each column, against what its Postgres type takes; NULLs where Postgres says
 *  NOT NULL. -> [line] (counts only). */
export function sqliteCensus(db, plan) {
  const lines = [];
  const want = { int: "'integer'", bool: "'integer'", float: "'real','integer'", text: "'text'", bytes: "'blob'" };
  for (const t of plan.tables) {
    const cols = t.cols.filter(c => !c.rowid);
    if (!cols.length) continue;
    const parts = [];
    for (const c of cols) {
      const n = qi(c.name);
      parts.push(`SUM(CASE WHEN ${n} IS NULL THEN 0 WHEN typeof(${n}) IN (${want[c.kind]})${c.kind === 'bool' ? ` AND ${n} IN (0,1)` : ''} THEN 0 ELSE 1 END)`);
      parts.push(c.notNull && !(t.rowidAlias && c.identity) ? `SUM(${n} IS NULL)` : '0');
    }
    const r = db.prepare(`SELECT ${parts.join(', ')} FROM ${qi(t.name)}`).raw(true).get();
    cols.forEach((c, i) => {
      const wrong = Number(r[2 * i] || 0), nulls = Number(r[2 * i + 1] || 0);
      if (wrong) lines.push(`${t.name}.${c.name}: ${wrong} value(s) that are not ${c.kind} (SQLite ${c.sqliteType})`);
      if (nulls) lines.push(`${t.name}.${c.name}: ${nulls} NULL(s) where Postgres says NOT NULL`);
    });
  }
  return lines;
}

/** Postgres reading: normalised values from a row of Postgres text (RAW_TYPES), and NaN floats counted (SQLite turns a
 *  NaN into NULL, so it cannot go back). */
function pgConvert(t, issues) {
  return raw => {
    const out = new Array(t.cols.length);
    let bad = false;
    for (let i = 0; i < t.cols.length; i++) {
      const c = t.cols[i], v = raw[i];
      if (v === null) { out[i] = null; continue; }
      switch (c.kind) {
        case 'int': out[i] = BigInt(v); break;
        case 'bool': out[i] = v === 't' || v === true ? 1 : 0; break;
        case 'float': {
          out[i] = Number(v);
          if (Number.isNaN(out[i])) { const k = `${t.name}.${c.name}`; const m = issues.get(k) || {}; m.NaN = (m.NaN || 0) + 1; issues.set(k, m); bad = true; }
          break;
        }
        default: out[i] = v;
      }
    }
    return { vals: out, bad };
  };
}

/** Rows of a Postgres table, in batches, inside the caller's transaction (a cursor: memory stays flat). */
async function* pgRows(c, t, batch = 2000) {
  const cur = `oomba_copy_${crypto.randomBytes(4).toString('hex')}`;
  await c.query(`DECLARE ${cur} NO SCROLL CURSOR FOR SELECT ${t.cols.map(x => qi(x.name)).join(', ')} FROM ${qi(t.name)}`);
  try {
    for (;;) {
      const r = await c.query({ text: `FETCH ${batch} FROM ${cur}`, rowMode: 'array' });
      if (!r.rows.length) break;
      yield r.rows;
    }
  } finally { await c.query(`CLOSE ${cur}`).catch(() => {}); }
}

/** Per-table checksums of a Postgres database. -> Map name -> { rows, sum } (also counts NaN floats into issues). */
export async function pgChecksums(c, plan, { issues = new Map() } = {}) {
  const out = new Map();
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    for (const t of plan.tables) {
      const sum = checksum(), conv = pgConvert(t, issues);
      for await (const rows of pgRows(c, t)) for (const r of rows) sum.add(t.cols, conv(r).vals);
      out.set(t.name, sum.result());
    }
  } finally { await c.query('COMMIT').catch(() => {}); }
  return out;
}

/** Per-table checksums of a SQLite database (issues: invalid UTF-8 and NUL counted per column). */
export function sqliteChecksums(db, plan, { replaceNul = false, issues = new Map() } = {}) {
  const out = new Map();
  for (const t of plan.tables) {
    const sum = checksum(), rd = sqliteReader(t, { replaceNul, issues });
    for (const raw of db.prepare(rd.sql).raw(true).safeIntegers(true).iterate()) sum.add(t.cols, rd.convert(raw).vals);
    out.set(t.name, sum.result());
  }
  return out;
}

const issueLines = issues => [...issues].map(([k, m]) => `${k}: ${Object.entries(m).map(([w, n]) => `${n} ${w}`).join(', ')}`);

/** Compare two checksum maps. -> { ok, tables: [{ name, sourceRows, targetRows, sourceSum, targetSum, ok }] } */
export function compare(plan, src, dst) {
  const tables = plan.tables.map(t => {
    const a = src.get(t.name) || { rows: null, sum: null }, b = dst.get(t.name) || { rows: null, sum: null };
    return { name: t.name, sourceRows: a.rows, targetRows: b.rows, sourceSum: a.sum, targetSum: b.sum, ok: a.rows === b.rows && a.sum === b.sum };
  });
  return { ok: tables.every(x => x.ok), tables };
}

// ---------------------------------------------------------------- the snapshot
/** Free bytes on the disk holding dir (null when unknown). */
export function freeBytes(dir) { try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch { return null; } }

/** A consistent copy of a SQLite database file (better-sqlite3's online backup: what was committed when it started,
 *  whatever writes go on), into dir. Refuses when the disk lacks room for it (its size plus a tenth). -> its path. */
export async function snapshotSqlite(file, dir) {
  if (!fs.existsSync(file)) throw new CopyError('The SQLite file is not there');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const size = ['', '-wal'].reduce((n, s) => n + (fs.existsSync(file + s) ? fs.statSync(file + s).size : 0), 0);
  const free = freeBytes(dir);
  if (free !== null && free < size * 1.1 + 16 * 1048576) throw new CopyError(`Not enough disk for a snapshot: ${mb(size)} needed, ${mb(free)} free`);
  const out = path.join(dir, `snapshot-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}.db`);
  const src = new Database(file, { readonly: true, fileMustExist: true });
  try { await src.backup(out); } catch (e) { removeSqlite(out); throw e; } finally { src.close(); }
  // A file of its own (rollback journal, not WAL), so reading it leaves no -wal/-shm beside it.
  const d = new Database(out);
  try { d.pragma('journal_mode = DELETE'); } finally { d.close(); }
  fs.chmodSync(out, 0o600);
  return out;
}
/** Remove a SQLite file and its -wal, -shm and -journal. */
export function removeSqlite(file) { for (const x of ['', '-wal', '-shm', '-journal']) fs.rmSync(file + x, { force: true }); }
export const mb = b => `${(b / 1048576).toFixed(1)} MB`;

// ---------------------------------------------------------------- SQLite -> Postgres
const ms = t0 => Date.now() - t0;

/** Which tables of the target hold rows. */
async function nonEmpty(c, plan) {
  const out = [];
  for (const t of plan.tables) if ((await c.query(`SELECT EXISTS (SELECT 1 FROM ${qi(t.name)}) AS e`)).rows[0].e === 't') out.push(t.name);
  return out;
}

/** The largest SQLite AUTOINCREMENT counter per table (sqlite_sequence), so a deleted top id is never handed out again. */
function sqliteSequences(db) {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").get();
  if (!has) return new Map();
  return new Map(db.prepare('SELECT name, seq FROM sqlite_sequence').safeIntegers(true).all().map(r => [r.name, r.seq]));
}

/**
 * Copy a SQLite file into the Postgres database at pgUrl, then verify. Options: forceEmptyTarget (TRUNCATE whatever is
 * there first), replaceNul, log(line), batchRows, batchBytes. -> { ok, tables, problems, ms }. Throws CopyError on a
 * refusal (nothing written).
 */
export async function sqliteToPg({ sqliteFile, pgUrl, forceEmptyTarget = false, replaceNul = false, leaveTables = [], log = () => {}, batchRows = 500, batchBytes = 8 * 1048576 }) {
  const T0 = Date.now();
  const src = new Database(sqliteFile, { readonly: true, fileMustExist: true });
  let c = null;
  try {
    c = await connectPg(pgUrl);
    const applied = await migratePg(c);
    log(`schema: ${applied.length ? `applied ${applied.join(', ')}` : 'up to date'}`);
    const plan = makePlan(sqliteSchema(src), await pgSchema(c), leaveTables);
    if (plan.problems.length) throw new CopyError('The two schemas differ', plan.problems);
    for (const n of plan.left) log(`left in SQLite (not copied): ${n} ${src.prepare(`SELECT COUNT(*) AS n FROM ${qi(n)}`).get().n} rows`);
    const census = sqliteCensus(src, plan);
    if (census.length) throw new CopyError('Values that Postgres would refuse or change', census);
    const full = await nonEmpty(c, plan);
    if (full.length && !forceEmptyTarget) throw new CopyError(`The target is not empty (${full.length} table(s) hold rows): refusing. --force-empty-target empties it first`, full.map(n => `${n} has rows`));
    const fks = (await pgSchema(c)).fks;
    const seqs = sqliteSequences(src);
    const issues = new Map();
    const tables = [];
    let failed = false;
    await c.query('BEGIN');
    try {
      if (full.length) { await c.query(`TRUNCATE ${plan.tables.map(t => qi(t.name)).join(', ')} RESTART IDENTITY CASCADE`); log(`emptied the target (${full.length} table(s) held rows)`); }
      for (const f of fks) await c.query(`ALTER TABLE ${qi(f.table)} DROP CONSTRAINT ${qi(f.name)}`);
      for (const t of plan.tables) {
        const t0 = Date.now(), rd = sqliteReader(t, { replaceNul, issues }), sum = checksum();
        const idIdx = t.cols.map((x, i) => (x.identity ? i : -1)).filter(i => i >= 0);
        const maxes = idIdx.map(() => null);
        const colList = t.cols.map(x => qi(x.name)).join(', ');
        let batch = [], bytes = 0, written = 0, told = 0;
        const flush = async () => {
          if (!batch.length) return;
          if (!failed) {
            const n = t.cols.length, params = [], rowsSql = [];
            batch.forEach((vals, r) => { rowsSql.push(`(${vals.map((_, i) => `$${r * n + i + 1}`).join(', ')})`); params.push(...vals.map((v, i) => toPg(t.cols[i], v))); });
            await c.query(`INSERT INTO ${qi(t.name)} (${colList}) VALUES ${rowsSql.join(', ')}`, params);
          }
          written += batch.length; batch = []; bytes = 0;
          if (written - told >= 100000) { told = written; log(`  ${t.name}: ${written} rows so far`); }
        };
        const perBatch = Math.max(1, Math.min(batchRows, Math.floor(60000 / Math.max(1, t.cols.length))));
        // The rows are read in one go per batch (iterate() keeps the statement open between the awaits: nothing else
        // runs on this read-only connection meanwhile).
        for (const raw of src.prepare(rd.sql).raw(true).safeIntegers(true).iterate()) {
          const { vals, bad } = rd.convert(raw);
          if (bad) failed = true;
          sum.add(t.cols, vals);
          idIdx.forEach((ci, k) => { const v = vals[ci]; if (v !== null && (maxes[k] === null || v > maxes[k])) maxes[k] = v; });
          batch.push(vals);
          for (const v of vals) bytes += v === null ? 1 : typeof v === 'string' ? v.length * 2 : Buffer.isBuffer(v) ? v.length : 8;
          if (batch.length >= perBatch || bytes >= batchBytes) await flush();
        }
        await flush();
        // Identity sequences past the largest id/rowid copied (and SQLite's AUTOINCREMENT counter, if higher).
        for (let k = 0; k < idIdx.length; k++) {
          const col = t.cols[idIdx[k]].name;
          let top = maxes[k];
          const s = t.rowidAlias && t.autoincrement ? seqs.get(t.name) : undefined;
          if (s !== undefined && s !== null && (top === null || s > top)) top = s;
          if (!failed) {
            if (top === null) await c.query('SELECT setval(pg_get_serial_sequence($1, $2), 1, false)', [qi(t.name), col]);
            else await c.query('SELECT setval(pg_get_serial_sequence($1, $2), $3, true)', [qi(t.name), col, top.toString()]);
          }
        }
        const r = sum.result();
        tables.push({ name: t.name, rows: r.rows, sum: r.sum, ms: ms(t0) });
        log(`${failed ? 'checked' : 'copied'} ${t.name.padEnd(34)} ${String(r.rows).padStart(9)} rows  ${r.sum}  ${ms(t0)} ms`);
      }
      if (failed) throw new CopyError('Text Postgres cannot hold', issueLines(issues));
      // The foreign keys back: Postgres checks every row now (a SQLite row pointing at nothing stops the copy here).
      for (const f of fks) {
        try { await c.query(`ALTER TABLE ${qi(f.table)} ADD CONSTRAINT ${qi(f.name)} ${f.def}`); }
        catch (e) { throw new CopyError(`A foreign key does not hold in the copied rows: ${f.name} (${f.table} -> ${f.parent}); ${safeError(e)}`); }
      }
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    }
    const nulNotes = issueLines(issues);
    for (const l of nulNotes) log(`note: ${l}`);
    log(`copy committed in ${ms(T0)} ms; verifying`);
    const t1 = Date.now();
    const dst = await pgChecksums(c, plan);
    const cmp = compare(plan, new Map(tables.map(t => [t.name, t])), dst);
    for (const x of cmp.tables.filter(x => !x.ok)) log(`MISMATCH ${x.name}: SQLite ${x.sourceRows} rows ${x.sourceSum}, Postgres ${x.targetRows} rows ${x.targetSum}`);
    log(`verified ${cmp.tables.length} tables in ${ms(t1)} ms: ${cmp.ok ? 'every count and checksum matches' : `${cmp.tables.filter(x => !x.ok).length} table(s) differ`}`);
    return { ok: cmp.ok, tables: cmp.tables, notes: nulNotes, rows: tables.reduce((n, t) => n + t.rows, 0), ms: ms(T0) };
  } finally {
    src.close();
    if (c) await c.end().catch(() => {});
  }
}

/** A normalised value as a query parameter (pg sends strings as text; Postgres parses them by the column's type). */
function toPg(col, v) {
  if (v === null) return null;
  switch (col.kind) {
    case 'int': return v.toString();
    case 'bool': return v ? 'true' : 'false';
    case 'float': return floatText(v);
    default: return v;
  }
}

// ---------------------------------------------------------------- verification alone
/** Counts and checksums of a SQLite file and a Postgres database, from scratch. -> { ok, tables, problems } */
export async function verifyCopy({ sqliteFile, pgUrl, replaceNul = false, leaveTables = [], log = () => {} }) {
  const T0 = Date.now();
  const src = new Database(sqliteFile, { readonly: true, fileMustExist: true });
  let c = null;
  try {
    c = await connectPg(pgUrl);
    const plan = makePlan(sqliteSchema(src), await pgSchema(c), leaveTables);
    if (plan.problems.length) throw new CopyError('The two schemas differ', plan.problems);
    const issues = new Map();
    const a = sqliteChecksums(src, plan, { replaceNul, issues });
    log(`SQLite read in ${ms(T0)} ms`);
    const t1 = Date.now();
    const b = await pgChecksums(c, plan, { issues });
    log(`Postgres read in ${ms(t1)} ms`);
    const cmp = compare(plan, a, b);
    for (const x of cmp.tables) log(`${x.ok ? 'same' : 'DIFFERENT'} ${x.name.padEnd(34)} ${String(x.sourceRows).padStart(9)} / ${String(x.targetRows).padStart(9)} rows  ${x.sourceSum}${x.ok ? '' : ` / ${x.targetSum}`}`);
    const notes = issueLines(issues);
    for (const l of notes) log(`note: ${l}`);
    log(`verified ${cmp.tables.length} tables in ${ms(T0)} ms: ${cmp.ok ? 'every count and checksum matches' : `${cmp.tables.filter(x => !x.ok).length} table(s) differ`}`);
    return { ok: cmp.ok, tables: cmp.tables, notes, ms: ms(T0) };
  } finally {
    src.close();
    if (c) await c.end().catch(() => {});
  }
}

// ---------------------------------------------------------------- Postgres -> SQLite
/** A new SQLite file with every SQLite migration (server/db.js migrate(), in a child process of its own: the database
 *  module opens one file per process). */
export async function freshSqlite(file) {
  if (fs.existsSync(file)) throw new CopyError('The new SQLite file is already there: refusing to overwrite it');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const env = { ...process.env, BRB_DB: file, DB_BACKEND: 'sqlite', BRB_SILENT: '1' };
  delete env.DATABASE_URL;
  const code = await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(HERE, 'fresh-sqlite.js'), file], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('exit', c => resolve(c === 0 ? 0 : (err.split('\n').filter(Boolean).slice(-1)[0] || `exit ${c}`).slice(0, 200)));
  });
  if (code !== 0) { fs.rmSync(file, { force: true }); throw new CopyError(`Building the new SQLite file failed (${code})`); }
}

/**
 * Copy the Postgres database at pgUrl into a new SQLite file (built by migrate(); the rows its migrations insert are
 * removed first), then verify. The Postgres side is read in one REPEATABLE READ transaction (a consistent snapshot).
 * -> { ok, tables, ms }. On any failure the new file is removed.
 */
export async function pgToSqlite({ pgUrl, sqliteFile, log = () => {}, batch = 2000 }) {
  const T0 = Date.now();
  await freshSqlite(sqliteFile);
  let dst = null, c = null, done = false;
  try {
    dst = new Database(sqliteFile);
    dst.pragma('foreign_keys = OFF');
    c = await connectPg(pgUrl, 'oomba-data-copy-back');
    const plan = makePlan(sqliteSchema(dst), await pgSchema(c));
    if (plan.problems.length) throw new CopyError('The two schemas differ (a Postgres-only migration since the cutover needs its own way back)', plan.problems);
    const issues = new Map(), sums = new Map();
    dst.exec('BEGIN');
    for (const t of plan.tables) dst.prepare(`DELETE FROM ${qi(t.name)}`).run();
    if (dst.prepare("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").get()) dst.prepare('DELETE FROM sqlite_sequence').run();
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    try {
      for (const t of plan.tables) {
        const t0 = Date.now(), conv = pgConvert(t, issues), sum = checksum();
        const ins = dst.prepare(`INSERT INTO ${qi(t.name)} (${t.cols.map(x => (x.rowid ? 'rowid' : qi(x.name))).join(', ')}) VALUES (${t.cols.map(() => '?').join(', ')})`);
        for await (const rows of pgRows(c, t, batch)) {
          for (const r of rows) {
            const { vals } = conv(r);
            sum.add(t.cols, vals);
            ins.run(...vals.map((v, i) => (v !== null && t.cols[i].kind === 'float' && Number.isNaN(v) ? null : v)));
          }
        }
        // SQLite's AUTOINCREMENT counter at least where Postgres's sequence is (ids it handed out and then lost stay unused).
        if (t.rowidAlias && t.autoincrement) {
          const idc = t.cols.find(x => x.identity);
          if (idc) {
            const v = (await c.query('SELECT pg_sequence_last_value(pg_get_serial_sequence($1, $2)::regclass) AS v', [qi(t.name), idc.name])).rows[0].v;
            if (v !== null) {
              const cur = dst.prepare('SELECT seq FROM sqlite_sequence WHERE name=?').safeIntegers(true).get(t.name);
              if (!cur) dst.prepare('INSERT INTO sqlite_sequence(name, seq) VALUES (?, ?)').run(t.name, BigInt(v));
              else if (cur.seq < BigInt(v)) dst.prepare('UPDATE sqlite_sequence SET seq=? WHERE name=?').run(BigInt(v), t.name);
            }
          }
        }
        const r = sum.result();
        sums.set(t.name, r);
        log(`copied ${t.name.padEnd(34)} ${String(r.rows).padStart(9)} rows  ${r.sum}  ${ms(t0)} ms`);
      }
    } finally { await c.query('COMMIT').catch(() => {}); }
    if (issues.size) throw new CopyError('Values SQLite cannot hold', issueLines(issues));
    const fk = dst.prepare('SELECT "table" AS t, COUNT(*) AS n FROM pragma_foreign_key_check GROUP BY "table"').all();
    if (fk.length) throw new CopyError('Foreign keys that do not hold in the copied rows', fk.map(x => `${x.t}: ${x.n} row(s)`));
    dst.exec('COMMIT');
    dst.pragma('foreign_keys = ON');
    const integrity = dst.pragma('quick_check', { simple: true });
    if (integrity !== 'ok') throw new CopyError('SQLite quick_check failed on the new file');
    log(`copy committed in ${ms(T0)} ms; verifying`);
    const t1 = Date.now();
    const back = sqliteChecksums(dst, plan, { issues: new Map() });
    const cmp = compare(plan, sums, back);
    for (const x of cmp.tables.filter(x => !x.ok)) log(`MISMATCH ${x.name}: Postgres ${x.sourceRows} rows ${x.sourceSum}, SQLite ${x.targetRows} rows ${x.targetSum}`);
    log(`verified ${cmp.tables.length} tables in ${ms(t1)} ms: ${cmp.ok ? 'every count and checksum matches' : `${cmp.tables.filter(x => !x.ok).length} table(s) differ`}`);
    done = cmp.ok;
    return { ok: cmp.ok, tables: cmp.tables, rows: [...sums.values()].reduce((n, r) => n + r.rows, 0), ms: ms(T0) };
  } finally {
    if (dst) { try { if (dst.inTransaction) dst.exec('ROLLBACK'); } catch { /* closing */ } dst.close(); }
    if (c) await c.end().catch(() => {});
    if (!done) removeSqlite(sqliteFile);
  }
}
