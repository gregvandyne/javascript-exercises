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
export function build() {
  const T = tables();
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
