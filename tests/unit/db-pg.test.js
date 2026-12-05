// The Postgres adapter's pieces that need no server (docs/decisions.md "Zero-downtime deploys: the Postgres adapter
// (4 Dec 2026)"): the statement translation (placeholders, LIKE), the dialect helpers, and the baseline schema being
// what the SQLite migrations give (scripts/pg-baseline.js --check). On Postgres (`npm run test:pg`) also the migration
// runner: each file once, recorded in schema_migrations.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { translate } = await import('../../server/db/pg.js');
const { PG, q } = await import('../../server/db.js');
const D = await import('../../server/db/dialect.js');

test('translate: ? becomes $n outside strings, names and comments; LIKE becomes ILIKE', () => {
  assert.equal(translate('SELECT * FROM t WHERE a=? AND b IN (?,?)'), 'SELECT * FROM t WHERE a=$1 AND b IN ($2,$3)');
  assert.equal(translate("SELECT json_extract(x, '$.a?') FROM t WHERE y=?"), "SELECT json_extract(x, '$.a?') FROM t WHERE y=$1");
  assert.equal(translate("SELECT 'it''s?' AS \"what?\", ? -- why?\n, ? /* and? */"), "SELECT 'it''s?' AS \"what?\", $1 -- why?\n, $2 /* and? */");
  assert.equal(translate('SELECT 1 WHERE name LIKE ? OR name NOT like ?'), 'SELECT 1 WHERE name ILIKE $1 OR name NOT ILIKE $2');
  assert.equal(translate("SELECT likes, unlike, 'LIKE' FROM t WHERE x ILIKE ?"), "SELECT likes, unlike, 'LIKE' FROM t WHERE x ILIKE $1");
  assert.equal(translate('SELECT 1 WHERE ? IS NULL OR ? IS NOT NULL OR a=?'), 'SELECT 1 WHERE $1::text IS NULL OR $2::text IS NOT NULL OR a=$3');
  assert.equal(translate('SELECT id FROM t ORDER BY updated_at DESC LIMIT -1 OFFSET ?'), 'SELECT id FROM t ORDER BY updated_at DESC NULLS LAST LIMIT ALL OFFSET $1');
});

test('translate: ORDER BY puts NULLs where SQLite does (first going up, last going down)', () => {
  const t = translate;
  assert.equal(t('SELECT a FROM t ORDER BY a'), 'SELECT a FROM t ORDER BY a NULLS FIRST');
  assert.equal(t('SELECT a FROM t ORDER BY a DESC, b, c ASC LIMIT 3'), 'SELECT a FROM t ORDER BY a DESC NULLS LAST, b NULLS FIRST, c ASC NULLS FIRST LIMIT 3');
  assert.equal(t("SELECT a FROM t ORDER BY lower(COALESCE(NULLIF(x,''), y)), CASE WHEN a IN (1,2) THEN 0 ELSE 1 END DESC"),
    "SELECT a FROM t ORDER BY lower(COALESCE(NULLIF(x,''), y)) NULLS FIRST, CASE WHEN a IN (1,2) THEN 0 ELSE 1 END DESC NULLS LAST");
  assert.equal(t('SELECT a FROM t ORDER BY a NULLS LAST'), 'SELECT a FROM t ORDER BY a NULLS LAST');
  assert.equal(t('SELECT * FROM (SELECT a FROM t ORDER BY a DESC LIMIT 5) s ORDER BY s.a'), 'SELECT * FROM (SELECT a FROM t ORDER BY a DESC NULLS LAST LIMIT 5) s ORDER BY s.a NULLS FIRST');
  assert.equal(t('SELECT a FROM t WHERE id NOT IN (SELECT id FROM t ORDER BY at DESC, rowid DESC LIMIT ?) ORDER BY ?'),
    'SELECT a FROM t WHERE id NOT IN (SELECT id FROM t ORDER BY at DESC NULLS LAST, rowid DESC NULLS LAST LIMIT $1) ORDER BY $2 NULLS FIRST');
  assert.equal(t('SELECT n FROM t WHERE k=? ORDER BY n FOR UPDATE'), 'SELECT n FROM t WHERE k=$1 ORDER BY n NULLS FIRST FOR UPDATE');
  assert.equal(t("SELECT string_agg(v, ',' ORDER BY v) FROM t"), "SELECT string_agg(v, ',' ORDER BY v NULLS FIRST) FROM t");
  assert.equal(t('SELECT a FROM t ORDER BY a;'), 'SELECT a FROM t ORDER BY a NULLS FIRST;');
});

