// Shared UI components (server-rendered). Markup contracts used by public/js/*.js:
//  - live counts: any element with [data-live="<gameId>"] and a data-live-format gets its text updated every 30s by
//    app.js (it replaces the element's whole text, so never put data-live on anything else)
// Text comes from the request's language via current() (server/i18n); outside a request it is English.
import { html, raw, esc } from './html.js';
import { ico } from './icon.js';
import { current, tHtml } from '../i18n/index.js';
import { urlFor } from '../services/shots.js';
import { photoUrl } from '../services/photos.js';
import { OFFICIAL, GROWNUP_AVATAR, GROWNUP_COLOR } from '../auth.js';
import { config } from '../config.js';
import { faceMark } from './brand.js';
import { liveGameOf } from '../live/live-games.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Real screenshots of the launch games (made by `npm run covers`), keyed by slug -> cache-busting version.
const COVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/covers');
const COVER_SHOTS = new Map();
try { for (const f of fs.readdirSync(COVER_DIR)) if (f.endsWith('.jpg')) COVER_SHOTS.set(f.slice(0, -4), Math.round(fs.statSync(path.join(COVER_DIR, f)).mtimeMs).toString(36)); } catch { /* no covers yet */ }

export { BRAND, wordmark, appMark } from './brand.js';

const VIS_EMOJI = { private: '🔒', family: '🏠', friends: '👫', class: '🎒', school: '🏫', public: '🌍' };
/** "🔒 Only me" / "🏠 My family" / "👫 Friends" / "🎒 My class(es)" / "🏫 My school" / "🌍 Everyone" in the reader's language.
 *  count: how many classes a 'class' game is shared with ("My class" for one, "My classes" otherwise).
 *  grownup: the game's owner is a grown-up builder, whose 'friends' are "🤝 My grown-up connections". */
export function visLabel(v, t = current().t, count = 1, { grownup = false, official = false } = {}) {
  // PUBLIC_GAMES off: a player's game left at 'public' or 'school' from before reaches its maker's connections and classes only.
  if ((v === 'public' || v === 'school') && !official && !config.publicGames) return `🤝 ${t('vis.connectionsClasses')}`;
  // A class game that reaches no class right now (its builder left, or a teacher took it off): in effect only them.
  if (v === 'class' && count === 0) return `🔒 ${t('vis.onlyYouNow')}`;
  if (v === 'friends' && grownup) return `🤝 ${t('vis.connections')}`;
  return VIS_EMOJI[v] ? `${VIS_EMOJI[v]} ${t(`vis.${v}`, { count })}` : v;
}
/** A category's label in the reader's language. */
export const categoryLabel = (key, t = current().t) => t(`categories.${key}`);
/** A class or lesson grade as the teacher typed it: a plain number gets the word ('Grade 4' / 'Year 4'), anything
 *  else ('Year 4', 'K', '4–5') is shown as typed, so it never reads 'Grade Year 4'. */
export const gradeLabel = (t, g) => (!g ? '' : /^\d{1,2}$/.test(String(g).trim()) ? t('school.class.gradeN', { grade: String(g).trim() }) : String(g));

/** A player's picture: their profile photo when they have one, else their emoji on their colour. The photo URL itself
 *  decides per viewer (/avatars/<id>): friends, the player and admins get the photo, everyone else the emoji. */
export function avatar(u, size = 40) {
  if (!u) return '';
  // Grown-up accounts (older ones too, made with a random animal) show a plain person.
  const grownup = u.account_type === 'grownup' && !u.is_guest;
  const a = grownup ? GROWNUP_AVATAR : u.avatar || u.owner_avatar || '🙂', c = grownup ? GROWNUP_COLOR : u.color || u.owner_color || '#2f6bff';
  const photo = photoUrl(u);
  // The official account's picture is Oomba.
  if (!photo && u.username === OFFICIAL) return html`<span class="avatar" style="--s:${size}px;--c:var(--brand-mint)" aria-hidden="true">${faceMark()}</span>`;
  if (photo) return html`<span class="avatar has-photo" style="--s:${size}px;--c:${c}" aria-hidden="true"><img src="${photo}" alt="" loading="lazy" decoding="async" width="${size}" height="${size}"></span>`;
  return html`<span class="avatar" style="--s:${size}px;--c:${c}" aria-hidden="true">${a}</span>`;
}
/** "Signed in as Ana. Not you? Sign out" for shared classroom devices: one tap signs out and opens the sign-in page.
 *  withName: false where the name is already the page heading (the Me page); plain: just "Sign out" (a device of one's own). */
