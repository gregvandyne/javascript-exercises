// Reading fluency, the pure parts (public/js/reading-fluency-core.js; docs/decisions.md "Reading fluency (2 Dec 2026)"):
// the passage's words, the alignment of a transcript onto them (restarts forgiven), the app's first marks, words per
// minute, WCPM and accuracy over the words reached, the accuracy bands, the grade norms, the levels on each scale, and
// the chart.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../public/js/reading-fluency-core.js';

const PASSAGE = 'Sam and Pam went to camp. They saw a big brown bear by the lake.';
/** A transcript with a word every 0.4 s from the given start. */
const heard = (text, start = 0, step = 0.4) => text.split(/\s+/).map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + 0.3 }));

test('passage words: counted as on paper (punctuation stripped, a hyphenated word is one)', () => {
  assert.deepEqual(C.passageWords('"Hello," said the well-known fox.'), ['Hello', 'said', 'the', 'well-known', 'fox']);
  assert.equal(C.countWords(PASSAGE), 15);
  assert.equal(C.countWords('  — , . '), 0);
  assert.deepEqual(C.tokenize('Well-known'), ['well', 'known']);
});

test('alignment: a clean reading matches every word in order', () => {
  const words = heard(PASSAGE.replace(/[.,]/g, ''));
  const a = C.alignToPassage(words, PASSAGE);
  assert.equal(a.passageWordCount, 15);
  assert.deepEqual(a.pairs.map(p => p.passageWord), [...Array(15).keys()]);
  assert.deepEqual(C.assessCompletion(words, PASSAGE, a), { reachedWord: 15, ofWords: 15, probablyIncomplete: false });
  assert.deepEqual(C.draftMarks(words, PASSAGE, a), { marks: [], attempted: 15 });
});

test('alignment forgives a restart: repeated words are not errors', () => {
  const words = heard('Sam and Pam went to Sam and Pam went to camp they saw a big brown bear by the lake');
  const d = C.draftMarks(words, PASSAGE);
  assert.deepEqual(d.marks, [], JSON.stringify(d));
  assert.equal(d.attempted, 15);
});

test('marks: a skipped word is an omission, a changed word a substitution, a long stop a hesitation; stopping early is not an error', () => {
  // "went" skipped; "big" read as "small"; a 5 s stop before "bear"; stopped after "bear"
  const words = [...heard('Sam and Pam to camp they saw a small brown'), ...heard('bear', 10)];
  const d = C.draftMarks(words, PASSAGE);
  assert.equal(d.attempted, 12, 'reached "bear", word 12 of 15');
  const byWord = Object.fromEntries(d.marks.map(m => [m.w, m.t]));
  assert.equal(byWord[3], 'omission', '"went"');
  assert.equal(byWord[9], 'substitution', '"big"');
  assert.equal(byWord[11], 'hesitation', '"bear"');
  assert.ok(d.marks.every(m => m.w < 12), 'the unread end is not marked');
  // a near sound of a long word still matches ("brwn" for "brown" is one letter off)
  assert.ok(C.tokensMatch('brwn', 'brown') && !C.tokensMatch('cat', 'cot'), 'short words must match exactly');
});

test('cleanMarks: in range, one per word, known kinds and types, in order', () => {
  const m = C.cleanMarks([{ w: 5, k: 'e', t: 'omission' }, { w: 2, k: 'sc', t: 'omission' }, { w: 5, k: 'sc' }, { w: 99, k: 'e' }, { w: -1, k: 'e' }, { w: 3, k: 'x' }, { w: 4, k: 'e', t: 'bogus' }, null], 10);
  assert.deepEqual(m, [{ w: 2, k: 'sc' }, { w: 4, k: 'e' }, { w: 5, k: 'sc' }]);
});

test('numbers: WPM, WCPM and accuracy over the words reached; self-corrections count as correct', () => {
  const n = C.readingNumbers({ wordCount: 100, attempted: 80, seconds: 60, marks: [{ w: 1, k: 'e' }, { w: 2, k: 'e' }, { w: 3, k: 'sc' }, { w: 90, k: 'e' }] });
  assert.equal(n.attempted, 80);
  assert.equal(n.errors, 2, 'the mark past the last word reached does not count');
  assert.equal(n.selfCorrections, 1);
  assert.equal(n.wpm, 80);
  assert.equal(n.wcpm, 78);
  assert.equal(n.accuracy, 78 / 80);
  // a 30-second reading of 50 words with 5 errors: 90 WCPM, 90%
  const h = C.readingNumbers({ wordCount: 50, attempted: 50, seconds: 30, marks: [0, 1, 2, 3, 4].map(w => ({ w, k: 'e' })) });
  assert.equal(h.wcpm, 90); assert.equal(h.wpm, 100); assert.equal(h.accuracy, 0.9);
  assert.equal(C.readingNumbers({ wordCount: 50, attempted: 0, seconds: 30, marks: [] }), null);
  assert.equal(C.readingNumbers({ wordCount: 50, attempted: 50, seconds: 0, marks: [] }), null);
  assert.equal(C.readingNumbers({ wordCount: 10, attempted: 40, seconds: 6, marks: [] }).attempted, 10, 'never more than the passage');
});

