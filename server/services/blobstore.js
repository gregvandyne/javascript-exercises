// Where the site's files live (docs/plans/zero-downtime-deploys.md, PR 1; docs/decisions.md "Zero-downtime deploys:
// the blobstore"). Every file the site keeps outside the database goes through here, by a key:
//   avatars/<userId>.jpg, shots/<versionId>.jpg, dash-pictures/<id>.(jpg|pdf|file), uploads/<gameId>/<id>,
//   stories/<id>/..., tts/<2 hex>/<sha256>.mp3
// The key is the file's path under the data folder, so the disk layout is exactly what it was before this module.
//
// Backends:
// - disk (the default, and the only one the site uses today): files under config.dataDir. Its I/O is synchronous
//   inside each call, so the async methods have done their work when they return (a delete that is not awaited has
//   still happened), exactly as the fs calls it replaced.
// - r2 (Cloudflare R2, or any S3-compatible store; server/services/blobstore-r2.js, imported only when chosen): only
//   when BLOB_BACKEND=r2 is set. BLOB_BUCKET, BLOB_ENDPOINT, BLOB_ACCESS_KEY_ID and BLOB_SECRET_ACCESS_KEY alone never
//   switch anything: production keeps the disk until the cutover (plan section 6). The keys are never logged, shown or
//   returned (describe() names the settings that are missing, never a value).
//
// Two kinds of methods:
// - async (put, get, head, exists, remove, removePrefix, list, send): any backend.
// - *Sync and localPath: the disk only, for code that is still synchronous today (the async move is PR 2 of the plan).
//   With R2 chosen they throw BlobError('sync'), so nothing quietly writes to a disk that is about to go away.
// - discard / discardPrefix: a best-effort delete callable from synchronous code on any backend (deleting an account,
//   a picture): done before it returns on the disk, in the background (failures logged without the key) on R2.
//
// Keys are checked (safeKey): letters, digits, "_", "-", "." in "/"-separated parts, no part starting with ".", so
// "..", absolute paths, backslashes and hidden files are refused; the disk backend also checks the resolved path stays
// inside the data folder.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { log } from './log.js';

export class BlobError extends Error { constructor(code, message) { super(message || code); this.code = code; } }

export const KINDS = ['avatars', 'shots', 'dash-pictures', 'uploads', 'stories', 'tts'];
export const R2_SETTINGS = ['BLOB_BUCKET', 'BLOB_ENDPOINT', 'BLOB_ACCESS_KEY_ID', 'BLOB_SECRET_ACCESS_KEY'];
const PART = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** A checked key ("avatars/12.jpg"), or BlobError('badKey'). */
export function safeKey(key) {
  const k = typeof key === 'string' ? key : '';
  if (!k || k.length > 512 || k.startsWith('/') || k.endsWith('/') || k.includes('\\') || k.includes('\0')) throw new BlobError('badKey', 'bad blob key');
  for (const p of k.split('/')) if (!PART.test(p) || p.length > 200) throw new BlobError('badKey', 'bad blob key');
  return k;
}
/** One part of a key from an id: the characters the old file names kept (letters, digits, "_", "-"). */
export const part = id => String(id).replace(/[^A-Za-z0-9_-]/g, '');

// ---------------------------------------------------------------- choosing the backend
/** The backend these settings choose: 'r2' only when BLOB_BACKEND=r2, else 'disk'. */
export function backendName(env = process.env) {
  return String(env.BLOB_BACKEND || '').trim().toLowerCase() === 'r2' ? 'r2' : 'disk';
}
/** What is set, for logs and the admin: the backend and the names of missing R2 settings. Never a value. */
export function describe(env = process.env) {
  return { backend: backendName(env), r2Missing: R2_SETTINGS.filter(n => !String(env[n] || '').trim()) };
}

