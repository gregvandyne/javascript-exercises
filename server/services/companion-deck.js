// The Oomba chat makes slides (makeDeck; docs/plans/slides-and-diagrams.md 1.4; docs/decisions.md "Chat: makeDeck (4 Dec
// 2026)"). A teacher asked "Build me a PowerPoint for multiplying fractions. A step by step guide for this." and the chat
// could only draw one diagram. Now:
//   - The model never designs a slide: it picks one of the teacher decks' layouts for each slide and fills in its fields
//     (services/deck-format.js, the editor's own format). The tool's description and schema are written from LAYOUTS,
//     so the layouts and their limits the model is told are always the ones cleanDeck enforces.
//   - The app checks it (cleanDeck, strict): too long, too many or missing comes back to the model as errorText (which
//     slide, which field, the limit) to fix and call again. Nothing is saved until it passes.
//   - A diagram slide carries makeDiagram data (services/make-diagram.js), checked and drawn by the same code.
//   - Students' names never go to or from the AI: a deck that names one (or a placeholder like [student 1]) goes back to
//     the model to take it out, and nothing is saved.
//   - Saved with the answer as the teacher's own deck (services/teacher-decks.js createDeck, source 'chat'): in My library
//     (Slides), opened, edited, presented and downloaded like any deck. The card shows its first slides drawn by the
//     server (views/teacher-decks.js slideHtml) in the brand that applies now, with Open, Edit, Download as PowerPoint
//     and Open in Hub (public/js/companion-deck.js).
// Who: a teacher with the chat (the Teacher plan) who has decks (teacher-decks.js canMake: school staff).
import { LAYOUTS, LAYOUT_IDS, MAX_SLIDES, MAX_TITLE, MAX_NOTES, cleanDeck, DeckError, errorText } from './deck-format.js';
import { KIND_NAMES } from './make-diagram.js';
import { scrub } from '../builder/lesson.js';
import * as TD from './teacher-decks.js';
import * as B from './brands.js';
import { themeFor } from './deck-theme.js';
import { slideHtml, themeVars } from '../views/teacher-decks.js';

/** Slides the card draws (the rest are counted: "+3 more"). */
export const THUMBS = 8;

/** What each layout is for, in the model's words (its fields and limits come from LAYOUTS). */
export const LAYOUT_USE = Object.freeze({
  title: 'the first slide: the deck\'s title and a subtitle (the grade or the goal)',
  idea: 'one big idea, rule or question in a sentence or two',
  two: 'two columns side by side (compare two things, or a rule and its examples), each a short list with an optional heading',
  diagram: 'a maths picture drawn from data, with a caption: diagram is makeDiagram\'s data, exactly in the shape of one of its examples',
  example: 'a worked example: the problem, its steps in order (one short line each) and the answer',
  turn: 'practice for the class: a prompt and problems to try, without their answers',
  words: 'key words, each a word and what it means',
  summary: 'what to remember, as short points',
  check: 'an exit check: a few questions to end the lesson',
});

/** One layout in words: "- example: a worked example... Fields: title (up to 70 characters), problem (up to 100,
 *  required), ..." */
function layoutLine(id) {
  const L = LAYOUTS[id], need = new Set(L.need), req = k => (need.has(k) ? ', required' : '');
  const parts = [
    ...Object.entries(L.fields).map(([k, n]) => `${k} (text, up to ${n} characters${req(k)})`),
    ...Object.entries(L.lists || {}).map(([k, [min, max, each]]) => `${k} (a list of ${min} to ${max} items, each up to ${each} characters${req(k)})`),
    ...(L.words ? [`words (${L.words[0]} to ${L.words[1]} of { word (up to ${L.words[2]} characters), means (up to ${L.words[3]}) }${req('words')})`] : []),
    ...(id === 'diagram' ? [`diagram (makeDiagram's data: { type, label, ... }${req('diagram')})`] : []),
  ];
  return `- ${id}: ${LAYOUT_USE[id]}. Fields: ${parts.join(', ')}.`;
}

