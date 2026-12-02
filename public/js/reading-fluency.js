// Reading fluency, the page (/teach/reading-fluency; routes/reading-fluency.js; docs/decisions.md "Reading fluency (2 Dec
// 2026)"). Teacher-run: the teacher picks a class, a student and a passage, then hands the device over. The student sees
// only Start, Recording (the passage in large text to read from) and Done (no site bar, no menu, no chat). The page then transcribes the reading on the device,
// drops the sound, and saves the numbers; the teacher reviews the marks (tap a word: error, self-correction, clear) and
// every change recomputes WCPM and accuracy.
//   No audio leaves this page or is kept in it: the recording is held in memory only until the transcript is made, then
//   dropped; nothing is written to IndexedDB, localStorage, sessionStorage or the Cache API but the speech model's own
//   files (transformers.js caches the model it downloads from our own origin). The transcript is shown in the review
//   while the page is open and is never saved.
//   Starters (docs/decisions.md "Reading fluency: starter passages, Try next, passages by level (2 Dec 2026)"): the
//   same read-only set for every teacher, K to grade 8, levelled in the seed, each with its book's credit (behind an
//   info button next to the title); Make a copy to edit one. The passage picker groups every passage by level on the
//   teacher's scale, marks Suggested the level from all the student's readings (docs/decisions.md "Reading fluency:
//   levels from all readings, an easy reading is a floor (2 Dec 2026)"; no readings yet: where the class's grade
//   starts), and picks a first passage there. After a reading, Try next says what to read next from the numbers alone
//   (reading-fluency-core.js combinedLevel, tryNext).
//   Passages: typed, or read out of a PDF (pdf.js, self-hosted, as the Hub's files use it) or a .txt file, dropped or
//   picked. Only the text is kept, never the file. A scanned PDF has no text layer to read: the page says so.
// Tests replace the microphone and the speech model through globalThis.__rfTest = { mic, transcriber } (set before the
// page loads; tests/unit/reading-fluency-browser.test.js).
import { api, toast, ask, pageData, esc } from '/js/app.js';
import { t } from '/js/i18n.js';
import * as C from '/js/reading-fluency-core.js';
import { openMic } from '/js/reading-fluency-mic.js';

const D = pageData();
const V = encodeURIComponent(D.v || '');
const root = document.getElementById('rf-app');
const scaleSel = document.getElementById('rf-scale');
const TEST = globalThis.__rfTest || null;
const PDF_MAX_BYTES = 10 * 1024 * 1024;

const S = {
  classes: D.classes || [], passages: D.passages || [], starters: D.starters || [], scale: D.scale || C.DEFAULT_SCALE,
  classId: (D.pick && D.pick.classId) || '', studentId: (D.pick && D.pick.studentId) || '', passageId: '',
  model: D.asr ? 'idle' : 'none', modelProgress: 0, history: null, charts: '', autoPick: false,
};
const cls = () => S.classes.find(c => c.id === S.classId) || null;
const student = () => { const c = cls(); return c ? c.students.find(s => s.id === S.studentId) || null : null; };
const passage = (id = S.passageId) => S.passages.find(p => p.id === id) || S.starters.find(p => p.id === id) || null;
/** Every passage the teacher can pick: their own, then the starters (a starter they have a copy of is the copy alone). */
const allPassages = () => C.withoutCopiedStarters(S.passages, S.starters);
const pct = v => `${Math.round(v * 100)}%`;
const num = v => String(Math.round(v));
const el = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };

// ---------------------------------------------------------------- the speech model
const transcriber = TEST && TEST.transcriber ? TEST.transcriber : D.asr ? workerTranscriber(D.asr) : null;
function workerTranscriber(assets) {
  let worker = null, nextId = 1, loadWaiters = [], onProgress = null;
  const pending = new Map();
  const ensure = () => {
    if (worker) return worker;
    worker = new Worker(`/js/reading-fluency-worker.js?v=${V}`, { type: 'module' });
    worker.onmessage = e => {
      const m = e.data || {};
      if (m.type === 'progress' && onProgress) onProgress(m.fraction);
      else if (m.type === 'loaded') { loadWaiters.forEach(w => w.resolve()); loadWaiters = []; }
      else if (m.type === 'load-error') { loadWaiters.forEach(w => w.reject(new Error(m.message))); loadWaiters = []; }
      else if (m.type === 'transcript' || m.type === 'transcribe-error') {
        const p = pending.get(m.id); pending.delete(m.id);
        if (p) m.type === 'transcript' ? p.resolve(m.transcript) : p.reject(new Error(m.message));
      }
    };
    worker.onerror = e => { const err = new Error(e.message || 'worker'); loadWaiters.forEach(w => w.reject(err)); loadWaiters = []; pending.forEach(p => p.reject(err)); pending.clear(); };
    return worker;
  };
  return {
    load: progress => { onProgress = progress; return new Promise((resolve, reject) => { loadWaiters.push({ resolve, reject }); ensure().postMessage({ type: 'load', assets }); }); },
    // the samples are transferred to the worker: this page no longer holds them once this is called
    transcribe: (samples, sampleRate) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); ensure().postMessage({ type: 'transcribe', id, samples, sampleRate }, [samples.buffer]); }),
  };
}
let modelReady = null;
function loadModel() {
  if (!transcriber) return Promise.resolve(false);
  if (!modelReady) {
    S.model = 'loading'; paintModel();
    modelReady = transcriber.load(f => { S.modelProgress = f; paintModel(); })
      .then(() => { S.model = 'ready'; paintModel(); return true; })
      .catch(() => { S.model = 'failed'; modelReady = null; paintModel(); return false; });
  }
  return modelReady;
}
function modelLine() {
  if (S.model === 'none') return t('js.reading-fluency.model.none');
  if (S.model === 'ready') return t('js.reading-fluency.model.ready');
  if (S.model === 'failed') return t('js.reading-fluency.model.failed');
  if (S.model === 'loading') return t('js.reading-fluency.model.loading', { pct: Math.round(S.modelProgress * 100) });
  return t('js.reading-fluency.model.idle');
}
function paintModel() { const m = document.getElementById('rf-model'); if (m) { m.textContent = modelLine(); m.dataset.state = S.model; } }

