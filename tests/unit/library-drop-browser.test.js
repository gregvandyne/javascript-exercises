// My library: drag into collections, in a real browser (docs/decisions.md "My library: no All my lessons row, drag into
// collections (29 Nov)"). The owner: "allow dragging and dropping lessons/activities into folders here" and "make sure
// dragging works on both mobile and desktop". One pointer-events drag (public/js/library-drop.js), proved with:
// - desktop 1280: a mouse drag of an activity onto a collection in the sidebar adds it (the request carries its kind and
//   id) and the count goes up; Undo takes it out; a pen (pointerType 'pen', via CDP) holds and drags the same way; a
//   colleague's shared collection never takes a drop; the Build page too;
// - iPhone 13 (390, touch, CDP touch events, never page.mouse): a long press picks the row up, the list scrolls by
//   itself near the bottom edge until the collections show, and letting go on "Math" adds it; the page neither scrolls
//   under the finger nor selects text nor opens a menu meanwhile; a tap still opens the row; a vertical swipe still
//   scrolls and starts no drag; "+ New collection" asks a name and makes one holding it;
// - Pixel 7 (412, touch) and a 1024 tablet with touch (the sidebar layout): the same long-press drag;
// - no "All my lessons" row at 390 or 1280; the meta line ("Changed 12 minutes ago") never cut mid-word at 390; Oomba's
//   bubble off the collections' counts at 390; Hebrew dark at 390: no sideways scroll, 44px rows.
// The only fixed wait is the bubble settling (companion.js waits a frame and 60 ms); a hold waits for the row to lift.
// Screenshots (iPhone at 2x: mid-drag and after the drop; Hebrew dark) with LDROP_SHOTS=<dir>, taken only where no tap
// follows them on that spot (tests/smoke/shot.js). Not provable here: iOS Safari's own long-press callout and
// selection (WebKit is not installed); the CSS that stops them (-webkit-touch-callout, user-select) is checked instead.
// Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const { createApp } = await import('../../server/app.js');
const { qa } = await import('../../server/db.js');
const F = await import('../../server/services/game-folders.js');
const { libraryWorld, cookieOf } = await import('../support/my-library-seed.js');
const TOOLS = await import('./_tools-plan.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
const SHOTS = process.env.LDROP_SHOTS || '';

let browser = null, server = null, base = '', skip = !pw ? 'needs Playwright' : false;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0;
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

TOOLS.plansOn();
const w = await libraryWorld();
await TOOLS.givePlan(w.ana.id);   // Oomba's chat (and so its bubble) is the Teacher plan's
// Ana's own collections; Ben's, shared with the school, read only for her.
const math = (await F.createFolder(w.ana, 'Math')).folder;
const reading = (await F.createFolder(w.ana, 'Reading')).folder;
const benShared = (await F.createFolder(w.ben, 'Ben shares')).folder; await F.shareFolder(w.ben, benShared.id, w.school.id);
const keys = async f => (await qa.all('SELECT kind, game_id id FROM game_folder_items WHERE folder_id=? ORDER BY position', f.id)).map(r => `${r.kind}:${r.id}`);
const ACT = `activity:${w.made.activity}`;
const empty = async f => await qa.run('DELETE FROM game_folder_items WHERE folder_id=?', f.id);

const IPHONE = { viewport: { width: 390, height: 664 }, screen: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1' };
const PIXEL = { viewport: { width: 412, height: 839 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' };
const TABLET = { viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

async function open(opts, { scheme = 'light', lang = 'en' } = {}) {
  const ctx = await browser.newContext({ ...opts, colorScheme: scheme, locale: 'en-US' });
  const c = await cookieOf(w.ana.id), at = c.indexOf('=');
  await ctx.addCookies([{ name: c.slice(0, at), value: c.slice(at + 1), url: base }, { name: 'lang', value: lang, url: base }]);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const adds = []; page.on('request', r => { if (r.method() === 'POST' && /\/api\/game-folders(\/items)?$/.test(new URL(r.url()).pathname)) adds.push({ path: new URL(r.url()).pathname, body: r.postDataJSON() }); });
  const cdp = await ctx.newCDPSession(page);
  // A finger (real touch events, never page.mouse), a pen (pointerType 'pen') and the mouse, all as { down, move, up }.
  const touchEv = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const penEv = (type, x, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'pen' });
  const finger = { down: (x, y) => touchEv('touchStart', x, y), move: (x, y) => touchEv('touchMove', x, y), up: () => touchEv('touchEnd'), at: { x: 0, y: 0 } };
  const pen = { down: (x, y) => penEv('mousePressed', x, y, 1), move: (x, y) => penEv('mouseMoved', x, y, 1), up: (x, y) => penEv('mouseReleased', x, y, 0) };
  const mouse = { down: async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); }, move: (x, y) => page.mouse.move(x, y), up: () => page.mouse.up() };
  return { ctx, page, errors, adds, finger, pen, mouse };
}
const box = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); assert.ok(b, `${sel} is shown`); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const noSideScroll = async (page, where) => { const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); assert.ok(sw <= cw + 1, `${where}: no sideways scroll (${sw} > ${cw})`); };
const lit = (page, sel) => page.$eval(sel, el => el.classList.contains('is-drop'));
const phoneRow = kind => `.lib .ml-list > .ml-row[data-kind="${kind}"]`;
const phoneCol = f => `.lib [data-ml-drop="${f.id}"]`;
const sideCol = f => `.shelf-item[data-drop-folder="${f.id}"]`;
const count = (page, sel) => page.$eval(sel, el => el.querySelector('.lib-n, .n').textContent.trim());