// ---------------------------------------------------------------- the disk backend
export function diskBackend(rootDir = () => config.dataDir) {
  const root = () => path.resolve(typeof rootDir === 'function' ? rootDir() : rootDir);
  const pathOf = key => {
    const r = root(), p = path.resolve(r, ...safeKey(key).split('/'));
    if (!p.startsWith(r + path.sep)) throw new BlobError('badKey', 'bad blob key');
    return p;
  };
  const gone = e => e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');
  const putSync = (key, bytes) => {
    const file = pathOf(key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Written beside it, then renamed: a reader never sees half a file (tts.js cleanup removes stale *.tmp).
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try { fs.writeFileSync(tmp, bytes); fs.renameSync(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch { /* not made */ } throw e; }
  };
  /** The bytes, or null. first: read at most this many bytes from the start. */
  const getSync = (key, { first = 0 } = {}) => {
    const file = pathOf(key);
    try {
      if (!first) return fs.readFileSync(file);
      const fd = fs.openSync(file, 'r');
      try { const buf = Buffer.alloc(first); const n = fs.readSync(fd, buf, 0, first, 0); return buf.subarray(0, n); } finally { fs.closeSync(fd); }
    } catch (e) { if (gone(e) || e.code === 'EISDIR') return null; throw e; }
  };
  const headSync = key => { try { const s = fs.statSync(pathOf(key)); return s.isFile() ? { size: s.size, mtimeMs: s.mtimeMs } : null; } catch (e) { if (gone(e)) return null; throw e; } };
  const removeSync = key => { try { fs.unlinkSync(pathOf(key)); return true; } catch (e) { if (gone(e)) return false; throw e; } };
  const removePrefixSync = prefix => { fs.rmSync(pathOf(prefix), { recursive: true, force: true }); };
  const listSync = prefix => {
    const out = [];
    const walk = (dir, rel) => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { if (gone(e)) return; throw e; }
      for (const e of entries) {
        const k = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) walk(path.join(dir, e.name), k);
        else if (e.isFile()) { const s = fs.statSync(path.join(dir, e.name)); out.push({ key: k, size: s.size, mtimeMs: s.mtimeMs }); }
      }
    };
    if (prefix) walk(pathOf(prefix), safeKey(prefix)); else walk(root(), '');
    return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  };
  return {
    name: 'disk', localPath: pathOf,
    putSync, getSync, headSync, existsSync: key => !!headSync(key), removeSync, removePrefixSync, listSync,
    put: async (key, bytes) => putSync(key, bytes),
    get: async (key, o) => getSync(key, o),
    head: async key => headSync(key),
    exists: async key => !!headSync(key),
    remove: async key => removeSync(key),
    removePrefix: async prefix => removePrefixSync(prefix),
    list: async prefix => listSync(prefix),
    /** Send the file as the response (true), or nothing (false: no such file). opts go to res.sendFile. */
    send: async (res, key, opts = {}) => {
      const file = pathOf(key);
      if (!headSync(key)) return false;
      res.sendFile(file, { dotfiles: 'allow', ...opts });   // our own path under the data folder
      return true;
    },
  };
}

// ---------------------------------------------------------------- the store the site uses
let current = null, loading = null;
const disk = diskBackend();
const syncOnly = () => { throw new BlobError('sync', 'this code needs the disk blob backend (BLOB_BACKEND is r2)'); };

/** The chosen backend, loaded on first use (the R2 client is imported only then). */
export async function store() {
  if (current) return current;
  if (backendName() === 'disk') return (current = disk);
  if (!loading) loading = import('./blobstore-r2.js').then(m => (current = m.r2Backend()));
  return loading;
}
const sync = () => (backendName() === 'disk' ? disk : { localPath: syncOnly, putSync: syncOnly, getSync: syncOnly, headSync: syncOnly, existsSync: syncOnly, removeSync: syncOnly, removePrefixSync: syncOnly, listSync: syncOnly });

export const put = async (key, bytes, opts) => (await store()).put(safeKey(key), bytes, opts);
export const get = async (key, opts) => (await store()).get(safeKey(key), opts);
export const head = async key => (await store()).head(safeKey(key));
export const exists = async key => (await store()).exists(safeKey(key));
export const remove = async key => (await store()).remove(safeKey(key));
export const removePrefix = async prefix => (await store()).removePrefix(safeKey(prefix));
export const list = async prefix => (await store()).list(prefix ? safeKey(prefix) : '');
export const send = async (res, key, opts) => (await store()).send(res, safeKey(key), opts);

export const localPath = key => sync().localPath(key);
export const putSync = (key, bytes) => sync().putSync(key, bytes);
export const getSync = (key, opts) => sync().getSync(key, opts);
export const headSync = key => sync().headSync(key);
export const existsSync = key => sync().existsSync(key);
export const removeSync = key => sync().removeSync(key);
export const removePrefixSync = prefix => sync().removePrefixSync(prefix);
export const listSync = prefix => sync().listSync(prefix);

const quietly = (p, what) => p.catch(e => log('warn', 'blob delete failed', { what, kind: String(e && e.code || 'error') }));
/** Best-effort delete from synchronous code: done on return on the disk; in the background on R2. */
export function discard(key) {
  if (backendName() === 'disk') { try { disk.removeSync(key); } catch { /* best effort, as before */ } return; }
  quietly(remove(key), 'key');
}
export function discardPrefix(prefix) {
  if (backendName() === 'disk') { try { disk.removePrefixSync(prefix); } catch { /* best effort */ } return; }
  quietly(removePrefix(prefix), 'prefix');
}

/** Tests: forget the loaded backend (after changing BLOB_BACKEND). */
export function _reset() { current = null; loading = null; }
