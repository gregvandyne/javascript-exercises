// Slope Slide's card cover (loaded by scripts/covers.js): the Slope and intercept screen with two kept lines and the
// line being made, its rise and run showing, so the card shows the grid as a student sees it. Playwright frame calls only.
export default {
  'slope-slide': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="intercept"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="intercept"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        const box = (label, v) => { const l = [...document.querySelectorAll('.side label.ss-field')].find(x => x.querySelector('span').textContent === label); const i = l.querySelector('input'); i.value = v; i.dispatchEvent(new Event('change')); };
        const keep = () => [...document.querySelectorAll('.side button')].find(b => b.textContent === 'Keep this line').click();
        box('Rise', -1); box('Run', 2); box('b', 6); keep();
        box('Rise', 1); box('Run', 1); box('b', -5); keep();
        box('Rise', 3); box('Run', 2); box('b', -1);
        const tool = [...document.querySelectorAll('.side label.row')].find(x => /Point checker/.test(x.textContent));
        if (tool && tool.querySelector('input').checked) tool.querySelector('input').click();
      });
      await f.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0); });
      await f.waitForTimeout(600);
    },
  },
};
