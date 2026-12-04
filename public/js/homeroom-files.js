// Hub: open your own files (docs/decisions.md "Hub: open your own files (1 Dec 2026)"; server: services/hub-files.js).
// A teacher drops a file on the Hub (a clear "Drop to open it here" while dragging) or picks one with Upload from your
// computer in the Activities drawer: a PDF, a picture or a Word file opens over the board (Back and Next for a PDF's
// pages), with Show on class screen (the projector shows the same page: homeroom-present.js kind 'file'), Add to my
// library (then it is in My library in the drawer, in every class, and opens again from there) and Close. A PowerPoint
// deck becomes a PDF on this site's own server (ctx.slides: services/office-pdf.js) and opens as one, a slide a page;
// where that is off, it is asked for as a PDF (Save as, PDF). Nothing is sent anywhere but this site.
import { t, esc, api, toast, ask } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { drawFile, fileUrl, warmPdf } from '/js/hub-file-view.js';
import { stepPage } from '/js/dash-pdf.js';

const tf = (k, v) => t(`js.homeroom-files.${k}`, v);
export const MAX_BYTES = 10 * 1024 * 1024;
export const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.docx,.pptx,.ppsx,.ppt,.pps,.odp,.doc,application/pdf,image/png,image/jpeg,image/gif,image/webp';
const ICON = { pdf: '📄', image: '🖼️', docx: '📝' };
export const iconOf = kind => ICON[kind] || '📄';

