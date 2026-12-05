// Spring Street (labkit/activities/spring-street; docs/plans/science-and-math-lab.md) in real Chromium inside the
// production game frame: the home and About, every screen (Intro, Forces, Energy, Lab, Stretch, Teams) on a phone and a
// Chromebook and what each has (depth.json), hanging masses by drag and by the side panel, the physics the screens show
// (rest stretch, balanced forces, velocity and acceleration, energy kept, the period, Hooke's law, springs in a row and
// side by side), every challenge passed (and a wrong state failing), Guided and a lesson that locks a screen.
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
/** The n-th slider (0 first) with this label, e.g. spring 2's Mass. */
const slideN = (g, label, n, v) => g.frame.evaluate(([label, n, v]) => {
  const s = [...document.querySelectorAll('.side .slider')].filter(x => x.querySelector('label span').textContent === label)[n];
  const i = s.querySelector('input'); i.value = v; i.dispatchEvent(new Event('input'));
}, [label, n, v]);
/** A choice button in the side panel (the n-th with that text). */
const choose = (g, text, n = 0) => g.frame.evaluate(([text, n]) => [...document.querySelectorAll('.side .seg button')].filter(b => b.textContent === text)[n].click(), [text, n]);
const set = (g, o) => g.frame.evaluate(o => window.__brbTest.labInst().set(o), o);
const checkNow = async g => { await g.frame.click('.side .btn-go'); return g.frame.innerText('.feedback'); };
const passes = async (g, id, stars) => { await g.frame.click('.side .btn-go'); await g.until(() => !!document.querySelector('.done') || /no/.test(document.querySelector('.feedback').className)); assert.equal(await g.frame.evaluate(() => !!document.querySelector('.done')), true, `${id}: ${await g.frame.innerText('.feedback')}`); if (stars) assert.equal((await g.state()).stars[id], stars, id); };
const answerBox = async (g, v) => { await g.frame.fill('.side input[type=number]', String(v)); };
const waitStill = (g, i = 0) => g.until(i => { const s = window.__brbTest.labInst().debug().springs[i]; return Math.abs(s.v) < 0.01 && Math.abs(s.y - s.rest) < 0.004; }, i, 40_000);

test('home: six screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Intro', 'Forces', 'Energy', 'Lab', 'Stretch', 'Teams', 'Challenges', 'Topics', 'Sample learning goals', "Springs and Hooke's law", 'Springs in a row and side by side', 'Grades 6-12'])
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
  await g.frame.evaluate(() => [...document.querySelectorAll('.done button')].find(b => /All (challenges|levels)/.test(b.textContent)).click());
  await g.frame.click('[data-level="8"]');
  assert.match(await g.frame.innerText('.side'), /\?/);
  assert.ok([12, 14, 16, 18, 20, 22].includes((await g.inst()).springs[0].k), 'a hidden stiffness, new each time');
  await set(g, { k: [16] });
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
test('progress: one challenge passed is 1 of 20 and does not end the activity; a step locked to it is 1 of 1 and ends', { skip, timeout: 150_000 }, async () => {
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
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 20, 1]], 'one of twenty, the score one (never the stars)');
  assert.equal(await ends(free), 0, 'not the end of the activity');
  assert.equal(await free.frame.evaluate(() => [...document.querySelectorAll('.done button')].some(b => /Next/.test(b.textContent))), true);
  assert.deepEqual(free.errors, []);
  await free.ctx.close();

  const one = await open(SLUG, { params: { chapter: 'challenge', level: 1, lock: 1 } });
  await pass1(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal(await ends(one), 1, 'the step is done');
  assert.equal(await one.frame.evaluate(() => [...document.querySelectorAll('.done button')].some(b => /Next|All (challenges|levels)/.test(b.textContent))), false, 'nowhere else to go');
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});

// ------------------------------------------------------------------------------------------------ every screen, two sizes
test('every screen opens clean on a phone and a Chromebook, with no sideways scroll', { skip, timeout: 150_000 }, async () => {
  for (const [width, height] of [[390, 844], [1366, 671]]) for (const sc of ['intro', 'forces', 'energy', 'lab', 'stretch', 'teams']) {
    const g = await open(SLUG, { width, height, params: { chapter: sc } });
    await g.p.waitForTimeout(250);
    const d = await g.inst();
    assert.equal(d.mode, sc, `${sc} at ${width}`);
    assert.equal(await g.noSideScroll(), true, `${sc} at ${width}: no sideways scroll`);
    assert.deepEqual(g.errors, [], `${sc} at ${width}`);
    await g.shot(`spring-${sc}-${width}`);
    await g.ctx.close();
  }
});

