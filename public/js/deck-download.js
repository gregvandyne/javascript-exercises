// Download as PowerPoint on a course step, for teachers (views/courses.js stepPage; docs/decisions.md "Deck themes and
// brands (4 Dec 2026)"). The file is made here, in the browser, so the server needs no Chromium: the step's deck, its
// theme (the brand that applies now, with its logo) and where each picture comes from arrive from
// /api/courses/:slug/:step/deck (routes/decks.js); each picture is drawn on a canvas as a PNG (PowerPoint, Keynote and
// Google Slides do not all read WebP or SVG); then /js/deck-pptx.js (the same layouts as scripts/deck-pptx.js, built by
// scripts/build-deck-pptx.js) writes the .pptx, and the browser saves it. Its helpers (raster, fontStyle, deckLib,
// saveBlob) also serve the chat's diagram card (public/js/companion-diagram.js).
import { api, $, t, toast } from '/js/app.js';

const MAX_W = 1800;
const FONT = '/fonts/bricolage-grotesque-latin-opsz-normal.woff2';

const loadImage = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('image')); i.src = src; });
const pngOf = c => ({ data: c.toDataURL('image/png').replace(/^data:/, ''), w: c.width, h: c.height });
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/** An image drawn to a canvas, cut to crop (in % of the image, or null), at most MAX_W wide -> PNG. */
export async function raster(src, crop, width) {
  const img = await loadImage(src);
  const nw = img.naturalWidth, nh = img.naturalHeight;
  const [vx, vy, vw, vh] = crop || [0, 0, 100, 100];
  const sx = nw * vx / 100, sy = nh * vy / 100, sw = nw * vw / 100, sh = nh * vh / 100;
  const w = Math.round(Math.min(width || sw, MAX_W)), h = Math.round(w * sh / sw);
  const c = canvas(w, h);
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return pngOf(c);
}
/** A story stage's cast in a row (the scene itself is animated, so it has no picture in the file). */
async function castRow(srcs) {
  const imgs = await Promise.all(srcs.map(loadImage));
  const H = 600, gap = 60, ws = imgs.map(i => i.naturalWidth * H / i.naturalHeight);
  const c = canvas(Math.round(ws.reduce((a, b) => a + b, 0) + gap * (imgs.length - 1)), H);
  let x = 0;
  imgs.forEach((i, k) => { c.getContext('2d').drawImage(i, x, 0, ws[k], H); x += ws[k] + gap; });
  return pngOf(c);
}
let fontCss = null;
/** The site's font inside a diagram's SVG (an SVG drawn as a picture cannot use the page's fonts). */
export async function fontStyle() {
  if (fontCss === null) {
    try {
      const buf = new Uint8Array(await (await fetch(FONT)).arrayBuffer());
      let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      fontCss = `@font-face{font-family:B;src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2')}`;
    } catch { fontCss = ''; }
  }
  return `<style>${fontCss}text{font-family:B,Arial,sans-serif}</style>`;
}
/** One slide's picture as a PNG, or null (none, or it could not be drawn: the slide keeps its words). */
async function picture(p) {
  if (!p) return null;
  try {
    if (p.svg) {
      const svg = p.svg.replace(/(<svg[^>]*>)/, `$1${await fontStyle()}`);
      return await raster(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, null, p.w);
    }
    if (p.src) return await raster(p.src, p.crop, null);
    if (p.chars) return await castRow(p.chars);
  } catch { /* drawn without it */ }
  return null;
}

/** The PowerPoint writer (public/js/deck-pptx.js, built by scripts/build-deck-pptx.js), loaded when first needed. */
export const deckLib = () => import(new URL(`/js/deck-pptx.js${new URL(import.meta.url).search}`, location.href).href);
/** Save a Blob as a file. */
export function saveBlob(blob, file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}

/** The whole file: fetch, draw, write. -> { blob, file }. Exported for the browser test. */
export async function makeDeck(url) {
  const d = await api(url);
  const lib = await deckLib();
  const pics = new Map();
  for (const [i, s] of d.step.slides.entries()) pics.set(s, await picture(d.pictures[i]));
  const blob = await lib.deckPptx(d.step, { course: d.course, theme: d.theme, picture: async s => pics.get(s) || null, outputType: 'blob' });
  return { blob, file: d.file };
}

const btn = $('#deck-pptx');
if (btn) btn.addEventListener('click', async () => {
  if (btn.disabled) return;
  const label = btn.innerHTML;
  btn.disabled = true; btn.dataset.busy = '1'; btn.textContent = t('js.deck-download.making');
  try {
    const { blob, file } = await makeDeck(btn.dataset.api);
    saveBlob(blob, file);
    toast(t('js.deck-download.done'));
  } catch (e) {
    toast(e && e.status ? e.message : t('js.deck-download.failed'), { bad: true });
  } finally {
    btn.disabled = false; delete btn.dataset.busy; btn.innerHTML = label;
  }
});
