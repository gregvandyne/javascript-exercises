// The Hub catalog's My library section in a real browser (docs/decisions.md "Hub catalog: My library section (29 Nov)"):
//   - iPhone 13 (the bottom sheet), light: "My library" right above "Lessons and lesson plans", the Arithmetic Lab activity
//     in it, its first four with See all (as every section); the search finds it and hides the rest, and a word nothing
//     has hides the section; tapping the activity then Whole class opens the hand-out sheet and puts it on the desks as
//     that game opening at the activity;
//   - desktop (1366) dark: the panel's catalog, the same order; Select picks the lesson plan and a game from it and hands
//     them out at once (the plan assigned as Classroom assigns it);
//   - tablet (1024) right to left: no sideways scroll, the section in place.
// HUBLIB_SHOTS=<dir> saves screenshots there (CSS scale on the phone: tests/smoke/shot.js). Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { qa } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const { libraryWorld, builderGame, cookieOf } = await import('../support/my-library-seed.js');
const { SHOT } = await import('../smoke/shot.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUBLIB_SHOTS || '';
const shot = async (page, name, o = {}) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `hublib-${name}.png`), ...o }); };

const w = await libraryWorld({ assign: false });
const { ana, cls, kid, made } = w;
Object.assign(config, { homeroom: true, homeroomUsers: [ana.username.toLowerCase()] });
// two more games, older: five in the section, so See all shows
for (const [i, title] of ['Comet Count', 'Moon Maze'].entries()) { const g = await builderGame(ana, title); await qa.run('UPDATE games SET updated_at=? WHERE id=?', Date.now() - (20 + i) * 60e3, g.id); }

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(opts, { lang = '' } = {}) {
  const ctx = await browser.newContext(opts);
  const c = await cookieOf(ana.id);
  await ctx.addCookies([{ name: c.split('=')[0], value: c.split('=').slice(1).join('='), url: BASE }, ...(lang ? [{ name: 'lang', value: lang, url: BASE }] : [])]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/class/${cls.id}/hub`);
  await page.waitForSelector('.hr-desk[data-sid]');
  return { ctx, page, errors };
}
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const sections = (page, root) => page.$$eval(`${root} [data-catalog] > .hr-csec:not([hidden])`, l => l.map(x => x.dataset.csec));
const shown = (page, root, sec) => page.$$eval(`${root} [data-csec="${sec}"] .hr-cc:not([hidden]) .hr-itemt`, l => l.filter(x => x.offsetParent).map(x => x.textContent.trim()));
const setOf = async id => await qa.get("SELECT s.options, s.title FROM class_lessons cl JOIN lesson_steps s ON s.lesson_id=cl.lesson_id WHERE cl.id=?", id);

test('iPhone 13: My library above Lessons and lesson plans, See all, the search filters it, and a tap hands the activity out', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  const T = await open({ ...pw.devices['iPhone 13'], colorScheme: 'light' });
  await T.page.evaluate(() => { const b = document.querySelector('[data-hr="catalog"]'), p = document.getElementById('hr-panel'); p.scrollLeft = b.offsetLeft - 20; });
  await T.page.evaluate(() => { const b = document.querySelector('#hr-rail [data-hrrail="lessons"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });   // (the rail's Lessons drawer first)
  await T.page.locator('[data-hr="catalog"]').tap();
  await T.page.waitForSelector('.hr-csheet [data-cq]');
  const S = '.hr-csheet';
  const order = await sections(T.page, S);
  assert.equal(order.indexOf('library') + 1, order.indexOf('lessons'), `My library right above Lessons and lesson plans (${order})`);
  assert.equal((await T.page.textContent(`${S} [data-csec="library"] .hr-cap`)).trim(), 'My library');
  // the first four, newest first, then See all 8 (as every section): everything in My library the Hub can use (the quiz
  // set, the lesson plan, the worksheet, the board, the activity and the three games; docs/decisions.md "Hub: My library
  // lists everything")
  assert.deepEqual(await shown(T.page, S, 'library'), ['Capital cities', 'Fractions on a number line', 'Angles in triangles', 'Place value warm-up']);
  const more = T.page.locator(`${S} [data-csec="library"] [data-cseeall]`);
  assert.equal((await more.textContent()).trim(), 'See all 8');
  await T.page.evaluate(() => document.activeElement && document.activeElement.blur());
  // (the sheet scrolled so the section's header sits just under the search, which stays on top)
  await T.page.evaluate(s => { const cap = document.querySelector(`${s} [data-csec="library"] .hr-cap`), find = document.querySelector(`${s} .hr-cfind`);
    let el = cap.parentElement; while (el && el.scrollHeight <= el.clientHeight + 1) el = el.parentElement;
    if (el) el.scrollTop += cap.getBoundingClientRect().top - find.getBoundingClientRect().bottom - 12; }, S);
  await T.page.waitForTimeout(300);
  await shot(T.page, 'phone-light', SHOT);
  await more.tap();
  assert.equal((await shown(T.page, S, 'library')).length, 8, 'See all shows them all');
  assert.ok((await sideways(T.page)) <= 0, 'no sideways scroll');
  // the search: the activity found, the rest of the section hidden; a word nothing has hides the section
  await T.page.fill(`${S} [data-cq]`, 'smoke');
  assert.deepEqual(await shown(T.page, S, 'library'), ['Smoke test addition']);
  assert.ok(await T.page.isHidden(`${S} [data-hritem="P:${made.plan}"]`));
  await T.page.fill(`${S} [data-cq]`, 'zzqx');
  assert.ok(await T.page.isHidden(`${S} [data-csec="library"]`), 'no match: the section hides like the others');
  // a search for "lesson plan": the lesson plan, not the activity
  await T.page.fill(`${S} [data-cq]`, 'lesson plan');
  assert.deepEqual(await shown(T.page, S, 'library'), ['Fractions on a number line']);
  await T.page.fill(`${S} [data-cq]`, '');
  // tap the activity: the sheet closes and the yellow bar asks where; Whole class; the hand-out sheet; on the desks
  await T.page.fill(`${S} [data-cq]`, 'smoke');
  await T.page.locator(`${S} [data-hritem="A:${made.activity}"]`).tap();
  await T.page.waitForSelector('#hr-givebar:not([hidden])');
  assert.equal(await T.page.locator('#hr-givebar [data-hrto="me"]').count(), 0, 'an activity goes on students\' desks, not My desk');
  await T.page.locator('#hr-givebar [data-hrto="all"]').tap();
  await T.page.waitForSelector('.hr-giveform');
  assert.match(await T.page.locator('#sheet-title').innerText(), /Smoke test addition for Whole class/);
  await T.page.locator('.hr-giveok').tap();
  await T.page.waitForSelector('.toast', { timeout: 10000 });
  const h = (await HO.boardView(cls)).handouts.find(x => x.title === 'Smoke test addition');
  assert.ok(h, 'on the board as the activity');
  assert.equal((await setOf(h.id)).options, `chapter=${made.activity}&lock=1`, 'its game opening at the activity');
  assert.deepEqual(T.errors, []);
  await T.ctx.close();
});

test('desktop dark: the panel\'s catalog, the same order; Select hands out the lesson plan and a game at once', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  const T = await open({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  const P = '#hr-panel';
  const order = await sections(T.page, P);
  assert.equal(order.indexOf('library') + 1, order.indexOf('lessons'), `${order}`);
  await T.page.click(`${P} [data-csec="library"] [data-cseeall]`);
  assert.ok((await shown(T.page, P, 'library')).includes('Smoke test addition'));
  await T.page.locator(`${P} [data-csec="library"]`).scrollIntoViewIfNeeded(); await T.page.waitForTimeout(300);
  await shot(T.page, 'desktop-dark');
  // Select: the lesson plan, then Planet Hop; Hand out; Whole class; one sheet for both
  await T.page.click(`${P} [data-cselect]`);
  await T.page.click(`${P} [data-hritem="P:${made.plan}"]`);
  await T.page.click(`${P} [data-hritem="${made.game.id}"]`);
  assert.match(await T.page.textContent(`${P} [data-cselbar]`), /2 selected/i);
  await T.page.click(`${P} [data-msel="go"]`);
  await T.page.waitForSelector('#hr-givebar:not([hidden])');
  await T.page.click('#hr-givebar [data-hrto="all"]');
  await T.page.waitForSelector('.hrm-form');
  assert.match(await T.page.textContent('.hrm-form'), /Graded as the plan says/);
  await T.page.click('.hrm-form .hr-giveok');
  await T.page.waitForSelector('.toast', { timeout: 10000 });
  assert.ok(await qa.get('SELECT 1 FROM class_lessons WHERE class_id=? AND lesson_id=? AND removed_at IS NULL', cls.id, made.plan), 'the lesson plan is in the class, as Classroom assigns it');
  assert.ok((await HO.boardView(cls)).handouts.some(x => x.title === 'Planet Hop'), 'and the game is on the desks');
  assert.deepEqual(T.errors, []);
  await T.ctx.close();
});

test('tablet 1024, right to left: the section in place, no sideways scroll', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const T = await open({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1 }, { lang: 'he' });
  assert.equal(await T.page.evaluate(() => document.documentElement.dir), 'rtl');
  const order = await sections(T.page, '#hr-panel');
  assert.equal(order.indexOf('library') + 1, order.indexOf('lessons'));
  assert.ok((await sideways(T.page)) <= 0);
  await T.page.locator('#hr-panel [data-csec="library"]').scrollIntoViewIfNeeded(); await T.page.waitForTimeout(300);
  await shot(T.page, 'tablet-rtl');
  assert.deepEqual(T.errors, []);
  await T.ctx.close();
  void kid;
});

// Slides (docs/decisions.md "Teacher decks (4 Dec 2026)"): a deck in My library opens its slideshow in a Hub window with
// HUB_WINDOWS on (the page framed, without the site's menu), and its page without.
test('desktop: a deck\'s card opens its slideshow in a Hub window; without windows, its page', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const TD = await import('../../server/services/teacher-decks.js');
  const d = await TD.createDeck(ana, { title: 'Fraction slides', slides: [{ layout: 'title', title: 'Fraction slides' }, { layout: 'idea', text: 'Multiply the tops, then the bottoms.' }] });
  const P = '#hr-panel', card = `${P} a[data-hrdeck="${d.id}"]`;
  const was = { hubWindows: config.hubWindows, hubWindowsUsers: config.hubWindowsUsers };
  Object.assign(config, { hubWindows: true, hubWindowsUsers: [] });
  try {
    const T = await open({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
    assert.equal(await T.page.getAttribute(card, 'href'), `/decks/${d.id}`);
    await T.page.click(card);
    const frame = await (await T.page.waitForSelector(`.hw-win iframe[src="/decks/${d.id}?in=hr"]`)).contentFrame();
    await frame.waitForSelector('#tdp');
    assert.equal(await frame.textContent('#tdp-count'), 'Slide 1 of 2');
    assert.equal(await frame.$('.topnav'), null, 'no site menu in the window');
    assert.match(T.page.url(), /\/hub/, 'the Hub stays');
    await shot(T.page, 'deck-window');
    assert.deepEqual(T.errors, []);
    await T.ctx.close();
  } finally { config.hubWindows = false; }
  try {
    const T = await open({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
    await Promise.all([T.page.waitForURL(`**/decks/${d.id}`), T.page.click(card)]);
    await T.page.waitForSelector('#tdp');
    await T.ctx.close();
  } finally { Object.assign(config, was); }
});
