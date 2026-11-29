// Time Master (seed-games/time-master.html, built from tools/time-master/): the core the page runs (between
// time-core:begin and time-core:end), read from the built page so what is tested is what ships.
//   - the generators: every problem of every part needs its part's skill (none is ever dropped), the same seed makes
//     the same set, seed 0 is the build prompt's own lists;
//   - elapsed time: crossing the hour, find the elapsed time, find the end, find the start;
//   - the clock: the hands are coupled, snapping follows the band, a press anywhere takes a hand;
//   - the timeline's window and hour marks;
//   - wrong answers named with the problem's own numbers, hints that follow the last mistake;
//   - stars, the set's cleaner (the game's and the server's agree), the word table in 13 languages.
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
const EN = I18N.en;
const plain = x => JSON.parse(JSON.stringify(x));
const at = C.at, d = C.digital;
const LANGS = ['en', 'en-GB', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'ru', 'ja', 'zh-Hant', 'ar', 'he'];

// ---------------------------------------------------------------- the generators
test('generators: every problem needs its part\'s skill, for 400 seeds of every part in both bands (none dropped)', () => {
  for (const band of C.BANDS) for (const part of C.PARTS[band]) for (let seed = 0; seed < 400; seed++) {
    const g = C.gen(band, part.id, { seed, pool: ['l1', 'l2', 'l3'] });
    assert.equal(g.dropped.length, 0, `${band} ${part.id} seed ${seed}: ${JSON.stringify(g.dropped[0])}`);
    assert.equal(g.problems.length, part.n, `${band} ${part.id} seed ${seed} count`);
    for (const p of g.problems) {
      assert.ok(C.skillOk(part.id, p));
      if (p.choices) assert.equal(new Set(p.choices.map(String)).size, p.choices.length, 'choices differ');
      if (p.type === 'read') { assert.equal(p.choices.length, 4); assert.ok(p.choices.includes(C.mod(p.t, 720))); }
      if (band === 'k2' && (p.type === 'read' || p.type === 'set')) { assert.equal(p.t % 30, 0); if (p.choices) assert.ok(p.choices.every(x => x % 30 === 0), 'K-2 picks only the hour and half hour'); }
    }
  }
});
test('generators: the skill check flags a problem that does not need the skill', () => {
  assert.equal(C.skillOk('l2', { type: 'read', t: at(3, 30) }), false, 'half past is not quarter past or to');
  assert.equal(C.skillOk('l3', { type: 'set', t: at(3, 45) }), false, 'a quarter is not minutes past and to');
  assert.equal(C.skillOk('k1', { type: 'read', t: at(3, 30) }), false);
  assert.equal(C.skillOk('l4', { type: 'el', a: at(9, 0), b: at(9, 0), ask: 'd' }), false, 'no time passes');
  assert.equal(C.skillOk('gr', { type: 'el', a: at(9, 0), b: at(9, 40), ask: 'd' }), false, 'Real Life tells a story');
  assert.equal(C.skillOk('k3', { type: 'part', act: 'bed', ans: 'morning' }), false, 'bed is at night');
  assert.equal(C.skillOk('k4', { type: 'order', by: 'routine', acts: ['bed', 'wake', 'brush'], ans: ['bed', 'wake', 'brush'] }), false);
  assert.equal(C.skillOk('k4', { type: 'order', by: 'routine', acts: ['breakfast', 'wake', 'brush'], ans: ['wake', 'brush', 'breakfast'] }), false, 'brushing teeth has no one place in every family\'s day');
  assert.equal(C.skillOk('k4', { type: 'next', ask: 'after', act: 'breakfast', ans: 'school', choices: ['school', 'dinner', 'wake'] }), false, 'dinner is also after breakfast');
  assert.equal(C.skillOk('l5', { type: 'bud', free: 45, items: [['homework', 30], ['reading', 25]], ans: 'yes' }), false, '55 minutes do not fit in 45');
  assert.equal(C.skillOk('l5', { type: 'est', thing: 'teeth', ans: 2, choices: [2, 20, 120] }), false, 'no guessing how long something takes');
  assert.equal(C.skillOk('l5', { type: 'prio', choices: ['homework', 'tv'], ans: 'homework' }), false, 'no judgment calls');
  assert.equal(C.skillOk('gf', { type: 'fix', t: at(4, 50), show: at(4, 50), off: 0 }), false, 'a right clock needs no fixing');
});
test('generators: the same seed makes the same set; another seed new numbers in the same shapes', () => {
  for (const band of C.BANDS) for (const part of C.PARTS[band]) {
    assert.deepEqual(plain(C.gen(band, part.id, { seed: 4242 })), plain(C.gen(band, part.id, { seed: 4242 })));
    if (part.id !== 'k3' && part.id !== 'k4') assert.notDeepEqual(plain(C.gen(band, part.id, { seed: 1 }).problems), plain(C.gen(band, part.id, { seed: 2 }).problems), `${band} ${part.id}`);
  }
  const s1 = C.setProblems({ b: '35', p: ['l2', 'l4'], n: 0, s: 77 }), s2 = C.setProblems({ b: '35', p: ['l2', 'l4'], n: 0, s: 77 });
  assert.deepEqual(plain(s1), plain(s2));
});
test('generators: seed 0 is the build prompt\'s own lists', () => {
  const times = part => plain(C.gen(part[0] === 'k' ? 'k2' : '35', part, { seed: 0 }).problems.map(p => d(p.t)));
  assert.deepEqual(times('k2'), ['3:30', '7:30', '12:30', '9:30', '6:30', '11:30', '4:30', '8:30']);
  assert.deepEqual(times('l2'), ['2:15', '5:45', '8:15', '11:45', '3:15', '6:45', '9:15', '10:45']);
  assert.deepEqual(times('l3'), ['4:05', '4:10', '4:20', '4:25', '3:07', '3:23', '3:41', '3:58']);
  const l4 = plain(C.gen('35', 'l4', { seed: 0 }).problems.map(p => [d(p.a), d(p.b), p.ask, C.elapsed(p.a, p.b)]));
  assert.deepEqual(l4, [['9:00', '9:45', 'd', 45], ['9:45', '10:20', 'd', 35], ['2:15', '3:05', 'd', 50], ['8:30', '9:10', 'e', 40], ['10:35', '11:00', 's', 25],
    ['1:20', '2:05', 'd', 45], ['3:45', '5:05', 'e', 80], ['3:20', '4:30', 's', 70], ['6:50', '7:35', 'd', 45], ['10:15', '11:10', 'e', 55]]);
  const gr = plain(C.gen('35', 'gr', { seed: 0 }).problems.map(p => [p.story, d(p.a), d(p.b), p.ask, C.elapsed(p.a, p.b)]));
  assert.deepEqual(gr, [['early', '8:05', '8:30', 'd', 25], ['lunch', '11:40', '12:15', 'd', 35], ['busTo', '7:45', '8:20', 'e', 35], ['busFrom', '7:45', '8:20', 's', 35],
    ['practice', '4:00', '5:15', 'e', 75], ['game', '2:30', '4:05', 'd', 95], ['cake', '3:20', '4:05', 'e', 45], ['dinner', '5:10', '6:00', 's', 50], ['movieEnd', '7:10', '9:00', 'e', 110], ['movieStart', '7:10', '9:00', 's', 110]]);
  const fix = C.gen('35', 'gf', { seed: 0 }).problems;
  assert.equal(d(fix[0].t), '4:50'); assert.equal(d(fix[0].show), '4:35'); assert.equal(C.fixWhat(fix[0].show, fix[0].t, fix[0].off), 'minute');
  assert.equal(d(fix[1].t), '7:45'); assert.ok(fix[1].off < 0); assert.equal(C.fixWhat(fix[1].show, fix[1].t, fix[1].off), 'hour', 'the hour hand still on the 7');
  assert.deepEqual(plain(C.gen('35', 'l5', { seed: 0 }).problems.map(p => p.type)), ['sched', 'spare', 'bud', 'when', 'leave', 'bud', 'sched', 'spare', 'when', 'leave'], 'Plan Your Day: below');
  const k4 = C.gen('k2', 'k4', { seed: 0 }).problems;
  assert.deepEqual(plain(k4[0].ans), ['wake', 'breakfast', 'school', 'dinner', 'bed'], 'the day\'s one order: nothing families do at different times');
  assert.deepEqual([k4[1].ask, k4[1].act, k4[1].ans], ['after', 'school', 'home']);
  assert.deepEqual([k4[4].ask, k4[4].act, k4[4].ans], ['before', 'breakfast', 'wake']);
  assert.deepEqual([k4[2].thing, k4[2].ans, k4[5].thing, k4[5].ans], ['song', 'short', 'schoolday', 'long']);
});

// ---------------------------------------------------------------- elapsed time
test('elapsed time: crossing the hour, and the three directions', () => {
  assert.equal(C.elapsed(at(9, 45), at(10, 20)), 35);
  assert.equal(C.elapsed(at(2, 15), at(3, 5)), 50);
  assert.equal(C.elapsed(at(23, 50), at(0, 20)), 30, 'past midnight');
  assert.deepEqual(plain(C.hourMarks(at(9, 45), at(10, 20))), [600]);
  assert.deepEqual(plain(C.hourMarks(at(15, 45), at(17, 5))), [960, 1020]);
  assert.deepEqual(plain(C.hourMarks(at(9, 0), at(9, 45))), []);
  assert.equal(C.crossesHour(at(9, 30), at(10, 0)), false, 'ending on the hour does not cross it');
  assert.equal(C.crossesHour(at(6, 50), at(7, 35)), true);
  // find the elapsed time, the end, the start
  const pd = { type: 'el', a: at(9, 45), b: at(10, 20), ask: 'd', ap: true };
  assert.equal(C.check(pd, 35).ok, true); assert.equal(C.check(pd, 25).ok, false);
  const pe = { type: 'el', a: at(8, 30), b: at(9, 10), ask: 'e', ap: true };
  assert.equal(C.check(pe, { t: at(9, 10), pm: false }).ok, true);
  assert.equal(C.check(pe, { t: at(9, 10), pm: true }).ok, false, 'AM, not PM');
  assert.equal(C.check(pe, { t: at(9, 10), pm: true }).last, 'ap');
  const ps = { type: 'el', a: at(15, 20), b: at(16, 30), ask: 's', ap: true };
  assert.equal(C.check(ps, { t: at(3, 20), pm: true }).ok, true);
  const w = C.check(ps, { t: at(2, 20), pm: true });
  assert.equal(w.ok, false); assert.equal(w.why.k, 'fb.elHour', 'the minutes are right, the hour is not');
  const start = { type: 'el', a: at(15, 45), b: at(17, 5), ask: 'e', ap: true };   // 3:45 plus 1 h 20 min
  assert.equal(C.check(start, { t: at(5, 5), pm: true }).ok, true);
});

// ---------------------------------------------------------------- the clock
test('clock: the hands are coupled, snapping follows the band, a press takes the nearer hand', () => {
  // the minute hand carries the hour: 3:50 turned on to the 2 (10 minutes) is 4:10, back again is 3:50
  assert.equal(d(C.dragTo(at(3, 50), 'minute', 60, 1)), '4:10');
  assert.equal(d(C.dragTo(at(4, 10), 'minute', 300, 1)), '3:50');
  // the hour hand never moves the minutes: dragged anywhere, only the hour changes
  assert.equal(d(C.dragTo(at(3, 0), 'hour', 97.5, 1)), '3:00');
  assert.equal(d(C.dragTo(at(6, 30), 'hour', 200, 5)), '6:30', '6:30 dragged near the 7 stays 6:30 (its hand is half way)');
  assert.equal(d(C.dragTo(at(6, 30), 'hour', 228, 5)), '7:30');
  // 3-5's free clock snaps to the minute; K-2 to the hour and the half hour
  assert.equal(d(C.dragTo(at(3, 0), 'minute', 43, 1)), '3:07');
  assert.equal(d(C.dragTo(at(3, 0), 'minute', 43, 30)), '3:00');
  assert.equal(d(C.dragTo(at(3, 0), 'minute', 170, 30)), '3:30');
  assert.equal(d(C.dragTo(at(3, 0), 'hour', 100, 30)), '3:00', 'K-2: the hour hand keeps the minutes too');
  for (let deg = 0; deg < 360; deg += 7) assert.equal(C.dragTo(at(5, 30), 'minute', deg, 30) % 30, 0);
  // the hands' angles: the hour hand moves through its hour
  assert.deepEqual(plain(C.handAngles(at(7, 45))), { minute: 270, hour: 232.5 });
  // a press near the hour hand takes it; beyond its tip, or nearer the minute hand, the minute hand
  assert.equal(C.handFor(at(3, 0), 92, 0.4), 'hour');
  assert.equal(C.handFor(at(3, 0), 5, 0.4), 'minute');
  assert.equal(C.handFor(at(3, 0), 120, 0.9), 'minute', 'out at the rim the long hand');
  assert.equal(C.handFor(at(12, 0), 2, 0.75), 'minute', 'both on 12, out along them: the long hand');
  assert.equal(C.handFor(at(12, 0), 2, 0.3), 'hour', 'both on 12, close in: the short hand');
});
test('timeline: the window is whole hours around the interval, at least two hours', () => {
  assert.deepEqual(plain(C.windowFor(at(9, 45), at(10, 20))), [540, 660]);
  assert.deepEqual(plain(C.windowFor(at(15, 45), at(17, 5))), [900, 1080]);
  assert.deepEqual(plain(C.windowFor(at(10, 35), at(11, 0))), [600, 720], 'an end on the hour still has room after it');
  for (const p of C.gen('35', 'l4', { seed: 9 }).problems.concat(C.gen('35', 'gr', { seed: 9 }).problems)) {
    assert.ok(p.win[0] <= p.a && p.a + C.elapsed(p.a, p.b) < p.win[1], `${d(p.a)} to ${d(p.b)} fits its window`);
    for (const m of C.hourMarks(p.a, p.b)) assert.equal(m % 60, 0);
  }
});

