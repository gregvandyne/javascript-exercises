// Slope Slide (labkit/activities/slope-slide; docs/plans/science-and-math-lab.md) in real Chromium inside the production
// game frame: the home and About, the four screens (Slope, Slope and intercept, Point and slope, Rate of change),
// dragging points and handles that snap to the grid, the number boxes, typing into the equation, the keys (handles, two
// point checkers, the marks' cursor), kept lines on every screen, the reference lines, a hidden equation, standard form,
// similar triangles, the perpendicular line, the table of values, the sled, and all nineteen challenges: each draws a
// fresh setup (seeded here), fails while it isn't done and passes once it is, through the side panel and the keys.
// Every screen at a phone (390 x 844) and a Chromebook (1366 x 671): no errors, no sideways scroll.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'slope-slide';
/** The challenges, easiest first (their stars are saved under these ids). */
const IDS = ['slope2', 'negHalf', 'lift', 'graph1', 'slopeTyped', 'graph2', 'write', 'place', 'similar', 'setPoint', 'pointSlope', 'graphPS', 'writePS', 'table', 'proportional', 'compare', 'linear', 'parallel', 'perp'];
/** The stage pixel of a grid point. */
const px = (d, p) => [d.geo.cx + p[0] * d.geo.s, d.geo.cy - p[1] * d.geo.s];
const dragTo = async (g, from, to) => { const d = await g.inst(); const a = px(d, from), b = px(d, to); await g.drag(a[0], a[1], b[0], b[1]); };
const box = (g, label, v) => g.frame.evaluate(([label, v]) => {
  const l = [...document.querySelectorAll('.side label.ss-field')].find(x => x.querySelector('span').textContent === label && !x.closest('[hidden]'));
  const i = l.querySelector('input'); i.value = v; i.dispatchEvent(new Event('change'));
}, [label, v]);
const disabled = (g, label) => g.frame.evaluate(label => [...document.querySelectorAll('.side label.ss-field')].find(x => x.querySelector('span').textContent === label).querySelector('input').disabled, label);
/** Types into a challenge's answer box (taken when the box is left, as a student does). */
const answer = async (g, label, v) => {
  const loc = g.frame.locator('.side section.panel', { has: g.frame.locator('h3', { hasText: 'Your answer' }) }).locator('label.ss-field', { hasText: label }).locator('input');
  await loc.fill(String(v)); await loc.press('Tab');
};
/** Types into the equation itself. */
const typeEq = async (g, k, v) => { const i = g.frame.locator(`.ss-edit input[data-eq="${k}"]`); await i.fill(String(v)); await i.press('Enter'); };
const eqLabel = g => g.frame.$eval('.ss-eq[role="img"]', e => e.getAttribute('aria-label'));
const button = (g, text) => g.frame.evaluate(text => [...document.querySelectorAll('.side button')].find(b => b.textContent === text).click(), text);
const tick = (g, text) => g.frame.evaluate(text => [...document.querySelectorAll('.side label.row')].find(l => l.textContent === text).querySelector('input').click(), text);
const sideText = g => g.frame.innerText('.side');
const check = async g => { await g.frame.click('.side .btn-go'); return g.frame.innerText('.feedback'); };
const won = g => g.until(() => !!document.querySelector('.done'));
const fr = f => (f.d === 1 ? String(f.n) : `${f.n}/${f.d}`);
const keys = async (g, ...ks) => { for (const k of ks) await g.p.keyboard.press(k); };
/** Moves the marks' cursor from `from` to `to` with the arrow keys. */
const walk = async (g, from, to) => {
  for (let k = 0; k < Math.abs(to[0] - from[0]); k++) await g.p.keyboard.press(to[0] > from[0] ? 'ArrowRight' : 'ArrowLeft');
  for (let k = 0; k < Math.abs(to[1] - from[1]); k++) await g.p.keyboard.press(to[1] > from[1] ? 'ArrowUp' : 'ArrowDown');
};
const onLine = (s, x) => { const y = (s.m.n * x * s.b.d + s.b.n * s.m.d) / (s.m.d * s.b.d); return Number.isInteger(y) && Math.abs(y) <= 10 ? [x, y] : null; };

