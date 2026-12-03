// Reading fluency: the pure parts (docs/decisions.md "Reading fluency (2 Dec 2026)"). Data in, data out: nothing here
// touches the microphone, the speech model, storage or the network, so the browser (public/js/reading-fluency.js) and
// the server (services/reading-fluency.js) use the same code, and tests/unit/reading-fluency-core.test.js covers it.
//   words      the passage's words as a teacher counts them on paper, and normalised tokens for matching
//   silence    where speech starts and ends in a recording (a fallback when the transcript times nothing)
//   similarity how much a transcript sounds like a passage (a warning when the student read something else)
//   align      transcript words onto the passage, forgiving restarts ("Sam and Pam went to, Sam and Pam went to camp")
//   marks      the app's first marks from the alignment (skipped or changed words, 3-second hesitations)
//   numbers    words per minute, words correct per minute (WCPM) and accuracy, over the words the student reached
//   levels     the student's estimated reading level on the scale the teacher picks (Guided Reading, Lexile, ATOS,
//              DRA): each reading is a floor (easy and fluent), about the passage's level (instructional, or accurate
//              but slow) or a ceiling (frustration), and the level comes from all of them (combinedLevel). Every level
//              is an estimate: these scales belong to their publishers and are only approximated here.
//   chart      the per-student WCPM and accuracy lines, drawn as the site's other small charts are (an SVG polyline in a
//              figure with a caption and a "Show as a table" below it)
// Every threshold here is a starting guess, to tune on real classroom readings.

// ---------------------------------------------------------------- words
/** A passage imported from a file: its first line is its title when it looks like one (a short line with no sentence
 *  ending, with the passage after it); that line then leaves the text the student reads. -> { title, text } (title ''
 *  when the first line is not a title: the caller uses the file's name). */
export function titleFromText(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const i = lines.findIndex(l => l.trim()); if (i < 0) return { title: '', text: '' };
  const first = lines[i].replace(/\s+/g, ' ').trim(), rest = lines.slice(i + 1).join('\n').trim();
  const n = first.split(' ').length;
  const looks = n <= 10 && first.length <= 80 && !/[.,;:!?…]["'”’)\]]*$/.test(first) && /\p{L}/u.test(first) && countWords(rest) >= 5;
  return looks ? { title: first, text: rest } : { title: '', text: String(text || '').trim() };
}

const EDGE_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** The passage's words as the teacher counts them on paper, in order: whitespace-separated, edge punctuation stripped,
 *  empty tokens dropped (a hyphenated word is one word). A mark points at a position in this list. */
export function passageWords(text) {
  return String(text || '').split(/\s+/).map(t => t.replace(EDGE_PUNCTUATION, '')).filter(t => t.length > 0);
}
/** The passage's word count, counted as passageWords counts it. */
export const countWords = text => passageWords(text).length;

/** Normalised tokens for matching a transcript to a passage: lowercase, hyphens split, inner apostrophes kept. */
export function tokenize(text) {
  return String(text || '').toLowerCase().split(/[\s\-\u2013\u2014]+/)
    .map(t => t.replace(EDGE_PUNCTUATION, '').replace(/[’‘]/g, "'")).filter(t => t.length > 0);
}

// ---------------------------------------------------------------- silence
const FRAME_SECONDS = 0.02;
/** Low: a 90 s reading may have only a few seconds of true quiet at each end. */
const FLOOR_PERCENTILE = 0.02;
const LOUD_PERCENTILE = 0.9;
/** Share of the floor-to-loud range a frame must pass to open speech, and below which it closes (hysteresis). */
const ONSET_FRACTION = 0.25;
const RELEASE_FRACTION = 0.12;
/** Frames of sustained sound before an onset counts (a click is not speech). */
const MIN_ONSET_FRAMES = 3;
/** The least dynamic range that can hold speech at all. */
const MIN_RANGE = 0.005;

function frameRms(samples, frameLength) {
  const frames = Math.floor(samples.length / frameLength);
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0; const base = f * frameLength;
    for (let i = 0; i < frameLength; i++) sum += samples[base + i] * samples[base + i];
    rms[f] = Math.sqrt(sum / frameLength);
  }
  return rms;
}
const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0);

/** Where speech starts and ends, in seconds, from the whole recording's loudness (calibrated on the recording itself,
 *  with hysteresis so a pause mid-reading does not end it). The whole recording when no speech stands out. */
export function trimSilence(samples, sampleRate) {
  const whole = { start: 0, end: samples.length / sampleRate };
  const frameLength = Math.max(1, Math.round(FRAME_SECONDS * sampleRate));
  const rms = frameRms(samples, frameLength);
  if (rms.length < MIN_ONSET_FRAMES) return whole;
  const sorted = Float32Array.from(rms).sort();
  const floor = percentile(sorted, FLOOR_PERCENTILE), range = percentile(sorted, LOUD_PERCENTILE) - floor;
  if (range < MIN_RANGE) return whole;
  const onset = floor + ONSET_FRACTION * range, release = floor + RELEASE_FRACTION * range;
  let first = -1, last = -1, speaking = false, run = 0;
  for (let f = 0; f < rms.length; f++) {
    const level = rms[f];
    if (!speaking) {
      run = level > onset ? run + 1 : 0;
      if (run >= MIN_ONSET_FRAMES) { speaking = true; if (first === -1) first = f - MIN_ONSET_FRAMES + 1; last = f; }
    } else if (level > release) last = f;
    else { speaking = false; run = 0; }
  }
  if (first === -1) return whole;
  const frameSeconds = frameLength / sampleRate;
  return { start: first * frameSeconds, end: Math.min(whole.end, (last + 1) * frameSeconds) };
}

