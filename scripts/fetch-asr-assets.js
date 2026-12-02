// The reading fluency tool's speech runtime and model, fetched at build time and served from our own origin
// (docs/decisions.md "Reading fluency (2 Dec 2026)"): the browser never fetches them from a CDN or Hugging Face. Pinned in
// deploy/asr-assets.json: two npm packages (transformers.js and the ONNX runtime's WASM) by version and the registry's
// sha512 integrity, the files taken from them by sha256, and the whisper-tiny.en model files by repository revision and
// sha256. A file is written only after its checksum matched; then <out>/ASR.json says what is there, and the server
// (services/asr-assets.js) offers the speech model only when that file lists every piece.
//   node scripts/fetch-asr-assets.js [--out public/vendor/asr] [--strict]   fetch and check (the Docker build; npm run asr:fetch)
//   node scripts/fetch-asr-assets.js --pin                                  record the model's revision and checksums in the lock
// Without --strict a failure (no network, a missing pin, a checksum that does not match) leaves that piece out with a
// warning and exits 0, so a build for the live site, where the tool is off, never fails over it; the tool then says the
// speech model is not installed. --strict exits 1 instead. Nothing here runs at request time.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const LOCK = path.resolve(opt('--lock', path.join(ROOT, 'deploy/asr-assets.json')));
const OUT = path.resolve(opt('--out', path.join(ROOT, 'public/vendor/asr')));
const STRICT = args.includes('--strict');
const HF = 'https://huggingface.co';
const REGISTRY = 'https://registry.npmjs.org';

const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const warn = m => console.warn(`asr: ${m}`);

/** One file out of a .tgz (ustar, with pax path headers): { [path]: Buffer } for the wanted paths. */
export function untar(tgz, wanted) {
  const tar = zlib.gunzipSync(tgz), out = {};
  let off = 0, paxPath = null;
  while (off + 512 <= tar.length) {
    const h = tar.subarray(off, off + 512);
    if (h.every(x => x === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(str(124, 136).trim() || '0', 8), type = String.fromCharCode(h[156] || 48);
    const name = paxPath || (str(345, 500) ? `${str(345, 500)}/${str(0, 100)}` : str(0, 100));
    const body = tar.subarray(off + 512, off + 512 + size);
    paxPath = null;
    if (type === 'x') { const m = /\d+ path=([^\n]*)\n/.exec(body.toString('utf8')); paxPath = m ? m[1] : null; }
    else if ((type === '0' || type === '\0') && wanted.includes(name)) out[name] = Buffer.from(body);
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}
async function get(url) {
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return Buffer.from(await r.arrayBuffer());
}
const tarball = p => `${REGISTRY}/${p.name}/-/${p.name.split('/').pop()}-${p.version}.tgz`;
const write = (rel, buf) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); };

async function fetchNpm(p) {
  const tgz = await get(tarball(p));
  const got = `sha512-${crypto.createHash('sha512').update(tgz).digest('base64')}`;
  if (got !== p.integrity) throw new Error(`${p.name}@${p.version}: the package's checksum does not match the lock`);
  const files = untar(tgz, Object.keys(p.files));
  for (const [from, f] of Object.entries(p.files)) {
    if (!files[from]) throw new Error(`${p.name}@${p.version}: ${from} is not in the package`);
    if (sha256(files[from]) !== f.sha256) throw new Error(`${p.name}@${p.version}: ${from} does not match its checksum`);
  }
  for (const [from, f] of Object.entries(p.files)) write(path.join(p.dest, f.as), files[from]);
  return p.dest;
}
async function fetchModel(m) {
  if (!m.revision || m.files.some(f => !f.sha256)) throw new Error(`the model ${m.repo} is not pinned yet: run npm run asr:pin where huggingface.co can be reached, check and commit deploy/asr-assets.json`);
  const bufs = [];
  for (const f of m.files) {
    const b = await get(`${HF}/${m.repo}/resolve/${m.revision}/${f.path}`);
    if (sha256(b) !== f.sha256) throw new Error(`${m.repo} ${f.path} does not match its checksum`);
    bufs.push([f.path, b]);
  }
  for (const [rel, b] of bufs) write(path.join(m.dest, rel), b);
  return m.dest;
}

async function pin(lock) {
  const m = lock.model;
  const info = JSON.parse((await get(`${HF}/api/models/${m.repo}/revision/main`)).toString('utf8'));
  if (!/^[0-9a-f]{40}$/.test(info.sha || '')) throw new Error('no revision from huggingface.co');
  const have = new Set((info.siblings || []).map(s => s.rfilename));
  for (const f of m.files) {
    if (!have.has(f.path)) throw new Error(`${m.repo} has no ${f.path} at ${info.sha}`);
    const b = await get(`${HF}/${m.repo}/resolve/${info.sha}/${f.path}`);
    f.sha256 = sha256(b); f.size = b.length;
    console.log(`asr: ${f.path} ${f.size} bytes ${f.sha256}`);
  }
  m.revision = info.sha;
  fs.writeFileSync(LOCK, JSON.stringify(lock, null, 2) + '\n');
  console.log(`asr: pinned ${m.repo} at ${info.sha} in ${path.relative(ROOT, LOCK)}: check it and commit it`);
}

async function main() {
  const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
  if (args.includes('--pin')) return pin(lock);
  fs.rmSync(path.join(OUT, 'ASR.json'), { force: true });
  const done = {}, failed = [];
  for (const p of lock.npm) {
    try { done[p.name] = await fetchNpm(p); } catch (e) { failed.push(e.message); }
  }
  try { done.model = await fetchModel(lock.model); } catch (e) { failed.push(e.message); }
  const tf = lock.npm.find(p => p.name === '@huggingface/transformers'), ort = lock.npm.find(p => p.name === 'onnxruntime-web');
  if (!failed.length) {
    const manifest = { transformers: `${tf.dest}/transformers.min.js`, ort: `${ort.dest}/`, models: path.dirname(lock.model.dest) + '/', model: path.basename(lock.model.dest),
      versions: { transformers: tf.version, ort: ort.version, model: `${lock.model.repo}@${lock.model.revision}` } };
    write('ASR.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
    console.log(`asr: ready in ${path.relative(ROOT, OUT) || OUT}`);
    return;
  }
  for (const m of failed) warn(m);
  warn('the speech model is not installed: the reading fluency tool will say so, and marks are made by hand');
  if (STRICT) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { warn(e.message); process.exit(STRICT || args.includes('--pin') ? 1 : 0); });
}
