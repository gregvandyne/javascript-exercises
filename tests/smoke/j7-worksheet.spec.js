// J7, a worksheet made in the Oomba chat (docs/smoke-test.md): with SMOKE_BUILD=1 (every staging run), never against
// production (a draft spends AI credits and makes a worksheet), once per run on the desktop layout. The teacher asks for
// a worksheet on area of rectangles, answers the card, presses Make it, waits for the done card, opens the worksheet
// and checks it has its questions, each with the answer key the app worked out, with no page errors.
import { test, expect } from '@playwright/test';
import { needAccounts, step } from './helpers.js';
import { makeInChat, onProduction, MAKE_MS, watchErrors } from './make-in-chat.js';

test.describe('J7 worksheet', () => {
  test.skip(process.env.SMOKE_BUILD !== '1', 'J7 worksheet skipped: it spends AI credits, so it runs only with SMOKE_BUILD=1');
  test.skip(onProduction, 'J7 worksheet skipped: never against production (it spends AI credits and makes a worksheet)');
  needAccounts();

  test('J7 teacher makes a Figures worksheet in the Oomba chat and opens it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'J7 worksheet runs once per run, on the desktop layout');
    test.setTimeout(MAKE_MS + 4 * 60_000);
    const errors = watchErrors(page);
    const { done } = await makeInChat(page, testInfo, { label: 'J7 worksheet', ask: 'A worksheet on area of rectangles for grade 4, 4 questions', picks: [['purpose', 'worksheet'], ['grade', '4'], ['topic', 'area of rectangles'], ['count', '4'], ['units', 'cm']] });
    await expect(done.locator('.mk-sq').first(), 'the preview shows its questions').toBeVisible();
    const href = await done.locator('[data-mk-open]').getAttribute('href');
    expect(href).toMatch(/^\/figures\/worksheets\//);
    await page.goto(href);
    await page.waitForLoadState('networkidle').catch(() => {});
    const id = href.split('/').pop();
    const r = await page.request.get(`/api/figures/worksheets/${encodeURIComponent(id)}`);
    expect(r.ok(), 'the worksheet opens').toBe(true);
    const items = (await r.json()).worksheet.items;
    expect(items.length, 'it has its questions').toBeGreaterThan(0);
    for (const it of items) expect(it.answer, `question "${it.question}" has its answer key`).toBeTruthy();
    await expect(page.locator('main')).toContainText(items[0].question.slice(0, 20));
    await step(page, testInfo, 'opened');
    expect(errors.filter(e => e.startsWith('pageerror')), 'no page errors').toEqual([]);
  });
});
