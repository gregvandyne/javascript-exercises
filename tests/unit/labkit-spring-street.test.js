// Spring Street (labkit/activities/spring-street; docs/plans/science-and-math-lab.md) in real Chromium inside the
// production game frame: the home and About, every screen (Intro, Forces, Energy, Lab) and what it has, hanging masses
// by drag and by the side panel, the physics the screens show (rest stretch, balanced forces, energy kept, the period),
// the challenges (Check, an answer box, stars, progress) and a lesson that locks a screen.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'spring-street';
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} ± ${tol}`);
/** Sets a range slider in the side panel by its label text. */
const slide = (g, label, v) => g.frame.evaluate(([label, v]) => {
  const s = [...document.querySelectorAll('.side .slider')].find(x => x.querySelector('label span').textContent === label);
  const i = s.querySelector('input'); i.value = v; i.dispatchEvent(new Event('input'));
}, [label, v]);
const check = (g, text, on) => g.frame.evaluate(([text, on]) => {
  const l = [...document.querySelectorAll('.side label.row')].find(x => x.textContent.trim() === text);
  const i = l.querySelector('input'); if (i.checked !== on) i.click();
}, [text, on]);
const button = (g, text) => g.frame.evaluate(text => [...document.querySelectorAll('.side button')].find(b => b.textContent === text).click(), text);
const waitStill = (g, i = 0) => g.until(i => { const s = window.__brbTest.labInst().debug().springs[i]; return Math.abs(s.v) < 0.01 && Math.abs(s.y - s.rest) < 0.004; }, i, 40_000);

test('home: four screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Intro', 'Forces', 'Energy', 'Lab', 'Challenges', 'Topics', 'Sample learning goals', "Springs and Hooke's law", 'Grades 6-8'])
    assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Intro: drag a mass onto a spring, it rests where the pull equals the weight; the side panel, gravity and the mystery crates', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="intro"]');
  let d = await g.inst();
  assert.equal(d.springs.length, 2);
  assert.deepEqual(d.shelf.map(m => m.id), ['m50', 'm100', 'm250', 'red', 'green', 'blue']);
  // drag the 250 g mass onto spring 1
  const m = d.shelf.find(x => x.id === 'm250');
  await g.drag(m.x, m.y, d.springs[0].x, d.geo.hook + 0.4 * d.geo.ppm);
  d = await g.inst();
  assert.equal(d.springs[0].id, 'm250');
  near(d.springs[0].rest, 0.25 * 9.8 / 5, 1e-9, 'rest stretch = mg/k');
  // Rest it: still, at the rest line; the readout says so
  await button(g, 'Rest it');
  d = await g.inst();
  near(d.springs[0].y, 0.49, 1e-6, 'at rest');
  assert.match(await g.frame.innerText('.side'), /250 g: stretched 49\.0 cm now; at rest 49\.0 cm\./);
  // a stiffer spring 2 with the red crate by the side panel; a mystery's rest is not given away
  await g.frame.selectOption('select[aria-label="Mass on spring 2"]', 'red');
  d = await g.inst();
  assert.equal(d.springs[1].id, 'red');
  assert.match(await g.frame.innerText('.side'), /the red crate: stretched .* now; at rest \?\./);
  // the Moon: weaker gravity, a shorter stretch
  await g.frame.click('.side .seg button:text("Moon")');
  d = await g.inst();
  near(d.g, 1.6, 1e-9, 'Moon gravity');
  near(d.springs[0].rest, 0.25 * 1.6 / 5, 1e-9, 'Moon rest');
  // a custom gravity
  await g.frame.click('.side .seg button:text("Custom")');
  await slide(g, 'Gravity', 20);
  near((await g.inst()).g, 20, 1e-9, 'custom gravity');
  // drag a hanging mass off sideways: back on the shelf
  d = await g.inst();
  const end = d.springs[0].end;
  await g.drag(d.springs[0].x, end + 30, d.springs[0].x + 200, end + 30);
  d = await g.inst();
  assert.equal(d.springs[0].id, null);
  assert.ok(d.shelf.some(x => x.id === 'm250'));
  // the lines, ruler and marker can be turned on and off; pause and step
  for (const c of ['Rest line (green)', 'Marker line (drag it)', 'Ruler']) await check(g, c, true);
  await button(g, 'Pause');
  assert.equal((await g.inst()).paused, true);
  await button(g, 'Step');
  assert.deepEqual(g.errors, []);
  assert.equal(await g.noSideScroll(), true);
  await g.ctx.close();
});

test('the keyboard: 1 and 2 pick a spring, arrows pull it, Space lets go', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="intro"]');
  await g.frame.selectOption('select[aria-label="Mass on spring 2"]', 'm100');
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('2');
  await g.p.keyboard.press('p');
  const y0 = (await g.inst()).springs[1].y;
  await g.p.keyboard.press('Shift+ArrowDown');
  await g.p.keyboard.press('Shift+ArrowDown');
  let d = await g.inst();
  assert.equal(d.paused, true);
  assert.equal(d.springs[1].held, true);
  near(d.springs[1].y, y0 + 0.2, 1e-9, 'pulled 20 cm');
  await g.p.keyboard.press('p');
  await g.p.keyboard.press('Space');
  d = await g.inst();
  assert.equal(d.springs[1].held, false);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Forces: at the rest line the total is zero; pulled down, the spring pulls up harder than the weight', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="forces"]');
  for (const c of ['Weight', 'Spring’s pull', 'Friction', 'Total force', 'Show the values']) await check(g, c, true);
  await button(g, 'Rest it');
  let f = (await g.inst()).forces;
  near(f.weight, 0.1 * 9.8, 1e-9, 'weight');
  near(f.total, 0, 1e-6, 'total at rest');
  // hold it 10 cm below rest: the spring wins, by k × 0.1 = 0.5 N
  await button(g, 'Pause');
  await button(g, 'Pull down 10 cm');
  f = (await g.inst()).forces;
  near(f.total, -0.5, 1e-6, 'total 10 cm below rest (up is negative)');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Energy: with no friction the total stays the same; with friction the motion turns into heat', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="energy"]');
  await slide(g, 'Friction', 0);
  await button(g, 'Pull down 10 cm');
  await button(g, 'Clear the heat');
  const e0 = (await g.inst()).energy;
  await g.p.waitForTimeout(1500);
  const e1 = (await g.inst()).energy;
  near(e1.total, e0.total, 0.002, 'energy kept');
  assert.ok(e1.heat < 1e-6, 'no heat without friction');
  await slide(g, 'Friction', 60);
  await g.p.waitForTimeout(1500);
  const e2 = (await g.inst()).energy;
  assert.ok(e2.heat > 0.01, 'friction made heat');
  near(e2.total, e0.total, 0.003, 'total still the same');
  // move the height zero: the total moves, the heat doesn't
  await button(g, 'Zero up');
  assert.equal((await g.inst()).zeroAt < (await g.inst()).springs[0].rest, true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Lab: any mass, the stopwatch, the trace and the period 2π√(m/k)', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="lab"]');
  await slide(g, 'Mass', 250);
  await slide(g, 'Stiffness', 10);
  await slide(g, 'Friction', 0);
  await button(g, 'Pull down 10 cm');
  await g.until(() => window.__brbTest.labInst().debug().springs[0].period != null, null, 20_000);
  await g.p.waitForTimeout(1200);
  const d = await g.inst();
  near(d.springs[0].period, 2 * Math.PI * Math.sqrt(0.25 / 10), 0.02, 'measured period');
  assert.ok(d.trace > 20, 'a trace');
  // the stopwatch: tap it on the street, and the side panel
  const w = d.geo.watch;
  await g.click(w.x + w.w / 2, w.y + w.h / 2);
  await g.p.waitForTimeout(500);
  await button(g, 'Stop the stopwatch');
  const t1 = (await g.inst()).watch;
  assert.equal(t1.on, false);
  assert.ok(t1.t > 0.2, `the stopwatch ran: ${t1.t}`);
  await button(g, 'Reset');
  assert.equal((await g.inst()).watch.t, 0);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges: at rest (Check says what is missing, then stars and progress), and measuring a hidden stiffness', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  assert.deepEqual(await g.state().then(s => [s.view, s.arg]), ['level', 0]);
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.innerText('.feedback'), /250 g mass on spring 1/);
  await g.frame.selectOption('select[aria-label="Mass on spring 1"]', 'm250');
  await button(g, 'Rest it');
  await g.frame.click('.side .btn-go');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.hang, 2, 'one miss: two stars');
  const sent = (await g.msgs('brb:progress')).length + (await g.msgs('brb:gameover')).length + (await g.msgs('brb:game-over')).length;
  assert.ok(sent > 0, 'progress reached the page');
  // level 8: the stiffness is hidden; the answer box
  await g.frame.evaluate(() => [...document.querySelectorAll('.done button')].find(b => /All levels/.test(b.textContent)).click());
  await g.frame.click('[data-level="8"]');
  assert.match(await g.frame.innerText('.side'), /\?/);
  assert.equal(await g.frame.$eval('.side input[type=range]', i => i.disabled), true, 'the mass is fixed');
  await button(g, 'Rest it');
  const d = await g.inst();
  const k = (0.2 * 9.8) / d.springs[0].y;
  near(k, 16, 1e-6, 'weight ÷ stretch');
  await g.frame.fill('.side input[type=number]', '30');
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.innerText('.feedback'), /Too big/);
  await g.frame.fill('.side input[type=number]', '16');
  await g.frame.click('.side .btn-go');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.measure, 2);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges: a one-second bounce, and Jupiter', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 7 } });
  await slide(g, 'Mass', 250);
  await slide(g, 'Stiffness', 10);
  await g.frame.click('.side .btn-go');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.period, 3);
  await g.ctx.close();
  const h = await open(SLUG, { params: { chapter: 'challenge', level: 3 } });
  await h.frame.selectOption('select[aria-label="Mass on spring 1"]', 'm100');
  await h.frame.click('.side .seg button:text("Jupiter")');
  near((await h.inst()).springs[0].rest, 0.1 * 24.8 / 10, 1e-9, 'about 25 cm');
  await h.frame.click('.side .btn-go');
  await h.until(() => !!document.querySelector('.done'));
  assert.deepEqual(h.errors, []);
  await h.ctx.close();
});

test('a lesson that locks a screen, and a phone: no Home, no tabs, no sideways scroll', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { width: 390, height: 844, params: { chapter: 'energy', lock: 1 } });
  assert.equal((await g.state()).view, 'screen');
  assert.equal(await g.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true);
  assert.equal(await g.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true);
  assert.equal(await g.noSideScroll(), true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// The pilot playthrough (5 Dec 2026): a perfect first challenge read as 3 of 8 (38%, "Needs support") and finished the
// whole step. Now progress counts challenges passed (stars never), and the activity ends only when every challenge is
// passed; a step locked to one challenge counts it 1 of 1 and ends there, with no Next.
test('progress: one challenge passed is 1 of 8 and does not end the activity; a step locked to it is 1 of 1 and ends', { skip, timeout: 150_000 }, async () => {
  const pass1 = async g => {
    await g.frame.selectOption('select[aria-label="Mass on spring 1"]', 'm250');
    await button(g, 'Rest it');
    await g.frame.click('.side .btn-go');
    await g.until(() => !!document.querySelector('.done'));
  };
  const ends = async g => (await g.msgs('brb:gameover')).length;
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  await pass1(free);
  assert.equal((await free.state()).stars.hang, 3);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 8, 1]], 'one of eight, the score one (never the stars)');
  assert.equal(await ends(free), 0, 'not the end of the activity');
  assert.equal(await free.frame.evaluate(() => [...document.querySelectorAll('.done button')].some(b => /Next/.test(b.textContent))), true);
  assert.deepEqual(free.errors, []);
  await free.ctx.close();

  const one = await open(SLUG, { params: { chapter: 'challenge', level: 1, lock: 1 } });
  await pass1(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal(await ends(one), 1, 'the step is done');
  assert.equal(await one.frame.evaluate(() => [...document.querySelectorAll('.done button')].some(b => /Next|All levels/.test(b.textContent))), false, 'nowhere else to go');
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});
