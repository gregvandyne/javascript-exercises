// The data copy between SQLite and Postgres (server/db/data-copy.js, scripts/sqlite-to-pg.js, scripts/pg-to-sqlite.js;
// docs/decisions.md "Zero-downtime deploys: the data copy (5 Dec 2026)"): a round trip of representative rows (BLOBs,
// NULLs, unicode, big integers, 0/1 flags, JSON text, floats, AUTOINCREMENT gaps, WITHOUT ROWID), the verification,
// and every refusal. Needs a local Postgres: PG_TEST_URL (as `npm run test:pg`); skipped without one. Each test makes
// databases of its own (oomba_t_pr5_*, dropped at the end; scripts/test-pg.js --clean drops what a crash left).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import pg from 'pg';
import * as DC from '../../server/db/data-copy.js';
import { run as toPgRun } from '../../scripts/sqlite-to-pg.js';
import { run as toSqliteRun } from '../../scripts/pg-to-sqlite.js';

const URL0 = process.env.PG_TEST_URL || '';
const local = URL0 && ['localhost', '127.0.0.1', '::1', '[::1]', ''].includes(new URL(URL0).hostname);
const skip = !local && 'needs PG_TEST_URL (a local Postgres)';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'oomba-copy-'));
const SECRET = 'Zelda-Quintanilla-secret';
const made = [];
const withDb = name => { const u = new URL(URL0); u.pathname = `/${name}`; return u.toString(); };
async function admin(sql) { const c = new pg.Client({ connectionString: URL0 }); await c.connect(); try { return await c.query(sql); } finally { await c.end(); } }
/** A new empty Postgres database. -> its URL */
async function newPg() {
  const name = `oomba_t_pr5_${process.pid}_${crypto.randomBytes(3).toString('hex')}`;
  await admin(`CREATE DATABASE ${name}`);
  made.push(name);
  return withDb(name);
}
async function pgq(url, sql, params = []) { const c = await DC.connectPg(url); try { return (await c.query(sql, params)).rows; } finally { await c.end(); } }
after(async () => {
  if (skip) return;
  for (const n of made) await admin(`DROP DATABASE IF EXISTS ${n} WITH (FORCE)`).catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true });
});

let template = null;
/** A SQLite file with the real schema (server/db.js migrate()) and representative rows. */
async function seeded(extra = () => {}) {
  if (!template) { template = path.join(TMP, 'template.db'); await DC.freshSqlite(template); }
  const file = path.join(TMP, `src-${crypto.randomBytes(3).toString('hex')}.db`);
  fs.copyFileSync(template, file);
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  const now = 1764900000000;
  const user = db.prepare('INSERT INTO users (id, username, display_name, created_at, is_guest, bio, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?)');
  user.run('u1', 'Ada_Teacher', 'Ada 👩🏽‍🏫 Lovelace', now, 0, `${SECRET} ${'long text '.repeat(2000)}`, null);
  user.run('u2', 'bob', 'Zoë Ñandú — 漢字 ﷽', now + 1, 1, '', 'hash$x');
  user.run('u3', 'carol', '﻿starts with a BOM', now + 2, 0, 'é combining', null);
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('cfg', ?)").run(JSON.stringify({ a: [1, 2.5, null], s: 'quote " and \\ backslash', u: '✓' }));
  const spend = db.prepare('INSERT INTO ai_spend (day, usd, calls) VALUES (?, ?, ?)');
  spend.run('2026-12-01', 0.1, 3); spend.run('2026-12-02', -0, 0); spend.run('2026-12-03', 1e300, 9);
  spend.run('2026-12-04', Infinity, 1); spend.run('2026-12-05', -Infinity, 1); spend.run('2026-12-06', 5e-324, 1); spend.run('2026-12-07', 123456.789, 2);
  const si = db.prepare('INSERT INTO sign_ins (user_id, at, method) VALUES (?, ?, ?)').safeIntegers(true);
  si.run('u1', 9007199254740993n, 'pw'); si.run('u2', 9223372036854775807n, ''); si.run('u3', -9223372036854775808n, 'google');
  db.prepare('DELETE FROM sign_ins WHERE user_id=?').run('u2'); // a rowid gap
  si.run('u2', 0n, 'pw');
  const days = db.prepare('INSERT INTO user_days (user_id, day) VALUES (?, ?)');
  days.run('u1', '2026-12-01'); days.run('u1', '2026-12-02'); days.run('u2', '2026-12-01');
  const sp = db.prepare("INSERT INTO spark_ledger (id, pack_id, family_id, delta, reason, at) VALUES (?, 'p', 'f', ?, 'r', ?)");
  sp.run(1, 5, now); sp.run(2, -3, now); sp.run(9, 1, now);
  db.prepare('DELETE FROM spark_ledger WHERE id=9').run(); // sqlite_sequence stays at 9: ids are never handed out twice
  db.prepare("INSERT INTO oomba_chats (id, owner_id, surface, ctx_key, updated_at) VALUES ('c1', 'u1', 'hub', '', ?)").run(now);
  const file1 = db.prepare("INSERT INTO oomba_files (id, chat_id, owner_id, kind, created_at, bytes, meta, text) VALUES (?, 'c1', 'u1', 'pic', ?, ?, ?, ?)");
  file1.run('f1', now, Buffer.from([0, 1, 2, 255, 0, 128]), '{"w":3}', null);
  file1.run('f2', now, Buffer.alloc(0), '{}', '');
  file1.run('f3', now, null, '{}', SECRET);
  file1.run('f4', now, crypto.randomBytes(300000), '{}', null);
  extra(db);
  db.close();
  return file;
}
const logs = () => { const lines = []; const log = l => lines.push(String(l)); log.lines = lines; return log; };
const noData = lines => { const all = lines.join('\n'); assert.ok(!all.includes(SECRET) && !all.includes('Lovelace') && !all.includes('postgres://'), 'output carries no row data or URL'); };

