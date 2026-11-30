// Oomba Canvas 1.7.0 in real Chromium, in the production game frame (frameDocument, its CSP and sandbox): Guided and On
// my own as in Arithmetic Lab (docs/decisions.md "Oomba Canvas 1.7.0: Guided moves on by itself").
//   - Guided: a right step box or answer digit moves on by itself, no Check or Enter, and a right answer finishes the
//     problem; a wrong one is only marked Not yet and never counts (✗, Wrong and the stars stay as they were);
//   - On my own: typing never marks or counts; only Check judges, and a problem counts once (a second wrong Check adds
//     nothing; put right after a wrong Check, it is not counted Right);
//   - the last column's 16 typed either way (980 + 631), with the keyboard and the keypad;
//   - 1.6.1 activities keep their own behaviour (a wrong step box still counts there).
// Skipped when there is no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = process.env.BRB_CHROMIUM || LOCAL.find(f => fs.existsSync(f));
const skip = !exe ? 'no Chromium on this machine' : false;
const { frameDocument, frameCsp, SANDBOX } = await import('../../server/services/frame.js');
const { vendorFile } = await import('../../server/services/snapshot.js');
const { canvasTag, CANVAS_LATEST } = await import('../../server/services/canvaskit.js');
let browser;
test.after(async () => { if (browser) await browser.close(); });
const HOST = 'http://game.invalid';

const activity = (problems, extra = {}) => ({
  config: { lang: 'en', support: 'guided', supports: ['guided'], count: problems.length, fresh: false, ...(extra.config || {}) },
  task: { title: 'Barnyard Add-Up', say: 'Add the animals.' }, problems, gen: null, steps: {}, hints: {}, ...extra, ...(extra.config ? { config: { lang: 'en', support: 'guided', supports: ['guided'], count: problems.length, fresh: false, ...extra.config } } : {}),
});
async function open(data, { init = {}, width = 1280, height = 900, version = '1.7.0' } = {}) {
  const { chromium } = require('playwright');
  browser ||= await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width, height } });
  const html = `<title>Barnyard Add-Up</title>\n${canvasTag(version)}\n<div id="oc-app"></div>\n<script type="application/json" id="oc-activity">\n${JSON.stringify(data)}\n</script>\n<script>Oc.activity(JSON.parse(document.getElementById('oc-activity').textContent));</script>`;
  const doc = frameDocument(html, { user: { displayName: 'Jamie', avatar: 'x', lang: 'en', dir: 'ltr' }, game: { id: 'g', title: 'Barnyard Add-Up', url: `${HOST}/play/barnyard` }, save: {}, canSave: true, tts: { langs: [] }, ...init });
  const page = `<!doctype html><meta charset=utf-8><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="${SANDBOX}" src="${HOST}/frame"></iframe>
<script>window.__msgs = []; addEventListener('message', e => { if (e.data && e.data.brb === 1) window.__msgs.push(e.data); });</script>`;
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u === HOST + '/') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: page });
    if (u === HOST + '/frame') return route.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': frameCsp(HOST) }, body: doc });
    const f = u.startsWith(HOST + '/vendor/') && vendorFile(u);
    if (f) return route.fulfill({ status: 200, headers: { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'font/woff2', 'access-control-allow-origin': '*' }, body: fs.readFileSync(f) });
    return route.abort();
  });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto(HOST + '/');
  const frame = p.frames().find(f => f.url() === HOST + '/frame');
  await frame.waitForFunction(() => window.__brbTest && window.__brbTest.state && document.querySelector('.oc-band'), null, { timeout: 60_000 });
  const f = p.frameLocator('iframe');
  const box = col => f.locator(`.oc-dbox[data-col="${col}"]`);
  const step = i => f.locator(`.oc-steps .oc-box[data-step="${i}"]`);
  const digits = () => f.locator('.oc-dbox').evaluateAll(els => els.map(e => e.textContent).reverse());   // ones first
  const state = () => frame.evaluate(() => window.__brbTest.state());
  const fb = () => f.locator('.oc-fb').textContent();
  // where the keyboard is: an answer box ("col:0"), a step box ("step:1"), the Check button ("check"), or what else
  const focus = () => frame.evaluate(() => { const a = document.activeElement; if (!a) return null; if (a.dataset.col !== undefined) return `col:${a.dataset.col}`; if (a.dataset.step !== undefined) return `step:${a.dataset.step}`; if (a.classList.contains('oc-primary')) return 'check'; return a.tagName.toLowerCase(); });
  const chosen = () => frame.evaluate(() => { const a = document.querySelector('.oc-sel'); return !a ? null : a.dataset.col !== undefined ? `col:${a.dataset.col}` : a.dataset.step !== undefined ? `step:${a.dataset.step}` : 'other'; });
  const msgs = type => p.evaluate(t => window.__msgs.filter(m => m.type === t), type);
  const type = async s => { for (const k of String(s)) await p.keyboard.press(k); };
  /** Tab (the keyboard only) until the focus is on `where` ("col:0", "step:0"...). */
  const tabTo = async where => { for (let n = 0; n < 40; n++) { if ((await focus()) === where) return; await p.keyboard.press('Tab'); } throw new Error(`Tab never reached ${where} (at ${await focus()})`); };
  return { ctx, p, f, frame, box, step, digits, state, fb, focus, chosen, msgs, type, tabTo, errors, key: k => p.keyboard.press(k), close: () => ctx.close() };
}
const check = g => g.f.locator('.oc-band .oc-primary').click();


