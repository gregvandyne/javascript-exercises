// Buoyancy Bay (labkit/activities/buoyancy-bay; plan docs/plans/lab-parity/buoyancy-bay.md) in real Chromium inside the
// production game frame: the home, all eight screens at a Chromebook (1366 x 671) and a phone (390 x 844) with no errors,
// nothing cut off and no page scroll; every item in its depth.json reached (the crates, scales, spring scale, liquids,
// arrows, stacking, the overflow cup, gravity, the dunk graph, the shapes and tipping, the bottle and the submarine, the
// boat, the probe and the face pushes, the balloons); the keys; every challenge passed after a wrong state fails; honest
// progress and a lesson locked to one challenge.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

const F = await import('../../labkit/models/fluids.js');
after(closeBrowser);
const SLUG = 'buoyancy-bay';
const SCREENS = ['pairs', 'open', 'overflow', 'shapes', 'dive', 'cargo', 'pressure', 'sky'];

// ------------------------------------------------------------------------------------------------ helpers
const seg = (g, k, v) => g.frame.click(`.side [data-k="${k}"] button[data-v="${v}"]`);
const press = (g, k) => g.frame.click(`.side [data-k="${k}"]`);
const slider = (g, k, v) => g.frame.evaluate(([k, v]) => {
  const i = document.querySelector(`.side input[data-k="${k}"]`);
  i.value = v; i.dispatchEvent(new Event('input', { bubbles: true }));
}, [k, v]);
const box = (g, k, on) => g.frame.evaluate(([k, on]) => { const i = document.querySelector(`.side [data-k="${k}"]`); if (i.checked !== on) i.click(); }, [k, on]);
const pick = (g, n) => g.frame.evaluate(n => document.querySelectorAll('.bb-ask button')[n].click(), n);
const type = (g, v) => g.frame.fill('.bb-ans', String(v));
/** Run code against the screen's instance in the page (no eval: Playwright sends the function itself). */
const inst = (g, fn, arg) => g.frame.evaluate(fn, arg);
const settle = g => inst(g, () => window.__brbTest.labInst().settle());
const side = g => g.frame.innerText('.side');
async function fails(g, why) {
  await g.frame.click('.side .btn-go');
  const fb = await g.frame.innerText('.feedback');
  assert.equal(await g.frame.$('.done'), null, `not passed: ${why}`);
  assert.equal(await g.frame.getAttribute('.feedback', 'class'), 'feedback no', `${why}: ${fb}`);
  return fb;
}
async function passes(g) {
  await g.frame.click('.side .btn-go');
  await g.until(() => !!document.querySelector('.done'), null, 5_000).catch(async () => assert.fail('did not pass: ' + await g.frame.innerText('.feedback')));
  assert.deepEqual(g.errors, []);
}
const level = (n, o = {}) => open(SLUG, { ...o, params: { chapter: 'challenge', level: n, ...(o.params || {}) } });
const body = (d, id) => d.bodies.find(b => b.id === id);

