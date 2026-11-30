// /live (landingBody) and /live/sets (setsBody): the host's landing form and the question-set editor
// (docs/live-protocol.md). The landing is in steps like the Builder's setup (steps() below). It works without this
// script (every step shows, and app.js posts data-api forms); here it shows the
// question sets only for picks that use questions, the class picker only for class rooms, and asks before replacing an
// open live game (409 hasOpen). Each question may have a category (Brain Board's column). The editor builds sets of 1-100 questions with 2-4 answers each (typed, pasted from a spreadsheet or drafted by the
// AI, then edited); questions are written by
// grown-ups and checked on the server (profanity and personal information are refused).
import { api, toast, sheet, t, esc, ask } from '/js/app.js';
import { SECS, MAX, parsePasted } from '/js/live-paste.js';
import { iconHtml } from '/js/icons.js';
/** A Fluent icon for an emoji (decorative; public/js/icons.js). */
const ico = (e, size = 18) => iconHtml(e, { size });

const $ = id => document.getElementById(id);

// ---------------------------------------------------------------- landing
const form = $('lv-new');
if (form) {
  const sets = $('lv-sets'), cls = $('lv-class');
  const sync = ev => {
    const pick = (form.querySelector('input[name="pick"]:checked') || {}).value || '';
    const card = pick && form.querySelector(`input[name="pick"][value="${CSS.escape(pick)}"]`);
    const quiz = pick.startsWith('mode:') || (card && card.closest('.lv-pick') && card.closest('.lv-pick').dataset.quiz === '1');
    // Would You Rather Live and Atlas Quest Live make their own questions: their options instead of a question set.
    const own = !!(card && card.closest('.lv-pick') && card.closest('.lv-pick').dataset.own === '1');
    if (sets) sets.hidden = !quiz || own;
    for (const box of form.querySelectorAll('.lv-own')) box.hidden = pick !== `mode:${box.dataset.ownMode}`;
    // Tug of Math Live splits the players into its own two teams: no teams row; its grade shows sample questions.
    // Doodle Hoot Live takes turns, one drawer at a time: no teams either.
    const tr = $('lv-teams-landing'); if (tr) tr.hidden = pick === 'mode:tug' || pick === 'mode:doodle';
    // Doodle Hoot Live: three sample words for the language and level, and a note for a big room (1 round is enough)
    const dl = $('lv-doodle-lang'), dv = $('lv-doodle-level'), ds = $('lv-doodle-sample');
    if (dl && dv && ds) { try { ds.textContent = (JSON.parse($('lv-doodle-samples').textContent)[dl.value] || {})[dv.value] || ''; ds.lang = dl.value; } catch { /* keep */ } }
    const big = $('lv-doodle-big'), mxv = $('lv-max'), rds = $('lv-doodle-rounds'); if (big && mxv && rds) big.hidden = !(+mxv.value > 8 && +rds.value > 1);
    const tg = $('lv-tug-grade'), sample = $('lv-tug-sample');
    if (tg && sample) { try { sample.textContent = JSON.parse($('lv-tug-samples').textContent)[tg.value] || ''; } catch { /* keep */ } }
    // at least one topic / question kind stays ticked (unticking the last one ticks it again)
    for (const name of ['wyrTopic', 'atlasKind']) {
      const boxes = [...form.querySelectorAll(`input[name="${name}"]`)];
      if (boxes.length && !boxes.some(x => x.checked)) ((ev && ev.target && boxes.includes(ev.target)) ? ev.target : boxes[0]).checked = true;
    }
    // The question bank: subject, level and how many; a board (Brain Board) ticks its subjects instead.
    const bank = $('lv-bank'), setSel = $('lv-set');
    if (bank && setSel) {
      bank.hidden = !quiz || setSel.value !== 'bank';
      const board = pick === 'mode:board';
      for (const el of bank.querySelectorAll('.lv-bank-one')) el.hidden = board;
      const bf = bank.querySelector('.lv-bank-board'); if (bf) bf.hidden = !board;
      // a board needs 2 to 6 subjects: stop at 6, never untick the second-last
      const boxes = [...bank.querySelectorAll('input[name="bankBoard"]')], on = boxes.filter(x => x.checked).length;
      for (const x of boxes) x.disabled = (!x.checked && on >= 6) || (x.checked && on <= 2);
    }
    const aud = (form.querySelector('input[name="audience"]:checked') || {}).value;
    if (cls && cls.closest('.field')) cls.closest('.field').hidden = aud !== 'class';
    // part 3: quiz-only settings only for picks that use questions; how teams score only when teams are on;
    // "names" (account names) only in a class room
    for (const el of form.querySelectorAll('#lv-settings-landing .lv-quiz-only')) el.hidden = !quiz;
    // Games with their own question options (Atlas: how many, time per question) show only the settings they use:
    // never a second "Time per question" or "Number of questions"; Tug of Math and Doodle Hoot score no quiz at all.
    // (a hidden one is not sent either, so a remembered value can't change the game unseen)
    {
      const mode = pick.slice(5), used = own ? { atlas: ['points', 'voices'], wyr: ['voices'] }[mode] || [] : null;
      for (const k of ['secs', 'count', 'shuffleQ', 'shuffleA', 'points', 'voices']) {
        const el = $(`lv-ls-${k}`), box = el && el.closest('.field, .lv-check-row');
        if (!box) continue;
        if (used) box.hidden = !used.includes(k);
        const off = !!used && !used.includes(k);
        for (const x of box.querySelectorAll('input, select')) x.disabled = off;
      }
    }
    if (own) {
      const mode = pick.slice(5), used = { atlas: ['points', 'voices'], wyr: ['voices'] }[mode] || [];
      const vh = form.querySelector('#lv-settings-landing p.lv-quiz-only'); if (vh) vh.hidden = !used.includes('voices');
    }
    const teams = +((form.querySelector('input[name="teams"]:checked') || {}).value || 0);
    const sc = form.querySelector('.lv-team-scoring'); if (sc) sc.hidden = !teams;
    const names = form.querySelector('select[name="names"]');
    if (names) { const o = names.querySelector('option[value="names"]'); if (o) { o.hidden = o.disabled = aud !== 'class'; if (aud !== 'class' && names.value === 'names') names.value = 'nicknames'; } }
    // "Most players": never more than the picked game is made for (its card's data-max); the server clamps it too.
    const mx = $('lv-max'), hint = $('lv-max-hint');
    if (mx) {
      const lab = card && card.closest('.lv-pick'), ceiling = +mx.dataset.ceiling || 60;
      const top = Math.min(ceiling, lab && +lab.dataset.max ? +lab.dataset.max : ceiling);
      const was = +mx.max;
      mx.max = String(top);
      if (!+mx.value || +mx.value > top || +mx.value === was) mx.value = String(top);
      if (hint && hint.dataset.tpl) hint.textContent = hint.dataset.tpl.replace('{max}', String(top));
    }
  };
  const reset = $('lv-prefs-reset');
  if (reset) reset.addEventListener('click', async () => {
    reset.disabled = true;
    try { await api(reset.dataset.href, { method: 'DELETE' }); location.reload(); } catch (er) { toast(er.message, { bad: true }); reset.disabled = false; }
  });
  // Tug of Math Live: the grade and length this browser picked last (not when a lesson's link chose them).
  const TUG_KEY = 'lv-tug', tugBox = $('lv-tug-opts');
  if (tugBox && !tugBox.dataset.preset) {
    try {
      const last = JSON.parse(localStorage.getItem(TUG_KEY) || 'null');
      // opened from a class with a grade: that grade, whatever was picked last (the length is still the last one)
      if (last) for (const [id, v] of [['lv-tug-grade', tugBox.dataset.classGrade || last.g], ['lv-tug-len', last.l]]) { const el = $(id); if (el && [...el.options].some(o => o.value === String(v))) el.value = String(v); }
    } catch { /* private mode */ }
  }
  // Doodle Hoot Live: the word language, level, rounds and time this browser picked last.
  const DOODLE_KEY = 'lv-doodle', ddBox = $('lv-doodle-opts');
  if (ddBox && !ddBox.dataset.preset) {
    try {
      const last = JSON.parse(localStorage.getItem(DOODLE_KEY) || 'null');
      if (last) for (const [id, v] of [['lv-doodle-lang', last.l], ['lv-doodle-level', last.v], ['lv-doodle-rounds', last.r], ['lv-doodle-secs', last.s], ['lv-doodle-guess', last.g]]) { const el = $(id); if (el && [...el.options].some(o => o.value === String(v))) el.value = String(v); }
    } catch { /* private mode */ }
  }
  form.addEventListener('change', sync); sync();
  const wiz = steps(form, sync);
  // Our own submit (before app.js's): a second open game asks first. Enter in a field before the last step goes on to
  // the next step instead of opening the room.
  document.addEventListener('submit', async e => {
    if (e.target !== form) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (wiz && wiz.cur() !== 'open') { wiz.next(); return; }
    // ticked boxes of one name (wyrTopic, bankBoard, atlasKind) go as a list, as app.js posts forms
    const body = {}; for (const [k, v] of new FormData(form).entries()) body[k] = k in body ? [].concat(body[k], v) : v;
    if (body.pick === 'mode:tug') { try { localStorage.setItem(TUG_KEY, JSON.stringify({ g: body.tugGrade, l: body.tugLen })); } catch { /* private mode */ } }
    if (body.pick === 'mode:doodle') { try { localStorage.setItem(DOODLE_KEY, JSON.stringify({ l: body.doodleLang, v: body.doodleLevel, r: body.doodleRounds, s: body.doodleSecs, g: body.doodleTiles })); } catch { /* private mode */ } }
    const btn = form.querySelector('[type=submit]'), err = form.querySelector('.form-err');
    btn.disabled = true; err.textContent = '';
    if ($('lv-open-old')) $('lv-open-old').hidden = true;
    const go = async replace => {
      try { const r = await api('/api/live/sessions', { method: 'POST', body: { ...body, replace } }); location.href = r.redirect; }
      catch (er) {
        if (er.data && er.data.code === 'hasOpen') {
          // Never straight into the old room: say what is still open and let the teacher choose.
          const box = $('lv-open-old');
          if (!box) { if (await ask({ text: t('js.live-sets.replaceOpen'), ok: t('js.live-sets.openOld.replace') })) return go(true); location.href = er.data.host; return; }
          const d = er.data, when = d.since ? new Date(d.since).toLocaleTimeString(document.documentElement.lang || undefined, { hour: 'numeric', minute: '2-digit' }) : '';
          $('lv-open-old-text').textContent = [t('js.live-sets.openOld.what', { title: d.title || '?', time: when }),
            t(d.started ? 'js.live-sets.openOld.started' : 'js.live-sets.openOld.lobby'), t('js.live-sets.openOld.players', { count: d.players || 0 })].join(' ');
          $('lv-open-back').href = d.host;
          const rep = $('lv-open-replace');
          rep.onclick = () => { rep.disabled = true; box.hidden = true; go(true); };
          box.hidden = false; rep.disabled = false; btn.disabled = false;
          box.scrollIntoView({ block: 'center', behavior: 'smooth' }); rep.focus({ preventScroll: true });
          return;
        }
        err.textContent = er.message; btn.disabled = false;
      }
    };
    go(false);
  }, true);
}