const chips = async g => ({ ok: await g.f.locator('.oc-ok').textContent(), no: await g.f.locator('.oc-no').textContent() });

test(`the latest kit is ${CANVAS_LATEST}`, () => { assert.equal(CANVAS_LATEST, '1.7.0'); });

test('Guided: right steps and digits move on by themselves and finish the problem, no Check or Enter', { skip, timeout: 90_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 47, b: 38 }, { tool: 'digits.add', a: 23, b: 45 }]));
  try {
    assert.equal(await g.f.locator('.oc-steps li', { hasText: 'Press Check' }).count(), 0, 'no "Press Check." step in Guided');
    await g.step(0).click();
    await g.type('15');                 // Ones: 7 + 8 = 15
    assert.equal(await g.chosen(), 'col:0', 'a right step moves on to its answer box');
    await g.type('5');
    assert.equal(await g.chosen(), 'step:1', 'then the next step');
    await g.type('8');                  // Tens: 4 + 3 + 1 = 8
    await g.type('8');
    await g.f.locator('.oc-band .oc-primary', { hasText: 'Next' }).waitFor();
    const s = await g.state();
    assert.equal(s.phase, 'done'); assert.equal(s.right, 1); assert.equal(s.notYet, 0);
    assert.match(await g.fb(), /Right!/);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('Guided: a wrong step or digit is only marked Not yet and never counts', { skip, timeout: 90_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 47, b: 38 }, { tool: 'digits.add', a: 23, b: 45 }]));
  try {
    await g.step(0).click();
    await g.type('14');                 // wrong step
    assert.equal(await g.f.locator('.oc-steps .oc-box.oc-bad').count(), 1, 'the step box is marked');
    assert.match(await g.fb(), /Not yet/);
    assert.equal((await g.state()).notYet, 0, 'a wrong step never counts');
    await g.type('15');
    assert.equal(await g.chosen(), 'col:0');
    await g.type('4');                  // wrong digit (5)
    assert.equal(await g.chosen(), 'col:0', 'a wrong digit stays chosen, to type over');
    assert.equal(await g.f.locator('.oc-dbox.oc-bad').count(), 1, 'and is marked');
    assert.match(await g.fb(), /Not yet/);
    await g.type('5');
    assert.equal(await g.f.locator('.oc-dbox.oc-bad').count(), 0);
    await g.type('8'); await g.type('8');
    await g.f.locator('.oc-band .oc-primary', { hasText: 'Next' }).waitFor();
    const s = await g.state();
    assert.equal(s.right, 1, 'counted right'); assert.equal(s.wrong, 0); assert.equal(s.notYet, 0); assert.equal(s.stars, 3, 'no star lost');
    assert.deepEqual(await chips(g), { ok: '✓ 1', no: '✗ 0' });
  } finally { await g.close(); }
});

