// Oomba Live in the class Hub, frame by frame: the teacher is in the class's Hub (the room of desks), opens More > Host a
// live lesson, and the live layer opens on the setup (Brain Board, the class's level, two teams); the room opens in the
// layer, Share shows the code and QR, a phone types the code and joins with a made-up name (three more join off screen);
// the teacher opens a Science tile, everyone answers, the answer is revealed and the team scores go up.
// Clips: live-pick, live-lobby(-host,-phone), live-game(-host,-phone), and live-game.json (times, and where the game and
// the Share panel are on the Hub's page, for the crops in assemble.mjs).
// The Hub (and the setup) is recorded in a window shaped like the band under the caption (1280 x 620 at 3/2, shown at
// 1920 x 930); the room in a 1440 x 810 window at the same scale, so assemble.mjs can crop the game and the code.
// The server needs the Hub on for DemoTeacher: HOMEROOM=1 HOMEROOM_USERS='*' (README).
import { chromium } from 'playwright';
import { launchOptions } from '../chromium.js';
import fs from 'node:fs';
import http from 'node:http';
import { Capture, VCLOCK, cursorInit, setCursor, glide } from './vc.mjs';
const B = process.env.LIVE_B || 'http://localhost:3350';
const login = async (page, u, pw) => { await page.goto(B + '/login'); await page.fill('#username', u); await page.fill('#password', pw); await Promise.all([page.waitForURL(x => !x.pathname.startsWith('/login')), page.click('button[type=submit]')]); };
const C = '/tmp/claude-0/demo2/clips';
const br = await chromium.launch(launchOptions({ args: ['--use-gl=angle', '--ignore-gpu-blocklist'] }, { headless: true }));
const K = 3 / 2, PW = 1280, PH = 620;
const hc = await br.newContext({ viewport: { width: PW, height: PH }, deviceScaleFactor: K, extraHTTPHeaders: { 'x-forwarded-for': '10.6.7.1' } });
await hc.addInitScript(() => {
  const fix = root => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (/localhost:33\d\d/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/(https?:\/\/)?localhost:33\d\d/g, 'oomba.ai'); };
  document.addEventListener('DOMContentLoaded', () => { fix(document.body); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 ? fix(n) : n.nodeType === 3 && fix(n.parentNode || document.body)))).observe(document.body, { childList: true, subtree: true, characterData: true }); });
});
const host = await hc.newPage(); host.__name = 'host';
await login(host, 'DemoTeacher', 'demo-pass-123');
await hc.addInitScript(VCLOCK);
// One clock for the server, the host and the phones (slowclock.mjs with LIVE_CLOCK_PORT): every timer agrees on screen.
const CLK = process.env.LIVE_CLOCK_URL || 'http://127.0.0.1:3351';
const clk = q => new Promise((res, rej) => http.get(CLK + q, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => res(b)); }).on('error', rej));
try {
  Capture.wall = +(await clk('/now'));
  Capture.onWall = t => clk(`/set?t=${Math.round(t)}`);
  console.log('driving the live clock at', CLK);
} catch (e) { console.log('no clock control at', CLK, '(start the server with LIVE_CLOCK_PORT): each page keeps its own clock', e.message); }
const RIGHT = new Map(fs.readdirSync('server/live/bank/en').flatMap(f => Object.values(JSON.parse(fs.readFileSync('server/live/bank/en/' + f, 'utf8'))).flat()).map(r => [r[0], r[1]]));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const frameOf = p => p.frames().find(f => /\/live\/frame\//.test(f.url()));
const st = async p => { try { return await frameOf(p).evaluate(() => window.__brbTest && window.__brbTest.state && window.__brbTest.state()); } catch { return null; } };
/** Capture frames until fn() is true (checked every frame), at most max seconds. */
async function capUntil(cap, fn, max = 20) { for (let i = 0; i < max * 30; i++) { if (await fn()) return true; await cap.frame(); } log('capUntil timed out'); return false; }
async function stepUntil(cap, fn, max = 20) { for (let i = 0; i < max * 30; i++) { if (await fn()) return true; await cap.stepAll(33.3); await new Promise(r => setTimeout(r, 30)); } log('stepUntil timed out'); return false; }

// A) the class Hub: More > Host a live lesson; the layer's setup (Brain Board picked; level and teams as this teacher
// last set them: Ages 10-11, two teams), then Open the room
await host.goto(B + '/live'); await host.waitForURL(/\/class\/[^/]+\/hub/, { timeout: 20000 });
const HUB = new URL(host.url()); HUB.search = '';
await host.goto(HUB.href); await host.waitForLoadState('networkidle').catch(() => {});
const hostFrame = () => host.frames().find(f => /\/live(\/host\/|\?|$)/.test(new URL(f.url()).pathname + new URL(f.url()).search) && f !== host.mainFrame());
let cap = new Capture([host], `${C}/tmp-pick`);
await cap.advance(1500);
// the first-visit tour and the Lessons drawer are put away (off camera)
for (let i = 0; i < 3; i++) { const sk = host.locator('[data-tour="skip"]'); if (await sk.isVisible().catch(() => false)) await sk.click(); await cap.advance(200); }
{ const x = host.locator('.hr-drx:visible').first(); if (await x.count()) await x.click().catch(() => {}); await cap.advance(600); }
// the board's Fit is small in this window: two steps of its own zoom, so the desks and names read
for (let i = 0; i < 2; i++) { await host.locator('button:text-is("+")').first().click().catch(e => log('zoom', e.message)); await cap.advance(400); }
await host.evaluate(() => document.activeElement && document.activeElement.blur());   // no focus ring left on the zoom
await cursorInit(host); await setCursor(host, PW * 0.62, PH * 0.55);
await cap.seconds(0.5);
await glide(cap, host, host.locator('#hr-dock [data-hr="menu"]'), { sec: 0.55 }); await cap.seconds(0.3);
await glide(cap, host, host.locator('[data-hr="hostlive"]'), { sec: 0.45 });
await capUntil(cap, async () => { const f = hostFrame(); return !!f && await f.locator('#lv-new').isVisible().catch(() => false); }, 20);
await cap.seconds(0.5);
const hf0 = hostFrame();
const next = async () => { await glide(cap, host, hf0.locator('#lv-nav [data-go="next"]:visible'), { sec: 0.4 }); await cap.seconds(0.45); };
await next(); await next(); await next();
const open = hf0.locator('#lv-new [type="submit"]:visible').first();
await glide(cap, host, open, { sec: 0.45, click: false }); await cap.seconds(0.15);
cap.encode('live-pick', { host: [PW * K, PH * K] }); log('pick captured');
await host.setViewportSize({ width: 1440, height: 810 });
await open.click();
// a room left open by an earlier run: end it and open this one (off camera)
for (let i = 0; i < 40; i++) {
  const f = hostFrame(); if (f && new URL(f.url()).pathname.startsWith('/live/host/')) break;
  const again = f && f.locator('button:has-text("End it and open")'); if (again && await again.isVisible().catch(() => false)) await again.click();
  await new Promise(r => setTimeout(r, 250));
}
const hf = hostFrame(); log('host', hf.url());
cap = new Capture([host], `${C}/tmp-x`);
await stepUntil(cap, async () => frameOf(host) && await st(host), 30);
await cap.advance(1500);
await host.waitForSelector('.hr-liveplayer [data-lg="share"]:not([hidden])', { timeout: 20000 });

// B) phones join
const phones = [];
for (let i = 0; i < 4; i++) {
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, extraHTTPHeaders: { 'x-forwarded-for': `10.6.10.${i + 5}` } });
  await c.addInitScript(VCLOCK);
  const p = await c.newPage(); p.__name = 'phone'; phones.push(p);
}
const ph = phones[0];
await ph.goto(B + '/join'); await ph.waitForLoadState('networkidle').catch(() => {});
cap = new Capture([host, ph], `${C}/tmp-lobby`, phones.slice(1));
// Share on the layer's bar: the join link, the code and a QR for anyone (guests get a safe made-up name)
await cursorInit(host); await setCursor(host, 1440 * 0.6, 810 * 0.6);
await cap.seconds(0.3);
const shareB = host.locator('.hr-liveplayer [data-lg="share"]');
await glide(cap, host, shareB, { sec: 0.5, click: false });
await shareB.click(); await host.waitForSelector('#hr-lgsharebox:not([hidden]) [data-lgqr] svg', { timeout: 15000 });
await host.evaluate(() => { const i = document.getElementById('hr-lglink'); if (i) i.value = i.value.replace(/^https?:\/\/localhost:33\d\d/, 'https://oomba.ai'); });
{ const at = await host.evaluate(() => window.__cur); await cap.frames(9, i => setCursor(host, at.x, at.y, i / 9)); await setCursor(host, -200, -200); }
const code = (await host.textContent('#hr-lgsharebox .hr-lgcode')).replace(/\s/g, ''); log('code', code);
const joinOff = async p => {
  await p.goto(`${B}/join#${code}`); await p.click('#lv-join button[type=submit]');
  await p.locator('#lv-go').waitFor({ timeout: 10000 }); await Promise.all([p.waitForURL(/\/live\/play\//, { timeout: 20000 }).catch(() => {}), p.click('#lv-go')]);
};
// one classmate is in already (off screen), so the room isn't empty and the phone on screen joins the other team
await joinOff(phones[1]); await cap.advance(800);
await cap.advance(500);
await cap.seconds(0.5);
const box = ph.locator('#lv-join input').first(); await box.click();
for (const ch of code) { await ph.keyboard.type(ch); await cap.frames(4); }
await cap.seconds(0.3);
await ph.click('#lv-join button[type=submit]', { noWaitAfter: true });
await capUntil(cap, async () => await ph.locator('#lv-go').isVisible().catch(() => false), 10); await cap.seconds(0.6);
await Promise.all([ph.waitForURL(/\/live\/play\//, { timeout: 20000 }).catch(() => {}), ph.click('#lv-go', { noWaitAfter: true })]);
await capUntil(cap, async () => !!(await st(ph)), 20);
for (const p of phones.slice(2)) { await joinOff(p); await cap.seconds(0.5); }
await cap.seconds(1.4);
// where the Share panel and the game are on the Hub's page (css px), for the crops
const boxes = await host.evaluate(() => {
  const r = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  const lf = document.querySelector('.hr-liveframe'), o = lf.getBoundingClientRect();
  const g = r(lf.contentDocument.querySelector('iframe'));
  // the bottom of the names in the room (the crop ends there, above the host's buttons under the Share panel)
  let names = 0; try { const gd = lf.contentDocument.querySelector('iframe'), gi = gd.getBoundingClientRect(); for (const e of gd.contentDocument.querySelectorAll('body *')) { const b = e.getBoundingClientRect(); if (b.height && b.height < 80 && /Panda|Fox|Tiger|Otter|Hedgehog|Dolphin|Penguin|Koala/.test(e.textContent) && !e.children.length) names = Math.max(names, b.bottom + gi.y + o.y); } } catch { /* cross-origin */ }
  return { card: r(document.getElementById('hr-lgsharebox')), player: r(document.querySelector('.hr-liveplayer')), game: { x: g.x + o.x, y: g.y + o.y, w: g.w, h: g.h }, names: Math.round(names) || null };
});
cap.encode('live-lobby', { host: [1440 * K, Math.round(810 * K / 2) * 2], phone: [780, 1688] }); log('lobby captured', JSON.stringify(boxes));

// C) the game: the teacher opens a Science tile, everyone answers, the answer shows and the team scores go up
// the Share panel is closed (off camera) and the teacher starts the game
await host.keyboard.press('Escape'); await host.waitForSelector('#hr-lgsharebox', { state: 'hidden' }).catch(() => {});
cap = new Capture([host, ph], `${C}/tmp-game`, phones.slice(1));
await cap.seconds(0.3);
await hf.locator('[data-lv-act="start"]:not([hidden])').click({ noWaitAfter: true });
await capUntil(cap, async () => { const s = await st(host); return s && s.canPick; }, 25);
await cursorInit(host); await setCursor(host, 1440 * 0.55, 810 * 0.85);
const M = { board: cap.n / 30 };
await cap.seconds(0.5);
M.pick = cap.n / 30;
// tiles are listed column by column (5 rows each): Science (column 2), 200 points
await glide(cap, host, frameOf(host).locator('.bb-tile').nth(6), { sec: 0.55 });
{ const s0 = await host.evaluate(() => window.__cur), n = 18;   // the cursor eases off the board, to the controls
  await cap.frames(n, i => { const k = (i + 1) / n, e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; return setCursor(host, s0.x + (1250 - s0.x) * e, s0.y + (760 - s0.y) * e); }); }
await capUntil(cap, async () => { const s = await st(ph); return s && s.phase === 'playing' && s.question && !s.question.answered; }, 25);
M.q = cap.n / 30; log('question at', M.q);
await cap.seconds(1.4);
{ const f = frameOf(ph); const ps = await st(ph); const right = ps && ps.question && RIGHT.get(ps.question.q); const ok = right ? ps.question.choices.indexOf(right) : -1; log('answer', ok, right, ps && ps.question && ps.question.q);
  M.ok = ok >= 0 ? ok : 0;
  await f.evaluate(i => window.__brbTest.answer(i), M.ok).catch(() => {}); }
M.a = cap.n / 30;
await cap.seconds(0.5);
// two more right answers and one wrong one from the phones off screen
for (const [i, p] of phones.slice(1).entries()) { await frameOf(p).evaluate(i => window.__brbTest.answer(i), i < 2 ? M.ok : (M.ok + 1) % 4).catch(() => {}); await cap.seconds(0.3); }
await capUntil(cap, async () => { const s = await st(host); return s && s.phase === 'between'; }, 25);
M.r = cap.n / 30; log('revealed at', M.r);
await cap.seconds(5.5);
M.end = cap.n / 30;
fs.writeFileSync(`${C}/live-game.json`, JSON.stringify({ ...M, ...boxes, scale: K }));
cap.encode('live-game', { host: [1440 * K, Math.round(810 * K / 2) * 2], phone: [780, 1688] }); log('game captured', M);
await br.close();
