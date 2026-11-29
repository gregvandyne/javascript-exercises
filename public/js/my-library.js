// My library's row actions (server/routes/game-shelf.js mlRow; docs/decisions.md "One My library (29 Nov)"). Assign,
// Unassign, Save to collection and the rest are plain data-api forms (app.js). Here: the ⋯ menu's Duplicate, Delete and
// Archive (each kind's own endpoint; Delete asks each kind's own question first), and a board's Start live (the
// Manipulatives page's own room start: POST /api/manipulatives/live, then the room). After a change the page comes
// back as it was (the address keeps the filters), with what was done in a toast.
import { api, ask, toast } from '/js/app.js';

const keepToast = msg => { try { sessionStorage.setItem('brb-toast', msg); } catch { toast(msg); } };

async function act(b) {
  const menu = b.closest('details'); if (menu) menu.open = false;
  if (b.dataset.confirm && !(await ask({ text: b.dataset.confirm, ok: b.textContent.trim(), danger: b.classList.contains('btn-danger') }))) return;
  b.disabled = true;
  try {
    await api(b.dataset.api, { method: b.dataset.method || 'POST', body: {} });
    if (b.dataset.done) keepToast(b.dataset.done);
    location.reload();
  } catch (e) { toast(e.message, { bad: true }); b.disabled = false; }
}

/** A board started live with the class: one running room per class, so when the class's room now is a Homeroom tool on
 *  the students' desks the server asks first (409 homeroomTool), as the Manipulatives page does. */
async function live(b) {
  b.disabled = true;
  const body = { classId: b.dataset.class, boardId: b.dataset.board };
  try {
    let r;
    try { r = await api('/api/manipulatives/live', { method: 'POST', body }); } catch (e) {
      if (!(e.status === 409 && e.data && e.data.code === 'homeroomTool')) throw e;
      if (!(await ask({ text: e.message, ok: b.textContent.trim(), danger: true }))) { b.disabled = false; return; }
      r = await api('/api/manipulatives/live', { method: 'POST', body: { ...body, replace: true } });
    }
    location.href = `/manipulatives#live/${encodeURIComponent(r.session.id)}`;
  } catch (e) { toast(e.message, { bad: true }); b.disabled = false; }
}

document.addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('button[data-ml-act],button[data-ml-live]');
  if (!b || b.disabled) return;
  e.preventDefault();
  if (b.matches('[data-ml-live]')) live(b); else act(b);
});