/**
 * The landing in steps, as in the Builder's setup (/build/new): what to play -> its questions (only for a game that asks
 * them) -> who is playing -> a check of every choice, with Change, and "Open the room". All one form: a step only
 * shows and hides its part. -> { cur(), next() } (null when the page has no steps).
 */
function steps(form, sync) {
  const all = [...form.querySelectorAll('.lv-wstep')];
  if (!all.length) return null;
  const bar = $('lv-nav'), recent = $('lv-recent');
  const picked = () => {
    const input = form.querySelector('input[name="pick"]:checked'), card = input && input.closest('.lv-pick');
    const pick = input ? input.value : '';
    return { pick, card, quiz: pick.startsWith('mode:') || !!(card && card.dataset.quiz === '1'), own: !!(card && card.dataset.own === '1') };
  };
  const order = () => ['play', ...(picked().quiz ? ['questions'] : []), 'who', 'open'];
  let cur = form.dataset.first || 'play';
  if (!order().includes(cur)) cur = 'who';
  const text = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  // (in the Hub's layer the class is fixed: a hidden field with its name)
  const chosen = sel => (sel && sel.selectedOptions && sel.selectedOptions[0] ? text(sel.selectedOptions[0]) : (sel && sel.dataset.name) || '');
  // The check before opening: one line per choice, in the words the host picked them in.
  const review = () => {
    const p = picked(), row = k => form.querySelector(`[data-row="${k}"]`), val = (k, v) => { const d = form.querySelector(`[data-val="${k}"]`); if (d) d.textContent = v; };
    val('game', text(p.card && p.card.querySelector('.lv-pick-t')));
    row('questions').hidden = !p.quiz;
    if (p.quiz) {
      const box = p.own && form.querySelector(`.lv-own[data-own-mode="${p.pick.slice(5)}"]`);
      let q = '';
      if (box) q = [...box.querySelectorAll('select')].map(chosen).filter(Boolean).join(' · ');
      else {
        const set = $('lv-set');
        if (set && set.value === 'bank' && $('lv-bank')) {
          const board = p.pick === 'mode:board';
          const parts = board ? [[...form.querySelectorAll('input[name="bankBoard"]:checked')].map(x => text(x.closest('label'))).join(', '), chosen($('lv-bank-level'))]
            : [chosen($('lv-bank-subject')), chosen($('lv-bank-level')), chosen($('lv-bank-count'))];
          q = [(set.selectedOptions[0] && set.selectedOptions[0].parentElement.label) || chosen(set), ...parts].filter(Boolean).join(' · ');
        } else q = chosen(set);
      }
      val('questions', q);
    }
    const aud = form.querySelector('input[name="audience"]:checked'), mx = $('lv-max');
    val('who', [text(aud && aud.closest('label').querySelector('.lv-aud-t')), aud && aud.value === 'class' ? chosen($('lv-class')) : '',
      mx ? `${text(form.querySelector('label[for="lv-max"]'))}: ${mx.value}` : ''].filter(Boolean).join(' · '));
    const tr = $('lv-teams-landing'), on = tr && !tr.hidden && form.querySelector('input[name="teams"]:checked');
    row('teams').hidden = !tr || tr.hidden;
    if (on) val('teams', [text(on.closest('label')), +on.value ? text(form.querySelector('input[name="scoring"]:checked')?.closest('label')) : ''].filter(Boolean).join(' · '));
  };
  const show = (key, focus) => {
    const list = order(); if (!list.includes(key)) key = list[0];
    cur = key;
    const at = list.indexOf(key);
    for (const s of all) {
      s.classList.toggle('is-on', s.dataset.step === key);
      // the progress: only the steps this game has, the ones done so far filled in
      for (const d of s.querySelectorAll('[data-dot]')) { d.hidden = !list.includes(d.dataset.dot); d.classList.toggle('on', list.indexOf(d.dataset.dot) <= at && list.includes(d.dataset.dot)); }
      const c = s.querySelector('[data-count]'); if (c && c.dataset.tpl) c.textContent = c.dataset.tpl.replace('{n}', String(at + 1)).replace('{total}', String(list.length));
    }
    // "Set up the game" for a game with its own options, "Which questions?" for a quiz
    const qh = $('lv-h-questions'), p = picked(); if (qh) qh.textContent = p.own ? qh.dataset.ownTitle : qh.dataset.quizTitle;
    if (bar) { bar.hidden = key === 'open'; const back = bar.querySelector('[data-go="back"]'); if (back) back.hidden = at === 0; }
    if (recent) recent.hidden = key !== 'play';
    if (key === 'open') review();
    if (focus) { window.scrollTo({ top: 0 }); const h = $(`lv-h-${key}`); if (h) h.focus({ preventScroll: true }); }
  };
  const move = d => { sync(); const list = order(); show(list[Math.max(0, Math.min(list.length - 1, list.indexOf(cur) + d))], true); };
  form.addEventListener('click', e => {
    const go = e.target.closest('[data-go]'); if (go) { move(go.dataset.go === 'back' ? -1 : 1); return; }
    const ch = e.target.closest('[data-change]'); if (ch) { show(ch.dataset.change, true); return; }
    // the game groups (Live games, Oomba Academy games, My games…): one shown at a time
    const tab = e.target.closest('[data-pgroup-tab]');
    if (tab) {
      for (const b of form.querySelectorAll('[data-pgroup-tab]')) b.setAttribute('aria-pressed', String(b === tab));
      for (const g of form.querySelectorAll('[data-pgroup]')) g.classList.toggle('is-off', g.dataset.pgroup !== tab.dataset.pgroupTab);
    }
  });
  show(cur, false);
  return { cur: () => cur, next: () => move(1) };
}

