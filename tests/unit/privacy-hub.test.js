// The Hub on /privacy (info.privacy.hub, routes/info.js): always shown, in English and translated, with no drafting
// notes left in it; and the published lines it corrected elsewhere (aides and subs see real names, the parents' view
// shows class work and class notebook pages, the AI sees the teacher's request with placeholders).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const i18n = await import('../../server/i18n/index.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => resetLimits());
const get = async (path, headers = {}) => { const r = await fetch(base + path, { headers, redirect: 'manual' }); return { status: r.status, text: await r.text() }; };
const decode = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const hubOf = s => (/<section class="panel" id="hub">[\s\S]*?<\/section>/.exec(s) || [''])[0];
const en = i18n.dictionary('en');
const HUB = Object.keys(en).filter(k => k.startsWith('info.privacy.hub.'));
const LANGS = i18n.CODES.filter(c => c !== 'en' && c !== 'en-GB');
function paid(on) { config.stripeApiKey = on ? 'rk_test_fake' : ''; config.stripeWebhookSecret = on ? 'whsec_fake_hub' : ''; config.billingPublic = on; }
test.afterEach(() => paid(false));

test('/privacy shows The Hub in English, for every reader, after the teaching companion', async () => {
  for (const path of ['/privacy', '/privacy?for=grownups']) {
    const page = decode((await get(path)).text), sec = hubOf(page);
    assert.ok(sec, `${path}: the Hub section`);
    assert.match(sec, /<h2>The Hub<\/h2>/);
    assert.ok(page.indexOf('id="companion"') < page.indexOf('id="hub"') && page.indexOf('id="hub"') < page.indexOf('id="storybook"'), `${path}: order`);
    for (const k of HUB.filter(k => !/\.(h|paid14)$/.test(k))) assert.ok(sec.includes(en[k]), `${path}: ${k}`);
    assert.ok(!sec.includes(en['info.privacy.hub.paid14']), 'the parents\' view wording waits for paid plans');
    assert.doesNotMatch(sec, /lang="en"/, 'English is the page\'s own language');
  }
  // The owner's sentences, word for word.
  const sec = decode(hubOf((await get('/privacy')).text));
  assert.ok(sec.includes("<b>Oomba's platform administrators</b> can open any class's Hub that isn't archived when needed for support or safety"));
  assert.ok(sec.includes('They cannot read student notebooks, unless they are also a teacher of that class.'));
  // The rules as the Hub fixes (#735) made them: aides of the class's own school for a year, a class's tab only, screens
  // only in the room or by choice, and the retention that archiving keeps.
  for (const s of ['aide who leaves the school loses access at once', 'Aide access ends 1 year after joining', 'Never grades or results, planning with Oomba or notebooks',
    'can read only that class\'s tab, read only, and only while the student is in the class', 'Only the class\'s teachers can ask, not aides', 'never watched and never asked',
    "We don't use a network or IP address", "can't be deleted by its teacher, only archived", 'Needs a look marks are cleared after 30 days']) assert.ok(sec.includes(s), s);
  assert.ok(sec.includes('It identifies accounts by an internal number, never by name, and never records what a notebook says.'));
  // The Hub is free for every teacher (30 Nov): the section says so and applies the same way to every teacher's Hub;
  // it never says the Hub needs the Teacher plan, in any language.
  assert.ok(sec.includes('Every teacher has it, with or without the Teacher plan, and this section applies the same way to every teacher\'s Hub.'));
  assert.doesNotMatch(sec, /a teacher with the Teacher plan/);
  paid(true);
  const p = decode(hubOf((await get('/privacy')).text));
  assert.ok(p.includes(en['info.privacy.hub.paid14']) && !p.includes(en['info.privacy.hub.p14']), 'paid: the parents\' view');
});

test('/privacy shows The Hub in German, written in German', async () => {
  const t = i18n.tFor('de');
  const sec = decode(hubOf((await get('/privacy', { cookie: 'lang=de' })).text));
  assert.match(sec, /<h2>Der Hub<\/h2>/);
  assert.doesNotMatch(sec, /lang="en"/, 'nothing in the section falls back to English');
  for (const k of ['info.privacy.hub.p4', 'info.privacy.hub.li16', 'info.privacy.hub.p12']) assert.ok(sec.includes(t(k)), k);
});

test('the Hub text is published text: every language has all of it, with no drafting marks, brackets or em dashes', () => {
  for (const code of ['en', ...LANGS]) {
    const t = i18n.tFor(code);
    for (const k of HUB) {
      if (code !== 'en') assert.ok(t.own(k), `${code} ${k}`);
      const v = t(k);
      assert.doesNotMatch(v, /\u2014|TODO|\bOwner\b|lawyer|\?/, `${code} ${k}`);
      assert.doesNotMatch(v.replace(/\[student 1\]/g, ''), /[[\]]/, `${code} ${k}: no brackets but the placeholder`);
    }
    assert.ok(t('info.privacy.hub.p10').includes('[student 1]'), `${code}: the placeholder the AI sees`);
    assert.ok(t('info.privacy.hub.p9').includes('Student A'), `${code}: Needs a look's placeholder`);
  }
});

test('the lines the Hub made untrue are corrected in all 13 languages', () => {
  for (const code of i18n.CODES) {
    const t = i18n.tFor(code);
    assert.ok(t('info.privacy.companion.p2').includes('[student 1]'), `${code}: the AI sees the teacher's request with a placeholder`);
    for (const k of ['compliance.glance.li4', 'compliance.ferpa.li2', 'info.parents.stored.p2', 'info.parents.stored.paid3', 'info.privacy.companion.p2']) {
      if (code !== 'en' && code !== 'en-GB') assert.ok(t.own(k), `${code} ${k}`);
      assert.doesNotMatch(t(k), /\u2014/, `${code} ${k}`);
    }
  }
  assert.match(en['compliance.glance.li4'], /including the class’s aides/);
  assert.match(en['compliance.ferpa.li2'], /substitute teacher .* first names only/);
  assert.match(en['info.parents.stored.p2'], /including the class's aides.*first name only/);
  assert.match(en['info.parents.stored.paid3'], /class work in the Hub.*notebook pages in that class's tab/);
  assert.doesNotMatch(en['info.parents.stored.paid3'], /sees only that student's family extra messages/);
});
