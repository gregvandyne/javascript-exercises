// Which brand applies to a teacher's slides (services/brands.js brandFor; docs/plans/slides-and-diagrams.md 1.6;
// docs/decisions.md "Deck themes and brands (4 Dec 2026)"), one test per case of the plan: the teacher's own brand,
// else the school's (the class's school, else the first school they joined), else Oomba; a teacher with no school; the
// whole brand, never field by field; "Start from my school's brand" and "Use my school's brand"; resolved when the deck
// is made, never stored. Then the logo checks, the settings APIs and pages, and the deck API.
import './_setup.js';
process.env.BRB_DATA_DIR = (await import('node:os')).tmpdir() + '/brb-brands-test-' + process.pid;   // logos: never in ./data
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

const { qa } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const B = await import('../../server/services/brands.js');
const T = await import('../../server/services/deck-theme.js');
const blob = await import('../../server/services/blobstore.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');

/** A real w x h PNG (one colour), as the browser's canvas would send it. */
function png(w, h, rgb = [31, 157, 99]) {
  const crc = buf => { let c, r = ~0; for (const b of buf) { c = (r ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
const dataUrl = buf => `data:image/png;base64,${buf.toString('base64')}`;

const boss = await auth.createUser({ username: 'BrandBoss', password: 'a-long-password-1', role: 'admin' });
const mk = name => auth.createUser({ username: name, password: 'a-long-password-1', displayName: name });
const zeta = (await S.createSchool(boss, { name: 'Zeta School' })).school;     // joined first (by date), last by name
const alpha = (await S.createSchool(boss, { name: 'Alpha School' })).school;
const teacher = await mk('BrandTeach');
const solo = await mk('BrandSolo');           // no school
const other = await mk('BrandOther');         // another teacher of Zeta
const headZ = await mk('BrandHeadZ');         // Zeta's school admin
const student = await mk('BrandKid');
await S.addMember(boss, zeta.id, teacher.id, 'teacher');
await S.addMember(boss, alpha.id, teacher.id, 'teacher');
await S.addMember(boss, zeta.id, other.id, 'teacher');
await S.addMember(boss, zeta.id, headZ.id, 'admin');
await S.addMember(boss, zeta.id, student.id, 'student');
// Join dates: Zeta first, then Alpha (the first school is by join date, not by name).
await qa.run('UPDATE school_members SET joined_at=? WHERE user_id=? AND school_id=?', 1000, teacher.id, zeta.id);
await qa.run('UPDATE school_members SET joined_at=? WHERE user_id=? AND school_id=?', 2000, teacher.id, alpha.id);
const alphaClass = (await S.createClass(boss, alpha.id, { name: 'Alpha 4', teacherId: teacher.id })).class;
const strangerSchool = (await S.createSchool(boss, { name: 'Stranger School' })).school;
const strangerClass = (await S.createClass(boss, strangerSchool.id, { name: 'Not theirs', teacherId: 'none' })).class;

const fresh = u => auth.getUser(u.id);
const setSchoolBrand = (s, brand) => S.updateSchool(boss, s.id, { settings: { brand } });
const reset = async () => {
  await qa.run('DELETE FROM teacher_brands');
  for (const s of [zeta, alpha, strangerSchool]) await setSchoolBrand(s, null);
};
test.beforeEach(reset);

// ------------------------------------------------------------------------------------------------- brandFor, case by case
test('a teacher with no school and no brand of their own: the Oomba preset', async () => {
  const b = await B.brandFor(solo);
  assert.equal(b.source, 'oomba'); assert.equal(b.brand, null); assert.equal(b.school, null);
  assert.equal(T.themeFor(b.brand).id, 'oomba');
});

test('a teacher with no school and their own brand: their own', async () => {
  await B.saveOwnBrand(solo, { preset: 'chalkboard' });
  const b = await B.brandFor(solo);
  assert.equal(b.source, 'own'); assert.equal(b.brand.preset, 'chalkboard');
});

test('no brand of their own: their school\'s brand, if the school set one', async () => {
  await setSchoolBrand(zeta, { preset: 'playful', colors: ['#123456'] });
  const b = await B.brandFor(teacher);
  assert.equal(b.source, 'school'); assert.equal(b.school.id, zeta.id); assert.deepEqual(b.brand.colors, ['#123456']);
});

test('a school with no brand: the Oomba preset', async () => {
  const b = await B.brandFor(teacher);
  assert.equal(b.source, 'oomba'); assert.equal(b.brand, null); assert.equal(b.school.id, zeta.id, 'the school is still the one the deck is for');
});

test('a teacher\'s own brand wins, in every school', async () => {
  await setSchoolBrand(zeta, { preset: 'playful' }); await setSchoolBrand(alpha, { preset: 'futuristic' });
  await B.saveOwnBrand(teacher, { preset: 'minimal' });
  for (const opts of [{}, { classId: alphaClass.id }]) {
    const b = await B.brandFor(teacher, opts);
    assert.equal(b.source, 'own'); assert.equal(b.brand.preset, 'minimal');
  }
});

test('a teacher in two schools: the class\'s school for a class, else the first school they joined (not by name)', async () => {
  await setSchoolBrand(zeta, { preset: 'playful' }); await setSchoolBrand(alpha, { preset: 'futuristic' });
  assert.equal((await B.brandFor(teacher)).brand.preset, 'playful', 'Zeta: joined first, though Alpha comes first by name');
  const forClass = await B.brandFor(teacher, { classId: alphaClass.id });
  assert.equal(forClass.school.id, alpha.id); assert.equal(forClass.brand.preset, 'futuristic');
  // A class in a school they are not part of never lends its school's brand.
  await setSchoolBrand(strangerSchool, { preset: 'chalkboard' });
  assert.equal((await B.brandFor(teacher, { classId: strangerClass.id })).brand.preset, 'playful');
});

test('the whole brand, never field by field: a teacher\'s brand with no logo never takes the school\'s logo', async () => {
  const { bytes, w, h } = B.checkLogo(dataUrl(png(40, 20)));
  await blob.put('brands/s-' + zeta.id + '/logo1.png', bytes);
  await setSchoolBrand(zeta, { preset: 'playful', colors: ['#AA0000'], font: 'Georgia', logo: `brands/s-${zeta.id}/logo1.png`, logoW: w, logoH: h });
  assert.ok((await B.themeForUser(teacher)).theme.logo, 'the school\'s brand brings its logo');
  await B.saveOwnBrand(teacher, { preset: 'minimal' });
  const { theme, source } = await B.themeForUser(teacher);
  assert.equal(source, 'own');
  assert.equal(theme.logo, null, 'no logo of their own: none at all, not the school\'s');
  assert.equal(theme.fonts.heading, 'Georgia', 'Minimal\'s own font (its preset), not the school\'s Georgia by accident');
  assert.equal(theme.accent, T.PRESETS.minimal.accent, 'the preset\'s colour, not the school\'s red');
});

test('"Start from my school\'s brand" copies it, logo too; the school changing later leaves the copy alone', async () => {
  const { bytes, w, h } = B.checkLogo(dataUrl(png(30, 30)));
  await blob.put(`brands/s-${zeta.id}/logo2.png`, bytes);
  await setSchoolBrand(zeta, { preset: 'chalkboard', colors: ['#F0C000', '#88CCEE'], logo: `brands/s-${zeta.id}/logo2.png`, logoW: w, logoH: h });
  const copy = await B.copySchoolBrand(teacher);
  assert.equal(copy.preset, 'chalkboard'); assert.deepEqual(copy.colors, ['#F0C000', '#88CCEE']);
  assert.match(copy.logo, new RegExp(`^brands/u-${teacher.id}/`), 'the logo is the teacher\'s own file');
  assert.ok(await blob.exists(copy.logo));
  await setSchoolBrand(zeta, { preset: 'playful' });
  await blob.remove(`brands/s-${zeta.id}/logo2.png`);
  const b = await B.brandFor(teacher);
  assert.equal(b.source, 'own'); assert.equal(b.brand.preset, 'chalkboard');
  assert.ok((await B.themeForUser(teacher)).theme.logo, 'their copy of the logo still draws');
  assert.equal(await B.copySchoolBrand(solo), null, 'no school brand: nothing to start from');
});

test('"Use my school\'s brand" clears their own (and its logo)', async () => {
  await setSchoolBrand(zeta, { preset: 'playful' });
  await B.saveOwnBrand(teacher, { preset: 'minimal', logoPng: dataUrl(png(10, 10)) });
  const logo = (await B.ownBrandOf(teacher)).logo;
  assert.ok(await blob.exists(logo));
  await B.clearOwnBrand(teacher);
  await blob._settle();
  assert.equal((await B.brandFor(teacher)).source, 'school');
  assert.equal(await blob.exists(logo), false, 'their logo file is gone');
});

test('resolved when the deck is made, never stored in it: a school\'s change shows at once', async () => {
  await setSchoolBrand(zeta, { preset: 'playful', colors: ['#112233'] });
  assert.equal((await B.themeForUser(teacher)).theme.accent, '112233');
  await setSchoolBrand(zeta, { preset: 'playful', colors: ['#445566'] });
  assert.equal((await B.themeForUser(teacher)).theme.accent, '445566');
});

test('a guest or nobody: the Oomba preset', async () => {
  assert.equal((await B.brandFor(null)).source, 'oomba');
  assert.equal((await B.brandFor({ id: 'x', is_guest: 1 })).source, 'oomba');
});

// ------------------------------------------------------------------------------------------------- logos
test('a logo is a PNG at most 512 pixels a side and 400 KB, and nothing else', () => {
  assert.deepEqual(B.pngSize(png(512, 3)), { width: 512, height: 3 });
  assert.equal(B.checkLogo(dataUrl(png(512, 512))).w, 512);
  assert.throws(() => B.checkLogo(dataUrl(png(513, 10))), e => e.code === 'logoBig');
  assert.throws(() => B.checkLogo('data:image/jpeg;base64,/9j/4AAQ'), e => e.code === 'logoType');
  assert.throws(() => B.checkLogo(`data:image/png;base64,${Buffer.from('not a png at all, really not').toString('base64')}`), e => e.code === 'logoType');
  assert.throws(() => B.checkLogo(`data:image/png;base64,${Buffer.concat([png(4, 4), Buffer.alloc(B.LOGO_MAX_BYTES)]).toString('base64')}`), e => e.code === 'logoBig');
});

test('a replaced logo is deleted; a teacher can never delete another\'s file by naming it', async () => {
  await B.saveOwnBrand(teacher, { preset: 'oomba', logoPng: dataUrl(png(8, 8)) });
  const first = (await B.ownBrandOf(teacher)).logo;
  await B.saveOwnBrand(teacher, { preset: 'oomba', logoPng: dataUrl(png(9, 9)) });
  await blob._settle();
  assert.equal(await blob.exists(first), false);
  const kept = (await B.ownBrandOf(teacher)).logo;
  await B.saveOwnBrand(teacher, { preset: 'playful' });
  assert.equal((await B.ownBrandOf(teacher)).logo, kept, 'saved without a new logo: the logo stays');
  await B.saveOwnBrand(teacher, { preset: 'playful', removeLogo: true });
  await blob._settle();
  assert.equal((await B.ownBrandOf(teacher)).logo, '');
  assert.equal(await blob.exists(kept), false);
});

// ------------------------------------------------------------------------------------------------- the pages and APIs
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
async function cookieOf(u) { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, u.id); return c; }
const get = async (path, u) => { resetLimits(); return fetch(base + path, { headers: u ? { cookie: await cookieOf(u) } : {}, redirect: 'manual' }); };
const post = async (path, body, u) => { resetLimits(); return fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...(u ? { cookie: await cookieOf(u) } : {}) }, body: JSON.stringify(body), redirect: 'manual' }); };

