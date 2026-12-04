// Build mode: the /build page (my games + "Start from" templates), the Studio (/studio/:id) and its APIs.
// "New game" opens the setup steps first (/build/new, routes/build-setup.js): help choosing, or straight to the Studio.
// Owner or admin only for everything under a game id (404 otherwise). A Builder build runs in the Builder runner
// (builder/runner.js), apart from any request, so a closed page or a sign-out never stops it: POST /chat starts it and
// answers at once, and each Studio tab follows it on GET /live (builder/live.js), which replays a running build in full.
import express, { Router } from 'express';
import { html, raw, jsonData } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, notFound, VERSION } from '../views/layout.js';
import { visLabel, categoryLabel } from '../views/components.js';
import * as games from '../services/games.js';
import { publish, setVisibility } from '../services/publish.js';
import { resultOf as playthroughResult } from '../services/playthrough.js';
import { cleanText } from '../services/textfilter.js';
import { REVIEW_REASONS } from '../services/chat.js';
import { requireBuilder, getUser, isGrownup } from '../auth.js';
import * as S from '../services/schools.js';
import { shelf, shelfReply, shelfRedirect, shelfOn } from './game-shelf.js';
import { studyFor } from './study.js';
import { rateLimit, allow } from '../services/ratelimit.js';
import { sttEnabled, liveEnabled, transcribe, sniff, baseMime, MIMES, KINDS, SttError, clipSeconds, countedSeconds, RATE } from '../services/stt.js';
import { consumeFallback } from '../services/stt-live.js';
import * as sttUsage from '../services/stt-usage.js';
import { log } from '../services/log.js';
import { config } from '../config.js';
import { audit } from '../db.js';
import { templateHtml, templateInfo, TEMPLATE_KEYS, CANVAS_TEMPLATE_KEYS } from '../builder/catalog.js';
import { canvasVersion, canvasSrc } from '../services/canvaskit.js';
import { figureLibs, figSrc, figPackSrc, FIG_PACKS } from '../services/figlibs.js';
import { panelOf, PANEL_KIT, upgradeCanvas } from '../builder/activity-data.js';
import { scanVersion } from '../services/scanner.js';
import { THEMES, ALIAS as THEME_ALIAS } from '../../kit/packs/dress.js';
import { SANDBOX } from '../services/frame.js'; // the SAME sandbox players get (never allow-same-origin)
import { sanitizeGameHtml } from '../services/sanitize.js';
import { providerName } from '../builder/agent.js';
import { restingUntil } from '../builder/anthropic.js';
import { isBusy, cancel as cancelBuild, life as builderLife, submit, publicTurn, lastTurn } from '../builder/runner.js';
import * as live from '../builder/live.js';
import * as turns from '../builder/turns.js';
import { allowanceFor, counter, familyOf, trustedMaker } from '../builder/usage.js';
import { isSchoolStaff, classesOf as classesOfUser } from '../services/schools.js';
import { qa } from '../db.js';
/** Pro quality only because the server gives it to everyone (BUILDER_FULL_FOR_ALL), not as a teacher. */
const isTrustedOnlyAsAll = async u => !!config.builderFullForAll && !(await classesOfUser(u.id, 'teacher')).length;
/** The lesson build step this game is a student's work for (their own): its title and the way back to it, or null. */
async function lessonStepOf(u, gameId) {
  const r = await qa.get(`SELECT p.class_lesson_id cl, p.step_id sid, s.title, c.class_id cid FROM step_progress p JOIN lesson_steps s ON s.id=p.step_id
    JOIN class_lessons c ON c.id=p.class_lesson_id WHERE p.user_id=? AND p.game_id=? AND c.removed_at IS NULL ORDER BY p.updated_at DESC LIMIT 1`, u.id, gameId);
  return r ? { title: r.title || '', href: `/class/${r.cid}/lessons/${r.cl}#step-${r.sid}` } : null;
}
import { upsellFor, askTarget } from '../builder/upsell.js';
import * as sparks from '../services/sparks.js';
import { loadChat, saveChat } from '../builder/chat.js';
import { previewUrl } from '../builder/tools.js';
import { KIT2_WORLDS, KIT2_CHARACTERS, WORLD_IDS, kit2Of, worldById, heroFor, worldLook } from '../builder/kit2.js';
import { ART2D_WORLDS, ART2D_ANIMALS } from '../builder/art2d.js';
import { builderMicOn } from '../services/mic-games.js';
import { saveUpload, getUpload, deleteUpload, readUpload, listUploads, LIMITS, UploadError } from '../builder/uploads.js';
import { tEn } from '../i18n/index.js';
import { familiesOn, isChildAccount, liveRowOf } from '../services/family.js';
import { sharingOptions, shareDefault, shareableClasses, gameClassIds, removedClassIds } from '../services/schools.js';
import { canHost as liveCanHost } from '../services/classlive-access.js';
import { liveNotOfPage } from '../builder/plan.js';
import { liveOn } from '../services/classlive-sessions.js';
import { gameReady as gameLiveReady, checkHtml as checkLiveHtml } from '../services/classlive-check.js';
import * as CB from '../services/companion-build.js';
import * as CO from '../services/companion.js';

export const router = Router();

/** What each sharing level means, in the reader's language. grownup: the owner is a grown-up builder, whose 'friends'
 *  are their grown-up connections. */
export const shareText = (t = tEn, grownup = false) => ({ private: t('studio.shareText.private'), family: t('studio.shareText.family'), friends: t(grownup ? 'studio.shareText.connections' : 'studio.shareText.friends'), class: t('studio.shareText.class'), school: t(config.publicGames ? 'studio.shareText.school' : 'studio.shareText.connectionsClasses'), public: t(config.publicGames ? 'studio.shareText.public' : 'studio.shareText.connectionsClasses') });
export const ICONS = ['🎮', '🦈', '🐉', '🦖', '🤖', '🦄', '🚀', '👽', '🐱', '🐶', '🦊', '🐧', '🐰', '🐸', '🐙', '🐝', '🐠', '🐵', '🦁', '🐼', '👻', '🏴‍☠️', '👸', '🧙', '🥷', '🦋', '🐢', '🦉', '🐻', '🍕', '🧁', '🍎', '⚽', '🏀', '🚗', '🚂', '⛄', '⭐', '🌈', '🌸', '🏆', '🎲', '🧩', '🔤', '❓', '🎵', '💎', '🏰'];

/** One plain-words status for a builder's own game. code: hidden|suspended|in_review|rejected|draft|live */
export async function studioStatus(g, t = tEn) {
  if (g.hidden_reason) return { code: 'hidden', label: `⚠️ ${t('studio.status.hidden')}`, tone: 'bad', live: false };
  if (g.status === 'suspended') return { code: 'suspended', label: `⛔ ${t('studio.status.suspended')}`, tone: 'bad', live: false };
  if (g.status === 'in_review') return { code: 'in_review', label: `⏳ ${t('status.inReview')}`, tone: 'warn', live: false };
  if (g.status === 'rejected') return { code: 'rejected', label: `✏️ ${t('status.needsChanges')}`, tone: 'warn', live: false };
  if (g.status !== 'published' || !g.published_version_id) return { code: 'draft', label: `📝 ${t('status.draft')}`, tone: '', live: false };
  return { code: 'live', label: t('studio.status.live', { who: visLabel(g.visibility, t, g.visibility === 'class' ? (await games.liveClasses(g.id)).length : 1, { grownup: isGrownup(await getUser(g.owner_id)), official: g.source === 'seed' }) }), tone: 'good', live: true };
}

/** The share dialog's class choices for a game's owner (see docs/decisions.md, "Share with my classes"):
 *  classes: the owner's classes now ({ id, name, school, chosen: on the game's list, removed: a teacher took the game
 *  off it, so it can't be picked }); multiSchool: show school names; live: the classes a 'class' game reaches now;
 *  lost: classes on the list that no longer count (the owner left, or the class was archived). */
