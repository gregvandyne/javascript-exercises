// Brands for slides (docs/plans/slides-and-diagrams.md 1.6; docs/decisions.md "Deck themes and brands (4 Dec 2026)").
// A brand (services/deck-theme.js cleanBrand: a preset, up to three colours, a font, a logo) is set by a teacher for
// themselves (teacher_brands) and by a school admin for the school (schools.settings.brand, through updateSchool like
// the school's other settings). Which one applies is decided here, in one place (brandFor):
//   - the teacher's own brand, if they set one (it wins in every school);
//   - else the school's brand: the class's school when the deck is for a class, else the teacher's first active school
//     (by join date);
//   - else the Oomba preset.
// The whole brand, never field by field: a teacher's brand replaces the school's as one piece. "Start from my school's
// brand" copies the school's into the teacher's (its logo copied too, so the school changing its logo never breaks
// the teacher's), and "Use my school's brand" clears the teacher's own. Resolved when a deck is made or downloaded,
// never stored in the deck: a school that changes its logo changes it in every deck that uses the school's brand.
//
// Logos: the browser turns any picture into a PNG at most LOGO_MAX_SIDE on its longest side (public/js/brand.js); the
// server takes a PNG and nothing else, at most that size and LOGO_MAX_BYTES, and keeps it in the blobstore
// (brands/u-<user>/<random>.png or brands/s-<school>/<random>.png). Replaced or removed logos are deleted.
import crypto from 'node:crypto';
import { qa, now } from '../db.js';
import * as blob from './blobstore.js';
import { cleanBrand, themeFor, LOGO_KEY } from './deck-theme.js';
import { getSchool, settingsOf, updateSchool, canManageSchool } from './schools.js';

export const LOGO_MAX_SIDE = 512;
export const LOGO_MAX_BYTES = 400 * 1024;
export class BrandError extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }

const parse = s => { try { return cleanBrand(JSON.parse(s)); } catch { return null; } };
/** A school's own brand (its settings), or null. */
export const schoolBrandOf = school => (school ? cleanBrand(settingsOf(school).brand) : null);

/** The school a deck for this teacher uses: the class's school (when they are staff there or teach the class), else
 *  their first active school as staff, by join date. -> { id, name, settings } or null. */
async function schoolFor(user, classId) {
  if (classId) {
    const r = await qa.get(`SELECT s.id, s.name, s.settings FROM classrooms c JOIN schools s ON s.id=c.school_id
      WHERE c.id=? AND s.archived_at IS NULL AND (
        EXISTS (SELECT 1 FROM school_members m WHERE m.school_id=s.id AND m.user_id=? AND m.status='active' AND m.role!='student')
        OR EXISTS (SELECT 1 FROM class_members cm WHERE cm.class_id=c.id AND cm.user_id=? AND cm.status='active' AND cm.role='teacher'))`, String(classId), user.id, user.id);
    if (r) return r;
  }
  return (await qa.get(`SELECT s.id, s.name, s.settings FROM school_members m JOIN schools s ON s.id=m.school_id
    WHERE m.user_id=? AND m.status='active' AND m.role!='student' AND s.archived_at IS NULL ORDER BY m.joined_at, s.id LIMIT 1`, user.id)) || null;
}

/** The teacher's own brand, or null. */
export async function ownBrandOf(user) {
  if (!user || user.is_guest) return null;
  const r = await qa.get('SELECT brand FROM teacher_brands WHERE user_id=?', user.id);
  return r ? parse(r.brand) : null;
}

/**
 * Which brand applies to a deck this user makes or downloads. -> { source: 'own' | 'school' | 'oomba', brand (null for
 * Oomba), school: { id, name } | null (the school the deck is for, whether or not it has a brand), schoolBrand: that
 * school's brand or null (the settings page offers to start from it) }.
 */
export async function brandFor(user, { classId = null } = {}) {
  if (!user || user.is_guest) return { source: 'oomba', brand: null, school: null, schoolBrand: null };
  const own = await ownBrandOf(user);
  const s = await schoolFor(user, classId);
  const school = s ? { id: s.id, name: s.name } : null;
  const sb = schoolBrandOf(s);
  if (own) return { source: 'own', brand: own, school, schoolBrand: sb };
  if (sb) return { source: 'school', brand: sb, school, schoolBrand: sb };
  return { source: 'oomba', brand: null, school, schoolBrand: null };
}

/** A brand's logo as the theme takes it ({ data: 'image/png;base64,...', w, h }), or null (none, or the file is gone). */
export async function logoOf(brand) {
  if (!brand || !brand.logo || !LOGO_KEY.test(brand.logo)) return null;
  const bytes = await blob.get(brand.logo).catch(() => null);
  const size = bytes && pngSize(bytes);
  return size ? { data: `image/png;base64,${Buffer.from(bytes).toString('base64')}`, w: size.width, h: size.height } : null;
}
/** The theme for a deck this user makes now (brandFor, then its logo). -> { theme, source, school }. */
export async function themeForUser(user, opts = {}) {
  const b = await brandFor(user, opts);
  return { theme: themeFor(b.brand, { logo: await logoOf(b.brand) }), source: b.source, school: b.school };
}

// ---------------------------------------------------------------- logos
/** Width and height from a PNG's header, or null when it is not a PNG. */
export function pngSize(buf) {
  const b = Buffer.from(buf || []);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a || b.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}
