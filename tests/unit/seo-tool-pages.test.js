// The teaching tools' public pages (routes/teachers.js toolPage; learn.js TOOL_PAGES; docs/decisions.md "Public pages
// for the Manipulatives, Figures and the Class screen (1 Dec 2026)"): /teachers/manipulatives, /teachers/figures and
// /teachers/class-screen answer signed out, are indexable with a title, description, canonical, hreflang to every
// language and JSON-LD, are in the sitemap, and in Traditional Chinese the Class screen page is the class dashboard page.
// The tools' own addresses are unchanged: never indexed, never a public page.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const { TOOL_PAGES } = await import('../../server/learn.js');
const { CODES, dictionary } = await import('../../server/i18n/index.js');
const { segOf, langsWithKey, pageLangs } = await import('../../server/seo.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const cookieFor = async u => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, u.id); return c; };
const get = async (p, who = null) => { const r = await fetch(base + p, { redirect: 'manual', headers: who ? { cookie: await cookieFor(who) } : {} }); return { status: r.status, headers: r.headers, text: await r.text() }; };
const one = (re, s) => (re.exec(s) || [])[1];
const robots = h => one(/<meta name="robots" content="([^"]+)">/, h);
const canonical = h => one(/<link rel="canonical" href="([^"]+)">/, h);
const title = h => one(/<title>([^<]*)<\/title>/, h);
const description = h => decode(one(/<meta name="description" content="([^"]*)">/, h));
const h1 = h => one(/<h1\b[^>]*>([\s\S]*?)<\/h1>/, h);
const alternates = h => [...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(m => [m[1], m[2]]);
const ld = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => JSON.parse(m[1])['@graph'] || []);
const PATHS = TOOL_PAGES.map(p => `/teachers/${p.slug}`);
const url = (p, code) => `${base}${code === 'en' ? p : `/${segOf(code)}${p}`}`;
const decode = s => String(s).replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"');

test('three pages, signed out: 200, indexable, their own title, description and canonical, JSON-LD', async () => {
  assert.deepEqual(PATHS, ['/teachers/manipulatives', '/teachers/figures', '/teachers/class-screen']);
  const titles = new Set(), descs = new Set();
  for (const p of PATHS) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers.get('x-robots-tag'), null, `${p}: no noindex header`);
    assert.match(robots(r.text), /^index, follow/, p);
    assert.doesNotMatch(r.text, /noindex/, `${p}: noindex absent`);
    assert.equal(canonical(r.text), base + p);
    assert.ok(title(r.text).length > 20 && title(r.text).endsWith('Oomba Academy'), p);
    assert.ok(description(r.text).length >= 80 && description(r.text).length <= 160, `${p}: ${description(r.text).length}`);
    titles.add(title(r.text)); descs.add(description(r.text));
    const nodes = ld(r.text), types = nodes.map(n => n['@type']);
    for (const ty of ['WebPage', 'FAQPage', 'BreadcrumbList', 'Organization']) assert.ok(types.includes(ty), `${p}: ${ty}`);
    assert.ok(!types.includes('SoftwareApplication'), 'no Software App item without a rating');
    assert.equal(nodes.find(n => n['@type'] === 'WebPage').url, base + p);
    // A way in for a visitor: sign up (the teacher site's own way in) and Sign in, and a real screenshot.
    assert.match(r.text, /<a class="lp-btn lp-btn-primary lp-btn-big" href="\/signup\/for\/teacher" data-cta="signup">Get started/);
    assert.match(r.text, /<a class="lp-btn lp-btn-ghost lp-btn-big" href="\/login">Sign in<\/a>/);
    assert.match(r.text, /<img [^>]*src="\/img\/(?:how|landing)\/[a-z-]+-(?:d-1024|1280|640)\.webp"[^>]*alt="[^"]{20,}"/, `${p}: a real screen with alt text`);
    // House rules: no prices, no "free" in a heading or a button, activities not games, no long dashes.
    const words = r.text.replace(/<script[\s\S]*?<\/script>/g, '');
    assert.doesNotMatch(words, /[$€£]\s?\d|\/\s?(?:year|month)\b/i, `${p}: no price`);
    for (const m of words.matchAll(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>|<a class="lp-btn[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) {
      const text = m[2] ?? m[3] ?? "";
      if (/class="lp-bar"/.test(text)) continue;
      assert.doesNotMatch(text, /\bfree\b/i, `${p}: "free" in ${text}`);
    }
    const main = words.slice(words.indexOf('<main'), words.indexOf('</main>'));
    assert.doesNotMatch(main, /\bgames?\b/i, `${p}: says activity, never game`);
    assert.doesNotMatch(main, /[–—]/, `${p}: no en or em dash`);
  }
  assert.equal(titles.size, 3); assert.equal(descs.size, 3);
});

/** The languages a page is written in: all 13, except that en-GB counts only where its heading differs from English
 *  (server/seo.js langsWithKey; the Manipulatives' "maths"). Elsewhere /en-gb/... is the English page. */
const langsOf = p => pageLangs(langsWithKey(`teachers.${TOOL_PAGES.find(x => p.endsWith(x.slug)).key}.h1`));

