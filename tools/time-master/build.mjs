// Time Master's build: one hand-written page (seed-games/time-master.html) put together from its parts in src/, as a
// seed game is one file in a sandboxed frame. No bundler and no dependencies:
//   - src/page.html: the page, with <!--@@STYLE@@--> and <!--@@SCRIPTS@@--> where the parts go;
//   - src/style.css; src/core.js (pure: time math, words, seeded problems, the skill check, answers, hints), between
//     time-core:begin and time-core:end so the tests and the server's printer run exactly what the page runs;
//   - the brand spark and star from Grammar Lab's art module (public/js/grammar-lab-art.js), then src/art.js;
//   - the site's own QR encoder (server/services/qr.js), as Crossword carries it;
//   - the word table, src/i18n/<locale>.json for the 13 site languages (en-GB: en with its own changes), plus the
//     spoken time lines the build writes from each table (at.<h>.<mm>: every five-minute time, "quarter past three",
//     made by the core's own phrase() so what is shown and what is said never differ), in the marked I18N block that
//     server/services/tts-lines.js reads for the AI voice's allowlist;
//   - src/app.js: the game.
// node tools/time-master/build.mjs           writes the page
// node tools/time-master/build.mjs --check   fails when the committed page differs from a fresh build
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { sparkPath, starPath } from '../../public/js/grammar-lab-art.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SRC = path.join(HERE, 'src');
const OUT = path.join(ROOT, 'seed-games/time-master.html');
export const LOCALES = ['en', 'en-GB', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'ru', 'ja', 'zh-Hant', 'ar', 'he'];
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');

/** The core, run here as the page runs it (for the spoken time lines). */
export function loadCore(src = read('core.js')) {
  const box = {};
  vm.runInNewContext(src, box);
  return box.TimeCore;
}
/** Every locale's table: its own words over English's, and the spoken time lines. */
export function tables() {
  const C = loadCore();
  const en = JSON.parse(read('i18n/en.json'));
  const out = {};
  for (const l of LOCALES) {
    const f = path.join(SRC, 'i18n', `${l}.json`);
    const own = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
    const T = l === 'en' ? { ...en } : l === 'en-GB' ? { ...en, ...own } : own;
    const full = { ...en, ...T };
    for (let h = 1; h <= 12; h++) for (let m = 0; m < 60; m += 5) T[`at.${h}.${String(m).padStart(2, '0')}`] = C.phrase(C.at(h, m), full);
    out[l] = T;
  }
  return out;
}
function qrBlock() {
  let s = fs.readFileSync(path.join(ROOT, 'server/services/qr.js'), 'utf8');
  s = s.slice(0, s.indexOf('/** An inline SVG'));
  s = s.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/\n{2,}/g, '\n').replace(/^export /gm, '').replace("Buffer.byteLength(String(text), 'utf8')", 'utf8(String(text)).length').replace("[...Buffer.from(String(text), 'utf8')]", 'utf8(String(text))')
    .replace("for (const pat of ['10111010000', '00001011101'])", "const F = (0x5d).toString(2), Z = '0'.repeat(4);\n    for (const pat of [F + Z, Z + F])");
  if (/Buffer|^import/m.test(s)) throw new Error('qr.js changed: the build cannot carry it');
  return `/* time-qr:begin */\n(function (root) {\n  'use strict';\n  var utf8 = function (s) { return Array.from(new TextEncoder().encode(s)); };\n${s}\n  root.TimeQR = { qr: qr, fits: fits };\n})(window);\n/* time-qr:end */`;
}
/**
 * The word check: every key the game uses is in every language, and every line, filled with a problem's own numbers,
 * leaves no {place} unfilled. -> a list of problems (empty: all good). It looks at:
 *   - every key written whole in app.js and core.js (t('ui.check'), { k: 'fb.nothing' }, ...);
 *   - every key the core makes for a problem (its question, hints after each kind of mistake, the line for each wrong
 *     answer, the answer shown, its praise), for many seeds of every part in both bands, and the families the screens
 *     build from the parts (lv.*, lvd.*, tb.intro.*, bd.*, act.*, pl.*, ...);
 * and fills each one in each language as the game does (C.fill, shown and spoken).
 */
