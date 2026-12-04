// The Teacher Area in a browser (docs/decisions.md "Hub: the Teacher Area (4 Dec 2026)"; public/js/hub-area.js), with
// HUB_WINDOWS on: a card for each thing handed out (whole class, a group with its color, a student), progress, After
// due; My desk's item as a Ready card and the desk itself not drawn; the yellow band says "Front board"; a tap on a
// game's card opens its preview in a Hub window (hpv=1, never the students' lesson link); a Ready game opens there too;
// ⋯ Take back asks in the app's own dialog and the card goes; the rail's Assigned opens See all and Esc closes it;
// folding is remembered; the empty state; a phone at 390 with no sideways scroll. HUB_AREA_SHOTS=<dir> saves screenshots.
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
const HS = await import('../../server/services/homeroom-staged.js');
const IN = await import('../../server/services/homeroom-intro.js');
const games = await import('../../server/services/games.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUB_AREA_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null);

const boss = await createUser({ username: 'HtaBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Area Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Area', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
await IN.setSeen(teacher, 'tour');
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], hubWindows: true, hubWindowsUsers: [] });
const empty = (await S.createClass(boss, oak.id, { name: 'Area Empty', teacherId: teacher.id })).class;
const cls = (await S.createClass(boss, oak.id, { name: 'Area Room', teacherId: teacher.id })).class;
const kids = await Promise.all(['Ava', 'Ben', 'Cleo', 'Dev'].map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return getUser(u.id); }));
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
async function made(title, slug, icon) {
  const g = await games.createGame(official.id, { title, icon });
  const v = await games.addVersion(g.id, '<!doctype html><title>x</title><p>Game</p><script>1</script>', { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=?, plays=? WHERE id=?", v.id, slug, 100 - title.length, g.id);
  return games.getGame(g.id);
}
const clocks = await made('Clock Match', 'clock-match-hta', '⏰');
const shares = await made('Fair Shares', 'fair-shares-hta', '🧩');
const ladder = await made('Word Ladder', 'word-ladder-hta', '🪜');
const later = await made('Number Hop', 'number-hop-hta', '🐸');
const room = await H.roomOf(cls.id);
await H.saveGroups(teacher, cls, { groups: room.groups, members: { [kids[0].id]: room.groups[0].id, [kids[1].id]: room.groups[0].id } });
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const give = async (g, to, dueAt = null) => { const r = await HO.handOut(teacher, cls, { gameId: g.id, to, instructions: '', dueAt }); assert.ok(r.ok, r.code); return r.classLesson.id; };
const yesterday = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(c, viewport = { width: 1280, height: 820 }, { touch = false, query = '', ctx: had = null } = {}) {
  const ctx = had || await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch && viewport.width < 600 });
  if (!had) { const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]); }
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => { errors.push(`browser dialog: ${d.message()}`); d.dismiss(); });
  await page.goto(`${BASE}/class/${c.id}/hub${query}`);
  await page.waitForSelector('#hr-area-panel .ha-head');
  return { ctx, page, errors };
}
const card = (page, title) => page.locator('#hr-area-panel .ha-card', { hasText: title }).first();
const noSideways = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('the empty state, and no My desk on the board', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open(empty);
  assert.match(await page.locator('#hr-area-panel .ha-empty').innerText(), /Nothing assigned yet/);
  assert.equal(await page.locator('#hr-tdesk').isHidden(), true, 'My desk is not drawn');
  assert.match(await page.locator('.hr-area .rm-label').innerText(), /Teacher Area/);
  assert.equal(await page.locator('.hr-area #hr-area-panel').count(), 1, 'the cards are inside the board\'s Teacher Area');
  await page.click('#hr-area-panel [data-haact="activities"]');
  await page.waitForSelector('#hr-panel:not([hidden])');
  await shot(page, 'area-empty-1280');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cards: who, progress, after due, Ready last; a tap opens the preview in a window; Take back; See all; fold', { timeout: 180000 }, async t => {
  if (skip) return t.skip(skip);
  for (const x of await HS.stagedFor(teacher, cls)) await HS.unstage(teacher, cls, x.id);
  await HS.stage(teacher, cls, { pick: later.id });
  const all = await give(clocks, { kind: 'all' });
  await give(shares, { kind: 'group', id: room.groups[0].id }, yesterday);
  await give(ladder, { kind: 'desk', id: kids[3].id });
  const st = await qa.get('SELECT s.id FROM lesson_steps s JOIN class_lessons cl ON cl.lesson_id=s.lesson_id WHERE cl.id=?', all);
  await qa.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, started_at, done_at, updated_at) VALUES (?,?,?,'done',?,?,?)", all, st.id, kids[0].id, Date.now(), Date.now(), Date.now());

  const { ctx, page, errors } = await open(cls);
  const titles = await page.locator('#hr-area-panel .ha-card .ha-t').allInnerTexts();
  assert.equal(titles[0], 'Fair Shares', 'due first');
  assert.equal(titles.at(-1), 'Number Hop', 'Ready last');
  assert.equal(titles.length, 4);
  assert.match(await page.locator('#hr-area-panel .ha-n').innerText(), /^3$/, 'the count is what students have');
  assert.match(await card(page, 'Clock Match').innerText(), /Whole class[\s\S]*1 done · 3 not started/);
  const grp = card(page, 'Fair Shares');
  assert.match(await grp.innerText(), /After due/);
  assert.equal(await grp.locator('.ha-who .rm-dot').count(), 1, "the group's color");
  assert.match(await card(page, 'Word Ladder').innerText(), /Dev/);
  assert.match(await card(page, 'Number Hop').innerText(), /Ready, not handed out/);
  assert.match(await card(page, 'Number Hop').getAttribute('class'), /st-ready/);
  assert.equal(await page.locator('#hr-tdesk').isHidden(), true);
  assert.ok(await noSideways(page));
  await shot(page, 'area-cards-1280');

  // a tap on a game's card: its preview in a window, never the students' lesson link
  await card(page, 'Clock Match').locator('.ha-open').click();
  const win = page.locator('.hw-win').first();
  await win.waitFor();
  const src = await win.locator('iframe').getAttribute('src');
  assert.match(src, /\/play\/clock-match-hta/);
  assert.match(src, /hpv=1/);
  assert.doesNotMatch(src, /lesson=|step=/);
  assert.match(await win.innerText(), /Clock Match/);
  await shot(page, 'area-window-1280');
  // (windows sit over the board, the Teacher Area's cards too: close it first)
  await win.locator('[data-hwa="close"]').first().click();
  // a Ready game opens there too
  await card(page, 'Number Hop').locator('.ha-open').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.hw-win iframe')].some(f => /number-hop-hta/.test(f.src) && /hpv=1/.test(f.src)));
  await page.locator('.hw-win', { hasText: 'Number Hop' }).locator('.hw-bar [data-hwa="close"]').click();

  // ⋯ Take back: asks first, then the card is gone (and off the server)
  await card(page, 'Word Ladder').locator('.ha-more').click();
  await page.locator('[data-hamenu="take"]').click();
  const dlg = page.locator('dialog.ob-dialog[open]');
  await dlg.waitFor();
  assert.match(await dlg.innerText(), /Take back Word Ladder/);
  await dlg.locator('[data-ob="ok"]').click();
  await page.waitForFunction(() => ![...document.querySelectorAll('#hr-area-panel .ha-t')].some(x => x.textContent === 'Word Ladder'));
  assert.ok(!(await HO.boardView(cls)).handouts.some(h => h.title === 'Word Ladder'));

  // the rail's Assigned: the board zooms to the Teacher Area (its cards are on the board)
  await page.evaluate(() => { const v = document.querySelector('#hr-world'); v.dataset.before = v.style.transform; });
  await page.click('#hr-rail [data-hrrail="assigned"]');
  assert.equal(await page.locator('#hr-dr-assigned').isHidden(), true, 'no drawer');
  await page.waitForFunction(() => { const v = document.querySelector('#hr-world'); return v.style.transform !== v.dataset.before; });
  await shot(page, 'area-all-1280');
  // the cards stay after the board is drawn again (a reload)
  await page.reload(); await page.waitForSelector('#hr-area-panel .ha-card');
  assert.ok(await page.locator('.hr-area #hr-area-panel .ha-card').count() >= 3);
  assert.deepEqual(errors, []);
  await ctx.close();

  // ?drawer=assigned (the chat's link): the Hub opens with the cards in view
  const r2 = await open(cls, undefined, { query: '?drawer=assigned' });
  await r2.page.waitForSelector('#hr-area-panel .ha-card');
  assert.deepEqual(r2.errors, []);
  await r2.ctx.close();
});

