// Reaction Kitchen's card cover (loaded by scripts/covers.js): First dishes with burning methane balanced (1, 2, 1, 2)
//, so the card shows the bench as a student sees it. Playwright frame calls only.
export default {
  'reaction-kitchen': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="first-dishes"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="first-dishes"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        const pick = (sel, text) => { const b = [...document.querySelectorAll(sel)].find((x) => x.textContent.replace(/\s+/g, ' ').trim() === text); if (b) b.click(); };
        pick('.side .seg button', 'Burn methane');
        document.querySelector('[data-k="plus-1"]').click();
        document.querySelector('[data-k="plus-3"]').click();
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(900);
    },
  },
};
