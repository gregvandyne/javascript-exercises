// Buoyancy Bay's model (labkit/models/fluids.js) against known cases: a brick's weight, buoyant force and apparent
// weight; an oak crate afloat three quarters under; ice in sea water; the shapes' volumes; the pressure pushes on a box
// adding up to the buoyant force; a bottle hovering; a boat's most cargo and load lines; balloons; motion that settles.
import test from 'node:test';
import assert from 'node:assert/strict';

const F = await import('../../labkit/models/fluids.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not ${b} (±${tol})`);

test('fluids: a 1 L, 2.0 kg brick in fresh water: weight 19.6 N, buoyant 9.8 N, apparent weight 9.8 N', () => {
  const g = F.GRAVITY.earth, V = 1 * F.L, m = 2.0;
  near(F.weight(m, g), 19.6, 1e-9);
  near(F.buoyant(F.FLUIDS.fresh, V, g), 9.8, 1e-9);
  near(F.apparent(m, V, F.FLUIDS.fresh, g), 9.8, 1e-9);
  assert.equal(F.fate(2000, F.FLUIDS.fresh), 'sinks');
});

test('fluids: a 4 L oak crate (0.75 kg/L) floats with 3 L under; ice in sea water is 89.5 % under', () => {
  near(F.restUnder(F.MATERIALS.oak, 4 * F.L, F.FLUIDS.fresh) / F.L, 3, 1e-9);
  near(F.fractionUnder(F.MATERIALS.oak, F.FLUIDS.fresh), 0.75, 1e-12);
  near(F.fractionUnder(F.MATERIALS.ice, F.FLUIDS.sea), 0.8946, 1e-4);
  near(F.fractionUnder(F.MATERIALS.ice, F.FLUIDS.fresh), 0.917, 1e-12);
  assert.equal(F.fate(F.MATERIALS.pine, F.FLUIDS.fresh), 'floats');
  // a waterline for the crate shape: 3/4 of its height
  const c = F.crate(4 * F.L);
  near(F.waterlineFor(c, 3, F.FLUIDS.fresh), 0.75 * c.h, 1e-6);
  assert.equal(F.waterlineFor(c, 5, F.FLUIDS.fresh), null, 'heavier than 4 L of water: it sinks');
});

test('fluids: the shapes\' volumes match their formulas', () => {
  const w = 0.1, h = 0.2, tol = 2e-3;
  const vol = { box: w * w * h, ball: Math.PI * w ** 3 / 6, egg: Math.PI / 6 * w * w * h, tube: Math.PI / 4 * w * w * h, log: Math.PI / 4 * h * h * w, cone: Math.PI / 12 * w * w * h, funnel: Math.PI / 12 * w * w * h };
  for (const [k, v] of Object.entries(vol)) near(F.shape(k, w, h).V / v, 1, tol, k);
  const bowl = F.shape('bowl', w, h);
  near(bowl.V / (2 / 3 * Math.PI * (w / 2) ** 2 * h), 1, tol, 'bowl outer');
  assert.ok(bowl.solid < bowl.V * 0.5, 'the bowl\'s wall is thin');
  // an open bowl fills once its rim goes under
  assert.equal(bowl.under(h + 0.01), bowl.solid);
  near(F.shape('duck', w, h).V, F.shape('duck', w, h).under(h), 1e-12);
  // a cone point-up sits deeper than point-down for the same mass (its wide part is low)
  const m = 0.3 * F.shape('cone', w, h).V * 1000;
  assert.ok(F.waterlineFor(F.shape('cone', w, h), m, 1000) < F.waterlineFor(F.shape('funnel', w, h), m, 1000));
});

test('fluids: whatever the shape, a floating object has the same part of its volume under', () => {
  for (const k of ['box', 'ball', 'egg', 'tube', 'log', 'cone', 'funnel', 'duck']) {
    const s = F.shape(k, 0.12, 0.15), m = 500 * s.solid, d = F.waterlineFor(s, m, 1000);
    near(s.under(d) / s.V, 0.5, 2e-3, k);
  }
});

test('fluids: tipping: a tall thin box tips over, a wide flat box stays upright, a ball can rest any way', () => {
  assert.equal(F.stability(F.shape('box', 0.05, 0.3), 500, 1000).verdict, 'tips');
  assert.equal(F.stability(F.shape('box', 0.3, 0.05), 500, 1000).verdict, 'upright');
  assert.equal(F.stability(F.shape('ball', 0.2, 0.2), 500, 1000).verdict, 'neutral');
  assert.equal(F.stability(F.shape('box', 0.1, 0.1), 2000, 1000), null, 'it sinks');
});

test('fluids: pressure grows with depth: 9.8 kPa more each metre of water; the face pushes add up to ρ V g', () => {
  near(F.pressure(1000, 1, 9.8).gauge, 9800, 1e-9);
  near(F.pressure(1000, 2, 9.8).absolute, 101325 + 19600, 1e-9);
  for (const [top, w, h, rho] of [[0.5, 0.3, 0.3, 1000], [2, 1, 0.5, 1025], [0, 0.2, 0.4, 13550]]) {
    const f = F.faceForces(rho, 9.8, top, w, h);
    near(f.net, F.buoyant(rho, w * w * h, 9.8), 1e-9);
    assert.ok(f.up > f.down);
  }
});

test('fluids: the bottle: empty it floats, full of sand it sinks, about 620 mL of sand hovers; buoyant = weight then', () => {
  assert.equal(F.fate(F.bottle(0, 0).density, 1000), 'floats');
  assert.equal(F.fate(F.bottle(1600, 1).density, 1000), 'sinks');
  const b = F.bottle(1600, 0.62);
  assert.equal(F.fate(b.density, 1000), 'hovers');
  near(F.buoyant(1000, b.V, 9.8) / F.weight(b.m, 9.8), 1, F.HOVER_TOL);
  // the submarine: 10 L of fresh water in its tanks is exactly neutral
  near(F.sub(10, 1000).density, 1000, 1e-9);
  assert.equal(F.fate(F.sub(12, 1000).density, 1000), 'sinks');
});

test('fluids: the medium boat carries 8.65 kg in fresh water and 8.9 kg in sea water; it floods past that', () => {
  const b = F.BOATS.medium;
  near(F.boatVolume(b), 0.01, 1e-9);
  near(F.maxLoad(b, F.FLUIDS.fresh), 8.65, 1e-9);
  near(F.maxLoad(b, F.FLUIDS.sea), 8.9, 1e-9);
  assert.equal(F.boatRest(b, 8.6, 0.00082, 1000).floods, false);
  const over = F.boatRest(b, 8.7, 0.00083, 1000);
  assert.equal(over.floods, true); assert.equal(over.sinks, true);
  // mercury floats even a flooded boat with 2 L of platinum
  assert.equal(F.boatRest(F.BOATS.small, 42.9, 0.002, F.FLUIDS.mercury).floods, false);
  const ll = F.loadLines(b);
  assert.ok(ll.fresh > ll.sea, 'the fresh-water mark is above the sea-water mark');
});

test('fluids: balloons: helium rises, a balloon of air falls, a hot air balloon rises once hot enough for its load', () => {
  near(F.airDensity(20), 1.204, 1e-12);
  assert.equal(F.balloon('helium', 20, 0).verdict, 'rises');
  assert.equal(F.balloon('party', 20, 0).verdict, 'falls');
  assert.equal(F.balloon('hot', 20, 200).verdict, 'falls');
  assert.equal(F.balloon('hot', 84, 200).verdict, 'falls');
  assert.equal(F.balloon('hot', 86, 200).verdict, 'rises');
});

test('fluids: motion: a dropped pine crate settles half under; a brick rests on the floor with contact = apparent weight', () => {
  const c = F.crate(2 * F.L);
  const pine = { m: 1, y: 0.5, v: 0, h: c.h, under: c.under, area: c.w * c.w };
  const env = { rho: 1000, g: 9.8, surface: 0.4, floor: 0 };
  let r;
  for (let i = 0; i < 400; i++) r = F.step(pine, 0.05, env);
  near(env.surface - pine.y, c.h / 2, 1e-3, 'half its height under');
  near(r.net, 0, 1e-2); near(r.speed, 0, 1e-3);
  near(F.restY(pine, env), env.surface - c.h / 2, 1e-6);
  const brick = { m: 2, y: 0.3, v: 0, h: F.crate(F.L).h, under: F.crate(F.L).under, area: 0.01 };
  for (let i = 0; i < 200; i++) r = F.step(brick, 0.05, env);
  near(brick.y, 0, 1e-9); near(r.contact, 9.8, 1e-6);
});

test('fluids: mystery liquids and planets are the same for the same seed', () => {
  assert.equal(F.mysteryLiquid(7), F.mysteryLiquid(7));
  assert.ok(F.MYSTERY_LIQUIDS.includes(F.mysteryLiquid(12345)));
  const g = F.mysteryGravity(3); assert.ok(g >= 5 && g <= 15);
});

test('fluids: the lettered mysteries are real substances with their densities kept out of sight; boats of any volume', () => {
  assert.equal(F.MATERIALS.mysR, 2650); assert.equal(F.FLUIDS.fluidA, 1380);
  assert.ok(F.isMystery('mysY') && F.isMystery('fluidB') && !F.isMystery('pvc'));
  assert.equal(F.fate(F.MATERIALS.pvc, F.FLUIDS.fresh), 'sinks', 'PVC sinks in water');
  assert.equal(F.fate(F.MATERIALS.pvc, F.FLUIDS.honey), 'floats', 'and floats in honey');
  near(F.boatVolume(F.boatOf(10)), F.boatVolume(F.BOATS.medium), 1e-12);
  near(F.boatOf(10).m, F.BOATS.medium.m, 1e-12);
  near(F.boatVolume(F.boatOf(30)) / F.L, 30, 1e-9);
  assert.ok(F.maxLoad(F.boatOf(30), 1000) > F.maxLoad(F.boatOf(5), 1000));
});