test('round trip: SQLite to Postgres and back, every value exact, counts and checksums equal', { skip }, async () => {
  const src = await seeded();
  const url = await newPg();
  const log = logs();
  const r = await DC.sqliteToPg({ sqliteFile: src, pgUrl: url, log, batchRows: 2 });
  assert.equal(r.ok, true);
  assert.equal(r.tables.find(t => t.name === 'ai_spend').sourceRows, 7);
  noData(log.lines);
  // Values in Postgres, read as text: exact.
  const at = (await pgq(url, 'SELECT user_id, at::text AS at, rowid::text AS rowid FROM sign_ins ORDER BY rowid')).map(x => [x.user_id, x.at, x.rowid]);
  assert.deepEqual(at, [['u1', '9007199254740993', '1'], ['u3', '-9223372036854775808', '3'], ['u2', '0', '4']]);
  const usd = Object.fromEntries((await pgq(url, 'SELECT day, usd::text AS v FROM ai_spend')).map(x => [x.day, x.v]));
  assert.equal(Number(usd['2026-12-02']), 0); // SQLite keeps a whole REAL as an integer on disk: -0 comes back 0
  assert.equal(usd['2026-12-04'], 'Infinity'); assert.equal(usd['2026-12-05'], '-Infinity');
  assert.equal(Number(usd['2026-12-01']), 0.1); assert.equal(Number(usd['2026-12-06']), 5e-324);
  const f = await pgq(url, "SELECT id, bytes FROM oomba_files WHERE id IN ('f1','f2','f3') ORDER BY id");
  assert.deepEqual(f.map(x => x.bytes), [Buffer.from([0, 1, 2, 255, 0, 128]), Buffer.alloc(0), null]);
  const u = await pgq(url, "SELECT display_name, username FROM users WHERE id IN ('u2','u3') ORDER BY id");
  assert.equal(u[0].display_name, 'Zoë Ñandú — 漢字 ﷽'); assert.equal(u[1].display_name, '﻿starts with a BOM');
  assert.equal(Number((await pgq(url, "SELECT count(*) AS n FROM users WHERE username='ada_teacher'"))[0].n), 1, 'citext still case-insensitive');
  // Sequences are past the largest id and rowid (and SQLite's AUTOINCREMENT counter).
  assert.equal((await pgq(url, "INSERT INTO spark_ledger (pack_id, family_id, delta, reason, at) VALUES ('p','f',1,'r',1) RETURNING id::text AS id"))[0].id, '10');
  assert.equal((await pgq(url, "INSERT INTO sign_ins (user_id, at) VALUES ('u1', 1) RETURNING rowid::text AS r"))[0].r, '5');
  await pgq(url, "DELETE FROM spark_ledger WHERE id=10"); await pgq(url, "DELETE FROM sign_ins WHERE rowid=5");
  // Foreign keys are back and enforced.
  const fks = Number((await pgq(url, "SELECT count(*) AS n FROM pg_constraint WHERE contype='f'"))[0].n);
  assert.ok(fks > 50);
  await assert.rejects(pgq(url, "INSERT INTO oomba_files (id, chat_id, owner_id, kind, created_at) VALUES ('x', 'nochat', 'u1', 'k', 1)"), e => e.code === '23503');
  // Verification from scratch agrees.
  assert.equal((await DC.verifyCopy({ sqliteFile: src, pgUrl: url })).ok, true);
  // And back into a fresh SQLite file.
  const back = path.join(TMP, `back-${crypto.randomBytes(3).toString('hex')}.db`);
  const r2 = await DC.pgToSqlite({ pgUrl: url, sqliteFile: back, log });
  assert.equal(r2.ok, true);
  noData(log.lines);
  const a = new Database(src, { readonly: true }), b = new Database(back, { readonly: true });
  const rows = (d, sql) => d.prepare(sql).safeIntegers(true).all();
  for (const sql of ['SELECT rowid, * FROM users ORDER BY rowid', 'SELECT rowid, * FROM sign_ins ORDER BY rowid', 'SELECT rowid, * FROM ai_spend ORDER BY rowid',
    'SELECT * FROM user_days ORDER BY user_id, day', 'SELECT rowid, * FROM oomba_files ORDER BY rowid', 'SELECT * FROM spark_ledger ORDER BY id', "SELECT * FROM settings WHERE key='cfg'"]) {
    assert.deepEqual(rows(b, sql), rows(a, sql), sql);
  }
  assert.equal(b.prepare("SELECT seq FROM sqlite_sequence WHERE name='spark_ledger'").get().seq >= 9, true);
  assert.equal(b.prepare("SELECT typeof(bytes) AS t FROM oomba_files WHERE id='f2'").get().t, 'blob');
  // Every table of both files has the same checksum.
  const plan = DC.makePlan(DC.sqliteSchema(a), await (async () => { const c = await DC.connectPg(url); try { return await DC.pgSchema(c); } finally { await c.end(); } })());
  const ca = DC.sqliteChecksums(a, plan), cb = DC.sqliteChecksums(b, plan);
  assert.equal(DC.compare(plan, ca, cb).ok, true);
  a.close(); b.close();
});

