// Legal pages (chunk 7): /terms, /refunds and /privacy are always public, carry a "Last updated" date and no drafting
// markers or prices; the footer links Privacy everywhere and Terms only for grown-ups and school staff (no plan names
// where a child can see); /privacy shows its billing sections only to them (or ?for=grownups); /parents and /safety switch to the paid-plan wording only once
// paid plans are public (billing on, and BILLING_PUBLIC or the preview cookie).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const i18n = await import('../../server/i18n/index.js');
const { LEGAL_UPDATED } = await import('../../server/routes/info.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const auth = await import('../../server/auth.js');
const SC = await import('../../server/services/schools.js');
const { uid } = await import('../../server/db.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
/** A session cookie for a user. */
async function cookieOf(u) { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, u.id); return { cookie: c }; }
const get = async (path, headers = {}) => { const r = await fetch(base + path, { headers, redirect: 'manual' }); return { status: r.status, text: await r.text() }; };
/** Billing on (a fake test key; no page here calls Stripe) and public, or back to off. */
function paid(on, pub = on) {
  config.stripeApiKey = on ? 'rk_test_fake' : ''; config.stripeWebhookSecret = on ? 'whsec_fake_legal' : ''; config.billingPublic = pub;
}
test.beforeEach(() => resetLimits());
test.afterEach(() => paid(false));
const en = i18n.dictionary('en');
const plain = s => s.replace(/<[^>]+>/g, '').replace(/\{email\}/g, 'greg@oomba.ai');
const decode = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** The page's own content (not the layout's language picker, whose "English" is rightly marked as English). */
const mainOf = s => s.slice(s.indexOf('<main'), s.indexOf('</main>'));

// (info.privacy.made.* shows only while parent-made accounts are on: tests/unit/family-made.test.js checks it.)
test('/terms, /refunds and /privacy are public, dated, and show every paragraph of their text', async () => {
  for (const [path, key] of [['/terms', 'terms'], ['/refunds', 'refunds'], ['/privacy?for=grownups', 'privacy']]) {
    const r = await get(path); assert.equal(r.status, 200, path);
    const text = decode(r.text);
    assert.match(text, new RegExp(`<h1>[^<]*${en[`info.${key}.heading`]}</h1>`), `${path} heading`);
    assert.match(text, new RegExp(`Last updated: <time datetime="${LEGAL_UPDATED}">December 5, 2026</time>`), `${path} date`);
    assert.match(text, /href="mailto:greg@oomba\.ai"/, `${path} contact`);
    for (const k of Object.keys(en).filter(k => k.startsWith(`info.${key}.`) && !k.startsWith('info.privacy.more.') && !k.startsWith('info.privacy.made.') && /\.(p|li|s)\d+$/.test(k))) {
      const words = plain(en[k]).slice(0, 60);
      assert.ok(decode(text.replace(/<[^>]+>/g, '')).includes(words), `${path} shows ${k}`);
    }
    assert.ok(!/PLACEHOLDER|ASSUMPTION|LEGAL REVIEW|OWNER DECISION|DRAFT for legal|Not in force/.test(text), `${path}: no drafting markers`);
    assert.ok(!/info\.(terms|refunds|privacy|legal|parents)\./.test(text), `${path}: no raw keys`);
    // No prices on any of them (a kid can type the address).
    const main = text.slice(text.indexOf('<h1'), text.indexOf('<footer'));
    assert.ok(!/\$\s?\d|\d\.\d\d\b|\bUSD\b/.test(main), `${path}: no prices: ${(/.{40}(\$\s?\d|\d\.\d\d\b).{20}/.exec(main) || [''])[0]}`);
  }
});

test('refunds: 14 days for the first payment and yearly renewals only; monthly renewals are not refunded', async () => {
  const t = decode((await get('/refunds')).text).replace(/<[^>]+>/g, '');
  assert.match(t, /within 14 days of the payment that starts a plan, or of a yearly renewal/);
  assert.match(t, /Monthly renewals are not refunded/);
  assert.match(decode((await get('/terms')).text).replace(/<[^>]+>/g, ''), /Monthly renewals are not refunded/);
});

test('/refunds: Spark Packs have their own section, matching what the webhook does (it takes back what is left)', async () => {
  const r = decode((await get('/refunds')).text);
  assert.match(r, /<section class="panel" id="refunds">[\s\S]*<section class="panel" id="sparks">[\s\S]*<section class="panel" id="special">/, 'after Refunds, before Special cases');
  const t = r.replace(/<[^>]+>/g, '');
  assert.match(t, /Spark Packs, one-time top-ups of Builder messages/);
  assert.match(t, /within 14 days of buying a pack and none of its messages have been used, we refund it in full/);
  assert.match(t, /the messages left in the pack are taken back\. A full refund ends the pack; a partial refund takes back that share of its messages\. Messages already used stay used\./);
  assert.match(t, /The pack ends straight away, like a plan/);
  assert.doesNotMatch(mainOf(r), /\$\d/, 'no price');
  // A translated page has it in its own language, not marked as English.
  const fr = decode((await get('/refunds', { cookie: 'lang=fr' })).text);
  assert.match(fr, /<section class="panel" id="sparks"><h2>Packs Étincelle<\/h2>/);
});

