#!/usr/bin/env node
// The Reading fluency promo: a punchy, about 57 s video of the Reading fluency teaching tool (/teach/reading-fluency,
// behind READING_FLUENCY) that opens on the payoff (the review's numbers and the words-correct-per-minute chart climbing
// across a fall of readings) and then builds: the teacher picks a class, a student and a starter passage (the list
// grouped by level, the student's level marked Suggested), hands the device over (Start, the passage in large type while
// it records, Done), reviews the marks (a tap corrects one, Save), Try next, the level scales, the privacy line, and the
// end card.
//
// Built like scripts/hub-promo.mjs: the real app on a throwaway in-memory database (READING_FLUENCY on), driven by
// Playwright with a drawn pointer, a virtual camera (crops of the recording, eased between framings), big brand
// headlines (Bricolage Grotesque, cream on the dark ink pill, a mint accent; no caption bar) that also go to a .en.vtt,
// cuts on the music's bars, two-pass H.264 under 8 MB and a poster. Everything is made up: Ms. Okafor at Juniper Hill
// Demo School and a class that appears only by its Oomba names; SunnyHeron is the reader.
//   - No microphone, speech model or AI is used. The page's own test hooks stand in (globalThis.__rfTest, as
//     tests/unit/reading-fluency-browser.test.js uses them): a microphone that "records" for as long as the reading
//     lasts, and a speech model that "hears" the passage with a few slips. The AI's marks come from a stand-in
//     (services/reading-fluency.js hooks.create, as scripts/hub-video.mjs stands in for the chat), so the review shows a
//     substitution, an omission and a self-correction with its note. The level bar under Recording moves on a stand-in
//     level too (a real microphone moves it).
//   - Five earlier readings are seeded (September to late November, on starter passages from L to N) so the chart's
//     climb is the tool's own chart of real rows. The filmed reading is the starter "Where is Gogo?" (level N).
//   - Native select menus are not drawn in a headless capture, so while the teacher picks from one it is shown open as a
//     list (the same element with its options and level groups, size set for a moment), then closed again.
//   - The chart's line is drawn in from left to right once (a clip on the real chart's SVG) for the opening shot.
//
// The recording is a run of the page's own screenshots (1280 x 720 CSS px at deviceScaleFactor 2, so 2560 x 1440, about
// 25 a second through CDP), each with the time it was taken, and marks for each moment. The edit (cutList) plays
// stretches of it (sped up where the app waits) through a page with the camera, the headlines and the end card
// (playerHtml), frame by frame at 30 fps.
// The music is the original synthesized track (scripts/demo-video/compose-music.py: 119.2 BPM, the end card on bar 26),
// made into dir/music-raw.wav when --music is not given.
//
// Usage: node scripts/fluency-promo.mjs --video dir [--render-only] [--kbps 900] [--music file]
//   writes dir/oomba-reading-fluency.mp4 (1080p), -poster.jpg and .en.vtt; copy them to public/video.
//   --render-only cuts an existing recording (dir/rec) again, to change the edit without filming again; --film-only
//   records without cutting.
// Needs ffmpeg, python3 with numpy (the music) and a Chromium (scripts/chromium.js). Rules for the words: made-up names
// only, no em dashes, US spelling, an activity is never a "game", every level is an estimate.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = k => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const VIDEO = opt('--video') ? path.resolve(opt('--video')) : null;
const RENDER_ONLY = args.includes('--render-only'), FILM_ONLY = args.includes('--film-only');
const NAME = 'oomba-reading-fluency';
const KBPS = Number(opt('--kbps') || 900);
const MUSIC_ARG = opt('--music') ? path.resolve(opt('--music')) : null;
/** The video (1920 x 1080) and the page filmed (1280 x 720 CSS px at 2x): the camera works in video px (K per CSS px). */
const VW = 1920, VH = 1080, PW = 1280, PH = 720, DPR = 2, K = VW / PW;

// ---------------------------------------------------------------- the school (made up: Oomba names only)
const READER = 'SunnyHeron';
const CLASSMATES = ['BrightFox', 'CosmicPanda', 'CozyKoala', 'JollyNarwhal', 'MightyMaple', 'NovaOwl', 'PixelPuffin', 'SwiftOtter', 'TurboTurtle', 'ZippyLynx'];
/** The filmed reading: the starter "Where is Gogo?" (Guided Reading N). */
const PASSAGE = 'fs-sw-0149-p1-v2';
/** Earlier readings (oldest first): [date, starter, accuracy, words correct per minute]. */
const PAST = [
  ['2026-09-09', 'fs-sw-0113-p1-v2', 0.9, 64],    // Topsy Turvy, L
  ['2026-09-30', 'fs-sw-0008-p1-v2', 0.93, 71],   // "My fish!" "No, my fish!", L
  ['2026-10-21', 'fs-sw-0034-p1-v2', 0.92, 79],   // Leo Goes to the Circus, M
  ['2026-11-11', 'fs-sw-0096-p1-v2', 0.94, 88],   // Sarah Goes Shopping, M
  ['2026-11-24', 'fs-sw-0120-p1-v2', 0.93, 95],   // Anna's Thumb, N
];
/** The filmed reading's slips (word positions in the passage) and what the speech model "heard". */
const SLIPS = { 21: { said: 'shook', kind: 'error', type: 'substitution' }, 33: { said: null, kind: 'error', type: 'omission' },
  59: { said: 'whip whipped', kind: 'self-correction', type: 'none' }, 65: { said: 'scared', kind: 'error', type: 'substitution' } };
const TAP = 65;   // the teacher heard "scanned" fixed: one tap makes it a self-correction
const READ_SECONDS = 58.25;   // 101 of 103 words correct in this time: 104 words correct per minute
const NOTE = 'Said "shook" for "shocked" and "scared" for "scanned", and skipped "the" before "jungle". Misread "whipped" and fixed it right away.';

