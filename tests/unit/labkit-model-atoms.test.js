// Atom Forge's model (labkit/models/atoms.js): what its challenges lean on. Charges written 2+ or +2 and read back
// however a student types them, element answers by name or symbol, what one particle more or fewer changes, and the
// seeded random atoms the question challenges draw (the same seed, the same atom; always a real, stable isotope).
import test from 'node:test';
import assert from 'node:assert/strict';

const A = await import('../../labkit/models/atoms.js');

test('atoms: a charge written sign last (2+) or sign first (+2), and read back however it is typed', () => {
  assert.deepEqual([2, -1, 1, -3, 0].map(q => A.chargeText(q)), ['2+', '-', '+', '3-', '']);
  assert.deepEqual([2, -1, 1, -3, 0].map(q => A.chargeText(q, 'first')), ['+2', '-', '+', '-3', '']);
  const read = { '0': 0, '2+': 2, '+2': 2, '2': 2, '2-': -2, '-2': -2, '−2': -2, '+': 1, '-': -1, ' 3 + ': 3 };
  for (const [s, q] of Object.entries(read)) assert.equal(A.parseCharge(s), q, s);
  for (const s of ['', 'two', '2+-', '+-', null]) assert.equal(A.parseCharge(s), null, String(s));
});

test('atoms: an element answer by symbol or name, any case', () => {
  assert.equal(A.parseElement('Na'), 11);
  assert.equal(A.parseElement(' na '), 11);
  assert.equal(A.parseElement('sodium', { 11: 'Sodium' }), 11);
  assert.equal(A.parseElement('sodium'), 0, 'names only when given');
  assert.equal(A.parseElement('Xx'), 0);
  assert.equal(A.parseElement(''), 0);
});

test('atoms: one more or one fewer particle: protons change the element, charge and mass; neutrons the mass; electrons the charge', () => {
  const c12 = { p: 6, n: 6, e: 6 };
  assert.deepEqual(A.change(c12, 'p', 1), { atom: { p: 7, n: 6, e: 6 }, element: 'changes', charge: 1, mass: 1 });
  assert.deepEqual(A.change(c12, 'p', -1), { atom: { p: 5, n: 6, e: 6 }, element: 'changes', charge: -1, mass: -1 });
  assert.deepEqual(A.change(c12, 'n', 1), { atom: { p: 6, n: 7, e: 6 }, element: 'same', charge: 0, mass: 1 });
  assert.deepEqual(A.change(c12, 'n', -1), { atom: { p: 6, n: 5, e: 6 }, element: 'same', charge: 0, mass: -1 });
  assert.deepEqual(A.change(c12, 'e', 1), { atom: { p: 6, n: 6, e: 7 }, element: 'same', charge: -1, mass: 0 });
  assert.deepEqual(A.change(c12, 'e', -1), { atom: { p: 6, n: 6, e: 5 }, element: 'same', charge: 1, mass: 0 });
});

test('atoms: the seeded random atoms are the same for a seed, in range, stable, and within the charge asked', () => {
  const run = seed => { const r = A.rng(seed); return Array.from({ length: 5 }, () => A.randomAtom(r, { zMax: 20, maxQ: 2 })); };
  assert.deepEqual(run(42), run(42), 'the same seed, the same atoms');
  assert.notDeepEqual(run(42), run(43), 'another seed, other atoms');
  const r = A.rng(7), seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const x = r();
    assert.ok(x >= 0 && x < 1);
    const a = A.randomAtom(r, { zMin: 2, zMax: 12, maxQ: 1 });
    assert.ok(a.p >= 2 && a.p <= 12, 'atomic number in range');
    assert.ok(A.isStable(a.p, a.n), 'a stable isotope');
    assert.ok(Math.abs(a.p - a.e) <= 1 && a.e >= 0 && a.e <= A.MAX.e, 'the charge asked for');
    seen.add(a.p);
  }
  assert.equal(seen.size, 11, 'every element in range turns up');
  const n = A.rng(3);
  for (let i = 0; i < 200; i++) { const a = A.randomAtom(n, { zMax: 20, maxQ: 0 }); assert.equal(a.e, a.p, 'maxQ 0: neutral'); }
  // hydrogen with a charge never has fewer than no electrons
  const h = A.rng(9);
  for (let i = 0; i < 200; i++) { const a = A.randomAtom(h, { zMin: 1, zMax: 1, maxQ: 3 }); assert.ok(a.e >= 0 && a.p - a.e <= 1); }
});
