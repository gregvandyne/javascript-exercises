// A course step's slide deck as an editable PowerPoint file (prototype: scripts/deck-pptx.js writes one; nothing on the
// site offers it yet). The deck is the one the course page shows (services/courses.js steps), already cleaned; each
// slide kind has one fixed layout here, so the file looks the same whoever writes the deck:
//   - a title slide: the course, the step's title and topic;
//   - text: the title, the words on the left, the slide's picture on the right (the words take the whole width when
//     there is no picture);
//   - example: the same, with its steps as a numbered list, or its rows as a table;
//   - words: a two-column table, word and meaning;
//   - mission: the words, then the game's picture.
// Every text box is real text the teacher can edit. Pictures come from `picture(slide)` (the caller rasterises the
// slide's screenshot crop or drawn diagram to PNG; null leaves the slide without one), because PowerPoint, Keynote and
// Google Slides do not all read WebP or this SVG. The speaker notes carry what the course reads aloud (say), the guided
// focus cues in order and the picture's alt. Arial everywhere: the site's font is not on most teachers' computers and
// a .pptx cannot carry it.
import PptxGenJS from 'pptxgenjs';

const W = 13.333, H = 7.5, M = 0.6;
const C = { cream: 'FFFDF2', ink: '141414', leaf: '1F9D63', mint: '66C792', spark: 'FFD23F', soft: 'E8F5EE', muted: '5B5B5B' };
const FONT = 'Arial';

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

function frame(pptx, title) {
  const slide = pptx.addSlide({ masterName: 'OOMBA' });
  if (title) slide.addText(title, { x: M, y: 0.45, w: W - 2 * M, h: 0.95, fontFace: FONT, fontSize: 34, bold: true, color: C.ink, valign: 'middle', margin: 0, fit: 'shrink' });
  return slide;
}

/**
 * -> Promise<Buffer>: the .pptx for one step. step: { title, topic, slides, talk } (services/courses.js); course:
 * { title } or null; picture(slide) -> Promise<{ data: 'image/png;base64,...', w, h } | null>.
 */
export async function deckPptx(step, { course = null, picture = async () => null } = {}) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = step.title || '';
  pptx.company = 'Oomba Academy';
  pptx.defineSlideMaster({
    title: 'OOMBA',
    background: { color: C.cream },
    objects: [{ rect: { x: 0, y: H - 0.18, w: W, h: 0.18, fill: { color: C.leaf } } }],
  });

  // The title slide.
  const first = pptx.addSlide({ masterName: 'OOMBA' });
  first.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.35, h: H, fill: { color: C.mint }, line: { color: C.mint } });
  if (course && course.title) first.addText(course.title, { x: 1.1, y: 1.6, w: W - 2.2, h: 0.6, fontFace: FONT, fontSize: 20, bold: true, color: C.leaf, margin: 0 });
  first.addText(step.title || '', { x: 1.1, y: 2.3, w: W - 2.2, h: 1.9, fontFace: FONT, fontSize: 54, bold: true, color: C.ink, valign: 'top', margin: 0, fit: 'shrink' });
  if (step.topic && step.topic !== step.title) first.addText(step.topic, { x: 1.1, y: 4.3, w: W - 2.2, h: 0.8, fontFace: FONT, fontSize: 26, color: C.muted, margin: 0 });
  if (step.talk) first.addNotes(step.talk);

  for (const s of step.slides || []) {
    const slide = frame(pptx, s.title);
    const pic = await picture(s).catch(() => null);
    const top = 1.6, bottom = H - 0.55, hAll = bottom - top;
    if (s.kind === 'words') {
      if (s.text) slide.addText(s.text, { x: M, y: top, w: W - 2 * M, h: 0.7, fontFace: FONT, fontSize: 22, color: C.muted, margin: 0, valign: 'top' });
      const rows = (s.words || []).map(w => [
        { text: w.word, options: { bold: true, color: C.leaf, fontSize: 26 } },
        { text: w.means || '', options: { fontSize: 22 } },
      ]);
      if (rows.length) slide.addTable(rows, { x: M, y: top + (s.text ? 0.9 : 0), w: W - 2 * M, colW: [3.4, W - 2 * M - 3.4], fontFace: FONT, color: C.ink, valign: 'middle', border: { type: 'solid', pt: 1, color: 'D9D2B8' }, fill: { color: 'FFFFFF' }, rowH: 0.85, margin: 0.12 });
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
    if (runs.length) slide.addText(runs, { x: M, y: top, w: colW, h: textH, fontFace: FONT, fontSize: size, color: C.ink, valign: 'top', margin: 0 });
    if (rows) {
      const n = Math.max(...rows.map(r => r.length));
      slide.addTable(rows.map((r, i) => Array.from({ length: n }, (_, j) => ({ text: r[j] ?? '', options: i === 0 ? { bold: true, fill: { color: C.soft } } : {} }))),
        { x: M, y: top + textH + 0.15, w: colW, fontFace: FONT, fontSize: 18, color: C.ink, border: { type: 'solid', pt: 1, color: 'D9D2B8' }, fill: { color: 'FFFFFF' }, margin: 0.08 });
    }
    if (pic) {
      const box = { x: M + colW + 0.4, y: top, w: W - M - (M + colW + 0.4), h: hAll };
      const at = fitIn(box, pic.w, pic.h);
      slide.addImage({ data: pic.data, ...at, altText: s.alt || (s.visual && s.visual.label) || s.title || '' });
    }
    slide.addNotes(notesOf(s));
  }
  return pptx.write({ outputType: 'nodebuffer' });
}
