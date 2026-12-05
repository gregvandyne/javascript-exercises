// CUTOVER_TASK=<task> on the web service: run one of the cutover's data tasks (scripts/cutover-task.js: files-to-r2,
// sqlite-to-pg, verify, pg-to-sqlite) once, in the background, after boot (docs/decisions.md "Zero-downtime deploys:
// the data copy (5 Dec 2026)"). The web service is the only place with the disk (Render's jobs and pre-deploy step
// have none), and setting a variable in the dashboard is the owner's alone: no route, no new way in from the web.
// The task runs in a child process (its own memory and event loop: the site's requests and websockets don't wait on
// it), started CUTOVER_DELAY_MS (10 s) after boot; it prints counts and names only, to the same log. A deploy or a
// restart stops it (the Postgres copy is one transaction: a stopped copy leaves the target as it was); a task that
// finished OK is not run again (scripts/cutover-task.js status.json).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/cutover-task.js');
export const TASKS = ['files-to-r2', 'sqlite-to-pg', 'verify', 'pg-to-sqlite'];

/** Start the task CUTOVER_TASK names, if any. -> { task, stop() } or null. */
export function startCutoverTask({ env = process.env, log, spawnFn = spawn, delayMs } = {}) {
  const task = String(env.CUTOVER_TASK || '').trim();
  if (!task) return null;
  if (!TASKS.includes(task)) { log('error', `CUTOVER_TASK="${task.slice(0, 40)}" is not a task (${TASKS.join(', ')}): nothing runs`); return null; }
  const d = Number(env.CUTOVER_DELAY_MS);
  const wait = Number.isFinite(delayMs) ? delayMs : String(env.CUTOVER_DELAY_MS || '').trim() && d >= 0 ? d : 10000;
  let child = null, stopped = false;
  log('warn', `CUTOVER_TASK=${task}: starts in ${Math.round(wait / 1000)} s, in the background (remove CUTOVER_TASK once it is done)`);
  const timer = setTimeout(() => {
    if (stopped) return;
    child = spawnFn(process.execPath, [SCRIPT, task], { env, stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('exit', (code, sig) => { log(code === 0 ? 'info' : 'error', `CUTOVER_TASK=${task} ${code === 0 ? 'finished OK' : `ended (${sig || `exit ${code}`})`}: see the [cutover ${task}] lines`); child = null; });
    child.on('error', () => log('error', `CUTOVER_TASK=${task} could not start`));
  }, wait);
  timer.unref?.();
  const stop = () => { stopped = true; clearTimeout(timer); if (child) { try { child.kill('SIGTERM'); } catch { /* gone */ } } };
  process.once('exit', stop);
  return { task, stop, child: () => child };
}
