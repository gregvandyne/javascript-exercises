// A course step's slide deck as an editable PowerPoint file. The deck is the one the course page shows
// (services/courses.js steps), already cleaned; each slide kind has one fixed layout here, so the file looks the same
// whoever writes the deck:
//   - a title slide: the course, the step's title and topic;
//   - text: the title, the words on the left, the slide's picture on the right (the words take the whole width when
//     there is no picture);
//   - example: the same, with its steps as a numbered list, or its rows as a table;
//   - words: a two-column table, word and meaning;
//   - mission: the words, then the game's picture;
//   - a teacher deck's slides (kind 'deck-<layout>': services/deck-format.js), each in its own layout (teacherSlide).
// Every layout reads one theme (services/deck-theme.js: a preset, or a teacher's or school's brand): its colours,
// fonts, decoration and logo. Every text box is real text the teacher can edit. Pictures come from `picture(slide)`
// (the caller rasterises the slide's screenshot crop or drawn diagram to PNG; null leaves the slide without one),
// because PowerPoint, Keynote and Google Slides do not all read WebP or this SVG. The speaker notes carry what the
// course reads aloud (say), the guided focus cues in order and the picture's alt.
// Pure enough for the browser: Download as PowerPoint on a course step bundles this file (scripts/build-deck-pptx.js);
// scripts/deck-pptx.js writes the same file in Node.
import PptxGenJS from 'pptxgenjs';
import { themeFor } from './deck-theme.js';
import { densityOf } from './deck-layouts.js';

const W = 13.333, H = 7.5, M = 0.6;
/** The logo's box on a content slide (top right) and on the title slide (bottom right), in inches. */
const LOGO = { w: 1.7, h: 0.75 }, LOGO_TITLE = { w: 3.0, h: 1.3 };

/** The body text size for this many characters, so a long paragraph still fits its box (PowerPoint only shrinks text
 *  to fit once the teacher edits it). */
export const bodySize = (chars, wide) => {
  const n = chars / (wide ? 1.6 : 1);
  return n <= 140 ? 26 : n <= 220 ? 22 : n <= 300 ? 20 : 18;
};

/** The speaker notes for a slide: what the course reads aloud, the focus cues in order, the picture's alt. */
export function notesOf(s) {
  const parts = [];
  if (s.say) parts.push(s.say);
  else if (s.text) parts.push(s.text);
  if (Array.isArray(s.focus) && s.focus.length) parts.push('Point to:\n' + s.focus.map((f, i) => `${i + 1}. ${f.cue}`).join('\n'));
  if (s.alt) parts.push(`Picture: ${s.alt}`);
  return parts.join('\n\n');
}

/** Fit a w x h picture inside a box, centred: { x, y, w, h } in inches. */
export function fitIn(box, w, h) {
  const k = Math.min(box.w / w, box.h / h), fw = w * k, fh = h * k;
  return { x: box.x + (box.w - fw) / 2, y: box.y + (box.h - fh) / 2, w: fw, h: fh };
}

/** The theme's decoration on one slide (drawn first, under the words). first: the title slide. */
function decorate(pptx, slide, th, first) {
  const S = pptx.ShapeType, a = th.shape.accent, b = th.shape.accent2;
  const box = (x, y, w, h, color) => slide.addShape(S.rect, { x, y, w, h, fill: { color }, line: { color, width: 0 } });
  if (th.decoration === 'band') {
    box(0, H - 0.18, W, 0.18, a);
    if (first) box(0, 0, 0.35, H, b);
  } else if (th.decoration === 'grid') {
    box(0, H - 0.08, W, 0.08, a);
    for (let i = 0; i < 4; i++) slide.addShape(S.line, { x: W - 2.4 + i * 0.5, y: H - 0.9, w: 0, h: 0.6, line: { color: th.line, width: 1 } });
    if (first) { box(0, 0, 0.14, H, a); box(0.22, 0, 0.04, H, b); }
  } else if (th.decoration === 'frame') {
    slide.addShape(S.rect, { x: 0.12, y: 0.12, w: W - 0.24, h: H - 0.24, fill: { type: 'none' }, line: { color: th.line, width: 3 } });
    if (first) box(1.1, 4.25, 3.2, 0.06, a);
  } else if (th.decoration === 'dots') {
    [a, b, th.soft].forEach((c, i) => slide.addShape(S.ellipse, { x: 0.35 + i * 0.42, y: H - 0.55, w: 0.28, h: 0.28, fill: { color: c }, line: { color: c, width: 0 } }));
    if (first) slide.addShape(S.ellipse, { x: W - 3.2, y: -1.4, w: 4.6, h: 4.6, fill: { color: th.soft }, line: { color: th.soft, width: 0 } });
  } else if (th.decoration === 'rule') {
    if (!first) box(M, 1.45, W - 2 * M, 0.02, th.line);
    else box(1.1, 4.2, 1.6, 0.05, a);
  }
}

