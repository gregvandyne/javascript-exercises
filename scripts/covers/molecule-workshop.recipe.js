// Molecule Workshop's card cover (loaded by scripts/covers.js): One molecule with a kit's order boxes, one box filled
// (its tick) and two molecules on the bench, built (each taken back out of its box: the activity's own Take one out),
// so the card shows real molecules with their names and bonds. Playwright frame calls only.
export default {
  'molecule-workshop': {
    viewport: { width: 432, height: 576 },
    scale: 1.25,
    touch: true,
    async prep(f) {
      await f.waitForSelector('[data-screen="one"]', { timeout: 30000 });
      await f.evaluate(() => document.fonts.ready);
      await f.click('[data-screen="one"]');
      await f.waitForTimeout(600);
      // kit 7: ethyne, hydrogen cyanide and carbon dioxide (a triple bond, and two doubles)
      for (let i = 0; i < 6; i++) await f.click('[data-k="kn"]');
      for (const i of [0, 1, 2]) await f.evaluate(n => window.__brbTest.labInst().debugFill(n), i);
      const boxes = await f.evaluate(() => window.__brbTest.labInst().debug().boxes);
      for (const b of boxes.filter(x => x.key !== 'hcn')) {
        await f.locator('.stage canvas').click({ position: { x: b.x + b.w / 2, y: b.y + b.h / 2 } });
        await f.waitForTimeout(400);
      }
      await f.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0); });
      await f.waitForTimeout(1500);
    },
  },
};
