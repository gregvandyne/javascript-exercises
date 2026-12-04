// The Hub and what the Oomba chat made (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)"):
//   - Open in Hub from a build card (public/js/companion-assign.js): on this class's Hub the chat says so with the
//     'oomba:hub' event, anywhere else it comes here as ?use=<kind>:<id>:<how> (read once on load, then the address
//     forgets it, as ?live= does). kind: sheet | board | game; how: show (a worksheet on the class screen), hand (picked
//     in the yellow bar, ready for a desk or a group), keep (on My desk), start (Start with my class: a board loaded into
//     its tool's room), full (a board's own page), live (Host live); deck: show (the slideshow, in a Hub window when the
//     Hub has them: docs/decisions.md "Chat: makeDeck (4 Dec 2026)").
//   - My library in the Activities drawer shows a new build at once: the chat's 'oomba:made' (and coming back to the tab)
//     reads GET /api/homeroom/:id/library, whose markup comes from the page's own renderer, and puts what was just made
//     first with a yellow New tag, kept in this browser until it is first used (public/js/oomba-made.js).
// ctx: { classId, panel (#hr-panel), setPick(p), toolStart(p), stage(pickId), hostLive(gameId), quiet(slug), deck(id, title),
//   aide }.
import { t, api, toast, esc } from '/js/app.js';
import { madeList, usedMade } from '/js/oomba-made.js';

const tu = (k, v) => t(`js.homeroom-use.${k}`, v);
const KIND = { sheet: 'worksheet', board: 'board', game: 'game', deck: 'deck' };

