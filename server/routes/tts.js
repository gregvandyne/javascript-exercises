// AI voices (docs/decisions.md "AI voices"; server/services/tts.js). The page asks for a line, gets back the URL of a
// cached MP3 and plays it (a game frame gets the bytes from its play page, because frames can't fetch).
//   POST /api/tts   { ctx, … }  -> 200 { u: '/tts/<sha256>.mp3' } | 404 off | 422 filtered/long | 429 fast/site | 503 busy
//                   With check: true the same checks run and 200 is { ok: true }, without making audio (BRB.aiVoiceCheck:
//                   a game asks before it offers a "read it to me" button that must use the AI voice).
//     ctx 'game'   { tok, text, lang, role, rate }  tok: from the play page's page-data (official games listed in
//                  tts-lines GAMES, and games the admin switched on (services/tts-games.js); bound to the signed-in
//                  player, 2 hours). The text must be one of that game's own spoken lines in that language (tts-lines
//                  allowedLine; numbers only in a line's {placeholders}), or for a switched-on game its own words from
//                  its published version (tts-games allowedText): anything else is 422 filtered. The role comes from the
//                  line for a listed game; a switched-on game gets the role asked for if it is a known one, else narrator.
//                  Any other game made in the Builder (services/tts-built.js; the owner's decision of 2026-11-13): only
//                  while its published version passed the safety scanner, and only a line that is EXACTLY one of the
//                  fixed strings in that stored version (nothing filled in, nothing joined), in one fixed friendly role.
//                  Every kind of game may also have the Oomba Kit's own spoken chrome read (tts-lines KIT_SPOKEN: the
//                  how-to card's title, in that language, word for word from kit/src/strings.js).
//                  Flashcards also sends card: { lib | set, i, side } (a ready-made set's id or a saved set's id, the card's
//                  number, 't' or 'd'): the server reads that card's words itself (services/tts-flashcards.js: ours, or
//                  a grown-up's saved set; never a student's or a child's own set), with its phonics notes left out, in
//                  the narrator role. text must be those same words (only compared, never read); else 422 filtered.
//     ctx 'live'   { sid, tok, i }  the live question i (only the one open now), by number: the server reads the
//                  teacher's question and its answer choices, in the session's language. tok: the player's seat token or
//                  the host/co-host token.
//     ctx 'course' { course, step, i }  slide i of a course step's lesson (seed-lessons/cs-quest/course), read in English
//                  with the voice of that step's game character; only a step the player has open (staff and the admin:
//                  any step). The server reads the slide: the page never sends text.
//     ctx 'grammar' { topic }  a Grammar Lab topic's teaching card, read in English (services/grammar-lab.js cardSpoken),
//                  only where the card is read aloud (the K-2 band) and only for a visitor GRAMMAR_LAB lets in. The server
//                  reads the card: the page never sends text. { topic, unit, band, part: 'question' | 'hint', id }: the
//                  question on this player's screen (questionSpoken), or its hint once a wrong answer shows it
//                  (hintSpoken), in a K-2 unit, while that question (id) is the one on screen. English voice: the "en"
//                  switch at /admin/voices governs it, whatever the page's language.
//     ctx 'placement' { runId }  the item a Number Quest placement run (the Sorting Game, or a unit test-out) is
//                  serving now, regenerated on the server from the run's stored template and seed — the same
//                  regeneration that grades it. Only the run's own student, only while the run is active, read in
//                  English with Tally's voice (Fraction Factory's registered role). The page never sends text.
//     ctx 'lesson' { clId, stepId, i }  a lesson quiz step's question i, behind the same access as its quiz API, in the
//                  page's language.
//     ctx 'story'  { book, page, s }  sentence s of page `page` (1-based) of a Story Library book, by its numbers only
//                  (or { book, q }: question q after the book, with its choices); the
//                  server reads the book's own words from the manifest (services/library.js; cut into sentences by
//                  public/js/library-text.js, the same cut the reader highlights). English, narrator role. No account
//                  needed: the words are a published book's, never typed by anyone.
//     ctx 'move'   { episode, seg, line }  one narration line of a Brain Break (Oomba Breathe & Bend, /move), by its
//                  numbers only: the server reads the registered line (services/tts-lines.js MOVE_LINES, from
//                  services/move-data.js) in English, in the narrator role with the series' pinned voice
//                  (fable, the kind British male voice, and its British accent hint). The page never sends text.

