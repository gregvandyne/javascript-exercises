// Fraction Lab in real Chromium inside the production game frame (tests/unit/_fraction-lab-frame.js):
//   - opened plainly it asks who's playing; a teacher makes an activity, shares it (a question set: its class code and
//     link show), tries it, and can assign it;
//   - a student opens a teacher's set (by link, or by class code) and works every problem: progress after each, gameOver
//     once at the end, no leave guard left behind;
//   - practicing on your own needs no teacher;
//   - no sideways scrolling on a phone; no page errors anywhere;
//   - in another language (Spanish; Arabic, right to left) every screen is in it.
// Skipped without a local Chromium. FL_SHOTS=<dir> saves screenshots.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open, closeBrowser, skip, SETID } from './_fraction-lab-frame.js';

const HTML = fs.readFileSync(new URL('../../seed-games/fraction-lab.html', import.meta.url), 'utf8');
const I18N = new Function(`${HTML.match(/\/\/ ==== I18N START ====\n([\s\S]*?)\/\/ ==== I18N END ====/)[1]}; return I18N;`)();

test.after(closeBrowser);

const GO = /^(Start|Chop|Share|Count|Keep|Next)!$/;
/** Work the open set to its end in Watch mode, pressing the main button whenever it shows. */
async function playThrough(g, max = 60) {
  for (let i = 0; i < max; i++) {
    if ((await g.state()).done) return;
    await g.frame.getByRole('button', { name: GO }).click({ timeout: 6000 }).catch(() => {});
    await g.p.waitForTimeout(400);
  }
  assert.fail('the set never finished: ' + JSON.stringify(await g.state()));
}