export function hubUse(ctx) {
  const S = { items: null, busy: null };
  const url = `/api/homeroom/${encodeURIComponent(ctx.classId)}/library`;
  /** My library's section drawn again from the server, the new builds first with their New tag. */
  async function refresh() {
    if (S.busy) return S.busy;
    S.busy = (async () => {
      try {
        const r = await api(url, { background: true });
        S.items = r.items || [];
        const box = ctx.panel && ctx.panel.querySelector('[data-catalog]'); if (!box) return;
        const old = box.querySelector('[data-csec="library"]');
        const tmp = document.createElement('div'); tmp.innerHTML = r.html || '';
        const sec = tmp.firstElementChild;
        if (old && sec) old.replaceWith(sec);
        else if (old) old.remove();
        else if (sec) { const at = box.querySelector('[data-csec="lessons"]'); if (at) at.before(sec); else box.append(sec); }
        tag();
        // (the catalog's search, See all and Select read the new cards: public/js/homeroom-catalog.js wireCatalog)
        box.dispatchEvent(new Event('hr:catalog'));
      } catch { /* the next visit asks again */ } finally { S.busy = null; }
    })();
    return S.busy;
  }
  const itemOfLi = li => { const b = li.querySelector('[data-hritem], a, button'); const id = b && (b.dataset.hritem || ''); return (S.items || []).find(x => x.id === id) || null; };
  /** The New tags: what the chat made and is not used yet, first in My library. */
  function tag() {
    const sec = ctx.panel && ctx.panel.querySelector('[data-csec="library"]'); if (!sec || !S.items) return;
    const made = madeList();
    const ul = sec.querySelector('.hr-items');
    for (const li of [...sec.querySelectorAll('li.hr-cc')].reverse()) {
      const it = itemOfLi(li), isNew = !!it && made.some(m => m.kind === it.kind && m.id === it.ref);
      li.querySelector('.hr-newtag')?.remove();
      if (!isNew) { delete li.dataset.made; continue; }
      li.dataset.made = '1'; li.dataset.recent = '1';
      const card = li.querySelector('.hr-ccard');
      if (card) card.insertAdjacentHTML('beforeend', `<span class="hr-ctag hr-newtag">${esc(tu('new'))}</span>`);
      if (ul) ul.prepend(li);
    }
  }
  // a New card used (picked, opened, hosted): no longer New
  ctx.panel?.addEventListener('click', e => {
    const li = e.target.closest && e.target.closest('[data-csec="library"] li[data-made]'); if (!li) return;
    const it = itemOfLi(li); if (!it) return;
    usedMade(it.kind, it.ref); delete li.dataset.made; li.querySelector('.hr-newtag')?.remove();
  }, true);

  /** Open in Hub's choice, done here (then My library's New tags follow: what was used is no longer New). */
  async function use(kind, id, how) { await act(kind, id, how); tag(); }
  async function act(kind, id, how) {
    if (!S.items) await refresh();
    const find = () => (S.items || []).find(x => x.kind === KIND[kind] && x.ref === id);
    let ref = find();
    // (made or saved after the library was read: read it again, once, before saying it isn't here; a read already
    // under way may predate it, so this one waits for it and asks afresh)
    if (!ref && id) { if (S.busy) await S.busy; await refresh(); ref = find(); }
    const title = ref ? ref.title : '';
    if (kind === 'sheet') {
      if (how === 'show') { ctx.toolStart({ id: `W:${id}`, icon: '📐', title }); return; }
      if (how === 'hand') { usedMade('worksheet', id); ctx.setPick({ id: `W:${id}`, icon: '📐', title, full: `/figures/worksheets/${encodeURIComponent(id)}` }); return; }
      if (how === 'keep') { usedMade('worksheet', id); await ctx.stage(`W:${id}`); return; }
    }
    if (kind === 'board') {
      const tool = ref && ref.tool;
      if (how === 'full') { location.href = `/manipulatives#board/${encodeURIComponent(id)}`; return; }
      if (!tool) { toast(tu('notHere'), { bad: true }); return; }
      const p = { id: `B:${id}`, icon: ref.icon || '🧮', title, tool, full: `/manipulatives#board/${encodeURIComponent(id)}` };
      if (how === 'start') { ctx.toolStart(p); return; }
      if (how === 'hand') { usedMade('board', id); ctx.setPick(p); return; }
    }
    if (kind === 'deck') {
      if (how === 'show' && ctx.deck && /^[A-Za-z0-9]{6,24}$/.test(id)) { usedMade('deck', id); ctx.deck(id, title); }
      return;
    }
    if (kind === 'game') {
      if (how === 'live') { usedMade('game', id); ctx.hostLive(id); return; }
      // a quiet game (a noise meter, id: its slug) on the teacher's own screen, never handed out
      if (how === 'screen') { if (ctx.quiet && /^[a-z0-9-]{1,40}$/.test(id)) ctx.quiet(id); return; }
      // (an Oomba activity from a chat card is not in My library: its card in the drawer's catalog hands it out)
      const cat = !ref && ctx.panel ? [...ctx.panel.querySelectorAll('[data-hritem]')].find(b => b.dataset.hritem === id) : null;
      if (how === 'hand') { if (!ref && !cat) { toast(tu('notHere'), { bad: true }); return; } if (ref) usedMade('game', id); ctx.setPick({ id, icon: (ref && ref.icon) || (cat && cat.dataset.icon) || '🎮', title: title || (cat ? cat.querySelector('.hr-itemt')?.textContent || '' : '') }); return; }
    }
  }
  const valid = (kind, how) => !!KIND[kind] && /^(show|hand|keep|start|full|live|screen)$/.test(how);

  if (!ctx.aide) {
    document.addEventListener('oomba:made', () => { refresh(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    document.addEventListener('oomba:hub', e => { const d = e.detail || {}; if (d.classId === ctx.classId && valid(d.kind, d.how)) use(d.kind, String(d.id || ''), d.how); });
    // ?use=<kind>:<id>:<how> (the chat's Open in Hub from another page): once, and the address forgets it
    const sp = new URLSearchParams(location.search), u = sp.get('use');
    if (u) {
      sp.delete('use');
      try { history.replaceState(history.state, '', `${location.pathname}${sp.toString() ? `?${sp}` : ''}${location.hash}`); } catch { /* the address keeps it */ }
      const [kind, id, how] = u.split(':');
      if (valid(kind, how) && id) setTimeout(() => use(kind, id, how), 0);
    } else if (madeList().length) refresh();
  }
  return { refresh, use };
}