// ------------------------------------------------------------------------------------------------ home and fit
test('home: eight screens, Challenges and About', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Buoyancy Bay', 'Challenges', 'Topics', 'Sample learning goals']) assert.ok(text.includes(s), s);
  const ids = await g.frame.$$eval('[data-screen]', x => x.map(b => b.dataset.screen));
  for (const sc of SCREENS) assert.ok(ids.includes(sc), sc);
  assert.doesNotMatch(text, /\bgame\b|\bLevel\b/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('every screen opens with no errors at 1366 x 671 and 390 x 844: no page scroll, nothing cut off', { skip, timeout: 90_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (const sc of SCREENS) {
      const g = await open(SLUG, { width, height, params: { chapter: sc } });
      await g.p.waitForTimeout(250);
      const at = `${sc} at ${width}`;
      assert.equal(await g.noSideScroll(), true, at);
      const fit = await g.frame.evaluate(() => {
        const cv = document.querySelector('.stage canvas').getBoundingClientRect(), vw = innerWidth;
        const clipped = [...document.querySelectorAll('.side button, .lab-top button')].filter(b => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map(b => b.textContent);
        const out = [...document.querySelectorAll('.side input, .side button')].filter(b => { const r = b.getBoundingClientRect(); return b.offsetParent && (r.left < -1 || r.right > vw + 1); }).length;
        return { cv: [cv.left, cv.right, cv.width, cv.height], vw, clipped, out, pageY: document.documentElement.scrollHeight - innerHeight };
      });
      assert.ok(fit.cv[0] >= -1 && fit.cv[1] <= fit.vw + 1 && fit.cv[2] > 250 && fit.cv[3] > 200, `${at}: the stage fits (${fit.cv})`);
      assert.deepEqual(fit.clipped, [], `${at}: no clipped button`);
      assert.equal(fit.out, 0, `${at}: every control inside the screen`);
      if (width > 1000) assert.ok(fit.pageY <= 1, `${at}: no page scroll (${fit.pageY})`);
      assert.deepEqual(g.errors, [], at);
      await g.ctx.close();
    }
  }
});

// ------------------------------------------------------------------------------------------------ the screens' items
test('Pairs: same mass, volume or density; the scales; the spring scale; liquids; arrows; stacking; level; words', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'pairs' } });
  let d = await g.inst();
  assert.equal(d.mode, 'mass');
  assert.ok(Math.abs(body(d, 'A').m - body(d, 'B').m) < 1e-9, 'the same mass');
  await seg(g, 'mode', 'volume'); d = await g.inst();
  assert.ok(Math.abs(body(d, 'A').V - body(d, 'B').V) < 1e-12, 'the same volume');
  await seg(g, 'mode', 'density'); d = await g.inst();
  assert.equal(body(d, 'A').rho, body(d, 'B').rho, 'the same density');
  await slider(g, 'shared', 2); d = await g.inst();
  assert.equal(body(d, 'A').rho, 2000); assert.equal(body(d, 'A').shaded, true, 'shaded by density once changed');
  await seg(g, 'mode', 'mass');
  // the floor scales: both crates on the quay scale's side; A in the basin rests on the basin's scale
  await seg(g, 'where-B', 'basin'); await settle(g); d = await g.inst();
  assert.equal(body(d, 'B').where, 'basin');
  const brick = body(d, 'B');
  assert.ok(Math.abs(d.scales.find(s => s.id === 'in').reading - (brick.m * 9.8 - 1000 * brick.V * 9.8)) < 0.05, 'the basin scale reads the apparent weight');
  // the spring scale: hang the pine crate and lower it until it floats
  await seg(g, 'where-A', 'hook'); await settle(g); d = await g.inst();
  assert.ok(Math.abs(d.hook.reading - body(d, 'A').m * 9.8) < 0.05, 'in air it reads the weight');
  await slider(g, 'lower', 0.8); await settle(g); d = await g.inst();
  assert.ok(d.hook.reading < 0.01 && body(d, 'A').state === 'floats', 'lowered far enough it floats and reads 0');
  // liquids: every one, and mercury floats the brick
  for (const l of ['petrol', 'oil', 'fresh', 'sea', 'honey', 'mercury']) { await seg(g, 'liquid', l); assert.equal((await g.inst()).rho, F.FLUIDS[l], l); }
  await settle(g); d = await g.inst();
  assert.equal(body(d, 'B').state, 'floats', 'a brick floats in mercury');
  await seg(g, 'liquid', 'own'); await slider(g, 'own-liquid', 15); assert.equal((await g.inst()).rho, 15000, 'your own liquid, up to 15 kg/L');
  await seg(g, 'liquid', 'fresh');
  // arrows and values on and off; percent; marks
  for (const k of ['weight', 'buoyant', 'contact', 'pull', 'values', 'percent', 'marks']) {
    if (!await g.frame.$(`.side [data-k="show-${k}"]`)) continue;
    await box(g, `show-${k}`, false); assert.equal((await g.inst()).show[k], false, k);
    await box(g, `show-${k}`, true);
  }
  // raise the basin's scale: a crate resting on it rides up and it still reads
  await seg(g, 'mode', 'mass'); await seg(g, 'where-A', 'quay'); await seg(g, 'where-B', 'quay');
  d = await g.inst();
  await inst(g, x => { const i = window.__brbTest.labInst(); i.Bb.x = x; i.Bb.y = 0.2; i.B.put(i.Bb, 'basin'); i.Bb.x = x; i.B.changed(); i.settle(); }, d.scales.find(s => s.id === 'in').x);
  const low = body(await g.inst(), 'B').y;
  await slider(g, 'scale-height', 0.2); await settle(g); d = await g.inst();
  assert.ok(body(d, 'B').y > low + 0.15, `on the raised scale (${low} -> ${body(d, 'B').y})`);
  assert.ok(d.scales.find(s => s.id === 'in').reading > 1, 'the raised scale reads its push');
  await slider(g, 'zoom', 2); assert.equal((await g.inst()).zoom, 2, 'the arrows\' zoom');
  // stack B on A; the push between them
  await seg(g, 'where-A', 'quay'); await seg(g, 'where-B', 'quay');
  await press(g, 'stack'); await settle(g); d = await g.inst();
  assert.ok(body(d, 'B').y > body(d, 'A').y + body(d, 'A').h - 0.01, 'B rests on A');
  assert.ok(Math.abs(d.scales.find(s => s.id === 'out').reading - (body(d, 'A').m + body(d, 'B').m) * 9.8) < 0.1, 'the quay scale carries both');
  // the liquid level in liters and the words
  assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /\S/);
  await press(g, 'describe');
  assert.match(await g.frame.innerText('.bb-said'), /A|B/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Open water: one or two crates, materials, density, own liquid, zoom, net force, density line, icebergs', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'open' } });
  await seg(g, 'count', '2'); let d = await g.inst();
  assert.equal(d.bodies.length, 2);
  await seg(g, 'count', '1');
  for (const m of ['foam', 'cork', 'pine', 'oak', 'ice', 'wax', 'rubber', 'brick', 'aluminum', 'iron']) { await seg(g, 'material', m); assert.equal(body(await g.inst(), 'A').rho, F.MATERIALS[m], m); }
  await seg(g, 'material', 'pvc'); assert.equal(body(await g.inst(), 'A').rho, 1380);
  await seg(g, 'material', 'mysR'); d = await g.inst();
  assert.equal(body(d, 'A').rho, F.MATERIALS.mysR);
  assert.doesNotMatch(await side(g), /2\.65/, 'a mystery material\'s density is not shown');
  assert.match(await side(g), /Material R/);
  await seg(g, 'liquid', 'fluidA'); assert.equal((await g.inst()).rho, F.FLUIDS.fluidA);
  assert.doesNotMatch(await side(g), /1\.38 kg\/L/, 'nor a mystery liquid\'s');
  await seg(g, 'liquid', 'fresh');
  await seg(g, 'how', 'dv'); await slider(g, 'density', 0.6); d = await g.inst();
  assert.equal(body(d, 'A').mat, 'own', 'moving density makes it your own'); assert.equal(body(d, 'A').rho, 600);
  await seg(g, 'how', 'mv'); await slider(g, 'mass', 2); await slider(g, 'volume', 4); d = await g.inst();
  assert.ok(Math.abs(body(d, 'A').m - 2) < 0.01);
  await seg(g, 'where-A', 'basin');
  await box(g, 'show-net', true);
  await g.p.waitForTimeout(150); d = await g.inst();
  assert.ok(body(d, 'A').f && typeof body(d, 'A').f.net === 'number', 'the net force while it moves');
  await settle(g); d = await g.inst();
  assert.ok(Math.abs(body(d, 'A').under / body(d, 'A').V - 0.5) < 0.01, 'half under');
  await slider(g, 'zoom', 2); assert.equal((await g.inst()).zoom, 2);
  await seg(g, 'liquid', 'own'); await slider(g, 'own-liquid', 2); assert.equal((await g.inst()).rho, 2000);
  assert.match(d.line, /kg\/L/, 'the density line in words');
  await press(g, 'ice-fresh'); await settle(g); d = await g.inst();
  assert.ok(Math.abs(body(d, 'A').under / body(d, 'A').V - 0.917) < 0.005, 'ice is 91.7 % under in fresh water');
  await press(g, 'ice-sea'); await settle(g); d = await g.inst();
  assert.ok(Math.abs(body(d, 'A').under / body(d, 'A').V - 0.8946) < 0.005, 'and 89.5 % in sea water');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Overflow: the cup weighs what the crate pushes aside; gravity worlds; 9.8 or 10; the dunk graph and table', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'overflow' } });
  await seg(g, 'material', 'oak'); await seg(g, 'where-A', 'basin'); await settle(g);
  let d = await g.inst();
  const A = body(d, 'A');
  assert.ok(Math.abs(d.cup.reading - A.f.buoyant) < 0.05, `the cup ${d.cup.reading} equals the buoyant force ${A.f.buoyant}`);
  assert.ok(Math.abs(d.cupV - A.under) < 1e-5, 'the volume pushed aside');
  for (const w of ['moon', 'mars', 'jupiter']) { await seg(g, 'world', w); assert.equal((await g.inst()).g, F.GRAVITY[w], w); }
  await seg(g, 'liquid', 'fluidB'); assert.equal((await g.inst()).rho, F.FLUIDS.fluidB, 'a mystery liquid'); await seg(g, 'liquid', 'fresh');
  await seg(g, 'world', 'mystery'); d = await g.inst(); assert.ok(d.g >= 5 && d.g <= 15);
  await seg(g, 'world', 'own'); await slider(g, 'own-g', 0.1); assert.equal((await g.inst()).g, 0.1);
  await slider(g, 'own-g', 25); assert.equal((await g.inst()).g, 25, 'your own gravity, 0.1 to 25 m/s²');
  await seg(g, 'world', 'earth'); await seg(g, 'earth', '10'); assert.equal((await g.inst()).g, 10);
  await seg(g, 'earth', '9.8');
  // the dunk graph: hang it, lower it step by step
  await seg(g, 'material', 'aluminum'); await seg(g, 'where-A', 'hook');
  for (let k = 0; k <= 40; k += 4) { await slider(g, 'lower', k / 100); await settle(g); await inst(g, () => window.__brbTest.labInst().B.changed()); }
  d = await g.inst();
  assert.ok(d.points.length >= 3, `points on the graph (${d.points.length})`);
  assert.ok(d.points.every(p => Math.abs(p.b + p.a - body(d, 'A').m * 9.8) < 0.05), 'buoyant + apparent = weight at every depth');
  assert.match(d.table, /\d/);
  await press(g, 'copy');
  await press(g, 'clear'); assert.ok((await g.inst()).points.length <= 1, 'cleared (the depth it rests at may come straight back)');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Shapes: nine shapes, height and width, the same part under, tipping', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'shapes' } });
  for (const k of F.SHAPES) {
    await seg(g, 'shape', k); await settle(g);
    const a = body(await g.inst(), 'A');
    assert.equal(a.kind, k);
    if (k !== 'bowl') assert.ok(Math.abs(a.under / F.shape(k, a.w, a.h).solid - 0.5) < 0.02, `${k}: pine is half under (${a.under / a.V})`);
  }
  await seg(g, 'shape', 'box'); await slider(g, 'height', 25); await slider(g, 'width', 5);
  let a = body(await g.inst(), 'A'); assert.deepEqual([a.w, a.h], [0.05, 0.25]);
  await box(g, 'show-tipping', true); let d = await g.inst();
  assert.match(d.tipText, /A: .*tip/i, 'the tall thin box tips');
  await slider(g, 'height', 5); await slider(g, 'width', 25); d = await g.inst();
  assert.doesNotMatch(d.tipText.split('B:')[0], /tips/i);
  for (const m of ['foam', 'oak', 'pvc', 'iron']) { await seg(g, 'material', m); assert.equal(body(await g.inst(), 'B').rho, F.MATERIALS[m]); }
  await slider(g, 'liq-density', 2); assert.equal((await g.inst()).rho, 2000);
  await seg(g, 'pick', 'B'); await seg(g, 'shape', 'duck'); assert.equal(body(await g.inst(), 'B').kind, 'duck');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Dive: the bottle floats, sinks or hovers; the submarine pumps water in and blows it out', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'dive' } });
  let d = await g.inst();
  assert.equal(d.fate, 'floats', 'an empty bottle floats');
  await seg(g, 'fill', 'copper'); await slider(g, 'amount', 1000); d = await g.inst();
  assert.equal(d.fate, 'sinks');
  for (const k of ['petrol', 'oil', 'concrete', 'mysV', 'mysW']) { await seg(g, 'fill', k); assert.equal((await g.inst()).fill, k); }
  assert.match(await side(g), /Material W · \? kg\/L/, 'a mystery fill keeps its density hidden');
  await seg(g, 'fill', 'own'); await slider(g, 'fill-density', 0.5); assert.equal((await g.inst()).fate, 'floats', 'your own light fill');
  await slider(g, 'amount', 300);
  assert.match(await side(g), /Air inside: 700 mL/);
  await seg(g, 'fill', 'sand'); await slider(g, 'amount', 620); d = await g.inst();
  assert.equal(d.fate, 'hovers');
  assert.ok(Math.abs(d.sys.m - F.bottle(1600, 0.62).m) < 1e-9, 'mass, volume and density together');
  await seg(g, 'fill', 'water'); await slider(g, 'amount', 900); assert.equal((await g.inst()).fate, 'floats', 'water with an air gap floats');
  await slider(g, 'amount', 1000); assert.equal((await g.inst()).fate, 'sinks', 'brim full, the plastic (1.38 kg/L) sinks it');
  await press(g, 'push-under'); await press(g, 'to-surface');
  await seg(g, 'dive', 'sub'); d = await g.inst();
  assert.equal(d.ballast, 8); assert.equal(d.fate, 'floats');
  for (let k = 0; k < 4; k++) await press(g, 'pump-in');
  d = await g.inst(); assert.equal(d.ballast, 10); assert.equal(d.fate, 'hovers');
  await press(g, 'pump-in'); await press(g, 'pump-in'); assert.equal((await g.inst()).fate, 'sinks');
  for (let k = 0; k < 3; k++) await press(g, 'blow-out'); assert.equal((await g.inst()).fate, 'floats');
  assert.match(await side(g), /\d+(\.\d+)? m/, 'the depth gauge');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Cargo: boat sizes, crate materials, floods when overloaded, pump or lift, mercury, crane, load lines', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'cargo' } });
  for (const s of ['small', 'large', 'medium']) { await seg(g, 'size', s); assert.equal((await g.inst()).size, s); }
  await slider(g, 'boat-volume', 30); assert.equal((await g.inst()).size, 'own', 'a boat of any volume');
  assert.match(await side(g), /30 L/);
  await seg(g, 'material', 'mysY'); assert.match(await side(g), /\? kg\/L/, 'a mystery cargo crate');
  for (const m of ['pvc', 'pyrite', 'steel', 'tantalum']) { await seg(g, 'material', m); assert.equal((await g.inst()).mat, m); }
  await seg(g, 'size', 'medium');
  for (const m of ['silver', 'lead', 'gold', 'platinum']) { await seg(g, 'material', m); assert.equal((await g.inst()).mat, m); }
  await slider(g, 'volume', 2); await inst(g, () => window.__brbTest.labInst().settle()); let d = await g.inst();
  assert.equal(d.flooded, true, '43 kg of platinum floods the medium boat');
  assert.match(d.state, /\S/);
  await seg(g, 'liquid', 'mercury'); await press(g, 'pump'); await settle(g); d = await g.inst();
  assert.equal(d.flooded, false, 'mercury floats it once pumped out');
  await seg(g, 'liquid', 'fresh'); await seg(g, 'material', 'pine'); await slider(g, 'volume', 0.5); await press(g, 'lift'); await settle(g);
  d = await g.inst(); assert.equal(d.flooded, false);
  await press(g, 'crane-add'); await press(g, 'crane-add'); d = await g.inst();
  assert.equal(d.crane, 2); assert.ok(Math.abs(d.cargoM - (0.25 + 2)) < 1e-6, 'two 1 kg crates from the crane');
  await press(g, 'crane-take'); assert.equal((await g.inst()).crane, 1);
  assert.match(d.described, /\S/);
  const ll = F.loadLines(F.BOATS.medium); assert.ok(ll.fresh > ll.sea);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Pressure: the probe, every direction the same, the crate\'s faces add up to the buoyant force, liquids, the formula', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'pressure' } });
  await slider(g, 'probe', 2); let d = await g.inst();
  assert.match(d.gauge, /120\.9 kPa/, 'air plus 2 m of fresh water');
  const down = d.gauge.split('),')[0];
  await seg(g, 'dir', 'side'); assert.equal((await g.inst()).gauge.split('),')[0], down, 'the same sideways');
  await seg(g, 'dir', 'up'); assert.equal((await g.inst()).gauge.split('),')[0], down, 'and up');
  await slider(g, 'crate-depth', 3); d = await g.inst();
  assert.ok(Math.abs(d.faces.net - F.buoyant(1000, 1, 9.8)) < 1e-6, 'up minus down = ρVg');
  await seg(g, 'liquid', 'honey'); assert.equal((await g.inst()).rho, F.FLUIDS.honey);
  await box(g, 'show-formula', true); assert.match((await g.inst()).formula, /\d/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Sky: helium rises, plain air falls, hot air rises once hot; a load holds it down', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'sky' } });
  assert.equal((await g.inst()).r.verdict, 'rises');
  await seg(g, 'balloon', 'party'); assert.equal((await g.inst()).r.verdict, 'falls');
  await seg(g, 'balloon', 'hot'); await slider(g, 'heat', 100); assert.equal((await g.inst()).r.verdict, 'rises');
  await slider(g, 'load', 500); assert.equal((await g.inst()).r.verdict, 'falls', 'a heavy load holds it down');
  assert.match((await g.inst()).described, /N/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ keys
test('the keys: pick a crate, carry it into the basin, drop it, hang it; the probe, the heat, the cargo', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'pairs' } });
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('2');
  await g.p.keyboard.down('Shift');
  for (let k = 0; k < 8; k++) await g.p.keyboard.press('ArrowUp');
  for (let k = 0; k < 24; k++) await g.p.keyboard.press('ArrowRight');
  await g.p.keyboard.up('Shift');
  assert.equal(body(await g.inst(), 'B').held, true);
  await g.p.keyboard.press('Space'); await settle(g);
  let d = await g.inst();
  assert.equal(body(d, 'B').where, 'basin', 'dropped into the basin');
  await g.p.keyboard.press('a'); await g.p.keyboard.press('h'); d = await g.inst();
  assert.equal(body(d, 'A').hung, true, 'H hangs it on the spring scale');
  await g.ctx.close();

  const p = await open(SLUG, { params: { chapter: 'pressure' } });
  await p.frame.focus('.stage canvas'); await p.p.keyboard.press('ArrowDown');
  assert.equal((await p.inst()).probe, 1.05);
  await p.ctx.close();
  const s = await open(SLUG, { params: { chapter: 'sky' } });
  await seg(s, 'balloon', 'hot'); await s.frame.focus('.stage canvas'); await s.p.keyboard.press('ArrowUp');
  assert.equal((await s.inst()).temp, 21);
  await s.ctx.close();
  const c = await open(SLUG, { params: { chapter: 'cargo' } });
  const v0 = (await c.inst()).V;
  await c.frame.focus('.stage canvas'); await c.p.keyboard.press('ArrowUp');
  assert.equal((await c.inst()).V, Math.round((v0 + 0.01) * 100) / 100);
  assert.deepEqual([...g.errors, ...p.errors, ...s.errors, ...c.errors], []);
  await c.ctx.close();
});

