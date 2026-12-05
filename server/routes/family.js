// Grown-up accounts and family links (docs/decisions.md "Paid plans", chunk 3; rules in server/services/family.js).
//   /grown-ups/signup|login  the old grown-up sign-up and sign-in: now /signup/parent and /login (redirects; /grown-ups
//                           itself is a 301 to /parents#families)
//   /family, /family/link   the grown-up's own pages
//   /family/add             "Add your kids": the step after sign-up and after paying (make an account, or link one)
//   /api/me/family/*        the child's side, from the "For grown-ups" panel on /me
//   /api/billing/*          the grown-up's plan (chunk 4): Checkout, the Customer Portal and the return page's status
// Everything here answers 404 while billing is off (no STRIPE_API_KEY), except that grown-up accounts stay fenced in and
// keep a small /family page with their language, password and Sign out (so a grown-up can always sign out).
//
// The fence (grownupGuard, before every other route): a grown-up account can play games, look after its family, build
// games (the Builder and Studio) and connect with other grown-ups (/family/connections and the friend-code APIs, which
// never join an adult and a child: services/friends.js), nothing else. It is a list of what they may open; everything
// else (chat, the kids' /friends page, profiles, classes, schools, admin, ...) is a 404, as if the page weren't there. Paying (chunk 4) is for grown-ups only, behind
// the same families gate, the billing tester rule while the key is a test key, and the password typed again.
import { Router } from 'express';
import { html, raw } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, notFound, tabKey as navLabel, VERSION } from '../views/layout.js';
import { avatar, notYou } from '../views/components.js';
import * as auth from '../auth.js';
import { audit, today, tx } from '../db.js';
import { config } from '../config.js';
import * as F from '../services/family.js';
import * as PV from '../services/homeroom-parents.js';
import * as funnel from '../services/funnel.js';
import * as S from '../services/stripe.js';
import * as C from '../services/checkout.js';
import { log } from '../services/log.js';
import { familyMonth, coveredChildren } from '../builder/usage.js';
import * as B from '../services/billing.js';
import * as sparks from '../services/sparks.js';
const { customerOf } = B;
import { rateLimit, allow, count, ipOf, loginLockKey, sharedAllow, sharedCount, sharedClear, sharedTry } from '../services/ratelimit.js';
import { tHtml, saveUserLang } from '../i18n/index.js';
import { saveUserTheme } from '../theme.js';
import { PARENT_GUIDES } from '../learn.js';
import { siteHost } from '../site.js';
import { SIGNUP, LOGIN, wantedNext, passwordPanel, signOutPanel, languagePanel, namePanel, appearancePanel, plansPanel } from './auth.js';
import { meGooglePanel, signupToken, noPasswordText } from './google.js';
import { googleEnabled } from '../oidc.js';
import { progress, SIGNUP_CSS } from '../views/onboarding.js';
import { LEGAL_UPDATED } from './info.js';
import { madeSees } from '../views/family-made.js';
import { deleteAccount, inSchoolOrClass } from '../services/account-delete.js';
import { cancel as cancelBuild } from '../builder/runner.js';
import * as friends from '../services/friends.js';
import * as games from '../services/games.js';
import { coverArt, statusLabel } from '../views/components.js';
import { liveOn } from '../services/classlive-sessions.js';
import * as team from '../services/team.js';
import { present as presentMessage } from '../services/chat.js';
import { signupAllowed } from '../services/signup-guard.js';
import { isUniqueViolation } from '../db/errors.js';

/** "Messages from the Oomba team" on the Family page, once the team ever wrote (also copies of what the team and a linked
 *  child said to each other). */
async function teamLink(req) {
  const t = req.t, row = await team.inboxRow(req.user, t, presentMessage);
  if (!row) return '';
  return html`<p class="notice teamlink"><a href="/chat/${auth.OFFICIAL}">${ico('📬', { size: 18 })} ${row.unread ? t('team.link.new', { count: row.unread }) : t('team.link.open')}</a></p>`;
}

export const router = Router();
const isApi = req => req.originalUrl.startsWith('/api/');
const nope = async (req, res) => (isApi(req) ? res.status(404).json({ error: req.t('errors.api.notFound') }) : await notFound(req, res));

// ---------------------------------------------------------------- the fence
// What a grown-up may open: game pages and play, search, the grown-up and info pages, signing in and out, their own
// password and theme, and the family routes. Game calls a play page makes (save, score, ...) are allowed; a grown-up's
// score is never stored (routes/games.js). There are no leaderboards anywhere (docs/decisions.md "No leaderboards").
// The parent pages' own links: the guides (/parents/<guide>), and the read-only age and subject pages (/learn/<slug>).
const GUIDE_PATHS = new RegExp(`^/parents/(${PARENT_GUIDES.map(g => g.slug).join('|')})$`);
const GROWNUP_GET = [/^\/(play)?$/, /^\/search$/, /^\/api\/(search|live|me|billing\/status|billing\/sparks\/status)$/, /^\/(g|play)\/[^/]+$/, /^\/(frame|shots|avatars)\/[^/]+$/,
  /^\/(parents|safety|terms|refunds|privacy|teachers)$/, GUIDE_PATHS, /^\/learn(\/[a-z0-9-]+)?$/, /^\/plans(\/schools(\/print)?)?$/, /^\/trial$/, /^\/grown-ups(\/(signup|login))?$/, /^\/family(\/(link|add))?$/, /^\/family\/account$/, /^\/me\/settings$/, /^\/family\/children\/(new|[^/]+\/data)$/, /^\/(login|signup|forgot|reset)$/,
  // The sign-up's steps (routes/onboarding.js send a signed-in grown-up on to /family) and Sign in with Google (the
  // family account page connects a Google account).
  /^\/signup\/(kid|parent|teacher)(\/[a-z]+)?$/, /^\/auth\/google\/(start|callback)$/, /^\/api\/games\/[^/]+\/save$/,
  // The Story Library (the Read tab; docs/decisions.md "Learn and Read"): the shelf, a book and its reader. Reading only:
  // routes/library.js keeps nothing for a grown-up (no reading progress, no answers, no points) and shows them no
  // child's. Never Assign (staff) or the book maker's own paths (GROWNUP_BOOK_GET, behind STORY_PICTURE_BOOKS).
  /^\/(read|library)$/, /^\/library\/(?!make$|made$)[A-Za-z0-9_-]+(\/read)?$/,
  // Oomba Live: grown-ups host (and join) live games (routes/live.js).
  /^\/(join|live)(\/[^/]+)*$/, /^\/api\/live(\/[^/]+)+$/,
  // Online matches: grown-ups play their own children (and other grown-ups) (routes/match.js).
  /^\/api\/match\/(people|inbox|[^/]+\/wait)$/,
  // Number Quest: a grown-up reads their linked child's Starting Point note (routes/number-quest.js checks the link).
  /^\/number-quest\/starting-point$/,
  // The courses Home links to (routes/courses.js): a grown-up reads a course page with nothing to pick (canPick is off),
  // and a step's address takes them back to it (no band, no progress of their own).
  /^\/courses\/[^/]+(\/[^/]+)?$/,
  // The Oomba team thread (routes/chat.js; linked from /family): messages from the team, copies of what the team and their
  // children said to each other. No friends' chat: /chat itself stays closed.
  /^\/chat\/oombaacademy$/i, /^\/api\/chat\/oombaacademy$/i,
  // Homeroom's parents' view (routes/homeroom-parents.js): a linked child's class work, read only (the link is checked there).
  /^\/family\/class\/[^/]+$/];
const GROWNUP_POST = [/^\/api\/auth\/(login|logout|logout-everywhere|forgot|reset)$/, /^\/api\/me\/(password|theme|name|username)$/, /^\/api\/me\/google\/(connect|disconnect)$/, /^\/api\/family\/(link|checklist\/hide|reauth|children\/new|children\/[^/]+\/(remove|switch|password|delete))$/,
  /^\/api\/billing\/(family\/checkout|family\/sparks|portal)$/,
  /^\/api\/family\/asks\/[^/]+\/dismiss$/,   // a child's "Ask my grown-up" (services/sparks.js)
  /^\/api\/teachers\/school-request$/,   // a parent who is also a teacher may ask us to set up their school
  /^\/api\/number-quest\/placement\/override$/,   // a grown-up's absolute placement override for a linked child (link checked in the route)
  /^\/api\/games\/[^/]+\/(play|heartbeat|leave|save|score|report|poll|print)$/,   // print: Crossword's puzzle (never its answer key)
  // The Story Library's reader: page turns and the 3 questions (checked, nothing stored for a grown-up), and its book finder.
  /^\/api\/library\/(?!make\/|made\/)[A-Za-z0-9_-]+\/(progress|answer)$/, /^\/api\/library\/suggest$/,
  /^\/api\/live(\/[^/]+)+$/, /^\/api\/match(\/join|\/[^/]+\/(accept|decline|leave|send))?$/,
  /^\/api\/chat\/oombaacademy$/i];
// Building games (docs/decisions.md "Grown-ups can build"): the Builder, the Studio and its APIs, and grown-up connections
// (the friend-code APIs; services/friends.js keeps adults and kids apart). Chat, /friends and /u/ stay closed.
const GROWNUP_BUILDER_GET = [/^\/stories(\/new|\/[^/]+(\/(edit|video\.mp4|poster\.jpg|captions\.vtt))?)?$/, /^\/api\/stories\/[^/]+$/, /^\/build$/, /^\/build\/new$/, /^\/studio\/[^/]+$/, /^\/api\/studio\/[^/]+(\/(live|uploads\/[^/]+))?$/, /^\/family\/connections$/, /^\/api\/friends$/];
// (/build/new: the Builder's setup steps, where New activity on /build goes; its plan call. Never the lesson file: teachers only.)
const GROWNUP_BUILDER_POST = [/^\/api\/studio\/new$/, /^\/api\/build\/plan$/, /^\/api\/studio\/[^/]+\/(chat|meta|delete|restore|save|publish|update|visibility|transcribe|uploads)$/,
  /^\/api\/friends\/add$/, /^\/api\/friends\/[^/]+\/(accept|decline|cancel|remove)$/,
  // Story Builder (routes/stories.js): grown-ups make stories, and say yes or no to their children's.
  /^\/api\/stories(\/voice-sample|\/book|\/[^/]+\/(share|unshare|approve|decline|retry|delete|remake|rewrite|remake-retry|remake-dismiss))?$/];
const GROWNUP_BUILDER_DELETE = [/^\/api\/studio\/[^/]+\/uploads\/[^/]+$/];
// The book maker (routes/storybook.js), only while STORY_PICTURE_BOOKS names 'parent' (docs/story-builder.md "Picture
// books"): a grown-up makes, reads and prints their own books. Never Share with classes (grown-ups have no classes;
// storybook.js canShare) and never /library itself. The routes check storybook.js canMake again.
const GROWNUP_BOOK_GET = [/^\/library\/make(\/[^/]+)?$/, /^\/api\/library\/make\/pic\/[^/]+$/, /^\/api\/library\/make\/[^/]+(\/(draws|card|chat|asked))?$/, /^\/library\/made\/[^/]+\/(read|print|pic\/[^/]+)$/];
const GROWNUP_BOOK_POST = [/^\/api\/library\/make\/(file|pic|check|start)$/, /^\/api\/library\/make\/pic\/[^/]+\/remove$/,
  /^\/api\/library\/make\/[^/]+\/(save|delete|rename|duplicate|retry|repaint|pic|draw|chat|chat\/undo|pic\/[^/]+\/remove)$/, /^\/api\/library\/made\/[^/]+\/progress$/];
const booksOn = () => config.storyPictureBooks.includes('parent');
/** May a grown-up account use this method and path? */
export function grownupMay(method, path) {
  const get = method === 'GET' || method === 'HEAD';
  const books = booksOn();
  const list = get ? [...GROWNUP_GET, ...GROWNUP_BUILDER_GET, ...(books ? GROWNUP_BOOK_GET : [])] : method === 'POST' ? [...GROWNUP_POST, ...GROWNUP_BUILDER_POST, ...(books ? GROWNUP_BOOK_POST : [])] : method === 'DELETE' ? GROWNUP_BUILDER_DELETE : [];
  return list.some(re => re.test(path));
}
/** Does the fence let this account use this method and path? Always for anyone but a grown-up. The game frame asks it
 *  (routes/games.js) so a game shows a grown-up only what the fence lets through: one rule for the page and the server. */
export const fenceLets = (u, method, path) => !auth.isGrownup(u) || grownupMay(method, path);
export async function grownupGuard(req, res, next) {
  if (!auth.isGrownup(req.user)) return next();
  if ((req.method === 'GET' || req.method === 'HEAD') && req.path === '/me') {
    // Back from connecting Google (services/google.js lands on /me?google=…): the family account page has that panel.
    const i = req.originalUrl.indexOf('?');
    return res.redirect(302, req.query.google || req.query.gerr ? `/family/account${req.originalUrl.slice(i)}` : '/family');
  }
  if (grownupMay(req.method, req.path)) return next();
  await nope(req, res);
}
/** Where a sign-in may go back to (?next=): a grown-up only to a page they may open (not just '/'), a child never to a
 *  family page. -> the path, or null for "their own home". */
