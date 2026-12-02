// One-off: the reading fluency words (server/routes/reading-fluency.js, public/js/reading-fluency.js, the Teaching tools
// card and the student page), from scripts/reading-fluency-strings/<code>.json into each locale file: "fluency",
// "toolsHome.cards.readingFluency" and "js.reading-fluency". The locale files are plain JSON.stringify(…, null, 2) output,
// so they are read, merged (these keys replaced, every other key and its order kept) and written back the same way.
// en-GB only gets the lines whose spelling differs. Safe to re-run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, '../server/i18n/locales');
const SRC = path.join(HERE, 'reading-fluency-strings');

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
/** Merge b into a: objects key by key, anything else replaced. */
function merge(a, b) {
  for (const [k, v] of Object.entries(b)) a[k] = isObj(v) && isObj(a[k]) ? merge(a[k], v) : v;
  return a;
}

for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.json'))) {
  const code = f.replace(/\.json$/, '');
  const src = path.join(SRC, `${code}.json`);
  if (!fs.existsSync(src)) { console.log('·', f, '(no words)'); continue; }
  const words = JSON.parse(fs.readFileSync(src, 'utf8'));
  if (JSON.stringify(words).includes('—')) throw new Error(`${code}: an em dash`);
  const p = path.join(DIR, f);
  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  // the old blocks out first, so a key dropped from the words does not linger
  if (data.fluency) delete data.fluency;
  if (data.js && data.js['reading-fluency']) delete data.js['reading-fluency'];
  if (data.toolsHome && data.toolsHome.cards) delete data.toolsHome.cards.readingFluency;
  merge(data, words);
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
  console.log('✓', f);
}
