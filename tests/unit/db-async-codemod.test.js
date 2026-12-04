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
    ["ids.sort((a, b) => q.get('SELECT 1') ? a - b : 0)", /a \.sort\(\) callback/],
    ["({ get n() { return q.get('SELECT 1'); } })", /inside a get/],
    ["class K { m() { return q.get('SELECT 1'); } }", /inside a method/],
    ["function* g() { yield q.get('SELECT 1'); }", /inside a generator/],
    ["register(() => q.get('SELECT 1'))", /a callback of register\(\)/],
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

test('filter, forEach, some, find and reduce callbacks become the awaiting helpers of server/db/each.js, imported once', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\n" +
      "export function f(ids) { ids.forEach(id => q.run('DELETE FROM t WHERE id=?', id)); return ids.filter(id => q.get('SELECT 1 FROM t WHERE id=?', id)); }\n" +
      "export function g(ids) { return ids.some(id => q.get('SELECT 1 FROM t WHERE id=?', id)) && ids.reduce((n, id) => n + q.get('SELECT n FROM t WHERE id=?', id).n, 0); }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  const a = out['server/services/a.js'];
  assert.match(a, /import \{ filterAsync, forEachAsync, reduceAsync, someAsync \} from '\.\.\/db\/each\.js';/);
  assert.match(a, /export async function f\(ids\) \{ await forEachAsync\(ids, async id => await qa\.run/);
  assert.match(a, /return await filterAsync\(ids, async id => await qa\.get/);
  assert.match(a.replace(/\s+/g, ' '), /await reduceAsync\( ?ids, async \(n, id\) => n \+ \(await qa\.get\('SELECT n FROM t WHERE id=\?', id\)\)\.n, 0 ?\)/);
});

test('the helpers behave like the array methods, one item at a time, in order', async () => {
  const E = await import('../../server/db/each.js');
  const seen = [];
  const slow = async x => { await new Promise(r => setTimeout(r, 5 - x)); seen.push(x); return x % 2; };
  assert.deepEqual(await E.filterAsync([1, 2, 3, 4], slow), [1, 3]);
  assert.deepEqual(seen, [1, 2, 3, 4], 'in order, never at once');
  assert.equal(await E.someAsync([2, 4, 5], slow), true);
  assert.equal(await E.everyAsync([1, 3, 4], slow), false);
  assert.equal(await E.findAsync([2, 3, 5], slow), 3);
  assert.equal(await E.findIndexAsync([2, 4], slow), -1);
  assert.deepEqual(await E.flatMapAsync([1, 2], async x => [x, x]), [1, 1, 2, 2]);
  assert.equal(await E.reduceAsync([1, 2, 3], async (a, b) => a + b), 6);
  assert.equal(await E.reduceAsync([], async (a, b) => a + b, 10), 10);
  await assert.rejects(E.reduceAsync([], async (a, b) => a + b), TypeError);
  const order = [];
  await E.forEachAsync(new Set(['a', 'b']), async (x, i) => { order.push(`${x}${i}`); });
  assert.deepEqual(order, ['a0', 'b1'], 'any iterable, with the index');
});

test('VC.dryRun(cb) whose callback becomes async becomes await VC.dryRunAsync(async cb)', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nexport function save(id) { q.run('UPDATE t SET n=1 WHERE id=?', id); return { ok: true }; }\n",
    'server/services/b.js': "import * as VC from './verify-change.js';\nimport { save } from './a.js';\nexport function check(id) { const r = VC.dryRun(() => save(id)); return r.ok; }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  assert.match(out['server/services/b.js'], /export async function check\(id\) \{ const r = await VC\.dryRunAsync\(async \(\) => await save\(id\)\); return r\.ok; \}/);
});

test('a registry method (companion-actions run/plan) can become async, and the registry\'s calls of it are awaited', async () => {
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = {
    [`${ROOT}/server/services/companion-actions/demo.js`]: "import { q } from '../../db.js';\nexport default [{ id: 'x', run(u, d) { q.run('DELETE FROM t WHERE id=?', d.id); return { ok: true }; }, view: (u, d) => ({ title: 'x' }) }];\n",
    [`${ROOT}/server/services/companion-actions/index.js`]: "const registry = {};\nexport function runAction(u, p) { const a = registry[p.action]; const r = a.run(u, p.data); return r.ok; }\nexport function cardView(u, p) { return registry[p.action].view(u, p.data); }\n",
  };
  const r = run({ files: Object.keys(files), batch: [Object.keys(files)[0]], read: f => files[f], db: `${ROOT}/server/db.js` });
  assert.deepEqual(r.problems, []);
  const [demo, index] = Object.keys(files).map(f => r.changed.get(f));
  assert.match(demo, /async run\(u, d\) \{ await qa\.run/);
  assert.match(index, /export async function runAction\(u, p\) \{ const a = registry\[p\.action\]; const r = await a\.run\(u, p\.data\); return r\.ok; \}/);
  assert.match(index, /export function cardView/, 'a method that stayed sync keeps its callers');
});

test('a hook registry: a callback that becomes async has its dispatch loop awaited, and that is followed up', async () => {
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = {
    [`${ROOT}/server/services/hooky.js`]: "import { q } from '../db.js';\nimport { onClassLeave } from './schools.js';\nonClassLeave(x => { q.run('DELETE FROM t WHERE id=?', x.id); });\n",
    [`${ROOT}/server/services/schools.js`]: "const classLeaveHooks = [];\nexport const onClassLeave = fn => { classLeaveHooks.push(fn); };\nconst classLeft = x => { for (const fn of classLeaveHooks) fn(x); };\nexport function leave(x) { classLeft(x); return true; }\n",
    [`${ROOT}/server/services/jobsy.js`]: "import { q } from '../db.js';\nimport { register } from './jobs.js';\nregister('prune', 1000, () => { q.run('DELETE FROM t'); });\n",
    [`${ROOT}/server/services/jobs.js`]: "export function register(name, every, fn) {}\n",
  };
  const keys = Object.keys(files);
  const r = run({ files: keys, batch: [keys[0], keys[2]], read: f => files[f], db: `${ROOT}/server/db.js` });
  assert.deepEqual(r.problems, []);
  const schools = r.changed.get(keys[1]);
  assert.match(schools, /const classLeft = async x => \{ for \(const fn of classLeaveHooks\) await fn\(x\); \};/);
  assert.match(schools, /export async function leave\(x\) \{ await classLeft\(x\); return true; \}/);
  assert.match(r.changed.get(keys[2]), /register\('prune', 1000, async \(\) => \{ await qa\.run\('DELETE FROM t'\); \}\);/, 'jobs.register awaits its job');
});

test('db.transaction(fn)() and db.transaction(fn).immediate() become await txa(async fn); db leaves the import when unused', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { db, q } from '../db.js';\n" +
      "export function one() { db.transaction(() => { q.run('DELETE FROM t'); })(); }\n" +
      "export function two() { return db.transaction(() => q.get('SELECT 1')).immediate(); }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  const a = out['server/services/a.js'];
  assert.match(a, /import \{ qa, txa \} from '\.\.\/db\.js'/);
  assert.match(a, /export async function one\(\) \{ await txa\(async \(\) => \{ await qa\.run\('DELETE FROM t'\); \}\); \}/);
  assert.match(a, /export async function two\(\) \{ return await txa\(async \(\) => await qa\.get\('SELECT 1'\)\); \}/);
});

test('a seed: one function of a module made async (its own q calls moved) and followed to its callers', () => {
  const abs = {
    '/x/server/db.js': "export const q = { run: () => {} };\nexport function audit(a) { q.run('INSERT INTO audit_log VALUES (?)', a); }\nexport function other() { q.run('X'); }\n",
    '/x/server/services/a.js': "import { audit } from '../db.js';\nexport function act() { audit('x'); return 1; }\n",
  };
  const r = run({ files: Object.keys(abs), batch: [], seeds: [{ file: '/x/server/db.js', name: 'audit' }], read: f => abs[f], db: '/x/server/db.js' });
  assert.deepEqual(r.problems, []);
  assert.match(r.changed.get('/x/server/db.js'), /export async function audit\(a\) \{ await qa\.run\('INSERT INTO audit_log/);
  assert.match(r.changed.get('/x/server/db.js'), /export function other\(\) \{ q\.run\('X'\); \}/, 'the rest of the module is left');
  assert.match(r.changed.get('/x/server/services/a.js'), /export async function act\(\) \{ await audit\('x'\); return 1; \}/);
});

test('a function that became async may be passed to an Express route or app.use as middleware', () => {
  const { problems } = go({
    'server/routes/a.js': "import { q } from '../db.js';\nconst guard = (req, res, next) => q.get('SELECT 1') ? next() : res.end();\nrouter.get('/x', guard, (req, res) => res.end());\napp.use(guard);\nregister(guard);\n",
  }, ['server/routes/a.js']);
  assert.deepEqual(problems.map(p => p.why), ['guard became async but is used as a value here (CallExpression)'], 'only the register() use stops');
});

test('a table marked `// db-async: awaited` may hold functions that became async', () => {
  const { problems } = go({
    'server/routes/a.js': "import { q } from '../db.js';\nconst tabA = () => q.get('SELECT 1');\nconst tabB = () => q.get('SELECT 2');\nconst tabs = { a: tabA }; // db-async: awaited\nconst other = { b: tabB };\n",
  }, ['server/routes/a.js']);
  assert.deepEqual(problems.map(p => p.why), ['tabB became async but is used as a value here (ObjectProperty)']);
});

test('a default parameter that becomes async moves into the body', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nconst row = id => q.get('SELECT * FROM t WHERE id=?', id);\nexport function games(id, r = row(id)) {\n  return r.n;\n}\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  assert.match(out['server/services/a.js'], /export async function games\(id, r\) \{\n\s+if \(r === undefined\)\s+r = await row\(id\);\n\s+return r\.n;/);
});

test('a transparent wrapper (nudges.js safe) is seen through: the wrapped export is followed to its callers', async () => {
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = {
    [`${ROOT}/server/services/nudges.js`]: "import { q } from '../db.js';\nconst safe = (name, fn) => (...a) => fn(...a);\nexport const onStart = safe('start', ({ id }) => { q.run('UPDATE t SET n=1 WHERE id=?', id); return { ok: true }; });\n",
    [`${ROOT}/server/services/billing-x.js`]: "import { onStart } from './nudges.js';\nexport function started(id) { return onStart({ id }).ok; }\n",
  };
  const keys = Object.keys(files);
  const r = run({ files: keys, batch: [keys[0]], read: f => files[f], db: `${ROOT}/server/db.js` });
  assert.deepEqual(r.problems, []);
  assert.match(r.changed.get(keys[0]), /export const onStart = safe\('start', async \(\{ id \}\) => \{ await qa\.run/);
  assert.match(r.changed.get(keys[1]), /export async function started\(id\) \{ return \(await onStart\(\{ id \}\)\)\.ok; \}/);
});

test('a named function passed to a one-function hook: the hook\'s call is awaited', async () => {
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = {
    [`${ROOT}/server/services/homeroom-live.js`]: "import { q } from '../db.js';\nimport * as SH from './homeroom-share.js';\nfunction shareDeskOf(c) { return q.get('SELECT 1 FROM t WHERE id=?', c.id); }\nSH.onDesk(shareDeskOf);\n",
    [`${ROOT}/server/services/homeroom-share.js`]: "let deskHook = null;\nexport const onDesk = fn => { deskHook = fn; };\nexport function board(c) { const d = deskHook ? deskHook(c) : null; return d; }\n",
  };
  const keys = Object.keys(files);
  const r = run({ files: keys, batch: [keys[0]], read: f => files[f], db: `${ROOT}/server/db.js` });
  assert.deepEqual(r.problems, []);
  assert.match(r.changed.get(keys[1]), /export async function board\(c\) \{ const d = deskHook \? await deskHook\(c\) : null; return d; \}/);
});

test('a test that loads db.js with `const { q, tx } = await import(...)` moves too', () => {
  const { out, problems } = go({
    'tests/unit/t.test.js': "import test from 'node:test';\nconst { q, uid, tx } = await import('../../server/db.js');\ntest('x', () => { tx(() => { q.run('DELETE FROM t'); }); assert(q.get('SELECT 1'), uid()); });\n",
  }, ['tests/unit/t.test.js']);
  assert.deepEqual(problems, []);
  const t = out['tests/unit/t.test.js'];
  assert.match(t, /const \{ uid, qa, txa \} = await import\('\.\.\/\.\.\/server\/db\.js'\);/);
  assert.match(t, /test\('x', async \(\) => \{ await txa\(async \(\) => \{ await qa\.run\('DELETE FROM t'\); \}\); assert\(await qa\.get\('SELECT 1'\), uid\(\)\); \}\);/);
});

test('defaults inside a destructured parameter, and in an arrow with no braces, move into the body in order', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nconst row = id => q.get('SELECT * FROM t WHERE id=?', id);\nexport function tok(u, text, { names = row(u), index = row(u).n, keep = 1 } = {}) {\n  return [names, index, keep, text];\n}\nexport const title = (u, n = row(u)) => n.t;\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  const a = out['server/services/a.js'];
  assert.match(a, /export async function tok\(u, text, \{ names, index, keep = 1 \} = \{\}\) \{\n\s+if \(names === undefined\)\s+names = await row\(u\);\n\s+if \(index === undefined\)\s+index = \(await row\(u\)\)\.n;\n\s+return \[/);
  assert.match(a, /export const title = async \(u, n\) => \{\n\s+if \(n === undefined\)\s+n = await row\(u\);\n\s+return n\.t;\n\};/);
});

test('keyed and Map hook registries, Array.from and event listeners', async () => {
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = {
    [`${ROOT}/server/services/fam.js`]: "import { q } from '../db.js';\nimport { registerOwnerKind } from './billing.js';\nimport { registerPaidBudget } from './ai-budget.js';\nregisterOwnerKind('family', id => q.get('SELECT 1 FROM f WHERE id=?', id));\nregisterPaidBudget('fam', () => q.get('SELECT 1 n').n);\nexport const rows = n => Array.from({ length: n }, (_, i) => q.get('SELECT ? n', i));\nexport function listen(ws) { ws.on('message', m => { q.run('INSERT INTO m VALUES (?)', m); }); }\n",
    [`${ROOT}/server/services/billing.js`]: "function ownerKinds() { return ownerKinds.map || (ownerKinds.map = new Map()); }\nexport function registerOwnerKind(kind, exists) { ownerKinds().set(kind, exists); }\nexport function ownerKindExists(kind, id) { const f = ownerKinds().get(kind); return !!(f && id && f(String(id))); }\n",
    [`${ROOT}/server/services/ai-budget.js`]: "const paidSources = new Map();\nexport function registerPaidBudget(name, fn) { paidSources.set(name, fn); }\nexport function paidUsd() { let usd = 0; for (const fn of paidSources.values()) usd += fn(); return usd; }\n",
  };
  const keys = Object.keys(files);
  const r = run({ files: keys, batch: [keys[0]], read: f => files[f], db: `${ROOT}/server/db.js` });
  assert.deepEqual(r.problems, []);
  assert.match(r.changed.get(keys[1]), /export async function ownerKindExists\(kind, id\) \{ const f = ownerKinds\(\)\.get\(kind\); return !!\(f && id && \(await f\(String\(id\)\)\)\); \}/);
  assert.match(r.changed.get(keys[2]), /export async function paidUsd\(\) \{ let usd = 0; for \(const fn of paidSources\.values\(\)\) usd \+= await fn\(\); return usd; \}/);
  const fam = r.changed.get(keys[0]);
  assert.match(fam, /export const rows = async n => await Promise\.all\(Array\.from\(\{ length: n \}, async \(_, i\) => await qa\.get\('SELECT \? n', i\)\)\);/);
  assert.match(fam, /ws\.on\('message', async m => \{ await qa\.run/);
  assert.match(fam, /registerPaidBudget\('fam', async \(\) => \(await qa\.get\('SELECT 1 n'\)\)\.n\);/);
});

test('assert.throws around a call that becomes async is assert.rejects, awaited', () => {
  const { out, problems } = go({
    'tests/unit/t.test.js': "import test from 'node:test';\nimport assert from 'node:assert/strict';\nconst { q } = await import('../../server/db.js');\ntest('x', () => { assert.throws(() => q.run('BAD'), /no/); assert.doesNotThrow(() => { q.get('SELECT 1'); }); });\n",
  }, ['tests/unit/t.test.js']);
  assert.deepEqual(problems, []);
  assert.match(out['tests/unit/t.test.js'], /test\('x', async \(\) => \{ await assert\.rejects\(async \(\) => await qa\.run\('BAD'\), \/no\/\); await assert\.doesNotReject\(async \(\) => \{ await qa\.get\('SELECT 1'\); \}\); \}\);/);
});

test('a method or callback on a line marked `// db-async: awaited` is made async (its callers were fixed by hand)', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nexport const tools = {\n  save(x) { // db-async: awaited\n    return q.run('INSERT INTO t VALUES (?)', x);\n  },\n};\nexport const as = u => (p) => q.get('SELECT ?', p); // db-async: awaited\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  assert.match(out['server/services/a.js'], /async save\(x\) \{ \/\/ db-async: awaited\n\s+return await qa\.run/);
  assert.match(out['server/services/a.js'], /export const as = u => async p => await qa\.get\('SELECT \?', p\);/);
});

test('a named function passed to .map/.filter or a timer, an alias, and an import of the alias', () => {
  const { out, problems } = go({
    'server/services/a.js': "import { q } from '../db.js';\nconst row = id => q.get('SELECT * FROM t WHERE id=?', id);\nexport const get = row;\nexport const many = ids => ids.map(row).filter(Boolean);\nexport const some = ids => ids.filter(row);\nconst kick = () => { q.run('DELETE FROM t'); };\nexport function later() { setImmediate(kick); }\n",
    'server/services/b.js': "import { get } from './a.js';\nexport function name(id) { return get(id).name; }\n",
  }, ['server/services/a.js']);
  assert.deepEqual(problems, []);
  const a = out['server/services/a.js'];
  assert.match(a, /export const many = async ids => \(await Promise\.all\(ids\.map\(row\)\)\)\.filter\(Boolean\);/);
  assert.match(a, /export const some = async ids => await filterAsync\(ids, row\);/);
  assert.match(a, /setImmediate\(kick\);/);
  assert.match(out['server/services/b.js'], /export async function name\(id\) \{ return \(await get\(id\)\)\.name; \}/);
});

test('a function passed to another module\'s function: that function awaits its calls of the parameter', () => {
  const { out, problems } = go({
    'server/services/chat.js': "import { q } from '../db.js';\nexport function present(m) { return q.get('SELECT ? n', m).n; }\n",
    'server/services/team.js': "export function inboxRow(me, t, present) { const shown = present(me); return shown + t; }\n",
    'server/routes/chat.js': "import * as chat from '../services/chat.js';\nimport * as team from '../services/team.js';\nexport const row = u => team.inboxRow(u, 1, chat.present);\n",
  }, ['server/services/chat.js']);
  assert.deepEqual(problems, []);
  assert.match(out['server/services/team.js'], /export async function inboxRow\(me, t, present\) \{ const shown = await present\(me\);/);
  assert.match(out['server/routes/chat.js'], /export const row = async u => await team\.inboxRow\(u, 1, chat\.present\);/);
});
