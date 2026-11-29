// Arithmetic Lab: wrong only on Check (docs/decisions.md "Arithmetic Lab: wrong only on Check (29 Nov)"), in the
// production frame (tests/unit/_box-frame.js), on a 390 phone, an iPhone 13 and a 1280 desktop. The owner: "A question
// should not be answered wrong until you select the check button." and "make both ways work" for a last column's 16.
//   - typing a wrong digit and putting it right before Check leaves Wrong at 0, shows no wrong mark and no "Not quite",
//     and the problem counts right (✓, the score, BRB.setProgress);
//   - a Check that finds something wrong counts the problem wrong once, and a second wrong Check adds no more;
//   - Enter is Check; Guided waits for Check (or Enter) on each step, right digit or wrong, then goes on;
//   - On my own, Count up and the ladder (Guided) too;
//   - a last column's 16 (980 + 631): 1 then 6 as written, or 6 and then 1 in the box on the left, with the keyboard
//     or the keypad (touch); a wrong two-digit sum counts once on Check; a last column of one digit goes on as before.
// Skipped with no Chromium.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openGame, closeBrowser, skip } from './_box-frame.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const L = await import(path.join(ROOT, 'tools/box-by-box/src/lib/logic.ts'));
const M = await import(path.join(ROOT, 'tools/box-by-box/src/lib/methods.ts'));
let devices = {}; try { ({ devices } = await import('playwright')); } catch { /* skip covers it */ }
test.after(closeBrowser);

const SIZES = [
  { name: 'phone 390', o: () => ({}) },
  { name: 'iPhone 13', o: () => ({ device: devices['iPhone 13'] }) },
  { name: 'desktop', o: () => ({ phone: false }) }
];
const start = (g) => g.frame.getByRole('button', { name: 'Start', exact: true }).click();
const box = (g, id) => g.frame.locator(`input[data-box="${id}"]`);
const at = (g) => g.frame.evaluate(() => document.activeElement?.dataset?.box || document.activeElement?.textContent?.trim() || '');
const chips = async (g) => ({ right: (await g.frame.locator('.chip.good').innerText()).trim(), wrong: (await g.frame.locator('.chip.bad').innerText()).trim() });
const marks = (g) => g.frame.locator('input.digit.wrong, .num.wrong').count();
const prompt = (g) => g.frame.locator('.prompt').innerText().catch(() => '');
const feedback = (g) => g.frame.locator('.feedback').innerText();
async function key(g, k) {
  await g.page.keyboard.press(k);
  await g.page.waitForTimeout(120);
}
async function type(g, s) {
  await g.page.keyboard.type(s, { delay: 40 });
  await g.page.waitForTimeout(120);
}
async function nothingWrongYet(g, what) {
  assert.equal(await marks(g), 0, `${what}: no wrong mark while typing`);
  assert.equal((await chips(g)).wrong, '0', `${what}: Wrong stays 0 while typing`);
  assert.doesNotMatch(await prompt(g), /Not quite/, `${what}: the live text says nothing wrong while typing`);
}
const progress = (g) => g.msgs('brb:progress').then((x) => x.map((m) => [m.done, m.total, m.score]));

// 980 + 631: a0 (0 + 1), a1 (8 + 3), the carry c2, a2 (9 + 6 + 1 = 16: its 6, and its 1 spills into a3), a3.
test('980 + 631 makes a last column that spills, 475 + 368 one that does not (the sheets)', () => {
  const s = L.sheetFor(L.parseItem({ k: 'add', p: [[980, 631]] }), [980, 631]);
  assert.deepEqual(s.steps.map((st) => st.boxes.join()), ['a0', 'a1', 'c2', 'a2', 'a3']);
  assert.equal(s.steps[3].spill, 'a3');
  assert.deepEqual(s.steps.filter((st) => st.spill).length, 1);
  const t = L.sheetFor(L.parseItem({ k: 'add', p: [[475, 368]] }), [475, 368]);
  assert.equal(t.steps.filter((st) => st.spill).length, 0, 'a last column of one digit (8) spills nowhere');
  // decimals: the last column still spills (95.5 + 17.25 = 112.75)
  const d = L.sheetFor(L.parseItem({ k: 'add', p: [[95.5, 17.25]], dec: 1 }), [95.5, 17.25]);
  assert.equal(d.steps.filter((st) => st.spill).length, 1);
  // subtraction never does
  const u = L.sheetFor(L.parseItem({ k: 'subtract', p: [[4005, 2996]] }), [4005, 2996]);
  assert.equal(u.steps.filter((st) => st.spill).length, 0);
});

