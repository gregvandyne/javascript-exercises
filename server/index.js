// Server entry point: startup checks, boot, scheduled jobs, graceful shutdown (server/shutdown.js).
import { config, MIN_SECRET_LENGTH } from './config.js';
import { log } from './services/log.js';
import { describe as blobSettings } from './services/blobstore.js';

// A malformed setting stops the start with a clear message instead of being silently ignored.
for (const e of config.configErrors) log('error', 'startup failed', { error: e });
if (config.configErrors.length) process.exit(1);

let mods;
try {
  mods = {
    ...(await import('./app.js')), ...(await import('./db.js')), ...(await import('./auth.js')), ...(await import('./services/jobs.js')),
    ...(await import('./services/shots.js')), ...(await import('./services/snapshot.js')), ...(await import('./builder/runner.js')), ...(await import('./shutdown.js')),
    pgLeader: (await import('./db/leader.js')).pgLeader, startLeases: (await import('./db/lease.js')).startLeases, lifecycle: (await import('./services/health.js')).lifecycle,
    manipDrafts: await import('./services/manip-drafts.js'), oombaChat: await import('./services/oomba-chat.js'), oombaJobs: await import('./services/oomba-jobs.js'), figuresChat: await import('./services/figures-chat.js'),
    ...(await import('./domain.js')), ...(await import('./site.js')), ...(await import('./oidc.js')), ...(await import('./services/stt-live.js')),
    attachUpgrades: (await import('./services/upgrade.js')).attachUpgrades, classLive: await import('./services/classlive-socket.js'), manipSocket: await import('./services/manip-socket.js'),
    billingMode: (await import('./services/stripe.js')).billingMode, checkTax: (await import('./services/billing.js')).checkTax, checkPrices: (await import('./services/billing.js')).checkPrices,
  };
} catch (e) {
  // e.g. REQUIRE_SESSION_SECRET=1 without SESSION_SECRET, an unwritable data folder, a bad BRB_JOURNAL_MODE.
  log('error', 'startup failed', { error: e.message });
  process.exit(1);
}
const { createApp, trustProxySetting, db, _adapter, JOURNAL_MODE, secretSource, startJobs, startSweeper, stopSweeper, closeBrowser, busyCount, makeShutdown, recover, startRunner, drain, handOff, startHostCheck, stopHostCheck, legacyHosts, googleEnabled, billingMode, checkTax, checkPrices, route: sttRoute, companionRoute: sttCompanionRoute, drainLive, endWrites, attachUpgrades, classLive, manipSocket, manipDrafts, oombaChat, oombaJobs, pgLeader, startLeases, lifecycle } = mods;

if (secretSource !== 'env' && config.env === 'production') {
  log('warn', 'SESSION_SECRET is not set: sessions are signed with a secret stored in the database. Set SESSION_SECRET (scripts/export-session-secret.js copies the current one, so nobody is signed out) and REQUIRE_SESSION_SECRET=1.', { secretSource });
} else if (secretSource === 'env' && config.env === 'production' && config.sessionSecret.length < MIN_SECRET_LENGTH) {
  log('warn', `SESSION_SECRET is shorter than ${MIN_SECRET_LENGTH} characters: easy to guess. Make a new one with openssl rand -hex 32 (everyone signs in again once).`);
}