test('/privacy is the site\'s privacy text (the /parents sections) plus grown-up accounts, payments and school billing', async () => {
  const r = decode((await get('/privacy?for=grownups')).text);
  for (const k of ['info.parents.stored.p1', 'info.parents.stored.p2', 'info.parents.never.p1', 'info.parents.ai.p1', 'info.parents.keep.p1', 'info.parents.keep.p2']) {
    assert.ok(r.includes(en[k]), `before launch /privacy shows ${k}`);
  }
  for (const id of ['stored', 'never', 'ai', 'keep', 'grownups', 'linking', 'payments', 'schoolBilling', 'children', 'billingKeep']) assert.match(r, new RegExp(`<section class="panel" id="${id}">`), id);
  assert.match(r, /Paid plans are not on sale yet/);
  assert.doesNotMatch(r, /id="more"/, 'the full text needs no pointer to itself');
  paid(true);
  const p = decode((await get('/privacy?for=grownups')).text);
  assert.ok(p.includes(en['info.parents.never.paid1']) && !p.includes(en['info.parents.never.p1']), 'paid: the new "never" wording');
  assert.ok(p.includes(en['info.parents.stored.paid3']), 'paid: families see only the extra messages and the Hub parents\' view');
  assert.match(p, /href="\/privacy#billingKeep"/);
  assert.doesNotMatch(p, /Paid plans are not on sale yet/);
});

