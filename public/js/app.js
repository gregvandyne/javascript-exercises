// Shared client helpers for every page. Other page modules import from here:
//   import { api, toast, sheet, pageData, $, $$ } from '/js/app.js';
// Text for the reader's language comes from /js/i18n.js (t, fmtNum).
import { t, fmtNum, RTL } from '/js/i18n.js';
import { iconHtml, leadIcon, iconLine } from '/js/icons.js';
export { t };
// The page loads /js/app.js?v=… and page scripts import '/js/app.js': two copies of this module. Only the first one
// adds the page-wide listeners below, so one click or one form submit is handled once.
const FIRST = !globalThis.__brbAppStarted; globalThis.__brbAppStarted = true;
const on = (target, ...args) => { if (FIRST) target.addEventListener(...args); };
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** For a game's "Try again" (brb:retry): true only right after a tap or key press (one inside the game frame counts
 *  too), so a game can't reload itself over and over. A browser that can't tell gets one a minute (key and gap: a
 *  separate allowance, e.g. the loudness start). */
export function tappedJustNow(key = 'brb-retry-at', gap = 60e3) {
  const ua = navigator.userActivation;
  if (ua) return ua.isActive;
  try { const last = +sessionStorage.getItem(key) || 0; if (Date.now() - last < gap) return false; sessionStorage.setItem(key, String(Date.now())); return true; } catch { return false; }
}
// Settings moved to /me/settings (the Teacher plan card from My classes, then Language, Appearance, Password and Sign out
// from the Me page): an old link (/me#language, /teach#teacher-plan in a trial email sent before...) lands on a page
// without that section, so it goes on to it.
const MOVED = ['teacher-plan', 'language', 'appearance', 'password', 'signout'];
if (FIRST && MOVED.includes(location.hash.slice(1)) && location.pathname !== '/me/settings' && !document.getElementById(location.hash.slice(1)) && !location.pathname.startsWith('/family')) location.replace(`/me/settings${location.hash}`);
export function pageData(id = 'page-data') { const el = document.getElementById(id); if (!el) return {}; try { return JSON.parse(el.textContent); } catch { return {}; } }

/** fetch JSON with same-origin credentials. Throws Error(message) with .status on failure, and .signedOut when the
 *  sign-in this page was opened with has ended (timed out, or signed out on another device).
 *  background: a refresh nobody asked for (live counts, polling): never keeps a sign-in awake (server/auth.js decides).
 *  active: a game page's own call made just after the player pressed or tapped something (public/js/play.js). */
