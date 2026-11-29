// J6 and J7 (docs/smoke-test.md): a board or a worksheet made in the Oomba chat (services/companion-tools.js). The
// teacher asks, answers the ask card (only what the request left out), presses Make it on the plan, waits for the done
// card, and opens the result. Earlier runs leave their cards in the chat history: every card is counted first and only
// the new ones are used. No fixed waits: each step polls a real condition.
import { test, expect } from '@playwright/test';
import { SMOKE, signIn, openClass, step, watchErrors } from './helpers.js';

export const MAKE_MS = 4 * 60_000;
const base = process.env.SMOKE_BASE_URL || '';
export const onProduction = (() => { try { return new URL(base).hostname.includes('oomba.ai'); } catch { return false; } })();

/** The journey up to the done card. picks: [[question, value]] answered when the card asks them. -> { done, log } */
export async function makeInChat(page, testInfo, { ask, picks, label }) {
  await signIn(page, SMOKE.teacher);
  await openClass(page);
  const bubble = page.locator('#oc-bubble');
  await page.waitForLoadState('networkidle').catch(() => {});
  test.skip(!(await bubble.isVisible().catch(() => false)), `${label} skipped: no Oomba chat bubble for this teacher (Teacher plan or MANIPULATIVES_USERS)`);
  await bubble.click();
  await expect(page.locator('#oc')).toBeVisible();
  await page.waitForLoadState('networkidle').catch(() => {});
  const log = page.locator('#oc-log');
  const count = sel => log.locator(sel).count();
  const before = { ask: await count('.mk-ask[data-mk]'), plan: await count('.mk-plan[data-mk] [data-act="mkGo"]'), done: await count('.mk-done[data-mk-done]') };
  await page.fill('#oc-in', ask);
  await page.click('#oc-send');
  await step(page, testInfo, 'asked');
  // The ask card (when the request left something out) or the plan at once.
  await expect.poll(async () => (await count('.mk-ask[data-mk]')) > before.ask || (await count('.mk-plan[data-mk] [data-act="mkGo"]')) > before.plan, { timeout: 120_000, message: 'Oomba answers with the ask card or the plan' }).toBe(true);
  if ((await count('.mk-ask[data-mk]')) > before.ask) {
    const card = log.locator('.mk-ask[data-mk]').last();
    for (const [k, v] of picks) {
      const select = card.locator(`select[data-mk-q="${k}"]`), input = card.locator(`input[data-mk-q="${k}"]`), chip = card.locator(`[data-v="${k}:${v}"]`);
      if (await select.count()) await select.selectOption(v);
      else if (await input.count()) await input.fill(v);
      else if (await chip.count()) { await chip.click(); await expect(chip).toHaveAttribute('aria-checked', 'true'); }
    }
    await step(page, testInfo, 'answered');
    await card.locator('[data-act="mkPlan"]').click();
  }
  await expect.poll(() => count('.mk-plan[data-mk] [data-act="mkGo"]'), { timeout: 60_000, message: 'the plan card offers Make it' }).toBeGreaterThan(before.plan);
  const go = log.locator('.mk-plan[data-mk] [data-act="mkGo"]').last();
  await expect(go).toBeVisible();
  await step(page, testInfo, 'plan');
  await go.click();
  await expect.poll(() => count('.mk-done[data-mk-done]'), { timeout: MAKE_MS, intervals: [3_000], message: 'the draft is made within 4 minutes' }).toBeGreaterThan(before.done);
  const done = log.locator('.mk-done[data-mk-done]').last();
  await expect(done.locator('.ocb-line')).toContainText('Version');
  await expect(done.locator('.mk-pv[data-mk-shown]'), 'the preview loads').toBeVisible({ timeout: 30_000 });
  await done.scrollIntoViewIfNeeded();
  await step(page, testInfo, 'done');
  return { done, log };
}
export { watchErrors };
