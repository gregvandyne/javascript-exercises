// Students: Home, Study tools, Me in a real browser (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)"), at
// 1440 (desktop) and 390 (phone), light and dark: the big labelled tabs (labels shown, never icons alone), no sideways
// scroll, tap targets of 44px or more, Home's parts (To do across two classes, My desk dark while live and greyed
// otherwise, Join a live activity, My points with the class goal, My progress, History), All done, Study tools, Me,
// Edit my character, /hr's class picker, and the teacher's points widget with its class goal. KIDSHOTS=<dir> also saves
// screenshots there. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { qa } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const D = await import('../../server/services/dash.js');
const L = await import('../../server/services/lessons.js');
const P = await import('../../server/services/progress.js');
const G = await import('../../server/services/games.js');
const GF = await import('../../server/services/game-folders.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.KIDSHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

await seed({ quiet: true });
const boss = await createUser({ username: 'KsbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Maple Grove School' })).school;
// The school's own time zone, so every page dates things the same way (with none set the class screen uses the device's).
await S.updateSchool(boss, oak.id, { settings: { timeZone: 'America/New_York' } });
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Rivera', role: 'teacher' })).user.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const maths = (await S.createClass(boss, oak.id, { name: 'Maths 4B', grade: '4', teacherId: teacher.id })).class;
const reading = (await S.createClass(boss, oak.id, { name: 'Reading Club', grade: '4', teacherId: teacher.id })).class;
const mk = async (roster, shown, avatar = '🦊') => { const r = await S.createSchoolAccount(boss, oak.id, { rosterName: roster }); await qa.run('UPDATE users SET display_name=?, avatar=?, color=? WHERE id=?', shown, avatar, '#2f6bff', r.user.id); return await getUser(r.user.id); };
const maya = await mk('Maya Test', 'Maya'), sam = await mk('Sam Test', 'Sam', '🐢');
for (const c of [maths, reading]) await S.addToClass(boss, c.id, maya.id, 'student');
await S.addToClass(boss, maths.id, sam.id, 'student');
// A full class, so the scoreboard's list has to scroll (its last row must never sit under anything).
for (let i = 0; i < 14; i++) await S.addToClass(boss, maths.id, (await mk(`Kid${i} Test`, `Kid ${i}`)).id, 'student');
const kid = await createUser({ username: 'KsbKid', password: 'rainbow-77', avatar: '🐙' });
// Work: three activities across both classes (due at different days), one finished with a score.
const day = n => Date.now() + n * 864e5;
const give = async (c, slug, due) => { const g = await G.getGameBySlug(slug); const r = await GF.assignGame(teacher, c.id, g.id, { dueAt: new Date(day(due)).toISOString().slice(0, 10) }); assert.ok(r.ok, slug); };
await give(maths, 'fraction-factory', 0); await give(reading, 'word-hunt', 3); await give(maths, 'sum-racer', 6); await give(maths, 'garden-count', -2);
const done = (await L.classPlan(maths.id)).flatMap(g => g.lessons).find(cl => /Garden/.test(cl.title));
const step = (await L.steps(done.lesson_id))[0];
await P.gameScore(maya, done.id, step.id, 9, '', false, 10);
await qa.run("UPDATE step_progress SET status='done' WHERE class_lesson_id=? AND user_id=?", done.id, maya.id);
// Points and the class goal.
for (const [user, reason] of [[maya.id, 'teamwork'], ['class', 'effort'], [maya.id, 'creative'], ['class', 'kind']]) await D.pointsAction(teacher, await S.getClass(maths.id), { action: 'award', user, reason });
await D.goalAction(teacher, await S.getClass(maths.id), { action: 'set', name: 'a movie afternoon', target: 20 });
for (let i = 0; i < 6; i++) await D.pointsAction(teacher, await S.getClass(maths.id), { action: 'award', user: 'class', reason: 'teamwork' });
await D.createLayout(teacher, await S.getClass(maths.id), { name: 'Points', widgets: [{ id: 'pts', type: 'score', x: 0, y: 0, w: 6, h: 5, s: { mode: 'students' } }] });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

