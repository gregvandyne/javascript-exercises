// The Hub's layout in a real browser (public/js/homeroom-hub.js, public/css/homeroom.css; docs/decisions.md "Hub layout:
// rail, drawers and dock"): the rail opens one drawer at a time (the open one again, or its ✕, closes it; kept after a
// reload), the dock shows Start class before class and End class while live (never bare icons, nothing sideways on
// the page), the Oomba chat floats over the board in the Hub without narrowing it, above the dock, and docks again on
// the Classroom view. HUB_SHOTS=<dir> saves the screenshots (1440 before class with Lessons, 1440 live with hands up and
// the chat, 1024 live, 390 phone, 1440 dark). Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { boardTools } from './_hub-tools.js';

import { forEachAsync } from '../../server/db/each.js';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HV = await import('../../server/services/homeroom-live.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null;try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUB_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const boss = await createUser({ username: 'HlyBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Layout Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Rivera', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: '4B Math', teacherId: teacher.id })).class;
const NAMES = ['RocketPanda', 'BlueOtter', 'ZippyFox', 'MintyOwl', 'SunnyBadger', 'CleverCrab', 'HappyPanda', 'QuietMoose'];
const kids = await Promise.all(
  NAMES.map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); })
);
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };
/** The class at their desks (as their desks' pulses say), two hands up. */
async function atDesks({ hands = true } = {}) {
  await forEachAsync(
    kids.slice(0, 7),
    async k => await HV.pulse(k, cls, { where: 'desk', idle: 2 })
  );
  if (hands) { await HV.raiseHand(kids[1], cls, 'help'); await HV.raiseHand(kids[5], cls, 'question'); }
}

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(viewport, { dark = false, ctx: keep = null } = {}) {
  const ctx = keep || (await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light' }));
  if (!keep) { const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]); }
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/class/${cls.id}/hub`);
  await page.waitForSelector('#hr-rail [data-hrrail="lessons"]');
  await page.waitForSelector('#hr-dock .hr-dockb, #hr-dock .hr-dockstart');
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const openDrawers = page => page.evaluate(() => [...document.querySelectorAll('.hr-drawer')].filter(d => !d.hidden && d.getClientRects().length).map(d => d.dataset.drawer));
/** Every dock button shows its word (never a bare icon), and nothing scrolls the page sideways. */
async function dockWhole(page, label) {
  const m = await page.evaluate(() => ({
    bare: [...document.querySelectorAll('#hr-dock .hr-dockb, #hr-dock .hr-dockend, #hr-dock .hr-dockstart')].filter(b => { const w = b.querySelector('span:not(.hr-svg)'); return !w || !w.getBoundingClientRect().width || !w.textContent.trim(); }).length,
    sideways: document.documentElement.scrollWidth - innerWidth,
    role: document.getElementById('hr-dock').getAttribute('role'),
  }));
  assert.equal(m.bare, 0, `${label}: every dock button has its word`);
  assert.ok(m.sideways <= 0, `${label}: nothing sideways on the page (${m.sideways})`);
  assert.equal(m.role, 'toolbar');
}

test('the rail opens one drawer at a time, kept after a reload; the dock: Start class before class, End class while live', { timeout: 180000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open({ width: 1440, height: 900 });
  // a teacher's first time: Lessons, with the hand-out chips, the search and the catalog
  assert.deepEqual(await openDrawers(page), ['lessons']);
  assert.ok(await page.isVisible('#hr-panel #hr-cq'), 'the search');
  assert.ok(await page.isVisible('#hr-panel .hr-gchip.whole'), 'Hand out to Whole class');
  // before class: Start class and the sign-in code, no End class
  assert.ok(await page.isVisible('#hr-dock [data-hr="golive"]'), 'Start class');
  assert.ok(await page.isVisible('#hr-dock [data-hr="signin"]'), 'the sign-in code');
  assert.equal(await page.locator('#hr-dock [data-hr="end"]').count(), 0, 'no End class before class');
  await dockWhole(page, '1440 before class');
  await shot(page, 'hub-1440-before-lessons');
  // one drawer at a time
  for (const k of ['plan', 'groups', 'seats', 'today', 'tools']) {
    await page.click(`#hr-rail [data-hrrail="${k}"]`);
    assert.deepEqual(await openDrawers(page), [k], `${k} alone`);
    assert.equal(await page.getAttribute(`#hr-rail [data-hrrail="${k}"]`, 'aria-pressed'), 'true');
  }
  // the open one again closes it; so does its ✕
  await page.click('#hr-rail [data-hrrail="tools"]');
  assert.deepEqual(await openDrawers(page), []);
  await page.click('#hr-rail [data-hrrail="groups"]');
  await page.click('#hr-dr-groups [data-hrdrx]');
  assert.deepEqual(await openDrawers(page), []);
  // Seats is Arrange seats: Done closes the drawer
  await page.click('#hr-rail [data-hrrail="seats"]');
  await page.waitForSelector('#hr-dr-seats [data-hrpreset="circle"]');
  await page.click('#hr-dr-seats [data-hr="seatsdone"]');
  assert.deepEqual(await openDrawers(page), []);
  // the drawer kept for this teacher
  await page.click('#hr-rail [data-hrrail="plan"]');
  await page.reload(); await page.waitForSelector('#hr-rail [data-hrrail="plan"][aria-pressed="true"]');
  assert.deepEqual(await openDrawers(page), ['plan']);
  // Start class: the dock's End class, the status in the shared bar
  await atDesks({ hands: false });
  await page.click('#hr-dock [data-hr="golive"]');
  await page.waitForSelector('#hr-dock [data-hr="end"]');
  await page.waitForSelector('#hr-live:not([hidden])');
  for (const k of ['hands', 'pause', 'bring', 'look', 'projector', 'menu']) assert.ok(await page.isVisible(`#hr-dock [data-hr="${k}"], #hr-dock [data-hrpanel="${k}"]`), `the dock's ${k}`);
  assert.equal(await page.locator('#hr-dock [data-hr="golive"]').count(), 0, 'no Start class while live');
  await page.waitForFunction(() => /Live · \d+ min · \d+ of 8 here/.test(document.getElementById('hr-live').textContent), null, { timeout: 15000 });
  await dockWhole(page, '1440 live');
  // More: the old ⋯ menu's other items, with their words
  await page.click('#hr-dock [data-hr="menu"]');
  const more = await page.locator('#hr-menu').innerText();
  assert.match(more, /Students sign in[\s\S]*Aides[\s\S]*Sub link for today[\s\S]*K-2[\s\S]*Show me around/);
  await page.keyboard.press('Escape');
  // End class: its question, then Start class again
  await page.click('#hr-dock [data-hr="end"]');
  await page.click('dialog.ob-dialog [data-ob="ok"]');
  await page.waitForSelector('#hr-dock [data-hr="golive"]');
  assert.equal(await H.liveOf(cls.id), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the Oomba chat floats over the board in the Hub: the board keeps its width, the chat ends above the dock', { timeout: 180000 }, async t => {
  if (skip) return t.skip(skip);
  await H.setLive(teacher, cls, 'start'); await atDesks();
  const { ctx, page, errors } = await open({ width: 1440, height: 900 });
  await page.waitForSelector('#hr-dock .hr-dockb.hot[data-hrpanel="hands"]');
  assert.equal(await page.locator('#hr-dock [data-hrpanel="hands"] .hr-count').innerText(), '2');
  assert.match(await page.getAttribute('#hr-dock [data-hrpanel="hands"]', 'aria-label'), /2 up/);
  const before = await page.evaluate(() => document.getElementById('hr-stage').getBoundingClientRect().width);
  await page.click('#hr-rail [data-hroomba]');
  await page.waitForSelector('#oc:not([hidden])');
  await page.waitForTimeout(400);
  const m = await page.evaluate(() => {
    const r = id => document.getElementById(id).getBoundingClientRect();
    return { stage: r('hr-stage').width, oc: r('oc'), dock: r('hr-dock'), float: document.body.classList.contains('oc-float'), radius: getComputedStyle(document.getElementById('oc')).borderTopLeftRadius, pressed: document.querySelector('[data-hroomba]').getAttribute('aria-pressed') };
  });
  assert.ok(m.float, 'the Hub sets the float mode');
  assert.equal(m.stage, before, 'the board keeps its width with the chat open');
  assert.ok(m.oc.width >= 340 && m.oc.width <= 440, `the chat is 340 to 440 px wide (${m.oc.width})`);
  assert.ok(m.oc.bottom <= m.dock.top, `the chat ends above the dock (${m.oc.bottom} / ${m.dock.top})`);
  assert.ok(m.oc.left >= m.dock.right || m.oc.bottom <= m.dock.top, 'never over the dock');
  assert.notEqual(m.radius, '0px', 'rounded');
  assert.equal(m.pressed, 'true');
  await dockWhole(page, '1440 live, chat');
  await shot(page, 'hub-1440-live-hands-chat');
  // its ✕ closes it
  await page.click('#oc [data-c="close"]');
  await page.waitForSelector('#oc', { state: 'hidden' });
  // the Classroom view: the chat docks beside the page as before
  await page.click('.hr-tabs [data-cv-go="classroom"]');
  await page.waitForFunction(() => !document.body.classList.contains('oc-float'));
  assert.deepEqual(errors, []);
  await ctx.close();
  await H.setLive(teacher, cls, 'end');
});

