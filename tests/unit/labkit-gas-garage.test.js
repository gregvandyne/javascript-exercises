// Gas Garage (labkit/activities/gas-garage; docs/plans/lab-parity/gas-garage.md) in real Chromium inside the production
// game frame: the home and About; every screen at a Chromebook (1366 x 671) and a phone (390 x 844) with no errors, nothing
// off the stage and no page scroll; every item in its depth.json (the pumps, the steppers, the wall, the ruler, the heater,
// the thermometer and the gauge in every unit, the hit counter, the stopwatch, the lid and its blowing off, bumps on or
// off, pause and step; keep steady with its refusals, the graph, the best fit, the table, PV = NkT, predict first; the
// wall's work and the ledger; the bar charts and averages; the divider, the sides, the flow, the trace, half mixed; the
// Workshop's four things); the keys; every challenge passed after a wrong try fails; honest progress and a locked lesson.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'gas-garage';
const side = g => g.frame.innerText('.side');
const press = (g, k, n = 1) => g.frame.evaluate(([k, n]) => { for (let i = 0; i < n; i++) document.querySelector(`.side [data-k="${k}"]`).click(); }, [k, n]);
const advance = (g, ps) => g.frame.evaluate(ps => window.__brbTest.labInst().advance(ps), ps);
const range = (g, k, v) => g.frame.evaluate(([k, v]) => { const i = document.querySelector(`.side input[data-k="${k}"]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
const segIn = (g, label, text) => g.frame.click(`.side .seg[aria-label="${label}"] button:text-is("${text}")`);
const pickHold = (g, v) => g.frame.selectOption('[data-k="hold"]', v);
const segBtn = (g, text) => g.frame.evaluate(text => { const b = [...document.querySelectorAll('.side .seg button')].find(x => x.textContent.trim() === text); b.click(); }, text);
const box = g => g.frame.evaluate(() => { const b = window.__brbTest.labInst().box(); return { N: b.x.length, W: b.W, T: Gas.temperature(b), P: Gas.pressureIdeal(b), work: b.work, heat: b.heat }; });
const checkNow = g => g.frame.click('.side .btn-go');
const fb = g => g.frame.innerText('.feedback');
const done = async g => {
  try { await g.until(() => !!document.querySelector('.done')); }
  catch (e) { throw new Error(`not done: ${await g.frame.evaluate(() => { const f = document.querySelector('.feedback, .fb, [role="status"]'); const i = window.__brbTest.labInst(); return (f ? f.textContent : '') + ' ' + JSON.stringify(i.state ? i.state() : {}); })}`); }
};

test('home: six screens, Challenges and About (Topics, Sample learning goals, grades 5-12)', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Garage', 'Gas laws', 'Push and pull', 'Speeds', 'Mixing', 'Workshop', 'Challenges', 'Topics', 'Sample learning goals', 'How gases mix', 'Grades 5-12']) assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('every screen fits a Chromebook and a phone: no errors, no page scroll, the box and its tools on the stage', { skip, timeout: 120_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (const s of ['garage', 'laws', 'push', 'speeds', 'mixing', 'workshop']) {
      const g = await open(SLUG, { width, height, params: { chapter: s } });
      await g.p.waitForTimeout(300);
      const d = await g.inst();
      const fits = await g.frame.evaluate(() => { const e = document.documentElement; return e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1; });
      assert.ok(fits, `${s} at ${width}: no page scroll`);
      if (s !== 'workshop') {
        const { box: b, w, h } = d.geo;
        assert.ok(b.l >= 0 && b.t >= 0 && b.r <= w && b.b <= h, `${s} at ${width}: the box is on the stage`);
        for (const i of d.geo.ins) assert.ok(i.x - i.w / 2 >= 0 && i.x + i.w / 2 <= w + 1, `${s}: the ${i.k} fits`);
        if (d.geo.chart) assert.ok(d.geo.chart.y + d.geo.chart.h <= h + 1 && d.geo.chart.x + d.geo.chart.w <= w + 1, `${s}: the chart fits`);
        if (d.geo.handle) assert.ok(d.geo.handle.x + 10 < w, `${s}: the wall's handle`);
        // at its widest the box still fits
        if (s === 'garage') { await press(g, 'wider', 6); await g.p.waitForTimeout(100); const e = await g.inst(); assert.ok(e.W === 15000 && e.geo.handle.x + 10 < w, 'widest'); }
      }
      assert.deepEqual(g.errors, [], `${s} at ${width}`);
      await g.ctx.close();
    }
  }
});

