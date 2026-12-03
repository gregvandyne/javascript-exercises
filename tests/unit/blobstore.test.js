// server/services/blobstore.js (and its R2 backend, blobstore-r2.js; scripts/files-to-r2.js): the disk is the default
// and the only backend chosen without BLOB_BACKEND=r2; keys are checked; the R2 keys never show (docs/decisions.md
// "Zero-downtime deploys: the blobstore").
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'brb-blob-'));
process.env.BRB_DATA_DIR = DATA;
for (const k of ['BLOB_BACKEND', 'BLOB_BUCKET', 'BLOB_ENDPOINT', 'BLOB_ACCESS_KEY_ID', 'BLOB_SECRET_ACCESS_KEY']) delete process.env[k];
const blob = await import('../../server/services/blobstore.js');
const { r2Backend, sign, settings } = await import('../../server/services/blobstore-r2.js');
const { copyAll } = await import('../../scripts/files-to-r2.js');

const R2_ENV = { BLOB_BUCKET: 'oomba-test', BLOB_ENDPOINT: 'https://acct.r2.cloudflarestorage.com', BLOB_ACCESS_KEY_ID: 'AKIDTESTKEY', BLOB_SECRET_ACCESS_KEY: 'very-secret-value-123' };
const withEnv = async (env, fn) => {
  const old = {}; for (const k of Object.keys(env)) { old[k] = process.env[k]; process.env[k] = env[k]; }
  blob._reset();
  try { return await fn(); } finally { for (const k of Object.keys(env)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } blob._reset(); }
};

test('missing settings mean the disk; the R2 settings alone never switch it; BLOB_BACKEND=r2 does', async () => {
  assert.equal(blob.backendName({}), 'disk');
  assert.equal(blob.backendName(R2_ENV), 'disk');
  assert.equal(blob.backendName({ ...R2_ENV, BLOB_BACKEND: 'disk' }), 'disk');
  assert.equal(blob.backendName({ ...R2_ENV, BLOB_BACKEND: 'R2' }), 'r2');
  assert.equal((await blob.store()).name, 'disk');
  await withEnv(R2_ENV, async () => assert.equal((await blob.store()).name, 'disk'));
  assert.deepEqual(blob.describe({ BLOB_BACKEND: 'r2', BLOB_BUCKET: 'b' }), { backend: 'r2', r2Missing: ['BLOB_ENDPOINT', 'BLOB_ACCESS_KEY_ID', 'BLOB_SECRET_ACCESS_KEY'] });
  assert.doesNotMatch(JSON.stringify(blob.describe({ ...R2_ENV, BLOB_BACKEND: 'r2' })), /very-secret|AKIDTESTKEY/);
});

test('disk: put, get, head, list, delete (async and sync), in the old layout', async () => {
  await blob.put('avatars/u1.jpg', Buffer.from('photo-1'));
  assert.equal(fs.readFileSync(path.join(DATA, 'avatars', 'u1.jpg'), 'utf8'), 'photo-1');
  assert.equal(blob.localPath('avatars/u1.jpg'), path.join(DATA, 'avatars', 'u1.jpg'));
  assert.equal((await blob.get('avatars/u1.jpg')).toString(), 'photo-1');
  assert.equal(blob.getSync('avatars/u1.jpg', { first: 5 }).toString(), 'photo');
  assert.equal((await blob.head('avatars/u1.jpg')).size, 7);
  assert.equal(await blob.exists('avatars/u1.jpg'), true);
  assert.equal(await blob.get('avatars/nobody.jpg'), null);
  assert.equal(await blob.head('avatars/nobody.jpg'), null);
  blob.putSync('uploads/g1/a', 'one'); blob.putSync('uploads/g1/b', 'three'); blob.putSync('uploads/g2/c', 'x');
  assert.deepEqual((await blob.list('uploads')).map(o => [o.key, o.size]), [['uploads/g1/a', 3], ['uploads/g1/b', 5], ['uploads/g2/c', 1]]);
  assert.deepEqual(blob.listSync('uploads/g1').map(o => o.key), ['uploads/g1/a', 'uploads/g1/b']);
  assert.deepEqual(await blob.list('nothing-here'), []);
  // No temporary file is left behind after a write.
  assert.deepEqual(fs.readdirSync(path.join(DATA, 'uploads', 'g1')).sort(), ['a', 'b']);
  assert.equal(await blob.remove('avatars/u1.jpg'), true);
  assert.equal(await blob.remove('avatars/u1.jpg'), false);
  assert.equal(fs.existsSync(path.join(DATA, 'avatars', 'u1.jpg')), false);
  await blob.removePrefix('uploads/g1');
  assert.equal(fs.existsSync(path.join(DATA, 'uploads', 'g1')), false);
  assert.equal(blob.existsSync('uploads/g2/c'), true);
  // discard: done when it returns (no await), on the disk.
  blob.discard('uploads/g2/c'); blob.discard('uploads/g2/never');
  assert.equal(blob.existsSync('uploads/g2/c'), false);
  blob.putSync('stories/s1/clips/1.mp4', 'v'); blob.discardPrefix('stories/s1');
  assert.equal(fs.existsSync(path.join(DATA, 'stories', 's1')), false);
});