export function notYou(req, { withName = true, plain = false } = {}) {
  const t = req.t, u = req.user; if (!u) return '';
  return html`<form class="notyou small" data-api="/api/auth/logout"><input type="hidden" name="next" value="${plain ? '/' : '/login'}">${withName ? html`<span class="muted">${tHtml(t, 'layout.notYou.signedInAs', { name: html`<b><bdi>${u.display_name}</bdi></b>` })}</span>` : ''}<button class="notyou-btn" type="submit">${plain ? t('me.signOut.button') : t('layout.notYou.button')}</button></form>`;
}
export function livePill(g) {
  const { t } = current();
  return html`<span class="live" data-live="${g.id}" data-live-format="pill" ${g.playing ? '' : raw('hidden')}>${t('cards.playing', { count: g.playing || 0 })}</span>`;
}
/** A launch game's cover screenshot URL (cache-busted), or null. */
export const coverUrl = slug => (COVER_SHOTS.has(slug) ? `/covers/${slug}.jpg?v=${COVER_SHOTS.get(slug)}` : null);
/** A course's game in a "crew" list (the teacher pages of Number Quest, CS Quest and Cyber Defenders): its real cover
 *  screenshot when it has one (public/covers, `npm run covers`), the emoji only for a game that has none yet. */
export const crewArt = (slug, emoji) => {
  const src = coverUrl(slug);
  return src ? html`<img class="csq-crew-shot" src="${src}" alt="" loading="lazy" decoding="async" width="540" height="720">` : html`<span class="csq-crew-e" aria-hidden="true">${emoji}</span>`;
};
/** A game's cover: a real screenshot when there is one (launch games: public/covers; Studio games: the picture of the
 *  published version, or of the draft when draft is true, for the builder's own lists), otherwise the emoji art.
 *  eager: the page's main picture (the largest thing on screen at first): loaded at once, before other pictures. */
export async function coverArt(g, extra = '', { draft = false, eager = false } = {}) {
  const seed = g.source === 'seed' && g.slug ? COVER_SHOTS.get(g.slug) : null;
  const src = seed ? `/covers/${g.slug}.jpg?v=${seed}` : g.source !== 'seed' && g.id ? await urlFor(draft ? g.current_version_id : g.published_version_id) : null;
  if (src) return html`<div class="coverart has-shot cover-${g.cover || 'sunset'} ${extra}"><img src="${src}" alt="" ${eager ? raw('loading="eager" fetchpriority="high"') : raw('loading="lazy"')} decoding="async" width="540" height="720"><span class="shot-icon" aria-hidden="true">${g.icon || '🎮'}</span></div>`;
  return html`<div class="coverart cover-${g.cover || 'sunset'} ${extra}"><div class="art" aria-hidden="true">${g.icon || '🎮'}</div></div>`;
}
/** classPill: false inside a list that is all class games (the class page), where the "Class only" tag is just noise.
 *  byName: a name to credit instead of the owner's display name (the class page shows a teacher's real name). */