export async function classShare(g, ownerId) {
  const mine = await shareableClasses(ownerId);
  const chosen = new Set(await gameClassIds(g.id)), removed = new Set(await removedClassIds(g.id)), have = new Set(mine.map(c => c.id));
  return {
    classes: mine.map(c => ({ id: c.id, name: c.name, school: c.school_name, chosen: chosen.has(c.id), removed: removed.has(c.id) })),
    multiSchool: new Set(mine.map(c => c.school_id)).size > 1,
    live: g.visibility === 'class' ? (await games.liveClasses(g.id)).map(c => ({ id: c.id, name: c.name })) : [],
    lost: [...chosen].filter(id => !have.has(id)).length,
  };
}

async function loadEditable(req, res, { api = true } = {}) {
  const g = await games.getGame(req.params.id);
  if (!g || !games.canEdit(req.user, g)) {
    if (api) res.status(404).json({ error: req.t('game.api.notFound') }); else await notFound(req, res, req.t('studio.notYours'));
    return null;
  }
  return g;
}

/** May the daily-limit card say "A grown-up can link to your account" (Me › For grown-ups)? Only for a kid's own
 *  account with no grown-up linked or asked yet, and only while family pages are on for this visitor. Never a plan,
 *  price or /plans link: this is a kid's page. */
