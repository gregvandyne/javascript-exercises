// The manipulatives live room across a deploy (docs/decisions.md "Zero-downtime deploys: the manipulatives room's
// handoff (5 Dec 2026)"; Oomba Live's is services/classlive-sessions.js park/resume). The room's boards, work and deck
// step are in the database already; what only memory holds (services/manip-live.js: raised hands, the students' last
// "Check my answers" counts, the last "Bring everyone to me") is written at SIGTERM to one manip_handoff row per room
// (services/live-snapshot.js pack: never a socket, a timer or a cursor) and forgotten by that instance; its sockets close
// with 4503 (services/manip-socket.js drainLive) and the pages reconnect. The next instance (or this one after a restart
// on SQLite) takes the row on the first reconnect (the socket's gate, the room page) and deletes it in the same
// statement, so one instance gets it; the 'manip-handoff' job takes any left within a minute. A row past HANDOFF_MS is
// deleted and nothing of it comes back (the room carries on with its boards, as a deploy left it before). A draining
// instance never takes one. The row is never logged, backed up or exported (live-snapshot.js scrubSqliteCopy; UNLOGGED on
// Postgres). Log lines name the session id and counts only.
import { q } from '../db.js';
import { lifecycle } from './health.js';
import { log } from './log.js';
import { register } from './jobs.js';
import { pack, unpack } from './live-snapshot.js';
import * as LIVE from './manip-live.js';

export const HANDOFF_MS = 10 * 60e3;
export const hooks = { log, now: () => Date.now() };

/** Shutdown: every room with something only memory holds, of a session still running, parked. -> how many rooms */
export async function park() {
  let n = 0;
  for (const [sid, room] of LIVE.parkable()) {
    try {
      const s = await q.get('SELECT status FROM manip_sessions WHERE id=?', sid);
      if (s && s.status === 'active') {
        const t = hooks.now();
        await q.run(`INSERT INTO manip_handoff(sid, data, created_at, expires_at) VALUES (?,?,?,?)
          ON CONFLICT(sid) DO UPDATE SET data=excluded.data, created_at=excluded.created_at, expires_at=excluded.expires_at`,
        sid, pack(room), t, t + HANDOFF_MS);
        n++;
        hooks.log('info', 'manipulatives room parked', { sid, hands: room.hands.size, checks: room.checks.size });
      }
    } catch (e) { hooks.log('error', 'manipulatives room not parked', { sid, error: e.message }); }
    LIVE.drop(sid);   // this instance no longer holds it (or it ends here, as before, when it could not be written)
  }
  return n;
}

async function take(sid) {
  if (lifecycle.draining || !sid) return false;
  const rows = await q.all('DELETE FROM manip_handoff WHERE sid = ? RETURNING data, created_at, expires_at', sid);
  let back = false;
  for (const r of rows) {
    if (Number(r.expires_at) < hooks.now()) { hooks.log('info', 'manipulatives room handoff expired', { sid }); continue; }
    // Only into the same running session: one ended (or ended and opened again) since keeps none of it.
    const s = await q.get('SELECT status, opened_at FROM manip_sessions WHERE id=?', sid);
    if (!s || s.status !== 'active' || Number(s.opened_at) > Number(r.created_at)) continue;
    let room;
    try { room = unpack(r.data); } catch (e) { hooks.log('error', 'manipulatives room not resumed', { sid, error: e.message }); continue; }
    // A student who left the class (their work gone) meanwhile is not brought back.
    const joined = new Set((await q.all('SELECT user_id FROM manip_work WHERE session_id=?', sid)).map(w => String(w.user_id)));
    const hands = LIVE.restore(sid, room, k => joined.has(String(k)));
    hooks.log('info', 'manipulatives room resumed', { sid, hands });
    back = true;
  }
  return back;
}
const taking = new Map();   // sid -> the promise of the take in flight here (takers at once share one)
/** The room's parked part, taken now if there is one (the socket's gate, the room page). -> whether one came back */
export function resume(sid) {
  const id = String(sid || '');
  if (!taking.has(id)) taking.set(id, take(id).finally(() => taking.delete(id)));
  return taking.get(id);
}
/** The job (every minute, one instance): parked rooms nobody came back for yet are taken, old ones deleted. */
export async function adoptParked() {
  if (lifecycle.draining) return 0;
  let n = 0;
  for (const r of await q.all('SELECT sid FROM manip_handoff ORDER BY created_at')) { if (await resume(r.sid)) n++; }
  return n;
}
register('manip-handoff', 60e3, adoptParked, { firstAfterMs: 15e3 });