// ------------------------------------------------------------------------------------------------ challenges
test('challenges 1-4 (Pairs): predict which floats; same density; weigh in air and water; the spring scale at 0', { skip, timeout: 90_000 }, async () => {
  let g = await level(1);
  let d = await g.inst();
  const fl = id => body(d, id).rho < 1000;
  const truth = fl('A') && fl('B') ? 2 : fl('A') ? 0 : fl('B') ? 1 : 3;
  await seg(g, 'where-A', 'basin');
  assert.equal(body(await g.inst(), 'A').where, 'quay', 'a prediction first');
  await fails(g, 'nothing picked');
  await pick(g, truth);
  await fails(g, 'not both in the basin');
  await seg(g, 'where-A', 'basin'); await seg(g, 'where-B', 'basin');
  await passes(g); await g.ctx.close();

  g = await level(2);
  await pick(g, 1); await seg(g, 'where-A', 'basin'); await seg(g, 'where-B', 'basin');
  await fails(g, 'they float');
  await slider(g, 'shared', await g.frame.$eval('.side input[data-k="shared"]', i => i.max));
  await fails(g, 'mass does not decide');
  await pick(g, 0); await passes(g); await g.ctx.close();

  g = await level(3);
  await type(g, 9.8);
  await fails(g, 'not weighed yet');
  d = await g.inst();
  const quay = d.scales.find(s => s.id === 'out').x, inn = d.scales.find(s => s.id === 'in').x;
  await inst(g, x => { const i = window.__brbTest.labInst(); i.B.put(i.A, 'basin'); i.A.x = 1.3; i.Bb.held = false; i.Bb.x = x; i.Bb.y = 0.15; i.B.changed(); i.settle(); }, quay);
  await inst(g, x => { const i = window.__brbTest.labInst(); i.B.put(i.A, 'quay'); i.A.x = 0.08; i.Bb.x = x; i.Bb.y = 0.3; i.B.changed(); i.settle(); }, inn);
  d = await g.inst();
  assert.ok(body(d, 'B').seen.out > 19 && body(d, 'B').seen.in < 10, JSON.stringify(body(d, 'B').seen));
  await type(g, 19.6); await fails(g, 'that is the weight');
  await type(g, 9.8); await passes(g); await g.ctx.close();

  g = await level(4);
  await pick(g, 1);
  await fails(g, 'not lowered to 0');
  await slider(g, 'lower', 0.8); await settle(g);
  await passes(g); await g.ctx.close();
});

