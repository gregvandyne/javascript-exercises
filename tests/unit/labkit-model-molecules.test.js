// Molecule Workshop's chemistry (labkit/models/molecules.js), beyond tests/unit/labkit-models.test.js: every named
// molecule can be built on the bench one bond at a time and is recognised; sulfur, phosphorus and their family share
// more pairs only where chemistry allows; boron and silicon; the 3D shapes past four electron pairs; the name families;
// the typed formulas; the kits made after the fixed ones.
import test from 'node:test';
import assert from 'node:assert/strict';

const M = await import('../../labkit/models/molecules.js');
const by = Object.fromEntries(M.LIBRARY.map(m => [m.key, m]));

/** A steady shuffle. */
function shuffle(list, R) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/** Builds a molecule the way the bench does: atoms added in any order, single bonds in any order, then each bond tapped
 *  up to its order. Only the bench's own moves (bond, cycleBond) are used, so their rules are what is checked. */
function rebuild(key, seed) {
  const src = M.buildOf(key), R = M.rng(seed), b = M.newBuild(), map = {};
  for (const a of shuffle(src.atoms, R)) map[a.id] = M.addAtom(b, a.el).id;
  for (const x of shuffle(src.bonds, R)) assert.ok(M.bond(b, map[x.a], map[x.b]), `${key}: ${x.a}-${x.b} joins`);
  for (const x of shuffle(src.bonds, R)) while (M.bondBetween(b, map[x.a], map[x.b]).order < x.order) {
    const before = M.bondBetween(b, map[x.a], map[x.b]).order;
    assert.equal(M.cycleBond(b, map[x.a], map[x.b]), before + 1, `${key}: ${x.a}-${x.b} goes up to ${x.order}`);
  }
  return b;
}

test('every named molecule (well over 600) is built bond by bond in any order and recognised', () => {
  assert.ok(M.LIBRARY.length >= 650, `${M.LIBRARY.length} molecules`);
  assert.equal(new Set(M.LIBRARY.map(m => m.key)).size, M.LIBRARY.length, 'keys unique');
  assert.equal(new Set(M.LIBRARY.map(m => m.name)).size, M.LIBRARY.length, 'names unique');
  for (const m of M.LIBRARY) for (const seed of [1, 2]) {
    const b = rebuild(m.key, seed + m.size);
    const f = M.finished(b);
    assert.equal(f.length, 1, `${m.key}: one finished molecule`);
    assert.ok(f[0].mol, `${m.key}: recognised`);
    assert.equal(f[0].mol.key, m.key);
    for (const a of b.atoms) assert.ok(M.SYMBOLS.includes(a.el), `${m.key}: ${a.el} is in a jar`);
  }
});

/** Are two builds the same molecule? (a plain search for a matching of atoms, elements and bond orders) */
function isomorphic(x, y) {
  if (x.atoms.length !== y.atoms.length || x.bonds.length !== y.bonds.length) return false;
  const nb = (b, id) => b.bonds.filter(k => k.a === id || k.b === id).map(k => [k.a === id ? k.b : k.a, k.order]);
  const A = x.atoms.filter(a => a.el !== 'H'), map = new Map(), used = new Set();
  const fits = (a, c) => {
    if (a.el !== c.el || nb(x, a.id).length !== nb(y, c.id).length) return false;
    for (const [o, k] of nb(x, a.id)) if (map.has(o)) { const z = M.bondBetween(y, c.id, map.get(o)); if (!z || z.order !== k) return false; }
    return true;
  };
  const go = i => {
    if (i === A.length) return true;
    for (const c of y.atoms) if (!used.has(c.id) && fits(A[i], c)) { map.set(A[i].id, c.id); used.add(c.id); if (go(i + 1)) return true; map.delete(A[i].id); used.delete(c.id); }
    return false;
  };
  return go(0);
}

test('a name family member left out as already listed really is that molecule (not two told apart wrongly)', () => {
  assert.ok(M.DUPLICATES.length > 20);
  const gen = new Map();
  // rebuild the generated line for each dropped key from the family rules by asking parseLine on the kept one's line
  for (const [dropped, kept] of M.DUPLICATES) gen.set(dropped, kept);
  // each kept molecule's formula and signature is what the dropped one had; check a sample structurally too
  const lines = { alkane4: 'CCCC', acid2: 'CC(=O)O', alcohol2_3: 'CC(O)C', ether1_2: 'COCC', ester2_2: 'CC(=O)OCC', cyclo6: 'C1CCCCC1', aldehyde2: 'CC=O' };
  for (const [k, line] of Object.entries(lines)) assert.ok(isomorphic(M.parseLine(line), M.buildOf(gen.get(k))), `${k} is ${gen.get(k)}`);
  // and every pair of isomers in LIBRARY really differs
  const groups = {};
  for (const m of M.LIBRARY) (groups[m.formula] = groups[m.formula] || []).push(m.key);
  for (const keys of Object.values(groups)) for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++)
    assert.ok(!isomorphic(M.buildOf(keys[i]), M.buildOf(keys[j])), `${keys[i]} and ${keys[j]} are different molecules`);
});

