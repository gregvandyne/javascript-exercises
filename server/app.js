// App factory. createApp() returns a configured Express app (used by index.js and by tests).
import { countVisits } from './services/traffic.js';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { sessionMiddleware, csrfCheck } from './auth.js';
import { notFound, page } from './views/layout.js';
import { mayOpenCourses } from './services/game-focus.js';
import { mayOpenGrammarLab, GRAMMAR_LAB_PATH } from './services/grammar-lab-access.js';
import { html } from './views/html.js';
import { log } from './services/log.js';
import { handler as health, lifecycle } from './services/health.js';
import { updatingRoute, workerRoute as updatingWorkerRoute, PAGE_PATH as UPDATING_PAGE } from './views/updating.js';
import { middleware as i18n, tReq, tFor, pickLocale, readCookie, localeInfo, COOKIE as LANG_COOKIE, useTeacherWords } from './i18n/index.js';
import { isSchoolStaff } from './services/schools.js';
import { frameSafeHeaders } from './services/frame.js';
import { middleware as theme } from './theme.js';
import { router as authRoutes } from './routes/auth.js';
import { router as onboardingRoutes } from './routes/onboarding.js';
import { router as discoverRoutes } from './routes/discover.js';
import { router as grammarLabRoutes } from './routes/grammar-lab.js';
import { router as grammarLabTeachRoutes } from './routes/grammar-lab-teach.js';
import { router as courseRoutes } from './routes/courses.js';
import { router as nameIdeaRoutes } from './routes/name-ideas.js';
import { router as deckRoutes } from './routes/decks.js';
import { router as teacherDeckRoutes } from './routes/teacher-decks.js';
import { router as gameRoutes } from './routes/games.js';
import { router as studioRoutes } from './routes/studio.js';
import { router as toolsHomeRoutes } from './routes/tools-home.js';
import { router as buildSetupRoutes } from './routes/build-setup.js';
import { router as activityPanelRoutes } from './routes/activity-panel.js';
import { router as socialRoutes } from './routes/social.js';
import { router as matchRoutes } from './routes/match.js';
import { router as adminToolRoutes } from './routes/admin-tool.js';
import { router as chatRoutes } from './routes/chat.js';
import { router as adminRoutes } from './routes/admin.js';
import { router as schoolRoutes } from './routes/schools.js';
import { router as staffInviteRoutes } from './routes/staff-invites.js';
import { router as lessonRoutes } from './routes/lessons.js';
import { router as gameFolderRoutes } from './routes/game-folders.js';
import { router as rubricRoutes } from './routes/rubrics.js';
import { router as progressRoutes } from './routes/progress.js';
import { router as infoRoutes } from './routes/info.js';
import { router as handoffRoutes } from './routes/handoff.js';
import { router as googleRoutes } from './routes/google.js';
import { router as gclassroomRoutes } from './routes/gclassroom.js';
import { router as familyRoutes, grownupGuard } from './routes/family.js';
import { refuseHubPreview } from './services/hub-preview.js';
import { router as schoolBillingRoutes } from './routes/school-billing.js';
import { router as plansRoutes } from './routes/plans.js';
import { router as teacherPlanRoutes } from './routes/teacher-plan.js';
import { router as teacherRoutes } from './routes/teachers.js';
import { router as parentRoutes } from './routes/parents.js';
import { router as trustRoutes } from './routes/trust.js';
import { router as compareRoutes } from './routes/compare.js';
import { router as seoRoutes } from './routes/seo.js';
import { router as kitRoutes } from './routes/kit.js';
import { router as liveRoutes } from './routes/live.js';
import { router as liveEmbedRoutes } from './routes/homeroom-liveembed.js';
import { router as quickLiveRoutes } from './routes/quick-live.js';
import { router as ttsRoutes } from './routes/tts.js';
import { router as csQuestRoutes } from './routes/cs-quest.js';
import { router as standardsRoutes } from './routes/standards.js';
import { router as moveRoutes } from './routes/move.js';
import { router as cyberRoutes } from './routes/cyber-defenders.js';
import { router as numberQuestRoutes } from './routes/number-quest.js';
import { router as storyRoutes } from './routes/stories.js';
import { router as libraryRoutes } from './routes/library.js';
import { router as storybookRoutes } from './routes/storybook.js';
import { router as librarySuggestRoutes } from './routes/library-suggest.js';
import { router as emailRoutes } from './routes/email.js';
import { router as landingRoutes } from './routes/landing.js';
import { router as digestRoutes } from './routes/digest.js';
import { router as teachLoopRoutes } from './routes/teach-loop.js';
import { router as dashRoutes } from './routes/dash.js';
import { router as manipRoutes } from './routes/manipulatives.js';
import { router as homeroomRoutes } from './routes/homeroom.js';
import { router as homeroomSigninRoutes } from './routes/homeroom-signin.js';
import { router as homeroomSubRoutes } from './routes/homeroom-sub.js';
import { router as notebookRoutes } from './routes/notebook.js';
import { router as homeroomParentRoutes } from './routes/homeroom-parents.js';
import { router as figuresRoutes } from './routes/figures.js';
import { router as companionRoutes } from './routes/companion.js';
import { router as companionBuildRoutes } from './routes/companion-build.js';
import { router as companionToolsRoutes } from './routes/companion-tools.js';
import { router as passwordResetRoutes } from './routes/password-reset.js';
import { router as kidHomeRoutes } from './routes/kid-home.js';
import { router as studyRoutes } from './routes/study.js';
import { router as readingFluencyRoutes, WORKER as FLUENCY_WORKER, workerCsp as fluencyWorkerCsp } from './routes/reading-fluency.js';
import { pathLocale, privateNoindex } from './seo.js';
import { compressPublicPages, staticAssets, versionedCache } from './services/compress.js';
import { canonicalRedirect, hostCheckRoute, HOST_CHECK_PATH } from './domain.js';
import { slugRedirect } from './services/slug-aliases.js';
import { hostOnly } from './site.js';
import { WEBHOOK_PATH as BILLING_WEBHOOK_PATH, webhookHandler as billingWebhook } from './services/billing.js';
import { billingOn } from './services/stripe.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITE_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self'; media-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/** TRUST_PROXY -> Express's 'trust proxy' value: false, a hop count, or an address/CIDR list. */
export const trustProxySetting = (v = process.env.TRUST_PROXY) => { if (!v || v === '0' || v === 'false') return false; const n = Number(v); return Number.isInteger(n) ? n : v; };
// One warning per process when a proxy's X-Forwarded-For arrives but TRUST_PROXY is off.
const warned = { xff: false };
export const _proxyWarning = warned;
// Bodies from browsers are never compressed: refusing Content-Encoding closes off decompression attacks.
const NO_INFLATE = { inflate: false };

