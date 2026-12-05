// The Lab kit's models (labkit/models; docs/plans/science-and-math-lab.md section 2a): the chemistry behind Molecule
// Workshop, the physics behind Spring Street and the math behind Slope Slide, checked against the textbook numbers
// without a page.
import test from 'node:test';
import assert from 'node:assert/strict';

const M = await import('../../labkit/models/molecules.js');
const S = await import('../../labkit/models/spring.js');
const L = await import('../../labkit/models/line.js');
const A = await import('../../labkit/models/atoms.js');
const PH = await import('../../labkit/models/phases.js');

// ------------------------------------------------------------------------------------------------ molecules
test('molecules: every molecule in the list is told apart from every other, isomers included', () => {
  const seen = new Map();
  for (const m of M.LIBRARY) {
    const k = `${m.formula}|${m.sig}`;
    assert.ok(!seen.has(k), `${m.key} and ${seen.get(k)} look the same`);
    seen.set(k, m.key);
    const b = M.buildOf(m.key);
    const all = b.atoms.map(a => a.id);
    assert.ok(M.complete(b, all), `${m.key}: every atom uses all its bonds`);
    assert.equal(M.identify(b, all).key, m.key);
    assert.equal(M.pieces(b).length, 1, `${m.key} is one piece`);
  }
  const isomers = M.LIBRARY.filter(m => m.formula === 'C2H6O').map(m => m.key).sort();
  assert.deepEqual(isomers, ['ethanol', 'ether']);
  assert.ok(M.LIBRARY.length >= 300, `${M.LIBRARY.length} molecules`);
  const hexanes = M.LIBRARY.filter(m => m.formula === 'C6H14');
  assert.equal(hexanes.length, 5, 'all five hexanes');
  assert.equal(new Set(hexanes.map(m => m.sig)).size, 5, 'each hexane its own');
});

test('molecules: a build matches whatever order its atoms were added in', () => {
  // 3-methylpentane put together by hand, the branch first
  const b = M.newBuild();
  const c = ['C', 'C', 'C', 'C', 'C', 'C'].map(e => M.addAtom(b, e).id);
  for (const [i, j] of [[0, 1], [1, 2], [1, 3], [3, 4], [2, 5]]) M.bond(b, c[i], c[j]);
  for (const id of c) while (M.freeBonds(b, id) > 0) M.bond(b, id, M.addAtom(b, 'H').id);
  assert.equal(M.identify(b, b.atoms.map(a => a.id)).key, 'methylpentane3');
  const ring = M.buildOf('cyclohexane');
  assert.equal(M.finished(ring)[0].mol.key, 'cyclohexane');
});

test('molecules: the line notation reads rings, branches and double bonds, and refuses slips', () => {
  assert.equal(M.formulaOf(M.parseLine('C1=CC=CC=C1')), 'C6H6');
  assert.equal(M.formulaOf(M.parseLine('CC(=O)O')), 'C2H4O2');
  assert.equal(M.formulaOf(M.parseLine('[H][H]')), 'H2');
  assert.throws(() => M.parseLine('C(=O)=O=C'), /too many bonds/);
  assert.throws(() => M.parseLine('C1CC'), /ring left open/);
  assert.throws(() => M.parseLine('Xe'), /what is/);
  assert.deepEqual(M.formulaParts('CO(NH2)2'), [['C', 1], ['O', 1], ['N', 2], ['H', 4]]);
});

test('molecules: formulas in Hill order, and the shown formula has the same atoms', () => {
  assert.equal(M.formulaOf(M.buildOf('ethanol')), 'C2H6O');
  assert.equal(M.formulaOf(M.buildOf('ammonia')), 'H3N');
  assert.equal(M.formulaOf(M.buildOf('hcl')), 'ClH');
  assert.equal(M.formulaOf(M.buildOf('co2')), 'CO2');
  const count = f => { const c = {}; for (const [e, n] of M.formulaParts(f)) c[e] = (c[e] || 0) + n; return c; };
  for (const m of M.LIBRARY) assert.deepEqual(count(m.shown), count(m.formula), m.key);
  assert.deepEqual(M.formulaParts('C2H5OH'), [['C', 2], ['H', 5], ['O', 1], ['H', 1]]);
});

