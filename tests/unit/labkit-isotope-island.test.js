// Isotope Island (labkit/activities/isotope-island; docs/plans/science-and-math-lab.md, wave 2; parity plan
// docs/plans/lab-parity/isotope-island.md) in real Chromium inside the production game frame: the home and About, the
// three screens and every item in its depth.json (the element picker with the heavy row, the neutron bucket dragged in
// and out, the counts, the name and symbol card, the scale in mass number or u, stable or unstable, Found in nature, the
// cloud, the isotope strip; the jar, its buckets and sliders, the pie and table, the average on a number line, nature's
// sample, scoops, the math; the spectrum, its peaks, the average, a mystery), the keys, every challenge passed after a
// wrong try, Guided, honest progress, a locked lesson, a phone and a Chromebook, and the dark theme.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'isotope-island';
const side = g => g.frame.innerText('.side');
const press = (g, k, times = 1) => (async () => { for (let i = 0; i < times; i++) await g.frame.click(`.side [data-k="${k}"]`); })();
const checkNow = g => g.frame.click('.side .btn-go');
const fb = g => g.frame.innerText('.feedback');
const done = g => g.until(() => !!document.querySelector('.done'));
/** Picks the choice with this text in the answer group data-ask=key. */
const choose = (g, key, text) => g.frame.evaluate(([key, text]) => {
  const grp = document.querySelector(`.side .ii-field[data-ask="${key}"]`);
  [...grp.querySelectorAll('button')].find(b => b.textContent.trim() === text).click();
}, [key, text]);
const type = (g, key, v) => g.frame.fill(`.side .ii-ans[data-ask="${key}"]`, v);
const setBox = (g, k, v) => g.frame.evaluate(([k, v]) => { const b = document.querySelector(`.side [data-k="${k}"]`); b.value = String(v); b.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]);
const inside = (b, w, h) => b.x - b.w / 2 >= 0 && b.x + b.w / 2 <= w && b.y - b.h / 2 >= 0 && b.y + b.h / 2 <= h;
const noPageScroll = g => g.frame.evaluate(() => document.documentElement.scrollHeight <= document.documentElement.clientHeight + 1 && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

test('home: three screens, Challenges and About', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Isotope', 'Mix', 'Spectrum', 'Challenges', 'Topics', 'Sample learning goals', 'Average atomic mass', 'Grades 8-12']) assert.ok(text.includes(s), s);
  assert.doesNotMatch(text, /\bgame\b|\bLevel\b/i);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Isotope: elements, the neutron bucket, counts, name, card, scale, stable, nature, cloud, strip, words, keys', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'isotope' } });
  let d = await g.inst();
  assert.deepEqual([d.z, d.n, d.a, d.kind], [6, 6, 12, 'stable']);
  let text = await side(g);
  assert.match(text, /Protons\s*6/); assert.match(text, /Electrons\s*6/);
  assert.match(text, /Carbon-12/);
  assert.match(text, /98\.93% of carbon atoms in nature/);
  assert.match(await g.frame.getAttribute('.ii-pie', 'aria-label'), /Carbon-12 98\.93%, Carbon-13 1\.07%/);
  assert.ok(d.geo.card, 'the symbol card');
  // a neutron from the bucket into the atom: carbon-13
  await g.drag(d.geo.bucket.x, d.geo.bucket.y, d.geo.cx, d.geo.cy);
  d = await g.inst();
  assert.equal(d.a, 13);
  text = await side(g);
  assert.match(text, /Mass number: 6 protons \+ 7 neutrons = 13/);
  assert.match(text, /Symbol: ¹³₆C/);
  assert.match(text, /Mass: 13\.00335 u/);
  assert.match(text, /1\.07% of carbon atoms/);
  // the scale: mass number, then mass in u
  assert.equal(d.scale, '13');
  await g.frame.click('.side .seg button:text("Mass in u")');
  assert.equal((await g.inst()).scale, '13.00335 u');
  // drag a neutron out of the nucleus: carbon-12 again
  await g.drag(d.geo.cx, d.geo.cy, d.geo.cx, 8);
  assert.equal((await g.inst()).a, 12);
  // the strip: carbon-10 to carbon-16, each marked; carbon-14 is a trace, carbon-15 is not found in nature
  assert.deepEqual(await g.frame.$$eval('.ii-strip .ii-iso', x => x.map(b => b.dataset.a)), ['10', '11', '12', '13', '14', '15', '16']);
  await g.frame.click('.ii-strip [data-a="14"]');
  d = await g.inst();
  assert.deepEqual([d.a, d.kind], [14, 'trace']);
  text = await side(g);
  assert.match(text, /Unstable/); assert.match(text, /Trace: only a tiny amount/); assert.match(text, /Mass: 14\.00324 u/);
  await press(g, 'plus-n');
  d = await g.inst();
  assert.equal(d.kind, 'made');
  assert.equal(d.scale, '— u', 'no measured mass for one not found in nature');
  assert.match(await side(g), /Not found in nature/);
  // describe it
  await press(g, 'describe');
  assert.match(await g.frame.innerText('.ii-said'), /Carbon-15: 6 protons, 9 neutrons and 6 electrons\. The nucleus is unstable/);
  assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /Carbon-15/);
  // the keys: N, Shift+N, M, ] and [
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('Shift+N'); await g.p.keyboard.press('Shift+N');
  assert.equal((await g.inst()).a, 13);
  await g.p.keyboard.press('n');
  assert.equal((await g.inst()).a, 14);
  await g.p.keyboard.press('m');
  assert.equal((await g.inst()).scaleMode, 'number');
  await g.p.keyboard.press(']');
  d = await g.inst();
  assert.deepEqual([d.z, d.a], [7, 14], 'nitrogen, at its most common isotope');
  await g.p.keyboard.press('[');
  assert.equal((await g.inst()).z, 6);
  // the heavier row: gold has one stable isotope, 197
  await g.frame.click('.ii-heavy [data-z="79"]');
  d = await g.inst();
  assert.deepEqual([d.z, d.a, d.kind], [79, 197, 'stable']);
  assert.match(await side(g), /100% of gold atoms/);
  const goldCloud = d.geo.cloudR;
  await g.frame.click('.ii-table [data-z="2"]');
  d = await g.inst();
  assert.ok(d.geo.cloudR < goldCloud, 'helium’s cloud is smaller than gold’s');
  // uranium-238: found in nature, but it decays
  await g.frame.click('.ii-heavy [data-z="92"]');
  assert.match(await side(g), /99\.2742% of uranium atoms in nature\. It is found in nature, but it decays very slowly/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Mix: buckets, sliders, the pie and table, the average and its number line, nature, scoops, the math, empty', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'mix' } });
  await g.frame.click('.ii-table [data-z="5"]');
  let d = await g.inst();
  assert.deepEqual(d.geo.buckets.map(b => b.a), [10, 11]);
  // drag a boron-10 from its bucket into the jar, then four boron-11 by the buttons and the keys
  const b10 = d.geo.buckets[0];
  await g.drag(b10.x, b10.y, d.geo.jar.x + d.geo.jar.w / 2, d.geo.jar.y + d.geo.jar.h / 2);
  assert.deepEqual((await g.inst()).counts, { 10: 1, 11: 0 });
  await press(g, 'plus-11', 2);
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('Digit2'); await g.p.keyboard.press('Digit2'); await g.p.keyboard.press('Digit1');
  await g.p.keyboard.press('Shift+Digit1');
  d = await g.inst();
  assert.deepEqual(d.counts, { 10: 1, 11: 4 });
  let text = await side(g);
  assert.match(text, /Average atomic mass: 10\.810 u/);
  assert.match(text, /Boron-10\s+1\s+20\.0%\s+10\.01294/);
  assert.match(await g.frame.getAttribute('.ii-pie', 'aria-label'), /Boron-10 20\.0%, Boron-11 80\.0%/);
  assert.ok(d.geo.line.x1 > d.geo.line.x0, 'the number line');
  assert.equal(d.drawn.length, 5);
  // drag one atom out of the jar
  const atom = d.drawn.find(x => x[0] === 11);
  await g.drag(atom[1], atom[2], 6, 6);
  assert.equal((await g.inst()).counts[11], 3);
  // the math
  await g.frame.click('.side [data-k="math"]');
  assert.match(await g.frame.innerText('.ii-math'), /0\.2500 × 10\.01294 \+ 0\.7500 × 11\.00930 = 10\.760 u/);
  // describe it
  await press(g, 'describe');
  assert.match(await g.frame.innerText('.ii-said'), /Your boron sample, 4 atoms: 1 of Boron-10 \(25\.0%\); 3 of Boron-11 \(75\.0%\)\. Average atomic mass 10\.760 u/);
  // sliders and number boxes
  await g.frame.click('.side .seg button:text("Sliders")');
  await setBox(g, 'num-10', 20); await setBox(g, 'num-11', 80);
  assert.deepEqual((await g.inst()).counts, { 10: 20, 11: 80 });
  await setBox(g, 'num-10', 60);
  assert.deepEqual((await g.inst()).counts, { 10: 20, 11: 80 }, 'the jar holds 100: a box can’t push past it');
  // nature's sample: helium needs far more than 100 atoms
  await g.frame.click('.side .seg button:text("A sample from nature")');
  d = await g.inst();
  assert.deepEqual([d.view, d.shown[10], d.shown[11]], ['nature', 20, 80]);
  assert.match(await side(g), /only approximate/);
  await g.frame.click('.ii-table [data-z="2"]');
  assert.match(await side(g), /Too rare for even one atom in 100: Helium-3/);
  // scoops: 10 and 1000 (the jar shows 100 of them)
  await press(g, 'scoop-10');
  d = await g.inst();
  assert.deepEqual([d.view, d.total, d.scoops], ['yours', 10, [10]]);
  await g.frame.click('.ii-table [data-z="17"]');
  await press(g, 'scoop-1000');
  d = await g.inst();
  assert.equal(d.total, 1000); assert.equal(d.drawn.length, 100);
  assert.match(await side(g), /A scoop of 1000: average 35\.\d{3} u/);
  // a single-isotope element says so
  await g.frame.click('.ii-table [data-z="9"]');
  assert.match(await side(g), /Fluorine has only one isotope in nature/);
  // empty
  await g.frame.click('.side .seg button:text("Buckets")');
  await press(g, 'plus-19', 3);
  await press(g, 'empty');
  assert.equal((await g.inst()).total, 0);
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('Digit1'); await g.p.keyboard.press('0');
  assert.equal((await g.inst()).total, 0);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Spectrum: peaks at each mass, read one, the average from the peaks, a mystery', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'spectrum' } });
  let d = await g.inst();
  assert.deepEqual(d.peaks.map(p => [p.a, p.pct]), [[24, 78.99], [25, 10], [26, 11.01]]);
  assert.ok(d.geo.xs.every(x => x > d.geo.plot.x0 && x < d.geo.plot.x1));
  assert.match(await side(g), /Average atomic mass: 24\.305 u/);
  await g.frame.click('.ii-peaks [data-peak="1"]');
  assert.match(await side(g), /Magnesium-25: mass 24\.98584 u, 10% of the atoms/);
  await g.click(d.geo.xs[2], d.geo.plot.y1 - 10);
  assert.equal((await g.inst()).sel, 2);
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight');
  assert.equal((await g.inst()).sel, 0);
  await g.frame.click('.side label.row:has-text("Show the math")');
  assert.match(await g.frame.innerText('.ii-math'), /\(78\.99 × 23\.98504 \+ 10 × 24\.98584 \+ 11\.01 × 25\.98259\) ÷ 100 = 24\.305 u/);
  // a mystery: the name is hidden; a wrong guess, then the table writes the right one
  await press(g, 'mystery');
  d = await g.inst();
  assert.equal(d.mystery, true);
  assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /mystery element/);
  assert.equal(await g.frame.$$eval('.ii-cell.on', x => x.length), 0);
  await g.frame.fill('.side [data-k="guess"]', d.z === 3 ? 'B' : 'Li');
  await press(g, 'guess-go');
  assert.match(await side(g), /Not that one/);
  await g.frame.click(`.ii-cell[data-z="${d.z}"]`);
  await press(g, 'guess-go');
  assert.match(await side(g), /Yes: it is/);
  assert.equal((await g.inst()).mystery, false);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the challenges
// Each is failed once (Check says why), then passed; the done card shows.
test('challenges 1-6 (Isotope): build, sort, find, predict, explain', { skip, timeout: 90_000 }, async () => {
  let g = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  await checkNow(g); assert.match(await fb(g), /Still to make: Hydrogen-2, Hydrogen-3/);
  await press(g, 'plus-n', 2);
  await choose(g, 'trace', 'Hydrogen-2');
  await checkNow(g); assert.match(await fb(g), /Look again/);
  await choose(g, 'trace', 'Hydrogen-3');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 2 } });
  const z = (await g.inst()).z;
  const cards = await g.frame.$$eval('.side .ii-field[data-ask^="card"]', x => x.map(f => [f.dataset.ask, +f.querySelector('span').textContent.match(/(\d+) protons/)[1]]));
  assert.equal(cards.length, 6);
  assert.ok(cards.some(c => c[1] === z) && cards.some(c => c[1] !== z), 'both kinds of card');
  for (const [k] of cards) await choose(g, k, 'Another element');
  await checkNow(g); assert.match(await fb(g), /Look again at nucleus [A-F]/);
  for (const [k, p] of cards) await choose(g, k, p === z ? `Isotope of ${(await g.frame.evaluate(z => document.querySelector(`.ii-cell[data-z="${z}"]`).getAttribute('aria-label').split(',')[0], z)).toLowerCase()}` : 'Another element');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 3 } });
  assert.equal(await g.frame.evaluate(() => document.querySelector('.ii-strip').closest('.panel').hidden), true, 'the strip would give it away');
  assert.equal(await g.frame.evaluate(() => document.querySelector('.ii-cell[data-z="1"]').disabled), true, 'oxygen only');
  await press(g, 'plus-n', 2);
  await checkNow(g); assert.match(await fb(g), /found 1 of the 3/);
  await press(g, 'plus-n', 2);
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 4 } });
  assert.match(await side(g), /Hidden in this challenge/);
  assert.equal(await g.frame.$eval('.ii-pie', x => x.classList.contains('off')), true);
  await choose(g, 'c6', 'Carbon-12'); await choose(g, 'c3', 'Lithium-6'); await choose(g, 'c17', 'Chlorine-35');
  await checkNow(g); assert.match(await fb(g), /Look again at lithium/);
  await choose(g, 'c3', 'About the same');
  await checkNow(g); assert.match(await fb(g), /Not about the same/);
  await choose(g, 'c3', 'Lithium-7');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 5 } });
  assert.equal((await g.inst()).a, 14);
  await choose(g, 'why', 'carbon-14 never really decays');
  await checkNow(g); assert.match(await fb(g), /5,700 years/);
  await choose(g, 'why', 'new carbon-14 is made all the time in the air');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 6 } });
  assert.equal((await g.inst()).scale, '13.00335 u');
  await g.frame.evaluate(() => [...document.querySelectorAll('.side [data-ask="whole"] button')][2].click());
  await checkNow(g); assert.match(await fb(g), /a count of particles/);
  await g.frame.evaluate(() => [...document.querySelectorAll('.side [data-ask="whole"] button')][0].click());
  await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges 7-12 (Mix): blends, sliders, by hand, predict, nature in 20, scoops', { skip, timeout: 90_000 }, async () => {
  let g = await open(SLUG, { params: { chapter: 'challenge', level: 7 } });
  assert.equal(await g.frame.evaluate(() => document.querySelector('[data-k="scoop-10"]').closest('.panel').hidden), true, 'no scoops here');
  await checkNow(g); assert.match(await fb(g), /at least 5 atoms/);
  await press(g, 'plus-11', 5);
  await checkNow(g); assert.match(await fb(g), /too heavy/);
  await press(g, 'minus-11'); await press(g, 'plus-10');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 8 } });
  assert.equal((await g.inst()).input, 'sliders');
  await setBox(g, 'num-79', 50); await setBox(g, 'num-81', 50);
  await checkNow(g); assert.match(await fb(g), /too heavy/);
  await setBox(g, 'num-81', 49); await setBox(g, 'num-79', 51);
  await checkNow(g); assert.match(await fb(g), /say which isotope/);
  await choose(g, 'more', 'Bromine-81');
  await checkNow(g); assert.match(await fb(g), /which isotope has more atoms/);
  await choose(g, 'more', 'Bromine-79');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 9 } });
  await press(g, 'plus-35', 3); await press(g, 'plus-37');
  assert.match(await side(g), /Average atomic mass: hidden in this challenge/);
  assert.doesNotMatch(await side(g), /35\.4/);
  await type(g, 'avg', '35.97');
  await checkNow(g); assert.match(await fb(g), /weighted average/);
  await type(g, 'avg', '35.45');
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 10 } });
  assert.deepEqual((await g.inst()).counts, { 24: 8, 25: 1, 26: 1 });
  await checkNow(g); assert.match(await fb(g), /prediction first/);
  await choose(g, 'way', 'go down');
  await checkNow(g); assert.match(await fb(g), /Think again/);
  await choose(g, 'way', 'go up');
  await checkNow(g); assert.match(await fb(g), /Now add ten/);
  await press(g, 'plus-26', 10);
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 11 } });
  await press(g, 'plus-20', 18); await press(g, 'plus-21');
  await checkNow(g); assert.match(await fb(g), /exactly 20 atoms \(you have 19\)/);
  await press(g, 'plus-21');
  await checkNow(g); assert.match(await fb(g), /Not the closest yet/);
  await press(g, 'minus-21', 2); await press(g, 'plus-22', 2);
  await checkNow(g); await done(g);
  await g.ctx.close();

  g = await open(SLUG, { params: { chapter: 'challenge', level: 12 } });
  await checkNow(g); assert.match(await fb(g), /Scoop 10 atoms and 1000 atoms first/);
  await press(g, 'scoop-10'); await press(g, 'scoop-10'); await press(g, 'scoop-1000');
  assert.equal(await g.frame.$$eval('.ii-scoops li', x => x.length), 3);
  await choose(g, 'scoop', 'a scoop of 10');
  await checkNow(g); assert.match(await fb(g), /small ones jump around/);
  await choose(g, 'scoop', 'a scoop of 1000');
  await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges 13-14 (Spectrum): a new mystery and a new element each time', { skip, timeout: 90_000 }, async () => {
  const seen = new Set();
  for (let k = 0; k < 2; k++) {
    const g = await open(SLUG, { params: { chapter: 'challenge', level: 13 } });
    const d = await g.inst();
    seen.add(d.z);
    assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /mystery element/);
    assert.doesNotMatch(await g.frame.innerText('.goal'), new RegExp(await g.frame.evaluate(z => document.querySelector(`.ii-cell[data-z="${z}"]`).getAttribute('aria-label').split(',')[0], d.z)));
    await type(g, 'element', 'Xx');
    await checkNow(g); assert.match(await fb(g), /isn’t an element/);
    await type(g, 'element', d.z === 29 ? 'Br' : 'Cu');
    await checkNow(g); assert.match(await fb(g), /Not that one/);
    await g.frame.click(`.ii-cell[data-z="${d.z}"]`);
    await checkNow(g); await done(g);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 14 } });
  const d = await g.inst();
  assert.match(await side(g), /Average atomic mass: hidden in this challenge/);
  await type(g, 'avg', String(Math.round(d.avg) + 0.5));
  await checkNow(g); assert.match(await fb(g), /Not yet/);
  await type(g, 'avg', d.avg.toFixed(3));
  await checkNow(g); await done(g);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Guided moves on by itself; progress is honest; a locked step is 1 of 1', { skip, timeout: 60_000 }, async () => {
  const gd = await open(SLUG, { params: { chapter: 'challenge', level: 5, mode: 'guided' } });
  assert.equal(await gd.frame.$eval('.side .btn-go', b => b.hidden), true);
  await choose(gd, 'why', 'carbon-14 is stable after all');
  await gd.p.waitForTimeout(1200);
  assert.equal(await gd.frame.$('.done'), null, 'a wrong choice never passes');
  await choose(gd, 'why', 'new carbon-14 is made all the time in the air');
  await done(gd);
  assert.equal((await gd.state()).stars.trace, 2);
  assert.deepEqual((await gd.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 14, 1]]);
  assert.equal((await gd.msgs('brb:gameover')).length, 0);
  await gd.ctx.close();
  const one = await open(SLUG, { params: { chapter: 'challenge', level: 5, lock: 1 } });
  await choose(one, 'why', 'new carbon-14 is made all the time in the air');
  await checkNow(one); await done(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.equal(await one.frame.$$eval('.done button', b => b.length), 0, 'no next challenge in a locked step');
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});

