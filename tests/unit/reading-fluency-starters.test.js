// Reading fluency starter passages (server/library/fluency-starters.json, written by scripts/build-fluency-starters.js;
// server/services/reading-fluency-starters.js; docs/decisions.md "Reading fluency: starter passages, Try next, passages
// by level (2 Dec 2026)"):
//   - every starter has levels on every scale, and they are what the method gives for its text (no AI, the same every
//     time); K to grade 8 are covered, two at each step;
//   - every starter has its book's credits (title, author or publisher, source, licence with its link) and a licence
//     that allows reuse and adaptation (CC BY 4.0, CC0, public domain: never SA, NC or ND), noted adapted when trimmed;
//   - a starter's text never changes: it matches its sha, and the script refuses a pick that would change it, keeping
//     retired ones for the readings that used them;
//   - the method agrees with the Story Library's own grade bands (it rises with them, within about a grade).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../../public/js/reading-fluency-core.js';
const ST = await import('../../server/services/reading-fluency-starters.js');
const B = await import('../../scripts/build-fluency-starters.js');

const seed = JSON.parse(fs.readFileSync(ST.SEED, 'utf8'));
const manifest = JSON.parse(fs.readFileSync(new URL('../../server/library/manifest.json', import.meta.url), 'utf8'));
const live = seed.starters.filter(s => !s.retired);

