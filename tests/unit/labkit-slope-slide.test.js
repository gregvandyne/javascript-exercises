// Slope Slide (labkit/activities/slope-slide; docs/plans/science-and-math-lab.md) in real Chromium inside the production
// game frame: the home and About, the three screens (Slope, Slope and intercept, Point and slope), dragging points and
// handles that snap to the grid, the number boxes, the equation as text, the keys, kept lines, the sled, the challenges
// (Check, answer boxes, tapping marks, stars) and a phone.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'slope-slide';
/** The stage pixel of a grid point. */
const px = (d, p) => [d.geo.cx + p[0] * d.geo.s, d.geo.cy - p[1] * d.geo.s];
const dragTo = async (g, from, to) => { const d = await g.inst(); const a = px(d, from), b = px(d, to); await g.drag(a[0], a[1], b[0], b[1]); };
const box = (g, label, v) => g.frame.evaluate(([label, v]) => {
  const l = [...document.querySelectorAll('.side label.ss-field')].find(x => x.querySelector('span').textContent === label);
  const i = l.querySelector('input'); i.value = v; i.dispatchEvent(new Event('change'));
}, [label, v]);
const eqLabel = g => g.frame.$eval('.ss-eq', e => e.getAttribute('aria-label'));
const button = (g, text) => g.frame.evaluate(text => [...document.querySelectorAll('.side button')].find(b => b.textContent === text).click(), text);
const check = async g => { await g.frame.click('.side .btn-go'); return g.frame.innerText('.feedback'); };
const won = g => g.until(() => !!document.querySelector('.done'));

