// Fraction Lab (slug fraction-lab): builds tools/fraction-lab (a Svelte app) into the single self-contained seed game
// seed-games/fraction-lab.html.
//   cd tools/fraction-lab && npm install && node build.mjs          write the game file
//   node build.mjs --check                                         exit 1 when the committed file is not what the sources build
// Vite (vite.config.js) bundles the app into one page (its fonts and sounds inlined); then this script
//   - puts the pinned Oomba Kit tag where index.html says <!--@@KIT@@--> (its effects),
//   - puts the words in the 13 site languages where it says <!--@@I18N@@-->: the marked I18N block (src/lib/i18n.ts reads
//     it; server/services/tts-lines.js finds it as it finds every game's), from src/lib/strings.ts (English) and
//     i18n/<locale>.json, each checked: every line there, and only the places the game fills,
//   - takes out web addresses the libraries carry in their messages (Svelte's error links),
//   - checks the page and the sources carry none of the names they must not, and that the platform's safety scanner
//     passes the page.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
export const OUT = path.join(ROOT, 'seed-games', 'fraction-lab.html');
const check = process.argv.includes('--check');
export const LOCALES = ['en', 'en-GB', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'ru', 'ja', 'zh-Hant', 'ar', 'he'];
const { EN: ENGLISH } = await import('./src/lib/strings.ts');
/** Places a line may use beyond those its English uses: the game fills them all (lib/steps.ts, lib/problem.ts, the play
 *  screens), so a language can say "3/4" where English says "three fourths". */
const EXTRA_PLACES = {
  'hint.': ['n', 'd', 'w', 'nw', 'f', 'pieces', 'Pieces', 'fw', 'Fw', 'tops'],
  'frac.words': ['n', 'd', 'nw', 'name'],
  'ask.share': ['d'], 'ask.pick': ['d'], 'tap.pick': ['d'], 'pask.shade': ['d'],
  'phint.cards': ['written', 'f', 'w', 'cards', 'd', 'pieces', 'Pieces'],
  'phint.bottom': ['d', 'pieces', 'Pieces'], 'phint.strips2': ['f', 'd', 'pieces'], 'phint.shade': ['d', 'pieces', 'Pieces'],
};