export function nextFor(u, next) {
  if (!next) return null;
  const path = next.split(/[?#]/)[0];
  if (auth.isGrownup(u)) return path !== '/' && grownupMay('GET', path) ? next : null;
  return /^\/(family|grown-ups)(\/|$)/.test(path) ? null : next;
}

// ---------------------------------------------------------------- preview (before BILLING_PUBLIC)
// ?bpreview=<BILLING_PREVIEW_TOKEN> on any page sets the preview cookie (12 hours) and comes back without it in the URL.
router.use((req, res, next) => {
  const want = req.method === 'GET' && typeof req.query.bpreview === 'string' ? req.query.bpreview : null;
  if (want === null) return next();
  const u = new URL(req.originalUrl, 'http://x'); u.searchParams.delete('bpreview');
  const secure = config.env === 'production' ? '; Secure' : '';
  if (config.billingPreviewToken && want === config.billingPreviewToken) res.append('Set-Cookie', `${F.PREVIEW_COOKIE}=${want}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${12 * 3600}${secure}`);
  else if (want === 'off') res.append('Set-Cookie', `${F.PREVIEW_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
  res.redirect(302, u.pathname + u.search);
});

// ---------------------------------------------------------------- gates
const on = async (req, res, next) => (F.familiesOn(req) ? next() : await nope(req, res));
/** The grown-up's pages: signed out -> the grown-up sign-in; anyone else -> 404. While families are off, only a
 *  grown-up's own /family and /family/account pages are there (to sign out and change the language or password);
 *  /family/link and the APIs are 404. */
const OPEN_WHEN_OFF = new Set(['/family', '/family/account', '/family/connections']);
async function grownupOnly(req, res, next) {
  if (!F.familiesOn(req) && !(auth.isGrownup(req.user) && req.method === 'GET' && OPEN_WHEN_OFF.has(req.path))) return await nope(req, res);
  if (auth.isGrownup(req.user)) return next();
  if (!isApi(req) && (!req.user || req.user.is_guest)) return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}${req.sessionEnded ? '&signedout=1' : ''}`);
  await nope(req, res);
}
/** The child's side: only own kid accounts (never guests, school accounts, staff or grown-ups). */
const childOnly = async (req, res, next) => (F.familiesOn(req) && (await F.isChildAccount(req.user)) ? next() : await nope(req, res));
/** Parent-made child accounts (F.madeOn: families on and PARENT_MADE_CHILDREN=1), then the grown-up fence: off, every
 *  one of their pages and APIs is a 404 like an unknown address. */
const madeOnly = async (req, res, next) => (F.madeOn(req) ? await grownupOnly(req, res, next) : await nope(req, res));
/** A child this grown-up's family made and is still linked to (:token, F.requestToken): req.made = { row, child,
 *  family }; a code-linked child, another family's child or an unknown token is a 404. */
async function madeKid(req, res, next) {
  const m = await F.madeChild(req.user, req.params.token);
  if (!m) return await nope(req, res);
  req.made = m;
  next();
}

// ---------------------------------------------------------------- the child's "For grown-ups" panel on /me
/** Neutral and always there for own accounts: no plans, messages or money. Empty for everyone else. */
export async function meFamilyPanel(req) {
  const t = req.t, u = req.user;
  if (!F.familiesOn(req) || !(await F.isChildAccount(u))) return '';
  // Safety words a child must be able to read: until a language has them, the English is marked as English (lang, and
  // left to right so its full stops land on the right side on a right-to-left page).
  const say = (key, s) => (t.own(key) ? s : html`<span lang="en" dir="ltr">${s}</span>`);
  const k = (key, vars) => say(key, t(key, vars));
  const kh = (key, vars) => say(key, tHtml(t, key, vars));
  const head = html`<h2 id="fam-h">${ico('🧑‍🧒', { size: 28 })} ${k('me.family.heading')}</h2>`;
  const form = (action, label, { cls = 'btn', confirm = '', extra = '' } = {}) => html`<form data-api="/api/me/family/${action}" data-reload data-confirm="${confirm}">${extra}<button class="${cls}" type="submit">${label}</button></form>`;
  const r = await F.liveRowOf(u.id);
  let inner;
  if (r && r.status === 'linked' && (await F.madeLinkOf(u))) {
    // An account the linked grown-up made: what they can see (the same list as the first-sign-in card and /family), and
    // Unlink and Report, each asking for a new password (the grown-up knows the old one).
    const leave = (action, id, label, confirm) => html`<details class="famleave" id="${id}" data-hash-open><summary class="btn">${label}</summary>
      <form data-api="/api/me/family/${action}" data-reload data-confirm="${confirm}" novalidate>
        <p class="small">${k('me.family.made.newPwWhy')}</p>
        <div class="field"><label for="${id}-pw">${k('me.family.made.newPw')}</label>
          <input class="input" id="${id}-pw" name="newPassword" type="password" dir="ltr" autocomplete="new-password" required minlength="6" maxlength="72"><span class="err" id="${id}-pw-err" aria-live="polite"></span></div>
        <div class="field"><label for="${id}-confirm">${k('me.family.made.newPwConfirm')}</label>
          <input class="input" id="${id}-confirm" name="newConfirm" type="password" dir="ltr" autocomplete="new-password" required maxlength="72"><span class="err" id="${id}-confirm-err" aria-live="polite"></span></div>
        <p class="err form-err" aria-live="polite"></p>
        <button class="btn ${action === 'report' ? 'btn-danger' : 'btn-primary'}" type="submit">${label}</button>
      </form></details>`;
    inner = html`<p>${kh('me.family.madeLinked')}</p>${madeSees(req)}
      <div class="row famleaves">${leave('unlink', 'grownups-unlink', k('me.family.unlink'), t('me.family.unlinkConfirm'))}${leave('report', 'grownups-report', html`🚩 ${k('me.family.report')}`, t('me.family.reportLinkedConfirm'))}</div>`;
  } else if (r && r.status === 'linked') {
    inner = html`<p>${kh('me.family.linked')}</p>
      <div class="row">${form('unlink', k('me.family.unlink'), { confirm: t('me.family.unlinkConfirm') })}${form('report', html`🚩 ${k('me.family.report')}`, { confirm: t('me.family.reportLinkedConfirm') })}</div>`;
  } else if (r) {
    const ans = v => html`<input type="hidden" name="answer" value="${v}">`;
    inner = html`<div class="notice warn" role="status" style="margin-bottom:.8em"><p style="margin-top:0">${kh('me.family.pending')}</p><p style="margin-bottom:0">${k('me.family.pendingCheck')}</p></div>
      <div class="row">${form('answer', html`✅ ${k('me.family.yes')}`, { cls: 'btn btn-primary', extra: ans('yes') })}${form('answer', k('me.family.no'), { extra: ans('no') })}${form('answer', html`🚩 ${k('me.family.report')}`, { extra: ans('report'), confirm: t('me.family.reportConfirm') })}</div>`;
  } else {
    const open = await F.openCode(u.id);
    const where = `${siteHost(req)}/family/link`;
    inner = html`<p class="muted">${k('me.family.text')}</p>
      ${open ? html`<p class="small" id="famcode-open">${k('me.family.codeOpen')}</p>` : ''}
      <div id="famcode" class="famcode" hidden><p class="small muted" style="margin:0">${k('me.family.codeLabel')}</p>
        <p style="margin:6px 0"><span class="bigcode" id="famcode-value" dir="ltr"></span></p>
        <p class="small">${kh('me.family.codeHowDay', { where: html`<bdi dir="ltr">${where}</bdi>` })}</p>
        <p class="small"><strong>${ico('🔒', { size: 18 })} ${k('me.family.codeWarn')}</strong></p></div>
      <button class="btn btn-primary" type="button" data-family-code>${open ? k('me.family.newCode') : k('me.family.getCode')}</button>`;
  }
  return html`<section class="panel" id="grownups" aria-labelledby="fam-h">${head}${inner}</section>`;
}
const childErr = (req, res, code, status = 400) => res.status(status).json({ error: req.t(`me.family.errors.${code}`) });
router.post('/api/me/family/code', childOnly, rateLimit('family-code', 10, 3600e3), async (req, res) => {
  const r = await F.createCode(req.user);
  if (!r.ok) return childErr(req, res, r.code === 'notChild' ? 'nothing' : r.code, 409);
  res.json({ ok: true, code: r.code, expiresAt: r.expiresAt });
});
router.post('/api/me/family/answer', childOnly, rateLimit('family-answer', 30, 60e3), async (req, res) => {
  const what = String((req.body || {}).answer || '');
  const r = await F.answer(req.user, what);
  if (!r.ok) return childErr(req, res, 'nothing', 409);
  res.json({ ok: true, toast: req.t(`me.family.done.${what}`) });
});
/** Unlink or Report. On an account the linked grown-up made (F.madeLinkOf) both need a new password (kid rules, typed
 *  twice, not the old one): the password changes, every sign-in ends and this device gets a fresh one, and the link ends,
 *  all at once. A code-linked child keeps the one-tap Unlink and Report (that adult never knew the password). */
async function childLeaves(req, res, reportIt) {
  const t = req.t, u = req.user;
  let newPassword = null;
  if (await F.madeLinkOf(u)) {
    const { newPassword: pw, newConfirm } = req.body || {};
    const rule = auth.checkPassword(pw, u.username, t);
    if (rule) return res.status(400).json({ error: rule, field: 'newPassword' });
    if (String(newConfirm ?? '') !== String(pw)) return res.status(400).json({ error: t('me.password.mismatch'), field: 'newConfirm' });
    if (auth.verifyPassword(u, pw)) return res.status(400).json({ error: t('me.password.same'), field: 'newPassword' });
    newPassword = String(pw);
  }
  const r = await F.childLeaves(u, { reportIt, newPassword });
  if (!r.ok) return childErr(req, res, 'nothing', 409);
  // A fresh sign-in on this device; one a Switch started stays marked as one (req.sessionVia).
  if (r.made) await auth.startSession(res, u.id, req.headers['user-agent'], { via: req.sessionVia });
  res.json({ ok: true, toast: t(reportIt ? 'me.family.done.reportLinked' : 'me.family.done.unlink') });
}
router.post('/api/me/family/unlink', childOnly, rateLimit('family-answer', 30, 60e3), async (req, res) => await childLeaves(req, res, false));
router.post('/api/me/family/report', childOnly, rateLimit('family-answer', 30, 60e3), async (req, res) => await childLeaves(req, res, true));
// The first-sign-in card's OK (madeCard). Answered for good only in a sign-in the child made themselves: in one a
// grown-up's Switch started (often the grown-up still holding the device), OK hides the card for that sign-in only, so
// the child still sees it the first time they sign in on their own.
router.post('/api/me/family/made-seen', childOnly, rateLimit('family-answer', 30, 60e3), async (req, res) => {
  if (!F.madeOn(req) || !req.user.made_by) return await nope(req, res);
  if (req.sessionVia === 'switch') await F.madeCardOkThisSession(req.sessionId);
  else await F.madeNoteSeen(req.user.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- /grown-ups (public): the sign-up and sign-in
/** A plan's limits, stated before buying: the per-child daily ceiling (only when it is below the plan's monthly extras,
 *  `extra`, Family's by default: a bigger number would read like a promise of that many a day), the cost backstop, and
 *  (reset) when extras start again. */
export function limitsText(t, { reset = true, extra = config.familyExtraMessages } = {}) {
  const parts = [];
  if (config.familyChildDailyMax < extra) parts.push(t('family.landing.what.limitDaily', { daily: config.familyChildDailyMax }));
  parts.push(t('family.landing.what.limitCost'));
  if (reset) parts.push(t('family.landing.what.limitReset'));
  return parts.join(' ');
}
/** Are family plans on sale to this visitor? With a live key, yes; with a test key, only to billing testers (D14). */
export const onSale = u => S.billingMode() === 'live' || (auth.isGrownup(u) && C.mayBill(u));
/** Can this visitor buy a family plan here and now? onSale, and the family prices exist (C.familyPrices: billing on and
 *  the "Family" payment method configuration set, config.stripePmcFamily): the same rule as /plans's notOnSale. Used by
 *  /parents ("not on sale yet") and the /family checklist. */
export async function familyOnSale(u) {
  return onSale(u) && !!config.stripePmcFamily && !!(await C.familyPrices('family').catch(() => null));
}
/** A plan a grown-up picked on /plans (?plan=basic|family&interval=month|year), kept through sign-up or sign-in and
 *  shown on /family as the plan to pay for. -> { plan, interval } or null */
export function chosenPlan(query = {}) {
  const plan = typeof query.plan === 'string' && C.FAMILY_PLANS.includes(query.plan) ? query.plan : null;
  if (!plan) return null;
  return { plan, interval: query.interval === 'year' ? 'year' : 'month' };
}
const choiceQuery = c => (c ? `?plan=${c.plan}&interval=${c.interval}` : '');
/** The plan's name in a sentence ("Basic plan", "Family plan", "Free plan"). */
export const planName = (t, plan) => t(plan === 'basic' ? 'family.plan.basic' : plan === 'family' ? 'family.plan.family' : 'family.plan.free');
// /grown-ups was the grown-up accounts page; it is part of the one parent page now (routes/parents.js, its Family accounts
// section), so the old address moves there for good, keeping any query (?bpreview is handled above). Always a 301, also
// while families are off: /parents is there either way, and a permanent redirect must not change with a setting.
router.get('/grown-ups', (req, res) => {
  const i = req.originalUrl.indexOf('?');
  res.redirect(301, `/parents${i < 0 ? '' : req.originalUrl.slice(i)}#families`);
});

// The grown-up sign-up is the sign-up's parent step now (/signup/parent, routes/onboarding.js), and the grown-up sign-in
// is the one sign-in page (/login: a username and password, or Sign in with Google). The old addresses lead there,
// keeping a plan picked on /plans and a ?next=.
router.get('/grown-ups/signup', on, (req, res) => {
  const i = req.originalUrl.indexOf('?');
  res.redirect(302, `/signup/parent${i < 0 ? '' : req.originalUrl.slice(i)}`);
});
router.get('/grown-ups/login', on, (req, res) => {
  const u = req.user, chosen = chosenPlan(req.query);
  if (auth.isGrownup(u)) return res.redirect(nextFor(u, wantedNext(req.query.next)) || `/family${choiceQuery(chosen)}`);
  const wanted = chosen ? null : nextFor({ account_type: 'grownup' }, wantedNext(req.query.next));
  const next = wanted || `/family${choiceQuery(chosen)}`;
  res.redirect(302, `/login?next=${encodeURIComponent(next)}${req.query.signedout === '1' ? '&signedout=1' : ''}`);
});

// Grown-up sign-up: the same address limits as the kids' sign-up (routes/auth.js SIGNUP: the same buckets), a password
// of at least 12 characters, and the "parent or guardian, 18 or older" box (a statement, not a check). Never from a
// guest (a new account; the guest's sign-in on this device ends), never while a kid account is signed in here.
/** Teacher pages a grown-up sign-up may come back to (/teachers/live's "Host a game" sends ?next=/live). */
const TEACHER_NEXT = /^\/([a-z]{2}(-[A-Za-z]{2,4})?\/)?(live|teachers)(\/|\?|#|$)/;
router.post('/api/grown-ups/signup', on, async (req, res) => {
  const t = req.t, ip = ipOf(req);
  if (!(await sharedAllow(`signup-try:${ip}`, SIGNUP.triesPerHour, 3600e3))) return res.status(429).json({ error: t('errors.api.slowDown') });
  if ((await sharedCount(`signup:${ip}`)) >= SIGNUP.perHour) return res.status(429).json({ error: t('auth.api.tooManySignups') });
  if (!signupAllowed(req, res, 'grownup')) return;
  if (req.user && !req.user.is_guest) return res.status(409).json({ error: t('family.signup.signOutFirst') });
  const { username, password, confirm, adult } = req.body || {};
  // "Sign up with Google" (the sign-up's parent step): the box first, then on to Google, which makes the account
  // (routes/google.js) and comes back to the same next step as below.
  if ((req.body || {}).via === 'google') {
    if (!googleEnabled()) return await nope(req, res);
    if (!(adult === true || adult === '1' || adult === 'on')) return res.status(400).json({ error: t('family.signup.needAdult'), field: 'adult' });
    const chosenG = chosenPlan(req.body || {});
    const after = chosenG ? `/family${choiceQuery(chosenG)}` : wantedNext((req.body || {}).next);
    return res.json({ ok: true, redirect: `/auth/google/start?intent=signup&t=${encodeURIComponent(signupToken('grownup'))}${after ? `&next=${encodeURIComponent(after)}` : ''}` });
  }
  const n = auth.cleanName(username, t, { realNames: true }); if (!n.ok) return res.status(400).json({ error: n.error, field: 'username' });
  const pw = String(password ?? '');
  const pe = auth.checkPassword(pw, n.value, t) || (pw.length < auth.STAFF_PASSWORD_MIN ? t('family.signup.short', { min: auth.STAFF_PASSWORD_MIN }) : null);
  if (pe) return res.status(400).json({ error: pe, field: 'password' });
  if (String(confirm ?? '') !== pw) return res.status(400).json({ error: t('me.password.mismatch'), field: 'confirm' });
  if (!(adult === true || adult === '1' || adult === 'on')) return res.status(400).json({ error: t('family.signup.needAdult'), field: 'adult' });
  if ((await auth.getUserByName(n.value)) || (await auth.isRetiredName(n.value))) return res.status(400).json({ error: t('auth.api.nameTaken'), field: 'username' });
  let u, fam;
  try { await tx(async () => { u = await auth.createUser({ username: n.value, password: pw, accountType: 'grownup' }); fam = await F.ensureFamily(u); }); }
  catch (e) { if (isUniqueViolation(e)) return res.status(400).json({ error: t('auth.api.nameTaken'), field: 'username' }); throw e; }
  if (req.user) await auth.endSession(req, res);   // a guest playing on this device: their sign-in ends, their account stays
  // On a teacher's way ("I'm a teacher" or "Set up my school" on this browser, or "Host a game" on /teachers/live):
  // the team's welcome for teachers instead of the parents' one (services/team.js).
  const teacherWay = auth.cameTeacherWay(req) || TEACHER_NEXT.test(wantedNext((req.body || {}).next) || '');
  auth.clearTeacherWay(req, res);
  await auth.startSession(res, u.id, req.headers['user-agent'], { method: 'signup', teacherWay });
  await audit(u.id, 'user.signup', u.id, { grownup: true });
  await funnel.bump('parent.signup');
  await sharedAllow(`signup:${ip}`, SIGNUP.perHour, 3600e3);
  if (req.localeSource === 'cookie') await saveUserLang(u, req.locale);
  if (req.themeSource === 'cookie') await saveUserTheme(u, req.theme);
  // A plan picked on /plans comes along: /family then asks for it (password again, then Stripe's Checkout), and "Add your
  // kids" comes after paying. Otherwise a grown-up page they started on (?next=, e.g. /plans via "Who's this for?") is
  // where they go back to, and with neither, "Add your kids" (/family/add, skippable).
  const chosen = chosenPlan(req.body || {});
  res.json({ ok: true, redirect: (!chosen && nextFor(u, wantedNext((req.body || {}).next))) || (chosen ? `/family${choiceQuery(chosen)}` : ADD_AFTER.signup) });
});

// ---------------------------------------------------------------- /family (the grown-up's pages)
router.get('/family', grownupOnly, async (req, res) => {
  const t = req.t, f = req.fmt, u = req.user;
  const en = key => (t.own(key) ? '' : raw(' lang="en" dir="ltr"'));
  // Families off (billing off): no children, links or plans, but the grown-up can still change their language and
  // password and sign out.
  if (!F.familiesOn(req)) {
    const body = html`<div class="pagehead"><h1>${ico('👪', { size: 36 })} ${t('family.page.heading')}</h1>${notYou(req, { plain: true })}</div>${await teamLink(req)}
    <section class="panel"><p class="muted"${en('family.page.offAccount')}>${t('family.page.offAccount')}</p>
      <p style="margin-bottom:0"><a class="btn" href="/family/account">${ico('⚙️', { size: 18 })} ${t(navLabel(t, 'account'))}</a></p></section>`;
    return await page(req, res, { title: t('family.page.title'), active: 'family', body, scripts: ['/js/family.js'] });
  }
  const fam = await F.ensureFamily(u);
  const plan = await F.familyPlan(fam.id);
  // Just paid (back from Checkout, the plan on): the next step is adding a child, on "Add your kids".
  if (plan.entitled && (req.query.welcome === '1' || typeof req.query.checkout === 'string')) return res.redirect(302, ADD_AFTER.checkout);
  const kids = await F.childrenOf(fam.id);
  const chosen = chosenPlan(req.query);
  // The children the plan pays extra messages for (Basic: the first linked child only).
  const covered = new Set(plan.entitled ? await coveredChildren(fam.id, plan.plan) : []);
  const max = await F.maxChildrenFor(fam.id);
  const planBox = await planPanel(req, fam, plan, kids, chosen);
  const sparksBox = await sparksPanel(req, fam, plan);
  const asksBox = await asksPanel(req, fam);
  const removeForm = (k, label, confirm) => html`<form data-api="/api/family/children/${F.requestToken(fam.id, k.child_id)}/remove" data-reload data-confirm="${confirm}"><button class="btn" type="submit">${label}</button></form>`;
  const made = F.madeOn(req);
  const rows = await Promise.all(kids.map(async k => {
    if (k.status === 'pending') {
      return html`<li class="famkid pending"><span class="avatar" style="--s:44px;--c:var(--hover)" aria-hidden="true">⏳</span>
        <div class="famkid-main"><b>${t('family.page.pending')}</b><div class="small muted">${t('family.page.pendingSent', { when: f.ago(k.requested_at) })}</div></div>
        ${removeForm(k, t('family.page.cancel'), t('family.page.cancelConfirm'))}</li>`;
    }
    const use = await F.childUsage(fam.id, k.child_id);
    const source = !covered.has(k.child_id) ? 'family.page.sourceFree' : plan.plan === 'basic' ? 'family.page.sourceBasic' : 'family.page.sourceFamily';
    // A child this family made, still on the link made with the account (made_link): never a Remove, whatever
    // PARENT_MADE_CHILDREN says (the grown-up knows the password, so unlinking would leave an account an adult can sign
    // in to; the child leaves with a new password instead). While madeOn, the made-only tools (Delete among them); off,
    // no tools at all. A code-linked child (also one this family made who left and linked again) keeps today's row.
    const madeLink = k.made_link === 1 && k.made_by_family === fam.id, mine = made && madeLink;
    return html`<li class="famkid${mine ? ' famkid-made' : ''}">${avatar({ id: k.child_id, avatar: k.avatar, color: k.color, photo_at: 0, display_name: k.display_name }, 44)}
      <div class="famkid-main"><b><bdi>${k.display_name}</bdi></b> <span class="muted small"><bdi>@${k.username}</bdi></span>
        <div class="small">${t('family.page.yesterday', { n: use.yesterday })} · ${t('family.page.month', { n: use.month })}</div>
        <div class="small muted">${t(source)}</div>${mine ? html`<div class="small muted"${en('family.made.madeByYou')}>${t('family.made.madeByYou')}</div>` : ''}
        ${(await PV.anyFor(k.child_id)) ? html`<a class="btn btn-sm famkid-class" href="/family/class/${F.requestToken(fam.id, k.child_id)}"${en('homeroom.parents.open')}>${ico('🏫', { size: 18 })} ${t('homeroom.parents.open')}</a>` : ''}</div>
      ${mine ? await madeTools(req, fam, k) : madeLink ? '' : removeForm(k, t('family.page.remove'), t('family.page.removeConfirm', { name: k.display_name }))}</li>`;
  }));
  const linked = kids.filter(k => k.status === 'linked');
  // A Family plan switched to Basic keeps every link; only the first linked child gets the extra messages.
  const firstCovered = linked.find(k => covered.has(k.child_id));
  const basicNote = plan.entitled && plan.plan === 'basic' && linked.length > 1 && firstCovered
    ? html`<p class="notice warn" id="basic-note">${tHtml(t, 'family.billing.basicNote', { name: html`<b><bdi>${firstCovered.display_name}</bdi></b>`, max: config.familyMaxChildren })}</p>` : '';
  // One door to "Add your kids" (make an account while madeOn, or link one with the child's code).
  const addKey = made ? 'family.add.cta' : 'family.page.add';
  const addBtn = kids.length < max ? html`<a class="btn btn-primary" href="/family/add"${en(addKey)}>${ico('➕', { size: 18 })} ${t(addKey)}</a>`
    : html`<p class="small">${plan.entitled && plan.plan === 'basic' ? t('family.page.fullBasic', { max: config.familyMaxChildren }) : t('family.page.full', { max })}</p>`;
  const kidsBox = html`<section class="panel" aria-labelledby="kids-h"><h2 id="kids-h">${t('family.page.children')}</h2>
    ${kids.length ? html`<ul class="famkids">${rows}</ul><p class="small muted">${t('family.page.usageNote')}</p>` : html`<p class="muted">${t('family.page.none')}</p>`}
    ${basicNote}${addBtn}
  </section>`;
  // The grown-up's own games (docs/decisions.md "Grown-ups can build"): a few of them with their status, Build, their
  // connections (and requests waiting) and their own Builder use (never today). This private page is the only place a
  // grown-up's games and their children are ever shown together.
  const mineAll = await games.myGames(u.id, 6), mine = mineAll.slice(0, 5);
  const waiting = (await friends.incoming(u.id)).length;
  const own = await F.ownerUsage(fam.id, u.id);
  const yourGames = html`<section class="panel famgames" aria-labelledby="famgames-h" id="your-games"><h2 id="famgames-h"${en('familyGames.heading')}>${ico('🛠️', { size: 28 })} ${t('familyGames.heading')}</h2>
    ${mine.length ? html`<ul class="famgames-list">${await Promise.all(
    mine.map(async g => html`<li class="famgame"><a class="famgame-cover" href="/studio/${g.id}" tabindex="-1" aria-hidden="true">${await coverArt(g, '', { draft: true })}</a>
        <div class="famgame-main"><a href="/studio/${g.id}"><b>${g.title}</b></a><div class="small muted">${statusLabel(g, t)}</div></div></li>`)
  )}</ul>`
    : html`<p class="muted"${en('familyGames.empty')}>${t('familyGames.empty')}</p>`}
    <div class="row"><a class="btn btn-primary" href="/build"${en('familyGames.build')}>${ico('✨', { size: 18 })} ${t('familyGames.build')}</a>${mineAll.length > 5 ? html`<a class="btn" href="/build"${en('familyGames.seeAll')}>${t('familyGames.seeAll')}</a>` : ''}
      <a class="btn" href="/family/connections"${en('familyGames.connections')}>${ico('🤝', { size: 18 })} ${t('familyGames.connections', { count: waiting })}</a></div>
    <p class="small muted famgames-use"><b${en('familyGames.usage')}>${t('familyGames.usage')}</b> <span${en('familyGames.usageLine')}>${t('familyGames.usageLine', { yesterday: own.yesterday, month: own.month })}</span></p>
  </section>`;
  // A plan picked on /plans (and not paid yet) comes first: that is what the grown-up came here to do.
  const planFirst = (chosen && !plan.entitled) || (typeof req.query.checkout === 'string' && !plan.entitled);
  const body = html`
  <div class="pagehead"><h1>${ico('👪', { size: 36 })} ${t('family.page.heading')}</h1>${notYou(req, { plain: true })}</div>${await teamLink(req)}
  ${familyChecklist(req, { fam, kids, plan, max, sale: await familyOnSale(u) })}
  ${asksBox}
  ${planFirst ? html`${planBox}${kidsBox}` : html`${kidsBox}${planBox}`}
  ${sparksBox}
  ${yourGames}
  ${liveOn() ? html`<section class="panel" aria-labelledby="famlive-h" id="family-live"><h2 id="famlive-h">${ico('📡', { size: 28 })} ${t('live.entry.family')}</h2>
    <p class="muted">${t('live.entry.familyText')}</p><div class="row"><a class="btn btn-primary" href="/live">${ico('📡', { size: 18 })} ${t('live.entry.host')}</a></div></section>` : ''}
  ${config.contactEmail ? html`<section class="panel" aria-labelledby="help-h"><h2 id="help-h">${t('family.page.helpHeading')}</h2>
    <p>${tHtml(t, 'family.page.help', { email: html`<a href="mailto:${config.contactEmail}" dir="ltr">${config.contactEmail}</a>` })}</p></section>` : ''}`;
  await page(req, res, { title: t('family.page.title'), active: 'family', body, scripts: ['/js/family.js'] });
});

// /family/account: the grown-up's own settings (Language, Appearance, Plans, Password, Sign out and Sign out everywhere),
// moved off /family so that page is about the children and the plan. Appearance and Plans are the account menu's
// Settings too (docs/decisions.md "A quieter top bar"). Open while families are off too (grownupOnly), so a
// grown-up can always sign out. /family#password, #language and #signout (old bookmarks and links) come here
// (public/js/family.js).
router.get('/family/account', grownupOnly, async (req, res) => {
  const t = req.t;
  const en = key => (t.own(key) ? '' : raw(' lang="en" dir="ltr"'));
  const body = html`<div class="pagehead"><h1${en('family.account.heading')}>${ico('⚙️', { size: 36 })} ${t('family.account.heading')}</h1>${notYou(req, { plain: true })}</div>
  <div class="mesettings">${await namePanel(req)}${languagePanel(req)}${appearancePanel(req)}${await plansPanel(req)}${(await noPasswordText(req)) ? '' : await passwordPanel(req)}${await meGooglePanel(req)}${signOutPanel(req)}</div>`;
  await page(req, res, { title: t(navLabel(t, 'account')), active: 'account', body, back: '/family', backLabel: t('family.page.title') });
});

/**
 * The checklist at the top of /family (the navigation proposal's Week 2; docs/decisions.md "The /family checklist"),
 * for the grown-up only (the page is grownupOnly, and only while families are on):
 *   1. Your grown-up account: always done (they are reading it).
 *   2. Link your child: done once a child is linked; until then how (the child's Me › For grown-ups code) and the link
 *      form, or "waiting for your child to say yes" while a request waits.
 *   3. Pick a plan (optional): done while the family has a plan ("Your plan is on"); otherwise one calm line and a
 *      link to /plans (no "any time" promise: plans are US-only for now), or, while this grown-up can't buy a plan
 *      (familyOnSale), "not on sale yet" and no link. No amounts here: prices are only on /plans.
 * Steps 1–2 done and a plan on (or the grown-up said "Free is fine", families.checklist_hidden_at) -> it folds to a
 * small "All set" line (a <details>, so the steps can still be opened). Straight back from Checkout with the plan on,
 * /family goes on to "Add your kids" (/family/add), which says thank you. Nothing is counted here: the steps are the funnel's own (parent.signup, parent.child,
 * parent.paid, counted where they happen). Its words come in one language: until a language has them, the English is
 * marked as English (lang="en", left to right).
 */
export function familyChecklist(req, { fam, kids, plan, max, sale = true }) {
  const t = req.t;
  const en = key => (t.own(key) ? '' : raw(' lang="en" dir="ltr"'));
  const w = (tag, key, attrs = '') => raw(`<${tag}${attrs}${en(key)}>${html`${t(key)}`}</${tag}>`);
  const linked = kids.some(k => k.status === 'linked'), waits = kids.some(k => k.status === 'pending');
  const planOn = !!plan.entitled, hidden = !!fam.checklist_hidden_at;
  const checkoutWait = typeof req.query.checkout === 'string' && !planOn;
  const allSet = linked && (planOn || hidden);
  const step = (n, done, titleKey, detail = '') => html`<li class="famcheck-step${done ? ' done' : ''}">
    <span class="famcheck-mark" aria-hidden="true">${done ? '✓' : n}</span>
    <div class="famcheck-text">${w('b', titleKey)}${done ? html` <span class="sr-only">${t('family.check.done')}</span>` : ''}${detail}</div></li>`;
  let s2 = '';
  // Parent-made accounts on (F.madeOn): step 2 is "Add your child": make their account, or link one they already have.
  const made = F.madeOn(req);
  if (!linked) {
    s2 = waits ? html`<p class="small muted">${t('family.page.pending')}</p>`
      : made ? html`${w('p', 'family.check.step2MadeHow', ' class="small"')}${kids.length < max ? html`<p class="small famcheck-acts"><a href="/family/children/new"${en('family.made.add')}>${t('family.made.add')}</a> · <a href="/family/link"${en('family.check.linkCta')}>${t('family.check.linkCta')}</a></p>` : ''}`
      : html`<p class="small">${tHtml(t, 'family.link.step1')}</p>${kids.length < max ? html`<p class="small"><a href="/family/link"${en('family.check.linkCta')}>${t('family.check.linkCta')}</a></p>` : ''}`;
  }
  let s3;
  if (planOn) s3 = html`<p class="small">${w('span', 'family.check.planOn')}</p>`;
  else if (checkoutWait) s3 = '';
  else {
    // A plan this grown-up can't buy now (not on sale yet, e.g. a test key and not a billing tester) is not promised.
    s3 = html`${w('p', !sale ? 'family.check.notOnSale' : hidden ? 'family.check.staying' : 'family.check.planWhy', ' class="small"')}
      ${sale ? html`<p class="small famcheck-acts"><a href="/plans">${t('family.page.seePlans')}</a></p>` : ''}
      ${linked && !hidden ? html`<form data-api="/api/family/checklist/hide" data-reload class="famcheck-hide"><button class="btn btn-sm" type="submit"${en('family.check.hide')}>${t('family.check.hide')}</button></form>` : ''}`;
  }
  const list = html`<ol class="famcheck-list">
    ${step(1, true, 'family.check.account')}
    ${step(2, linked, made ? 'family.check.step2Made' : 'family.check.link', s2)}
    ${step(3, planOn, 'family.check.plan', s3)}</ol>`;
  if (allSet) {
    return html`<details class="panel famcheck folded" id="famcheck"><summary><span aria-hidden="true">✓</span> ${w('span', 'family.check.allSet')}</summary>${list}</details>`;
  }
  return html`<section class="panel famcheck" id="famcheck" aria-labelledby="famcheck-h">${w('h2', 'family.check.heading', ' id="famcheck-h"')}${list}</section>`;
}

/** The password typed again, inside a payment form. Always there: hidden (and not required) while this sign-in typed it
 *  in the last 10 minutes, so a page left open longer (or brought back from Stripe with Back) can still ask for it: the
 *  server's 403 needPassword makes app.js show it ([data-reauth]). */
export async function passwordField(req, id) {
  const t = req.t, fresh = await C.reauthFresh(req.sessionId);
  return html`<div class="field" data-reauth ${fresh ? 'hidden' : ''}><label for="${id}">${t('family.billing.password.label')}</label>
    <input class="input" id="${id}" name="password" type="password" dir="ltr" autocomplete="current-password" ${fresh ? '' : 'required'} maxlength="72" aria-describedby="${id}-hint">
    <span class="hint" id="${id}-hint">${t('family.billing.password.hint')}</span><span class="err" id="${id}-err" aria-live="polite"></span></div>`;
}
/** The first day of next month (UTC): when a family's extra messages start again. */
const nextMonthUtc = (t0 = Date.now()) => { const d = new Date(t0); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };

/**
 * The plan card of /family: which plan the family has (Free, Basic or Family) and its state, extra messages left this
 * month, Manage billing (the Customer Portal, where Basic and Family are switched), and Change plan (/plans). A plan
 * picked on /plans and not paid yet is offered here, with everything a grown-up should read before paying (renewal,
 * cancelling, refunds, the plan's limits, tax, US only). Coming back from Checkout (?checkout=…) it waits for the plan.
 */
async function planPanel(req, fam, plan, kids, chosen) {
  const t = req.t, f = req.fmt, u = req.user;
  const sub = plan.subscription;
  const customer = C.mayBill(u) ? await customerOf('family', fam.id) : null;
  const portal = customer ? html`<form data-api="/api/billing/portal" class="planform">${await passwordField(req, 'pw-portal')}<p class="err form-err" aria-live="polite"></p>
      <button class="btn" type="submit">${t('family.billing.manage')}</button></form>` : '';
  const checkoutId = typeof req.query.checkout === 'string' ? req.query.checkout.slice(0, 200) : '';
  const head = html`<h2 id="plan-h">${t('family.page.yourPlan')}</h2>`;
  // Back from Checkout and the plan isn't on yet: only the wait (no "Free plan", no Subscribe: they just paid).
  if (checkoutId && !plan.entitled) {
    return html`<section class="panel" aria-labelledby="plan-h" id="plan">${head}
      <div class="notice" role="status" data-checkout-wait="${checkoutId}" data-back="${ADD_AFTER.checkout}">
        <p style="margin:0">${ico('⏳', { size: 18 })} ${t('family.billing.waiting')}</p>
        <div data-slow hidden><p class="small" style="margin:.5em 0 0">${t('family.billing.slow')}</p>
          <p class="small" style="margin:.5em 0 0"><a href="/family">${t('family.billing.back')}</a></p></div></div></section>`;
  }
  const parts = [html`<p class="planname"><span class="planchip${plan.entitled ? ' paid' : ''}">${planName(t, plan.entitled ? plan.plan : null)}</span></p>`];
  if (plan.entitled) {
    const lim = B.planLimits(plan.plan);
    const month = await familyMonth(fam.id, today(), { beforeDay: true });
    const left = Math.max(0, lim.extra - month.used);
    let state;
    if (plan.via === 'grant') state = t('family.billing.grant', { date: f.date(plan.grant.until) });
    else if (sub.status === 'past_due') state = t('family.billing.pastDue', { date: f.date(sub.grace_until) });
    else if (sub.cancel_at_period_end) state = t('family.billing.ends', { date: f.date(sub.current_period_end) });
    else state = t(sub.interval === 'year' ? 'family.billing.renewsYearly' : 'family.billing.renewsMonthly', { date: f.date(sub.current_period_end) });
    parts.push(html`<p>${state}</p>
      <p class="planextras"><b>${t('family.billing.extrasLeft', { left, total: lim.extra })}</b><br>
        <span class="small muted">${t('family.billing.extrasReset', { date: f.day(nextMonthUtc()) })}</span></p>
      <p class="small muted">${t(plan.plan === 'basic' ? 'family.billing.coversBasic' : 'family.billing.coversFamily', { max: lim.maxChildren })} ${limitsText(t, { reset: false, extra: lim.extra })}</p>
      ${chosen && chosen.plan !== plan.plan && portal ? html`<p class="notice" role="status">${t('family.billing.switchHow', { plan: planName(t, chosen.plan) })}</p>` : ''}
      <div class="row planbtns">${portal}<a class="btn" href="/plans">${t('family.page.changePlan')}</a></div>`);
  } else {
    const unsettled = C.mayBill(u) && (await C.unsettledPlan(fam.id));
    parts.push(html`<p>${t('family.page.planFreeText')}</p>`);
    if (unsettled) parts.push(html`<p class="notice warn">${t('family.billing.errors.fixPayment')}</p>`);
    else if (chosen) parts.push(await checkoutForm(req, chosen, fam, kids));
    else parts.push(html`<p><a class="btn btn-primary" href="/plans">${t('family.page.seePlans')}</a></p>`);
    if (portal) parts.push(html`<p class="small muted">${t('family.billing.history')}</p>${portal}`);
  }
  return html`<section class="panel" aria-labelledby="plan-h" id="plan">${head}
    ${parts}</section>`;
}

/** The form that pays for a picked plan: what it gives, the terms, the password again and one button per period (the
 *  picked one first). Not on sale (a test key and not a billing tester, prices unreadable): says so instead. */
async function checkoutForm(req, chosen, fam, kids = []) {
  const t = req.t, f = req.fmt, u = req.user;
  const prices = C.mayBill(u) ? await C.familyPrices(chosen.plan) : null;
  const heading = html`<h3>${t(chosen.plan === 'basic' ? 'family.checkout.headingBasic' : 'family.checkout.headingFamily')}</h3>`;
  const other = html`<p class="small" style="margin-bottom:0"><a href="/plans">${t('family.checkout.other')}</a></p>`;
  if (!prices) return html`<div class="planpick">${heading}<p class="small muted">${t('family.checkout.soon')}</p>${other}</div>`;
  const lim = B.planLimits(chosen.plan);
  // Basic covers one child: with more children already linked (or asked), say before paying which one it covers (the
  // first linked, as coveredChildren counts) and that the others keep the free messages, with the Family plan one tap away.
  let many = '';
  if (chosen.plan === 'basic' && kids.length > 1) {
    const firstId = (await coveredChildren(fam.id, 'basic'))[0];
    const first = firstId && kids.find(k => k.child_id === firstId);
    const toFamily = html`<a href="/family?plan=family&interval=${chosen.interval}#checkout">${t('family.checkout.basicManyLink')}</a>`;
    many = html`<div class="notice warn" id="basic-many"><p style="margin-top:0">${first
      ? tHtml(t, 'family.checkout.basicMany', { name: html`<b><bdi>${first.display_name}</bdi></b>` })
      : t('family.checkout.basicManyPending')}</p><p style="margin-bottom:0">${toFamily}</p></div>`;
  }
  const btn = iv => html`<button class="btn ${iv === chosen.interval ? 'btn-primary' : ''}" type="submit" name="interval" value="${iv}">${t(iv === 'year' ? 'family.billing.subscribeYearly' : 'family.billing.subscribeMonthly', { price: f.money(prices[iv].unitAmount) })}</button>`;
  const order = chosen.interval === 'year' ? ['year', 'month'] : ['month', 'year'];
  return html`<form data-api="/api/billing/family/checkout" class="planform planpick" id="checkout">
    ${heading}<input type="hidden" name="plan" value="${chosen.plan}">
    <p>${chosen.plan === 'basic' ? t('plans.basic.what', { extra: lim.extra }) : t('family.landing.what.p1', { extra: lim.extra, max: lim.maxChildren })}</p>
    ${many}${kids.length ? '' : html`<p class="small">${t('family.checkout.addAfter')}</p>`}
    <ul class="small planterms">
      <li>${t('family.billing.terms.renew')}</li>
      <li>${t('family.billing.terms.cancel')}</li>
      <li>${t('family.billing.terms.refund')}</li>
      <li>${limitsText(t, { extra: lim.extra })}</li>
      <li>${t('family.billing.terms.taxPlans')}</li>
    </ul>
    ${config.termsPublished ? html`<p class="small">${tHtml(t, 'family.billing.terms.agree', { terms: html`<a href="/terms">${t('family.billing.terms.link')}</a>` })}</p>` : html`<p class="small">${tHtml(t, 'family.billing.legal')}</p>`}
    ${await passwordField(req, 'pw-checkout')}
    <p class="err form-err" aria-live="polite"></p>
    <div class="row planbtns">${order.map(btn)}</div>
    <p class="small muted">${t('family.billing.stripe')}</p>
    ${other}
  </form>`;
}

// ---------------------------------------------------------------- Spark Packs and asks (services/sparks.js)
/** The packs on sale with their Stripe prices: [{ size, messages, unitAmount }] (sizes whose one-time Price is missing are
 *  left out), or null when packs can't be sold here (billing off, no "Family" payment method configuration, Stripe
 *  unreadable). */
export async function sparkPrices() {
  if (!S.billingOn() || !config.stripePmcFamily) return null;
  try {
    const p = await S.prices();
    const out = sparks.SIZE_KEYS.map(size => ({ size, messages: sparks.SIZES[size].messages, price: p[sparks.SIZES[size].lookupKey] }))
      .filter(x => x.price && !x.price.interval).map(x => ({ size: x.size, messages: x.messages, unitAmount: x.price.unitAmount }));
    return out.length ? out : null;
  } catch (e) {
    log('warn', 'billing: prices not read', e instanceof S.StripeCallError ? e.fields : { error: e.message });
    return null;
  }
}
/**
 * The Spark Packs card of /family (#sparks): the family's Spark Pack messages left and when the next ones end, the pack
 * picker (a plan on, password again, one button per size with its price) and the family's packs. Shown with a plan on,
 * while packs are left or were bought, and when asked for (?sparks=1, the Studio's card). Back from Checkout
 * (?sparks_checkout=…) it waits for the pack.
 */
async function sparksPanel(req, fam, plan) {
  const t = req.t, f = req.fmt, u = req.user;
  const left = await sparks.balance(fam.id), list = await sparks.packsOf(fam.id);
  const sid = typeof req.query.sparks_checkout === 'string' ? req.query.sparks_checkout.slice(0, 200) : '';
  if (!plan.entitled && !left && !list.length && !sid && !req.query.sparks) return '';
  const head = html`<h2 id="sparks-h">${ico('⚡', { size: 28 })} ${t('family.sparks.heading')}</h2>`;
  if (sid) {
    return html`<section class="panel sparks" aria-labelledby="sparks-h" id="sparks">${head}
      <div class="notice" role="status" data-checkout-wait="${sid}" data-status-url="/api/billing/sparks/status" data-back="/family#sparks" data-done="${t('family.sparks.done')}">
        <p style="margin:0">${ico('⏳', { size: 18 })} ${t('family.sparks.waiting')}</p>
        <div data-slow hidden><p class="small" style="margin:.5em 0 0">${t('family.billing.slow')}</p>
          <p class="small" style="margin:.5em 0 0"><a href="/family#sparks">${t('family.billing.back')}</a></p></div></div></section>`;
  }
  const parts = [html`<p>${t('family.sparks.intro')}</p>`];
  const next = await sparks.nextExpiry(fam.id);
  parts.push(html`<p class="planextras" id="sparks-left"><b>${left ? t('family.sparks.left', { n: left }) : t('family.sparks.none')}</b>${next ? html`<br><span class="small muted">${t('family.sparks.expires', { date: f.date(next) })}</span>` : ''}</p>`);
  if (!plan.entitled) parts.push(html`<p class="small">${t('family.sparks.needPlan')} <a href="/plans">${t('family.page.seePlans')}</a></p>`);
  else {
    const prices = C.mayBill(u) ? await sparkPrices() : null;
    if (!prices) parts.push(html`<p class="small muted">${t('family.sparks.soon')}</p>`);
    else {
      parts.push(html`<form data-api="/api/billing/family/sparks" class="planform planpick sparkpick" id="sparks-buy">
        <h3>${t('family.sparks.pick')}</h3>
        <ul class="small planterms">
          <li>${t('family.sparks.terms.once')}</li>
          <li>${t('family.sparks.terms.who', { max: config.familyMaxChildren })}</li>
          <li>${t('family.sparks.terms.expire', { days: config.sparkExpiryDays })}</li>
          <li>${t('family.sparks.terms.daily', { max: config.sparkDailyMax })}</li>
          <li>${t('family.sparks.terms.refund')}</li>
          <li>${t('family.billing.terms.taxPlans')}</li>
        </ul>
        ${await passwordField(req, 'pw-sparks')}
        <p class="err form-err" aria-live="polite"></p>
        <div class="row planbtns sparkbtns">${prices.map((p, i) => html`<button class="btn ${i === 1 ? 'btn-primary' : ''}" type="submit" name="pack" value="${p.size}">${ico('⚡', { size: 18 })} ${t('family.sparks.buy', { n: p.messages, price: f.money(p.unitAmount) })}</button>`)}</div>
        <p class="small muted">${t('family.billing.stripe')}</p>
      </form>`);
    }
  }
  if (list.length) {
    const state = p => { const st = sparks.packState(p); return st === 'active' ? t('family.sparks.state.active', { left: p.remaining, n: p.messages, date: f.date(p.expires_at) }) : t(`family.sparks.state.${st}`); };
    parts.push(html`<h3 class="small">${t('family.sparks.history')}</h3><ul class="sparklist small">${list.map(p => html`<li><span>${p.source === 'grant' ? t('family.sparks.grant', { n: p.messages }) : t('family.sparks.pack', { n: p.messages })} · <span class="muted">${f.date(p.paid_at || p.created_at)}</span></span> <span class="sparkstate">${state(p)}</span></li>`)}</ul>`);
  }
  return html`<section class="panel sparks" aria-labelledby="sparks-h" id="sparks">${head}${parts}</section>`;
}
/** A child's "Ask my grown-up" from the Builder's daily-limit card: who asked, when, and one tap to the plans or a Spark
 *  Pack, or Dismiss. Seeing them here clears the Family badge. */
async function asksPanel(req, fam) {
  const t = req.t, f = req.fmt;
  const asks = await sparks.asksFor(fam.id);
  if (!asks.length) return '';
  await sparks.markSeen(fam.id);
  return html`<section class="panel famasks" aria-labelledby="asks-h" id="asks"><h2 id="asks-h">${ico('🙋', { size: 28 })} ${t('family.asks.heading')}</h2>
    <ul class="famasks-list">${asks.map(a => html`<li class="famask" data-ask="${a.id}"><p>${tHtml(t, a.kind === 'spark' ? 'family.asks.spark' : 'family.asks.plan', { name: html`<b><bdi>${a.name}</bdi></b>` })} <span class="small muted">${f.ago(a.created_at)}</span></p>
      <div class="row">${a.kind === 'spark' ? html`<a class="btn btn-primary btn-sm" href="/family?sparks=1#sparks">${ico('⚡', { size: 18 })} ${t('family.asks.getSpark')}</a>` : html`<a class="btn btn-primary btn-sm" href="/plans">${t('family.page.seePlans')}</a>`}
        <form data-api="/api/family/asks/${a.id}/dismiss" data-reload><button class="btn btn-sm" type="submit">${t('family.asks.dismiss')}</button></form></div></li>`)}</ul></section>`;
}

// ---------------------------------------------------------------- paying (chunk 4)
/** Billing APIs: families on for this request (BILLING_PUBLIC or the preview cookie) and a grown-up account; anyone
 *  else gets a 404, as if the address weren't there. */
const billingGate = async (req, res, next) => (F.familiesOn(req) && auth.isGrownup(req.user) && !req.user.banned ? next() : await nope(req, res));
/** With a test key only billing testers may pay or open the Portal (D14). */
const testerGate = (req, res, next) => (C.mayBill(req.user) ? next() : res.status(403).json({ error: req.t('family.billing.errors.notOpen') }));
/** The password typed again within the last 10 minutes (sessions.reauth_at), or in this very request. Wrong
 *  passwords are limited to 5 per 15 minutes per account here, and also count toward the account's sign-in lock
 *  (LOGIN.userFails, like /api/me/password): a locked account takes no password here either, so a device left signed
 *  in gives no more guesses than the sign-in page. */
export const REAUTH_TRIES = { fails: 5, window: 900e3 };
export async function stepUp(req, res, next) {
  if (await C.reauthFresh(req.sessionId)) return next();
  const t = req.t, key = `reauth-fail:${req.user.id}`, lockKey = loginLockKey(req.user.username);
  const held = await sharedTry([[key, REAUTH_TRIES.fails, REAUTH_TRIES.window], [lockKey, LOGIN.userFails, LOGIN.window]]);   // as /api/me/password
  try {
    if (held.over) return res.status(429).json({ error: t('family.errors.tooMany') });
    const pw = String((req.body || {}).password ?? '');
    if (!pw) { await held.release(); return res.status(403).json({ error: t('family.billing.password.needed'), field: 'password', needPassword: true }); }
    if (!auth.verifyPassword(req.user, pw)) {
      await held.fail();
      return res.status(403).json({ error: t('family.billing.password.wrong'), field: 'password', needPassword: true });
    }
  } finally { await held.release(); }
  await C.markReauth(req.sessionId);
  next();
}
export const stripeTrouble = (req, res, e) => {
  log('warn', 'billing: Stripe call failed', e instanceof S.StripeCallError ? e.fields : { error: e.message });
  res.status(502).json({ error: req.t('family.billing.errors.stripe') });
};
router.post('/api/billing/family/checkout', billingGate, rateLimit('billing-checkout', 10, 600e3), testerGate, stepUp, async (req, res) => {
  const t = req.t, { interval, plan = 'family' } = req.body || {};
  if ((interval !== 'month' && interval !== 'year') || !C.FAMILY_PLANS.includes(plan)) return res.status(400).json({ error: t('errors.api.badRequest') });
  // Pay first, add children after: no child needs to be linked before paying.
  const fam = await F.ensureFamily(req.user);
  try {
    const r = await C.startFamilyCheckout({ family: fam, user: req.user, plan, interval, base: C.baseUrl(req) });
    if (!r.ok) return res.status(409).json({ error: t(`family.billing.errors.${r.code}`) });
    res.json({ ok: true, redirect: r.url });
  } catch (e) { stripeTrouble(req, res, e); }
});
router.post('/api/billing/portal', billingGate, rateLimit('billing-portal', 20, 600e3), testerGate, stepUp, async (req, res) => {
  const fam = await F.ensureFamily(req.user);
  try {
    const r = await C.startPortal({ family: fam, user: req.user, base: C.baseUrl(req) });
    if (!r.ok) return res.status(409).json({ error: req.t(`family.billing.errors.${r.code}`) });
    res.json({ ok: true, redirect: r.url });
  } catch (e) { stripeTrouble(req, res, e); }
});
// Spark Packs (services/sparks.js): one-time Checkout for a family whose plan is on. The server decides the price (the
// Stripe Price of the size's lookup key) and the messages (SIZES); the page sends only a size key.
router.post('/api/billing/family/sparks', billingGate, rateLimit('billing-sparks', 10, 600e3), testerGate, stepUp, async (req, res) => {
  const t = req.t, size = String((req.body || {}).pack || '');
  if (!sparks.SIZE_KEYS.includes(size)) return res.status(400).json({ error: t('errors.api.badRequest') });
  const fam = await F.ensureFamily(req.user);
  try {
    const r = await sparks.startCheckout({ family: fam, user: req.user, size, base: C.baseUrl(req) });
    if (!r.ok) return res.status(r.code === 'badPack' ? 400 : 409).json({ error: t(r.code === 'badPack' ? 'errors.api.badRequest' : r.code === 'noPlan' ? 'family.sparks.errors.noPlan' : 'family.sparks.errors.noPrice') });
    res.json({ ok: true, redirect: r.url });
  } catch (e) { stripeTrouble(req, res, e); }
});
/** The Spark Pack return page's poll: { state: 'active' | 'processing' | 'failed' | 'not_yours' }. */
router.get('/api/billing/sparks/status', billingGate, rateLimit('billing-status', 60, 60e3), async (req, res) => {
  const fam = await F.ensureFamily(req.user);
  const id = typeof req.query.checkout === 'string' ? req.query.checkout : '';
  res.set('Cache-Control', 'no-store').json({ state: await sparks.checkoutReturn(fam.id, id) });
});
router.post('/api/family/asks/:id/dismiss', grownupOnly, rateLimit('family-asks', 30, 60e3), async (req, res) => {
  const fam = await F.familyOfOwner(req.user.id);
  if (!fam || !(await sparks.dismissAsk(req.user, fam.id, req.params.id))) return res.status(404).json({ error: req.t('errors.api.notFound') });
  res.json({ ok: true });
});
/** The return page's poll: { state: 'active' | 'processing' | 'not_yours' | 'none' }. With ?checkout=<session id> it
 *  also runs the shared sync's fallback, which only trusts the session's own owner. */
router.get('/api/billing/status', billingGate, rateLimit('billing-status', 60, 60e3), async (req, res) => {
  const fam = await F.ensureFamily(req.user);
  const id = typeof req.query.checkout === 'string' ? req.query.checkout : '';
  const state = id ? await C.checkoutReturn(fam, id) : (await F.familyPlan(fam.id)).entitled ? 'active' : 'none';
  res.set('Cache-Control', 'no-store').json({ state });
});

// ---------------------------------------------------------------- /family/connections
// A grown-up's connections: other grown-ups only, added by friend code (services/friends.js refuses a kid's code with
// the same "not found" as a wrong code). They see each other's "My grown-up connections" games. Nothing else: no chat,
// no profiles, no pictures but the plain grown-up one, and nothing about anyone's children.
router.get('/family/connections', grownupOnly, async (req, res) => {
  const t = req.t, u = req.user;
  const en = key => (t.own(key) ? '' : raw(' lang="en" dir="ltr"'));
  const who = p => html`<span class="avatar" style="--s:40px;--c:${auth.GROWNUP_COLOR}" aria-hidden="true">${auth.GROWNUP_AVATAR}</span>
    <div class="famkid-main"><b><bdi>${p.display_name}</bdi></b> <span class="muted small"><bdi>@${p.username}</bdi></span></div>`;
  const act = (p, action, label, cls = 'btn') => html`<form data-api="/api/friends/${p.id}/${action}" data-reload><button class="${cls}" type="submit"${en(`connections.${action}`)}>${label}</button></form>`;
  const inc = await friends.incoming(u.id), out = await friends.outgoing(u.id), list = await friends.list(u.id);
  const section = (id, key, rows) => (rows.length ? html`<section class="panel" aria-labelledby="${id}"><h2 id="${id}"${en(key)}>${t(key)}</h2><ul class="famkids">${rows}</ul></section>` : '');
  const body = html`<div class="pagehead"><h1${en('connections.heading')}>${ico('🤝', { size: 36 })} ${t('connections.heading')}</h1>${notYou(req, { plain: true })}</div>
  <section class="panel" aria-labelledby="conn-code-h">
    <p${en('connections.intro')}>${t('connections.intro')}</p>
    <p class="notice"${en('connections.adultsOnly')}>${ico('🛡️', { size: 18 })} ${t('connections.adultsOnly')}</p>
    <h2 id="conn-code-h"${en('connections.yourCode')}>${t('connections.yourCode')}</h2>
    <p><span class="bigcode" id="mycode" dir="ltr">${(await friends.codeOf(u)) || ''}</span></p>
    <p class="small muted"${en('connections.codeHelp')}>${t('connections.codeHelp')}</p>
    <form data-api="/api/friends/add" data-reload novalidate class="conn-add">
      <div class="field"><label for="code"${en('connections.addLabel')}>${t('connections.addLabel')}</label>
        <input class="input codeinput" id="code" name="code" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" required><span class="err" id="code-err" aria-live="polite"></span></div>
      <p class="err form-err" aria-live="polite"></p>
      <button class="btn btn-primary" type="submit"${en('connections.addBtn')}>${t('connections.addBtn')}</button>
    </form>
  </section>
  ${section('conn-in-h', 'connections.incoming', inc.map(p => html`<li class="famkid">${who(p)}<div class="row">${act(p, 'accept', t('connections.accept'), 'btn btn-primary')}${act(p, 'decline', t('connections.decline'))}</div></li>`))}
  ${section('conn-out-h', 'connections.outgoing', out.map(p => html`<li class="famkid">${who(p)}${act(p, 'cancel', t('connections.cancel'))}</li>`))}
  <section class="panel" aria-labelledby="conn-list-h"><h2 id="conn-list-h"${en('connections.list')}>${t('connections.list')}</h2>
    ${list.length ? html`<ul class="famkids">${list.map(p => html`<li class="famkid">${who(p)}${act(p, 'remove', t('connections.remove'))}</li>`)}</ul>` : html`<p class="muted"${en('connections.empty')}>${t('connections.empty')}</p>`}
  </section>`;
  await page(req, res, { title: t('connections.title'), active: 'family', back: '/family', backLabel: t('family.page.title'), body, head: raw(`<link rel="stylesheet" href="/css/community.css?v=${VERSION}">`) });
});


/** The hidden field that brings a form's answer back to "Add your kids" (/family/add) instead of /family. */
const backToAdd = then => (then ? html`<input type="hidden" name="then" value="add">` : '');
/** Link a child with their code: the steps and the form. On /family/link and, inline, on "Add your kids" ({ then }). */
function linkForm(req, { then = false } = {}) {
  const t = req.t;
  return html`<ol class="steps"><li>${tHtml(t, 'family.link.step1')}</li><li>${t('family.link.step2Day')}</li><li>${t('family.link.step3')}</li></ol>
    <form data-api="/api/family/link" novalidate>${backToAdd(then)}
      <div class="field"><label for="code">${t('family.link.label')}</label>
        <input class="input codeinput" id="code" name="code" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="K7Q-4MZ9" required><span class="err" id="code-err" aria-live="polite"></span></div>
      <p class="err form-err" aria-live="polite"></p>
      <button class="btn btn-primary btn-block" type="submit">${t('family.link.submit')}</button>
    </form>`;
}
router.get('/family/link', grownupOnly, async (req, res) => {
  const t = req.t;
  const body = html`<div class="authbox"><div class="panel">
    <h1>${t('family.link.heading')}</h1>
    ${linkForm(req)}</div></div>`;
  await page(req, res, { title: t('family.link.title'), active: 'family', back: '/family', backLabel: t('family.page.title'), body, head: raw(`<link rel="stylesheet" href="/css/community.css?v=${VERSION}">`) });
});

/**
 * "Add your kids" (/family/add): where a new grown-up lands right after signing up (ADD_AFTER.signup) and right after
 * paying (ADD_AFTER.checkout), and the Children panel's add button on /family. Two choices side by side: "Make my
 * child's account" (only while madeOn: the same form, direct notice and boxes as /family/children/new, posting to the
 * same API) and "Link my child's existing account" (the same code form as /family/link, same API). ?how=make|link
 * opens one of them inline (no script needed); their answer comes back here (then=add), where the children added so
 * far are listed (display names, to this grown-up only) with "Add another" while there is room and Done. "I'll do this
 * later" goes to /family, and nothing asks again. A child just made here comes back with ?made=<token>: the step says
 * the account is ready and Switch / Done go on to /family?made=<token> (Switch open), like /family/children/new.
 * Nothing here is about paying: a plan and a child are separate steps.
 */
export const ADD_AFTER = { signup: '/family/add?from=signup', checkout: '/family/add?from=checkout' };
router.get('/family/add', grownupOnly, async (req, res) => {
  const t = req.t, u = req.user;
  const en = key => enAttr(t, key);
  const el = (tag, key, attrs = '', vars) => raw(`<${tag}${attrs}${en(key)}>${html`${t(key, vars)}`}</${tag}>`);
  const fam = await F.ensureFamily(u);
  const kids = await F.childrenOf(fam.id), plan = await F.familyPlan(fam.id), max = await F.maxChildrenFor(fam.id);
  const made = F.madeOn(req);
  const from = req.query.from === 'signup' || req.query.from === 'checkout' ? req.query.from : '';
  const how = req.query.how === 'make' && made ? 'make' : req.query.how === 'link' || !made ? 'link' : '';
  const room = kids.length < max;
  // Where the step starts from: a thank-you after paying, "your account is ready" after signing up.
  const hello = from === 'checkout' && plan.entitled
    ? html`<p class="notice good" role="status"><span aria-hidden="true">🎉</span> ${t('family.billing.welcomePlan', { plan: planName(t, plan.plan) })}</p>`
    : from === 'signup' ? html`<p class="notice good" role="status"><span aria-hidden="true">✅</span> ${el('span', 'family.add.accountReady')}</p>` : '';
  const added = kids.length ? html`<section class="addkids-added" aria-labelledby="addkids-added-h">${el('h2', 'family.add.added', ' id="addkids-added-h"')}
    <ul class="famkids">${kids.map(k => (k.status === 'pending'
      ? html`<li class="famkid pending"><span class="avatar" style="--s:36px;--c:var(--hover)" aria-hidden="true">⏳</span><div class="famkid-main">${t('family.page.pending')}</div></li>`
      : html`<li class="famkid">${avatar({ id: k.child_id, avatar: k.avatar, color: k.color, photo_at: 0, display_name: k.display_name }, 36)}<div class="famkid-main"><b><bdi>${k.display_name}</bdi></b></div></li>`))}</ul></section>` : '';
  const q = how => `/family/add?${from ? `from=${from}&` : ''}how=${how}#addkids-how`;
  const choice = (key, emoji, sub) => html`<a class="door addkids-choice" href="${q(key)}"${how === key ? raw(' aria-current="true"') : ''}>
    <span class="door-e" aria-hidden="true">${emoji}</span><span class="door-t">${el('span', `family.add.${key}Title`, ' class="door-h"')}${el('span', sub, ' class="door-s"')}</span></a>`;
  let adding;
  if (!room) {
    adding = html`<p class="notice" role="status">${plan.entitled && plan.plan === 'basic' ? t('family.page.fullBasic', { max: config.familyMaxChildren }) : t('family.page.full', { max })}</p>`;
  } else {
    const pickKey = kids.length ? 'family.add.another' : 'family.add.pick';
    const choices = made ? html`${el('h2', pickKey, ' id="addkids-pick-h"')}
      <div class="addkids-choices" role="group" aria-labelledby="addkids-pick-h">${choice('make', '🧒', 'family.add.makeSub')}${choice('link', '🔗', 'family.add.linkSub')}</div>` : '';
    const inner = how === 'make' ? await madeFormBox(req, fam, { then: true }) : how === 'link' ? linkForm(req, { then: true }) : '';
    // Parent-made accounts off: linking is the only way, so it is open straight away under its own heading.
    adding = html`${choices}${how ? html`<section class="addkids-how" id="addkids-how" aria-labelledby="addkids-how-h">
      ${el('h2', how === 'make' ? 'family.made.heading' : made ? 'family.add.linkTitle' : kids.length ? 'family.add.another' : 'family.add.linkTitle', ' id="addkids-how-h"')}
      ${how === 'make' ? el('p', 'family.made.intro', ' class="muted small"') : ''}${inner}</section>` : ''}`;
  }
  // Right after making an account here (?made=<token>, as /family gets it from /family/children/new): the child made by
  // this family says it is ready, and Done (and "Switch to <name>") go on to /family?made=<token>, where Switch is open.
  const justMade = made && typeof req.query.made === 'string'
    ? kids.find(k => k.made_link === 1 && k.made_by_family === fam.id && F.requestToken(fam.id, k.child_id) === req.query.made) : null;
  const doneHref = justMade ? `/family?made=${encodeURIComponent(req.query.made)}` : '/family';
  const ready = justMade ? html`<p class="notice good famkid-ready" role="status"${en('family.made.ready')}>✅ ${t('family.made.ready', { name: justMade.display_name })}</p>` : '';
  // Done once a child is added; until then "I'll do this later". Either way /family, and nothing asks again.
  const leave = kids.length ? html`${justMade ? html`<a class="btn btn-primary" href="${doneHref}#made-switch"${en('family.switch.button')}>${t('family.switch.button', { name: justMade.display_name })}</a>` : ''}<a class="btn${justMade ? '' : ' btn-primary'}" href="${doneHref}"${en('family.add.done')}>${t('family.add.done')}</a>`
    : html`<a class="btn" href="/family"${en('family.add.later')}>${t('family.add.later')}</a>`;
  const body = html`<div class="authbox addkids"><div class="panel">
    ${from === 'signup' ? html`<div class="ob-top"><span></span>${progress(req, 2, 2)}</div>` : ''}
    ${hello}
    ${ready}
    ${el('h1', 'family.add.heading')}
    ${el('p', made ? 'family.add.intro' : 'family.add.introLink', ' class="muted"')}
    ${added}
    ${adding}
    <div class="row addkids-leave">${leave}${kids.length ? '' : el('span', 'family.add.laterNote', ' class="small muted"')}</div>
  </div></div>`;
  await page(req, res, { title: t('family.add.title'), active: 'family', back: '/family', backLabel: t('family.page.title'), body, head: html`${raw(`<link rel="stylesheet" href="/css/community.css?v=${VERSION}">`)}${from === 'signup' ? SIGNUP_CSS : ''}` });
});

// Typing a child's code: 10 wrong codes per 15 minutes per grown-up (and 60 per address), counted like sign-in
// failures. With ~2.7e10 possible codes that live 1 hour, guessing one is hopeless.
export const LINK_TRIES = { userFails: 10, ipFails: 60, window: 900e3 };
router.post('/api/family/link', grownupOnly, async (req, res) => {
  const t = req.t, u = req.user, ip = ipOf(req);
  const uKey = `family-link-fail:${u.id}`, ipKey = `family-link-ip:${ip}`;
  if (count(uKey) >= LINK_TRIES.userFails || count(ipKey) >= LINK_TRIES.ipFails) return res.status(429).json({ error: t('family.errors.tooMany') });
  const code = String((req.body || {}).code || '').trim();
  if (!code) return res.status(400).json({ error: t('family.errors.typeCode'), field: 'code' });
  const r = await F.redeem(u, code);
  if (!r.ok) {
    if (r.code === 'badCode') { allow(uKey, LINK_TRIES.userFails, LINK_TRIES.window); allow(ipKey, LINK_TRIES.ipFails, LINK_TRIES.window); }
    const status = r.code === 'notGrownup' ? 404 : r.code === 'badCode' ? 400 : 409;
    return res.status(status).json({ error: t(`family.errors.${r.code === 'notGrownup' || r.code === 'badCode' ? 'badCodeDay' : r.code}`, { max: r.code === 'full' ? await F.maxChildrenFor((await F.familyOfOwner(u.id))?.id) : config.familyMaxChildren }), field: 'code' });
  }
  res.json({ ok: true, redirect: (req.body || {}).then === 'add' ? '/family/add' : '/family', toast: t('family.link.sent') });
});
// "Free is fine": hides the checklist's plan step for good (the plan card below still has See plans).
router.post('/api/family/checklist/hide', grownupOnly, rateLimit('family-checklist', 20, 60e3), async (req, res) => {
  await F.hideChecklist((await F.ensureFamily(req.user)).id);
  res.json({ ok: true });
});
router.post('/api/family/children/:id/remove', grownupOnly, rateLimit('family-remove', 30, 60e3), async (req, res) => {
  // A child this family made (on the link made with the account) has no Remove, also while PARENT_MADE_CHILDREN is off:
  // the grown-up knows the password, so unlinking would leave an account an adult can still sign in to (decisions.md).
  if (await F.madeChild(req.user, req.params.id)) return res.status(404).json({ error: req.t('family.errors.notFound') });
  const r = await F.removeChild(req.user, req.params.id);
  if (!r.ok) return res.status(404).json({ error: req.t('family.errors.notFound') });
  res.json({ ok: true, toast: req.t('family.page.removed') });
});

// ---------------------------------------------------------------- parent-made child accounts (madeOn)
// docs/decisions.md "Parent-made child accounts". Every page and API here: madeOn (families on and PARENT_MADE_CHILDREN=1)
// and the grown-up fence (madeOnly), else a 404 like an unknown address. The APIs are POST with a JSON body (csrfCheck runs
// on every route), behind the grown-up's step-up (their password within 10 minutes) and a flood guard. The child-only
// actions (madeKid) reach only a child this family made and is still linked to; a code-linked child is a 404.
/** Text in a language that doesn't have it yet is marked as English. */
const enAttr = (t, key) => (t.own(key) ? '' : raw(' lang="en" dir="ltr"'));
/** The tools on a made child's /family row: Switch to <name>, Change <name>'s password, What we keep, Delete. Right after
 *  making the account (?made=<token>) the row says it is ready and Switch is open. */
async function madeTools(req, fam, k) {
  const t = req.t, tok = F.requestToken(fam.id, k.child_id), name = k.display_name;
  const en = key => enAttr(t, key);
  const just = req.query.made === tok;
  return html`<div class="famkid-acts">
    ${just ? html`<p class="notice good famkid-ready" role="status"${en('family.made.ready')}>✅ ${t('family.made.ready', { name })}</p>` : ''}
    <details class="famkid-act"${just ? raw(' id="made-switch" open') : ''}><summary class="btn btn-primary"${en('family.switch.button')}>${t('family.switch.button', { name })}</summary>
      <form data-api="/api/family/children/${tok}/switch" novalidate>
        <p class="small"${en('family.switch.device')}>${t('family.switch.device', { name })}</p>
        <div class="field"><label for="sw-${tok}"${en('family.switch.childPw')}>${t('family.switch.childPw', { name })}</label>
          <input class="input" id="sw-${tok}" name="childPassword" type="password" dir="ltr" autocomplete="off" required maxlength="72"><span class="err" id="sw-${tok}-err" aria-live="polite"></span></div>
        ${await passwordField(req, `pw-sw-${tok}`)}
        <p class="err form-err" aria-live="polite"></p>
        <button class="btn btn-primary" type="submit"${en('family.switch.submit')}>${t('family.switch.submit', { name })}</button>
      </form></details>
    <details class="famkid-act"><summary class="btn"${en('family.childPw.button')}>${t('family.childPw.button', { name })}</summary>
      <form data-api="/api/family/children/${tok}/password" data-reset novalidate>
        <div class="field"><label for="cp-${tok}"${en('family.childPw.label')}>${t('family.childPw.label', { name })}</label>
          <input class="input" id="cp-${tok}" name="newPassword" type="password" dir="ltr" autocomplete="new-password" required minlength="6" maxlength="72" aria-describedby="cp-${tok}-hint">
          <span class="hint" id="cp-${tok}-hint"${en('family.made.pwHint')}>${t('family.made.pwHint')}</span><span class="err" id="cp-${tok}-err" aria-live="polite"></span></div>
        <div class="field"><label for="cpc-${tok}"${en('family.made.pwConfirm')}>${t('family.made.pwConfirm')}</label>
          <input class="input" id="cpc-${tok}" name="newConfirm" type="password" dir="ltr" autocomplete="new-password" required maxlength="72"><span class="err" id="cpc-${tok}-err" aria-live="polite"></span></div>
        ${await passwordField(req, `pw-cp-${tok}`)}
        <p class="err form-err" aria-live="polite"></p>
        <button class="btn btn-primary" type="submit"${en('family.childPw.submit')}>${t('family.childPw.submit')}</button>
      </form></details>
    <a class="btn" href="/family/children/${tok}/data"${en('family.kept.link')}>${t('family.kept.link')}</a>
    <a class="btn" href="/family/children/${tok}/data#delete"${en('family.kept.deleteLink')}>${t('family.kept.deleteLink')}</a>
  </div>`;
}

/** "Make your child's account" (/family/children/new, and inline on "Add your kids"): the name and password (kid rules), the grown-up's password when the step-up isn't
 *  fresh, the direct notice (family.made.notice.*: a COPPA 312.4 draft for the lawyer), "I've read this", the guardian
 *  statement and the no-consent sentence. Never asks for age, birthday, real name, school, photo, email or phone. */
async function madeFormBox(req, fam, { then = false } = {}) {
  const t = req.t;
  const en = key => enAttr(t, key);
  const el = (tag, key, attrs = '', vars) => raw(`<${tag}${attrs}${en(key)}>${html`${t(key, vars)}`}</${tag}>`);
  const cap = await F.madeLimit(fam);
  const capText = cap && (cap === 'yearCap' ? t('family.made.errors.yearCap', { max: F.MADE.perYear }) : cap === 'dayCap' ? t('family.made.errors.dayCap', { max: F.MADE.perDay })
    : cap === 'fullBasic' ? t('family.errors.fullBasic') : t('family.errors.full', { max: await F.maxChildrenFor(fam.id) }));
  const notice = html`<section class="made-notice" aria-labelledby="made-notice-h">
    ${el('h2', 'family.made.notice.h', ' id="made-notice-h"')}
    <ul class="small">${['keep', 'ai', 'who', 'howLong', 'rights'].map(k => el('li', `family.made.notice.${k}`))}</ul>
    <p class="small" style="margin-bottom:0"><a href="/privacy#made"${en('family.made.notice.more')}>${t('family.made.notice.more')}</a></p></section>`;
  const form = html`<form data-api="/api/family/children/new" novalidate>${backToAdd(then)}
      <div class="field"><label for="made-name"${en('family.made.nameLabel')}>${t('family.made.nameLabel')}</label>
        <input class="input" id="made-name" name="username" dir="ltr" autocomplete="off" required minlength="3" maxlength="16" autocapitalize="off" spellcheck="false" aria-describedby="made-name-hint">
        <button class="btn btn-sm name-idea" type="button" data-name-idea="made-name" hidden>🎲 ${t('auth.page.pickName')}</button>
        <span class="hint" id="made-name-hint"${en('family.made.nameHint')}>${t('family.made.nameHint')}</span><span class="err" id="made-name-err" aria-live="polite"></span></div>
      <div class="field"><label for="made-pw"${en('family.made.pwLabel')}>${t('family.made.pwLabel')}</label>
        <input class="input" id="made-pw" name="newPassword" type="password" dir="ltr" autocomplete="new-password" required minlength="6" maxlength="72" aria-describedby="made-pw-hint">
        <span class="hint" id="made-pw-hint"${en('family.made.pwHint')}>${t('family.made.pwHint')}</span><span class="err" id="made-pw-err" aria-live="polite"></span></div>
      <div class="field"><label for="made-confirm"${en('family.made.pwConfirm')}>${t('family.made.pwConfirm')}</label>
        <input class="input" id="made-confirm" name="newConfirm" type="password" dir="ltr" autocomplete="new-password" required maxlength="72"><span class="err" id="made-confirm-err" aria-live="polite"></span></div>
      ${await passwordField(req, 'pw-made')}
      ${notice}
      <div class="field"><label class="checkline"><input type="checkbox" id="made-ack" name="ack" value="1" required> <span${en('family.made.ack')}>${t('family.made.ack')}</span></label><span class="err" id="made-ack-err" aria-live="polite"></span></div>
      <div class="field"><label class="checkline"><input type="checkbox" id="made-guardian" name="guardian" value="1" required> <span${en('family.made.guardian')}>${t('family.made.guardian')}</span></label><span class="err" id="made-guardian-err" aria-live="polite"></span></div>
      ${el('p', 'family.made.noConsent', ' class="small made-noconsent"')}
      <p class="err form-err" aria-live="polite"></p>
      <button class="btn btn-primary btn-block btn-big" type="submit"${en('family.made.submit')}>${t('family.made.submit')}</button>
    </form>`;
  return cap ? html`<p class="notice warn" role="status">${capText}</p>` : form;
}
router.get('/family/children/new', madeOnly, async (req, res) => {
  const t = req.t, fam = await F.ensureFamily(req.user);
  const el = (tag, key, attrs = '') => raw(`<${tag}${attrs}${enAttr(t, key)}>${html`${t(key)}`}</${tag}>`);
  const body = html`<div class="authbox"><div class="panel">
    ${el('h1', 'family.made.heading')}
    ${el('p', 'family.made.intro', ' class="muted"')}
    ${await madeFormBox(req, fam)}
  </div></div>`;
  await page(req, res, { title: t('family.made.title'), active: 'family', back: '/family', backLabel: t('family.page.title'), body });
});

/** Refusal codes of F.createChildAccount -> [status, i18n key]. */
const MADE_ERRORS = {
  name: [400, 'errors.api.badRequest'], password: [400, 'errors.api.badRequest'], notGrownup: [404, 'errors.api.notFound'], reported: [409, 'family.made.errors.reported'], slowDown: [429, 'errors.api.slowDown'], tooManySignups: [429, 'auth.api.tooManySignups'],
  yearCap: [409, 'family.made.errors.yearCap'], dayCap: [409, 'family.made.errors.dayCap'], full: [409, 'family.errors.full'], fullBasic: [409, 'family.errors.fullBasic'],
  nameLikeYours: [400, 'family.made.errors.nameLikeYours'], nameTaken: [400, 'auth.api.nameTaken'], mismatch: [400, 'me.password.mismatch'],
  sameAsYours: [400, 'family.made.errors.sameAsYours'], needAck: [400, 'family.made.errors.needAck'], needGuardian: [400, 'family.made.errors.needGuardian'],
};
/** The form's own fields checked before the step-up, all at once (name, password typed twice, the two boxes), with the
 *  grown-up's password when the step-up isn't fresh: one answer lists everything to fix, so nobody goes round the form
 *  once per field. createChildAccount checks every rule again (and the ones that cost more, after the address limits). */
async function madeFieldsFirst(req, res, next) {
  const t = req.t, b = req.body || {}, errors = await F.childFieldErrors(req.user, { username: b.username, password: b.newPassword, confirm: b.newConfirm, ack: b.ack, guardian: b.guardian }, t);
  const fields = Object.keys(errors);
  if (!fields.length) return next();
  const out = Object.fromEntries(fields.map(f => [f, errors[f].error || t(MADE_ERRORS[errors[f].code][1])]));
  const needPw = !(await C.reauthFresh(req.sessionId));
  if (needPw && !String(b.password ?? '')) out.password = t('family.billing.password.needed');
  const field = fields[0];
  res.status(400).json({ error: out[field], field, errors: out, ...(needPw ? { needPassword: true } : {}) });
}
router.post('/api/family/children/new', madeOnly, rateLimit('family-child-new', 10, 3600e3), madeFieldsFirst, stepUp, async (req, res) => {
  const t = req.t, b = req.body || {};
  const r = await F.createChildAccount(req.user, { username: b.username, password: b.newPassword, confirm: b.newConfirm, ack: b.ack, guardian: b.guardian },
    { ip: ipOf(req), t, noticeVersion: LEGAL_UPDATED });
  if (!r.ok) {
    const [status, key] = MADE_ERRORS[r.code] || [400, 'errors.api.badRequest'];
    const fam = await F.familyOfOwner(req.user.id);
    const error = r.error || (r.code === 'reported' && config.contactEmail ? t('family.made.errors.reportedContact', { email: config.contactEmail })
      : t(key, { max: r.code === 'dayCap' ? F.MADE.perDay : r.code === 'full' && fam ? await F.maxChildrenFor(fam.id) : F.MADE.perYear }));
    return res.status(status).json({ error, ...(r.field ? { field: r.field } : {}) });
  }
  res.json({ ok: true, redirect: `${b.then === 'add' ? '/family/add' : '/family'}?made=${encodeURIComponent(r.token)}`, toast: t('family.made.done', { name: r.child.display_name }) });
});

/** Switch to <child>: a sign-in as the child, never an impersonation. Made accounts only (madeKid); not a banned,
 *  school-managed or non-standard account. The child's current password is needed: wrong tries count toward the
 *  child's own sign-in lock (LOGIN.userFails) and a per-grown-up key (SWITCH_TRIES), so this gives no more guesses than
 *  the sign-in page. Then, in one response: the grown-up's session row is deleted (no second cookie keeps it), a fresh
 *  child session starts (a new id, the child's own SESSION_RULES, no reauth_at), brb_ended is cleared, and the audit
 *  says who switched to whom. The only way back is a real grown-up sign-in. */
export const SWITCH_TRIES = { fails: 5, window: 900e3 };
router.post('/api/family/children/:token/switch', madeOnly, rateLimit('family-switch', 20, 900e3), madeKid, stepUp, async (req, res) => {
  const t = req.t, g = req.user, { child } = req.made;
  if (child.banned || child.managed_school || (await auth.accountKind(child)) !== 'standard') return await nope(req, res);
  const name = child.display_name, lockKey = loginLockKey(child.username), failKey = `switch-fail:${g.id}`;
  const held = await sharedTry([[lockKey, LOGIN.userFails, LOGIN.window], [failKey, SWITCH_TRIES.fails, SWITCH_TRIES.window]]);   // as /api/me/password
  try {
    if (held.over) return res.status(429).json({ error: t('family.errors.tooMany') });
    const pw = String((req.body || {}).childPassword ?? '');
    if (!pw) { await held.release(); return res.status(400).json({ error: t('family.switch.errors.need', { name }), field: 'childPassword' }); }
    if (!auth.verifyPassword(child, pw)) {
      await held.fail();
      return res.status(400).json({ error: t('family.switch.errors.wrong', { name }), field: 'childPassword' });
    }
  } finally { await held.release(); }
  await audit(g.id, 'family.switch', child.id, { from: g.id, to: child.id });
  await auth.endSession(req, res);
  // Marked as a Switch sign-in: the child's first-sign-in card and new-password note wait for a sign-in of their own.
  await auth.startSession(res, child.id, req.headers['user-agent'], { via: 'switch' });
  auth.clearEnded(req, res);
  res.json({ ok: true, redirect: '/' });
});

/** The grown-up sets a new password for a child they made: kid rules, typed twice, not the grown-up's own. Every sign-in
 *  of the child ends, their sign-in lock is cleared (as a teacher's reset does), and the child is told once. */
router.post('/api/family/children/:token/password', madeOnly, rateLimit('family-child-pw', 10, 3600e3), madeKid, stepUp, async (req, res) => {
  const t = req.t, { child } = req.made, { newPassword: pw, newConfirm } = req.body || {};
  const rule = auth.checkPassword(pw, child.username, t);
  if (rule) return res.status(400).json({ error: rule, field: 'newPassword' });
  if (String(newConfirm ?? '') !== String(pw)) return res.status(400).json({ error: t('me.password.mismatch'), field: 'newConfirm' });
  if (auth.verifyPassword(req.user, pw)) return res.status(400).json({ error: t('family.made.errors.sameAsYours'), field: 'newPassword' });
  await F.resetChildPassword(req.user, child, String(pw));
  await sharedClear(loginLockKey(child.username));
  res.json({ ok: true, toast: t('family.childPw.done', { name: child.display_name }) });
});

/** The password typed again for a page that needs it ("What we keep"): runs the step-up and only marks the session. */
router.post('/api/family/reauth', madeOnly, rateLimit('family-reauth', 20, 900e3), stepUp, (req, res) => res.json({ ok: true }));

/** "What we keep" for a made child (COPPA 312.6, GDPR Art 15), behind the step-up: counts only, as of the end of
 *  yesterday (UTC), never content (whether a parent may read the child's own chats is a lawyer question: legal-review
 *  item 35). Then Delete (COPPA 312.6, GDPR Art 17): the account's name typed to confirm. */
router.get('/family/children/:token/data', madeOnly, madeKid, async (req, res) => {
  const t = req.t, f = req.fmt, { child } = req.made, tok = req.params.token, name = child.display_name;
  const en = key => enAttr(t, key);
  const el = (tag, key, vars = {}, attrs = '') => raw(`<${tag}${attrs}${en(key)}>${html`${t(key, vars)}`}</${tag}>`);
  const head = el('h1', 'family.kept.heading', { name });
  let inner;
  if (!(await C.reauthFresh(req.sessionId))) {
    inner = html`${el('p', 'family.kept.reauthText', { name })}
      <form data-api="/api/family/reauth" data-reload novalidate>${await passwordField(req, 'pw-kept')}<p class="err form-err" aria-live="polite"></p>
        <button class="btn btn-primary" type="submit"${en('family.kept.reauthSubmit')}>${t('family.kept.reauthSubmit')}</button></form>`;
  } else {
    const c = await F.keptCounts(child.id);
    const row = (key, vars) => el('li', `family.kept.rows.${key}`, vars);
    const items = F.GROWNUP_SEES.filter(k => k !== 'extras').map(k => {
      if (k === 'games') return row('games', { n: c.games.n, pub: c.games.public });
      if (k === 'photo') return row(c.photo ? 'photoYes' : 'photoNo');
      if (k === 'signins') return c.signins.length ? html`<li${en('family.kept.rows.signins')}>${t('family.kept.rows.signins', { n: c.signins.length })}<ul>${c.signins.map(s => html`<li><bdi dir="ltr">${s.ua || '?'}</bdi> · ${f.date(s.since)}</li>`)}</ul></li>` : row('signinsNone');
      return row(k, { n: c[k] });
    });
    const school = await inSchoolOrClass(child);
    inner = html`${el('p', 'family.kept.introCounts', { name }, ' class="muted"')}
      <ul class="keptlist">${items}
        ${c.madeAt ? row('madeAt', { date: f.date(c.madeAt) }) : ''}${c.notice ? row('notice', { version: c.notice }) : ''}</ul>
      ${el('p', 'family.kept.never', { name }, ' class="small"')}
      <p class="small muted"${en('family.kept.extras')}>${t('family.kept.extras')}</p>
      <section class="kept-delete" id="delete" aria-labelledby="delete-h">${el('h2', 'family.kept.deleteHeading', { name }, ' id="delete-h"')}
        ${school ? el('p', 'family.kept.errors.inSchool', { name }, ' class="notice warn"') : html`${el('p', 'family.kept.deleteTextKeeps', { name })}
        <form data-api="/api/family/children/${tok}/delete" novalidate>
          <div class="field"><label for="del-name"${en('family.kept.confirmLabel')}>${t('family.kept.confirmLabel', { name: child.username })}</label>
            <input class="input" id="del-name" name="confirmName" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="16"><span class="err" id="del-name-err" aria-live="polite"></span></div>
          ${await passwordField(req, 'pw-del')}
          <p class="err form-err" aria-live="polite"></p>
          <button class="btn btn-danger" type="submit"${en('family.kept.deleteSubmit')}>${t('family.kept.deleteSubmit')}</button>
        </form>`}</section>`;
  }
  const body = html`<div class="wrap narrow" style="padding:0"><section class="panel">${head}${inner}</section></div>`;
  await page(req, res, { title: t('family.kept.title'), active: 'family', back: '/family', backLabel: t('family.page.title'), body });
});
router.post('/api/family/children/:token/delete', madeOnly, rateLimit('family-child-delete', 10, 3600e3), madeKid, stepUp, async (req, res) => {
  const t = req.t, { child } = req.made, name = child.display_name;
  if (String((req.body || {}).confirmName ?? '').trim().toLowerCase() !== child.username.toLowerCase()) return res.status(400).json({ error: t('family.kept.errors.confirmName'), field: 'confirmName' });
  const r = await deleteAccount(child.id, req.user, { by: 'grownup' });
  if (!r.ok) return r.code === 'inSchool' ? res.status(409).json({ error: t('family.kept.errors.inSchool', { name }) }) : await nope(req, res);
  for (const g of r.games) cancelBuild(g, 'deleted');   // a build in one of the child's games stops at once
  res.json({ ok: true, redirect: '/family', toast: t('family.kept.deleted', { name }) });
});
