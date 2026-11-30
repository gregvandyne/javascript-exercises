// Readable buttons and timer dropdowns in every Builder game (docs/decisions.md "Readable buttons and timer dropdowns in
// every Builder game"). In a real browser:
//   - the playtest's contrast check (server/services/contrast-check.js): light words on a light fill are flagged as they
//     are, hovered or focused (the owner's "Timer: 30 s" that vanished under the pointer); a clean page, a picture or
//     emoji button, a hidden, zero-size or disabled one are not; the finding reaches the Builder (autotest.js);
//   - every classroom starter passes it at 1280 and 390 wide, light and dark;
//   - Class Quiz's timer is a labelled dropdown: Off to 2 min, the game's own CONFIG.timer kept, the choice sets the
//     time per question and is kept for the next round; Quiet Stars' goal and Memory Match's teams are dropdowns too;
//   - a saved game with the earlier style block plays (and saves) with the fixed one; a changed block is left alone.
// Skipped when no Chromium is installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { checkContrast, contrastFindings } from '../../server/services/contrast-check.js';
import { buildReport } from '../../server/builder/autotest.js';
import { loadTemplate, refreshClassroomStyle, classroomStyle, OLD_STYLE2_BLOCKS } from '../../server/builder/templates/index.js';
import { playedHtml } from '../../server/builder/activity-data.js';

const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
let chromium = null; try { ({ chromium } = await import('playwright-core')); } catch { /* not installed */ }
const skip = !chromium || (!exe && !process.env.PLAYWRIGHT_BROWSERS_PATH) ? 'needs Chromium' : false;
let browser;
test.before(async () => { if (!skip) browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] }); });
test.after(async () => { if (browser) await browser.close(); });

const STARTERS = ['quiet', 'categories', 'survey', 'bingo', 'flashcards', 'exitticket', 'spinner', 'scoreboard', 'classquiz', 'classmemory', 'classword'];
// The block as it shipped on 24 Nov 2026 (#570), as saved games carry it.
const OLD_CSS = (() => { try { return execFileSync('git', ['show', 'bee0514a1:server/builder/templates/classroom-style.css'], { encoding: 'utf8' }); } catch { return null; } })();
const OLD_BLOCK = OLD_CSS && `<style id="oomba-classroom-style">\n${OLD_CSS.trim()}\n</style>`;
const stub = "window.BRB = { user: { lang: 'en', dir: 'ltr' }, preview: true, sfx: { muted: false, play() {}, mute() {} }, speak() { return true; }, stopSpeaking() {}, fx: { confetti() {} }, gameOver() {}, fullscreen() {} };";

