// Dissolve Diner's model (labkit/models/solutions.js): known cases. Molarity of a known solution, saturation with solid
// left over, draining and evaporating, the dropper's stock, units, dilution (C1V1 = C2V2) and solubility against
// temperature, with supersaturation.
import test from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../../labkit/models/solutions.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not ${b} ± ${tol}`);

test('solutions: molarity of known solutions', () => {
  near(S.recipe('copper', 0.5, 0.5).M, 1.0, 1e-9, '0.5 mol in 0.5 L');
  // 58.44 g of table salt (one mole) in 1 L of water is 1.00 mol/L by the water rule
  const salt = S.beaker('salt', 1, 58.44 / S.SOLUTES.salt.mm);
  near(S.molarity(salt, 'water'), 1.0, 1e-3, 'salt');
  // the whole-solution rule divides by a little more: the salt takes up room
  assert.ok(S.molarity(salt, 'solution') < S.molarity(salt, 'water'));
  near(S.solutionL(salt), 1 + 58.44 / 2170, 1e-4, 'salt crystal volume');
  assert.equal(S.molarity(S.beaker('copper', 0, 1), 'water'), null, 'no water, no reading');
});

test('solutions: past the limit the extra stays as crystals and the molarity stops at the limit', () => {
  const b = S.beaker('copper', 1, 2);
  assert.equal(S.saturated(b), true);
  near(S.molarity(b, 'water'), 1.38, 1e-9);
  near(S.solid(b), 0.62, 1e-9);
  near(S.overBy(b), 0.62 / 1.38, 1e-9);
  const under = S.beaker('copper', 1, 1);
  assert.equal(S.saturated(under), false);
  assert.equal(S.solid(under), 0);
  // more solid into a saturated beaker: the reading stays the same
  near(S.molarity(S.addSolid(b, 0.5), 'water'), 1.38, 1e-9);
});

test('solutions: draining never changes the molarity; adding water lowers it; evaporating raises it', () => {
  const b = S.beaker('nickel', 0.8, 0.8);
  const d = S.drain(b, 0.4);
  near(S.molarity(d, 'water'), 1.0, 1e-9, 'drained half');
  near(d.waterL, 0.4, 1e-9);
  near(S.molarity(S.addWater(b, 0.2), 'water'), 0.8, 1e-9);
  // evaporating half of an unsaturated 1 M solution makes it 2 M
  near(S.molarity(S.evaporate(b, 0.4), 'water'), 2.0, 1e-9);
  // draining a saturated beaker leaves the crystals behind
  const sat = S.beaker('permanganate', 1, 1);
  const sd = S.drain(sat, 0.5);
  near(sd.mol, 1 - 0.24, 1e-9);
  near(S.solid(sd), 0.76 - 0.24, 1e-9);
  near(S.molarity(sd, 'water'), 0.48, 1e-9);
  // evaporating a saturated one: still the limit, more crystals
  const se = S.evaporate(sat, 0.5);
  near(S.molarity(se, 'water'), 0.48, 1e-9);
  assert.ok(S.solid(se) > S.solid(sat));
  // the taps stop at the brim, the shaker at seven moles
  assert.equal(S.addWater(b, 5).waterL, 1);
  assert.equal(S.addSolid(b, 100).mol, S.MAX_MOL);
});

test('solutions: the dropper brings stock solution: water and solute together, never past its own strength', () => {
  let b = S.beaker('nickel', 0.5, 0);
  b = S.addStock(b, 0.0556);
  near(S.molarity(b, 'water'), 0.5, 0.002, 'nickel chloride from 5.00 M stock');
  near(b.waterL, 0.5556, 1e-6, 'water came in too');
  for (let i = 0; i < 200; i++) b = S.addStock(b, 0.01);
  assert.ok(S.molarity(b, 'water') < S.SOLUTES.nickel.stock + 1e-9);
  for (const id of Object.keys(S.SOLUTES)) assert.ok(S.SOLUTES[id].stock < S.SOLUTES[id].sol, `${id}: stock below its limit`);
});

test('solutions: units: g/L, percent by mass, ppm, mmol/L', () => {
  near(S.inUnits('salt', 1, 'gL'), 58.443, 1e-9);
  near(S.inUnits('copper', 0.5, 'mmol'), 500, 1e-9);
  // percent of 342.3 g of sucrose in 1 kg of water
  near(S.percentByMass(342.3, 1000), 25.5, 0.05);
  near(S.inUnits('sugar', 1, 'pct'), (100 * 342.296) / (342.296 + 997), 1e-9);
  near(S.inUnits('sugar', 1, 'ppm'), S.inUnits('sugar', 1, 'pct') * 1e4, 1e-6);
  assert.equal(S.inUnits('salt', null, 'gL'), null);
  near(S.massG(S.beaker('salt', 1, 1)), 997 + 58.443, 1e-9);
});

test('solutions: the color deepens with molarity and is nearly opaque at the limit; colorless solutes stay clear', () => {
  const a = S.colorStrength('copper', 0.2), b = S.colorStrength('copper', 1.0);
  assert.ok(a > 0 && b > a);
  near(S.colorStrength('copper', 1.38), 0.95, 0.002);
  assert.equal(S.colorStrength('sugar', 3), 0);
  assert.equal(S.color('sugar', 3).a, 0);
  // the particle window follows concentration, not amount
  assert.equal(S.particlesInCube(1.0), S.particlesInCube(S.molarity(S.drain(S.beaker('copper', 1, 1), 0.5), 'water')));
});

test('solutions: recipes and dilution (C1V1 = C2V2)', () => {
  near(S.litersFor(0.30, 1.5), 0.2, 1e-9);
  near(S.gramsFor('sugar', 0.40, 0.25), 34.2296, 1e-4);
  near(S.molesFor(2, 0.25), 0.5, 1e-9);
  // 0.25 L of 2 M made up to 1 L is 0.50 M
  near(S.dilute(2, 0.25, 1), 0.5, 1e-9);
  near(S.volumeNeeded(2.0, 0.25, 0.1), 0.0125, 1e-9);
  const s = S.serial(1, [[0.01, 0.1], [0.01, 0.1], [0.01, 0.1]]);
  near(s[2], 0.001, 1e-12);
  // the flask: 12.5 mL of 2.0 M then fill a 100 mL flask to the line
  let f = S.pipetteInto(S.flask(0.1), 2.0, 0.0125);
  near(S.flaskM(f), 2.0, 1e-9, 'before the water');
  f = S.fillToLine(f);
  near(S.flaskM(f), 0.25, 1e-9);
  assert.equal(S.pipetteInto(S.flask(0.05), 1, 0.06), null, 'past the line');
  // the Molarity sliders: saturation by the solution's volume
  const r = S.recipe('permanganate', 1, 1);
  assert.equal(r.saturated, true);
  near(r.M, 0.48, 1e-9);
  assert.equal(S.recipe('drink', 1, 0.2).saturated, false, 'drink mix never saturates on the sliders (5 M < 5.96)');
  assert.equal(S.recipe('cobaltChloride', 1, 0.2).saturated, true);
});

test('solutions: solubility against temperature; saturated, unsaturated and supersaturated', () => {
  near(S.curveAt('saltpeter', 20), 31.6, 1e-9);
  near(S.curveAt('saltpeter', 30), (31.6 + 63.9) / 2, 1e-9);
  near(S.curveAt('sugar', 80), 362.1, 1e-9);
  near(S.tempFor('saltpeter', 60), 20 + 20 * (28.4 / 32.3), 1e-9);
  assert.equal(S.tempFor('salt', 50), null, 'salt never gets to 50 g');
  // copper sulfate at 25 °C on the curve agrees with the counter's limit
  near(S.solubilityAt('copper', 25), S.SOLUTES.copper.sol, 0.06);
  near(S.solubilityAt('salt', 25), S.SOLUTES.salt.sol, 0.05);
  // warm it and the crystals dissolve; cool it fast and they come back
  let b = S.warmBeaker('saltpeter', 80, 20);
  assert.equal(S.region(b), 'on');
  near(S.warmSolid(b), 80 - 31.6, 1e-9);
  b = S.setTemp(b, 60, false);
  assert.equal(S.warmSolid(b), 0);
  assert.equal(S.region(b), 'under');
  const fast = S.setTemp(b, 20, false);
  near(S.warmSolid(fast), 80 - 31.6, 1e-9);
  // cool it slowly with no crystal to start on: supersaturated, until a seed crystal
  const slow = S.setTemp(b, 30, true);
  assert.equal(slow.sup, true);
  assert.equal(S.region(slow), 'over');
  assert.equal(S.warmSolid(slow), 0);
  const seeded = S.seed(slow);
  assert.equal(S.region(seeded), 'on');
  near(S.warmSolid(seeded), 80 - S.curveAt('saltpeter', 30), 1e-9);
  // warming a supersaturated one past its line ends it
  assert.equal(S.setTemp(slow, 70, true).sup, false);
});

test('solutions: seeded random and typed numbers', () => {
  const a = S.rng(7), b = S.rng(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.equal(S.parseNum('1.5'), 1.5);
  assert.equal(S.parseNum(' 0,25 '), 0.25);
  assert.equal(S.parseNum('1.50 M'), 1.5);
  assert.equal(S.parseNum('34 g'), 34);
  assert.equal(S.parseNum(''), null);
  assert.equal(S.parseNum('abc'), null);
  assert.equal(S.parseNum('1.2.3'), null);
});
