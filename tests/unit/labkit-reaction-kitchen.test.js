// Reaction Kitchen (labkit/activities/reaction-kitchen; docs/plans/lab-parity/reaction-kitchen.md) in real Chromium inside
// the production game frame: the home and About, the four screens and every item in their depth.json (the dials, the
// trays, hiding the molecules, the balances, bars and atom ledger, balanced and simplest, weigh it, the subscript trap,
// the coach, your own equation, Watch it's steps and counter and signs, Picture it both ways), the keys, every challenge
// passed and failed, Guided never passing a half-typed answer, honest progress, a locked lesson, and a phone and a
// Chromebook with nothing cut off.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'reaction-kitchen';
const side = g => g.frame.innerText('.side');
const press = (g, k) => g.frame.click(`[data-k="${k}"]`);
const setCoeffs = (g, list) => g.frame.evaluate(list => list.forEach((v, i) => {
  const x = document.querySelector(`[data-k="coef-${i}"]`); x.value = String(v); x.dispatchEvent(new Event('change'));
}), list);
const segPick = (g, panelText, text) => g.frame.evaluate(([p, t]) => {
  const panel = [...document.querySelectorAll('.side .panel')].find(x => x.querySelector('h3') && x.querySelector('h3').textContent === p);
  [...panel.querySelectorAll('.seg button')].find(b => b.textContent === t).click();
}, [panelText, text]);
const tick = (g, text, on) => g.frame.evaluate(([text, on]) => {
  const l = [...document.querySelectorAll('.side label.row')].find(x => x.textContent.trim().startsWith(text));
  const i = l.querySelector('input'); if (i.checked !== on) i.click();
}, [text, on]);
const answer = (g, key, value) => g.frame.evaluate(([k, v]) => {
  const i = document.querySelector(`input[data-ask="${k}"]`); i.value = v; i.dispatchEvent(new Event('change'));
}, [key, value]);
const choose = (g, key, n) => g.frame.evaluate(([k, n]) => document.querySelectorAll(`[data-ask="${k}"] button`)[n].click(), [key, n]);
const selectOpt = (g, k, value) => g.frame.evaluate(([k, v]) => { const s = document.querySelector(`[data-k="${k}"]`); s.value = v; s.dispatchEvent(new Event('change')); }, [k, value]);
const checkNow = async g => { await g.frame.click('.side .btn-go'); return g.frame.evaluate(() => { const f = document.querySelector('.feedback'); return { cls: f.className, text: f.textContent }; }); };

