// Doors for grown-ups (the navigation proposal's Week 1): a guest counts as signed out in the menus, the home intro and
// the footer; signed out, the phone tab bar has a Grown-ups tab and no Friends; /parents, /safety, /login and /signup
// lead parents to their own sign-up; /build explains itself to a grown-up; /learn is a hub; game and subject pages
// point teachers to /teachers and kids to the Builder; grown-ups may sign up with their real name and get no kid emoji.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { startFakeStripe } = await import('../support/fake-stripe.js');
const fake = await startFakeStripe({ webhookSecret: 'whsec_fake_nav', apiKey: 'rk_test_fake' });
process.env.STRIPE_API_KEY = 'rk_test_fake';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_fake_nav';
process.env.STRIPE_API_BASE = fake.url;
process.env.BILLING_PUBLIC = '1';
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const auth = await import('../../server/auth.js');
const F = await import('../../server/services/family.js');
const TF = await import('../../server/services/textfilter.js');
const { avatar } = await import('../../server/views/components.js');
const { HUBS, AGES } = await import('../../server/learn.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const { deicon } = await import('../support/deicon.js');  // icons read back as the emoji they stand for

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { server.close(); await fake.close(); });
test.beforeEach(() => { config.stripeApiKey = 'rk_test_fake'; resetLimits(); });

const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
async function call(cookie, path, { method = 'GET', body } = {}) {
  const h = cookie ? { cookie } : {}; if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const raw = await r.text(), text = deicon(raw); let json = null; try { json = JSON.parse(raw, (k, v) => typeof v === 'string' ? deicon(v) : v); } catch { /* html */ }
  return { status: r.status, text, raw, json, location: r.headers.get('location') };
}
const as = u => async (path, opts) => call(u ? await cookieFor(u.id) : null, path, opts);
let n = 0;
const kid = async () => await auth.createUser({ username: `NavKid${++n}`, password: 'rainbow-77' });
const grownup = async () => { const u = await auth.createUser({ username: `NavParent${++n}`, password: 'a-long-password-1', accountType: 'grownup' }); await F.ensureFamily(u); return await auth.getUser(u.id); };
const tabbar = s => (/<nav class="tabbar"[\s\S]*?<\/nav>/.exec(s) || [''])[0];
const topnav = s => (/<nav class="topnav"[\s\S]*?<\/nav>/.exec(s) || [''])[0];
const footer = s => (/<footer class="foot">[\s\S]*?<\/footer>/.exec(s) || [''])[0];