/** Pick the row up: a finger or pen holds still on it until it lifts (the hold is time: 400 ms); a mouse moves a little. */
async function pickUp(page, p, from, { hold = true } = {}) {
  await page.locator(from).first().scrollIntoViewIfNeeded();
  const a = await box(page, from);
  await p.down(a.x, a.y);
  if (!hold) await p.move(a.x + 12, a.y + 3);
  await page.waitForSelector('.ml-row.is-lifted', { timeout: 3000 });
  assert.equal(await page.locator('.drop-ghost').count(), 1, 'it lifts, with its small picture');
  return a;
}
/** Move a held pointer from a to b in steps. */
async function slide(p, a, b, steps = 10) { for (let k = 1; k <= steps; k++) await p.move(a.x + (b.x - a.x) * k / steps, a.y + (b.y - a.y) * k / steps); }
/** Held near the top or bottom edge (whichever way `sel` is), the page scrolls by itself until `sel` is well inside the
 *  screen; -> where the pointer is. When it is already there, the pointer stays. */
async function scrollTo(page, p, from, sel) {
  const where = await page.evaluate(s => {
    const r = document.querySelector(s).getBoundingClientRect(), bar = document.querySelector('.topbar'), tab = document.querySelector('.tabbar');
    const top = bar ? bar.getBoundingClientRect().bottom : 0, bottom = tab && tab.getClientRects().length && tab.getBoundingClientRect().top > 0 ? tab.getBoundingClientRect().top : innerHeight;
    return { top, bottom, dir: r.top < top + 90 ? -1 : r.bottom > bottom - 90 ? 1 : 0 };
  }, sel);
  if (!where.dir) return from;
  const edge = { x: from.x, y: where.dir < 0 ? where.top + 20 : where.bottom - 20 };
  await slide(p, from, edge, 6);
  await page.waitForFunction(s => {
    const el = document.querySelector(s), r = el.getBoundingClientRect(), bar = document.querySelector('.topbar'), tab = document.querySelector('.tabbar');
    const top = bar ? bar.getBoundingClientRect().bottom : 0, bottom = tab && tab.getClientRects().length && tab.getBoundingClientRect().top > 0 ? tab.getBoundingClientRect().top : innerHeight;
    return r.top > top + 80 && r.bottom < bottom - 80;
  }, sel, { timeout: 10000, polling: 'raf' });
  // Out of the edge, so the page stops scrolling, before aiming at it.
  const mid = { x: from.x, y: (where.top + where.bottom) / 2 };
  await p.move(mid.x, mid.y);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return mid;
}
/** Drag `from` onto `to` with p (scrolling on the way when `to` is off screen): -> whether `to` lit up under it. */
async function dragOnto(page, p, from, to, opts) {
  const a = await pickUp(page, p, from, opts);
  const at = await scrollTo(page, p, a, to);
  const b = await box(page, to);
  await slide(p, at, b, 8);
  const on = await lit(page, to);
  await p.up(b.x, b.y);
  return on;
}

const sideRow = kind => `#shelf-main .ml-list > .ml-row[data-kind="${kind}"] .ml-cover`;

