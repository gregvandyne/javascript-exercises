// All configuration comes from env vars with safe defaults. Documented in README.md.
import path from 'node:path';

const num = (v, d) => (v === undefined || v === '' || isNaN(+v) ? d : +v);
// A dollar amount: 0 or more (0 turns the AI off); anything else falls back to the default.
const posNum = (v, d) => { const n = num(v, d); return Number.isFinite(n) && n >= 0 ? n : d; };
/** A site address (PUBLIC_URL, MOVED_TO_URL) -> its origin ("https://play.example.com"), or an error message. Unset: ''. */
export function parsePublicUrl(v, name = 'PUBLIC_URL') {
  if (!v) return { url: '' };
  let u = null;
  try { u = new URL(v); } catch { /* not a URL */ }
  if (u && /^https?:$/.test(u.protocol) && !u.username && !u.password && (u.pathname === '/' || u.pathname === '')) return { url: u.origin };
  // Echo what was given without a user name, password, query or fragment (they may hold secrets); junk isn't echoed.
  let shown = '';
  if (u) { u.username = ''; u.password = ''; u.search = ''; u.hash = ''; shown = ` (got "${u.href}")`; }
  return { url: '', error: `${name} must look like https://play.example.com, with no path, user name or password${shown}` };
}
/** A Host header or host name for comparing: lower case, no :80 / :443, no trailing dot ("Old.Example.com.:443" ->
 *  "old.example.com"). Other ports stay ("localhost:3000"). */
export const hostOnly = h => String(h || '').trim().toLowerCase().replace(/:(80|443)$/, '').replace(/\.$/, '');
/** A host name, with an optional port. */
export const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/;
/** REDIRECT_HOSTS: more old names that redirect to PUBLIC_URL (comma list of host or host:port), or an error message.
 *  The value is never echoed, and PUBLIC_URL's own host can't be listed (it would redirect to itself). */
export function parseRedirectHosts(v, publicUrl) {
  const list = String(v || '').split(',').map(hostOnly).filter(Boolean);
  if (!list.length) return { hosts: [] };
  if (list.some(h => !HOST_RE.test(h))) return { hosts: [], error: 'REDIRECT_HOSTS must be a comma-separated list of host names, like old.example.com or old.example.com:8080' };
  if (!publicUrl) return { hosts: [], error: 'REDIRECT_HOSTS is set but PUBLIC_URL is not: there is nothing to redirect to' };
  const own = hostOnly(new URL(publicUrl).host);
  if (list.includes(own)) return { hosts: [], error: `REDIRECT_HOSTS lists PUBLIC_URL's own host (${own}): it would redirect to itself` };
  return { hosts: [...new Set(list)] };
}
/** An on/off variable: unset or '' -> fallback; 1/true/yes/on and 0/false/no/off (any case); anything else -> error. */
export function parseFlag(v, name, fallback = false) {
  if (v === undefined || v === '') return { on: fallback };
  const s = String(v).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(s)) return { on: true };
  if (['0', 'false', 'no', 'off'].includes(s)) return { on: false };
  // The value isn't echoed: a secret pasted into the wrong variable must not reach the log.
  return { on: fallback, error: `${name} must be 1 or 0` };
}
/** The Stripe API version every call and the webhook endpoint use (docs/decisions.md "Paid plans", BP-2). It is also the
 *  default of the pinned stripe SDK (package.json, exact version), but is always passed explicitly. */
export const STRIPE_API_VERSION = '2026-09-30.endive';
/** Oldest accepted STRIPE_API_VERSION: the field shapes we read (period dates on items, invoice.parent, invoice
 *  payments) start at basil. */
export const STRIPE_MIN_API_VERSION = '2025-03-31';
/**
 * Billing settings (docs/decisions.md "Paid plans", BP-11). Billing is off unless STRIPE_API_KEY and
 * STRIPE_WEBHOOK_SECRET are both set and nothing below is an error. Keys and secrets are never echoed in a message.
 * -> { apiKey, webhookSecret, webhookSecretOld, apiVersion, apiBase, liveOk, tax, pmcFamily, pmcSchool, termsPublished, mode: 'off'|'test'|'live',
 *      errors: [], warnings: [] }
 */
export function parseStripe(env = process.env, nodeEnv = env.NODE_ENV || 'development') {
  const errors = []; const warnings = [];
  const apiKey = String(env.STRIPE_API_KEY || '').trim();
  const webhookSecret = String(env.STRIPE_WEBHOOK_SECRET || '').trim();
  const webhookSecretOld = String(env.STRIPE_WEBHOOK_SECRET_OLD || '').trim();
  const liveOk = parseFlag(env.STRIPE_LIVE_OK, 'STRIPE_LIVE_OK');
  const tax = parseFlag(env.STRIPE_TAX, 'STRIPE_TAX');
  const apiVersion = String(env.STRIPE_API_VERSION || STRIPE_API_VERSION).trim();
  const base = parsePublicUrl(env.STRIPE_API_BASE, 'STRIPE_API_BASE');
  // The "Family" payment method configuration (cards, Apple Pay, Google Pay; Link off, so a saved Link wallet can't be
  // filled in on a shared device). Required for family Checkout: unset, family plans are not on sale (never a fallback
  // to the account's default configuration). Never a list of payment_method_types.
  const pmcFamily = String(env.STRIPE_PMC_FAMILY || '').trim();
  // Optional "School" payment method configuration (cards, Link, ACH Direct Debit) for school Checkout; unset = the
  // account's default payment methods.
  const pmcSchool = String(env.STRIPE_PMC_SCHOOL || '').trim();
  const terms = parseFlag(env.TERMS_PUBLISHED, 'TERMS_PUBLISHED');
  for (const e of [liveOk.error, tax.error, base.error, terms.error]) if (e) errors.push(e);
  if (pmcFamily && !/^pmc_[A-Za-z0-9]+$/.test(pmcFamily)) errors.push('STRIPE_PMC_FAMILY must look like pmc_…');
  if (pmcSchool && !/^pmc_[A-Za-z0-9]+$/.test(pmcSchool)) errors.push('STRIPE_PMC_SCHOOL must look like pmc_…');
  let mode = 'off';
  if (apiKey) {
    if (/^sk_live_/.test(apiKey)) errors.push('STRIPE_API_KEY is a live secret key (sk_live_): use a restricted key (rk_live_) with only the permissions billing needs');
    else if (/^rk_live_/.test(apiKey)) { mode = 'live'; if (!liveOk.on) errors.push('STRIPE_API_KEY is a live key: set STRIPE_LIVE_OK=1 once the going-live checklist is done'); }
    else if (/^rk_test_/.test(apiKey)) mode = 'test';
    else if (/^sk_test_/.test(apiKey)) { mode = 'test'; warnings.push('STRIPE_API_KEY is a secret key (sk_test_): use a restricted key (rk_test_) instead'); }
    else errors.push('STRIPE_API_KEY must be a restricted key (rk_test_… or rk_live_…)');
    if (/\s/.test(apiKey)) errors.push('STRIPE_API_KEY contains a space or line break');
  }
  for (const [name, v] of [['STRIPE_WEBHOOK_SECRET', webhookSecret], ['STRIPE_WEBHOOK_SECRET_OLD', webhookSecretOld]]) {
    if (v && !/^whsec_\S+$/.test(v)) errors.push(`${name} must look like whsec_…`);
  }
  const m = /^(\d{4}-\d{2}-\d{2})\.[a-z]+$/.exec(apiVersion);
  if (!m) errors.push('STRIPE_API_VERSION must look like 2026-09-30.endive');
  else if (m[1] < STRIPE_MIN_API_VERSION) errors.push(`STRIPE_API_VERSION must be ${STRIPE_MIN_API_VERSION}.basil or later`);
  if (base.url && nodeEnv === 'production') errors.push("STRIPE_API_BASE is for tests and can't be used in production");
  if (apiKey && !webhookSecret && !errors.length) warnings.push('Billing stays off: STRIPE_API_KEY is set but STRIPE_WEBHOOK_SECRET is not');
  if (!apiKey && webhookSecret) warnings.push('Billing stays off: STRIPE_WEBHOOK_SECRET is set but STRIPE_API_KEY is not');
  if (errors.length || !apiKey || !webhookSecret) mode = 'off';
  if (mode !== 'off' && !pmcFamily) warnings.push('STRIPE_PMC_FAMILY is not set: family plans are not on sale until it names the "Family" payment method configuration (Link off)');
  return { apiKey, webhookSecret, webhookSecretOld, apiVersion, apiBase: base.url, liveOk: liveOk.on, tax: tax.on, pmcFamily, pmcSchool, termsPublished: terms.on, mode, errors, warnings };
}
/** Shortest SESSION_SECRET accepted when REQUIRE_SESSION_SECRET is on (openssl rand -hex 32 gives 64). */
export const MIN_SECRET_LENGTH = 32;
const publicUrl = parsePublicUrl(process.env.PUBLIC_URL);
const movedTo = parsePublicUrl(process.env.MOVED_TO_URL, 'MOVED_TO_URL');
const redirectHosts = parseRedirectHosts(process.env.REDIRECT_HOSTS, publicUrl.url);
// Set by Render itself (the service's onrender.com name); anything that doesn't look like a host name is ignored.
const renderHost = hostOnly(process.env.RENDER_EXTERNAL_HOSTNAME);
const requireSecret = parseFlag(process.env.REQUIRE_SESSION_SECRET, 'REQUIRE_SESSION_SECRET');
const maintenance = parseFlag(process.env.MAINTENANCE_MODE, 'MAINTENANCE_MODE');
const billingPublic = parseFlag(process.env.BILLING_PUBLIC, 'BILLING_PUBLIC');
const parentMade = parseFlag(process.env.PARENT_MADE_CHILDREN, 'PARENT_MADE_CHILDREN');
// On in production unless SIGNUP_GUARD=0; off elsewhere (development, the tests) unless SIGNUP_GUARD=1.
const signupGuard = parseFlag(process.env.SIGNUP_GUARD, 'SIGNUP_GUARD', (process.env.NODE_ENV || 'development') === 'production');
/** Account kinds STORY_PICTURE_BOOKS may name (docs/story-builder.md "Picture books"). 'parent' is the family grown-up
 *  account (users.account_type 'grownup'); kids and students are never on the list. */
