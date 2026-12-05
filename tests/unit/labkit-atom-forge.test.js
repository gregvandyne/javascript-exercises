// Atom Forge (labkit/activities/atom-forge; docs/plans/science-and-math-lab.md, wave 2) in real Chromium inside the
// production game frame: the home and About, both screens and every item in its depth.json (the buckets, dragging in
// and out, shells and cloud, the element, the periodic table, net charge and its meter, mass number, stable or
// unstable, neutral atom or ion, the readout toggles, the symbol card), the keys, the challenges (Check, the answer
// boxes, stars), honest progress, a locked lesson and a Chromebook-sized desk (the pilot's lessons, plan 5a).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'atom-forge';
const side = g => g.frame.innerText('.side');
const press = (g, k) => g.frame.click(`.side [data-k="${k}"]`);
const bucket = (d, k) => d.geo.buckets.find(b => b.k === k);
const check = (g, text, on) => g.frame.evaluate(([text, on]) => {
  const l = [...document.querySelectorAll('.side label.row')].find(x => x.textContent.trim() === text);
  const i = l.querySelector('input'); if (i.checked !== on) i.click();
}, [text, on]);

test('home: two screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Atom', 'Symbol', 'Challenges', 'Topics', 'Sample learning goals', 'Protons, neutrons and electrons', 'Grades 6-8']) assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Atom: drag particles in and out; the protons name the element; charge, mass, stable, ion; the table lights up', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="atom"]');
  let d = await g.inst();
  assert.deepEqual([d.p, d.n, d.e], [0, 0, 0]);
  assert.match(await side(g), /Element: none yet/);
  // a proton from its bucket into the atom: hydrogen
  let b = bucket(d, 'p');
  await g.drag(b.x, b.y, d.geo.cx, d.geo.cy);
  d = await g.inst();
  assert.equal(d.p, 1);
  assert.match(await side(g), /Element: Hydrogen \(H\)/);
  assert.match(await side(g), /Net charge: \+1/);
  assert.match(await side(g), /A positive ion/);
  assert.equal(await g.frame.evaluate(() => document.querySelector('.af-cell.on').dataset.z), '1', 'the table lights hydrogen');
  // an electron: a neutral atom, one shell
  b = bucket(d, 'e');
  await g.drag(b.x, b.y, d.geo.cx + d.geo.R * 0.6, d.geo.cy);
  d = await g.inst();
  assert.equal(d.e, 1);
  assert.match(await side(g), /Net charge: 0/);
  assert.match(await side(g), /A neutral atom/);
  assert.equal(d.electrons.length, 1);
  // a neutron by the side panel: hydrogen-2, still hydrogen, mass 2, stable
  await press(g, 'plus-n');
  d = await g.inst();
  assert.deepEqual([d.d.sym, d.d.mass, d.d.stable], ['H', 2, true]);
  assert.match(await side(g), /Mass number: 2/);
  // two more neutrons: hydrogen-4 is unstable
  await press(g, 'plus-n'); await press(g, 'plus-n');
  assert.equal((await g.inst()).d.stable, false);
  // drag a neutron out of the nucleus: back in its bucket
  d = await g.inst();
  const nn = d.nucleons.find(x => x[0] === 'n');
  await g.drag(nn[1], nn[2], d.geo.cx, d.geo.buckets[1].y);
  assert.equal((await g.inst()).n, 2);
  // drag the electron out
  d = await g.inst();
  await g.drag(d.electrons[0][0], d.electrons[0][1], 10, 10);
  assert.equal((await g.inst()).e, 0);
  // the cloud: the electrons as a cloud, not on rings
  await g.frame.click('.side .seg button:text("Cloud")');
  assert.equal((await g.inst()).model, 'cloud');
  await g.frame.click('.side .seg button:text("Shells")');
  // readouts can be hidden
  await check(g, 'Mass number', false);
  assert.equal(await g.frame.evaluate(() => [...document.querySelectorAll('.af-out')].find(x => /Mass number/.test(x.textContent)).hidden), true);
  await check(g, 'Stable or unstable', false);
  assert.equal((await g.inst()).show.stable, false);
  // empty it
  await press(g, 'empty');
  d = await g.inst();
  assert.deepEqual([d.p, d.n, d.e], [0, 0, 0]);
  assert.deepEqual(g.errors, []);
  assert.equal(await g.noSideScroll(), true);
  await g.ctx.close();
});

