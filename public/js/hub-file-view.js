// Hub: drawing a teacher's own file (docs/decisions.md "Hub: open your own files (1 Dec 2026)"; server:
// services/hub-files.js), in the Hub (public/js/homeroom-files.js) and on the class screen (homeroom-projector.js).
// Everything is drawn here, with self-hosted code, never an outside viewer:
//   - a PDF with pdf.js (public/vendor/pdfjs, as the Class Board's PDF widget: no PDF scripts, forms or links run), one
//     page at a time, fitted in the box;
//   - a picture as it is;
//   - a Word file (.docx) with docx-preview (public/vendor/docx-preview: Apache-2.0, with JSZip, MIT), drawn into a
//     sandboxed frame (no scripts at all, no network: only its own pictures and styles), scrolled, one "page".
import { PDFJS, fitScale } from '/js/dash-pdf.js';

const DOCX = '/vendor/docx-preview/0.4.1';
const MAX_PX = 4096;   // a drawn page's longer side, at most (memory on a tablet)
let lib = null;
const pdfjs = () => (lib ||= import(`${PDFJS}/pdf.min.mjs`).then(m => { m.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`; return m; }));
const docs = new Map();   // url -> Promise<PDFDocumentProxy>
// pdf.js and its worker, loaded once and early (warmPdf): the first PDF opened from My library waited about 3 s for
// them (the staging recheck of #841: "Loading..." for 3.5 s), a dropped one only after pdf.js was already there.
let worker = null;
const pdfWorker = () => (worker ||= pdfjs().then(m => new m.PDFWorker({ name: 'hub-files' })));
/** Load pdf.js and start its worker now (when a PDF may soon be opened), so opening one draws at once. */
export function warmPdf() { pdfWorker().catch(() => { worker = null; }); }
function pdfDoc(url) {
  if (!docs.has(url)) {
    const p = Promise.all([pdfjs(), pdfWorker()]).then(([m, w]) => m.getDocument({ url, worker: w, withCredentials: true, isEvalSupported: false, enableXfa: false,
      standardFontDataUrl: `${PDFJS}/standard_fonts/`, cMapUrl: `${PDFJS}/cmaps/`, cMapPacked: true }).promise);
    p.catch(() => docs.delete(url));
    docs.set(url, p);
  }
  return docs.get(url);
}
const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
let docxLib = null;
const docxJs = () => (docxLib ||= (async () => { if (!window.JSZip) await script(`${DOCX}/jszip.min.js`); if (!window.docx) await script(`${DOCX}/docx-preview.min.js`); return window.docx; })());

/** The address of a file in a class's Hub. */
export const fileUrl = (classId, id) => `/api/homeroom/${encodeURIComponent(classId)}/files/${encodeURIComponent(id)}`;

/**
 * Draw a file into box (emptied first). f: { kind, url, page, title }. -> Promise<{ pages }> (a PDF's page count; 1
 * otherwise). Throws when it cannot be drawn.
 */
export async function drawFile(box, f) {
  const token = (box.dataset.hfv = String(Math.random()));
  const stale = () => box.dataset.hfv !== token;
  if (f.kind === 'image') {
    box.innerHTML = '';
    const img = document.createElement('img'); img.className = 'hfv-img'; img.alt = f.title || ''; img.src = f.url;
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; box.appendChild(img); });
    return { pages: 1 };
  }
  if (f.kind === 'pdf') {
    const doc = await pdfDoc(f.url); if (stale()) return { pages: doc.numPages };
    const n = Math.max(1, Math.min(doc.numPages, f.page || 1));
    const page = await doc.getPage(n); if (stale()) return { pages: doc.numPages };
    const vp1 = page.getViewport({ scale: 1 });
    const w = Math.max(100, box.clientWidth - 8), h = Math.max(100, box.clientHeight - 8);
    // (f.scale: the board's zoom, for a file on the board: drawn at zoom x devicePixelRatio, so it stays crisp at 200%,
    // never past MAX_PX on its longer side)
    const scale = fitScale(vp1.width, vp1.height, w, h, 6);
    let dpr = Math.min(2, window.devicePixelRatio || 1) * Math.max(0.25, Math.min(6, f.scale || 1));
    dpr = Math.min(dpr, MAX_PX / Math.max(vp1.width * scale, vp1.height * scale));
    const vp = page.getViewport({ scale: scale * dpr });
    const c = document.createElement('canvas'); c.className = 'hfv-page'; c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.dataset.scale = String(Math.round(dpr * 100) / 100);
    c.style.width = `${Math.floor(vp.width / dpr)}px`; c.style.height = `${Math.floor(vp.height / dpr)}px`;
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${f.title || ''} ${n}/${doc.numPages}`);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: 0 }).promise;
    if (stale()) return { pages: doc.numPages };
    box.innerHTML = ''; box.appendChild(c);
    return { pages: doc.numPages };
  }
  if (f.kind === 'docx') {
    const [docx, data] = await Promise.all([docxJs(), fetch(f.url, { credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })]);
    if (stale()) return { pages: 1 };
    // (a sandboxed frame: no script in it ever runs, and it fetches nothing; the page draws into it)
    const fr = document.createElement('iframe'); fr.className = 'hfv-doc'; fr.title = f.title || '';
    fr.setAttribute('sandbox', 'allow-same-origin');
    fr.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:"><style>body{margin:0;background:#e9e7df}</style></head><body></body></html>';
    box.innerHTML = ''; box.appendChild(fr);
    await new Promise(res => { fr.onload = res; });
    const d = fr.contentDocument; if (!d || stale()) return { pages: 1 };
    await docx.renderAsync(data, d.body, d.head, { inWrapper: true, useBase64URL: true, ignoreLastRenderedPageBreak: true, experimental: false, renderComments: false, renderChanges: false, debug: false });
    // (docx-preview empties the head for its own styles: the frame's backdrop again, after them)
    const st = d.createElement('style'); st.textContent = '.docx-wrapper{background:#e9e7df!important;padding:16px!important}.docx-wrapper>section.docx{box-shadow:0 2px 10px rgba(0,0,0,.18)!important;margin-bottom:16px!important}'; d.head.appendChild(st);
    // (nothing that could run or reach out: links stay text, no script or frame elements, no event attributes)
    for (const el of d.querySelectorAll('script, iframe, object, embed, link, meta[http-equiv="refresh"], form')) el.remove();
    for (const el of d.querySelectorAll('*')) for (const a of [...el.attributes]) if (/^on/i.test(a.name) || (/^(href|src|xlink:href|action)$/i.test(a.name) && !/^(data:image\/|#)/i.test(a.value))) el.removeAttribute(a.name);
    return { pages: 1 };
  }
  throw new Error('kind');
}