test('Intro: natural length (a longer spring is softer), the ruler to drag or move, the marker by buttons, fine steps, gravity down to 0', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'intro' } });
  await g.frame.selectOption('select[aria-label="Mass on spring 1"]', 'm100');
  await slide(g, 'Natural length', 40);
  let d = await g.inst();
  near(d.springs[0].L, 0.4, 1e-9, 'longer');
  near(d.springs[0].k, 4, 1e-9, '5 N/m × 30 ÷ 40, to the half');
  // the ruler: dragged anywhere; the button puts it beside a spring, 0 at its natural length
  const r0 = d.ruler;
  await g.drag(r0.x + 17, d.geo.hook + r0.z * d.geo.ppm + 100, r0.x + 117, d.geo.hook + r0.z * d.geo.ppm + 140);
  d = await g.inst();
  near(d.ruler.x, r0.x + 100, 2, 'ruler moved across'); near(d.ruler.z, r0.z + 40 / d.geo.ppm, 0.01, 'and down');
  await button(g, 'Ruler beside a spring');
  d = await g.inst();
  near(d.ruler.z, d.springs[1].L, 1e-9, 'beside spring 2');
  // the marker by buttons (keyboard-usable)
  await button(g, 'Pause');
  await button(g, 'Marker to the mass');
  d = await g.inst();
  assert.equal(d.show.marker, true);
  near(d.mk, d.springs[0].L + d.springs[0].y, 0.02, 'marker at the mass');
  await button(g, 'Marker down');
  near((await g.inst()).mk, d.mk + 0.01, 1e-9, '1 cm down');
  // Step: 0.01 s by default, 0.1 s by choice
  await button(g, 'Play');
  await button(g, 'Pull down 10 cm');
  await button(g, 'Pause');
  const y0 = (await g.inst()).springs[0].y;
  await button(g, 'Step');
  const y1 = (await g.inst()).springs[0].y;
  assert.ok(y1 !== y0 && Math.abs(y0 - y1) < 0.01, `a small step: ${y0} -> ${y1}`);
  await choose(g, '0.1 s');
  assert.equal((await g.inst()).stepBy, 0.1);
  // gravity off: rests at the natural length
  await choose(g, 'Custom');
  await slide(g, 'Gravity', 0);
  d = await g.inst();
  assert.equal(d.g, 0); assert.equal(d.springs[0].rest, 0);
  // Planet X: its gravity hidden in the readout
  await choose(g, 'Planet X');
  assert.match(await g.frame.innerText('.side'), /Gravity on Planet X: unknown/);
  assert.match(await g.frame.innerText('.side'), /at rest \?/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Forces: velocity and acceleration arrows, a stretch arrow, the centre line, two springs, Describe it now', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'forces' } });
  for (const c of ['Velocity arrow', 'Acceleration arrow', 'Stretch arrow (from the natural length)', 'Centre line of the bounce', 'Second spring, to compare']) await check(g, c, true);
  let d = await g.inst();
  assert.equal(d.count, 2); assert.equal(d.springs[1].id, 'm250');
  for (const k of ['velocity', 'accel', 'disp', 'centre']) assert.equal(d.show[k], true, k);
  // 10 cm below rest and held still: the acceleration is k × 0.1 ÷ m, up
  await button(g, 'Pause');
  await button(g, 'Rest it');
  await button(g, 'Pull down 10 cm');
  d = await g.inst();
  near(d.springs[0].a, -5 * 0.1 / 0.1, 1e-6, 'a = (mg − ky)/m');
  await button(g, 'Describe it now');
  assert.match((await g.inst()).desc, /Spring 1: 100 g, stretched 29\.6 cm, moving not at all at 0\.00 m\/s, speeding up at 5\.00 m\/s²\. Weight 0\.98 N down; the spring pulls 1\.48 N up; total 0\.50 N up\./);
  assert.match((await g.inst()).desc, /Spring 2: 250 g/);
  // the second spring off again: it goes back on the shelf
  await check(g, 'Second spring, to compare', false);
  assert.equal((await g.inst()).count, 1);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Energy: a mass slider and zoom; Lab: mystery crates whose size misleads, two springs and their periods, energy bars, arrows', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'energy' } });
  await slide(g, 'Mass', 200);
  assert.equal((await g.inst()).springs[0].m, 0.2);
  await button(g, 'Zoom in');
  near((await g.inst()).eZoom, 1.5, 1e-9, 'zoomed');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();

  const h = await open(SLUG, { params: { chapter: 'lab' } });
  let d = await h.inst();
  const by = id => d.crates.find(q => q.id === id);
  assert.ok(by('gold').kg > by('pink').kg && by('gold').size < by('pink').size, 'the small crate is the heavy one');
  await choose(h, 'Gold');
  d = await h.inst();
  assert.equal(d.springs[0].id, 'gold');
  near(d.springs[0].m, by('gold').kg, 1e-12, 'its mass');
  assert.match(await h.frame.innerText('.side'), /the gold crate: stretched .* at rest \?/);
  assert.equal(await h.frame.evaluate(() => [...document.querySelectorAll('.side .slider')].find(x => x.textContent.includes('Mass')).querySelector('input').disabled), true, 'the slider is not its mass');
  // a crate can be on one spring at a time
  await check(h, 'Second spring, to compare', true);
  await choose(h, 'Gold', 1);
  assert.equal((await h.inst()).springs[1].id, 'any');
  await choose(h, 'Pink', 1);
  assert.equal((await h.inst()).springs[1].id, 'pink');
  // two periods, both measured; energy bars and arrows
  await slide(h, 'Friction', 0);
  for (const c of ['Energy bars (spring 1)', 'Velocity and acceleration arrows', 'Centre line of the bounce']) await check(h, c, true);
  await button(h, 'Pull down 10 cm');
  await h.frame.evaluate(() => [...document.querySelectorAll('.side button')].filter(b => b.textContent === 'Pull down 10 cm')[1].click());
  await h.until(() => window.__brbTest.labInst().debug().springs.every(s => s.period != null), null, 20_000);
  d = await h.inst();
  d.springs.forEach((s, i) => near(s.period, 2 * Math.PI * Math.sqrt(s.m / s.k), 0.03, `spring ${i + 1}'s period`));
  assert.ok(d.energy && d.energy.total > 0, 'energy bars');
  assert.ok(d.springs[1].trace > 20, 'a second trace');
  assert.deepEqual(h.errors, []);
  await h.ctx.close();
});

