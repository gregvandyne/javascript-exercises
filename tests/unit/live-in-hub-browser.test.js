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
const { q } = await import('../../server/db.js');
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

const boss = createUser({ username: 'LihbBoss', password: 'secret123', role: 'admin' });
const oak = S.createSchool(boss, { name: 'Hub Live Browser Oak' }).school;
const staff = n => getUser(S.createSchoolAccount(boss, oak.id, { rosterName: n, role: 'teacher' }).user.id);
const teacher = staff('Ms Reyes'), kim = staff('Mr Kim');
for (const u of [teacher, kim]) TOOLS.givePlan(u.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher, kim].map(u => u.username.toLowerCase()), manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = S.createClass(boss, oak.id, { name: 'Room 9', teacherId: teacher.id, grade: '4' }).class;
for (const n of ['Ada', 'Ben', 'Cleo', 'Dev']) { const u = getUser(S.createSchoolAccount(boss, oak.id, { rosterName: n }).user.id); S.addToClass(boss, cls.id, u.id); }
H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
for (const [n, g] of [['Room 4A', '4'], ['Room 4B', '4'], ['Science 5', '5']]) S.createClass(boss, oak.id, { name: n, teacherId: kim.id, grade: g });
const official = getUserByName(OFFICIAL) || createUser({ username: OFFICIAL, password: 'official-pass-123' });
{
  const g = games.createGame(official.id, { title: 'Brain Board' });
  const v = games.addVersion(g.id, fs.readFileSync('seed-games/brain-board.html', 'utf8'), { createdBy: official.id, safetyStatus: 'pass' });
  q.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug='brain-board', icon='🌟' WHERE id=?", v.id, g.id);
}
const cookieOf = id => { let c = ''; startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  attachUpgrades(server, [classlive.route, manipSocket.route]);
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { for (const s of LS.openSessions()) LS.endSession(s.id); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(who, path, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const [name, value] = cookieOf(who.id).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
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
  LS.endSession(s.id);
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
