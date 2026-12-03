// The Hub's layout for the teacher (docs/decisions.md "Hub layout: rail, drawers and dock"; docs/homeroom.md "The
// board (teacher)"):
//   - the rail down the start side: big labeled buttons (Lessons, Assigned, Plan, Groups, Seats, Today, Board tools), Oomba
//     at its foot (docs/decisions.md "Hub: Board tools on the rail, Supports in Today"). Each opens ONE drawer beside the rail (the open one again, or its ✕, closes it); the drawer open is kept
//     per teacher in this browser (localStorage hr-drawer:<user>). From 900px the drawer pushes the board, which keeps
//     the rest of the width; narrower, it floats over the board (none open at first; a tap on the board closes it). An aide gets Plan, Today and Supports (read only; an aide never draws on the board,
//     so no Board tools). A teacher's Supports drawer opens from the foot of the Today drawer (and a student's from their desk).
//   - the dock (public/js/homeroom.js renderDock) is drawn by the board; this file only fits it: on a computer, when it
//     does not fit, its last foldable buttons move into More (with their words); on a phone or a tablet its buttons
//     scroll sideways inside it, while Start class or End class stays pinned at its end. Never bare icons.
//   - the Oomba chat over the board (public/js/companion.js and public/css/companion.css, body.oc-float): while the Hub is
//     on screen the panel floats over the board from its top to just above the dock (--oc-float-top, --oc-float-bottom)
//     and never narrows the page.
//   - school staff without the Teacher plan, while plans are public (services/companion-settings.js companionPlanNote):
//     a quiet Oomba item in its place, greyed. A tap opens a short note (it comes with the Teacher plan, See plans, Close);
//     it never opens by itself and has no badge.
import { t, toast, esc } from '/js/app.js';
import * as BUS from '/js/oomba-bus.js';
import { placePopover } from '/js/popover-place.js';

