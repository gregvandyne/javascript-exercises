// Leftover Lab (labkit/activities/leftover-lab; docs/plans/lab-parity/leftover-lab.md) in real Chromium inside the
// production game frame: the home and About, the five screens and every item in their depth.json (ready and own builds,
// the starting steppers and their limits, the Before and After boxes, what ran out first, the have and need bars, guess
// first, hiding, the atoms before and after, Watch it's steps, counter and leftovers, the run-out graph and table, moles
// and grams, molar mass cards and percent yield), the keys, every challenge failed then passed, Guided never passing a
// half-typed answer, honest progress, a locked lesson, and a phone and a Chromebook with nothing cut off.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'leftover-lab';
const side = g => g.frame.innerText('.side');
const press = (g, k) => g.frame.click(`[data-k="${k}"]`);
const setNum = (g, k, v) => g.frame.evaluate(([k, v]) => { const x = document.querySelector(`[data-k="${k}"]`); x.value = String(v); x.dispatchEvent(new Event('change')); }, [k, v]);
const segPick = (g, panelText, text) => g.frame.evaluate(([p, t]) => {
  const panel = [...document.querySelectorAll('.side .panel')].find(x => x.querySelector('h3') && x.querySelector('h3').textContent === p);
  [...panel.querySelectorAll('.seg button')].find(b => b.textContent.trim() === t).click();
}, [panelText, text]);
const tick = (g, text, on) => g.frame.evaluate(([text, on]) => {
  const l = [...document.querySelectorAll('.side label.row')].find(x => x.textContent.trim().startsWith(text));
  const i = l.querySelector('input'); if (i.checked !== on) i.click();
}, [text, on]);
const answer = (g, key, value) => g.frame.evaluate(([k, v]) => {
  const i = document.querySelector(`input[data-ask="${k}"]`); i.value = String(v); i.dispatchEvent(new Event('change'));
}, [key, value]);
const choose = (g, key, n) => g.frame.evaluate(([k, n]) => document.querySelectorAll(`[data-ask="${k}"] button`)[n].click(), [key, n]);
const selectOpt = (g, k, value) => g.frame.evaluate(([k, v]) => { const s = document.querySelector(`[data-k="${k}"]`); s.value = v; s.dispatchEvent(new Event('change')); }, [k, value]);
const checkNow = async g => { await g.frame.click('.side .btn-go'); return g.frame.evaluate(() => { const f = document.querySelector('.feedback'); return { cls: f.className, text: f.textContent }; }); };
/** Answers a products-and-leftovers question with the bench's own numbers (or wrong ones). */
const answerAfter = async (g, wrong) => {
  const d = await g.inst();
  for (const [j, n] of d.products.entries()) await answer(g, 'p' + j, wrong && j === 0 ? n + 1 : n);
  for (const [k, n] of d.leftovers.entries()) await answer(g, 'l' + k, n);
};

