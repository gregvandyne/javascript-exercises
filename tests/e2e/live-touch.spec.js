// Touch screens in live games: one tap is one press. On a phone (touch, isMobile, a high pixel ratio) the browser's
// follow-up click after a tap can land on another button inside the game frame; it must never count as a second press.
// Brain Board: the answer tapped on a phone is exactly the one locked in and scored ("Right! +..."). (It was Tug of
// Math Live's keypad before; Tug of Math is off the site: services/game-focus.js REMOVED_GAMES.)
// Would You Rather Live: tapping the second card votes for the second card.
import { test, expect } from '@playwright/test';
import { login, ownIp, liveStep, answerDialog, hostInHub, boardPick } from './helpers.js';

const frameOf = page => page.frames().find(x => /\/live\/frame\//.test(x.url()));
async function liveFrame(page, key) {
  let f = null;
  await expect.poll(async () => {
    f = frameOf(page);
    if (!f) return false;
    try { return await f.evaluate(k => !!(window.__brbTest && window.__brbTest.state && window.__brbTest.state()[k]), key); } catch { return false; }
  }, { timeout: 45_000 }).toBe(true);
  return f;
}
const state = f => f.evaluate(() => window.__brbTest.state());
const solve = q => { const m = /(\d+)\s*([+−×-])\s*(\d+)/.exec(q); const a = +m[1], b = +m[3]; return String(m[2] === '+' ? a + b : m[2] === '×' ? a * b : a - b); };

// Live games start in the Hub (docs/decisions.md "Live games start in the Hub"): the room opens in the class's Hub
// layer, Share gives the code to the phones (players outside the class, as guests), then the host screen drives it.
async function hostRoom(browser, mode, setup = async () => {}) {
  const host = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  await login(host, 'DemoTeacher', 'demo-pass-123');
  const { code } = await hostInHub(host, `mode=${mode}`, async ui => { await liveStep(ui, 'questions'); await setup(ui); });
  return { host, code };
}
/** End the teacher's open live game (the next test, here or in another spec, starts clean). */
async function endOpen(t) {
  const mine = await (await t.request.get('/api/live/mine')).json();
  if (!mine.sid) return;
  await t.goto(mine.host);
  await t.locator('#lv-controls [data-lv-act="end"]:not([hidden])').click();
  await answerDialog(t);
  await expect.poll(async () => (await (await t.request.get('/api/live/mine')).json()).sid || null).toBe(null);
}
async function phone(browser, code) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
  const p = await ctx.newPage();
  await ownIp(p);
  await p.goto(`/join#${code}`);
  await expect(p.locator('#jc')).toHaveValue(code);
  await p.locator('#lv-join button[type=submit]').tap();
  await p.locator('#lv-go').tap();
  await p.waitForURL(/\/live\/play\//);
  return p;
}

test('Brain Board: the answer tapped on a phone is the one locked in and scored', async ({ browser }) => {
  test.setTimeout(150_000);
  // the maths starter, so the test knows each right answer
  const { host, code } = await hostRoom(browser, 'board&starter=math-8');
  const ps = [await phone(browser, code), await phone(browser, code)];
  const f = await liveFrame(ps[0], 'role'); await liveFrame(ps[1], 'role');
  await host.locator('#lv-controls [data-lv-act="start"]:not([hidden])').click();
  const seen = [];
  let later = 0;
  for (let k = 0; k < 6 && (k < 2 || !later); k++) {
    await boardPick(host);
    let q;
    await expect.poll(async () => { const s = await state(f); q = s.question; return !!(q && !q.answered && s.phase === 'playing' && !seen.includes(q.i)); }, { timeout: 25_000 }).toBe(true);
    seen.push(q.i);
    const right = q.choices.indexOf(solve(q.q));
    expect(right).toBeGreaterThanOrEqual(0);
    if (right > 0) later++;
    await f.locator('.bb-a').nth(right).tap();
    // exactly the tapped button is locked in (a follow-up click never presses another one)
    await expect(f.locator('.bb-a.pick')).toHaveCount(1);
    await expect(f.locator('.bb-a').nth(right)).toHaveClass(/pick/);
    await host.locator('#lv-controls [data-lv-act="next"]:not([hidden])').click();   // Reveal now
    await expect(f.locator('#note')).toContainText('Right!');
  }
  expect(later, 'at least one right answer that was not the first button').toBeGreaterThan(0);
  await endOpen(host);
  await host.close();
});

test('Would You Rather Live: tapping the second card on a phone votes for it', async ({ browser }) => {
  test.setTimeout(120_000);
  const { host, code } = await hostRoom(browser, 'wyr');
  const p = await phone(browser, code);
  // (before the start the phone shows the platform lobby; the game's own frame loads when the host starts)
  await expect.poll(() => !!frameOf(p), { timeout: 30_000 }).toBe(true);
  await host.locator('#lv-controls [data-lv-act="start"]:not([hidden])').click();
  let f = null;
  await expect.poll(async () => {
    f = frameOf(p); if (!f) return false;
    try { return await f.evaluate(() => { const s = window.__brbTest && window.__brbTest.state && window.__brbTest.state(); return !!(s && s.question && s.phase === 'playing'); }); } catch { return false; }
  }, { timeout: 45_000 }).toBe(true);
  await expect(f.locator('#cb')).toBeEnabled();
  await f.locator('#cb').tap();
  await expect.poll(async () => (await state(f)).question.picked).toBe(1);
  await expect(f.locator('#cb')).toHaveClass(/mine/);
  await expect(f.locator('#ca')).not.toHaveClass(/mine/);
  await endOpen(host);
  // a vote has no scores: the end says the game is over, never "Everyone tied! Nobody scored" or a place
  await expect(p.locator('#lv-place')).toHaveText('The activity is over!');
  await host.close();
});