test('accuracy bands: 95%+ independent, 90 to 94% instructional, below 90% frustration', () => {
  assert.equal(C.accuracyBand(1), 'independent');
  assert.equal(C.accuracyBand(0.95), 'independent');
  assert.equal(C.accuracyBand(0.949), 'instructional');
  assert.equal(C.accuracyBand(0.9), 'instructional');
  assert.equal(C.accuracyBand(0.899), 'frustration');
  assert.equal(C.accuracyBand(NaN), null);
});

test('norms: Hasbrouck and Tindal 50th percentile by grade and season', () => {
  assert.equal(C.seasonOf(Date.UTC(2026, 9, 1)), 'fall');
  assert.equal(C.seasonOf(Date.UTC(2026, 11, 2)), 'winter');
  assert.equal(C.seasonOf(Date.UTC(2027, 3, 1)), 'spring');
  assert.equal(C.normFor(3, 'winter'), 97);
  assert.equal(C.normFor(1, 'fall'), null, 'no grade 1 fall norm');
  assert.equal(C.normFor(9, 'spring'), 146, 'grade 6 above grade 6');
  assert.equal(C.normFor(0, 'spring'), null);
  assert.equal(C.gradeNumber('K'), 0); assert.equal(C.gradeNumber('3'), 3); assert.equal(C.gradeNumber('Grade 4-5'), 4); assert.equal(C.gradeNumber(''), null);
});

test('levels: the passage\'s level moved by accuracy band and WCPM; every scale re-expressed from the same reading', () => {
  const passage = C.cleanPassageLevels({ grade: 3.5, fp: 'O', lexile: '650L', atos: 3.5, dra: 34 });
  assert.ok(passage);
  const at = Date.UTC(2026, 11, 2);   // winter: the grade 3 norm is 97
  const num = (accuracy, wcpm) => ({ accuracy, wcpm, wpm: wcpm, errors: 0, selfCorrections: 0, attempted: 100, seconds: 60 });
  const inst = C.studentLevel({ passage, numbers: num(0.92, 90), grade: 3, at, scale: 'fp' });
  assert.equal(inst.band, 'instructional'); assert.equal(inst.relation, 'at'); assert.equal(inst.level, 'O', 'the passage\'s own level');
  assert.deepEqual(inst.norm, { grade: 3, season: 'winter', wcpm: 97 }); assert.equal(inst.fluency, 'near');
  const indep = C.studentLevel({ passage, numbers: num(0.98, 110), grade: 3, at, scale: 'lexile' });
  assert.equal(indep.relation, 'above'); assert.equal(indep.grade, 4); assert.equal(indep.fluency, 'at');
  const slowIndep = C.studentLevel({ passage, numbers: num(0.98, 50), grade: 3, at });
  assert.equal(slowIndep.relation, 'at', 'accurate but slow: not moved up');
  const frus = C.studentLevel({ passage, numbers: num(0.88, 60), grade: 3, at });
  assert.equal(frus.relation, 'below'); assert.equal(frus.grade, 3);
  assert.equal(C.studentLevel({ passage, numbers: num(0.8, 40), grade: 3, at }).grade, 2.5, 'below 85%: a whole grade down');
  // each scale gives a level for the same reading, and switching scale needs nothing but the stored grade equivalents
  for (const scale of C.SCALES) assert.ok(C.studentLevel({ passage, numbers: num(0.98, 110), grade: 3, at, scale }).level, scale);
  assert.match(C.levelFromGrade('lexile', 4), /^\d+L$/);
  assert.match(C.levelFromGrade('fp', 4), /^[A-Z]$/);
  // no passage level (AI unavailable): no level, but the band and the norm still
  const none = C.studentLevel({ passage: null, numbers: num(0.97, 100), grade: 3, at });
  assert.equal(none.level, null); assert.equal(none.band, 'independent'); assert.equal(none.fluency, 'at');
  assert.equal(C.cleanPassageLevels({ grade: 'x' }), null);
});

