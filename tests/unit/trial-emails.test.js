// Trial emails (docs/decisions.md "Trial emails"): the Resend client (services/email.js) with its gates (no key,
// EMAIL_ENABLED off, no postal address, kid accounts, no address, unsubscribed), retries and idempotency keys; the
// signed one-click unsubscribe (routes/email.js); the templates (services/email-templates.js); the trial sequence's
// scheduler (services/nudges.js): due times, skip rules, conversion, the end without a card, restarts and late
// catch-up; and /admin/emails. Resend is never called: services/email.js's fetch hook answers instead.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const E = await import('../../server/services/email.js');
const N = await import('../../server/services/nudges.js');
const T = await import('../../server/services/email-templates.js');
const S = await import('../../server/services/schools.js');

const H = 3600e3, DAY = 24 * H;
const PW = 'a-long-password-1';
let n = 0;
const fresh = () => (++n).toString(26).split('').map(c => String.fromCharCode(97 + parseInt(c, 26))).join('');
const admin = await auth.createUser({ username: `MailBoss${fresh()}`, password: PW, role: 'admin', displayName: 'Greg Boss' });
const school = (await S.createSchool(admin, { name: `Mail School ${fresh()}` })).school;
/** A teacher of the school, with a checkout address unless email is false. */
async function teacher({ email = true, name = 'Sam Lee' } = {}) {
  const u = await auth.createUser({ username: `Teach${fresh()}`, password: PW, displayName: name });
  await S.addMember(admin, school.id, u.id, 'teacher');
  if (email) assert.equal(await E.rememberAddress(u.id, `t${fresh()}@school.example`), true);
  return await auth.getUser(u.id);
}
const kid = async () => await auth.createUser({ username: `Kiddo${fresh()}`, password: 'rainbow-77' });

// ---- The fake Resend ----
const sent = [];
let replies = [];   // statuses to answer next (default 200)
function fakeResend(url, init) {
  const body = JSON.parse(init.body);
  sent.push({ url, headers: init.headers, body });
  const st = replies.length ? replies.shift() : 200;
  return Promise.resolve({ status: st, json: async () => (st === 200 ? { id: `re_msg_${sent.length}` } : { name: st === 422 ? 'validation_error' : 'internal_server_error', message: 'nope' }) });
}
E._hooks({ fetch: fakeResend, wait: () => Promise.resolve() });
N._opts.kick = false;
const ON = { resendApiKey: 're_test_key', emailEnabled: true, emailPostalAddress: '123 Main St, Springfield, IL 62701', publicUrl: 'https://oomba.example' };
test.beforeEach(async () => { Object.assign(config, ON); sent.length = 0; replies = []; await qa.run("DELETE FROM settings WHERE key=?", N.SWITCH_KEY); });
const templatesTo = async id => (await qa.all("SELECT template FROM email_log WHERE user_id=? AND status='sent' ORDER BY created_at, rowid", id)).map(r => r.template);
const row = async (id, step) => await qa.get('SELECT * FROM trial_nudges WHERE user_id=? AND step=?', id, step);