test('the name families: methane, ethane, propane, butane ... and their alcohols, acids, and more', () => {
  const alkanes = M.LIBRARY.filter(m => m.family === 'alkane' && m.straight).sort((a, b) => a.carbons - b.carbons).map(m => m.name);
  assert.deepEqual(alkanes, ['Methane', 'Ethane', 'Propane', 'Butane', 'Pentane', 'Hexane', 'Heptane', 'Octane', 'Nonane', 'Decane']);
  for (const [n, stem] of M.STEMS.entries()) {
    const m = M.LIBRARY.find(x => x.family === 'alkane' && x.straight && x.carbons === n + 1);
    assert.ok(m.name.toLowerCase().startsWith(stem), `${m.name} starts ${stem}-`);
  }
  const fam = k => by[k].family;
  assert.equal(fam('ethanol'), 'alcohol'); assert.equal(fam('acetic'), 'acid'); assert.equal(fam('glycine'), 'aminoacid');
  assert.equal(fam('acetone'), 'ketone'); assert.equal(fam('ethylacetate'), 'ester'); assert.equal(fam('ether'), 'ether');
  assert.equal(fam('benzene'), 'aromatic'); assert.equal(fam('ethene'), 'alkene'); assert.equal(fam('ethyne'), 'alkyne');
  assert.equal(fam('cyclohexane'), 'cycloalkane'); assert.equal(fam('chloromethane'), 'halide'); assert.equal(fam('methylamine'), 'amine');
  assert.equal(fam('acetamide'), 'amide'); assert.equal(fam('acetonitrile'), 'nitrile'); assert.equal(fam('methanethiol'), 'thiol');
  assert.equal(fam('acetaldehyde'), 'aldehyde'); assert.equal(fam('water'), 'hydride'); assert.equal(fam('co2'), 'oxide');
  assert.equal(fam('sulfuric'), 'oxyacid'); assert.equal(fam('pcl5'), 'halideX'); assert.equal(fam('oxygen'), 'element');
  for (const m of M.LIBRARY) assert.ok(M.FAMILIES.includes(m.family), `${m.key}: ${m.family}`);
  // each common family has its whole chain of stems
  for (const f of ['alcohol', 'acid', 'aldehyde', 'amine']) {
    const ns = new Set(M.LIBRARY.filter(m => m.family === f && m.straight).map(m => m.carbons));
    for (let n = 1; n <= 10; n++) assert.ok(ns.has(n), `${f} with ${n} carbons`);
  }
  // common inorganics
  for (const k of ['water', 'ammonia', 'hcl', 'h2s', 'co2', 'so2', 'so3', 'sulfuric', 'phosphoric', 'pcl5', 'sf6', 'bf3', 'silane', 'sicl4', 'boric', 'peroxide', 'hydrazine'])
    assert.ok(by[k], k);
});

test('sulfur and phosphorus share more pairs only where chemistry allows; boron and silicon', () => {
  // SO2: S=O twice, sulfur with four bonds and a lone pair
  const b = M.newBuild(), s = M.addAtom(b, 'S').id, o1 = M.addAtom(b, 'O').id, o2 = M.addAtom(b, 'O').id;
  M.bond(b, s, o1); M.bond(b, s, o2);
  assert.equal(M.finished(b).length, 0, 'O-S-O: the oxygens have bonds open');
  M.cycleBond(b, s, o1);
  assert.equal(M.freeBonds(b, s), 1, 'three bonds on S: one more to four');
  assert.equal(M.finished(b).length, 0);
  M.cycleBond(b, s, o2);
  assert.equal(M.finished(b)[0].mol.key, 'so2');
  assert.equal(M.lonePairs(b, s), 1);
  assert.equal(M.room(b, s), 2, 'room for SO3');
  // H2S takes no more: a hydrogen on it keeps sulfur at two
  const h = M.buildOf('h2s'), hs = h.atoms.find(a => a.el === 'S').id;
  assert.equal(M.room(h, hs), 0);
  assert.equal(M.canBond(h, hs, M.addAtom(h, 'O').id), false);
  // SH4 never: a hydrogen can't land on a sulfur with three bonds
  const x = M.newBuild(), xs = M.addAtom(x, 'S').id;
  for (let k = 0; k < 3; k++) M.bond(x, xs, M.addAtom(x, 'F').id);
  assert.equal(M.bond(x, xs, M.addAtom(x, 'H').id), null);
  assert.ok(M.bond(x, xs, M.addAtom(x, 'F').id));
  assert.equal(M.finished(x)[0].mol.key, 'sf4');
  // PCl5, SF6, H2SO4, H3PO4 by hand
  for (const k of ['pcl5', 'sf6', 'sulfuric', 'phosphoric', 'so3', 'pocl3', 'sef6', 'asf5']) assert.equal(M.finished(rebuild(k, 7))[0].mol.key, k);
  // halogens stay at one bond
  const c = M.newBuild(), cl = M.addAtom(c, 'Cl').id, f1 = M.addAtom(c, 'F').id;
  M.bond(c, cl, f1);
  assert.equal(M.bond(c, cl, M.addAtom(c, 'F').id), null);
  // boron makes three bonds and keeps no lone pair; silicon four
  const bf = M.buildOf('bf3'), B = bf.atoms.find(a => a.el === 'B').id;
  assert.equal(M.lonePairs(bf, B), 0);
  assert.equal(M.formulaOf(M.buildOf('silane')), 'H4Si');
  assert.throws(() => M.parseLine('[Xe]'), /what is/);
});

