// What the Oomba chat just made (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)"): a worksheet, a
// board or an activity a build finished, kept in this browser until it is first used, so the Hub's Activities drawer
// shows it at once, first, with a yellow New tag (public/js/homeroom-use.js). The chat says so with the 'oomba:made'
// event ({ kind: 'worksheet' | 'board' | 'game', id }) for a Hub open on this page; the list is for one opened later.
// Storage can be missing or blocked (a private window): then there is simply no New tag.
const KEY = 'oomba-made';
const MAX = 20;
const DAYS = 14;

/** [{ kind, id, at }], newest last, none older than two weeks. */
export function madeList() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter(x => x && typeof x.kind === 'string' && typeof x.id === 'string' && Date.now() - (x.at || 0) < DAYS * 864e5).slice(-MAX) : [];
  } catch { return []; }
}
const write = list => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); } catch { /* no storage: no New tag */ } };
/** A build finished: remembered here, and a Hub on this page told at once. */
export function noteMade(kind, id) {
  if (!kind || !id) return;
  write([...madeList().filter(x => !(x.kind === kind && x.id === id)), { kind, id: String(id), at: Date.now() }]);
  document.dispatchEvent(new CustomEvent('oomba:made', { detail: { kind, id: String(id) } }));
}
/** It was used (picked, opened, handed out): no longer New. */
export function usedMade(kind, id) { const l = madeList(); if (l.some(x => x.kind === kind && x.id === id)) write(l.filter(x => !(x.kind === kind && x.id === id))); }
export const isMade = (kind, id) => madeList().some(x => x.kind === kind && x.id === id);
