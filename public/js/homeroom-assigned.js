// The Hub's Assigned drawer (docs/homeroom.md "The board (teacher)"; docs/decisions.md "Hub: the Assigned drawer"). The
// owner: "it should be pretty easy to spot: hey, this is what you have assigned right now. And you should be able to
// unassign it." The rail's Assigned button (with a count) opens it: everything students have from the class now, even
// with no students or nobody signed in (the list, public/js/homeroom-assigned-list.js):
//   - Hub handouts by who has them (Whole class, each group, then students), each with its icon and title, how many
//     have it, the due date, the instructions in short and progress (done, started, not started), and Take back (POST
//     /api/homeroom/:id/handouts/:clid/remove, off every desk: the class lesson is marked removed, students' work is
//     kept and comes back when the same activity is handed out again: services/lessons.js assignAgain);
//   - "Assigned in Overview": class lessons assigned from the class page, each with Remove from class (POST
//     /api/class-lessons/:id/delete, the class page's own; the work is kept and comes back if assigned again).
// Both ask first in the app's own dialog (app.js ask). The list follows the board's handouts (every hand-out and Take back
// answers with them; the board's poll and the live pulse bring the rest).
// Also here: the toast after handing out ("Handed out to Whole class · See what's assigned"), whose button opens the
// drawer, so the teacher always sees it landed, with no students or nobody signed in.
import { t, api, toast, esc, ask } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { dueLabel } from '/js/homeroom-due.js';
import { assignedList } from '/js/homeroom-assigned-list.js';

const ta = (k, v) => t(`js.homeroom.assigned.${k}`, v);
const th = (k, v) => t(`js.homeroom.${k}`, v);
const SHORT = 90;
const short = s => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > SHORT ? `${x.slice(0, SHORT - 1).trimEnd()}…` : x; };

/**
 * ctx: { D, H, api2(path), groupName(g), onBoard(r) (the board's handouts in a response: H.ho and the desks),
 * body() (the drawer's body while it is open, else null), open() (open the drawer), badge(n, label) }.
 * -> { render(), toastHanded(text) }
 */