test('settings: a teacher sees which brand applies, makes their own, starts from the school\'s, goes back to it', async () => {
  await setSchoolBrand(zeta, { preset: 'playful' });
  let page = await (await get('/me/settings', teacher)).text();
  assert.match(page, /Using your school&#39;s brand \(Zeta School\)|Using your school's brand \(Zeta School\)/);
  assert.match(page, /Start from my school/);
  assert.match(page, /\/js\/brand\.js/);
  let r = await post('/api/me/brand', { preset: 'minimal', ownColors: '1', color1: '#336699', color2: '#000000', color3: 'nope', font: 'Georgia', logoPng: dataUrl(png(20, 10)) }, teacher);
  assert.equal(r.status, 200, await r.text());
  const own = await B.ownBrandOf(teacher);
  assert.deepEqual(own.colors, ['#336699', '#000000'], 'a bad colour is left out');
  assert.equal(own.font, 'Georgia'); assert.equal(own.logoW, 20);
  page = await (await get('/me/settings', teacher)).text();
  assert.match(page, /Using your own brand/);
  assert.match(page, /Use my school/);
  assert.equal((await get(`/${own.logo}`, teacher)).status, 200, 'their logo, to them');
  assert.equal((await get(`/${own.logo}`, other)).status, 404, 'never to another teacher');
  r = await post('/api/me/brand', { preset: 'oomba', logoPng: 'data:image/png;base64,AAAA' }, teacher);
  assert.equal(r.status, 400); assert.match((await r.json()).error, /could not be read/);
  assert.equal((await post('/api/me/brand/use-school', {}, teacher)).status, 200);
  assert.equal((await B.brandFor(teacher)).source, 'school');
  assert.equal((await post('/api/me/brand/from-school', {}, teacher)).status, 200);
  assert.equal((await B.brandFor(teacher)).source, 'own');
  assert.equal((await post('/api/me/brand/from-school', {}, solo)).status, 403, 'not a teacher anywhere: no brand to set');
  assert.doesNotMatch(await (await get('/me/settings', student)).text(), /Slides brand/, 'students have none');
});

test('settings: only the school\'s admins set its brand; its staff see its logo', async () => {
  assert.equal((await post(`/api/schools/${zeta.id}/brand`, { preset: 'chalkboard' }, other)).status, 403);
  const r = await post(`/api/schools/${zeta.id}/brand`, { preset: 'chalkboard', logoPng: dataUrl(png(64, 32)) }, headZ);
  assert.equal(r.status, 200, await r.text());
  const sb = B.schoolBrandOf(await S.getSchool(zeta.id));
  assert.equal(sb.preset, 'chalkboard');
  assert.equal((await get(`/${sb.logo}`, other)).status, 200, 'the school\'s staff');
  assert.equal((await get(`/${sb.logo}`, student)).status, 404, 'not its students');
  assert.equal((await get(`/${sb.logo}`, solo)).status, 404, 'not other teachers');
  const page = await (await get(`/school/${zeta.slug}?tab=settings`, headZ)).text();
  assert.match(page, /Your school has a brand/); assert.match(page, /Remove the school/);
  assert.equal((await post(`/api/schools/${zeta.id}/brand/remove`, {}, headZ)).status, 200);
  assert.equal(B.schoolBrandOf(await S.getSchool(zeta.id)), null);
  await blob._settle();
  assert.equal(await blob.exists(sb.logo), false, 'its logo goes with it');
});

test('the deck API: teachers only, the brand that applies with its logo, each picture\'s source, the diagram in the theme', async () => {
  const path = '/api/courses/number-quest/explorer-1.2/deck';
  assert.equal((await get(path, student)).status, 403);
  assert.equal((await get(path)).status === 200, false);
  await B.saveOwnBrand(teacher, { preset: 'chalkboard', logoPng: dataUrl(png(50, 25)) });
  const r = await get(path, teacher);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.brand, 'own'); assert.equal(d.theme.id, 'chalkboard');
  assert.equal(d.theme.logo.w, 50); assert.match(d.theme.logo.data, /^image\/png;base64,/);
  assert.equal(d.step.slides.length, d.pictures.length);
  assert.match(d.file, /\.pptx$/);
  const svg = d.pictures.find(p => p && p.svg);
  assert.ok(svg, 'a drawn diagram');
  assert.doesNotMatch(svg.svg, /#1F9D63/i, 'the site\'s green became the theme\'s');
  assert.match(svg.svg, new RegExp(`#${d.theme.diagram.panel}`), 'on the theme\'s card');
});

test('the course step: Download as PowerPoint for teachers, never for students', async () => {
  assert.match(await (await get('/courses/number-quest/explorer-1.2', teacher)).text(), /id="deck-pptx"[\s\S]*Download as PowerPoint/);
  const kid = await get('/courses/number-quest/explorer-1.2', student);
  assert.doesNotMatch(await kid.text(), /deck-pptx/);
});
