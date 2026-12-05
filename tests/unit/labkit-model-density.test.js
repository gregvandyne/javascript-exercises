// Density Dock's model (labkit/models/density.js): known cases. A 2 L brick crate is 4.0 kg; an oak crate floats with
// 75 % under; a 5 L aluminum crate takes a 50.0 L tank to 55.0 L, a 6 L pine crate only to 53.0 L (it pushes aside its
// own 3 kg of water); halves keep the density; the layers settle densest down and each object stops at its own layer;
// salt water reaches an egg's density near 45 g per liter; units; typed numbers; the seeded mystery sets.
import test from 'node:test';
import assert from 'node:assert/strict';

const D = await import('../../labkit/models/density.js');
const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

test('density: mass, volume and density, and the materials are the ones a table gives', () => {
  close(D.massOf(D.RHO.brick, 2), 4.0);
  close(D.density(6, 3), 2);
  close(D.volumeOf(D.RHO.aluminum, 5.4), 2);
  assert.equal(D.RHO.gold, 19.3); assert.equal(D.RHO.copper, 8.96); assert.equal(D.RHO.water, 1);
  assert.equal(D.RHO.ice, 0.92); assert.equal(D.RHO.titanium, 4.5);
  assert.equal(D.SOLIDS.filter(s => s.menu).length, 16, 'sixteen solids in the crate menu');
  assert.ok(D.SOLIDS.filter(s => !s.menu).every(s => !D.SOLIDS.some(t => t.menu && t.id === s.id)));
});

test('density: the sliders keep a real material\'s density and leave your own free', () => {
  const pine = { m: 1.5, V: 3, rho: 0.5 };
  const big = D.linked(pine, { V: 6 });
  close(big.V, 6); close(big.m, 3); close(big.m / big.V, 0.5);
  const heavy = D.linked(pine, { m: 2 });
  close(heavy.V, 4); close(heavy.m / heavy.V, 0.5);
  // gold can't be 10 L on a 100 kg scale: the volume stops where the mass would pass 100 kg
  const gold = D.linked({ m: 19.3, V: 1, rho: 19.3 }, { V: 10 });
  close(gold.m, 100, 1e-6); close(gold.m / gold.V, 19.3, 1e-9);
  const own = D.linked({ m: 2, V: 4, rho: null }, { m: 18 });
  assert.deepEqual(own, { m: 18, V: 4 });
});

test('density: floating, sinking and staying put in water, and what the tank reads', () => {
  assert.equal(D.floats(0.75), 'floats'); assert.equal(D.floats(2.7), 'sinks'); assert.equal(D.floats(1.004), 'hangs');
  close(D.fractionUnder(0.75), 0.75);
  close(D.fractionUnder(2.7), 1);
  close(D.tankLevel(50, [{ m: 13.5, V: 5 }]), 55);                 // 5 L aluminum: all 5 L under
  close(D.tankLevel(50, [{ m: 3, V: 6 }]), 53);                    // 6 L pine floats: 3 kg of water aside
  close(D.tankLevel(50, [{ m: 3, V: 6, under: true }]), 56);       // held under: all 6 L
  close(D.tankLevel(50, [{ m: 3, V: 4 }]), 53);                    // 4 L oak: 75 % under
  close(D.tankLevel(50, [{ m: 2, V: 2 }]), 52);                    // as dense as water: all under
});

test('density: the overflow spout pours what is pushed aside into the cup', () => {
  const full = D.TANK.spout;
  assert.deepEqual(D.pour(full, 0, full), { water: full, spilled: 0 });
  const r = D.pour(full, 2.4, full);
  close(r.spilled, 2.4); close(r.water + 2.4, full);
  assert.deepEqual(D.pour(50, 2, full), { water: 50, spilled: 0 }, 'below the spout nothing pours');
});

test('density: a crate cut in half: half the mass, half the volume, the same density', () => {
  const [a, b] = D.cut({ m: 3, V: 4, dims: { l: 20, w: 20, h: 10 } });
  close(a.m, 1.5); close(a.V, 2); close(a.m / a.V, 0.75); assert.equal(a.dims.l, 10);
  assert.deepEqual(a, b);
  close(D.boxVolume(20, 10, 15), 3);
  close(D.cubeSide(1), 10);
});