test('home: four screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['First dishes', 'Recipe book', 'Watch it', 'Picture it', 'Challenges', 'Topics', 'Sample learning goals', 'Coefficients and subscripts', 'Grades 7-10']) assert.ok(text.includes(s), s);
  assert.doesNotMatch(text, /\bgame\b/i);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('First dishes: recipes, dials 0-4, start at 0 or 1, trays, helpers, balanced, the arrow, weigh it, the trap, the coach, start again', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'first-dishes' } });
  let d = await g.inst();
  // three starter recipes; ammonia first
  assert.deepEqual(d.eq, { reactants: ['N2', 'H2'], products: ['NH3'] });
  assert.equal(await g.frame.$$eval('.side .panel:first-child .seg button', b => b.length), 3);
  await segPick(g, 'Recipe', 'Split water');
  assert.deepEqual((await g.inst()).eq, { reactants: ['H2O'], products: ['H2', 'O2'] });
  await segPick(g, 'Recipe', 'Burn methane');
  await g.p.waitForTimeout(120);
  d = await g.inst();
  assert.deepEqual(d.eq.products, ['CO2', 'H2O']);
  // the trays: a group per substance, molecules on both sides
  assert.deepEqual(d.geo.groups.map(x => x.f), ['CH4', 'O2', 'CO2', 'H2O']);
  assert.ok(d.geo.left.x < d.geo.right.x && d.geo.s > 4, 'two trays, molecules big enough to see');
  // a dial: 0 to 4, its + and − buttons
  for (let k = 0; k < 3; k++) await press(g, 'plus-1');
  d = await g.inst();
  assert.equal(d.coeffs[1], 4, 'stops at 4');
  assert.equal(await g.frame.$eval('[data-k="plus-1"]', b => b.disabled), true);
  // start every number at 0, then at 1
  await segPick(g, 'The numbers', '0');
  assert.deepEqual((await g.inst()).coeffs, [0, 0, 0, 0]);
  assert.match(await side(g), /every substance needs a number of at least 1/);
  await segPick(g, 'The numbers', '1');
  assert.deepEqual((await g.inst()).coeffs, [1, 1, 1, 1]);
  assert.match(await side(g), /Not balanced yet\. Atoms on each side: hydrogen 4 and 2, oxygen 2 and 3/);
  // weigh it: the mass of each side; the coach names the next element
  assert.match(await side(g), /starting side has 48\.04 u, the made side 62\.02 u/);
  await press(g, 'coach');
  assert.match(await g.frame.innerText('[data-k="coach-out"]'), /Work on hydrogen next/);
  // the helpers: balances, bars, the ledger (copied, read aloud)
  for (const [label, id] of [['Scales', 'scales'], ['Bars', 'bars'], ['Ledger', 'ledger'], ['None', 'none'], ['Ledger', 'ledger']]) {
    await segPick(g, 'Helper', label);
    await g.p.waitForTimeout(120);
    d = await g.inst();
    assert.equal(d.helper, id);
    assert.equal(!!d.geo.help, id !== 'none', `${id}: its room on the stage`);
  }
  assert.equal(await g.frame.$eval('[data-k="copy-ledger"]', b => b.offsetParent !== null), true);
  assert.match(d.ledger, /^Element\tStart with\tMade\tDifference\nC\t1\t1\t0\nH\t4\t2\t-2\nO\t2\t3\t1$/);
  await press(g, 'read-ledger');
  assert.match(await side(g), /hydrogen: 4 to start, 2 made, 2 apart/);
  // balance it: CH4 + 2 O2 -> CO2 + 2 H2O; balanced in words, with a sound, the arrow lit, the masses equal
  await g.frame.evaluate(() => { window.__sfx = []; BRB.sfx.play = n => window.__sfx.push(n); });
  await setCoeffs(g, [1, 2, 1, 2]);
  assert.ok((await g.frame.evaluate(() => window.__sfx)).includes('win'), 'a sound when it balances');
  d = await g.inst();
  assert.equal(d.balanced, true);
  assert.match(await g.frame.innerText('[data-k="status"]'), /^Balanced!/);
  assert.equal(await g.frame.$eval('.rk-arrow', a => a.classList.contains('on')), true);
  assert.ok(Math.abs(d.massL - d.massR) < 1e-9);
  assert.match(await side(g), /starting side has 80\.04 u, the made side 80\.04 u/);
  // hide the molecules, keep the symbols
  await tick(g, 'Hide the molecules', true);
  assert.equal((await g.inst()).hideMol, true);
  // the subscript trap: water to hydrogen peroxide, named
  await selectOpt(g, 'trap-pick', '3');
  await press(g, 'trap');
  d = await g.inst();
  assert.deepEqual([d.trap.from, d.trap.to, d.trap.real], ['H2O', 'H2O2', true]);
  assert.match(await g.frame.innerText('[data-k="trap-out"]'), /a different substance: hydrogen peroxide, not water/);
  // described in words, the colors named
  await press(g, 'describe');
  const text = await side(g);
  assert.match(text, /Starting side: 1 molecule of methane, 2 molecules of oxygen; atoms: 1 carbon, 4 hydrogen, 4 oxygen/);
  assert.match(text, /Colors: C carbon \(black\), H hydrogen \(white\), O oxygen \(red\)/);
  // start again: the shell's Reset mounts it afresh
  await g.frame.click('.lab-top [data-k="reset"]');
  d = await g.inst();
  assert.deepEqual([d.eq.reactants, d.coeffs, d.helper, d.hideMol], [['N2', 'H2'], [1, 1, 1], 'none', false]);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the keys on the trays: pick a substance, change its number, type it, change the helper, hide the molecules', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'recipe-book' } });
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight');
  assert.equal((await g.inst()).sel, 1);
  await g.p.keyboard.press('ArrowUp');
  assert.deepEqual((await g.inst()).coeffs, [1, 2, 1]);
  await g.p.keyboard.press('ArrowDown');
  await g.p.keyboard.press('ArrowRight');
  await g.p.keyboard.press('1'); await g.p.keyboard.press('2');
  assert.deepEqual((await g.inst()).coeffs, [1, 1, 12], 'two digits type 12');
  await g.p.keyboard.press('h');
  assert.equal((await g.inst()).helper, 'scales');
  await g.p.keyboard.press('m');
  assert.equal((await g.inst()).hideMol, true);
  // the number box: Up and Down, and a typed number counts on Enter
  await g.frame.focus('[data-k="coef-0"]');
  await g.p.keyboard.press('ArrowUp');
  assert.equal((await g.inst()).coeffs[0], 2);
  await g.frame.fill('[data-k="coef-0"]', '7');
  assert.equal((await g.inst()).coeffs[0], 2, 'not while typing');
  await g.p.keyboard.press('Enter');
  assert.equal((await g.inst()).coeffs[0], 7);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Recipe book: kinds and lists, dials to 12, simplest told apart and made, states, every helper, your own equation', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'recipe-book' } });
  // the kinds, more than ten recipes in each of the three, and the everyday ones
  const kinds = await g.frame.$$eval('[data-k="kind"] option', o => o.map(x => [x.value, x.textContent]));
  assert.deepEqual(kinds.map(k => k[0]), ['combine', 'split', 'burn', 'everyday']);
  for (const k of ['combine', 'split', 'burn']) {
    await selectOpt(g, 'kind', k);
    assert.ok(await g.frame.$$eval('[data-k="recipe"] option', o => o.length) > 11, k);
  }
  await selectOpt(g, 'kind', 'everyday');
  const every = await g.frame.$$eval('[data-k="recipe"] option', o => o.map(x => x.textContent).join(' | '));
  for (const s of ['Baking soda and vinegar', 'Rusting iron', 'Photosynthesis', 'Breathing', 'gas grill']) assert.ok(every.includes(s), s);
  await selectOpt(g, 'recipe', 'bubbles');
  assert.deepEqual((await g.inst()).eq.products, ['NaCH3COO', 'H2O', 'CO2']);
  // a dial to 12
  await selectOpt(g, 'kind', 'combine');
  await selectOpt(g, 'recipe', 'water');
  await setCoeffs(g, [13, 1, 1]);
  assert.equal((await g.inst()).coeffs[0], 12);
  // balanced but not simplest, then Make it simplest
  await setCoeffs(g, [4, 2, 4]);
  let d = await g.inst();
  assert.deepEqual([d.balanced, d.simplest], [true, false]);
  assert.match(await g.frame.innerText('[data-k="status"]'), /Balanced, but not in its simplest numbers: they can all be divided by 2/);
  await press(g, 'simplify');
  d = await g.inst();
  assert.deepEqual(d.coeffs, [2, 1, 2]);
  assert.match(await g.frame.innerText('[data-k="status"]'), /And in its simplest numbers/);
  // states: (g) and (l)
  await tick(g, 'Show states', true);
  assert.deepEqual(await g.frame.$$eval('.rk-state', s => s.map(x => x.textContent)), ['(g)', '(g)', '(l)']);
  // every helper, and hiding the molecules, here too
  for (const h of ['Scales', 'Bars', 'Ledger']) { await segPick(g, 'Helper', h); await g.p.waitForTimeout(120); assert.ok((await g.inst()).geo.help); }
  await tick(g, 'Hide the molecules', true);
  await tick(g, 'Weigh it', false);
  d = await g.inst();
  assert.deepEqual([d.hideMol, d.showMass], [true, false]);
  // your own equation: a bad formula, then one that balances, and Balance it for me
  await selectOpt(g, 'recipe', '__own');
  await g.frame.fill('[data-k="own"]', 'C3H8 + o2 -> CO2 + H2O');
  await press(g, 'own-use');
  assert.match(await g.frame.innerText('[data-k="own-msg"]'), /“o2” is not a formula/);
  await g.frame.fill('[data-k="own"]', 'C3H8 + O2 -> CO2 + H2O');
  await press(g, 'own-use');
  d = await g.inst();
  assert.equal(d.own, true);
  assert.deepEqual(d.eq, { reactants: ['C3H8', 'O2'], products: ['CO2', 'H2O'] });
  await press(g, 'solve');
  d = await g.inst();
  assert.deepEqual([d.coeffs, d.balanced], [[1, 5, 3, 4], true]);
  await g.frame.fill('[data-k="own"]', 'H2 + O2 -> H2O + H2O2');
  await press(g, 'own-use');
  assert.match(await g.frame.innerText('[data-k="own-msg"]'), /No single set of whole numbers/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Watch it: step and play, an atom counter that never changes, the mass the same, the signs', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'watch-it' } });
  await selectOpt(g, 'recipe', 'methane');
  let d = await g.inst();
  assert.deepEqual([d.recipeId, d.done, d.steps], ['methane', 0, 6]);
  const total = x => x.counts.map(c => [c.el, c.start + c.loose + c.made]);
  const before = total(d);
  assert.deepEqual(before, [['C', 1], ['H', 4], ['O', 4]]);
  assert.match(await side(g), /Mass before: 80\.04 u\. Mass after: 80\.04 u\. The same/);
  // one molecule at a time: the atoms move from starting molecules to loose, then into new ones; the totals stay
  await press(g, 'step');
  d = await g.inst();
  assert.equal(d.done, 1);
  assert.deepEqual(d.counts.find(c => c.el === 'H'), { el: 'H', start: 0, loose: 4, made: 0 });
  assert.deepEqual(total(d), before);
  assert.match(await g.frame.innerText('[data-k="signs"]'), /a gas/);
  assert.equal(await g.frame.$$eval('.rk-sign.on', s => s.length), 0, 'no signs before it reacts');
  // the keys: Right steps, Space plays
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight');
  assert.equal((await g.inst()).done, 2);
  await g.p.keyboard.press(' ');
  await g.until(() => window.__brbTest.labInst().debug().finished, null, 15_000);
  d = await g.inst();
  assert.deepEqual(total(d), before);
  assert.deepEqual(d.counts.map(c => c.made), [1, 4, 4]);
  // the signs of burning: warmth and light
  assert.deepEqual(await g.frame.$$eval('.rk-sign.on', s => s.map(x => x.dataset.sign)), ['temp', 'light']);
  await press(g, 'describe');
  assert.match(await side(g), /carbon: 0 in starting molecules, 0 loose, 1 in new ones, 1 in all/);
  // back to the start
  await press(g, 'rewind');
  assert.equal((await g.inst()).done, 0);
  // baking soda: a gas, and it gets cold
  await selectOpt(g, 'recipe', 'bubbles');
  for (let k = 0; k < 5; k++) await press(g, 'step');
  assert.deepEqual(await g.frame.$$eval('.rk-sign.on', s => s.map(x => x.textContent.trim())), ['🫧 a gas', '🌡️ it gets cold']);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Picture it: fill the trays from the shelf (buttons, a drag, keys), count by coefficient and subscript, and write what the trays show', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'picture-it' } });
  let d = await g.inst();
  assert.equal(d.recipe, 'water');
  assert.deepEqual(d.shelf, ['H2', 'O2', 'H2O', 'O3', 'H2O2'], 'the recipe and two look-alikes');
  assert.equal(d.match.ok, false);
  // a drag from the shelf's H2 card into the starting tray
  const card = d.geo.cards[0], L = d.geo.left;
  await g.drag(card.x + card.w / 2, card.y + card.h / 2, L.x + L.w / 2, L.y + L.h / 2);
  assert.deepEqual((await g.inst()).trays.left, { H2: 1 });
  // the side panel's buttons
  await press(g, 'add-left-H2'); await press(g, 'add-left-O2');
  await press(g, 'add-right-H2O2');
  d = await g.inst();
  assert.match(d.match.text, /H₂O₂ is not in this recipe/);
  await press(g, 'take-right-H2O2');
  // keys: pick H2O on the shelf and put two in the made tray
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('ArrowRight'); await g.p.keyboard.press('ArrowRight');
  await g.p.keyboard.press('m'); await g.p.keyboard.press('m');
  d = await g.inst();
  assert.deepEqual(d.trays, { left: { H2: 2, O2: 1 }, right: { H2O: 2, H2O2: 0 } });
  assert.equal(d.match.ok, true);
  // count by coefficient and by subscript, side by side
  assert.deepEqual(d.count.right, ['2 × H₂O: H 2 × 2 = 4, O 2 × 1 = 2']);
  assert.equal(d.count.lt, 'H 4, O 2');
  await press(g, 'match');
  assert.match(await g.frame.innerText('[data-k="match-out"]'), /They match/);
  // a drag out of a tray takes one away
  const m = (await g.inst()).geo.mols.find(x => x.side === 'right');
  await g.drag(m.x, m.y, m.x, 5);
  assert.equal((await g.inst()).trays.right.H2O, 1);
  // pictures to symbols: the trays are filled, write the equation
  await g.frame.evaluate(() => [...document.querySelectorAll('.side .seg button')].find(b => b.textContent === 'Pictures to symbols').click());
  d = await g.inst();
  assert.deepEqual([d.mode, d.trays], ['symbols', { left: { H2: 2, O2: 1 }, right: { H2O: 2 } }]);
  assert.doesNotMatch(d.described, /H2O|water|2 molecules/, 'the words name atoms, not the answer');
  await g.frame.fill('[data-k="typed"]', 'H2 + O2 -> H2O');
  await g.p.keyboard.press('Enter');
  assert.match((await g.inst()).match.text, /Count the H₂ molecules again/);
  await g.frame.fill('[data-k="typed"]', '2 H2 + O2 -> 2 H2O');
  await g.p.keyboard.press('Enter');
  assert.equal((await g.inst()).match.ok, true);
  await press(g, 'next');
  assert.equal((await g.inst()).recipe, 'ammonia');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the challenges
// Each: a wrong state fails on Check, the right one passes with stars.
const CHALLENGES = [
  [1, 'firstBalance', async g => setCoeffs(g, [4, 4, 2]), async g => setCoeffs(g, [2, 2, 1])],
  [2, 'noHelpers', async g => setCoeffs(g, [1, 3, 1]), async g => setCoeffs(g, [1, 3, 2])],
  [3, 'countAtoms', async g => { await answer(g, 'C', '3'); await answer(g, 'H', '4'); await answer(g, 'O', '10'); }, async g => answer(g, 'H', '8')],
  [4, 'subOrCoef', async g => { for (const k of ['sc1', 'sc2', 'sc3', 'sc4']) await choose(g, k, 1); }, async g => { for (const k of ['sc1', 'sc2', 'sc3', 'sc4']) await choose(g, k, k === 'sc2' ? 1 : 0); }],
  [5, 'threeTerms', async g => setCoeffs(g, [0, 1, 1]), async g => { const d = await g.inst(); const R = await import('../../labkit/models/reactions.js'); await setCoeffs(g, R.solve(d.eq)); }],
  [6, 'fourTerms', async g => setCoeffs(g, [1, 0, 1, 1]), async g => { const d = await g.inst(); const R = await import('../../labkit/models/reactions.js'); await setCoeffs(g, R.solve(d.eq)); }],
  [7, 'simplest', async () => {}, async g => setCoeffs(g, [2, 1, 2])],
  [8, 'burnIt', async g => setCoeffs(g, [2, 6, 4, 6]), async g => setCoeffs(g, [1, 3, 2, 3])],
  [9, 'bubbles', async g => { await setCoeffs(g, [1, 1, 1, 1, 1]); await choose(g, 'gas', 1); }, async g => choose(g, 'gas', 0)],
  [10, 'whichKind', async g => { for (const k of [0, 1, 2]) await choose(g, 'kind' + k, 0); }, async g => {
    // each label is the equation: the model says its kind
    const R = await import('../../labkit/models/reactions.js');
    const labels = await g.frame.$$eval('[data-ask^="kind"] > span', s => s.map(x => x.textContent));
    for (const [k, label] of labels.entries()) await choose(g, 'kind' + k, ['combine', 'split', 'burn'].indexOf(R.classify(R.parseEquation(label))));
  }],
  [11, 'weighProof', async g => answer(g, 'mass', '62'), async g => { await answer(g, 'mass', '80.04'); await press(g, 'play'); await g.until(() => window.__brbTest.labInst().debug().finished, null, 15_000); }],
  [12, 'fillTrays', async g => { await press(g, 'add-left-C2H6'); await press(g, 'add-left-C2H6'); }, async g => {
    for (const [s, f, n] of [['left', 'O2', 7], ['right', 'CO2', 4], ['right', 'H2O', 6]]) for (let k = 0; k < n; k++) await press(g, `add-${s}-${f}`);
  }],
  [13, 'readTrays', async g => { await g.frame.fill('[data-k="typed"]', 'NO + O2 -> NO2'); await g.p.keyboard.press('Enter'); }, async g => { await g.frame.fill('[data-k="typed"]', '2NO + O2 -> 2NO2'); await g.p.keyboard.press('Enter'); }],
];

test('every challenge: a wrong answer fails on Check, the right one passes with stars', { skip, timeout: 120_000 }, async () => {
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

test('a challenge hides what it asks: the balanced status, the masses, the molecules; Guided never passes a half-typed answer', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 1, mode: 'guided' } });
  let d = await g.inst();
  assert.deepEqual([d.helper, d.lock.recipe, d.hide.status], ['scales', true, true]);
  await setCoeffs(g, [2, 2, 1]);
  assert.equal(await g.frame.$eval('.rk-arrow', a => a.classList.contains('on')), false, 'the arrow does not give it away');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.firstBalance, 2, 'Guided passes by itself, at most 2 stars');
  await g.ctx.close();
  // count the atoms, Guided: "1" on the way to "10" is never judged; the boxes count once finished
  const c = await open(SLUG, { params: { chapter: 'challenge', level: 3, mode: 'guided' } });
  d = await c.inst();
  assert.deepEqual([d.hideMol, d.lock.dials, d.showMass && !d.hide.mass], [true, true, false]);
  await answer(c, 'C', '3'); await answer(c, 'H', '8');
  await c.frame.fill('input[data-ask="O"]', '1');
  await c.p.waitForTimeout(1300);
  assert.equal(await c.frame.$('.done'), null, 'not while typing');
  await c.frame.fill('input[data-ask="O"]', '10');
  await c.p.waitForTimeout(1300);
  assert.equal(await c.frame.$('.done'), null, 'not before Enter');
  await c.frame.press('input[data-ask="O"]', 'Enter');
  await c.until(() => !!document.querySelector('.done'));
  assert.deepEqual(c.errors, []);
  await c.ctx.close();
  // weigh the proof: the mass after is hidden
  const w = await open(SLUG, { params: { chapter: 'challenge', level: 11 } });
  assert.match(await side(w), /Mass after: hidden in this challenge/);
  await w.ctx.close();
});