export const grownUpLinkHint = async (req, user) => !!req && familiesOn(req) && (await isChildAccount(user)) && !(await liveRowOf(user.id));
/** The kit theme the game uses now (theme: 'snow' or theme: { name: 'snow' } in its code; an alias counts), or ''. */
export function themeOf(src) {
  const m = /\btheme\s*:\s*(?:\{\s*name\s*:\s*)?(['"])([A-Za-z][A-Za-z _-]{1,24})\1/.exec(String(src || '').slice(0, 300000));
  if (!m) return '';
  const raw = m[2].toLowerCase().replace(/[^a-z]/g, ''), name = THEME_ALIAS[raw] || raw;
  return THEMES[name] ? name : '';
}
/** The picker over the Builder's message box: three tabs of chips. 3D worlds and 3D heroes are the ready-made Kit 2
 *  worlds and characters (builder/kit2.js, from the shipped theme manifests); Classic is the old kit's themes. A tap puts
 *  a sentence into the message ("Make it a 3D game in the Castle Quest world.", "Use the snow theme."), which the
 *  builder can read and edit before sending. k2: the game's Kit 2 world and hero now ({ world, hero } or null).
 *  The tab that opens first: Classic for a game on the old kit (its themes are what change it), 3D worlds otherwise. */
function themePicker(t, current, k2, hasGame) {
  const first = hasGame && !k2 ? 'classic' : 'worlds';
  const now = html`<span class="st-theme-now">${t('studio.themes.current')}</span>`;
  // extra: for a hero chip, the worlds that have this character (the page hides the others once a world is picked)
  const chip = (cls, attr, id, name, img, cur, size, extra = '') => html`<button type="button" class="${cls}${cur ? ' is-current' : ''}" ${raw(`data-${attr}="${id}"${extra}`)} data-name="${name}" aria-pressed="false"><img src="${img}" alt="" width="${size[0]}" height="${size[1]}" loading="lazy" decoding="async"><span>${name}</span>${cur ? now : ''}</button>`;
  const tab = (key, emoji) => html`<button type="button" class="st-tab" role="tab" id="st-tab-${key}" data-tab="${key}" aria-controls="st-row-${key}" aria-selected="${String(key === first)}" tabindex="${key === first ? '0' : '-1'}" title="${t(`studio.picker.${key}`)}"><span aria-hidden="true">${emoji}</span><span class="st-tab-t">${t(`studio.picker.${key}`)}</span></button>`;
  const row = (key, chips) => html`<div class="st-themes-row" id="st-row-${key}" role="tabpanel" aria-labelledby="st-tab-${key}"${key === first ? '' : raw(' hidden')}>${chips}</div>`;
  const heroes = k2 ? KIT2_CHARACTERS.filter(c => c.worlds.includes(k2.world)) : KIT2_CHARACTERS;
  // Hidden until the game has a first version (a new game starts with just the message box; studio.js shows it then).
  return html`<div class="st-themes" role="group" aria-label="${t('studio.picker.label')}"${hasGame ? '' : raw(' hidden')}>
    <div class="st-tabs" role="tablist" aria-label="${t('studio.picker.label')}">${tab('worlds', '🌍')}${tab('heroes', '🦸')}${tab('classic', '🎨')}</div>
    ${row('worlds', KIT2_WORLDS.map(w => chip('st-pick st-world', 'world', w.id, t(`studio.worlds.names.${w.id}`), `/img/kit2/worlds/${w.id}.webp`, !!k2 && k2.world === w.id, [48, 32])))}
    ${row('heroes', heroes.map(c => chip('st-pick st-hero', 'hero', c.id, t(`studio.heroes.names.${c.id}`), `/img/kit2/heroes/${c.id}.webp`, !!k2 && k2.hero === c.id, [32, 32], ` data-worlds="${c.worlds.join(' ')}"`)))}
    ${row('classic', [
      // The worlds drawn in 2D and the sprite animals (builder/art2d.js, from the locked 2D art packs), then the kit's themes.
      ...ART2D_WORLDS.map(w => chip('st-pick st-world2d', 'world2d', w.id, `${t(`studio.worlds.names.${w.id}`)} · 2D`, `/img/kit2/worlds/${w.id}.webp`, false, [48, 32], ` data-say="${t(`studio.worlds.names.${w.id}`)}"`)),
      ...ART2D_ANIMALS.map(c => chip('st-pick st-animal', 'animal', c.id, t(`studio.animals.names.${c.id}`), `/img/art2d/animals/${c.id}.webp`, false, [48, 32])),
      ...Object.keys(THEMES).map(id => chip('st-theme', 'theme', id, t(`studio.themes.names.${id}`), `/img/themes/${id}.webp`, id === current, [48, 32])),
    ])}
  </div>`;
}
const playedOf = v => { const r = playthroughResult(v); return r.status === 'pass' ? (r.report && r.report.endless ? 'endless' : 'pass') : r.status; };
/** Everything the Studio client needs, as JSON. t: the reader's language (labels, share texts, preview language).
 *  req: the request, for what depends on the visitor (grownUpLink). */
export async function studioState(user, gameId, t = tEn, req = null) {
  const g = await games.getGame(gameId);
  const versions = await games.listVersions(g.id);
  const cur = g.current_version_id ? await games.getVersion(g.current_version_id) : null;
  const num = id => { const v = versions.find(x => x.id === id); return v ? v.number : null; };
  let report = {}; try { report = cur ? JSON.parse(cur.safety_report || '{}') : {}; } catch { /* ignore */ }
  const chat = await loadChat(g.id);
  const owner = await getUser(g.owner_id), grownup = isGrownup(owner);
  return {
    game: { id: g.id, slug: g.slug, title: g.title, icon: g.icon, description: g.description, category: g.category, tags: g.tags, orientation: g.orientation, players_max: g.players_max, cover: g.cover, visibility: g.visibility, status: g.status, review_note: [g.review_reason && REVIEW_REASONS.includes(g.review_reason) ? t(`review.reasons.${g.review_reason}`) : '', g.review_note].filter(Boolean).join(' '), hidden_reason: g.hidden_reason },
    status: await studioStatus(g, t),
    versions: versions.map(v => ({ id: v.id, number: v.number, notes: v.notes, safety: v.safety_status, review: v.review_status, at: v.created_at, live: v.id === g.published_version_id, pending: v.id === g.pending_version_id, current: v.id === g.current_version_id })),
    theme: themeOf(cur && cur.html),
    // The game's Kit 2 world and hero (builder/kit2.js), or null for a game on the old kit or no game yet.
    kit2: cur ? kit2Of(cur.html) : null,
    // played: the Builder's playthrough of this version (services/playthrough.js): 'pass', 'endless' (a page with no end,
    // played with no errors), 'fail' or '' (not played yet: publishing plays it)
    current: cur ? { id: cur.id, number: cur.number, safety: cur.safety_status, played: playedOf(cur), issues: (report.issues || []).map(i => ({ level: i.level, code: i.code, message: i.message })) } : null,
    live: g.status === 'published' && g.published_version_id ? { number: num(g.published_version_id), visibility: g.visibility, id: g.published_version_id } : null,
    pending: g.pending_version_id ? { number: num(g.pending_version_id), id: g.pending_version_id, visibility: g.pending_visibility || 'public' } : null,
    preview: cur ? previewUrl(cur, g, user.id, t.locale) : null,
    chat: chat.messages,
    ...(await counter(user)), dailyTurns: (await allowanceFor(user)).daily, provider: await providerName((await allowanceFor(user)).pool), resting: await restingUntil((await allowanceFor(user)).pool), busy: await isBusy(g.id),
    // The running build as this viewer sees it (its message and what it said so far), and how the last one ended.
    turn: await publicTurn(g.id, user), lastTurn: await lastTurn(g.id, user),
    shareText: shareText(t, grownup), shareUrl: `/g/${g.slug}`, shareOptions: [...(await sharingOptions(owner, g)), ...(games.legacyWide(g) && g.status === 'published' ? [g.visibility] : [])], publicGames: config.publicGames, shareDefault: shareDefault(owner), classShare: await classShare(g, g.owner_id),
    // A grown-up builder's game: "My grown-up connections" for 'friends', a hint under each choice, and the name a public
    // game is credited to (shown to the grown-up only; never their children's names).
    // seePlans: the out-of-messages card links to /plans only while that page is open (family pages on) and this grown-up's
    // own family plan doesn't already cover their Builder messages.
    grownup: grownup ? { name: owner.display_name, seePlans: !!req && familiesOn(req) && isGrownup(user) && !(await familyOf(user.id)) } : null,
    uploads: { limits: LIMITS, used: (await listUploads(g.id)).length },
    // Speech to text (services/stt.js): only when the owner turned it on; the page hides the mic otherwise.
    // Not while the Builder is off for this account (a grown-up or teacher turned it off): no voice leaves the site then.
    // live: words show while the kid speaks (services/stt-live.js), unless STT_LIVE=0; the page records and uploads otherwise.
    // The preview may listen for loudness (services/mic-games.js): any version the builder makes can start using it.
    loud: builderMicOn(),
    mic: sttEnabled() && user.builder_enabled ? { maxMs: config.sttMaxSeconds * 1000, maxBytes: config.sttMaxBytes, live: liveEnabled(), ...(liveEnabled() ? { rate: RATE[config.sttProvider] } : {}) } : null,
    grownUpLink: await grownUpLinkHint(req, user),
    // The daily-limit card's offer (builder/upsell.js): a plan or a Spark Pack, asked of a child's grown-up; never a price.
    upsell: await upsellFor(user, req),
    // Oomba Live: the Studio's one live line for the current version (liveClassState). Read again after every build and
    // every new version (public/js/studio.js), so it always says where this version stands.
    liveClass: liveOn() && cur ? await liveClassState(user, g, cur, t, chat.state) : null,
    // A classroom activity (Oomba Canvas): one line under the safety line, with its fixed switch (canvasLineState).
    canvasLine: cur ? canvasLineState(cur, t, chat.state, { game: await CB.docksIn(user, g) }) : null,
    // The Activity panel (public/js/activity-panel/): a classroom activity's data, edited without a Builder message.
    activity: cur ? activityPanelState(user, g, cur, t) : null,
  };
}
/**
 * The Activity panel's start (routes/activity-panel.js saves it): the version it edits (base), its data block, the kit
 * it pins now, the kit and Oomba Figures files the panel uses for its own checks and thumbnails, and the "As a student"
 * preview (no teacher controls, no answer key). null for anything that is not an Oomba Canvas activity.
 */
export function activityPanelState(user, g, cur, t) {
  const p = panelOf(cur.html); if (!p) return null;
  const fv = figureLibs(cur.html)['oomba-figures'];
  return { base: cur.id, number: cur.number, kit: p.kit, latest: PANEL_KIT, data: p.data, kitSrc: canvasSrc(PANEL_KIT), figures: fv ? figSrc('oomba-figures', fv) : null, figurePacks: fv ? Object.keys(FIG_PACKS[fv] || {}).map(p => figPackSrc(p, fv)) : [], studentPreview: previewUrl(cur, g, user.id, t.locale, true) };
}
/**
 * The live line: one of
 *   'host'    live-ready and the published version too: "Ready to host live" and Host for those who can host (a
 *             teacher, a grown-up, the admin); a kid reads "A teacher or grown-up can host this live" and never gets Host
 *   'publish' live-ready, not published (or the published version is not): "Publish it to host it live"
 *   'fix'     it loads the live pack but the check fails: "Live, but needs a fix: <the check's first reason>" and Fix it
 *   'off'     not a live game: "Make it a live game" (a fixed Builder message), or, where it cannot be live (a
 *             ready-made 3D world, a tool for the board, the survey, the exit ticket: plan.js LIVE_NOT), why not
 * (public/js/studio.js renderActs: one "📡 Live game" button in Spark yellow for the first three, plain for 'off')
 * state: the Builder's saved state (state.play: the setup steps' "How will it be played?" and the kind of game).
 */
export async function liveClassState(user, g, cur, t, state = {}) {
  const chk = checkLiveHtml(cur.html), first = chk.issues.find(i => i.level === 'fail');
  const loads = /\/packs\/live\.js/.test(cur.html), published = await gameLiveReady(g), canHost = await liveCanHost(user);
  const play = (state && state.play) || null;
  // (the arcade side off: a plain classroom game has no live play; a game made on the Oomba Kit before still can)
  // (a class game on the canvas, plan.js columnGame, says what any classroom game says, not "Classroom activities...")
  const not = liveNotOfPage(cur.html, state);
  const line = chk.ready ? (published ? 'host' : 'publish') : loads ? 'fix' : 'off';
  return {
    line, ready: chk.ready, started: loads, issue: loads && first ? t(`live.check.${first.code}`) : '', published, canHost,
    host: `/live?game=${g.id}`, ask: t('live.entry.studioAskText'), fixAsk: first ? t('live.entry.studioFixText', { issue: t(`live.check.${first.code}`) }) : '',
    why: line === 'off' && not ? t(`buildSetup.play.why.${not}`) : '', chose: play ? play.how : '',
    // offer: "Make it a live game" is shown only where live play can work (docs/decisions.md "Builder in the chat and
    // Studio: audit 5 fixes"): a game that cannot be live (a plain classroom game while the arcade side is off, a
    // ready-made 3D world, a tool for the board, the survey) gets no button, never an offer that only says why not.
    offer: !(line === 'off' && not),
  };
}

/**
 * The Studio's classroom line (docs/decisions.md "Classroom activity vs Arcade game"; the two names, "Students' Home:
 * recheck fixes (1 Dec)"): for a version that is an Oomba Canvas activity, "Classroom lesson · results go to Progress"
 * (the hands-on canvas each student works through, the Builder's Classroom lesson) or "Classroom activity · on the board"
 * (the whole room), and "Make it an arcade game"; for an arcade game that came from a class's setup steps
 * (state.fromClass), "Make it a classroom lesson". Each switch is a fixed Builder message in the builder's language
 * (prompt.js wantsCanvas knows them), like "Make it live".
 */
export function canvasLineState(cur, t, state = {}, { game = false } = {}) {
  if (canvasVersion(cur.html)) {
    const board = /"board"\s*:\s*true/.test(cur.html);
    // A class game for column arithmetic built on the canvas (plan.js columnGame: the teacher asked for a game): "Class
    // game · results go to Progress", never "Classroom activity" (docs/decisions.md "Builder: audit 5 fixes").
    if (state && state.classGame && !board) return { kind: 'game', label: t('studio.canvasLine.game'), button: '', ask: '' };
    // While the arcade is hidden (ARCADE off, services/game-focus.js) the line has no "Make it an arcade game" switch,
    // and nothing to tell it apart from, so it says game, as the Oomba chat does (game: also a game made in the chat,
    // docked in Studio; docs/decisions.md "Builder in the chat and Studio: audit 5 fixes").
    if (!config.arcade || game) return { kind: 'activity', label: t(board ? 'studio.canvasLine.gameBoard' : 'studio.canvasLine.game'), button: '', ask: '', game: true };
    return { kind: 'activity', label: t(board ? 'studio.canvasLine.board' : 'studio.canvasLine.activity'), button: t('studio.canvasLine.toArcade'), ask: t('studio.canvasLine.toArcadeAsk') };
  }
  if (state && state.fromClass) return { kind: 'arcade', label: t('studio.canvasLine.arcade'), button: t('studio.canvasLine.toCanvas'), ask: t('studio.canvasLine.toCanvasAsk') };
  return null;
}

// ---------------------------------------------------------------- pages
/** The Builder chip on a "My games" card: building, ready, a question, or stopped (text and emoji, never colour alone). */
const BUILD_TONE = { building: 'warn', ready: 'good', question: 'good', stopped: 'bad' };
const BUILD_ICON = { building: '🛠️', ready: '✨', question: '💬', stopped: '⚠️' };
const buildChip = (st, t) => (st ? html`<span class="stchip ${BUILD_TONE[st]}">${ico(BUILD_ICON[st], { size: 16 })} ${t(`build.status.${st}`)}</span>` : '');

/**
 * The shelf of Build (and of Teaching tools' My library and Find Oomba lessons, routes/tools-home.js, at base '/tools'):
 * the context routes/game-shelf.js draws My library, the folders and Find Oomba from. One context for both pages, so
 * Teaching tools shows exactly what Build showed (docs/decisions.md "Teaching tools holds Build and My library").
 */
export async function buildShelfCtx(req, base = '/build') {
  const t = req.t;
  const news = await turns.buildStatus(req.user.id);
  // A game nothing was built in yet (no version and nothing ever sent to its Builder: "I'll just describe it" left before
  // the first message) is not a draft to list; it shows once a build has started (docs/decisions.md "Builder in the chat
  // and Studio: audit 6").
  const mine = await games.myGames(req.user.id, 100, { started: true });
  const staff = await S.isSchoolStaff(req.user);
  const status = async g => { const s = await studioStatus(g, t); return html`<div class="mg-status"><span class="stchip ${s.tone}">${s.label}</span>${buildChip(news.get(g.id), t)}${g.pending_version_id ? html`<span class="stchip warn">${ico('⏳', { size: 18 })} ${t('build.updateWaiting')}</span>` : ''}</div>
        ${g.review_note ? html`<p class="mg-note">${ico('💬', { size: 18 })} ${t('game.reviewer', { note: g.review_note })}</p>` : ''}
        <p class="small muted">${t('build.changed', { when: req.fmt.ago(g.updated_at) })}</p>`; };
  // The folder shelf (docs/decisions.md "Folders in a sidebar, on Build and the class page"), for every builder, kids and
  // students too (their own folders, as before); Assign is for school staff, sharing and colleagues' folders only come
  // with a school one is staff of. The picked folder is in the address (?folder=); public/js/shelf.js swaps the right
  // side in place.
  // My library's game rows on Build (a grown-up's or teacher's Build has no All my games now: docs/decisions.md "My
  // library: no All my lessons row, drag into collections (29 Nov)") keep the Builder's news: building, ready, a question,
  // an update waiting, the reviewer's note.
  const chips = g => { const c = [buildChip(news.get(g.id), t), g.pending_version_id ? html`<span class="stchip warn">${ico('⏳', { size: 18 })} ${t('build.updateWaiting')}</span>` : ''];
    return c.some(x => String(x)) || g.review_note ? html`<div class="mg-status ml-chips">${c}</div>${g.review_note ? html`<p class="mg-note">${ico('💬', { size: 18 })} ${t('game.reviewer', { note: g.review_note })}</p>` : ''}` : ''; };
  return { kind: 'build', base, folders: true, staff, adult: await shelfOn(req.user), mine, allCount: mine.length, status, chips,
    top: base === '/build' ? html`<p class="build-hero build-hero-compact"><b>${t('build.hero.heading')}</b> <span>${t('build.hero.text')}</span></p>` : '' };
}

router.get('/build', requireBuilder, async (req, res) => {
  const t = req.t;
  // School staff have no Build page: Teaching tools holds it (routes/tools-home.js; docs/decisions.md "Teaching tools
  // holds Build and My library"). Its address, bookmarks and links already sent keep working: /build opens Make, and
  // /build?view=library, ?view=oomba and ?folder= open the same view there, with the rest of the query kept.
  if (await S.isSchoolStaff(req.user)) {
    const qs = new URLSearchParams(Object.entries(req.query).filter(([, v]) => typeof v === 'string')).toString();
    return res.redirect(302, qs ? `/tools?${qs}` : '/tools');
  }
  // Students and kids: Study tools holds what they make (routes/study.js; docs/decisions.md "Students: Home, Study tools,
  // Me (30 Nov)"): /build opens My activities there, its query (?folder=, ?view=) kept.
  if (await studyFor(req.user)) {
    const qs = new URLSearchParams(Object.entries(req.query).filter(([, v]) => typeof v === 'string')).toString();
    return res.redirect(302, qs ? `/study/mine?${qs}` : '/study/mine');
  }
  const opts = { title: t('nav.build'), active: 'build', head: raw(`<link rel="stylesheet" href="/css/studio.css?v=${VERSION}">`), scripts: ['/js/build.js'] };
  const ctx = await buildShelfCtx(req);
  if (shelfRedirect(req, res, ctx) || (await shelfReply(req, res, ctx))) return;
  // School staff build lessons (build.titleForTeachers, docs/decisions.md "Teachers say lessons"); kids build games.
  const body = html`<div class="pagehead"><h1>${ico('🛠️', { size: 36 })} ${t('build.title')}</h1></div>${await shelf(req, ctx)}`;
  await page(req, res, { ...opts, body, scripts: ['/js/build.js', '/js/shelf.js'] });
});

/** Studio's Back link: "← My library" (Teaching tools' My library tab) for school staff, "← My activities" (Study
 *  tools) for students and kids, "← My games" (Build) for everyone else. */
const studioBack = async req => ((await S.isSchoolStaff(req.user)) ? { back: '/tools?view=library', backLabel: req.t('myLibrary.title') } : (await studyFor(req.user)) ? { back: '/study/mine', backLabel: req.t('study.tabs.mine') } : { back: '/build', backLabel: req.t('home.rails.mine') });
router.get('/studio/:id', requireBuilder, async (req, res) => {
  const t = req.t;
  const g = await loadEditable(req, res, { api: false }); if (!g) return;
  if (req.user.id === g.owner_id) await turns.markSeen(g.id);   // the owner sees how the last build ended: no more "Ready" news
  const state = await studioState(req.user, g.id, t, req);
  // A teacher who builds in the Oomba chat, on their own game: the chat docks in place of the Builder column (one chat
  // per page; docs/decisions.md "Builder in the chat (phase 3): Oomba in Studio"). Kids and everyone else: unchanged.
  const dock = await CB.docksIn(req.user, g);
  if (dock) state.dock = true;
  // Pro quality for everyone (a student included): "for teachers" only when they are one.
  const proKey = (await isSchoolStaff(req.user)) || !(await isTrustedOnlyAsAll(req.user)) ? 'studio.chat.proIncluded' : 'studio.chat.proIncludedAll';
  // Opened from a lesson's build step: a strip back to that lesson (where Hand in is).
  const step = await lessonStepOf(req.user, g.id);
  // The microphone is allowed on this page only (the game frame never gets it): for speech to text, and for the preview's
  // loudness (a game that uses BRB.loudness: this page listens after a tap and passes the preview one number at a time).
  if (state.mic || state.loud) res.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=(), interest-cohort=()');
  const body = html`
  <div class="studio" id="studio">
    <div class="st-top">
      <button class="st-iconbtn" type="button" id="st-icon" aria-label="${t('studio.top.icon')}">${g.icon}</button>
      <label class="sr-only" for="st-title">${t('studio.top.name')}</label>
      <input class="st-title" id="st-title" maxlength="60" value="${g.title}" dir="auto" autocomplete="off" spellcheck="false">
      <div class="st-actions" role="toolbar" aria-label="${t('studio.top.tools')}">
        <button class="iconbtn" type="button" id="st-save"><span class="emo">${ico('💾', { size: 20 })}</span>${t('studio.top.save')}</button>
        <button class="iconbtn" type="button" id="st-history"><span class="emo">${ico('🕘', { size: 20 })}</span>${t('studio.top.versions')}</button>
        <button class="iconbtn" type="button" id="st-settings"><span class="emo">${ico('⚙️', { size: 20 })}</span>${t('studio.top.settings')}</button>
        <button class="iconbtn" type="button" id="st-share"><span class="emo">${ico('🔗', { size: 20 })}</span>${t('game.share')}</button>
        <button class="btn btn-hot st-publish" type="button" id="st-publish">${ico('🚀', { size: 18 })} ${t('studio.top.publish')}</button>
      </div>
    </div>
    ${step ? html`<div class="st-lesson" id="st-lesson">${ico('📚', { size: 18 })} ${t('studio.lesson.step', { title: step.title || t('lessons.kinds.build') })} <a class="btn btn-sm" href="${step.href}">← ${t('studio.lesson.back')}</a> <a class="btn btn-sm" href="${step.href}">${ico('📤', { size: 18 })} ${t('studio.lesson.handIn')}</a></div>` : ''}
    <div class="st-live" id="st-live" aria-live="polite"></div>
    <p class="sr-only" id="st-steps-live" aria-live="polite" aria-atomic="true"></p>
    <div class="st-main">
      ${dock ? html`<section class="st-dock" id="st-dock" aria-label="${t('studio.dock.label')}"></section>` : ''}
      <section class="st-chat" aria-label="${t('studio.chat.label')}"${dock ? raw(' hidden') : ''}>
        <div class="st-chat-head">
          <span class="st-bot" aria-hidden="true">${ico('🤖', { size: 24 })}</span><b>${t('studio.chat.builder')}</b>
          <span class="st-turns" id="st-turns"${t.own('js.studio.turnsLeftToday') ? '' : html` data-class-en`}></span>
          ${(await trustedMaker(req.user))
            ? html`<span class="st-pro st-pro-incl" id="st-pro-incl" title="${t(proKey)}">${ico('✨', { size: 18 })} ${t('studio.chat.pro')} <span aria-hidden="true">✓</span><span class="sr-only">: ${t(proKey)}</span></span>`
            : html`<button class="st-pro" type="button" id="st-pro" aria-pressed="false" title="${t('studio.chat.proTitle')}">${ico('✨', { size: 18 })} ${t('studio.chat.pro')}</button>`}
        </div>
        <div class="st-log" id="st-log" role="log" aria-live="polite"></div>
        <form class="st-compose" id="st-compose" autocomplete="off">
          <div class="st-limit" id="st-limit" role="status"${t.own('js.studio.limitCard.heading') ? '' : html` lang="en" dir="ltr"`} hidden></div>
          <div class="st-attach" id="st-attach" hidden></div>
          ${config.arcade || state.kit2 || state.theme ? themePicker(t, state.theme, state.kit2, !!state.current) : ''}
          <div class="st-row">
            <button class="st-clip" type="button" id="st-clip" aria-label="${t('studio.chat.attach')}" title="${t('studio.chat.attach')}">${ico('📎', { size: 18 })}</button>
            <input type="file" id="st-file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json">
            <label class="sr-only" for="st-input">${t('studio.chat.inputLabel')}</label>
            <textarea class="st-input" id="st-input" rows="1" maxlength="2000" dir="auto" placeholder="${t('studio.chat.placeholder')}" data-short="${t('studio.chat.placeholderShort')}"></textarea>
            ${state.mic ? html`<button class="st-mic" type="button" id="st-mic" aria-pressed="false" aria-describedby="st-mic-status" aria-label="${t('studio.mic.start')}" title="${t('studio.mic.start')}" hidden><span class="st-mic-ico" aria-hidden="true">${ico('🎤', { size: 18 })}</span></button>` : ''}
            <button class="btn btn-primary st-send" type="submit" id="st-send">${t('chat.thread.send')}</button>
          </div>
          ${state.mic ? html`<p class="st-mic-status" id="st-mic-status" role="status" aria-live="polite"></p><p class="sr-only" id="st-mic-said" aria-live="polite" aria-atomic="true"></p>` : ''}
        </form>
      </section>
      <section class="st-preview" aria-label="${t('studio.preview.label')}">
        <div class="st-prev-head">
          <div class="seg" role="group" aria-label="${t('studio.preview.size')}">
            <button type="button" data-size="phone" aria-pressed="true">${ico('📱', { size: 18 })} ${t('studio.preview.phone')}</button><button type="button" data-size="tablet" aria-pressed="false">${t('studio.preview.tablet')}</button><button type="button" data-size="landscape" aria-pressed="false">↔️ ${t('studio.preview.sideways')}</button><button type="button" data-size="laptop" aria-pressed="false">${t('studio.preview.laptop')}</button>
          </div>
          <span class="st-prev-tools"><button class="btn btn-sm" type="button" id="st-reload">↻ ${t('studio.preview.reload')}</button><button class="btn btn-sm" type="button" id="st-full">⛶ ${t('play.fullScreen')}</button></span>
        </div>
        <div class="st-stage" id="st-stage" dir="ltr"><div class="st-device" id="st-device" data-size="phone">
          <iframe id="st-frame" title="${t('studio.preview.label')}" sandbox="${SANDBOX}" allow="fullscreen; autoplay" allowfullscreen referrerpolicy="no-referrer" ${state.preview ? raw(`src="${state.preview}"`) : ''}></iframe>
          <div class="st-empty" id="st-empty" dir="${req.dir}" ${state.preview ? raw('hidden') : ''}><div class="emo">${ico('🎨', { size: 56 })}</div><p><b>${t('studio.preview.emptyTitle')}</b></p><p>${t('studio.preview.emptyText')}</p></div>
        </div></div>
        <div class="st-safety" id="st-safety" aria-live="polite"></div>
      </section>
    </div>
  </div>
  ${jsonData('page-data', { ...state, icons: ICONS, categories: games.CATEGORIES.map(([k, i]) => [k, i, categoryLabel(k, t)]), covers: games.COVERS })}`;
  await page(req, res, { title: t('studio.title', { title: g.title }), active: 'build', ...(await studioBack(req)),  body, bodyClass: dock ? 'studio-page studio-docked' : 'studio-page', ...(dock ? { companion: 'studio' } : {}), head: raw(`<link rel="stylesheet" href="/css/studio.css?v=${VERSION}"><link rel="stylesheet" href="/css/activity-panel.css?v=${VERSION}">`), scripts: ['/js/studio.js'], i18n: ['js.activityPanel', ...(state.loud ? ['js.loudness'] : [])] });
});

// ---------------------------------------------------------------- APIs
// "Ask my grown-up" on the daily-limit card (builder/upsell.js askTarget): a child with a linked grown-up and no message
// left today asks for more building; the grown-up sees it on /family. One open ask per child (services/sparks.js).
router.post('/api/studio/ask-grownup', requireBuilder, rateLimit('builder-ask', 6, 3600e3), async (req, res) => {
  const target = await askTarget(req.user, req);
  if (!target) return res.status(404).json({ error: req.t('errors.api.notFound') });
  const r = await sparks.ask(req.user, target.fid, target.kind);
  if (!r.ok) return res.status(404).json({ error: req.t('errors.api.notFound') });
  res.json({ ok: true, already: r.already });
});
router.post('/api/studio/new', requireBuilder, rateLimit('studio-new', 30, 3600e3, 'studio.api.tooManyGames'), async (req, res) => {
  const t = req.t;
  const key = String((req.body || {}).template || '');
  // A 3D world card: the Kit 2 starter in that world (the world must be a shipped one; the hero is the world's first).
  const world = key === 'oomba3d' ? String((req.body || {}).world || '') : '';
  // (the classroom activity starter too: /build/new's "I’ll just describe it" with Classroom activity picked)
  if (key === 'oomba3d' ? !WORLD_IDS.includes(world) : key && !TEMPLATE_KEYS.includes(key) && !CANVAS_TEMPLATE_KEYS.includes(key)) return res.status(400).json({ error: t('studio.api.pickStarter') });
  // The arcade side off: no new game on a kit template or in a 3D world (an empty game or a classroom lesson only).
  if (!config.arcade && key && !CANVAS_TEMPLATE_KEYS.includes(key)) return res.status(400).json({ error: t('studio.api.pickStarter') });
  if (!req.user.builder_enabled) return res.status(403).json({ error: t('studio.api.buildingOff') });
  // /build/new's "I'll just describe it" with Classroom activity picked (describe: 'activity'): an empty game named as
  // every new game is ("My new game", in the builder's language), no saved starter, and the Builder state keeps the
  // plan its first message builds with (runner.submit state.start: the activity kind, chat: true, so the canvas starter
  // is a draft and the first save is Version 1). Until then it is not listed on /build. It saved the canvas starter as
  // version 1 of a "Classroom activity" (Equivalent fractions) draft before (docs/decisions.md "Builder in the chat and
  // Studio: audit 6").
  if (String((req.body || {}).describe || '') === 'activity' && !key) {
    const g = await games.createGame(req.user.id, { title: t('studio.newGameTitle'), icon: '🎮', cover: games.COVERS[Math.floor(Math.random() * games.COVERS.length)] });
    await saveChat(g.id, req.user.id, { messages: [], state: { start: { kind: 'activity', chat: true } } });
    await audit(req.user.id, 'game.create', g.id, { describe: 'activity' });
    return res.json({ ok: true, id: g.id, url: `/studio/${g.id}` });
  }
  if (!key) {
    const g = await games.createGame(req.user.id, { title: t('studio.newGameTitle'), icon: '🎮', cover: games.COVERS[Math.floor(Math.random() * games.COVERS.length)] });
    await audit(req.user.id, 'game.create', g.id, {});
    return res.json({ ok: true, id: g.id, url: `/studio/${g.id}` });
  }
  const w = world ? worldById(world) : null, wTitle = w ? t(`studio.worlds.names.${w.id}`) : '';
  const info = w ? { ...(await templateInfo(key)), title: wTitle, description: '', icon: worldLook(w.id)[0], cover: worldLook(w.id)[1] } : await templateInfo(key);
  const { html: tpl } = await templateHtml(key, w ? { world: w.id, hero: heroFor(w.id, ''), title: wTitle } : undefined);
  const g = await games.createGame(req.user.id, { title: info.title, icon: info.icon, cover: info.cover, category: info.category, description: info.description, players_max: info.players || 1, tags: w ? `3d,${w.id}` : key });
  const { html: clean } = sanitizeGameHtml(tpl);
  const report = scanVersion(clean);
  await games.addVersion(g.id, clean, { notes: t('studio.startedFrom', { title: info.title }), createdBy: req.user.id, safetyStatus: report.status, safetyReport: report });
  await audit(req.user.id, 'game.create', g.id, { template: key });
  res.json({ ok: true, id: g.id, url: `/studio/${g.id}` });
});

router.get('/api/studio/:id', requireBuilder, async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  res.json(await studioState(req.user, g.id, req.t, req));
});

// The Builder chat. Body: { text, pro, uploads, cid, continueOf?, detach?, plan? }.
//   plan: the choices of the setup steps (/build/new, builder/plan.js), for a game's first build only: the message is
//     then the plan's own sentence (made here, in the builder's language) and goes through the same checks as typed text.
//   detach: true (the Studio page): starts the build and answers at once, 202 { ok, turn: { id, status } }, or an error
//     as JSON ({ error, code }: 400 empty, 403 disabled, 409 cantContinue, 429 tooMany / limit, 503 restarting).
//     The page follows the build on GET /live. A retried message (the same cid) gets the same build back.
//     While the game builds, a message is a follow-up of that build (runner.js): 200 { followUp: { id, cid, status },
//     left, turnsLeft } or 200 { refused: { category, message, suggestion } }; 409 notYours / uploads, 429 cap /
//     refusedCap. If the build ended meanwhile, the message starts the next build (202).
//   no detach (pages loaded before builds ran on their own, and scripts): text/event-stream with every event of the
//     build, ending after 'done'. A game that is already building answers builder.errors.busy, as it always did.
// The build never stops when the request does: a page closed while its POST is on the way still gets its message built.
router.post('/api/studio/:id/chat', requireBuilder, rateLimit('builder', 20, 60e3, 'studio.api.builderBreak'), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  const b = req.body || {};
  // Shutting down: nothing is stored, and the page keeps the message (runner.drain).
  if (builderLife.draining) return res.status(503).json({ error: req.t('studio.api.restarting'), code: 'restarting' });
  // A game's first build (no saved version yet: /build/new's Open the Builder, or a first message typed here) makes ONE
  // version, as a chat build does (runner.submit one, builder/tools.js buildVersion): its first save adds Version 1 and
  // every later save of that pass (the automatic playtest's fix rounds, a second edit, a follow-up read in the same
  // build) replaces it, so a fresh draft never reads "Version 3 of 3" for one pass (docs/decisions.md "Studio builds in
  // the Oomba chat; one version for a first build (3 Dec 2026)"). Later builds keep a version per save, as before.
  const opts = { user: req.user, game: g, text: b.text, pro: !!b.pro, uploadIds: b.uploads, cid: b.cid, continueOf: b.continueOf, t: req.t, plan: b.plan, one: !g.current_version_id };
  if (b.detach) {
    const first = !g.current_version_id && !(await isBusy(g.id)) && !b.continueOf;
    const r = await submit(opts);
    if (first && r.status === 202 && r.job && !r.retried) await chatFollows(req, g, r.job);
    return res.status(r.status).json(r.body);
  }
  live.sseHeaders(res);
  const send = (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
  try {
    const r = await submit({ ...opts, compat: true });
    if (r.job) { await live.open(req, res, g, { compat: true, job: r.job }); return; }   // ends after 'done' (or at sign-out)
    send('error', { message: r.body.error });
  } catch {
    send('error', { message: req.t('studio.api.wentWrong') });
  }
  send('done', await counter(req.user.id)); res.end();
});

/** A game's first build started here (/build/new's Open the Builder), for a teacher whose Oomba chat docks in Studio:
 *  a new conversation for it, where its progress shows on the chat's own build card (docs/decisions.md "Studio builds
 *  in the Oomba chat; one version for a first build (3 Dec 2026)"). Without the chat (kids, a teacher without the
 *  Teacher plan, building in the chat off) nothing changes: Studio shows the build as it always did. Never fails the
 *  build: if the chat cannot take it (Oomba is answering, too many cards), Studio's own progress still shows. */
async function chatFollows(req, g, job) {
  try {
    if (!(await CB.docksIn(req.user, g))) return;
    const r = await CO.reset(req.user); if (!r.ok) return;
    await CO.ensureChat(req.user);
    await CB.followBuild(req.user, g.id, job, req.locale || 'en');
  } catch (e) { log('error', 'studio build not followed in the chat', { game: g.id, error: e.message }); }
}

// The live view of this game's builds for one Studio tab (builder/live.js): hello { now, turn }, the replay of the running
// build, caughtup, then live events; it stays open between builds. A background request: it never keeps a sign-in awake.
router.get('/api/studio/:id/live', requireBuilder, rateLimit('studio-live', 40, 60e3), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  await live.open(req, res, g);
});

router.post('/api/studio/:id/meta', requireBuilder, rateLimit('studio-meta', 60, 60e3), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  const t = req.t;
  const b = req.body || {}; const f = {};
  for (const [k, max] of [['title', 60], ['description', 600]]) {
    if (b[k] === undefined) continue;
    const c = cleanText(b[k], max, t); if (!c.ok) return res.status(400).json({ error: c.error, field: k });
    if (k === 'title' && !c.value) return res.status(400).json({ error: t('studio.api.nameIt'), field: 'title' });
    f[k] = c.value;
  }
  if (b.tags !== undefined) {
    const tags = String(b.tags).split(',').map(x => x.trim().toLowerCase().replace(/^#/, '')).filter(Boolean).slice(0, 8).join(',');
    const c = cleanText(tags, 200, t); if (!c.ok) return res.status(400).json({ error: c.error, field: 'tags' }); f.tags = c.value;
  }
  if (b.icon !== undefined) { if (!ICONS.includes(b.icon)) return res.status(400).json({ error: t('studio.api.pickIcon') }); f.icon = b.icon; }
  if (b.category !== undefined) { if (!games.CATEGORY_KEYS.includes(b.category)) return res.status(400).json({ error: t('studio.api.pickCategory') }); f.category = b.category; }
  if (b.cover !== undefined) { if (!games.COVERS.includes(b.cover)) return res.status(400).json({ error: t('studio.api.pickCover') }); f.cover = b.cover; }
  if (b.orientation !== undefined) { if (!games.ORIENTATIONS.includes(b.orientation)) return res.status(400).json({ error: t('studio.api.pickDirection') }); f.orientation = b.orientation; }
  if (b.players_max !== undefined) f.players_max = Math.max(1, Math.min(8, Math.round(+b.players_max || 1)));
  await games.updateMeta(g.id, f);
  res.json({ ok: true, state: await studioState(req.user, g.id, t, req) });
});

// Delete from "My games". Starter (seed) games stay: they belong to the site, not a builder.
router.post('/api/studio/:id/delete', requireBuilder, rateLimit('studio-delete', 20, 60e3), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  if (g.source === 'seed') return res.status(400).json({ error: req.t('studio.api.cantDeleteStarter') });
  await games.deleteGame(g.id);
  cancelBuild(g.id, 'deleted');   // a build in this game stops at once
  await audit(req.user.id, 'game.delete', g.id, { title: g.title, wasLive: g.status === 'published' });
  res.json({ ok: true });
});

// Restore and Save version wait while the Builder works, so its edits never land on a swapped version.
const builderWorking = async (req, res, g) => { if (!(await isBusy(g.id))) return false; res.status(409).json({ error: req.t('studio.api.builderWorking') }); return true; };
router.post('/api/studio/:id/restore', requireBuilder, rateLimit('studio-restore', 30, 60e3), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  if (await builderWorking(req, res, g)) return;
  const v = await games.restoreVersion(g.id, String((req.body || {}).versionId || ''), req.user.id);
  if (!v) return res.status(404).json({ error: req.t('studio.api.versionNotFound') });
  res.json({ ok: true, message: req.t('studio.api.restored', { number: v.number }), state: await studioState(req.user, g.id, req.t, req) });
});

