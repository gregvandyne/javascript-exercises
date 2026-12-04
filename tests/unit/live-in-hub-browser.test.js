// Live games start in the Hub (docs/decisions.md "Live games start in the Hub"), in a real browser:
//   - /live?mode=board on its own lands on the class's Hub with the live layer open, Brain Board preselected, the address
//     back to the Hub's own; the setup page there has no "Anyone with the code" and links My question sets;
//   - while the game runs, Share on the layer's bar shows the join link, the code and a QR code; Copy; Escape closes it;
//   - "Which class?" for a teacher with several classes; the staff top bar without Live (1440 and 390).
// Screenshots with LIH_SHOTS=<dir>. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
config.liveClassroom = true;
const { qa } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { attachUpgrades } = await import('../../server/services/upgrade.js');
const classlive = await import('../../server/services/classlive-socket.js');
const manipSocket = await import('../../server/services/manip-socket.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const LS = await import('../../server/services/classlive-sessions.js');
const games = await import('../../server/services/games.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.LIH_SHOTS || '';
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null);

const boss = await createUser({ username: 'LihbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Hub Live Browser Oak' })).school;
const staff = async n => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n, role: 'teacher' })).user.id);
const teacher = await staff('Ms Reyes'), kim = await staff('Mr Kim');
for (const u of [teacher, kim]) await TOOLS.givePlan(u.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher, kim].map(u => u.username.toLowerCase()), manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: teacher.id, grade: '4' })).class;
for (const n of ['Ada', 'Ben', 'Cleo', 'Dev']) { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); }
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
for (const [n, g] of [['Room 4A', '4'], ['Room 4B', '4'], ['Science 5', '5']]) await S.createClass(boss, oak.id, { name: n, teacherId: kim.id, grade: g });
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
for (const [title, slug, icon] of [['Brain Board', 'brain-board', '🌟'], ['Would You Rather Live', 'would-you-rather-live', '🤔']]) {
  const g = await games.createGame(official.id, { title });
  const v = await games.addVersion(g.id, fs.readFileSync(`seed-games/${slug}.html`, 'utf8'), { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=?, icon=? WHERE id=?", v.id, slug, icon, g.id);
}
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  attachUpgrades(server, [classlive.route, manipSocket.route]);
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { for (const s of LS.openSessions()) await LS.endSession(s.id); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(who, path, viewport, ctx = null) {
  ctx = ctx || (await browser.newContext({ viewport, deviceScaleFactor: 1 }));
  const [name, value] = (await cookieOf(who.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + path);
  return { ctx, page, errors };
}
const WIDE = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
const framePath = page => page.evaluate(() => { const f = document.querySelector('.hr-liveframe'); try { return f.contentWindow.location.pathname; } catch { return ''; } });
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('/live?mode=board lands in the Hub with the layer open and Brain Board picked; Share shows the link, code and QR', { timeout: 280000 }, async t => {
  if (skip) return t.skip(skip);
  const T = await open(teacher, '/live?mode=board', WIDE);
  await T.page.waitForSelector('.hr-liveplayer:not([hidden]) .hr-liveframe', { timeout: 20000 });
  // the address is the Hub's own again (the ?live= is used up)
  assert.equal(new URL(T.page.url()).pathname, `/class/${cls.id}/hub`);
  assert.equal(new URL(T.page.url()).search, '');
  assert.match(await T.page.$eval('.hr-liveframe', f => f.src), new RegExp(`/live\\?mode=board&class=${cls.id}&in=hr`));
  const f = T.page.frameLocator('.hr-liveframe');
  await f.locator('#lv-new').waitFor({ timeout: 20000 });
  // Brain Board picked: the setup starts on its questions; My question sets and Turn your notes are there
  assert.equal(await f.locator('input[name="pick"][value="mode:board"]').isChecked(), true);
  assert.equal(await f.locator('[data-step="questions"].is-on').count(), 1);
  assert.equal(await f.locator('#lv-setlinks a[href="/live/sets"]').count(), 1);
  assert.equal(await f.locator('#lv-setlinks a[href="/teach/make"]').count(), 1);
  assert.equal(await f.locator('input[name="audience"][value="open"]').count(), 0, 'no "Anyone with the code"');
  // open the room: Next until the host screen
  for (let i = 0; i < 8 && !(await framePath(T.page)).startsWith('/live/host/'); i++) {
    const next = f.locator('#lv-nav [data-go="next"]');
    if (await next.isVisible().catch(() => false)) await next.click(); else await f.locator('#lv-new [type="submit"]:visible').first().click().catch(() => {});
    await T.page.waitForTimeout(500);
  }
  await T.page.waitForFunction(() => { const fr = document.querySelector('.hr-liveframe'); try { return fr.contentWindow.location.pathname.startsWith('/live/host/'); } catch { return false; } }, null, { timeout: 20000 });
  const s = LS.openForClass(cls.id);
  assert.ok(s && s.mode === 'board' && s.audience === 'class');
  // Share on the layer's bar (the game known to the board's poll)
  await T.page.waitForSelector('.hr-liveplayer [data-lg="share"]:not([hidden])', { timeout: 15000 });
  await T.page.click('.hr-liveplayer [data-lg="share"]');
  await T.page.waitForSelector('#hr-lgsharebox:not([hidden]) [data-lgqr] svg');
  assert.equal(await T.page.getAttribute('.hr-liveplayer [data-lg="share"]', 'aria-expanded'), 'true');
  assert.equal(await T.page.inputValue('#hr-lglink'), `${BASE}/join#${s.code}`);
  assert.equal((await T.page.textContent('#hr-lgsharebox .hr-lgcode')).replace(/\s/g, ''), s.code);
  assert.match(await T.page.textContent('#hr-lgsharebox'), /Anyone with this link or code can join/);
  assert.equal(s.shared, true);
  // the panel fits on the screen
  const b = await T.page.locator('#hr-lgsharebox').boundingBox();
  assert.ok(b.x >= 0 && b.x + b.width <= WIDE.width && b.y + b.height <= WIDE.height, JSON.stringify(b));
  await T.page.click('#hr-lgsharebox [data-lg="copy"]');
  await T.page.waitForTimeout(600);
  await shot(T.page, 'hub-live-share-1440');
  // Escape closes the panel first, then folds the layer
  await T.page.keyboard.press('Escape');
  await T.page.waitForSelector('#hr-lgsharebox', { state: 'hidden' });
  assert.deepEqual(T.errors, []);
  await LS.endSession(s.id);
  await T.ctx.close();
});

test('"Which class?" for several classes, and the staff top bar without Live (1440 and 390)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const K = await open(kim, '/live?mode=board', WIDE);
  await K.page.waitForSelector('#lv-classpick');
  assert.equal(await K.page.locator('#lv-classpick a').count(), 3);
  assert.equal(await sideways(K.page), 0);
  await shot(K.page, 'which-class-1440');
  await K.page.click('#lv-classpick a >> text=Room 4B');
  await K.page.waitForURL(/\/class\/[^/]+\/hub/);
  await K.page.waitForSelector('.hr-liveplayer:not([hidden]) .hr-liveframe', { timeout: 20000 });
  await K.ctx.close();
  for (const [vp, name] of [[WIDE, 'staff-nav-1440'], [PHONE, 'staff-nav-390']]) {
    const P = await open(teacher, '/teach', vp);
    await P.page.waitForLoadState('load');
    assert.equal(await P.page.locator('nav.topnav a[href="/live"], nav.tabbar a[href="/live"]').count(), 0);
    assert.equal(await sideways(P.page), 0);
    await shot(P.page, name);
    await P.ctx.close();
  }
});

// ---------------------------------------------------------------- the layer's polish (dark mode, phones)
// WCAG contrast of two computed colours ("rgb(r, g, b)" / "rgba(r, g, b, a)"; a see-through background is laid on the
// first solid one under it).
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** -> { fg: [r,g,b], bg: [r,g,b], text } of an element, its background the first non-transparent one up the tree. */
const colorsOf = (page, sel) => page.$eval(sel, el => {
  const rgba = s => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3]));
  const layers = []; for (let n = el; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
  let bg = [255, 255, 255]; for (const c of layers.reverse()) bg = over(c, bg);
  const fg = rgba(getComputedStyle(el).color);
  return { fg: over(fg, bg), bg, text: el.textContent.trim() };
});
/** The class's game as the board's poll sees it, with 5 players from outside the Hub ("5 joined") and a long title. */
const fiveJoined = ctx => ctx.route(`**/api/homeroom/${cls.id}/livegame`, async route => {
  const r = await route.fetch(); const j = await r.json();
  if (j.game) Object.assign(j.game, { title: 'Would You Rather Live: Animals, Space and Silly Food Edition', players: 5, in: [], here: 0, waiting: [] });
  await route.fulfill({ response: r, json: j });
});
/** A live game for the class (Would You Rather Live: no questions to pick). */
async function liveGame(t) {
  const r = await LS.createSession(teacher, { mode: 'wyr', audience: 'class', classId: cls.id, replace: true });
  assert.ok(r.ok !== false, `live game: ${r.code}`);
  t.after(async () => { for (const x of LS.openSessions()) await LS.endSession(x.id); });
  return r.session;
}

test('dark mode: Copy link and every button in the Share panel and the layer bar have 4.5:1 contrast (1440)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await liveGame(t);
  const ctx = await browser.newContext({ viewport: WIDE, deviceScaleFactor: 1, colorScheme: 'dark' });
  const T = await open(teacher, '/live', WIDE, ctx);
  await T.page.waitForSelector('.hr-liveplayer [data-lg="share"]:not([hidden])', { timeout: 20000 });
  // (the dark theme is on: the page's own background is dark)
  const page = (await colorsOf(T.page, 'body')).bg;
  assert.ok(lum(page) < 0.05, `dark page ${page}`);
  await T.page.click('.hr-liveplayer [data-lg="share"]');
  await T.page.waitForSelector('#hr-lgsharebox:not([hidden]) [data-lgqr] svg');
  for (const sel of ['#hr-lgsharebox [data-lg="copy"]', '#hr-lgsharebox [data-lg="unshare"]', '.hr-liveplayer [data-lg="share"]', '.hr-liveplayer [data-lg="end"]', '.hr-liveplayer [data-lg="min"]']) {
    const c = await colorsOf(T.page, sel);
    const r = ratio(c.fg, c.bg);
    assert.ok(r >= 4.5, `${sel} "${c.text}": ${r.toFixed(2)}:1 (text ${c.fg.map(Math.round)} on ${c.bg.map(Math.round)})`);
  }
  // the panel's own words too
  for (const sel of ['#hr-lgsharebox .hr-lgshareh', '#hr-lgsharebox .hr-lgcode']) { const c = await colorsOf(T.page, sel); assert.ok(ratio(c.fg, c.bg) >= 4.5, sel); }
  await T.page.mouse.move(0, 0);
  await shot(T.page, 'share-dark-1440');
  assert.deepEqual(T.errors, []);
  await ctx.close();
});

