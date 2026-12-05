// Gas Garage's model (labkit/models/gas.js): known cases. The pressure from the wall hits agrees with P = NkT/V in a
// dilute gas; halving the volume doubles the pressure; a moving wall does work equal to the gas's change in energy (in
// warms, out cools, a slow push follows T·W = constant in a flat gas); two kinds settle to one average energy and light
// ones are faster by √(heavy/light); collisions off keeps one speed; mixing is faster for small, light, hot particles;
// energy is kept with the heater off and the walls still; the holds, the refusals, the lid, the units and the real-world
// formulas.
import test from 'node:test';
import assert from 'node:assert/strict';

const G = await import('../../labkit/models/gas.js');
const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel, `${msg}: ${a} vs ${b}`);

test('gas: k in u·(pm/ps)²/K, and a gas at 300 K: 100 big particles in the 10 nm box read 517.7 kPa', () => {
  near(G.KB, 8314.46, 1e-5, 'k');
  const b = G.makeBox({ seed: 1 });
  G.add(b, 0, 100, 300);
  G.setTemperature(b, 300);
  near(G.temperature(b), 300, 1e-9, 'T');
  near(G.pressureIdeal(b), 100 * 1.380649e-23 * 300 / (10e-9 * 8e-9 * 10e-9) / 1000, 1e-6, 'P = NkT/V');
  near(G.pressureIdeal(b), 517.7, 1e-3, 'in kPa');
  assert.equal(G.volume(b), 800);
});

test('gas: the pressure from the wall hits agrees with NkT/V within 3% in a dilute gas', () => {
  const b = G.makeBox({ seed: 2 });
  G.add(b, 1, 30, 300);
  G.step(b, 20); G.resetMeasure(b);
  G.step(b, 1500);
  near(G.pressureLong(b), G.pressureIdeal(b), 0.03, 'measured vs ideal');
});

test('gas: half the width (the temperature kept) doubles the pressure, from NkT/V and from the hits', () => {
  const b = G.makeBox({ seed: 3 });
  G.add(b, 1, 30, 300); G.step(b, 10);
  const p1 = G.pressureIdeal(b); G.resetMeasure(b); G.step(b, 800); const m1 = G.pressureLong(b);
  G.setWidth(b, 5000);
  near(G.pressureIdeal(b), 2 * p1, 1e-9, 'ideal');
  G.resetMeasure(b); G.step(b, 800);
  near(G.pressureLong(b) / m1, 2, 0.08, 'measured');
});

test('gas: energy is kept with the heater off and the walls still; bumps share it', () => {
  const b = G.makeBox({ seed: 4 });
  G.add(b, 0, 80, 300); G.add(b, 1, 80, 500);
  const e0 = G.kinetic(b);
  G.step(b, 200);
  near(G.kinetic(b), e0, 1e-9, 'kinetic energy');
  assert.ok(b.pp > 100, 'they bumped');
});

test('gas: a moving wall does work equal to the change in energy: in warms, out cools; slowly, T·W stays the same', () => {
  const b = G.makeBox({ seed: 5 });
  G.add(b, 0, 60, 300); G.step(b, 20);
  const e0 = G.kinetic(b), T0 = G.temperature(b);
  b.wallMax = 20; G.moveWall(b, 7000); G.step(b, 200);
  assert.equal(b.W, 7000);
  near(G.kinetic(b) - e0, b.work, 1e-9, 'work = change in energy');
  assert.ok(b.work > 0 && G.temperature(b) > T0, 'pushed in: warmer');
  near(G.temperature(b) * b.W, T0 * 10000, 0.08, 'a slow push: T·W the same (a flat gas)');
  const T1 = G.temperature(b), w1 = b.work;
  G.moveWall(b, 14000); G.step(b, 400);
  assert.ok(b.work < w1 && G.temperature(b) < T1, 'pulled out: cooler');
  // a fast push warms more than a slow one
  const f = G.makeBox({ seed: 5 }); G.add(f, 0, 60, 300); G.step(f, 20);
  const Tf = G.temperature(f); f.wallMax = 400; G.moveWall(f, 7000); G.step(f, 30);
  assert.ok(G.temperature(f) * 7000 > Tf * 10000 * 1.02, 'fast: more than T·W');
  // a still wall moved without work (Garage) keeps every speed
  const s = G.makeBox({ seed: 6 }); G.add(s, 0, 50, 300); const es = G.kinetic(s);
  G.setWidth(s, 6000); assert.equal(G.kinetic(s), es); assert.equal(s.work, 0);
});