/** A logo sent by the browser ('data:image/png;base64,...') -> its bytes and size, checked. Throws BrandError. */
export function checkLogo(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new BrandError('logoType');
  const bytes = Buffer.from(m[1], 'base64');
  if (bytes.length > LOGO_MAX_BYTES) throw new BrandError('logoBig', 413);
  const size = pngSize(bytes);
  if (!size || !size.width || !size.height) throw new BrandError('logoType');
  if (size.width > LOGO_MAX_SIDE || size.height > LOGO_MAX_SIDE) throw new BrandError('logoBig', 413);
  return { bytes, w: size.width, h: size.height };
}
const folderOf = (kind, id) => `brands/${kind}-${blob.part(id)}`;
async function putLogo(kind, id, bytes) {
  const key = `${folderOf(kind, id)}/${crypto.randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9_-]/g, '')}.png`;
  await blob.put(key, bytes, { type: 'image/png' });
  return key;
}
/** Delete a logo that belongs to this owner's folder (never another's: a key is only ever deleted by its owner). */
const dropLogo = (kind, id, key) => { if (key && LOGO_KEY.test(key) && key.startsWith(folderOf(kind, id) + '/')) blob.discard(key); };

/**
 * The brand a settings form sent, with its logo: { preset, colors, font, logoPng (a new logo, as a data URL),
 * removeLogo } -> a clean brand. The new logo is stored under the owner's folder; the old one is kept in the result
 * unless it is replaced or removed. -> { brand, oldLogo (to delete once the brand is saved, or '') }.
 */
async function brandFromForm(kind, ownerId, input, current) {
  const x = input && typeof input === 'object' ? input : {};
  const b = cleanBrand({ preset: x.preset, colors: x.colors, font: x.font }) || cleanBrand({});
  const had = current && current.logo ? current : null;
  if (x.logoPng) {
    const { bytes, w, h } = checkLogo(x.logoPng);
    Object.assign(b, { logo: await putLogo(kind, ownerId, bytes), logoW: w, logoH: h });
    return { brand: b, oldLogo: had ? had.logo : '' };
  }
  if (had && !x.removeLogo) { Object.assign(b, { logo: had.logo, logoW: had.logoW, logoH: had.logoH }); return { brand: cleanBrand(b), oldLogo: '' }; }
  return { brand: b, oldLogo: had ? had.logo : '' };
}

// ---------------------------------------------------------------- a teacher's own brand
/** Save the teacher's own brand from the settings form. -> the saved brand. */
export async function saveOwnBrand(user, input) {
  if (!user || user.is_guest) throw new BrandError('notAllowed', 403);
  const { brand, oldLogo } = await brandFromForm('u', user.id, input, await ownBrandOf(user));
  await qa.run('INSERT INTO teacher_brands(user_id, brand, updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET brand=excluded.brand, updated_at=excluded.updated_at',
    user.id, JSON.stringify(brand), now());
  dropLogo('u', user.id, oldLogo);
  return brand;
}
/** "Use my school's brand": the teacher's own brand (and its logo) goes. */
export async function clearOwnBrand(user) {
  if (!user || user.is_guest) return;
  const own = await ownBrandOf(user);
  await qa.run('DELETE FROM teacher_brands WHERE user_id=?', user.id);
  if (own) dropLogo('u', user.id, own.logo);
}
/** "Start from my school's brand": the school's brand copied into the teacher's own (its logo copied as a new file of
 *  theirs), to change from there. -> the copy, or null when their school has no brand. */
export async function copySchoolBrand(user, { classId = null } = {}) {
  if (!user || user.is_guest) throw new BrandError('notAllowed', 403);
  const s = await schoolFor(user, classId);
  const sb = schoolBrandOf(s);
  if (!sb) return null;
  const copy = { ...sb };
  delete copy.logo; delete copy.logoW; delete copy.logoH;
  if (sb.logo) {
    const bytes = await blob.get(sb.logo).catch(() => null);
    const size = bytes && pngSize(bytes);
    if (size) Object.assign(copy, { logo: await putLogo('u', user.id, bytes), logoW: size.width, logoH: size.height });
  }
  const before = await ownBrandOf(user);
  const brand = cleanBrand(copy);
  await qa.run('INSERT INTO teacher_brands(user_id, brand, updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET brand=excluded.brand, updated_at=excluded.updated_at',
    user.id, JSON.stringify(brand), now());
  if (before) dropLogo('u', user.id, before.logo);
  return brand;
}

// ---------------------------------------------------------------- a school's brand
/** May this person set the school's brand? Whoever manages the school's other settings (its school admins). */
export const canSetSchoolBrand = async (user, school) => !!user && !!school && (await canManageSchool(user, school.id));
/** Save (input) or remove (input null) the school's brand, through updateSchool. -> the saved brand or null. */
export async function saveSchoolBrand(user, schoolId, input) {
  const school = await getSchool(schoolId);
  if (!school) throw new BrandError('notFound', 404);
  if (!(await canSetSchoolBrand(user, school))) throw new BrandError('notAllowed', 403);
  const current = schoolBrandOf(school);
  let brand = null, oldLogo = current ? current.logo : '';
  if (input) ({ brand, oldLogo } = await brandFromForm('s', school.id, input, current));
  const r = await updateSchool(user, school.id, { settings: { brand } });
  if (!r.ok) throw new BrandError(r.code);
  dropLogo('s', school.id, oldLogo);
  return brand;
}

/** Everything a teacher's or a school's brands left in the blobstore (account and school deletion). */
export const forgetUserLogos = userId => blob.discardPrefix(folderOf('u', userId));
export const forgetSchoolLogos = schoolId => blob.discardPrefix(folderOf('s', schoolId));
