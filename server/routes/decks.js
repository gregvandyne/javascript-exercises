// Decks and brands (docs/decisions.md "Deck themes and brands (4 Dec 2026)"):
//   GET  /api/courses/:slug/:step/deck   a course step's deck for Download as PowerPoint (teachers): its slides, the
//                                        theme of the brand that applies (services/brands.js brandFor, resolved now,
//                                        with its logo) and where each slide's picture comes from. The browser draws
//                                        the pictures as PNG and writes the file (public/js/deck-download.js).
//   POST /api/me/brand                   a teacher's own brand (the settings form); /use-school clears it ("Use my
//                                        school's brand"), /from-school copies the school's ("Start from my school's brand")
//   POST /api/schools/:id/brand          the school's brand (its school admins); /remove takes it away
//   GET  /brands/<u|s>-<id>/<file>.png   a brand's logo: its teacher, or the staff of its school
// POSTs are same-origin only (csrfCheck in app.js). Everything here is for every teacher: free, no Teacher plan.
import { Router } from 'express';
import { requireUser } from '../auth.js';
import * as C from '../services/courses.js';
import * as B from '../services/brands.js';
import { themeSvg } from '../services/deck-theme.js';
import { visualSvg, frameOf } from '../views/courses.js';
import { isStaff, getSchool, membership, isPlatformAdmin } from '../services/schools.js';
import { rateLimit } from '../services/ratelimit.js';
import * as blob from '../services/blobstore.js';
import { tEn } from '../i18n/index.js';

export const router = Router();
const limit = rateLimit('brand', 30, 60e3);

/** A teacher (school staff) or the platform admin: who downloads decks and sets a brand. */
const teacher = async u => !!u && !u.is_guest && (await isStaff(u));
function fail(req, res, e) {
  if (!(e instanceof B.BrandError)) throw e;
  res.status(e.status).json({ error: req.t(`brands.errors.${e.code}`) });
}
/** The settings form -> what services/brands.js takes. */
const formBrand = x => ({
  preset: x.preset, font: x.font,
  colors: x.ownColors === '1' || x.ownColors === true ? [x.color1, x.color2, x.color3] : [],
  logoPng: typeof x.logoPng === 'string' ? x.logoPng : '', removeLogo: x.removeLogo === '1' || x.removeLogo === true,
});

// ------------------------------------------------------------------------------------------------- the deck
/** Where a slide's picture comes from, for the browser to draw as PNG: the diagram's SVG (in the theme's colours, at the
 *  frame the page shows), a screenshot's WebP and its crop, or a story stage's cast; null for none. */
export function pictureOf(s, theme) {
  if (s.visual) {
    const f = frameOf(s), w = 1600, h = Math.round(w * f.fh / 100);
    const svg = String(visualSvg(s.visual, f)).replace(/^<svg /, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `);
    return { svg: themeSvg(svg, theme), w, h };
  }
  if (s.img) return { src: `/img/${s.img}.webp`, crop: Array.isArray(s.view) ? s.view : null };
  const chars = (s.story && s.story.chars) || [];
  if (chars.length) return { chars: chars.map(id => `/img/csq/chars/${id}.webp`) };
  return null;
}
router.get('/api/courses/:slug/:step/deck', requireUser, rateLimit('deck', 30, 60e3), async (req, res) => {
  const u = req.user;
  if (!(await teacher(u))) return res.status(403).json({ error: req.t('errors.api.notFound') });
  const c = C.getCourse(req.params.slug);
  const step = c && C.STEP_KEY.test(req.params.step) ? C.stepFor(u, c, req.params.step) : null;
  if (!step) return res.status(404).json({ error: req.t('errors.api.notFound') });
  const { theme, source } = await B.themeForUser(u, { classId: typeof req.query.class === 'string' ? req.query.class : null });
  const slides = await C.slidesFor(u, c, step);
  res.set('Cache-Control', 'private, no-store');
  res.json({
    file: `${String(step.title || 'Slides').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Slides'}.pptx`,
    // Deck text is English (lang="en" on the page), so the course's English name goes on the title slide.
    course: { title: tEn(`${c.key}.title`) },
    step: { title: step.title, topic: step.topic, talk: step.talk || '', slides },
    pictures: slides.map(s => pictureOf(s, theme)),
    theme, brand: source,
  });
});

// ------------------------------------------------------------------------------------------------- a teacher's brand
router.post('/api/me/brand', requireUser, limit, async (req, res) => {
  if (!(await teacher(req.user))) return res.status(403).json({ error: req.t('errors.api.notFound') });
  try { await B.saveOwnBrand(req.user, formBrand(req.body || {})); res.json({ ok: true }); } catch (e) { fail(req, res, e); }
});
router.post('/api/me/brand/use-school', requireUser, limit, async (req, res) => {
  if (!(await teacher(req.user))) return res.status(403).json({ error: req.t('errors.api.notFound') });
  await B.clearOwnBrand(req.user);
  res.json({ ok: true });
});
router.post('/api/me/brand/from-school', requireUser, limit, async (req, res) => {
  if (!(await teacher(req.user))) return res.status(403).json({ error: req.t('errors.api.notFound') });
  try {
    const b = await B.copySchoolBrand(req.user);
    if (!b) return res.status(409).json({ error: req.t('brands.errors.noSchoolBrand') });
    res.json({ ok: true });
  } catch (e) { fail(req, res, e); }
});

// ------------------------------------------------------------------------------------------------- a school's brand
router.post('/api/schools/:id/brand', requireUser, limit, async (req, res) => {
  try { await B.saveSchoolBrand(req.user, req.params.id, formBrand(req.body || {})); res.json({ ok: true }); } catch (e) { fail(req, res, e); }
});
router.post('/api/schools/:id/brand/remove', requireUser, limit, async (req, res) => {
  try { await B.saveSchoolBrand(req.user, req.params.id, null); res.json({ ok: true }); } catch (e) { fail(req, res, e); }
});

// ------------------------------------------------------------------------------------------------- logos
/** May this person see the logo in this folder? A teacher's: theirs alone. A school's: its staff. The platform admin. */
async function maySeeLogo(u, folder) {
  if (!u || u.is_guest) return false;
  if (isPlatformAdmin(u)) return true;
  const [kind, id] = [folder[0], folder.slice(2)];
  if (kind === 'u') return u.id === id;
  const s = await getSchool(id), m = s && (await membership(s.id, u.id));
  return !!m && m.role !== 'student';
}
router.get('/brands/:folder/:file', requireUser, async (req, res) => {
  const { folder, file } = req.params;
  const key = `brands/${folder}/${file}`;
  if (!/^[us]-[A-Za-z0-9_-]{1,40}$/.test(folder) || !/^[A-Za-z0-9_-]{1,40}\.png$/.test(file) || !(await maySeeLogo(req.user, folder))) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=3600');
  if (!(await blob.send(res.type('png'), key, { dotfiles: 'deny', cacheControl: false }))) res.status(404).end();
});