test('home: five screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Bike shop', 'Reactions', 'Watch it', 'Run out', 'Scale up', 'Challenges', 'Topics', 'Sample learning goals', 'Limiting and excess reactants', 'Grades 8-12']) assert.ok(text.includes(s), s);
  assert.doesNotMatch(text, /\bgame\b|sandwich/i);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Bike shop: ready builds, your own build from zero, parts 0-10, boxes, counts, the recipe, what ran out, bars, guess, hiding, words, start again', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'bike-shop' } });
  let d = await g.inst();
  assert.equal(d.eq, '1 frame + 2 wheels + 1 seat + 1 handlebar → 1 bike', 'the recipe with an arrow');
  // ready builds: a bike, a trike, a wagon (no seat: its seats are not on the bench)
  await segPick(g, 'What to build', 'Trike');
  assert.equal((await g.inst()).eq, '1 frame + 3 wheels + 1 seat + 1 handlebar → 1 trike');
  await segPick(g, 'What to build', 'Wagon');
  d = await g.inst();
  assert.equal(d.eq, '1 frame + 4 wheels + 1 handlebar → 1 wagon');
  assert.equal(d.have.length, 3, 'frames, wheels and handlebars only');
  // your own build: all four parts, every one at 0, no build yet, then two kinds make one
  await segPick(g, 'What to build', 'Own');
  d = await g.inst();
  assert.deepEqual([d.own, d.valid, d.have.length], [[0, 0, 0, 0], false, 4]);
  assert.match(await g.frame.innerText('[data-k="result"]'), /No build yet/);
  for (let k = 0; k < 4; k++) await press(g, 'plus-own-1');
  assert.equal((await g.inst()).own[1], 4, 'up to 4 of a part');
  assert.equal(await g.frame.$eval('[data-k="plus-own-1"]', b => b.disabled), true);
  assert.equal((await g.inst()).valid, false, 'one kind is not a build');
  await press(g, 'plus-own-0');
  d = await g.inst();
  assert.equal(d.valid, true);
  assert.equal(d.eq, '1 frame + 4 wheels → 1 build');
  // the parts you start with: 0 to 10
  await segPick(g, 'What to build', 'Bike');
  await setNum(g, 'have-1', 99);
  assert.equal((await g.inst()).have[1], 10, 'at most 10');
  for (let k = 0; k < 10; k++) await press(g, 'minus-1');
  assert.equal((await g.inst()).have[1], 0);
  assert.equal(await g.frame.$eval('[data-k="minus-1"]', b => b.disabled), true);
  // 3 frames, 7 wheels, 4 seats, 3 handlebars: 3 bikes; a wheel and a seat left; frames and handlebars run out together
  for (const [k, v] of [[0, 3], [1, 7], [2, 4], [3, 3]]) await setNum(g, 'have-' + k, v);
  await g.p.waitForTimeout(150);
  d = await g.inst();
  assert.deepEqual([d.products, d.leftovers, d.limiting], [[3], [0, 1, 1, 0], [0, 3]]);
  assert.deepEqual(d.geo.groups.map(x => [x.name, x.n]), [['frames', 3], ['wheels', 7], ['seats', 4], ['handlebars', 3]], 'lined up by kind');
  assert.deepEqual(d.geo.afterGroups.map(x => [x.name, x.n]), [['bikes', 3], ['frames left', 0], ['wheel left', 1], ['seat left', 1], ['handlebars left', 0]]);
  assert.match(await g.frame.innerText('[data-k="result"]'), /Made: 3 bikes\. Left over: 1 wheel and 1 seat\./);
  assert.match(await g.frame.innerText('[data-k="first"]'), /Run out together: frames and handlebars/);
  // have and need: the shortest bars marked
  const bars = await g.frame.$$eval('[data-k="bars"] .ll-bar', b => b.map(x => [x.classList.contains('lim'), x.textContent]));
  assert.deepEqual(bars.map(b => b[0]), [true, false, false, true]);
  assert.match(bars[1][1], /7 ÷ 2 = 3\.5/);
  // a part that ran out first can still have one left: 3 wheels for a bike
  await setNum(g, 'have-1', 3);
  assert.match(await g.frame.innerText('[data-k="first"]'), /Runs out first: wheels\. Even so, 1 of the wheels is left/);
  // guess first, then build
  await tick(g, 'Guess first', true);
  d = await g.inst();
  assert.deepEqual([d.guessOn, d.revealed], [true, false]);
  assert.match(await g.frame.innerText('[data-k="result"]'), /Hidden/);
  await setNum(g, 'guess-p0', 1); for (const k of [0, 1, 2, 3]) await setNum(g, 'guess-l' + k, [2, 0, 3, 2][k]);
  await press(g, 'reveal');
  assert.equal((await g.inst()).revealed, true);
  assert.match(await g.frame.innerText('[data-k="guess-out"]'), /Not quite\. wheels left: you said 0, it is 1\./);
  await setNum(g, 'guess-l1', 1);
  await press(g, 'reveal');
  assert.match(await g.frame.innerText('[data-k="guess-out"]'), /right on every count/);
  await tick(g, 'Guess first', false);
  // hide the parts, the numbers, the recipe
  await tick(g, 'Hide the parts', true); await tick(g, 'Hide the numbers', true); await tick(g, 'Hide the recipe', true);
  await g.p.waitForTimeout(150);
  d = await g.inst();
  assert.deepEqual([d.hideMol, d.hideNum, d.hideEq, d.geo.eq, d.geo.groups.every(x => x.n === 0)], [true, true, true, undefined, true]);
  // in words
  await press(g, 'describe');
  assert.match(await g.frame.innerText('[data-k="said"]'), /Recipe: 1 frame \+ 2 wheels \+ 1 seat \+ 1 handlebar → 1 bike\. Before: 3 frames, 3 wheels, 4 seats, 3 handlebars\. Made: 1 bike/);
  // start again
  await g.frame.click('.lab-top [data-k="reset"]');
  d = await g.inst();
  assert.deepEqual([d.buildId, d.have, d.hideMol, d.guessOn], ['bike', [3, 5, 3, 3], false, false]);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Reactions: three to start, thirty more, 0-8 molecules, products and leftovers, the leftover limiting one, the atoms, hiding, guess, colors', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'reactions' } });
  let d = await g.inst();
  assert.equal(d.eq, '2 H₂ + O₂ → 2 H₂O', 'the balanced equation above');
  // 5 H2 + 3 O2: 4 H2O, 1 H2 and 1 O2 left; H2 ran out first yet one is left (molecules come whole)
  assert.deepEqual([d.products, d.leftovers, d.limiting], [[4], [1, 1], [0]]);
  assert.match(await g.frame.innerText('[data-k="first"]'), /Runs out first: H₂\. Even so, 1 H₂ is left: one reaction needs 2 at a time/);
  // the atoms before and after: equal
  assert.deepEqual(d.audit, [{ el: 'H', before: 10, after: 10 }, { el: 'O', before: 6, after: 6 }]);
  assert.match(await g.frame.innerText('[data-k="audit"]'), /hydrogen \(H\)\s+10\s+10/);
  // making ammonia, burning methane
  await segPick(g, 'Reaction', 'Ammonia');
  assert.equal((await g.inst()).eq, 'N₂ + 3 H₂ → 2 NH₃');
  await segPick(g, 'Reaction', 'Methane');
  await setNum(g, 'have-0', 2); await setNum(g, 'have-1', 3);
  d = await g.inst();
  assert.deepEqual([d.products, d.leftovers, d.limiting], [[1, 2], [1, 1], [1]], '2 CH4 + 3 O2');
  // more reactions: the groups, three reactants and everyday ones
  const groups = await g.frame.$$eval('[data-k="recipe"] optgroup', o => o.map(x => [x.label, x.children.length]));
  assert.deepEqual(groups.map(x => x[0]), ['One product', 'Two products', 'Three reactants', 'Everyday reactions']);
  assert.ok(groups.reduce((a, x) => a + x[1], 0) >= 33, 'thirty more and the three');
  await selectOpt(g, 'recipe', 'acidrain');
  d = await g.inst();
  assert.equal(d.have.length, 3);
  assert.equal(d.eq, '2 SO₂ + O₂ + 2 H₂O → 2 H₂SO₄');
  await selectOpt(g, 'recipe', 'bubbles');
  assert.match(await side(g), /Baking soda and vinegar/);
  await selectOpt(g, 'recipe', 'water');
  // 0 to 8 molecules
  await setNum(g, 'have-0', 20);
  assert.equal((await g.inst()).have[0], 8);
  // hide the molecules, the numbers, the equation
  await tick(g, 'Hide the molecules', true);
  await tick(g, 'Hide the numbers', true);
  await tick(g, 'Hide the equation', true);
  await g.p.waitForTimeout(150);
  d = await g.inst();
  assert.deepEqual([d.hideMol, d.hideNum, d.hideEq], [true, true, true]);
  // guess first, then react
  await tick(g, 'Guess first', true);
  assert.match(await g.frame.innerText('[data-k="audit"]'), /\?/, 'the atoms after wait for the guess');
  await press(g, 'reveal');
  assert.equal((await g.inst()).revealed, true);
  // described, colors named in words
  await press(g, 'describe');
  assert.match(await g.frame.innerText('[data-k="said"]'), /Colors: H hydrogen \(white\), O oxygen \(red\)/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the keys on the bench: pick, change, type, hide, describe', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'reactions' } });
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight');
  assert.equal((await g.inst()).sel, 1);
  await g.p.keyboard.press('ArrowUp');
  assert.deepEqual((await g.inst()).have, [5, 4]);
  await g.p.keyboard.press('ArrowLeft');
  await g.p.keyboard.press('7');
  assert.deepEqual((await g.inst()).have, [7, 4]);
  for (const k of ['m', 'n', 'e']) await g.p.keyboard.press(k);
  const d = await g.inst();
  assert.deepEqual([d.hideMol, d.hideNum, d.hideEq], [true, true, true]);
  await g.p.keyboard.press('d');
  assert.match(await g.frame.innerText('[data-k="said"]'), /Before: 7 hydrogen, 4 oxygen/);
  await g.ctx.close();
  const b = await open(SLUG, { params: { chapter: 'bike-shop' } });
  await b.frame.focus('.stage canvas');
  await b.p.keyboard.press('ArrowRight'); await b.p.keyboard.press('1'); await b.p.keyboard.press('0');
  assert.deepEqual((await b.inst()).have, [3, 10, 3, 3], 'two digits type 10');
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

test('Watch it: one at a time, all at once, break and join, leftovers slide aside, the atom counter never changes, pause', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'watch-it' } });
  const total = d => d.counter.map(x => x.el + x.n).join(' ');
  let d = await g.inst();
  assert.equal(total(d), 'H10 O6');
  await press(g, 'step');
  await g.until(() => window.__brbTest.labInst().debug().phase > 0.5);
  d = await g.inst();
  assert.equal(total(d), 'H10 O6', 'mid-reaction: the same atoms');
  await g.until(() => window.__brbTest.labInst().debug().k === 1 && window.__brbTest.labInst().debug().phase < 0);
  assert.match(await g.frame.innerText('[data-k="status"]'), /1 of 2 reactions/);
  // all at once, a pause on the way
  await press(g, 'play');
  assert.equal((await g.inst()).playing, true);
  await press(g, 'play');
  assert.equal((await g.inst()).playing, false, 'paused');
  await press(g, 'play');
  await g.until(() => { const x = window.__brbTest.labInst().debug(); return x.k === 2 && x.slide >= 1; }, null, 15_000);
  d = await g.inst();
  assert.equal(total(d), 'H10 O6');
  assert.match(await g.frame.innerText('[data-k="status"]'), /Done: the reaction ran 2 times\. Left over: 1 H₂, 1 O₂/);
  // back to the start; a reaction that makes nothing
  await press(g, 'rewind');
  assert.equal((await g.inst()).k, 0);
  await setNum(g, 'have-0', 1);
  assert.match(await g.frame.innerText('[data-k="status"]'), /nothing is made/);
  // keys: S steps, R goes back
  await setNum(g, 'have-0', 4);
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('s');
  assert.ok((await g.inst()).phase >= 0);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
  // reduced motion: no tweening, the changes still shown
  const r = await open(SLUG, { reduce: true, params: { chapter: 'watch-it' } });
  await press(r, 'step');
  assert.equal((await r.inst()).k, 1);
  await press(r, 'play');
  d = await r.inst();
  assert.deepEqual([d.k, d.slide], [2, 1]);
  assert.deepEqual(r.errors, []);
  await r.ctx.close();
});

