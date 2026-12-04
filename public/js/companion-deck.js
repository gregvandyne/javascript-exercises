// Slides Oomba made in the chat (services/companion-deck.js; docs/decisions.md "Chat: makeDeck (4 Dec 2026)"): the card
// shows the deck's first slides as the server drew them (views/teacher-decks.js slideHtml, from the cleaned deck, its text
// escaped there) in the teacher's slides brand, with Open the slides (the slideshow), Edit (the editor), Download as
// PowerPoint (public/js/deck-download.js makeDeck, the editor's own file) and Open in Hub (public/js/companion-assign.js:
// Show on my screen, the slideshow in the class's Hub).
import { t, esc, toast } from '/js/app.js';
import { makeDeck, saveBlob } from '/js/deck-download.js';
import { hubBtnHtml, hubMenuHtml } from '/js/companion-assign.js';

const L = (k, v) => t(`js.companion.${k}`, v);

/** The card. ic: the chat's icon helper. */
export function deckHtml(m, ic) {
  const key = `deck:${m.id}`, thumbs = m.thumbs || [], more = Math.max(0, (m.n || 0) - thumbs.length);
  return `<div class="oc-made oc-deck" data-made="deck" data-id="${esc(m.id)}">
    <h4>${ic('🖼️', 18)} <span dir="auto">${esc(m.title || '')}</span></h4>
    <p class="oc-hsub">${ic('✓', 14)} ${esc(L('made.deck', { n: m.n || 0 }))}</p>
    <ol class="oc-deck-strip" style="${esc(m.vars || '')}">${thumbs.map(h => `<li>${h}</li>`).join('')}${more ? `<li class="oc-deck-more">${esc(L('made.deckMore', { n: more }))}</li>` : ''}</ol>
    <div class="oc-acts"><a class="btn btn-sm btn-primary" href="${esc(m.href)}" data-oc-made="${esc(m.id)}">${esc(L('made.open.deck'))}</a><a class="btn btn-sm" href="${esc(m.editHref)}">${esc(L('made.deckEdit'))}</a><button class="btn btn-sm" type="button" data-oc-deck="pptx" data-api="${esc(m.pptx)}">${esc(L('made.deckPptx'))}</button>${hubBtnHtml(key)}</div>${hubMenuHtml(key, { kind: 'deck', id: m.id })}</div>`;
}

document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-oc-deck="pptx"]');
  if (!b || b.disabled) return;
  b.disabled = true;
  try { const { blob, file } = await makeDeck(b.dataset.api); saveBlob(blob, file); } catch { toast(L('made.deckFailed'), { bad: true }); } finally { b.disabled = false; }
});