async function seed(R) {
  const { config } = await import(R + 'server/config.js');
  Object.assign(config, { anthropicKey: '', readingFluency: true });
  const { q, uid } = await import(R + 'server/db.js');
  const { createUser, getUser } = await import(R + 'server/auth.js');
  const S = await import(R + 'server/services/schools.js');
  const C = await import(R + 'public/js/reading-fluency-core.js');
  const ST = await import(R + 'server/services/reading-fluency-starters.js');
  const boss = createUser({ username: 'FluencyPromoBoss', password: 'fluency-promo-secret-1', role: 'admin' });
  const school = S.createSchool(boss, { name: 'Juniper Hill Demo School' }).school;
  const T = getUser(S.createSchoolAccount(boss, school.id, { rosterName: 'Ms. Okafor', role: 'teacher' }).user.id);
  q.run("UPDATE users SET display_name='Ms. Okafor', avatar='🦉', color='#1F9D63' WHERE id=?", T.id);
  const cls = S.createClass(boss, school.id, { name: 'Room 7 · Grade 3', grade: '3', teacherId: T.id }).class;
  S.createClass(boss, school.id, { name: 'Room 9 · Grade 4', grade: '4', teacherId: T.id });
  const kids = {};
  for (const n of [READER, ...CLASSMATES]) {
    const u = getUser(S.createSchoolAccount(boss, school.id, { rosterName: n, grade: '3' }).user.id);
    S.addToClass(boss, cls.id, u.id);
    q.run('UPDATE users SET display_name=? WHERE id=?', n, u.id);
    kids[n] = u;
  }
  const kid = kids[READER];
  // the fall's readings, as the tool saves them (marks by word position, the passage's levels, the class's grade)
  const types = ['substitution', 'omission', 'substitution', 'mispronunciation', 'substitution', 'hesitation', 'omission'];
  for (const [day, id, acc, wcpm] of PAST) {
    const st = ST.starterById(id); if (!st) throw new Error(`no starter ${id}`);
    const n = C.countWords(st.text), errors = Math.round(n * (1 - acc)), correct = n - errors;
    const marks = Array.from({ length: errors }, (_, i) => ({ w: Math.floor(((i + 0.5) * n) / errors), k: 'e', t: types[i % types.length] }));
    const at = Date.parse(`${day}T14:20:00Z`);
    q.run(`INSERT INTO reading_fluency(id, class_id, student_id, teacher_id, passage_id, starter_id, passage_title, word_count, attempted, seconds, marks, marked_by, ai, ai_note, passage_levels, class_grade, read_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, uid(14), cls.id, kid.id, T.id, null, st.id, st.title, n, n, Math.round((correct / wcpm) * 6000) / 100,
    JSON.stringify(marks), 'ai', 'ok', '', JSON.stringify(st.levels), '3', at, at);
  }
  const gogo = ST.starterById(PASSAGE);
  return { T, cls, kid, gogo, C };
}

// ---------------------------------------------------------------- the look: the headlines and the end card
const FONT = `@font-face{font-family:Brico;src:url(/fonts/bricolage-grotesque-latin-opsz-normal.woff2) format('woff2');font-weight:200 800}`;
const BRAND = {};

// ---------------------------------------------------------------- the run
async function main() {
  const R = ROOT + '/';
  const { appMark, wordmark } = await import(R + 'server/views/brand.js');
  Object.assign(BRAND, { mark: String(appMark('appmark')), word: String(wordmark('wordmark')) });
  const W0 = await seed(R);
  const { startSession } = await import(R + 'server/auth.js');
  const { createApp } = await import(R + 'server/app.js');
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const cookieOf = id => { let c = ''; startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c.split('='); };
  const { chromium } = await import('playwright');
  const { launchOptions } = await import(R + 'scripts/chromium.js');
  const browser = await chromium.launch(launchOptions({ args: ['--no-sandbox', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'] }));
  const errors = [];
  const open = async (who, url, { w = PW, h = PH, dpr = DPR, label = '', init = [] } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, locale: 'en-US', colorScheme: 'light', timezoneId: 'America/New_York' });
    for (const [fn, arg] of init) await ctx.addInitScript(fn, arg);
    const [n, v] = cookieOf(who.id);
    await ctx.addCookies([{ name: n, value: v, url: BASE }, { name: 'theme', value: 'light', url: BASE }]);
    const page = await ctx.newPage(); page.setDefaultTimeout(20000);
    page.on('pageerror', e => errors.push(`${label}: page error: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`${label}: console: ${m.text()}`); });
    page.on('response', r => { if (r.status() >= 500) errors.push(`${label}: HTTP ${r.status()} ${r.url()}`); });
    if (url) await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready).catch(() => {});
    return { ctx, page };
  };
  const ctxs = [];
  try {
    if (!RENDER_ONLY) await film({ open, ctxs, errors, W0, R });
    if (!FILM_ONLY) await renderVideo({ open, ctxs, BASE, T: W0.T });
  } finally {
    for (const c of ctxs) await c.close().catch(() => {});
    await browser.close().catch(() => {});
    server.closeAllConnections(); server.close();
  }
  if (errors.length) console.warn('page errors:\n  ' + errors.join('\n  '));
}

// ---------------------------------------------------------------- the stand-ins and the teacher's pointer (in the page)
/** Runs in the page before its scripts: the test hooks the page reads (globalThis.__rfTest) for the microphone and the
 *  speech model, a level for the meter, and the teacher's pointer. Nothing is recorded: the "samples" are a tone. */