/** The path as the request log writes it: paths that carry a secret lose it (a live join code, /join/1234567, or a
 *  live frame token, /live/frame/<token>). */
export const logPath = p => String(p).replace(/^\/join\/[^/]+/, '/join/:code').replace(/^\/live\/frame\/[^/]+/, '/live/frame/:token');

/** The course pages and APIs hidden while COURSES is off (the class lesson pages, gradebook and standards are not here). */
export const COURSE_PATH = /^\/(courses(\/|$)|teachers\/(cs-quest|number-quest|cyber-defenders)\/?$|teach\/(cs-quest|cyber-defenders)(\/|$)|number-quest\/|api\/(courses|cs-quest|number-quest)\/|api\/lessons\/from-template(\/|$)|api\/classes\/[^/]+\/assign-unit$)/;
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Off by default: a directly-exposed server must NOT trust a client-supplied X-Forwarded-For (it would let anyone
  // spoof req.ip and bypass every IP-keyed rate limit). A real proxy deployment sets TRUST_PROXY to its address/CIDR
  // or hop count, and its edge must overwrite (not append) X-Forwarded-For. README.md has the hop count per platform.
  const trust = trustProxySetting();
  app.set('trust proxy', trust);
  app.set('query parser', 'simple');
  // While shutting down: finish this request, then close the connection so the client reconnects elsewhere.
  app.use((req, res, next) => { if (lifecycle.draining) res.set('Connection', 'close'); next(); });
  // Staging (STAGING=1, docs/smoke-test.md): never indexed. Set just before the head goes out, so a route's own
  // X-Robots-Tag (e.g. 'noindex' on robots.txt) can't loosen it; /health and the webhook included.
  if (config.staging) {
    app.use((req, res, next) => {
      const writeHead = res.writeHead;
      res.writeHead = function (...a) { if (!res.headersSent) res.setHeader('X-Robots-Tag', 'noindex, nofollow'); return writeHead.apply(this, a); };
      next();
    });
  }
  // Health first: no request log line per probe, no session, works in maintenance mode.
  app.get('/health', health);
  // The domain move's self-check (server/domain.js): PUBLIC_URL reaches this very process. Same treatment as /health.
  app.get(HOST_CHECK_PATH + ':id', hostCheckRoute);
  // Stripe's webhook (server/services/billing.js): before the request log, MOVED_TO_URL, maintenance and the JSON
  // parser, with the raw body its signature is computed over. No session, no CSRF: the signature is the check. Billing
  // off (no STRIPE_API_KEY): this route steps aside and the request goes on exactly as before this route existed.
  app.post(BILLING_WEBHOOK_PATH, (req, res, next) => next(billingOn() ? undefined : 'route'),
    express.raw({ type: 'application/json', limit: '1mb', ...NO_INFLATE }), billingWebhook);
  if (!trust) {
    app.use((req, res, next) => {
      if (!warned.xff && req.headers['x-forwarded-for']) {
        warned.xff = true;
        log('warn', 'X-Forwarded-For arrived but TRUST_PROXY is off: every visitor gets the proxy\'s address, so IP rate limits hit everyone at once. Set TRUST_PROXY to the number of proxies in front of the app (see README).');
      }
      next();
    });
  }

  // Structured request log (one JSON line per request) + timing.
  app.use((req, res, next) => {
    const t0 = process.hrtime.bigint();
    res.on('finish', () => {
      // originalUrl, because a mounted handler (e.g. /vendor) that ends the response leaves req.path stripped.
      const p = req.originalUrl.split('?')[0];
      if (!config.logRequests || p.startsWith('/css/') || p.startsWith('/fonts/') || p.startsWith('/vendor/')) return;
      log('info', 'request', { method: req.method, path: logPath(req.path), status: res.statusCode, ms: Number(process.hrtime.bigint() - t0) / 1e6, user: req.user ? req.user.id : null });
    });
    // A connection that closes before the response is done (e.g. a phone dropping a long Builder stream).
    res.on('close', () => {
      if (res.writableFinished || !config.logRequests) return;
      log('info', 'request closed early', { method: req.method, path: logPath(req.path), ms: Number(process.hrtime.bigint() - t0) / 1e6, user: req.user ? req.user.id : null });
    });
    next();
  });
  // Security headers for the site (the game frame overrides CSP with its own, stricter one).
  app.use((req, res, next) => {
    // X-Oomba: app marks every answer the app itself sends, so the browser can tell the edge's 502/503/504 during a
    // deploy (no app behind it) from the app's own (MAINTENANCE_MODE's 503, an API's error): public/js/updating.js and
    // public/sw-updating.js show "Oomba is updating" only for the edge's.
    res.set({ 'X-Oomba': 'app', 'Content-Security-Policy': SITE_CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()', 'Cross-Origin-Opener-Policy': 'same-origin' });
    // Not when PUBLIC_URL says the site is plain http (a test or an internal name): HSTS there would lock browsers out.
    if (config.env === 'production' && !config.publicUrl.startsWith('http:')) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  // "Oomba is updating" (views/updating.js): the worker and the page it shows while a deploy restarts the server.
  // Before MOVED_TO_URL and maintenance, so they install whatever those say.
  app.get('/sw-updating.js', updatingWorkerRoute);
  app.get(UPDATING_PAGE, updatingRoute);
  // Search engines: private areas are never indexed (server/seo.js), whatever answers them.
  app.use(privateNoindex);
  // Moving day (see docs/deploy-aws.md / deploy-azure.md, cut-over): the old host redirects, or says "back soon".
  if (config.movedTo) app.use(movedTo);
  if (config.maintenance) app.use(maintenancePage);
  // The domain move: page loads on an old name (magic-cup.onrender.com) go to PUBLIC_URL. Off until PUBLIC_URL is set
  // and its self-check passed; MOVED_TO_URL and MAINTENANCE_MODE above still win.
  app.use(canonicalRedirect);
  // A game's old slug (services/slug-aliases.js: /g/box-by-box, /play/box-by-box?..., /covers/box-by-box.jpg) goes to its
  // new one, before the static files and the language prefix, so every page, file and API of the game is covered.
  app.use(slugRedirect);
  // Signed-out pages, the sitemap and robots.txt go out compressed (services/compress.js says why not signed-in ones).
  app.use(compressPublicPages);
  app.use(seoRoutes);   // /robots.txt, /sitemap.xml: no session needed
  // Self-hosted game libraries (public/vendor/three/<version>/ for 3D games). A versioned folder never changes, so it is
  // cached for a year. Game frames are opaque-origin and load these as module scripts, which needs CORS.
  // A CORS preflight (only sent if something adds request headers, e.g. a test harness) is answered too: public files, no credentials.
  app.use('/vendor', (req, res, next) => {
    if (req.method !== 'OPTIONS') return next();
    const asked = String(req.get('access-control-request-headers') || '');
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD', 'Access-Control-Max-Age': '86400', ...(/^[\w-]+(\s*,\s*[\w-]+)*$/.test(asked) ? { 'Access-Control-Allow-Headers': asked } : {}) });
    res.status(204).end();
  });
  // The three.js files are large text, and Kit 2 models (quantized, not meshopt: docs/kit2-themes-plan.md) shrink by
  // about 60% with brotli, so compress them. The app has no general compression (static HTML is
  // small and first-paint-critical), so this is scoped to /vendor's library files only. Each compressed form is
  // built once and kept in memory (the folder is immutable); the browser decompresses before checking SRI.
  const VENDOR_ROOT = path.join(ROOT, 'public/vendor');
  const vendorGz = new Map();
  const vendorCompressed = (abs, enc) => {
    const key = enc + '|' + abs;
    if (vendorGz.has(key)) return vendorGz.get(key);
    const raw = fs.readFileSync(abs);
    const out = enc === 'br' ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }) : zlib.gzipSync(raw, { level: 9 });
    if (vendorGz.size < 64) vendorGz.set(key, out);
    return out;
  };
  app.use('/vendor', (req, res, next) => {
    if (req.method !== 'GET') return next();
    let rel; try { rel = decodeURIComponent(req.path.replace(/^\/+/, '')); } catch { return next(); }   // a malformed escape: express.static answers it
    if (rel.includes('..') || !/\.(m?js|css|json|glb)$/i.test(rel)) return next();   // text and Kit 2 models; other files via express.static
    const enc = /\bbr\b/.test(req.headers['accept-encoding'] || '') ? 'br' : /\bgzip\b/.test(req.headers['accept-encoding'] || '') ? 'gzip' : null;
    if (!enc) return next();
    const abs = path.join(VENDOR_ROOT, rel);
    if (!abs.startsWith(VENDOR_ROOT + path.sep) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) return next();
    let body; try { body = vendorCompressed(abs, enc); } catch { return next(); }
    res.set({
      'Content-Type': rel.endsWith('.css') ? 'text/css; charset=utf-8' : rel.endsWith('.json') ? 'application/json; charset=utf-8' : rel.endsWith('.glb') ? 'model/gltf-binary' : 'text/javascript; charset=utf-8',
      'Content-Encoding': enc, 'Vary': 'Accept-Encoding',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    res.send(body);
  });
  app.use('/vendor', express.static(path.join(ROOT, 'public/vendor'), { index: false, immutable: true, maxAge: '365d', setHeaders: res => res.set({ 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' }) }));
  app.use('/css', staticAssets(path.join(ROOT, 'public/css')));
  app.get(FLUENCY_WORKER, fluencyWorkerCsp);   // the speech model's worker: the reading fluency page's CSP (routes/reading-fluency.js)
  app.use('/js', staticAssets(path.join(ROOT, 'public/js')));
  // redirect: false: a folder of files under public/ (public/teachers/ holds the Spot the Trick PDF) never answers its own
  // bare address. Otherwise /teachers would be sent to /teachers/, which pathLocale sends back to /teachers: a loop.
  app.use(express.static(path.join(ROOT, 'public'), { maxAge: config.env === 'production' ? '1h' : 0, index: false, redirect: false, setHeaders: versionedCache }));
  // /es/teachers, /fr/g/sum-racer…: a public page in that language (server/seo.js), before the i18n middleware reads it.
  app.use(pathLocale);
  app.use(express.json({ limit: '3mb', ...NO_INFLATE }));
  app.use(express.text({ type: 'text/plain', limit: '64kb', ...NO_INFLATE }));
  app.use(sessionMiddleware);
  app.use(handoffRoutes);   // before countVisits: hand-off hops are never counted as visits
  app.use(countVisits);
  app.use(i18n);
  // Teachers say lessons (docs/decisions.md "Teachers say lessons"): school staff get the teacher variant of shared strings.
  app.use(async (req, res, next) => { if (req.user && !req.user.is_guest && (await isSchoolStaff(req.user))) useTeacherWords(req); next(); });
  app.use(theme);
  // One-click unsubscribe (routes/email.js): a mail provider's POST comes from its own servers; the signed token is the check.
  app.use(emailRoutes);
  app.use(csrfCheck);
  // Grown-up accounts may only play games and look after their family: everything else is a 404 for them.
  app.use(grownupGuard);
  // A teacher's try-out in a Hub window never saves (services/hub-preview.js; HUB_WINDOWS): its play page's writes refused.
  app.use(refuseHubPreview);

  // The ready-made courses while COURSES is off (services/game-focus.js): the normal 404 for everyone but the platform
  // admin and the people of a class that has a course lesson assigned (their lessons, gradebook and standards keep working).
  // Grammar Lab lives under /courses/grammar-lab but has its own flag: it goes through here for whoever GRAMMAR_LAB lets
  // in (services/grammar-lab-access.js), and its own router answers the 404 for everyone else, whatever COURSES says.
  app.use(async (req, res, next) => {
    if (!COURSE_PATH.test(req.path) || (await mayOpenCourses(req.user))) return next();
    if (GRAMMAR_LAB_PATH.test(req.path) && (await mayOpenGrammarLab(req.user))) return next();
    return req.path.startsWith('/api/') ? res.status(404).json({ error: tReq(req)('errors.api.notFound') }) : await notFound(req, res);
  });

  // Oomba Live before the Google routes: /join takes live codes and hands class codes on (routes/live.js).
  // LANDING HOOK (routes/landing.js): just before the home route, "/" with no session is the teacher landing page and
  // /play is today's guest home ("Just Play"). Everyone with a session gets the home route below, unchanged.
  for (const r of [authRoutes, onboardingRoutes, passwordResetRoutes, familyRoutes, plansRoutes, teacherPlanRoutes, schoolBillingRoutes, liveEmbedRoutes, quickLiveRoutes, liveRoutes, googleRoutes, gclassroomRoutes, landingRoutes, discoverRoutes, grammarLabRoutes, grammarLabTeachRoutes, deckRoutes, teacherDeckRoutes, nameIdeaRoutes, courseRoutes, parentRoutes, trustRoutes, compareRoutes, teacherRoutes, kidHomeRoutes, gameRoutes, matchRoutes, adminToolRoutes, buildSetupRoutes, studioRoutes, toolsHomeRoutes, studyRoutes, activityPanelRoutes, gameFolderRoutes, socialRoutes, chatRoutes, adminRoutes, ttsRoutes, teachLoopRoutes, dashRoutes, manipRoutes, homeroomRoutes, homeroomSigninRoutes, homeroomSubRoutes, notebookRoutes, homeroomParentRoutes, figuresRoutes, readingFluencyRoutes, companionRoutes, companionBuildRoutes, companionToolsRoutes, staffInviteRoutes, schoolRoutes, standardsRoutes, csQuestRoutes, cyberRoutes, numberQuestRoutes, moveRoutes, storyRoutes, storybookRoutes, libraryRoutes, librarySuggestRoutes, progressRoutes, rubricRoutes, lessonRoutes, digestRoutes, infoRoutes, kitRoutes]) app.use(r);

  app.use('/api', (req, res) => res.status(404).json({ error: tReq(req)('errors.api.notFound') }));
  app.use(async (req, res) => await notFound(req, res));
  // eslint-disable-next-line no-unused-vars
  app.use(async (err, req, res, next) => {
    const t = tReq(req);
    if (err.type === 'encoding.unsupported') return res.status(415).json({ error: t('errors.api.badRequest') });
    log('error', 'unhandled', { path: req.path, error: err.message, stack: err.stack });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: t('errors.api.tooBig') });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: t('errors.api.badRequest') });
    if (req.originalUrl.startsWith('/api/')) return res.status(500).json({ error: t('errors.api.server') });
    await page(req, res, { title: t('errors.broken.title'), body: html`<div class="empty"><div class="emo">🛠️</div><h1>${t('errors.broken.heading')}</h1><p>${t('errors.broken.text')}</p><a class="btn btn-primary" href="/">${t('errors.goHome')}</a></div>` }, 500);
  });
  return app;
}

/** MOVED_TO_URL: the same path on the new site. A request that already arrives on the new site's name (DNS still
 *  pointing here during a move) gets the "moving" page: redirecting it to itself would loop. */
function movedTo(req, res) {
  const target = new URL(config.movedTo);
  if (hostOnly(req.headers.host) === hostOnly(target.host)) return maintenancePage(req, res);
  // Only a path is appended, so the new site's host can't be changed by the request line.
  const where = config.movedTo + (req.originalUrl.startsWith('/') ? req.originalUrl : '/');
  const get = req.method === 'GET' || req.method === 'HEAD';
  res.redirect(config.movedPermanently ? (get ? 301 : 308) : (get ? 302 : 307), where);
}

/** MAINTENANCE_MODE=1: every page answers 503 "back soon" (health still answers), so nothing writes while data moves.
 *  In the visitor's language (cookie or browser; this runs before the session and i18n middleware). */
function maintenancePage(req, res) {
  const lang = pickLocale({ cookie: readCookie(req, LANG_COOKIE), acceptLanguage: req.headers['accept-language'] }).locale;
  const t = tFor(lang);
  res.set({ 'Retry-After': '300', 'Cache-Control': 'no-store' }).status(503);
  if (req.path.startsWith('/api/')) return res.json({ error: t('errors.moving.text') });
  // A game frame that reloads meanwhile shows the message too, not the browser's "refused to connect".
  if (req.path.startsWith('/frame/')) return frameSafeHeaders(res).type('text').send(t('errors.moving.text'));
  res.type('html').send(html`<!doctype html><html lang="${lang}" dir="${localeInfo(lang).dir}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t('errors.moving.title')}</title>`
    + html`<body style="font:18px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0 16px;text-align:center">`
    + html`<div><div style="font-size:64px">🛠️</div><h1>${t('errors.moving.heading')}</h1><p>${t('errors.moving.text')}</p></div></body></html>`);
}
