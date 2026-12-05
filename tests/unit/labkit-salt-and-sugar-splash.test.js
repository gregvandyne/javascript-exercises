// Salt and Sugar Splash (labkit/activities/salt-and-sugar-splash) in real Chromium inside the production game frame: the
// home and About, all four screens and every item in its depth.json (COVERED below lists them, each reached by a test
// here), the keys on each stage, all fourteen challenges (each fails on a wrong state, then passes), honest progress,
// a locked lesson step, and a Chromebook (1366 x 671) and a phone (390 x 844) with nothing cut off and no page scroll.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'salt-and-sugar-splash';
const side = g => g.frame.innerText('.side');
const press = (g, k) => g.frame.click(`.side [data-k="${k}"]`);
const st = g => g.frame.evaluate(() => window.__brbTest.labInst().state());
const setRange = (g, k, v) => g.frame.evaluate(([k, v]) => { const i = document.querySelector(`.side input[data-k="${k}"]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
const tick = (g, ms = 300) => g.p.waitForTimeout(ms);
const checkNow = g => g.frame.click('.side .btn-go');
const fb = g => g.frame.innerText('.feedback');
const done = g => g.until(() => !!document.querySelector('.done'));
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// depth.json's items, in order, each reached by the test named beside it (kept equal to the file)
const COVERED = {
  beaker: [
    'a beaker of water, starting at one liter, marked in liters',          // beaker
    'table salt in a shaker: shake to add',                                // beaker
    'table sugar in a scoop: pour to add',                                 // beaker
    'salt and sugar in the same water',                                    // beaker
    'a tap that pours water in, its flow set by the handle',               // beaker
    'a tap at the bottom that drains, its flow set by the handle',         // beaker
    'a warm lamp that evaporates water',                                   // beaker
    'dry it out completely, and the solid comes back',                     // beaker: saturation, dry, balance
    "a balance that shows the solute's mass is the same before and after", // beaker: saturation, dry, balance
    'crystals left on the bottom past the limit',                          // beaker: saturation, dry, balance
    'take out all the salt, or all the sugar',                             // beaker
    'a bulb tester with two wires to dip in: dark, dim or bright',         // beaker
    'a conductivity meter with a number',                                  // beaker
    'a bar chart of the salt and sugar concentrations in mol/L, values shown or hidden', // beaker
    'a concentration meter for salt and for sugar, in mol/L',              // beaker
    'show or hide the amounts in moles and the volume',                    // beaker
    'the volume as liters of water or liters of solution',                 // beaker (drawn on the stage with Show values)
    'ocean water, sports drink and sweet tea to start from',               // beaker
    '100 mL steps for water in, drained and evaporated',                   // beaker
    'describe the beaker in words',                                        // beaker: saturation, dry, balance
    'start over',                                                          // beaker: saturation, dry, balance (Reset)
  ],
  zoom: [
    'a close look at a tiny drop: particles big enough to see',
    'sodium chloride, calcium chloride, sodium nitrate, sugar and glucose',
    "potassium chloride, magnesium sulfate, sodium sulfate, baking soda, alcohol and vinegar's acid",
    'two compounds in the same drop',
    'a crystal that comes apart into separate charged particles',
    'a sugar crystal that comes apart into whole molecules, never into atoms',
    'a nitrate group that stays together',
    'plus and minus marks, and charge colors to turn on',
    'tap a particle to see its partners from the same formula unit',
    'a bar for each kind of particle in mol/L, numbers shown or hidden',
    'a count of each kind of particle',
    "the periodic table with the compound's elements lit, metals and non-metals marked",
    'the name and formula, and ionic or covalent',
    'for every one formula unit, how many of each particle',
    'add water, drain, or evaporate, and watch the bars',
    'the bulb tester and the conductivity meter, here too',
    'start over',
  ],
  water: [
    'water molecules that move',
    'a 3D water molecule to turn',
    'partial charges on water: slightly plus and slightly minus ends',
    "partial charges on sugar's oxygen and hydrogen groups",
    'highlight the sugar molecules',
    'a 3D sugar molecule, ball and stick or space fill',
    'drag in a salt crystal or a sugar crystal',
    'water pulling charged particles off the crystal, each one wrapped in water turned the right way',
    'sugar molecules pulled apart from each other but staying whole',
    'warmer water: faster molecules, faster dissolving',
    'stir faster or slower',
    'how fast it dissolves, compared with cool still water',
    'pause and step',
    'take out the salt or the sugar',
    'start over',
  ],
  mystery: [
    'four unlabeled white powders, drawn at random',
    'a dissolve test',
    'a bulb test',
    'a dry-it-out test',
    'a close look at the particles',
    'a fizz test with vinegar',
    'a notebook that records each result',
    'name each powder and give the evidence',
    'dissolve, melt or react: three short demos',
  ],
};
test('depth.json: every screen and item is one this test reaches', () => {
  const depth = JSON.parse(fs.readFileSync(`labkit/activities/${SLUG}/depth.json`, 'utf8'));
  assert.deepEqual(depth.screens.map(s => s.id), Object.keys(COVERED));
  for (const s of depth.screens) assert.deepEqual(s.items, COVERED[s.id], s.id);
  assert.ok(depth.leftOut.every(x => x.item && x.why));
});

test('home: four screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Beaker', 'Particles', 'Water', 'Mystery', 'Challenges', 'Topics', 'Sample learning goals', 'Ions and molecules', 'Grades 6-12']) assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the beaker
test('beaker: shaker, scoop, taps by their handles, lamp, steps, the tester and meters, amounts, drinks, take out', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { width: 1366, height: 671, params: { chapter: 'beaker' } });
  let d = await g.inst();
  assert.equal(d.s.waterL, 1);
  assert.match(d.described, /1\.00 liters of water/);
  // salt by the shaker, sugar by the scoop, both in the same water
  await g.click(d.geo.shaker.x, d.geo.shaker.y);
  await g.click(d.geo.scoop.x, d.geo.scoop.y);
  d = await g.inst();
  assert.ok(near(d.s.amounts.nacl, 0.1, 1e-9) && near(d.s.amounts.sucrose, 0.25, 1e-9), 'a shake and a scoop');
  // the tester, dipped from the stage: salt water is bright; the meter has a number
  await g.click(d.geo.tester.x, d.geo.tester.y);
  assert.equal((await g.inst()).dipped, true);
  await tick(g);
  assert.match(await side(g), /The bulb is bright/);
  assert.match(await side(g), /Conductivity meter: \d+\.\d mS\/cm/);
  assert.match(await side(g), /Salt: 0\.10 mol\/L dissolved\. Sugar: 0\.25 mol\/L dissolved/);
  // the tap by its handle, then the drain by its handle
  await g.drag(d.geo.tapKnob.x, d.geo.tapKnob.y, d.geo.tapKnob.x + 300, d.geo.tapKnob.y);
  assert.ok((await g.inst()).flowIn > 0.5, 'the handle opens the tap');
  await g.until(() => window.__brbTest.labInst().state().waterL > 1.05);
  await press(g, 'stop');
  d = await g.inst();
  await g.drag(d.geo.drainKnob.x, d.geo.drainKnob.y, d.geo.drainKnob.x - 300, d.geo.drainKnob.y);
  assert.ok((await g.inst()).flowOut > 0.5, 'the handle opens the drain');
  const before = (await st(g)).waterL;
  await g.until(w => window.__brbTest.labInst().state().waterL < w - 0.05, before);
  await press(g, 'stop');
  // the lamp evaporates water only: the salt stays
  const s0 = await st(g);
  await g.click(d.geo.lamp.x, d.geo.lamp.y);
  assert.equal((await g.inst()).lamp, 0.5);
  await g.until(w => window.__brbTest.labInst().state().waterL < w - 0.005, s0.waterL);
  await press(g, 'stop');
  const s1 = await st(g);
  assert.equal(s1.salt, s0.salt);
  assert.ok(s1.saltM > s0.saltM, 'stronger');
  // the 100 mL steps
  await press(g, 'water-plus'); assert.ok(near((await st(g)).waterL, s1.waterL + 0.1, 1e-9));
  await press(g, 'water-drain'); assert.ok(near((await st(g)).waterL, s1.waterL, 1e-9));
  await press(g, 'water-evap'); assert.ok(near((await st(g)).waterL, s1.waterL - 0.1, 1e-9));
  // the sliders are the same taps
  await setRange(g, 'tap-in', 50); assert.equal((await g.inst()).flowIn, 0.5);
  await press(g, 'stop');
  // amounts in moles and liters
  await press(g, 'values');
  await tick(g);
  assert.match(await g.frame.innerText('[data-out="values"]'), /Salt: 0\.\d\d mol put in, 0\.\d\d mol dissolved\. Sugar: .* Water: \d\.\d\d L/);
  assert.equal(await g.frame.$$eval('[data-out="cbars"] .ss-bar', b => b.map(x => x.dataset.sp).join()), 'nacl,sucrose');
  assert.match(await g.frame.$eval('[data-out="cbars"] [data-sp="sucrose"] .ss-bar-num', x => x.textContent), /^0\.\d\d$/);
  // take out all the salt: sugar water is dark, the meter reads microsiemens
  await press(g, 'salt-out');
  await tick(g);
  assert.match(await side(g), /The bulb is dark/);
  assert.match(await side(g), /µS\/cm/);
  await press(g, 'sugar-out');
  assert.equal((await st(g)).sugar, 0);
  // the concentration meter can be put away
  await press(g, 'conc'); await tick(g);
  assert.equal(await g.frame.$eval('[data-out="conc"]', x => x.hidden), true);
  // ready-made drinks
  for (const [p, salt, sugar] of [['ocean', 0.55, 0], ['sports', 0.02, 0.175], ['tea', 0, 0.26]]) {
    await g.frame.click(`[data-preset="${p}"]`);
    const x = await st(g);
    assert.ok(near(x.salt, salt, 1e-9) && near(x.sugar, sugar, 1e-9) && x.waterL === 1, p);
  }
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('beaker: saturation, dry it out, the balance keeps every gram, describe, Reset', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'beaker' } });
  await g.frame.click('[data-preset="ocean"]');
  await g.frame.focus('.stage canvas');
  for (let i = 0; i < 20; i++) await g.p.keyboard.press('s');
  for (let i = 0; i < 6; i++) await press(g, 'water-evap');
  let d = await g.inst();
  assert.ok(near(d.s.amounts.nacl, 2.55, 1e-9));
  await tick(g);
  assert.match(await side(g), /Saturated with salt/);
  const x = await st(g);
  assert.ok(x.solidG > 1, 'crystals on the bottom');
  // dry it out: the balance shows every gram put in
  await press(g, 'dry');
  await g.until(() => window.__brbTest.labInst().state().waterL === 0);
  const y = await st(g);
  assert.ok(near(y.solidG, y.putG, 1e-6), `${y.solidG} g back of ${y.putG} g`);
  await tick(g);
  assert.match(await side(g), new RegExp(`put in: ${y.putG.toFixed(1)} g\\. Solid on the bottom \\(the balance\\): ${y.putG.toFixed(1)} g`));
  await press(g, 'describe');
  assert.match(await g.frame.innerText('[data-out="said"]'), /Dried out/);
  // Reset: the screen as it opened
  await g.frame.click('[data-k="reset"]');
  d = await g.inst();
  assert.deepEqual([d.s.waterL, Object.keys(d.s.amounts).length], [1, 0]);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('beaker keys: S, P, arrows for the taps, L, T, D and 0', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'beaker' } });
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('s'); await g.p.keyboard.press('p');
  let d = await g.inst();
  assert.ok(near(d.s.amounts.nacl, 0.1, 1e-9) && near(d.s.amounts.sucrose, 0.25, 1e-9));
  await g.p.keyboard.press('ArrowUp'); await g.p.keyboard.press('ArrowRight'); await g.p.keyboard.press('l'); await g.p.keyboard.press('t');
  d = await g.inst();
  assert.deepEqual([d.flowIn, d.flowOut, d.lamp, d.dipped], [0.25, 0.25, 0.5, true]);
  await g.p.keyboard.press('0');
  d = await g.inst();
  assert.deepEqual([d.flowIn, d.flowOut, d.lamp], [0, 0, 0]);
  await g.p.keyboard.press('d');
  assert.equal((await g.inst()).drying, true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the particles
const SHELF = ['nacl', 'cacl2', 'nano3', 'sucrose', 'glucose', 'kcl', 'mgso4', 'na2so4', 'nahco3', 'ethanol', 'acetic'];
const PER = { nacl: 2, cacl2: 3, nano3: 2, sucrose: 1, glucose: 1, kcl: 2, mgso4: 2, na2so4: 3, nahco3: 2, ethanol: 1, acetic: 1 };
test('particles: eleven compounds, each in its ratio; charges, partners, bars, counts, table, water, tester', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { width: 1366, height: 671, params: { chapter: 'zoom' } });
  let total = 0;
  for (const id of SHELF) {
    await g.frame.click(`[data-c="${id}"]`);
    await press(g, 'add1');
    total += PER[id];
    const x = await st(g);
    assert.equal(x.units[id], 1, id);
    assert.equal(Object.values(x.counts).reduce((a, b) => a + b, 0), total, `${id}: ${PER[id]} particles`);
  }
  let x = await st(g);
  assert.ok(x.species['NO3-'] > 0 && !('N' in x.species), 'nitrate stays together');
  assert.ok(near(x.species['Cl-'], 0.2 + 0.4 + 0.2, 1e-9), 'chloride from NaCl, CaCl2 and KCl adds up');
  assert.equal(x.counts.sucrose, 1, 'sugar: one whole molecule');
  // the particles are drawn big enough to see, and tapping one shows its partners
  let d = await g.inst();
  assert.ok(d.geo.r >= 5);
  assert.equal(d.particles.length, total);
  await tick(g, 500);
  d = await g.inst();
  const ca = d.particles.find(p => p.sp === 'Ca2+');
  await g.click(ca.xy[0], ca.xy[1]);
  d = await g.inst();
  assert.equal(d.selectedUnit, 'cacl2:0');
  assert.match(await g.frame.innerText('[data-out="picked"]'), /Ca²⁺ from Calcium chloride\. Its partners from the same formula unit: Cl⁻, Cl⁻/);
  // N picks the next particle from the keyboard
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('n');
  assert.notEqual((await g.inst()).selected, d.selected);
  // charges and charge colors
  await press(g, 'charges'); await press(g, 'charge-colors');
  d = await g.inst();
  assert.deepEqual([d.charges, d.chargeColors], [false, true]);
  // the bars and their numbers, the counts
  const bars = await g.frame.$$eval('.ss-bar', b => b.map(x => [x.dataset.sp, x.querySelector('.ss-bar-num').textContent]));
  assert.equal(bars.length, Object.keys(x.species).length);
  assert.deepEqual(bars.find(b => b[0] === 'Cl-'), ['Cl-', '0.80']);
  await press(g, 'numbers'); await tick(g);
  assert.ok((await g.frame.$$eval('.ss-bar-num', b => b.map(x => x.textContent))).every(s => s === ''), 'numbers hidden');
  assert.match(await side(g), /Free in the water: .*4 Cl⁻/);
  // the chosen compound's name, formula, kind, ratio and its elements on the periodic table
  await g.frame.click('[data-c="cacl2"]'); await tick(g);
  assert.match(await g.frame.innerText('[data-out="info"]'), /Calcium chloride, CaCl₂: ionic/);
  assert.match(await g.frame.innerText('[data-out="ratio"]'), /For every 1 CaCl₂: 1 Ca²⁺ and 2 Cl⁻ \(3 particles\)/);
  assert.deepEqual(await g.frame.$$eval('.ss-cell.on', c => c.map(x => x.dataset.el).sort()), ['Ca', 'Cl']);
  assert.match(await g.frame.innerText('[data-out="metals"]'), /Ca \(metal\), Cl \(non-metal\)/);
  assert.equal(await g.frame.$eval('.ss-cell[data-el="Ca"]', c => c.classList.contains('metal')), true);
  await g.frame.click('[data-c="sucrose"]'); await tick(g);
  assert.match(await g.frame.innerText('[data-out="info"]'), /covalent .*whole molecules, never into atoms/);
  // water in, drained, evaporated: the bars follow
  await press(g, 'numbers');
  await press(g, 'w-add'); x = await st(g);
  assert.ok(near(x.waterL, 1.25, 1e-9) && near(x.species['Cl-'], 0.8 / 1.25, 1e-9));
  await press(g, 'w-evap'); await press(g, 'w-evap'); x = await st(g);
  assert.ok(near(x.waterL, 0.75, 1e-9));
  await press(g, 'w-drain'); x = await st(g);
  assert.ok(near(x.waterL, 0.5, 1e-9));
  // the tester and meter here too
  assert.match(await side(g), /The bulb is bright/);
  assert.match(await side(g), /Conductivity meter: \d+/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('particles: past the limit a crystal stays; ionic crystals split into ions, sugar into whole molecules; keys; Reset', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'zoom' } });
  await g.frame.click('[data-c="nahco3"]');
  await g.frame.focus('.stage canvas');
  for (let i = 0; i < 2; i++) await g.p.keyboard.press('Shift+A');
  let d = await g.inst();
  assert.deepEqual(d.crystals.map(c => [c.id, c.units]), [['nahco3', 4]], 'baking soda: 6 dissolve in a liter of this drop, 4 stay');
  assert.match(d.described, /4 formula units of Baking soda not dissolved/);
  for (let i = 0; i < 3; i++) await g.p.keyboard.press('w');
  d = await g.inst();
  assert.deepEqual(d.crystals, [], 'more water dissolves it');
  assert.ok(d.particles.every(p => ['Na+', 'HCO3-'].includes(p.sp)));
  await g.p.keyboard.press('x');
  await g.frame.click('[data-c="sucrose"]');
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('a');
  await g.until(() => window.__brbTest.labInst().debug().particles.length === 1);
  d = await g.inst();
  assert.deepEqual(d.particles.map(p => p.sp), ['sucrose']);
  await g.p.keyboard.press('d'); await g.p.keyboard.press('e');
  assert.ok(near((await st(g)).waterL, 1.25, 1e-9));
  await g.frame.click('[data-k="reset"]');
  d = await g.inst();
  assert.deepEqual([d.s.waterL, Object.keys(d.s.amounts).length, d.pick], [1, 0, 'nacl']);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the water
test('water: molecules move, the 3D molecule turns, crystals dragged in and pulled apart, hydration, warmth, stirring, pause', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { width: 1366, height: 671, params: { chapter: 'water' } });
  await tick(g, 400);
  let d = await g.inst();
  assert.ok(d.waters >= 28, 'water molecules');
  assert.equal(d.partialW, true);
  // the 3D molecule: arrow keys turn it
  const yaw = d.yaw;
  await g.frame.focus('[data-k="mol3d"]');
  await g.p.keyboard.press('ArrowRight'); await g.p.keyboard.press('ArrowRight');
  d = await g.inst();
  assert.equal(d.spin, false);
  assert.ok(Math.abs(d.yaw - yaw) > 0.3, 'turned');
  // drag a salt crystal in from its bin; drop a sugar crystal in by the button
  const b = d.bins.salt;
  await g.drag(b.x + b.w / 2, b.y + b.h / 2, d.area.x + d.area.w * 0.3, d.area.y + d.area.h * 0.55);
  d = await g.inst();
  assert.equal(d.ions.filter(p => p.kind === 'salt').length, 16, 'a 4 by 4 salt crystal');
  await press(g, 'sugar-crystal');
  await g.until(() => window.__brbTest.labInst().debug().ions.some(p => p.kind === 'sugar'));
  // the speed: 1x, then warmer and stirred
  assert.equal((await st(g)).factor, 1);
  await setRange(g, 'stir', 1);
  assert.equal((await st(g)).factor, 2);
  await setRange(g, 'temp', 95);
  assert.equal((await st(g)).factor, 2 * 2 ** 7);
  await tick(g);
  assert.match(await side(g), /Dissolving speed: 256\.0×/);
  assert.match(await side(g), /also hold more sugar/);
  // pulled apart: each ion wrapped in water turned the right way; sugar molecules free and whole
  await g.until(() => { const x = window.__brbTest.labInst().debug().ions; return x.some(p => p.sp === 'Na+' && !p.crystal && p.shell) && x.some(p => p.sp === 'Cl-' && !p.crystal && p.shell) && x.some(p => p.sp === 'sucrose' && !p.crystal); });
  d = await g.inst();
  const na = d.ions.find(p => p.sp === 'Na+' && !p.crystal && p.shell), cl = d.ions.find(p => p.sp === 'Cl-' && !p.crystal && p.shell);
  assert.ok(na.facing.every(f => f === 'oxygen'), 'oxygen toward sodium');
  assert.ok(cl.facing.every(f => f === 'hydrogen'), 'hydrogen toward chloride');
  assert.ok(d.ions.filter(p => p.kind === 'sugar').every(p => p.sp === 'sucrose'), 'sugar stays whole');
  // partial charges on sugar, off on water
  await press(g, 'partial-sugar'); await press(g, 'partial-water'); await press(g, 'highlight');
  d = await g.inst();
  assert.deepEqual([d.partialS, d.partialW, d.highlight], [true, false, true]);
  // the 3D sugar: 12 carbons and 11 oxygens (and the OH hydrogens), ball and stick or space fill
  await g.frame.click('[data-mol="sugar"]'); await g.frame.click('[data-style="fill"]');
  d = await g.inst();
  assert.deepEqual([d.mol3d, d.style3d], ['sugar', 'fill']);
  assert.deepEqual([(d.sugarAtoms.match(/C/g) || []).length, (d.sugarAtoms.match(/O/g) || []).length], [12, 11]);
  assert.match(await g.frame.getAttribute('[data-k="mol3d"]', 'aria-label'), /table sugar molecule/);
  // pause and step
  await press(g, 'pause');
  const p0 = (await g.inst()).ions.filter(p => !p.crystal).map(p => [p.x, p.y]);
  await tick(g, 300);
  assert.deepEqual((await g.inst()).ions.filter(p => !p.crystal).map(p => [p.x, p.y]), p0, 'paused');
  await press(g, 'step'); await tick(g, 500);
  assert.notDeepEqual((await g.inst()).ions.filter(p => !p.crystal).map(p => [p.x, p.y]), p0, 'a step moves them');
  assert.equal((await st(g)).paused, true);
  // take them out
  await press(g, 'salt-out'); await press(g, 'sugar-out');
  d = await g.inst();
  assert.deepEqual([d.ions.length, d.bound], [0, 0]);
  await press(g, 'describe');
  assert.match(await g.frame.innerText('[data-out="said"]'), /95 °C/);
  // Reset
  await g.frame.click('[data-k="reset"]');
  assert.deepEqual([(await st(g)).temp, (await st(g)).stir], [25, 0]);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('water keys: S and U drop crystals, arrows warm and stir, Space pauses', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'water' } });
  await tick(g, 200);
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('s'); await g.p.keyboard.press('u');
  await g.p.keyboard.press('ArrowUp'); await g.p.keyboard.press('ArrowRight'); await g.p.keyboard.press(' ');
  const x = await st(g);
  assert.ok(x.saltLeft + x.saltFree === 16 && x.sugarLeft + x.sugarFree === 9);
  assert.deepEqual([x.temp, x.stir, x.paused], [30, 1, true]);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the mystery
const TESTS = ['dissolve', 'bulb', 'dry', 'zoom', 'fizz'];
test('mystery: four powders, five tests, the notebook, names with evidence, the three demos', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'mystery' } });
  let d = await g.inst();
  assert.equal(new Set(d.set).size, 4);
  // pick B on the stage, then a test by its button
  await g.click(d.jars[1].x, d.jars[1].y);
  assert.equal((await g.inst()).chosen, 1);
  await g.frame.click('[data-test="bulb"]');
  assert.match(await g.frame.innerText('[data-out="result"]'), /Powder B, Bulb test: the bulb (is bright|stays dark)/);
  // names right, but no evidence for A yet
  for (let i = 0; i < 4; i++) await g.frame.selectOption(`select[data-name="${'ABCD'[i]}"]`, d.set[i]);
  await press(g, 'check-names');
  assert.match(await g.frame.innerText('[data-out="verdict"]'), /does not prove powder A/);
  // a wrong name
  await g.frame.selectOption('select[data-name="A"]', d.set[1]);
  await press(g, 'check-names');
  assert.match(await g.frame.innerText('[data-out="verdict"]'), /Look again at powder A/);
  await g.frame.selectOption('select[data-name="A"]', d.set[0]);
  // every test on every powder from the keys: the notebook fills in
  await g.frame.focus('.stage canvas');
  for (const L of 'abcd') { await g.p.keyboard.press(L); for (let k = 1; k <= 5; k++) await g.p.keyboard.press(String(k)); }
  d = await g.inst();
  assert.ok(d.run.every(r => r.length === 5));
  const cells = await g.frame.$$eval('.ss-book tbody td', c => c.map(x => x.textContent));
  assert.equal(cells.length, 20); assert.ok(cells.every(Boolean), 'all twenty filled');
  await press(g, 'check-names');
  assert.match(await g.frame.innerText('[data-out="verdict"]'), /All four named/);
  // dissolve, melt or react
  for (const k of ['dissolve', 'melt', 'react']) { await g.frame.click(`[data-demo="${k}"]`); assert.equal((await g.inst()).demo, k); }
  assert.match(await g.frame.innerText('[data-out="demo"]'), /carbon dioxide/);
  await press(g, 'new-set');
  assert.ok((await g.inst()).run.every(r => !r.length));
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the challenges
const level = (n, o = {}) => open(SLUG, { ...o, params: { chapter: 'challenge', level: n, ...(o.params || {}) } });
const answer = (g, key, text) => g.frame.evaluate(([key, text]) => {
  const w = document.querySelector(`.side .ss-field[data-ask="${key}"]`);
  [...w.querySelectorAll('button')].find(b => b.textContent.trim() === text).click();
}, [key, text]);

test('challenges 1-4: light the bulb, sweet and dark, count the pieces, ionic or covalent', { skip, timeout: 90_000 }, async () => {
  let g = await level(1);
  await checkNow(g); assert.match(await fb(g), /Add something/);
  await g.frame.click('[data-c="sucrose"]'); await press(g, 'add1');
  await checkNow(g); assert.match(await fb(g), /Still dark/);
  await g.frame.click('[data-c="kcl"]'); await press(g, 'add1');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(2);
  await press(g, 'shake');
  await checkNow(g); assert.match(await fb(g), /glowing/);
  await press(g, 'salt-out');
  for (let i = 0; i < 3; i++) await press(g, 'pour');
  await checkNow(g); assert.match(await fb(g), /0\.75 mol\/L/);
  await press(g, 'pour');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(3);
  const n = (await st(g)).units.cacl2;
  assert.ok(n >= 2 && n <= 4);
  assert.equal((await g.inst()).locked, true);
  const boxes = await g.frame.$$('.ss-ans');
  await boxes[0].fill(String(n)); await boxes[1].fill(String(2 * n));
  await checkNow(g); assert.match(await fb(g), /counts formula units/);
  await boxes[0].fill(String(3 * n)); await boxes[1].fill(String(4 * n));
  await checkNow(g); assert.match(await fb(g), /nitrate group stays together/);
  await boxes[1].fill(String(2 * n));
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(4);
  const keys = await g.frame.$$eval('.side .ss-field[data-ask]', w => w.map(x => x.dataset.ask));
  assert.equal(keys.length, 6);
  const ionic = ['nacl', 'cacl2', 'nano3', 'kcl', 'mgso4', 'na2so4', 'nahco3'];
  for (const k of keys) await answer(g, k, ionic.includes(k) === (k === keys[0]) ? 'Covalent' : 'Ionic');
  await checkNow(g); assert.match(await fb(g), /Look again at/);
  for (const k of keys) await answer(g, k, ionic.includes(k) ? 'Ionic' : 'Covalent');
  await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges 5-8: halve it, twice as strong, get it back, same glow', { skip, timeout: 90_000 }, async () => {
  let g = await level(5);
  for (let i = 0; i < 4; i++) await press(g, 'water-plus');
  await checkNow(g); assert.match(await fb(g), /0\.44 mol\/L/);
  await press(g, 'water-plus');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(6);
  for (let i = 0; i < 3; i++) await press(g, 'water-evap');
  await checkNow(g); assert.match(await fb(g), /0\.71 mol\/L/);
  await press(g, 'water-evap'); await press(g, 'water-evap');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(7);
  await g.frame.fill('.ss-ans', '16.1');
  await checkNow(g); assert.match(await fb(g), /still water/);
  await press(g, 'dry');
  await g.until(() => window.__brbTest.labInst().state().waterL === 0);
  await g.frame.fill('.ss-ans', '15');
  await checkNow(g); assert.match(await fb(g), /Read the balance/);
  await g.frame.fill('.ss-ans', '16.1');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(8);
  assert.match(await g.frame.innerText('.goal'), /about 36\.6 mS\/cm/);
  await press(g, 'add1'); await press(g, 'add1');
  await checkNow(g); assert.match(await fb(g), /too much/);
  await press(g, 'take-out'); await press(g, 'add1');
  await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges 9-11: which way water turns, faster not more, read the bars', { skip, timeout: 90_000 }, async () => {
  let g = await level(9);
  await g.until(() => !!window.__brbTest.labInst().state().puzzle);
  let p = (await st(g)).puzzle;
  assert.deepEqual(p.map(x => x.ion), ['Na+', 'Na+', 'Na+', 'Cl-', 'Cl-', 'Cl-']);
  await checkNow(g); assert.match(await fb(g), /Look at molecule/);
  await g.frame.focus('.stage canvas');
  for (let i = 0; i < 6; i++) if (p[i].oxygenIn !== (p[i].ion === 'Na+')) await g.p.keyboard.press(String(i + 1));
  // one by the pointer too: flip molecule 1 twice
  const m = (await g.inst()).puzzle[0];
  await g.click(m.x, m.y); await g.click(m.x, m.y);
  p = (await st(g)).puzzle;
  assert.ok(p.every(x => x.oxygenIn === (x.ion === 'Na+')));
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(10);
  await g.until(() => window.__brbTest.labInst().debug().ions.some(x => x.kind === 'sugar'));
  await setRange(g, 'temp', 35);
  await checkNow(g); assert.match(await fb(g), /Keep it at 25/);
  await setRange(g, 'temp', 25);
  await checkNow(g); assert.match(await fb(g), /1\.0×/);
  await setRange(g, 'stir', 1);
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(11);
  const d = await g.inst();
  const id = Object.keys(d.s.amounts)[0];
  assert.equal(d.hideName, true);
  assert.match(await g.frame.innerText('[data-out="info"]'), /mystery compound/);
  assert.equal(await g.frame.$$eval('.ss-cell.on', c => c.length), 0, 'the table gives nothing away');
  const POOL = ['na2so4', 'cacl2', 'kcl', 'nano3', 'mgso4', 'nahco3'];
  const btns = await g.frame.$$('.side .ss-field[data-ask="which"] button');
  await btns[(POOL.indexOf(id) + 1) % POOL.length].click();
  await checkNow(g); assert.match(await fb(g), /Not that one/);
  await btns[POOL.indexOf(id)].click();
  await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges 12-14: strong or weak, shared chloride, mystery powders', { skip, timeout: 90_000 }, async () => {
  let g = await level(12);
  await answer(g, 'nacl', 'Strong'); await answer(g, 'acetic', 'Strong'); await answer(g, 'ethanol', 'Non-electrolyte');
  await checkNow(g); assert.match(await fb(g), /Test Vinegar’s acid again/);
  await answer(g, 'acetic', 'Weak');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(13);
  await g.frame.focus('.stage canvas');
  for (let i = 0; i < 4; i++) await g.p.keyboard.press('a');
  await g.frame.click('[data-c="cacl2"]');
  for (let i = 0; i < 3; i++) await press(g, 'add1');
  await checkNow(g); assert.match(await fb(g), /Sodium is 0\.80/);
  for (let i = 0; i < 4; i++) await press(g, 'w-add');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await level(14);
  const set = (await g.inst()).set;
  assert.equal(await g.frame.$$eval('[data-k="check-names"]', b => b.length), 0, 'the challenge has the shell’s Check');
  for (let i = 0; i < 4; i++) await g.frame.selectOption(`select[data-name="${'ABCD'[i]}"]`, set[i]);
  await checkNow(g); assert.match(await fb(g), /does not prove/);
  for (let i = 0; i < 4; i++) { await g.frame.click(`[data-p="${'ABCD'[i]}"]`); for (const k of TESTS) await g.frame.click(`[data-test="${k}"]`); }
  await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Guided passes by itself the moment the goal is met', { skip, timeout: 60_000 }, async () => {
  const g = await level(1, { save: { 'lab.help': 'guided' } });
  assert.equal(await g.frame.$eval('.side .btn-go', b => b.hidden), true);
  await press(g, 'add1');
  await done(g);
  assert.equal((await g.state()).stars.glow, 2);
  await g.ctx.close();
});

// The pilot's lessons (plan 5a): progress counts challenges passed; a step locked to one challenge is 1 of 1.
test('progress: one challenge is 1 of 14 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 60_000 }, async () => {
  const pass1 = async g => { await press(g, 'add1'); await checkNow(g); await done(g); };
  const free = await level(1);
  await pass1(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 14, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  await free.ctx.close();
  const one = await level(1, { params: { lock: 1 } });
  assert.equal(await one.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true, 'no Home');
  await pass1(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.equal(await one.frame.$$eval('.done button', b => b.filter(x => /Next/.test(x.textContent)).length), 0);
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});

// ------------------------------------------------------------------------------------------------ it fits
const fits = g => g.frame.evaluate(() => {
  const se = document.scrollingElement, sd = document.querySelector('.side');
  const cv = document.querySelector('.stage canvas').getBoundingClientRect();
  return { page: se.scrollHeight <= se.clientHeight + 1 && se.scrollWidth <= se.clientWidth + 1, side: !sd || sd.scrollWidth <= sd.clientWidth + 1, stage: cv.width > 200 && cv.height > 200 };
});
test('a Chromebook (1366 x 671) and a phone (390 x 844): every screen and a challenge on each fits, nothing cut off', { skip, timeout: 90_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (const params of [{ chapter: 'beaker' }, { chapter: 'zoom' }, { chapter: 'water' }, { chapter: 'mystery' }, { chapter: 'challenge', level: 3 }, { chapter: 'challenge', level: 9 }]) {
      const g = await open(SLUG, { width, height, params });
      await tick(g, 250);
      const f = await fits(g), d = await g.inst(), tag = `${JSON.stringify(params)} at ${width}`;
      assert.deepEqual(f, { page: true, side: true, stage: true }, tag);
      if (d.screen === 'beaker') {
        assert.ok(d.geo.bottom + 30 <= d.geo.h && d.geo.meter.x + d.geo.meter.w <= d.geo.w && d.geo.tester.x > 0 && d.geo.shaker.y > 20, `the beaker's parts on the stage, ${tag}`);
      }
      if (d.screen === 'zoom') assert.ok(d.geo.box.y + d.geo.box.h <= (await g.frame.evaluate(() => document.querySelector('.stage canvas').clientHeight)), tag);
      if (d.screen === 'water' && d.bins) assert.ok(d.bins.sugar.x + d.bins.sugar.w <= width && d.bins.salt.x >= 0, tag);
      if (d.screen === 'mystery') assert.ok(d.jars.every(j => j.x > 0 && j.x < width), tag);
      assert.deepEqual(g.errors, [], tag);
      await g.ctx.close();
    }
  }
});

test('dark theme and reduced motion: every screen opens without errors', { skip, timeout: 60_000 }, async () => {
  for (const chapter of ['beaker', 'zoom', 'water', 'mystery']) {
    const g = await open(SLUG, { theme: 'dark', reduce: true, params: { chapter } });
    await tick(g, 200);
    if (chapter === 'zoom') { await press(g, 'add5'); assert.equal((await g.inst()).particles.length, 10); }
    if (chapter === 'water') { await press(g, 'salt-crystal'); await setRange(g, 'temp', 95); await g.until(() => window.__brbTest.labInst().state().saltFree > 0); }
    assert.deepEqual(g.errors, [], chapter);
    await g.ctx.close();
  }
});