test('home: four screens, Challenges and About, grades 7-10', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Slope', 'Slope and intercept', 'Point and slope', 'Rate of change', 'Challenges', 'Topics', 'Rise and run', 'Perpendicular lines', 'Grades 7-10']) assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Slope: drag a point, the slope worked out, a vertical line, boxes, keys, kept lines, two point checkers, y = x, a hidden equation, standard form, similar triangles and the sled', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="slope"]');
  let d = await g.inst();
  assert.deepEqual([d.P, d.Q], [[-3, -1], [3, 2]]);
  assert.equal(d.line.text, 'y = 1/2x + 1/2');
  assert.equal(await eqLabel(g), 'y = 1/2x + 1/2');
  assert.match(await g.frame.innerText('.ss-work'), /= 3 ÷ 6\n.*slope = 1\/2/);
  // the grid says what is on it
  assert.match(await g.frame.$eval('.stage canvas', c => c.getAttribute('aria-label')), /Now y = 1\/2x \+ 1\/2/);
  // drag Q to (3, 5): rise 6, run 6
  await dragTo(g, [3, 2], [3, 5]);
  d = await g.inst();
  assert.deepEqual(d.Q, [3, 5]);
  assert.equal(d.line.text, 'y = x + 2');
  // keep it (kept lines on this screen too)
  await button(g, 'Keep this line');
  assert.deepEqual((await g.inst()).kept, ['y = x + 2']);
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
  await keys(g, '1', 'ArrowUp', 'ArrowUp');
  assert.deepEqual((await g.inst()).P, [-3, 1]);
  // keys: 3 turns on point checker 1 and moves it; 4 the second one
  await keys(g, '3', 'ArrowLeft', 'ArrowUp');
  d = await g.inst();
  assert.deepEqual(d.tools[0], [4, -5]);
  assert.deepEqual(d.show.tools, [true, false]);
  await keys(g, '4', 'ArrowRight');
  d = await g.inst();
  assert.deepEqual(d.tools[1], [-5, 5]);
  assert.match(await sideText(g), /Point checker 1 at \(4, −5\)[\s\S]*Point checker 2 at \(−5, 5\)/);
  // move checker 2 onto the line (through (-3, 1) and (3, 5): (0, 3)) and it says so
  await keys(g, 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown');
  assert.match(await sideText(g), /Point checker 2 at \(0, 3\): on the line/);
  // y = x and y = -x, standard form, a hidden equation
  await tick(g, 'The lines y = x and y = −x');
  assert.equal((await g.inst()).show.refs, true);
  await tick(g, 'Standard form Ax + By = C');
  assert.match(await g.frame.innerText('.ss-work'), /Standard form: 2x − 3y = −9/);
  await tick(g, 'Hide the equation');
  assert.match(await g.frame.innerText('.side'), /The equation is hidden/);
  assert.equal(await g.frame.innerText('.ss-work'), '');
  await tick(g, 'Hide the equation');
  // similar triangles: a second triangle, twice the smallest step, the same slope; it slides along the line
  await tick(g, 'A second triangle on the line');
  d = await g.inst();
  assert.deepEqual([d.big.run, d.big.rise], [6, 4]);
  assert.match(await sideText(g), /Second triangle: rise 4 ÷ run 6 = 2\/3\. The small one: rise 4 ÷ run 6 = 2\/3/);
  await box(g, 'Size', 1);
  const at = (await g.inst()).big.S;
  await button(g, '◀ Slide back');
  d = await g.inst();
  assert.deepEqual([d.big.run, d.big.rise], [3, 2]);
  assert.deepEqual(d.big.S, [at[0] - 3, at[1] - 2]);
  // the sled starts at the high end
  await button(g, 'Let it slide');
  assert.equal((await g.inst()).sled, true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Slope and intercept: the handles, the boxes, typing into y = mx + b, kept lines, the perpendicular, the table and the point checker', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="intercept"]');
  let d = await g.inst();
  assert.equal(d.line.text, 'y = 1/2x + 1');
  assert.equal(await g.frame.$$eval('.ss-eq .ss-frac', f => f.length), 1, 'the 1/2 is stacked');
  // the intercept moves only up and down the y-axis
  await dragTo(g, [0, 1], [3, -2]);
  assert.equal((await g.inst()).b, -2);
  // the slope handle at (run, b + rise) = (2, -1): drag it to (1, 1): rise 3, run 1
  await dragTo(g, [2, -1], [1, 1]);
  d = await g.inst();
  assert.deepEqual([d.rise, d.run], [3, 1]);
  assert.equal(await eqLabel(g), 'y = 3x − 2');
  // a negative run is turned round; run 0 is refused
  await box(g, 'Run', -2);
  d = await g.inst();
  assert.deepEqual([d.rise, d.run], [-3, 2]);
  await box(g, 'Run', 0);
  assert.equal((await g.inst()).run, 2);
  await button(g, 'Keep this line');
  await box(g, 'b', 4);
  await button(g, 'Keep this line');
  assert.deepEqual((await g.inst()).kept, ['y = -3/2x - 2', 'y = -3/2x + 4']);
  assert.match(await g.frame.innerText('.ss-kept'), /y = −3\/2x − 2/);
  await button(g, 'Clear kept lines');
  assert.deepEqual((await g.inst()).kept, []);
  // type into the equation: m = 0.75 (3/4), b = -1; a bad slope is refused
  await tick(g, 'Type into the equation');
  await typeEq(g, 'm', '0.75');
  await typeEq(g, 'b', '−1');
  assert.equal((await g.inst()).line.text, 'y = 3/4x - 1');
  await typeEq(g, 'm', 'abc');
  assert.equal((await g.inst()).line.text, 'y = 3/4x - 1');
  assert.equal(await g.frame.inputValue('.ss-edit input[data-eq="m"]'), '3/4');
  // the perpendicular through (0, b): slope -4/3
  await tick(g, 'The perpendicular line');
  assert.match(await g.frame.innerText('.ss-work'), /Perpendicular \(dashed\): slope −4\/3, because 3\/4 × −4\/3 = −1/);
  // the table of values
  await tick(g, 'Table of values');
  assert.match(await g.frame.innerText('.ss-table'), /x\ty\n−2\t−5\/2\n−1\t−7\/4\n0\t−1/);
  // the point checker: drag it onto the line at (4, 2)
  d = await g.inst();
  await dragTo(g, d.tool, [4, 2]);
  assert.deepEqual((await g.inst()).tool, [4, 2]);
  assert.match(await sideText(g), /Point checker 1 at \(4, 2\): on the line/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Point and slope: y − y₁ = m(x − x₁), typed into the equation, and the same line as y = mx + b', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'point' } });
  await box(g, 'x₁', 2); await box(g, 'y₁', -3); await box(g, 'Rise', 3); await box(g, 'Run', 1);
  assert.equal(await eqLabel(g), 'y + 3 = 3(x − 2)');
  assert.match(await sideText(g), /The same line: y = 3x − 9/);
  await dragTo(g, [2, -3], [0, 0]);
  assert.equal(await eqLabel(g), 'y = 3x');
  await box(g, 'Rise', -1); await box(g, 'x₁', -4);
  assert.equal(await eqLabel(g), 'y = −(x + 4)');
  await tick(g, 'Type into the equation');
  await typeEq(g, 'y1', '2'); await typeEq(g, 'x1', '1'); await typeEq(g, 'm', '-1/2');
  assert.equal(await eqLabel(g), 'y − 2 = −1/2(x − 1)');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Rate of change: a story, the unit rate, the start value, proportional or not, and the table with y ÷ x', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'rate' } });
  let text = await sideText(g);
  assert.match(text, /Unit rate \(the slope\): 2 per pencil/);
  assert.match(text, /Proportional: the line goes through \(0, 0\), so y ÷ x is 2 at every point/);
  assert.match(await g.frame.innerText('.ss-table'), /y ÷ x\n0\t0\t—\n1\t2\t2\n2\t4\t2/);
  await g.frame.click('.side .seg button:has-text("A taxi")');
  text = await sideText(g);
  assert.match(text, /fare in dollars, with a start fee/);
  assert.match(text, /Not proportional: it starts at 3/);
  assert.match(await g.frame.innerText('.ss-table'), /1\t5\t5\n2\t7\t7\/2/);
  await box(g, 'Start b', 0);
  assert.match(await sideText(g), /Proportional/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

/** Opens challenge n from the Challenges list with its setup pinned (pin: { seed, tier }; none: a random one). */
async function openLevel(n, pin, o = {}) {
  const g = await open(SLUG, o);
  if (pin) await g.frame.evaluate(pin => { window.__brbTest.slopePin = pin; }, pin);
  await g.frame.click('[data-screen="challenge"]');
  await g.frame.click(`[data-level="${n}"]`);
  await g.until(() => window.__brbTest.labState().view === 'level');
  return g;
}

/** Plays challenge n (seeded): a wrong state fails, then it is solved through the side panel, the equation or the keys. */
async function play(n, o = {}) {
  const g = await openLevel(n, { seed: o.seed ?? 11, ...(o.tier != null ? { tier: o.tier } : {}) });
  const d = await g.inst(), s = d.spec, id = (await g.state()).title;
  const fb = await check(g);
  assert.ok(!(await g.frame.$('.feedback.ok')), `challenge ${n} (${id}) is not passed as it starts: ${fb}`);
  const choose = async (right, wrong) => {
    await g.frame.click(`.side .seg button:has-text("${wrong}")`);
    await check(g);
    assert.ok(!(await g.frame.$('.feedback.ok')) && !(await g.frame.$('.done')), `${id}: the wrong choice fails`);
    await g.frame.click(`.side .seg button:has-text("${right}")`);
  };
  switch (n) {
    case 1: case 2: { await box(g, 'x₂', d.P[0] + s.m.d); await box(g, 'y₂', d.P[1] + s.m.n); break; }
    case 3: { assert.equal(await disabled(g, 'Rise'), true, 'the slope is fixed'); await box(g, 'b', s.b); break; }
    case 4: case 6: case 18: case 19: { await box(g, 'Rise', s.line.m.n); await box(g, 'Run', s.line.m.d); await box(g, 'b', s.line.b.n); break; }
    case 5: { assert.match(await sideText(g), /The red line goes through \(/); await typeEq(g, 'm', fr(s.line.m)); break; }
    case 7: {
      assert.match(await sideText(g), new RegExp(`The red line goes through \\(${s.dots[0][0]}, ${s.dots[0][1]}\\), \\(${s.dots[1][0]}, ${s.dots[1][1]}\\)`.replace(/-/g, '−')));
      await answer(g, 'Slope m', fr(s.line.m)); await answer(g, 'Intercept b', String(s.line.b.n + 1));
      assert.match(await check(g), /Where does the red line cross/);
      await answer(g, 'Intercept b', String(s.line.b.n));
      break;
    }
    case 8: {
      // by keyboard: the cursor, Enter places a point, Enter again takes it away
      const pts = []; for (let x = -10; x <= 10 && pts.length < 3; x++) { const p = onLine(s.line, x); if (p) pts.push(p); }
      await g.frame.focus('.stage canvas');
      let at = [0, 0];
      const off = [0, s.line.b.n + 1];
      await walk(g, at, off); at = off; await keys(g, 'Enter');
      assert.match(await check(g), /1 of your points/);
      await g.frame.focus('.stage canvas'); await keys(g, 'Enter');
      assert.match(await sideText(g), /No points placed yet/);
      for (const p of pts) { await walk(g, at, p); at = p; await keys(g, 'Enter'); }
      assert.deepEqual((await g.inst()).marks, pts);
      break;
    }
    case 9: { assert.match(await sideText(g), /Your answer/); await answer(g, 'Rise of the bigger triangle', s.k * s.rise); break; }
    case 10: { await box(g, 'x₁', s.p[0]); await box(g, 'y₁', s.p[1]); break; }
    case 11: case 12: { await box(g, 'x₁', s.p[0]); await box(g, 'y₁', s.p[1]); await box(g, 'Rise', s.m.n); await box(g, 'Run', s.m.d); break; }
    case 13: { await answer(g, 'x₁', s.dots[1][0]); await answer(g, 'y₁', s.dots[1][1]); await answer(g, 'Slope m', fr(s.line.m)); break; }
    case 14: { await box(g, 'Rise', s.line.m.n); await box(g, 'Run', s.line.m.d); await box(g, 'Start b', s.line.b.n); break; }
    case 15: { await choose(s.prop ? 'Yes' : 'No', s.prop ? 'No' : 'Yes'); break; }
    case 16: {
      const va = s.a.n / s.a.d, vb = s.b.n / s.b.d, right = va > vb ? 'A, the red line' : va < vb ? 'B, the table' : 'The same';
      await choose(right, right === 'The same' ? 'B, the table' : 'The same'); break;
    }
    case 17: { await choose(s.linear ? 'Linear' : 'Not linear', s.linear ? 'Not linear' : 'Linear'); break; }
    default: throw new Error('no solver for ' + n);
  }
  await g.frame.click('.side .btn-go');
  await won(g);
  assert.ok((await g.state()).stars[IDS[n - 1]] >= 1, `${id}: stars saved`);
  assert.ok((await g.msgs('brb:progress')).length > 0, `${id}: progress reached the page`);
  assert.deepEqual(g.errors, [], `challenge ${n}: no errors`);
  await g.ctx.close();
}

test('challenges: all nineteen fail while not done and pass once done (seeded), with stars and progress', { skip, timeout: 240_000 }, async () => {
  for (let n = 1; n <= 19; n++) await play(n);
});

test('challenges: harder numbers on a replay (tier 2) still pass', { skip, timeout: 240_000 }, async () => {
  for (const n of [1, 4, 7, 9, 13, 14, 17, 19]) await play(n, { tier: 2, seed: 5 });
});

test('challenges: a fresh setup every play, the same one for the same seed, fractions once passed', { skip, timeout: 120_000 }, async () => {
  const spec = async pin => { const g = await openLevel(7, Object.keys(pin).length ? pin : null); const s = (await g.inst()).spec; const goal = await g.frame.innerText('.goal p'); await g.ctx.close(); return { s, goal }; };
  const a = await spec({ seed: 4 }), b = await spec({ seed: 4 });
  assert.deepEqual(a.s, b.s, 'one seed, one setup');
  const seen = new Set();
  for (let k = 0; k < 4; k++) seen.add(JSON.stringify((await spec({})).s));
  assert.ok(seen.size >= 2, 'a new setup on each play');
  const easy = await spec({ seed: 9, tier: 0 }), hard = await spec({ seed: 9, tier: 2 });
  assert.equal(easy.s.line.m.d, 1, 'tier 0: a whole-number slope');
  assert.ok(hard.s.line.m.d > 1, 'tier 2: a fraction');
  // passed once: the replay draws new, harder numbers (a fraction slope), and the goal names them
  const g = await openLevel(1, { seed: 6 });
  let d = await g.inst();
  assert.equal(d.spec.tier, 0);
  await box(g, 'x₂', d.P[0] + d.spec.m.d); await box(g, 'y₂', d.P[1] + d.spec.m.n);
  await g.frame.click('.side .btn-go');
  await won(g);
  await g.frame.evaluate(() => { delete window.__brbTest.slopePin; });
  await g.frame.click('.done button >> text=/All (challenges|levels)/');
  await g.frame.click('[data-level="1"]');
  d = await g.inst();
  assert.equal(d.spec.tier, 2, 'three stars: the hardest numbers');
  assert.ok(d.spec.m.d > 1, 'a fraction slope on the replay');
  assert.ok((await g.frame.innerText('.goal p')).includes(`slope of ${d.spec.m.n}/${d.spec.m.d}`));
  await g.ctx.close();
  // a goal with numbers names this play's numbers
  const g1 = await spec({ seed: 3, tier: 0 });
  assert.ok(g1.goal.includes('Write the equation'), g1.goal);
});

test('every screen at a phone and a Chromebook: no errors, no sideways scroll; a locked lesson has no Home or tabs', { skip, timeout: 180_000 }, async () => {
  for (const [width, height] of [[390, 844], [1366, 671]]) {
    for (const chapter of ['slope', 'intercept', 'point', 'rate']) {
      const g = await open(SLUG, { width, height, params: { chapter } });
      assert.equal((await g.state()).view, 'screen');
      assert.equal(await g.noSideScroll(), true, `${chapter} at ${width}`);
      assert.equal(await g.frame.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), true, `${chapter} at ${width}: no page scroll`);
      assert.deepEqual(g.errors, []);
      await g.ctx.close();
    }
  }
  const g = await open(SLUG, { width: 390, height: 844, params: { chapter: 'intercept', lock: 1 } });
  assert.equal(await g.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true);
  assert.equal(await g.noSideScroll(), true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the grid lines show or hide, and the lines themselves hide (the points stay) on every screen', { skip, timeout: 150_000 }, async () => {
  const screens = await (async () => { const g = await open(SLUG); const ids = await g.frame.$$eval('[data-screen]', l => l.map(x => x.dataset.screen).filter(x => x !== 'challenge')); await g.ctx.close(); return ids; })();
  for (const sc of screens) {
    const g = await open(SLUG, { params: { chapter: sc } });
    let d = await g.inst();
    assert.equal(d.show.grid, true); assert.equal(d.show.lines, true);
    await g.frame.click('.side [data-k="grid"]');
    d = await g.inst();
    assert.equal(d.show.grid, false, `${sc}: grid off`);
    assert.match(await g.frame.innerText('.live'), /Grid lines off/);
    await g.frame.click('.side [data-k="grid"]');
    assert.equal((await g.inst()).show.grid, true, `${sc}: grid back`);
    // hide the lines: the screen's line is not drawn, its points are, and the grid's label says so
    await g.frame.click('.side [data-k="hideLines"]');
    d = await g.inst();
    assert.equal(d.show.lines, false);
    assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /lines are hidden/);
    await g.frame.click('.side [data-k="hideLines"]');
    assert.equal((await g.inst()).show.lines, true);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
});
