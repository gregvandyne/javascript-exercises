// Time Master in real Chromium inside the production game frame (tests/unit/_time-master-frame.js): played as a
// student and a teacher, on a phone (touch) and a desktop.
//   - the clock: the first touch registers, the hands are coupled, the long hand settles on the minute (a near answer
//     on a five is taken and the hands go to it); a pressed hand is chosen and lit, follows the pointer smoothly and
//     eases onto the minute when let go; arrowheads, no hand buttons;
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

test('clock on a phone: the first touch registers, the hands are coupled, the long hand settles on the minute', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    // K-2, O'clock: problem 2 sets the clock to 7:00 from 12:00
    await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k1', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    await settledNext(g);
    let s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(s.clock, 180, 'a clock to set starts at 3:00, never with both hands on the 12'); await g.frame.evaluate(() => window.__brbTest.tmClockAt(0)); s = await g.state(); assert.equal(s.clock, 0);
    // one tap on the 3, out on the long hand's path: the very first touch moves it (to the minute)
    await touchDrag(g, '.tm-clock.tm-live', [[90, 0.8]]);
    s = await g.state(); assert.equal(s.clock, 15, 'the first touch registered: quarter past'); assert.equal(s.step, 1, 'free minutes in K-2');
    // a sweep of the long hand: it lets go on the minute under the finger
    await touchDrag(g, '.tm-clock.tm-live', [[100, 0.8], [140, 0.8], [200, 0.8], [260, 0.8], [330, 0.8], [20, 0.8]]);
    s = await g.state(); assert.ok(Math.abs(s.clock - 63) <= 1, `once round on to 20 degrees: 1:03 (${s.clock})`);
    // set 7:00: the short hand to the 7 (210 degrees), then the long hand to the 12
    await touchDrag(g, '.tm-clock.tm-live', [[await g.frame.evaluate(() => (window.__brbTest.tmState().clock % 720) / 2), 0.35], [205, 0.35], [210, 0.35]]);
    s = await g.state(); assert.equal(Math.floor(s.clock / 60), 7, 'the short hand set the hour; the long hand followed');
    // the long hand nearly on the 12 (7:01): K-2's o'clock is not to the minute, so it is right and the hands go to 7:00
    await touchDrag(g, '.tm-clock.tm-live', [[(s.clock % 60) * 6, 0.8], [12, 0.8], [6, 0.8]]);
    s = await g.state(); assert.equal(s.clock, 421, '7:01');
    await g.frame.click('#tm-check');
    s = await g.state();
    assert.equal(s.settled, true); assert.equal(s.res[1].right, true); assert.equal(s.clock, 420, 'the hands went to 7:00');
    assert.match(s.feed, /^(Close enough!|Nearly spot on!|Very close, well done!)\s*It is 7:00\. Look where the hands are now\.$/); assert.doesNotMatch(s.feed, /exact/i);
    await g.shot('k2-set-right-390');

    // 3-5: the long hand carries the short hand on past 12
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l1', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    await settledNext(g);
    s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(s.clock, 180, 'starts at 3:00'); await g.frame.evaluate(() => window.__brbTest.tmClockAt(0)); s = await g.state(); assert.equal(s.clock, 0);
    await touchDrag(g, '.tm-clock.tm-live', [[2, 0.85], [60, 0.85], [120, 0.85], [180, 0.85], [240, 0.85], [300, 0.85], [350, 0.85], [100, 0.85]]);
    s = await g.state();
    assert.ok(Math.abs(s.clock - 77) <= 1, `once around: 12:00 became 1:17, the hour hand moved with it (${s.clock})`); assert.equal(s.step, 1, '3-5 level 1: free minutes');
    // back past 12 takes the hour back
    await touchDrag(g, '.tm-clock.tm-live', [[100, 0.85], [30, 0.85], [350, 0.85], [300, 0.85]]);
    s = await g.state(); assert.ok(Math.abs(s.clock - 50) <= 1, `back past 12: 12:50, the hour went back (${s.clock})`);
    // on past 12 again carries the hour on
    await touchDrag(g, '.tm-clock.tm-live', [[300, 0.85], [342, 0.85], [20, 0.85], [31, 0.85]]);
    s = await g.state(); assert.ok(Math.abs(s.clock - 65) <= 1, `1:05, the hour carried on (${s.clock})`);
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
    // problem 1, 2:15: picked as quarter to: the line points at the long hand without saying the answer; counted; the
    // hint follows it
    let s = await g.state(); assert.equal(s.problem.t, 135);
    await g.frame.click(`#tm-c${s.problem.choices.indexOf(165)}`);
    s = await g.state();
    assert.equal(s.tries, 1, 'the wrong answer is counted');
    assert.equal(s.feed, 'Look at the long hand again. On the 3 it is quarter past. On the 9 it is quarter to.');
    await g.frame.click('#tm-hint');
    s = await g.state();
    assert.equal(s.feed, 'Look at the long hand again. On the 3 it is quarter past. On the 9 it is quarter to.', 'the mistake\'s feedback stays');
    assert.equal(s.hint, 'You picked 2:45. The long hand is on the 3. Count by fives from 12: 15 minutes past, quarter past.', 'beside it, the next step');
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
    // the last progress message crosses frames: wait for it, not for the next tick
    await g.p.waitForFunction(() => window.__msgs.some(m => m.type === 'brb:progress' && m.done === 8), null, { timeout: 10_000 }).catch(() => {});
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
      // three ways on from a finished level: the next lesson, new problems, the course map
      assert.deepEqual(await g.frame.$$eval('.tm-end .tm-actions button', bs => bs.map(b => b.textContent.trim())), ['Next lesson ▶', 'Try new ones', 'Back to course']);
      await g.frame.click('#tm-nextlesson'); assert.equal((await g.state()).part, 'k2', 'the next lesson on the map opens');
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
    let s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(s.clock, 180, 'a clock to set starts at 3:00, never with both hands on the 12'); await g.frame.evaluate(() => window.__brbTest.tmClockAt(0)); s = await g.state(); assert.equal(s.clock, 0); assert.equal(s.step, 1);
    assert.equal(s.yours, '12:00', 'what the clock says, apart from the target');
    // "Your clock says" is hidden at first (it would give the answer away), and so is the time in the slider's words:
    // they say where the hands point; "Show my time" shows both for the rest of the problem, "Hide" hides them again
    assert.equal(s.yoursShown, false, 'the readout is hidden by default');
    assert.equal(await g.frame.isVisible('.tm-readout.tm-yours'), false);
    assert.equal(await aria(), 'Short hand near 12, long hand on 12.', 'the slider says where the hands are, not the time');
    const showBtn = g.frame.locator('.tm-showtime');
    assert.equal(await showBtn.textContent(), '👀 Show my time'); assert.equal(await showBtn.getAttribute('aria-expanded'), 'false');
    assert.ok((await showBtn.boundingBox()).height >= 44, 'a touch-sized button');
    await showBtn.click();
    s = await g.state(); assert.equal(s.yoursShown, true, 'shown once pressed');
    assert.equal(await showBtn.textContent(), '🙈 Hide'); assert.equal(await showBtn.getAttribute('aria-expanded'), 'true');
    assert.match(await g.frame.textContent('.tm-readout.tm-yours'), /Your clock says\s*12:00/);
    assert.equal(await aria(), 'Minute hand, 0 minutes. The clock says 12:00.');
    await showBtn.click(); s = await g.state(); assert.equal(s.yoursShown, false, 'Hide hides it again');
    assert.equal(await aria(), 'Short hand near 12, long hand on 12.');
    await showBtn.click();
    // 12:00, the hands on top of each other: a press along the short hand takes the short hand (to the 6)
    await g.dragClock(live, 0, 185, { r: 0.3 });
    s = await g.state(); assert.equal(s.clock, 360, 'the short hand moved to 6; the long hand stayed on 12'); assert.equal(s.yours, '6:00');
    // the long hand dragged to just short of the 6 (29 minutes' worth): it settles on 29, and says so
    await g.dragClock(live, 0, 174, { r: 0.8 });
    s = await g.state(); assert.equal(s.clock, 389, '29 stays 29'); assert.equal(s.yours, '6:29');
    assert.match(await aria(), /^Minute hand, 29 minutes\. The clock says 6:29\.$/);
    // the short hand nudged on: only the hour may change, the minutes stay 29
    for (const to of [200, 206, 190]) { await g.dragClock(live, 195, to, { r: 0.35, steps: 4 }); s = await g.state(); assert.equal(s.clock % 60, 29, `minutes kept (hour hand to ${to})`); }
    assert.equal(s.clock, 389);
    assert.match(await aria(), /^Hour hand, 6\. The clock says 6:29\.$/);
    // the keys: arrows move the chosen hand (the long hand a minute, five with Shift); M and H choose it
    await g.frame.focus(live); await g.p.keyboard.press('m'); await g.p.keyboard.press('ArrowRight');
    s = await g.state(); assert.equal(s.clock, 390); await g.p.keyboard.press('Shift+ArrowRight'); s = await g.state(); assert.equal(s.clock, 395);
    await g.p.keyboard.press('Shift+ArrowLeft'); await g.p.keyboard.press('ArrowLeft');
    await g.p.keyboard.press('h'); await g.p.keyboard.press('ArrowRight'); s = await g.state(); assert.equal(s.clock, 449); await g.p.keyboard.press('ArrowLeft');
    s = await g.state(); assert.equal(s.clock, 389);
    if (shotDir) await g.shot('real-set-629-desktop');
    // 6:29 for half past six (O'clock and half past is not to the minute): right, the hands go to 6:30, the praise says it
    await g.frame.click('#tm-check');
    s = await g.state(); assert.equal(s.settled, true); assert.equal(s.res[1].right, true); assert.equal(s.res[1].stars, 3);
    assert.equal(s.clock, 390, 'the hands went to the exact answer');
    // a near answer never hears praise that says it was exact: its own line, then the exact time
    assert.doesNotMatch(s.feed, /exact/i, '6:29 taken for 6:30 is never called exactly right');
    assert.match(s.feed, /^(Close enough!|Nearly spot on!|Very close, well done!)\s*It is 6:30\. Look where the hands are now\.$/, 'the near line, then the exact time');
    assert.doesNotMatch((await g.state()).spoken.map(x => x.text).join(' '), /exactly right/i, 'nor is it said');
    await g.p.waitForTimeout(600);
    assert.equal(await g.frame.getAttribute('.tm-clock', 'data-minute'), '180', 'the long hand drawn on the 6');
    // no hand buttons: the hand pressed is the one that moves (along the short hand: the short hand, minutes kept)
    await g.frame.click('#tm-next'); await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next');
    s = await g.state(); assert.equal(s.problem.type, 'set');
    assert.equal(await g.frame.locator('.tm-handchips, .tm-chip, [id$="-hand-hour"], [id$="-hand-minute"]').count(), 0, 'no hand buttons');
    const before = s.clock, hourAt = (before % 720) / 2;
    await g.dragClock(live, hourAt, 95, { r: 0.35 });
    s = await g.state(); assert.equal(s.clock % 60, before % 60, 'the short hand pressed: minutes kept'); assert.equal(Math.floor(s.clock / 60) % 12, 3);
    assert.match(s.tryText, /^Try 1 of 2$/);
    if (s.clock !== s.problem.t) { await g.frame.click('#tm-check'); s = await g.state(); assert.equal(s.tries, 1); assert.equal(s.tryText, 'Try 2 of 2', 'the try counted, on screen'); }
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

// ---------------------------------------------------------------- the owner's hands feedback (28 Nov): press a hand, smooth turns
/** The clock's drawn hand angles, the chosen hand, and which hands are lit. */
const handsOf = g => g.frame.evaluate(() => {
  const c = document.querySelector('.tm-clock.tm-live'), lit = h => c.querySelector('.tm-hand-' + h).classList.contains('tm-sel') && c.classList.contains('tm-picked');
  const glow = h => getComputedStyle(c.querySelector('.tm-hand-' + h + ' .tm-hg')).display !== 'none';
  return { minute: +c.dataset.minute, hour: +c.dataset.hour, litH: lit('h'), litM: lit('m'), glowH: glow('h'), glowM: glow('m'), label: c.getAttribute('aria-label'),
    heads: [...c.querySelectorAll('.tm-hand .tm-hb polygon')].length, knobs: c.querySelectorAll('circle').length, top: [...c.querySelectorAll('.tm-hand')].pop().classList.contains('tm-hand-h') ? 'hour' : 'minute',
    wH: +c.querySelector('.tm-hand-h .tm-hb line').getAttribute('stroke-width'), wM: +c.querySelector('.tm-hand-m .tm-hb line').getAttribute('stroke-width') };
});
const gapDeg = (a, b) => { const y = Math.abs(((a - b) % 360 + 360) % 360); return Math.min(y, 360 - y); };
test('hands: a press chooses and lights a hand (no buttons), arrowheads, a smooth turn under the pointer that eases onto the minute, the keys switch hands', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 1280, height: 900 });
  try {
    const live = '.tm-clock.tm-live';
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l1', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next');
    let s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(s.clock, 180, 'a clock to set starts at 3:00, never with both hands on the 12'); await g.frame.evaluate(() => window.__brbTest.tmClockAt(0)); s = await g.state(); assert.equal(s.clock, 0);
    let h = await handsOf(g);
    assert.equal(h.heads, 2, 'an arrowhead on each hand'); assert.equal(h.knobs, 2, 'only the face and the center cap: no balls');
    assert.equal(await g.frame.locator('.tm-handchips, .tm-chip, button[id*="-hand-"]').count(), 0, 'no hand buttons');
    assert.equal(h.litH || h.litM, false, 'nothing lit before a press');
    // a press along the short hand chooses it: lit, thicker, on top; still lit after the release
    await g.dragClock(live, 0, 92, { r: 0.3, steps: 3 });
    h = await handsOf(g); s = await g.state();
    assert.equal(s.clock, 180, 'the short hand to the 3'); assert.deepEqual([h.litH, h.litM, h.glowH, h.glowM, h.top], [true, false, true, false, 'hour']);
    assert.ok(h.wH > 9, 'the chosen hand is drawn thicker'); assert.equal(h.label, 'Hour hand');
    if (shotDir) await g.shot('hands-hour-selected');
    // a press towards the rim chooses the long hand; mid-drag it is drawn exactly under the pointer, not on a step
    const box = await g.frame.locator(live).boundingBox();
    const pt = (deg, r = 0.8) => ({ x: box.x + box.width / 2 + Math.sin(deg * Math.PI / 180) * r * box.width / 2 * 0.94, y: box.y + box.height / 2 - Math.cos(deg * Math.PI / 180) * r * box.height / 2 * 0.94 });
    const degOf = q => ((Math.atan2(q.y - box.y - box.height / 2, q.x - box.x - box.width / 2) * 180 / Math.PI + 90) % 360 + 360) % 360;
    let q = pt(5); await g.p.mouse.move(q.x, q.y); await g.p.mouse.down();
    h = await handsOf(g); assert.deepEqual([h.litH, h.litM, h.top], [false, true, 'minute'], 'the long hand chosen at the first press');
    let wasOff = 0;
    for (const deg of [17, 38, 61, 83, 104, 128, 151, 177, 203]) {
      q = pt(deg); await g.p.mouse.move(q.x, q.y);
      h = await handsOf(g); s = await g.state();
      const want = degOf(q);
      assert.ok(gapDeg(h.minute, want) < 0.6, `long hand under the pointer at ${deg}: drawn ${h.minute}, pointer ${want.toFixed(2)}`);
      assert.ok(gapDeg(h.hour, 90 + want / 12) < 0.6, `short hand in proportion: ${h.hour}`);
      assert.ok(Math.abs(s.clock - 180 - want / 6) <= 0.6, `the time is the minute it will settle on: ${s.clock}`);
      assert.equal(s.yours, `3:${String(s.clock % 60).padStart(2, '0')}`, '"Your clock says" the exact minute, live');
      if (gapDeg(h.minute, Math.round(h.minute / 6) * 6) > 0.5) wasOff++;
    }
    assert.ok(wasOff >= 4, 'mid-drag the hand stands between the minutes (no snapping)');
    const lastDeg = degOf(q);
    if (shotDir) await g.shot('hands-mid-drag');
    await g.p.mouse.up();
    s = await g.state(); const m = s.clock - 180; assert.ok(Math.abs(m - lastDeg / 6) <= 0.6, `203 degrees lets go on 3:${m}`);
    await g.p.waitForTimeout(400);
    h = await handsOf(g); assert.equal(h.minute, m * 6, 'eased onto the minute'); assert.equal(h.hour, 90 + m / 2);
    assert.deepEqual([h.litH, h.litM], [false, true], 'still lit after the release');
    if (shotDir) await g.shot('hands-minute-selected');
    // the keys: Tab onto the clock; Tab goes to the other hand, Shift+Tab back; H and M; the arrows move the chosen one
    await g.frame.focus(live);
    await g.p.keyboard.press('Tab'); h = await handsOf(g); assert.deepEqual([h.litH, h.label], [true, 'Hour hand'], 'Tab: the short hand');
    assert.equal(await g.frame.evaluate(() => document.activeElement.classList.contains('tm-clock')), true, 'the clock kept the focus');
    await g.p.keyboard.press('ArrowRight'); s = await g.state(); assert.equal(s.clock, 240 + m, 'the short hand an hour on, the minutes kept');
    await g.p.keyboard.press('Shift+Tab'); h = await handsOf(g); assert.deepEqual([h.litM, h.label], [true, 'Minute hand'], 'Shift+Tab: back to the long hand');
    await g.p.keyboard.press('ArrowRight'); s = await g.state(); assert.equal(s.clock, 241 + m, 'the long hand a minute on');
    await g.p.keyboard.press('h'); h = await handsOf(g); assert.equal(h.litH, true);
    await g.p.keyboard.press('m'); h = await handsOf(g); assert.equal(h.litM, true);
    // Tab from the long hand goes to the short hand; Tab again leaves the clock
    await g.p.keyboard.press('Tab'); await g.p.keyboard.press('Tab');
    assert.equal(await g.frame.evaluate(() => document.activeElement.classList.contains('tm-clock')), false, 'Tab leaves the clock after the short hand');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});
