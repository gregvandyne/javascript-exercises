// Time Master's voice: everything Time Bot says is one of the game's own registered lines (server/services/tts-lines.js
// GAMES['time-master']), so the AI voice reads it, in every language. The K-2 band hears every question, piece of
// feedback and hint, so every one of them is checked here, for every K-2 part and many seeds: the question
// (askLines), each wrong answer's line, every hint and the shown answer, with the problem's own numbers in place.
// The five-minute times are fixed lines (warmed ahead); the 3-5 band's lines are checked the same way.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HTML = fs.readFileSync(path.join(ROOT, 'seed-games/time-master.html'), 'utf8');
const C = (() => { const box = {}; vm.runInNewContext(/\/\* time-core:begin \*\/([\s\S]*?)\/\* time-core:end \*\//.exec(HTML)[1], box); return box.TimeCore; })();
const I18N = (() => { const b = {}; vm.runInNewContext(HTML.slice(HTML.indexOf('// ==== I18N START ===='), HTML.indexOf('// ==== I18N END ====')) + '\nthis.I18N = I18N;', b); return JSON.parse(JSON.stringify(b.I18N)); })();
const L = await import('../../server/services/tts-lines.js');
const LANGS = ['en', 'en-GB', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'ru', 'ja', 'zh-Hant', 'ar', 'he'];
const table = l => ({ ...I18N.en, ...(I18N[l] || {}) });

/** Every line Time Bot may say for a problem: the question, a wrong answer's line for each wrong choice (or a wrong
 *  clock), every hint after each kind of slip, and the shown answer. */
function linesFor(p, band) {
  const out = [...C.askLines(p), ...C.showLines(p), { k: 'fb.shown' }, { k: 'fb.nothing' }, { k: 'fb.moveFirst' }, { k: 'fb.pickFirst' }, { k: 'fb.notYet' }];
  const wrongs = [];
  if (p.choices) for (const c of p.choices) wrongs.push(c);
  if (p.type === 'set' || p.type === 'fix') for (const d of [30, 60, -60, 90, 210]) wrongs.push({ t: C.mod(p.t + d, 720), pm: false });
  if (p.type === 'len') wrongs.push('short', 'long');
  if (p.type === 'order') wrongs.push([...p.ans].reverse());
  if (p.type === 'sched' || p.type === 'bud') wrongs.push('yes', 'no');
  if (p.type === 'leave') for (const d of [0, 10, 20, 25, -5]) wrongs.push({ t: C.mod(p.school - d, 720), pm: false }, { t: C.mod(p.t, 720), pm: !C.isPm(p.t) });
  // Plan Ahead: Yes and No; a clock at each mistake the lines name (the leave time, a step or a leg left out, the early
  // minutes, an hour off, the event itself, AM or PM, one minute off); the four times to pick come with p.choices
  if (p.type === 'plan' && p.ask === 'ontime') wrongs.push('yes', 'no');
  if (p.type === 'plan' && (p.ask === 'start' || p.ask === 'leave')) {
    const x = C.planOf(p), ds = [1, -2, 60, -60, 35, x.trip, x.steps, ...p.steps.map(y => y[1]), ...p.legs.map(y => y[1])].concat(p.early ? [p.early] : []);
    for (const d of ds) wrongs.push({ t: C.mod(p.t + d, 720), pm: C.isPm(p.t + d) });
    wrongs.push({ t: C.mod(p.ev, 720), pm: C.isPm(p.ev) }, { t: C.mod(x.by + 10, 720), pm: C.isPm(x.by + 10) }, { t: C.mod(p.t, 720), pm: !C.isPm(p.t) });
  }
  if (p.type === 'el' && p.ask !== 'd') { const want = p.ask === 'e' ? p.b : p.a; for (const d of [5, 60, -15, 120]) wrongs.push({ t: C.mod(want + d, 720), pm: C.isPm(want + d) }); wrongs.push({ t: C.mod(want, 720), pm: !C.isPm(want) }); }
  for (const w of wrongs) { const r = C.check(p, w, band); if (!r.ok && r.why) out.push(r.why); }
  for (const last of [null, 'minute', 'hour', 'ap', 'cross', 'hours', 'count', 'sum']) out.push(...C.hints(p, last, band));
  for (const w of wrongs) out.push(C.saidLine(p, w));
  if (p.type === 'fix') for (const w of ['minute', 'hour', 'both']) out.push({ k: `fb.fixWas.${w}` }, { k: `fb.fixNot.${w}` });
  out.push({ k: 'q.fixWhat' });
  return out.filter(x => x && x.k);
}
function check(lang, lines, where) {
  const T = table(lang);
  for (const x of lines) {
    const text = C.fill(T, x.k, x.v, true);
    assert.ok(L.GAMES['time-master'].spoken.test(x.k), `${where}: ${x.k} is not a spoken key`);
    assert.doesNotMatch(text, /\{\w+\}/, `${where}: ${x.k} has an empty place: ${text}`);
    assert.ok(L.allowedLine('time-master', lang, text), `${lang} ${where}: not a registered line: ${x.k} "${text}"`);
  }
}

test('registered: Time Master speaks in the friendly voice, its fill words are w.*, and its five-minute times are warmed', () => {
  const g = L.GAMES['time-master'];
  assert.ok(g); assert.equal(g.role, 'friendly'); assert.ok(g.fills.test('w.am'));
  for (const k of ['q.read', 'fb.k.short', 'h.k.long12', 'tb.intro.k1', 'at.3.15', 'act.wake', 'tw.pastMs', 'pa.soccer', 'ps.pack', 'tv.bus', 'q.planStart', 'fb.planForgot', 'h.planHop', 'tb.pr.plan1']) assert.ok(g.spoken.test(k), k);
  for (const k of ['ui.check', 'ed.title', 'title', 'tw.past', 'hr.3', 'w.am', 'pt.write', 'w.sp.pack', 'w.leg.bus', 'ui.planBy', 'ui.planMin']) assert.equal(g.spoken.test(k), false, k);
  // Plan Ahead's steps and legs stand in a line's places as the game's own fill-in words, never anything else
  assert.ok(g.fills.test('w.sp.pack') && g.fills.test('w.leg.toBus'));
  assert.ok(L.allowedLine('time-master', 'en', 'You forgot the 15 minutes to pack your bag.'));
  assert.ok(L.allowedLine('time-master', 'en', 'Soccer practice starts at 4 PM.'));
  assert.equal(L.allowedLine('time-master', 'en', 'You forgot the 15 minutes to call Maya.'), null);
  const warm = L.gameLines('time-master', 'en');
  assert.ok(warm.some(x => x.key === 'at.3.15' && x.text === 'quarter past three'));
  assert.ok(warm.some(x => x.key === 'at.12.30' && x.text === 'half past twelve'));
  assert.equal(warm.filter(x => x.key.startsWith('at.')).length, 144, 'every five-minute time, fixed');
  for (const x of warm) assert.equal(x.role, 'friendly');
});

test('K-2: every question, wrong-answer line, hint and shown answer is a registered line, in all 13 languages', () => {
  for (const part of C.PARTS.k2) for (let seed = 0; seed < 12; seed++) {
    const ps = C.gen('k2', part.id, { seed }).problems;
    const lines = ps.flatMap(p => linesFor(p, 'k2'));
    lines.push({ k: `tb.intro.${part.id}` }, { k: 'tb.done' }, { k: 'tb.badge' }, { k: 'tb.explorer' }, { k: 'tb.hi' }, { k: 'tb.pickBand' }, { k: 'tb.map' }, { k: 'tb.free' }, { k: 'q.pair' });
    for (let i = 1; i <= 4; i++) lines.push({ k: `tb.yay${i}` });
    for (const lang of seed < 2 ? LANGS : ['en']) check(lang, lines, `k2 ${part.id} seed ${seed}`);
  }
});

test('3-5: every line Time Bot can say is registered too (the speaker button reads it)', () => {
  for (const part of C.PARTS['35']) for (let seed = 0; seed < 8; seed++) {
    const ps = C.gen('35', part.id, { seed, pool: ['l1', 'l2', 'l3'] }).problems;
    const lines = ps.flatMap(p => linesFor(p, '35')).concat({ k: `tb.intro.${part.id}` }, { k: 'tb.master' });
    for (const lang of seed < 1 ? LANGS : ['en']) check(lang, lines, `35 ${part.id} seed ${seed}`);
  }
  // to-the-minute times: the digit template, never a colon
  const T = table('en');
  const s = C.sayTime(C.at(3, 7));
  assert.equal(C.fill(T, s.k, s.v, true), '7 minutes past 3');
  assert.ok(L.allowedLine('time-master', 'en', '7 minutes past 3'));
  assert.equal(L.allowedLine('time-master', 'en', 'Say something rude'), null, 'nothing else');
  assert.equal(L.allowedLine('time-master', 'en', 'It starts at Maya AM and ends at 9 AM. How long is that?'), null, 'only numbers and the w.* words in a place');
});
