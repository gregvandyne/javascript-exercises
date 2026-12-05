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
  for (const s of ['One molecule', 'Many molecules', 'Free build', 'Challenges', 'Topics', 'Sample learning goals', 'Isomers', 'Name patterns', 'Grades 5-10'])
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
  assert.equal(jar('H').n, 1, 'the first atom kit had three hydrogens');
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
  // dropping it on the jars puts its atoms back, each in the kit it came from (the side panel took the second from kit 2)
  assert.deepEqual(d.trays.map(k => k.H), [0, 1, undefined]);
  await g.drag(d.atoms[0].x, d.atoms[0].y, ...centre(d.jars[0]));
  d = await g.inst();
  assert.equal(d.atoms.length, 0);
  assert.equal(d.jars.find(j => j.e === 'H').n, 1);
  assert.deepEqual(d.trays.map(k => k.H), [1, 2, undefined]);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the side panel builds too: O₂ with a double bond, into its box; a collection with every box full', { skip, timeout: 120_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="one"]');
  // the first collection: five boxes (CO₂ and N₂ filled here by the instance)
  assert.deepEqual((await g.inst()).boxes.map(b => b.key), ['water', 'oxygen', 'hydrogen', 'co2', 'nitrogen']);
  await g.frame.evaluate(() => { const i = window.__brbTest.labInst(); i.debugFill(3); i.debugFill(4); });
  // (the boxes grow to show Tap to take out: wait for the bench to lay them out again)
  await g.until(() => window.__brbTest.labInst().debug().boxes[0].h === 76);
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
  assert.deepEqual(d.boxes.map(b => b.have), [1, 1, 1, 1, 1]);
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
  await g.frame.click('[data-k="bo0"]');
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
  const jarsBefore = JSON.stringify(d.trays);
  await g.frame.click('.lab-wbtn[data-wk="copy"]');
  d = await g.inst();
  if (d.made.length === 1) assert.match(await g.frame.innerText('.toast'), /Not enough atoms/);
  else assert.notEqual(JSON.stringify(d.trays), jarsBefore);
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


// ------------------------------------------------------------------------------------------------ the parity work
const check = async g => { await g.frame.click('.side button:text-is("Check")'); return g.frame.evaluate(() => document.querySelector('.feedback').className + ' | ' + document.querySelector('.feedback').textContent); };
const quiz = g => g.frame.evaluate(() => window.__brbTest.labInst().quizState());

