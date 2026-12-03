// Flashcards' Print (BRB.print, docs/sdk.md "Printing"): as Crossword's and Word Hunt's, the game sends its set as plain
// data and the play page asks POST /api/games/:id/print, which checks it here and answers with the printable page. Never
// HTML from the game: the cards go through cleanFlashItems (the site's text filter on every term, definition and the
// title; an old set's emoji is dropped there: cards are words).
// Two ways to print (doc.as):
//   'cards' cut-out cards (docs/decisions.md "Flashcards: sounds on the word side, double-sided print (3 Dec 2026)"):
//           sheets of 8 whole cards (2 across, 4 down; every cell a fixed 90 x 55 mm, empty cells on the last sheet so
//           the grid never moves), each sheet a page of fronts (the terms, with a card's note under its term) then a
//           page of backs (the definitions). The back page is the front page mirrored left to right (each row's
//           columns in reverse order), with the grid centred on the page and the same fixed top on both, so printed
//           on both sides with "flip on long edge" every back lands behind its own front, on A4 and US Letter alike
//           (no page size is set: the grid fits inside both, and centring makes the paper's width not matter). Every
//           page is a fixed height that fits both papers, so a card never splits across pages and nothing spills onto
//           an extra page: exactly ceil(n / 8) * 2 pages. Long words get a smaller size class (fitClass), and a card
//           clips anything left over inside itself. Dashed lines to cut along.
//   'list'  a study sheet: the terms (each with its note) and definitions in a two-column table, with Name and Date.
// There is no answer key: the cards are the answers. note: the teacher's own instructions, printed on the study sheet.
// Pictures (services/flash-pics.js): a card's own picture ('img:<id>') prints on its side as an <img> from our own
// route, only where the caller's picSrc gives one (this viewer may see it); a picture they may not see, or one still
// being painted, is left off. Its alt text is the card's own words.
import { cleanFlashItems, SET_ID } from './game-sets.js';
import { cleanPrintNote } from './print-note.js';
import { cleanText } from './textfilter.js';

export const PRINT = { bytes: 24000, cols: 2, rows: 4, perSheet: 8 };
const KEYS = new Set(['t', 'c', 'a', 'as', 'set', 'note', 'key']);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The game's print request -> { ok: true, doc: { t, c, as, set, note } } or { ok: false, code: 'bad' }. */
export function cleanFlashPrintDoc(raw) {
  const no = { ok: false, code: 'bad' };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return no;
  let size; try { size = JSON.stringify(raw).length; } catch { return no; }
  if (size > PRINT.bytes || Object.keys(raw).some(k => !KEYS.has(k))) return no;
  if (raw.key !== undefined && raw.key !== false) return no;   // no answer key: the cards are the answers
  const as = raw.as === undefined ? 'cards' : raw.as;
  if (as !== 'cards' && as !== 'list') return no;
  if (raw.set !== undefined && raw.set !== '' && (typeof raw.set !== 'string' || !SET_ID.test(raw.set))) return no;
  const items = cleanFlashItems([{ t: raw.t === undefined ? '' : raw.t, c: raw.c, ...(raw.a ? { a: raw.a } : {}) }]);   // a card's note too
  if (!items) return no;
  let note = cleanPrintNote(raw.note);
  if (note === null) return no;
  if (note) { const cn = cleanText(note, 400); if (!cn.ok) return no; note = cn.value; }
  return { ok: true, doc: { t: items[0].t, c: items[0].c, as, set: raw.set || '', note, key: false } };
}

const foot = (t, code, link) => `<footer class="cwp-foot"><span>${esc(t('play.print.made'))}</span>${code ? `<span>${esc(t('play.print.code', { code }))}</span>` : ''}${link ? `<span dir="ltr" class="cwp-link">${esc(link)}</span>` : ''}</footer>`;
/** A side's picture: our own picture (its src from picSrc; '' when this viewer may not see it). Never an emoji. */
function picHtml(pic, alt, picSrc, cls) {
  if (!pic || !pic.startsWith('img:')) return '';
  const src = picSrc ? picSrc(pic) : '';
  return src && /^\/api\/games\/[\w-]+\/flash-pics\/[A-Za-z0-9]+(\?set=s-[a-z0-9]+)?$/.test(src) ? `<img class="${cls}-img" src="${esc(src)}" alt="${esc(alt)}">` : '';
}

