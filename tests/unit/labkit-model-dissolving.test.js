// Salt and Sugar Splash's model (labkit/models/dissolving.js) against known cases: ions per formula unit, saturation,
// conductivity from the ions' molar conductivities (ideal and with the crowding factor, against measured sodium
// chloride), strong, weak and non-electrolytes, evaporation and drying out conserving mass, the water view's rates and
// the mystery powders (each one told apart by its tests).
import test from 'node:test';
import assert from 'node:assert/strict';

const D = await import('../../labkit/models/dissolving.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} ≈ ${b} (±${tol})`);

test('ions per formula unit: 1 mol NaCl in 1 L is 1 M Na+ and 1 M Cl-; CaCl2 gives twice the chloride; sugar stays whole', () => {
  assert.deepEqual(D.species(D.makeState(1, { nacl: 1 })), { 'Na+': 1, 'Cl-': 1 });
  assert.deepEqual(D.species(D.makeState(1, { cacl2: 1 })), { 'Ca2+': 1, 'Cl-': 2 });
  assert.deepEqual(D.species(D.makeState(2, { sucrose: 1 })), { sucrose: 0.5 });
  assert.deepEqual(D.species(D.makeState(1, { nano3: 0.5 })), { 'Na+': 0.5, 'NO3-': 0.5 }, 'nitrate stays together');
  assert.deepEqual([D.particlesPerUnit('cacl2'), D.particlesPerUnit('nano3'), D.particlesPerUnit('na2so4'), D.particlesPerUnit('sucrose')], [3, 2, 3, 1]);
  // shared ions add up: NaCl and CaCl2 both give chloride
  const mix = D.species(D.makeState(2, { nacl: 0.8, cacl2: 0.6 }));
  near(mix['Cl-'], 1.0, 1e-12); near(mix['Na+'], 0.4, 1e-12); near(mix['Ca2+'], 0.3, 1e-12);
});

test('saturation: past the limit the rest stays solid; more water dissolves it; evaporating brings it back', () => {
  const s = D.makeState(1, { nacl: 8 });
  near(D.dissolved(s, 'nacl'), 6.16, 1e-9, 'about 36 g per 100 g of water');
  near(D.solid(s, 'nacl'), 1.84, 1e-9);
  assert.equal(D.saturated(s, 'nacl'), true);
  D.addWater(s, 1);
  assert.equal(D.solid(s, 'nacl'), 0);
  assert.equal(D.saturated(s, 'nacl'), false);
  D.evaporate(s, 1.5);
  near(D.solid(s, 'nacl'), 8 - 6.16 * 0.5, 1e-9);
  // sugar: about 211 g per 100 g of water at 25 °C, more when warm
  near(D.COMPOUNDS.sucrose.solubility * D.COMPOUNDS.sucrose.molarMass / 10, 211.5, 0.3);
  assert.ok(D.solubility('sucrose', 60) > D.solubility('sucrose', 25) * 1.3);
  near(D.solubility('nacl', 0) * 58.44 / 10, 35.7, 0.01, 'salt barely changes with temperature');
});

test('conductivity: 0.1 M NaCl is 12.6 mS/cm ideal and about 10.6 with crowding (measured 10.7); pure water 0.055 µS/cm', () => {
  near(D.conductivity(D.makeState(1, { nacl: 0.1 }), { ideal: true }), 12.64, 0.01);
  near(D.conductivity(D.makeState(1, { nacl: 0.1 })), 10.67, 0.3, 'CRC: 0.1 M NaCl 10.67 mS/cm at 25 °C');
  near(D.conductivity(D.makeState(1, { nacl: 0.01 })), 1.185, 0.03, 'CRC: 0.01 M NaCl 1.185 mS/cm');
  near(D.conductivity(D.makeState(1, { nacl: 1 })), 85.8, 9, 'CRC: 1 M NaCl about 85.8 mS/cm');
  near(D.conductivity(D.makeState(1)) * 1000, 0.055, 0.001, 'µS/cm');
  assert.equal(D.conductivity(D.makeState(0, { nacl: 1 })), 0, 'dry: nothing conducts');
});

test('strong, weak and non-electrolytes: sugar water is dark, vinegar dim, salt water bright; MgSO4 conducts more than NaCl', () => {
  const sugar = D.conductivity(D.makeState(1, { sucrose: 1 }));
  assert.ok(sugar < 0.001); assert.equal(D.bulb(sugar), 0); assert.equal(D.bulbWord(sugar), 'dark');
  assert.equal(D.bulbWord(D.conductivity(D.makeState(1, { ethanol: 1 }))), 'dark');
  const acetic = D.conductivity(D.makeState(1, { acetic: 0.1 })), salt = D.conductivity(D.makeState(1, { nacl: 0.1 }));
  near(acetic, 0.52, 0.05, 'CRC: 0.1 M acetic acid about 0.52 mS/cm');
  assert.ok(acetic < salt / 15, 'far less than salt water');
  near(D.splitOf(0.1, D.KA_ACETIC) / 0.1, 0.0131, 0.0005, 'about 1.3% split');
  assert.equal(D.bulbWord(D.conductivity(D.makeState(1, { acetic: 0.85 }))), 'dim', 'household vinegar');
  assert.equal(D.bulbWord(salt), 'bright');
  assert.ok(D.conductivity(D.makeState(1, { mgso4: 0.1 })) > salt, 'both ions doubly charged');
  assert.deepEqual(['nacl', 'acetic', 'sucrose', 'ethanol'].map(D.electrolyte), ['strong', 'weak', 'non', 'non']);
});

test('drain takes dissolved solute with the water; evaporation and drying out keep every gram of solid', () => {
  const s = D.makeState(1, { nacl: 0.5, sucrose: 0.2 });
  D.drain(s, 0.5);
  near(s.amounts.nacl, 0.25, 1e-12); near(D.concentration(s, 'nacl'), 0.5, 1e-12, 'the same concentration');
  const before = D.grams(s, 'nacl') + D.grams(s, 'sucrose');
  D.evaporate(s, 0.25);
  near(D.concentration(s, 'nacl'), 1.0, 1e-12, 'half the water: twice as strong');
  const g = D.dryOut(s);
  near(g, before, 1e-9, 'the same grams back');
  assert.equal(D.dissolved(s, 'nacl'), 0);
  near(D.solidGrams(s, 'nacl') + D.solidGrams(s, 'sucrose'), before, 1e-9);
  // 500 mL of ocean-strength salt water (0.55 mol/L): about 16.1 g of salt
  const sea = D.makeState(0.5, { nacl: 0.275 });
  near(D.dryOut(sea), 16.07, 0.01);
  // a volatile liquid boils off with the water
  const v = D.makeState(1, { acetic: 0.5, nacl: 0.1 });
  near(D.dryOut(v), 5.844, 1e-9);
  // drain in whole units (the particle screen)
  const z = D.makeState(1, { nacl: 1.0 });
  D.drain(z, 0.3, { unit: 0.2 });
  near(z.amounts.nacl, 0.8, 1e-12);
});

test('the water view: warmer water and stirring speed dissolving; water turns its oxygen to a + ion', () => {
  near(D.dissolveRate('sucrose', 35, 0) / D.dissolveRate('sucrose', 25, 0), 2, 1e-12);
  near(D.dissolveRate('sucrose', 25, 1) / D.dissolveRate('sucrose', 25, 0), 2, 1e-12);
  assert.deepEqual([D.facing(1), D.facing(-1), D.facing(2), D.facing(0)], ['oxygen', 'hydrogen', 'oxygen', 'either']);
});

test('the mystery powders: four different ones from a seed; every test set that names one is real evidence', () => {
  const a = D.mystery(42), b = D.mystery(42);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, 4);
  assert.ok(a.every(x => D.POWDERS.includes(x)));
  const seen = new Set(); for (let i = 0; i < 40; i++) seen.add(D.mystery(i).join());
  assert.ok(seen.size > 5, 'new sets');
  // the results
  assert.deepEqual(D.powderTests('nacl'), { dissolve: 'all', bulb: 'bright', dry: 'cubes', zoom: 'ions11', fizz: 'none' });
  assert.deepEqual(D.powderTests('sucrose').bulb, 'dark');
  assert.deepEqual([D.powderTests('chalk').dissolve, D.powderTests('chalk').fizz], ['little', 'bubbles']);
  assert.equal(D.powderTests('nahco3').fizz, 'bubbles');
  // evidence: all five tests always tell each apart; salt and Epsom salt need more than dissolve + bulb
  for (const p of D.POWDERS) assert.equal(D.evidenceEnough(p, D.TESTS), true, p);
  assert.equal(D.evidenceEnough('nacl', ['dissolve', 'bulb', 'fizz']), false);
  assert.equal(D.evidenceEnough('nacl', ['dry']), true);
  assert.equal(D.evidenceEnough('sucrose', ['bulb']), false, 'chalk is dark too');
  assert.equal(D.evidenceEnough('sucrose', ['bulb', 'dissolve']), true);
  assert.equal(D.evidenceEnough('sucrose', []), false);
});
