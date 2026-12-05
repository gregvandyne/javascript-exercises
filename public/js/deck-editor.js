// A teacher deck's editor (routes/teacher-decks.js GET /decks/:id/edit; docs/decisions.md "Teacher decks (4 Dec 2026)").
// The slides down the side (each drawn by the server, as the slideshow and the PowerPoint file draw it), the chosen
// slide large, and its fields under it: the fields its layout has (services/deck-format.js LAYOUTS), each with its
// limit. Every change saves after a moment (POST /api/decks/:id); the server checks the deck, draws the slides again
// and lists what is still wrong (too long, empty, too many), which shows above the slides and on the slide's number.
// Work in progress always saves. Nothing here goes to an AI.
import { api, ask, t } from '/js/app.js';

const D = JSON.parse(document.getElementById('deck-data').textContent);
const deck = D.deck;
const $ = id => document.getElementById(id);
const tw = (k, v) => t(`js.deck-editor.${k}`, v);
const LAY = Object.fromEntries(D.layouts.map(l => [l.id, l]));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let cur = 0, problems = [], timer = 0, saving = null, again = false, dirty = false;

// ---------------------------------------------------------------- drawing
function rail() {
  const bad = new Set(problems.map(p => p.slide));
  // (the slide is drawn beside its button, not in it: a button holds only words; the button covers the whole row)
  $('tde-thumbs').innerHTML = deck.slides.map((s, i) => `<li class="tde-thumb${bad.has(i + 1) ? ' tde-bad' : ''}"${i === cur ? ' aria-current="true"' : ''}><button type="button" class="tde-pick" data-i="${i}"${i === cur ? ' aria-current="true"' : ''}
    aria-label="${esc(tw('goTo', { n: i + 1, layout: (LAY[s.layout] || {}).name || '' }))}${bad.has(i + 1) ? esc(` (${tw('hasProblem')})`) : ''}"><span class="tde-n">${i + 1}</span></button><div class="tde-mini" aria-hidden="true" inert>${D.thumbs[i] || ''}</div></li>`).join('');
}
function preview() { $('tde-preview').innerHTML = D.thumbs[cur] || ''; }
function problemsBox() {
  const box = $('tde-problems');
  box.hidden = !problems.length;
  box.textContent = problems.map(p => p.text).join(' ');
}
const count = (n, max) => `<span class="tde-count${n > max ? ' over' : ''}" aria-hidden="true">${n}/${max}</span>`;
function form() {
  const s = deck.slides[cur], L = LAY[s.layout];
  $('tde-layout').value = s.layout;
  const id = k => `tdf-${k}`;
  const parts = [];
  for (const f of L.fields) {
    const v = s[f.k] || '', long = f.max > 120;
    parts.push(`<div class="field"><label for="${id(f.k)}">${esc(D.words[f.k])}</label>${long
      ? `<textarea class="input" id="${id(f.k)}" data-f="${f.k}" rows="3" maxlength="${f.max}">${esc(v)}</textarea>`
      : `<input class="input" id="${id(f.k)}" data-f="${f.k}" maxlength="${f.max}" value="${esc(v)}" autocomplete="off">`}${count(v.length, f.max)}</div>`);
  }
  for (const f of L.lists) {
    const v = (s[f.k] || []).join('\n');
    parts.push(`<div class="field"><label for="${id(f.k)}">${esc(D.words[f.k])}</label><textarea class="input" id="${id(f.k)}" data-l="${f.k}" rows="${Math.max(3, f.max)}" aria-describedby="${id(f.k)}-h">${esc(v)}</textarea>
      <span class="hint" id="${id(f.k)}-h">${esc(D.hint.list)} ${esc(tw('upTo', { max: f.max, each: f.each }))}</span></div>`);
  }
  if (L.words) {
    const ws = s.words || [];
    const rows = Array.from({ length: L.words.max }, (_, i) => `<input class="input" data-w="${i}" data-wk="word" maxlength="${L.words.word}" value="${esc((ws[i] || {}).word)}" aria-label="${esc(`${D.words.word} ${i + 1}`)}" autocomplete="off">
      <input class="input" data-w="${i}" data-wk="means" maxlength="${L.words.means}" value="${esc((ws[i] || {}).means)}" aria-label="${esc(`${D.words.means} ${i + 1}`)}" autocomplete="off">`).join('');
    parts.push(`<fieldset class="field"><legend>${esc(D.words.words)}</legend><div class="tde-words"><b>${esc(D.words.word)}</b><b>${esc(D.words.means)}</b>${rows}</div></fieldset>`);
  }
  if (s.layout === 'diagram') {
    const kind = s.diagram && s.diagram.type;
    parts.push(`<div class="field"><label for="${id('dk')}">${esc(D.words.diagramKind)}</label><select class="input" id="${id('dk')}" data-dk>${D.diagrams.map(d => `<option value="${d.k}"${d.k === kind ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <details class="field"><summary>${esc(D.words.diagramData)}</summary><textarea class="input" id="${id('dd')}" data-dd rows="8" dir="ltr" spellcheck="false" aria-describedby="${id('dd')}-h">${esc(JSON.stringify(s.diagram || {}, null, 1))}</textarea>
      <span class="hint" id="${id('dd')}-h">${esc(D.hint.diagramData)}</span><span class="err" id="${id('dd')}-err" aria-live="polite"></span></details>`);
  }
  parts.push(`<div class="field"><label for="${id('notes')}">${esc(D.words.notes)}</label><textarea class="input" id="${id('notes')}" data-f="notes" rows="3" maxlength="${D.maxNotes}" aria-describedby="${id('notes')}-h">${esc(s.notes || '')}</textarea>
    <span class="hint" id="${id('notes')}-h">${esc(D.hint.notes)}</span></div>`);
  $('tde-form').innerHTML = parts.join('');
}
function all() { rail(); preview(); form(); problemsBox(); tools(); }
function tools() {
  document.querySelector('[data-move="-1"]').disabled = cur === 0;
  document.querySelector('[data-move="1"]').disabled = cur === deck.slides.length - 1;
  $('tde-del').disabled = deck.slides.length < 2;
  $('tde-dup').disabled = deck.slides.length >= D.maxSlides;
  for (const b of document.querySelectorAll('#tde-add [data-layout]')) b.disabled = deck.slides.length >= D.maxSlides;
}

// ---------------------------------------------------------------- saving
function say(k) { $('tde-save').textContent = k ? tw(k) : ''; }
function later() { dirty = true; say('editing'); clearTimeout(timer); timer = setTimeout(save, 600); }
async function save() {
  clearTimeout(timer); timer = 0;
  if (saving) { again = true; return; }
  dirty = false; say('saving');
  saving = api(`/api/decks/${encodeURIComponent(D.id)}`, { method: 'POST', body: { deck }, background: true })
    .then(r => {
      D.thumbs = r.thumbs; problems = r.problems || [];
      rail(); preview(); problemsBox();
      say('saved');
      if (r.title !== undefined) document.title = document.title.replace(/^[^·]*/, `${r.title || deck.title} `);
    })
    .catch(e => { dirty = true; $('tde-save').textContent = e && e.message ? e.message : tw('notSaved'); })
    .finally(() => { saving = null; if (again) { again = false; save(); } });
}
// Leaving with a change not saved yet: save it now, and let the browser ask (the save usually lands first).
addEventListener('beforeunload', e => { if (dirty || saving) { if (dirty) save(); e.preventDefault(); } });

// ---------------------------------------------------------------- editing
$('tde-title').addEventListener('input', e => { deck.title = e.target.value; later(); });
$('tde-form').addEventListener('input', e => {
  const el = e.target, s = deck.slides[cur];
  if (el.dataset.f) { s[el.dataset.f] = el.value; const c = el.parentElement.querySelector('.tde-count'); if (c) { const max = +el.maxLength; c.textContent = `${el.value.length}/${max}`; c.classList.toggle('over', el.value.length > max); } }
  else if (el.dataset.l) s[el.dataset.l] = el.value.split('\n').map(x => x.trim()).filter(Boolean);
  else if (el.dataset.w) {
    const ws = [...document.querySelectorAll('[data-w][data-wk="word"]')].map((w, i) => ({ word: w.value, means: document.querySelector(`[data-w="${i}"][data-wk="means"]`).value }));
    s.words = ws.filter(w => w.word.trim() || w.means.trim());
  } else if (el.dataset.dd !== undefined) {
    const err = $('tdf-dd-err');
    try { s.diagram = JSON.parse(el.value); err.textContent = ''; } catch { err.textContent = tw('badJson'); return; }
  } else return;
  later();
});
$('tde-form').addEventListener('change', e => {
  if (e.target.dataset.dk === undefined) return;
  const d = D.diagrams.find(x => x.k === e.target.value);
  deck.slides[cur].diagram = JSON.parse(JSON.stringify(d.example));
  form(); save();
});
$('tde-thumbs').addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('.tde-pick'); if (!b) return;
  cur = +b.dataset.i; all();
  document.querySelector(`.tde-pick[data-i="${cur}"]`)?.focus();
});
$('tde-layout').addEventListener('change', e => {
  const s = deck.slides[cur], to = JSON.parse(JSON.stringify(D.blanks[e.target.value]));
  // the title and the speaker notes come along; words in the other places do not fit the new layout
  if ('title' in to && s.title) to.title = s.title.slice(0, (LAY[to.layout].fields.find(f => f.k === 'title') || { max: 90 }).max);
  to.notes = s.notes || '';
  deck.slides[cur] = to; D.thumbs[cur] = ''; all(); save();
});
document.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', () => {
  const to = cur + +b.dataset.move; if (to < 0 || to >= deck.slides.length) return;
  [deck.slides[cur], deck.slides[to]] = [deck.slides[to], deck.slides[cur]];
  [D.thumbs[cur], D.thumbs[to]] = [D.thumbs[to], D.thumbs[cur]];
  cur = to; all(); save();
}));
$('tde-dup').addEventListener('click', () => {
  if (deck.slides.length >= D.maxSlides) return;
  deck.slides.splice(cur + 1, 0, JSON.parse(JSON.stringify(deck.slides[cur]))); D.thumbs.splice(cur + 1, 0, D.thumbs[cur]);
  cur += 1; all(); save();
});
$('tde-del').addEventListener('click', async () => {
  if (deck.slides.length < 2 || !(await ask({ text: tw('deleteAsk', { n: cur + 1 }), ok: tw('deleteOk'), danger: true }))) return;
  deck.slides.splice(cur, 1); D.thumbs.splice(cur, 1);
  cur = Math.min(cur, deck.slides.length - 1); all(); save();
});
$('tde-add').addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('[data-layout]'); if (!b || deck.slides.length >= D.maxSlides) return;
  deck.slides.splice(cur + 1, 0, JSON.parse(JSON.stringify(D.blanks[b.dataset.layout]))); D.thumbs.splice(cur + 1, 0, '');
  cur += 1; $('tde-addwrap').open = false; all(); save();
  const first = $('tde-form').querySelector('input,textarea'); if (first) first.focus();
});

all();
if (!deck.title) $('tde-title').focus();
