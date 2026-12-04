// Hub buttons in dark mode, in a real browser (public/css/homeroom.css): a primary chunk (btn btn-primary hr-chunk) keeps
// the chunk's card face, so its text must follow the card (Ink on a dark card was 1.1:1), and Arrange seats' Done on the
// Leaf face takes Ink (white was 3.5:1). Text against the blended background behind it, at least 4.5:1 in dark mode at
// 1280 and 390, and the same buttons in light mode: the student desk's Join (a live activity for the class) and Allow
// (the teacher asks to see the screen), the Hub's Hand out (Select several) and Done (Arrange seats), and every other
// visible button on those screens. Hovered, Join stays readable. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.liveClassroom = true;
const { createApp } = await import('../../server/app.js');
const { qa } = await import('../../server/db.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const games = await import('../../server/services/games.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HW = await import('../../server/services/homeroom-watch.js');
const HV = await import('../../server/services/homeroom-live.js');
const LS = await import('../../server/services/classlive-sessions.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'HdcBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Dark Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Rivera', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: '4B Math', teacherId: teacher.id })).class;
const kids = await Promise.all(
  ['Ada', 'Ben', 'Cleo'].map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); })
);
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
{
  const g = await games.createGame(official.id, { title: 'Would You Rather Live' });
  const v = await games.addVersion(g.id, fs.readFileSync('seed-games/would-you-rather-live.html', 'utf8'), { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run(`UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=?, icon=? WHERE id=?`, v.id, 'would-you-rather-live', '🤔', g.id);
}
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  // a live activity for the class (the desk's Join banner) and a live class (the teacher may ask to see a screen)
  const r = await LS.createSession(teacher, { mode: 'wyr', audience: 'class', classId: cls.id });
  assert.ok(r.ok !== false, `live activity: ${r.code}`);
  await H.setLive(teacher, cls, 'start');
  await HV.pulse(kids[0], cls, { where: 'desk', idle: 2 });
});
test.after(async () => { for (const s of LS.openSessions()) await LS.endSession(s.id); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(who, path, viewport, scheme) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: scheme });
  const [name, value] = (await cookieOf(who.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage();
  await page.goto(BASE + path);
  return { ctx, page };
}

/** Each visible button's (or button-styled link's) worst text contrast: the text's colour over the background colours
 *  stacked behind it, read from the computed styles (a 1x1 canvas turns any colour syntax into RGBA). */
const contrasts = (page, sel) => page.evaluate(sel => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = s => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (t, b) => [0, 1, 2].map(i => t[i] * t[3] + b[i] * (1 - t[3]));
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = el => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 1) break; } let acc = [255, 255, 255]; for (let i = layers.length - 1; i >= 0; i--) acc = over(layers[i], acc); return acc; };
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden'; };
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!vis(el) || el.disabled) continue;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, worst = Infinity;
    while ((n = w.nextNode())) {
      if (!/[\p{L}\p{N}]/u.test(n.textContent)) continue;
      const p = n.parentElement; if (!vis(p)) continue;
      const bg = bgOf(p); worst = Math.min(worst, ratio(over(rgba(getComputedStyle(p).color), bg), bg));
    }
    if (worst < Infinity) out.push({ el: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}"`, ratio: Math.round(worst * 100) / 100 });
  }
  return out;
}, sel);
const BUTTONS = 'button, a.btn, a.hr-chunk, [role="button"]';
/** The named buttons are there, and they and every other visible button are at least 4.5:1. */
async function readable(page, must, label) {
  for (const m of must) assert.ok(await page.locator(`${m}:visible`).count(), `${label}: ${m} shows`);
  const named = await contrasts(page, must.join(', '));
  assert.ok(named.length >= must.length, `${label}: the named buttons measured`);
  const low = (await contrasts(page, BUTTONS)).filter(x => x.ratio < 4.5);
  assert.deepEqual(low, [], `${label}: every button at least 4.5:1`);
}

for (const scheme of ['dark', 'light']) {
  test(`${scheme}: the desk's Join and Allow, the Hub's Hand out and Done, at least 4.5:1 at 1280 and 390`, { timeout: 200000 }, async t => {
    if (skip) return t.skip(skip);
    for (const vp of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
      const tag = `${scheme} ${vp.width}`;
      // the student's desk: the live activity's banner with Join, then the teacher asks to see the screen: Allow
      const D = await open(kids[0], `/class/${cls.id}/desk`, vp, scheme);
      await D.page.waitForSelector('#hd-lgbar [data-lgjoin]', { timeout: 15000 });
      await readable(D.page, ['#hd-lgbar [data-lgjoin]'], `${tag} desk Join`);
      // green in both themes (the owner chose it, 1 Dec 2026): the accent face, the same as --accent
      const face = await D.page.evaluate(() => { const b = document.querySelector('#hd-lgbar [data-lgjoin]'), a = document.createElement('i'); a.style.color = 'var(--accent)'; document.body.append(a); const want = getComputedStyle(a).color; a.remove(); return [getComputedStyle(b).backgroundColor, want]; });
      assert.equal(face[0], face[1], `${tag}: Join is green`);
      // hovered: the accent face, and Ink on it
      await D.page.hover('#hd-lgbar [data-lgjoin]'); await D.page.waitForTimeout(250);
      const [hov] = await contrasts(D.page, '#hd-lgbar [data-lgjoin]');
      assert.ok(hov.ratio >= 4.5, `${tag}: Join hovered ${hov.ratio}`);
      await D.page.mouse.move(0, 0);
      assert.ok((await HW.askToSee(teacher, cls, kids[0].id)).ok !== false, 'asked to see');
      await D.page.waitForSelector('[data-hdsee="allow"]', { timeout: 15000 });
      await readable(D.page, ['[data-hdsee="allow"]', '#hd-lgbar [data-lgjoin]'], `${tag} desk Allow`);
      await D.page.click('[data-hdsee="no"]');
      await D.ctx.close();
      // the teacher's Hub: Select two practice cards (Hand out, at 1280), then Arrange seats (Make a team, Done)
      const T = await open(teacher, `/class/${cls.id}/hub`, vp, scheme);
      await T.page.waitForSelector('#hr-dock .hr-dockb, #hr-dock .hr-dockstart');
      if (vp.width >= 1000) {   // (Select in the Activities drawer; a phone's is in the catalog sheet)
        const rail = T.page.locator('#hr-rail [data-hrrail="lessons"]');
        if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
        await T.page.click('#hr-panel [data-cselect]');
        await T.page.evaluate(() => { for (const el of [...document.querySelectorAll('#hr-panel [data-hritem^="T:task:"]')].slice(0, 2)) { el.closest('li').hidden = false; el.click(); } });
        await T.page.waitForSelector('[data-msel="go"]:not([disabled])');
        await readable(T.page, ['[data-msel="go"]'], `${tag} Hub Hand out`);
        await T.page.click('[data-msel="clear"]:visible').catch(() => {});
      }
      await T.page.click('#hr-rail [data-hrrail="seats"]');
      await T.page.waitForSelector('#hr-dr-seats [data-hr="seatsdone"]');
      await readable(T.page, ['#hr-dr-seats [data-hr="seatsdone"]', '#hr-dr-seats [data-hr="teampick"]'], `${tag} Hub Arrange seats`);
      await T.ctx.close();
    }
  });
}
