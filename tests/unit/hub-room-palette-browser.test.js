// The class's tool room on the Hub's board (docs/decisions.md "Hub: Start with my class"; public/js/homeroom-classroom.js),
// staging recheck: the room's palette is never under the room dock or the chat's bubble. With the Activities drawer open
// beside the room at 1280 (and 1024) the framed room is under 900px wide, so its palette is a strip at its bottom, where
// the dock floats; on a phone the bubble sits just above the dock, over the strip's end. Every palette item, scrolled
// into view in its strip, must be the topmost thing at its center, in the Hub and in the frame.
// HUBROOMPAL_SHOTS=<dir> saves screenshots there. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HT = await import('../../server/services/homeroom-tools.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUBROOMPAL_SHOTS || '';

const boss = await createUser({ username: 'HrpBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Pal Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Pal', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: teacher.id })).class;
for (const n of ['Ada', 'Ben']) { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); }
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

// (each palette item, scrolled into view in its strip: what is on top at its visible center, in the Hub and in the frame)
async function paletteHits(page) {
  const f = page.frames().find(x => x.url().includes('host=hub'));
  const fr = await page.evaluate(() => { const r = document.querySelector('.hr-crframe').getBoundingClientRect(); return { x: r.left, y: r.top }; });
  const n = await f.evaluate(() => document.querySelectorAll('#rm-pal button, #rm-pal [data-hradd], #rm-pal select').length);
  const out = [];
  for (let i = 0; i < n; i++) {
    const it = await f.evaluate(i => {
      const el = document.querySelectorAll('#rm-pal button, #rm-pal [data-hradd], #rm-pal select')[i];
      if (!el.getClientRects().length) return null;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect(), p = document.getElementById('rm-pal').getBoundingClientRect();
      const L = Math.max(r.left, p.left), R = Math.min(r.right, p.right), T = Math.max(r.top, p.top), B = Math.min(r.bottom, p.bottom);
      if (R - L < 4 || B - T < 4) return { t: (el.getAttribute('aria-label') || el.textContent).trim().slice(0, 24), hit: 'clipped' };
      const x = (L + R) / 2, y = (T + B) / 2, h = document.elementFromPoint(x, y);
      return { t: (el.getAttribute('aria-label') || el.getAttribute('data-hradd') || el.textContent).trim().slice(0, 24), x, y, hit: h && (h === el || el.contains(h)) ? 'top' : h ? `frame:${h.className || h.tagName}` : 'none' };
    }, i);
    if (!it) continue;
    if (it.hit === 'top') {
      const host = await page.evaluate(([x, y]) => { const h = document.elementFromPoint(x, y); return h && h.classList.contains('hr-crframe') ? 'top' : h ? `hub:${h.id || h.className}` : 'none'; }, [fr.x + it.x, fr.y + it.y]);
      it.hit = host;
    }
    out.push(`${it.t}: ${it.hit}`);
  }
  return out;
}

