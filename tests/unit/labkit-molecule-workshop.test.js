// Molecule Workshop (labkit/activities/molecule-workshop; docs/plans/science-and-math-lab.md) in real Chromium inside
// the production game frame: the home and its About panel, building by drag and by the side panel, the order boxes,
// double bonds, the 3D view, the challenges (Check, stars, progress) and lessons that lock a screen.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'molecule-workshop';
const centre = j => [j.x + j.w / 2, j.y + j.h / 2];

/** Selects an atom by tapping it on the bench, then adds hydrogens from the side panel until it has no bond free. */
async function fillH(g, a) {
  await g.click(a.x, a.y);
  for (let k = 0; k < 4; k++) {
    const m = await g.frame.evaluate(() => /bonds used: (\d) of (\d)/.exec(document.querySelector('.side').innerText));
    if (!m || +m[1] >= +m[2]) return;
    await g.frame.click('[data-k="addH"]');
    await g.click(a.x, a.y);
  }
}

test('home: the screens, Challenges and About (Topics, Sample learning goals)', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  assert.equal((await g.state()).view, 'home');
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['One molecule', 'Many molecules', 'Free build', 'Challenges', 'Topics', 'Sample learning goals', 'Isomers', 'Grades 5-8'])
    assert.ok(text.includes(s), s);
  assert.equal(await g.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true, 'no Home button on the home page');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('One molecule: drag atoms out of the jars into water, then drop it on its box', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="one"]');
  let d = await g.inst();
  const jar = e => d.jars.find(j => j.e === e);
  await g.drag(...centre(jar('O')), 400, 320);
  await g.drag(...centre(jar('H')), 450, 320);
  await g.drag(...centre(jar('H')), 350, 330);
  d = await g.inst();
  assert.deepEqual(d.made, ['water']);
  assert.equal(jar('H').n, 3);
  // water is bent on the bench, not straight
  const o = d.atoms.find(a => a.el === 'O'), hs = d.atoms.filter(a => a.el === 'H');
  let ang = Math.abs(Math.atan2(hs[0].y - o.y, hs[0].x - o.x) - Math.atan2(hs[1].y - o.y, hs[1].x - o.x)) * 180 / Math.PI;
  if (ang > 180) ang = 360 - ang;
  assert.ok(Math.abs(ang - 105) < 8, `H-O-H ${ang}`);
  const box = d.boxes.find(b => b.key === 'water');
  await g.drag(o.x, o.y, box.x + box.w / 2, box.y + box.h / 2);
  d = await g.inst();
  assert.equal(d.boxes.find(b => b.key === 'water').have, 1);
  assert.equal(d.atoms.length, 0);
  // the wrong box says which molecule it wants, and the molecule stays on the bench
  await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  d = await g.inst();
  const ox = d.boxes.find(b => b.key === 'oxygen');
  await g.drag(d.atoms[0].x, d.atoms[0].y, ox.x + ox.w / 2, ox.y + ox.h / 2);
  assert.match(await g.frame.evaluate(() => document.querySelector('.toast').textContent), /Oxygen/);
  d = await g.inst();
  assert.deepEqual(d.made, ['hydrogen']);
  // dropping it on the jars puts its atoms back
  await g.drag(d.atoms[0].x, d.atoms[0].y, ...centre(d.jars[0]));
  d = await g.inst();
  assert.equal(d.atoms.length, 0);
  assert.equal(d.jars.find(j => j.e === 'H').n, 3);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the side panel builds too: O₂ with a double bond, into its box; a kit with every box full', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="one"]');
  await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addO"]');
  let d = await g.inst();
  assert.deepEqual(d.made, []);
  // O-O with a single bond dropped on the O2 box: not "wrong box", but what is missing
  const ox = d.boxes.find(b => b.key === 'oxygen');
  await g.drag(d.atoms[0].x, d.atoms[0].y, ox.x + ox.w / 2, ox.y + ox.h / 2);
  assert.match(await g.frame.evaluate(() => document.querySelector('.toast').textContent), /Almost! These are the right atoms for Oxygen/);
  assert.equal((await g.inst()).boxes.find(b => b.key === 'oxygen').have, 0);
  await g.frame.click('[data-k^="cy"]');
  d = await g.inst();
  assert.deepEqual(d.made, ['oxygen']);
  assert.equal(d.bonds[0].order, 2);
  await g.frame.click('[data-k^="pb"]');
  await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  await g.frame.click('[data-k^="pb"]');
  await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  await g.frame.click('[data-k^="pb"]');
  d = await g.inst();
  assert.deepEqual(d.boxes.map(b => b.have), [1, 1, 1]);
  assert.match(await g.frame.evaluate(() => document.querySelector('.toast').textContent), /Every box is full/);
  await g.frame.click('[data-k="kn"]');
  d = await g.inst();
  assert.equal(d.kit, 1);
  assert.deepEqual(d.boxes.map(b => b.key), ['ammonia', 'nitrogen', 'hcl']);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('cutting: one bond cut by tap and by the side panel; a filled box gives its molecule back', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="one"]');
  // water by the side panel, into its box
  await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  let d = await g.inst();
  assert.deepEqual(d.made, ['water']);
  // Cut bonds on: a tap on one O-H bond leaves OH and a lone H, nothing else changes
  await g.frame.click('[data-k="cut"]');
  d = await g.inst();
  assert.equal(d.cutting, true);
  assert.equal(await g.frame.getAttribute('[data-k="cut"]', 'aria-pressed'), 'true');
  const b = d.bonds[0], A = d.atoms.find(a => a.id === b.a), B = d.atoms.find(a => a.id === b.b);
  await g.click((A.x + B.x) / 2, (A.y + B.y) / 2);
  d = await g.inst();
  assert.equal(d.bonds.length, 1);
  assert.equal(d.atoms.length, 3);
  await g.frame.click('[data-k="cut"]');
  assert.equal((await g.inst()).cutting, false);
  // bond it back by the side panel: select the lone H's piece, then put the O-H piece next to it
  const lone = d.atoms.find(a => a.el === 'H' && !d.bonds.some(x => x.a === a.id || x.b === a.id));
  const o = d.atoms.find(a => a.el === 'O');
  await g.drag(lone.x, lone.y, o.x + 40, o.y + 30);
  d = await g.inst();
  assert.deepEqual(d.made, ['water']);
  // the side panel's Cut beside a bond
  await g.click(o.x, o.y);
  await g.frame.click('[data-k^="ct"]');
  d = await g.inst();
  assert.equal(d.bonds.length, 1);
  assert.deepEqual(d.made, []);
  // into the box, and back out again: a tap on the box, then Take one out in the panel
  await g.frame.click('[data-k^="ct"]');
  for (const a of (await g.inst()).atoms) await g.drag(a.x, a.y, ...centre((await g.inst()).jars[0]));
  await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  await g.frame.click('[data-k^="pb"]');
  d = await g.inst();
  const box = d.boxes.find(x => x.key === 'water');
  assert.equal(box.have, 1);
  assert.equal(d.atoms.length, 0);
  await g.click(box.x + box.w / 2, box.y + box.h / 2);
  d = await g.inst();
  assert.equal(d.boxes.find(x => x.key === 'water').have, 0);
  assert.deepEqual(d.made, ['water']);
  await g.frame.click('[data-k^="pb"]');
  await g.frame.click('[data-k="bo2"]');
  d = await g.inst();
  assert.deepEqual(d.made, ['water']);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('hold to edit: hold a molecule for its wheel (copy, turn, flip, back in the jars with Undo); right-click and Enter open it too', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="free"]');
  await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  let d = await g.inst();
  assert.deepEqual(d.made, ['water']);
  const o = d.atoms.find(a => a.el === 'O'), s = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { x: r.left, y: r.top }; });
  // a hold: the wheel opens, nothing moved, and lifting the finger does not close it
  await g.p.mouse.move(s.x + o.x, s.y + o.y); await g.p.mouse.down(); await g.p.waitForTimeout(650); await g.p.mouse.up();
  const keys = await g.frame.$$eval('.lab-wheel .lab-wbtn', b => b.map(x => x.dataset.wk));
  assert.deepEqual(keys, ['view3d', 'copy', 'rotate', 'flip', 'apart', 'delete']);
  assert.equal(await g.frame.getAttribute('.lab-wheel', 'role'), 'menu');
  assert.deepEqual((await g.inst()).atoms, d.atoms);
  // Turn keeps the wheel open and keeps the molecule; Copy makes a second water and closes it
  await g.frame.click('.lab-wbtn[data-wk="rotate"]');
  assert.equal(await g.frame.$$eval('.lab-wheel', w => w.length), 1);
  const turned = await g.inst();
  assert.deepEqual(turned.made, ['water']);
  assert.notDeepEqual(turned.atoms.map(a => [a.x, a.y]), d.atoms.map(a => [a.x, a.y]));
  await g.frame.click('.lab-wbtn[data-wk="flip"]');
  await g.frame.click('.lab-wbtn[data-wk="copy"]');
  d = await g.inst();
  assert.deepEqual(d.made, ['water', 'water']);
  assert.equal(await g.frame.$$eval('.lab-wheel', w => w.length), 0);
  // a tap outside a wheel only closes it
  await g.p.mouse.click(s.x + o.x, s.y + o.y, { button: 'right' });
  assert.equal(await g.frame.$$eval('.lab-wheel', w => w.length), 1);
  await g.click(20, 200);
  assert.equal(await g.frame.$$eval('.lab-wheel', w => w.length), 0);
  assert.equal((await g.inst()).atoms.length, 6);
  // Back in the jars, then Undo
  await g.p.mouse.click(s.x + o.x, s.y + o.y, { button: 'right' });
  await g.frame.click('.lab-wbtn[data-wk="delete"]');
  d = await g.inst();
  assert.deepEqual(d.made, ['water']);
  await g.frame.click('.lab-undobtn');
  d = await g.inst();
  assert.deepEqual(d.made, ['water', 'water']);
  // the keyboard: Enter on the bench opens the selected molecule's wheel, focus on its first button; Escape closes it
  await g.frame.click('[data-k="ps0"]');
  await g.p.keyboard.press('Enter');
  assert.equal(await g.frame.evaluate(() => document.activeElement && document.activeElement.dataset.wk), 'view3d');
  await g.p.keyboard.press('Escape');
  assert.equal(await g.frame.$$eval('.lab-wheel', w => w.length), 0);
  assert.equal(await g.frame.evaluate(() => document.activeElement && document.activeElement.tagName), 'CANVAS');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('hold to edit in a kit: Copy needs atoms left in the jars; Put in box from the wheel', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="one"]');
  await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  let d = await g.inst();
  const o = d.atoms.find(a => a.el === 'O'), s = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { x: r.left, y: r.top }; });
  await g.p.mouse.click(s.x + o.x, s.y + o.y, { button: 'right' });
  const keys = await g.frame.$$eval('.lab-wheel .lab-wbtn', b => b.map(x => x.dataset.wk));
  assert.ok(keys.includes('box'), keys.join());
  const jarsBefore = d.jars.map(j => j.n);
  await g.frame.click('.lab-wbtn[data-wk="copy"]');
  d = await g.inst();
  if (d.made.length === 1) assert.match(await g.frame.innerText('.toast'), /Not enough atoms/);
  else assert.notDeepEqual(d.jars.map(j => j.n), jarsBefore);
  await g.p.mouse.click(s.x + o.x, s.y + o.y, { button: 'right' });
  await g.frame.click('.lab-wbtn[data-wk="box"]');
  d = await g.inst();
  assert.equal(d.boxes.find(x => x.key === 'water').have, 1);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the new kits: a benzene ring goes in and comes back out whole', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="one"]');
  for (let k = 0; k < 8; k++) await g.frame.click('[data-k="kn"]');
  let d = await g.inst();
  assert.equal(d.kit, 8);
  assert.deepEqual(d.boxes.map(b => b.key), ['benzene', 'hcl']);
  await g.frame.evaluate(() => window.__brbTest.labInst().debugFill(0));
  const box = (await g.inst()).boxes[0];
  await g.click(box.x + box.w / 2, box.y + box.h / 2);
  d = await g.inst();
  assert.deepEqual(d.made, ['benzene']);
  assert.equal(d.atoms.length, 12);
  assert.equal(d.bonds.reduce((n, b) => n + b.order, 0), 15, 'three double bonds and the ring closed');
  // no two atoms on top of each other
  for (const a of d.atoms) for (const b of d.atoms) if (a.id < b.id) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 12, `${a.el}${a.id} on ${b.el}${b.id}`);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the 3D view: shape and bond angle, closed with Escape; Free build keeps the molecules found', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { reduce: true });
  await g.frame.click('[data-screen="free"]');
  await g.frame.click('[data-k="addN"]');
  for (let k = 0; k < 3; k++) await g.frame.click('[data-k="addH"]');
  assert.deepEqual((await g.inst()).made, ['ammonia']);
  await g.frame.click('[data-k^="p3"]');
  const facts = await g.frame.evaluate(() => document.querySelector('[role=dialog]').innerText);
  assert.match(facts, /Ammonia in 3D/);
  assert.match(facts, /pyramid/);
  assert.match(facts, /107°/);
  assert.match(facts, /Lone pairs .*: 1/);
  await g.p.keyboard.press('Escape');
  assert.equal(await g.frame.evaluate(() => !!document.querySelector('[role=dialog]')), false);
  assert.match(await g.frame.evaluate(() => document.querySelector('.side').innerText), /Molecules found: 1 of \d{3}/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges: Check says what is missing, then stars, progress and the end card', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 3 } });
  assert.deepEqual(await g.state().then(s => [s.view, s.arg]), ['level', 2]);
  await g.frame.click('[data-k="addC"]'); await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addO"]');
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.evaluate(() => document.querySelector('.feedback').textContent), /bonds open/);
  // select the carbon and make each of its bonds double
  let d = await g.inst();
  const c = d.atoms.find(a => a.el === 'C');
  await g.click(c.x, c.y);
  for (const k of await g.frame.$$eval('[data-k^="cy"]', els => els.map(e => e.getAttribute('data-k')))) await g.frame.click(`[data-k="${k}"]`);
  d = await g.inst();
  assert.deepEqual(d.made, ['co2']);
  await g.frame.click('.side .btn-go');
  await g.until(() => !!document.querySelector('.done'));
  assert.equal((await g.state()).stars.co2, 2, 'one miss: two stars');
  const sent = (await g.msgs('brb:progress')).length + (await g.msgs('brb:gameover')).length + (await g.msgs('brb:game-over')).length;
  assert.ok(sent > 0, 'progress reported');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('challenges: the isomers want two different molecules', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 7 } });
  const ethanol = async () => {
    await g.frame.click('[data-k="addC"]'); await g.frame.click('[data-k="addC"]');
    let d = await g.inst();
    const c2 = d.atoms[d.atoms.length - 1];
    await g.click(c2.x, c2.y);
    await g.frame.click('[data-k="addO"]');
    d = await g.inst();
    for (const a of d.atoms.slice(-3)) await fillH(g, a);
  };
  await ethanol();
  await ethanol();
  assert.deepEqual((await g.inst()).made, ['ethanol', 'ethanol']);
  await g.frame.click('.side .btn-go');
  assert.match(await g.frame.evaluate(() => document.querySelector('.feedback').textContent), /same molecule/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('a lesson that locks a screen: no Home, no tabs; a phone has no sideways scroll', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG, { width: 390, height: 780, params: { chapter: 'many', lock: 1 } });
  assert.deepEqual(await g.state().then(s => [s.view, s.arg]), ['screen', 'many']);
  assert.equal(await g.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true);
  assert.equal(await g.frame.evaluate(() => document.querySelector('.lab-top .seg').hidden), true);
  assert.equal(await g.noSideScroll(), true);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});
