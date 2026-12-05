// pH Patrol's card cover (loaded by scripts/covers.js): the Kitchen screen with lemon juice in the beaker and the probe
// dipped, so the card shows the liquid's color, its pH on the 0 to 14 line and the Acidic label. Playwright frame calls only.
export default {
  'ph-patrol': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="kitchen"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="kitchen"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        const sel = document.querySelector('.side [data-k="liquid"]');
        if (sel) { sel.value = 'lemonJuice'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        const dip = document.querySelector('.side [data-k="probe"]');
        if (dip) dip.click();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(900);
    },
  },
};
