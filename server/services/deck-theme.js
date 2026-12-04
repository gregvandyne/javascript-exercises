// Deck themes (docs/plans/slides-and-diagrams.md 1.1; docs/decisions.md "Deck themes and brands (4 Dec 2026)"). A theme
// is one object every layout in services/deck-pptx.js reads: colours, a heading and a body font (with a fallback for the
// HTML renderer), a decoration, a logo and the colours diagrams are drawn in. Five presets (Oomba, Futuristic,
// Chalkboard, Playful, Minimal); a brand (services/brands.js) is a preset to start from with up to three colours of
// its own, a font from a safe list and a logo.
//
// Pure: no database, no Node modules. The browser's Download as PowerPoint bundles it with deck-pptx.js
// (scripts/build-deck-pptx.js), so the file a teacher downloads and the one the script writes look the same.
//
// Contrast: every colour a theme puts text in is checked against what the text sits on (WCAG: 4.5:1 for body text, 3:1
// for big headings and for lines and shapes). A brand colour that fails is not used for that text: the text switches to
// the theme's ink or to white, whichever reads better. Diagrams sit on a light card in every theme (their labels are
// drawn in ink on coloured parts), and take the theme's accents where the site's green and mint were.

/** Fonts a theme or brand may use: on Windows and macOS out of the box, so a .pptx opens with them on most teachers'
 *  computers (a .pptx cannot carry a font). */
export const SAFE_FONTS = Object.freeze(['Arial', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Courier New', 'Comic Sans MS']);
export const FALLBACK_FONT = 'Arial';

/** The presets, in the order the settings page lists them. Colours are 6-digit hex without '#', as pptxgenjs takes them. */
export const PRESETS = Object.freeze({
  oomba: { name: 'Oomba', bg: 'FFFDF2', ink: '141414', accent: '1F9D63', accent2: '66C792', soft: 'E8F5EE', muted: '5B5B5B', line: 'D9D2B8', panel: 'FFFFFF', card: 'FFFDF2',
    heading: 'Arial', body: 'Arial', decoration: 'band' },
  futuristic: { name: 'Futuristic', bg: '0B1026', ink: 'EAF2FF', accent: '22D3EE', accent2: 'A78BFA', soft: '1A2342', muted: 'A9B6D3', line: '2E3A63', panel: '141B36', card: 'F4F7FF',
    heading: 'Trebuchet MS', body: 'Verdana', decoration: 'grid' },
  chalkboard: { name: 'Chalkboard', bg: '23352B', ink: 'F4F1E8', accent: 'F7D560', accent2: '9ED8F0', soft: '2E4537', muted: 'C9D3C5', line: '5B7564', panel: '2B4034', card: 'F4F1E8',
    heading: 'Comic Sans MS', body: 'Trebuchet MS', decoration: 'frame' },
  playful: { name: 'Playful', bg: 'FFF7EC', ink: '2A1E5C', accent: 'D9480F', accent2: '7C3AED', soft: 'FFE8CC', muted: '5E4F7D', line: 'F2C79A', panel: 'FFFFFF', card: 'FFFFFF',
    heading: 'Trebuchet MS', body: 'Verdana', decoration: 'dots' },
  minimal: { name: 'Minimal', bg: 'FFFFFF', ink: '111111', accent: '2563EB', accent2: '94A3B8', soft: 'F1F5F9', muted: '5F6672', line: 'E5E7EB', panel: 'FFFFFF', card: 'FFFFFF',
    heading: 'Georgia', body: 'Arial', decoration: 'rule' },
});
export const PRESET_IDS = Object.freeze(Object.keys(PRESETS));
export const DEFAULT_PRESET = 'oomba';
/** A brand logo's blobstore key: brands/u-<user id>/<random>.png (a teacher's) or brands/s-<school id>/<random>.png. */
export const LOGO_KEY = /^brands\/[us]-[A-Za-z0-9_-]{1,40}\/[A-Za-z0-9_-]{1,40}\.png$/;
/** How many colours a brand may set: its main colour, a second and a third (accent, accent2, soft). */
export const MAX_COLORS = 3;

const HEX = /^#?([0-9a-f]{6})$/i;
/** '#1f9d63' or '1F9D63' -> '1F9D63', or '' when it is not a 6-digit hex colour. */
export const hex = c => { const m = HEX.exec(String(c == null ? '' : c).trim()); return m ? m[1].toUpperCase() : ''; };

/** WCAG relative luminance of a hex colour. */
export function luminance(c) {
  const h = hex(c) || '000000';
  const ch = i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4);
}
/** WCAG contrast ratio of two hex colours (1 to 21). */
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** The colour to put text (or a line) of colour fg in on bg: fg when it reaches min, else the theme's ink or white,
 *  whichever reads better. */
export function readable(fg, bg, min = 4.5, ink = '141414') {
  if (contrast(fg, bg) >= min) return hex(fg);
  return [hex(ink) || '141414', 'FFFFFF'].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0];
}

/** The colour c made darker (or lighter, on a dark bg) in steps until it reaches min against bg: a diagram keeps the
 *  theme's hue where the colour itself is too light for the card. Ink when no step reaches it. */