function pageInit([css, ptr]) {
  if (window.top !== window) return;
  let t0 = 0;
  globalThis.__rfTest = {
    mic: { open: async () => ({ start() { t0 = performance.now(); }, stop: async () => {
      const secs = (performance.now() - t0) / 1000, s = new Float32Array(Math.round(16000 * secs));
      for (let i = 0; i < s.length; i++) s[i] = Math.sin(i / 7) * (0.2 + 0.1 * Math.sin(i / 4000));
      return { samples: s, sampleRate: 16000 };
    }, close() {} }) },
    transcriber: {
      load: async progress => { for (const f of [0.3, 0.7, 1]) { progress?.(f); await new Promise(r => setTimeout(r, 120)); } },
      transcribe: async () => { const w = globalThis.__rfWords || []; return { text: w.map(x => x.text).join(' '), words: w }; },
    },
  };
  // the level bar under Recording: a voice-like level (a real microphone moves it)
  setInterval(() => { const m = document.getElementById('rf-meter'); if (m) { const k = performance.now() / 1000; m.style.setProperty('--lv', String(Math.max(0.08, 0.45 + 0.3 * Math.sin(k * 7.3) * Math.sin(k * 2.1) + 0.12 * Math.sin(k * 17)))); } }, 70);
  const put = () => {
    if (document.getElementById('tut-ptr') || !document.body) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const p = document.createElement('div'); p.id = 'tut-ptr'; p.innerHTML = ptr; document.body.appendChild(p);
  };
  if (document.body) put(); else document.addEventListener('DOMContentLoaded', put);
}
const OVERLAY_CSS = `
#tut-ptr{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:26px;height:31px;transform:translate(-100px,-100px);filter:drop-shadow(0 3px 4px rgba(0,0,0,.3));opacity:0;transition:opacity .3s}
#tut-ptr.on{opacity:1}
.tut-ring{position:fixed;z-index:2147483646;pointer-events:none;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:4px solid #FFD23F;box-shadow:0 0 0 2px rgba(20,20,20,.15);animation:tutring .55s ease-out forwards}
@keyframes tutring{from{transform:scale(.35);opacity:1}to{transform:scale(1.35);opacity:0}}`;
const POINTER_SVG = '<svg viewBox="0 0 34 40" width="26" height="31"><path d="M3 2 L3 32 L11 25 L17 38 L23 35 L17 23 L28 23 Z" fill="#141414" stroke="#FFFDF2" stroke-width="2.5" stroke-linejoin="round"/></svg>';

/** The teacher's hand (as in scripts/hub-promo.mjs): a pointer that glides (eased) to what it clicks, a ring on each click. */
function hand(page) {
  let cur = { x: PW * 0.62, y: PH * 0.55 };
  const glide = async (x, y, ms = 650) => {
    const from = cur; cur = { x, y };
    const dist = Math.hypot(x - from.x, y - from.y); ms = Math.round(Math.max(260, Math.min(ms, 240 + dist * 0.8)));
    const anim = page.evaluate(([fx, fy, x, y, ms]) => new Promise(res => {
      const p = document.getElementById('tut-ptr'); if (!p) return res(); p.classList.add('on');
      const t0 = performance.now();
      const f = now => { const k = Math.min(1, (now - t0) / ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        p.style.transform = `translate(${fx + (x - fx) * e - 3}px,${fy + (y - fy) * e - 2}px)`; if (k < 1) requestAnimationFrame(f); else res(); };
      requestAnimationFrame(f);
    }), [from.x, from.y, x, y, ms]);
    await page.mouse.move(x, y, { steps: Math.max(4, Math.round(ms / 40)) });
    await anim;
  };
  const center = async css => { const l = page.locator(css).first(); await l.waitFor({ state: 'visible', timeout: 20000 }); const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const ring = (x, y) => page.evaluate(([x, y]) => { const r = document.createElement('div'); r.className = 'tut-ring'; r.style.left = `${x}px`; r.style.top = `${y}px`; document.body.appendChild(r); setTimeout(() => r.remove(), 650); }, [x, y]);
  return {
    /** glide to css and press (the ring), without clicking: for an option shown in an open list */
    async point(css, { press = true } = {}) { const p = await center(css); await glide(p.x, p.y); if (press) { await page.waitForTimeout(120); await ring(p.x, p.y); await page.waitForTimeout(260); } },
    async click(css) {
      const p = await center(css); await glide(p.x, p.y); await page.waitForTimeout(120);
      await ring(p.x, p.y);
      const box = await page.locator(css).first().boundingBox().catch(() => null);
      if (box && Math.abs(box.x + box.width / 2 - p.x) + Math.abs(box.y + box.height / 2 - p.y) > 4) await glide(box.x + box.width / 2, box.y + box.height / 2, 200);
      await page.locator(css).first().click(); await page.waitForTimeout(200);
    },
    async park(x, y) { await glide(x, y, 500); },
    hide: () => page.evaluate(() => document.getElementById('tut-ptr')?.classList.remove('on')),
  };
}

// ---------------------------------------------------------------- recording
/** The page's own screenshots through CDP (2560 x 1440 JPEGs, about 25 a second), each with the time it was taken.
 *  slow(true) takes one every 0.25 s (a long wait nobody watches in full). */
async function recorder(page, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = []; let stop = false, slow = false;
  const run = (async () => {
    while (!stop) {
      const t = Date.now() / 1000;
      const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }).catch(() => null);
      if (r) { const file = `${String(frames.length).padStart(6, '0')}.jpg`; fs.writeFileSync(path.join(dir, file), Buffer.from(r.data, 'base64')); frames.push({ file, t }); }
      if (slow) await new Promise(res => setTimeout(res, 250));
    }
  })();
  return { frames, slow: v => { slow = v; }, async stop() { stop = true; await run; return frames; } };
}

