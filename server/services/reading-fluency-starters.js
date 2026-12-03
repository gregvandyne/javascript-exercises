// Reading fluency: the starter passages (docs/decisions.md "Reading fluency: starter passages, Try next, passages by
// level (2 Dec 2026)"). Every teacher the tool lets in gets the same built-in set, K to grade 8, without typing anything.
//   - Text: short openings of the Story Library's own openly licensed books (server/library/manifest.json), trimmed at a
//     sentence end (scripts/build-fluency-starters.js picks them and writes server/library/fluency-starters.json). Only
//     licences that allow reuse and adaptation with no extra terms are taken: CC BY 4.0, CC0 and the public domain
//     (REUSE_LICENSES). CC BY-SA (share-alike), any NC or ND licence, and anything else stay out.
//   - Credits: CC BY asks for the title, the author, the source, the licence with a link, and a note of any change.
//     Every starter carries its book's credits, and adapted: true when the text was shortened ("adapted (trimmed)").
//   - Levels: worked out here from the text alone, the same way every time, and kept in the seed, so no teacher's
//     starters ever need the AI (readability, gradeFromReadability). Like every level in the tool, an estimate.
//   - Never changed once published: a reading's marks point at a passage's words, so a starter's text is fixed by its
//     id (sha in the seed; the script refuses to change one). A changed starter is a new id (…-v2), the old one kept.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { syllables, isSightWord } from '../library/import-lib.js';
import { sentences } from '../../public/js/library-text.js';
import * as C from '../../public/js/reading-fluency-core.js';

/** Licences a starter's book may carry: each allows copying and adapting with attribution only (or nothing at all). */
export const REUSE_LICENSES = Object.freeze({
  'cc-by-4.0': { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', attribution: true },
  cc0: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/', attribution: false },
  'public-domain': { name: 'Public domain', url: '', attribution: false },
});

const WORD_RE = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;
const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;

/**
 * A passage's readability, from its text alone (the same every time):
 *   fk      Flesch-Kincaid grade: 0.39 x words per sentence + 11.8 x syllables per word - 15.59 (syllables by vowel
 *           groups, server/library/import-lib.js syllables, as the Story Library measures its books);
 *   spache  a Revised Spache (1974) style score: 0.121 x words per sentence + 0.082 x the percent of unfamiliar words
 *           + 0.659, where an unfamiliar word is one (counted once) outside the Dolch and Fry sight-word lists
 *           (server/library/sight-words.json, the library's own list; Spache's own list is not used). Names (a capital
 *           letter inside a sentence) and numbers are left out of the unfamiliar words.
 * Sentences are cut as the Story Library's reader cuts them (public/js/library-text.js sentences).
 * -> { words, sentences, perSentence, syllablesPerWord, unfamiliar (percent), fk, spache, grade }
 */
export function readability(text) {
  let words = 0, syl = 0, sents = 0;
  const hard = new Set();
  for (const s of sentences(text)) {
    const ws = s.text.match(WORD_RE) || []; if (!ws.length) continue;
    sents++;
    ws.forEach((w, i) => {
      words++; syl += syllables(w);
      if (/^\d/.test(w) || (i > 0 && /^\p{Lu}/u.test(w))) return;
      if (!isSightWord(w)) hard.add(w.toLowerCase().replace(/’/g, "'"));
    });
  }
  if (!words) return null;
  const perSentence = words / sents, spw = syl / words, unfamiliar = (100 * hard.size) / words;
  const fk = 0.39 * perSentence + 11.8 * spw - 15.59, spache = 0.121 * perSentence + 0.082 * unfamiliar + 0.659;
  return { words, sentences: sents, perSentence: r1(perSentence), syllablesPerWord: r2(spw), unfamiliar: r1(unfamiliar), fk: r1(fk), spache: r2(spache),
    grade: gradeFromReadability(fk, spache) };
}

/**
 * The grade equivalent (0 kindergarten .. 12) from the two scores:
 *   - Flesch-Kincaid is made for grade 3 and up; below that it swings with a few long words and can go below zero.
 *   - Spache is made for grades 1 to 3. With the Dolch and Fry lists as its familiar words it reads about 2.0 on a
 *     kindergarten text and rises about one grade for every 0.33, so it is put on the grade scale as 3 x (spache - 2)
 *     (checked against the Story Library's own grade bands: its K, 1, 2 and 3 books average 0.0, 0.7, 1.6 and 3.0).
 *   - At Flesch-Kincaid 3 or less the grade is the mean of the two; from 5 up it is Flesch-Kincaid alone; between, the
 *     Spache share fades out evenly. Clamped to 0..12, one decimal.
 */
export function gradeFromReadability(fk, spache) {
  const early = 3 * (spache - 2);
  const w = fk <= 3 ? 0.5 : fk >= 5 ? 0 : 0.5 * (5 - fk) / 2;
  return r1(Math.max(0, Math.min(12, w * early + (1 - w) * fk)));
}

/** The passage length for a grade: 40 to 60 words from K to grade 1, then about 29 more a grade, to about 250 (200 to
 *  260) at grade 8. The starters are cut to it (scripts/build-fluency-starters.js), and a passage the Oomba chat writes
 *  aims at it (services/companion-fluency.js). -> { lo, hi } words */
export const lengthFor = g => {
  if (g <= 1) return { lo: 40, hi: 60 };
  const L = Math.round(50 + ((g - 1) * 200) / 7);
  return { lo: Math.round(0.8 * L), hi: Math.min(260, Math.round(1.2 * L)) };
};

/** A text's levels on every scale (reading-fluency-core.js levelFromGrade from the readability grade): what the seed
 *  stores. -> { grade, fp, lexile, atos, dra } | null */
export function levelsOf(text) {
  const r = readability(text);
  if (!r) return null;
  return C.cleanPassageLevels({ grade: r.grade, ...Object.fromEntries(C.SCALES.map(s => [s, C.levelFromGrade(s, r.grade)])) });
}

/** A starter text's fingerprint (the seed keeps it; tests/unit/reading-fluency-starters.test.js checks it). */
export const shaOf = text => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex').slice(0, 16);

export const SEED = new URL('../library/fluency-starters.json', import.meta.url);
const load = () => { try { return JSON.parse(fs.readFileSync(SEED, 'utf8')); } catch { return { starters: [] }; } };
const DATA = load();
/** The starters, easiest first, frozen (never edited in place). */
export const STARTERS = Object.freeze((DATA.starters || []).map(s => Object.freeze({ ...s, levels: C.cleanPassageLevels(s.levels) })));
const BY_ID = new Map(STARTERS.map(s => [s.id, s]));
/** A starter by its id (retired ones included, so old readings still find their text), or null. */
export const starterById = id => (typeof id === 'string' && BY_ID.get(id)) || null;
/** The starters a teacher picks from (a retired version stays for the readings that used it, off the list). */
export const currentStarters = () => STARTERS.filter(s => !s.retired);

/** A starter as the page sees it: shaped like a teacher's passage, read-only, with its credits. */
export const starterOut = s => ({
  id: s.id, title: s.title, text: s.text, wordCount: s.wordCount, source: 'starter', fileName: '', starter: true, levels: s.levels, credits: s.credits, used: false,
});
