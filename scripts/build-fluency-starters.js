// Reading fluency starter passages (server/services/reading-fluency-starters.js; docs/decisions.md "Reading fluency:
// starter passages, Try next, passages by level (2 Dec 2026)"). Picks short openings of the Story Library's openly
// licensed books (server/library/manifest.json) at set levels, K to grade 8, and writes server/library/fluency-starters.json.
//
//   node scripts/build-fluency-starters.js          write the seed (refuses to change a published starter's text)
//   node scripts/build-fluency-starters.js --check  only say what would change (exit 1 when something would)
//
// How a starter is picked, the same way every time:
//   - books: CC BY 4.0, CC0 or public domain only (REUSE_LICENSES), with no dash inside a word line (a dash joins words
//     and makes the count on paper unclear);
//   - text: whole sentences from the start of a page, as many as reach the length for the level (lengthFor: 40 to 60
//     words from K to grade 1, rising to about 250 at grade 8), never cut inside a sentence; shorter than the book is "adapted (trimmed)";
//   - names and words: familiarNames() swaps names, everyday words and places a US student may stumble on (NAMES,
//     WORDS) before anything is measured; SKIP_BOOKS are left out;
//   - levels: readability() and levelsOf() (Flesch-Kincaid with a Spache-style score for the early grades);
//   - two per level step (every Guided Reading level A to Z, at its grade equivalent, and grade 8), from different
//     stories (a book's opening, or another fable of a collection), the closest to the step among those whose level is the step's (stepOf); a step with fewer is reported;
//     no passage averaging more than MAX_PER_SENTENCE words a sentence (run-ons Flesch-Kincaid reads as hard text).
// A published starter's text never changes (readings' marks point at its words): when a pick's text would differ from
// the seed's under the same id, the script stops. To change one, bump VERSION (new ids); the old ones stay in the seed,
// retired, so the readings that used them keep their text.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sentences } from '../public/js/library-text.js';
import * as C from '../public/js/reading-fluency-core.js';
import { REUSE_LICENSES, readability, levelsOf, shaOf, SEED } from '../server/services/reading-fluency-starters.js';

/** Names a US student may stumble on, swapped for familiar ones (docs/decisions.md "Reading fluency: familiar names in
 *  the starters (2 Dec 2026)"): a fluency check measures reading, not decoding a name the student has never seen.
 *  Word for word (the count never changes), whole words, case as written; longer phrases first. Real places, the
 *  festivals and foods a story is about, and words a story explains (Varsha Ritu) keep their own names. A starter whose
 *  text or title changes this way has credits.namesChanged, which its credit line says. */
export const NAMES = [
  ['Manoj Mama', 'Uncle Mike'], ['Sukhiya Kaka', 'Uncle Steve'], ['Pehelwaan Ji', 'Big Brutus'], ['Pehelwaan ji', 'Big Brutus'],
  ['Goloo', 'Ollie'], ['Pepe', 'Max'], ['Rani', 'Rosie'], ['Bekku', 'Kitty'], ['Anu', 'Ella'], ['Anil', 'Alex'], ['Amma', 'Mom'],
  ['Vayu', 'Wendy'], ['Mannu', 'Matt'], ['Chintu', 'Charlie'], ['Golu', 'Gus'], ['Chhotu', 'Toby'], ['Ajji', 'Grandma'],
  ['Ajja', 'Grandpa'], ['Bunty', 'Bella'], ['Cheena', 'Chloe'], ['Ma', 'Mom'], ['Pa', 'Dad'], ['Baba', 'Dad'], ['Phani', 'Finn'],
  ['Meenu', 'Mia'], ['Ammu', 'Amy'], ['Shankar', 'Buster'], ['Venu', 'Ben'], ['Abdul', 'Adam'], ['Kumari', 'Katie'], ['Unni', 'Owen'],
  ['Kicchu', 'Kevin'], ['Choru', 'Cody'], ['Munia', 'Molly'], ['Gappu', 'Gabe'], ['Veeru', 'Leo'], ['Anaya', 'Anna'],
  ['Bheema', 'Buddy'], ['Ramu', 'Ray'], ['Gauri', 'Daisy'], ['Moti', 'Spot'], ['Vihaan', 'Henry'], ['VIHAAN', 'HENRY'], ['Chandu', 'Danny'], ['Mamma', 'Mommy'],
  ['Susheela', 'Sophie'], ['Samira', 'Sarah'], ['Mouchak', 'Rusty'], ['Karan', 'Kyle'], ['Rohan', 'Ryan'], ['Mkhize', 'Miller'],
  ['Motaung', 'Martin'], ['Jabu', 'Jake'], ['Zodwa', 'Zoe'], ['Siyafunda', 'Sunnyside'], ['Rinku', 'Rachel'], ['Kiundu', 'Kenny'],
  ['Nyamani', 'Millbrook'], ['Katumbi', 'Fairview'], ['Bitauna', 'Brookfield'], ['Jhalaura', 'Lakeview'], ['Dinoo', 'Danny'],
  ['Ishaan', 'Ethan'], ['Marriam', 'Mary'], ['Aabir', 'Aaron'], ['Amrita', 'Emily'], ['Divya', 'Diana'], ['Kumail', 'Kyle'],
  ['Sneha', 'Sadie'], ['Nani', 'Grandma'], ['Nanna', 'Dad'], ['Aloke', 'Alan'], ['Tiya', 'Tina'], ['Bagnebaghursiddim', 'Greenwood'],
  ['Badarsikhwaserdem', 'Riverside'], ['Kamparrot', 'Parrot'], ['Deergo', 'Deer'], ['Sherkhan', 'Tiger'], ['Mansha', 'Maya'],
  ['Pehelwaan', 'Brutus'], ['Gopu', 'Gary'], ['Kabir', 'Ken'], ['Ndlovu', 'Oakdale'], ['Nkanyezi', 'Nancy'], ['Rathna', 'Rita'],
  ['Aditya', 'Andy'], ['Vidya', 'Vicky'], ['Vedant', 'Vince'],
];
/** Everyday words, places and measures a US student may not know, swapped the same way (word for word, whole words,
 *  case as written): foods, a preschool, a festival fair, rupees and kilos, a city or region. */