// Board tools on the rail, Supports at the foot of Today (docs/decisions.md "Hub: Board tools on the rail, Supports in
// Today"): a laptop keeps the drawer open beside the board; a phone's drawer is only as tall as the tools, the board
// shows below it, and picking a tool shuts it (the pen's bar takes over).
for (const [name, vp] of [['laptop', { width: 1366, height: 768 }], ['phone', { width: 390, height: 844 }]]) {
  test(`${name}: Board tools has its own rail button in Supports' place; Supports opens from the foot of Today`, { timeout: 180000 }, async t => {
    if (skip) return t.skip(skip);
    await H.saveArea(teacher, cls, { ann: { strokes: [] }, shapes: [], ink: [] });
    const { ctx, page, errors } = await open(vp);
    const phone = vp.width < 900;
    const rail = await page.$$eval('#hr-rail [data-hrrail]', bs => bs.map(b => [b.dataset.hrrail, b.textContent.trim()]));
    assert.deepEqual(rail.map(r => r[0]), ['lessons', 'assigned', 'plan', 'groups', 'seats', 'today', 'tools'], `${name}: the rail`);
    assert.equal(rail[6][1], 'Board tools');
    assert.ok(await page.isVisible('#hr-rail [data-hrrail="tools"]'), `${name}: Board tools on screen`);
    // (the Activities drawer no longer holds the tools)
    assert.equal(await page.locator('#hr-panel #hr-tools').count(), 0, 'not in Activities');
    // Board tools: every tool there
    if ((await page.getAttribute('#hr-rail [data-hrrail="tools"]', 'aria-pressed')) !== 'true') await page.click('#hr-rail [data-hrrail="tools"]');
    assert.deepEqual(await openDrawers(page), ['tools']);
    assert.equal(await page.textContent('#hr-dr-tools-h'), 'Board tools');
    for (const m of ['move', 'note', 'text', 'pen', 'erase', 'shape']) assert.ok(await page.isVisible(`#hr-dr-tools [data-hrmode="${m}"]`), `${name}: ${m}`);
    for (const a of ['undo', 'redo', 'paste']) assert.ok(await page.isVisible(`#hr-dr-tools [data-hr="${a}"]`), `${name}: ${a}`);
    const fit = await page.evaluate(() => {
      const d = document.getElementById('hr-dr-tools').getBoundingClientRect(), st = document.getElementById('hr-stage').getBoundingClientRect();
      const out = [...document.querySelectorAll('#hr-dr-tools button')].filter(b => { const r = b.getBoundingClientRect(); return r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5; }).length;
      return { below: st.bottom - d.bottom, out, sideways: document.documentElement.scrollWidth - innerWidth, boardW: document.getElementById('hr-board').getBoundingClientRect().width };
    });
    await shot(page, `hub-${name}-board-tools`);
    assert.equal(fit.out, 0, `${name}: every tool inside the screen`);
    assert.ok(fit.sideways <= 0, `${name}: nothing sideways`);
    if (phone) assert.ok(fit.below > 250, `${name}: the board shows below the tools (${fit.below}px)`);
    else assert.ok(fit.boardW > 700, `${name}: the board keeps the rest of the width (${fit.boardW})`);
    // the pen: a laptop keeps the drawer with the pen's colors; a phone shuts it and shows the pen's bar
    await page.click('#hr-dr-tools [data-hrmode="pen"]');
    if (phone) {
      await page.waitForSelector('#hr-penbar:not([hidden])');
      assert.deepEqual(await openDrawers(page), [], 'the drawer steps aside');
      await page.click('#hr-penbar [data-hrmode="move"]');
    } else {
      assert.deepEqual(await openDrawers(page), ['tools']);
      assert.ok(await page.isVisible('#hr-dr-tools .hr-toolrow'), 'the pen\'s colors in the drawer');
      await page.click('#hr-dr-tools [data-hrmode="move"]');
    }
    // Supports: at the foot of Today; Today stays lit, Today again goes back to it, its ✕ closes it
    await page.click('#hr-rail [data-hrrail="today"]');
    assert.deepEqual(await openDrawers(page), ['today']);
    await page.click('#hr-dr-today [data-hrgo="supports"]');
    assert.deepEqual(await openDrawers(page), ['supports']);
    assert.equal(await page.getAttribute('#hr-rail [data-hrrail="today"]', 'aria-pressed'), 'true');
    assert.match(await page.locator('#hr-dr-supports').innerText(), /RocketPanda[\s\S]*No supports/);
    await page.click('#hr-dr-supports [data-hrsup]');
    await page.waitForSelector('.sheet-bg [data-dsup], .sheet-bg .hr-fl, .sheet-bg');
    await page.keyboard.press('Escape');
    await page.click('#hr-rail [data-hrrail="today"]');
    assert.deepEqual(await openDrawers(page), ['today'], 'Today again: back to Today');
    await page.click('#hr-dr-today [data-hrgo="supports"]');
    await page.click('#hr-dr-supports [data-hrdrx]');
    assert.deepEqual(await openDrawers(page), []);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

// A phone with the pen on (the owner's second screenshot): the pen's bar is one row of finger-size buttons (40px or
// more), inside the board, clear of Oomba's button and the rail; the eraser's bar too. Portrait 360, 390, 430 and an
// iPhone held sideways.
for (const vp of [{ width: 360, height: 780 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 844, height: 390 }]) {
  test(`the pen's bar at ${vp.width}x${vp.height}: one row of 40px buttons inside the board, clear of Oomba and the rail; no bar for the rest`, { timeout: 120000 }, async t => {
    if (skip) return t.skip(skip);
    const { ctx, page, errors } = await open(vp);
    for (const mode of ['pen', 'erase', 'shape']) {
      await boardTools(page); await page.click(`#hr-dr-tools [data-hrmode="${mode}"]`);
      // (Shapes: pick one first; its bar has its outline and its fill)
      if (mode === 'shape') { await page.waitForSelector('#hr-pop .hr-picker'); await page.click('#hr-pop [data-hrshape="rect"]'); await page.keyboard.press('Escape'); }
      await page.waitForSelector('#hr-penbar:not([hidden])');
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const box = el => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width, h: b.height }; };
        const bar = document.getElementById('hr-penbar'), bub = document.getElementById('oc-bubble');
        return { bar: box(bar), board: box(document.getElementById('hr-board')), rail: box(document.getElementById('hr-rail')),
          btns: [...bar.querySelectorAll('button')].map(b => ({ ...box(b), label: b.getAttribute('aria-label') || b.textContent.trim() })),
          bubble: bub && !bub.hidden && bub.getClientRects().length ? box(bub) : null, sideways: document.documentElement.scrollWidth - innerWidth };
      });
      const what = `${vp.width}x${vp.height} ${mode}`;
      const apart = (a, b) => a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
      assert.ok(m.btns.length >= 4, `${what}: its buttons`);
      const tops = m.btns.map(b => Math.round(b.top + b.h / 2));
      assert.ok(Math.max(...tops) - Math.min(...tops) <= 2, `${what}: one row ${JSON.stringify(tops)}`);
      assert.ok(m.bar.h <= 56, `${what}: a slim bar (${m.bar.h}px)`);
      for (const b of m.btns) assert.ok(b.w >= 40 && b.h >= 40, `${what}: ${b.label} is 40px or more ${JSON.stringify(b)}`);
      assert.ok(m.bar.left >= m.board.left - 0.5 && m.bar.right <= m.board.right + 0.5 && m.bar.top >= m.board.top - 0.5 && m.bar.bottom <= m.board.bottom + 0.5, `${what}: inside the board ${JSON.stringify([m.bar, m.board])}`);
      assert.ok(apart(m.bar, m.rail), `${what}: clear of the rail`);
      assert.ok(m.bubble, `${what}: Oomba's button shows`);
      assert.ok(apart(m.bar, m.bubble), `${what}: clear of Oomba's button ${JSON.stringify([m.bar, m.bubble])}`);
      assert.ok(m.sideways <= 0, `${what}: nothing sideways`);
      if (mode === 'pen') await shot(page, `hub-${vp.width}x${vp.height}-pen`);
      await page.click('#hr-penbar [data-hrmode="move"]');
      await page.waitForSelector('#hr-penbar', { state: 'hidden' });
    }
    // Select, Sticky note, Text and Paste have no bar of their own: the zoom pill and the dock show, inside the board,
    // clear of Oomba's button (the dock scrolls sideways on a phone, as before)
    for (const k of ['move', 'note', 'text', 'paste']) {
      await boardTools(page);
      await page.click(k === 'paste' ? '#hr-dr-tools [data-hr="paste"]' : `#hr-dr-tools [data-hrmode="${k}"]`);
      if (await page.isVisible('#hr-dr-tools')) await page.click('#hr-dr-tools [data-hrdrx]');
      await page.waitForTimeout(250);
      const m = await page.evaluate(() => {
        const box = el => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
        const pb = document.getElementById('hr-penbar'), bub = document.getElementById('oc-bubble');
        return { bar: !!(pb && !pb.hidden), zoom: box(document.getElementById('hr-zoom')), dock: box(document.getElementById('hr-dock')), board: box(document.getElementById('hr-board')),
          bubble: bub && !bub.hidden && bub.getClientRects().length ? box(bub) : null };
      });
      const what = `${vp.width}x${vp.height} ${k}`, apart = (a, b) => a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
      assert.equal(m.bar, false, `${what}: no tool bar`);
      for (const [n, r] of [['zoom', m.zoom], ['dock', m.dock]]) {
        assert.ok(r.left >= m.board.left - 0.5 && r.right <= m.board.right + 0.5 && r.bottom <= m.board.bottom + 0.5, `${what}: the ${n} inside the board ${JSON.stringify([r, m.board])}`);
        if (m.bubble) assert.ok(apart(r, m.bubble), `${what}: the ${n} clear of Oomba's button ${JSON.stringify([r, m.bubble])}`);
      }
      if (k !== 'move') { await page.keyboard.press('Escape'); await boardTools(page); await page.click('#hr-dr-tools [data-hrmode="move"]'); }
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

for (const [name, vp, dark] of [['hub-1024-live', { width: 1024, height: 768 }, false], ['hub-768-live', { width: 768, height: 1024 }, false], ['hub-390-live', { width: 390, height: 844 }, false], ['hub-1440-dark-live', { width: 1440, height: 900 }, true]]) {
  test(`${name}: the dock whole (or scrolling inside itself), nothing sideways`, { timeout: 120000 }, async t => {
    if (skip) return t.skip(skip);
    await H.setLive(teacher, cls, 'start'); await atDesks();
    const { ctx, page, errors } = await open(vp, { dark });
    await page.waitForSelector('#hr-dock [data-hr="end"]');
    // (1024: no drawer, the whole dock; 1440 dark: Today open)
    if (vp.width >= 1024) await page.click(`#hr-rail [data-hrrail="${dark ? 'today' : 'lessons'}"]`);
    await page.waitForTimeout(600);
    await dockWhole(page, name);
    if (vp.width < 820) {
      // the drawer floats over the board on a phone, and a tap on the board closes it
      await page.click('#hr-rail [data-hrrail="lessons"]');
      const w = await page.evaluate(() => getComputedStyle(document.getElementById('hr-panel')).position);
      assert.equal(w, 'absolute', 'over the board');
      await page.click('#hr-rail [data-hrrail="lessons"]');
    }
    // End class is always whole on screen (pinned outside the part that scrolls), and the Oomba bubble never sits on the dock
    const end = await page.evaluate(() => {
      const box = el => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
      const bub = document.getElementById('oc-bubble'), dock = document.getElementById('hr-dock');
      return { b: box(document.querySelector('#hr-dock [data-hr="end"]')), dock: box(dock), r: bub && !bub.hidden && bub.getClientRects().length ? box(bub) : null, w: innerWidth, h: innerHeight };
    });
    assert.ok(end.b.left >= 0 && end.b.right <= end.w && end.b.right <= end.dock.right + 1 && end.b.left >= end.dock.left - 1, `${name}: End class is whole in the dock ${JSON.stringify(end)}`);
    if (end.r) assert.ok(end.dock.right <= end.r.left || end.dock.top >= end.r.bottom || end.dock.bottom <= end.r.top, `${name}: the Oomba bubble is clear of the dock ${JSON.stringify(end)}`);
    await shot(page, name);
    assert.deepEqual(errors, []);
    await ctx.close();
    await H.setLive(teacher, cls, 'end');
  });
}
