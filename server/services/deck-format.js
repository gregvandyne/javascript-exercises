// Teacher decks: the format (docs/plans/slides-and-diagrams.md 1.3; docs/decisions.md "Teacher decks (4 Dec 2026)").
// A deck is a title and a list of slides; every slide is one of a fixed set of layouts, filled in with words (and, on a
// diagram slide, a diagram's data). Nobody draws freely, the teacher in the editor or the Oomba chat (1.4): the layout
// decides where everything goes, and Oomba's own code draws it (views/teacher-decks.js on the page,
// services/deck-pptx.js in the PowerPoint file), in the brand that applies (services/brands.js).
//
// The limits are the reading load a slide can carry and still fit its box at a size the back of a classroom can read
// (the course decks' rule: one idea a slide, short lines). cleanDeck enforces them: too long, too many or missing is an
// error that says what to change (the editor shows it; the chat's tool hands it back to the model to fix), never a
// silent cut.
//
// No database (the chat's tool and the editor's save both call cleanDeck); diagrams are checked by make-diagram.js.
import { KINDS as DIAGRAM_KINDS, makeDiagram } from './make-diagram.js';
import { LAYOUTS, LAYOUT_IDS, densityOf } from './deck-layouts.js';
export { LAYOUTS, LAYOUT_IDS, densityOf };
export const MAX_SLIDES = 20;
export const MAX_TITLE = 90;
export const MAX_NOTES = 1200;

const str = v => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
/** One line of text: no control characters, spaces folded, trimmed. */
const line = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Speaker notes keep their line breaks. */
const notesText = v => str(v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').split('\n').map(x => x.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

export class DeckError extends Error {
  /** code: the en.json key under decks.errors; at: { slide (1-based), field } or null; n: the limit, when there is one. */
  constructor(code, at = null, n = null) { super(code); this.code = code; this.at = at; this.n = n; }
}
/** The error in English words, for the chat's model (the editor says it in the page's language from code, at and n). */
export function errorText(e) {
  const where = e.at ? `Slide ${e.at.slide}${e.at.field ? ` (${e.at.field})` : ''}: ` : '';
  const n = e.n;
  const say = {
    noTitle: 'the deck needs a title.', titleLong: `the deck's title is at most ${n} characters.`, noSlides: 'a deck needs at least one slide.',
    tooMany: `a deck has at most ${n} slides: split it into two decks.`, layout: `layout must be one of: ${LAYOUT_IDS.join(', ')}.`,
    missing: 'this is empty: fill it in or pick another layout.', tooLong: `this is too long for the slide: at most ${n} characters.`,
    fewItems: 'add at least one item.', manyItems: `at most ${n} items fit on this slide: split it, or move some to the next slide.`,
    notesLong: `speaker notes are at most ${n} characters.`, diagram: `the diagram could not be drawn: ${e.detail || 'check its data.'}`,
  };
  return where + (say[e.code] || e.code);
}

function text(v, max, at) {
  const s = line(v);
  if (s.length > max) throw new DeckError('tooLong', at, max);
  return s;
}
function list(v, [min, max, each], at) {
  const a = (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).map(line).filter(Boolean);
  if (a.length > max) throw new DeckError('manyItems', at, max);
  a.forEach((x, i) => { if (x.length > each) throw new DeckError('tooLong', { ...at, field: `${at.field} ${i + 1}` }, each); });
  if (a.length < min) return [];
  return a;
}

/** A diagram slide's data -> the cleaned diagram (services/make-diagram.js, the chat's own checks), or a DeckError. */
function diagramOf(v, at) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = makeDiagram(v);
  if (!r.ok) { const e = new DeckError('diagram', at); e.detail = r.error; throw e; }
  return r.diagram;
}

/** One slide -> its clean shape ({ layout, ...its fields, notes }), or a DeckError. i: its index (0-based). */
export function cleanSlide(s, i) {
  const v = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  const slide = i + 1;
  const layout = LAYOUT_IDS.includes(v.layout) ? v.layout : null;
  if (!layout) throw new DeckError('layout', { slide, field: 'layout' });
  const L = LAYOUTS[layout], out = { layout };
  for (const [k, max] of Object.entries(L.fields)) out[k] = text(v[k], max, { slide, field: k });
  for (const [k, lim] of Object.entries(L.lists || {})) out[k] = list(v[k], lim, { slide, field: k });
  if (L.words) {
    const [min, max, wl, ml] = L.words;
    const ws = (Array.isArray(v.words) ? v.words : []).map(w => ({ word: line(w && w.word), means: line(w && w.means) })).filter(w => w.word || w.means);
    if (ws.length > max) throw new DeckError('manyItems', { slide, field: 'words' }, max);
    ws.forEach((w, j) => {
      if (w.word.length > wl) throw new DeckError('tooLong', { slide, field: `word ${j + 1}` }, wl);
      if (w.means.length > ml) throw new DeckError('tooLong', { slide, field: `meaning ${j + 1}` }, ml);
    });
    out.words = ws.length >= min ? ws : [];
  }
  if (layout === 'diagram') out.diagram = diagramOf(v.diagram, { slide, field: 'diagram' });
  for (const k of L.need) {
    const x = out[k];
    if (!x || (Array.isArray(x) && !x.length)) throw new DeckError('missing', { slide, field: k });
  }
  const notes = notesText(v.notes);
  if (notes.length > MAX_NOTES) throw new DeckError('notesLong', { slide, field: 'notes' }, MAX_NOTES);
  out.notes = notes;
  return out;
}

