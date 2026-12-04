// Brain Board's end for a screen reader (docs/decisions.md "Audit 7 fixes (29 Nov)", LIVE-1), on a real server with
// the live socket: a student joins by code in Chromium and plays the real game in its real frame; the teacher (a host
// socket, as the projector page sends) opens a 100 tile, the student answers it right ("Right! +…" in the hidden live
// text), then the teacher ends the lesson. The server then tells each player their own result in a `you` message with
// no `ok` (classlive-sessions.js endSession), which the game took as a wrong answer: the live text switched to "Not
// this time! Answer: 11" under "You got 1 of 1 right!". Now the end never re-announces the last tile, and the live text
// says what the screen says. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ctx, teacher, official, publish, hostSocket, LS, reset, sleep, C, PACK_HASH } from './_live.js';
import { skip, exe } from './_live-frame-harness.js';
const { KIT_PACKS } = await import('../../server/services/kit.js');

const ROOT = path.resolve(import.meta.dirname, '../..');
// the real game pins the shipped live pack (the shared harness knows only its test pack for kit 1.1.0)
C.hooks.packHash = v => (v === '1.1.0' ? PACK_HASH : KIT_PACKS[v] && KIT_PACKS[v].live);
await publish(official, fs.readFileSync(path.join(ROOT, 'seed-games/brain-board.html'), 'utf8'), { source: 'seed', slug: 'brain-board', title: 'Brain Board' });
const ITEMS = [{ q: '9 + 2 = ?', choices: ['11', '10', '12', '13'], answer: 0, secs: 60 }, { q: '5 + 3 = ?', choices: ['8', '7', '9', '6'], answer: 0, secs: 60 }];

let browser = null;
test.after(async () => { if (browser) await browser.close(); });

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`LIVE-1: the end of the lesson keeps the live text with the screen, never the last tile as wrong (${viewport.width} px)`, { skip, timeout: 120e3 }, async () => {
    reset();
    const { chromium } = await import('playwright-core');
    browser ||= await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] });
    const r = await LS.createSession(teacher, { mode: 'board', items: ITEMS, audience: 'open' });
    assert.ok(r.ok, r.code);
    const s = r.session;
    const h = await hostSocket(s, teacher);
    // the student joins by code
    const pc = await browser.newContext({ viewport, reducedMotion: 'reduce', hasTouch: viewport.width < 500, extraHTTPHeaders: { 'x-forwarded-for': `10.7.${viewport.width % 250}.9` } });
    const p = await pc.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(`${ctx.base}/join#${s.code}`);
    await p.click('#lv-join button[type=submit]'); await p.click('#lv-go'); await p.waitForURL(/\/live\/play\//);
    await p.waitForFunction(() => document.querySelector('#lv-stage iframe'), null, { timeout: 20e3 });
    const frame = async () => { for (let i = 0; i < 100; i++) { const f = p.frames().find(x => /\/live\/frame\//.test(x.url())); if (f) return f; await sleep(100); } throw new Error('no game frame'); };
    let f = await frame();
    await f.waitForSelector('#sr', { state: 'attached', timeout: 30e3 });
    // the teacher starts and opens the first 100 tile
    h.send({ t: 'h', a: 'start' });
    for (let i = 0; i < 100 && s.phase !== 'between'; i++) await sleep(100);
    assert.equal(s.phase, 'between', 'the board is up');
    h.send({ t: 'ev', k: 'pick', d: { c: 0, r: 0 } });
    f = await frame();
    await f.waitForSelector('#pad .bb-a:not([disabled])', { timeout: 20e3 });
    const q = await f.textContent('#qtext');
    const right = ITEMS.find(x => x.q === q).choices[0];
    await f.locator('#pad .bb-a', { hasText: right }).first().click();
    await f.waitForFunction(() => /^Right! \+\d+/.test(document.getElementById('note').textContent), null, { timeout: 20e3 });
    await f.waitForFunction(() => /^Right! \+\d+/.test(document.getElementById('sr').textContent), null, { timeout: 5e3 });
    // the teacher ends the lesson
    h.send({ t: 'h', a: 'end', sure: 1 });
    await f.waitForFunction(() => /You got 1 of 1 right!/.test(document.getElementById('end-line').textContent), null, { timeout: 20e3 });
    await sleep(600);
    const end = await f.evaluate(() => ({ line: document.getElementById('end-line').textContent, h: document.getElementById('end-h').textContent, sr: document.getElementById('sr').textContent, live: document.getElementById('sr').getAttribute('aria-live'), note: document.getElementById('note').textContent }));
    assert.equal(end.live, 'assertive');
    assert.doesNotMatch(end.sr, /Not this time|Answer:/, `the end never re-announces the last tile as wrong (${end.sr})`);
    assert.doesNotMatch(end.note, /Not this time/, 'nor the note');
    assert.equal(end.sr, `${end.h} ${end.line}`, 'the live text says what the screen says');
    assert.equal(end.line, 'You got 1 of 1 right!');
    assert.deepEqual(errors, []);
    h.ws.close(); await pc.close();
  });
}

// Quest Race had the same trap: the end's own-result message read as one more wrong answer ("Not this time!" in the
// live text and the note after the end). The server's messages played straight into the real game in its real frame
// (tests/unit/_live-frame-harness.js), as endSession sends them.
const { openLive, P: seatRow, closeBrowser } = await import('./_live-frame-harness.js');
test.after(closeBrowser);
test('Quest Race: the end never re-announces the last question as wrong', { skip, timeout: 120e3 }, async () => {
  const L = await openLive('quest-race.html', { role: 'player', mode: 'quest-race', viewport: { width: 390, height: 844 }, touch: true });
  try {
    await L.send({ t: 'wel', role: 'player', seat: 2, phase: 'lobby', seq: 1, round: 0, at: 0, players: [seatRow(1), seatRow(2)], state: {}, mode: 'quest-race', me: { seat: 2, name: 1, avatar: null, team: 0, score: 0 } });
    const now = await L.now();
    await L.send({ t: 'ph', phase: 'playing', round: 1, seq: 2, at: now }, { t: 'q', i: 0, n: 2, q: '9 + 2 = ?', choices: ['11', '10', '12', '13'], secs: 20, at: now });
    await L.frame.evaluate(() => window.__brbTest.answer(0));
    await L.send({ t: 'rv', i: 0, answer: 0, counts: [1, 0, 0, 0] }, { t: 'you', i: 0, ok: true, points: 100, rank: 0, score: 100 });
    await L.frame.waitForFunction(() => /\S/.test(document.getElementById('sr').textContent), null, { timeout: 5e3 });
    const before = await L.frame.evaluate(() => document.getElementById('sr').textContent);
    assert.doesNotMatch(before, /Not this time/);
    // the teacher ends: the phase, then each player's own result (no question, no ok), as classlive-sessions.js sends
    await L.send({ t: 'ph', phase: 'ended', round: 1, seq: 3, at: await L.now(), top: [] }, { t: 'you', rank: 0, score: 100, of: 1, right: 1, total: 1, answered: 1 });
    await L.page.waitForTimeout(400);
    const end = await L.frame.evaluate(() => ({ sr: document.getElementById('sr').textContent, note: document.getElementById('note').textContent, card: document.getElementById('end-t').textContent }));
    assert.doesNotMatch(end.sr, /Not this time/, `live text: ${end.sr}`);
    assert.doesNotMatch(end.note, /Not this time/);
    assert.equal(end.sr, before, 'nothing new read out for the end message');
    assert.equal(end.card, 'You got 1 of 1 right!');
    assert.deepEqual(L.errors, []);
  } finally { await L.ctx.close(); }
});