test('dialect helpers: the SQLite text is what it was; Postgres gets its own', () => {
  const s = D.sqlFor('sqlite'), p = D.sqlFor('pg');
  assert.equal(s.day('created_at'), "strftime('%Y-%m-%d', created_at / 1000, 'unixepoch')");
  assert.equal(p.day('created_at'), "to_char(to_timestamp(created_at / 1000.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD')");
  assert.equal(s.jsonList('?'), 'SELECT value FROM json_each(?)');
  assert.equal(p.jsonList('?'), 'SELECT json_array_elements_text(?::json) AS value');
  assert.equal(s.groupConcat('name', "', '"), "GROUP_CONCAT(name, ', ')");
  assert.equal(p.groupConcat('name', "', '"), "string_agg(name, ', ')");
  assert.equal(s.jsonText('d.bg', 'id'), "json_extract(d.bg, '$.id')");
  assert.equal(p.jsonText('d.bg', 'id'), "(d.bg::json->>'id')");
  assert.equal(s.jsonLength('l.items'), 'json_array_length(l.items)');
  assert.equal(p.jsonLength('l.items'), 'json_array_length(l.items::json)');
  assert.equal(D.sql.day('x'), (PG ? p : s).day('x'), 'sql is the running backend\'s');
});

test('the dialect helpers run on this backend', async () => {
  const r = await q.get(`SELECT ${D.sql.day('?')} AS day, (${D.sql.jsonList('?')} LIMIT 1) AS first, ${D.sql.jsonText('?', 'id')} AS id, ${D.sql.jsonLength('?')} AS n`,
    Date.UTC(2026, 11, 4, 23, 59), JSON.stringify(['a', 'b']), JSON.stringify({ id: 'p1' }), JSON.stringify([1, 2, 3]));
  assert.deepEqual(r, { day: '2026-12-04', first: 'a', id: 'p1', n: 3 });
  const g = await q.get(`SELECT ${D.sql.groupConcat('v', "', '")} AS v FROM (SELECT 'a' AS v UNION ALL SELECT 'b') t`);
  assert.match(g.v, /^(a, b|b, a)$/);
});

test('the Postgres baseline is the SQLite schema (scripts/pg-baseline.js --check)', () => {
  const out = execFileSync(process.execPath, ['scripts/pg-baseline.js', '--check'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, DB_BACKEND: 'sqlite' } });
  assert.match(out, /up to date/);
});

test('Postgres: the migration runner applies each file once and records it', { skip: !PG && 'Postgres only (npm run test:pg)' }, async () => {
  const rows = await q.all('SELECT name FROM schema_migrations ORDER BY name');
  assert.equal(rows[0].name, '0000_baseline');
  const { migratePg } = await import('../../server/db/pg-migrate.js');
  const { adapter } = await import('../../server/db.js').then(m => ({ adapter: m._adapter }));
  assert.deepEqual(await migratePg(adapter.pool), [], 'nothing left to run');
  assert.equal((await q.get("SELECT COUNT(*) AS n FROM pg_extension WHERE extname='citext'")).n, 1);
  // citext under C: usernames are unique and found whatever their case, as COLLATE NOCASE does on SQLite.
  await q.run("INSERT INTO users(id, username, display_name, created_at) VALUES ('pgu1', 'MixedCase', 'M', 1)");
  assert.equal((await q.get('SELECT id FROM users WHERE username=?', 'mixedcase')).id, 'pgu1');
  await assert.rejects(q.run("INSERT INTO users(id, username, display_name, created_at) VALUES ('pgu2', 'MIXEDCASE', 'M', 1)"), /duplicate key/);
});