const tu = (k, v) => t(`js.homeroom.hub.${k}`, v);
const tk = (k, v) => t(`js.homeroom-look.${k}`, v);
const sv = (d, fill = false, size = 24) => `<svg class="hr-svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
/** The rail's and the dock's pictures (stroke icons in the text's color: light and dark alike). */
export const SVG = {
  lessons: sv('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  assigned: sv('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 12l2 2 4-4"/>'),
  plan: sv('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  groups: sv('<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 19c0-3 3-5 6-5s6 2 6 5M15 15c3 0 5 1.5 5 4"/>'),
  seats: sv('<path d="M4 7h4l8 10h4M4 17h4l2.5-3M14 10l2-3h4"/>'),
  today: sv('<path d="M6 20V12M12 20V6M18 20v-4"/>'),
  tools: sv('<path d="M4 20l4-1 10.5-10.5a2.1 2.1 0 00-3-3L5 16l-1 4zM14 7l3 3"/><path d="M13 20h7"/>'),
  supports: sv('<path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8z"/>'),
  hands: sv('<path d="M8 12V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v7a6 6 0 01-6 6h-1a5 5 0 01-4-2l-2.5-3.5a1.5 1.5 0 012.3-1.9L8 13"/>', false, 22),
  pause: sv('<path d="M9 6v12M15 6v12"/>', false, 22),
  resume: sv('<path d="M8 5l11 7-11 7z"/>', false, 22),
  bring: sv('<path d="M12 5v14M5 12l7 7 7-7"/>', false, 22),
  back: sv('<path d="M12 19V5M5 12l7-7 7 7"/>', false, 22),
  look: sv('<circle cx="12" cy="12" r="3"/><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/>', false, 22),
  projector: sv('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', false, 22),
  more: sv('<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>', true, 22),
  signin: sv('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18v2M18 14h2"/>', false, 22),
  start: sv('<path d="M7 5l12 7-12 7z"/>', true, 18),
  end: sv('<rect x="6" y="6" width="12" height="12" rx="2"/>', true, 16),
};
const oombaMark = '<span class="hr-railoo" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 240 240" focusable="false"><rect width="240" height="240" rx="120" fill="#FFD23F"/><g transform="translate(24 24) scale(.8)"><g fill="none" stroke="#141414" stroke-width="30"><circle cx="66" cy="120" r="36"/><circle cx="178" cy="120" r="36"/></g><g fill="#141414"><circle cx="73" cy="114" r="13"/><circle cx="185" cy="114" r="13"/></g></g></svg></span>';

/**
 * ctx: { aide, chat (the chat may be offered), planNote (no chat: the Teacher plan note's link, /plans, or ''), titles: { k: title }, fill: { k: html a drawer's body starts with }, onOpen(k, body), onClose(k), onLayout() }.
 * -> { cur(), set(k), toggle(k), back(), body(k) (a drawer's body while it is open, else null), overlay(), badge(k, n), layout() }
 */
export function hubLayout(ctx) {
  const root = document.getElementById('homeroom'), rail = document.getElementById('hr-rail'), stage = document.getElementById('hr-stage');
  if (!root || !rail || !stage) return null;
  // the rail's buttons; KEYS: every drawer (a teacher's Supports: no rail button, its own button at the foot of Today)
  const RAIL = ctx.aide ? ['plan', 'today', 'supports'] : ['lessons', 'assigned', 'plan', 'groups', 'seats', 'today', 'tools'];
  const KEYS = RAIL.includes('supports') ? RAIL : [...RAIL, 'supports'];
  /** a drawer opened from inside another: the rail button lit while it is open */
  const FROM = RAIL.includes('supports') ? {} : { supports: 'today' };
  const overlayMq = matchMedia('(max-width: 899px)');
  const key = `hr-drawer:${document.body.dataset.user || ''}`;
  const saved = { get: () => { try { return localStorage.getItem(key); } catch { return null; } }, set: v => { try { localStorage.setItem(key, v); } catch { /* this page only */ } } };
  const S = { cur: '', before: '' };

  // ---------------------------------------------------------------- the rail and the drawers
  rail.innerHTML = `<div class="hr-railtop">${RAIL.map(k => `<button type="button" class="hr-railb" data-hrrail="${k}" aria-pressed="false" aria-controls="${k === 'lessons' ? 'hr-panel' : `hr-dr-${k}`}">${SVG[k]}<span class="hr-railt">${esc(tu(`rail.${k}`))}</span><span class="hr-railn" hidden></span></button>`).join('')}</div>
    ${ctx.chat ? `<button type="button" class="hr-railb hr-railoomba" data-hroomba aria-pressed="false">${oombaMark}<span class="hr-railt">${esc(tu('rail.oomba'))}</span></button>`
    : ctx.planNote ? `<button type="button" class="hr-railb hr-railoomba hr-railnote" data-hroonote aria-haspopup="dialog" aria-expanded="false" aria-controls="hr-oonote" aria-label="${esc(tu('planNote.label'))}">${oombaMark}<span class="hr-railt">${esc(tu('rail.oomba'))}</span></button>` : ''}`;
  for (const k of KEYS) {
    if (k === 'lessons') continue;
    const sec = document.createElement('section');
    sec.className = 'hr-drawer'; sec.id = `hr-dr-${k}`; sec.dataset.drawer = k; sec.hidden = true;
    sec.setAttribute('aria-labelledby', `hr-dr-${k}-h`);
    sec.innerHTML = `<div class="hr-drhead"><h2 class="hr-drh" id="hr-dr-${k}-h">${esc(ctx.titles[k] || tu(`rail.${k}`))}</h2><button type="button" class="hr-drx" data-hrdrx aria-label="${esc(tu('close'))}"><span aria-hidden="true">✕</span></button></div>
      <div class="hr-drbody${k === 'plan' ? ' hr-planmenu' : ''}" id="${k === 'plan' ? 'hr-planmenu' : `hr-drb-${k}`}">${(ctx.fill && ctx.fill[k]) || ''}</div>
      ${Object.keys(FROM).filter(x => FROM[x] === k).map(x => `<div class="hr-drfoot"><button type="button" class="btn hr-drgo" data-hrgo="${x}" aria-controls="hr-dr-${x}">${SVG[x]}<span>${esc(ctx.titles[x] || tu(`rail.${x}`))}</span></button></div>`).join('')}`;
    stage.before(sec);
  }
  const drawerEl = k => (k === 'lessons' ? document.getElementById('hr-panel') : document.getElementById(`hr-dr-${k}`));
  const body = k => (S.cur === k ? (k === 'lessons' ? drawerEl(k) : drawerEl(k)?.querySelector('.hr-drbody')) : null);

  function set(k, { focus = false, save = true } = {}) {
    if (k && !KEYS.includes(k)) k = '';
    if (k === S.cur) return;
    const prev = S.cur;
    S.cur = k; S.before = prev;
    if (prev) { const el = drawerEl(prev); if (el) el.hidden = true; ctx.onClose && ctx.onClose(prev); }
    if (k) { const el = drawerEl(k); if (el) el.hidden = false; ctx.onOpen && ctx.onOpen(k, body(k)); }
    root.classList.toggle('hr-drawer-on', !!k);
    for (const b of rail.querySelectorAll('[data-hrrail]')) { const on = b.dataset.hrrail === (FROM[k] || k); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); }
    if (save) saved.set(k);
    if (focus && k) drawerEl(k)?.querySelector('.hr-drx')?.focus();
    layout();
  }
  const toggle = k => set(S.cur === k ? '' : k, { focus: S.cur !== k });

  rail.addEventListener('click', e => {
    const b = e.target.closest('[data-hrrail]');
    // (Today while its Supports is open: back to Today)
    if (b) { const k = b.dataset.hrrail; if (FROM[S.cur] === k) set(k); else toggle(k); if (S.cur !== k) b.focus(); return; }
    if (e.target.closest('[data-hroomba]')) chatToggle();
    if (e.target.closest('[data-hroonote]')) noteToggle();
  });
  root.addEventListener('click', e => {
    const go = e.target.closest('[data-hrgo]');
    if (go) { set(go.dataset.hrgo, { focus: true }); return; }
    const x = e.target.closest('[data-hrdrx]'); if (!x) return;
    const k = x.closest('[data-drawer]')?.dataset.drawer; set('');
    rail.querySelector(`[data-hrrail="${FROM[k] || k}"]`)?.focus();
  });
  // Narrow: the drawer floats over the board; a tap on the board closes it.
  stage.addEventListener('pointerdown', e => { if (S.cur && overlayMq.matches && !e.target.closest('.hr-dock, .hr-fl, .hr-morewrap')) set(''); });
  /** A count on a rail button (Today: Needs a look; Assigned: what students have). label: what the count says. */
  function badge(k, n, label = '') {
    const el = rail.querySelector(`[data-hrrail="${k}"] .hr-railn`); if (!el) return;
    el.hidden = !n; el.textContent = n ? String(n) : '';
    // (Today's count is Needs a look's: "Today, Needs a look: 2 students")
    const b = el.closest('button'); b.setAttribute('aria-label', n ? `${tu(`rail.${k}`)}, ${label || tk('chip', { count: n })}` : tu(`rail.${k}`));
  }

  // ---------------------------------------------------------------- the Teacher plan note (no chat)
  const noteBtn = rail.querySelector('[data-hroonote]');
  let note = null;
  if (noteBtn) {
    note = document.createElement('div');
    note.className = 'hr-pop hr-oonote'; note.id = 'hr-oonote'; note.hidden = true;
    note.setAttribute('role', 'dialog'); note.setAttribute('aria-labelledby', 'hr-oonote-t');
    note.innerHTML = `<div class="hr-oonoteh">${oombaMark}<p class="hr-oonotet" id="hr-oonote-t">${esc(tu('planNote.text'))}</p><button type="button" class="hr-drx" data-hroonotex aria-label="${esc(tu('planNote.close'))}"><span aria-hidden="true">✕</span></button></div>
      <a class="btn btn-sm hr-oonotea" href="${esc(ctx.planNote)}">${esc(tu('planNote.plans'))}</a>`;
    root.append(note);
    note.addEventListener('click', e => { if (e.target.closest('[data-hroonotex]')) noteShow(false, true); });
    note.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); noteShow(false, true); } });
    document.addEventListener('pointerdown', e => { if (!note.hidden && !note.contains(e.target) && !noteBtn.contains(e.target)) noteShow(false); });
  }
  function noteShow(on, refocus = false) {
    if (!note) return;
    note.hidden = !on; noteBtn.setAttribute('aria-expanded', String(on)); noteBtn.classList.toggle('on', on);
    if (on) { placePopover(note, noteBtn); note.querySelector('.hr-oonotea')?.focus(); } else if (refocus) noteBtn.focus();
  }
  const noteToggle = () => noteShow(!!note && note.hidden);

  // ---------------------------------------------------------------- Oomba over the board
  function chatToggle() {
    if (!BUS.chat()) { toast(tu('noChat')); return; }
    BUS.whenChat(c => c.setMode(c.state().mode === 'open' ? 'closed' : 'open'));
  }
  const ocBtn = rail.querySelector('[data-hroomba]');
  if (ocBtn) new MutationObserver(() => { const on = document.body.classList.contains('oc-on'); ocBtn.setAttribute('aria-pressed', String(on)); ocBtn.classList.toggle('on', on); layout(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  /** Where the floating chat goes: from the board's top to just above the dock (public/css/companion.css). */
  function layout({ quiet = false } = {}) {
    // (while the class's tool room runs, its dock: public/js/homeroom-classroom.js)
    const st = stage.getBoundingClientRect(), dock = document.getElementById('hr-roomdock') || document.getElementById('hr-dock');
    const d = dock && !dock.hidden && dock.getClientRects().length ? dock.getBoundingClientRect() : null;
    document.body.style.setProperty('--oc-float-top', `${Math.max(0, Math.round(st.top + 12))}px`);
    document.body.style.setProperty('--oc-float-bottom', `${Math.max(12, Math.round(innerHeight - (d ? d.top : st.bottom) + 12))}px`);
    if (!quiet && ctx.onLayout) ctx.onLayout();
  }
  /** The Hub on screen (the Classroom and Dashboard views keep the chat docked as before). */
  function onScreen(on) { document.body.classList.toggle('oc-float', on); if (on) layout(); }
  addEventListener('resize', () => layout());
  // (a window made narrow: the drawer would float over the board, so it shuts)
  overlayMq.addEventListener?.('change', () => { if (overlayMq.matches && S.cur) set('', { save: false }); layout(); });
  if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(stage);

  // the drawer kept for this teacher (a teacher's first time: Lessons; an aide's: none)
  // (narrow, where a drawer covers the board: none at first)
  const first = saved.get();
  set(overlayMq.matches ? '' : first === null ? (ctx.aide ? '' : 'lessons') : first, { save: false });
  /** Back to the drawer open before this one (Arrange seats' Done: the Lessons drawer again, when it was open). */
  const back = () => set(S.before && S.before !== S.cur ? S.before : '');
  return { cur: () => S.cur, set, toggle, back, body, overlay: () => overlayMq.matches, badge, layout, onScreen };
}

/**
 * The dock fits (renderDock in public/js/homeroom.js): from 820px wide, while the dock is wider than its room, one
 * more of its foldable buttons goes into More; under that it scrolls sideways inside itself.
 * draw(fold) draws it with that many folded; max: how many can fold. -> the number folded.
 */
export function fitDock(dock, draw, max) {
  let fold = 0;
  draw(fold);
  if (matchMedia('(max-width: 819px)').matches) return 0;
  const over = () => { const sc = dock.querySelector('.hr-dockscroll'); return dock.scrollWidth > dock.clientWidth + 1 || (sc && sc.scrollWidth > sc.clientWidth + 1); };
  while (fold < max && over()) draw(++fold);
  return fold;
}
