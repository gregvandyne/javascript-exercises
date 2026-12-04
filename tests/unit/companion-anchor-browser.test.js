// The Oomba chat anchored at the bottom, with Minimize (the owner, 30 Nov 2026: "the movement of the oomba chat is all over
// the place, let's anchor it to the bottom like it was but allow users to minimize it"; docs/decisions.md "Oomba chat:
// anchored at the bottom, with Minimize (30 Nov)"), in a real browser at 1280 and a 390 x 844 phone, and right to left:
//   - a fresh browser shows the round bubble at the bottom right (never minimized), with its Minimize button;
//   - the bubble stays put as the page scrolls; the phone's sheet reaches the bottom of the screen;
//   - Minimize (the bubble's button, or the panel's) makes it a small pill in the same corner, above the tab bar;
//     it is kept for this teacher after a reload (localStorage) and a tap on it opens the chat with the conversation
//     and the words in the box as they were; the round bubble is back after;
//   - with storage blocked it still minimizes and opens, with no errors.
// The AI is a stand-in (services/companion.js hooks.create). COMPANION_SHOTS=<dir> saves pictures.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();
await seed({ quiet: true });

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.COMPANION_SHOTS || '';

const boss = await createUser({ username: 'AnchorBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Anchor Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Anchor', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
const cls = (await S.createClass(boss, oak.id, { name: 'Room 4 Anchors', grade: '3', teacherId: teacher.id })).class;
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { CO.hooks.create = null; if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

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
const rect = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; }, sel);
const VIEWS = [[{ width: 1280, height: 800 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']];

test('a fresh browser: the round bubble at the bottom corner with its Minimize button; it stays put as the page scrolls', { skip }, async () => {
  for (const [vp, tag] of VIEWS) {
    const { ctx, page, errors } = await pageFor(vp);
    await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
    await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
    assert.equal(await page.evaluate(() => document.getElementById('oc-bubble').classList.contains('oc-pill')), false, `${tag}: not minimized by default`);
    const tuck = page.locator('#oc-tuck');
    assert.equal(await tuck.isVisible(), true, `${tag}: Minimize is shown`);
    assert.equal(await tuck.getAttribute('aria-label'), 'Minimize Oomba');
    const b = await rect(page, '#oc-bubble');
    assert.ok(b.right <= vp.width - 8 && b.right >= vp.width - 24, `${tag}: at the end (right)`);
    const tab = tag === 'phone' ? await rect(page, '.tabbar') : null;
    if (tab) assert.ok(b.bottom <= tab.y - 8 && b.bottom >= tab.y - 30, `${tag}: just above the tab bar`);
    else assert.ok(b.bottom >= vp.height - 24 && b.bottom <= vp.height - 8, `${tag}: at the bottom`);
    const tr = await rect(page, '#oc-tuck');
    assert.ok(tr.w >= 24 && tr.x < b.x + 12 && tr.y < b.y + 12, `${tag}: Minimize at the bubble's top corner`);
    for (const y of [400, 100000, 0]) {
      await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y);
      await page.waitForTimeout(150);
      assert.deepEqual(await rect(page, '#oc-bubble'), b, `${tag}: the same place after scrolling to ${y}`);
    }
    await shot(page, `anchor-bubble-${tag}`);
    // The phone's sheet: anchored to the bottom of the screen (the tab bar steps aside while it is open).
    await page.click('#oc-bubble');
    await page.waitForSelector('#oc-in', { state: 'visible' });
    const p = await rect(page, '#oc');
    if (tag === 'phone') { assert.ok(Math.abs(p.bottom - vp.height) <= 1, 'the sheet reaches the bottom'); assert.ok(p.w >= vp.width - 1, 'full width'); }
    else assert.ok(Math.abs(p.bottom - vp.height) <= 1 && Math.abs(p.right - vp.width) <= 1, 'the panel at the end, to the bottom');
    assert.equal(await tuck.isVisible(), false, `${tag}: no Minimize button over the open panel`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('Minimize: a small pill in the corner, kept after a reload; a tap opens the chat with its conversation and the typed words', { skip }, async () => {
  for (const [vp, tag] of VIEWS) {
    await CO.reset(teacher);
    CO.hooks.create = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Hello from the stand-in.' }] });
    const { ctx, page, errors } = await pageFor(vp);
    await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
    await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
    const round = await rect(page, '#oc-bubble');
    await page.click('#oc-bubble');
    await page.fill('#oc-in', 'Hello Oomba');
    await page.click('#oc-send');
    await page.waitForSelector('.oc-msg.bot:has-text("Hello from the stand-in.")', { timeout: 20000 });
    await page.fill('#oc-in', 'A draft I have not sent');
    // The panel's own Minimize: the pill.
    await page.click('#oc [data-c="min"]');
    await page.waitForSelector('#oc-bubble.oc-pill:not([hidden])');
    assert.equal(await page.locator('#oc').isHidden(), true);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'oc-bubble', `${tag}: focus on the pill`);
    const pill = await rect(page, '#oc-bubble');
    assert.ok(pill.h >= 44 && pill.h < round.h, `${tag}: shorter than the round bubble (${pill.h} < ${round.h}), still 44px to tap`);
    assert.ok(pill.bottom > round.bottom && pill.right > round.right - 1, `${tag}: lower, in the corner`);
    assert.ok(pill.right <= vp.width - 4, `${tag}: on screen`);
    if (tag === 'phone') { const tab = await rect(page, '.tabbar'); assert.ok(pill.bottom <= tab.y - 4, 'above the tab bar'); }
    assert.equal(await page.locator('#oc-tuck').isVisible(), false, 'no Minimize on the pill');
    assert.match(await page.textContent('#oc-bubble'), /Oomba/);
    await shot(page, `anchor-pill-${tag}`);
    // Kept for this teacher after a reload.
    await page.reload();
    await page.waitForSelector('#oc-bubble.oc-pill:not([hidden])', { timeout: 15000 });
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('oc-tuck:')).length), 1);
    // A tap opens the chat as it was.
    await page.click('#oc-bubble');
    await page.waitForSelector('#oc-in', { state: 'visible' });
    assert.equal(await page.inputValue('#oc-in'), 'A draft I have not sent', `${tag}: the typed words are still there`);
    assert.ok((await page.locator('.oc-msg.me:has-text("Hello Oomba")').count()) === 1, `${tag}: the conversation is still there`);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('oc-tuck:')).length), 0, 'restored: no longer minimized');
    // Close: the round bubble with its Minimize; the bubble's own Minimize makes the pill again.
    await page.click('#oc [data-c="close"]');
    await page.waitForSelector('#oc-bubble:not(.oc-pill):not([hidden])');
    assert.deepEqual(await rect(page, '#oc-bubble'), round, `${tag}: the round bubble where it was`);
    await page.click('#oc-tuck');
    await page.waitForSelector('#oc-bubble.oc-pill');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'oc-bubble', `${tag}: focus moves to the pill`);
    CO.hooks.create = null;
    await C.allSettled();
    assert.deepEqual(errors, []);
    await ctx.close();
    // Another browser for the same teacher starts with the round bubble.
    const fresh = await pageFor(vp);
    await fresh.page.goto(`${BASE}/class/${cls.id}?view=assigned`);
    await fresh.page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
    assert.equal(await fresh.page.evaluate(() => document.getElementById('oc-bubble').classList.contains('oc-pill')), false, `${tag}: a fresh browser is not minimized`);
    await fresh.ctx.close();
  }
});

