// Time Master's worksheet (BRB.print, docs/sdk.md "Printing"; the same pipeline as Arithmetic Lab's, services/game-print.js):
// the game sends its set as plain data, exactly a question set's item ({ b, p, n, s }, checked by cleanTimeItems: a band,
// part ids and numbers only, never text), and this makes the printable page. The problems are made here by the game's
// own core and worded by the game's own word table, both read from the game's file (seed-games/time-master.html, the
// time-core block and the I18N block, run in node:vm as tts-lines.js reads the I18N block), so the worksheet, the
// game and its answer key always agree. Clocks are drawn as SVG in black on white. The answer key (a page of its own)
// is for school staff only (the route checks who asks, as for Crossword).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { cleanTimeItems, SET_ID } from './game-sets.js';
import { cleanPrintNote } from './print-note.js';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed-games/time-master.html');
const KEYS = new Set(['b', 'p', 'n', 's', 'key', 'set', 'note']);
export const TIME_PRINT = { bytes: 2000 };

let memo = null;
/** The game's core and word table, from its file (memoised per modification time). */
export function gameParts(file = FILE) {
  const mtime = fs.statSync(file).mtimeMs;
  if (memo && memo.mtime === mtime && memo.file === file) return memo;
  const src = fs.readFileSync(file, 'utf8');
  const core = /\/\* time-core:begin \*\/([\s\S]*?)\/\* time-core:end \*\//.exec(src);
  const a = src.indexOf('// ==== I18N START ===='), b = src.indexOf('// ==== I18N END ====');
  if (!core || a < 0 || b < a) throw new Error('time-master.html: no core or word table');
  const box = Object.create(null);
  vm.runInNewContext(core[1], box, { timeout: 2000 });
  const words = vm.runInNewContext(`${src.slice(a, b)}\n;I18N`, Object.create(null), { timeout: 2000 });
  memo = { mtime, file, C: box.TimeCore, I18N: JSON.parse(JSON.stringify(words)) };
  return memo;
}

/** The game's print request -> { ok: true, doc: { item, key, set, note? } } or { ok: false, code: 'bad' }. Strict:
 *  unknown keys or anything a set may not hold, and it is turned down. */
export function cleanTimePrintDoc(raw) {
  const no = { ok: false, code: 'bad' };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return no;
  let size; try { size = JSON.stringify(raw).length; } catch { return no; }
  if (size > TIME_PRINT.bytes || Object.keys(raw).some(k => !KEYS.has(k))) return no;
  if (raw.key !== undefined && typeof raw.key !== 'boolean') return no;
  if (raw.set !== undefined && raw.set !== '' && !(typeof raw.set === 'string' && SET_ID.test(raw.set))) return no;
  const note = cleanPrintNote(raw.note);
  if (note === null) return no;
  const item = { b: raw.b, p: raw.p };
  for (const k of ['n', 's']) if (raw[k] !== undefined) item[k] = raw[k];
  const c = cleanTimeItems([item]);
  if (!c) return no;
  return { ok: true, doc: { item: c[0], key: raw.key === true, set: raw.set || '', ...(note ? { note } : {}) } };
}