export const WORDS = [
  ['Adam bhai', 'brother Adam'], ['raag Malhar', 'rain songs'], ['the Jantar Mantar', 'the Griffith Observatory'],
  ['Balwadi', 'Preschool'], ['balwadi', 'preschool'], ['tiffin', 'lunch'], ['idlis', 'pancakes'], ['laddoos', 'cookies'],
  ['beta', 'honey'], ['Dasara', 'county'], ['Pipal', 'oak'], ['Chappals', 'Sandals'], ['chappals', 'sandals'],
  ['Cricket', 'Baseball'], ['cricket', 'baseball'], ['rotis', 'pancakes'], ['litres', 'gallons'], ['kilos', 'pounds'],
  ['kilo', 'pound'], ['rupees', 'dollars'], ['halwa', 'pudding'], ['sooji', 'flour'], ['pakodas', 'rings'],
  ['Pakodas', 'Rings'], ['Mummy', 'Mommy'], ['Rajasthan', 'Texas'], ['dhupp', 'thump'], ['Ooty', 'Denver'],
  ['Kashmir', 'Colorado'], ['Ritu', 'Ruby'], ['Nandu', 'Nate'], ['papads', 'crackers'], ['Chinku', 'Chip'], ['mummy', 'mommy'], ['Mani', 'Max'], ['Pooja', 'Paula'], ['Tumkur', 'Tulsa'],
];
/** Books whose story is about something a swap cannot carry, left out: a Sanskrit season name (Peacocks and Pakodas,
 *  Lassi, Ice-cream or Falooda?), kolams at Pongal (Susheela's Kolams), a Marathi word explained in a footnote (Aunty
 *  Jui's Baby). */
export const SKIP_BOOKS = new Set(['sw-0017', 'sw-0061', 'sw-0009', 'sw-0013']);
const NAME_RES = [...NAMES, ...WORDS].map(([from, to]) => [new RegExp(`(?<![\\p{L}\\p{N}'’-])${from.replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}-])`, 'gu'), to]);
/** A text with the NAMES and WORDS swapped in. */
export const familiarNames = text => NAME_RES.reduce((t, [re, to]) => t.replace(re, to), String(text));

const MANIFEST = new URL('../server/library/manifest.json', import.meta.url);
/** The level steps, as grade equivalents (K = 0): each Guided Reading level A to Z (reading-fluency-core.js, A 0 ... Z
 *  7) and grade 8. Two starters for each, so the next level up or down on any scale has one to try. */