/** meta: a short extra line under the title (the Learn tab's "Math · Grades 1–5"). */
export async function gameCard(g, { showVis = false, classPill = true, byName = null, meta = null } = {}) {
  const { t, anon } = current();
  // Signed out (search engines included): no child's name. Only the official account's name is shown.
  const by = anon && g.owner_name !== OFFICIAL ? '' : byName || g.owner_display || g.owner_name || '';
  const label = by ? t('cards.gameBy', { title: g.title, name: by }) : g.title;
  const pill = g.visibility === 'class' && classPill && !showVis;
  // An Oomba Live mode (Quest Race, Would You Rather (Live)...): a "Live" badge, and its page says how to join.
  const liveMode = !showVis && liveGameOf(g);
  const aria = [label, pill ? t('cards.classOnly') : '', liveMode ? t('live.entry.badgeLong') : ''].filter(Boolean).join(' · ');
  return html`<a class="gcard${liveMode ? ' gcard-live' : ''}" href="/g/${g.slug}" aria-label="${aria}">
    <div style="position:relative">${await coverArt(g)}${livePill(g)}${liveMode ? html`<span class="live-badge" aria-hidden="true">${ico('📡', { size: 14 })} ${t('live.entry.badge')}</span>` : ''}${showVis ? html`<span class="vis-pill">${statusLabel(g)}</span>` : pill ? html`<span class="vis-pill vis-class">${ico('🎒', { size: 18 })} ${t('cards.classOnly')}</span>` : ''}</div>
    <div class="t">${g.title}</div>
    ${meta ? html`<div class="by gmeta">${meta}</div>` : ''}
    ${by ? html`<div class="by">${t('cards.by', { name: by })}</div>` : ''}
  </a>`;
}
/** A collection card (learn.js COLLECTIONS): like a game card, opening its subject page; meta: "3 activities · Grades 5-8". */
export function collectionCard({ href, title, emoji, cover, meta }) {
  return html`<a class="gcard gcard-collection" href="${href}" data-collection="${href}">
    <div style="position:relative"><div class="coverart cover-${cover}"><div class="art" aria-hidden="true">${emoji}</div></div></div>
    <div class="t">${title}</div>
    ${meta ? html`<div class="by gmeta">${meta}</div>` : ''}
  </a>`;
}
/** count: for a 'class' game, how many classes it is shared with ("My class" / "My classes"). */
export function statusLabel(g, t = current().t, count = 1, grownup = g.owner_type === 'grownup') {
  if (g.hidden_reason) return `⚠️ ${t('status.hidden')}`;
  if (g.status === 'in_review') return `⏳ ${t('status.inReview')}`;
  if (g.status === 'rejected') return `✏️ ${t('status.needsChanges')}`;
  if (g.status === 'suspended') return `⛔ ${t('status.suspended')}`;
  if (g.status !== 'published') return `📝 ${t('status.draft')}`;
  return visLabel(g.visibility, t, count, { grownup, official: g.source === 'seed' });
}
/** moreLabel: the words of the "more" link (default "See all"). */
/** lead: cards drawn before the games (the Science and Math Lab collection cards under Classroom tools). */
export async function rail({ title, games, more = null, id = null, emoji = '', moreLabel = null, lead = [] }) {
  if ((!games || !games.length) && !lead.length) return '';
  const { t } = current();
  const rid = id || `rail${++railN}`;
  const cards = [...lead, ...(await Promise.all((games || []).map(async g => await gameCard(g))))];
  return html`<section class="rail" aria-labelledby="${rid}-h">
    <div class="rail-head"><h2 id="${rid}-h">${emoji ? html`${ico(emoji, { size: 28, lazy: true })} ` : ''}${title}</h2>
      ${more ? html`<a class="more" href="${more}"${more.startsWith('/search') ? raw(' rel="nofollow"') : ''}>${moreLabel || t('cards.seeAll')}</a>` : ''}
      <div class="rail-arrows"><button type="button" data-rail="${rid}" data-dir="-1" aria-label="${t('cards.scrollBack', { title })}"><span class="flip" aria-hidden="true">←</span></button><button type="button" data-rail="${rid}" data-dir="1" aria-label="${t('cards.scrollForward', { title })}"><span class="flip" aria-hidden="true">→</span></button></div>
    </div>
    <div class="rail-track" id="${rid}" role="list">${cards.map(c => html`<div role="listitem">${c}</div>`)}</div>
  </section>`;
}
export async function cardGrid(games, { showVis = false, classPill = true, byName = null } = {}) {
  const cards = await Promise.all(
    games.map(async g => await gameCard(g, { showVis, classPill, byName: byName ? byName(g) : null }))
  );
  return html`<div class="cardgrid">${cards}</div>`;
}
export function emptyState({ emoji = '🌈', title, text = '', action = null }) {
  return html`<div class="empty"><div class="emo">${ico(emoji, { size: 56 })}</div><h3>${title}</h3>${text ? html`<p>${text}</p>` : ''}${action ? html`<a class="btn btn-primary" href="${action.href}">${action.label}</a>` : ''}</div>`;
}
export function personRow(u, { href = null, sub = '', right = '' } = {}) {
  return html`<a class="person" href="${href || '/u/' + u.username}">${avatar(u, 44)}<span style="flex:1;min-width:0"><span class="nm">${u.display_name || u.displayName || u.username}</span><br><span class="sub">${sub || html`<bdi>@${u.username}</bdi>`}</span></span>${right}</a>`;
}

