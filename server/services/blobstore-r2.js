// The R2 backend of server/services/blobstore.js: Cloudflare R2 (or any S3-compatible store) over its S3 API, with
// a small AWS Signature Version 4 signer on node:crypto and fetch, so no SDK is added (docs/plans/zero-downtime-deploys.md
// "it speaks the S3 API (small SigV4 clients work)"). Imported only when BLOB_BACKEND=r2 (or by scripts/files-to-r2.js).
// Settings: BLOB_BUCKET, BLOB_ENDPOINT (https://<account>.r2.cloudflarestorage.com), BLOB_ACCESS_KEY_ID,
// BLOB_SECRET_ACCESS_KEY, and BLOB_REGION (default "auto", R2's). The keys are used only to sign: never logged, never
// in an error message, never returned. Errors name the operation and the HTTP status only (not the object's key).
// Path-style addresses (<endpoint>/<bucket>/<key>): the bucket is private and nothing here makes a public URL.
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BlobError, safeKey, R2_SETTINGS } from './blobstore.js';

const sha256 = d => crypto.createHash('sha256').update(d).digest('hex');
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
/** RFC 3986 encoding, as SigV4 wants it ("/" kept between a key's parts). */
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const encKey = k => k.split('/').map(enc).join('/');
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');

/** The R2 settings from env, or BlobError('notConfigured') naming the missing settings (names only). */
export function settings(env = process.env) {
  const missing = R2_SETTINGS.filter(n => !String(env[n] || '').trim());
  if (missing.length) throw new BlobError('notConfigured', `R2 blob storage is missing ${missing.join(', ')}`);
  let endpoint;
  try { endpoint = new URL(String(env.BLOB_ENDPOINT).trim()); } catch { throw new BlobError('notConfigured', 'BLOB_ENDPOINT is not a URL'); }
  if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) throw new BlobError('notConfigured', 'BLOB_ENDPOINT must be https');
  return {
    bucket: String(env.BLOB_BUCKET).trim(), origin: endpoint.origin, host: endpoint.host,
    accessKeyId: String(env.BLOB_ACCESS_KEY_ID).trim(), secret: String(env.BLOB_SECRET_ACCESS_KEY).trim(),
    region: String(env.BLOB_REGION || 'auto').trim() || 'auto',
  };
}

/** Sign one request (SigV4, service s3). -> headers to send. Exported for the tests. */
export function sign({ method, path, query = {}, headers = {}, payloadHash, s, now = new Date() }) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''), day = amzDate.slice(0, 8);
  const all = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host: s.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(all).sort();
  const canonicalQuery = Object.keys(query).sort().map(k => `${enc(k)}=${enc(String(query[k]))}`).join('&');
  const canonical = [method, path, canonicalQuery, names.map(n => `${n}:${all[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const scope = `${day}/${s.region}/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac('AWS4' + s.secret, day), s.region), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', key).update(toSign).digest('hex');
  delete all.host;   // fetch sets it
  return { ...all, authorization: `AWS4-HMAC-SHA256 Credential=${s.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}` };
}

