// Energy Workshop's model (labkit/models/energy.js): known cases. 4180 J warms 1 kg of water 1 °C; equal blocks meet
// in the middle; energy is kept over many steps; boiling holds 100 °C; a cold plate stops at 0 °C; ice melts at 0 °C;
// the LED beats the old bulb; the sun cannot turn a generator; the stories are judged in order.
import test from 'node:test';
import assert from 'node:assert/strict';

const E = await import('../../labkit/models/energy.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not near ${b}`);
const sysOf = (objs, extra = {}) => ({ objs: Object.fromEntries(objs.map(o => [o.id, o])), plates: [], touches: [], air: {}, ledger: { plates: 0, room: 0 }, ...extra });

test('energy: 4180 J warms 1 kg of water by 1 °C; Q = m c ΔT', () => {
  const w = E.makeObj('w', 'water', 1, 20);
  near(E.tempOf(w), 20, 1e-9);
  w.Q += 4180;
  near(E.tempOf(w), 21, 1e-9);
  assert.equal(E.heatFor('water', 1, 10), 41800);
  assert.equal(E.heatFor('metal', 2, 5), 4500);
  near(E.specificHeat(41800, 1, 10), 4180, 1e-9);
  assert.equal(E.closestMaterial(820), 'stone');
  assert.equal(E.closestMaterial(470), 'metal');
  assert.equal(E.closestMaterial(1500), 'wood');
  near(E.toF(100), 212, 1e-9);
});

test('energy: the same size, the stone warms faster than the metal; the same mass, the metal is lighter work', () => {
  const m = E.massOf('metal'), s = E.massOf('stone');
  near(m, 0.98375, 1e-3); near(s, 0.2375, 1e-3);
  assert.ok(m * E.MATERIALS.metal.c > s * E.MATERIALS.stone.c, 'the same size: the metal holds more per degree');
  assert.equal(E.massOf('water', 'mass'), E.SAME_MASS);
  // heated alike for 20 s, without air: the stone is hotter
  const a = E.makeObj('a', 'metal', m), b = E.makeObj('b', 'stone', s);
  const sys = sysOf([a, b], { plates: [{ on: 'a', s: 1 }, { on: 'b', s: 1 }], air: { a: 0, b: 0 } });
  for (let i = 0; i < 400; i++) E.stepHeat(sys, 0.05);
  assert.ok(E.tempOf(b) > E.tempOf(a));
});

test('energy: two equal blocks at 80 and 20 °C meet at 50 °C (no air)', () => {
  const a = E.makeObj('a', 'stone', 0.5, 80), b = E.makeObj('b', 'stone', 0.5, 20);
  near(E.shareTemp(a, b), 50, 1e-9);
  const sys = sysOf([a, b], { touches: [['a', 'b']], air: { a: 0, b: 0 } });
  for (let i = 0; i < 20000; i++) E.stepHeat(sys, 0.05);
  near(E.tempOf(a), 50, 0.01); near(E.tempOf(b), 50, 0.01);
  // heat moves hot to cold: a fresh pair's first step takes from the hotter one
  const c = E.makeObj('c', 'metal', 1, 90), d = E.makeObj('d', 'water', 0.25, 20);
  const out = E.stepHeat(sysOf([c, d], { touches: [['c', 'd']] }), 0.05);
  assert.ok(out.touch[0] > 0, 'from c (hot) to d (cool)');
});

test('energy: every joule is kept over 10 000 steps (plates, touches, air, boiling)', () => {
  const objs = [E.makeObj('m', 'metal', 0.98), E.makeObj('s', 'stone', 0.24), E.makeObj('w', 'water', 0.25, 90), E.makeObj('o', 'oil', 0.23)];
  const sys = sysOf(objs, { plates: [{ on: 'w', s: 1 }, { on: 'm', s: -0.6 }], touches: [['w', 's'], ['m', 'o']] });
  const before = E.totalEnergy(sys);
  for (let i = 0; i < 10000; i++) {
    if (i === 5000) sys.plates[1].s = 1;
    E.stepHeat(sys, 0.05);
  }
  near(E.totalEnergy(sys), before, 1e-3, 'the total');
  assert.ok(sys.objs.w.steam > 0, 'the water boiled');
  near(E.tempOf(sys.objs.w), 100, 1e-9, 'boiling holds 100 °C');
  assert.ok(E.boiling(sys.objs.w));
});

test('energy: a cold plate never takes an object below 0 °C; the thermostat stops at 250 °C', () => {
  const s = E.makeObj('s', 'stone', 0.24, 20);
  const sys = sysOf([s], { plates: [{ on: 's', s: -1 }], air: { s: 0 } });
  for (let i = 0; i < 4000; i++) E.stepHeat(sys, 0.05);
  assert.ok(E.tempOf(s) >= -0.5 && E.tempOf(s) < 0.5, `about 0 °C: ${E.tempOf(s)}`);
  sys.plates[0].s = 1;
  for (let i = 0; i < 4000; i++) E.stepHeat(sys, 0.05);
  near(E.tempOf(s), E.MAX_T, 3);
});

test('energy: ice warms to 0 °C, stays at 0 °C while it melts (334 kJ/kg), then warms as water', () => {
  const i = E.makeObj('i', 'ice', 0.1, -10);
  near(E.tempOf(i), -10, 1e-9);
  assert.equal(E.meltedOf(i), 0);
  i.Q += 0.1 * E.C_ICE * 10;       // to 0 °C, still ice
  near(E.tempOf(i), 0, 1e-9);
  i.Q += 0.1 * E.L_MELT / 2;       // half melted
  near(E.tempOf(i), 0, 1e-9); near(E.meltedOf(i), 0.5, 1e-9);
  i.Q += 0.1 * E.L_MELT / 2 + 418 * 5;   // all melted, then 5 °C warmer
  near(E.tempOf(i), 5, 1e-9); assert.equal(E.meltedOf(i), 1);
});

test('energy: an exact amount from a plate (its budget), then it stops', () => {
  const w = E.makeObj('w', 'water', 1, 20);
  const sys = sysOf([w], { plates: [{ on: 'w', s: 0, budget: 41800 }], air: { w: 0 } });
  for (let i = 0; i < 2000; i++) E.stepHeat(sys, 0.05);
  near(sys.ledger.plates, 41800, 1e-6); near(E.tempOf(w), 30, 1e-6);
});

test('energy: chains: the LED beats the old bulb; the sun cannot turn a generator; inputs equal outputs', () => {
  const old = E.flow({ source: 'battery', changer: 'wire', user: 'bulb', s: 1 });
  const led = E.flow({ source: 'battery', changer: 'wire', user: 'led', s: 1 });
  assert.ok(led.efficiency > old.efficiency);
  assert.ok(led.efficiency >= 0.3 && old.efficiency < 0.3);
  const bad = E.flow({ source: 'sun', changer: 'generator', user: 'bulb', s: 1 });
  assert.equal(bad.ok, false); assert.equal(bad.reason, 'needsMotion'); assert.equal(bad.job, 0);
  assert.equal(E.flow({ source: 'stream', changer: 'panel', user: 'fan', s: 1 }).reason, 'needsLight');
  assert.equal(E.flow({ source: 'stream', changer: 'wire', user: 'fan', s: 1 }).reason, 'needsElectrical');
  for (const src of Object.keys(E.SOURCES)) for (const ch of Object.keys(E.CHANGERS)) for (const u of Object.keys(E.USERS)) {
    const f = E.flow({ source: src, changer: ch, user: u, s: 0.7, clouds: 0.3 });
    const outs = Object.values(f.outs).reduce((a, b) => a + b, 0);
    near(f.toAir + outs, f.input, 1e-9, `${src} ${ch} ${u}`);
    const sh = E.shares(f, u);
    near(sh.job + sh.heat + sh.other, f.input ? 1 : 0, 1e-9);
  }
  // clouds dim the sun; an empty store gives nothing
  assert.ok(E.sourceIn('sun', 1, { clouds: 1 }) < E.sourceIn('sun', 1, { clouds: 0 }));
  assert.equal(E.sourceIn('rider', 1, { store: 0 }), 0);
  near(E.flow({ source: 'sun', changer: 'panel', user: 'bulb', s: 1 }).efficiency, 0.02, 1e-9);
});

test('energy: stories in order; the sun starts the food and fuel ones; extra forms only at the end', () => {
  assert.equal(E.judgeStory('toast', ['electrical', 'heat']).ok, true);
  assert.equal(E.judgeStory('toast', ['electrical', 'heat', 'light']).ok, true);
  assert.deepEqual(E.judgeStory('toast', ['heat', 'electrical']), { ok: false, wrongAt: 0, short: false });
  assert.deepEqual(E.judgeStory('toast', ['electrical']), { ok: false, wrongAt: -1, short: true });
  assert.equal(E.judgeStory('toast', ['electrical', 'heat', 'chemical']).ok, false);
  assert.equal(E.judgeStory('bike', ['light', 'chemical', 'motion']).ok, true);
  assert.equal(E.judgeStory('bike', ['chemical', 'motion']).ok, false, 'the sun first');
  assert.ok(E.STORIES.bike.sun && E.STORIES.campfire.sun);
  const r = E.rng(5), r2 = E.rng(5);
  assert.equal(r(), r2());
});
