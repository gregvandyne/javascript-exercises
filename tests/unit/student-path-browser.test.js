// A student never gets the teacher path (docs/decisions.md "Games: a student never gets the teacher path (1 Dec 2026)"),
// in Chromium on the real play page: a teacher hands Arithmetic Lab, Algebra Builder and Time Master out from the Hub;
// the student opens each from their desk (/play/<slug>?lesson=…&step=…&in=hr) and lands on the student's own screen
// (a class code, or practising alone; Time Master's Levels and class code), never "Who's playing?", "I'm a teacher" or
// Set up, and nothing on the screen leads there. A signed-in student opening the game on its own gets the same. The
// chooser stays for the ambiguous cases: a teacher previewing (in the Hub too) and a signed-out player.
// Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const RL = await import('../../server/services/ratelimit.js');
const { importGame } = await import('../../scripts/import-game.js');
const TOOLS = await import('./_tools-plan.js');

let chromium = null; try { ({ chromium } = await import('playwright-core')); } catch { chromium = null; }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
let skip = !chromium ? 'needs Playwright' : false;

TOOLS.plansOn();
const boss = await createUser({ username: 'StuPathBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Student Path School' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
config.homeroom = true; config.homeroomUsers = [...(config.homeroomUsers || []), teacher.username.toLowerCase()];
const A = (await S.createClass(boss, school.id, { name: 'Room 5S', grade: '5', teacherId: teacher.id })).class;
const kid = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Kim Pupil' })).user.id);
await S.addToClass(boss, A.id, kid.id);
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
const gameOf = async slug => await importGame(path.join(ROOT, `seed-games/${slug}.html`), path.join(ROOT, `seed-games/${slug}.json`), official.id);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

// Each game: what the student's own screen shows, and what only the chooser and the teacher path show.
const GAMES = [
  { slug: 'arithmetic-lab', student: 'Got a code from your teacher?', chooser: 'Who’s playing?', teacher: ['I’m a teacher', 'Set up', 'Your activities'], back: 'button.back' },
  { slug: 'algebra-builder', student: 'Let’s build some algebra', chooser: 'Who’s playing?', teacher: ['I’m a teacher', 'Set up', 'Make problems'], back: 'button.back' },
  { slug: 'time-master', student: '#tm-student', chooser: 'Who\'s playing?', teacher: ['I\'m a teacher', 'Make a set'], teacherId: '#tm-teacher' },
];
const HANDED = new Map();

let server, BASE, browser = null;
test.before(async () => {
  if (skip) return;
  try { browser = await chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox'] } : {}); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  for (const G of GAMES) {
    const g = await gameOf(G.slug);
    const r = await HO.handOut(teacher, A, { gameId: g.id, to: { kind: 'desk', id: kid.id }, order: 'any' });
    assert.ok(r.ok, `${G.slug}: ${JSON.stringify(r)}`);
    const desk = JSON.stringify(await HO.deskView(A, kid, 'en'));
    const href = new RegExp(`/play/${G.slug}\\?lesson=[^"\\\\]+`).exec(desk);
    assert.ok(href, `${G.slug} is on the student's desk`);
    HANDED.set(G.slug, href[0].replace(/\\u0026/g, '&').replace(/&amp;/g, '&'));
  }
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
test.beforeEach(() => RL._reset());

async function openAs(who, url) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (who) { const [name, value] = (await cookieOf(who.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]); }
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const res = await page.goto(BASE + url);
  assert.equal(res.status(), 200, url);
  await page.waitForSelector('#gameframe', { state: 'attached', timeout: 20000 });
  const frame = page.frameLocator('#gameframe');
  return { ctx, page, frame, errors };
}
const shows = (frame, what) => (what.startsWith('#') ? frame.locator(what) : frame.getByText(what, { exact: false }).first());
/** The frame's whole text, once the game has drawn its first screen. */
async function textOf(frame, G, first) {
  await shows(frame, first).waitFor({ state: 'visible', timeout: 20000 });
  return frame.locator('body').innerText();
}
function noTeacherPath(G, text, where) {
  assert.ok(!text.includes(G.chooser), `${G.slug} ${where}: no Who's playing?`);
  for (const w of G.teacher) assert.ok(!text.includes(w), `${G.slug} ${where}: no "${w}"`);
}

for (const G of GAMES) {
  test(`${G.slug}: handed out from the Hub, the student's desk opens the student's own screen and never the teacher's`, async t => {
    if (skip) return t.skip(skip);
    const { ctx, frame, errors } = await openAs(kid, `${HANDED.get(G.slug)}&in=hr`);
    try {
      const text = await textOf(frame, G, G.student);
      noTeacherPath(G, text, 'from the handout');
      if (G.teacherId) assert.equal(await frame.locator(G.teacherId).count(), 0, 'no I\'m a teacher button');
      // nothing on the screen leads back to the chooser: no Back with nothing before it, and every button tapped stays
      // off the teacher's path (Time Master's levels go on to the student's clocks)
      if (G.back) assert.equal(await frame.locator(G.back).count(), 0, 'no Back to the chooser');
      const brand = frame.locator('button.brand');
      if (await brand.count()) { await brand.first().click(); noTeacherPath(G, await textOf(frame, G, G.student), 'after the brand button'); }
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });

  test(`${G.slug}: a signed-in student opening it on its own gets the student's screen too`, async t => {
    if (skip) return t.skip(skip);
    const { ctx, frame } = await openAs(kid, `/play/${G.slug}`);
    try { noTeacherPath(G, await textOf(frame, G, G.student), 'opened on its own'); } finally { await ctx.close(); }
  });

  test(`${G.slug}: the chooser stays for a teacher previewing (in the Hub too) and for a signed-out player`, async t => {
    if (skip) return t.skip(skip);
    for (const [who, url] of [[teacher, `/play/${G.slug}?in=hr`], [teacher, `/play/${G.slug}`], [null, `/play/${G.slug}`]]) {
      const { ctx, frame } = await openAs(who, url);
      try {
        const text = await textOf(frame, G, G.chooser);
        assert.ok(text.includes(G.teacher[0]), `${G.slug} ${url} (${who ? 'teacher' : 'signed out'}): I'm a teacher is offered`);
      } finally { await ctx.close(); }
    }
  });
}
