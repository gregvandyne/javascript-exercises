// scripts/deploy-under-load.js (docs/plans/zero-downtime-deploys.md section 5.4): the production refusal, the
// options, the Render API client (over a fake fetch: no real service is ever called here) and the pass/fail verdict.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, looksProduction, renderClient, waitDeploy, evaluate, main } from '../../scripts/deploy-under-load.js';

test('production is refused unless --i-mean-production; only a plainly staging service passes', async () => {
  assert.equal(looksProduction({ serviceName: 'magic-cup', baseUrl: 'https://oomba.ai', deploys: 3 }), true);
  assert.equal(looksProduction({ serviceName: 'oomba-staging', baseUrl: 'https://magic-cup.onrender.com', deploys: 3 }), true);
  assert.equal(looksProduction({ serviceName: 'oomba-staging', baseUrl: 'https://oomba-staging.onrender.com', deploys: 3 }), false);
  assert.equal(looksProduction({ serviceName: 'something', baseUrl: 'https://oomba-staging.onrender.com', deploys: 3 }), true, 'both must say staging');
  assert.equal(looksProduction({ baseUrl: 'http://127.0.0.1:3000', deploys: 0 }), false, 'a local run with no deploys');
  assert.equal(looksProduction({ baseUrl: 'http://127.0.0.1:3000', deploys: 1 }), true);
  const lines = [];
  const code = await main(['--base=https://oomba.ai', '--deploys=0'], {}, l => lines.push(l));
  assert.equal(code, 2);
  assert.match(lines.join('\n'), /Refusing: oomba\.ai/);
});

test('options: a service id for deploys, sane numbers, no key means no run', async () => {
  assert.deepEqual(parseArgs(['--base=https://oomba-staging.onrender.com', '--service=srv-abc123']).bad, []);
  assert.ok(parseArgs(['--base=https://x.example/path']).bad.length);
  assert.ok(parseArgs(['--base=https://x.example', '--deploys=2']).bad.some(b => b.startsWith('--service')));
  assert.ok(parseArgs(['--base=https://x.example', '--deploys=0', '--rps=1000']).bad.includes('--rps'));
  const lines = [];
  assert.equal(await main(['--base=https://oomba-staging.onrender.com', '--service=srv-abc123'], {}, l => lines.push(l)), 2);
  assert.match(lines[0], /RENDER_API_KEY is not set/);
});

test('the Render API client: bearer key, deploy then poll until live; errors never carry the key', async () => {
  const calls = [];
  let polls = 0;
  const fetchFn = async (url, init) => {
    calls.push({ url, method: init.method, auth: init.headers.authorization });
    if (init.method === 'POST') return new Response(JSON.stringify({ id: 'dep-x1', status: 'created' }), { status: 201 });
    if (url.endsWith('/deploys/dep-x1')) return new Response(JSON.stringify({ status: ++polls < 3 ? 'update_in_progress' : 'live' }), { status: 200 });
    if (url.endsWith('/services/srv-bad')) return new Response('{}', { status: 401 });
    return new Response(JSON.stringify({ name: 'oomba-staging' }), { status: 200 });
  };
  const c = renderClient({ key: 'rnd_secretkey', fetchFn });
  assert.equal((await c.service('srv-abc')).name, 'oomba-staging');
  const d = await c.deploy('srv-abc');
  const w = await waitDeploy(c, 'srv-abc', d.id, { pollMs: 1, wait: async () => {} });
  assert.equal(w.status, 'live');
  assert.equal(polls, 3);
  assert.ok(calls.every(x => x.auth === 'Bearer rnd_secretkey' && x.url.startsWith('https://api.render.com/v1/')));
  await assert.rejects(c.service('srv-bad'), e => /HTTP 401/.test(e.message) && !e.message.includes('rnd_secretkey'));
  const failed = renderClient({ key: 'k', fetchFn: async () => new Response(JSON.stringify({ status: 'build_failed' }), { status: 200 }) });
  assert.equal((await waitDeploy(failed, 's', 'd', { wait: async () => {} })).status, 'build_failed');
});

test('the verdict: every criterion of plan section 5.4', () => {
  const ok = {
    deploys: [{ n: 1, status: 'live' }, { n: 2, status: 'live' }, { n: 3, status: 'live' }], deploysWanted: 3, wanted: 1000, sent: 1000,
    requests: { home: { n: 500, s5xx: 0, neterr: 0 }, 'POST collection': { n: 100, s5xx: 0, neterr: 0 } },
    posts: { sent: 100, ok: 100, failed: 0, made: 100 },
    live: { bots: 30, seated: 30, drops: [{ bot: 1, backMs: 1200, scoreBefore: 300, scoreAfter: 300 }], ended: 0, endedWhy: [] }, builder: null,
  };
  assert.deepEqual(evaluate(ok), { pass: true, reasons: [] });
  const bad = structuredClone(ok);
  bad.deploys[2].status = 'update_failed';
  bad.requests.home.s5xx = 4;
  bad.requests.home.neterr = 1;
  bad.posts = { sent: 100, ok: 98, failed: 2, made: 99 };
  bad.live.drops.push({ bot: 2, backMs: 7000, scoreBefore: 100, scoreAfter: 100 }, { bot: 3, backMs: 800, scoreBefore: 200, scoreAfter: 0 }, { bot: 4, backMs: null, scoreBefore: 0, scoreAfter: null });
  const v = evaluate(bad);
  assert.equal(v.pass, false);
  for (const re of [/deploy 3 ended update_failed/, /home: 4 answer\(s\) 5xx/, /home: 1 network error/, /2 non-idempotent request\(s\) failed/, /98 POSTs answered OK but 99 collections exist/, /2 bot drop\(s\) not back within 5 s/, /1 bot\(s\) came back with a different score/]) {
    assert.ok(v.reasons.some(r => re.test(r)), String(re));
  }
});