export const PICTURE_BOOK_KINDS = ['teacher', 'parent'];
/** STORY_PICTURE_BOOKS: a comma-separated list of account kinds (unset: 'teacher'; '0', 'off' or 'none': nobody). */
export function parsePictureBooks(v, name = 'STORY_PICTURE_BOOKS') {
  if (v === undefined || String(v).trim() === '') return { list: ['teacher'] };
  const s = String(v).trim().toLowerCase();
  if (['0', 'off', 'none', 'no', 'false'].includes(s)) return { list: [] };
  const words = s.split(',').map(x => x.trim()).filter(Boolean).map(x => (x === 'grownup' || x === 'grown-up' || x === 'parents' ? 'parent' : x === 'teachers' ? 'teacher' : x));
  const list = PICTURE_BOOK_KINDS.filter(k => words.includes(k));
  // The value isn't echoed (as parseFlag): only what it may be.
  return words.every(w => PICTURE_BOOK_KINDS.includes(w)) ? { list } : { list, error: `${name} must be teacher, parent or teacher,parent (or 0 for nobody)` };
}
const pictureBooks = parsePictureBooks(process.env.STORY_PICTURE_BOOKS);
const movedPermanently = parseFlag(process.env.MOVED_PERMANENTLY, 'MOVED_PERMANENTLY');
const builderWebSearch = parseFlag(process.env.BUILDER_WEB_SEARCH, 'BUILDER_WEB_SEARCH');
const sttLive = parseFlag(process.env.STT_LIVE, 'STT_LIVE', true);
const liveClassroom = parseFlag(process.env.LIVE_CLASSROOM, 'LIVE_CLASSROOM', true);
const micGames = parseFlag(process.env.MIC_GAMES, 'MIC_GAMES', true);
// Builder games that use BRB.loudness may listen too (services/mic-games.js). MIC_BUILDER=0: only the official ones.
const micBuilder = parseFlag(process.env.MIC_BUILDER, 'MIC_BUILDER', true);
const liveTeams = parseFlag(process.env.LIVE_TEAMS, 'LIVE_TEAMS', true);
const manipulatives = parseFlag(process.env.MANIPULATIVES, 'MANIPULATIVES', true);
const figures = parseFlag(process.env.FIGURES, 'FIGURES', true);
// Homeroom (docs/homeroom.md; services/homeroom.js): off until launch.
const homeroom = parseFlag(process.env.HOMEROOM, 'HOMEROOM');
// Grammar Lab (services/grammar-lab-access.js): off until launch, and the kill switch while it is on.
const grammarLab = parseFlag(process.env.GRAMMAR_LAB, 'GRAMMAR_LAB');
// Reading fluency (services/reading-fluency.js; docs/decisions.md "Reading fluency (2 Dec 2026)"): staging only, off by
// default. Off, the tool, its APIs, its entry points and everything the chat knows about it are gone.
const readingFluency = parseFlag(process.env.READING_FLUENCY, 'READING_FLUENCY');
// Hub windows (services/hub-windows.js; docs/decisions.md "Hub: windows (3 Dec 2026)"): off by default.
const hubWindows = parseFlag(process.env.HUB_WINDOWS, 'HUB_WINDOWS');
// A student shows their screen to the class (services/homeroom-share.js; docs/decisions.md "Hub: a student shows their
// screen to the class (3 Dec 2026)"): off by default.
const classShare = parseFlag(process.env.CLASS_SHARE, 'CLASS_SHARE');
// The focus on teaching tools (docs/decisions.md "Focus: teaching tools first"; services/game-focus.js): both off by default.
const arcade = parseFlag(process.env.ARCADE, 'ARCADE');
const coursesFlag = parseFlag(process.env.COURSES, 'COURSES');
const publicGames = parseFlag(process.env.PUBLIC_GAMES, 'PUBLIC_GAMES');
const companion = parseFlag(process.env.COMPANION, 'COMPANION', true);
const companionWebSearch = parseFlag(process.env.COMPANION_WEB_SEARCH, 'COMPANION_WEB_SEARCH', true);
// The Builder in the Oomba chat (docs/decisions.md "Builder in the chat (phase 2)"; services/companion-build.js): on by
// default; COMPANION_BUILD=0 brings back the hand-off card that opens the Builder.
const companionBuild = parseFlag(process.env.COMPANION_BUILD, 'COMPANION_BUILD', true);
// Manipulatives and Figures AI in the chat (docs/decisions.md "Manipulatives and Figures AI in the chat (29 Nov)";
// services/companion-tools.js): on by default; COMPANION_TOOLS=0 brings back makeBoard / makeWorksheet made by Oomba itself.
const companionTools = parseFlag(process.env.COMPANION_TOOLS, 'COMPANION_TOOLS', true);
const liveSaveSupport = parseFlag(process.env.LIVE_SAVE_SUPPORT, 'LIVE_SAVE_SUPPORT');
const liveHomework = parseFlag(process.env.LIVE_HOMEWORK, 'LIVE_HOMEWORK');
const liveCohost = parseFlag(process.env.LIVE_COHOST, 'LIVE_COHOST', true);
// CS Quest (docs/cs-quest.md): QUIZ_STEPS=0 hides quiz steps (exit tickets) on the student lesson page and their APIs.
const quizSteps = parseFlag(process.env.QUIZ_STEPS, 'QUIZ_STEPS', true);
/** Speech to text providers (server/services/stt.js). 'mock' answers fixed words, for tests only. */
export const STT_PROVIDERS = ['openai', 'elevenlabs', 'mock'];
const sttProvider = String(process.env.STT_PROVIDER || 'openai').trim().toLowerCase();
/** Text to speech providers (server/services/tts.js). 'mock' answers a silent MP3, for tests only. */
export const TTS_PROVIDERS = ['openai', 'mock'];
/** Every site locale TTS may speak (TTS_LOCALES narrows it; /admin/voices switches each one on inside that). */
export const TTS_ALL_LOCALES = ['en', 'en-GB', 'pt', 'fr', 'es', 'de', 'he', 'ja', 'ar', 'ru', 'it', 'zh-Hant', 'nl'];
const ttsEnabled = parseFlag(process.env.TTS_ENABLED, 'TTS_ENABLED');
const ttsBuiltGames = parseFlag(process.env.TTS_BUILT_GAMES, 'TTS_BUILT_GAMES', true);
const ttsProvider = String(process.env.TTS_PROVIDER || 'openai').trim().toLowerCase();
const ttsModel = String(process.env.TTS_MODEL || 'gpt-4o-mini-tts').trim();
/** TTS_LOCALES: a comma list of site locales (any case), default all of them. -> { list, error } */
export function parseTtsLocales(v) {
  if (v == null || !String(v).trim()) return { list: [...TTS_ALL_LOCALES], error: null };
  const out = [], bad = [];
  for (const raw of String(v).split(',').map(x => x.trim()).filter(Boolean)) {
    const code = TTS_ALL_LOCALES.find(c => c.toLowerCase() === raw.toLowerCase());
    if (code) { if (!out.includes(code)) out.push(code); } else bad.push(raw);
  }
  return { list: out, error: bad.length ? `TTS_LOCALES has unknown locales: ${bad.join(', ')} (use ${TTS_ALL_LOCALES.join(', ')})` : null };
}
const ttsLocales = parseTtsLocales(process.env.TTS_LOCALES);
const sessionSecret = process.env.SESSION_SECRET || '';
/** SQLite journal modes that keep data safe after a crash (MEMORY and OFF don't). */
export const JOURNAL_MODES = ['WAL', 'DELETE', 'TRUNCATE', 'PERSIST'];
const journalMode = (process.env.BRB_JOURNAL_MODE || 'WAL').toUpperCase();
/** DB_BACKEND: sqlite (default, production today) or pg (Postgres at DATABASE_URL; zero-downtime plan PR 3). */
export const DB_BACKENDS = ['sqlite', 'pg'];
const dbBackend = (process.env.DB_BACKEND || 'sqlite').trim().toLowerCase();
const databaseUrl = (process.env.DATABASE_URL || '').trim();

