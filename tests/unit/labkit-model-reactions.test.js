// Reaction Kitchen's model (labkit/models/reactions.js), shared with Leftover Lab: formulas read with groups and
// hydrates, equations typed in, atoms counted, balanced and simplest told apart, solve() on known equations and on every
// recipe (so no hand-typed answer can be wrong), masses equal on both sides, the Watch it script keeping every atom, the
// strategy coach, the kinds of reaction, and the limiting-reactant amounts Leftover Lab will use. Known cases from
// docs/plans/lab-parity/reaction-kitchen.md section 6 and leftover-lab.md section 6.
import test from 'node:test';
import assert from 'node:assert/strict';

const R = await import('../../labkit/models/reactions.js');
const eq = (l, r) => ({ reactants: l, products: r });

test('reactions: formulas with groups, nested groups and a hydrate; unknown or broken ones are null', () => {
  assert.deepEqual(R.parseFormula('H2O'), { H: 2, O: 1 });
  assert.deepEqual(R.parseFormula('Ca(OH)2'), { Ca: 1, O: 2, H: 2 });
  assert.deepEqual(R.parseFormula('Pb(NO3)2'), { Pb: 1, N: 2, O: 6 });
  assert.deepEqual(R.parseFormula('K4[Fe(CN)6]'), { K: 4, Fe: 1, C: 6, N: 6 });
  assert.deepEqual(R.parseFormula('CuSO4·5H2O'), { Cu: 1, S: 1, O: 9, H: 10 });
  assert.deepEqual(R.parseFormula('C₂H₅OH'), { C: 2, H: 6, O: 1 }, 'unicode subscripts');
  assert.deepEqual(R.parseFormula('CH3COOH'), { C: 2, H: 4, O: 2 });
  for (const bad of ['', 'h2o', 'Co', 'H2O)', '(H2O', '2H2O', 'Xy', '()', 'H0']) assert.equal(R.parseFormula(bad), null, bad);
  assert.deepEqual(R.formulaGroups('Ca(OH)2'), [{ text: 'Ca', n: 1 }, { text: '(OH)', n: 2, group: true }]);
  assert.equal(R.pretty('C6H12O6'), 'C₆H₁₂O₆');
  assert.equal(R.pretty('Cu(NO3)2'), 'Cu(NO₃)₂');
});

test('reactions: an equation typed in, with arrows, coefficients, subscripts and states', () => {
  assert.deepEqual(R.parseEquation('2 H2 + O2 -> 2 H2O'), { reactants: ['H2', 'O2'], products: ['H2O'], coeffs: [2, 1, 2], states: ['', '', ''] });
  assert.deepEqual(R.parseEquation('CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)').coeffs, [1, 2, 1, 2]);
  assert.deepEqual(R.parseEquation('CH4(g) + 2O2(g) = CO2(g) + 2H2O(l)').states, ['g', 'g', 'g', 'l']);
  assert.equal(R.parseEquation('').error, 'empty');
  assert.equal(R.parseEquation('H2 + O2').error, 'arrow');
  assert.equal(R.parseEquation('H2 + -> H2O').error, 'side');
  assert.deepEqual(R.parseEquation('H2 + Oo -> H2O'), { error: 'formula', bad: 'Oo' });
});

test('reactions: counting atoms, balanced, simplest, simplify', () => {
  const m = eq(['CH4', 'O2'], ['CO2', 'H2O']);
  assert.deepEqual(R.count(m, [1, 1, 1, 1]), [{ el: 'C', left: 1, right: 1, diff: 0 }, { el: 'H', left: 4, right: 2, diff: -2 }, { el: 'O', left: 2, right: 3, diff: 1 }]);
  // coefficient times subscript: 3 CO2 + 4 H2O has 3 C, 8 H and 10 O
  const p = R.count(eq(['C3H8', 'O2'], ['CO2', 'H2O']), [1, 5, 3, 4]);
  assert.deepEqual(p.map(r => [r.el, r.right]), [['C', 3], ['H', 8], ['O', 10]]);
  assert.equal(R.isBalanced(m, [1, 2, 1, 2]), true);
  assert.equal(R.isBalanced(m, [2, 4, 2, 4]), true);
  assert.equal(R.isBalanced(m, [0, 0, 0, 0]), false, 'all zero is not balanced');
  assert.equal(R.isBalanced(m, [1, 2, 1]), false);
  assert.equal(R.isSimplest([2, 4, 2, 4]), false);
  assert.equal(R.isSimplest([1, 2, 1, 2]), true);
  assert.deepEqual(R.simplify([4, 2, 4]), [2, 1, 2]);
  assert.equal(R.gcd([12, 18, 6]), 6);
});