async function film({ open, ctxs, errors, W0, R }) {
  const { T, cls, gogo, C } = W0;
  const RF = await import(R + 'server/services/reading-fluency.js');
  const OUT = VIDEO, recDir = path.join(OUT, 'rec');
  fs.rmSync(recDir, { recursive: true, force: true }); fs.mkdirSync(recDir, { recursive: true });

  // the AI's marks: a stand-in for the model (its answer in the schema the tool asks for); it is given the passage and
  // the transcript only (services/reading-fluency.js markPrompt)
  RF.hooks.create = async () => ({ model: 'stand-in', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({
    marks: Object.entries(SLIPS).map(([w, s]) => ({ w: +w, kind: s.kind, type: s.type, ...(s.said ? { heard: s.said } : {}) })),
    attempted: C.countWords(gogo.text), note: NOTE }) }] });
  // what the speech model "hears": the passage with the slips, evenly paced over READ_SECONDS
  const said = [];
  C.passageWords(gogo.text).forEach((w, i) => { const s = SLIPS[i]; if (!s) said.push(w); else if (s.said) said.push(...s.said.split(' ')); });
  const step = (READ_SECONDS - 0.3) / (said.length - 1);
  const heard = said.map((w, i) => ({ text: w, start: +(0.6 + i * step).toFixed(2), end: +(0.6 + i * step + 0.3).toFixed(2) }));

  const { ctx, page } = await open(T, '/teach/reading-fluency', { label: 'teacher', init: [[pageInit, [OVERLAY_CSS, POINTER_SVG]]] });
  ctxs.push(ctx);
  await page.evaluate(w => { globalThis.__rfWords = w; }, heard);
  const me = hand(page);
  await page.waitForSelector('#rf-student');
  await page.waitForFunction(() => document.getElementById('rf-model')?.dataset.state === 'ready');
  // (a fresh page: the class is the teacher's first; the pointer rests off to the side)
  await page.mouse.move(PW - 40, PH - 40);
  await page.waitForTimeout(600);

  const marks = {};
  const mark = name => { marks[name] = { t: Date.now() / 1000, scroll: null }; console.log('mark', name); };
  /** A box on the page (CSS px), or the union of all matches; with video: in video px (the camera's units). */
  const boxOf = async (css, all = false) => page.evaluate(([css, all]) => {
    const els = all ? [...document.querySelectorAll(css)] : [document.querySelector(css)].filter(Boolean);
    if (!els.length) return null;
    const rs = els.map(e => e.getBoundingClientRect());
    const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top)), x2 = Math.max(...rs.map(r => r.right)), y2 = Math.max(...rs.map(r => r.bottom));
    return { x, y, w: x2 - x, h: y2 - y };
  }, [css, all]);
  const union = (...bs) => { bs = bs.filter(Boolean); const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y)); return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y }; };
  const cams = {};
  /** Frame a box (CSS px) for the camera: 16:9 with room around it, in video px. */
  const frame = (name, b, pad = 1.2, minW = 900, bias = {}) => { cams[name] = camFor({ x: b.x * K, y: b.y * K, w: b.w * K, h: b.h * K }, pad, minW, bias); return cams[name]; };
  /** Scroll the page smoothly (over a few frames) so y (document px) is at the top. */
  const scrollTo = (y, ms = 700) => page.evaluate(([y, ms]) => new Promise(res => {
    const from = scrollY, to = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight)), t0 = performance.now();
    const f = now => { const k = Math.min(1, (now - t0) / ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; scrollTo(0, from + (to - from) * e); if (k < 1) requestAnimationFrame(f); else res(); };
    requestAnimationFrame(f);
  }), [y, ms]);
  const docTop = css => page.evaluate(css => { const e = document.querySelector(css); return e ? e.getBoundingClientRect().top + scrollY : 0; }, css);
  /** Pick from a native select: it is shown open as a list (the same element, its options and groups) while the pointer
   *  goes to the option, then closed again and set (a headless capture draws no menu). */
  const pickFrom = async (sel, value, rows = 8) => {
    await me.point(sel);
    await page.evaluate(([sel, value, rows]) => {
      const s = document.querySelector(sel), r = s.getBoundingClientRect();
      const ph = document.createElement('div'); ph.id = 'promo-ph'; ph.style.height = `${r.height}px`; s.before(ph);
      s.dataset.promoOpen = '1';
      Object.assign(s.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, zIndex: 9000, height: 'auto', boxShadow: '0 12px 30px rgba(0,0,0,.18)', background: 'var(--card, #fff)' });
      s.size = Math.min(rows, s.querySelectorAll('option, optgroup').length);
      const o = [...s.options].find(x => x.value === value); if (o) s.scrollTop = Math.max(0, o.offsetTop - s.clientHeight / 2 + 12);
    }, [sel, value, rows]);
    await page.waitForTimeout(650);
    await me.point(`${sel} option[value="${value}"]`);
    await page.evaluate(sel => { const s = document.querySelector(sel); s.removeAttribute('size'); s.removeAttribute('style'); delete s.dataset.promoOpen; document.getElementById('promo-ph')?.remove(); }, sel);
    await page.selectOption(sel, value);
    await page.waitForTimeout(250);
  };

  const rec = await recorder(page, recDir);
  await page.waitForTimeout(500);

  // ---- 2. set up: the class, the student, then the passage list (grouped by level, the student's level Suggested)
  mark('setup');
  frame('pickers', union(await boxOf('.rf-pickers'), await boxOf('#rf-setup-h')), 1.15, 1100);
  await page.waitForTimeout(600);
  await pickFrom('#rf-class', cls.id, 3);
  mark('pick-student');
  await pickFrom('#rf-student', W0.kid.id, 7);
  await page.waitForSelector('#rf-suggest .rf-suggest');
  await page.waitForFunction(() => !!document.getElementById('rf-passage')?.value);
  await page.waitForTimeout(700);
  mark('list-go');
  // the list, open at the student's level (Suggested); the starter at N picked
  {
    await me.point('#rf-passage');
    await page.evaluate(id => {
      const s = document.querySelector('#rf-passage'), r = s.getBoundingClientRect();
      const ph = document.createElement('div'); ph.id = 'promo-ph'; ph.style.height = `${r.height}px`; s.before(ph);
      Object.assign(s.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, zIndex: 9000, height: 'auto', boxShadow: '0 12px 30px rgba(0,0,0,.18)', background: 'var(--card, #fff)' });
      s.size = 14;
      const o = [...s.options].find(x => x.value === id); if (o) s.scrollTop = Math.max(0, o.offsetTop - s.clientHeight * 0.55);
    }, gogo.id);
    await page.waitForTimeout(300);
    mark('list');
    frame('list', union(await boxOf('#rf-passage'), await boxOf('label[for="rf-passage"]')), 1.12, 1000);
    await page.waitForTimeout(1500);
    await me.point(`#rf-passage option[value="${gogo.id}"]`);
    await page.evaluate(() => { const s = document.querySelector('#rf-passage'); s.removeAttribute('size'); s.removeAttribute('style'); document.getElementById('promo-ph')?.remove(); });
    await page.selectOption('#rf-passage', gogo.id);
  }
  await page.waitForSelector('.rf-passage-card');
  await me.park(PW * 0.9, PH * 0.9);
  mark('suggest');
  frame('suggest', union(await boxOf('#rf-suggest'), await boxOf('.rf-passage-card > p'), await boxOf('.rf-pickers')), 1.08, 1100);
  await page.waitForTimeout(1800);

  // ---- 3. hand over: Start, Recording (the passage in large type), Done
  await scrollTo(await docTop('#rf-go') - PH * 0.55);
  mark('go');
  frame('go', union(await boxOf('#rf-go'), await boxOf('.rf-model'), await boxOf('.rf-passage-card')), 1.15, 1100);
  await me.click('#rf-go');
  await page.waitForSelector('#rf-start');
  mark('start-screen');
  await page.waitForTimeout(1400);
  await me.click('#rf-start');
  await page.waitForSelector('#rf-done');
  mark('recording');
  await me.hide();
  frame('reading', union(await boxOf('.rf-rec-bar'), await boxOf('.rf-read-title'), await boxOf('#rf-read p')), 1.08, 1100);
  await page.waitForTimeout(6000);
  rec.slow(true);
  await page.waitForTimeout(READ_SECONDS * 1000 - 9000);
  rec.slow(false);
  await page.waitForTimeout(2200);
  mark('done-go');
  await me.click('#rf-done');
  await page.waitForSelector('#rf-continue');
  mark('thanks');
  await page.waitForTimeout(1300);
  await me.click('#rf-continue');
  await page.waitForSelector('.rf-review');
  mark('review');
  await page.waitForTimeout(800);

  // ---- 4. the review: the marks (substitution, omission, self-correction), a tap corrects one, Save
  frame('tiles', union(await boxOf('#rf-rv-h'), await boxOf('.rf-tiles'), await boxOf('.rf-levels')), 1.1, 1000);
  await page.waitForTimeout(1500);
  await scrollTo(await docTop('.rf-note') - 24, 900);
  mark('marks');
  frame('marks', union(await boxOf('.rf-note'), await boxOf('.rf-words')), 1.02, 1100, { y: 0.06 });
  await page.waitForTimeout(1800);
  mark('tap-go');
  await me.click(`.rf-w[data-w="${TAP}"]`);
  mark('tapped');
  await page.waitForTimeout(900);
  frame('save', union(await boxOf('.rf-words'), await boxOf('#rf-save-marks')), 1.08, 1100);
  await me.click('#rf-save-marks');
  await page.waitForFunction(() => document.getElementById('rf-save-marks')?.disabled);
  mark('saved');
  await page.waitForTimeout(1600);

  // ---- 5. Try next, then the scales (the level is said again on each, without reading again)
  await scrollTo(0, 900);
  await me.park(PW * 0.6, PH * 0.75);
  await page.waitForTimeout(500);
  mark('next');
  // (a paragraph's box is the whole width: its words take the first 640 px or so)
  const clip = (b, w) => b && { ...b, w: Math.min(b.w, w) };
  const level = clip(await boxOf('.rf-level'), 640);
  frame('tiles2', union(clip(await boxOf('#rf-rv-h'), 300), await boxOf('.rf-tile:nth-child(-n+2)', true), level), 1.14, 900, { y: -0.1 });
  frame('chart-tiles', union(await boxOf('.rf-tile:nth-child(-n+2)', true), level), 1.08, 900, { y: -0.1 });
  frame('trynext', union(level, clip(await boxOf('.rf-next'), 700)), 1.12, 900, { y: -0.12 });
  await page.waitForTimeout(2500);
  mark('scale-go');
  frame('scale-pick', union(await boxOf('#rf-scale'), await boxOf('label[for="rf-scale"]'), await boxOf('.rf-scale .small')), 1.6, 900, { y: 0.12 });
  frame('scales', union(clip(await boxOf('.rf-levels'), 700), await boxOf('.rf-tile:nth-child(-n+2)', true)), 1.14, 900, { y: -0.12 });
  for (const s of ['lexile', 'atos', 'dra']) {
    await pickFrom('#rf-scale', s, 4);
    await page.waitForTimeout(250);
    mark(`scale-${s}`);
    await page.waitForTimeout(1300);
  }
  await pickFrom('#rf-scale', 'fp', 4);
  await page.waitForTimeout(600);
  // Try next: one tap starts the next reading (the student's Start screen for it); the teacher goes back instead
  mark('next-read-go');
  await me.click('#rf-next-read');
  await page.waitForSelector('#rf-start');
  mark('next-start');
  await page.waitForTimeout(1500);
  await me.click('#rf-back');
  await page.waitForSelector('#rf-history .rf-chart');
  await me.park(PW * 0.95, PH * 0.6);
  await page.waitForTimeout(600);

  // ---- 6. the privacy line on the setup screen
  await scrollTo(await docTop('.rf-setup p.small.muted') - PH * 0.45, 800);
  mark('privacy');
  { const clip = (b, w) => b && { ...b, w: Math.min(b.w, w) };
    frame('privacy', union(clip(await boxOf('.rf-setup p.small.muted'), 720), clip(await boxOf('#rf-model'), 300), await boxOf('#rf-go')), 1.15, 900, { y: -0.16 }); }
  await page.waitForTimeout(2600);

  // ---- 1. (the opening) the chart, its line drawn in; then the page with the readings
  await scrollTo(await docTop('#rf-history') - 76, 900);
  await page.waitForTimeout(400);
  frame('chart', await boxOf('.rf-chart'), 1.1, 1000);
  frame('history', union(await boxOf('#rf-history h2'), await boxOf('.rf-charts'), await boxOf('.rf-table')), 1.04, 1300);
  await page.evaluate(() => document.querySelectorAll('.rf-chart svg').forEach(s => { s.style.clipPath = 'inset(0 100% 0 0)'; }));
  await page.waitForTimeout(400);
  mark('chart');
  await page.evaluate(() => document.querySelectorAll('.rf-chart svg').forEach(s => s.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], { duration: 2600, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' })));
  await page.waitForTimeout(4200);
  mark('history');
  await page.waitForTimeout(4000);
  mark('end');

  const frames = await rec.stop();
  fs.writeFileSync(path.join(recDir, 'rec.json'), JSON.stringify({ frames, marks, cams }, null, 1));
  const span = frames.at(-1).t - frames[0].t;
  console.log(`recorded ${frames.length} frames in ${span.toFixed(1)} s`);
  if (errors.length) console.warn('errors so far:\n  ' + errors.join('\n  '));
}

/** A camera framing a box (video px) with some room around it (16:9, inside the 1920 x 1080 picture). bias moves the box's
 *  center in the frame: { x, y } as fractions of the frame (leave room for a headline). */
function camFor(b, pad = 1.2, minW = 900, bias = {}) {
  let w = Math.max(minW, b.w * pad, b.h * pad * 16 / 9); w = Math.min(VW, w); const h = w * 9 / 16;
  const cx = b.x + b.w / 2 - (bias.x || 0) * w, cy = b.y + b.h / 2 - (bias.y || 0) * h;
  const x = Math.min(VW - w, Math.max(0, cx - w / 2)), y = Math.min(VH - h, Math.max(0, cy - h / 2));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w) };
}

