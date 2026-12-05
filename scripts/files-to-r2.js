// Copies the site's files from the disk to R2 under the same keys (avatars/..., shots/..., dash-pictures/...,
// uploads/..., stories/..., tts/...): docs/plans/zero-downtime-deploys.md "Data copy and verification" step 3, used
// the day before the cutover and again inside the window for what changed since. It does not switch the site to R2.
//
// Usage: node scripts/files-to-r2.js                 a dry run: what would be copied, per folder (no network)
//        node scripts/files-to-r2.js --copy          copy (needs BLOB_BUCKET, BLOB_ENDPOINT, BLOB_ACCESS_KEY_ID,
//                                                    BLOB_SECRET_ACCESS_KEY; BLOB_BACKEND does not matter)
//        node scripts/files-to-r2.js --copy --kinds=avatars,shots
// Only with --copy does any file leave the disk: never run it before the Cloudflare DPA is signed (plan section 9).
//
// Resumable and idempotent: an object already in R2 with the same size and sha256 (kept as x-amz-meta-sha256) is
// skipped; anything else is uploaded and checked (R2's ETag must be the bytes' MD5, and a HEAD must show the size).
// Prints counts and bytes only, never a key or a file's content; exits 1 if any file failed.
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KINDS, BlobError, diskBackend } from '../server/services/blobstore.js';

const TYPES = { jpg: 'image/jpeg', pdf: 'application/pdf', mp3: 'audio/mpeg', mp4: 'video/mp4', png: 'image/png', json: 'application/json', txt: 'text/plain' };
const typeOf = key => TYPES[(key.match(/\.([a-z0-9]+)$/) || [])[1]] || 'application/octet-stream';

/** Copy every file of these kinds from source (a disk backend) to target (an R2 backend). -> per kind and total counts. */
export async function copyAll({ source, target, kinds = KINDS, copy = false, concurrency = 4 }) {
  const total = { files: 0, bytes: 0, copied: 0, skipped: 0, failed: 0 };
  const byKind = {};
  for (const kind of kinds) {
    const items = source.listSync(kind).filter(o => !o.key.endsWith('.tmp'));
    const k = byKind[kind] = { files: items.length, bytes: items.reduce((n, o) => n + o.size, 0), copied: 0, skipped: 0, failed: 0, reasons: [] };
    total.files += k.files; total.bytes += k.bytes;
    if (!copy) continue;
    let i = 0;
    const worker = async () => {
      while (i < items.length) {
        const o = items[i++];
        try {
          const bytes = source.getSync(o.key);
          if (!bytes) continue;   // deleted meanwhile: the next run's delta has nothing to do for it
          const sha = crypto.createHash('sha256').update(bytes).digest('hex');
          const there = await target.head(o.key);
          if (there && there.size === bytes.length && there.meta && there.meta.sha256 === sha) { k.skipped++; continue; }
          const { etag } = await target.put(o.key, bytes, { type: typeOf(o.key), meta: { sha256: sha } });
          const md5 = crypto.createHash('md5').update(bytes).digest('hex');
          const after = await target.head(o.key);
          if (etag !== md5 || !after || after.size !== bytes.length) throw new Error('check failed');
          k.copied++;
        } catch (e) {
          k.failed++;
          // Why, without a key or a URL: the blobstore's own message (an operation and an HTTP status), else the error's
          // name and code (a network failure), at most 3 different reasons per kind.
          const why = e instanceof BlobError || (e && e.message === 'check failed') ? String(e.message).slice(0, 80) : `${(e && e.name) || 'Error'}${e && e.cause && e.cause.code ? ` ${e.cause.code}` : e && e.code ? ` ${e.code}` : ''}`;
          if (!k.reasons.includes(why) && k.reasons.length < 3) k.reasons.push(why);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
    for (const f of ['copied', 'skipped', 'failed']) total[f] += k[f];
  }
  return { byKind, total };
}

async function main() {
  const args = process.argv.slice(2);
  const copy = args.includes('--copy');
  const kindsArg = (args.find(a => a.startsWith('--kinds=')) || '').slice(8);
  const kinds = kindsArg ? kindsArg.split(',').map(s => s.trim()).filter(Boolean) : KINDS;
  const bad = kinds.filter(k => !KINDS.includes(k));
  if (bad.length) { console.error(`Unknown kinds: ${bad.join(', ')} (known: ${KINDS.join(', ')})`); process.exit(2); }
  const { config } = await import('../server/config.js');
  const source = diskBackend(path.resolve(config.dataDir));
  let target = null;
  if (copy) {
    const { r2Backend } = await import('../server/services/blobstore-r2.js');
    try { target = r2Backend(); } catch (e) { console.error(e.message); process.exit(2); }
  }
  const r = await copyAll({ source, target, kinds, copy });
  const mb = b => (b / 1048576).toFixed(1) + ' MB';
  for (const [kind, k] of Object.entries(r.byKind)) console.log(`${kind.padEnd(14)} ${String(k.files).padStart(8)} files ${mb(k.bytes).padStart(12)}${copy ? `   copied ${k.copied}, already there ${k.skipped}, failed ${k.failed}${k.reasons.length ? ` (${k.reasons.join('; ')})` : ''}` : ''}`);
  console.log(`${'total'.padEnd(14)} ${String(r.total.files).padStart(8)} files ${mb(r.total.bytes).padStart(12)}${copy ? `   copied ${r.total.copied}, already there ${r.total.skipped}, failed ${r.total.failed}` : '   (dry run: --copy to copy)'}`);
  if (r.total.failed) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
