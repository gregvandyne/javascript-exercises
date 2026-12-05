// scripts/check-promise-uses.js: a promise of an async function used as if it were its value (docs/plans/
// zero-downtime-deploys.md PR 2d). It reads with @babel/parser, which comes with jscodeshift (a dev dependency): where
// it isn't installed the tests are skipped, as the checker can't run there either.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

let C = null;
try { C = await import('../../scripts/check-promise-uses.js'); } catch { C = null; }
const skip = C ? false : '@babel/parser (with jscodeshift, a dev dependency) is not installed';

/** Check files held in memory: { 'server/a.js': source }. */
function finds(files) {
  const abs = Object.fromEntries(Object.entries(files).map(([k, v]) => [`/x/${k}`, v]));
  return C.check(Object.keys(abs), { read: f => abs[f], exists: f => f in abs, root: '/x' }).map(x => `${x.file}:${x.line} ${x.what}`);
}
const LIB = "export async function may(u) { return !!u; }\nexport const count = async () => 2;\nexport function plain() { return 1; }\n";

test('a promise in a condition, after !, read, in a template, an object or an argument is found', { skip }, () => {
  const out = finds({
    'server/a.js': LIB,
    'server/b.js': "import { may, plain } from './a.js';\nimport * as A from './a.js';\n" +
      'export function f(u, res) {\n' +
      '  if (may(u)) plain();\n' +                         // 4
      '  const no = !A.may(u);\n' +                        // 5
      '  const { n } = A.count();\n' +                     // 6
      '  const s = `${A.count()}`;\n' +                    // 7
      '  res.json({ n: A.count() });\n' +                  // 8
      '  const ok = u && may(u);\n' +                      // 9
      '  return [no, n, s, ok, [u].filter(may)];\n' +      // 10
      '}\n',
  });
  assert.deepEqual(out.map(x => x.split(' ')[0]), ['server/b.js:4', 'server/b.js:5', 'server/b.js:6', 'server/b.js:7', 'server/b.js:8', 'server/b.js:9', 'server/b.js:10']);
  assert.match(out[5], /mixed with plain values/);
  assert.match(out[6], /may passed to filter\(\)/);
});

test('awaited, returned, a statement, kept as a promise, Promise.all and .then are fine; a shadowing name is not followed', { skip }, () => {
  assert.deepEqual(finds({
    'server/a.js': LIB,
    'server/b.js': "import { may, count } from './a.js';\n" +
      'export async function f(u) {\n' +
      '  if (await may(u)) count();\n' +
      '  const p = count();\n' +
      '  const all = await Promise.all([count(), may(u)]);\n' +
      '  may(u).then(() => {});\n' +
      '  const list = await Promise.all([u].map(may));\n' +
      '  const g = may => may ? 1 : 0;\n' +
      '  return (await p) + all.length + list.length + g(u) + (u ? 1 : 0) && count();\n' +
      '}\n' +
      'export const h = u => may(u);\n',
  }), []);
});

test('an async generator is iterated with for await, not awaited: never a find', { skip }, () => {
  assert.deepEqual(finds({
    'server/g.js': 'async function* rows(n) { for (let i = 0; i < n; i++) yield i; }\n' +
      'export const pick = async function* () { yield 1; };\n' +
      'export async function total() { let t = 0; for await (const r of rows(3)) t += r; for await (const x of pick()) t += x; return t; }\n',
  }), []);
});

test('a sync function whose value is a promise or a plain value is found; a local wrapper of an async call is followed', { skip }, () => {
  assert.deepEqual(finds({
    'server/a.js': LIB,
    'server/b.js': "import { may, count } from './a.js';\n" +
      'export const teacher = u => !!u && may(u);\n' +                       // 2: the route gate of decks.js
      'export function staff(u) { return u ? may(u) : false; }\n' +          // 3
      'export const fine = async u => !!u && may(u);\n' +                    // awaited by its own callers
      'const mk = n => count(n);\n' +
      'export function f() { const x = mk(1); return mk(2).n + x; }\n',      // 6: a wrapper's promise read
  }).map(x => x.split(' ')[0]), ['server/b.js:2', 'server/b.js:3', 'server/b.js:6']);
});

test('dynamic imports and re-exports are followed; `// promise-use: ok` skips a line', { skip }, () => {
  assert.deepEqual(finds({
    'server/a.js': LIB,
    'server/c.js': "export { may } from './a.js';\n",
    'tests/t.test.js': "const { may } = await import('../server/c.js');\nconst M = await import('../server/a.js');\n" +
      'if (may(1)) console.log(1);\n' +
      'if (M.count()) console.log(2); // promise-use: ok (a test of the checker)\n',
  }), ['tests/t.test.js:3 may() is a promise here (IfStatement): await it']);
});

test('the repository has no promise used as a value', { skip }, () => {
  const out = C.check(C.listFiles()).map(x => `${x.file}:${x.line} ${x.what}`);
  assert.deepEqual(out, []);
});
