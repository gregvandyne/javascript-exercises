// Hub privacy in a real browser (docs/decisions.md "Hub privacy: aides, notebooks, watching"; public/js/homeroom-desk.js
// renderSee): on a student's desk (phone and Chromebook), the teacher's request "Your teacher wants to see your
// screen." with Allow and Not now; after Allow, "Your teacher can see your screen" with Stop sharing while the board
// shows the desk; Stop sharing ends it; a student in the room (the class sign-in) sees the indicator without being asked.
// Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { q } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HW = await import('../../server/services/homeroom-watch.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'HpbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Privacy Browser Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 3', teacherId: teacher.id })).class;
const [ana, bo] = await Promise.all(
  ['Ana', 'Bo'].map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); })
);
/** A session cookie; device: opened by the class's sign-in. */
async function cookieOf(id, device = null) {
  let c = ''; const sid = await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id);
  if (device) await q.run('UPDATE sessions SET class_device=? WHERE id=?', device, sid);
  return c;
}

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(cookie, path, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const [name, value] = cookie.split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + path);
  return { ctx, page, errors };
}
/** The teacher's board looks at these desks (as its poll does every 2 s). */
const boardLooks = async ids => await HW.watch(cls, { tiles: ids });
const VIEWS = [['phone', { width: 390, height: 844 }], ['laptop', { width: 1366, height: 768 }]];

test('the desk: the teacher\'s request, Allow, the indicator with Stop sharing; Not now keeps it private', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  for (const [name, vp] of VIEWS) {
    await H.setLive(teacher, cls, 'start');
    const { ctx, page, errors } = await open(await cookieOf(bo.id), `/class/${cls.id}/desk`, vp);
    await page.waitForSelector('#hd');
    assert.equal(await page.locator('#hd-see .hd-see').count(), 0, `${name}: nothing before a request`);
    // the teacher asks: the desk shows the request (polls every few seconds)
    assert.ok((await HW.askToSee(teacher, cls, bo.id)).ok);
    await page.waitForSelector('#hd-see .hd-seeask', { timeout: 15000 });
    assert.match(await page.locator('#hd-see').innerText(), /Your teacher wants to see your screen\./);
    const box = await page.locator('#hd-see .hd-see').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= vp.width + 1, `${name}: on screen`);
    // Not now: gone, private
    await page.click('[data-hdsee="no"]');
    await page.waitForSelector('#hd-see .hd-seeask', { state: 'detached' });
    assert.equal(await HW.seeOf(cls, bo.id), 'declined');
    // asked again, Allow: the indicator while the board shows the desk, with Stop sharing
    assert.ok((await HW.askToSee(teacher, cls, bo.id)).ok);
    await page.waitForSelector('#hd-see .hd-seeask', { timeout: 15000 });
    await page.click('[data-hdsee="allow"]');
    // (the answer is saved by the request the click starts: read once it has landed, as on Postgres it can come later)
    for (let i = 0; i < 50 && (await HW.seeOf(cls, bo.id)) !== 'allowed'; i++) await page.waitForTimeout(50);
    assert.equal(await HW.seeOf(cls, bo.id), 'allowed');
    await boardLooks([bo.id]);
    const look = setInterval(async () => await boardLooks([bo.id]), 2000);
    try {
      await page.waitForSelector('#hd-see .hd-seeon', { timeout: 15000 });
      assert.match(await page.locator('#hd-see').innerText(), /Your teacher can see your screen/);
      await page.click('[data-hdsee="stop"]');
      await page.waitForSelector('#hd-see .hd-seeon', { state: 'detached' });
      for (let i = 0; i < 50 && (await HW.seeOf(cls, bo.id)) !== 'declined'; i++) await page.waitForTimeout(50);
      assert.equal(await HW.seeOf(cls, bo.id), 'declined');
    } finally { clearInterval(look); }
    assert.deepEqual(errors, []);
    await ctx.close();
    await H.setLive(teacher, cls, 'end');
  }
});

test('in the room (the class sign-in): the indicator whenever the board shows the desk, never asked', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await H.setLive(teacher, cls, 'start');
  const { ctx, page, errors } = await open(await cookieOf(ana.id, cls.id), `/class/${cls.id}/desk`, { width: 1366, height: 768 });
  await page.waitForSelector('#hd');
  const look = setInterval(async () => await boardLooks([ana.id]), 2000);
  try {
    await boardLooks([ana.id]);
    await page.waitForSelector('#hd-see .hd-seeon', { timeout: 15000 });
    assert.equal(await page.locator('[data-hdsee="stop"]').count(), 0, 'in the room: no Stop sharing');
    assert.equal(await page.locator('#hd-see .hd-seeask').count(), 0);
  } finally { clearInterval(look); }
  // End class: gone
  await H.setLive(teacher, cls, 'end');
  assert.deepEqual(errors, []);
  await ctx.close();
});
