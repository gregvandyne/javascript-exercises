// Hub: files on the board (docs/decisions.md "Hub: files on the board (2 Dec 2026)"; server: services/hub-files.js
// setBoard). The owner: "When you add pdfs or ppts or other docs to the hub you should be able to add them anywhere to
// the hub, zoom in, and navigate the doc." A file dropped on the Hub lands where it was dropped; Upload from your
// computer and My library put it in the middle of what is in view. On the board it is an object of its own layer, over
// the board's world and moved and zoomed with it (homeroom.js applyView):
//   - its bar: the title, Back / "2 / 12" / Next (a PDF), Show on class screen, Zoom to this file, Take off the board;
//     drag the bar to move it, pull a corner or an edge to resize it;
//   - a picture moves by a drag anywhere on it, with a mouse or a finger (docs/decisions.md "Hub: drag a picture by
//     itself"); so does a PDF with a mouse; with a finger a PDF's page swipes its pages, and a press and hold on it,
//     then a drag, moves it (as does its frame); a Word file scrolls inside it and moves by its bar;
//   - tapped, it is selected (a tap never moves it): the arrow keys turn its pages, Delete or Backspace takes it off
//     the board as its ✕ does (docs/decisions.md "Hub: PowerPoint slides: missing pictures and fonts");
//   - a PDF's page is drawn again at the board's zoom (x devicePixelRatio, capped: hub-file-view.js), so it is crisp at
//     200%; on a phone, zoomed far out, its bar keeps a size a finger can use;
//   - where it is, its size and its page are saved with the class's board (POST /api/homeroom/:id/board-files).
// The file itself still opens only for its owner (another teacher of the class sees its name and "only the teacher who
// added it can open it"); the class screen is the same Show on class screen as before (homeroom-present.js).
import { t, esc, api, toast } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { drawFile, fileUrl, warmPdf } from '/js/hub-file-view.js';
import { stepPage } from '/js/dash-pdf.js';

const tf = (k, v) => t(`js.homeroom-files.${k}`, v);
const ICON = { pdf: '📄', image: '🖼️', docx: '📝' };
const MIN = { w: 160, h: 120 };
/** a move starts once the pointer has gone this far (screen px): a tap only selects */
const SLOP = 6;
/** a finger held this long on a PDF's page, then dragged, moves the PDF (ms) */
const HOLD = 450;

/**
 * ctx: { board (the board's element), view() ({ x, y, z }), toWorld(cx, cy), size() ({ w, h } of the board's box),
 * classId, items (the page's boardFiles), present (the page's), focus(rect) (zoom the board to a rect, board pixels),
 * openBig(file, page) (the file viewer over the board: homeroom-files.js, with Add to my library and Remove; with the Hub
 * windows, windows: true, a window of its own: "Pop out to a window", homeroom-files.js fileWindow) }
 * -> { place(file, at?), zoomed(), has(fid), sync(list) }
 */
