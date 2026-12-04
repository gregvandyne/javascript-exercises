#!/usr/bin/env node
// The Reading fluency promo: an about 57 s video of the Reading fluency teaching tool (/teach/reading-fluency, behind
// READING_FLUENCY). A title card says what it is (two bars), then the six steps in order, each numbered and 4 to 6 s:
// 1. pick a student and a passage (the list grouped by level, the student's level Suggested), 2. hand over the device,
// 3. they read from the screen (the passage in large type while it records, Done), 4. AI marks it, you check it (the
// note, "shocked" heard as "shook" and a skipped "the" up close, a tap corrects a mark, Save), 5. see the scores (words
// correct per minute, accuracy with its band and the estimated level up close), 6. know what to read next (Try next
// starts the next reading). Then the growth chart, the four scales (the level said again, no rereading), a privacy card
// and the end card (where it is: Teaching tools > Reading fluency, and oomba.ai; no "free" claim).
// --reel makes the vertical cut for reels (1080 x 1920), filmed again in a phone-sized page with the headlines in the
// middle band, clear of a reel's top ~250 px and bottom ~400 px.
//
// Built like scripts/hub-promo.mjs: the real app on a throwaway in-memory database (READING_FLUENCY on), driven by
// Playwright with a drawn pointer, a virtual camera (crops of the recording, eased between framings), big brand
// headlines (Bricolage Grotesque, cream on the dark ink pill, a mint accent; no caption bar) that also go to a .en.vtt,
// cuts on the music's bars, two-pass H.264 and a poster (the title card). Everything is made up: Ms. Okafor at Juniper
// Hill Demo School and a class that appears only by its Oomba names; SunnyHeron is the reader.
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
//   - The chart's line is drawn in from left to right once (a clip on the real chart's SVG).
//
// The recording is a run of the page's own screenshots (1280 x 720 CSS px at deviceScaleFactor 2, so 2560 x 1440; the
// reel 360 x 640 at 3, so 1080 x 1920; about 25 a second through CDP), each with the time it was taken, and marks for
// each moment. The edit (cutList) plays stretches of it (sped up where the app waits) through a page with the camera,
// the headlines and the cards (playerHtml), frame by frame at 30 fps.
// The music is the original synthesized track (scripts/demo-video/compose-music.py: 119.2 BPM, the end card on bar 26),
// made into dir/music-raw.wav when --music is not given.
//
// Usage: node scripts/fluency-promo.mjs --video dir [--reel] [--render-only] [--kbps N] [--music file]
//   writes dir/oomba-reading-fluency.mp4 (1080p, about 7 MB at the default 900 kbps), -poster.jpg and .en.vtt, or with
//   --reel dir/oomba-reading-fluency-reel.mp4 (1080 x 1920, 1700 kbps, about 13 MB) and the rest; copy the mp4s and
//   posters (and the wide cut's .en.vtt) to public/video. Use a separate dir for each.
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
const REEL = args.includes('--reel');
const NAME = REEL ? 'oomba-reading-fluency-reel' : 'oomba-reading-fluency';
const KBPS = Number(opt('--kbps') || (REEL ? 1700 : 900));
const MUSIC_ARG = opt('--music') ? path.resolve(opt('--music')) : null;
/** The video (1920 x 1080; the reel 1080 x 1920) and the page filmed (1280 x 720 CSS px at 2x; the reel a phone, 360 x 640
 *  at 3x): the camera works in video px (K per CSS px). */