test('silence: speech found between quiet stretches', () => {
  const rate = 16000, s = new Float32Array(rate * 4);
  for (let i = rate; i < rate * 3; i++) s[i] = Math.sin(i / 5) * 0.3;   // 1 s of quiet, 2 s of sound, 1 s of quiet
  const r = C.trimSilence(s, rate);
  assert.ok(r.start > 0.7 && r.start < 1.2, `start ${r.start}`);
  assert.ok(r.end > 2.8 && r.end < 3.3, `end ${r.end}`);
});

test('passage match: a transcript of another text is flagged', () => {
  assert.ok(C.passageMatch('sam and pam went to camp they saw a big bear', PASSAGE) > C.SAME_PASSAGE_FLOOR);
  assert.ok(C.passageMatch('the rocket flew past the moon and the stars tonight', PASSAGE) < C.SAME_PASSAGE_FLOOR);
});

test('chart: a figure with a polyline, its caption, the ends and the same numbers as a table, escaped', () => {
  const pts = [{ label: 'Oct 1', value: 60 }, { label: 'Nov 1', value: 72 }, { label: '<b>', value: 80 }];
  const h = C.lineChart(pts, { title: 'WCPM', summary: '3 readings', aria: 'WCPM over 3', table: 'Show as a table', when: 'Date', value: 'WCPM' }, v => String(v), { min: 0 });
  assert.match(h, /<figure class="panel rf-chart">/);
  assert.match(h, /<polyline points="[^"]+" fill="none" stroke="currentColor"/);
  assert.match(h, /role="img" aria-label="WCPM over 3"/);
  assert.match(h, /<details><summary>Show as a table<\/summary>/);
  assert.ok(h.includes('<td>&lt;b&gt;</td>') && !h.includes('<td><b>'), 'labels escaped');
  assert.equal(C.lineChart([], {}), '');
});

test('heard enough: an empty transcript or a word or two is not a reading; a slow real reading is', () => {
  assert.equal(C.heardEnough([], 8), false);
  assert.equal(C.heardEnough(heard('you'), 8), false);
  assert.equal(C.heardEnough([...heard('Thank you.'), { text: '...', start: 2, end: 2.1 }], 8), false, 'punctuation is not a word');
  assert.equal(C.heardEnough(heard('Sam and Pam'), 8), true);
  assert.equal(C.heardEnough(heard('Sam and Pam went to camp they saw'), 60), false, '8 words in a minute');
  assert.equal(C.heardEnough(heard('Sam and Pam went to camp they saw a big brown bear'), 60), true, '12 words in a minute');
  assert.equal(C.heardEnough(null, 5), false);
});

test('an imported passage\'s title: its first line when that looks like a title, which then leaves the text', () => {
  const body = 'Sam and Pam went to camp. They saw a big brown bear by the lake.';
  assert.deepEqual(C.titleFromText(`The Garden Club\n\n${body}`), { title: 'The Garden Club', text: body });
  assert.deepEqual(C.titleFromText(`  \nA Day at the Lake\r\n${body}`), { title: 'A Day at the Lake', text: body });
  // a sentence, a long line, or nothing after it: not a title
  assert.equal(C.titleFromText(`Sam went to camp.\n${body}`).title, '');
  assert.equal(C.titleFromText(`One two three four five six seven eight nine ten eleven\n${body}`).title, '');
  assert.equal(C.titleFromText('The Garden Club\nThe end').title, '');
  assert.equal(C.titleFromText(body).title, '');
  assert.equal(C.titleFromText(body).text, body);
  assert.deepEqual(C.titleFromText(''), { title: '', text: '' });
});

test('chart dates: every point up to five, else five spread evenly with the first and last; their values at the ends', () => {
  assert.deepEqual(C.axisPoints(0), []); assert.deepEqual(C.axisPoints(1), [0]); assert.deepEqual(C.axisPoints(4), [0, 1, 2, 3]);
  assert.deepEqual(C.axisPoints(9), [0, 2, 4, 6, 8]); assert.deepEqual(C.axisPoints(12), [0, 3, 6, 8, 11]);
  const pts = Array.from({ length: 7 }, (_, i) => ({ label: `D${i}`, value: 50 + i }));
  const h = C.lineChart(pts, { title: 'WCPM', summary: '', aria: '', table: 'T', when: 'W', value: 'V' }, v => String(v));
  const axis = h.match(/<div class="xaxis"[^>]*>(.*?)<\/div>/)[1];
  assert.deepEqual([...axis.matchAll(/<span>(.*?)<\/span>/g)].map(m => m[1]), ['D0: 50', 'D2', 'D3', 'D5', 'D6: 56']);
});