test('Guided: the last column takes 16 either way (1 then 6, or 6 then 1 in the box on its left)', { skip, timeout: 90_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 980, b: 631 }, { tool: 'digits.add', a: 980, b: 631 }]));
  try {
    await g.box(0).click(); await g.type('1');
    await g.box(1).click(); await g.type('1');
    await g.box(2).click(); await g.type('1');
    assert.equal(await g.f.locator('.oc-dbox.oc-bad').count(), 0, 'the 1 of 16 waits for a second digit, unmarked');
    await g.type('6');
    await g.f.locator('.oc-band .oc-primary', { hasText: 'Next' }).waitFor();
    assert.deepEqual(await g.digits(), ['1', '1', '6', '1']);
    assert.equal((await g.state()).right, 1);
    await g.f.locator('.oc-band .oc-primary').click();
    // the other way: 6 in the hundreds, then 1 in the box on its left
    await g.box(0).click(); await g.type('1');
    await g.box(1).click(); await g.type('1');
    await g.box(2).click(); await g.type('6');
    await g.box(3).click(); await g.type('1');
    await g.f.locator('.oc-band .oc-primary', { hasText: 'Next' }).waitFor();
    const s = await g.state();
    assert.equal(s.right, 2); assert.equal(s.notYet, 0);
  } finally { await g.close(); }
});

test('On my own: typing never judges; Check judges, and a problem counts once', { skip, timeout: 90_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 47, b: 38 }, { tool: 'digits.add', a: 23, b: 45 }], { config: { support: 'own', supports: ['own'] } }));
  try {
    await g.box(0).click(); await g.type('49');      // 94: wrong, nothing marked or counted yet
    assert.equal(await g.f.locator('.oc-bad').count(), 0, 'typing marks nothing');
    assert.equal((await g.state()).notYet, 0);
    await check(g);
    assert.match(await g.fb(), /Not yet/);
    let s = await g.state(); assert.equal(s.notYet, 1); assert.equal(s.wrong, 1, 'the first wrong Check counts it wrong');
    await g.box(0).click(); await g.type('58');
    await check(g);
    s = await g.state();
    assert.equal(s.phase, 'done'); assert.equal(s.right, 0, 'put right after a wrong Check, it is not counted Right'); assert.equal(s.wrong, 1); assert.equal(s.notYet, 1);
    await check(g);                                 // Next
    await g.box(0).click(); await g.type('99');
    await check(g); await check(g);                 // two wrong Checks: the answer is shown, still counted once
    s = await g.state(); assert.equal(s.wrong, 2); assert.equal(s.notYet, 2);
  } finally { await g.close(); }
});

test('On my own: the last column takes 16 typed as written', { skip, timeout: 60_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 980, b: 631 }], { config: { support: 'own', supports: ['own'] } }));
  try {
    await g.box(0).click(); await g.type('1116');
    assert.deepEqual(await g.digits(), ['1', '1', '6', '1']);
    await check(g);
    assert.equal((await g.state()).right, 1);
  } finally { await g.close(); }
});

test('Guided at phone width: the kit\'s keypad, 1 then 6 in the last column', { skip, timeout: 60_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 980, b: 631 }]), { width: 390, height: 844 });
  try {
    const key = d => g.f.locator('.oc-keys button', { hasText: new RegExp(`^${d}$`) }).first().click();
    await g.box(0).click();
    if (!(await g.f.locator('.oc-keys').isVisible())) await g.f.locator('button', { hasText: 'Keypad' }).first().click();
    for (const d of '1116') await key(d);
    await g.f.locator('.oc-band .oc-primary', { hasText: 'Next' }).waitFor();
    assert.deepEqual(await g.digits(), ['1', '1', '6', '1']);
    assert.equal((await g.state()).notYet, 0);
  } finally { await g.close(); }
});

