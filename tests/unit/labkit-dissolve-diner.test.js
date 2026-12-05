// Dissolve Diner (labkit/activities/dissolve-diner; docs/plans/lab-parity/dissolve-diner.md) in real Chromium inside the
// production game frame: the home and About; every item in its depth.json reached on its screen (REACH below: a depth
// item with no entry fails); the keys; all fourteen challenges, each failed first and then passed, with honest progress;
// a lesson locked to one challenge; Guided passing by itself; and every screen and challenge fitting a Chromebook (1366 x
// 671) and a phone (390 x 844) with no page scroll and nothing off the stage.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'dissolve-diner';
const DEPTH = JSON.parse(fs.readFileSync(`labkit/activities/${SLUG}/depth.json`, 'utf8'));

// ------------------------------------------------------------------------------------------------ helpers
const side = g => g.frame.innerText('.side');
const txt = (g, k) => g.frame.$eval(`.side [data-k="${k}"]`, x => (x.hidden ? '' : x.textContent));
const press = (g, k) => g.frame.click(`.side [data-k="${k}"]`);
const pressN = (g, k, n) => g.frame.evaluate(([k, n]) => { for (let i = 0; i < n; i++) document.querySelector(`.side [data-k="${k}"]`).click(); }, [k, n]);
const pick = (g, k, v) => g.frame.click(`.side [data-k="${k}"] button[data-v="${v}"]`);
const tick = (g, k, on) => g.frame.evaluate(([k, on]) => { const i = document.querySelector(`.side [data-k="${k}"]`); if (i.checked !== on) i.click(); }, [k, on]);
const range = (g, k, v) => g.frame.evaluate(([k, v]) => { const i = document.querySelector(`.side input[data-k="${k}"]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
const keys = async (g, ...ks) => { await g.frame.focus('.stage canvas'); for (const k of ks) await g.p.keyboard.press(k); };
const wait = (g, ms) => g.p.waitForTimeout(ms);
/** The stage's pixel at (x, y) in its own coordinates: [r, g, b]. */
const pixel = (g, x, y) => g.frame.evaluate(([x, y]) => {
  const cv = document.querySelector('.stage canvas'), k = cv.width / cv.getBoundingClientRect().width;
  return [...cv.getContext('2d').getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
}, [x, y]);
const dark = p => p[0] + p[1] + p[2];
const checkNow = g => g.frame.click('.side .btn-go');
const fb = g => g.frame.innerText('.feedback');
const done = g => g.until(() => !!document.querySelector('.done'));

test('home: four screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Counter', 'Recipe', 'Dilute', 'Heat', 'Challenges', 'Topics', 'Sample learning goals', 'Molarity', 'Grades 7-12']) assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ every depth item
// One entry per depth.json item, run in order on its screen's page.
const REACH = {
  counter: {
    'a beaker that holds up to one liter, marked in liters or milliliters': async g => {
      assert.equal((await g.inst()).b.waterL, 0.5);
      await pick(g, 'marks', 'mL'); assert.equal((await g.inst()).marks, 'mL');
      await tick(g, 'show-volume', true); assert.match(await txt(g, 'volume'), /500 mL/);
      await pick(g, 'marks', 'L'); assert.match(await txt(g, 'volume'), /0\.500 L/);
      await keys(g, 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W');
      assert.equal((await g.inst()).b.waterL, 1, 'never past 1 L');
    },
    'a tap that pours water in, its flow set by a slider': async g => {
      await keys(g, 'Shift+D', 'Shift+D', 'Shift+D', 'Shift+D', 'Shift+D');   // back to 0.5 L
      await range(g, 'flow-in', 0.25); await wait(g, 400); await range(g, 'flow-in', 0);
      const w = (await g.inst()).b.waterL; assert.ok(w > 0.53 && w < 1, `poured: ${w}`);
      assert.match(await g.frame.innerText('.side'), /Water tap/);
    },
    'a tap at the bottom that drains the solution, its flow set by a slider; the crystals stay': async g => {
      await pick(g, 'shelf', 'permanganate'); await pressN(g, 'shake', 10);   // 0.5 mol: past the limit
      const before = await g.inst(); assert.ok(before.solid > 0);
      await range(g, 'flow-out', 0.25); await wait(g, 400); await range(g, 'flow-out', 0);
      const after = await g.inst();
      assert.ok(after.b.waterL < before.b.waterL, 'drained');
      assert.ok(Math.abs(after.solid - before.solid) < 1e-9, 'the crystals stayed');
      assert.ok(Math.abs(after.Mw - 0.48) < 1e-9, 'still at the limit');
    },
    'a lamp that makes water evaporate while its slider is held, springing back to off when let go': async g => {
      const w0 = (await g.inst()).b.waterL;
      await range(g, 'flow-evap', 0.25); await wait(g, 300);
      assert.ok((await g.inst()).b.waterL < w0);
      await g.frame.evaluate(() => document.querySelector('.side input[data-k="flow-evap"]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
      assert.deepEqual([(await g.inst()).flow.evap, await g.frame.$eval('.side input[data-k="flow-evap"]', i => +i.value)], [0, 0], 'sprang back');
      await press(g, 'remove'); await keys(g, 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W');
      await keys(g, 'Shift+D', 'Shift+D', 'Shift+D', 'Shift+D', 'Shift+D');
      assert.equal((await g.inst()).b.waterL, 0.5);
    },
    'a shelf of eight lab solutes and four kitchen ones (drink mix, table sugar, table salt, baking soda), each with its color swatch': async g => {
      assert.equal(await g.frame.$$eval('.side [data-k="shelf"] button .dd-sw', x => x.length), 11);
      assert.equal(await g.frame.$eval('.side [data-k="shelf"] button[data-v="copper"] .dd-sw', x => x.style.background), 'rgb(30, 111, 217)');
      const names = await g.frame.$$eval('.side [data-k="shelf"] button', b => b.map(x => x.textContent));
      assert.equal(names.length, 11);
      for (const n of ['Drink mix', 'Table sugar', 'Table salt', 'Baking soda', 'Potassium permanganate', 'Copper sulfate']) assert.ok(names.includes(n), n);
    },
    'a shaker of the solid: shake it over the beaker or press Shake': async g => {
      await pick(g, 'shelf', 'copper');
      const d = await g.inst();
      await g.drag(d.geo.disp.x, d.geo.disp.y, d.geo.bx + d.geo.bw * 0.8, d.geo.disp.y);
      await g.drag(d.geo.bx + d.geo.bw * 0.8, d.geo.disp.y, d.geo.bx + d.geo.bw * 0.2, d.geo.disp.y);
      const m = (await g.inst()).b.mol; assert.ok(m > 0, 'shaken in by dragging');
      await press(g, 'shake'); assert.ok(Math.abs((await g.inst()).b.mol - m - 0.05) < 1e-9, 'Shake adds 0.05 mol');
    },
    'a dropper of strong stock solution: hold to drip or squeeze once': async g => {
      await press(g, 'remove');
      await pick(g, 'form', 'solution');
      const w0 = (await g.inst()).b.waterL;
      await press(g, 'squeeze');
      let d = await g.inst(); assert.ok(Math.abs(d.b.waterL - w0 - 0.002) < 1e-9 && Math.abs(d.b.mol - 0.002) < 1e-9, 'one squeeze: 2 mL of 1.00 mol/L');
      await pick(g, 'probe', 'dropper');
      assert.equal(await txt(g, 'reading'), '—', 'no drip yet, no reading');
      const box = await g.frame.$eval('.side [data-k="drip"]', b => { b.scrollIntoView(); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      const fr = await (await g.p.$('iframe')).boundingBox();
      await g.p.mouse.move(fr.x + box.x, fr.y + box.y); await g.p.mouse.down();
      await g.until(() => window.__brbTest.labInst().debug().dripping);
      await wait(g, 300);
      assert.match(await txt(g, 'reading'), /1\.000 mol\/L/, 'the meter reads the drip: the stock');
      await g.p.mouse.up();
      d = await g.inst(); assert.equal(d.dripping, false); assert.ok(d.b.mol > 0.004, 'dripped');
      assert.equal(await txt(g, 'reading'), '—', 'no drip, no reading');
      await pick(g, 'probe', 'beaker');
    },
    'remove the solute and keep the water': async g => {
      const w = (await g.inst()).b.waterL;
      await press(g, 'remove');
      const d = await g.inst(); assert.equal(d.b.mol, 0); assert.equal(d.b.waterL, w);
      await pick(g, 'form', 'solid');
      await keys(g, ...Array(6).fill('Shift+W'), ...Array(5).fill('Shift+D'));   // back to 0.5 L (the drops brought water)
      assert.equal((await g.inst()).b.waterL, 0.5);
    },
    'no more than seven moles in the beaker': async g => {
      await pick(g, 'shelf', 'salt'); await pressN(g, 'shake', 150);
      assert.equal((await g.inst()).b.mol, 7);
      assert.match(await side(g), /at most 7 moles/);
      await press(g, 'remove');
    },
    "the solution's color gets deeper as it gets stronger": async g => {
      await pick(g, 'shelf', 'copper'); await pressN(g, 'shake', 2);
      await wait(g, 150);
      let d = await g.inst(); const x = d.geo.bx + d.geo.bw * 0.4, y = d.geo.by + d.geo.bh - 30;
      const weak = await pixel(g, x, y);
      await pressN(g, 'shake', 10); await wait(g, 150);
      const strong = await pixel(g, x, y);
      assert.ok(dark(strong) < dark(weak) - 60, `deeper: ${weak} -> ${strong}`);
    },
    'crystals settle on the bottom when no more will dissolve': async g => {
      await pressN(g, 'shake', 6);   // 0.9 mol in 0.5 L: past 0.69
      const d = await g.inst(); assert.ok(d.solid > 0 && d.saturated);
      assert.match(await txt(g, 'solid'), /Crystals on the bottom: [\d.]+ g/);
    },
    'a saturated sign': async g => { assert.match(await txt(g, 'solid'), /^Saturated/); assert.match(await g.frame.innerText('.live'), /Saturated/); },
    "a meter with a probe for the beaker, the dropper's drip, the drain's stream and the water tap, and nothing when it is in the air": async g => {
      assert.match(await txt(g, 'reading'), /1\.380 mol\/L/);
      await pick(g, 'probe', 'tap'); assert.equal(await txt(g, 'reading'), '—', 'the tap is off');
      await range(g, 'flow-in', 0.05); assert.match(await txt(g, 'reading'), /0\.000 mol\/L/, 'tap water reads zero');
      await range(g, 'flow-in', 0);
      await pick(g, 'probe', 'drain'); await range(g, 'flow-out', 0.01); assert.match(await txt(g, 'reading'), /1\.380 mol\/L/, 'the drain stream reads the beaker');
      await range(g, 'flow-out', 0);
      // drag the probe into the air, then into the beaker
      let d = await g.inst();
      await g.drag(d.geo.probe.x, d.geo.probe.y, d.geo.w - 20, d.geo.h - 10);
      d = await g.inst(); assert.equal(d.probe.spot, 'air'); assert.equal(await txt(g, 'reading'), '—');
      await g.drag(d.geo.probe.x, d.geo.probe.y, d.geo.bx + d.geo.bw / 2, d.geo.by + d.geo.bh - 20);
      assert.equal((await g.inst()).probe.spot, 'beaker');
      await keys(g, 'm'); assert.equal((await g.inst()).probe.spot, 'tap', 'M moves the probe');
      await pick(g, 'probe', 'beaker');
    },
    'the meter in mol/L, g/L, percent by mass or ppm': async g => {
      await pick(g, 'unit', 'gL'); assert.match(await txt(g, 'reading'), /220\.3 g\/L/);
      await pick(g, 'unit', 'pct'); assert.match(await txt(g, 'reading'), /18\.\d\d % by mass/);
      await pick(g, 'unit', 'ppm'); assert.match(await txt(g, 'reading'), /18\d,\d{3} ppm/);
      await pick(g, 'unit', 'mol');
    },
    "divide by the water's volume or by the whole solution's volume, and the difference shown": async g => {
      assert.match(await txt(g, 'rule-diff'), /By the water: 1\.380 mol\/L\. By the whole solution: 1\.3\d\d mol\/L, [\d.]+ % lower/);
      await pick(g, 'rule', 'solution');
      const d = await g.inst(); assert.equal(d.rule, 'solution'); assert.ok(d.M < d.Mw);
      await pick(g, 'rule', 'water');
    },
    "the solution's volume, shown or hidden": async g => {
      await tick(g, 'show-volume', false); assert.equal(await txt(g, 'volume'), '');
      await tick(g, 'show-volume', true); assert.match(await txt(g, 'volume'), /Volume: 0\.50\d L/);   // (the taps ran a moment)
    },
    'the dissolved solute in grams and in moles, shown or hidden': async g => {
      assert.equal(await txt(g, 'amount'), '');
      await tick(g, 'show-amount', true); assert.match(await txt(g, 'amount'), /Dissolved: 11\d\.\d g \(0\.69\d mol\)/);
    },
    'a balance under the beaker': async g => { assert.match(await txt(g, 'balance'), /Balance: 6\d\d\.\d g/); },
    "each solute's limit and temperature": async g => { assert.match(await txt(g, 'limit'), /Copper sulfate dissolves up to 1\.38 mol per liter of water at 25 °C/); },
    'a particle window: solute dots in a small cube of the solution': async g => {
      await tick(g, 'show-particles', true);
      const n = await txt(g, 'particles'); assert.match(n, /14 solute particles/);
      await keys(g, 'Shift+D'); assert.equal(await txt(g, 'particles'), n, 'draining keeps the count');
      await keys(g, 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W', 'Shift+W'); assert.notEqual(await txt(g, 'particles'), n, 'water changes it');
      assert.ok((await g.inst()).geo.parts);
    },
    'record the meter as a line over time': async g => {
      await tick(g, 'show-record', true); await wait(g, 700);
      assert.ok((await g.inst()).trace >= 2);
    },
    'predict first: hide the meter, choose up, down or same, then show it': async g => {
      await tick(g, 'show-predict', true);
      assert.equal(await txt(g, 'reading'), '?');
      await press(g, 'reveal'); assert.match(await txt(g, 'pred-out'), /Choose up, down or same first/);
      await pick(g, 'pred', 'up'); await keys(g, 'Shift+E');
      await press(g, 'reveal'); assert.match(await txt(g, 'pred-out'), /You were right: it went up/);
      assert.match(await txt(g, 'reading'), /mol\/L/, 'shown again');
      await pick(g, 'pred', 'up'); await keys(g, 'Shift+D');
      assert.equal(await txt(g, 'reading'), '?', 'hidden until shown');
      await press(g, 'reveal'); assert.match(await txt(g, 'pred-out'), /Not this time: it went the same/);
      await tick(g, 'show-predict', false);
    },
    'a tone that drops as the solution gets stronger and sparkles past the limit, off by default, with words for it': async g => {
      assert.equal((await g.inst()).show.tone, false);
      assert.equal(await txt(g, 'tone'), '');
      await tick(g, 'show-tone', true); await wait(g, 200);
      assert.match(await txt(g, 'tone'), /lower means stronger, and a sparkle means past the limit/);
      await tick(g, 'show-tone', false);
    },
    'a safety note for every solute': async g => {
      await pick(g, 'shelf', 'dichromate'); assert.match(await txt(g, 'safety'), /Lab only: never at home\. Toxic and can cause cancer/);
      await pick(g, 'shelf', 'sugar'); assert.match(await txt(g, 'safety'), /never taste anything in a lab/);
    },
    'describe it in words': async g => {
      await pick(g, 'shelf', 'nickel'); await pressN(g, 'shake', 4);
      await press(g, 'describe');
      assert.match(await txt(g, 'said'), /of green nickel chloride solution, \w+.*The meter reads 0\.\d{3} mol\/L/);
      assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /green nickel chloride/);
    },
  },
  recipe: {
    'the lab solutes, gold chloride, table sugar and table salt, each with its color swatch': async g => {
      assert.equal(await g.frame.$$eval('.side [data-k="shelf"] button .dd-sw', x => x.length), 11);
      const names = await g.frame.$$eval('.side [data-k="shelf"] button', b => b.map(x => x.textContent));
      assert.equal(names.length, 11);
      for (const n of ['Gold chloride', 'Table sugar', 'Table salt', 'Drink mix', 'Potassium dichromate']) assert.ok(names.includes(n), n);
      assert.match(await txt(g, 'molarity'), /Molarity: low/, 'starts half full, some drink mix');
    },
    'a moles slider from 0 to 1': async g => {
      assert.deepEqual(await g.frame.$eval('input[data-k="mol"]', i => [i.min, i.max]), ['0', '1']);
      await range(g, 'mol', 0); assert.match(await txt(g, 'molarity'), /zero/);
      await range(g, 'mol', 0.5);
    },
    'a liters slider from 0.2 to 1': async g => { assert.deepEqual(await g.frame.$eval('input[data-k="liters"]', i => [i.min, i.max]), ['0.2', '1']); },
    'the molarity bar from 0 to 5 mol/L with a pointer; past the limit the pointer stops there and the bar above it greys out': async g => {
      let d = await g.inst(); assert.ok(d.geo.barH > 100 && d.geo.barX > d.geo.bx + d.geo.bw);
      const top = () => pixel(g, d.geo.barX + d.geo.barW / 2, d.geo.barY + 6);
      await pick(g, 'shelf', 'permanganate'); await range(g, 'mol', 0.2); await wait(g, 150);
      const before = await top();
      await range(g, 'mol', 1); await wait(g, 150);
      d = await g.inst(); assert.ok(Math.abs(d.r.M - 0.48) < 1e-9, 'the pointer stops at the limit');
      const grey = await top(); assert.notDeepEqual(grey, before); assert.ok(Math.abs(grey[0] - grey[1]) < 12 && Math.abs(grey[1] - grey[2]) < 12, `grey above the limit: ${grey}`);
      await pick(g, 'shelf', 'drink'); await range(g, 'mol', 0.5);
    },
    "show or hide the numbers: moles, liters, molarity and the beaker's liter marks, or words like none, some and lots": async g => {
      assert.match(await side(g), /some/); assert.match(await side(g), /half full/);
      await tick(g, 'values', true);
      assert.match(await side(g), /0\.50 mol/); assert.match(await side(g), /0\.50 L/); assert.match(await txt(g, 'molarity'), /1\.000 mol\/L/);
    },
    "the beaker labelled with the solute's name and formula; the color gets deeper as the molarity goes up": async g => {
      await pick(g, 'shelf', 'copper'); await range(g, 'mol', 0.1); await wait(g, 150);
      const d = await g.inst(), x = d.geo.bx + d.geo.bw * 0.3, y = d.geo.by + d.geo.bh - 20;
      const weak = await pixel(g, x, y);
      await range(g, 'mol', 0.6); await wait(g, 150);
      assert.ok(dark(await pixel(g, x, y)) < dark(weak) - 60);
    },
    'crystals and a saturated sign past the limit, more crystals the further past': async g => {
      await pick(g, 'shelf', 'permanganate'); await range(g, 'mol', 0.4);
      const a = (await g.inst()).r; assert.equal(a.saturated, true);
      assert.match(await txt(g, 'sat'), /Saturated: 0\.16 mol of crystals/);
      await range(g, 'mol', 0.8); assert.ok((await g.inst()).r.over > a.over);
    },
    "each solute's limit marked on the molarity bar": async g => {
      assert.match(await txt(g, 'limit'), /The limit for Potassium permanganate: 0\.48 mol\/L\. On this bar it is marked/);
      await pick(g, 'shelf', 'drink'); assert.match(await txt(g, 'limit'), /past the top/);
    },
    'the working: moles divided by liters': async g => { await range(g, 'mol', 0.6); await range(g, 'liters', 0.4); assert.match(await txt(g, 'work'), /0\.60 mol ÷ 0\.40 L = 1\.500 mol\/L/); },
    'grams from moles with the molar mass': async g => { assert.match(await txt(g, 'grams'), /0\.60 mol × 342\.3 g\/mol = 205\.4 g of drink mix/); },
    'a tone that drops as the solution gets stronger and sparkles past the limit, with words for it': async g => {
      await tick(g, 'tone', true); await wait(g, 200); assert.equal((await g.inst()).toneOn, true);
      assert.match(await side(g), /a sparkle means past the limit/); await tick(g, 'tone', false);
    },
    'the keys: moles and liters by the arrow keys': async g => {
      await keys(g, 'ArrowUp', 'Shift+ArrowUp', 'ArrowLeft');
      const d = await g.inst(); assert.ok(Math.abs(d.mol - 0.71) < 1e-9 && Math.abs(d.L - 0.39) < 1e-9, `${d.mol} ${d.L}`);
    },
    'describe it in words': async g => { await press(g, 'describe'); assert.match(await txt(g, 'said'), /Drink mix: 0\.71 mol, 0\.39 L\. Molarity 1\.821 mol\/L/); },
  },
  dilute: {
    'stock bottles of a chosen strength for six solutes': async g => {
      assert.equal((await g.frame.$$('.side [data-k="shelf"] button')).length, 6);
      await pick(g, 'shelf', 'nickel'); await range(g, 'stock', 2);
      assert.deepEqual([(await g.inst()).id, (await g.inst()).stockM], ['nickel', 2]);
    },
    'a pipette that takes a chosen volume': async g => { await range(g, 'pip', 12.5); assert.equal((await g.inst()).pipV, 0.0125); },
    'flasks of 50, 100 or 250 mL filled with water to their line': async g => {
      await pick(g, 'size', '250'); assert.equal((await g.inst()).flasks[0].size, 0.25);
      await pick(g, 'size', '100');
      await press(g, 'pipette');
      assert.match(await txt(g, 'flask-0'), /12\.5 mL, 2\.000 mol\/L \(not filled to the line yet\)/);
      await pick(g, 'size', '50'); assert.equal((await g.inst()).flasks[0].size, 0.1, 'no size change once something is in it');
      await press(g, 'fill');
      assert.match(await txt(g, 'flask-0'), /Flask A: 100\.0 mL at 0\.250 mol\/L/);
    },
    'the new molarity worked out as you go, stock times volume over the new volume': async g => { assert.match(await txt(g, 'work'), /Flask A: 2\.0000 mol\/L × 12\.5 mL ÷ 100\.0 mL = 0\.25000 mol\/L/); },
    'make a dilution from a dilution, three flasks in a row': async g => {
      await range(g, 'pip', 10);
      await pick(g, 'from', '0'); await pick(g, 'into', '1'); await press(g, 'pipette'); await press(g, 'fill');
      await pick(g, 'from', '1'); await keys(g, '3', 'p', 'f');
      const f = (await g.inst()).flasks;
      assert.ok(Math.abs(f[1].M - 0.025) < 1e-9 && Math.abs(f[2].M - 0.0025) < 1e-9);
      assert.ok(Math.abs(f[0].liquidL - 0.09) < 1e-9, 'the pipette took 10 mL out of A');
    },
    'compare flasks side by side by color and number': async g => {
      const s = await side(g); assert.match(s, /Flask B: 90\.0 mL, 0\.025 mol\/L/, "10 mL went on to C"); assert.match(s, /Flask C: 100\.0 mL at 0\.003 mol\/L/);
      const d = await g.inst(), y = d.geo.fl[0].y + d.geo.fl[0].h - 12;
      const a = await pixel(g, d.geo.fl[0].x + d.geo.fl[0].w / 2, y), c = await pixel(g, d.geo.fl[2].x + d.geo.fl[2].w / 2, y);
      assert.ok(dark(a) < dark(c) - 20, `A is deeper than C: ${a} ${c}`);
    },
    'a meter for the stock or any flask, in mol/L, mmol/L, g/L or ppm': async g => {
      await pick(g, 'meter', '2'); await pick(g, 'unit', 'mmol');
      const d = await g.inst(); assert.deepEqual([d.meterOn, d.unit], ['2', 'mmol']);
      assert.match(await txt(g, 'flask-2'), /2\.5 mmol\/L|3 mmol\/L/);
      await keys(g, 'x'); assert.equal((await g.inst()).flasks[2].liquidL, 0, 'X empties the flask');
    },
  },
  heat: {
    'a hot plate and an ice bath, 0 to 100 °C': async g => {
      assert.deepEqual(await g.frame.$eval('input[data-k="temp"]', i => [i.min, i.max]), ['0', '100']);
      await range(g, 'temp', 5); await g.until(() => window.__brbTest.labInst().debug().s.T === 5);
      await keys(g, 'ArrowUp'); await g.until(() => window.__brbTest.labInst().debug().s.T === 10);
    },
    'a thermometer': async g => { assert.match(await txt(g, 'temp'), /Thermometer: 10 °C/); },
    'crystals dissolve as it warms and come back as it cools': async g => {
      await range(g, 'temp', 20); await g.until(() => window.__brbTest.labInst().debug().s.T === 20);
      let d = await g.inst(); assert.ok(Math.abs(d.solid - 8.4) < 1e-6);
      await range(g, 'temp', 40); await g.until(() => window.__brbTest.labInst().debug().s.T === 40);
      assert.equal((await g.inst()).solid, 0);
      await range(g, 'temp', 20); await g.until(() => window.__brbTest.labInst().debug().s.T === 20);
      d = await g.inst(); assert.ok(d.solid > 8, 'cooled fast: back as crystals');
    },
    'the solubility curve for each solute, grams per 100 g of water against temperature': async g => {
      assert.match(await txt(g, 'line'), /The line at 20 °C: 31\.6 g per 100 g of water/);
      await pick(g, 'shelf', 'salt'); assert.match(await txt(g, 'line'), /36\.0 g/);
      await pick(g, 'shelf', 'sugar'); assert.match(await txt(g, 'line'), /203\.9 g/);
      assert.ok((await g.inst()).geo.graph.w > 100);
    },
    "the beaker's point on the curve: under, on or over the line": async g => {
      await keys(g, 'a'); assert.match(await txt(g, 'region'), /Under the line: unsaturated/);
      await pressN(g, 'add10', 20); assert.match(await txt(g, 'region'), /On the line: saturated/);
    },
    'cool slowly to go past the line, then a seed crystal makes crystals grow': async g => {
      await pick(g, 'shelf', 'saltpeter'); await range(g, 'temp', 60); await g.until(() => window.__brbTest.labInst().debug().s.T === 60);
      await pressN(g, 'add10', 6);
      await press(g, 'seed'); assert.equal((await g.inst()).bloomed, false, 'not supersaturated: nothing grows');
      await pick(g, 'speed', 'slow'); await range(g, 'temp', 30); await g.until(() => window.__brbTest.labInst().debug().s.T === 30);
      let d = await g.inst(); assert.deepEqual([d.region, d.solid, d.s.sup], ['over', 0, true]);
      assert.match(await txt(g, 'region'), /supersaturated/);
      await keys(g, 'k');
      d = await g.inst(); assert.equal(d.bloomed, true); assert.ok(d.solid > 0);
      assert.match(await g.frame.innerText('.live'), /Crystals bloomed/);
    },
    'table sugar, table salt, potassium nitrate and copper sulfate': async g => {
      assert.deepEqual(await g.frame.$$eval('.side [data-k="shelf"] button', b => b.map(x => x.textContent)), ['Table sugar', 'Table salt', 'Potassium nitrate', 'Copper sulfate']);
      await press(g, 'describe'); assert.match(await txt(g, 'said'), /potassium nitrate in 100 g of water/);
    },
  },
};

test('every depth.json item has a check, and each screen reaches all of its items', { skip, timeout: 120_000 }, async () => {
  for (const s of DEPTH.screens) {
    assert.deepEqual(Object.keys(REACH[s.id] || {}), s.items, `${s.id}: REACH lists every depth item, in order`);
    const g = await open(SLUG, { params: { chapter: s.id }, reduce: s.id === 'heat' });
    for (const item of s.items) {
      try { await REACH[s.id][item](g); } catch (e) { e.message = `${s.id}: "${item}": ${e.message}`; throw e; }
    }
    assert.deepEqual(g.errors, [], s.id);
    assert.equal(await g.noSideScroll(), true);
    await g.ctx.close();
  }
});

// ------------------------------------------------------------------------------------------------ the challenges
/** Each challenge: fail once, then pass. g is on the challenge; d its instance's debug(). */
const SOLVE = [
  async g => { await checkNow(g); assert.match(await fb(g), /too weak/); await pressN(g, 'shake', 10); },
  async g => { await checkNow(g); assert.match(await fb(g), /aim for 0\.28 to 0\.32 L/); await keys(g, 'Shift+D', 'Shift+D', 'Shift+D'); },
  async g => {
    const q = (await g.inst()).q;
    const choose = (k, v) => g.frame.click(`.side .dd-field[data-ask="${k}"] button[data-v="${v}"]`);
    await choose(q.ks[0], q.answers[0] === 'up' ? 'down' : 'up');
    for (let k = 1; k < 4; k++) await choose(q.ks[k], q.answers[k]);
    await checkNow(g); assert.match(await fb(g), /3 of 4 right/);
    await choose(q.ks[0], q.answers[0]);
  },
  async g => {
    const q = (await g.inst()).q;
    await g.frame.fill('.dd-ans', '0.5'); await checkNow(g); assert.match(await fb(g), /Keep shaking/);
    await pressN(g, 'shake', 15); await g.frame.fill('.dd-ans', '9'); await checkNow(g); assert.match(await fb(g), /read the meter/);
    await g.frame.fill('.dd-ans', { permanganate: '0.48', dichromate: '0.51', copper: '1.38' }[q.id]);
  },
  async g => {
    assert.equal(await g.frame.$eval('.side [data-k="remove"]', b => b.disabled), true, 'no Remove solute');
    await checkNow(g); assert.match(await fb(g), /still [\d.]+ g of crystals/); await keys(g, 'Shift+W', 'Shift+W', 'Shift+W');
  },
  async g => {
    assert.equal(await g.frame.$eval('.side [data-k="shake"]', b => b.hidden), true, 'the dropper only');
    await checkNow(g); assert.match(await fb(g), /reads 0\.000/); await pressN(g, 'squeeze', 28);
  },
  async g => {
    const q = (await g.inst()).q;
    assert.doesNotMatch(await side(g), /Table sugar dissolves|Table salt dissolves|Baking soda dissolves/, 'its limit is not given away');
    assert.equal(await g.frame.$eval('.side [data-k="shelf"]', x => x.hidden), true);
    await pressN(g, 'shake', 70);
    const other = q.id === 'soda' ? 'salt' : 'soda';
    await g.frame.click(`.side .dd-field[data-ask="which"] button[data-v="${other}"]`);
    await checkNow(g); assert.match(await fb(g), /Not that one/);
    await g.frame.click(`.side .dd-field[data-ask="which"] button[data-v="${q.id}"]`);
  },
  async g => {
    const q = (await g.inst()).q;
    assert.doesNotMatch(await txt(g, 'molarity'), /\d/, 'the molarity is hidden');
    await checkNow(g); assert.match(await fb(g), /is not/); await range(g, 'liters', q.L);
  },
  async g => {
    const q = (await g.inst()).q;
    assert.equal(await txt(g, 'grams'), '', 'the grams are hidden');
    await range(g, 'mol', q.m); await range(g, 'liters', q.V);
    await checkNow(g); assert.match(await fb(g), /Type your answer/);
    await g.frame.fill('.dd-ans', String(Math.round(q.g * 2))); await checkNow(g); assert.match(await fb(g), /moles × molar mass/);
    await g.frame.fill('.dd-ans', q.g.toFixed(1));
  },
  async g => {
    const q = (await g.inst()).q;
    await checkNow(g); assert.match(await fb(g), /Flask A is empty/);
    assert.match(await txt(g, 'flask-0'), /empty/);
    await range(g, 'pip', (q.M * 100) / q.S); await press(g, 'pipette');
    assert.match(await txt(g, 'flask-0'), /strength hidden/);
    await checkNow(g); assert.match(await fb(g), /Fill flask A/);
    await press(g, 'fill');
  },
  async g => {
    await checkNow(g); assert.match(await fb(g), /not one thousandth/);
    await range(g, 'pip', 10); await press(g, 'pipette'); await press(g, 'fill');
    await pick(g, 'from', '0'); await pick(g, 'into', '1'); await press(g, 'pipette'); await press(g, 'fill');
    await pick(g, 'from', '1'); await pick(g, 'into', '2'); await press(g, 'pipette'); await press(g, 'fill');
  },
  async g => {
    await checkNow(g); assert.match(await fb(g), /Warm it to 80/);
    await range(g, 'temp', 80); await g.until(() => window.__brbTest.labInst().debug().s.T === 80);
    await checkNow(g); assert.match(await fb(g), /under the line/);
    await pressN(g, 'add10', 15); await pressN(g, 'add1', 2);
  },
  async g => {
    await checkNow(g); assert.match(await fb(g), /No crystals have bloomed/);
    await pick(g, 'speed', 'slow'); await range(g, 'temp', 30); await g.until(() => window.__brbTest.labInst().debug().s.T === 30);
    await press(g, 'seed');
  },
  async g => {
    const q = (await g.inst()).q;
    await g.frame.fill('.dd-ans', String(Math.round(q.T) + 10)); await checkNow(g); assert.match(await fb(g), /find \d+ g on the curve/);
    await g.frame.fill('.dd-ans', String(Math.round(q.T)));
  },
];

test('all fourteen challenges: each fails first with a reason, then passes; progress is honest throughout', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 1 }, reduce: true });
  for (let i = 0; i < SOLVE.length; i++) {
    if (i) { await g.frame.click('.done .btn:not(.btn-go)'); await g.frame.click(`.tile[data-level="${i + 1}"]`); }
    assert.equal((await g.state()).arg, i, `challenge ${i + 1} is open`);
    try { await SOLVE[i](g); await checkNow(g); await done(g); } catch (e) { e.message = `challenge ${i + 1}: ${e.message} (${await g.frame.innerText('.feedback').catch(() => '')})`; throw e; }
    const p = await g.msgs('brb:progress');
    assert.deepEqual(p.map(m => [m.done, m.total]).at(-1), [i + 1, 14], 'challenges passed out of all of them');
    assert.equal((await g.msgs('brb:gameover')).length, i === 13 ? 1 : 0, 'done only when all are passed');
  }
  assert.equal(Object.keys((await g.state()).stars).length, 14);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('a lesson locked to one challenge is 1 of 1; Guided moves on by itself', { skip, timeout: 60_000 }, async () => {
  const one = await open(SLUG, { params: { chapter: 'challenge', level: 6, lock: 1 } });
  assert.equal(await one.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true, 'no Home');
  await pressN(one, 'squeeze', 28); await checkNow(one); await done(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.equal(await one.frame.$$eval('.done button', b => b.map(x => x.textContent).join()), '', 'no next challenge, no list');
  await one.ctx.close();
  const gd = await open(SLUG, { params: { chapter: 'challenge', level: 1, mode: 'guided' } });
  assert.equal(await gd.frame.$eval('.side .btn-go', b => b.hidden), true, 'no Check in Guided');
  await pressN(gd, 'shake', 9);   // 0.90 mol/L: not yet
  await wait(gd, 1200); assert.equal(await gd.frame.$('.done'), null);
  await press(gd, 'shake'); await done(gd);
  assert.equal((await gd.state()).stars.onemolar, 2);
  assert.deepEqual([...one.errors, ...gd.errors], []);
  await gd.ctx.close();
});

// ------------------------------------------------------------------------------------------------ fits
test('every screen and challenge fits a Chromebook (1366 x 671) and a phone (390 x 844): no page scroll, the bench on the stage', { skip, timeout: 150_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    const g = await open(SLUG, { width, height });
    const fits = async what => {
      await wait(g, 120);
      const box = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
      assert.equal(await g.noSideScroll(), true, `${what} at ${width}: no sideways scroll`);
      assert.equal(await g.frame.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), true, `${what} at ${width}: no page scroll`);
      const d = await g.inst(), geo = d.geo, inside = (x, y, w = 0, h = 0) => x >= -1 && y >= -1 && x + w <= box.w + 1 && y + h <= box.h + 1;
      if (geo.bx != null && geo.bal) {   // the counter
        assert.ok(inside(geo.bx, geo.by, geo.bw, geo.bh) && inside(geo.bal.x, geo.bal.y, geo.bal.w, geo.bal.h) && inside(geo.meter.x, geo.meter.y, geo.meter.w, geo.meter.h), `${what} at ${width}: the counter is on the stage`);
        assert.ok(geo.disp.y - 50 >= (await goalBottom()) - 2, `${what} at ${width}: the shaker is below the goal card`);
      } else if (geo.barX != null) assert.ok(inside(geo.bx, geo.by, geo.bw, geo.bh) && inside(geo.barX, geo.barY - 16, geo.barW, geo.barH + 30), `${what} at ${width}: the recipe is on the stage`);
      else if (geo.fl) assert.ok(geo.fl.every(f => inside(f.x, f.y - geo.pl - 6, f.w, f.h + 30)) && inside(geo.stock.x, geo.stock.y - 14, geo.stock.w, geo.stock.h + 30) && inside(geo.meter.x, geo.meter.y, geo.meter.w, geo.meter.h), `${what} at ${width}: the flasks are on the stage`);
      else if (geo.graph) assert.ok(inside(geo.graph.x - 40, geo.graph.y - 14, geo.graph.w + 40, geo.graph.h + 30) && inside(geo.bx, geo.by - 24, geo.bw, geo.bh + 60), `${what} at ${width}: the hot plate and graph are on the stage`);
      if (geo.meter && geo.bal) assert.ok(geo.meter.y >= (await goalBottom()) - 1, `${what} at ${width}: the meter is below the goal card`);
    };
    const goalBottom = () => g.frame.evaluate(() => { const gl = document.querySelector('.stage .goal'); if (!gl) return 0; return gl.getBoundingClientRect().bottom - document.querySelector('.stage canvas').getBoundingClientRect().top; });
    for (const s of ['counter', 'recipe', 'dilute', 'heat']) {
      await g.frame.click(`.mode[data-screen="${s}"]`); await fits(s);
      await g.frame.click('.lab-top .btn-icon');
    }
    for (let i = 1; i <= 14; i++) {
      await g.frame.click('.mode[data-screen="challenge"]'); await g.frame.click(`.tile[data-level="${i}"]`);
      await fits(`challenge ${i}`);
      await g.frame.click('.lab-top .btn-icon');
    }
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
});

test('dark theme and a new question each time a drawn challenge opens', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { theme: 'dark', params: { chapter: 'counter' } });
  assert.equal(await g.frame.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--card').trim()), '#1E1E1B');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
  const seen = new Set();
  for (let i = 0; i < 4 && seen.size < 2; i++) {
    const c = await open(SLUG, { params: { chapter: 'challenge', level: 14 } });
    seen.add(JSON.stringify((await c.inst()).q)); await c.ctx.close();
  }
  assert.ok(seen.size >= 2, 'new questions');
});