// ---------------------------------------------------------------- feedback and hints
test('wrong answers: the line names the mistake with the problem\'s own numbers', () => {
  const T = EN, say = (r) => C.fill(T, (r.full || r.why).k, (r.full || r.why).v);   // the line with the answer shown
  // 3:45 read as 3:15: quarter to, not quarter past
  let r = C.check({ type: 'read', t: at(3, 45) }, at(3, 15), '35');
  assert.equal(say(r), 'The long hand is on the 9. That is 45 minutes past, so it is quarter to 4, not quarter past.');
  // 3:15 picked as 3:03 (the number read as minutes)
  r = C.check({ type: 'read', t: at(3, 15) }, at(3, 3), '35');
  assert.match(say(r), /on the 3, but that means 15 minutes, not 3/);
  // 7:45 read as 8:45: the hour hand is almost at the 8
  r = C.check({ type: 'read', t: at(7, 45) }, at(8, 45), '35');
  assert.match(say(r), /almost at the 8, so it is still 7 o'clock/); assert.equal(r.last, 'hour');
  // set the clock: 4:20 for 4:50
  r = C.check({ type: 'set', t: at(4, 50) }, { t: at(4, 20), pm: false }, '35');
  assert.equal(say(r), 'The long hand is on the 4. That is 20 minutes. It should be on the 10 for 50 minutes.');
  // elapsed time taken away without crossing the hour: 9:45 to 10:20 as 25
  r = C.check({ type: 'el', a: at(9, 45), b: at(10, 20), ask: 'd', ap: true }, 25);
  assert.equal(say(r), 'Taking the minutes away misses the hour. From 9:45 to 10:00 is 15 minutes, and 10:00 to 10:20 is 20 more.');
  // find the end, 40 minutes after 8:30, set at 9:20
  r = C.check({ type: 'el', a: at(8, 30), b: at(9, 10), ask: 'e', ap: true }, { t: at(9, 20), pm: false });
  assert.equal(say(r), 'You set 9:20 AM. That is 50 minutes after the start, but it should be 40 minutes.');
  // K-2: the short hand
  r = C.check({ type: 'read', t: at(3, 0) }, at(4, 0), 'k2');
  assert.equal(say(r), 'Look at the short hand. It points to the 3.');
  // a budget: 30 + 45 = 75 > 60
  r = C.check({ type: 'bud', free: 60, items: [['homework', 30], ['practice', 45]], ans: 'no' }, 'yes');
  assert.equal(say(r), "Add them: 30 plus 45 is 75 minutes. That is more than 60, so both don't fit.");
  // leaving on time: 8:30 school, 20 minute walk, set at 8:30
  r = C.check({ type: 'leave', school: at(8, 30), walk: 20, ready: 10, ask: 'leave', t: at(8, 10), ap: true }, { t: at(8, 30), pm: false });
  assert.equal(say(r), 'That is when school starts. Take away the 20 minutes of walking.');
  // nothing entered is not a try
  r = C.check({ type: 'set', t: at(4, 50) }, null, '35');
  assert.equal(r.empty, true); assert.equal(r.why.k, 'fb.nothing');
});
test('hints: the problem\'s numbers, and the first one follows the last mistake', () => {
  const T = EN, txt = h => C.fill(T, h.k, h.v);
  const p = { type: 'read', t: at(3, 45) };
  assert.equal(txt(C.hints(p, 'minute', '35')[0]), 'The long hand is on the 9. Count back from 12: 15 minutes to the hour, quarter to 4.');
  assert.equal(txt(C.hints(p, 'hour', '35')[0]), 'After the half hour, the short hand is near the 4, but the hour is still 3.');
  assert.equal(C.hints(p, null, '35').length, 3);
  const el = { type: 'el', a: at(9, 45), b: at(10, 20), ask: 'd', ap: true };
  assert.equal(txt(C.hints(el, 'cross')[0]), 'Hop from 9:45 to 10:00. That is 15 minutes.');
  assert.equal(txt(C.hints(el, 'hours')[0]), 'Then from 10:00 to 10:20 is 20 minutes. Add 15 minutes to that.');
  const e = { type: 'el', a: at(15, 45), b: at(17, 5), ask: 'e', ap: true };
  assert.equal(txt(C.hints(e, 'hours')[0]), 'Start at 3:45. Hop on 1 hours first, then add 20 minutes.');
  assert.equal(C.hints(e, 'ap')[0].k, 'h.ap', 'an AM/PM slip gets the AM/PM hint first');
  const k = { type: 'read', t: at(6, 30) };
  assert.equal(txt(C.hints(k, 'hour', 'k2')[0]), 'The short hand is halfway between the 6 and the next number.');
  assert.equal(txt(C.hints(k, 'minute', 'k2')[0]), "The long hand shows the minutes. On the 12 it is o'clock. On the 6 it is half past.", 'after a long hand slip: what the long hand tells');
  assert.equal(txt(C.hints(k, null, 'k2')[0]), 'The long hand points down to the 6 for half past.', 'before any answer: the level\'s first step');
});
test('Hint after a mistake: the next step of that mistake\'s ladder, beside its feedback, never the level\'s first hint again', () => {
  const txt = ls => ls.map(h => C.fill(EN, h.k, h.v)).join(' ');
  // K-2 O'clock: 3:00 read as 3:30 (the long hand). The feedback says the long hand is on the 12 for o'clock.
  const p = { type: 'read', t: at(3, 0) }, pick = at(3, 30), why = C.check(p, pick, 'k2');
  assert.equal(why.ok, false); assert.equal(why.why.k, 'fb.k.longTry'); assert.equal(why.full.k, 'fb.k.long12');
  const ladder = [0, 1, 2, 3].map(i => C.hintLines(p, why.last, 'k2', pick, i, why.why));
  assert.equal(txt(ladder[0]), "You picked 3:30. The long hand shows the minutes. On the 12 it is o'clock. On the 6 it is half past.");
  assert.equal(txt(ladder[1]), 'You picked 3:30. The short hand points right at the 3.');
  assert.equal(txt(ladder[2]), 'You picked 3:30. Look at the long hand first, then the short hand.');
  assert.deepEqual(ladder[3], ladder[2], 'the last step stays');
  for (const l of ladder) assert.ok(!l.some(h => h.k === 'h.k.long12'), 'never "The long hand points to the 12 for o\'clock." after that very mistake');
  // the short hand: 3:00 read as 4:00
  const why2 = C.check(p, at(4, 0), 'k2');
  assert.equal(why2.why.k, 'fb.k.shortTry'); assert.equal(why2.full.k, 'fb.k.short');
  assert.equal(txt(C.hintLines(p, why2.last, 'k2', at(4, 0), 0, why2.why)), 'You picked 4:00. The short hand shows the hour. The hour is 3.');
  // before any answer: the general ladder, the level's hint first
  assert.equal(txt(C.hintLines(p, null, 'k2', undefined, 0)), "The long hand points to the 12 for o'clock.");
  assert.equal(txt(C.hintLines(p, null, 'k2', undefined, 1)), 'The short hand points right at the 3.');
  // 3-5: the first miss's line never says the hour ("Which number has it just passed?"), so the first Hint is the
  // step it held back ("the short hand has just gone past the 3, so the hour is 3"); the full line restates that step,
  // so after it the step is left out
  const r = { type: 'read', t: at(3, 20) }, w3 = C.check(r, at(4, 20), '35');
  assert.equal(w3.why.k, 'fb.hourTry'); assert.equal(w3.full.k, 'fb.hourIs');
  assert.doesNotMatch(C.fill(EN, w3.why.k, w3.why.v), /\b3\b/, 'the first miss does not say the hour');
  const after = [0, 1, 2].map(i => C.hintLines(r, w3.last, '35', at(4, 20), i, w3.why).map(h => h.k));
  assert.deepEqual(after.map(ks => ks[1]), ['h.hourAfter', 'h.count5', 'h.say']);
  const afterFull = [0, 1, 2].map(i => C.hintLines(r, w3.last, '35', at(4, 20), i, w3.full).map(h => h.k));
  assert.ok(afterFull.every(ks => !ks.includes('h.hourAfter')), 'not said twice');
  assert.deepEqual(afterFull.map(ks => ks[1]), ['h.count5', 'h.say', 'h.say']);
  // Order your day: the feedback already names the picture, so it is not said back again; the next step is the day
  const o = { type: 'order', by: 'routine', acts: ['dinner', 'school', 'breakfast'], ans: ['breakfast', 'school', 'dinner'] }, wo = C.check(o, ['breakfast', 'dinner', 'school'], 'k2');
  assert.equal(wo.why.k, 'fb.k.orderNext');
  assert.equal(txt(C.hintLines(o, wo.last, 'k2', ['breakfast', 'dinner', 'school'], 0, wo.why)), 'Think of a day: wake up, eat breakfast, go to school, come home, eat dinner, go to bed.');
  // what comes after: "Which picture comes next" is the feedback, so the hint is the day itself
  const n = { type: 'next', ask: 'after', act: 'school', ans: 'home', choices: ['home', 'wake', 'breakfast'] }, wn = C.check(n, 'wake', 'k2');
  assert.equal(txt(C.hintLines(n, wn.last, 'k2', 'wake', 0, wn.why)), 'Think of a day: wake up, eat breakfast, go to school, come home, eat dinner, go to bed.');
  assert.equal(txt(C.hintLines(n, null, 'k2', undefined, 0)), 'Think about your day. What happens next?');
});
test('words: times said in English, and every five-minute time is a fixed line', () => {
  const T = EN;
  assert.equal(C.phrase(at(3, 15), T), 'quarter past three');
  assert.equal(C.phrase(at(7, 45), T), 'quarter to eight');
  assert.equal(C.phrase(at(12, 30), T), 'half past twelve');
  assert.equal(C.phrase(at(4, 25), T), 'twenty-five past four');
  assert.equal(C.phrase(at(4, 50), T), 'ten to five');
  assert.equal(C.phrase(at(3, 7), T), '7 minutes past three');
  assert.equal(C.phrase(at(3, 58), T), '2 minutes to four');
  assert.equal(C.phrase(at(11, 0), T), "eleven o'clock");
  for (const l of LANGS) for (let h = 1; h <= 12; h++) for (let m = 0; m < 60; m += 5) assert.ok(I18N[l][`at.${h}.${String(m).padStart(2, '0')}`], `${l} at.${h}.${m}`);
  assert.equal(C.fill(T, 'q.elE', { a: { time: at(8, 30), ap: true }, n: { len: 75 } }), 'It starts at 8:30 AM and lasts 1 hour 15 minutes. When does it end? Set the end clock.');
  assert.equal(C.fill(T, 'q.elE', { a: { time: at(8, 30), ap: true }, n: { len: 75 } }, true), 'It starts at 8 30 AM and lasts 1 hour 15 minutes. When does it end? Set the end clock.');
  assert.equal(C.fill(T, 'q.elE', { a: { time: at(15, 0), ap: true }, n: { len: 40 } }, true), 'It starts at 3 PM and lasts 40 minutes. When does it end? Set the end clock.');
});

// ---------------------------------------------------------------- stars and sets
test('stars: 3 first time, 2 after one slip or hint, 1 after more, 0 for an answer shown', () => {
  assert.equal(C.starsFor(true, 0, 0), 3); assert.equal(C.starsFor(true, 1, 0), 2); assert.equal(C.starsFor(true, 0, 1), 2);
  assert.equal(C.starsFor(true, 1, 2), 1); assert.equal(C.starsFor(false, 2, 0), 0);
});
test('a set: band and parts, counts, a seed; never Beat the Clock; the server\'s cleaner agrees', async () => {
  const G = await import('../../server/services/game-sets.js');
  const ok = [{ b: 'k2', p: ['k1', 'k2', 'gm', 'gf'], n: 0, s: 0 }, { b: '35', p: ['l4', 'gr'], n: 6, s: 123, d: 1 }, { b: '35', p: ['l1', 'l2', 'l3', 'l4', 'l5', 'gm', 'gf', 'gr'], n: 12, s: 999999 }];
  for (const it of ok) { assert.deepEqual(plain(C.cleanItem(it)), it); assert.deepEqual(G.cleanTimeItems([it]), [it]); }
  assert.deepEqual(plain(C.cleanItem({ b: '35', p: ['gr', 'l1'] })), { b: '35', p: ['l1', 'gr'], n: 0, s: 0 }, 'parts in the game\'s order');
  const bad = [{ b: '35', p: ['gb'] }, { b: 'k2', p: ['l1'] }, { b: '35', p: [] }, { b: '68', p: ['l1'] }, { b: '35', p: ['l1', 'l1'] }, { b: '35', p: ['l1'], n: 2 }, { b: '35', p: ['l1'], n: 13 },
    { b: '35', p: ['l1'], s: -1 }, { b: '35', p: ['l1'], s: 1.5 }, { b: '35', p: ['l1'], d: 2 }, { b: '35', p: ['l1'], t: 'free text' }, null, 'x', [{ b: '35', p: ['l1'] }]];
  for (const it of bad) { assert.equal(C.cleanItem(it), null, JSON.stringify(it)); assert.equal(G.cleanTimeItems([it]), null, JSON.stringify(it)); }
  assert.equal(G.cleanTimeItems([ok[0], ok[1]]), null, 'one item a set');
  assert.equal(C.setTotal({ b: '35', p: ['l1', 'l4'], n: 0, s: 0 }), 18);
  assert.equal(C.setTotal({ b: 'k2', p: ['k1', 'gf'], n: 5, s: 3 }), 10);
  assert.equal(G.sizeOf('time-master', [{ b: '35', p: ['l1', 'l4'], n: 0, s: 0 }]), 18);
  assert.equal(G.labelOf('time-master', [{ b: '35', p: ['l2', 'l4'], n: 0, s: 0 }]), 'Time Master, grades 3-5: Quarter past and quarter to, Elapsed time (18 problems)');
  assert.equal(G.labelOf('time-master', [{ b: 'k2', p: ['k1'], n: 4, s: 0, d: 1 }]), "Time Master, grades K-2: O'clock (4 problems, different for each student)");
});

// ---------------------------------------------------------------- the word table
test('words: 13 languages, every key\'s placeholders as in English, no em or en dashes', () => {
  const keys = Object.keys(EN);
  for (const l of LANGS) {
    assert.ok(I18N[l], l);
    for (const [k, v] of Object.entries(I18N[l])) {
      if (k.startsWith('at.')) continue;
      assert.ok(k in EN || /^mng\.\d+$/.test(k), `${l} has an extra key ${k}`);
      if (!(k in EN)) continue;
      const want = new Set((EN[k].match(/\{\w+\}/g) || [])), got = new Set((v.match(/\{\w+\}/g) || []));
      const extra = k.startsWith('tw.') ? ['{h}', '{n}', '{m}', '{t}', '{hd}', '{nd}', '{d}', '{tg}'] : [];
      for (const x of got) assert.ok(want.has(x) || extra.includes(x), `${l} ${k}: ${x} is not in English`);
      if (!/^(hr|mn|tw)\./.test(k)) for (const x of want) assert.ok(got.has(x), `${l} ${k}: ${x} missing`);
      assert.doesNotMatch(v, /[–—]/, `${l} ${k} has a dash`);
    }
    if (l !== 'en' && l !== 'en-GB') {
      const missing = keys.filter(k => !(k in I18N[l]));
      assert.deepEqual(missing, [], `${l} is missing keys`);
    }
  }
  assert.doesNotMatch(HTML, /[–—]/);
});

// ---------------------------------------------------------------- the file
test('the page is the build of tools/time-master/src (no drift), under 2 MB, and the scanner passes it with nothing to note', async () => {
  const { build } = await import('../../tools/time-master/build.mjs');
  assert.equal(build(), HTML, 'run node tools/time-master/build.mjs');
  assert.ok(Buffer.byteLength(HTML) < 1024 * 1024, 'well under the 2 MB limit');
  const { scanVersion } = await import('../../server/services/scanner.js');
  const r = scanVersion(HTML);
  assert.equal(r.status, 'pass'); assert.deepEqual(r.issues, []);
  assert.doesNotMatch(HTML, /speechSynthesis|confirm\(|alert\(|leaderboard/i, 'no device voice, no confirm or alert, no leaderboard');
  assert.doesNotMatch(HTML.replace(/\/\* time-qr:begin \*\/[\s\S]*?\/\* time-qr:end \*\//, ''), /<img\b|\.jpe?g|\.png/i, 'no photos: every picture is drawn');
});

// ---------------------------------------------------------------- the owner's playthrough (28 Nov): setting the clock
test('free minutes: the long hand settles on the whole minute in every band and level; the time line keeps fives where the answer is on one', () => {
  const steps = (band, part) => [...new Set(C.gen(band, part, { seed: 0 }).problems.filter(p => ['set', 'fix', 'leave', 'el'].includes(p.type) && !(p.type === 'el' && p.ask === 'd')).map(p => C.stepFor(band, p)))];
  for (const part of ['k1', 'k2', 'gf']) assert.deepEqual(steps('k2', part), [1], `K-2 ${part}`);
  for (const part of ['l1', 'l2', 'l3', 'l4', 'gr', 'l5', 'gf']) assert.deepEqual(steps('35', part), [1], `3-5 ${part}`);
  assert.equal(C.stepFor('35', null), 1); assert.equal(C.stepFor('k2', null), 1, 'the free clocks too');
  // a release lands on a whole minute wherever the finger stops; 29 minutes' worth is 29 (the check is what is fair)
  for (let deg = 0.4; deg < 360; deg += 1.7) {
    const t = C.handDrag(at(6, 0), 'minute', C.rawOf(at(6, 0), 'minute'), deg, 1, 720).t;
    assert.equal(C.minute(t), Math.round(deg / 6) % 60, `${deg} degrees: ${t}`);
  }
  for (const [m, want] of [[29, 29], [31.4, 31], [44.6, 45], [3, 3]]) assert.equal(C.minute(C.dragTo(at(7, 0), 'minute', m * 6, 1)), want);
  // the time line: five minutes, one when the answer is not on a five
  assert.equal(C.lineStep('35', { type: 'el', a: at(3, 0), b: at(3, 7), ask: 'e' }), 1);
  assert.equal(C.lineStep('35', { type: 'el', a: at(3, 0), b: at(3, 40), ask: 'e' }), 5);
});
test('the 2-minute tolerance: only for answers on an hour, half, quarter or five whose skill is not to the minute', () => {
  const T = EN, say = r => C.fill(T, (r.full || r.why).k, (r.full || r.why).v);
  // coarse answers (K-2, 3-5 levels 1 and 2, any answer on a five outside Minutes past and to): within 2 minutes is right
  for (const [band, p] of [['k2', { type: 'set', t: at(6, 30), part: 'k2' }], ['k2', { type: 'set', t: at(7, 0), part: 'k1' }], ['35', { type: 'set', t: at(6, 30), part: 'l1' }], ['35', { type: 'set', t: at(4, 45), part: 'l2' }], ['35', { type: 'set', t: at(4, 50), part: 'gm' }]]) {
    assert.equal(C.tolFor(band, p), 2, `${band} ${p.part}`);
    for (const dm of [-2, -1, 1, 2]) {
      const r = C.check(p, { t: C.mod(p.t + dm, 720), pm: false }, band);
      assert.deepEqual([r.ok, r.near, r.at], [true, true, C.mod(p.t, 720)], `${band} ${p.part} ${dm}: right, the hands go to ${d(p.t)}`);
    }
    assert.deepEqual({ ...C.check(p, { t: p.t, pm: false }, band) }, { ok: true }, 'exact is plain right');
    for (const dm of [-3, 3, 15]) assert.equal(C.check(p, { t: C.mod(p.t + dm, 720), pm: false }, band).ok, false, `${dm} off is wrong`);
  }
  // K-2: a quarter is still wrong, with K-2's own line
  assert.equal(C.check({ type: 'set', t: at(7, 30), part: 'k2' }, { t: at(7, 15), pm: false }, 'k2').why.k, 'fb.k.setLong6');
  // to the minute: Minutes past and to (even on a five), and any answer not on a five: exact; 1 or 2 off is "So close!"
  const p37 = { type: 'set', t: at(3, 7), part: 'l3' }, p35 = { type: 'set', t: at(3, 35), part: 'l3' }, g37 = { type: 'set', t: at(3, 7), part: 'gm' };
  for (const p of [p37, p35, g37]) {
    assert.equal(C.tolFor('35', p), 0);
    for (const dm of [-2, -1, 1, 2]) { const r = C.check(p, { t: p.t + dm, pm: false }, '35'); assert.equal(r.ok, false); assert.equal(r.why.k, dm < 0 ? 'fb.closeOn' : 'fb.closeBack'); }
    assert.notEqual(C.check(p, { t: p.t + 3, pm: false }, '35').why.k, 'fb.closeBack', 'three off is not close');
  }
  assert.equal(say(C.check(p37, { t: at(3, 6), pm: false }, '35')), 'So close! Your clock says 3:06. Turn the long hand one small step on.');
  // Fix the Clock: the same rule, and a short hand left off its hour is still wrong
  const fx = { type: 'fix', t: at(4, 50), show: at(4, 20), part: 'gf' };
  assert.equal(C.check(fx, { t: at(4, 49), pm: false }, '35').ok, true);
  assert.equal(C.check(fx, { t: at(4, 50), pm: false, off: 1 }, '35').why.k, 'fb.fixOff');
  // elapsed time and leaving (AM and PM): on a five, 2 off is right; the wrong half of the day is not; 3:07 is exact
  const pe = { type: 'el', a: at(8, 30), b: at(9, 10), ask: 'e', ap: true, part: 'l4' };
  assert.deepEqual({ ...C.check(pe, { t: at(9, 9), pm: false }, '35') }, { ok: true, near: true, at: at(9, 10) });
  assert.equal(C.check(pe, { t: at(9, 10), pm: true }, '35').full.k, 'fb.wantAm');
  assert.equal(C.check(pe, { t: at(9, 5), pm: false }, '35').ok, false);
  const p7 = { type: 'el', a: at(15, 0), b: at(15, 7), ask: 'e', ap: true, part: 'l4' };
  assert.equal(C.check(p7, { t: at(3, 8), pm: true }, '35').why.k, 'fb.closeBack', 'an elapsed end not on a five is exact');
  const lv = { type: 'leave', school: at(8, 30), walk: 20, ready: 10, ask: 'leave', t: at(8, 10), ap: true, part: 'l5' };
  assert.equal(C.check(lv, { t: at(8, 12), pm: false }, '35').ok, true);
  assert.equal(C.check(lv, { t: at(8, 13), pm: false }, '35').ok, false);
  // the praise line for a near answer says the exact time
  assert.equal(C.fill(T, 'fb.exactAt', { x: { time: at(6, 30) } }), 'It is 6:30. Look where the hands are now.');
  // a near answer has its own praise (never one that says the clock was exact), in every language
  for (const k of ['tb.near1', 'tb.near2', 'tb.near3']) {
    assert.doesNotMatch(T[k], /exact/i, k);
    for (const l of Object.keys(I18N)) { assert.ok(I18N[l][k], `${k} in ${l}`); if (l !== 'en' && l !== 'en-GB') assert.notEqual(I18N[l][k], EN[k], `${k} translated in ${l}`); }
    assert.equal(Object.keys(I18N).length, 13);
  }
});
test('smooth drag: the hands are drawn exactly under the pointer (never rounded); only the time snaps', () => {
  // the long hand, sampled all the way round from 6:00 at uneven angles: drawn at the pointer, the short hand in proportion
  for (const step of [1]) {
    let t = at(6, 0), raw = C.rawOf(t, 'minute');
    for (let deg = 3.3; deg < 360; deg += 7.9) {
      const r = C.handDrag(t, 'minute', raw, deg, step, 720); ({ t, raw } = r);
      assert.ok(Math.abs(r.ang.minute - deg) < 1e-9, `long hand at ${deg}, drawn at ${r.ang.minute}`);
      assert.ok(Math.abs(r.ang.hour - (180 + deg / 12)) < 1e-9, `short hand in proportion at ${deg}: ${r.ang.hour}`);
      assert.equal(C.minute(t) % step, 0, 'the time is on the step');
    }
  }
  // the short hand: drawn at the pointer, the long hand still; the minutes kept
  let t = at(6, 20), raw = C.rawOf(t, 'hour');
  for (const deg of [191.3, 197.7, 204.1, 222.9, 241.4]) {
    const r = C.handDrag(t, 'hour', raw, deg, 1, 720); ({ t, raw } = r);
    assert.ok(Math.abs(r.ang.hour - deg) < 1e-9); assert.equal(r.ang.minute, 120); assert.equal(C.minute(t), 20);
  }
  // past 12: the long hand carries the hour on (and AM into PM), and back
  t = at(11, 45); raw = C.rawOf(t, 'minute');
  for (const deg of [280, 320, 355, 5, 40, 90]) ({ t, raw } = C.handDrag(t, 'minute', raw, deg, 1, 1440));
  assert.equal(t, at(12, 15), '11:45 AM on past 12 to 12:15 PM');
  for (const deg of [40, 5, 355, 300, 270]) ({ t, raw } = C.handDrag(t, 'minute', raw, deg, 1, 1440));
  assert.equal(t, at(11, 45), 'back past 12 to 11:45 AM');
});
test('the hour hand never moves the minutes; the minute hand carries the hour (and AM into PM)', () => {
  for (let m = 0; m < 60; m += 1) for (let deg = 0; deg < 360; deg += 11) {
    const t0 = at(6, m), r = C.handDrag(t0, 'hour', C.rawOf(t0, 'hour'), deg, 5, 720);
    assert.equal(C.minute(r.t), m, `6:${m} with the hour hand at ${deg}`);
  }
  // a drag in small steps from 6:30 to the 9: 9:30, minutes untouched all the way
  let t = at(6, 30), raw = C.rawOf(t, 'hour');
  for (let deg = 195; deg <= 285; deg += 3) { ({ t, raw } = C.handDrag(t, 'hour', raw, deg, 5, 720)); assert.equal(C.minute(t), 30); }
  assert.equal(d(t), '9:30');
  // with AM and PM the hour hand goes on past 12 into PM
  t = at(11, 15); raw = C.rawOf(t, 'hour');
  for (const deg of [340, 350, 0, 10, 20, 37]) ({ t, raw } = C.handDrag(t, 'hour', raw, deg, 5, 1440));
  assert.equal(t, at(13, 15), '11:15 AM on to 1:15 PM');
  // the minute hand: once round from 11:50 PM is 12:50 AM (the day goes on), back again is 11:50 PM
  t = at(23, 50); raw = C.rawOf(t, 'minute');
  for (const deg of [330, 0, 60, 120, 180, 240, 300]) ({ t, raw } = C.handDrag(t, 'minute', raw, deg, 5, 1440));
  assert.equal(t, at(0, 50));
  for (const deg of [240, 180, 120, 60, 0, 300]) ({ t, raw } = C.handDrag(t, 'minute', raw, deg, 5, 1440));
  assert.equal(t, at(23, 50));
});
test('overlapping hands: each has its own place to grab (the short hand within its length, the long hand towards the rim)', () => {
  // 12:00, both hands up: near the middle or along the short hand takes the short hand, out towards the rim the long one
  assert.equal(C.handFor(at(12, 0), 0, 0.1), 'hour');
  assert.equal(C.handFor(at(12, 0), 0, 0.3), 'hour');
  assert.equal(C.handFor(at(12, 0), 5, 0.5), 'hour');
  assert.equal(C.handFor(at(12, 0), 0, 0.7), 'minute');
  assert.equal(C.handFor(at(12, 0), 355, 0.9), 'minute');
  // 3:15: both near the 3
  assert.equal(C.handFor(at(3, 15), 95, 0.35), 'hour');
  assert.equal(C.handFor(at(3, 15), 90, 0.8), 'minute');
  // apart, a press near one hand takes it wherever along it
  assert.equal(C.handFor(at(3, 0), 0, 0.45), 'minute', 'on the long hand, inside the short hand\'s reach');
  assert.equal(C.handFor(at(3, 0), 90, 0.45), 'hour');
});

// ---------------------------------------------------------------- hints, praise, stars
test('hints follow the last mistake with its own numbers, for every kind of problem', () => {
  const T = EN, txt = ls => ls.map(h => C.fill(T, h.k, h.v)).join(' ');
  const spare = C.gen('35', 'l5', { seed: 0 }).problems[1];
  assert.equal(txt(C.hintLines(spare, 'sum', '35', 35, 0)), 'You picked 35 minutes. First find how many minutes there are from 4:10 PM to 4:45 PM.');
  const bud = { type: 'bud', free: 60, items: [['homework', 30], ['practice', 45]], ans: 'no' };
  assert.match(txt(C.hintLines(bud, 'sum', '35', 'yes', 0)), /^You said 30 and 45 minutes both fit\. .*30.*45/);
  const ord = { type: 'order', by: 'routine', acts: ['bath', 'wake', 'brush'], ans: ['wake', 'brush', 'bath'] };
  assert.match(txt(C.hintLines(ord, 'order', 'k2', ['wake', 'bath', 'brush'], 0)), /^Picture number 2 is not in the right place yet\./);
  const set = { type: 'set', t: at(4, 50) };
  const r = C.check(set, { t: at(4, 20), pm: false }, '35');
  assert.match(txt(C.hintLines(set, r.last, '35', { t: at(4, 20), pm: false }, 0)), /^Your clock says 4:20\. The long hand/);
  const read = { type: 'read', t: at(3, 45) };
  assert.match(txt(C.hintLines(read, 'minute', '35', at(3, 15), 0)), /^You picked 3:15\. The long hand is on the 9/);
  assert.match(txt(C.hintLines({ type: 'el', a: at(9, 45), b: at(10, 20), ask: 'd', ap: true }, 'cross', '35', 25, 0)), /^You picked 25 minutes\. Hop from 9:45 to 10:00/);
  assert.match(txt(C.hintLines({ type: 'sched', start: at(15, 30), items: [['homework', 40], ['practice', 60], ['free', 60]], by: at(18, 0), ans: 'yes' }, 'sum', '35', 'no', 0)), /^You said the plan does not fit before 6:00 PM\./);
  // before any mistake the hint is the hint alone
  assert.equal(C.hintLines(read, null, '35', undefined, 0).length, 1);
});
test('praise by task: reading, setting, ordering, budgeting, schedule, estimate, elapsed time, fixing and planning ahead, in all 13 languages', () => {
  const seen = new Map();
  for (const b of C.BANDS) for (const part of C.PARTS[b]) for (const p of C.gen(b, part.id, { seed: 3 }).problems) {
    const k = C.praiseOf(p, 0).k;
    seen.set(C.taskOf(p), k);
    if (p.type !== 'read' && p.type !== 'pair' && p.type !== 'dread') assert.notEqual(EN[k], 'Great clock reading!', `${p.type} is not praised for reading`);
  }
  assert.deepEqual([...seen.keys()].sort(), ['bud', 'el', 'est', 'fix', 'next', 'order', 'part', 'plan', 'read', 'sched', 'set']);
  const texts = new Set();
  for (const k of C.PRAISE) for (let i = 1; i <= 3; i++) {
    for (const l of LANGS) assert.ok(I18N[l][`tb.pr.${k}${i}`] || I18N.en[`tb.pr.${k}${i}`], `${l} tb.pr.${k}${i}`);
    texts.add(EN[`tb.pr.${k}${i}`]);
  }
  assert.equal(texts.size, 33, 'every line its own');
  assert.equal(EN[C.praiseOf({ type: 'bud' }, 0).k], 'Good budgeting!');
  assert.equal(EN[C.praiseOf({ type: 'set' }, 0).k], 'You set the clock just right!');
});
test('hub stars: one rule, the share of a part\'s stars (3 at 90%, 2 at 70%, 1 for finishing)', () => {
  assert.equal(C.starRating(15, 18), 2, '83%: 2 stars'); assert.equal(C.starRating(24, 30), 2, '80%: 2 stars, the same rule');
  assert.equal(C.starRating(27, 30), 3); assert.equal(C.starRating(17, 18), 3); assert.equal(C.starRating(21, 30), 2); assert.equal(C.starRating(20, 30), 1);
  assert.equal(C.starRating(0, 24), 1, 'finished, even with no stars'); assert.equal(C.starRating(0, 0), 0, 'never finished');
  assert.equal(EN['ui.starsOf'], '{n} of {m} stars');
});

// ---------------------------------------------------------------- reading a digital clock
test('digital reading: a digital clock face to set the analog clock from, to match, and to pick the analog clock or the words for', () => {
  for (const [b, part] of [['k2', 'k1'], ['k2', 'k2'], ['35', 'l1'], ['35', 'l2'], ['35', 'l3']]) {
    const ps = C.gen(b, part, { seed: 0 }).problems;
    assert.ok(ps.some(p => p.type === 'dread'), `${part}: pick the analog clock for a digital face`);
    assert.ok(ps.some(p => p.type === 'set' && p.show === 'face'), `${part}: set the analog clock from a digital face`);
    for (const p of ps.filter(x => x.type === 'dread')) {
      assert.ok(C.skillOk(part, p)); assert.equal(p.choices.length, 4); assert.ok(p.choices.includes(p.t));
      if (b === 'k2') { assert.notEqual(p.show, 'words', 'K-2 picks a clock, never words'); assert.ok(p.choices.every(x => x % 30 === 0)); }
    }
  }
  assert.ok(C.gen('35', 'l2', { seed: 0 }).problems.some(p => p.type === 'dread' && p.show === 'words'), '3-5 also picks the words');
  assert.ok(C.gen('35', 'gm', { seed: 0 }).problems.some(p => p.with === 'face'), 'Match the Time has digital faces');
  assert.ok(C.gen('k2', 'gm', { seed: 0 }).problems.some(p => p.with === 'face'));
  const T = EN, say = r => C.fill(T, (r.full || r.why).k, (r.full || r.why).v);
  const p = { type: 'dread', t: at(8, 15), show: 'clocks', choices: [at(8, 15), at(8, 3), at(3, 40), at(9, 15)] };
  assert.equal(C.check(p, at(8, 15), '35').ok, true);
  assert.equal(say(C.check(p, at(8, 3), '35')), 'That clock shows 8:03. Its long hand shows 3 minutes, and we need 15 minutes.');
  assert.equal(say(C.check(p, at(9, 15), '35')), 'That clock shows 9:15. Its long hand is right, but the short hand should be between the 8 and the 9.');
  assert.equal(say(C.check({ ...p, show: 'words' }, at(8, 45), '35')), 'Those words mean 8:45, but the clock says 8:15.');
  assert.equal(C.fill(T, C.hints(p, null, '35')[0].k, C.hints(p, null, '35')[0].v), 'For 8:15, find the clock with the long hand on the 3 and the short hand between the 8 and the 9.');
  assert.equal(EN['q.dread'], 'Which clock shows the same time as the digital clock?');
});

// ---------------------------------------------------------------- the word check (the build's)
test('the word check: every key in every language and no place left unfilled, and it fails on a missing key or a bad place', async () => {
  const { checkWords, tables } = await import('../../tools/time-master/build.mjs');
  assert.deepEqual(checkWords(), []);
  const T = tables();
  delete T.de['fb.closeOn'];
  T.fr['ui.try'] = 'Essai {n} sur {zz}';
  delete T.en['tb.pr.bud2'];
  const bad = checkWords(T).join('\n');
  assert.match(bad, /de is missing fb\.closeOn/);
  assert.match(bad, /fr ui\.try: \{zz\} is not filled/);
  assert.match(bad, /en is missing tb\.pr\.bud2/);
  assert.doesNotMatch(HTML, /ui\.free2/, 'the raw key the owner saw is gone');
});
test('Fix the Clock: a short hand still left off its hour is wrong, whatever the minutes say', () => {
  const p = C.gen('35', 'gf', { seed: 0 }).problems[1];
  assert.equal(d(p.t), '7:45'); assert.ok(p.off);
  const r = C.check(p, { t: p.t, pm: false, off: 1 }, '35');
  assert.equal(r.ok, false); assert.equal(r.last, 'hour');
  assert.equal(C.fill(EN, r.why.k, r.why.v), 'The short hand is not where it belongs yet. Drag the short hand to where it goes for 7:45.');
  assert.equal(C.check(p, { t: p.t, pm: false }, '35').ok, true, 'once the short hand is moved');
});

test('a clock the student moves never starts with the hands on top of each other', () => {
  const apart = (t, off) => { const a = C.handAngles(t, off), d = Math.abs(a.minute - a.hour) % 360; return Math.min(d, 360 - d) >= 45; };
  assert.equal(C.handsApart(0), false, '12:00 has both hands on the 12');
  for (const band of ['k2', '35']) for (let seed = 0; seed <= 150; seed++) {
    for (const p of C.gen(band, 'gf', { seed }).problems) if (p.type === 'fix') assert.ok(apart(p.show, p.off), `${band} seed ${seed}: fix starts at ${p.show}`);
    for (const p of C.gen(band, 'l5', { seed }).problems) if (p.type === 'leave') assert.ok(apart(p.school, 0), `${band} seed ${seed}: leave starts at ${p.school}`);
  }
});

test('Match the Time: every card in one grid (a round of 4) is the same kind; K-2 matches digital clock faces only', () => {
  for (const band of ['k2', '35']) for (let seed = 0; seed < 60; seed++) {
    const ps = C.gen(band, 'gm', { seed, n: 12 }).problems;
    for (let i = 0; i < ps.length; i += 4) {
      const kinds = new Set(ps.slice(i, i + 4).map(p => p.with));
      assert.equal(kinds.size, 1, `${band} seed ${seed} round ${i / 4 + 1}: ${[...kinds]}`);
    }
    if (band === 'k2') assert.ok(ps.every(p => p.with === 'face'), 'K-2: the LCD face, never plain text');
    else assert.ok(ps.every(p => p.with === 'face' || p.with === 'words'));
  }
  assert.ok(C.gen('35', 'gm', { seed: 3, n: 8 }).problems.some(p => p.with === 'words'), '3-5 still has a words grid');
});

test('praise fits the task: every problem type in both bands draws from its own pool, and ordering praise is for putting pictures in order only', () => {
  // the pool each type must use, and what the English lines of a pool may not talk about
  const POOL = { read: 'read', pair: 'read', dread: 'read', set: 'set', fix: 'fix', order: 'order', next: 'next', part: 'part', bud: 'bud',
    sched: 'sched', when: 'sched', spare: 'sched', leave: 'sched', len: 'est', el: 'el', plan: 'plan' };
  const NOT = { part: /order|place|clock|hand/i, next: /\border\b|place|clock|hand/i, est: /order|clock/i, read: /order/i, set: /order/i };
  const types = new Set();
  for (const b of C.BANDS) for (const part of C.PARTS[b]) for (let seed = 0; seed < 6; seed++) for (const p of C.gen(b, part.id, { seed }).problems) {
    types.add(p.type);
    assert.ok(POOL[p.type], `${p.type}: a pool is set for it in this test`);
    for (let i = 0; i < 3; i++) assert.equal(C.praiseOf(p, i).k, `tb.pr.${POOL[p.type]}${i + 1}`, `${b} ${part.id} ${p.type}`);
  }
  assert.deepEqual([...types].sort(), Object.keys(POOL).sort(), 'every type the generators make is covered');
  for (const [pool, re] of Object.entries(NOT)) for (let i = 1; i <= 3; i++) assert.doesNotMatch(EN[`tb.pr.${pool}${i}`], re, `tb.pr.${pool}${i}`);
  // "That's the right order!" is said for Order your day and Day Parts' order problems, never for "When do you eat breakfast?"
  const k3 = C.gen('k2', 'k3', { seed: 0 }).problems;
  const one = k3.find(p => p.type === 'part'), ord = k3.find(p => p.type === 'order');
  for (let i = 0; i < 3; i++) { assert.doesNotMatch(EN[C.praiseOf(one, i).k], /order/i); assert.match(C.praiseOf(ord, i).k, /^tb\.pr\.order/); }
  assert.deepEqual([1, 2, 3].map(i => EN[`tb.pr.part${i}`]), ["Yes! That's the right part of the day!", 'You know when we do that!', 'Right! That fits that time of day.']);
  for (const l of LANGS) for (const k of ['part', 'next']) for (let i = 1; i <= 3; i++) assert.ok(I18N[l][`tb.pr.${k}${i}`], `${l}: tb.pr.${k}${i} translated`);
});
test('Order your day and Day Parts\' order problems: one undeniable order, never a pair whose order differs between families (300 seeds)', () => {
  // pairs whose order is a family's choice or the season's: brushing teeth, a bath and play happen at different times in
  // different homes; the sun goes down before or after dinner and bedtime depending on the time of year
  const FAMILY = ['brush', 'bath', 'play', 'park', 'sunset', 'stars'];
  const AMBIGUOUS = [
    ['brush', 'breakfast'], ['brush', 'wake'], ['brush', 'school'], ['brush', 'dinner'], ['brush', 'bed'], ['brush', 'bath'],
    ['bath', 'dinner'], ['bath', 'bed'], ['bath', 'play'], ['bath', 'home'],
    ['play', 'school'], ['play', 'home'], ['play', 'dinner'], ['play', 'breakfast'], ['park', 'home'], ['park', 'dinner'], ['park', 'school'],
    ['sunset', 'dinner'], ['sunset', 'bed'], ['sunset', 'home'], ['sunset', 'school'], ['stars', 'bed'], ['stars', 'dinner'],
  ];
  const DAY = ['wake', 'breakfast', 'school', 'home', 'dinner', 'bed'];
  assert.deepEqual(plain(C.ROUTINE), DAY, 'the day: wake up, breakfast, school, home, dinner, bed');
  for (const a of FAMILY) assert.equal(C.ROUTINE.includes(a), false, a);
  let orders = 0, nexts = 0;
  for (let seed = 0; seed < 300; seed++) for (const part of ['k3', 'k4']) for (const p of C.gen('k2', part, { seed }).problems) {
    if (p.type === 'order') {
      orders++;
      for (const [x, y] of AMBIGUOUS) assert.ok(!(p.ans.includes(x) && p.ans.includes(y)), `seed ${seed} ${part}: ${x} and ${y} together in ${p.ans}`);
      for (const a of p.ans) assert.ok(DAY.includes(a), `seed ${seed} ${part}: ${a} is in the day's one order`);
      assert.deepEqual(plain(p.ans), DAY.filter(a => p.ans.includes(a)), `seed ${seed} ${part}: in the day's order`);
      assert.deepEqual(plain([...p.acts].sort()), plain([...p.ans].sort()));
      assert.notDeepEqual(plain(p.acts), plain(p.ans), 'shown out of order');
    }
    if (p.type === 'next') {
      nexts++;
      // one right choice: the others are all on the other side of the picture asked about
      const i = DAY.indexOf(p.act);
      assert.equal(DAY.indexOf(p.ans), i + (p.ask === 'after' ? 1 : -1), `seed ${seed}`);
      assert.equal(p.choices.length, 3);
      for (const c of p.choices) if (c !== p.ans) assert.ok(p.ask === 'after' ? DAY.indexOf(c) < i : DAY.indexOf(c) > i, `seed ${seed}: ${c} is not also ${p.ask} ${p.act}`);
      for (const c of p.choices) assert.ok(!FAMILY.includes(c), c);
    }
  }
  assert.ok(orders >= 1200 && nexts >= 500, `${orders} orders, ${nexts} which-comes-next`);
});
test('Day Parts: no owl, and every picture asked belongs to one part of a child\'s day, asked plainly', () => {
  assert.equal(C.ACTS.owl, undefined, 'no nocturnal animal'); assert.equal(EN['act.owl'], undefined);
  for (const l of LANGS) for (const k of ['act.owl', 'act.rooster', 'act.sunrise', 'act.lunch', 'act.story', 'q.part']) assert.equal((I18N[l] || {})[k], undefined, `${l}: ${k} is no longer used`);
  for (const a of C.PART_ACTS) {
    assert.ok(C.DAY_PARTS.includes(C.ACTS[a].part), a);
    assert.match(EN[`q.when.${a}`], /^When do you .+\?$/, `${a}: "When do you ...?"`);
  }
  for (const a of ['brush', 'school', 'play', 'bath']) assert.equal(C.PART_ACTS.includes(a), false, `${a} fits more than one part of the day`);
  for (const pt of C.DAY_PARTS) assert.ok(C.PART_ACTS.filter(a => C.ACTS[a].part === pt).length >= 2, `${pt} has two pictures`);
  for (let seed = 0; seed < 40; seed++) for (const p of C.gen('k2', 'k3', { seed }).problems) {
    const acts = p.type === 'part' ? [p.act] : p.acts;
    for (const a of acts) assert.ok(C.PART_ACTS.includes(a), `seed ${seed}: ${a}`);
    if (p.type === 'part') assert.deepEqual(plain(C.askLines(p)), [{ k: `q.when.${p.act}` }]);
  }
});

// ---------------------------------------------------------------- Plan Ahead (3-5): getting there on time
const PM = (h, m) => ({ t: C.mod(at(h, m), 720), pm: at(h, m) >= 720 });
const sayWhy = r => C.fill(EN, (r.full || r.why).k, (r.full || r.why).v);
const ap = t => C.fill(EN, '{x}', { x: { time: t, ap: true } });
test('Plan Ahead: a 3-5 level after Day Planner, its own badge, 10 a round, unlocked by Day Planner, assignable', async () => {
  const G = await import('../../server/services/game-sets.js');
  assert.deepEqual(plain(C.levels('35')), ['l1', 'l2', 'l3', 'l4', 'l5', 'l6']);
  assert.deepEqual(plain(C.partOf('35', 'l6')), { id: 'l6', kind: 'level', n: 10, badge: 'planAhead' });
  assert.equal(C.unlockedBy('35', 'l6'), 'l5'); assert.equal(C.unlockedBy('35', 'l5'), 'l4', 'Day Planner unchanged');
  assert.ok(C.assignable('35').includes('l6')); assert.equal(G.TIME_PARTS['35'].l6, 10);
  assert.deepEqual(G.cleanTimeItems([{ b: '35', p: ['l6', 'l5'], n: 0, s: 0 }]), [{ b: '35', p: ['l5', 'l6'], n: 0, s: 0 }]);
  assert.deepEqual(plain(C.cleanItem({ b: '35', p: ['l6', 'l5'] })), { b: '35', p: ['l5', 'l6'], n: 0, s: 0 });
  assert.equal(G.labelOf('time-master', [{ b: '35', p: ['l6'], n: 0, s: 0 }]), 'Time Master, grades 3-5: Plan ahead (10 problems)');
  assert.equal(EN['lv.l6'], 'Plan Ahead'); assert.ok(EN['bd.planAhead']); assert.ok(EN['tb.intro.l6']);
  assert.equal(C.tolFor('35', { type: 'plan', part: 'l6', ask: 'start', t: at(15, 35) }), 0, 'exact, though the answer is on a five');
  // Plan Your Day keeps its own story types, none of them Plan Ahead's
  assert.deepEqual(plain(C.gen('35', 'l5', { seed: 0 }).problems.map(p => p.type)), ['sched', 'spare', 'bud', 'when', 'leave', 'bud', 'sched', 'spare', 'when', 'leave']);
});

test('Plan Ahead invariants, 300 seeds: answer = event - steps - trip (- early); under 150 minutes; 7 AM to 7 PM; the start\'s hands apart; the ramp', () => {
  for (let seed = 0; seed < 300; seed++) {
    const g = C.gen('35', 'l6', { seed });
    assert.equal(g.dropped.length, 0, `seed ${seed}`); assert.equal(g.problems.length, 10, `seed ${seed}`);
    assert.deepEqual([...new Set(g.problems.map(p => p.ask))].sort(), ['arrive', 'leave', 'ontime', 'start'], `seed ${seed}: the four questions mixed`);
    assert.equal(new Set(g.problems.map(p => p.place)).size, 10, `seed ${seed}: ten places`);
    g.problems.forEach((p, i) => {
      const w = `seed ${seed} #${i} ${p.ask} ${p.place}`;
      const steps = p.steps.reduce((s, x) => s + x[1], 0), trip = p.legs.reduce((s, x) => s + x[1], 0), early = p.early || 0;
      assert.ok(p.steps.length >= 2 && p.steps.length <= 4, w);
      for (const [id, m] of p.steps) { assert.ok(m >= 5 && m <= 25 && m % 5 === 0, `${w}: ${id} ${m}`); assert.ok(EN[`ps.${id}`] && EN[`w.sp.${id}`], id); }
      assert.ok(p.legs.length >= 1 && p.legs.length <= 2, w);
      assert.ok([0, 10].includes(early), w);
      assert.ok(steps + trip + early < 150, `${w}: ${steps + trip + early} minutes`);
      const ready = p.ask === 'start' ? p.ev - early - trip - steps : p.ask === 'leave' ? p.ev - early - trip - steps : p.s;
      if (p.ask === 'start') assert.equal(p.t, p.ev - steps - trip - early, w);
      if (p.ask === 'leave') assert.equal(p.t, p.ev - trip - early, w);
      if (p.ask === 'ontime') assert.equal(p.ans, p.s + steps + trip <= p.ev - early ? 'yes' : 'no', w);
      if (p.ask === 'arrive') { assert.equal(p.t, p.s + steps + trip, w); assert.ok(p.t <= p.ev, `${w}: there before it starts`); assert.equal(early, 0); }
      // between 7 AM and 7 PM
      assert.ok(ready >= at(7, 0) && p.ev <= at(19, 0), `${w}: ${d(ready)} to ${d(p.ev)}`);
      if (p.t !== undefined) assert.ok(p.t >= at(7, 0) && p.t <= at(19, 0), w);
      // the start never lies with the clock's hands on each other (nor a clock answer)
      assert.ok(C.handsApart(ready), `${w}: start ${d(ready)}`);
      if (p.ask === 'start' || p.ask === 'leave') assert.ok(C.handsApart(p.t), `${w}: ${d(p.t)}`);
      if (p.steps.some(x => x[0] === 'breakfast')) assert.ok(ready < at(10, 0), `${w}: breakfast in the morning`);
      // the ramp: the first four count within the hour, the rest cross one hour or more
      const span = p.ask === 'start' ? [p.t, p.ev - early] : p.ask === 'leave' ? [p.t, p.ev - early] : [p.s, p.s + steps + trip];
      assert.equal(C.crossesHour(span[0], span[1]), i >= 4, `${w}: ${d(span[0])} to ${d(span[1])}`);
      if (p.ask === 'arrive') {
        assert.equal(p.choices.length, 4); assert.equal(new Set(p.choices).size, 4); assert.ok(p.choices.includes(p.t));
        // the wrong times are the common mistakes: a step or the trip left out, the hour not carried
        const named = p.choices.filter(c => c !== p.t).filter(c => C.check(p, c, '35').why.k !== 'fb.planPickOff');
        assert.ok(named.length >= 2, `${w}: ${p.choices.map(d)}`);
        if (i >= 4 && p.t - 60 >= at(6, 0)) assert.ok(p.choices.includes(p.t - 60), `${w}: the hour-crossing mistake`);
      }
    });
  }
});

test('Plan Ahead seed 0: ten hand-written stories, the answers worked out by hand', () => {
  const ps = C.gen('35', 'l6', { seed: 0 }).problems;
  const ans = p => (p.ask === 'ontime' ? p.ans : ap(p.t));
  // soccer 4:00 PM: dressed 10 + shoes 5 + bike 10 = 25, back from 4:00 is 3:35 PM
  // dentist 10:45 AM: the car 15, leave at 10:30 AM
  // party 2:00 PM: start 1:15, 15 + 10 + walk 15 = 40, there at 1:55: yes
  // library: start 3:05, pack 15 + snack 10 + walk 5 = 30: 3:35 PM
  // movie 10:30 AM, 10 early (10:20), car 25 (9:55), breakfast 25 + dressed 15 + teeth 10 = 50: 9:05 AM
  // swim: start 9:40, pack 10 + snack 10 + shoes 5 + car 20 = 45: 10:25 AM
  // Grandma 5:10 PM: walk to the bus 5 + bus 20 = 25: leave at 4:45 PM
  // piano 4:30 PM: start 3:40, snack 15 + shoes 5 + pack 10 + bike 25 = 55: 4:35, late: no
  // zoo trip 8:30 AM, 10 early (8:20), car 15 (8:05), 20 + 10 + 10 + 5 = 45: 7:20 AM
  // bus 8:10 AM: walk to the stop 10 (8:00), dressed 10 + breakfast 15 + dog 10 = 35: 7:25 AM
  assert.deepEqual(plain(ps.map(p => [p.ask, p.place, ans(p)])), [
    ['start', 'soccer', '3:35 PM'], ['leave', 'dentist', '10:30 AM'], ['ontime', 'party', 'yes'], ['arrive', 'library', '3:35 PM'],
    ['start', 'movie', '9:05 AM'], ['arrive', 'swim', '10:25 AM'], ['leave', 'grandma', '4:45 PM'], ['ontime', 'piano', 'no'],
    ['start', 'zoo', '7:20 AM'], ['start', 'bus', '7:25 AM'],
  ]);
  assert.deepEqual(plain(ps[3].choices.slice().sort((a, b) => a - b).map(ap)), ['3:20 PM', '3:25 PM', '3:30 PM', '3:35 PM'], 'pack, snack or the walk left out');
  assert.deepEqual(plain(ps[5].choices.slice().sort((a, b) => a - b).map(ap)), ['9:25 AM', '10:05 AM', '10:15 AM', '10:25 AM'], 'the hour not carried, the car left out, a step left out');
  assert.equal(ps[4].early, 10); assert.equal(ps[8].early, 10);
  assert.deepEqual(plain(C.askLines(ps[4]).map(x => C.fill(EN, x.k, x.v))), ['The movie starts at 10:30 AM.', 'You want to be there 10 minutes early.',
    'Eating breakfast takes 25 minutes.', 'Getting dressed takes 15 minutes.', 'Brushing your teeth takes 10 minutes.', 'The car ride takes 25 minutes.',
    'What time do you need to start getting ready? Set the clock.']);
  assert.equal(C.fill(EN, C.askLines(ps[6]).at(-2).k, C.askLines(ps[6]).at(-2).v), 'The bus ride takes 20 minutes.', 'two legs: the walk to the stop, then the bus');
  assert.equal(C.fill(EN, C.askLines(ps[2]).at(-1).k, C.askLines(ps[2]).at(-1).v), 'You start getting ready at 1:15 PM. Will you be there on time?');
  assert.deepEqual(plain(C.gen('35', 'l6', { seed: 0 }).problems), plain(ps), 'the same every time');
});

test('Plan Ahead checking: the clock exact (one off is "So close!"), each mistake named with its own numbers', () => {
  const ps = C.gen('35', 'l6', { seed: 0 }).problems, [soccer, dentist, party, library, movie, swim, grandma, piano, , bus] = ps;
  const chk = (p, a) => C.check(p, a, '35');
  // (a) start getting ready: soccer 4:00 PM, 3:35 PM
  assert.equal(chk(soccer, PM(15, 35)).ok, true);
  let r = chk(soccer, PM(15, 36)); assert.equal(r.ok, false); assert.equal(r.last, 'close'); assert.match(sayWhy(r), /^So close! Your clock says 3:36 PM\./);
  assert.equal(chk(soccer, { t: at(3, 35), pm: false }).full.k, 'fb.wantPm'); assert.equal(chk(soccer, { t: at(3, 35), pm: false }).why.k, 'fb.apTry');
  assert.equal(sayWhy(chk(soccer, PM(15, 50))), 'That is when you leave. You still need 15 minutes to get ready first.');
  assert.equal(sayWhy(chk(soccer, PM(15, 40))), 'You forgot the 5 minutes to find your shoes.');
  assert.equal(sayWhy(chk(soccer, PM(15, 45))), 'You forgot the 10 minutes to get dressed.');
  assert.equal(chk(soccer, PM(16, 0)).why.k, 'fb.planAtEvent');
  // with 10 minutes early: movie 10:30 AM, 9:05 AM
  assert.equal(sayWhy(chk(movie, PM(9, 15))), 'You forgot to be there 10 minutes early.');
  assert.equal(sayWhy(chk(movie, PM(9, 20))), 'You forgot the 15 minutes to get dressed.');
  assert.equal(chk(movie, PM(8, 5)).why.k, 'fb.planHourEarly');
  assert.equal(sayWhy(chk(movie, PM(10, 25))), 'Your clock says 10:25 AM. That is not before 10:20 AM. Count back to an earlier time.');
  assert.equal(sayWhy(chk(movie, PM(8, 50))), 'Your clock says 8:50 AM. From there to 10:20 AM is 1 hour 30 minutes, but you need 1 hour 15 minutes.');
  // crossing the hour: the owner's 10:05 movie with 85 minutes is 8:40; 9:40 kept the hour
  const own = { type: 'plan', part: 'l6', ask: 'start', place: 'movie', ev: at(10, 5), steps: [['breakfast', 25], ['dress', 15], ['teeth', 10], ['pack', 15]], legs: [['car', 20]], ap: true, t: at(8, 40) };
  assert.equal(own.ev - 85, own.t);
  r = chk(own, PM(9, 40)); assert.equal(r.last, 'cross');
  assert.equal(sayWhy(r), 'Crossing the hour: count back past 9:00 AM. From 9:00 AM, it is 20 more minutes back.');
  assert.equal(chk(bus, PM(8, 25)).why.k, 'fb.planCross');
  // (b) leave home: dentist 10:45 AM, the car 15: 10:30 AM
  assert.equal(chk(dentist, PM(10, 30)).ok, true);
  assert.equal(sayWhy(chk(dentist, PM(10, 15))), 'That is when you start getting ready. You leave once you are ready, 15 minutes later.');
  assert.equal(chk(dentist, PM(10, 45)).why.k, 'fb.planAtEventTrip');
  assert.equal(chk(dentist, PM(10, 31)).why.k, 'fb.closeBack');
  // two legs: Grandma 5:10 PM, the walk to the bus 5 and the bus 20: 4:45 PM
  assert.equal(sayWhy(chk(grandma, PM(16, 50))), 'You forgot the 5 minutes for the walk to the bus stop.');
  assert.equal(sayWhy(chk(grandma, PM(17, 5))), 'You forgot the 20 minutes for the bus ride.');
  // (c) on time? party: there at 1:55 PM for 2:00 PM (yes); piano: 4:35 PM for 4:30 PM (no)
  assert.equal(chk(party, 'yes').ok, true); assert.equal(chk(piano, 'no').ok, true);
  assert.equal(sayWhy(chk(party, 'no')), 'You would get there at 1:55 PM. You need to be there by 2:00 PM, so you are on time.');
  assert.equal(sayWhy(chk(piano, 'yes')), 'You would get there at 4:35 PM. That is after 4:30 PM, so you would be late.');
  // (d) when will you get there? library from 3:05 PM: 3:35 PM; swim from 9:40 AM: 10:25 AM
  assert.equal(chk(library, at(15, 35)).ok, true);
  assert.equal(sayWhy(chk(library, at(15, 20))), 'You forgot the 15 minutes to pack your bag.');
  assert.equal(sayWhy(chk(library, at(15, 30))), 'You forgot the 5 minutes for the walk there.');
  r = chk(swim, at(9, 25)); assert.equal(r.last, 'cross');
  assert.equal(sayWhy(r), 'Crossing the hour: from 9:40 AM on to 10:00 AM is 20 minutes. Keep counting on past 10:00 AM.');
  assert.equal(sayWhy(chk(swim, at(10, 5))), 'You forgot the 20 minutes for the car ride.');
  // answers as the end card and the key show them
  assert.deepEqual(plain(C.answerOf(soccer)), { time: at(15, 35), ap: true }); assert.deepEqual(plain(C.answerOf(party)), { word: 'yes' });
  assert.deepEqual(plain(C.showLines(piano).map(x => C.fill(EN, x.k, x.v))), ['The answer is no.']);
});

test('Plan Ahead hints: add up the minutes, count back the hours then the minutes, the total and the first hop; planning praise', () => {
  const ps = C.gen('35', 'l6', { seed: 0 }).problems, [soccer, dentist, party, , movie, swim] = ps;
  const say = (p, last) => plain(C.hints(p, last, '35').map(x => C.fill(EN, x.k, x.v)));
  assert.deepEqual(say(soccer, null), ['First add up all the minutes: every step and the trip there.', 'Start at 4:00 PM and count back the minutes.', 'That is 25 minutes in all. Count back 25 minutes from 4:00 PM.']);
  assert.deepEqual(say(movie, null), ['First add up all the minutes: every step, the trip there and the 10 minutes early.', 'Start at 10:30 AM. Count back the hours first, then the minutes.', 'That is 1 hour 25 minutes in all. From 10:30 AM back to 10:00 AM is 30 minutes.']);
  assert.equal(say(dentist, null)[0], 'Add up only the minutes for the trip there. You leave once you are ready.');
  assert.deepEqual(plain(say(swim, null).slice(1)), ['Start at 9:40 AM and count on the minutes.', 'That is 45 minutes in all. From 9:40 AM on to 10:00 AM is 20 minutes.']);
  assert.equal(say(party, null)[2], 'That is 40 minutes in all. Count on 40 minutes from 1:15 PM.');
  assert.equal(C.hints(soccer, 'ap', '35')[0].k, 'h.ap', 'after an AM/PM slip its hint first');
  // a hint after a mistake says back what was given
  assert.deepEqual(plain(C.hintLines(soccer, 'sum', '35', PM(15, 50), 0).map(x => C.fill(EN, x.k, x.v))), ['Your clock says 3:50 PM.', 'First add up all the minutes: every step and the trip there.']);
  assert.equal(C.fill(EN, C.saidLine(party, 'no').k), 'You said you will be late.');
  // praise is for planning, never for reading a clock
  for (const p of ps) for (let i = 0; i < 3; i++) assert.match(C.praiseOf(p, i).k, /^tb\.pr\.plan[123]$/);
  assert.deepEqual([1, 2, 3].map(i => EN[`tb.pr.plan${i}`]), ['Right on time!', 'Great planning ahead!', 'You planned it just right!']);
});

test('Plan Ahead words: every place, step and leg is a word-table key in all 13 languages, no English in the code', () => {
  const src = fs.readFileSync(path.join(ROOT, 'tools/time-master/src/core.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'tools/time-master/src/app.js'), 'utf8');
  // (no English words in a string the code shows: only keys)
  for (const w of ['soccer practice', 'the dentist', 'birthday party', 'pack your bag', 'bus ride', 'get dressed', 'brush your teeth']) for (const f of [src, app]) assert.doesNotMatch(f, new RegExp(`'[^'\\n]*${w}[^'\\n]*'`, 'i'), w);
  const keys = [...Object.keys(C.PLACES).map(k => `pa.${k}`), ...Object.keys(C.STEPS).flatMap(k => [`ps.${k}`, `w.sp.${k}`]), ...Object.keys(C.LEGS).flatMap(k => [`tv.${k}`, `w.leg.${k}`]),
    'q.planStart', 'q.planLeave', 'q.planOnTime', 'q.planArrive', 'q.planEarly', 'fb.planForgot', 'fb.planCross', 'h.planHop', 'ui.planBy'];
  for (const l of LANGS) for (const k of keys) {
    const v = (l === 'en-GB' ? { ...EN, ...I18N[l] } : I18N[l])[k];
    assert.ok(v, `${l} ${k}`);
    assert.deepEqual((v.match(/\{\w+\}/g) || []).sort(), (EN[k].match(/\{\w+\}/g) || []).sort(), `${l} ${k}: its places`);
  }
  assert.equal(I18N['en-GB']['pa.soccer'], 'Football practice starts at {t}.');
  assert.ok(Object.values(C.PLACES).every(x => ['practice', 'tooth', 'party', 'movie', 'book', 'bus', 'pool', 'house', 'piano', 'zoo'].includes(x.pic)));
});

// ---------------------------------------------------------------- Plan Your Day (3-5): getting things done on time
const sum = xs => xs.reduce((s, x) => s + x[1], 0);
test('Plan Your Day invariants, 300 seeds: only on-time stories (no estimates, no "which first"), each answer from its numbers, 7 AM to 7 PM, an hour or less, the ramp', () => {
  const ALLOWED = ['sched', 'spare', 'bud', 'when', 'leave'];
  assert.deepEqual(plain(C.DAY_TYPES), ALLOWED);
  const L6 = ['q.planStart', 'q.planLeave', 'q.planOnTime', 'q.planArrive'];
  const day = t => t >= at(7, 0) && t <= at(19, 0);
  for (let seed = 0; seed < 300; seed++) {
    const g = C.gen('35', 'l5', { seed });
    assert.equal(g.dropped.length, 0, `seed ${seed}`); assert.equal(g.problems.length, 10, `seed ${seed}`);
    assert.deepEqual([...new Set(g.problems.map(p => p.type))].sort(), ALLOWED.slice().sort(), `seed ${seed}: every kind of story`);
    g.problems.forEach((p, i) => {
      const w = `seed ${seed} #${i} ${p.type}`;
      assert.ok(ALLOWED.includes(p.type), w);
      assert.equal(p.legs, undefined, `${w}: no trips`); assert.equal(p.thing, undefined, w);
      const keys = C.askLines(p).map(x => x.k);
      for (const k of keys) { assert.ok(!L6.includes(k) && !/^(q\.est|q\.prio|est\.|pa\.|ps\.|tv\.)/.test(k), `${w}: ${k}`); assert.ok(EN[k], `${w}: ${k}`); }
      // every minute is in the story: the things to do, a line each (or a tile each on the timeline)
      if (p.items) for (const [id, m] of p.items) {
        assert.ok(C.TASKS[id] && m >= C.TASKS[id][0] && m <= C.TASKS[id][1] && m % 5 === 0, `${w}: ${id} ${m}`);
        if (p.type !== 'sched') assert.ok(C.askLines(p).some(x => x.k === `tk.${id}` && x.v.m === m), `${w}: ${id} told`);
      }
      let span = null;
      if (p.type === 'sched') {
        const end = p.start + sum(p.items);
        assert.ok(p.items.length >= 2 && p.items.length <= 3, w); assert.notEqual(end, p.by, `${w}: never ends right on the time`);
        assert.equal(p.ans, end <= p.by ? 'yes' : 'no', w); span = [p.start, Math.max(end, p.by)];
      } else if (p.type === 'bud') {
        assert.equal(p.items.length, 2, w); assert.equal(p.ans, sum(p.items) <= p.free ? 'yes' : 'no', w);
        assert.ok(Math.abs(sum(p.items) - p.free) <= 10, `${w}: close to the free minutes`);
      } else if (p.type === 'leave') {
        assert.equal(p.t, p.school - p.walk - (p.ask === 'ready' ? p.ready : 0), w); span = [p.t, p.school];
        assert.ok(C.handsApart(p.school), `${w}: the clock starts with its hands apart`);
      } else if (p.type === 'when') {
        assert.equal(p.t, p.ev - sum(p.items), w); span = [p.t, p.ev];
        assert.equal(p.choices.length, 4); assert.equal(new Set(p.choices).size, 4); assert.ok(p.choices.includes(p.t), w);
        // only one start time works: every other one finishes after the event
        for (const c of p.choices) { assert.equal(c + sum(p.items) <= p.ev, c === p.t, `${w}: ${d(c)}`); assert.ok(day(c), `${w}: ${d(c)}`); }
        assert.ok(p.choices.filter(c => c !== p.t && C.check(p, c, '35').why.k !== 'fb.whenLate').length >= 2, `${w}: the wrong times are mistakes a child makes`);
        if (C.crossesHour(p.t, p.ev)) assert.ok(p.choices.includes(p.t + 60), `${w}: the hour not crossed back`);
      } else {
        assert.equal(p.ans, p.ev - p.a - sum(p.items), w); assert.ok(p.ans >= 5, w); span = [p.a, p.ev];
        assert.equal(p.choices.length, 4); assert.equal(new Set(p.choices).size, 4); assert.ok(p.choices.includes(p.ans) && p.choices.every(c => c > 0), w);
        assert.ok(p.choices.includes(p.ev - p.a), `${w}: the busy minutes not taken away`);
      }
      if (span) {
        assert.ok(day(span[0]) && day(span[1]), `${w}: ${d(span[0])} to ${d(span[1])}`);
        assert.ok(span[1] - span[0] <= 60, `${w}: an hour or less`);
        // the ramp: within the hour, then (from the eighth) across one hour
        assert.equal(C.crossesHour(span[0], span[1]), i >= 7, `${w}: ${d(span[0])} to ${d(span[1])}`);
      }
    });
  }
});
test('Plan Your Day: the guessing questions and their words are gone in all 13 languages', () => {
  for (const l of LANGS) for (const k of ['q.est', 'q.prio', 'h.prio', 'h.estUnits', 'fb.estShort', 'fb.estLong', 'h.saidShort', 'h.saidLong', 'est.teeth', 'h.est.teeth', 'fb.prio.deadline', 'pl.tv', 'pl.packBag', 'pl.school', 'pl.free']) assert.equal((I18N[l] || {})[k], undefined, `${l} ${k}`);
  assert.deepEqual(Object.keys(EN).filter(k => k.startsWith('pl.')).sort(), Object.keys(C.TASKS).map(k => `pl.${k}`).sort());
  assert.equal(C.ESTIMATES, undefined); assert.equal(C.PRIO, undefined);
  assert.ok(C.SHORT_LONG.teeth, "K-2's Short or long stays");
  assert.doesNotMatch(EN['lvd.l5'], /estimat/i);
});
test('Plan Your Day seed 0: ten hand-written stories, the answers worked out by hand', () => {
  const ps = C.gen('35', 'l5', { seed: 0 }).problems;
  const ans = p => (p.t !== undefined ? ap(p.t) : p.ans);
  // sched: from 3:00 PM, homework 20 + snack 15 + reading 15 = 50, ends 3:50 PM: before 4:00 PM, yes
  // spare: the show at 4:45 PM, it is 4:10 PM: 35 minutes, chores 15: 20 left
  // bud: 45 free minutes, homework 25 + a game 20 = 45: not more than 45, yes
  // when: dinner at 5:50 PM, homework 20 + reading 15 = 35: start by 5:15 PM
  // leave: school at 8:30 AM, a 15 minute walk: leave at 8:15 AM
  // bud: 30 free minutes, reading 20 + chores 15 = 35: no
  // sched: from 4:10 PM, a game 20 + chores 15 = 35, ends 4:45 PM: after 4:40 PM, no
  // spare (across the hour): your friend at 4:15 PM, it is 3:40 PM: 20 + 15 = 35 minutes, a snack 10: 25 left
  // when (across the hour): the show at 4:10 PM, homework 25 + chores 10 = 35: back past 4:00 PM to 3:35 PM
  // leave (across the hour): school at 8:10 AM, the walk 15 and getting ready 20 = 35: 7:35 AM
  assert.deepEqual(plain(ps.map(p => [p.type, ans(p)])), [['sched', 'yes'], ['spare', 20], ['bud', 'yes'], ['when', '5:15 PM'], ['leave', '8:15 AM'],
    ['bud', 'no'], ['sched', 'no'], ['spare', 25], ['when', '3:35 PM'], ['leave', '7:35 AM']]);
  const sorted = p => plain(p.choices.slice().sort((a, b) => a - b));
  assert.deepEqual(sorted(ps[1]), [20, 25, 35, 50], 'the chores not taken away (35), added (50)');
  assert.deepEqual(sorted(ps[7]), [25, 35, 45, 65], 'read as plain numbers across the hour: 415 - 340 = 75, less 10 (65)');
  assert.deepEqual(sorted(ps[3]).map(ap), ['5:15 PM', '5:30 PM', '5:35 PM', '6:25 PM'], 'a task left out, counted on');
  assert.deepEqual(sorted(ps[8]).map(ap), ['3:35 PM', '3:45 PM', '4:00 PM', '4:35 PM'], 'the hour not crossed back, a task left out');
  assert.deepEqual(plain(C.askLines(ps[3]).map(x => C.fill(EN, x.k, x.v))), ['Dinner is at 5:50 PM.', 'Homework takes 20 minutes.', 'Reading takes 15 minutes.', 'Which start time gets everything done in time?']);
  assert.deepEqual(plain(C.askLines(ps[1]).map(x => C.fill(EN, x.k, x.v))), ['Your favorite show starts at 4:45 PM.', 'Your chores take 15 minutes.', 'It is 4:10 PM now, and you start right away. How many minutes will you have left over?']);
  assert.deepEqual(plain(C.askLines(ps[2]).map(x => C.fill(EN, x.k, x.v))), ['You have 45 free minutes.', 'Homework takes 25 minutes.', 'Playing a game takes 20 minutes.', 'Can you fit both into your free time?']);
  assert.deepEqual(plain(C.gen('35', 'l5', { seed: 0 }).problems), plain(ps), 'the same every time');
});
test('Plan Your Day checking: each story\'s mistakes named with its own numbers, the finish time in the feedback', () => {
  const ps = C.gen('35', 'l5', { seed: 0 }).problems, [sched, spare, bud, when, , bud2, sched2, spare2, when2, ready] = ps;
  const chk = (p, a) => C.check(p, a, '35');
  // does it all fit? the finish time against the time
  assert.equal(chk(sched, 'yes').ok, true);
  assert.equal(sayWhy(chk(sched, 'no')), 'It all ends at 3:50 PM, before 4:00 PM, so it fits.');
  assert.equal(sayWhy(chk(sched2, 'yes')), "It all takes 35 minutes and ends at 4:45 PM, after 4:40 PM, so it doesn't fit.");
  // both in the free minutes: exactly 45 of 45 fits
  assert.equal(sayWhy(chk(bud, 'no')), 'Add them: 25 plus 20 is 45 minutes. That is not more than 45, so both fit.');
  assert.equal(sayWhy(chk(bud2, 'yes')), "Add them: 20 plus 15 is 35 minutes. That is more than 30, so both don't fit.");
  // minutes left over: 4:10 PM to 4:45 PM is 35, less the chores 15
  assert.equal(chk(spare, 20).ok, true);
  let r = chk(spare, 35); assert.equal(r.last, 'sum');
  assert.equal(sayWhy(r), 'From 4:10 PM to 4:45 PM is 35 minutes. Take away the 15 minutes you are busy.');
  assert.equal(sayWhy(chk(spare, 50)), "Take away the 15 minutes you are busy, don't add them. From 4:10 PM to 4:45 PM is 35 minutes.");
  r = chk(spare2, 65); assert.equal(r.last, 'cross');
  assert.equal(sayWhy(r), 'Crossing the hour: from 3:40 PM to 4:00 PM is 20 minutes, and from 4:00 PM to 4:15 PM is 15 more.');
  assert.equal(chk(spare2, 25).ok, true);
  // which start time: dinner at 5:50 PM, 35 minutes in all, 5:15 PM
  assert.equal(chk(when, at(17, 15)).ok, true);
  assert.equal(chk(when, at(5, 15)).ok, false, 'AM is not PM');
  assert.equal(sayWhy(chk(when, at(17, 30))), 'Starting at 5:30 PM leaves out 15 minutes. Count back all 35 minutes from 5:50 PM.');
  assert.equal(sayWhy(chk(when, at(17, 35))), 'Starting at 5:35 PM leaves out 20 minutes. Count back all 35 minutes from 5:50 PM.');
  assert.equal(sayWhy(chk(when, at(18, 25))), 'That is after 5:50 PM. Count back 35 minutes from 5:50 PM, not on.');
  r = chk(when2, at(16, 35)); assert.equal(r.last, 'cross');
  assert.equal(sayWhy(r), 'Crossing the hour: count back past 4:00 PM. From 4:10 PM back to 4:00 PM is 10 minutes, then keep going back.');
  assert.equal(sayWhy(chk(when2, at(15, 40))), 'If you start at 3:40 PM, you finish at 4:15 PM. That is after 4:10 PM, so it is too late.');
  // leave for school, across the hour: 7:35 AM; the leave time is not the start
  assert.equal(chk(ready, PM(7, 35)).ok, true);
  assert.equal(sayWhy(chk(ready, PM(7, 55))), 'That is when you leave. Getting ready takes 20 minutes more, so start earlier.');
  // the answer as the end card and the key show it, and what a child picked said back
  assert.deepEqual(plain(C.answerOf(when)), { time: at(17, 15), ap: true }); assert.deepEqual(plain(C.answerOf(spare)), { len: 20 });
  assert.deepEqual(plain(C.showLines(spare).map(x => C.fill(EN, x.k, x.v))), [C.fill(EN, 'fb.answerLen', { x: { len: 20 } })]);
  assert.equal(C.fill(EN, C.saidLine(when, at(17, 30)).k, C.saidLine(when, at(17, 30)).v), 'You picked 5:30 PM.');
  for (const p of ps) assert.match(C.praiseOf(p, 0).k, /^tb\.pr\.(sched|bud)1$/, `${p.type}: praised for planning`);
});
test('Plan Your Day hints: from the story\'s numbers, the hop to the hour after a slip there; every new line in 13 languages', () => {
  const ps = C.gen('35', 'l5', { seed: 0 }).problems, say = (p, last) => plain(C.hints(p, last, '35').map(x => C.fill(EN, x.k, x.v)));
  assert.deepEqual(say(ps[3], null), ['Add up all the times: 35 minutes in all.', 'Start at 5:50 PM and count back 35 minutes.', 'Check a start time: add 35 minutes to it. Do you finish by 5:50 PM?']);
  assert.deepEqual(say(ps[8], 'cross'), ['Add up all the times: 35 minutes in all.', 'Start at 4:10 PM and count back 35 minutes.', 'That is 35 minutes in all. From 4:10 PM back to 4:00 PM is 10 minutes.']);
  assert.deepEqual(say(ps[1], null), ['First find how many minutes there are from 4:10 PM to 4:45 PM.', 'Then take away the 15 minutes you are busy.']);
  assert.deepEqual(say(ps[7], 'cross')[0], 'Hop from 3:40 PM to 4:00 PM. That is 20 minutes.');
  assert.equal(say(ps[7], 'sum').length, 3);
  const keys = ['q.bud', 'q.budBoth', 'q.when', 'q.spare', ...Object.keys(C.EVENTS).map(k => `ev.${k}`), ...Object.keys(C.TASKS).flatMap(k => [`tk.${k}`, `pl.${k}`]),
    'fb.whenLate', 'fb.whenForgot', 'fb.whenCross', 'fb.whenOn', 'fb.spareTake', 'fb.spareAdd', 'fb.spareCross', 'h.whenBack', 'h.whenCheck', 'h.spareGap', 'h.spareTake', 'h.spareHop', 'ui.nowIs', 'lvd.l5'];
  for (const l of LANGS) for (const k of keys) {
    const v = (l === 'en-GB' ? { ...EN, ...I18N[l] } : I18N[l])[k];
    assert.ok(v, `${l} ${k}`);
    assert.deepEqual((v.match(/\{\w+\}/g) || []).sort(), (EN[k].match(/\{\w+\}/g) || []).sort(), `${l} ${k}: its places`);
    if (l !== 'en' && l !== 'en-GB') assert.notEqual(v, EN[k], `${l} ${k} translated`);
    assert.doesNotMatch(v, /[–—]/, `${l} ${k}: no dashes`);
  }
  assert.equal(I18N['en-GB']['ev.show'], 'Your favourite programme starts at {t}.');
});

// ---------------------------------------------------------------- staging audit: set records, level lines, first misses
test('the save: a record whose best is more than its max is mended from the level\'s own run, never shown as more', () => {
  const r = plain(C.repairProg({
    '35.l1': { best: 23, max: 12, right: 4 },     // a 4-problem set wrote its max over the 8-problem level's best
    '35.l2': { best: 99, max: 24, right: 30 },    // more than any run holds: clamped
    '35.l3': { best: 10, max: 12, right: 4 },     // a sound record (an old set's) is kept as it is
    '35.l4': '<b>', 'k2.k1': { best: 'x' },       // unreadable: dropped
    '35.gb': { best: 9, max: 30 }, 'zz.q': 1,     // Beat the Clock and unknown parts: as they were
  }));
  assert.deepEqual(r, { '35.l1': { best: 23, max: 24, right: 4 }, '35.l2': { best: 24, max: 24, right: 8 }, '35.l3': { best: 10, max: 12, right: 4 }, '35.gb': { best: 9, max: 30 }, 'zz.q': 1 });
  assert.deepEqual(plain(C.repairProg(null)), {}); assert.deepEqual(plain(C.repairProg([])), {});
});

test('the level map: every level\'s line is a description, never its title again, in both bands and all 13 languages', () => {
  for (const [l, T] of Object.entries(I18N)) for (const band of C.BANDS) for (const p of C.PARTS[band]) {
    const name = T['lv.' + p.id] ?? EN['lv.' + p.id], line = T['lvd.' + p.id] ?? EN['lvd.' + p.id];
    assert.ok(line && line !== name, `${l} ${band} ${p.id}: "${line}"`);
  }
  assert.equal(EN['lvd.l2'], 'Read and set the hands at 15 and 45 minutes');
});

test('the first miss never says the answer; the full line waits for the answer shown; two-answer questions show it at once', () => {
  const say = w => C.fill(EN, w.k, w.v);
  // elapsed time, 9:00 AM to 9:45 AM, 30 picked: count on from the start, no 45
  let r = C.check({ type: 'el', a: at(9, 0), b: at(9, 45), ask: 'd', ap: true }, 30, '35');
  assert.equal(say(r.why), 'Start at 9:00 AM and count on to 9:45 AM. How many minutes go by?');
  assert.equal(say(r.full), 'Count on from 0 minutes to 45 minutes. That is 45 minutes.');
  // reading: never the time on the clock
  const reads = [[at(3, 45), at(3, 15)], [at(3, 15), at(3, 3)], [at(7, 45), at(8, 45)], [at(3, 20), at(4, 20)], [at(3, 0), at(12, 15)], [at(3, 25), at(3, 35)], [at(3, 23), at(3, 40)]];
  for (const [t, pick] of reads) {
    const w = C.check({ type: 'read', t }, pick, '35'), txt = say(w.why);
    assert.ok(!txt.includes(C.digital(t)) && !txt.includes(`${C.minute(t)} minutes`) && !/quarter (to|past) \d/.test(txt) && !/hour is \d/.test(txt) && !/\d o'clock/.test(txt), `${C.digital(t)} read as ${C.digital(pick)}: ${txt}`);
    assert.ok(w.full, 'the full line is kept for the answer shown');
  }
  for (const pick of [at(3, 30), at(4, 0)]) { const w = C.check({ type: 'read', t: at(3, 0) }, pick, 'k2'); assert.doesNotMatch(say(w.why), /\b3\b|o'clock/); }
  assert.equal(say(C.check({ type: 'dread', t: at(8, 15), show: 'words', choices: [] }, at(8, 45), '35').why), 'Those words mean 8:45. Look at the clock again.');
  // AM or PM with the hands right: which one is not said
  r = C.check({ type: 'set', t: at(9, 10), ap: true }, { t: at(9, 10), pm: true }, '35');
  assert.equal(r.why.k, 'fb.apTry'); assert.equal(r.full.k, 'fb.wantAm');
  // two answers: Yes or No and short or long, every one of them, and nothing else
  for (const p of [{ type: 'sched' }, { type: 'bud' }, { type: 'len' }, { type: 'plan', ask: 'ontime' }]) assert.equal(C.twoWay(p), true, JSON.stringify(p));
  for (const p of [{ type: 'plan', ask: 'leave' }, { type: 'part' }, { type: 'read' }, { type: 'el', ask: 'd' }, { type: 'when' }, { type: 'spare' }]) assert.equal(C.twoWay(p), false, JSON.stringify(p));
  for (const band of C.BANDS) for (const part of C.PARTS[band]) if (part.kind !== 'beat') for (const p of C.gen(band, part.id, { seed: 3 }).problems) {
    if (p.choices) assert.ok(C.twoWay(p) === (p.choices.length === 2), `${part.id} ${p.type}`);
  }
  // their lines are explanations for the answer shown, never "Look again" or "Not yet"
  for (const k of ['fb.schedFits', 'fb.schedLate', 'fb.budFits', 'fb.budOver', 'fb.planFits', 'fb.planLate', 'fb.k.short2', 'fb.k.long2']) assert.doesNotMatch(EN[k], /Look again|Not yet|Try again/, k);
  // every try line in every language, with the same places as English
  const places = s => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [l, T] of Object.entries(I18N)) for (const k of ['fb.countOnTry', 'fb.hourTry', 'fb.swapTry', 'fb.qTry', 'fb.minTry', 'fb.minCountTry', 'fb.k.shortTry', 'fb.k.longTry', 'fb.dWordsTry', 'fb.apTry']) {
    const v = T[k] ?? EN[k]; assert.ok(v, `${l} ${k}`); assert.equal(places(v), places(EN[k]), `${l} ${k}`);
  }
});
