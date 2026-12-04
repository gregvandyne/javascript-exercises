// Hub windows in a browser (docs/decisions.md "Hub: windows (3 Dec 2026)"; public/js/hub-windows.js), with HUB_WINDOWS on:
// a board file's Open big opens in a window (a dialog with its title bar); moved by its bar, resized from a corner and an
// edge, snapped to a half, maximized by a double-click and restored with Esc on its chrome; the shield over frames while
// dragging; minimized to the dock's Windows group and back; the keyboard's Move mode; never under the open chat; full
// screen (the Fullscreen API, and the full-window mode where it is missing: the chat hidden, then back); a 7th window
// refused; a phone opens one at a time, filling the room. And with HUB_WINDOWS off, Open big is the viewer over the
// board, as before. HUBWIN_SHOTS=<dir> saves screenshots.
// PR 2 (docs/decisions.md "Hub: games, quiet games and live in windows (3 Dec 2026)"): a My desk game opens in a window
// as a preview that never saves (its badge, ?hpv=1), See it as a student (?hras=1, the badge), the frame's allow as the
// layer's; a quiet game in a window keeps the microphone; the live layer is a window (fullscreen; autoplay, no
// microphone) beside the open chat, minimized to the dock; a 4th running frame pauses one ("Paused to save memory. Tap
// to resume.") and Tap to resume brings it back; with HUB_WINDOWS off, both are the layers as before.
import './_setup.js';
process.env.BRB_ALL_LOCALES = '1';   // (the Arabic Hub: right to left)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HF = await import('../../server/services/hub-files.js');
const HS = await import('../../server/services/homeroom-staged.js');
const games = await import('../../server/services/games.js');
const { seed } = await import('../../scripts/seed.js');
const LS = await import('../../server/services/classlive-sessions.js');
const { attachUpgrades } = await import('../../server/services/upgrade.js');
const classlive = await import('../../server/services/classlive-socket.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();
await seed({ quiet: true });   // (PR 2: real games to open in windows: Sudoku on My desk, Remi's Quiet Meadow, the live setup)
config.liveClassroom = true;

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUBWIN_SHOTS || '';

const boss = await createUser({ username: 'HwbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Windows Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Window', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], hubWindows: true, hubWindowsUsers: [] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 4W', teacherId: teacher.id })).class;
for (const n of ['Ada', 'Ben']) { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); }
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

/** A real PDF: pages with one line of big text each. */
function pdfOf(lines) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', ''], kids = [];
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const l of lines) {
    const content = `BT /F1 48 Tf 72 400 Td (${l}) Tj ET`;
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Contents ${objs.length} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    kids.push(`${objs.length} 0 R`);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
/** n files on the board, side by side. */
async function boardWith(n) {
  for (const o of await HF.boardOf(teacher, cls)) await HF.setBoard(teacher, cls, { action: 'remove', id: o.id });
  for (let i = 0; i < n; i++) {
    const r = await HF.saveFile(teacher, cls, pdfOf([`Deck ${i + 1} page one`, `Deck ${i + 1} page two`]), `Deck ${i + 1}.pdf`);
    await HF.setBoard(teacher, cls, { action: 'add', fileId: r.file.id, x: 300 + (i % 4) * 520, y: 300 + Math.floor(i / 4) * 420, w: 480, h: 340 });
  }
}

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  attachUpgrades(server, [classlive.route]);   // (PR 2: a live game run from its window)
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { for (const x of LS.openSessions()) await LS.endSession(x.id); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function pageFor(vp = { width: 1280, height: 820 }, { noFullscreen = false, lang = '', dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: vp.width < 500, colorScheme: dark ? 'dark' : 'light' });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  // (the Teacher Area folded to its title bar, as a teacher can: these tests move windows about in the room under it)
  await ctx.addInitScript(() => { try { localStorage.setItem('hr-area-size', 'fold'); } catch { /* */ } });
  if (noFullscreen) await ctx.addInitScript(() => { delete Element.prototype.requestFullscreen; Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false }); });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/class/${cls.id}/hub${lang ? `?lang=${lang}` : ''}`);
  await page.waitForSelector('#hr-stage');
  await page.waitForSelector('.hr-bf [data-bfa="big"]', { state: 'attached', timeout: 20000 });
  return { ctx, page, errors };
}
const shot = async (page, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); } };
/** Open big on the i-th board file (as a click on its bar's button). */
const openBig = (page, i = 0) => page.evaluate(i => document.querySelectorAll('.hr-bf [data-bfa="big"]')[i].click(), i);
const box = (page, sel = '.hw-win') => page.locator(sel).first().boundingBox();
const styleRect = page => page.evaluate(() => { const el = document.querySelector('.hw-win'); return { x: parseFloat(el.style.left), y: parseFloat(el.style.top), w: parseFloat(el.style.width), h: parseFloat(el.style.height) }; });
const stageBox = page => box(page, '#hr-stage');
/** Snaps, maximize and restore glide for 0.15 s: wait till the window is still. */
const settled = page => page.waitForFunction(() => ![...document.querySelectorAll('.hw-win')].some(w => w.classList.contains('hw-anim')));

test('Open big opens a window: move, resize, snap, maximize and Esc, minimize to the dock, keyboard Move, the shield', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  await boardWith(1);
  const { ctx, page, errors } = await pageFor();
  await page.waitForFunction(() => !!document.getElementById('hw-layer'));
  await openBig(page);
  await page.waitForSelector('.hw-win .hfv-page', { timeout: 20000 });
  assert.equal(await page.locator('.hr-filescreen').count(), 0, 'not the viewer over the board');
  const a11y = await page.evaluate(() => { const w = document.querySelector('.hw-win'); const t = document.getElementById(w.getAttribute('aria-labelledby')); return { role: w.getAttribute('role'), modal: w.getAttribute('aria-modal'), title: t && t.textContent, show: !!w.querySelector('[data-hf="screen"], [data-hfw="screen"]') }; });
  assert.deepEqual(a11y, { role: 'dialog', modal: 'false', title: 'Deck 1.pdf', show: false }, 'a dialog named by its title; no Show on class screen');
  for (const k of ['full', 'min', 'max', 'close']) assert.equal(await page.locator(`.hw-acts [data-hwa="${k}"]`).count(), 1, `${k} in the title bar`);
  await shot(page, 'win-open');
  // Next page inside it
  await page.click('.hw-win [data-hfw="next"]');
  await page.waitForFunction(() => /2/.test(document.querySelector('.hw-win .hr-fvpage')?.textContent || ''));

  // move by the title bar (and the shield over frames while it moves)
  const r0 = await styleRect(page), bar = await box(page, '.hw-win .hw-title');
  await page.mouse.move(bar.x + 20, bar.y + bar.height / 2); await page.mouse.down();
  await page.mouse.move(bar.x + 80, bar.y + bar.height / 2 + 50, { steps: 5 });
  assert.equal(await page.evaluate(() => document.querySelector('.hw-layer').classList.contains('hw-dragging') && getComputedStyle(document.querySelector('.hw-shield')).display), 'block', 'the shield is up while dragging');
  await page.mouse.up();
  const r1 = await styleRect(page);
  assert.ok(Math.abs(r1.x - r0.x - 60) <= 2 && Math.abs(r1.y - r0.y - 50) <= 2, `moved by the drag (${JSON.stringify(r0)} -> ${JSON.stringify(r1)})`);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.hw-shield')).display), 'none', 'the shield is gone after');

  // resize from the bottom-right corner, then the left edge
  const se = await box(page, '.hw-win .hw-h-se');
  await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2); await page.mouse.down(); await page.mouse.move(se.x + se.width / 2 + 60, se.y + se.height / 2 + 40, { steps: 4 }); await page.mouse.up();
  const r2 = await styleRect(page);
  assert.ok(Math.abs(r2.w - r1.w - 60) <= 2 && Math.abs(r2.h - r1.h - 40) <= 2 && r2.x === r1.x, `resized from the corner (${JSON.stringify(r2)})`);
  const we = await box(page, '.hw-win .hw-h-w');
  await page.mouse.move(we.x + we.width / 2, we.y + we.height / 2); await page.mouse.down(); await page.mouse.move(we.x + we.width / 2 - 40, we.y + we.height / 2, { steps: 4 }); await page.mouse.up();
  const r3 = await styleRect(page);
  assert.ok(Math.abs(r3.x - (r2.x - 40)) <= 2 && Math.abs(r3.w - (r2.w + 40)) <= 2 && Math.abs((r3.x + r3.w) - (r2.x + r2.w)) <= 2, `resized from the left edge, its right edge kept (${JSON.stringify(r3)})`);

  // double-click the title: maximized (modal), the room above the dock; Esc on its chrome restores
  await page.dblclick('.hw-win .hw-title');
  await page.waitForFunction(() => document.querySelector('.hw-win').classList.contains('hw-max'));
  await settled(page);
  const st = await stageBox(page), mx = await box(page), dock = await box(page, '#hr-dock');
  assert.ok(mx.width > st.width - 40 && mx.y + mx.height <= dock.y, `fills the stage, above the dock (${JSON.stringify(mx)})`);
  assert.equal(await page.getAttribute('.hw-win', 'aria-modal'), 'true');
  await shot(page, 'win-max');
  await page.focus('.hw-win [data-hwa="max"]'); await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.hw-win').classList.contains('hw-max'));
  await settled(page);
  assert.deepEqual(await styleRect(page), r3, 'back to its size and place');

  // drag to the left side: snapped to the left half
  const bar2 = await box(page, '.hw-win .hw-title');
  await page.mouse.move(bar2.x + 20, bar2.y + bar2.height / 2); await page.mouse.down();
  await page.mouse.move(st.x + 2, st.y + st.height / 2, { steps: 8 });
  assert.equal(await page.locator('.hw-ghost').isVisible(), true, 'the snap preview shows');
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('.hw-win').classList.contains('hw-left'));
  await settled(page);
  const half = await box(page);
  assert.ok(Math.abs(half.width - st.width / 2) < 30 && half.x < st.x + 20, `the left half (${JSON.stringify(half)} ${JSON.stringify(st)} ${await page.evaluate(() => document.querySelector(".hw-win").className + " " + document.querySelector(".hw-win").getAttribute("style"))})`);
  await shot(page, 'win-left');

  // the keyboard: the window menu's Move, two steps right, Enter; then Esc cancels a move
  await page.dblclick('.hw-win .hw-title'); await page.dblclick('.hw-win .hw-title');   // (maximized, then restored to its own size)
  await page.waitForFunction(() => !document.querySelector('.hw-win').className.match(/hw-(max|left|right)\b/));
  await settled(page);
  const k0 = await styleRect(page);
  await page.focus('.hw-win [data-hwa="menu"]'); await page.keyboard.press('Enter');
  await page.waitForSelector('.hw-win .hw-menu:not([hidden])');
  await page.keyboard.press('Enter');   // (Move: the first item has focus)
  await page.waitForFunction(() => document.querySelector('.hw-win').classList.contains('hw-kbmode'));
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  const k1 = await styleRect(page);
  assert.deepEqual([k1.x - k0.x, k1.y - k0.y], [20, 0], 'moved by the arrow keys');
  await page.focus('.hw-win [data-hwa="menu"]'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowLeft'); await page.keyboard.press('Escape');
  assert.deepEqual(await styleRect(page), k1, 'Esc puts it back');

  // minimize: a chip in the dock's Windows group; the chip brings it back
  await page.click('.hw-win .hw-acts [data-hwa="min"]');
  await page.waitForSelector('#hr-dock [data-hwchip]');
  assert.equal(await page.locator('.hw-win').isVisible(), false);
  assert.match(await page.locator('#hr-dock [data-hwchip]').innerText(), /Deck 1\.pdf/);
  await shot(page, 'win-dock');
  await page.click('#hr-dock [data-hwchip]');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.hw-win')).display !== 'none');
  assert.equal(await page.locator('#hr-dock [data-hwchip]').count(), 0, 'shown again: off the dock');
  // Open big again: the same window, not a second one
  await openBig(page);
  assert.equal(await page.locator('.hw-win').count(), 1);
  await page.click('.hw-win .hw-acts [data-hwa="close"]');
  await page.waitForFunction(() => !document.querySelector('.hw-win'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('never under the open chat; full screen hides the chat and brings it back (the API, and the full-window mode)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await boardWith(1);
  for (const noFullscreen of [false, true]) {
    const { ctx, page, errors } = await pageFor({ width: 1280, height: 820 }, { noFullscreen });
    await page.waitForFunction(() => !!document.getElementById('hw-layer'));
    // (the chat open, floating over the Hub's end side, as public/css/companion.css draws it from 900px)
    await page.evaluate(() => {
      let root = document.getElementById('oc-root'); if (!root) { root = document.createElement('div'); root.id = 'oc-root'; document.body.appendChild(root); }
      let oc = document.getElementById('oc'); if (!oc) { oc = document.createElement('aside'); oc.id = 'oc'; oc.className = 'oc'; root.appendChild(oc); }
      oc.hidden = false; Object.assign(oc.style, { position: 'fixed', top: '80px', bottom: '16px', right: '16px', width: '380px', background: '#fff', zIndex: 80 });
      document.body.classList.add('oc-on');
    });
    await openBig(page);
    await page.waitForSelector('.hw-win .hfv-page', { timeout: 20000 });
    await page.dblclick('.hw-win .hw-title');
    await page.waitForFunction(() => document.querySelector('.hw-win').classList.contains('hw-max') && !document.querySelector('.hw-win').classList.contains('hw-anim'));
    const w = await box(page), oc = await box(page, '#oc');
    assert.ok(w.x + w.width <= oc.x, `maximized, it stops before the chat (${w.x + w.width} <= ${oc.x})`);
    await page.click('.hw-win .hw-acts [data-hwa="full"]');
    if (noFullscreen) {
      await page.waitForFunction(() => document.body.classList.contains('hw-fullpage'));
      const r = await page.evaluate(() => ({ vis: getComputedStyle(document.getElementById('oc-root')).display, w: document.querySelector('.hw-win').getBoundingClientRect().width, vw: innerWidth }));
      assert.equal(r.vis, 'none', 'the chat hidden');
      assert.ok(Math.abs(r.w - r.vw) <= 2, `the full-window mode: the whole width (${r.w} of ${r.vw})`);
    } else {
      await page.waitForFunction(() => document.fullscreenElement && document.fullscreenElement.classList.contains('hw-isfull'), null, { timeout: 5000 });
    }
    await shot(page, `win-full${noFullscreen ? '-css' : ''}`);
    assert.equal(await page.getAttribute('.hw-win .hw-acts [data-hwa="full"]', 'aria-label'), 'Exit full screen');
    await page.click('.hw-win .hw-acts [data-hwa="full"]');
    await page.waitForFunction(() => !document.fullscreenElement && !document.body.classList.contains('hw-fullpage') && !document.querySelector('.hw-win').classList.contains('hw-isfull'));
    await page.waitForTimeout(400);   // (the page's own size settles after the browser leaves full screen)
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.getElementById('oc-root')).display), 'none', 'the chat is back');
    const back = await box(page);
    assert.ok(Math.abs(back.width - w.width) <= 2 && Math.abs(back.x - w.x) <= 2, `back to its size and place (${noFullscreen ? 'css' : 'api'}: ${JSON.stringify(w)} -> ${JSON.stringify(back)})`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('a 7th window is refused with a message', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await boardWith(7);
  const { ctx, page, errors } = await pageFor({ width: 1366, height: 820 });
  await page.waitForFunction(() => !!document.getElementById('hw-layer') && document.querySelectorAll('.hr-bf [data-bfa="big"]').length === 7, null, { timeout: 20000 });
  for (let i = 0; i < 6; i++) await openBig(page, i);
  await page.waitForFunction(() => document.querySelectorAll('.hw-win').length === 6);
  // (z-order: the last opened is in front; focus on the first brings it forward without moving it in the page)
  const first = page.locator('.hw-win').first();
  const zs = await page.evaluate(() => [...document.querySelectorAll('.hw-win')].map(w => +w.style.zIndex));
  assert.equal(Math.max(...zs), zs[5]);
  const order0 = await page.evaluate(() => [...document.querySelectorAll('.hw-win')].map(w => w.id).join());
  await first.locator('[data-hwa="menu"]').focus();
  assert.equal(await page.evaluate(() => { const z = [...document.querySelectorAll('.hw-win')].map(w => +w.style.zIndex); return z[0] === Math.max(...z); }), true);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.hw-win')].map(w => w.id).join()), order0, 'never moved in the page');
  await openBig(page, 6);
  await page.waitForFunction(() => /6 windows are open/.test(document.getElementById('toasts')?.textContent || ''));
  assert.equal(await page.locator('.hw-win').count(), 6);
  await shot(page, 'win-six');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a phone: a window fills the room, one at a time; the dock\'s chips switch; no handles', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await boardWith(2);
  const { ctx, page, errors } = await pageFor({ width: 390, height: 844 });
  await page.waitForFunction(() => !!document.getElementById('hw-layer'));
  await openBig(page, 0);
  await page.waitForSelector('.hw-win .hfv-page', { timeout: 20000 });
  const st = await stageBox(page), w = await box(page);
  assert.ok(w.width >= st.width - 20, `fills the width (${w.width} of ${st.width})`);
  assert.equal(await page.locator('.hw-win .hw-h-se').isVisible(), false, 'no resizing on a phone');
  await openBig(page, 1);
  await page.waitForFunction(() => document.querySelectorAll('.hw-win').length === 2);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.hw-win')].filter(w => getComputedStyle(w).display !== 'none').length), 1, 'one at a time');
  assert.equal(await page.locator('#hr-dock [data-hwchip]').count(), 2, 'a chip for each');
  await shot(page, 'win-phone');
  await page.locator('#hr-dock [data-hwchip]').first().tap();
  await page.waitForFunction(() => { const v = [...document.querySelectorAll('.hw-win')].filter(w => getComputedStyle(w).display !== 'none'); return v.length === 1 && /Deck 1/.test(v[0].textContent); });
  const b = await page.locator('.hw-win:not(.hw-min) .hw-acts [data-hwa="close"]').boundingBox();
  assert.ok(b.width >= 40 && b.height >= 40, `Close is big enough for a finger (${b.width}x${b.height})`);
  // no sideways scroll
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Arabic (right to left), dark: a new window starts at the right, its bar runs right to left; snapping follows the pointer', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await boardWith(1);
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 820 }, { lang: 'ar', dark: true });
  assert.equal(await page.getAttribute('html', 'dir'), 'rtl');
  await page.waitForFunction(() => !!document.getElementById('hw-layer'));
  await openBig(page);
  await page.waitForSelector('.hw-win .hfv-page', { timeout: 20000 });
  const st = await stageBox(page), w = await box(page);
  assert.ok(st.x + st.width - (w.x + w.width) < 60, `near the right (${JSON.stringify(w)} in ${JSON.stringify(st)})`);
  const menuB = await box(page, '.hw-win [data-hwa="menu"]'), closeB = await box(page, '.hw-win .hw-acts [data-hwa="close"]');
  assert.ok(menuB.x > closeB.x, 'the window menu at the start (right), Close at the end (left)');
  assert.equal(await page.getAttribute('.hw-win .hw-acts [data-hwa="close"]', 'aria-label'), 'إغلاق');
  const bar = await box(page, '.hw-win .hw-title');
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2); await page.mouse.down();
  await page.mouse.move(st.x + st.width - 2, st.y + st.height / 2, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('.hw-win').classList.contains('hw-right'));
  await shot(page, 'win-rtl-dark');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('HUB_WINDOWS off: Open big is the viewer over the board, as before', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await boardWith(1);
  config.hubWindows = false;
  try {
    const { ctx, page, errors } = await pageFor();
    await openBig(page);
    await page.waitForSelector('.hr-filescreen .hfv-page', { timeout: 20000 });
    assert.equal(await page.locator('#hw-layer, .hw-win').count(), 0);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('link[rel=stylesheet]')].some(l => /hub-windows/.test(l.href))), false);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { config.hubWindows = true; }
});

// ---------------------------------------------------------------- PR 2: games, quiet games and live in windows
const sudoku = await games.getGameBySlug('sudoku');
/** The Hub, with Sudoku on My desk (no board files needed). */
async function hubFor(vp = { width: 1280, height: 820 }) {
  for (const x of await HS.stagedFor(teacher, cls)) await HS.unstage(teacher, cls, x.id);
  await HS.stage(teacher, cls, { pick: sudoku.id });
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  // (English: the Arabic test above keeps its language on the account)
  await page.goto(`${BASE}/class/${cls.id}/hub?lang=en`);
  await page.waitForSelector('#hr-stage');
  return { ctx, page, errors };
}
/** Sudoku: its Ready card in the Teacher Area (HUB_WINDOWS on), or My desk's card and Play (off, as before). */
async function playSudoku(page) {
  if (await page.locator('#hr-area-panel').count()) {
    const fold = page.locator('#hr-area-panel [data-haact="fold"][aria-expanded="false"]');
    if (await fold.count()) await fold.click();
    await page.click('#hr-area-panel .ha-card.st-ready .ha-open');
    return;
  }
  await page.click('.hr-tdesk [data-hrstaged]');
  await page.click('.hr-smenu [data-sm="play"]');
}
/** A card that opens a game with no Activities drawer to find it in: a quiet game's or a door's, as the drawer draws them. */
const tapCard = (page, attr, slug, title) => page.evaluate(([attr, slug, title]) => {
  const b = document.createElement('button'); b.type = 'button'; b.setAttribute(attr, slug); b.dataset.icon = '🎮';
  b.innerHTML = `<span class="hr-itemt">${title}</span>`; b.style.cssText = 'position:fixed;left:0;bottom:0;opacity:0';
  document.body.appendChild(b); b.click(); b.remove();
}, [attr, slug, title]);
const frameOf = (page, sel) => page.evaluate(sel => { const f = document.querySelector(sel); return f && { src: f.getAttribute('src'), allow: f.getAttribute('allow') }; }, sel);
const dataOfFrame = async (page, re) => {
  const f = page.frames().find(x => re.test(x.url())); if (!f) return null;
  await f.waitForSelector('#page-data', { state: 'attached' });
  return f.evaluate(() => JSON.parse(document.getElementById('page-data').textContent));
};

test('a phone without the Fullscreen API (iPhone Safari): full screen covers the tab bar, Exit full screen is on top, and Back leaves it too', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  // (the owner on an iPhone, 4 Dec 2026: "I can't escape full screen mode on mobile in the hub". The hidden top bar's
  // blurred backdrop covered the title bar and the tab bar stayed over the window: no way out)
  await boardWith(0);   // (no board file from the tests above over the Teacher Area's cards on this small board)
  const { ctx, page, errors } = await hubFor({ width: 390, height: 844 });
  await ctx.addInitScript(() => { delete Element.prototype.requestFullscreen; Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false }); });
  await page.reload(); await page.waitForSelector('#hr-stage');
  await page.waitForFunction(() => !!document.getElementById('hw-layer'));
  assert.ok(await page.locator('.tabbar').isVisible(), 'the phone has its tab bar');
  // (the Hub meets the tab bar, pinned by the same viewport, and the page never scrolls: on iPhone Safari 100dvh left a
  // gap above the tab bar, the owner's report of 4 Dec 2026)
  const fit = await page.evaluate(() => ({ main: Math.round(document.querySelector('main#main').getBoundingClientRect().bottom), tab: Math.round(document.querySelector('.tabbar').getBoundingClientRect().top), over: document.documentElement.scrollHeight - innerHeight }));
  assert.ok(Math.abs(fit.main - fit.tab) <= 1 && fit.over <= 0, `the Hub meets the tab bar, nothing to scroll (${JSON.stringify(fit)})`);
  await playSudoku(page);
  await page.waitForSelector('.hw-win iframe.hr-playframe');
  const url = page.url();
  for (const how of ['button', 'back']) {
    await page.click('.hw-win .hw-acts [data-hwa="full"]');
    await page.waitForFunction(() => document.body.classList.contains('hw-fullpage'));
    const r = await page.evaluate(() => {
      const on = el => { const R = el.getBoundingClientRect(), h = document.elementFromPoint(R.left + R.width / 2, R.top + R.height / 2); return !!h && el.contains(h); };
      const bars = ['.topbar', '.tabbar', '.cv-bar', '.hr-rail', '.hr-dock'].filter(s => [...document.querySelectorAll(s)].some(el => getComputedStyle(el).display !== 'none'));
      const fr = document.querySelector('.hw-win iframe').getBoundingClientRect();
      const W = document.querySelector('.hw-win').getBoundingClientRect();
      return { exit: on(document.querySelector('.hw-win .hw-acts [data-hwa="full"]')), bars, win: [W.left, W.top, W.right, W.bottom].map(Math.round), vw: innerWidth, frameBottom: Math.round(fr.bottom), vh: innerHeight, frameOnTop: !!document.elementFromPoint(195, innerHeight - 30)?.closest('.hw-win') };
    });
    assert.equal(r.exit, true, `${how}: Exit full screen is on top`);
    assert.deepEqual(r.bars, [], `${how}: the page's bars are out of the way`);
    assert.equal(r.frameOnTop, true, `${how}: the window, not the tab bar, at the bottom`);
    assert.deepEqual(r.win, [0, 0, r.vw, r.vh], `${how}: the window is the whole screen, nothing left at the bottom`);
    assert.ok(r.frameBottom >= r.vh - 2, `${how}: the activity reaches the bottom (${r.frameBottom} of ${r.vh})`);
    await shot(page, `phone-full-${how}`);
    if (how === 'button') await page.click('.hw-win .hw-acts [data-hwa="full"]');
    else await page.goBack();
    await page.waitForFunction(() => !document.body.classList.contains('hw-fullpage') && !document.querySelector('.hw-win').classList.contains('hw-isfull'));
    assert.ok(await page.locator('.tabbar').isVisible(), `${how}: the tab bar is back`);
    assert.equal(await page.locator('.hw-win iframe.hr-playframe').count(), 1, `${how}: the window is still open`);
    assert.equal(page.url(), url, `${how}: still the Hub`);
  }
  // Back once more is the browser's own again: full screen left no step behind
  assert.equal(await page.evaluate(() => !!(history.state && history.state.hwfull)), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a My desk game opens in a window: a preview that never saves, See it as a student; a quiet game keeps the microphone', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await hubFor();
  await page.waitForFunction(() => !!document.getElementById('hw-layer'));
  await playSudoku(page);
  await page.waitForSelector('.hw-win iframe.hr-playframe');
  assert.equal(await page.locator('.hr-player').count(), 0, 'not the layer over the board');
  assert.equal(new URL(page.url()).hash, '', 'the address does not change');
  const f0 = await frameOf(page, '.hw-win iframe');
  assert.equal(f0.src, '/play/sudoku?in=hr&hpv=1', 'the preview');
  assert.equal(f0.allow, 'fullscreen; autoplay; microphone', 'the layer\'s own allow, unchanged');
  assert.equal(await page.locator('.hw-win .hw-badge').innerText(), 'Preview: nothing is saved');
  assert.equal(await page.locator('.hw-win .hw-title').innerText(), sudoku.title);
  await page.waitForFunction(() => { try { return /hpv=1/.test(document.querySelector('.hw-win iframe').contentWindow.location.search); } catch { return false; } });
  const d0 = await dataOfFrame(page, /hpv=1/);
  assert.equal(d0.hubPreview, 'preview'); assert.equal(d0.canSave, false);
  await shot(page, 'game-preview');
  // See it as a student: the same frame (never moved in the page) loads the student's path; the badge says so
  await page.evaluate(() => { document.querySelector('.hw-win iframe').dataset.mark = 'kept'; });
  await page.click('.hw-win [data-hrwin="as"]');
  await page.waitForFunction(() => /hras=1/.test(document.querySelector('.hw-win iframe').getAttribute('src')));
  assert.equal((await frameOf(page, '.hw-win iframe')).src, `/play/sudoku?in=hr&hras=1&hrc=${cls.id}`);
  assert.equal(await page.getAttribute('.hw-win [data-hrwin="as"]', 'aria-pressed'), 'true');
  assert.equal(await page.locator('.hw-win .hw-badge').innerText(), 'As a student');
  assert.equal(await page.evaluate(() => document.querySelector('.hw-win iframe').dataset.mark), 'kept', 'the same frame');
  await page.waitForFunction(() => { try { return /hras=1/.test(document.querySelector('.hw-win iframe').contentWindow.location.search); } catch { return false; } });
  const d1 = await dataOfFrame(page, /hras=1/);
  assert.equal(d1.hubPreview, 'student'); assert.equal(d1.canSave, false);
  await shot(page, 'game-as-student');
  // the board stays usable round it: the dock is there, no layer
  assert.equal(await page.locator('#hr-dock').isVisible(), true);
  // a quiet game: its own play page, the microphone passed on as before, no preview badge (it is for the room)
  await tapCard(page, 'data-hrquiet', 'remis-quiet-meadow', 'Remi\'s Quiet Meadow');
  await page.waitForFunction(() => document.querySelectorAll('.hw-win').length === 2);
  // (by its frame, not by which is in front: a game that takes focus as it loads brings its own window forward)
  const quiet = page.locator('.hw-win', { has: page.locator('iframe[src^="/play/remis-quiet-meadow"]') });
  assert.equal(await quiet.count(), 1);
  assert.equal(await quiet.locator('iframe').getAttribute('src'), '/play/remis-quiet-meadow?in=hr');
  assert.equal(await quiet.locator('iframe').getAttribute('allow'), 'fullscreen; autoplay; microphone', 'quiet games keep the microphone');
  assert.equal(await quiet.locator('.hw-badge').isVisible(), false);
  assert.equal(await quiet.locator('[data-hrwin="as"]').count(), 0);
  // the same card again: the same window, brought forward
  await page.locator('.hw-win').first().locator('[data-hwa="menu"]').focus();
  await tapCard(page, 'data-hrquiet', 'remis-quiet-meadow', 'Remi\'s Quiet Meadow');
  await page.waitForFunction(() => /remis/.test(document.querySelector('.hw-win.hw-front iframe').getAttribute('src')));
  assert.equal(await page.locator('.hw-win').count(), 2);
  // a click inside the back window's game brings it forward; a game taking the focus by itself does not (it was no
  // click: the full run caught Sudoku, reloaded by See it as a student, pulling itself back in front)
  const pt = await page.evaluate(() => {   // (a spot of Sudoku's frame the other window does not cover)
    const f = [...document.querySelectorAll('.hw-win iframe')].find(x => /sudoku/.test(x.getAttribute('src'))), R = f.getBoundingClientRect();
    for (let y = R.top + 20; y < R.bottom - 10; y += 20) for (let x = R.left + 20; x < R.right - 10; x += 20) if (document.elementFromPoint(x, y) === f) return [x, y];
    return null;
  });
  assert.ok(pt, 'part of Sudoku\'s game shows');
  await page.waitForTimeout(2100);   // (past the 2 s after a frame loads, when its own focus does not count)
  await page.evaluate(() => { window.focus(); document.activeElement?.blur(); });   // (the focus on the Hub itself, as after a tap on it)
  await page.mouse.click(pt[0], pt[1]);
  await page.waitForFunction(() => /sudoku/.test(document.querySelector('.hw-win.hw-front iframe').getAttribute('src')));
  // the other one loads again and takes the focus as it loads, as a game can: it stays behind
  await page.evaluate(() => { const f = [...document.querySelectorAll('.hw-win iframe')].find(x => /remis/.test(x.getAttribute('src'))); f.addEventListener('load', () => f.contentWindow.focus(), { once: true }); f.setAttribute('src', f.getAttribute('src')); });
  await page.waitForFunction(() => /remis/.test(document.activeElement?.getAttribute?.('src') || ''));
  await page.waitForTimeout(300);
  assert.match(await page.evaluate(() => document.querySelector('.hw-win.hw-front iframe').getAttribute('src')), /sudoku/, 'a frame taking the focus by itself does not come forward');
  // Close both
  await quiet.locator('.hw-acts [data-hwa="close"]').click();
  await page.click('.hw-win .hw-acts [data-hwa="close"]');
  await page.waitForFunction(() => !document.querySelector('.hw-win'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('3 running frames: a 4th pauses the least used ("Paused to save memory. Tap to resume."), Tap to resume brings it back', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await hubFor({ width: 1366, height: 860 });
  await page.waitForFunction(() => !!document.getElementById('hw-layer'));
  await playSudoku(page);
  await page.waitForSelector('.hw-win iframe');
  for (const [slug, title] of [['atlas-quest', 'Atlas Quest'], ['crossword', 'Crossword']]) await tapCard(page, 'data-hrdoor', slug, title);
  await page.waitForFunction(() => document.querySelectorAll('.hw-win').length === 3);
  assert.equal(await page.locator('.hw-win.hw-ispaused').count(), 0, 'three run');
  await tapCard(page, 'data-hrquiet', 'quiet-bounce', 'Quiet Bounce');
  await page.waitForFunction(() => document.querySelectorAll('.hw-win').length === 4 && document.querySelectorAll('.hw-win.hw-ispaused').length === 1);
  const paused = page.locator('.hw-win.hw-ispaused');
  assert.equal(await paused.locator('.hw-title').innerText(), sudoku.title, 'the least recently used');
  assert.equal(await paused.locator('iframe').getAttribute('src'), 'about:blank', 'its frame unloaded');
  assert.equal(await paused.locator('.hw-paused button').innerText(), 'Paused to save memory. Tap to resume.');
  await shot(page, 'game-paused');
  // (it comes in front: the others cascade over it; once the frames have loaded, so a game taking focus does not pull its own forward)
  await page.waitForFunction(() => [...document.querySelectorAll('.hw-win:not(.hw-ispaused) iframe')].every(f => { try { return f.contentDocument.readyState === 'complete'; } catch { return false; } }));
  await page.waitForTimeout(800);
  await paused.locator('[data-hwa="menu"]').focus();
  await page.waitForFunction(() => document.querySelector('.hw-win.hw-ispaused').classList.contains('hw-front'));
  await paused.locator('.hw-paused button').click();
  await page.waitForFunction(t => [...document.querySelectorAll('.hw-win')].some(w => w.querySelector('.hw-title').textContent === t && w.querySelector('iframe').getAttribute('src') === '/play/sudoku?in=hr&hpv=1' && !w.classList.contains('hw-ispaused')), sudoku.title);
  assert.equal(await page.locator('.hw-win.hw-ispaused').count(), 1, 'another one paused instead');
  assert.notEqual(await page.locator('.hw-win.hw-ispaused .hw-title').innerText(), sudoku.title);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the live layer is a window: beside the open chat, fullscreen; autoplay only, minimized to the dock (no pill)', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await hubFor({ width: 1280, height: 820 });
  await page.waitForFunction(() => !!document.getElementById('hw-layer'));
  // (the chat open, floating over the Hub's end side, as in the test above)
  await page.evaluate(() => {
    let root = document.getElementById('oc-root'); if (!root) { root = document.createElement('div'); root.id = 'oc-root'; document.body.appendChild(root); }
    let oc = document.getElementById('oc'); if (!oc) { oc = document.createElement('aside'); oc.id = 'oc'; oc.className = 'oc'; root.appendChild(oc); }
    oc.hidden = false; Object.assign(oc.style, { position: 'fixed', top: '80px', bottom: '16px', right: '16px', width: '380px', background: '#fff', zIndex: 80 });
    document.body.classList.add('oc-on');
  });
  // the ⋯ menu's Host a live lesson, as the page's own link (data-hr="hostlive")
  await page.evaluate(id => { const a = document.createElement('a'); a.href = `/live?class=${id}`; a.dataset.hr = 'hostlive'; document.body.appendChild(a); a.click(); a.remove(); }, cls.id);
  await page.waitForSelector('.hw-win iframe.hr-liveframe');
  assert.equal(await page.locator('.hr-liveplayer').count(), 0, 'not the layer');
  const f = await frameOf(page, '.hw-win iframe.hr-liveframe');
  assert.equal(f.allow, 'fullscreen; autoplay', 'no microphone');
  assert.equal(f.src, `/live?class=${cls.id}&in=hr`);
  assert.equal(await page.locator('.hw-win .hw-title').innerText(), 'Set up a live activity');
  const w = await box(page), oc = await box(page, '#oc');
  assert.ok(w.x + w.width <= oc.x, `beside the chat, never over it (${w.x + w.width} <= ${oc.x})`);
  assert.equal(await page.locator('#oc').isVisible(), true, 'the chat stays open on a wide screen');
  await page.frameLocator('.hw-win iframe.hr-liveframe').locator('#lv-new').waitFor({ timeout: 20000 });
  await shot(page, 'live-window');
  // Minimize, before any game runs: in the dock, its setup kept (a poll goes by), no pill
  await page.click('.hw-win .hw-acts [data-hwa="min"]');
  await page.waitForSelector('#hr-dock [data-hwchip]');
  await page.waitForTimeout(3500);
  assert.equal(await page.locator('#hr-lgpill').count(), 0, 'no pill');
  assert.equal(await page.locator('.hw-win .hr-liveframe').count(), 1, 'still there, minimized');
  await page.click('#hr-dock [data-hwchip]');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.hw-win')).display !== 'none');
  await page.click('.hw-win .hw-acts [data-hwa="close"]');
  await page.waitForFunction(() => !document.querySelector('.hw-win'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('HUB_WINDOWS off: a My desk game and the live setup open in the layers, as before', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  config.hubWindows = false;
  try {
    const { ctx, page, errors } = await hubFor();
    await playSudoku(page);
    await page.waitForSelector('.hr-player iframe');
    assert.deepEqual(await frameOf(page, '.hr-player iframe'), { src: '/play/sudoku?in=hr', allow: 'fullscreen; autoplay; microphone' });
    assert.equal(new URL(page.url()).hash, `#play=${encodeURIComponent((await HS.stagedFor(teacher, cls))[0].id)}`);
    assert.equal(await page.locator('#hw-layer, .hw-win').count(), 0);
    await page.click('.hr-playback'); await page.waitForSelector('.hr-player', { state: 'detached' });
    await page.goto(`${BASE}/class/${cls.id}/hub?live=mode%3Dboard`);
    await page.waitForSelector('.hr-liveplayer:not([hidden]) .hr-liveframe', { timeout: 20000 });
    assert.equal(await page.getAttribute('.hr-liveframe', 'allow'), 'fullscreen; autoplay');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { config.hubWindows = true; }
});

test('a running live game in its window: Share and End there; Minimize to the dock (no pill); Close leaves it running, the pill opens it again; End', { timeout: 200000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await hubFor({ width: 1366, height: 860 });
  await page.goto(`${BASE}/class/${cls.id}/hub?live=mode%3Dboard`);
  await page.waitForSelector('.hw-win iframe.hr-liveframe', { timeout: 20000 });
  const f = page.frameLocator('.hw-win .hr-liveframe');
  await f.locator('#lv-new').waitFor({ timeout: 20000 });
  const framePath = () => page.evaluate(() => { const fr = document.querySelector('.hw-win .hr-liveframe'); try { return fr.contentWindow.location.pathname; } catch { return ''; } });
  for (let i = 0; i < 8 && !(await framePath()).startsWith('/live/host/'); i++) {
    const next = f.locator('#lv-nav [data-go="next"]');
    if (await next.isVisible().catch(() => false)) await next.click(); else await f.locator('#lv-new [type="submit"]:visible').first().click().catch(() => {});
    await page.waitForTimeout(500);
  }
  await page.waitForFunction(() => { const fr = document.querySelector('.hw-win .hr-liveframe'); try { return fr.contentWindow.location.pathname.startsWith('/live/host/'); } catch { return false; } }, null, { timeout: 20000 });
  // the window's bar says the game; Share and End in its own row
  await page.waitForFunction(() => /Brain Board/.test(document.querySelector('.hw-win .hw-title').textContent), null, { timeout: 15000 });
  await page.waitForSelector('.hw-win .hw-tools [data-lg="end"]:not([hidden])');
  assert.equal(await page.locator('.hw-win .hw-tools [data-lg="share"]').isVisible(), true);
  await shot(page, 'live-running');
  // Minimize: a chip in the dock, no pill
  await page.click('.hw-win .hw-acts [data-hwa="min"]');
  await page.waitForSelector('#hr-dock [data-hwchip]');
  await page.waitForTimeout(3500);   // (a poll goes by)
  assert.equal(await page.locator('#hr-lgpill').count(), 0, 'the dock replaces the pill');
  await page.click('#hr-dock [data-hwchip]');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.hw-win')).display !== 'none');
  // Close: the game keeps running, the pill there; its restore opens the window again on the host page
  await page.click('.hw-win .hw-acts [data-hwa="close"]');
  await page.waitForSelector('#hr-lgpill [data-lg="restore"]');
  assert.equal(await page.locator('.hw-win').count(), 0);
  await page.click('#hr-lgpill [data-lg="restore"]');
  await page.waitForFunction(() => { const fr = document.querySelector('.hw-win .hr-liveframe'); try { return fr.contentWindow.location.pathname.startsWith('/live/host/'); } catch { return false; } }, null, { timeout: 20000 });
  await page.waitForSelector('#hr-lgpill', { state: 'detached' });
  // End from the window
  await page.click('.hw-win .hw-tools [data-lg="end"]');
  await page.locator('dialog[open] [data-ob="ok"]').click();
  await page.waitForSelector('.hw-win .hw-tools [data-lg="end"][hidden]', { state: 'attached', timeout: 15000 });
  assert.equal(LS.openForClass(cls.id), null, 'ended');
  assert.deepEqual(errors, []);
  await ctx.close();
});
