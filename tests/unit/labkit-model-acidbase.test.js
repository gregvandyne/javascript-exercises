// pH Patrol's model (labkit/models/acidbase.js) against known cases: the everyday liquids and their pH order, dilution
// and its leveling at 7, mixing an acid with a base, the textbook strong and weak acids and bases (charge balance), a
// strong and a weak titration, the indicators' color changes and how a student may type a concentration.
import test from 'node:test';
import assert from 'node:assert/strict';

const A = await import('../../labkit/models/acidbase.js');
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

test('acidbase: everyday liquids span 0 to 14, in order, battery acid and drain cleaner the same color', () => {
  assert.equal(A.LIQUID_IDS.length, 22);
  assert.equal(A.LIQUID_IDS[0], 'batteryAcid');
  assert.equal(A.LIQUID_IDS[A.LIQUID_IDS.length - 1], 'drainCleaner');
  for (let i = 1; i < A.LIQUID_IDS.length; i++) assert.ok(A.LIQUIDS[A.LIQUID_IDS[i]].pH >= A.LIQUIDS[A.LIQUID_IDS[i - 1]].pH);
  assert.equal(A.LIQUIDS.batteryAcid.color, A.LIQUIDS.drainCleaner.color);
  for (const id of A.LIQUID_IDS) { const p = A.LIQUIDS[id].pH; assert.ok(p > 0 && p < 14, id); }
  assert.equal(A.kindOf(7), 'neutral'); assert.equal(A.kindOf(6.99), 'acidic'); assert.equal(A.kindOf(7.4), 'basic');
});

test('acidbase: a filled beaker has its liquid pH; ions and particles at pH 7 in half a liter', () => {
  for (const id of A.LIQUID_IDS) close(A.pH(A.fill(id)), A.LIQUIDS[id].pH, 1e-9, id);
  const w = A.fill('water');
  const c = A.conc(w);
  close(c.h, 1e-7, 1e-12); close(c.oh, 1e-7, 1e-12);
  const n = A.particles(w);
  close(n.h / 3.01e16, 1, 0.01); close(n.w / 1.67e25, 1, 0.01);
});

test('acidbase: water dilutes an acid toward 7 and never past it; ten times the water is one pH step', () => {
  const b = A.fill('coffee', 0.1);
  A.pour(b, 'water', 0.9);
  close(A.pH(b), 6.0, 0.05, 'coffee 1 in 10');
  const oj = A.fill('orangeJuice', 0.1);
  A.pour(oj, 'water', 0.9);
  close(A.pH(oj), 4.5, 0.01, 'orange juice 1 in 10');
  const v = A.fill('vinegar', 0.001);
  A.pour(v, 'water', 1.199);
  assert.ok(A.pH(v) < 7 && A.pH(v) > 5, 'still acidic');
  const s = A.fill('soap', 0.001);
  A.pour(s, 'water', 1.199);
  assert.ok(A.pH(s) > 7, 'a base stays basic');
  // never past the beaker's top
  assert.equal(A.pour(A.fill('water', 1.2), 'water', 0.1), 0);
});

test('acidbase: an acid and a base cancel to water (strong-ion mixing); draining keeps the pH', () => {
  const b = A.fill('batteryAcid', 0.1);
  A.pour(b, 'drainCleaner', 0.1);
  // 10^-0.8 vs 10^-1 per liter: the acid wins, 0.0585 mol/L left in 0.2 L
  close(A.pH(b), 7, 0.01, 'pH 1 acid and pH 13 base in equal parts cancel to neutral');
  const before = A.pH(b);
  A.drain(b, 0.15);
  close(A.pH(b), before, 1e-9); close(b.V, 0.05, 1e-12);
  A.drain(b, 1);
  assert.equal(A.pH(b), null);
  assert.deepEqual(b.parts, {});
  const m = A.fill('lemonJuice', 0.25); A.pour(m, 'soap', 0.25);
  assert.equal(A.mainPart(m) === 'lemonJuice' || A.mainPart(m) === 'soap', true);
  assert.ok(A.pH(m) < 3);
});

