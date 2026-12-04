// Manipulatives saving in a real browser (docs/decisions.md "Virtual math manipulatives: saving and AI drafts"; the AI
// drafts moved to the Oomba chat: "Manipulatives and Figures AI in the chat (29 Nov)"): a board
// saves itself and comes back after a refresh; Save as template asks for a name; My boards opens, renames and deletes;
// a room ended before recess, reopened from My boards, gives a student their same square back. MANIP_SHOTS=<dir> also saves pictures. Skipped when no
// Chromium is installed.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const M = await import('../../server/services/manipulatives.js');
const D = await import('../../server/services/manip-drafts.js');
const { qa } = await import('../../server/db.js');

const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
let chromium = null; try { ({ chromium } = await import('playwright-core')); } catch { /* not installed */ }
const skip = !chromium || (!exe && !process.env.PLAYWRIGHT_BROWSERS_PATH) ? 'needs Chromium' : false;
const SHOTS = process.env.MANIP_SHOTS || '';

const boss = await createUser({ username: 'SavingBoss', password: 'secret123', role: 'admin' });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE, browser;
test.before(async () => {
  if (skip) return;
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
});
test.after(async () => { M.hooks.create = null; if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

const LAPTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
async function open(who, hash, ctxOpts = LAPTOP) {
  const ctx = await browser.newContext(ctxOpts);
  const [name, value] = (await cookieOf(who.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/manipulatives${hash}`);
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const clocks = page => page.locator('#mp-content .mp-obj').count();
// Drafting a board with AI is in the Oomba chat now (docs/decisions.md "Manipulatives and Figures AI in the chat (29
// Nov)"; tests/unit/companion-tools-browser.test.js): the board page no longer runs draft jobs, shows their progress, an
// "away" notice or a fallback note, so those three tests went with it.

test('a board saves itself ("Saved") and comes back after a refresh; Save as template asks for a name; My boards renames and deletes', { skip }, async () => {
  const { ctx, page, errors } = await open(boss, '#clock');
  await page.waitForSelector('#mp-board');
  const n0 = await clocks(page);
  await page.click('[data-pal]');   // Add a clock
  await page.waitForFunction(() => /Saved/.test(document.getElementById('mp-saved')?.textContent || ''), null, { timeout: 8000 });
  const hash = await page.evaluate(() => location.hash);
  assert.match(hash, /^#board\//);
  const n1 = await clocks(page); assert.equal(n1, n0 + 1);
  await page.reload(); await page.waitForSelector('#mp-board'); await page.waitForTimeout(300);
  assert.equal(await clocks(page), n1, 'the same board after a refresh');
  // Save as template: the one save button asks for a name.
  await page.click('#mp-save');
  await page.fill('#mp-tplname', 'Clock warm-up');
  await shot(page, 'save-as-template');
  await page.click('#mp-tpl [type="submit"]');
  await page.waitForFunction(() => /Saved as template/.test(document.getElementById('mp-status')?.textContent || ''));
  const tpl = await qa.get("SELECT * FROM manip_boards WHERE owner_id=? AND kind='template' AND title='Clock warm-up'", boss.id);
  assert.ok(tpl);
  // My boards: the template, opened, gives a fresh copy (the address is the tool's, not the template's).
  await page.goto(`${BASE}/manipulatives#`);
  await page.waitForSelector('.mp-brow');
  assert.match(await page.textContent('.mp-boards'), /Templates[\s\S]*Clock warm-up[\s\S]*Recent boards/);
  await page.click(`.mp-brow:has-text("Clock warm-up") .mp-blink`);
  await page.waitForSelector('#mp-board');
  assert.equal(await page.evaluate(() => location.hash), '#clock');
  // Rename and delete from the ⋯ menu.
  await page.goto(`${BASE}/manipulatives#`); await page.waitForSelector('.mp-brow');
  const row = page.locator('.mp-brow:has-text("Clock warm-up")');
  await row.locator('.mp-more').click();
  assert.deepEqual(await row.locator('[role="menuitem"]').allTextContents(), ['Rename', 'Duplicate', 'Delete'], 'no classes: no "Start a live room with it"');
  await shot(page, 'my-boards-menu');
  await row.locator('[data-act="rename"]').click();
  await page.fill('#mp-rn', 'Clock warm-up 2'); await page.press('#mp-rn', 'Enter');
  await page.waitForSelector('.mp-brow:has-text("Clock warm-up 2")');
  // Delete asks in the site's own question box (Cancel focused first): Cancel keeps it, Delete deletes it.
  const box = page.locator('dialog.ob-dialog[open]');
  await page.locator('.mp-brow:has-text("Clock warm-up 2") .mp-more').click();
  await page.locator('.mp-brow:has-text("Clock warm-up 2") [data-act="delete"]').click();
  await box.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.ob), 'cancel');
  await box.locator('[data-ob="cancel"]').click();
  await box.waitFor({ state: 'detached' });
  assert.ok(await M.ownBoard(boss, tpl.id), 'cancel keeps the board');
  await page.locator('.mp-brow:has-text("Clock warm-up 2") .mp-more').click();
  await page.locator('.mp-brow:has-text("Clock warm-up 2") [data-act="delete"]').click();
  await box.locator('[data-ob="ok"]').click();
  await page.waitForFunction(() => !/Clock warm-up 2/.test(document.querySelector('.mp-boards').textContent));
  assert.equal(await M.ownBoard(boss, tpl.id), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('after recess: the room ended, the teacher reopens it from My boards, and a student gets their same square back', { skip }, async () => {
  const oak = (await S.createSchool(boss, { name: 'Recess Oak' })).school;
  await S.addMember(boss, oak.id, boss.id, 'teacher', { rosterName: 'Ms Boss' });
  const A = (await S.createClass(boss, oak.id, { name: 'Recess 3A' })).class;
  const kids = await Promise.all(
    ['Ivy Elm', 'Jo Fir'].map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, A.id, u.id); return u; })
  );
  const s = (await M.createSession(boss, { classId: A.id, tool: 'base-ten-blocks', title: 'Making 10' })).session;
  for (const k of kids) assert.ok((await M.join(k, { id: s.id })).ok);
  const slot = (await qa.get('SELECT slot FROM manip_work WHERE session_id=? AND user_id=?', s.id, kids[1].id)).slot;
  assert.ok((await M.saveArea(kids[1], s.id, kids[1].id, { v: 2, pieces: [{ id: 'p1', kind: 'rod', x: 20, y: 20, label: '10', value: 10, color: '#4ECDC4', w: 24, h: 120 }] })).ok);
  await M.end(boss, s.id);
  const t = await open(boss, '');
  await t.page.waitForSelector('.mp-brow');
  const row = t.page.locator('.mp-brow:has-text("Making 10")');
  assert.match(await row.textContent(), /ended/);
  await row.locator('.mp-more').click();
  await shot(t.page, 'my-boards-reopen');
  await row.locator('[data-act="reopen"]').click();
  await t.page.waitForFunction(id => location.hash === `#live/${id}`, s.id);
  await t.page.waitForSelector('.rm-live');
  assert.equal((await M.getSession(s.id)).status, 'active');
  // The student comes back (by the same code, as on the board) to their own square, their rod still in it.
  const k = await open(kids[1], `#join/${s.id}`);
  await k.page.waitForSelector('.rm-area.mine.editable');
  assert.equal(await k.page.locator('.rm-area.mine .mp-piece').count(), 1);
  assert.equal((await qa.get('SELECT slot FROM manip_work WHERE session_id=? AND user_id=?', s.id, kids[1].id)).slot, slot, 'the same square');
  assert.equal((await qa.get('SELECT COUNT(*) n FROM manip_work WHERE session_id=?', s.id)).n, 2, 'no new square');
  assert.deepEqual([...t.errors, ...k.errors], []);
  await t.ctx.close(); await k.ctx.close();
  await M.end(boss, s.id);
});

