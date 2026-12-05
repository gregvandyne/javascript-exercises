// Scheduled jobs (e.g. forgetting old visitor hashes for the admin stats). A job may be async: its promise is awaited
// and a rejection is logged, never left unhandled (that would stop Node). A job still running when its next turn comes
// is skipped, so a slow run never overlaps the next. A job may also ask for one run soon after start-up (firstAfterMs):
// every deploy restarts the process, so a 6-hour job that only ran on its interval might never run on a busy day.
// One instance runs them (docs/plans/zero-downtime-deploys.md PR 4b): startJobs({ elect }) arms the timers only while
// this instance leads (server/db/leader.js: a Postgres advisory lock), and disarms them when it stops leading; without
// elect (SQLite: one process) they run at once, as before.
import { log } from './log.js';

const jobs = [];
/** register(name, everyMs, fn, { firstAfterMs }): runs every everyMs, and once firstAfterMs after startJobs when given. */
export function register(name, everyMs, fn, { firstAfterMs = null } = {}) { jobs.push({ name, everyMs, fn, firstAfterMs, running: false }); }
/** Runs one job now (unless it is still running). -> a promise that never rejects: true if it ran. */
export function runJob(j) {
  if (j.running) return Promise.resolve(false);
  j.running = true;
  return Promise.resolve().then(j.fn)
    .then(() => true, e => { log('error', 'job failed', { job: j.name, error: e?.message || String(e) }); return true; })
    .finally(() => { j.running = false; });
}
/** The registered job called name (tests). */
export const job = name => jobs.find(j => j.name === name);
function arm() {
  const timers = jobs.map(j => setInterval(() => { runJob(j); }, j.everyMs));
  for (const j of jobs) if (j.firstAfterMs != null) timers.push(setTimeout(() => { runJob(j); }, j.firstAfterMs));
  timers.forEach(t => t.unref());
  return timers;
}
/** Start the timers: at once, or (elect) only while this instance leads. -> stop(): stops them (and, with elect, lets
 *  the leadership go; a promise then). A run already going when they stop finishes. */
export function startJobs({ elect = null } = {}) {
  let timers = null;
  const run = () => { if (!timers) timers = arm(); };
  const halt = () => { if (timers) { timers.forEach(t => clearTimeout(t)); timers = null; } };   // clearTimeout clears intervals too
  if (!elect) { run(); return () => halt(); }
  const e = elect({ onGain: run, onLose: halt });
  return async () => { halt(); await e.stop(); };
}
