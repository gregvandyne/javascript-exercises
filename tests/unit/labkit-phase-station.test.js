// Phase Station (labkit/activities/phase-station; docs/plans/science-and-math-lab.md, wave 2) in real Chromium inside
// the production game frame: the home and About, all four screens and the items in its depth.json (States: the
// particles in each state, molecules, ice's room, absolute zero, pause and step; Heating curve; Pressure: real
// attracting particles, the lid, the pump, the gauge and its warning, the lid blowing off and going back on, held or
// insulated, the phase diagram's point from the particles, the energy graph, open and close; Forces: pairs and mixed
// pairs, fixed axes, the handles, the dot, zoom, reduced motion), the keys, every challenge (Check, answer boxes and
// buttons, stars, hidden readouts), honest progress, a locked lesson and a Chromebook-sized desk and a phone (plan 5a).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'phase-station';
const side = g => g.frame.innerText('.side');
const press = (g, k) => g.frame.click(`.side [data-k="${k}"]`);
const heat = (g, v) => g.frame.evaluate(v => { const s = document.querySelector('.side [data-k="heat"]'); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const set = (g, o) => g.frame.evaluate(o => window.__brbTest.labInst().set(o), o);
const sample = g => g.frame.evaluate(() => window.__brbTest.labInst().sample());
const kinds = d => d.parts.reduce((m, p) => { m[p.kind] = (m[p.kind] || 0) + 1; return m; }, {});
const smp = g => g.frame.evaluate(() => window.__brbTest.labInst().sample());
const check = async g => { await g.frame.click('.side .btn-go'); return g.frame.innerText('.feedback'); };
const won = g => g.until(() => !!document.querySelector('.done'));
const LEVEL = id => ['melt', 'boil', 'meltTemp', 'mass', 'oxygen', 'boilPoint', 'condense', 'squeeze', 'well', 'which', 'refreeze', 'zero', 'ice', 'weakest', 'hotter', 'toLiquid', 'deeper'].indexOf(id) + 1;
const slide = (g, k, v) => g.frame.evaluate(([k, v]) => { const s = document.querySelector(`.side [data-k="${k}"]`); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
const tick = (g, k, v) => g.frame.evaluate(([k, v]) => { const s = document.querySelector(`.side [data-k="${k}"]`); if (s.checked !== v) s.click(); }, [k, v]);

test('home: four screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['States', 'Heating curve', 'Pressure', 'Forces', 'Challenges', 'Topics', 'Sample learning goals', 'Solids, liquids and gases', 'Grades 2-12']) assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('States: jump to each state and see its particles; heat ice and it melts at 0 °C; the mass stays 100 g', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'states' } });
  let d = await g.inst();
  assert.equal(d.sub, 'water');
  assert.equal(d.s.phase, 'solid');
  assert.match(await side(g), /Temperature: −20 °C/);
  assert.match(await side(g), /Mass: 100 g/);
  assert.deepEqual(kinds(d), { solid: 40 });
  // a solid's particles sit in rows; a gas's spread over the whole box
  const rows = new Set(d.parts.map(p => p.y));
  assert.ok(rows.size <= 5 * 3, 'a few rows (shaking a little)');
  await press(g, 'jump-gas');
  await g.frame.waitForTimeout(1500);
  d = await g.inst();
  assert.equal(d.s.phase, 'gas');
  assert.deepEqual(kinds(d), { gas: 40 });
  const ys = d.parts.map(p => p.y), top = d.geo.box.y + d.geo.box.h / 2;
  assert.ok(ys.filter(y => y < top).length >= 8, 'gas particles fill the top of the box too');
  assert.match(await side(g), /State: Gas/);
  assert.match(await side(g), /flying fast/);
  await press(g, 'jump-liquid');
  await g.frame.waitForTimeout(1500);
  d = await g.inst();
  assert.deepEqual(kinds(d), { liquid: 40 });
  assert.ok(d.parts.every(p => p.y > d.geo.box.y + d.geo.box.h * 0.3), 'a liquid stays down in the box');
  // heat the ice: the temperature climbs to 0 °C, stays there while it melts, part solid and part liquid
  await set(g, { sub: 'water', state: 'solid', T: -5 });
  await heat(g, 3);
  await g.until(() => window.__brbTest.labInst().sample().phase === 'melting');
  await g.frame.waitForTimeout(600);
  const s = await sample(g);
  assert.equal(s.phase, 'melting'); assert.equal(s.T, 0);
  assert.match(await side(g), /Melting: \d+% liquid/);
  assert.match(await side(g), /stays at 0 °C/);
  d = await g.inst();
  assert.ok(kinds(d).solid > 0 && kinds(d).liquid > 0, 'part solid, part liquid');
  assert.match(await side(g), /Mass: 100 g/);
  await press(g, 'off');
  assert.equal((await sample(g)).heat, 0);
  // the substance: oxygen is a gas at room temperature's end of its range; iron
  await g.frame.click('.side .seg button:text("Oxygen")');
  assert.equal((await sample(g)).sub, 'oxygen');
  await g.frame.click('.side .seg button:text("Iron")');
  await press(g, 'jump-liquid');
  assert.match(await side(g), /Temperature: 2200 °C/);
  // ice takes more room than the same water as a liquid (why ice floats); a gas fills the box
  await g.frame.click('.side .seg button:text("Water")');
  await set(g, { sub: 'water', state: 'solid', T: -10 });
  assert.match(await side(g), /Room it takes: 109 mL/);
  await press(g, 'jump-liquid');
  assert.match(await side(g), /Room it takes: 100 mL/);
  await press(g, 'jump-gas');
  assert.match(await side(g), /fills the whole box/);
  // pause stops it; step moves it on a little
  await set(g, { sub: 'water', state: 'solid', T: -10 });
  await heat(g, 3);
  await press(g, 'play');
  const q0 = (await sample(g)).q; await g.frame.waitForTimeout(500);
  assert.equal((await sample(g)).q, q0, 'paused');
  assert.match(await side(g), /Play/);
  await press(g, 'step');
  assert.ok((await sample(g)).q > q0, 'a step');
  assert.deepEqual(g.errors, []);
  assert.equal(await g.noSideScroll(), true);
  await g.ctx.close();
});

test('the keyboard: Up heats more, Down cools more, 0 turns it off; cooling goes all the way to absolute zero', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'states' } });
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowUp'); await g.p.keyboard.press('ArrowRight');
  assert.equal((await sample(g)).heat, 2);
  assert.match(await side(g), /Heating ×2/);
  await g.p.keyboard.press('0');
  assert.equal((await sample(g)).heat, 0);
  for (let i = 0; i < 4; i++) await g.p.keyboard.press('ArrowDown');
  assert.equal((await sample(g)).heat, -3, 'three steps each way');
  await g.until(() => window.__brbTest.labInst().sample().heat === 0, 30000);
  const s = await sample(g);
  assert.ok(Math.abs(s.T + 273.15) < 1e-6, 'absolute zero'); assert.equal(s.heat, 0, 'the cooler turns itself off at absolute zero');
  assert.match(await side(g), /particles have stopped/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Heating curve: the curve grows as it heats, flat while it boils', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'curve' } });
  let d = await g.inst();
  assert.ok(d.geo.graph && d.geo.graph.x > d.geo.box.x + d.geo.box.w, 'the graph beside the box');
  assert.equal(d.trail, 0);
  await set(g, { sub: 'water', state: 'liquid', T: 95 });
  await heat(g, 3);
  await g.until(() => window.__brbTest.labInst().sample().phase === 'boiling');
  await g.frame.waitForTimeout(800);
  const s = await sample(g);
  assert.equal(s.T, 100);
  d = await g.inst();
  assert.ok(d.trail > 10, 'the curve is drawn as it heats');
  assert.match(await side(g), /Boiling: \d+% gas/);
  assert.match(await side(g), /Energy added: [\d.]+ kJ/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges: Check says what is missing, then stars; an answer box; mass stays the same', { skip, timeout: 180_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.innerText('.feedback'), /still solid/);
  await set(g, { state: 'melting', f: 0.5 });
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.innerText('.feedback'), /Still melting/);
  await set(g, { state: 'gas' });
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.innerText('.feedback'), /started to boil/);
  await press(g, 'jump-liquid');
  await g.frame.click('.side .btn-go');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.melt, 1, 'three misses: one star');
  await g.ctx.close();

  const m = await open(SLUG, { params: { chapter: 'challenge', level: 4 } });
  await m.frame.fill('.ps-ans', '100');
  await m.frame.click('.side .btn-go');
  assert.match(await m.frame.innerText('.feedback'), /Not all gas/);
  await press(m, 'jump-gas');
  await m.frame.fill('.ps-ans', '0');
  await m.frame.click('.side .btn-go');
  assert.match(await m.frame.innerText('.feedback'), /no particles were added or lost/);
  await m.frame.fill('.ps-ans', '100');
  await m.frame.click('.side .btn-go');
  await m.until(() => !!document.querySelector('.done'));
  await m.ctx.close();

  const b = await open(SLUG, { params: { chapter: 'challenge', level: 6 } });
  assert.equal((await b.inst()).sub, 'oxygen');
  await b.frame.fill('.ps-ans', '−183');
  await b.frame.click('.side .btn-go');
  await b.until(() => !!document.querySelector('.done'));
  assert.equal((await b.state()).stars.boilPoint, 3);
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

