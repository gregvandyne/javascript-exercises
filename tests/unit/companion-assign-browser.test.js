// The chat's one Assign card and Open in Hub, in a real browser (docs/decisions.md "Chat: one Assign card, Open in Hub
// (1 Dec 2026)"; public/js/companion-assign.js, public/js/homeroom-use.js). A worksheet and a board made in the chat
// (the AI and the drafters are stand-ins, as in tests/unit/companion-tools-browser.test.js), then:
//   - Assign: Whole class, A group (Owls), Pick students (3, a search, a due day); Assign assigns exactly those (the
//     done card names them, from this page only), Undo takes it off; Cancel takes the card out of the chat;
//   - Open in Hub: from a page with no class (the class from the teacher's classes) Show on my screen opens the class's
//     Hub with the worksheet on the class screen; on the Hub itself a board's Start with my class loads the board into
//     the room's teacher's area in place, and the drawer shows the new build first with a New tag, until it is used;
//   - a saved board in the drawer: the tool bar (Start with my class, Hand out, Full page); Start loads it.
// At 1280 and 390, no sideways scroll. ASSIGN_SHOTS=<dir> saves 2x pictures (final-*.png).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HT = await import('../../server/services/homeroom-tools.js');
const CO = await import('../../server/services/companion.js');
const J = await import('../../server/services/oomba-jobs.js');
const M = await import('../../server/services/manipulatives.js');
const F = await import('../../server/services/figures.js');
const L = await import('../../server/services/lessons.js');
const { newBoard } = await import('../../public/js/manip-board.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.ASSIGN_SHOTS || '';
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `final-${name}.png`) }); };