test('Garage: pumps, steppers, the wall (no work), ruler and volume, heater, thermometer and gauge units, hits, stopwatch, lid, bumps, pause', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'garage' } });
  let d = await g.inst();
  assert.equal(d.N, 0);
  // a pump on the box: a press adds ten of its kind
  const pb = d.geo.pumps.find(p => p.k === 0), ps = d.geo.pumps.find(p => p.k === 1);
  await g.click(pb.x, pb.y);
  await g.drag(ps.x, ps.y - 10, ps.x, ps.y + 30);
  d = await g.inst();
  assert.deepEqual([d.big, d.small], [10, 10]);
  // the steppers: one and fifty
  await press(g, 'plus50-0'); await press(g, 'plus-1'); await press(g, 'minus-1'); await press(g, 'minus50-0'); await press(g, 'plus50-0');
  d = await g.inst();
  assert.deepEqual([d.big, d.small], [60, 10]);
  assert.match(await side(g), /Particles: 70 \(60 big, 10 small\)/);
  await press(g, 'play');   // paused from here: the gas moves only when the test advances it
  assert.match(await side(g), /Big ones \(purple\): 28 u, like nitrogen/);
  // the wall: dragged narrower, with no work done; the ruler and the volume follow
  const before = await box(g);
  d = await g.inst();
  await g.drag(d.geo.handle.x, d.geo.handle.y, d.geo.handle.x - 120, d.geo.handle.y);
  const after = await box(g);
  assert.ok(after.W < 9000, `narrower: ${after.W}`);
  assert.equal(after.work, 0, 'no work'); assert.ok(Math.abs(after.T - before.T) < 1e-6, 'same temperature');
  await press(g, 'wider', 2);
  assert.match(await side(g), /Width \d+\.\d nm; volume \d+ nm³/);
  await press(g, 'narrower'); await press(g, 'wider');
  // the heater and the cooler
  await range(g, 'heat', 100); await advance(g, 15);
  const hot = await box(g);
  assert.ok(hot.T > after.T + 100, 'heated');
  await range(g, 'heat', -100); await advance(g, 15);
  assert.ok((await box(g)).T < hot.T, 'cooled');
  await press(g, 'heat-off');
  assert.equal((await g.inst()).heater, 0);
  // units: kelvin and °C; kPa, atm, mmHg, psi
  await segBtn(g, '°C'); assert.match(await side(g), /Temperature: -?−?\d+ °C/);
  await segBtn(g, 'kelvin'); assert.match(await side(g), /Temperature: \d+ K/);
  for (const u of ['atm', 'mmHg', 'psi', 'kPa']) { await segBtn(g, u); assert.match(await side(g), new RegExp(`Pressure: [\\d.]+ ${u}`)); }
  // the gauge from the hits
  await g.frame.click('.side input[data-k="real"]'); await advance(g, 10);
  assert.equal((await g.inst()).real, true);
  await g.frame.click('.side input[data-k="real"]');
  // the hit counter: a window, then the count
  await segBtn(g, '10 ps'); await press(g, 'hits'); await advance(g, 12);
  d = await g.inst();
  assert.equal(d.hits.done, true); assert.ok(d.hits.count > 10, `hits: ${d.hits.count}`);
  assert.match(await side(g), /\d+ wall hits in 10 ps/);
  // the stopwatch
  await press(g, 'watch'); await advance(g, 5); await press(g, 'watch');
  assert.ok(Math.abs((await g.inst()).watch - 5) < 0.6, 'the stopwatch timed 5 ps');
  assert.match(await side(g), /Stopwatch: [45]\.\d ps/);
  await press(g, 'watch-reset');
  // the lid: open, particles escape; closed again
  await range(g, 'lid', 3); await advance(g, 80);
  assert.ok((await box(g)).N < 70, 'out through the gap');
  await range(g, 'lid', 0);
  // too much pressure blows it off; put it back
  await g.frame.evaluate(() => Gas.setTemperature(window.__brbTest.labInst().box(), 300));
  await press(g, 'plus50-0', 8); await press(g, 'narrower', 6); await advance(g, 1);
  d = await g.inst();
  assert.equal(d.blown, true, `blown: ${JSON.stringify(await box(g))}`);
  assert.equal(await g.frame.isVisible('.side [data-k="lid-back"]'), true);
  await press(g, 'lid-back');
  assert.equal((await g.inst()).blown, false);
  // bumps on and off; the ruler; pause, step and speeds; read aloud; empty
  await g.frame.click('.side input[data-k="collide"]'); assert.equal((await g.inst()).collide, false);
  await g.frame.click('.side input[data-k="ruler"]'); assert.equal((await g.inst()).ruler, false);
  const t0 = (await g.inst()).t; await g.p.waitForTimeout(300); assert.equal((await g.inst()).t, t0, 'paused');
  await press(g, 'step'); assert.ok((await g.inst()).t > t0, 'a step');
  await press(g, 'play'); const t1 = (await g.inst()).t; await g.p.waitForTimeout(300); assert.ok((await g.inst()).t > t1, 'playing');
  await segBtn(g, 'Fast'); assert.equal((await g.inst()).speed, 'fast');
  await press(g, 'describe'); assert.match(await side(g), /The box is \d+\.\d nm wide, with \d+ big purple particles/);
  await press(g, 'empty'); assert.equal((await g.inst()).N, 0);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the keys: the wall, the pumps, heat and cool, lid, hits, stopwatch, empty, pause and step', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'garage' } });
  await g.frame.focus('.stage canvas');
  const k = key => g.p.keyboard.press(key);
  await k('b'); await k('b'); await k('s'); await k('Shift+B');
  let d = await g.inst();
  assert.deepEqual([d.big, d.small], [10, 10]);
  await k('ArrowLeft'); assert.equal((await g.inst()).W, 9500);
  await k('ArrowRight'); await k('Shift+ArrowRight'); assert.equal((await g.inst()).W, 10100);
  await k('h'); await k('h'); assert.equal((await g.inst()).heater, 0.5);
  await k('c'); assert.equal((await g.inst()).heater, 0.25);
  await k('o'); assert.equal((await g.inst()).heater, 0);
  await k('l'); assert.equal((await g.inst()).lid.gap, 500);
  await k('Shift+L'); assert.equal((await g.inst()).lid.gap, 0);
  await k('t'); assert.notEqual((await g.inst()).hits.start, null);
  await k('w'); assert.equal((await g.inst()).watchOn, true);
  await k(' '); assert.equal((await g.inst()).paused, true);
  const t0 = (await g.inst()).t; await k('.'); assert.ok((await g.inst()).t > t0);
  await k('e'); assert.equal((await g.inst()).N, 0);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Gas laws: keep steady (with refusals), the graph and best fit, the table and copy, PV = NkT, predict first', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'laws' } });
  // nothing to keep steady in an empty box
  await pickHold(g, 'T');
  assert.equal((await g.inst()).hold, 'none');
  assert.match(await side(g), /can’t keep that steady with an empty box/);
  await press(g, 'plus50-0', 2);
  await pickHold(g, 'T'); assert.equal((await g.inst()).hold, 'T');
  assert.match(await side(g), /The temperature stays the same/);
  assert.equal(await g.frame.$eval('.side input[data-k="heat"]', x => x.disabled), true, 'no heater while T is held');
  // P against V with T held: a curve, P × V the same
  await segIn(g, 'Along the bottom', 'V');
  for (const n of [0, 2, 2]) { await press(g, 'narrower', n); await press(g, 'record'); }
  let d = await g.inst();
  assert.equal(d.rows, 3); assert.equal(d.fit, 'inv');
  assert.match(await side(g), /Best fit: a curve, P × V = \d+/);
  assert.equal(await g.frame.$$eval('.gg-table tbody tr', x => x.length), 3);
  await press(g, 'copy');
  assert.match((await g.inst()).copied, /^Pressure \(kPa\)\tVolume \(nm³\)\tTemperature \(K\)\tNumber \(particles\)\n/);
  // P against T with V held: a line through zero; in °C it reaches zero near −273 °C
  await press(g, 'clear'); await pickHold(g, 'none'); await press(g, 'wider', 4);
  await pickHold(g, 'V'); assert.equal((await g.inst()).hold, 'V');
  await press(g, 'wider'); assert.match(await g.frame.innerText('.toast'), /The wall is kept steady/);
  await segIn(g, 'Along the bottom', 'T');
  await g.frame.evaluate(() => { const i = window.__brbTest.labInst(); for (const T of [200, 300, 400, 500]) { Gas.setTemperature(i.box(), T); document.querySelector('.side [data-k="record"]').click(); } });
  assert.equal((await g.inst()).fit, 'prop');
  assert.match(await side(g), /straight line through zero, P = \d/);
  await segBtn(g, '°C');
  assert.match(await side(g), /reach zero at −27\d °C/);
  await segBtn(g, 'kelvin');
  // pressure kept by the wall: heat it and the box widens
  await pickHold(g, 'none');
  await g.frame.evaluate(() => { const b = window.__brbTest.labInst().box(); Gas.setWidth(b, 8000); Gas.setTemperature(b, 300); });
  await pickHold(g, 'PV');
  const w0 = (await g.inst()).W;
  await g.frame.evaluate(() => Gas.setTemperature(window.__brbTest.labInst().box(), 450)); await advance(g, 3);
  { const i = await g.inst(); assert.ok(Math.abs(i.W / w0 - 1.5) < 0.02, `one and a half times as wide: ${w0} → ${i.W}, hold ${i.hold}, T ${(await box(g)).T}`); }
  // ... and by heating: more particles, cooler
  await pickHold(g, 'PT');
  const T1 = (await box(g)).T, N1 = (await box(g)).N;
  await press(g, 'plus50-0'); await advance(g, 1);
  assert.ok(Math.abs((await box(g)).T - T1 * N1 / (N1 + 50)) < 3, 'cooled to keep the pressure');
  // PV = NkT with today's numbers
  const s = await side(g);
  assert.match(s, /[\d.]+ kPa × \d+ nm³ = \d+ × k × \d+ K/);
  const [pv, nkt] = [...s.matchAll(/= ([\d.]+) × 10⁻¹⁹ J/g)].map(m => +m[1]);
  assert.ok(Math.abs(pv - nkt) < 0.02, `both sides: ${pv} and ${nkt}`);
  // predict first: covered until shown
  await g.frame.click('.side input[data-k="predict"]');
  assert.match(await side(g), /Pressure: covered/);
  await g.frame.fill('.side [data-k="prediction"]', '500');
  await press(g, 'reveal');
  assert.match(await side(g), /You predicted 500 kPa; the gauge reads \d+ kPa: \d+% off/);
  assert.doesNotMatch(await side(g), /Pressure: covered/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Push and pull: the wall does work (in warms, out cools), its arrow and top speed, sealed or held, the ledger adds up', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'push' } });
  await press(g, 'play');
  // the gas is pumped in at the left wall: let it reach the moving wall (12 nm away) and spread out before pushing
  await advance(g, 80);
  const T0 = (await box(g)).T;
  await press(g, 'push-in', 3); await advance(g, 20);
  let d = await g.inst();
  assert.equal(d.W, 9000); assert.ok(d.T > T0 * 1.06, `warmer: ${T0} → ${d.T}`);   // a flat-box gas squeezed from 12 to 9 nm: T rises about 12/9
  const L = d.ledger;
  assert.ok(L.work > 0);
  assert.ok(Math.abs(L.work + L.heat + L.inout - L.change) < 0.01, 'work + heat + in/out = change');
  assert.match(await side(g), /Work done by the wall: \+\d/);
  await press(g, 'pull-out', 6); await advance(g, 60);
  assert.ok((await g.inst()).T < d.T, 'pulled out: cooler');
  await range(g, 'wall-max', 100); assert.equal((await g.inst()).wallMax, 100);
  await g.frame.click('.side input[data-k="arrow"]'); assert.equal((await g.inst()).arrow, false);
  await segBtn(g, 'Held at one temperature');
  d = await g.inst(); assert.equal(d.held, true); assert.ok(d.thermostat > 0);
  const Th = d.thermostat;
  await press(g, 'push-in', 3); await advance(g, 40);
  d = await g.inst();
  assert.ok(Math.abs(d.T - Th) < 1, 'held'); assert.ok(d.ledger.heat < 0, 'heat went out');
  assert.ok(Math.abs(d.ledger.work + d.ledger.heat + d.ledger.inout - d.ledger.change) < 0.01);
  await press(g, 'ledger-zero'); assert.equal((await g.inst()).ledger.work, 0);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Speeds: speed and energy charts for each kind, zoom, the settled curve, the averages, pump temperature, bumps and one speed', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'speeds' } });
  await segBtn(g, 'Energies'); assert.equal((await g.inst()).chart, 'energy');
  await segBtn(g, 'Speeds');
  for (const [txt, v] of [['Big ones', 'big'], ['Small ones', 'small'], ['All', 'all']]) { await segBtn(g, txt); assert.equal((await g.inst()).show, v); }
  await press(g, 'zoom-in'); assert.equal((await g.inst()).zoom, 1);
  await press(g, 'zoom-out', 2); assert.equal((await g.inst()).zoom, 3);
  await g.frame.click('.side input[data-k="curve"]'); assert.equal((await g.inst()).curve, false);
  assert.match(await side(g), /Big ones \(mass 28 u\): average speed \d+ m\/s, average energy [\d.]+ zJ/);
  assert.match(await side(g), /kT = [\d.]+ zJ/);
  // pump in at a chosen temperature
  await segBtn(g, 'One I choose'); await range(g, 'inject-t', 1000);
  const T0 = (await box(g)).T;
  await press(g, 'plus50-1');
  assert.ok((await box(g)).T > T0 + 100, 'hot ones pumped in');
  // one speed, bumps off: one bar; bumps on: a spread
  await g.frame.click('.side input[data-k="collide"]');
  await press(g, 'one-speed'); await press(g, 'minus50-1'); await press(g, 'minus50-1'); await press(g, 'minus50-1');
  await press(g, 'one-speed'); await advance(g, 30);
  assert.equal((await g.inst()).spread, 1);
  await g.frame.click('.side input[data-k="collide"]'); await advance(g, 60);
  assert.ok((await g.inst()).spread >= 5);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Mixing: each side set, the divider out (button, key, tap), counts, temperatures, markers, flow, trace, half mixed, Graham, mean free path', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'mixing' } });
  await range(g, 'n-0', 50); await range(g, 'm-1', 7); await range(g, 'r-0', 150); await range(g, 'T-1', 600);
  let d = await g.inst();
  assert.deepEqual([d.mix.n[0], d.mix.m[1], d.mix.r[0], d.mix.T[1]], [50, 7, 150, 600]);
  assert.deepEqual([d.mix.sides.left, d.mix.sides.right], [[50, 0], [0, 100]]);
  assert.match(await side(g), /Left gas \(purple\): 50 on the left, 0 on the right/);
  assert.match(await side(g), /Average temperature: left \d+ K, right \d+ K/);
  assert.match(await side(g), /spread 2\.00 times as fast/);
  await g.frame.click('.side input[data-k="trace"]');
  await press(g, 'watch');
  // the divider out from the stage
  await g.click(d.geo.divider.x, d.geo.divider.y);
  assert.equal((await g.inst()).mix.divider, false);
  await advance(g, 120);
  d = await g.inst();
  assert.ok(d.half > 0, 'half mixed'); assert.ok(d.mix.pts > 50, 'the graph');
  assert.ok(d.mix.sides.right[0] > 5 && d.mix.sides.left[1] > 5);
  assert.ok(d.mix.track > 10, 'a traced path');
  const s = await side(g);
  assert.match(s, /Half mixed after [\d.]+ ps/);
  assert.match(s, /Average distance between bumps: [\d.]+ nm measured, [\d.]+ nm expected/);
  assert.ok(d.mix.sides.flow[0].lr > 0 && d.mix.sides.flow[0].rl > 0, 'flow both ways');
  assert.equal(await g.frame.$eval('.side input[data-k="n-0"]', x => x.disabled), true, 'locked once mixing');
  for (const k of ['markers', 'flow', 'scale']) await g.frame.click(`.side input[data-k="${k}"]`);
  d = await g.inst(); assert.deepEqual([d.mix.markers, d.mix.flowArrows, d.mix.scale], [false, false, false]);
  // the key and the button put it back and take it out
  await g.frame.focus('.stage canvas'); await g.p.keyboard.press('d');
  assert.equal((await g.inst()).mix.divider, true);
  await press(g, 'divider'); assert.equal((await g.inst()).mix.divider, false);
  await press(g, 'watch'); assert.ok((await g.inst()).watch >= 119);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Workshop: a tyre, a syringe, a freezer balloon and a hot-air balloon, with the working; the keys change it', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'workshop' } });
  await range(g, 'wk-value', 50);
  let s = await side(g);
  assert.match(s, /Pressure inside: 251 kPa/); assert.match(s, /A tyre gauge reads 150 kPa/);
  assert.match(s, /220 kPa × 323 K ÷ 283 K = 251 kPa/);
  await segBtn(g, 'Syringe'); await range(g, 'wk-value', 20);
  assert.match(await side(g), /60 mL ÷ 20 mL = 304 kPa/);
  await segBtn(g, 'Freezer'); await range(g, 'wk-value', -18);
  assert.match(await side(g), /= 2\.61 L/);
  await segBtn(g, 'Hot-air'); await range(g, 'wk-value', 100);
  assert.match(await side(g), /it can lift 78\d kg/);
  await g.frame.focus('.stage canvas'); await g.p.keyboard.press('ArrowRight');
  assert.equal((await g.inst()).v.hot, 101);
  await segBtn(g, 'atm'); assert.match(await side(g), /Pressure inside: 1\.00 atm/);
  await segBtn(g, 'kPa');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the challenges
// Each: Check first (a wrong or half-done state fails with a reason), then the goal reached, then the done card.
const lvl = (n, o = {}) => open(SLUG, { ...o, params: { chapter: 'challenge', level: n, ...(o.params || {}) } });
const answer = (g, k, v) => g.frame.fill(`.gg-ans[data-ask="${k}"]`, String(v));
const choose = (g, group, text) => g.frame.evaluate(([group, text]) => {
  const grp = [...document.querySelectorAll('.side .gg-field[role="group"]')][group];
  [...grp.querySelectorAll('button')].find(b => b.textContent.trim() === text).click();
}, [group, text]);
const goalNums = async g => [...(await g.frame.innerText('.goal p')).matchAll(/(\d+(?:\.\d+)?)/g)].map(m => +m[1]);

test('challenges 1-6: twice the push, keep the lid on, half the room, warm and wide, heat only, twice the particles', { skip, timeout: 120_000 }, async () => {
  let g = await lvl(1, { width: 390, height: 844 });
  await checkNow(g); assert.match(await fb(g), /needs to be about 1035 kPa/);
  await press(g, 'narrower', 5); await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []); await g.ctx.close();

  g = await lvl(2);
  await checkNow(g); assert.match(await fb(g), /get it above 1600 kPa/);
  await press(g, 'narrower', 5); await press(g, 'plus50-0'); await press(g, 'plus-0', 15);
  // pumped particles come in at random speeds, so the box's temperature wobbles: put it back to 300 K (P = 1708 kPa)
  await g.frame.evaluate(() => Gas.setTemperature(window.__brbTest.labInst().box(), 300));
  await checkNow(g); await done(g); await g.ctx.close();

  g = await lvl(3, { width: 1366, height: 671 });
  assert.match(await side(g), /Pressure: covered/);
  await checkNow(g); assert.match(await fb(g), /Type a pressure/);
  await answer(g, 'p', 600); await checkNow(g); assert.match(await fb(g), /Not that pressure/);
  await answer(g, 'p', 1035); await checkNow(g); assert.match(await fb(g), /half as wide/);
  await press(g, 'narrower', 5); await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []); await g.ctx.close();

  g = await lvl(4);
  assert.equal((await g.inst()).hold, 'PV');
  await answer(g, 'x', 1.5); await checkNow(g); assert.match(await fb(g), /heat it to 450 K/);
  await g.frame.evaluate(() => Gas.setTemperature(window.__brbTest.labInst().box(), 450)); await advance(g, 3);
  await answer(g, 'x', 2); await checkNow(g); assert.match(await fb(g), /Not quite/);
  await answer(g, 'x', 1.5); await checkNow(g); await done(g); await g.ctx.close();

  g = await lvl(5);
  const target = (await goalNums(g))[0];
  assert.equal((await g.inst()).hold, 'V');
  await checkNow(g); assert.match(await fb(g), new RegExp(`needs to be ${target} kPa`));
  const T = await g.frame.evaluate(target => { const b = window.__brbTest.labInst().box(); Gas.setTemperature(b, 300 * target / Gas.pressureIdeal(b)); return Gas.temperature(b); }, target);
  await answer(g, 't', Math.round(T) + 40); await checkNow(g); assert.match(await fb(g), /Read the thermometer/);
  await answer(g, 't', Math.round(T)); await checkNow(g); await done(g); await g.ctx.close();

  g = await lvl(6);
  await checkNow(g); assert.match(await fb(g), /with 50 particles/);
  await press(g, 'narrower'); assert.match(await g.frame.innerText('.toast'), /fixed in this challenge/);
  await press(g, 'plus50-0'); await checkNow(g); await done(g);
  assert.equal((await g.state()).stars.twice, 2, 'one miss: two stars');
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('challenges 7-12: squeeze, pull, who is faster, the same energy, bumps on, mystery gas', { skip, timeout: 120_000 }, async () => {
  let g = await lvl(7, { width: 390, height: 844 });
  await checkNow(g); assert.match(await fb(g), /warm it to 350 K/);
  await range(g, 'heat', 100); assert.equal((await g.inst()).heater, 0, 'no heater');
  await press(g, 'push-in', 3); await advance(g, 20); await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []); await g.ctx.close();

  g = await lvl(8);
  await checkNow(g); assert.match(await fb(g), /cool it below 250 K/);
  // a slow wall: the particles keep catching it, so each one gives up energy (a fast wall lets the gas expand freely)
  await range(g, 'wall-max', 100); await press(g, 'pull-out', 9); await advance(g, 120); await checkNow(g); await done(g); await g.ctx.close();

  g = await lvl(9, { width: 1366, height: 671 });
  await choose(g, 0, 'Big ones'); await answer(g, 'x', 2.6); await checkNow(g); assert.match(await fb(g), /average speeds again/);
  await choose(g, 0, 'Small ones'); await answer(g, 'x', 1.2); await checkNow(g); assert.match(await fb(g), /divide/);
  await answer(g, 'x', 2.6); await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []); await g.ctx.close();

  g = await lvl(10);
  await advance(g, 30);   // the shown averages are smoothed over about 10 ps
  const av = (await g.inst()).av;
  assert.ok(Math.abs(av[0].energy / av[1].energy - 1) < 0.3, `settled: about the same (${av[0].energy}, ${av[1].energy})`);
  await choose(g, 0, 'Big ones’ is higher'); await checkNow(g); assert.match(await fb(g), /average energies again/);
  await choose(g, 0, 'About the same'); await checkNow(g); await done(g); await g.ctx.close();

  g = await lvl(11);
  assert.equal((await g.inst()).spread, 1, 'one speed');
  await choose(g, 0, 'Spreads into a hump'); await checkNow(g); assert.match(await fb(g), /Turn the bumps on/);
  await g.frame.click('.side input[data-k="collide"]'); await advance(g, 40);
  await checkNow(g); await done(g); await g.ctx.close();

  g = await lvl(12);
  const s = await side(g);
  assert.match(s, /Mystery gas \(mass \? u\): average speed \d+ m\/s/);
  const v = +s.match(/Mystery gas \(mass \? u\): average speed (\d+) m\/s/)[1];
  const m = await g.frame.evaluate(v => Gas.massFromSpeed(v, 300), v);
  await answer(g, 'm', Math.round(m * 2)); await checkNow(g); assert.match(await fb(g), /Too heavy/);
  await answer(g, 'm', Math.round(m)); await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('challenges 13-15: mix it fast, mix it slowly, a tyre on a hot road', { skip, timeout: 90_000 }, async () => {
  let g = await lvl(13);
  await checkNow(g); assert.match(await fb(g), /Take the divider out/);
  for (const k of [0, 1]) { await range(g, `n-${k}`, 20); await range(g, `m-${k}`, 4); await range(g, `r-${k}`, 50); await range(g, `T-${k}`, 1000); }
  await press(g, 'divider'); await advance(g, 20);
  await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []); await g.ctx.close();

  g = await lvl(14, { width: 390, height: 844 });
  await press(g, 'divider'); await advance(g, 60);
  await checkNow(g); assert.match(await fb(g), /only [\d.]+ ps/);
  await g.ctx.close();
  g = await lvl(14);
  for (const k of [0, 1]) { await range(g, `n-${k}`, 200); await range(g, `m-${k}`, 64); await range(g, `r-${k}`, 250); await range(g, `T-${k}`, 50); }
  await press(g, 'divider'); await advance(g, 30);
  await checkNow(g); assert.match(await fb(g), /Keep watching/);
  await advance(g, 30); await checkNow(g); await done(g); await g.ctx.close();

  g = await lvl(15, { width: 390, height: 844 });
  const [p1, , t2] = await goalNums(g);
  const p2 = Math.round(p1 * (t2 + 273.15) / 283.15);
  await answer(g, 'p', p1); await checkNow(g); assert.match(await fb(g), /Work in kelvin/);
  await answer(g, 'p', p2); await checkNow(g); assert.match(await fb(g), new RegExp(`warm the road to ${t2} °C`));
  await range(g, 'wk-value', t2); await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

// The pilot's lessons (plan 5a): progress counts challenges passed, never stars; a step locked to one challenge is 1 of 1.
test('progress: one challenge is 1 of 15 and does not end it; locked to one it is 1 of 1 and ends; Guided passes by itself', { skip, timeout: 60_000 }, async () => {
  const pass6 = async g => { await press(g, 'plus50-0'); await checkNow(g); await done(g); };
  const free = await lvl(6);
  await pass6(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 15, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  await free.ctx.close();
  const one = await lvl(6, { params: { lock: 1 } });
  assert.equal(await one.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true, 'no tabs');
  await pass6(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
  const gd = await lvl(1, { params: { mode: 'guided' } });
  await press(gd, 'narrower', 5);
  await done(gd);
  assert.equal((await gd.state()).stars.double, 2, 'guided: two stars');
  await gd.ctx.close();
});