test('signed out and guests get the same doors: Grown-ups tab, no Friends, Parents and Teachers on top, the home intro, the footer Teachers link', async () => {
  for (const [who, u] of [['signed out', null], ['guest', await auth.createGuest()]]) {
    const home = await as(u)('/');
    assert.equal(home.status, 200);
    const tabs = tabbar(home.text);
    const order = [...tabs.matchAll(/class="tab" href="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(order, ['/learn', '/read', '/build', '/parents', '/login'], `${who}: Learn · Read · Build · Grown-ups · Sign in`);
    assert.match(footer(home.text), /href="\/plans"/, `${who}: Plans in the footer (not in the bars)`);
    assert.match(tabs, /💡<\/span><span class="tab-t">Learn<\/span>/, who); assert.match(tabs, /📚<\/span><span class="tab-t">Read<\/span>/, who);
    // 👪 (Fluent's house with garden) is drawn in the tab bar as the Oomba Grown-ups icon, a different drawing from
    // Friends' 👫 (docs/decisions.md "Icons: Oomba geometric for controls, Fluent 3D for big spots").
    assert.match(tabbar(home.raw), /data-fx="house-with-garden"[^>]*><use href="\/icons\/oomba\/grownups\.svg[^"]*"\/><\/svg><\/span><span class="tab-t">Grown-ups<\/span>/, who);
    assert.doesNotMatch(tabs, /href="\/search"/, `${who}: search is the top bar's field, not a tab`);
    assert.doesNotMatch(tabs + topnav(home.text), /href="\/friends"/, `${who}: no Friends before an account`);
    assert.match(topnav(home.text), /href="\/parents"/, who); assert.match(topnav(home.text), /href="\/teachers"/, who);
    assert.match(home.text, /class="home-intro"/, `${who}: the home intro with its parent and teacher buttons`);
    assert.match(footer(home.text), /href="\/teachers"/, `${who}: footer Teachers`);
    assert.match(footer(home.text), /href="\/parents"/, `${who}: footer Parents`);
    // The Grown-ups tab is current on the parent and teacher pages.
    assert.match(tabbar((await as(u)('/parents')).text), /href="\/parents" aria-current="page"/, who);
    // Sign in is current on the sign-in page, never on a guest's own Me page.
    assert.match(tabbar((await as(u)('/login')).text), /href="\/login" aria-current="page"/, who);
    if (u) {
      const me = await as(u)('/me');
      assert.equal(me.status, 200);
      assert.doesNotMatch(tabbar(me.text), /aria-current/, `${who}: no tab says Sign in is this page`);
    }
  }
});

test('a kid with an account keeps their tab bar (Home, Study tools, Me) and no grown-up doors; plans off hides Plans for everyone', async () => {
  const k = await kid();
  const home = await as(k)('/home');
  const order = [...tabbar(home.text).matchAll(/class="tab" href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(order, ['/home', '/study', '/me'], 'docs/decisions.md "Students: Home, Study tools, Me (30 Nov)"');
  assert.doesNotMatch(topnav(home.text), /href="\/(parents|teachers)"/);
  assert.doesNotMatch(home.text, /class="home-intro"/);
  assert.doesNotMatch(footer(home.text), /href="\/teachers"/);
  config.stripeApiKey = '';
  const off = await call(null, '/');
  assert.deepEqual([...tabbar(off.text).matchAll(/class="tab" href="([^"]+)"/g)].map(m => m[1]), ['/learn', '/read', '/build', '/parents', '/login']);
});

test('/parents: "Set up your child’s account" (grown-up sign-up) and "Try a game" at the top; before plans are public, the child sign-up', async () => {
  const on = await call(null, '/parents');
  const hero = /<section class="lp-hero[ "][\s\S]*?<\/section>/.exec(on.text)[0];
  assert.match(hero, /<a class="btn btn-primary btn-big" href="\/signup\/parent">Set up your child(?:’|&#39;)s account<\/a>/, 'no "free" (docs/decisions.md "Teachers and Parents pages: lead with the new tools, no \'always free\'")');
  assert.match(hero, /href="\/play\/[a-z0-9-]+" rel="nofollow">▶️ /, 'the play icon (read back as its emoji)');
  assert.match(on.raw, /href="\/play\/[a-z0-9-]+" rel="nofollow"><svg class="fx fx-oo" data-fx="play-button"/, 'drawn as the Oomba icon, not a raw ▶');
  assert.match(hero, /href="\/teachers"/, 'the teacher link sits right under the buttons');
  assert.ok(hero.indexOf('lp-cta') < hero.indexOf('lp-badges'), 'buttons before the badges, so they show on a phone');
  assert.match(on.text, /id="families"[\s\S]*?href="\/plans"/, 'the Plans card links to /plans');
  assert.doesNotMatch(on.text, /\$\d|€\d|£\d/, 'no amounts');
  const g = await grownup();
  assert.match((await as(g)('/parents')).text, /<a class="btn btn-primary btn-big" href="\/family">/, 'a signed-in grown-up goes to their family');
  config.stripeApiKey = '';
  const off = await call(null, '/parents');
  assert.match(off.text, /<a class="btn btn-primary btn-big" href="\/signup\/kid">Let your child sign up<\/a>/);
  assert.doesNotMatch(off.text, /href="\/grown-ups/);
});

test('/safety ends with "Set up your child": the set-up signed out, the parent page for a kid or a guest', async () => {
  const r = await call(null, '/safety');
  assert.match(r.text, /href="\/signup\/parent"[^>]*>Set up your child<\/a><\/p><\/div>/);
  for (const u of [await kid(), await auth.createGuest()]) {
    const k = await as(u)('/safety');
    assert.match(k.text, /href="\/parents"[^>]*>Set up your child<\/a>/); assert.doesNotMatch(k.text, /href="\/(grown-ups|family)/);
  }
  assert.match((await as(await grownup())('/safety')).text, /href="\/family"[^>]*>/);
  config.stripeApiKey = '';
  assert.match((await call(null, '/safety')).text, /href="\/signup\/kid"[^>]*>Set up your child<\/a>/);
});

test('/login is one sign-in for kids, parents and teachers; /signup asks who is signing up (no "Grown-up or teacher?" line)', async () => {
  const li = await call(null, '/login');
  assert.match(li.text, /data-api="\/api\/auth\/login"/);
  assert.doesNotMatch(li.text, /grownup-line|Parents sign in here/, 'parents and teachers sign in on the same form');
  assert.match(li.text, /New here\? <a href="\/signup">Make a free account<\/a>/);
  // A kid on their way to a page goes straight to the kid's step; plain /signup asks (tests/unit/who-for.test.js).
  assert.equal((await call(null, '/signup?next=%2Fbuild')).location, '/signup/kid?next=%2Fbuild');
  assert.doesNotMatch((await call(null, '/signup')).text, /grownup-line/);
  assert.equal((await as(await auth.createGuest())('/signup')).location, '/signup/kid', 'a guest keeping their progress');
  config.stripeApiKey = '';
  assert.doesNotMatch((await call(null, '/login')).text, /Parents sign in here/);
});

test('the sign-in page, signed out: no Learn, Read, Build, Parents, Teachers or Sign in in the top bar; other pages keep them', async () => {
  const bar = h => /<header class="topbar">[\s\S]*?<\/header>/.exec(h)[0];
  for (const who of [null, await auth.createGuest()]) {
    const li = bar((await as(who)('/login')).text);
    assert.doesNotMatch(li, /class="topnav"|class="navlink"|class="me-btn"/, 'no links and no Sign in button');
    assert.match(li, /class="logo"/); assert.match(li, /class="topsearch"/); assert.match(li, /class="lang-/); assert.doesNotMatch(li, /class="btn btn-hot playnow"/);
  }
  for (const p of ['/learn', '/read', '/signup', '/parents']) {
    const b = bar((await call(null, p)).text);
    assert.match(b, /<nav class="topnav"/, p); assert.match(b, /class="me-btn" href="\/login"/, p);
  }
});

test('/build is the Builder for a grown-up too (docs/decisions.md "Grown-ups can build"); for anyone else it is unchanged', async () => {
  const g = await grownup();
  const r = await as(g)('/build');
  assert.equal(r.status, 200);
  assert.match(r.text, /id="newgame"/); assert.doesNotMatch(r.text, /The Builder is for kids/);
  assert.match(r.text, /noindex/);
  assert.equal((await as(g)('/api/studio/new', { method: 'POST', body: {} })).status, 200);
  assert.match((await call(null, '/build')).location, /^\/signup\?next=%2Fbuild/);
  // A kid's Build is Study tools' My activities (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)").
  assert.equal((await as(await kid())('/build')).location, '/study/mine');
});

test('/learn is indexable and lists every subject and age page in its structured data and the sitemap', async () => {
  const r = await call(null, '/learn');
  assert.equal(r.status, 200);
  // The visible subject and age sections were removed (owner, Nov 30); the pages stay in the ItemList and the sitemap.
  const map = (await call(null, '/sitemap.xml')).text;
  for (const h of HUBS) { assert.match(r.text, new RegExp(`/learn/${h.slug}"`), h.slug); assert.match(map, new RegExp(`/learn/${h.slug}</loc>`), h.slug); }
  for (const a of AGES) { assert.match(r.text, new RegExp(`/learn/${a.slug}"`), a.slug); assert.match(map, new RegExp(`/learn/${a.slug}</loc>`), a.slug); }
  assert.match(r.text, /<title>Learning activities by subject and age · Oomba Academy<\/title>/);
  assert.match(r.text, /<link rel="canonical" href="[^"]*\/learn">/);
  assert.doesNotMatch(r.text, /<meta name="robots" content="noindex/);
  assert.equal((r.text.match(/<h1/g) || []).length, 1);
  assert.match((await call(null, '/sitemap.xml')).text, /<loc>[^<]*\/learn<\/loc>/);
  assert.equal((await as(await grownup())('/learn')).status, 200, 'grown-ups may open it');
  // A language address points its canonical at English until the page is translated.
  assert.equal((await call(null, '/es/learn')).status, 200);
});

test('"Using this in class?" on subject, age and game pages for signed-out visitors and guests only; "Make an activity like this" for kids', async () => {
  const pages = [`/learn/${HUBS[0].slug}`, `/learn/${AGES[0].slug}`, '/g/sum-racer'];
  for (const u of [null, await auth.createGuest()]) {
    for (const p of pages) assert.match((await as(u)(p)).text, /Using this in class\? <a href="\/teachers">/, `${u ? 'guest' : 'signed out'} ${p}`);
  }
  const k = await kid(); const g = await grownup();
  for (const p of pages) {
    assert.doesNotMatch((await as(k)(p)).text, /Using this in class\?/, `kid ${p}`);
    assert.doesNotMatch((await as(g)(p)).text, /Using this in class\?/, `grown-up ${p}`);
  }
  assert.match((await as(k)('/g/sum-racer')).text, /<a class="qact" href="\/build" id="makelike">/);
  assert.match((await call(null, '/g/sum-racer')).text, /id="makelike"/);
  assert.match((await as(g)('/g/sum-racer')).text, /id="makelike"/, 'grown-ups can build too');
});

test('grown-ups sign up with a real name, "Your sign-in name", and get a plain person picture; kid name rules are unchanged', async () => {
  const page = await call(null, '/signup/parent');
  assert.match(page.text, /<label for="username">Your sign-in name<\/label>/);
  assert.equal(TF.cleanName('SarahJones').ok, false, 'a kid still may not use a real-looking name');
  assert.equal(TF.cleanName('SarahJones', undefined, { realNames: true }).ok, true);
  assert.equal(TF.cleanName('Sarah Jones', undefined, { realNames: true }).ok, false, 'still one word');
  const r = await call(null, '/api/grown-ups/signup', { method: 'POST', body: { username: 'SarahJones', password: 'a-long-password-1', confirm: 'a-long-password-1', adult: '1' } });
  assert.equal(r.status, 200, r.text);
  const u = await auth.getUserByName('SarahJones');
  assert.equal(u.account_type, 'grownup'); assert.equal(u.avatar, auth.GROWNUP_AVATAR);
  const kidTry = await call(null, '/api/auth/signup', { method: 'POST', body: { username: 'EmmaSmith', password: 'rainbow-77' } });
  assert.equal(kidTry.status, 400);
  // An older grown-up account with a random animal shows the plain picture too.
  const old = await grownup(); assert.notEqual(old.avatar, undefined);
  assert.match(String(avatar({ ...old, avatar: '🦊' }, 38)), /👤/);
  assert.match(String(avatar(await kid(), 38)), /class="avatar"/);
  assert.doesNotMatch(String(avatar({ ...(await kid()), avatar: '🦊' }, 38)), /👤/);
});