test('hands: still motion lets go at once; 3-5 to the minute is exact (one off is so close); the hour hand alone keeps its minutes', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844, reduce: true });
  try {
    const live = '.tm-clock.tm-live';
    // Minutes past and to: find a to-the-minute set problem
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l3', 0));
    let s = await g.state();
    for (let i = 0; i < 12 && !(s.problem.type === 'set' && s.problem.t % 5); i++) { await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next'); s = await g.state(); }
    assert.equal(s.problem.type, 'set'); assert.ok(s.problem.t % 5, 'a to-the-minute problem'); assert.equal(s.step, 1);
    const want = s.problem.t, start = s.clock;
    // the long hand to the answer's minute (a press out at the rim), let go: on the minute at once (still motion)
    const deg = (want % 60) * 6 + 2, from = (start % 60) * 6;
    await touchDrag(g, live, [[from, 0.85], [from + (deg - from) / 3, 0.85], [from + 2 * (deg - from) / 3, 0.85], [deg, 0.85]]);
    s = await g.state(); assert.equal(s.clock % 60, want % 60, 'the long hand on the exact minute');
    let h = await handsOf(g); assert.equal(h.minute, (want % 60) * 6, 'still motion: the hand is on the minute at once');
    // the short hand alone: whole hours, the minutes kept
    const mins = s.clock % 60, hourDeg = (s.clock % 720) / 2, wantHour = (want % 720) / 2;
    await touchDrag(g, live, [[hourDeg, 0.3], [(hourDeg + wantHour) / 2, 0.3], [wantHour, 0.3]]);
    s = await g.state(); assert.equal(s.clock % 60, mins, 'the hour hand kept the minutes'); assert.equal(s.clock % 720, want % 720, 'the hour set');
    h = await handsOf(g); assert.ok(Math.abs(h.hour - wantHour) < 0.01, 'the short hand settled on the hour plus its minutes');
    // one minute off is not taken: "So close!"; then exact is right
    await g.frame.focus(live); await g.p.keyboard.press('m'); await g.p.keyboard.press('ArrowRight');
    await g.frame.click('#tm-check'); s = await g.state();
    assert.equal(s.settled, false); assert.match(s.feed, /^So close! Your clock says \d+:\d\d\. Turn the long hand one small step back\.$/);
    await g.frame.focus(live); await g.p.keyboard.press('ArrowLeft');
    await g.frame.click('#tm-check'); s = await g.state(); assert.equal(s.res[s.i].right, true);
    assert.doesNotMatch(s.feed, /Look where the hands are now/, 'an exact answer needs no exact line');
    if (shotDir) await g.shot('hands-35-minute-390');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});
