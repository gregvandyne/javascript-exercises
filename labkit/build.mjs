// The Lab kit's build (docs/plans/science-and-math-lab.md section 2): makes each Science and Math Lab activity in
// labkit/activities/<slug>/ into the one self-contained seed game seed-games/<slug>.html.
//   node labkit/build.mjs                 build every activity
//   node labkit/build.mjs molecule-workshop
//   node labkit/build.mjs --check         exit 1 when a committed page (or its seed .json's about) is not what the
//                                         sources build (tests/unit/labkit-build.test.js runs it)
// An activity folder has:
//   activity.json  { title, models: ['molecules'], about: { topics: [...], goals: [...], grades, minutes } }
//   strings.js     export default { en: { key: line } }  (the activity's words; Lab.WORDS are the shell's)
//   activity.js    a plain script calling Lab.app({...}); it reads I18N and the models' namespaces (Molecules, ...)
//   activity.css   optional, after labkit/core/lab.css
// The page: lab.css + activity.css in one <style>; the marked I18N block (server/services/tts-lines.js reads it as it
// reads every game's; the About lines are in it too, as about.topic.N and about.goal.N); then one <script> with the
// models (each in its own namespace, its "export" words taken out), the shell (labkit/core/lab.js) and the activity.
// Checked: no outside web address, none of the names the page must not carry (third-party names: spelled by character
// code, so this file doesn't carry them), and the platform's safety scanner passes it. The seed .json's "about" is
// written from activity.json, so the Learn and Hub About panel says what the page says.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const ACT = path.join(HERE, 'activities');
const check = process.argv.includes('--check');
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));

const w = (...codes) => String.fromCharCode(...codes);
/** Names an activity must never carry: the simulations it is measured against (docs/plans/science-and-math-lab.md
 *  section 0, "Original work"), and the usual leaks. */
export const KEPT_OUT = [
  new RegExp('\\b' + w(112, 104, 101, 116) + '\\b', 'i'),
  new RegExp(w(99, 111, 108, 111, 114, 97, 100, 111) + '\\.' + w(101, 100, 117), 'i'),
  new RegExp(w(105, 110, 116, 101, 114, 97, 99, 116, 105, 118, 101) + '\\s+' + w(115, 105, 109, 117, 108, 97, 116, 105, 111, 110, 115), 'i'),
  new RegExp(w(99, 108, 111, 117, 100, 102, 108, 97, 114, 101), 'i'),
  new RegExp(w(118, 101, 114, 99, 101, 108), 'i'),
  new RegExp(w(109, 97, 105, 108, 116, 111) + ':', 'i'),
];

/** A model file as a namespace: var Molecules = (function () { ...; return { exported names }; })(); */
function inlineModel(name) {
  const src = fs.readFileSync(path.join(HERE, 'models', `${name}.js`), 'utf8');
  const names = [...src.matchAll(/^export\s+(?:const|function|let)\s+(\w+)/gm)].map(m => m[1]);
  if (/^\s*import\s/m.test(src)) throw new Error(`labkit/models/${name}.js imports something: a model stands alone`);
  const body = src.replace(/^export\s+(const|function|let)\s/gm, '$1 ');
  const ns = name[0].toUpperCase() + name.slice(1);
  return `var ${ns} = (function () {\n'use strict';\n${body}\nreturn { ${names.join(', ')} };\n})();\n`;
}

/** The activity's screens and challenges, read by running activity.js with the models and a stand-in Lab.app (no page,
 *  no shell): [{ id, name }] each, in order, named by its English words. The seed's "lab" (where a teacher can start a
 *  student: the Hub's hand-out sheet, Assign and a lesson plan's step; server/services/lab-starts.js). */
function startsOf(slug, meta, en) {
  let def = null;
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub(), construct: () => stub() });
  const ctx = vm.createContext({ console, I18N: { en }, ABOUT: {}, window: {}, document: stub(), navigator: {}, Lab: new Proxy({ app: d => { def = d; } }, { get: (t, k) => (k in t ? t[k] : stub()) }) });
  vm.runInContext([...(meta.models || []).map(inlineModel), fs.readFileSync(path.join(ACT, slug, 'activity.js'), 'utf8')].join('\n'), ctx);
  if (!def || !Array.isArray(def.screens) || !Array.isArray(def.levels)) throw new Error(`${slug}: activity.js did not call Lab.app with its screens and levels`);
  const named = (pre, x) => { const name = en[`${pre}.${x.id}`]; if (!name) throw new Error(`${slug}: no words for ${pre}.${x.id}`); return { id: x.id, name }; };
  return { screens: def.screens.map(x => named('screen', x)), challenges: def.levels.map(x => named('level', x)) };
}

