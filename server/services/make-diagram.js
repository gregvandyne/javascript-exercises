// Diagrams from the Oomba chat (makeDiagram; docs/plans/slides-and-diagrams.md 2a; docs/decisions.md "Chat:
// makeDiagram (4 Dec 2026)"). The model never draws: it picks one of the course decks' diagram types and fills in its
// data; the same cleaner the decks use (services/courses.js cleanSlide, services/diagrams.js, services/diagrams-pro.js)
// refuses anything malformed, and the same code draws it (views/courses.js visualSvg). The numbers in the drawing are
// the numbers asked for, which an image model cannot promise. The drawing is in the teacher's slides brand
// (services/brands.js, services/deck-theme.js themeSvg), carries alt text (its label and, for the Pro types, its data
// in words: views/nq-diagrams-pro.js diagramAlt) and exports as a PNG, an SVG or a one-slide PowerPoint in the browser.
import { cleanSlide, VISUAL_TYPES } from './courses.js';
import { visualSvg, frameOf } from '../views/courses.js';
import { diagramAlt } from '../views/nq-diagrams-pro.js';
import { themeSvg } from './deck-theme.js';

/** The types the chat may draw, with one worked example each (the tool's description lists them; a test checks every
 *  example cleans and draws). Others the decks use (letters, swap, fix...) are puzzle pieces, not teaching pictures. */
export const KINDS = Object.freeze({
  numberline: { use: 'a number line, with hops (adding, subtracting, counting on), a point, or a dot plot (stacks)',
    example: { type: 'numberline', label: 'Counting on from 8 to 13', min: 0, max: 20, marks: [{ at: 0, label: '0' }, { at: 8, label: '8' }, { at: 10, label: '10' }, { at: 13, label: '13' }, { at: 20, label: '20' }], hops: [{ from: 8, to: 10, label: '+2' }, { from: 10, to: 13, label: '+3' }] } },
  bars: { use: 'a bar model or tape diagram (1-3 rows; each part a share w of the row, 0-1; tone 0-3 colours a part; unknown: true draws ?)',
    example: { type: 'bars', label: '3/4 of 24', rows: [{ label: '24', parts: [{ w: 0.25, label: '6' }, { w: 0.25, label: '6' }, { w: 0.25, label: '6' }, { w: 0.25, label: '?', unknown: true, tone: 1 }] }] } },
  fraction: { use: 'fraction bars (1-3 rows; cuts 2-12 equal parts, shaded of them)',
    example: { type: 'fraction', label: 'Equivalent fractions', rows: [{ label: '1/2', cuts: 2, shaded: 1 }, { label: '2/4', cuts: 4, shaded: 2 }, { label: '4/8', cuts: 8, shaded: 4 }] } },
  places: { use: 'place-value cards (2-4 columns: digit d, place name, its value)',
    example: { type: 'places', label: '342 in places', cols: [{ d: '3', place: 'hundreds', value: '300' }, { d: '4', place: 'tens', value: '40' }, { d: '2', place: 'ones', value: '2' }] } },
  array: { use: 'an array of dots, rows x cols (rows 1-8, cols 1-10)',
    example: { type: 'array', label: '3 rows of 4', rows: 3, cols: 4 } },
  shapes: { use: '2-4 flat shapes with their names (shape: triangle, square, rectangle, pentagon, hexagon, octagon, circle, rhombus...; corners: true marks right angles)',
    example: { type: 'shapes', label: 'Shapes with right angles', items: [{ shape: 'square', name: 'square', corners: true }, { shape: 'rectangle', name: 'rectangle', corners: true }, { shape: 'triangle', name: 'triangle' }] } },
  chart: { use: 'a bar chart (2-5 bars, labels up to 10 characters; max up to 1000, step divides max into at most 10; touch: true for a histogram of up to 6 bars)',
    example: { type: 'chart', label: 'Favourite fruit', max: 8, step: 2, unit: 'votes', bars: [{ label: 'apple', value: 6 }, { label: 'pear', value: 3 }, { label: 'plum', value: 4 }] } },
  table: { use: 'a small table (head: 2-5 column names, rows: 1-4 rows of the same length; cells up to 10 characters)',
    example: { type: 'table', label: 'Input and output', head: ['in', 'out'], rows: [[1, 3], [2, 6], [3, 9]] } },
  tally: { use: 'a tally chart (2-4 rows, each a label and a count 0-15, drawn in fives)',
    example: { type: 'tally', label: 'Votes', rows: [{ label: 'cats', n: 7 }, { label: 'dogs', n: 12 }] } },
  plane: { use: 'a coordinate plane with points, segments or lines (grades 5-8)',
    example: { type: 'plane', label: 'Two points', x: [-5, 5], y: [-5, 5], points: [{ x: 2, y: 3, label: 'A' }, { x: -3, y: -1, label: 'B' }] } },
  boxplot: { use: 'one or two box plots, each from five numbers in order (min, lower quartile, median, upper quartile, max) on an axis from min to max in steps (2-12 steps)',
    example: { type: 'boxplot', label: 'Test scores', min: 40, max: 100, step: 10, unit: 'score', plots: [{ name: 'Class A', five: [45, 60, 70, 80, 95] }] } },
  angles: { use: 'angles on a line (layout: line, adding to 180) or two lines crossing (layout: cross); a label "?" marks the unknown',
    example: { type: 'angles', label: 'Angles on a line', layout: 'line', angles: [{ deg: 65 }, { deg: 115, label: '?' }] } },
  righttriangle: { use: 'a labelled right triangle (base and height are the proportions it is drawn to)',
    example: { type: 'righttriangle', label: 'A right triangle', base: 4, height: 3, labels: { base: '4 cm', height: '3 cm', hyp: '?' } } },
  flow: { use: 'a function machine: values passing through 1-3 operations (values has one more item than ops; undo: the inverse operations, drawn as the way back; labels up to 6 characters, 4 with three operations)',
    example: { type: 'flow', label: 'Undo it', values: ['?', '15', '17'], ops: ['× 3', '+ 2'], undo: ['÷ 3', '− 2'] } },
});
export const KIND_NAMES = Object.freeze(Object.keys(KINDS));

