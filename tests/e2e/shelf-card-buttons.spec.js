// A teacher's game in Build's list on a phone. Build's list for a teacher is My library now (no "All my lessons": the
// owner, 29 Nov; docs/decisions.md "My library: no All my lessons row, drag into collections (29 Nov)"), so the row is a
// My library row: its + Assign stays one line (the ✏️ and ▶ of the old card used to wrap above their word), its ⋯ is a
// 44px target, and Edit and Play are in that menu with full-size icons.
import { test, expect } from '@playwright/test';
import { teacherSignup, templateGame, publishFromStudio } from './helpers.js';

test('phone: a game row in My library has a one-line Assign and a 44px ⋯ with Edit and Play', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await teacherSignup(page);
  await templateGame(page, { template: 'catch' });
  await publishFromStudio(page, 'private');
  await page.goto('/build');
  const row = page.locator('.ml-row[data-kind="game"]').first();
  const assign = row.locator('.ml-toggle', { hasText: 'Assign' });
  await expect(assign).toBeVisible();
  const lh = await assign.evaluate(el => parseFloat(getComputedStyle(el).lineHeight) || 20);
  expect((await assign.boundingBox()).height, 'one line').toBeLessThan(lh * 2 + 24);
  const more = row.locator('.shelf-more');
  expect((await more.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await more.click();
  const panel = row.locator('.shelf-menu-panel');
  await expect(panel.locator('a.btn', { hasText: 'Edit' })).toBeVisible();
  const play = panel.locator('a.btn', { hasText: 'Open' });
  await expect(play).toBeVisible();
  expect((await play.locator('svg').boundingBox()).width).toBeGreaterThanOrEqual(12);
  if (process.env.SHOT) await row.screenshot({ path: process.env.SHOT });
});