test('real touch, K-2 at 12:00: the short hand is grabbed and set alone, the check is exact', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k1', 0));
    await g.frame.evaluate(() => window.__brbTest.tmRight()); await settledNext(g);
    let s = await g.state(); assert.equal(s.problem.type, 'set'); assert.equal(d12(s.problem.t), '7:00'); assert.equal(s.clock, 180, 'a clock to set starts at 3:00, never with both hands on the 12'); await g.frame.evaluate(() => window.__brbTest.tmClockAt(0)); s = await g.state(); assert.equal(s.clock, 0);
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

test('free play time line: Earlier, Later and 2, 4 or 6 hours, round noon and midnight; the end drags by touch; every hour crossed named; no label touches another', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    await g.frame.evaluate(() => window.__brbTest.tmMap('35')); await g.frame.click('#tm-free');
    let s = await g.state(); assert.deepEqual(s.lineWin, [480, 720]);
    const labelsApart = async () => {
      const labs = await g.frame.$$eval('.tm-tl text', xs => xs.map(x => { const r = x.getBoundingClientRect(); return { t: x.textContent, l: r.left, r: r.right, top: r.top, b: r.bottom }; }));
      for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) {
        const p = labs[i], q = labs[j];
        assert.ok(p.r <= q.l || q.r <= p.l || p.b <= q.top || q.b <= p.top, `"${p.t}" and "${q.t}" touch`);
      }
      return labs.map(x => x.t);
    };
    // across noon: two hours later, then 6 hours wide: 10:00 AM to 4:00 PM, AM and PM on the ends
    await g.frame.click('#tm-ftl-later'); await g.frame.click('#tm-ftl-later'); await g.frame.click('#tm-ftl-h6');
    s = await g.state(); assert.deepEqual(s.lineWin, [600, 960]); assert.ok(s.line.a >= 600 && s.line.b <= 960, 'the markers inside the window');
    assert.equal(await g.frame.getAttribute('#tm-ftl-h6', 'aria-pressed'), 'true');
    let labs = await labelsApart();
    assert.ok(labs.includes('10:00 AM') && labs.includes('4:00 PM'), labs.join(' | '));
    // the end handle dragged by a real touch, 5 minutes a step
    const box = await g.frame.locator('.tm-tl svg').boundingBox(), [w0, w1] = s.lineWin;
    const xAt = m => box.x + (26 + (m - w0) / (w1 - w0) * 368) / 420 * box.width, y = box.y + 76 / 128 * box.height;
    const cdp = await g.ctx.newCDPSession(g.p);
    const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const startB = s.line.b;
    await touch('touchStart', xAt(startB));
    for (const d of [12, 30, 47, 66, 81, 96]) await touch('touchMove', xAt(startB + d));
    await touch('touchEnd');
    s = await g.state(); assert.equal(s.line.b, startB + 95, 'the yellow end followed the finger, on a five'); assert.equal(s.line.b % 5, 0);
    // every hour mark it passes, named
    const a0 = s.line.a, marks = []; for (let h = Math.floor(a0 / 60) * 60 + 60; h < s.line.b; h += 60) marks.push(d12(h % 1440));
    assert.equal(await g.frame.textContent('.tm-tl-cross-note'), 'Crosses ' + marks.join(', '));
    // the handles close together: their labels and the hour labels never touch
    await g.frame.focus('#tm-ftl-b'); for (let i = 0; i < 40 && (await g.state()).line.b > a0 + 5; i++) await g.p.keyboard.press('ArrowLeft');
    await labelsApart();
    // across midnight: 10:00 PM to 2:00 AM, the markers carried into the new window
    await g.frame.click('#tm-ftl-h4');
    for (let i = 0; i < 12; i++) await g.frame.click('#tm-ftl-later');
    s = await g.state(); assert.deepEqual(s.lineWin, [1320, 1560]);
    assert.ok(s.line.a >= 1320 && s.line.b <= 1560 && s.line.a <= s.line.b, JSON.stringify(s.line));
    labs = await labelsApart();
    assert.ok(labs.includes('10:00 PM') && labs.includes('12:00 AM') && labs.includes('2:00 AM'), labs.join(' | '));
    await g.frame.click('#tm-ftl-earlier'); s = await g.state(); assert.deepEqual(s.lineWin, [1260, 1500]);
    if (shotDir) await g.shot('real-timeline-window-390');
    assert.deepEqual(await g.noSideScroll().then(x => x.ok), true);
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

// the plan strip as the child sees it: each edge's time ('' while hidden, '?' for the unknown; the last is the end
// cap), the answer's pill, the blocks counted (filled), and the lowest opacity on any block
const psRead = () => {
  const b = document.getElementById('tm-ps'), tx = x => x.querySelector('.tm-ps-tx').textContent;
  const times = [...b.querySelectorAll('.tm-ps-t, .tm-ps-cap')].map(x => x.classList.contains('tm-ps-q') ? '?' : x.classList.contains('tm-ps-cap') || x.classList.contains('tm-ps-shown') ? tx(x) : '');
  const blocks = [...b.querySelectorAll('.tm-ps-b')], a = b.querySelector('.tm-ps-ans');
  return {
    state: b.dataset.state, times, blocks: blocks.length, ans: a.classList.contains('tm-ps-got') ? tx(a) : undefined, ansPill: a.classList.contains('tm-ps-got') ? getComputedStyle(a).backgroundColor : '',
    on: blocks.map((x, i) => x.classList.contains('tm-ps-on') ? i : -1).filter(i => i >= 0),
    minOpacity: Math.min(...blocks.flatMap(x => [x, x.querySelector('.tm-ps-emo')]).map(x => +getComputedStyle(x).opacity)),
    mins: [...b.querySelectorAll('.tm-ps-m')].map(x => x.textContent),
  };
};
/** Before the answer: log each block as its fill sweep starts, and the time the strip is done. */
const psWatch = () => {
  window.__ps = { on: [], t0: performance.now() };
  const b = document.getElementById('tm-ps');
  new MutationObserver(ms => ms.forEach(m => { if (m.target.classList.contains('tm-ps-on') && !window.__ps.on.includes(+m.target.id.slice(7))) window.__ps.on.push(+m.target.id.slice(7)); if (m.target === b && b.dataset.state === 'done' && !window.__ps.ms) window.__ps.ms = performance.now() - window.__ps.t0; }))
    .observe(b, { subtree: true, attributes: true, attributeFilter: ['class', 'data-state'] });
};

test('Plan Ahead: one problem of each kind, the plan strip counted through after the answer; the map unlocks it after Day Planner; no sideways scroll at 390 and 320', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844, save: { 'time-master-v1': JSON.stringify({ band: '35', prog: { '35.l4': { best: 30, max: 30, right: 10 } } }) } });
  try {
    // the map: Plan Ahead after Day Planner, locked until Day Planner is done
    await g.frame.evaluate(() => window.__brbTest.tmMap('35'));
    const ids = await g.frame.$$eval('.tm-level', xs => xs.map(x => x.id));
    assert.equal(ids[ids.indexOf('tm-part-l5') + 1], 'tm-part-l6');
    assert.equal(await g.frame.getAttribute('#tm-part-l6', 'aria-disabled'), 'true');
    assert.match(await g.frame.textContent('#tm-part-l6'), /Plan Ahead/);
    const strip = () => g.frame.evaluate(psRead);
    const done = () => g.until(() => document.getElementById('tm-ps').dataset.state === 'done', null, 15_000);
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l6', 0));
    // (a) start getting ready: soccer at 4:00 PM. Before: the blocks and the event's time, "?" at the start
    let s = await g.state(); assert.equal(s.problem.ask, 'start');
    let ps = await strip(); assert.equal(ps.state, 'ready'); assert.equal(ps.blocks, 3); assert.deepEqual(ps.times, ['?', '', '', '4:00']);
    assert.equal(ps.minOpacity, 1, 'no block is faded'); assert.deepEqual(ps.mins, ['10 min', '5 min', '10 min']);
    assert.match(await g.frame.textContent('.tm-plan-list'), /Getting dressed takes 10 minutes\..*Finding your shoes takes 5 minutes\..*Riding your bike there takes 10 minutes\./s);
    assert.match(await g.frame.textContent('.tm-bubble'), /Soccer practice starts at 4:00 PM\..*What time do you need to start getting ready\?/s);
    assert.equal((await g.noSideScroll()).ok, true);
    // the leave time: its own line; the strip waits
    await g.frame.evaluate(() => window.__brbTest.tmAnswer({ t: 15 * 60 % 720 + 50, pm: true }));
    s = await g.state(); assert.equal(s.feed, 'That is when you leave. You still need 15 minutes to get ready first.');
    assert.equal((await strip()).state, 'ready');
    // one minute off: "So close!"
    await g.frame.evaluate(psWatch);
    await g.frame.evaluate(() => window.__brbTest.tmAnswer({ t: 3 * 60 + 36, pm: true }));
    s = await g.state(); assert.equal(s.settled, true, 'the second try shows the answer'); assert.match(s.feed, /So close! Your clock says 3:36 PM\..*The answer is 3:35 PM/);
    await done(); ps = await strip();
    assert.deepEqual(ps.times, ['3:35', '3:45', '3:50', '4:00'], 'counted back block by block, every edge labeled'); assert.equal(ps.ans, '3:35');
    assert.deepEqual(await g.frame.evaluate(() => window.__ps.on), [2, 1, 0], 'start: counted back through every block'); assert.deepEqual(ps.on, [0, 1, 2]);
    assert.equal(s.clock, 15 * 60 + 35, 'the clock shows the answer');
    await g.frame.click('#tm-next');
    // (b) leave home: the dentist at 10:45 AM, set on the real clock with the keys
    s = await g.state(); assert.equal(s.problem.ask, 'leave');
    ps = await strip(); assert.deepEqual(ps.times, ['', '', '?', '10:45']);
    await g.frame.evaluate(() => window.__brbTest.tmClockAt(10 * 60 + 20));
    await g.frame.focus('.tm-clock.tm-live'); await g.p.keyboard.press('m');
    for (let i = 0; i < 10; i++) await g.p.keyboard.press('ArrowRight');
    s = await g.state(); assert.equal(s.clock, 10 * 60 + 30);
    await g.frame.evaluate(psWatch);
    await g.frame.click('#tm-check');
    s = await g.state(); assert.equal(s.settled, true); assert.equal(s.res[1].right, true); assert.match(s.feed, /^(Right on time!|Great planning ahead!|You planned it just right!)$/);
    await done(); ps = await strip(); assert.deepEqual(ps.times, ['10:15', '10:20', '10:30', '10:45']); assert.equal(ps.ans, '10:30');
    assert.deepEqual(await g.frame.evaluate(() => window.__ps.on), [2], 'leave: only the trip is counted, and it stops at the answer'); assert.deepEqual(ps.on, [2]);
    assert.equal(ps.ansPill, 'rgb(102, 199, 146)', 'the answer: dark ink on a mint pill'); assert.equal(ps.minOpacity, 1);
    await g.shot('plan-leave-after-390');
    await g.frame.click('#tm-next');
    // (c) on time? the party: from 1:15 PM, there at 1:55 PM for 2:00 PM. No is wrong, with the arrival time
    s = await g.state(); assert.equal(s.problem.ask, 'ontime');
    ps = await strip(); assert.deepEqual(ps.times, ['1:15', '', '', '?']);
    assert.match(await g.frame.textContent('.tm-plan-by'), /Be there by 2:00 PM/);
    // a question with two answers: a wrong pick shows the answer at once, with why (never a retry with one button)
    await g.frame.click('.tm-choice[data-v="no"]');
    s = await g.state(); assert.equal(s.feed, "You would get there at 1:55 PM. You need to be there by 2:00 PM, so you are on time. The answer is yes. Let's go on.");
    assert.equal(s.settled, true); assert.equal(s.res[2].right, false); assert.equal(s.res[2].stars, 0);
    assert.ok(await g.frame.$eval('.tm-choice[data-v="yes"]', b => b.classList.contains('tm-right') && b.disabled));
    await done(); ps = await strip(); assert.deepEqual(ps.times, ['1:15', '1:30', '1:40', '1:55']); assert.equal(ps.ans, '1:55'); assert.deepEqual(ps.on, [0, 1, 2], 'on time: counted on from the start');
    await g.frame.click('#tm-next');
    // (d) when will you get there? the library from 3:05 PM: pick from four times, the mistakes named
    s = await g.state(); assert.equal(s.problem.ask, 'arrive');
    const labels = await g.frame.$$eval('.tm-choice', xs => xs.map(x => x.textContent).sort());
    assert.deepEqual(labels, ['3:20 PM', '3:25 PM', '3:30 PM', '3:35 PM']);
    await g.frame.click(`.tm-choice[data-v="${15 * 60 + 20}"]`);
    s = await g.state(); assert.equal(s.feed, 'You forgot the 15 minutes to pack your bag.');
    assert.equal((await strip()).state, 'ready');
    await g.frame.click(`.tm-choice[data-v="${15 * 60 + 35}"]`);
    s = await g.state(); assert.equal(s.settled, true); assert.equal(s.res[3].right, true);
    assert.ok(await g.frame.$eval(`.tm-choice[data-v="${15 * 60 + 35}"]`, b => b.classList.contains('tm-right')));
    await done(); ps = await strip(); assert.deepEqual(ps.times, ['3:05', '3:20', '3:30', '3:35']); assert.equal(ps.ans, '3:35');
    assert.equal((await g.noSideScroll()).ok, true);
    // the run is kept after every settled problem (free play: the game's own save, so it can go on later)
    s = await g.state(); assert.equal(s.res.length, 4); assert.equal(s.save.cur['35.l6'].res.length, 4);
    const prog = (await g.msgs('brb:progress')).at(-1); assert.deepEqual([prog.done, prog.total], [4, 10], 'the platform hears done of total (BRB.setProgress)');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
  // 320 px, dark: the longest strip (six blocks, 10 minutes early) fits with every edge labeled
  const n = await open({ width: 320, height: 700, theme: 'dark' });
  try {
    await n.frame.evaluate(() => window.__brbTest.tmStart('35', 'l6', 0));
    for (let i = 0; i < 8; i++) { await n.frame.evaluate(() => window.__brbTest.tmRight()); await n.frame.click('#tm-next'); }
    let r = await n.noSideScroll(); assert.equal(r.ok, true, JSON.stringify(r));
    await n.frame.evaluate(() => window.__brbTest.tmRight());
    await n.until(() => document.getElementById('tm-ps').dataset.state === 'done', null, 15_000);
    assert.deepEqual((await n.frame.evaluate(psRead)).times, ['7:20', '7:40', '7:50', '8:00', '8:05', '8:20', '8:30']);
    // no two labels in a row (the times above the bar, the minutes under it) touch, and none starts before the bar
    const t = await n.frame.$$eval('.tm-ps-t, .tm-ps-m', xs => xs.map(x => { const b = x.getBoundingClientRect(); return { s: x.textContent, l: b.left, r: b.right, top: Math.round(b.top), x0: document.querySelector('.tm-ps-row').getBoundingClientRect().left }; }));
    for (const a of t) { assert.ok(a.l >= a.x0 - 0.5, `${a.s} starts on the bar`); for (const b of t) if (a !== b && a.top === b.top) assert.ok(a.r <= b.l || b.r <= a.l, `labels ${a.s} and ${b.s} do not touch`); }
    r = await n.noSideScroll(); assert.equal(r.ok, true, JSON.stringify(r));
    await n.shot('plan-zoo-after-320-dark');
    assert.equal(n.errors.length, 0, n.errors.join('\n'));
  } finally { await n.ctx.close(); }
});

