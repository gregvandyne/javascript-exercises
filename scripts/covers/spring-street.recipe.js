// Spring Street's card cover (loaded by scripts/covers.js): the Intro with two masses hanging and bouncing, the ruler
// and the rest lines on, so the card shows the street as a student sees it. Playwright frame calls only.
export default {
  'spring-street': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="intro"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="intro"]');
      await f.waitForTimeout(600);
      await f.selectOption('select[aria-label="Mass on spring 1"]', 'm250');
      await f.selectOption('select[aria-label="Mass on spring 2"]', 'red');
      await f.evaluate(() => {
        const l = [...document.querySelectorAll('.side label.row')].find(x => /Rest line/.test(x.textContent));
        if (l && !l.querySelector('input').checked) l.querySelector('input').click();
        const b = [...document.querySelectorAll('.side button')].filter(x => x.textContent === 'Pull down 10 cm');
        b.forEach(x => x.click());
      });
      await f.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0); });
      await f.waitForTimeout(900);
    },
  },
};