export async function api(url, { method = 'GET', body, signal, background = false, active = false } = {}) {
  const headers = { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(background ? { 'X-Brb-Background': '1' } : {}), ...(active ? { 'X-Brb-Active': '1' } : {}) };
  const res = await fetch(url, { method, signal, credentials: 'same-origin', headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch { /* no body */ }
  if (!res.ok) {
    // Only the first request after the end hears it from the server, so the page says it the same way every time.
    const out = res.status === 401 && !!document.body.dataset.user;
    const e = new Error(out ? t('js.app.signedOut') : (data && data.error) || t('js.app.wentWrong')); e.status = res.status; e.data = data; e.signedOut = out; throw e;
  }
  return data;
}
export function toast(msg, { bad = false, ms = 2800 } = {}) {
  const box = document.getElementById('toasts'); if (!box) return;
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); if (leadIcon(msg)) t.innerHTML = iconLine(msg, 20); else t.textContent = msg; box.appendChild(t);
  liftToasts();
  setTimeout(() => t.remove(), ms);
}
/** While a sheet is open the toast stack sits just above it, never on the sheet's sentence or buttons (a "New best"
 *  toast landed on the guest win sheet's text); when the last sheet closes the stack goes back where it was. */
function liftToasts() {
  const box = document.getElementById('toasts'); if (!box) return;
  const sh = [...document.querySelectorAll('.sheet-bg .sheet')].pop();
  if (sh) {
    if (box.dataset.sheetLift == null) box.dataset.sheetLift = box.style.bottom;
    const top = sh.getBoundingClientRect().top;
    box.style.bottom = Math.round(Math.min(window.innerHeight - 64, window.innerHeight - top + 8)) + 'px';
  } else if (box.dataset.sheetLift != null) { box.style.bottom = box.dataset.sheetLift; delete box.dataset.sheetLift; }
}
/** Modal sheet. content: HTML string (escape user text yourself!). Returns { el, close }. */
export function sheet({ title, content, onClose } = {}) {
  const prev = document.activeElement;
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><button class="iconbtn close" type="button" aria-label="${esc(t('js.app.close'))}"><span class="emo">${iconHtml('✖️', { size: 20 })}</span></button><h2 id="sheet-title">${iconLine(title, 28)}</h2><div class="sheet-body">${content}</div></div>`;
  document.body.appendChild(bg);
  requestAnimationFrame(liftToasts); setTimeout(liftToasts, 300);   // after the sheet's slide-up
  // A field still being typed in lets go first, so its change is kept (closing by Escape, ✕ or a tap outside never
  // takes the focus from it, and Safari fires no blur or change for a field taken out of the page).
  const close = () => { if (bg.contains(document.activeElement)) document.activeElement.blur?.(); bg.remove(); liftToasts(); document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus(); onClose && onClose(); };
  const onKey = e => { if (e.key === 'Escape') close(); if (e.key === 'Tab') trap(e); };
  const trap = e => { const f = $$('button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])', bg).filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } };
  bg.addEventListener('click', e => { if (e.target === bg) close(); });
  $('.close', bg).addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  setTimeout(() => { const f = $('.sheet-body input,.sheet-body button,.sheet-body a', bg) || $('.close', bg); f.focus(); }, 30);
  return { el: bg, close };
}
/** The app's own question box, in place of the browser's confirm(), alert() and prompt() (whose grey system box looks
 *  like nothing else on the site). A <dialog> opened with showModal(): focus stays in it, Escape and a tap on the
 *  backdrop answer Cancel, and focus goes back where it was. Every page loads app.js (the live pages too), and it uses
 *  only app.css's tokens, so it looks the same everywhere, in both themes and right to left.
 *    await ask({ text, title?, ok?, cancel?, danger? })   → true for the main button, false otherwise
 *    await tell(text)  or  tell({ text, title?, ok? })     → resolves once closed
 *    await askText({ label, value?, title?, ok?, cancel?, max? }) → the typed text, or null
 *  ok: the main button's verb ("Start anyway", "Delete"); without one it says OK. danger: a destructive action (the main
 *  button turns red and Cancel gets the first focus). tests/unit/no-browser-dialogs.test.js keeps the browser's boxes out. */
function dialogBox({ kind, title = '', text = '', ok, cancel, danger = false, label = '', value = '', max = 0 }) {
  return new Promise(resolve => {
    const prev = document.activeElement;
    const d = document.createElement('dialog');
    d.className = 'ob-dialog' + (danger ? ' is-danger' : '');
    const id = `ob-dlg-${Math.random().toString(36).slice(2, 8)}`;
    d.setAttribute('aria-labelledby', `${id}-h`);
    if (title && text) d.setAttribute('aria-describedby', `${id}-t`);
    const okCls = danger ? 'btn btn-danger-solid' : 'btn btn-primary';
    d.innerHTML = `<form method="dialog" class="ob-dialog-form">${title ? `<h2 class="ob-dialog-title" id="${id}-h">${esc(title)}</h2>` : ''}`
      + (text ? `<p class="ob-dialog-text${title ? '' : ' is-lead'}" id="${title ? `${id}-t` : `${id}-h`}">${esc(text)}</p>` : '')
      + (kind === 'prompt' ? `<div class="field"><label for="${id}-in"${!title && !text ? ` id="${id}-h"` : ''}>${esc(label)}</label><input class="input" id="${id}-in" type="text"${max ? ` maxlength="${+max}"` : ''} value="${esc(value)}"></div>` : '')
      // The main button comes first, so Enter in the text field means OK (app.css shows it last, after Cancel).
      + `<div class="ob-dialog-acts"><button class="${okCls}" type="submit" value="ok" data-ob="ok">${esc(ok || t('js.app.ok'))}</button>`
      + `${kind === 'alert' ? '' : `<button class="btn" type="submit" value="cancel" data-ob="cancel">${esc(cancel || t('js.app.cancel'))}</button>`}</div></form>`;
    // Keys stay in the box: a sheet under it (app.js sheet() closes on Escape) or a page's shortcuts (the live host's
    // keys) never hear them.
    d.addEventListener('keydown', e => e.stopPropagation());
    // A tap on the backdrop (the dialog itself, outside its form) answers Cancel.
    d.addEventListener('click', e => { if (e.target === d) d.close('cancel'); });
    const input = kind === 'prompt' ? d.querySelector('input') : null;
    d.addEventListener('close', () => {
      const yes = d.returnValue === 'ok';
      d.remove();
      if (prev && prev.isConnected && prev.focus) prev.focus();
      resolve(kind === 'prompt' ? (yes ? input.value : null) : kind === 'alert' ? undefined : yes);
    }, { once: true });
    document.body.appendChild(d);
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    (input || d.querySelector(danger ? '[data-ob="cancel"]' : '[data-ob="ok"]') || d.querySelector('[data-ob="ok"]')).focus();
    if (input) input.select();
  });
}
const opts = o => (typeof o === 'string' ? { text: o } : o || {});
export const ask = o => dialogBox({ ...opts(o), kind: 'confirm' });
export const tell = o => dialogBox({ ...opts(o), kind: 'alert' });
export const askText = o => dialogBox({ ...opts(o), kind: 'prompt' });
/** A button's words for a dialog's main button: its text without a leading emoji or the screen-reader-only part
 *  ("🗑️ Delete" → "Delete"). */
export function verbOf(btn) {
  if (!btn) return '';
  const c = btn.cloneNode(true); c.querySelectorAll('.sr-only,[aria-hidden="true"],.emo').forEach(x => x.remove());
  return c.textContent.replace(/^[\p{Extended_Pictographic}️‍\s]+/u, '').replace(/\s+/g, ' ').trim();
}
/** The sign-in ended while on this page (timed out, or signed out on another device). What was typed in the given
 *  fields is kept for the same person on this page, then the sign-in page brings them back here. */
export function signedOut(fields = []) {
  const who = document.body.dataset.user || '';
  try { for (const el of fields) if (el && el.id && el.value.trim()) sessionStorage.setItem(`brb-draft:${who}:${location.pathname}:${el.id}`, el.value); } catch { /* storage off */ }
  location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}&signedout=1`;
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* ignore */ } ta.remove(); return ok;
  }
}

