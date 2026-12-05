// Density Dock's card cover (loaded by scripts/covers.js): the Pier with two crates, a pine one floating in the test tank
// and an aluminum one on the dock scale, the water risen and the density line marked, so the card shows the bench as a
// student sees it. Playwright frame calls only.
export default {
  'density-dock': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="the-pier"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="the-pier"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        [...document.querySelectorAll('.side .seg button')].find(b => b.textContent.trim() === 'Two crates').click();
        document.querySelector('.side [data-k="to-tank"]').click();
        [...document.querySelectorAll('.side .seg button')].find(b => b.textContent.trim() === 'Crate B').click();
        document.querySelector('.side [data-k="to-scale"]').click();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(1800);
    },
  },
};
