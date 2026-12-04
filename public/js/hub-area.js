// The Teacher Area (docs/plans/hub-teacher-area.md 2.1 and 2.2, PR 3; docs/decisions.md "Hub: the Teacher Area (4 Dec
// 2026)"). The owner: "everything needs be added to the Teacher Area. There should be a tracker of what is currently
// assigned. If something is assigned to the class, it should be showing in the teacher area as a card. If a teacher
// clicks on the card, this should open directly in the hub as a screen."
//
// Only while Hub windows are on (D.hubWindows). A teacher-only panel pinned across the top of the Hub's stage, in
// screen space: it never zooms with the board. It holds a card for everything students have from the class now (the
// list: public/js/hub-area-list.js areaCards) and, last, the Ready cards: what used to be My desk (staged, not handed
// out; students never see them). A card shows who has it, when it is due, progress, how many need help and how many
// are working on it now.
//   - A tap opens it in a Hub window: a game handout or a Ready game or lesson as a preview that never saves (As a
//     student in the window); anything that has no window yet (a lesson of several steps, reading, a tool) opens its
//     menu instead.
//   - ⋯: Open, Hand out and Take off (Ready), Take back (a handout or tool), Remove from class (assigned in Overview),
//     each asking first as the Assigned drawer did (the same calls: public/js/homeroom-assigned.js).
//   - Three sizes: one row (the default), folded to its title bar, and See all (the whole list over the board, with a
//     search box past SEARCH_FROM cards). The rail's Assigned and ?drawer=assigned (or ?area=all) open See all.
//   - An aide sees the cards read-only (Open only, no Ready cards). Never on the class screen or the projector (they
//     show the board, which this panel is not part of).
import { t, toast, esc, sheet } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { dueLabel } from '/js/homeroom-due.js';
import { areaCards, searchCards, SEARCH_FROM } from '/js/hub-area-list.js';

const ta = (k, v) => t(`js.homeroom.area.${k}`, v);
const th = k => t(`js.homeroom.${k}`);
const KEY = 'hr-area-size';
const size = { get: () => { try { return localStorage.getItem(KEY) === 'fold' ? 'fold' : 'row'; } catch { return 'row'; } }, set: v => { try { localStorage.setItem(KEY, v); } catch { /* this page only */ } } };

/**
 * ctx: { H, ro (an aide: read-only), stage, groupName(g), needs(), live() (the live desks), canOpen(card) (true when a
 * tap opens it in a window), open(card), handOut(card), takeOff(card), takeBack(btn), removeClass(btn),
 * activities() (open Activities), onSize() (the panel's height changed), band() (the board's Teacher Area element: the
 * cards go inside it), focus() (zoom the board to it) }.
 * -> { render(), all(on?), el, mount() }
 */