test('molecules: bonds follow each atom’s valence; a tap on a bond makes it double, then triple, then single', () => {
  const b = M.newBuild();
  const o = M.addAtom(b, 'O'), h1 = M.addAtom(b, 'H'), h2 = M.addAtom(b, 'H'), h3 = M.addAtom(b, 'H');
  assert.ok(M.bond(b, o.id, h1.id));
  assert.ok(M.bond(b, o.id, h2.id));
  assert.equal(M.bond(b, o.id, h3.id), null, 'oxygen makes two bonds');
  assert.equal(M.bond(b, h1.id, h2.id), null, 'hydrogen makes one');
  assert.equal(M.bond(b, o.id, h1.id), null, 'not twice');
  assert.deepEqual(M.finished(b).map(f => f.mol.key), ['water']);
  M.removeAtom(b, h2.id);
  assert.equal(M.finished(b).length, 0, 'OH is not finished');

  const c = M.newBuild();
  const n1 = M.addAtom(c, 'N'), n2 = M.addAtom(c, 'N');
  M.bond(c, n1.id, n2.id);
  assert.equal(M.cycleBond(c, n1.id, n2.id), 2);
  assert.equal(M.cycleBond(c, n1.id, n2.id), 3);
  assert.equal(M.identify(c, [n1.id, n2.id]).key, 'nitrogen');
  assert.equal(M.cycleBond(c, n1.id, n2.id), 1, 'back to single');
  const h = M.addAtom(c, 'H'); M.bond(c, n1.id, h.id); M.bond(c, n1.id, M.addAtom(c, 'H').id);
  assert.equal(M.cycleBond(c, n1.id, n2.id), 1, 'no room for a double: stays single');
});

test('molecules: 3D shapes have the measured bond angles', () => {
  const at = (key, el) => {
    const b = M.buildOf(key), P = M.shape3d(b);
    const c = b.atoms.find(a => a.el === el).id;
    const n = b.bonds.filter(x => x.a === c || x.b === c).map(x => (x.a === c ? x.b : x.a));
    return Math.round(M.angleAt(P, c, n[0], n[1]) * 10) / 10;
  };
  assert.equal(at('water', 'O'), 104.5);
  assert.equal(at('ammonia', 'N'), 107);
  assert.equal(at('methane', 'C'), 109.5);
  assert.equal(at('co2', 'C'), 180);
  assert.equal(at('ethene', 'C'), 120);
  assert.equal(at('ethyne', 'C'), 180);
  assert.equal(at('ether', 'O'), 104.5);
  // a benzene ring lies flat: its six angles add to 720 degrees
  const ring = (key, r) => { const x = M.buildOf(key), Q = M.shape3d(x); return r.reduce((s, c, i) => s + M.angleAt(Q, c, r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]), 0); };
  assert.ok(Math.abs(ring('benzene', [1, 2, 3, 4, 5, 6]) - 720) < 6, 'benzene is flat');
  assert.ok(ring('cyclohexane', [1, 2, 3, 4, 5, 6]) < 712, 'cyclohexane puckers');
  const b = M.buildOf('propane'), P = M.shape3d(b);
  for (const x of b.bonds) {
    const d = Math.hypot(...[0, 1, 2].map(k => P[x.a][k] - P[x.b][k]));
    assert.ok(d > 1 && d < 1.7, `bond length ${d}`);
  }
});

// ------------------------------------------------------------------------------------------------ springs
test('springs: the mass comes to rest where the spring’s pull equals its weight (Hooke’s law)', () => {
  const s = S.newSpring({ k: 12, m: 0.3, friction: 0.4 });
  S.step(s, 30);
  assert.ok(Math.abs(s.y - S.restStretch(s)) < 1e-4, `rests at ${s.y}`);
  assert.ok(Math.abs(S.springForce(s) - 0.3 * 9.8) < 1e-3);
  assert.equal(Math.round(S.restStretch(S.newSpring({ k: 10, m: 1 })) * 100) / 100, 0.98);
});

test('springs: with no friction it bounces with period 2π√(m/k) and keeps its energy', () => {
  const s = S.newSpring({ k: 6, m: 0.5 });
  const start = S.energy(s).total;
  // time two bottoms of the bounce
  let last = s.v, crossings = [];
  for (let i = 0; i < 9000 && crossings.length < 3; i++) {
    S.step(s, 0.001);
    if (last > 0 && s.v <= 0) crossings.push(s.t);
    last = s.v;
  }
  const T = crossings[2] - crossings[1];
  assert.ok(Math.abs(T - S.period(s)) < 0.003, `period ${T} vs ${S.period(s)}`);
  assert.ok(Math.abs(S.energy(s).total - start) < 1e-6, 'energy kept');
  assert.ok(Math.abs(s.y) < 2 * S.restStretch(s) + 1e-6, 'bounces between 0 and twice the rest stretch');
});