const SIZES = { desktop: { width: 1440, height: 900 }, laptop: { width: 1280, height: 1000 }, phone: { width: 390, height: 844 } };
async function open(who, path, size, { dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: SIZES[size], deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', hasTouch: size === 'phone', isMobile: size === 'phone' });
  await ctx.addCookies([{ name: (await cookieOf(who.id)).split('=')[0], value: (await cookieOf(who.id)).split('=')[1], url: BASE }]);
  const page = await ctx.newPage();
  const r = await page.goto(BASE + path, { waitUntil: 'networkidle' });
  return { ctx, page, status: r.status() };
}
async function shot(page, name) {
  if (!SHOTS) return;
  // The phone's fixed tab bar sits at the end of a full-page picture, not over the middle of it.
  await page.addStyleTag({ content: 'body{position:relative}.tabbar{position:absolute!important;bottom:0!important}' });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
/** The checks every student page passes: no sideways scroll; the three tabs with their words showing; 44px targets. */
async function common(page, size, label) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  assert.ok(m.sw <= m.cw + 1, `${label}: no sideways scroll (${m.sw} > ${m.cw})`);
  const bar = size === 'phone' ? '.tabbar .tab' : '.topnav .navlink';
  const tabs = await page.$$eval(bar, els => els.map(e => { const r = e.getBoundingClientRect(), t = e.querySelector('.tab-t') || e; return { text: e.textContent.trim(), w: r.width, h: r.height, shown: getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().width > 0 }; }));
  assert.deepEqual(tabs.map(x => x.text.replace(/\d+$/, '').replace(/^[^\p{L}]+/u, '').trim()), ['Home', 'Study tools', 'Me'], `${label}: the tabs (the avatar before Me)`);
  for (const x of tabs) { assert.ok(x.shown, `${label}: ${x.text}'s words show`); assert.ok(x.h >= 44 && x.w >= 44, `${label}: ${x.text} is ${x.w}x${x.h}`); }
  const small = await page.$$eval('main a.btn, main button.btn, main .tls-go, main .me-row, main .kh-start', els => els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map(e => `${e.textContent.trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}`));
  assert.deepEqual(small, [], `${label}: every button 44px or more`);
  assert.equal(await page.$('.topsearch, .joinnow, [data-acctpick]'), null, `${label}: no search, Join or account menu in the bar`);
}

test('Home at 1440 and 390: To do across two classes, the desk greyed then live, Join, My points with the goal, progress and history', async t => {
  if (skip) return t.skip(skip);
  for (const size of ['desktop', 'phone']) {
    const { ctx, page, status } = await open(maya, '/home', size);
    assert.equal(status, 200);
    await common(page, size, `home ${size}`);
    assert.equal(await page.locator('#todo .kh-item').count(), 3, 'three open activities, merged');
    assert.equal(await page.locator('#todo .kh-tag').first().textContent().then(x => x.trim()), 'Maths 4B', 'each named with its class (two classes)');
    assert.ok(await page.locator('#my-desk.is-off').isVisible(), 'the desk greyed: class not live');
    assert.ok(await page.locator('#kh-code').isVisible(), 'Join a live activity');
    assert.match(await page.locator('#my-points').textContent(), /Your class earned 8 points together this week[\s\S]*Class goal: a movie afternoon[\s\S]*6 of 20 whole-class points since /);
    assert.equal(await page.locator('#kh-pts-n').textContent(), '2', 'her own points only');
    assert.equal(await page.locator('#kh-awards li').count(), 2, 'her own awards only');
    assert.ok(await page.locator('#my-progress').isVisible()); assert.ok(await page.locator('#history').isVisible());
    await shot(page, `home-notlive-${size}`);
    await ctx.close();
  }
  await H.setLive(teacher, await S.getClass(maths.id), 'start');
  try {
    for (const size of ['desktop', 'phone']) {
      const { ctx, page } = await open(maya, '/home', size);
      assert.ok(await page.locator('#my-desk.is-live').isVisible(), 'live: dark, Open my desk');
      const bg = await page.locator('#my-desk').evaluate(e => getComputedStyle(e).backgroundColor);
      assert.equal(bg, 'rgb(20, 20, 20)', 'the dark card');
      await shot(page, `home-live-${size}`);
      await ctx.close();
    }
    const { ctx, page } = await open(maya, '/home', 'phone', { dark: true });
    await common(page, 'phone', 'home phone dark');
    await shot(page, 'home-live-phone-dark');
    await ctx.close();
  } finally { await H.setLive(teacher, await S.getClass(maths.id), 'end'); }
  // The points filter: This month.
  const { ctx, page } = await open(maya, '/home?points=month#my-points', 'desktop');
  assert.equal(await page.locator('.kh-period a[aria-current="true"]').textContent(), 'This month');
  await ctx.close();
});

test('All done, a kid with no class, Study tools, My activities, Me, Edit my character and /hr\'s picker at 1440 and 390', async t => {
  if (skip) return t.skip(skip);
  const calm = await mk('Calm Test', 'Leo', '🦁');
  await S.addToClass(boss, reading.id, calm.id, 'student');
  const wh = (await L.classPlan(reading.id)).flatMap(g => g.lessons)[0];
  for (const s of await L.steps(wh.lesson_id)) await qa.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, started_at, updated_at) VALUES (?,?,?,'done',?,?) ON CONFLICT DO NOTHING", wh.id, s.id, calm.id, Date.now(), Date.now());   // nothing open for Leo
  const pages = [[calm, '/home', 'home-empty'], [kid, '/home', 'home-kid'], [maya, '/study', 'study'], [maya, '/study/mine', 'study-mine'], [maya, '/me', 'me'], [maya, '/me/character', 'me-character'], [maya, '/hr', 'hr-picker']];
  for (const [who, path, name] of pages) for (const size of ['desktop', 'phone']) {
    const { ctx, page, status } = await open(who, path, size);
    assert.equal(status, 200, `${name} ${size}`);
    if (name !== 'hr-picker') await common(page, size, `${name} ${size}`);
    if (name === 'home-empty') assert.match(await page.locator('#todo').textContent(), /All done!/);
    if (name === 'study') for (const k of ['flashcards', 'crossword', 'mistakeHunt', 'algebra', 'typing']) assert.ok(await page.locator(`[data-tool="${k}"]`).isVisible(), k);
    if (name === 'hr-picker') assert.equal(await page.locator('.hs-minego').count(), 2, 'two desks: which class');
    if (name === 'me') assert.deepEqual(await page.$$eval('.me-row .me-rt > span', els => els.map(e => e.textContent)), ['Friends', 'My favorites', 'My class', 'My class', 'Settings']);
    await shot(page, `${name}-${size}`);
    await ctx.close();
  }
});

