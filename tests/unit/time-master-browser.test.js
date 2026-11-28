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
    const g = await open({ width, height: 800, theme, canAssign: true, print: true, guest: width === 320 });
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
          if (part !== 'gm') {
            await g.frame.evaluate(() => window.__brbTest.tmRight()); await g.frame.click('#tm-next');
            await g.frame.evaluate(() => window.__brbTest.tmRight()); await look(`${band}-${part}-2`);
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
