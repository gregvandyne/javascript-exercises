// Time Master in real Chromium inside the production game frame (tests/unit/_time-master-frame.js): played as a
// student and a teacher, on a phone (touch) and a desktop.
//   - the clock: the first touch registers, the hands are coupled, K-2 snaps to the hour and the half hour;
//   - a teacher's set: progress after every settled problem, the step done with its score at the last one with no end
//     screen, gameOver once at the end card; a wrong answer counted, its line with the problem's numbers, the hint
//     following the mistake;
//   - the teacher: band, parts and counts, problems with answers, save, class code, link, QR, Assign, print with a key;
//   - Beat the Clock: own best only, never reported;
//   - no sideways scrolling at 390 and 320 px, light and dark, on every screen.
// Skipped without a local Chromium. TM_SHOTS=<dir> saves screenshots.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip, SETID } from './_time-master-frame.js';

const G = await import('../../server/services/game-sets.js');
const PR = await import('../../server/services/time-master-print.js');
const L = await import('../../server/services/tts-lines.js');
test.after(closeBrowser);

/** A touch drag on an element, through the browser's own touch events (CDP), from an angle to an angle on the face. */
async function touchDrag(g, sel, path) {
  const box = await g.frame.locator(sel).first().boundingBox();
  const at = ([deg, r]) => ({ x: box.x + box.width / 2 + Math.sin(deg * Math.PI / 180) * r * box.width / 2 * 0.94, y: box.y + box.height / 2 - Math.cos(deg * Math.PI / 180) * r * box.height / 2 * 0.94 });
  const cdp = await g.ctx.newCDPSession(g.p);
  const pts = path.map(at);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
  for (const q of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [q] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
const settledNext = async g => { await g.until(() => window.__brbTest.tmState().settled); await g.frame.click('#tm-next'); };

test('clock on a phone: the first touch registers, the hands are coupled, K-2 snaps to the hour and the half hour', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    // K-2, O'clock: problem 2 sets the clock to 7:00 from 12:00
    await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k1', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    await settledNext(g);
    let s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(s.clock, 0);
    // one tap on the 3, out on the long hand's path: the very first touch moves it (snapped to the half hour)
    await touchDrag(g, '.tm-clock.tm-live', [[90, 0.8]]);
    s = await g.state(); assert.notEqual(s.clock, 0, 'the first touch registered'); assert.equal(s.clock % 30, 0, 'K-2 snaps');
    // a sweep of the long hand: every stop on the hour or the half hour
    await touchDrag(g, '.tm-clock.tm-live', [[100, 0.8], [140, 0.8], [200, 0.8], [260, 0.8], [330, 0.8], [20, 0.8]]);
    s = await g.state(); assert.equal(s.clock % 30, 0);
    // set 7:00: the short hand to the 7 (210 degrees), then the long hand to the 12
    await touchDrag(g, '.tm-clock.tm-live', [[await g.frame.evaluate(() => (window.__brbTest.tmState().clock % 720) / 2), 0.35], [205, 0.35], [210, 0.35]]);
    s = await g.state(); assert.equal(Math.floor(s.clock / 60), 7, 'the short hand set the hour; the long hand followed');
    await g.frame.click('#tm-check');
    s = await g.state();
    assert.equal(s.settled, true); assert.equal(s.res[1].right, true);
    await g.shot('k2-set-right-390');

    // 3-5: the long hand carries the short hand on past 12
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l1', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    await settledNext(g);
    s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(s.clock, 0, 'starts at 12:00');
    await touchDrag(g, '.tm-clock.tm-live', [[2, 0.85], [60, 0.85], [120, 0.85], [180, 0.85], [240, 0.85], [300, 0.85], [350, 0.85], [30, 0.85]]);
    s = await g.state();
    assert.equal(s.clock, 65, 'once around: 12:00 became 1:05, the hour hand moved with it');
    // back past 12 takes the hour back
    await touchDrag(g, '.tm-clock.tm-live', [[30, 0.85], [350, 0.85], [330, 0.85]]);
    s = await g.state(); assert.equal(s.clock, 55, 'back past 12: 12:55, the hour went back');
    // O'clock and half past snaps to five minutes: a turn that ends between two fives lands exactly on the nearer one
    await touchDrag(g, '.tm-clock.tm-live', [[330, 0.85], [344, 0.85]]);
    s = await g.state(); assert.equal(s.clock, 55, '12:57 and a bit lands on 12:55');
    await touchDrag(g, '.tm-clock.tm-live', [[330, 0.85], [350, 0.85]]);
    s = await g.state(); assert.equal(s.clock, 60, '12:58 lands on 1:00, the hour carried on');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

test('a teacher\'s set: progress after every problem, done at the last one with no end screen, gameOver once', { skip, timeout: 200_000 }, async () => {
  const item = { b: '35', p: ['l2', 'l4'], n: 4, s: 0 };
  const g = await open({ width: 1280, set: { id: SETID, items: [item], mine: false } });
  try {
    await g.screenIs('intro');
    await g.shot('set-intro-desktop');
    await g.frame.click('#tm-go');
    // problem 1, 2:15: picked as quarter to: the line says so with its numbers; counted; the hint follows it
    let s = await g.state(); assert.equal(s.problem.t, 135);
    await g.frame.click(`#tm-c${s.problem.choices.indexOf(165)}`);
    s = await g.state();
    assert.equal(s.tries, 1, 'the wrong answer is counted');
    assert.equal(s.feed, 'The long hand is on the 3. That is 15 minutes past, so it is quarter past 2, not quarter to.');
    await g.frame.click('#tm-hint');
    s = await g.state(); assert.equal(s.feed, 'You picked 2:45. The long hand is on the 3. Count by fives from 12: 15 minutes past, quarter past.', 'the hint says back the mistake');
    await g.shot('wrong-and-hint-desktop');
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    s = await g.state(); assert.equal(s.res[0].stars, 1, 'one slip and one hint: 1 star');
    let prog = await g.msgs('brb:progress');
    assert.deepEqual(prog.map(m => [m.done, m.total, m.score]), [[1, 8, 1]], 'started at the first settled problem');
    await g.frame.click('#tm-next');
    // the rest of part 1: right; part 2 (elapsed time) after its intro
    for (let i = 1; i < 4; i++) { await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next'); }
    await g.screenIs('end'); await g.frame.click('#tm-nextpart');
    await g.screenIs('intro'); await g.frame.click('#tm-go');
    for (let i = 0; i < 4; i++) {
      await g.frame.evaluate(() => window.__brbTest.tmRight());
      if (i < 3) await g.frame.click('#tm-next');
    }
    prog = await g.msgs('brb:progress');
    assert.deepEqual(prog.at(-1), { brb: 1, type: 'brb:progress', done: 8, total: 8, score: 8, label: '' }, 'done with its score at the last problem');
    assert.equal(prog.length, 8);
    assert.equal((await g.msgs('brb:gameover')).length, 0, 'no end screen needed for the credit');
    await g.frame.click('#tm-next');
    await g.screenIs('end');
    await g.until(() => true);
    const over = await g.msgs('brb:gameover');
    assert.equal(over.length, 1); assert.equal(over[0].won, true); assert.equal(over[0].score, 8);
    await g.shot('set-done-desktop');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

test('the teacher: band, parts, count, problems with answers, save, code, link, QR, Assign, print with an answer key', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 1280, canAssign: true, print: true });
  try {
    await g.screenIs('title');
    await g.frame.click('#tm-teacher');
    await g.screenIs('editor');
    await g.frame.click('#tm-eb-k2');
    await g.frame.uncheck('#tm-ep-k3'); await g.frame.uncheck('#tm-ep-k4'); await g.frame.check('#tm-ep-gf');
    assert.equal(await g.frame.isChecked('#tm-ep-gm'), false, 'a new set holds the levels; the games are the teacher\'s to add');
    await g.frame.selectOption('#tm-count', '4');
    await g.frame.fill('#tm-name', 'Clocks, week 1');
    const list = await g.frame.textContent('.tm-plist');
    assert.match(list, /→ 3:00/, 'each problem with its answer');
    assert.match(await g.frame.textContent('.tm-card'), /12 problems in all/);
    assert.equal(await g.frame.$('#tm-ep-gb'), null, 'Beat the Clock is never in a set');
    await g.shot('editor-desktop');
    await g.frame.click('#tm-save');
    await g.until(() => document.querySelector('#tm-classcode'));
    assert.equal(await g.frame.textContent('#tm-classcode'), 'ABCDE FGHJK');
    assert.equal(await g.frame.inputValue('#tm-link'), `http://game.invalid/play/time-master?chapter=${SETID}&lock=1`);
    assert.ok(await g.frame.$('canvas#tm-qr'));
    const saved = (await g.msgs('brb:set-save')).at(-1);
    assert.deepEqual(saved.items, [{ b: 'k2', p: ['k1', 'k2', 'gf'], n: 4, s: 0 }]);
    assert.equal(saved.title, 'Clocks, week 1');
    assert.deepEqual(G.cleanTimeItems(saved.items), saved.items, 'what the game sends passes the server');
    assert.match(G.labelOf('time-master', saved.items), /grades K-2: O'clock, Half past, Fix the Clock \(12 problems\)/);
    await g.frame.click('#tm-assign');
    assert.equal((await g.msgs('brb:assign')).at(-1).opts, `chapter=${SETID}&lock=1`);
    await g.frame.fill('#tm-note', 'Draw the hands neatly.');
    await g.frame.click('#tm-printkey');
    const doc = (await g.msgs('brb:print')).at(-1).doc;
    const c = PR.cleanTimePrintDoc(doc);
    assert.equal(c.ok, true); assert.equal(c.doc.key, true); assert.equal(c.doc.set, SETID); assert.equal(c.doc.note, 'Draw the hands neatly.');
    const html = PR.timePrintHtml(c.doc, { t: (k, v) => `${k}${v ? JSON.stringify(v) : ''}`, lang: 'en' });
    assert.equal((html.match(/class="tmp-item"/g) || []).length, 12);
    assert.match(html, /cwp-key/); assert.match(html, /Draw the hands to show 7:00\./); assert.match(html, /<li value="2">7:00<\/li>/);
    await g.shot('share-desktop');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

test('Beat the Clock: a countdown with More time, the student\'s own best kept, nothing reported', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844, save: { 'time-master-v1': JSON.stringify({ band: '35', prog: { '35.l1': { best: 20, max: 24, right: 8 } } }) } });
  try {
    await g.frame.evaluate(() => window.__brbTest.tmMap('35'));
    await g.frame.click('#tm-part-gb');
    await g.screenIs('beat');
    await g.frame.check('#tm-more');
    await g.frame.click('#tm-go');
    await g.screenIs('beatplay');
    for (let i = 0; i < 10; i++) {
      const v = await g.frame.evaluate(() => { const s = window.__brbTest.tmState(); return s.beat.i; });
      assert.equal(v, i);
      // the right choice: the clock's time among the buttons (read the face's angle back from the state)
      const ids = await g.frame.evaluate(() => [...document.querySelectorAll('.tm-choice')].map(b => b.id));
      for (const id of ids) {
        await g.frame.click(`#${id}`).catch(() => {});
        const s = await g.state(); if (s.screen !== 'beatplay' || s.beat.i > i) break;
      }
    }
    await g.screenIs('beatend');
    const s = await g.state();
    assert.ok(s.save.beat.best > 0, 'the best time is in the game\'s own save'); assert.equal(s.save.beat.more, true);
    assert.equal((await g.msgs('brb:progress')).length, 0); assert.equal((await g.msgs('brb:gameover')).length, 0);
    assert.doesNotMatch(await g.frame.textContent('body'), /leaderboard|rank/i);
    await g.shot('beat-end-390');
  } finally { await g.ctx.close(); }
});

test('K-2 with the AI voice on: Time Bot says the question and the time, every line a registered one', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844, voice: true });
  try {
    await g.until(() => window.__brbTest.tmState().voice);
    await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k2', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    await settledNext(g);
    // the next question waits for the last praise to finish (BRB.afterSpeech), then is said
    await g.until(() => window.__brbTest.tmState().spoken.some(x => x.k === 'q.set'));
    await g.frame.click('#tm-check');   // nothing moved: said, not a try
    let s = await g.state(); assert.equal(s.tries, 0);
    await touchDrag(g, '.tm-clock.tm-live', [[0, 0.8], [5, 0.8]]);
    await g.frame.click('#tm-check'); await g.frame.click('#tm-hint');
    const said = (await g.msgs('brb:tts')).filter(m => !m.check).map(m => m.text);
    assert.ok(said.includes('Set the clock to this time.') && said.includes('half past seven'), said.join(' | '));
    for (const text of said) assert.ok(L.allowedLine('time-master', 'en', text), `registered: ${text}`);
    s = await g.state(); assert.ok(s.spoken.length >= 4);
    assert.ok(await g.frame.isVisible('.tm-hear'), 'the speaker button shows once the voice is on');
  } finally { await g.ctx.close(); }
});

for (const width of [390, 320]) for (const theme of ['light', 'dark']) {
  test(`no sideways scrolling at ${width} px, ${theme}: every screen in both bands`, { skip, timeout: 280_000 }, async () => {
    const g = await open({ width, height: width === 320 ? 568 : 844, theme, canAssign: true, print: true, guest: width === 320 });
    const bad = [];
    const look = async name => { const r = await g.noSideScroll(); if (!r.ok) bad.push(`${name}: ${JSON.stringify(r)}`); await g.shot(`${name}-${width}-${theme}`); };
    try {
      await g.screenIs('title'); await look('title');
      await g.frame.click('#tm-student'); await look('bands');
      for (const band of ['k2', '35']) {
        await g.frame.evaluate(b => window.__brbTest.tmMap(b), band); await look(`map-${band}`);
        await g.frame.click('#tm-free'); await look(`free-${band}`);
        const parts = band === 'k2' ? ['k1', 'k2', 'k3', 'k4', 'gm', 'gf'] : ['l1', 'l2', 'l3', 'l4', 'l5', 'gm', 'gf', 'gr'];
        for (const part of parts) {
          await g.frame.evaluate(([b, p]) => window.__brbTest.tmStart(b, p, 0), [band, part]);
          await look(`${band}-${part}-1`);
          // the first four problems of each part (read, set, the digital clock face both ways), answered and not
          if (part !== 'gm') for (let i = 2; i <= 4; i++) {
            await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next');
            await look(`${band}-${part}-${i}`);
            if (i === 4) { await g.frame.evaluate(() => window.__brbTest.tmRight()); await look(`${band}-${part}-${i}-done`); }
          }
        }
      }
      // an end card (a guest at 320: the sign-in note)
      await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k1', 0));
      for (let i = 0; i < 8; i++) { await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next'); }
      await g.screenIs('end'); await look('end-k2');
      if (width === 320) assert.match(await g.frame.textContent('.tm-card'), /Sign in to keep your stars and badges/);
      await g.frame.evaluate(() => window.__brbTest.tmMap('35')); await g.frame.click('#tm-homebtn');
      await g.screenIs('title'); await g.frame.click('#tm-teacher'); await look('editor');
      assert.deepEqual(bad, []);
      assert.equal(g.errors.length, 0, g.errors.join('\n'));
    } finally { await g.ctx.close(); }
  });
}

// ---------------------------------------------------------------- the owner's playthrough (28 Nov), with real input
const shotDir = process.env.TM_SHOTS;
test('real pointer: near-miss drags land exactly, the hour hand keeps the minutes, both hands grab at 12:00, "Your clock says" and the slider in words', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 1280, height: 900 });
  try {
    const live = '.tm-clock.tm-live';
    const aria = () => g.frame.getAttribute(live, 'aria-valuetext');
    // 3-5, O'clock and half past, problem 2: set half past six, from 12:00
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l1', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next');
    let s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(s.clock, 0); assert.equal(s.step, 5);
    assert.equal(s.yours, '12:00', 'what the clock says, apart from the target');
    assert.match(await g.frame.textContent('.tm-readout.tm-yours'), /Your clock says\s*12:00/);
    assert.equal(await aria(), 'Minute hand, 0 minutes. The clock says 12:00.');
    // 12:00, the hands on top of each other: a press along the short hand takes the short hand (to the 6)
    await g.dragClock(live, 0, 185, { r: 0.3 });
    s = await g.state(); assert.equal(s.clock, 360, 'the short hand moved to 6; the long hand stayed on 12'); assert.equal(s.yours, '6:00');
    // the long hand dragged to just short of the 6 (29 minutes' worth): it lands exactly on the half hour
    await g.dragClock(live, 0, 174, { r: 0.8 });
    s = await g.state(); assert.equal(s.clock, 390, '29 lands on 30'); assert.equal(s.yours, '6:30');
    assert.match(await aria(), /^Minute hand, 30 minutes\. The clock says 6:30\.$/);
    // the short hand nudged on: only the hour may change, the minutes stay 30
    for (const to of [200, 206, 190]) { await g.dragClock(live, 195, to, { r: 0.35, steps: 4 }); s = await g.state(); assert.equal(s.clock % 60, 30, `minutes kept (hour hand to ${to})`); }
    assert.equal(s.clock, 390);
    assert.match(await aria(), /^Hour hand, 6\. The clock says 6:30\.$/);
    // the keys: arrows move the hand with the focus; M and H choose it
    await g.frame.focus(live); await g.p.keyboard.press('m'); await g.p.keyboard.press('ArrowRight');
    s = await g.state(); assert.equal(s.clock, 395); await g.p.keyboard.press('ArrowLeft');
    await g.p.keyboard.press('h'); await g.p.keyboard.press('ArrowRight'); s = await g.state(); assert.equal(s.clock, 450); await g.p.keyboard.press('ArrowLeft');
    s = await g.state(); assert.equal(s.clock, 390);
    if (shotDir) await g.shot('real-set-630-desktop');
    await g.frame.click('#tm-check');
    s = await g.state(); assert.equal(s.settled, true); assert.equal(s.res[1].right, true); assert.equal(s.res[1].stars, 3);
    assert.equal(s.feed, 'The hands are exactly right!', 'praise for setting (the second of its three)');
    // the hand chips: "Move the short hand", then a press at the rim still takes the short hand
    await g.frame.click('#tm-next'); await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next');
    s = await g.state(); assert.equal(s.problem.type, 'set');
    const before = s.clock;
    await g.frame.click('#tm-hand-hour');
    assert.equal(await g.frame.getAttribute('#tm-hand-hour', 'aria-pressed'), 'true');
    await g.dragClock(live, 0, 95, { r: 0.85 });
    s = await g.state(); assert.equal(s.clock % 60, before % 60, 'the chip took the short hand: minutes kept'); assert.equal(Math.floor(s.clock / 60) % 12, 3);
    assert.match(s.tryText, /^Try 1 of 2$/);
    if (s.clock !== s.problem.t) { await g.frame.click('#tm-check'); s = await g.state(); assert.equal(s.tries, 1); assert.equal(s.tryText, 'Try 2 of 2', 'the try counted, on screen'); }
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

test('real touch, K-2 at 12:00: the short hand is grabbed and set alone, the check is exact', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k1', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight()); await settledNext(g);
    let s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(d12(s.problem.t), '7:00'); assert.equal(s.clock, 0);
    // a touch on the short hand, both on 12, swept round to the 7
    await touchDrag(g, '.tm-clock.tm-live', [[0, 0.3], [60, 0.3], [140, 0.3], [205, 0.3], [212, 0.3]]);
    s = await g.state(); assert.equal(s.clock, 420, 'only the short hand moved: 7:00'); assert.equal(s.yours, '7:00');
    await g.frame.click('#tm-check');
    s = await g.state(); assert.equal(s.res[1].right, true);
    if (shotDir) await g.shot('real-k2-1200-390');
  } finally { await g.ctx.close(); }
});
const d12 = t => `${Math.floor(t / 60) % 12 || 12}:${String(t % 60).padStart(2, '0')}`;

