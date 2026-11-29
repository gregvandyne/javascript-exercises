// J6, a board made in the Oomba chat (docs/smoke-test.md): with SMOKE_BUILD=1 (every staging run), never against
// production (a draft spends AI credits and makes a board), once per run on the desktop layout. The teacher asks for a
// place value board, answers the card, presses Make it, waits for the done card, opens the board and checks it has its
// practice tasks, each with the answer key the app worked out, with no page errors.
import { test, expect } from '@playwright/test';
import { needAccounts, step } from './helpers.js';
import { makeInChat, onProduction, MAKE_MS, watchErrors } from './make-in-chat.js';

test.describe('J6 board', () => {
  test.skip(process.env.SMOKE_BUILD !== '1', 'J6 board skipped: it spends AI credits, so it runs only with SMOKE_BUILD=1');
  test.skip(onProduction, 'J6 board skipped: never against production (it spends AI credits and makes a board)');
  needAccounts();

  test('J6 teacher makes a Manipulatives board in the Oomba chat and opens it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'J6 board runs once per run, on the desktop layout');
    test.setTimeout(MAKE_MS + 4 * 60_000);
    const errors = watchErrors(page);
    const { done } = await makeInChat(page, testInfo, { label: 'J6 board', ask: 'Make a place value board for grade 2 with 4 practice tasks', picks: [['tool', 'base-ten-blocks'], ['grade', '2'], ['topic', 'place value'], ['count', '4']] });
    const tasks = await done.locator('.mk-bi').count();
    expect(tasks, 'the board has its practice tasks').toBeGreaterThan(0);
    await expect(done.locator('.mk-bi .mk-key'), 'each task has its answer key').toHaveCount(tasks);
    const href = await done.locator('[data-mk-open]').getAttribute('href');
    expect(href).toMatch(/^\/manipulatives#board\//);
    const id = decodeURIComponent(href.split('#board/')[1]);
    await page.goto(href);
    await page.waitForLoadState('networkidle').catch(() => {});
    // The saved board, as the page loads it: its answer boxes with their keys.
    const r = await page.request.get(`/api/manipulatives/boards/${encodeURIComponent(id)}`);
    expect(r.ok(), 'the board opens').toBe(true);
    const st = JSON.parse((await r.json()).board.state);
    const keyed = (st.objects || []).filter(o => o.k === 'answer' && o.st && o.st.key).length;
    expect(keyed, 'the opened board has answer keys').toBeGreaterThan(0);
    await step(page, testInfo, 'opened');
    expect(errors.filter(e => e.startsWith('pageerror')), 'no page errors').toEqual([]);
  });
});
