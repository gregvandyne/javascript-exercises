// Dissolve Diner's card cover (loaded by scripts/covers.js): the Counter with blue copper sulfate shaken past its limit,
// crystals on the bottom, the meter reading the limit and the particle window open, so the card shows the bench as a
// student sees it. Playwright frame calls only.
export default {
  'dissolve-diner': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="counter"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="counter"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        [...document.querySelectorAll('.side [data-k="shelf"] button')].find(b => b.dataset.v === 'copper').click();
        for (let i = 0; i < 16; i++) document.querySelector('.side [data-k="shake"]').click();
        document.querySelector('.side [data-k="show-particles"]').click();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
        document.querySelectorAll('.side').forEach(s => { s.scrollTop = 0; });
      });
      await f.waitForTimeout(900);
    },
  },
};