//   GET /tts/<sha256>.mp3   the cached audio (same-origin only; immutable).
//   Admin (role admin): GET /admin/voices, POST /api/admin/tts/sample, POST /api/admin/tts/settings,
//   GET|POST /api/admin/tts/warm, POST /api/admin/tts/warm/stop, GET|POST /api/admin/tts/games (a game's switch).
// Every refusal means "use the device's own voice": pages never show an error for it.
import { Router } from 'express';
import { requireAdmin, signToken, readToken } from '../auth.js';
import { config } from '../config.js';
import { html, raw, jsonData } from '../views/html.js';
import { page } from '../views/layout.js';
import { allow, ipOf } from '../services/ratelimit.js';
import * as tts from '../services/tts.js';
import * as blob from '../services/blobstore.js';
import * as V from '../services/tts-voices.js';
import * as usage from '../services/tts-usage.js';
import * as lines from '../services/tts-lines.js';
import * as TG from '../services/tts-games.js';
import * as BG from '../services/tts-built.js';
import * as FC from '../services/tts-flashcards.js';
import * as games from '../services/games.js';
import { isOfficial } from '../services/classlive-access.js';
import * as LS from '../services/classlive-sessions.js';
import * as PROG from '../services/progress.js';
import * as aiBudget from '../services/ai-budget.js';
import { LOCALES } from '../i18n/index.js';
import * as GLAB from '../services/grammar-lab.js';
import { mayOpenGrammarLab, reachOf, unitInReach } from '../services/grammar-lab-access.js';
import { COMMUNITY_CSS } from './social.js';
import { ADMIN_BODY, ADMIN_CSS, note } from '../views/admin-ui.js';
import * as COURSES from '../services/courses.js';
import * as NQP from '../services/number-quest-placement.js';
import { sayOf } from '../views/courses.js';
import * as LIB from '../services/library.js';
import { sentences as storySentences } from '../../public/js/library-text.js';
import { isStaff } from '../services/schools.js';
import { ico } from '../views/icon.js';

export const router = Router();

/** Requests a minute per person (cache hits are cheap), new audio per address in 10 min. New audio a minute per person:
 *  TTS_PER_MINUTE; new characters a day per person and per address: TTS_USER_DAILY_CHARS, TTS_IP_DAILY_CHARS. */
export const LIMITS = { perMinute: 120, ipGenPer10Min: 200 };
export const GAME_TOKEN_SEC = 2 * 3600;

// ---------------------------------------------------------------- game tokens (minted by the play page)
/** May this game use AI voices: an official seed game listed in tts-lines GAMES (its spoken lines are known), published
 *  and not hidden? Every official game is on the list (a coverage test fails otherwise); one missing from it gets no
 *  token until it is registered. Also a game the admin switched on (services/tts-games.js: made by a teacher, staff
 *  or the admin, published, not hidden; never a draft or a preview). */
export const listedGame = async g => !!g && lines.TTS_GAMES.has(g.slug) && (await isOfficial(g)) && g.status === 'published' && !!g.published_version_id && !g.hidden_reason;
/** A game made in the Builder whose fixed lines may be read (services/tts-built.js): published, not hidden, its
 *  published version passed by the safety scanner. Never an official game, a draft or a preview. */
export const builtGame = async g => !(await listedGame(g)) && (await BG.allowed(g));
export const gameAllowed = async g => (await listedGame(g)) || (await TG.allowed(g)) || (await builtGame(g));
/**
 * The play page's tts data for a game, or null (TTS off, no locale on, a game that may not use AI voices, nobody signed
 * in, a guest included). -> { tok, langs } where tok is bound to the user and the game for 2 hours.
 */
export async function playData(user, game) {
  if (!user || !tts.ttsEnabled() || !(await gameAllowed(game))) return null;
  const langs = await tts.onLocales();
  if (!langs.length) return null;
  return { tok: signToken({ k: 'tts', g: game.id, u: user.id }, GAME_TOKEN_SEC), langs };
}
/** The frame's INIT.tts for a game ({ langs }) or null: the same rule as playData. versionId: the version this frame
 *  shows; a Builder game's frame gets it only for the published version (the one its lines come from). */