test('keys that leave the data folder, or hide, are refused', async () => {
  fs.writeFileSync(path.join(path.dirname(DATA), 'outside-' + path.basename(DATA)), 'x');
  for (const k of ['../x', '../' + 'outside-' + path.basename(DATA), 'a/../../b', 'avatars/../../etc/passwd', '/etc/passwd', 'a\\b', '.env', 'avatars/.hidden',
    'a//b', 'a/', '', null, undefined, 42, 'a/./b', 'a\0b', 'x'.repeat(600)]) {
    assert.throws(() => blob.safeKey(k), { code: 'badKey' }, String(k));
    await assert.rejects(blob.get(k), { code: 'badKey' });
    await assert.rejects(blob.put(k, 'x'), { code: 'badKey' });
    assert.throws(() => blob.putSync(k, 'x'), { code: 'badKey' });
    assert.throws(() => blob.removePrefixSync(k), { code: 'badKey' });
  }
  assert.equal(fs.readFileSync(path.join(path.dirname(DATA), 'outside-' + path.basename(DATA)), 'utf8'), 'x');
  assert.equal(blob.part('../a/b.c'), 'abc');
});

test('send: the file as the response on the disk, false when there is none', async () => {
  blob.putSync('shots/v1.jpg', 'jpg');
  const sent = [];
  const res = { sendFile: (file, opts) => sent.push([file, opts]) };
  assert.equal(await blob.send(res, 'shots/v1.jpg'), true);
  assert.deepEqual(sent, [[path.join(DATA, 'shots', 'v1.jpg'), { dotfiles: 'allow' }]]);
  assert.equal(await blob.send(res, 'shots/v2.jpg', { dotfiles: 'deny' }), false);
  assert.equal(await blob.send(res, 'shots/v1.jpg', { dotfiles: 'deny', acceptRanges: true }), true);
  assert.deepEqual(sent[1][1], { dotfiles: 'deny', acceptRanges: true });
});

test('with R2 chosen, the disk-only methods refuse instead of writing to the disk; discard never throws', async () => {
  await withEnv({ BLOB_BACKEND: 'r2' }, async () => {
    assert.throws(() => blob.putSync('avatars/u9.jpg', 'x'), { code: 'sync' });
    assert.throws(() => blob.localPath('avatars/u9.jpg'), { code: 'sync' });
    await assert.rejects(blob.store(), { code: 'notConfigured', message: /BLOB_BUCKET/ });
    blob.discard('avatars/u9.jpg');   // fails quietly in the background (not configured): logged, not thrown
    await new Promise(r => setImmediate(r));
  });
  assert.equal(fs.existsSync(path.join(DATA, 'avatars', 'u9.jpg')), false);
});