test('hreflang: every language version lists every other one and x-default, and is its own canonical', async () => {
  assert.deepEqual(langsOf('/teachers/manipulatives'), CODES, 'all 13 (en-GB says maths)');
  for (const p of ['/teachers/figures', '/teachers/class-screen']) assert.deepEqual(langsOf(p), CODES.filter(c => c !== 'en-GB'), `${p}: 12, en-GB is the English page`);
  for (const p of PATHS) {
    const langs = langsOf(p);
    const want = [...langs.map(c => [c, url(p, c)]), ['x-default', base + p]].sort();
    for (const code of CODES) {
      const r = await get(url(p, code).slice(base.length));
      assert.equal(r.status, 200, `${p} ${code}`);
      assert.deepEqual(alternates(r.text).sort(), want, `${p} ${code}: the same full hreflang set`);
      assert.match(r.text, new RegExp(`<html lang="${code}"`), `${p} ${code}`);
      if (langs.includes(code)) {
        assert.match(robots(r.text), /^index/, `${p} ${code}: indexable`);
        assert.equal(canonical(r.text), url(p, code), `${p} ${code}: its own canonical`);
      } else {
        assert.match(robots(r.text), /^noindex/, `${p} ${code}: the English page under another address`);
        assert.equal(canonical(r.text), base + p);
      }
    }
  }
});

test('Traditional Chinese: the class dashboard page, written in zh-Hant', async () => {
  const r = await get('/zh-hant/teachers/class-screen');
  const zh = k => dictionary('zh-Hant')[`teachers.screenPage.${k}`];
  assert.equal(decode(title(r.text)), `${zh('title')} · Oomba Academy`);
  assert.equal(decode(description(r.text)), zh('description'));
  assert.match(title(r.text), /班級儀表板/, 'the words people search for');
  assert.match(h1(r.text), /班級螢幕：放上投影幕的班級儀表板/);
  assert.match(r.text, /<meta property="og:locale" content="zh_TW">/);
  assert.doesNotMatch(r.text.slice(r.text.indexOf('<main'), r.text.indexOf('</main>')), /lang="en"[^>]*>[^<\s]/, 'no English fallback text on the page (the video player\'s empty title is filled in by script)');
  // The plain address is the English page and the x-default.
  const en = await get('/teachers/class-screen');
  assert.match(title(en.text), /^Class screen: a class dashboard/);
  assert.match(h1(en.text), /The Class screen: your class dashboard on the board/);
});

test('in the sitemap, with every language and x-default; the footer links them', async () => {
  const map = (await get('/sitemap.xml')).text;
  const urls = map.match(/<url>[\s\S]*?<\/url>/g);
  for (const p of PATHS) for (const code of langsOf(p)) {
    const u = urls.find(x => x.includes(`<loc>${url(p, code)}</loc>`));
    assert.ok(u, `${p} ${code} listed`);
    assert.match(u, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    assert.equal((u.match(/hreflang=/g) || []).length, langsOf(p).length + 1, `${p} ${code}: alternates`);
    assert.ok(u.includes(`hreflang="x-default" href="${base + p}"`));
    assert.ok(u.includes(`hreflang="zh-Hant" href="${base}/zh-hant${p}"`));
  }
  const home = (await get('/teachers')).text;
  for (const p of PATHS) assert.ok(home.includes(`href="${p}"`), `/teachers links ${p}`);
  const zh = (await get('/zh-hant/teachers')).text;
  assert.ok(zh.includes('href="/zh-hant/teachers/class-screen"'), 'in the reader\'s language');
});

test('the tools themselves are unchanged: signed out they are not public pages', async () => {
  const m = await get('/manipulatives');
  assert.equal(m.status, 404); assert.match(robots(m.text), /noindex/);
  const f = await get('/figures');
  assert.equal(f.status, 302); assert.equal(f.headers.get('location'), '/login?next=%2Ffigures'); assert.match(f.headers.get('x-robots-tag'), /noindex/);
  const c = await get('/class/abc/dashboard');
  assert.notEqual(c.status, 200);
  assert.match(String(c.headers.get('x-robots-tag')), /noindex/);
});

test('a teacher who can open the tool gets the tool, not the sign-up', async () => {
  const boss = await createUser({ username: 'ToolPagesBoss', password: 'secret123', role: 'admin' });
  const oak = (await S.createSchool(boss, { name: 'Tool Pages Oak' })).school;
  const T = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Tia Teacher', role: 'teacher' })).user.id);
  const r = await get('/teachers/manipulatives', T);
  assert.match(r.text, /href="\/manipulatives">Open the Manipulatives/);
  assert.doesNotMatch(r.text, /data-cta="signup">Get started/);
  assert.match((await get('/teachers/figures', T)).text, /href="\/figures">Open Figures/);
  assert.match((await get('/teachers/class-screen', T)).text, /href="\/teach">Open My classes/);
});

test('a tool switched off: its page is the 404 and it leaves the sitemap and the footer', async () => {
  const was = config.figures; config.figures = false;
  try {
    assert.equal((await get('/teachers/figures')).status, 404);
    assert.doesNotMatch((await get('/sitemap.xml')).text, /\/teachers\/figures</);
    assert.doesNotMatch((await get('/teachers/manipulatives')).text, /href="\/teachers\/figures"/);
  } finally { config.figures = was; }
});