async function open(body, { width = 1280, height = 800, scheme = 'light', lang = 'en' } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/vendor/**', r => r.fulfill({ status: 404, body: '' }));
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script>${stub.replace("lang: 'en'", `lang: '${lang}'`)}</script></head><body>${body}</body></html>`);
  await page.waitForTimeout(80);
  return { page, errors, state: () => page.evaluate(() => window.__brbTest.state()) };
}
const findings = async (body, opts) => { const { page } = await open(body, opts); try { return await checkContrast(page, page.mainFrame()); } finally { await page.close(); } };

test('light words on a light fill are flagged as they are, hovered or focused; pictures, hidden and disabled ones are not', { skip }, async () => {
  const css = '<style>body{background:#fff;color:#141414;font:16px sans-serif}button{background:#141414;color:#fffdf2;border:0;padding:10px;transition:background .3s}button:hover{background:#f9f6eb}.f:focus{background:#eee}.pale{background:#fff;color:#ddd}</style>';
  const out = await findings(`${css}<button aria-pressed="true">Timer: 30 s</button><button class="f">Edit questions</button><button class="pale">Start</button>`);
  assert.ok(out.some(s => /^the button "Timer: 30 s" is hard to read when hovered: its text is 1(\.\d)?:1 against its background \(needs 4\.5:1\)$/.test(s)), out.join(' | '));
  assert.ok(out.some(s => /^the button "Edit questions" is hard to read when hovered and when focused/.test(s)), out.join(' | '));
  assert.ok(out.some(s => /^the button "Start" is hard to read as it is and when hovered and when focused: its text is 1\.\d:1/.test(s)), out.join(' | '));
  // not flagged: a clean button, an emoji or picture, hidden, zero-size, disabled, on a gradient it cannot measure
  assert.deepEqual(await findings(`${css.replace('button:hover{background:#f9f6eb}', 'button:hover{background:#333}')}<button>Fine</button>
    <button class="pale">🔊</button><button class="pale"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></button>
    <button class="pale" hidden>Hidden</button><button class="pale" style="width:0;height:0;padding:0;overflow:hidden">Zero</button>
    <button class="pale" disabled>Off</button><button class="pale" style="background-image:linear-gradient(#000,#111)">Gradient</button>
    <div aria-hidden="true"><button class="pale">Behind</button></div>`), []);
  // large text needs 3:1 (24 px, or 18.66 px bold)
  assert.deepEqual(await findings('<style>body{background:#fff}button{background:#fff;color:#888;border:1px solid #888;font:700 20px sans-serif}button:hover{background:#fff}</style><button>Big</button>'), []);
  assert.equal((await findings('<style>body{background:#fff}button{background:#fff;color:#888;border:1px solid #888;font:400 16px sans-serif}button:hover{background:#fff}</style><button>Small</button>')).length, 1);
  // the old classroom block: any pressed toggle lost its words under the pointer
  if (OLD_BLOCK) {
    const old = await findings(`${OLD_BLOCK}<main class="app"><button class="small" aria-pressed="true">Timer: 30 s</button></main>`);
    assert.ok(old.some(s => s.startsWith('the button "Timer: 30 s" is hard to read when hovered')), old.join(' | '));
    assert.deepEqual(await findings(`${classroomStyle()}<main class="app"><button class="small" aria-pressed="true">Timer: 30 s</button><button class="big hot">Start</button></main>`), []);
    assert.deepEqual(await findings(`${classroomStyle()}<main class="app"><button class="small" aria-pressed="true">Timer: 30 s</button><button class="big hot">Start</button></main>`, { scheme: 'dark' }), []);
  }
});

test('the finding reaches the Builder as a problem to fix, once per control', () => {
  assert.deepEqual(contrastFindings([{ kind: 'button', label: 'Go', state: 'hover', ratio: 1.2, need: 4.5, bad: true }, { kind: 'button', label: 'Go', state: 'focus', ratio: 1.1, need: 4.5, bad: true }, { kind: 'button', label: 'Ok', state: 'hover', ratio: 9, need: 4.5, bad: false }, null]),
    ['the button "Go" is hard to read when hovered and when focused: its text is 1.1:1 against its background (needs 4.5:1)']);
  const raw = { started: 'tap:Start', s0: {}, s1: {}, s2: {}, readings: [], events: [{ type: 'brb:gameover', t: 9000 }], shots: [], layout: [], errors: [],
    contrast: ['the button "Timer: 30 s" is hard to read when hovered: its text is 1.1:1 against its background (needs 4.5:1)'] };
  const r = buildReport(raw, { html: '<p>x</p>' });
  const issue = r.issues.find(i => i.key === 'contrast');
  assert.ok(issue && !issue.soft, 'a hard problem');
  assert.match(issue.text, /^On the start screen: the button "Timer: 30 s" is hard to read when hovered: .*Every button's text must stay readable in every state/);
  assert.equal(r.facts.contrast, 1); assert.match(r.forModel, /Timer: 30 s/);
  assert.equal(buildReport({ ...raw, contrast: [] }, { html: '<p>x</p>' }).issues.some(i => i.key === 'contrast'), false);
});

test('every classroom starter keeps its buttons readable: 1280 and 390, light and dark', { skip }, async () => {
  for (const key of STARTERS) for (const [width, height] of [[1280, 800], [390, 844]]) for (const scheme of ['light', 'dark']) {
    const out = await findings(loadTemplate(key), { width, height, scheme });
    assert.deepEqual(out, [], `${key} ${width} ${scheme}`);
  }
});

test('Class Quiz: the timer is a labelled dropdown that sets the time per question, keeps the game\'s own time, and reads in every state', { skip }, async () => {
  const { page, errors, state } = await open(loadTemplate('classquiz'), { width: 390, height: 844 });
  const sel = page.getByLabel('Timer');
  assert.equal(await sel.evaluate(el => el.tagName), 'SELECT');
  assert.deepEqual(await sel.evaluate(el => [...el.options].map(o => o.textContent)), ['Off', '10 s', '15 s', '20 s', '30 s', '45 s', '1 min', '90 s', '2 min']);
  assert.equal(await sel.inputValue(), '0'); assert.equal((await state()).timer, 0);
  assert.equal(await page.locator('#timerBtn').count(), 0, 'no button that cycles');
  // by keyboard: Tab to it, arrows choose
  await sel.focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  assert.equal((await state()).timer, 15);
  await sel.selectOption('45'); assert.equal((await state()).timer, 45);
  await page.click('#go');
  assert.equal(await page.locator('#timer').isHidden(), false); assert.match(await page.textContent('#timerN'), /^4[45]$/);
  // the choice stays for the next round (back on the start card, in this page)
  await page.evaluate(() => { window.__brbTest.start(); });
  assert.match(await page.textContent('#timerN'), /^4[45]$/);
  // readable as it is, hovered and focused (and no light words on a light fill anywhere on the start card)
  const { page: p2 } = await open(loadTemplate('classquiz'), { width: 1280, height: 800 });
  await p2.selectOption('#timerSel', '30');
  assert.deepEqual(await checkContrast(p2, p2.mainFrame()), []);
  const colours = async () => p2.evaluate(() => { const s = getComputedStyle(document.getElementById('timerSel')); return [s.color, s.backgroundColor]; });
  await p2.hover('#timerSel'); const hov = await colours(); await p2.focus('#timerSel'); const foc = await colours();
  for (const [fg, bg] of [hov, foc]) assert.notEqual(fg, bg);
  await p2.close();
  // a game whose CONFIG.timer is another time keeps it, chosen
  const own = loadTemplate('classquiz').replace('  timer: 0,', '  timer: 25,');
  const g = await open(own);
  assert.equal(await g.page.inputValue('#timerSel'), '25'); assert.ok((await g.page.textContent('#timerSel')).includes('25 s'));
  assert.equal((await g.state()).timer, 25); await g.page.close();
  // every language has the words
  for (const lang of ['es', 'fr', 'de', 'it', 'pt', 'nl', 'ru', 'he', 'ar', 'ja', 'zh-Hant']) {
    const l = await open(loadTemplate('classquiz'), { lang });
    const [lab, opts] = await l.page.evaluate(() => [document.getElementById('timerLab').textContent, [...document.getElementById('timerSel').options].map(o => o.textContent)]);
    assert.ok(lab && lab !== 'Timer' || ['it', 'nl'].includes(lang), `${lang} label`); assert.ok(!opts.includes('Off') && !opts.some(o => /\{|undefined/.test(o)), `${lang}: ${opts}`);
    await l.page.close();
  }
  assert.deepEqual(errors, []); await page.close();
});

test('Quiet Stars\' goal and Memory Match\'s teams are labelled dropdowns', { skip }, async () => {
  const q = await open(loadTemplate('quiet'));
  const goal = q.page.getByLabel('Quiet time goal');
  assert.equal(await goal.evaluate(el => el.tagName), 'SELECT');
  assert.deepEqual(await goal.evaluate(el => [...el.options].map(o => o.textContent)), ['2 min', '5 min', '10 min', 'No goal']);
  assert.equal(await goal.inputValue(), '5'); await goal.selectOption('10'); assert.equal((await q.state()).goal, 10);
  assert.deepEqual(q.errors, []); await q.page.close();
  const m = await open(loadTemplate('classmemory'));
  const who = m.page.getByLabel('Who is playing?');
  assert.deepEqual(await who.evaluate(el => [...el.options].map(o => o.textContent)), ['One player', '2 teams', '3 teams', '4 teams']);
  await who.selectOption('3'); await m.page.click('#go'); assert.equal((await m.state()).teams, 3);
  assert.deepEqual(m.errors, []); await m.page.close();
});

test('a saved game with the earlier style block plays and saves with the fixed one; a block someone changed is left alone', { skip: OLD_BLOCK ? false : 'needs git history' }, () => {
  const html = `<title>Rounding to the Nearest Ten</title>\n${OLD_BLOCK}\n<main class="app"><button class="small" id="timerBtn" aria-pressed="true">Timer: 30 s</button></main>`;
  const up = refreshClassroomStyle(html);
  assert.ok(up && up.includes(classroomStyle()) && !up.includes(OLD_CSS.trim()), 'the current block');
  assert.ok(up.endsWith('<main class="app"><button class="small" id="timerBtn" aria-pressed="true">Timer: 30 s</button></main>'), 'nothing else changes');
  assert.equal(refreshClassroomStyle(up), null, 'already current');
  assert.equal(playedHtml({ id: 'v-old-style', html }), up, 'played with the fixed block');
  assert.equal(playedHtml({ id: 'v-plain', html: '<p>no block</p>' }), '<p>no block</p>');
  const changed = html.replace('--ink:#141414', '--ink:#000000');
  assert.equal(refreshClassroomStyle(changed), null); assert.equal(playedHtml({ id: 'v-changed', html: changed }), changed);
  assert.equal(refreshClassroomStyle(html.replace(/\n/g, '\r\n')) !== null, true, 'CRLF too');
});

test('the read-only audit tells a cycling Timer button and the look it carries (scripts/audit-builder-timers.js)', { skip: OLD_BLOCK ? false : 'needs git history' }, async () => {
  const { classify } = await import('../../scripts/audit-builder-timers.js');
  const cur = classroomStyle().replace(/^<style[^>]*>\n?/, '').replace(/\n?<\/style>$/, '').trim();
  const opts = { oldHashes: OLD_STYLE2_BLOCKS, currentHash: crypto.createHash('sha256').update(cur).digest('hex') };
  const oldQuiz = execFileSync('git', ['show', 'bee0514a1:server/builder/templates/classquiz.html'], { encoding: 'utf8' }).replace('<!--CLASSROOM_STYLE-->', OLD_BLOCK);
  assert.deepEqual(classify(oldQuiz, opts), { cycling: 'classquiz-timer', look: 'style2-old' });
  assert.deepEqual(classify(loadTemplate('classquiz'), opts), { cycling: '', look: 'style2-current' });
  assert.deepEqual(classify(`${OLD_BLOCK.replace('--ink:#141414', '--ink:#000')}<script>// seconds per round\nt = LIST[(LIST.indexOf(t) + 1) % LIST.length];</script>`, opts), { cycling: 'timer', look: 'style2-changed' });
  assert.deepEqual(classify('<script>lvl = L[(L.indexOf(lvl) + 1) % L.length];</script>', opts), { cycling: 'other', look: 'none' });
});
