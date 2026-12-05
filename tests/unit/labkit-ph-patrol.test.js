// pH Patrol (labkit/activities/ph-patrol; plan docs/plans/lab-parity/ph-patrol.md) in real Chromium inside the
// production game frame: the home and About, all seven screens at a Chromebook and a phone (no errors, nothing cut off,
// no page scroll), every item in its depth.json (the liquids, dropper, taps, probe, copy, the ions graph and its
// switches, the dial, the five solutions and three tools, brewing, the titration, the six indicators), the keys, every
// challenge failed and then passed, honest progress and a lesson locked to one challenge.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'ph-patrol';
const SCREENS = ['kitchen', 'ions', 'dial', 'strength', 'brew', 'neutralize', 'indicators'];
const side = g => g.frame.innerText('.side');
const press = (g, k) => g.frame.click(`.side [data-k="${k}"]`);
const segPick = (g, text) => g.frame.evaluate(text => { [...document.querySelectorAll('.side .seg button')].find(b => b.textContent.trim() === text).click(); }, text);
const tick = (g, text, on) => g.frame.evaluate(([text, on]) => { const l = [...document.querySelectorAll('.side label.row')].find(x => x.textContent.trim() === text); const i = l.querySelector('input'); if (i.checked !== on) i.click(); }, [text, on]);
const slide = (g, k, v) => g.frame.evaluate(([k, v]) => { const i = document.querySelector(`.side [data-k="${k}"]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
const call = (g, name, ...args) => g.frame.evaluate(([name, args]) => window.__brbTest.labInst()[name](...args), [name, args]);
const checkNow = g => g.frame.click('.side .btn-go');
const fb = g => g.frame.innerText('.feedback');
const done = g => g.until(() => !!document.querySelector('.done'));
const answer = (g, key, text) => g.frame.evaluate(([key, text]) => { [...document.querySelector(`.side [data-ask="${key}"]`).querySelectorAll('button')].find(b => b.textContent.trim() === text).click(); }, [key, text]);
const type = (g, key, v) => g.frame.fill(`.side input[data-ask="${key}"]`, String(v));
const fits = g => g.frame.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1);

test('home: seven screens, Challenges and About', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Kitchen', 'Ions', 'Dial', 'Strength', 'Brew', 'Neutralize', 'Indicators', 'Challenges', 'Topics', 'Sample learning goals', 'Grades 6-12']) assert.ok(text.includes(s), s);
  assert.deepEqual(await g.frame.$$eval('[data-screen]', x => x.map(b => b.dataset.screen)), [...SCREENS, 'challenge']);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('every screen opens clean on a Chromebook (1366 x 671) and a phone (390 x 844): no errors, no page scroll, the tabs in rows of three', { skip, timeout: 120_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (const sc of SCREENS) {
      const g = await open(SLUG, { width, height, params: { chapter: sc } });
      await g.p.waitForTimeout(150);
      assert.equal(await fits(g), true, `${sc} at ${width}`);
      const box = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return [r.width, r.height]; });
      assert.ok(box[0] > 300 && box[1] > 300, `${sc} at ${width}: the bench has room (${box})`);
      assert.ok((await g.inst()).geo, `${sc} at ${width}: laid out`);
      if (sc === 'kitchen') assert.equal(await g.frame.evaluate(() => new Set([...document.querySelectorAll('.lab-top .seg button')].slice(0, 3).map(b => Math.round(b.getBoundingClientRect().top))).size), 1, 'the first row of tabs holds three');
      assert.deepEqual(g.errors, [], `${sc} at ${width}`);
      await g.ctx.close();
    }
  }
});

test('Kitchen: liquids, colors in words, dropper, taps, autofill, mixing, the probe, the number, the copy, notes and describe', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'kitchen' } });
  let d = await g.inst();
  assert.equal(d.V, 0.5); assert.equal(d.liquid, 'orangeJuice');
  assert.equal(await g.frame.$$eval('.side [data-k="liquid"] option', x => x.length), 22);
  // battery acid and drain cleaner: the same bright yellow, a safety note each
  await g.frame.selectOption('.side [data-k="liquid"]', 'batteryAcid');
  assert.match(await side(g), /Battery acid looks bright yellow/); assert.match(await side(g), /Safety: it burns skin/);
  await g.frame.selectOption('.side [data-k="liquid"]', 'drainCleaner');
  assert.match(await side(g), /Drain cleaner looks bright yellow/);
  assert.match(await side(g), /Unblocks sinks/, 'where you meet it');
  // the probe: no reading until it is in; dragging it into the beaker reads pH 13.00
  assert.match(await side(g), /Dip the probe in to read the pH/);
  d = await g.inst();
  await g.drag(d.geo.park.x, d.geo.park.y - 60, d.geo.probeIn.x, d.geo.probeIn.y - 40);
  d = await g.inst();
  assert.equal(d.dipped, true);
  assert.match(await side(g), /pH 13\.00: basic/); assert.match(await side(g), /times more hydroxide than hydronium/);
  // the number hidden
  await tick(g, 'Show the pH number', false);
  assert.match(await side(g), /pH \?: basic/);
  await tick(g, 'Show the pH number', true);
  // autofill: picking fills to 0.5 L; Keep what's in mixes
  await segPick(g, 'Keep what’s in');
  await g.frame.selectOption('.side [data-k="liquid"]', 'batteryAcid');
  await press(g, 'drop');
  d = await g.inst();
  assert.ok(Math.abs(d.V - 0.52) < 1e-9 && d.parts.batteryAcid > 0 && d.parts.drainCleaner > 0, 'mixed');
  assert.match(await side(g), /In the beaker: 0\.50 L drain cleaner, 0\.02 L battery acid/);
  // the keys on the bench: D squirts, W adds water, X drains, P lifts the probe, C keeps a copy
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('d'); await g.p.keyboard.press('w'); await g.p.keyboard.press('x');
  d = await g.inst();
  assert.ok(Math.abs(d.V - 0.54) < 1e-9, `keys: ${d.V}`);
  await g.p.keyboard.press('p');
  assert.equal((await g.inst()).probeIn, false);
  await g.p.keyboard.press('p');
  // the water tap and the drain run while open (0 to 0.25 L/s)
  await press(g, 'empty');
  assert.equal((await g.inst()).V, 0);
  await slide(g, 'water', 0.25);
  await g.until(() => window.__brbTest.labInst().debug().V > 0.3);
  await slide(g, 'water', 0);
  d = await g.inst();
  assert.deepEqual(Object.keys(d.parts), ['water']); assert.ok(d.waterIn > 0.3);
  assert.match(await side(g), /pH 7\.00: neutral/);
  await slide(g, 'drain', 0.25);
  await g.until(() => window.__brbTest.labInst().debug().V < 0.1);
  await slide(g, 'drain', 0);
  // the copy, and how many times more acidic: lemon juice beside lemon juice made ten times the volume
  await segPick(g, 'Fill to 0.5 L');
  await g.frame.selectOption('.side [data-k="liquid"]', 'lemonJuice');
  await press(g, 'copy');
  assert.ok((await g.inst()).copy, 'a copy beside it');
  await call(g, 'drainOut', 0.45); await call(g, 'add', 'water', 0.45);
  assert.match(await side(g), /The copy is 10\.00 times more acidic than the beaker/);
  await press(g, 'describe');
  const said = await g.frame.innerText('.pp-said');
  assert.match(said, /The beaker holds 0\.50 L/); assert.match(said, /lemon juice/); assert.match(said, /pale yellow/); assert.match(said, /copy/);
  assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /Keys: D adds a squirt/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Ions: markers with values, per liter or whole beaker, log or even with zoom, dots, magnifier, counts, the ladder, pH hidden', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'ions' } });
  let text = await side(g);
  assert.match(text, /pH 7\.00: neutral/); assert.match(text, /As much hydronium as hydroxide/);
  assert.match(text, /H₃O⁺ 1\.0 × 10⁻⁷ mol\/L, OH⁻ 1\.0 × 10⁻⁷ mol\/L, water 5\.5 × 10¹ mol\/L/);
  assert.ok((await g.inst()).geo.graph, 'the graph');
  await g.frame.selectOption('.side [data-k="liquid"]', 'vinegar');
  assert.match(await side(g), /H₃O⁺ 1\.3 × 10⁻³ mol\/L/);
  await segPick(g, 'Whole beaker');
  assert.match(await side(g), /H₃O⁺ 6\.3 × 10⁻⁴ mol,/);
  // log, then even with its zoom buttons
  assert.equal(await g.frame.$eval('[data-k="zoom-in"]', b => b.disabled), true, 'zoom is for the even scale');
  await segPick(g, 'Even');
  let d = await g.inst();
  assert.equal(d.scale, 'lin'); assert.equal(d.zoom, -3);
  await press(g, 'zoom-in'); await press(g, 'zoom-out'); await press(g, 'zoom-out');
  assert.equal((await g.inst()).zoom, -2);
  await segPick(g, 'Log');
  await tick(g, 'Show the values', false);
  assert.equal(await g.frame.$eval('.pp-vals', x => x.hidden), true);
  await tick(g, 'Particle counts', true);
  assert.match(await side(g), /In the beaker: 3\.8 × 10²⁰ hydronium ions, .* and 1\.7 × 10²⁵ water molecules/);
  await segPick(g, 'In beaker'); assert.equal((await g.inst()).dots, 'beaker');
  await segPick(g, 'Magnifier');
  await tick(g, 'Water molecules too', true);
  d = await g.inst();
  assert.deepEqual([d.dots, d.waterMol], ['lens', true]);
  assert.match(await side(g), /Red-orange circles are hydronium/, 'the dots named in words');
  await segPick(g, 'Ten-times ladder'); assert.equal((await g.inst()).graph, 'ladder');
  await tick(g, 'Show the pH', false);
  assert.equal(await g.frame.$eval('.pp-read', x => x.hidden), true);
  // the dropper, taps and beaker are the kitchen's
  await press(g, 'drop');
  assert.ok(Math.abs((await g.inst()).V - 0.52) < 1e-9);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Dial: up and down (held goes fast), keys, -1 to 15, dragging an ion moves the other, clear liquid', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'dial' } });
  await press(g, 'ph-up');
  assert.equal((await g.inst()).pH, 7.01);
  // hold: it keeps going
  const b = await g.frame.$('.side [data-k="ph-down"]'); const r = await b.boundingBox();
  const fr = await g.frame.frameElement(); const off = await fr.boundingBox();
  await g.p.mouse.move(off.x + r.x + r.width / 2, off.y + r.y + r.height / 2); await g.p.mouse.down(); await g.p.waitForTimeout(900); await g.p.mouse.up();
  assert.ok((await g.inst()).pH < 6.8, 'held, it ran down');
  await g.frame.focus('.stage canvas');
  for (let i = 0; i < 20; i++) await g.p.keyboard.press('PageDown');
  assert.equal((await g.inst()).pH, -1, 'down to -1');
  for (let i = 0; i < 20; i++) await g.p.keyboard.press('PageUp');
  assert.equal((await g.inst()).pH, 15, 'up to 15');
  await g.p.keyboard.press('Shift+ArrowDown');
  assert.equal((await g.inst()).pH, 14.9);
  // drag the hydronium marker to 1e-3: pH 3, and hydroxide follows to 1e-11
  let d = await g.inst();
  const m = d.geo.marks.H3O, gr = d.geo.graph, y3 = gr.y + ((2 - -3) / 18) * gr.h;
  await g.drag(m.x, m.y, m.x, y3);
  d = await g.inst();
  assert.ok(Math.abs(d.pH - 3) < 0.05, `dragged to ${d.pH}`);
  assert.ok(Math.abs(Math.log10(d.oh) + 11) < 0.05, 'hydroxide moved with it');
  const t = await side(g);
  assert.match(t, /stays clear whatever its pH/);
  await segPick(g, 'Whole beaker'); await segPick(g, 'Even'); await press(g, 'zoom-out');
  await tick(g, 'Particle counts', true); await segPick(g, 'Magnifier');
  d = await g.inst();
  assert.deepEqual([d.unit, d.scale, d.counts, d.dots], ['mol', 'lin', true, 'lens']);
  assert.match(await side(g), /hydronium ions/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Strength: five solutions (textbook pH), real examples, views, equation arrows, percent split, probe, paper with its key, bulb', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'strength' } });
  const want = { Water: 7, 'Strong acid': 2, 'Weak acid': 4.5, 'Strong base': 12, 'Weak base': 9.5 };
  for (const [name, ph] of Object.entries(want)) { await segPick(g, name); assert.ok(Math.abs((await g.inst()).pH - ph) < 0.01, name); }
  await segPick(g, 'Strong acid');
  let d = await g.inst();
  assert.equal(d.eq, 'HA + H₂O → H₃O⁺ + A⁻', 'one arrow for strong');
  assert.match(await side(g), /About 100% of the acid has split/);
  await segPick(g, 'Weak acid');
  assert.equal((await g.inst()).eq, 'HA + H₂O ⇌ H₃O⁺ + A⁻', 'two for weak');
  assert.match(await side(g), /About 0\.32% of the acid has split/);
  await segPick(g, 'Strong base'); assert.equal((await g.inst()).eq, 'MOH → M⁺ + OH⁻');
  await segPick(g, 'Weak base'); assert.equal((await g.inst()).eq, 'B + H₂O ⇌ BH⁺ + OH⁻');
  await segPick(g, 'Real example');
  assert.equal((await g.inst()).eq, 'NH₃ + H₂O ⇌ NH₄⁺ + OH⁻'); assert.match(await side(g), /Ammonia \(in window cleaner\)/);
  await segPick(g, 'Weak acid'); assert.equal((await g.inst()).eq, 'CH₃COOH + H₂O ⇌ H₃O⁺ + CH₃COO⁻');
  await segPick(g, 'General');
  // the views and the particles named in words
  await tick(g, 'Water molecules too', true);
  assert.match(await side(g), /Olive green: HA \(the acid, not split\)/);
  for (const v of ['Graph', 'Liquid only', 'Particles']) { await segPick(g, v); }
  assert.equal((await g.inst()).view, 'particles');
  // the three tools, one at a time: each reads only once dipped
  assert.match(await side(g), /Dip the tool in/);
  await press(g, 'dip');
  assert.match(await side(g), /pH 4\.50: acidic/);
  await segPick(g, 'pH paper');
  assert.equal(await g.frame.$eval('.pp-paperkey', x => x.hidden), false, 'the color key');
  assert.match(await side(g), /The key, in words: 0 to 2 red/);
  await g.frame.focus('.stage canvas'); await g.p.keyboard.press('d');
  assert.match(await side(g), /The paper turned yellow-green: about pH 5|The paper turned orange: about pH 5|The paper turned yellow: about pH 5/);
  await segPick(g, 'Bulb tester');
  await press(g, 'dip');
  assert.match(await side(g), /The bulb is dim/);
  await segPick(g, 'Strong acid'); assert.match(await side(g), /The bulb is bright/);
  await segPick(g, 'Water'); assert.match(await side(g), /The bulb is dark/);
  await press(g, 'describe');
  assert.match(await g.frame.innerText('.pp-said'), /A beaker of Water/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Brew: acid or base, 0.001 to 1 mol/L, strong or weak with K 1e-10 to 1e2 shown or hidden, a copy beside it', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'brew' } });
  await slide(g, 'conc', -3);
  let d = await g.inst();
  assert.ok(Math.abs(d.C - 0.001) < 1e-9);
  assert.match(await side(g), /0\.0010 mol\/L/);
  await segPick(g, 'Strong');
  assert.ok(Math.abs((await g.inst()).pH - 3) < 0.01);
  assert.equal(await g.frame.$eval('[data-k="k"]', i => i.disabled), true);
  await press(g, 'copy');
  await segPick(g, 'Weak');
  await slide(g, 'k', 2); await slide(g, 'k', -10);
  d = await g.inst();
  assert.ok(Math.abs(d.K - 1e-10) < 1e-20);
  assert.match(await side(g), /weaker or stronger/, 'K hidden');
  await tick(g, 'Show the strength number (K)', true);
  assert.match(await side(g), /K = 1\.0 × 10⁻¹⁰/);
  assert.match(await side(g), /Yours: pH .*Copy: pH 3\.00/);
  await segPick(g, 'Base'); await slide(g, 'conc', 0);
  assert.ok((await g.inst()).pH > 7);
  for (const v of ['Graph', 'Liquid only']) await segPick(g, v);
  await segPick(g, 'pH paper'); await press(g, 'dip');
  assert.match(await side(g), /The paper turned/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Neutralize: drops, mL and the tap, the curve, the end point, indicators, base in the flask, weak acid, particles', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'neutralize' } });
  assert.match(await side(g), /0\.00 mL added: pH 1\.00/);
  await press(g, 'drop'); await press(g, 'ml');
  assert.equal((await g.inst()).added, 1.05);
  await g.frame.focus('.stage canvas'); await g.p.keyboard.press('m'); await g.p.keyboard.press('d');
  assert.equal((await g.inst()).added, 2.1);
  await press(g, 'stream');
  await g.until(() => window.__brbTest.labInst().debug().added > 4);
  await press(g, 'stream');
  let d = await g.inst();
  assert.equal(d.stream, false); assert.ok(d.pts > 3, 'the curve has points');
  assert.match(await side(g), /Bromothymol blue is yellow/);
  await call(g, 'addML', 25 - d.added);
  assert.match(await side(g), /25\.00 mL added: pH 7\.00/); assert.match(await side(g), /Bromothymol blue is green/);
  await tick(g, 'Mark the end point', true);
  assert.match(await side(g), /End point: 25\.0 mL/);
  await g.frame.selectOption('.side [data-k="indicator"]', 'phenolphthalein');
  await press(g, 'ml');
  assert.match(await side(g), /Phenolphthalein is magenta/);
  await tick(g, 'Particles', false); assert.equal((await g.inst()).particles, false);
  await g.frame.focus('.stage canvas'); await g.p.keyboard.press('r');
  assert.equal((await g.inst()).added, 0);
  await segPick(g, 'Weak');
  assert.match(await side(g), /weak acid/); await call(g, 'addML', 12.5);
  assert.ok(Math.abs((await g.inst()).pH - 4.76) < 0.03, 'half way: pKa');
  await segPick(g, 'Base');
  d = await g.inst();
  assert.deepEqual([d.flask, d.added], ['base', 0]); assert.ok(d.pH > 12.9);
  assert.match(await side(g), /strong base .* in the flask; 0\.100 mol\/L weak acid/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Indicators: six indicators, every color in words, litmus papers, all six side by side, any liquid, the keys', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'indicators' } });
  const want = { cabbage: /Red cabbage juice in lemon juice turns red/, litmus: /red litmus paper is red and blue litmus paper is red\. Blue turned red: an acid/, phenolphthalein: /colorless/, bromothymol: /turns yellow/, methylOrange: /turns red/, universal: /turns red/ };
  for (const [id, re] of Object.entries(want)) { await g.frame.selectOption('.side [data-k="indicator"]', id); assert.match(await side(g), re, id); }
  assert.match(await side(g), /Universal indicator: red near pH 1/, 'its colors in words');
  await g.frame.selectOption('.side [data-k="liquid"]', 'drainCleaner');
  assert.match(await side(g), /turns violet/);
  await g.frame.selectOption('.side [data-k="indicator"]', 'litmus');
  assert.match(await side(g), /Red turned blue: a base/);
  await segPick(g, 'All six');
  assert.match(await side(g), /Red cabbage juice: yellow; Litmus: blue; Phenolphthalein: magenta; Bromothymol blue: blue; Methyl orange: yellow; Universal indicator: violet/);
  await segPick(g, 'One indicator');
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight'); assert.equal((await g.inst()).ind, 'phenolphthalein');
  await g.p.keyboard.press('ArrowUp'); assert.equal((await g.inst()).liquid, 'bleach');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the challenges
// Each one: Check on the opening state fails with a reason, then the right state passes. A drawn challenge's question
// is the instance's q (debug()).
const SOLVE = {
  async 1(g) {   // sort the shelf
    const q = (await g.inst()).q;
    await checkNow(g); assert.match(await fb(g), /Not in order yet/);
    const want = q.ids.slice().sort((a, b) => PH[a] - PH[b]);
    await g.frame.evaluate(want => {
      for (let i = 0; i < want.length; i++) {
        for (;;) { const lis = [...document.querySelectorAll('.pp-order li')]; const j = lis.findIndex(l => l.dataset.id === want[i]); if (j <= i) break; lis[j].querySelector('[data-move="up"]').click(); }
      }
    }, want);
  },
  async 2(g) {   // acidic, neutral or basic
    const q = (await g.inst()).q;
    assert.equal((await g.inst()).hide.kind, true);
    for (const id of q.ids) await answer(g, id, 'neutral');
    await checkNow(g); assert.match(await fb(g), /Look again at/);
    for (const id of q.ids) await answer(g, id, PH[id] < 7 ? 'acidic' : PH[id] > 7 ? 'basic' : 'neutral');
  },
  async 3(g) {   // coffee to pH 6
    await checkNow(g); assert.match(await fb(g), /Squirt some coffee in first/);
    await call(g, 'add', 'coffee', 0.1); await checkNow(g); assert.match(await fb(g), /still too acidic/);
    await call(g, 'add', 'water', 0.9);
  },
  async 4(g) {   // never past 7
    await checkNow(g); assert.match(await fb(g), /at least 1\.15 L/);
    await slide(g, 'water', 0.25);
    await g.until(() => window.__brbTest.labInst().debug().V >= 1.19);
    await answer(g, 'p', 'Go past 7');
    await checkNow(g); assert.match(await fb(g), /does it ever pass 7/);
    await answer(g, 'p', 'Get close to 7');
  },
  async 5(g) {   // ten times less acidic
    await checkNow(g); assert.match(await fb(g), /still too acidic|Type how many liters/);
    await call(g, 'add', 'water', 0.9);
    await type(g, 'w', 0.5); await checkNow(g); assert.match(await fb(g), /how much is in it now/);
    await type(g, 'w', '0.9');
  },
  async 6(g) {   // cabbage detective
    const q = (await g.inst()).q;
    for (const k of 'ABC') await answer(g, k, NAME[q.cands[0]]);
    await checkNow(g); assert.match(await fb(g), /Look again at tube/);
    for (let i = 0; i < 3; i++) await answer(g, 'ABC'[i], NAME[q.ids[i]]);
  },
  async 7(g) {   // turn it green
    await call(g, 'addML', 20); await checkNow(g); assert.match(await fb(g), /still acidic/);
    for (let i = 0; i < 5; i++) await press(g, 'ml');
    await type(g, 'ml', 24); await checkNow(g); assert.match(await fb(g), /Read the burette again/);
    await type(g, 'ml', 25);
  },
  async 8(g) {   // read the ions
    const p = (await g.inst()).q.pH;
    assert.equal(await g.frame.$eval('.pp-vals', x => x.hidden), true, 'the values are hidden');
    await type(g, 'h', `1e-${p + 1}`); await type(g, 'oh', '1'); await checkNow(g); assert.match(await fb(g), /10 to the minus pH/);
    await type(g, 'h', `1 x 10^-${p}`); await type(g, 'oh', `1e-${14 - p}`);
  },
  async 9(g) {   // dial it in
    const e = (await g.inst()).q.e;
    assert.match(await side(g), /The pH is hidden/);
    await type(g, 'ph', 14 + e); await checkNow(g); assert.match(await fb(g), /set \[OH⁻\]/);
    await call(g, 'setPH', 14 + e);
  },
  async 10(g) {  // ocean check
    await type(g, 'x', '1.26'); await checkNow(g); assert.match(await fb(g), /exactly 8\.10/);
    await g.frame.focus('.stage canvas');
    for (let i = 0; i < 10; i++) await g.p.keyboard.press('ArrowDown');
    await type(g, 'x', '2'); await checkNow(g); assert.match(await fb(g), /divide/);
    await type(g, 'x', '26%');
  },
  async 11(g) {  // mystery bottle
    const sol = (await g.inst()).q.sol, names = { water: 'Water', strongAcid: 'Strong acid', weakAcid: 'Weak acid', strongBase: 'Strong base', weakBase: 'Weak base' };
    assert.equal((await g.inst()).view, 'liquid'); assert.doesNotMatch(await g.frame.getAttribute('.stage canvas', 'aria-label'), /HA|MOH/);
    await answer(g, 's', names[sol === 'water' ? 'strongAcid' : 'water']); await checkNow(g); assert.match(await fb(g), /Check the pH again|test the bulb/);
    await answer(g, 's', names[sol]);
  },
  async 12(g) {  // same pH, different acid
    await checkNow(g); assert.match(await fb(g), /Keep a copy/);
    await call(g, 'setBrew', { kind: 'acid', strong: true, logC: -3 }); await press(g, 'copy');
    await call(g, 'setBrew', { strong: false, logK: -4, logC: -1.96 });
    await answer(g, 'd', 'The bulb'); await checkNow(g); assert.match(await fb(g), /What else is in the weak one/);
    await answer(g, 'd', 'Acid dissolved');
  },
  async 13(g) {  // strong or concentrated
    await call(g, 'setBrew', { kind: 'acid', strong: true, logC: -3 }); await press(g, 'copy');
    await call(g, 'setBrew', { strong: false, logK: -6, logC: -1 });
    await answer(g, 'c', 'Not always'); await checkNow(g); assert.match(await fb(g), /needs a lower pH/);
    await call(g, 'setBrew', { logK: -4, logC: 0 });
    await answer(g, 'c', 'True'); await checkNow(g); assert.match(await fb(g), /the evidence/);
    await answer(g, 'c', 'Not always');
  },
  async 14(g) {  // find the end point
    const C = (await g.inst()).q.C;
    assert.equal((await g.inst()).C, null, 'the concentration is hidden');
    await type(g, 'c', (C * 1.2).toFixed(3)); await checkNow(g); assert.match(await fb(g), /curve jumps/);
    await call(g, 'addML', (C * 25) / 0.1);
    await type(g, 'c', C);
  },
  async 15(g) {  // halfway: pKa
    const Ka = (await g.inst()).q.Ka;
    await type(g, 'pka', 7); await checkNow(g); assert.match(await fb(g), /half the end point/);
    await call(g, 'addML', 12.5);
    await type(g, 'pka', (await g.inst()).pH.toFixed(2));
    assert.ok(Math.abs((await g.inst()).pH + Math.log10(Ka)) < 0.1);
  },
};
let PH = null, NAME = null;
test('every challenge: Check fails with a reason on the opening state, then the right bench passes it (on a phone for some)', { skip, timeout: 150_000 }, async () => {
  const A = await import('../../labkit/models/acidbase.js');
  const S = (await import('../../labkit/activities/ph-patrol/strings.js')).default.en;
  PH = Object.fromEntries(A.LIQUID_IDS.map(id => [id, A.LIQUIDS[id].pH]));
  NAME = Object.fromEntries(A.LIQUID_IDS.map(id => [id, S['liq.' + id]]));
  for (let level = 1; level <= 15; level++) {
    const g = await open(SLUG, level % 4 === 0 ? { width: 390, height: 844, params: { chapter: 'challenge', level } } : { params: { chapter: 'challenge', level } });
    assert.equal((await g.state()).view, 'level');
    await SOLVE[level](g);
    await checkNow(g);
    await done(g);
    assert.equal(Object.keys((await g.state()).stars).length, 1, `challenge ${level} passed`);
    assert.equal(await fits(g), true, `challenge ${level}: no page scroll`);
    assert.deepEqual(g.errors, [], `challenge ${level}`);
    await g.ctx.close();
  }
});

test('Guided passes by itself; a drawn challenge draws anew each time', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 3, mode: 'guided' } });
  await call(g, 'add', 'coffee', 0.1); await call(g, 'add', 'water', 0.9);
  await done(g);
  assert.equal((await g.state()).stars.coffee6, 2);
  await g.ctx.close();
  const seen = new Set();
  for (let i = 0; i < 4; i++) { const s = await open(SLUG, { params: { chapter: 'challenge', level: 1 } }); seen.add(JSON.stringify((await s.inst()).q.ids)); await s.ctx.close(); }
  assert.ok(seen.size >= 2, 'new liquids');
});

test('progress: one challenge is 1 of 15 and does not end it; locked to one it is 1 of 1 and ends, with no tabs or Home', { skip, timeout: 60_000 }, async () => {
  const pass3 = async g => { await call(g, 'add', 'coffee', 0.1); await call(g, 'add', 'water', 0.9); await checkNow(g); await done(g); };
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 3 } });
  await pass3(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 15, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  assert.equal((await free.state()).stars.coffee6, 3);
  await free.ctx.close();
  const one = await open(SLUG, { width: 390, height: 844, params: { chapter: 'challenge', level: 3, lock: 1 } });
  assert.equal(await one.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true);
  await pass3(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
  const scr = await open(SLUG, { params: { chapter: 'neutralize', lock: 1 } });
  assert.equal(await scr.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true);
  await scr.ctx.close();
});
