// No <form> traps in the sandboxed game frame (docs/decisions.md "Audit 7 fixes (29 Nov)"). The frame's sandbox
// (server/services/frame.js SANDBOX) has no allow-forms, so the browser blocks a form's submission before any submit
// event runs: a Save button of type submit does nothing. Audit 7 found it in Typing Zoo's "Write a lesson"
// (typing-zoo-audit7-browser.test.js); the same trap was in the My worksheets Rename of Arithmetic Lab and Algebra
// Builder (their own tests run the built page with BRB stubbed, outside the frame, so they never saw it).
//   - every seed game: no <form> element in the page or in its template strings;
//   - on the real site, in the real frame: a teacher renames a saved set in Arithmetic Lab and in Algebra Builder, with
//     the Save name button and with Enter.
// The browser part is skipped with no Chromium.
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
const { SANDBOX } = await import('../../server/services/frame.js');

test('no seed game has a <form> (the sandboxed frame blocks its submit)', () => {
  assert.doesNotMatch(SANDBOX, /allow-forms/, 'the frame stays without forms');
  const dir = path.join(ROOT, 'seed-games');
  const bad = fs.readdirSync(dir).filter(f => f.endsWith('.html')).filter(f => /<form[\s>]/i.test(fs.readFileSync(path.join(dir, f), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')));
  assert.deepEqual(bad, []);
  for (const d of ['tools/algebra-builder/src', 'tools/box-by-box/src', 'tools/time-master/src']) {
    const root = path.join(ROOT, d); if (!fs.existsSync(root)) continue;
    const walk = p => fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap(f => walk(path.join(p, f))) : [p];
    for (const f of walk(root).filter(f => /\.(svelte|ts|js)$/.test(f))) {
      const src = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/\/\/[^\n]*/g, '');
      assert.doesNotMatch(src, /<form[\s>]/, path.relative(ROOT, f));
    }
  }
});

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'SfBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Form School' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Mr Form', role: 'teacher' })).user.id);
await S.createClass(boss, school.id, { name: '5a', teacherId: teacher.id });
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
const imp = async slug => await importGame(path.join(ROOT, `seed-games/${slug}.html`), path.join(ROOT, `seed-games/${slug}.json`), official.id);
const LAB = await imp('arithmetic-lab'), AB = await imp('algebra-builder');
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

const GAMES = [
  { slug: 'arithmetic-lab', game: () => LAB, list: '#bb-ws', pre: 'bb', items: [{ k: 'divide', p: [[84, 4], [96, 3]], l: 'guided' }] },
  { slug: 'algebra-builder', game: () => AB, list: '#ab-my-sets', pre: 'ab', items: [{ a: 'solve', p: '2x+3=7', s: 'all', l: true }] },
];
for (const G of GAMES) {
  test(`${G.slug}: My worksheets Rename saves in the real game frame, with the button and with Enter`, { skip, timeout: 180e3 }, async () => {
    const id = (await gameSets.save(G.game().id, teacher.id, G.items, null, G.slug, { title: 'Old name' })).id;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
    const page = await ctx.newPage();
    const errors = [], blocked = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (/Blocked form submission/.test(m.text())) blocked.push(m.text()); });
    await page.goto(`${BASE}/play/${G.slug}`);
    const f = page.frameLocator('#gameframe');
    await f.getByRole('button', { name: /I’m a teacher/ }).click();
    await f.locator(G.list).click();
    await f.locator(`[data-set="${id}"]`).waitFor({ timeout: 30e3 });
    for (const [how, to] of [['click', 'New name one'], ['Enter', 'New name two']]) {
      await f.locator(`[data-ws-more="${id}"]`).click(); await f.locator(`[data-ws-rename="${id}"]`).click();
      await f.locator(`#${G.pre}-rename-${id}`).fill(to);
      if (how === 'click') await f.locator(`#${G.pre}-rename-ok`).click(); else await f.locator(`#${G.pre}-rename-${id}`).press('Enter');
      await f.locator(`[data-set="${id}"] .title`, { hasText: to }).waitFor({ timeout: 20e3 });
    }
    assert.deepEqual(blocked, []);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