export function r2Backend({ env = process.env, fetch: fetchFn = globalThis.fetch, timeoutMs = 30000 } = {}) {
  const s = settings(env);
  async function call(method, key, { query = {}, body = null, headers = {}, ok = [200] } = {}) {
    const path = `/${enc(s.bucket)}${key ? '/' + encKey(key) : ''}`;
    const payloadHash = body ? sha256(body) : sha256('');
    const signed = sign({ method, path, query, headers, payloadHash, s });
    const qs = Object.keys(query).sort().map(k => `${enc(k)}=${enc(String(query[k]))}`).join('&');
    const res = await fetchFn(`${s.origin}${path}${qs ? '?' + qs : ''}`, { method, headers: signed, body, signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 404 && ok.includes(404)) return res;
    if (!ok.includes(res.status)) { try { await res.arrayBuffer(); } catch { /* drained */ } throw new BlobError('r2', `R2 ${method} failed: HTTP ${res.status}`); }
    return res;
  }
  const list = async prefix => {
    const out = []; let token = null;
    do {
      const query = { 'list-type': '2', ...(prefix ? { prefix: prefix + '/' } : {}), ...(token ? { 'continuation-token': token } : {}) };
      const xml = await (await call('GET', '', { query })).text();
      for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const k = /<Key>([\s\S]*?)<\/Key>/.exec(m[1]), z = /<Size>(\d+)<\/Size>/.exec(m[1]), t = /<LastModified>([^<]+)<\/LastModified>/.exec(m[1]);
        if (k) out.push({ key: unxml(k[1]), size: z ? +z[1] : 0, mtimeMs: t ? Date.parse(t[1]) : 0 });
      }
      token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml) || [])[1] : null;
      if (token) token = unxml(token);
    } while (token);
    return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  };
  const remove = async key => { await call('DELETE', safeKey(key), { ok: [200, 204, 404] }); return true; };
  return {
    name: 'r2',
    /** meta: { name: value } stored as x-amz-meta-<name> (scripts/files-to-r2.js keeps each file's sha256 there).
     *  -> { etag } (R2's ETag of a single PUT is the bytes' MD5, which files-to-r2.js checks). */
    put: async (key, bytes, { type = 'application/octet-stream', meta = {} } = {}) => {
      const body = Buffer.from(bytes);
      const headers = { 'content-type': type, 'content-length': String(body.length) };
      for (const [k, v] of Object.entries(meta)) if (/^[a-z0-9-]+$/.test(k)) headers[`x-amz-meta-${k}`] = String(v);
      const res = await call('PUT', safeKey(key), { body, headers });
      return { etag: String(res.headers.get('etag') || '').replace(/"/g, '') };
    },
    get: async (key, { first = 0 } = {}) => {
      const res = await call('GET', safeKey(key), { ok: [200, 206, 404], headers: first ? { range: `bytes=0-${first - 1}` } : {} });
      if (res.status === 404) return null;
      return Buffer.from(await res.arrayBuffer());
    },
    head: async key => {
      const res = await call('HEAD', safeKey(key), { ok: [200, 404] });
      if (res.status === 404) return null;
      const meta = {};
      for (const [k, v] of res.headers) if (k.startsWith('x-amz-meta-')) meta[k.slice(11)] = v;
      return { size: +(res.headers.get('content-length') || 0), mtimeMs: Date.parse(res.headers.get('last-modified') || '') || 0, etag: String(res.headers.get('etag') || '').replace(/"/g, ''), meta };
    },
    exists: async key => (await call('HEAD', safeKey(key), { ok: [200, 404] })).status === 200,
    remove,
    removePrefix: async prefix => {
      const keys = (await list(safeKey(prefix))).map(o => o.key);
      for (let i = 0; i < keys.length; i += 8) await Promise.all(keys.slice(i, i + 8).map(remove));
    },
    list: async prefix => list(prefix ? safeKey(prefix) : ''),
    /** Stream the object as the response (true), or nothing (false). acceptRanges: pass the viewer's Range on. */
    send: async (res, key, { acceptRanges = false } = {}) => {
      const range = acceptRanges && res.req && res.req.headers.range;
      const up = await call('GET', safeKey(key), { ok: [200, 206, 404, 416], headers: range ? { range } : {} });
      if (up.status === 404) { try { await up.arrayBuffer(); } catch { /* drained */ } return false; }
      res.status(up.status);
      if (!res.get('Content-Type')) res.type(up.headers.get('content-type') || 'application/octet-stream');
      for (const h of ['content-length', 'content-range', 'last-modified', 'etag']) { const v = up.headers.get(h); if (v) res.set(h, v); }
      if (acceptRanges) res.set('Accept-Ranges', 'bytes');
      if (!up.body) { res.end(); return true; }
      await new Promise((resolve, reject) => { const r = Readable.fromWeb(up.body); r.on('error', reject); res.on('finish', resolve); res.on('close', resolve); r.pipe(res); });
      return true;
    },
  };
}
