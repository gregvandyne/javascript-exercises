// A live room as text and back, for the deploy handoff (services/classlive-sessions.js park/resume; docs/decisions.md
// "Zero-downtime deploys: live handoff (5 Dec 2026)"). The room is plain data, Maps and Sets: each Map and Set is
// written as a tagged object and read back as one; anything else that is not plain data (a socket, a timer, a
// function) is left out, so the text never holds more than the room's own data in memory. A plain object that happens
// to have the tag as a key is wrapped, so a game's own state can never be read back as a Map. A reference back to an
// object being written (a cycle) is left out rather than followed.
const TAG = '$lv';

// up: the objects being written above this one (a reference back to one of them is left out, never followed).
function walk(v, up = new Set()) {
  if (v === null) return null;
  const t = typeof v;
  if (t === 'function' || t === 'symbol' || t === 'bigint' || t === 'undefined') return undefined;
  if (t !== 'object') return v;
  if (up.has(v)) return undefined;
  up.add(v);
  try {
    if (Array.isArray(v)) return v.map(x => { const w = walk(x, up); return w === undefined ? null : w; });
    if (v instanceof Map) return { [TAG]: 'm', v: [...v].map(([k, x]) => [walk(k, up) ?? null, walk(x, up) ?? null]) };
    if (v instanceof Set) return { [TAG]: 's', v: [...v].map(x => walk(x, up) ?? null) };
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const o = {};
    for (const [k, x] of Object.entries(v)) { const w = walk(x, up); if (w !== undefined) o[k] = w; }
    return Object.hasOwn(o, TAG) ? { [TAG]: 'o', v: o } : o;
  } finally { up.delete(v); }
}

function unwalk(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(unwalk);
  if (Object.hasOwn(v, TAG)) {
    if (v[TAG] === 'm') return new Map(v.v.map(([k, x]) => [unwalk(k), unwalk(x)]));
    if (v[TAG] === 's') return new Set(v.v.map(unwalk));
    if (v[TAG] === 'o') return fields(v.v);
  }
  return fields(v);
}
const fields = v => { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = unwalk(x); return o; };

/** The room as text (Maps and Sets kept; sockets, timers and functions left out). */
export const pack = v => JSON.stringify(walk(v));
/** The room back from pack()'s text. */
export const unpack = str => unwalk(JSON.parse(str));

/** A copy of the SQLite file (scripts/backup.js, export-data.js) without parked rooms: their rows deleted and the copy
 *  vacuumed, so no room stays in its free pages either (owner decision 4: never backed up or exported). */
export async function scrubSqliteCopy(file) {
  const { default: Database } = await import('better-sqlite3');
  const copy = new Database(file);
  try { copy.exec('DELETE FROM live_handoff; VACUUM;'); } finally { copy.close(); }
}
