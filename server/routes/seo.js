// /robots.txt and /sitemap.xml (server/seo.js has the rules). Registered before the session: no cookie, no database
// write, the same answer for everyone.
//
// The sitemap lists only what may be indexed: the home page, /teachers, its tool pages (/teachers/<tool>), /research, /compliance, /compare, the /learn/* subject and age pages, the courses while
// they are on (Grammar Lab while it is open to every visitor), the official launch games
// that are live and public (visibleWhere(null), source='seed', owned by the official account), /safety, /parents and
// its guides, the legal pages, /sdk/ and, once paid plans are public, /plans. Never a profile, a class, or a game a child made.
import { Router } from 'express';
import fs from 'node:fs';
import { liveOn } from '../services/classlive-sessions.js';
import { config } from '../config.js';
import { qa } from '../db.js';
import { visibleWhere, NOT_COURSE } from '../services/games.js';
import { OFFICIAL } from '../auth.js';
import { esc } from '../views/html.js';
import { HUBS, AGES, PARENT_GUIDES, CONTENT_UPDATED, TOOL_PAGES, TOOL_PAGES_UPDATED } from '../learn.js';
import { LEGAL_UPDATED } from './info.js';
import { billingOn } from '../services/stripe.js';
import { legacyHosts, hostOnly } from '../site.js';
import { state as domainState } from '../domain.js';
import { abs, origin, localeUrl, localizable, pageLangs, langsWithKey } from '../seo.js';
import { COURSES } from '../services/course-catalog.js';
import { listedForAll as grammarListed, HREF as GRAMMAR_HREF, COVER as GRAMMAR_COVER } from '../services/grammar-lab-listing.js';
import { coursesHidden, openHubs } from '../services/game-focus.js';
import { landingAtRoot } from './landing.js';
import { TRUST_UPDATED } from './trust.js';
import { COMPARE_CHECKED } from './compare.js';

export const router = Router();

/** Paths no search engine needs: APIs, game frames, play pages (they make a guest), sign-in hand-offs, the Studio, chat,
 *  search results and the language and theme switches. Private pages that ARE crawlable (profiles, classes, schools)
 *  are not listed: a disallowed page can't be read, so its noindex would never be seen (server/seo.js PRIVATE_RE). */
export const DISALLOW = ['/api/', '/go/', '/signup/for/', '/frame/', '/play/', '/auth/', '/studio/', '/build', '/tools', '/chat', '/search', '/*?lang=', '/*&lang=', '/*?theme=', '/*&theme='];
const onOldHost = req => !!config.publicUrl && legacyHosts().has(hostOnly(req.headers.host));