export async function buildOne(slug) {
  const dir = path.join(ACT, slug);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'activity.json'), 'utf8'));
  const strings = (await import(pathToFileURL(path.join(dir, 'strings.js')).href + `?t=${Date.now()}`)).default;
  const en = { ...strings.en };
  meta.about.topics.forEach((x, i) => { en[`about.topic.${i + 1}`] = x; });
  meta.about.goals.forEach((x, i) => { en[`about.goal.${i + 1}`] = x; });
  const I18N = { ...strings, en };
  for (const [lang, table] of Object.entries(I18N))
    for (const k of Object.keys(table)) if (lang !== 'en' && !(k in en)) throw new Error(`${slug}: strings.${lang} has ${k}, English doesn't`);

  const css = fs.readFileSync(path.join(HERE, 'core', 'lab.css'), 'utf8') + (fs.existsSync(path.join(dir, 'activity.css')) ? '\n' + fs.readFileSync(path.join(dir, 'activity.css'), 'utf8') : '');
  const js = [
    ...(meta.models || []).map(inlineModel),
    fs.readFileSync(path.join(HERE, 'core', 'lab.js'), 'utf8'),
    `var ABOUT = ${JSON.stringify({ topics: meta.about.topics.map((_, i) => `about.topic.${i + 1}`), goals: meta.about.goals.map((_, i) => `about.goal.${i + 1}`), grades: meta.about.grades, minutes: meta.about.minutes })};\n`,
    fs.readFileSync(path.join(dir, 'activity.js'), 'utf8'),
  ].join('\n');
  const esc = s => s.replace(/<\/(script|style)/gi, '<\\/$1');
  const html = `<!doctype html>
<!-- ${meta.title}. Built by labkit/build.mjs from labkit/activities/${slug}: do not edit by hand. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${meta.title}</title>
<style>
${esc(css)}
</style>
</head>
<body>
<script>
// ==== I18N START ====
// ${meta.title}'s words (en is the fallback for a missing key): labkit/activities/${slug}/strings.js and activity.json.
var I18N = {
${Object.entries(I18N).map(([l, t]) => `  ${JSON.stringify(l)}: ${JSON.stringify(t).replace(/</g, '\\u003c')}`).join(',\n')}
};
// ==== I18N END ====
</script>
<script>
${esc(js)}
</script>
</body>
</html>
`;

  const urls = (html.match(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)<>]*/gi) || []).filter(u => !/^http:\/\/www\.w3\.org\//.test(u));
  if (urls.length) throw new Error(`${slug}: outside addresses in the page: ${[...new Set(urls)].slice(0, 5).join(', ')}`);
  for (const re of KEPT_OUT) {
    const m = html.match(new RegExp(`.{0,30}(?:${re.source}).{0,30}`, re.flags));
    if (m) throw new Error(`${slug}: the page carries a name it must not: ${m[0]}`);
  }
  const { scanVersion } = await import(pathToFileURL(path.join(ROOT, 'server/services/scanner.js')).href);
  const scan = scanVersion(html);
  if (scan.status !== 'pass') throw new Error(`${slug}: the safety scan says ${scan.status}: ${JSON.stringify(scan.issues)}`);

  const seedPath = path.join(ROOT, 'seed-games', `${slug}.json`);
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const about = { topics: meta.about.topics, goals: meta.about.goals, grades: meta.about.grades, minutes: meta.about.minutes };
  const seedText = JSON.stringify({ ...seed, about, lab: startsOf(slug, meta, en) }, null, 2) + '\n';
  return { slug, html, out: path.join(ROOT, 'seed-games', `${slug}.html`), seedPath, seedText };
}

export function slugs() {
  return fs.readdirSync(ACT, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let stale = 0;
  for (const slug of only.length ? only : slugs()) {
    const b = await buildOne(slug);
    if (check) {
      const now = fs.existsSync(b.out) ? fs.readFileSync(b.out, 'utf8') : '';
      const seedNow = fs.readFileSync(b.seedPath, 'utf8');
      if (now !== b.html || seedNow !== b.seedText) { console.error(`seed-games/${slug} is not what labkit builds: run node labkit/build.mjs`); stale++; }
    } else {
      fs.writeFileSync(b.out, b.html);
      fs.writeFileSync(b.seedPath, b.seedText);
      console.log(`wrote seed-games/${slug}.html (${(Buffer.byteLength(b.html) / 1024).toFixed(0)} KB)`);
    }
  }
  if (stale) process.exit(1);
}