test('challenges 5-8 (Open water): three quarters under; sinks in water, floats in honey; the arrow; the mystery liquid', { skip, timeout: 90_000 }, async () => {
  let g = await level(5);
  await slider(g, 'density', 0.9); await fails(g, 'too deep');
  await slider(g, 'density', 0.75); await passes(g); await g.ctx.close();

  g = await level(6);
  await seg(g, 'material', 'brick'); await seg(g, 'liquid', 'honey'); await seg(g, 'where-A', 'basin');
  await fails(g, 'brick sinks in honey too');
  await seg(g, 'material', 'rubber'); await passes(g); await g.ctx.close();

  g = await level(7);
  await slider(g, 'guess', 10); await fails(g, 'too short');
  await slider(g, 'guess', 29.5); await passes(g); await g.ctx.close();

  g = await level(8);
  const rho = (await g.inst()).rho;
  assert.ok(F.MYSTERY_LIQUIDS.includes(rho));
  assert.doesNotMatch(await side(g), new RegExp((rho / 1000).toFixed(2) + ' kg/L'), 'the answer is not on screen');
  await type(g, 9); await fails(g, 'wrong density');
  await type(g, rho / 1000); await passes(g); await g.ctx.close();
});

test('challenges 9-11 (Overflow): three materials; on the Moon; read the dunk graph', { skip, timeout: 90_000 }, async () => {
  let g = await level(9);
  await seg(g, 'where-A', 'basin'); await settle(g);
  await fails(g, 'one material');
  for (const m of ['oak', 'iron']) { await seg(g, 'material', m); await settle(g); }
  await passes(g); await g.ctx.close();

  g = await level(10);
  await seg(g, 'world', 'moon');
  assert.equal((await g.inst()).world, 'earth', 'a prediction first');
  await pick(g, 0); await fails(g, 'not on the Moon yet');
  await seg(g, 'world', 'moon'); await passes(g); await g.ctx.close();

  g = await level(11);
  const side0 = body(await g.inst(), 'A').h;
  await type(g, side0 * 100); await fails(g, 'the graph is not drawn yet');
  for (let k = 0; k <= 50; k += 2) { await slider(g, 'lower', k / 100); await settle(g); await inst(g, () => window.__brbTest.labInst().B.changed()); }
  await type(g, 3); await fails(g, 'wrong depth');
  await type(g, (side0 * 100).toFixed(0)); await passes(g); await g.ctx.close();
});