// "Save version": a named checkpoint (a copy of the current version with the builder's note). History is never rewritten.
router.post('/api/studio/:id/save', requireBuilder, rateLimit('studio-save', 30, 60e3), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  if (await builderWorking(req, res, g)) return;
  const cur = await games.getVersion(g.current_version_id);
  const t = req.t;
  if (!cur) return res.status(400).json({ error: t('studio.api.buildFirst') });
  const c = cleanText((req.body || {}).note || '', 80, t); if (!c.ok) return res.status(400).json({ error: c.error });
  const notes = `⭐ ${t('studio.api.savedNote', { note: c.value || t('studio.api.savedDefault') })}`;
  // A classroom activity on an older Oomba Canvas moves to the newest kit when it is saved again (activity-data.js
  // upgradeCanvas: only its pinned tag changes, and only when the newest kit's self-test takes its data), scanned again
  // like every new page. The owner's fifth audit: "Save version" on a 1.5.0 activity said "Saved as version 4." and kept
  // playing 1.5.0 (docs/decisions.md "Builder: audit 5 fixes").
  const up = upgradeCanvas(cur.html), html = up ? sanitizeGameHtml(up).html : null, report = html ? scanVersion(html) : null;
  const v = html && report.status !== 'fail'
    ? await games.addVersion(g.id, html, { notes, createdBy: req.user.id, safetyStatus: report.status, safetyReport: report })
    : await games.addVersion(g.id, cur.html, { notes, createdBy: req.user.id, safetyStatus: cur.safety_status, safetyReport: JSON.parse(cur.safety_report || '{}') });
  res.json({ ok: true, message: t('studio.api.saved', { number: v.number }), state: await studioState(req.user, g.id, t, req) });
});