test('Run out: hold one, change the other, the turn marked, leftovers graphed, a table to copy, keys', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'run-out' } });
  let d = await g.inst();
  assert.deepEqual([d.hold, d.holdN, d.turn], [1, 5, 10], 'hold 5 O2: 10 H2 uses it up');
  assert.match(await g.frame.innerText('[data-k="point"]'), /With 6 H₂: made 6 H₂O; left 0 H₂, 2 O₂/);
  await g.frame.evaluate(() => { const s = document.querySelector('[data-k="vary"]'); s.value = '13'; s.dispatchEvent(new Event('input')); });
  assert.deepEqual((await g.inst()).point, { n: 13, extent: 5, products: [10], leftovers: [3, 0] }, 'flat after the turn');
  // the table: every point, copyable
  d = await g.inst();
  assert.match(d.table, /^H₂\tH₂O made\tH₂ left\tO₂ left\n0\t0\t0\t5\n/);
  assert.equal(await g.frame.$$eval('[data-k="table"] tr', r => r.length), 18);
  await press(g, 'copy');
  // hold the other one, change its amount
  await segPick(g, 'Hold one, change the other', 'Hold H₂');
  await setNum(g, 'have-holdn', 4);
  d = await g.inst();
  assert.deepEqual([d.hold, d.holdN, d.turn], [0, 4, 2]);
  await segPick(g, 'Reaction', 'Ammonia');
  assert.equal((await g.inst()).turn, 12, '4 N2 needs 12 H2');
  await segPick(g, 'Hold one, change the other', 'Hold H₂');
  assert.equal((await g.inst()).turn, 4 / 3, 'not a whole number: never used up exactly');
  await tick(g, 'Show the leftovers', false);
  assert.equal((await g.inst()).showLeft, false);
  await tick(g, 'Mark where it turns', false);
  assert.equal((await g.inst()).showTurn, false);
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight');
  assert.equal((await g.inst()).vary, 14);
  await g.p.keyboard.press('l');
  assert.equal((await g.inst()).showLeft, true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Scale up: molecules, moles or grams, molar mass cards, the limiting reactant, grams made, excess, mass kept, percent yield', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'scale-up' } });
  let d = await g.inst();
  // 10.0 g H2 + 64.0 g O2: O2 limiting, about 72.1 g water, about 1.94 g H2 left
  assert.deepEqual([d.unit, d.limiting], ['grams', [1]]);
  assert.ok(Math.abs(d.pmass[0] - 72.06) < 0.05 && Math.abs(d.lmass[0] - 1.94) < 0.05);
  const res = await g.frame.innerText('[data-k="scale-result"]');
  assert.match(res, /Limiting reactant: O₂\./);
  assert.match(res, /H₂O made: 4 mol \(72\.06 g\)/);
  assert.match(res, /Mass before: 74 g\. Mass after: 74 g/);
  assert.match(await g.frame.innerText('[data-k="cards"]'), /H₂O · water\s*2 × 1\.008 \+ 15\.999 = 18\.015 g\/mol/);
  // percent yield
  await setNum(g, 'actual', 54.05);
  assert.match(await g.frame.innerText('[data-k="yield"]'), /theoretical yield\): 72\.06 g\. You weighed 54\.05 g: a percent yield of 75%/);
  // moles: the same numbers react a real number of times; molecules: whole times
  await segPick(g, 'Count in', 'Moles');
  await setNum(g, 'amt-0', 5); await setNum(g, 'amt-1', 3);
  d = await g.inst();
  assert.deepEqual([d.leftovers[0], d.leftovers[1]], [0, 0.5]);
  await segPick(g, 'Count in', 'Molecules');
  d = await g.inst();
  assert.deepEqual([d.leftovers, d.products], [[1, 1], [4]]);
  await segPick(g, 'Reaction', 'Methane');
  await segPick(g, 'Count in', 'Grams');
  await setNum(g, 'amt-0', 16); await setNum(g, 'amt-1', 48);
  d = await g.inst();
  assert.deepEqual(d.limiting, [1]);
  assert.ok(Math.abs(d.pmass[1] - 27.02) < 0.05);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// [level, id, wrong(g), right(g)]
