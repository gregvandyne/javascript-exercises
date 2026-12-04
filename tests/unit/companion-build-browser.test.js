// The Builder in the Oomba chat in a real browser (docs/decisions.md "Builder in the chat (phase 2)"): a teacher asks
// for a game, taps the ask card's choices (one checked), sees the plan card, taps Build it, watches the Builder's real
// steps on the building card and gets the done card with the game's own sandboxed preview. Laptop (1280x800) and a
// 390 px phone, light and dark: no sideways scroll, nothing wider than the panel, no page errors, and in dark mode the
// preview keeps the game's own colours. The chat's AI is a stand-in (services/companion.js hooks.create); the Builder a
// held test provider (builder/agent.js registerProvider). COMPANION_SHOTS=<dir> saves pictures of the four cards.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

process.env.BRB_MOCK_DELAY_MS = '0';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const CB = await import('../../server/services/companion-build.js');
const J = await import('../../server/services/oomba-jobs.js');
const agent = await import('../../server/builder/agent.js');
const autotest = await import('../../server/builder/autotest.js');
const PT = await import('../../server/services/playthrough.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.COMPANION_SHOTS || '';

const boss = await createUser({ username: 'CbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Build Oak' })).school;
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };
let tn = 0;
async function teacherNow() {
  const t = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: `Ms Reyes ${++tn}`, role: 'teacher' })).user.id);
  await TOOLS.givePlan(t.id);
  config.manipulativesUsers = [...(config.manipulativesUsers || []), t.username.toLowerCase()];
  const cls = (await S.createClass(boss, oak.id, { name: '4b math', grade: '4', teacherId: t.id })).class;
  for (const n of ['Ada Lin', 'Ben Cho']) { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); }
  return t;
}

