// Typing Zoo on the real site in Chromium, in the real sandboxed game frame (docs/decisions.md "Audit 7 fixes (29 Nov)"):
//   TZ-2: a teacher's "Write a lesson" Save saves (the frame is sandboxed without allow-forms, so a <form>'s submit was
//         blocked before the game's submit handler ran: no request, nothing on screen); the lesson shows its class code.
//         A student's class code box opens a lesson with the Open button and with Enter, for the same reason.
//   TZ-1: an egg earned and not cracked (left or reloaded on "Your egg is ready!") is kept in the save and waits on the
//         next visit; cracking it then hatches the pet.
// Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const { importGame } = await import('../../scripts/import-game.js');
const gameSets = await import('../../server/services/game-sets.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'TzBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Zoo School' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms Key', role: 'teacher' })).user.id);
const cls = (await S.createClass(boss, school.id, { name: '3c typing', teacherId: teacher.id })).class;
const kid = (await S.createSchoolAccount(teacher, school.id, { rosterName: 'Kit Pupil' })).user; await S.addToClass(teacher, cls.id, kid.id);
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
const ZOO = await importGame(path.join(ROOT, 'seed-games/typing-zoo.html'), path.join(ROOT, 'seed-games/typing-zoo.json'), official.id);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(user, viewport = { width: 1280, height: 800 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  const [name, value] = (await cookieOf(user.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage();
  const errors = [], blocked = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Blocked form submission/.test(m.text())) blocked.push(m.text()); });
  return { ctx, page, errors, blocked };
}
const gameFrame = async page => (await page.locator('#gameframe').elementHandle()).contentFrame();

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`TZ-2: a teacher's "Write a lesson" saves and shows its class code (${viewport.width} px)`, { skip, timeout: 120e3 }, async () => {
    const { ctx, page, errors, blocked } = await open(teacher, viewport);
    const sent = [];
    page.on('request', r => { if (r.method() === 'POST' && /\/sets?\b|question-set|\/api\/games\/[^/]+\/sets/.test(r.url())) sent.push(r.url()); });
    await page.goto(`${BASE}/play/typing-zoo`);
    const f = page.frameLocator('#gameframe');
    await f.getByRole('button', { name: 'Write a lesson' }).click();
    await f.locator('#wName').fill(`Our animals ${viewport.width}`);
    await f.locator('#wText').fill('the cat sat on the mat and the dog ran to the red barn');
    await f.locator('#wSave').click();
    const code = f.locator('#wDone .code');
    await code.waitFor({ timeout: 20e3 });
    assert.match(await code.innerText(), /^[A-Z0-9]{3,5}[- ]?[A-Z0-9]{3,6}$/i, 'the class code shows');
    assert.match(await f.locator('#wDone').innerText(), /Saved!/);
    assert.deepEqual(blocked, [], 'no blocked form submission');
    assert.ok(sent.length >= 1, `a save request was sent (${sent.join(', ')})`);
    assert.equal(await (await gameFrame(page)).evaluate(() => document.querySelectorAll('form').length), 0, 'no <form> in the sandboxed frame');
    // Enter in the name box saves too (the same code, edited)
    await f.locator('#wName').fill(`Our animals ${viewport.width} b`);
    await f.locator('#wName').press('Enter');
    await f.locator('#wDone .code').waitFor();
    assert.deepEqual(blocked, []);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test('TZ-2: a student opens a teacher\'s lesson from its class code, with Open and with Enter', { skip, timeout: 120e3 }, async () => {
  const set = (await gameSets.save(ZOO.id, teacher.id, [{ t: 'Farm', x: 'the cat sat on the mat and ran', k: 'lesson' }], null, 'typing-zoo', { title: 'Farm' })).id;
  const code = set.replace(/^s-/, '').toUpperCase();
  for (const how of ['click', 'Enter']) {
    const { ctx, page, errors, blocked } = await open(kid);
    await page.goto(`${BASE}/play/typing-zoo`);
    const f = page.frameLocator('#gameframe');
    await f.locator('#codeIn').fill(code);
    if (how === 'click') await f.getByRole('button', { name: 'Open', exact: true }).click(); else await f.locator('#codeIn').press('Enter');
    await f.getByRole('heading', { name: 'Farm' }).waitFor({ timeout: 20e3 });
    assert.deepEqual(blocked, []); assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('TZ-1: an egg not cracked before leaving waits in the save, and hatches next time', { skip, timeout: 180e3 }, async () => {
  const { ctx, page, errors } = await open(kid);
  await page.goto(`${BASE}/play/typing-zoo`);
  const f = page.frameLocator('#gameframe');
  await f.locator('.tile').first().waitFor();
  let frame = await gameFrame(page);
  const saved = page.waitForResponse(r => /\/api\/games\/[^/]+\/save$/.test(r.url()) && r.request().method() === 'POST', { timeout: 20e3 });
  await frame.evaluate(() => { window.__brbTest.type('l01'); window.__brbTest.typeAll(); });
  await f.locator('#egg.gold').waitFor();   // no typos: 3 stars, a golden egg
  assert.match(await f.locator('.eggbox').innerText(), /Your egg is ready!/);
  assert.deepEqual(await frame.evaluate(() => window.__brbTest.save().eggs), [3], 'kept the moment it is earned');
  await saved;
  // leave without tapping the egg, and come back
  await page.reload();
  await f.locator('#egg').waitFor({ timeout: 20e3 });
  frame = await gameFrame(page);
  assert.equal(await f.locator('#egg.gold').count(), 1, 'the golden egg waits');
  assert.equal(await frame.evaluate(() => Object.keys(window.__brbTest.save().pets).length), 0);
  for (let i = 0; i < 4; i++) await f.locator('#egg').click();
  await f.locator('.pet').waitFor();
  const s = await frame.evaluate(() => window.__brbTest.save());
  assert.equal(Object.keys(s.pets).length, 1, 'the pet hatched');
  assert.equal(Object.values(s.pets)[0].s, 1, 'shiny, from the golden egg');
  assert.deepEqual(s.eggs, []);
  assert.match(await f.locator('#petsBtn').innerText(), /1\s*\/\s*41/);
  // the lessons come next, with no egg left waiting
  await f.locator('button[data-go="map"]').first().click();
  await f.locator('.tile').first().waitFor();
  assert.equal(await f.locator('#egg').count(), 0);
  // an egg cracked straight away after the lesson leaves nothing waiting
  await frame.evaluate(() => { window.__brbTest.type('l01'); window.__brbTest.typeAll(); window.__brbTest.crackAll(); });
  assert.deepEqual(await frame.evaluate(() => window.__brbTest.save().eggs), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});
