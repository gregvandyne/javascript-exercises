// The board's Undo after a reload, in a real browser (docs/decisions.md "Manipulatives Undo after reload: audit 6"):
// a teacher's own change (a Unit added by hand) and a change Oomba put on the board (the companion chat with a stand-in
// AI) both keep their Undo through a reload in the same tab, and Undo brings back the board as it was; a different
// board opened in that tab has no Undo, nor does a board another user opens. The history lives in this tab only.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { createApp } = await import('../../server/app.js');
const { createUser, startSession } = await import('../../server/auth.js');
const M = await import('../../server/services/manipulatives.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');

const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
let chromium = null; try { ({ chromium } = await import('playwright-core')); } catch { /* not installed */ }
const skip = !chromium || (!exe && !process.env.PLAYWRIGHT_BROWSERS_PATH) ? 'needs Chromium' : false;

const boss = await createUser({ username: 'UndoReloadBoss', password: 'secret123', role: 'admin' });
const other = await createUser({ username: 'UndoReloadOther', password: 'secret123', role: 'admin' });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE, browser;
test.before(async () => {
  if (skip) return;
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] });
});
test.after(async () => { CO.hooks.create = null; if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(user, hash) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const [name, value] = (await cookieOf(user.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/manipulatives${hash}`);
  await page.waitForSelector('#mp-board');
  return { ctx, page, errors };
}
const UNDO = '#mp-toolsrow [data-tool="undo"]';
const undoOn = page => page.locator(UNDO).isEnabled();
const pieces = page => page.locator('#mp-content .mp-piece').count();
const objs = page => page.locator('#mp-content .mp-obj').count();
/** Wait for the autosave that gives the board its id (#board/<id>) and has the latest change. */
async function savedNow(page) {
  await page.waitForFunction(() => /^#board\//.test(location.hash), null, { timeout: 10000 });
  await page.waitForTimeout(2600);   // one more autosave round: the last change is on the server
  return page.evaluate(() => location.hash.slice(7));
}
async function reload(page) { await page.reload(); await page.waitForSelector('#mp-board'); await page.waitForTimeout(300); }

test('by hand: a Unit added, a reload, Undo is on and takes it away; then nothing more to undo; another board has no Undo', { skip }, async () => {
  const { ctx, page, errors } = await open(boss, '#base-ten-blocks');
  assert.equal(await undoOn(page), false, 'a new board: nothing to undo');
  const n0 = await pieces(page);
  await page.locator('#mp-palette .mp-pal.piece').first().click();
  await page.waitForFunction(n => document.querySelectorAll('#mp-content .mp-piece').length > n, n0);
  const id = await savedNow(page);
  await reload(page);
  assert.equal(await pieces(page), n0 + 1, 'the board content came back');
  assert.equal(await undoOn(page), true, 'Undo is still on after the reload (the audit: it was off)');
  await page.click(UNDO);
  assert.equal(await pieces(page), n0, 'Undo brings back the board as it was');
  assert.equal(await undoOn(page), false);
  await page.waitForTimeout(2600);
  await reload(page);
  assert.equal(await pieces(page), n0, 'the undone board is the one saved');
  assert.equal(await undoOn(page), false, 'nothing more to undo after a reload either');
  // A different board in this tab: none of this board's Undo.
  const b2 = (await M.autosave(boss, { tool: 'base-ten-blocks', title: 'Other', state: { v: 2, objects: [], pieces: [] } })).board.id;
  await page.goto(`${BASE}/manipulatives#board/${b2}`); await page.waitForSelector('#mp-board'); await page.waitForTimeout(300);
  assert.equal(await undoOn(page), false, 'another board has no Undo');
  // Back to the first: one more change by hand, then the board changed elsewhere (another device): no stale Undo.
  await page.goto(`${BASE}/manipulatives#board/${id}`); await page.waitForSelector('#mp-board');
  await page.locator('#mp-palette .mp-pal.piece').first().click();
  await savedNow(page);
  assert.equal(await undoOn(page), true);
  await M.autosave(boss, { id, tool: 'base-ten-blocks', title: 'Base ten', state: { v: 2, objects: [], pieces: [] } });
  await reload(page);
  assert.equal(await undoOn(page), false, 'changed elsewhere since: no Undo onto a different board');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('another user in the same tab never gets the last user\'s Undo', { skip }, async () => {
  const { ctx, page, errors } = await open(boss, '#base-ten-blocks');
  await page.locator('#mp-palette .mp-pal.piece').first().click();
  await savedNow(page);
  const keys = await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('oomba-manip-hist:')));
  assert.equal(keys.length, 1); assert.match(keys[0], new RegExp(`^oomba-manip-hist:${boss.id}:`), 'kept under this user and board');
  // Another teacher signs in in this tab and opens their own board.
  const [name, value] = (await cookieOf(other.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const mine = (await M.autosave(other, { tool: 'base-ten-blocks', title: 'Mine', state: { v: 2, objects: [], pieces: [] } })).board.id;
  await page.goto(`${BASE}/manipulatives#board/${mine}`); await page.waitForSelector('#mp-board'); await page.waitForTimeout(300);
  assert.equal(await undoOn(page), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** The stand-in AI: puts a Clock board on with changeBoard, then says so. */
function ai(draft) {
  CO.hooks.create = async params => {
    const base = { model: params.model, usage: { input_tokens: 5, output_tokens: 5 } };
    const lastMsg = params.messages.at(-1), afterTool = Array.isArray(lastMsg.content) && lastMsg.content.some(c => c.type === 'tool_result');
    if (!afterTool) return { ...base, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu1', name: 'changeBoard', input: draft }] };
    return { ...base, stop_reason: 'end_turn', content: [{ type: 'text', text: 'Here are four clocks at half past.' }] };
  };
}

test('Oomba\'s change: a reload keeps its Undo (under the answer and the board\'s own); another board has neither', { skip }, async () => {
  ai({ title: 'Half hours', steps: ['Read each clock.'], items: ['3:30', '7:30', '11:30', '5:30'].map(time => ({ time, box: 'answer' })) });
  try {
    const { ctx, page, errors } = await open(boss, '#clock');
    const before = await objs(page);
    await page.click('#mp-toolsrow [data-tool="draft"]');
    await page.waitForSelector('#oc:not([hidden])');
    await page.fill('#oc-in', 'Four clocks at half past'); await page.click('#oc-send');
    await page.waitForSelector('.oc-change [data-act="mundo"]', { timeout: 15000 });
    const drafted = await objs(page);
    assert.ok(drafted > before);
    const id = await savedNow(page);
    await reload(page);
    assert.equal(await objs(page), drafted, 'Oomba\'s board came back');
    assert.equal(await undoOn(page), true, 'the board\'s Undo is on after the reload');
    if (await page.locator('#oc').isHidden()) await page.click('#oc-bubble');
    await page.waitForSelector('.oc-change [data-act="mundo"]', { timeout: 10000 });
    await page.click('.oc-change [data-act="mundo"]');
    assert.equal(await objs(page), before, 'Undo under the answer brings back the board as it was');
    await page.click('.oc-change [data-act="mredo"]');
    assert.equal(await objs(page), drafted);
    // The board's own Undo after another reload takes Oomba's change back too.
    await page.waitForTimeout(2600);
    await reload(page);
    assert.equal(await undoOn(page), true);
    await page.click(UNDO);
    assert.equal(await objs(page), before, 'the board\'s own Undo after a reload');
    // Another Clock board: neither Undo.
    const b2 = (await M.autosave(boss, { tool: 'clock', title: 'Other clocks', state: { v: 2, objects: [] } })).board.id;
    assert.notEqual(b2, id);
    await page.goto(`${BASE}/manipulatives#board/${b2}`); await page.waitForSelector('#mp-board'); await page.waitForTimeout(300);
    assert.equal(await undoOn(page), false, 'another board: no board Undo');
    if (await page.locator('#oc').isHidden()) await page.click('#oc-bubble');
    await page.waitForSelector('.oc-change');
    assert.equal(await page.locator('.oc-change [data-act="mundo"], .oc-change [data-act="mredo"]').count(), 0, 'another board: no Undo under the answer');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { CO.hooks.create = null; await C.allSettled(); await CO.reset(boss); }
});

// The audit 6 follow-up (docs/decisions.md "Audit 6 follow-up (29 Nov)"): a board like the audit's "Base Ten Blocks: 245"
// (a place-value chart, 2 flats, 4 rods and 5 units, all from the palette, so the chart settles them in its columns), a
// unit added, then a reload after the autosave and a reload before it (the page's last save on the way out): Undo is on
// both times and takes away exactly the added unit.
const palAdd = async (page, re, n = 1) => {
  for (let j = 0; j < n; j++) {
    const pal = page.locator('#mp-palette .mp-pal'), c = await pal.count();
    for (let i = 0; i < c; i++) if (re.test(await pal.nth(i).textContent())) { await pal.nth(i).click(); break; }
    await page.waitForTimeout(60);
  }
};
test('a Base Ten Blocks board with a chart and several blocks: the added unit\'s Undo survives a reload, after the autosave and before it', { skip, timeout: 90000 }, async () => {
  const { ctx, page, errors } = await open(boss, '#base-ten-blocks');
  await palAdd(page, /place-value chart/i);
  await palAdd(page, /Flat$/, 2); await palAdd(page, /Rod$/, 4); await palAdd(page, /Unit$/, 5);
  const n = await pieces(page);
  assert.equal(n, 11, '2 flats, 4 rods and 5 units');
  await savedNow(page);
  await reload(page);
  assert.equal(await pieces(page), n);
  for (const wait of [2600, 150]) {
    await palAdd(page, /Unit$/);
    assert.equal(await pieces(page), n + 1);
    await page.waitForTimeout(wait);
    await reload(page);
    assert.equal(await pieces(page), n + 1, `the added unit came back (reload after ${wait} ms)`);
    assert.equal(await undoOn(page), true, `Undo is on after the reload (${wait} ms after the change)`);
    await page.click(UNDO);
    assert.equal(await pieces(page), n, 'Undo takes away the added unit');
    await page.waitForTimeout(2600);
    await reload(page);
    assert.equal(await pieces(page), n);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a deploy reaches the browser: page scripts carry this boot\'s ?v= (a year in the cache, a new address each boot); modules they import without it are checked every load', { skip }, async () => {
  const cookie = await cookieOf(boss.id);
  const html = await (await fetch(`${BASE}/manipulatives`, { headers: { cookie } })).text();
  const v = (/\/js\/manip\.js\?v=([a-z0-9]+)/.exec(html) || [])[1];
  assert.ok(v, 'the page names /js/manip.js with ?v=');
  const { VERSION } = await import('../../server/views/layout.js');
  assert.equal(v, VERSION, 'the ?v= is this boot\'s');
  const main = await fetch(`${BASE}/js/manip.js?v=${v}`);
  assert.match(main.headers.get('cache-control'), /max-age=31536000/);
  for (const f of ['/js/manip-data.js', '/js/manip.js', '/js/studio.js', '/css/studio.css']) {
    const r = await fetch(BASE + f);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get('cache-control'), 'no-cache', `${f} without ?v= is checked on every load`);
  }
  const pg = await fetch(`${BASE}/manipulatives`, { headers: { cookie } });
  assert.ok(!/max-age=[1-9]/.test(pg.headers.get('cache-control') || ''), 'the page itself is never kept as fresh');
});