const NAMES = ['Ada Lin', 'Ben Cho', 'Carmen Diaz', 'Dev Patel', 'Ella Brooks', 'Finn Walsh', 'Grace Kim', 'Hugo Silva', 'Iris Novak', 'Jonah Reed', 'Kai Mendes', 'Lena Park'];
const boss = await createUser({ username: 'CaBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Assign Oak' })).school;
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };
let tn = 0;
async function world() {
  const t = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: `Ms Rivera ${++tn}`, role: 'teacher' })).user.id);
  await TOOLS.givePlan(t.id);
  Object.assign(config, { homeroom: true, homeroomUsers: [...(config.homeroomUsers || []), t.username.toLowerCase()], manipulativesUsers: [...(config.manipulativesUsers || []), t.username.toLowerCase()] });
  const cls = (await S.createClass(boss, oak.id, { name: '4B Math', grade: '4', teacherId: t.id })).class;
  const kids = await Promise.all(
    NAMES.map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return u; })
  );
  const groups = [{ id: 'g1', name: 'Foxes', color: '#8C6BD1' }, { id: 'g2', name: 'Owls', color: '#1F9D63' }, { id: 'g3', name: 'Bears', color: '#3F8FCF' }];
  assert.ok((await H.saveGroups(t, cls, { groups, members: Object.fromEntries(kids.map((k, i) => [k.id, groups[i % 3].id])) })).ok);
  return { t, cls, kids };
}
const text = s => ({ model: 'x', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: s }] });
let tuN = 0;
const uses = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu_${++tuN}`, name, input }] });

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  CO.hooks.create = async params => {
    const last = params.messages.at(-1);
    const after = Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result');
    const said = typeof last.content === 'string' ? last.content.split('\n').at(-1) : JSON.stringify(last);
    return { model: params.model, usage: { input_tokens: 1, output_tokens: 1 }, ...(after ? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sure!' }] } : /worksheet/i.test(said) ? uses('makeWorksheet', {}) : uses('makeBoard', {})) };
  };
  M.hooks.create = async () => text(JSON.stringify({ title: 'Place value to 100', steps: ['Show the number with blocks.'], items: [23, 34, 45, 56].map(value => ({ box: 'answer', value })) }));
  F.hooks.create = async () => text(JSON.stringify({ title: 'Area of rectangles', items: [[6, 4], [9, 3], [5, 2], [7, 5]].map(([a, b]) => ({ kind: 'rectangle', question: `What is the area of a ${a} by ${b} rectangle?`, data: JSON.stringify({ AB: a, BC: b, unit: 'cm' }), answerType: 'number', answerKey: 'area', choices: [], correct: 0 })) }));
});
test.after(async () => { CO.hooks.create = null; M.hooks.create = null; F.hooks.create = null; await J.idle(); if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function pageFor(viewport, w, url = '/teach') {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const [name, value] = (await cookieOf(w.t.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + url);
  return { ctx, page, errors };
}
const openChat = async page => { if (!(await page.locator('#oc-in').isVisible())) await page.click('#oc-bubble'); await page.waitForSelector('#oc-in', { state: 'visible' }); };
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
const show = (page, sel) => page.evaluate(s => { const el = [...document.querySelectorAll(s)].at(-1); if (el) el.scrollIntoView({ block: 'end' }); }, sel);
/** A worksheet or a board made in the chat (the ask card's picks, Make it): -> its done card. */
async function make(page, kind) {
  const dones = await page.locator('.mk-done').count();
  await page.fill('#oc-in', kind === 'sheet' ? 'a worksheet on area of rectangles for grade 4' : 'a place value board for grade 2');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.mk-ask:not(.done)', { timeout: 20000 });
  const ask = page.locator('.mk-ask:not(.done)').last();
  for (const sel of await ask.locator('select[data-mk-q]').all()) { const opts = await sel.locator('option').evaluateAll(os => os.map(o => o.value).filter(Boolean)); if (opts.length) await sel.selectOption(opts.includes('4') ? '4' : opts[0]); }
  for (const qk of ['count', 'units', 'purpose', 'tool']) { const chip = ask.locator(`[data-v^="${qk}:"]`).first(); if (await chip.count()) await chip.click(); }
  const topic = ask.locator('input[data-mk-q="topic"]'); if (await topic.count()) await topic.fill('area of rectangles');
  await ask.locator('[data-act="mkPlan"]').click();
  await page.waitForSelector('.mk-plan:not(.done) [data-act="mkGo"]', { timeout: 20000 });
  await page.locator('.mk-plan:not(.done) [data-act="mkGo"]').last().click();
  await page.waitForFunction(n => document.querySelectorAll('.mk-done').length > n, dones, { timeout: 60000 });
  return page.locator('.mk-done').last();
}

test('the Assign card: whole class, a group, picked students with a due day; Assign, the done card, Undo; Cancel leaves no trace', { timeout: 300000 }, async t => {
  if (skip) return t.skip(skip);
  for (const [vp, tag] of [[{ width: 1280, height: 860 }, '1280'], [{ width: 390, height: 844 }, '390']]) {
    const w = await world();
    const { ctx, page, errors } = await pageFor(vp, w);
    await openChat(page);
    const done = await make(page, 'sheet');
    await done.locator('[data-act="mkAssign"]').click();
    await page.waitForSelector('.oc-asg [data-act="actionDo"]', { timeout: 20000 });
    const card = page.locator('.oc-asg').last();
    await page.waitForFunction(() => /12/.test(document.querySelector('.oc-asg .oc-asgseg')?.textContent || ''), null, { timeout: 10000 });
    assert.match(await card.locator('.oc-asgh').textContent(), /Assign “Area of rectangles”/);
    assert.match(await card.locator('.oc-asgsee').textContent(), /All 12 students in 4B Math\. Nothing is assigned until you press Assign\./);
    assert.equal(await page.locator('text=Check it, then press Do it').count(), 0, 'no separate message');
    assert.equal(await sideways(page), false);
    await show(page, '.oc-asg'); await shot(page, `A2-whole-class-${tag}`);
    // A group: the Owls
    await card.locator('[data-asg="kind"][data-v="group"]').click();
    await card.locator('.oc-asgg', { hasText: 'Owls' }).click();
    assert.match(await card.locator('.oc-asgsee').textContent(), /Owls, 4 students in 4B Math/);
    assert.match(await card.locator('.oc-asgsee').textContent(), /Nothing is assigned/);
    await show(page, '.oc-asg'); await shot(page, `A4-a-group-${tag}`);
    // Pick students: three, one found with the search; a due day
    await card.locator('[data-asg="kind"][data-v="students"]').click();
    await card.locator('[data-asg="find"]').fill('car');
    assert.equal(await card.locator('.oc-asglist li:not([hidden])').count(), 1, 'the search finds Carmen');
    await card.locator('[data-asg="find"]').fill('');
    for (const n of ['Ada Lin', 'Carmen Diaz', 'Dev Patel']) await card.locator('.oc-asgst', { hasText: n }).click();
    assert.match(await card.locator('.oc-asgcount').textContent(), /3 picked/);
    await card.locator('[data-asg="due"]').click();
    await card.locator('[data-asg="day"]').fill('2026-12-04');
    await card.locator('[data-asg="day"]').dispatchEvent('change');
    assert.match(await card.locator('.oc-asgsee').textContent(), /3 students in 4B Math/);
    assert.equal(await sideways(page), false);
    await show(page, '.oc-asg'); await shot(page, `A3-pick-students-${tag}`);
    // Assign: exactly those three, due that day; the done card names them (this page only)
    const n0 = (await L.classLessons(w.cls.id)).length;
    await card.locator('[data-act="actionDo"]').click();
    await page.waitForSelector('.oc-asgdone', { timeout: 20000 });
    await page.waitForFunction(() => /Ada Lin/.test(document.querySelector('.oc-asgdone')?.textContent || ''), null, { timeout: 10000 });
    const cl = (await L.classLessons(w.cls.id)).find(x => x.kind === 'figures');
    assert.equal((await L.classLessons(w.cls.id)).length, n0 + 1);
    assert.deepEqual((await L.studentsOfLesson(cl.id)).sort(), [0, 2, 3].map(i => w.kids[i].id).sort());
    assert.equal(new Date(cl.due_at).toISOString().slice(0, 10), '2026-12-04');
    const dn = page.locator('.oc-asgdone').last();
    assert.match(await dn.textContent(), /Assigned to 3 students in 4B Math/);
    assert.match(await dn.textContent(), /“Area of rectangles” · Due/);
    assert.match(await dn.textContent(), /Ada Lin, Carmen Diaz, Dev Patel/);
    assert.equal(await page.locator('.oc-asg [data-act="actionDo"]').count(), 0, 'the card gave way to the done card');
    assert.match(await page.locator('.oc-asgsee-btn').last().getAttribute('href'), new RegExp(`/class/${w.cls.id}/hub\\?drawer=assigned`));
    const stored = (await qa.get("SELECT turns FROM oomba_chats WHERE owner_id=? AND surface='companion'", w.t.id)).turns;
    assert.doesNotMatch(stored, /Ada Lin|Carmen|Dev Patel/, 'names are never kept in the chat');
    await page.evaluate(() => { const l = document.getElementById('oc-log'); if (l) l.scrollTop = l.scrollHeight; }); await page.waitForTimeout(200); await shot(page, `A5-done-${tag}`);
    // Undo takes exactly that assignment off
    await page.locator('.oc-change:has(.oc-asgdone) [data-c="undo"]').last().click();
    await page.waitForFunction(() => !document.querySelector('.oc-change:has(.oc-asgdone) [data-c="undo"]'), null, { timeout: 10000 });
    assert.equal((await L.classLessons(w.cls.id)).length, n0);
    // Cancel: the card leaves the chat (and its turn the history)
    const turns0 = JSON.parse((await qa.get("SELECT turns FROM oomba_chats WHERE owner_id=? AND surface='companion'", w.t.id)).turns).length;
    await done.locator('[data-act="mkAssign"]').click();
    await page.waitForSelector('.oc-asg [data-act="actionNo"]', { timeout: 20000 });
    await page.locator('.oc-asg [data-act="actionNo"]').last().click();
    await page.waitForFunction(() => !document.querySelector('.oc-asg'), null, { timeout: 10000 });
    assert.equal(JSON.parse((await qa.get("SELECT turns FROM oomba_chats WHERE owner_id=? AND surface='companion'", w.t.id)).turns).length, turns0, 'no trace');
    assert.equal(await page.locator('text=Not done').count(), 0);
    await show(page, '.mk-done'); await shot(page, `A6-after-cancel-${tag}`);
    assert.deepEqual(errors, [], `${tag}: no page errors`);
    await ctx.close();
  }
});

test('Open in Hub: a worksheet on the class screen from another page; a board started with the class in place; the drawer\'s New tag', { timeout: 300000 }, async t => {
  if (skip) return t.skip(skip);
  for (const [vp, tag] of [[{ width: 1280, height: 860 }, '1280'], [{ width: 390, height: 844 }, '390']]) {
    const w = await world();
    const { ctx, page, errors } = await pageFor(vp, w);
    await openChat(page);
    const done = await make(page, 'sheet');
    // the grid: Open it across, then Open in Hub, Assign, Change; Open in Hub on one line
    const hub = done.locator('[data-hub="toggle"]');
    const h = await hub.evaluate(el => { const s = el.querySelector('span'); return { lines: Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight || '16')), text: s.textContent }; });
    assert.equal(h.text, 'Open in Hub'); assert.ok(h.lines <= 1, 'one line');
    await hub.click();
    await page.waitForSelector('.oc-hubmenu [data-how="show"]', { timeout: 10000 });
    assert.deepEqual(await page.locator('.oc-hubmenu .oc-hubc').evaluateAll(bs => bs.map(b => b.dataset.how)), ['show', 'hand', 'keep']);
    assert.match(await page.locator('.oc-hubh').textContent(), /In 4B Math’s Hub/);
    assert.equal(await sideways(page), false);
    await show(page, '.oc-hubmenu'); await shot(page, `B2-sheet-open-in-hub-${tag}`);
    // Show on my screen: the Hub opens with the worksheet on the class screen, and the address forgets ?use=
    await page.locator('.oc-hubmenu [data-how="show"]').click();
    await page.waitForURL(u => u.pathname === `/class/${w.cls.id}/hub`, { timeout: 20000 });
    await page.waitForSelector('.hr-figscreen', { timeout: 20000 });
    assert.match(await page.locator('.hr-figscreen').textContent(), /Area of rectangles/);
    assert.equal(new URL(page.url()).searchParams.has('use'), false);
    await shot(page, `B5-hub-show-on-my-screen-${tag}`);
    await page.locator('[data-fs="close"]').click();
    assert.ok(await page.locator('#oc-bubble, .oc-min').first().isVisible().catch(() => true));
    // On the Hub: a board made in the chat shows in the drawer at once, first, New
    await openChat(page);
    const bdone = await make(page, 'board');
    const board = (await M.listRecent(w.t))[0];
    await page.evaluate(() => { if (window.matchMedia('(max-width: 700px)').matches) document.getElementById('oc-bubble')?.click(); });
    if (!(await page.isVisible('#hr-panel [data-cq]'))) await page.click('#hr-rail [data-hrrail="lessons"]').catch(() => {});
    await page.waitForSelector(`#hr-panel [data-csec="library"] li[data-made] [data-hritem="B:${board.id}"]`, { timeout: 20000, state: 'attached' });
    const first = await page.locator('#hr-panel [data-csec="library"] li.hr-cc').first().locator('[data-hritem]').getAttribute('data-hritem');
    assert.equal(first, `B:${board.id}`, 'the new board is first');
    assert.match(await page.locator('#hr-panel [data-csec="library"] li[data-made] .hr-newtag').first().textContent(), /New/);
    if (vp.width > 700) { await page.locator(`#hr-panel [data-hritem="B:${board.id}"]`).scrollIntoViewIfNeeded(); await shot(page, `B7b-drawer-new-${tag}`); }
    // Open in Hub on the board's card, here on its class's Hub: Start with my class, in place
    await openChat(page);
    await bdone.locator('[data-hub="toggle"]').click();
    await page.waitForSelector('.oc-hubmenu [data-how="start"]', { timeout: 10000 });
    assert.deepEqual(await page.locator('.oc-hubmenu .oc-hubc').last().evaluate(() => [...document.querySelectorAll('.oc-hubmenu .oc-hubc')].map(b => b.dataset.how)), ['start', 'hand', 'full']);
    await show(page, '.oc-hubmenu'); await shot(page, `B3-board-open-in-hub-${tag}`);
    const url0 = page.url();
    await page.locator('.oc-hubmenu [data-how="start"]').click();
    await page.waitForFunction(() => document.getElementById('homeroom')?.classList.contains('hr-inroom'), null, { timeout: 20000 });
    assert.equal(page.url(), url0, 'in place, no page load');
    const x = (await HT.boardList(w.cls)).find(y => !y.ids && y.tool === board.tool);
    const area = JSON.parse((await M.getSession(x.session)).room || '{}');
    assert.ok((area.objects || []).length >= 4, 'the board\'s items are in the room\'s teacher\'s area');
    assert.equal(await page.locator(`#hr-panel [data-csec="library"] li[data-made] [data-hritem="B:${board.id}"]`).count(), 0, 'used: no longer New');
    await page.waitForTimeout(800);
    await shot(page, `B6-hub-room-from-board-${tag}`);
    assert.deepEqual(errors.filter(e => !/ResizeObserver/.test(e)), [], `${tag}: no page errors`);
    await ctx.close();
  }
});