test('the checksum: order-independent, and any changed value changes it', { skip }, async () => {
  const cols = [{ kind: 'int' }, { kind: 'text' }, { kind: 'float' }, { kind: 'bytes' }];
  const rows = [[1n, 'a', 0.5, Buffer.from('x')], [2n, null, -0, Buffer.alloc(0)], [3n, '', 0, null]];
  const sum = list => { const s = DC.checksum(); for (const r of list) s.add(cols, r); return s.result(); };
  assert.deepEqual(sum(rows), sum([...rows].reverse()));
  assert.notEqual(sum(rows).sum, sum([rows[0], rows[1], [3n, null, 0, null]]).sum, "'' differs from NULL");
  assert.notEqual(sum(rows).sum, sum([rows[0], [2n, null, 0, Buffer.alloc(0)], rows[2]]).sum, '-0 differs from 0');
  assert.notEqual(sum(rows).sum, sum([rows[0], rows[1], [3n, '', 0, Buffer.alloc(0)]]).sum, 'an empty blob differs from NULL');
  // int as BigInt or decimal text, the same (SQLite gives BigInt, Postgres text).
  assert.deepEqual(sum([[5n, 'a', 1, null]]), sum([['5', 'a', 1, null]]));
});

test('a changed row in Postgres: verification fails, --verify-only exits 1', { skip }, async () => {
  const src = await seeded();
  const url = await newPg();
  assert.equal((await DC.sqliteToPg({ sqliteFile: src, pgUrl: url })).ok, true);
  await pgq(url, "UPDATE users SET bio = bio || '!' WHERE id='u2'");
  const v = await DC.verifyCopy({ sqliteFile: src, pgUrl: url });
  assert.equal(v.ok, false);
  assert.deepEqual(v.tables.filter(t => !t.ok).map(t => t.name), ['users']);
  const log = logs();
  assert.equal(await toPgRun(['--verify-only', `--from=${src}`, '--no-snapshot'], { CUTOVER_PG_URL: url }, log), 1);
  assert.ok(log.lines.some(l => l.startsWith('DIFFERENT users')));
  noData(log.lines);
});

