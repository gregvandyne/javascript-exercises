// The plans page and the Basic plan (docs/decisions.md "Paid plans" §17): /plans and /plans/schools, the Plans link in
// everyone's menu, prices read from Stripe by lookup key, pay first and link children after, the Basic plan (one
// child, its own extra messages and AI backstop), switching Basic <-> Family on the same subscription (the Customer
// Portal), and prices nowhere else a child looks. Billing is on against the fake Stripe (tests/support/fake-stripe.js),
// reached through the real stripe SDK; webhooks are signed and checked for real. Every key and secret is a short fake.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import { forEachAsync } from '../../server/db/each.js';

const { startFakeStripe } = await import('../support/fake-stripe.js');
const SECRET = 'whsec_fake_plans';
const fake = await startFakeStripe({ webhookSecret: SECRET, apiKey: 'rk_test_fake' });
process.env.STRIPE_API_KEY = 'rk_test_fake';
process.env.STRIPE_WEBHOOK_SECRET = SECRET;
process.env.STRIPE_API_BASE = fake.url;
process.env.BILLING_PUBLIC = '1';
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { uid, today, qa, txa } = await import('../../server/db.js');
const auth = await import('../../server/auth.js');
const F = await import('../../server/services/family.js');
const B = await import('../../server/services/billing.js');
const C = await import('../../server/services/checkout.js');
const S = await import('../../server/services/stripe.js');
const SC = await import('../../server/services/schools.js');
const usage = await import('../../server/builder/usage.js');
const turns = await import('../../server/builder/turns.js');
const aiBudget = await import('../../server/services/ai-budget.js');
const { grownupMay } = await import('../../server/routes/family.js');
const { viewerOf } = await import('../../server/routes/plans.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const { deicon } = await import('../support/deicon.js');  // icons read back as the emoji they stand for

const PW = 'a-long-password-1';
let server, base;
test.before(async () => {
  server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  fake.webhookUrl = base + B.WEBHOOK_PATH;
});
test.after(async () => { server.close(); await fake.close(); });
const defaults = { stripeApiKey: 'rk_test_fake', stripeWebhookSecret: SECRET, stripeApiBase: fake.url, stripeTax: false, stripePmcFamily: 'pmc_fakefamily', termsPublished: false, billingPublic: true, billingPreviewToken: '', builderDailyTurns: 3, familyExtraMessages: 5, basicExtraMessages: 2, familyChildDailyMax: 4, familyMonthlyAiUsd: 4, basicMonthlyAiUsd: 2.5, familyMaxChildren: 4, proTurnWeight: 1, anthropicKey: '', aiPaidMonthlyBudgetUsd: null, aiHardMonthlyUsd: null, contactEmail: 'help@example.com' };
test.beforeEach(() => { Object.assign(config, defaults); resetLimits(); fake.violations.length = 0; });

// ---------------------------------------------------------------- helpers
async function signIn(u) {
  let c = ''; const sid = await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, u.id);
  return { cookie: c, sid };
}
async function call(who, path, { method = 'GET', body, redirect = 'manual' } = {}) {
  const h = {}; if (who) h.cookie = who.cookie; if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, redirect });
  const raw = await r.text(), text = deicon(raw); let json = null; try { json = JSON.parse(raw, (k, v) => typeof v === 'string' ? deicon(v) : v); } catch { /* html */ }
  return { status: r.status, text, json, location: r.headers.get('location') };
}
let n = 0;
const kid = async () => await auth.createUser({ username: `Pl${++n}${uid(4)}`, password: 'rainbow-77' });
async function grownup({ tester = true } = {}) {
  const u = await auth.createUser({ username: `Gp${++n}${uid(4)}`, password: PW, accountType: 'grownup' });
  await F.ensureFamily(u);
  if (tester) await qa.run('UPDATE users SET billing_tester=1 WHERE id=?', u.id);
  return await auth.getUser(u.id);
}
/** Links a child to a family the way the child's Yes does (linked_at in order). */
async function link(fam, child, at = Date.now()) {
  await qa.run("INSERT INTO family_children(family_id, child_id, status, requested_at, linked_at) VALUES (?,?,'linked',?,?)", fam.id, child.id, at, at);
}
/** A grown-up with no child yet, signed in, password typed again. */
async function parent(opts) {
  const g = await grownup(opts); const fam = await F.familyOfOwner(g.id); const who = await signIn(g); await C.markReauth(who.sid);
  return { g, fam, who };
}
const checkout = (who, body) => call(who, '/api/billing/family/checkout', { method: 'POST', body });
async function pay(url) { const r = await fetch(url, { redirect: 'manual' }); assert.equal(r.status, 302, await r.text()); return r.headers.get('location'); }
/** A family that paid for a plan through the fake Checkout (no child needed). -> { …parent(), subId } */
async function paying(plan = 'family', interval = 'month') {
  const p = await parent();
  const r = await checkout(p.who, { plan, interval });
  assert.equal(r.status, 200, r.text);
  await pay(r.json.redirect);
  const op = await B.ownerPlan('family', p.fam.id);
  assert.equal(op.entitled, true); assert.equal(op.plan, plan);
  return { ...p, subId: op.subscription.stripe_subscription_id };
}
async function build(user) {
  return await txa(async () => {
    const c = await usage.takeTurn(user, today());
    if (!c) return false;
    await turns.create({ gameId: uid(10), userId: user.id, status: 'done', chargedDay: today(), chargedTo: c.source, weight: c.weight });
    return c;
  });
}
const audits = async (action, target) => await qa.all('SELECT * FROM audit_log WHERE action=? AND target=?', action, target);
const main = html => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const decode = s => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const boss = await auth.createUser({ username: `PBoss${uid(4)}`, password: 'boss-password-12', role: 'admin' });
async function school() {
  const s = (await SC.createSchool(boss, { name: `Plans School ${++n} ${uid(4)}` })).school;
  const admin = (await SC.createSchoolAccount(boss, s.id, { rosterName: 'Ms Admin', role: 'admin' })).user;
  const teacher = (await SC.createSchoolAccount(boss, s.id, { rosterName: 'Mr Teach', role: 'teacher' })).user;
  const student = (await SC.createSchoolAccount(admin, s.id, { rosterName: 'Stu' })).user;
  return { s: await SC.getSchool(s.id), admin: await auth.getUser(admin.id), teacher: await auth.getUser(teacher.id), student: await auth.getUser(student.id) };
}