const GOOGLE_ID_RE = /^[0-9a-z-]+\.apps\.googleusercontent\.com$/i;
const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
const oidcBase = parsePublicUrl(process.env.GOOGLE_OIDC_BASE, 'GOOGLE_OIDC_BASE');
const stripe = parseStripe(process.env);
/**
 * GOOGLE_TOKEN_KEY: the key that encrypts Google Classroom refresh tokens at rest (AES-256-GCM, services/gclassroom.js).
 * 32 bytes as 64 hex characters or base64 (make one with: openssl rand -hex 32). Never echoed. -> { key: Buffer|null, error }
 */
export function parseTokenKey(v) {
  const s = String(v || '').trim();
  if (!s) return { key: null };
  let key = null;
  if (/^[0-9a-f]{64}$/i.test(s)) key = Buffer.from(s, 'hex');
  else if (/^[A-Za-z0-9+/_-]{43}=?$/.test(s)) { const b = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'); if (b.length === 32) key = b; }
  return key ? { key } : { key: null, error: 'GOOGLE_TOKEN_KEY must be 32 bytes as 64 hex characters or base64 (make one with: openssl rand -hex 32)' };
}
// Google Classroom sync (docs/google-classroom.md): on only with Sign in with Google and GOOGLE_CLASSROOM=1.
const googleClassroom = parseFlag(process.env.GOOGLE_CLASSROOM, 'GOOGLE_CLASSROOM');
const tokenKey = parseTokenKey(process.env.GOOGLE_TOKEN_KEY);
const classroomBase = parsePublicUrl(process.env.CLASSROOM_API_BASE, 'CLASSROOM_API_BASE');
/**
 * GOOGLE_CLASSROOM_SCOPES: what Connect asks Google for. 'full' (the default): the two read scopes and the four write
 * scopes in one consent; 'read': the read scopes only, posting asked for later with "Allow Oomba Academy to post to
 * Classroom". -> { value: 'full' | 'read', error }
 */
export function parseClassroomScopes(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return { value: 'full' };
  return ['full', 'read'].includes(s) ? { value: s } : { value: 'full', error: 'GOOGLE_CLASSROOM_SCOPES must be full or read' };
}
const classroomScopes = parseClassroomScopes(process.env.GOOGLE_CLASSROOM_SCOPES);
/** The default sender of Oomba's emails (server/services/email.js) and where replies go. */
export const EMAIL_FROM_DEFAULT = 'Greg at Oomba Academy <greg@oomba.ai>';
export const EMAIL_REPLY_TO_DEFAULT = 'Greg@oomba.ai';
/**
 * Email settings (server/services/email.js; docs/decisions.md "Trial emails"). Nothing is sent unless RESEND_API_KEY is
 * set and EMAIL_ENABLED is not 0; trial nudges (marketing) also need EMAIL_POSTAL_ADDRESS (CAN-SPAM), which has no
 * default. The key is never echoed. -> { apiKey, from, replyTo, postalAddress, enabled, errors }
 */
export function parseEmail(env = process.env) {
  const errors = [];
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  const enabled = parseFlag(env.EMAIL_ENABLED, 'EMAIL_ENABLED', true);
  if (enabled.error) errors.push(enabled.error);
  if (apiKey && !/^re_[A-Za-z0-9_]+$/.test(apiKey)) errors.push('RESEND_API_KEY must look like re_…');
  const from = String(env.EMAIL_FROM || '').trim() || EMAIL_FROM_DEFAULT;
  const replyTo = String(env.EMAIL_REPLY_TO || '').trim() || EMAIL_REPLY_TO_DEFAULT;
  const addr = /^(?:[^<>@\s]+ )*<?[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>?$/;
  if (!addr.test(from)) errors.push('EMAIL_FROM must look like Name <name@example.com> or name@example.com');
  if (!addr.test(replyTo)) errors.push('EMAIL_REPLY_TO must be an email address');
  // One line in the footer: line breaks become " · ", and it is clipped (it is printed as text, never as HTML).
  const postalAddress = String(env.EMAIL_POSTAL_ADDRESS || '').replace(/\s*[\r\n]+\s*/g, ' · ').trim().slice(0, 200);
  // Admin alerts (services/admin-alerts.js): ADMIN_ALERTS=0 stops them all; ADMIN_ALERTS_TO adds addresses (comma list)
  // besides the platform admins' own. A bad entry is dropped and named by position only.
  const alerts = parseFlag(env.ADMIN_ALERTS, 'ADMIN_ALERTS', true);
  if (alerts.error) errors.push(alerts.error);
  const alertsTo = [];
  String(env.ADMIN_ALERTS_TO || '').split(',').map(x => x.trim()).filter(Boolean).forEach((x, i) => {
    if (/^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[A-Za-z]{2,}$/.test(x) && x.length <= 254) { if (!alertsTo.some(y => y.toLowerCase() === x.toLowerCase())) alertsTo.push(x); } else errors.push(`ADMIN_ALERTS_TO entry ${i + 1} is not an email address`);
  });
  return { apiKey, from, replyTo, postalAddress, enabled: enabled.on, adminAlerts: alerts.on, adminAlertsTo: alertsTo.slice(0, 10), errors };
}
const email = parseEmail(process.env);

export const config = {
  port: num(process.env.PORT, 3000),
  // KIT_PREVIEW=1: the Oomba Kit preview (/kit) for everyone, not only admins (docs/kit.md).
  kitPreview: process.env.KIT_PREVIEW === '1',
  // STAGING=1: a staging copy of the site (docs/smoke-test.md). Every response says X-Robots-Tag: noindex, nofollow and
  // robots.txt disallows everything, so search engines never index it (server/app.js, routes/seo.js).
  staging: process.env.STAGING === '1',
  env: process.env.NODE_ENV || 'development',
  dataDir: process.env.BRB_DATA_DIR || path.resolve(process.cwd(), 'data'),
  db: process.env.BRB_DB || (process.env.NODE_TEST_CONTEXT && !process.env.BRB_DATA_DIR ? ':memory:' : ''), // default <dataDir>/brb.db
  // (':memory:' for tests. A `node --test` file that names neither a database nor a data folder gets one too, never the
  // shared data/brb.db: two such files running at once migrated it together, SQLITE_BUSY. docs/decisions.md "CI on main
  // finishes (5 Dec 2026)".)
  // DB_BACKEND=pg runs on Postgres at DATABASE_URL (server/db/pg.js); with BRB_DB=:memory: (the tests) each process
  // gets a fresh database of its own there (server/db/pg-scratch.js). Never printed: the URL holds a password.
  dbBackend,
  databaseUrl,
  sessionSecret,
  // REQUIRE_SESSION_SECRET=1: refuse to start without SESSION_SECRET (instead of falling back to one stored in the DB).
  requireSessionSecret: requireSecret.on,
  // The site's public address, for login cards and same-origin checks behind a proxy that rewrites Host.
  publicUrl: publicUrl.url,
  // The domain move (server/domain.js): with PUBLIC_URL set, page loads on these old names go to the same page on
  // PUBLIC_URL, signed in. Render's own name (RENDER_EXTERNAL_HOSTNAME), PUBLIC_URL's www. twin and REDIRECT_HOSTS.
  renderHost: HOST_RE.test(renderHost) ? renderHost : '',
  redirectHosts: redirectHosts.hosts,
  // Sign in with Google (server/oidc.js): on only when both are set, and in production also PUBLIC_URL.
  googleClientId,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleOidcBase: oidcBase.url, // tests only: a local fake Google (tests/support/fake-google.js)
  // Google Classroom sync (services/gclassroom.js): GOOGLE_CLASSROOM=1, plus GOOGLE_TOKEN_KEY to store teachers' tokens.
  googleClassroom: googleClassroom.on,
  // 'full': Connect asks for reading and posting at once; 'read': reading only, posting with a second "Allow" step.
  googleClassroomScopes: classroomScopes.value,
  googleTokenKey: tokenKey.key, // a Buffer; never logged or shown
  classroomApiBase: classroomBase.url || 'https://classroom.googleapis.com', // tests: tests/support/fake-classroom.js
  // Startup refuses a malformed setting instead of silently ignoring it (server/index.js).
  configErrors: [
    googleClientId && !GOOGLE_ID_RE.test(googleClientId) && 'GOOGLE_CLIENT_ID must look like 1234-abc.apps.googleusercontent.com',
    oidcBase.error, oidcBase.url && (process.env.NODE_ENV || 'development') === 'production' && "GOOGLE_OIDC_BASE is for tests and can't be used in production",
    googleClassroom.error, tokenKey.error, classroomBase.error, classroomScopes.error,
    classroomBase.url && classroomBase.url !== 'https://classroom.googleapis.com' && (process.env.NODE_ENV || 'development') === 'production' && "CLASSROOM_API_BASE is for tests and can't be used in production",
    ...stripe.errors,
    ...email.errors,
    publicUrl.error, movedTo.error, redirectHosts.error, requireSecret.error, maintenance.error, movedPermanently.error, parentMade.error, signupGuard.error, pictureBooks.error, sttLive.error, liveClassroom.error,
    liveTeams.error, liveSaveSupport.error, liveHomework.error, liveCohost.error, quizSteps.error, micGames.error, micBuilder.error,
    builderWebSearch.error, manipulatives.error, figures.error, homeroom.error, readingFluency.error, hubWindows.error, classShare.error, arcade.error, coursesFlag.error, publicGames.error, companion.error, companionWebSearch.error, companionBuild.error, companionTools.error,
    !STT_PROVIDERS.includes(sttProvider) && `STT_PROVIDER must be one of ${STT_PROVIDERS.filter(p => p !== 'mock').join(', ')}`,
    sttProvider === 'mock' && (process.env.NODE_ENV || 'development') === 'production' && "STT_PROVIDER=mock is for tests and can't be used in production",
    ttsEnabled.error, ttsBuiltGames.error, ttsLocales.error,
    !TTS_PROVIDERS.includes(ttsProvider) && `TTS_PROVIDER must be one of ${TTS_PROVIDERS.filter(p => p !== 'mock').join(', ')}`,
    ttsProvider === 'mock' && (process.env.NODE_ENV || 'development') === 'production' && "TTS_PROVIDER=mock is for tests and can't be used in production",
    !/^[A-Za-z0-9._-]{1,60}$/.test(ttsModel) && 'TTS_MODEL must be a model name like gpt-4o-mini-tts, tts-1 or tts-1-hd',
    !JOURNAL_MODES.includes(journalMode) && `BRB_JOURNAL_MODE must be one of ${JOURNAL_MODES.join(', ')}`,
    !DB_BACKENDS.includes(dbBackend) && `DB_BACKEND must be one of ${DB_BACKENDS.join(', ')}`,
    dbBackend === 'pg' && !databaseUrl && 'DB_BACKEND=pg needs DATABASE_URL',
    requireSecret.on && sessionSecret && sessionSecret.length < MIN_SECRET_LENGTH
      && `SESSION_SECRET is shorter than ${MIN_SECRET_LENGTH} characters, which REQUIRE_SESSION_SECRET=1 refuses (make one with: openssl rand -hex 32)`,
  ].filter(Boolean),
  // SQLite journal mode: WAL on a local disk (default); DELETE on a network file system (NFS, SMB).
  journalMode,
  // Graceful shutdown: how long in-flight requests and Builder turns get to finish after SIGTERM.
  shutdownGraceMs: num(process.env.SHUTDOWN_GRACE_SECONDS, 25) * 1000,
  // Idle keep-alive connections stay open longer than a load balancer's idle timeout (AWS ALB: 60 s).
  keepAliveTimeoutMs: num(process.env.KEEPALIVE_TIMEOUT_SECONDS, 65) * 1000,
  // Moving day: MAINTENANCE_MODE=1 shows a "back soon" page; MOVED_TO_URL redirects every page to the new address
  // (302 / 307; MOVED_PERMANENTLY=1 makes it 301 / 308 once the new site is known to work).
  maintenance: maintenance.on,
  movedTo: movedTo.url,
  movedPermanently: movedPermanently.on,
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  builderModel: process.env.BUILDER_MODEL || 'claude-sonnet-5-5',
  builderProModel: process.env.BUILDER_PRO_MODEL || 'claude-opus-5-5',
  builderDailyTurns: num(process.env.BUILDER_DAILY_TURNS, 60),
  // Hub: PowerPoint slides open (services/office-pdf.js): a dropped deck becomes a PDF here with LibreOffice. On when
  // LibreOffice is installed (the Docker image has it); SLIDES_TO_PDF=0 turns it off (the Hub then asks for a PDF).
  slidesToPdf: parseFlag(process.env.SLIDES_TO_PDF, 'SLIDES_TO_PDF', true).on,
  // Story Builder (docs/story-builder.md): STORY_BUILDER=1 opens /stories (off by default: it needs a story worker,
  // scripts/story-worker.js, running beside the site). STORY_DAILY_LIMIT: new stories a day per kid account (grown-ups
  // and staff get twice as many); STORY_QUEUE_MAX: stories waiting site-wide before new ones are turned away.
  storyBuilder: parseFlag(process.env.STORY_BUILDER, 'STORY_BUILDER').on,
  // TEACH_LOOP_CARD=1 shows the "Your teaching loop" card on the Classroom home and a class's Lessons tab (off by
  // default since 25 Nov 2026: the owner found it not helpful; /teach/loop stays reachable).
  teachLoopCard: parseFlag(process.env.TEACH_LOOP_CARD, 'TEACH_LOOP_CARD').on,
  // STORY_PICTURE_BOOKS (docs/story-builder.md "Picture books"): who the Story Builder's start offers "Illustrated picture
  // book" and "Choose-your-own-adventure picture book" (a hand-off to the book maker, docs/storybook-builder.md).
  // 'teacher' (the default: school staff and the platform admin), 'teacher,parent' (family grown-ups too, who then may
  // use the book maker without classes to share with), or '0' (nobody: Video story only). Kids and students never.
  storyPictureBooks: pictureBooks.list,
  storyDailyLimit: Math.max(0, Math.floor(num(process.env.STORY_DAILY_LIMIT, 2))),
  storyQueueMax: Math.max(1, Math.floor(num(process.env.STORY_QUEUE_MAX, 20))),
  // Quick story changes (new words, voice or music: no new pictures) a day per person; grown-ups and staff get twice as many.
  storyRemakeLimit: Math.max(0, Math.floor(num(process.env.STORY_REMAKE_LIMIT, 4))),
  // STORY_WORKER: 'inline' (the default) runs the story worker loop inside the site's process when STORY_BUILDER=1;
  // 'external' leaves it to scripts/story-worker.js. With STORY_RENDERER=remote the loop is light (the render runs on
  // the story renderer service, services/story-renderer/).
  storyWorker: process.env.STORY_WORKER === 'external' ? 'external' : 'inline',
  // BUILDER_WEB_SEARCH=1: the Builder may look facts up on the web (server/builder/search.js: blocked sites, a cap per
  // build, screening, an admin log). Off when unset. The Anthropic Console's own web search setting is a second switch.
  builderWebSearch: builderWebSearch.on,
  // Speech to text in the Studio chat (server/services/stt.js): on only when STT_API_KEY is set (the owner sets it in
  // the host's dashboard, never in a file). Audio is kept in memory only and dropped after the words come back.
  sttProvider: STT_PROVIDERS.includes(sttProvider) ? sttProvider : '',
  sttApiKey: process.env.STT_API_KEY || '',
  sttModel: process.env.STT_MODEL || '',
  // Live speech to text (server/services/stt-live.js): words show while the kid speaks, over a WebSocket relay to the
  // provider's realtime API. On whenever speech to text is on; STT_LIVE=0 turns only the live mode off (the page then
  // records and uploads as before). STT_REALTIME_MODEL overrides the live model (stt.js has the defaults).
  sttLive: sttLive.on,
  // Loudness on the play page of Remi's Quiet Meadow (server/services/mic-games.js): the page measures how loud the room
  // is and passes the game a number; audio is never recorded or sent. MIC_GAMES=0 switches it off site-wide (the game
  // then offers its demo without a mic).
  micGames: micGames.on,
  micBuilder: micBuilder.on,
  sttRealtimeModel: process.env.STT_REALTIME_MODEL || '',
  // Oomba Live (docs/decisions.md "Oomba Live"; server/services/classlive-*.js): live class games with join codes.
  // LIVE_CLASSROOM=0 turns it off (live pages and the live socket answer 404, entry buttons hide; the class-code /join
  // keeps working). Players per session (2-100; grown-ups' open rooms at most 30), open sessions and connected seats
  // site-wide, and a session's longest life in hours (its join code dies with it).
  liveClassroom: liveClassroom.on,
  // Virtual math manipulatives (docs/decisions.md "Virtual math manipulatives"; services/manipulatives.js), hidden while
  // it is tested: /manipulatives answers only the platform admin and the usernames in MANIPULATIVES_USERS (comma
  // separated, school staff only), plus the students of a class one of them is running a session for. Everyone else
  // gets the normal 404. MANIPULATIVES=0 turns it off for everyone.
  manipulatives: manipulatives.on,
  // Mistake Hunt's AI tools (docs/decisions.md "Mistake Hunt, Phase 2"; services/proof-ai.js): how many AI requests
  // (Power with AI passages and Check my passage together) a teacher without the Teacher plan may make a day. Teacher
  // plan holders have no daily cap (the site's AI budget still applies).
  proofAiFreePerDay: Math.max(0, Math.floor(+(process.env.PROOF_AI_FREE_PER_DAY ?? 3)) || 0),
  // The book maker in the Story Library (docs/storybook-builder.md; services/storybook.js): Oomba turns a teacher may
  // send a UTC day (a first draft and every change asked for in its chat count one each), counted in the database so a
  // restart never resets it. Teachers without the Teacher plan get the first number, Teacher plan holders, testers and
  // the platform admin the second. 0 turns the AI off for that group (the book editor still works by hand).
  storybookFreePerDay: Math.max(0, Math.floor(+(process.env.STORYBOOK_FREE_PER_DAY ?? 10)) || 0),
  storybookPlanPerDay: Math.max(0, Math.floor(+(process.env.STORYBOOK_PLAN_PER_DAY ?? 60)) || 0),
  // The book maker's picture model (docs/storybook-builder.md "Pictures"; services/storybook-gemini.js): Google's Gemini
  // API draws each book's character sheets and page pictures in one picture-book style. Off (the art-pack drawings) until
  // GEMINI_API_KEY is set. STORYBOOK_IMAGE_MODEL: the Gemini image model id. Pictures a teacher may have drawn a UTC day
  // (character sheets and Redraws count), counted in the database: STORYBOOK_PICTURES_PLAN_PER_DAY for Teacher plan
  // holders, testers and the platform admin, STORYBOOK_PICTURES_FREE_PER_DAY for other teachers. STORYBOOK_DRAW_AT_ONCE:
  // how many pictures are drawn at the same time, site-wide.
  geminiKey: process.env.GEMINI_API_KEY || '',
  storybookImageModel: String(process.env.STORYBOOK_IMAGE_MODEL || 'gemini-3.1-flash-image').trim(),
  storybookPicturesFreePerDay: Math.max(0, Math.floor(+(process.env.STORYBOOK_PICTURES_FREE_PER_DAY ?? 10)) || 0),
  storybookPicturesPlanPerDay: Math.max(0, Math.floor(+(process.env.STORYBOOK_PICTURES_PLAN_PER_DAY ?? 40)) || 0),
  storybookDrawAtOnce: Math.min(8, Math.max(1, Math.floor(+(process.env.STORYBOOK_DRAW_AT_ONCE ?? 2)) || 2)),
  manipulativesUsers: String(process.env.MANIPULATIVES_USERS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean),
  // Homeroom, the teacher's board for running a class (docs/homeroom.md; services/homeroom.js), behind HOMEROOM until
  // launch (off by default). With it on, a class's Homeroom tab answers the platform admin and the class's own teachers
  // whose username is in HOMEROOM_USERS (comma separated, like MANIPULATIVES_USERS; '*' lets every teacher in) and who
  // have the Teacher plan. Everyone else sees today's class page and gets the normal 404 at /class/:id/homeroom.
  homeroom: homeroom.on,
  homeroomUsers: String(process.env.HOMEROOM_USERS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean),
  // Grammar Lab, the grammar and writing course (services/grammar-lab-access.js; seed-lessons/grammar-lab), behind
  // GRAMMAR_LAB until launch (off by default). Off, every Grammar Lab page, API and read-aloud answers the normal 404 for
  // everyone, the platform admin included: it is the kill switch. On, it opens for the platform admin and the accounts
  // whose username is in GRAMMAR_LAB_USERS (comma separated, like HOMEROOM_USERS; '*' opens it to every visitor,
  // guests included). It needs nothing from COURSES: the COURSES gate in app.js lets Grammar Lab through for them.
  grammarLab: grammarLab.on,
  // READING_FLUENCY=1 (off by default; the owner: staging only, never the live site): the oral reading fluency tool for
  // school staff (services/reading-fluency.js). Off, every page and API of it answers the normal 404, no page links to
  // it, and the Oomba chat never mentions it. Its migration (0161) runs either way and changes nothing anyone sees.
  readingFluency: readingFluency.on,
  // HUB_WINDOWS=1 (off by default; docs/plans/hub-teacher-area.md): the Hub's movable windows for a class's teachers
  // (services/hub-windows.js). HUB_WINDOWS_USERS (comma separated usernames, like HOMEROOM_USERS) narrows it to those
  // teachers while it is tried out; empty or '*' is every teacher. Off, the Hub is exactly as before.
  hubWindows: hubWindows.on,
  // CLASS_SHARE=1 (off by default): a class's teacher or aide asks a student, from look on the Hub, to show their screen
  // on the class screen; it shows only after the student taps Share (services/homeroom-share.js). Off, nothing changes.
  classShare: classShare.on,
  hubWindowsUsers: String(process.env.HUB_WINDOWS_USERS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean),
  grammarLabUsers: String(process.env.GRAMMAR_LAB_USERS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean),
  // Homeroom's first-run guide for teachers and the intro card on a student's first desk (docs/decisions.md "Homeroom:
  // onboarding, Needs a look, Oomba follow-ups"): on unless HOMEROOM_ONBOARDING=0 (the unit tests' setup turns it off so
  // the older browser tests see the board and the desk as they were; the onboarding tests turn it on).
  homeroomOnboarding: process.env.HOMEROOM_ONBOARDING !== '0',
  // Figures, the standalone product (docs/decisions.md "Figures opens to all teachers"; services/figures.js): /figures
  // answers the platform admin and every school staff member; everyone else gets the normal 404. FIGURES=0 is the kill
  // switch: it hides Figures (and its "Teaching tools" menu entry) from everyone, the platform admin included.
  figures: figures.on,
  // The focus on teaching tools (owner, 24 Nov 2026; docs/decisions.md "Focus: teaching tools first"; services/game-focus.js).
  // ARCADE=1 brings back the arcade: the official games in HIDDEN_GAMES on Play, Learn, search and the sitemap, and the
  // Arcade game kind on the Builder's "What are you making?" screen. Off (the default), those games are left out of every
  // list and their pages say "not available right now", except for a class that has one assigned (and the platform admin).
  // HIDDEN_GAMES (comma separated slugs) replaces the default list in services/game-focus.js. COURSES=1 brings back the
  // ready-made courses (CS Quest, Number Quest, Cyber Defenders); off, their pages answer the normal 404 except for the
  // people of a class that has a course lesson assigned (and the platform admin). Nothing is deleted either way.
  arcade: arcade.on,
  courses: coursesFlag.on,
  // No public games (owner, 24 Nov 2026; docs/decisions.md "No public games: share with connections and classes";
  // services/games.js openToAll). Off (the default): players share a game with their connections and classes only (no
  // "Everyone" or "My school" option, and publish() refuses 'public' and 'school'); a player's game that was public or
  // shared with the school before reaches its maker's
  // connections and classes only, and no list shows it to anyone else. Official games are open to everyone either way.
  // PUBLIC_GAMES=1 brings back public games as they were. Nothing in the database changes either way.
  publicGames: publicGames.on,
  // Official games taken off the site for good (services/game-focus.js REMOVED_GAMES: Tug of Math and Question Battle,
  // with their Live modes). REMOVED_GAMES (comma separated) replaces the list; REMOVED_GAMES=none brings them all back.
  removedGames: process.env.REMOVED_GAMES === undefined ? null : String(process.env.REMOVED_GAMES).split(',').map(x => x.trim().toLowerCase()).filter(x => x && x !== 'none'),
  hiddenGames: process.env.HIDDEN_GAMES ? String(process.env.HIDDEN_GAMES).split(',').map(x => x.trim().toLowerCase()).filter(Boolean) : null,
  // Oomba, the teaching companion (docs/decisions.md "Oomba teaching companion"; services/companion.js): the bubble on
  // teacher pages for Teacher plan staff (services/teacher-tools.js toolAccess). COMPANION=0 hides it from everyone.
  // COMPANION_WEB_SEARCH=0 turns its web search off for everyone (a school can turn it off for its own staff).
  // COMPANION_MODEL: the model it answers with (defaults to BUILDER_MODEL); COMPANION_SCREEN_MODEL: the model that
  // checks uploaded pictures (defaults to BUILDER_SCREEN_MODEL, then COMPANION_MODEL). No model names in the code.
  companion: companion.on,
  companionWebSearch: companionWebSearch.on,
  companionBuild: companionBuild.on,
  companionTools: companionTools.on,
  companionModel: process.env.COMPANION_MODEL || '',
  companionScreenModel: process.env.COMPANION_SCREEN_MODEL || process.env.BUILDER_SCREEN_MODEL || '',
  // Oomba's background jobs (services/oomba-jobs.js): how many run at once for one teacher and in all; the rest wait.
  oombaJobsPerTeacher: Math.min(10, Math.max(1, Math.floor(num(process.env.OOMBA_JOBS_PER_TEACHER, 3)))),
  oombaJobsMax: Math.min(50, Math.max(1, Math.floor(num(process.env.OOMBA_JOBS_MAX, 6)))),
  liveMaxPlayers: Math.min(100, Math.max(2, Math.floor(num(process.env.LIVE_MAX_PLAYERS, 60)))),
  liveMaxSessions: Math.max(1, Math.floor(num(process.env.LIVE_MAX_SESSIONS, 60))),
  liveMaxSeats: Math.max(2, Math.floor(num(process.env.LIVE_MAX_SEATS, 2000))),
  liveHours: Math.min(3, Math.max(0.1, num(process.env.LIVE_HOURS, 3))),   // never more than 3 hours (docs/legal-review.md item 41)
  // Oomba Live part 3 (docs/decisions.md "Oomba Live, part 3"): LIVE_TEAMS=0 hides team mode (the server ignores team
  // messages). LIVE_SAVE_SUPPORT=1 lets class teachers save a student's support (extra time, read aloud, simple view)
  // for their class: off until docs/legal-review.md item 42 is signed off (support in one session works either way).
  // LIVE_HOMEWORK=1 lets teachers assign a question set as a self-paced lesson step (kind 'quiz').
  liveTeams: liveTeams.on,
  liveSaveSupport: liveSaveSupport.on,
  liveHomework: liveHomework.on,
  // CS Quest (docs/cs-quest.md). QUIZ_STEPS (default on) gates quiz steps on the student lesson page and the student quiz
  // APIs under /api/progress/:cl/:step/quiz; LIVE_HOMEWORK only gates "Set as homework" from a live results page (and,
  // until they move to QUIZ_STEPS, the older /api/lessons/:cl/steps/:step/quiz routes in routes/live.js).
  // CS_QUEST_BUILD_TEAMS_PER_PERIOD (1-60, default 8): how many capstone teams the plan page says can build this period
  // (services/builder-status.js builderStatus()).
  quizSteps: quizSteps.on,
  csQuestBuildTeamsPerPeriod: Math.min(60, Math.max(1, Math.floor(num(process.env.CS_QUEST_BUILD_TEAMS_PER_PERIOD, 8)) || 8)),
  // Oomba Live part 4 (docs/decisions.md "Oomba Live, part 4"): co-hosts. LIVE_COHOST=0 hides every co-host button and
  // the co-host APIs answer 404 (deleting logged data still works). LIVE_HANDOFF_SECS (3-600, default 120): how long the
  // host may be gone before the longest-standing co-host takes over.
  liveCohost: liveCohost.on,
  liveHandoffSecs: Math.min(600, Math.max(3, Math.floor(num(process.env.LIVE_HANDOFF_SECS, 120)))),
  // AI voices (text to speech; server/services/tts.js, docs/decisions.md "AI voices"): official games, lessons and Oomba
  // Live read site-, game- and teacher-written text aloud with a hosted voice. OFF unless TTS_ENABLED=1 AND a key is set:
  // TTS_API_KEY, or STT_API_KEY when both TTS_PROVIDER and STT_PROVIDER are openai (the owner sets keys in the host's
  // dashboard, never in a file). Even then each language stays off until the admin switches it on at /admin/voices.
  ttsEnabled: ttsEnabled.on,
  // Games made in the Builder get the AI voice too (the owner's decision of 2026-11-13; server/services/tts-built.js),
  // for the fixed lines of a published version that passed the safety scanner only. TTS_BUILT_GAMES=0 puts them back
  // on the device's voice (official games and games the admin switched on are not affected).
  ttsBuiltGames: ttsBuiltGames.on,
  ttsProvider: TTS_PROVIDERS.includes(ttsProvider) ? ttsProvider : '',
  ttsApiKey: process.env.TTS_API_KEY || '',
  ttsModel,
  ttsLocales: ttsLocales.list,
  ttsMaxChars: Math.min(4000, Math.max(50, Math.floor(num(process.env.TTS_MAX_CHARS, 600)))),
  ttsCacheMb: Math.max(16, num(process.env.TTS_CACHE_MB, 512)),
  // TTS_DAILY_CHARS: new characters a day, site-wide. Unset: derived from the AI budget (server/services/tts-usage.js
  // dailyCap: about 20% of AI_DAILY_BUDGET_USD at TTS_USD_PER_1K_CHARS), so voices can never eat the whole free pool.
  ttsDailyChars: process.env.TTS_DAILY_CHARS ? Math.max(1000, Math.floor(num(process.env.TTS_DAILY_CHARS, 1000))) : null,
  // New characters a day for one person (a signed-in account, or a seat in Oomba Live) and for one network address.
  ttsUserDailyChars: Math.max(200, Math.floor(num(process.env.TTS_USER_DAILY_CHARS, 5000))),
  ttsIpDailyChars: Math.max(1000, Math.floor(num(process.env.TTS_IP_DAILY_CHARS, 30000))),
  ttsPerMinute: Math.max(1, Math.floor(num(process.env.TTS_PER_MINUTE, 20))),
  ttsUsdPer1kChars: Math.max(0, num(process.env.TTS_USD_PER_1K_CHARS, 0.015)),
  ttsTimeoutMs: Math.min(60000, Math.max(2000, num(process.env.TTS_TIMEOUT_MS, 15000))),
  sttMaxSeconds: Math.min(120, Math.max(5, num(process.env.STT_MAX_SECONDS, 60))),
  sttMaxBytes: Math.min(10_000_000, Math.max(100_000, num(process.env.STT_MAX_BYTES, 1_500_000))),
  sttPerMinute: Math.max(1, num(process.env.STT_PER_MINUTE, 8)),
  sttDailyClips: Math.max(1, num(process.env.STT_DAILY_CLIPS, 60)),
  // Site-wide minutes of speech to text a UTC day (all builders together), and its price for the AI spending caps.
  sttDailyMinutes: Math.max(1, num(process.env.STT_DAILY_MINUTES, 300)),
  sttUsdPerMinute: Math.max(0, num(process.env.STT_USD_PER_MINUTE, 0.007)),
  // Turns one "Pro quality" message uses (server/builder/usage.js). 1 = the same as a normal message (today); paid
  // plans set 2 (docs/decisions.md "Paid plans", D5). Whole numbers from 1 to 10.
  proTurnWeight: Math.min(10, Math.max(1, Math.floor(num(process.env.PRO_TURN_WEIGHT, 1)) || 1)),
  builderMaxTokens: num(process.env.BUILDER_MAX_TOKENS, 64000),   // the models think first: room for thinking plus a whole game
  // Hard cap on one Builder build attempt (server/builder/runner.js): it is stopped after this long, whoever watches.
  builderTurnMaxMs: Math.max(1, num(process.env.BUILDER_TURN_MAX_SECONDS, 1200)) * 1000,
  // The same cap for trusted makers (the platform admin, school staff and class teachers, builder/usage.js
  // trustedMaker): their builds always use the Pro model and get more model calls, so they get longer.
  // Every signed-in maker builds like a teacher (the owner's rule, November 2026): the Pro model, the longer cap, more
  // model calls and playtest fix rounds (builder/usage.js trustedMaker). Guests are not included. Set 0 to go back to
  // teachers and staff only (to save AI spend).
  builderFullForAll: !/^(0|false|no|off)$/i.test(String(process.env.BUILDER_FULL_FOR_ALL ?? '1').trim()),
  builderStaffTurnMaxMs: Math.max(1, num(process.env.BUILDER_STAFF_TURN_MAX_SECONDS, 2400)) * 1000,
  // AI spending cap in US dollars (see server/services/ai-budget.js). Calls stop once either is reached.
  aiDailyBudgetUsd: posNum(process.env.AI_DAILY_BUDGET_USD, 5),
  aiMonthlyBudgetUsd: posNum(process.env.AI_MONTHLY_BUDGET_USD, 150),
  // Headless Chromium for game screenshots (cover pictures, Builder playtests). On in production; BRB_SNAPSHOTS=1/0 forces it.
  snapshots: process.env.BRB_SNAPSHOTS ? process.env.BRB_SNAPSHOTS === '1' : (process.env.NODE_ENV || 'development') === 'production',
  // BRB_SNAPSHOTS=0 turns screenshots off even when SNAPSHOT_URL names a worker.
  snapshotsOff: process.env.BRB_SNAPSHOTS === '0',
  chromiumPath: process.env.BRB_CHROMIUM || '',
  // Remote screenshot worker. When SNAPSHOT_URL is set, the app sends every screenshot/playtest job to
  // that worker over HTTP instead of launching Chromium itself, so the browser can run in a separate
  // container with no database or secrets. SHOTS_TOKEN is the shared bearer secret. Unset = local Chromium.
  snapshotUrl: (process.env.SNAPSHOT_URL || '').replace(/\/+$/, ''),
  shotsToken: process.env.SHOTS_TOKEN || '',
  shotsPort: num(process.env.SHOTS_PORT, 4900),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  chatDailyLimit: num(process.env.CHAT_DAILY_LIMIT, 300),
  reportsToHide: num(process.env.REPORTS_TO_HIDE, 3),
  // Where grown-ups write to us (deletion, export, a lost password): shown on /parents and in the footer when set.
  contactEmail: process.env.CONTACT_EMAIL || '',
  // Schools to create at start-up, each with an existing account as its school admin (scripts/seed.js seedSchools):
  // JSON like [{"name":"Oak Hill Primary","admin":"MsSmith"}]. Safe to leave set: already-done steps are skipped.
  bootstrapSchools: process.env.BOOTSTRAP_SCHOOLS || '',
  posthogKey: process.env.POSTHOG_KEY || '',
  posthogHost: process.env.POSTHOG_HOST || 'https://us.i.posthog.com',
  logRequests: process.env.LOG_REQUESTS !== '0',
  // Paid plans (server/services/stripe.js, server/services/billing.js; docs/decisions.md "Paid plans"). Off unless the
  // key and the webhook secret are both set: no billing route answers and the site works as before.
  stripeApiKey: stripe.apiKey,
  stripeWebhookSecret: stripe.webhookSecret,
  stripeWebhookSecretOld: stripe.webhookSecretOld,   // the previous secret, during a rotation or an endpoint change
  stripeApiVersion: stripe.apiVersion,
  stripeApiBase: stripe.apiBase,                     // tests only: a local fake Stripe (tests/support/fake-stripe.js)
  stripeTax: stripe.tax,
  stripeLiveOk: stripe.liveOk,                       // STRIPE_LIVE_OK=1: a live key may start the server (the going-live checklist is done)
  stripePmcFamily: stripe.pmcFamily,                 // pmc_…: family Checkout's payment method configuration (required to sell family plans)
  stripePmcSchool: stripe.pmcSchool,                 // pmc_…: school Checkout's payment method configuration (optional)
  // TERMS_PUBLISHED=1 once /terms is on the site: family Checkout then asks the buyer to agree to it (Stripe's own
  // checkbox, which also needs the Terms URL in the Stripe Dashboard's public details) and /family links to it.
  termsPublished: stripe.termsPublished,
  stripeWarnings: stripe.warnings,                   // logged at start-up (server/index.js)
  // Days a card plan stays on while Stripe retries a failed payment; days after an invoice's due date for schools.
  billingGraceDays: Math.max(0, num(process.env.BILLING_GRACE_DAYS, 7)),
  schoolInvoiceGraceDays: Math.max(0, num(process.env.SCHOOL_INVOICE_GRACE_DAYS, 30)),
  // Families (server/services/family.js): children one grown-up can link, and the extra Builder messages a family plan
  // adds each month (shown on /plans; counted from chunk 4 on).
  // Paid-plan pages (grown-up accounts, family links, later checkout) for everyone: off until the owner opens them.
  // Before that, only a browser holding the preview cookie sees them (BILLING_PREVIEW_TOKEN, 24+ characters; visit
  // any page with ?bpreview=<token> once). Billing itself (webhooks, sync) runs either way when the Stripe keys are set.
  billingPublic: billingPublic.on,
  // Parent-made child accounts (services/family.js madeOn; docs/decisions.md "Parent-made child accounts"): a grown-up
  // makes their child's own account. Off by default; it also needs families on. Turning it on in production waits for
  // the owner's sign-off on docs/legal-review.md item 30 (start-up warns while it is on in production).
  parentMadeChildren: parentMade.on,
  // The sign-up forms' bot checks (services/signup-guard.js; docs/decisions.md "Sign-up: bot checks (4 Dec 2026)"):
  // on in production unless SIGNUP_GUARD=0, elsewhere only with SIGNUP_GUARD=1.
  signupGuard: signupGuard.on,
  billingPreviewToken: (process.env.BILLING_PREVIEW_TOKEN || '').length >= 24 ? process.env.BILLING_PREVIEW_TOKEN : '',
  familyMaxChildren: Math.max(1, num(process.env.FAMILY_MAX_CHILDREN, 4)),
  familyExtraMessages: Math.max(0, num(process.env.FAMILY_EXTRA_MESSAGES, 40)),
  // The family plan's limits besides the monthly count (server/builder/usage.js; disclosed on /plans and /family):
  // extra messages one child may use in a UTC day, and the AI cost (US dollars) of one family's extra messages in a UTC
  // month, a backstop against unusually expensive messages.
  familyChildDailyMax: Math.max(0, Math.floor(num(process.env.FAMILY_CHILD_DAILY_MAX, 60))),
  familyMonthlyAiUsd: posNum(process.env.FAMILY_MONTHLY_AI_USD, 4),
  // The Basic plan (one young builder; docs/decisions.md "Paid plans" §17): a family-type plan for 1 linked child, with
  // its own extra messages a UTC month and its own AI cost backstop. FAMILY_CHILD_DAILY_MAX applies to it too.
  basicExtraMessages: Math.max(0, num(process.env.BASIC_EXTRA_MESSAGES, 25)),
  basicMonthlyAiUsd: posNum(process.env.BASIC_MONTHLY_AI_USD, 2.5),
  // Spark Packs (server/services/sparks.js; docs/decisions.md "Spark Packs"): one-time top-ups of extra Builder messages
  // for a family with a plan, sold by Stripe Prices with the lookup keys oomba_spark_25 / _60 / _150. Days a pack lasts
  // from its payment, Spark Pack messages one builder may use in a UTC day, and the AI cost (US dollars) each pack message
  // adds to the paid AI pool's ceiling.
  sparkExpiryDays: Math.max(1, Math.floor(num(process.env.SPARK_PACK_EXPIRY_DAYS, 365))),
  sparkDailyMax: Math.max(0, Math.floor(num(process.env.SPARK_PACK_DAILY_MAX, 60))),
  sparkAiUsdPerMessage: posNum(process.env.SPARK_PACK_AI_USD_PER_MESSAGE, 0.1),
  // The paid AI pool (services/ai-budget.js): its monthly ceiling is computed (entitled families x FAMILY_MONTHLY_AI_USD);
  // AI_PAID_MONTHLY_BUDGET_USD caps it. AI_HARD_MONTHLY_USD stops every AI call site-wide (default: free + paid monthly).
  // School plans (server/services/school-billing.js; docs/decisions.md "Paid plans" D6): Builder messages each paid
  // student adds to the school's shared pool per billing year, the fewest students a plan can have, the default daily
  // messages per person from the pool (a school setting; never below BUILDER_DAILY_TURNS), and the AI cost (US dollars)
  // a paid student may use per year (the paid AI pool's ceiling counts paid students x this / 12 a month).
  schoolTurnsPerSeat: Math.max(0, Math.floor(num(process.env.SCHOOL_TURNS_PER_SEAT, 100))),
  schoolMinSeats: Math.max(1, Math.floor(num(process.env.SCHOOL_MIN_SEATS, 25))),
  schoolDailyCapDefault: Math.max(1, Math.floor(num(process.env.SCHOOL_DAILY_CAP_DEFAULT, 30))),
  schoolSeatAiUsd: posNum(process.env.SCHOOL_SEAT_AI_USD, 10),
  // Email (server/services/email.js, docs/decisions.md "Trial emails"): sent with Resend's HTTP API. Off without
  // RESEND_API_KEY; EMAIL_ENABLED=0 stops every send. Trial nudges also need EMAIL_POSTAL_ADDRESS (CAN-SPAM's physical
  // address in the footer): while it is empty they are not sent at all.
  resendApiKey: email.apiKey,
  emailEnabled: email.enabled,
  emailFrom: email.from,
  emailReplyTo: email.replyTo,
  emailPostalAddress: email.postalAddress,
  // Admin alerts (services/admin-alerts.js; docs/emails-go-live.md): one summary email every 10 minutes to the platform
  // admins when something needs them. ADMIN_ALERTS=0 is the kill switch; ADMIN_ALERTS_TO adds explicit addresses.
  adminAlerts: email.adminAlerts,
  adminAlertsTo: email.adminAlertsTo,
  // The Teacher plan (server/services/teacher-plan.js; docs/decisions.md "Teacher plan"): Builder messages a UTC day
  // one teacher's classes share (the teacher and every student of their classes), the free trial's days, and the AI
  // cost (US dollars) one teacher with a plan adds to the paid AI pool's ceiling a month.
  teacherDailyMessages: Math.max(0, Math.floor(num(process.env.TEACHER_DAILY_MESSAGES, 300))),
  teacherTrialDays: Math.min(730, Math.max(1, Math.floor(num(process.env.TEACHER_TRIAL_DAYS, 14)))),
  teacherMonthlyAiUsd: posNum(process.env.TEACHER_MONTHLY_AI_USD, 10),
  aiPaidMonthlyBudgetUsd: process.env.AI_PAID_MONTHLY_BUDGET_USD ? posNum(process.env.AI_PAID_MONTHLY_BUDGET_USD, null) : null,
  aiHardMonthlyUsd: process.env.AI_HARD_MONTHLY_USD ? posNum(process.env.AI_HARD_MONTHLY_USD, null) : null,
};
