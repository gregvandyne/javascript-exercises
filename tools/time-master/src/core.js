/* Time Master's core: pure functions only (no DOM, no SDK), so the tests and the server's printer run it in node:vm
   exactly as the page does. Times are whole minutes after midnight (0 to 1439). A clock face shows them on 12 hours;
   AM and PM go with them only where a problem says so (p.ap). Every problem set is made here from a seed, so the same
   seed always gives the same set, and every problem is checked against its part's skill (skillOk) before it is kept:
   a problem that does not need the skill is dropped and listed (gen().dropped). */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- numbers and times
  /** A small seeded random number generator (mulberry32): the same seed, the same numbers. */
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    const next = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
    const pick = xs => xs[Math.floor(next() * xs.length)];
    const shuffle = xs => { const b = xs.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); const x = b[i]; b[i] = b[j]; b[j] = x; } return b; };
    return { next, int, pick, shuffle };
  }
  const DAY = 1440;
  const mod = (n, m) => ((n % m) + m) % m;
  /** Minutes after midnight from an hour (0 to 23) and minutes. */
  const at = (h, m) => mod(h * 60 + m, DAY);
  /** The hour as a 12-hour clock shows it (1 to 12). */
  const h12 = t => { const h = Math.floor(mod(t, DAY) / 60) % 12; return h === 0 ? 12 : h; };
  const minute = t => mod(t, 60);
  const isPm = t => mod(t, DAY) >= 720;
  const pad = n => String(n).padStart(2, '0');
  /** "3:05": the digital clock. */
  const digital = t => `${h12(t)}:${pad(minute(t))}`;
  /** Minutes from a to b, forward (past midnight counts on). */
  const elapsed = (a, b) => mod(b - a, DAY);
  /** The hour marks strictly inside the interval from a to b: 9:45 to 10:20 -> [600] (10:00); 9:00 to 10:00 -> []. */
  function hourMarks(a, b) {
    const out = [], n = elapsed(a, b);
    for (let x = Math.floor(a / 60) * 60 + 60; x < a + n; x += 60) out.push(mod(x, DAY));
    return out;
  }
  /** Does the interval from a to b pass an hour mark (9:45 to 10:20 passes 10:00)? */
  const crossesHour = (a, b) => hourMarks(a, b).length > 0;
  /** Hours and minutes of a length: 75 -> { h: 1, m: 15 }. */
  const split = n => ({ h: Math.floor(n / 60), m: n % 60 });
  /** A time with AM/PM from a 12-hour face time and the PM flag. */
  const withAp = (t12, pm) => mod(mod(t12, 720) + (pm ? 720 : 0), DAY);

  // ---------------------------------------------------------------- time in words (keys of the game's word table)
  /** How a time is said: 'oclock' | 'half' | 'qpast' | 'qto' | 'past' | 'to'. */
  function kindOf(t) {
    const m = minute(t);
    return m === 0 ? 'oclock' : m === 30 ? 'half' : m === 15 ? 'qpast' : m === 45 ? 'qto' : m < 30 ? 'past' : 'to';
  }
  /** The time in words, from a word table T (the game's I18N row): "quarter past three". Five-minute times use the
   *  table's minute words, other minutes digits ("7 minutes past three"). The build writes the same phrase for every
   *  five-minute time as a fixed spoken line (at.<h>.<mm>), so this is the one place the words are made. */
  function phrase(t, T) {
    const k = kindOf(t), m = minute(t), h = T['hr.' + h12(t)], n = T['hr.' + h12(t + 60)];
    // digits too, for the languages that say times with them (hd, nd: the hour and the next; d: the minutes, "05")
    const base = { h, n, hd: h12(t), nd: h12(t + 60), d: pad(m) };
    const f = (key, v) => String(T[key] || '').replace(/\{(\w+)\}/g, (x, y) => (v[y] != null ? v[y] : x));
    if (k !== 'past' && k !== 'to') return f('tw.' + k, base);
    // m, t: the minute words; tg: "to" minutes in the form a language needs after its "to" word (mng.*, else mn.*)
    if (m % 5 === 0) return f('tw.' + k, { ...base, m: T['mn.' + m], t: T['mn.' + (60 - m)], tg: T['mng.' + (60 - m)] || T['mn.' + (60 - m)] });
    const one = k === 'past' ? m === 1 : m === 59;
    return f('tw.' + k + (one ? '1' : 'M'), { ...base, m, t: 60 - m, tg: 60 - m });
  }
  /** The spoken line for a time: a five-minute time's fixed line (at.3.15), or the minute template with digits. */
  function sayTime(t) {
    const m = minute(t), k = kindOf(t);
    if (m % 5 === 0) return { k: `at.${h12(t)}.${pad(m)}` };
    const one = k === 'past' ? m === 1 : m === 59;
    return { k: 'tw.' + k + (one ? '1' : 'M') + 's', v: { h: h12(t), n: h12(t + 60), hd: h12(t), nd: h12(t + 60), d: pad(m), m, t: 60 - m, tg: 60 - m } };
  }
  /** The part of the day a time is in, for "in the afternoon": morning (5 AM to noon), afternoon (to 6 PM), evening (to
   *  9 PM), night. */
  const dayPartOf = t => { const x = mod(t, DAY); return x < 720 ? (x < 300 ? 'night' : 'morning') : x < 1080 ? 'afternoon' : x < 1260 ? 'evening' : 'night'; };
  /** A length's key in the word table: dur.hm, dur.h1, dur.h, dur.m1, dur.m. */
  function durOf(n) {
    const { h, m } = split(n);
    if (h && m) return { k: h === 1 ? 'dur.h1m' : 'dur.hm', v: { h, m } };
    if (h) return { k: h === 1 ? 'dur.h1' : 'dur.h', v: { h } };
    return { k: m === 1 ? 'dur.m1' : 'dur.m', v: { m } };
  }

  /**
   * A line from the word table with its places filled. v's values: a number, a string, { time, ap } (a time: "8:30 AM",
   * spoken "8 30 AM"), { len } (a length: "1 hour 15 minutes", spoken with the table's w.* words) or { key } (another
   * line, shown only). spoken: the form the AI voice reads (no colon: the voice's allowlist takes numbers and the
   * table's w.* words in a line's places, server/services/tts-lines.js).
   */
  function fill(T, k, v, spoken) {
    const s = T[k] != null ? T[k] : k;
    if (!v) return s;
    return String(s).replace(/\{(\w+)\}/g, (x, y) => (v[y] == null ? x : val(T, v[y], spoken)));
  }
  function val(T, x, spoken) {
    if (typeof x === 'number' || typeof x === 'string') return String(x);
    if (x.time !== undefined) {
      const t = x.time, ap = x.ap ? ' ' + T[isPm(t) ? 'w.pm' : 'w.am'] : '';
      if (!spoken) return digital(t) + ap;
      return minute(t) === 0 ? `${h12(t)}${ap || ' ' + T['w.oclock']}` : `${h12(t)} ${pad(minute(t))}${ap}`;
    }
    if (x.len !== undefined) {
      if (!spoken) { const d = durOf(x.len); return fill(T, d.k, d.v); }
      const { h, m } = split(x.len), out = [];
      if (h) out.push(`${h} ${T[h === 1 ? 'w.hour' : 'w.hours']}`);
      if (m || !h) out.push(`${m} ${T[m === 1 ? 'w.minute' : 'w.minutes']}`);
      return out.join(' ');
    }
    if (x.key !== undefined) return T[x.key] != null ? T[x.key] : x.key;
    return '';
  }

  // ---------------------------------------------------------------- the clock face
  /** The number on the face a minute hand points at (15 -> 3), or null between numbers. */
  const minuteNumber = m => (m % 5 === 0 ? (m === 0 ? 12 : m / 5) : null);
  /** The angle of each hand (degrees clockwise from 12) for a time on the face; hourOff turns the hour hand away from
   *  where it belongs (Fix the Clock's "the hour hand is still on the 7"). */
  const handAngles = (t, hourOff) => ({ minute: minute(t) * 6, hour: mod((mod(t, 720) / 720) * 360 + (hourOff || 0), 360) });
  const handsApart = t => { const a = handAngles(t), d = Math.abs(a.minute - a.hour) % 360; return Math.min(d, 360 - d) >= 45; };
  /** A hand's angle turned on to deg by the shortest way (degrees, not wrapped: a turn past 12 keeps counting, so the
   *  minute hand carries the hour on and back, and the hour hand carries AM into PM). */
  const turn = (raw, deg) => { let d = mod(deg - raw, 360); if (d > 180) d -= 360; return raw + d; };
  /** Where a hand stands for a time, unwrapped: the minute hand 6 degrees a minute, the hour hand half a degree. */
  const rawOf = (t, hand) => (hand === 'minute' ? t * 6 : t * 0.5);
  /**
   * One step of a drag: the hand is at raw (rawOf when the drag began, then what this returned) and the pointer is at
   * deg. -> { raw, t, ang }: t is the time the hand will snap to, 0 to period - 1 (720 for a face, 1440 with AM and
   * PM); ang is where the hands are drawn while the finger is down ({ minute, hour } in degrees): exactly under the
   * pointer, never rounded, so the hand turns smoothly round the face and only settles on t when it is let go.
   *   - The minute hand: the time snaps to step minutes (stepFor: the step the problem teaches), and the hour hand
   *     follows it smoothly (drawn from the unrounded minutes, so it moves on through its hour as the minutes pass).
   *   - The hour hand: only the hour changes. The minutes stay exactly as they were; nothing is rounded again.
   */
  function handDrag(t, hand, raw, deg, step, period) {
    const P = period || 720, s = step || 1, r = turn(raw, deg);
    if (hand === 'minute') { const tc = r / 6; return { raw: r, t: mod(Math.round(tc / s) * s, P), ang: { minute: mod(r, 360), hour: mod(tc * 0.5, 360) } }; }
    const m = minute(t);
    return { raw: r, t: mod(Math.round((r - m * 0.5) / 30) * 60 + m, P), ang: { minute: m * 6, hour: mod(r, 360) } };
  }
  /** A whole drag from the time before to an angle, on a 12-hour face (the tests' and the keyboard's shortcut). */
  const dragTo = (before, hand, deg, step) => handDrag(mod(before, 720), hand, rawOf(mod(before, 720), hand), deg, step, 720).t;
  /** The time a clock problem is set to: a set, fix or leave problem's time, or the end or start of an elapsed time. */
  const wantOf = p => (p.type === 'el' ? (p.ask === 'e' ? p.b : p.ask === 's' ? p.a : null) : p.t);
  /**
   * The step the long hand settles on when it is let go: always one minute, in every band and level (the owner: "make
   * it always free moving by the minute"). While dragged it is not rounded at all (handDrag's ang). What makes a near
   * drag fair is the check's tolerance (tolFor), not a coarser step. (docs/decisions.md: free minutes.)
   */
  function stepFor() { return 1; }
  /**
   * How far off (in minutes, either way) a clock the student set may be and still be right: 2 when the answer is on an
   * hour, half hour, quarter or five and the problem's skill is not to the minute, so 6:29 for 6:30 is accepted (the
   * hands then move to the exact answer, and the praise says it). 0 for 3-5's Minutes past and to (the skill is the
   * exact minute) and any answer not on a five (3:07): those are exact, and one or two minutes off is "So close!".
   */
  function tolFor(band, p) {
    if (!p) return 0;
    const want = wantOf(p);
    if (want === undefined || want === null) return 0;
    if (band !== 'k2' && p.part === 'l3') return 0;
    // Plan Ahead's answers land on fives, but the skill is the counting: exact, and one or two off is "So close!"
    if (p.part === 'l6') return 0;
    return minute(want) % 5 === 0 ? 2 : 0;
  }
  /** The time line's step for a problem: five minutes, one only when the answer is not on a five. */
  function lineStep(band, p) {
    const want = p ? wantOf(p) : null;
    return want === undefined || want === null || minute(want) % 5 === 0 ? 5 : 1;
  }
  const angleGap = (a, b) => { const y = Math.abs(mod(a - b, 360)); return Math.min(y, 360 - y); };
  /**
   * Which hand a press takes, at this angle and this distance from the middle (0 the middle, 1 the rim). Each hand has
   * its own place: the short hand reaches 0.51 of the way out, the long one 0.81.
   *   - near the middle: the short hand (the long one is easy to take further out);
   *   - within the short hand's length and near it: the short hand, even when the long hand lies on top of it (12:00);
   *   - out past the short hand's tip, towards the rim: the long hand;
   *   - anywhere else: the nearer hand by angle, the long hand on a tie, so a press anywhere on the face drags.
   */
  function handFor(t, deg, r, hourOff) {
    const a = handAngles(t, hourOff), dm = angleGap(deg, a.minute), dh = angleGap(deg, a.hour);
    if (r !== undefined && r < 0.2) return 'hour';
    if (r !== undefined && r > 0.6) return 'minute';
    if (r !== undefined && dh <= 30) return 'hour';
    return dh + 8 < dm ? 'hour' : 'minute';
  }

  // ---------------------------------------------------------------- the parts of the game
  // kind: level (the lessons), game (Match, Fix, Real Life), beat (Beat the Clock: never in a set). n: problems a run.
  const PARTS = {
    k2: [
      { id: 'k1', kind: 'level', n: 8, badge: 'oclockStar' },
      { id: 'k2', kind: 'level', n: 8, badge: 'halfHero' },
      { id: 'k3', kind: 'level', n: 8, badge: 'dayParts' },
      { id: 'k4', kind: 'level', n: 8, badge: 'dayOrder' },
      { id: 'gm', kind: 'game', n: 8 },
      { id: 'gf', kind: 'game', n: 6 },
    ],
    '35': [
      { id: 'l1', kind: 'level', n: 8, badge: 'oclockStar' },
      { id: 'l2', kind: 'level', n: 8, badge: 'quarterMaster' },
      { id: 'l3', kind: 'level', n: 8, badge: 'minuteMaster' },
      { id: 'l4', kind: 'level', n: 10, badge: 'elapsedExpert' },
      { id: 'l5', kind: 'level', n: 10, badge: 'dayPlanner' },
      { id: 'l6', kind: 'level', n: 10, badge: 'planAhead' },
      { id: 'gm', kind: 'game', n: 8 },
      { id: 'gf', kind: 'game', n: 6 },
      { id: 'gr', kind: 'game', n: 10 },
      { id: 'gb', kind: 'beat', n: 10 },
    ],
  };
  const BANDS = ['k2', '35'];
  const partOf = (band, id) => (PARTS[band] || []).find(p => p.id === id) || null;
  /** The parts a teacher can put in a set (Beat the Clock never: it is timed, and only the student's own). */
  const assignable = band => (PARTS[band] || []).filter(p => p.kind !== 'beat').map(p => p.id);
  const levels = band => (PARTS[band] || []).filter(p => p.kind === 'level').map(p => p.id);
  /** What a part unlocks after, the first time through (then any part can be entered). */
  function unlockedBy(band, id) {
    const ls = levels(band), i = ls.indexOf(id);
    if (i > 0) return ls[i - 1];
    if (i === 0) return null;
    if (id === 'gr') return 'l4';
    return ls[0];   // Match, Fix and Beat the Clock open after the first level
  }

  // ---------------------------------------------------------------- the day (K-2 pictures, 3-5 planning)
  // part: the one part of the day a K-2 child does it in (Day Parts asks only these); null: it fits more than one (you
  // brush your teeth in the morning and at night), so only the routine (order) uses it
  // order: its place in the one day every child's family shares (ROUTINE); 0: never put in order with another picture,
  // since families do it at different times (brush teeth, a bath, play) or the sky does (the sun going down in summer
  // and in winter). Brush, play and bath are kept for their pictures and words only: no problem asks them.
  const ACTS = {
    wake: { part: 'morning', order: 1 }, brush: { part: null, order: 0 }, breakfast: { part: 'morning', order: 2 },
    school: { part: null, order: 3 }, play: { part: null, order: 0 }, home: { part: 'afternoon', order: 4 },
    dinner: { part: 'evening', order: 5 }, bath: { part: null, order: 0 }, bed: { part: 'night', order: 6 },
    park: { part: 'afternoon', order: 0 }, sunset: { part: 'evening', order: 0 }, stars: { part: 'night', order: 0 },
  };
  /** The pictures Day Parts asks about: each in exactly one part of the day. */
  const PART_ACTS = Object.keys(ACTS).filter(a => ACTS[a].part);
  /** The day in its one undeniable order (Order your day, and Day Parts' order problems): wake up, eat breakfast, go
   *  to school, come home from school, eat dinner, go to bed. Nothing whose time differs between families. */
  const ROUTINE = Object.keys(ACTS).filter(a => ACTS[a].order > 0).sort((a, b) => ACTS[a].order - ACTS[b].order);
  const DAY_PARTS = ['morning', 'afternoon', 'evening', 'night'];
  // Things that take a short or a long time (K-2's Short or long).
  const SHORT_LONG = { song: 'short', teeth: 'short', sneeze: 'short', shoes: 'short', handwash: 'short', schoolday: 'long', sleep: 'long', movie: 'long', trip: 'long', garden: 'long' };

  // ---------------------------------------------------------------- Plan Your Day (3-5): getting things done on time
  // Every problem is a story with its own numbers and one exact answer: no guessing how long something takes. The
  // things to do, and how long each can take in a story (minutes, in fives). Words: pl.<task> (a tile's label) and
  // tk.<task> (a sentence: "Homework takes 20 minutes.").
  const TASKS = { homework: [15, 30], reading: [10, 25], chores: [10, 20], game: [10, 25], snack: [10, 15] };
  // What you need to be done by: its story picture (art.js) and the hours it can be at (all in the afternoon). Words:
  // ev.<event> (the event and its time: "Dinner is at 5:50 PM.").
  const EVENTS = { dinner: { pic: 'oven', h: [17, 18] }, show: { pic: 'movie', h: [15, 18] }, friend: { pic: 'house', h: [14, 18] } };
  // The five kinds of story: sched (does it all fit before a time?), spare (how many minutes are left over?), bud (do
  // both fit in your free minutes?), when (which start time gets it all done in time?), leave (when must you leave, or
  // start getting ready, for school?). The first seven count within the hour; from the eighth on, the ones on a clock
  // cross one hour (never more: every plan is an hour or less).
  const DAY_TYPES = ['sched', 'spare', 'bud', 'when', 'leave'];
  const DAY_ORDER = ['sched', 'spare', 'bud', 'when', 'leave', 'bud', 'sched', 'spare', 'when', 'leave', 'sched', 'spare'];
  const DAY_CROSS = 7;
  // Seed 0's ten (hand-written; the answers are checked by hand in tests/unit/time-master.test.js).
  const DAY_FIXED = [
    { type: 'sched', start: R0(15, 0), items: [['homework', 20], ['snack', 15], ['reading', 15]], by: R0(16, 0) },
    { type: 'spare', event: 'show', ev: R0(16, 45), a: R0(16, 10), items: [['chores', 15]] },
    { type: 'bud', free: 45, items: [['homework', 25], ['game', 20]] },
    { type: 'when', event: 'dinner', ev: R0(17, 50), items: [['homework', 20], ['reading', 15]] },
    { type: 'leave', school: R0(8, 30), walk: 15, ready: 10, ask: 'leave' },
    { type: 'bud', free: 30, items: [['reading', 20], ['chores', 15]] },
    { type: 'sched', start: R0(16, 10), items: [['game', 20], ['chores', 15]], by: R0(16, 40) },
    { type: 'spare', event: 'friend', ev: R0(16, 15), a: R0(15, 40), items: [['snack', 10]] },
    { type: 'when', event: 'show', ev: R0(16, 10), items: [['homework', 25], ['chores', 10]] },
    { type: 'leave', school: R0(8, 10), walk: 15, ready: 20, ask: 'ready' },
  ];
  const minutesOf = xs => xs.reduce((s, x) => s + x[1], 0);
  /** The part of a Plan Your Day story that is counted on a clock: [from, to] (null for the free minutes, bud). */
  function daySpan(p) {
    if (p.type === 'sched') return [p.start, Math.max(p.start + minutesOf(p.items), p.by)];
    if (p.type === 'leave') return [p.t, p.school];
    if (p.type === 'when') return [p.t, p.ev];
    if (p.type === 'spare') return [p.a, p.ev];
    return null;
  }
  /** Clock times read as plain numbers (3:40 to 4:15 as 415 - 340 = 75): the mistake of not crossing the hour. */
  const asNumbers = (a, b) => (Math.floor(b / 60) * 100 + minute(b)) - (Math.floor(a / 60) * 100 + minute(a));

  // ---------------------------------------------------------------- Plan Ahead (3-5): getting there on time
  // Where you are going: its story picture (art.js), the hours it can start in (7 AM to 7 PM in all), and the ways to
  // get there (one leg, or two: a walk to the bus stop and then the bus). Its words: pa.<place> (the event and its time).
  const PLACES = {
    soccer: { pic: 'practice', h: [9, 18], go: [['walk'], ['bike'], ['car']] },
    dentist: { pic: 'tooth', h: [8, 17], go: [['car'], ['bus'], ['toBus', 'bus']] },
    party: { pic: 'party', h: [10, 18], go: [['walk'], ['bike'], ['car']] },
    movie: { pic: 'movie', h: [10, 18], go: [['car'], ['bus'], ['car', 'fromCar']] },
    library: { pic: 'book', h: [9, 17], go: [['walk'], ['bike'], ['toBus', 'bus']] },
    bus: { pic: 'bus', h: [8, 18], go: [['toBus']] },
    swim: { pic: 'pool', h: [8, 18], go: [['car'], ['bike'], ['car', 'fromCar']] },
    grandma: { pic: 'house', h: [9, 18], go: [['car'], ['toBus', 'bus']] },
    piano: { pic: 'piano', h: [14, 18], go: [['walk'], ['bike'], ['car']] },
    zoo: { pic: 'zoo', h: [8, 11], go: [['car'], ['bus'], ['toBus', 'bus']] },
  };
  // The steps before you leave, and how long each can take (minutes, in fives; all 5 to 25). Words: ps.<step> (a
  // sentence: "Packing your bag takes 15 minutes.") and w.sp.<step> (the step in a line: "to pack your bag").
  const STEPS = { dress: [5, 15], breakfast: [10, 25], pack: [5, 15], teeth: [5, 10], dog: [5, 10], shoes: [5, 10], snack: [5, 15] };
  // Ways to get there, and how long each takes. Words: tv.<leg> (a sentence) and w.leg.<leg> ("the bus ride").
  const LEGS = { walk: [5, 20], bike: [5, 20], car: [10, 30], bus: [10, 30], toBus: [5, 10], fromCar: [5, 5] };
  const PLAN_ASKS = ['start', 'leave', 'ontime', 'arrive'];
  /** A plan's numbers: { steps, trip (the travel), by (when you want to be there: the event, less any early), leave,
   *  start (when you start getting ready), total, arrive (from the given start s) }. */
  function planOf(p) {
    const steps = p.steps.reduce((s, x) => s + x[1], 0), trip = p.legs.reduce((s, x) => s + x[1], 0);
    const by = p.ev - (p.early || 0), leave = by - trip;
    const out = { steps, trip, by, leave, start: leave - steps, total: steps + trip + (p.early || 0) };
    if (p.s !== undefined) out.arrive = p.s + steps + trip;
    return out;
  }
  /** The part of a plan problem that is counted: back from when you want to be there (start, leave), or on from the
   *  given start (ontime, arrive). -> [from, to] in minutes. */
  function planSpan(p) {
    const x = planOf(p);
    if (p.ask === 'start') return [x.start, x.by];
    if (p.ask === 'leave') return [x.leave, x.by];
    return [p.s, x.arrive];
  }
  /** When the child starts getting ready in this problem (worked out, or given). */
  const planReady = p => (p.ask === 'ontime' || p.ask === 'arrive' ? p.s : planOf(p).start);
  // Seed 0's ten (hand-written; the answers are checked by hand in tests/unit/time-master.test.js).
  const PLAN_FIXED = [
    { ask: 'start', place: 'soccer', ev: R0(16, 0), steps: [['dress', 10], ['shoes', 5]], legs: [['bike', 10]] },
    { ask: 'leave', place: 'dentist', ev: R0(10, 45), steps: [['teeth', 5], ['dress', 10]], legs: [['car', 15]] },
    { ask: 'ontime', place: 'party', ev: R0(14, 0), steps: [['dress', 15], ['snack', 10]], legs: [['walk', 15]], s: R0(13, 15) },
    { ask: 'arrive', place: 'library', ev: R0(15, 45), steps: [['pack', 15], ['snack', 10]], legs: [['walk', 5]], s: R0(15, 5) },
    { ask: 'start', place: 'movie', ev: R0(10, 30), early: 10, steps: [['breakfast', 25], ['dress', 15], ['teeth', 10]], legs: [['car', 25]] },
    { ask: 'arrive', place: 'swim', ev: R0(10, 30), steps: [['pack', 10], ['snack', 10], ['shoes', 5]], legs: [['car', 20]], s: R0(9, 40) },
    { ask: 'leave', place: 'grandma', ev: R0(17, 10), steps: [['dress', 10], ['pack', 15], ['dog', 10]], legs: [['toBus', 5], ['bus', 20]] },
    { ask: 'ontime', place: 'piano', ev: R0(16, 30), steps: [['snack', 15], ['shoes', 5], ['pack', 10]], legs: [['bike', 25]], s: R0(15, 40) },
    { ask: 'start', place: 'zoo', ev: R0(8, 30), early: 10, steps: [['breakfast', 20], ['dress', 10], ['pack', 10], ['teeth', 5]], legs: [['car', 15]] },
    { ask: 'start', place: 'bus', ev: R0(8, 10), steps: [['dress', 10], ['breakfast', 15], ['dog', 10]], legs: [['toBus', 10]] },
  ];
  function R0(h, m) { return at(h, m); }

  // ---------------------------------------------------------------- the skills
  /** Does this problem need its part's skill? (The generator's own check, and the tests'.) */
  /** Every picture in the day's one order (ROUTINE), each after the one before it. */
  const inDayOrder = xs => xs.every((a, i) => ACTS[a] && ACTS[a].order > 0 && (i === 0 || ACTS[a].order > ACTS[xs[i - 1]].order));
  function skillOk(part, p) {
    const m = p.t === undefined ? null : minute(p.t);
    const rs = p.type === 'read' || p.type === 'set' || p.type === 'dread';
    switch (part) {
      case 'k1': return rs && m === 0;
      case 'k2': return rs && m === 30;
      case 'k3': return (p.type === 'part' && DAY_PARTS.includes(p.ans) && ACTS[p.act] && ACTS[p.act].part === p.ans)
        || (p.type === 'order' && p.by === 'part' && p.acts.length >= 3 && new Set(p.ans.map(a => ACTS[a].part)).size === p.ans.length && inDayOrder(p.ans));
      case 'k4': return (p.type === 'order' && p.by === 'routine' && p.acts.length >= 3 && inDayOrder(p.ans))
        || (p.type === 'next' && !!ACTS[p.act] && ACTS[p.act].order > 0 && !!ACTS[p.ans] && ACTS[p.ans].order === ACTS[p.act].order + (p.ask === 'after' ? 1 : -1)
          && p.choices.every(c => c === p.ans || (ACTS[c] && ACTS[c].order > 0 && (p.ask === 'after' ? ACTS[c].order < ACTS[p.act].order : ACTS[c].order > ACTS[p.act].order))))
        || (p.type === 'len' && SHORT_LONG[p.thing] === p.ans);
      case 'l1': return rs && (m === 0 || m === 30);
      case 'l2': return rs && (m === 15 || m === 45);
      case 'l3': return rs && m % 15 !== 0;
      case 'l4': case 'gr': {
        if (p.type !== 'el') return false;
        const n = elapsed(p.a, p.b);
        // a real interval (5 minutes to 3 hours) asked one of the three ways; Real Life tells it as a story
        return n >= 5 && n <= 180 && ['d', 'e', 's'].includes(p.ask) && (part !== 'gr' || !!p.story);
      }
      case 'l5': {
        // a story with its own numbers and one exact answer; every time from 7 AM to 7 PM, every plan an hour or less
        const inDay = ts => ts.every(x => x >= at(7, 0) && x <= at(19, 0));
        const tasksOk = xs => xs.every(x => TASKS[x[0]] && x[1] >= TASKS[x[0]][0] && x[1] <= TASKS[x[0]][1] && x[1] % 5 === 0) && new Set(xs.map(x => x[0])).size === xs.length;
        const n = p.items ? minutesOf(p.items) : 0, sp = daySpan(p);
        if (!DAY_TYPES.includes(p.type) || (p.type !== 'leave' && !tasksOk(p.items)) || (sp && (!inDay(sp) || sp[1] - sp[0] > 60))) return false;
        const picks = (want, ok) => p.choices.length === 4 && new Set(p.choices).size === 4 && p.choices.includes(want) && p.choices.every(ok);
        if (p.type === 'sched') return p.items.length >= 2 && p.items.length <= 3 && p.start + n !== p.by && p.ans === (p.start + n <= p.by ? 'yes' : 'no');
        if (p.type === 'bud') return p.items.length === 2 && p.free >= 20 && p.free % 5 === 0 && p.ans === (n <= p.free ? 'yes' : 'no');
        if (p.type === 'leave') return p.t === p.school - p.walk - (p.ask === 'ready' ? p.ready : 0) && handsApart(p.school);
        if (!EVENTS[p.event]) return false;
        // which start time: the latest that gets it all done, and every other choice too late (so only one works)
        if (p.type === 'when') return p.items.length === 2 && p.t === p.ev - n && picks(p.t, c => c >= p.t && c <= at(19, 0));
        return p.items.length >= 1 && p.items.length <= 2 && p.ans === p.ev - p.a - n && p.ans >= 5 && picks(p.ans, c => c > 0);
      }
      case 'l6': {
        if (p.type !== 'plan' || !PLAN_ASKS.includes(p.ask) || !PLACES[p.place] || p.steps.length < 2 || p.steps.length > 4 || !p.legs.length || p.legs.length > 2) return false;
        if (p.steps.some(x => !STEPS[x[0]] || x[1] < 5 || x[1] > 25 || x[1] % 5) || new Set(p.steps.map(x => x[0])).size !== p.steps.length) return false;
        if (p.legs.some(x => !LEGS[x[0]] || x[1] < 5 || x[1] % 5) || (p.early && p.early !== 10)) return false;
        const x = planOf(p), ready = planReady(p), end = Math.max(p.ev, x.arrive || 0);
        // the times between 7 AM and 7 PM, under two and a half hours in all, the start's hands apart on a clock
        if (x.total >= 150 || ready < at(7, 0) || end > at(19, 0) || !handsApart(ready)) return false;
        if (p.steps.some(y => y[0] === 'breakfast') && ready >= at(10, 0)) return false;
        if (p.ask === 'start') return p.t === x.start && handsApart(p.t);
        if (p.ask === 'leave') return p.t === x.leave && handsApart(p.t);
        if (p.ask === 'ontime') return p.ans === (x.arrive <= x.by ? 'yes' : 'no');
        return p.t === x.arrive && x.arrive <= p.ev && p.choices.length === 4 && p.choices.includes(p.t) && new Set(p.choices).size === 4;
      }
      case 'gm': return p.type === 'pair' && (p.with === 'digital' || p.with === 'words' || p.with === 'face');
      case 'gf': return p.type === 'fix' && fixWhat(p.show, p.t, p.off) !== null;
      case 'gb': return p.type === 'read';
      default: return false;
    }
  }
  /** What is wrong on a clock that shows `show` (its hour hand turned by off) for the time `want`: 'minute' (the
   *  minute hand points wrong, the hour is right), 'hour' (the minute hand is right), 'both', or null when it is right. */
  function fixWhat(show, want, off) {
    if (mod(show, 720) === mod(want, 720) && !off) return null;
    if (minute(show) === minute(want)) return 'hour';
    return h12(show) === h12(want) ? 'minute' : 'both';
  }

  // ---------------------------------------------------------------- reading a clock: choices and mistakes
  /** Four times to pick from for a clock: the time, and the mistakes children make reading it (the hands swapped, the
   *  hour hand read as the next hour or the one before, the number the minute hand is on read as minutes, quarter past
   *  and quarter to mixed up). */
  function readChoices(t, r, step) {
    const m = minute(t), h = h12(t), out = [mod(t, 720)];
    // K-2 (step 30) reads only the hour and the half hour, so every choice is one of those
    const add = x => { x = mod(x, 720); if (step === 30 && minute(x) % 30) return; if (!out.includes(x) && out.length < 4) out.push(x); };
    if (m === 15 || m === 45) add(at(h, 60 - m));                            // quarter past and quarter to mixed up
    if (m > 30) add(at(h + 1, m));                                           // the hour hand read as the next hour
    if (m >= 10 && m % 5 === 0) add(at(h, m / 5));                           // the minute number read as minutes
    if (m % 5 === 0) add(at(m === 0 ? 12 : m / 5, h === 12 ? 0 : h * 5));    // the hands swapped
    if (m === 0 || m === 30) add(at(h, 30 - m));                             // o'clock and half past mixed up
    add(t + 60); add(t - 60);
    let guard = 0;
    while (out.length < 4 && guard++ < 80) add(t + r.int(1, 10) * (step || 5));
    return r.shuffle(out);
  }
  /** Why a picked time is not the clock's: a line with the problem's own numbers, and the mistake (for the hints). */
  function readWhy(t, pick, band) {
    const m = minute(t), pm = minute(pick), num = minuteNumber(m) || 12, h = h12(t);
    if (band === 'k2') {
      if (m === pm) return { k: 'fb.k.short', v: { h }, last: 'hour' };
      return { k: m === 0 ? 'fb.k.long12' : 'fb.k.long6', v: {}, last: 'minute' };
    }
    if (m === pm && h12(pick) !== h) {
      if (m > 30) return { k: 'fb.hourNext', v: { h, n: h12(t + 60) }, last: 'hour' };
      return { k: 'fb.hourIs', v: { h }, last: 'hour' };
    }
    if (m === 0 && h12(pick) === (pm / 5 || 12)) return { k: 'fb.swap', v: { h }, last: 'minute' };
    if ((m === 15 && pm === 45) || (m === 45 && pm === 15)) return { k: m === 45 ? 'fb.qto' : 'fb.qpast', v: { n: num, m, h: m === 45 ? h12(t + 60) : h }, last: 'minute' };
    if (minuteNumber(m) !== null && pm === num) return { k: 'fb.minNumber', v: { n: num, m }, last: 'minute' };
    if (minuteNumber(m) !== null) return { k: 'fb.minIs', v: { n: num, m, w: pm }, last: 'minute' };
    return { k: 'fb.minCount', v: { b: Math.floor(m / 5) || 12, x: Math.floor(m / 5) * 5, m }, last: 'minute' };
  }
  /** Why a clock the student set is not the time (set the clock, Fix the Clock, find the end or start). */
  function setWhy(want, got, band, ap) {
    const wm = minute(want), gm = minute(got), gn = minuteNumber(gm), wn = minuteNumber(wm);
    if (band === 'k2') {
      if (wm !== gm) return { k: wm === 0 ? 'fb.k.setLong12' : 'fb.k.setLong6', v: {}, last: 'minute' };
      return { k: 'fb.k.setShort', v: { h: h12(want) }, last: 'hour' };
    }
    if (wm !== gm) {
      if (gn !== null && wn !== null) return { k: 'fb.setMin', v: { n: gn, m: gm, w: wn, x: wm }, last: 'minute' };
      return { k: 'fb.setMinAny', v: { m: gm, x: wm }, last: 'minute' };
    }
    if (h12(want) !== h12(got)) return wm > 30 ? { k: 'fb.setHourTo', v: { h: h12(want), n: h12(want + 60) }, last: 'hour' } : { k: 'fb.setHour', v: { h: h12(got), w: h12(want) }, last: 'hour' };
    if (ap && isPm(want) !== isPm(got)) return { k: isPm(want) ? 'fb.wantPm' : 'fb.wantAm', v: {}, last: 'ap' };
    return null;
  }
  /** Hints for reading or setting a time, from the problem's numbers: the first about the last mistake. */
  function clockHints(t, last, band) {
    const m = minute(t), num = minuteNumber(m) || 12, k = kindOf(t), h = h12(t), n = h12(t + 60);
    if (band === 'k2') {
      const long = { k: m === 0 ? 'h.k.long12' : 'h.k.long6', v: {} };
      const short = { k: m === 0 ? 'h.k.shortOn' : 'h.k.shortPast', v: { h } }, both = { k: 'h.k.both', v: {} };
      // after a mistake the feedback has already pointed at the hand that was wrong, so the ladder goes on from there:
      // what that hand tells (the long hand: o'clock or half past; the short hand: the hour), then the other hand
      if (last === 'minute') return [{ k: 'h.k.longWhich', v: {} }, short, both];
      if (last === 'hour') return [m === 0 ? { k: 'h.k.shortHour', v: { h } } : short, long, both];
      return [long, short, both];
    }
    const minuteHint = k === 'oclock' ? { k: 'h.oclock', v: {} } : k === 'half' ? { k: 'h.half', v: {} }
      : k === 'qpast' ? { k: 'h.qpast', v: {} } : k === 'qto' ? { k: 'h.qto', v: { n } }
        : m % 5 === 0 ? { k: m < 30 ? 'h.count5' : 'h.countTo', v: { n: num, m, t: 60 - m } } : { k: 'h.countOne', v: { b: Math.floor(m / 5) || 12, x: Math.floor(m / 5) * 5, m } };
    const hourHint = m > 30 ? { k: 'h.hourBefore', v: { h, n } } : m === 0 ? { k: 'h.hourOn', v: { h } } : { k: 'h.hourAfter', v: { h, n } };
    const first = last === 'hour' ? hourHint : last === 'ap' ? { k: 'h.ap', v: {} } : minuteHint;
    const rest = [minuteHint, hourHint].filter(x => x !== first);
    return [first, ...rest, { k: 'h.say', v: {} }].slice(0, 3);
  }

  // ---------------------------------------------------------------- elapsed time
  /** The lengths to pick from for "how long?": the length, and the mistakes (taking the minutes away without crossing
   *  the hour, counting an hour as 100 minutes, an hour too many or too few). */
  function lengthChoices(a, b, r) {
    const n = elapsed(a, b), out = [n];
    const add = x => { if (x > 0 && x < 600 && !out.includes(x) && out.length < 4) out.push(x); };
    const ma = minute(a), mb = minute(b);
    if (mb < ma) add(ma - mb);                                              // 9:45 to 10:20 as 45 - 20 = 25
    const asNumbers = (Math.floor(b / 60) * 100 + mb) - (Math.floor(a / 60) * 100 + ma);
    if (asNumbers !== n) add(asNumbers);                                    // 10:20 - 9:45 as 1020 - 945 = 75
    add(n + 60); add(n - 60); add(n + 10); add(n - 5);
    let guard = 0;
    while (out.length < 4 && guard++ < 50) add(n + r.int(1, 6) * 5);
    return r.shuffle(out);
  }
  /** Why a length is not the one asked for (find the elapsed time). */
  function lengthWhy(a, b, pick) {
    const n = elapsed(a, b), marks = hourMarks(a, b), ma = minute(a), mb = minute(b);
    if (marks.length && mb < ma && pick === ma - mb) return { k: 'fb.crossHour', v: { a: { time: a }, b: { time: b }, h: { time: marks[0] }, x: 60 - ma, y: mb }, last: 'cross' };
    const asNumbers = (Math.floor(b / 60) * 100 + mb) - (Math.floor(a / 60) * 100 + ma);
    if (pick === asNumbers && marks.length) return { k: 'fb.hundred', v: { h: { time: marks[0] } }, last: 'cross' };
    if (pick - n === 60) return { k: 'fb.hourTooMany', v: {}, last: 'hours' };
    if (n - pick === 60) return { k: 'fb.hourTooFew', v: {}, last: 'hours' };
    if (marks.length) return { k: 'fb.hopTo', v: { h: { time: marks[0] }, x: 60 - ma }, last: 'cross' };
    return { k: 'fb.countOn', v: { a: ma, b: mb, n, s: { time: a, ap: true }, e: { time: b, ap: true } }, last: 'count' };
  }
  /** Why an end or start time is not the one asked for (find the end, find the start). */
  function timeWhy(p, got) {
    const n = elapsed(p.a, p.b), want = p.ask === 'e' ? p.b : p.a;
    if (mod(got, 720) === mod(want, 720) && p.ap && isPm(got) !== isPm(want)) return { k: isPm(want) ? 'fb.wantPm' : 'fb.wantAm', v: {}, last: 'ap' };
    const off = p.ask === 'e' ? elapsed(p.a, got) : elapsed(got, p.b);
    if (minute(got) === minute(want)) return { k: 'fb.elHour', v: { got: { time: got, ap: !!p.ap }, x: { len: off }, n: { len: n } }, last: 'hours' };
    return { k: p.ask === 'e' ? 'fb.elEnd' : 'fb.elStart', v: { got: { time: got, ap: !!p.ap }, x: { len: off }, n: { len: n } }, last: 'count' };
  }
  /** Hints for elapsed time, as Number Quest teaches it: hop to the next hour, then the hours, then the minutes left. */
  function elapsedHints(p, last) {
    const n = elapsed(p.a, p.b), marks = hourMarks(p.a, p.b), ma = minute(p.a), { h, m } = split(n);
    if (p.ask === 'd') {
      if (!marks.length) return [{ k: 'h.elSame', v: { a: ma, b: minute(p.b) } }, { k: 'h.elCount', v: { a: ma, b: minute(p.b), n } }, { k: 'h.timeline', v: {} }];
      const first = 60 - ma, rest = n - first;
      const hop = { k: 'h.elHop', v: { a: { time: p.a }, h: { time: marks[0] }, x: first } };
      const left = { k: 'h.elRest', v: { h: { time: marks[0] }, b: { time: p.b }, y: { len: rest }, x: first, n: { len: n } } };
      return last === 'hours' ? [left, hop, { k: 'h.timeline', v: {} }] : [hop, left, { k: 'h.timeline', v: {} }];
    }
    const hours = { k: p.ask === 'e' ? 'h.elAddHours' : 'h.elBackHours', v: { a: { time: p.a }, b: { time: p.b }, h, m } };
    const mins = { k: p.ask === 'e' ? 'h.elAddMin' : 'h.elBackMin', v: { m, x: 60 - minute(p.ask === 'e' ? p.a : p.b) } };
    const ap = { k: 'h.ap', v: {} };
    const out = last === 'ap' ? [ap, hours, mins] : last === 'count' && h ? [mins, hours] : [hours, mins];
    return out.concat({ k: 'h.timeline', v: {} }).slice(0, 3);
  }
  /** The timeline's window for an interval: whole hours around it, at least two hours wide. */
  function windowFor(a, b) {
    const n = elapsed(a, b);
    const w0 = Math.floor(a / 60) * 60;
    let w1 = Math.ceil((a + n) / 60) * 60;
    if (w1 === a + n) w1 += 60;
    if (w1 - w0 < 120) w1 = w0 + 120;
    return [w0, w1];
  }

  // ---------------------------------------------------------------- the generators
  const R = (h, m) => at(h, m);
  // The given lists (the build prompt's), used for seed 0: a teacher's default set, and the first time through.
  const FIXED = {
    k1: [R(3, 0), R(7, 0), R(12, 0), R(9, 0), R(5, 0), R(1, 0), R(10, 0), R(6, 0), R(2, 0), R(8, 0), R(11, 0), R(4, 0)],
    k2: [R(3, 30), R(7, 30), R(12, 30), R(9, 30), R(6, 30), R(11, 30), R(4, 30), R(8, 30), R(1, 30), R(10, 30), R(2, 30), R(5, 30)],
    l1: [R(3, 0), R(6, 30), R(9, 0), R(1, 30), R(12, 0), R(4, 30), R(8, 0), R(11, 30), R(2, 0), R(7, 30), R(10, 0), R(5, 30)],
    l2: [R(2, 15), R(5, 45), R(8, 15), R(11, 45), R(3, 15), R(6, 45), R(9, 15), R(10, 45), R(1, 15), R(12, 45), R(4, 15), R(7, 45)],
    l3five: [R(4, 5), R(4, 10), R(4, 20), R(4, 25), R(4, 35), R(4, 40), R(4, 50), R(4, 55)],
    l3one: [R(3, 7), R(3, 23), R(3, 41), R(3, 58), R(5, 12), R(6, 33)],
    l4: [
      { a: R(9, 0), b: R(9, 45), ask: 'd' }, { a: R(9, 45), b: R(10, 20), ask: 'd' }, { a: R(14, 15), b: R(15, 5), ask: 'd' },
      { a: R(8, 30), b: R(9, 10), ask: 'e' }, { a: R(10, 35), b: R(11, 0), ask: 's' }, { a: R(13, 20), b: R(14, 5), ask: 'd' },
      { a: R(15, 45), b: R(17, 5), ask: 'e' }, { a: R(15, 20), b: R(16, 30), ask: 's' }, { a: R(18, 50), b: R(19, 35), ask: 'd' },
      { a: R(10, 15), b: R(11, 10), ask: 'e' },
    ],
  };
  // Real Life: ten story shapes (the times change with the seed; the shape of each story stays). ask: d (how long),
  // e (when does it end), s (when did it start). Each makes { a, b } from the random numbers.
  const STORIES = [
    { story: 'early', pic: 'bell', ask: 'd', fix: [R(8, 5), R(8, 30)], make: r => { const b = R(8, r.pick([15, 30, 45])); return { a: b - r.pick([15, 20, 25, 35]), b }; } },
    { story: 'lunch', pic: 'lunch', ask: 'd', fix: [R(11, 40), R(12, 15)], make: r => { const b = R(12, r.pick([0, 10, 15, 20])); return { a: b - r.pick([25, 35, 40, 45]), b }; } },
    { story: 'busTo', pic: 'bus', ask: 'e', fix: [R(7, 45), R(8, 20)], make: r => { const a = R(7, r.pick([35, 40, 45, 50])); return { a, b: a + r.pick([25, 30, 35, 40]) }; } },
    { story: 'busFrom', pic: 'bus', ask: 's', fix: [R(7, 45), R(8, 20)], make: r => { const b = R(8, r.pick([10, 15, 20, 25])); return { a: b - r.pick([25, 30, 35, 40]), b }; } },
    { story: 'practice', pic: 'practice', ask: 'e', fix: [R(16, 0), R(17, 15)], make: r => { const a = R(r.pick([15, 16]), r.pick([0, 15, 30])); return { a, b: a + r.pick([60, 75, 90]) }; } },
    { story: 'game', pic: 'practice', ask: 'd', fix: [R(14, 30), R(16, 5)], make: r => { const a = R(14, r.pick([15, 30, 40])); return { a, b: a + r.pick([65, 80, 95]) }; } },
    { story: 'cake', pic: 'oven', ask: 'e', fix: [R(15, 20), R(16, 5)], make: r => { const a = R(15, r.pick([20, 25, 35])); return { a, b: a + r.pick([40, 45, 50]) }; } },
    { story: 'dinner', pic: 'oven', ask: 's', fix: [R(17, 10), R(18, 0)], make: r => { const b = R(18, r.pick([0, 15, 30])); return { a: b - r.pick([40, 45, 50, 55]), b }; } },
    { story: 'movieEnd', pic: 'movie', ask: 'e', fix: [R(19, 10), R(21, 0)], make: r => { const a = R(19, r.pick([5, 10, 20])); return { a, b: a + r.pick([95, 100, 110]) }; } },
    { story: 'movieStart', pic: 'movie', ask: 's', fix: [R(19, 10), R(21, 0)], make: r => { const b = R(21, r.pick([0, 10, 15])); return { a: b - r.pick([95, 100, 110]), b }; } },
  ];
  // Fix the Clock (3-5): a story's time, and the clock as it was set wrong (off: the hour hand left behind, in degrees).
  const FIX_FIXED = [
    { t: R(4, 50), show: R(4, 35), story: 'fixSnack' }, { t: R(7, 45), show: R(7, 45), off: -22.5, story: 'fixRead' },
    { t: R(2, 30), show: R(6, 10), story: 'fixPark' }, { t: R(9, 45), show: R(9, 15), story: 'fixBus' },
    { t: R(11, 0), show: R(10, 0), story: 'fixLunch' }, { t: R(3, 45), show: R(4, 45), story: 'fixBath' },
  ];
  const FIX_STORIES = ['fixSnack', 'fixRead', 'fixPark', 'fixBus', 'fixLunch', 'fixBath'];

  /**
   * Read and set problems for a list of times, in a round of four that goes both ways between the two clocks:
   *   read   an analog clock; pick its time (digital, or in words in 3-5's second half);
   *   set    the analog clock from a time (a digital chip, or words in 3-5);
   *   dread  a digital clock face; pick the analog clock that shows it (or, in 3-5's second half, the words);
   *   set    the analog clock from a digital clock face (show: 'face').
   */
  function readOrSet(list, r, band) {
    const step = band === 'k2' ? 30 : 5, k2 = band === 'k2';
    return list.map((t, i) => {
      const j = i % 4, late = !k2 && i % 8 >= 4;
      const p = { type: j === 0 ? 'read' : j === 2 ? 'dread' : 'set', t: mod(t, 720) };
      p.show = j === 3 ? 'face' : j === 2 ? (late ? 'words' : 'clocks') : !k2 && (late ? j === 0 : j === 1) ? 'words' : 'digital';
      if (p.type !== 'set') p.choices = readChoices(p.t, r, step);
      return p;
    });
  }
  const FIVES = [5, 10, 20, 25, 35, 40, 50, 55];
  const ONES = Array.from({ length: 60 }, (_, i) => i).filter(m => m % 5 !== 0);
  /** New times on a level's grain. */
  function someTimes(part, n, r) {
    const out = [], seen = new Set();
    const one = i => {
      const h = r.int(1, 12);
      if (part === 'k1') return at(h, 0);
      if (part === 'k2') return at(h, 30);
      if (part === 'l1') return at(h, i % 2 ? 30 : 0);
      if (part === 'l2') return at(h, i % 2 ? 45 : 15);
      if (part === 'l3') return at(h, i < Math.ceil(n / 2) ? r.pick(FIVES) : r.pick(ONES));
      return at(h, r.int(0, 59));
    };
    let guard = 0;
    while (out.length < n && guard++ < 500) { const t = mod(one(out.length), 720); if (seen.has(t)) continue; seen.add(t); out.push(t); }
    return out;
  }

  /**
   * The problems of one part: gen(band, part, { seed, n, pool }) -> { problems, dropped }. seed 0 is the given set (the
   * build prompt's lists where there are any); any other seed makes new numbers in the same shapes. pool: for Beat the
   * Clock, the levels the student has finished (their times are mixed). Every problem passes skillOk(part) or is
   * dropped (and listed in dropped, so a test can see none ever is).
   */
  function gen(band, part, o) {
    o = o || {};
    const def = partOf(band, part);
    const n = Math.max(1, Math.min(12, o.n || (def ? def.n : 8)));
    const seed = (o.seed || 0) >>> 0;
    const r = rng(seed * 31 + part.charCodeAt(0) * 7 + part.charCodeAt(1) * 3 + (band === 'k2' ? 1000 : 2000));
    const fixed = seed === 0;
    let ps = [];
    if (part === 'k1' || part === 'k2' || part === 'l1' || part === 'l2') {
      ps = readOrSet(fixed ? FIXED[part].slice(0, n) : someTimes(part, n, r), r, band);
    } else if (part === 'l3') {
      const half = Math.ceil(n / 2);
      ps = readOrSet(fixed ? FIXED.l3five.slice(0, half).concat(FIXED.l3one.slice(0, n - half)) : someTimes('l3', n, r), r, band);
    } else if (part === 'k3') {
      const acts = r.shuffle(PART_ACTS);
      for (let i = 0; i < n; i++) {
        if (i % 4 === 3) {
          // order pictures of a day, one from each part of the day, all from the day's one order (ROUTINE): never the
          // park or the sun going down, whose time differs between families and seasons
          const k = i % 8 === 7 ? 4 : 3, parts = r.shuffle(DAY_PARTS).slice(0, k).sort((x, y) => DAY_PARTS.indexOf(x) - DAY_PARTS.indexOf(y));
          const pics = parts.map(pt => r.pick(ROUTINE.filter(a => ACTS[a].part === pt)));
          let acts2 = r.shuffle(pics); if (acts2.join() === pics.join()) acts2 = acts2.slice(1).concat(acts2[0]);
          ps.push({ type: 'order', acts: acts2, ans: pics, by: 'part' });
        } else {
          const act = acts[i % acts.length];
          ps.push({ type: 'part', act, ans: ACTS[act].part, choices: DAY_PARTS.slice() });
        }
      }
    } else if (part === 'k4') {
      const things = r.shuffle(Object.keys(SHORT_LONG));
      for (let i = 0; i < n; i++) {
        const kind = i % 3;
        if (kind === 0) {
          // seed 0's first: the day's five big moments; then 4 or 3 of the day, always in its one order
          let pics;
          if (i === 0 && fixed) pics = ['wake', 'breakfast', 'school', 'dinner', 'bed'];
          else { const k = i % 2 ? 4 : 3; pics = r.shuffle(ROUTINE).slice(0, k).sort((x, y) => ACTS[x].order - ACTS[y].order); }
          let acts2 = r.shuffle(pics); if (acts2.join() === pics.join()) acts2 = acts2.slice(1).concat(acts2[0]);
          ps.push({ type: 'order', acts: acts2, ans: pics, by: 'routine' });
        } else if (kind === 1) {
          // "What do you do after this?": the answer is the one picture after it; the two others are both before it
          // (and the other way round for "before"), so no other choice is also after it later in the day
          const ask = fixed && i === 1 ? 'after' : fixed && i === 4 ? 'before' : r.next() < 0.5 ? 'after' : 'before';
          const idx = fixed && i === 1 ? 2 : fixed && i === 4 ? 1 : ask === 'after' ? r.int(2, ROUTINE.length - 2) : r.int(1, ROUTINE.length - 3);
          const act = ROUTINE[idx], ans = ROUTINE[ask === 'after' ? idx + 1 : idx - 1];
          const others = r.shuffle(ask === 'after' ? ROUTINE.slice(0, idx) : ROUTINE.slice(idx + 1)).slice(0, 2);
          ps.push({ type: 'next', ask, act, ans, choices: r.shuffle([ans, ...others]) });
        } else {
          const thing = fixed && i === 2 ? 'song' : fixed && i === 5 ? 'schoolday' : things[i % things.length];
          ps.push({ type: 'len', thing, ans: SHORT_LONG[thing] });
        }
      }
    } else if (part === 'l4') {
      const list = fixed ? FIXED.l4.slice(0, n).map(x => ({ ...x })) : [];
      let guard = 0;
      while (list.length < n && guard++ < 200) {
        const ask = ['d', 'e', 's'][list.length % 3];
        // most cross the hour (the core skill): a start late in its hour and a length that carries it past
        const cross = list.length % 4 !== 0;
        const ma = cross ? r.pick([30, 35, 40, 45, 50, 55]) : r.pick([0, 5, 10, 15]);
        const len = cross ? r.pick([20, 25, 35, 40, 45, 50, 65, 70, 80, 95]) : r.pick([20, 25, 30, 35, 40]);
        const a = at(r.int(7, 17), ma);
        if (cross !== crossesHour(a, a + len)) continue;
        list.push({ a, b: a + len, ask });
      }
      ps = list.map(x => elProblem(x, r));
    } else if (part === 'gr') {
      const list = [];
      for (let i = 0; i < n; i++) {
        const s = STORIES[i % STORIES.length], ab = fixed && i < STORIES.length ? { a: s.fix[0], b: s.fix[1] } : s.make(r);
        list.push({ a: ab.a, b: ab.b, ask: s.ask, story: s.story, pic: s.pic });
      }
      ps = list.map(x => elProblem(x, r));
    } else if (part === 'l5') {
      ps = dayProblems(n, r, fixed);
    } else if (part === 'l6') {
      ps = planProblems(n, r, fixed);
    } else if (part === 'gm') {
      const times = [], seen = new Set();
      let guard = 0;
      while (times.length < n && guard++ < 400) {
        const t = mod(band === 'k2' ? at(r.int(1, 12), r.pick([0, 30])) : at(r.int(1, 12), r.int(0, 11) * 5), 720);
        if (!seen.has(t)) { seen.add(t); times.push(t); }
      }
      // each clock is matched to a digital clock face or (3-5) the time in words: one kind for every card in a grid
      // (a round of 4), so a grid never mixes them; 3-5 takes turns, round by round
      ps = times.map((t, i) => ({ type: 'pair', t, with: band === 'k2' || Math.floor(i / 4) % 2 === 0 ? 'face' : 'words' }));
    } else if (part === 'gf') {
      for (let i = 0; i < n; i++) {
        let t, show, off = 0;
        let tries = 0;
        // the clock to fix never starts with its hands lying on each other, so the hand pressed is never in doubt
        do {
          if (fixed && band === '35' && i < FIX_FIXED.length) ({ t, show, off = 0 } = FIX_FIXED[i]);
          else if (band === 'k2') {
            const h = r.int(1, 12), half = r.next() < 0.5;
            t = at(h, half ? 30 : 0);
            show = i % 2 === 0 ? at(h, half ? 0 : 30) : at(h + r.pick([2, 3, 4, 5]), half ? 30 : 0);
          } else {
            t = at(r.int(1, 12), r.int(0, 11) * 5);
            const kind = i % 3;
            if (kind === 0) show = at(h12(t), (minute(t) + r.pick([10, 20, 30])) % 60);
            else if (kind === 1) show = t + r.pick([60, 120, -60]);
            else show = t + r.pick([95, 130, -85]);
          }
        } while (!(fixed && band === '35' && i < FIX_FIXED.length) && !handsApart(show) && ++tries < 20);
        ps.push({ type: 'fix', t: mod(t, 720), show: mod(show, 720), off, story: FIX_STORIES[i % FIX_STORIES.length] });
      }
    } else if (part === 'gb') {
      const pool = o.pool && o.pool.length ? o.pool : ['l1'];
      const grain = pool.includes('l3') ? 'l3' : pool.includes('l2') ? 'mix2' : 'l1';
      const times = [], seen = new Set();
      let guard = 0;
      while (times.length < n && guard++ < 400) {
        const h = r.int(1, 12), i = times.length;
        const m = grain === 'l1' ? r.pick([0, 30]) : grain === 'mix2' ? r.pick([0, 15, 30, 45]) : i % 3 === 0 ? r.pick([0, 15, 30, 45]) : r.pick(FIVES.concat(ONES.slice(0, 6)));
        const t = at(h, m); if (seen.has(t)) continue; seen.add(t); times.push(t);
      }
      ps = times.map(t => ({ type: 'read', t, show: 'digital', choices: readChoices(t, r, 5) }));
    }
    const kept = [], dropped = [];
    for (const p of ps) { p.part = part; (skillOk(part, p) ? kept : dropped).push(p); }
    return { problems: kept, dropped };
  }
  /**
   * Plan Your Day's round: the five kinds of story in turn (DAY_ORDER). The first seven count within the hour; from the
   * eighth on, the ones on a clock cross one hour. Seed 0: DAY_FIXED.
   */
  function dayProblems(n, r, fixed) {
    const out = [], ids = Object.keys(TASKS), evs = Object.keys(EVENTS);
    const five = (lo, hi) => 5 * r.int(Math.ceil(lo / 5), Math.floor(hi / 5));
    const tasks = k => r.shuffle(ids).slice(0, k).map(id => [id, five(TASKS[id][0], TASKS[id][1])]);
    const evAt = e => at(r.int(EVENTS[e].h[0], EVENTS[e].h[1]), five(0, 55));
    let guard = 0;
    while (out.length < n && guard++ < 5000) {
      const i = out.length, type = DAY_ORDER[i % DAY_ORDER.length], cross = i >= DAY_CROSS;
      const fix = fixed && i < DAY_FIXED.length;
      let x;
      if (fix) x = JSON.parse(JSON.stringify(DAY_FIXED[i]));
      else if (type === 'sched') {
        const items = tasks(r.int(2, 3)), start = at(r.int(15, 17), five(0, 55));
        x = { type, start, items, by: start + minutesOf(items) + r.pick([-15, -10, -5, 5, 10, 15]) };
      } else if (type === 'bud') {
        const items = tasks(2);
        x = { type, free: minutesOf(items) + r.pick([-10, -5, 0, 5, 10]), items };
      } else if (type === 'leave') {
        // the first of a round asks when to leave, the next when to start getting ready, and so on
        const ask = out.filter(q => q.type === 'leave').length % 2 ? 'ready' : 'leave';
        x = { type, school: at(8, r.pick([0, 10, 15, 20, 30])), walk: five(5, 20), ready: five(10, 20), ask };
      } else if (type === 'when') {
        const event = r.pick(evs), items = tasks(2);
        if (items[0][1] === items[1][1]) continue;
        x = { type, event, ev: evAt(event), items };
      } else {
        const event = r.pick(evs), items = tasks(i >= 5 ? r.int(1, 2) : 1), ev = evAt(event);
        x = { type, event, ev, a: ev - five(20, 55), items };
      }
      const p = dayProblem(x, r), sp = daySpan(p);
      if (!skillOk('l5', { ...p })) { if (fix) throw new Error('DAY_FIXED ' + i); continue; }
      if (!fix && sp && crossesHour(sp[0], sp[1]) !== cross) continue;
      out.push(p);
    }
    return out;
  }
  /** A Plan Your Day problem from its story: the answer (ans: yes or no, or the minutes left; t: a time) and the choices. */
  function dayProblem(x, r) {
    const p = x, n = p.items ? minutesOf(p.items) : 0;
    if (p.type === 'sched') { p.ap = true; p.ans = p.start + n <= p.by ? 'yes' : 'no'; }
    else if (p.type === 'bud') p.ans = n <= p.free ? 'yes' : 'no';
    else if (p.type === 'leave') { p.t = p.school - p.walk - (p.ask === 'ready' ? p.ready : 0); p.ap = true; }
    else if (p.type === 'when') { p.pic = EVENTS[p.event].pic; p.ap = true; p.t = p.ev - n; p.choices = whenChoices(p, r); }
    else { p.pic = EVENTS[p.event].pic; p.ap = true; p.ans = p.ev - p.a - n; p.choices = spareChoices(p, r); }
    return p;
  }
  /** The four start times for "which start time gets it all done?": the latest that works, and the times the common
   *  mistakes give, every one too late (the hour not crossed back, one task left out, counted on instead of back). */
  function whenChoices(p, r) {
    const n = minutesOf(p.items), out = [p.t];
    const add = v => { if (v > p.t && v <= at(19, 0) && !out.includes(v) && out.length < 4) out.push(v); };
    if (crossesHour(p.t, p.ev)) add(p.t + 60);
    p.items.slice().sort((a, b) => b[1] - a[1]).forEach(y => add(p.ev - y[1]));
    add(p.ev + n);
    [5, 10, 15, 20].forEach(d2 => add(p.t + d2));
    return r.shuffle(out);
  }
  /** The four lengths for "how many minutes are left over?": the answer, and the mistakes (the task not taken away, the
   *  task added, the clock read as plain numbers across the hour), then near ones. */
  function spareChoices(p, r) {
    const n = minutesOf(p.items), g = p.ev - p.a, out = [p.ans];
    const add = v => { if (v > 0 && v < 120 && !out.includes(v) && out.length < 4) out.push(v); };
    add(g);
    if (crossesHour(p.a, p.ev)) add(asNumbers(p.a, p.ev) - n);
    add(g + n);
    [5, -5, 10, -10, 15].forEach(d2 => add(p.ans + d2));
    return r.shuffle(out);
  }
  /**
   * Plan Ahead's round: the four questions mixed (start getting ready, leave home, on time, get there). The first four
   * count within the hour; from the fifth on every one crosses one hour or more. Seed 0: PLAN_FIXED.
   */
  const PLAN_ORDER = ['start', 'leave', 'ontime', 'arrive', 'start', 'arrive', 'leave', 'ontime', 'start', 'start', 'leave', 'arrive'];
  function planProblems(n, r, fixed) {
    const out = [], places = r.shuffle(Object.keys(PLACES)), ids = Object.keys(STEPS);
    if (fixed) PLAN_FIXED.slice(0, n).forEach(x => out.push(planProblem(JSON.parse(JSON.stringify(x)), r)));
    const five = (lo, hi) => 5 * r.int(lo / 5, hi / 5);
    let guard = 0;
    while (out.length < n && guard++ < 5000) {
      const i = out.length, ask = PLAN_ORDER[i % PLAN_ORDER.length], cross = i >= 4;
      const place = places[(i + Math.floor(guard / 40)) % places.length], P = PLACES[place];
      const steps = r.shuffle(ids).slice(0, cross ? r.int(2, 4) : 2).map(id => [id, five(STEPS[id][0], STEPS[id][1])]);
      const legs = r.pick(P.go).map(g => [g, five(LEGS[g][0], LEGS[g][1])]);
      const x = { ask, place, ev: at(r.int(P.h[0], P.h[1]), five(0, 55)), steps, legs };
      if (ask !== 'arrive' && r.next() < 0.3) x.early = 10;
      const y = planOf(x);
      if (ask === 'ontime') x.s = y.start + r.pick([-10, -5, 0, 5, 10, 15]);
      if (ask === 'arrive') x.s = y.start - r.pick([0, 5, 10]);
      const p = planProblem(x, r), sp = planSpan(p);
      if (crossesHour(sp[0], sp[1]) !== cross || !skillOk('l6', { ...p })) continue;
      if (out.length < places.length && out.some(q => q.place === p.place)) continue;
      // "when will you get there?": at least two of the wrong times are mistakes a child makes (not a step the same length as the trip)
      if (ask === 'arrive' && p.choices.filter(c => c !== p.t && planPickWhy(p, c).why.k !== 'fb.planPickOff').length < 2) continue;
      out.push(p);
    }
    return out;
  }
  /** A plan problem from its story: the answer (t, or ans for "on time?") and, for "get there", the four times to pick. */
  function planProblem(x, r) {
    const p = { type: 'plan', ask: x.ask, place: x.place, pic: PLACES[x.place].pic, ev: x.ev, steps: x.steps, legs: x.legs, ap: true };
    if (x.early) p.early = x.early;
    if (x.s !== undefined) p.s = x.s;
    const y = planOf(p);
    if (p.ask === 'start') p.t = y.start;
    else if (p.ask === 'leave') p.t = y.leave;
    else if (p.ask === 'ontime') p.ans = y.arrive <= y.by ? 'yes' : 'no';
    else { p.t = y.arrive; p.choices = planChoices(p, r); }
    return p;
  }
  /** The four times to pick from for "what time will you get there?": the time, and the times the common mistakes give
   *  (the hour not carried when the minutes cross it, the trip left out, a step left out: the longest first). */
  function planChoices(p, r) {
    const y = planOf(p), want = p.t, out = [want];
    // every choice after the start, but the hour mistake, which can land before it (3:45 and 40 minutes as 3:25)
    const add = (v, any) => { if ((any ? v >= at(6, 0) : v > p.s) && v < at(20, 0) && !out.includes(v) && out.length < 4) out.push(v); };
    if (crossesHour(p.s, want)) add(want - 60, true);
    add(want - y.trip);
    p.steps.slice().sort((a, b) => b[1] - a[1]).forEach(s2 => add(want - s2[1]));
    if (p.legs.length > 1) p.legs.forEach(l => add(want - l[1]));
    [10, 5, 15, 20].forEach(d2 => add(want + d2));
    return r.shuffle(out);
  }
  function elProblem(x, r) {
    const a = mod(x.a, DAY), b = mod(x.b, DAY);
    const p = { type: 'el', a, b, ask: x.ask, ap: true, win: windowFor(a, b) };
    if (x.story) { p.story = x.story; p.pic = x.pic; }
    if (x.ask === 'd') p.choices = lengthChoices(a, b, r);
    return p;
  }

  // ---------------------------------------------------------------- checking an answer
  /**
   * Check a student's answer: -> { ok, why: { k, v } | null, last }. ans by type: read and pair a time (the face's, 0 to
   * 719); set, fix, leave and el (find the end or start) { t, pm } from the clock; when a time of day (0 to 1439); el
   * (how long) and spare a length; part, len, sched, bud a word; order a list; next an activity. null is nothing entered.
   */
  /**
   * The first miss's line: a line that would say the answer itself (the clock's time, the length asked for, AM or PM
   * with the hands right) has a "try" form that points the way without it. The full line is kept for the answer shown
   * (check()'s full). A line with no try form is already a hint.
   */
  const FIRST_TRY = {
    'fb.countOn': 'fb.countOnTry', 'fb.hourIs': 'fb.hourTry', 'fb.hourNext': 'fb.hourTry', 'fb.swap': 'fb.swapTry',
    'fb.qto': 'fb.qTry', 'fb.qpast': 'fb.qTry', 'fb.minIs': 'fb.minTry', 'fb.minNumber': 'fb.minTry', 'fb.minCount': 'fb.minCountTry',
    'fb.k.short': 'fb.k.shortTry', 'fb.k.long12': 'fb.k.longTry', 'fb.k.long6': 'fb.k.longTry', 'fb.dWords': 'fb.dWordsTry',
    'fb.wantAm': 'fb.apTry', 'fb.wantPm': 'fb.apTry',
  };
  const firstWhy = w => (w && FIRST_TRY[w.k] ? { k: FIRST_TRY[w.k], v: w.v } : w);
  /** Questions with only two answers (yes or no, short or long): a wrong pick shows the answer at once, with why. */
  const twoWay = p => p.type === 'sched' || p.type === 'bud' || p.type === 'len' || (p.type === 'plan' && p.ask === 'ontime');
  /** Check an answer: { ok, why (the first miss's line), full (the line for the answer shown), last, ... }. */
  function check(p, ans, band) {
    const r = checkOne(p, ans, band);
    if (r.ok || r.empty || !r.why) return r;
    return { ...r, why: firstWhy(r.why), full: r.why };
  }
  function checkOne(p, ans, band) {
    if (ans === null || ans === undefined || (Array.isArray(ans) && !ans.length)) return { ok: false, empty: true, why: { k: 'fb.nothing', v: {} } };
    switch (p.type) {
      case 'read': case 'pair': case 'dread': {
        const ok = mod(ans, 720) === mod(p.t, 720);
        if (ok) return { ok };
        return { ok, ...pickWhy(p.type === 'dread' ? dreadWhy(p, ans, band) : readWhy(p.t, ans, band)) };
      }
      // A clock the student set: compared exactly with the answer (the drag snapped to the problem's step, which is
      // what makes it forgiving; there is no hidden tolerance). A clock one step away gets its own kind line.
      case 'set': case 'fix': case 'leave': {
        const want = p.type === 'leave' ? p.t : mod(p.t, 720);
        // Fix the Clock: a short hand still left off its hour is still wrong, whatever the minutes say
        if (p.type === 'fix' && ans.off) return { ok: false, why: { k: 'fb.fixOff', v: { x: { time: want } } }, last: 'hour' };
        const got = p.ap ? withAp(ans.t, ans.pm) : mod(ans.t, 720);
        const ok = p.ap ? got === mod(want, DAY) : got === mod(want, 720);
        if (ok) return { ok };
        const near = within(p, want, got, band);
        if (near) return near;
        const close = nearMiss(p, want, got, band);
        if (close) return { ok, ...close };
        if (p.type === 'leave') return { ok, ...leaveWhy(p, got) };
        return { ok, ...pickWhy(setWhy(want, got, band, p.ap)) };
      }
      case 'el': {
        if (p.ask === 'd') { const ok = ans === elapsed(p.a, p.b); return ok ? { ok } : { ok, ...pickWhy(lengthWhy(p.a, p.b, ans)) }; }
        const got = withAp(ans.t, ans.pm), want = p.ask === 'e' ? p.b : p.a;
        const ok = got === want;
        if (ok) return { ok };
        const near = within({ ...p, ap: true }, want, got, band);
        if (near) return near;
        return { ok, ...(nearMiss(p, want, got, band) || pickWhy(timeWhy(p, got))) };
      }
      case 'part': return ans === p.ans ? { ok: true } : { ok: false, why: { k: 'fb.k.part', v: {} }, last: 'part' };
      case 'len': return ans === p.ans ? { ok: true } : { ok: false, why: { k: p.ans === 'short' ? 'fb.k.short2' : 'fb.k.long2', v: {} }, last: 'len' };
      case 'next': return ans === p.ans ? { ok: true } : { ok: false, why: { k: p.ask === 'after' ? 'fb.k.after' : 'fb.k.before', v: {} }, last: 'next' };
      case 'order': {
        const ok = ans.length === p.ans.length && ans.every((a, i) => a === p.ans[i]);
        if (ok) return { ok };
        const i = ans.findIndex((a, j) => a !== p.ans[j]);
        return { ok, why: { k: p.by === 'part' ? 'fb.k.orderPart' : i === 0 && p.ans[0] === 'wake' ? 'fb.k.orderFirst' : 'fb.k.orderNext', v: { n: i + 1 } }, last: 'order', at: i };
      }
      case 'sched': {
        const total = p.items.reduce((s, x) => s + x[1], 0), end = p.start + total;
        return ans === p.ans ? { ok: true } : { ok: false, why: { k: p.ans === 'yes' ? 'fb.schedFits' : 'fb.schedLate', v: { end: { time: end, ap: true }, by: { time: p.by, ap: true }, n: { len: total } } }, last: 'sum' };
      }
      case 'bud': {
        const total = p.items[0][1] + p.items[1][1];
        return ans === p.ans ? { ok: true } : { ok: false, why: { k: p.ans === 'yes' ? 'fb.budFits' : 'fb.budOver', v: { a: p.items[0][1], b: p.items[1][1], n: total, f: p.free } }, last: 'sum' };
      }
      case 'when': return ans === p.t ? { ok: true } : { ok: false, ...whenWhy(p, ans) };
      case 'spare': return ans === p.ans ? { ok: true } : { ok: false, ...spareWhy(p, ans) };
      case 'plan': {
        if (p.ask === 'ontime') {
          const x = planOf(p);
          return ans === p.ans ? { ok: true } : { ok: false, why: { k: p.ans === 'yes' ? 'fb.planFits' : 'fb.planLate', v: { a: { time: x.arrive, ap: true }, by: { time: x.by, ap: true } } }, last: 'sum' };
        }
        if (p.ask === 'arrive') return ans === p.t ? { ok: true } : { ok: false, ...planPickWhy(p, ans) };
        // a clock: exact (C.tolFor is 0 here), one or two minutes off is "So close!"
        const got = withAp(ans.t, ans.pm);
        if (got === p.t) return { ok: true };
        const close = nearMiss(p, p.t, got, band);
        if (close) return { ok: false, ...close };
        return { ok: false, ...planWhy(p, got) };
      }
      default: return { ok: false, why: null };
    }
  }
  const pickWhy = w => (w ? { why: { k: w.k, v: w.v }, last: w.last } : { why: null, last: null });
  /** The signed gap from a clock the student set to the answer, in minutes (on a 12-hour face, or a day with AM/PM). */
  function gapOf(p, want, got) {
    const P = p.ap ? DAY : 720;
    let d = mod(mod(want, P) - mod(got, P), P);
    if (d > P / 2) d -= P;
    return d;
  }
  /** A clock within the problem's tolerance (tolFor) of the answer: right, and at is the exact time its hands go to. */
  function within(p, want, got, band) {
    const tol = tolFor(band, p), d = gapOf(p, want, got);
    return d && Math.abs(d) <= tol ? { ok: true, near: true, at: mod(want, p.ap ? DAY : 720) } : null;
  }
  /** A clock one or two minutes from an exact answer (3-5's to-the-minute problems: 3:06 or 3:09 for 3:07), with the
   *  AM/PM right: "So close!", what the clock says, and which way the long hand goes. null for any other mistake. */
  function nearMiss(p, want, got, band) {
    if (band === 'k2' || tolFor(band, p) > 0) return null;
    const d = gapOf(p, want, got);
    if (!d || Math.abs(d) > 2) return null;
    return { why: { k: d > 0 ? 'fb.closeOn' : 'fb.closeBack', v: { got: { time: got, ap: !!p.ap } } }, last: 'close' };
  }
  /** Why a picked analog clock (or words) is not the digital face's time: what the pick shows, then the hand to look at. */
  function dreadWhy(p, pick, band) {
    const t = p.t;
    if (band === 'k2') return readWhy(t, pick, band);
    if (p.show === 'words') return { k: 'fb.dWords', v: { y: { time: pick }, x: { time: t } }, last: minute(pick) === minute(t) ? 'hour' : 'minute' };
    if (minute(pick) === minute(t)) return { k: minute(t) ? 'fb.dHour' : 'fb.dHour0', v: { y: { time: pick }, h: h12(t), n: h12(t + 60) }, last: 'hour' };
    return { k: 'fb.dMin', v: { y: { time: pick }, g: minute(pick), m: minute(t) }, last: 'minute' };
  }
  function leaveWhy(p, got) {
    if (mod(got, 720) === mod(p.t, 720)) return { why: { k: isPm(p.t) ? 'fb.wantPm' : 'fb.wantAm', v: {} }, last: 'ap' };
    if (got === p.school - p.walk && p.ask === 'ready') return { why: { k: 'fb.leaveReady', v: { r: p.ready } }, last: 'ready' };
    if (got === p.school) return { why: { k: 'fb.leaveSchool', v: { w: p.walk } }, last: 'walk' };
    const back = elapsed(got, p.school);
    return { why: { k: 'fb.leaveOff', v: { got: { time: got, ap: true }, x: back, n: p.walk + (p.ask === 'ready' ? p.ready : 0) } }, last: 'walk' };
  }
  /** Why a picked start time does not get it all done in time (every wrong choice is too late): the hour not crossed
   *  back, a task left out, counted on instead of back, or when it would all end. */
  function whenWhy(p, pick) {
    const n = minutesOf(p.items), ap = t2 => ({ time: t2, ap: true });
    if (pick === p.t + 60 && crossesHour(p.t, p.ev)) { const h = Math.floor(p.ev / 60) * 60; return { why: { k: 'fb.whenCross', v: { h: ap(h), by: ap(p.ev), x: p.ev - h } }, last: 'cross' }; }
    const y = p.items.find(z => pick === p.ev - z[1]);
    if (y) return { why: { k: 'fb.whenForgot', v: { got: ap(pick), m: n - y[1], n: { len: n }, by: ap(p.ev) } }, last: 'sum' };
    if (pick === p.ev + n) return { why: { k: 'fb.whenOn', v: { by: ap(p.ev), n: { len: n } } }, last: 'sum' };
    return { why: { k: 'fb.whenLate', v: { got: ap(pick), end: ap(pick + n), by: ap(p.ev) } }, last: 'sum' };
  }
  /** Why a picked length is not the minutes left over: added instead of taken away, the clock read as plain numbers
   *  across the hour, or (the task not taken away, and any other) the minutes until then less the minutes busy. */
  function spareWhy(p, pick) {
    const n = minutesOf(p.items), g = p.ev - p.a, ap = t2 => ({ time: t2, ap: true });
    if (pick === g + n) return { why: { k: 'fb.spareAdd', v: { m: n, a: ap(p.a), b: ap(p.ev), g } }, last: 'sum' };
    if (crossesHour(p.a, p.ev) && pick === asNumbers(p.a, p.ev) - n) { const h = hourAfter(p.a); return { why: { k: 'fb.spareCross', v: { a: ap(p.a), h: ap(h), b: ap(p.ev), x: h - p.a, y: p.ev - h } }, last: 'cross' }; }
    return { why: { k: 'fb.spareTake', v: { a: ap(p.a), b: ap(p.ev), g, m: n } }, last: 'sum' };
  }
  /** A step or a leg of the trip, as a line names it ("to pack your bag", "the bus ride"). */
  const stepKey = id => ({ key: 'w.sp.' + id }), legKey = id => ({ key: 'w.leg.' + id });
  /** The hour mark a time just passes going back from it (8:40 -> 9:00), or on (3:45 -> 4:00). */
  const hourAfter = t => Math.floor(t / 60) * 60 + 60;
  /**
   * Why a clock set for "start getting ready" or "leave home" is not the time: the exact mistake, with the problem's own
   * numbers. Each kind is tried in turn: AM or PM; the event's own time (nothing counted back); the leave time for the
   * start (the steps left out) and the start for the leave; the early minutes, a step or the trip left out; an hour
   * not crossed back (9:05 back 25 minutes as 9:40); an hour too far back; else what the clock says and how far it is.
   */
  function planWhy(p, got) {
    const x = planOf(p), want = p.t, ap = t2 => ({ time: t2, ap: true });
    if (mod(got, 720) === mod(want, 720)) return { why: { k: isPm(want) ? 'fb.wantPm' : 'fb.wantAm', v: {} }, last: 'ap' };
    if (got === p.ev) return { why: { k: p.ask === 'start' ? 'fb.planAtEvent' : 'fb.planAtEventTrip', v: {} }, last: 'sum' };
    if (p.ask === 'start' && got === x.leave) return { why: { k: 'fb.planIsLeave', v: { m: x.steps } }, last: 'sum' };
    if (p.ask === 'leave' && got === x.start) return { why: { k: 'fb.planIsStart', v: { m: x.steps } }, last: 'sum' };
    if (p.early && got === want + p.early) return { why: { k: 'fb.planNoEarly', v: { m: p.early } }, last: 'sum' };
    if (p.ask === 'start') { const s2 = p.steps.find(y => got === want + y[1]); if (s2) return { why: { k: 'fb.planForgot', v: { m: s2[1], step: stepKey(s2[0]) } }, last: 'sum' }; }
    const l = p.legs.find(y => got === want + y[1]);
    if (l) return { why: { k: 'fb.planForgotLeg', v: { m: l[1], leg: legKey(l[0]) } }, last: 'sum' };
    if (got === want + x.trip) return { why: { k: 'fb.planNoTrip', v: { m: x.trip } }, last: 'sum' };
    if (got === want + 60 && crossesHour(want, x.by)) { const h = hourAfter(want); return { why: { k: 'fb.planCross', v: { h: ap(h), m: h - want } }, last: 'cross' }; }
    if (got === want - 60) return { why: { k: 'fb.planHourEarly', v: {} }, last: 'hours' };
    if (got >= x.by) return { why: { k: 'fb.planAfter', v: { got: ap(got), by: ap(x.by) } }, last: 'sum' };
    return { why: { k: 'fb.planOff', v: { got: ap(got), by: ap(x.by), x: { len: x.by - got }, n: { len: x.by - want } } }, last: 'sum' };
  }
  /** Why a picked time is not when you get there: the hour not carried, the trip or a step left out, or the total. */
  function planPickWhy(p, pick) {
    const x = planOf(p), want = p.t;
    if (pick === want - 60 && crossesHour(p.s, want)) { const h = hourAfter(p.s); return { why: { k: 'fb.planCrossOn', v: { s: { time: p.s, ap: true }, h: { time: h, ap: true }, x: h - p.s } }, last: 'cross' }; }
    const s2 = p.steps.find(y => pick === want - y[1]);
    if (s2) return { why: { k: 'fb.planForgot', v: { m: s2[1], step: stepKey(s2[0]) } }, last: 'sum' };
    const l = p.legs.find(y => pick === want - y[1]);
    if (l) return { why: { k: 'fb.planForgotLeg', v: { m: l[1], leg: legKey(l[0]) } }, last: 'sum' };
    if (pick === want - x.trip) return { why: { k: 'fb.planNoTrip', v: { m: x.trip } }, last: 'sum' };
    return { why: { k: 'fb.planPickOff', v: { s: { time: p.s, ap: true }, n: { len: x.steps + x.trip } } }, last: 'sum' };
  }
  /**
   * Plan Ahead's hints, in three steps: (1) add up all the minutes (what to add: every step and the trip, or only the
   * trip for "leave", and the early minutes); (2) count back (or on) the hours first, then the minutes; (3) the total
   * and the first hop to the hour. After an AM/PM slip its hint comes first.
   */
  function planHints(p, last) {
    const x = planOf(p), on = p.ask === 'ontime' || p.ask === 'arrive', ap = t2 => ({ time: t2, ap: true });
    const n = on ? x.steps + x.trip : p.ask === 'leave' ? x.trip + (p.early || 0) : x.total;
    const add = { k: p.ask === 'leave' ? (p.early ? 'h.planAddTripEarly' : 'h.planAddTrip') : on || !p.early ? 'h.planAdd' : 'h.planAddEarly', v: { m: p.early || 0 } };
    const from = on ? p.s : p.ev;
    const count = { k: on ? (n >= 60 ? 'h.planOn' : 'h.planOnMin') : (n >= 60 ? 'h.planBack' : 'h.planBackMin'), v: { t: ap(from) } };
    let hop;
    if (on) { const h = hourAfter(from); hop = from + n > h ? { k: 'h.planHopOn', v: { n: { len: n }, t: ap(from), h: ap(h), x: h - from } } : { k: 'h.planTotalOn', v: { n: { len: n }, t: ap(from) } }; }
    else { const h = Math.floor(from / 60) * 60, mm = from - h; hop = mm > 0 && n > mm ? { k: 'h.planHop', v: { n: { len: n }, t: ap(from), h: ap(h), x: mm } } : { k: 'h.planTotal', v: { n: { len: n }, t: ap(from) } }; }
    const out = [add, count, hop];
    return last === 'ap' ? [{ k: 'h.ap', v: {} }].concat(out).slice(0, 3) : out;
  }
  /** The hints for a problem, from its own numbers, the first about the last mistake: [{ k, v }] (at most 3). */
  function hints(p, last, band) {
    switch (p.type) {
      case 'read': case 'set': case 'pair': return clockHints(p.t, last, band);
      case 'dread': {
        if (band === 'k2') return clockHints(p.t, last, band);
        const m = minute(p.t), x = { time: p.t }, hv = { x, h: h12(p.t), g: h12(p.t + 60), n: minuteNumber(m), m };
        const look = p.show === 'words' ? { k: 'h.dWords', v: { x, h: h12(p.t), m } } : { k: m === 0 ? 'h.dLook0' : m % 5 === 0 ? 'h.dLook5' : 'h.dLook1', v: hv };
        return [look].concat(clockHints(p.t, last, band).slice(0, 2));
      }
      case 'fix': return [{ k: 'h.fixLook', v: { m: minute(p.t), n: minuteNumber(minute(p.t)) || 12 } }].concat(clockHints(p.t, last, band).slice(0, 2));
      case 'el': return elapsedHints(p, last);
      case 'leave': {
        const n = p.walk + (p.ask === 'ready' ? p.ready : 0);
        return [{ k: p.ask === 'ready' ? 'h.leaveBoth' : 'h.leaveWalk', v: { w: p.walk, r: p.ready, n } }, { k: 'h.leaveBack', v: { s: { time: p.school, ap: true }, n } }, { k: 'h.ap', v: {} }];
      }
      case 'sched': { const total = p.items.reduce((s, x) => s + x[1], 0); return [{ k: 'h.schedAdd', v: { n: { len: total } } }, { k: 'h.schedEnd', v: { s: { time: p.start, ap: true }, n: { len: total } } }]; }
      case 'bud': return [{ k: 'h.budAdd', v: { a: p.items[0][1], b: p.items[1][1] } }, { k: 'h.budCompare', v: { f: p.free } }];
      case 'when': {
        const n = minutesOf(p.items), ap = t2 => ({ time: t2, ap: true }), h = Math.floor(p.ev / 60) * 60;
        const third = crossesHour(p.t, p.ev) ? { k: 'h.planHop', v: { n: { len: n }, t: ap(p.ev), h: ap(h), x: p.ev - h } } : { k: 'h.whenCheck', v: { n: { len: n }, by: ap(p.ev) } };
        return [{ k: 'h.schedAdd', v: { n: { len: n } } }, { k: 'h.whenBack', v: { by: ap(p.ev), n: { len: n } } }, third];
      }
      case 'spare': {
        const ap = t2 => ({ time: t2, ap: true }), gap = { k: 'h.spareGap', v: { a: ap(p.a), b: ap(p.ev) } }, take = { k: 'h.spareTake', v: { m: minutesOf(p.items) } };
        if (!crossesHour(p.a, p.ev)) return [gap, take];
        const h = hourAfter(p.a), hop = { k: 'h.spareHop', v: { a: ap(p.a), h: ap(h), x: h - p.a } };
        return last === 'cross' ? [hop, gap, take] : [gap, hop, take];
      }
      case 'plan': return planHints(p, last);
      case 'part': return [{ k: 'h.k.part', v: {} }];
      case 'len': return [{ k: 'h.k.len', v: {} }];
      case 'next': return [{ k: p.ask === 'after' ? 'h.k.after' : 'h.k.before', v: {} }, { k: 'h.k.day', v: {} }];
      case 'order': return [{ k: p.by === 'part' ? 'h.k.orderPart' : p.ans[0] === 'wake' ? 'h.k.orderFirst' : 'h.k.day', v: {} }].concat(p.by === 'part' ? [] : p.ans[0] === 'wake' ? [{ k: 'h.k.day', v: {} }] : []).concat({ k: 'h.k.orderNext', v: {} });
      default: return [];
    }
  }
  /**
   * A hint as Time Bot gives it: [lines]. After a mistake the first line says back what the student gave, with its own
   * numbers ("You said 20 minutes. That is much too long."; "Your clock says 6:25."), then the hint itself (the i-th
   * of hints(), whose first already follows the kind of mistake). ans: the last answer checked (undefined: none yet).
   * why: that answer's feedback ({ k, v }), shown beside the hint: the ladder goes on from what it says (ladder()).
   */
  function hintLines(p, last, band, ans, i, why) {
    const hs = ladder(p, last, band, why);
    if (!hs.length) return [];
    // a feedback that already says what was given ("That clock shows 4:20", "Picture 2 is in the wrong place") is
    // not said back again beside it
    const h = hs[Math.min(i || 0, hs.length - 1)], said = why && saysGiven(why) ? null : saidLine(p, ans);
    return said ? [said, h] : [h];
  }
  const saysGiven = why => /^fb\.k\.order(Next|Part)$/.test(why.k) || !!(why.v && (why.v.got !== undefined || why.v.y !== undefined));
  // The hints a mistake's own feedback already says (shown beside the hint, so never said twice): feedback -> hints.
  const RESTATES = {
    'fb.hourIs': ['h.hourAfter'], 'fb.hourNext': ['h.hourBefore'], 'fb.setHourTo': ['h.hourBefore'], 'fb.swap': ['h.oclock'],
    'fb.qpast': ['h.qpast'], 'fb.qto': ['h.qto'], 'fb.minNumber': ['h.count5', 'h.countTo'], 'fb.minIs': ['h.count5', 'h.countTo'],
    'fb.setMin': ['h.count5', 'h.countTo'], 'fb.minCount': ['h.countOne'],
    'fb.k.after': ['h.k.after'], 'fb.k.before': ['h.k.before'], 'fb.k.orderPart': ['h.k.orderPart'], 'fb.k.orderFirst': ['h.k.orderFirst'],
    'fb.leaveSchool': ['h.leaveWalk'], 'fb.spareTake': ['h.spareGap', 'h.spareTake'], 'fb.spareAdd': ['h.spareGap', 'h.spareTake'], 'fb.spareCross': ['h.spareHop'],
    'fb.budFits': ['h.budAdd'], 'fb.budOver': ['h.budAdd'], 'fb.hopTo': ['h.elHop'],
  };
  /**
   * The hint ladder for a problem: before any answer, the hints in their order (hints()); after a mistake (why: its
   * feedback, { k }), that mistake's ladder with any step its feedback already says left out, so each Hint is the next
   * step on from the feedback. A ladder is never empty when hints() is not: its last step stays.
   */
  function ladder(p, last, band, why) {
    const hs = hints(p, last, band), done = why && RESTATES[why.k];
    if (!done) return hs;
    const rest = hs.filter(h => !done.includes(h.k));
    return rest.length ? rest : hs.slice(-1);
  }
  /** What the student gave, said back: { k, v } or null (nothing given, or a type with no numbers to say). */
  function saidLine(p, ans) {
    if (ans === null || ans === undefined || ans === 'part') return null;
    switch (p.type) {
      case 'read': case 'pair': case 'dread': return { k: 'h.saidPick', v: { x: { time: ans } } };
      case 'set': case 'fix': return ans.off ? null : { k: 'h.saidClock', v: { x: { time: p.ap ? withAp(ans.t, ans.pm) : ans.t, ap: !!p.ap } } };
      case 'leave': return { k: 'h.saidClock', v: { x: { time: withAp(ans.t, ans.pm), ap: true } } };
      case 'el': return p.ask === 'd' ? { k: 'h.saidPick', v: { x: { len: ans } } } : { k: 'h.saidClock', v: { x: { time: withAp(ans.t, ans.pm), ap: true } } };
      case 'when': return { k: 'h.saidPick', v: { x: { time: ans, ap: true } } };
      case 'spare': return { k: 'h.saidPick', v: { x: { len: ans } } };
      case 'bud': return { k: ans === 'yes' ? 'h.saidBudYes' : 'h.saidBudNo', v: { a: p.items[0][1], b: p.items[1][1] } };
      case 'sched': return { k: ans === 'yes' ? 'h.saidSchedYes' : 'h.saidSchedNo', v: { by: { time: p.by, ap: true } } };
      case 'order': { const j = ans.findIndex((a, k) => a !== p.ans[k]); return j < 0 ? null : { k: 'h.saidOrder', v: { n: j + 1 } }; }
      case 'plan':
        if (p.ask === 'ontime') return { k: ans === 'yes' ? 'h.saidPlanYes' : 'h.saidPlanNo', v: {} };
        if (p.ask === 'arrive') return { k: 'h.saidPick', v: { x: { time: ans, ap: true } } };
        return { k: 'h.saidClock', v: { x: { time: withAp(ans.t, ans.pm), ap: true } } };
      default: return null;
    }
  }
  /** What kind of task a problem is, for its praise: reading, setting, ordering (pictures put in order), what comes
   *  next (one picture before or after), the part of the day (one picture's part), budgeting, schedule, short or long
   *  (K-2's estimate), elapsed time, fixing, planning ahead. */
  function taskOf(p) {
    switch (p.type) {
      case 'read': case 'pair': case 'dread': return 'read';
      case 'set': return 'set';
      case 'fix': return 'fix';
      case 'order': return 'order';
      case 'next': return 'next';
      case 'part': return 'part';
      case 'bud': return 'bud';
      case 'sched': case 'when': case 'spare': case 'leave': return 'sched';
      case 'len': return 'est';
      case 'el': return 'el';
      case 'plan': return 'plan';
      default: return 'read';
    }
  }
  /** Time Bot's praise for a right answer, in the words of its task (three of each, taking turns): { k }. */
  const praiseOf = (p, i) => ({ k: `tb.pr.${taskOf(p)}${1 + (mod(i || 0, 3))}` });
  const PRAISE = ['read', 'set', 'fix', 'order', 'next', 'part', 'bud', 'sched', 'est', 'el', 'plan'];
  /**
   * A part's stars on the map and the end card, from one rule: the share of the stars it could earn. 3 stars at 90 %
   * or more, 2 at 70 %, 1 for finishing it at all; 0 only when it was never finished. -> 0 to 3.
   */
  const STAR_AT = [0.9, 0.7];
  const starRating = (got, max) => (!max ? 0 : got / max >= STAR_AT[0] ? 3 : got / max >= STAR_AT[1] ? 2 : 1);

  /**
   * The game's save of each part's own record ({ 'band.part': { best, max, right } }), made sound for the map: a
   * record whose best is more than its max (a teacher's shorter set once wrote its max over a free play's best: "23 of
   * 12") gets the max of the part's own run (its problems times 3) when that holds the best, and its best and right
   * are never more than the max allows. Records it cannot read are dropped; unknown parts are kept as they are.
   * -> a new object.
   */
  function repairProg(prog) {
    const out = {};
    if (!prog || typeof prog !== 'object' || Array.isArray(prog)) return out;
    for (const k of Object.keys(prog)) {
      const [band, id] = k.split('.'), def = partOf(band, id), r = prog[k];
      if (!def || def.kind === 'beat') { out[k] = r; continue; }
      if (!r || typeof r !== 'object') continue;
      let best = Math.max(0, Math.floor(Number(r.best)) || 0), max = Math.max(0, Math.floor(Number(r.max)) || 0);
      const own = def.n * 3;
      if (best > max && best <= own) max = own;
      if (!max) continue;
      best = Math.min(best, max);
      const right = Math.min(Math.max(0, Math.floor(Number(r.right)) || 0), Math.ceil(max / 3));
      out[k] = { best, max, right };
    }
    return out;
  }

  /** The answer a problem wants, as the end card, the editor and the answer key show it. */
  function answerOf(p) {
    if (p.type === 'read' || p.type === 'set' || p.type === 'pair' || p.type === 'fix' || p.type === 'dread') return { time: p.t, ap: false };
    if (p.type === 'leave' || p.type === 'when') return { time: p.t, ap: true };
    if (p.type === 'plan') return p.ask === 'ontime' ? { word: p.ans } : { time: p.t, ap: true };
    if (p.type === 'el') return p.ask === 'd' ? { len: elapsed(p.a, p.b) } : { time: p.ask === 'e' ? p.b : p.a, ap: true };
    if (p.type === 'spare') return { len: p.ans };
    if (p.type === 'part' || p.type === 'len' || p.type === 'sched' || p.type === 'bud') return { word: p.ans };
    if (p.type === 'order') return { order: p.ans };
    if (p.type === 'next') return { act: p.ans };
    return {};
  }
  /** What Time Bot says to ask a problem: [{ k, v }], each a line of the word table (the K-2 band hears all of it). */
  function askLines(p) {
    switch (p.type) {
      case 'read': return [{ k: 'q.read' }];
      case 'dread': return [{ k: p.show === 'words' ? 'q.dreadWords' : 'q.dread' }];
      case 'set': return [{ k: 'q.set' }, sayTime(p.t)];
      case 'pair': return [{ k: 'q.pair' }];
      case 'fix': return [{ k: 'q.fix' }, { k: 'st.' + p.story }, sayTime(p.t)];
      case 'part': return [{ k: 'q.when.' + p.act }];
      case 'order': return [{ k: p.by === 'part' ? 'q.orderPart' : 'q.order' }];
      case 'next': return [{ k: p.ask === 'after' ? 'q.after' : 'q.before' }, { k: 'act.' + p.act }];
      case 'len': return [{ k: 'q.len' }, { k: 'sl.' + p.thing }];
      case 'el': return p.story ? [{ k: 'st.' + p.story, v: storyVars(p) }] : [{ k: 'q.el' + p.ask.toUpperCase(), v: { a: { time: p.a, ap: true }, b: { time: p.b, ap: true }, n: { len: elapsed(p.a, p.b) } } }];
      case 'bud': return [{ k: 'q.bud', v: { f: p.free } }].concat(taskLines(p), { k: 'q.budBoth' });
      case 'leave': return [{ k: p.ask === 'ready' ? 'q.ready' : 'q.leave', v: { s: { time: p.school, ap: true }, w: p.walk, r: p.ready } }];
      case 'when': return [{ k: 'ev.' + p.event, v: { t: { time: p.ev, ap: true } } }].concat(taskLines(p), { k: 'q.when' });
      case 'spare': return [{ k: 'ev.' + p.event, v: { t: { time: p.ev, ap: true } } }].concat(taskLines(p), { k: 'q.spare', v: { a: { time: p.a, ap: true } } });
      case 'sched': return [{ k: 'q.sched', v: { s: { time: p.start, ap: true }, by: { time: p.by, ap: true } } }];
      case 'plan': return planStory(p).concat(planAsk(p));
      default: return [];
    }
  }
  /** Plan Your Day's things to do, a line each ("Homework takes 20 minutes."). */
  const taskLines = p => p.items.map(x => ({ k: 'tk.' + x[0], v: { m: x[1] } }));
  /** A plan's story, line by line: the event and its time, being early, each step and each leg of the trip. */
  function planStory(p) {
    return [{ k: 'pa.' + p.place, v: { t: { time: p.ev, ap: true } } }].concat(p.early ? [{ k: 'q.planEarly', v: { m: p.early } }] : [],
      p.steps.map(x => ({ k: 'ps.' + x[0], v: { m: x[1] } })), p.legs.map(x => ({ k: 'tv.' + x[0], v: { m: x[1] } })));
  }
  /** A plan's question. */
  const planAsk = p => ({ k: { start: 'q.planStart', leave: 'q.planLeave', ontime: 'q.planOnTime', arrive: 'q.planArrive' }[p.ask], v: p.s !== undefined ? { s: { time: p.s, ap: true } } : {} });
  /** A Real Life story's places: the start, the end and the length (each story uses the ones it tells). */
  const storyVars = p => ({ a: { time: p.a, ap: true }, b: { time: p.b, ap: true }, n: { len: elapsed(p.a, p.b) } });
  /** The line that shows a right answer after the second try ("It is half past 3."), as { k, v }. */
  function showLines(p) {
    const a = answerOf(p);
    if (a.time !== undefined && !a.ap) return [{ k: 'fb.itIs' }, sayTime(a.time)];
    if (a.time !== undefined) return [{ k: 'fb.answerTime', v: { x: { time: a.time, ap: true } } }];
    if (a.len !== undefined) return [{ k: 'fb.answerLen', v: { x: { len: a.len } } }];
    if (a.word !== undefined) return [{ k: 'fb.answerWord.' + a.word }];
    if (a.act !== undefined) return [{ k: 'fb.answerAct' }, { k: 'act.' + a.act }];
    if (a.order) return [{ k: 'fb.answerOrder' }];
    return [];
  }

  // ---------------------------------------------------------------- stars and a set
  /** Stars for a problem: 3 right first time with no hint, 2 after one Not yet or a hint, 1 after more, 0 for an answer
   *  shown (as Oomba Canvas 1.6.0). */
  const starsFor = (right, misses, hintsUsed) => (!right ? 0 : misses + hintsUsed === 0 ? 3 : misses + hintsUsed === 1 ? 2 : 1);

  /** A teacher's set as the game saves it: { b band, p parts, n problems a part (0: each part's own), s seed, d a new
   *  set for each student } -> the clean item, or null. The server's cleaner (game-sets.js cleanTimeItems) keeps the
   *  same rules. */
  function cleanItem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (Object.keys(raw).some(k => !['b', 'p', 'n', 's', 'd'].includes(k))) return null;
    if (!BANDS.includes(raw.b)) return null;
    const can = assignable(raw.b);
    if (!Array.isArray(raw.p) || !raw.p.length || raw.p.length > can.length) return null;
    const p = [];
    for (const x of raw.p) { if (!can.includes(x) || p.includes(x)) return null; p.push(x); }
    p.sort((x, y) => can.indexOf(x) - can.indexOf(y));
    const n = raw.n === undefined ? 0 : raw.n;
    if (!Number.isInteger(n) || n < 0 || n > 12 || (n > 0 && n < 4)) return null;
    const s = raw.s === undefined ? 0 : raw.s;
    if (!Number.isInteger(s) || s < 0 || s > 999999) return null;
    const out = { b: raw.b, p, n, s };
    if (raw.d !== undefined && raw.d !== 1) return null;
    if (raw.d === 1) out.d = 1;
    return out;
  }
  /** Every problem of a set, part after part: [{ part, problems }]. seed: the set's own, or the student's (d: 1). */
  function setProblems(item, seed) {
    const s = seed === undefined ? item.s : seed;
    return item.p.map(part => ({ part, problems: gen(item.b, part, { seed: s, n: item.n || undefined }).problems }));
  }
  const setTotal = (item, seed) => setProblems(item, seed).reduce((t, x) => t + x.problems.length, 0);

  root.TimeCore = {
    rng, at, h12, minute, isPm, digital, elapsed, crossesHour, hourMarks, split, withAp, kindOf, phrase, sayTime, dayPartOf,
    durOf, fill, minuteNumber, handAngles, handsApart, turn, rawOf, handDrag, dragTo, stepFor, tolFor, lineStep, wantOf, handFor, nearMiss, dreadWhy, firstWhy, twoWay, hintLines, saidLine,
    taskOf, praiseOf, PRAISE, STAR_AT, starRating, repairProg, PARTS, BANDS, partOf, assignable, levels, unlockedBy, ACTS, PART_ACTS,
    ROUTINE, DAY_PARTS, SHORT_LONG, TASKS, EVENTS, DAY_TYPES, DAY_ORDER, DAY_CROSS, DAY_FIXED, daySpan, asNumbers, whenWhy, spareWhy, taskLines, STORIES, skillOk, fixWhat, readChoices, readWhy, setWhy,
    clockHints, lengthChoices, lengthWhy, timeWhy, elapsedHints, windowFor, gen, check, hints, answerOf, askLines,
    showLines, storyVars, starsFor, cleanItem, setProblems, setTotal, mod, pad,
    PLACES, STEPS, LEGS, PLAN_ASKS, PLAN_FIXED, planOf, planSpan, planReady, planWhy, planPickWhy, planHints, planStory, planAsk, planChoices,
  };
})(typeof window !== 'undefined' ? window : globalThis);
