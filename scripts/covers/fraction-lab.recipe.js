// Fraction Lab's card cover (loaded by scripts/covers.js): a student practising on their own, a lab sample (a Petri dish
// of germs) split into equal groups with its germs being shared out (never the "Who's playing?" or activity-list setup screens). Playwright frame
// calls only; Watch-like presses of the game's own main button.
export default {
  'fraction-lab': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('text=Who’s playing?', { timeout: 30000 });
      await f.click('text=I’m a student');
      await f.click('button.kind >> nth=0', { timeout: 15000 });   // Practice: Fraction of a whole
      await f.evaluate(() => document.fonts.ready);
      await f.click('button:has-text("Start!")', { timeout: 15000 });
      await f.waitForTimeout(1800);
      // as many groups as the denominator (the problem's own), then Chop!
      const d = await f.evaluate(() => Number([...document.querySelectorAll('.fraction .part')].at(-1)?.textContent));
      for (let i = 1; i < d; i++) { await f.click('button[aria-label="One more"]'); await f.waitForTimeout(150); }
      await f.click('button:has-text("Chop!")', { timeout: 15000 });
      await f.waitForTimeout(2600);
      // every germ of the whole shared out (not confirmed yet), so the card shows the full dish with them in the equal groups
      const n = await f.evaluate(() => Number([...document.querySelectorAll('.part')].find(p => !p.closest('.fraction'))?.textContent));   // the whole
      for (let i = 0; i + 5 <= n; i += 5) { await f.click('button[aria-label="Five more"]'); await f.waitForTimeout(250); }
      for (let i = n - (n % 5); i < n; i++) { await f.click('button[aria-label="One more"]'); await f.waitForTimeout(150); }
      await f.waitForTimeout(1500);
      await f.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
      await f.waitForTimeout(800);
    },
  },
};