test('challenges: liquid oxygen, condense to 20-40 °C, and which state with the readouts hidden', { skip, timeout: 180_000 }, async () => {
  const o = await open(SLUG, { params: { chapter: 'challenge', level: 5 } });
  await set(o, { state: 'solid' });
  await o.frame.click('.side .btn-go');
  assert.match(await o.frame.innerText('.feedback'), /Too cold/);
  await press(o, 'jump-liquid');
  await o.frame.click('.side .btn-go');
  await o.until(() => !!document.querySelector('.done'));
  await o.ctx.close();

  const c = await open(SLUG, { params: { chapter: 'challenge', level: 7 } });
  await set(c, { state: 'liquid', T: 70 });
  await c.frame.click('.side .btn-go');
  assert.match(await c.frame.innerText('.feedback'), /at 70 °C/);
  await set(c, { state: 'liquid', T: 30 });
  await c.frame.click('.side .btn-go');
  await c.until(() => !!document.querySelector('.done'));
  await c.ctx.close();

  const w = await open(SLUG, { params: { chapter: 'challenge', level: 10 } });
  const d = await w.inst();
  assert.equal(d.locked, true);
  assert.match(await side(w), /Temperature: \?/);
  assert.match(await side(w), /State: \?/);
  assert.ok(!/Liquid|liquid|2000|sliding/.test(await w.frame.$$eval('.ps-out, .side .meta', x => x.map(e => e.textContent).join(' '))), 'no readout gives it away');
  assert.equal(await w.frame.evaluate(() => document.querySelector('.side [data-k="jump-gas"]').disabled), true);
  assert.match(await check(w), /Pick solid, liquid or gas/);
  await w.frame.click('.ps-choose button:text("Solid")');
  assert.match(await check(w), /stay in rows/);
  await w.frame.click('.ps-choose button:text("Liquid")');
  await w.frame.click('.side .btn-go');
  await w.until(() => !!document.querySelector('.done'));
  assert.deepEqual(w.errors, []);
  await w.ctx.close();
});