test('Reset re-opens the screen as it was; the dark theme opens clean', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'isotope' }, theme: 'dark', reduce: true });
  await press(g, 'plus-n', 2);
  assert.equal((await g.inst()).a, 14);
  await g.frame.click('[data-k="reset"]');
  assert.equal((await g.inst()).a, 12);
  for (const s of ['mix', 'spectrum']) { await g.frame.click(`[data-tab="${s}"]`); assert.equal((await g.inst()).screen, s); }
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('a phone and a Chromebook: every screen and challenge opens clean, nothing cut off, no page scroll', { skip, timeout: 90_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (const s of ['isotope', 'mix', 'spectrum']) {
      const g = await open(SLUG, { width, height, params: { chapter: s } });
      const d = await g.inst(), w = d.geo.w, h = d.geo.h;
      if (s === 'isotope') {
        for (const b of [d.geo.bucket, d.geo.scale]) assert.ok(inside(b, w, h), `${s} at ${width}: ${JSON.stringify(b)}`);
        assert.ok(d.geo.card.y + d.geo.card.h < d.geo.scale.y - d.geo.scale.h / 2 && d.geo.cy - d.geo.R >= 0, `${s} at ${width}: the card and atom fit`);
      } else if (s === 'mix') {
        for (const b of d.geo.buckets) assert.ok(inside(b, w, h), `${s} at ${width}: bucket ${b.a}`);
        assert.ok(d.geo.jar.x >= 0 && d.geo.jar.x + d.geo.jar.w <= w && d.geo.jar.y + d.geo.jar.h <= h);
      } else assert.ok(d.geo.plot.x1 <= w && d.geo.plot.y1 + 36 <= h && d.geo.plot.x0 > 0);
      assert.equal(await noPageScroll(g), true, `${s} at ${width}`);
      assert.deepEqual(g.errors, [], `${s} at ${width}`);
      await g.ctx.close();
    }
    for (let level = 1; level <= 14; level++) {
      const g = await open(SLUG, { width, height, params: { chapter: 'challenge', level } });
      assert.equal((await g.state()).view, 'level');
      assert.equal(await noPageScroll(g), true, `challenge ${level} at ${width}`);
      assert.deepEqual(g.errors, [], `challenge ${level} at ${width}`);
      await g.ctx.close();
    }
  }
  // the most buckets (calcium's six) still fit a phone
  const g = await open(SLUG, { width: 390, height: 844, params: { chapter: 'mix' } });
  await g.frame.click('.ii-table [data-z="20"]');
  const d = await g.inst();
  assert.equal(d.geo.buckets.length, 6);
  for (const b of d.geo.buckets) assert.ok(inside(b, d.geo.w, d.geo.h), `calcium bucket ${b.a}`);
  await g.ctx.close();
});