// ---------------------------------------------------------------- the page and the menu
test('/plans and its links: the account menu for adults, the footer signed out, never a kid\'s or a student\'s; gone while paid-plan pages are off', async () => {
  const k = await kid(), g = await grownup(), { teacher, student } = await school();
  const acct = s => (/<details class="acctpick" data-acctpick>[\s\S]*?<\/details>/.exec(s) || [''])[0];
  const foot = s => (/<footer class="foot">[\s\S]*?<\/footer>/.exec(s) || [''])[0];
  const bars = s => (/<header class="topbar">[\s\S]*?<\/header>/.exec(s) || [''])[0].replace(acct(s), '') + (/<nav class="tabbar"[\s\S]*?<\/nav>/.exec(s) || [''])[0];
  for (const [who, where] of [[null, 'foot'], [await signIn(await auth.createGuest()), 'foot'], [await signIn(g), 'menu'], [await signIn(teacher), 'menu'], [await signIn(k), null], [await signIn(student), null]]) {
    // Learn (Play and Learn are one page): every role may open it.
    const home = (await call(who, '/learn')).text;
    assert.doesNotMatch(bars(home), /href="\/plans"/, 'never in the top bar or the phone tab bar');
    if (where === 'menu') assert.match(acct(home), /<a href="\/plans" ><span class="theme-ico" aria-hidden="true">⭐<\/span><span>Plans<\/span><\/a>/);
    else assert.doesNotMatch(acct(home), /href="\/plans"/);
    if (where === 'foot') assert.match(foot(home), /<a href="\/plans">Plans<\/a>/); else assert.doesNotMatch(foot(home), /href="\/plans"/);
    // Everyone may still open the page (a kid is told a grown-up buys plans).
    const r = await call(who, '/plans');
    assert.equal(r.status, 200);
    if (where === 'menu') assert.match(acct(r.text), /<a href="\/plans" aria-current="page">/);
  }
  assert.equal((await call(null, '/plans/schools')).status, 200);
  for (const off of [{ billingPublic: false }, { stripeApiKey: '' }]) {
    Object.assign(config, off);
    for (const p of ['/plans', '/plans/schools']) assert.equal((await call(null, p)).status, 404, `${JSON.stringify(off)} ${p}`);
    assert.doesNotMatch((await call(await signIn(k), '/')).text, /href="\/plans"/);
    Object.assign(config, defaults);
  }
  // The preview cookie opens it before BILLING_PUBLIC, like the other paid-plan pages.
  Object.assign(config, { billingPublic: false, billingPreviewToken: 'x'.repeat(30) });
  assert.equal((await call({ cookie: `${F.PREVIEW_COOKIE}=${'x'.repeat(30)}` }, '/plans')).status, 200);
  // A grown-up account may open it (the fence).
  assert.ok(grownupMay('GET', '/plans') && grownupMay('GET', '/plans/schools'));
  assert.equal(await viewerOf(null), 'out'); assert.equal(await viewerOf(g), 'grownup'); assert.equal(await viewerOf(teacher), 'staff'); assert.equal(await viewerOf(k), 'kid'); assert.equal(await viewerOf(student), 'kid');
});