// The pilot's lessons (plan 5a): progress counts challenges passed, never stars; a step locked to one challenge is 1 of
// 1 and ends there; a locked screen has no Home and no tabs; it fits a Chromebook in the desk player and a phone.
test('progress: one challenge is 1 of 17 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 150_000 }, async () => {
  const pass1 = async g => { await press(g, 'jump-liquid'); await g.frame.click('.side .btn-go'); await g.until(() => !!document.querySelector('.done')); };
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  await pass1(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 17, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  await free.ctx.close();
  const one = await open(SLUG, { params: { chapter: 'challenge', level: 1, lock: 1 } });
  await pass1(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});

test('a Chromebook (1366 x 671, the desk player) and a phone with a locked screen: it all fits, no sideways scroll', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { width: 1366, height: 671, params: { chapter: 'curve' } });
  const d = await g.inst();
  const stage = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  assert.ok(d.geo.box.w > 200, `the box is big enough to see (${Math.round(d.geo.box.w)} px)`);
  assert.ok(d.geo.plate.y + d.geo.plate.h <= stage.h, 'the scale is on the stage');
  assert.ok(d.geo.graph.x + d.geo.graph.w <= stage.w && d.geo.graph.y + d.geo.graph.h <= stage.h, 'the graph is on the stage');
  assert.equal(await g.noSideScroll(), true);
  await g.ctx.close();
  const ph = await open(SLUG, { width: 390, height: 844, params: { chapter: 'curve', lock: 1 } });
  assert.equal(await ph.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true);
  assert.equal(await ph.noSideScroll(), true);
  const pd = await ph.inst();
  const ps = await ph.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  assert.ok(pd.geo.graph.y > pd.geo.plate.y, 'on a phone the graph is under the box');
  assert.ok(pd.geo.graph.y + pd.geo.graph.h <= ps.h && pd.geo.thermo.x < ps.w, 'and it all fits');
  assert.deepEqual(ph.errors, []);
  await ph.ctx.close();
});

