// A diagram Oomba drew in the chat (services/make-diagram.js; docs/decisions.md "Chat: makeDiagram (4 Dec 2026)"): the
// card shows the drawing (the server's own SVG, made from cleaned data, its text escaped) with its alt text, and three
// downloads made here in the browser: a PNG (drawn on a canvas, the site's font inside), the SVG, and a one-slide
// PowerPoint in the teacher's slides brand (public/js/deck-pptx.js, the same writer as Download as PowerPoint on a
// course step).
import { t, esc, toast } from '/js/app.js';
import { raster, fontStyle, deckLib, saveBlob } from '/js/deck-download.js';

const L = k => t(`js.companion.${k}`);
const fileName = s => (String(s || 'Diagram').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Diagram');

/** The card. ic: the chat's icon helper. */
export function diagramHtml(m, ic) {
  return `<div class="oc-made oc-dia" data-made="diagram" data-title="${esc(m.title || '')}" data-alt="${esc(m.alt || '')}" data-w="${esc(m.w || 1200)}" data-theme="${esc(JSON.stringify(m.theme || null))}">
    <h4>${ic('📊', 18)} <span dir="auto">${esc(m.title || '')}</span></h4>
    <figure class="oc-dia-pic" role="img" aria-label="${esc(m.alt || '')}">${String(m.svg || '').replace(/<svg /, '<svg aria-hidden="true" ')}</figure>
    <div class="oc-acts"><button class="btn btn-sm btn-primary" type="button" data-oc-dia="png">${esc(L('made.diagramPng'))}</button><button class="btn btn-sm" type="button" data-oc-dia="svg">${esc(L('made.diagramSvg'))}</button><button class="btn btn-sm" type="button" data-oc-dia="pptx">${esc(L('made.diagramPptx'))}</button></div></div>`;
}

/** The card's SVG as a file of its own: the site's font inside, the alt as its title. */
async function standaloneSvg(card) {
  const svg = card.querySelector('.oc-dia-pic svg');
  const src = svg.outerHTML.replace(/ aria-hidden="true"/, '');
  return src.replace(/(<svg[^>]*>)/, `$1<title>${esc(card.dataset.alt || '')}</title>${await fontStyle()}`);
}
async function pngOf(card) {
  const svg = await standaloneSvg(card);
  return raster(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, null, Number(card.dataset.w) || 1200);
}
// (decoded here: the site's CSP keeps fetch to its own address, so a data: URL cannot be fetched)
const blobOf = p => {
  const [type, b64] = p.data.split(';base64,');
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
};

/** Exported for the browser test: the file for one download ('png' | 'svg' | 'pptx') -> { blob, file }. */
export async function diagramFile(card, kind) {
  const name = fileName(card.dataset.title);
  if (kind === 'svg') return { blob: new Blob([await standaloneSvg(card)], { type: 'image/svg+xml' }), file: `${name}.svg` };
  const png = await pngOf(card);
  if (kind === 'png') return { blob: blobOf(png), file: `${name}.png` };
  let theme = null; try { theme = JSON.parse(card.dataset.theme || 'null'); } catch { /* the Oomba preset */ }
  const lib = await deckLib();
  const slide = { kind: 'text', title: card.dataset.title || '', alt: card.dataset.alt || '' };
  const blob = await lib.deckPptx({ title: card.dataset.title || '', slides: [slide] }, { theme, picture: async () => png, outputType: 'blob', titleSlide: false });
  return { blob, file: `${name}.pptx` };
}

document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-oc-dia]');
  const card = b && b.closest('.oc-dia');
  if (!card || b.disabled) return;
  b.disabled = true;
  try { const { blob, file } = await diagramFile(card, b.dataset.ocDia); saveBlob(blob, file); } catch { toast(L('made.diagramFailed'), { bad: true }); } finally { b.disabled = false; }
});
