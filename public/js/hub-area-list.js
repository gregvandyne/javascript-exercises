// The Teacher Area's cards (docs/plans/hub-teacher-area.md 2.2; docs/decisions.md "Hub: the Teacher Area (4 Dec
// 2026)"). Pure: no page, no words (public/js/hub-area.js says them), so tests read the same list
// (tests/unit/hub-tracker.test.js).
//
// From what the Assigned list already reads (public/js/homeroom-assigned-list.js assignedList: the board's handouts and
// the room) plus:
//   - needs: Needs a look's items (services/homeroom-look.js: [{ id, reasons: [{ rule, on }] }]); a card's "needs help"
//     counts the students with a stuck, tries or reading reason on it;
//   - live: the live desks (homeroom-live.js LV.data.desks: { [studentId]: { st, on } }); "working now" counts the
//     students on it and not away;
//   - staged: My desk's items (services/homeroom-staged.js), which become Ready cards;
//   - now: the time (ms), for Past due.
// Each card: { key, kind: 'handout' | 'tool' | 'class' | 'ready', id, ids, title, icon, who: { kind: 'all' | 'group' |
// 'students', groupId?, ids? } | null, due, dueMin, students, progress, needs, working, state, play?, view?, manip?,
// lesson?, at }. What a card opens in a Hub window (public/js/homeroom.js mountArea): play, a game's preview; view, the
// lesson as the class's teachers see it (services/homeroom-handouts.js previewOf); manip, a Manipulatives tool's slug.
// state: 'ready' | 'live' | 'needs' | 'late' | 'done' | 'progress' | 'assigned'.
// Order (fixed, no filters): Live, then Needs help, then by due date (soonest first, none last), then newest; Ready last.

import { assignedList } from './homeroom-assigned-list.js';

/** The rules that count as "needs help" on a card (the others, a hand up or overdue work, are about the student). */
export const NEEDS_RULES = ['stuck', 'tries', 'reading'];

const sum = p => (p ? p.done + p.started + p.notStarted : 0);

function stateOf(c, now) {
  if (c.working) return 'live';
  if (c.needs) return 'needs';
  const n = sum(c.progress);
  if (c.progress && n && c.progress.done === n) return 'done';
  if (c.dueBy && c.dueBy < now) return 'late';
  if (c.progress && (c.progress.started || c.progress.done)) return 'progress';
  return 'assigned';
}

/** -> [cards] in the Teacher Area's order. */
export function areaCards(ho, room = {}, { needs = [], live = {}, staged = [], now = Date.now() } = {}) {
  const L = assignedList(ho, room), handouts = (ho && ho.handouts) || [];
  const byId = new Map(handouts.map(h => [h.id, h])), toolOf = new Map(((ho && ho.tools) || []).map(x => [x.id, x.tool]));
  const helpOn = new Map();   // handout id -> Set of students
  for (const s of needs || []) {
    for (const r of s.reasons || []) {
      if (!NEEDS_RULES.includes(r.rule) || !r.on) continue;
      if (!helpOn.has(r.on)) helpOn.set(r.on, new Set());
      helpOn.get(r.on).add(s.id);
    }
  }
  const count = (ids, test) => { const who = new Set(); for (const id of ids) for (const s of test(id)) who.add(s); return who.size; };
  const needsOf = ids => count(ids, id => helpOn.get(id) || []);
  const workingOf = ids => count(ids, id => Object.entries(live || {}).filter(([, d]) => d && d.on === id && d.st !== 'away').map(([sid]) => sid));

  const cards = [];
  const add = (kind, it, who) => {
    const h = byId.get(it.id) || {};
    const c = { key: `${kind}:${it.id}`, kind, id: it.id, ids: it.ids, title: it.title, icon: it.icon, who, due: it.due, dueMin: it.dueMin,
      dueBy: h.dueBy ?? null, students: it.students, progress: it.progress, needs: needsOf(it.ids), working: workingOf(it.ids), at: h.at || 0,
      ...(h.play ? { play: h.play } : h.view ? { view: h.view } : {}), ...(it.tool && toolOf.get(it.id) ? { manip: toolOf.get(it.id) } : {}), ...(it.lesson ? { lesson: true } : {}) };
    c.state = stateOf(c, now);
    cards.push(c);
  };
  for (const sec of L.sections) {
    const who = sec.kind === 'all' ? { kind: 'all' } : sec.kind === 'group' ? { kind: 'group', groupId: sec.groupId } : { kind: 'students', ids: sec.ids };
    for (const it of sec.items) add(it.tool ? 'tool' : 'handout', it, who);
  }
  for (const it of L.overview) add('class', it, { kind: 'all' });

  const rank = { live: 0, needs: 1 };
  cards.sort((a, b) => (rank[a.state] ?? 2) - (rank[b.state] ?? 2)
    || (a.dueBy ?? Infinity) - (b.dueBy ?? Infinity)
    || b.at - a.at
    || String(a.title).localeCompare(String(b.title)));

  for (const x of staged || []) {
    cards.push({ key: `ready:${x.id}`, kind: 'ready', id: x.id, ids: [], title: x.title, icon: x.icon, who: null, due: null, dueMin: null, dueBy: null,
      students: 0, progress: null, needs: 0, working: 0, at: 0, state: 'ready', ...(x.tool ? { tool: true } : {}), ...(x.lesson ? { lesson: true } : {}) });
  }
  return cards;
}

/** Cards matching a search (title words, any order), for the search box past SEARCH_FROM cards. */
export const SEARCH_FROM = 12;
export function searchCards(cards, text) {
  const words = String(text || '').toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return cards;
  return cards.filter(c => { const t = String(c.title || '').toLocaleLowerCase(); return words.every(w => t.includes(w)); });
}