test('gas: two kinds settle to one average energy (kT) and light ones are √7 times faster', () => {
  const b = G.makeBox({ seed: 7 });
  G.add(b, 0, 80, 200); G.add(b, 1, 80, 600);
  G.step(b, 600);
  const T = G.temperature(b);
  let e = [0, 0], s = [0, 0];
  for (let k = 0; k < 40; k++) { G.step(b, 5); const a = G.averages(b); e[0] += a[0].energy; e[1] += a[1].energy; s[0] += a[0].speed; s[1] += a[1].speed; }
  near(e[1] / e[0], 1, 0.1, 'the same average energy');
  near(e[0] / 40, G.zJ(G.KB * T), 0.1, 'kT each');
  near(s[1] / s[0], Math.sqrt(7), 0.1, 'speed ratio');
  near(s[0] / 40, G.meanSpeed(28, T), 0.1, 'the flat-gas average speed √(πkT/2m)');
  near(G.massFromSpeed(G.meanSpeed(32, 300), 300), 32, 1e-9, 'the mass back from the speed');
});

test('gas: with collisions off every particle keeps one speed; on, the speeds spread out', () => {
  const b = G.makeBox({ seed: 8, collide: false });
  G.add(b, 0, 100, 300); G.oneSpeed(b);
  const v0 = Math.hypot(b.vx[0], b.vy[0]);
  G.step(b, 200);
  for (let i = 0; i < b.x.length; i++) near(Math.hypot(b.vx[i], b.vy[i]), v0, 1e-9, 'one speed');
  assert.equal(G.histogram(b, 'speed', -1, 30, 3000).filter(Boolean).length, 1, 'one bar');
  b.collide = true; G.step(b, 300);
  assert.ok(G.histogram(b, 'speed', -1, 30, 3000).filter(Boolean).length >= 6, 'a spread');
  // the spread's shape: the share per m/s sums to about 1
  let sum = 0; for (let v = 0; v < 4000; v += 1) sum += G.speedSpread(v, 28, 300);
  near(sum, 1, 0.01, 'the speed spread');
  let es = 0; for (let E = 0; E < 200; E += 0.01) es += G.energySpread(E, 300) * 0.01;
  near(es, 1, 0.01, 'the energy spread');
});

const halfTime = (o, seed) => {
  const m = G.makeBox({ W: 15000, seed, divider: true, kinds: [{ m: o.m, r: o.r }, { m: o.m, r: o.r }] });
  G.scatter(m, 0, o.n, o.T, 0, 7500); G.scatter(m, 1, o.n, o.T, 7500, 15000);
  G.setDivider(m, false);
  while (G.mixedness(m) < 0.5 && m.t < 1000) G.step(m, 0.5);
  return m.t - m.removedAt;
};
const avgHalf = o => [1, 2, 3].reduce((s, k) => s + halfTime(o, k), 0) / 3;

test('gas: two gases mix, and faster when the particles are smaller, lighter or hotter', () => {
  const base = { m: 28, r: 150, T: 300, n: 100 };
  const t0 = avgHalf(base);
  assert.ok(avgHalf({ ...base, r: 60 }) < t0, 'smaller');
  assert.ok(avgHalf({ ...base, m: 4 }) < t0, 'lighter');
  assert.ok(avgHalf({ ...base, T: 900 }) < t0, 'hotter');
  // the sides, the flow and the centre of mass
  const m = G.makeBox({ W: 15000, seed: 3, divider: true });
  G.scatter(m, 0, 60, 300, 0, 7500); G.scatter(m, 1, 60, 300, 7500, 15000);
  let s = G.sides(m);
  assert.deepEqual([s.left, s.right], [[60, 0], [0, 60]]);
  assert.ok(s.com[0] < 7500 && s.com[1] > 7500);
  G.step(m, 30);
  assert.deepEqual(G.sides(m).left, [60, 0], 'the divider holds');
  G.setDivider(m, false); G.step(m, 400);
  s = G.sides(m);
  assert.ok(s.left[0] > 15 && s.right[0] > 15 && s.left[1] > 15, 'mixed');
  assert.ok(Math.abs(s.flow[1].lr - s.flow[1].rl) < 0.4 * (s.flow[1].lr + s.flow[1].rl) + 0.05, 'the flow is about even');
  assert.ok(Math.abs(s.T[0] - s.T[1]) < 120, 'one temperature on both sides');
  near(G.grahamRatio(28, 4), Math.sqrt(7), 1e-12, 'Graham');
});

test('gas: the mean free path measured is near 1/(2√2 n d) in an even gas', () => {
  const b = G.makeBox({ seed: 9, kinds: [{ m: 28, r: 125 }, { m: 4, r: 85 }] });
  G.add(b, 0, 150, 300); G.step(b, 50); b.pp = 0; b.dist = 0;
  G.step(b, 300);
  const f = G.meanFreePath(b);
  near(f.measured, f.expected, 0.2, 'measured vs expected');
});

test('gas: the heater adds heat equal to the change in energy; the cooler takes it; 0 K is a floor', () => {
  const b = G.makeBox({ seed: 10 });
  G.add(b, 0, 50, 300);
  const e0 = G.kinetic(b);
  b.heater = 1; G.step(b, 15);
  assert.ok(G.temperature(b) > 400);
  near(G.kinetic(b) - e0, b.heat, 1e-6, 'heat in');
  b.heater = -1; G.step(b, 600);
  assert.ok(G.temperature(b) < 20, 'cooled');
  assert.equal(G.shownT(0.3), 0);
  b.heater = 1; G.setTemperature(b, 0); G.step(b, 2);
  assert.ok(G.temperature(b) > 1, 'heats from a standstill');
});

