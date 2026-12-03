// A student showing their screen to the class while they are not in an activity (docs/decisions.md "Hub share: the
// desk, the doodle pad and reading on the class screen (3 Dec 2026)"; server: services/homeroom-share.js projView,
// boardView). There is no picture then: like watching desks, the page draws what the server sent of their state, the
// same drawing on the projector (public/js/homeroom-projector.js) and on the teacher's Hub (look and their desk tile,
// public/js/homeroom-watch.js):
//   - desk: their cards (the icon, the title, Done, Next up), never the teacher's words, feedback, a due date or a link;
//   - pad: their doodle pad's strokes, on the pad's own paper;
//   - read: the page of the book they are on (its picture and first words) and "Page 3 of 12";
//   - tool: their board in a Manipulatives tool, drawn read-only by the tool's own code (manip.js readOnlyBoard);
//   - private: "{name} is on their desk" (their notebook is open over it, or their team's pad), nothing of it.
import { t, esc } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { inkLine } from '/js/board-ann.js';

const ts = (k, v) => t(`js.homeroom-shareview.${k}`, v);
const PAD = { w: 900, h: 600 };

/** The subtitle beside "{name}'s work": the place in plain words, or the book's or the tool's title. */
export function subtitle(kind, title = '') {
  if (kind === 'desk' || kind === 'private') return ts('desk');
  if (kind === 'pad') return ts('pad');
  return title || '';
}

function deskHtml(v, name) {
  const cards = Array.isArray(v.cards) ? v.cards : [];
  if (!cards.length) return `<div class="hr-svw hr-svw-msg" role="img" aria-label="${esc(ts('deskLabel', { name }))}">${iconHtml('🎒', { size: 56 })}<b>${esc(ts('empty'))}</b></div>`;
  const li = cards.map(c => `<li class="hr-svwcard${c.done ? ' done' : ''}${c.next ? ' next' : ''}">${c.done ? `<span class="hr-svwbadge done">✓ ${esc(ts('done'))}</span>` : c.next ? `<span class="hr-svwbadge next">${esc(ts('next'))}</span>` : ''}
    <span class="hr-svwico" aria-hidden="true">${iconHtml(c.icon || '🎮', { size: 40 })}</span><b dir="auto">${esc(c.title)}</b></li>`).join('');
  return `<div class="hr-svw hr-svw-desk"><ul class="plain hr-svwcards" aria-label="${esc(ts('deskLabel', { name }))}">${li}</ul></div>`;
}
const padHtml = (v, name) => `<div class="hr-svw hr-svw-pad"><svg viewBox="0 0 ${PAD.w} ${PAD.h}" role="img" aria-label="${esc(ts('padLabel', { name }))}"><rect x="1" y="1" width="${PAD.w - 2}" height="${PAD.h - 2}" rx="14" class="hd-paper"/>${(Array.isArray(v.strokes) ? v.strokes : []).map(s => inkLine(s, PAD.w, PAD.h)).join('')}</svg></div>`;
function readHtml(v, name) {
  const b = v.book || {};
  const where = b.page > 0 ? ts('page', { page: b.page, pages: b.pages }) : ts('cover');
  return `<div class="hr-svw hr-svw-read" role="img" aria-label="${esc(`${ts('readLabel', { name, title: b.title || '' })}, ${where}`)}"><img src="${esc(b.pic || b.cover || '')}" alt="" loading="lazy">
    <div class="hr-svwtext">${b.words ? `<p dir="auto">${esc(b.words)}</p>` : ''}<span class="hr-svwpage">${iconHtml('📖', { size: 20 })} ${esc(where)}</span></div></div>`;
}
/** A Manipulatives board, read-only (the tool's own drawing), scaled to its box by fit(). manip: the loaded manip.js. */
function toolHtml(v, manip) {
  const x = v.board || {};
  if (!manip) return `<div class="hr-svw hr-svw-msg">${iconHtml('🧮', { size: 56 })}</div>`;
  let st = {}; try { st = JSON.parse(x.state || '{}') || {}; } catch { st = {}; }
  const sp = x.space || { w: 600, h: 400 }, rb = manip.readOnlyBoard(x.tool, st, sp);
  if (!rb) return `<div class="hr-svw hr-svw-msg">${iconHtml('🧮', { size: 56 })}</div>`;
  const notes = rb.ann.notes.map(n => `<div class="mp-sticky" style="left:${(+n.x || 0) * 100}%;top:${(+n.y || 0) * 100}%"><p dir="auto">${esc(n.text || '')}</p></div>`).join('');
  const texts = (rb.ann.texts || []).map(y => `<div class="mp-text" style="left:${(+y.x || 0) * 100}%;top:${(+y.y || 0) * 100}%"><p dir="auto">${esc(y.text || '')}</p></div>`).join('');
  return `<div class="hr-svw hr-svw-tool"><div class="hr-mscreen hr-svwboard" data-bw="${sp.w}" data-bh="${sp.h}" style="width:${sp.w}px;height:${sp.h}px"><div class="rm-in hr-msq"><div class="mp-content mp-abs">${rb.html}</div>
    <svg class="mp-ink" viewBox="0 0 ${sp.w} ${sp.h}" aria-hidden="true">${rb.ann.strokes.map(k => inkLine(k, sp.w, sp.h)).join('')}</svg><div class="mp-notes">${notes}</div><div class="mp-texts">${texts}</div></div></div></div>`;
}
/** The view drawn: html for any box (the projector's, look's, a desk's tile). opts: { name, manip }. */
export function viewHtml(v, { name = '', manip = null } = {}) {
  if (!v) return '';
  if (v.kind === 'desk') return deskHtml(v, name);
  if (v.kind === 'pad') return padHtml(v, name);
  if (v.kind === 'read') return readHtml(v, name);
  if (v.kind === 'tool') return toolHtml(v, manip);
  return `<div class="hr-svw hr-svw-msg" role="status">${iconHtml('🎒', { size: 56 })}<b dir="auto">${esc(ts('onDesk', { name }))}</b></div>`;
}
/** A board drawn by viewHtml scaled to fit (and centred in) the box it landed in. */
export function fit(root) {
  for (const m of root.querySelectorAll('.hr-svwboard[data-bw]')) {
    const b = m.parentElement, w = +m.dataset.bw, h = +m.dataset.bh; if (!b || !b.clientWidth) continue;
    const k = Math.min(b.clientWidth / w, b.clientHeight / h);
    m.style.transform = `translate(${(b.clientWidth - w * k) / 2}px, ${(b.clientHeight - h * k) / 2}px) scale(${k})`;
  }
}
