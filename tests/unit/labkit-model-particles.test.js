// Phase Station's particle model (labkit/models/particles.js): the Lennard-Jones force and energy, each substance's own
// size and pull, the gauge (no pressure from a solid's weight; it rises as the lid comes down; near the ideal gas law
// when hot and thin), the lid's work on an insulated box, the lid blowing off and going back on, the pump, and the
// state read from the particles (never contradicted by the phase diagram's point).
import test from 'node:test';
import assert from 'node:assert/strict';

const P = await import('../../labkit/models/particles.js');
const gauge = (b, s) => { P.pressure(b); P.step(b, s); return P.pressure(b) * P.ATM; };
const settled = (o, s = 15) => { const b = P.box({ h: 17.5, thermostat: true, ...o }); P.step(b, s); return b; };

test('particles: the force is minus the slope of the energy, zero at the rest distance; mixed pairs', () => {
  for (const [s, e] of [[1, 1], [340, 120], [275, 35.6]]) {
    for (const r of [0.95, 1.1, 1.5, 2]) { const x = r * s, d = 1e-6 * s; assert.ok(Math.abs(P.force(x, s, e) + (P.potential(x + d, s, e) - P.potential(x - d, s, e)) / (2 * d)) < 1e-4 * e / s * 100); }
    assert.ok(Math.abs(P.force(P.rest(s), s, e)) < 1e-9 * e);
    assert.ok(Math.abs(P.potential(P.rest(s), s, e) + e) < 1e-9 * e, 'the well is ε deep');
    assert.ok(Math.abs(P.potential(s, s, e)) < 1e-9, 'zero energy at σ');
    const pr = P.parts(1.3 * s, s, e); assert.ok(Math.abs(pr.repel + pr.attract - P.force(1.3 * s, s, e)) < 1e-9);
  }
  const m = P.mix({ sigma: 275, eps: 35.6 }, { sigma: 340, eps: 120 });
  assert.equal(m.sigma, 307.5); assert.ok(Math.abs(m.eps - Math.sqrt(35.6 * 120)) < 1e-9);
});

test('particles: each substance has its own size and pull; their triple points read true in kelvin', () => {
  const sig = new Set(), eps = new Set();
  for (const id of ['neon', 'argon', 'oxygen', 'water']) {
    const a = P.ATOMS[id]; sig.add(a.sigma); eps.add(a.eps);
    assert.ok(Math.abs(P.kelvin(id, P.TRIPLE * a.eps) - a.tripleK) < 1e-9, id);
  }
  assert.ok(eps.size === 4 && sig.size >= 3);
  assert.ok(P.ATOMS.neon.eps < P.ATOMS.oxygen.eps && P.ATOMS.oxygen.eps < P.ATOMS.argon.eps && P.ATOMS.argon.eps < P.ATOMS.water.eps);
  // at 40 K argon stays solid, neon flies apart
  const at40 = id => { const b = settled({ sub: id, t: P.reduced(id, 40) }, 20); P.census(b); P.step(b, 1.2); return P.stateOf(b).state; };
  assert.equal(at40('argon'), 'solid');
  assert.ok(['gas', 'fluid'].includes(at40('neon')));
  // water's ice holds its molecules farther apart than its liquid does
  const ice = settled({ sub: 'water', t: P.tripleOf(P.box({ sub: 'water', n: 0 })) * 0.5 }, 5);
  const liq = settled({ sub: 'water', t: P.tripleOf(ice) * 1.15 }, 30);
  assert.ok(P.size(ice) > P.size(liq) * 1.2, `${P.size(ice)} vs ${P.size(liq)}`);
});

test('particles: a frozen solid reads no pressure (its weight on the floor is not pressure)', () => {
  for (const sub of ['argon', 'neon', 'water']) {
    const b = P.box({ sub, h: 17.5, thermostat: true }); b.target = P.jumpTo(b, 'solid'); P.setTemp(b, b.target); P.step(b, 10);
    assert.ok(gauge(b, 6) < 0.05, sub);
    assert.equal(P.stateOf(b).state, 'solid');
  }
});

