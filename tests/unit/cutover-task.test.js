// CUTOVER_TASK: the cutover's data tasks run inside the web service (server/services/cutover-task.js,
// scripts/cutover-task.js; docs/decisions.md "Zero-downtime deploys: the data copy (5 Dec 2026)"). The refusals and
// files-to-r2 (over a fake S3) run everywhere; the Postgres tasks need PG_TEST_URL (a local Postgres), like
// tests/unit/data-copy.test.js.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import Database from 'better-sqlite3';
import pg from 'pg';
import { startCutoverTask } from '../../server/services/cutover-task.js';
import { runTask, readStatus, leaveList } from '../../scripts/cutover-task.js';
import * as DC from '../../server/db/data-copy.js';
import { R2_ENV, fakeS3 } from './_fake-s3.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'oomba-cutover-'));
const SECRET = 'Zelda-Quintanilla-secret';
const URL0 = process.env.PG_TEST_URL || '';
const local = URL0 && ['localhost', '127.0.0.1', '::1', '[::1]', ''].includes(new URL(URL0).hostname);
const skipPg = !local && 'needs PG_TEST_URL (a local Postgres)';
const made = [];
async function admin(sql) { const c = new pg.Client({ connectionString: URL0 }); await c.connect(); try { return await c.query(sql); } finally { await c.end(); } }
async function newPg() {
  const name = `oomba_t_pr5_${process.pid}_${crypto.randomBytes(3).toString('hex')}`;
  await admin(`CREATE DATABASE ${name}`);
  made.push(name);
  const u = new URL(URL0); u.pathname = `/${name}`; return u.toString();
}
after(async () => {
  for (const n of made) await admin(`DROP DATABASE IF EXISTS ${n} WITH (FORCE)`).catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true });
});
const logs = () => { const lines = []; const log = l => lines.push(String(l)); log.lines = lines; return log; };
const dataDir = () => fs.mkdtempSync(path.join(TMP, 'data-'));
const base = d => ({ PATH: process.env.PATH, BRB_DATA_DIR: d, BRB_DB: '', BRB_SILENT: '1' });

test('startCutoverTask: nothing without CUTOVER_TASK, an unknown task refused, a task started once after the delay', async () => {
  const said = [];
  const log = (level, msg) => said.push([level, msg]);
  assert.equal(startCutoverTask({ env: {}, log }), null);
  assert.equal(startCutoverTask({ env: { CUTOVER_TASK: 'drop-everything' }, log }), null);
  assert.equal(said.at(-1)[0], 'error');
  const spawned = [];
  const fake = (cmd, args, opts) => { spawned.push({ args, env: opts.env }); const ee = new EventEmitter(); ee.kill = sig => { ee.killed = sig; }; return ee; };
  const h = startCutoverTask({ env: { CUTOVER_TASK: 'verify', X: '1' }, log, spawnFn: fake, delayMs: 20 });
  assert.equal(h.task, 'verify');
  assert.equal(spawned.length, 0, 'not at once');
  await new Promise(r => setTimeout(r, 60));
  assert.equal(spawned.length, 1);
  assert.ok(spawned[0].args[0].endsWith('scripts/cutover-task.js'));
  assert.equal(spawned[0].args[1], 'verify');
  const child = h.child();
  h.stop();
  assert.equal(child.killed, 'SIGTERM');
  // Stopped before the delay: never starts.
  const h2 = startCutoverTask({ env: { CUTOVER_TASK: 'verify' }, log, spawnFn: fake, delayMs: 20 });
  h2.stop();
  await new Promise(r => setTimeout(r, 60));
  assert.equal(spawned.length, 1);
});

test('refusals: sqlite-to-pg only in maintenance mode, on SQLite, with CUTOVER_PG_URL; pg-to-sqlite only on Postgres', async () => {
  const d = dataDir();
  const cases = [
    ['sqlite-to-pg', { CUTOVER_PG_URL: 'postgres://u:pw@127.0.0.1:1/x' }, /MAINTENANCE_MODE is not 1/],
    ['sqlite-to-pg', { MAINTENANCE_MODE: '1', DB_BACKEND: 'pg', CUTOVER_PG_URL: 'postgres://u:pw@127.0.0.1:1/x' }, /already runs on Postgres/],
    ['sqlite-to-pg', { MAINTENANCE_MODE: '1' }, /CUTOVER_PG_URL is not set/],
    ['pg-to-sqlite', { DB_BACKEND: 'pg' }, /MAINTENANCE_MODE is not 1/],
    ['pg-to-sqlite', { MAINTENANCE_MODE: '1' }, /runs on SQLite/],
    ['verify', {}, /CUTOVER_PG_URL is not set/],
    ['files-to-r2', {}, /refused: .*BLOB_/],
    ['drop-everything', {}, /unknown task/],
  ];
  for (const [task, env, re] of cases) {
    const log = logs();
    assert.equal(await runTask(task, { ...base(d), ...env }, log), 1, task);
    assert.ok(log.lines.some(l => re.test(l)), `${task}: ${log.lines.join(' | ')}`);
    assert.ok(log.lines.every(l => l.startsWith(`[cutover ${task}] `)));
    assert.ok(!log.lines.join('\n').includes('pw@'), 'never the URL');
  }
  assert.equal(readStatus(d)['sqlite-to-pg'].state, 'failed');
});