export const STEPS = [...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l => C.gradeFromLevel('fp', l)), 8];
export const PER_STEP = 2;
/** Longer sentences than this, on average, are run-ons that Flesch-Kincaid reads as hard text: left out. */
export const MAX_PER_SENTENCE = 22;
/** The step a grade belongs to: its Guided Reading level's grade, or 8 from grade 7.5 up. */
export const stepOf = g => (g >= 7.5 ? 8 : C.gradeFromLevel('fp', C.levelFromGrade('fp', g)));
/** Which of the library's sources a tie goes to: StoryWeaver (Pratham Books, CC BY 4.0) first. */
const SOURCE_ORDER = ['storyweaver', 'bloom', 'classics'];
/** Starter ids end in -v<VERSION>. */
const VERSION = 2;
/** The passage length for a grade: 40 to 60 words from K to grade 1, then about 29 more a grade, to about 250 (200 to
 *  260) at grade 8. */
export const lengthFor = g => {
  if (g <= 1) return { lo: 40, hi: 60 };
  const L = Math.round(50 + ((g - 1) * 200) / 7);
  return { lo: Math.round(0.8 * L), hi: Math.min(260, Math.round(1.2 * L)) };
};

const GUTENBERG = n => `https://www.gutenberg.org/ebooks/${n}`;
function creditsOf(b, from, to, adapted) {
  const c = b.credits, lic = REUSE_LICENSES[c.license];
  const sourceUrl = c.sourceUrl || (b.source === 'classics' ? GUTENBERG(String(b.sourceId).split(':')[0]) : '');
  return {
    book: b.title, bookId: b.id, author: c.text || [], illustration: c.illustration || [], translation: c.translation || [],
    publisher: c.publisher || '', platform: c.platform || '', ...(c.edition ? { edition: c.edition, published: c.published } : {}),
    license: c.license, licenseName: lic.name, licenseUrl: lic.url, sourceUrl, pages: [from + 1, to + 1], adapted,
  };
}

/** A later page may start a passage only where a story starts: its first line a heading (a fable's title, "The Fox
 *  and the Stork."): eight words or fewer, every longer word capitalised. Elsewhere a passage starts on page 1. */
const opensStory = page => { const first = page.split('\n')[0].trim(), ws = first.replace(/[.!?]$/, '').split(/\s+/); return /\n\s*\n/.test(page) && ws.length <= 8 && ws.every(w => w.length < 4 || /^\p{Lu}/u.test(w)); };
/** A passage ends a sentence (. ! or ?, a closing quote after it) with every quotation closed, and has no digits (a
 *  number read aloud is several words, or one, depending on the reader). */
const endsWell = text => !/\d/.test(text) && /[.!?]["”’')]*$/.test(text) && (text.match(/“/g) || []).length === (text.match(/”/g) || []).length && (text.match(/"/g) || []).length % 2 === 0;

/** Every candidate passage of a book for a step: whole sentences from the start of each page. */
function candidates(b, step) {
  const { lo, hi } = lengthFor(step), out = [];
  const pages = b.pages.map(p => String(p.text || '').trim());
  const whole = pages.filter(Boolean).join('\n\n');
  for (let from = 0; from < pages.length; from++) {
    if (!pages[from] || (from > 0 && !opensStory(pages[from]))) continue;
    const joined = pages.slice(from).filter(Boolean).join('\n\n');
    const ss = sentences(joined);
    let best = null;
    for (let n = 1; n <= ss.length; n++) {
      const text = joined.slice(0, ss[n - 1].end).trim(), words = C.countWords(text);
      if (words > hi) break;
      if (words < lo || !endsWell(text)) continue;
      const r = readability(text); if (!r) continue;
      if (stepOf(r.grade) !== step || r.perSentence > MAX_PER_SENTENCE) continue;
      const off = Math.abs(r.grade - step);
      if (!best || off < best.off) best = { text, words, r, off };
    }
    if (best) {
      // the pages the passage reaches
      let to = from, used = 0;
      for (let i = from; i < pages.length; i++) { if (!pages[i]) continue; used += pages[i].length + 2; to = i; if (used >= best.text.length) break; }
      out.push({ ...best, from, to, adapted: best.text.length < whole.length });
    }
  }
  return out;
}