/** { visibility, classIds } from a publish/visibility request. classIds: for 'class' only, and then required (an array
 *  of class ids; the one-class dialog sends that one id). -> { vis, classIds } or { error }. */
function shareRequest(req) {
  const body = req.body || {};
  const vis = String(body.visibility || '');
  if (!games.VISIBILITIES.includes(vis)) return { error: req.t('studio.api.pickWho') };
  if (vis !== 'class') return { vis };
  if (!Array.isArray(body.classIds)) return { error: req.t('studio.api.pickClass') };
  return { vis, classIds: body.classIds };
}
// "Publish anyway" after the playthrough did not reach the end: an admin only (services/publish.js checks the role too).
const overrideOf = req => !!(req.body && req.body.override === true && req.user.role === 'admin');
const shareReply = async (req, res, g, r) => res.status(r.ok ? 200 : 400).json({ ...r, game: undefined, error: r.ok ? undefined : r.message, state: await studioState(req.user, g.id, req.t, req) });
// Publish the version being edited. Body: { visibility, classIds? } (classIds: the chosen classes, for 'class').
router.post('/api/studio/:id/publish', requireBuilder, rateLimit('studio-publish', 20, 60e3), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  const sr = shareRequest(req); if (sr.error) return res.status(400).json({ error: sr.error });
  await shareReply(req, res, g, await publish(req.user, g.id, sr.vis, { t: req.t, classIds: sr.classIds, override: overrideOf(req) }));
});
// Update an already-live game to the version being edited, at its current sharing level (a 'class' game keeps its classes).
router.post('/api/studio/:id/update', requireBuilder, rateLimit('studio-publish', 20, 60e3), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  const t = req.t;
  if (g.status !== 'published' || !g.published_version_id) return res.status(400).json({ error: t('studio.api.notLive') });
  // A request to share more widely is waiting (pending_visibility: public, school or class) while the game is live at
  // its current level: update the live game now AND send the new version for that check, so the builder's request is
  // not lost (and is never turned into a request for some other audience).
  const want = g.pending_version_id && (g.pending_visibility || 'public') !== g.visibility ? (g.pending_visibility || 'public') : null;
  let r = await publish(req.user, g.id, g.visibility, { t, override: overrideOf(req) });
  if (r.ok && want) {
    const p = await publish(req.user, g.id, want, { t, override: overrideOf(req) });
    // A grown-up's family or connections game: "more people" (their family or connections already have the update).
    const wide = want !== 'public' || g.visibility === 'family' || (g.visibility === 'friends' && isGrownup(await getUser(g.owner_id)));
    r = { ...p, ok: true, message: p.state === 'live' ? p.message : t(wide ? 'studio.api.updatedNowWaiting' : g.visibility === 'friends' ? 'studio.api.updatedFriends' : 'studio.api.updatedYou') };
  }
  await shareReply(req, res, g, r);
});
// Change who can play a live game (keeps the live version). Body: { visibility, classIds? } as for publish.
router.post('/api/studio/:id/visibility', requireBuilder, rateLimit('studio-publish', 20, 60e3), async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  const sr = shareRequest(req); if (sr.error) return res.status(400).json({ error: sr.error });
  await shareReply(req, res, g, await setVisibility(req.user, g.id, sr.vis, req.t, sr.classIds, { override: overrideOf(req) }));
});

