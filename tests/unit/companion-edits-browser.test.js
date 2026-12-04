// Chat edits from anywhere, in a real browser on the real chat path (docs/decisions.md "Chat edits from anywhere (29
// Nov)"): the owner's case, on a phone on the Lessons page (/build): "Let's change the smoke test addition game to include
// 8 questions." shows the change card ("Problems: 1 → 8"), Do it changes the same saved Arithmetic Lab activity to 8
// problems and the done card has Open and Assign. From the Classroom home (/teach), a game built in the Builder: the
// confirm card with the teacher's words, Send to the Builder, then the building card turns into the done card (version
// 2, What changed). Chat history keeps old cards, so each step counts the cards first and waits for a new one; every wait
// polls a real condition (the page, the database), never a fixed sleep. The AI is a stand-in (services/companion.js
// hooks.create), the Builder a test provider. COMPANION_EDIT_SHOTS=<dir> saves pictures.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

process.env.BRB_MOCK_DELAY_MS = '0';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const GSETS = await import('../../server/services/game-sets.js');
const CO = await import('../../server/services/companion.js');
const CB = await import('../../server/services/companion-build.js');
const J = await import('../../server/services/oomba-jobs.js');
const PT = await import('../../server/services/playthrough.js');
const RL = await import('../../server/services/ratelimit.js');
const agent = await import('../../server/builder/agent.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.COMPANION_EDIT_SHOTS || '';

await seed({ quiet: true });
const boss = await createUser({ username: 'CedBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Edits Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Reyes', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
config.manipulativesUsers = [teacher.username.toLowerCase()];
const cls = (await S.createClass(boss, oak.id, { name: '4b math', grade: '4', teacherId: teacher.id })).class;
// The owner's class: a student account whose username is smoke_teacher.
const smoke = await createUser({ username: 'smoke_teacher', password: 'kid-pass-12345' });
await S.addMember(boss, oak.id, smoke.id, 'student', { rosterName: 'Jamie Okafor' });
await S.addToClass(boss, cls.id, smoke.id, 'student');
const AL = await games.getGameBySlug('arithmetic-lab');
const setId = (await GSETS.save(AL.id, teacher.id, [{ k: 'add', p: [[23, 45]], l: 'guided' }], null, 'arithmetic-lab', { title: 'Smoke test addition' })).id;
const GAME = '<title>Farm Sums</title><style>b{}</style><canvas></canvas><script>let s = 1; BRB.sfx.play("win"); BRB.gameOver({ won: true, score: 3 })</script>';
const farm = await games.createGame(teacher.id, { title: 'Farm Sums' });
await games.addVersion(farm.id, GAME, { notes: 'First version', createdBy: teacher.id, safetyStatus: 'pass' });
agent.registerProvider('cebrowser', {
  async run(ctx) {
    ctx.steps.start('write');
    await ctx.tools.exec('write_game', { html: GAME.replace('let s = 1', 'let s = 8'), notes: 'Eight questions now' });
    ctx.emit('text', { text: 'Done.' });
    return { model: 'cebrowser', tokensIn: 0, tokensOut: 0 };
  },
});
CB.hooks.provider = 'cebrowser';
PT.hooks.run = async () => ({ end: true, kind: 'free', ms: 1200, score: 3, endHow: 'played' });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

/** The stand-in AI: the first call of an answer uses `tool`, the next one answers in words. Every call is kept. */
const sentToAi = [];
function standIn(tool, input, words) {
  CO.hooks.create = async p => {
    sentToAi.push(JSON.stringify(p));
    const afterTool = Array.isArray(p.messages.at(-1).content) && p.messages.at(-1).content.some(c => c.type === 'tool_result');
    const base = { model: p.model, usage: { input_tokens: 5, output_tokens: 5 } };
    return afterTool ? { ...base, stop_reason: 'end_turn', content: [{ type: 'text', text: words }] } : { ...base, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu${sentToAi.length}`, name: tool, input }] };
  };
}

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { CO.hooks.create = null; CB.hooks.provider = null; PT.hooks.run = null; await J.idle(); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
test.beforeEach(() => RL._reset());

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const LAPTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
async function open(p, opts, scheme) {
  const ctx = await browser.newContext({ ...opts, colorScheme: scheme });
  const [name, ...rest] = (await cookieOf(teacher.id)).split('=');
  await ctx.addCookies([{ name, value: rest.join('='), url: BASE }, { name: 'theme', value: scheme, url: BASE }]);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${BASE}${p}`);
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const count = (page, sel) => page.$$eval(sel, els => els.length);
async function send(page, text) {
  if (!(await page.isVisible('#oc-in'))) await page.click('#oc-bubble');
  await page.waitForSelector('#oc-in', { state: 'visible' });
  await page.fill('#oc-in', text);
  await page.click('#oc-send');
}
const noSideScroll = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll');

test('the Lessons page, on a phone and a laptop: an Arithmetic Lab activity\'s problem count, through the card', { skip }, async () => {
  for (const [opts, scheme, tag] of [[PHONE, 'light', 'phone'], [LAPTOP, 'dark', 'laptop']]) {
    await GSETS.save(AL.id, teacher.id, [{ k: 'add', p: [[23, 45]], l: 'guided' }], setId, 'arithmetic-lab');
    standIn('doAction', { action: 'editActivity', params: { activity: 'smoke test addition', problems: 8 } }, 'Check the card, then tap Do it.');
    const { ctx, page, errors } = await open('/build', opts, scheme);
    try {
      await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
      const cards = await count(page, '#oc-log .oc-act');
      await send(page, 'Let\'s change the smoke test addition game to include 8 questions.');
      await page.waitForFunction(n => document.querySelectorAll('#oc-log .oc-act').length > n, cards, { timeout: 20000 });
      const card = page.locator('#oc-log .oc-act').last();
      assert.match(await card.textContent(), /Change “Smoke test addition” \(Arithmetic Lab\)\?/);
      assert.match(await card.textContent(), /Problems: 1 → 8/);
      assert.doesNotMatch(await page.textContent('#oc-log'), /\[student\] test addition|I can.t change/);
      assert.equal((await GSETS.get(AL.id, setId)).items[0].p.length, 1, 'nothing changes before Do it');
      await shot(page, `edit-activity-card-${tag}`);
      await noSideScroll(page);
      const done = await count(page, '#oc-log .oc-change');
      await card.locator('[data-act="actionDo"]').click();
      await page.waitForFunction(() => /Changed “Smoke test addition”\./.test(document.querySelector('#oc-log').textContent), null, { timeout: 15000 });
      await page.waitForFunction(n => document.querySelectorAll('#oc-log .oc-change').length > n, done, { timeout: 15000 });
      const s = await GSETS.get(AL.id, setId);
      assert.equal(s.items[0].p.length, 8, 'the same activity now has 8 problems');
      assert.equal((await GSETS.listMine(AL.id, teacher.id, 'arithmetic-lab')).length, 1, 'never a second activity');
      const links = await page.$$eval('#oc-log a.oc-open', as => as.map(a => a.getAttribute('href')));
      assert.ok(links.includes(`/play/arithmetic-lab?chapter=${setId}`), 'Open');
      assert.ok(links.some(h => h.startsWith(`/teach/assign?id=${AL.id}&opts=`)), 'Assign');
      await shot(page, `edit-activity-done-${tag}`);
      await noSideScroll(page);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
  // (the owner's decision after audit 7b: a title goes to the AI filtered like a message, so as "[student] test addition")
  assert.ok(!sentToAi.some(x => /smoke_teacher|Jamie|Okafor|Smoke test addition/.test(x)), 'no student name, and the title only filtered, to the AI');
});

test('the Classroom home: a game built in the Builder, the confirm card, then the new version', { skip }, async () => {
  standIn('changeGame', { game: 'farm sums' }, 'Check the card.');
  const { ctx, page, errors } = await open('/teach', PHONE, 'light');
  try {
    await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
    const cards = await count(page, '#oc-log [data-act="buildSend"]');
    await send(page, 'Change my farm sums game to have 8 questions');
    await page.waitForFunction(n => document.querySelectorAll('#oc-log [data-act="buildSend"]').length > n, cards, { timeout: 20000 });
    const log = await page.textContent('#oc-log');
    assert.match(log, /Change “Farm Sums”/);
    assert.match(log, /Change my farm sums game to have 8 questions/, 'the teacher\'s own words, as they go to the Builder');
    assert.match(log, /Version 1 stays in Versions\. The change makes version 2\./);
    assert.equal((await games.listVersions(farm.id)).length, 1, 'nothing sent before the tap');
    await shot(page, 'edit-game-confirm-phone');
    await noSideScroll(page);
    await page.locator('#oc-log [data-act="buildSend"]').last().click();
    await page.waitForFunction(() => /Sent to the Builder\./.test(document.querySelector('#oc-log').textContent), null, { timeout: 15000 });
    // The building card turns into the done card (the panel polls the job): version 2, What changed.
    await page.waitForFunction(() => /Eight questions now/.test(document.querySelector('#oc-log').textContent), null, { timeout: 30000 });
    assert.deepEqual((await games.listVersions(farm.id)).map(v => v.number).sort(), [1, 2]);
    await shot(page, 'edit-game-done-phone');
    // A reload keeps the card where it is (the job's card is in the conversation).
    await page.reload();
    // the panel stays open after a reload (or the bubble is there to open it)
    await page.waitForFunction(() => { const b = document.getElementById('oc-bubble'), i = document.getElementById('oc-in'); return (b && !b.hidden && b.offsetParent) || (i && i.offsetParent); }, null, { timeout: 15000 });
    if (!(await page.isVisible('#oc-in'))) await page.click('#oc-bubble');
    await page.waitForFunction(() => /Eight questions now/.test((document.querySelector('#oc-log') || {}).textContent || ''), null, { timeout: 15000 });
    await noSideScroll(page);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