/** "🛠️ Make a game" (the Builder): school staff have no Build tab, so My classes and Me keep it one tap away. */
export const makeGameBtn = t => html`<a class="btn" href="/tools"${t.own('school.teach.makeGame') ? '' : raw(' lang="en" dir="ltr"')}>${ico('🛠️', { size: 20 })} ${t('school.teach.makeGame')}</a>`;

/** "Jump to" chips for a long school or teacher page: [[id, label, count?]] (styles: .ajump in public/css/app.css, the
 *  same chips as the admin pages). A count shows only above 0. */
export const jumpNav = (t, items) => html`<nav class="chips ajump" aria-label="${t('school.jump.aria')}"><span class="ajump-l" aria-hidden="true">${t('school.jump.label')}</span>${items.filter(Boolean).map(([id, label, n]) => html`<a class="chip" href="#${id}">${label}${n ? html`&nbsp;<span class="badge">${n}</span>` : ''}</a>`)}</nav>`;

/** A student's name on a staff-only screen (the gradebook, lesson progress, answers to review, a student's page): the
 *  roster name with, beside it in grey, the name the student has in games and on the class screen (their Oomba Academy
 *  name), so a teacher can match the two. Never for a page a student or the projector sees: those keep the generated
 *  name alone. p: a row from S.roster ({ roster_name, display_name, username }). href: link the name (the student's page). */
export function staffStudentName(p, { href = null } = {}) {
  const { t } = current();
  const real = p.roster_name || '', gen = p.display_name || p.username || '';
  const main = html`<b dir="auto">${real || gen}</b>`;
  const alias = real && gen && real !== gen ? html` <span class="gname small muted" title="${t('gradebook.names.inGames')}"><span class="sr-only">${t('gradebook.names.inGames')}: </span><bdi>${gen}</bdi></span>` : '';
  return html`<span class="sname">${href ? html`<a href="${href}">${main}${alias}</a>` : html`${main}${alias}`}</span>`;
}

/** A "Find a name" box over a long list (public/js/schools.js hides the rows that don't match; nothing leaves the page).
 *  `target` is the id of the list or table; `toggle` an optional extra filter button ([label, data-only value]). Hidden
 *  until the script shows it, so a page without scripts has no dead control. */
export const nameFilter = (t, target, { placeholder = t('school.filter.label'), toggle = null } = {}) => html`<div class="namefilter" data-filter="${target}" hidden>
  <label class="sr-only" for="nf-${target}">${placeholder}</label><input class="input" type="search" id="nf-${target}" placeholder="🔎 ${placeholder}" autocomplete="off" enterkeyhint="search">
  ${toggle ? html`<button class="chip" type="button" aria-pressed="false" data-only="${toggle[1]}">${toggle[0]}</button>` : ''}
  <p class="small muted" data-filter-none hidden>${t('school.filter.none')}</p></div>`;
