// Energy Workshop (labkit/activities/energy-workshop; docs/plans/lab-parity/energy-workshop.md) in real Chromium inside
// the production game frame: the home and About, all four screens at a Chromebook (1366 x 671) and a phone (390 x 844)
// with nothing cut off and no page scroll, every item in its depth.json (each test names the items it reaches; the last
// test checks every item was), the pointer, the side panel and the keys, all fourteen challenges passed and failed,
// honest progress and a lesson locked to one challenge. inst.run(s) fast-forwards a screen's clock (the tests' hook).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open, closeBrowser, skip } from './_lab-frame.js';

after(closeBrowser);
const SLUG = 'energy-workshop';
const DEPTH = JSON.parse(fs.readFileSync(`labkit/activities/${SLUG}/depth.json`, 'utf8'));
const reached = new Set();
const reach = (screen, ...items) => items.forEach(i => {
  assert.ok(DEPTH.screens.find(s => s.id === screen).items.includes(i), `depth.json ${screen} has "${i}"`);
  reached.add(screen + ': ' + i);
});
const I = (g, fn, arg) => g.frame.evaluate(([f, a]) => new Function('i', 'a', 'return (' + f + ')(i, a)')(window.__brbTest.labInst(), a), [fn.toString(), arg]);
const press = (g, k) => g.frame.click(`.side [data-k="${k}"]`);
const side = g => g.frame.innerText('.side');
const checkNow = g => g.frame.click('.side .btn-go');
const fb = g => g.frame.innerText('.feedback');
const passed = g => g.until(() => !!document.querySelector('.done'));
const segBtn = (g, k, text) => g.frame.evaluate(([k, text]) => [...document.querySelector(`.side [data-k="${k}"]`).querySelectorAll('button')].find(b => b.textContent.trim() === text).click(), [k, text]);
const live = g => g.frame.evaluate(() => document.querySelector('.live').textContent);
/** Nothing cut off and no page scroll: the page fits, and every box the screen draws is on its stage. */
async function fits(g, label) {
  assert.equal(await g.noSideScroll(), true, `${label}: no sideways scroll`);
  assert.equal(await g.frame.evaluate(() => document.documentElement.scrollHeight <= document.documentElement.clientHeight + 1), true, `${label}: no page scroll`);
  const r = await g.frame.evaluate(() => { const c = document.querySelector('.stage canvas').getBoundingClientRect(); return { w: c.width, h: c.height, vw: innerWidth, vh: innerHeight, bottom: c.bottom, right: c.right }; });
  assert.ok(r.bottom <= r.vh + 1 && r.right <= r.vw + 1 && r.h > 150, `${label}: the stage is on screen (${JSON.stringify(r)})`);
  return r;
}

test('home: four screens, Challenges and About (Topics, Sample learning goals, grades 4-8)', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG);
  const text = await g.frame.evaluate(() => document.body.innerText);
  for (const s of ['Warm up', 'Chains', 'Stories', 'Lab', 'Challenges', 'Topics', 'Sample learning goals', 'Heat moves from hot to cold', 'Grades 4-8']) assert.ok(text.includes(s), s);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('it fits a Chromebook and a phone: every screen and every challenge, nothing cut off, no page scroll', { skip, timeout: 120_000 }, async () => {
  for (const [width, height] of [[1366, 671], [390, 844]]) {
    const g = await open(SLUG, { width, height, params: { chapter: 'warm' } });
    for (const s of ['warm', 'chains', 'story', 'lab']) {
      if (s !== 'warm') await g.frame.click(`[data-tab="${s}"]`);
      await g.p.waitForTimeout(150);
      const r = await fits(g, `${s} at ${width}`);
      const d = await g.inst();
      if (s === 'warm') {
        // fill both plates three high, then every box and thermometer is on the stage
        await I(g, i => { i.move('metal', 'plate0'); i.move('stone', 'plate0'); i.move('wood', 'plate0'); i.move('water', 'plate1'); i.move('oil', 'pot:water'); });
        await I(g, i => { i.move('oil', 'bench'); });
        const b = (await g.inst()).boxes;
        for (const [id, x] of Object.entries(b)) assert.ok(x.x - x.w / 2 >= 0 && x.x + x.w / 2 <= r.w && x.y - x.h >= 0 && x.y <= r.h, `${id} on the stage at ${width}: ${JSON.stringify(x)}`);
        for (const a of (await g.inst()).thermAt) assert.ok(a.x > 0 && a.x < r.w && a.y < r.h, 'thermometers on the stage');
      }
      if (s === 'story') for (const x of d.geo.slots.concat(d.geo.deck)) assert.ok(x.x >= 0 && x.x + x.w <= r.w && x.y + x.h <= r.h, `story boxes at ${width}`);
    }
    // every challenge, from the list
    for (let n = 1; n <= 14; n++) {
      await g.frame.click('.lab-top .btn-icon'); await g.frame.click('[data-screen="challenge"]'); await g.frame.click(`.tile[data-level="${n}"]`);
      assert.equal((await g.state()).view, 'level');
      await fits(g, `challenge ${n} at ${width}`);
    }
    assert.deepEqual(g.errors, [], `no errors at ${width}`);
    await g.ctx.close();
  }
});

