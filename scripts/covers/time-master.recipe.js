// Time Master's card cover (scripts/covers.js loads every scripts/covers/<slug>.recipe.js): an elapsed time problem in
// the 3-5 band (9:45 to 10:20 on the timeline, the hour it crosses marked), through the game's own test handle
// (window.__brbTest). Playwright frame calls only (f is the game frame inside the real sandbox).
export default {
  'time-master': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForFunction(() => window.__brbTest && window.__brbTest.tmStart, null, { timeout: 60000 });
      await f.evaluate(() => { window.__brbTest.tmStart('35', 'l4', 0); window.__brbTest.tmRight(); window.__brbTest.tmStart('35', 'l4', 0); });
      await f.evaluate(() => { const s = window.__brbTest.tmState(); if (s.i === 0) document.querySelector('#tm-next') && document.querySelector('#tm-next').click(); });
      await f.waitForTimeout(400);
      await f.evaluate(() => { const st = document.querySelector('.tm-bot-row'); if (st) st.scrollIntoView({ block: 'start' }); const a = document.activeElement; if (a && a.blur) a.blur(); });
      await f.waitForTimeout(1200);
    },
  },
};