// ---- [data-copy] buttons copy their text (e.g. the Google client ID on a school's settings) ----
on(document, 'click', async e => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  if (await copyText(b.dataset.copy)) toast(t('js.app.copied'));
});

// ---- Rail arrows (desktop) ----
on(document, 'click', e => {
  const b = e.target.closest('[data-rail]'); if (!b) return;
  const track = document.getElementById(b.dataset.rail); if (!track) return;
  // In right-to-left pages "forward" scrolls toward the left.
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  track.scrollBy({ left: +b.dataset.dir * (RTL ? -1 : 1) * track.clientWidth * 0.85, behavior });
});

// ---- Rail arrows that hide when their track has nothing to scroll (the home courses rail opts in) ----
// The same check flags the track's wrapper (.has-more) so CSS can fade the rail's end edge only while it can scroll.
if (FIRST) {
  const navs = $$('[data-railnav]');
  if (navs.length) {
    const sync = () => { for (const nav of navs) { const track = document.getElementById(nav.dataset.railnav); if (!track) continue;
      const can = track.scrollWidth - track.clientWidth > 1;
      nav.hidden = !can; track.parentElement?.classList.toggle('has-more', can); } };
    if (window.ResizeObserver) { const ro = new ResizeObserver(sync); for (const nav of navs) { const tr = document.getElementById(nav.dataset.railnav); if (tr) ro.observe(tr); } }
    addEventListener('resize', sync); sync();
  }
}

