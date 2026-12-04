// A build started from /build/new, seen in Studio in a real browser (docs/decisions.md "Studio builds in the Oomba chat;
// one version for a first build (3 Dec 2026)"): the teacher's docked chat is a new conversation (nothing of an earlier
// one), with their first message and the chat's own build card, its steps while the Builder works, then the compact done
// card, and the version picker reads "Version 1 of 1" though the Builder saved three times.
// The Builder is a test provider in place of the stand-in (it waits for the test, then saves three times).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

process.env.BRB_MOCK_DELAY_MS = '0';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const J = await import('../../server/services/oomba-jobs.js');
const agent = await import('../../server/builder/agent.js');
const PT = await import('../../server/services/playthrough.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'SsbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Studio Start Oak' })).school;
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };
async function teacherNow() {
  const t = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Reyes', role: 'teacher' })).user.id);
  await TOOLS.givePlan(t.id);
  config.manipulativesUsers = [...(config.manipulativesUsers || []), t.username.toLowerCase()];
  return t;
}
const page = k => `<!doctype html><title>Word Problem Bingo</title><style>html,body{margin:0;height:100%;background:#FFF6D8;font-family:system-ui,sans-serif}h1{margin:0;font-size:9vmin;color:#E2553C}</style><main><h1>Bingo ${k}</h1></main><script>BRB.gameOver({ won: true, score: 1 })</script>`;
let release = null;
agent.registerProvider('mock', {
  async run(ctx) {
    ctx.steps.start('write');
    await new Promise(r => { release = r; });
    for (let i = 1; i <= 3; i++) await ctx.tools.exec('write_game', { html: page(i), notes: `Save ${i}` });
    return { model: 'mock', tokensIn: 0, tokensOut: 0 };
  },
});

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  PT.hooks.run = async () => ({ end: true, kind: 'free', ms: 900, score: 1 });
});
test.after(async () => { PT.hooks.run = null; if (release) release(); await J.idle(); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

test('a /build/new build in Studio: a new conversation with the build card, then Version 1 of 1', { skip, timeout: 180000 }, async () => {
  const teacher = await teacherNow(), cookie = await cookieOf(teacher.id);
  await CO.ensureChat(teacher);
  assert.ok((await C.addTurn(teacher, 'companion', 'main', { me: { text: 'Find me a geography activity' }, text: 'Try Atlas Quest.' })).ok);
  // what /build/new's Open the Builder does (public/js/buildsetup.js openBuilder)
  const req = (p, body) => fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const id = (await (await req('/api/studio/new', {})).json()).id;
  const told = 'Make a word problem bingo for grade 3.';
  const r = await req(`/api/studio/${id}/chat`, { plan: { kind: 'activity', topic: { text: 'word problems' }, help: ['guided'], played: 'board', grade: '3', told }, detach: true, cid: 'c0123456789abcdef0123' });
  assert.equal(r.status, 202, await r.text());

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: BASE }]);
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.goto(`${BASE}/studio/${id}`);
  await p.waitForSelector('#st-dock #oc:not([hidden])', { timeout: 15000 });
  await p.waitForSelector('#oc-log .ocb-steps', { timeout: 15000 });
  const log = await p.textContent('#oc-log');
  assert.ok(log.includes(told), 'the teacher\'s first message');
  assert.doesNotMatch(log, /Atlas Quest|geography/, 'nothing of the earlier conversation');
  release();
  await p.waitForSelector('#oc-log .ocb-compact', { timeout: 30000 });
  await p.frameLocator('#st-frame').locator('h1', { hasText: 'Bingo 3' }).waitFor({ timeout: 15000 });
  await p.waitForFunction(() => { const s = document.getElementById('st-vsel'); return !!s && s.options.length >= 1; }, null, { timeout: 10000 });
  const picker = await p.evaluate(() => { const s = document.getElementById('st-vsel'); return s ? [...s.options].map(o => o.textContent) : null; });
  assert.deepEqual(picker, ['Version 1 of 1'], 'one version, though the Builder saved three times');
  assert.deepEqual(errors, []);
  await ctx.close();
});