// ------------------------------------------------------------------------------------------------ Pressure
test('Pressure: a frozen solid reads 0 atm; each jump lands the state (from the particles) and the diagram agrees', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'pressure' } });
  await set(g, { sub: 'argon', t: 0.15, h: 17.5 });
  await g.until(() => window.__brbTest.labInst().sample().readings >= 8);
  let s = await smp(g);
  assert.ok(s.mean < 0.1, `a solid's weight is not pressure (${s.mean})`);
  assert.equal(s.state, 'solid'); assert.equal(s.region, 'solid');
  assert.match(await side(g), /On the phase diagram: Solid/);
  for (const st of ['liquid', 'gas']) {
    await press(g, 'jump-' + st);
    await g.until(st => { const s = window.__brbTest.labInst().sample(); return s.states.length >= 6 && s.states.every(x => x.replace('+', '') === st); }, st, 40_000);
    s = await smp(g);
    if (s.with) assert.match(await side(g), /on the boiling line/); else assert.equal(s.region, st);
  }
  // past the critical point: hot, and pumped and squeezed dense
  await set(g, { sub: 'argon', t: 1.4, h: 17.5 });
  for (let k = 0; k < 16; k++) await press(g, 'pump');
  await slide(g, 'lid', 75);
  await g.until(() => { const s = window.__brbTest.labInst().sample(); return s.state === 'fluid'; }, null, 40_000);
  assert.match(await side(g), /supercritical/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Pressure: the substances differ; the lid squeezes, the pump fills, the lid blows and goes back on keeping its atoms', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'pressure' } });
  // the same 40 K: argon stays solid, neon does not
  await set(g, { sub: 'argon', k: 40 });
  const eA = (await smp(g)).eps;
  await g.frame.click('.side .seg button:text("Neon")');
  await g.until(() => Math.abs(window.__brbTest.labInst().sample().K - 40) < 4, null, 20_000);
  const n = await smp(g);
  assert.equal(n.sub, 'neon', 'the box keeps its temperature');
  assert.ok(n.eps < eA / 3, 'neon pulls far more weakly');
  await g.until(() => { const s = window.__brbTest.labInst().sample(); return s.states.length >= 6 && s.states.every(x => x === 'gas' || x === 'fluid'); }, null, 40_000);
  // a made-up substance: its pull from the slider
  await g.frame.click('.side .seg button:text("Custom")');
  await slide(g, 'attract', 240);
  assert.ok(Math.abs((await smp(g)).eps - 2) < 1e-9);
  // the pump: four at a time, and the room left
  await set(g, { sub: 'argon', t: 1.0, h: 17.5 });
  assert.match(await side(g), /Room for 72 more/);
  await press(g, 'pump');
  assert.equal((await smp(g)).n, 52);
  assert.match(await side(g), /Room for 68 more/);
  // pushing the lid down raises the pressure (the lid slides there)
  await g.until(() => window.__brbTest.labInst().sample().readings >= 8);
  const p0 = (await smp(g)).mean;
  await slide(g, 'lid', 90);
  await g.until(() => Math.abs(window.__brbTest.labInst().sample().h - 9) < 0.01);
  await g.frame.waitForTimeout(2500);
  const p1 = (await smp(g)).mean;
  assert.ok(p1 > p0 * 1.5, `${p0} -> ${p1}`);
  // too far: the gauge warns, then the lid blows off and atoms escape; put back, those left stay
  await set(g, { sub: 'argon', t: 2.2, h: 17.5 });
  await slide(g, 'lid', 30);
  await g.until(() => window.__brbTest.labInst().sample().atm > 12, null, 30_000);
  await g.until(() => window.__brbTest.labInst().sample().lidOff, null, 30_000);
  await g.until(() => window.__brbTest.labInst().sample().n < 48, null, 30_000);
  assert.match(await side(g), /lid blew off/);
  const left = (await smp(g)).n;
  await press(g, 'lid-back');
  const back = await smp(g);
  assert.equal(back.lidOff, false); assert.ok(back.n <= left && back.n > 0, 'the atoms left stay in the box');
  assert.ok(back.T > 1, 'still hot: not a fresh solid');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Pressure: insulated, squeezing warms the gas; held, it does not; pause, step, and the diagrams open and close', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'pressure' } });
  await set(g, { sub: 'argon', t: 1.0, h: 17.5 });
  await g.frame.waitForTimeout(1500);
  await tick(g, 'held', false);
  assert.match(await side(g), /Insulated/);
  const t0 = (await smp(g)).T;
  await slide(g, 'lid', 80);
  await g.until(() => window.__brbTest.labInst().sample().h < 8.05, null, 30_000);
  await g.frame.waitForTimeout(500);
  assert.ok((await smp(g)).T > t0 * 1.5, 'the lid did work on the gas');
  await set(g, { sub: 'argon', t: 1.0, h: 17.5, held: true });
  await slide(g, 'lid', 80);
  await g.until(() => window.__brbTest.labInst().sample().h < 8.05, null, 30_000);
  await g.frame.waitForTimeout(800);
  assert.ok(Math.abs((await smp(g)).T - 1) < 0.25, 'held at its temperature');
  await press(g, 'play');
  const h0 = (await g.inst()).T;
  await g.frame.waitForTimeout(400);
  assert.equal((await g.inst()).T, h0, 'paused');
  await press(g, 'step');
  assert.notEqual((await g.inst()).T, h0, 'a step');
  let d = await g.inst();
  assert.ok(d.geo.diagram && d.geo.energy);
  await tick(g, 'show-diagram', false); await g.frame.waitForTimeout(100);
  d = await g.inst();
  assert.equal(d.geo.diagram, null); assert.ok(d.geo.energy);
  await tick(g, 'show-energy', false); await g.frame.waitForTimeout(100);
  d = await g.inst();
  assert.equal(d.geo.energy, null);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ Forces
const gAt = g => g.frame.evaluate(() => window.__brbTest.labInst().graphAt());
test('Forces: fixed axes, so a stronger pull is a deeper well; mixed pairs; drag the dot and the handles; zoom', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'forces' } });
  await set(g, { a: 'neon', b: 'neon' });
  const ne = await gAt(g);
  await set(g, { a: 'argon', b: 'argon' });
  const ar = await gAt(g);
  assert.ok(ar.eps.y > ne.eps.y + 40, 'argon\'s well is visibly deeper on the same axes');
  assert.ok(ar.sigma.x > ne.sigma.x + 10, 'and wider');
  // a mixed pair: the average size, between the two depths
  await g.frame.click('.side .seg:nth-of-type(1) button:text("Ne")');
  let s = await smp(g);
  assert.equal(s.a, 'neon'); assert.equal(s.b, 'argon'); assert.equal(s.sigma, (275 + 340) / 2);
  assert.ok(s.eps > 35.6 && s.eps < 120);
  assert.match(await side(g), /Well depth: 65/);
  // custom: the strength slider deepens the well where you can see it
  await set(g, { a: 'custom', b: 'custom', custom: { sigma: 340, eps: 120 } });
  const before = await gAt(g);
  await slide(g, 'strength', 200);
  const after = await gAt(g);
  assert.ok(after.eps.y > before.eps.y + 30, 'deeper');
  // drag the well's handle on the graph
  await g.drag(after.eps.x, after.eps.y, after.eps.x, after.eps.y - 40);
  assert.ok((await smp(g)).eps < 200, 'dragged shallower');
  // drag the dot on the graph
  const dot = (await gAt(g)).dot;
  await g.drag(dot.x, dot.y, dot.x + 60, dot.y);
  assert.ok((await smp(g)).r > 482, 'the dot moved the atom');
  // zoom in and out
  await press(g, 'zoom-in');
  assert.equal((await smp(g)).zoom, 1);
  await press(g, 'zoom-out');
  assert.equal((await smp(g)).zoom, 0);
  // forces: the parts
  await g.frame.click('.side .seg button:text("Pull and push")');
  assert.equal((await smp(g)).show, 'parts');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Forces with reduced motion: let go, and the atom goes to rest (the pull still shows)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { reduce: true, params: { chapter: 'forces' } });
  await set(g, { a: 'argon', b: 'argon' });
  const a = await g.frame.evaluate(() => window.__brbTest.labInst().atomAt());
  await g.drag(a.x, a.y, a.x + 40, a.y);
  const s = await smp(g);
  assert.ok(Math.abs(s.r - s.rest) < 1, 'at rest');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the new challenges