test('springs: friction turns the motion into heat, and the total stays the same', () => {
  const s = S.newSpring({ k: 24, m: 0.4, friction: 0.15 });
  const start = S.energy(s).total;
  S.step(s, 8);
  const e = S.energy(s);
  assert.ok(e.heat > 0.05);
  assert.ok(Math.abs(e.total - start) < 1e-6, `${e.total} vs ${start}`);
  assert.ok(e.motion < 1e-4, 'almost still');
  S.hold(s, 0.5);
  assert.equal(s.v, 0); assert.equal(s.heat, 0); assert.equal(s.y, 0.5);
});

test('springs: a stiffer spring stretches less; the Moon’s weaker gravity stretches less', () => {
  const soft = S.restStretch(S.newSpring({ k: 6, m: 0.2 })), stiff = S.restStretch(S.newSpring({ k: 24, m: 0.2 }));
  assert.ok(Math.abs(soft / stiff - 4) < 1e-9);
  assert.ok(S.restStretch(S.newSpring({ k: 6, m: 0.2, g: S.G.moon })) < soft);
});

// ------------------------------------------------------------------------------------------------ lines
test('lines: slope and y-intercept through two points, in lowest terms', () => {
  const a = L.lineThrough([0, 1], [2, 5]);
  assert.deepEqual([a.m, a.b, a.rise, a.run], [{ n: 2, d: 1 }, { n: 1, d: 1 }, 4, 2]);
  assert.equal(L.equationText(a), 'y = 2x + 1');
  assert.equal(L.equationText(L.lineThrough([0, 0], [3, -3])), 'y = -x');
  assert.equal(L.equationText(L.lineThrough([-2, 0], [2, 2])), 'y = 1/2x + 1');
  assert.equal(L.equationText(L.lineThrough([1, -2], [4, -4])), 'y = -2/3x - 4/3');
  assert.equal(L.equationText(L.lineThrough([-3, 4], [5, 4])), 'y = 4');
  assert.equal(L.equationText(L.lineThrough([-2, -1], [-2, 6])), 'x = -2');
  assert.equal(L.lineThrough([1, 1], [1, 1]), null);
  assert.equal(L.direction(L.lineThrough([0, 0], [1, -1])), 'down');
});

test('lines: points on the line, y at x, and reading a typed slope', () => {
  const a = L.lineThrough([1, -2], [4, -4]);
  assert.ok(L.onLine(a, [1, -2]) && L.onLine(a, [4, -4]) && L.onLine(a, [-2, 0]));
  assert.ok(!L.onLine(a, [0, 0]));
  assert.ok(Math.abs(L.yAt(a, 7) - -6) < 1e-12);
  assert.deepEqual(L.parseFrac('2'), { n: 2, d: 1 });
  assert.deepEqual(L.parseFrac('-3/6'), { n: -1, d: 2 });
  assert.deepEqual(L.parseFrac('0.75'), { n: 3, d: 4 });
  assert.deepEqual(L.parseFrac(' −1/2 '), { n: -1, d: 2 });
  assert.equal(L.parseFrac('1/0'), null);
  assert.equal(L.parseFrac('two'), null);
});

// ------------------------------------------------------------------------------------------------ atoms
test('atoms: the protons name the element; mass number, charge, ion or atom', () => {
  assert.equal(A.elementOf(6).sym, 'C'); assert.equal(A.elementOf(20).sym, 'Ca'); assert.equal(A.elementOf(0), null);
  const c = A.describe(6, 6, 6);
  assert.deepEqual([c.sym, c.mass, c.charge, c.kind, c.stable], ['C', 12, 0, 'atom', true]);
  const f = A.describe(9, 10, 10);   // fluoride
  assert.deepEqual([f.sym, f.mass, f.chargeText, f.kind], ['F', 19, '-', 'negative']);
  const mg = A.describe(12, 12, 10);   // Mg 2+
  assert.deepEqual([mg.chargeText, mg.kind], ['2+', 'positive']);
  assert.equal(A.chargeText(-3), '3-'); assert.equal(A.chargeText(1), '+'); assert.equal(A.chargeText(0), '');
  assert.equal(A.kind(0, 0, 0), null);
});

