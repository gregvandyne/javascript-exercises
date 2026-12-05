// Atom Forge's card cover (loaded by scripts/covers.js): the Symbol screen with a neutral carbon-12 built, its shells and
// its symbol card, so the card shows the bench as a student sees it. Playwright frame calls only.
export default {
  'atom-forge': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="symbol"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="symbol"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        const add = (k, n) => { for (let i = 0; i < n; i++) document.querySelector(`.side [data-k="plus-${k}"]`).click(); };
        add('p', 6); add('n', 6); add('e', 6);
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(900);
    },
  },
};
