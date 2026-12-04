// The class page's activity rows with the Oomba chat docked (the owner, 1 Dec 2026: on a 1440 screen with the chat open,
// a folder's row read "Roundi / ng to / the / Neares / t Ten" beside Play, Assign to 4B Math and ⋯). The rows fit their
// own list (app.css, container queries on .shelf-games and .ml-list), not the window, in a real browser:
//   - at 1280, 1440 and 1680, with the chat closed, docked at its usual width and dragged wider (oc-width): the folder,
//     My library, Assigned to and Find Oomba activities never break a title inside a word, never scroll sideways, keep
//     every row button at least 44px tall, and give the title room (the buttons drop under it where the list is narrow);
//   - My library (the class page and Teaching tools): Assign or Start live and ⋯ are one group, the same height, their
//     vertical centres equal and the group centred in the row; on a phone the group drops under the text, left-aligned
//     and still together.
// The AI is a stand-in (nothing is sent). OVERVIEW_SHOTS=<dir> saves pictures.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { qa } = await import('../../server/db.js');
const F = await import('../../server/services/game-folders.js');
const { libraryWorld, cookieOf, builderGame, officialGame } = await import('../support/my-library-seed.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.OVERVIEW_SHOTS || '';

// Ana (a tester with the Teacher plan, so she has the chat), her class "4B Math" on the Overview (Homeroom), a folder
// "Test" with her own "Rounding to the Nearest Ten" and an Oomba activity, and one of each thing My library holds.
const w = await libraryWorld();
await TOOLS.givePlan(w.ana.id);
config.homeroom = true;
config.homeroomUsers = [...(config.homeroomUsers || []), w.ana.username.toLowerCase()];
await qa.run('UPDATE classrooms SET name=? WHERE id=?', '4B Math', w.cls.id);
const rounding = await builderGame(w.ana, 'Rounding to the Nearest Ten');
const official = await officialGame('arithmetic-lab', 'Arithmetic Lab');
const folder = (await F.createFolder(w.ana, 'Test')).folder;
await F.addGame(w.ana, folder.id, rounding.id); await F.addGame(w.ana, folder.id, official.id);

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function pageFor(viewport, { wide = 0 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en' });
  const c = await cookieOf(w.ana.id), at = c.indexOf('=');
  await ctx.addCookies([{ name: c.slice(0, at), value: c.slice(at + 1), url: BASE }]);
  // A width dragged earlier (companion.js widen(): localStorage oc-width:<user>).
  if (wide) await ctx.addInitScript(n => { try { localStorage.setItem(`oc-width:${document.body ? document.body.dataset.user : ''}`, String(n)); } catch { /* none */ } }, wide);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false }); };

/** Open a page, with the chat 'closed', 'open' (docked at its usual width) or 'wide' (dragged wider: it floats over). */
async function openAt(page, url, chat) {
  await page.goto(`${BASE}${url}`);
  await page.waitForSelector('#oc-bubble, #oc:not([hidden])', { timeout: 15000 });
  if (chat === 'wide') {
    // The kept width is read per user: set it now that the page knows who is signed in, then reload.
    await page.evaluate(() => localStorage.setItem(`oc-width:${document.body.dataset.user}`, '720'));
    await page.reload();
    await page.waitForSelector('#oc-bubble, #oc:not([hidden])', { timeout: 15000 });
  }
  const open = await page.evaluate(() => document.body.classList.contains('oc-on'));
  if (chat === 'closed' && open) await page.click('#oc [data-c="close"]');
  if (chat !== 'closed' && !open) await page.click('#oc-bubble');
  if (chat !== 'closed') await page.waitForSelector('#oc-in', { state: 'visible' });
  else await page.waitForFunction(() => !document.body.classList.contains('oc-on'));
  if (chat === 'wide') await page.waitForSelector('#oc.oc-wide');
}