test('Plan Ahead, the calm bar: Grandma (leave) counts only the trip at an unhurried pace and ends on the answer; reduced motion ends there at once; a plan with only the trip', { skip, timeout: 120_000 }, async () => {
  const toGrandma = async g => {
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l6', 0));
    for (let i = 0; i < 6; i++) { await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next'); }
    const s = await g.state(); assert.equal(s.problem.place, 'grandma'); assert.equal(s.problem.ask, 'leave');
  };
  const end = { times: ['4:10', '4:20', '4:35', '4:45', '4:50', '5:10'], on: [3, 4], ans: '4:45' };
  const g = await open({ width: 390, height: 844 });
  try {
    await toGrandma(g);
    let ps = await g.frame.evaluate(psRead);
    assert.deepEqual(ps.times, ['', '', '', '?', '', '5:10']); assert.equal(ps.minOpacity, 1);
    assert.deepEqual(ps.mins, ['10 min', '15 min', '10 min', '5 min', '20 min']);
    assert.match(await g.frame.textContent('.tm-ps-cap'), /🏡\s*5:10/);
    // the "?" pin stands on the edge between getting ready and the trip, its stem in the bar
    const pin = await g.frame.evaluate(() => {
      const p = document.querySelector('.tm-ps-pin'), b = document.getElementById('tm-ps-b3').getBoundingClientRect(), r = p.getBoundingClientRect();
      return { edge: b.left, mid: r.left + r.width / 2, stemEnd: r.bottom + parseFloat(getComputedStyle(p, '::after').height), barTop: b.top };
    });
    assert.ok(Math.abs(pin.mid - pin.edge) < 3, JSON.stringify(pin)); assert.ok(pin.stemEnd > pin.barTop + 4, 'the stem goes into the bar');
    await g.frame.evaluate(psWatch);
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    await g.until(() => document.getElementById('tm-ps').dataset.state === 'done', null, 15_000);
    const w = await g.frame.evaluate(() => window.__ps);
    assert.deepEqual(w.on, [4, 3], 'back from the bus ride to the answer, never past it');
    assert.ok(w.ms > 2800 && w.ms < 4500, `about 3 s (${Math.round(w.ms)} ms)`);
    ps = await g.frame.evaluate(psRead);
    assert.deepEqual([ps.times, ps.on, ps.ans], [end.times, end.on, end.ans]); assert.equal(ps.minOpacity, 1);
    assert.equal((await g.noSideScroll()).ok, true);
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
  // reduced motion: the end state at once
  const r = await open({ width: 320, height: 700, reduce: true, theme: 'dark' });
  try {
    await toGrandma(r);
    await r.frame.evaluate(() => window.__brbTest.tmRight());
    const ps = await r.frame.evaluate(psRead);
    assert.equal(ps.state, 'done');
    assert.deepEqual([ps.times, ps.on, ps.ans], [end.times, end.on, end.ans]);
    assert.equal((await r.noSideScroll()).ok, true);
    assert.equal(r.errors.length, 0, r.errors.join('\n'));
  } finally { await r.ctx.close(); }
  // only the trip (no getting ready): the pin is at the bar's start
  const t = await open({ width: 320, height: 700 });
  try {
    await toGrandma(t);
    await t.frame.evaluate(() => { const p = window.__brbTest.tmState().problem; p.steps = []; p.t = p.ev - 25; window.__brbTest.tmProblem(p); });
    let ps = await t.frame.evaluate(psRead);
    assert.deepEqual(ps.times, ['?', '', '5:10']);
    await t.frame.evaluate(() => window.__brbTest.tmRight());
    await t.until(() => document.getElementById('tm-ps').dataset.state === 'done', null, 15_000);
    ps = await t.frame.evaluate(psRead);
    assert.deepEqual([ps.times, ps.on, ps.ans], [['4:45', '4:50', '5:10'], [0, 1], '4:45']);
    assert.equal((await t.noSideScroll()).ok, true);
    assert.equal(t.errors.length, 0, t.errors.join('\n'));
  } finally { await t.ctx.close(); }
});

test('Plan Your Day: one story of each kind played at 390 px (every duration on the screen, each mistake named), then all ten at 320 px dark', { skip, timeout: 200_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  const feedIs = async want => { const s = await g.state(); assert.equal(s.feed, want); };
  const pick = v => g.frame.click(`.tm-choice[data-v="${v}"]`);
  const labels = () => g.frame.$$eval('.tm-choice', xs => xs.map(x => x.textContent.trim()));
  const side = async () => assert.equal((await g.noSideScroll()).ok, true);
  try {
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l5', 0));
    // (1) does it all fit? place the three tiles on the time line, then Yes or No
    let s = await g.state(); assert.equal(s.problem.type, 'sched');
    assert.deepEqual(await g.frame.$$eval('.tm-tile', xs => xs.map(x => x.textContent)), ['📚 Homework20 minutes', '🍎 Snack15 minutes', '📖 Reading15 minutes']);
    await side(); await g.shot('day-sched-before-390');
    for (let i = 0; i < 3; i++) await g.frame.click(`#tm-tile${i}`);
    assert.match(await g.frame.textContent('.tm-msg'), /It ends at 3:50 PM\./);
    // Yes or No: a wrong pick shows the answer at once with why, and Next (no retry with one button left)
    await pick('no'); await feedIs("It all ends at 3:50 PM, before 4:00 PM, so it fits. The answer is yes. Let's go on.");
    s = await g.state(); assert.equal(s.settled, true); assert.equal(s.res[0].right, false); assert.equal(s.tries, 1);
    assert.deepEqual(await g.frame.$$eval('.tm-choice', xs => xs.map(x => [x.dataset.v, x.disabled, x.classList.contains('tm-right')])), [['yes', true, true], ['no', true, false]]);
    assert.ok(await g.frame.isVisible('#tm-next')); assert.equal(await g.frame.isVisible('#tm-check'), false);
    await side(); await g.shot('day-sched-after-390');
    await g.frame.click('#tm-next');
    // (2) minutes left over: the show, the chores, the clock now; four lengths
    s = await g.state(); assert.equal(s.problem.type, 'spare');
    assert.match(await g.frame.textContent('.tm-plan-list'), /Your favorite show starts at 4:45 PM\..*Your chores take 15 minutes\./s);
    assert.match(await g.frame.textContent('.tm-day-now'), /Now: 4:10 PM/);
    assert.deepEqual((await labels()).sort(), ['20 minutes', '25 minutes', '35 minutes', '50 minutes']);
    await side(); await g.shot('day-spare-before-390');
    await pick(35); await feedIs('From 4:10 PM to 4:45 PM is 35 minutes. Take away the 15 minutes you are busy.');
    await g.shot('day-spare-wrong-390');
    await pick(20); s = await g.state(); assert.equal(s.settled, true); assert.equal(s.res[1].right, true);
    await side(); await g.shot('day-spare-after-390');
    await g.frame.click('#tm-next');
    // (3) both in the free minutes: exactly 45 of 45 fits
    s = await g.state(); assert.equal(s.problem.type, 'bud');
    assert.match(await g.frame.textContent('.tm-bubble'), /You have 45 free minutes\..*Homework takes 25 minutes\..*Playing a game takes 20 minutes\..*Can you fit both into your free time\?/s);
    await side(); await g.shot('day-bud-before-390');
    await pick('yes'); s = await g.state(); assert.equal(s.res[2].right, true);
    await side(); await g.shot('day-bud-after-390');
    await g.frame.click('#tm-next');
    // (4) which start time: four times, only one gets it all done by dinner
    s = await g.state(); assert.equal(s.problem.type, 'when');
    assert.match(await g.frame.textContent('.tm-plan-list'), /Dinner is at 5:50 PM\..*Homework takes 20 minutes\..*Reading takes 15 minutes\./s);
    assert.deepEqual((await labels()).sort(), ['5:15 PM', '5:30 PM', '5:35 PM', '6:25 PM']);
    await side(); await g.shot('day-when-before-390');
    await pick(18 * 60 + 25); await feedIs('That is after 5:50 PM. Count back 35 minutes from 5:50 PM, not on.');
    await g.shot('day-when-wrong-390');
    await pick(17 * 60 + 15); s = await g.state(); assert.equal(s.settled, true); assert.equal(s.res[3].right, true);
    assert.ok(await g.frame.$eval(`.tm-choice[data-v="${17 * 60 + 15}"]`, b => b.classList.contains('tm-right')));
    await side(); await g.shot('day-when-after-390');
    await g.frame.click('#tm-next');
    // (5) leave for school: set the clock
    s = await g.state(); assert.equal(s.problem.type, 'leave');
    await side(); await g.shot('day-leave-before-390');
    await g.frame.evaluate(() => window.__brbTest.tmAnswer({ t: 8 * 60 + 30, pm: false }));
    await feedIs('That is when school starts. Take away the 15 minutes of walking.');
    await g.frame.evaluate(() => window.__brbTest.tmClockAt(8 * 60 + 10));
    await g.frame.focus('.tm-clock.tm-live'); await g.p.keyboard.press('m');
    for (let i = 0; i < 5; i++) await g.p.keyboard.press('ArrowRight');
    await g.frame.click('#tm-check'); s = await g.state(); assert.equal(s.settled, true); assert.equal(s.clock, 8 * 60 + 15);
    await side(); await g.shot('day-leave-after-390');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
  // 320 px, dark: all ten fit with no sideways scroll, answered and not
  const n = await open({ width: 320, height: 640, theme: 'dark' });
  try {
    await n.frame.evaluate(() => window.__brbTest.tmStart('35', 'l5', 0));
    for (let i = 0; i < 10; i++) {
      let r = await n.noSideScroll(); assert.equal(r.ok, true, `#${i} ${JSON.stringify(r)}`);
      if (i === 7 || i === 8) await n.shot(`day-${i === 7 ? 'spare' : 'when'}-before-320-dark`);
      await n.frame.evaluate(() => window.__brbTest.tmRight());
      r = await n.noSideScroll(); assert.equal(r.ok, true, `#${i} answered ${JSON.stringify(r)}`);
      if (i === 7 || i === 8) await n.shot(`day-${i === 7 ? 'spare' : 'when'}-after-320-dark`);
      if (i < 9) await n.frame.click('#tm-next');
    }
    assert.equal(n.errors.length, 0, n.errors.join('\n'));
  } finally { await n.ctx.close(); }
});

test('Hint after a mistake: the feedback stays and the next step shows under it, said the same; before any answer the level\'s hint', { skip, timeout: 120_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    // K-2 O'clock, problem 1 (3:00): the hint before any answer is the level's first step
    await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k1', 0));
    let s = await g.state(); assert.equal(s.problem.type, 'read');
    const t = s.problem.t, wrong = s.problem.choices.find(x => x % 60 === 30);
    await g.frame.click('#tm-hint');
    s = await g.state(); assert.equal(s.hint, "The long hand points to the 12 for o'clock."); assert.equal(s.feed, '');
    // a long hand slip: its feedback, then Hint gives the next step beside it, not the level's hint again
    await g.frame.click(`#tm-c${s.problem.choices.indexOf(wrong)}`);
    s = await g.state();
    assert.equal(s.feed, 'Look at the long hand again. Is it on the 12 or on the 6?'); assert.equal(s.hint, '', 'the earlier hint is gone with the new feedback');
    await g.frame.click('#tm-hint');
    s = await g.state();
    const h = Math.floor(t / 60) || 12, picked = `${Math.floor(wrong / 60) || 12}:30`;
    assert.equal(s.feed, 'Look at the long hand again. Is it on the 12 or on the 6?', 'the mistake\'s feedback is still there');
    assert.equal(s.hint, `You picked ${picked}. The long hand shows the minutes. On the 12 it is o'clock. On the 6 it is half past.`);
    assert.ok(await g.frame.isVisible('#tm-hintline') && await g.frame.isVisible('.tm-feed.tm-bad'), 'both on the screen');
    // the voice says the same: the feedback, then the hint
    assert.deepEqual(s.spoken.slice(-3).map(x => x.k), ['fb.k.longTry', 'h.saidPick', 'h.k.longWhich']);
    await g.frame.click('#tm-hint');
    s = await g.state(); assert.equal(s.hint, `You picked ${picked}. The short hand points right at the ${h}.`, 'the next press, the next step');
    await g.frame.evaluate(() => window.__brbTest.tmRight());
    s = await g.state(); assert.equal(s.hint, '', 'settled: the praise alone');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

test('Order your day: 4 quick taps in about 300 ms, fingers overlapping or not, all land in order', { skip, timeout: 120_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    for (const overlap of [false, true]) {
      await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k4', 0));
      const s = await g.state(); assert.equal(s.problem.type, 'order'); assert.equal(s.problem.acts.length, 5);
      const pts = [];
      for (let i = 0; i < 4; i++) { const b = await g.frame.locator(`#tm-c${i}`).boundingBox(); pts.push({ x: b.x + b.width / 2, y: b.y + b.height / 2, id: i + 1 }); }
      const cdp = await g.ctx.newCDPSession(g.p);
      const T = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      const t0 = Date.now();
      if (overlap) {
        // each finger lands before the one before it lifts: the browser makes no click for these
        for (let i = 0; i < 4; i++) { await T('touchStart', pts.slice(0, i + 1)); await g.p.waitForTimeout(40); }
        await T('touchEnd', []);
      } else for (const q of pts) { await T('touchStart', [q]); await T('touchEnd', []); await g.p.waitForTimeout(60); }
      const ms = Date.now() - t0;
      await cdp.detach();
      assert.ok(ms < 600, `${ms} ms`);
      const placed = await g.frame.$$eval('.tm-slot.tm-filled', xs => xs.map(x => x.lastChild.textContent));
      const want = s.problem.acts.slice(0, 4).map(a => ({ wake: 'Wake up', breakfast: 'Eat breakfast', school: 'Go to school', home: 'Come home from school', dinner: 'Eat dinner', bed: 'Go to bed' })[a]);
      assert.deepEqual(placed, want, `${overlap ? 'overlapping' : 'quick'} taps: every one placed, in the order tapped`);
    }
    // a mouse click still works once (no double count from pointerup and click)
    await g.frame.evaluate(() => window.__brbTest.tmStart('k2', 'k4', 0));
    await g.frame.click('#tm-c0');
    assert.equal(await g.frame.$$eval('.tm-slot.tm-filled', xs => xs.length), 1);
    await g.p.touchscreen.tap(...await g.frame.locator('#tm-c1').boundingBox().then(b => [b.x + b.width / 2, b.y + b.height / 2]));
    assert.equal(await g.frame.$$eval('.tm-slot.tm-filled', xs => xs.length), 2, 'a plain tap counts once');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});

test('the action bar: Hint and Check stay in sight at the foot of the screen on tall problems at 320, 390, 500 px and on a desktop, light and dark; nothing is hidden under it', { skip, timeout: 200_000 }, async () => {
  for (const [width, height, theme] of [[320, 568, 'light'], [390, 844, 'dark'], [500, 800, 'light'], [500, 700, 'dark'], [1280, 720, 'light']]) {
    const g = await open({ width, height, theme });
    try {
      for (const [band, part, n] of [['35', 'l6', 8], ['k2', 'k4', 0], ['35', 'l5', 3]]) {
        await g.frame.evaluate(([b, pt, k]) => { window.__brbTest.tmStart(b, pt, 0); for (let i = 0; i < k; i++) { window.__brbTest.tmRight(); document.getElementById('tm-next').click(); } }, [band, part, n]);
        await g.p.waitForTimeout(150);
        const r = await g.frame.evaluate(() => {
          const bar = document.querySelector('.tm-actions.tm-sticky'), cs = getComputedStyle(bar), chk = document.getElementById('tm-check').getBoundingClientRect(), hint = document.getElementById('tm-hint').getBoundingClientRect();
          return { pos: cs.position, bg: cs.backgroundColor, border: cs.borderTopWidth, ih: innerHeight, chk: chk.bottom, hint: hint.bottom, tall: document.documentElement.scrollHeight > innerHeight, card: getComputedStyle(bar.parentNode).backgroundColor };
        });
        const tag = `${width}x${height} ${theme} ${part}#${n + 1}`;
        assert.equal(r.pos, 'sticky', tag); assert.equal(r.bg, r.card, `${tag}: the card's own background`); assert.equal(r.border, '2px', `${tag}: a top line`);
        assert.ok(r.chk <= r.ih && r.hint <= r.ih, `${tag}: Check and Hint in sight (${r.chk} of ${r.ih})`);
        // scrolled to the end, the last content sits above the bar, not under it
        await g.frame.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await g.p.waitForTimeout(80);
        const under = await g.frame.evaluate(() => {
          const bar = document.querySelector('.tm-actions.tm-sticky').getBoundingClientRect();
          return [...document.querySelectorAll('.tm-stage button, .tm-stage .tm-ps, .tm-feed')].filter(e => e.getClientRects().length).some(e => { const q = e.getBoundingClientRect(); return q.bottom > bar.top + 1 && q.top < bar.bottom; });
        });
        assert.equal(under, false, `${tag}: nothing under the bar at the end`);
        // a wrong answer's feedback is scrolled up into sight above the bar
        await g.frame.evaluate(() => window.scrollTo(0, 0));
        if (r.tall && part === 'l6') {
          await g.frame.evaluate(() => { const p = window.__brbTest.tmState().problem; window.__brbTest.tmAnswer(p.ask === 'ontime' ? (p.ans === 'yes' ? 'no' : 'yes') : { t: (p.t + 30) % 720, pm: p.t >= 720 }); });
          await g.p.waitForTimeout(700);
          const fb = await g.frame.evaluate(() => { const f = document.querySelector('.tm-feed.tm-bad').getBoundingClientRect(), bar = document.querySelector('.tm-actions.tm-sticky').getBoundingClientRect(); return { f: f.bottom, bar: bar.top }; });
          assert.ok(fb.f <= fb.bar + 1, `${tag}: the feedback is above the bar (${fb.f} / ${fb.bar})`);
        }
      }
      assert.equal(g.errors.length, 0, g.errors.join('\n'));
    } finally { await g.ctx.close(); }
  }
});

test('a teacher\'s set never writes over the level\'s own record: kept beside it, the map\'s best never more than its max, an old broken save mended', { skip, timeout: 200_000 }, async () => {
  const own = { best: 23, max: 24, right: 8 };
  // played normally first (8 problems, 24 stars), then a 4-problem set of the same level from the lesson player
  const g = await open({ width: 390, height: 844, save: { 'time-master-v1': JSON.stringify({ band: '35', prog: { '35.l1': own }, runs: { '35.l1': 1 } }) }, set: { id: SETID, items: [{ b: '35', p: ['l1'], n: 4, s: 0 }], mine: false } });
  try {
    await g.screenIs('intro');
    await g.frame.click('#tm-go');
    for (let i = 0; i < 4; i++) { await g.frame.evaluate(() => window.__brbTest.tmRight()); if (i < 3) await g.frame.click('#tm-next'); }
    let s = await g.state();
    assert.equal(s.n, 4); assert.equal(s.settled, true);
    assert.deepEqual(s.save.prog['35.l1'], own, 'the level\'s own record is untouched');
    assert.deepEqual(s.save.sets['35.l1'], { best: 12, max: 12, right: 4 }, 'the set\'s result is kept beside it');
    await g.p.waitForTimeout(700);
    const sent = JSON.parse((await g.msgs('brb:save')).at(-1).data['time-master-v1']);
    assert.deepEqual(sent.prog['35.l1'], own, 'and so is the save the platform gets');
    await g.frame.evaluate(() => window.__brbTest.tmMap('35'));
    assert.match(await g.frame.textContent('#tm-part-l1'), /23 of 24 stars/);
    // level 2 is open: its line is a description, not its title again
    const l2 = await g.frame.textContent('#tm-part-l2 .tm-lv-text small');
    assert.equal(l2, 'Read and set the hands at 15 and 45 minutes');
    assert.notEqual(l2, await g.frame.textContent('#tm-part-l2 .tm-lv-text b'));
    await g.shot('map-l2-subtitle-390');
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
  // a save an earlier set already broke ("23 of 12 stars"): the max comes back from the level's own run
  const b = await open({ width: 390, height: 844, save: { 'time-master-v1': JSON.stringify({ band: '35', prog: { '35.l1': { best: 23, max: 12, right: 4 }, '35.l2': { best: 99, max: 24, right: 30 } } }) } });
  try {
    await b.frame.evaluate(() => window.__brbTest.tmMap('35'));
    assert.match(await b.frame.textContent('#tm-part-l1'), /23 of 24 stars/);
    assert.match(await b.frame.textContent('#tm-part-l2'), /24 of 24 stars/, 'never more than the max');
    const s = await b.state();
    assert.deepEqual(s.save.prog['35.l1'], { best: 23, max: 24, right: 4 });
    assert.equal(b.errors.length, 0, b.errors.join('\n'));
  } finally { await b.ctx.close(); }
});

test('the first miss never says the answer: elapsed time counts on from the start, a Yes or No miss shows the answer at once', { skip, timeout: 120_000 }, async () => {
  const g = await open({ width: 390, height: 844 });
  try {
    // Elapsed Time, problem 1: 9:00 AM to 9:45 AM, how long? 30 minutes is a miss
    await g.frame.evaluate(() => window.__brbTest.tmStart('35', 'l4', 0));
    let s = await g.state(); assert.equal(s.problem.ask, 'd');
    await g.frame.evaluate(() => window.__brbTest.tmAnswer(30));
    s = await g.state();
    assert.equal(s.feed, 'Start at 9:00 AM and count on to 9:45 AM. How many minutes go by?');
    assert.doesNotMatch(s.feed, /45 minutes/); assert.equal(s.settled, false); assert.equal(s.tries, 1);
    await g.shot('elapsed-first-miss-390');
    // the second miss: now the answer is shown
    await g.frame.evaluate(() => window.__brbTest.tmAnswer(50));
    s = await g.state(); assert.equal(s.settled, true); assert.match(s.feed, /The answer is 45 minutes\. Let's go on\.$/);
    // K-2 Order your day's short or long: two answers, so a miss shows the answer at once
    await g.frame.evaluate(() => window.__brbTest.tmProblem({ type: 'len', thing: 'song', ans: 'short' }));
    await g.frame.click('.tm-choice[data-v="long"]');
    s = await g.state(); assert.equal(s.settled, true);
    assert.equal(s.feed, "You could do it while a song plays. It takes a short time. Let's go on.");
    assert.equal(g.errors.length, 0, g.errors.join('\n'));
  } finally { await g.ctx.close(); }
});