const CHALLENGES = [
  [1, 'bikeCount', g => answerAfter(g, true), g => answerAfter(g)],
  [2, 'seatsFirst', async () => {}, async g => { for (let k = 0; k < 4; k++) await press(g, 'minus-2'); }],
  [3, 'design', async g => { await press(g, 'plus-own-0'); await press(g, 'plus-own-1'); }, g => press(g, 'plus-own-1')],
  [4, 'waterCount', g => answerAfter(g, true), g => answerAfter(g)],
  [5, 'notSmallest', async () => {}, async g => { await setNum(g, 'have-0', 3); await setNum(g, 'have-1', 6); }],
  [6, 'nothing', async () => {}, async g => { const n = (await g.inst()).have.length; for (let k = 0; k < n; k++) await setNum(g, 'have-' + k, 1); }],
  [7, 'backward', async g => setNum(g, 'have-0', 8), async g => { const q = (await g.inst()).q; for (const [k, v] of q.have.entries()) await setNum(g, 'have-' + k, v); }],
  [8, 'twoProducts', g => answerAfter(g, true), g => answerAfter(g)],
  [9, 'countPictures', g => answerAfter(g, true), g => answerAfter(g)],
  [10, 'numbersOnly', g => answerAfter(g, true), g => answerAfter(g)],
  [11, 'threeReactants', g => answerAfter(g, true), g => answerAfter(g)],
  [12, 'countAtoms', async g => answer(g, 'atoms', (await g.inst()).q.n + 1), async g => answer(g, 'atoms', (await g.inst()).q.n)],
  [13, 'turn', async () => {}, async g => { const n = (await g.inst()).q.n; await g.frame.evaluate(v => { const s = document.querySelector('[data-k="vary"]'); s.value = String(v); s.dispatchEvent(new Event('input')); }, 2 * n); }],
  [14, 'grams', async g => { await choose(g, 'lim', 0); await answer(g, 'g', '27'); }, async g => { await choose(g, 'lim', 1); await answer(g, 'g', '27.02'); }],
  [15, 'yield', async g => answer(g, 'pct', '100'), async g => { const q = (await g.inst()).q; await answer(g, 'pct', (q.actual / q.theo * 100).toFixed(1)); }],
  [16, 'excess', async g => answer(g, 'x', '0'), async g => answer(g, 'x', '1.94')],
  [17, 'molesOrMolecules', async g => { await answer(g, 'a', '0'); await answer(g, 'b', '0'); }, async g => { await answer(g, 'a', '1'); await answer(g, 'b', '0'); }],
];