test('reactions: solve gives the known smallest coefficients, and null with no single answer', () => {
  assert.deepEqual(R.solve(eq(['CH4', 'O2'], ['CO2', 'H2O'])), [1, 2, 1, 2]);
  assert.deepEqual(R.solve(eq(['C4H10', 'O2'], ['CO2', 'H2O'])), [2, 13, 8, 10]);
  assert.deepEqual(R.solve(eq(['KClO3'], ['KCl', 'O2'])), [2, 2, 3]);
  assert.deepEqual(R.solve(eq(['Pb(NO3)2', 'KI'], ['PbI2', 'KNO3'])), [1, 2, 1, 2]);
  assert.deepEqual(R.solve(eq(['Fe', 'O2'], ['Fe2O3'])), [4, 3, 2]);
  assert.deepEqual(R.solve(eq(['C6H12O6', 'O2'], ['CO2', 'H2O'])), [1, 6, 6, 6]);
  assert.equal(R.solve(eq(['H2', 'O2'], ['H2O', 'H2O2'])), null, 'two reactions at once: no single answer');
  assert.equal(R.solve(eq(['H2'], ['O2'])), null, 'impossible');
  assert.equal(R.solve(eq(['H2O'], ['H2O'])) && true, true, 'the same thing both sides is 1 -> 1');
});

test('reactions: every recipe\'s answer is solve()\'s, its kind its shape, its states one per substance, and its mass the same on both sides', () => {
  const ids = new Set();
  for (const r of R.RECIPES) {
    assert.ok(!ids.has(r.id), `${r.id} once`); ids.add(r.id);
    assert.deepEqual(R.solve(r), r.answer, `${r.id}: the answer`);
    assert.equal(R.isBalanced(r, r.answer) && R.isSimplest(r.answer), true, r.id);
    if (r.kind !== 'other') assert.equal(R.classify(r), r.kind, `${r.id}: kind`);
    assert.equal(r.states.length, R.terms(r).length, `${r.id}: states`);
    for (const s of r.states) assert.ok(['s', 'l', 'g', 'aq'].includes(s), `${r.id}: ${s}`);
    assert.ok(Math.abs(R.sideMass(r, r.answer, 'left') - R.sideMass(r, r.answer, 'right')) < 1e-9, `${r.id}: mass kept`);
    assert.ok(Math.max(...r.answer) <= 12, `${r.id}: fits the dials (0-12)`);
  }
  // the K-8 screens have more than ten of each of their three kinds
  for (const k of ['combine', 'split', 'burn']) assert.ok(R.RECIPES.filter(r => r.kind === k).length > 10, k);
  for (const e of ['rust', 'grill', 'breathing', 'photosynthesis', 'bubbles']) assert.ok(R.RECIPES.some(r => r.everyday === e), e);
});

test('reactions: molar masses from the standard atomic weights', () => {
  assert.ok(Math.abs(R.massOf('H2O') - 18.015) < 1e-9);
  assert.ok(Math.abs(R.massOf('CO2') - 44.009) < 1e-9);
  assert.ok(Math.abs(R.massOf('C6H12O6') - 180.156) < 1e-9);
  assert.ok(Number.isNaN(R.massOf('Xx')));
  const m = R.recipe('methane');
  assert.ok(Math.abs(R.sideMass(m, [1, 2, 1, 2], 'left') - 80.039) < 1e-9);
});

test('reactions: the Watch it script breaks and makes every molecule once, and never needs an atom that is not loose', () => {
  for (const r of R.RECIPES) {
    const s = R.steps(r, r.answer);
    const nL = r.reactants.length;
    const want = r.answer.reduce((n, k) => n + k, 0);
    assert.equal(s.steps.length, want, `${r.id}: one step per molecule`);
    const loose = new Set();
    for (const st of s.steps) {
      const k = st.term + ':' + st.copy;
      if (st.kind === 'break') { assert.ok(st.term < nL); loose.add(k); }
      else for (const a of s.atoms.filter(a => a.to.term === st.term && a.to.copy === st.copy)) assert.ok(loose.has(a.from.term + ':' + a.from.copy), `${r.id}: atoms loose first`);
    }
    // every atom goes to a place for its own element, each place once
    const places = new Set(s.atoms.map(a => `${a.to.term}:${a.to.copy}:${a.to.at}`));
    assert.equal(places.size, s.atoms.length, r.id);
    for (const a of s.atoms) assert.equal(R.atomsOf(R.terms(r)[a.to.term])[a.to.at], a.el, `${r.id}: same element`);
  }
  assert.equal(R.steps(R.recipe('water'), [1, 1, 1]), null, 'not balanced: no script');
});

