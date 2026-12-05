// Leftover Lab's chemistry (labkit/models/reactions.js, the part added for labkit/activities/leftover-lab;
// docs/plans/lab-parity/leftover-lab.md section 6): the bike shop's builds, the bench's reactions (each balanced by
// solve(), so none is mistyped), the atom audit, the run-out graph, working backward, grams and percent yield, and seeded
// starting amounts. Known cases from the plan.
import test from 'node:test';
import assert from 'node:assert/strict';

const R = await import('../../labkit/models/reactions.js');

test('bike shop: ready builds, the part that runs out first, and no build from fewer than two kinds of part', () => {
  assert.deepEqual(R.BUILDS, { bike: [1, 2, 1, 1], trike: [1, 3, 1, 1], wagon: [1, 4, 0, 1] });
  // 3 frames, 7 wheels, 4 seats, 3 handlebars: 3 bikes, a wheel and a seat left; frames and handlebars run out together
  assert.deepEqual(R.buildFrom(R.BUILDS.bike, [3, 7, 4, 3]), { extent: 3, made: 3, leftovers: [0, 1, 1, 0], limiting: [0, 3] });
  // a trike: the wheels run out first though there are more of them than anything else
  assert.deepEqual(R.buildFrom(R.BUILDS.trike, [4, 7, 4, 4]).limiting, [1]);
  // a wagon uses no seat: every seat is left over and never limiting
  const w = R.buildFrom(R.BUILDS.wagon, [2, 8, 3, 2]);
  assert.deepEqual([w.made, w.leftovers, w.limiting], [2, [0, 0, 3, 0], [0, 1, 3]]);
  assert.equal(R.buildFrom([0, 0, 0, 0], [5, 5, 5, 5]), null, 'no recipe yet');
  assert.equal(R.buildFrom([0, 3, 0, 0], [5, 5, 5, 5]), null, 'one kind of part is not a build');
  assert.equal(R.buildFrom([1, 2, 0, 0], [4, 8, 0, 0]).leftovers.every(x => x === 0), true, '8 wheels and 4 frames, nothing over');
});

test('the bench: every reaction exists, is balanced in its simplest numbers, and sits in the right group', () => {
  for (const r of R.MORE) assert.deepEqual(R.solve(r), r.answer, r.id);
  for (const [group, ids] of Object.entries(R.BENCH)) for (const id of ids) {
    const r = R.benchRecipe(id);
    assert.ok(r, id);
    assert.ok(R.isBalanced(r, r.answer) && R.isSimplest(r.answer), id);
    if (group === 'one') assert.deepEqual([r.reactants.length, r.products.length], [2, 1], id);
    if (group === 'two') assert.deepEqual([r.reactants.length, r.products.length], [2, 2], id);
    if (group === 'three') assert.equal(r.reactants.length, 3, id);
    if (group === 'everyday') assert.ok(r.everyday, id);
    for (const f of R.terms(r)) assert.ok(R.shapeOf(f).length === R.atomsOf(f).length, f);
  }
  assert.ok(R.BENCH.one.length >= 12 && R.BENCH.two.length >= 12 && R.BENCH.three.length >= 3 && R.BENCH.everyday.length >= 4);
});

test('known cases: 5 H2 + 3 O2 and 2 CH4 + 3 O2 (a limiting reactant with a molecule left), atoms always equal', () => {
  const w = R.recipe('water'), m = R.recipe('methane');
  assert.deepEqual(R.react(w, w.answer, [5, 3]), { extent: 2, products: [4], leftovers: [1, 1], limiting: [0] });
  assert.deepEqual(R.react(m, m.answer, [2, 3]), { extent: 1, products: [1, 2], leftovers: [1, 1], limiting: [1] });
  assert.deepEqual(R.audit(w, w.answer, [5, 3]), [{ el: 'H', before: 10, after: 10 }, { el: 'O', before: 6, after: 6 }]);
  for (const ids of Object.values(R.BENCH)) for (const id of ids) {
    const r = R.benchRecipe(id);
    for (let s = 1; s < 8; s++) {
      const have = r.reactants.map((_, i) => (s * (i + 3)) % 9);
      for (const row of R.audit(r, r.answer, have)) assert.equal(row.before, row.after, `${id} ${have} ${row.el}`);
    }
  }
});

