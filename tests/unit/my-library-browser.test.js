// One My library in a real browser, on the real class page (docs/decisions.md "One My library (29 Nov)"). The owner's
// case: a teacher whose class has an Arithmetic Lab activity assigned ("Assigned 1: Smoke test addition") opens My library
// on a phone and finds it under Sets (it was Activities), marked ✓ Assigned. A board and a worksheet are under their own chips; the
// worksheet is assigned from the library (+ Assign) and the Assigned tab gains it. Wider screens: My library in the
// sidebar, the chips swap the right side in place. Light and dark, Hebrew (right to left): no sideways scroll, 44px
// targets. Every wait is on a real condition (a selector, the URL, the server's state), never a fixed sleep.
// Screenshots with ML_SHOTS=<dir>. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { createApp } = await import('../../server/app.js');
const { qa } = await import('../../server/db.js');
const ML = await import('../../server/services/my-library.js');
const { libraryWorld, cookieOf } = await import('../support/my-library-seed.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
const SHOTS = process.env.ML_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let browser = null, server = null, base = '', skip = !pw ? 'needs Playwright' : false;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0;
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) server.close(); });

const w = await libraryWorld();
async function open({ width = 390, height = 844, scheme = 'light', lang = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: scheme, locale: 'en-US' });
  const c = await cookieOf(w.ana.id), at = c.indexOf('=');
  await ctx.addCookies([{ name: c.slice(0, at), value: c.slice(at + 1), url: base }]);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  if (lang) await page.goto(`${base}/build?lang=${lang}`);
  return { ctx, page, errors };
}
async function noSideScroll(page, where) {
  const w2 = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert.ok(w2[0] <= w2[1] + 1, `${where}: no sideways scroll (${w2[0]} > ${w2[1]})`);
}
/** Every visible button, link and field in My library's rows and bar is at least 44px tall. */
async function bigTargets(page, root, where) {
  const small = await page.evaluate(sel => [...document.querySelectorAll(`${sel} .ml-bar :is(input,button), ${sel} .ml-types .chip, ${sel} .ml-row :is(.ml-toggle,.shelf-more)`)]
    .filter(e => e.offsetParent).map(e => [e.className, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44), root);
  assert.deepEqual(small, [], `${where}: 44px targets`);
}
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }) : null);
const rowOf = (page, title) => page.locator('.lib .ml-row', { has: page.locator('.ml-name', { hasText: title }) });

