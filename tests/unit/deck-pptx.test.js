// A course step's deck as an editable PowerPoint file (services/deck-pptx.js; scripts/deck-pptx.js is the prototype that
// writes one with real pictures). Every built deck of every course makes a file that opens: one slide per deck slide
// after a title slide, each with its title as real text and the course's read-aloud in the speaker notes.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
// JSZip comes with pptxgenjs (it writes the file with it): here it reads the file back.
import JSZip from 'jszip';
const { getCourse, allBandsFor, steps } = await import('../../server/services/courses.js');
const { deckPptx, notesOf, bodySize, fitIn } = await import('../../server/services/deck-pptx.js');

// A 1 x 1 PNG stands in for every picture: the layout, not the pixels, is under test.
const PNG = { data: 'image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', w: 16, h: 9 };
const picture = async s => (s.img || s.visual || (s.story && s.story.chars && s.story.chars.length) ? PNG : null);
const xmlText = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&apos;').replace(/"/g, '&quot;');

async function open(step) {
  const zip = await JSZip.loadAsync(await deckPptx(step, { course: { title: 'Course' }, picture }));
  const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
  const read = f => zip.file(f).async('string');
  return { zip, slides, read };
}

test('every built deck of every course makes a PowerPoint file: a title slide, then each slide with its title and notes', async () => {
  let decks = 0;
  for (const slug of ['number-quest', 'cs-quest', 'cyber-defenders']) {
    const course = getCourse(slug);
    for (const band of allBandsFor(course)) {
      for (const step of steps(course, band)) {
        if (!step.slides || !step.slides.length) continue;
        decks++;
        const { zip, slides, read } = await open(step);
        assert.equal(slides.length, step.slides.length + 1, `${slug} ${band}-${step.n}: slide count`);
        assert.ok((await read(slides[0])).includes(xmlText(step.title)), `${slug} ${band}-${step.n}: the title slide`);
        for (const [i, s] of step.slides.entries()) {
          const xml = await read(slides[i + 1]);
          if (s.title) assert.ok(xml.includes(xmlText(s.title)), `${slug} ${band}-${step.n} slide ${i + 1}: its title`);
          if (s.kind === 'words') for (const w of s.words || []) assert.ok(xml.includes(xmlText(w.word)), `${slug} ${band}-${step.n} slide ${i + 1}: the word ${w.word}`);
          if (s.kind === 'example') for (const x of s.steps || []) assert.ok(xml.includes(xmlText(x)), `${slug} ${band}-${step.n} slide ${i + 1}: the step ${x}`);
        }
        assert.ok(Object.keys(zip.files).some(f => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(f)), `${slug} ${band}-${step.n}: speaker notes`);
      }
    }
  }
  assert.ok(decks > 20, `the built decks were found (${decks})`);
});

test('a slide with a picture carries it; one without leaves the words the whole width', async () => {
  const step = { title: 'T', topic: 'T', slides: [
    { kind: 'text', title: 'With', text: 'Words', img: 'csq/x/y', alt: 'A picture' },
    { kind: 'text', title: 'Without', text: 'Words' },
  ] };
  const { zip, slides, read } = await open(step);
  assert.ok(Object.keys(zip.files).some(f => /^ppt\/media\/.+\.png$/.test(f)), 'the picture is in the file');
  assert.match(await read(slides[1]), /<p:pic>/);
  assert.match(await read(slides[1]), /descr="A picture"/, 'the alt is the picture\'s description');
  assert.doesNotMatch(await read(slides[2]), /<p:pic>/);
});

test('notes: what the course reads aloud, the focus cues in order, the picture\'s alt', () => {
  const n = notesOf({ text: 'Shown', say: 'Read aloud', focus: [{ cue: 'First' }, { cue: 'Second' }], alt: 'A map' });
  assert.equal(n, 'Read aloud\n\nPoint to:\n1. First\n2. Second\n\nPicture: A map');
  assert.equal(notesOf({ text: 'Shown' }), 'Shown', 'no read-aloud: the slide\'s own words');
});

test('body text gets smaller as it gets longer, and a wide box holds more at a size', () => {
  assert.ok(bodySize(100, false) > bodySize(400, false));
  assert.ok(bodySize(300, true) >= bodySize(300, false));
  assert.ok(bodySize(1000, false) >= 18, 'never below 18 pt');
});

test('a picture fits its box, centred, keeping its shape', () => {
  const at = fitIn({ x: 1, y: 1, w: 6, h: 6 }, 1600, 900);
  assert.equal(at.w, 6);
  assert.equal(at.h, 6 * 900 / 1600);
  assert.equal(at.x, 1);
  assert.equal(at.y, 1 + (6 - at.h) / 2);
});

// ------------------------------------------------------------------------------------------------- themes
const { themeFor, PRESET_IDS } = await import('../../server/services/deck-theme.js');
const THEME_STEP = { title: 'Fractions', topic: 'Equal parts', slides: [
  { kind: 'text', title: 'Halves', text: 'Two equal parts.', visual: { type: 'x' } },
  { kind: 'words', title: 'Words', words: [{ word: 'numerator', means: 'the top number' }] },
  { kind: 'example', title: 'Table', text: 'Look.', rows: [['a', 'b'], ['1', '2']] },
] };
async function openThemed(theme) {
  const zip = await JSZip.loadAsync(await deckPptx(THEME_STEP, { course: { title: 'Course' }, picture, theme }));
  const xml = async f => zip.file(f).async('string');
  const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort();
  return { zip, xml, slides, all: (await Promise.all(slides.map(xml))).join('\n'), master: (await Promise.all(Object.keys(zip.files).filter(f => /slideLayouts\/slideLayout\d+\.xml$|slideMasters\/slideMaster\d+\.xml$/.test(f)).map(xml))).join('\n') };
}

test('every preset makes a file in its own ground, fonts and colours', async () => {
  for (const id of PRESET_IDS) {
    const th = themeFor({ preset: id });
    const { all, master } = await openThemed(th);
    assert.match(master + all, new RegExp(`srgbClr val="${th.bg}"`), `${id}: its background`);
    assert.match(all, new RegExp(`typeface="${th.fonts.heading}"`), `${id}: its heading font`);
    assert.match(all, new RegExp(`srgbClr val="${th.text.word}"`), `${id}: the word column's colour`);
    assert.match(all, new RegExp(`srgbClr val="${th.soft}"`), `${id}: the table header's fill`);
  }
});

test('a brand\'s colours and font reach the file; a logo sits on every slide', async () => {
  const logo = { data: PNG.data, w: 200, h: 100 };
  const th = themeFor({ preset: 'minimal', colors: ['#7A1FA2'], font: 'Verdana' }, { logo });
  const { zip, all, slides, xml } = await openThemed(th);
  assert.match(all, /typeface="Verdana"/);
  assert.match(all, /srgbClr val="7A1FA2"/);
  for (const f of slides) assert.match(await xml(f), /descr="Logo"/, `${f}: the logo`);
  assert.ok(Object.keys(zip.files).some(f => /^ppt\/media\/.+\.png$/.test(f)));
});

test('no theme given: the Oomba preset, the prototype\'s look', async () => {
  const { all, master } = await openThemed(null);
  assert.match(master + all, /srgbClr val="FFFDF2"/);
  assert.match(all, /srgbClr val="1F9D63"/);
});