for (const size of SIZES) {
  test(`Guided, ${size.name}: a digit typed wrong and put right before Check is right on the first try; each step waits for Check or Enter`, { skip, timeout: 120e3 }, async () => {
    const g = await openGame({ ...size.o(), set: { k: 'add', p: [[980, 631], [475, 368]], l: 'guided' } });
    await start(g);
    assert.equal(await at(g), 'a0');
    await type(g, '7');
    await nothingWrongYet(g, 'a wrong 7 in the ones');
    assert.equal(await at(g), 'a0', 'the step waits for Check, right or wrong (moving on would give it away)');
    assert.match(await prompt(g), /What is 0 \+ 1\?.*Press Check, or Enter\./s);
    await type(g, '1');
    await nothingWrongYet(g, 'put right');
    await key(g, 'Enter');
    assert.equal(await at(g), 'a1', 'Enter checks the step and goes on');
    await type(g, '1');
    // the Check button checks a step just as Enter does
    await g.frame.getByRole('button', { name: 'Check', exact: true }).click();
    await g.page.waitForTimeout(150);
    assert.equal(await at(g), 'c2');
    await type(g, '1');
    await key(g, 'Enter');
    assert.equal(await at(g), 'a2');
    assert.match(await prompt(g), /Type the whole sum here, or its ones digit here and its tens digit in the box on the left\./);
    // 16 as written: the 1 moves into the box on the left
    await type(g, '16');
    assert.equal(await box(g, 'a3').inputValue(), '1');
    assert.equal(await box(g, 'a2').inputValue(), '6');
    await nothingWrongYet(g, '16 typed');
    await key(g, 'Enter');
    assert.match(await feedback(g), /Correct! 980 \+ 631 = 1611/);
    assert.deepEqual(await chips(g), { right: '1', wrong: '0' });
    await g.page.waitForFunction(() => window.__msgs.some((m) => m.type === 'brb:progress'));
    assert.deepEqual(await progress(g), [[1, 2, 1]]);
    // 475 + 368: a last column of one digit (8) is checked as every step is, and spills nowhere
    await g.frame.locator('.feedback .btn-primary').click();
    for (const [id, d] of [['a0', '3'], ['c1', '1'], ['a1', '4'], ['c2', '1']]) {
      assert.equal(await at(g), id);
      await type(g, d);
      await key(g, 'Enter');
    }
    assert.equal(await at(g), 'a2');
    assert.doesNotMatch(await prompt(g), /box on the left/);
    await type(g, '8');
    await key(g, 'Enter');
    assert.match(await feedback(g), /Correct! 475 \+ 368 = 843/);
    assert.deepEqual(await chips(g), { right: '2', wrong: '0' });
    await g.frame.getByRole('button', { name: 'See the score' }).click();
    assert.match(await g.frame.locator('.final').innerText(), /You got 2 right and 0 wrong\./);
    await g.page.waitForFunction(() => window.__msgs.some((m) => m.type === 'brb:score'));
    assert.deepEqual((await g.msgs('brb:score')).map((m) => m.score), [2]);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });

  test(`Guided, ${size.name}: a wrong step on Check counts once; a second wrong Check adds no more; fixed, it goes on`, { skip, timeout: 120e3 }, async () => {
    const g = await openGame({ ...size.o(), set: { k: 'add', p: [[980, 631], [980, 631]], l: 'guided' } });
    await start(g);
    await type(g, '7');
    await key(g, 'Enter');
    assert.equal(await marks(g), 1, 'Check marks the wrong digit');
    assert.match(await prompt(g), /^Not quite\./);
    assert.deepEqual(await chips(g), { right: '0', wrong: '1' });
    assert.equal(await at(g), 'a0', 'it stays on the wrong box, to fix');
    await key(g, 'Enter');
    assert.deepEqual(await chips(g), { right: '0', wrong: '1' }, 'a second wrong Check on the same problem adds no more');
    await type(g, '1');
    assert.equal(await marks(g), 0, 'the mark goes once the digit changes');
    await key(g, 'Enter');
    for (const d of ['1', '1']) {
      await type(g, d);
      await key(g, 'Enter');
    }
    // a wrong two-digit sum (17): counted? Already counted for this problem, so no more
    await type(g, '17');
    await key(g, 'Enter');
    assert.equal(await marks(g), 1, 'the 7 is marked; the 1 on the left is right');
    assert.deepEqual(await chips(g), { right: '0', wrong: '1' });
    await type(g, '6');
    await key(g, 'Enter');
    assert.match(await feedback(g), /Correct!/, 'the feedback as friendly as ever');
    assert.deepEqual(await chips(g), { right: '0', wrong: '1' }, 'fixed after a wrong Check: not right on the first try');
    // the next problem: a wrong two-digit sum counts once, on Check
    await g.frame.locator('.feedback .btn-primary').click();
    for (const d of ['1', '1', '1']) {
      await type(g, d);
      await key(g, 'Enter');
    }
    await type(g, '18');
    assert.equal(await marks(g), 0, '18 typed: no wrong mark while typing');
    assert.deepEqual(await chips(g), { right: '0', wrong: '1' }, '18 typed: not counted yet');
    await key(g, 'Enter');
    assert.deepEqual(await chips(g), { right: '0', wrong: '2' });
    await key(g, 'Enter');
    assert.deepEqual(await chips(g), { right: '0', wrong: '2' });
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });
}

