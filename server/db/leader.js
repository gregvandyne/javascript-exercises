// One leader for the scheduled jobs (docs/plans/zero-downtime-deploys.md section 3, item 2; PR 4b). On Postgres,
// where two instances overlap during a deploy, only the instance holding a session advisory lock
// (pg_try_advisory_lock on a connection of its own, outside the pool) runs services/jobs.js's timers; the others try
// again every retryMs (10 s), so the new instance takes over within 10 s of the old one letting go at SIGTERM (or of
// its connection dropping: Postgres frees the lock with the session). While leading it pings its connection every
// retryMs, so a connection that died quietly is noticed and the jobs stop here. On SQLite there is one process: no
// election, services/jobs.js runs at once (startJobs without elect), as before.
import { log as defaultLog } from '../services/log.js';

export const LEADER_KEY = 'oomba:scheduled-jobs';

/**
 * elect({ onGain, onLose }) for services/jobs.js startJobs. connect: () => a connected pg Client (its own session).
 * -> { stop(): promise (unlocks and closes), leading(): boolean }
 */
export function pgLeader({ connect, key = LEADER_KEY, retryMs = 10e3, log = defaultLog } = {}) {
  return ({ onGain = () => {}, onLose = () => {} } = {}) => {
    let client = null, leading = false, stopped = false, timer = null, busy = false;
    const later = () => { if (!stopped) { clearTimeout(timer); timer = setTimeout(step, retryMs); timer.unref?.(); } };
    const lose = why => {
      if (leading) { leading = false; log(why === 'stopped' ? 'info' : 'warn', 'scheduled jobs: leadership let go', { why }); try { onLose(); } catch { /* the jobs' own stop */ } }
    };
    const drop = why => {
      const c = client; client = null;
      lose(why);
      if (c) c.end().catch(() => {});
    };
    async function step() {
      if (stopped || busy) return;
      busy = true;
      try {
        if (!client) {
          const c = await connect();
          if (stopped) { await c.end().catch(() => {}); return; }
          c.on('error', () => drop('connection error'));
          c.on('end', () => { if (client === c) drop('connection ended'); });
          client = c;
        }
        if (leading) { await client.query('SELECT 1'); return; }   // still there: the lock is ours while the session is
        const r = await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS ok', [key]);
        if (r.rows[0] && r.rows[0].ok && !stopped) {
          leading = true;
          log('info', 'scheduled jobs: this instance leads');
          try { onGain(); } catch (e) { log('error', 'scheduled jobs did not start', { error: e.message }); }
        }
      } catch (e) {
        drop(e.message);
      } finally { busy = false; later(); }
    }
    step();
    return {
      leading: () => leading,
      async stop() {
        stopped = true; clearTimeout(timer);
        const c = client; client = null;
        lose('stopped');
        if (c) {
          try { await c.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [key]); } catch { /* gone: the lock went with it */ }
          await c.end().catch(() => {});
        }
      },
    };
  };
}
