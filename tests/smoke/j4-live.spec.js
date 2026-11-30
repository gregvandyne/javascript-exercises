// J4, live (docs/smoke-test.md): the teacher hosts a Brain Board for the smoke class (from its Hub) and gets a join code; the
// student joins with the code in their own browser; the teacher starts and ends it, and the class's Progress lists it
// under Live activities history. Ready questions from the question bank: nothing goes to an AI.
import { test, expect } from '@playwright/test';
import { SMOKE, needAccounts, signIn, signedInPage, openClass, step } from './helpers.js';

test.describe('J4 live', () => {
  needAccounts();

  test('J4 teacher hosts a Brain Board, the student joins, the run is in Live activities history', async ({ page, browser }, testInfo) => {
    await signIn(page, SMOKE.teacher);
    const classId = await openClass(page);

    // Brain Board for the class. Live games start in the class's Hub (docs/decisions.md "Live games start in the Hub"):
    // /live?mode=board&class= opens the Hub with its live layer, or, where the Hub is not on for this teacher, the setup
    // page itself. Either way: Next until the room opens, then the host screen on its own, as before.
    await page.goto(`/live?mode=board&class=${classId}`);
    const inHub = /\/class\/[^/]+\/hub/.test(new URL(page.url()).pathname);
    const ui = inHub ? page.frameLocator('.hr-liveframe') : page;
    await ui.locator('#lv-new').waitFor({ timeout: 60_000 });
    await expect(ui.locator('input[name="pick"][value="mode:board"]'), 'Brain Board is picked').toBeChecked();
    await step(page, testInfo, inHub ? 'live layer in the hub' : 'live setup');
    const hostPath = () => (inHub ? page.evaluate(() => { try { return document.querySelector('.hr-liveframe').contentWindow.location.pathname; } catch { return ''; } }) : new URL(page.url()).pathname);
    await expect.poll(async () => {
      if ((await hostPath()).startsWith('/live/host/')) return true;
      const replace = ui.locator('#lv-open-replace');
      if (await replace.isVisible().catch(() => false)) await replace.click();
      else {
        const next = ui.locator('#lv-nav [data-go="next"]');
        if (await next.isVisible().catch(() => false)) await next.click(); else await ui.locator('#lv-new button[type=submit]:visible').first().click().catch(() => {});
      }
      return false;
    }, { timeout: 90_000, intervals: [800] }).toBe(true);
    await page.goto((await hostPath()).replace(/\/dash\/?$/, ''));
    await page.waitForURL(/\/live\/host\/[^/?#]+/);
    const runId = new URL(page.url()).pathname.split('/').pop();
    await expect(page.locator('#lv-code')).toBeVisible();
    const code = (await page.locator('#lv-code').textContent()).replace(/\s/g, '');
    expect(code, 'a 7-digit join code').toMatch(/^\d{7}$/);
    await step(page, testInfo, 'room open');

    // The student joins with the code, as themselves
    const kid = await signedInPage(browser, testInfo, SMOKE.student);
    try {
      await kid.goto('/join');
      await kid.fill('#jc', code);
      await kid.click('#lv-join button[type=submit]');
      await kid.locator('#lv-as-me').click();
      await kid.waitForURL(/\/live\/play\//);
      await expect(page.locator('#lv-roster li'), 'the student is in the host\'s roster').toHaveCount(1);
      await step(kid, testInfo, 'student joined');
      await step(page, testInfo, 'host roster');

      // Start, then End lesson (a game that was started is kept as a run)
      await page.locator('[data-lv-act="start"]:not([hidden])').click();
      await expect(page.locator('[data-lv-act="start"]:not([hidden])')).toHaveCount(0);
      await page.waitForTimeout(1500);
      await step(page, testInfo, 'started');
      await page.locator('[data-lv-act="end"]:not([hidden])').click();
      await page.locator('dialog[open] button[value="ok"]').click();
      await page.waitForTimeout(1500);
      await step(page, testInfo, 'ended');
    } finally {
      await kid.context().close();
    }

    // The class's Progress: Live activities history lists this run
    await page.goto(`/class/${classId}/progress`);
    const history = page.locator('#live-games');
    await expect(history).toBeVisible();
    await expect(history.locator(`a[href="/live/results/${runId}"]`).first(), 'this Brain Board is in Live activities history').toBeVisible();
    await history.scrollIntoViewIfNeeded();
    await step(page, testInfo, 'live games history');
  });
});
