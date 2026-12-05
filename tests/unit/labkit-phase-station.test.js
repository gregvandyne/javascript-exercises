// Phase Station (labkit/activities/phase-station; docs/plans/science-and-math-lab.md, wave 2) in real Chromium inside
// the production game frame: the home and About, both screens and the items in its depth.json (water, oxygen and iron,
// the particles in each state, melting and boiling, the heater and cooler, the thermometer, the scale's mass, jump to a
// state, the heating curve growing), the keys, the challenges (Check, the answer boxes, stars, hidden readouts), honest
// progress, a locked lesson and a Chromebook-sized desk and a phone (the pilot's lessons, plan 5a).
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

test('home: four screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['States', 'Heating curve', 'Pressure', 'Forces', 'Challenges', 'Topics', 'Sample learning goals', 'Solids, liquids and gases', 'Grades 5-10']) assert.ok(text.includes(s), s);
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
  assert.deepEqual(g.errors, []);
  assert.equal(await g.noSideScroll(), true);
  await g.ctx.close();
});

test('the keyboard: Up heats more, Down cools more, 0 turns it off; cooling stops at the coldest', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'states' } });
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowUp'); await g.p.keyboard.press('ArrowRight');
  assert.equal((await sample(g)).heat, 2);
  assert.match(await side(g), /Heating ×2/);
  await g.p.keyboard.press('0');
  assert.equal((await sample(g)).heat, 0);
  for (let i = 0; i < 4; i++) await g.p.keyboard.press('ArrowDown');
  assert.equal((await sample(g)).heat, -3, 'three steps each way');
  await g.until(() => window.__brbTest.labInst().sample().q === 0, 20000);
  const s = await sample(g);
  assert.equal(s.T, -40); assert.equal(s.heat, 0, 'the cooler turns itself off at the coldest');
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
  await w.frame.fill('.ps-ans', 'solid');
  await w.frame.click('.side .btn-go');
  assert.match(await w.frame.innerText('.feedback'), /stay in rows/);
  await w.frame.fill('.ps-ans', 'Liquid');
  await w.frame.click('.side .btn-go');
  await w.until(() => !!document.querySelector('.done'));
  assert.deepEqual(w.errors, []);
  await w.ctx.close();
});

// The pilot's lessons (plan 5a): progress counts challenges passed, never stars; a step locked to one challenge is 1 of
// 1 and ends there; a locked screen has no Home and no tabs; it fits a Chromebook in the desk player and a phone.
test('progress: one challenge is 1 of 10 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 150_000 }, async () => {
  const pass1 = async g => { await press(g, 'jump-liquid'); await g.frame.click('.side .btn-go'); await g.until(() => !!document.querySelector('.done')); };
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  await pass1(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 10, 1]]);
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
