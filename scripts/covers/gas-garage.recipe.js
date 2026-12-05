// Gas Garage's card cover (loaded by scripts/covers.js): the Garage screen with big and small particles pumped in and the
// heater on a little, so the card shows the box of gas as a student sees it. Playwright frame calls only.
export default {
  'gas-garage': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="garage"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="garage"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        const q = k => document.querySelector(`.side [data-k="${k}"]`);
        for (let i = 0; i < 2; i++) q('plus50-0') && q('plus50-0').click();
        q('plus50-1') && q('plus50-1').click();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(1500);
    },
  },
};