test('the teacher\'s points widget shows the class goal and Set a class goal; the projector shows the goal', async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, status } = await open(teacher, `/class/${maths.id}/dashboard`, 'desktop');
  const home = await open(maya, '/home', 'desktop');
  const since = (await home.page.locator('#my-points .kh-goalh').textContent()).match(/since (.+)$/)[1].trim();
  await home.ctx.close();
  assert.equal(status, 200);
  await page.waitForSelector('.dw5-goal:not([hidden])', { timeout: 10000 });
  assert.match(await page.locator('.dw5-goal').first().textContent(), /Class goal: a movie afternoon[\s\S]*6 of 20 whole-class points since /);
  assert.ok((await page.locator('.dw5-goal').first().textContent()).includes(`since ${since}`), `the same day as Home (${since})`);
  assert.match(await page.locator('.dw-points').first().textContent(), /Whole-class points: 8[\s\S]*Students' own points: 2/, 'the widget\'s numbers agree with Home');
  assert.ok(await page.locator('.dw5-goalbtn').first().isVisible(), 'Change goal for the teacher');
  await shot(page, 'dashboard-goal-desktop');
  // At 1280x1000 the goal button is in the top row, never over the list: the list ends above the buttons at its foot.
  const lap = await open(teacher, `/class/${maths.id}/dashboard`, 'laptop');
  await lap.page.waitForSelector('.dw5-goal:not([hidden])', { timeout: 10000 });
  const r = await lap.page.evaluate(() => { const b = s => document.querySelector(s).getBoundingClientRect(); return { list: b('.dw5-plist'), foot: b('.dw-points .dw-foot'), goal: b('.dw5-goalbtn') }; });
  assert.ok(r.list.bottom <= r.foot.top + 1, `the list ends above the foot (${r.list.bottom} > ${r.foot.top})`);
  assert.ok(r.goal.bottom <= r.list.top + 1, 'the goal button is above the list');
  await lap.page.locator('.dw5-plist').evaluate(e => { e.scrollTop = e.scrollHeight; });
  const last = await lap.page.evaluate(() => { const l = document.querySelector('.dw5-plist'), rows = l.querySelectorAll('.dw5-prow'); const a = rows[rows.length - 1].getBoundingClientRect(), b = l.getBoundingClientRect(); return a.bottom <= b.bottom + 1; });
  assert.ok(last, 'the last student row shows whole once scrolled');
  if (SHOTS) await lap.page.screenshot({ path: `${SHOTS}/dashboard-goal-laptop.png` });
  await lap.ctx.close();
  await page.locator('.dw5-goalbtn').first().click();
  await page.waitForSelector('.dw5-goalform');
  await shot(page, 'dashboard-goal-sheet-desktop');
  await ctx.close();
});