export const frameData = async (user, game, versionId = null) => {
  const d = await playData(user, game);
  if (!d || (versionId && !(await listedGame(game)) && versionId !== game.published_version_id)) return null;
  return { langs: d.langs };
};

// ---------------------------------------------------------------- POST /api/tts
const who = req => (req.user ? `u:${req.user.id}` : `ip:${ipOf(req)}`);
/** Whose request this is, for the request limit: a live seat counts as its own person (a school behind one address). */
const whoFor = (req, b) => {
  if (b.ctx === 'live' && typeof b.tok === 'string') { const tok = readToken(b.tok); if (tok && tok.r === 'p' && tok.s && tok.n != null) return `seat:${tok.s}:${tok.n}`; }
  return who(req);
};
const fail = (res, status, code) => res.status(status).json({ code });
const LETTERS = ['A', 'B', 'C', 'D'];
/** A quiz question read aloud: the question, then each choice with its letter. */
// A map question (Atlas Quest Live: every country's code as its choices) is read without them.
export const questionText = (qq, choices = []) => [String(qq || ''), ...(choices.length > 4 ? [] : choices).map((c, k) => `${LETTERS[k] || k + 1}: ${c}`)].map(s => tts.tidy(s)).filter(Boolean).map(s => (/[.!?。！？]$/.test(s) ? s : s + '.')).join(' ');