test('challenges: squeeze by dragging the lid down slowly (steady, never a single reading), and the lid stays on', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('squeeze') } });
  assert.match(await check(g), /Wait a moment|pressure is/);
  await g.until(() => window.__brbTest.labInst().sample().readings >= 8);
  assert.match(await check(g), /pressure is \d/);
  // drag the handle down in small moves, with pauses
  for (let k = 0; k < 9; k++) {
    const l = await g.frame.evaluate(() => window.__brbTest.labInst().lidAt());
    const sc = (await g.inst()).geo.box.s;
    await g.drag(l.x, l.y, l.x, l.y + sc);
    await g.until(() => { const s = window.__brbTest.labInst().sample(); return Math.abs(s.h - s.lidTo) < 0.01; });
    await g.frame.waitForTimeout(300);
  }
  const s = await smp(g);
  assert.ok(s.h < 9.6 && s.h > 7, `the lid at ${s.h}`);
  assert.equal(s.lidOff, false);
  await g.frame.waitForTimeout(2500);
  await g.frame.click('.side .btn-go');
  await won(g);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges: atoms at rest (let it settle, a tolerance, never one frame) and a deeper well', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('well') } });
  assert.match(await check(g), /still pulling together/);
  await tick(g, 'settle', true);
  await g.until(() => { const s = window.__brbTest.labInst().sample(); return Math.abs(s.r - s.rest) < s.rest * 0.02 && Math.abs(s.v) < 0.01; }, null, 40_000);
  await g.frame.waitForTimeout(800);
  await g.frame.click('.side .btn-go');
  await won(g);
  await g.ctx.close();

  const d = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('deeper') } });
  assert.match(await check(d), /120 deep/);
  await slide(d, 'strength', 235);
  await d.frame.click('.side .btn-go');
  await won(d);
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('challenges: melt and refreeze, stop the atoms, ice floats', { skip, timeout: 150_000 }, async () => {
  const r = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('refreeze') } });
  await set(r, { state: 'solid', T: -5 });
  assert.match(await check(r), /Melt it first/);
  await press(r, 'jump-liquid');
  assert.match(await check(r), /Now cool it/);
  await press(r, 'jump-solid');
  await r.frame.click('.side .btn-go');
  await won(r);
  await r.ctx.close();

  const z = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('zero') } });
  assert.match(await check(z), /Still \d+ K/);
  await heat(z, -3);
  await z.until(() => window.__brbTest.labInst().sample().heat === 0, null, 30_000);
  await z.frame.click('.side .btn-go');
  await won(z);
  await z.ctx.close();

  const i = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('ice') } });
  assert.match(await check(i), /Pick an answer/);
  await i.frame.click('.ps-choose button:text("The same")');
  assert.match(await check(i), /Room it takes/);
  await i.frame.click('.ps-choose button:text("Ice")');
  await i.frame.click('.side .btn-go');
  await won(i);
  assert.deepEqual(i.errors, []);
  await i.ctx.close();
});