// ---------------------------------------------------------------- similarity
/** Length of the longest common subsequence of two token lists. */
export function lcsLength(a, b) {
  if (!a.length || !b.length) return 0;
  let prev = new Uint16Array(b.length + 1), cur = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}
/** 0..1: twice the common subsequence over the combined length. */
export const similarity = (a, b) => (a.length + b.length === 0 ? 0 : (2 * lcsLength(a, b)) / (a.length + b.length));
/** Below this the transcript does not sound like the passage the teacher chose (the page says so). */
export const SAME_PASSAGE_FLOOR = 0.35;
/** Too little was heard to score a reading (an empty transcript, or a word or two from a silent room or a broken
 *  microphone): at least MIN_HEARD words, and at least one for every 1 / HEARD_PER_SECOND seconds of reading (about
 *  12 words a minute, under any real reader's pace). Nothing is scored or saved then (docs/decisions.md "Reading
 *  fluency: no reading heard, no score (2 Dec 2026)"). */
export const MIN_HEARD = 3, HEARD_PER_SECOND = 0.2;
export function heardEnough(words, seconds) {
  const n = (Array.isArray(words) ? words : []).filter(w => w && String(w.text || '').replace(EDGE_PUNCTUATION, '').trim()).length;
  return n >= Math.max(MIN_HEARD, Math.floor((+seconds || 0) * HEARD_PER_SECOND));
}
/** How much the transcript sounds like the passage, 0..1, over the part the student reached. */
export function passageMatch(transcriptText, passageText) {
  const heard = tokenize(transcriptText), words = tokenize(passageText);
  return similarity(heard, words.slice(0, Math.max(heard.length, Math.min(words.length, 8))));
}

// ---------------------------------------------------------------- align
const MATCH = 1.0;
/** A transcript token that matches nothing (sounding out, recogniser noise). */
const SKIP_TRANSCRIPT = 0.4;
/** Each passage word skipped going forward. */
const FORWARD_GAP = 0.3;
/** Jumping back (a restart), plus a little per word jumped. */
const RESTART = 1.5;
const BACK_PER_WORD = 0.05;
/** The share of the passage that must be reached before a reading looks complete. */
export const COMPLETION_COVERAGE = 0.9;

function editDistanceAtMostOne(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
/** Two tokens are the same word: equal, or (both four letters or longer) one letter apart. */
export const tokensMatch = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && editDistanceAtMostOne(a, b));

/**
 * Dynamic-programming alignment of transcript words onto the passage that forgives restarts: a transcript token may
 * match a passage position behind the last match for a modest cost. words: [{ text, start, end }] in seconds.
 * -> { pairs: [{ word (transcript index), passageWord (passageWords index) }], passageWordCount }
 */
export function alignToPassage(words, passageText) {
  // A hyphenated passage word is one word to the teacher but may be several tokens to the aligner.
  const pWords = String(passageText || '').split(/\s+/).filter(w => countWords(w) > 0);
  const passage = [], passageWordOf = [];
  pWords.forEach((w, i) => tokenize(w).forEach(t => { passage.push(t); passageWordOf.push(i); }));
  const P = passage.length, tokens = [];
  (words || []).forEach((w, word) => tokenize(w.text).forEach(text => tokens.push({ text, word })));
  const T = tokens.length;
  if (!P || !T) return { pairs: [], passageWordCount: pWords.length };
  // score after i transcript tokens with the last match at passage j, kept at s = j + 1 (s = 0: nothing matched yet)
  const W = P + 1, NEG = -Infinity;
  let prev = new Float64Array(W).fill(NEG); prev[0] = 0;
  const back = new Int32Array((T + 1) * W).fill(-2);   // -2 unreachable, -1 skipped, else the previous s
  for (let i = 0; i < T; i++) {
    const cur = new Float64Array(W).fill(NEG);
    for (let s = 0; s < W; s++) { if (prev[s] === NEG) continue; cur[s] = prev[s] - SKIP_TRANSCRIPT; back[(i + 1) * W + s] = -1; }
    const prefixBest = new Float64Array(W).fill(NEG), prefixArg = new Int32Array(W).fill(-2);
    for (let s = 0; s < W; s++) {
      const v = prev[s] === NEG ? NEG : prev[s] + FORWARD_GAP * s;
      if (s > 0 && prefixBest[s - 1] >= v) { prefixBest[s] = prefixBest[s - 1]; prefixArg[s] = prefixArg[s - 1]; } else { prefixBest[s] = v; prefixArg[s] = s; }
    }
    const suffixBest = new Float64Array(W).fill(NEG), suffixArg = new Int32Array(W).fill(-2);
    for (let s = W - 1; s >= 0; s--) {
      const v = prev[s] === NEG ? NEG : prev[s] - BACK_PER_WORD * s;
      if (s < W - 1 && suffixBest[s + 1] > v) { suffixBest[s] = suffixBest[s + 1]; suffixArg[s] = suffixArg[s + 1]; } else { suffixBest[s] = v; suffixArg[s] = s; }
    }
    const token = tokens[i].text;
    for (let k = 0; k < P; k++) {
      if (!tokensMatch(token, passage[k])) continue;
      const pos = k + 1;
      let best = NEG, arg = -2;
      if (prefixBest[pos - 1] !== NEG) { best = prefixBest[pos - 1] - FORWARD_GAP * k + MATCH; arg = prefixArg[pos - 1]; }
      if (suffixBest[pos] !== NEG) { const v = suffixBest[pos] - RESTART + BACK_PER_WORD * pos + MATCH; if (v > best) { best = v; arg = suffixArg[pos]; } }
      if (best > cur[pos]) { cur[pos] = best; back[(i + 1) * W + pos] = arg; }
    }
    prev = cur;
  }
  let s = 0;
  for (let k = 1; k < W; k++) if (prev[k] > prev[s]) s = k;
  const pairs = [];
  for (let i = T; i > 0; i--) {
    const b = back[i * W + s];
    if (b === -1) continue;
    pairs.push({ word: tokens[i - 1].word, passageWord: passageWordOf[s - 1] });
    s = b;
  }
  pairs.reverse();
  return { pairs, passageWordCount: pWords.length };
}
/** "Reached word N of M" from the furthest aligned passage word; probablyIncomplete below the coverage floor. */
export function assessCompletion(words, passageText, alignment = alignToPassage(words, passageText)) {
  const ofWords = alignment.passageWordCount;
  const reachedWord = alignment.pairs.reduce((max, p) => Math.max(max, p.passageWord + 1), 0);
  return { reachedWord, ofWords, probablyIncomplete: ofWords === 0 || reachedWord / ofWords < COMPLETION_COVERAGE };
}
/** From the start of the first aligned word to the end of the last one, or undefined when nothing aligned. */
export function refineTiming(alignment, words) {
  if (!alignment.pairs.length) return undefined;
  const first = words[alignment.pairs[0].word], last = words[alignment.pairs[alignment.pairs.length - 1].word];
  return { start: first.start, end: last.end };
}

