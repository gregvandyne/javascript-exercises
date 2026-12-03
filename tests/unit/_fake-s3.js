// A fake S3 (R2) for tests: the bucket "oomba-test" in memory, with paged lists and Range, that checks every request is
// signed (SigV4) with the test key. Used by blobstore.test.js and blob-paths.test.js.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

export const R2_ENV = { BLOB_BUCKET: 'oomba-test', BLOB_ENDPOINT: 'https://acct.r2.cloudflarestorage.com', BLOB_ACCESS_KEY_ID: 'AKIDTESTKEY', BLOB_SECRET_ACCESS_KEY: 'very-secret-value-123' };

export function fakeS3() {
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

