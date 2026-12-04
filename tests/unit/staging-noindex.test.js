// A staging copy is never indexed (STAGING=1, docs/smoke-test.md): every response says X-Robots-Tag: noindex, nofollow
// (pages, files, APIs, errors, /health, robots.txt itself) and robots.txt disallows everything. Without STAGING the site
// is unchanged (tests/unit/seo.test.js).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.STAGING = '1';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const { config } = await import('../../server/config.js');

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => resetLimits());
const get = async (path, opts = {}) => { const r = await fetch(base + path, { redirect: 'manual', ...opts }); return { status: r.status, headers: r.headers, text: await r.text() }; };

test('STAGING=1 is read into config.staging', () => assert.equal(config.staging, true));

test('robots.txt disallows everything and names no sitemap', async () => {
  const r = await get('/robots.txt');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/plain/);
  assert.equal(r.text, 'User-agent: *\nDisallow: /\n');
  assert.doesNotMatch(r.text, /Allow: \/|Sitemap:/);
  assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
});

test('every response carries X-Robots-Tag: noindex, nofollow', async () => {
  for (const [path, opts] of [
    ['/', {}], ['/teachers', {}], ['/parents', {}], ['/learn', {}], ['/g/sudoku', {}], ['/sitemap.xml', {}],
    ['/health', {}], ['/css/app.css', {}], ['/no-such-page-here', {}], ['/api/me', {}], ['/login', {}],
    ['/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }],
  ]) {
    const r = await get(path, opts);
    assert.ok(r.status > 0, path);
    assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow', `${path} (${r.status})`);
  }
});