// ---------------------------------------------------------------- marks
/** Kinds: 'e' an error mark (DIBELS's slash: counts once), 'sc' a self-correction (read correctly in the end). */
export const MARK_KINDS = Object.freeze(['e', 'sc']);
/** What went wrong on an error mark. Never changes the count. */
export const ERROR_TYPES = Object.freeze(['substitution', 'omission', 'hesitation', 'mispronunciation', 'reversal']);
/** DIBELS: a word the student stops on for this long is read for them and counts as an error. */
export const HESITATION_SECONDS = 3;

/**
 * The app's first marks, from the alignment alone: every passage word up to the furthest one reached that no heard word
 * matched is an error (an omission when nothing was heard in its place, else a substitution), and a matched word that
 * started more than three seconds after the word before it is a hesitation. Restarts and repeated words are not errors.
 * -> { marks: [{ w, k: 'e', t }], attempted }
 */
export function draftMarks(words, passageText, alignment = alignToPassage(words, passageText)) {
  const n = alignment.passageWordCount;
  const matched = new Map();   // passage word -> first transcript word index matched to it
  for (const p of alignment.pairs) if (!matched.has(p.passageWord)) matched.set(p.passageWord, p.word);
  const attempted = Math.min(n, alignment.pairs.reduce((m, p) => Math.max(m, p.passageWord + 1), 0));
  const marks = [];
  let lastWord = -1, lastEnd = null;
  for (let i = 0; i < attempted; i++) {
    const at = matched.get(i);
    if (at === undefined) {
      // anything heard between the last matched word and the next one stands in for this word
      let next = null; for (let j = i + 1; j < attempted && next === null; j++) if (matched.has(j)) next = matched.get(j);
      const heardBetween = next === null ? lastWord + 1 < words.length : next - lastWord > 1;
      marks.push({ w: i, k: 'e', t: heardBetween ? 'substitution' : 'omission' });
      continue;
    }
    const w = words[at];
    if (lastEnd !== null && w && Number.isFinite(w.start) && w.start - lastEnd > HESITATION_SECONDS) marks.push({ w: i, k: 'e', t: 'hesitation' });
    lastWord = at; lastEnd = w && Number.isFinite(w.end) ? w.end : lastEnd;
  }
  return { marks, attempted };
}

/** Marks cleaned for storing: in the passage's range, one per word, known kinds and types only, in word order. */
export function cleanMarks(list, wordCount) {
  const seen = new Map();
  for (const m of Array.isArray(list) ? list : []) {
    const w = Math.floor(Number(m && m.w));
    if (!m || !Number.isFinite(w) || w < 0 || w >= wordCount || !MARK_KINDS.includes(m.k)) continue;
    seen.set(w, { w, k: m.k, ...(m.k === 'e' && ERROR_TYPES.includes(m.t) ? { t: m.t } : {}) });
  }
  return [...seen.values()].sort((a, b) => a.w - b.w);
}

// ---------------------------------------------------------------- numbers
/** Error marks that count: errors on words the student reached. A self-correction counts as read correctly. */
export const errorsOf = (marks, attempted) => (marks || []).filter(m => m.k === 'e' && m.w < attempted).length;
export const selfCorrectionsOf = (marks, attempted) => (marks || []).filter(m => m.k === 'sc' && m.w < attempted).length;

/**
 * The deterministic numbers for one reading: { wpm, wcpm, accuracy (0..1), errors, selfCorrections, attempted, seconds }
 * or null when there is nothing to measure. A reading that stopped early counts the words reached (attempted), as an
 * oral reading fluency score does; unread words at the end are not errors.
 */
export function readingNumbers({ wordCount, attempted, seconds, marks }) {
  const n = Math.max(0, Math.min(Math.floor(+wordCount || 0), Math.floor(+attempted || 0)));
  const secs = +seconds;
  if (!n || !(secs > 0)) return null;
  const errors = Math.min(n, errorsOf(marks, n));
  return {
    attempted: n, seconds: secs, errors, selfCorrections: selfCorrectionsOf(marks, n),
    wpm: (n / secs) * 60, wcpm: (Math.max(0, n - errors) / secs) * 60, accuracy: Math.max(0, n - errors) / n,
  };
}

// ---------------------------------------------------------------- levels
/** The scales a teacher can pick. Labels are the page's (js.reading-fluency.scale.*). */
export const SCALES = Object.freeze(['fp', 'lexile', 'atos', 'dra']);
export const DEFAULT_SCALE = 'fp';