const app = createApp();
// Builds the last process left unfinished (a deploy hands them off; a crash leaves them running) are carried on or
// stopped before any request arrives (runner.js: single instance only).
try { await recover(); } catch (e) { log('error', 'builder recovery failed', { error: e.message }); }
// The manipulatives' AI drafts the same way (services/manip-drafts.js: run again once if recent, else ended).
try { await manipDrafts.recover(); } catch (e) { log('error', 'manipulatives draft recovery failed', { error: e.message }); }
// Oomba's chat turns the same way (services/oomba-chat.js; its surfaces, like services/figures-chat.js, are loaded above).
try { await oombaChat.recover(); } catch (e) { log('error', 'oomba chat recovery failed', { error: e.message }); }
// Oomba's background jobs (services/oomba-jobs.js): a running job goes back to the queue once, then the queue starts.
try { await oombaJobs.recover(); } catch (e) { log('error', 'oomba jobs recovery failed', { error: e.message }); }
// Hub aides stay at the class's school (services/homeroom-aides.js): one who is not staff of it is suspended (kept for
// the teacher to see and remove, never deleted), every startup; the count is logged.
try { const n = await (await import('./services/homeroom-aides.js')).suspendCrossSchool(); log('info', `hub.aides.crossSchoolSuspended n=${n}`, { n }); }
catch (e) { log('error', 'hub aides check failed', { error: e.message }); }
const server = app.listen(config.port, () => {
  log('info', 'listening', {
    port: config.port, builder: config.anthropicKey ? 'claude' : 'mock', journalMode: JOURNAL_MODE, trustProxy: trustProxySetting(),
    // redirectHosts: the old names that will go to PUBLIC_URL once its self-check passes (server/domain.js).
    publicUrl: config.publicUrl || null, redirectHosts: [...legacyHosts()], sessionSecret: secretSource, maintenance: config.maintenance || undefined,
    google: googleEnabled() ? 'on' : 'off', billing: billingMode(), movedTo: config.movedTo || undefined, movedPermanently: config.movedTo ? config.movedPermanently : undefined,
    blobs: blobSettings().backend,
  });
  startHostCheck();
});
// Keep idle connections open longer than the load balancer does (ALB: 60 s), or it may reuse one we just closed: a 502.
server.keepAliveTimeout = config.keepAliveTimeoutMs;
server.headersTimeout = config.keepAliveTimeoutMs + 1000;
// WebSockets (services/upgrade.js: one upgrade listener, routed by path): the Studio's live mic
// (services/stt-live.js, /api/studio/:id/listen), Oomba Live (services/classlive-socket.js, /api/live/ws) and the
// manipulatives live room (services/manip-socket.js, /api/manipulatives/ws).
attachUpgrades(server, [sttRoute, sttCompanionRoute, classLive.route, manipSocket.route]);
// Half-done Google setup: a warning, not a failed deploy.
if (!!config.googleClientId !== !!config.googleClientSecret) log('warn', 'Google sign-in stays off: set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET');
else if (config.googleClientId && config.env === 'production' && !config.publicUrl) log('warn', 'Google sign-in stays off until PUBLIC_URL is set (its redirect address is PUBLIC_URL/auth/google/callback)');
// Billing (docs/decisions.md "Paid plans"): a half-done or test-key setup is a warning (config.js refuses the unsafe ones).
// The messages never include a key. With STRIPE_TAX=1, check that Stripe Tax really collects somewhere; warn when a
// Price lookup key has no active Price (e.g. live Prices made without them).
for (const w of config.stripeWarnings) log('warn', w);
if (config.resendApiKey && !config.emailPostalAddress) log('warn', 'EMAIL_POSTAL_ADDRESS is not set: trial emails are not sent until it holds the postal address CAN-SPAM requires (docs/emails-go-live.md)');
if (billingMode() !== 'off') { checkTax().catch(() => {}); checkPrices().catch(() => {}); }
// The site tells grown-ups they can contact us (deletion, export, a lost password); without an address that leads nowhere.
if (config.env === 'production' && !config.contactEmail) log('warn', 'CONTACT_EMAIL is not set: /parents has no way to contact the team');
// Parent-made child accounts are a legal gate, not a merge gate: on in production only after the owner signed off.
if (config.env === 'production' && config.parentMadeChildren) log('warn', 'PARENT_MADE_CHILDREN=1: parent-made child accounts are on. The owner\'s sign-off must be recorded in docs/legal-review.md (item 30) first.');
// Files (services/blobstore.js): the disk unless BLOB_BACKEND=r2. Every file goes through it (plan PR 2a), so R2 works
// for files; still a warning, as the database and /health still use the data folder and student files may go to R2
// only after the Cloudflare DPA is signed (plan section 9). Setting names only, never a value.
{ const b = blobSettings(); if (b.backend === 'r2') log('warn', `BLOB_BACKEND=r2: files go to R2 (the database and /health still use the data folder)${b.r2Missing.length ? `; missing ${b.r2Missing.join(', ')}` : ''}`); }
startRunner();
// Story Builder (docs/story-builder.md): the worker loop runs here unless STORY_WORKER=external. Rendering a story on
// this machine would take every core for an hour, so in production it belongs on the renderer service
// (STORY_RENDERER=remote); a local render here only gets a warning, never a refusal (a one-machine setup may want it).
let storyLoop = null;
if (config.storyBuilder && config.storyWorker === 'inline') {
  try {
    if (config.env === 'production' && (process.env.STORY_RENDERER || 'local') !== 'remote') log('warn', 'STORY_BUILDER=1 with the local renderer: stories render on the web server. Set STORY_RENDERER=remote (docs/story-builder.md).');
    storyLoop = (await import('./stories/loop.js')).startStoryLoop();
  } catch (e) { log('error', 'story worker did not start', { error: e.message }); }
}
// MAINTENANCE_MODE=1 is for moving data: nothing may write meanwhile, so the scheduled jobs (the billing reconcile, the
// sweeps), the recovery leases' sweep and the screenshot sweeper wait for the next start without it (docs/decisions.md
// "Maintenance pauses the jobs").
// Scheduled jobs: one instance runs them (server/db/leader.js on Postgres; SQLite's one process at once, as before).
const stopJobs = config.maintenance ? () => {} : startJobs({ elect: _adapter.pooled ? pgLeader({ connect: () => _adapter.client() }) : null });
// Recovery leases (server/db/lease.js): this instance's running work is renewed every 15 s; on Postgres the recover()s
// also run then, taking work another instance handed off or stopped renewing (never while this one drains).
const stopLeases = config.maintenance ? () => {} : startLeases({ sweep: [recover, manipDrafts.recover, oombaChat.recover, oombaJobs.recover], draining: () => lifecycle.draining });
if (config.maintenance) log('warn', 'MAINTENANCE_MODE=1: scheduled jobs and the screenshot sweeper are paused until a start without it');
else startSweeper();
// The cutover's data tasks (CUTOVER_TASK: services/cutover-task.js, scripts/cutover-task.js): once, in the background,
// in a child process; stopped with the process.
(await import('./services/cutover-task.js')).startCutoverTask({ log });
const shutdown = makeShutdown({
  server, graceMs: config.shutdownGraceMs, busy: () => busyCount() + manipDrafts.busy() + oombaChat.busy() + oombaJobs.busy(), drain, handOff: async () => (await handOff()) + (await manipDrafts.handOff()) + (await oombaChat.handOff()), log,
  // Open live mic sockets are closed first (their pages upload the clip instead), so they never hold server.close().
  // Live sessions are saved, and their devices told to come back (bye restart), before their sockets close.
  // Manipulatives rooms' hands, checks and last "Bring everyone to me" are parked the same way (services/manip-handoff.js).
  stop: async () => { drainLive(); const micEnds = endWrites(); const live = classLive.drainLive(), manipLive = manipSocket.drainLive(); if (storyLoop) storyLoop.stop(); const jobsLetGo = Promise.resolve(stopJobs()).catch(() => {}); stopSweeper(); stopHostCheck(); await micEnds; await live; await manipLive; await jobsLetGo; },
  close: () => { stopLeases(); closeBrowser(); if (db) db.close(); else _adapter.end().catch(() => {}); },
});
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
