// Grammar Lab, audit 7 (docs/decisions.md "Audit 7 fixes (29 Nov)"), played in the real page in Chromium:
//   GL-1: the mastery screen and the counter count real misses only. A question a level takes to end on two right in a
//         row is not a miss: one miss on a level's last question is "plus 1 for a miss and 1 to end a level on two
//         right in a row", never "plus 2 for misses"; three misses say 3.
//   GL-2: look back says "Fixed after a hint" only when the hint was opened, and "Fixed on another try" when not.
// Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { createApp } = await import('../../server/app.js');
const { config } = await import('../../server/config.js');
const { q } = await import('../../server/db.js');
const auth = await import('../../server/auth.js');
const GL = await import('../../server/services/grammar-lab.js');
const M = await import('../../server/services/grammar-lab-mastery.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }

let browser = null, server = null, base = '', skip = !pw ? 'needs Playwright' : false;
test.before(async () => {
  config.grammarLab = true; config.grammarLabUsers = ['*'];
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0;
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } config.grammarLab = false; config.grammarLabUsers = []; });

const BAND = 'k-2', UNIT = 'commas', T = 'commas-in-a-series';
let n = 0;
const newKid = async () => await auth.createUser({ username: `gla7${Date.now() % 1e6}x${++n}`, password: 'correct-horse-12', displayName: 'Kid' });
const sessionCookie = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); const at = c.indexOf('='); return { name: c.slice(0, at), value: c.slice(at + 1), url: base }; };
const master = async (u, id) => await q.run("INSERT INTO course_progress(user_id, course, step, band, read_at, checked_at, check_score, played_at, completed_at) VALUES (?, 'grammar-lab', ?, 'k-2', 1, 1, 0, NULL, 1) ON CONFLICT(user_id, course, step) DO UPDATE SET band=excluded.band, read_at=excluded.read_at, checked_at=excluded.checked_at, check_score=excluded.check_score, played_at=excluded.played_at, completed_at=excluded.completed_at", u.id, id);
const openUp = async u => { const p = GL.pathway(UNIT, BAND); for (const id of p.topics.slice(0, p.topics.indexOf(T))) await master(u, id); };
const onScreen = async u => GL.questionFor(GL.topic(T), await GL.currentRun(u, T));
const itemOf = id => GL.topic(T).items.find(x => x.id === id);

test('the mastery rule: a question that ends a level on two right in a row is not a miss', () => {
  // one miss on a level's last question: the level takes 6 (one for the miss, one to end on two right in a row)
  const s = M.newRun({ items: 12, seed: 'a7' });
  for (const r of ['right', 'right', 'right', 'wrong', 'right', 'right', 'right']) M.answer(s, r);
  let sm = M.summary(s);
  assert.deepEqual([sm.added, sm.misses, sm.extra, sm.levelsDone], [2, 1, 1, 1]);
  // a miss early in a level adds only the question it missed
  const e = M.newRun({ items: 12, seed: 'a7b' });
  for (const r of ['right', 'wrong', 'right', 'right', 'right', 'right']) M.answer(e, r);
  sm = M.summary(e);
  assert.deepEqual([sm.added, sm.misses, sm.extra, sm.levelsDone], [1, 1, 0, 1]);
  // the hint: kept on the missed question's history only when it was opened
  const h = M.newRun({ items: 12, seed: 'a7c' });
  M.answer(h, 'wrong'); M.answer(h, 'right', { hinted: true });
  M.answer(h, 'wrong'); M.answer(h, 'right');
  assert.deepEqual(h.history.map(x => [x.ok, !!x.hint]), [[false, true], [false, false]]);
});

/** One tap on a gap that takes no comma: a wrong answer. */
async function answerWrong(page, u) {
  const qn = await onScreen(u), it = itemOf(qn.id), ok = new Set([...it.answer, ...(it.optional || [])]);
  const g = [...Array(qn.words.length - 1).keys()].find(k => !ok.has(k));
  await page.click(`#gl-sentence .gl-gap[data-g="${g}"]`);
  await page.click('#gl-submit');
}
async function answerRight(page, u) {
  const it = itemOf((await onScreen(u)).id);
  for (const g of it.answer) await page.click(`#gl-sentence .gl-gap[data-g="${g}"]`);
  await page.click('#gl-submit');
}
/** Play the topic in the page to mastery, missing on the questions numbered in `miss` (the counter on screen); the
 *  hint is opened for the misses numbered in `hint`. Returns the header's "+N" lines seen on the way. */