/** Accuracy bands (the common informal reading inventory cut points): 95% and up independent, 90 to 94% instructional,
 *  below 90% frustration. */
export const accuracyBand = acc => (!(acc >= 0) ? null : acc >= 0.95 ? 'independent' : acc >= 0.9 ? 'instructional' : 'frustration');

/** Oral reading fluency norms: the 50th percentile WCPM by grade and season (Hasbrouck and Tindal, 2017, grades 1 to 6).
 *  Measured on one-minute reads of grade-level passages, so comparing a whole-passage read with them is an estimate. */
export const NORMS_50 = Object.freeze({ 1: { winter: 29, spring: 60 }, 2: { fall: 50, winter: 84, spring: 100 }, 3: { fall: 83, winter: 97, spring: 112 },
  4: { fall: 94, winter: 120, spring: 133 }, 5: { fall: 121, winter: 133, spring: 146 }, 6: { fall: 132, winter: 145, spring: 146 } });
/** The norms' season for a date: fall August to November, winter December to February, spring March to July. */
export function seasonOf(at) {
  const m = new Date(at).getUTCMonth();   // 0 = January
  return m >= 7 && m <= 10 ? 'fall' : m === 11 || m <= 1 ? 'winter' : 'spring';
}
/** The 50th percentile WCPM for a grade (1 to 6; a higher grade uses grade 6) and season, or null (kindergarten, grade 1
 *  in the fall: no norm). */
export function normFor(grade, season) {
  const g = Math.floor(+grade);
  if (!(g >= 1)) return null;
  const row = NORMS_50[Math.min(6, g)];
  return row[season] ?? null;
}
/** A class's grade as a number ('K' 0, '3' 3, '3-4' 3), or null. */
export function gradeNumber(v) {
  const s = String(v ?? '').trim().toUpperCase();
  if (!s) return null;
  if (/^(K|KG|TK|PK|PRE-?K|R|0)\b/.test(s)) return 0;
  const m = /(\d{1,2})/.exec(s);
  return m ? Math.min(12, +m[1]) : null;
}

// Approximate grade equivalents for each scale (the publishers' own correlation charts differ; these are rough midpoints,
// and every level shown is labelled an estimate). grade: 0 is kindergarten, 3.5 the middle of grade 3.
const FP = [['A', 0], ['B', 0.25], ['C', 0.5], ['D', 0.75], ['E', 1], ['F', 1.15], ['G', 1.3], ['H', 1.45], ['I', 1.6], ['J', 1.8], ['K', 2], ['L', 2.3],
  ['M', 2.6], ['N', 3], ['O', 3.3], ['P', 3.6], ['Q', 4], ['R', 4.3], ['S', 4.6], ['T', 5], ['U', 5.3], ['V', 5.6], ['W', 6], ['X', 6.3], ['Y', 6.6], ['Z', 7]];
const DRA = [[1, 0.2], [2, 0.4], [3, 0.6], [4, 1], [6, 1.15], [8, 1.3], [10, 1.45], [12, 1.6], [14, 1.75], [16, 1.9], [18, 2], [20, 2.2], [24, 2.5], [28, 2.8],
  [30, 3], [34, 3.4], [38, 3.8], [40, 4], [50, 5], [60, 6], [70, 7], [80, 8]];
const LEXILE = [[1, 300], [2, 500], [3, 650], [4, 750], [5, 850], [6, 925], [7, 975], [8, 1025], [9, 1075], [10, 1125], [11, 1175], [12, 1200]];
const nearest = (table, g) => table.reduce((best, row) => (Math.abs(row[1] - g) < Math.abs(best[1] - g) ? row : best), table[0]);

/** A grade equivalent on a scale, as the scale writes it: Guided Reading 'M', Lexile '650L' (below grade 1 'BR', a
 *  beginning reader), ATOS '3.6', DRA '28'. */
export function levelFromGrade(scale, grade) {
  const g = Math.max(0, Math.min(12, +grade || 0));
  if (scale === 'fp') return nearest(FP, g)[0];
  if (scale === 'dra') return String(nearest(DRA, g)[0]);
  if (scale === 'atos') return Math.max(0.1, Math.round(g * 10) / 10).toFixed(1);
  if (scale === 'lexile') {
    if (g < 1) return 'BR';
    let lo = LEXILE[0], hi = LEXILE[LEXILE.length - 1];
    for (let i = 0; i < LEXILE.length - 1; i++) if (g >= LEXILE[i][0] && g <= LEXILE[i + 1][0]) { lo = LEXILE[i]; hi = LEXILE[i + 1]; break; }
    const v = hi[0] === lo[0] ? lo[1] : lo[1] + ((g - lo[0]) / (hi[0] - lo[0])) * (hi[1] - lo[1]);
    return `${Math.round(Math.min(1300, v) / 10) * 10}L`;
  }
  return '';
}
/** A level on a scale as a grade equivalent (the inverse of levelFromGrade), or null when it does not read as one. */
export function gradeFromLevel(scale, level) {
  const s = String(level ?? '').trim().toUpperCase();
  if (!s) return null;
  if (scale === 'fp') { const r = FP.find(x => x[0] === s); return r ? r[1] : null; }
  if (scale === 'dra') { const v = parseInt(s, 10); if (!(v >= 0)) return null; return nearest(DRA.map(([d, g]) => [g, d]), v)[0]; }
  if (scale === 'atos') { const v = parseFloat(s); return v >= 0 && v <= 13 ? v : null; }
  if (scale === 'lexile') {
    if (/^BR/.test(s)) return 0.5;
    const v = parseInt(s, 10); if (!(v >= 0)) return null;
    if (v <= LEXILE[0][1]) return 1;
    for (let i = 0; i < LEXILE.length - 1; i++) if (v >= LEXILE[i][1] && v <= LEXILE[i + 1][1]) return LEXILE[i][0] + (v - LEXILE[i][1]) / (LEXILE[i + 1][1] - LEXILE[i][1]);
    return 12;
  }
  return null;
}
/** A passage's levels made safe: { grade (0..12), fp, lexile, atos, dra } with any missing or unreadable scale filled in
 *  from the grade; null without a usable grade. */
