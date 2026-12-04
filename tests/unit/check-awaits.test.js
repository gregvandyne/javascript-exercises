// scripts/check-awaits.js: an unawaited promise of the async database API (qa/txa) fails `npm test`; awaited, returned
// and Promise.all'd calls pass; only names imported from server/db.js count (docs/decisions.md "Zero-downtime deploys:
// the async database API (3 Dec 2026)"). Fixtures: tests/fixtures/check-awaits/.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkSource, checkPaths, apiNames } from '../../scripts/check-awaits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIX = path.join(ROOT, 'tests/fixtures/check-awaits');
const read = f => fs.readFileSync(path.join(FIX, f), 'utf8');

test('the good fixture passes: awaited, returned, arrow bodies, yielded, Promise.all, strings and comments, the ignore comment', () => {
  assert.deepEqual(checkSource(read('good.js')), []);
});

test('the bad fixture: every line marked BAD is found, and nothing else', () => {
  const src = read('bad.js');
  const want = src.split('\n').map((l, i) => (/\/\/ BAD /.test(l) ? i + 1 : 0)).filter(Boolean);
  assert.equal(want.length, 11);
  assert.deepEqual(checkSource(src).map(f => f.line), want);
});

test('only names imported from server/db.js are checked, under their local names', () => {
  assert.deepEqual([...apiNames("import { q, qa as aq, txa } from '../db.js';").q], ['aq']);
  assert.deepEqual([...apiNames("const { qa: x, txa: t } = await import('../../server/db.js');").tx], ['t']);
  assert.deepEqual([...apiNames("import { qa } from './questions.js';").q], []);
  assert.deepEqual(checkSource("const qa = { run() {} };\nqa.run('x');"), []);
  assert.deepEqual(checkSource("import { qa as aq } from '../db.js';\naq.run('x');\nexport const f = async () => { await aq.run('y'); };").map(f => f.line), [2]);
});

test('the CLI exits 1 with file:line on a find, 0 on clean code; the repository is clean', () => {
  const bad = spawnSync(process.execPath, ['scripts/check-awaits.js', path.join(FIX, 'bad.js')], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /tests\/fixtures\/check-awaits\/bad\.js:5: qa\.run\(\.\.\.\) is not awaited/);
  assert.match(execFileSync(process.execPath, ['scripts/check-awaits.js', path.join(FIX, 'good.js')], { cwd: ROOT, encoding: 'utf8' }), /every async database call is awaited/);
  assert.deepEqual(checkPaths(), [], 'server, scripts and tests have no unawaited async database call (the fixtures are skipped)');
});

test('npm test runs the check before the tests', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.test, /^node scripts\/check-awaits\.js && /);
  assert.equal(pkg.scripts['check-awaits'], 'node scripts/check-awaits.js');
});