test("Stretch: Hooke's law by the hand's force or the stretch, keys and drag, squashing, keep the force, the graphs", { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'stretch' } });
  await slide(g, 'Hand’s force', 6);
  let d = await g.inst();
  near(d.x, 0.15, 1e-9, '6 N on 40 N/m'); near(d.energy, 0.45, 1e-9, '½kx²');
  assert.match(d.text, /Stretched 15\.0 cm: the hand pulls 6\.0 N and the spring pulls back 6\.0 N\. Energy stored: 0\.450 J\./);
  // keep the force: a stiffer spring stretches less; keep the stretch: the force grows
  await slide(g, 'Stiffness', 80);
  near((await g.inst()).x, 0.075, 1e-9, 'twice as stiff, half the stretch');
  await choose(g, 'Stretch', 0);
  await slide(g, 'Stiffness', 40);
  near((await g.inst()).F, 3, 1e-9, 'same stretch, half the force');
  // squash by the slider; keys move the hand a centimetre; Home lets go
  await slide(g, 'Stretch', -10);
  d = await g.inst();
  near(d.F, -4, 1e-9, 'squashed 10 cm: a 4 N push');
  assert.match(d.text, /Squashed 10\.0 cm: the hand pushes 4\.0 N/);
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight');
  near((await g.inst()).x, -0.09, 1e-9, 'a key: 1 cm');
  await g.p.keyboard.press('Home');
  assert.equal((await g.inst()).x, 0);
  // drag the hand out 20 cm
  d = await g.inst();
  await g.drag(d.geo.end + 14, d.geo.sy, d.geo.end + 14 + 0.2 * d.geo.ppm, d.geo.sy);
  near((await g.inst()).x, 0.2, 0.006, 'dragged');
  // too far: it stops at 40 cm and says so
  await slide(g, 'Stiffness', 10);
  await choose(g, 'Force', 0);
  await slide(g, 'Hand’s force', 10);
  d = await g.inst();
  near(d.x, 0.4, 1e-9, 'as far as it goes'); assert.match(d.note, /as far as it goes/);
  await button(g, 'Zoom in');
  assert.equal((await g.inst()).zoom, 2);
  for (const c of ['Force–stretch graph', 'Energy–stretch graph', 'The hand’s force arrow']) await check(g, c, false);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Teams: in a row the team is softer and each spring feels the whole force; side by side the stiffnesses add', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'teams' } });
  await slideN(g, 'Stiffness', 0, 20);
  await slideN(g, 'Stiffness', 1, 30);
  await slide(g, 'Hand’s force', 3);
  let d = await g.inst();
  near(d.kt, 12, 1e-9, 'in a row'); near(d.x, 0.25, 1e-9, 'total stretch');
  for (const p of d.parts) near(p.F, 3, 1e-9, 'each the whole force');
  assert.match(d.text, /The team’s stiffness: 12\.0 N\/m\./);
  await choose(g, 'Side by side');
  d = await g.inst();
  near(d.kt, 50, 1e-9, 'side by side'); near(d.F, 3, 1e-9, 'the force kept'); near(d.parts[0].F + d.parts[1].F, 3, 1e-9, 'shared');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the new challenges