test('the notebook button: 44px and see-through on a phone, solid when focused; minimized to a slim tab, remembered for this person', async t => {
  if (skip) return t.skip(skip);
  const { ctx, page } = await open(maya, '/home', 'phone');
  await page.waitForSelector('#nb-btn');
  const b = await page.locator('#nb-btn').evaluate(e => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, op: getComputedStyle(e).opacity }; });
  assert.deepEqual([b.w, b.h, b.op], [44, 44, '0.7'], 'small and see-through while it waits');
  await page.locator('#nb-btn').focus();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#nb-btn')).opacity === '1', null, { timeout: 2000 });   // solid with focus (after its short fade)
  await page.click('#nb-tuck');
  assert.ok(await page.locator('#nb-btn.nb-mini').isVisible(), 'a slim tab at the edge');
  assert.equal(await page.locator('#nb-tuck').isVisible(), false);
  assert.match(await page.locator('#nb-btn').getAttribute('aria-label'), /Show the notebook button/);
  await page.reload({ waitUntil: 'networkidle' });
  assert.ok(await page.locator('#nb-btn.nb-mini').isVisible(), 'remembered after a reload');
  await page.click('#nb-btn');
  assert.equal(await page.locator('#nb-btn.nb-mini').count(), 0, 'a tap on the tab brings the button back');
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('nb-tuck:'))), false);
  await ctx.close();
});