test('phones: the layer bar\'s "5 joined" never overlaps the title (360 to 430)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await liveGame(t);
  for (const width of [360, 390, 430]) {
    const vp = { width, height: 844 };
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
    await fiveJoined(ctx);
    const T = await open(teacher, '/live', vp, ctx);
    await T.page.waitForFunction(() => /5 joined/.test(document.querySelector('.hr-liveplayer [data-lgcount]')?.textContent || ''), null, { timeout: 20000 });
    const bar = await T.page.locator('.hr-liveplayer .hr-playtop').boundingBox();
    const parts = await T.page.$$eval('.hr-liveplayer .hr-playtop > :not([hidden])', l => l.map(e => ({ c: e.className, r: e.getBoundingClientRect().toJSON() })));
    const title = await T.page.locator('.hr-liveplayer [data-lgtitle]').boundingBox();
    const count = await T.page.locator('.hr-liveplayer [data-lgcount]').boundingBox();
    const apart = (a, b) => a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;
    assert.ok(apart(title, count), `${width}: title ${JSON.stringify(title)} overlaps count ${JSON.stringify(count)}`);
    // nothing in the bar overlaps anything else, and all of it is inside the bar and the screen
    for (let i = 0; i < parts.length; i++) {
      const a = { x: parts[i].r.x, y: parts[i].r.y, width: parts[i].r.width, height: parts[i].r.height };
      assert.ok(a.x >= -0.5 && a.x + a.width <= width + 0.5 && a.y >= bar.y - 0.5 && a.y + a.height <= bar.y + bar.height + 0.5, `${width}: ${parts[i].c} outside the bar`);
      for (let k = i + 1; k < parts.length; k++) { const b = { x: parts[k].r.x, y: parts[k].r.y, width: parts[k].r.width, height: parts[k].r.height }; assert.ok(apart(a, b), `${width}: ${parts[i].c} overlaps ${parts[k].c}`); }
    }
    // the title wraps and ends in an ellipsis (never squeezed to nothing) rather than running under the count
    const tw = await T.page.$eval('.hr-liveplayer [data-lgtitle]', b => [b.scrollWidth, b.clientWidth]);
    assert.ok(tw[0] <= tw[1] + 1 && tw[1] >= 60, `${width}: the title's box ${tw}`);
    assert.equal(await sideways(T.page), 0);
    if (width === 390) await shot(T.page, 'layer-bar-390');
    assert.deepEqual(T.errors, []);
    await ctx.close();
  }
});