test('the time line: markers drag by pointer and keys, an end before the start says so, the band stays on the track, labels never touch', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    await g.frame.evaluate(() => window.__brbTest.tmMap('35')); await g.frame.click('#tm-free');
    let s = await g.state(); assert.deepEqual(s.line, { a: 585, b: 620 });
    await g.frame.locator('.tm-tl svg').scrollIntoViewIfNeeded();
    const box = await g.frame.locator('.tm-tl svg').boundingBox();
    const xAt = m => box.x + (26 + (m - 480) / 240 * 368) / 420 * box.width, y = box.y + 76 / 128 * box.height;
    // drag the end marker (10:20) back before the start (9:45), to 9:00
    await g.p.mouse.move(xAt(620), y); await g.p.mouse.down();
    for (const m of [610, 590, 560, 540]) await g.p.mouse.move(xAt(m), y);
    await g.p.mouse.up();
    s = await g.state(); assert.deepEqual(s.line, { a: 585, b: 540 });
    const len = await g.frame.textContent('.tm-tl-len');
    assert.equal(len, 'The end is before the start. Move the end later.');
    assert.doesNotMatch(await g.frame.textContent('.tm-tl'), /23 hours|23 h/);
    assert.equal(await g.frame.$$eval('.tm-tl .tm-tl-span', xs => xs.length), 0, 'no band from round the clock');
    // the keys: the end marker on, five minutes a press, to 9:50 (just after the start: two labels close together)
    await g.frame.focus('#tm-ftl-b');
    for (let i = 0; i < 10; i++) await g.p.keyboard.press('ArrowRight');
    s = await g.state(); assert.deepEqual(s.line, { a: 585, b: 590 });
    assert.equal(await g.frame.textContent('.tm-tl-len'), 'Length: 5 minutes');
    const labs = await g.frame.$$eval('.tm-tl text.tm-tl-lab', xs => xs.map(x => { const r = x.getBoundingClientRect(); return { t: x.textContent, l: r.left, r: r.right, top: r.top, b: r.bottom }; }));
    assert.equal(labs.length, 2);
    const [p, q] = labs, apart = p.r <= q.l || q.r <= p.l || p.b <= q.top || q.b <= p.top;
    assert.ok(apart, `the labels do not touch: ${JSON.stringify(labs)}`);
    assert.deepEqual(labs.map(x => x.t).sort(), ['9:45', '9:50'], 'each label whole, never run together');
    // the band is clipped to the track
    const span = await g.frame.$eval('.tm-tl .tm-tl-span', x => { const r = x.getBoundingClientRect(); return { l: r.left, r: r.right }; });
    const line = await g.frame.$eval('.tm-tl svg', x => { const r = x.getBoundingClientRect(); return { l: r.left, r: r.right }; });
    assert.ok(span.l >= line.l && span.r <= line.r);
    // a touch drag of the start marker
    await g.frame.focus('#tm-ftl-a'); await g.p.keyboard.press('ArrowLeft');
    s = await g.state(); assert.equal(s.line.a, 580);
    if (shotDir) await g.shot('real-timeline-390');
    // "how long?": both markers drag to explore, the length stays hidden until the answer
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l4', 0));
    s = await g.state(); assert.equal(s.problem.ask, 'd');
    assert.equal(await g.frame.textContent('.tm-tl-len'), '');
    await g.frame.focus('#tm-tl-b'); await g.p.keyboard.press('ArrowRight');
    assert.equal(await g.frame.textContent('.tm-tl-len'), '', 'still hidden while exploring');
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    assert.equal(await g.frame.textContent('.tm-tl-len'), 'Length: 45 minutes', 'shown once answered, from the real times');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

test('free play: the last answer saves the level at once (stars, badge, unlocks), leaving through Home keeps it; a run left part way goes on', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    await g.frame.evaluate(() => window.__brbTest.tmMap('35'));
    await g.frame.click('#tm-part-l1'); await g.screenIs('intro'); await g.frame.click('#tm-go');
    for (let i = 0; i < 3; i++) {
      await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next');
      // a new problem starts clean: no old feedback on screen or waiting to be read out
      assert.equal((await g.state()).feed, ''); assert.equal(await g.frame.textContent('#tm-say'), '');
    }
    // leave part way: the run is kept, problem by problem
    await g.frame.click('#tm-homebtn'); await g.screenIs('map');
    assert.match(await g.frame.textContent('#tm-part-l1'), /Go on from problem 4 of 8/);
    let s = await g.state(); assert.equal(s.save.cur['35.l1'].res.length, 3);
    await g.frame.click('#tm-part-l1'); await g.screenIs('intro');
    assert.match(await g.frame.textContent('#tm-go'), /Go on from problem 4 of 8/);
    await g.frame.click('#tm-go');
    s = await g.state(); assert.equal(s.i, 3); assert.equal(s.res.length, 3);
    for (let i = 3; i < 8; i++) { await g.frame.evaluate(() => window.__brbTest.tmRight()); if (i < 7) await g.frame.click('#tm-next'); }
    // the last answer: "Right on time" and no Next pressed. The save has the level already
    s = await g.state(); assert.equal(s.screen, 'play'); assert.equal(s.settled, true);
    assert.equal(s.save.prog['35.l1'].best, 24); assert.ok(s.save.badges['35.oclockStar']); assert.equal(s.save.cur['35.l1'], undefined);
    // and the platform: the game's own save sent, and the score with its words (the player's own best)
    await g.until(() => true);
    await g.p.waitForTimeout(700);
    const saves = await g.msgs('brb:save');
    assert.ok(saves.length && JSON.parse(saves.at(-1).data['time-master-v1']).prog['35.l1'], 'sent to the platform without the end card');
    const over = await g.msgs('brb:gameover'); assert.equal(over.length, 1); assert.equal(over[0].score, 8);
    assert.equal((await g.msgs('brb:score')).at(-1).label, '8/8');
    // leave through Home: the map has the stars, the badge and the next level open
    await g.frame.click('#tm-homebtn'); await g.screenIs('map');
    assert.match(await g.frame.textContent('#tm-part-l1'), /24 of 24 stars/);
    assert.equal(await g.frame.getAttribute('#tm-part-l2', 'aria-disabled'), null, 'Quarter past and quarter to is open');
    assert.equal(await g.frame.$$eval('#tm-part-l1 .tm-lv-stars svg', xs => xs.length), 3);
    assert.match(await g.frame.textContent('.tm-star-rule'), /3 for 90%/);
    if (shotDir) await g.shot('real-saved-map-390');
    // the end card's confetti is behind its words
    await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k1', 0));
    for (let i = 0; i < 8; i++) { await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next'); }
    await g.screenIs('end');
    const z = await g.frame.evaluate(() => { const c = document.querySelector('.tm-confetti'), h = document.querySelector('.tm-end h2'); return c ? [getComputedStyle(c).zIndex, getComputedStyle(h).zIndex] : null; });
    assert.deepEqual(z, ['0', '1'], 'the confetti layer sits under the text');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

test('Fix the Clock with real input: the short hand left off its hour shows no hour, stays wrong until it is moved', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 1280, height: 900 });
  try {
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'gf', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next');
    let s = await g.state(); assert.equal(s.problem.t, 465); assert.equal(s.yours, '?:45', 'the clock is wrong: its hour is not shown');
    await g.dragClock('.tm-clock.tm-live', 270, 271, { r: 0.85, steps: 2 });   // the long hand, left on the 9
    s = await g.state(); assert.equal(s.yours, '?:45');
    await g.frame.click('#tm-check');
    s = await g.state(); assert.equal(s.tries, 1); assert.match(s.feed, /^The short hand is not where it belongs yet/);
    await g.dragClock('.tm-clock.tm-live', 210, 228, { r: 0.35, steps: 4 });   // the short hand, on towards the 8
    s = await g.state(); assert.equal(s.yours, '7:45'); assert.equal(s.clock, 465);
    await g.frame.click('#tm-check');
    assert.ok(await g.frame.isVisible('#tm-w0'), 'right: now "What was wrong?"');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});