let server, base = '';
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.close(); E._hooks({ fetch: null, wait: null }); });
const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
async function call(cookie, path, { method = 'GET', body, headers = {} } = {}) {
  const h = { ...headers, ...(cookie ? { cookie } : {}) };
  if (body !== undefined && typeof body !== 'string') h['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body), redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, type: r.headers.get('content-type') || '' };
}

// ---------------------------------------------------------------- templates
test('templates: every email renders with its approved subject and preview, no placeholder left, a text part, real links with UTM tags, the footer', () => {
  const want = {
    welcome: ["You're in! Here's what to do first", 'Your first ten minutes on Oomba Academy, step by step.'],
    class: ['Your class is one code away', 'Students join in seconds, with no email addresses needed.'],
    ideas: ['3 easy wins for your week', 'A live warm-up, a hands-on activity and a story to share.'],
    ending: ['Your trial ends in 3 days', 'Keep the Teacher plan for one simple yearly price.'],
    ended: ['Your trial has ended, but your classes are saved', 'Pick up right where you left off, anytime.'],
    thanks: ["You're all set!", null],
  };
  const end = Date.UTC(2026, 10, 23, 20);   // Monday 23 November 2026, 3pm in New York
  for (const step of T.TRIAL_STEPS) {
    const m = T.renderTrial(step, { firstName: 'Sam', trialEnd: end, base: 'https://oomba.example', unsubscribeUrl: 'https://oomba.example/email/unsubscribe?t=abc.def', postalAddress: '123 Main St' });
    assert.equal(m.subject, want[step][0]);
    if (want[step][1]) assert.equal(m.preview, want[step][1]);
    for (const part of [m.html, m.text, m.subject]) assert.doesNotMatch(part, /\{\w+\}/, `${step}: a placeholder is left`);
    assert.match(m.text, /^Hi Sam,\n/);
    assert.ok(m.text.length > 200, `${step}: text part`);
    assert.match(m.html, /<html lang="en"/); assert.match(m.html, /role="presentation"/); assert.match(m.html, /color-scheme/);
    assert.ok(m.html.includes(m.preview), 'the preview text is the hidden preheader');
    // Footer, both parts.
    for (const part of [m.html.replace(/&#39;/g, "'"), m.text]) {
      assert.match(part, /You're getting this because you started a free trial on Oomba Academy/);
      assert.ok(part.includes('https://oomba.example/email/unsubscribe?t=abc.def')); assert.match(part, /123 Main St/);
    }
    // Links: absolute, on the site, with UTM tags naming this email.
    const links = [...m.html.matchAll(/href="([^"]+)"/g)].map(x => x[1].replace(/&amp;/g, '&')).filter(h => !h.startsWith('mailto:') && !h.includes('/email/unsubscribe'));
    assert.ok(links.length >= 1, `${step}: a CTA`);
    for (const h of links) {
      const u = new URL(h);
      assert.equal(u.origin, 'https://oomba.example');
      assert.equal(u.searchParams.get('utm_medium'), 'email'); assert.equal(u.searchParams.get('utm_campaign'), 'teacher_trial'); assert.equal(u.searchParams.get('utm_content'), step);
      assert.ok(m.text.includes(h), `${step}: the text part has the same link`);
    }
  }
  const w = T.renderTrial('welcome', { firstName: 'Sam' });
  assert.match(w.text, /Greg\nFounder, Oomba Academy/); assert.match(w.text, /15-minute call/); assert.match(w.html, /mailto:Greg@oomba\.ai/);
  assert.match(T.renderTrial('class', {}).text, /^Hi there,\n/, 'no first name: a plain greeting');
  assert.match(T.renderTrial('class', {}).text, /It's often the moment the room lights up\./);
  assert.doesNotMatch(T.renderTrial('class', {}).text, /most teachers tell us/);
  // Updated for the current app (Nov 2026): no courses (COURSES is off), no /learn or /build CTA.
  assert.doesNotMatch(T.renderTrial('ideas', {}).text, /CS Quest|Number Quest|Cyber Defenders|courses|\/learn/);
  assert.doesNotMatch(T.renderTrial('ideas', {}).subject, /teachers are using/, 'no claim about what teachers do');
  assert.match(T.renderTrial('ideas', {}).text, /Reply and we'll find 15 minutes/);
  assert.match(T.renderTrial('ended', {}).text, /15-minute call/);
  assert.match(T.renderTrial('ending', { trialEnd: end }).text, /Your free trial ends on Monday, November 23\./);
  assert.match(T.renderTrial('ending', {}).text, /\nGreg\n/); assert.doesNotMatch(T.renderTrial('ending', {}).text, /Founder/);
  assert.equal(T.copyFor('fr').locale, 'en', 'no French copy yet: English');
  // No em dashes, no prices, no Homeroom, in any email with every feature on or off.
  const ALL = { hasClass: true, classroom: true, tools: true, chat: true };
  for (const step of T.TRIAL_STEPS) for (const features of [{}, ALL]) {
    const m = T.renderTrial(step, { firstName: 'Sam', trialEnd: end, features });
    for (const part of [m.subject, m.preview, m.text]) {
      assert.doesNotMatch(part, /\u2014/, `${step}: no em dash`); assert.doesNotMatch(part, /\$\s?\d/, `${step}: no price`);
      assert.doesNotMatch(part, /Homeroom|the Hub|notebook|sub link/i, `${step}: the Hub only for a teacher who can open it (the hub feature)`);
    }
  }
  // The feature switches: a line about a feature is there only when it is on.
  const wl = f => T.renderTrial('welcome', { features: f }).text;
  assert.match(wl({}), /Make a class:/); assert.doesNotMatch(wl({}), /your class is ready/);
  assert.match(wl({ hasClass: true }), /Bring your students in:\*{0}.*your class is ready/); assert.doesNotMatch(wl({ hasClass: true }), /Make a class:/);
  assert.doesNotMatch(wl({}), /Google Classroom/); assert.match(wl({ classroom: true }), /Using Google Classroom\? Connect it from your class page/);
  assert.doesNotMatch(wl({}), /Teaching tools|Manipulatives|manipulative/); assert.match(wl({ tools: true }), /The Manipulatives and Figures are free for every teacher, under Teaching tools in your top bar/); assert.doesNotMatch(wl({ tools: true }), /Manipulatives and Figures are available with the Teacher plan/);
  assert.match(wl({ tools: true }), /Try a manipulative: .*18 tools, each with a how-to video, and 300 K-8 tasks\./);
  assert.match(wl({ tools: true, hub: true }), /Open one in the Hub and tap Start with my class to put it on every desk/); assert.doesNotMatch(wl({ tools: true }), /Start with my class/);
  // Teachers say activities (30 Nov 2026): no "lesson" for an activity in any email, with every feature on or off.
  for (const step of T.TRIAL_STEPS) for (const f of [{}, { ...ALL, hub: true }]) { const m = T.renderTrial(step, { trialEnd: end, features: f }); assert.doesNotMatch(`${m.preview}\n${m.text}`, /\b[Ll]essons?\b(?! plan)|Classroom Dashboard|Class dashboard/, `${step}: activity, not lesson; the Class screen by its name`); }
  // Live activities start in the Hub for a teacher who has it (docs/decisions.md "Live games start in the Hub").
  assert.match(T.renderTrial('class', { features: { hub: true } }).text, /start a live activity from your class's Hub tomorrow/); assert.match(T.renderTrial('class', {}).text, /host a live activity tomorrow/);
  assert.match(T.renderTrial('ideas', { features: { ...ALL, hub: true } }).text, /Hands-on math: open a manipulative in your class's Hub and tap Start with my class/);
  assert.match(wl({}), /Build an activity from what you teach:/); assert.match(wl({}), /\/teach\/make\?utm_/, 'the welcome CTA is Turn a lesson into a game');
  // Welcome refresh (Nov 2026): what to do first, in order; the Hub and Ask Oomba only for a teacher who has them.
  assert.doesNotMatch(wl({}), /Ask Oomba/); assert.match(wl({ chat: true }), /Ask Oomba: tell it what you're teaching/);
  const hub = wl({ hasClass: true, tools: true, chat: true, hub: true });
  assert.match(hub, /1\. Bring your students in:[\s\S]*2\. Open the Hub: your shared class board[\s\S]*3\. Try a manipulative:[\s\S]*4\. Ask Oomba:/);
  assert.doesNotMatch(hub, /Build an activity from what you teach|\/teach\/make/); assert.match(hub, /Open my classes: https:\/\/oomba\.ai\/teach\?utm_/);
  assert.match(wl({}), /the Class screen, free/); assert.doesNotMatch(hub, /\u2014|\$\s?\d/);
  const id = f => T.renderTrial('ideas', { features: f }).text;
  assert.match(id({}), /Review day:/); assert.doesNotMatch(id({}), /Manipulatives|Ask Oomba/); assert.match(id({}), /Make Monday's warm-up: .*\/teach\/make\?/);
  assert.match(id(ALL), /Hands-on math:/); assert.doesNotMatch(id(ALL), /Review day:/); assert.match(id(ALL), /Ask Oomba, the chat/);
  assert.match(id(ALL), /Try the Manipulatives: .*\/manipulatives\?/); assert.match(id({}), /Story time:/);
  const en = f => T.renderTrial('ending', { trialEnd: end, features: f }).text;
  // The Manipulatives and Figures are free for every teacher (29 Nov): never a Teacher plan extra.
  assert.match(en(ALL), /extras \(the Oomba chat and more Builder messages/); assert.match(en(ALL), /The Manipulatives and Figures stay free for every teacher/);
  assert.match(en({ tools: true }), /extras, like more Builder messages/); assert.doesNotMatch(en(ALL), /extras \(the Manipulatives/);
  assert.match(en({}), /extras, like more Builder messages/); assert.doesNotMatch(en({}), /Manipulatives/);
  for (const f of [{}, ALL]) {
    assert.match(en(f), /stay either way/, 'classes, games and progress are kept with or without the plan');
    assert.match(en(f), /one yearly price for unlimited students/); assert.match(en(f), /invoice or purchase order/);
    assert.match(en(f), /Keep the Teacher plan: .*\/me\/settings\?.*#teacher-plan/);
  }
  assert.match(T.renderTrial('ended', { features: ALL }).text, /The Manipulatives and Figures stay free for every teacher, and anything you already assigned keeps working for your students/);
  assert.doesNotMatch(T.renderTrial('ended', {}).text, /Manipulatives/);
  assert.match(T.renderTrial('ended', {}).text, /Get the Teacher plan: .*\/trial\?/); assert.doesNotMatch(T.renderTrial('ended', {}).text, /Reactivate/);
  // The owner's naming (Nov 2026): a teacher's single game is a "lesson"; no teacher-facing "game" left in the copy.
  for (const step of T.TRIAL_STEPS) assert.doesNotMatch(T.renderTrial(step, { trialEnd: end, features: ALL }).text, /\bgames?\b/i, `${step}: "lesson", not "game"`);
  assert.equal(T.applies({ when: ['tools', 'chat'] }, { tools: true }), false); assert.equal(T.applies({ when: 'tools', unless: 'chat' }, { tools: true }), true);
  assert.equal(T.firstNameOf({ display_name: 'Ms. Owl' }), 'Ms. Owl', 'a title keeps the whole name');
  assert.equal(T.firstNameOf({ display_name: 'Mr' }), '');
  assert.equal(T.firstNameOf({ display_name: 'cool_kid99' }), '', 'not a name: no greeting by name');
  assert.equal(T.firstNameOf({ display_name: 'TeachX' }, 'Ms Rivera'), 'Ms Rivera', 'a teacher\'s school roster name first');
  assert.equal(T.firstNameOf({ display_name: 'María José' }), 'María');
});

test('features: what the copy may promise is read from the app today (a class, Google Classroom, the plan tools, the Oomba chat)', async () => {
  const t = await teacher();
  const keep = { googleClientId: config.googleClientId, googleClientSecret: config.googleClientSecret, googleClassroom: config.googleClassroom, billingPublic: config.billingPublic };
  try {
    Object.assign(config, { googleClientId: '', googleClientSecret: '', googleClassroom: false, billingPublic: false });
    assert.deepEqual(await N.featuresFor(t), { hasClass: false, classroom: false, tools: false, chat: false, hub: false }, 'billing off in tests: no plan tools, no chat, no Hub');
    assert.doesNotMatch((await N.renderFor('welcome', t, null)).text, /Manipulatives|Google Classroom/);
    assert.match((await N.renderFor('welcome', t, null)).text, /Make a class:/);
    assert.equal((await S.createClass(t, school.id, { name: 'Room 9' })).ok, true);
    assert.equal((await N.featuresFor(t)).hasClass, true);
    assert.match((await N.renderFor('welcome', t, null)).text, /your class is ready/);
    Object.assign(config, { googleClientId: 'gid', googleClientSecret: 'gsecret', googleClassroom: true });
    assert.equal((await N.featuresFor(t)).classroom, true);
    assert.match((await N.renderFor('welcome', t, null)).text, /Using Google Classroom\?/);
  } finally { Object.assign(config, keep); }
});

// ---------------------------------------------------------------- sending
test('send: off without a key or with EMAIL_ENABLED=0; a nudge needs the postal address; never Resend while off', async () => {
  const t = await teacher();
  const m = { userId: t.id, template: 'trial_welcome', category: 'nudge', subject: 's', html: '<p>h</p>', text: 't' };
  config.resendApiKey = '';
  assert.equal((await E.send(m)).status, 'off');
  Object.assign(config, ON, { emailEnabled: false });
  assert.equal((await E.send(m)).status, 'off');
  Object.assign(config, ON, { emailPostalAddress: '' });
  assert.deepEqual(await E.send(m), { status: 'off', reason: 'no_postal_address' });
  assert.equal(E.emailStatus().nudges, false); assert.match(E.emailStatus().problems.join(' '), /EMAIL_POSTAL_ADDRESS/);
  // A transactional email doesn't need it.
  assert.equal((await E.send({ ...m, category: 'transactional' })).status, 'sent');
  assert.equal(sent.length, 1);
  // ...and is not a mailing: no one-click unsubscribe headers (a mail client's button would switch the nudges off).
  assert.equal(sent[0].body.headers, undefined);
  Object.assign(config, ON);
  assert.equal((await E.send(m)).status, 'sent');
  assert.equal(sent.length, 2);
});

test('send: the Resend call (bearer key, idempotency key, reply-to, one-click unsubscribe headers); one log row, no body', async () => {
  const t = await teacher();
  const r = await E.send({ userId: t.id, template: 'trial_welcome', category: 'nudge', subject: 'Hello', html: '<p>Secret body</p>', text: 'Secret body', idemKey: 'trial-x-welcome' });
  assert.equal(r.status, 'sent');
  const s = sent.at(-1);
  assert.equal(s.url, 'https://api.resend.com/emails');
  assert.equal(s.headers.Authorization, 'Bearer re_test_key'); assert.equal(s.headers['Idempotency-Key'], 'trial-x-welcome');
  assert.equal(s.body.from, 'Greg at Oomba Academy <greg@oomba.ai>'); assert.equal(s.body.reply_to, 'Greg@oomba.ai');
  assert.deepEqual(s.body.to, [(await E.addressOf(t.id)).email]);
  assert.equal(s.body.headers['List-Unsubscribe'], `<${E.unsubscribeUrl(t.id)}>`);
  assert.equal(s.body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.match(E.unsubscribeUrl(t.id), /^https:\/\/oomba\.example\/email\/unsubscribe\?t=/);
  const log = await qa.get('SELECT * FROM email_log WHERE user_id=? ORDER BY created_at DESC, rowid DESC', t.id);
  assert.equal(log.status, 'sent'); assert.equal(log.template, 'trial_welcome'); assert.equal(log.provider_id, `re_msg_${sent.length}`); assert.equal(log.to_email, (await E.addressOf(t.id)).email);
  assert.doesNotMatch(JSON.stringify(log), /Secret body/);
});

test('send: never to a kid, a guest or a banned account; skipped without an address; a Google address wins over the checkout one', async () => {
  const k = await kid();
  assert.equal(await E.rememberAddress(k.id, 'kid@example.com'), false, 'a kid\'s address is never kept');
  await qa.run("INSERT INTO email_prefs(user_id, email, email_source, updated_at) VALUES (?,?,?,?)", k.id, 'kid@example.com', 'checkout', Date.now());   // even if one got in
  const m = { template: 'trial_welcome', category: 'nudge', subject: 's', html: 'h', text: 't' };
  assert.deepEqual(await E.send({ ...m, userId: k.id }), { status: 'skipped', reason: 'not_adult' });
  assert.deepEqual(await E.send({ ...m, userId: k.id, category: 'transactional' }), { status: 'skipped', reason: 'not_adult' });
  const g = await auth.createGuest();
  assert.equal((await E.send({ ...m, userId: g.id })).reason, 'not_adult');
  const b = await teacher(); await qa.run('UPDATE users SET banned=1 WHERE id=?', b.id);
  assert.equal((await E.send({ ...m, userId: b.id })).reason, 'not_adult');
  assert.equal(sent.length, 0);
  const none = await teacher({ email: false });
  assert.deepEqual(await E.send({ ...m, userId: none.id }), { status: 'skipped', reason: 'no_address' });
  assert.equal((await qa.get("SELECT error FROM email_log WHERE user_id=? ORDER BY rowid DESC", none.id)).error, 'no_address');
  const t = await teacher();
  await qa.run('INSERT INTO google_identities(sub, user_id, email, hd, created_at) VALUES (?,?,?,?,?)', `sub-${fresh()}`, t.id, 'verified@school.example', 'school.example', Date.now());
  assert.deepEqual(await E.addressOf(t.id), { email: 'verified@school.example', source: 'google' });
  // A grown-up account counts as a grown-up.
  const gu = await auth.createUser({ username: `Mum${fresh()}`, password: PW, accountType: 'grownup' });
  assert.equal(await E.adultRecipient(gu), true); assert.equal(await E.adultRecipient(k), false);
});

test('send: retried with backoff on 5xx and 429 (same idempotency key), not on a 4xx; failures are logged', async () => {
  const t = await teacher();
  const m = { userId: t.id, template: 'trial_ideas', category: 'nudge', subject: 's', html: 'h', text: 't', idemKey: `k-${fresh()}` };
  replies = [500, 429];
  assert.equal((await E.send(m)).status, 'sent');
  assert.equal(sent.length, 3); assert.equal(new Set(sent.map(s => s.headers['Idempotency-Key'])).size, 1);
  assert.equal((await qa.get("SELECT attempts FROM email_log WHERE user_id=? AND status='sent'", t.id)).attempts, 3);
  sent.length = 0; replies = [500, 500, 500];
  const f = await E.send({ ...m, idemKey: `k-${fresh()}` });
  assert.equal(f.status, 'failed'); assert.equal(sent.length, 3);
  sent.length = 0; replies = [422];
  assert.equal((await E.send({ ...m, idemKey: `k-${fresh()}` })).status, 'failed'); assert.equal(sent.length, 1, 'a 4xx is not retried');
  assert.match((await qa.get("SELECT error FROM email_log WHERE user_id=? AND status='failed' ORDER BY rowid DESC", t.id)).error, /HTTP 422 validation_error/);
});

// ---------------------------------------------------------------- unsubscribe
test('unsubscribe: a signed link; GET only asks; POST (the button or the mail app\'s one-click) turns nudges off; receipts still go; subscribe again', async () => {
  const t = await teacher();
  const tok = E.unsubToken(t.id);
  assert.equal(E.readUnsubToken(tok), t.id);
  assert.equal(E.readUnsubToken(`${t.id}.${'x'.repeat(32)}`), null, 'a forged signature');
  assert.equal(E.readUnsubToken(tok.replace(t.id, (await kid()).id)), null, 'another account with this signature');
  assert.equal((await call(null, '/email/unsubscribe?t=nope.nope')).status, 400);
  const page = await call(null, `/email/unsubscribe?t=${encodeURIComponent(tok)}`);
  assert.equal(page.status, 200); assert.match(page.text, /Unsubscribe from Oomba Academy emails\?/);
  assert.equal(await E.nudgesOff(t.id), false, 'a GET (a mail scanner) changes nothing');
  // RFC 8058 one-click: a POST from the mail provider's servers, form body, no cookie, no Origin.
  const one = await call(null, `/email/unsubscribe?t=${encodeURIComponent(tok)}`, { method: 'POST', body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(one.status, 200); assert.match(one.text, /You're unsubscribed/);
  assert.equal(await E.nudgesOff(t.id), true);
  assert.equal((await call(null, '/email/unsubscribe?t=bad', { method: 'POST', body: '' })).status, 400);
  // Nudges stop; a transactional email still goes.
  const m = { userId: t.id, template: 'trial_class', subject: 's', html: 'h', text: 't' };
  assert.deepEqual(await E.send({ ...m, category: 'nudge' }), { status: 'skipped', reason: 'unsubscribed' });
  assert.equal((await E.send({ ...m, category: 'transactional' })).status, 'sent');
  // The sequence skips them too.
  await N.onTrialStarted({ userId: t.id, trialStart: Date.now(), trialEnd: Date.now() + 14 * DAY });
  await N.runDue(Date.now() + 60e3);
  assert.equal((await row(t.id, 'welcome')).status, 'skipped'); assert.equal((await row(t.id, 'welcome')).reason, 'unsubscribed');
  // Subscribe again (the page's button).
  const again = await call(null, `/email/unsubscribe?t=${encodeURIComponent(tok)}&again=1`, { method: 'POST', body: '' });
  assert.match(again.text, /You(&#39;|')re subscribed again/); assert.equal(await E.nudgesOff(t.id), false);
  assert.ok(await qa.get("SELECT 1 FROM audit_log WHERE action='email.unsubscribe' AND target=?", t.id));
});

// ---------------------------------------------------------------- the sequence
test('sequence: welcome at once, class on day 2, ideas on day 5, ending 3 days before the end; each once, even when the job runs again', async () => {
  const t = await teacher();
  const start = Date.now(), end = start + 14 * DAY;
  assert.deepEqual(await N.onTrialStarted({ userId: t.id, trialStart: start, trialEnd: end }), { ok: true });
  assert.deepEqual(await N.onTrialStarted({ userId: t.id, trialStart: start, trialEnd: end }), { ok: true, reason: 'already' }, 'a redelivered webhook');
  assert.equal((await row(t.id, 'class')).due_at, start + 2 * DAY); assert.equal((await row(t.id, 'ideas')).due_at, start + 5 * DAY);
  assert.equal((await row(t.id, 'ending')).due_at, end - 3 * DAY + 2 * H); assert.equal(await row(t.id, 'ended'), undefined);
  await N.runDue(start + 1000); await N.runDue(start + 2000);
  assert.deepEqual(await templatesTo(t.id), ['trial_welcome']);
  assert.equal(sent.at(-1).headers['Idempotency-Key'], `trial-${t.id}-welcome`);
  assert.match(sent.at(-1).body.text, /^Hi Sam,/); assert.match(sent.at(-1).body.html, /123 Main St, Springfield/);
  await N.runDue(start + DAY);
  assert.equal((await templatesTo(t.id)).length, 1);
  await N.runDue(start + 2 * DAY + 60e3); await N.runDue(start + 2 * DAY + 120e3);
  await N.runDue(start + 5 * DAY + 60e3);
  await N.runDue(end - 3 * DAY + 3 * H);
  assert.deepEqual(await templatesTo(t.id), ['trial_welcome', 'trial_class', 'trial_ideas', 'trial_ending']);
  assert.match(sent.at(-1).body.text, /Your free trial ends on /);
  // The trial runs out without converting: nothing more until the billing side says it ended.
  await N.runDue(end + H);
  assert.equal((await templatesTo(t.id)).length, 4);
});

test('sequence: day 2 is skipped for a teacher who already has a class', async () => {
  const t = await teacher();
  await S.createClass(t, school.id, { name: 'Room 4' });
  assert.equal(await N.hasClass(t.id), true);
  const start = Date.now();
  await N.onTrialStarted({ userId: t.id, trialStart: start, trialEnd: start + 14 * DAY });
  await N.runDue(start + 1000);
  await N.runDue(start + 2 * DAY + 60e3);
  assert.equal((await row(t.id, 'class')).status, 'skipped'); assert.equal((await row(t.id, 'class')).reason, 'has_class');
  assert.deepEqual(await templatesTo(t.id), ['trial_welcome']);
});

test('conversion stops the sequence and sends the thank-you once', async () => {
  const t = await teacher();
  const start = Date.now();
  await N.onTrialStarted({ userId: t.id, trialStart: start, trialEnd: start + 14 * DAY });
  await N.runDue(start + 1000);
  assert.deepEqual(await N.onTrialConverted(t.id), { ok: true });
  assert.deepEqual(await N.onTrialConverted(t.id), { ok: true, reason: 'already' });
  assert.equal((await N.onTrialEnded(t.id)).reason, 'converted', 'a converted trial never gets "your trial has ended"');
  for (const st of ['class', 'ideas', 'ending']) assert.equal((await row(t.id, st)).status, 'canceled');
  await N.runDue(Date.now() + 1000);
  await N.runDue(start + 13 * DAY);
  assert.deepEqual(await templatesTo(t.id), ['trial_welcome', 'trial_thanks']);
  assert.equal(sent.at(-1).body.subject, "You're all set!");
  assert.equal((await qa.get("SELECT category FROM email_log WHERE user_id=? AND template='trial_thanks'", t.id)).category, 'transactional');
});

test('a trial that ends without a card gets #5; the rest is canceled', async () => {
  const t = await teacher();
  const start = Date.now() - 14 * DAY;
  await N.onTrialStarted({ userId: t.id, trialStart: start, trialEnd: Date.now() });
  await qa.run("UPDATE trial_nudges SET status='sent' WHERE user_id=?", t.id);   // as if the first four went
  assert.deepEqual(await N.onTrialEnded(t.id), { ok: true });
  assert.equal((await N.onTrialEnded(t.id)).reason, 'ended');
  await N.runDue(Date.now() + 1000); await N.runDue(Date.now() + 2000);
  assert.deepEqual(await templatesTo(t.id), ['trial_ended']);
  assert.match(sent.at(-1).body.text, /Nothing was charged\. Your classes and activities are saved/);
  assert.equal((await N.onTrialConverted(t.id)).ok, true, 'paying later still says thank you');
});

test('restarts: a row claimed by a run that died is sent again with the same key (Resend drops the copy); after a day it is not risked', async () => {
  const t = await teacher();
  const start = Date.now();
  await N.onTrialStarted({ userId: t.id, trialStart: start, trialEnd: start + 14 * DAY });
  // The server stopped mid-send: claimed, never marked.
  await qa.run("UPDATE trial_nudges SET status='sending', claimed_at=?, attempts=1 WHERE user_id=? AND step='welcome'", start, t.id);
  await N.runDue(start + 5 * 60e3);
  assert.equal((await templatesTo(t.id)).length, 0, 'not while it may still be in flight');
  await N.runDue(start + 11 * 60e3);
  assert.deepEqual(await templatesTo(t.id), ['trial_welcome']); assert.equal(sent.at(-1).headers['Idempotency-Key'], `trial-${t.id}-welcome`);
  // Claimed more than a day ago: marked failed, never sent (Resend no longer remembers the key).
  await qa.run("UPDATE trial_nudges SET status='sending', claimed_at=?, due_at=? WHERE user_id=? AND step='class'", start + 2 * DAY, start + 2 * DAY, t.id);
  sent.length = 0;
  await N.runDue(start + 3 * DAY + H);
  assert.equal((await row(t.id, 'class')).status, 'failed'); assert.equal((await row(t.id, 'class')).reason, 'unconfirmed'); assert.equal(sent.length, 0);
});

test('late catch-up: after downtime an email still goes within its allowance, never later (24 hours for the date-sensitive ones)', async () => {
  const t = await teacher();
  const start = Date.now();
  await N.onTrialStarted({ userId: t.id, trialStart: start, trialEnd: start + 14 * DAY });
  // Down for 30 hours: the welcome (allowed 48h) still goes.
  await N.runDue(start + 30 * H);
  assert.deepEqual(await templatesTo(t.id), ['trial_welcome']);
  // Down over day 2 until 25 hours after it: "try a live game tomorrow" is skipped.
  await N.runDue(start + 2 * DAY + 25 * H);
  assert.equal((await row(t.id, 'class')).status, 'skipped'); assert.equal((await row(t.id, 'class')).reason, 'too_late');
  // "Ends in 3 days" more than 24 hours late: skipped.
  await N.runDue(start + 5 * DAY + H);
  await N.runDue(start + 11 * DAY + 2 * H + 25 * H);
  assert.equal((await row(t.id, 'ending')).reason, 'too_late');
  assert.deepEqual(await templatesTo(t.id), ['trial_welcome', 'trial_ideas']);
  // "Your trial has ended" more than a day after the end: skipped.
  await N.onTrialEnded(t.id);
  await N.runDue(Date.now() + 25 * H);
  assert.equal((await row(t.id, 'ended')).reason, 'too_late');
});

test('nothing goes while the admin switch is off, EMAIL_ENABLED is 0 or the postal address is empty; due rows wait', async () => {
  const t = await teacher();
  const start = Date.now();
  await N.onTrialStarted({ userId: t.id, trialStart: start, trialEnd: start + 14 * DAY });
  await N.setSwitch(admin, false);
  await N.runDue(start + 1000);
  config.emailEnabled = false; await N.setSwitch(admin, true);
  await N.runDue(start + 2000);
  Object.assign(config, ON, { emailPostalAddress: '' });
  assert.equal((await N.runDue(start + 3000)).waiting, 1);
  assert.equal(sent.length, 0); assert.equal((await row(t.id, 'welcome')).status, 'pending');
  Object.assign(config, ON);
  await N.runDue(start + 4000);
  assert.deepEqual(await templatesTo(t.id), ['trial_welcome']);
});

test('the sequence never starts for a kid account, and skips a teacher with no address', async () => {
  const k = await kid();
  assert.deepEqual(await N.onTrialStarted({ userId: k.id, trialEnd: Date.now() + 14 * DAY }), { ok: false, reason: 'not_adult' });
  assert.equal((await qa.get('SELECT COUNT(*) n FROM trial_nudges WHERE user_id=?', k.id)).n, 0);
  const t = await teacher({ email: false });
  await N.onTrialStarted({ userId: t.id, trialEnd: Date.now() + 14 * DAY, email: 'given@school.example' });
  assert.equal((await E.addressOf(t.id)).email, 'given@school.example', 'the checkout address is kept for the trial emails');
  const t2 = await teacher({ email: false });
  await N.onTrialStarted({ userId: t2.id, trialEnd: Date.now() + 14 * DAY });
  await N.runDue(Date.now() + 1000);
  assert.equal((await row(t2.id, 'welcome')).status, 'skipped'); assert.equal((await row(t2.id, 'welcome')).reason, 'no_address');
  // Stripe's seconds work too.
  const t3 = await teacher();
  await N.onTrialStarted({ userId: t3.id, trialStart: Math.floor(Date.now() / 1000), trialEnd: Math.floor(Date.now() / 1000) + 14 * 86400 });
  assert.ok((await row(t3.id, 'ending')).due_at > Date.now() + 10 * DAY);
});

// ---------------------------------------------------------------- admin
test('/admin/emails: admin only; previews, the text part, the switch, a test send to the admin\'s own address, the log and the CAN-SPAM warning', async () => {
  const t = await teacher(); const k = await kid();
  const gu = await auth.createUser({ username: `Mum${fresh()}`, password: PW, accountType: 'grownup' });
  for (const u of [t, k, gu, await auth.createGuest()]) {
    const c = await cookieFor(u.id);
    assert.equal((await call(c, '/admin/emails')).status, 404);
    assert.equal((await call(c, '/admin/emails/preview/welcome')).status, 404);
    assert.equal((await call(c, '/api/admin/emails/test', { method: 'POST', body: { step: 'welcome' } })).status, 404);
    assert.equal((await call(c, '/api/admin/emails/nudges', { method: 'POST', body: { on: '0' } })).status, 404);
  }
  assert.equal((await call(null, '/admin/emails')).status, 404);
  assert.equal(sent.length, 0); assert.equal(await N.switchOn(), true);
  const a = await cookieFor(admin.id);
  config.contactEmail = 'greg@oomba.example';
  let p = await call(a, '/admin/emails');
  assert.equal(p.status, 200); assert.match(p.text, /Trial email sequence/); assert.doesNotMatch(p.text, /re_test_key/);
  assert.doesNotMatch(p.text, /id="email-warning"/);
  for (const st of T.TRIAL_STEPS) {
    const v = await call(a, `/admin/emails/preview/${st}`);
    assert.equal(v.status, 200); assert.match(v.type, /html/); assert.match(v.text, /Hi Alex,/);
    const tx = await call(a, `/admin/emails/preview/${st}?format=text`);
    assert.match(tx.type, /text\/plain/); assert.match(tx.text, /^Subject: /);
  }
  assert.equal((await call(a, '/admin/emails/preview/nope')).status, 404);
  const r = await call(a, '/api/admin/emails/test', { method: 'POST', body: { step: 'ending' } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(sent.at(-1).body.to, ['greg@oomba.example']); assert.match(sent.at(-1).body.subject, /^\[Test\] Your trial ends in 3 days/);
  assert.equal((await call(a, '/api/admin/emails/nudges', { method: 'POST', body: { on: '0' } })).status, 200);
  assert.equal(await N.switchOn(), false);
  config.emailPostalAddress = '';
  p = await call(a, '/admin/emails');
  assert.match(p.text, /id="email-warning"/); assert.match(p.text, /EMAIL_POSTAL_ADDRESS is not set/); assert.match(p.text, /switched off/);
  assert.match(p.text, /trial_ending/, 'the log lists the test send');
  // /admin/billing shows the same warning.
  assert.match((await call(a, '/admin/billing')).text, /id="email-warning"/);
  config.resendApiKey = '';
  assert.equal((await call(a, '/api/admin/emails/test', { method: 'POST', body: { step: 'welcome' } })).status, 409);
});