test('five cards like a pricing page: Free, Basic, Family (recommended), Teacher, School, with prices from Stripe and a monthly / yearly switch', async () => {
  let r = decode((await call(null, '/plans')).text);
  let m = main(r);
  assert.deepEqual([...m.matchAll(/<section class="plan-card[^"]*" id="plan-(\w+)"/g)].map(x => x[1]), ['free', 'basic', 'family', 'teacher', 'school']);
  assert.match(m, /<h2 id="plan-free-h">Free<\/h2>[\s\S]*\$0</);
  assert.match(m, /<h2 id="plan-basic-h">Basic<\/h2><p class="plan-tag muted">For one young builder<\/p>[\s\S]*\$4\.99<\/span> <span class="per">a month/);
  assert.match(m, /<h2 id="plan-family-h">Family<\/h2><p class="plan-tag muted">For up to 4 children<\/p>[\s\S]*\$7\.99<\/span> <span class="per">a month/);
  // Teacher: $119 a year per teacher, a 14-day free trial with no card, unlimited students, 300 AI builds a day.
  assert.match(m, /<h2 id="plan-teacher-h">Teacher<\/h2>[\s\S]*\$119\.00<\/span> <span class="per">per teacher a year[\s\S]*14-day free trial, no card required/);
  assert.match(m, /id="plan-teacher"[\s\S]*Unlimited students, no per-student charge[\s\S]*300 AI builds a day for the class[\s\S]*href="\/trial">Start free trial</);
  // School: $119 per teacher a year, invoice / PO; never a per-student price.
  assert.match(m, /id="plan-school"[\s\S]*\$119\.00<\/span> <span class="per">per teacher a year[\s\S]*Invoice or purchase order available/);
  assert.doesNotMatch(m, /per student|\$20\.00|at least 25 students/);
  // Recommended: the Family card only.
  assert.equal((m.match(/class="plan-badge"/g) || []).length, 1);
  assert.match(m, /<section class="plan-card recommended" id="plan-family"/);
  // What each gives, in plain words, with the counts from the settings.
  assert.match(m, /2 extra Builder messages a month/);
  assert.match(m, /5 extra Builder messages a month, shared by up to 4 children/);
  assert.match(m, /Play every activity/); assert.match(m, /Build activities with the free daily Builder messages/);
  assert.match(m, /A Teacher plan for each teacher: unlimited students and 300 AI builds a day for their classes/);
  // The Hub is free for every teacher (30 Nov): in the Free card with the Manipulatives and Figures, never a Teacher
  // plan feature; the Teacher card keeps its real extras (Ask Oomba, AI drafting, the builds, unlimited students).
  const card = id => m.slice(m.indexOf(`id="plan-${id}"`), m.indexOf('</section>', m.indexOf(`id="plan-${id}"`)));
  assert.match(card('free'), /For teachers: the Hub, the Manipulatives and Figures/);
  assert.match(card('teacher'), /Ask Oomba and AI drafting in the Manipulatives and Figures/);
  assert.doesNotMatch(card('teacher'), /the Hub/);
  assert.match(r, /The Hub, the Manipulatives and Figures are free for every teacher\. A family plan adds extra Builder messages every month, and the Teacher plan adds Ask Oomba and AI drafting/);
  assert.doesNotMatch(r, /Teacher plan adds the Hub|the Hub, Ask Oomba/);
  // The disclosed limits, tax and the policies.
  assert.match(m, /One child can use up to 4 extra messages a day\./);
  assert.match(m, /unusually expensive to run/);
  assert.match(m, /<a href="\/terms">Terms of Service<\/a>/); assert.match(m, /<a href="\/refunds">Refund and Cancellation Policy<\/a>/);
  // Never "child plan" or "Plus".
  assert.doesNotMatch(m, /child plan|Plus plan|>Plus</i);
  // Signed out with a test key (not on sale to a visitor): said at the top, before the cards; no bright Choose buttons
  // that end in "price coming soon" after signing up; a plain way to make a grown-up account.
  assert.ok(m.indexOf('id="soon"') > 0 && m.indexOf('id="soon"') < m.indexOf('id="plan-free"'), 'the notice comes before the cards');
  assert.match(m, /Basic and Family plans can't be bought yet\.[\s\S]*You can make a grown-up account now and add your children\. <a href="\/signup\/parent">Make a grown-up account<\/a>/);
  assert.match(m, /id="plan-basic"[\s\S]*<p class="plan-soon muted center">Coming soon<\/p>[\s\S]*id="plan-family"[\s\S]*<p class="plan-soon muted center">Coming soon<\/p>/);
  assert.doesNotMatch(m, /Choose Basic|Choose Family|signup\?plan=/);
  assert.match(m, /href="\/signup">Start free</);
  assert.match(m, /href="\/plans\/schools">Get a school plan</);
  // On sale (a live key): each paid plan leads to the grown-up sign-up with the plan kept; Free to the kid sign-up.
  config.stripeApiKey = 'rk_live_fake';
  m = main(decode((await call(null, '/plans')).text));
  assert.doesNotMatch(m, /id="soon"|can't be bought yet|Coming soon/);
  assert.match(m, /href="\/signup\/parent\?plan=basic&interval=month">Choose Basic</);
  assert.match(m, /href="\/signup\/parent\?plan=family&interval=month">Choose Family</);
  // Yearly.
  r = decode((await call(null, '/plans?interval=year')).text);
  assert.match(r, /<a href="\/plans\?interval=year" aria-current="page">Yearly<\/a>/);
  assert.match(r, /\$45\.00<\/span> <span class="per">a year/);
  assert.match(r, /\$69\.00<\/span> <span class="per">a year/);
  assert.match(r, /That's \$3\.75 a month, paid once a year\./);
  assert.match(r, /href="\/signup\/parent\?plan=family&interval=year"/);
  config.stripeApiKey = defaults.stripeApiKey;
});

test('prices follow Stripe\'s Price objects (by lookup key, cached), never a number in the code', async () => {
  const price = fake.st.prices.get('oomba_basic_monthly');
  price.unit_amount = 599;
  await S.prices({ refresh: true });
  assert.match(decode((await call(null, '/plans')).text), /\$5\.99<\/span> <span class="per">a month/);
  price.unit_amount = 499;
  await S.prices({ refresh: true });
  assert.match(decode((await call(null, '/plans')).text), /\$4\.99/);
  // A missing price: the card says so instead of a made-up number.
  fake.st.prices.delete('oomba_basic_yearly');
  await S.prices({ refresh: true });
  const p = await C.planPrices();
  assert.equal(p.basic, null); assert.ok(p.family);
  assert.match(main(decode((await call(null, '/plans')).text)), /id="plan-basic"[\s\S]*Price coming soon[\s\S]*id="plan-family"/);
  fake.st.prices.set('oomba_basic_yearly', { ...price, id: 'price_fake_basic_yearly', lookup_key: 'oomba_basic_yearly', unit_amount: 4500, recurring: { interval: 'year', interval_count: 1, usage_type: 'licensed' } });
  await S.prices({ refresh: true });
});

test('a kid sees the plans but can\'t buy: a calm "a grown-up buys plans" panel, no sign-up links, no countdown', async () => {
  const k = await kid();
  const who = await signIn(k);
  let m = main(decode((await call(who, '/plans')).text));
  assert.doesNotMatch(m, /href="\/(grown-ups|family)/);
  assert.match(m, /href="\/plans\?interval=month&ask=basic#ask">How to get it</);
  assert.match(m, /id="plan-free"[\s\S]*<span class="plan-yours">Your plan<\/span>[\s\S]*id="plan-basic"/);
  assert.doesNotMatch(m, /id="ask"/);
  m = main(decode((await call(who, '/plans?ask=family')).text));
  // 🧑‍🧒 is drawn with the Grown-ups picture (house with garden), so the page reads back as 👪 there.
  assert.match(m, /<section class="panel plan-ask" id="ask"[^>]*><h2 id="ask-h">👪 A grown-up buys plans<\/h2>/);
  assert.match(m, /They can sign up at <bdi dir="ltr"><b>127\.0\.0\.1:\d+\/plans<\/b><\/bdi>\./);
  assert.match(m, /You can keep playing and building for free\./);
  assert.doesNotMatch(m, /hurry|only \d+ left|today only|countdown|ends in/i);
  // No sales nudging for kids: no "Recommended" badge or highlighted card (that is for people who can buy).
  assert.doesNotMatch(m, /plan-badge|Recommended|plan-card recommended/);
  // A kid whose family pays: their plan is marked, and the buttons still don't sell.
  const f = await paying('basic');
  const c = await kid(); await link(f.fam, c);
  m = main(decode((await call(await signIn(c), '/plans')).text));
  assert.match(m, /id="plan-basic"[\s\S]*<span class="plan-yours">Your plan<\/span>[\s\S]*id="plan-family"/);
  assert.doesNotMatch(m, /id="plan-free"[\s\S]*plan-yours[\s\S]*id="plan-basic"/);
  // A school student (a class context): no plan marked at all.
  const { student, teacher } = await school();
  m = main(decode((await call(await signIn(student), '/plans?ask=basic')).text));
  assert.doesNotMatch(m, /plan-yours/);
  assert.match(m, /A grown-up buys plans/);
  // A teacher: Basic and Family are for families; the School card.
  m = main(decode((await call(await signIn(teacher), '/plans?ask=basic')).text));
  assert.match(m, /Basic and Family are for families/);
  assert.doesNotMatch(m, /plan-badge|Recommended/);
  assert.match(m, /href="#plan-teacher">See the Teacher plan</);
  assert.match(m, /href="\/plans\/schools">Get a school plan</);
  assert.match(m, /id="plan-teacher"[\s\S]*href="\/trial">Start free trial</);
});

test('School: a school admin goes to their Billing tab; everyone else to the "for schools" page with the contact email', async () => {
  const { s, admin, teacher } = await school();
  const m = main(decode((await call(await signIn(admin), '/plans')).text));
  assert.match(m, new RegExp(`href="/school/${s.slug}\\?tab=billing">Get a school plan<`));
  assert.match(main(decode((await call(await signIn(boss), '/plans')).text)), /href="\/admin\/billing">Get a school plan</);
  const page = decode((await call(await signIn(teacher), '/plans/schools')).text);
  assert.match(page, /Oomba Academy for schools/);
  assert.match(page, /\$119\.00 per teacher per year, with no per-student charge/);
  assert.match(page, /href="\/trial\?seats=1">Start free trial</);
  assert.match(page, /How to set up a school/);
  assert.match(page, /<a href="mailto:help@example\.com" dir="ltr">help@example\.com<\/a>/, 'Questions? still names the address');
  assert.match(page, /href="\/teachers#start"/, 'setting up is the form on the teacher page');
  assert.doesNotMatch(page, /tab=billing/, 'a teacher gets no Billing tab link');
  assert.match(decode((await call(await signIn(admin), '/plans/schools')).text), new RegExp(`href="/school/${s.slug}\\?tab=billing">Go to your school's Billing tab<`));
});

// ---------------------------------------------------------------- pay first, link kids after
test('signed out → pick a plan → grown-up sign-up keeps it → /family asks for it (password, then Checkout) → add a child', async () => {
  // The old address keeps the plan on its way to the sign-up's parent step.
  assert.equal((await call(null, '/grown-ups/signup?plan=family&interval=year')).location, '/signup/parent?plan=family&interval=year');
  const su = await call(null, '/signup/parent?plan=family&interval=year');
  su.text = decode(su.text);
  assert.match(su.text, /You picked the Family plan\./);
  assert.match(su.text, /<input type="hidden" name="plan" value="family"><input type="hidden" name="interval" value="year">/);
  assert.match(su.text, /href="\/login\?next=%2Ffamily%3Fplan%3Dfamily%26interval%3Dyear"/);
  const li = await call(null, '/login?next=%2Ffamily%3Fplan%3Dbasic%26interval%3Dmonth');
  assert.match(li.text, /<input type="hidden" name="next" value="\/family\?plan=basic&amp;interval=month">/);
  assert.match((await call(null, '/signup/parent?plan=nope')).text, /<form data-api="\/api\/grown-ups\/signup" novalidate><input type="hidden" name="sg" value="[\w.-]+"><div class="sr-hp" aria-hidden="true">[^]*?<\/div>\s*<div class="field ob-adult">/, 'an unknown plan is ignored (only the bot checks\' fields, services/signup-guard.js)');
  // A fixed name (the database is new for each run): a random one can trip the name filters.
  const name = 'PlansParent';
  const r = await call(null, '/api/grown-ups/signup', { method: 'POST', body: { username: name, password: PW, confirm: PW, adult: '1', plan: 'family', interval: 'year' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.redirect, '/family?plan=family&interval=year');
  const g = await auth.getUserByName(name);
  await qa.run('UPDATE users SET billing_tester=1 WHERE id=?', g.id);
  const who = await signIn(await auth.getUser(g.id));
  // The picked plan first on /family: the yearly button first and primary, the password field, no child needed.
  const page = decode((await call(who, '/family?plan=family&interval=year')).text);
  assert.ok(page.indexOf('id="plan"') < page.indexOf('id="kids-h"'), 'the plan to pay for comes first');
  assert.match(page, /Start your Family plan/);
  assert.match(page, /You add your children after paying/);
  assert.match(page, /<input type="hidden" name="plan" value="family">/);
  assert.match(page, /<button class="btn btn-primary" type="submit" name="interval" value="year">Subscribe: \$69\.00 a year<\/button><button class="btn " type="submit" name="interval" value="month">/);
  assert.match(page, /id="pw-checkout"/);
  // The password, then Stripe.
  const c = await checkout(who, { plan: 'family', interval: 'year' });
  assert.equal(c.status, 403); assert.equal(c.json.needPassword, true);
  const ok = await checkout(who, { plan: 'family', interval: 'year', password: PW });
  assert.equal(ok.status, 200, ok.text);
  const back = await pay(ok.json.redirect);
  assert.match(back, /\/family\?checkout=cs_test_/);
  const fam = await F.familyOfOwner(g.id);
  assert.equal((await B.ownerPlan('family', fam.id)).plan, 'family');
  assert.equal(JSON.parse((await audits('billing.checkout.start', `family:${fam.id}`))[0].details).plan, 'family');
  // Back on /family with the plan on: on to "Add your kids", which says thank you and has the code form.
  const ret = await call(who, new URL(back).pathname + new URL(back).search);
  assert.equal(ret.status, 302); assert.equal(ret.location, '/family/add?from=checkout');
  assert.equal((await call(who, '/family?welcome=1')).location, '/family/add?from=checkout');
  const step = decode((await call(who, ret.location)).text);
  assert.match(step, /Your Family plan is on\. Thank you!/);
  assert.match(step, /<h1>Add your kids<\/h1>/);
  assert.match(step, /Your child signs in, opens <b>Me<\/b>/);
  assert.match(step, /data-api="\/api\/family\/link"[\s\S]*name="then" value="add"/);
  assert.doesNotMatch(step, /\$\d|data-api="\/api\/billing/, 'nothing about money on the step');
  // The plan card: Family, extras, Manage billing and Change plan.
  const done = decode((await call(who, '/family')).text);
  assert.match(done, /class="planchip paid">Family plan</);
  assert.match(done, /Yearly, renews on/);
  assert.match(done, /5 of 5 extra messages left this month/);
  assert.match(done, /Covers up to 4 children\./);
  assert.match(done, /data-api="\/api\/billing\/portal"/);
  assert.match(done, /href="\/plans">Change plan</);
  // The waiting page goes on to "Add your kids".
  const s2 = await parent();
  const open = await checkout(s2.who, { plan: 'basic', interval: 'month' });
  const sid = open.json.redirect.split('/pay/')[1];
  assert.match((await call(s2.who, `/family?checkout=${sid}`)).text, /data-back="\/family\/add\?from=checkout"/);
});

test('a grown-up on /plans: their plan is marked; paying goes through /family; switching goes through Manage billing', async () => {
  const p = await parent();
  let m = main(decode((await call(p.who, '/plans?interval=year')).text));
  assert.match(m, /id="plan-free"[\s\S]*plan-yours[\s\S]*id="plan-basic"/);
  assert.match(m, /href="\/family\?plan=basic&interval=year#checkout">Choose Basic</);
  assert.match(m, /href="\/family\?plan=family&interval=year#checkout">Choose Family</);
  const f = await paying('basic');
  m = main(decode((await call(f.who, '/plans')).text));
  assert.match(m, /id="plan-basic"[\s\S]*<span class="plan-yours">Your plan<\/span><a class="btn btn-block" href="\/family#plan">Manage your plan</);
  assert.match(m, /href="\/family\?plan=family&interval=month#plan">Switch to this plan</);
  const fam = decode((await call(f.who, '/family?plan=family&interval=month')).text);
  assert.match(fam, /To switch to the Family plan, open Manage billing/);
  assert.doesNotMatch(fam, /data-api="\/api\/billing\/family\/checkout"/, 'no second Checkout: the switch is in the Portal');
  // A second Checkout is refused (one plan per family; Basic and Family are both family plans).
  const r = await checkout(f.who, { plan: 'family', interval: 'month' });
  assert.equal(r.status, 409); assert.match(r.json.error, /already has a plan/);
});

// ---------------------------------------------------------------- the Basic plan
test('Basic: one child, BASIC_EXTRA_MESSAGES a month, its own AI backstop; a second child can\'t be linked', async () => {
  const f = await paying('basic');
  assert.equal(await F.maxChildrenFor(f.fam.id), 1);
  const a = await kid(); await link(f.fam, a);
  // Free daily messages first (3), then the Basic plan's 2 extras.
  for (let i = 0; i < 3; i++) assert.equal((await build(a)).source, 'free');
  assert.equal((await build(a)).source, `family:${f.fam.id}`);
  assert.equal((await build(a)).source, `family:${f.fam.id}`);
  assert.equal(await build(a), false, 'the month\'s 2 extras are used');
  assert.equal((await usage.allowanceFor(a)).extraLeft, 0);
  // Linking a second child is refused while the plan is Basic.
  const b = await kid();
  const code = (await F.createCode(b)).code;
  const r = await call(f.who, '/api/family/link', { method: 'POST', body: { code } });
  assert.equal(r.status, 409); assert.match(r.json.error, /Basic plan covers 1 child/);
  const page = decode((await call(f.who, '/family')).text);
  assert.match(page, /class="planchip paid">Basic plan</);
  assert.match(page, /0 of 2 extra messages left this month|2 of 2 extra messages left this month/);
  assert.match(page, /Covers 1 child\./);
  assert.match(page, /Your Basic plan covers 1 child\. To link more, switch to the Family plan/);
  assert.doesNotMatch(page, /href="\/family\/link">➕/);
  assert.match(page, /Extra messages come from your Basic plan\./);
  // The AI backstop is BASIC_MONTHLY_AI_USD.
  const g2 = await paying('basic'); const c = await kid(); await link(g2.fam, c);
  for (let i = 0; i < 3; i++) await build(c);
  assert.equal((await build(c)).source, `family:${g2.fam.id}`);
  await qa.run('UPDATE builder_turns SET usd=2.6 WHERE user_id=? AND charged_to=?', c.id, `family:${g2.fam.id}`);
  assert.equal((await usage.allowanceFor(c)).extraLeft, 0, 'past $2.50 this month: no more extras');
  config.basicMonthlyAiUsd = 5;
  assert.equal((await usage.allowanceFor(c)).extraLeft, 1);
});

test('the paid AI pool counts each family with its own plan\'s backstop', async () => {
  const before = await B.paidFamiliesUsd();
  const nBefore = await B.paidFamiliesThisMonth();
  await paying('basic'); await paying('family');
  assert.equal(await B.paidFamiliesThisMonth(), nBefore + 2);
  assert.equal(await B.paidFamiliesUsd(), before + 2.5 + 4);
  assert.ok((await aiBudget.paidMonthly()) >= 6.5);
  assert.deepEqual(B.planLimits('basic'), { plan: 'basic', extra: 2, maxChildren: 1, aiUsd: 2.5 });
  assert.deepEqual(B.planLimits('family'), { plan: 'family', extra: 5, maxChildren: 4, aiUsd: 4 });
});

test('Family → Basic in the Portal (same subscription, new price): the plan changes, links stay, only the first child keeps extras, and /family says so', async () => {
  const f = await paying('family');
  const first = await kid(), second = await kid();
  await link(f.fam, first, Date.now() - 60e3); await link(f.fam, second, Date.now());
  assert.equal(await usage.familyOf(first.id), f.fam.id); assert.equal(await usage.familyOf(second.id), f.fam.id);
  // The Portal switch: customer.subscription.updated with the Basic price.
  fake.switchPrice(f.subId, 'oomba_basic_monthly');
  const r = await fake.emit('customer.subscription.updated', f.subId);
  assert.equal(r.status, 200);
  const row = await qa.get('SELECT * FROM billing_subscriptions WHERE stripe_subscription_id=?', f.subId);
  assert.equal(row.plan, 'basic'); assert.equal(row.price_lookup_key, 'oomba_basic_monthly');
  assert.equal((await B.ownerPlan('family', f.fam.id)).plan, 'basic');
  assert.equal((await B.ownerPlan('family', f.fam.id)).entitled, true);
  const a = await audits('billing.plan.change', `family:${f.fam.id}`);
  assert.equal(a.length, 1); assert.deepEqual({ from: JSON.parse(a[0].details).from, to: JSON.parse(a[0].details).to }, { from: 'family', to: 'basic' });
  // Both links stay; the extras are the first linked child's only.
  assert.equal((await F.childrenOf(f.fam.id)).filter(k => k.status === 'linked').length, 2);
  assert.equal(await usage.familyOf(first.id), f.fam.id);
  assert.equal(await usage.familyOf(second.id), null);
  for (let i = 0; i < 3; i++) await build(second);
  assert.equal(await build(second), false, 'the second child has the free messages, like anyone');
  assert.deepEqual(await usage.coveredChildren(f.fam.id, 'basic'), [first.id]);
  const page = decode((await call(f.who, '/family')).text);
  assert.match(page, new RegExp(`Your Basic plan covers one child: <b><bdi>${first.display_name}</bdi></b>\\. Your other linked children build with the free daily messages`));
  assert.match(page, /Extra messages come from your Basic plan\.[\s\S]*Uses the free daily messages\./);
  // And back: Basic → Family covers both again, and more children can be linked.
  fake.switchPrice(f.subId, 'oomba_family_yearly');
  await fake.emit('customer.subscription.updated', f.subId);
  assert.equal((await B.ownerPlan('family', f.fam.id)).plan, 'family');
  assert.equal(await usage.familyOf(second.id), f.fam.id);
  assert.equal(await F.maxChildrenFor(f.fam.id), 4);
  assert.doesNotMatch(decode((await call(f.who, '/family')).text), /id="basic-note"/);
  assert.equal((await audits('billing.plan.change', `family:${f.fam.id}`)).length, 2);
});

test('one plan per family: a Basic and a Family plan both paid → the second is cancelled and refunded', async () => {
  const p = await parent();
  const a = await checkout(p.who, { plan: 'basic', interval: 'month' });
  const b = await checkout(p.who, { plan: 'family', interval: 'month' });   // expires the first session
  assert.equal(b.status, 200);
  await pay(b.json.redirect);
  assert.equal((await B.ownerPlan('family', p.fam.id)).plan, 'family');
  // The first session, paid anyway at Stripe (e.g. in another tab before it expired).
  const sid = a.json.redirect.split('/pay/')[1];
  const s = fake.st.sessions.get(sid);
  const sub = fake.subscription({ customer: s.customer, lookupKey: 'oomba_basic_monthly', metadata: s.metadata });
  Object.assign(s, { status: 'complete', payment_status: 'paid', subscription: sub.id });
  await fake.emit('checkout.session.completed', sid);
  const row = await qa.get('SELECT * FROM billing_subscriptions WHERE stripe_subscription_id=?', sub.id);
  assert.equal(row.flag, 'duplicate');
  assert.equal(fake.st.subscriptions.get(sub.id).status, 'canceled');
  assert.equal((await B.ownerPlan('family', p.fam.id)).plan, 'family');
});

// ---------------------------------------------------------------- review fixes (wording, dead ends)
test('the Basic checkout names no other plan; more than one child already linked is said before paying', async () => {
  // No child: the "add them after paying" line; the terms name no plan; the daily cap is stated only below the plan's
  // own monthly extras (Basic: 2 a month, so a 4-a-day cap would read like a promise).
  const p = await parent();
  let page = decode((await call(p.who, '/family?plan=basic&interval=month')).text);
  assert.match(page, /Start your Basic plan/);
  assert.match(page, /You add your children after paying/);
  assert.match(page, /Prices are in US dollars, plus sales tax where it applies\. Plans are for US families for now\./);
  assert.doesNotMatch(main(page), /Family plans/);
  assert.doesNotMatch(page, /up to 4 extra messages a day/);
  assert.doesNotMatch(page, /id="basic-many"/);
  assert.match(decode((await call(p.who, '/family?plan=family&interval=month')).text), /One child can use up to 4 extra messages a day\./);
  // Three children linked first, then Basic: which child it covers, the others keep the free messages, Family one tap away.
  const kids = [await kid(), await kid(), await kid()];
  await forEachAsync(kids, async (c, i) => await link(p.fam, c, Date.now() - (3 - i) * 1000));
  page = decode((await call(p.who, '/family?plan=basic&interval=year')).text);
  const first = (await auth.getUser(kids[0].id)).display_name;
  assert.match(page, new RegExp(`<div class="notice warn" id="basic-many"><p style="margin-top:0">Basic covers one child: <b><bdi>${first}</bdi></b>\\. Your other children keep only the free daily messages\\.</p><p style="margin-bottom:0"><a href="/family\\?plan=family&interval=year#checkout">Cover all your children with the Family plan</a>`));
  assert.ok(page.indexOf('id="basic-many"') < page.indexOf('id="pw-checkout"'), 'before the password');
  assert.doesNotMatch(page, /no need to link them first/);
  // Not on sale (no "Family" payment method configuration): the form says so without naming a plan.
  config.stripePmcFamily = '';
  page = decode((await call(p.who, '/family?plan=basic&interval=month')).text);
  assert.match(page, /This plan isn't on sale yet\. You can add your children now\./);
  assert.doesNotMatch(main(page), /Family plans aren't on sale/);
});

test('back from Checkout: no "family plan" toast ("Add your kids" names the plan); the Children panel opens "Add your kids"', async () => {
  const s2 = await parent();
  const open = await checkout(s2.who, { plan: 'basic', interval: 'month' });
  const sid = open.json.redirect.split('/pay/')[1];
  const wait = (await call(s2.who, `/family?checkout=${sid}`)).text;
  assert.match(wait, /data-checkout-wait=/);
  assert.doesNotMatch(wait, /data-done=|Your family plan is on/);
  await pay(open.json.redirect);
  const done = decode((await call(s2.who, '/family/add?from=checkout')).text);
  assert.match(done, /Your Basic plan is on\. Thank you!/);
  assert.equal((main(done).match(/data-api="\/api\/family\/link"/g) || []).length, 1, 'one code form');
  // Later, the Children panel opens it again.
  assert.match(decode((await call(s2.who, '/family')).text), /id="kids-h"[\s\S]*href="\/family\/add">➕ Link a child</);
});

test('/plans without the "Family" payment method configuration: Basic and Family are not on sale, even to a tester', async () => {
  config.stripePmcFamily = '';
  const p = await parent();
  const m = main(decode((await call(p.who, '/plans')).text));
  assert.match(m, /id="soon"[\s\S]*Basic and Family plans can't be bought yet\.[\s\S]*id="plan-free"/);
  assert.match(m, /id="plan-basic"[\s\S]*Price coming soon[\s\S]*Coming soon[\s\S]*id="plan-family"[\s\S]*Price coming soon[\s\S]*Coming soon[\s\S]*id="plan-school"/);
  assert.doesNotMatch(m, /Choose Basic|Choose Family|\$4\.99|\$7\.99/);
  assert.match(m, /\$119\.00/, 'the Teacher and School prices stay');
  // With it, a tester can buy: no notice.
  config.stripePmcFamily = defaults.stripePmcFamily;
  assert.doesNotMatch(main(decode((await call(p.who, '/plans')).text)), /id="soon"|Coming soon/);
});

test('a plan we gave (a grant, no Stripe customer): no "Switch to this plan" that ends at a missing Manage billing', async () => {
  const p = await parent();
  await qa.run('INSERT INTO billing_grants(id, owner_kind, owner_id, plan, until, created_at) VALUES (?,?,?,?,?,?)', uid(10), 'family', p.fam.id, 'family', Date.now() + 86400e3, Date.now());
  const m = main(decode((await call(p.who, '/plans')).text));
  assert.match(m, /id="plan-family"[\s\S]*plan-yours/);
  assert.doesNotMatch(m, /Switch to this plan/);
  assert.match(m, /id="plan-basic"[\s\S]*We gave you this plan\. To change it, write to <a href="mailto:help@example\.com" dir="ltr">help@example\.com<\/a>\.[\s\S]*id="plan-family"/);
  const fam = decode((await call(p.who, '/family?plan=basic&interval=month')).text);
  assert.doesNotMatch(fam, /To switch to the Basic plan, open Manage billing/);
});

test('Hebrew /plans is fully Hebrew: no sentence falls back to English, and the yearly price is there', async () => {
  const he = { cookie: 'lang=he' };
  const r = decode((await call(he, '/plans?interval=year')).text);
  assert.match(r, /<html[^>]*dir="rtl"/);
  assert.doesNotMatch(r, /<span lang="en" dir="ltr">/);
  assert.match(r, /45/);
});

test('/grown-ups is now /parents#families (a 301), and the parent page names no price: amounts are on /plans only', async () => {
  const r = await call(null, '/grown-ups');
  assert.equal(r.status, 301); assert.equal(r.location, '/parents#families');
  assert.equal((await call(null, '/grown-ups?ref=mail')).location, '/parents?ref=mail#families', 'the query stays');
  const page = decode((await call(null, '/parents')).text);
  const main = page.slice(page.indexOf('<main'), page.indexOf('<footer'));
  assert.doesNotMatch(main, /\$\s?\d|\d\.\d\d\b|per month|a month\b|Basic plan\b|Family plan\b/, 'no amounts, no plan names ("Family plans" in general is fine)');
  assert.match(main, /<section class="panel" id="plans">[\s\S]*<a class="btn btn-primary" href="\/plans">See plans and prices<\/a>/);
});

// ---------------------------------------------------------------- prices stay on /plans
test('prices are on /plans only: kid pages (Studio, Me, games, Build, Home) carry none, only the menu\'s Plans link', async () => {
  const f = await paying('family');
  const c = await kid(); await link(f.fam, c);
  for (let i = 0; i < 20 && (await build(c)); i++);   // at the limit
  const who = await signIn(c);
  const studio = await call(who, '/study/mine');   // a kid's Build
  for (const p of ['/home', '/me', '/study', '/study/mine', '/me/settings', '/search', '/friends', '/safety']) {
    const r = await call(who, p);
    if (r.status !== 200) continue;
    const text = r.text.replace(/<a [^>]*href="\/plans"[^>]*>[\s\S]*?<\/a>/g, '');
    assert.doesNotMatch(text, /\$\s?\d|\d\.\d\d\b|per month|a month|Basic plan|Family plan|href="\/(grown-ups|family)/, p);
    assert.doesNotMatch(text, /href="\/plans/, `${p}: no other link to /plans`);
  }
  assert.equal(studio.status, 200);
  assert.match((await call(who, '/plans')).text, /\$7\.99/, 'the plans page itself has them');
});

test('/parents links to /plans (only while paid-plan pages are on)', async () => {
  assert.match((await call(null, '/parents')).text, /<a class="btn btn-primary" href="\/plans">See plans and prices<\/a>/);
  config.billingPublic = false;
  assert.doesNotMatch((await call(null, '/parents')).text, /href="\/plans"/);
});