/** The theme's logo on a slide: top right on a content slide, bottom right on the title slide. */
function addLogo(slide, th, first) {
  if (!th.logo) return;
  const b = first ? LOGO_TITLE : LOGO;
  const box = first ? { x: W - M - b.w, y: H - 0.7 - b.h, ...b } : { x: W - M - b.w, y: 0.5, ...b };
  const at = fitIn(box, th.logo.w, th.logo.h);
  // Right-aligned in its box, so a wide logo and a square one end at the same edge.
  slide.addImage({ data: th.logo.data, x: box.x + box.w - at.w, y: at.y, w: at.w, h: at.h, altText: 'Logo' });
}

function frame(pptx, th, title) {
  const slide = pptx.addSlide({ masterName: 'DECK' });
  decorate(pptx, slide, th, false);
  addLogo(slide, th, false);
  const w = W - 2 * M - (th.logo ? LOGO.w + 0.3 : 0);
  if (title) slide.addText(title, { x: M, y: 0.45, w, h: 0.95, fontFace: th.fonts.heading, fontSize: 34, bold: true, color: th.text.title, valign: 'middle', margin: 0, fit: 'shrink' });
  return slide;
}

/** Numbered or bulleted lines as one text box's runs. */
const runsOf = (a, numbered) => a.map(x => ({ text: x, options: { bullet: numbered ? { type: 'number' } : true, breakLine: true, paraSpaceAfter: 8 } }));
/** A size for a slide's words: a step smaller as it fills up (services/deck-format.js densityOf, as on the page). */
const sized = (s, base) => base - [0, 4, 6][densityOf(s)];

/**
 * A teacher deck's slide (services/deck-format.js; kind 'deck-<layout>', from deck-format.js stepOf), each layout in the
 * same places as the page's (views/teacher-decks.js, public/css/teacher-decks.css). pic: a diagram slide's PNG or null.
 */