export function boardFiles(ctx) {
  const S = { list: (ctx.items || []).map(o => ({ ...o })), pages: new Map(), sel: null, showing: ctx.present && ctx.present.file ? ctx.present.file : null, z: 0, timer: new Map() };
  const base = `/api/homeroom/${encodeURIComponent(ctx.classId)}`;
  const layer = document.createElement('div');
  layer.className = 'hr-bflayer'; layer.id = 'hr-bflayer';
  ctx.board.appendChild(layer);
  const byId = id => S.list.find(o => o.id === id) || null;
  const elOf = id => layer.querySelector(`.hr-bf[data-bf="${CSS.escape(id)}"]`);

  // ---------------------------------------------------------------- drawing
  const barHtml = o => {
    const pdf = o.kind === 'pdf' && !o.gone && o.mine, n = S.pages.get(o.id) || 0, on = S.showing === o.fid;
    const b = (k, ic, label, dis = false, pressed = null) => `<button type="button" class="hr-bfb" data-bfa="${k}" aria-label="${esc(label)}" title="${esc(label)}"${dis ? ' disabled' : ''}${pressed === null ? '' : ` aria-pressed="${pressed}"`}>${ic}</button>`;
    return `<span class="hr-bft">${iconHtml(o.gone ? '⚠️' : ICON[o.kind] || '📄', { size: 16 })}<b dir="auto">${esc(o.gone ? tf('gone') : o.title || '')}</b></span>
      ${pdf ? `${b('prev', '<span class="flip" aria-hidden="true">←</span>', tf('prevPage'), o.page <= 1)}<span class="hr-bfpage" aria-live="polite">${n ? esc(`${o.page} / ${n}`) : ''}</span>${b('next', '<span class="flip" aria-hidden="true">→</span>', tf('nextPage'), !!n && o.page >= n)}` : ''}
      ${!o.gone && o.mine ? b('screen', iconHtml('📺', { size: 16 }), tf(on ? 'stopScreen' : 'showScreen'), false, on) : ''}
      ${!o.gone && o.mine ? b('big', iconHtml('⛶', { size: 16 }), tf(ctx.windows ? 'popOut' : 'openBig')) : ''}${b('focus', iconHtml('🔍', { size: 16 }), tf('focus'))}${b('off', iconHtml('✕', { size: 16 }), tf('offBoard'))}`;
  };
  function frame(o) {
    let el = elOf(o.id);
    if (!el) {
      el = document.createElement('div'); el.className = 'hr-bf'; el.dataset.bf = o.id; el.dataset.kind = o.kind || ''; el.setAttribute('role', 'group'); el.tabIndex = 0;
      el.innerHTML = `<div class="hr-bfbar" role="toolbar"></div><div class="hr-bfbox" data-bfbox></div>${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(h => `<span class="hr-bfh hr-bfh-${h}" data-bfh="${h}" aria-hidden="true"></span>`).join('')}`;
      layer.appendChild(el);
    }
    el.setAttribute('aria-label', o.gone ? tf('gone') : o.title || '');
    el.style.left = `${o.x}px`; el.style.top = `${o.y}px`; el.style.width = `${o.w}px`; el.style.height = `${o.h}px`;
    el.classList.toggle('on', S.sel === o.id); el.classList.toggle('showing', !o.gone && S.showing === o.fid);
    el.querySelector('.hr-bfbar').innerHTML = barHtml(o);
    requestAnimationFrame(fitBars);
    return el;
  }
  async function draw(o) {
    const el = frame(o), box = el.querySelector('[data-bfbox]');
    if (o.gone) { box.innerHTML = `<p class="hr-bfnote">${esc(tf('gone'))}</p>`; return; }
    if (!o.mine) { box.innerHTML = `<p class="hr-bfnote">${iconHtml(ICON[o.kind] || '📄', { size: 28 })}<span>${esc(tf('notYours'))}</span></p>`; return; }
    try {
      const r = await drawFile(box, { kind: o.kind, url: fileUrl(ctx.classId, o.fid), page: o.page, title: o.title, scale: zoom() });
      if (r && r.pages && S.pages.get(o.id) !== r.pages) { S.pages.set(o.id, r.pages); frame(o); }
    } catch { box.innerHTML = `<p class="hr-bfnote">${esc(tf('cantDraw'))}</p>`; }
  }
  const zoom = () => { const z = ctx.view().z || 1; return Math.round(z * 4) / 4 || 0.25; };
  function renderAll() {
    for (const el of [...layer.querySelectorAll('.hr-bf')]) if (!byId(el.dataset.bf)) el.remove();
    for (const o of S.list) draw(o);
    zoomed();
  }

  // ---------------------------------------------------------------- the board's view (moved and zoomed with it)
  /** The board moved or zoomed: the layer follows; a PDF page is drawn again once the zoom settles at a new step; on a
   *  phone far out, the bars and handles keep a size a finger can use. */
  function zoomed() {
    const v = ctx.view();
    layer.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
    layer.style.setProperty('--bfh', String(Math.min(8, Math.max(1, 1 / (v.z || 1)))));
    fitBars();
    const z = zoom();
    if (z !== S.z) {
      const first = !S.z; S.z = z;
      if (!first) { clearTimeout(S.zt); S.zt = setTimeout(() => { for (const o of S.list) if (o.kind === 'pdf' && o.mine && !o.gone) draw(o); }, 250); }
    }
  }

  /** Each bar sized to its file: never wider on the screen than the file is (its title drops to an icon first, then the
   *  bar shrinks, down to buttons still easy to press, BAR_MIN), centered over a file smaller than that, and wholly
   *  on the board (no bigger than the board is wide, slid back in from either edge). */
  const BAR_MIN = 0.95;
  function fitBars() {
    const z = ctx.view().z || 1, br = ctx.board.getBoundingClientRect();
    for (const el of layer.querySelectorAll('.hr-bf')) {
      const bar = el.querySelector('.hr-bfbar'); if (!bar) continue;
      const o = byId(el.dataset.bf), fw = (o ? o.w : el.offsetWidth) * z;
      bar.style.left = '0px'; bar.classList.remove('slim');
      if (bar.offsetWidth > fw) bar.classList.add('slim');
      const natural = bar.offsetWidth || 1;
      const sc = Math.min(1, (br.width - 12) / natural, Math.max(BAR_MIN, fw / natural)), k = Math.min(12, sc / z);
      bar.style.setProperty('--bfk', String(k));
      const wide = natural * sc;
      if (wide > fw) bar.style.left = `${(fw - wide) / 2 / z}px`;
      const r = bar.getBoundingClientRect();
      const shift = r.right > br.right - 6 ? r.right - (br.right - 6) : r.left < br.left + 6 ? r.left - (br.left + 6) : 0;
      if (shift) bar.style.left = `${(parseFloat(bar.style.left) || 0) - shift / z}px`;
    }
  }

  // ---------------------------------------------------------------- saving
  // (changes close together go as one: a page turned and a move right after are both kept)
  const pending = new Map();
  function save(o, fields) {
    clearTimeout(S.timer.get(o.id));
    pending.set(o.id, { ...(pending.get(o.id) || {}), ...fields });
    S.timer.set(o.id, setTimeout(async () => {
      const body = pending.get(o.id) || {}; pending.delete(o.id);
      try { await api(`${base}/board-files`, { method: 'POST', body: { action: 'set', id: o.id, ...body } }); } catch (e) { toast(e.message, { bad: true }); }
    }, 350));
  }
  /** Put one of my files on the board (at: a point on the screen, else the middle of what is in view). */
  async function place(file, at = null) {
    if (!file || !file.id) return;
    const v = ctx.view(), s = ctx.size(), w = 480, h = file.kind === 'image' ? 360 : file.kind === 'docx' ? 560 : 340;
    // (dropped on the board: there; dropped elsewhere on the Hub, such as on the drawer, or picked: the middle of the view)
    const br = ctx.board.getBoundingClientRect(), onIt = at && at.cx >= br.left && at.cx <= br.right && at.cy >= br.top && at.cy <= br.bottom;
    // (the middle of the board's free part: clear of the dock and the minimap at its foot; the staging recheck of #851
    // found it below the middle on a phone, over the desks)
    const fb = ctx.free ? ctx.free() : { left: 0, top: 0, w: s.w, h: s.h }, mx = fb.left + fb.w / 2, my = fb.top + fb.h / 2;
    const p = onIt ? ctx.toWorld(at.cx, at.cy) : { x: (mx - v.x) / v.z, y: (my - v.y) / v.z };
    try {
      const r = await api(`${base}/board-files`, { method: 'POST', body: { action: 'add', fileId: file.id, x: Math.round(p.x - w / 2), y: Math.round(onIt ? p.y - 24 : p.y - h / 2), w, h } });
      S.list = r.files; S.sel = r.id; renderAll();
      elOf(r.id)?.focus({ preventScroll: true });
      toast(tf('moveHint'));
    } catch (e) { toast(e.message, { bad: true }); }
  }
  async function off(o) {
    try { const r = await api(`${base}/board-files`, { method: 'POST', body: { action: 'remove', id: o.id } }); if (S.showing === o.fid && !r.files.some(x => x.fid === o.fid)) await present({ stop: true }); S.list = r.files; if (S.sel === o.id) S.sel = null; renderAll(); } catch (e) { toast(e.message, { bad: true }); }
  }
  async function present(body) {
    try { await api(`${base}/present`, { method: 'POST', body }); return true; } catch (e) { toast(e.message, { bad: true }); return false; }
  }
  function turn(o, step) {
    const n = S.pages.get(o.id) || 0; if (o.kind !== 'pdf' || !n) return;
    const p = stepPage(o.page, step, n); if (p === o.page) return;
    o.page = p; draw(o); save(o, { page: p });
    if (S.showing === o.fid) present({ fileId: o.fid, page: p });
  }

  // ---------------------------------------------------------------- moving, resizing, selecting
  let drag = null;
  layer.addEventListener('pointerdown', e => {
    const el = e.target.closest('.hr-bf'); if (!el) return;
    const o = byId(el.dataset.bf); if (!o) return;
    e.stopPropagation();   // never the board's pan or selection under it
    // (focused without scrolling: the board clips its world, and a focused object would otherwise scroll it into view)
    if (!e.target.closest('button')) { e.preventDefault(); el.focus({ preventScroll: true }); }
    if (ctx.board.scrollLeft || ctx.board.scrollTop) { ctx.board.scrollLeft = 0; ctx.board.scrollTop = 0; }
    if (S.sel !== o.id) { S.sel = o.id; for (const x of layer.querySelectorAll('.hr-bf')) x.classList.toggle('on', x.dataset.bf === o.id); }
    if (e.target.closest('button')) return;
    const h = e.target.closest('[data-bfh]'), onBar = e.target.closest('.hr-bfbar');
    const start = (wait = false) => {
      drag = { o, el, h: h ? h.dataset.bfh : null, x0: e.clientX, y0: e.clientY, b: { x: o.x, y: o.y, w: o.w, h: o.h }, id: e.pointerId, wait };
      try { el.setPointerCapture(e.pointerId); } catch { /* not this pointer */ }
    };
    if (!h && !onBar) {
      const touch = e.pointerType === 'touch', page = e.target.closest('[data-bfbox]');
      // a picture: a drag anywhere on it; a PDF with a mouse, or by its frame; a Word file scrolls inside
      if (o.kind === 'image' || (o.kind === 'pdf' && (!touch || !page))) { e.preventDefault(); start(true); return; }
      // a PDF's page under a finger: a swipe turns it; held still, then dragged, it moves the PDF
      if (touch && o.kind === 'pdf') {
        drag = { swipe: true, o, x0: e.clientX, y0: e.clientY };
        const d = drag;
        d.timer = setTimeout(() => { if (drag === d) { start(false); el.classList.add('hr-bfheld'); } }, HOLD);
      }
      return;
    }
    e.preventDefault();
    start(false);
  });
  // (the moves and the release of a drag that started on a file are the file's: never the board's pan or tools under it)
  const onMove = e => {
    if (drag && drag.swipe) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > SLOP) clearTimeout(drag.timer); return; }
    if (!drag) return;
    // (a tap only selects: the move starts once the pointer has gone a little way)
    if (drag.wait) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) <= SLOP) return; drag.wait = false; }
    const z = ctx.view().z || 1, dx = (e.clientX - drag.x0) / z, dy = (e.clientY - drag.y0) / z, b = drag.b, o = drag.o;
    if (!drag.h) { o.x = Math.round(b.x + dx); o.y = Math.round(b.y + dy); }
    else {
      let { x, y, w, h } = b;
      if (drag.h.includes('e')) w = Math.max(MIN.w, b.w + dx);
      if (drag.h.includes('s')) h = Math.max(MIN.h, b.h + dy);
      if (drag.h.includes('w')) { w = Math.max(MIN.w, b.w - dx); x = b.x + b.w - w; }
      if (drag.h.includes('n')) { h = Math.max(MIN.h, b.h - dy); y = b.y + b.h - h; }
      if (e.shiftKey && drag.h.length === 2) { const k = Math.max(w / b.w, h / b.h); w = b.w * k; h = b.h * k; if (drag.h.includes('w')) x = b.x + b.w - w; if (drag.h.includes('n')) y = b.y + b.h - h; }
      Object.assign(o, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
    }
    frame(o);
  };
  const release = e => {
    if (!drag) return;
    const d = drag; drag = null;
    clearTimeout(d.timer); d.el?.classList.remove('hr-bfheld');
    if (d.swipe) { const dx = e.clientX - d.x0, dy = e.clientY - d.y0; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(d.o, dx < 0 ? 1 : -1); return; }
    const o = d.o, b = d.b;
    if (o.x === b.x && o.y === b.y && o.w === b.w && o.h === b.h) return;
    if (d.h && (o.w !== b.w || o.h !== b.h)) draw(o);   // a new size: drawn again to fit
    save(o, { x: o.x, y: o.y, w: o.w, h: o.h });
  };
  // (handled here, on the layer, and never passed on to the board's pan or tools under it; a release outside the page
  // still ends the drag)
  layer.addEventListener('pointermove', e => { if (drag || e.target.closest('.hr-bf')) { e.stopPropagation(); onMove(e); } });
  // (a held PDF being moved: the page never scrolls under the finger)
  layer.addEventListener('touchmove', e => { if (drag && !drag.swipe) e.preventDefault(); }, { passive: false });
  for (const k of ['pointerup', 'pointercancel']) layer.addEventListener(k, e => { if (drag || e.target.closest('.hr-bf')) { e.stopPropagation(); release(e); } });
  window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);
  layer.addEventListener('click', async e => {
    const b = e.target.closest('[data-bfa]'); if (!b) return;
    const o = byId(b.closest('.hr-bf').dataset.bf); if (!o) return;
    const k = b.dataset.bfa;
    if (k === 'next') turn(o, 1);
    else if (k === 'prev') turn(o, -1);
    else if (k === 'off') off(o);
    else if (k === 'focus' && ctx.focus) ctx.focus({ x: o.x, y: o.y, w: o.w, h: o.h });
    else if (k === 'big' && ctx.openBig) ctx.openBig({ id: o.fid, title: o.title, kind: o.kind, kept: !!o.kept }, o.page);
    else if (k === 'screen') {
      if (S.showing === o.fid) { if (await present({ stop: true })) S.showing = null; }
      else if (await present({ fileId: o.fid, page: o.page })) { S.showing = o.fid; toast(tf('shown')); }
      for (const x of S.list) frame(x);
    }
  });
  // a tap elsewhere lets go; the arrow keys turn the selected file's pages (never the board's nudge while it is selected);
  // Delete or Backspace takes it off the board (never also the board's own selection: the key stops here)
  document.addEventListener('pointerdown', e => { if (S.sel && !e.target.closest('.hr-bf')) { S.sel = null; for (const x of layer.querySelectorAll('.hr-bf.on')) x.classList.remove('on'); } });
  document.addEventListener('keydown', e => {
    // (never a key from inside a Hub window: public/js/hub-windows.js, HUB_WINDOWS)
    if (!S.sel || e.target.closest('input, textarea, select, [contenteditable="true"], .hw-win')) return;
    const o = byId(S.sel); if (!o) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); e.stopImmediatePropagation(); turn(o, 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); e.stopImmediatePropagation(); turn(o, -1); }
    else if (e.key === 'Escape') { S.sel = null; frame(o); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); off(o); }
  }, true);

  if (S.list.some(o => o.kind === 'pdf')) warmPdf();
  renderAll();
  return {
    place, zoomed,
    has: fid => S.list.some(o => o.fid === fid),
    /** The file shown on the class screen changed elsewhere (the file viewer): the bars follow. */
    showing: fid => { S.showing = fid || null; for (const x of S.list) frame(x); },
    /** A file removed (My library's Remove): its objects go (the server took them off already). */
    dropFile: fid => { S.list = S.list.filter(o => o.fid !== fid); renderAll(); },
  };
}