export function cleanPassageLevels(v) {
  if (!v || typeof v !== 'object') return null;
  const g = +v.grade;
  if (!Number.isFinite(g) || g < 0 || g > 12) return null;
  const out = { grade: Math.round(g * 10) / 10 };
  for (const s of SCALES) out[s] = v[s] !== undefined && gradeFromLevel(s, v[s]) !== null ? String(v[s]).trim().toUpperCase().replace(/^(\d+)L?$/, s === 'lexile' ? '$1L' : '$1').slice(0, 8) : levelFromGrade(s, g);
  return out;
}

/**
 * What one reading says about the student's level, on one scale. passage: the passage's levels (cleanPassageLevels) or
 * null; numbers: readingNumbers; grade: the class's grade (for the norm), or null; at: when it was read.
 * -> { band, kind: 'floor' | 'at' | 'ceiling' | null, level (the passage's level on the scale) | null, grade (its grade
 *      equivalent) | null, norm: { grade, season, wcpm } | null, fluency: 'at' | 'near' | 'below' | null }
 * docs/decisions.md "Reading fluency: levels from all readings, an easy reading is a floor (2 Dec 2026)": an easy reading
 * says only that the student reads at least this well, never where they top out, so it is a floor, not an estimate:
 *   - 'floor': independent (95%+) and fluent (WCPM at or near the grade norm, or no norm for the grade): at least this;
 *   - 'at': instructional (90 to 94%), or independent but slow (fluency is the limit): about this level;
 *   - 'ceiling': frustration (below 90%): below this level.
 */
export function studentLevel({ passage, numbers, grade = null, at = Date.now(), scale = DEFAULT_SCALE }) {
  const band = numbers ? accuracyBand(numbers.accuracy) : null;
  const normGrade = grade ?? (passage ? Math.max(1, Math.floor(passage.grade)) : null);
  const season = seasonOf(at), normWcpm = normGrade === null ? null : normFor(normGrade, season);
  const norm = normWcpm ? { grade: normGrade, season, wcpm: normWcpm } : null;
  const fluency = norm && numbers ? (numbers.wcpm >= norm.wcpm ? 'at' : numbers.wcpm >= 0.75 * norm.wcpm ? 'near' : 'below') : null;
  if (!band || !passage) return { band, kind: null, level: null, grade: null, norm, fluency };
  const kind = band === 'frustration' ? 'ceiling' : band === 'independent' && fluency !== 'below' ? 'floor' : 'at';
  const level = passage[scale] || levelFromGrade(scale, passage.grade);
  return { band, kind, level, grade: gradeFromLevel(scale, level) ?? passage.grade, norm, fluency };
}

// ---------------------------------------------------------------- passages by level, Try next
// docs/decisions.md "Reading fluency: starter passages, Try next, passages by level (2 Dec 2026)". All from the
// deterministic numbers (accuracy, WCPM, the passage's stored levels): nothing here needs the AI.

/** The group a level falls in on a scale: Guided Reading by letter, DRA by level, ATOS by whole grade (3.0 to 3.9),
 *  Lexile by hundreds (600L to 699L; BR on its own). -> { key, from, to?, grade (the group's easiest grade, for
 *  ordering) } or null when the level does not read on the scale. */
export function levelGroup(scale, level) {
  const g = gradeFromLevel(scale, level);
  if (g === null) return null;
  const s = String(level).trim().toUpperCase();
  if (scale === 'fp') return { key: s, from: s, grade: g };
  if (scale === 'dra') { const v = String(parseInt(s, 10)); return { key: v, from: v, grade: g }; }
  if (scale === 'atos') { const w = Math.floor(parseFloat(s)); return { key: String(w), from: `${w}.0`, to: `${w}.9`, grade: w }; }
  if (scale === 'lexile') {
    if (/^BR/.test(s)) return { key: 'BR', from: 'BR', grade: 0 };
    const h = Math.floor(parseInt(s, 10) / 100) * 100;
    return { key: String(h), from: `${h}L`, to: `${h + 99}L`, grade: gradeFromLevel('lexile', `${Math.max(h, 1)}L`) ?? 0 };
  }
  return null;
}
/** A passage's group on a scale, or null (not levelled yet). */
export const passageGroup = (p, scale) => (p && p.levels && p.levels[scale] ? levelGroup(scale, p.levels[scale]) : null);


/** The AI's note, tidied: no em dashes, and no stray JSON left at its end (a closing brace or bracket, or a double quote with
 *  no partner), which the model sometimes writes into the note ("...were misread.}"). docs/decisions.md "Reading
 *  fluency: a clean note, a starter's copy in its place (2 Dec 2026)". */
export function cleanNote(note, max = 400) {
  let s = String(note || '').replace(/\u2014/g, ',').trim();
  for (let prev = null; prev !== s;) {
    prev = s;
    s = s.replace(/[\s,]*[}\]]+\s*$/, '').trim();
    if (/["\u201c\u201d]$/.test(s) && (s.match(/["\u201c\u201d]/g) || []).length % 2) s = s.slice(0, -1).trim();
  }
  return s.slice(0, max);
}
/** A starter the teacher has a copy of (the copy's credits name it) is shown as the copy alone: in the picker, the
 *  suggestions and Try next. -> the passages to offer, the teacher's own first */
