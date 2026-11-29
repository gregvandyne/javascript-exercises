// J6 and J7 (docs/smoke-test.md): a board or a worksheet made in the Oomba chat (services/companion-tools.js). The
// teacher asks, answers the ask card (only what the request left out), presses Make it on the plan, waits for the done
// card, and opens the result. Earlier runs leave their cards in the chat history: every card is counted first and only
// the new ones are used. No fixed waits: each step polls a real condition.
import { test, expect } from '@playwright/test';
import { SMOKE, signIn, openClass, step, watchErrors, idsIn, newId, byId } from './helpers.js';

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
  // Ids, not counts: a full chat history drops old cards as new ones come (helpers.js idsIn).
  const C = { ask: ['.mk-ask[data-mk]', 'data-mk'], plan: ['.mk-plan[data-mk] [data-act="mkGo"]', 'data-turn'], done: ['.mk-done[data-mk-done]', 'data-mk-done'] };
  const seen = {}; for (const [k, [sel, attr]] of Object.entries(C)) seen[k] = await idsIn(log, sel, attr);
  const fresh = k => newId(log, C[k][0], C[k][1], seen[k]);
  const card = async k => byId(log, C[k][0], C[k][1], await fresh(k));
  await page.fill('#oc-in', ask);
  await page.click('#oc-send');
  await step(page, testInfo, 'asked');
  // The ask card (when the request left something out) or the plan at once.
  await expect.poll(async () => !!((await fresh('ask')) || (await fresh('plan'))), { timeout: 120_000, message: 'Oomba answers with the ask card or the plan' }).toBe(true);
  if (await fresh('ask')) {
    const askCard = await card('ask');
    for (const [k, v] of picks) {
      const select = askCard.locator(`select[data-mk-q="${k}"]`), input = askCard.locator(`input[data-mk-q="${k}"]`), chip = askCard.locator(`[data-v="${k}:${v}"]`);
      if (await select.count()) await select.selectOption(v);
      else if (await input.count()) await input.fill(v);
      else if (await chip.count()) { await chip.click(); await expect(chip).toHaveAttribute('aria-checked', 'true'); }
    }
    await step(page, testInfo, 'answered');
    await askCard.locator('[data-act="mkPlan"]').click();
  }
  await expect.poll(() => fresh('plan'), { timeout: 60_000, message: 'the plan card offers Make it' }).not.toBeNull();
  const go = await card('plan');
  await expect(go).toBeVisible();
  await step(page, testInfo, 'plan');
  await go.click();
  await expect.poll(() => fresh('done'), { timeout: MAKE_MS, intervals: [3_000], message: 'the draft is made within 4 minutes' }).not.toBeNull();
  const done = await card('done');
  await expect(done.locator('.ocb-line')).toContainText('Version');
  await expect(done.locator('.mk-pv[data-mk-shown]'), 'the preview loads').toBeVisible({ timeout: 30_000 });
  await done.scrollIntoViewIfNeeded();
  await step(page, testInfo, 'done');
  return { done, log };
}
export { watchErrors };