// ---------------------------------------------------------------- the edit
// The cut is on the music's bars (compose-music.py: the end card's first frame is bar 26 at 52.35 s; the track is 57.4 s).
const BAR = 52.35 / 26, END_BAR = 26, LEN = 57.4, FPS = 30;
const bars = n => n * BAR;
/** The headlines (and the captions): [line, mint words, from bar, to bar, place, small line under it]. */
const LINES = [
  ['Every reading, scored.', 'scored.', 0.1, 2, 'bl', ''],
  ['Watch readers grow.', 'grow.', 2, 4, 'bl', 'Words correct per minute, reading after reading'],
  ['Start at their level.', 'their level.', 4.15, 7, 'bl', ''],
  ['Hand it over. They read.', 'They read.', 7.1, 11, 'bl', ''],
  ['AI marks it. You check it.', 'You check it.', 11.1, 15, 'br', ''],
  ['Know what to read next.', 'next.', 15.1, 18, 'bl', ''],
  ['Switch scales. No rereading.', 'No rereading.', 18.1, 21, 'bl', 'Every level is an estimate.'],
  ['No audio kept or sent.', 'kept or sent.', 21.1, 24, 'bl', 'Speech is turned into words on the device.'],
];
const END_LINE = 'Hear every reader grow. Reading fluency, in Oomba Academy. oomba.ai';

