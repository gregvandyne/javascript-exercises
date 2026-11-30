// What students have from a class right now, as the Hub's Assigned drawer lists it (docs/homeroom.md "The board
// (teacher)"; docs/decisions.md "Hub: the Assigned drawer"). Pure: no page, no words (the drawer, public/js/homeroom-assigned.js,
// says them), so the server's tests read the same list (tests/unit/homeroom-assigned.test.js).
//
// From the board's handouts (services/homeroom-handouts.js boardView: { handouts, desks, tools }) and the room
// ({ groups, members, students: [{ id, name }] }):
//   - sections of Hub handouts by who has them: Whole class, then each group (the Groups drawer's order), then students
//     (one desk, a team desk, or a group whose members changed since), by name;
//   - a lesson plan's versions handed out together (batch) are one row (Take back takes them all, as the server does);
//   - Manipulatives tools handed out are rows too (open practice: no progress, no due date);
//   - class lessons assigned in Overview (cls) are their own list, removed from the class, never taken back here.
// Each row: { id (what the remove address takes), ids (its class lessons), title, icon, instructions, due, dueMin,
// students (how many have it now), tool?, progress: { done, started, notStarted } | null }.

/** The progress of one row over the desks that have it now: done, started (some play or a step), not started. */
function progressOf(ids, desks) {
  const p = { done: 0, started: 0, notStarted: 0 };
  let any = false;
  for (const cards of Object.values(desks || {})) {
    const mine = (cards || []).filter(c => ids.includes(c.id));
    if (!mine.length) continue;
    any = true;
    if (mine.every(c => c.done)) p.done++;
    else if (mine.some(c => c.done || (c.pct || 0) > 0)) p.started++;
    else p.notStarted++;
  }
  return any ? p : null;
}

/** -> { count, sections: [{ key, kind: 'all' | 'group' | 'students', groupId?, ids?, items }], overview: [items] } */
export function assignedList(ho, room = {}) {
  const handouts = (ho && ho.handouts) || [], desks = (ho && ho.desks) || {}, tools = (ho && ho.tools) || [];
  const groups = room.groups || [], members = room.members || {}, students = room.students || [];
  const nameOf = id => (students.find(s => s.id === id) || {}).name || '';
  const sections = new Map();
  const put = (key, base, item) => { if (!sections.has(key)) sections.set(key, { key, ...base, items: [] }); sections.get(key).items.push(item); };
  /** Where a row goes: everyone, the group its students all belong to (still all of them), or those students. */
  function placeOf(target, ids) {
    if (!ids || target === 'all') return ['all', { kind: 'all' }];
    if (target === 'group' && ids.length) {
      const g = groups.find(x => ids.every(id => members[id] === x.id));
      if (g) return [`g:${g.id}`, { kind: 'group', groupId: g.id }];
    }
    const sorted = [...ids].sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || a.localeCompare(b));
    return [`s:${sorted.join(',')}`, { kind: 'students', ids: sorted }];
  }

  // Hub handouts (a lesson's versions as one row; who: every version's students together)
  const seen = new Map(), overview = [];
  for (const h of handouts) {
    if (h.cls) {
      overview.push({ id: h.id, ids: [h.id], title: h.title, icon: h.icon, instructions: '', due: h.due || null, dueMin: h.dueMin ?? null, students: h.students || 0, page: !!h.page, progress: progressOf([h.id], desks) });
      continue;
    }
    const k = h.batch ? `b:${h.batch}` : h.id;
    if (seen.has(k)) {
      const row = seen.get(k);
      row.ids.push(h.id);
      if (row.who) row.who = h.ids ? [...new Set([...row.who, ...h.ids])] : null;
      continue;
    }
    seen.set(k, { h, ids: [h.id], who: h.target === 'all' ? null : h.ids || null });
  }
  for (const { h, ids, who } of seen.values()) {
    const [key, base] = placeOf(h.target, who);
    put(key, base, { id: h.id, ids, title: h.title, icon: h.icon, instructions: h.instructions || '', due: h.due || null, dueMin: h.dueMin ?? null,
      students: who ? who.length : Object.keys(desks).length, ...(h.lesson ? { lesson: true } : {}), progress: progressOf(ids, desks) });
  }
  for (const x of tools) {
    const [key, base] = placeOf(x.target, x.ids);
    put(key, base, { id: x.id, ids: [x.id], title: x.title, icon: x.icon, instructions: x.instructions || '', due: null, dueMin: null, students: x.students || 0, tool: true, progress: null });
  }

  // Whole class, the groups in their order, then students by name
  const rank = s => (s.kind === 'all' ? [0, 0, ''] : s.kind === 'group' ? [1, groups.findIndex(g => g.id === s.groupId), ''] : [2, 0, s.ids.map(nameOf).join(', ')]);
  const list = [...sections.values()].sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]); });
  return { count: list.reduce((n, s) => n + s.items.length, 0) + overview.length, sections: list, overview };
}
