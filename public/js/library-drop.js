// Drag a row of My library onto a collection to add it there (docs/decisions.md "My library: no All my lessons row, drag
// into collections (29 Nov)"). Every kind (games, activities, boards, worksheets, lesson plans, books, quiz sets,
// rubrics) is a row .ml-row[data-kind] in a list marked data-ml-drag (server/routes/game-shelf.js libBody). The
// collections that take one are one's own only, never a colleague's shared one: the sidebar's folders on wider screens
// ([data-drop-folder]) and the phone's Collections rows ([data-ml-drop]); "+ New collection" ([data-ml-drop-new]) asks
// a name, makes it and adds the row to it.
//
// One pointer-events drag for every input (mouse, trackpad, pen, finger), not HTML5 drag and drop (which Safari and
// Firefox each do their own way and touch screens not at all):
// - A mouse or trackpad drags once it moves a few pixels. A finger or pen holds still for 400 ms first, so a tap still
//   opens the row and a swipe still scrolls the list (a move before then is a scroll, and the drag never starts).
// - The row fades in place (is-lifted), a small picture of it follows the pointer (.drop-ghost), every collection that
//   takes it is outlined and the one under the pointer lights up (is-drop). Near the top or bottom of the screen the page
//   scrolls, so collections below a long list can be reached. Escape, or letting go elsewhere, puts it back.
// - A drop posts to the collections' own add endpoint (POST /api/game-folders/items { folderId, kind, id }, the same as
//   ⋯ › Save to collection, which stays the keyboard's and screen reader's way). Its count goes up, and "Added to Math"
//   comes with Undo, which takes it out again (POST /api/game-folders/:id/items/delete). Already there: "Already in
//   Math", nothing added. Every message is also said by the toasts' live region.
// Reordering inside a collection (reorder.js, folder-drop.js) is not touched: those lists carry no data-ml-drag.
import { $$, api, toast, askText } from '/js/app.js';

const HOLD_MS = 400, SLOP = 8, MOUSE_SLOP = 5, EDGE = 72, SPEED = 16, UNDO_MS = 6000;
const TARGET = '[data-drop-folder],[data-ml-drop],[data-ml-drop-new]';
const words = () => { const el = document.getElementById('ml-drop'); return el ? el.dataset : {}; };
const fill = (s, vars) => Object.entries(vars).reduce((out, [k, v]) => out.split(`{${k}}`).join(v), s || '');
let drag = null, holdTimer = 0, eatClick = false, over = null, scrollAt = 0, live = null;

const say = msg => {
  if (!live) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'assertive'); document.body.appendChild(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
};
/** The item a row is: its kind and id (data-id is "kind:id", a game's bare id). */
export function itemOf(li) {
  const kind = li.dataset.kind, key = li.dataset.id || '';
  return { kind, id: kind === 'game' ? key : key.slice(key.indexOf(':') + 1) };
}
const titleOf = li => (li.querySelector('.ml-name') || li).textContent.trim();
const folderId = t => t.dataset.dropFolder || t.dataset.mlDrop || '';
const folderName = t => ((t.querySelector('.shelf-name, .lib-name') || t).textContent || '').trim();

/** The collection under the pointer that takes a row, or null (one hidden by the layout never is). */
export function targetAt(x, y) {
  const el = document.elementFromPoint(x, y), t = el && el.closest(TARGET);
  return t && t.getClientRects().length ? t : null;
}
function hover(x, y) {
  const t = targetAt(x, y);
  if (t !== over) { if (over) over.classList.remove('is-drop'); over = t; if (t) t.classList.add('is-drop'); }
  return t;
}
function clear() { if (over) over.classList.remove('is-drop'); over = null; }

/** Add to (+1) or take from (-1) a collection's count, wherever it shows (the sidebar and the phone's list). */
function bump(id, by) {
  const sel = `[data-drop-folder="${CSS.escape(id)}"] .n, [data-ml-drop="${CSS.escape(id)}"] .lib-n`;
  for (const n of $$(sel)) {
    const txt = n.textContent.trim(); if (!/^\d+$/.test(txt)) continue;
    const was = +txt, now = Math.max(0, was + by); n.textContent = String(now);
    const sr = n.nextElementSibling; if (sr && sr.classList.contains('sr-only')) sr.textContent = sr.textContent.replace(String(was), String(now));
  }
}

