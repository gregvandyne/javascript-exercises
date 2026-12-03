// scripts/data-size.js (server/services/data-size.js): sizes and counts of the data folder and the database, never a
// file name, a row or a value (docs/plans/zero-downtime-deploys.md PR 0).
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { measure, format, measureFiles } from '../../server/services/data-size.js';

const SECRET = 'Zelda Quintanilla secret note';
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'brb-size-'));
  fs.mkdirSync(path.join(root, 'avatars'));
  fs.writeFileSync(path.join(root, 'avatars', 'user-zq1.jpg'), Buffer.alloc(1000));
  fs.writeFileSync(path.join(root, 'avatars', 'user-zq2.jpg'), Buffer.alloc(3000));
  fs.mkdirSync(path.join(root, 'uploads', 'game-zq'), { recursive: true });
  fs.writeFileSync(path.join(root, 'uploads', 'game-zq', 'file-zq'), SECRET);
  fs.mkdirSync(path.join(root, 'private-zq-folder'));
  fs.writeFileSync(path.join(root, 'private-zq-folder', 'x'), Buffer.alloc(10));
  const db = new Database(path.join(root, 'brb.db'));
  db.exec('CREATE TABLE notes(id INTEGER PRIMARY KEY, body TEXT); CREATE INDEX notes_body ON notes(body); CREATE TABLE game_versions(id TEXT PRIMARY KEY, html TEXT)');
  for (let i = 0; i < 50; i++) db.prepare('INSERT INTO notes(body) VALUES (?)').run(SECRET + i);
  db.prepare('INSERT INTO game_versions VALUES (?, ?)').run('v1', '<p>' + SECRET + '</p>');
  db.close();
  return root;
}

test('files: per known folder, unknown folders counted as other, no names', async () => {
  const root = fixture();
  const f = measureFiles(root);
  const av = f.folders.find(x => x.name === 'avatars');
  assert.deepEqual(av, { name: 'avatars', files: 2, bytes: 4000, largest: 3000 });
  assert.equal(f.folders.find(x => x.name === 'uploads').files, 1);
  assert.equal(f.folders.find(x => x.name === 'other').files, 1);
  assert.equal(f.dbFiles.length, 1);
  assert.equal(measureFiles(path.join(root, 'nope')).exists, false);
});

test('database: rows and bytes per table, big columns, opened read-only', async () => {
  const root = fixture();
  const before = fs.statSync(path.join(root, 'brb.db')).mtimeMs;
  const r = await measure({ dataDir: root, dbFile: path.join(root, 'brb.db') });
  const notes = r.db.tables.find(t => t.name === 'notes');
  assert.equal(notes.rows, 50);
  if (r.db.dbstat) assert.ok(notes.bytes >= 2 * r.db.pageSize, 'table and its index');
  const html = r.db.bigColumns.find(c => c.table === 'game_versions');
  assert.equal(html.rows, 1);
  assert.equal(html.bytes, ('<p>' + SECRET + '</p>').length);
  assert.equal(fs.statSync(path.join(root, 'brb.db')).mtimeMs, before);
  assert.equal(fs.existsSync(path.join(root, 'brb.db-wal')), false);
  // Never a value, a file name or an unknown folder's name, in either form.
  for (const out of [JSON.stringify(r), format(r)]) {
    assert.doesNotMatch(out, /Zelda|Quintanilla|zq/);
  }
  assert.match(format(r), /avatars\//);
  assert.match(format(r), /notes/);
});

test('no database file and no folder: still a report', async () => {
  const r = await measure({ dataDir: path.join(os.tmpdir(), 'brb-size-none-' + process.pid), dbFile: null });
  assert.equal(r.db, null);
  assert.match(format(r), /no data folder/);
});

test('the script runs against a data folder', () => {
  const root = fixture();
  const env = { ...process.env, BRB_DATA_DIR: root, BRB_DB: '' };
  const out = execFileSync(process.execPath, ['scripts/data-size.js'], { env, encoding: 'utf8' });
  assert.match(out, /Database:/);
  assert.doesNotMatch(out, /Zelda|zq/);
  const json = JSON.parse(execFileSync(process.execPath, ['scripts/data-size.js', '--json'], { env, encoding: 'utf8' }));
  assert.equal(json.db.tables.find(t => t.name === 'notes').rows, 50);
});
