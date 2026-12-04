// Manipulatives and Figures AI in the Oomba chat, in a real browser (docs/decisions.md "Manipulatives and Figures AI in
// the chat (29 Nov)"; services/companion-tools.js). The REAL chat path: the teacher types in the docked chat, taps the ask
// card's picks, sees the plan, presses Make it, watches the job's steps (and reloads mid-job: the card picks up again),
// gets the done card with the preview, opens the board or the worksheet, and assigns it (the confirm card's Do it). Also
// a change made from another page, with the "several fit" pick card. The chat's AI and the tools' drafters are
// stand-ins (companion.js, manipulatives.js and figures.js hooks.create). Phone (390 px) light, laptop (1280) dark and
// Hebrew (RTL): no sideways scroll, nothing wider than the panel, no page errors. Polls real conditions only; counts the
// cards before acting (the chat keeps earlier cards). COMPANION_SHOTS=<dir> saves 2x pictures of every card.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const J = await import('../../server/services/oomba-jobs.js');
const M = await import('../../server/services/manipulatives.js');
const F = await import('../../server/services/figures.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.COMPANION_SHOTS || '';

const boss = await createUser({ username: 'CtBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Tools Oak' })).school;
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };
let tn = 0;
async function teacherNow() {
  const t = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: `Ms Rivera ${++tn}`, role: 'teacher' })).user.id);
  await TOOLS.givePlan(t.id);
  const cls = (await S.createClass(boss, oak.id, { name: '4b math', grade: '4', teacherId: t.id })).class;
  for (const n of ['Ada Lin', 'Ben Cho']) { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); }
  return { t, cls };
}
const text = t => ({ model: 'x', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: t }] });
let gate = null;
const deferred = () => { let resolve; const p = new Promise(r => { resolve = r; }); p.resolve = resolve; return p; };
let tuN = 0;
const uses = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu_${++tuN}`, name, input }] });

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  // The chat's AI: decides which card (as the real one does from the teacher's words); after a tool, a short reply.
  // Since #765 the app's own earlier turns reach the AI as notes in the user role, joined to the new message ("Change
  // the words if you like", "the app made the change"), so it decides from the teacher's newest words: the last line.
  CO.hooks.create = async params => {
    const last = params.messages.at(-1);
    const after = Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result');
    const said = typeof last.content === 'string' ? last.content.split('\n').at(-1) : JSON.stringify(last);
    const first = /change|add \d/i.test(said) ? uses('changeItem', { kind: /worksheet/i.test(said) ? 'sheet' : 'board', item: /place value/i.test(said) ? 'place value' : 'area' })
      : /worksheet|test/i.test(said) ? uses('makeWorksheet', {}) : uses('makeBoard', {});
    return { model: params.model, usage: { input_tokens: 1, output_tokens: 1 }, ...(after ? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sure!' }] } : first) };
  };
  // The drafters: a board of base-ten blocks, a worksheet of rectangles (held while a test wants to look at progress).
  M.hooks.create = async params => { if (gate) { gate.started.resolve(); await gate.open; } const n = +((/Make (\d+) practice items/.exec(params.messages[0].content) || [])[1] || 6); return text(JSON.stringify({ title: 'Place value to 100', steps: ['Write the number the blocks show.'], items: Array.from({ length: n }, (_, i) => ({ box: 'answer', value: 23 + i * 11 })) })); };
  F.hooks.create = async () => { if (gate) { gate.started.resolve(); await gate.open; } return text(JSON.stringify({ title: 'Area of rectangles', items: [[6, 4], [9, 3], [5, 2]].map(([a, b]) => ({ kind: 'rectangle', question: `What is the area of a ${a} by ${b} rectangle?`, data: JSON.stringify({ AB: a, BC: b, unit: 'cm' }), answerType: 'number', answerKey: 'area', choices: [], correct: 0 })) })); };
});
test.afterEach(() => { if (gate) { gate.open.resolve(); gate = null; } });
test.after(async () => { CO.hooks.create = null; M.hooks.create = null; F.hooks.create = null; if (gate) gate.open.resolve(); await J.idle(); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function pageFor(viewport, scheme, teacher, lang = '') {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: scheme });
  const c = await cookieOf(teacher.id);
  await ctx.addCookies([{ name: c.split('=')[0], value: c.split('=').slice(1).join('='), url: BASE }, ...(lang ? [{ name: 'lang', value: lang, url: BASE }] : [])]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const show = (page, sel) => page.evaluate(s => { const el = [...document.querySelectorAll(s)].at(-1); if (el) el.scrollIntoView({ block: 'start' }); }, sel);
const wide = page => page.evaluate(() => {
  const panel = document.getElementById('oc') || document.body;
  const pr = panel.getBoundingClientRect();
  const over = [...document.querySelectorAll('.mk-ask, .mk-plan, .mk-job, .mk-chip, .mk-pv, .ocb-opt, .oc-acts .btn')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > pr.right + 1 || r.left < pr.left - 1); }).map(el => el.className);
  return { sideways: document.documentElement.scrollWidth > window.innerWidth + 1, over };
});
const fits = async (page, what) => { const w = await wide(page); assert.equal(w.sideways, false, `${what}: no sideways scroll`); assert.deepEqual(w.over, [], `${what}: nothing wider than the panel`); };
const count = (page, sel) => page.locator(sel).count();
/** Waits until there are more of these than before (the chat keeps earlier cards: count first, then act). */
const more = (page, sel, n, timeout = 20000) => page.waitForFunction(([s, k]) => document.querySelectorAll(s).length > k, [sel, n], { timeout });
async function ask(page, words) {
  await page.waitForSelector('#oc-in', { state: 'visible' });
  await page.fill('#oc-in', words);
  await page.keyboard.press('Enter');
}
const openChat = async page => { if (!(await page.locator('#oc-in').isVisible())) await page.click('#oc-bubble'); await page.waitForSelector('#oc-in', { state: 'visible' }); };

/** Make a board or a worksheet in the chat, card by card; pictures of each. -> the done card's item id. */
async function makeOne(page, kind, tag, { words, picks, reload = false }) {
  const asks = await count(page, '.mk-ask:not(.done)'), plans = await count(page, '.mk-plan:not(.done)'), dones = await count(page, '.mk-done');
  await ask(page, words);
  await more(page, '.mk-ask', asks);
  await show(page, '.mk-ask'); await fits(page, `${tag} ask`); await shot(page, `${kind}-ask-${tag}`);
  for (const [k, v] of picks) {
    if (k === 'grade' || k === 'tool') await page.locator('.mk-ask:not(.done)').last().locator(`select[data-mk-q="${k}"]`).selectOption(v);
    else if (k === 'topic') await page.locator('.mk-ask:not(.done)').last().locator('input[data-mk-q="topic"]').fill(v);
    else { await page.locator('.mk-ask:not(.done)').last().locator(`[data-v="${k}:${v}"]`).click(); await page.waitForSelector(`.mk-ask:not(.done) .mk-chip.on[data-v="${k}:${v}"]`); }
  }
  await page.locator('.mk-ask:not(.done) [data-act="mkPlan"]').last().click();
  await more(page, '.mk-plan:not(.done)', plans);
  const plan = page.locator('.mk-plan:not(.done)').last();
  await show(page, '.mk-plan:not(.done)'); await fits(page, `${tag} plan`); await shot(page, `${kind}-plan-${tag}`);
  gate = { open: deferred(), started: deferred() };
  await plan.locator('[data-act="mkGo"]').click();
  await gate.started;
  await page.waitForSelector('.mk-job[aria-busy="true"] .ocb-s.now', { timeout: 20000 });
  await page.waitForFunction(() => /\d:\d\d/.test((document.querySelector('.mk-job[aria-busy="true"] .ocb-usually') || {}).textContent || ''), null, { timeout: 20000 });
  const rows = await page.$$eval('.mk-job[aria-busy="true"] .ocb-s', els => els.map(e => e.className.replace('ocb-s ', '')));
  assert.deepEqual(rows, ['done', 'now', 'todo', 'todo'], 'checked for safety, now drafting');
  await show(page, '.mk-job[aria-busy="true"]'); await fits(page, `${tag} progress`); await shot(page, `${kind}-progress-${tag}`);
  if (reload) {
    // Leave and come back mid-job: the card picks up again with its real steps.
    await page.reload();
    await openChat(page);
    await page.waitForSelector('.mk-job[aria-busy="true"] .ocb-s.now', { timeout: 20000 });
    await page.waitForFunction(() => [...document.querySelectorAll('.mk-job[aria-busy="true"] .ocb-s')].map(e => e.className).join(' ').includes('done'), null, { timeout: 20000 });
  }
  gate.open.resolve(); gate = null;
  await more(page, '.mk-done', dones, 30000);
  await page.waitForFunction(() => { const d = [...document.querySelectorAll('.mk-done')].at(-1); return !!(d && d.querySelector('.mk-pv[data-mk-shown]')); }, null, { timeout: 20000 });
  await show(page, '.mk-done'); await fits(page, `${tag} done`); await shot(page, `${kind}-done-${tag}`);
  return page.locator('.mk-done').last();
}

test('make a board and a worksheet in the chat, then open and assign them: phone light, laptop dark, and RTL', { skip, timeout: 300000 }, async () => {
  for (const [vp, scheme, tag, lang] of [[{ width: 390, height: 844 }, 'light', 'phone-light', ''], [{ width: 1280, height: 800 }, 'dark', 'desktop-dark', ''], [{ width: 390, height: 844 }, 'light', 'phone-he', 'he']]) {
    const { t, cls } = await teacherNow();
    const { ctx, page, errors } = await pageFor(vp, scheme, t, lang);
    await page.goto(`${BASE}/teach`);
    await openChat(page);
    if (lang === 'he') assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
    // A board: the words say the tool and the grade; the card asks the rest.
    let done = await makeOne(page, 'board', tag, { words: 'Make a place value board for grade 2', picks: [['count', '4']], reload: tag === 'phone-light' });
    if (!lang) assert.match(await done.locator('.ocb-say').textContent(), /I made 4 practice tasks on Base Ten Blocks \(version 1\)/);
    assert.equal(await done.locator('.mk-bi').count(), 4, 'the preview: its four tasks');
    assert.equal(await done.locator('.mk-bi .mk-key').count(), 4, 'each with its answer key');
    // Assign: one class, so the confirm card at once; only Do it assigns.
    const acts = await count(page, '.oc-act [data-act="actionDo"]');
    await done.locator('[data-act="mkAssign"]').click();
    await more(page, '.oc-act [data-act="actionDo"]', acts);
    const before = (await qa.get('SELECT COUNT(*) n FROM class_lessons WHERE class_id=?', cls.id)).n;
    await show(page, '.oc-act'); await fits(page, `${tag} assign`); await shot(page, `board-assign-${tag}`);
    await page.locator('.oc-act [data-act="actionDo"]').last().click();
    await page.waitForFunction(() => document.querySelectorAll('.oc-act [data-act="actionDo"]').length === 0 || [...document.querySelectorAll('.oc-act')].at(-1).classList.contains('done'), null, { timeout: 20000 }).catch(() => {});
    await new Promise(async r => { const t0 = Date.now(); const tick = async () => ((await qa.get('SELECT COUNT(*) n FROM class_lessons WHERE class_id=?', cls.id)).n > before || Date.now() - t0 > 15000 ? r() : setTimeout(tick, 50)); await tick(); });
    assert.equal((await qa.get('SELECT COUNT(*) n FROM class_lessons WHERE class_id=?', cls.id)).n, before + 1, 'assigned to the class on Do it');
    // A worksheet: asked the grade, how many and the units.
    done = await makeOne(page, 'sheet', tag, { words: 'a worksheet on area of rectangles', picks: [['grade', '4'], ['count', '4'], ['units', 'cm']] });
    assert.equal(await done.locator('.mk-sq').count(), 3, 'the preview: its questions with figures');
    assert.equal(await done.locator('.mk-sq .mk-key').count(), 3, 'each with an answer key');
    const sheetHref = await done.locator('[data-mk-open]').getAttribute('href');
    const acts2 = await count(page, '.oc-act [data-act="actionDo"]');
    await done.locator('[data-act="mkAssign"]').click();
    await more(page, '.oc-act [data-act="actionDo"]', acts2);
    const b2 = (await qa.get('SELECT COUNT(*) n FROM class_lessons WHERE class_id=?', cls.id)).n;
    await page.locator('.oc-act [data-act="actionDo"]').last().click();
    await new Promise(async r => { const t0 = Date.now(); const tick = async () => ((await qa.get('SELECT COUNT(*) n FROM class_lessons WHERE class_id=?', cls.id)).n > b2 || Date.now() - t0 > 15000 ? r() : setTimeout(tick, 50)); await tick(); });
    assert.equal((await qa.get('SELECT COUNT(*) n FROM class_lessons WHERE class_id=?', cls.id)).n, b2 + 1, 'the worksheet assigned too');
    // Open them: the board on its page with its tasks; the worksheet with its questions.
    const board = (await M.listRecent(t))[0];
    await page.goto(`${BASE}/manipulatives#board/${board.id}`);
    await page.waitForFunction(() => document.querySelectorAll('[data-k="answer"], .mp-ans, .mp-obj').length > 0, null, { timeout: 20000 });
    await page.goto(BASE + sheetHref);
    await page.waitForFunction(() => /What is the area/.test(document.body.textContent), null, { timeout: 20000 });
    assert.equal((await F.itemsOf((await F.listWorksheets(t))[0].id)).length, 3);
    assert.deepEqual(errors, [], `${tag}: no page errors`);
    await ctx.close();
  }
});