/** A deck -> { title, slides } cleaned, or throws a DeckError (the first problem found, in slide order). */
export function cleanDeck(d) {
  const v = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  const title = line(v.title);
  if (!title) throw new DeckError('noTitle', null);
  if (title.length > MAX_TITLE) throw new DeckError('titleLong', null, MAX_TITLE);
  const raw = Array.isArray(v.slides) ? v.slides : [];
  if (!raw.length) throw new DeckError('noSlides', null);
  if (raw.length > MAX_SLIDES) throw new DeckError('tooMany', null, MAX_SLIDES);
  return { title, slides: raw.map(cleanSlide) };
}

/** A new slide of this layout, with words to start from (the editor's Add slide; English placeholders the teacher
 *  types over are not wanted, so the fields start empty and the editor shows hints). A diagram slide starts with a
 *  fraction bar the teacher changes. */
export function blankSlide(layout) {
  const L = LAYOUTS[layout] || LAYOUTS.idea, out = { layout: LAYOUTS[layout] ? layout : 'idea' };
  for (const k of Object.keys(L.fields)) out[k] = '';
  for (const k of Object.keys(L.lists || {})) out[k] = [];
  if (L.words) out.words = [];
  if (out.layout === 'diagram') out.diagram = { ...DIAGRAM_KINDS.fraction.example };
  out.notes = '';
  return out;
}

/** A deck that saves even while some slides are unfinished (the editor keeps work in progress): every slide cleaned on
 *  its own, a slide that fails kept as it came (its words cut to their limits) with its problem listed.
 *  -> { deck: { title, slides }, problems: [DeckError] }. */
export function draftDeck(d) {
  const v = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  const problems = [];
  const title = line(v.title).slice(0, MAX_TITLE);
  if (!title) problems.push(new DeckError('noTitle', null));
  const raw = (Array.isArray(v.slides) ? v.slides : []).slice(0, MAX_SLIDES);
  const slides = raw.map((s, i) => {
    try { return cleanSlide(s, i); } catch (e) {
      if (!(e instanceof DeckError)) throw e;
      problems.push(e);
      return roughSlide(s);
    }
  });
  if (!slides.length) problems.push(new DeckError('noSlides', null));
  return { deck: { title, slides }, problems };
}
/** A slide that did not pass, kept within its limits so it still saves and draws. */
function roughSlide(s) {
  const v = s && typeof s === 'object' ? s : {};
  const layout = LAYOUT_IDS.includes(v.layout) ? v.layout : 'idea';
  const L = LAYOUTS[layout], out = { layout };
  for (const [k, max] of Object.entries(L.fields)) out[k] = line(v[k]).slice(0, max);
  for (const [k, [, max, each]] of Object.entries(L.lists || {})) out[k] = (Array.isArray(v[k]) ? v[k] : []).map(x => line(x).slice(0, each)).filter(Boolean).slice(0, max);
  if (L.words) out.words = (Array.isArray(v.words) ? v.words : []).slice(0, L.words[1]).map(w => ({ word: line(w && w.word).slice(0, L.words[2]), means: line(w && w.means).slice(0, L.words[3]) }));
  if (layout === 'diagram') { const r = v.diagram && typeof v.diagram === 'object' ? makeDiagram(v.diagram) : null; out.diagram = r && r.ok ? r.diagram : null; }
  out.notes = notesText(v.notes).slice(0, MAX_NOTES);
  return out;
}

/** A deck in the shape services/deck-pptx.js writes (a course step's: { title, topic, slides }), one file slide per
 *  deck slide. A deck that starts with a title slide has it as the file's title slide; else the file gets one from the
 *  deck's title. */
export function stepOf(deck) {
  const slides = deck.slides.slice();
  const first = slides[0] && slides[0].layout === 'title' ? slides.shift() : null;
  return {
    title: first ? first.title : deck.title,
    topic: first ? first.subtitle : '',
    talk: first ? first.notes : '',
    slides: slides.map(s => ({ ...s, kind: `deck-${s.layout}`, say: s.notes, alt: s.layout === 'diagram' && s.diagram ? s.diagram.label : '' })),
  };
}
/** Every slide's words, for the library's search and the title slide's alt. */
export const wordsOf = deck => deck.slides.map(s => [s.title, s.subtitle, s.text, s.caption, s.problem, s.prompt, ...(s.left || []), ...(s.right || []), ...(s.points || []), ...(s.items || [])].filter(Boolean).join(' ')).join(' ');
