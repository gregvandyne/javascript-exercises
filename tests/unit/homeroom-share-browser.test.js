// Hub: a student shows their screen to the class, in a real browser (docs/decisions.md "Hub: a student shows their screen
// to the class (3 Dec 2026)"; services/homeroom-share.js, public/js/homeroom-live.js, homeroom-desk.js, homeroom-pulse.js,
// homeroom-projector.js), with CLASS_SHARE on, three browsers at once:
//   - the teacher's Hub: tap Ada's desk (look), Ask to show to the class (its hint);
//   - Ada's desk, playing an activity in the player: the request card in the middle (a dialog, focus on it), the activity
//     running beneath; Share with the class; the red bar "Your class can see your screen" with Stop sharing, over the
//     game;
//   - the projector: Ada's live picture, "Ada's work", the activity and the class, Live; the teacher's Hub: the desk's
//     Sharing badge, "Showing Ada's screen", look's On the class screen;
//   - Stop sharing on the desk: the projector goes back to the teacher's area; Not now tells the teacher; Stop showing.
// With HUB_WINDOWS on, look has the same button. Not in an activity (docs/decisions.md "Hub share: the desk, the doodle pad
// and reading on the class screen (3 Dec 2026)"): the projector draws Ada's desk, then her pad with the stroke she drew,
// then the page she reads, then her activity's picture, and look shows the same. Skipped with no Chromium.
// SHARE_SHOTS=<dir> saves screenshots.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { qa } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const AT = await import('../../server/services/homeroom-attendance.js');
const SH = await import('../../server/services/homeroom-share.js');
const games = await import('../../server/services/games.js');
const LIB = await import('../../server/services/library.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.SHARE_SHOTS || '';
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/share-${name}.png` }) : null);

const boss = await createUser({ username: 'ShbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Share Browser Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], classShare: true, hubWindows: false, hubWindowsUsers: [] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 12', teacherId: teacher.id })).class;
const kids = await Promise.all(
  ['Ada', 'Ben', 'Cleo'].map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); })
);
const [ada, ben] = kids;
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
for (const u of kids) await AT.mark(teacher, cls, u.id, 'present');
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
const PAGE_GAME = `<title>Sum Racer</title><style>body{margin:0;font:700 28px system-ui;background:#FFF4C7;color:#141414;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:16px}
.q{font-size:56px}.opts{display:flex;gap:14px}.opts button{font:800 34px system-ui;padding:14px 26px;border-radius:18px;border:0;background:#1E88E5;color:#fff}</style>
<div class="q">7 + 5 = ?</div><div class="opts"><button>11</button><button id="b12">12</button><button>13</button></div><p id="score">Score: 3</p>
<script>document.getElementById('b12').onclick=()=>{document.getElementById('score').textContent='Score: 4';document.body.style.background='#DFF5E1'};</script>`;
async function made(title, slug, icon, htmlText) {
  const g = await games.createGame(official.id, { title });
  const v = await games.addVersion(g.id, htmlText, { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=?, icon=? WHERE id=?", v.id, slug, icon, g.id);
  return await games.getGame(g.id);
}
const sumRacer = await made('Sum Racer', 'sum-racer-share', '🏎️', PAGE_GAME);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(who, path, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const [name, value] = (await cookieOf(who.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + path);
  return { ctx, page, errors };
}
const LAPTOP = { width: 1366, height: 768 }, TABLET = { width: 820, height: 1180 }, PROJ = { width: 1280, height: 720 };

test('a student shows their screen to the class: ask, Share, the projector, stop', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  await H.setLive(teacher, cls, 'start');
  for (const k of [ada, ben]) assert.ok((await HO.handOut(teacher, cls, { gameId: sumRacer.id, to: { kind: 'desk', id: k.id } })).ok);
  const T = await open(teacher, `/class/${cls.id}/hub`, LAPTOP);
  const P = await open(teacher, `/class/${cls.id}/hub/projector`, PROJ);
  const A = await open(ada, `/class/${cls.id}/desk`, TABLET);
  await A.page.click('.hd-card:has-text("Sum Racer")');
  await A.page.waitForSelector('.hr-playframe');
  await A.page.frameLocator('.hr-playframe').frameLocator('#gameframe').locator('#b12').click();
  const B = await open(ben, `/class/${cls.id}/desk`, TABLET);
  await B.page.waitForSelector('.hd-card');

  // ---- the teacher taps Ada's desk: look, with Ask to show to the class and its hint
  await T.page.waitForSelector(`.hr-desk[data-sid="${ada.id}"] .hr-lvchip`, { timeout: 20000 });
  await T.page.click(`.hr-desk[data-sid="${ada.id}"] .hr-lvchip`);
  const askBtn = T.page.locator('[data-hrshare="ask"]');
  await askBtn.waitFor({ timeout: 15000 });
  assert.equal(await askBtn.evaluate(b => b.tagName), 'BUTTON');
  assert.match(await T.page.textContent('#hr-lkshhint'), /Ada chooses\. Nothing shows until they say yes\./);
  await shot(T.page, 'teacher-look-ask');
  await askBtn.click();
  await T.page.waitForSelector('.hr-lkshare:has-text("Asked")');
  assert.equal(await SH.sharedSid(cls), '', 'nothing shows before her yes');

  // ---- Ada's desk: the card, a dialog with focus on it, the activity running beneath
  await A.page.waitForSelector('.hd-shcard[role="dialog"]', { timeout: 15000 });
  assert.match(await A.page.textContent('.hd-shcard h2'), /Ms Lane would like to show your screen to the class/);
  assert.match(await A.page.textContent('.hd-shcard p'), /Your classmates will see this activity on the class screen\. You can stop anytime\./);
  assert.equal(await A.page.evaluate(() => document.activeElement && document.activeElement.classList.contains('hd-shcard')), true, 'focus on the card');
  assert.equal(await A.page.locator('.hr-playframe').isVisible(), true, 'the activity keeps running beneath');
  await shot(A.page, 'desk-card');
  // the projector still shows the teacher's area
  assert.equal(await P.page.locator('.hr-projshare').count(), 0);
  await A.page.click('[data-hdshare="yes"]');

  // ---- sharing: the red bar on the desk, over the game
  await A.page.waitForSelector('.hd-shbar[role="status"]');
  assert.match(await A.page.textContent('.hd-shbar'), /Your class can see your screen/);
  assert.equal(await A.page.locator('[data-hdshare="stop"]').isVisible(), true);
  const barTop = await A.page.evaluate(() => { const b = document.querySelector('.hd-shbar').getBoundingClientRect(), x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!x && !!x.closest('.hd-shbar'); });
  assert.equal(barTop, true, 'the bar is on top of everything, the game too');
  // the projector: her live picture, her name, the activity, the class, Live
  await P.page.waitForSelector('.hr-projshare img.hr-projshimg', { timeout: 40000 });
  assert.match(await P.page.textContent('.hr-projshare .hr-projrbar'), /Ada's work/);
  assert.match(await P.page.textContent('.hr-projshare .hr-projrbar'), /Sum Racer · Room 12/);
  assert.match(await P.page.textContent('.hr-projshlive'), /Live/);
  const im = await P.page.$eval('img.hr-projshimg', x => ({ w: x.naturalWidth, src: x.src.slice(0, 11) }));
  assert.ok(im.w >= 320, `a big picture (${im.w})`); assert.equal(im.src, 'data:image/');
  // the picture keeps coming (live): a new one after a change in the game
  const v1 = await P.page.$eval('img.hr-projshimg', x => x.dataset.v);
  await P.page.waitForFunction(v => { const x = document.querySelector('img.hr-projshimg'); return x && x.dataset.v !== v; }, v1, { timeout: 20000 });
  await shot(P.page, 'projector');
  await shot(A.page, 'desk-sharing');
  // the teacher: On the class screen, Stop showing, the Sharing badge, Showing Ada's screen
  await T.page.waitForSelector('.hr-lkshare.on:has-text("On the class screen")', { timeout: 15000 });
  assert.equal(await T.page.locator('.hr-lkshare.on [data-hrshare="stop"]').textContent(), 'Stop showing');
  await shot(T.page, 'teacher-look-on');
  await T.page.keyboard.press('Escape');
  await T.page.waitForSelector(`.hr-desk[data-sid="${ada.id}"] .hr-lvshare`);
  assert.match(await T.page.textContent('#hr-sharebar'), /Showing Ada's screen/);
  assert.equal(await T.page.getAttribute('#hr-sharebar', 'role'), 'status');
  await shot(T.page, 'teacher-hub-sharing');

  // ---- Stop sharing on her desk: gone everywhere
  await A.page.click('[data-hdshare="stop"]');
  await A.page.waitForSelector('.hd-shbar', { state: 'detached' });
  await P.page.waitForSelector('.hr-projshare', { state: 'detached', timeout: 15000 });
  await T.page.waitForSelector('#hr-sharebar', { state: 'detached', timeout: 15000 });
  assert.equal(await SH.sharedSid(cls), '');

  // ---- Ben says Not now: the teacher hears it
  await T.page.click(`.hr-desk[data-sid="${ben.id}"] .hr-lvchip`);
  await T.page.locator('[data-hrshare="ask"]').click();
  await B.page.waitForSelector('.hd-shcard', { timeout: 15000 });
  await B.page.click('[data-hdshare="no"]');
  await B.page.waitForSelector('.hd-shcard', { state: 'detached' });
  await T.page.waitForSelector('.toast:has-text("Ben said Not now.")', { timeout: 15000 });
  await T.page.waitForSelector('.hr-lkshare:has-text("Ben said Not now.") [data-hrshare="ask"]');
  // ask again: yes, then the teacher's Stop showing
  await T.page.locator('[data-hrshare="ask"]').click();
  await B.page.click('[data-hdshare="yes"]', { timeout: 15000 });
  await T.page.waitForSelector('.hr-lkshare.on', { timeout: 15000 });
  await P.page.waitForSelector('.hr-projshare', { timeout: 15000 });
  // (Ben is at his desk, not in an activity: the projector draws his desk from its state, his card on it)
  await P.page.waitForSelector('.hr-projshview[data-kind="desk"] .hr-svwcard', { timeout: 15000 });
  assert.match(await P.page.textContent('.hr-projshare .hr-projrbar'), /Ben's work/);
  assert.match(await P.page.textContent('.hr-projshare .hr-projrbar'), /Their desk · Room 12/);
  assert.match(await P.page.textContent('.hr-svwcard'), /Sum Racer/);
  await shot(P.page, 'projector-ben-desk');
  await T.page.click('.hr-lkshare.on [data-hrshare="stop"]');
  await B.page.waitForSelector('.hd-shbar', { state: 'detached', timeout: 15000 });
  await P.page.waitForSelector('.hr-projshare', { state: 'detached', timeout: 15000 });
  for (const s of [T, P, A, B]) assert.deepEqual(s.errors, []);
  for (const s of [T, P, A, B]) await s.ctx.close();
});

test('the desk, the doodle pad, reading, then an activity: drawn on the projector and in look', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  const book = LIB.books().find(b => b.pages.length >= 4 && b.pages.length <= 12 && b.pages.every(x => x.image));
  await H.setLive(teacher, cls, 'start');
  if (!(await HO.deskView(cls, ada)).some(x => x.title === 'Sum Racer')) assert.ok((await HO.handOut(teacher, cls, { gameId: sumRacer.id, to: { kind: 'desk', id: ada.id } })).ok);
  const A = await open(ada, `/class/${cls.id}/desk`, TABLET);
  await A.page.waitForSelector('.hd-card:has-text("Sum Racer")');
  const T = await open(teacher, `/class/${cls.id}/hub`, LAPTOP);
  const P = await open(teacher, `/class/${cls.id}/hub/projector`, PROJ);
  await T.page.waitForSelector(`.hr-desk[data-sid="${ada.id}"] .hr-lvchip`, { timeout: 20000 });
  await T.page.click(`.hr-desk[data-sid="${ada.id}"] .hr-lvchip`);
  await T.page.locator('[data-hrshare="ask"]').click();
  await A.page.click('[data-hdshare="yes"]', { timeout: 15000 });

  // ---- at her desk: her cards, large, "Their desk"
  await P.page.waitForSelector('.hr-projshview[data-kind="desk"] .hr-svwcard', { timeout: 20000 });
  assert.match(await P.page.textContent('.hr-projshare .hr-projrbar'), /Ada's work/);
  assert.match(await P.page.textContent('.hr-projshare .hr-projrbar'), /Their desk · Room 12/);
  assert.match(await P.page.textContent('.hr-svwcard'), /Sum Racer/);
  assert.equal(await P.page.locator('.hr-projshare .hr-projshlive').isVisible(), true);
  assert.equal(await P.page.locator('.hr-svwcard .hd-cins, .hr-svwcard a').count(), 0, 'no teacher\'s words, no link');
  await shot(P.page, 'projector-desk');
  // look shows the same
  await T.page.waitForSelector('.hr-lkscreen .hr-svw-desk .hr-svwcard', { timeout: 15000 });
  await shot(T.page, 'teacher-look-desk');
  await T.page.keyboard.press('Escape');

  // ---- the doodle pad: she draws a stroke, it shows with it, "Doodle pad"
  const pad = await A.page.locator('#hd-svg').boundingBox();
  await A.page.mouse.move(pad.x + pad.width * 0.2, pad.y + pad.height * 0.3);
  await A.page.mouse.down();
  for (let i = 1; i <= 12; i++) await A.page.mouse.move(pad.x + pad.width * (0.2 + i * 0.05), pad.y + pad.height * (0.3 + i * 0.03));
  await A.page.mouse.up();
  await P.page.waitForSelector('.hr-projshview[data-kind="pad"] svg polyline', { timeout: 20000 });
  assert.match(await P.page.textContent('.hr-projshare .hr-projrbar'), /Doodle pad · Room 12/);
  assert.equal(await P.page.locator('.hr-projshview[data-kind="pad"] svg[role="img"]').getAttribute('aria-label'), "Ada's doodle pad");
  await shot(P.page, 'projector-pad');
  // the teacher's board: her desk's tile shows the pad too
  await T.page.waitForSelector(`.hr-desk[data-sid="${ada.id}"] :is(.hr-screen .hr-svw-pad, .hr-spad) svg polyline`, { timeout: 15000 });

  // ---- reading: the page she is on, the book's title
  await A.page.click('.hd-dockbtn[data-hd="library"]');
  await A.page.waitForSelector('.hd-rd .rdp-book');
  await A.page.locator('.hd-rd .rdp-book', { hasText: book.title }).first().click();
  const fh = await A.page.waitForSelector('.hd-rdframe'); const f = await fh.contentFrame(); await f.waitForSelector('#rd-next');
  await f.click('#rd-next');
  await P.page.waitForSelector('.hr-projshview[data-kind="read"] img', { timeout: 20000 });
  assert.ok((await P.page.textContent('.hr-projshare .hr-projrbar')).includes(`${book.title} · Room 12`));
  await P.page.waitForFunction(() => /Page \d+ of \d+/.test(document.querySelector('.hr-svwpage')?.textContent || ''), null, { timeout: 15000 });
  await shot(P.page, 'projector-reading');
  await A.page.click('.hd-rd [data-rd="close"]');
  await A.page.waitForSelector('.hd-rd', { state: 'detached' });

  // ---- an activity: its picture, then back to her desk
  await A.page.click('.hd-card:has-text("Sum Racer")');
  await A.page.waitForSelector('.hr-playframe');
  await P.page.waitForSelector('.hr-projshare img.hr-projshimg', { timeout: 40000 });
  assert.match(await P.page.textContent('.hr-projshare .hr-projrbar'), /Sum Racer · Room 12/);
  assert.equal(await P.page.locator('.hr-projshview').count(), 0);
  await shot(P.page, 'projector-activity');

  // ---- Stop sharing: nothing of it stays on the projector
  await A.page.click('[data-hdshare="stop"]');
  await P.page.waitForSelector('.hr-projshare', { state: 'detached', timeout: 15000 });
  assert.equal(await P.page.locator('.hr-svw').count(), 0);
  for (const s2 of [T, P, A]) assert.deepEqual(s2.errors, []);
  for (const s2 of [T, P, A]) await s2.ctx.close();
});

test('HUB_WINDOWS on: look has Ask to show to the class too', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  Object.assign(config, { hubWindows: true, hubWindowsUsers: [] });
  try {
    await H.setLive(teacher, cls, 'start');
    const B = await open(ben, `/class/${cls.id}/desk`, TABLET);
    await B.page.waitForSelector('.hd-card');
    const T = await open(teacher, `/class/${cls.id}/hub`, LAPTOP);
    await T.page.waitForSelector(`.hr-desk[data-sid="${ben.id}"] .hr-lvchip`, { timeout: 20000 });
    await T.page.click(`.hr-desk[data-sid="${ben.id}"] .hr-lvchip`);
    await T.page.locator('[data-hrshare="ask"]').waitFor({ timeout: 15000 });
    assert.deepEqual(T.errors, []);
    await T.ctx.close(); await B.ctx.close();
  } finally { config.hubWindows = false; }
});