// docs/decisions.md "Students' Home: second recheck (1 Dec)": on a phone the notebook button (and its minimize control)
// rests over the bottom corner of the screen; the Join row keeps a gutter there, so Join is never under it, on first
// load, scrolled to, or resting right at the button's height.
test('Home on a phone: Join is never under the notebook button or its minimize control', async t => {
  if (skip) return t.skip(skip);
  for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await ctx.addCookies([{ name: (await cookieOf(maya.id)).split('=')[0], value: (await cookieOf(maya.id)).split('=')[1], url: BASE }]);
    const page = await ctx.newPage();
    await page.goto(BASE + '/home', { waitUntil: 'networkidle' });
    await page.waitForSelector('#nb-btn');
    const check = async label => {
      const r = await page.evaluate(() => {
        const j = document.querySelector('.kh-joinrow button'), code = document.querySelector('#kh-code'), b = j.getBoundingClientRect();
        const boxes = ['#nb-btn', '#nb-tuck'].map(s => document.querySelector(s)).filter(e => e && e.getClientRects().length).map(e => e.getBoundingClientRect());
        const over = (a, c) => a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom;
        const inView = b.top >= 0 && b.bottom <= innerHeight;
        const hit = inView ? document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) : null;
        return { inView, hit: !inView || !!(hit && (hit === j || j.contains(hit))), clear: boxes.every(x => !over(b, x) && !over(code.getBoundingClientRect(), x)), n: boxes.length };
      });
      assert.equal(r.n, 2, `${label}: the button and its minimize control are there`);
      assert.ok(r.hit, `${label}: the Join button is what a tap at its center reaches`);
      assert.ok(r.clear, `${label}: neither Join nor the code box is under the notebook button`);
      return r;
    };
    await check(`${vp.width} first load`);
    await page.locator('.kh-joinrow button').scrollIntoViewIfNeeded();
    assert.ok((await check(`${vp.width} scrolled to it`)).inView);
    // The worst place: Join resting at exactly the button's height.
    await page.evaluate(() => { const j = document.querySelector('.kh-joinrow button').getBoundingClientRect(), n = document.querySelector('#nb-btn').getBoundingClientRect(); window.scrollTo({ top: scrollY + j.bottom - n.bottom, behavior: 'instant' }); });
    assert.ok((await check(`${vp.width} level with the button`)).inView);
    if (SHOTS && vp.width === 390) await page.screenshot({ path: `${SHOTS}/home-join-phone-390.png` });
    await ctx.close();
  }
});

// The scoreboard (Students) with a class goal at 1280x1000, in a short widget under another (the auditor's layout): a
// class of three shows every row with no More; a class of sixteen shows as many whole rows as fit, with More for the
// rest; clearing the goal gives the list its room at once, and setting it again takes it back.
const tiny = (await S.createClass(boss, oak.id, { name: 'Trio', grade: '4', teacherId: teacher.id })).class;
for (let i = 0; i < 3; i++) await S.addToClass(boss, tiny.id, (await mk(`Trio${i} Test`, `Trio ${i}`)).id, 'student');
const full = (await S.createClass(boss, oak.id, { name: 'Full House', grade: '4', teacherId: teacher.id })).class;
for (let i = 0; i < 16; i++) await S.addToClass(boss, full.id, (await mk(`Full${i} Test`, `Full ${i}`)).id, 'student');
for (const c of [tiny, full]) {
  await D.goalAction(teacher, await S.getClass(c.id), { action: 'set', name: 'a movie afternoon', target: 20 });
  await D.createLayout(teacher, await S.getClass(c.id), { name: 'Points', widgets: [{ id: 'dice1', type: 'dice', x: 0, y: 0, w: 8, h: 3, s: {} }, { id: 'pts', type: 'score', x: 0, y: 3, w: 8, h: 3, s: { mode: 'students' } }] });
}
async function board(c) {
  const lap = await open(teacher, `/class/${c.id}/dashboard`, 'laptop');
  await lap.page.waitForSelector('.dw5-goal:not([hidden])', { timeout: 10000 });
  await lap.page.waitForSelector('.dw5-prow');
  await lap.page.waitForTimeout(300);
  return lap;
}
/** The scoreboard's list: how many rows show whole, whether More shows, and the room left under it above the foot. */
const listState = page => page.evaluate(() => {
  const l = document.querySelector('.dw5-plist'), lr = l.getBoundingClientRect(), rows = [...l.querySelectorAll('.dw5-prow')].map(r => r.getBoundingClientRect());
  const foot = document.querySelector('.dw-points .dw-foot').getBoundingClientRect(), more = l.closest('.dash-wb').moreBtn;
  const next = rows.find(r => r.bottom > lr.bottom + 0.5);
  return { whole: rows.filter(r => r.top >= lr.top - 0.5 && r.bottom <= lr.bottom + 0.5).length, more: !!more && !more.hidden,
    room: foot.top - lr.bottom, nextBelow: next ? next.bottom - lr.bottom : 0, listBottom: lr.bottom, footTop: foot.top };
});
test('the scoreboard at 1280x1000 with a goal: three students all show with no More; sixteen show as many as fit, with More', async t => {
  if (skip) return t.skip(skip);
  const a = await board(tiny);
  let s = await listState(a.page);
  assert.equal(s.whole, 3, `all three rows show (${JSON.stringify(s)})`);
  assert.equal(s.more, false, 'no More');
  assert.ok(s.listBottom <= s.footTop + 1, 'the list ends above the foot');
  if (SHOTS) await a.page.screenshot({ path: `${SHOTS}/scoreboard-3-laptop-1280.png` });
  await a.ctx.close();

  const b = await board(full);
  s = await listState(b.page);
  assert.ok(s.whole >= 2 && s.whole < 16, `some whole rows show (${JSON.stringify(s)})`);
  assert.equal(s.more, true, 'More for the rest');
  // As many as fit: the next row needs more than the room left above the foot (the column's 8px gap aside).
  assert.ok(s.nextBelow > s.room - 8 + 0.5, `the next row could not fit (${JSON.stringify(s)})`);
  const before = s.whole;
  if (SHOTS) await b.page.screenshot({ path: `${SHOTS}/scoreboard-16-laptop-1280.png` });
  await b.page.locator('.dw5-goalbtn').click();
  await b.page.locator('[data-goal="clear"]').click();
  await b.page.waitForSelector('.dw5-goal[hidden]', { state: 'attached' });
  await b.page.waitForFunction(n => { const l = document.querySelector('.dw5-plist'), lr = l.getBoundingClientRect(); return [...l.querySelectorAll('.dw5-prow')].filter(r => r.getBoundingClientRect().bottom <= lr.bottom + 0.5).length > n; }, before, { timeout: 5000 });
  await b.page.locator('.dw5-goalbtn').click();
  await b.page.fill('.dw5-goalform input[name="name"]', 'a movie afternoon');
  await b.page.locator('.dw5-goalform button[type="submit"]').click();
  await b.page.waitForSelector('.dw5-goal:not([hidden])');
  await b.page.waitForTimeout(300);
  s = await listState(b.page);
  assert.equal(s.whole, before, 'the same rows as before with the goal back');
  assert.ok(s.listBottom <= s.footTop + 1);
  await b.ctx.close();
});

