// Salt and Sugar Splash's card cover (loaded by scripts/covers.js): the Beaker screen with salt shaken in and the
// tester dipped, so the bulb glows over the concentration bars as a student sees it. Playwright frame calls only.
export default {
  'salt-and-sugar-splash': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="beaker"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="beaker"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        const k = name => document.querySelector(`.side [data-k="${name}"]`);
        for (let i = 0; i < 4; i++) k('shake').click();
        k('dip').click();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(1500);
    },
  },
};