// ---------------------------------------------------------------- R2 over a fake S3
function fakeS3() {
  const objects = new Map(), calls = [];
  const fetch = async (url, init) => {
    const u = new URL(url), method = init.method, h = init.headers;
    calls.push({ url: String(url), method, headers: h });
    assert.match(h.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDTESTKEY\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=[a-z0-9;-]+, Signature=[0-9a-f]{64}$/);
    assert.match(h['x-amz-date'], /^\d{8}T\d{6}Z$/);
    assert.equal(u.pathname.split('/')[1], 'oomba-test');
    const key = decodeURIComponent(u.pathname.split('/').slice(2).join('/'));
    if (method === 'GET' && !key) {
      const prefix = u.searchParams.get('prefix') || '';
      const keys = [...objects.keys()].filter(k => k.startsWith(prefix)).sort();
      const start = +(u.searchParams.get('continuation-token') || 0), page = keys.slice(start, start + 2), more = start + 2 < keys.length;
      const xml = `<ListBucketResult>${page.map(k => `<Contents><Key>${k.replace(/&/g, '&amp;')}</Key><Size>${objects.get(k).body.length}</Size></Contents>`).join('')}<IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${start + 2}</NextContinuationToken>` : ''}</ListBucketResult>`;
      return new Response(xml, { status: 200 });
    }
    const o = objects.get(key);
    if (method === 'PUT') {
      assert.equal(h['x-amz-content-sha256'], crypto.createHash('sha256').update(init.body).digest('hex'));
      const meta = Object.fromEntries(Object.entries(h).filter(([k]) => k.startsWith('x-amz-meta-')));
      objects.set(key, { body: Buffer.from(init.body), type: h['content-type'], meta });
      return new Response(null, { status: 200, headers: { etag: `"${crypto.createHash('md5').update(init.body).digest('hex')}"` } });
    }
    if (method === 'DELETE') { objects.delete(key); return new Response(null, { status: 204 }); }
    if (!o) return new Response(method === 'HEAD' ? null : 'NoSuchKey', { status: 404 });
    const headers = { 'content-length': String(o.body.length), 'content-type': o.type, etag: `"${crypto.createHash('md5').update(o.body).digest('hex')}"`, ...o.meta };
    if (method === 'HEAD') return new Response(null, { status: 200, headers });
    if (h.range) { const [, a, b] = /bytes=(\d+)-(\d+)/.exec(h.range); const part = o.body.subarray(+a, +b + 1); return new Response(part, { status: 206, headers: { ...headers, 'content-length': String(part.length), 'content-range': `bytes ${a}-${+a + part.length - 1}/${o.body.length}` } }); }
    return new Response(o.body, { status: 200, headers });
  };
  return { objects, calls, fetch };
}

test('R2: settings name what is missing, never a value; https only', () => {
  assert.throws(() => settings({ BLOB_BUCKET: 'b' }), e => e.code === 'notConfigured' && /BLOB_ENDPOINT, BLOB_ACCESS_KEY_ID, BLOB_SECRET_ACCESS_KEY/.test(e.message));
  assert.throws(() => settings({ ...R2_ENV, BLOB_ENDPOINT: 'http://example.com' }), { code: 'notConfigured' });
  try { settings({ ...R2_ENV, BLOB_ENDPOINT: 'nope' }); } catch (e) { assert.doesNotMatch(e.message, /very-secret|AKIDTESTKEY/); }
});

test('R2: a SigV4 signature matches the AWS example (GET Object with a Range)', () => {
  // docs.aws.amazon.com AmazonS3 "Signature Calculations for the Authorization Header", example GET Object.
  const h = sign({ method: 'GET', path: '/test.txt', headers: { range: 'bytes=0-9' }, payloadHash: crypto.createHash('sha256').update('').digest('hex'),
    s: { host: 'examplebucket.s3.amazonaws.com', region: 'us-east-1', accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' }, now: new Date('2013-05-24T00:00:00Z') });
  assert.equal(h.authorization, 'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
});

test('R2: put, get, head, list (paged), delete, removePrefix; the secret is never sent', async () => {
  const s3 = fakeS3();
  const r2 = r2Backend({ env: R2_ENV, fetch: s3.fetch });
  const { etag } = await r2.put('dash-pictures/p1.jpg', Buffer.from('picture'), { type: 'image/jpeg', meta: { sha256: 'abc' } });
  assert.equal(etag, crypto.createHash('md5').update('picture').digest('hex'));
  assert.equal((await r2.get('dash-pictures/p1.jpg')).toString(), 'picture');
  assert.equal((await r2.get('dash-pictures/p1.jpg', { first: 3 })).toString(), 'pic');
  const hd = await r2.head('dash-pictures/p1.jpg');
  assert.equal(hd.size, 7); assert.equal(hd.meta.sha256, 'abc');
  assert.equal(await r2.get('dash-pictures/none.jpg'), null);
  assert.equal(await r2.head('dash-pictures/none.jpg'), null);
  for (const k of ['uploads/g1/a', 'uploads/g1/b', 'uploads/g1/c', 'uploads/g10/d', 'uploads/g2/e']) await r2.put(k, k);
  assert.deepEqual((await r2.list('uploads/g1')).map(o => o.key), ['uploads/g1/a', 'uploads/g1/b', 'uploads/g1/c']);   // not g10
  await r2.removePrefix('uploads/g1');
  assert.deepEqual((await r2.list('uploads')).map(o => o.key), ['uploads/g10/d', 'uploads/g2/e']);
  assert.equal(await r2.remove('uploads/g2/e'), true);
  assert.equal(s3.objects.has('uploads/g2/e'), false);
  await assert.rejects(r2.put('../escape', 'x'), { code: 'badKey' });
  for (const c of s3.calls) assert.doesNotMatch(JSON.stringify(c), /very-secret-value/);
});

test('R2: an error names the operation and status, never the key or the keys', async () => {
  const r2 = r2Backend({ env: R2_ENV, fetch: async () => new Response('denied', { status: 403 }) });
  await assert.rejects(r2.put('avatars/u1.jpg', 'x'), e => e.code === 'r2' && /PUT failed: HTTP 403/.test(e.message) && !/avatars|u1|secret|AKID/.test(e.message));
});

test('R2: send streams the object with a Range passed on', async () => {
  const s3 = fakeS3();
  const r2 = r2Backend({ env: R2_ENV, fetch: s3.fetch });
  await r2.put('tts/ab/x.mp3', Buffer.from('0123456789'), { type: 'audio/mpeg' });
  const { PassThrough } = await import('node:stream');
  const res = new PassThrough(); const chunks = []; const headers = {};
  Object.assign(res, { req: { headers: { range: 'bytes=2-5' } }, statusCode: 200, status(c) { this.statusCode = c; return this; }, get: n => headers[n.toLowerCase()], set(k, v) { headers[k.toLowerCase()] = v; return this; }, type(t) { headers['content-type'] = t; return this; } });
  res.on('data', c => chunks.push(c));
  res.type('audio/mpeg');
  assert.equal(await r2.send(res, 'tts/ab/x.mp3', { acceptRanges: true }), true);
  assert.equal(res.statusCode, 206);
  assert.equal(Buffer.concat(chunks).toString(), '2345');
  assert.equal(headers['content-range'], 'bytes 2-5/10');
  assert.equal(headers['content-type'], 'audio/mpeg');
  assert.equal(await r2.send(res, 'tts/ab/none.mp3'), false);
});

test('files-to-r2: a dry run copies nothing; a copy is checked, and a second run skips what is there', async () => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'brb-blob-src-'));
  const disk = blob.diskBackend(src);
  disk.putSync('avatars/u1.jpg', 'face'); disk.putSync('shots/v1.jpg', 'cover'); disk.putSync('uploads/g1/f1', 'notes');
  fs.writeFileSync(path.join(src, 'avatars', 'u2.jpg.123.ab.tmp'), 'half');   // an unfinished write: not copied
  fs.mkdirSync(path.join(src, 'backups')); fs.writeFileSync(path.join(src, 'backups', 'brb.db'), 'db');   // not a kind
  const s3 = fakeS3();
  const target = r2Backend({ env: R2_ENV, fetch: s3.fetch });
  const dry = await copyAll({ source: disk, target, copy: false });
  assert.equal(dry.total.files, 3); assert.equal(s3.calls.length, 0);
  const one = await copyAll({ source: disk, target, copy: true });
  assert.deepEqual([one.total.copied, one.total.skipped, one.total.failed], [3, 0, 0]);
  assert.deepEqual([...s3.objects.keys()].sort(), ['avatars/u1.jpg', 'shots/v1.jpg', 'uploads/g1/f1']);
  assert.equal(s3.objects.get('avatars/u1.jpg').meta['x-amz-meta-sha256'], crypto.createHash('sha256').update('face').digest('hex'));
  disk.putSync('avatars/u1.jpg', 'new face');
  const two = await copyAll({ source: disk, target, copy: true });
  assert.deepEqual([two.total.copied, two.total.skipped, two.total.failed], [1, 2, 0]);
  assert.equal(s3.objects.get('avatars/u1.jpg').body.toString(), 'new face');
  // A store that answers with the wrong ETag: counted as failed, not as copied.
  const bad = { head: async () => null, put: async () => ({ etag: 'wrong' }) };
  const three = await copyAll({ source: disk, target: bad, copy: true, kinds: ['shots'] });
  assert.equal(three.total.failed, 1);
});