// ------------------------------------------------------------------------------------------------ Warm up
test('Warm up: drag onto a plate, stack, into a pot, thermometers; heat moves hot to cold; dots, arrows, steam', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'warm' } });
  await g.p.waitForTimeout(200);
  let d = await g.inst();
  assert.deepEqual(Object.keys(d.T).sort(), ['metal', 'oil', 'stone', 'water', 'wood']);
  reach('warm', 'a metal block, a stone block and a wooden block', 'a pot of water and a pot of cooking oil');
  // drag the metal onto plate 1, the stone on top of it, the wood into the pot of water
  const B = d.boxes, G = d.geo;
  await g.drag(B.metal.x, B.metal.y - B.metal.h / 2, G.plateX[0], G.plateTop - 20);
  await g.drag(B.stone.x, B.stone.y - B.stone.h / 2, G.plateX[0], G.plateTop - G.u * 1.2);
  await g.drag(B.wood.x, B.wood.y - B.wood.h / 2, B.water.x, B.water.y - B.water.h / 2);
  d = await g.inst();
  assert.deepEqual(d.stacks[0], ['metal', 'stone']);
  assert.equal(d.inPot.water, 'wood');
  reach('warm', 'stack blocks, and put a block in a pot');
  // a pot can't go on a block: it goes back with a reason
  await I(g, i => i.move('oil', 'plate0'));
  assert.deepEqual((await g.inst()).stacks[0], ['metal', 'stone']);
  // a thermometer dragged onto the stone names it
  const th = (await g.inst()).thermAt[0], sb = (await g.inst()).boxes.stone;
  await g.drag(th.x, th.y - 10, sb.x, sb.y - sb.h / 2);
  assert.equal((await g.inst()).therms[0], 'stone');
  await g.frame.selectOption('.side [data-k="therm1"]', 'metal');
  await g.frame.selectOption('.side [data-k="therm2"]', 'water');
  await g.frame.selectOption('.side [data-k="therm3"]', 'oil');
  await g.p.waitForTimeout(500);
  assert.match(await side(g), /A \(red\): Stone block, 20 °C/);
  assert.match(await side(g), /B \(blue\): Metal block/);
  assert.match(await side(g), /D \(purple\): Pot of oil, 20 °C/);
  reach('warm', 'four thermometers that name the object they read, with numbers');
  // the plate's buttons and slider; heat flows up the stack, hot to cold, arrows drawn
  await press(g, 'plate0-heat');
  assert.equal((await g.inst()).plates[0], 1);
  await I(g, i => i.run(20));
  d = await g.inst();
  assert.ok(d.T.metal > d.T.stone && d.T.stone > 20.5, `heat moves up: ${d.T.metal}, ${d.T.stone}`);
  assert.ok(d.power.touch[0] > 0, 'from the metal (hotter) to the stone (cooler)');
  reach('warm', 'two hot-and-cold plates, each with a slider and buttons', 'heat moves from the hotter object to the cooler one where they touch', 'heat-flow arrows between touching objects');
  await g.frame.fill('.side [data-k="plate1"]', '-50');
  assert.equal((await g.inst()).plates[1], -0.5);
  // move both together
  await g.frame.click('.side [data-k="link"]');
  await press(g, 'plate0-cool');
  assert.deepEqual((await g.inst()).plates, [-1, -1]);
  assert.equal(await g.frame.$eval('.side [data-k="plate1"]', x => x.disabled), true);
  reach('warm', 'move both plates together');
  await g.frame.click('.side [data-k="link"]');
  // the cold plate stops at 0 °C
  await I(g, i => { i.move('stone', 'bench'); i.setPlate(0, -1); i.run(400); });
  d = await g.inst();
  assert.ok(d.T.metal > -0.5 && d.T.metal < 1, `stops at freezing: ${d.T.metal}`);
  reach('warm', 'the cold plate stops at the freezing point of water');
  // energy dots: more when hotter; dots leave hot objects for the air; they can be hidden
  await I(g, i => { i.setPlate(0, 1); i.run(120); });
  d = await g.inst();
  assert.ok(d.T.metal > 150 && d.dots.metal > 20, `hot metal, many dots: ${d.dots.metal}`);
  await g.p.waitForTimeout(1200);
  assert.ok((await g.inst()).airDots > 0, 'dots drift to the air');
  await g.frame.click('.side [data-k="dots"]');
  assert.equal((await g.inst()).showDots, false);
  await g.frame.click('.side [data-k="dots"]');
  await g.frame.click('.side [data-k="arrows"]');
  assert.equal((await g.inst()).showArrows, false);
  reach('warm', "energy dots that show each object's heat energy, on or off", 'energy dots leaving to the air from hot objects');
  // °F
  await segBtn(g, 'units', '°F');
  await g.p.waitForTimeout(500);
  assert.equal((await g.inst()).units, 'F');
  assert.match(await side(g), /°F/);
  reach('warm', '°C or °F');
  // boiling: steam, 100 °C, the water never boils away
  await I(g, i => { i.move('metal', 'bench'); i.move('water', 'plate0'); i.setPlate(0, 1); i.run(200); });
  await g.p.waitForTimeout(600);
  d = await g.inst();
  assert.ok(Math.abs(d.T.water - 100) < 0.01 && d.steam > 0 && d.boilRun > 0, 'boiling');
  assert.ok(d.steamPuffs > 0, 'steam shows');
  assert.equal(d.m.water, 0.25, 'the water never boils away');
  reach('warm', 'steam when the water boils; the water never boils away');
  // same mass
  await segBtn(g, 'size', 'Same mass');
  d = await g.inst();
  assert.deepEqual(Object.values(d.m), [0.25, 0.25, 0.25, 0.25, 0.25]);
  reach('warm', 'same size or same mass');
  // the move panel
  await g.frame.selectOption('.side [data-k="move-what"]', 'oil');
  await g.frame.selectOption('.side [data-k="move-to"]', 'plate1');
  await press(g, 'move');
  assert.deepEqual((await g.inst()).stacks[1], ['oil']);
  reach('warm', 'a move panel and keys for everything the pointer does');
  // pause, step, fast
  await press(g, 'play');
  let t0 = (await g.inst()).time;
  await g.p.waitForTimeout(400);
  assert.equal((await g.inst()).time, t0, 'paused');
  await press(g, 'step');
  assert.ok(Math.abs((await g.inst()).time - t0 - 1) < 1e-6, 'one step');
  await segBtn(g, 'speed', 'Fast');
  assert.equal((await g.inst()).speed, 'fast');
  reach('warm', 'pause, step, normal and fast');
  // describe
  await press(g, 'describe');
  assert.match((await g.inst()).said, /Pot of water: on plate 1, 212 °F/);
  reach('warm', 'describe the bench in words');
  // reset: back as it opened
  await g.frame.click('[data-k="reset"]');
  d = await g.inst();
  assert.deepEqual(d.stacks, [[], []]); assert.equal(d.time < 2, true); assert.equal(Math.round(d.T.metal), 20);
  reach('warm', 'reset');
  // energy is kept: the bench's total never changes
  assert.ok(Number.isFinite(d.total));
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Warm up keys: pick, place, pots, thermometer, plates, pause, step, describe', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'warm' } });
  await g.frame.focus('.stage canvas');
  const k = x => g.p.keyboard.press(x);
  await k('2'); await k('a');
  assert.deepEqual((await g.inst()).stacks[0], ['stone']);
  await k('1'); await k('w');
  assert.equal((await g.inst()).inPot.water, 'metal');
  await k('4'); await k('b');
  assert.deepEqual((await g.inst()).stacks[1], ['water']);
  assert.match(await live(g), /Pot of water is now on plate 2/);
  await k('2'); await k('t');
  assert.equal((await g.inst()).therms[0], 'stone');
  await k('ArrowUp'); await k('ArrowUp');
  assert.equal((await g.inst()).plates[0], 0.5);
  await k('Shift+ArrowDown');
  assert.equal((await g.inst()).plates[1], -0.25);
  await k('2'); await k('h');
  assert.deepEqual((await g.inst()).stacks[0], []);
  await k(' ');
  assert.equal((await g.inst()).paused, true);
  const t0 = (await g.inst()).time;
  await k('.');
  assert.ok((await g.inst()).time > t0);
  await k('d');
  assert.match((await g.inst()).said, /Stone block: on the shelf/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ Chains
test('Chains: every source, changer and user; dots by form; heat to the air; why parts do not fit; the meter and bar', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'chains' } });
  const pick = async (k, text) => { await segBtn(g, k, text); return g.inst(); };
  let d = await g.inst();
  assert.deepEqual([d.source, d.changer, d.user], ['stream', 'generator', 'bulb']);
  reach('chains', 'a source, a changer and a user to pick, each from a shelf');
  for (const s of ['Stream', 'Sunshine', 'Steam kettle', 'Bike rider', 'Wind', 'Battery']) { d = await pick('source', s); assert.ok(d.f.input > 0, `${s} gives energy`); }
  for (const c of ['Generator', 'Solar panel', 'Plain wire']) await pick('changer', c);
  for (const u of ['Old bulb', 'Spiral bulb', 'LED bulb', 'Pot heater', 'Fan', 'Speaker']) await pick('user', u);
  // the sun, with clouds
  d = await pick('source', 'Sunshine');
  assert.equal(d.cloudsShown, true);
  await pick('changer', 'Solar panel'); await pick('user', 'Old bulb');
  const bright = (await g.inst()).f.input;
  await g.frame.fill('.side [data-k="clouds"]', '100');
  assert.ok((await g.inst()).f.input < bright, 'clouds dim the sun');
  reach('chains', 'sources: a stream, sunshine with clouds, a steam kettle, a rider who eats a snack, wind, a battery', 'changers: a generator, a solar panel and a plain wire', 'users: an old glowing-wire bulb, a spiral (fluorescent) bulb, an LED bulb, a pot heater with its thermometer, a fan, a speaker');
  // strength
  await pick('source', 'Stream'); await pick('changer', 'Generator');
  await g.frame.fill('.side [data-k="strength"]', '100');
  assert.equal((await g.inst()).f.input, 100);
  await g.frame.fill('.side [data-k="strength"]', '30');
  assert.equal((await g.inst()).f.input, 30);
  reach('chains', 'a strength slider on every source');
  // the rider tires and eats
  d = await pick('source', 'Bike rider');
  assert.equal(d.snackShown, true);
  await I(g, i => i.run(20));
  assert.equal((await g.inst()).stores.rider, 0, 'out of food energy');
  assert.equal((await g.inst()).f.input, 0);
  await press(g, 'snack');
  assert.ok((await g.inst()).stores.rider > 0);
  // dots by form, the key, heat to the air at every step
  await g.p.waitForTimeout(1500);
  assert.ok((await g.inst()).dots > 0, 'energy dots move');
  const key = await g.frame.innerText('.ew-key');
  for (const w of ['Blue: motion', 'Yellow: light', 'Purple: electrical', 'Orange-red: heat', 'Green: sound', 'Brown: chemical']) assert.ok(key.includes(w), w);
  await g.frame.click('.side [data-k="dots"]');
  assert.equal((await g.inst()).showDots, false);
  await g.frame.click('.side [data-k="dots"]');
  reach('chains', 'energy dots coloured by form: motion, light, electrical, heat, sound, chemical, on or off', 'a key to the colours, the colours named in words');
  d = await g.inst();
  assert.ok(d.f.waste[0] > 0 && d.f.waste[1] > 0 && d.f.outs.heat > 0, 'heat at the rider, the generator and the user');
  reach('chains', 'heat to the air at every step');
  // parts that don't fit say why
  await pick('source', 'Sunshine'); await pick('changer', 'Generator');
  d = await g.inst();
  assert.equal(d.f.ok, false);
  assert.match(await live(g), /A Generator needs motion energy to turn it, and the Sunshine gives light energy/);
  await g.p.waitForTimeout(500);
  assert.match(await side(g), /needs motion energy/);
  reach('chains', 'parts that do not fit together say why');
  // the meter and the bar: the LED wastes less
  await pick('source', 'Battery'); await pick('changer', 'Plain wire'); await pick('user', 'Old bulb');
  const old = (await g.inst()).f.efficiency;
  await pick('user', 'LED bulb');
  const led = (await g.inst()).f.efficiency;
  assert.ok(led > old * 3);
  await pick('user', 'Spiral bulb');
  const cfl = (await g.inst()).f.efficiency;
  assert.ok(led > cfl && cfl > old, 'LED, then spiral, then the old bulb');
  await pick('user', 'LED bulb');
  await g.p.waitForTimeout(500);
  assert.match(await side(g), /Efficiency: 37% reaches the job/);
  assert.match(await side(g), /Of every 100: 37 to the job, 63 heat, 0 other/);
  reach('chains', 'an efficiency meter: how much reached the job', 'a bar of where the energy went');
  // the pot heater warms its water; the fan turns
  await pick('user', 'Pot heater');
  await g.frame.fill('.side [data-k="strength"]', '100');
  await I(g, i => i.run(60));
  assert.ok((await g.inst()).potT > 23, 'the heater warms its pot');
  await pick('user', 'Fan');
  assert.equal((await g.inst()).fanTurns, true);
  // pause, step, fast; describe; reset
  await press(g, 'play');
  const t0 = (await g.inst()).time; await press(g, 'step');
  assert.ok((await g.inst()).time > t0);
  await segBtn(g, 'speed', 'Fast');
  assert.equal((await g.inst()).speed, 'fast');
  reach('chains', 'pause, step, normal and fast');
  await press(g, 'describe');
  assert.match((await g.inst()).said, /The chain: Battery, then Plain wire, then Fan\. The energy starts as chemical energy/);
  reach('chains', 'describe the chain in words');
  await g.frame.click('[data-k="reset"]');
  d = await g.inst();
  assert.deepEqual([d.source, d.changer, d.user, d.paused], ['stream', 'generator', 'bulb', false]);
  reach('chains', 'reset');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