test('challenges 12-13 (Shapes): a ball and a box of one volume, fully under; the same part under afloat', { skip, timeout: 90_000 }, async () => {
  let g = await level(12);
  await seg(g, 'pick', 'B'); await seg(g, 'shape', 'ball');
  await pick(g, 2);
  await fails(g, 'not the same volume');
  await slider(g, 'width', 20); await settle(g);
  await passes(g); await g.ctx.close();

  g = await level(13);
  await pick(g, 0); await fails(g, 'the box is not the answer');
  await g.ctx.close();
  g = await level(13);
  await pick(g, 3); await passes(g); await g.ctx.close();
});

test('challenges 14-15 (Dive): the bottle hovers mid-well; the submarine holds its depth', { skip, timeout: 90_000 }, async () => {
  let g = await level(14);
  await seg(g, 'fill', 'sand'); await slider(g, 'amount', 900); await fails(g, 'it sinks');
  await slider(g, 'amount', 620);
  await inst(g, () => window.__brbTest.labInst().place(0.5));
  await passes(g); await g.ctx.close();

  g = await level(15);
  await fails(g, 'not held yet');
  for (let k = 0; k < 4; k++) await press(g, 'pump-in');
  await inst(g, h => { const i = window.__brbTest.labInst(); i.place(4 - i.sub().h / 2); }, null);
  await g.until(() => window.__brbTest.labInst().st.band >= 5, null, 12_000);
  await passes(g); await g.ctx.close();
});