export function deepen(c, bg, min = 3, ink = '141414') {
  const h = hex(c); if (!h) return hex(ink);
  const toward = luminance(bg) > 0.4 ? 0 : 255;
  const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  for (let k = 0; k <= 10; k++) {
    const out = rgb.map(v => Math.round(v + (toward - v) * k / 10).toString(16).padStart(2, '0')).join('').toUpperCase();
    if (contrast(out, bg) >= min) return out;
  }
  return readable(h, bg, min, ink);
}

/**
 * A brand as stored (services/brands.js): the preset it starts from, up to three colours, a font and a logo's blob key
 * with its size. Anything else is dropped; a bad colour or font is left out (the preset's own is used). -> the clean
 * brand, or null when there is nothing to keep.
 */
export function cleanBrand(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const preset = PRESET_IDS.includes(b.preset) ? b.preset : DEFAULT_PRESET;
  const colors = (Array.isArray(b.colors) ? b.colors : []).slice(0, MAX_COLORS).map(hex).map(c => (c ? `#${c}` : ''));
  while (colors.length && !colors[colors.length - 1]) colors.pop();
  const font = SAFE_FONTS.includes(b.font) ? b.font : '';
  const logo = typeof b.logo === 'string' && LOGO_KEY.test(b.logo) ? b.logo : '';
  const size = n => (Number.isInteger(n) && n > 0 && n <= 4096 ? n : 0);
  const out = { preset, colors, font, logo };
  if (logo && size(b.logoW) && size(b.logoH)) { out.logoW = b.logoW; out.logoH = b.logoH; }
  return out;
}

/**
 * The theme for a brand (null: the Oomba preset). logo: the brand's logo as { data: 'image/png;base64,...', w, h }
 * (the caller loads it: the blobstore on the server, a fetch in the browser), or null.
 */
export function themeFor(brand, { logo = null } = {}) {
  const b = brand ? cleanBrand(brand) : null;
  const id = b ? b.preset : DEFAULT_PRESET;
  const p = PRESETS[id];
  const [c1, c2, c3] = b ? b.colors.map(hex) : [];
  const bg = p.bg, ink = p.ink;
  const accent = c1 || p.accent, accent2 = c2 || p.accent2, soft = c3 || p.soft;
  const heading = (b && b.font) || p.heading, body = (b && b.font) || p.body;
  // The diagrams' card is light in every theme: the drawings put ink labels on coloured parts.
  const card = p.card, dInk = '141414';
  return {
    id, name: p.name, bg, ink, accent, accent2, soft, muted: p.muted, line: p.line, panel: p.panel, card,
    fonts: { heading, body, fallback: FALLBACK_FONT },
    decoration: p.decoration,
    // Text colours, each checked against what it sits on.
    text: {
      title: readable(ink, bg, 3, ink),          // headings are big: 3:1
      body: readable(ink, bg, 4.5, ink),
      muted: readable(p.muted, bg, 4.5, ink),
      // Big bold text (20 pt and up, bold: WCAG's large text) needs 3:1.
      kicker: readable(accent, bg, 3, ink),      // the course's name on the title slide (20 pt bold)
      word: readable(accent, p.panel, 3, ink),   // the word column of a words table (26 pt bold)
      cell: readable(ink, p.panel, 4.5, ink),
      header: readable(ink, soft, 4.5, ink),     // a table's header row, on the third colour
    },
    // Shapes (the band, the edge, the dots) need 3:1 only against the background to be seen; a decoration that would
    // vanish takes the ink instead.
    shape: { accent: readable(accent, bg, 1.4, ink), accent2: readable(accent2, bg, 1.4, ink) },
    diagram: { ink: dInk, panel: card, accent: deepen(accent, card, 3, dInk), accent2: deepen(accent2, card, 1.6, dInk) },
    logo: logo && logo.data && logo.w > 0 && logo.h > 0 ? logo : null,
  };
}

/** The CSS font stack for a theme's font: the font, then the fallback (the HTML renderer). */
export const cssFont = name => `${SAFE_FONTS.includes(name) ? `"${name}", ` : ''}${FALLBACK_FONT}, sans-serif`;

// The colours the site's diagrams are drawn in (views/courses.js visualSvg, views/nq-diagrams*.js) -> the theme's.
// The cream ground under every drawing (visualSvg's first rect) becomes the theme's card, so a diagram reads on a dark
// slide too.
const DIAGRAM_MAP = { '141414': 'ink', '1F9D63': 'accent', '167A4C': 'accent', '66C792': 'accent2', 'FFFDF2': 'panel' };
/**
 * A diagram's SVG in the theme's colours: the site's ink, green, mint and cream ground become the theme's. The Oomba
 * preset changes nothing. svg: the SVG text.
 */
export function themeSvg(svg, theme) {
  const d = (theme || themeFor(null)).diagram;
  return String(svg).replace(/#([0-9a-fA-F]{6})\b/g, (m, h) => {
    const k = DIAGRAM_MAP[h.toUpperCase()];
    return k && d[k] !== h.toUpperCase() ? `#${d[k]}` : m;
  });
}