test('every challenge: a wrong state fails on Check, the right one passes with stars', { skip, timeout: 150_000 }, async () => {
  for (const [level, id, wrong, right] of CHALLENGES) {
    const g = await open(SLUG, { width: 1366, height: 671, params: { chapter: 'challenge', level } });
    assert.equal((await g.state()).title, `Challenge ${level} · ` + (await g.frame.evaluate(id => I18N.en['level.' + id], id)));
    await wrong(g);
    const no = await checkNow(g);
    assert.match(no.cls, /no/, `${id}: wrong fails (${no.text})`);
    await right(g);
    const yes = await checkNow(g);
    assert.match(yes.cls, /ok/, `${id}: right passes (${yes.text})`);
    await g.until(() => !!document.querySelector('.done'));
    assert.ok((await g.state()).stars[id] >= 2, `${id}: stars`);
    assert.match(await g.frame.innerText('.done'), /Next challenge|All challenges/);
    assert.deepEqual(g.errors, [], id);
    await g.ctx.close();
  }
});

test('a challenge hides what it asks; Guided never passes a half-typed answer; drawn fresh each time', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 4, mode: 'guided' } });
  let d = await g.inst();
  assert.deepEqual([d.hide.after, d.hide.bars, d.lock.have, d.lock.recipe], [true, true, true, true]);
  assert.equal(d.geo.afterGroups.length, 0, 'the After box shows only a question mark');
  assert.equal(await g.frame.$eval('[data-k="result"]', e => e.offsetParent === null), true, 'what happened is hidden');
  assert.equal(await g.frame.$eval('[data-k="plus-0"]', b => b.disabled), true);
  // the answers count once finished
  for (const [j, n] of d.products.entries()) await answer(g, 'p' + j, n);
  await answer(g, 'l0', d.leftovers[0]);
  const last = d.leftovers[1];
  await g.frame.fill('input[data-ask="l1"]', String(last));
  await g.p.waitForTimeout(1300);
  assert.equal(await g.frame.$('.done'), null, 'not while typing');
  await g.frame.press('input[data-ask="l1"]', 'Enter');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.waterCount, 2, 'Guided: at most 2 stars');
  await g.ctx.close();
  // a new question each time it opens
  const seen = new Set();
  for (let k = 0; k < 4; k++) {
    const c = await open(SLUG, { params: { chapter: 'challenge', level: 1 } });
    seen.add(JSON.stringify((await c.inst()).parts));
    await c.ctx.close();
  }
  assert.ok(seen.size >= 2, 'bike counts drawn fresh');
});