// ---------------------------------------------------------------- setup (the teacher)
function setup() {
  document.body.classList.remove('rf-handover');
  const c = cls(), s = student(), p = passage();
  if (!S.classes.length) { root.innerHTML = `<div class="notice">${esc(t('js.reading-fluency.noClasses'))} <a href="/teach?all=1">${esc(t('js.reading-fluency.yourClasses'))}</a></div>`; return; }
  const opt = (v, label, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  root.innerHTML = `<section class="panel rf-setup" aria-labelledby="rf-setup-h"><h2 id="rf-setup-h">${esc(t('js.reading-fluency.setup.title'))}</h2>
    <div class="rf-pickers">
      <div class="field"><label for="rf-class">${esc(t('js.reading-fluency.setup.class'))}</label><select class="input" id="rf-class">${opt('', t('js.reading-fluency.setup.pickClass'), !c)}${S.classes.map(x => opt(x.id, x.name, x.id === S.classId)).join('')}</select></div>
      <div class="field"><label for="rf-student">${esc(t('js.reading-fluency.setup.student'))}</label><select class="input" id="rf-student"${c ? '' : ' disabled'}>${opt('', t('js.reading-fluency.setup.pickStudent'), !s)}${(c ? c.students : []).map(x => opt(x.id, x.name, x.id === S.studentId)).join('')}</select>
        ${c && !c.students.length ? `<p class="small muted">${esc(t('js.reading-fluency.setup.noStudents'))}</p>` : ''}</div>
      <div class="field rf-passage-field" id="rf-passage-field"></div>
    </div>
    <div id="rf-suggest"></div>
    <div id="rf-card-box"></div>
    <p class="small rf-model" id="rf-model" data-state="${S.model}">${esc(modelLine())}</p>
    <p class="small muted">${esc(t('js.reading-fluency.setup.privacy'))}</p>
    <div class="rf-row"><button class="btn btn-primary btn-lg" type="button" id="rf-go"${c && s && p && S.model !== 'none' ? '' : ' disabled'}>${esc(t('js.reading-fluency.setup.handOver'))}</button></div>
  </section>
  <section class="rf-history" id="rf-history" aria-live="polite"></section>`;
  root.querySelector('#rf-class').onchange = e => { S.classId = e.target.value; S.studentId = ''; S.history = null; if (S.autoPick) { S.passageId = ''; S.autoPick = false; } setup(); };
  root.querySelector('#rf-student').onchange = e => { S.studentId = e.target.value; S.history = null; if (S.autoPick) { S.passageId = ''; S.autoPick = false; } setup(); };
  root.querySelector('#rf-go').onclick = () => handover();
  paintPassages();
  if (s) loadHistory();
}

// ---------------------------------------------------------------- the passage picker, by level
const scaleName = () => t(`js.reading-fluency.scale.${S.scale}`);
/** A level group's name on the scale: one level (Guided Reading M, DRA 28), or a range (ATOS 3.0 to 3.9, Lexile 600L
 *  to 699L). */
const groupName = g => (g.to ? t('js.reading-fluency.group.range', { from: g.from, to: g.to }) : g.from);
/** What the picker suggests for the selected student: their level from all their readings (reading-fluency-core.js
 *  combinedLevel: the level; at least a level, where Try next goes next; between two, the midpoint), or (no readings
 *  yet) where the class's grade starts. -> { level, from: 'level' | 'atLeast' | 'range' | 'below' | 'start', cb } | null */
function suggestion() {
  const s = student(), c = cls(); if (!s || !c || !S.history) return null;
  const cb = combined(S.history, c);
  if (cb.kind) return { level: cb.suggest, from: cb.kind, cb };
  const g = C.startingGrade(c.grade);
  return g === null ? null : { level: C.levelFromGrade(S.scale, g), from: 'start' };
}
/** The suggestion's heading: the student's level in the new wording, and the level to try. */
function suggestHead(sug) {
  const v = { scale: scaleName(), level: sug.level, name: student().name, grade: cls().grade };
  if (sug.from === 'start') return t('js.reading-fluency.suggest.start', v);
  const cb = sug.cb;
  return t(`js.reading-fluency.suggest.${sug.from}`, { ...v, floor: cb.atLeast, from: cb.atLeast, to: cb.below, ceiling: cb.below });
}
const readIds = () => C.readWithCopies((S.history || []).map(r => r.passageId), S.passages);
function paintPassages() {
  const box = document.getElementById('rf-passage-field'); if (!box) return;
  const p = passage(), sug = suggestion();
  const groups = C.groupPassages(allPassages(), S.scale, { suggest: sug && sug.level });
  const opt = (x, mark) => `<option value="${esc(x.id)}"${x.id === S.passageId ? ' selected' : ''}>${esc(x.title)}${x.starter ? ` · ${esc(t('js.reading-fluency.starter.badge'))}` : ''}${mark ? ` · ${esc(t('js.reading-fluency.group.suggested'))}` : ''}</option>`;
  box.innerHTML = `<label for="rf-passage">${esc(t('js.reading-fluency.setup.passage'))}</label><select class="input" id="rf-passage"><option value=""${p ? '' : ' selected'}>${esc(t('js.reading-fluency.setup.pickPassage'))}</option>
    ${groups.map(g => `<optgroup label="${esc(g.key ? t('js.reading-fluency.group.label', { scale: scaleName(), level: groupName(g) }) + (g.suggested ? ` · ${t('js.reading-fluency.group.suggested')}` : '') : t('js.reading-fluency.group.unlevelled'))}">${g.passages.map(x => opt(x, g.suggested)).join('')}</optgroup>`).join('')}</select>
    <span class="rf-row"><button class="btn btn-sm" type="button" id="rf-add">${esc(t('js.reading-fluency.passage.add'))}</button>${p && !p.starter ? `<button class="btn btn-sm" type="button" id="rf-edit">${esc(t('js.reading-fluency.passage.edit'))}</button>` : ''}${p && p.starter ? `<button class="btn btn-sm" type="button" id="rf-copy">${esc(t('js.reading-fluency.starter.copy'))}</button>` : ''}</span>`;
  box.querySelector('#rf-passage').onchange = e => { S.passageId = e.target.value; S.autoPick = false; paintPassages(); };
  box.querySelector('#rf-add').onclick = () => editor(null);
  const ed = box.querySelector('#rf-edit'); if (ed) ed.onclick = () => editor(p);
  const cp = box.querySelector('#rf-copy'); if (cp) cp.onclick = () => copyStarter(p, cp);
  // the suggested level, highlighted, with its passages a tap away
  const sb = document.getElementById('rf-suggest');
  if (sb) {
    const near = sug ? C.passagesNear(allPassages(), S.scale, sug.level, readIds()) : null;
    sb.innerHTML = sug ? `<div class="rf-suggest" role="group" aria-labelledby="rf-suggest-h"><p id="rf-suggest-h"><b>${esc(suggestHead(sug))}</b>${near.exact || !near.passages.length ? '' : ` <span class="small">${esc(t('js.reading-fluency.suggest.closest', { level: sug.level }))}</span>`}</p>
      ${near.passages.length ? `<div class="rf-chips">${near.passages.slice(0, 4).map(x => `<button type="button" class="rf-chip" data-pick="${esc(x.id)}" aria-pressed="${x.id === S.passageId}"><span class="rf-chip-mark">${esc(t('js.reading-fluency.group.suggested'))}</span> <span dir="auto">${esc(x.title)}</span> <span class="small muted">${esc(x.levels[S.scale])}</span></button>`).join('')}</div>`
        : `<p class="small">${esc(t('js.reading-fluency.suggest.none', { level: sug.level, name: student().name }))}</p>`}</div>` : '';
    sb.querySelectorAll('[data-pick]').forEach(b => { b.onclick = () => { S.passageId = b.dataset.pick; S.autoPick = false; paintPassages(); }; });
  }
  const card = document.getElementById('rf-card-box'); if (card) { card.innerHTML = p ? passageCard(p) : ''; wireInfo(card); }
  const lv = root.querySelector('#rf-level'); if (lv) lv.onclick = () => estimateLevel(p.id, lv);
  const go = root.querySelector('#rf-go'); if (go) go.disabled = !(cls() && student() && p && S.model !== 'none');
}
/** A first passage for the student, at the suggested level, when the teacher has not picked one: one they have not
 *  read, the nearest to the level. */
function autoPick() {
  if (S.passageId && !S.autoPick) return;
  const sug = suggestion(); if (!sug) return;
  const near = C.passagesNear(allPassages(), S.scale, sug.level, readIds());
  if (near.passages.length) { S.passageId = near.passages[0].id; S.autoPick = true; }
}
async function copyStarter(p, btn) {
  btn.disabled = true;
  try {
    const r = await api(`/api/reading-fluency/starters/${encodeURIComponent(p.id)}/copy`, { method: 'POST', body: {} });
    replacePassage(r.passage); S.passageId = r.passage.id; S.autoPick = false;
    toast(t('js.reading-fluency.starter.copied'));
    editor(r.passage);
  } catch (e) { btn.disabled = false; toast(e.message, { bad: true }); }
}
/** A passage's credit (a starter, or a copy of one): the book, who made it, where it is from, its licence, and that it
 *  was shortened or edited, as its licence asks. */
function creditLine(cr) {
  if (!cr) return '';
  const who = (k, list) => (list && list.length ? t(`js.reading-fluency.credit.${k}`, { names: list.join(', ') }) : '');
  const parts = [t('js.reading-fluency.credit.book', { book: cr.book }), who('by', cr.author), who('illustrated', cr.illustration), who('translated', cr.translation)].filter(Boolean).map(x => esc(x));
  const from = [cr.publisher, cr.platform, cr.edition && cr.published ? `${cr.edition}, ${cr.published}` : cr.edition].filter(Boolean).map(x => esc(x));
  const lic = cr.licenseUrl ? `<a href="${esc(cr.licenseUrl)}" target="_blank" rel="noopener noreferrer license">${esc(cr.licenseName)}</a>` : esc(cr.license === 'public-domain' ? t('js.reading-fluency.credit.publicDomain') : cr.licenseName || '');
  const src = cr.sourceUrl ? `<a href="${esc(cr.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('js.reading-fluency.credit.source'))}</a>` : '';
  const changed = cr.edited ? t('js.reading-fluency.credit.edited') : cr.namesChanged ? t(cr.adapted ? 'js.reading-fluency.credit.trimmedNames' : 'js.reading-fluency.credit.namesChanged') : cr.adapted ? t('js.reading-fluency.credit.adapted') : '';
  return `<p class="small rf-credit" dir="auto">${parts.join(', ')}${from.length ? `. ${from.join(', ')}` : ''}. ${lic}${src ? `. ${src}` : ''}.${changed ? ` ${esc(changed)}` : ''}</p>`;
}
/** A passage's credit behind an info button next to its title (docs/decisions.md "Reading fluency: levels from all
 *  readings, an easy reading is a floor (2 Dec 2026)", the credit part): the owner wanted the attribution off the page,
 *  and CC BY wants it reachable, so it is one tap away, with the licence and source links. -> { button, panel } */
let infoSeq = 0;
function creditInfo(cr) {
  if (!cr) return { button: '', panel: '' };
  const id = `rf-credit-${++infoSeq}`;
  return { button: ` <button type="button" class="rf-info" aria-expanded="false" aria-controls="${id}" aria-label="${esc(t('js.reading-fluency.credit.about'))}" title="${esc(t('js.reading-fluency.credit.about'))}"><span aria-hidden="true">i</span></button>`,
    panel: `<div class="rf-credit-pop" id="${id}" role="group" aria-label="${esc(t('js.reading-fluency.credit.title'))}" hidden><p class="rf-credit-h"><b>${esc(t('js.reading-fluency.credit.title'))}</b></p>${creditLine(cr)}</div>` };
}
/** The info buttons open and close their credit (Escape closes it and returns to the button). */
function wireInfo(scope) {
  scope.querySelectorAll('.rf-info').forEach(b => {
    const panel = document.getElementById(b.getAttribute('aria-controls')); if (!panel) return;
    const set = open => { b.setAttribute('aria-expanded', String(open)); panel.hidden = !open; };
    b.onclick = () => set(b.getAttribute('aria-expanded') !== 'true');
    const onKey = e => { if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); set(false); b.focus(); } };
    b.onkeydown = onKey; panel.onkeydown = onKey;
  });
}
function passageCard(p) {
  const L = p.levels, info = creditInfo(p.credits);
  return `<div class="rf-passage-card"><p><b dir="auto">${esc(p.title)}</b>${info.button}${p.starter ? ` <span class="rf-badge">${esc(t('js.reading-fluency.starter.badge'))}</span>` : ''} · <span>${esc(t('js.reading-fluency.passage.words', { count: p.wordCount }))}</span>${p.source === 'pdf' || p.source === 'text' ? ` · <span class="small muted">${esc(t('js.reading-fluency.passage.checkCount'))}</span>` : ''}</p>
    <p class="small">${L ? esc(t('js.reading-fluency.passage.level', { level: L[S.scale], scale: scaleName() })) : `<button class="btn btn-sm" type="button" id="rf-level">${esc(t('js.reading-fluency.passage.estimate'))}</button> <span class="muted">${esc(t('js.reading-fluency.passage.noLevel'))}</span>`}</p>
    ${p.starter ? `<p class="small muted">${esc(t('js.reading-fluency.starter.readOnly'))}</p>` : ''}
    ${info.panel}
    <details class="rf-preview"><summary>${esc(t('js.reading-fluency.passage.preview'))}</summary><div class="rf-preview-text" dir="auto" lang="en">${esc(p.text).replace(/\n/g, '<br>')}</div></details></div>`;
}
async function estimateLevel(id, btn) {
  btn.disabled = true;
  try {
    const r = await api(`/api/reading-fluency/passages/${encodeURIComponent(id)}/level`, { method: 'POST', body: {} });
    replacePassage(r.passage);
    if (r.ai !== 'ok') toast(t('js.reading-fluency.passage.levelFailed'), { bad: true });
  } catch (e) { toast(e.message, { bad: true }); }
  setup();
}
const replacePassage = p => { const i = S.passages.findIndex(x => x.id === p.id); if (i >= 0) S.passages[i] = p; else S.passages.unshift(p); };

