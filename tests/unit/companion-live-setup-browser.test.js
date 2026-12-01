// The live setup in the Oomba chat, in a real browser on a phone (docs/decisions.md "Chat: live setup in the chat (1 Dec
// 2026)"; public/js/companion-live.js): on the class's Hub with the chat open, "Host a live activity" gives the card,
// its steps ask the questions with chips (Back / Next), Open the room opens the room: the Hub shows its Live pill, no
// live layer slides out and the chat stays open. Then the Hub's own Host live (its setup wizard) with the chat open:
// the chat minimizes first and its bubble stays out of the layer's way. No sideways scroll, no console errors. The AI
// is a stand-in; no network. COMPANION_SHOTS=<dir> also saves pictures.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.liveClassroom = true; config.liveTeams = true;
const { q } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const LS = await import('../../server/services/classlive-sessions.js');
const RL = await import('../../server/services/ratelimit.js');

const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1243/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
let chromium = null, devices = {}; try { ({ chromium, devices } = await import('playwright-core')); } catch { /* not installed */ }
const skip = !chromium || (!exe && !process.env.PLAYWRIGHT_BROWSERS_PATH) ? 'needs Chromium' : false;
const SHOTS = process.env.COMPANION_SHOTS || '';

seed({ quiet: true });
const boss = createUser({ username: 'LiveChatBoss', password: 'secret123', role: 'admin' });
const school = S.createSchool(boss, { name: 'Oomba Academy Demo School' }).school;
const teacher = getUser(S.createSchoolAccount(boss, school.id, { rosterName: 'Demo Teacher', role: 'teacher' }).user.id);
q.run("UPDATE users SET display_name='Demo Teacher' WHERE id=?", teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = S.createClass(boss, school.id, { name: 'Demo Class', grade: '4', teacherId: teacher.id }).class;
for (const n of ['Bouncy Owl', 'Jolly Dolphin']) { const u = getUser(S.createSchoolAccount(boss, school.id, { rosterName: n }).user.id); S.addToClass(boss, cls.id, u.id); }
const cookieOf = id => { let c = ''; startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

// The stand-in AI: "host" -> doAction hostLive; anything else a short answer.
CO.hooks.create = async p => {
  const last = p.messages.at(-1);
  const fresh = last.role === 'user' && (typeof last.content === 'string' || last.content.some(c => c.type === 'text'));
  const words = JSON.stringify(last.content);
  const r = fresh && /host a live/i.test(words) ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_live', name: 'doAction', input: { action: 'hostLive', params: {} } }] }
    : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Answer the questions on the card, then tap Open the room.' }] };
  return { model: p.model, usage: { input_tokens: 5, output_tokens: 5 }, ...r };
};

let server, BASE, browser;
test.before(async () => {
  if (skip) return;
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
});
test.after(async () => { CO.hooks.create = null; LS._reset(); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
test.beforeEach(() => RL._reset());

async function phone() {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: 'light' });
  const [name, value] = cookieOf(teacher.id).split('=');
  await ctx.addCookies([{ name, value, url: BASE }]);
  // the chat open (as after a tap on its bubble), the Hub's first-run guide seen
  await ctx.addInitScript(() => { try { sessionStorage.setItem('oc:companion', 'open'); localStorage.setItem('hr-tour-done', '1'); } catch { /* */ } });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name) }); };

test('phone: the chat asks the live setup on its card and opens the room in the Hub with no layer; the chat stays open', { skip, timeout: 120000 }, async () => {
  const { ctx, page, errors } = await phone();
  await page.goto(`${BASE}/class/${cls.id}/hub`);
  await page.waitForSelector('#oc:not([hidden])', { timeout: 15000 });
  await page.fill('#oc-in', 'Host a live activity with my class');
  await page.keyboard.press('Enter');
  const card = page.locator('.oc-lv').last();
  await card.waitFor({ timeout: 15000 });
  // Step by step: each a few chips, Next; the activity first (none named).
  assert.equal(await card.getAttribute('data-lvstep'), 'play');
  const quiz = card.locator('[data-olv="pick"][data-v="mode:board"], [data-olv="pick"][data-v="mode:battle"]').first();
  await quiz.click();
  await card.locator('[data-olv="next"]').click();
  assert.equal(await page.locator('.oc-lv').last().getAttribute('data-lvstep'), 'questions');
  await page.locator('.oc-lv [data-olv="subject"][data-v="science"]').last().click();
  await page.locator('.oc-lv [data-olv="next"]').last().click();
  assert.equal(await page.locator('.oc-lv').last().getAttribute('data-lvstep'), 'who');
  await page.locator('.oc-lv [data-olv="max"]').first().click();
  await shot(page, 'chat-live-setup-phone.png');
  await page.locator('.oc-lv [data-olv="next"]').last().click();
  assert.equal(await page.locator('.oc-lv').last().getAttribute('data-lvstep'), 'teams');
  await page.locator('.oc-lv [data-olv="teams"][data-v="2"]').last().click();
  await page.locator('.oc-lv [data-olv="next"]').last().click();
  assert.equal(await page.locator('.oc-lv').last().getAttribute('data-lvstep'), 'ready');
  await shot(page, 'chat-live-setup-ready-phone.png');
  // No sideways scroll on the phone.
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator('.oc-lv [data-act="actionDo"]').last().click();
  await page.waitForFunction(() => !!document.getElementById('hr-lgpill'), null, { timeout: 15000 });
  const s = LS.hostSession(teacher.id);
  assert.ok(s && s.classId === cls.id && s.teams.on && s.teams.n === 2, 'the room as set up');
  // No live layer slid out; the chat is still open.
  assert.equal(await page.locator('.hr-liveplayer:not([hidden])').count(), 0, 'no layer');
  assert.ok(await page.evaluate(() => document.body.classList.contains('oc-on')), 'the chat stays open');
  await shot(page, 'chat-live-setup-done-phone.png');
  assert.deepEqual(errors, []);
  LS.endSession(s.id, 'ended');
  await ctx.close();
});

test('phone: the Hub\'s own live layer with the chat open: the chat minimizes first and its bubble is out of the way', { skip, timeout: 120000 }, async () => {
  const { ctx, page, errors } = await phone();
  await page.goto(`${BASE}/class/${cls.id}/hub?live=1`);
  await page.waitForSelector('.hr-liveplayer:not([hidden])', { timeout: 15000 });
  await page.waitForFunction(() => !document.body.classList.contains('oc-on'), null, { timeout: 5000 });
  const bubble = await page.evaluate(() => { const b = document.querySelector('#oc-root>.oc-bubble'); return b ? getComputedStyle(b).display : 'none'; });
  assert.equal(bubble, 'none', 'no bubble over the layer on a phone');
  await shot(page, 'hub-live-layer-chat-minimized-phone.png');
  assert.deepEqual(errors, []);
  await ctx.close();
});