test('particles: the pressure rises as the lid comes down; hot and thin it is near the ideal gas law', () => {
  const b = settled({ sub: 'argon', t: 2 }, 10);
  const ideal = (b.n * P.temperature(b)) / (b.w * b.h) * P.ATM;
  const p1 = gauge(b, 20);
  assert.ok(Math.abs(p1 - ideal) / ideal < 0.3, `${p1} vs ideal ${ideal}`);
  P.moveLid(b, 8); P.step(b, 14);
  assert.equal(b.h, 8, 'the lid slid down');
  const p2 = gauge(b, 20);
  assert.ok(p2 > p1 * 1.6, `${p1} -> ${p2}`);
  // the squeeze challenge's box: argon gas at 1.0 reaches 5 atm before 15 atm
  const s = settled({ sub: 'argon', t: 1 }, 5);
  let at5 = null, at15 = null;
  for (let h = 17; h >= 6; h -= 0.5) { P.moveLid(s, h); P.step(s, 1); const p = gauge(s, 4); if (at5 == null && p >= 5) at5 = h; if (at15 == null && p >= 15) at15 = h; }
  assert.ok(at5 != null && (at15 == null || at5 - at15 >= 1.5), `5 atm at ${at5}, 15 atm at ${at15}`);
});

test('particles: insulated, pushing the lid down warms the gas; held, the thermostat keeps it', () => {
  const b = settled({ sub: 'argon', t: 1.5 }, 10);
  b.target = null; const t0 = P.temperature(b);
  P.moveLid(b, 7); P.step(b, 18);
  const hot = P.temperature(b);
  assert.ok(hot > t0 * 1.8, `${t0} -> ${hot}`);
  P.moveLid(b, 17.5); P.step(b, 18);
  assert.ok(P.temperature(b) < hot * 0.7, 'and letting it out cools it again');
  const h = settled({ sub: 'argon', t: 1.5 }, 10);
  P.moveLid(h, 7); P.step(h, 18);
  assert.ok(Math.abs(P.temperature(h) - 1.5) < 0.2);
});

test('particles: blown off, particles escape; the lid goes back on keeping those left', () => {
  const b = settled({ sub: 'argon', t: 2 }, 3);
  P.blow(b);
  let gone = 0; for (let k = 0; k < 40; k++) { P.step(b, 0.5); gone += P.escape(b, P.maxLid(b) + 2); }
  assert.ok(gone > 0 && b.n === 48 - gone);
  const n = b.n, T = P.temperature(b);
  P.closeLid(b);
  assert.equal(b.open, false); assert.equal(b.n, n); assert.equal(b.h, P.maxLid(b));
  assert.ok(Math.abs(P.temperature(b) - T) < 1e-9, 'the same particles at the same temperature');
  assert.ok(b.y.every(y => y < b.h));
  // the burst limit has a warning below it
  assert.ok(P.WARN < P.BURST);
});

test('particles: the pump puts particles by its spout, never on another or in the floor, up to the most', () => {
  const b = settled({ sub: 'argon', t: 0.2 }, 2);
  for (let k = 0; k < 200; k++) P.pump(b, 0.5);
  assert.ok(b.n <= P.MAXN);
  assert.equal(P.pump(P.box({ n: P.MAXN, maxN: P.MAXN }), 1), false, 'full');
  const c = P.box({ sub: 'argon', n: 10, h: 4, t: 0.1 }); P.moveLid(c, 3); P.step(c, 5);
  const before = c.n;
  for (let k = 0; k < 4; k++) P.pump(c, 0.5);
  for (let i = before; i < c.n; i++) {
    assert.ok(c.y[i] >= 0.5 && c.y[i] < c.h, 'inside the box');
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(c.x[i] - c.x[j], c.y[i] - c.y[j]) > 0.7, 'not on another');
  }
  assert.ok(P.inlet(c) > 0.5 && P.inlet(c) < c.h);
});

test('particles: the state comes from the particles, and the diagram point always agrees with it', () => {
  for (const sub of ['argon', 'neon', 'water']) for (const st of ['solid', 'liquid', 'gas']) {
    const b = P.box({ sub, h: 17.5, thermostat: true }); b.target = P.jumpTo(b, st); P.setTemp(b, b.target); P.step(b, 25);
    P.census(b); P.step(b, 1.2);
    const s = P.stateOf(b), a = gauge(b, 3), [tt, pp] = P.diagramPoint(b, s, a);
    assert.equal(s.state, st, `${sub} jump to ${st}`);
    if (s.with) assert.ok(Math.abs(pp - (tt < P.DIAGRAM.triple[0] ? P.sublAt(tt) : P.boilAt(tt))) < 1e-9, `${sub} ${st}: on the line`);
    else assert.equal(P.region(tt, pp), st, `${sub} ${st}: in its region`);
  }
  // past the critical point, dense: a supercritical fluid, and its point is in that region
  const f = P.box({ sub: 'argon', t: 1.2, h: 17.5, thermostat: true, n: 110 }); P.moveLid(f, 7); P.step(f, 20);
  const s = P.stateOf(f);
  assert.equal(s.state, 'fluid');
  assert.equal(P.region(...P.diagramPoint(f, s, 10)), 'fluid');
});
