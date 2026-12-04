// Hub windows: the layout math, pure (no DOM), so tests/unit/hub-windows-layout.test.js can check it. The windows
// themselves are public/js/hub-windows.js (docs/plans/hub-teacher-area.md section 2.3; docs/decisions.md "Hub: windows
// (3 Dec 2026)"). Every rectangle is { x, y, w, h } in pixels, relative to the Hub's stage (#hr-stage).

/** At most 6 windows open and 3 running frames (the owner's decision 9). */
export const LIMITS = Object.freeze({ open: 6, running: 3 });
/** A window is never smaller than this (unless the room for it is). */
export const MIN = Object.freeze({ w: 280, h: 180 });
/** The pointer this close to the room's start or end side while dragging: snap to that half. The top maximizes only once
 *  the pointer reaches the room's top edge (or goes past it), so moving a window along the top never maximizes it. */
export const SNAP_PX = 12;
/** The gap kept between a window and the room's edges, the dock and the open chat. */
export const GAP = 8;
/** Below this width (a phone) a window always fills the room, one at a time. */
export const PHONE_MAX = 599;
/** Keyboard Move and Resize: one arrow press moves this many pixels; with Shift, ten times as far. */
export const KEY_STEP = 10;

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const clampN = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * The room windows may use, inside the stage: the stage less a gap, above the dock, and beside the open Oomba chat
 * (never under it: CLAUDE.md). stage: { width, height }; dockTop: the dock's top in stage pixels, or null; chat: the
 * open chat's { left, right } in stage pixels (only while it floats over the Hub), or null; areaBottom: the Teacher
 * Area's bottom in stage pixels (windows open under it, never over its cards: public/js/hub-area.js), or null.
 */