test('a saved board in the drawer: the tool bar, Start with my class loads it; a room running asks first', { timeout: 200000 }, async t => {
  if (skip) return t.skip(skip);
  const w = await world();
  const r = await M.saveBoard(w.t, { tool: 'base-ten-blocks', title: 'Place value to 100', state: JSON.stringify({ ...newBoard('base-ten-blocks'), __steps: [{ id: 's1', text: 'Show 23' }, { id: 's2', text: 'Now 32' }] }) });
  assert.ok(r.ok);
  const id = r.board.id;
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 860 }, w, `/class/${w.cls.id}/hub`);
  if (!(await page.isVisible('#hr-panel [data-cq]'))) await page.click('#hr-rail [data-hrrail="lessons"]');
  await page.fill('#hr-panel [data-cq]', 'place value to 100');
  await page.click(`#hr-panel [data-hritem="B:${id}"]`);
  await page.waitForSelector('#hr-givebar [data-hr="toolstart"]');
  assert.match(await page.locator('#hr-givebar').textContent(), /Place value to 100/);
  assert.match(await page.locator('#hr-givebar .hr-givefull').getAttribute('href'), new RegExp(`/manipulatives#board/${id}`));
  assert.ok(await page.isVisible('#hr-givebar [data-hr="handout"]'), 'Hand out');
  await shot(page, 'B8-drawer-board-toolbar-1280');
  await page.click('#hr-givebar [data-hr="toolstart"]');
  await page.waitForFunction(() => document.getElementById('homeroom')?.classList.contains('hr-inroom'), null, { timeout: 20000 });
  const x = (await HT.boardList(w.cls)).find(y => !y.ids && y.tool === 'base-ten-blocks');
  const area = JSON.parse((await M.getSession(x.session)).room || '{}');
  assert.ok(area.objects.some(o => o.k === 'pv-chart')); assert.deepEqual(area.__steps.map(s => s.text), ['Show 23', 'Now 32']);
  await page.waitForTimeout(1200);
  await shot(page, 'B6b-room-loaded-board-1280');
  // again from the chat's Open in Hub while the room runs ('oomba:hub'): asked first, before the teacher's area is replaced
  await page.evaluate(([cid, bid]) => document.dispatchEvent(new CustomEvent('oomba:hub', { detail: { classId: cid, kind: 'board', id: bid, how: 'start' } })), [w.cls.id, id]);
  await page.waitForSelector('dialog[open], .ask-dialog, [role="alertdialog"]', { timeout: 10000 });
  assert.match(await page.locator('dialog[open], [role="alertdialog"]').first().textContent(), /Load “Place value to 100”\?/);
  assert.deepEqual(errors.filter(e => !/ResizeObserver/.test(e)), []);
  await ctx.close();
});