test('refusals: a target with rows (unless --force-empty-target), and never the database the app runs on', { skip }, async () => {
  const src = await seeded();
  const url = await newPg();
  assert.equal((await DC.sqliteToPg({ sqliteFile: src, pgUrl: url })).ok, true);
  await assert.rejects(DC.sqliteToPg({ sqliteFile: src, pgUrl: url }), e => e.safe && /not empty/.test(e.message));
  const log = logs();
  const snapDir = path.join(TMP, 'snaps');
  assert.equal(await toPgRun([`--from=${src}`, `--snapshot-dir=${snapDir}`], { CUTOVER_PG_URL: url }, log), 1);
  assert.ok(log.lines.some(l => /not empty/.test(l)));
  assert.deepEqual(fs.readdirSync(snapDir), [], 'the snapshot is removed');
  // Forced: emptied and copied again, the same checksums.
  await pgq(url, "UPDATE users SET bio='changed' WHERE id='u2'");
  const log2 = logs();
  assert.equal(await toPgRun([`--from=${src}`, `--snapshot-dir=${snapDir}`, '--force-empty-target'], { CUTOVER_PG_URL: url }, log2), 0);
  assert.ok(log2.lines.some(l => /^snapshot taken/.test(l)));
  noData(log2.lines);
  // Never forced onto the database this app runs on.
  const log3 = logs();
  assert.equal(await toPgRun([`--from=${src}`, '--force-empty-target'], { CUTOVER_PG_URL: url, DATABASE_URL: url, DB_BACKEND: 'pg' }, log3), 1);
  assert.ok(log3.lines.some(l => /database this app runs on/.test(l)));
  assert.equal(await toPgRun([`--from=${src}`], {}, logs()), 2, 'no CUTOVER_PG_URL');
  assert.equal(await toPgRun(['--nope'], { CUTOVER_PG_URL: url }, logs()), 2);
});

/** A copy that must be refused with nothing left in the target. */
async function refused(extra, re, opts = {}) {
  const src = await seeded(extra);
  const url = await newPg();
  const log = logs();
  await assert.rejects(DC.sqliteToPg({ sqliteFile: src, pgUrl: url, log, ...opts }), e => { log.lines.push(DC.safeError(e), ...(e.lines || [])); return e.safe && re.test([e.message, ...(e.lines || [])].join('\n')); });
  assert.equal(Number((await pgq(url, 'SELECT count(*) AS n FROM users'))[0].n), 0, 'nothing written');
  noData(log.lines);
  return { src, url, log };
}

test('refusals: NUL in text (or replaced and reported with --replace-nul), invalid UTF-8, wrong storage classes', { skip }, async () => {
  const nul = db => db.prepare("UPDATE users SET bio=? WHERE id='u2'").run(`a\0b ${SECRET}`);
  const { src } = await refused(nul, /users\.bio: 1 NUL character/);
  const url = await newPg();
  const log = logs();
  const r = await DC.sqliteToPg({ sqliteFile: src, pgUrl: url, replaceNul: true, log });
  assert.equal(r.ok, true);
  assert.ok(r.notes.some(l => /users\.bio: 1 NUL replaced by U\+FFFD/.test(l)));
  assert.equal((await pgq(url, "SELECT bio FROM users WHERE id='u2'"))[0].bio, `a�b ${SECRET}`);
  noData(log.lines);
  await refused(db => db.prepare("UPDATE users SET display_name=CAST(x'61ff62' AS TEXT) WHERE id='u3'").run(), /users\.display_name: 1 invalid UTF-8/);
  await refused(db => db.prepare("UPDATE users SET last_seen='soon' WHERE id='u1'").run(), /users\.last_seen: 1 value\(s\) that are not int/);
  await refused(db => db.prepare("UPDATE users SET bio=x'00ff' WHERE id='u1'").run(), /users\.bio: 1 value\(s\) that are not text/);
  await refused(db => db.prepare("UPDATE ai_spend SET calls=1.5 WHERE day='2026-12-01'").run(), /ai_spend\.calls: 1 value\(s\) that are not int/);
});