test('challenges 2, 9, 10: the red crate, Planet X and the gold crate (typed answers count once entered)', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 2 } });
  await set(g, { red: 0.2 });
  await answerBox(g, 150);
  assert.match(await checkNow(g), /Too small/);
  await answerBox(g, 200);
  await passes(g, 'mystery', 2);
  await g.ctx.close();

  const x = await open(SLUG, { params: { chapter: 'challenge', level: 9 } });
  assert.equal((await x.inst()).gname, 'planetX');
  await set(x, { gx: 12 });
  // half typed: not an answer until it is entered
  await x.frame.focus('.side input[type=number]');
  await x.p.keyboard.type('1');
  assert.ok(Number.isNaN(await x.frame.evaluate(() => window.__brbTest.labInst().answer())), 'not entered yet');
  await x.p.keyboard.press('Enter');
  assert.equal(await x.frame.evaluate(() => window.__brbTest.labInst().answer()), 1);
  assert.match(await checkNow(x), /Too small/);
  await button(x, 'Rest it');
  const s = (await x.inst()).springs[0];
  await answerBox(x, (s.k * s.y / s.m).toFixed(1));
  await passes(x, 'planetX', 2);
  await x.ctx.close();

  const c = await open(SLUG, { params: { chapter: 'challenge', level: 10 } });
  await set(c, { crates: { gold: 0.25 } });
  await choose(c, 'Gold');
  await answerBox(c, 100);
  assert.match(await checkNow(c), /Too small/);
  await answerBox(c, 248);
  await passes(c, 'crate', 2);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();
});

/** Steps 0.01 s at a time until fn(spring) is true (at most n steps). */
const stepUntil = (g, fn, n = 400) => g.frame.evaluate(([src, n]) => {
  const f = new Function('s', 'return ' + src), b = [...document.querySelectorAll('.side button')].find(x => x.textContent === 'Step');
  for (let i = 0; i < n; i++) { const s = window.__brbTest.labInst().springs()[0]; if (f(s)) return true; b.click(); }
  return false;
}, [fn, n]);
const share = 's => { const mo = 0.5 * s.m * s.v * s.v, o = mo + 0.5 * s.k * (s.y - s.rest) * (s.y - s.rest); return mo / o; }';

test('challenges 11, 12, 13: caught at the top, the fastest point, energy at the bottom', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 11 } });
  assert.match(await checkNow(g), /velocity and acceleration arrows/);
  for (const c of ['Velocity arrow', 'Acceleration arrow']) await check(g, c, true);
  await slide(g, 'Friction', 0);
  await button(g, 'Rest it');
  await button(g, 'Pull down 10 cm');
  assert.match(await checkNow(g), /Pause it/);
  await button(g, 'Pause');
  assert.match(await checkNow(g), /Not the top/, 'paused at the bottom');
  assert.ok(await stepUntil(g, `(${share})(s) < 0.1 && s.y < s.rest`), 'reached the top');
  await passes(g, 'top', 1);
  await g.ctx.close();

  const f = await open(SLUG, { params: { chapter: 'challenge', level: 12 } });
  await slide(f, 'Friction', 0);
  await button(f, 'Rest it');
  await button(f, 'Pull down 10 cm');
  await button(f, 'Pause');
  assert.match(await checkNow(f), /Not the fastest/);
  assert.ok(await stepUntil(f, `(${share})(s) > 0.92`), 'reached the middle');
  await passes(f, 'fastest', 2);
  await f.ctx.close();

  const b = await open(SLUG, { params: { chapter: 'challenge', level: 13 } });
  assert.match(await checkNow(b), /Pick an answer/);
  await choose(b, 'Motion');
  assert.match(await checkNow(b), /is the mass moving there/);
  await choose(b, 'Spring');
  await passes(b, 'bottom', 2);
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

