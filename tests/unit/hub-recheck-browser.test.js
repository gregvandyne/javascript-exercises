// Three Hub fixes from a staging recheck (docs/decisions.md "Hub: staging recheck fixes"): the dock's open More menu sits
// above the first-run guide's card (Aides takes its tap), and on a phone the dock's scrolling part ends before the pinned
// Start class, its end fading while more is to scroll. (The live layer's "<game> · Ended" title is checked in
// homeroom-livegame-browser.test.js.) HUB_ASSIGNED_SHOTS=<dir> saves the dock at 390. Skipped with no Chromium.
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
const IN = await import('../../server/services/homeroom-intro.js');
const F = await import('../../server/services/game-folders.js');
const games = await import('../../server/services/games.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUB_ASSIGNED_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null);

const boss = await createUser({ username: 'HabBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Assigned Browser Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
await IN.setSeen(teacher, 'tour');
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const empty = (await S.createClass(boss, oak.id, { name: 'New 3A', teacherId: teacher.id })).class;
const cls = (await S.createClass(boss, oak.id, { name: 'Room 12', teacherId: teacher.id })).class;
const NAMES = ['Ava', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay'];
const kids = await Promise.all(
  NAMES.map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); })
);
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
async function made(title, slug, icon) {
  const g = await games.createGame(official.id, { title, icon });
  const v = await games.addVersion(g.id, '<!doctype html><title>x</title><p>Game</p><script>1</script>', { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=?, plays=? WHERE id=?", v.id, slug, 100 - title.length, g.id);
  return await games.getGame(g.id);
}
const timeMaster = await made('Time Master', 'time-master-hab', '⏰');
const pizza = await made('Fraction Pizza', 'fraction-pizza-hab', '🍕');
const ladder = await made('Word Ladder', 'word-ladder-hab', '🪜');
const maps = await made('Map Hop', 'map-hop-hab', '🗺️');
const room = await H.roomOf(cls.id);
await H.saveGroups(teacher, cls, { groups: room.groups, members: { [kids[0].id]: room.groups[0].id, [kids[1].id]: room.groups[0].id, [kids[2].id]: room.groups[0].id } });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(c, viewport, { touch = false, query = '' } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch && viewport.width < 600 });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => { errors.push(`browser dialog: ${d.message()}`); d.dismiss(); });
  await page.goto(`${BASE}/class/${c.id}/hub${query}`);
  await page.waitForSelector('#hr-rail [data-hrrail="assigned"]');
  return { ctx, page, errors };
}
const settle = async page => { await page.waitForTimeout(400); };
test('the More menu is above the first-run guide; at 390 the dock scrolls before Start class, its end fading', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await IN.setSeen(teacher, 'tour', false); config.homeroomOnboarding = true;
  try {
    const { ctx, page, errors } = await open(cls, { width: 1440, height: 900 });
    await page.waitForSelector('.hr-tourcard', { timeout: 10000 });
    await page.click('#hr-dock [data-hr="menu"]');
    await page.waitForSelector('#hr-menu .rm-mi');
    // the guide's card where the menu is (as on staging, a step beside the dock)
    await page.evaluate(() => { const c = document.querySelector('.hr-tourcard'), r = document.querySelector('#hr-menu .rm-menu').getBoundingClientRect(); Object.assign(c.style, { left: `${r.left}px`, top: `${r.top}px` }); });
    const blocked = await page.evaluate(() => [...document.querySelectorAll('#hr-menu .rm-mi')].filter(x => { const b = x.getBoundingClientRect(), top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !(top && x.contains(top)); }).map(x => x.textContent.trim()));
    assert.deepEqual(blocked, [], 'every More item takes its tap (Aides first)');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await IN.setSeen(teacher, 'tour'); }
  const { ctx, page, errors } = await open(cls, { width: 390, height: 844 }, { touch: true });
  await page.waitForSelector('#hr-dock .hr-dockstart');
  const m = await page.evaluate(() => { const sc = document.querySelector('#hr-dock .hr-dockscroll'), st = document.querySelector('#hr-dock .hr-dockstart');
    return { end: sc.getBoundingClientRect().right, start: st.getBoundingClientRect().left, more: sc.scrollWidth > sc.clientWidth + 1, fades: sc.classList.contains('hr-dockmore') }; });
  assert.ok(m.end <= m.start, `the scrolling part ends before Start class (${m.end} <= ${m.start})`);
  if (m.more) assert.ok(m.fades, 'more to scroll: its end fades');
  await page.evaluate(() => { const sc = document.querySelector('#hr-dock .hr-dockscroll'); sc.scrollLeft = sc.scrollWidth; });
  await page.waitForFunction(() => !document.querySelector('#hr-dock .hr-dockscroll').classList.contains('hr-dockmore'));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/dock-390.png`, clip: { x: 0, y: 700, width: 390, height: 144 } });
  assert.deepEqual(errors, []);
  await ctx.close();
});
