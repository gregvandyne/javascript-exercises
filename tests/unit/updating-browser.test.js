// "Oomba is updating" in a browser (docs/decisions.md "Deploys: the Oomba is updating screen (3 Dec 2026)";
// public/js/updating.js, public/sw-updating.js). A tiny proxy stands in for Render's edge: it passes requests to the app,
// or, while "deploying", answers every one with its own 502 as Render does. An open page's GET shows the bar, waits,
// and is answered once the app is back (the bar gone); a POST is never sent twice; a new page load during the deploy
// shows /updating.html, which reloads into the real page by itself. UPDATING_SHOTS=<dir> saves screenshots.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const { createApp } = await import('../../server/app.js');
let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
const SHOTS = process.env.UPDATING_SHOTS || '';
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name) }); };

let app, edge, browser = null, BASE, skip = !pw ? 'needs Playwright' : false;
const state = { down: false, seen: [] };
test.before(async () => {
  app = createApp().listen(0); app.keepAliveTimeout = 0; await new Promise(r => app.once('listening', r));
  const to = app.address().port;
  // The edge: Render's 502 page while the app is "deploying", the app otherwise.
  edge = http.createServer((req, res) => {
    state.seen.push(`${req.method} ${req.url}`);
    if (state.down) { req.resume(); res.writeHead(502, { 'Content-Type': 'text/html' }); return res.end('<h1>Bad Gateway</h1>'); }
    const up = http.request({ host: '127.0.0.1', port: to, method: req.method, path: req.url, headers: req.headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(up);
  }).listen(0);
  edge.keepAliveTimeout = 0; await new Promise(r => edge.once('listening', r));
  BASE = `http://localhost:${edge.address().port}`;   // localhost: a secure context, so the worker may register
  if (!skip) try { browser = await launch(); } catch (e) { skip = `no Chromium: ${e.message.split('\n')[0]}`; }
});
test.after(async () => { if (browser) await browser.close(); for (const s of [edge, app]) if (s) { s.closeAllConnections(); s.close(); } });

test('a deploy: the bar on an open page, the updating page for a new page load, and back by themselves', async t => {
  if (skip) return t.skip(skip);
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 700 } });
  await ctx.addInitScript(() => { window.__oombaUpdatingSW = 1; });   // automated browsers skip the worker unless asked
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${BASE}/login`);
  // The worker installs and takes the page over (clients.claim).
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL.replace(location.origin, '')), '/sw-updating.js');

  // --- an open page: a GET during the deploy
  state.down = true; state.seen = [];
  await page.evaluate(() => { window.__got = null; fetch('/robots.txt').then(r => { window.__got = r.status; }); });
  const bar = page.locator('#oomba-updating');
  await bar.waitFor({ state: 'visible', timeout: 5000 });
  assert.equal((await bar.textContent()).trim(), 'Oomba is updating. Back in a moment…');
  assert.equal(await bar.getAttribute('role'), 'status');
  await shot(page, 'bar-desktop.png');
  // A POST meanwhile: its 502 goes straight to the caller, and it is never sent again.
  const post = await page.evaluate(() => fetch('/api/nothing-here', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(r => r.status));
  assert.equal(post, 502);
  await page.waitForTimeout(2500);
  assert.equal(await page.evaluate(() => window.__got), null, 'the GET waits while the app is down');
  assert.ok(state.seen.filter(x => x === 'GET /health').length >= 1, 'health is polled');
  state.down = false;
  await bar.waitFor({ state: 'hidden', timeout: 12000 });
  await page.waitForFunction(() => window.__got === 200, null, { timeout: 5000 });
  assert.equal(state.seen.filter(x => x === 'GET /robots.txt').length, 2, 'the GET: once during the deploy, once after');
  assert.equal(state.seen.filter(x => x === 'POST /api/nothing-here').length, 1, 'the POST: once');

  // --- a new page load during the deploy: the updating page, then the real page by itself
  state.down = true; state.seen = [];
  await page.goto(`${BASE}/login?from=deploy`);
  await page.locator('h1#t').waitFor({ timeout: 5000 });
  assert.equal(await page.textContent('h1#t'), 'Oomba is updating');
  assert.match(await page.textContent('p#x'), /This page will reload by itself\./);
  assert.equal(page.url(), `${BASE}/login?from=deploy`, 'the address stays the page asked for');
  await shot(page, 'updating-desktop.png');
  await page.setViewportSize({ width: 390, height: 760 });
  await shot(page, 'updating-phone.png');
  await page.waitForTimeout(1500);
  state.down = false;
  await page.locator('main#main').waitFor({ timeout: 15000 });
  assert.equal(page.url(), `${BASE}/login?from=deploy`);
  assert.equal(await page.locator('h1#t').count(), 0, 'the real page');
  // The app's own 503 (MAINTENANCE_MODE) is shown as it is, never as "updating": the worker passes it through.
  // (Covered without a browser in updating.test.js; here: a 404 page load is the app's own page.)
  const r404 = await page.goto(`${BASE}/no-such-page-here`);
  assert.equal(r404.status(), 404);
  assert.equal(await page.locator('h1#t').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the updating page in the saved language, right to left, and in dark', async t => {
  if (skip) return t.skip(skip);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, colorScheme: 'dark' });
  const u = new URL(BASE);
  await ctx.addCookies([{ name: 'lang', value: 'he', domain: u.hostname, path: '/' }]);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/updating.html`);
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
  assert.equal(await page.textContent('h1#t'), 'Oomba מתעדכן');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(20, 20, 20)');
  await shot(page, 'updating-he-dark-phone.png');
  await ctx.close();
});