test('1.6.1 activities keep 1.6.1: a wrong Guided step box still counts there', { skip, timeout: 60_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 47, b: 38 }]), { version: '1.6.1' });
  try {
    await g.step(0).click(); await g.type('14');
    assert.equal((await g.state()).notYet, 1);
  } finally { await g.close(); }
});

test('1.7.0 keeps 1.6.1\'s entry and hints: every digit kept box by box, a hint with the problem\'s own digits', { skip, timeout: 60_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 4567, b: 2345 }], { config: { support: 'own', supports: ['own'] } }));
  try {
    for (const [c, d] of [[0, 2], [1, 1], [2, 9], [3, 6]]) { await g.box(c).click(); await g.type(String(d)); }
    assert.deepEqual(await g.digits(), ['2', '1', '9', '6']);
    await g.f.locator('.oc-band .oc-btn', { hasText: 'Hint' }).click();
    assert.match(await g.f.locator('.oc-hint p').textContent(), /7 \+ 5/);
    await check(g);
    assert.equal((await g.state()).right, 1);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('Guided: a 1 held in the last column is marked after 1.5 s, and a digit typed next there still makes 16', { skip, timeout: 60_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 980, b: 631 }, { tool: 'digits.add', a: 23, b: 45 }]));
  try {
    await g.box(0).click(); await g.type('1');
    await g.box(1).click(); await g.type('1');
    await g.box(2).click(); await g.type('1');
    assert.equal(await g.f.locator('.oc-dbox.oc-bad').count(), 0, 'held, not marked');
    await g.f.locator('.oc-dbox.oc-bad').waitFor({ timeout: 4000 });
    assert.match(await g.fb(), /Not yet/);
    assert.equal((await g.state()).notYet, 0, 'never counted');
    await g.type('6');
    await g.f.locator('.oc-band .oc-primary', { hasText: 'Next' }).waitFor();
    assert.deepEqual(await g.digits(), ['1', '1', '6', '1']);
    await g.key('Enter');                           // straight after Right!: does not skip past it
    assert.equal((await g.state()).problem, 1, 'an Enter just after the last right digit is ignored');
    assert.match(await g.fb(), /Right!/);
  } finally { await g.close(); }
});

test('Guided: Enter on the held 1 marks it at once', { skip, timeout: 60_000 }, async () => {
  const g = await open(activity([{ tool: 'digits.add', a: 980, b: 631 }]));
  try {
    await g.box(0).click(); await g.type('1');
    await g.box(1).click(); await g.type('1');
    await g.box(2).click(); await g.type('1'); await g.key('Enter');
    assert.equal(await g.f.locator('.oc-dbox.oc-bad').count(), 1);
    assert.equal((await g.state()).notYet, 0);
  } finally { await g.close(); }
});

test('Guided: a wrong Check (a fraction bar) never counts; the problem still counts right once solved', { skip, timeout: 60_000 }, async () => {
  const g = await open(activity([{ tool: 'fractions.equiv', from: [3, 4], to: 8 }]));
  try {
    for (let i = 0; i < 4; i++) await g.f.locator('.oc-tray .oc-tile[aria-label="1/8"]').click();
    await check(g);
    assert.match(await g.fb(), /Not yet/);
    assert.equal((await g.state()).notYet, 0);
    for (let i = 0; i < 2; i++) await g.f.locator('.oc-tray .oc-tile[aria-label="1/8"]').click();
    await check(g);
    const s = await g.state(); assert.equal(s.right, 1); assert.equal(s.notYet, 0); assert.equal(s.wrong, 0); assert.equal(s.stars, 3, 'no star lost');
  } finally { await g.close(); }
});