test('phones: the setup page\'s last card is fully visible above the Next bar at the bottom (390)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const T = await open(teacher, '/live', PHONE);
  await T.page.waitForSelector('.hr-liveplayer:not([hidden]) .hr-liveframe', { timeout: 20000 });
  const f = T.page.frameLocator('.hr-liveframe');
  await f.locator('[data-step="play"].is-on .lv-pgroup:not(.is-off) .lv-pick').last().waitFor({ timeout: 20000 });
  const fr = T.page.frames().find(x => /\/live\?/.test(x.url()));
  assert.equal(await fr.textContent('[data-step="play"] .lv-wstep-h'), 'Which live activity?');
  assert.equal(await fr.textContent('[data-step="play"] .su-hint'), 'Pick an activity. You can change anything before the room opens.');
  // the bar sits on the frame's bottom edge (nothing of the list shows under it), at the top of the list and at its end
  const navAt = () => fr.evaluate(() => { const r = document.getElementById('lv-nav').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
  const n0 = await navAt();
  assert.ok(Math.abs(n0.bottom - n0.h) <= 1, `the Next bar ends at the frame's bottom ${JSON.stringify(n0)}`);
  await fr.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await T.page.waitForTimeout(300);
  const m = await fr.evaluate(() => {
    const picks = [...document.querySelectorAll('[data-step="play"].is-on .lv-pgroup:not(.is-off) .lv-pick')];
    const last = picks[picks.length - 1].getBoundingClientRect(), nav = document.getElementById('lv-nav').getBoundingClientRect();
    return { last: last.toJSON(), nav: nav.toJSON(), h: innerHeight, atEnd: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1 };
  });
  assert.ok(m.atEnd, 'scrolled to the end');
  assert.ok(m.nav.height > 0 && m.nav.bottom <= m.h + 0.5, `the Next bar on screen ${JSON.stringify(m.nav)} (frame ${m.h})`);
  assert.ok(m.last.top >= 0 && m.last.bottom <= m.nav.top + 0.5, `last card ${JSON.stringify(m.last)} above the bar at ${m.nav.top}`);
  await shot(T.page, 'setup-390');
  assert.deepEqual(T.errors, []);
  await T.ctx.close();
});
