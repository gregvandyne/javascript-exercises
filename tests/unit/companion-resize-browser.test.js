// The Oomba chat wider on a computer (the owner, 30 Nov 2026: "You should be able to expand the width of the chat from
// here on desktop but make sure it goes over the top of the page from here and does not compress the page";
// docs/decisions.md "Oomba chat: wider on a computer, over the page"), in a real browser:
//   - Studio at 1280: dragging the handle on the chat's inner edge widens it over the preview; Studio's preview and its
//     columns keep their size and place; the width is kept after a reload; a double-click puts it back;
//   - a class page at 1440: the keyboard (arrows, Home, End) resizes it; the page's main box keeps its size and place;
//     the handle is a separator with its values and a label;
//   - right to left: the handle on the right edge, dragging right widens it;
//   - a 390 x 844 phone and a 900px tablet: no handle, the panel as before; storage blocked: no errors.
// The AI is a stand-in (nothing is sent). COMPANION_SHOTS=<dir> saves pictures.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.COMPANION_SHOTS || '';

const boss = await createUser({ username: 'WideBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Wide Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Wide', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
config.manipulativesUsers = [...(config.manipulativesUsers || []), teacher.username.toLowerCase()];
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9 Wide', grade: '3', teacherId: teacher.id })).class;
const game = await games.createGame(teacher.id, { title: 'Wide Pizza', icon: '🍕' });
await games.addVersion(game.id, '<!doctype html><title>Wide Pizza</title><body style="margin:0;background:#FFF6D8"><h1>Wide Pizza</h1></body>', { notes: 'First version', createdBy: teacher.id, safetyStatus: 'pass' });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function pageFor(viewport, { locale = 'en', noStorage = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale });
  const c = await cookieOf(teacher.id);
  await ctx.addCookies([{ name: c.split('=')[0], value: c.split('=').slice(1).join('='), url: BASE }, { name: 'lang', value: locale, url: BASE }]);
  if (noStorage) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false }); };
const rect = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) }; }, sel);
const widthKeys = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('oc-width:')).map(k => localStorage.getItem(k)));
async function drag(page, dx) {
  const g = await rect(page, '#oc .oc-grip');
  const x = g.x + g.w / 2, y = g.y + g.h / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + dx * i / 8, y);
  await page.mouse.up();
}