test('acidbase: how many times more acidic, and the ratio dots', () => {
  close(A.timesMoreAcidic(3, 5), 100, 1e-9);
  close(A.timesMoreAcidic(8.1, 8.2), 1.2589, 1e-3);
  assert.deepEqual(A.ratioDots(7), { h: 10, oh: 10, exact: true });
  const d = A.ratioDots(6.5);
  assert.ok(d.h > d.oh && Math.abs(d.h / d.oh - 10) < 1);
  assert.equal(A.ratioDots(3).oh, 0, 'too few to draw');
  assert.ok(A.ratioDots(11).oh > A.ratioDots(11).h);
});

test('acidbase: made solutions (the textbook cases): strong 0.010 M acid 2.00, weak (K 1e-7) 4.50, bases 12.00 and 9.50, water 7.00', () => {
  close(A.solve({ type: 'acid', C: 0.01, K: Infinity }).pH, 2.0, 0.005);
  close(A.solve({ type: 'acid', C: 0.01, K: 1e-7 }).pH, 4.5, 0.005);
  close(A.solve({ type: 'base', C: 0.01, K: Infinity }).pH, 12.0, 0.005);
  close(A.solve({ type: 'base', C: 0.01, K: 1e-7 }).pH, 9.5, 0.005);
  close(A.solve({ type: 'water' }).pH, 7.0, 1e-9);
  // acetic acid 0.010 M: pH 3.38; ammonia 0.010 M: pH 10.62
  close(A.solve({ type: 'acid', C: 0.01, K: 1.75e-5 }).pH, 3.38, 0.01);
  close(A.solve({ type: 'base', C: 0.01, K: 1.78e-5 }).pH, 10.62, 0.01);
  // a very dilute strong acid: water's own ions count (1e-8 M HCl is pH 6.98, not 8)
  close(A.solve({ type: 'acid', C: 1e-8, K: Infinity }).pH, 6.98, 0.01);
  // how much split: all of a strong acid, about 0.3 % of the weak one
  const w = A.solve({ type: 'acid', C: 0.01, K: 1e-7 });
  close(A.solve({ type: 'acid', C: 0.01, K: Infinity }).split, 1, 1e-9);
  close(w.split, 0.00316, 0.0001);
  close(w.species.HA + w.species.A, 0.01, 1e-12);
  // stable over the whole brew range
  for (const K of [1e-10, 1e-4, 1, 1e2]) for (const C of [1e-3, 0.1, 1]) {
    const s = A.solve({ type: 'acid', C, K }); assert.ok(s.pH > -1 && s.pH < 7, `acid ${C} ${K}`);
    const b = A.solve({ type: 'base', C, K }); assert.ok(b.pH > 7 && b.pH < 15, `base ${C} ${K}`);
  }
});

test('acidbase: same pH from a weak and a strong acid; the bulb still tells them apart; pure water stays dark', () => {
  const strong = A.solve({ type: 'acid', C: 0.001, K: Infinity });
  // a weak acid with Ka 1e-4 at 0.011 M has about the same pH (3.0)
  const weak = A.solve({ type: 'acid', C: 0.011, K: 1e-4 });
  close(weak.pH, strong.pH, 0.05);
  assert.equal(A.brightness(A.solve({ type: 'water' }).kappa), 0);
  assert.ok(A.brightness(A.solve({ type: 'acid', C: 0.01, K: Infinity }).kappa) > 0.85);
  const dim = A.brightness(A.solve({ type: 'acid', C: 0.01, K: 1e-7 }).kappa);
  assert.ok(dim > 0.1 && dim < 0.5, `weak is dim ${dim}`);
});