test('Open in Hub for a board saved after the Hub read its library: read again, then started (staging recheck of #815)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const w = await world();
  const first = await M.saveBoard(w.t, { tool: 'rekenreks', title: 'Count to 20', state: JSON.stringify(newBoard('rekenreks')) });
  assert.ok(first.ok);
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 860 }, w, `/class/${w.cls.id}/hub`);
  await page.waitForSelector('#hr-dock .hr-dockb');
  // the Hub reads its library (as after something made in the chat), then a board is saved elsewhere
  const read = page.waitForResponse(r => r.url().endsWith(`/api/homeroom/${w.cls.id}/library`));
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('oomba:made')));
  await read;
  const r = await M.saveBoard(w.t, { tool: 'base-ten-blocks', title: 'Saved just now', state: JSON.stringify(newBoard('base-ten-blocks')) });
  assert.ok(r.ok);
  await page.evaluate(([cid, bid]) => document.dispatchEvent(new CustomEvent('oomba:hub', { detail: { classId: cid, kind: 'board', id: bid, how: 'start' } })), [w.cls.id, r.board.id]);
  await page.waitForFunction(() => document.getElementById('homeroom')?.classList.contains('hr-inroom'), null, { timeout: 20000 });
  assert.equal(await page.locator('.toast', { hasText: /isn.t in this class/ }).count(), 0, 'no "isn\'t in this class\'s Hub" toast');
  const x = (await HT.boardList(w.cls)).find(y => !y.ids && y.tool === 'base-ten-blocks');
  assert.ok(x && x.open, 'its tool\'s room runs');
  // a board that is not the teacher's still says so
  const other = await world();
  const theirs = await M.saveBoard(other.t, { tool: 'base-ten-blocks', title: 'Not mine', state: JSON.stringify(newBoard('base-ten-blocks')) });
  await page.evaluate(([cid, bid]) => document.dispatchEvent(new CustomEvent('oomba:hub', { detail: { classId: cid, kind: 'board', id: bid, how: 'hand' } })), [w.cls.id, theirs.board.id]);
  await page.waitForSelector('.toast >> text=/isn.t in this class/', { timeout: 10000 });
  assert.deepEqual(errors.filter(e => !/ResizeObserver/.test(e)), []);
  await ctx.close();
});