/** ctx: { stage, root (#homeroom), classId, slides (decks open), present (the page's), drawer(k), onLibrary() } -> { pick(), open(file), on() } */
export const isDeck = name => /\.(pptx|ppsx|ppt|pps|odp)$/i.test(String(name || ''));
export function hubFiles(ctx) {
  const S = { el: null, f: null, page: 1, pages: 1, showing: false, busy: false };
  const base = `/api/homeroom/${encodeURIComponent(ctx.classId)}`;

  // ---------------------------------------------------------------- uploading
  async function upload(file, at = null) {
    if (!file) return;
    warmPdf();
    if (file.size > MAX_BYTES) { toast(tf('tooBig'), { bad: true }); return; }
    if (S.busy) return; S.busy = true;
    // (a deck takes a few seconds to become pages on the server: say so)
    if (ctx.slides && isDeck(file.name)) toast(tf('converting', { name: file.name || '' }), { ms: 6000 });
    else toast(tf('opening', { name: file.name || '' }), { ms: 1800 });
    try {
      const res = await fetch(`${base}/files`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name || '') }, body: file });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || tf('failed'));
      ctx.drawer('');
      // (a phone's Find activities sheet goes too, so the file is in view: the staging recheck of #851)
      document.querySelector('.hr-csheet')?.closest('.sheet-bg')?.querySelector('.close')?.click();
      // (on the board, where it was dropped or in the middle of the view: homeroom-boardfiles.js; else over the board)
      if (ctx.place) ctx.place(data.file, at); else open(data.file);
    } catch (e) { toast(e.message || tf('failed'), { bad: true }); } finally { S.busy = false; }
  }
  /** Upload from your computer: the file picker. */
  function pick() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = ACCEPT; inp.hidden = true;
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.remove(); upload(f); });
    document.body.appendChild(inp); inp.click();
  }

  // ---------------------------------------------------------------- dropping a file on the Hub
  const hasFiles = e => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  let depth = 0, drop = null;
  const dropOn = on => {
    if (on && !drop) { drop = document.createElement('div'); drop.className = 'hr-filedrop'; drop.setAttribute('role', 'status'); drop.innerHTML = `<div class="hr-filedropin">${iconHtml('📂', { size: 48 })}<b>${esc(tf('dropHere'))}</b><span>${esc(tf(ctx.slides ? 'dropKindsSlides' : 'dropKinds'))}</span></div>`; ctx.root.appendChild(drop); }
    if (!on && drop) { drop.remove(); drop = null; depth = 0; }
  };
  ctx.root.addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); depth++; dropOn(true); warmPdf(); });
  ctx.root.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  ctx.root.addEventListener('dragleave', e => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) dropOn(false); });
  ctx.root.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); dropOn(false); const f = e.dataTransfer.files && e.dataTransfer.files[0]; upload(f, { cx: e.clientX, cy: e.clientY }); });
  // (a file dropped anywhere else on the page never opens it in the browser instead)
  window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', e => { if (hasFiles(e) && !ctx.root.contains(e.target)) e.preventDefault(); });

  // ---------------------------------------------------------------- the file over the board
  function bar() {
    const f = S.f, pdf = f.kind === 'pdf';
    return `<div class="hr-crbar">
        <span class="hr-crt">${iconHtml(iconOf(f.kind), { size: 22 })}<b dir="auto">${esc(f.title)}</b></span>
        ${S.showing ? `<span class="hr-crlive"><i aria-hidden="true"></i>${esc(tf('onScreen'))}</span>` : ''}
        <span class="hr-cracts">
          <button type="button" class="btn hr-chunk" data-hf="screen" aria-pressed="${S.showing}">${iconHtml('📺', { size: 18 })}<span>${esc(tf(S.showing ? 'stopScreen' : 'showScreen'))}</span></button>
          ${f.kept ? `<span class="hr-fkept">${iconHtml('✓', { size: 16 })} ${esc(tf('inLibrary'))}</span><button type="button" class="btn hr-chunk" data-hf="remove">${iconHtml('🗑️', { size: 18 })}<span>${esc(tf('remove'))}</span></button>` : `<button type="button" class="btn hr-chunk" data-hf="keep">${iconHtml('📚', { size: 18 })}<span>${esc(tf('addLibrary'))}</span></button>`}
          <button type="button" class="btn hr-chunk hr-crend" data-hf="close">${iconHtml('✕', { size: 18 })}<span>${esc(tf('close'))}</span></button>
        </span></div>
      <div class="hr-fvbody"><div class="hr-fvbox" data-hfbox></div>
        ${pdf ? `<div class="hr-fsnav hr-fvnav">
          <button type="button" class="btn hr-chunk" data-hf="prev"${S.page > 1 ? '' : ' disabled'}><span class="flip" aria-hidden="true">←</span> ${esc(tf('back'))}</button>
          <span class="hr-fvpage" aria-live="polite">${S.pages ? esc(tf('pageOf', { page: S.page, pages: S.pages })) : ''}</span>
          <button type="button" class="btn btn-primary hr-chunk" data-hf="next"${S.page < S.pages ? '' : ' disabled'}>${esc(tf('next'))} <span class="flip" aria-hidden="true">→</span></button>
        </div>` : ''}</div>`;
  }
  async function render({ redraw = true } = {}) {
    if (!S.el || !S.f) return;
    const box0 = S.el.querySelector('[data-hfbox]');
    const keepBox = !redraw && box0;
    if (keepBox) { const b = document.createElement('div'); b.innerHTML = bar(); S.el.querySelector('.hr-crbar').replaceWith(b.firstElementChild); const nav = b.querySelector('.hr-fvnav'); const old = S.el.querySelector('.hr-fvnav'); if (nav && old) old.replaceWith(nav); return; }
    S.el.innerHTML = bar();
    const box = S.el.querySelector('[data-hfbox]');
    box.innerHTML = `<p class="hr-fvwait"><span class="oc-pulse" aria-hidden="true"></span> ${esc(tf('loading'))}</p>`;
    try {
      const r = await drawFile(box, { kind: S.f.kind, url: fileUrl(ctx.classId, S.f.id), page: S.page, title: S.f.title });
      if (r.pages !== S.pages) { S.pages = r.pages; render({ redraw: false }); }
    } catch { box.innerHTML = `<p class="hr-emptynote">${esc(tf('cantDraw'))}</p>`; }
  }
  /** Open one of my files over the board. f: { id, title, kind, kept }; o.page, o.showing (it is on the class screen). */
  function open(f, o = {}) {
    if (!f || !f.id) return;
    const was = S.f && S.f.id;
    S.f = { ...f }; S.page = o.page || 1; S.pages = 0; S.showing = !!o.showing || (S.showing && was === f.id);
    if (!S.el) {
      S.el = document.createElement('div'); S.el.className = 'hr-croom hr-filescreen'; S.el.setAttribute('role', 'region'); S.el.setAttribute('aria-label', tf('label'));
      S.el.addEventListener('click', onClick);
      ctx.stage.appendChild(S.el); ctx.root.classList.add('hr-infile');
    }
    // (another file while one shows on the class screen: the class screen follows)
    if (S.showing && was && was !== f.id) present({ fileId: f.id, page: 1 });
    render();
  }
  function close() {
    if (S.showing) present({ stop: true });
    S.el?.remove(); S.el = null; S.f = null; S.showing = false;
    ctx.root.classList.remove('hr-infile');
  }
  async function present(body) {
    try { await api(`${base}/present`, { method: 'POST', body }); return true; } catch (e) { toast(e.message, { bad: true }); return false; }
  }
  async function go(step) {
    const p = stepPage(S.page, step, S.pages); if (p === S.page) return;
    S.page = p; render();
    if (S.showing) present({ fileId: S.f.id, page: p });
  }
  async function onClick(e) {
    const b = e.target.closest('[data-hf]'); if (!b || !S.f) return;
    const k = b.dataset.hf;
    if (k === 'next') go(1);
    else if (k === 'prev') go(-1);
    else if (k === 'close') close();
    else if (k === 'screen') {
      if (S.showing) { if (await present({ stop: true })) { S.showing = false; render({ redraw: false }); } }
      else if (await present({ fileId: S.f.id, page: S.page })) { S.showing = true; render({ redraw: false }); toast(tf('shown')); }
    } else if (k === 'remove') {
      // Remove from My library: the file goes for good, and off the class screen wherever it shows (the server)
      const f = S.f;
      if (!(await ask({ title: tf('removeTitle', { title: f.title }), text: tf('removeText'), ok: tf('remove'), danger: true }))) return;
      try {
        await api(`${base}/files/${encodeURIComponent(f.id)}`, { method: 'POST', body: { action: 'remove' } });
        S.showing = false; close(); toast(tf('removed', { title: f.title })); if (ctx.onLibrary) ctx.onLibrary(); if (ctx.onRemoved) ctx.onRemoved(f.id);
      } catch (err) { toast(err.message, { bad: true }); }
    } else if (k === 'keep') {
      try { const r = await api(`${base}/files/${encodeURIComponent(S.f.id)}`, { method: 'POST', body: { keep: true } }); S.f.kept = !!r.file.kept; render({ redraw: false }); toast(tf('kept')); if (ctx.onLibrary) ctx.onLibrary(); } catch (err) { toast(err.message, { bad: true }); }
    }
  }
  document.addEventListener('keydown', e => {
    if (!S.el || !S.f || S.f.kind !== 'pdf' || e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
  });
  // My library's files (the drawer): open again; the drawer's Upload from your computer
  document.addEventListener('click', e => {
    const up = e.target.closest('[data-hrupload]'); if (up) { e.preventDefault(); pick(); return; }
    const fb = e.target.closest('[data-hrfile]'); if (!fb) return;
    e.preventDefault(); ctx.drawer('');
    fb.closest('.sheet-bg')?.querySelector('.close')?.click();
    const f = { id: fb.dataset.hrfile, title: fb.dataset.title || fb.textContent.trim(), kind: fb.dataset.kind, kept: true };
    if (ctx.place) ctx.place(f); else open(f);
  });
  // (pdf.js ready before a PDF is opened: when a file is about to be picked from My library or the computer, and once
  // the page is idle if My library has files)
  document.addEventListener('pointerover', e => { if (e.target.closest && e.target.closest('[data-hrfile], [data-hrupload]')) warmPdf(); }, { passive: true });
  document.addEventListener('focusin', e => { if (e.target.closest && e.target.closest('[data-hrfile], [data-hrupload]')) warmPdf(); });
  const idle = window.requestIdleCallback || (f => setTimeout(f, 1500));
  idle(() => { if (document.querySelector('[data-hrfile]')) warmPdf(); });
  // shown on the class screen when the page opened (a reload): open it again here
  if (ctx.present && ctx.present.file) open({ id: ctx.present.file, title: ctx.present.title, kind: ctx.present.kind, kept: !!ctx.present.kept }, { page: ctx.present.page, showing: true });
  return { pick, open: (f, page) => open(f, page ? { page } : {}), upload, on: () => !!S.el };
}