test('a change from another page: the pick card when several fit, then a new version of the same board, with Undo', { skip, timeout: 180000 }, async () => {
  const { t } = await teacherNow();
  await M.addRecent(t, 'base-ten-blocks', 'Place value warm-up', JSON.stringify({ v: 2, objects: [] }));
  await M.addRecent(t, 'place-value-disks', 'Place value disks', JSON.stringify({ v: 2, objects: [] }));
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 800 }, 'light', t);
  await page.goto(`${BASE}/figures`);
  await openChat(page);
  const picks = await count(page, '.ocb-opt[data-act="mkItem"]');
  await ask(page, 'Add 3 more tasks to my place value board');
  await more(page, '.ocb-opt[data-act="mkItem"]', picks);
  assert.equal(await page.locator('.ocb-opt[data-act="mkItem"]').count(), 2, 'both fit: the teacher picks');
  await shot(page, 'change-pick-desktop');
  const plans = await count(page, '.mk-plan:not(.done)');
  await page.locator('.ocb-opt[data-act="mkItem"]', { hasText: 'Place value warm-up' }).click();
  await more(page, '.mk-plan:not(.done)', plans);
  assert.match(await page.locator('.mk-plan:not(.done)').last().textContent(), /It becomes version 2\. Undo brings back version 1\./);
  const dones = await count(page, '.mk-done');
  await page.locator('.mk-plan:not(.done) [data-act="mkGo"]').last().click();
  await more(page, '.mk-done', dones, 30000);
  const done = page.locator('.mk-done').last();
  assert.match(await done.locator('.ocb-line').textContent(), /Version 2/);
  assert.equal((await M.listRecent(t)).length, 2, 'the same board changed, no new one');
  const st = (await M.listRecent(t)).find(b => b.title !== 'Place value disks');
  assert.ok(JSON.parse((await M.ownBoard(t, st.id)).state).objects.length > 0, 'the change landed on that board');
  await done.locator('[data-act="mkUndo"]').click();
  await page.waitForSelector('.mk-undone', { timeout: 20000 });
  assert.equal(JSON.parse((await M.ownBoard(t, st.id)).state).objects.length, 0, 'Undo brings version 1 back');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the tool pages\' AI buttons open the chat with the card: the board\'s Draft with AI, Figures\' Describe what you need', { skip, timeout: 120000 }, async () => {
  const { t } = await teacherNow();
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 800 }, 'light', t);
  await page.goto(`${BASE}/manipulatives#clock`);
  await page.waitForSelector('[data-tool="draft"]', { timeout: 20000 });
  await page.click('[data-tool="draft"]');
  await page.waitForSelector('.mk-ask select[data-mk-q="grade"]', { timeout: 20000 });
  assert.doesNotMatch(await page.locator('.mk-ask').last().textContent(), /Which tool/, 'the page said the tool');
  await page.goto(`${BASE}/figures`);
  await page.fill('#fgd-in', 'grade 5 area of rectangles, 6 questions');
  const n0 = await count(page, '.mk-ask');
  await page.click('#fgd-go');
  await more(page, '.mk-ask', n0);
  assert.equal((await F.listWorksheets(t)).length, 0, 'nothing made before Make it');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// The staging recheck: a done card whose board or worksheet was deleted since kept asking for it (GET