test('a student opens a teacher’s set by its link and works it: progress per problem, gameOver once', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 1280, height: 800, set: { id: SETID, items: [{ p: [[1, 4, 20], [2, 3, 12]], m: 'w' }] } });
  try {
    assert.equal((await g.state()).view, 'play');
    await g.shot('student-question');
    await playThrough(g);
    await g.shot('student-done');
    const progress = await g.msgs('brb:progress');
    assert.deepEqual(progress.map((m) => [m.done, m.total]), [[1, 2], [2, 2]]);
    const over = await g.msgs('brb:gameover');
    assert.equal(over.length, 1);
    assert.equal(over[0].score, 2);
    // the leave guard is down once the set is done
    const guards = await g.msgs('brb:guard');
    assert.ok(guards.length >= 1 && guards.at(-1).on === false, JSON.stringify(guards));
    // no way into the teacher's screens from a student's set
    assert.equal(await g.frame.getByText('Your activities').count(), 0);
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('opened plainly: who’s playing, then a student types the class code', { skip, timeout: 120_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    await g.frame.getByRole('heading', { name: 'Who’s playing?' }).waitFor();
    assert.ok((await g.noSideScroll()).ok);
    await g.shot('start-phone');
    await g.frame.getByRole('button', { name: /I’m a student/ }).click();
    await g.frame.getByRole('heading', { name: 'Ready to play?' }).waitFor();
    assert.ok((await g.noSideScroll()).ok, JSON.stringify(await g.noSideScroll()));
    await g.shot('student-phone');
    // a wrong code says so; the right one opens the set
    await g.frame.getByRole('textbox', { name: 'Class code' }).fill('zzzzz 99999');
    await g.frame.getByRole('button', { name: 'Open' }).click();
    await g.frame.getByRole('alert').waitFor();
    await g.frame.getByRole('textbox', { name: 'Class code' }).fill('ABCDE FGHJK');
    await g.frame.getByRole('button', { name: 'Open' }).click();
    await g.viewIs('play');
    assert.ok((await g.noSideScroll()).ok, JSON.stringify(await g.noSideScroll()));
    await g.shot('play-phone');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('practicing on your own: a fresh set, no teacher needed', { skip, timeout: 120_000 }, async () => {
  const g = await open({ width: 1280, height: 800 });
  try {
    await g.frame.getByRole('button', { name: /I’m a student/ }).click();
    await g.frame.locator('button.kind').first().click();
    await g.viewIs('play');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('a teacher makes an activity, shares it (class code and link), tries it and assigns it', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 1280, height: 800, canAssign: true });
  try {
    await g.frame.getByRole('button', { name: /I’m a teacher/ }).click();
    await g.viewIs('home');
    await g.shot('teacher-home');
    // New activity: a menu of kinds, or a single button when there's one
    await g.frame.getByRole('button', { name: /New activity/ }).first().click();
    const item = g.frame.getByRole('menuitem').first();
    if (await item.count()) await item.click();
    await g.viewIs('edit');
    await g.shot('teacher-editor');
    await g.frame.getByRole('button', { name: 'Share with students' }).click();
    await g.frame.locator('[data-code]').waitFor();
    const saves = await g.msgs('brb:set-save');
    assert.equal(saves.length, 1);
    assert.equal(saves[0].items.length, 1);
    assert.equal(saves[0].items[0].n, undefined, 'the title is the set’s name, not in its item');
    assert.ok(Array.isArray(saves[0].items[0].p) && saves[0].items[0].p.length > 0);
    assert.match(await g.frame.locator('[data-code]').innerText(), /[A-Z0-9]/);
    await g.shot('teacher-shared');
    // Assign to a class
    await g.frame.getByRole('button', { name: 'Assign to a class' }).click();
    await g.until(() => true);
    await g.p.waitForTimeout(300);
    const assigns = await g.p.evaluate(() => window.__msgs.filter((m) => /assign/.test(m.type)));
    assert.ok(assigns.length >= 1, 'Assign asks the platform');
    // Try it, then back to the editor
    await g.frame.getByRole('button', { name: 'Try it' }).click();
    await g.viewIs('play');
    await g.frame.getByRole('button', { name: /Back to the editor/ }).click();
    await g.viewIs('edit');
    // the activity is kept in the game save
    const stores = await g.p.evaluate(() => window.__msgs.filter((m) => /storage|save/.test(m.type) && m.type !== 'brb:set-save').length);
    assert.ok(stores >= 1, 'the activity is saved');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('multiplying fractions on a phone: the page never scrolls sideways (the cards wait clipped off to the side)', { skip, timeout: 120_000 }, async () => {
  const g = await open({ width: 390, height: 844, set: { id: SETID, items: [{ t: 'm', p: [['2/3', '3/4']], m: 'w' }] } });
  try {
    assert.equal((await g.state()).kind, 'multiplying');
    await g.frame.getByRole('button', { name: 'Start!' }).click();
    await g.until(() => window.__brbTest.flState().step !== 'question');
    const s = await g.noSideScroll();
    assert.ok(s.sw <= s.w + 1, JSON.stringify(s));
    await g.shot('multiplying-phone');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('make problems with AI: only with BRB.canWriteClues; the problems land in the list, an error says so', { skip, timeout: 150_000 }, async () => {
  // without the AI: no panel
  let g = await open({ width: 1280, height: 800 });
  try {
    await g.frame.getByRole('button', { name: /I’m a teacher/ }).click();
    await g.frame.getByRole('button', { name: 'Fraction of a whole' }).first().click();
    await g.viewIs('edit');
    assert.equal(await g.frame.getByRole('heading', { name: /Make problems with AI/ }).count(), 0);
  } finally { await g.ctx.close(); }
  // with it: the teacher's line and how many go out; the problems, the lab sample and the title come in
  g = await open({ width: 1280, height: 800, clues: true, draft: { title: 'Cell halves', food: 'scope', problems: [[1, 2, 8], [1, 4, 12], [3, 4, 20]] } });
  try {
    await g.frame.getByRole('button', { name: /I’m a teacher/ }).click();
    await g.frame.getByRole('button', { name: 'Fraction of a whole' }).first().click();
    await g.viewIs('edit');
    await g.frame.getByRole('heading', { name: /Make problems with AI/ }).waitFor();
    await g.frame.getByRole('textbox', { name: /What should the problems be/ }).fill('halves and fourths, grade 3');
    await g.frame.getByRole('combobox', { name: 'How many' }).selectOption('5');
    await g.frame.getByRole('button', { name: 'Make problems' }).click();
    await g.frame.getByRole('status').filter({ hasText: 'The AI made 3 problems' }).waitFor();
    const asks = await g.msgs('brb:fractions');
    assert.deepEqual(asks.map((m) => [m.ask, m.kind, m.count]), [['halves and fourths, grade 3', 'whole', 5]]);
    await g.shot('ai-made');
    // Share: the AI's problems are what students get, with the lab sample it picked
    await g.frame.getByRole('button', { name: 'Share with students' }).click();
    await g.frame.locator('[data-code]').waitFor();
    const [save] = await g.msgs('brb:set-save');
    assert.deepEqual(save.items[0].p, [[1, 2, 8], [1, 4, 12], [3, 4, 20]]);
    assert.equal(save.items[0].i, 'scope');
    assert.equal(save.title, 'Cell halves');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
  // an error from the AI is said in the panel, and nothing changes
  g = await open({ width: 390, height: 844, clues: true, draft: { error: 'aiOff' } });
  try {
    await g.frame.getByRole('button', { name: /I’m a teacher/ }).click();
    await g.frame.getByRole('button', { name: 'Multiplying fractions' }).first().click();
    await g.viewIs('edit');
    await g.frame.getByRole('button', { name: 'Make problems' }).click();
    await g.frame.getByRole('alert').filter({ hasText: 'resting' }).waitFor();
    assert.equal((await g.msgs('brb:fractions'))[0].kind, 'multiply');
    assert.ok((await g.noSideScroll()).ok, JSON.stringify(await g.noSideScroll()));
    await g.shot('ai-phone-error');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('in Spanish, and in Arabic right to left: the screens are in the language, and a problem plays through', { skip, timeout: 200_000 }, async () => {
  const es = I18N.es;
  let g = await open({ width: 390, height: 844, lang: 'es' });
  try {
    await g.frame.getByRole('heading', { name: es.who }).waitFor();
    assert.equal(await g.frame.locator('html').getAttribute('lang'), 'es');
    await g.frame.getByRole('button', { name: es['who.teacher'] }).click();
    await g.frame.getByRole('heading', { name: es.yourActivities }).waitFor();
    await g.frame.getByRole('button', { name: es['kind.whole'] }).first().click();
    await g.viewIs('edit');
    await g.frame.getByRole('heading', { name: es.settings }).waitFor();
    await g.shot('es-editor');
    await g.frame.getByRole('button', { name: es.tryIt }).click();
    await g.viewIs('play');
    await g.frame.getByRole('button', { name: es['go.start'] }).click();
    await g.frame.getByRole('heading', { name: es['ask.groups'] }).waitFor();
    await g.shot('es-play');
    assert.ok((await g.noSideScroll()).ok, JSON.stringify(await g.noSideScroll()));
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
  const ar = I18N.ar;
  g = await open({ width: 390, height: 844, lang: 'ar', set: { id: SETID, items: [{ t: 'm', p: [['2 1/3', '3/4']], m: 'w' }, { p: [[3, 4, 24]], m: 'w' }] } });
  try {
    assert.equal(await g.frame.locator('html').getAttribute('dir'), 'rtl');
    await g.frame.getByRole('button', { name: ar['go.start'] }).click();
    await g.frame.getByRole('heading', { name: ar['pask.cards'] }).waitFor();
    const s = await g.noSideScroll();
    assert.ok(s.sw <= s.w + 1, JSON.stringify(s));   // the cards wait clipped off to the side, as in English
    await g.shot('ar-multiply');
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});