test('gas: hold the temperature, the pressure (by the wall or by heat), and the refusals', () => {
  const e = G.makeBox({ seed: 11 });
  assert.deepEqual(G.setHold(e, 'T'), { ok: false, why: 'empty' });
  assert.deepEqual(G.setHold(e, 'PV'), { ok: false, why: 'empty' });
  assert.equal(G.setHold(e, 'V').ok, true);

  const b = G.makeBox({ seed: 12 });
  G.add(b, 0, 60, 300); G.setTemperature(b, 300);
  G.setHold(b, 'T');
  G.add(b, 1, 60, 900); G.step(b, 1);
  near(G.temperature(b), 300, 1e-9, 'T held after pumping hot ones');

  const p = G.makeBox({ seed: 13 });
  G.add(p, 0, 60, 300); G.setTemperature(p, 300);
  assert.equal(G.setHold(p, 'PV').ok, true);
  const P0 = G.pressureIdeal(p);
  G.setTemperature(p, 450); G.step(p, 5);
  near(G.pressureIdeal(p), P0, 0.01, 'P held');
  near(p.W, 15000, 0.01, '1.5 times as hot: 1.5 times as wide');
  G.setTemperature(p, 600); G.step(p, 5);
  assert.equal(p.hold.which, 'none'); assert.equal(p.broke, 'wide', 'the box can’t get wider');

  const q = G.makeBox({ seed: 14 });
  G.add(q, 0, 60, 300); G.setTemperature(q, 300);
  G.setHold(q, 'PT');
  const Q0 = G.pressureIdeal(q);
  G.add(q, 0, 60); G.step(q, 2);
  near(G.pressureIdeal(q), Q0, 0.01, 'P held by cooling');
  near(G.temperature(q), 150, 0.02, 'twice the particles: half the temperature');
});

test('gas: too much pressure blows the lid off, unless it is open past a crack; an open lid lets particles out', () => {
  const b = G.makeBox({ seed: 15 });
  G.add(b, 0, 200, 300); G.setTemperature(b, 300); G.setWidth(b, 5000);
  assert.ok(G.pressureIdeal(b) > G.PMAX);
  G.step(b, 0.1);
  assert.equal(b.lid.blown, true);
  G.step(b, 100);
  assert.ok(b.x.length < 200 && b.escapedN > 0, 'out they go');
  const c = G.makeBox({ seed: 15 });
  G.add(c, 0, 200, 300); G.setTemperature(c, 300); G.setWidth(c, 5000); c.lid.gap = 2000;
  G.step(c, 0.1);
  assert.equal(c.lid.blown, false, 'open past a crack: no blow');
  const d = G.makeBox({ seed: 16 });
  G.add(d, 0, 100, 300); G.step(d, 50);
  assert.equal(d.x.length, 100, 'a closed lid keeps them all');
});

test('gas: units and real things (a tyre, a syringe, a balloon, a hot-air balloon)', () => {
  near(G.toUnit(101.325, 'atm'), 1, 1e-12, 'atm');
  near(G.toUnit(101.325, 'mmHg'), 760, 1e-4, 'mmHg');
  near(G.toUnit(101.325, 'psi'), 14.696, 1e-4, 'psi');
  near(G.fromUnit(G.toUnit(250, 'psi'), 'psi'), 250, 1e-12, 'and back');
  near(G.tyre(220, 283.15, 323.15), 251.08, 1e-4, 'a tyre at 10 °C to 50 °C');
  near(G.syringe(101.3, 60, 20), 303.9, 1e-4, 'a syringe pushed to a third');
  near(G.balloon(3, 293.15, 255.15), 2.611, 1e-3, 'a balloon in the freezer');
  near(G.ideal({ P: 101.325, V: 22.414, T: 273.15 }).n, 1, 1e-3, 'a mole at 0 °C and 1 atm is 22.4 L');
  near(G.airMass(2800, 288.15) - G.airMass(2800, 373.15), 781, 0.01, 'a 2800 m³ envelope at 100 °C holds 781 kg less air');
});

test('a pumped or scattered batch comes in at exactly its temperature, so pumping fifty never moves the thermometer', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const b = G.makeBox({ seed });
    G.add(b, 0, 50, 300);
    assert.ok(Math.abs(G.temperature(b) - 300) < 1e-6);
    G.add(b, 1, 50);                       // at the gas's own temperature
    assert.ok(Math.abs(G.temperature(b) - 300) < 1e-6);
    assert.ok(Math.abs(b.pumped - 100 * G.KB * 300) < 1e-3, 'the pump carried 100 kT');
    const m = G.makeBox({ seed, divider: true });
    G.scatter(m, 0, 80, 450, 0, 5000);
    assert.ok(Math.abs(G.temperature(m) - 450) < 1e-6);
  }
});