test('density: the layers settle densest at the bottom, and each object stops at its own layer', () => {
  const pours = ['water', 'honey', 'oil', 'alcohol', 'soap', 'syrup'].map(id => ({ id, rho: D.RHO[id], mL: 100 }));
  const ls = D.layers(pours);
  assert.deepEqual(ls.map(l => l.id), ['honey', 'syrup', 'soap', 'water', 'oil', 'alcohol']);
  assert.deepEqual([ls[0].bottom, ls[0].top, ls[5].top], [0, 100, 600]);
  const at = id => { const r = D.restsAt(D.RHO[id], ls); return r.at === 'floor' ? 'floor' : r.at + ':' + ls[r.layer].id; };
  assert.equal(at('cork'), 'top:alcohol');
  assert.equal(at('wax'), 'on:oil');
  assert.equal(at('ice'), 'on:water', 'an ice cube sinks through oil and rests on the water');
  assert.equal(at('egg'), 'on:soap');
  assert.equal(at('rubber'), 'on:syrup');
  assert.equal(at('bead'), 'on:honey');
  assert.equal(at('coin'), 'floor');
  assert.deepEqual(D.restsAt(1, []), { at: 'floor', layer: -1, y: 0 });
  // the same liquid twice is one thicker layer
  assert.equal(D.layers([{ id: 'water', rho: 1, mL: 100 }, { id: 'water', rho: 1, mL: 100 }])[0].mL, 200);
});

test('density: salt water: about 45 g per liter floats an egg; the table\'s points; no more than 1.20', () => {
  assert.equal(D.saltWater(0), 1);
  close(D.saltWater(111), 1.071, 0.002);
  close(D.saltWater(250), 1.148, 0.002);
  close(D.saltWater(351), 1.197, 0.002);
  assert.ok(D.saltWater(1000) <= 1.2);
  assert.equal(D.floats(D.RHO.egg, D.saltWater(30)), 'sinks');
  assert.equal(D.floats(D.RHO.egg, D.saltWater(60)), 'floats');
});

test('density: units, and numbers however they are typed', () => {
  close(D.toUnit('rho', 2.7, 'kgm3'), 2700); close(D.toUnit('rho', 2.7, 'gcm3'), 2.7);
  close(D.toUnit('V', 2, 'mL'), 2000); close(D.toUnit('V', 2, 'cm3'), 2000); close(D.toUnit('V', 2, 'dm3'), 2);
  close(D.fromUnit('m', 1500, 'g'), 1.5);
  const read = { '2': 2, '2.5': 2.5, '2,5': 2.5, '.5': 0.5, '2700': 2700, '2,700': 2700, '2 700': 2700, '2.70 kg/L': 2.7, '1500 mL': 1500, ' 7 ': 7 };
  for (const [s, v] of Object.entries(read)) assert.equal(D.parseNum(s), v, s);
  for (const s of ['', 'two', '2..5', '-', null]) assert.equal(D.parseNum(s), null, String(s));
  assert.ok(D.near(2.02, 2)); assert.ok(!D.near(2.1, 2)); assert.ok(!D.near(null, 2));
});

test('density: a mystery set is the same for the same seed, its materials far apart, crates with whole-cm sides', () => {
  const a = D.mysterySet(4821, 5, 2), b = D.mysterySet(4821, 5, 2);
  assert.deepEqual(a, b);
  assert.notDeepEqual(D.mysterySet(4822, 5, 2), a);
  for (let seed = 1; seed < 60; seed++) {
    const s = D.mysterySet(seed, 5, 2);
    assert.equal(s.length, 5);
    assert.deepEqual(s.map(x => x.shape === 'box'), [true, true, true, false, false]);
    for (const x of s) {
      assert.ok(x.V >= 0.5 && x.V <= 8 && D.RHO[x.mat] * x.V <= 100 + 1e-9, `${x.mat} ${x.V}`);
      if (x.dims) close(D.boxVolume(x.dims.l, x.dims.w, x.dims.h), x.V);
    }
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
      const p = D.RHO[s[i].mat], q = D.RHO[s[j].mat];
      assert.ok(Math.abs(p - q) > 0.05 * Math.min(p, q), `${s[i].mat} and ${s[j].mat} too close`);
    }
  }
  assert.equal(D.nearest(2.68, ['brick', 'glass', 'aluminum']), 'aluminum');
});

test('density: the graph: a line through zero whose slope is the density; round axis tops; particle spacing', () => {
  close(D.materialLine(8.96)(2), 17.92); close(D.slope(2, 17.92), 8.96);
  assert.deepEqual([D.niceMax(7), D.niceMax(18), D.niceMax(90), D.niceMax(193)], [10, 20, 100, 200]);
  assert.ok(D.spacing(19.3) < D.spacing(2.7) && D.spacing(2.7) < D.spacing(0.24), 'denser, closer');
  assert.equal(D.spacing(2.7), D.spacing(2.7), 'one material, one spacing');
});