router.get('/robots.txt', (req, res) => {
  // A staging copy (STAGING=1, docs/smoke-test.md): nothing may be crawled, no sitemap named.
  if (config.staging) return res.set({ 'Cache-Control': 'public, max-age=3600' }).type('text/plain; charset=utf-8').send('User-agent: *\nDisallow: /\n');
  const lines = ['User-agent: *'];
  // An old address (magic-cup.onrender.com, www.): crawlable, so search engines see its pages move to PUBLIC_URL.
  if (!onOldHost(req)) lines.push(...DISALLOW.map(p => `Disallow: ${p}`));
  lines.push('Allow: /', '', `Sitemap: ${origin(req)}/sitemap.xml`, '');
  res.set({ 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' }).type('text/plain; charset=utf-8').send(lines.join('\n'));
});

const day = ms => new Date(ms).toISOString().slice(0, 10);
/** Official launch games that anyone may open now, most played first. version_at: when the published page's HTML was
 *  made (a new version only when it changed); content_at: when its words last changed (scripts/import-game.js). */
export const launchGames = async () => await qa.all(`SELECT g.slug, g.l10n, g.updated_at, g.published_at, g.content_at,
  (SELECT v.created_at FROM game_versions v WHERE v.id=g.published_version_id) version_at FROM games g JOIN users u ON u.id=g.owner_id
  WHERE ${visibleWhere(null).sql}${NOT_COURSE()} AND g.source='seed' AND u.username=? ORDER BY g.featured DESC, g.plays DESC, g.slug`, ...visibleWhere(null).params, OFFICIAL);
/** An activity page's real last change, as a time: its published HTML or its words, whichever is later; else when it
 *  was first published. Never updated_at: the seed touched that on every boot, so every activity looked new each
 *  deploy. 0 when nothing is known (the entry then takes the stable CONTENT_UPDATED). */
export const gameChangedAt = g => Math.max(g.version_at || 0, g.content_at || 0) || g.published_at || 0;
/** The sitemap's lastmod for an activity page: its real last change, or the site's stable content date. */
export const gameLastmod = g => { const at = gameChangedAt(g); return at ? day(at) : CONTENT_UPDATED; };

/** Every indexable page: { path, langs, lastmod, images }. */
export async function sitemapEntries() {
  const list = await launchGames();
  // The courses only while COURSES is on, and the subject pages that still have a game (services/game-focus.js).
  const courses = !coursesHidden();
  const newest = list.reduce((m, g) => Math.max(m, gameChangedAt(g)), 0);
  const out = [
    // "/" is the teacher landing page for search engines (routes/landing.js); its words are under landing.*.
    { path: '/', langs: landingAtRoot() ? langsWithKey('landing.hero.h1') : langsWithKey('home.intro.heading'), lastmod: landingAtRoot() || !newest ? CONTENT_UPDATED : day(newest), images: landingAtRoot() ? ['/og/landing.jpg'] : ['/og/site.jpg'] },
    { path: '/teachers', langs: langsWithKey('teachers.h1'), lastmod: CONTENT_UPDATED, images: ['/og/teachers.jpg'] },
    ...(liveOn() ? [{ path: '/teachers/live', langs: langsWithKey('teachersLive.h1'), lastmod: CONTENT_UPDATED, images: [fs.existsSync(new URL('../../public/og/teachers-live.jpg', import.meta.url)) ? '/og/teachers-live.jpg' : '/og/teachers.jpg'] }] : []),
    // The teaching tools' public pages (routes/teachers.js toolPage), while each tool is on; never the tools' own addresses.
    ...TOOL_PAGES.filter(p => !p.flag || config[p.flag]).map(p => ({ path: `/teachers/${p.slug}`, langs: langsWithKey(`teachers.${p.key}.h1`), lastmod: TOOL_PAGES_UPDATED, images: ['/og/teachers.jpg'] })),
    // The CS Quest program page (routes/cs-quest.js): English-first copy under teachers.cs.*, so hreflang lists only the languages that have it.
    ...(courses ? [{ path: '/teachers/cs-quest', langs: langsWithKey('teachers.cs.h1'), lastmod: CONTENT_UPDATED, images: [fs.existsSync(new URL('../../public/og/teachers-cs-quest.jpg', import.meta.url)) ? '/og/teachers-cs-quest.jpg' : '/og/teachers.jpg'] }] : []),
    // The Number Quest program page (routes/number-quest.js): English-first copy under teachers.nq.*.
    ...(courses ? [{ path: '/teachers/number-quest', langs: langsWithKey('teachers.nq.h1'), lastmod: CONTENT_UPDATED, images: ['/og/teachers.jpg'] }] : []),
    // Courses (services/course-catalog.js): their games have no page of their own, the course page stands for them.
    ...(courses ? COURSES : []).map(c => ({ path: `/courses/${c.slug}`, langs: langsWithKey(`${c.key}.about`), lastmod: CONTENT_UPDATED, images: c.games.map(g => `/covers/${g.slug}.jpg`) })),
    // Grammar Lab (its own flag, services/grammar-lab-listing.js): only while it is open to every visitor.
    ...((await grammarListed()) ? [{ path: GRAMMAR_HREF, langs: langsWithKey('grammarLab.sub'), lastmod: CONTENT_UPDATED, images: [GRAMMAR_COVER] }] : []),
    { path: '/learn', langs: langsWithKey('learn.index.h1'), lastmod: CONTENT_UPDATED },
    ...openHubs(HUBS).map(h => ({ path: `/learn/${h.slug}`, langs: langsWithKey(`learn.hubs.${h.key}.h1`), lastmod: CONTENT_UPDATED })),
    ...list.map(g => {
      let l10n = {}; try { l10n = JSON.parse(g.l10n || '{}') || {}; } catch { /* none */ }
      return { path: `/g/${g.slug}`, langs: Object.keys(l10n), lastmod: gameLastmod(g), images: [`/covers/${g.slug}.jpg`] };
    }),
    // Static pages without a date of their own take the site's stable content date, never the time of the request.
    { path: '/safety', langs: langsWithKey('info.safety.heading'), lastmod: CONTENT_UPDATED },
    // For teachers and schools (routes/trust.js): the research behind learning games, and privacy and compliance.
    { path: '/research', langs: langsWithKey('research.h1'), lastmod: TRUST_UPDATED, images: ['/og/research.jpg'] },
    { path: '/compliance', langs: langsWithKey('compliance.h1'), lastmod: TRUST_UPDATED, images: ['/og/compliance.jpg'] },
    // How Oomba compares (routes/compare.js): for teachers, the one page that names other products.
    { path: '/compare', langs: langsWithKey('compare.h1'), lastmod: COMPARE_CHECKED, images: ['/og/teachers.jpg'] },
    { path: '/parents', langs: langsWithKey('parents.h1'), lastmod: CONTENT_UPDATED, images: ['/og/parents.jpg'] },
    ...PARENT_GUIDES.map(g => ({ path: `/parents/${g.slug}`, langs: langsWithKey(`parents.${g.key}.h1`), lastmod: CONTENT_UPDATED, images: [`/og/parents-${g.slug}.jpg`] })),
    ...AGES.map(a => ({ path: `/learn/${a.slug}`, langs: langsWithKey(`learn.ages.${a.key}.h1`), lastmod: CONTENT_UPDATED, images: [`/og/ages-${a.min}-${a.max}.jpg`] })),
    { path: '/privacy', lastmod: LEGAL_UPDATED }, { path: '/terms', lastmod: LEGAL_UPDATED }, { path: '/refunds', lastmod: LEGAL_UPDATED },
    { path: '/sdk/', lastmod: CONTENT_UPDATED },
    ...(billingOn() && config.billingPublic ? [{ path: '/plans', lastmod: CONTENT_UPDATED, images: ['/og/plans.jpg'] }, { path: '/plans/schools', lastmod: CONTENT_UPDATED, images: ['/og/plans.jpg'] }] : []),
  ];
  return out;
}

export async function sitemapXml(req) {
  const urls = [];
  for (const e of await sitemapEntries()) {
    const langs = localizable(e.path) ? pageLangs(e.langs) : ['en'];
    const alts = langs.length > 1 ? [...langs.map(c => [c, localeUrl(e.path, c)]), ['x-default', e.path]] : [];
    for (const c of langs) {
      urls.push(['<url>', `<loc>${esc(abs(req, localeUrl(e.path, c)))}</loc>`, e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : '',
        ...alts.map(([h, p]) => `<xhtml:link rel="alternate" hreflang="${h}" href="${esc(abs(req, p))}"/>`),
        ...(e.images || []).map(i => `<image:image><image:loc>${esc(abs(req, i))}</image:loc></image:image>`),
        '</url>'].filter(Boolean).join(''));
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`;
}

router.get('/sitemap.xml', async (req, res) => {
  // The old addresses send search engines to the sitemap on PUBLIC_URL once it reaches this server.
  if (onOldHost(req) && domainState.ready) return res.redirect(301, `${config.publicUrl}/sitemap.xml`);
  res.set({ 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' }).type('application/xml; charset=utf-8').send(await sitemapXml(req));
});