test('chart axis: starts at a round number a little under the lowest value, never below 0', () => {
  assert.equal(C.axisFloor([64, 71, 79, 88, 95, 104]), 50);
  assert.equal(C.axisFloor([80]), 75);
  assert.equal(C.axisFloor([12, 30]), 5);
  assert.equal(C.axisFloor([3, 5]), 2.5);
  assert.equal(C.axisFloor([0, 40]), 0);
  assert.equal(C.axisFloor([]), 0);
  // drawn from there: the first point near the bottom, the last near the top (a climb that shows)
  const pts = [64, 71, 79, 88, 95, 104].map((value, i) => ({ label: `D${i}`, value }));
  const h = C.lineChart(pts, { title: '', summary: '', aria: '', table: '', when: '', value: '' }, String, { min: C.axisFloor(pts.map(p => p.value)) });
  const ys = h.match(/points="([^"]+)"/)[1].split(' ').map(p => +p.split(',')[1]);
  assert.ok(ys[0] - ys.at(-1) > 30, `the line climbs (${ys[0]} to ${ys.at(-1)} of 64)`);
});

// ---------------------------------------------------------------- passages by level, Try next (docs/decisions.md
// "Reading fluency: starter passages, Try next, passages by level (2 Dec 2026)")
const P = (id, grade, extra = {}) => ({ id, title: id, levels: C.cleanPassageLevels({ grade }), ...extra });
const numbersAt = (accuracy, wcpm) => ({ accuracy, wcpm, wpm: wcpm, attempted: 100, seconds: 60, errors: Math.round((1 - accuracy) * 100), selfCorrections: 0 });
const FALL = Date.UTC(2026, 9, 1);

test('level groups: Guided Reading and DRA by level, ATOS by whole grade, Lexile by hundreds (BR alone)', () => {
  assert.deepEqual(C.levelGroup('fp', 'm'), { key: 'M', from: 'M', grade: 2.6 });
  assert.equal(C.levelGroup('dra', '28').key, '28');
  assert.deepEqual(C.levelGroup('atos', '3.6'), { key: '3', from: '3.0', to: '3.9', grade: 3 });
  assert.deepEqual((({ key, from, to }) => ({ key, from, to }))(C.levelGroup('lexile', '650L')), { key: '600', from: '600L', to: '699L' });
  assert.equal(C.levelGroup('lexile', 'BR').key, 'BR');
  assert.equal(C.levelGroup('fp', '?'), null);
});

test('grouping: easiest first on the scale, own passages before starters, not levelled last, the suggested level marked', () => {
  const ps = [P('star-n', 3, { starter: true }), P('own-o', 3.3), P('own-n', 3), P('star-m', 2.6, { starter: true }), { id: 'loose', title: 'loose', levels: null }];
  const g = C.groupPassages(ps, 'fp', { suggest: 'N' });
  assert.deepEqual(g.map(x => [x.key, x.suggested, x.passages.map(p => p.id)]), [['M', false, ['star-m']], ['N', true, ['own-n', 'star-n']], ['O', false, ['own-o']], ['', false, ['loose']]]);
  // the same passages on Lexile: by hundreds
  assert.deepEqual(C.groupPassages(ps, 'lexile').map(x => x.from), ['500L', '600L', '']);
  // nothing suggested without a level; an empty list is fine
  assert.ok(C.groupPassages(ps, 'atos').every(x => !x.suggested));
  assert.deepEqual(C.groupPassages([], 'fp'), []);
});

test('starting point: the class grade moved on through the year; the nearest unread passages to a level', () => {
  assert.equal(C.startingGrade('3', FALL), 3);
  assert.equal(C.startingGrade('K', Date.UTC(2027, 0, 10)), 0.3);
  assert.equal(C.startingGrade('2', Date.UTC(2027, 3, 1)), 2.6);
  assert.equal(C.startingGrade('', FALL), null);
  const ps = [P('a', 2.6), P('b', 3), P('c', 3.3)];
  assert.deepEqual(C.passagesNear(ps, 'fp', 'N', []), { exact: true, passages: [ps[1]] });
  // read already: the nearest level's instead, said not exact
  const near = C.passagesNear(ps, 'fp', 'N', ['b']);
  assert.equal(near.exact, false); assert.deepEqual(near.passages.map(p => p.id), ['c'], 'O (3.3) is nearer N (3.0) than M (2.6)');
});