export function assignedDrawer(ctx) {
  const { H } = ctx;
  const room = () => ({ groups: H.groups, members: H.members, students: H.students });
  const nameOf = id => (H.students.find(s => s.id === id) || {}).name || '';
  const list = () => assignedList(H.ho, room());
  function whoOf(sec) {
    if (sec.kind === 'all') return th('ho.wholeClass');
    if (sec.kind === 'group') { const g = H.groups.find(x => x.id === sec.groupId); return g ? ctx.groupName(g) : ''; }
    return sec.ids.map(nameOf).filter(Boolean).join(', ') || ta('someone');
  }
  const progressText = p => (!p ? '' : [p.done ? ta('done', { count: p.done }) : '', p.started ? ta('started', { count: p.started }) : '', p.notStarted ? ta('notStarted', { count: p.notStarted }) : ''].filter(Boolean).join(' · '));
  function rowHtml(it, who, overview) {
    const meta = [it.tool ? ta('tool') : '', it.students ? ta('students', { count: it.students }) : ta('forLater'), it.due ? dueLabel(it.due, it.dueMin) : ''].filter(Boolean).join(' · ');
    const prog = progressText(it.progress), ins = short(it.instructions);
    const label = overview ? ta('removeLabel', { title: it.title }) : ta('takeBackLabel', { title: it.title, who });
    return `<li class="hr-asrow" data-asid="${esc(it.id)}">
      <span class="hr-asico" aria-hidden="true">${iconHtml(it.icon || '🎮', { size: 26 })}</span>
      <div class="hr-asmain"><b class="hr-ast" dir="auto">${esc(it.title)}</b>
        <span class="hr-asmeta small muted">${esc(meta)}</span>
        ${ins ? `<span class="hr-asins small" dir="auto">${esc(ins)}</span>` : ''}
        ${prog ? `<span class="hr-asprog small">${esc(prog)}</span>` : ''}</div>
      <button type="button" class="btn btn-sm hr-asact" ${overview ? `data-asremove="${esc(it.id)}"` : `data-astake="${esc(it.id)}"`} data-who="${esc(who)}" data-title="${esc(it.title)}"${it.tool ? ' data-tool="1"' : ''} aria-label="${esc(label)}">${esc(overview ? ta('remove') : ta('takeBack'))}</button></li>`;
  }
  function html() {
    const L = list();
    if (!L.count) return `<div class="hr-asempty">${iconHtml('🎒', { size: 40 })}<p>${esc(ta('empty'))}</p></div>`;
    const secs = L.sections.map(sec => {
      const who = whoOf(sec), g = sec.kind === 'group' ? H.groups.find(x => x.id === sec.groupId) : null;
      return `<section class="hr-assec" aria-label="${esc(who)}"><h3 class="hr-ash">${g ? `<span class="rm-dot" style="--c:${esc(g.color)}" aria-hidden="true"></span>` : ''}<bdi>${esc(who)}</bdi> <span class="hr-asn small muted">${esc(String(sec.items.length))}</span></h3>
        <ul class="plain hr-aslist">${sec.items.map(it => rowHtml(it, who, false)).join('')}</ul></section>`;
    }).join('');
    const ov = L.overview.length ? `<section class="hr-assec hr-asov" aria-labelledby="hr-asov-h"><h3 class="hr-ash" id="hr-asov-h">${esc(ta('overview'))} <span class="hr-asn small muted">${esc(String(L.overview.length))}</span></h3>
      <p class="small muted hr-aslead">${esc(ta('overviewLead'))}</p><ul class="plain hr-aslist">${L.overview.map(it => rowHtml(it, '', true)).join('')}</ul></section>` : '';
    return `<p class="small muted hr-aslead">${esc(ta('lead'))}</p>${secs}${ov}`;
  }
  function render() {
    const n = list().count;
    ctx.badge(n, ta('count', { count: n }));
    const el = ctx.body(); if (!el) return;
    // (focus stays on the row it was in when the list is drawn again: a poll never moves the teacher)
    const f = document.activeElement && el.contains(document.activeElement) ? document.activeElement.closest('[data-asid]')?.dataset.asid : null;
    el.innerHTML = html();
    if (f) el.querySelector(`[data-asid="${CSS.escape(f)}"] .hr-asact`)?.focus();
  }
  async function takeBack(b) {
    const title = b.dataset.title, who = b.dataset.who;
    if (!(await ask({ title: ta('askTake', { title, who }), text: ta(b.dataset.tool ? 'askToolText' : 'askTakeText'), ok: ta('takeBack'), danger: true }))) return;
    b.disabled = true;
    try {
      const r = await api(ctx.api2(`handouts/${encodeURIComponent(b.dataset.astake)}/remove`), { method: 'POST', body: {} });
      ctx.onBoard(r); toast(r.toast);
    } catch (e) { b.disabled = false; toast(e.message, { bad: true }); }
  }
  async function removeClass(b) {
    if (!(await ask({ title: ta('askRemove', { title: b.dataset.title }), text: ta('askRemoveText'), ok: ta('remove'), danger: true }))) return;
    b.disabled = true;
    try {
      await api(`/api/class-lessons/${encodeURIComponent(b.dataset.asremove)}/delete`, { method: 'POST', body: {} });
      ctx.onBoard(await api(ctx.api2('handouts'), { background: true }));
      toast(ta('removed'));
    } catch (e) { b.disabled = false; toast(e.message, { bad: true }); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#hr-dr-assigned [data-astake], #hr-dr-assigned [data-asremove]'); if (!b) return;
    if (b.dataset.astake) takeBack(b); else removeClass(b);
  });

  /** "Handed out to Whole class" with See what's assigned (opens the drawer), in the toasts' place and style. */
  function toastHanded(text) {
    const box = document.getElementById('toasts'); if (!box) { toast(text); return; }
    const el = document.createElement('div'); el.className = 'toast ml-undo hr-astoast';
    const span = document.createElement('span'); span.textContent = text;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = ta('see'); b.dataset.asSee = '1';
    el.append(span, b); box.appendChild(el);
    const gone = setTimeout(() => el.remove(), 7000);
    b.addEventListener('click', () => { clearTimeout(gone); el.remove(); ctx.open(); });
  }
  return { render, toastHanded, whoOf, takeBack, removeClass };
}