// /api/companion/tools/item/<kind>/<id>, 404) every poll. Now the first 404 is the last: the card says it was deleted, its
// buttons off. Any other failure is asked again later, each time twice as long, never every 1.5 s.
test('a done card whose board or worksheet was deleted: one 404, then "This was deleted." and no more asking; other errors back off', { skip, timeout: 240000 }, async () => {
  const { t } = await teacherNow();
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 800 }, 'light', t);
  await page.goto(`${BASE}/teach`);
  await openChat(page);
  await makeOne(page, 'board', 'gone', { words: 'Make a place value board for grade 2', picks: [['count', '4']] });
  await makeOne(page, 'sheet', 'gone', { words: 'a worksheet on area of rectangles', picks: [['grade', '4'], ['count', '4'], ['units', 'cm']] });
  const board = (await M.listRecent(t))[0], sheet = (await F.listWorksheets(t))[0];
  assert.ok((await M.deleteBoard(t, board.id)).ok && (await F.deleteWorksheet(t, sheet.id)).ok);
  const asked = { board: 0, sheet: 0 };
  page.on('request', r => { const m = /\/api\/companion\/tools\/item\/(board|sheet)\/([^/?]+)/.exec(r.url()); if (m && (m[2] === board.id || m[2] === sheet.id)) asked[m[1]]++; });
  await page.reload();
  await openChat(page);
  await page.waitForFunction(() => document.querySelectorAll('.mk-gone').length === 2, null, { timeout: 20000 });
  await page.waitForTimeout(8000);   // (about 5 polls)
  assert.deepEqual(asked, { board: 1, sheet: 1 }, 'each asked once, never again after its 404');
  for (const [kind, id] of [['board', board.id], ['sheet', sheet.id]]) {
    const card = page.locator(`.mk-gone[data-mk-gone="${kind}:${id}"]`);
    assert.match(await card.textContent(), /This was deleted\./);
    assert.equal(await card.locator('[data-mk-open], a[href]').count(), 0, `${kind}: no Open link`);
    const btns = await card.locator('button').evaluateAll(bs => bs.map(b => b.disabled));
    assert.ok(btns.length >= 4 && btns.every(Boolean), `${kind}: its buttons all off (${btns})`);
    assert.equal(await card.locator('.mk-pv-wait').count(), 0, `${kind}: no preview waiting forever`);
  }
  await show(page, '.mk-gone'); await shot(page, 'deleted-cards');
  // another failure (the server busy): asked again later, each time later still, not every tick
  await makeOne(page, 'sheet', 'busy', { words: 'a worksheet on area of rectangles', picks: [['grade', '4'], ['count', '4'], ['units', 'cm']] });
  const busy = (await F.listWorksheets(t))[0];
  let tries = 0;
  await page.route(`**/api/companion/tools/item/sheet/${busy.id}`, route => { tries++; return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Something went wrong"}' }); });
  await page.reload();
  await openChat(page);
  await page.waitForTimeout(10000);
  assert.ok(tries >= 1 && tries <= 3, `asked again with growing gaps, not every 1.5 s (${tries} in 10 s)`);
  assert.equal(await page.locator(`.mk-gone[data-mk-gone="sheet:${busy.id}"]`).count(), 0, 'a failure that is not a 404 is not called deleted');
  assert.deepEqual(errors, []);
  await ctx.close();
});