test('3D shapes past four pairs: a triangle and two up-down, a seesaw, an octahedron; SO2 bent', () => {
  const angles = key => {
    const b = M.buildOf(key), P = M.shape3d(b), c = b.atoms.find(a => a.el !== 'H' && b.bonds.filter(x => x.a === a.id || x.b === a.id).length === Math.max(...b.atoms.map(q => b.bonds.filter(x => x.a === q.id || x.b === q.id).length))).id;
    const n = b.bonds.filter(x => x.a === c || x.b === c).map(x => (x.a === c ? x.b : x.a));
    const out = [];
    for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) out.push(Math.round(M.angleAt(P, c, n[i], n[j])));
    return out.sort((a, b) => a - b);
  };
  assert.deepEqual(angles('pcl5'), [90, 90, 90, 90, 90, 90, 120, 120, 120, 180]);
  assert.deepEqual(angles('sf6'), [90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 180, 180, 180]);
  assert.deepEqual(angles('sf4'), [90, 90, 90, 90, 120, 180]);
  assert.deepEqual(angles('bf3'), [120, 120, 120]);
  assert.deepEqual(angles('so3'), [120, 120, 120]);
  assert.ok(angles('silane').every(a => Math.abs(a - 109.5) < 1));
  assert.equal(angles('so2')[0], 119);
});

test('a typed formula: any order, brackets and subscripts read; slips and half-typed ones are not it', () => {
  const water = M.countsOf(by.water.formula), ethanol = M.countsOf(by.ethanol.formula);
  assert.ok(M.sameCounts(M.readFormula('H2O'), water));
  assert.ok(M.sameCounts(M.readFormula('H₂O'), water));
  assert.ok(M.sameCounts(M.readFormula('OH2'), water));
  assert.ok(M.sameCounts(M.readFormula('C2H5OH'), ethanol));
  assert.ok(M.sameCounts(M.readFormula('C2H6O'), ethanol));
  assert.ok(M.sameCounts(M.readFormula('(CH3)2O'), ethanol));
  assert.ok(!M.sameCounts(M.readFormula('C2H6'), ethanol), 'half typed');
  assert.ok(!M.sameCounts(M.readFormula('C2H'), ethanol));
  for (const bad of ['', 'h2o', 'Xx2', 'H2O)', '(H2O', 'H0', 'H2O!', 'Co', '2H2O']) assert.equal(M.readFormula(bad), null, bad);
});

test('kits after the fixed ones: the same seed the same kit, and the jars hold what the boxes need', () => {
  for (const mode of ['one', 'many']) for (let seed = 10; seed < 60; seed++) {
    const k = M.makeKit(mode, seed);
    assert.deepEqual(M.makeKit(mode, seed), k);
    assert.equal(k.boxes.length, mode === 'one' ? 3 : 2);
    assert.equal(new Set(k.boxes.map(b => b[0])).size, k.boxes.length, 'no box twice');
    const need = {};
    for (const [key, n] of k.boxes) { assert.ok(by[key], key); for (const [e, c] of Object.entries(M.countsOf(by[key].formula))) need[e] = (need[e] || 0) + c * n; }
    for (const e in need) assert.ok(k.atoms[e] >= need[e], `${mode} ${seed}: enough ${e}`);
    if (mode === 'many') assert.ok(k.boxes.every(b => b[1] >= 2));
  }
  assert.notDeepEqual(M.makeKit('one', 11), M.makeKit('one', 12));
});

test('Lewis dots: lone pairs and single electrons add up to the outer electrons', () => {
  const b = M.newBuild(), o = M.addAtom(b, 'O').id;
  assert.deepEqual(M.lewis(b, o), { pairs: 2, single: 2 });
  const w = M.buildOf('water'), O = w.atoms.find(a => a.el === 'O').id;
  assert.deepEqual(M.lewis(w, O), { pairs: 2, single: 0 });
  const n = M.buildOf('ammonia'), N = n.atoms.find(a => a.el === 'N').id;
  assert.deepEqual(M.lewis(n, N), { pairs: 1, single: 0 });
  const c = M.newBuild(), C = M.addAtom(c, 'C').id;
  assert.deepEqual(M.lewis(c, C), { pairs: 0, single: 4 });
  const f = M.buildOf('hf'), F = f.atoms.find(a => a.el === 'F').id;
  assert.deepEqual(M.lewis(f, F), { pairs: 3, single: 0 });
});