test('refusals: a row pointing at nothing, and schemas that differ', { skip }, async () => {
  await refused(db => { db.pragma('foreign_keys = OFF'); db.prepare("INSERT INTO oomba_files (id, chat_id, owner_id, kind, created_at) VALUES ('orphan', 'gone', 'u1', 'k', 1)").run(); }, /foreign key does not hold.*oomba_files/);
  await refused(db => db.exec('ALTER TABLE users ADD COLUMN extra_zz TEXT'), /users\.extra_zz is in SQLite but not in Postgres/);
  await refused(db => db.exec('CREATE TABLE extra_table_zz (a TEXT)'), /table extra_table_zz is in SQLite but not in Postgres/);
});

test('CUTOVER_LEAVE_TABLES: a table only SQLite has is refused unless named, then stays in SQLite with its count logged', { skip }, async () => {
  const extra = db => { db.exec('CREATE TABLE payouts_zz (id INTEGER PRIMARY KEY, n INTEGER)'); db.prepare('INSERT INTO payouts_zz (n) VALUES (?)').run(7); };
  const { src } = await refused(extra, /table payouts_zz is in SQLite but not in Postgres/);
  const url = await newPg();
  const log = logs();
  const r = await DC.sqliteToPg({ sqliteFile: src, pgUrl: url, leaveTables: ['payouts_zz'], log });
  assert.equal(r.ok, true);
  assert.ok(log.lines.some(l => /left in SQLite \(not copied\): payouts_zz 1 rows/.test(l)), 'the left table is logged');
  assert.equal(Number((await pgq(url, 'SELECT count(*) AS n FROM users'))[0].n) > 0, true, 'the rest copied');
  const v = await DC.verifyCopy({ sqliteFile: src, pgUrl: url, leaveTables: ['payouts_zz'], log });
  assert.equal(v.ok, true);
  // a name that is in Postgres too is never left out: the schema check still runs on it
  const url2 = await newPg();
  const r2 = await DC.sqliteToPg({ sqliteFile: src, pgUrl: url2, leaveTables: ['payouts_zz', 'users'], log: logs() });
  assert.equal(r2.ok, true);
  assert.equal(Number((await pgq(url2, 'SELECT count(*) AS n FROM users'))[0].n) > 0, true, 'users still copied');
  noData(log.lines);
});

test('pg-to-sqlite: refuses an existing file, --install only on Postgres, and puts the old file aside', { skip }, async () => {
  const src = await seeded();
  const url = await newPg();
  assert.equal((await DC.sqliteToPg({ sqliteFile: src, pgUrl: url })).ok, true);
  const data = fs.mkdtempSync(path.join(TMP, 'data-'));
  fs.writeFileSync(path.join(data, 'brb.db'), 'old');
  fs.writeFileSync(path.join(data, 'brb.db-wal'), 'old wal');
  const env = { CUTOVER_PG_URL: url, BRB_DATA_DIR: data, BRB_DB: '' };
  assert.equal(await toSqliteRun([`--to=${path.join(data, 'brb.db')}`], env, logs()), 2, 'never an existing file');
  assert.equal(await toSqliteRun(['--install'], env, logs()), 1, 'not while the app runs on SQLite');
  const log = logs();
  assert.equal(await toSqliteRun(['--install'], { ...env, DB_BACKEND: 'pg', DATABASE_URL: url }, log), 0);
  noData(log.lines);
  const aside = fs.readdirSync(path.join(data, 'cutover')).filter(f => f.startsWith('brb-before-rollback-')).sort();
  assert.equal(aside.length, 2, 'brb.db and its -wal set aside');
  assert.equal(fs.readFileSync(path.join(data, 'cutover', aside.find(f => f.endsWith('.db'))), 'utf8'), 'old');
  assert.ok(!fs.existsSync(path.join(data, 'brb.db-wal')));
  const d = new Database(path.join(data, 'brb.db'), { readonly: true });
  assert.equal(d.prepare('SELECT count(*) AS n FROM users').get().n, 3);
  assert.ok(d.prepare('SELECT count(*) AS n FROM migrations').get().n > 100, 'built by migrate()');
  d.close();
  // A Postgres-only change since the cutover: the schemas differ, refused, nothing left behind.
  await pgq(url, 'ALTER TABLE users ADD COLUMN pg_only_zz TEXT');
  const to = path.join(TMP, `back-${crypto.randomBytes(3).toString('hex')}.db`);
  const log2 = logs();
  assert.equal(await toSqliteRun([`--to=${to}`], env, log2), 1);
  assert.ok(log2.lines.some(l => /users\.pg_only_zz is in Postgres but not in SQLite/.test(l)));
  assert.ok(!fs.existsSync(to));
});

