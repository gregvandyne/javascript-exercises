// The Hub's board tools live in the rail's Board tools drawer (docs/decisions.md "Hub: Board tools on the rail,
// Supports in Today"). Before a test taps a tool: that drawer open, unless its tools already show.
export async function boardTools(page) {
  if (await page.locator('#hr-tools').isVisible().catch(() => false)) return;
  await page.click('#hr-rail [data-hrrail="tools"]');
  await page.waitForSelector('#hr-tools [data-hrmode="move"]', { state: 'visible' });
}