test('a collection’s atoms come in kits: arrows and dots on the bench, ‹ › in the side panel; the first collections are big', { skip, timeout: 120_000 }, async () => {
  for (const [width, height] of [[390, 844], [1366, 671]]) {
    const g = await open(SLUG, { width, height, params: { chapter: 'one' } });
    let d = await g.inst();
    assert.equal(d.trays.length, 3);
    assert.deepEqual(d.jars.map(j => j.e), ['H', 'O']);
    // the boxes all on the bench, none over another (two rows on a phone)
    const s = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
    for (const b of d.boxes) assert.ok(b.x >= 0 && b.x + b.w <= s.w + 1 && b.w >= 90, `${width}: box ${b.key} ${b.w}`);
    assert.equal(new Set(d.boxes.map(b => b.y)).size, width < 700 ? 2 : 1, 'rows of boxes');
    // the bench's › and a dot
    const nx = d.btns.find(b => b.k === 'trayNext');
    await g.click(nx.x + nx.w / 2, nx.y + nx.h / 2);
    d = await g.inst();
    assert.equal(d.tray, 1);
    const dot = d.btns.find(b => b.k === 'dot2');
    await g.click(dot.x + dot.w / 2, dot.y + dot.h / 2);
    d = await g.inst();
    assert.equal(d.tray, 2);
    assert.deepEqual(d.jars.map(j => j.e), ['C', 'O', 'N']);
    assert.match(await g.frame.evaluate(() => document.querySelector('.live').textContent), /Atom kit 3 of 3/);
    // the side panel's ‹ ›
    await g.frame.click('[data-k="tp"]');
    assert.equal((await g.inst()).tray, 1);
    assert.match(await g.frame.innerText('.side'), /Atom kit 2 of 3/);
    // a carbon dragged from kit 3 goes back to kit 3, whichever kit is on show
    await g.frame.click('[data-k="tn"]');
    d = await g.inst();
    const cj = d.jars.find(j => j.e === 'C');
    await g.drag(cj.x + cj.w / 2, cj.y + cj.h / 2, s.w / 2, (d.boxes[d.boxes.length - 1].y + d.boxes[d.boxes.length - 1].h + d.jars[0].y) / 2);
    d = await g.inst();
    assert.equal(d.trays[2].C, 0);
    await g.frame.click('[data-k="tp"]');
    await g.frame.click('[data-k="clear"]');
    d = await g.inst();
    assert.equal(d.trays[2].C, 1);
    assert.equal(d.trays[1].C, undefined);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
  const g = await open(SLUG, { params: { chapter: 'many' } });
  const d = await g.inst();
  assert.deepEqual(d.boxes.map(b => [b.key, b.need]), [['co2', 2], ['oxygen', 2], ['hydrogen', 4], ['ammonia', 2]]);
  assert.equal(d.trays.length, 3);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('every screen opens clean on a phone and a Chromebook; every atom fits (two rows of jars on a phone)', { skip, timeout: 150_000 }, async () => {
  for (const [width, height] of [[390, 844], [1366, 671]]) for (const sc of ['one', 'many', 'free']) {
    const g = await open(SLUG, { width, height, params: { chapter: sc } });
    const d = await g.inst(), s = await g.frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
    for (const j of d.jars) assert.ok(j.x >= 0 && j.x + j.w <= s.w + 1 && j.y + j.h <= s.h + 1 && j.w >= 40, `${sc} ${width}: jar ${j.e} on the bench`);
    if (sc === 'free') {
      assert.equal(d.jars.length, 14, 'every element');
      for (const e of ['B', 'Si', 'Se', 'As']) assert.ok(d.jars.some(j => j.e === e), e);
      assert.equal(new Set(d.jars.map(j => j.y)).size, width < 700 ? 2 : 1, 'rows of jars');
    }
    assert.equal(await g.noSideScroll(), true);
    assert.equal(await g.frame.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), true, `${sc} ${width}: no page scroll`);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
});

test('a finished molecule that fits an open box is pointed to; a full kit offers the next; kits never run out', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="one"]');
  await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  let d = await g.inst();
  assert.deepEqual(d.fits, ['water']);
  assert.match(await g.frame.evaluate(() => document.querySelector('.live').textContent), /fits an open box/);
  assert.match(await g.frame.innerText('.side'), /fits a box/);
  await g.frame.click('[data-k^="pb"]');
  // the on-bench Take apart button under the selected molecule
  await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  await g.until(() => window.__brbTest.labInst().debug().btns.some(b => b.k === 'apart'));
  d = await g.inst();
  assert.deepEqual(d.made, ['hydrogen']);
  const b = d.btns.find(x => x.k === 'apart');
  await g.click(b.x + b.w / 2, b.y + b.h / 2);
  d = await g.inst();
  assert.equal(d.bonds.length, 0, 'taken apart');
  // fill the rest by the instance's own boxes, then the bench's Next kit button
  await g.frame.evaluate(() => { const i = window.__brbTest.labInst(); for (let k = 0; k < 5; k++) i.debugFill(k); });
  await g.until(() => window.__brbTest.labInst().debug().btns.some(b => b.k === 'next'));
  d = await g.inst();
  assert.ok(await g.frame.$('[data-k="kx"]'), 'Next collection in the side panel');
  const nb = d.btns.find(x => x.k === 'next');
  await g.click(nb.x + nb.w / 2, nb.y + nb.h / 2);
  assert.equal((await g.inst()).kit, 1);
  // past the nine fixed kits: a new kit each time, the same for its number
  await g.frame.evaluate(() => window.__brbTest.labInst().setKit(9));
  const k9 = (await g.inst()).boxes.map(x => x.key);
  assert.match(await g.frame.innerText('.side'), /Collection 10 \(new\)/);
  await g.frame.click('[data-k="kn"]'); await g.frame.click('[data-k="kp"]');
  assert.deepEqual((await g.inst()).boxes.map(x => x.key), k9);
  await g.frame.click('[data-k="ks"]');
  assert.ok((await g.inst()).kit > 9, 'New kit');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Free build: atom sets, sulfur sharing four pairs (SO₂), Lewis dots, and the name patterns', { skip, timeout: 150_000 }, async () => {
  const g = await open(SLUG);
  await g.frame.click('[data-screen="free"]');
  await g.frame.click('.side .seg button:text-is("Fuels")');
  assert.deepEqual((await g.inst()).jars.map(j => j.e), ['C', 'H', 'O']);
  await g.frame.click('.side .seg button:text-is("All")');
  // SO2 from the side panel: S, O, O, then both bonds double
  await g.frame.click('[data-k="addS"]'); await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addO"]');
  let d = await g.inst();
  assert.deepEqual(d.made, []);
  const sAtom = d.atoms.find(a => a.el === 'S');
  await g.click(sAtom.x, sAtom.y);
  assert.match(await g.frame.innerText('.side'), /Sulfur can make 2, 4, 6 bonds/);
  for (const k of await g.frame.$$eval('[data-k^="cy"]', els => els.map(e => e.getAttribute('data-k')))) await g.frame.click(`[data-k="${k}"]`);
  d = await g.inst();
  assert.deepEqual(d.made, ['so2']);
  assert.match(await g.frame.innerText('.side'), /Lone pairs: 1/);
  // Lewis dots on and off
  await g.frame.click('[data-k="lewis"]');
  assert.equal((await g.inst()).lewis, true);
  await g.frame.click('[data-k="lewis"]');
  assert.equal((await g.inst()).lewis, false);
  // the 3D view names the shape
  await g.frame.click('[data-k^="p3"]');
  assert.match(await g.frame.innerText('[role=dialog]'), /bent/);
  await g.p.keyboard.press('Escape');
  // methane, ethane: the names view groups them and says what to find next
  await g.frame.click('[data-k="clear"]');
  await g.frame.click('[data-k="addC"]'); for (let k = 0; k < 4; k++) await g.frame.click('[data-k="addH"]');
  assert.deepEqual((await g.inst()).made, ['methane']);
  await g.frame.click('[data-k="names"]');
  const text = await g.frame.innerText('[role=dialog]');
  assert.match(text, /Alkanes: 1 of \d+ found/);
  assert.match(text, /Methane · CH₄ · 1 carbons/);
  assert.match(text, /Next to find: C₂H₆/);
  assert.match(text, /propane 3/);
  await g.p.keyboard.press('Escape');
  assert.equal(await g.frame.evaluate(() => !!document.querySelector('[role=dialog]')), false);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('the question challenges: a wrong or half-typed answer fails, the right one passes', { skip, timeout: 240_000 }, async () => {
  const lv = async n => open(SLUG, { width: 1366, height: 671, params: { chapter: 'challenge', level: n } });
  const done = g => g.until(() => !!document.querySelector('.done'));
  // write the formula from the picture (the keypad and the keyboard)
  let g = await lv(10), q = await quiz(g);
  assert.equal(q.kind, 'formula');
  const M = await import('../../labkit/models/molecules.js'), mol = M.LIBRARY.find(m => m.key === q.key);
  const parts = M.formulaParts(mol.formula);
  await g.frame.fill('[data-k="answer"]', parts.slice(0, -1).map(([e, n]) => e + (n > 1 ? n : '')).join('') || 'Xx');
  assert.match(await check(g), /no \|/);
  await g.frame.fill('[data-k="answer"]', '');
  for (const [e, n] of parts) { await g.frame.click(`[data-k="key${e}"]`); if (n > 1) for (const dgt of String(n)) await g.frame.click(`[data-k="key${dgt}"]`); }
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
  // pick the name
  g = await lv(11); q = await quiz(g);
  assert.ok(q.choices.length >= 3 && q.choices.includes(q.key));
  assert.match(await check(g), /Pick a name/);
  await g.frame.click(`[data-k="pick-${q.choices.find(k => k !== q.key)}"]`);
  assert.match(await check(g), /Not that one/);
  await g.frame.click(`[data-k="pick-${q.key}"]`);
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
  // count the atoms: one molecule's worth is caught
  g = await lv(12); q = await quiz(g);
  const per = M.countsOf(M.LIBRARY.find(m => m.key === q.key).formula)[q.el];
  await g.frame.fill('[data-k="answer"]', String(per));
  assert.match(await check(g), /big number in front/);
  await g.frame.fill('[data-k="answer"]', String(per * q.coef));
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
  // sort atoms and molecules
  g = await lv(13); q = await quiz(g);
  const label = { atom: 'Atom', element: 'Element molecule', compound: 'Compound' };
  const segs = (await g.frame.$$('.side .seg')).slice(-6);
  assert.equal(segs.length, 6);
  assert.match(await check(g), /Sort every card/);
  for (let k = 0; k < 6; k++) await segs[k].$(`button:text-is("${label[q.cards[k].is === 'atom' ? 'element' : q.cards[k].is]}")`).then(b => b.click());
  assert.match(await check(g), /not right yet/);
  for (let k = 0; k < 6; k++) await segs[k].$(`button:text-is("${label[q.cards[k].is]}")`).then(b => b.click());
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
  // lone pairs, with the Lewis dots drawn
  g = await lv(17); q = await quiz(g);
  await g.until(() => window.__brbTest.labInst().debug().atoms.length > 0);
  assert.equal((await g.inst()).lewis, true);
  const b = M.buildOf(q.key), want = M.lonePairs(b, b.atoms.find(a => a.el === q.el).id);
  await g.frame.fill('[data-k="answer"]', String(want + 1));
  assert.match(await check(g), /no \|/);
  await g.frame.fill('[data-k="answer"]', String(want));
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('the build challenges: the name pattern, filling kits, and sulfur and phosphorus with more bonds', { skip, timeout: 240_000 }, async () => {
  const lv = async n => open(SLUG, { params: { chapter: 'challenge', level: n } });
  const done = g => g.until(() => !!document.querySelector('.done'));
  const chain = async (g, n) => {
    await g.frame.click('[data-k="addC"]');
    for (let k = 1; k < n; k++) { const last = (await g.inst()).atoms.slice(-1)[0]; await pick(g, last.id); await g.frame.click('[data-k="addC"]'); }
    const d = await g.inst();
    for (const a of d.atoms) await fillById(g, a.id);
  };
  /** Selects atom id by the side panel (Next atom in it), then adds hydrogens until it has no bond open. */
  const pick = async (g, id) => { for (let k = 0; k < 40 && (await g.inst()).sel !== id; k++) await g.frame.click('[data-k="nextAtom"]'); };
  const fillById = async (g, id) => {
    for (let k = 0; k < 4; k++) {
      await pick(g, id);
      const m = await g.frame.evaluate(() => /bonds used: (\d) of (\d)/.exec(document.querySelector('.side').innerText));
      if (!m || +m[1] >= +m[2]) return;
      await g.frame.click('[data-k="addH"]');
    }
  };
  // butane: isobutane (three carbons on one) is caught, butane passes
  let g = await lv(14);
  await g.frame.click('[data-k="addC"]'); for (let k = 0; k < 3; k++) await g.frame.click('[data-k="addC"]');
  for (const a of (await g.inst()).atoms) await fillById(g, a.id);
  assert.deepEqual((await g.inst()).made, ['isobutane']);
  assert.match(await check(g), /a branch/);
  await g.frame.click('[data-k="clear"]');
  await chain(g, 4);
  assert.deepEqual((await g.inst()).made, ['butane']);
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
  // fill a kit (kit 3: methane, CO2, H2S) and a kit with coefficients (2H2O, 3H2)
  g = await lv(15);
  assert.match(await check(g), /Boxes still open: 3/);
  await g.frame.evaluate(() => { const i = window.__brbTest.labInst(); i.debugFill(0); i.debugFill(1); });
  assert.match(await check(g), /Boxes still open: 1/);
  await g.frame.click('[data-k="addS"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]');
  await g.frame.click('[data-k^="pb"]');
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
  g = await lv(16);
  assert.deepEqual((await g.inst()).boxes.map(b => [b.key, b.need]), [['water', 2], ['hydrogen', 3]]);
  await g.frame.evaluate(() => window.__brbTest.labInst().debugFill(1));
  for (let k = 0; k < 2; k++) { await g.frame.click('[data-k="addO"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k="addH"]'); await g.frame.click('[data-k^="pb"]'); }
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
  // PCl5: five chlorines on phosphorus (it stops at three without them all)
  g = await lv(19);
  await g.frame.click('[data-k="addP"]');
  for (let k = 0; k < 3; k++) await g.frame.click('[data-k="addCl"]');
  assert.deepEqual((await g.inst()).made, ['pcl3']);
  assert.match(await check(g), /no \|/);
  const p = (await g.inst()).atoms.find(a => a.el === 'P');
  await g.click(p.x, p.y);
  await g.frame.click('[data-k="addCl"]'); await g.click(p.x, p.y); await g.frame.click('[data-k="addCl"]');
  assert.deepEqual((await g.inst()).made, ['pcl5']);
  assert.match(await check(g), /ok \|/);
  await done(g); assert.deepEqual(g.errors, []); await g.ctx.close();
  // H2SO4 by the instance's bench API is in the model test; here SO2 shows its hint
  g = await lv(18);
  await g.frame.click('.side button:text-is("Hint")');
  assert.match(await g.frame.innerText('.feedback'), /double/);
  assert.deepEqual(g.errors, []); await g.ctx.close();
});

test('every build challenge: Check fails on an empty or wrong bench and passes with its molecules', { skip, timeout: 240_000 }, async () => {
  const want = { 1: ['water'], 2: ['ammonia'], 3: ['co2'], 4: ['water', 'water'], 5: ['hydrogen', 'hydrogen', 'hydrogen'], 6: ['ethyne'], 7: ['ethanol', 'ether'],
    8: ['co2', 'water', 'water'], 9: ['cyclopropane'], 14: ['butane'], 18: ['so2'], 19: ['pcl5'], 20: ['sulfuric'] };
  for (const [n, keys] of Object.entries(want)) {
    const g = await open(SLUG, { params: { chapter: 'challenge', level: +n } });
    assert.match(await check(g), /no \|/, `challenge ${n}: an empty bench fails`);
    if (keys.length > 1) {
      await g.frame.evaluate(k => window.__brbTest.labInst().debugPlace(k), keys[0]);
      assert.match(await check(g), /no \|/, `challenge ${n}: half done fails`);
      await g.frame.evaluate(() => window.__brbTest.labInst().setAtoms({}));
    }
    await g.frame.evaluate(() => window.__brbTest.labInst().setAtoms({}));
    for (const k of keys) await g.frame.evaluate(x => window.__brbTest.labInst().debugPlace(x), k);
    assert.match(await check(g), /ok \|/, `challenge ${n} passes`);
    await g.until(() => !!document.querySelector('.done'));
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }
});
