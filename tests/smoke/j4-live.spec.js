// J4, live (docs/smoke-test.md): the teacher hosts a quick Brain Board for the smoke class and gets a join code; the
// student joins with the code in their own browser; the teacher starts and ends it, and the class's Progress lists it
// under Live games history. Ready questions from the question bank: nothing goes to an AI.
import { test, expect } from '@playwright/test';
import { SMOKE, needAccounts, signIn, signedInPage, openClass, step } from './helpers.js';

test.describe('J4 live', () => {
  needAccounts();

  test('J4 teacher hosts a quick Brain Board, the student joins, the run is in Live games history', async ({ page, browser }, testInfo) => {
    await signIn(page, SMOKE.teacher);
    const classId = await openClass(page);

    // Quick lesson for the class: Brain Board, then Open the room
    await page.goto(`/live/quick?class=${classId}`);
    const board = page.locator('#ql-quick input[name="mode"][value="board"]');
    await expect(board, 'Brain Board is a quick lesson').toHaveCount(1);
    if (!(await board.isChecked())) await page.locator('#ql-quick label.ql-opt').filter({ has: board }).click();
    await step(page, testInfo, 'quick lesson');
    await Promise.all([page.waitForURL(/\/live\/host\/[^/?#]+/), page.click('#ql-go')]);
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

    // The class's Progress: Live games history lists this run
    await page.goto(`/class/${classId}/progress`);
    const history = page.locator('#live-games');
    await expect(history).toBeVisible();
    await expect(history.locator(`a[href="/live/results/${runId}"]`).first(), 'this Brain Board is in Live games history').toBeVisible();
    await history.scrollIntoViewIfNeeded();
    await step(page, testInfo, 'live games history');
  });
});
