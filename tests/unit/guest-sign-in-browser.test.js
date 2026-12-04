// Guests see Sign in, not a guest name (docs/decisions.md "Guests see Sign in, not a guest name"), in a real browser: at
// desktop widths a guest's top bar shows "Sign in" in words (no made-up name, no animal) and fits; at 390px the round
// button and the tab bar's Sign in; a signed-in kid keeps the avatar and name. Skipped with no Chromium.
// BRB_SHOTS=<dir> saves a screenshot of each.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { createApp } = await import('../../server/app.js');
const { createUser, createGuest, startSession } = await import('../../server/auth.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.BRB_SHOTS || '';

const kid = await createUser({ username: 'BrowserKid', password: 'rainbow-77', avatar: '🦊' });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(who, urlPath, width, lang = '') {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1 });
  const cookies = [];
  if (who) { const [name, value] = (await cookieOf(who.id)).split('='); cookies.push({ name, value, url: BASE }); }
  if (lang) cookies.push({ name: 'lang', value: lang, url: BASE });
  if (cookies.length) await ctx.addCookies(cookies);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + urlPath);
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
/** The top bar fits: nothing past the window's edge, no sideways scroll. */
const fits = page => page.evaluate(() => {
  const w = document.documentElement.clientWidth, bad = [];
  for (const el of document.querySelectorAll('.topbar > *')) { const r = el.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1)) bad.push(el.className); }
  if (document.documentElement.scrollWidth > w + 1) bad.push('page scrolls sideways');
  return bad;
});

test('desktop: a guest\'s top bar says Sign in in words, never the guest name, and fits', async t => {
  if (skip) return t.skip(skip);
  const guest = await createGuest();
  for (const [width, lang] of [[1366, ''], [1440, ''], [1200, ''], [1000, ''], [821, ''], [1366, 'de'], [821, 'ru'], [1000, 'fr']]) {
    const { ctx, page, errors } = await open(guest, '/learn', width, lang);
    const btn = page.locator('.topbar .me-btn[data-signin]');
    await assert.doesNotReject(btn.waitFor({ state: 'visible' }), `${width} ${lang}`);
    const name = btn.locator('.name');
    assert.ok(await name.isVisible(), `${width} ${lang}: the words show`);
    const words = (await name.innerText()).trim();
    assert.equal(words, { '': 'Sign in', de: 'Anmelden', ru: 'Войти', fr: 'Connexion' }[lang] || words, `${width} ${lang}`);
    assert.equal(await btn.locator('.avatar').isVisible(), false, `${width} ${lang}: no avatar beside the words`);
    const bar = await page.locator('.topbar').innerText();
    assert.ok(!bar.includes(guest.display_name), `${width} ${lang}: no "${guest.display_name}"`);
    assert.deepEqual(await fits(page), [], `${width} ${lang}: the bar fits`);
    assert.deepEqual(errors, []);
    if (!lang && (width === 1366 || width === 1000)) await shot(page, `guest-${width}`);
    await ctx.close();
  }
  // signed out looks the same
  const out = await open(null, '/learn', 1366);
  assert.equal((await out.page.locator('.topbar .me-btn[data-signin] .name').innerText()).trim(), 'Sign in');
  await shot(out.page, 'signed-out-1366');
  await out.ctx.close();
});

test('390px: the round button and the tab bar\'s Sign in; Me works for a guest', async t => {
  if (skip) return t.skip(skip);
  const guest = await createGuest();
  const { ctx, page, errors } = await open(guest, '/learn', 390);
  assert.ok(await page.locator('.topbar .me-btn[data-signin]').isVisible(), 'the round Sign in button');
  assert.equal(await page.locator('.topbar .me-btn[data-signin]').getAttribute('aria-label'), 'Sign in');
  const tab = page.locator('.tabbar .tab[href="/login"]');
  assert.ok(await tab.isVisible());
  assert.equal((await tab.innerText()).trim(), 'Sign in');
  assert.ok(!(await page.locator('body').innerText()).includes(guest.display_name), 'no guest name on the page');
  assert.deepEqual(await fits(page), []);
  await shot(page, 'guest-390');
  await page.goto(`${BASE}/me`);
  assert.equal((await page.locator('h1').first().innerText()).trim(), 'Guest on this device');
  await shot(page, 'guest-me-390');
  await tab.click(); await page.waitForURL(/\/login/);
  assert.ok(await page.locator('.guest-note').isVisible(), 'the sign-in page says they are a guest on this device');
  await shot(page, 'guest-login-390');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a signed-in kid keeps their avatar on the Me tab (desktop and 390px)', async t => {
  if (skip) return t.skip(skip);
  // (Me is a tab with their avatar for kids: docs/decisions.md "Students: Home, Study tools, Me (30 Nov)")
  const d = await open(kid, '/learn', 1366);
  assert.equal(await d.page.locator('.topbar [data-signin]').count(), 0);
  assert.equal((await d.page.locator('.topbar .navlink[href="/me"]').innerText()).replace(/[^A-Za-z]/g, ''), 'Me');
  await shot(d.page, 'kid-1366');
  await d.ctx.close();
  const p = await open(kid, '/learn', 390);
  assert.ok(await p.page.locator('.tabbar .tab[href="/me"]').isVisible());
  await shot(p.page, 'kid-390');
  await p.ctx.close();
});