test('desktop 1280, mouse: an activity dragged onto a collection is added (its kind and id), the count goes up; Undo takes it out', async t => {
  if (skip) return t.skip(skip);
  await empty(math);
  const { ctx, page, errors, adds, mouse } = await open(DESKTOP);
  await page.goto(`${base}/class/${w.cls.id}?view=library`);
  await page.waitForSelector('#shelf-main .ml-list[data-ml-drag]');
  assert.equal(await page.locator('.shelf-item[data-shelf-key="all"], .shelf-item:has-text("All my lessons"), .shelf-item:has-text("All my activities")').count(), 0, 'no All my lessons in the sidebar');
  assert.equal(await count(page, sideCol(math)), '0');
  // The activity is far below the sidebar's collections: held near the top, the page scrolls up to them.
  const a = await pickUp(page, mouse, sideRow('activity'), { hold: false });
  assert.ok(await page.evaluate(() => document.body.classList.contains('is-ml-dragging')), 'the collections are outlined');
  const at = await scrollTo(page, mouse, a, sideCol(math));
  const b = await box(page, sideCol(math));
  await slide(mouse, at, b, 8);
  assert.equal(await lit(page, sideCol(math)), true, 'the collection under it lights up');
  await mouse.up();
  await page.waitForFunction(s => document.querySelector(s).textContent.trim() === '1', `${sideCol(math)} .n`);
  assert.deepEqual(adds.map(x => x.body), [{ folderId: math.id, kind: 'activity', id: w.made.activity }], 'the add endpoint, with the activity\'s kind and id');
  assert.deepEqual(await keys(math), [ACT]);
  assert.match(await page.textContent('#toasts'), /Added to Math/);
  assert.equal(await page.locator('.drop-ghost, .ml-row.is-lifted').count(), 0, 'the picture is gone, the row back');
  // Undo.
  await page.click('#toasts .ml-undo button:has-text("Undo")');
  await page.waitForFunction(s => document.querySelector(s).textContent.trim() === '0', `${sideCol(math)} .n`);
  assert.deepEqual(await keys(math), []);
  await page.waitForFunction(() => /Taken out of Math/.test(document.querySelector('#toasts').textContent));
  // Dropped twice on the same one: no duplicate.
  for (let k = 0; k < 2; k++) assert.equal(await dragOnto(page, mouse, sideRow('activity'), sideCol(math), { hold: false }), true);
  await page.waitForFunction(() => /Already in Math/.test(document.querySelector('#toasts').textContent));
  assert.deepEqual(await keys(math), [ACT], 'no duplicates');
  // A plain click still opens a row (no drag without a move).
  const name = '#shelf-main .ml-list > .ml-row[data-kind="worksheet"] .ml-name', href = await page.getAttribute(name, 'href');
  await page.click(name);
  await page.waitForURL(u => (u.pathname + u.search).startsWith(href.replace(/&amp;/g, '&').split('#')[0]));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('desktop 1280: a shared collection never takes a drop; a pen drags too; Build works the same', async t => {
  if (skip) return t.skip(skip);
  await empty(reading);
  const { ctx, page, errors, adds, mouse, pen } = await open(DESKTOP);
  // (a teacher's Build is in Teaching tools now: /build?view=library opens its My library, routes/studio.js)
  await page.goto(`${base}/build?view=library`);
  await page.waitForSelector('#shelf-main .ml-list[data-ml-drag]');
  assert.equal(await page.locator('.shelf-item[data-shelf-key="all"]').count(), 0, 'no All my lessons on Build');
  const shared = `.shelf-item[data-shelf-key="f-${benShared.id}"]`;
  assert.equal(await page.locator(shared).count(), 1, "Ben's shared collection is in the sidebar");
  assert.equal(await dragOnto(page, mouse, sideRow('worksheet'), shared, { hold: false }), false, 'a shared collection does not light up');
  assert.equal(await page.locator('.ml-row.is-lifted').count(), 0);
  assert.deepEqual(adds, [], 'nothing posted');
  assert.equal((await qa.get('SELECT COUNT(*) n FROM game_folder_items WHERE folder_id=?', benShared.id)).n, 0);
  // A pen (PointerEvent pointerType 'pen'): it holds still first, then drags onto Reading.
  await page.evaluate(() => window.scrollTo(0, 0));
  assert.equal(await dragOnto(page, pen, sideRow('worksheet'), sideCol(reading)), true);
  await page.waitForFunction(s => document.querySelector(s).textContent.trim() === '1', `${sideCol(reading)} .n`);
  assert.deepEqual(await keys(reading), [`worksheet:${w.made.worksheet}`]);
  assert.deepEqual(adds.map(x => x.body), [{ folderId: reading.id, kind: 'worksheet', id: w.made.worksheet }]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('iPhone 13, touch: long-press an activity, the list scrolls to the collections, drop on Math: added, count updates; Undo', async t => {
  if (skip) return t.skip(skip);
  await empty(math);
  const { ctx, page, errors, adds, finger } = await open(IPHONE);
  await page.goto(`${base}/class/${w.cls.id}?view=library`);
  await page.waitForSelector('.lib[data-lib="library"] .ml-list[data-ml-drag]');
  assert.equal(await page.locator('.lib .lib-item:has-text("All my lessons"), .lib .lib-item:has-text("All my activities"), .lib a[href*="view=all"]').count(), 0, 'no All my lessons row');
  const a = await pickUp(page, finger, `${phoneRow('activity')} .ml-cover`);
  const startY = await page.evaluate(() => scrollY);
  // Held still: nothing selected, no callout (CSS: iOS Safari itself is not in this browser).
  assert.equal(await page.evaluate(() => String(getSelection())), '', 'no text selected');
  assert.equal(await page.$eval(phoneRow('activity'), el => getComputedStyle(el).getPropertyValue('-webkit-touch-callout') || 'none'), 'none');
  assert.equal(await page.$eval(phoneRow('activity'), el => getComputedStyle(el).userSelect || getComputedStyle(el).webkitUserSelect), 'none', 'no text selection on a touch screen');
  const at = await scrollTo(page, finger, a, phoneCol(math));
  assert.ok((await page.evaluate(() => scrollY)) > startY, 'the list scrolled by itself near the bottom edge');
  const b = await box(page, phoneCol(math));
  await slide(finger, at, b, 8);
  assert.equal(await lit(page, phoneCol(math)), true, 'Math lights up under the finger');
  const before = await page.evaluate(() => scrollY);
  await finger.move(b.x, b.y - 30); await finger.move(b.x, b.y);
  assert.ok(Math.abs((await page.evaluate(() => scrollY)) - before) < 2, 'the page does not scroll under the finger mid-drag');
  await shot(page, 'library-drop-iphone-mid-drag');
  await finger.up();
  await page.waitForFunction(s => document.querySelector(s).textContent.trim() === '1', `${phoneCol(math)} .lib-n`);
  assert.deepEqual(adds.map(x => x.body), [{ folderId: math.id, kind: 'activity', id: w.made.activity }]);
  assert.deepEqual(await keys(math), [ACT]);
  assert.match(await page.textContent('#toasts'), /Added to Math/);
  assert.equal(new URL(page.url()).search, '?view=library', 'no page change: the lifted row\'s link did not open');
  await shot(page, 'library-drop-iphone-after-drop');
  await page.tap('#toasts .ml-undo button');
  await page.waitForFunction(s => document.querySelector(s).textContent.trim() === '0', `${phoneCol(math)} .lib-n`);
  assert.deepEqual(await keys(math), []);
  await noSideScroll(page, 'iPhone after the drop');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('iPhone 13, touch: a tap still opens the row; a vertical swipe still scrolls and starts no drag', async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors, adds, finger } = await open(IPHONE);
  await page.goto(`${base}/class/${w.cls.id}?view=library`);
  await page.waitForSelector('.lib .ml-list[data-ml-drag]');
  // A swipe up from a row: the page scrolls, nothing lifts, nothing is posted.
  await page.locator(phoneRow('rubric')).scrollIntoViewIfNeeded();
  const y0 = await page.evaluate(() => scrollY);
  const a = await box(page, `${phoneRow('rubric')} .ml-body`);
  await finger.down(a.x, a.y);
  for (let k = 1; k <= 8; k++) await finger.move(a.x, a.y - k * 25);
  await finger.up();
  await page.waitForFunction(y => scrollY > y + 40, y0, { timeout: 5000 });
  assert.equal(await page.locator('.ml-row.is-lifted, .drop-ghost').count(), 0, 'no drag');
  assert.ok(!(await page.evaluate(() => document.body.classList.contains('is-ml-dragging'))));
  assert.deepEqual(adds, []);
  // A tap on the activity opens it (its Assign page).
  const sel = `${phoneRow('activity')} .ml-name`, href = await page.getAttribute(sel, 'href');
  await page.locator(sel).scrollIntoViewIfNeeded();
  await page.tap(sel);
  await page.waitForURL(u => (u.pathname + u.search).startsWith(href.replace(/&amp;/g, '&').split('#')[0]));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('iPhone 13, touch: dropped on + New collection, it asks a name and makes one holding it', async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors, adds, finger } = await open(IPHONE);
  await page.goto(`${base}/class/${w.cls.id}?view=library`);
  await page.waitForSelector('.lib .ml-list[data-ml-drag]');
  assert.equal(await dragOnto(page, finger, `${phoneRow('board')} .ml-cover`, '.lib [data-ml-drop-new]'), true);
  await page.waitForSelector('dialog.ob-dialog input');
  await page.fill('dialog.ob-dialog input', 'Place value');
  await Promise.all([page.waitForEvent('load'), page.tap('dialog.ob-dialog [data-ob="ok"]')]);
  await page.waitForSelector('.lib .lib-item:has-text("Place value")');
  const made = (await F.foldersOf(w.ana.id)).find(f => f.name === 'Place value');
  assert.ok(made);
  assert.deepEqual(await keys(made), [`board:${w.made.board}`]);
  assert.equal(await count(page, phoneCol(made)), '1');
  assert.deepEqual(adds.map(x => x.body), [{ name: 'Place value', kind: 'board', id: w.made.board, classId: w.cls.id }]);
  await F.deleteFolder(w.ana, made.id);
  assert.deepEqual(errors, []);
  await ctx.close();
});

for (const [label, opts, phone] of [['Pixel 7 (412), touch', PIXEL, true], ['tablet 1024, touch', TABLET, false]]) {
  test(`${label}: long-press drag of an activity onto a collection adds it`, async t => {
    if (skip) return t.skip(skip);
    await empty(math);
    const { ctx, page, errors, adds, finger } = await open(opts);
    await page.goto(`${base}/class/${w.cls.id}?view=library`);
    const row = phone ? `${phoneRow('activity')} .ml-cover` : sideRow('activity');
    const col = phone ? phoneCol(math) : sideCol(math);
    await page.waitForSelector(row);
    assert.equal(await dragOnto(page, finger, row, col), true, 'the collection lights up under the finger');
    await page.waitForFunction(s => document.querySelector(s).textContent.trim() === '1', `${col} ${phone ? '.lib-n' : '.n'}`);
    assert.deepEqual(adds.map(x => x.body), [{ folderId: math.id, kind: 'activity', id: w.made.activity }]);
    assert.deepEqual(await keys(math), [ACT]);
    await noSideScroll(page, label);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test('390: the meta line wraps instead of cutting mid-word; the bubble stays off the collections\' counts; Hebrew dark: no sideways scroll, 44px rows', async t => {
  if (skip) return t.skip(skip);
  for (const [scheme, lang] of [['light', 'en'], ['dark', 'he']]) {
    const { ctx, page, errors } = await open(IPHONE, { scheme, lang });
    await page.goto(`${base}/class/${w.cls.id}?view=library`);
    await page.waitForSelector('.lib .ml-list');
    // Every meta line shows all of its words (no ellipsis, nothing hidden).
    const cut = await page.$$eval('.lib .ml-meta', els => els.filter(e => e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).textOverflow === 'ellipsis').map(e => e.textContent));
    assert.deepEqual(cut, [], `${lang}: no meta line cut`);
    await noSideScroll(page, `${lang} ${scheme}`);
    const small = await page.$$eval('.lib .lib-items .lib-item, .lib .ml-row .shelf-more', els => els.filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height)).filter(h => h < 44));
    assert.deepEqual(small, [], `${lang}: 44px targets`);
    // The owner's screenshot: Math at the bottom of the screen, where the bubble sits.
    await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
    for (const f of [math, reading]) {
      await page.evaluate(([s]) => { const r = document.querySelector(s).getBoundingClientRect(), b = document.getElementById('oc-bubble').getBoundingClientRect(); window.scrollBy(0, (r.top + r.height / 2) - (b.top + b.height / 2)); }, [phoneCol(f)]);
      await page.waitForTimeout(400);   // the bubble settles (companion.js dodge: a frame, then 60 ms)
      const hit = await page.evaluate(s => {
        const b = document.getElementById('oc-bubble').getBoundingClientRect(), row = document.querySelector(s);
        const ov = r => r.width && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
        return [...row.querySelectorAll('.lib-n, .lib-chev, .lib-name')].filter(el => ov(el.getBoundingClientRect())).map(el => el.className.baseVal || el.className);
      }, phoneCol(f));
      assert.deepEqual(hit, [], `${lang}: the bubble is off ${f.name}'s count, chevron and name`);
    }
    if (lang === 'he') await shot(page, 'library-he-dark-390');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