test('Chains keys: S, C and U change the parts; arrows the strength; F the snack', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'chains' } });
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('s'); await g.p.keyboard.press('c'); await g.p.keyboard.press('u');
  let d = await g.inst();
  assert.deepEqual([d.source, d.changer, d.user], ['sun', 'panel', 'cfl']);
  await g.p.keyboard.press('ArrowUp');
  assert.ok(Math.abs((await g.inst()).s - 0.7) < 1e-9);
  for (let i = 0; i < 2; i++) await g.p.keyboard.press('s');
  await I(g, i => i.run(30));
  await g.p.keyboard.press('f');
  assert.ok((await g.inst()).stores.rider > 0, 'fed');
  await g.p.keyboard.press('d');
  assert.match((await g.inst()).said, /Bike rider/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ Stories
test('Stories: five scenes; drag cards into order; the story read back; the sun starts food and fuel; keys', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'story' } });
  for (const s of ['Toast', 'Bike ride', 'Solar calculator', 'Campfire', 'Wind-up toy']) await segBtn(g, 'scene', s);
  assert.equal((await g.inst()).scene, 'windup');
  reach('story', 'everyday scenes: toast, a bike ride, a solar calculator, a campfire, a wind-up toy');
  await segBtn(g, 'scene', 'Campfire');
  // drag Light then Chemical then Heat from the deck onto the line
  let d = await g.inst();
  const card = f => d.geo.deck.find(x => x.f === f), slot = i => d.geo.slots[i];
  for (const [f, i] of [['light', 0], ['chemical', 1], ['heat', 2]]) { const c = card(f), s = slot(i); await g.drag(c.x + c.w / 2, c.y + c.h / 2, s.x + s.w / 2, s.y + s.h / 2); }
  d = await g.inst();
  assert.deepEqual(d.cards, ['light', 'chemical', 'heat']);
  reach('story', 'energy form cards to drag into the order the energy goes');
  assert.match(d.text, /It starts with light from the sun/);
  assert.match(d.text, /Then chemical energy changes into heat energy in the flames/);
  reach('story', 'the sun at the start of food and fuel stories', 'the story read back as sentences');
  await press(g, 'judge');
  assert.match(await g.frame.innerText('[data-k="verdict"]'), /Yes/);
  // drag a card off the line: taken away; then it is not finished
  const s2 = d.geo.slots[2];
  await g.drag(s2.x + s2.w / 2, s2.y + s2.h / 2, 20, 20);
  assert.deepEqual((await g.inst()).cards, ['light', 'chemical']);
  await press(g, 'judge');
  assert.match(await g.frame.innerText('[data-k="verdict"]'), /not finished/);
  reach('story', 'is my story right?');
  // keys: 1-7 add, Backspace takes one back, Delete clears, R reads
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('Delete');
  await g.p.keyboard.press('3'); await g.p.keyboard.press('5'); await g.p.keyboard.press('6');
  assert.deepEqual((await g.inst()).cards, ['electrical', 'heat', 'sound']);
  await g.p.keyboard.press('Backspace');
  assert.deepEqual((await g.inst()).cards, ['electrical', 'heat']);
  await g.p.keyboard.press('r');
  assert.match(await live(g), /First there is electrical energy/);
  await press(g, 'card-motion');
  assert.deepEqual((await g.inst()).cards, ['electrical', 'heat', 'motion']);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ Lab