test('progress: one challenge is 1 of 17 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 60_000 }, async () => {
  const pass17 = async g => { await answer(g, 'a', '1'); await answer(g, 'b', '0'); await g.frame.click('.side .btn-go'); await g.until(() => !!document.querySelector('.done')); };
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 17 } });
  await pass17(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 17, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  await free.ctx.close();
  const one = await open(SLUG, { params: { chapter: 'challenge', level: 17, lock: 1 } });
  await pass17(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.equal(await one.frame.$('.done .btn-go'), null, 'no next challenge in a locked step');
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});

const fits = async (g, what) => {
  assert.equal(await g.noSideScroll(), true, `${what}: no sideways scroll`);
  assert.equal(await g.frame.evaluate(() => document.scrollingElement.scrollHeight <= document.scrollingElement.clientHeight + 1), true, `${what}: no page scroll`);
  assert.equal(await g.frame.evaluate(() => { const t = document.querySelector('.lab-top'); return t.scrollWidth <= t.clientWidth + 1; }), true, `${what}: the top bar fits`);
  assert.equal(await g.frame.evaluate(() => [...document.querySelectorAll('.side .panel')].every(p => p.scrollWidth <= p.clientWidth + 1)), true, `${what}: the side panels fit`);
  const d = await g.inst();
  if (d && d.geo && d.geo.before) {
    const s = await g.stageAt();
    for (const b of [d.geo.before, d.geo.after]) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= s.w + 1 && b.y + b.h <= s.h + 1, `${what}: the boxes are on the stage`);
    assert.ok(d.geo.s > 3, `${what}: the items are big enough to see`);
  }
  if (d && d.geo && d.geo.A) { const s = await g.stageAt(); assert.ok(d.geo.A.x + d.geo.A.w <= s.w + 1 && d.geo.A.y + d.geo.A.h <= s.h + 1, `${what}: Watch it's zones fit`); }
  if (d && d.geo && d.geo.box) { const s = await g.stageAt(); assert.ok(d.geo.box.x + d.geo.box.w <= s.w + 1 && d.geo.box.y + d.geo.box.h + 34 <= s.h + 1, `${what}: the graph and its axis fit`); }
};
test('a Chromebook (1366 x 671) and a phone (390 x 844): every screen and every challenge fits, with no errors', { skip, timeout: 150_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (const chapter of ['bike-shop', 'reactions', 'watch-it', 'run-out', 'scale-up']) {
      const g = await open(SLUG, { width, height, params: { chapter } });
      g.stageAt = () => g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
      if (chapter === 'bike-shop') for (let k = 0; k < 4; k++) await setNum(g, 'have-' + k, 10);
      if (chapter === 'reactions') { await selectOpt(g, 'recipe', 'bubbles'); await setNum(g, 'have-0', 8); await setNum(g, 'have-1', 8); }
      await g.p.waitForTimeout(150);
      await fits(g, `${chapter} at ${width}`);
      assert.deepEqual(g.errors, [], `${chapter} at ${width}`);
      await g.ctx.close();
    }
  }
  for (let level = 1; level <= 17; level++) {
    const g = await open(SLUG, { width: 390, height: 844, params: { chapter: 'challenge', level } });
    g.stageAt = () => g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
    await g.p.waitForTimeout(150);
    assert.equal((await g.state()).view, 'level');
    await fits(g, `challenge ${level} on a phone`);
    assert.deepEqual(g.errors, [], `challenge ${level}`);
    await g.ctx.close();
  }
});