// ---- Speech to text (services/stt.js). Raw body: one recorded clip (WebM, MP4/AAC or Ogg), at most
// STT_MAX_BYTES; X-Clip-Ms (required): its length as the page measured it. The real length is read from the clip itself
// (a page can lie about X-Clip-Ms) and must be within STT_MAX_SECONDS. Answers { text } (rude words starred) for the kid
// to check and edit; it is never sent to the Builder from here (Send screens it like typed text). The clip lives in
// memory for this request only: it is never written anywhere, and the log line has only its size, the time taken and
// the service. Caps: clips a minute per builder (memory), clips a day per builder and minutes a day for the whole site
// (SQLite, services/stt-usage.js), and the AI spending caps (the cost is recorded there). A clip that is refused before
// it reaches the service uses none of the daily caps.
const clockOf = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const tooLong = req => req.t('studio.mic.tooLong', { max: clockOf(config.sttMaxSeconds) });
const sttBody = (req, res, next) => express.raw({ type: () => true, limit: config.sttMaxBytes, inflate: false })(req, res, err => {
  if (!err) return next();
  const big = err.status === 413;
  res.status(big ? 413 : 400).json({ error: big ? tooLong(req) : req.t('studio.mic.failed'), code: big ? 'too_big' : 'bad' });
});
router.post('/api/studio/:id/transcribe', requireBuilder, async (req, res, next) => {
  if (!sttEnabled()) return res.status(404).json({ error: req.t('errors.api.notFound'), code: 'off' });
  // The Builder is off for this account: the voice is never sent to the outside service.
  if (!req.user.builder_enabled) return res.status(403).json({ error: req.t('studio.api.buildingOff'), code: 'builder_off' });
  const g = await loadEditable(req, res); if (!g) return;   // the owner (or an admin) only, before the clip is read
  if (!MIMES.includes(baseMime(req.get('content-type')))) return res.status(415).json({ error: req.t('studio.mic.failed'), code: 'type' });
  const hdr = req.get('x-clip-ms'); const ms = Number(hdr);
  if (!hdr || !Number.isFinite(ms) || ms < 0) return res.status(400).json({ error: req.t('studio.mic.failed'), code: 'bad' });
  if (ms > config.sttMaxSeconds * 1000 + 2000) return res.status(413).json({ error: tooLong(req), code: 'too_long' });
  // X-Live-Id: the clip of a live session that failed (services/stt-live.js), uploaded once instead. That session was
  // already counted as a clip (and its minute's turn), so this upload isn't; its seconds are, as the audio really goes
  // to the service again. A used, unknown or someone else's id is ignored: the upload counts like any other.
  req.sttFromLive = !!req.get('x-live-id') && (await consumeFallback(req.get('x-live-id'), req.user.id, g.id));
  // Clips a minute (fixed window, in memory), then the day's caps (kept in the database), before the clip is read.
  if (!req.sttFromLive && !allow(`stt:${req.user.id}`, config.sttPerMinute, 60e3)) return res.status(429).json({ error: req.t('studio.mic.tooFast'), code: 'fast' });
  // A fallback skips the builder's own daily cap (its clip was counted when the session opened), never the site's.
  const pool = (await allowanceFor(req.user)).pool;
  const why = req.sttFromLive ? await sttUsage.siteBlocked(pool) : await sttUsage.blocked(req.user.id, pool);
  if (why === 'daily') return res.status(429).json({ error: req.t('studio.mic.daily'), code: 'daily' });
  if (why) return res.status(503).json({ error: req.t('studio.mic.busy'), code: 'site' });
  next();
}, sttBody, async (req, res) => {
  let bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  req.body = null;   // the only other reference to the clip: nothing later (error handlers, logs) can see it
  if (bytes.length < 200 || !KINDS.includes(sniff(bytes))) return res.status(415).json({ error: req.t('studio.mic.failed'), code: 'type' });
  const size = bytes.length;
  const real = clipSeconds(bytes);
  if (real != null && real > config.sttMaxSeconds + 2) { bytes = null; return res.status(413).json({ error: tooLong(req), code: 'too_long' }); }
  // Counted at its real length, or (when that can't be read) at an estimate from its size that errs long.
  const seconds = countedSeconds(bytes, +req.get('x-clip-ms'));
  if (req.sttFromLive) await sttUsage.addSeconds(req.user.id, seconds, config.sttProvider, (await allowanceFor(req.user)).pool);
  else await sttUsage.record(req.user.id, seconds, config.sttProvider, (await allowanceFor(req.user)).pool);
  try {
    const r = await transcribe({ bytes, locale: req.locale || 'en' });
    bytes = null;
    log('info', 'speech to text', { bytes: size, seconds: Math.round(seconds), ms: r.ms, provider: r.provider, ...(req.sttFromLive ? { mode: 'fallback' } : {}), ...(req.get('x-live-why') ? { liveWhy: String(req.get('x-live-why')).replace(/[^a-z0-9-]/gi, '').slice(0, 32) } : {}) });
    if (!r.text) return res.json({ text: '', reason: 'nothing' });
    res.json({ text: r.text });
  } catch (e) {
    bytes = null;
    const code = e instanceof SttError ? e.code : 'provider';
    log('info', 'speech to text failed', { bytes: size, code });
    res.status(code === 'format' ? 415 : code === 'busy' ? 503 : 502).json({ error: req.t(code === 'busy' ? 'studio.mic.busy' : 'studio.mic.failed'), code });
  }
});