/** A run of sounds that must stay on one line ("Sounds: /g/ /o/ /t/.", "/wu/,"), as the game's FlashCore.noteRuns. */
const RUN = /(?:\b(?:sounds?|heart\s+parts?)\s*:\s*)?\/[^/\s]{1,6}\/(?:\s+\/[^/\s]{1,6}\/)*[.,;:!?]?/gi;
/** A card's note under its term as HTML (escaped), each run of sounds unbreakable. */
export function noteHtml(note, cls = 'fcp-note') {
  const s = String(note || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  let out = '', at = 0;
  for (const m of s.matchAll(RUN)) { out += esc(s.slice(at, m.index)) + `<span class="fcp-nw">${esc(m[0])}</span>`; at = m.index + m[0].length; }
  return `<span class="${cls}" dir="auto">${out}${esc(s.slice(at))}</span>`;
}
/** A size class for words on a card, by length, so long words shrink to fit the card instead of running off it. */
export function fitClass(text, steps) {
  const n = [...String(text || '')].length;
  const i = steps.findIndex(x => n <= x);
  return ['fcp-f1', 'fcp-f2', 'fcp-f3', 'fcp-f4'][i < 0 ? 3 : i];
}
const TERM_STEPS = [12, 24, 40], DEF_STEPS = [40, 80, 120];
/** One sheet's cells in print order, row by row: the fronts as read (right to left in a right-to-left language), the
 *  backs mirrored (each row's columns reversed), so with the page flipped on its long edge every back is behind its
 *  front. Empty cells are null. */
export function sheetOrder(n, { cols = PRINT.cols, rows = PRINT.rows, rtl = false } = {}) {
  const front = [], back = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) { const k = r * cols + c; row.push(k < n ? k : null); }
    if (rtl) row.reverse();
    front.push(...row); back.push(...row.slice().reverse());
  }
  return { front, back };
}

export function flashPrintHtml(doc, { t, dir = 'ltr', lang = 'en', code = '', link = '', picSrc = null }) {
  const face = (x, back) => {
    const text = back ? x[1] : x[0], pic = picHtml(back ? x[3] || '' : x[2], text, picSrc, 'fcp-pic');
    const fit = fitClass(text, back ? DEF_STEPS : TERM_STEPS);
    const note = back ? '' : noteHtml(x[4]);
    return `<div class="fcp-card ${back ? 'fcp-back' : 'fcp-front'}${pic ? ' fcp-haspic' : ''}">${pic}<span class="fcp-text ${fit}" dir="auto">${esc(text)}</span>${note}</div>`;
  };
  const title = doc.t || t('play.printFlash.untitled');
  const head = `<header class="cwp-head"><h1 dir="auto">${esc(title)}</h1><p class="cwp-lines"><span class="cwp-line">${esc(t('play.print.name'))}<i class="cwp-blank cwp-blank-name"></i></span><span class="cwp-line">${esc(t('play.print.date'))}<i class="cwp-blank"></i></span></p></header>`;
  let body;
  if (doc.as === 'list') {
    body = `<section class="cwp-page fcp-sheet">${head}${doc.note ? `<p class="cwp-mine" dir="auto">${esc(doc.note)}</p>` : ''}
<table class="fcp-table"><thead><tr><th scope="col">${esc(t('play.printFlash.term'))}</th><th scope="col">${esc(t('play.printFlash.def'))}</th></tr></thead><tbody>${doc.c.map(([w, d, p, bp, n]) => `<tr><td dir="auto">${p ? `${picHtml(p, w, picSrc, 'fcp-tpic')} ` : ''}<b>${esc(w)}</b>${noteHtml(n, 'fcp-note fcp-lnote')}</td><td dir="auto">${bp ? `${picHtml(bp, d, picSrc, 'fcp-tpic')} ` : ''}${esc(d)}</td></tr>`).join('')}</tbody></table>
${foot(t, code, link)}</section>`;
  } else {
    const pages = [], sheets = Math.ceil(doc.c.length / PRINT.perSheet);
    const blank = '<div class="fcp-card fcp-blank"></div>';
    for (let s = 0; s < sheets; s++) {
      const chunk = doc.c.slice(s * PRINT.perSheet, (s + 1) * PRINT.perSheet);
      const { front, back } = sheetOrder(chunk.length, { rtl: dir === 'rtl' });
      const bar = side => `<div class="fcp-bar"><p class="fcp-side" dir="auto">${esc(t(side === 'front' ? 'play.printFlash.fronts' : 'play.printFlash.backs', { title }))} <span class="fcp-sheetno">${esc(t('play.printFlash.sheet', { i: s + 1, n: sheets }))}</span></p><p class="fcp-how">${esc(t('play.printFlash.how'))}</p></div>`;
      // the grid is always laid out left to right (dir="ltr"): its order is the paper's, worked out above
      pages.push(`<section class="cwp-page fcp-cards fcp-fronts" data-sheet="${s + 1}">${bar('front')}<div class="fcp-grid" dir="ltr">${front.map(k => (k === null ? blank : face(chunk[k], false))).join('')}</div>${foot(t, code, link)}</section>`);
      pages.push(`<section class="cwp-page fcp-cards fcp-backs" data-sheet="${s + 1}">${bar('back')}<div class="fcp-grid" dir="ltr">${back.map(k => (k === null ? blank : face(chunk[k], true))).join('')}</div>${foot(t, code, link)}</section>`);
    }
    body = pages.join('');
  }
  return `<div class="cwp fcp" lang="${esc(lang)}" dir="${dir === 'rtl' ? 'rtl' : 'ltr'}">${body}</div>`;
}
