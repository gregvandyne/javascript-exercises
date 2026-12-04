// Homeroom: QA fixes for Manipulatives in Homeroom, in a real browser (docs/decisions.md "Homeroom: QA fixes for
// Manipulatives in Homeroom"; the server side: tests/unit/homeroom-qa.test.js):
//   - B1: a tool handed out from the board shows a card on every desk; Remove from every desk takes it off and ends its
//     room; the hand-out sheet for a second tool says which tool runs, with Take it off every desk right there; a room
//     ended from the room page stays ended after a reload and students lose its card;
//   - M1: on a phone (390x844) the desk's player is one compact bar over the whole screen (no site bars, no dock, one
//     Raise hand) and the board of a tool's room or a practice set shows on first open, without scrolling in the frame;
//   - M3: a set assigned from the Manipulatives page is on the student's desk and the teacher's board, and opens in the
//     desk's player;
//   - M4: look shows the set's board with its own question while it is open, and nothing once the player closes;
//   - dark mode: desks and their edges stand out from the board, My desk is not cream, the header's globe shows;
//   - F1: on a phone, a busy desk (18 sets done, a Classroom lesson) shows Next up and a tool just handed out first,
//     in view without scrolling, the Done cards after them.
// Screenshots with HR_SHOTS=<dir>. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const { q } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { attachUpgrades } = await import('../../server/services/upgrade.js');
const classlive = await import('../../server/services/classlive-socket.js');
const manipSocket = await import('../../server/services/manip-socket.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const HT = await import('../../server/services/homeroom-tools.js');
const M = await import('../../server/services/manipulatives.js');
const L = await import('../../server/services/lessons.js');
const MT = await import('../../server/services/manip-tasks.js');
const AT = await import('../../server/services/homeroom-attendance.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HR_SHOTS || '';
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/hrqa-${name}.png` }) : null);

const boss = await createUser({ username: 'HqbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'QA Browser Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Quill', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 21', teacherId: teacher.id })).class;
const kids = await Promise.all(
  ['Ada', 'Ben', 'Cleo', 'Dev'].map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); })
);
const [ada, ben, cleo] = kids;
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  // (the live room's socket, as server/index.js: a bare listen() would 404 it)
  attachUpgrades(server, [classlive.route, manipSocket.route]);
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(who, path, viewport, { touch = false, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: touch, colorScheme: dark ? 'dark' : 'light' });
  const [name, value] = (await cookieOf(who.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + path);
  return { ctx, page, errors };
}
const LAPTOP = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };
const board = () => `/class/${cls.id}/hub`, desk = () => `/class/${cls.id}/desk`;
const api = (s, path, body) => s.page.evaluate(async ([p, b]) => { const r = await fetch(p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}); return { status: r.status, json: await r.json() }; }, [path, body || null]);
/** Pick a catalog item and tap a target (a selector: a desk, or the bar's Hand out chips), as a tap does (the panel's
 *  own click handling). A tool's bar has no Whole class (Start with my class is that), so a desk opens its sheet. */
async function pickAndGive(T, item, to) {
  await T.page.evaluate(id => document.querySelector(`[data-hritem="${id}"]`).click(), item);
  await T.page.click(to, { position: { x: 30, y: 30 } });
  await T.page.waitForSelector('.hr-giveform');
}

test('B1: a tool on every desk, Remove from every desk, the one-tool rule up front, an ended room stays ended', { timeout: 280000 }, async t => {
  if (skip) return t.skip(skip);
  const T = await open(teacher, board(), LAPTOP);
  await T.page.waitForSelector('.hr-desk[data-sid]');
  // Rekenreks from the board: its sheet says nothing of another tool (none runs). A tool's bar offers Whole class as
  // Start with my class (the board becomes its room), so the whole class's cards come from the server here.
  await pickAndGive(T, 'T:manip:rekenreks', `.hr-desk[data-sid="${ben.id}"]`);
  assert.equal(await T.page.locator('.hr-onetool').count(), 0, 'no other tool runs');
  await T.page.keyboard.press('Escape');
  await T.page.waitForSelector('.hr-giveform', { state: 'detached' });
  await T.page.click('#hr-givebar [data-hr="unpick"]');
  assert.ok((await HT.handOutTool(teacher, cls, { tool: 'rekenreks', to: { kind: 'all' } })).ok);
  await T.page.reload(); await T.page.waitForSelector('.hr-desk [data-hrho].hr-toolcard');
  assert.equal(await T.page.locator('.hr-desk .hr-toolcard').count(), kids.length, 'a card on every desk');
  await shot(T.page, 'teacher-toolcard');
  const room1 = await HT.roomOf(cls);
  assert.equal(room1.tool, 'rekenreks');
  // the student sees it on their desk
  const A = await open(ada, desk(), LAPTOP);
  await A.page.waitForSelector('.hd-card:has-text("Rekenreks")');
  // the desk's sheet: Remove from every desk (asked first), the room ends, the cards go
  await T.page.click(`.hr-desk[data-sid="${ben.id}"] .hr-toolcard`);
  await T.page.waitForSelector('.hr-dtool');
  assert.match(await T.page.textContent('.hr-dtool'), /Open practice/);
  await T.page.click('.hr-dtool [data-rmall]');
  await T.page.click('dialog[open] [data-ob="ok"]');
  await T.page.waitForFunction(() => !document.querySelector('.hr-desk .hr-toolcard'));
  assert.equal((await M.getSession(room1.session)).status, 'ended');
  await T.page.keyboard.press('Escape');
  // Rekenreks again (another way in), then Money from the board: the sheet says Rekenreks runs, with the way out
  assert.ok((await HT.handOutTool(teacher, cls, { tool: 'rekenreks', to: { kind: 'all' } })).ok);
  await T.page.reload(); await T.page.waitForSelector('.hr-desk .hr-toolcard');
  await pickAndGive(T, 'T:manip:money', `.hr-desk[data-sid="${ben.id}"]`);
  assert.match(await T.page.textContent('.hr-onetool'), /Rekenreks is on desks now/);
  assert.ok(await T.page.locator('.hr-giveok').isDisabled(), 'nothing to fail at Put on desks');
  await shot(T.page, 'onetool-sheet');
  await T.page.click('[data-give="takeoff"]');
  await T.page.waitForFunction(() => !document.querySelector('.hr-onetool') && !document.querySelector('.hr-giveok').disabled);
  await T.page.click('.hr-giveok');
  await T.page.waitForSelector('.hr-desk .hr-toolcard:has-text("Money")');
  // the room ended from the room page (End session): after a reload it stays ended, no card anywhere
  const money = await HT.roomOf(cls);
  assert.equal(money.tool, 'money');
  assert.ok((await M.end(teacher, money.session)).ok);
  await T.page.reload(); await T.page.waitForSelector('.hr-desk[data-sid]');
  const hv = await api(T, `/api/homeroom/${cls.id}/handouts`);
  assert.equal(hv.json.tools.length, 0); assert.equal(hv.json.room, null);
  assert.equal((await M.getSession(money.session)).status, 'ended');
  assert.equal(await T.page.locator('.hr-desk .hr-toolcard').count(), 0);
  await A.page.reload(); await A.page.waitForSelector('.hd-desk');
  assert.equal(await A.page.locator('.hd-card:has-text("Money")').count(), 0, 'students lose the card');
  assert.deepEqual([...T.errors, ...A.errors], []);
  await T.ctx.close(); await A.ctx.close();
});

test('M1: on a phone the player is the whole screen under one bar, and the board shows on first open', { timeout: 280000 }, async t => {
  if (skip) return t.skip(skip);
  await H.setLive(teacher, cls, 'start');
  assert.ok((await HT.handOutTool(teacher, cls, { tool: 'rekenreks', to: { kind: 'all' }, instructions: 'Show 7.' })).ok);
  // (each card by its handout's id, never its title: task titles are the Manipulatives side's to rename, as #637 did)
  const card = {};
  for (const id of ['money/make-67-cents', 'clock/elapsed-time']) { const r = await HO.handOutTask(teacher, cls, { tasks: [id], count: 2, to: { kind: 'all' }, order: 'any' }); assert.ok(r.ok, r.code); card[id.split('/')[0]] = `.hd-card[data-hdcard="${r.classLesson.id}"]`; }
  const results = [];
  for (const [sel, name, boardSel] of [['.hd-card:has-text("Rekenreks")', 'rekenreks', '.rm-area.mine'], [card.money, 'money', '.mp-board'], [card.clock, 'clock', '.mp-board']]) {
    const s = await open(cleo, desk(), PHONE, { touch: true });
    await s.page.waitForSelector('.hd-card');
    await s.page.click(sel);
    await s.page.waitForSelector('.hr-playframe');
    const f = s.page.frameLocator('.hr-playframe');
    await f.locator(boardSel).first().waitFor({ timeout: 25000 });
    await s.page.waitForTimeout(800);
    const outer = await s.page.evaluate(() => {
      const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const fr = document.querySelector('.hr-playframe').getBoundingClientRect();
      return { top: fr.top, bottom: fr.bottom, h: innerHeight, topbar: vis(document.querySelector('.topbar')), tabbar: vis(document.querySelector('.tabbar')), dock: vis(document.querySelector('.hd-dock')),
        deskTop: vis(document.querySelector('.hd-top')), hands: [...document.querySelectorAll('.hd-handbtn')].filter(vis).map(b => !!b.closest('.hr-playtop')), scroll: document.scrollingElement.scrollTop };
    });
    const inner = await f.locator(boardSel).first().evaluate(el => { const r = el.getBoundingClientRect(); return { top: r.top, h: r.height, vis: Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)), vh: innerHeight, scroll: document.scrollingElement.scrollTop }; });
    results.push({ name, outer, inner, frac: inner.vis / inner.h });
    await shot(s.page, `phone-player-${name}`);
    assert.ok(outer.top <= 64 && outer.bottom >= outer.h - 1, `${name}: the frame fills the screen under one bar (${JSON.stringify(outer)})`);
    assert.ok(!outer.topbar && !outer.tabbar && !outer.dock && !outer.deskTop, `${name}: no site bars, dock or second top bar`);
    assert.deepEqual(outer.hands, [true], `${name}: one Raise hand, in the player's bar`);
    assert.equal(inner.scroll, 0);
    assert.ok(inner.top >= 0 && inner.top < inner.vh, `${name}: the board's top shows without scrolling (${JSON.stringify(inner)})`);
    assert.ok(inner.vis / inner.h >= 0.6, `${name}: at least 60% of the board shows (${Math.round((100 * inner.vis) / inner.h)}%)`);
    // Raise hand from the player's bar: its menu opens over the game, on top
    if (name === 'rekenreks') {
      await s.page.click('.hr-playtop .hd-handbtn');
      await s.page.waitForSelector('#hd-handmenu');
      assert.ok(await s.page.evaluate(() => { const r = document.querySelector('#hd-handmenu').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#hd-handmenu') != null; }), 'the hand menu is on top');
      await s.page.click('.hr-playtop .hd-handbtn');
    }
    // Back: the desk again, with its bars
    await s.page.click('.hr-playback');
    await s.page.waitForSelector('.hd-top', { state: 'visible' });
    assert.equal(await s.page.locator('.hd-top .hd-handbtn').count(), 1, 'Raise hand back in the desk bar');
    await s.ctx.close();
  }
  console.log('# M1', JSON.stringify(results.map(r => ({ name: r.name, frameTop: r.outer.top, boardTop: Math.round(r.inner.top), boardShown: `${Math.round(r.frac * 100)}%` }))));
  await H.setLive(teacher, cls, 'end');
});

test('M3 and M4: a set assigned from Manipulatives on the desk and the board; look shows its board and question, nothing after Back', { timeout: 280000 }, async t => {
  if (skip) return t.skip(skip);
  await H.setLive(teacher, cls, 'start');
  // Ada is in the room (marked Here): look shows only the screen of a student in the room or who said Allow
  // (services/homeroom-watch.js seeOf; docs/decisions.md "Hub privacy: aides, notebooks, watching")
  assert.ok((await AT.mark(teacher, cls, ada.id, 'present')).ok);
  const a = await MT.assign(teacher, { classId: cls.id, tasks: ['pattern-blocks/cover-the-hexagon'], count: 2 });
  assert.ok(a.ok, a.code);
  const T = await open(teacher, board(), LAPTOP);
  await T.page.waitForSelector(`.hr-desk[data-sid="${ada.id}"] [data-hrho="${a.classLesson.id}"]`);
  const A = await open(ada, desk(), LAPTOP);
  await A.page.waitForSelector(`.hd-card[data-hdcard="${a.classLesson.id}"]`);
  assert.equal(await A.page.locator(`.hd-card[data-hdcard="${a.classLesson.id}"]`).count(), 1);
  await A.page.click(`.hd-card[data-hdcard="${a.classLesson.id}"]`);
  await A.page.waitForSelector('.hr-playframe');
  assert.match(await A.page.getAttribute('.hr-playframe', 'src'), /#set\//);
  const f = A.page.frameLocator('.hr-playframe');
  await f.locator('#mp-prob .mp-prompt').waitFor({ timeout: 25000 });
  // look: the board of this set with its own question
  await T.page.waitForSelector(`.hr-lvchip[data-hrlook="${ada.id}"]`, { timeout: 15000 });
  await T.page.click(`.hr-lvchip[data-hrlook="${ada.id}"]`);
  await T.page.waitForSelector('.hr-lkscreen[data-kind="tool"] .hr-sprob', { timeout: 30000 });
  assert.match(await T.page.textContent('.hr-lkscreen .hr-sprob'), /Question 1 of 2/);
  assert.match(await T.page.textContent('.hr-lkscreen .hr-stag'), new RegExp(a.title));
  await shot(T.page, 'look-set');
  // Back to my desk: look and the desk tile drop the board (no stale, mismatched pair)
  await A.page.click('.hr-playback');
  await T.page.waitForFunction(() => !document.querySelector('.hr-lkscreen .hr-sprob'), null, { timeout: 15000 });
  await T.page.keyboard.press('Escape');
  await T.page.waitForFunction(sid => !document.querySelector(`.hr-desk[data-sid="${sid}"] .hr-screen[data-kind="tool"]`), ada.id, { timeout: 15000 });
  // Today: the set, with every student's place in it (alphabetical, no ranking)
  await T.page.click('#hr-rail [data-hrrail="today"]');
  await T.page.waitForSelector('#hr-dr-today .hr-tglist');
  await shot(T.page, 'today');
  await T.ctx.close(); await A.ctx.close();
  await H.setLive(teacher, cls, 'end');
});

/** WCAG contrast of two CSS colors (rgb()/rgba() strings, alpha ignored). */
function contrast(a, b) {
  const lum = c => { const [r, g, bl] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05);
}
test('dark mode: desks stand out from the board, My desk is dark, the globe shows', { timeout: 280000 }, async t => {
  if (skip) return t.skip(skip);
  assert.ok((await HT.handOutTool(teacher, cls, { tool: 'clock', to: { kind: 'all' } })).ok);
  const T = await open(teacher, board(), LAPTOP, { dark: true });
  await T.page.waitForSelector('.hr-desk[data-sid]');
  const c = await T.page.evaluate(() => {
    const cs = el => getComputedStyle(el), d = document.querySelector('.hr-desk[data-sid]'), b = document.querySelector('.hr-board'), td = document.querySelector('.hr-tdesk');
    const globe = document.querySelector('.langpick .globe svg');
    return { desk: cs(d).backgroundColor, edge: cs(d).borderTopColor, board: cs(b).backgroundColor, tdesk: cs(td).backgroundColor, ink: cs(td).color, globe: globe ? cs(globe).color : '', bar: cs(document.querySelector('.topbar')).backgroundColor };
  });
  assert.ok(contrast(c.edge, c.board) >= 3, `desk edge on the board: ${contrast(c.edge, c.board).toFixed(2)} (${c.edge} on ${c.board})`);
  assert.ok(contrast(c.desk, c.board) >= 1.25, `desk face on the board: ${contrast(c.desk, c.board).toFixed(2)}`);
  assert.ok(contrast(c.tdesk, 'rgb(255,253,242)') >= 4.5, `My desk is not cream (${c.tdesk})`);
  assert.ok(contrast(c.ink, c.tdesk) >= 4.5, 'My desk\'s words read');
  assert.ok(c.globe && contrast(c.globe, c.bar) >= 3, `the globe takes the bar's ink (${c.globe} on ${c.bar})`);
  assert.match(await (await fetch(`${BASE}/icons/oomba/globe.svg`)).text(), /currentColor/);
  await shot(T.page, 'dark-board');
  const A = await open(ada, desk(), LAPTOP, { dark: true });
  await A.page.waitForSelector('.hd-desk');
  await shot(A.page, 'dark-desk');
  await T.ctx.close(); await A.ctx.close();
});

test('F1: on a phone a busy desk shows Next up and the new tool first, in view, the Done cards after', { timeout: 280000 }, async t => {
  if (skip) return t.skip(skip);
  const room = (await S.createClass(boss, oak.id, { name: 'Room 22', teacherId: teacher.id })).class;
  const leo = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Leo' })).user.id); await S.addToClass(boss, room.id, leo.id);
  for (let k = 0; k < 18; k++) {
    const r = await HO.handOutTask(teacher, room, { tasks: ['clock/elapsed-time'], count: 1, to: { kind: 'all' } }); assert.ok(r.ok, r.code);
    const step = await q.get('SELECT * FROM lesson_steps WHERE lesson_id=?', r.classLesson.lesson_id);
    await q.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, started_at, updated_at) VALUES (?,?,?, 'done', ?, ?) ON CONFLICT(class_lesson_id, step_id, user_id) DO UPDATE SET status='done'", r.classLesson.id, step.id, leo.id, Date.now(), Date.now());
  }
  const l = (await L.createLesson(teacher, oak.id, { title: 'Place value week' })).lesson;
  await L.addStep(teacher, l.id, { kind: 'text', title: 'Read this', body: 'Tens and ones.' });
  await L.addStep(teacher, l.id, { kind: 'text', title: 'Then this', body: 'Hundreds.' });
  const lesson = await L.assign(teacher, room.id, l.id, {}); assert.ok(lesson.ok, lesson.code);
  const tool = await HT.handOutTool(teacher, room, { tool: 'rekenreks', to: { kind: 'all' } }); assert.ok(tool.ok, tool.code);
  const A = await open(leo, `/class/${room.id}/desk`, PHONE, { touch: true });
  await A.page.waitForSelector('.hd-cards .hd-card');
  const seen = await A.page.evaluate(() => {
    const row = document.querySelector('.hd-cards'), r = row.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    const box = el => { const c = el.getBoundingClientRect(); return { left: c.left, right: c.right, shown: Math.min(c.right, r.right, vw) - Math.max(c.left, r.left, 0) }; };
    const cards = [...row.querySelectorAll('.hd-card')];
    return { n: cards.length, scroll: row.scrollLeft, first: cards[0].dataset.hdcard, next: box(row.querySelector('.hd-card.next')), nextIdx: cards.indexOf(row.querySelector('.hd-card.next')),
      tool: box(cards.find(c => /Rekenreks/.test(c.textContent))), toolIdx: cards.findIndex(c => /Rekenreks/.test(c.textContent)),
      doneFrom: cards.findIndex(c => c.classList.contains('done')), allDoneAfter: cards.slice(2).every(c => c.classList.contains('done')), pageW: document.documentElement.scrollWidth, vw };
  });
  assert.equal(seen.n, 20);
  assert.equal(seen.first, lesson.classLesson.id, 'Next up is the first card');
  assert.equal(seen.nextIdx, 0); assert.equal(seen.toolIdx, 1); assert.equal(seen.doneFrom, 2); assert.ok(seen.allDoneAfter);
  assert.ok(seen.scroll <= 4, `the row at its start (the cards' snap only): ${seen.scroll}`);
  assert.ok(seen.next.left >= 0 && seen.next.right <= seen.vw, `Next up in view: ${JSON.stringify(seen.next)}`);
  assert.ok(seen.tool.shown >= 60, `the new tool shows without scrolling: ${JSON.stringify(seen.tool)}`);
  assert.ok(seen.pageW <= seen.vw, 'no page scroll');
  await shot(A.page, 'f1-busy-desk-phone');
  // the desk's poll brings a new set while the row was scrolled to the Done cards: the row shows Next up again
  await A.page.evaluate(() => { document.querySelector('.hd-cards').scrollLeft = 4000; });
  const r2 = await HO.handOutTask(teacher, room, { tasks: ['money/make-67-cents'], count: 1, to: { kind: 'all' } }); assert.ok(r2.ok, r2.code);
  await A.page.waitForSelector(`.hd-cards .hd-card.next[data-hdcard="${r2.classLesson.id}"]`, { timeout: 15000 });
  const after = await A.page.evaluate(() => { const row = document.querySelector('.hd-cards'), r = row.getBoundingClientRect(), c = row.querySelector('.hd-card.next').getBoundingClientRect(); return { inView: c.left >= r.left - 1 && c.right <= r.right + 1, n: row.querySelectorAll('.hd-card').length }; });
  assert.ok(after.inView, 'Next up in view after a refresh'); assert.equal(after.n, 21);
  assert.ok((await M.end(teacher, tool.session.id)).ok);
  assert.deepEqual(A.errors, []);
  await A.ctx.close();
});