async function loadHistory() {
  const box = document.getElementById('rf-history'); if (!box) return;
  const c = cls(), s = student(); if (!c || !s) return;
  if (!S.history) {
    box.innerHTML = `<p class="muted">${esc(t('js.reading-fluency.history.loading'))}</p>`;
    try { const r = await api(`/api/reading-fluency/history/${encodeURIComponent(c.id)}/${encodeURIComponent(s.id)}?scale=${S.scale}`); S.history = r.readings; S.charts = r.charts; } catch (e) { box.innerHTML = `<p class="notice warn">${esc(e.message)}</p>`; return; }
    if (student() !== s) return;
    autoPick(); paintPassages();
  }
  if (!document.getElementById('rf-history')) return;
  const rows = S.history.slice().reverse();
  box.innerHTML = `<h2>${esc(t('js.reading-fluency.history.title', { name: s.name }))}</h2>
    ${rows.length ? `${levelLine(combined(S.history, c))}<div class="rf-charts">${S.charts}</div><div class="tblwrap"><table class="tbl rf-table"><thead><tr><th scope="col">${esc(t('js.reading-fluency.history.when'))}</th><th scope="col">${esc(t('js.reading-fluency.history.passage'))}</th><th scope="col">${esc(t('js.reading-fluency.n.wcpm'))}</th><th scope="col">${esc(t('js.reading-fluency.n.accuracy'))}</th><th scope="col">${esc(t('js.reading-fluency.history.level', { scale: t(`js.reading-fluency.scale.${S.scale}`) }))}</th><th scope="col"><span class="sr-only">${esc(t('js.reading-fluency.history.open'))}</span></th></tr></thead>
      <tbody>${rows.map(r => { const lv = levelFor(r); const lab = k => ` data-label="${esc(k)}"`; return `<tr><td class="rf-t-when">${esc(new Date(r.readAt).toLocaleDateString())}</td><td class="rf-t-passage" dir="auto">${esc(r.passageTitle)}</td><td${lab(t('js.reading-fluency.n.wcpm'))}><span dir="ltr">${r.numbers ? num(r.numbers.wcpm) : '–'}</span></td><td${lab(t('js.reading-fluency.n.accuracy'))}><span dir="ltr">${r.numbers ? pct(r.numbers.accuracy) : '–'}</span></td><td${lab(t('js.reading-fluency.history.level', { scale: t(`js.reading-fluency.scale.${S.scale}`) }))}>${lv.kind ? esc(t(`js.reading-fluency.history.${lv.kind}`, { level: lv.level })) : '–'}</td><td class="rf-t-open"><button class="btn btn-sm" type="button" data-open="${esc(r.id)}">${esc(t('js.reading-fluency.history.open'))}</button></td></tr>`; }).join('')}</tbody></table></div>
      <p class="small muted">${esc(t('js.reading-fluency.level.estimateNote'))}</p>`
      : `<p class="muted">${esc(t('js.reading-fluency.history.none'))}</p>`}`;
  box.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => { const r = S.history.find(x => x.id === b.dataset.open); if (r) review(r, null); }; });
}
const numbersOf = r => C.readingNumbers({ wordCount: r.wordCount, attempted: r.attempted, seconds: r.seconds, marks: r.marks });
/** What one reading says (reading-fluency-core.js studentLevel): at least, about or below its passage's level. */
const levelFor = (r, scale = S.scale) => C.studentLevel({ passage: r.passageLevels, numbers: numbersOf(r), grade: C.gradeNumber((cls() || {}).grade), at: r.readAt, scale });
/** Readings as combinedLevel and tryNext take them, oldest first. */
const asReadings = list => list.map(r => ({ passage: r.passageLevels, numbers: r.numbers === undefined ? numbersOf(r) : r.numbers, at: r.readAt }));
/** The student's level from all their readings (reading-fluency-core.js combinedLevel), on the teacher's scale. */
const combined = (list, c = cls()) => C.combinedLevel(asReadings(list.slice().sort((a, b) => a.readAt - b.readAt)), { grade: C.gradeNumber((c || {}).grade), scale: S.scale });
/** The student's level in words, after "Estimated reading level (scale):": "S", "At least M (not tested above yet)", "Between M and P",
 *  "Below M (not tested below yet)". */