test('reactions: the strategy coach: a missing number first, then an element in one substance each side, free elements last', () => {
  const m = R.recipe('methane');
  assert.deepEqual(R.strategyHint(m, [1, 0, 1, 1]), { why: 'zero', term: 1 });
  assert.equal(R.strategyHint(m, [1, 1, 1, 1]).el, 'H');
  assert.equal(R.strategyHint(m, [1, 1, 1, 1]).why, 'one');
  assert.deepEqual(R.strategyHint(m, [1, 1, 1, 2]), { why: 'free', el: 'O', left: 2, right: 4 });
  assert.equal(R.strategyHint(m, [1, 2, 1, 2]), null);
});

test('reactions: kinds by shape, rows for the algebra method, the subscript trap', () => {
  assert.equal(R.classify(eq(['Mg', 'O2'], ['MgO'])), 'combine');
  assert.equal(R.classify(eq(['H2O2'], ['H2O', 'O2'])), 'split');
  assert.equal(R.classify(eq(['C3H8', 'O2'], ['CO2', 'H2O'])), 'burn');
  assert.equal(R.classify(eq(['Zn', 'HCl'], ['ZnCl2', 'H2'])), 'swap1');
  assert.equal(R.classify(eq(['AgNO3', 'NaCl'], ['AgCl', 'NaNO3'])), 'swap2');
  assert.deepEqual(R.algebraRows(eq(['H2', 'O2'], ['H2O'])), [
    { el: 'H', left: [{ letter: 'a', n: 2 }], right: [{ letter: 'c', n: 2 }] },
    { el: 'O', left: [{ letter: 'b', n: 2 }], right: [{ letter: 'c', n: 1 }] },
  ]);
  assert.deepEqual(R.changeSubscript('H2O'), { formula: 'H2O2', real: true });
  assert.deepEqual(R.changeSubscript('H2'), { formula: 'H3', real: false });
  assert.deepEqual(R.changeSubscript('C'), { formula: 'C2', real: false });
});

test('reactions: generated recipes fit what is asked and are the same for a seed', () => {
  for (let seed = 1; seed < 60; seed++) {
    const a = R.generate({ terms: 3, maxCoeff: 4, seed });
    assert.equal(R.terms(a).length, 3); assert.ok(Math.max(...a.answer) <= 4); assert.ok(a.grade <= 8);
    const b = R.generate({ terms: 4, maxCoeff: 7, minCoeff: 3, seed });
    assert.equal(R.terms(b).length, 4); assert.ok(Math.max(...b.answer) <= 7 && Math.max(...b.answer) >= 3);
    assert.deepEqual(R.generate({ terms: 3, maxCoeff: 4, seed }), a);
  }
  assert.equal(R.generate({ terms: 9 }), null);
});

test('reactions: every molecule has a shape, with each atom of its formula once', () => {
  for (const r of R.RECIPES) for (const f of R.terms(r)) {
    const s = R.shapeOf(f);
    assert.deepEqual(s.map(p => p.el), R.atomsOf(f), f);
    for (const p of s) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), f);
    const z = R.sizeOf(f); assert.ok(z.w > 0 && z.h > 0 && z.w < 12, f);
  }
});

// Leftover Lab (docs/plans/lab-parity/leftover-lab.md section 6): molecules come whole, so a leftover can be the reactant
// that ran out first; in moles the extent is not rounded.
test('reactions: limiting reactants and leftovers, in molecules and in moles', () => {
  const w = R.recipe('water'), m = R.recipe('methane');
  assert.deepEqual(R.react(w, w.answer, [5, 3]), { extent: 2, products: [4], leftovers: [1, 1], limiting: [0] });
  assert.deepEqual(R.react(m, m.answer, [2, 3]), { extent: 1, products: [1, 2], leftovers: [1, 1], limiting: [1] });
  assert.deepEqual(R.react(w, w.answer, [4, 2]).limiting, [0, 1], 'a tie: both limiting, nothing left');
  assert.deepEqual(R.react(w, w.answer, [1, 5]).products, [0], 'no product');
  assert.deepEqual(R.ratios(w, w.answer, [5, 3]), [2.5, 3]);
  // 10.0 g H2 and 64.0 g O2: O2 limiting, about 72.1 g water and 1.9 g hydrogen left (from the weights, not typed)
  const mol = [10 / R.massOf('H2'), 64 / R.massOf('O2')];
  const r = R.reactMoles(w, w.answer, mol);
  assert.deepEqual(r.limiting, [1]);
  assert.ok(Math.abs(r.products[0] * R.massOf('H2O') - 72.06) < 0.05);
  assert.ok(Math.abs(r.leftovers[0] * R.massOf('H2') - 1.94) < 0.05);
});
