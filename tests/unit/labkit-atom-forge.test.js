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
  for (const s of ['Atom', 'Symbol', 'Challenges', 'Topics', 'Sample learning goals', 'Protons, neutrons and electrons', 'Grades 6-10']) assert.ok(text.includes(s), s);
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
  // the counts it asks for are nowhere on screen or in the bench's words
  assert.deepEqual(await c.frame.$$eval('.af-pn', x => x.map(b => b.textContent)), ['?', '?', '?']);
  const label = await c.frame.getAttribute('.stage canvas', 'aria-label');
  assert.doesNotMatch(label, /\d+ protons|\d+ neutrons|\d+ electrons/);
  assert.match(label, /counts are hidden/);
  assert.equal(await c.frame.$eval('.af-outer', x => x.textContent), '');
  assert.doesNotMatch(await side(c), /Electron shells/);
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
test('progress: one challenge is 1 of 16 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 150_000 }, async () => {
  const pass1 = async g => { await press(g, 'plus-p'); await press(g, 'plus-e'); await g.frame.click('.side .btn-go'); await g.until(() => !!document.querySelector('.done')); };
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
  await pass1(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 16, 1]]);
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

// ------------------------------------------------------------------------------------------------ what a challenge hides
test('build challenges hide the element, net charge and mass number (the readouts, the card and the bench words)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 7 } });
  for (let i = 0; i < 12; i++) { await press(g, 'plus-p'); await press(g, 'plus-n'); }
  const text = await side(g);
  assert.match(text, /Element: \? \(\?\)/);
  assert.match(text, /Net charge: hidden in this challenge/);
  assert.match(text, /Mass number: hidden in this challenge/);
  assert.doesNotMatch(text, /positive ion|Magnesium-24/);
  const label = await g.frame.getAttribute('.stage canvas', 'aria-label');
  assert.doesNotMatch(label, /Magnesium|Mass number|Net charge/);
  assert.equal(await g.frame.$$eval('.af-cell.on', x => x.length), 0);
  const d = await g.inst();
  assert.deepEqual([d.hidden.element, d.hidden.charge, d.hidden.mass], [true, true, true]);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the question challenges
// Each draws its question when it opens; the instance's q is the question (its atom, what is blank or what changes). A
// wrong answer fails with a reason, the right one passes. (The same seed giving the same atom is the model's test.)
const field = (g, k) => g.frame.$(`.af-ans[data-ask="${k}"]`);
const choose = (g, group, text) => g.frame.evaluate(([group, text]) => {
  const grp = [...document.querySelectorAll('.side .af-field[role="group"]')][group];
  [...grp.querySelectorAll('button')].find(b => b.textContent.trim() === text).click();
}, [group, text]);
const checkNow = g => g.frame.click('.side .btn-go');
const fb = g => g.frame.innerText('.feedback');
const WAY = { 1: 'Up 1', 0: 'Same', '-1': 'Down 1' };
/** Answers the open question wrongly (expects a reason), then rightly (expects the done card). */
async function solve(g) {
  const d = await g.inst(), q = d.q, a = q.atom, A0 = a.p + a.n, Q0 = a.p - a.e;
  if (q.kind === 'element') {
    assert.match(await side(g), /Element: \? \(\?\)/);
    await (await field(g, 'element')).fill(a.e !== a.p ? String(a.e) : 'Xx');
    await checkNow(g); assert.match(await fb(g), /Not that one|protons/);
    await g.frame.click(`.af-cell[data-z="${a.p}"]`);
    assert.equal(await (await field(g, 'element')).inputValue(), d.d.sym, 'the table writes the symbol');
  } else if (q.kind === 'ion') {
    assert.match(await side(g), /Element: \? \(\?\)/);
    assert.match(await side(g), /Net charge: hidden/);
    const right = a.p > a.e ? 'Positive ion' : a.p < a.e ? 'Negative ion' : 'Neutral atom';
    await g.frame.click(`.af-cell[data-z="${a.p}"]`);
    await checkNow(g); assert.match(await fb(g), /Choose: neutral atom/, 'the element alone is half done');
    await choose(g, 0, right === 'Neutral atom' ? 'Positive ion' : 'Neutral atom');
    await checkNow(g); assert.match(await fb(g), /compare the electrons/);
    await choose(g, 0, right);
  } else if (q.kind === 'masscharge') {
    assert.match(await side(g), /Mass number: hidden/);
    await (await field(g, 'a')).fill(String(A0));
    await checkNow(g); assert.match(await fb(g), /Fill in every box/);
    await (await field(g, 'q')).fill(String(Q0 + 1));
    await checkNow(g); assert.match(await fb(g), /protons minus electrons/);
    await (await field(g, 'q')).fill(Q0 > 0 ? `${Q0}+` : Q0 < 0 ? `${-Q0}-` : '0');
  } else if (q.kind === 'fill') {
    const right = { a: String(A0), z: String(a.p), sym: d.d.sym, q: String(Q0) };
    for (const k of q.blanks) await (await field(g, k)).fill(k === 'sym' ? 'Xx' : String(+right[k] + 1));
    await checkNow(g); assert.match(await fb(g), /Not quite|Not that element/);
    for (const k of q.blanks) await (await field(g, k)).fill(right[k]);
  } else if (q.kind === 'build') {
    assert.deepEqual([d.p, d.n, d.e], [0, 0, 0]);
    for (let i = 0; i < a.p; i++) await press(g, 'plus-p');
    await checkNow(g); assert.match(await fb(g), /neutrons/);
    for (let i = 0; i < a.n; i++) await press(g, 'plus-n');
    for (let i = 0; i < a.e; i++) await press(g, 'plus-e');
  } else {
    const r = { p: 'changes', n: 'same', e: 'same' }[q.k];
    const dq = q.k === 'p' ? q.d : q.k === 'e' ? -q.d : 0, da = q.k === 'e' ? 0 : q.d;
    await choose(g, 0, r === 'same' ? 'Changes' : 'Stays the same');
    await choose(g, 1, WAY[dq]); await choose(g, 2, WAY[da]);
    await checkNow(g); assert.match(await fb(g), /only a change in the protons/);
    await choose(g, 0, r === 'same' ? 'Stays the same' : 'Changes');
  }
  await checkNow(g);
  await g.until(() => !!document.querySelector('.done'));
}

for (const [level, kind] of [[9, 'element'], [10, 'ion'], [11, 'masscharge'], [12, 'predict'], [13, 'fill'], [14, 'fill'], [15, 'build']]) {
  test(`challenge ${level} (${kind}): a new question, wrong then right`, { skip, timeout: 120_000 }, async () => {
    const g = await open(SLUG, { params: { chapter: 'challenge', level } });
    const q = (await g.inst()).q;
    assert.equal(q.kind, kind);
    if (level === 14) assert.deepEqual(q.blanks, ['a', 'z', 'sym', 'q'], 'write: every part');
    if (level === 13) assert.ok(q.blanks.length >= 1 && q.blanks.length <= 2, 'fill: one or two parts');
    await solve(g);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });
}

test('mixed review: it draws different kinds of question, each passable', { skip, timeout: 240_000 }, async () => {
  const kinds = new Set();
  for (let i = 0; i < 12 && kinds.size < 3; i++) {
    const g = await open(SLUG, { params: { chapter: 'challenge', level: 16 } });
    const k = (await g.inst()).q.kind;
    if (!kinds.has(k)) { kinds.add(k); await solve(g); }
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
  assert.ok(kinds.size >= 3, `several kinds: ${[...kinds]}`);
});

test('a question challenge draws a new atom each time it opens', { skip, timeout: 120_000 }, async () => {
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    const g = await open(SLUG, { params: { chapter: 'challenge', level: 11 } });
    seen.add(JSON.stringify((await g.inst()).q.atom));
    await g.ctx.close();
  }
  assert.ok(seen.size >= 2, 'new atoms');
});

// ------------------------------------------------------------------------------------------------ the new readouts
test('the outer shell, show the math, the isotopes, describe the atom, the words, and charges written 2+ or +2', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'symbol' } });
  for (let i = 0; i < 8; i++) { await press(g, 'plus-p'); await press(g, 'plus-n'); }
  for (let i = 0; i < 10; i++) await press(g, 'plus-e');
  let text = await side(g);
  assert.match(text, /Outer shell: 8 electrons/);
  assert.match(text, /Oxygen-16/, 'the isotopes found in nature');
  assert.equal(await g.frame.$eval('.af-chip.on', x => x.textContent), 'Oxygen-16');
  await check(g, 'Show the math', true);
  text = await side(g);
  assert.match(text, /8 protons \+ 8 neutrons = 16/);
  assert.match(text, /8 protons − 10 electrons = −2/);
  assert.match(text, /about 16 u/);
  // the charge written sign last, then sign first (kept for the player)
  assert.equal((await g.inst()).style, 'last');
  await g.frame.click('.side .seg button:text("+2")');
  assert.equal((await g.inst()).style, 'first');
  // describe the atom: everything in words
  await press(g, 'describe');
  const said = await g.frame.innerText('.af-said');
  assert.match(said, /This is Oxygen/); assert.match(said, /8 protons, 8 neutrons, 10 electrons/); assert.match(said, /stable/); assert.match(said, /negative ion/);
  assert.match(await g.frame.getAttribute('.stage canvas', 'aria-label'), /Outer shell: 8 electrons/);
  // a word to know
  await g.frame.click('.af-word[data-word="isotope"]');
  assert.match(await g.frame.innerText('.live'), /Isotope: atoms of the same element/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
  // the choice is kept: a fluoride challenge writes its symbol sign first
  const f = await open(SLUG, { params: { chapter: 'challenge', level: 6 }, save: { 'af.charge': 'first' } });
  assert.match(await f.frame.innerText('.goal'), /¹⁹₉F⁻/);
  const m = await open(SLUG, { params: { chapter: 'challenge', level: 7 }, save: { 'af.charge': 'first' } });
  assert.match(await m.frame.innerText('.goal'), /²⁴₁₂Mg⁺²/);
  await f.ctx.close(); await m.ctx.close();
});