test('Studio at 1280: drag widens the chat over the preview; the preview and columns stay put; kept after a reload; double-click resets', { skip }, async () => {
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 800 });
  await page.goto(`${BASE}/studio/${game.id}`);
  await page.waitForSelector('#st-dock #oc:not([hidden]) .oc-grip', { state: 'visible', timeout: 15000 });
  const before = { oc: await rect(page, '#oc'), dock: await rect(page, '#st-dock'), preview: await rect(page, '.st-preview'), main: await rect(page, '.st-main'), frame: await rect(page, '.st-preview iframe') };
  assert.equal(await page.evaluate(() => document.getElementById('oc').classList.contains('oc-wide')), false, 'the usual width at first');
  await shot(page, 'resize-studio-before');
  await drag(page, -300);
  const oc = await rect(page, '#oc');
  assert.ok(oc.w >= before.oc.w + 280 && oc.w <= before.oc.w + 320, `wider by about 300 (${before.oc.w} -> ${oc.w})`);
  assert.equal(oc.right, before.oc.right, 'the same end edge');
  assert.ok(oc.x < before.preview.right, 'over the preview');
  assert.deepEqual(await rect(page, '.st-preview'), before.preview, 'the preview keeps its size and place');
  assert.deepEqual(await rect(page, '#st-dock'), before.dock, 'the column keeps its size and place');
  assert.deepEqual(await rect(page, '.st-main'), before.main);
  if (before.frame) assert.deepEqual(await rect(page, '.st-preview iframe'), before.frame, 'the game frame keeps its size');
  const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('#oc'), [oc.x + 20, oc.y + oc.h / 2]);
  assert.ok(hit, 'the chat is on top of the page there');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'no sideways scroll');
  assert.deepEqual(await widthKeys(page), [String(oc.w)], 'kept in this browser');
  await shot(page, 'resize-studio-wide');
  // Never wider than 70% of the window (896 at 1280).
  await drag(page, -900);
  assert.equal((await rect(page, '#oc')).w, 896, 'at most 70% of the window');
  assert.deepEqual(await rect(page, '.st-preview'), before.preview);
  // Kept after a reload.
  await page.reload();
  await page.waitForSelector('#st-dock #oc:not([hidden]) .oc-grip', { state: 'visible', timeout: 15000 });
  assert.equal((await rect(page, '#oc')).w, 896, 'the same width after a reload');
  assert.deepEqual(await rect(page, '.st-preview'), before.preview, 'the preview as it was');
  // Narrower than usual: it stops at the usual width (and is the usual panel again).
  await drag(page, 600);
  assert.deepEqual(await rect(page, '#oc'), before.oc, 'back to the usual width at the least');
  assert.equal(await page.evaluate(() => document.getElementById('oc').classList.contains('oc-wide')), false);
  assert.deepEqual(await widthKeys(page), []);
  // A double-click puts it back.
  await drag(page, -200);
  assert.ok((await rect(page, '#oc')).w > before.oc.w + 150);
  await page.dblclick('#oc .oc-grip');
  assert.deepEqual(await rect(page, '#oc'), before.oc, 'a double-click: the usual width');
  assert.deepEqual(await widthKeys(page), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a class page at 1440: the keyboard resizes it, the page does not move; a separator with its values and label', { skip }, async () => {
  const { ctx, page, errors } = await pageFor({ width: 1440, height: 900 });
  await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
  await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
  await page.click('#oc-bubble');
  await page.waitForSelector('#oc .oc-grip', { state: 'visible' });
  const usual = await rect(page, '#oc'), main = await rect(page, '#main');
  const g = page.locator('#oc .oc-grip');
  assert.equal(await g.getAttribute('role'), 'separator');
  assert.equal(await g.getAttribute('aria-orientation'), 'vertical');
  assert.equal(await g.getAttribute('aria-label'), 'Resize Oomba');
  assert.equal(await g.getAttribute('tabindex'), '0');
  assert.equal(Number(await g.getAttribute('aria-valuemin')), usual.w);
  assert.equal(Number(await g.getAttribute('aria-valuemax')), 900, 'at most 900px');
  assert.equal(Number(await g.getAttribute('aria-valuenow')), usual.w);
  await g.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  let oc = await rect(page, '#oc');
  assert.equal(oc.w, usual.w + 100, 'five presses of the left arrow: 100px wider');
  assert.equal(Number(await g.getAttribute('aria-valuenow')), oc.w);
  assert.deepEqual(await rect(page, '#main'), main, 'the page keeps its size and place');
  await page.keyboard.press('ArrowRight');
  assert.equal((await rect(page, '#oc')).w, usual.w + 80, 'the right arrow: narrower');
  await page.keyboard.press('End');
  assert.equal((await rect(page, '#oc')).w, 900, 'End: the most');
  assert.deepEqual(await rect(page, '#main'), main, 'still the same page');
  await shot(page, 'resize-class-wide');
  await page.reload();
  await page.waitForSelector('#oc-bubble, #oc:not([hidden])', { timeout: 15000 });
  if (await page.locator('#oc-bubble').isVisible()) await page.click('#oc-bubble');
  await page.waitForSelector('#oc .oc-grip', { state: 'visible' });
  assert.equal((await rect(page, '#oc')).w, 900, 'kept after a reload');
  await page.focus('#oc .oc-grip');
  await page.keyboard.press('Home');
  assert.deepEqual(await rect(page, '#oc'), usual, 'Home: the usual width');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('right to left at 1280: the handle on the right edge; dragging right widens it to the right over the page', { skip }, async () => {
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 800 }, { locale: 'he' });
  await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
  await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
  await page.click('#oc-bubble');
  await page.waitForSelector('#oc .oc-grip', { state: 'visible' });
  const usual = await rect(page, '#oc'), main = await rect(page, '#main'), g = await rect(page, '#oc .oc-grip');
  assert.ok(usual.x <= 1, 'the panel at the left');
  assert.ok(g.right >= usual.right - 1 && g.x > usual.right - 20, 'the handle on its right edge');
  await drag(page, 200);
  const oc = await rect(page, '#oc');
  assert.ok(oc.w >= usual.w + 190 && oc.x === usual.x, `wider to the right (${usual.w} -> ${oc.w})`);
  assert.deepEqual(await rect(page, '#main'), main, 'the page does not move');
  await page.focus('#oc .oc-grip');
  await page.keyboard.press('ArrowRight');
  assert.equal((await rect(page, '#oc')).w, oc.w + 20, 'the right arrow widens it in right to left');
  await shot(page, 'resize-he');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a phone and a 900px tablet: no handle, the panel as before, even with a wide width kept; storage blocked: no errors', { skip }, async () => {
  for (const vp of [{ width: 390, height: 844 }, { width: 900, height: 800 }]) {
    const { ctx, page, errors } = await pageFor(vp);
    await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
    await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
    await page.evaluate(() => { localStorage.setItem(`oc-width:${document.body.dataset.user}`, '800'); });
    await page.reload();
    await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
    await page.click('#oc-bubble');
    await page.waitForSelector('#oc-in', { state: 'visible' });
    assert.equal(await page.locator('#oc .oc-grip').isVisible(), false, `${vp.width}: no handle`);
    const oc = await rect(page, '#oc');
    assert.equal(await page.evaluate(() => document.getElementById('oc').classList.contains('oc-wide')), false);
    if (vp.width === 390) assert.ok(oc.w >= vp.width - 1, 'the phone sheet: full width');
    else assert.equal(oc.w, await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--oc-w'))), 'the tablet: its usual width');
    await shot(page, `resize-${vp.width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'no sideways scroll');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
  const blocked = await pageFor({ width: 1280, height: 800 }, { noStorage: true });
  await blocked.page.goto(`${BASE}/studio/${game.id}`);
  await blocked.page.waitForSelector('#st-dock #oc:not([hidden]) .oc-grip', { state: 'visible', timeout: 15000 });
  const w = (await rect(blocked.page, '#oc')).w;
  await drag(blocked.page, -150);
  assert.ok((await rect(blocked.page, '#oc')).w > w + 100, 'it still widens');
  await blocked.page.dblclick('#oc .oc-grip');
  assert.deepEqual(blocked.errors, []);
  await blocked.ctx.close();
});