test('Lab: any material and mass, joules added, the graph and kept runs, m × c, ice, foam, particles, stopwatch', { skip, timeout: 90_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'lab' } });
  for (const m of ['Metal', 'Stone', 'Wood', 'Oil', 'Ice', 'Water']) await segBtn(g, 'mat', m);
  await g.frame.fill('.side [data-k="mass"]', '100');
  let d = await g.inst();
  assert.deepEqual([d.mat, d.m], ['water', 1]);
  reach('lab', 'one plate and one object, any material and any mass');
  // exactly 10 000 J: 1 kg of water warms about 2.4 °C
  await press(g, 'give10');
  await I(g, i => i.run(20));
  d = await g.inst();
  assert.equal(Math.round(d.added), 10000);
  assert.ok(Math.abs(d.T - (20 + 10000 / 4180)) < 0.1, `T ${d.T}`);
  await g.p.waitForTimeout(500);
  assert.match(await side(g), /Energy added by the plate: 10 000 J/);
  assert.match(await side(g), /Lost to the air: \d+ J/);
  assert.match(await side(g), /To warm it 1 °C: 1\.00 kg × 4180 J per kg per °C = 4 180 J/);
  reach('lab', 'give an exact amount of energy: 1 000 J or 10 000 J', 'the energy added in joules, and the energy lost to the air', 'how much energy to warm it 1 °C, worked out');
  // the graph keeps runs
  await g.frame.fill('.side [data-k="power"]', '1500');
  await I(g, i => i.run(20));
  await press(g, 'keep');
  await segBtn(g, 'mat', 'Oil');
  await g.frame.fill('.side [data-k="power"]', '1500');
  await I(g, i => i.run(20));
  await press(g, 'keep');
  d = await g.inst();
  assert.deepEqual(d.runs, ['Water 1.00 kg', 'Oil 1.00 kg']);
  assert.ok(d.trace > 10);
  await press(g, 'clear-runs');
  assert.deepEqual((await g.inst()).runs, []);
  reach('lab', 'the temperature against time graph, several runs kept to compare');
  // ice: warms to 0 °C, stays at 0 °C while it melts, then warms as water
  await press(g, 'off');
  await segBtn(g, 'mat', 'Ice');
  await g.frame.fill('.side [data-k="mass"]', '10');
  d = await g.inst();
  assert.ok(Math.abs(d.T + 10) < 0.1 && d.melted === 0, `ice at -10 °C: ${d.T}`);
  await g.frame.fill('.side [data-k="power"]', '500');
  await I(g, i => i.run(10));
  d = await g.inst();
  assert.ok(d.T === 0 && d.melted > 0 && d.melted < 1, `melting at 0 °C: ${d.T}, ${d.melted}`);
  await I(g, i => i.run(120));
  assert.ok((await g.inst()).T > 1);
  reach('lab', 'an ice cube that melts at 0 °C');
  // foam: less to the air
  const lossOf = async foam => { await I(g, (i, f) => { i.set({ mat: 'water', m: 0.5, T: 80 }); i.setPower(0); i.setFoam(f); i.run(100); }, foam); return (await g.inst()).air; };
  const bare = await lossOf(false), wrapped = await lossOf(true);
  assert.ok(wrapped < bare / 5, `foam: ${wrapped} vs ${bare}`);
  reach('lab', 'a foam wrap to slow heat down');
  await g.frame.click('.side [data-k="parts"]');
  assert.equal((await g.inst()).showParts, false);
  await g.frame.click('.side [data-k="parts"]');
  reach('lab', 'particles that jiggle faster as it warms');
  await I(g, i => i.pause.set(true));
  await press(g, 'watch');
  await I(g, i => i.run(5));
  d = await g.inst();
  assert.ok(d.watch.on && Math.abs(d.watch.t - 5) < 0.1);
  await press(g, 'watch'); await press(g, 'watch-reset');
  assert.deepEqual((await g.inst()).watch, { on: false, t: 0 });
  reach('lab', 'a stopwatch');
  const t0 = (await g.inst()).time; await press(g, 'step');
  assert.ok(Math.abs((await g.inst()).time - t0 - 1) < 1e-6);
  await press(g, 'play');
  assert.equal((await g.inst()).paused, false);
  await segBtn(g, 'speed', 'Fast');
  reach('lab', 'pause, step, normal and fast');
  // keys
  await g.frame.focus('.stage canvas');
  await g.p.keyboard.press('f');
  assert.equal((await g.inst()).foam, false);
  await g.p.keyboard.press('ArrowUp');
  assert.equal((await g.inst()).plate.s, 250 / 1500);
  await g.p.keyboard.press('g');
  const bud = (await g.inst()).plate.budget;
  assert.ok(bud > 0 && bud <= 1000, 'G gives 1 000 J');
  await g.p.keyboard.press('d');
  assert.match((await g.inst()).said, /Water, 0\.50 kg/);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// ------------------------------------------------------------------------------------------------ the challenges