const combinedText = cb => (cb.kind === 'level' ? cb.level : t(`js.reading-fluency.level.${cb.kind}`, { level: cb.atLeast || cb.below, from: cb.atLeast, to: cb.below }));
const levelLine = cb => (cb.kind ? `<p class="rf-level"><b>${esc(t('js.reading-fluency.level.estimated', { scale: scaleName() }))}</b> <span class="rf-level-v">${esc(combinedText(cb))}</span></p>` : '');

// ---------------------------------------------------------------- passages: type, or import a PDF or .txt
function editor(p) {
  const used = !!(p && p.used);
  root.innerHTML = `<section class="panel rf-editor" aria-labelledby="rf-ed-h"><h2 id="rf-ed-h">${esc(p ? t('js.reading-fluency.passage.editTitle') : t('js.reading-fluency.passage.addTitle'))}</h2>
    <div class="rf-drop" id="rf-drop"><p>${esc(t('js.reading-fluency.passage.dropHint'))}</p><button class="btn btn-sm" type="button" id="rf-file-btn"${used ? ' disabled' : ''}>${esc(t('js.reading-fluency.passage.import'))}</button><input type="file" id="rf-file" accept=".pdf,.txt,application/pdf,text/plain" hidden></div>
    <p class="small" id="rf-file-msg" role="status"></p>
    <div class="field"><label for="rf-title">${esc(t('js.reading-fluency.passage.titleLabel'))}</label><input class="input" id="rf-title" maxlength="${D.limits.title}" value="${esc(p ? p.title : '')}" dir="auto"></div>
    <div class="field"><label for="rf-text">${esc(t('js.reading-fluency.passage.textLabel'))}</label><textarea class="input rf-text" id="rf-text" rows="12" dir="auto"${used ? ' readonly' : ''}>${esc(p ? p.text : '')}</textarea></div>
    ${used ? `<p class="small notice">${esc(t('js.reading-fluency.passage.used'))}</p>` : ''}
    <p class="small" id="rf-count" aria-live="polite"></p>
    <div class="rf-row"><button class="btn btn-primary" type="button" id="rf-save">${esc(t('js.reading-fluency.passage.save'))}</button>${used ? `<button class="btn" type="button" id="rf-saveas">${esc(t('js.reading-fluency.passage.saveAsNew'))}</button>` : ''}
      <button class="btn" type="button" id="rf-cancel">${esc(t('js.reading-fluency.cancel'))}</button>${p ? `<button class="btn btn-danger rf-remove" type="button" id="rf-del">${esc(t('js.reading-fluency.passage.remove'))}</button>` : ''}</div>
  </section>`;
  let source = p ? p.source : 'typed', fileName = p ? p.fileName : '';
  const text = root.querySelector('#rf-text'), title = root.querySelector('#rf-title'), count = root.querySelector('#rf-count'), msg = root.querySelector('#rf-file-msg');
  const recount = () => { const n = C.countWords(text.value); count.textContent = n ? t(source === 'typed' || source === 'oomba' ? 'js.reading-fluency.passage.countTyped' : 'js.reading-fluency.passage.countImported', { count: n }) : ''; };
  text.oninput = recount;
  recount();
  const take = async file => {
    msg.textContent = t('js.reading-fluency.passage.reading'); msg.className = 'small';
    try {
      const r = await extractFile(file);
      text.value = r.text; if (!title.value.trim()) title.value = r.title;
      source = r.kind; fileName = file.name; recount();
      msg.textContent = t('js.reading-fluency.passage.imported', { name: file.name }); msg.className = 'small notice good';
    } catch (e) { msg.textContent = e.message; msg.className = 'small notice warn'; }
  };
  const fileIn = root.querySelector('#rf-file');
  root.querySelector('#rf-file-btn').onclick = () => fileIn.click();
  fileIn.onchange = () => { const f = fileIn.files && fileIn.files[0]; fileIn.value = ''; if (f) take(f); };
  const zone = root.querySelector('.rf-editor');
  if (!used) {
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('rf-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('rf-over'));
    zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('rf-over'); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) take(f); });
  }
  const save = async asNew => {
    try {
      const body = { title: title.value, text: text.value, source, fileName, ...(asNew && p && p.credits ? { creditsFrom: p.id } : {}) };
      const r = p && !asNew ? await api(`/api/reading-fluency/passages/${encodeURIComponent(p.id)}`, { method: 'PATCH', body }) : await api('/api/reading-fluency/passages', { method: 'POST', body });
      replacePassage(r.passage); S.passageId = r.passage.id; setup();
    } catch (e) { toast(e.message, { bad: true }); }
  };
  root.querySelector('#rf-save').onclick = () => save(false);
  const sa = root.querySelector('#rf-saveas'); if (sa) sa.onclick = () => save(true);
  root.querySelector('#rf-cancel').onclick = () => setup();
  const del = root.querySelector('#rf-del');
  if (del) del.onclick = async () => {
    if (!(await ask({ title: t('js.reading-fluency.passage.removeAsk'), text: t('js.reading-fluency.passage.removeText'), ok: t('js.reading-fluency.passage.remove') }))) return;
    try { await api(`/api/reading-fluency/passages/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); S.passages = S.passages.filter(x => x.id !== p.id); if (S.passageId === p.id) S.passageId = ''; setup(); } catch (e) { toast(e.message, { bad: true }); }
  };
}
/** A file's text: { kind: 'pdf' | 'text', title, text }, or throws with words for the teacher. */
async function extractFile(file) {
  const name = String(file.name || ''), lower = name.toLowerCase();
  const titleOf = () => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!file.size) throw new Error(t('js.reading-fluency.file.empty'));
  if (file.size > PDF_MAX_BYTES) throw new Error(t('js.reading-fluency.file.tooBig'));
  // the title: the text's first line when it looks like one (it then leaves the passage), else the file's name
  const titled = (kind, raw) => { const r = C.titleFromText(raw); return { kind, title: r.title || titleOf(), text: r.title ? r.text : raw }; };
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) return titled('pdf', await pdfText(file));
  if ((file.type || '').startsWith('text/') || /\.(txt|text|md)$/.test(lower)) {
    const text = tidy(await file.text());
    if (!C.countWords(text)) throw new Error(t('js.reading-fluency.file.empty'));
    return titled('text', text);
  }
  throw new Error(t('js.reading-fluency.file.unsupported'));
}
const tidy = s => String(s || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
let pdfLib = null;
const pdfjs = () => (pdfLib ||= import(`${D.pdfjs}/pdf.min.mjs`).then(m => { m.GlobalWorkerOptions.workerSrc = `${D.pdfjs}/pdf.worker.min.mjs`; return m; }));
async function pdfText(file) {
  const m = await pdfjs();
  const task = m.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, enableXfa: false, standardFontDataUrl: `${D.pdfjs}/standard_fonts/`, cMapUrl: `${D.pdfjs}/cmaps/`, cMapPacked: true });
  let doc;
  try { doc = await task.promise; } catch (e) { throw new Error(/password/i.test(String(e && (e.name + e.message))) ? t('js.reading-fluency.file.password') : t('js.reading-fluency.file.badPdf')); }
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) { const pg = await doc.getPage(n); const content = await pg.getTextContent(); pages.push(pageText(content.items)); pg.cleanup(); }
    const text = tidy(pages.join('\n\n'));
    // pdf.js reads a PDF's text layer; it does no OCR, so a scan or a photo of a page has nothing to read
    if (C.countWords(text) < doc.numPages * 5) throw new Error(t('js.reading-fluency.file.scanned'));
    return text;
  } finally { void task.destroy(); }
}
/** A page's text pieces in reading order: pieces on one baseline join, a drop to a new baseline starts a line. */
function pageText(items) {
  const lines = []; let line = '', lastY;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const y = it.transform ? it.transform[5] : undefined;
    if (lastY !== undefined && y !== undefined && Math.abs(y - lastY) > 3) { lines.push(line); line = ''; }
    line += it.str;
    if (it.hasEOL) { lines.push(line); line = ''; }
    lastY = y;
  }
  lines.push(line);
  return lines.map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

// ---------------------------------------------------------------- the student's screens: Start, Recording, Done
let stage = null;
function stageEl(html) {
  if (!stage) {
    stage = el(`<div class="rf-stage" role="dialog" aria-modal="true" aria-label="${esc(t('js.reading-fluency.student.label'))}"></div>`);
    // the student's screen covers the page; everything under it (the site's bar, menus, the chat) is out of reach
    for (const n of document.body.children) if (!n.hasAttribute('inert')) { n.setAttribute('inert', ''); n.dataset.rfInert = '1'; }
    document.body.append(stage);
  }
  stage.innerHTML = html;
  const f = stage.querySelector('[data-focus]'); if (f) f.focus();
  return stage;
}
function closeStage() {
  if (stage) { stage.remove(); stage = null; }
  for (const n of document.querySelectorAll('[data-rf-inert]')) { n.removeAttribute('inert'); delete n.dataset.rfInert; }
  document.body.classList.remove('rf-handover');
}
function handover() {
  const p = passage(), s = student(), c = cls(); if (!p || !s || !c) return;
  void loadModel();
  document.body.classList.add('rf-handover');
  const ctx = { classId: c.id, studentId: s.id, passageId: p.id };
  const st = stageEl(`<div class="rf-card"><p class="rf-big">${esc(t('js.reading-fluency.student.ready'))}</p><p class="rf-say" dir="auto">${esc(p.title)}</p>
    <p>${esc(t('js.reading-fluency.student.how'))}</p><button class="btn btn-primary rf-huge" type="button" id="rf-start" data-focus>${esc(t('js.reading-fluency.student.start'))}</button>
    <button class="rf-teacher-link" type="button" id="rf-back">${esc(t('js.reading-fluency.student.teacherBack'))}</button></div>`);
  st.querySelector('#rf-back').onclick = () => { closeStage(); setup(); };
  st.querySelector('#rf-start').onclick = () => record(ctx);
}
async function record(ctx) {
  let mic;
  stageEl(`<div class="rf-card"><p class="rf-big">${esc(t('js.reading-fluency.student.opening'))}</p></div>`);
  try { mic = TEST && TEST.mic ? await TEST.mic.open(() => {}) : await openMic(level => { const b = document.getElementById('rf-meter'); if (b) b.style.setProperty('--lv', String(level)); }, `/js/reading-fluency-worklet.js?v=${V}`); }
  catch (e) { return micProblem(e); }
  const t0 = performance.now();
  mic.start();
  // the passage is on the screen to read from (a printed copy works too); the bar with Done stays in reach as it scrolls
  const p = passage(ctx.passageId);
  stageEl(`<div class="rf-card rf-recording"><div class="rf-rec-bar"><p class="rf-rec-title"><span class="rf-dot" aria-hidden="true"></span> ${esc(t('js.reading-fluency.student.recording'))} <span class="rf-time" id="rf-clock" aria-hidden="true">0:00</span></p>
    <div class="rf-meter" id="rf-meter" aria-hidden="true"><span></span></div></div>
    ${p ? `<h2 class="rf-read-title" dir="auto" lang="en">${esc(p.title)}</h2><div class="rf-read" id="rf-read" dir="auto" lang="en">${p.text.split(/\n\s*\n/).map(x => `<p>${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('')}</div>` : `<p>${esc(t('js.reading-fluency.student.keepReading'))}</p>`}
    <button class="btn btn-primary rf-huge rf-done" type="button" id="rf-done" data-focus>${esc(t('js.reading-fluency.student.done'))}</button></div>`);
  const clock = setInterval(() => { const c = document.getElementById('rf-clock'); if (c) { const s = Math.floor((performance.now() - t0) / 1000); c.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; } }, 500);
  document.getElementById('rf-done').onclick = async () => {
    clearInterval(clock);
    const tapSeconds = (performance.now() - t0) / 1000;
    let capture = await mic.stop();
    mic.close();
    stageEl(`<div class="rf-card"><p class="rf-big">${esc(t('js.reading-fluency.student.thanks'))}</p><p>${esc(t('js.reading-fluency.student.giveBack'))}</p>
      <button class="rf-teacher-link" type="button" id="rf-continue" data-focus>${esc(t('js.reading-fluency.student.teacherContinue'))}</button></div>`);
    const work = analyse(ctx, capture, tapSeconds); capture = null;   // the page keeps no reference to the sound
    document.getElementById('rf-continue').onclick = async () => {
      stageEl(`<div class="rf-card"><p class="rf-big">${esc(t('js.reading-fluency.working.title'))}</p><p id="rf-work-msg" role="status">${esc(t('js.reading-fluency.working.text'))}</p></div>`);
      const out = await work;
      closeStage();
      if (out.error) { setup(); toast(out.error, { bad: true }); return; }
      if (out.unheard) return unheard(ctx);
      S.history = null;
      review(out.reading, out.session);
    };
  };
}
/** Nothing was heard: say so plainly, and offer the reading again (the student's Start screen) or the teacher's page. */
function unheard(ctx) {
  const st = stageEl(`<div class="rf-card" role="alert"><p class="rf-big">${esc(t('js.reading-fluency.unheard.title'))}</p><p>${esc(t('js.reading-fluency.unheard.text'))}</p>
    <button class="btn btn-primary" type="button" id="rf-again" data-focus>${esc(t('js.reading-fluency.unheard.again'))}</button>
    <button class="rf-teacher-link" type="button" id="rf-unheard-back">${esc(t('js.reading-fluency.student.teacherBack'))}</button></div>`);
  st.querySelector('#rf-again').onclick = () => handover(ctx);
  st.querySelector('#rf-unheard-back').onclick = () => { closeStage(); setup(); };
}
function micProblem(e) {
  const kind = e && e.name === 'NotAllowedError' ? 'blocked' : e && e.name === 'NotFoundError' ? 'none' : e && e.name === 'NotReadableError' ? 'busy' : 'other';
  const st = stageEl(`<div class="rf-card"><p class="rf-big">${esc(t('js.reading-fluency.mic.title'))}</p><p>${esc(t(`js.reading-fluency.mic.${kind}`))}</p>
    <button class="btn btn-primary" type="button" id="rf-mic-back" data-focus>${esc(t('js.reading-fluency.student.teacherBack'))}</button></div>`);
  st.querySelector('#rf-mic-back').onclick = () => { closeStage(); setup(); };
}
/**
 * The reading, worked out: silence trimmed, transcribed on this device (when the speech model is installed), the sound
 * dropped, then the numbers saved. Only the passage id, the time and the transcript's words go to the server: never
 * the sound. -> { reading, session: { heard, transcriptText, match } } | { error }
 */
async function analyse(ctx, capture, tapSeconds) {
  let samples = capture.samples; const rate = capture.sampleRate; capture.samples = null;
  const trimmed = samples && samples.length ? C.trimSilence(samples, rate) : { start: 0, end: tapSeconds };
  const seconds = Math.max(0.6, Math.min(tapSeconds, trimmed.end - trimmed.start) || tapSeconds);
  let transcript = { text: '', words: [] }, modelState = transcriber ? 'ok' : 'none';
  if (transcriber && samples && samples.length) {
    const ready = await loadModel();
    if (ready) { try { transcript = await transcriber.transcribe(samples, rate); } catch { modelState = 'failed'; } } else modelState = 'failed';
  }
  samples = null;   // dropped: the transcript is made, the sound is gone
  // nothing (or a word or two) heard: no score, nothing saved (docs/decisions.md "Reading fluency: no reading heard, no
  // score (2 Dec 2026)")
  if (!C.heardEnough(transcript.words, seconds)) return { unheard: true };
  try {
    const r = await api('/api/reading-fluency/readings', { method: 'POST', body: { ...ctx, seconds, transcript: transcript.words.map(w => ({ text: w.text, start: w.start, end: w.end })) } });
    return { reading: r.reading, session: { heard: r.heard || {}, transcriptText: transcript.text, match: r.match, modelState } };
  } catch (e) { return { error: e.message }; }
}

// ---------------------------------------------------------------- the review (the teacher)
function review(reading, session) {
  closeStage();
  const p = passage(reading.passageId) || null;
  const words = p ? C.passageWords(p.text) : [];
  const R = { marks: reading.marks.map(m => ({ ...m })), attempted: reading.attempted, setEnd: false, dirty: false };
  const s = (cls() || { students: [] }).students.find(x => x.id === reading.studentId) || student();
  const paint = () => {
    const n = C.readingNumbers({ wordCount: reading.wordCount, attempted: R.attempted, seconds: reading.seconds, marks: R.marks });
    const lv = C.studentLevel({ passage: reading.passageLevels, numbers: n, grade: C.gradeNumber((cls() || {}).grade), at: reading.readAt, scale: S.scale });
    const markOf = i => R.marks.find(m => m.w === i);
    const info = creditInfo(p && p.credits);
    const tile = (label, value, sub = '') => `<li class="rf-tile"><span class="rf-tile-v" dir="ltr">${value}</span><span class="rf-tile-l">${esc(label)}</span>${sub ? `<span class="small muted">${esc(sub)}</span>` : ''}</li>`;
    const aiOk = reading.ai === 'ok' || reading.markedBy === 'teacher';
    root.innerHTML = `<section class="panel rf-review" aria-labelledby="rf-rv-h">
      <h2 id="rf-rv-h">${esc(t('js.reading-fluency.review.title', { name: s ? s.name : '' }))}</h2>
      <p class="small muted" dir="auto">${esc(reading.passageTitle)}${info.button} · ${esc(new Date(reading.readAt).toLocaleString())}</p>${info.panel}
      ${n ? `<ul class="rf-tiles">${tile(t('js.reading-fluency.n.wcpm'), num(n.wcpm))}${tile(t('js.reading-fluency.n.accuracy'), pct(n.accuracy), t(`js.reading-fluency.band.${C.accuracyBand(n.accuracy)}`))}${tile(t('js.reading-fluency.n.wpm'), num(n.wpm))}${tile(t('js.reading-fluency.n.time'), fmtTime(n.seconds))}${tile(t('js.reading-fluency.n.errors'), String(n.errors), t('js.reading-fluency.n.selfCorrections', { count: n.selfCorrections }))}</ul>` : `<p class="notice warn">${esc(t('js.reading-fluency.review.noNumbers'))}</p>`}
      <p class="small muted">${esc(t('js.reading-fluency.review.over', { attempted: R.attempted, count: reading.wordCount }))}</p>
      ${levelBlock(lv, upTo(reading, n))}
      ${nextBlock(reading, upTo(reading, n), s)}
      ${reading.ai !== 'ok' && reading.markedBy !== 'teacher' ? `<p class="notice warn rf-ai-off">${esc(t(`js.reading-fluency.ai.${reading.ai || 'failed'}`))} ${esc(t(reading.passageLevels ? 'js.reading-fluency.ai.numbersAndLevel' : 'js.reading-fluency.ai.numbersStill'))}</p>` : ''}
      ${reading.aiNote && aiOk ? `<div class="rf-note"><b>${esc(t('js.reading-fluency.review.note'))}</b><p dir="auto">${esc(reading.aiNote)}</p></div>` : ''}
      ${session && session.match !== undefined && session.match < C.SAME_PASSAGE_FLOOR && session.transcriptText ? `<p class="notice warn">${esc(t('js.reading-fluency.review.otherPassage', { title: reading.passageTitle }))}</p>` : ''}
      <h3>${esc(t('js.reading-fluency.review.marksTitle'))}</h3>
      <p class="small">${esc(t(R.setEnd ? 'js.reading-fluency.review.tapEnd' : 'js.reading-fluency.review.tapHelp'))}</p>
      <p class="small rf-legend"><span class="rf-w rf-e">${esc(t('js.reading-fluency.review.legendError'))}</span> <span class="rf-w rf-sc">${esc(t('js.reading-fluency.review.legendSc'))}</span> <span class="rf-w rf-unread">${esc(t('js.reading-fluency.review.legendUnread'))}</span></p>
      ${words.length ? `<div class="rf-words" dir="auto" lang="en">${words.map((w, i) => { const m = markOf(i), heard = session && session.heard && session.heard[i]; return `<button type="button" class="rf-w${m ? (m.k === 'e' ? ' rf-e' : ' rf-sc') : ''}${i >= R.attempted ? ' rf-unread' : ''}" data-w="${i}" aria-pressed="${m ? 'true' : 'false'}"${heard ? ` title="${esc(t('js.reading-fluency.review.heard', { words: heard }))}"` : ''}>${esc(w)}${m ? `<span class="sr-only"> (${esc(m.k === 'e' ? t('js.reading-fluency.review.legendError') + (m.t ? `: ${t(`js.reading-fluency.type.${m.t}`)}` : '') : t('js.reading-fluency.review.legendSc'))})</span>` : ''}</button>`; }).join(' ')}</div>`
      : `<p class="muted">${esc(t('js.reading-fluency.review.noPassage'))}</p>`}
      ${words.length ? `<div class="rf-row"><button class="btn btn-sm" type="button" id="rf-end"${R.setEnd ? ' aria-pressed="true"' : ''}>${esc(t('js.reading-fluency.review.setEnd'))}</button><button class="btn btn-sm" type="button" id="rf-whole">${esc(t('js.reading-fluency.review.wholePassage'))}</button></div>` : ''}
      ${session && session.transcriptText ? `<details class="rf-heard"><summary>${esc(t('js.reading-fluency.review.heardTitle'))}</summary><p class="small muted">${esc(t('js.reading-fluency.review.heardNote'))}</p><p dir="auto">${esc(session.transcriptText)}</p></details>` : ''}
      <div class="rf-row rf-actions"><button class="btn btn-primary" type="button" id="rf-save-marks"${R.dirty ? '' : ' disabled'}>${esc(t('js.reading-fluency.review.save'))}</button>
        <button class="btn" type="button" id="rf-next">${esc(t('js.reading-fluency.review.next'))}</button>
        <a class="btn" href="/class/${encodeURIComponent(reading.classId)}/student/${encodeURIComponent(reading.studentId)}#fluency">${esc(t('js.reading-fluency.review.studentPage'))}</a>
        <button class="btn btn-danger" type="button" id="rf-del-reading">${esc(t('js.reading-fluency.review.delete'))}</button></div>
    </section>`;
    root.querySelectorAll('.rf-w[data-w]').forEach(b => { b.onclick = () => tap(+b.dataset.w); });
    wireInfo(root);
    const end = root.querySelector('#rf-end'); if (end) end.onclick = () => { R.setEnd = !R.setEnd; paint(); };
    const whole = root.querySelector('#rf-whole'); if (whole) whole.onclick = () => { R.attempted = reading.wordCount; R.dirty = true; R.setEnd = false; paint(); };
    root.querySelector('#rf-save-marks').onclick = saveMarks;
    const nx = root.querySelector('#rf-next-read');
    if (nx) nx.onclick = async () => {
      if (R.dirty) await saveMarks();
      S.classId = reading.classId; S.studentId = reading.studentId; S.passageId = nx.dataset.passage; S.autoPick = false;
      handover();
    };
    root.querySelector('#rf-next').onclick = () => (R.dirty ? saveMarks().then(() => setup()) : setup());
    root.querySelector('#rf-del-reading').onclick = async () => {
      if (!(await ask({ title: t('js.reading-fluency.review.deleteAsk'), text: t('js.reading-fluency.review.deleteText'), ok: t('js.reading-fluency.review.delete') }))) return;
      try { await api(`/api/reading-fluency/readings/${encodeURIComponent(reading.id)}`, { method: 'DELETE' }); S.history = null; setup(); } catch (e) { toast(e.message, { bad: true }); }
    };
  };
  const tap = i => {
    if (R.setEnd) { R.attempted = i + 1; R.setEnd = false; R.dirty = true; return paint(); }
    const at = R.marks.findIndex(m => m.w === i);
    if (at < 0) R.marks.push({ w: i, k: 'e', t: 'substitution' });
    else if (R.marks[at].k === 'e') R.marks[at] = { w: i, k: 'sc' };
    else R.marks.splice(at, 1);
    R.marks.sort((a, b) => a.w - b.w); R.dirty = true; paint();
    const b = root.querySelector(`.rf-w[data-w="${i}"]`); if (b) b.focus();
  };
  const saveMarks = async () => {
    try {
      const r = await api(`/api/reading-fluency/readings/${encodeURIComponent(reading.id)}`, { method: 'PATCH', body: { marks: R.marks, attempted: R.attempted } });
      Object.assign(reading, r.reading); R.marks = r.reading.marks.map(m => ({ ...m })); R.attempted = r.reading.attempted; R.dirty = false; S.history = null;
      toast(t('js.reading-fluency.review.saved')); paint();
    } catch (e) { toast(e.message, { bad: true }); }
  };
  reviewScale = paint;
  paint();
  // the student's level and Try next come from all their readings, and Try next leaves out the passages they have read:
  // their readings, fetched once if the page has none yet
  if (!S.history || (student() || {}).id !== reading.studentId) {
    const c = S.classes.find(x => x.id === reading.classId);
    reviewRead = []; reviewHistory = [];
    if (c) api(`/api/reading-fluency/history/${encodeURIComponent(c.id)}/${encodeURIComponent(reading.studentId)}?scale=${S.scale}`).then(r => { reviewHistory = r.readings; reviewRead = r.readings.map(x => x.passageId).filter(Boolean); if (root.querySelector('.rf-review')) paint(); }).catch(() => {});
  } else { reviewRead = readIds(); reviewHistory = S.history.slice(); }
  // a level estimated for the passage after this reading: take it now
  if (!reading.passageLevels && p && p.levels) api(`/api/reading-fluency/readings/${encodeURIComponent(reading.id)}/levels`, { method: 'POST', body: {} }).then(r => { Object.assign(reading, { passageLevels: r.reading.passageLevels }); paint(); }).catch(() => {});
  else if (!reading.passageLevels && p && !p.levels && D.ai) api(`/api/reading-fluency/passages/${encodeURIComponent(p.id)}/level`, { method: 'POST', body: {} }).then(r => { replacePassage(r.passage); if (r.passage.levels) return api(`/api/reading-fluency/readings/${encodeURIComponent(reading.id)}/levels`, { method: 'POST', body: {} }).then(x => { reading.passageLevels = x.reading.passageLevels; paint(); }); }).catch(() => {});
}
let reviewScale = null, reviewRead = [], reviewHistory = [];
/** The student's readings up to this one (oldest first), this one with the marks as the teacher has them now. */
const upTo = (reading, n) => [...reviewHistory.filter(r => r.id !== reading.id && r.readAt <= reading.readAt).sort((a, b) => a.readAt - b.readAt), { ...reading, numbers: n }];
const reviewGrade = reading => C.gradeNumber((S.classes.find(x => x.id === reading.classId) || {}).grade);
/** Try next (reading-fluency-core.js tryNext), from all the student's readings so far: after an easy, fluent reading up
 *  (1, 2, then 4 levels; straight to the class's grade when far under it), between a floor and a ceiling the midpoint,
 *  after a hard one down, at 90 to 94% stay; the suggested passage (one the student has not read, at that level) is
 *  one tap from the next reading. */
function nextBlock(reading, list, s) {
  const tn = C.tryNext({ readings: asReadings(list), grade: reviewGrade(reading), at: reading.readAt, scale: S.scale,
    passages: allPassages(), read: C.readWithCopies([...reviewRead, reading.passageId], S.passages), current: reading.passageId });
  if (!tn.kind) return '';
  const name = s ? s.name : '', head = `<b>${esc(t('js.reading-fluency.next.title'))}</b> `;
  if (tn.kind === 'instructional' || tn.kind === 'practice') return `<div class="rf-next" data-kind="${tn.kind}"><p>${head}${esc(t(`js.reading-fluency.next.${tn.kind}`, { level: tn.level, scale: scaleName() }))}</p></div>`;
  if (tn.edge) return `<div class="rf-next" data-kind="${tn.kind}"><p>${head}${esc(t(`js.reading-fluency.next.${tn.kind}Edge`, { scale: scaleName() }))}</p></div>`;
  const level = groupName(tn.group);
  return `<div class="rf-next" data-kind="${tn.kind}"><p>${head}${esc(t(`js.reading-fluency.next.${tn.kind}`, { level, scale: scaleName() }))}</p>
    ${tn.passage ? `<div class="rf-row"><button class="btn btn-primary" type="button" id="rf-next-read" data-passage="${esc(tn.passage.id)}">${esc(t('js.reading-fluency.next.start', { title: tn.passage.title }))}</button><span class="small muted">${esc(t('js.reading-fluency.next.why', { level: tn.passage.levels[S.scale], scale: scaleName() }))}${tn.passage.starter ? ` · ${esc(t('js.reading-fluency.starter.badge'))}` : ''}</span></div>`
      : `<p class="small">${esc(t('js.reading-fluency.next.none', { level, name }))}</p>`}</div>`;
}
const fmtTime = s => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${s.toFixed(1)} s`);
/** The level: the student's from all their readings so far ("At least A (not tested above yet)"), then what this
 *  reading says on its own ("Reads A easily: at least A."). */
function levelBlock(lv, list) {
  const cb = C.combinedLevel(asReadings(list), { grade: C.gradeNumber((cls() || {}).grade), scale: S.scale });
  const one = lv.kind ? `<p class="rf-level-one"><b>${esc(t('js.reading-fluency.level.thisReading'))}</b> ${esc(t(`js.reading-fluency.reading.${lv.kind === 'at' && lv.band === 'independent' ? 'slow' : lv.kind}`, { level: lv.level }))}</p>` : '';
  const level = lv.kind ? levelLine(cb) + one : `<p class="notice">${esc(t('js.reading-fluency.level.unavailable'))}</p>`;
  const norm = lv.norm && lv.fluency ? `<p class="small">${esc(t(`js.reading-fluency.norm.${lv.fluency}`, { wcpm: lv.norm.wcpm, grade: lv.norm.grade, season: t(`js.reading-fluency.season.${lv.norm.season}`) }))}</p>` : '';
  return `<div class="rf-levels">${level}${norm}<p class="small muted">${esc(t('js.reading-fluency.level.estimateNote'))}</p></div>`;
}

// ---------------------------------------------------------------- the scale setting (per teacher)
if (scaleSel) scaleSel.onchange = async () => {
  const v = scaleSel.value; if (!C.SCALES.includes(v)) return;
  S.scale = v;
  try { await api('/api/reading-fluency/scale', { method: 'PUT', body: { scale: v } }); } catch (e) { toast(e.message, { bad: true }); }
  if (reviewScale && root.querySelector('.rf-review')) reviewScale(); else setup();
};

// Start: the speech model loads while the teacher sets up (after the first time it comes from the browser's cache).
// ?passage= (the Oomba chat's passage card): that passage picked; &edit=1 opens one of the teacher's own in the editor
S.passageId = (D.pick && D.pick.passageId) || '';
setup();
if (D.pick && D.pick.edit && passage() && !passage().starter) editor(passage());
if (transcriber) void loadModel();