for (const size of [SIZES[0], SIZES[2]]) {
  test(`On my own, ${size.name}: mistyped and fixed before Check is right; Enter is Check; two wrong Checks count once`, { skip, timeout: 120e3 }, async () => {
    const g = await openGame({ ...size.o(), set: { k: 'add', p: [[980, 631], [475, 368]], l: 'onMyOwn' } });
    await start(g);
    await type(g, '7');
    await nothingWrongYet(g, 'a wrong 7');
    assert.equal(await at(g), 'a1', 'On my own goes on, as before');
    await box(g, 'a0').click();
    await type(g, '1');
    await type(g, '1');
    await type(g, '1');
    assert.equal(await at(g), 'a2');
    // 6 here, then 1 in the box on the left (today's way, with a tap)
    await type(g, '6');
    assert.equal(await at(g), 'a2', 'the last column waits for a second digit');
    await box(g, 'a3').click();
    await type(g, '1');
    assert.equal(await box(g, 'a2').inputValue(), '6');
    assert.equal(await box(g, 'a3').inputValue(), '1');
    await nothingWrongYet(g, 'all typed');
    await box(g, 'a3').click();
    await key(g, 'Enter');
    assert.match(await feedback(g), /Correct! 980 \+ 631 = 1611/, 'Enter is Check');
    assert.deepEqual(await chips(g), { right: '1', wrong: '0' });
    await g.frame.locator('.feedback .btn-primary').click();
    // 475 + 368 with a wrong last digit; the last column (one digit) goes on to Check, as before
    for (const d of ['3', '1', '4', '1']) await type(g, d);
    assert.equal(await at(g), 'a2');
    await type(g, '9');
    assert.equal(await at(g), 'Check', 'a last column of one digit goes on to Check');
    await nothingWrongYet(g, 'a wrong 9');
    await key(g, 'Enter');
    assert.match(await feedback(g), /Not quite\. Check your work and try again\./);
    assert.deepEqual(await chips(g), { right: '1', wrong: '1' }, 'a wrong Check counts the problem wrong, once');
    await g.frame.getByRole('button', { name: 'Try again' }).click();
    assert.equal(await at(g), 'a2', 'back to the wrong box');
    await key(g, 'Enter');
    assert.match(await feedback(g), /The answer is 843\./);
    assert.deepEqual(await chips(g), { right: '1', wrong: '1' }, 'a second wrong Check adds no more');
    await g.frame.getByRole('button', { name: 'See the score' }).click();
    await g.page.waitForFunction(() => window.__msgs.some((m) => m.type === 'brb:score'));
    assert.deepEqual((await g.msgs('brb:score')).map((m) => m.score), [1]);
    assert.deepEqual(await progress(g), [[1, 2, 1], [2, 2, 1]]);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });
}