export function withoutCopiedStarters(own = [], starters = []) {
  const copied = new Set(own.map(p => p.credits && p.credits.starter).filter(Boolean));
  return [...own, ...starters.filter(s => !copied.has(s.id))];
}
/** The passages a student has read, counting a starter's copy as read when they read the starter (and the starter when
 *  they read its copy), so the suggestions never offer the same text again. */
export function readWithCopies(ids = [], own = []) {
  const pairs = own.filter(p => p.credits && p.credits.starter).map(p => [p.id, p.credits.starter]);
  const out = new Set(ids.filter(Boolean));
  for (const [copy, st] of pairs) { if (out.has(copy)) out.add(st); if (out.has(st)) out.add(copy); }
  return [...out];
}
/**
 * Passages (the teacher's own and the starters) grouped by level on the scale, easiest first, then one group of the
 * passages not levelled yet. suggest: a level on the scale (combinedLevel's suggest, or where to start) whose
 * group is marked suggested. -> [{ key ('' for not levelled), from, to, grade, suggested, passages }]
 * Within a group: the teacher's own passages first, then the starters, each by title.
 */
export function groupPassages(passages, scale, { suggest = null } = {}) {
  const groups = new Map(), loose = [];
  for (const p of passages || []) {
    const gr = passageGroup(p, scale);
    if (!gr) { loose.push(p); continue; }
    if (!groups.has(gr.key)) groups.set(gr.key, { ...gr, passages: [] });
    groups.get(gr.key).passages.push(p);
  }
  const want = suggest ? levelGroup(scale, suggest) : null;
  const byTitle = (a, b) => (!!a.starter - !!b.starter) || String(a.title).localeCompare(String(b.title)) || String(a.id).localeCompare(String(b.id));
  const out = [...groups.values()].sort((a, b) => a.grade - b.grade).map(g => ({ ...g, suggested: !!want && want.key === g.key, passages: g.passages.sort(byTitle) }));
  if (loose.length) out.push({ key: '', from: '', grade: null, suggested: false, passages: loose.sort(byTitle) });
  return out;
}

/** Where a student with no readings yet starts: the class's grade, moved on through the school year (fall the grade
 *  itself, winter a third of a grade on, spring two thirds), as a grade equivalent; null without a grade. */
export function startingGrade(classGrade, at = Date.now()) {
  const g = gradeNumber(classGrade);
  if (g === null) return null;
  return Math.min(12, g + { fall: 0, winter: 0.3, spring: 0.6 }[seasonOf(at)]);
}

/**
 * The passages nearest a level a student has not read, for a starting point or a suggestion: the ones in that level's
 * group, else the ones in the nearest group (by grade). read: passage ids the student has read. -> { exact, passages }
 */
export function passagesNear(passages, scale, level, read = []) {
  const want = levelGroup(scale, level); if (!want) return { exact: false, passages: [] };
  const seen = new Set(read), fresh = (passages || []).filter(p => !seen.has(p.id) && passageGroup(p, scale));
  const exact = fresh.filter(p => passageGroup(p, scale).key === want.key);
  if (exact.length) return { exact: true, passages: exact };
  let best = Infinity;
  for (const p of fresh) best = Math.min(best, Math.abs(p.levels.grade - want.grade));
  return { exact: false, passages: fresh.filter(p => Math.abs(p.levels.grade - want.grade) === best) };
}

// ---------------------------------------------------------------- the student's level from all readings
// docs/decisions.md "Reading fluency: levels from all readings, an easy reading is a floor (2 Dec 2026)". The way running
// records work: the level is the highest passage level read at instructional accuracy, or, failing that, somewhere
// between the highest easy reading (a floor) and the lowest frustration reading (a ceiling). Growth wins: readings are
// taken oldest first, and a newer one overrules an older one it contradicts. All from the deterministic numbers.

/** The level groups of a scale, easiest first: [{ key, from, to?, grade, level (a level in the group, as the scale
 *  writes it) }]. Steps on this ladder are what Try next moves by. */
const LADDERS = {};
export function levelLadder(scale) {
  if (LADDERS[scale]) return LADDERS[scale];
  const seen = new Map();
  for (let i = 0; i <= 120; i++) {
    const level = levelFromGrade(scale, i / 10), gr = levelGroup(scale, level);
    if (gr && !seen.has(gr.key)) seen.set(gr.key, { ...gr, level });
  }
  return (LADDERS[scale] = [...seen.values()].sort((a, b) => a.grade - b.grade));
}
/** Where a level sits on its scale's ladder (its group's index; a level in no group of the ladder: the nearest by
 *  grade), or -1 when it does not read on the scale. */
export function ladderIndex(scale, level) {
  const lad = levelLadder(scale), gr = levelGroup(scale, level); if (!gr) return -1;
  const i = lad.findIndex(x => x.key === gr.key); if (i >= 0) return i;
  const g = gradeFromLevel(scale, level);
  return lad.reduce((best, x, j) => (Math.abs(x.grade - g) < Math.abs(lad[best].grade - g) ? j : best), 0);
}
/** The most level groups Try next moves at once. */
export const MAX_JUMP = 4;
/** An easy reading at least this far (in grades) under where the class's grade starts, with WCPM at the grade norm,
 *  jumps straight there. */
export const WELL_BELOW = 1;