function teacherSlide(pptx, th, s, pic, { body, table }) {
  const top = 1.6, bottom = H - 0.55, hAll = bottom - top, w = W - 2 * M;
  const layout = s.kind.slice(5);
  if (layout === 'title') {
    const slide = pptx.addSlide({ masterName: 'DECK' });
    decorate(pptx, slide, th, true); addLogo(slide, th, true);
    slide.addText(s.title || '', { x: 1.1, y: 2.0, w: W - 2.2, h: 2.2, fontFace: th.fonts.heading, fontSize: 54, bold: true, color: th.text.title, valign: 'bottom', margin: 0, fit: 'shrink' });
    if (s.subtitle) slide.addText(s.subtitle, { x: 1.1, y: 4.4, w: W - 2.2 - (th.logo ? LOGO_TITLE.w + 0.3 : 0), h: 0.9, fontFace: th.fonts.body, fontSize: 26, color: th.text.muted, margin: 0, valign: 'top' });
    slide.addNotes(notesOf(s));
    return;
  }
  const slide = frame(pptx, th, s.title);
  if (layout === 'idea') {
    slide.addText(s.text || '', { x: M, y: top, w: w * 0.85, h: hAll, fontFace: th.fonts.heading, fontSize: (s.text || '').length <= 120 ? 40 : 32, bold: true, color: th.text.title, valign: 'middle', margin: 0 });
  } else if (layout === 'two') {
    const cw = (w - 0.4) / 2;
    [[s.leftHead, s.left], [s.rightHead, s.right]].forEach(([head, list], i) => {
      const x = M + i * (cw + 0.4);
      slide.addShape(pptx.ShapeType.roundRect, { x, y: top, w: cw, h: hAll, fill: { color: th.panel }, line: { color: th.line, width: 1 }, rectRadius: 0.12 });
      const runs = [...(head ? [{ text: head, options: { bold: true, fontSize: 24, fontFace: th.fonts.heading, breakLine: true, paraSpaceAfter: 10 } }] : []), ...runsOf(list || [], false)];
      slide.addText(runs, { x: x + 0.25, y: top + 0.2, w: cw - 0.5, h: hAll - 0.4, fontFace: th.fonts.body, color: th.text.cell, fontSize: sized(s, 22), valign: 'top', margin: 0 });
    });
  } else if (layout === 'diagram') {
    const capH = s.caption ? 0.6 : 0;
    if (pic) slide.addImage({ data: pic.data, ...fitIn({ x: M, y: top, w, h: hAll - capH - 0.1 }, pic.w, pic.h), altText: s.alt || s.title || '' });
    if (s.caption) slide.addText(s.caption, { x: M, y: bottom - capH, w, h: capH, ...body, color: th.text.muted, fontSize: 20, align: 'center', margin: 0 });
  } else if (layout === 'example') {
    const ansH = s.answer ? 0.7 : 0;
    const runs = [{ text: s.problem || '', options: { bold: true, color: th.text.kicker, fontSize: 28, breakLine: true, paraSpaceAfter: 14 } }, ...runsOf(s.steps || [], true)];
    slide.addText(runs, { x: M, y: top, w, h: hAll - ansH - 0.15, ...body, fontSize: sized(s, 24), valign: 'top', margin: 0 });
    if (s.answer) slide.addText(s.answer, { x: M, y: bottom - ansH, w: Math.min(w, 0.25 * s.answer.length + 1), h: ansH, fontFace: th.fonts.body, fontSize: 24, bold: true, color: th.text.header, fill: { color: th.soft }, margin: 0.12, valign: 'middle' });
  } else if (layout === 'turn') {
    const pH = s.prompt ? 0.7 : 0;
    if (s.prompt) slide.addText(s.prompt, { x: M, y: top, w, h: pH, ...body, color: th.text.muted, fontSize: 24, margin: 0, valign: 'top' });
    const list = s.items || [], half = Math.ceil(list.length / 2), cw = (w - 0.5) / 2;
    [list.slice(0, half), list.slice(half)].forEach((part, i) => {
      if (!part.length) return;
      slide.addText(part.map((x, j) => ({ text: `${i * half + j + 1}.  ${x}`, options: { breakLine: true, paraSpaceAfter: 14 } })),
        { x: M + i * (cw + 0.5), y: top + pH + 0.1, w: cw, h: hAll - pH - 0.1, ...body, fontSize: sized(s, 28), valign: 'top', margin: 0 });
    });
  } else if (layout === 'words') {
    const rows = (s.words || []).map(x => [
      { text: x.word, options: { bold: true, color: th.text.word, fontSize: 26 } },
      { text: x.means || '', options: { fontSize: 22 } },
    ]);
    if (rows.length) slide.addTable(rows, { x: M, y: top, w, colW: [3.4, w - 3.4], ...table, valign: 'middle', rowH: 0.85, margin: 0.12 });
  } else if (layout === 'summary' || layout === 'check') {
    const list = (layout === 'summary' ? s.points : s.items) || [];
    slide.addText(runsOf(list, layout === 'check'), { x: M, y: top, w, h: hAll, ...body, fontSize: sized(s, 28), valign: 'top', margin: 0 });
  }
  slide.addNotes(notesOf(s));
}

/**
 * -> Promise<Buffer | Blob>: the .pptx for one step. step: { title, topic, slides, talk } (services/courses.js);
 * course: { title } or null; picture(slide) -> Promise<{ data: 'image/png;base64,...', w, h } | null>; theme: a theme
 * from deck-theme.js themeFor (the Oomba preset when left out); outputType: 'nodebuffer' (Node) or 'blob' (browser);
 * titleSlide: false leaves out the title slide (a diagram from the chat is one slide on its own).
 */
