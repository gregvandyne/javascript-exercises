// The codemod that moves files to the async database API (scripts/db-async-codemod.js; docs/plans/zero-downtime-deploys.md
// PR 2c): on small files held in memory, what it rewrites, how far it follows a function that became async, and where it
// stops and asks for a hand instead of guessing.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { run } = await import('../../scripts/db-async-codemod.js');

const DB = '/x/server/db.js';
/** Run on files given as { 'server/a.js': source }; the batch is the files named. */
function go(files, batch) {
  const abs = Object.fromEntries(Object.entries(files).map(([k, v]) => [`/x/${k}`, v]));
  const r = run({ files: Object.keys(abs), batch: batch.map(b => `/x/${b}`), read: f => abs[f], db: DB });
  const out = Object.fromEntries([...r.changed].map(([k, v]) => [k.replace('/x/', ''), v]));
  return { ...r, out, why: r.problems.map(p => p.why).join('\n') };
}

test('a db call gets await, its function async, and the import moves from q to qa', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q, now } from '../db.js';\nexport function count(id) {\n  return q.get('SELECT COUNT(*) n FROM t WHERE id=?', id).n;\n}\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  const a = out['server/services/a.js'];
  assert.match(a, /import \{ now, qa \} from '\.\.\/db\.js'/);
  assert.match(a, /export async function count\(id\)/);
  assert.match(a, /\(await qa\.get\('SELECT/);
  assert.doesNotMatch(a, /\bq\./);
});

test('tx(fn) becomes await txa(async fn)', () => {
  const { out } = go({
    'server/services/a.js': "import { q, tx } from '../db.js';\nexport function move(id) {\n  tx(() => { q.run('DELETE FROM t WHERE id=?', id); q.run('INSERT INTO u VALUES (?)', id); });\n}\n",
  }, ['server/services/a.js']);
  const a = out['server/services/a.js'];
  assert.match(a, /await txa\(async \(\) => \{ await qa\.run\('DELETE/);
  assert.match(a, /await qa\.run\('INSERT/);
  assert.match(a, /export async function move/);
  assert.match(a, /import \{ qa, txa \}/);
});

test('callers are followed: a local caller, another file by name and by namespace, a dynamic import, a route, a test', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nconst one = id => q.get('SELECT * FROM t WHERE id=?', id);\nexport function two(id) { return one(id) || null; }\n",
    'server/services/b.js': "import { two } from './a.js';\nexport function three(id) { return two(id); }\n",
    'server/services/c.js': "import * as A from './a.js';\nexport function four(id) { return A.two(id); }\n",
    'server/routes/r.js': "import { three } from '../services/b.js';\nrouter.get('/x', (req, res) => res.json(three(1)));\n",
    'tests/unit/t.test.js': "import test from 'node:test';\nconst { four } = await import('../../server/services/c.js');\ntest('x', () => { four(1); });\n",
    'server/services/d.js': "export function untouched() { return 1; }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  assert.match(out['server/services/a.js'], /const one = async id => await qa\.get/);
  assert.match(out['server/services/a.js'], /export async function two\(id\) \{ return \(await one\(id\)\) \|\| null; \}/);
  assert.match(out['server/services/b.js'], /export async function three\(id\) \{ return await two\(id\); \}/);
  assert.match(out['server/services/c.js'], /export async function four\(id\) \{ return await A\.two\(id\); \}/);
  assert.match(out['server/routes/r.js'], /router\.get\('\/x', async \(req, res\) => res\.json\(await three\(1\)\)\)/);
  assert.match(out['tests/unit/t.test.js'], /test\('x', async \(\) => \{ await four\(1\); \}\)/);
  assert.equal(out['server/services/d.js'], undefined, 'a file that calls nothing moved is left alone');
});

test('.map(cb) becomes await Promise.all(list.map(async cb))', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nexport function all(ids) { return ids.map(id => q.get('SELECT * FROM t WHERE id=?', id)); }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  assert.match(out['server/services/a.js'], /export async function all\(ids\) \{ return await Promise\.all\(ids\.map\(async id => await qa\.get/);
});

test('a callback given to a local async helper that awaits it is fine', () => {
  const { problems, out } = go({
    'server/services/a.js': "import { q } from '../db.js';\nexport function one() { return q.get('SELECT 1'); }\n",
    'tests/unit/t.test.js': "import { one } from '../../server/services/a.js';\nasync function at(t, fn) { return await fn(); }\nawait at(1, () => one());\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  assert.match(out['tests/unit/t.test.js'], /await at\(1, async \(\) => await one\(\)\)/);
});

test('it stops, naming the place, where an await cannot simply be added', () => {
  const cases = [
    ["ids.filter(id => q.get('SELECT 1 FROM t WHERE id=?', id))", /a \.filter\(\) callback/],
    ["ids.forEach(id => q.run('DELETE FROM t WHERE id=?', id))", /a \.forEach\(\) callback/],
    ["({ get n() { return q.get('SELECT 1'); } })", /inside a get/],
    ["class K { m() { return q.get('SELECT 1'); } }", /inside a method/],
    ["function* g() { yield q.get('SELECT 1'); }", /inside a generator/],
    ["register(() => q.get('SELECT 1'))", /a callback of register\(\)/],
    ["assert.throws(() => q.run('DELETE FROM t'))", /assert\.throws \(use assert\.rejects\)/],
  ];
  for (const [code, why] of cases) {
    const { problems } = go({ 'server/services/a.js': `import { q } from '../db.js';\nexport function f(ids) { ${code}; }\n` }, ['server/services/a.js']);
    assert.ok(problems.length, `${code}: stopped`);
    assert.match(problems.map(p => p.why).join('\n'), why, code);
  }
});

test('a function that became async but is passed as a value (here or in another file) stops the run', () => {
  const here = go({ 'server/services/a.js': "import { q } from '../db.js';\nfunction one() { return q.get('SELECT 1'); }\nregister(one);\n" }, ['server/services/a.js']);
  assert.match(here.why, /one became async but is used as a value/);
  const there = go({
    'server/services/a.js': "import { q } from '../db.js';\nexport function one() { return q.get('SELECT 1'); }\n",
    'server/services/b.js': "import { one } from './a.js';\nregister(one);\n",
  }, ['server/services/a.js']);
  assert.match(there.why, /one became async but is used as a value/);
});

test('a function that was already async keeps its callers as they are', () => {
  const { out } = go({
    'server/services/a.js': "import { q } from '../db.js';\nexport async function one() { return q.get('SELECT 1'); }\n",
    'server/services/b.js': "import { one } from './a.js';\nexport function kick() { one(); }\n",
  }, ['server/services/a.js']);
  assert.equal(out['server/services/b.js'], undefined);
});

test('`catch {}` with no binding survives the run unchanged', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nexport function one() { try { return q.get('SELECT 1'); } catch { return null; } }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  assert.match(out['server/services/a.js'], /\} catch \{ return null; \}/);
});

test('a read then a write outside a transaction is listed for the race audit; inside txa it is not', () => {
  const { rmw } = go({
    'server/services/a.js': "import { q, tx } from '../db.js';\n" +
      "export function bump(id) { const r = q.get('SELECT n FROM t WHERE id=?', id); q.run('UPDATE t SET n=? WHERE id=?', r.n + 1, id); }\n" +
      "export function safe(id) { tx(() => { const r = q.get('SELECT n FROM t WHERE id=?', id); q.run('UPDATE t SET n=? WHERE id=?', r.n + 1, id); }); }\n" +
      "export function write(id) { q.run('DELETE FROM t WHERE id=?', id); }\n" +
      "function load(id) { return q.get('SELECT list FROM t WHERE id=?', id); }\n" +
      "export function add(id, x) { const l = load(id); write(id); return l; }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(rmw.map(r => [r.fn, r.line]), [['bump', 2], ['add', 6]], 'through local helpers too');
});

test('an arrow called where it is written, (() => ...)(), is awaited where it is called', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nexport function f() { return { n: (() => { const r = q.get('SELECT 1'); return r; })() }; }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  assert.match(out['server/services/a.js'], /export async function f\(\) \{ return \{ n: await \(async \(\) => \{ const r = await qa\.get\('SELECT 1'\); return r; \}\)\(\) \}; \}/);
});