test('the Class screen\'s top bar has no date or clock (1280x800 and a phone): Trio with Dice and the Scoreboard', async t => {
  if (skip) return t.skip(skip);
  for (const [size, vp] of [['1280', { width: 1280, height: 800 }], ['390', SIZES.phone]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: size === '390', isMobile: size === '390' });
    await ctx.addCookies([{ name: (await cookieOf(teacher.id)).split('=')[0], value: (await cookieOf(teacher.id)).split('=')[1], url: BASE }]);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/class/${tiny.id}/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.dw5-prow');
    await page.waitForTimeout(300);
    const bar = await page.evaluate(() => ({ clock: !!document.querySelector('#dash-now, #dash-date, .dash-now, .dash-date'), text: (document.querySelector('#dash-top') || document.body).textContent }));
    assert.equal(bar.clock, false, `no date or clock in the bar (${size})`);
    assert.doesNotMatch(bar.text, /\d{1,2}:\d{2}|\b[AP]M\b/, size);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/classscreen-header-${size}.png` });
    if (size === '1280') {
      // the buttons sit right-aligned, with no gap left where the date and clock were; none in Projector either
      const gap = await page.evaluate(() => Math.round(document.querySelector('.dash-acts').getBoundingClientRect().right - document.getElementById('dash-edit').getBoundingClientRect().right));
      assert.ok(gap <= 4, `Edit screen at the bar's right end (${gap}px)`);
      await page.click('#dash-projector');
      await page.waitForFunction(() => document.body.classList.contains('dash-projector'));
      assert.equal(await page.evaluate(() => !!document.querySelector('#dash-now, #dash-date, .dash-now, .dash-date')), false, 'none in Projector');
    }
    await ctx.close();
  }
});