test('the run-out graph: products rise, then go flat where the held reactant runs out', () => {
  const w = R.recipe('water');
  const g = R.runOut(w, w.answer, 1, 5, 16);   // hold 5 O2, change H2 from 0 to 16
  assert.equal(g.vary, 0);
  assert.equal(g.turn, 10, '10 H2 uses up 5 O2 exactly');
  assert.deepEqual(g.points.map(p => p.products[0]), [0, 0, 2, 2, 4, 4, 6, 6, 8, 8, 10, 10, 10, 10, 10, 10, 10]);
  assert.deepEqual(g.points[10].leftovers, [0, 0]);
  assert.deepEqual(g.points[13].leftovers, [3, 0]);
  assert.deepEqual(g.points[7].leftovers, [1, 2]);
  const a = R.recipe('ammonia');
  assert.equal(R.runOut(a, a.answer, 0, 2, 12).turn, 6, '2 N2 needs 6 H2');
});

test('work backward: 3 CO2, 6 H2O and 2 O2 left came from 3 CH4 and 8 O2; an impossible After is null', () => {
  const m = R.recipe('methane');
  assert.deepEqual(R.startsFrom(m, m.answer, [3, 6], [0, 2]), [3, 8]);
  assert.equal(R.startsFrom(m, m.answer, [3, 5], [0, 2]), null, 'products that disagree');
  assert.equal(R.startsFrom(m, m.answer, [3, 6], [1, 2]), null, 'both left over: the reaction would have run again');
  assert.deepEqual(R.startsFrom(m, m.answer, [0, 0], [1, 1]), [1, 1], 'nothing made');
});

test('grams: 10.0 g H2 + 64.0 g O2 makes about 72.1 g water and leaves about 1.9 g H2; 16 g CH4 + 48 g O2; percent yield', () => {
  const w = R.recipe('water'), m = R.recipe('methane');
  const r = R.reactGrams(w, w.answer, [10, 64]);
  assert.deepEqual(r.limiting, [1]);
  const molH2 = 10 / (2 * 1.008), molO2 = 64 / (2 * 15.999);
  assert.ok(Math.abs(r.moles[0] - molH2) < 1e-9 && Math.abs(r.moles[1] - molO2) < 1e-9);
  assert.ok(Math.abs(r.productGrams[0] - 2 * molO2 * (2 * 1.008 + 15.999)) < 1e-9);
  assert.ok(Math.abs(r.productGrams[0] - 72.06) < 0.05);
  assert.ok(Math.abs(r.leftoverGrams[0] - (molH2 - 2 * molO2) * 2.016) < 1e-9 && Math.abs(r.leftoverGrams[0] - 1.94) < 0.05);
  const c = R.reactGrams(m, m.answer, [16, 48]);
  assert.deepEqual(c.limiting, [1], 'oxygen runs out first');
  assert.ok(Math.abs(c.productGrams[1] - 27.02) < 0.05, 'about 27.0 g of water');
  assert.equal(R.percentYield(54, 72), 75);
  assert.equal(R.percentYield(5, 0), 0);
});

test('seeded starting amounts: the same for a seed, inside the range, made or not as asked', () => {
  const w = R.recipe('water');
  for (let seed = 1; seed < 80; seed++) {
    const a = R.amounts({ eq: w, coeffs: w.answer, max: 8, seed, made: true });
    assert.deepEqual(R.amounts({ eq: w, coeffs: w.answer, max: 8, seed, made: true }), a);
    assert.ok(a.every(x => x >= 1 && x <= 8) && R.react(w, w.answer, a).extent >= 1);
    const n = R.amounts({ eq: w, coeffs: w.answer, max: 8, seed, made: false });
    assert.equal(R.react(w, w.answer, n).extent, 0);
  }
});