/** The edit list from the recording's marks: segments of source time and the camera's moves, in output seconds. */
function cutList({ marks, cams }) {
  const m = k => { if (!marks[k]) throw new Error(`no mark ${k}`); return marks[k].t; };
  const c = k => { if (!cams[k]) throw new Error(`no camera ${k}`); return cams[k]; };
  const segs = [], moves = [];
  /** out [a, b) (bars) plays source from s0 to s1 (real time when s1 is left out) */
  const seg = (a, b, s0, s1) => { const d = bars(b) - bars(a); if (s1 == null) s1 = s0 + d; segs.push({ a: bars(a), b: bars(b), s0, s1 }); };
  const move = (t, cam, dur = 1) => moves.push({ t, cam, dur });
  const full = { x: 0, y: 0, w: VW };
  // 1. the payoff: the review's numbers, then the chart climbing
  seg(0, 2, m('next') + 0.3);
  move(0, c('tiles2'), 0); move(0.2, c('chart-tiles'), bars(2) - 0.2);
  seg(2, 4, m('chart') - 0.1, m('chart') + 3.9);
  move(bars(2), c('chart'), 0);
  move(bars(3), c('history'), bars(1));
  // 2. set up: class and student (sped up), the list grouped by level, Suggested
  seg(4, 5, m('setup') + 0.4, m('list-go'));
  move(bars(4), c('pickers'), 0);
  seg(5, 6, m('list') - 0.2);
  move(bars(5), c('list'), 0.5);
  seg(6, 7, m('suggest') - 1.6, m('suggest') + 0.8);
  move(bars(6) + 0.3, c('suggest'), 0.9);
  // 3. hand over: Hand over, Start, the passage on the screen while it records, Done, back to the teacher
  seg(7, 8, m('go') - 0.1, m('recording') + 0.2);
  move(bars(7), c('go'), 0);
  move(bars(7) + 0.9, full, 0.5);
  seg(8, 10, m('recording') + 0.3);
  move(bars(8), c('reading'), 1.2);
  seg(10, 11, m('done-go') - 0.4, m('review') + 0.2);
  move(bars(10), full, 0.6);
  // 4. the review: the AI's marks and note, a tap corrects one, Save
  seg(11, 13, m('marks') - 0.1, m('tap-go') + 0.2);
  move(bars(11), c('marks'), 0.5);
  seg(13, 15, m('tap-go') + 0.2, m('saved') + 1.2);
  move(bars(13), c('save'), 1.0);
  // 5. Try next, one tap to the next reading's Start
  seg(15, 17, m('next') - 0.2);
  move(bars(15), c('trynext'), 0.6);
  seg(17, 18, m('next-read-go') - 0.2, m('next-start') + 0.6);
  move(bars(17), c('trynext'), 0); move(bars(17) + 1.0, full, 0.5);
  // 6. the scales: the level again on each
  seg(18, 19, m('scale-go') - 0.2, m('scale-lexile') + 0.2);
  move(bars(18), c('scale-pick'), 0.5);
  seg(19, 21, m('scale-lexile') + 0.2, m('scale-dra') + 1.3);
  move(bars(19), c('scales'), 0.6);
  // 7. privacy
  seg(21, 24, m('privacy') - 0.1, m('privacy') + 2.4);
  move(bars(21), c('privacy'), 0); move(bars(21) + 0.1, { ...c('privacy'), w: c('privacy').w * 0.92, x: c('privacy').x + c('privacy').w * 0.04, y: c('privacy').y + c('privacy').w * 0.0225 }, bars(3));
  // 8. pull back: the student's readings, the whole page
  seg(24, 26, m('history') + 0.2);
  move(bars(24), c('history'), 0); move(bars(24) + 0.2, full, bars(2) - 0.3);
  return { segs, moves };
}
const easeIO = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
/** The camera at time t: the latest move eases from where the camera was when it began (zoom in log space). */
function camAt(moves, t) {
  const lerp = (from, to, k) => {
    const fw = from.w, tw = to.w, w = Math.exp(Math.log(fw) + (Math.log(tw) - Math.log(fw)) * k);
    const fc = { x: from.x + fw / 2, y: from.y + (fw * 9) / 32 }, tc = { x: to.x + tw / 2, y: to.y + (tw * 9) / 32 };
    const cx = fc.x + (tc.x - fc.x) * k, cy = fc.y + (tc.y - fc.y) * k, h = (w * 9) / 16;
    return { x: Math.min(VW - w, Math.max(0, cx - w / 2)), y: Math.min(VH - h, Math.max(0, cy - h / 2)), w };
  };
  const at = (mv, base, t) => lerp(base, mv.cam, mv.dur ? easeIO(Math.max(0, Math.min(1, (t - mv.t) / mv.dur))) : 1);
  let base = moves[0].cam, cur = moves[0].cam;
  for (let i = 1; i < moves.length && moves[i].t <= t; i++) {
    base = i === 1 ? moves[0].cam : at(moves[i - 1], base, moves[i].t);
    cur = at(moves[i], base, t);
  }
  return cur;
}
const playerHtml = () => `<!doctype html><html><head><meta charset="utf-8"><style>${FONT}
html,body{margin:0;width:${VW}px;height:${VH}px;overflow:hidden;background:#161814}
.cam{position:absolute;left:0;top:0;width:${VW}px;height:${VH}px;transform-origin:0 0}
.cam img{width:${VW}px;height:${VH}px;display:block}
.vig{position:absolute;inset:0;background:radial-gradient(120% 95% at 50% 46%,transparent 58%,rgba(20,22,18,.32) 100%)}
.h{position:absolute;display:flex;flex-direction:column;align-items:flex-start;gap:14px;font-family:Brico,system-ui,sans-serif;opacity:0;transform-origin:0 100%}
.h.bl{left:72px;bottom:72px}.h.tl{left:72px;top:64px;transform-origin:0 0}.h.br{right:72px;bottom:72px;align-items:flex-end;transform-origin:100% 100%}
.pill{background:#141414;color:#FFFDF2;font-weight:800;font-size:92px;line-height:1;letter-spacing:-.035em;padding:24px 44px 30px;border-radius:999px;box-shadow:0 18px 50px rgba(0,0,0,.35),0 0 0 3px rgba(255,253,242,.08);white-space:nowrap}
.pill em{font-style:normal;color:#66C792}
.sub{background:#FFFDF2;color:#141414;font-weight:700;font-size:36px;letter-spacing:-.01em;padding:12px 28px 15px;border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.22);margin-left:18px;white-space:nowrap}
#end{position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-family:Brico,system-ui,sans-serif;background:radial-gradient(1300px 780px at 50% 42%,#2b3a30 0%,#161814 72%);color:#FFFDF2;opacity:0}
#end .in{transform-origin:50% 50%}
.logo{width:150px;height:150px;margin:0 auto 46px;border-radius:40px;box-shadow:0 0 120px rgba(102,199,146,.5)}.logo svg{width:150px;height:150px;display:block}
.appmark .am-bg{fill:#66c792}.appmark .am-eyes{fill:none;stroke:#141414}.appmark .am-pupils{fill:#141414}.appmark .am-spark{fill:#ffd23f;stroke:#141414}.wordmark .spark{fill:#ffd23f;stroke:transparent}
h1{margin:0;font-size:112px;line-height:1.02;letter-spacing:-.04em;font-weight:800;max-width:1500px}
h1 em{font-style:normal;color:#66C792}
.epill{display:inline-flex;align-items:center;gap:18px;margin-top:54px;background:#FFFDF2;color:#141414;border-radius:999px;padding:18px 40px 20px;font-size:40px;font-weight:700;letter-spacing:-.015em}
.epill b{font-weight:800}
.url{display:block;margin:40px auto 0;font-size:46px;font-weight:800;letter-spacing:-.02em;color:#a8a596}
#black{position:absolute;inset:0;background:#000;opacity:0}
</style></head><body><div class="cam" id="cam"><img id="img"></div><div class="vig"></div>
${LINES.map(([l, mint, , , place, sub], i) => `<div class="h ${place}" id="h${i}"><span class="pill">${l.replace(mint, `<em>${mint}</em>`)}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</div>`).join('')}
<div id="end"><div class="in"><div class="logo" id="elogo">${BRAND.mark}</div><h1 id="eh1">Hear every reader <em>grow.</em></h1>
<span class="epill" id="epill"><b>Reading fluency</b> in Oomba Academy</span><span class="url" id="eword">oomba.ai</span></div></div><div id="black"></div>
<script>
const $ = id => document.getElementById(id);
const clamp = v => Math.max(0, Math.min(1, v)), out = k => 1 - Math.pow(1 - k, 3), back = k => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
let shown = '';
window.frame = async s => {
  if (s.src && s.src !== shown) { const im = $('img'); im.src = s.src; await im.decode().catch(() => {}); shown = s.src; }
  const z = ${VW} / s.cam.w; $('cam').style.transform = 'scale(' + z + ') translate(' + (-s.cam.x) + 'px,' + (-s.cam.y) + 'px)';
  s.lines.forEach((L, i) => { const e = $('h' + i); const a = clamp((s.t - L[0]) / 0.28), b = clamp((L[1] - s.t) / 0.3);
    e.style.opacity = Math.min(a, b); e.style.transform = 'scale(' + (0.9 + 0.1 * back(a)) + ')'; });
  const E = s.end; // end card: fade in over 0.3 s before its bar, then its parts
  $('end').style.opacity = clamp((s.t - (E - 0.3)) / 0.3);
  const k = s.t - E;
  $('elogo').style.transform = 'scale(' + (k < 0 ? 0.6 : 0.6 + 0.4 * back(clamp(k / 0.45))) + ')'; $('elogo').style.opacity = clamp(k / 0.2);
  $('eh1').style.opacity = clamp((k - 0.15) / 0.4); $('eh1').style.transform = 'translateY(' + (30 * (1 - out(clamp((k - 0.15) / 0.5)))) + 'px)';
  const p = k - ${BAR.toFixed(4)} * 0.6;
  $('epill').style.opacity = clamp(p / 0.3); $('epill').style.transform = 'scale(' + (p < 0 ? 0.9 : 0.9 + 0.1 * back(clamp(p / 0.35))) + ')';
  $('eword').style.opacity = clamp((p - 0.3) / 0.4);
  document.querySelector('#end .in').style.transform = 'scale(' + (1 + 0.02 * clamp(k / 5)) + ')';
  $('black').style.opacity = clamp((s.t - (s.len - 1.5)) / 1.5);
};
</script></body></html>`;