export function teacherArea(ctx) {
  const { H } = ctx;
  const el = document.createElement('section');
  el.className = 'ha'; el.id = 'hr-area-panel';
  el.setAttribute('aria-labelledby', 'ha-h');
  // On the board (ctx.band: the yellow Teacher Area itself; docs/decisions.md "Hub: the Teacher Area's cards on the
  // board (4 Dec 2026)"): the cards are part of the board, zoom with it and show where the board shows; no fold, and
  // See all zooms the board to them (ctx.focus). Otherwise the panel across the top of the stage.
  const band = typeof ctx.band === 'function';
  if (band) el.classList.add('ha-band');
  else { ctx.stage.prepend(el); ctx.stage.classList.add('ha-on'); }
  /** (on the board) put the panel back in the Teacher Area after the board was drawn again */
  function mount() { if (!band) return; const host = ctx.band(); if (host && el.parentNode !== host) host.appendChild(el); }
  const S = { size: band ? 'row' : size.get(), all: false, q: '' };

  const room = () => ({ groups: H.groups, members: H.members, students: H.students });
  const nameOf = id => (H.students.find(s => s.id === id) || {}).name || '';
  const cards = () => areaCards(H.ho, room(), { needs: (ctx.needs() || {}).items || [], live: ctx.live() || {}, staged: ctx.ro ? [] : H.staged });

  function whoHtml(c) {
    if (!c.who) return `<span class="ha-who ha-ready">${esc(ta('ready'))}</span>`;
    if (c.who.kind === 'all') return `<span class="ha-who">${esc(th('ho.wholeClass'))}</span>`;
    if (c.who.kind === 'group') {
      const g = H.groups.find(x => x.id === c.who.groupId);
      return g ? `<span class="ha-who"><span class="rm-dot" style="--c:${esc(g.color)}" aria-hidden="true"></span><bdi>${esc(ctx.groupName(g))}</bdi></span>` : '';
    }
    const names = c.who.ids.map(nameOf).filter(Boolean);
    return `<span class="ha-who" title="${esc(names.join(', '))}">${esc(names.length === 1 ? names[0] : ta('someStudents', { count: c.who.ids.length }))}</span>`;
  }
  function progHtml(c) {
    const p = c.progress; if (!p) return '';
    const n = p.done + p.started + p.notStarted; if (!n) return '';
    const words = [p.done ? ta('done', { count: p.done }) : '', p.started ? ta('started', { count: p.started }) : '', p.notStarted ? ta('notStarted', { count: p.notStarted }) : ''].filter(Boolean).join(' · ');
    const seg = (k, v) => (v ? `<span class="ha-seg ha-${k}" style="flex:${v}"></span>` : '');
    return `<span class="ha-bar" aria-hidden="true">${seg('done', p.done)}${seg('started', p.started)}${seg('not', p.notStarted)}</span><span class="ha-prog">${esc(words)}</span>`;
  }
  /** What the card says about it: the state's own words first, then who and when. */
  function flagsHtml(c) {
    const f = [];
    if (c.working) f.push(`<span class="ha-flag ha-live"><span class="ha-livedot" aria-hidden="true"></span>${esc(ta('working', { count: c.working }))}</span>`);
    if (c.needs) f.push(`<span class="ha-flag ha-needs">${esc(ta('needs', { count: c.needs }))}</span>`);
    if (c.state === 'done') f.push(`<span class="ha-flag ha-alldone">${esc(ta('allDone'))}</span>`);
    if (c.state === 'late') f.push(`<span class="ha-flag ha-late">${esc(ta('late'))}</span>`);
    return f.join('');
  }
  function labelOf(c) {
    const who = c.who ? (c.who.kind === 'all' ? th('ho.wholeClass') : c.who.kind === 'group' ? (H.groups.find(x => x.id === c.who.groupId) ? ctx.groupName(H.groups.find(x => x.id === c.who.groupId)) : '') : c.who.ids.map(nameOf).filter(Boolean).join(', ')) : ta('ready');
    return [c.title, who, c.due ? dueLabel(c.due, c.dueMin) : '', c.working ? ta('working', { count: c.working }) : '', c.needs ? ta('needs', { count: c.needs }) : '',
      c.state === 'done' ? ta('allDone') : c.state === 'late' ? ta('late') : ''].filter(Boolean).join(', ');
  }
  function cardHtml(c) {
    const kind = c.kind === 'tool' || c.tool ? ta('kindTool') : c.kind === 'class' ? ta('kindClass') : c.lesson ? ta('kindLesson') : ta('kindActivity');
    const meta = [kind, c.due ? dueLabel(c.due, c.dueMin) : ''].filter(Boolean).join(' · ');
    return `<li class="ha-card st-${c.state}" data-hakey="${esc(c.key)}">
      <button type="button" class="ha-open" data-haopen="${esc(c.key)}" aria-label="${esc(labelOf(c))}">
        <span class="ha-ico" aria-hidden="true">${iconHtml(c.icon || '🎮', { size: 28 })}</span>
        <span class="ha-main"><b class="ha-t" dir="auto">${esc(c.title)}</b>
          <span class="ha-line">${whoHtml(c)}<span class="ha-meta">${esc(meta)}</span></span>
          ${progHtml(c)}<span class="ha-flags">${flagsHtml(c)}</span></span></button>
      <button type="button" class="ha-more" data-hamore="${esc(c.key)}" aria-label="${esc(ta('moreFor', { title: c.title }))}"><span aria-hidden="true">⋯</span></button></li>`;
  }
  function emptyHtml() {
    return `<div class="ha-empty"><span>${esc(ta(H.students.length ? 'empty' : 'emptyNoStudents'))}</span>${ctx.ro ? '' : `<button type="button" class="btn btn-sm hr-chunk" data-haact="activities">${esc(ta('activities'))}</button>`}</div>`;
  }
  function render() {
    const all = cards(), assigned = all.filter(c => c.kind !== 'ready').length;
    const shown = S.all && S.q ? searchCards(all, S.q) : all;
    const focusKey = document.activeElement && el.contains(document.activeElement) ? (document.activeElement.closest('[data-hakey]')?.dataset.hakey || '') : '';
    const focusSel = focusKey && document.activeElement.classList.contains('ha-more') ? '.ha-more' : '.ha-open';
    const searchFocused = document.activeElement && document.activeElement.id === 'ha-search';
    el.classList.toggle('ha-fold', S.size === 'fold' && !S.all);
    el.classList.toggle('ha-all', S.all);
    ctx.stage.classList.toggle('ha-allon', S.all);
    el.innerHTML = band ? `<div class="ha-head"><h2 class="sr-only" id="ha-h">${esc(ta('title'))}</h2><span class="ha-n" aria-label="${esc(ta('count', { count: assigned }))}">${esc(String(assigned))}</span><span class="ha-bandt">${esc(ta('count', { count: assigned }))}</span></div>
      ${all.length ? `<ul class="plain ha-cards" id="ha-cards" role="list">${all.map(cardHtml).join('')}</ul>` : emptyHtml()}` : `<div class="ha-head">
        <button type="button" class="ha-tog" data-haact="fold" aria-expanded="${String(S.size !== 'fold' || S.all)}" aria-controls="ha-cards" aria-label="${esc(ta(S.size === 'fold' && !S.all ? 'unfold' : 'fold'))}"><span aria-hidden="true">${S.size === 'fold' && !S.all ? '▸' : '▾'}</span></button>
        <h2 class="ha-h" id="ha-h">${esc(ta('title'))}</h2><span class="ha-n" aria-label="${esc(ta('count', { count: assigned }))}">${esc(String(assigned))}</span>
        ${S.all && all.length > SEARCH_FROM ? `<input type="search" class="input ha-search" id="ha-search" value="${esc(S.q)}" placeholder="${esc(ta('search'))}" aria-label="${esc(ta('search'))}">` : ''}
        <span class="ha-sp"></span>
        ${all.length ? `<button type="button" class="btn btn-sm hr-chunk ha-allb" data-haact="all" aria-pressed="${String(S.all)}">${esc(S.all ? ta('close') : ta('seeAll', { count: all.length }))}</button>` : ''}</div>
      ${all.length ? `<ul class="plain ha-cards" id="ha-cards" role="list">${shown.map(cardHtml).join('')}</ul>${S.all && !shown.length ? `<p class="small muted ha-none">${esc(ta('noMatch'))}</p>` : ''}` : emptyHtml()}`;
    if (focusKey) el.querySelector(`[data-hakey="${CSS.escape(focusKey)}"] ${focusSel}`)?.focus({ preventScroll: true });
    if (searchFocused) { const s = el.querySelector('#ha-search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
    if (!band && ctx.onSize) ctx.onSize(el.offsetHeight);
  }
  const byKey = key => cards().find(c => c.key === key) || null;

  /** See all: the whole list over the board (the rail's Assigned), or back to one row. */
  function all(on = !S.all) {
    if (band) { if (on !== false && ctx.focus) ctx.focus(); return; }
    if (on === S.all) return;
    S.all = on; if (!on) S.q = '';
    render();
    if (on) (el.querySelector('#ha-search') || el.querySelector('.ha-open') || el.querySelector('[data-haact="all"]'))?.focus({ preventScroll: true });
  }

  function menu(c) {
    const btn = (act, ico, label, extra = '') => `<button type="button" class="btn hr-chunk${act === 'take' || act === 'remove' ? ' danger' : ''}" data-hamenu="${act}" ${extra}>${iconHtml(ico, { size: 18 })} ${esc(label)}</button>`;
    const acts = [];
    if (ctx.canOpen(c)) acts.push(btn('open', '🪟', ta('open')));
    if (!ctx.ro) {
      if (c.kind === 'ready') {
        const x = (H.staged || []).find(s => s.id === c.id);
        if (x && !(x.tool && !x.manip)) acts.push(btn('give', '🎒', ta('handOut')));
        acts.push(btn('off', '↩️', ta('takeOff')));
      } else if (c.kind === 'class') {
        acts.push(btn('remove', '🗑️', ta('remove'), `data-asremove="${esc(c.id)}" data-title="${esc(c.title)}"`));
      } else {
        const who = c.who && c.who.kind === 'all' ? th('ho.wholeClass') : labelOf(c).split(', ')[1] || '';
        acts.push(btn('take', '↩️', ta('takeBack'), `data-astake="${esc(c.id)}" data-title="${esc(c.title)}" data-who="${esc(who)}"${c.kind === 'tool' ? ' data-tool="1"' : ''}`));
      }
    }
    const lead = c.kind === 'ready' ? ta('readyLead') : c.kind === 'class' ? ta('classLead') : !ctx.canOpen(c) ? ta('noWindow') : '';
    const sh = sheet({ title: `${c.icon || ''} ${c.title}`, content: `<div class="ha-menu">${lead ? `<p class="small muted">${esc(lead)}</p>` : ''}<div class="ha-menuacts">${acts.join('') || `<p class="small muted">${esc(ta('nothing'))}</p>`}</div></div>` });
    sh.el.querySelector('.ha-menu').addEventListener('click', e => {
      const b = e.target.closest('[data-hamenu]'); if (!b) return;
      const a = b.dataset.hamenu;
      if (a === 'take') { ctx.takeBack(b).then(() => sh.close()); return; }
      if (a === 'remove') { ctx.removeClass(b).then(() => sh.close()); return; }
      sh.close();
      if (a === 'open') ctx.open(c);
      else if (a === 'give') { all(false); ctx.handOut(c); }
      else if (a === 'off') ctx.takeOff(c);
    });
  }

  el.addEventListener('click', e => {
    const a = e.target.closest('[data-haact]');
    if (a) {
      if (a.dataset.haact === 'fold') { if (S.all) { all(false); return; } S.size = S.size === 'fold' ? 'row' : 'fold'; size.set(S.size); render(); el.querySelector('.ha-tog')?.focus(); return; }
      if (a.dataset.haact === 'all') { all(); return; }
      if (a.dataset.haact === 'activities') { all(false); ctx.activities(); return; }
    }
    const m = e.target.closest('[data-hamore]');
    if (m) { const c = byKey(m.dataset.hamore); if (c) menu(c); return; }
    const o = e.target.closest('[data-haopen]');
    if (o) {
      const c = byKey(o.dataset.haopen); if (!c) return;
      if (ctx.canOpen(c)) { if (S.all) all(false); ctx.open(c); } else menu(c);
    }
  });
  el.addEventListener('input', e => { if (e.target.id === 'ha-search') { S.q = e.target.value; render(); } });
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.all) { e.stopPropagation(); all(false); el.querySelector('[data-haact="all"]')?.focus(); }
  });
  // (the board's own pointer handling never sees a press on the panel)
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  if (!band && typeof ResizeObserver === 'function') new ResizeObserver(() => ctx.onSize && ctx.onSize(el.offsetHeight)).observe(el);

  mount();
  render();
  return { render, all, el, mount, isAll: () => S.all, toast };
}
