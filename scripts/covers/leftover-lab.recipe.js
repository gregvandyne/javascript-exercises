// Leftover Lab's card cover (loaded by scripts/covers.js): the Bike shop with 3 frames, 7 wheels, 4 seats and
// 3 handlebars, so the card shows three bikes built and the parts left over, as a student sees it. Playwright frame calls only.
export default {
  'leftover-lab': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="bike-shop"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="bike-shop"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        [[0, 3], [1, 7], [2, 4], [3, 3]].forEach(([k, v]) => { const x = document.querySelector(`[data-k="have-${k}"]`); x.value = String(v); x.dispatchEvent(new Event('change')); });
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(900);
    },
  },
};