/**
 * The student's level from all their readings, on one scale. readings: [{ passage (levels), numbers, at }], oldest
 * first (unlevelled ones are skipped); grade: the class's grade (a number: the norm and the starting level).
 * -> { kind: 'level' | 'atLeast' | 'range' | 'below' | null, level, atLeast, below, grade, suggest, next, last }
 *   level: the estimated level ('level'); atLeast: the floor ('atLeast', 'range'); below: the ceiling ('range',
 *   'below'); grade: its grade equivalent; suggest: the level the picker suggests (the level; for 'atLeast' and 'below'
 *   where Try next goes next; for 'range' the midpoint); next: Try next's step after the newest reading (tryNext);
 *   last: the newest levelled reading (studentLevel's answer, its ladder index i and how many of its kind in a row).
 * Reading by reading (i: the passage's place on the ladder):
 *   floor at i:   clears any ceiling at or below i and any instructional reading at or below i (outgrown);
 *   at i:         clears any ceiling at or below i and any floor above i;
 *   ceiling at i: clears any floor or instructional reading at or above i.
 * Then: the highest instructional reading is the level; else a floor and a ceiling make a range (two groups apart or
 * less: the level is the one just under the ceiling); a floor alone is 'atLeast', a ceiling alone 'below'.
 */
export function combinedLevel(readings, { grade = null, at = Date.now(), scale = DEFAULT_SCALE } = {}) {
  const lad = levelLadder(scale);
  const none = { kind: null, level: null, atLeast: null, below: null, grade: null, suggest: null, next: null, last: null };
  let floors = [], inst = [], ceils = [], last = null;
  for (const r of readings || []) {
    const lv = studentLevel({ passage: r.passage, numbers: r.numbers, grade, at: r.at ?? at, scale });
    if (!lv.kind) continue;
    const i = ladderIndex(scale, lv.level); if (i < 0) continue;
    const e = { ...lv, i, accuracy: r.numbers.accuracy, at: r.at ?? at, streak: last && last.kind === lv.kind ? last.streak + 1 : 1 };
    if (lv.kind === 'floor') { ceils = ceils.filter(x => x.i > i); inst = inst.filter(x => x.i > i); floors.push(e); }
    if (lv.kind === 'at') { ceils = ceils.filter(x => x.i > i); floors = floors.filter(x => x.i <= i); inst.push(e); }
    if (lv.kind === 'ceiling') { floors = floors.filter(x => x.i < i); inst = inst.filter(x => x.i < i); ceils.push(e); }
    last = e;
  }
  if (!last) return none;
  const top = list => (list.length ? list.reduce((a, b) => (b.i >= a.i ? b : a)) : null);
  const f = top(floors), n = top(inst), c = ceils.length ? ceils.reduce((a, b) => (b.i < a.i ? b : a)) : null;
  let out;
  if (n) out = { kind: 'level', level: n.level, grade: n.grade };
  else if (f && c && c.i - f.i <= 2) { const m = c.i - f.i === 2 ? lad[f.i + 1] : f; out = { kind: 'level', level: m.level, grade: m.grade }; }
  else if (f && c) out = { kind: 'range', atLeast: f.level, below: c.level, grade: lad[(f.i + c.i) >> 1].grade };
  else if (f) out = { kind: 'atLeast', atLeast: f.level, grade: f.grade };
  else out = { kind: 'below', below: c.level, grade: c.grade };
  // Try next: from the newest reading and everything known
  const step = (i, kind) => { const j = Math.max(0, Math.min(lad.length - 1, i)); return { kind, idx: j, level: lad[j].level, group: lad[j], edge: false }; };
  const edge = kind => ({ kind, idx: null, level: null, group: null, edge: true });
  const lower = n && (!f || n.i > f.i) ? n : f;
  let next;
  if (last.kind === 'at') next = { kind: last.band === 'instructional' ? 'instructional' : 'practice', idx: last.i, level: last.level, group: null, edge: false };
  else if (last.kind === 'floor') {
    if (c) { const mid = (lower.i + c.i) >> 1; next = mid === lower.i ? step(lower.i, 'found') : step(mid, 'harder'); }
    else if (n && n.i > last.i) next = step(n.i, 'harder');
    else if (last.i >= lad.length - 1) next = edge('harder');
    else {
      let to = last.i + Math.min(MAX_JUMP, 2 ** (last.streak - 1));
      const start = startingGrade(grade, last.at);
      if (start !== null && start - last.grade >= WELL_BELOW && last.fluency === 'at') to = Math.max(to, ladderIndex(scale, levelFromGrade(scale, start)));
      next = step(to, 'harder');
    }
  } else if (lower) { const mid = (lower.i + c.i) >> 1; next = mid === lower.i ? step(lower.i, 'found') : step(mid, 'easier'); }
  else if (c.i <= 0) next = edge('easier');
  else next = step(c.i - Math.min(MAX_JUMP, (last.accuracy < 0.85 ? 2 : 1) * 2 ** (last.streak - 1)), 'easier');
  const suggest = out.kind === 'level' ? out.level : out.kind === 'range' ? lad[(f.i + c.i) >> 1].level : (next.level || out.atLeast || out.below);
  return { ...none, ...out, grade: Math.round(out.grade * 10) / 10, suggest, next, last };
}

/**
 * What to read next, after a reading (the results screen's Try next), from combinedLevel's step:
 *   - 'harder': an easy, fluent reading. No ceiling known: up 1, 2, then 4 level groups for each easy reading in a row;
 *     straight to where the class's grade starts (startingGrade) when the passage is a grade or more under it and WCPM
 *     is at the grade norm. A ceiling known: the midpoint between the floor and the ceiling (a binary search);
 *   - 'easier': a frustration reading: the midpoint between the floor (or the instructional level) and the ceiling;
 *     with neither, a level down (two below 85% accuracy), doubling for each frustration reading in a row;
 *   - 'found': the floor and the ceiling are next to each other: that is the level; read more there;
 *   - 'instructional': 90 to 94%: stay at the passage's level;
 *   - 'practice': 95% or more but WCPM under the norm: stay at this level and build speed;
 *   - null: no numbers or the passage has no level.
 * readings: the student's readings up to and including this one, oldest first ([{ passage, numbers, at }]); the newest
 * is the one Try next answers. The suggestion is a passage in the target level's group the student has not read (the
 * teacher's own first, then the starters), or null: then the page says there is none. edge: no level that way.
 * -> { kind, level, group (levelGroup of the target: name it by its range on ATOS and Lexile), passage | null, edge }
 */