export function pick(manifest) {
  const books = manifest.books.filter(b => b.lang === 'en' && !SKIP_BOOKS.has(b.id) && REUSE_LICENSES[b.credits.license] && b.pages.every(p => !/\S[–—]\S|\s[–—]\s/.test(p.text || '')));
  // the names are swapped before anything is measured, so a passage's level and step are those of the text read
  for (const [i, b] of books.entries()) books[i] = { ...b, own: b, title: familiarNames(b.title), pages: b.pages.map(p => (typeof p.text === 'string' ? { ...p, text: familiarNames(p.text) } : p)) };
  const used = new Set(), picks = [], gaps = [];
  for (const step of STEPS) {
    const all = books.flatMap(b => candidates(b, step).map(c => ({ ...c, b })));
    // closest first (to a tenth of a grade); StoryWeaver's books, then Bloom's, then the Classics; a story's own start
    // before a later page; then the book id (stable)
    const tenth = c => Math.round(c.off * 10);
    all.sort((x, y) => tenth(x) - tenth(y) || SOURCE_ORDER.indexOf(x.b.source) - SOURCE_ORDER.indexOf(y.b.source) || x.off - y.off || (x.from > 0) - (y.from > 0) || x.from - y.from || (x.b.id < y.b.id ? -1 : x.b.id > y.b.id ? 1 : 0));
    let n = 0;
    for (const c of all) {
      if (n >= PER_STEP) break;
      // one passage per story: a collection's separate fables (a later page that opens a story) may each be one
      // one opening per book, and no two passages share a page (a collection's fables may each be one)
      if ((c.from === 0 && used.has(c.b.id)) || [...Array(c.to - c.from + 1)].some((_, k) => used.has(`${c.b.id}:${c.from + k}`))) continue;
      for (let k = c.from; k <= c.to; k++) used.add(`${c.b.id}:${k}`); if (c.from === 0) used.add(c.b.id); n++;
      picks.push({ step, c });
    }
    if (n < PER_STEP) gaps.push({ step, found: n });
  }
  return { picks: picks.map(({ step, c }) => {
    const own = c.b.own, namesChanged = c.b.title !== own.title || c.b.pages.slice(c.from, c.to + 1).some((p, i) => p.text !== own.pages[c.from + i].text);
    const id = `fs-${c.b.id}-p${c.from + 1}-v${VERSION}`;
    return { id, step, title: c.b.title, text: c.text, wordCount: C.countWords(c.text), sha: shaOf(c.text),
      levels: levelsOf(c.text), readability: (({ grade, ...r }) => r)(c.r), credits: { ...creditsOf(own, c.from, c.to, c.adapted), ...(namesChanged ? { namesChanged: true } : {}) } };
  }), gaps };
}

export function build({ manifest, previous }) {
  const { picks, gaps } = pick(manifest);
  const old = new Map((previous && previous.starters || []).map(s => [s.id, s]));
  for (const p of picks) {
    const was = old.get(p.id);
    if (was && was.text !== p.text) throw new Error(`starter ${p.id}: its text would change; readings point at its words. Bump VERSION for new ids.`);
  }
  const ids = new Set(picks.map(p => p.id));
  const retired = [...old.values()].filter(s => !ids.has(s.id)).map(s => ({ ...s, retired: true }));
  return { gaps, seed: {
    _about: 'Reading fluency starter passages (scripts/build-fluency-starters.js writes this; server/services/reading-fluency-starters.js reads it; docs/decisions.md "Reading fluency: starter passages, Try next, passages by level (2 Dec 2026)"). Openings of the Story Library\'s CC BY 4.0, CC0 and public-domain books, with their credits; levels worked out from the text (readability: Flesch-Kincaid and a Spache-style score), estimates like every level. A starter\'s text never changes: a new text is a new id; retired ones stay for the readings that used them.',
    starters: [...picks, ...retired],
  } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const previous = fs.existsSync(SEED) ? JSON.parse(fs.readFileSync(SEED, 'utf8')) : null;
  const { seed, gaps } = build({ manifest, previous });
  const json = `${JSON.stringify(seed, null, 1)}\n`;
  for (const g of gaps) console.log(`step ${g.step}: only ${g.found} at its level`);
  for (const s of seed.starters) console.log(`${s.retired ? 'retired ' : ''}${s.id} step ${s.step} grade ${s.levels.grade} ${s.levels.fp} ${s.levels.lexile} ${s.wordCount}w ${s.credits.license}${s.credits.adapted ? ' adapted' : ''}`);
  const same = previous && `${JSON.stringify(previous, null, 1)}\n` === json;
  if (process.argv.includes('--check')) { console.log(same ? 'up to date' : 'would change'); process.exit(same ? 0 : 1); }
  if (!same) fs.writeFileSync(SEED, json);
  console.log(`${seed.starters.length} starters${same ? ' (unchanged)' : ' written'}`);
}