/** Every word of the row titles that the browser split across two lines (a range over one word with rects on two lines). */
const brokenWords = page => page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('.shelf-game .mg-body h3, .ml-row .ml-name')) {
    if (!el.offsetParent) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (const m of n.data.matchAll(/\S+/g)) {
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const tops = new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top / 4)));
        if (tops.size > 1) out.push(`${el.textContent.trim()}: "${m[0]}"`);
      }
    }
  }
  return out;
});
/** Row buttons (and ⋯) under 44px tall. */
const smallButtons = page => page.evaluate(() => [...document.querySelectorAll('.shelf-games :is(.mg-row .btn, .mg-row summary.btn, .ml-toggle, .shelf-more), .ml-list :is(.ml-toggle, .shelf-more)')]
  .filter(e => e.offsetParent && !e.closest('.shelf-menu-panel, .shelf-pop-panel')).map(e => [e.textContent.trim().slice(0, 30), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44));
/** The narrowest title box in the rows. */
const narrowestTitle = page => page.evaluate(() => Math.min(...[...document.querySelectorAll('.shelf-game .mg-body, .ml-row .ml-body')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().width)));
const sideScroll = page => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

const VIEWS = [['folder', `?folder=${folder.id}`], ['library', '?view=library'], ['assigned', '?view=assigned'], ['oomba', '?view=oomba']];
for (const width of [1280, 1440, 1680]) {
  test(`${width}: the class page's rows with the chat closed, docked and wider: whole words, no sideways scroll, 44px buttons`, { skip }, async () => {
    for (const chat of ['closed', 'open', 'wide']) {
      const { ctx, page, errors } = await pageFor({ width, height: 900 });
      for (const [name, qs] of VIEWS) {
        const where = `${width} ${chat} ${name}`;
        await openAt(page, `/class/${w.cls.id}${qs}`, chat);
        await page.waitForSelector('.shelf-main');
        if (name === 'folder') {
          assert.equal(await page.locator('.shelf-game h3', { hasText: 'Rounding to the Nearest Ten' }).count(), 1, `${where}: the row is there`);
          const h3 = page.locator('.shelf-game', { hasText: 'Rounding to the Nearest Ten' }).locator('h3');
          const lh = await h3.evaluate(e => parseFloat(getComputedStyle(e).lineHeight));
          // "Rounding to the Nearest Ten" on one line: the buttons go under it rather than squeeze it (it was three lines
          // at 1440 and a letter a line at 1280).
          assert.ok((await h3.boundingBox()).height < lh * 1.5, `${where}: the title on one line (${(await h3.boundingBox()).height}px tall)`);
        }
        assert.deepEqual(await brokenWords(page), [], `${where}: no word broken inside`);
        assert.equal(await sideScroll(page), false, `${where}: no sideways scroll`);
        assert.deepEqual(await smallButtons(page), [], `${where}: every row button at least 44px tall`);
        if (await page.locator('.shelf-game, .ml-row').count()) assert.ok((await narrowestTitle(page)) >= 150, `${where}: the title has room (${await narrowestTitle(page)}px)`);
        if (width === 1440 && chat === 'open' && name === 'folder') await shot(page, 'overview-chat-1440-folder');
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  });
}

test('1440, the chat docked: a folder row too narrow for its buttons beside the title puts Play, Assign and ⋯ under it, together', { skip }, async () => {
  const { ctx, page, errors } = await pageFor({ width: 1440, height: 900 });
  await openAt(page, `/class/${w.cls.id}?folder=${folder.id}`, 'open');
  const row = page.locator('.shelf-game', { hasText: 'Rounding to the Nearest Ten' });
  const body = await row.locator('.mg-body').boundingBox(), acts = await row.locator('.mg-row').boundingBox();
  const btns = await row.locator('.mg-row > :is(.btn, .shelf-pop, .shelf-done, .shelf-menu)').evaluateAll(es => es.map(e => { const r = e.getBoundingClientRect(); return { y: r.top + r.height / 2 }; }));
  assert.ok(acts.y >= body.y + body.height - 1, 'the buttons under the title');
  assert.ok(Math.abs(acts.x - body.x) <= 1, 'left-aligned with the title');
  assert.ok(btns.length >= 3 && btns.every(b => Math.abs(b.y - btns[0].y) <= 1), 'Play, Assign and ⋯ on one line');
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** Every My library row with a toggle: the toggle and ⋯, their centres and heights, the group against the row and the text. */
const groups = page => page.evaluate(() => [...document.querySelectorAll('.ml-row')].filter(r => r.offsetParent && r.querySelector('.ml-toggle')).map(r => {
  const box = e => e.getBoundingClientRect(), t = box(r.querySelector('.ml-toggle')), m = box(r.querySelector('.ml-acts .shelf-more')), row = box(r), body = box(r.querySelector('.ml-body')), acts = box(r.querySelector('.ml-acts'));
  const rtl = getComputedStyle(r).direction === 'rtl';
  return { title: r.dataset.title, toggleMid: t.top + t.height / 2, moreMid: m.top + m.height / 2, toggleH: t.height, moreH: m.height, gap: rtl ? t.left - m.right : m.left - t.right,
    rowMid: row.top + row.height / 2, actsMid: acts.top + acts.height / 2, actsTop: acts.top, bodyBottom: body.bottom, actsStart: rtl ? acts.right : acts.left, bodyStart: rtl ? body.right : body.left };
}));
for (const [label, url] of [['the class page', () => `/class/${w.cls.id}?view=library`], ['Teaching tools', () => '/tools?view=library']]) {
  test(`My library on ${label}: Assign or Start live and ⋯ are one group, the same height and centred`, { skip }, async () => {
    const { ctx, page, errors } = await pageFor({ width: 1440, height: 900 });
    await openAt(page, url(), 'closed');
    const gs = await groups(page);
    if (label === 'the class page') {
      assert.ok(gs.length >= 3, `rows with a toggle (${gs.length})`);
      assert.ok((await page.locator('.ml-row .ml-toggle[data-ml-live]').count()) >= 1, 'a board with Start live');
    }
    for (const g of gs) {
      assert.ok(Math.abs(g.toggleMid - g.moreMid) <= 1, `${g.title}: the toggle and ⋯ on one centre line (${g.toggleMid} vs ${g.moreMid})`);
      assert.ok(Math.abs(g.toggleH - g.moreH) <= 1 && g.toggleH >= 44, `${g.title}: the same height, 44px (${g.toggleH}, ${g.moreH})`);
      assert.ok(g.gap >= 0 && g.gap <= 16, `${g.title}: side by side, together (${g.gap}px apart)`);
      assert.ok(Math.abs(g.actsMid - g.rowMid) <= 1, `${g.title}: the group centred in the row`);
    }
    if (label === 'the class page') await shot(page, 'my-library-1440');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test('My library on a phone: the group drops under the text, left-aligned and still together; nothing scrolls sideways', { skip }, async () => {
  const { ctx, page, errors } = await pageFor({ width: 390, height: 844 });
  await page.goto(`${BASE}/class/${w.cls.id}?view=library`);
  await page.waitForSelector('.ml-row .ml-toggle');
  const gs = await groups(page);
  assert.ok(gs.length >= 3);
  for (const g of gs) {
    assert.ok(g.actsTop >= g.bodyBottom - 1, `${g.title}: under the text`);
    assert.ok(Math.abs(g.actsStart - g.bodyStart) <= 1, `${g.title}: lined up with the text`);
    assert.ok(Math.abs(g.toggleMid - g.moreMid) <= 1 && Math.abs(g.toggleH - g.moreH) <= 1, `${g.title}: one line, one height`);
    assert.ok(g.gap >= 0 && g.gap <= 16, `${g.title}: together`);
  }
  assert.deepEqual(await brokenWords(page), []);
  assert.equal(await sideScroll(page), false);
  await shot(page, 'my-library-390');
  assert.deepEqual(errors, []);
  await ctx.close();
});