// A small game with its own colours (a light board), so dark mode can be checked to keep them.
const GAME = `<!doctype html><title>Regrouping Race</title><style>
html,body{margin:0;height:100%;background:#FFF6D8;color:#2B2250;font-family:system-ui,sans-serif}
main{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:12px}
h1{margin:0;font-size:9vmin;color:#E2553C}.q{font-size:14vmin;font-weight:900}.row{display:flex;gap:3vmin}
button{font:inherit;font-size:6vmin;padding:2vmin 5vmin;border:0;border-radius:3vmin;background:#3C8DE2;color:#fff}
</style><main><h1>Regrouping Race</h1><div class="q">47 + 38 = ?</div><div class="row"><button>75</button><button>85</button><button>815</button></div></main>
<script>let s = 0; document.querySelectorAll('button').forEach(b => b.onclick = () => { s++; BRB.sfx.play('win'); if (s > 2) BRB.gameOver({ won: true, score: s }); });</script>`;
let held = null;
const deferred = () => { let resolve; const p = new Promise(r => { resolve = r; }); p.resolve = resolve; return p; };
// A repair loop (docs/decisions.md "Builder in the chat: the build card never goes back"): the playtest finds something,
// the Builder fixes it, the fixed version is checked and playtested again; then a follow-up change after the clean pass.
// Each stage waits for the test (repair.go[n]) so the card can be read at it.
let repair = null;
async function repairRun(ctx) {
  const at = async n => { repair.at[n].resolve(); await Promise.race([repair.go[n], new Promise(r => ctx.signal.addEventListener('abort', r, { once: true }))]); };
  ctx.steps.start('think', { n: 1, c: 'start' });
  ctx.steps.start('write');
  await ctx.tools.exec('write_game', { html: GAME, notes: 'First version' });
  ctx.steps.start('autotest', { v: 1 }); ctx.steps.info({ probs: 2 });
  ctx.steps.start('think', { n: 2, c: 'auto', p: 2 }); ctx.steps.start('fix', { via: 'write' });
  await at(0);   // fixing what the playtest found
  await ctx.tools.exec('write_game', { html: GAME.replace('47 + 38', '46 + 38'), notes: 'Fixed the answers' });
  ctx.steps.start('autotest', { v: 1 });
  await at(1);   // testing again (the fixed version was checked by the safety program first)
  ctx.steps.info({ probs: 0 });
  await at(2);   // clean: finishing up
  ctx.steps.start('think', { n: 3, c: 'msg', m: 1 }); ctx.steps.start('edit');
  await ctx.tools.exec('write_game', { html: GAME.replace('47 + 38', '45 + 38'), notes: 'One more change' });
  ctx.steps.start('autotest', { v: 1 });
  await at(3);   // a later change: the card stays at its last row
  ctx.steps.info({ probs: 0 });
  return { model: 'cbshots', tokensIn: 0, tokensOut: 0 };
}
agent.registerProvider('cbshots', {
  async run(ctx) {
    if (repair) return repairRun(ctx);
    ctx.steps.start('think', { n: 1, c: 'start' });
    ctx.steps.start('write');
    if (held) { held.started.resolve(); await Promise.race([held.open, new Promise(r => ctx.signal.addEventListener('abort', r, { once: true }))]); }
    await ctx.tools.exec('write_game', { html: GAME, notes: 'First version' });
    await ctx.tools.autoPlaytest({ playthrough: true });
    return { model: 'cbshots', tokensIn: 0, tokensOut: 0 };
  },
});
const RAW = { shots: [], layout: ['phone-portrait', 'desktop', 'phone-landscape', 'tablet-portrait'].map(key => ({ key, label: key, width: 390, height: 844, problems: [] })), errors: [], events: [] };
let tuN = 0;
const uses = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu_${++tuN}`, name, input }] });

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  CB.hooks.provider = 'cbshots'; autotest.hooks.raw = async () => RAW; PT.hooks.run = async () => ({ end: true, kind: 'free', ms: 900, score: 3 });
  CO.hooks.create = async params => {
    const last = params.messages.at(-1);
    const after = Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result');
    const said = JSON.stringify(params.messages.at(-1));
    const first = /harder/.test(said) ? uses('changeGame', { game: 'last' }) : /Thanks/.test(said) ? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'You are welcome!' }] } : uses('startBuild', { title: 'Regrouping Race', grade: '4', topic: 'regrouping' });
    return { model: params.model, usage: { input_tokens: 1, output_tokens: 1 }, ...(after ? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sure!' }] } : first) };
  };
});
test.after(async () => { CO.hooks.create = null; CB.hooks.provider = null; autotest.hooks.raw = null; PT.hooks.run = null; if (held) held.open.resolve(); if (repair) repair.go.forEach(g => g.resolve()); await J.idle(); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function pageFor(viewport, scheme, teacher) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: scheme });
  const c = await cookieOf(teacher.id);
  await ctx.addCookies([{ name: c.split('=')[0], value: c.split('=').slice(1).join('='), url: BASE }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return null; fs.mkdirSync(SHOTS, { recursive: true }); const p = path.join(SHOTS, `${name}.png`); await page.screenshot({ path: p, fullPage: false }); return p; };
/** The card scrolled into the chat's view (its top at the top of the log, so the whole card shows where it fits). */
const show = (page, sel, block = 'start') => page.evaluate(([s, b]) => { const el = [...document.querySelectorAll(s)].at(-1); if (el) el.scrollIntoView({ block: b }); }, [sel, block]);
const wide = page => page.evaluate(() => {
  const panel = document.querySelector('.oc-panel, .oc-sheet, #oc-panel') || document.body;
  const pr = panel.getBoundingClientRect();
  const over = [...document.querySelectorAll('.ocb-ask, .ocb-plan, .ocb-game, .ocb-opt, .ocb-pv, .oc-acts .btn')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > pr.right + 1 || r.left < pr.left - 1); }).map(el => el.className);
  return { sideways: document.documentElement.scrollWidth > window.innerWidth + 1, over };
});

test('ask, plan, building and done cards on a laptop and a phone, light and dark', { skip, timeout: 240000 }, async () => {
  for (const [vp, tag] of [[{ width: 1280, height: 800 }, '1280x800'], [{ width: 390, height: 844 }, '390x844']]) {
    for (const scheme of ['light', 'dark']) {
      const teacher = await teacherNow();
      const { ctx, page, errors } = await pageFor(vp, scheme, teacher);
      await page.goto(`${BASE}/teach`);
      await page.click('#oc-bubble');
      await page.waitForSelector('#oc-in', { state: 'visible' });
      // 1. ask: what the message did not say, the picked option checked
      await page.fill('#oc-in', 'Make a grade 4 game about regrouping');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.ocb-ask .ocb-opt', { timeout: 15000 });
      assert.equal(await page.locator('.ocb-ask fieldset').count(), 2, 'where and how much help');
      await page.click('.ocb-opt[data-v="use:devices"]');
      await page.waitForSelector('.ocb-opt.on[data-v="use:devices"][aria-checked="true"]');
      await show(page, '.ocb-ask');
      let w = await wide(page); assert.equal(w.sideways, false, `${tag} ${scheme}: no sideways scroll`); assert.deepEqual(w.over, [], 'nothing wider than the panel');
      await shot(page, `ask-${tag}-${scheme}`);
      await page.click('.ocb-opt[data-v="help:hints"]');
      // 2. plan
      await page.click('.ocb-ask [data-act="buildPlan"]');
      await page.waitForSelector('.ocb-plan:not(.done) textarea.ocb-told');
      assert.match(await page.textContent('.ocb-plan:not(.done) .oc-hsub'), /Activity plan · Grade 4 · On their devices · Hints when stuck/);
      assert.match(await page.textContent('.ocb-plan:not(.done) .ocb-uses'), /Uses 1 of today's builds \(\d+ left\)/);
      await show(page, '.ocb-plan:not(.done)');
      w = await wide(page); assert.equal(w.sideways, false); assert.deepEqual(w.over, []);
      await shot(page, `plan-${tag}-${scheme}`);
      if (vp.width < 500) { await show(page, '.ocb-plan:not(.done)', 'end'); await shot(page, `plan-${tag}-${scheme}-end`); }
      // 3. building: the Builder's real steps (held while it writes)
      held = { open: deferred(), started: deferred() };
      await page.click('.ocb-plan:not(.done) [data-act="buildGo"]');
      await held.started;
      await page.waitForSelector('.ocb-game .ocb-s.now', { timeout: 15000 });
      await page.waitForFunction(() => [...document.querySelectorAll('.ocb-game .ocb-s')].map(x => x.className).join(' ').includes('done'), null, { timeout: 15000 });
      const rows = await page.$$eval('.ocb-game .ocb-s', els => els.map(e => e.className.replace('ocb-s ', '')));
      assert.deepEqual(rows, ['done', 'done', 'now', 'todo', 'todo']);
      await show(page, '.ocb-game');
      w = await wide(page); assert.equal(w.sideways, false); assert.deepEqual(w.over, []);
      await shot(page, `building-${tag}-${scheme}`);
      // 4. done: Oomba's words from the real checks, the game's own preview
      held.open.resolve(); held = null;
      await page.waitForSelector('.ocb-done .ocb-pv', { timeout: 30000 });
      const key = await page.getAttribute('.ocb-done .ocb-pv', 'data-ocb-pv');
      await page.waitForSelector(`.ocb-pvl[data-key="${key}"] iframe`, { timeout: 15000 });
      const frame = page.frameLocator(`.ocb-pvl[data-key="${key}"] iframe`);
      await frame.locator('h1').waitFor({ timeout: 15000 });
      assert.equal(await frame.locator('body').evaluate(b => getComputedStyle(b).backgroundColor), 'rgb(255, 246, 216)', 'the game keeps its own colours');
      const box = await page.locator('.ocb-done .ocb-pv').boundingBox();
      assert.ok(Math.abs(box.width / box.height - 1.6) < 0.03, '16:10');
      assert.match(await page.textContent('.ocb-done .ocb-say'), /^I played it on a phone, a tablet, and a laptop and every round worked, and the safety scan passed\. Students only see it when you assign it or host it live\.$/);
      assert.match(await page.textContent('.ocb-done .ocb-line'), /Version 1 · playtested on 3 screen sizes · safety scan passed/);
      await show(page, '.ocb-done');
      await page.waitForTimeout(400);
      w = await wide(page); assert.equal(w.sideways, false); assert.deepEqual(w.over, []);
      await shot(page, `done-${tag}-${scheme}`);
      if (vp.width < 500) { await show(page, '.ocb-done', 'end'); await shot(page, `done-${tag}-${scheme}-end`); }
      assert.deepEqual(errors, [], 'no page errors');
      await ctx.close();
    }
  }
});

/** The frame of one preview place: still the same element, how often it loaded, and whether it sits over its box. */
const frameOf = (page, key) => page.evaluate(k => {
  const f = document.querySelector(`.ocb-pvl[data-key="${CSS.escape(k)}"] iframe`); if (!f) return null;
  const box = document.querySelector(`[data-ocb-pv="${CSS.escape(k)}"]`);
  const a = f.parentElement.getBoundingClientRect(), b = box && box.getBoundingClientRect();
  window.__seen = window.__seen || new Map();
  const same = window.__seen.has(k) ? window.__seen.get(k) === f : null;
  window.__seen.set(k, f);
  return { same, loads: Number(f.dataset.loads), over: !!b && Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2 && Math.abs(a.width - b.width) < 2, hidden: f.parentElement.hidden };
}, key);

test('the preview survives a redraw (a new message, a job ending); version 2 loads fresh', { skip, timeout: 180000 }, async () => {
  const teacher = await teacherNow();
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 800 }, 'light', teacher);
  await page.goto(`${BASE}/teach`);
  await page.click('#oc-bubble');
  await page.waitForSelector('#oc-in', { state: 'visible' });
  await page.fill('#oc-in', 'Make a grade 4 game about regrouping on their own devices with hints when stuck');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.ocb-plan:not(.done) [data-act="buildGo"]', { timeout: 15000 });
  await page.click('.ocb-plan:not(.done) [data-act="buildGo"]');
  await page.waitForSelector('.ocb-done .ocb-pv', { timeout: 30000 });
  const v1 = await page.getAttribute('.ocb-done .ocb-pv', 'data-ocb-pv');
  await page.waitForFunction(k => { const f = document.querySelector(`.ocb-pvl[data-key="${CSS.escape(k)}"] iframe`); return f && Number(f.dataset.loads) >= 1; }, v1, { timeout: 15000 });
  const before = await frameOf(page, v1);
  assert.equal(before.loads, 1); assert.equal(before.over, true, 'the frame sits over its box');
  // A new message: the chat redraws its log; the frame is the same element and did not load again.
  const turns0 = await page.locator('.oc-turn').count();
  await page.fill('#oc-in', 'Thanks!');
  await page.keyboard.press('Enter');
  await page.waitForFunction(n => document.querySelectorAll('.oc-turn').length >= n + 2 && /You are welcome!/.test(document.querySelector('.oc-log').textContent), turns0, { timeout: 15000 });
  await page.waitForTimeout(300);
  let after = await frameOf(page, v1);
  assert.equal(after.same, true, 'the same frame element after the redraw');
  assert.equal(after.loads, 1, 'not loaded again');
  assert.equal(after.over, true, 'still over its box after the redraw');
  // A change by message: version 2 is built (a job runs, polls and ends: more redraws); its preview is a new frame.
  await page.fill('#oc-in', 'Make it harder with numbers up to 999');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.ocb-done .ocb-pv').length >= 2, null, { timeout: 30000 });
  const v2 = await page.$$eval('.ocb-done .ocb-pv', els => els.at(-1).dataset.ocbPv);
  assert.notEqual(v2, v1);
  await page.waitForFunction(k => { const f = document.querySelector(`.ocb-pvl[data-key="${CSS.escape(k)}"] iframe`); return f && Number(f.dataset.loads) >= 1; }, v2, { timeout: 15000 });
  const fresh = await frameOf(page, v2);
  assert.equal(fresh.loads, 1, 'version 2 loads fresh, once');
  after = await frameOf(page, v1);
  assert.equal(after.same, true, 'version 1 is still the same frame'); assert.equal(after.loads, 1, 'and never reloaded');
  // Scrolled away and back: hidden while its box is out of the log, then over it again, never reloaded.
  await page.evaluate(() => { const l = document.querySelector('.oc-log'); l.scrollTop = l.scrollHeight; });
  await page.evaluate(k => document.querySelector(`[data-ocb-pv="${CSS.escape(k)}"]`).scrollIntoView({ block: 'center' }), v1);
  await page.waitForTimeout(200);
  after = await frameOf(page, v1);
  assert.equal(after.over, true); assert.equal(after.loads, 1);
  await page.waitForTimeout(2000);   // a few polling ticks
  assert.equal((await frameOf(page, v1)).loads, 1);
  assert.equal((await frameOf(page, v2)).loads, 1);
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
});

// The preview is a still picture (the owner, 30 Nov 2026: "Tap to play" did work, but the card's preview is too small
// to play in, so it was not intuitive). A tap or click on it does what Play full screen does; the game then takes taps.
// Scrolling the chat over it still scrolls the chat.
test('the preview is a still picture: a tap on it plays the game full screen, a scroll over it scrolls the chat', { skip, timeout: 240000 }, async () => {
  for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const teacher = await teacherNow();
    const { ctx, page, errors } = await pageFor(vp, 'light', teacher);
    await page.goto(`${BASE}/teach`);
    await page.click('#oc-bubble');
    await page.waitForSelector('#oc-in', { state: 'visible' });
    await page.fill('#oc-in', 'Make a grade 4 game about regrouping on their own devices with hints when stuck');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.ocb-plan:not(.done) [data-act="buildGo"]', { timeout: 15000 });
    await page.click('.ocb-plan:not(.done) [data-act="buildGo"]');
    await page.waitForSelector('.ocb-done .ocb-pv', { timeout: 30000 });
    const key = await page.getAttribute('.ocb-done .ocb-pv', 'data-ocb-pv');
    const sel = `.ocb-pvl[data-key="${key}"]`, box = `.ocb-done [data-ocb-pv="${key}"]`;
    const game = page.frameLocator(`${sel} iframe`);
    await game.locator('button').first().waitFor({ timeout: 15000 });
    await show(page, '.ocb-done');
    await page.waitForTimeout(400);
    // a still picture: no pill, a button with a plain label, nothing over it takes the tap
    assert.equal(await page.locator('.ocb-tap').count(), 0, 'no "Tap to play"');
    assert.equal(await page.evaluate(b => document.querySelector(b).tagName, box), 'BUTTON');
    assert.equal(await page.getAttribute(box, 'aria-label'), 'Play Regrouping Race full screen');
    assert.equal(await page.evaluate(b => getComputedStyle(document.querySelector(b)).cursor, box), 'pointer');
    const hit = await page.evaluate(b => { const r = document.querySelector(b).getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return at === document.querySelector(b); }, box);
    assert.equal(hit, true, 'a tap on the picture reaches the card, not the game');
    // the game counts the taps that really reach it: none while it is a picture
    await game.locator('body').evaluate(b => { window.__taps = 0; b.ownerDocument.addEventListener('pointerdown', () => { window.__taps++; }, true); });
    const taps = () => game.locator('body').evaluate(() => window.__taps);
    // a scroll over the picture scrolls the chat
    const top0 = await page.evaluate(() => { const l = document.querySelector('.oc-log'); l.scrollTop = Math.max(0, l.scrollHeight - l.clientHeight - 60); return l.scrollTop; });
    const r0 = await page.locator(box).boundingBox();
    await page.mouse.move(r0.x + r0.width / 2, r0.y + r0.height / 2);
    await page.mouse.wheel(0, -120);
    await page.waitForFunction(t => document.querySelector('.oc-log').scrollTop < t, top0, { timeout: 5000 });
    await show(page, '.ocb-done'); await page.waitForTimeout(300);
    assert.equal(await taps(), 0, 'the picture never played');
    // tap: full screen (or over the whole window where a page cannot ask for full screen)
    const r = await page.locator(box).boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await page.waitForFunction(s => { const w = document.querySelector(s); return document.fullscreenElement === w || w.classList.contains('fill'); }, sel, { timeout: 5000 });
    const state = await page.evaluate(s => { const w = document.querySelector(s); const b = w.getBoundingClientRect(); return { full: document.fullscreenElement === w, fill: w.classList.contains('fill'), w: b.width, h: b.height, focus: document.activeElement === w.querySelector('iframe') }; }, sel);
    assert.ok(state.w >= vp.width - 1 && state.h >= vp.height - 1, `the game fills the screen ${JSON.stringify(state)}`);
    assert.equal(state.focus, true, 'the game has the keys');
    // the frame itself fills the screen, unscaled, and the game has laid out again at that size before its button is read
    // (reading it mid-change sometimes clicked where the button had been)
    await page.waitForFunction(s => { const f = document.querySelector(`${s} iframe`).getBoundingClientRect(); return f.width >= innerWidth - 1 && f.height >= innerHeight - 1; }, sel, { timeout: 5000 });
    let g = null;
    for (let i = 0; i < 20; i++) { const b = await game.locator('button').first().boundingBox(); if (g && b && JSON.stringify(b) === JSON.stringify(g)) break; g = b; await page.waitForTimeout(100); }
    await page.mouse.click(g.x + g.width / 2, g.y + g.height / 2);
    assert.equal(await taps(), 1, 'the game started: a tap on its own button reaches it');
    if (state.full) await page.evaluate(() => document.exitFullscreen()); else await page.click(`${sel} .ocb-close`);
    await page.waitForFunction(s => !document.fullscreenElement && !document.querySelector(s).classList.contains('fill'), sel);
    // back in the card: a still picture again, and the Play full screen button does the same
    await page.waitForFunction(s => document.querySelector(`${s} iframe`).getAttribute('tabindex') === '-1', sel, { timeout: 5000 });
    assert.match(await page.textContent('.ocb-done [data-act="buildPlay"].btn'), /Play full screen/);
    assert.match(await page.textContent('.ocb-done .oc-acts'), /Open in Studio/);
    assert.deepEqual(errors, [], 'no page errors');
    await ctx.close();
  }
});

/** The building card's rows as "done done now+ todo todo" (+: the row has its second line), read in the page. */
const rowsIn = () => window.__rowsIn();
test('the build card never goes back through a repair loop: Playtesting stays current with a calm note', { skip, timeout: 180000 }, async () => {
  const teacher = await teacherNow();
  const { ctx, page, errors } = await pageFor({ width: 390, height: 844 }, 'light', teacher);
  await page.goto(`${BASE}/teach`);
  await page.click('#oc-bubble');
  await page.waitForSelector('#oc-in', { state: 'visible' });
  await page.fill('#oc-in', 'Make a grade 4 game about regrouping on their own devices with hints when stuck');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.ocb-plan:not(.done) [data-act="buildGo"]', { timeout: 15000 });
  repair = { at: [0, 1, 2, 3].map(deferred), go: [0, 1, 2, 3].map(deferred) };
  // Every drawing of the card, recorded in the page: the rows' states, the note and the bar.
  await page.evaluate(() => {
    const rows = window.__rowsIn = () => [...document.querySelectorAll('.ocb-game[data-ocb-job] .ocb-s')].map(li => `${li.classList.contains('done') ? 'done' : li.classList.contains('now') ? 'now' : 'todo'}${li.querySelector('.ocb-snote') ? '+' : ''}`).join(' ');
    window.__cards = [];
    const read = () => {
      const card = document.querySelector('.ocb-game[data-ocb-job]'); if (!card) return;
      const s = `${rows()}|${card.querySelector('.ocb-bar').getAttribute('aria-valuenow')}`;
      if (window.__cards.at(-1) !== s) window.__cards.push(s);
    };
    new MutationObserver(read).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  await page.click('.ocb-plan:not(.done) [data-act="buildGo"]');
  const until = want => page.waitForFunction(w => window.__rowsIn() === w, want, { timeout: 15000 });
  const FIX = 'done done done now+ todo';
  await repair.at[0]; await until(FIX);
  assert.equal(await page.textContent('.ocb-game[data-ocb-job] .ocb-s.now .ocb-snote'), 'Fixing something the playtest found, then testing again');
  assert.match(await page.textContent('.ocb-game[data-ocb-job] .ocb-s.now'), /Playtesting on a phone, a tablet and a laptop/);
  const w = await wide(page); assert.equal(w.sideways, false); assert.deepEqual(w.over, []);
  await shot(page, 'building-repair-390x844-light');
  repair.go[0].resolve();
  await repair.at[1]; await page.waitForTimeout(1800);
  assert.equal(await page.evaluate(rowsIn), FIX, 'testing again: still Playtesting, never Safety scan');
  repair.go[1].resolve();
  await repair.at[2]; await until('done done done done now');
  repair.go[2].resolve();
  await repair.at[3]; await page.waitForTimeout(1800);
  assert.equal(await page.evaluate(rowsIn), 'done done done done now', 'a later change keeps the last row current');
  repair.go[3].resolve(); repair = null;
  await page.waitForSelector('.ocb-done .ocb-pv', { timeout: 30000 });
  const seen = await page.evaluate(() => window.__cards);
  const RANK = { todo: 0, now: 1, done: 2 };
  const ranks = s => s.split('|')[0].split(' ').map(x => RANK[x.replace('+', '')]);
  for (let n = 1; n < seen.length; n++) {
    const a = ranks(seen[n - 1]), b = ranks(seen[n]);
    a.forEach((x, i) => assert.ok(b[i] >= x, `row ${i} went back: ${seen[n - 1]} -> ${seen[n]}`));
    assert.ok(Number(seen[n].split('|')[1]) >= Number(seen[n - 1].split('|')[1]), `the bar shrank: ${seen[n - 1]} -> ${seen[n]}`);
  }
  assert.ok(seen.some(s => s.startsWith(FIX)), 'the note was drawn');
  assert.ok(seen.some(s => s.startsWith('done done done done now')), 'the last row was current');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
});

// The done card's buttons (the owner, 30 Nov 2026: "Open big" wrapped alone onto a second row): Play full screen across
// the card, the others in an even grid with no button alone on a row, every one at least 44px tall, nothing cut off,
// at a 360px chat and a 560px chat. COMPANION_SHOTS=<dir> saves the two cards.
test('the done card\'s buttons: Play full screen across the card, the rest in an even grid at 360px and 560px chats', { skip, timeout: 240000 }, async () => {
  for (const [vp, chatW] of [[{ width: 360, height: 780 }, 360], [{ width: 1280, height: 860 }, 560]]) {
    const teacher = await teacherNow();
    const { ctx, page, errors } = await pageFor(vp, 'light', teacher);
    await page.goto(`${BASE}/teach`);
    if (vp.width > 900) await page.addStyleTag({ content: `:root{--oc-w:${chatW}px !important}` });
    await page.click('#oc-bubble');
    await page.waitForSelector('#oc-in', { state: 'visible' });
    await page.fill('#oc-in', 'Make a grade 4 game about regrouping on their own devices with hints when stuck');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.ocb-plan:not(.done) [data-act="buildGo"]', { timeout: 15000 });
    await page.click('.ocb-plan:not(.done) [data-act="buildGo"]');
    await page.waitForSelector('.ocb-done .ocb-acts', { timeout: 30000 });
    const panelW = await page.evaluate(() => Math.round(document.querySelector('.oc').getBoundingClientRect().width));
    assert.ok(Math.abs(panelW - chatW) <= 2, `the chat is ${chatW}px wide (${panelW})`);
    const key = await page.getAttribute('.ocb-done .ocb-pv', 'data-ocb-pv');
    await page.frameLocator(`.ocb-pvl[data-key="${key}"] iframe`).locator('h1').waitFor({ timeout: 15000 });
    await show(page, '.ocb-done', 'end');
    await page.waitForTimeout(400);
    const L = await page.evaluate(() => {
      const acts = document.querySelector('.ocb-done .ocb-acts'), a = acts.getBoundingClientRect();
      const main = acts.querySelector('.ocb-main').getBoundingClientRect();
      const btns = [...acts.querySelectorAll('.ocb-more > .btn')].map(b => { const r = b.getBoundingClientRect(); return { t: (b.querySelector('.ocb-lg') || b).textContent.trim(), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), cut: b.scrollWidth > b.clientWidth + 1 }; });
      const rows = {}; for (const b of btns) (rows[b.top] = rows[b.top] || []).push(b.t);
      return { actsW: Math.round(a.width), mainW: Math.round(main.width), mainH: Math.round(main.height), mainText: acts.querySelector('.ocb-main').textContent.trim(), btns, rows: Object.values(rows) };
    });
    assert.match(L.mainText, /Play full screen/);
    assert.ok(L.mainW >= L.actsW - 1, 'Play full screen is as wide as the card');
    assert.ok(L.mainH >= 44);
    assert.deepEqual(L.btns.map(b => b.t.replace(/^\W+/u, '')).filter(t => t !== 'Start a live activity'), ['Change', 'Assign', 'Open in Hub', 'Open in Studio'], 'Open in Hub in the grid (Host live is among its choices where the game can be live)');
    for (const b of L.btns) { assert.ok(b.h >= 44, `${b.t}: 44px tall`); assert.equal(b.cut, false, `${b.t}: not cut off`); }
    assert.ok(L.rows.every(r => r.length > 1) || L.btns.length === 1, `no button alone on a row: ${JSON.stringify(L.rows)}`);
    assert.equal(new Set(L.btns.map(b => b.w)).size, 1, 'equal widths');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'no sideways scroll');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `done-card-chat${chatW}.png`) }); }
    assert.deepEqual(errors, [], 'no page errors');
    await ctx.close();
  }
});

// docs/decisions.md "Builder in the chat: the plan card says what it sends": the audit's flow ("A quiz game on devices"
// -> "On their own" -> reload -> "Show me the plan" -> "Build it") at a 360px chat. The pick survives a reload (kept on
// the card's turn on the server) with Show me the plan ready; the plan card says the topic, grade, where and help it
// sends; the done card's Open in Studio stays on one line ("Studio" in a narrow tile, the full name for a screen
// reader), in English and in the longest translations (German, Russian, French).
const studioBtn = page => page.evaluate(() => {
  const b = document.querySelector('.ocb-done .ocb-studio'); if (!b) return null;
  const lbl = b.querySelector('.ocb-lbl'), sh = b.querySelector('.ocb-sh'), lg = b.querySelector('.ocb-lg');
  const shown = getComputedStyle(sh).display !== 'none' ? sh : lg;
  const lh = parseFloat(getComputedStyle(shown).lineHeight) || 18;
  return { w: Math.round(b.getBoundingClientRect().width), lines: shown.getClientRects().length, h: Math.round(shown.getBoundingClientRect().height), lh, visible: shown.textContent.trim(), full: lg.textContent.trim(), cut: b.scrollWidth > b.clientWidth + 1, href: b.getAttribute('href'), lbl: !!lbl };
});
test('a pick survives a reload; the plan says what it sends; Open in Studio stays on one line at a 360px chat', { skip, timeout: 300000 }, async () => {
  const teacher = await teacherNow();
  const { ctx, page, errors } = await pageFor({ width: 360, height: 780 }, 'light', teacher);
  await page.goto(`${BASE}/teach`);
  await page.click('#oc-bubble');
  await page.waitForSelector('#oc-in', { state: 'visible' });
  await page.fill('#oc-in', 'A quiz game on devices');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.ocb-ask .ocb-opt', { timeout: 15000 });
  assert.equal(await page.locator('.ocb-ask fieldset').count(), 1, 'only how much help: what and where were in the words');
  assert.match(await page.locator('.oc-turn').filter({ has: page.locator('.ocb-ask') }).last().textContent(), /One quick tap and I'll show you a plan/);
  assert.equal(await page.getAttribute('.ocb-ask [data-act="buildPlan"]', 'aria-disabled'), 'true');
  const saved = page.waitForResponse(r => r.url().endsWith('/api/companion/build/act') && r.request().method() === 'POST');
  await page.click('.ocb-opt[data-v="help:own"]');
  assert.equal((await saved).status(), 200, 'the pick is kept on the server');
  // reload: the pick is still checked, and Show me the plan is ready
  await page.reload();
  await page.click('#oc-bubble').catch(() => {});
  await page.waitForSelector('.ocb-ask .ocb-opt.on[data-v="help:own"][aria-checked="true"]', { timeout: 15000 });
  assert.equal(await page.getAttribute('.ocb-ask [data-act="buildPlan"]', 'aria-disabled'), null, 'Show me the plan is ready');
  await page.click('.ocb-ask [data-act="buildPlan"]');
  await page.waitForSelector('.ocb-plan:not(.done) .ocb-sends', { timeout: 15000 });
  const sends = await page.$$eval('.ocb-plan:not(.done) .ocb-sends li', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(sends, ['Topic: regrouping', 'Grade 4', 'Where: On their devices', 'Help: On their own']);
  assert.equal(await page.inputValue('.ocb-plan:not(.done) textarea.ocb-told'), 'A quiz game on devices');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'no sideways scroll');
  await page.click('.ocb-plan:not(.done) [data-act="buildGo"]');
  await page.waitForSelector('.ocb-done .ocb-studio', { timeout: 30000 });
  await page.waitForSelector('.ocb-plan.done .ocb-sends');
  assert.deepEqual(await page.$$eval('.ocb-plan.done .ocb-sends li', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim())), sends, 'the sent plan card keeps it');
  await show(page, '.ocb-done', 'end');
  await page.waitForTimeout(300);
  const panelW = await page.evaluate(() => Math.round(document.querySelector('.oc').getBoundingClientRect().width));
  assert.ok(Math.abs(panelW - 360) <= 2, `a 360px chat (${panelW})`);
  const b = await studioBtn(page);
  assert.ok(b.w < 150, `a narrow tile (${b.w}px)`);
  assert.equal(b.visible, 'Studio', 'the short label');
  assert.equal(b.lines, 1, 'one line'); assert.ok(b.h <= b.lh * 1.3, `one line high (${b.h} for ${b.lh})`); assert.equal(b.cut, false);
  assert.match(b.href, /^\/studio\//);
  // the button's name is still the full "Open in Studio"
  assert.equal(await page.getByRole('link', { name: 'Open in Studio' }).count(), 1);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'done-card-chat360-studio.png') }); }
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
  // the longest translations, at the same 360px chat
  for (const [lang, short] of [['de', 'Studio'], ['ru', 'Студия'], ['fr', 'Studio']]) {
    const t2 = await teacherNow();
    const o = await pageFor({ width: 360, height: 780 }, 'light', t2);
    await o.ctx.addCookies([{ name: 'lang', value: lang, url: BASE }]);
    await o.page.goto(`${BASE}/teach`);
    await o.page.click('#oc-bubble');
    await o.page.waitForSelector('#oc-in', { state: 'visible' });
    await o.page.fill('#oc-in', 'Make a grade 4 game about regrouping on their own devices with hints when stuck');
    await o.page.keyboard.press('Enter');
    await o.page.waitForSelector('.ocb-plan:not(.done) [data-act="buildGo"]', { timeout: 15000 });
    await o.page.click('.ocb-plan:not(.done) [data-act="buildGo"]');
    await o.page.waitForSelector('.ocb-done .ocb-studio', { timeout: 30000 });
    await show(o.page, '.ocb-done', 'end');
    await o.page.waitForTimeout(300);
    const c = await studioBtn(o.page);
    assert.equal(c.visible, short, `${lang}: the short label`);
    assert.equal(c.lines, 1, `${lang}: one line`); assert.ok(c.h <= c.lh * 1.3, `${lang}: one line high`); assert.equal(c.cut, false);
    const others = await o.page.$$eval('.ocb-done .ocb-more > .btn', els => els.map(e => Math.round(e.getBoundingClientRect().height)));
    assert.equal(new Set(others).size, 1, `${lang}: the tiles stay one height`);
    assert.deepEqual(o.errors, [], `${lang}: no page errors`);
    await o.ctx.close();
  }
});