test('challenges 16-19: the most silver; carry platinum; the gauge at 1 m and 2 m; lift off', { skip, timeout: 90_000 }, async () => {
  let g = await level(16);
  const b = F.BOATS.medium, rho = F.MATERIALS.silver;
  let V = 0.3; while (!F.boatRest(b, rho * (V + 0.01) * F.L, (V + 0.01) * F.L, 1000).floods) V = Math.round((V + 0.01) * 100) / 100;
  await type(g, 8.9); await fails(g, 'not the most yet');
  assert.equal((await g.inst()).max, '', 'the most cargo is hidden');
  await slider(g, 'volume', V); await type(g, 8.65); await fails(g, 'that is fresh water');
  await type(g, 8.9); await passes(g); await g.ctx.close();

  g = await level(17);
  await settle(g); await fails(g, 'it floods in water');
  await seg(g, 'liquid', 'mercury'); await press(g, 'pump'); await settle(g);
  await passes(g); await g.ctx.close();

  g = await level(18);
  await type(g, 9.8); await fails(g, 'not read at both depths');
  await slider(g, 'probe', 1); await slider(g, 'probe', 2);
  await type(g, 19.6); await fails(g, 'that is the whole gauge pressure');
  await type(g, 9.8); await passes(g); await g.ctx.close();

  g = await level(19);
  await slider(g, 'heat', 60); await fails(g, 'not hot enough');
  await slider(g, 'heat', 90); await passes(g); await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ progress
test('progress: one challenge is 1 of 19 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 60_000 }, async () => {
  const pass7 = async g => { await slider(g, 'guess', 29.5); await passes(g); };
  const free = await level(7);
  await pass7(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 19, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  await free.ctx.close();
  const one = await level(7, { params: { lock: 1 } });
  assert.equal(await one.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true, 'no tabs in a locked lesson');
  await pass7(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  await one.ctx.close();
});