test('atoms: stable nuclei are the ones found in nature; hydrogen-3, carbon-14 and potassium-40 are not', () => {
  for (const [p, n] of [[1, 0], [1, 1], [2, 2], [6, 6], [6, 7], [8, 8], [17, 18], [17, 20], [20, 20]]) assert.ok(A.isStable(p, n), `${p}/${n}`);
  for (const [p, n] of [[1, 2], [6, 8], [19, 21], [4, 4], [2, 0], [0, 1]]) assert.ok(!A.isStable(p, n), `${p}/${n} unstable`);
  // every listed mass number is at least the atomic number, and each element has a stable isotope
  for (const el of A.ELEMENTS.slice(1)) { assert.ok(el.stable.length && el.stable.every(m => m >= el.z), el.sym); }
});

test('atoms: electrons fill shells of 2, 8, 8; the most common isotope makes a neutral atom', () => {
  assert.deepEqual(A.shells(1), [1]); assert.deepEqual(A.shells(10), [2, 8]); assert.deepEqual(A.shells(11), [2, 8, 1]);
  assert.deepEqual(A.shells(20), [2, 8, 8, 2]); assert.deepEqual(A.shells(0), []);
  assert.deepEqual(A.neutral(6), { p: 6, n: 6, e: 6 }); assert.deepEqual(A.neutral(17), { p: 17, n: 18, e: 17 });
  assert.deepEqual(A.neutral(3), { p: 3, n: 4, e: 3 }); assert.deepEqual(A.neutral(6, 13), { p: 6, n: 7, e: 6 });
  // the periodic table places: rows 1-4, hydrogen top left, helium top right, the alkali metals in column 1
  assert.deepEqual([A.PLACE[1], A.PLACE[2], A.PLACE[11], A.PLACE[19]], [[1, 1], [1, 18], [3, 1], [4, 1]]);
});

// ------------------------------------------------------------------------------------------------ phases
test('phases: water warms, melts at 0 °C, warms, boils at 100 °C; the flat parts take the latent heat', () => {
  const [a, b, c, d, e] = PH.marks('water');
  assert.equal(Math.round(a), 84); assert.equal(Math.round(b - a), 334); assert.equal(Math.round(c - b), 420); assert.equal(Math.round(d - c), 2260);
  assert.deepEqual(PH.stateAt('water', 0), { T: -40, phase: 'solid', liquid: 0, gas: 0 });
  const m = PH.stateAt('water', a + 167);
  assert.equal(m.T, 0); assert.equal(m.phase, 'melting'); assert.ok(Math.abs(m.liquid - 0.5) < 1e-9);
  assert.equal(PH.stateAt('water', b + 210).T, 50);
  const bo = PH.stateAt('water', c + 1130);
  assert.equal(bo.T, 100); assert.equal(bo.phase, 'boiling'); assert.ok(Math.abs(bo.gas - 0.5) < 1e-9);
  assert.equal(PH.stateAt('water', e).phase, 'gas'); assert.equal(PH.stateAt('water', e).T, 140);
  assert.equal(PH.stateAt('water', e + 999).T, 140, 'clamped');
  // boiling takes far more energy than melting: the long flat part
  assert.ok(d - c > 6 * (b - a));
});
test('phases: heatFor is stateAt the other way round, for every substance and state', () => {
  for (const id of PH.SUBSTANCE_IDS) {
    const s = PH.SUBSTANCES[id];
    assert.ok(s.low < s.melt && s.melt < s.boil && s.boil < s.high, id);
    for (const st of PH.STATES) {
      const T = PH.middle(id, st), r = PH.stateAt(id, PH.heatFor(id, st, T));
      assert.equal(r.phase, st, `${id} ${st}`); assert.ok(Math.abs(r.T - T) < 1e-9);
    }
    assert.equal(PH.stateAt(id, PH.heatFor(id, 'melting', 0, 0.25)).phase, 'melting');
    assert.equal(PH.stateAt(id, PH.heatFor(id, 'boiling', 0, 0.25)).phase, 'boiling');
    assert.deepEqual(PH.curve(id).map(p => p[1]), [s.low, s.melt, s.melt, s.boil, s.boil, s.high]);
    // the particles move faster as it warms
    assert.ok(PH.speed(id, s.high) > PH.speed(id, s.boil) && PH.speed(id, s.boil) > PH.speed(id, s.low));
  }
  assert.equal(PH.SUBSTANCES.oxygen.boil, -183); assert.equal(PH.SUBSTANCES.iron.melt, 1538);
  assert.equal(PH.MASS, 100);
});