test('Open in Hub stays on one line in the card\'s grid: English, German and French, 1280 and 390', { timeout: 300000 }, async t => {
  if (skip) return t.skip(skip);
  for (const lang of ['de', 'fr']) {
    for (const [vp, tag] of [[{ width: 390, height: 844 }, '390'], [{ width: 1280, height: 860 }, '1280']]) {
      const w = await world();
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
      const [name, value] = (await cookieOf(w.t.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }, { name: 'lang', value: lang, url: BASE }]);
      const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
      await page.goto(`${BASE}/teach`);
      await openChat(page);
      const done = await make(page, 'sheet');
      const fit = await done.locator('[data-hub="toggle"]').evaluate(b => { const s = b.querySelector('span'), br = b.getBoundingClientRect(), sr = s.getBoundingClientRect(); return { inside: sr.left >= br.left - 0.5 && sr.right <= br.right + 0.5, text: s.textContent }; });
      assert.ok(fit.inside, `${lang} ${tag}: "${fit.text}" fits its button on one line`);
      assert.equal(await sideways(page), false);
      if (tag === '390') { await show(page, '.mk-done .ocb-acts'); await shot(page, `B1-grid-${lang}-${tag}`); }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  }
});

test('an Oomba activity\'s card, Open in Hub, Hand out: the Hub opens with it picked in the yellow bar (not in My library)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { seed } = await import('../../scripts/seed.js');
  await seed({ quiet: true });
  const w = await world();
  const g = await qa.get("SELECT id, title FROM games WHERE slug='fraction-factory' AND status='published'");
  if (!g) return t.skip('Fraction Factory is not seeded here');
  const { ctx, page, errors } = await pageFor({ width: 1280, height: 860 }, w, `/class/${w.cls.id}/hub?use=${encodeURIComponent(`game:${g.id}:hand`)}`);
  await page.waitForSelector('#hr-givebar:not([hidden])', { timeout: 20000 });
  assert.match(await page.locator('#hr-givebar').textContent(), /Fraction Factory/);
  assert.equal(await page.locator('.toast-bad, .toast.bad').count(), 0, 'no "not here"');
  assert.deepEqual(errors.filter(e => !/ResizeObserver/.test(e)), [], 'no page errors');
  await ctx.close();
});