// The pilot's lessons (plan 5a): progress counts challenges passed, never stars; a step locked to one challenge is 1 of 1.
test('progress: one challenge is 1 of 13 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 60_000 }, async () => {
  const pass7 = async g => { await setCoeffs(g, [2, 1, 2]); await g.frame.click('.side .btn-go'); await g.until(() => !!document.querySelector('.done')); };
  const free = await open(SLUG, { params: { chapter: 'challenge', level: 7 } });
  await pass7(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 13, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  await free.ctx.close();
  const one = await open(SLUG, { params: { chapter: 'challenge', level: 7, lock: 1 } });
  await pass7(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.equal(await one.frame.$('.done .btn-go'), null, 'no next challenge in a locked step');
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});

// Nothing cut off: no page scroll either way, the stage's trays above the equation bar, the bar inside the stage.
const fits = async (g, what) => {
  assert.equal(await g.noSideScroll(), true, `${what}: no sideways scroll`);
  assert.equal(await g.frame.evaluate(() => document.scrollingElement.scrollHeight <= document.scrollingElement.clientHeight + 1), true, `${what}: no page scroll`);
  assert.equal(await g.frame.evaluate(() => { const t = document.querySelector('.lab-top'); return t.scrollWidth <= t.clientWidth + 1; }), true, `${what}: the top bar fits`);
  assert.equal(await g.frame.evaluate(() => [...document.querySelectorAll('.side .panel')].every(p => p.scrollWidth <= p.clientWidth + 1)), true, `${what}: the side panels fit`);
  const d = await g.inst();
  if (d && d.bar && d.geo) {
    assert.ok(d.bar.bottom <= d.bar.h + 1 && d.bar.left >= 0 && d.bar.right <= d.bar.w + 1, `${what}: the equation bar is on the stage`);
    assert.ok(d.geo.left.y + d.geo.left.h <= d.bar.top + 1 && d.geo.left.y >= 0, `${what}: the trays sit above the bar`);
    assert.equal(await g.frame.evaluate(() => { const b = document.querySelector('.rk-eq'); return b.scrollWidth <= b.clientWidth + 1; }), true, `${what}: the bar's numbers fit`);
  }
};
test('a Chromebook (1366 x 671) and a phone (390 x 844): every screen and every challenge fits, with no errors', { skip, timeout: 150_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    for (const chapter of ['first-dishes', 'recipe-book', 'watch-it', 'picture-it']) {
      const g = await open(SLUG, { width, height, params: { chapter } });
      if (chapter === 'recipe-book') { await selectOpt(g, 'kind', 'everyday'); await selectOpt(g, 'recipe', 'bubbles'); await setCoeffs(g, [12, 12, 12, 12, 12]); }
      await fits(g, `${chapter} at ${width}`);
      assert.deepEqual(g.errors, [], `${chapter} at ${width}`);
      await g.ctx.close();
    }
  }
  const lockedPhone = await open(SLUG, { width: 390, height: 844, params: { chapter: 'first-dishes', lock: 1 } });
  assert.equal(await lockedPhone.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true, 'a locked step has no tabs');
  await fits(lockedPhone, 'locked on a phone');
  await lockedPhone.ctx.close();
  for (let level = 1; level <= 13; level++) {
    const g = await open(SLUG, { width: 390, height: 844, params: { chapter: 'challenge', level } });
    assert.equal((await g.state()).view, 'level');
    await fits(g, `challenge ${level} on a phone`);
    assert.deepEqual(g.errors, [], `challenge ${level}`);
    await g.ctx.close();
  }
});
