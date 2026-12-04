// The Hub's Assigned drawer in a real browser (public/js/homeroom-assigned.js; docs/decisions.md "Hub: the Assigned
// drawer"): with no students, a lesson handed out to Whole class says so in a toast ("Handed out to Whole class · See
// what's assigned"), whose button opens the drawer with it listed; Take back asks in the app's own dialog (never
// confirm()) and takes it off; the empty state; the drawer with sections at 1440; on a phone (390) the drawer floats over
// the board with 44px tap targets and nothing sideways. HUB_ASSIGNED_SHOTS=<dir> saves the screenshots. Skipped with no
// Chromium.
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
const noSideways = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('no students: hand out to Whole class, the toast says so, its button opens Assigned; Take back asks, then it is gone', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open(empty, { width: 1440, height: 900 });
  // the rail: Assigned between Lessons and Plan
  const order = await page.evaluate(() => [...document.querySelectorAll('#hr-rail [data-hrrail]')].map(b => b.dataset.hrrail));
  assert.deepEqual(order.slice(0, 3), ['lessons', 'assigned', 'plan']);
  // the empty state
  await page.click('#hr-rail [data-hrrail="assigned"]');
  await page.waitForSelector('#hr-dr-assigned:not([hidden]) .hr-asempty');
  assert.match(await page.locator('#hr-dr-assigned .hr-asempty').innerText(), /Nothing handed out yet\. Tap an activity in Activities, then a desk, a group or Whole class\./);
  assert.equal(await page.locator('#hr-rail [data-hrrail="assigned"] .hr-railn').isHidden(), true, 'no count when nothing is out');
  await settle(page); await shot(page, 'assigned-empty-1440');

  // hand out Time Master to Whole class from the Lessons drawer
  await page.click('#hr-rail [data-hrrail="lessons"]');
  await page.click(`[data-hritem="${timeMaster.id}"]`);
  await page.click('#hr-givebar [data-hrto="all"]');
  await page.waitForSelector('.hr-giveform');
  await page.fill('#hr-ins', 'Set each clock to the time on its card, then check with a partner.');
  await page.click('.hr-giveok');
  const toastEl = page.locator('.toast.hr-astoast');
  await toastEl.waitFor();
  assert.match(await toastEl.innerText(), /Handed out to Whole class/);
  assert.match(await toastEl.locator('button').innerText(), /See what's assigned/);
  assert.equal(await page.locator('#hr-rail [data-hrrail="assigned"] .hr-railn').innerText(), '1');
  await settle(page); await shot(page, 'assigned-toast-no-students-1440');
  const tb = await toastEl.locator('button').boundingBox();
  assert.ok(tb.height >= 44, `the toast's button is a 44px target (${tb.height})`);

  // its button opens the drawer, the handout listed under Whole class
  await toastEl.locator('button').click();
  await page.waitForSelector('#hr-dr-assigned:not([hidden]) [data-astake]');
  const row = page.locator('#hr-dr-assigned .hr-asrow');
  assert.equal(await row.count(), 1);
  assert.match(await row.innerText(), /Time Master/);
  assert.match(await row.innerText(), /For students who join/);
  assert.match(await row.innerText(), /Set each clock/);
  assert.match(await page.locator('#hr-dr-assigned .hr-ash').first().innerText(), /Whole class/);

  // Take back: the app's own dialog with the real consequence
  await page.click('#hr-dr-assigned [data-astake]');
  const dlg = page.locator('dialog.ob-dialog[open]');
  await dlg.waitFor();
  assert.match(await dlg.innerText(), /Take back Time Master from Whole class\?/);
  assert.match(await dlg.innerText(), /It leaves their desks\. Their work is kept, and it comes back if you hand it out again\./);
  await settle(page); await shot(page, 'assigned-confirm-1440');
  await dlg.locator('[data-ob="ok"]').click();
  await page.waitForSelector('#hr-dr-assigned .hr-asempty');
  assert.equal((await HO.boardView(empty)).handouts.length, 0, 'taken back on the server');
  assert.equal(await page.locator('#hr-rail [data-hrrail="assigned"] .hr-railn').isHidden(), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('with students: sections by who, progress, Assigned in Overview with Remove from class; the phone at 390', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  const give = async (g, to, instructions = '', dueAt = null) => { const r = await HO.handOut(teacher, cls, { gameId: g.id, to, instructions, dueAt }); assert.ok(r.ok, r.code); return r.classLesson.id; };
  const tm = await give(timeMaster, { kind: 'all' }, 'Set each clock to the time on its card, then check with a partner.', '2026-12-04');
  await give(pizza, { kind: 'group', id: room.groups[0].id }, 'Share the pizza fairly: halves, then quarters.');
  await give(ladder, { kind: 'desk', id: kids[4].id });
  assert.ok((await F.assignGame(teacher, cls.id, maps.id, {})).ok);
  const st = await qa.get("SELECT s.id FROM lesson_steps s JOIN class_lessons cl ON cl.lesson_id=s.lesson_id WHERE cl.id=?", tm);
  await qa.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, started_at, done_at, updated_at) VALUES (?,?,?,'done',?,?,?)", tm, st.id, kids[0].id, Date.now(), Date.now(), Date.now());
  await qa.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, seconds, plays, started_at, updated_at) VALUES (?,?,?,'started',40,1,?,?)", tm, st.id, kids[1].id, Date.now(), Date.now());

  const { ctx, page, errors } = await open(cls, { width: 1440, height: 900 }, { query: '?drawer=assigned' });
  await page.waitForSelector('#hr-dr-assigned:not([hidden]) .hr-asrow');
  assert.equal(new URL(page.url()).search, '', 'the address forgets ?drawer');
  const heads = await page.locator('#hr-dr-assigned .hr-ash').allInnerTexts();
  assert.match(heads[0], /Whole class/); assert.match(heads[1], /Stretch|Group/); assert.match(heads[2], /Eli/); assert.match(heads[3], /Assigned in Overview/);
  assert.match(await page.locator('#hr-dr-assigned .hr-asrow').first().innerText(), /1 done · 1 started · 4 not started/);
  assert.equal(await page.locator('#hr-rail [data-hrrail="assigned"] .hr-railn').innerText(), '4');
  await settle(page); await shot(page, 'assigned-drawer-1440');

  // Remove from class on Overview's: asked first, then gone
  await page.click('#hr-dr-assigned [data-asremove]');
  const dlg = page.locator('dialog.ob-dialog[open]'); await dlg.waitFor();
  assert.match(await dlg.innerText(), /Remove Map Hop from this class\?/);
  await dlg.locator('[data-ob="ok"]').click();
  await page.waitForFunction(() => !document.querySelector('#hr-dr-assigned [data-asremove]'));
  assert.equal(await page.locator('#hr-rail [data-hrrail="assigned"] .hr-railn').innerText(), '3');
  assert.deepEqual(errors, []);
  await ctx.close();

  // the phone: the drawer floats over the board, 44px targets, nothing sideways
  const P = await open(cls, { width: 390, height: 844 }, { touch: true });
  await P.page.tap('#hr-rail [data-hrrail="assigned"]');
  await P.page.waitForSelector('#hr-dr-assigned:not([hidden]) .hr-asrow');
  const m = await P.page.evaluate(() => ({ pos: getComputedStyle(document.getElementById('hr-dr-assigned')).position,
    small: [...document.querySelectorAll('#hr-dr-assigned button')].map(b => b.getBoundingClientRect()).filter(r => r.width && (r.height < 44 || r.width < 44)).length }));
  assert.equal(m.pos, 'absolute', 'floats over the board');
  assert.equal(m.small, 0, 'every button in the drawer is at least 44px');
  assert.ok(await noSideways(P.page));
  await settle(P.page); await shot(P.page, 'assigned-phone-390');
  assert.deepEqual(P.errors, []);
  await P.ctx.close();
});