test('the keyboard: P, N and E add one, Shift takes one away, 0 empties; the shells fill 2, 8, 1', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'atom' } });
  await g.frame.focus('.stage canvas');
  for (let i = 0; i < 11; i++) { await g.p.keyboard.press('p'); await g.p.keyboard.press('e'); }
  for (let i = 0; i < 12; i++) await g.p.keyboard.press('n');
  let d = await g.inst();
  assert.deepEqual([d.p, d.n, d.e, d.d.sym], [11, 12, 11, 'Na']);
  assert.deepEqual(d.d.shells, [2, 8, 1]);
  assert.match(await side(g), /Electron shells: 2, 8, 1/);
  await g.p.keyboard.press('Shift+E');
  d = await g.inst();
  assert.equal(d.d.charge, 1);
  await g.p.keyboard.press('0');
  assert.equal((await g.inst()).p, 0);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Symbol: the card shows the mass number, atomic number and charge of the atom you build', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'symbol' } });
  let d = await g.inst();
  assert.ok(d.geo.card, 'the symbol card');
  for (let i = 0; i < 12; i++) { await press(g, 'plus-p'); await press(g, 'plus-n'); }
  for (let i = 0; i < 10; i++) await press(g, 'plus-e');
  d = await g.inst();
  assert.deepEqual([d.d.sym, d.d.mass, d.d.z, d.d.chargeText], ['Mg', 24, 12, '2+']);
  assert.match(await side(g), /Element: Magnesium \(Mg\)/);
  assert.ok(d.geo.card.x > d.geo.cx + d.geo.R * 0.5, 'the card sits beside the atom');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges: Check says what is missing, then stars; the answer boxes; which element', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 2 } });
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.innerText('.feedback'), /needs 2 protons/);
  await press(g, 'plus-p'); await press(g, 'plus-p');
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.innerText('.feedback'), /needs 2 neutrons/);
  await press(g, 'plus-n'); await press(g, 'plus-n'); await press(g, 'plus-e'); await press(g, 'plus-e');
  await g.frame.click('.side .btn-go');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.helium, 2, 'two misses: two stars');
  await g.ctx.close();

  const c = await open(SLUG, { params: { chapter: 'challenge', level: 3 } });
  assert.equal((await c.inst()).locked, true, 'the atom is fixed');
  const boxes = await c.frame.$$('.af-ans');
  assert.equal(boxes.length, 3);
  await boxes[0].fill('3'); await boxes[1].fill('7'); await boxes[2].fill('3');
  await c.frame.click('.side .btn-go');
  assert.match(await c.frame.innerText('.feedback'), /mass number minus the protons/);
  await boxes[1].fill('4');
  await c.frame.click('.side .btn-go');
  await c.until(() => !!document.querySelector('.done'));
  await c.ctx.close();

  const w = await open(SLUG, { params: { chapter: 'challenge', level: 4 } });
  assert.match(await side(w), /Element: \? \(\?\)/, 'the name is hidden');
  assert.equal(await w.frame.$$eval('.af-cell.on', x => x.length), 0, 'and not lit on the table');
  await w.frame.fill('.af-ans', 'Mg');
  await w.frame.click('.side .btn-go');
  assert.match(await w.frame.innerText('.feedback'), /Count the protons again/);
  await w.frame.fill('.af-ans', 'na');
  await w.frame.click('.side .btn-go');
  await w.until(() => !!document.querySelector('.done'));
  assert.deepEqual(w.errors, []);
  await w.ctx.close();
});

test('challenges: ions and a stable boron', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 6 } });
  for (let i = 0; i < 9; i++) await press(g, 'plus-p');
  for (let i = 0; i < 10; i++) { await press(g, 'plus-n'); await press(g, 'plus-e'); }
  await g.frame.click('.side .btn-go');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.fluoride, 3);
  await g.ctx.close();
  const b = await open(SLUG, { params: { chapter: 'challenge', level: 8 } });
  for (let i = 0; i < 5; i++) { await press(b, 'plus-p'); await press(b, 'plus-e'); }
  for (let i = 0; i < 3; i++) await press(b, 'plus-n');
  await b.frame.click('.side .btn-go');
  assert.match(await b.frame.innerText('.feedback'), /unstable/);
  for (let i = 0; i < 3; i++) await press(b, 'plus-n');
  await b.frame.click('.side .btn-go');
  await b.until(() => !!document.querySelector('.done'));
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

// The pilot's lessons (plan 5a): progress counts challenges passed, never stars; a step locked to one challenge is 1 of
// 1 and ends there; a locked screen has no Home and no tabs; it fits a Chromebook in the desk player and a phone.
test('progress: one challenge is 1 of 8 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 150_000 }, async () => {
  const pass1 = async g => { await press(g, 'plus-p'); await press(g, 'plus-e'); await g.frame.click('.side .btn-go'); await g.until(() => !!document.querySelector('.done')); };
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  await pass1(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 8, 1]]);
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
  const g = await open(SLUG, { width: 1366, height: 671, params: { chapter: 'symbol' } });
  const d = await g.inst();
  const box = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  assert.ok(d.geo.R > 120, `the atom is big enough to drag into (${Math.round(d.geo.R)} px)`);
  for (const b of d.geo.buckets) assert.ok(b.y < box.h && b.x > 0 && b.x < box.w, `the ${b.k} bucket is on the stage`);
  assert.equal(await g.noSideScroll(), true);
  await g.ctx.close();
  const ph = await open(SLUG, { width: 390, height: 844, params: { chapter: 'atom', lock: 1 } });
  assert.equal(await ph.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true);
  assert.equal(await ph.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true);
  assert.equal(await ph.noSideScroll(), true);
  const pd = await ph.inst();
  assert.ok(pd.geo.buckets.every(b => b.x > 0), 'the buckets fit a phone');
  assert.deepEqual(ph.errors, []);
  await ph.ctx.close();
});