test('every challenge opens without errors on a phone and a Chromebook, nothing scrolling sideways', { skip, timeout: 240_000 }, async () => {
  for (const [width, height] of [[390, 844], [1366, 671]]) {
    for (let level = 1; level <= 16; level++) {
      const g = await open(SLUG, { width, height, params: { chapter: 'challenge', level } });
      assert.equal((await g.state()).view, 'level');
      assert.equal(await g.noSideScroll(), true, `challenge ${level} at ${width}`);
      assert.deepEqual(g.errors, [], `challenge ${level} at ${width}`);
      await g.ctx.close();
    }
  }
});

test('counts as dots, neutral atom or ion at the atom, the mass number on a balance, and the keyboard shortcuts', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'atom' } });
  for (let i = 0; i < 3; i++) { await press(g, 'plus-p'); await press(g, 'plus-n'); }
  await press(g, 'plus-n'); await press(g, 'plus-e'); await press(g, 'plus-e');
  // the dots: one a particle
  assert.deepEqual(await g.frame.$$eval('.af-pdots', l => l.map(x => x.hidden ? -1 : x.children.length)), [3, 4, 2]);
  await check(g, 'Counts as dots', false);
  assert.deepEqual(await g.frame.$$eval('.af-pdots', l => l.map(x => x.hidden)), [true, true, true]);
  // the balance: the nucleus against 7 mass units, said in words
  assert.match(await g.frame.getAttribute('[data-k="scale"]', 'aria-label'), /3 protons and 4 neutrons.*7 mass units/);
  assert.equal(await g.frame.$eval('[data-k="scale"] text', x => x.textContent), '7');
  assert.equal(await g.frame.$$eval('[data-k="scale"] circle[r]', l => l.length), 1 + 7, 'the pivot and seven nucleons');
  await check(g, 'Mass number', false);
  assert.equal(await g.frame.$eval('[data-k="scale"]', x => x.hidden), true);
  // the shortcuts list
  const keys = await g.frame.innerText('.af-keys');
  assert.match(keys, /Shift/); assert.match(keys, /empty the atom/);
  assert.ok(await g.frame.$$eval('.af-keys kbd', l => l.length) >= 6);
  // Neutral atom or ion is a toggle (the words drawn at the atom; the side panel says it too)
  assert.equal((await g.inst()).show.kind, true);
  assert.match(await side(g), /A positive ion/);
  await check(g, 'Neutral atom or ion', false);
  assert.equal((await g.inst()).show.kind, false);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});