// ---- Live player counts: refresh every 30 s without reloads ----
// Only the counts server/views/components.js and the game page print (data-live="<gameId>" with data-live-format). A
// bare data-live elsewhere is another script's marker (the Studio's chat), and writing a count into it wipes it: the
// folder sidebar's game rows once carried one, and every 30 s all the games in a folder vanished.
const LIVE_COUNTS = '[data-live][data-live-format]';
export async function refreshLive() {
  const els = $$(LIVE_COUNTS).filter(e => e.dataset.live); if (!els.length) return;
  const ids = [...new Set(els.map(e => e.dataset.live))].slice(0, 100);
  try {
    const { counts } = await api('/api/live?ids=' + encodeURIComponent(ids.join(',')), { background: true });
    for (const el of els) {
      const n = counts[el.dataset.live] || 0; const f = el.dataset.liveFormat || 'pill'; el.dataset.count = String(n);
      if (f === 'pill') { el.textContent = t('js.app.playing', { n: fmtNum(n) }); el.hidden = !n; }
      else if (f === 'number') el.textContent = fmtNum(n);
      else if (f === 'bar') el.textContent = n ? `🟢 ${t('js.app.playing', { n: fmtNum(n) })}` : '';
    }
  } catch { /* offline: try again later */ }
}
if (FIRST && document.querySelector(LIVE_COUNTS)) setInterval(() => { if (!document.hidden) refreshLive(); }, 30000);

// A sign-up form that sets up a school sends this browser's time zone (an IANA name such as "America/Chicago"; the
// server checks it), so due dates end at midnight where the teacher is.
try { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; if (tz) $$('input[data-browser-tz]').forEach(i => { i.value = tz; }); } catch { /* no zone: set in Settings */ }

// ---- "Assign to: Some students" (server/routes/lessons.js assignToField) ----
// A form with a class picker has one tick list per class: only the picked class's list shows, and the others' boxes are
// switched off so they are never sent (ticks in another class would be refused).
if (FIRST) for (const box of $$('[data-as-who]')) {
  const sel = box.closest('form')?.querySelector('select[name="classId"]'); if (!sel) continue;
  const sync = () => { for (const l of $$('[data-students-of]', box)) { const on = l.dataset.studentsOf === sel.value; l.hidden = !on; $$('input', l).forEach(i => { i.disabled = !on; }); } };
  sel.addEventListener('change', sync); sync();
}

// ---- "Pick a name for me" on the kids' sign-up forms (routes/name-ideas.js): each tap fills the name box with a free,
// made-up name ("BraveOtter42"); the button stays hidden without this script.
if (FIRST) for (const b of $$('[data-name-idea]')) b.hidden = false;
let nameIdeas = [];
on(document, 'click', async e => {
  const b = e.target.closest('[data-name-idea]'); if (!b) return;
  const box = document.getElementById(b.dataset.nameIdea); if (!box) return;
  try {
    if (!nameIdeas.length) nameIdeas = ((await api('/api/names/ideas')) || {}).names || [];
    const name = nameIdeas.shift(); if (!name) throw new Error('none');
    box.value = name; box.dispatchEvent(new Event('input', { bubbles: true })); box.focus();
  } catch { toast(t('js.app.nameIdeaFailed'), { bad: true }); }
});

