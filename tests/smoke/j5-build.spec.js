// J5, build (docs/smoke-test.md): opt-in with SMOKE_BUILD=1, and never against production, because a build spends AI
// credits. The teacher asks Oomba for a game, answers the choice cards (A game students play / On their own devices /
// Hints when stuck), sees the plan and presses Build it; within 8 minutes the done card says "Version 1", shows the
// game's preview and offers Assign.
import { test, expect } from '@playwright/test';
import { SMOKE, needAccounts, signIn, openClass, step } from './helpers.js';

const ASK = 'Make a grade 4 game about regrouping in two-digit addition';
const BUILD_MS = 8 * 60_000;
const base = process.env.SMOKE_BASE_URL || '';
const onProduction = (() => { try { return new URL(base).hostname.includes('oomba.ai'); } catch { return false; } })();

test.describe('J5 build', () => {
  test.skip(process.env.SMOKE_BUILD !== '1', 'J5 build skipped: it spends AI credits, so it runs only with SMOKE_BUILD=1');
  test.skip(onProduction, 'J5 build skipped: never against production (it spends AI credits and makes a game)');
  needAccounts();

  test('J5 teacher builds a game in the Oomba chat', async ({ page }, testInfo) => {
    test.setTimeout(BUILD_MS + 4 * 60_000);
    await signIn(page, SMOKE.teacher);
    await openClass(page);
    const bubble = page.locator('#oc-bubble');
    await page.waitForLoadState('networkidle').catch(() => {});
    test.skip(!(await bubble.isVisible().catch(() => false)), 'J5 build skipped: no Oomba chat bubble for this teacher (MANIPULATIVES_USERS)');
    await bubble.click();
    await expect(page.locator('#oc')).toBeVisible();
    await page.fill('#oc-in', ASK);
    await page.click('#oc-send');
    await step(page, testInfo, 'asked');

    // The choice cards: one pick per question (the newest card), then Show me the plan
    const log = page.locator('#oc-log');
    const ask = log.locator('.ocb-ask[data-ocb]').last();
    await expect(ask, 'Oomba asks with choice cards').toBeVisible({ timeout: 120_000 });
    for (const v of ['kind:game', 'use:devices', 'help:hints']) {
      const opt = ask.locator(`.ocb-opt[data-v="${v}"]`);
      if (await opt.count()) { await opt.click(); await expect(opt).toHaveAttribute('aria-checked', 'true'); }
    }
    await expect(ask).toContainText('A game students play');
    await step(page, testInfo, 'choices');
    await ask.locator('[data-act="buildPlan"]').click();

    // The plan card: Build it
    const go = log.locator('.ocb-plan [data-act="buildGo"]').last();
    await expect(go, 'the plan card offers Build it').toBeVisible({ timeout: 120_000 });
    await expect(go).toBeEnabled();
    await step(page, testInfo, 'plan');
    await go.click();

    // The done card: Version 1, the preview frame, Assign
    const done = log.locator('.ocb-done[data-ocb-done]').last();
    await expect(done, 'the build finishes within 8 minutes').toBeVisible({ timeout: BUILD_MS });
    await expect(done.locator('.ocb-line')).toContainText('Version 1');
    await expect(page.locator('.ocb-pvl iframe').first(), 'the game\'s preview frame').toBeAttached();
    await expect(done.locator('[data-act="buildAssign"]'), 'Assign is offered').toBeVisible();
    await done.scrollIntoViewIfNeeded();
    await step(page, testInfo, 'built');
  });
});