// ---- Uploads (inspiration pictures and files). Raw body: the file bytes; ?name= the file name.
router.post('/api/studio/:id/uploads', requireBuilder, rateLimit('studio-upload', 30, 60e3, 'uploads.tooFast'),
  express.raw({ type: () => true, limit: '6mb', inflate: false }), async (req, res) => {
    const g = await loadEditable(req, res); if (!g) return;
    try {
      const u = await saveUpload({ user: req.user, game: g, name: String(req.query.name || 'file'), bytes: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), t: req.t });
      res.json({ ok: true, upload: u });
    } catch (e) {
      if (e instanceof UploadError) return res.status(e.status).json({ error: e.message });
      throw e;
    }
  });
router.get('/api/studio/:id/uploads/:uid', requireBuilder, async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  const u = await getUpload(req.params.uid);
  if (!u || u.game_id !== g.id) return res.status(404).json({ error: req.t('errors.api.notFound') });
  let bytes = null; try { bytes = await readUpload(u); } catch { /* unreadable: as gone */ }
  if (!bytes) return res.status(404).json({ error: req.t('errors.api.notFound') });
  const mime = u.kind === 'text' ? 'text/plain; charset=utf-8' : u.mime; // never SVG or HTML
  res.set({
    'Content-Type': mime, 'Content-Disposition': `inline; filename="${encodeURIComponent(u.name)}"`, 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'Cache-Control': 'private, max-age=3600', 'Cross-Origin-Resource-Policy': 'same-origin',
  });
  res.send(bytes);
});
router.delete('/api/studio/:id/uploads/:uid', requireBuilder, async (req, res) => {
  const g = await loadEditable(req, res); if (!g) return;
  const u = await getUpload(req.params.uid);
  if (!u || u.game_id !== g.id) return res.status(404).json({ error: req.t('errors.api.notFound') });
  if (u.used_at) return res.status(400).json({ error: req.t('uploads.alreadySent') });
  await deleteUpload(u); res.json({ ok: true });
});
