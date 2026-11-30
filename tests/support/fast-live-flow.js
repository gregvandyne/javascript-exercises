// The fastest way to a first live activity, walked in real browsers and counted (docs/decisions.md "Live games start in
// the Hub", "The Hub is free for every teacher"): a teacher who has never used Oomba signs up, makes a class, opens its
// Hub, starts a live activity there (Brain Board), taps Share (the join link, the code and the QR code), and students
// who are not in the class join with the code under a made-up nickname and answer the first question. There is no Quick
// game any more: every live activity starts in a class's Hub. Used by tests/e2e/fast-live.spec.js (which asserts the
// upper bounds) and scripts/fast-live-timing.js (which prints the numbers).
//
// A step is one thing a person does: a tap on a button or link, a box ticked, or a box typed into. Opening the first
// page (and a student opening /join) is not a step. The teacher needs the Hub: HOMEROOM on and their username on
// HOMEROOM_USERS ('*' is every teacher; the e2e server lists the username tests/e2e/fast-live.spec.js signs up with).
const randomIp = () => `10.${1 + Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Poll fn until it returns something truthy (or throw after ms). */
async function until(fn, ms = 30_000, what = 'a condition') {
  const end = Date.now() + ms;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch { /* not yet */ }
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(150);
  }
}
/** The live game's own frame inside a page (or inside the Hub's live layer, a frame itself), once its state is up. */
const gameFrame = (page, ms) => until(async () => {
  const f = page.frames().find(x => /\/live\/frame\//.test(x.url()));
  return f && await f.evaluate(() => !!(window.__brbTest && window.__brbTest.state && window.__brbTest.state() && window.__brbTest.state().role)) ? f : null;
}, ms, 'the live game frame');

/**
 * browser: a Playwright browser. base: the site's origin. opts: { start: '/' | '/teachers', name, username, password,
 * className, typeDelay: ms per key (0 = instant; about 150 is a person typing), guests: how many students }.
 * -> { teacher: [step names], student: [step names of one student], marks: { signupPage, account, classMade, hub,
 *      room, shared, joined, answered } (ms since the first page was asked for), code, link, classId, host (the
 *      teacher's page, on the class's Hub), players, frames, ctx }
 */
export async function firstLiveGame(browser, base, { start = '/teachers', name = 'Ms Rivera', username, password = 'sunny-meadow-42', className = 'Room 12', typeDelay = 0, guests = 3, viewport = { width: 1280, height: 800 } } = {}) {
  const teacher = [], student = [], marks = {};
  const ctx = await browser.newContext({ viewport, baseURL: base, extraHTTPHeaders: { 'X-Forwarded-For': randomIp() } });
  const host = await ctx.newPage();
  const t0 = Date.now();
  const mark = k => { marks[k] = Date.now() - t0; };
  const type = async (sel, text, label) => { await host.locator(sel).pressSequentially(text, { delay: typeDelay }); teacher.push(`type: ${label}`); };
  const tap = async (loc, label) => { await loc.click(); teacher.push(`tap: ${label}`); };

  // 1. The way in: "Host a live activity now", then the three-field teacher sign-up.
  await host.goto(start);
  await Promise.all([host.waitForURL(/\/teachers\/host/), tap(host.locator('#lp-host-now, #host-now').first(), 'Host a live activity now')]);
  await host.locator('#ql-signup').waitFor();
  mark('signupPage');
  await type('#ql-name', name, 'your name');
  await type('#ql-username', username, 'username');
  await type('#ql-password', password, 'password');
  await host.locator('#ql-adult').check(); teacher.push('tick: I am a teacher, 18 or older');
  // 2. No class yet: /live says "Make a class" first (nobody hosts outside a class).
  await Promise.all([host.waitForURL(/\/live(\?|$)/), tap(host.locator('#ql-signup button[type=submit]'), 'Make my account')]);
  await host.locator('#lv-make-class').waitFor();
  mark('account');
  await Promise.all([host.waitForURL(/\/teach\?new=class/), tap(host.locator('#lv-make-class'), 'Make a class')]);
  await type('#nc-n', className, 'the class name');
  await Promise.all([host.waitForURL(/\/class\/[^/?]+\?tab=students/), tap(host.locator('form[data-api="/api/classes"] button[type=submit]'), 'Make the class')]);
  const classId = new URL(host.url()).pathname.split('/')[2];
  mark('classMade');
  // 3. The class's Hub (free for every teacher), then its live layer: More, Start a live activity.
  await Promise.all([host.waitForURL(/\/class\/[^/]+\/hub/), tap(host.locator('a[data-cv-go="homeroom"]').first(), 'Hub')]);
  await host.locator('[data-hr="menu"]').waitFor();
  mark('hub');
  await tap(host.locator('[data-hr="menu"]'), 'More');
  await tap(host.locator('[data-hr="hostlive"]'), 'Start a live activity');
  await host.locator('.hr-liveplayer:not([hidden]) .hr-liveframe').waitFor();
  const ui = host.frameLocator('.hr-liveframe');
  await ui.locator('#lv-new').waitFor();
  // 4. A live activity: Brain Board, the question bank's questions; the steps' Next, then Open the room.
  await tap(ui.locator('label.lv-pick', { has: ui.locator('input[value="mode:board"]') }), 'Brain Board');
  const ORDER = ['play', 'questions', 'who', 'open'];
  for (let i = 0; i < 6; i++) {
    const cur = await ui.locator('#lv-new .lv-wstep.is-on').getAttribute('data-step');
    if (cur === 'open') break;
    if (ORDER.indexOf(cur) < 0) throw new Error(`an unknown setup step: ${cur}`);
    await tap(ui.locator('#lv-new [data-go="next"]:visible').first(), 'Next');
  }
  const layer = () => host.evaluate(() => { try { return document.querySelector('.hr-liveframe').contentWindow.location.pathname; } catch { return ''; } });
  await tap(ui.locator('#lv-new button[type=submit]'), 'Open the room');
  await until(async () => (await layer()).startsWith('/live/host/'), 45_000, 'the room');
  mark('room');
  // 5. Share: the join link, the 7-digit code and the QR code, for anyone (the class's own students join from their desks).
  await tap(host.locator('.hr-liveplayer [data-lg="share"]:not([hidden])'), 'Share');
  const link = await host.locator('#hr-lglink').inputValue({ timeout: 10_000 });
  const code = link.split('#')[1];
  mark('shared');

  // Students: no account. The code (or the QR, which fills it in), then Join, then the made-up nickname's card.
  const join = async first => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base, extraHTTPHeaders: { 'X-Forwarded-For': randomIp() } });
    const p = await c.newPage();
    await p.goto('/join');
    await p.locator('#jc').pressSequentially(code, { delay: typeDelay }); if (first) student.push('type: the 7-digit code');
    await p.locator('#lv-join button[type=submit]').click(); if (first) student.push('tap: Join');
    await p.locator('#lv-go').waitFor();
    await p.locator('#lv-go').click(); if (first) student.push('tap: Let\'s go (the made-up nickname is on the card)');
    await p.waitForURL(/\/live\/play\//);
    return p;
  };
  const players = await Promise.all(Array.from({ length: guests }, (_, i) => join(i === 0)));
  const frames = await Promise.all(players.map(p => gameFrame(p, 45_000)));
  mark('joined');
  // 6. The game runs: Start (in the layer's host screen), a tile, and every student answers.
  await tap(ui.locator('#lv-controls [data-lv-act="start"]:not([hidden])'), 'Start');
  const board = await gameFrame(host, 45_000);
  await until(() => board.evaluate(() => window.__brbTest.state().canPick), 30_000, 'the board');
  await tap(board.locator('.bb-tile.can').first(), 'a tile');
  for (const f of frames) {
    await f.locator('.bb-a').first().waitFor({ timeout: 30_000 });
    await until(async () => !(await f.locator('.bb-a').first().isDisabled()), 15_000, 'the answers');
    await f.locator('.bb-a').first().click();
  }
  student.push('tap: an answer');
  mark('answered');
  return { teacher, student, marks, code, link, classId, host, ui, players, frames, ctx };
}
