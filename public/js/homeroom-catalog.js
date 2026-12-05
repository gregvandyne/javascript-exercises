// The left panel's catalog, Find activities (docs/decisions.md "Homeroom: live games inside Homeroom, a simpler Find
// lessons" and "Hub: the Lessons drawer is search only"; server: routes/homeroom.js catalogHtml). One search box and
// Select; no filter chips and no grade menu. With nothing searched the cards sit in parts under plain headers, each
// showing its first few (See all shows the rest); a search shows one grid of what fits, without the group headers (a
// tool's practice keeps its header, so a tool's tasks are found by tool, then task). The search matches a card's title
// and also its kind, subject and grades ("math grade 3", "live", "tools", "my", "lesson plan"; every word must fit).
// What was handed out lately comes first in its group (this browser's own list) and a search for "recent" finds it. On a phone the panel is a strip along the bottom, so its "Find lessons" opens the same
// catalog in a sheet; tapping a card there picks it (the yellow bar then says where to tap) and closes the sheet.
// Select (public/js/homeroom-multi.js) picks several cards at once: a bar under them says how many, and Hand out.
// My library (server: services/homeroom-library.js) sits above Lessons and lesson plans: the teacher's own games,
// activities ('A:<set>') and lesson plans ('P:<lesson>') that hand out, newest first, filtered like every other card.
import { t, esc, sheet } from '/js/app.js';

const tc = (k, v) => t(`js.homeroom-catalog.${k}`, v);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const FIRST = 4;
const RECENT_KEY = 'hr:recent', RECENT_MAX = 8;

/** This browser's recently handed out cards (ids, newest first). */
export function recentIds() { try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, RECENT_MAX) : []; } catch { return []; } }
/** A card was handed out (or put on My desk): it comes first next time. */
export function noteRecent(ids) {
  const list = [...new Set([...[].concat(ids).filter(Boolean), ...recentIds()])].slice(0, RECENT_MAX);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* private mode: no Recent */ }
}

/**
 * The search's words (docs/decisions.md "Hub: the Lessons drawer is search only"): what was typed, split into words that
 * must all fit (AND). A grade said any usual way ("grade 3", "gr 3", "g3", "3rd", "3rd grade", "grade k", "kindergarten",
 * the page's own "Grade {n}", or a bare 3) is one word with its grade, g (K is 0). -> [{ w, g }]
 */
