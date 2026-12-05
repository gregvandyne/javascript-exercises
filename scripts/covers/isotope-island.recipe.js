// Isotope Island's card cover (loaded by scripts/covers.js): the Mix screen with a chlorine sample scooped from nature
// (the jar of chlorine-35 and chlorine-37 atoms and the average on its number line), so the card shows the activity as a
// student sees it. Playwright frame calls only.
export default {
  'isotope-island': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="mix"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="mix"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        document.querySelector('.side [data-k="scoop-100"]').click();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
        const s = document.querySelector('.side'); if (s) s.scrollTop = 0;
      });
      await f.waitForTimeout(900);
    },
  },
};