test('starters: K to grade 8, two at every Guided Reading level A to Z, each the length for its level', () => {
  assert.ok(live.length >= 50, `${live.length} starters`);
  for (const step of B.STEPS) assert.ok(live.filter(s => s.step === step).length >= 1 && live.filter(s => s.step === step).length <= B.PER_STEP, `step ${step}`);
  // two at every Guided Reading level; Z spans grades 7 and 8, two at each
  // (Y has one: no other story at grade 6.6 once no two passages share a page; the build reports it)
  for (const l of 'ABCDEFGHIJKLMNOPQRSTUVWXY') assert.equal(live.filter(s => s.levels.fp === l).length, l === 'Y' ? 1 : 2, `Guided Reading ${l}`);
  assert.equal(live.filter(s => s.levels.fp === 'Z').length, 4, 'Guided Reading Z: grades 7 and 8');
  assert.ok(live.some(s => s.levels.grade >= 7.5), 'grade 8');
  assert.equal(new Set(seed.starters.map(s => s.id)).size, seed.starters.length, 'ids are unique');
  // each from a different story: a different book, or another fable of a collection (a later page that opens a story)
  assert.equal(new Set(live.map(s => `${s.credits.bookId}:${s.credits.pages[0]}`)).size, live.length, 'each a different story');
  // no two share a page (a fable never shows up in two passages)
  const pages = live.flatMap(s => Array.from({ length: s.credits.pages[1] - s.credits.pages[0] + 1 }, (_, k) => `${s.credits.bookId}:${s.credits.pages[0] + k}`));
  assert.equal(new Set(pages).size, pages.length, 'no page in two passages');
  // the books whose story a swap cannot carry are left out
  for (const s of live) assert.ok(!B.SKIP_BOOKS.has(s.credits.bookId), s.id);
  assert.equal(new Set(live.filter(s => s.credits.pages[0] === 1).map(s => s.credits.bookId)).size, live.filter(s => s.credits.pages[0] === 1).length, 'one opening per book');
  for (const s of live) {
    assert.match(s.id, /^fs-[\w-]+-p\d+-v\d+$/);
    const { lo, hi } = B.lengthFor(s.step);
    assert.equal(s.wordCount, C.countWords(s.text), s.id);
    assert.ok(s.wordCount >= lo && s.wordCount <= hi, `${s.id}: ${s.wordCount} words for step ${s.step} (${lo} to ${hi})`);
    assert.ok(s.wordCount >= 40 && s.wordCount <= 260, `${s.id}: ${s.wordCount} words`);
    assert.equal(B.stepOf(s.levels.grade), s.step, `${s.id}: grade ${s.levels.grade} is step ${s.step}'s level`);
    assert.ok(s.readability.perSentence <= B.MAX_PER_SENTENCE, `${s.id}: no run-ons`);
    assert.ok(!/\d/.test(s.text) && /[.!?]["”’')]*$/.test(s.text), `${s.id}: whole sentences, no digits`);
    assert.ok(s.title && s.title.length <= 120, s.id);
  }
});

test('starters: levels on every scale, worked out from the text (no AI), stored in the seed', () => {
  for (const s of seed.starters) {
    for (const k of ['grade', ...C.SCALES]) assert.ok(s.levels[k] !== undefined && s.levels[k] !== '', `${s.id}: ${k}`);
    assert.deepEqual(C.cleanPassageLevels(s.levels), s.levels, `${s.id}: clean`);
    assert.deepEqual(ST.levelsOf(s.text), s.levels, `${s.id}: the method gives the stored levels`);
    for (const k of C.SCALES) assert.equal(s.levels[k], C.levelFromGrade(k, s.levels.grade), `${s.id}: ${k} from the grade`);
  }
  // the service's copy is the seed's
  assert.deepEqual(ST.currentStarters().map(s => s.id), live.map(s => s.id));
  assert.equal(ST.starterById(live[0].id).text, live[0].text);
  assert.equal(ST.starterById('nope'), null);
});

test('starters: credits for the attribution, and only licences that allow reuse and adaptation', () => {
  const allowed = Object.keys(ST.REUSE_LICENSES);
  assert.deepEqual(allowed.sort(), ['cc-by-4.0', 'cc0', 'public-domain']);
  for (const s of seed.starters) {
    const c = s.credits, book = manifest.books.find(b => b.id === c.bookId);
    assert.ok(book, `${s.id}: its book is in the Story Library`);
    assert.ok(allowed.includes(c.license), `${s.id}: ${c.license}`);
    assert.equal(c.license, book.credits.license, `${s.id}: the book's own licence`);
    assert.ok(!/nc|nd|sa/i.test(c.license.replace('public-domain', '')), `${s.id}: never NC, ND or SA`);
    assert.equal(c.licenseName, ST.REUSE_LICENSES[c.license].name);
    if (ST.REUSE_LICENSES[c.license].attribution) assert.match(c.licenseUrl, /^https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/$/, s.id);
    assert.equal(c.book, book.title);
    assert.ok(c.author.length || c.publisher || c.platform, `${s.id}: who made it`);
    assert.match(c.sourceUrl, /^https:\/\/(storyweaver\.org\.in|bloomlibrary\.org|www\.gutenberg\.org)\//, `${s.id}: the source`);
    assert.equal(typeof c.adapted, 'boolean');
    // adapted exactly when the passage is shorter than the book's text
    const whole = C.countWords(book.pages.map(p => p.text).join('\n\n'));
    assert.equal(c.adapted, s.wordCount < whole, `${s.id}: adapted ${c.adapted} (${s.wordCount} of ${whole} words)`);
    // the passage is the book's own words, in order (trimmed, never rewritten), with only the familiar names and words swapped in
    // (marked namesChanged, which its credit line says); a retired starter is the book's own words as published
    const bookText = book.pages.map(p => String(p.text || '').trim()).filter(Boolean).join('\n\n');
    const named = B.familiarNames(bookText);
    assert.ok((s.retired ? bookText : named).includes(s.text), `${s.id}: the book's own text`);
    if (!s.retired) assert.equal(!!c.namesChanged, !bookText.includes(s.text) || B.familiarNames(book.title) !== book.title, `${s.id}: namesChanged when a name was swapped`);
  }
});

test('starters never change: each text matches its sha; the script stops on a changed text and keeps retired ones', () => {
  for (const s of seed.starters) assert.equal(ST.shaOf(s.text), s.sha, `${s.id}: text and sha`);
  // the seed is what the script writes today (the same every time)
  const again = B.build({ manifest, previous: seed });
  assert.deepEqual(again.gaps, [{ step: 6.6, found: 1 }], 'every step has two (Z: grades 7 and 8 each) but Y, one');
  assert.deepEqual(again.seed, seed, 'the seed is current (node scripts/build-fluency-starters.js --check)');
  // a published starter whose text would change: refused
  const changed = { ...seed, starters: seed.starters.map((s, i) => (i === 0 ? { ...s, text: `${s.text} More.` } : s)) };
  assert.throws(() => B.build({ manifest, previous: changed }), /text would change/);
  // one no longer picked: kept, retired, for the readings that used it
  const old = { id: 'fs-old-p1-v0', title: 'Old', text: 'An old starter.', step: 0, levels: live[0].levels, credits: live[0].credits };
  const kept = B.build({ manifest, previous: { ...seed, starters: [...seed.starters, old] } }).seed.starters.find(s => s.id === old.id);
  assert.equal(kept.retired, true);
});

test('the level method: Flesch-Kincaid with a Spache-style score early; rises with the Story Library\'s grade bands', () => {
  const r = ST.readability('The cat sat. The dog ran. We had fun.');
  assert.equal(r.words, 9); assert.equal(r.sentences, 3); assert.equal(r.perSentence, 3);
  assert.equal(ST.gradeFromReadability(8, 4.5), 8, 'Flesch-Kincaid alone from 5 up');
  assert.equal(ST.gradeFromReadability(2, 2.5), 1.8, 'the mean of the two at 3 or less: (2 + 1.5) / 2');
  assert.equal(ST.gradeFromReadability(-2, 1.2), 0, 'never below kindergarten');
  assert.equal(ST.readability(''), null);
  const band = { k: 0, 1: 1, 2: 2, 3: 3, '4-5': 4.5 }, mean = {};
  for (const [k, g] of Object.entries(band)) {
    const gs = manifest.books.filter(b => b.grade === k).map(b => ST.readability(b.pages.map(p => p.text).join('\n\n')).grade);
    mean[k] = gs.reduce((a, v) => a + v, 0) / gs.length;
    assert.ok(Math.abs(mean[k] - g) <= 1.25, `${k}: ${mean[k].toFixed(2)}`);
  }
  assert.ok(mean.k < mean[1] && mean[1] < mean[2] && mean[2] < mean[3] && mean[3] < mean['4-5'], JSON.stringify(mean));
});