test('safeError: a Postgres error is reduced to its code and names, never its detail', () => {
  const e = Object.assign(new Error(`invalid input syntax for type bigint: "${SECRET}"`), { code: '22P02', severity: 'ERROR', detail: `Key (id)=(${SECRET})`, table: 'users', column: 'bio' });
  const s = DC.safeError(e);
  assert.equal(s, 'Postgres error 22P02 on table users, column bio');
  assert.equal(DC.safeError(Object.assign(new Error(`connect to postgres://u:pw@h/db ${SECRET}`), { code: 'ECONNREFUSED' })), 'Error ECONNREFUSED');
  assert.equal(DC.safeError(new TypeError(SECRET)), 'TypeError');
  assert.equal(DC.safeError(new DC.CopyError('The two schemas differ')), 'The two schemas differ');
});

test('fkOrder: parents first, a cycle still listed', () => {
  const fks = [{ table: 'b', parent: 'a' }, { table: 'c', parent: 'b' }, { table: 'x', parent: 'y' }, { table: 'y', parent: 'x' }, { table: 'a', parent: 'a' }];
  assert.deepEqual(DC.fkOrder(['c', 'b', 'a', 'x', 'y'], fks), ['a', 'b', 'c', 'x', 'y']);
});

test('data-size and export-data on Postgres', { skip }, async () => {
  const { execFileSync } = await import('node:child_process');
  const src = await seeded();
  const url = await newPg();
  assert.equal((await DC.sqliteToPg({ sqliteFile: src, pgUrl: url })).ok, true);
  const data = fs.mkdtempSync(path.join(TMP, 'data-'));
  const env = { ...process.env, BRB_DATA_DIR: data, BRB_DB: '', BRB_SILENT: '1', DB_BACKEND: 'pg', DATABASE_URL: url };
  delete env.PG_TEST_FOLDER_DBS;
  const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
  const size = execFileSync(process.execPath, [path.join(ROOT, 'scripts/data-size.js')], { env, encoding: 'utf8' });
  assert.match(size, /Database \(Postgres\)/);
  assert.match(size, /oomba_files\s+4/);
  assert.doesNotMatch(size, /Zelda|Lovelace|postgres:\/\//);
  const json = JSON.parse(execFileSync(process.execPath, [path.join(ROOT, 'scripts/data-size.js'), '--json', '--pg-env=CUTOVER_PG_URL'], { env: { ...env, DB_BACKEND: 'sqlite', CUTOVER_PG_URL: url }, encoding: 'utf8' }));
  assert.equal(json.db.tables.find(t => t.name === 'users').rows, 3);
  assert.ok(json.db.bigColumns.find(c => c.table === 'oomba_files').bytes >= 300000);
  const out = path.join(data, 'export.tgz');
  const said = execFileSync(process.execPath, [path.join(ROOT, 'scripts/export-data.js'), out], { env, encoding: 'utf8' });
  assert.match(said, /Copied the Postgres database: 194 tables/);
  assert.doesNotMatch(said, /Zelda|Lovelace|postgres:\/\//);
  const un = fs.mkdtempSync(path.join(TMP, 'un-'));
  execFileSync('tar', ['-xzf', out, '-C', un]);
  const d = new Database(path.join(un, 'brb.db'), { readonly: true });
  assert.equal(d.prepare('SELECT count(*) AS n FROM users').get().n, 3);
  assert.equal(d.prepare("SELECT length(bytes) AS n FROM oomba_files WHERE id='f4'").get().n, 300000);
  d.close();
});