export async function deckPptx(step, { course = null, picture = async () => null, theme = null, outputType = 'nodebuffer', titleSlide = true } = {}) {
  const th = theme || themeFor(null);
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = step.title || '';
  pptx.company = 'Oomba Academy';
  pptx.theme = { headFontFace: th.fonts.heading, bodyFontFace: th.fonts.body };
  pptx.defineSlideMaster({ title: 'DECK', background: { color: th.bg } });
  const body = { fontFace: th.fonts.body, color: th.text.body };

  // The title slide.
  if (titleSlide) {
    const first = pptx.addSlide({ masterName: 'DECK' });
    decorate(pptx, first, th, true);
    addLogo(first, th, true);
    if (course && course.title) first.addText(course.title, { x: 1.1, y: 1.6, w: W - 2.2, h: 0.6, fontFace: th.fonts.heading, fontSize: 20, bold: true, color: th.text.kicker, margin: 0 });
    first.addText(step.title || '', { x: 1.1, y: 2.3, w: W - 2.2, h: 1.9, fontFace: th.fonts.heading, fontSize: 54, bold: true, color: th.text.title, valign: 'top', margin: 0, fit: 'shrink' });
    if (step.topic && step.topic !== step.title) first.addText(step.topic, { x: 1.1, y: 4.4, w: W - 2.2 - (th.logo ? LOGO_TITLE.w + 0.3 : 0), h: 0.8, fontFace: th.fonts.body, fontSize: 26, color: th.text.muted, margin: 0 });
    if (step.talk) first.addNotes(step.talk);
  }

  const table = { fontFace: th.fonts.body, color: th.text.cell, border: { type: 'solid', pt: 1, color: th.line }, fill: { color: th.panel } };
  for (const s of step.slides || []) {
    if (typeof s.kind === 'string' && s.kind.startsWith('deck-')) {
      const pic = s.kind === 'deck-diagram' ? await picture(s).catch(() => null) : null;
      teacherSlide(pptx, th, s, pic, { body, table });
      continue;
    }
    const slide = frame(pptx, th, s.title);
    const pic = await picture(s).catch(() => null);
    const top = 1.6, bottom = H - 0.55, hAll = bottom - top;
    if (s.kind === 'words') {
      if (s.text) slide.addText(s.text, { x: M, y: top, w: W - 2 * M, h: 0.7, fontFace: th.fonts.body, fontSize: 22, color: th.text.muted, margin: 0, valign: 'top' });
      const rows = (s.words || []).map(w => [
        { text: w.word, options: { bold: true, color: th.text.word, fontSize: 26 } },
        { text: w.means || '', options: { fontSize: 22 } },
      ]);
      if (rows.length) slide.addTable(rows, { x: M, y: top + (s.text ? 0.9 : 0), w: W - 2 * M, colW: [3.4, W - 2 * M - 3.4], ...table, valign: 'middle', rowH: 0.85, margin: 0.12 });
      slide.addNotes(notesOf(s));
      continue;
    }
    // The words column: the text, then the example's steps (numbered) or rows (a table).
    // One text box for the words and an example's numbered steps, so the steps follow the text whatever its length.
    const wide = !pic;
    const colW = wide ? W - 2 * M : 4.9;
    const list = s.kind === 'example' && Array.isArray(s.steps) && s.steps.length ? s.steps : null;
    const rows = s.kind === 'example' && !list && Array.isArray(s.rows) && s.rows.length ? s.rows : null;
    const size = bodySize(String(s.text || '').length + (list ? list.join(' ').length : 0), wide);
    const textH = rows ? Math.min(2.6, hAll * 0.45) : hAll;
    const runs = [
      ...(s.text ? [{ text: s.text, options: { breakLine: true, paraSpaceAfter: list ? 14 : 6 } }] : []),
      ...(list || []).map(x => ({ text: x, options: { bullet: { type: 'number' }, breakLine: true, paraSpaceAfter: 6 } })),
    ];
    if (runs.length) slide.addText(runs, { x: M, y: top, w: colW, h: textH, ...body, fontSize: size, valign: 'top', margin: 0 });
    if (rows) {
      const n = Math.max(...rows.map(r => r.length));
      slide.addTable(rows.map((r, i) => Array.from({ length: n }, (_, j) => ({ text: r[j] ?? '', options: i === 0 ? { bold: true, fill: { color: th.soft }, color: th.text.header } : {} }))),
        { x: M, y: top + textH + 0.15, w: colW, fontSize: 18, ...table, margin: 0.08 });
    }
    if (pic) {
      // No words at all (a diagram on its own): the picture takes the whole width.
      const box = runs.length || rows ? { x: M + colW + 0.4, y: top, w: W - M - (M + colW + 0.4), h: hAll } : { x: M, y: top, w: W - 2 * M, h: hAll };
      const at = fitIn(box, pic.w, pic.h);
      slide.addImage({ data: pic.data, ...at, altText: s.alt || (s.visual && s.visual.label) || s.title || '' });
    }
    slide.addNotes(notesOf(s));
  }
  return pptx.write({ outputType });
}