test('Try next: harder at 95%+ with WCPM at the norm, easier below 90%, the instructional level at 90 to 94%', () => {
  const ps = [P('m', 2.6, { starter: true }), P('n', 3), P('o-star', 3.3, { starter: true }), P('o-own', 3.3), P('p', 3.6)];
  const here = ps[1].levels, base = { passage: here, grade: 3, at: FALL, scale: 'fp', passages: ps, current: 'n' };
  // grade 3 in the fall: the norm is 83 WCPM
  const up = C.tryNext({ ...base, numbers: numbersAt(0.97, 90) });
  assert.equal(up.kind, 'harder'); assert.equal(up.level, 'O', 'the next level up, not two');
  assert.equal(up.passage.id, 'o-own', 'the teacher\'s own passage before a starter');
  assert.equal(C.tryNext({ ...base, numbers: numbersAt(0.97, 90), read: ['o-own'] }).passage.id, 'o-star', 'one the student has not read');
  assert.equal(C.tryNext({ ...base, numbers: numbersAt(0.97, 90), read: ['o-own', 'o-star'] }).passage, null, 'none: the page says so');
  const down = C.tryNext({ ...base, numbers: numbersAt(0.86, 60) });
  assert.equal(down.kind, 'easier'); assert.equal(down.level, 'M'); assert.equal(down.passage.id, 'm');
  assert.equal(C.tryNext({ ...base, numbers: numbersAt(0.8, 40) }).level, 'M', 'below 85% too: the next level down');
  for (const acc of [0.9, 0.92, 0.94]) assert.deepEqual(C.tryNext({ ...base, numbers: numbersAt(acc, 90) }), { kind: 'instructional', level: 'N', passage: null, edge: false });
  // accurate but slow: stay and build speed (no step)
  assert.equal(C.tryNext({ ...base, numbers: numbersAt(0.98, 40) }).kind, 'practice');
  // no norm for the grade (kindergarten): accuracy alone, as studentLevel moves
  assert.equal(C.tryNext({ ...base, grade: 0, passage: C.cleanPassageLevels({ grade: 0.5 }), numbers: numbersAt(1, 20) }).kind, 'harder');
  // the next level on every scale, named by its group
  const on = scale => C.tryNext({ ...base, scale, numbers: numbersAt(0.97, 90) }).group;
  assert.equal(on('dra').from, '34'); assert.deepEqual([on('atos').from, on('atos').to], ['4.0', '4.9']); assert.equal(on('lexile').from, '700L');
  // the ends of a scale; nothing without numbers or a passage level
  assert.equal(C.tryNext({ ...base, passage: C.cleanPassageLevels({ grade: 8 }), grade: 8, numbers: numbersAt(1, 200) }).edge, true);
  assert.equal(C.tryNext({ ...base, passage: C.cleanPassageLevels({ grade: 0 }), grade: 0, numbers: numbersAt(0.5, 10) }).edge, true);
  assert.equal(C.tryNext({ ...base, passage: null, numbers: numbersAt(0.97, 90) }).kind, null);
  assert.equal(C.tryNext({ ...base, numbers: null }).kind, null);
});

test("the AI's note: stray JSON at its end goes, a quoted word stays", () => {
  assert.equal(C.cleanNote('Names like Rohan were misread or garbled.}'), 'Names like Rohan were misread or garbled.');
  assert.equal(C.cleanNote('Skipped small words."}'), 'Skipped small words.');
  assert.equal(C.cleanNote('Read fluently. ] } '), 'Read fluently.');
  assert.equal(C.cleanNote('Said "cat" for "cot".'), 'Said "cat" for "cot".');
  assert.equal(C.cleanNote('Often swapped in "the"'), 'Often swapped in "the"');
  assert.equal(C.cleanNote('Smooth \u2014 steady'), 'Smooth , steady');
  assert.equal(C.cleanNote(null), '');
  assert.equal(C.cleanNote('x'.repeat(500), 400).length, 400);
});

test("a starter the teacher copied: the copy stands in for it, and reading one counts as reading the other", () => {
  const starters = [{ id: 'st-a', title: 'A' }, { id: 'st-b', title: 'B' }];
  const own = [{ id: 'p1', title: 'A', credits: { book: 'A', starter: 'st-a' } }, { id: 'p2', title: 'Mine' }];
  assert.deepEqual(C.withoutCopiedStarters(own, starters).map(p => p.id), ['p1', 'p2', 'st-b']);
  assert.deepEqual(C.withoutCopiedStarters([], starters).map(p => p.id), ['st-a', 'st-b']);
  assert.deepEqual(C.readWithCopies(['st-a', null], own).sort(), ['p1', 'st-a']);
  assert.deepEqual(C.readWithCopies(['p1'], own).sort(), ['p1', 'st-a']);
  assert.deepEqual(C.readWithCopies(['st-b', 'p2'], own).sort(), ['p2', 'st-b']);
});