test('acidbase: titrations: strong acid with strong base 7.00 at 25 mL, 12.2 at 35 mL; acetic acid 4.76 half way, 8.7 at the end point', () => {
  const o = { flask: { kind: 'acid', C: 0.1, V: 0.025, K: Infinity }, burette: { C: 0.1, K: Infinity } };
  close(A.titrate({ ...o, added: 0 }).pH, 1.0, 0.005);
  close(A.titrate({ ...o, added: 0.025 }).pH, 7.0, 0.005);
  close(A.titrate({ ...o, added: 0.035 }).pH, 12.22, 0.01);
  close(A.titrate({ ...o, added: 0 }).eq, 0.025, 1e-12);
  const w = { flask: { kind: 'acid', C: 0.1, V: 0.025, K: 1.75e-5 }, burette: { C: 0.1, K: Infinity } };
  close(A.titrate({ ...w, added: 0.0125 }).pH, 4.76, 0.02);
  close(A.titrate({ ...w, added: 0.025 }).pH, 8.72, 0.03);
  // a base in the flask, acid from the burette: the mirror image
  const r = { flask: { kind: 'base', C: 0.1, V: 0.025, K: Infinity }, burette: { C: 0.1, K: Infinity } };
  close(A.titrate({ ...r, added: 0 }).pH, 13.0, 0.005);
  close(A.titrate({ ...r, added: 0.025 }).pH, 7.0, 0.005);
  const c = A.curve(o, 0.05, 50);
  assert.equal(c.length, 51);
  for (let i = 1; i < c.length; i++) assert.ok(c[i][1] >= c[i - 1][1] - 1e-9, 'pH rises as base goes in');
});

test('acidbase: indicators change color where the tables say', () => {
  assert.equal(A.indicatorColor('litmus', 3).key, 'red');
  assert.equal(A.indicatorColor('litmus', 10).key, 'blue');
  assert.equal(A.indicatorColor('phenolphthalein', 7).key, 'colorless');
  assert.equal(A.indicatorColor('phenolphthalein', 12).key, 'magenta');
  assert.equal(A.indicatorColor('bromothymol', 5).key, 'yellow');
  assert.equal(A.indicatorColor('bromothymol', 6.8).key, 'green');
  assert.equal(A.indicatorColor('bromothymol', 9).key, 'blue');
  assert.equal(A.indicatorColor('methylOrange', 2).key, 'red');
  assert.equal(A.indicatorColor('methylOrange', 6).key, 'yellow');
  assert.equal(A.indicatorColor('cabbage', 2.3).key, 'red');
  assert.equal(A.indicatorColor('cabbage', 7).key, 'violet');
  assert.equal(A.indicatorColor('cabbage', 11.5).key, 'green');
  assert.equal(A.paperColor(7).key, 'green');
  assert.deepEqual(A.litmusPaper(2), { red: 'red', blue: 'red' });
  assert.deepEqual(A.litmusPaper(12), { red: 'blue', blue: 'blue' });
  assert.deepEqual(A.litmusPaper(6.6), { red: 'red', blue: 'blue' });
  assert.deepEqual(A.changeRange('bromothymol'), [6.0, 7.6]);
  assert.match(A.indicatorColor('litmus', 6).color, /^#[0-9a-f]{6}$/);
});

test('acidbase: a concentration typed any usual way; scientific notation out', () => {
  const v = { '0.001': 1e-3, '1e-3': 1e-3, '1x10^-3': 1e-3, '1 × 10⁻³': 1e-3, '10^-3': 1e-3, '1*10-3': 1e-3, '1.0 x 10^-11': 1e-11, '3.2e-5 M': 3.2e-5, '26%': 26, '9': 9, '−2': -2 };
  for (const [s, n] of Object.entries(v)) close(A.parseNum(s), n, Math.abs(n) * 1e-9, s);
  for (const s of ['', 'abc', null, '1e', 'x10']) assert.equal(A.parseNum(s), null, String(s));
  assert.deepEqual(A.sci(3.16e-5), { m: '3.2', e: -5 });
  assert.deepEqual(A.sci(9.99e-3), { m: '1.0', e: -2 });
  assert.ok(A.near(1.01e-3, 1e-3, 0.02)); assert.ok(!A.near(2e-3, 1e-3, 0.02));
  const r1 = A.rng(7), r2 = A.rng(7);
  assert.deepEqual(A.pickSome(r1, A.LIQUID_IDS, 5), A.pickSome(r2, A.LIQUID_IDS, 5));
});