test('the keypad (touch), phone 390: 16 typed as written and 6-then-1 both right with Wrong 0; a wrong 17 counts once', { skip, timeout: 120e3 }, async () => {
  const g = await openGame({ set: { k: 'add', p: [[980, 631], [980, 631], [980, 631]], l: 'onMyOwn' } });
  await start(g);
  await g.frame.getByRole('button', { name: 'Keypad' }).tap();
  const tapKey = async (k) => { await g.frame.locator('.keypad .key').filter({ hasText: new RegExp(`^${k}$`) }).tap(); await g.page.waitForTimeout(100); };
  const ends = [
    async () => { await tapKey('6'); await box(g, 'a3').tap(); await tapKey('1'); },
    async () => { await tapKey('1'); await tapKey('6'); },
    async () => { await tapKey('1'); await tapKey('7'); }
  ];
  for (let i = 0; i < 3; i++) {
    for (const d of ['1', '1', '1']) await tapKey(d);
    await ends[i]();
    assert.equal(await box(g, 'a3').inputValue(), '1', `problem ${i + 1}: the 1 on the left`);
    assert.equal(await box(g, 'a2').inputValue(), i === 2 ? '7' : '6');
    await nothingWrongYet(g, `problem ${i + 1}`);
    await g.frame.getByRole('button', { name: 'Check', exact: true }).tap();
    if (i < 2) {
      assert.match(await feedback(g), /Correct! 980 \+ 631 = 1611/);
      assert.deepEqual(await chips(g), { right: String(i + 1), wrong: '0' });
      await g.frame.locator('.feedback .btn-primary').tap();
    }
  }
  assert.match(await feedback(g), /Not quite/);
  assert.deepEqual(await chips(g), { right: '2', wrong: '1' });
  await g.frame.getByRole('button', { name: 'Try again' }).tap();
  await g.frame.getByRole('button', { name: 'Check', exact: true }).tap();
  assert.match(await feedback(g), /The answer is 1611\./);
  assert.deepEqual(await chips(g), { right: '2', wrong: '1' });
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

for (const size of [SIZES[0], SIZES[2]]) {
  test(`Count up, ${size.name}: a typed box mistyped and fixed before Check is right, Wrong 0`, { skip, timeout: 120e3 }, async () => {
    const item = { k: 'add', p: [[980, 631]], l: 'countUp' };
    const sheet = L.sheetFor(L.parseItem(item), [980, 631]);
    const g = await openGame({ ...size.o(), set: item });
    await start(g);
    for (const st of sheet.steps) {
      if (st.kind === 'carry') continue;
      if (st.skipCount) {
        // (once the page has done the step before: its question asks for the count)
        await g.frame.waitForFunction(() => /with ▲/.test(document.querySelector('.prompt')?.textContent ?? ''), null, { timeout: 10e3 });
        for (let i = 0; i <= st.skipCount.times; i++) await key(g, 'ArrowUp');
        await key(g, 'Enter');
        await g.page.waitForTimeout(400);
        continue;
      }
      // the 1 the last column carried, typed: first a wrong 7
      await g.frame.waitForFunction((id) => document.activeElement?.dataset?.box === id, st.boxes[0], { timeout: 10e3 });
      await type(g, '7');
      await nothingWrongYet(g, 'Count up, a wrong 7');
      await box(g, st.boxes[0]).click();
      await type(g, '1');
    }
    await nothingWrongYet(g, 'Count up, all in');
    await g.frame.getByRole('button', { name: 'Check', exact: true }).click();
    assert.match(await feedback(g), /Correct! 980 \+ 631 = 1611/);
    assert.deepEqual(await chips(g), { right: '1', wrong: '0' });
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });

  test(`the ladder, Guided, ${size.name}: a number typed wrong and fixed before Check is right; a wrong Check counts once`, { skip, timeout: 120e3 }, async () => {
    const p = [945, 7];
    const g = await openGame({ ...size.o(), set: { k: 'divide', p: [p, p], l: 'guided', m: 'ladder' } });
    await start(g);
    const field = (id) => g.frame.locator(`input[data-field="${id}"]`);
    const valueFor = (f) => (f.role === 'choice' ? String(f.countUp.choose.last ? Math.floor(f.countUp.choose.left / f.countUp.choose.divisor) : M.placeValueMultiple(f.countUp.choose.left, f.countUp.choose.divisor)) : f.expect);
    for (let n = 0; n < 2; n++) {
      const v = {};
      let first = true;
      for (let guard = 0; guard < 60; guard++) {
        const f = M.buildWork('ladder', 'divide', p, v, 'R').fields.find((x) => !v[x.id] && !x.copyOf);
        if (!f) break;
        const val = valueFor(f);
        await field(f.id).waitFor();
        if (first) {
          first = false;
          // 2 groups of 7 too many? 200 × 7 is more than 945: a wrong number of groups
          await type(g, '200');
          await nothingWrongYet(g, 'the ladder, 200 typed');
          if (n === 0) {
            for (let i = 0; i < 3; i++) await key(g, 'Backspace');
          } else {
            await key(g, 'Enter');
            assert.equal(await marks(g), 1, 'Check marks it');
            assert.equal((await chips(g)).wrong, '1');
            await key(g, 'Enter');
            assert.equal((await chips(g)).wrong, '1', 'a second wrong Check adds no more');
            for (let i = 0; i < 3; i++) await key(g, 'Backspace');
          }
        }
        await type(g, val);
        assert.equal(await marks(g), 0, `the ladder, ${f.id}: no wrong mark while typing`);
        assert.doesNotMatch(await prompt(g), /Not quite/);
        await key(g, 'Enter');
        v[f.id] = val;
      }
      if (!(await g.frame.locator('.feedback').count())) await g.frame.getByRole('button', { name: 'Check', exact: true }).click();
      assert.match(await feedback(g), /Correct! 945 ÷ 7 = 135/);
      assert.deepEqual(await chips(g), n === 0 ? { right: '1', wrong: '0' } : { right: '1', wrong: '1' });
      await g.frame.locator('.feedback .btn-primary').click();
    }
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });
}
