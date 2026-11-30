// J5, build (docs/smoke-test.md): with SMOKE_BUILD=1 (every staging run), and never against production, because a build
// spends AI credits. The teacher asks Oomba for a game, answers the choice cards (A game students play / On their own devices /
// Hints when stuck), sees the plan and presses Build it; within 8 minutes the done card says "Version 1", shows the
// game's preview and offers Assign. Then it plays the new game through, one wrong try first, to a full end card.
import { test, expect } from '@playwright/test';
import { SMOKE, needAccounts, signIn, openClass, step, idsIn, newId, byId } from './helpers.js';

const ASK = 'Make a grade 4 game about regrouping in two-digit addition';
const BUILD_MS = 8 * 60_000;
const base = process.env.SMOKE_BASE_URL || '';
const onProduction = (() => { try { return new URL(base).hostname.includes('oomba.ai'); } catch { return false; } })();

test.describe('J5 build', () => {
  test.skip(process.env.SMOKE_BUILD !== '1', 'J5 build skipped: it spends AI credits, so it runs only with SMOKE_BUILD=1');
  test.skip(onProduction, 'J5 build skipped: never against production (it spends AI credits and makes a game)');
  needAccounts();

  test('J5 teacher builds a game in the Oomba chat', async ({ page }, testInfo) => {
    // One build per run (on the desktop layout): each build spends AI credits and makes a game.
    test.skip(testInfo.project.name !== 'desktop', 'J5 build runs once per run, on the desktop layout');
    test.setTimeout(BUILD_MS + 4 * 60_000);
    await signIn(page, SMOKE.teacher);
    await openClass(page);
    const bubble = page.locator('#oc-bubble');
    await page.waitForLoadState('networkidle').catch(() => {});
    test.skip(!(await bubble.isVisible().catch(() => false)), 'J5 build skipped: no Oomba chat bubble for this teacher (MANIPULATIVES_USERS)');
    await bubble.click();
    await expect(page.locator('#oc')).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => {});
    // Earlier runs leave their choice, plan and done cards in the chat history (and a full history drops old ones as new
    // ones come): note their ids first and use only cards with a new id.
    const log = page.locator('#oc-log');
    const C = { ask: ['.ocb-ask[data-ocb]', 'data-ocb'], plan: ['.ocb-plan [data-act="buildGo"]', 'data-turn'], done: ['.ocb-done[data-ocb-done]', 'data-ocb-done'] };
    const seen = {}; for (const [k, [sel, attr]] of Object.entries(C)) seen[k] = await idsIn(log, sel, attr);
    const fresh = k => newId(log, C[k][0], C[k][1], seen[k]);
    const card = async k => byId(log, C[k][0], C[k][1], await fresh(k));
    await page.fill('#oc-in', ASK);
    await page.click('#oc-send');
    await step(page, testInfo, 'asked');

    // The choice cards: one pick per question (the newest card), then Show me the plan
    await expect.poll(() => fresh('ask'), { timeout: 120_000, message: 'Oomba asks with choice cards' }).not.toBeNull();
    const ask = await card('ask');
    await expect(ask).toBeVisible();
    for (const v of ['kind:game', 'use:devices', 'help:hints']) {
      const opt = ask.locator(`.ocb-opt[data-v="${v}"]`);
      if (await opt.count()) { await opt.click(); await expect(opt).toHaveAttribute('aria-checked', 'true'); }
    }
    // "Make a ... game" already says what it is, so Oomba may not ask the kind; when it does, it is a game.
    const kind = ask.locator('.ocb-opt[data-v^="kind:"]');
    if (await kind.count()) await expect(ask).toContainText('A game students play');
    await step(page, testInfo, 'choices');
    await ask.locator('[data-act="buildPlan"]').click();

    // The plan card: Build it
    await expect.poll(() => fresh('plan'), { timeout: 120_000, message: 'the plan card offers Build it' }).not.toBeNull();
    const go = await card('plan');
    await expect(go).toBeVisible();
    await expect(go).toBeEnabled();
    await step(page, testInfo, 'plan');
    await go.click();

    // The done card: Version 1, the preview frame, Assign
    await expect.poll(() => fresh('done'), { timeout: BUILD_MS, intervals: [5_000], message: 'the build finishes within 8 minutes' }).not.toBeNull();
    const done = await card('done');
    await expect(done).toBeVisible();
    await expect(done.locator('.ocb-line')).toContainText('Version 1');
    await expect(page.locator('.ocb-pvl iframe').first(), 'the game\'s preview frame').toBeAttached();
    await expect(done.locator('[data-act="buildAssign"]'), 'Assign is offered').toBeVisible();
    await done.scrollIntoViewIfNeeded();
    await step(page, testInfo, 'built');

    // Then play it, as a student would: the new game on its own page, every problem, with one wrong try first.
    // The ask is always regrouping in two-digit addition, so the game is column addition with one box per digit.
    const src = await page.locator('.ocb-pvl iframe').first().getAttribute('src');
    expect(src, 'the preview has the game\'s address').toContain('/frame/');
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(src);
    await page.waitForLoadState('networkidle').catch(() => {});
    const body = async () => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
    await expect(page.getByRole('button', { name: /Answer box: Ones/ }), 'a column game with an answer box per digit').toBeVisible();
    const own = page.getByRole('button', { name: 'On my own' });
    if (await own.count()) await own.click();
    await step(page, testInfo, 'game');
    const cols = ['Ones', 'Tens', 'Hundreds'];
    const check = page.getByRole('button', { name: /Check/ }).first();
    for (let i = 0; i < 20; i++) {
      const m = (await body()).match(/PROBLEM \d+ OF \d+.*?(\d) (\d) \+ (\d) (\d)/);
      if (!m) break;
      const sum = String(Number(m[1] + m[2]) + Number(m[3] + m[4]));
      if (i === 0) {
        const wrong = String((Number(sum.at(-1)) + 1) % 10);
        await page.getByRole('button', { name: /Answer box: Ones/ }).click();
        await page.keyboard.type(wrong);
        await check.click();
        await expect(page.getByText(/Not yet/).first(), 'a wrong digit gets a hint, not the answer').toBeVisible();
        await step(page, testInfo, 'wrong try');
        await page.getByRole('button', { name: /Clear/ }).first().click();
      }
      const digits = [...sum].reverse();
      for (let k = 0; k < digits.length; k++) {
        await page.getByRole('button', { name: new RegExp(`Answer box: ${cols[k]}`) }).click();
        await page.keyboard.type(digits[k]);
      }
      await check.click();
      const next = page.getByRole('button', { name: /Next/ }).first();
      await page.waitForTimeout(800);
      if (await next.isVisible().catch(() => false) && await next.isEnabled().catch(() => false)) { await next.click(); await page.waitForTimeout(500); }
    }
    // On my own judges on Check and counts a problem once (owner, 29-30 Nov; Oomba Canvas 1.7.0): the one wrong
    // Check on problem 1 makes it the only problem not right, and every other problem is right.
    await expect.poll(async () => {
      const m = (await body()).match(/(\d+) of (\d+) right/);
      return m ? Number(m[2]) - Number(m[1]) : null;
    }, { message: 'the end card: every problem right except the one with a wrong Check' }).toBe(1);
    await step(page, testInfo, 'played');
    expect(errors, 'no page errors while playing').toEqual([]);
  });
});