test('the room\'s palette is never under the room dock or the chat bubble: 1280 and 1024 with the drawer open and closed, 390, 360', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  const run = await HT.handOutTool(teacher, cls, { tool: 'base-ten-blocks', to: { kind: 'all' }, board: true }); assert.ok(run.ok);
  const cases = [[{ width: 1280, height: 800 }, true, '1280-drawer'], [{ width: 1280, height: 800 }, false, '1280'], [{ width: 1024, height: 768 }, true, '1024-drawer'], [{ width: 1024, height: 768 }, false, '1024'], [{ width: 390, height: 844 }, false, '390'], [{ width: 360, height: 740 }, false, '360'], [{ width: 1024, height: 768 }, true, '1024-drawer-pill', true], [{ width: 390, height: 844 }, false, '390-pill', true]];
  for (const [vp, drawer, tag, pill] of cases) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: SHOTS ? 2 : 1 });
    const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e.stack || e)));
    await page.goto(`${BASE}/class/${cls.id}/hub`);
    await page.waitForSelector('#hr-roomdock [data-rd="end"]', { timeout: 15000 });
    if (drawer) { await page.click('#hr-rail [data-hrrail="lessons"]'); await page.waitForSelector('#hr-panel [data-cq]', { state: 'visible' }); }
    // (the dock fits again as soon as the drawer narrows the room, not on a later redraw: the staging recheck of #826)
    if (tag === '1024-drawer') await page.waitForFunction(() => { const sc = document.querySelector('#hr-roomdock .hr-dockscroll'); return sc && sc.scrollWidth <= sc.clientWidth + 2; }, null, { timeout: 1200 });
    const f = page.frames().find(x => x.url().includes('host=hub'));
    await f.waitForSelector('#rm-pal .mp-palette[data-hradd]', { timeout: 15000 });
    if (vp.width < 820) await page.waitForSelector('#oc-bubble:not([hidden])', { timeout: 15000 });
    // (the chat bubble minimized to its pill: the staging recheck of #822 found the pill over the strip's end)
    if (pill) { await page.waitForSelector('#oc-tuck:not([hidden])', { timeout: 15000 }); await page.click('#oc-tuck'); await page.waitForSelector('#oc-bubble.oc-pill:not([hidden])', { timeout: 5000 }); }
    await page.waitForTimeout(pill ? 1600 : 800);
    // (the cases this is about: the strip with the dock over the frame's bottom, and the bubble beside it on a phone)
    if (drawer && vp.width === 1280) assert.ok(await f.evaluate(() => innerWidth < 900), `${tag}: the room is narrow, its palette a strip`);
    // (the dock's More stays in view, never cut off by its scrolling middle: the staging recheck of #822, 1024 with the drawer)
    const more = await page.evaluate(() => { const b = document.querySelector('#hr-roomdock [data-rd="more"]'); if (!b) return 'none'; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, h = document.elementFromPoint(x, y); return h && b.contains(h) ? 'top' : `hidden:${h && (h.id || h.className)}`; });
    assert.equal(more, 'top', `${tag}: the dock's More in view`);
    // (and nothing in the dock runs under More: the staging recheck of #824 found Bring everyone to me under it)
    const under = await page.evaluate(() => { const m = document.querySelector('#hr-roomdock [data-rd="more"]'), sc = document.querySelector('#hr-roomdock .hr-dockscroll'); if (!m || !sc) return null; const M = m.getBoundingClientRect(), S = sc.getBoundingClientRect(); return { scRight: Math.round(S.right), moreLeft: Math.round(M.left), cls: [...document.querySelectorAll('#hr-roomdock > *')].map(e => `${e.className}:${Math.round(e.getBoundingClientRect().left)}-${Math.round(e.getBoundingClientRect().right)}`).join(' | ') }; });
    // (with the drawer open at 1024 the dock's middle fits without scrolling: Bring everyone to me was half under More)
    if (tag === '1024-drawer') assert.equal(await page.evaluate(() => { const sc = document.querySelector('#hr-roomdock .hr-dockscroll'); return sc.scrollWidth <= sc.clientWidth + 2 || JSON.stringify([sc.scrollWidth, sc.clientWidth, [...sc.children].map(e => (e.dataset.rd || e.dataset.hr || e.className) + ':' + Math.round(e.getBoundingClientRect().width)), document.getElementById('hr-roomdock').getBoundingClientRect().width]); }), true, `${tag}: the dock's middle fits`);
    // (and it stays fitted when fitted again: the icons-only look left on while measuring made the labeled dock seem to
    // fit, so each fit undid the last, and the full run on a busy machine caught it with Bring everyone to me under More)
    if (tag === '1024-drawer') for (const n of [1, 2]) {
      await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => { const sc = document.querySelector('#hr-roomdock .hr-dockscroll'); return sc.scrollWidth <= sc.clientWidth + 2; }), true, `${tag}: the dock's middle still fits after fit ${n}`);
    }
    if (under) assert.ok(under.scRight <= under.moreLeft + 1, `${tag}: the dock's scrolling part ends before More (${JSON.stringify(under)})`);
    // (the dock narrows with nothing the observers or transitionend see: on staging at 1024 the drawer left it
    // unfitted. The once-a-second check fits it again)
    if (tag === '1280') {
      await page.evaluate(() => { document.getElementById('hr-roomdock').style.maxWidth = '560px'; });
      await page.waitForFunction(() => { const sc = document.querySelector('#hr-roomdock .hr-dockscroll'); return sc && sc.scrollWidth <= sc.clientWidth + 2; }, null, { timeout: 2500 });
      await page.evaluate(() => { document.getElementById('hr-roomdock').style.maxWidth = ''; });
    }
    const hits = await paletteHits(page);
    assert.ok(hits.length >= 8, `${tag}: the palette's items (${hits.length})`);
    assert.deepEqual(hits.filter(h => !h.endsWith(': top')), [], `${tag}: every palette item on top`);
    if (SHOTS && (tag === '1280-drawer' || tag === '390')) { fs.mkdirSync(SHOTS, { recursive: true }); await f.evaluate(() => { document.getElementById('rm-pal').scrollLeft = 0; }); await page.screenshot({ path: path.join(SHOTS, `room-${tag}.png`) }); }
    assert.deepEqual(errors.filter(e => !/ResizeObserver/.test(e)), [], `${tag}: no page errors`);
    await ctx.close();
  }
  for (const x of await HT.boardList(cls)) await HT.removeTool(teacher, cls, x.id);
});