test('phone: the assigned Arithmetic Lab activity is in My library under Sets, ✓ Assigned', async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open();
  await page.goto(`${base}/class/${w.cls.id}`);
  await page.waitForSelector('.lib[data-lib="assigned"]');
  assert.match(await page.textContent('.lib-segs .lib-seg.is-on'), /Assigned\s*1/);
  await page.click('.lib-segs a[href$="view=library"]');
  await page.waitForSelector('.lib[data-lib="library"] .ml-list');
  // One of each kind, every one on the first screen of the list.
  assert.deepEqual(await page.$$eval('.lib .ml-list > .ml-row', rows => rows.map(r => r.dataset.kind)), ['rubric', 'quiz', 'book', 'plan', 'worksheet', 'board', 'activity', 'game']);
  await shot(page, 'phone-library');
  await noSideScroll(page, 'My library');
  await bigTargets(page, '.lib', 'My library');
  await page.click('.lib .ml-types a.chip:has-text("Sets")');
  await page.waitForURL(/type=activities/);
  await page.waitForSelector('.lib .ml-types a.chip.on:has-text("Sets")');
  const row = rowOf(page, 'Smoke test addition');
  assert.equal(await row.count(), 1);
  assert.match(await row.locator('.ml-sub').textContent(), /Arithmetic Lab set · 10 problems/);
  assert.match(await row.locator('.ml-toggle.is-on').textContent(), /✓\s*Assigned/);
  assert.equal(await page.locator('.lib .ml-list > .ml-row').count(), 1, 'only activities');
  await shot(page, 'phone-activities');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('phone: a board and a worksheet are under their own chips; the worksheet is assigned from the library', async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open();
  await page.goto(`${base}/class/${w.cls.id}?view=library`);
  await page.click('.lib .ml-types a.chip:has-text("Boards")');
  await page.waitForSelector('.lib .ml-types a.chip.on:has-text("Boards")');
  assert.deepEqual(await page.$$eval('.lib .ml-list > .ml-row', rows => rows.map(r => r.querySelector('.ml-name').textContent)), ['Place value warm-up']);
  assert.match(await rowOf(page, 'Place value warm-up').locator('.ml-sub').textContent(), /Board · Base Ten Blocks/);
  assert.match(await rowOf(page, 'Place value warm-up').locator('[data-ml-live]').textContent(), /Start live/);
  await page.click('.lib .ml-types a.chip:has-text("Worksheets and tests")');
  await page.waitForSelector('.lib .ml-types a.chip.on:has-text("Worksheets and tests")');
  const row = rowOf(page, 'Angles in triangles');
  assert.equal(await page.locator('.lib .ml-list > .ml-row').count(), 1);
  // + Assign: Figures' own assign (POST /api/figures/worksheets/:id/assign); the page comes back with ✓ Assigned.
  const toggle = row.locator('button.ml-toggle');
  assert.match(await toggle.textContent(), /\+\s*Assign/);
  await toggle.click();
  await page.waitForSelector('.lib .ml-row[data-kind="worksheet"] .ml-toggle.is-on');
  assert.ok((await ML.assignedIn(w.cls.id)).has(`worksheet:${w.made.worksheet}`), 'assigned on the server');
  assert.equal((await qa.get("SELECT COUNT(*) n FROM class_lessons cl JOIN lessons l ON l.id=cl.lesson_id WHERE cl.class_id=? AND cl.removed_at IS NULL AND l.kind='figures'", w.cls.id)).n, 1, 'once');
  await page.waitForSelector('.lib-segs .lib-seg:has-text("Assigned") .lib-segn:text-is("2")');
  await shot(page, 'phone-worksheet-assigned');
  // The ⋯ menu: Open, Delete (Figures has no Duplicate), Save to collection when there is one.
  await row.locator('summary.shelf-more').click();
  const panel = row.locator('.shelf-menu-panel');
  await panel.waitFor();
  assert.ok(await panel.locator('a:has-text("Open")').isVisible());
  assert.ok(await panel.locator('button[data-ml-act="delete"]').isVisible());
  assert.equal(await panel.locator('button[data-ml-act="duplicate"]').count(), 0);
  // ✓ Assigned again takes it off, after the Assigned list's own question.
  await page.keyboard.press('Escape');
  await page.goto(`${base}/class/${w.cls.id}?view=library&type=worksheets`);
  await rowOf(page, 'Angles in triangles').locator('.ml-toggle.is-on').click();
  await page.waitForSelector('dialog.ob-dialog[open]');
  await page.click('dialog.ob-dialog[open] [data-ob="ok"]');
  await page.waitForSelector('.lib .ml-row[data-kind="worksheet"] .ml-toggle:not(.is-on)');
  assert.ok(!(await ML.assignedIn(w.cls.id)).has(`worksheet:${w.made.worksheet}`));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('wider screens: My library in the sidebar, chips swap the right side in place; dark and right to left fit', async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open({ width: 1280, height: 900, scheme: 'dark' });
  await page.goto(`${base}/class/${w.cls.id}`);
  await page.click('.shelf-side a.shelf-item[data-shelf-key="mylib"]');
  await page.waitForSelector('#shelf-main[data-shelf-key="mylib"] .ml-list');
  await page.waitForURL(/view=library/);
  await page.click('#shelf-main .ml-types a.chip:has-text("Sets")');
  await page.waitForURL(/type=activities/);
  await page.waitForSelector('#shelf-main .ml-types a.chip.on:has-text("Sets")');
  const row = page.locator('#shelf-main .ml-row', { has: page.locator('.ml-name', { hasText: 'Smoke test addition' }) });
  assert.match(await row.locator('.ml-toggle.is-on').textContent(), /Assigned/);
  await noSideScroll(page, 'desktop dark');
  await bigTargets(page, '#shelf-main', 'desktop');
  await shot(page, 'desktop-dark-activities');
  assert.deepEqual(errors, []);
  await ctx.close();
  // Hebrew on a phone: the page is right to left, the list fits.
  const he = await open({ lang: 'he' });
  await he.page.goto(`${base}/class/${w.cls.id}?view=library`);
  await he.page.waitForSelector('.lib .ml-list');
  assert.equal(await he.page.getAttribute('html', 'dir'), 'rtl');
  assert.equal(await he.page.textContent('.lib .ml-types a.chip.on'), 'הכול');
  await noSideScroll(he.page, 'Hebrew phone');
  await shot(he.page, 'phone-he');
  assert.deepEqual(he.errors, []);
  await he.ctx.close();
});