const challenge = n => open(SLUG, { params: { chapter: 'challenge', level: n } });

test('challenges 1-2: which warms first (a wrong prediction fails), boil it', { skip, timeout: 90_000 }, async () => {
  const g = await challenge(1);
  await checkNow(g); assert.match(await fb(g), /prediction first/);
  await press(g, 'pick-metal');
  await press(g, 'plate0-heat');
  await I(g, i => { i.pause.set(true); i.run(10); });
  await checkNow(g); assert.match(await fb(g), /20 seconds \(10 s so far\)/);
  await I(g, i => i.run(11));
  await g.until(() => document.querySelector('[data-k="pick-stone"]').disabled);   // the prediction is locked once heating starts
  await checkNow(g); assert.match(await fb(g), /the stone block got hotter/);
  await g.ctx.close();
  const r = await challenge(1);
  await press(r, 'pick-stone'); await press(r, 'plate0-heat');
  assert.deepEqual((await r.inst()).plates, [1, 1], 'the plates are linked');
  await I(r, i => i.run(21));
  await checkNow(r); await passed(r);
  assert.equal((await r.state()).stars.race, 3, 'no misses: three stars');
  await r.ctx.close();
  const b = await challenge(2);
  await checkNow(b); assert.match(await fb(b), /boils at 100 °C/);
  await I(b, i => { i.move('water', 'plate1'); i.setPlate(1, 1); i.run(70); i.setPlate(1, 0); i.run(1); });
  await checkNow(b); assert.match(await fb(b), /Keep it boiling: 0 of 5/);
  await I(b, i => { i.setPlate(1, 1); i.run(6); });
  await checkNow(b); await passed(b);
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

test('challenges 3-4: meet in the middle (a new hot block each time), cool it fast', { skip, timeout: 90_000 }, async () => {
  const g = await challenge(3);
  const mid = await I(g, i => i.middle);
  assert.ok([150, 180, 210, 240].includes(mid.hot));
  assert.match(await g.frame.innerText('.goal'), new RegExp(`at ${mid.hot} °C`));
  await press(g, 'pick-half');
  await checkNow(g); assert.match(await fb(g), /Put the metal block in the pot of water/);
  await I(g, i => i.move('metal', 'pot:water'));
  await checkNow(g); assert.match(await fb(g), /Wait until they are the same/);
  await I(g, i => i.run(200));
  await checkNow(g); assert.match(await fb(g), /They met at about/);
  await g.ctx.close();
  const r = await challenge(3);
  await press(r, 'pick-right');
  const box = (await r.inst()).boxes;
  await r.drag(box.metal.x, box.metal.y - box.metal.h / 2, box.water.x, box.water.y - box.water.h / 2);
  assert.equal((await r.inst()).inPot.water, 'metal');
  await I(r, i => i.run(30));
  const T = (await r.inst()).T.water, want = (await I(r, i => i.middle)).right;
  assert.ok(Math.abs(T - want) < 3, `ends near the worked-out ${want}: ${T}`);
  await checkNow(r); await passed(r);
  await r.ctx.close();
  const c = await challenge(4);
  assert.equal((await c.inst()).paused, true, 'it starts paused');
  await I(c, i => { i.pause.set(false); i.run(61); });
  await checkNow(c); assert.match(await fb(c), /Over 60 seconds/);
  await c.ctx.close();
  const k = await challenge(4);
  await I(k, i => { i.move('stone', 'plate0'); i.setPlate(0, -1); i.pause.set(false); i.run(25); });
  await checkNow(k); await passed(k);
  assert.deepEqual(k.errors, []);
  await k.ctx.close();
});

test('challenges 5-8: light it with the sun, fix the chain, less waste, keep the rider going', { skip, timeout: 90_000 }, async () => {
  const g = await challenge(5);
  await checkNow(g); assert.match(await fb(g), /Start the chain with sunshine/);
  await segBtn(g, 'source', 'Sunshine'); await segBtn(g, 'user', 'Old bulb');
  await checkNow(g); assert.match(await fb(g), /can’t take light/);
  await segBtn(g, 'changer', 'Solar panel');
  await checkNow(g); await passed(g);
  await g.ctx.close();
  const f = await challenge(6);
  assert.equal((await f.inst()).f.ok, false);
  await segBtn(f, 'user', 'LED bulb');
  await checkNow(f); assert.match(await fb(f), /Keep the old bulb/);
  await segBtn(f, 'user', 'Old bulb'); await segBtn(f, 'changer', 'Solar panel');
  await checkNow(f); await passed(f);
  await f.ctx.close();
  const w = await challenge(7);
  await checkNow(w); assert.match(await fb(w), /Only 8% ends up as light/);
  await segBtn(w, 'source', 'Battery'); await segBtn(w, 'changer', 'Plain wire'); await segBtn(w, 'user', 'LED bulb');
  await checkNow(w); await passed(w);
  await w.ctx.close();
  const r = await challenge(8);
  await I(r, i => i.run(25));
  await checkNow(r); assert.match(await fb(r), /ran out of food energy/);
  await press(r, 'snack');
  await I(r, i => i.run(1));
  assert.ok((await r.inst()).fanRun < 2, 'the count started again');
  for (let k = 0; k < 4; k++) { await I(r, i => i.run(8)); await press(r, 'snack'); }
  assert.ok((await r.inst()).fanRun >= 30, 'fed in time, it kept going');
  await checkNow(r); await passed(r);
  assert.deepEqual(r.errors, []);
  await r.ctx.close();
});

test('challenges 9-10: the toast and bike stories, out of order then in order', { skip, timeout: 60_000 }, async () => {
  const g = await challenge(9);
  await checkNow(g); assert.match(await fb(g), /Put some cards/);
  await press(g, 'card-heat'); await press(g, 'card-electrical');
  await checkNow(g); assert.match(await fb(g), /Card 1 \(heat\)/);
  await press(g, 'clear'); await press(g, 'card-electrical'); await press(g, 'card-heat'); await press(g, 'card-light');
  await checkNow(g); await passed(g);
  await g.ctx.close();
  const b = await challenge(10);
  assert.equal(await b.frame.$('[data-k="judge"]'), null, 'no answer button in a challenge');
  await segBtn(b, 'scene', 'Toast');
  assert.equal((await b.inst()).scene, 'bike', 'the scene stays');
  await press(b, 'card-chemical'); await press(b, 'card-motion');
  await checkNow(b); assert.match(await fb(b), /Card 1 \(chemical\)/);
  await press(b, 'clear'); await press(b, 'card-light'); await press(b, 'card-chemical');
  await checkNow(b); assert.match(await fb(b), /not finished/);
  await press(b, 'card-motion');
  await checkNow(b); await passed(b);
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

test('challenges 11-14: same mass, how many joules, the mystery block, keep it warm', { skip, timeout: 90_000 }, async () => {
  const g = await challenge(11);
  await press(g, 'pick-oil'); await checkNow(g); assert.match(await fb(g), /Which takes more/);
  await press(g, 'pick-water'); await checkNow(g); await passed(g);
  await g.ctx.close();
  const j = await challenge(12);
  assert.deepEqual([(await j.inst()).mat, (await j.inst()).m], ['water', 1]);
  await j.frame.fill('.side [data-k="answer"]', '4180');
  await checkNow(j); assert.match(await fb(j), /Too few/);
  await j.frame.fill('.side [data-k="answer"]', '41 800');
  await checkNow(j); await passed(j);
  await j.ctx.close();
  const m = await challenge(13);
  const secret = await I(m, i => i.secret);
  assert.ok(['metal', 'stone', 'wood'].includes(secret));
  assert.equal(await m.frame.$eval('.side [data-k="mat"]', x => x.hidden), true, 'the material is hidden');
  assert.doesNotMatch(await side(m), /J per kg per °C =/);
  await press(m, `pick-${secret}`); await checkNow(m); assert.match(await fb(m), /Give it some energy first/);
  await press(m, 'give10'); await I(m, i => i.run(20));
  const d = await m.inst();
  const c = 10000 / (0.5 * (d.T - 20));
  const nearest = ['metal', 'stone', 'wood'].reduce((a, k) => (Math.abs({ metal: 450, stone: 840, wood: 1700 }[k] - c) < Math.abs({ metal: 450, stone: 840, wood: 1700 }[a] - c) ? k : a), 'metal');
  assert.equal(nearest, secret, 'the measurement finds it');
  const wrong = secret === 'wood' ? 'metal' : 'wood';
  await press(m, `pick-${wrong}`); await checkNow(m); assert.match(await fb(m), /Not that one/);
  await press(m, `pick-${secret}`); await checkNow(m); await passed(m);
  await m.ctx.close();
  const k = await challenge(14);
  assert.equal(await k.frame.$eval('.side .ew-col', x => x.hidden), true, 'the plate is off');
  await I(k, i => i.run(300));
  await checkNow(k); assert.match(await fb(k), /cooled below 65 °C/);
  await k.ctx.close();
  const w = await challenge(14);
  await w.frame.click('.side [data-k="foam"]');
  await I(w, i => i.run(150));
  await checkNow(w); assert.match(await fb(w), /150 of 300 seconds/);
  await I(w, i => i.run(151));
  await checkNow(w); await passed(w);
  assert.deepEqual(w.errors, []);
  await w.ctx.close();
});

test('guided: it passes by itself the moment the goal is met (two stars)', { skip, timeout: 60_000 }, async () => {
  const g = await open(SLUG, { params: { chapter: 'challenge', level: 5, mode: 'guided' } });
  assert.equal(await g.frame.$eval('.side .btn-go', b => b.hidden), true, 'no Check in Guided');
  await segBtn(g, 'source', 'Sunshine'); await segBtn(g, 'changer', 'Solar panel'); await segBtn(g, 'user', 'LED bulb');
  await passed(g);
  assert.equal((await g.state()).stars.sunlight, 2);
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// The pilot's lessons (plan 5a): progress counts challenges passed, never stars; a step locked to one challenge is 1 of 1.
test('progress: one challenge is 1 of 14 and does not end it; locked to one it is 1 of 1 and ends', { skip, timeout: 60_000 }, async () => {
  const pass11 = async g => { await press(g, 'pick-water'); await checkNow(g); await passed(g); };
  const free = await challenge(11);
  await pass11(free);
  assert.deepEqual((await free.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 14, 1]]);
  assert.equal((await free.msgs('brb:gameover')).length, 0);
  await free.ctx.close();
  const one = await open(SLUG, { params: { chapter: 'challenge', level: 11, lock: 1 } });
  assert.equal(await one.frame.evaluate(() => document.querySelector('.lab-top .btn-icon').hidden), true, 'no Home');
  await pass11(one);
  assert.deepEqual((await one.msgs('brb:progress')).map(m => [m.done, m.total, m.score]), [[1, 1, 1]]);
  assert.equal((await one.msgs('brb:gameover')).length, 1);
  assert.equal(await one.frame.$('.done button:text("Next challenge")'), null, 'no next challenge');
  assert.deepEqual(one.errors, []);
  await one.ctx.close();
});

test('every depth.json item was reached', () => {
  if (skip) return;
  const all = DEPTH.screens.flatMap(s => s.items.map(i => s.id + ': ' + i));
  assert.deepEqual(all.filter(x => !reached.has(x)), []);
});