// ---------------------------------------------------------------- sets editor
const editor = $('lv-set-editor');
if (editor) {
  let current = null;
  const blank = () => ({ q: '', choices: ['', ''], answer: 0, secs: 20 });
  const tf = () => [t('js.live-sets.true'), t('js.live-sets.false')];
  function render(set) {
    current = set;
    editor.hidden = false;
    editor.innerHTML = `<h2 class="lv-h2">${esc(set.id ? t('js.live-sets.edit') : t('js.live-sets.new'))}</h2>
      <form class="stack" id="lv-set-form" novalidate>
        <div class="field"><label for="lv-set-title">${esc(t('js.live-sets.title'))}</label><input id="lv-set-title" class="input" maxlength="80" required value="${esc(set.title || '')}"></div>
        <div class="lv-set-meta">
          <div class="field"><label for="lv-set-subject">${esc(t('js.live-sets.subject'))}</label><input id="lv-set-subject" class="input" maxlength="40" value="${esc(set.subject || '')}"></div>
          <div class="field"><label for="lv-set-grade">${esc(t('js.live-sets.grade'))}</label><input id="lv-set-grade" class="input" maxlength="20" placeholder="${esc(t('js.live-sets.gradeHint'))}" value="${esc(set.grade || '')}"></div>
        </div>
        <label class="lv-check"><input type="checkbox" id="lv-set-shared"${set.shared ? ' checked' : ''}> ${esc(t('js.live-sets.shared'))}</label>
        <div class="lv-set-tools">
          <button class="btn" type="button" id="lv-set-ai">${ico('✨')} ${esc(t('js.live-sets.aiButton'))}</button>
          <button class="btn" type="button" id="lv-set-paste">${ico('📋')} ${esc(t('js.live-sets.pasteButton'))}</button>
        </div>
        <ol class="lv-qlist" id="lv-qlist"></ol>
        <p><button class="btn" type="button" id="lv-q-add">＋ ${esc(t('js.live-sets.addQuestion'))}</button> <span class="small muted" id="lv-q-count"></span></p>
        <p class="err form-err" id="lv-set-err" role="alert"></p>
        <div class="lv-controls"><button class="btn btn-primary" type="submit">${esc(t('js.live-sets.save'))}</button>
        ${set.id ? `<button class="btn" type="button" id="lv-set-archive">${esc(t('js.live-sets.archive'))}</button>` : ''}
        <a class="btn" href="/live/sets">${esc(t('js.live-sets.done'))}</a></div>
      </form>`;
    const list = $('lv-qlist');
    (set.items && set.items.length ? set.items : [blank()]).forEach(it => list.append(question(it)));
    count();
    $('lv-q-add').addEventListener('click', () => { if (list.children.length < MAX.items) { const li = question(blank()); list.append(li); count(); li.querySelector('textarea').focus(); } });
    $('lv-set-ai').addEventListener('click', aiDialog);
    $('lv-set-paste').addEventListener('click', pasteDialog);
    $('lv-set-form').addEventListener('submit', save);
    const ar = $('lv-set-archive'); if (ar) ar.addEventListener('click', async () => { if (!(await ask({ text: t('js.live-sets.archiveConfirm'), ok: t('js.live-sets.archive') }))) return; await api(`/api/live/sets/${set.id}/archive`, { method: 'POST', body: {} }); location.href = '/live/sets'; });
    editor.querySelector('#lv-set-title').focus();
  }
  const count = () => { const n = $('lv-qlist').children.length; $('lv-q-count').textContent = t('js.live-sets.count', { n, max: MAX.items }); $('lv-q-add').disabled = n >= MAX.items; };
  /** Adds questions at the end (an untouched first blank question is replaced). */
  function addItems(items) {
    const list = $('lv-qlist');
    const only = list.children.length === 1 && !collect()[0].q && collect()[0].choices.every(c => !c);
    if (only) list.innerHTML = '';
    const room = MAX.items - list.children.length;
    items.slice(0, room).forEach(it => list.append(question(it)));
    count();
    return Math.min(items.length, room);
  }
  function question(it) {
    const li = document.createElement('li'); li.className = 'lv-q';
    const n = Math.random().toString(36).slice(2, 8);
    li.innerHTML = `<div class="field lv-cat"><label for="c-${n}">${esc(t('js.live-sets.category'))}</label><input id="c-${n}" class="input" maxlength="${MAX.cat}" placeholder="${esc(t('js.live-sets.categoryHint'))}" value="${esc(it.cat || '')}" data-cat></div>
      <div class="field"><label for="q-${n}">${esc(t('js.live-sets.question'))}</label><textarea id="q-${n}" class="input" rows="2" maxlength="${MAX.q}">${esc(it.q)}</textarea></div>
      ${it.why ? `<p class="small lv-why" dir="auto"><strong>${ico('📖')} ${esc(t('js.live-sets.why'))}</strong> ${esc(it.why)}</p>` : ''}
      <fieldset class="lv-group"><legend>${esc(t('js.live-sets.answers'))}</legend><div class="lv-choices"></div>
      <div class="lv-row"><button class="btn btn-sm" type="button" data-add-choice>＋ ${esc(t('js.live-sets.addAnswer'))}</button>
      <button class="btn btn-sm" type="button" data-tf>${esc(t('js.live-sets.makeTf'))}</button></div></fieldset>
      <div class="field"><label for="s-${n}">${esc(t('js.live-sets.secs'))}</label><select id="s-${n}" class="input lv-secs">${SECS.map(s => `<option value="${s}"${s === it.secs ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="lv-row lv-q-tools">
        <button class="btn btn-sm" type="button" data-up aria-label="${esc(t('js.live-sets.moveUp'))}">↑</button>
        <button class="btn btn-sm" type="button" data-down aria-label="${esc(t('js.live-sets.moveDown'))}">↓</button>
        <button class="btn btn-sm" type="button" data-dup>${esc(t('js.live-sets.duplicate'))}</button>
        <button class="btn btn-sm" type="button" data-remove-q>${esc(t('js.live-sets.removeQuestion'))}</button>
      </div>`;
    const box = li.querySelector('.lv-choices');
    const addChoice = (v, right) => {
      const i = box.children.length; if (i >= 4) return;
      const row = document.createElement('div'); row.className = 'lv-choice';
      row.innerHTML = `<label class="lv-check"><input type="radio" name="right-${n}"${right ? ' checked' : ''}> <span class="vh">${esc(t('js.live-sets.right'))}</span></label><input class="input" maxlength="${MAX.choice}" aria-label="${esc(t('js.live-sets.answer', { n: i + 1 }))}" value="${esc(v)}"><button class="btn btn-sm lv-x" type="button" data-remove-choice aria-label="${esc(t('js.live-sets.removeAnswer'))}">✕</button>`;
      box.append(row);
    };
    it.choices.forEach((c, i) => addChoice(c, i === it.answer));
    li.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.matches('[data-add-choice]')) addChoice('', false);
      else if (b.matches('[data-remove-choice]')) { if (box.children.length > 2) b.closest('.lv-choice').remove(); }
      else if (b.matches('[data-tf]')) { box.innerHTML = ''; tf().forEach((c, i) => addChoice(c, i === 0)); }
      else if (b.matches('[data-up]') && li.previousElementSibling) { li.previousElementSibling.before(li); b.focus(); }
      else if (b.matches('[data-down]') && li.nextElementSibling) { li.nextElementSibling.after(li); b.focus(); }
      else if (b.matches('[data-dup]')) { if (li.parentNode.children.length < MAX.items) { li.after(question(read(li))); count(); } }
      else if (b.matches('[data-remove-q]')) { if (li.parentNode.children.length > 1) { li.remove(); count(); } }
    });
    return li;
  }
  const read = li => {
    const rows = [...li.querySelectorAll('.lv-choice')];
    const cat = li.querySelector('[data-cat]').value.trim();
    return { ...(cat ? { cat } : {}), q: li.querySelector('textarea').value.trim(), choices: rows.map(r => r.querySelector('input.input').value.trim()), answer: Math.max(0, rows.findIndex(r => r.querySelector('input[type=radio]').checked)), secs: +li.querySelector('select').value };
  };
  const collect = () => [...document.querySelectorAll('#lv-qlist > li')].map(read);

  // ✨ Draft with AI: the questions come into the editor; nothing is saved until Save.
  function aiDialog() {
    const s = sheet({ title: t('js.live-sets.aiTitle'), content: `<form class="stack" id="lv-ai-form" novalidate>
      <p class="small muted">${esc(t('js.live-sets.aiIntro'))}</p>
      <div class="field"><label for="lv-ai-topic">${esc(t('js.live-sets.aiTopic'))}</label><textarea id="lv-ai-topic" class="input" rows="2" maxlength="300" placeholder="${esc(t('js.live-sets.aiTopicHint'))}"></textarea></div>
      <div class="field"><label for="lv-ai-level">${esc(t('js.live-sets.aiLevel'))}</label><input id="lv-ai-level" class="input" maxlength="60" placeholder="${esc(t('js.live-sets.aiLevelHint'))}" value="${esc(($('lv-set-grade') || {}).value || '')}"></div>
      <div class="lv-set-meta">
        <div class="field"><label for="lv-ai-count">${esc(t('js.live-sets.aiCount'))}</label><select id="lv-ai-count" class="input">${[5, 10, 15, 20, 30].map(x => `<option${x === 10 ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="field"><label for="lv-ai-kind">${esc(t('js.live-sets.aiKind'))}</label><select id="lv-ai-kind" class="input">
          <option value="mixed">${esc(t('js.live-sets.aiMixed'))}</option><option value="choice4">${esc(t('js.live-sets.aiChoice4'))}</option><option value="truefalse">${esc(t('js.live-sets.aiTf'))}</option><option value="board">${esc(t('js.live-sets.aiBoard'))}</option></select></div>
      </div>
      <p class="err" role="alert"></p>
      <button class="btn btn-primary" type="submit">${ico('✨')} ${esc(t('js.live-sets.aiGo'))}</button></form>` });
    const f = s.el.querySelector('form'), err = s.el.querySelector('.err');
    f.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = '';
      const topic = f.querySelector('#lv-ai-topic').value.trim(); if (!topic) { err.textContent = t('js.live-sets.aiNeedTopic'); return; }
      const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = t('js.live-sets.aiWorking');
      try {
        const r = await api('/api/live/sets/draft', { method: 'POST', body: { topic, level: f.querySelector('#lv-ai-level').value.trim(), count: +f.querySelector('#lv-ai-count').value, kind: f.querySelector('#lv-ai-kind').value } });
        const title = $('lv-set-title'); if (!title.value.trim()) title.value = r.title;
        // Checked work: n is how many the editor really took; fewer than asked for is said plainly.
        const n = addItems(r.items), asked = r.report && r.report.asked > n ? r.report.asked : 0;
        s.close(); toast(asked ? t('js.live-sets.addedOf', { n, asked }) : t('js.live-sets.added', { n }));
      } catch (er) { err.textContent = er.message; btn.disabled = false; btn.innerHTML = `${ico('✨')} ${esc(t('js.live-sets.aiGo'))}`; }
    });
  }
  // 📋 Paste questions: from a spreadsheet (one row each) or a document (one block each).
  function pasteDialog() {
    const s = sheet({ title: t('js.live-sets.pasteTitle'), content: `<div class="stack">
      <p class="small">${esc(t('js.live-sets.pasteSheet'))}</p>
      <p class="small">${esc(t('js.live-sets.pasteText'))}</p>
      <p class="small muted">${esc(t('js.live-sets.pasteCats'))}</p>
      <pre class="lv-paste-example" dir="auto">${esc(t('js.live-sets.pasteExample'))}</pre>
      <label class="sr-only" for="lv-paste">${esc(t('js.live-sets.pasteButton'))}</label>
      <textarea id="lv-paste" class="input" rows="8"></textarea>
      <p class="small muted" id="lv-paste-n" aria-live="polite"></p>
      <button class="btn btn-primary" type="button" id="lv-paste-go" disabled>${esc(t('js.live-sets.pasteGo'))}</button></div>` });
    const ta = s.el.querySelector('#lv-paste'), go = s.el.querySelector('#lv-paste-go'), info = s.el.querySelector('#lv-paste-n');
    let found = [];
    ta.addEventListener('input', () => { found = parsePasted(ta.value, { header: t('js.live-sets.question'), catHeader: t('js.live-sets.categoryColumn') }); info.textContent = t('js.live-sets.pasteFound', { n: found.length }); go.disabled = !found.length; });
    go.addEventListener('click', () => { const n = addItems(found); s.close(); toast(t('js.live-sets.added', { n })); });
  }
  async function save(e) {
    e.preventDefault();
    const err = $('lv-set-err'); err.textContent = '';
    const body = { title: $('lv-set-title').value.trim(), subject: $('lv-set-subject').value.trim(), grade: $('lv-set-grade').value.trim(), shared: $('lv-set-shared').checked, items: collect() };
    try {
      const r = await api(current.id ? `/api/live/sets/${current.id}` : '/api/live/sets', { method: 'POST', body });
      toast(t('js.live-sets.saved'));
      if (!current.id) { current.id = r.id; if (onSetsPage) history.replaceState(null, '', `/live/sets#${r.id}`); }
      document.dispatchEvent(new CustomEvent('lv-set-saved', { detail: { id: current.id, title: body.title } }));
    } catch (er) { err.textContent = er.message; }
  }
  // /teach/make (teach-make.js) hands its drafted questions to this editor, and hears 'lv-set-saved' when they are saved.
  const onSetsPage = !!document.querySelector('[data-lv-page="sets"]');
  document.addEventListener('lv-set-draft', e => render({ title: e.detail.title || '', grade: e.detail.grade || '', items: e.detail.items || [] }));
  const open = async id => { try { render(await api(`/api/live/sets/${encodeURIComponent(id)}`)); } catch (er) { toast(er.message, { bad: true }); } };
  $('lv-set-new') && $('lv-set-new').addEventListener('click', () => render({ title: '', items: [] }));
  const list = $('lv-setlist');
  if (list) for (const li of list.querySelectorAll('li[data-set]')) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm'; b.textContent = t('js.live-sets.edit');
    b.addEventListener('click', () => open(li.dataset.set)); li.append(' ', b);
  }
  // A colleague's shared set: make your own copy to change.
  for (const b of document.querySelectorAll('[data-copy-set]')) b.addEventListener('click', async () => {
    b.disabled = true;
    try { const r = await api(`/api/live/sets/${encodeURIComponent(b.dataset.copySet)}/copy`, { method: 'POST', body: {} }); location.href = r.redirect; location.reload(); }
    catch (er) { toast(er.message, { bad: true }); b.disabled = false; }
  });
  if (onSetsPage && /^#[\w-]{4,}$/.test(location.hash)) open(location.hash.slice(1));
}
