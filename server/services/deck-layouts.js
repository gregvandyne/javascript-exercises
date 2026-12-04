// A teacher deck's layouts and their limits (services/deck-format.js checks a deck against them; docs/decisions.md
// "Teacher decks (4 Dec 2026)"). On their own, with no imports, so the PowerPoint writer (services/deck-pptx.js, also
// bundled for the browser: public/js/deck-pptx.js) sizes words the way the page does without the diagram code.

/** The layouts, in the order the editor's Add slide menu lists them. Each: its fields and their limits. */
export const LAYOUTS = Object.freeze({
  title: { fields: { title: 90, subtitle: 140 }, need: ['title'] },
  idea: { fields: { title: 70, text: 220 }, need: ['text'] },
  two: { fields: { title: 70, leftHead: 40, rightHead: 40 }, lists: { left: [1, 5, 60], right: [1, 5, 60] }, need: ['left', 'right'] },
  diagram: { fields: { title: 70, caption: 160 }, need: ['diagram'] },
  example: { fields: { title: 70, problem: 100, answer: 60 }, lists: { steps: [1, 5, 70] }, need: ['problem', 'steps'] },
  turn: { fields: { title: 70, prompt: 100 }, lists: { items: [1, 6, 60] }, need: ['items'] },
  words: { fields: { title: 70 }, words: [1, 5, 24, 80], need: ['words'] },
  summary: { fields: { title: 70 }, lists: { points: [1, 5, 100] }, need: ['points'] },
  check: { fields: { title: 70 }, lists: { items: [1, 4, 110] }, need: ['items'] },
});
export const LAYOUT_IDS = Object.freeze(Object.keys(LAYOUTS));

/** How full a slide is, for the size of its words: 0 (roomy), 1 or 2 (near its limits: a step smaller), the same on
 *  the page (views/teacher-decks.js tds-z1, tds-z2) and in the PowerPoint file (services/deck-pptx.js). Each list item
 *  counts at least half a line (a short one still takes its own). The limits are set so a slide full to every limit
 *  fits at step 2 (tests/unit/teacher-decks-browser.test.js). */
export function densityOf(s) {
  const L = s && LAYOUTS[s.layout];
  if (!L) return 0;
  let cap = 0, used = 0;
  for (const [k, max] of Object.entries(L.fields)) { if (k === 'title') continue; cap += max; used += String(s[k] || '').length; }
  for (const [k, [, max, each]] of Object.entries(L.lists || {})) { cap += max * each; for (const x of s[k] || []) used += Math.max(String(x).length, each / 2); }
  if (L.words) { const [, max, w, m] = L.words; cap += max * (w + m); for (const x of s.words || []) used += Math.max(String(x.word || '').length + String(x.means || '').length, (w + m) / 2); }
  const r = cap ? used / cap : 0;
  return r > 0.7 ? 2 : r > 0.45 ? 1 : 0;
}