// ---- Forms with data-api: submit as JSON, show inline errors, then redirect/reload ----
on(document, 'submit', async e => {
  const f = e.target.closest('form[data-api]'); if (!f) return;
  e.preventDefault();
  // A chosen <option data-confirm> (e.g. merging accounts) asks its own question, read at submit time.
  // The main button says what the form's button says ("Remove from class"); data-confirm-ok gives other words.
  // A submit button with its own data-confirm (Hand in, beside Save) asks only when it is the one pressed.
  const btn = e.submitter || f.querySelector('[type=submit]');
  const q = (f.querySelector('select option:checked[data-confirm]') || {}).dataset?.confirm || (e.submitter && e.submitter.dataset.confirm) || f.dataset.confirm;
  if (q) {
    if (f.dataset.asking) return;   // the question is already open
    f.dataset.asking = '1';
    const yes = await ask({ text: q, ok: f.dataset.confirmOk || verbOf(btn) || undefined, danger: !!(btn && btn.classList.contains('btn-danger')) });
    delete f.dataset.asking;
    if (!yes) return;
  }
  // The clicked button (it may sit outside the form, with form="…") stays disabled until the reply, so a double click posts once.
  if (btn) { btn.disabled = true; btn.dataset.busy = '1'; }
  $$('.err', f).forEach(x => (x.textContent = '')); $$('[aria-invalid]', f).forEach(x => x.removeAttribute('aria-invalid'));
  // Fields that repeat (a list of checkboxes with one name) are sent as arrays.
  const body = {};
  for (const [k, v] of new FormData(f).entries()) body[k] = k in body ? [].concat(body[k], v) : v;
  // A named submit button sends its value (e.g. two "Subscribe" buttons, one per billing interval).
  if (btn && btn.name && !(btn.name in body)) body[btn.name] = btn.value;
  let left = false;
  try {
    const r = await api(f.dataset.api, { method: f.dataset.method || 'POST', body });
    const msg = (r && r.toast) || f.dataset.toast;
    const next = (r && r.redirect) || f.dataset.next;
    const leaving = next || f.dataset.reload !== undefined;
    // A confirmation shown just before a reload would vanish: keep it for the next page instead.
    if (msg) { if (leaving) { try { sessionStorage.setItem('brb-toast', msg); } catch { toast(msg); } } else toast(msg); }
    left = !!leaving;
    if (next) location.href = next; else if (f.dataset.reload !== undefined) location.reload();
    else if (f.dataset.reset !== undefined) f.reset();
  } catch (err) {
    // Signed out meanwhile: keep what was typed on the page (never passwords) and come back here after signing in.
    if (err.signedOut) { left = true; signedOut($$('textarea,input[type=text]')); return; }
    // The password asked again (a payment form left open past its 10 minutes): show its hidden field.
    if (err.data && err.data.needPassword) for (const box of $$('[data-reauth][hidden]', f)) { box.hidden = false; $$('input', box).forEach(i => (i.required = true)); }
    const field = err.data && err.data.field; const target = field && f.querySelector(`[name="${field}"]`);
    if (target) { target.setAttribute('aria-invalid', 'true'); const er = f.querySelector(`#${target.id}-err`); if (er) er.textContent = err.message; else toast(err.message, { bad: true }); target.focus(); }
    // Every field to fix at once (errors: { name: message }), the first one focused.
    if (target && err.data.errors) for (const [name, msg] of Object.entries(err.data.errors)) {
      const other = name !== field && f.querySelector(`[name="${name}"]`); if (!other) continue;
      other.setAttribute('aria-invalid', 'true'); const er = f.querySelector(`#${other.id}-err`); if (er) er.textContent = msg;
    }
    // No field to point at: the form's own line (a field's message shows once, under the field).
    if (!target) {
      const er = f.querySelector('.form-err'); if (er) er.textContent = err.message; else toast(err.message, { bad: true });
      // A form with a single field (e.g. a class code): that field is the one to fix.
      const only = $$('.input', f); if (er && only.length === 1) { only[0].setAttribute('aria-invalid', 'true'); only[0].focus(); }
    }
  } finally { if (btn && !left) { btn.disabled = false; delete btn.dataset.busy; } }   // leaving: stays disabled until the next page
});
// Back to a page kept in the browser's cache: buttons we disabled while leaving work again.
on(window, 'pageshow', e => { if (e.persisted) $$('[data-busy]').forEach(b => { b.disabled = false; delete b.dataset.busy; }); });