test('challenges: weakest pull, heat raises pressure (lid locked), squeeze it to a liquid', { skip, timeout: 180_000 }, async () => {
  const w = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('weakest') } });
  await w.until(() => Math.abs(window.__brbTest.labInst().sample().K - 40) < 4, null, 20_000);
  await w.frame.click('.ps-choose button:text("Argon")');
  assert.match(await check(w), /could not stay solid/);
  await w.frame.click('.ps-choose button:text("Neon")');
  await w.frame.click('.side .btn-go');
  await won(w);
  await w.ctx.close();

  const h = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('hotter') } });
  assert.equal(await h.frame.evaluate(() => document.querySelector('.side [data-k="lid"]').disabled), true, 'the lid is locked');
  await h.until(() => window.__brbTest.labInst().sample().readings >= 8);
  assert.match(await check(h), /Heat it some more/);
  await heat(h, 3);
  await h.until(() => window.__brbTest.labInst().sample().mean >= 5.3, null, 60_000);
  await h.frame.click('.side .btn-go');
  await won(h);
  await h.ctx.close();

  const l = await open(SLUG, { params: { chapter: 'challenge', level: LEVEL('toLiquid') } });
  await l.until(() => window.__brbTest.labInst().sample().states.length >= 6, null, 30_000);
  assert.match(await check(l), /gas above the liquid|not liquid/);
  await slide(l, 'lid', 34);
  await l.until(() => { const s = window.__brbTest.labInst().sample(); return s.states.length >= 6 && s.states.filter(x => x === 'liquid').length >= 5; }, null, 60_000);
  await l.frame.click('.side .btn-go');
  await won(l);
  assert.deepEqual(l.errors, []);
  await l.ctx.close();
});