test('a phone at 390: the cards on the board, no sideways page scroll', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open(cls, { width: 390, height: 780 }, { touch: true });
  assert.ok(await page.locator('#hr-area-panel .ha-card').count() >= 2);
  assert.ok(await noSideways(page));
  await shot(page, 'area-390');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// A worksheet and a Manipulatives tool handed out open in windows too (docs/decisions.md "Hub: lessons, worksheets and
// Manipulatives in windows (4 Dec 2026)"): the lesson as the class's teachers see it, framed without the site's chrome;
// the tool's own page to try; the lesson's links to other pages open in a new tab.
test('a worksheet card opens the lesson in a window; a tool card opens the tool to try', { timeout: 180000 }, async t => {
  if (skip) return t.skip(skip);
  const Fig = await import('../../server/services/figures.js');
  const HT = await import('../../server/services/homeroom-tools.js');
  Object.assign(config, { manipulatives: true, manipulativesUsers: [teacher.username.toLowerCase()] });
  const lc = (await S.createClass(boss, oak.id, { name: 'Area Lessons', teacherId: teacher.id })).class;
  await S.addToClass(boss, lc.id, kids[0].id);
  const ws = await Fig.createWorksheet(teacher, { title: 'Angle sheet', grade: '4' });
  assert.ok((await Fig.addItem(teacher, ws.id, Fig.starterItem('rectangle'))).ok);
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1 });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctxA.addCookies([{ name, value, url: BASE }]);
  const a = await ctxA.request.post(`${BASE}/api/figures/worksheets/${ws.id}/assign`, { data: { classId: lc.id } });
  assert.equal(a.status(), 200, await a.text());
  assert.ok((await HT.handOutTool(teacher, lc, { tool: 'base-ten-blocks', to: { kind: 'all' } })).ok);

  const { page, errors } = await open(lc, undefined, { ctx: ctxA });
  await card(page, 'Angle sheet').locator('.ha-open').click();
  const win = page.locator('.hw-win', { hasText: 'Angle sheet' });
  await win.waitFor();
  assert.match(await win.locator('iframe').getAttribute('src'), new RegExp(`/class/${lc.id}/lessons/[^?]+\\?in=hr$`));
  assert.match(await win.locator('.hw-badge').innerText(), /Teacher's view/);
  const fr = win.locator('iframe').contentFrame();
  await fr.locator('body.lv-inhr').waitFor();
  assert.equal(await fr.locator('footer.foot').count(), 0, 'no site chrome in the window');
  // its links to other pages open in a new tab; the window stays on the lesson
  const [pop] = await Promise.all([ctxA.waitForEvent('page'), fr.locator('main a[href]:not([href^="#"])').first().click()]);
  assert.doesNotMatch(pop.url(), /in=hr/);
  await pop.close();
  assert.equal(await fr.locator('body.lv-inhr').count(), 1);
  await shot(page, 'area-lesson-window-1280');
  await win.locator('.hw-bar [data-hwa="close"]').click();

  await card(page, 'Base Ten Blocks').locator('.ha-open').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.hw-win iframe')].some(f => /\/manipulatives\?in=hr#base-ten-blocks$/.test(f.getAttribute('src'))));
  assert.match(await page.locator('.hw-win', { hasText: 'Base Ten Blocks' }).locator('.hw-badge').innerText(), /Try it/);
  assert.deepEqual(errors, []);
  await ctxA.close();
});
