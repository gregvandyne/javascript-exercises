// The Lab kit's build (labkit/build.mjs): every committed Science and Math Lab page, and its seed .json's About, is what
// the sources build; and the pages and their sources never name the simulations they are measured against
// (docs/plans/science-and-math-lab.md section 0, "Original work": no attribution, nothing copied).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOne, slugs, KEPT_OUT } from '../../labkit/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));

test('labkit: each committed page and seed About is what the sources build (node labkit/build.mjs)', async () => {
  assert.ok(slugs().length >= 1);
  for (const slug of slugs()) {
    const b = await buildOne(slug);
    assert.ok(fs.readFileSync(b.out, 'utf8') === b.html, `seed-games/${slug}.html is stale: run node labkit/build.mjs`);
    assert.equal(fs.readFileSync(b.seedPath, 'utf8'), b.seedText, `seed-games/${slug}.json's about is stale: run node labkit/build.mjs`);
    const seed = JSON.parse(b.seedText);
    assert.ok(seed.about.topics.length >= 3 && seed.about.goals.length >= 3, `${slug}: Topics and Sample learning goals`);
  }
});

test('labkit: no third-party names in the activities, the kit or their seed files', () => {
  const files = [...walk(path.join(ROOT, 'labkit')), ...slugs().flatMap(s => [`seed-games/${s}.html`, `seed-games/${s}.json`].map(f => path.join(ROOT, f)))];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const re of KEPT_OUT.slice(0, 3)) assert.ok(!re.test(text), `${path.relative(ROOT, f)} matches ${re}`);
  }
});