export function checkWords(T = tables()) {
  const C = loadCore(), bad = new Set(), langs = LOCALES.filter(l => l !== 'en' && l !== 'en-GB');
  const uses = new Map();   // key -> a sample of its places, or null (no places)
  const use = (k, v) => { if (!k || /^at\.\d/.test(k) || (/^tw\./.test(k) && v)) return; if (!uses.has(k) || (v && !uses.get(k))) uses.set(k, v || null); };
  for (const b of C.BANDS) for (const p of C.PARTS[b]) {
    ['lv.', 'lvd.', 'tb.intro.'].forEach(x => use(x + p.id));
    if (p.badge) use('bd.' + p.badge);
  }
  for (const x of ['explorer', 'master']) { use('ti.' + x); use('tb.' + x); }
  for (const a of Object.keys(C.ACTS)) use('act.' + a);
  for (const d of C.DAY_PARTS) { use('dp.' + d); use('dpi.' + d); use('fb.answerWord.' + d); }
  for (const s of Object.keys(C.SHORT_LONG)) use('sl.' + s);
  // Plan Your Day's things to do (a tile's label and a sentence) and what to be done by
  for (const k of Object.keys(C.TASKS)) { use('pl.' + k); use('tk.' + k, { m: 1 }); }
  for (const k of Object.keys(C.EVENTS)) use('ev.' + k, { t: 1 });
  // Plan Ahead's places, steps and ways to get there: their story lines and the words that stand in a line's places
  for (const k of Object.keys(C.PLACES)) use('pa.' + k, { t: 1 });
  for (const k of Object.keys(C.STEPS)) { use('ps.' + k, { m: 1 }); use('w.sp.' + k); }
  for (const k of Object.keys(C.LEGS)) { use('tv.' + k, { m: 1 }); use('w.leg.' + k); }
  for (const w of ['minute', 'hour', 'both']) { use('fx.' + w); use('fb.fixWas.' + w); use('fb.fixNot.' + w); }
  for (const w of ['yes', 'no', 'short', 'long']) { use('ui.' + w); use('fb.answerWord.' + w); }
  for (const b of C.BANDS) { use('ui.band.' + b); use('ui.band.' + b + 'Sub'); }
  for (let h = 1; h <= 12; h++) use('hr.' + h);
  for (const k of C.PRAISE) for (let i = 1; i <= 3; i++) use(`tb.pr.${k}${i}`);
  // every line the core makes for the problems of every part, with their own numbers
  const lines = xs => xs.forEach(x => { if (Array.isArray(x)) lines(x); else if (x) use(x.k, x.v); });
  for (const b of C.BANDS) for (const part of C.PARTS[b]) for (let seed = 0; seed < 25; seed++) {
    for (const p of C.gen(b, part.id, { seed, pool: ['l1', 'l2', 'l3'] }).problems) {
      lines(C.askLines(p)); lines(C.showLines(p)); lines([C.praiseOf(p, seed)]);
      const wrongs = [];
      if (p.choices) wrongs.push(...p.choices.filter(x => String(x) !== String(C.answerOf(p).time !== undefined ? C.mod(C.answerOf(p).time, 720) : C.answerOf(p).len !== undefined ? C.answerOf(p).len : p.ans)));
      if (p.type === 'set' || p.type === 'fix' || p.type === 'leave' || (p.type === 'el' && p.ask !== 'd')) {
        const want = p.type === 'el' ? (p.ask === 'e' ? p.b : p.a) : p.t;
        for (const d of [-60, -30, -5, -1, 1, 5, 10, 30, 60, 720]) wrongs.push({ t: C.mod(want + d, 720), pm: C.isPm(C.mod(want + d, 1440)) });
        if (p.type === 'fix') wrongs.push({ t: C.mod(want, 720), pm: false, off: 1 });
      }
      if (p.type === 'order') wrongs.push(p.ans.slice().reverse());
      if (p.type === 'sched' || p.type === 'bud') wrongs.push('yes', 'no');
      if (p.type === 'plan') {
        if (p.ask === 'ontime') wrongs.push('yes', 'no');
        if (p.ask === 'start' || p.ask === 'leave') {
          // each kind of mistake the plan's lines name, and a near miss and a far one
          const x = C.planOf(p), ds = [0, 1, -2, 60, -60, 35, x.trip, x.steps, ...p.steps.map(y => y[1]), ...p.legs.map(y => y[1])].concat(p.early ? [p.early] : []);
          for (const d of ds) wrongs.push({ t: C.mod(p.t + d, 720), pm: C.isPm(p.t + d) });
          wrongs.push({ t: C.mod(p.ev, 720), pm: C.isPm(p.ev) }, { t: C.mod(x.by + 10, 720), pm: C.isPm(x.by + 10) }, { t: C.mod(p.t, 720), pm: !C.isPm(p.t) });
        }
      }
      if (p.type === 'pair') wrongs.push(C.mod(p.t + 60, 720), C.mod(p.t + 15, 720));
      for (const ans of wrongs) {
        const r = C.check(p, ans, b);
        if (r.ok) continue;
        lines([r.why]);
        for (let i = 0; i < 3; i++) lines(C.hintLines(p, r.last, b, ans, i));
      }
      for (const last of [null, 'hour', 'minute', 'ap', 'close', 'cross', 'hours', 'count', 'sum']) lines(C.hints(p, last, b));
    }
  }
  // then the whole keys in the code (dynamic ones end in a dot or a +, and are covered below)
  for (const f of ['app.js', 'core.js']) {
    const src = read(f);
    // with the names of the places the code fills (t('ui.problem', { n: ..., m: ... })): each gets a sample value
    for (const m of src.matchAll(/(?:\bt|\bsaid|\bk:\s*)\(?\s*'([a-z][\w]*\.[\w.]*[\w])'(?!\s*\+)(?:\s*,\s*(?:v:\s*)?\{([^}]*)\})?/g)) {
      if (uses.has(m[1])) continue;
      // a sample with a value in it ({ h: { time: x } }) is the core's to make: seen above, or not checked here
      if (m[2] && m[2].includes('{')) { uses.set(m[1], 'skip'); continue; }
      const names = m[2] ? [...m[2].matchAll(/(?:^|,)\s*(\w+)\s*(?=[:,]|$)/g)].map(x => x[1]) : [];
      use(m[1], names.length ? Object.fromEntries(names.map(n => [n, 1])) : null);
    }
  }
  for (const [k, v] of uses) {
    if (T.en[k] === undefined) { bad.add(`en is missing ${k}`); continue; }
    for (const l of [...langs, 'en', 'en-GB']) {
      const own = l === 'en-GB' ? { ...T.en, ...T['en-GB'] } : T[l];
      if (!langs.includes(l) || own[k] !== undefined) {
        const row = { ...T.en, ...own };
        for (const spoken of [false, true]) {
          if (v === null && /\{\w+\}/.test(row[k]) && !/^(tw|mn|mng|hr)\./.test(k)) { bad.add(`${l} ${k}: its places are never filled by the code`); break; }
          if (v === null || v === 'skip') break;
          const out = C.fill(row, k, v || {}, spoken);
          const left = /\{(\w+)\}/.exec(out);
          if (left) bad.add(`${l} ${k}: {${left[1]}} is not filled ("${out}")`);
        }
      } else bad.add(`${l} is missing ${k}`);
    }
  }
  return [...bad];
}
export function build() {
  const T = tables();
  const words = checkWords(T);
  if (words.length) throw new Error(`the word check found ${words.length} problem(s):\n  ${words.slice(0, 40).join('\n  ')}`);
  const i18n = `// ==== I18N START ====\n// Time Master's words in the 13 site languages (en is the fallback for a missing key); at.<h>.<mm> are written by the\n// build (tools/time-master/build.mjs) from each language's own time words.\nvar I18N = {\n${LOCALES.map(l => `  ${JSON.stringify(l)}: ${JSON.stringify(T[l])}`).join(',\n')}\n};\n// ==== I18N END ====`;
  const voices = "// ==== VOICES START ====\n// Every line is Time Bot's: one friendly voice.\nconst VOICE_ROLES = { story: 'friendly' };\n// ==== VOICES END ====";
  const scripts = [
    `<script>\n/* time-core:begin */\n${read('core.js')}\n/* time-core:end */\n</script>`,
    `<script>\n/* time-art:begin */\nvar sparkPath = ${sparkPath.toString()};\nvar starPath = ${starPath.toString()};\n${read('art.js')}\n/* time-art:end */\n</script>`,
    `<script>\n${qrBlock()}\n</script>`,
    `<script>\n${i18n}\n${voices}\n</script>`,
    `<script>\n${read('app.js')}\n</script>`,
  ].join('\n');
  const page = read('page.html').replace('<!--@@STYLE@@-->', () => `<style>\n${read('style.css')}</style>`).replace('<!--@@SCRIPTS@@-->', () => scripts);
  if (/[–—]/.test(page)) throw new Error('an em or en dash is in the page');
  if (/https?:\/\/(?!fonts\.(googleapis|gstatic)\.com|www\.w3\.org\/2000\/svg|oomba\.ai\/join)/.test(page)) throw new Error('an outside address is in the page');
  return page;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const page = build();
  const kb = Math.round(Buffer.byteLength(page) / 1024);
  if (process.argv.includes('--check')) {
    const was = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (was !== page) { console.error('seed-games/time-master.html is out of date: run node tools/time-master/build.mjs'); process.exit(1); }
    console.log(`time-master.html is up to date (${kb} KB)`);
  } else {
    fs.writeFileSync(OUT, page);
    console.log(`wrote seed-games/time-master.html (${kb} KB)`);
  }
}