// ---------------------------------------------------------------- pictures
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const P = (r, deg) => { const a = (deg - 90) * Math.PI / 180; return [(50 + r * Math.cos(a)).toFixed(1), (50 + r * Math.sin(a)).toFixed(1)]; };
/** A clock face (100 x 100), with its hands at t, or none (draw the hands); off turns the hour hand away (Fix the Clock). */
export function clockSvg(t, { hands = true, off = 0, label = '' } = {}) {
  let s = '<circle cx="50" cy="50" r="46" fill="#fff" stroke="#000" stroke-width="2.6"/>';
  for (let i = 0; i < 60; i++) { const [x1, y1] = P(44, i * 6), [x2, y2] = P(i % 5 ? 41.5 : 39, i * 6); s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="${i % 5 ? 0.6 : 1.6}"/>`; }
  for (let n = 1; n <= 12; n++) { const [x, y] = P(32, n * 30); s += `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" font-family="Arial,sans-serif">${n}</text>`; }
  if (hands) {
    const m = ((t % 60) + 60) % 60, hDeg = ((((t % 720) + 720) % 720) / 720) * 360 + off;
    const [hx, hy] = P(23, hDeg), [mx, my] = P(36, m * 6);
    s += `<line x1="50" y1="50" x2="${hx}" y2="${hy}" stroke="#000" stroke-width="4.2" stroke-linecap="round"/><line x1="50" y1="50" x2="${mx}" y2="${my}" stroke="#000" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  s += '<circle cx="50" cy="50" r="2.6" fill="#000"/>';
  return `<svg class="tmp-clock" viewBox="0 0 100 100" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
}
/** A digital clock face on paper: the time in a rounded box. */
function digiSvg(t, C) {
  return `<svg class="tmp-digi" viewBox="0 0 100 56" role="img" aria-label="${esc(C.digital(t))}" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="3" width="94" height="50" rx="10" fill="#fff" stroke="#000" stroke-width="2.6"/><text x="50" y="30" text-anchor="middle" dominant-baseline="central" font-size="26" font-weight="700" font-family="Arial,sans-serif">${esc(C.digital(t))}</text></svg>`;
}
/** A plain time line over whole hours, for working out elapsed time on paper. */
function lineSvg(w0, w1, C) {
  const W = 300, x0 = 12, x1 = 288, X = m => x0 + (m - w0) / (w1 - w0) * (x1 - x0);
  let s = `<line x1="${x0}" y1="20" x2="${x1}" y2="20" stroke="#000" stroke-width="1.6"/>`;
  for (let m = w0; m <= w1; m += 15) {
    const big = m % 60 === 0;
    s += `<line x1="${X(m).toFixed(1)}" y1="${big ? 12 : 16}" x2="${X(m).toFixed(1)}" y2="${big ? 28 : 24}" stroke="#000" stroke-width="${big ? 1.4 : 0.7}"/>`;
    if (big) s += `<text x="${X(m).toFixed(1)}" y="40" text-anchor="middle" font-size="9" font-family="Arial,sans-serif">${C.digital(m)}</text>`;
  }
  return `<svg class="tmp-line" viewBox="0 0 ${W} 46" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
}

// ---------------------------------------------------------------- the page
/** One problem on paper: { pic, text, ans } (HTML strings, escaped). T: the game's word table in the viewer's language. */
function onPaper(p, C, T, it = {}) {
  const f = (k, v) => esc(C.fill(T, k, v));
  const time = (x, ap) => esc(C.fill(T, '{x}', { x: { time: x, ap } }));
  const len = n => esc(C.fill(T, '{x}', { x: { len: n } }));
  const circle = xs => `<span class="tmp-circle">${xs.map(esc).join('<i></i>')}</span>`;
  const blank = '<i class="cwp-blank"></i>';
  const a = C.answerOf(p);
  const ans = a.time !== undefined ? time(a.time, a.ap) : a.len !== undefined ? len(a.len)
    : a.word !== undefined ? esc(T[['yes', 'no', 'short', 'long'].includes(a.word) ? `ui.${a.word}` : `dp.${a.word}`])
      : a.order ? a.order.map(x => esc(T[`act.${x}`])).join(', ') : a.act !== undefined ? esc(T[`act.${a.act}`]) : '';
  switch (p.type) {
    case 'read': case 'pair': return { pic: clockSvg(p.t, { label: T['pt.write'] }), text: `${f('q.read')} ${f('pt.write')} ${blank}`, ans };
    // a digital clock face: circle the clock (or the words) that shows it
    case 'dread': {
      const words = p.show === 'words' && it.b !== 'k2';
      return { pic: digiSvg(p.t, C) + (words ? '' : p.choices.map(x => clockSvg(x)).join('')), text: `${f(words ? 'q.dreadWords' : 'q.dread')} ${f('pt.circle')}${words ? ` ${circle(p.choices.map(x => C.phrase(x, T)))}` : ''}`, ans };
    }
    case 'set': return { pic: clockSvg(0, { hands: false, label: C.fill(T, 'pt.draw', { x: { time: p.t } }) }) + (p.show === 'face' ? digiSvg(p.t, C) : ''), text: f('pt.draw', { x: { time: p.t } }), ans };
    case 'fix': return { pic: clockSvg(p.show, { off: p.off }), text: `${f(`st.${p.story}`)} ${time(p.t, false)}. ${f('pt.fixDraw', { x: { time: p.t } })} ${circle([T['fx.minute'], T['fx.hour'], T['fx.both']])}`, ans: `${ans}; ${esc(T[`fx.${C.fixWhat(p.show, p.t, p.off)}`])}` };
    case 'part': return { pic: '', text: `${f(`q.when.${p.act}`)} ${circle(p.choices.map(x => T[`dp.${x}`]))}`, ans };
    case 'next': return { pic: '', text: `${f(p.ask === 'after' ? 'q.after' : 'q.before')} <b>${f(`act.${p.act}`)}</b> ${circle(p.choices.map(x => T[`act.${x}`]))}`, ans };
    case 'len': return { pic: '', text: `${f('q.len')} <b>${f(`sl.${p.thing}`)}</b> ${circle([T['ui.short'], T['ui.long']])}`, ans };
    case 'order': return { pic: '', text: `${f('pt.number')} ${p.acts.map(x => `<span class="tmp-box"></span>${f(`act.${x}`)}`).join(' ')}`, ans };
    case 'el': {
      const ask = p.story ? C.fill(T, `st.${p.story}`, C.storyVars(p)) : C.fill(T, `q.el${p.ask.toUpperCase()}`, { a: { time: p.a, ap: true }, b: { time: p.b, ap: true }, n: { len: C.elapsed(p.a, p.b) } });
      const known = p.ask === 'd' ? [p.a, p.b] : p.ask === 'e' ? [p.a] : [p.b];
      const pics = known.map(x => clockSvg(x)).join('') + (p.ask === 'd' ? '' : clockSvg(0, { hands: false }));
      return { pic: pics + lineSvg(p.win[0], p.win[1], C), text: `${esc(ask)} ${f(p.ask === 'd' ? 'pt.howLong' : p.ask === 'e' ? 'pt.endAt' : 'pt.startAt')} ${blank}`, ans };
    }
    // Plan Your Day: the story (the free minutes, or the event and its time, and each thing to do), then Yes or No, four
    // start times or four lengths to circle
    case 'bud': return { pic: '', text: `${C.askLines(p).map(x => f(x.k, x.v)).join(' ')} ${circle([T['ui.yes'], T['ui.no']])}`, ans };
    case 'when': return { pic: '', text: `${C.askLines(p).map(x => f(x.k, x.v)).join(' ')} ${circle(p.choices.map(x => C.fill(T, '{x}', { x: { time: x, ap: true } })))}`, ans };
    case 'spare': return { pic: clockSvg(p.a), text: `${C.askLines(p).map(x => f(x.k, x.v)).join(' ')} ${circle(p.choices.map(x => C.fill(T, '{x}', { x: { len: x } })))}`, ans };
    case 'leave': return { pic: clockSvg(0, { hands: false }), text: `${f(p.ask === 'ready' ? 'q.ready' : 'q.leave', { s: { time: p.school, ap: true }, w: p.walk, r: p.ready })} ${blank}`, ans };
    // Plan Ahead: the story (the event, the steps, the trip), then a clock to draw, Yes or No, or four times to circle
    case 'plan': {
      const story = C.askLines(p).map(x => f(x.k, x.v)).join(' ');
      if (p.ask === 'ontime') return { pic: '', text: `${story} ${circle([T['ui.yes'], T['ui.no']])}`, ans };
      if (p.ask === 'arrive') return { pic: '', text: `${story} ${circle(p.choices.map(x => C.fill(T, '{x}', { x: { time: x, ap: true } })))}`, ans };
      return { pic: clockSvg(0, { hands: false }), text: `${story} ${blank}`, ans };
    }
    case 'sched': return { pic: lineSvg(Math.floor(p.start / 60) * 60, Math.ceil(Math.max(p.by, p.start + p.items.reduce((s, x) => s + x[1], 0)) / 60) * 60, C), text: `${f('q.sched', { s: { time: p.start, ap: true }, by: { time: p.by, ap: true } })} ${p.items.map(x => `${f(`pl.${x[0]}`)} ${len(x[1])}`).join(', ')} ${circle([T['ui.yes'], T['ui.no']])}`, ans };
    default: return { pic: '', text: '', ans };
  }
}

/** The printable page (a fragment for the play page's print area): the problems part by part, then for staff the answer
 *  key on a page of its own. lang: the viewer's language, which picks the game's own words. */
export function timePrintHtml(doc, { t, dir = 'ltr', lang = 'en', code = '', link = '' }, file = FILE) {
  const { C, I18N } = gameParts(file);
  const T = { ...I18N.en, ...(I18N[lang] || I18N[String(lang).split('-')[0]] || {}) };
  const it = doc.item, parts = C.setProblems(it);
  const title = `${T.title}: ${T[`ui.band.${it.b}`]}`;
  const foot = `<footer class="cwp-foot"><span>${esc(t('play.print.made'))}</span>${code ? `<span>${esc(t('play.print.code', { code }))}</span>` : ''}${link ? `<span dir="ltr" class="cwp-link">${esc(link)}</span>` : ''}</footer>`;
  let n = 0;
  const all = parts.map(x => ({ part: x.part, items: x.problems.map(p => ({ n: ++n, ...onPaper(p, C, T, it) })) }));
  const sheet = `<section class="cwp-page tmp-sheet">
<header class="cwp-head"><h1>${esc(title)}</h1><p class="cwp-lines"><span class="cwp-line">${esc(t('play.print.name'))}<i class="cwp-blank cwp-blank-name"></i></span><span class="cwp-line">${esc(t('play.print.date'))}<i class="cwp-blank"></i></span></p></header>
${doc.note ? `<p class="bbp-mine" dir="auto">${esc(doc.note)}</p>` : ''}${all.map(x => `<section class="tmp-part"><h2>${esc(T[`lv.${x.part}`])}</h2><ol class="tmp-list">${x.items.map(i => `<li class="tmp-item" value="${i.n}">${i.pic ? `<div class="tmp-pics" dir="ltr">${i.pic}</div>` : ''}<p>${i.text}</p></li>`).join('')}</ol></section>`).join('')}
${foot}</section>`;
  const key = doc.key ? `<section class="cwp-page cwp-key tmp-key">
<header class="cwp-head"><h1>${esc(t('play.print.keyTitle', { title }))}</h1></header>
${all.map(x => `<h2>${esc(T[`lv.${x.part}`])}</h2><ol class="tmp-keylist">${x.items.map(i => `<li value="${i.n}">${i.ans}</li>`).join('')}</ol>`).join('')}
${foot}</section>` : '';
  return `<div class="cwp tmp" lang="${esc(lang)}" dir="${dir === 'rtl' ? 'rtl' : 'ltr'}">${sheet}${key}</div>`;
}