/**
 * The model's diagram -> { ok: true, diagram (cleaned), svg (standalone, in the theme's colours), alt, w, h } or
 * { ok: false, error } (said to the model so it can fix the data and try again). theme: services/deck-theme.js themeFor.
 */
export function makeDiagram(input, { theme = null } = {}) {
  const v = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  if (!KIND_NAMES.includes(v.type)) return { ok: false, error: `type must be one of: ${KIND_NAMES.join(', ')}.` };
  if (typeof v.label !== 'string' || !v.label.trim()) return { ok: false, error: 'label is required: a short name for the picture (its alt text), at most 160 characters.' };
  const diagram = cleanSlide({ title: '', visual: v }).visual || null;
  if (!diagram || !VISUAL_TYPES.includes(diagram.type)) {
    return { ok: false, error: `That ${v.type} could not be drawn: a value is missing, out of range or too long. Follow this example's shape exactly: ${JSON.stringify(KINDS[v.type].example)}` };
  }
  const f = frameOf({ visual: diagram }), w = 1200, h = Math.round(w * f.fh / 100);
  let svg = String(visualSvg(diagram, f)).replace(/^<svg /, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `);
  if (theme) svg = themeSvg(svg, theme);
  // The label, then the drawing's data in words (as the course page names a diagram: views/courses.js).
  const name = `${diagram.label.replace(/[.:;,\s]+$/, '')}.`, data = diagramAlt(diagram) || dataInWords(diagram);
  // (a label that is just the data's own first sentence, "A right triangle.", is said once)
  const alt = data.toLowerCase().startsWith(name.toLowerCase()) ? data : [name, data].filter(Boolean).join(' ');
  return { ok: true, diagram, svg, alt, w, h };
}

const list = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const say = x => String(x).replace(/\u2212/g, 'negative ').replace(/^\?$/, 'unknown');
/** The drawing's data in words for the types diagramAlt does not say (the course decks' older types), so the alt text
 *  tells someone who cannot see the picture what it shows. '' for a type it does not know. */
export function dataInWords(v) {
  if (v.type === 'numberline') {
    const out = [`A number line from ${say(v.min)} to ${say(v.max)}, marked ${list(v.marks.map(m => say(m.label)))}.`];
    if (v.point) out.push(`A point at ${say(v.point.label)}.`);
    for (const h of v.hops || []) out.push(`A hop of ${say(h.label)} from ${say(h.from)} to ${say(h.to)}.`);
    if (v.stacks && v.stacks.length) out.push(`Dots: ${list(v.stacks.map(k => `${k.n} at ${say(k.at)}`))}.`);
    return out.join(' ');
  }
  if (v.type === 'bars') return v.rows.map(r => `A bar for ${say(r.label)} in ${r.parts.length} part${r.parts.length === 1 ? '' : 's'}: ${list(r.parts.map(p => (p.unknown ? 'unknown' : say(p.label || 'unlabelled'))))}.`).join(' ');
  if (v.type === 'fraction') return v.rows.map(r => `${say(r.label)}: a bar cut into ${r.cuts} equal parts, ${r.shaded} shaded.`).join(' ');
  if (v.type === 'places') return `${list(v.cols.map(c => `${c.d} ${c.place}, worth ${say(c.value)}`))}.`;
  if (v.type === 'array') return `${v.rows} row${v.rows === 1 ? '' : 's'} of ${v.cols} dots.`;
  if (v.type === 'shapes') return `${list(v.items.map(it => `a ${it.name}${it.corners ? ' with its right angles marked' : ''}`))}.`;
  if (v.type === 'chart') return `A bar chart${v.unit ? ` of ${v.unit}` : ''}: ${list(v.bars.map(b => `${b.label} ${say(b.value)}`))}.`;
  if (v.type === 'table') return `A table with columns ${list(v.head.map(say))}. ${v.rows.map((r, i) => `Row ${i + 1}: ${list(r.map(say))}.`).join(' ')}`;
  if (v.type === 'tally') return `Tally marks: ${list(v.rows.map(r => `${r.label} ${r.n}`))}.`;
  return '';
}

/** The chat's tool (services/companion.js toolsFor; every teacher who has the chat). */
export const TOOL = Object.freeze({
  name: 'makeDiagram',
  description: 'Draw a maths diagram from data, in the teacher\'s slides brand: a card under your answer shows it with Download PNG, Download SVG and Download as PowerPoint. You never draw: you pick a type and fill in its data, exactly in the shape of its example; the app checks it (anything malformed comes back as an error saying what to fix: fix it and call again once) and draws it, so the numbers in the picture are the ones asked for. Use it when the teacher asks for a number line, a bar model or tape diagram, fraction bars, place-value cards, an array, shapes, a bar chart, a table, a tally chart, a coordinate plane, a box plot, angles, a right triangle or a function machine. label is the picture\'s short name (its alt text; the app adds the numbers in words). Use the teacher\'s numbers; never a student\'s name. The types:\n'
    + KIND_NAMES.map(k => `- ${k}: ${KINDS[k].use}. Example: ${JSON.stringify(KINDS[k].example)}`).join('\n'),
  input_schema: { type: 'object', additionalProperties: true, required: ['type', 'label'],
    properties: { type: { type: 'string', enum: KIND_NAMES }, label: { type: 'string', description: 'The picture\'s short name, at most 160 characters.' } } },
});
