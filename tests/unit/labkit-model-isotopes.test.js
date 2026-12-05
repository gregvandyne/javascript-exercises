// Isotope Island's model (labkit/models/isotopes.js): the isotope masses and abundances give every element's standard
// atomic weight to the precision it is published at; the stable lists agree with Atom Forge's (labkit/models/atoms.js);
// the sample maths (averages, nature's nearest sample, random scoops) give the known answers.
import test from 'node:test';
import assert from 'node:assert/strict';

const M = await import('../../labkit/models/isotopes.js');
const A = await import('../../labkit/models/atoms.js');

const decimals = x => (String(x).split('.')[1] || '').length;

test('isotopes: every element’s average from its isotopes is its standard atomic weight, to the published precision', () => {
  for (const z of M.ZS) {
    const el = M.ELEMENTS[z], avg = M.natureAverage(z), d = decimals(el.weight);
    assert.equal(avg.toFixed(d), el.weight.toFixed(d), `${el.sym}: ${avg} vs ${el.weight}`);
    const sum = M.natural(z).reduce((s, x) => s + x.pct, 0);
    assert.ok(Math.abs(sum - 100) < 0.002, `${el.sym}: abundances add to 100 (${sum})`);
  }
  // the well-known ones, written out
  assert.equal(M.natureAverage(17).toFixed(2), '35.45');
  assert.equal(M.natureAverage(5).toFixed(2), '10.81');
  assert.equal(M.natureAverage(35).toFixed(2), '79.90');
  assert.equal(M.natureAverage(29).toFixed(2), '63.55');
  assert.equal(M.isotope(6, 12).mass, 12, 'carbon-12 is 12 u exactly, by definition');
});

test('isotopes: the stable lists for elements 1-20 are Atom Forge’s', () => {
  for (let z = 1; z <= 20; z++) assert.deepEqual(M.stableList(z), A.ELEMENTS[z].stable, A.ELEMENTS[z].sym);
  for (let z = 1; z <= 20; z++) assert.equal(M.ELEMENTS[z].sym, A.ELEMENTS[z].sym);
});

test('isotopes: kinds — stable, slowly decaying, trace and made', () => {
  assert.equal(M.kindOf(6, 12), 'stable');
  assert.equal(M.kindOf(6, 14), 'trace');
  assert.equal(M.kindOf(1, 3), 'trace');
  assert.equal(M.kindOf(19, 40), 'natural');
  assert.equal(M.kindOf(92, 235), 'natural');
  assert.equal(M.kindOf(6, 15), 'made');
  assert.equal(M.isotope(6, 15).mass, null, 'no measured mass for one not found in nature');
  assert.equal(M.inNature(4, 10), true);
  assert.equal(M.inNature(8, 15), false);
  assert.deepEqual(M.stableList(79), [197], 'gold: one stable isotope');
  assert.deepEqual(M.stableList(92), [], 'uranium: none stable');
  assert.equal(M.mostCommon(3), 7);
  assert.equal(M.mostCommon(17), 35);
  assert.deepEqual(M.nRange(1), [0, 4]);
  assert.deepEqual(M.nRange(8), [6, 12]);
  for (const z of M.ZS) { const [lo, hi] = M.nRange(z); for (const x of M.ELEMENTS[z].iso) assert.ok(x.a - z >= lo && x.a - z <= hi); }
});

test('isotopes: a sample’s average and makeup', () => {
  assert.equal(M.averageMass(5, {}), null);
  assert.equal(M.averageMass(5, { 10: 1, 11: 4 }).toFixed(2), '10.81', 'one boron-10 for every four boron-11');
  assert.equal(M.averageMass(35, { 79: 51, 81: 49 }).toFixed(2), '79.90');
  assert.equal(M.averageMass(35, { 79: 50, 81: 50 }).toFixed(2), '79.92');
  const mk = M.makeup(17, { 35: 3, 37: 1 });
  assert.deepEqual(mk.map(x => [x.a, x.count, x.pct]), [[35, 3, 75], [37, 1, 25]]);
  assert.equal(M.total({ 35: 3, 37: 1 }), 4);
  assert.equal(M.averageOf([{ mass: 34.969, pct: 75.76 }, { mass: 36.966, pct: 24.24 }]).toFixed(2), '35.45');
});

test('isotopes: nature’s nearest sample in whole atoms, and when it is only close', () => {
  const ne = M.natureSample(10, 20);
  assert.deepEqual(ne.counts, { 20: 18, 21: 0, 22: 2 }, 'neon in 20 atoms');
  assert.equal(ne.exact, false);
  assert.deepEqual(ne.missing, [21]);
  const he = M.natureSample(2, 100);
  assert.deepEqual(he.counts, { 3: 0, 4: 100 }, 'helium-3 needs about a million atoms');
  const f = M.natureSample(9, 100);
  assert.deepEqual(f.counts, { 19: 100 }); assert.equal(f.exact, true);
  for (const z of M.ZS) assert.equal(M.total(M.natureSample(z, 100).counts), 100);
});

test('isotopes: a random scoop is the same for a seed, the right size, and close to nature when big', () => {
  const s1 = M.randomScoop(17, 10, M.rng(5)), s2 = M.randomScoop(17, 10, M.rng(5));
  assert.deepEqual(s1, s2);
  assert.equal(M.total(s1), 10);
  const big = M.randomScoop(17, 100000, M.rng(11));
  assert.ok(Math.abs(M.averageMass(17, big) - 35.45) < 0.02, 'a big scoop settles near 35.45 u');
  // small scoops wobble: over many seeds their averages spread far more than big ones'
  const spread = n => { const v = []; for (let s = 1; s <= 40; s++) v.push(M.averageMass(17, M.randomScoop(17, n, M.rng(s)))); return Math.max(...v) - Math.min(...v); };
  assert.ok(spread(10) > 4 * spread(1000));
});

test('isotopes: typed answers', () => {
  assert.equal(M.parseElement('cu'), 29);
  assert.equal(M.parseElement('Copper', { 29: 'Copper' }), 29);
  assert.equal(M.parseElement('Xx'), 0);
  assert.equal(M.parseNumber('35.45'), 35.45);
  assert.equal(M.parseNumber('35,45'), 35.45);
  assert.equal(M.parseNumber('35.'), null);
  assert.equal(M.parseNumber(''), null);
  assert.deepEqual(M.spectrum(29).map(p => [p.a, p.pct]), [[63, 69.15], [65, 30.85]]);
});
