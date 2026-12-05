// Phase Station's card cover (loaded by scripts/covers.js): the States screen with water boiling, part liquid and part
// gas, its thermometer at 100 °C and the scale at 100 g, so the card shows the bench as a student sees it. Playwright
// frame calls only.
export default {
  'phase-station': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="states"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="states"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        document.querySelector('.side [data-k="jump-liquid"]').click();
        const s = document.querySelector('.side [data-k="heat"]');
        s.value = '3'; s.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await f.waitForTimeout(9000);
      await f.evaluate(() => {
        document.querySelector('.side [data-k="off"]').click();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(900);
    },
  },
};