export function tryNext({ readings = [], grade = null, at = Date.now(), scale = DEFAULT_SCALE, passages = [], read = [], current = null }) {
  const mine = readings.length ? readings[readings.length - 1] : null;
  const own = mine ? studentLevel({ passage: mine.passage, numbers: mine.numbers, grade, at: mine.at ?? at, scale }) : null;
  if (!own || !own.kind) return { kind: null, level: null, passage: null, edge: false };
  const nx = combinedLevel(readings, { grade, at, scale }).next;
  if (nx.kind === 'instructional' || nx.kind === 'practice') return { kind: nx.kind, level: nx.level, passage: null, edge: false };
  if (nx.edge) return { kind: nx.kind, level: null, group: null, passage: null, edge: true };
  const grp = levelGroup(scale, nx.level), g = nx.group.grade;
  const seen = new Set([...(read || []), ...(current ? [current] : [])]);
  const pick = (passages || []).filter(p => !seen.has(p.id) && (passageGroup(p, scale) || {}).key === grp.key)
    .sort((a, b) => (!!a.starter - !!b.starter) || Math.abs(a.levels.grade - g) - Math.abs(b.levels.grade - g) || String(a.title).localeCompare(String(b.title)))[0] || null;
  return { kind: nx.kind, level: nx.level, group: grp, passage: pick, edge: false };
}

// ---------------------------------------------------------------- chart
const escXml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/**
 * One small line chart, drawn the way the site's other small charts are (routes/admin.js sparkline): an SVG polyline in
 * the text colour, a caption, dates under it (axisPoints: up to five, the first and last with their values), and the same numbers as a table under "Show as a
 * table". points: [{ label (a short date), value (number) }], oldest first. words: { title, summary, aria, table, when,
 * value } (already in the reader's language). fmt: a value as text. -> HTML (a string) or '' with no points.
 */
/** Which points get a date under a chart: every one up to AXIS_LABELS, else that many spread evenly, the first and the
 *  last always (as the site's other charts label their start, middle and end). */
export const AXIS_LABELS = 5;
export function axisPoints(n) {
  if (n <= 0) return [];
  if (n <= AXIS_LABELS) return [...Array(n).keys()];
  return [...new Set(Array.from({ length: AXIS_LABELS }, (_, k) => Math.round(k * (n - 1) / (AXIS_LABELS - 1))))];
}
/** Where a chart's axis starts: a round number a little under the lowest value (a step of 1, 2 or 5 times a power of
 *  ten, about a quarter of the values' range), never below 0, so the change over time shows (from 0, a WCPM climb from
 *  64 to 104 drew as an almost flat line). docs/decisions.md "Reading fluency: a promo video (2 Dec 2026)". */
export function axisFloor(values) {
  const vs = (values || []).filter(Number.isFinite);
  if (!vs.length) return 0;
  const lo = Math.min(...vs), hi = Math.max(...vs), range = hi - lo || Math.abs(hi) * 0.2 || 1;
  const raw = range / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map(k => k * mag).find(s => s >= raw);
  return Math.max(0, Math.floor((lo - step / 2) / step) * step);
}
export function lineChart(points, words, fmt = v => String(Math.round(v)), { min = null, max = null } = {}) {
  const pts = (points || []).filter(p => Number.isFinite(p.value));
  if (!pts.length) return '';
  const lo = min ?? Math.min(...pts.map(p => p.value)), hi0 = max ?? Math.max(...pts.map(p => p.value)), hi = hi0 > lo ? hi0 : lo + 1;
  const w = 300, h = 64, step = pts.length > 1 ? w / (pts.length - 1) : 0;
  const y = v => (h - 6 - ((v - lo) / (hi - lo)) * (h - 12)).toFixed(1);
  const xy = pts.map((p, i) => `${(pts.length > 1 ? i * step : w / 2).toFixed(1)},${y(p.value)}`);
  const line = pts.length > 1 ? `<polyline points="${xy.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>` : '';
  const dots = pts.length > 1 ? '' : xy.map(p => { const [cx, cy] = p.split(','); return `<circle cx="${cx}" cy="${cy}" r="3" fill="currentColor"/>`; }).join('');
  const first = pts[0], last = pts[pts.length - 1];
  return `<figure class="panel rf-chart"><figcaption><b>${escXml(words.title)}</b> <span class="small muted">${escXml(words.summary)}</span></figcaption>`
    + `<svg viewBox="-4 0 ${w + 8} ${h}" preserveAspectRatio="none" role="img" aria-label="${escXml(words.aria)}">${line}${dots}</svg>`
    + `<div class="xaxis" aria-hidden="true">${axisPoints(pts.length).map(i => `<span>${escXml(pts[i].label)}${i === 0 || i === pts.length - 1 ? `: ${escXml(fmt(pts[i].value))}` : ''}</span>`).join('')}</div>`
    + `<details><summary>${escXml(words.table)}</summary><div class="tblwrap"><table class="tbl small"><thead><tr><th>${escXml(words.when)}</th><th>${escXml(words.value)}</th></tr></thead><tbody>`
    + pts.slice().reverse().map(p => `<tr><td>${escXml(p.label)}</td><td dir="ltr">${escXml(fmt(p.value))}</td></tr>`).join('')
    + '</tbody></table></div></details></figure>';
}