test('right to left at 390: the bubble, its Minimize and the pill at the left corner; storage blocked: no errors', { skip }, async () => {
  const { ctx, page, errors } = await pageFor({ width: 390, height: 844 }, { locale: 'he' });
  await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
  await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
  const b = await rect(page, '#oc-bubble');
  assert.ok(b.x >= 8 && b.x <= 24, 'at the left');
  const tr = await rect(page, '#oc-tuck');
  assert.ok(tr.x + tr.w > b.right - 12, 'Minimize at its top corner (start side)');
  await page.click('#oc-tuck');
  const pill = await rect(page, '#oc-bubble.oc-pill');
  assert.ok(pill.x >= 4 && pill.x <= 12, 'the pill at the left corner');
  await shot(page, 'anchor-pill-he');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'no sideways scroll');
  assert.deepEqual(errors, []);
  await ctx.close();
  const blocked = await pageFor({ width: 390, height: 844 }, { noStorage: true });
  await blocked.page.goto(`${BASE}/class/${cls.id}?view=assigned`);
  await blocked.page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
  await blocked.page.click('#oc-tuck');
  await blocked.page.waitForSelector('#oc-bubble.oc-pill');
  await blocked.page.click('#oc-bubble');
  await blocked.page.waitForSelector('#oc-in', { state: 'visible' });
  assert.deepEqual(blocked.errors, []);
  await blocked.ctx.close();
});