// ---- 🌐 language menu and the account menu behind the avatar (Me, My school, Settings: Theme, Plans): a <details> of
// plain links (works without JS); here we add Escape, outside-click and arrow keys ----
if (FIRST) for (const d of $$('[data-langpick],[data-acctpick],[data-classpick]')) {
  const links = () => $$('li > a', d);
  const close = (focus = true) => { if (!d.open) return; d.open = false; if (focus) $('summary', d).focus(); };
  // The language menu opens on the current language, the class switcher (routes/homeroom-views.js) on the current class,
  // the account menu on its first item.
  const first = () => (d.matches('[data-langpick],[data-classpick]') && links().find(a => a.getAttribute('aria-current') === 'true')) || links()[0];
  d.addEventListener('toggle', () => { if (d.open) { const a = first(); if (a) a.focus(); } });
  d.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (!d.open || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const list = links(); const i = list.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
    list[next].focus();
  });
  document.addEventListener('click', e => { if (d.open && !d.contains(e.target)) close(false); });
  d.addEventListener('focusout', e => { if (d.open && e.relatedTarget && !d.contains(e.relatedTarget)) close(false); });
}
// ---- A short placeholder when the long one would be cut off or wrap (top-bar search, the Builder's message box) ----
// data-long (the full text, taken from the placeholder) and data-short; setPlaceholder() changes both later. The fit is
// measured from the element itself, so it works from either copy of this module (studio.js calls the second one).
let fitCtx = null;
function fitPlaceholder(el) {
  fitCtx = fitCtx || document.createElement('canvas').getContext('2d');
  const cs = getComputedStyle(el); fitCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const long = el.dataset.long, short = el.dataset.short || long;
  // Hidden (no room yet): the long one, until the ResizeObserver below fits it.
  const want = room <= 0 || fitCtx.measureText(long).width + 4 <= room ? long : short;   // 4px: rounding between canvas and layout
  if (el.placeholder !== want) { el.placeholder = want; el.dispatchEvent(new Event('placeholderfit')); }
}
if (FIRST) for (const el of $$('input[data-short],textarea[data-short]')) {
  el.dataset.long = el.placeholder;
  const fit = () => fitPlaceholder(el);
  fit(); document.fonts.ready.then(fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(el);
}
/** Change a box's placeholder: long, or short when long doesn't fit on one line (a box without data-short gets long). */
export function setPlaceholder(el, long, short = long) {
  if (el.dataset.long === long && el.dataset.short === short) return;
  el.dataset.long = long; el.dataset.short = short;
  fitPlaceholder(el);
}
// The Me page's language form saves as soon as a language is picked.
const langSel = document.getElementById('lang-select');
if (FIRST && langSel) langSel.addEventListener('change', () => langSel.form.submit());

// ---- Theme: Same as my device / Light / Dark. The menu links and the Me page form work without JS (?theme=); here a pick
// applies at once: <html data-theme>, the color-scheme and theme-color metas change, the menus follow, and the server saves it.
/** The browser's toolbar takes the top bar's colour (--bar, read from the CSS): one value for Light or Dark, one per
 *  device scheme for "Same as my device" (as server/views/layout.js writes it). */
function setThemeColor(pinned) {
  const root = document.documentElement, was = root.dataset.theme;
  const bar = th => { root.dataset.theme = th; return getComputedStyle(root).getPropertyValue('--bar').trim(); };
  const metas = pinned ? [[bar(pinned), '']] : [[bar('light'), '(prefers-color-scheme: light)'], [bar('dark'), '(prefers-color-scheme: dark)']];
  if (was) root.dataset.theme = was; else delete root.dataset.theme;
  const old = $$('meta[name="theme-color"]'); const at = old[0] || $('meta[name="color-scheme"]');
  for (const [color, media] of metas) {
    const m = document.createElement('meta'); m.name = 'theme-color'; m.content = color; if (media) m.media = media;
    at.before(m);
  }
  old.forEach(m => m.remove());
}
function applyTheme(theme) {
  const pinned = theme === 'light' || theme === 'dark';
  if (pinned) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
  const meta = $('meta[name="color-scheme"]'); if (meta) meta.content = pinned ? theme : 'light dark';
  setThemeColor(pinned ? theme : null);
  // Screenshots in the page's theme (server/views/shot.js): a dark <source> matches Dark always, Light never, else the device.
  for (const s of $$('source[data-scheme="dark"]')) {
    s.media = theme === 'light' ? 'not all' : [theme === 'dark' ? '' : '(prefers-color-scheme: dark)', s.dataset.media || ''].filter(Boolean).join(' and ') || 'all';
  }
  for (const a of $$('a[data-theme-choice]')) {
    const on = a.dataset.themeChoice === theme;
    if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    const check = $('.lang-check', a); if (check) check.textContent = on ? '✓' : '';
  }
  for (const r of $$('#themeform input[name="theme"]')) r.checked = r.value === theme;
}
let themeSaving = Promise.resolve();   // one save at a time, so the last pick is the one kept
function chooseTheme(theme, fallback) {
  applyTheme(theme);
  themeSaving = themeSaving.then(() => api('/api/me/theme', { method: 'POST', body: { theme } })).catch(fallback);
}
on(document, 'click', e => {
  const a = e.target.closest('a[data-theme-choice]');
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const d = a.closest('details'); if (d) { d.open = false; $('summary', d).focus(); }
  chooseTheme(a.dataset.themeChoice, () => { location.href = a.href; });   // saving failed: the plain link saves it instead
});
const themeForm = document.getElementById('themeform');
if (FIRST && themeForm) {
  themeForm.addEventListener('change', e => { if (e.target.name === 'theme') chooseTheme(e.target.value, () => themeForm.submit()); });
  const save = $('[type=submit]', themeForm); if (save) save.hidden = true;   // picks apply at once
}

// ---- "Play as guest" buttons anywhere ----
on(document, 'click', async e => {
  const b = e.target.closest('[data-guest-play]'); if (!b) return;
  e.preventDefault(); b.disabled = true;
  try { await api('/api/auth/guest', { method: 'POST', body: {} }); location.href = b.dataset.guestPlay || location.href; }
  catch (err) { toast(err.message, { bad: true }); b.disabled = false; }
});

// Text kept by signedOut() for the person now signed in comes back into its field. Drafts of anyone else are dropped
// (a shared classroom device): only kept while nobody is signed in, for the sign-in page.
if (FIRST) try {
  const who = document.body.dataset.user, here = `brb-draft:${who}:${location.pathname}:`; let kept = false;
  for (const k of Object.keys(sessionStorage).filter(k => k.startsWith('brb-draft:'))) {
    if (!who) continue;
    if (k.startsWith(here)) { const el = document.getElementById(k.slice(here.length)); if (el && 'value' in el) { el.value = sessionStorage.getItem(k); kept = true; } }
    if (k.startsWith(here) || !k.startsWith(`brb-draft:${who}:`)) sessionStorage.removeItem(k);
  }
  if (kept) setTimeout(() => toast(t('js.app.draftKept')), 300);
} catch { /* storage off */ }
// A confirmation saved by a form just before it reloaded or moved to another page.
if (FIRST) try { const m = sessionStorage.getItem('brb-toast'); if (m) { sessionStorage.removeItem('brb-toast'); toast(m); } } catch { /* storage off */ }

// A link to a section folded away under its heading (<details class="lp-fold">, the privacy details on /parents, e.g.
// /parents#keep from another page, or a <details data-hash-open>) opens it, then shows it.
function openFold() {
  let id = ''; try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  const el = id && document.getElementById(id); if (!el) return;
  const F = 'details.lp-fold, details[data-hash-open]';   // also a form folded under a button (Me › For grown-ups › Report)
  const d = el.matches(F) ? el : el.querySelector(`:scope > :is(${F})`) || el.closest(F);
  if (d && !d.open) { d.open = true; el.scrollIntoView(); }
}
if (FIRST) { openFold(); addEventListener('hashchange', openFold); }

// A link that counts its click on the way (the home page's parent and teacher doors, which lead straight to their page):
// one beacon to its data-count address (a daily total, nothing about who), then the link goes on as usual.
on(document, 'click', e => {
  const a = e.target instanceof Element && e.target.closest('a[data-count]');
  if (a && navigator.sendBeacon) try { navigator.sendBeacon(a.dataset.count); } catch { /* counting must never stop a link */ }
});

// ---- Online match invites: a friend or family member asks to play a game together (server/routes/match.js) ----
// Signed-in accounts check every 25 s while the page is visible; each invite is shown once per tab.
if (FIRST && document.body.dataset.user && !document.body.dataset.guest && !pageData().match) {
  const shown = new Set(); try { for (const id of JSON.parse(sessionStorage.getItem('brb-invites') || '[]')) shown.add(id); } catch { /* storage off */ }
  let open = false;
  const check = async () => {
    if (document.hidden || open) return;
    let invites = []; try { invites = (await api('/api/match/inbox', { background: true })).invites; } catch { return; }
    const i = invites.find(x => !shown.has(x.id)); if (!i) return;
    shown.add(i.id); try { sessionStorage.setItem('brb-invites', JSON.stringify([...shown].slice(-50))); } catch { /* storage off */ }
    open = true;
    const s = sheet({ title: t('js.app.inviteTitle', { game: i.game.title }), onClose: () => { open = false; },
      content: `<p class="mt-invite-line"><span class="mt-av" aria-hidden="true">${esc(i.from.avatar)}</span> ${esc(t('js.app.inviteText', { name: i.from.name, game: `${i.game.icon} ${i.game.title}` }))}</p>
        <div class="row"><button class="btn btn-primary" type="button" data-yes>${esc(t('js.app.invitePlay'))}</button><button class="btn" type="button" data-no>${esc(t('js.app.inviteNo'))}</button></div><p class="err" role="alert"></p>` });
    s.el.addEventListener('click', async e => {
      const yes = e.target.closest('[data-yes]'), no = e.target.closest('[data-no]'); if (!yes && !no) return;
      try {
        const r = await api(`/api/match/${encodeURIComponent(i.id)}/${yes ? 'accept' : 'decline'}`, { method: 'POST', body: {} });
        if (yes && r.redirect) location.href = r.redirect; else s.close();
      } catch (err) { $('.err', s.el).textContent = err.message; }
    });
  };
  setTimeout(check, 1500); setInterval(check, 25000);
}

// Show / hide a password (sign-in): a login card's long password can be checked letter by letter before sending.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pw-toggle]'); if (!b) return;
  const f = document.getElementById(b.dataset.pwToggle); if (!f) return;
  const show = f.type === 'password';
  f.type = show ? 'text' : 'password';
  b.setAttribute('aria-pressed', String(show));
  const label = b.querySelector('span'); if (label) label.textContent = show ? b.dataset.hide : b.dataset.show;
});

