// Energy Workshop's card cover (loaded by scripts/covers.js): the Warm up bench with the pot of water boiling on plate 1
// (a metal block in it) and the stone and wood stacked on plate 2, thermometers on, so the card shows the bench as a
// student sees it. Playwright frame calls only.
export default {
  'energy-workshop': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="warm"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="warm"]');
      await f.waitForTimeout(600);
      await f.evaluate(() => {
        const i = window.__brbTest.labInst();
        i.move('water', 'plate0'); i.move('metal', 'pot:water'); i.move('stone', 'plate1'); i.move('wood', 'plate1');
        i.setPlate(0, 1); i.setPlate(1, 0.8); i.setTherm(0, 'water'); i.setTherm(1, 'wood'); i.setTherm(2, 'stone'); i.run(90);
        const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0);
      });
      await f.waitForTimeout(1500);
    },
  },
};