async function renderVideo({ open, ctxs, BASE, T }) {
  const OUT = VIDEO, recDir = path.join(OUT, 'rec');
  const R = JSON.parse(fs.readFileSync(path.join(recDir, 'rec.json'), 'utf8'));
  const { segs, moves } = cutList(R);
  const frames = R.frames, ts = frames.map(f => f.t);
  const frameAt = t => { let lo = 0, hi = ts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid - 1; } return frames[lo].file; };
  const outDir = path.join(OUT, 'frames'); fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
  const { ctx, page } = await open(T, null, { w: VW, h: VH, dpr: 1, label: 'player' }); ctxs.push(ctx);
  await page.route(`${BASE}/__src/**`, r => r.fulfill({ path: path.join(recDir, path.basename(new URL(r.request().url()).pathname)), contentType: 'image/jpeg' }));
  await page.route(`${BASE}/__player`, r => r.fulfill({ contentType: 'text/html', body: playerHtml() }));
  await page.goto(`${BASE}/__player`); await page.evaluate(() => document.fonts.ready);
  const lines = LINES.map(([, , a, b]) => [bars(a), bars(b) - 0.25]);
  const N = Math.round(LEN * FPS), t0 = Date.now();
  for (let n = 0; n < N; n++) {
    const t = n / FPS, sg = segs.find(s => t >= s.a && t < s.b) || segs.at(-1);
    const src = t < bars(END_BAR) + 0.05 ? frameAt(sg.s0 + ((t - sg.a) / (sg.b - sg.a)) * (sg.s1 - sg.s0)) : null;
    await page.evaluate(s => window.frame(s), { t, src: src ? `/__src/${src}` : null, cam: camAt(moves, t), lines, end: bars(END_BAR), len: LEN });
    await page.screenshot({ path: path.join(outDir, `${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 93 });
    if (n % 150 === 0) console.log(`frame ${n}/${N} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  // ---- the files: the music, the mp4, the poster, the captions
  let src = MUSIC_ARG;
  if (!src) { src = path.join(OUT, 'music-raw.wav'); if (!fs.existsSync(src)) execFileSync('python3', [path.join(ROOT, 'scripts/demo-video/compose-music.py'), src], { stdio: 'inherit' }); }
  const music = path.join(OUT, 'music.wav');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-t', LEN.toFixed(3), '-i', src, '-af', `aformat=sample_rates=48000:channel_layouts=stereo,afade=t=out:st=${(LEN - 1.5).toFixed(3)}:d=1.5,loudnorm=I=-16:TP=-1.5:LRA=11`, '-ar', '48000', music]);
  const mp4 = path.join(OUT, `${NAME}.mp4`), log = path.join(OUT, 'x264');
  const vin = ['-framerate', String(FPS), '-i', path.join(outDir, '%05d.jpg')];
  const venc = ['-c:v', 'libx264', '-preset', 'slower', '-b:v', `${KBPS}k`, '-maxrate', `${Math.round(KBPS * 1.8)}k`, '-bufsize', `${KBPS * 3}k`, '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1', '-g', '60', '-passlogfile', log];
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...vin, ...venc, '-pass', '1', '-an', '-f', 'mp4', '/dev/null']);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...vin, '-i', music, ...venc, '-pass', '2', '-c:a', 'aac', '-b:a', '112k', '-shortest', '-movflags', '+faststart', mp4]);
  // the poster: the opening's numbers, with its headline
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(outDir, `${String(Math.round(bars(1.6) * FPS)).padStart(5, '0')}.jpg`), '-vf', 'scale=1280:-2', '-q:v', '3', path.join(OUT, `${NAME}-poster.jpg`)]);
  const vtt = s => { const ms = Math.round(s * 1000); return `${String(Math.floor(ms / 3600e3)).padStart(2, '0')}:${String(Math.floor(ms / 60e3) % 60).padStart(2, '0')}:${((ms / 1000) % 60).toFixed(3).padStart(6, '0')}`; };
  const cues = [...LINES.map(([l, , a, b, , sub]) => [bars(a), bars(b) - 0.25, sub ? `${l} ${sub}` : l]), [bars(END_BAR), LEN, END_LINE]];
  fs.writeFileSync(path.join(OUT, `${NAME}.en.vtt`), `WEBVTT\n\n${cues.map(([a, b, l], i) => `${i + 1}\n${vtt(a)} --> ${vtt(b)}\n${l}`).join('\n\n')}\n`);
  for (const f of fs.readdirSync(OUT)) if (f.startsWith('x264')) fs.rmSync(path.join(OUT, f));
  const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4], { encoding: 'utf8' }));
  console.log(`${mp4}  ${dur.toFixed(2)} s  ${(fs.statSync(mp4).size / 1048576).toFixed(2)} MB`);
}

if (!process.env.FLUENCY_PROMO_CHILD) {
  if (!VIDEO) { console.error('Usage: node scripts/fluency-promo.mjs --video dir [--render-only] [--kbps N] [--music file]'); process.exit(1); }
  if (MUSIC_ARG && !fs.existsSync(MUSIC_ARG)) { console.error(`No music file at ${MUSIC_ARG}.`); process.exit(1); }
  fs.mkdirSync(VIDEO, { recursive: true });
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'fluency-promo-'));
  const env = { ...process.env, FLUENCY_PROMO_CHILD: '1', BRB_DB: ':memory:', BRB_DATA_DIR: DATA, BRB_SILENT: '1', LOG_REQUESTS: '0', BRB_SNAPSHOTS: '0',
    ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STRIPE_API_KEY: '', BILLING_PUBLIC: '', READING_FLUENCY: '1', COMPANION: '0' };
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...args], { cwd: ROOT, env, stdio: 'inherit' });
  child.on('exit', code => { fs.rmSync(DATA, { recursive: true, force: true }); process.exit(code ?? 1); });
} else {
  main().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
}