// A row of tabs that scrolls sideways on a phone (.tabs): the current tab is scrolled into view on load, so a long row
// (or one read right to left) never opens with the tab you are on cut off at the edge. Only the row moves, never the page.
if (FIRST) for (const nav of $$('nav.tabs')) {
  const cur = nav.querySelector('[aria-current="page"],[aria-selected="true"]');
  if (!cur || nav.scrollWidth <= nav.clientWidth) continue;
  const a = cur.getBoundingClientRect(), n = nav.getBoundingClientRect(), pad = 12;
  if (a.left < n.left) nav.scrollLeft -= n.left - a.left + pad;
  else if (a.right > n.right) nav.scrollLeft += a.right - n.right + pad;
}

// The class header's Connections menu (details.cx-menu): a tap outside it or Escape closes it.
on(document, 'click', e => { for (const d of document.querySelectorAll('details.cx-menu[open]')) if (!d.contains(e.target)) d.open = false; });
on(document, 'keydown', e => {
  if (e.key !== 'Escape') return;
  for (const d of document.querySelectorAll('details.cx-menu[open]')) { d.open = false; d.querySelector('summary').focus(); }
});

// The ⋯ menus of assigned items and teacher lists (details.shelf-menu, details.inline-menu) are bottom sheets on a phone
// (app.css): each gets a close button at its top (shown on phones only), and Escape closes it. A tap on the dimmed page
// is a tap on the menu's own ⋯, so it closes natively. Delegated, so menus swapped in later (class views) get it too.
const SHEETS = 'details.shelf-menu, details.inline-menu';
const sheetPanel = d => [...d.children].find(c => c.matches('.shelf-menu-panel, .menu'));
on(document, 'toggle', e => {
  const d = e.target;
  if (!(d instanceof HTMLDetailsElement) || !d.open || !d.matches(SHEETS)) return;
  const p = sheetPanel(d); if (!p) return;
  if (!p.querySelector(':scope > .sheet-x')) {
    const x = document.createElement('div'); x.className = 'sheet-x';
    x.innerHTML = `<button class="btn btn-sm btn-ghost" type="button" aria-label="${esc(t('js.app.close'))}" title="${esc(t('js.app.close'))}">${iconHtml('✖️', { size: 18 })}</button>`;
    x.firstChild.addEventListener('click', () => { d.open = false; const s = d.querySelector('summary'); if (s) s.focus(); });
    p.prepend(x);
  }
  p.scrollTop = 0;
}, true);
on(document, 'keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  for (const d of document.querySelectorAll('details.shelf-menu[open], details.inline-menu[open]')) {
    if (!matchMedia('(max-width:639px)').matches) continue;
    d.open = false; const s = d.querySelector('summary'); if (s) s.focus();
  }
});

// ---- Folders (docs/decisions.md "Folders: drag to reorder, save in a pop-up"), loaded only where they are used, with this
// file's version: "Save to folder" links open a pop-up (public/js/folder-save.js; without script, or with a modifier
// key for a new tab, the link opens the page), and lists marked data-reorder can be dragged (public/js/reorder.js).
const V = new URL(import.meta.url).search;
on(document, 'click', e => {
  const a = e.target instanceof Element && e.target.closest('a[href^="/build/save?"]');
  if (!a || e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  import(`/js/folder-save.js${V}`).then(m => m.openSave(a.getAttribute('href'))).catch(() => { location.href = a.href; });
});
if (FIRST && document.querySelector('[data-reorder]')) import(`/js/reorder.js${V}`).then(m => m.wireAll()).catch(() => {});