async function play(page, u, { miss, hint = [] }) {
  const seen = [];
  for (let i = 0; i < 40; i++) {
    if (await page.isVisible('#gl-done')) return seen;
    const sm = GL.summaryOf(await GL.currentRun(u, T));
    const answered = page.waitForResponse(r => r.url().endsWith(`/topic/${T}/answer`));
    if (miss.includes(sm.counter) && !sm.missed) {
      await answerWrong(page, u); await answered;
      await page.waitForSelector('#gl-notice.gl-notice-wrong:not([hidden])');
      seen.push(await page.textContent('#gl-added'));
      if (hint.includes(sm.counter)) { await page.click('#gl-hint-btn'); await page.waitForSelector('#gl-hint:not([hidden])'); }
      continue;
    }
    await answerRight(page, u);
    const r = await (await answered).json();
    if (r.mastered) { await page.waitForSelector('#gl-done:not([hidden])', { timeout: 10e3 }); return seen; }
    if (r.levelDone !== null) { await page.click('#gl-level-next', { timeout: 10e3 }); await page.waitForSelector('#gl-level', { state: 'hidden' }); }
    else await page.waitForSelector('#gl-correct', { state: 'hidden', timeout: 6000 });
    if (await page.isVisible('#gl-added')) seen.push(await page.textContent('#gl-added'));
  }
  throw new Error('not mastered');
}
async function pageAs(user, viewport) {
  const ctx = await browser.newContext({ viewport, ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addCookies([await sessionCookie(user.id)]);
  await ctx.addInitScript(() => { try { localStorage.setItem('gl:tip-seen', '1'); } catch { /* storage off */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
const lookBack = async page => {
  await page.goto(`${base}/courses/grammar-lab/${BAND}/${UNIT}/${T}/review`);
  return page.locator('.gl-review li.gl-fixed .gl-review-s').allTextContents();
};

test('GL-1, GL-2: one miss on a level\'s last question, fixed without the hint', { skip, timeout: 180e3 }, async () => {
  const kid = await newKid(); await openUp(kid);
  const { ctx, page, errors } = await pageAs(kid, { width: 390, height: 844 });
  await page.goto(`${base}/courses/grammar-lab/${BAND}/${UNIT}/${T}`);
  await page.click('#gl-go'); await page.click('#gl-card-go');
  await page.waitForSelector('#gl-quiz:not([hidden])');
  const seen = await play(page, kid, { miss: [4] });
  assert.deepEqual([...new Set(seen)], ['+1 for a miss'], 'the counter says one miss, all the way (never +2)');
  assert.equal(await page.textContent('#gl-done-n'), 'You answered 14 questions. That is 12 questions, plus 1 for a miss and 1 to end a level on two right in a row.');
  assert.equal(await page.textContent('#gl-done-acc'), '13 of 14 right on the first try');
  assert.deepEqual(await lookBack(page), ['Fixed on another try'], 'no hint was opened');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('GL-1, GL-2: three misses, the hint opened for one of them', { skip, timeout: 240e3 }, async () => {
  const kid = await newKid(); await openUp(kid);
  const { ctx, page, errors } = await pageAs(kid, { width: 1280, height: 800 });
  await page.goto(`${base}/courses/grammar-lab/${BAND}/${UNIT}/${T}`);
  await page.click('#gl-go'); await page.click('#gl-card-go');
  await page.waitForSelector('#gl-quiz:not([hidden])');
  const seen = await play(page, kid, { miss: [2, 7, 9], hint: [7] });
  assert.deepEqual([...new Set(seen)], ['+1 for a miss', '+2 for misses', '+3 for misses']);
  const sm = GL.summaryOf(await GL.currentRun(kid, T));
  assert.equal(sm.misses, 3);
  const row = sm.extra ? ` and ${sm.extra} to end ${sm.extra === 1 ? 'a level' : 'levels'} on two right in a row` : '';
  assert.equal(await page.textContent('#gl-done-n'), `You answered ${sm.counter} questions. That is 12 questions, plus 3 for misses${row}.`);
  assert.equal(sm.counter, 12 + 3 + sm.extra, 'the sum adds up');
  assert.equal(await page.textContent('#gl-done-acc'), `${sm.counter - 3} of ${sm.counter} right on the first try`);
  assert.deepEqual(await lookBack(page), ['Fixed on another try', 'Fixed after a hint', 'Fixed on another try']);
  assert.deepEqual(errors, []);
  await ctx.close();
});
