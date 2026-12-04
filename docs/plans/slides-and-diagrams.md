# Slides and diagrams: teachers make decks and graphics with Oomba (plan, 4 Dec 2026)

Status: prototype only (`server/services/deck-pptx.js`, `scripts/deck-pptx.js`; docs/decisions.md "Course decks as
PowerPoint files: a prototype"). Nothing below is built yet.

## 0. The goal

A teacher can say, in the Oomba chat or a simple editor, "make me 8 slides on equivalent fractions for grade 4" or "draw
a number line from 0 to 2 in quarters" or "a diagram of the water cycle", and get something that looks designed, is
correct, can be edited, shows in the Hub, and downloads as an editable PowerPoint.

The rule that makes this good, for slides and graphics alike: **the model never draws freely**. It picks a designed
layout or diagram type and fills in its data; Oomba's own code draws it; the result is rendered and checked before the
teacher sees it.

## 1. Slides

1. **Themes.** A theme object (colours, heading and body fonts with a fallback, background, decoration, logo) read by
   every layout in deck-pptx.js and the HTML renderer. Presets: Oomba, Futuristic, Chalkboard, Playful, Minimal. A
   brand kit (logo, 2-3 colours, a font from a safe list) per teacher or school. Text that would fail contrast switches
   to ink or white; a logo is converted to PNG and capped in size. Diagrams take the theme's colours.
2. **Download as PowerPoint** on a course step for teachers, built in the browser (it turns WebP and SVG into PNG
   itself, so the server needs no Chromium).
3. **Teacher decks**: a deck format (slides of fixed layouts: title, big idea, two columns, diagram + caption, worked
   example, your turn, words, picture, summary, exit check), a simple editor, decks in My library, shown in the Hub's
   teacher's area and the day plan's slides part.
4. **The chat drafts decks** (Teacher plan): a tool that returns the deck format, checked against the reading-load
   rules the course decks use, rendered and checked (overflow, overlap, empty slides) before the card shows.
5. **Benchmark**: about 30 real teacher prompts, scored against a rubric and reference decks, run on every change to
   the prompt, the layouts or the model.

## 2. Graphics and diagrams

A teacher can ask for a graphic on its own ("make a bar model for 3/4 of 24", "a timeline of the American
Revolution", "a poster of the classroom rules") or inside a deck. Three engines, chosen by what is asked for:

### 2a. Math and science diagrams: Oomba's own diagram engine (built, reused)

The course decks already draw about 30 diagram types from data, cleaned and checked: place-value cards, number lines
with hops, bar models, fraction bars, arrays, tiles, shapes, grids, charts, tables, tallies, spinners, clocks, the
coordinate plane, box plots, angles, right triangles, nets and flows (`services/diagrams.js` DIAGRAM_TYPES and
cleanDiagram, `services/diagrams-pro.js`, `views/nq-diagrams.js`, `views/courses.js` visualSvg). A new chat tool,
`makeDiagram`, returns `{ type, label, ...data }`; the same cleaner rejects anything malformed and the same SVG draws it.
The numbers in the drawing are the numbers the teacher asked for, which an image model cannot promise.

Graphs of functions and interactive geometry use JSXGraph (already vendored, `public/vendor/jsxgraph`).

### 2b. Flowcharts, timelines, cycles, concept maps: Mermaid

**Mermaid** (MIT, a JavaScript library) draws flowcharts, timelines, mind maps, sequence diagrams, cycles and
classification trees from short text. The chat writes Mermaid text; the browser renders it in the theme's colours; the
teacher can edit the words. For a hand-drawn, freely editable look, the same diagram can open in **Excalidraw** (MIT).

The skill to start from: **gstack's `diagram` skill** (garrytan/gstack, MIT): it turns a description or Mermaid
text into Mermaid source, an editable Excalidraw file and SVG/PNG. Its prompt and workflow can be adapted for the chat's
tool description and validation, keeping its copyright and licence notice. Check its LICENSE file before copying.

### 2c. Posters and designed graphics: canvas-design's method

For a poster, a title card or a classroom sign, Anthropic's **canvas-design** skill (anthropics/skills; listed as
Apache-2.0, to be confirmed in its LICENSE.txt before reuse) shows the method: a short written design brief first, then a
composition from shapes, type and space, rendered to PNG/PDF and checked. In Oomba this becomes poster layouts (like the
slide layouts) in the theme, filled by the chat, with the same render and check. Unlike the pptx skill, which is
proprietary, canvas-design can be adapted with attribution if its licence is confirmed.

### 2d. Not by default: AI-generated pictures

Photos and illustrations from an image model are left out of the first version: they cannot be trusted to draw the
right numbers or facts, and pictures made for children need their own safety review. If added later: Teacher plan only,
never a student's name or face, a safety filter, and never for a diagram that 2a or 2b can draw.

### 2e. The same checks as slides

Every graphic is rendered and checked before the teacher sees it (labels inside the frame, no overlap, text large
enough to read from the back of the room), carries alt text (the diagram's label, and for 2a the drawing's data in
words, as `diagramAlt` does today), and exports as a PNG, an SVG, or a slide.

## 3. Builder and chat guidance (CLAUDE.md)

Each step that lets the chat make slides or graphics updates, in the same PR: the chat's system prompt and tool
descriptions (`server/services/companion*.js`, `companion-actions/`), a how-to in companion-help.js, the
guidance-sync note, and `tests/unit/companion-knowledge.test.js`. Vocabulary: "slides" and "diagram" are new words for
the chat, decided in docs/decisions.md before the first such PR. The chat is a Teacher plan feature; anything the Hub
shows every teacher (a deck in the teacher's area, Download as PowerPoint) never promises Oomba.

## 4. Order

1. Themes (1.1), with diagrams in the theme's colours.
2. `makeDiagram` on the existing engine (2a): the quickest win, already correct and on brand.
3. Download as PowerPoint (1.2).
4. Teacher decks and the editor (1.3).
5. The chat drafts decks (1.4), using `makeDiagram` for its pictures.
6. Mermaid diagrams (2b), adapting the gstack skill.
7. Posters (2c).
8. The benchmark (1.5), from step 5 on.

## 5. Decisions for Greg

- Free for every teacher, or Teacher plan only (the chat parts are Teacher plan either way).
- The presets, and whether a brand kit belongs to a teacher or a school.
- Whether AI-generated pictures (2d) are wanted at all.