/** "Added to Math" with Undo, in the toasts (their live region says it). */
function undoToast(msg, onUndo) {
  const box = document.getElementById('toasts'); if (!box) { toast(msg); return; }
  const el = document.createElement('div'); el.className = 'toast ml-undo';
  const span = document.createElement('span'); span.textContent = msg;
  const b = document.createElement('button'); b.type = 'button'; b.textContent = words().undo || 'Undo';
  el.append(span, b); box.appendChild(el);
  const gone = setTimeout(() => el.remove(), UNDO_MS);
  b.addEventListener('click', () => { clearTimeout(gone); el.remove(); onUndo(); });
}

/** A row dropped on a collection: add it there; on "+ New collection", make one (its name asked) holding it. */
export async function dropOn(t, li) {
  const w = words(), it = itemOf(li);
  t.classList.add('is-dropped'); setTimeout(() => t.classList.remove('is-dropped'), 700);
  if (t.matches('[data-ml-drop-new]')) {
    const name = await askText({ label: w.newLabel, ok: w.newOk, max: 60 });
    if (!name || !name.trim()) return;
    const form = t.closest('details') && t.closest('details').querySelector('input[name="classId"]');
    try {
      const r = await api('/api/game-folders', { method: 'POST', body: { name: name.trim(), kind: it.kind, id: it.id, ...(form ? { classId: form.value } : {}) } });
      try { sessionStorage.setItem('brb-toast', fill(w.added, { folder: r.folder.name })); } catch { /* shown below */ }
      location.reload();
    } catch (err) { toast(err.message, { bad: true }); }
    return;
  }
  const id = folderId(t); if (!id) return;
  try {
    const r = await api('/api/game-folders/items', { method: 'POST', body: { folderId: id, kind: it.kind, id: it.id } });
    const name = (r.folder && r.folder.name) || folderName(t);
    if (r.already) { toast(fill(w.already, { folder: name })); return; }
    bump(id, 1);
    undoToast(fill(w.added, { folder: name }), async () => {
      try {
        await api(`/api/game-folders/${encodeURIComponent(id)}/items/delete`, { method: 'POST', body: { kind: it.kind, id: it.id } });
        bump(id, -1); toast(fill(w.undone, { folder: name }));
      } catch (err) { toast(err.message, { bad: true }); }
    });
  } catch (err) { toast(err.message, { bad: true }); }
}

const rowOf = el => (el instanceof Element ? el.closest('[data-ml-drag] > .ml-row[data-kind]') : null);
function ghostOf(li) {
  const g = document.createElement('div');
  g.className = 'drop-ghost'; g.setAttribute('aria-hidden', 'true');
  const cover = li.querySelector('.ml-cover > *, .ml-ico');
  if (cover) { const c = document.createElement('span'); c.className = 'drop-ghost-cover'; c.appendChild(cover.cloneNode(true)); g.appendChild(c); }
  const b = document.createElement('b'); b.textContent = titleOf(li); g.appendChild(b);
  document.body.appendChild(g);
  return g;
}
/** The picture follows the pointer, kept on screen (it is up to 240px wide; at a phone's edge it would be cut off). */
function place(x, y) {
  const g = drag && drag.ghost; if (!g) return;
  const wd = g.offsetWidth, ht = g.offsetHeight;
  g.style.transform = `translate(${Math.max(4, Math.min(innerWidth - wd - 4, x + 12))}px, ${Math.max(4, Math.min(innerHeight - ht - 4, y + 12))}px)`;
}