/** -> { text, locale, role, rate } or { error: [status, code] }. */
async function resolve(req, b) {
  if (b.ctx === 'game') {
    const tok = readToken(typeof b.tok === 'string' ? b.tok : '');
    if (!tok || tok.k !== 'tts' || !tok.u || !req.user || req.user.id !== tok.u) return { error: [403, 'token'] };
    const g = await games.getGame(tok.g);
    if (!(await gameAllowed(g)) || !(await games.canView(req.user, g))) return { error: [404, 'off'] };
    if (typeof b.text !== 'string') return { error: [422, 'long'] };
    const locale = V.ttsLocale(b.lang);
    if (!locale || !(await tts.localeOn(locale))) return { error: [404, 'off'] };
    // Only the game's own words (never what a player typed), with the line's own role.
    if (await listedGame(g)) {
      // Flashcards: a card named by reference (services/tts-flashcards.js): the server reads that card's words, only from
      // a ready-made set or a grown-up's saved set, with its phonics notes left out; the page's words must be the same
      // (a set changed since, or a draft, is refused). Never the page's text.
      if (b.card !== undefined && g.slug === FC.SLUG) {
        const text = await FC.cardText(g, b.card);
        if (!text || !FC.same(b.text, text)) return { error: [422, 'filtered'] };
        // A ready-made set's words are English (ours), read with the English voice whatever the page's language.
        return { text, locale: b.card.lib !== undefined ? 'en' : locale, role: 'narrator', rate: V.rateBucket(b.rate) };
      }
      const line = lines.allowedLine(g.slug, locale, b.text, b.role) || lines.kitChromeLine(g.slug, locale, b.text);
      if (!line) return { error: [422, 'filtered'] };
      return { text: line.text, locale, role: line.role, rate: V.rateBucket(b.rate) };
    }
    // A game the admin switched on: words from its published version's own source only.
    if (await TG.allowed(g)) {
      const text = (await TG.allowedText(g, b.text)) || lines.kitLine(locale, b.text);
      if (!text) return { error: [422, 'filtered'] };
      return { text, locale, role: V.ROLES.includes(b.role) ? b.role : 'narrator', rate: V.rateBucket(b.rate) };
    }
    // Any other Builder game: exactly one of the fixed lines of its published, scanner-passed version (never what a
    // player typed, never a string put together while playing), in the one fixed role, whatever the page asked for.
    const fixed = (await BG.allowedText(g, b.text)) || lines.kitLine(locale, b.text);
    if (!fixed) return { error: [422, 'filtered'] };
    return { text: fixed, locale, role: BG.ROLE, rate: V.rateBucket(b.rate) };
  }
  if (b.ctx === 'live') {
    const s = LS.get(b.sid);
    const tok = readToken(typeof b.tok === 'string' ? b.tok : '');
    if (!s || !tok || tok.s !== s.id || s.phase === 'ended') return { error: [404, 'off'] };
    if (tok.u && (!req.user || req.user.id !== tok.u)) return { error: [403, 'token'] };
    const ok = tok.r === 'p' ? !!LS.seatFor(s, tok) : (await LS.controllerFor(s, tok, req.user)).ok;
    if (!ok) return { error: [403, 'token'] };
    if (s.settings && s.settings.voices === 'device') return { error: [404, 'off'] };
    const cur = s.qz && s.qz.cur;
    // Only the question open now: never one that is still to come.
    if (!cur || !Number.isInteger(b.i) || b.i !== cur.i) return { error: [404, 'notNow'] };
    // The session's language only (the text is never translated: another language would only be a wrong accent).
    return { text: questionText(cur.q, cur.choices), locale: V.ttsLocale(s.lang) || 'en', role: 'narrator', rate: 'normal' };
  }
  if (b.ctx === 'course') {
    if (!req.user) return { error: [404, 'off'] };
    const c = COURSES.getCourse(String(b.course || ''));
    const step = c && COURSES.stepFor(req.user, c, String(b.step || ''));
    if (!step) return { error: [404, 'off'] };
    const st = await COURSES.stateOf(req.user, c, step.key);
    const preview = req.user.role === 'admin' || (await isStaff(req.user));
    if (!preview && !(st && st.open)) return { error: [404, 'off'] };
    const slide = Number.isInteger(b.i) ? ((await COURSES.slidesFor(req.user, c, step)) || [])[b.i] : null;
    if (!slide) return { error: [404, 'off'] };
    const g = step.game && lines.GAMES[step.game.slug];
    // Lesson slides are English (the course content is English first): read with the English voice.
    return { text: sayOf(slide, step.band), locale: 'en', role: (g && g.role) || 'narrator', rate: 'normal' };
  }
  if (b.ctx === 'grammar') {
    if (!(await mayOpenGrammarLab(req.user))) return { error: [404, 'off'] };
    const tp = typeof b.topic === 'string' ? GLAB.topic(b.topic) : null;
    if (!tp || !GLAB.readsAloud(tp)) return { error: [404, 'off'] };
    // a student who reaches only assigned work hears only those units' cards
    const reach = await reachOf(req.user);
    if (!reach.all && !GLAB.unitsWith(tp.id).some(p => unitInReach(reach, p.id))) return { error: [404, 'off'] };
    // The question on screen, or its hint once it shows: this player's own run, in a unit of a band that reads aloud.
    // id: the question the page shows (a question that moved on reads nothing). The server reads it: never the page's
    // text, never the student's name or anything typed.
    if (b.part === 'question' || b.part === 'hint') {
      const p = typeof b.unit === 'string' ? GLAB.unitFor(b.unit, b.band) : null;
      if (!req.user || !p || !p.topics.includes(tp.id) || !GLAB.readsAloud(tp, p) || !unitInReach(reach, p.id)) return { error: [404, 'off'] };
      const run = await GLAB.currentRun(req.user, tp.id), on = run && GLAB.questionFor(tp, run);
      if (!on || on.id !== b.id) return { error: [404, 'notNow'] };
      const text = b.part === 'hint' ? GLAB.hintSpoken(tp, run) : GLAB.questionSpoken(tp, run);
      if (!text) return { error: [404, 'notNow'] };
      return { text, locale: 'en', role: 'narrator', rate: 'normal' };
    }
    return { text: GLAB.cardSpoken(tp), locale: 'en', role: 'narrator', rate: 'normal' };
  }
  if (b.ctx === 'placement') {
    if (!req.user) return { error: [404, 'off'] };
    // Only the item this student's own active run is serving now: the server regenerates it from the
    // run's template and seed (services/number-quest-placement.js currentSpoken); any text the page
    // sent is ignored, exactly as in ctx 'course'.
    const text = await NQP.currentSpoken(req.user, String(b.runId || ''));
    if (!text) return { error: [404, 'off'] };
    const g = lines.GAMES['fraction-factory'];
    // Placement is English (the course content is English first): read with the English voice, in
    // Tally's voice — Fraction Factory is her game, and its registered role is hers.
    return { text, locale: 'en', role: (g && g.role) || 'narrator', rate: 'normal' };
  }
  if (b.ctx === 'lesson') {
    if (!req.user || !config.liveHomework) return { error: [404, 'off'] };
    const r = await PROG.quizFor(req.user, String(b.clId || ''), String(b.stepId || ''));
    if (!r.ok) return { error: [404, 'off'] };
    const it = Number.isInteger(b.i) ? r.items[b.i] : null;
    if (!it) return { error: [404, 'off'] };
    return { text: questionText(it.q, it.choices), locale: V.ttsLocale(req.locale) || 'en', role: 'narrator', rate: 'normal' };
  }
  if (b.ctx === 'story') {
    const bk = LIB.getBook(String(b.book || ''));
    // Question q (0-based) after the book, with its choices: Oomba's own words, read like a lesson quiz question.
    if (bk && b.page === undefined && Number.isInteger(b.q)) {
      const it = bk.questions[b.q];
      if (!it) return { error: [404, 'off'] };
      // The same words the reader shows, in order (no A/B/C: the buttons have no letters).
      const text = [it.q, ...it.choices].map(x => String(x || '').trim()).filter(Boolean).map(x => (/[.!?]$/.test(x) ? x : x + '.')).join(' ');
      return { text, locale: 'en', role: 'narrator', rate: 'normal' };
    }
    const pg = bk && Number.isInteger(b.page) ? bk.pages[b.page - 1] : null;
    const sen = pg && Number.isInteger(b.s) ? storySentences(pg.text)[b.s] : null;
    if (!sen) return { error: [404, 'off'] };
    return { text: sen.text, locale: 'en', role: 'narrator', rate: 'normal' };
  }
  if (b.ctx === 'move') {
    // A Brain Break is public (guests play free in class), so no account is needed; the words are ours
    // alone, picked by number from the registry, never sent by the page. Narration is English first:
    // read under the English switch, in the narrator role, but with the voice the registry pins for
    // the series (Greg, 2026-11-05: a kind British male voice, fable, with the matching British
    // accent hint) rather than the admin's narrator pick, which serves every other context.
    const line = lines.moveLine(String(b.episode || ''), b.seg, b.line);
    if (!line) return { error: [404, 'off'] };
    return { text: line.text, locale: 'en', role: line.role, rate: 'normal', voice: line.voice, accent: line.accent };
  }
  return { error: [400, 'ctx'] };
}