const VW = REEL ? 1080 : 1920, VH = REEL ? 1920 : 1080, PW = REEL ? 360 : 1280, PH = REEL ? 640 : 720, DPR = REEL ? 3 : 2, K = VW / PW, AR = VH / VW;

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
  const { q, uid, qa } = await import(R + 'server/db.js');
  const { createUser, getUser } = await import(R + 'server/auth.js');
  const S = await import(R + 'server/services/schools.js');
  const C = await import(R + 'public/js/reading-fluency-core.js');
  const ST = await import(R + 'server/services/reading-fluency-starters.js');
  const boss = await createUser({ username: 'FluencyPromoBoss', password: 'fluency-promo-secret-1', role: 'admin' });
  const school = (await S.createSchool(boss, { name: 'Juniper Hill Demo School' })).school;
  const T = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms. Okafor', role: 'teacher' })).user.id);
  await qa.run("UPDATE users SET display_name='Ms. Okafor', avatar='🦉', color='#1F9D63' WHERE id=?", T.id);
  const cls = (await S.createClass(boss, school.id, { name: 'Room 7 · Grade 3', grade: '3', teacherId: T.id })).class;
  await S.createClass(boss, school.id, { name: 'Room 9 · Grade 4', grade: '4', teacherId: T.id });
  const kids = {};
  for (const n of [READER, ...CLASSMATES]) {
    const u = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: n, grade: '3' })).user.id);
    await S.addToClass(boss, cls.id, u.id);
    await qa.run('UPDATE users SET display_name=? WHERE id=?', n, u.id);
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
    await qa.run(`INSERT INTO reading_fluency(id, class_id, student_id, teacher_id, passage_id, starter_id, passage_title, word_count, attempted, seconds, marks, marked_by, ai, ai_note, passage_levels, class_grade, read_at, updated_at)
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
  const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c.split('='); };
  const { chromium } = await import('playwright');
  const { launchOptions } = await import(R + 'scripts/chromium.js');
  const browser = await chromium.launch(launchOptions({ args: ['--no-sandbox', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'] }));
  const errors = [];
  const open = async (who, url, { w = PW, h = PH, dpr = DPR, label = '', init = [] } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, locale: 'en-US', colorScheme: 'light', timezoneId: 'America/New_York' });
    for (const [fn, arg] of init) await ctx.addInitScript(fn, arg);
    const [n, v] = await cookieOf(who.id);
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
  /** Frame a box (CSS px) for the camera: the video's shape with room around it, in video px. */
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

  // the sticky top bar's height: a scroll puts what it shows just under it
  const TOP = await page.evaluate(() => document.querySelector('.topbar')?.getBoundingClientRect().height || 64);
  /** The box of an element's text itself (a paragraph's box is the whole width; its words are what is framed). */
  const textOf = async css => page.evaluate(css => {
    const e = document.querySelector(css); if (!e) return null;
    const r = document.createRange(); r.selectNodeContents(e); const rs = [...r.getClientRects()].filter(x => x.width > 1);
    if (!rs.length) return null;
    const x = Math.min(...rs.map(q => q.left)), y = Math.min(...rs.map(q => q.top));
    return { x, y, w: Math.max(...rs.map(q => q.right)) - x, h: Math.max(...rs.map(q => q.bottom)) - y };
  }, css);
  const words = async (...ns) => union(...(await Promise.all(ns.map(n => boxOf(`.rf-w[data-w="${n}"]`)))));
  // the class is set before the recording starts (it is the teacher's first; the shot opens on the student)
  await page.selectOption('#rf-class', cls.id);
  await page.waitForTimeout(500);
  /** The phone: what a shot is about goes near the top of the screen (above the reel's headline band). */
  const reelTop = async (css, off = 24) => { if (REEL) { await scrollTo((await docTop(css)) - TOP - off, 600); await page.waitForTimeout(150); } };
  await reelTop('#rf-setup-h', 12);

  const rec = await recorder(page, recDir);
  await page.waitForTimeout(500);

  // ---- 1. pick a student, then the passage (the list grouped by level, the student's level Suggested)
  mark('setup');
  frame('pickers', union(await boxOf('.rf-pickers'), await boxOf('#rf-setup-h')), 1.15, 1100);
  await page.waitForTimeout(800);
  mark('pick-student');
  await pickFrom('#rf-student', W0.kid.id, 7);
  await page.waitForSelector('#rf-suggest .rf-suggest');
  await page.waitForFunction(() => !!document.getElementById('rf-passage')?.value);
  await page.waitForTimeout(500);
  await reelTop('label[for="rf-passage"]', 12);
  mark('list-go');
  // the list, open at the student's level (Suggested); the starter at N picked
  {
    await me.point('#rf-passage');
    await page.evaluate(([id, rows]) => {
      const s = document.querySelector('#rf-passage'), r = s.getBoundingClientRect();
      const ph = document.createElement('div'); ph.id = 'promo-ph'; ph.style.height = `${r.height}px`; s.before(ph);
      Object.assign(s.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, zIndex: 9000, height: 'auto', boxShadow: '0 12px 30px rgba(0,0,0,.18)', background: 'var(--card, #fff)' });
      s.size = rows;
      const o = [...s.options].find(x => x.value === id); if (o) s.scrollTop = Math.max(0, o.offsetTop - s.clientHeight * 0.55);
    }, [gogo.id, REEL ? 11 : 14]);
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
  await reelTop('#rf-suggest', 12);
  mark('suggest');
  frame('suggest', union(await boxOf('#rf-suggest'), await boxOf('.rf-passage-card > p'), await boxOf('.rf-pickers')), 1.08, 1100);
  await page.waitForTimeout(1800);

  // ---- 2. hand over the device: Hand over, the student's Start; 3. they read from the screen (large type), Done
  await scrollTo((await docTop('#rf-go')) - PH * (REEL ? 0.3 : 0.55));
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

  // ---- 4. AI marks it, you check it: the note, two slips up close, a tap corrects one, Save
  await scrollTo((await docTop('.rf-note')) - TOP - (REEL ? 60 : 14), 900);
  await me.park(PW * 0.92, PH * 0.97);
  mark('marks');
  // (in the wide cut the note's first sentence, the slips shown next, fills the frame)
  { const nt = await textOf('.rf-note p'); if (!REEL) nt.w = Math.min(nt.w, nt.w * 0.66);
    frame('note', union(await textOf('.rf-note b'), nt), 1.06, 800, { y: -0.18 }); }
  // "shocked" (heard "shook") and the skipped "the", with the words around them (on the phone, scrolled up to them)
  await page.waitForTimeout(1900);
  await reelTop('.rf-w[data-w="19"]', 30);
  mark('slips');
  frame('slips1', await words(19, 20, 21), 1.25, 620, { y: -0.12 });
  frame('slips2', await words(31, 32, 33, 34, 35), 1.25, 620, { y: -0.12 });
  await page.waitForTimeout(2900);
  await reelTop(`.rf-w[data-w="${TAP}"]`, 30);
  frame('tap', union(await words(TAP, 66, 67), await boxOf('#rf-save-marks')), 1.2, 900, { x: 0.12, y: -0.08 });
  mark('tap-go');
  await me.click(`.rf-w[data-w="${TAP}"]`);
  mark('tapped');
  await page.waitForTimeout(800);
  // (on the phone, Save is further down: the page goes to it)
  if (REEL) await scrollTo((await docTop('#rf-save-marks')) - 300, 500);
  await me.click('#rf-save-marks');
  await page.waitForFunction(() => document.getElementById('rf-save-marks')?.disabled);
  mark('saved');
  await page.waitForTimeout(1400);

  // ---- 5. the scores (up close: words correct per minute, accuracy with its band, the estimated level)
  await scrollTo(0, 900);
  await reelTop('.rf-tiles', 40);
  await me.park(PW * 0.97, PH * 0.97);
  await page.waitForTimeout(500);
  mark('next');
  const tiles = await page.evaluate(() => [...document.querySelectorAll('.rf-tile')].slice(0, 3).map(e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }));
  let levelText = await textOf('.rf-level');
  const scores = union(tiles[0], tiles[1], levelText);
  if (!REEL && tiles[2] && Math.abs(tiles[2].y - tiles[0].y) < 2) {
    // the camera stops just short of the third tile (words per minute), so only the two numbers and the level show
    const right = tiles[2].x - 4, left = Math.max(0, tiles[0].x - (right - (tiles[1].x + tiles[1].w))), w = right - left;
    cams.results = { x: Math.round(left * K), y: Math.round(Math.max(0, (scores.y - 10) * K)), w: Math.round(w * K) };
  } else frame('results', union(tiles[0], tiles[1]), 1.1, 700);
  frame('trynext', union(levelText, await textOf('.rf-next p'), await boxOf('#rf-next-read')), 1.12, 900, { y: -0.12 });
  await page.waitForTimeout(REEL ? 1600 : 2200);
  // the phone: then the level, scrolled up under the numbers (it stays there for the scales)
  if (REEL) {
    await reelTop('.rf-level', 40);
    levelText = await textOf('.rf-level');
    frame('level', union(levelText, await textOf('.rf-levels p:nth-of-type(2)')), 1.08, 700);
  }
  mark('level');
  await page.waitForTimeout(REEL ? 1400 : 0);

  // ---- the scales: the same reading's level said again on each (the camera stays on the level)
  let lv = await textOf('.rf-level');
  mark('scale-fp');
  await page.waitForTimeout(1400);
  for (const s of ['lexile', 'atos', 'dra']) {
    await page.selectOption('#rf-scale', s);
    await page.waitForTimeout(120);
    mark(`scale-${s}`);
    lv = union(lv, await textOf('.rf-level'));
    await page.waitForTimeout(1380);
  }
  frame('scale', lv, 1.1, 820, { y: -0.14 });
  await page.selectOption('#rf-scale', 'fp');
  await page.waitForTimeout(600);

  // ---- 6. know what to read next: the pointer to Try next, one tap starts the next reading (the student's Start
  // screen for it); the teacher goes back instead
  if (REEL) { await reelTop('.rf-next', 40); frame('trynext', union(await textOf('.rf-next p'), await boxOf('#rf-next-read')), 1.12, 900); }
  mark('trynext');
  await me.point('#rf-next-read', { press: false });
  await page.waitForTimeout(2000);
  mark('next-read-go');
  await me.click('#rf-next-read');
  await page.waitForSelector('#rf-start');
  mark('next-start');
  await page.waitForTimeout(1500);
  await me.click('#rf-back');
  await page.waitForSelector('#rf-history .rf-chart');
  await me.park(PW * 0.97, PH * 0.6);
  await page.waitForTimeout(600);

  // ---- growth: the chart, its line drawn in; then the student's readings
  await scrollTo((await docTop('#rf-history')) - TOP - 12, 900);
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

/** A camera framing a box (video px) with some room around it (the video's shape, inside the picture). bias moves the
 *  box's center in the frame: { x, y } as fractions of the frame (room for a headline). In the reel the box goes in the
 *  upper middle (the headline sits under it, both clear of the app's top and bottom bands), whatever the bias. */
function camFor(b, pad = 1.2, minW = 900, bias = {}) {
  if (REEL) minW *= 0.6;
  // the reel's box fits in the band from 13% to 61% of the frame's height
  let w = Math.max(minW, b.w * pad, (b.h * pad) / AR / (REEL ? 0.48 : 1)); w = Math.min(VW, w); const h = w * AR;
  const bx = REEL ? 0 : bias.x || 0, by = REEL ? -0.13 : bias.y || 0;
  const cx = b.x + b.w / 2 - bx * w, cy = b.y + b.h / 2 - by * h;
  const x = Math.min(VW - w, Math.max(0, cx - w / 2)), y = Math.min(VH - h, Math.max(0, cy - h / 2));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w) };
}

// ---------------------------------------------------------------- the edit
// The cut is on the music's bars (compose-music.py: the end card's first frame is bar 26 at 52.35 s; the track is 57.4 s).
const BAR = 52.35 / 26, END_BAR = 26, LEN = 57.4, FPS = 30;
const bars = n => n * BAR;
const INTRO_BARS = 2;   // the title card: bars 0 to 2 (the track's quiet intro)
const INTRO = { title: 'Reading fluency', sub: 'in Oomba Academy', line: 'A student reads a passage aloud. You get words correct per minute, accuracy and an estimated reading level.' };
/** The headlines (and the captions): [line, mint words, from bar, to bar, place (16:9), small line under it]. The six
 *  steps are numbered, each 4 to 6 s. */
const LINES = [
  ['1. Pick a student and a passage', '1.', 2.05, 4.75, 'bl', ''],
  ['2. Hand over the device', '2.', 4.8, 6.5, 'bl', ''],
  ['3. They read from the screen', '3.', 6.55, 9, 'bl', ''],
  ['4. AI marks it. You check it.', '4.', 9.05, 12.5, 'br', ''],
  ['5. See the scores', '5.', 12.55, 14.5, 'bl', 'WCPM: words correct per minute'],
  ['6. Know what to read next', '6.', 14.55, 17, 'bl', ''],
  ['Watch readers grow.', 'grow.', 17.05, 20, 'bl', 'Words correct per minute, reading after reading'],
  ['Switch scales. No rereading.', 'No rereading.', 20.05, 23, 'bl', 'Every level is an estimate.'],
];
const PRIVACY_BAR = 23;   // the privacy card: bars 23 to 26
const PRIVACY = { title: 'No audio kept or sent.', mint: 'kept or sent.', line: 'Speech is turned into words on the device.', small: 'The AI gets only the passage and the words it heard.' };
const INTRO_LINE = `${INTRO.title}, ${INTRO.sub}. ${INTRO.line}`;
const PRIVACY_LINE = `${PRIVACY.title} ${PRIVACY.line} ${PRIVACY.small}`;
const END_LINE = 'Hear every reader grow. Reading fluency, in Oomba Academy. Teaching tools > Reading fluency. oomba.ai';

/** The edit list from the recording's marks: segments of source time and the camera's moves, in output seconds. */
function cutList({ marks, cams }) {
  const m = k => { if (!marks[k]) throw new Error(`no mark ${k}`); return marks[k].t; };
  const c = k => { if (!cams[k]) throw new Error(`no camera ${k}`); return cams[k]; };
  const segs = [], moves = [];
  /** out [a, b) (bars) plays source from s0 to s1 (real time when s1 is left out) */
  const seg = (a, b, s0, s1) => { const d = bars(b) - bars(a); if (s1 == null) s1 = s0 + d; segs.push({ a: bars(a), b: bars(b), s0, s1 }); };
  /** the output time of a source time in the latest segment */
  const outOf = st => { const s = segs.at(-1); return s.a + ((st - s.s0) / (s.s1 - s.s0)) * (s.b - s.a); };
  const move = (t, cam, dur = 1) => moves.push({ t, cam, dur });
  const full = { x: 0, y: 0, w: VW };
  /** the same framing, a little closer (a slow push) */
  const closer = (cam, f = 0.94) => ({ x: cam.x + (cam.w * (1 - f)) / 2, y: cam.y + (cam.w * AR * (1 - f)) / 2, w: cam.w * f });
  // 0. the title card, over a still of the first shot
  seg(0, 2, m('setup') + 0.3, m('setup') + 0.3);
  move(0, c('pickers'), 0);
  // 1. pick a student (sped up), the list grouped by level, Suggested
  seg(2, 3, m('pick-student') - 0.2, m('list-go'));
  seg(3, 4, m('list') - 0.2);
  move(bars(3), c('list'), 0.5);
  seg(4, 4.75, m('suggest') - 0.3, m('suggest') + 1.3);
  move(bars(4) + 0.1, c('suggest'), 0.7);
  // 2. hand over: Hand over, the student's Start screen, Start
  seg(4.75, 6.5, m('go') - 0.2, m('recording') + 0.2);
  move(bars(4.75), c('go'), 0);
  move(outOf(m('start-screen')) - 0.15, full, 0.5);
  // 3. the passage on the screen while it records, then Done
  seg(6.5, 8.25, m('recording') + 0.3);
  move(bars(6.5) - 0.3, c('reading'), 0.8);
  move(bars(6.5) + 0.6, closer(c('reading'), 0.95), bars(1.75) - 0.6);
  seg(8.25, 9, m('done-go') - 0.3, m('thanks') + 0.6);
  move(bars(8.25), full, 0);
  // 4. the AI's note, two slips up close ("shocked" heard as "shook", the skipped "the"), a tap corrects one, Save
  seg(9, 9.75, m('marks') - 0.05);
  move(bars(9), c('note'), 0);
  seg(9.75, 11, m('slips') - 0.1);
  move(bars(9.75), c('slips1'), 0.6);
  move(bars(10.35), c('slips2'), 0.6);
  seg(11, 12.5, m('tap-go') - 0.1, m('saved') + 0.6);
  move(bars(11), c('tap'), 0.6);
  // 5. the scores, up close
  if (cams.level) {
    // the phone: the two numbers, then the level (the page scrolled up to it)
    seg(12.5, 13.5, m('next') + 0.3, m('next') + 1.3);
    move(bars(12.5), c('results'), 0);
    seg(13.5, 14.5, m('level') + 0.1, m('level') + 1.3);
    move(bars(13.5), c('level'), 0);
  } else {
    seg(12.5, 14.5, m('next') + 0.3, m('next') + 1.9);
    move(bars(12.5), c('results'), 0); move(bars(12.5) + 0.05, closer(c('results'), 0.95), bars(2) - 0.1);
  }
  // 6. Try next, one tap to the next reading's Start
  seg(14.5, 15.75, m('trynext') - 0.3);
  move(bars(14.5), c('trynext'), 0);
  seg(15.75, 17, m('next-read-go') - 0.1, m('next-start') + 1.4);
  move(outOf(m('next-start')) - 0.15, full, 0.5);
  // growth: the chart climbing, then the readings
  seg(17, 18.5, m('chart') - 0.1, m('chart') + 3.0);
  move(bars(17), c('chart'), 0);
  seg(18.5, 20, m('history') + 0.2);
  move(bars(18.5), c('history'), 0.8);
  // the scales: the level again on each, up close
  seg(20, 23, m('scale-fp') - 0.1, m('scale-dra') + 1.45);
  move(bars(20), c('scale'), 0); move(bars(20) + 0.05, closer(c('scale'), 0.96), bars(3) - 0.1);
  // the privacy card (over a still) and the end card
  seg(23, 26, m('end') - 0.1, m('end') - 0.1);
  move(bars(23), full, 0);
  return { segs, moves };
}
const easeIO = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
/** The camera at time t: the latest move eases from where the camera was when it began (zoom in log space). */
function camAt(moves, t) {
  const lerp = (from, to, k) => {
    const fw = from.w, tw = to.w, w = Math.exp(Math.log(fw) + (Math.log(tw) - Math.log(fw)) * k);
    const fc = { x: from.x + fw / 2, y: from.y + (fw * AR) / 2 }, tc = { x: to.x + tw / 2, y: to.y + (tw * AR) / 2 };
    const cx = fc.x + (tc.x - fc.x) * k, cy = fc.y + (tc.y - fc.y) * k, h = w * AR;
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
/** The reel's look: headlines centered in the middle band (clear of the app's top ~250 px and bottom ~400 px), wrapping,
 *  and the cards narrower. */
const REEL_CSS = `
.h.c{left:70px;right:70px;bottom:440px;align-items:center;text-align:center;transform-origin:50% 100%}
.pill{font-size:80px;line-height:1.06;white-space:normal;max-width:940px;border-radius:56px;padding:26px 46px 32px}
.sub{font-size:42px;line-height:1.2;white-space:normal;max-width:900px;margin-left:0;border-radius:40px;padding:14px 30px 17px}
h1,#intro h1{font-size:124px;max-width:940px;margin-inline:auto}
.iline{max-width:900px;font-size:48px}
.pline{max-width:900px}
.epill{font-size:42px}
.path{font-size:40px}`;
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
.card{position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-family:Brico,system-ui,sans-serif;background:radial-gradient(1300px 780px at 50% 42%,#2b3a30 0%,#161814 72%);color:#FFFDF2;opacity:0}
.card .in{transform-origin:50% 50%;display:flex;flex-direction:column;align-items:center}
.logo{width:150px;height:150px;margin:0 auto 46px;border-radius:40px;box-shadow:0 0 120px rgba(102,199,146,.5)}.logo svg{width:150px;height:150px;display:block}
.appmark .am-bg{fill:#66c792}.appmark .am-eyes{fill:none;stroke:#141414}.appmark .am-pupils{fill:#141414}.appmark .am-spark{fill:#ffd23f;stroke:#141414}.wordmark .spark{fill:#ffd23f;stroke:transparent}
h1{margin:0;font-size:112px;line-height:1.02;letter-spacing:-.04em;font-weight:800;max-width:1500px}
h1 em{font-style:normal;color:#66C792}
.epill{display:inline-flex;align-items:center;gap:18px;margin-top:54px;background:#FFFDF2;color:#141414;border-radius:999px;padding:18px 40px 20px;font-size:40px;font-weight:700;letter-spacing:-.015em}
.epill b{font-weight:800}
.path{display:inline-flex;margin-top:34px;padding:14px 34px 16px;border-radius:999px;border:3px solid rgba(255,253,242,.35);font-size:38px;font-weight:700;letter-spacing:-.015em;color:#FFFDF2}
.url{display:block;margin:30px auto 0;font-size:46px;font-weight:800;letter-spacing:-.02em;color:#a8a596}
#black{position:absolute;inset:0;background:#000;opacity:0}
#intro{opacity:1}
#intro .logo{width:120px;height:120px;margin:0 auto 40px;border-radius:32px}#intro .logo svg{width:120px;height:120px}
#intro h1{font-size:136px}
#intro .epill{margin-top:34px}
.iline{max-width:1320px;margin:50px auto 0;font-size:46px;line-height:1.3;font-weight:600;letter-spacing:-.015em;color:#d9d6c6}
.pline{max-width:1320px;margin:46px auto 0;font-size:54px;line-height:1.25;font-weight:700;letter-spacing:-.02em;color:#FFFDF2}
.psmall{max-width:1100px;margin:30px auto 0;font-size:38px;line-height:1.3;font-weight:600;color:#a8a596}
${REEL ? REEL_CSS : ''}
</style></head><body><div class="cam" id="cam"><img id="img"></div><div class="vig"></div>
${LINES.map(([l, mint, , , place, sub], i) => `<div class="h ${REEL ? 'c' : place}" id="h${i}"><span class="pill">${l.replace(mint, `<em>${mint}</em>`)}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</div>`).join('')}
<div class="card" id="intro"><div class="in"><div class="logo" id="ilogo">${BRAND.mark}</div><h1 id="ih1">${INTRO.title}</h1>
<span class="epill" id="ipill">${INTRO.sub}</span><p class="iline" id="iline">${INTRO.line}</p></div></div>
<div class="card" id="priv"><div class="in"><h1 id="ph1">${PRIVACY.title.replace(PRIVACY.mint, `<em>${PRIVACY.mint}</em>`)}</h1>
<p class="pline" id="pline">${PRIVACY.line}</p><p class="psmall" id="psmall">${PRIVACY.small}</p></div></div>
<div class="card" id="end"><div class="in"><div class="logo" id="elogo">${BRAND.mark}</div><h1 id="eh1">Hear every reader <em>grow.</em></h1>
<span class="epill" id="epill"><b>Reading fluency</b> in Oomba Academy</span><span class="path" id="epath">Teaching tools&nbsp;&nbsp;›&nbsp;&nbsp;Reading fluency</span><span class="url" id="eword">oomba.ai</span></div></div><div id="black"></div>
<script>
const $ = id => document.getElementById(id);
const clamp = v => Math.max(0, Math.min(1, v)), out = k => 1 - Math.pow(1 - k, 3), back = k => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const rise = (id, k, d = 30) => { $(id).style.opacity = clamp(k / 0.4); $(id).style.transform = 'translateY(' + (d * (1 - out(clamp(k / 0.5)))) + 'px)'; };
let shown = '';
window.frame = async s => {
  if (s.src && s.src !== shown) { const im = $('img'); im.src = s.src; await im.decode().catch(() => {}); shown = s.src; }
  const z = ${VW} / s.cam.w; $('cam').style.transform = 'scale(' + z + ') translate(' + (-s.cam.x) + 'px,' + (-s.cam.y) + 'px)';
  s.lines.forEach((L, i) => { const e = $('h' + i); const a = clamp((s.t - L[0]) / 0.28), b = clamp((L[1] - s.t) / 0.3);
    e.style.opacity = Math.min(a, b); e.style.transform = 'scale(' + (0.9 + 0.1 * back(a)) + ')'; });
  // the title card: its parts in, held, then it fades to the first shot at its last bar
  const I = s.intro;
  $('intro').style.opacity = clamp((I - s.t) / 0.35);
  $('ilogo').style.opacity = clamp(s.t / 0.25); $('ilogo').style.transform = 'scale(' + (0.6 + 0.4 * back(clamp(s.t / 0.45))) + ')';
  rise('ih1', s.t - 0.15);
  $('ipill').style.opacity = clamp((s.t - 0.45) / 0.3);
  rise('iline', s.t - 0.8, 18);
  document.querySelector('#intro .in').style.transform = 'scale(' + (1 + 0.02 * clamp(s.t / I)) + ')';
  // the privacy card: fades in over 0.3 s on its bar, its lines in turn; the end card covers it
  const P = s.priv, q = s.t - P;
  $('priv').style.opacity = clamp((q + 0.3) / 0.3);
  rise('ph1', q - 0.05); rise('pline', q - 0.6, 18); rise('psmall', q - 1.2, 14);
  document.querySelector('#priv .in').style.transform = 'scale(' + (1 + 0.02 * clamp(q / 6)) + ')';
  const E = s.end; // end card: fade in over 0.3 s before its bar, then its parts
  $('end').style.opacity = clamp((s.t - (E - 0.3)) / 0.3);
  const k = s.t - E;
  $('elogo').style.transform = 'scale(' + (k < 0 ? 0.6 : 0.6 + 0.4 * back(clamp(k / 0.45))) + ')'; $('elogo').style.opacity = clamp(k / 0.2);
  rise('eh1', k - 0.15);
  const p = k - ${BAR.toFixed(4)} * 0.6;
  $('epill').style.opacity = clamp(p / 0.3); $('epill').style.transform = 'scale(' + (p < 0 ? 0.9 : 0.9 + 0.1 * back(clamp(p / 0.35))) + ')';
  rise('epath', p - 0.3, 14);
  $('eword').style.opacity = clamp((p - 0.6) / 0.4);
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
    await page.evaluate(s => window.frame(s), { t, src: src ? `/__src/${src}` : null, cam: camAt(moves, t), lines, end: bars(END_BAR), intro: bars(INTRO_BARS), priv: bars(PRIVACY_BAR), len: LEN });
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
  // the poster: the title card, all in (it says what this is)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(outDir, `${String(Math.round((bars(INTRO_BARS) - 0.6) * FPS)).padStart(5, '0')}.jpg`), '-vf', REEL ? 'scale=720:-2' : 'scale=1280:-2', '-q:v', '3', path.join(OUT, `${NAME}-poster.jpg`)]);
  const vtt = s => { const ms = Math.round(s * 1000); return `${String(Math.floor(ms / 3600e3)).padStart(2, '0')}:${String(Math.floor(ms / 60e3) % 60).padStart(2, '0')}:${((ms / 1000) % 60).toFixed(3).padStart(6, '0')}`; };
  const cues = [[0, bars(INTRO_BARS) - 0.25, INTRO_LINE], ...LINES.map(([l, , a, b, , sub]) => [bars(a), bars(b) - 0.25, sub ? `${/[.!?]$/.test(l) ? l : l + "."} ${sub}` : l]), [bars(PRIVACY_BAR), bars(END_BAR) - 0.25, PRIVACY_LINE], [bars(END_BAR), LEN, END_LINE]];
  fs.writeFileSync(path.join(OUT, `${NAME}.en.vtt`), `WEBVTT\n\n${cues.map(([a, b, l], i) => `${i + 1}\n${vtt(a)} --> ${vtt(b)}\n${l}`).join('\n\n')}\n`);
  for (const f of fs.readdirSync(OUT)) if (f.startsWith('x264')) fs.rmSync(path.join(OUT, f));
  const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4], { encoding: 'utf8' }));
  console.log(`${mp4}  ${dur.toFixed(2)} s  ${(fs.statSync(mp4).size / 1048576).toFixed(2)} MB`);
}

if (!process.env.FLUENCY_PROMO_CHILD) {
  if (!VIDEO) { console.error('Usage: node scripts/fluency-promo.mjs --video dir [--reel] [--render-only] [--kbps N] [--music file]'); process.exit(1); }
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