export function workArea({ width, height }, { dockTop = null, chat = null, areaBottom = null, gap = GAP } = {}) {
  let left = gap, right = num(width) - gap, top = gap, bottom = num(height) - gap;
  if (areaBottom != null && num(areaBottom) > 0) top = Math.max(top, num(areaBottom) + gap);
  if (dockTop != null && dockTop > top) bottom = Math.min(bottom, num(dockTop) - gap);
  if (chat && chat.right > left && chat.left < right) {
    // the chat on the end side (its middle past the stage's middle): the room stops before it; else it starts after it
    if ((chat.left + chat.right) / 2 >= num(width) / 2) right = Math.min(right, chat.left - gap);
    else left = Math.max(left, chat.right + gap);
  }
  return { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
}

/** A rectangle kept inside the area: never smaller than min (or than the area, when the area is smaller), never bigger than the area, all of it inside. */
export function clampRect(r, area, min = MIN) {
  const w = clampN(Math.round(num(r.w, min.w)), Math.min(min.w, area.w), area.w);
  const h = clampN(Math.round(num(r.h, min.h)), Math.min(min.h, area.h), area.h);
  const x = clampN(Math.round(num(r.x, area.x)), area.x, area.x + area.w - w);
  const y = clampN(Math.round(num(r.y, area.y)), area.y, area.y + area.h - h);
  return { x, y, w, h };
}

/** Where a drag at pointer (px, py) (stage pixels) would snap: 'max' (the top edge), 'left', 'right' or null. */
export function snapZone(px, py, area, edge = SNAP_PX) {
  if (py <= area.y) return 'max';
  if (px <= area.x + edge) return 'left';
  if (px >= area.x + area.w - edge) return 'right';
  return null;
}

/** The rectangle a snap state fills: 'max' the whole area, 'left' or 'right' its half (physical sides: the pointer's). */
export function snapRect(state, area) {
  if (state === 'left' || state === 'right') {
    const w = Math.floor(area.w / 2) - Math.floor(GAP / 2);
    return { x: state === 'left' ? area.x : area.x + area.w - w, y: area.y, w, h: area.h };
  }
  return { ...area };
}

/**
 * Resizing from an edge or corner. start: the rectangle when the drag began; dir: 'n', 's', 'e', 'w', 'ne', 'nw', 'se' or
 * 'sw'; dx, dy: how far the pointer moved. The opposite edges stay put; the result stays in the area, at least min.
 */
export function resizeRect(start, dir, dx, dy, area, min = MIN) {
  let { x, y, w, h } = start;
  const minW = Math.min(min.w, area.w), minH = Math.min(min.h, area.h);
  if (dir.includes('e')) w = clampN(start.w + dx, minW, area.x + area.w - start.x);
  if (dir.includes('s')) h = clampN(start.h + dy, minH, area.y + area.h - start.y);
  if (dir.includes('w')) { const r = start.x + start.w; x = clampN(start.x + dx, area.x, r - minW); w = r - x; }
  if (dir.includes('n')) { const b = start.y + start.h; y = clampN(start.y + dy, area.y, b - minH); h = b - y; }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

/** A drag of the title bar: the start rectangle moved by (dx, dy), kept in the area. */
export const moveRect = (start, dx, dy, area, min = MIN) => clampRect({ ...start, x: start.x + dx, y: start.y + dy }, area, min);

/**
 * Dragging a maximized or snapped window: it takes back its own size under the pointer, at the same share of its
 * width it was grabbed at. snapped: the rectangle it fills now; restore: its size before; px, py: the pointer.
 */
export function unsnapRect(snapped, restore, px, py, area, min = MIN) {
  const share = snapped.w > 0 ? (px - snapped.x) / snapped.w : 0.5;
  return clampRect({ x: px - restore.w * share, y: py - 16, w: restore.w, h: restore.h }, area, min);
}

/** A new window's place: a comfortable size, one step down and in from the last (n: windows already open). In RTL it starts at the right. */
export function cascadeRect(n, area, { rtl = false, size = null } = {}) {
  const w = Math.min(size ? size.w : 760, Math.round(area.w * 0.7)), h = Math.min(size ? size.h : 540, Math.round(area.h * 0.8));
  const step = 32 * (n % 5);
  const x = rtl ? area.x + area.w - w - 24 - step : area.x + 24 + step;
  return clampRect({ x, y: area.y + 16 + step, w, h }, area);
}

/** Keyboard Move or Resize: one arrow press. mode: 'move' or 'resize'; key: 'ArrowLeft' and so on; shift: ten steps. */
export function keyRect(r, mode, key, shift, area, min = MIN) {
  const d = (shift ? 10 : 1) * KEY_STEP;
  const dx = key === 'ArrowLeft' ? -d : key === 'ArrowRight' ? d : 0, dy = key === 'ArrowUp' ? -d : key === 'ArrowDown' ? d : 0;
  if (!dx && !dy) return { ...r };
  return mode === 'resize' ? resizeRect(r, 'se', dx, dy, area, min) : moveRect(r, dx, dy, area, min);
}

/** May one more window open? open: how many are open now. */
export const canOpen = (open, max = LIMITS.open) => open < max;

/**
 * The frames to pause (unload) so at most max run. wins: [{ id, frame, paused, minimized, used }] (used: when it was
 * last in front, bigger is later). Minimized ones go first, the least recently used first; then the least recently
 * used of the rest; the one in front (the latest used) never.
 */
export function toPause(wins, max = LIMITS.running) {
  const running = wins.filter(w => w.frame && !w.paused);
  const over = running.length - max;
  if (over <= 0) return [];
  const front = running.reduce((a, b) => (b.used > a.used ? b : a), running[0]);
  const order = running.filter(w => w !== front).sort((a, b) => (a.minimized === b.minimized ? a.used - b.used : a.minimized ? -1 : 1));
  return order.slice(0, over).map(w => w.id);
}

/** The next window to bring forward when cycling (Alt+F6, Ctrl+`): ids in their order, cur the one in front. */
export function cycle(ids, cur, back = false) {
  if (!ids.length) return null;
  const i = ids.indexOf(cur);
  if (i < 0) return ids[back ? ids.length - 1 : 0];
  return ids[(i + (back ? -1 : 1) + ids.length) % ids.length];
}

/** A rectangle as fractions of the area (0..1), to remember a layout whatever the screen; and back. */
export function toFrac(r, area) {
  const f = (v, o, s) => (s > 0 ? Math.round(clampN((v - o) / s, 0, 1) * 1e4) / 1e4 : 0);
  return { x: f(r.x, area.x, area.w), y: f(r.y, area.y, area.h), w: f(r.x + r.w, area.x, area.w) - f(r.x, area.x, area.w), h: f(r.y + r.h, area.y, area.h) - f(r.y, area.y, area.h) };
}
export function fromFrac(fr, area, min = MIN) {
  const c = v => clampN(num(v), 0, 1);
  return clampRect({ x: area.x + c(fr.x) * area.w, y: area.y + c(fr.y) * area.h, w: c(fr.w) * area.w, h: c(fr.h) * area.h }, area, min);
}
