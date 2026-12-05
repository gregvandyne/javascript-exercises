// Density Dock (labkit/activities/density-dock; docs/plans/lab-parity/density-dock.md) in real Chromium inside the
// production game frame: the home and About, all six screens and every item in its depth.json (crates, the linked
// sliders, the test tank, the dock scale, the ruler, cut in half, hold under, the density line and water's mark, units;
// the matched sets; the graph and its table; the layers, things dropped in and salt; the particles; customs with its sets,
// set code, overflow cup, log and table), the keys, all sixteen challenges (a wrong state fails, the right one passes),
// honest progress, a lesson locked to one challenge, and every screen and challenge on a Chromebook and a phone.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'density-dock';
const side = g => g.frame.innerText('.side');
const press = (g, k) => g.frame.click(`.side [data-k="${k}"]`);
const slide = (g, k, v) => g.frame.evaluate(([k, v]) => { const i = document.querySelector(`.side input[data-k="${k}"]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
const pick = (g, sel, v) => g.frame.selectOption(`.side ${sel}`, v);
const segBtn = (g, text) => g.frame.click(`.side .seg button:text-is("${text}")`);
const tick = (g, k, on) => g.frame.evaluate(([k, on]) => { const i = document.querySelector(`.side input[data-k="${k}"]`); if (i.checked !== on) i.click(); }, [k, on]);
const call = (g, fn, ...args) => g.frame.evaluate(([fn, args]) => { const i = window.__brbTest.labInst(); return new Function('i', 'args', `return (${fn})(i, ...args)`)(i, args); }, [fn.toString(), args]);
const crateOf = (d, id) => d.crates.find(c => c.id === id);
const checkNow = g => g.frame.click('.side .btn-go');
const fb = g => g.frame.innerText('.feedback');
const done = g => g.until(() => !!document.querySelector('.done'));
const answer = async (g, key, v) => { await g.frame.fill(`.side .dd-ans[data-ask="${key}"]`, String(v)); await g.frame.press(`.side .dd-ans[data-ask="${key}"]`, 'Enter'); };
const choose = (g, key, text) => g.frame.click(`.side .dd-field[data-ask="${key}"] button:text-is("${text}")`);
const DEPTH = JSON.parse(fs.readFileSync(new URL('../../labkit/activities/density-dock/depth.json', import.meta.url), 'utf8'));
const reached = new Set();
const reach = (screen, ...items) => items.forEach(i => { assert.ok(DEPTH.screens.find(s => s.id === screen).items.includes(i), `${screen}: "${i}" is a depth item`); reached.add(screen + ': ' + i); });

test('home: six screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Pier', 'Sets', 'Graph', 'Layers', 'Zoom', 'Customs', 'Challenges', 'Topics', 'Sample learning goals', 'Floating and sinking in water', 'Grades 5-8']) assert.ok(text.includes(s), s);
  assert.doesNotMatch(text, /\bgame\b/i);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Pier: drag a crate into the tank and onto the scale; the linked sliders; your own material; two crates; units', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'the-pier' } });
  let d = await g.inst();
  assert.deepEqual(d.crates.map(c => [c.id, c.mat, c.where]), [['A', 'pine', 'dock']]);
  assert.match(await side(g), /Crate A: Pine, 2\.00 kg, 4\.00 L, 0\.50 kg\/L, on the dock/);
  // drag it into the tank: pine floats, and pushes aside only its own 2 kg of water
  let a = crateOf(d, 'A');
  await g.drag(a.rect.x + a.rect.w / 2, a.rect.y + a.rect.h / 2, d.geo.tank.x + d.geo.tank.w / 2, d.geo.tank.top + d.geo.tank.h * 0.4);
  d = await g.inst();
  assert.equal(crateOf(d, 'A').where, 'tank'); assert.equal(crateOf(d, 'A').state, 'floats');
  assert.ok(Math.abs(d.level - 52) < 1e-9);
  assert.match(await side(g), /Water level: 52\.00 L/);
  assert.match(await g.frame.innerText('.live'), /floats\. The water rose from 50\.00 L to 52\.00 L/);
  // brick: the mass follows the volume (8 kg) and it sinks: the full 4 L pushed aside
  await pick(g, 'select[data-k="material"]', 'brick');
  d = await g.inst();
  assert.ok(Math.abs(crateOf(d, 'A').m - 8) < 1e-9); assert.equal(crateOf(d, 'A').state, 'sinks'); assert.ok(Math.abs(d.level - 54) < 1e-9);
  // change the mass of a real material: the volume follows, the density stays
  await slide(g, 'mass', 4);
  d = await g.inst();
  assert.ok(Math.abs(crateOf(d, 'A').V - 2) < 1e-9 && Math.abs(crateOf(d, 'A').rho - 2) < 1e-9);
  assert.match(await side(g), /change the mass and the volume follows/);
  // drag it out of the tank onto the scale: 4.00 kg, the water back to 50 L
  a = crateOf(d, 'A');
  await g.drag(a.rect.x + a.rect.w / 2, a.rect.y + a.rect.h / 2, d.geo.scale.x + d.geo.scale.w / 2, d.geo.scale.top - 20);
  d = await g.inst();
  assert.equal(d.scale, 'A'); assert.equal(d.level, 50);
  assert.match(await side(g), /Crate A is on the scale: 4\.00 kg/);
  // your own material: mass and volume each alone, so the density changes
  await pick(g, 'select[data-k="material"]', 'own');
  await slide(g, 'mass', 9);
  d = await g.inst();
  assert.ok(Math.abs(crateOf(d, 'A').V - 2) < 1e-9 && Math.abs(crateOf(d, 'A').rho - 4.5) < 1e-9, 'own: the volume stays');
  assert.match(await side(g), /change on their own/);
  // the density line: past 3 kg/L it shows the 0 to 5 range, with titanium named to match; gold takes it to 0 to 22
  assert.equal(d.range, 'mid');
  await segBtn(g, '0 to 3');
  assert.equal((await g.inst()).range, 'low');
  // two crates, each its own material; the chooser
  await segBtn(g, 'Two crates');
  d = await g.inst();
  assert.deepEqual(d.crates.map(c => [c.id, c.mat]), [['A', 'own'], ['B', 'aluminum']]);
  await segBtn(g, 'Crate B');
  assert.equal((await g.inst()).sel, 1);
  await press(g, 'to-tank');
  d = await g.inst();
  assert.equal(crateOf(d, 'B').state, 'sinks'); assert.ok(Math.abs(d.level - 52) < 1e-9);
  // units: g, mL and kg/m³
  await segBtn(g, 'g'); await segBtn(g, 'mL'); await segBtn(g, 'kg/m³');
  const text = await side(g);
  assert.match(text, /Crate B: Aluminum, 5400 g, 2000 mL, 2700 kg\/m³/);
  assert.match(text, /Water level: 52000 mL/);
  assert.match(text, /1 mL = 1 cm³/);
  await segBtn(g, 'cm³'); await segBtn(g, 'dm³');
  assert.match(await side(g), /2\.00 dm³/);
  assert.deepEqual((await g.inst()).units, { m: 'g', V: 'dm3', rho: 'kgm3' });
  assert.deepEqual(g.errors, []);
  assert.equal(await g.noSideScroll(), true);
  reach('the-pier', 'one crate or two crates', 'a material for each crate: cork, foam, pine, oak, ice, candle wax, rubber, plastic, brick, glass, aluminum, iron, copper, silver, lead and gold, or your own',
    'a mass slider and a volume slider', 'for a real material, change the mass and the volume follows; your own material changes each alone', 'drop a crate in the test tank: it floats or sinks',
    "the tank's water level in liters, to read the volume pushed aside", 'drag crates in and out of the tank, by pointer or keys', 'the dock scale', 'units: kg and g; liters, mL or cm3; kg/L, g/cm3 or kg/m3');
  await g.ctx.close();
});

test('Pier: the density line (markers, names, water found), mass labels, ruler, cut, hold under, describe, keys', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'the-pier' } });
  let d = await g.inst();
  assert.equal(d.found, false, 'water is not on the line to start');
  assert.match(await side(g), /Water’s density isn’t on the line/);
  // the menu has the sixteen materials and your own; the line names others to match
  assert.equal(await g.frame.$$eval('.side select[data-k="material"] option', o => o.length), 17);
  const label = await g.frame.getAttribute('.stage canvas', 'aria-label');
  assert.match(label, /Crate A: Pine, 2\.00 kg, 4\.00 L, 0\.50 kg\/L, on the dock/);
  // the keys: T into the tank, arrows move it, H holds it under, S the scale, D the dock, R the ruler, X cuts
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('t');
  d = await g.inst(); assert.equal(crateOf(d, 'A').where, 'tank');
  const x0 = crateOf(d, 'A').rect.x;
  await g.p.keyboard.press('ArrowLeft'); await g.p.keyboard.press('ArrowLeft');
  assert.ok((await g.inst()).crates[0].rect.x < x0, 'arrows move it in the tank');
  await g.p.keyboard.press('h');
  d = await g.inst();
  assert.equal(crateOf(d, 'A').state, 'under'); assert.ok(Math.abs(d.level - 54) < 1e-9, 'held under: all 4 L pushed aside');
  await g.p.keyboard.press('h');
  assert.ok(Math.abs((await g.inst()).level - 52) < 1e-9);
  await g.p.keyboard.press('s'); assert.equal((await g.inst()).scale, 'A');
  await g.p.keyboard.press('Enter'); assert.equal((await g.inst()).crates[0].where, 'dock', 'Enter: scale to dock');
  await g.p.keyboard.press('r'); assert.equal((await g.inst()).ruler, true);
  await g.p.keyboard.press('x');
  d = await g.inst();
  assert.deepEqual(d.crates.map(c => [c.id, c.m, c.V]), [['A', 1, 2], ['A2', 1, 2]], 'cut: half the mass and volume each');
  assert.ok(d.crates.every(c => c.rho === 0.5), 'the same density');
  assert.match(await g.frame.innerText('.live'), /cut in half/);
  // both halves float, as the whole did
  await g.p.keyboard.press('1'); await g.p.keyboard.press('t'); await g.p.keyboard.press('2'); await g.p.keyboard.press('t');
  d = await g.inst();
  assert.deepEqual(d.crates.map(c => c.state), ['floats', 'floats']);
  // the cut button and the ruler box in the side panel too
  await press(g, 'cut');
  assert.equal((await g.inst()).crates.length, 3);
  await tick(g, 'ruler', false); assert.equal((await g.inst()).ruler, false);
  // describe the scene
  await press(g, 'describe');
  assert.match(await g.frame.innerText('.dd-said'), /Crate A: Pine.*floats.*The water reads/);
  // water's density found: your own crate that stays put under water
  await g.frame.click('[data-k="reset"]');
  await pick(g, 'select[data-k="material"]', 'own');
  await slide(g, 'mass', 4);
  await press(g, 'to-tank');
  d = await g.inst();
  assert.equal(crateOf(d, 'A').state, 'hangs'); assert.equal(d.found, true);
  assert.match(await side(g), /Water’s mark is on the density line/);
  // it stays where it is put: up and down move it under water
  await g.p.waitForTimeout(1500);
  const y0 = (await g.inst()).crates[0].rect.y;
  await g.frame.focus('.stage canvas'); await g.p.keyboard.press('ArrowUp'); await g.p.waitForTimeout(1500);
  assert.ok((await g.inst()).crates[0].rect.y < y0);
  assert.deepEqual(g.errors, []);
  reach('the-pier', 'a density line with a marker for each crate', 'names on the density line for materials not in the list, to build a crate to match', "water's density left off the line until you find it",
    "each crate's mass on its label", "a ruler for each crate's sides", 'cut a crate in half', 'hold a floating crate under the water', 'describe the scene in words', 'start again');
  await g.ctx.close();
});

test('Sets: same mass, same volume, same density; the shared slider; float, sink and stay put', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'matched-sets' } });
  let d = await g.inst();
  assert.equal(d.which, 'mass');
  assert.ok(d.crates.every(c => Math.abs(c.m - 4) < 1e-9), 'the same mass');
  assert.deepEqual(d.crates.map(c => c.V), [2, 8, 1, 4]);
  // darker as denser, and each lettered and patterned
  assert.deepEqual(d.ranks, [2, 0, 3, 1]);
  assert.equal(new Set(d.crates.map(c => c.look.pattern)).size, 4);
  await press(g, 'all-in');
  d = await g.inst();
  assert.deepEqual(d.crates.map(c => c.state), ['sinks', 'floats', 'sinks', 'hangs']);
  assert.match(await side(g), /Crate D: 4\.00 kg, 4\.00 L, 1\.00 kg\/L, stays where it is put/);
  await slide(g, 'amount', 2);
  d = await g.inst();
  assert.ok(d.crates.every(c => Math.abs(c.m - 2) < 1e-9)); assert.equal(crateOf(d, 'B').where, 'tank');
  await segBtn(g, 'Same volume');
  d = await g.inst();
  assert.ok(d.crates.every(c => c.V === 4)); assert.deepEqual(d.crates.map(c => c.m), [10, 6, 1.6, 14]);
  await press(g, 'all-in');
  assert.deepEqual((await g.inst()).crates.map(c => c.state), ['sinks', 'sinks', 'floats', 'sinks']);
  await press(g, 'all-out');
  await segBtn(g, 'Same density');
  await slide(g, 'amount', 0.5);
  await press(g, 'all-in');
  assert.deepEqual((await g.inst()).crates.map(c => c.state), ['floats', 'floats', 'floats', 'floats'], 'all as dense: all float');
  await slide(g, 'amount', 2);
  d = await g.inst();
  assert.deepEqual(d.crates.map(c => c.state), ['sinks', 'sinks', 'sinks', 'sinks'], 'or all sink');
  assert.match(await side(g), /Water level: 65\.00 L/);
  assert.deepEqual(g.errors, []);
  reach('matched-sets', 'four crates with the same mass', 'four crates with the same volume', 'four crates with the same density', 'a slider for the shared amount', 'each crate darker as its value grows, and lettered',
    'the tank: which float and which sink', 'a crate that stays where you leave it under water', "the tank's water level", "each crate's mass, volume and density on its label");
  await g.ctx.close();
});

test('Graph: points, a line through zero per material, water\'s line, the table and its copy, the keys', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'graph' } });
  let d = await g.inst();
  assert.equal(d.points.length, 3);
  await pick(g, 'select[data-k="material"]', 'copper');
  await slide(g, 'volume', 2);
  await press(g, 'add');
  d = await g.inst();
  assert.deepEqual(d.points[3], { mat: 'copper', V: 2, m: 17.92 });
  assert.match(d.table, /4\tCopper\t2\t17\.92\t8\.96/);
  assert.match(await side(g), /Steepest line: Copper/);
  assert.match(await g.frame.innerText('.dd-table'), /Copper/);
  await tick(g, 'water', true);
  assert.equal((await g.inst()).water, true);
  assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /points above it sink in water/);
  await tick(g, 'lines', false);
  assert.equal((await g.inst()).lines, false);
  await press(g, 'copy');
  await g.until(() => /Copied|clipboard/.test(document.querySelector('.toast').textContent));
  // keys: right adds half a liter, Enter adds a point, Delete takes it away
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight'); await g.p.keyboard.press('Enter');
  d = await g.inst();
  assert.deepEqual(d.points[4], { mat: 'copper', V: 2.5, m: 22.400000000000002 });
  await g.p.keyboard.press('Delete');
  assert.equal((await g.inst()).points.length, 4);
  await press(g, 'clear');
  assert.equal((await g.inst()).points.length, 0);
  assert.deepEqual(g.errors, []);
  reach('graph', 'each crate a point on a mass-volume graph', "each material's line through zero", 'the steeper the line, the denser the material', "water's line, to show or hide", "above water's line sinks, below it floats", 'the points in a table you can copy');
  await g.ctx.close();
});

test('Layers: six liquids settle by density, each thing stops at its own layer, salt floats the egg; the keys', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'layers' } });
  for (const id of ['water', 'honey', 'oil', 'alcohol', 'soap', 'syrup']) await press(g, 'pour-' + id);
  let d = await g.inst();
  assert.deepEqual(d.layers.map(l => l.id), ['honey', 'syrup', 'soap', 'water', 'oil', 'alcohol']);
  assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /From the top: Rubbing alcohol, Oil, Water, Dish soap, Corn syrup, Honey/);
  for (const o of ['cork', 'wax', 'ice', 'egg', 'rubber', 'bead', 'coin']) { await pick(g, 'select[data-k="object"]', o); await press(g, 'drop'); }
  d = await g.inst();
  assert.deepEqual(d.dropped.map(o => [o.id, o.at, o.layer]), [['cork', 'top', 'alcohol'], ['wax', 'on', 'oil'], ['ice', 'on', 'water'], ['egg', 'on', 'soap'], ['rubber', 'on', 'syrup'], ['bead', 'on', 'honey'], ['coin', 'floor', null]]);
  assert.match(await side(g), /The Ice cube sinks through the Oil and rests on the Water/);
  assert.match(await side(g), /Honey: 1\.42 kg\/L/);
  await press(g, 'empty');
  // the keys: 3 pours water, Enter drops the thing chosen (an egg sinks), salt floats it
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('3');
  await pick(g, 'select[data-k="object"]', 'egg');
  await g.frame.focus('.stage canvas'); await g.p.keyboard.press('Enter');
  assert.equal((await g.inst()).dropped[0].at, 'floor');
  await slide(g, 'salt', 60);
  d = await g.inst();
  assert.equal(d.dropped[0].at, 'top'); assert.ok(d.water > 1.03);
  assert.match(await side(g), /Salt water’s density: 1\.04 kg\/L/);
  await g.p.keyboard.press('Delete');
  assert.equal((await g.inst()).dropped.length, 0);
  assert.deepEqual(g.errors, []);
  reach('layers', 'pour honey, syrup, dish soap, water, oil and rubbing alcohol', 'the liquids settle in layers by density', 'drop an object: it stops at the layer it is denser than', 'salt the water and watch an egg rise', "each liquid's density");
  await g.ctx.close();
});

test('Zoom: particles packed tighter in a denser material; a bigger crate has more, packed the same', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'zoom-in' } });
  let d = await g.inst();
  const [x, y] = d.box;
  assert.ok(y.sp < x.sp && y.n > x.n, 'iron is packed tighter than cork');
  assert.match(d.said, /Cork.*packed loosely.*Iron.*packed tightly/);
  await tick(g, 'same', true);
  await slide(g, 'volume-Y', 10);
  d = await g.inst();
  assert.equal(d.box[1].mat, 'cork');
  assert.equal(d.box[1].sp, d.box[0].sp, 'the same spacing');
  assert.ok(d.box[1].n > d.box[0].n, 'more particles in the bigger crate');
  await g.frame.focus('.stage canvas'); await g.p.keyboard.press('x'); await g.p.keyboard.press('ArrowDown');
  assert.equal((await g.inst()).box[0].V, 3.5);
  assert.match(await g.frame.innerText('.live'), /Crate X: Cork/);
  assert.deepEqual(g.errors, []);
  reach('zoom-in', 'the particles inside a crate', 'tightly packed for a dense material, loosely for a light one', 'a bigger crate of the same material has more particles, packed the same');
  await g.ctx.close();
});

test('Customs: sets, a random set and its code, a class code, the scale, ruler, overflow cup, log, table', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'customs' } });
  let d = await g.inst();
  assert.equal(d.which, 'one'); assert.deepEqual(d.crates.map(c => c.id), ['A', 'B', 'C']);
  const label = await g.frame.getAttribute('.stage canvas', 'aria-label');
  assert.doesNotMatch(label, /Aluminum|Oak|Copper|kg\/L/, 'the materials are unknown');
  // the scale: crate A (aluminum, 2 L) weighs 5.40 kg
  await press(g, 'to-scale');
  assert.match(await side(g), /Crate A is on the scale: 5\.40 kg/);
  // the ruler: 20 by 10 by 10 cm
  await tick(g, 'ruler', true);
  assert.match(await g.frame.innerText('[data-k="ruler-out"]'), /20 cm long, 10 cm deep, 10 cm tall/);
  // the water level: crate A sinks and the tank reads 52 L
  await press(g, 'to-tank');
  assert.match(await side(g), /Water level: 52\.00 L/);
  // the overflow cup: the tank full to the spout, the crate pushes 2 L into the cup
  await press(g, 'to-dock');
  await segBtn(g, 'Overflow cup');
  await press(g, 'to-tank');
  d = await g.inst();
  assert.ok(Math.abs(d.spilled - 2) < 1e-9); assert.match(await side(g), /Overflow cup: 2\.00 L/);
  await press(g, 'empty-cup'); assert.equal((await g.inst()).spilled, 0);
  await press(g, 'to-dock'); await press(g, 'fill');
  assert.ok(Math.abs((await g.inst()).level - 72) < 1e-9);
  // the log and its ÷: 5.40 kg ÷ 2 L
  await g.frame.fill('[data-log="A-m"]', '5.4'); await g.frame.fill('[data-log="A-V"]', '2');
  await g.frame.click('[data-log="A-calc"]');
  assert.equal(await g.frame.inputValue('[data-log="A-d"]'), '2.7');
  await g.frame.selectOption('[data-log="A-mat"]', 'aluminum');
  await g.frame.selectOption('[data-log="B-mat"]', 'pine');
  await press(g, 'check-log');
  assert.match(await g.frame.innerText('[data-mark="A"]'), /right/); assert.match(await g.frame.innerText('[data-mark="B"]'), /not that one/);
  assert.match(await side(g), /1 of 3 named right/);
  assert.match((await g.inst()).log, /A\t5\.4\t2\t2\.7\tAluminum/);
  // the density table, shown or hidden
  assert.match(await g.frame.innerText('.dd-table'), /Gold\s+19\.30 kg\/L/);
  await tick(g, 'show-table', false);
  assert.equal(await g.frame.$eval('.dd-table', t => t.hidden), true);
  // the odd shapes: no straight sides
  await segBtn(g, '3');
  d = await g.inst();
  assert.deepEqual(d.crates.map(c => c.shape), ['lump', 'anchor', 'fish', 'lump']);
  assert.match(await g.frame.innerText('[data-k="ruler-out"]'), /no straight sides/);
  // a random set, its code, and a code typed in gives the same crates
  await press(g, 'new-random');
  d = await g.inst();
  assert.equal(d.which, 'random'); assert.equal(d.crates.length, 5);
  const code = d.code, mats = d.crates.map(c => c.mat);
  assert.match(await side(g), new RegExp(`This set’s code: ${code}`));
  await segBtn(g, '2');
  await g.frame.fill('[data-k="code"]', String(code)); await press(g, 'use-code');
  assert.deepEqual((await g.inst()).crates.map(c => c.mat), mats);
  // start again: the first set, the tank as it was
  await g.frame.click('[data-k="reset"]');
  d = await g.inst();
  assert.equal(d.which, 'one'); assert.equal(d.level, 50);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
  // a teacher's set code in the lesson link (mode=set-4821): the whole class gets the same set
  const c1 = await open(SLUG, { params: { chapter: 'customs', mode: 'set-4821' } }), c2 = await open(SLUG, { params: { chapter: 'customs', mode: 'set-4821' } });
  const [d1, d2] = [await c1.inst(), await c2.inst()];
  assert.equal(d1.which, 'random'); assert.equal(d1.classCode, true);
  assert.deepEqual(d1.crates.map(c => [c.mat, c.V]), d2.crates.map(c => [c.mat, c.V]));
  assert.match(await side(c1), /Your class’s set: 4821/);
  await c1.ctx.close(); await c2.ctx.close();
  reach('customs', 'sets of unlabeled crates and objects, and a new random set', 'a teacher-chosen set the whole class shares', 'lettered unknowns, crates and odd shapes', 'the dock scale for mass', 'the tank and an overflow cup for volume',
    'a ruler for crates', 'the density table, to show or hide', 'a log of mass, volume and density, with a calculator', 'name the material and check it', 'start again');
});

// ------------------------------------------------------------------------------------------------ the challenges
// Each: a wrong or unfinished state fails with a reason, the right one passes (On my own, judged on Check).
const SOLVE = {
  1: async g => {
    await answer(g, 'd', 2); await checkNow(g); assert.match(await fb(g), /Weigh the crate first/);
    await press(g, 'to-scale'); await checkNow(g); assert.match(await fb(g), /sink it in the tank/);
    await press(g, 'to-tank'); await answer(g, 'd', 3); await checkNow(g); assert.match(await fb(g), /mass ÷ volume/);
    assert.doesNotMatch(await side(g), /6\.00 kg, 3\.00 L|2\.00 kg\/L/, 'the mass label, volume and density are hidden');
    await answer(g, 'd', 2);
  },
  2: async g => {
    await choose(g, 'way', 'Stays the same'); await checkNow(g); assert.match(await fb(g), /Make the volume 6 L/);
    await slide(g, 'volume', 6); await choose(g, 'way', 'Goes up'); await checkNow(g); assert.match(await fb(g), /density line/);
    assert.ok(Math.abs((await g.inst()).crates[0].m - 3) < 1e-9, 'the mass followed');
    await choose(g, 'way', 'Stays the same');
  },
  3: async g => {
    const right = { ice: 'Floats', brick: 'Sinks', rubber: 'Sinks', wax: 'Floats', oak: 'Floats', plastic: 'Sinks' };
    for (const [k, v] of Object.entries(right)) await choose(g, k, k === 'rubber' ? 'Floats' : v);
    await checkNow(g); assert.match(await fb(g), /Look again at Rubber/);
    await choose(g, 'rubber', 'Sinks');
  },
  4: async g => {
    for (const [k, v] of [['first', 'D'], ['second', 'B'], ['third', 'A'], ['fourth', 'C']]) await g.frame.selectOption(`.side select[data-ask="${k}"]`, v);
    await checkNow(g); assert.match(await fb(g), /Not that order/);
    await g.frame.selectOption('.side select[data-ask="first"]', 'B'); await g.frame.selectOption('.side select[data-ask="second"]', 'D');
  },
  5: async g => {
    await choose(g, 'which', 'C'); await choose(g, 'why', 'It is bigger than the others'); await checkNow(g); assert.match(await fb(g), /same size and shape/);
    await choose(g, 'which', 'A'); await choose(g, 'why', 'Its density is less than water’s'); await checkNow(g); assert.match(await fb(g), /Not that one/);
    await choose(g, 'which', 'C');
  },
  6: async g => {
    await answer(g, 'm', 1.5); await checkNow(g); assert.match(await fb(g), /Fill in every box/);
    await answer(g, 'V', 2); await answer(g, 'd', 1.5); await checkNow(g); assert.match(await fb(g), /for one half/);
    await answer(g, 'd', 0.75);
  },
  7: async g => {
    await checkNow(g); assert.match(await fb(g), /Not dense enough/);
    await slide(g, 'mass', 18);
  },
  8: async g => {
    await answer(g, 'd', 1); await checkNow(g); assert.match(await fb(g), /Put your crate in the tank/);
    await press(g, 'to-tank'); await checkNow(g); assert.match(await fb(g), /It floats: make it denser/);
    assert.equal((await g.inst()).hide.water, true, 'water’s mark stays off the line here');
    await slide(g, 'mass', 4);
  },
  9: async g => {
    const d = await g.inst(), right = d.mystery.letter.copper, wrong = ['P', 'Q', 'R'].find(x => x !== right);
    assert.ok(!/Copper|Pine|Oak|Brick|Aluminum|Glass/.test(await g.frame.getAttribute('.stage canvas', 'aria-label')), 'the lines are lettered, not named');
    await choose(g, 'which', wrong); await answer(g, 'd', 8.96); await checkNow(g); assert.match(await fb(g), /Not that line/);
    await choose(g, 'which', right); await answer(g, 'd', 7); await checkNow(g); assert.match(await fb(g), /divide its mass by its volume/);
    const p = d.points.find(x => x.mat === 'copper');
    await answer(g, 'd', (p.m / p.V).toFixed(2));
  },
  10: async g => {
    const k = +(await g.frame.innerText('.goal')).match(/is ([\d.]+) kg\/L/)[1];
    await answer(g, 'g', k); await answer(g, 'k', k * 100); await checkNow(g); assert.match(await fb(g), /1000 kg\/m³/);
    await answer(g, 'k', Math.round(k * 1000));
  },
  11: async g => {
    const d = await g.inst(), rock = d.crates[0];
    assert.equal(rock.shape, 'lump'); assert.equal(d.spout, true);
    await press(g, 'to-tank');
    const s = (await g.inst()).spilled;
    assert.ok(Math.abs(s - rock.V) < 1e-9, 'the cup catches the rock’s volume');
    await answer(g, 'v', rock.V); await checkNow(g); assert.match(await fb(g), /in liters/);
    await answer(g, 'v', 900); await checkNow(g); assert.match(await fb(g), /read the cup/);
    await answer(g, 'v', Math.round(rock.V * 1000));
  },
  12: async g => {
    await press(g, 'drop'); await checkNow(g); assert.match(await fb(g), /Pour oil and water/);
    await press(g, 'pour-water'); await press(g, 'pour-oil');
  },
  13: async g => {
    await checkNow(g); assert.match(await fb(g), /still sinks/);
    await slide(g, 'salt', 300); await checkNow(g); assert.match(await fb(g), /far more salt/);
    await slide(g, 'salt', 60);
  },
  14: async g => {
    const d = await g.inst();
    assert.equal(d.hidden, true);
    assert.doesNotMatch(d.said, /Cork|Pine|Ice|Brick|Aluminum|Iron|Lead|Gold/);
    const right = d.box[0].sp < d.box[1].sp ? 'X' : 'Y';
    await choose(g, 'which', right === 'X' ? 'Y' : 'X'); await checkNow(g); assert.match(await fb(g), /more particles in the same space/);
    await choose(g, 'which', right);
  },
  15: async g => solveCase(g),
  16: async g => solveCase(g),
};
async function solveCase(g) {
  const d = await g.inst();
  assert.equal(await g.frame.$eval('.side .panel:nth-of-type(2) h3', h => h.textContent), 'Measure', 'the tools and the log come first');
  await checkNow(g); assert.match(await fb(g), /Choose a material for every crate/);
  for (const c of d.crates) await g.frame.selectOption(`[data-log="${c.id}-mat"]`, c.mat === 'gold' ? 'lead' : 'gold');
  await checkNow(g); assert.match(await fb(g), /isn’t that material/);
  for (const c of d.crates) await g.frame.selectOption(`[data-log="${c.id}-mat"]`, c.mat);
}

for (let level = 1; level <= 16; level++) {
  test(`challenge ${level}: a wrong state fails with a reason, the right one passes`, { skip, timeout: 60_000 }, async () => {
    const g = await open(SLUG, { params: { chapter: 'challenge', level } });
    await SOLVE[level](g);
    await checkNow(g);
    await done(g);
    assert.ok((await g.state()).stars, 'stars saved');
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });
}

test('Guided: it passes by itself the moment the goal is met, and never on a half-typed number', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 1, mode: 'guided' } });
  await press(g, 'to-scale'); await press(g, 'to-tank');
  await g.frame.fill('.side .dd-ans[data-ask="d"]', '2');   // still typing: not taken yet
  await g.p.waitForTimeout(1200);
  assert.equal(await g.frame.$('.done'), null, 'not while typing');
  await g.frame.press('.side .dd-ans[data-ask="d"]', 'Enter');
  await done(g);
  assert.equal((await g.state()).stars.weigh, 2);
  await g.ctx.close();
});

// The pilot's lessons (plan 5a): progress counts challenges passed; a step locked to one challenge is 1 of 1 and ends.
test('progress: one challenge is 1 of 16 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 60_000 }, async () => {
  const pass7 = async g => { await slide(g, 'mass', 18); await checkNow(g); await done(g); };
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 7 } });
  await pass7(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 16, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  await free.ctx.close();
  const one = await open(SLUG, { params: { chapter: 'challenge', level: 7, lock: 1 } });
  assert.equal(await one.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true, 'no Home');
  await pass7(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.equal(await one.frame.$('.done .btn-go'), null, 'no next challenge in a locked step');
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});

/** Everything on the stage, inside it: the bench's tank, scale and dock (or the graph, the glass, the crates). */
async function fits(g, where) {
  const d = await g.inst();
  const W = d.geo.w, H = d.geo.h, inside = (x, y, what) => assert.ok(x >= -1 && x <= W + 1 && y >= -1 && y <= H + 1, `${where}: ${what} at ${Math.round(x)},${Math.round(y)} in ${W}x${H}`);
  if (d.geo.tank) {
    inside(d.geo.tank.x, d.geo.tank.top, 'tank top'); inside(d.geo.tank.x + d.geo.tank.w, d.geo.tank.floor, 'tank floor');
    inside(d.geo.scale.x + d.geo.scale.w, d.geo.scale.top, 'scale');
    d.crates.forEach(c => { inside(c.rect.x, c.rect.y, c.id); inside(c.rect.x + c.rect.w, c.rect.y + c.rect.h, c.id); });
    assert.ok(d.geo.k >= 14, `${where}: big enough to drag (${d.geo.k.toFixed(1)} px per dm)`);
    assert.ok(d.geo.tank.top >= d.geo.top - 1, `${where}: below the goal card`);
  }
  if (d.geo.x0 != null && d.geo.y1 != null) { inside(d.geo.x1, d.geo.y1, 'graph'); inside(d.geo.x0, d.geo.y0, 'graph'); }
  if (d.geo.cw) { inside(d.geo.x, d.geo.top, 'glass'); inside(d.geo.x + d.geo.cw, d.geo.floor, 'glass'); }
  if (d.geo.sizes) assert.ok(d.geo.max > 50, `${where}: the crates are big enough`);
  const page = await g.frame.evaluate(() => [document.documentElement.scrollHeight <= document.documentElement.clientHeight + 1, document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1]);
  assert.deepEqual(page, [true, true], `${where}: no page scroll`);
}

test('every screen on a Chromebook (1366 x 671) and a phone (390 x 844): no errors, nothing cut off, no page scroll', { skip, timeout: 90_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (const ch of ['the-pier', 'matched-sets', 'graph', 'layers', 'zoom-in', 'customs']) {
      const g = await open(SLUG, { width, height, params: { chapter: ch } });
      await g.p.waitForTimeout(150);
      await fits(g, `${ch} at ${width}`);
      assert.deepEqual(g.errors, [], `${ch} at ${width}`);
      await g.ctx.close();
    }
  }
  const dark = await open(SLUG, { theme: 'dark', params: { chapter: 'the-pier' } });
  await dark.p.waitForTimeout(150);
  assert.deepEqual(dark.errors, []);
  await dark.ctx.close();
});

test('every challenge on a Chromebook and a phone: it opens under its goal card, no errors, no page scroll', { skip, timeout: 120_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (let level = 1; level <= 16; level++) {
      const g = await open(SLUG, { width, height, params: { chapter: 'challenge', level } });
      assert.equal((await g.state()).view, 'level');
      await g.p.waitForTimeout(250);
      await fits(g, `challenge ${level} at ${width}`);
      assert.deepEqual(g.errors, [], `challenge ${level} at ${width}`);
      await g.ctx.close();
    }
  }
});

test('depth parity: every depth.json item is reached by a test above', { skip }, () => {
  const all = DEPTH.screens.flatMap(s => s.items.map(i => s.id + ': ' + i));
  assert.deepEqual(all.filter(x => !reached.has(x)), []);
});
