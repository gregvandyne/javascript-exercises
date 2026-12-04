// Hub windows (docs/plans/hub-teacher-area.md section 2.3; docs/decisions.md "Hub: windows (3 Dec 2026)"), behind
// HUB_WINDOWS (server/services/hub-windows.js; off by default: with it off nothing loads this file).
// Many windows over the Hub's board, in screen space (#hr-stage), each with a title bar: its icon (the window menu:
// Move, Resize, Minimize, Maximize, Full screen, Close), its title, a mode badge, Full screen, Minimize,
// Maximize/Restore and Close. No "Show on class screen" (the owner's decision 8: only the Hub itself goes there).
//   - Move by the title bar; resize from the 8 edges and corners; dragged to the room's side it snaps to that half, to
//     its top it maximizes; a double-click on the title maximizes or restores.
//   - Minimize: a chip in the "Windows" group at the start of the Hub's dock (homeroom.js renderDock asks dockHtml()).
//   - In front by z-index only: a window's element is put in the layer once and never moved, so a frame in it never
//     reloads (moving an iframe in the DOM reloads it and loses the game).
//   - While dragging or resizing, a clear shield covers every frame, so the pointer is never caught by one.
//   - Never over the open Oomba chat (CLAUDE.md): the room stops beside the floating chat and above the dock
//     (hub-windows-layout.js workArea), and the chat sits above the layer. The one exception is Full screen (the
//     owner's decision 11): the window fills the screen with nothing else on it, the chat and the Hub's chrome hidden;
//     Esc (the browser's own) or Exit full screen brings it back to its size and place, and the chat as it was. Where
//     the Fullscreen API is missing (iPhone Safari), a full-window mode hides the Hub's chrome and the chat instead.
//   - Keyboard: every button focusable; Alt+F6 and Ctrl+` cycle the windows; the window menu's Move and Resize modes
//     take the arrow keys (Shift: ten times as far), Enter to finish, Esc to cancel; Esc on a window's chrome restores a
//     maximized window. Esc and the arrows are never taken from inside the window's content (a game has them).
//   - A dialog (role="dialog", aria-labelledby its title); maximized it is modal (aria-modal="true", Tab stays in it).
//     Focus goes back to what opened it when it closes; a live region says what happened.
//   - Limits (decision 9): 6 open (a 7th is refused with a message), 3 running frames (another minimized frame is
//     paused: "Paused to save memory. Tap to resume.").
//   - A phone (under 600px): every window fills the room, one at a time; the dock's chips switch between them; no
//     moving or resizing.
import { t, esc, toast } from '/js/app.js';
import * as L from '/js/hub-windows-layout.js';