/** Near the top or bottom of the screen (under the top bar, over the tab bar), the page scrolls while the row is held. */
function edges() {
  const bar = document.querySelector('.topbar'), tabs = document.querySelector('.tabbar');
  const top = bar && bar.getClientRects().length ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
  const tr = tabs && tabs.getClientRects().length ? tabs.getBoundingClientRect() : null;
  return { top, bottom: tr && tr.top > 0 ? tr.top : innerHeight };
}
function autoScroll() {
  scrollAt = 0;
  if (!drag || !drag.on) return;
  const { top, bottom } = edges(), y = drag.y;
  let dy = 0;
  if (y < top + EDGE) dy = -Math.ceil(SPEED * Math.min(1, (top + EDGE - y) / EDGE));
  else if (y > bottom - EDGE) dy = Math.ceil(SPEED * Math.min(1, (y - (bottom - EDGE)) / EDGE));
  if (dy) { const before = scrollY; scrollBy(0, dy); if (scrollY !== before) hover(drag.x, drag.y); }
  scrollAt = requestAnimationFrame(autoScroll);
}

function start() {
  drag.on = true;
  drag.li.classList.add('is-lifted');
  document.body.classList.add('is-sorting', 'is-ml-dragging');
  // A ⋯ menu left open would sit over the collections.
  for (const d of $$('details.shelf-menu[open]')) d.open = false;
  drag.ghost = ghostOf(drag.li); place(drag.x, drag.y); hover(drag.x, drag.y);
  say(fill(words().lifted, { title: titleOf(drag.li) }));
  if (drag.touch && navigator.vibrate) try { navigator.vibrate(12); } catch { /* not allowed */ }
  if (!scrollAt) scrollAt = requestAnimationFrame(autoScroll);
}
function end(commit) {
  clearTimeout(holdTimer);
  if (!drag) return;
  const d = drag; drag = null;
  if (scrollAt) { cancelAnimationFrame(scrollAt); scrollAt = 0; }
  if (!d.on) return;
  d.li.classList.remove('is-lifted');
  document.body.classList.remove('is-sorting', 'is-ml-dragging');
  if (d.ghost) d.ghost.remove();
  eatClick = true; setTimeout(() => { eatClick = false; }, 60);
  const t = commit && d.li.isConnected ? targetAt(d.x, d.y) : null;
  clear();
  if (t) dropOn(t, d.li); else say(words().cancelled || '');
}

if (!window.__mlDrop) {
  window.__mlDrop = true;
  document.addEventListener('pointerdown', e => {
    if (drag || e.button > 0 || !e.isPrimary) return;
    const li = rowOf(e.target); if (!li) return;
    // Its buttons, menus and forms keep their own taps (+ Assign, ⋯); the cover, the title and the row start a drag.
    if (e.target.closest('input, select, textarea, button, form, details, .ml-acts')) return;
    if (!document.querySelector(TARGET)) return;
    const touch = e.pointerType !== 'mouse';
    drag = { li, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, on: false, touch, id: e.pointerId, ghost: null };
    if (touch) holdTimer = setTimeout(() => { if (drag && !drag.on) start(); }, HOLD_MS);
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.on) {
      const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
      if (drag.touch) { if (moved > SLOP) end(false); return; }   // a finger moving before the hold: a scroll
      if (moved < MOUSE_SLOP) return;
      start();
    }
    e.preventDefault();
    if (!drag.li.isConnected) { end(false); return; }
    place(e.clientX, e.clientY); hover(e.clientX, e.clientY);
  });
  addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) end(true); });
  addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) end(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && drag) { if (drag.on) e.preventDefault(); end(false); } });
  // While a finger drags, the page must not scroll under it (a passive listener could not stop it).
  addEventListener('touchmove', e => { if (drag && drag.on) e.preventDefault(); }, { passive: false });
  // The long press must not open the browser's menu for the link or picture, nor select text.
  document.addEventListener('contextmenu', e => { if (drag && rowOf(e.target)) e.preventDefault(); });
  document.addEventListener('selectstart', e => { if (drag && drag.touch) e.preventDefault(); });
  document.addEventListener('click', e => { if (eatClick) { e.preventDefault(); e.stopPropagation(); } }, true);
  // No native link or picture drag for the rows (it would hide the pointer events).
  document.addEventListener('dragstart', e => { if (rowOf(e.target)) e.preventDefault(); });
}