test('challenges 14, 15: heavier but quicker, a fair test', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 14 } });
  assert.equal((await g.inst()).count, 2);
  assert.match(await checkNow(g), /heavier/);
  await slideN(g, 'Mass', 0, 250);
  await slideN(g, 'Mass', 1, 100);
  assert.match(await checkNow(g), /must be quicker/);
  await slideN(g, 'Stiffness', 0, 40);
  await passes(g, 'heavier', 2);
  await g.ctx.close();

  const f = await open(SLUG, { params: { chapter: 'challenge', level: 15 } });
  await choose(f, 'Longer');
  assert.match(await checkNow(f), /compare the period/);
  await choose(f, 'The same');
  await passes(f, 'fair', 2);
  assert.deepEqual(f.errors, []);
  await f.ctx.close();
});

test('challenges 16-20: pull just right, squash it, double the stiffness, softer and stronger together', { skip, timeout: 180_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 16 } });
  await slide(g, 'Hand’s force', 6);
  assert.match(await checkNow(g), /stretches 30\.0 cm/);
  await slide(g, 'Stiffness', 40);
  await passes(g, 'hooke', 2);
  await g.ctx.close();

  const q = await open(SLUG, { params: { chapter: 'challenge', level: 17 } });
  assert.ok([20, 30, 40, 50, 60].includes((await q.inst()).k[0]), 'a new stiffness each time');
  await set(q, { k: [30] });
  await answerBox(q, 2);
  assert.match(await checkNow(q), /Too small/);
  await answerBox(q, 3);
  await passes(q, 'squash', 2);
  await q.ctx.close();

  const d = await open(SLUG, { params: { chapter: 'challenge', level: 18 } });
  await choose(d, 'Twice');
  assert.match(await checkNow(d), /Compare the stretch/);
  await choose(d, 'Half');
  await passes(d, 'double', 2);
  await d.ctx.close();

  const s = await open(SLUG, { params: { chapter: 'challenge', level: 19 } });
  assert.match(await checkNow(s), /in a row first/);
  await choose(s, 'In a row');
  assert.match(await checkNow(s), /The team is 20\.0 N\/m/);
  await slideN(s, 'Stiffness', 0, 20);
  await slideN(s, 'Stiffness', 1, 30);
  await passes(s, 'series', 2);
  await s.ctx.close();

  const p = await open(SLUG, { params: { chapter: 'challenge', level: 20 } });
  assert.match(await checkNow(p), /side by side first/);
  await choose(p, 'Side by side');
  await slideN(p, 'Stiffness', 1, 50);
  assert.match(await checkNow(p), /You need 10 cm/);
  await slide(p, 'Stretch', 10);
  await passes(p, 'parallel', 2);
  assert.deepEqual(p.errors, []);
  await p.ctx.close();
});

