// Buoyancy Bay's card cover (loaded by scripts/covers.js): the Overflow screen with an 8 L oak crate afloat in the basin,
// its weight and buoyant arrows and the cup catching the water it pushed aside, so the card shows the bench as a student
// sees it. Playwright frame calls only.
export default {
  'buoyancy-bay': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="overflow"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="overflow"]');
      await f.waitForTimeout(600);
      await f.click('.side [data-k="material"] button[data-v="oak"]');
      await f.evaluate(() => { const i = document.querySelector('.side input[data-k="volume"]'); i.value = 8; i.dispatchEvent(new Event('input', { bubbles: true })); });
      await f.click('.side [data-k="where-A"] button[data-v="basin"]');
      await f.evaluate(() => {
        const i = window.__brbTest && window.__brbTest.labInst && window.__brbTest.labInst();
        if (i && i.settle) i.settle();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(900);
    },
  },
};