export function parseQuery(text, { gradeTpl = '', gradeK = '' } = {}) {
  let s = ` ${norm(text)} `;
  const out = [];
  const take = (re, g) => { s = s.replace(re, (m, ...a) => { const n = g(a[0]); if (n === null) return m; out.push({ w: m.trim(), g: n }); return ' '; }); };
  const num = x => (x === 'k' ? 0 : Number(x) <= 12 ? Number(x) : null);
  take(/(?<![\p{L}\p{N}])(?:grades?|gr|g)\s*\.?\s*(k|\d{1,2})(?![\p{L}\p{N}])/gu, num);
  take(/(?<![\p{L}\p{N}])(\d{1,2})(?:st|nd|rd|th)(?:\s*grade)?(?![\p{L}\p{N}])/gu, num);
  take(/(?<![\p{L}\p{N}])(kindergarten|kinder)(?![\p{L}\p{N}])/gu, () => 0);
  const tpl = norm(gradeTpl);
  if (tpl.includes('{n}')) {
    const [pre, post] = tpl.split('{n}').map(x => x.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*'));
    if (pre || post) take(new RegExp(`${pre}${pre ? '\\s*' : ''}(k|\\d{1,2})${post ? '\\s*' : ''}${post}`, 'gu'), num);
  }
  const k = norm(gradeK); if (k.length > 2) take(new RegExp(`(${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gu'), () => 0);
  for (const w of s.split(/\s+/).filter(Boolean)) out.push({ w, g: /^\d{1,2}$/.test(w) ? num(w) : null });
  return out;
}
/** Does one search word fit this text (and these grades)? A short Latin word (1 or 2 letters) starts a word of the
 *  text ("my" is My activities, not "dummy"); a longer one, or one in another script, may sit anywhere in it. */
export function wordFits(text, { w, g }, gf = null, gt = null) {
  if (g !== null && g !== undefined && gf !== null && gf <= g && g <= gt) return true;
  if (/^[a-z0-9]{1,2}$/.test(w)) return new RegExp(`(?:^|[^\\p{L}\\p{N}])${w}`, 'u').test(text);
  // a plural finds the singular too ("molecules" finds Molecule Workshop, "springs" Spring Street)
  return text.includes(w) || (/^\p{L}{4,}s$/u.test(w) && (text.includes(w.slice(0, -1)) || (w.endsWith('es') && text.includes(w.slice(0, -2)))));
}

/** Wire one catalog (the panel's, or the sheet's copy). -> { apply() } */
export function wireCatalog(root, { onPick = null, onSelect = null } = {}) {
  const box = root.querySelector('[data-catalog]') || root; if (!box || !box.matches('[data-catalog]')) return null;
  const q = box.querySelector('[data-cq]');
  let kw = {}; try { kw = JSON.parse(box.dataset.ckw || '{}'); } catch { /* no kind words: titles only */ }
  const open = new Set();
  // recently handed out first, in each group (and a search for "recent" finds them)
  const rec = recentIds();
  for (const ul of box.querySelectorAll('.hr-cgroup .hr-items')) {
    const lis = [...ul.children].filter(li => li.matches('.hr-cc'));
    const seen = lis.filter(li => rec.includes(li.querySelector('[data-hritem]')?.dataset.hritem)).sort((a, b) => rec.indexOf(a.querySelector('[data-hritem]').dataset.hritem) - rec.indexOf(b.querySelector('[data-hritem]').dataset.hritem));
    for (const li of seen.reverse()) { li.dataset.recent = '1'; ul.prepend(li); }
  }
  // a card's words: its own (title and more) and those of its kind, subject and Recent
  const texts = new WeakMap();
  const textOf = li => {
    let x = texts.get(li); if (x !== undefined) return x;
    const k = li.dataset.k, lk = li.dataset.lk;
    const kind = k === 'lib' ? (kw.lib || {})[lk] || kw.mine : k === 'build' ? kw.mine : kw[k];
    x = norm([li.dataset.q || li.textContent, kind, li.dataset.subject && kw.subj ? kw.subj[li.dataset.subject] : '', li.dataset.recent ? kw.recent : ''].filter(Boolean).join(' '));
    texts.set(li, x); return x;
  };
  const fits = (li, words) => {
    const text = textOf(li), gf = li.dataset.gf === undefined ? null : Number(li.dataset.gf), gt = li.dataset.gt === undefined ? null : Number(li.dataset.gt);
    return words.every(w => wordFits(text, w, gf, gt));
  };
  function apply() {
    const words = parseQuery(q && q.value, { gradeTpl: box.dataset.cgrade, gradeK: box.dataset.cgradek });
    const busy = words.length > 0;
    box.classList.toggle('hr-cbusy', busy);
    let n = 0;
    const ids = new Set();
    for (const grp of box.querySelectorAll('.hr-cgroup')) {
      let shown = 0;
      for (const li of grp.querySelectorAll('.hr-items > li.hr-cc')) {
        // (each card once: an activity in a folder and in Favorites shows the first time only)
        const id = li.querySelector('[data-hritem]')?.dataset.hritem;
        const on = (!busy || fits(li, words)) && !(id && ids.has(id));
        if (on && id) ids.add(id);
        li.hidden = !on;
        if (on) { shown++; n++; }
      }
      grp.hidden = !shown && !(grp.matches('[data-plans]') && !busy);
      const c = grp.querySelector('[data-ccount]'); if (c) c.textContent = shown ? String(shown) : '';
    }
    const build = box.querySelector('.hr-cbuild'); if (build) build.hidden = busy && !fits(build, words);
    // With nothing searched, each part (Activities, Live activities, Teaching tools, My activities and lesson plans) is
    // one grid showing its first few, the recently handed out first; See all shows the rest. A part with nothing in it goes.
    for (const sec of box.querySelectorAll('.hr-csec')) {
      let lis = [...sec.querySelectorAll('.hr-items > li.hr-cc:not([hidden])')].filter(li => !li.matches('.hr-cbuildplan, .hr-cbuild'));
      const more = sec.querySelector(':scope > [data-cseeall]'), isOpen = open.has(sec.dataset.csec);
      if (!busy) {
        // (practice tasks are found by tool, then task: a search; with nothing searched only the tools)
        for (const li of lis.filter(x => x.dataset.k === 'task' && !x.dataset.recent)) li.hidden = true;
        lis = lis.filter(x => !x.hidden);
        const first = [...lis.filter(li => li.dataset.recent), ...lis.filter(li => !li.dataset.recent)];
        first.forEach((li, i) => { li.hidden = !isOpen && i >= FIRST; });
      }
      const ends = sec.querySelector('.hr-cbuildplan:not([hidden]), .hr-cbuild:not([hidden])');
      sec.hidden = !lis.length && !(sec.dataset.csec === 'lessons' && (!busy || ends));
      if (more) { more.hidden = busy || lis.length <= FIRST; more.textContent = isOpen ? more.dataset.fewer : (more.dataset.all || '').replace('{n}', lis.length); more.setAttribute('aria-expanded', String(isOpen)); }
    }
    // (in the panel the search covers Reading and Class flow too, the lists under the catalog)
    if (!onPick) {
      for (const ul of root.querySelectorAll(':scope > .hr-items, :scope > .hr-readmore')) {
        let any = false;
        for (const li of ul.children) { const text = norm(li.textContent), on = !busy || words.every(w => wordFits(text, w)); li.hidden = !on; if (on) { any = true; n++; } }
        ul.hidden = !any;
      }
      for (const h of root.querySelectorAll(':scope > .hr-cap')) {
        let el = h.nextElementSibling, lists = false, any = false;
        while (el && !el.matches('.hr-cap')) { if (el.matches('.hr-items, .hr-readmore')) { lists = true; if (!el.hidden) any = true; } else if (!el.matches('[data-catalog]')) any = true; el = el.nextElementSibling; }
        if (lists) h.hidden = busy && !any;
      }
    }
    const none = box.querySelector('[data-cnone]'); if (none) none.hidden = !busy || n > 0;
    const st = box.querySelector('[data-cstatus]'); if (st && busy) st.textContent = (n === 1 ? st.dataset.one : st.dataset.many || '').replace('{n}', n);
    if (onSelect) onSelect.refresh(box);
  }
  // (in the panel: the search box goes to the top as one types, so what it finds shows under it)
  const lift = () => { if (!onPick) { const f = box.querySelector('.hr-cfind'), p = f && f.closest('.hr-panel'); if (p) p.scrollTop += f.getBoundingClientRect().top - p.getBoundingClientRect().top - 8; } };
  if (q) q.addEventListener('input', () => { apply(); lift(); });
  box.addEventListener('hr:catalog', apply);
  box.addEventListener('click', e => {
    const all = e.target.closest('[data-cseeall]');
    if (all) { const k = all.closest('.hr-csec').dataset.csec; if (open.has(k)) open.delete(k); else open.add(k); apply(); return; }
    if (e.target.closest('[data-cselect]') && onSelect) { onSelect.toggle(box); return; }
    if (onSelect && onSelect.on() && e.target.closest('[data-hritem]')) { e.preventDefault(); e.stopPropagation(); onSelect.tap(e.target.closest('[data-hritem]'), box); return; }
    if (onPick && e.target.closest('[data-hritem]')) onPick(e.target.closest('[data-hritem]'));
  }, true);
  apply();
  return { apply };
}

/**
 * The phone's catalog: the panel's catalog in a sheet. pick(button): the panel's own pick; other(event): a tap on
 * anything else that acts (Build a lesson plan, a lesson plan's ⋯, a live game), handled as on the panel.
 */
export function catalogSheet(pick, { other = null, select = null } = {}) {
  const src = document.querySelector('#hr-panel [data-catalog]'); if (!src) return null;
  const copy = src.cloneNode(true);
  for (const el of copy.querySelectorAll('[id]')) { el.id = `${el.id}-s`; }
  for (const l of copy.querySelectorAll('label[for]')) l.htmlFor = `${l.htmlFor}-s`;
  // (in the sheet every card is there to be found: the panel's own filters do not carry over)
  for (const el of copy.querySelectorAll('[hidden]')) if (!el.matches('[data-cnone], [data-cseeall], [data-cselbar], [data-ctotal]')) el.hidden = false;
  for (const el of copy.querySelectorAll('[data-recent]')) delete el.dataset.recent;
  const qq = copy.querySelector('[data-cq]'); if (qq) qq.value = '';
  const sh = sheet({ title: `🔎 ${tc('title')}`, content: `<div class="hr-csheet"><p class="small muted">${esc(tc('lead'))}</p></div>` });
  sh.el.classList.add('hr-csheetwrap');
  const host = sh.el.querySelector('.hr-csheet'); host.appendChild(copy);
  if (select) select.reset(copy);
  wireCatalog(host, { onPick: b => { sh.close(); pick(b); }, onSelect: select });
  if (other) host.addEventListener('click', e => { if (e.target.closest('[data-hritem], [data-cseeall], [data-cselect], [data-cselbar]')) return; if (other(e, () => sh.close())) e.preventDefault(); });
  requestAnimationFrame(() => copy.querySelector('[data-cq]')?.focus());
  return sh;
}