test('Guided: a challenge passes by itself once the goal is met, never on the way there', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 16, mode: 'guided' } });
  await slide(g, 'Hand’s force', 6);
  await g.p.waitForTimeout(1200);
  assert.equal(await g.frame.evaluate(() => !!document.querySelector('.done')), false, '6 N at 20 N/m is not it');
  await slide(g, 'Stiffness', 40);
  await g.until(() => !!document.querySelector('.done'), null, 5000);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('a stopwatch on every street screen: shown by its box, started and stopped by a tap, the panel and the W key, dragged anywhere', { skip, timeout: 150_000 }, async () => {
  for (const sc of ['intro', 'forces', 'energy']) {
    const g = await open(SLUG, { params: { chapter: sc } });
    let d = await g.inst();
    assert.equal(d.show.watch, false, `${sc}: hidden at the start`);
    await check(g, 'Stopwatch', true);
    // the side panel's Start, then Stop
    await g.frame.click('.side [data-k="watchGo"]');
    await g.frame.waitForTimeout(300);
    await g.frame.click('.side [data-k="watchGo"]');
    d = await g.inst();
    assert.equal(d.watch.on, false); assert.ok(d.watch.t > 0.1, `${sc}: it ran ${d.watch.t}`);
    assert.match(await g.frame.innerText('.side'), /Stopwatch: \d+\.\d\d s/);
    await g.frame.click('.side [data-k="watchReset"]');
    assert.equal((await g.inst()).watch.t, 0);
    // a tap on it starts it; a drag moves it without starting or stopping
    const r = d.geo.watch;
    await g.click(r.x + r.w / 2, r.y + r.h / 2);
    assert.equal((await g.inst()).watch.on, true);
    await g.drag(r.x + r.w / 2, r.y + r.h / 2, r.x + r.w / 2 + 120, r.y + r.h / 2 + 80);
    d = await g.inst();
    assert.equal(d.watch.on, true, 'a drag does not stop it');
    near(d.geo.watch.x, r.x + 120, 2, 'moved');
    // the W key on the street
    await g.frame.focus('.stage canvas');
    await g.p.keyboard.press('w');
    assert.equal((await g.inst()).watch.on, false);
    assert.match(await g.frame.innerText('.live'), /Stopwatch stopped/);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
});

test('Intro: when a length changes, keep the wire (softer) or keep the stiffness (thicker wire)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'intro' } });
  assert.equal((await g.inst()).lenKeep, 'wire');
  // the words sit over their choice
  assert.equal(await g.frame.evaluate(() => { const b = [...document.querySelectorAll('.side .seg button')].find(x => x.textContent === 'Wire'); const p = b.closest('.seg').previousElementSibling; return p && p.textContent; }), 'When a spring’s length changes, keep the same:');
  await slideN(g, 'Natural length', 0, 40);
  near((await g.inst()).springs[0].k, 3.5, 0.51, 'same wire, longer: softer');
  await choose(g, 'Stiffness');
  await slideN(g, 'Natural length', 0, 30);
  await slideN(g, 'Stiffness', 0, 10);
  await slideN(g, 'Natural length', 0, 20);
  let d = await g.inst();
  assert.equal(d.lenKeep, 'k');
  assert.equal(d.springs[0].k, 10, 'kept'); near(d.springs[0].L, 0.2, 1e-9, 'shorter');
  assert.match(await g.frame.innerText('.live'), /still 10\.0 N\/m/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Stretch: one or two systems, each its own spring and hand; the bar graph of the forces and the energy', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'stretch' } });
  // the keep choice's words sit over it
  assert.equal(await g.frame.evaluate(() => { const b = [...document.querySelectorAll('.side .seg button')].find(x => x.textContent === 'Force'); const p = b.closest('.seg').previousElementSibling; return p && p.textContent; }), 'When the stiffness changes, keep the same:');
  await choose(g, 'Two systems');
  let d = await g.inst();
  assert.equal(d.two, true);
  assert.equal(d.sys2.k, 60);
  // each hand by its own slider
  await slideN(g, 'Hand’s force', 0, 4); await slideN(g, 'Hand’s force', 1, 6);
  d = await g.inst();
  near(d.x, 0.1, 1e-9, 'system 1: 4 N on 40 N/m'); near(d.sys2.x, 0.1, 1e-9, 'system 2: 6 N on 60 N/m');
  assert.match(d.sys2.text, /Stretched 10\.0 cm: the hand pulls 6\.0 N/);
  // system 2's stiffness, keep the force
  await slideN(g, 'Stiffness', 1, 30);
  near((await g.inst()).sys2.x, 0.2, 1e-9, 'softer: twice the stretch');
  // drag system 2's hand; keys 2 then the arrow move it
  d = await g.inst();
  await g.drag(d.sys2.end + 14, d.sys2.sy, d.sys2.end + 14 - 0.1 * d.geo.ppm, d.sys2.sy);
  near((await g.inst()).sys2.x, 0.1, 0.006, 'dragged back 10 cm');
  near((await g.inst()).x, 0.1, 1e-9, 'system 1 did not move');
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('2'); await g.p.keyboard.press('ArrowRight');
  assert.equal((await g.inst()).pick, 1);
  // the bar graph
  await check(g, 'Bar graph', true);
  assert.equal((await g.inst()).show.bars, true);
  await choose(g, 'One system');
  assert.equal((await g.inst()).two, false);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});