// ---------------------------------------------------------------- Open big in a window (HUB_WINDOWS)
// With HUB_WINDOWS on (docs/decisions.md "Hub: windows (3 Dec 2026)"), a board file's Open big opens it in a Hub window
// (public/js/hub-windows.js) instead of over the board: its pages with Back and Next (and the arrow keys while the
// page has focus), Add to my library, drawn again to fit when the window changes size. No Show on class screen in a
// window (the owner's decision 8); the board file keeps its own. One window per file: Open big again brings it forward.
const fileWins = new Map();   // file id -> { S, draw }
/** wm: the Hub's windows (hubWindows); ctx: { classId, onLibrary() }; f: { id, title, kind, kept }; page: the page to show. */
export function fileWindow(wm, ctx, f, page = 1) {
  if (!wm || !f || !f.id) return null;
  const had = fileWins.get(f.id);
  if (had) { had.S.page = page || had.S.page; const w = wm.open({ key: `file:${f.id}` }); had.draw(); return w; }
  const base = `/api/homeroom/${encodeURIComponent(ctx.classId)}`;
  const S = { f: { ...f }, page: page || 1, pages: 0, body: null };
  const foot = () => `${S.f.kind === 'pdf' ? `<button type="button" class="btn hr-chunk" data-hfw="prev"${S.page > 1 ? '' : ' disabled'}><span class="flip" aria-hidden="true">←</span> ${esc(tf('back'))}</button>
      <span class="hr-fvpage" aria-live="polite">${S.pages ? esc(tf('pageOf', { page: S.page, pages: S.pages })) : ''}</span>
      <button type="button" class="btn btn-primary hr-chunk" data-hfw="next"${S.page < S.pages ? '' : ' disabled'}>${esc(tf('next'))} <span class="flip" aria-hidden="true">→</span></button>` : ''}
      ${S.f.kept ? `<span class="hr-fkept">${iconHtml('✓', { size: 16 })} ${esc(tf('inLibrary'))}</span>` : `<button type="button" class="btn hr-chunk" data-hfw="keep">${iconHtml('📚', { size: 18 })}<span>${esc(tf('addLibrary'))}</span></button>`}`;
  const footer = () => { const el = S.body && S.body.querySelector('.hr-fwfoot'); if (el) el.innerHTML = foot(); };
  async function draw() {
    if (!S.body) return;
    const box = S.body.querySelector('[data-hfbox]');
    if (!box.firstChild) box.innerHTML = `<p class="hr-fvwait"><span class="oc-pulse" aria-hidden="true"></span> ${esc(tf('loading'))}</p>`;
    try {
      const r = await drawFile(box, { kind: S.f.kind, url: fileUrl(ctx.classId, S.f.id), page: S.page, title: S.f.title });
      S.pages = r.pages; footer();
    } catch { box.innerHTML = `<p class="hr-emptynote">${esc(tf('cantDraw'))}</p>`; }
  }
  function go(step) { const p = stepPage(S.page, step, S.pages); if (p === S.page) return; S.page = p; footer(); draw(); }
  const win = wm.open({
    key: `file:${f.id}`, title: f.title, iconHtml: iconHtml(iconOf(f.kind), { size: 20 }),
    mount: body => {
      S.body = body;
      body.innerHTML = `<div class="hr-fvbody"><div class="hr-fvbox" data-hfbox tabindex="0" role="group" aria-label="${esc(f.title)}"></div><div class="hr-fsnav hr-fvnav hr-fwfoot"></div></div>`;
      footer();
      body.addEventListener('click', async e => {
        const b = e.target.closest('[data-hfw]'); if (!b) return;
        if (b.dataset.hfw === 'next') go(1);
        else if (b.dataset.hfw === 'prev') go(-1);
        else if (b.dataset.hfw === 'keep') {
          try { const r = await api(`${base}/files/${encodeURIComponent(S.f.id)}`, { method: 'POST', body: { keep: true } }); S.f.kept = !!r.file.kept; footer(); toast(tf('kept')); if (ctx.onLibrary) ctx.onLibrary(); } catch (err) { toast(err.message, { bad: true }); }
        }
      });
      // (the arrow keys turn its pages while its page has focus: never from the window's chrome)
      body.addEventListener('keydown', e => {
        if (S.f.kind !== 'pdf' || !e.target.closest('[data-hfbox]')) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
      });
      draw();
    },
    onResize: () => draw(),
    onClose: () => fileWins.delete(f.id),
  });
  if (win) fileWins.set(f.id, { S, draw });
  return win;
}