const STATUS = { off: 404, long: 422, filtered: 422, fast: 429, site: 429, busy: 503, provider: 503 };
router.post('/api/tts', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!tts.ttsEnabled()) return fail(res, 404, 'off');
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (!allow(`tts:${whoFor(req, b)}`, LIMITS.perMinute, 60e3)) return fail(res, 429, 'fast');
  const r = await resolve(req, b);
  if (r.error) return fail(res, r.error[0], r.error[1]);
  if (!(await tts.localeOn(r.locale))) return fail(res, 404, 'off');
  const why = tts.speakable(r.text, { user: req.user, ctx: b.ctx });
  if (why) return fail(res, 422, why);
  // check: true (BRB.aiVoiceCheck, through the play page): every check above passed, so this line would be read by the
  // AI voice. No audio is made and nothing is counted against the day's characters.
  if (b.check === true) return res.json({ ok: true });
  // New audio only: per person and per address, a minute and a day (a whole school behind one address still fits:
  // a class shares one question's audio). The day's characters are counted in memory under a salted hash.
  const gate = p => {
    if (!allow(`tts-gen:${whoFor(req, b)}`, config.ttsPerMinute, 60e3) || !allow(`tts-gen-ip:${ipOf(req)}`, LIMITS.ipGenPer10Min, 600e3)) return 'fast';
    return usage.takeQuota([whoFor(req, b), `ip:${ipOf(req)}`], [config.ttsUserDailyChars, config.ttsIpDailyChars], p.text.length) ? null : 'fast';
  };
  try {
    const out = await tts.synthesize({ ...r, ctx: b.ctx, gate });
    res.json({ u: out.url });
  } catch (e) {
    const code = e.code === 'provider' ? 'busy' : e.code;
    fail(res, STATUS[code] || 503, STATUS[code] ? code : 'busy');
  }
});