const tw = (k, v) => t(`js.hub-windows.${k}`, v);
const sv = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
const ICON = {
  full: sv('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  exitFull: sv('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  min: sv('<path d="M6 18h12"/>'),
  max: sv('<rect x="5" y="5" width="14" height="14" rx="2"/>'),
  restore: sv('<rect x="4" y="9" width="11" height="11" rx="2"/><path d="M9 9V6a2 2 0 012-2h7a2 2 0 012 2v7a2 2 0 01-2 2h-3"/>'),
  close: sv('<path d="M6 6l12 12M18 6L6 18"/>'),
  move: sv('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>'),
  resize: sv('<path d="M14 20h6v-6M20 20l-8-8M10 4H4v6M4 4l8 8"/>'),
};
const DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

/**
 * ctx: { stage (#hr-stage), dock() (the Hub's dock element, or null), onDock() (draw the dock again: its Windows group) }
 * -> { open(o), count(), list(), dockHtml(), sig(), closeAll() }
 * o: { key (one window per key: opening it again brings that one forward), title, icon (text) or iconHtml, badge,
 *      frame (true: it runs a frame, counted in the 3 running), mount(body, win) (fills the window's body),
 *      onResize(win) (its size changed: after a drag, a snap, full screen...), onClose(win), pause(win), resume(win),
 *      onAgain(win) (opened again while open), opener (focus returns there; default: what had focus),
 *      beforeClose(win) (Close from its bar or menu: false, or a promise of false, keeps it open; win.close() never asks) }
 * win: { id, el, body, close(), minimize(), show(), setTitle(s), setBadge(s), open(), minimized() }
 */
export function hubWindows(ctx) {
  const stage = ctx.stage;
  const layer = document.createElement('div'); layer.className = 'hw-layer'; layer.id = 'hw-layer';
  const ghost = document.createElement('div'); ghost.className = 'hw-ghost'; ghost.hidden = true;
  const live = document.createElement('div'); live.className = 'hw-live'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
  layer.append(ghost, live);
  stage.appendChild(layer);
  const W = new Map();
  let seq = 0, zTop = 10, clock = 0, front = null;
  const phoneMq = matchMedia(`(max-width: ${L.PHONE_MAX}px)`), wideMq = matchMedia('(min-width: 900px)');
  const phone = () => phoneMq.matches;
  const rtl = () => (document.documentElement.getAttribute('dir') || document.dir) === 'rtl';
  const say = msg => { live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30); };
  const dock = () => { try { if (ctx.onDock) ctx.onDock(); } catch { /* the dock is not drawn yet */ } };
  layer.classList.toggle('hw-phone', phone());

  // ---------------------------------------------------------------- the room windows may use
  function area() {
    const s = stage.getBoundingClientRect();
    const d = ctx.dock && ctx.dock();
    const dr = d && !d.hidden && d.getClientRects().length ? d.getBoundingClientRect() : null;
    let chat = null;
    const oc = document.getElementById('oc');
    // (the chat floats over the Hub from 900px wide (public/css/companion.css body.oc-float); narrower it is a sheet
    // above everything, the layer's z-index under it)
    if (wideMq.matches && document.body.classList.contains('oc-on') && oc && !oc.hidden) {
      const r = oc.getBoundingClientRect();
      if (r.width && r.right > s.left && r.left < s.right) chat = { left: r.left - s.left, right: r.right - s.left };
    }
    // (the Teacher Area across the top: windows open under it; its See all covers the stage and leaves them be; on the
    // board, ha-band, it is part of the board and windows go over it like anything else there)
    const ta = document.getElementById('hr-area-panel');
    const tb = ta && !ta.classList.contains('ha-all') && !ta.classList.contains('ha-band') && ta.getClientRects().length ? ta.getBoundingClientRect().bottom - s.top : null;
    return L.workArea({ width: s.width, height: s.height }, { dockTop: dr && dr.top > s.top ? dr.top - s.top : null, chat, areaBottom: tb });
  }
  const placeOf = (w, a = area()) => (w.state === 'normal' ? L.clampRect(w.rect, a) : L.snapRect(w.state, a));

  function apply(w, { anim = false } = {}) {
    if (w.full) return;
    const a = area(), r = placeOf(w, a);
    if (w.state === 'normal') w.rect = r;
    // (a glide for a snap, maximize or restore: kept for its whole 0.15 s even if the room is laid out again meanwhile)
    if (anim) { w.el.classList.add('hw-anim'); clearTimeout(w.animT); w.animT = setTimeout(() => w.el.classList.remove('hw-anim'), 200); }
    Object.assign(w.el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    for (const s of ['max', 'left', 'right']) w.el.classList.toggle(`hw-${s}`, w.state === s);
    w.el.setAttribute('aria-modal', String(modal(w)));
    const mx = w.el.querySelector('[data-hwa="max"]');
    if (mx) { const k = w.state === 'normal' ? 'maximize' : 'restore'; mx.innerHTML = w.state === 'normal' ? ICON.max : ICON.restore; mx.setAttribute('aria-label', tw(k)); mx.title = tw(k); }
    const mi = w.el.querySelector('.hw-menu [data-hwa="max"] span');
    if (mi) mi.textContent = tw(w.state === 'normal' ? 'maximize' : 'restore');
  }
  const modal = w => !!((w.state === 'max' || w.full) && !phone() && !w.minimized);
  function reflow() { for (const w of W.values()) if (!w.minimized) apply(w); }

  // ---------------------------------------------------------------- front, minimize, show, close
  function raise(w) {
    if (!w) return;
    w.used = ++clock;
    if (front !== w || +w.el.style.zIndex !== zTop) {
      w.el.style.zIndex = String(++zTop);
      // (the numbers kept small: in the order they were last in front)
      if (zTop > 900) { zTop = 10; for (const x of [...W.values()].sort((a, b) => a.used - b.used)) x.el.style.zIndex = String(++zTop); }
    }
    if (front !== w) { if (front) front.el.classList.remove('hw-front'); front = w; w.el.classList.add('hw-front'); dock(); }
  }
  const topVisible = (but = null) => [...W.values()].filter(x => x !== but && !x.minimized).sort((a, b) => b.used - a.used)[0] || null;

  function minimize(w) {
    if (w.minimized) return;
    if (w.full) fullOff(w);
    endMode(w, true); menu(w, false);
    const hadFocus = w.el.contains(document.activeElement);
    w.minimized = true; w.el.classList.add('hw-min'); w.el.setAttribute('aria-modal', 'false');
    if (front === w) { w.el.classList.remove('hw-front'); front = null; }
    const next = topVisible(w);
    if (next) raise(next);
    dock(); enforce();
    say(tw('minimized', { title: w.o.title }));
    if (hadFocus) {
      const chip = document.querySelector(`[data-hwchip="${w.id}"]`);
      if (chip) chip.focus(); else if (next) next.el.focus({ preventScroll: true });
    }
  }
  function show(w, { focus = true } = {}) {
    if (phone()) for (const x of W.values()) if (x !== w && !x.minimized) { x.minimized = true; x.el.classList.add('hw-min'); }
    const was = w.minimized;
    w.minimized = false; w.el.classList.remove('hw-min');
    if (phone()) w.state = 'max';
    apply(w); raise(w); dock(); enforce();
    if (was) say(tw('shown', { title: w.o.title }));
    if (focus) w.el.focus({ preventScroll: true });
  }
  function close(w) {
    if (!W.has(w.id)) return;
    if (w.full) fullOff(w);
    endMode(w, true);
    try { if (w.o.onClose) w.o.onClose(w.api); } catch { /* the window goes either way */ }
    if (w.ro) w.ro.disconnect();
    const hadFocus = w.el.contains(document.activeElement);
    w.el.remove(); W.delete(w.id);
    if (front === w) front = null;
    const next = topVisible();
    if (next) raise(next);
    if (phone() && next) show(next, { focus: false });
    dock();
    say(tw('closed', { title: w.o.title }));
    if (hadFocus) {
      const op = w.opener;
      if (op && op.isConnected && op.getClientRects().length) op.focus({ preventScroll: true });
      else if (next) next.el.focus({ preventScroll: true });
    }
  }
  function toggleMax(w) {
    if (phone() || w.full) return;
    w.state = w.state === 'max' ? 'normal' : 'max';
    apply(w, { anim: true }); raise(w);
    say(tw(w.state === 'max' ? 'maximized' : 'restored', { title: w.o.title }));
  }

  // ---------------------------------------------------------------- the running limit (3 frames)
  function enforce() {
    const ids = L.toPause([...W.values()].map(w => ({ id: w.id, frame: !!w.o.frame, paused: w.paused, minimized: w.minimized, used: w.used })));
    for (const id of ids) pause(W.get(id));
  }
  function pause(w) {
    if (!w || w.paused) return;
    w.paused = true;
    if (w.o.pause) w.o.pause(w.api);
    else for (const f of w.body.querySelectorAll('iframe')) { f.dataset.hwsrc = f.getAttribute('src') || ''; f.setAttribute('src', 'about:blank'); }
    w.el.querySelector('.hw-paused').hidden = false;
    w.el.classList.add('hw-ispaused');
  }
  function resume(w) {
    if (!w.paused) return;
    w.paused = false;
    if (w.o.resume) w.o.resume(w.api);
    else for (const f of w.body.querySelectorAll('iframe[data-hwsrc]')) { f.setAttribute('src', f.dataset.hwsrc); delete f.dataset.hwsrc; }
    w.el.querySelector('.hw-paused').hidden = true;
    w.el.classList.remove('hw-ispaused');
    raise(w); enforce();
  }

  // ---------------------------------------------------------------- full screen (decision 11)
  const fsApi = () => !!(document.fullscreenEnabled && Element.prototype.requestFullscreen);
  async function fullOn(w) {
    for (const x of W.values()) if (x !== w && x.full) await fullOff(x, true);   // (one at a time: another swaps it, the history step kept)
    if (w.minimized) show(w, { focus: false });
    endMode(w, true); menu(w, false);
    if (fsApi()) {
      try { await w.el.requestFullscreen({ navigationUI: 'hide' }); return; } catch { /* refused: the full-window mode */ }
    }
    setFull(w, 'css');
    // (the full-window mode has no Esc on a phone: the browser's Back, or a swipe back, leaves it too. A step in the
    // history at the same address, so nothing else in the Hub hears a change; Exit full screen takes it back out)
    if (!(history.state && history.state.hwfull)) history.pushState({ ...(history.state || {}), hwfull: 1 }, '', location.href);
  }
  async function fullOff(w, swap = false) {
    if (!w.full) return;
    if (w.full === 'api' && document.fullscreenElement === w.el) { try { await document.exitFullscreen(); } catch { setFull(w, null); } return; }
    setFull(w, null);
    if (!swap && history.state && history.state.hwfull && ![...W.values()].some(x => x.full === 'css')) history.back();
  }
  addEventListener('popstate', () => {
    if (history.state && history.state.hwfull) return;
    for (const x of W.values()) if (x.full === 'css') setFull(x, null);
  });
  // The full-window mode sized to what the screen shows, measured: on iPhone Safari the window, fixed to the whole
  // viewport by its stylesheet, stopped short of the bottom (the owner's report of 4 Dec 2026). So its box is set to the
  // visual viewport's size, and moved by however far it lands from the screen's corner (a container Safari positions
  // it in). Again when the screen changes size (the toolbars show or hide, the phone turns).
  const FIT = ['top', 'left', 'right', 'bottom', 'width', 'height'];
  function fitFull(w) {
    if (w.full !== 'css') return;
    const vv = window.visualViewport, st = w.el.style, px = (k, v) => st.setProperty(k, `${Math.round(v * 100) / 100}px`, 'important');
    px('top', 0); px('left', 0); st.setProperty('right', 'auto', 'important'); st.setProperty('bottom', 'auto', 'important');
    px('width', vv ? vv.width : innerWidth); px('height', vv ? vv.height : innerHeight);
    const r = w.el.getBoundingClientRect(), ox = vv ? vv.offsetLeft : 0, oy = vv ? vv.offsetTop : 0;
    if (Math.abs(r.left - ox) > 0.5 || Math.abs(r.top - oy) > 0.5) { px('left', ox - r.left); px('top', oy - r.top); }
  }
  function unfit(w) { for (const k of FIT) w.el.style.removeProperty(k); }
  const refit = () => { for (const x of W.values()) if (x.full === 'css') fitFull(x); };
  addEventListener('resize', refit);
  if (window.visualViewport) { visualViewport.addEventListener('resize', refit); visualViewport.addEventListener('scroll', refit); }
  function setFull(w, mode) {
    const was = w.full;
    w.full = mode;
    w.el.classList.toggle('hw-isfull', !!mode);
    w.el.classList.toggle('hw-cssfull', mode === 'css');
    document.body.classList.toggle('hw-fullpage', [...W.values()].some(x => x.full === 'css'));
    const b = w.el.querySelector('.hw-acts [data-hwa="full"]');
    if (b) { const k = mode ? 'exitFull' : 'full'; b.innerHTML = mode ? ICON.exitFull : ICON.full; b.setAttribute('aria-label', tw(k)); b.title = tw(k); b.setAttribute('aria-pressed', String(!!mode)); }
    const mi = w.el.querySelector('.hw-menu [data-hwa="full"] span');
    if (mi) mi.textContent = tw(mode ? 'exitFull' : 'full');
    w.el.setAttribute('aria-modal', String(modal(w)));
    if (mode === 'css') fitFull(w); else if (was === 'css') unfit(w);
    if (mode) { raise(w); say(tw('fullOn', { title: w.o.title })); w.el.querySelector('.hw-acts [data-hwa="full"]')?.focus({ preventScroll: true }); }
    else if (was) { apply(w); say(tw('fullOff', { title: w.o.title })); }
  }
  document.addEventListener('fullscreenchange', () => {
    const fe = document.fullscreenElement;
    for (const w of W.values()) {
      if (fe === w.el && w.full !== 'api') setFull(w, 'api');
      else if (fe !== w.el && w.full === 'api') setFull(w, null);
    }
  });

  // ---------------------------------------------------------------- the pointer: move, resize, snap
  let dragCount = 0;
  function dragging(on) {
    dragCount = Math.max(0, dragCount + (on ? 1 : -1));
    const d = dragCount > 0;
    layer.classList.toggle('hw-dragging', d); document.body.classList.toggle('hw-dragging', d);
  }
  function track(target, e, onMove, onUp) {
    try { target.setPointerCapture(e.pointerId); } catch { /* an old browser: the listeners below still follow */ }
    dragging(true);
    const mv = ev => { if (ev.pointerId === e.pointerId) onMove(ev); };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      target.removeEventListener('pointermove', mv); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up);
      dragging(false); onUp(ev, ev.type === 'pointercancel');
    };
    target.addEventListener('pointermove', mv); target.addEventListener('pointerup', up); target.addEventListener('pointercancel', up);
  }
  const stageXY = ev => { const s = stage.getBoundingClientRect(); return { x: ev.clientX - s.left, y: ev.clientY - s.top }; };
  function startMove(w, e, bar) {
    const a = area(); let p0 = stageXY(e), start = placeOf(w, a), moved = false, zone = null, r = start;
    track(bar, e, ev => {
      const q = stageXY(ev);
      if (!moved) {
        if (Math.hypot(q.x - p0.x, q.y - p0.y) < 4) return;
        moved = true;
        // (a maximized or snapped window takes back its own size under the pointer)
        if (w.state !== 'normal') { start = L.unsnapRect(start, w.rect, q.x, q.y, a); w.state = 'normal'; for (const s of ['max', 'left', 'right']) w.el.classList.remove(`hw-${s}`); p0 = q; }
      }
      r = L.moveRect(start, q.x - p0.x, q.y - p0.y, a);
      Object.assign(w.el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      zone = L.snapZone(q.x, q.y, a);
      if (zone) { const g = L.snapRect(zone, a); Object.assign(ghost.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` }); ghost.hidden = false; } else ghost.hidden = true;
    }, (ev, cancel) => {
      ghost.hidden = true;
      if (!moved) return;
      w.rect = r;
      if (zone && !cancel) { w.state = zone; apply(w, { anim: true }); say(tw(zone === 'max' ? 'maximized' : zone === 'left' ? 'snapLeft' : 'snapRight', { title: w.o.title })); }
      else { apply(w); say(tw('moved', { title: w.o.title })); }
    });
  }
  function startResize(w, dir, e, handle) {
    const a = area();
    if (w.state !== 'normal') { w.rect = placeOf(w, a); w.state = 'normal'; apply(w); }
    const p0 = stageXY(e), start = { ...w.rect }; let r = start, moved = false;
    track(handle, e, ev => {
      const q = stageXY(ev); moved = true;
      r = L.resizeRect(start, dir, q.x - p0.x, q.y - p0.y, a);
      Object.assign(w.el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }, () => { if (!moved) return; w.rect = r; apply(w); say(tw('resized', { title: w.o.title })); });
  }

  // ---------------------------------------------------------------- the window menu and the keyboard
  function menu(w, on, { focus = false } = {}) {
    const m = w.el.querySelector('.hw-menu'), b = w.el.querySelector('[data-hwa="menu"]');
    if (!m) return;
    m.hidden = !on; b.setAttribute('aria-expanded', String(on));
    if (on) {
      for (const k of ['move', 'resize', 'max']) { const it = m.querySelector(`[data-hwa="${k}"]`); if (it) it.disabled = phone() || !!w.full; }
      if (focus) m.querySelector('[role="menuitem"]:not([disabled])')?.focus();
    }
  }
  function startMode(w, mode) {
    if (phone() || w.full) return;
    if (w.state !== 'normal') { w.rect = placeOf(w); w.state = 'normal'; apply(w); }
    w.mode = mode; w.modeStart = { ...w.rect };
    w.el.classList.add('hw-kbmode'); w.el.focus({ preventScroll: true });
    say(tw(mode === 'move' ? 'moveHint' : 'resizeHint'));
  }
  function endMode(w, keep) {
    if (!w.mode) return;
    if (!keep) { w.rect = w.modeStart; apply(w); say(tw('cancelled')); } else say(tw(w.mode === 'move' ? 'moved' : 'resized', { title: w.o.title }));
    w.mode = null; w.el.classList.remove('hw-kbmode');
  }
  function act(w, k, from) {
    if (k === 'menu') { const m = w.el.querySelector('.hw-menu'); menu(w, m.hidden, { focus: from === 'key' }); return; }
    menu(w, false);
    // (Close from the window's own bar or menu: its content may ask first, as a game with a set under way does)
    if (k === 'close') { if (w.o.beforeClose) Promise.resolve().then(() => w.o.beforeClose(w.api)).then(ok => { if (ok !== false) close(w); }, () => close(w)); else close(w); }
    else if (k === 'min') minimize(w);
    else if (k === 'max') toggleMax(w);
    else if (k === 'full') { if (w.full) fullOff(w); else fullOn(w); }
    else if (k === 'move' || k === 'resize') startMode(w, k);
    else if (k === 'resume') resume(w);
  }
  function onKey(w, e) {
    if (w.mode) {
      if (e.key.startsWith('Arrow')) { e.preventDefault(); w.rect = L.keyRect(w.rect, w.mode, e.key, e.shiftKey, area()); apply(w); return; }
      if (e.key === 'Enter') { e.preventDefault(); endMode(w, true); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endMode(w, false); return; }
      if (e.key === 'Tab') endMode(w, true);
    }
    const m = w.el.querySelector('.hw-menu');
    if (!m.hidden && m.contains(e.target)) {
      const items = [...m.querySelectorAll('[role="menuitem"]:not([disabled])')], i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); return; }
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); items[e.key === 'Home' ? 0 : items.length - 1]?.focus(); return; }
      if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } menu(w, false); w.el.querySelector('[data-hwa="menu"]').focus(); return; }
    }
    // (a maximized window keeps Tab inside it)
    if (e.key === 'Tab' && modal(w)) {
      const f = [...w.el.querySelectorAll(FOCUSABLE)].filter(x => x.getClientRects().length && !x.closest('[hidden]'));
      if (f.length) {
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === w.el)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    // the window's own chrome only (its bar, or the window itself): never a key from inside its content
    const chrome = e.target === w.el || !!e.target.closest('.hw-bar');
    if (!chrome) return;
    if (e.key === 'Escape') {
      if (w.full === 'css') { e.preventDefault(); e.stopPropagation(); fullOff(w); }
      else if (w.state !== 'normal' && !phone()) { e.preventDefault(); e.stopPropagation(); w.state = 'normal'; apply(w, { anim: true }); say(tw('restored', { title: w.o.title })); }
    } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input, textarea')) {
      e.preventDefault(); act(w, 'full');
    }
  }
  // Alt+F6 and Ctrl+` (Shift: backwards): the next window forward (a minimized one shows again)
  document.addEventListener('keydown', e => {
    const cyc = (e.altKey && e.key === 'F6') || (e.ctrlKey && (e.key === '`' || e.code === 'Backquote'));
    if (!cyc || !W.size) return;
    e.preventDefault();
    const ids = [...W.keys()], cur = front && !front.minimized ? front.id : null;
    const w = W.get(L.cycle(ids, cur, e.shiftKey));
    if (w) { show(w, { focus: false }); w.el.querySelector('[data-hwa="menu"]').focus({ preventScroll: true }); }
  });
  // a click inside a window's frame: that window comes forward (the page only sees its focus go to the frame). Not while
  // the frame's page is loading, nor in the first 2 s after: a game that takes the focus by itself as it loads (See it
  // as a student reloads it) is no click, and pulled its window back in front of the one just opened
  const loadedAt = new WeakMap();
  layer.addEventListener('load', e => { if (e.target && e.target.tagName === 'IFRAME') loadedAt.set(e.target, performance.now()); }, true);
  const loading = f => { try { if (f.contentDocument && f.contentDocument.readyState !== 'complete') return true; } catch { /* another site's page */ } return performance.now() - (loadedAt.get(f) || -1e9) < 2000; };
  addEventListener('blur', () => setTimeout(() => {
    const a = document.activeElement;
    const el = a && a.tagName === 'IFRAME' && !loading(a) ? a.closest('.hw-win') : null;
    if (el && W.has(el.dataset.hw)) raise(W.get(el.dataset.hw));
  }, 0));
  // a press anywhere outside a window shuts its menu
  document.addEventListener('pointerdown', e => { for (const w of W.values()) if (!w.el.contains(e.target)) menu(w, false); });
  // the dock's Windows chips (the dock is drawn again often: one listener on the page)
  document.addEventListener('click', e => {
    const c = e.target.closest && e.target.closest('[data-hwchip]'); if (!c) return;
    const w = W.get(c.dataset.hwchip); if (!w) return;
    e.preventDefault();
    if (w.minimized || front !== w) show(w); else if (!phone()) minimize(w);
  });

  // ---------------------------------------------------------------- the room changes: the stage, the chat, a phone
  addEventListener('resize', reflow);
  if (window.ResizeObserver) new ResizeObserver(() => reflow()).observe(stage);
  // (the Teacher Area folded or unfolded: the room under it changed)
  const taEl = document.getElementById('hr-area-panel'); if (taEl && window.ResizeObserver) new ResizeObserver(() => reflow()).observe(taEl);
  let ocSeen = null;
  const watchChat = () => {
    const oc = document.getElementById('oc');
    if (oc && oc !== ocSeen && window.ResizeObserver) { ocSeen = oc; new ResizeObserver(() => reflow()).observe(oc); }
  };
  // (the chat opening or closing: body.oc-on; nothing else in the body's classes moves a window)
  let ocOn = document.body.classList.contains('oc-on');
  new MutationObserver(() => {
    watchChat();
    const on = document.body.classList.contains('oc-on');
    if (on !== ocOn) { ocOn = on; reflow(); }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  watchChat();
  phoneMq.addEventListener?.('change', () => {
    layer.classList.toggle('hw-phone', phone());
    if (phone()) { const keep = topVisible(); for (const w of W.values()) { w.state = 'max'; if (w !== keep && !w.minimized) { w.minimized = true; w.el.classList.add('hw-min'); } } }
    reflow(); dock();
  });

  // ---------------------------------------------------------------- opening one
  function open(o) {
    if (o.key) {
      const ex = [...W.values()].find(w => w.key === o.key);
      if (ex) { show(ex); if (o.onAgain) o.onAgain(ex.api); return ex.api; }
    }
    if (!L.canOpen(W.size)) { const m = tw('tooMany', { max: L.LIMITS.open }); toast(m, { bad: true }); say(m); return null; }
    const id = `hw${++seq}`, ico = o.iconHtml || esc(o.icon || '');
    const el = document.createElement('section');
    el.className = 'hw-win'; el.id = id; el.dataset.hw = id; el.tabIndex = -1;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'false'); el.setAttribute('aria-labelledby', `${id}-t`);
    const b = (k, icon, lk = k) => `<button type="button" class="hw-b" data-hwa="${k}" aria-label="${esc(tw(lk))}" title="${esc(tw(lk))}">${icon}</button>`;
    const mi = (k, icon) => `<button type="button" class="hw-mi" role="menuitem" data-hwa="${k}">${icon}<span>${esc(tw(k === 'max' ? 'maximize' : k === 'min' ? 'minimize' : k))}</span></button>`;
    el.innerHTML = `<div class="hw-bar">
        <button type="button" class="hw-menub" data-hwa="menu" aria-haspopup="menu" aria-expanded="false" aria-controls="${id}-m" aria-label="${esc(tw('menu'))}" title="${esc(tw('menu'))}"><span class="hw-ico" aria-hidden="true">${ico}</span></button>
        <h2 class="hw-title" id="${id}-t" dir="auto">${esc(o.title || '')}</h2>
        <span class="hw-badge"${o.badge ? '' : ' hidden'}>${esc(o.badge || '')}</span>
        <span class="hw-acts">${b('full', ICON.full)}${b('min', ICON.min, 'minimize')}${b('max', ICON.max, 'maximize')}${b('close', ICON.close)}</span>
      </div>
      <div class="hw-menu" id="${id}-m" role="menu" aria-label="${esc(tw('menu'))}" hidden>${mi('move', ICON.move)}${mi('resize', ICON.resize)}${mi('min', ICON.min)}${mi('max', ICON.max)}${mi('full', ICON.full)}${mi('close', ICON.close)}</div>
      <div class="hw-body"></div>
      <div class="hw-shield" aria-hidden="true"></div>
      <div class="hw-paused" hidden><button type="button" class="btn" data-hwa="resume">${esc(tw('paused'))}</button></div>
      ${DIRS.map(d => `<div class="hw-h hw-h-${d}" data-hwh="${d}" aria-hidden="true"></div>`).join('')}`;
    const w = { id, key: o.key || null, el, body: el.querySelector('.hw-body'), o: { ...o }, rect: null, state: 'normal', minimized: false, paused: false, full: null, mode: null, used: 0,
      opener: o.opener || (document.activeElement !== document.body ? document.activeElement : null) };
    const a = area();
    w.rect = o.rect ? L.clampRect(o.rect, a) : L.cascadeRect([...W.values()].filter(x => !x.minimized).length, a, { rtl: rtl(), size: o.size || null });
    if (phone()) w.state = 'max';
    w.api = {
      id, el, body: w.body,
      close: () => close(w), minimize: () => minimize(w), show: () => show(w), open: () => W.has(id), minimized: () => w.minimized,
      setTitle: s => { if (w.o.title === s) return; w.o.title = s; el.querySelector('.hw-title').textContent = s; dock(); },
      setBadge: s => { const bd = el.querySelector('.hw-badge'); bd.textContent = s || ''; bd.hidden = !s; },
    };
    W.set(id, w);
    layer.appendChild(el);   // (once: never moved again)

    el.addEventListener('pointerdown', e => {
      raise(w);
      if (e.button !== 0 || phone() || w.full) return;
      const h = e.target.closest('[data-hwh]');
      if (h) { e.preventDefault(); startResize(w, h.dataset.hwh, e, h); return; }
      const bar = e.target.closest('.hw-bar');
      if (bar && !e.target.closest('button, a, input')) { e.preventDefault(); startMove(w, e, bar); }
    });
    el.addEventListener('dblclick', e => { if (e.target.closest('.hw-bar') && !e.target.closest('button')) toggleMax(w); });
    el.addEventListener('click', e => {
      const k = e.target.closest('[data-hwa]'); if (!k || !el.contains(k)) return;
      act(w, k.dataset.hwa, e.detail === 0 ? 'key' : 'pointer');
    });
    el.addEventListener('focusin', () => { if (front !== w) raise(w); });
    el.addEventListener('keydown', e => onKey(w, e));
    // its size changed (a drag, a snap, full screen, the chat opening): the content may draw again
    if (window.ResizeObserver && o.onResize) {
      let tm = 0, seen = '';
      w.ro = new ResizeObserver(([en]) => {
        const k = `${Math.round(en.contentRect.width)}x${Math.round(en.contentRect.height)}`;
        if (k === seen || !en.contentRect.width) return; const first = !seen; seen = k;
        if (first) return;
        clearTimeout(tm); tm = setTimeout(() => { if (W.has(id)) o.onResize(w.api); }, 180);
      });
      w.ro.observe(w.body);
    }

    if (phone()) for (const x of W.values()) if (x !== w && !x.minimized) { x.minimized = true; x.el.classList.add('hw-min'); }
    apply(w); raise(w);
    try { if (o.mount) o.mount(w.body, w.api); } catch (e) { console.error(e); }
    enforce(); dock();
    el.focus({ preventScroll: true });
    say(tw('opened', { title: o.title || '' }));
    return w.api;
  }

  /** The dock's Windows group (homeroom.js renderDock): a chip for each minimized window; on a phone, every window. */
  function dockHtml() {
    const ph = phone(), list = [...W.values()].filter(w => ph || w.minimized);
    if (!list.length) return '';
    return `<span class="hw-dock" role="group" aria-label="${esc(tw('windows'))}">${list.map(w => {
      const on = !w.minimized && front === w;
      return `<button type="button" class="hr-dockb hw-chip${on ? ' on' : ''}" data-hwchip="${w.id}" aria-pressed="${on}" title="${esc(w.o.title || '')}" aria-label="${esc(tw('showWin', { title: w.o.title || '' }))}"><span class="hw-ico" aria-hidden="true">${w.o.iconHtml || esc(w.o.icon || '')}</span><span class="hr-dockt" dir="auto">${esc(w.o.title || '')}</span></button>`;
    }).join('')}</span><span class="hr-docksep hw-docksep" aria-hidden="true"></span>`;
  }
  /** What the dock's fit depends on (homeroom.js renderDock fits it again when this changes). */
  const sig = () => [...W.values()].filter(w => phone() || w.minimized).map(w => w.id).join(',');

  return { open, count: () => W.size, list: () => [...W.values()].map(w => w.api), dockHtml, sig, closeAll: () => { for (const w of [...W.values()]) close(w); } };
}