test('files-to-r2: copies and checks every file, counts only, done once unless CUTOVER_TASK_RUN changes', async () => {
  const d = dataDir();
  fs.mkdirSync(path.join(d, 'avatars'), { recursive: true });
  fs.writeFileSync(path.join(d, 'avatars', 'user-zq1.jpg'), SECRET);
  fs.mkdirSync(path.join(d, 'dash-pictures'), { recursive: true });
  fs.writeFileSync(path.join(d, 'dash-pictures', 'pic-zq.pdf'), crypto.randomBytes(5000));
  const s3 = fakeS3();
  const env = { ...base(d), ...R2_ENV };
  const log = logs();
  assert.equal(await runTask('files-to-r2', env, log, { fetch: s3.fetch }), 0);
  assert.ok(log.lines.some(l => /2 files: copied 2, already there 0, failed 0/.test(l)), log.lines.join('\n'));
  const all = log.lines.join('\n');
  assert.doesNotMatch(all, /zq|Zelda|very-secret-value/);
  assert.equal(readStatus(d)['files-to-r2'].state, 'ok');
  const log2 = logs();
  assert.equal(await runTask('files-to-r2', env, log2, { fetch: s3.fetch }), 0);
  assert.ok(log2.lines.some(l => /already done/.test(l)));
  const log3 = logs();
  assert.equal(await runTask('files-to-r2', { ...env, CUTOVER_TASK_RUN: 'delta' }, log3, { fetch: s3.fetch }), 0);
  assert.ok(log3.lines.some(l => /copied 0, already there 2, failed 0/.test(l)));
  const st = fs.statSync(path.join(d, 'cutover', 'status.json'));
  assert.equal(st.mode & 0o777, 0o600);
  assert.doesNotMatch(fs.readFileSync(path.join(d, 'cutover', 'status.json'), 'utf8'), /zq|very-secret-value/);
});

/** A data folder with a SQLite file built by migrate() and a few rows (one with the secret). */
async function dataWithDb() {
  const d = dataDir();
  await DC.freshSqlite(path.join(d, 'brb.db'));
  const db = new Database(path.join(d, 'brb.db'));
  db.prepare("INSERT INTO users (id, username, display_name, created_at, bio) VALUES ('u1', 'ada', 'Ada', 1, ?)").run(SECRET);
  db.prepare("INSERT INTO sign_ins (user_id, at) VALUES ('u1', 9007199254740993)").run();
  db.close();
  return d;
}

test('sqlite-to-pg, verify and pg-to-sqlite as tasks: copied, checked, no drift, rolled back and installed', { skip: skipPg }, async () => {
  const d = await dataWithDb();
  const url = await newPg();
  const env = { ...base(d), MAINTENANCE_MODE: '1', CUTOVER_PG_URL: url };
  const log = logs();
  assert.equal(await runTask('sqlite-to-pg', env, log), 0, log.lines.join('\n'));
  assert.ok(log.lines.some(l => /copied and verified \d+ tables, \d+ rows .*no drift/.test(l)), log.lines.join('\n'));
  assert.deepEqual(fs.readdirSync(path.join(d, 'cutover')).filter(f => f.startsWith('snapshot-')), [], 'the snapshot is removed');
  // Run again (the target now has rows): already done; a new run label: refused, the target holds rows.
  assert.equal(await runTask('sqlite-to-pg', env, logs()), 0);
  const again = logs();
  assert.equal(await runTask('sqlite-to-pg', { ...env, CUTOVER_TASK_RUN: '2' }, again), 1);
  assert.ok(again.lines.some(l => /not empty/.test(l)));
  // verify, as a child process (the way the service starts it).
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/cutover-task.js'), 'verify'], { env: env, encoding: 'utf8' });
  assert.match(out, /\[cutover verify\] every count and checksum matches \(\d+ tables/);
  // The rollback: on the Postgres release, in maintenance mode.
  const pgEnv = { ...base(d), MAINTENANCE_MODE: '1', DB_BACKEND: 'pg', DATABASE_URL: url };
  const c = await DC.connectPg(url);
  try { await c.query("UPDATE users SET display_name='Ada after cutover' WHERE id='u1'"); } finally { await c.end(); }
  const back = logs();
  assert.equal(await runTask('pg-to-sqlite', pgEnv, back), 0, back.lines.join('\n'));
  assert.ok(back.lines.some(l => /installed/.test(l)));
  const db = new Database(path.join(d, 'brb.db'), { readonly: true });
  assert.equal(db.prepare("SELECT display_name FROM users WHERE id='u1'").get().display_name, 'Ada after cutover');
  assert.equal(db.prepare('SELECT at FROM sign_ins').safeIntegers(true).get().at, 9007199254740993n);
  db.close();
  assert.ok(fs.readdirSync(path.join(d, 'cutover')).some(f => /^brb-before-rollback-.*\.db$/.test(f)), 'the old file kept');
  for (const lines of [log.lines, back.lines, out.split('\n')]) assert.doesNotMatch(lines.join('\n'), /Zelda|postgres:\/\/|Ada after/);
});

test('CUTOVER_LEAVE_TABLES: a comma list of plain table names; anything else is dropped', () => {
  assert.deepEqual(leaveList({}), []);
  assert.deepEqual(leaveList({ CUTOVER_LEAVE_TABLES: ' ad_impressions, earnings ,payouts,' }), ['ad_impressions', 'earnings', 'payouts']);
  assert.deepEqual(leaveList({ CUTOVER_LEAVE_TABLES: 'users;drop,"x",Payouts,a b,ok_1' }), ['ok_1']);
});