// ---------------------------------------------------------------- GET /tts/<hash>.mp3
router.get('/tts/:file', async (req, res) => {
  const m = /^([0-9a-f]{64})\.mp3$/.exec(req.params.file);
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return res.status(403).end();
  const row = m && (await tts.cached(m[1]));
  if (!row) return res.status(404).end();
  res.set({ 'Cache-Control': 'private, max-age=2592000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
  if (!(await blob.send(res.type('audio/mpeg'), tts.keyOf(m[1]), { dotfiles: 'deny', acceptRanges: true, cacheControl: false }))) res.status(404).end();   // services/blobstore.js
});

// ---------------------------------------------------------------- admin: /admin/voices
router.use('/admin/voices', requireAdmin);
router.use('/api/admin/tts', requireAdmin);

const usd = n => '$' + (+n || 0).toFixed(2);
const mb = b => (b / 1048576).toFixed(1) + ' MB';
const ttsLocaleList = () => LOCALES.map(l => l.code);
router.get('/admin/voices', async (req, res) => {
  const on = tts.ttsEnabled(), s = await V.load(), st = await tts.cacheStats(), use = await usage.todayUse(), b = await aiBudget.status();
  const allowed = new Set(config.ttsLocales);
  const onNow = config.ttsLocales.filter(l => s.locales[l].on);
  // The game to warm: picked on the page (?warm=slug), Hero of Sunvale by default.
  const warmGame = lines.GAMES[req.query.warm] ? String(req.query.warm) : 'hero-of-sunvale', warmTitle = lines.GAMES[warmGame].title;
  let est = null; try { est = await lines.estimate([warmGame], onNow.length ? onNow : config.ttsLocales); delete est.list; } catch { est = null; }
  const locales = LOCALES.filter(l => ttsLocaleList().includes(l.code));
  const games_ = await TG.list(), silent = await TG.silentWhy();
  const body = html`
  <div class="pagehead"><h1>${ico('🔊', { size: 36 })} AI voices</h1></div>
  ${on ? '' : html`<section class="panel" role="status"><b>AI voices are off.</b> They need TTS_ENABLED=1 and a key (TTS_API_KEY, or STT_API_KEY when both providers are openai). Until then nothing here can play, and every page uses the device's own voice.</section>`}
  <section class="panel small">
    <p><b>Provider</b> ${config.ttsProvider || '–'} · <b>model</b> ${config.ttsProvider === 'mock' ? 'mock (silent audio)' : config.ttsModel} · <b>TTS_LOCALES</b> ${config.ttsLocales.join(', ')}</p>
    <p><b>Today</b> ${use.chars.toLocaleString('en-US')} of ${usage.dailyCap().toLocaleString('en-US')} characters (${use.calls} new, ${use.hits} from the cache, ${use.fails} failed) · about ${usd(usage.usdFor(use.chars))} · AI budget today ${usd(b.today)} of ${usd(b.daily)}${b.ok ? '' : html` <b>(cap reached: no new audio)</b>`}</p>
    <p><b>Cache</b> ${st.n} lines, ${mb(st.bytes)} of ${config.ttsCacheMb} MB (${st.pinned} kept by warm-up and samples)</p>
    <p class="muted">Only text written by us, a game's makers or a teacher is ever spoken, never what a kid types and never a name. Games made in the Builder ${config.ttsBuiltGames ? 'have AI voices by default' : 'keep the device\'s voice (TTS_BUILT_GAMES is off)'}: only the exact lines fixed in a published version that passed the safety check. Players are told the voices are AI voices from OpenAI. Each language stays silent until you switch it on here; listen to it first.</p>
  </section>
  <h2 class="stats-h">Languages and narrator voices</h2>
  <p class="muted small">▶ plays the sample sentence in that language with that voice (made once, then kept; the narrator's ▶ is marked). Narrator: the voice that reads stories, lessons and quiz questions in that language. On a phone, ▶ plays the narrator chosen in that row.</p>
  <form id="tv-form">
  <p class="small tv-savehint">Switching a language on or off and choosing voices takes effect when you press <b>Save</b>, after Character voices below.</p>
  <p class="small muted tv-scrollhint" aria-hidden="true">The table scrolls sideways: one ▶ column per voice.</p>
  <div class="panel tblwrap"><table class="tbl tv-grid">
    <thead><tr><th>Language</th><th>On</th><th>Narrator</th><th class="tv-one">Play</th>${V.VOICES.map(v => html`<th class="tv-v">${v}</th>`)}</tr></thead>
    <tbody>${locales.map(l => html`<tr data-locale="${l.code}">
      <th scope="row">${l.name} <span class="muted small">${l.code}</span>
        <div class="small tv-sample" lang="${l.code}" dir="${l.dir}">${V.sampleFor(l.code)}</div></th>
      <td class="tv-on"><label class="tv-onl"><input type="checkbox" name="on-${l.code}" aria-label="${l.name} on" ${s.locales[l.code].on ? raw('checked') : ''} ${allowed.has(l.code) ? '' : raw('disabled title="Not in TTS_LOCALES"')}><span class="tv-onw" aria-hidden="true">On</span></label></td>
      <td class="tv-nar" data-label="Narrator"><select class="input" name="narrator-${l.code}" aria-label="${l.name} narrator" data-narrator="${l.code}">${V.VOICES.map(v => html`<option ${v === s.locales[l.code].narrator ? raw('selected') : ''}>${v}</option>`)}</select></td>
      <td class="tv-one"><button class="btn btn-sm" type="button" data-play-narrator data-locale="${l.code}" aria-label="Play ${l.name} with the narrator chosen" ${on ? '' : raw('disabled')}>▶</button></td>
      ${V.VOICES.map(v => html`<td class="tv-v"><button class="btn btn-sm" type="button" data-play data-locale="${l.code}" data-voice="${v}" aria-label="Play ${l.name} with ${v}" ${v === s.locales[l.code].narrator ? raw('aria-current="true"') : ''} ${on ? '' : raw('disabled')}>▶</button></td>`)}
    </tr>`)}</tbody>
  </table></div>
  <h2 class="stats-h">Character voices (every language)</h2>
  <div class="panel tv-roles">${Object.keys(V.DEFAULT_ROLES).map(r => html`<label class="field">${r} <select class="input" name="role-${r}">${V.VOICES.map(v => html`<option ${v === s.roles[r] ? raw('selected') : ''}>${v}</option>`)}</select></label>`)}</div>
  <div class="row tv-save"><span class="small tv-dirtynote"><b>Not saved yet</b></span><button class="btn btn-primary" type="submit">Save</button></div>
  </form>
  <h2 class="stats-h" id="tv-games-h">Games with AI voices</h2>
  <section class="panel" id="tv-games" aria-labelledby="tv-games-h">
    ${note('Which games have AI voices', html`Official games listed for voices (${[...lines.TTS_GAMES].join(', ')}) always have them. Here you can switch them on for one more game made by a teacher, school staff, a student or you: it reads only that game's own words from its published version (numbers may change, and a placeholder may take one of the game's own names), never what a player types or a player's name. For a student's game the switch covers the version published when you switch it on (play it first); if the student publishes a new version, its voices pause until you switch them on again. Official games don't need it: every one of them is listed for voices. You can also switch a game on or off on its own page.`)}
    ${games_.length ? html`<div class="tblwrap"><table class="tbl atable" id="tv-games-list"><thead><tr><th>Game</th><th>Made by</th><th>State</th><th></th></tr></thead><tbody>${games_.map(x => html`<tr data-game="${x.id}">
      <th scope="row"><a href="/g/${x.slug}">${x.title}</a> <span class="muted small">${x.slug}</span></th><td data-label="Made by">@${x.owner}</td>
      <td data-label="State" class="small">${!x.ok ? html`<b>Not allowed:</b> ${x.why}` : x.stale ? html`<b>Paused:</b> the student published a new version. Play it, then switch off and on again.` : !x.live ? 'On once published (not published, or hidden now)' : silent ? html`On, but nothing plays yet: ${silent}` : 'On'}</td>
      <td class="acell"><button class="btn btn-sm" type="button" data-tg-off="${x.id}">Switch off</button></td></tr>`)}</tbody></table></div>` : html`<p class="small muted" id="tv-games-none">No other game has AI voices.</p>`}
    <form class="row" id="tv-game-add" novalidate>
      <label class="field" style="flex:1;min-width:220px"><span>Add a game: paste its link or name (slug)</span><input class="input" name="game" id="tv-game-input" autocomplete="off" placeholder="https://oomba.ai/g/my-game" maxlength="500"></label>
      <button class="btn btn-primary" type="submit">Switch on AI voices</button>
    </form>
    <p class="small" id="tv-games-status" role="status"></p>
  </section>
  <h2 class="stats-h">Warm-up</h2>
  <section class="panel" id="tv-warm">
    <p class="small">Makes every spoken line of a game ahead of time for the languages switched on, so kids never wait. Lines already made are skipped. It stops by itself at the daily character cap or the AI budget.</p>
    ${est ? html`<p class="small" id="tv-est">${est.lines} lines for ${onNow.length ? onNow.join(', ') : html`<b>all allowed languages</b> (none is switched on yet)`}: ${est.missing} still to make, ${est.chars.toLocaleString('en-US')} characters, about <b>${usd(est.usd)}</b>.</p>` : ''}
    <label class="field"><span>Game</span><select class="input" id="tv-warm-game">${Object.entries(lines.GAMES).sort((a, b) => a[1].title.localeCompare(b[1].title)).map(([k, g]) => html`<option value="${k}" ${k === warmGame ? raw('selected') : ''}>${g.title}</option>`)}</select></label>
    <div class="row"><button class="btn" type="button" id="tv-warm-go" ${on ? '' : raw('disabled')}>Warm up ${warmTitle}</button><button class="btn" type="button" id="tv-warm-stop" hidden>Stop</button></div>
    <p class="small" id="tv-warm-status" role="status"></p>
  </section>
  ${jsonData('page-data', { on, warmGame, warm: lines.status(), onLocales: onNow, allowed: config.ttsLocales })}`;
  await page(req, res, { title: 'AI voices', active: 'me', body, bodyClass: ADMIN_BODY, head: html`${raw(`${COMMUNITY_CSS}<link rel="stylesheet" href="/css/stats.css">`)}${ADMIN_CSS}`, scripts: ['/js/admin-voices.js', '/js/admin-ui.js'], back: '/admin', backLabel: 'Admin' });
});

router.post('/api/admin/tts/sample', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!tts.ttsEnabled()) return res.status(404).json({ code: 'off', error: 'AI voices are off.' });
  const b = req.body || {};
  const locale = ttsLocaleList().includes(b.locale) ? b.locale : null;
  if (!locale || !V.VOICES.includes(b.voice)) return res.status(400).json({ error: 'Pick a language and a voice.' });
  if (!allow(`tts-admin:${req.user.id}`, 60, 60e3)) return res.status(429).json({ code: 'fast', error: 'Slow down a little.' });
  try {
    const r = await tts.synthesize({ text: V.sampleFor(locale), locale, role: 'narrator', voice: b.voice, ctx: 'admin', pin: true });
    res.json({ u: r.url, cached: r.cached });
  } catch (e) {
    res.status(STATUS[e.code] || 503).json({ code: e.code, error: e.code === 'site' ? 'The daily characters or the AI budget are used up.' : e.code === 'busy' ? 'The voice service is busy. Try again.' : 'The voice service did not answer.' });
  }
});
router.post('/api/admin/tts/settings', async (req, res) => {
  const r = await V.save(req.user.id, req.body || {});
  if (!r.ok) return res.status(400).json({ error: r.error });
  res.json({ ok: true, settings: r.settings });
});
router.get('/api/admin/tts/warm', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(lines.status()); });
router.post('/api/admin/tts/warm', async (req, res) => {
  const b = req.body || {};
  const gs = Array.isArray(b.games) && b.games.length ? b.games.map(String) : ['hero-of-sunvale'];
  const ls = Array.isArray(b.locales) && b.locales.length ? b.locales.map(String) : await V.onLocales();
  const r = await lines.start({ games: gs, locales: ls, by: req.user.id });
  if (!r.ok) return res.status(409).json({ error: r.error });
  res.json(r.status);
});
router.post('/api/admin/tts/warm/stop', (req, res) => res.json(lines.stop()));
// A game's own switch (services/tts-games.js). GET ?game=<slug, id or link> -> { game }; POST { game, on } -> { ok, game }.
router.get('/api/admin/tts/games', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.query.game == null) return res.json({ games: await TG.list() });
  const g = await TG.findGame(req.query.game);
  return g ? res.json({ game: await TG.info(g) }) : res.status(404).json({ error: 'No game with that name or link.' });
});
router.post('/api/admin/tts/games', async (req, res) => {
  const b = req.body || {};
  if (typeof b.on !== 'boolean') return res.status(400).json({ error: 'Say on or off.' });
  const r = await TG.set(req.user, await TG.findGame(b.game), b.on);
  return r.ok ? res.json(r) : res.status(r.status).json({ error: r.error });
});