/** The chat's tool (services/companion.js toolsFor: a teacher with the chat who has decks). */
export const TOOL = Object.freeze({
  name: 'makeDeck',
  description: `Make slides (a slide deck, a PowerPoint, a presentation) and save them to the teacher's My library (Slides): a card under your answer shows the first slides, with Open, Edit, Download as PowerPoint and Open in Hub. You never design a slide: for each slide you pick a layout and fill in its fields, and Oomba draws it in the teacher's slides brand. The app checks every limit: anything too long, too many or missing comes back as an error naming the slide and field: fix it and call again with the whole deck. Nothing is saved until it passes. A good deck: 6 to 12 slides (at most ${MAX_SLIDES}), one idea a slide, short lines in plain words at the class's level, correct maths. Start with a title slide. For a method ("a step by step guide"), a big idea, then worked examples with their steps, a diagram slide where a picture helps (for fractions: fraction bars or a bar model), a your-turn slide and an exit check, then a summary. Each slide may have notes (speaker notes, up to ${MAX_NOTES} characters): what the teacher says. The deck's title is up to ${MAX_TITLE} characters. Never a student's name or placeholder. Diagram types for a diagram slide: ${KIND_NAMES.join(', ')} (each exactly as makeDiagram's example for it). The layouts:\n${LAYOUT_IDS.map(layoutLine).join('\n')}`,
  input_schema: {
    type: 'object', required: ['title', 'slides'],
    properties: {
      title: { type: 'string', description: `The deck's title, up to ${MAX_TITLE} characters.` },
      slides: { type: 'array', minItems: 1, maxItems: MAX_SLIDES, description: 'The slides in order, each a layout and its fields.',
        items: { type: 'object', required: ['layout'], additionalProperties: true,
          properties: { layout: { type: 'string', enum: LAYOUT_IDS }, notes: { type: 'string', description: `Speaker notes, up to ${MAX_NOTES} characters.` } } } },
    },
  },
});

/** Every word on a deck the model wrote (titles, fields, lists, words, notes, a diagram's labels), as one text. */
function allText(v) {
  const out = [];
  const walk = x => { if (typeof x === 'string' || typeof x === 'number') out.push(String(x)); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(v);
  return out.join('\n');
}

/** The model's deck checked: { ok: true, deck } (cleaned) or { ok: false, error } in words for the model. names: the
 *  teacher's students' names (ctx.names). */
export function checkDeck(input, names = []) {
  const words = allText(input);
  if (/\[student(?: \d+)?\]/i.test(words) || (names.length && scrub(words, names, { contacts: false }).removed.names))
    return { ok: false, error: 'Slides never name a student: take out every student\'s name and placeholder (like [student 1]) and call again. Nothing was saved.' };
  try { return { ok: true, deck: cleanDeck(input) }; } catch (e) {
    if (!(e instanceof DeckError)) throw e;
    return { ok: false, error: `${errorText(e)} Fix it and call makeDeck again with the whole deck. Nothing was saved.` };
  }
}

/** The brand's look now (as routes/teacher-decks.js lookOf: the logo by its address). */
async function lookOf(u) {
  const b = await B.brandFor(u);
  return { theme: themeFor(b.brand), logo: b.brand && b.brand.logo ? `/${b.brand.logo}` : '' };
}

/** Save a checked deck as the teacher's own (source 'chat') -> the card's made, or null. t: the answer's language. */
export async function saveDeck(u, deck, t) {
  if (!(await TD.canMake(u))) return null;
  let d;
  try { d = await TD.createDeck(u, deck, { source: 'chat' }); } catch (e) { if (e instanceof DeckError) return null; throw e; }
  if (!d) return null;
  const look = await lookOf(u), n = d.deck.slides.length;
  return {
    kind: 'deck', id: d.id, title: d.title, n,
    href: `/decks/${d.id}`, editHref: `/decks/${d.id}/edit`, pptx: `/api/decks/${d.id}/pptx`,
    vars: themeVars(look.theme),
    thumbs: d.deck.slides.slice(0, THUMBS).map((s, i) => String(slideHtml(s, look.theme, { logo: look.logo, label: t('decks.slideOf', { n: i + 1, count: n }) }))),
  };
}