test('home: three screens, Challenges and About', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Slope', 'Slope and intercept', 'Point and slope', 'Challenges', 'Topics', 'Rise and run', 'Grades 7-8']) assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Slope: drag a point, the slope worked out, a vertical line, the number boxes, keys and the sled', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="slope"]');
  let d = await g.inst();
  assert.deepEqual([d.P, d.Q], [[-3, -1], [3, 2]]);
  assert.equal(d.line.text, 'y = 1/2x + 1/2');
  assert.equal(await eqLabel(g), 'y = 1/2x + 1/2');
  assert.match(await g.frame.innerText('.ss-work'), /= 3 ÷ 6\n.*slope = 1\/2/);
  // drag Q to (3, 5): rise 6, run 6
  await dragTo(g, [3, 2], [3, 5]);
  d = await g.inst();
  assert.deepEqual(d.Q, [3, 5]);
  assert.equal(d.line.text, 'y = x + 2');
  // straight up: undefined
  await box(g, 'x₂', -3);
  d = await g.inst();
  assert.equal(d.line.vertical, true);
  assert.match(await g.frame.innerText('.ss-work'), /undefined/);
  assert.equal(await eqLabel(g), 'x = −3');
  // the two points can't be the same
  await box(g, 'y₂', -1);
  assert.deepEqual((await g.inst()).Q, [-3, 5]);
  // keys: 1 picks P, the arrows move it
  await box(g, 'x₂', 3);
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('1');
  await g.p.keyboard.press('ArrowUp');
  await g.p.keyboard.press('ArrowUp');
  assert.deepEqual((await g.inst()).P, [-3, 1]);
  // the sled starts at the high end
  await button(g, 'Let it slide');
  assert.equal((await g.inst()).sled, true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Slope and intercept: the handles, the boxes, y = mx + b with a stacked fraction, kept lines and the point checker', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="intercept"]');
  let d = await g.inst();
  assert.equal(d.line.text, 'y = 1/2x + 1');
  assert.equal(await g.frame.$$eval('.ss-eq .ss-frac', f => f.length), 1, 'the 1/2 is stacked');
  // the intercept moves only up and down the y-axis
  await dragTo(g, [0, 1], [3, -2]);
  d = await g.inst();
  assert.equal(d.b, -2);
  // the slope handle at (run, b + rise) = (2, -1): drag it to (1, 1): rise 3, run 1
  await dragTo(g, [2, -1], [1, 1]);
  d = await g.inst();
  assert.deepEqual([d.rise, d.run], [3, 1]);
  assert.equal(await eqLabel(g), 'y = 3x − 2');
  // a negative run is turned round
  await box(g, 'Run', -2);
  d = await g.inst();
  assert.deepEqual([d.rise, d.run], [-3, 2]);
  // run 0 is refused
  await box(g, 'Run', 0);
  assert.equal((await g.inst()).run, 2);
  await button(g, 'Keep this line');
  await box(g, 'b', 4);
  await button(g, 'Keep this line');
  assert.deepEqual((await g.inst()).kept, ['y = -3/2x - 2', 'y = -3/2x + 4']);
  assert.match(await g.frame.innerText('.ss-kept'), /y = −3\/2x − 2/);
  await button(g, 'Clear kept lines');
  assert.deepEqual((await g.inst()).kept, []);
  // the point checker: drag it onto the line at (2, 1)
  d = await g.inst();
  await dragTo(g, d.tool, [2, 1]);
  assert.deepEqual((await g.inst()).tool, [2, 1]);
  assert.match(await g.frame.innerText('.side'), /Point checker at \(2, 1\)/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Point and slope: y − y₁ = m(x − x₁) and the same line as y = mx + b', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'point' } });
  await box(g, 'x₁', 2); await box(g, 'y₁', -3); await box(g, 'Rise', 3); await box(g, 'Run', 1);
  assert.equal(await eqLabel(g), 'y + 3 = 3(x − 2)');
  assert.match(await g.frame.innerText('.side'), /The same line: y = 3x − 9/);
  await dragTo(g, [2, -3], [0, 0]);
  assert.equal(await eqLabel(g), 'y = 3x');
  await box(g, 'Rise', -1); await box(g, 'x₁', -4);
  assert.equal(await eqLabel(g), 'y = −(x + 4)');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges: slope 2 (a miss, then stars and progress), write the equation, place points, parallel', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  assert.match(await check(g), /This slope is 2\/5/);
  await box(g, 'y₂', 7);   // (-2,-3) to (3,7): 10/5
  await g.frame.click('.side .btn-go');
  await won(g);
  assert.equal((await g.state()).stars.slope2, 2);
  assert.ok((await g.msgs('brb:progress')).length > 0, 'progress reached the page');
  await g.ctx.close();

  const w = await open(SLUG, { params: { chapter: 'challenge', level: 5 } });
  assert.equal(await w.frame.$eval('.ss-eq', e => e.closest('.panel').hidden), true, 'the line and its settings are hidden');
  assert.match(await check(w), /Type the slope/);
  await w.frame.fill('.side label.ss-field:has-text("Slope m") input', '1.5');
  await w.frame.fill('.side label.ss-field:has-text("Intercept b") input', '1');
  assert.match(await check(w), /Where does the red line cross/);
  await w.frame.fill('.side label.ss-field:has-text("Intercept b") input', '2');
  await w.frame.click('.side .btn-go');
  await won(w);
  await w.ctx.close();

  const pl = await open(SLUG, { params: { chapter: 'challenge', level: 7 } });
  const tap = async p => { const d = await pl.inst(); const [x, y] = px(d, p); await pl.click(x, y); };
  await tap([0, 4]); await tap([1, 1]);
  assert.match(await check(pl), /1 of your points/);
  await tap([1, 1]); await tap([1, 3]);
  assert.match(await check(pl), /Place 1 more/);
  await tap([5, -1]);
  assert.deepEqual((await pl.inst()).marks, [[0, 4], [1, 3], [5, -1]]);
  await pl.frame.click('.side .btn-go');
  await won(pl);
  // the line stayed put (it is locked)
  assert.equal((await pl.inst()).line.text, 'y = -x + 4');
  assert.deepEqual(pl.errors, []);
  await pl.ctx.close();

  const pa = await open(SLUG, { params: { chapter: 'challenge', level: 8 } });
  assert.deepEqual((await pa.inst()).kept, ['y = 2x + 1']);
  await box(pa, 'b', -3);
  assert.match(await check(pa), /slopes must be the same/);
  await box(pa, 'Rise', 2);
  await pa.frame.click('.side .btn-go');
  await won(pa);
  assert.deepEqual(pa.errors, []);
  await pa.ctx.close();
});

test('a lesson that locks a screen, and a phone: no Home, no tabs, no sideways scroll', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { width: 390, height: 844, params: { chapter: 'intercept', lock: 1 } });
  assert.equal((await g.state()).view, 'screen');
  assert.equal(await g.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true);
  assert.equal(await g.noSideScroll(), true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});