test('Pressure and Forces fit a Chromebook and a phone', { skip, timeout: 120_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) for (const sc of ['pressure', 'forces']) {
    const g = await open(SLUG, { width, height, params: { chapter: sc } });
    await g.frame.waitForTimeout(300);
    const d = await g.inst();
    const stage = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
    const boxes = sc === 'pressure' ? [d.geo.box, d.geo.diagram, d.geo.energy] : [d.geo.top, d.geo.graph];
    for (const b of boxes) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= stage.w + 1 && b.y + b.h <= stage.h + 1, `${sc} at ${width}: ${JSON.stringify(b)} in ${JSON.stringify(stage)}`);
    if (sc === 'pressure') assert.ok(d.geo.gauge.x + d.geo.gauge.r <= stage.w && d.geo.box.x - 46 >= 0, 'the gauge and the pump are on the stage');
    assert.equal(await g.noSideScroll(), true);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
});

test('Normal or Slow on every particle screen (Forces moves a quarter as far); each substance has its small picture', { skip, timeout: 150_000 }, async () => {
  for (const sc of ['states', 'curve', 'pressure', 'forces']) {
    const g = await open(SLUG, { params: { chapter: sc } });
    assert.equal(await g.frame.evaluate(() => window.__brbTest.labInst().sample().slow), false, `${sc} starts at normal speed`);
    await g.frame.click('.side .seg button:text-is("Slow")');
    assert.equal(await g.frame.evaluate(() => window.__brbTest.labInst().sample().slow), true, `${sc}: slow`);
    assert.match(await g.frame.innerText('.live'), /Slow motion/);
    if (sc !== 'forces') {
      const shapes = await g.frame.$$eval('.side .ps-swatch', l => l.map(x => x.dataset.shape));
      assert.ok(shapes.includes('bent') && shapes.includes('pair') && shapes.includes('atom'), `${sc}: ${shapes}`);
    } else assert.ok((await g.frame.$$('.side .ps-swatch')).length >= 8, 'forces: an atom beside each choice');
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
  // Forces: the free atom travels less in the same time when slow (let go from the same place)
  const far = async slow => {
    const g = await open(SLUG, { params: { chapter: 'forces' } });
    if (slow) await g.frame.click('.side .seg button:text-is("Slow")');
    await press(g, 'return');
    // the path the free atom travels in about a second (summed, so a turn back still counts)
    const path = await g.frame.evaluate(() => new Promise(res => {
      const i = window.__brbTest.labInst(); let last = i.sample().r, sum = 0, k = 0;
      const id = setInterval(() => { const r = i.sample().r; sum += Math.abs(r - last); last = r; if (++k >= 40) { clearInterval(id); res(sum); } }, 25);
    }));
    await g.ctx.close();
    return path;
  };
  const n = await far(false), s = await far(true);
  assert.ok(s < n, `slow ${s} < normal ${n}`);
});
