// Hub: Figures on the class screen (docs/decisions.md "Hub: Start with my class"; server: services/homeroom-present.js).
// Figures has no live room, so the closest honest thing: the teacher picks one of their Figures worksheets and the Hub's
// board region shows it one question at a time, full size (Back and Next, Show answer for the teacher), and the
// projector (public/js/homeroom-projector.js) shows the same question large, its answer only once the teacher shows it.
// What is shown is kept with the class (POST /api/homeroom/<class>/present), so a reload shows it again. Hand out is
// Figures' own Assign to class (POST /api/figures/worksheets/:id/assign), asked first, with no dates (they are changed
// in Figures): each student answers it on their device as today. Close, back to desks stops showing it.
import { t, esc, api, toast, ask, sheet } from '/js/app.js';
import { iconHtml } from '/js/icons.js';

const tf = (k, v) => t(`js.homeroom-figscreen.${k}`, v);

/** One question as the class sees it (also the projector's): its number, words, figure, options and the answer shown. */
export function questionHtml(p, { big = false } = {}) {
  return `<p class="hr-fsq"><span class="hr-fsn">${esc(tf('questionOf', { i: p.i + 1, n: p.n }))}</span> <span dir="auto">${esc(p.question)}</span></p>
    <div class="hr-fsfig${big ? ' big' : ''}">${p.svg || ''}</div>
    ${p.choices && p.choices.length ? `<ul class="hr-fschoices">${p.choices.map(c => `<li dir="auto">${esc(c)}</li>`).join('')}</ul>` : ''}
    ${p.answer ? `<p class="hr-fsans" role="status">${esc(tf('answer', { answer: p.answer }))}</p>` : ''}`;
}

/** ctx: { stage, classId, className, present (the page's), drawer(k) } -> { start(), show(view), on() } */
export function figuresOnScreen(ctx) {
  const S = { el: null, p: null, busy: false };
  const url = `/api/homeroom/${encodeURIComponent(ctx.classId)}/present`;
  function render() {
    const p = S.p;
    S.el.innerHTML = `<div class="hr-crbar">
        <span class="hr-crt">${iconHtml('📐', { size: 22 })}<b dir="auto">${esc(p.title)}</b></span>
        <span class="hr-crlive"><i aria-hidden="true"></i>${esc(tf('onScreen'))}</span>
        <span class="hr-cracts">
          <button type="button" class="btn hr-chunk" data-fs="give">${iconHtml('🎒', { size: 18 })}<span>${esc(tf('handOut'))}</span></button>
          <a class="btn hr-chunk" href="/figures/worksheets/${esc(encodeURIComponent(p.ws))}" target="_blank" rel="noopener">${iconHtml('⤢', { size: 18 })}<span>${esc(tf('fullPage'))}</span></a>
          <button type="button" class="btn hr-chunk hr-crend" data-fs="close">${iconHtml('✕', { size: 18 })}<span>${esc(tf('close'))}</span></button>
        </span></div>
      <div class="hr-fsbody">${questionHtml(p)}
        <div class="hr-fsnav">
          <button type="button" class="btn hr-chunk" data-fs="prev"${p.i ? '' : ' disabled'}><span class="flip" aria-hidden="true">←</span> ${esc(tf('back'))}</button>
          <button type="button" class="btn hr-chunk" data-fs="ans" aria-pressed="${!!p.answer}">${iconHtml('🔑', { size: 18 })} ${esc(tf(p.answer ? 'hideAnswer' : 'showAnswer'))}</button>
          <button type="button" class="btn btn-primary hr-chunk" data-fs="next"${p.i < p.n - 1 ? '' : ' disabled'}>${esc(tf('next'))} <span class="flip" aria-hidden="true">→</span></button>
        </div></div>`;
  }
  function show(p) {
    if (!p) { close(false); return; }
    S.p = p;
    if (!S.el) {
      S.el = document.createElement('div'); S.el.className = 'hr-croom hr-figscreen'; S.el.setAttribute('role', 'region'); S.el.setAttribute('aria-label', tf('label'));
      S.el.addEventListener('click', onClick);
      ctx.stage.appendChild(S.el); document.getElementById('homeroom')?.classList.add('hr-infig');
    }
    render();
  }
  function close(tell = true) {
    S.el?.remove(); S.el = null; S.p = null;
    document.getElementById('homeroom')?.classList.remove('hr-infig');
    if (tell) api(url, { method: 'POST', body: { stop: true } }).catch(() => { /* the screen shows it until the next change */ });
  }
  async function send(body) {
    if (S.busy) return; S.busy = true;
    try { const r = await api(url, { method: 'POST', body }); ctx.drawer(''); show(r.present); } catch (e) { toast(e.message, { bad: true }); } finally { S.busy = false; }
  }
  /** Show on my screen: pick one of my Figures worksheets. */
  async function start() {
    let list = [];
    try { list = ((await api('/api/figures/state')).worksheets || []).filter(w => w.n > 0); } catch (e) { toast(e.message, { bad: true }); return; }
    const sh = sheet({ title: `📐 ${tf('pickTitle')}`, content: `<div class="hr-fspick"><p class="small muted">${esc(tf('pickLead'))}</p>
      ${list.length ? `<ul class="plain hr-fslist">${list.map(w => `<li><button type="button" class="btn hr-chunk hr-fsitem" data-fsw="${esc(w.id)}">${iconHtml(w.purpose === 'test' ? '📝' : '📄', { size: 18 })} <span class="hr-fsitemt" dir="auto">${esc(w.title || tf('untitled'))}</span> <span class="small muted">${esc(tf('questionsN', { count: w.n }))}</span></button></li>`).join('')}</ul>` : `<p class="hr-emptynote">${esc(tf('none'))}</p>`}
      <p class="small"><a href="/figures" target="_blank" rel="noopener">${esc(tf('make'))}</a></p></div>` });
    sh.el.addEventListener('click', e => { const b = e.target.closest('[data-fsw]'); if (b) { sh.close(); send({ worksheetId: b.dataset.fsw, item: 0, showAnswer: false }); } });
  }
  async function handOut() {
    const p = S.p; if (!p) return;
    if (!(await ask({ title: tf('handTitle', { title: p.title }), text: tf('handText', { class: ctx.className }), ok: tf('handOk') }))) return;
    try {
      await api(`/api/figures/worksheets/${encodeURIComponent(p.ws)}/assign`, { method: 'POST', body: { classId: ctx.classId } });
      toast(tf('handed', { class: ctx.className }));
      if (ctx.onHanded) ctx.onHanded();
    } catch (e) { toast(e.message, { bad: true }); }
  }
  function onClick(e) {
    const b = e.target.closest('[data-fs]'); if (!b || !S.p) return;
    const k = b.dataset.fs, p = S.p;
    if (k === 'next') send({ item: p.i + 1, showAnswer: false });
    else if (k === 'prev') send({ item: p.i - 1, showAnswer: false });
    else if (k === 'ans') send({ item: p.i, showAnswer: !p.answer });
    else if (k === 'close') close();
    else if (k === 'give') handOut();
  }
  if (ctx.present) show(ctx.present);
  /** One worksheet on the class screen at once (a W:<id> pick, the chat's Open in Hub), from its first question. */
  const showSheet = id => send({ worksheetId: String(id), item: 0, showAnswer: false });
  return { start, show, showSheet, on: () => !!S.el };
}
