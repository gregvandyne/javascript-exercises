// The auditor's recheck of staging at f4e39a2, in real Chromium at 390 and 1280 px (docs/decisions.md "Audit recheck:
// small fixes (30 Nov)"):
//   2. Typing Zoo: after "Write a lesson" saves, "Saved!" and its class code are on screen without scrolling (they are
//      brought into view under the form), in the real sandboxed game frame on /play;
//   4. Manipulatives: a teacher who is not a tester sees no "Testing: only you can see this";
//   5. Time Master's opening screen asks about the AI voice once (one brb:tts, so one POST /api/tts), and read-aloud
//      still works.
// Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as TM from './_time-master-frame.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const { importGame } = await import('../../scripts/import-game.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'RecheckBrBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Recheck School' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms Plain', role: 'teacher' })).user.id);
await S.createClass(boss, school.id, { name: '4b', teacherId: teacher.id });
config.manipulativesUsers = config.manipulativesUsers.filter(n => n !== teacher.username.toLowerCase());   // not a tester
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
await importGame(path.join(ROOT, 'seed-games/typing-zoo.html'), path.join(ROOT, 'seed-games/typing-zoo.json'), official.id);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { await TM.closeBrowser(); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(user, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce', ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  const [name, value] = (await cookieOf(user.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
/** Is the element wholly on screen: inside its own frame's viewport and, through the frame, inside the page's? */
async function onScreen(page, frameEl, sel) {
  const f = await frameEl.contentFrame();
  const r = await f.evaluate(s => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, ih: innerHeight }; }, sel);
  const box = await frameEl.boundingBox(), vh = page.viewportSize().height;
  return r.top >= 0 && r.bottom <= r.ih + 1 && box.y + r.top >= -1 && box.y + r.bottom <= vh + 1;
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`Typing Zoo: "Saved!" and the class code are on screen after saving, no scrolling (${viewport.width} px)`, { skip, timeout: 120e3 }, async () => {
    const { ctx, page, errors } = await open(teacher, viewport);
    await page.goto(`${BASE}/play/typing-zoo`);
    const f = page.frameLocator('#gameframe');
    await f.getByRole('button', { name: 'Write a lesson' }).click();
    await f.locator('#wName').fill(`Farm words ${viewport.width}`);
    await f.locator('#wText').fill('the cat sat on the mat and the dog ran to the red barn');
    await f.locator('#wSave').click();
    await f.locator('#wDone .code').waitFor({ timeout: 20e3 });
    const frameEl = await page.locator('#gameframe').elementHandle();
    let ok = false;
    for (let i = 0; i < 40 && !ok; i++) { ok = await onScreen(page, frameEl, '#wDone .code'); if (!ok) await page.waitForTimeout(50); }
    assert.ok(ok, 'the class code is on screen');
    assert.ok(await onScreen(page, frameEl, '#wDone b'), '"Saved!" is on screen');
    assert.equal(await f.locator('#wDone [role="status"]').count(), 1, 'said to a screen reader');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  test(`Manipulatives: no "Testing" label for a teacher who is not a tester (${viewport.width} px)`, { skip, timeout: 60e3 }, async () => {
    const { ctx, page, errors } = await open(teacher, viewport);
    const r = await page.goto(`${BASE}/manipulatives`);
    assert.equal(r.status(), 200);
    await page.locator('.pagehead h1').waitFor();
    const head = await page.locator('.pagehead').innerText();
    assert.doesNotMatch(head, /Testing|only you can see/i, head);
    assert.doesNotMatch(await page.locator('main, body').first().innerText(), /only you can see this/i);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  test(`Time Master: the opening screen asks about the AI voice once, and read-aloud still works (${viewport.width} px)`, { skip: skip || TM.skip, timeout: 120e3 }, async () => {
    const g = await TM.open({ width: viewport.width, height: viewport.height, voice: true });
    try {
      await g.until(() => window.__brbTest.tmState().voice);
      await g.screenIs('title');
      await g.p.waitForTimeout(300);
      const tts = await g.msgs('brb:tts');
      assert.equal(tts.length, 1, `one AI voice request on the opening screen: ${JSON.stringify(tts.map(m => m.text))}`);
      assert.equal(tts[0].check, true);
      // read-aloud: the K-2 band says its lines through the AI voice
      await g.frame.click('#tm-student');
      await g.screenIs('bands');
      await g.until(() => window.__brbTest.tmState().spoken.some(x => x.k === 'tb.pickBand'));
      const said = (await g.msgs('brb:tts')).filter(m => !m.check).map(m => m.text);
      assert.ok(said.length >= 1, 'a line is read aloud');
      assert.deepEqual(g.errors, []);
    } finally { await g.ctx.close(); }
  });
}