execFileSync(process.execPath, [path.join(HERE, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'], { cwd: HERE, stdio: 'inherit' });
let html = fs.readFileSync(path.join(HERE, 'dist/index.html'), 'utf8');

const { kitTag } = await import(path.join(ROOT, 'server/services/kit.js'));
const must = (re, what) => { if (!re.test(html)) throw new Error(`build.mjs: ${what} not found (the bundle changed: update build.mjs)`); };

must(/<!--@@KIT@@-->/, 'the kit marker');
html = html.replace('<!--@@KIT@@-->', kitTag());
must(/<!--@@I18N@@-->/, 'the I18N marker');
const block = `<script>\n// ==== I18N START ====\n// Fraction Lab's words in the 13 site languages (en is the fallback for a missing key): tools/fraction-lab/i18n.\nvar I18N = {\n${Object.entries(tables()).map(([l, t]) => `  ${JSON.stringify(l)}: ${JSON.stringify(t).replace(/</g, '\\u003c')}`).join(',\n')}\n};\n// ==== I18N END ====\n</script>`;
html = html.replace('<!--@@I18N@@-->', () => block);
// Web addresses: Svelte's error links
html = html.replace(/https:\/\/svelte\.dev\/e\//g, 'svelte.dev/e/');

const NAME = fs.readFileSync(path.join(HERE, 'src/lib/name.ts'), 'utf8').match(/export const NAME = '([^']+)'/)[1];
const banner = `<!-- ${NAME}. Built by tools/fraction-lab/build.mjs from tools/fraction-lab: do not edit by hand. -->\n`;
html = html.replace(/^<!doctype html>\n?/i, (m) => m + banner);

// What must never be in the page or the sources: an outside web address (SVG namespaces aside), or a name that points
// back to where the game came from (spelled by character code, so this file doesn't carry them either).
const urls = (html.match(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)<>]*/gi) || []).filter((u) => !/^http:\/\/www\.w3\.org\//.test(u));
if (urls.length) throw new Error(`build.mjs: outside addresses left in the page: ${[...new Set(urls)].slice(0, 5).join(', ')}`);
const w = (...codes) => String.fromCharCode(...codes);
export const KEPT_OUT = [
  new RegExp(w(102, 114, 97, 99, 116, 105, 111, 110) + '[\\s._:-]*' + w(102, 117, 110), 'i'),
  new RegExp(w(116, 101, 97, 99, 104, 101, 114) + '\\s*(?:\\.|dot|-)?\\s*' + w(100, 101, 118) + '\\b', 'i'),
  new RegExp(w(100, 105, 103, 105, 116) + '[\\s._-]*' + w(100, 114, 105, 108, 108), 'i'),
  new RegExp(w(99, 108, 111, 117, 100, 102, 108, 97, 114, 101), 'i'),
  new RegExp(w(118, 101, 114, 99, 101, 108), 'i'),
  new RegExp(w(115, 117, 112, 112, 111, 114, 116) + '@', 'i'),
  new RegExp(w(109, 97, 105, 108, 116, 111) + ':', 'i'),
];
const scanned = { page: html };
for (const f of [...walk(path.join(HERE, 'src')), ...walk(path.join(HERE, 'tests')), ...walk(path.join(HERE, 'i18n'))].filter((f) => !/\.(mp3|woff2?)$/.test(f)).concat(['build.mjs', 'index.html', 'package.json', 'vite.config.js', 'svelte.config.js'].map((f) => path.join(HERE, f))))
  scanned[path.relative(HERE, f)] = fs.readFileSync(f, 'utf8');
for (const [where, text] of Object.entries(scanned))
  for (const re of KEPT_OUT) {
    const m = text.match(new RegExp(`.{0,30}(?:${re.source}).{0,30}`, re.flags));
    if (m) throw new Error(`build.mjs: ${where} carries a name it must not: ${m[0]}`);
  }
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

/** Every language's table, checked against English: en in full; en-GB only its own changes; each other language every
 *  line (a line that changes with a count: at least its .other form), with no line English doesn't have and no place
 *  ({name}) the game doesn't fill there. */
export function tables() {
  const EN = ENGLISH;
  const family = (k) => k.replace(/\.(zero|one|two|few|many|other)$/, '');
  const places = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const fills = {};
  for (const [k, v] of Object.entries(EN)) places(v).forEach((p) => (fills[family(k)] ??= new Set(['n'])).add(p));
  for (const k of Object.keys(EN)) fills[family(k)] ??= new Set(['n']);
  for (const [prefix, extra] of Object.entries(EXTRA_PLACES)) for (const f of Object.keys(fills)) if (f === prefix || f.startsWith(prefix)) extra.forEach((p) => fills[f].add(p));
  const out = { en: EN };
  for (const l of LOCALES.slice(1)) {
    const own = JSON.parse(fs.readFileSync(path.join(HERE, 'i18n', `${l}.json`), 'utf8'));
    for (const [k, v] of Object.entries(own)) {
      if (!fills[family(k)] || (k !== family(k) && !Object.keys(EN).some((e) => family(e) === family(k) && e !== family(e))))
        throw new Error(`build.mjs: i18n/${l}.json has a line English doesn't: ${k}`);
      if (typeof v !== 'string') throw new Error(`build.mjs: i18n/${l}.json ${k} is not text`);
      if (k === 'q.order' && v !== 'fw' && v !== 'wf') throw new Error(`build.mjs: i18n/${l}.json q.order is 'fw' (fraction, then whole) or 'wf'`);
      const bad = places(v).filter((p) => !fills[family(k)].has(p));
      if (bad.length) throw new Error(`build.mjs: i18n/${l}.json ${k} has a place the game doesn't fill: {${bad.join('}, {')}}`);
    }
    if (l !== 'en-GB')
      for (const k of Object.keys(EN)) {
        const need = k === family(k) ? k : `${family(k)}.other`;
        if (!(need in own)) throw new Error(`build.mjs: i18n/${l}.json is missing ${need}`);
      }
    out[l] = own;
  }
  return out;
}

const { scanVersion } = await import(path.join(ROOT, 'server/services/scanner.js'));
const scan = scanVersion(html);
if (scan.status !== 'pass') throw new Error(`build.mjs: the safety scan says ${scan.status}: ${JSON.stringify(scan.issues)}`);

if (check) {
  const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (now !== html) { console.error('seed-games/fraction-lab.html is not what tools/fraction-lab builds: run node tools/fraction-lab/build.mjs'); process.exit(1); }
  console.log('seed-games/fraction-lab.html is up to date');
} else {
  fs.writeFileSync(OUT, html);
  console.log(`wrote ${path.relative(ROOT, OUT)} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB), scan: ${scan.status}`);
}