test('/privacy names where data is kept (Render, Cloudflare R2) for every reader, right after how long we keep it', async () => {
  for (const path of ['/privacy', '/privacy?for=grownups']) {
    const r = decode((await get(path)).text);
    assert.match(r, /<section class="panel" id="keep">[\s\S]*<section class="panel" id="hosting">[\s\S]*<section class="panel" id="manip">/, `${path}: order`);
    const t = r.replace(/<[^>]+>/g, '');
    assert.match(t, /Our servers and database are run for us by Render, our hosting provider, in the United States\./, path);
    assert.match(t, /Files are kept in Cloudflare's file storage \(Cloudflare R2\), also in the United States/, path);
    assert.match(t, /When an account is deleted, its files are deleted from Cloudflare too\./, path);
  }
});

const BILLING_SECTIONS = ['grownups', 'linking', 'payments', 'schoolBilling', 'billingKeep', 'where'];
const footOf = t => t.slice(t.indexOf('<footer'));
test('footer: Privacy on every page; Terms only for grown-ups and school staff (no plan names where a child can see)', async () => {
  const g = await auth.createUser({ username: `LGrown${uid(4)}`, password: 'a-long-password-1', accountType: 'grownup' });
  const boss = await auth.createUser({ username: `LBoss${uid(4)}`, password: 'boss-password-12', role: 'admin' });
  const s = (await SC.createSchool(boss, { name: `Legal School ${uid(4)}` })).school;
  const teacher = (await SC.createSchoolAccount(boss, s.id, { rosterName: 'Ms T', role: 'teacher' })).user;
  const student = (await SC.createSchoolAccount(boss, s.id, { rosterName: 'Stu' })).user;
  const kid = await auth.createUser({ username: `LKid${uid(4)}`, password: 'rainbow-77' });
  const guest = await auth.createGuest();
  for (const isPaid of [false, true]) {
    paid(isPaid);
    // Kids, students, guests and the signed-out: Privacy, never Terms, on every page.
    for (const who of [null, kid, student, guest]) {
      const h = who ? await cookieOf(who) : {};
      // (a kid's and a student's '/' is their Home: /home)
      for (const p of [who && who !== guest ? '/home' : '/', '/learn', '/read', '/safety', '/parents', ...(who ? ['/me'] : ['/login']), '/terms', '/refunds', '/privacy']) {
        const foot = footOf((await get(p, h)).text);
        assert.match(foot, /<a href="\/privacy">Privacy<\/a>/, `${who ? who.username : 'signed out'} ${p}: Privacy`);
        assert.doesNotMatch(foot, /href="\/terms"/, `${who ? who.username : 'signed out'} ${p}: no Terms`);
      }
      // Their /privacy has no billing sections and no plan names.
      const priv = decode((await get('/privacy', h)).text);
      const main = priv.slice(priv.indexOf('<main'), priv.indexOf('<footer'));
      for (const id of BILLING_SECTIONS) assert.doesNotMatch(main, new RegExp(`id="${id}"`), `${who ? who.username : 'signed out'}: no ${id}`);
      // (The /parents sections it repeats are the /parents wording, the same as on /parents.)
      const own = main.replace(/<section class="panel" id="(stored|never|ai|keep)">[\s\S]*?<\/section>/g, '');
      assert.doesNotMatch(own, /Family plan|School plan|family plan|school plan|Manage plan|buy a /, `${who ? who.username : 'signed out'}: no plan names`);
      for (const id of ['stored', 'never', 'ai', 'keep', 'children', 'contact']) assert.match(main, new RegExp(`id="${id}"`), id);
      assert.doesNotMatch(main, /legal-notyet/, 'no "not on sale yet": the sections it is about are not here');
      // Only the signed-out get the pointer to the full text (a parent or a reviewer); kids' accounts don't.
      assert.equal(/href="\/privacy\?for=grownups"/.test(main.replace(/<section class="panel" id="keep">[\s\S]*?<\/section>/, '')), !who, `${who ? who.username : 'signed out'}: pointer`);
    }
    // Grown-ups, school staff and the platform admin: Terms too, and the full /privacy.
    for (const who of [g, teacher, boss]) {
      const h = await cookieOf(who);
      const foot = footOf((await get('/privacy', h)).text);
      assert.match(foot, /<a href="\/terms">Terms<\/a>/, `${who.username}: Terms`); assert.match(foot, /<a href="\/privacy">Privacy<\/a>/);
      const priv = (await get('/privacy', h)).text;
      for (const id of BILLING_SECTIONS) assert.match(priv, new RegExp(`id="${id}"`), `${who.username}: ${id}`);
    }
  }
});

test('/parents names the plans (D16) and links the legal pages only once paid plans are public', async () => {
  let t = decode((await get('/parents')).text);
  assert.doesNotMatch(t, /id="plans"/); assert.doesNotMatch(t.slice(0, t.indexOf('<footer')), /href="\/terms"/);
  paid(true);
  t = decode((await get('/parents')).text);
  assert.ok(t.includes(en['info.parents.plans.p1']));
  assert.match(t, /<section class="panel" id="plans">[\s\S]*href="\/terms"[\s\S]*href="\/refunds"[\s\S]*href="\/privacy\?for=grownups"/);
});

test('/parents and /safety: today\'s wording until paid plans are public, then the paid-plan wording', async () => {
  const swaps = [['/parents', 'info.parents.what'], ['/parents', 'info.parents.never'], ['/parents', 'info.parents.keep'], ['/safety', 'info.safety.ads']];
  const check = async (when, isPaid) => {
    for (const [path, k] of swaps) {
      const t = decode((await get(path)).text);
      assert.equal(t.includes(en[`${k}.p1`]), !isPaid, `${when}: ${path} ${k}.p1`);
      assert.equal(t.includes(en[`${k}.paid1`]), isPaid, `${when}: ${path} ${k}.paid1`);
    }
    assert.equal(decode((await get('/parents')).text).includes(en['info.parents.stored.paid3']), isPaid, `${when}: stored.paid3`);
  };
  await check('billing off', false);
  paid(false, true); await check('BILLING_PUBLIC but billing off (nothing to buy)', false);
  paid(true, false); await check('billing on, not public', false);
  paid(true); await check('billing on and public', true);
  assert.match(decode((await get('/safety')).text), /You never have to pay for anything here/);
});

test('the legal text never takes a language out of the picker; Hebrew legal pages are fully Hebrew inside an RTL page', async () => {
  for (const code of ['he', 'ar', 'ru', 'ja']) assert.ok(i18n.availableCodes().includes(code), code);
  const r = await get('/privacy?for=grownups', { cookie: 'lang=he' });
  assert.equal(r.status, 200);
  assert.match(r.text, /<html[^>]*dir="rtl"/);
  assert.match(r.text, /<time datetime="2026-12-05">/);
  // Where it is kept (Render, Cloudflare R2: 5 Dec 2026) is in Hebrew too.
  assert.match(r.text, /<section class="panel" id="hosting"><h2>איפה אנחנו שומרים<\/h2>/);
  // Every section is translated now: nothing on the Hebrew pages is marked as English.
  assert.match(r.text, /<section class="panel" id="payments"><h2>/);
  assert.match(r.text, /<section class="panel" id="stored"><h2>/);
  const t = (await get('/terms', { cookie: 'lang=he' })).text;
  // The Terms are fully Hebrew too, the 24-hour link-code item included: nothing marked as English.
  assert.ok(t.includes('<main') && t.includes('</main>'));
  assert.doesNotMatch(mainOf(t), /lang="en" dir="ltr"/);
  assert.ok(decode(t).includes(i18n.makeT('he')('info.terms.accounts.li16')), 'the Hebrew 24-hour link-code item');
  assert.doesNotMatch((await get('/terms')).text, /lang="en" dir="ltr"><b>Guest/, 'English pages need no marking');
});

test('an untranslated footer word reads left to right on a right-to-left page', async () => {
  const he = i18n.makeT('he');
  const foot = footOf((await get('/', { cookie: 'lang=he' })).text);
  const marked = /<a href="\/privacy" lang="en" dir="ltr">/.test(foot);
  assert.equal(marked, !he.own('layout.footer.privacy'));
  assert.match(footOf((await get('/')).text), /<a href="\/privacy">Privacy<\/a>/, 'English needs no marking');
});

test('grown-up accounts (the people who pay) can open all three legal pages', async () => {
  const { grownupMay } = await import('../../server/routes/family.js');
  for (const p of ['/terms', '/refunds', '/privacy']) assert.equal(grownupMay('GET', p), true, p);
});

test('the 24-hour link code: no language still says "1 hour"; the Privacy Policy lists school set-up requests', async () => {
  for (const lang of ['de', 'fr', 'he']) {
    const t = i18n.makeT(lang);
    for (const key of ['info.terms.accounts.li16', 'info.privacy.linking.li7']) assert.ok(t.own(key), `${lang} ${key} is translated`);
    assert.match(t('info.terms.accounts.li16'), /24/, lang);
    const terms = decode(mainOf((await get('/terms', { cookie: `lang=${lang}` })).text));
    assert.ok(terms.includes(t('info.terms.accounts.li16')), `${lang}: the translated 24-hour item on /terms`);
    assert.doesNotMatch(terms, /lang="en" dir="ltr"|It works once|1 hour/, `${lang}: no English left on /terms`);
    const pv = decode(mainOf((await get('/privacy?for=grownups', { cookie: `lang=${lang}` })).text));
    assert.ok(pv.includes(t('info.privacy.linking.li7').replace(/<\/?b>/g, '')) || pv.includes(t('info.privacy.linking.li7')), `${lang}: the translated 24-hour code on /privacy`);
    assert.doesNotMatch(pv, /It works once|1 hour/, `${lang}: no English 24-hour line on /privacy`);
  }
  // No language still says the code works for one hour (the old wording).
  for (const { code } of i18n.availableLocales()) for (const key of ['info.terms.accounts.li16', 'info.privacy.linking.li7']) assert.doesNotMatch(i18n.makeT(code)(key), /\b1 hour|one hour/i, `${code} ${key}`);
  const pv = (await get('/privacy?for=grownups')).text;
  const sec = (/<section class="panel" id="schoolSetup">[\s\S]*?<\/section>/.exec(pv) || [''])[0];
  assert.match(sec, /School set-up requests/);
  assert.match(sec, /work email/); assert.match(sec, /<b>1 year<\/b> after we close the request/);
  assert.match(sec, /A guest's account is never kept with a request|A guest&#39;s account is never kept with a request/);
});

test('the Privacy Policy says grown-ups and teachers may sign up with Google, and that their Google email is kept (13 languages)', async () => {
  const r = decode((await get('/privacy?for=grownups')).text);
  assert.ok(r.includes(plain(en['info.privacy.grownups.li8'])), 'grown-up accounts: the Google id and email');
  assert.match(r, /and no email unless you sign up or sign in with Google/);
  assert.ok(plain(r).includes(plain(en['info.privacy.schoolSetup.li5'])), 'a school made while signing up');
  assert.ok(r.indexOf('if you sign up or sign in with Google') > r.indexOf('your password, stored scrambled'), 'listed after the password');
  // The Sign in with Google section (only while Google is on) says the same for parents and teachers.
  const keep = { id: config.googleClientId, secret: config.googleClientSecret };
  config.googleClientId = 'test-client.apps.googleusercontent.com'; config.googleClientSecret = 'fake-test-secret';
  try {
    for (const p of ['/privacy', '/parents']) assert.ok(decode((await get(p)).text).includes(en['google.setup.privacy.adults']), p);
  } finally { config.googleClientId = keep.id; config.googleClientSecret = keep.secret; }
  for (const code of i18n.CODES.filter(c => c !== 'en' && c !== 'en-GB')) {
    const t = i18n.tFor(code);
    for (const k of ['info.privacy.grownups.p1', 'info.privacy.grownups.li8', 'info.privacy.schoolSetup.li5', 'google.setup.privacy.adults']) assert.ok(t.own(k), `${code} ${k}`);
    assert.match(t('info.privacy.grownups.p1'), /Google/, `${code}: the new wording, not the old "we don't ask for your email"`);
  }
});
