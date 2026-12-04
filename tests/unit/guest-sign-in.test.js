// Guests see Sign in, not a guest name (docs/decisions.md "Guests see Sign in, not a guest name"): a guest's header is a
// signed-out one (Sign in, never the made-up "Guest Falcon" or its animal); a signed-in person's header is unchanged; the
// guest's own pages say "guest on this device" instead of the made-up name; an activity is told "Guest"; saves still work.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { qa } = await import('../../server/db.js');
const auth = await import('../../server/auth.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const { deicon } = await import('../support/deicon.js');

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => resetLimits());

const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
async function get(u, path, { lang } = {}) {
  const cookie = [u ? await cookieFor(u.id) : '', lang ? `lang=${lang}` : ''].filter(Boolean).join('; ');
  const r = await fetch(base + path, { headers: cookie ? { cookie } : {}, redirect: 'manual' });
  return { status: r.status, text: deicon(await r.text()), location: r.headers.get('location') };
}
const topbar = s => (/<header class="topbar[^"]*">[\s\S]*?<\/header>/.exec(s) || [''])[0];
const tabbar = s => (/<nav class="tabbar"[\s\S]*?<\/nav>/.exec(s) || [''])[0];
const signInBtn = s => (/<a class="me-btn" href="([^"]+)" data-signin[^>]*>[\s\S]*?<\/a>/.exec(topbar(s)) || [])[0] || '';

test('a guest\'s header: Sign in, no guest name, no animal, no account menu; the same as signed out', async () => {
  const guest = await auth.createGuest();
  assert.match(guest.display_name, /^Guest /, 'guests still get a made-up name (it stays on their row)');
  for (const p of ['/', '/learn', '/read', '/parents']) {
    const page = await get(guest, p);
    assert.equal(page.status, 200, p);
    const bar = topbar(page.text);
    const btn = signInBtn(page.text);
    assert.ok(btn, `${p}: the Sign in button`);
    assert.match(btn, /href="\/login"/, p);
    assert.match(btn, /<span class="name">Sign in<\/span>/, p);
    assert.match(btn, /aria-label="Sign in"/, p);
    assert.ok(!bar.includes(guest.display_name), `${p}: no "${guest.display_name}" in the header`);
    assert.ok(!bar.includes(guest.avatar), `${p}: not the guest's animal`);
    assert.doesNotMatch(bar, /data-acctpick|Me: /, `${p}: no account menu`);
    // the same button a signed-out visitor gets
    assert.equal(btn, signInBtn((await get(null, p)).text), `${p}: the same as signed out`);
    // phones: the tab bar's last tab is Sign in, and nowhere the guest's name
    assert.match(tabbar(page.text), /href="\/login"[^>]*><span class="emo"[^>]*>[\s\S]*?<\/span><span class="tab-t">Sign in<\/span><\/a>\s*<\/nav>/, p);
    assert.ok(!page.text.includes(guest.display_name), `${p}: the guest's name nowhere on the page`);
  }
  // translated: the language's own Sign in
  const de = await get(guest, '/learn', { lang: 'de' });
  assert.match(signInBtn(de.text), /<span class="name">Anmelden<\/span>/);
});

test('a signed-in kid keeps their avatar on the Me tab, no Sign in button', async () => {
  // (Me is a tab with their avatar for kids and students: docs/decisions.md "Students: Home, Study tools, Me (30 Nov)")
  const kid = await auth.createUser({ username: 'SignInKid', password: 'rainbow-77', avatar: '🦊' });
  const bar = topbar((await get(kid, '/learn')).text);
  assert.match(bar, /<a class="navlink" href="\/me" ><span class="emo"><span class="avatar"[^>]*>🦊<\/span><\/span>Me(?:<span class="badge"[^<]*<\/span>)?<\/a>/);
  assert.doesNotMatch(bar, /data-signin/);
  assert.match(tabbar((await get(kid, '/learn')).text), /href="\/me"/);
});

test('a guest\'s own pages: "Guest on this device" on Me, the sign-in and sign-up notes, never the made-up name', async () => {
  const guest = await auth.createGuest();
  const me = await get(guest, '/me');
  assert.equal(me.status, 200, 'Me works for a guest');
  assert.match(me.text, /<h1 style="margin:0">Guest on this device<\/h1>/);
  assert.ok(!me.text.includes(guest.display_name), 'no made-up name on Me');
  assert.ok(!me.text.includes(`@${guest.username}`), 'no made-up @name on Me');
  assert.match(me.text, /Make a free account/, 'the keep-your-progress note stays');
  assert.doesNotMatch(tabbar(me.text), /aria-current/, 'Sign in is not current on a guest\'s Me page');
  assert.doesNotMatch(signInBtn(me.text), /aria-current/, 'nor the top bar\'s Sign in');

  const login = await get(guest, '/login');
  assert.match(login.text, /<p class="notice guest-note">You are playing as a guest on this device\. <a href="\/signup"><b>Make a free account<\/b><\/a> to keep your progress\.<\/p>/);
  assert.ok(!login.text.includes(guest.display_name));
  assert.doesNotMatch((await get(null, '/login')).text, /guest-note/, 'signed out: no guest note');

  const signup = await get(guest, '/signup/kid');
  assert.match(signup.text, /You are playing as a guest on this device\. Everything you saved comes with you\./);
  assert.ok(!signup.text.includes(guest.display_name));

  const fr = await get(guest, '/login', { lang: 'fr' });
  assert.match(fr.text, /Tu joues en tant qu'invité sur cet appareil/);
});

test('an activity is told "Guest" for a guest (never the made-up name); a kid keeps their name; saves still work', async () => {
  const g = await qa.get("SELECT slug FROM games WHERE source='seed' AND category='arcade' AND status='published' AND visibility='public' AND course_only=0 ORDER BY slug LIMIT 1");
  assert.ok(g, 'a published game to play');
  const frameInit = async u => {
    const play = await get(u, `/play/${g.slug}`);
    assert.equal(play.status, 200);
    const src = /data-src="([^"]+)"/.exec(play.text)[1].replace(/&amp;/g, '&');
    return (await get(u, src)).text;
  };
  const guest = await auth.createGuest();
  const gf = await frameInit(guest);
  assert.match(gf, /"displayName":"Guest"/);
  assert.match(gf, /"isGuest":true/);
  assert.match(gf, /"canSave":true/, 'a guest\'s progress still saves');
  assert.ok(!gf.includes(guest.display_name));
  const kid = await auth.createUser({ username: 'FrameKid', password: 'rainbow-77' });
  assert.match(await frameInit(kid), /"displayName":"FrameKid"/);
});
