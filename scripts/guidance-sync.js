// The Builder and Oomba chat guidance guard (docs/decisions.md "Builder and chat guidance stay in sync"). The manifest
// server/builder/guidance-sync.json groups the sources whose behaviour the Builder or the Oomba chat describes (the
// canvas kit, the Oomba Kit, Kit 2, Figures, each tool, the seed games, the starters, lessons, the chat's actions and
// what they act on, the manipulatives) and names, for each group, the guidance that covers it and a one-line note of
// what that guidance says. The lock (server/builder/guidance-sync.lock.json) keeps a content hash of every watched
// file. tests/unit/guidance-sync.test.js fails when a watched file changed, was added or was removed since the hashes
// were recorded, naming the group, the files and the guidance to check.
//   npm run guidance:sync           re-record the hashes (after checking the guidance, and the group's note, still match)
//   npm run guidance:sync -- --check  exit 1 when a group changed (what the test does)
// Hashes are deterministic: sha256 of the file with CRLF made LF, by path relative to the repo, in sorted order; build
// outputs and dependencies (node_modules, dist, build, __pycache__, *.map) are never read.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MANIFEST = path.join(ROOT, 'server/builder/guidance-sync.json');
export const LOCK = path.join(ROOT, 'server/builder/guidance-sync.lock.json');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '__pycache__', 'test-results', '.svelte-kit']);
const SKIP_FILE = /(\.map|\.pyc|\.DS_Store)$/;

/** A glob ("canvas/src/**", "tools/*\/src/**", "seed-games/*.html") -> a RegExp on repo-relative paths. */
export function globRe(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') { re += glob[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += glob[i + 2] === '/' ? 2 : 1; }
    else if (c === '*') re += '[^/]*';
    else re += /[.+?^${}()|[\]\\]/.test(c) ? `\\${c}` : c;
  }
  return new RegExp(`^${re}$`);
}
function walk(dir, out) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p, out); }
    else if (e.isFile() && !SKIP_FILE.test(e.name)) out.push(path.relative(ROOT, p).split(path.sep).join('/'));
  }
}
/** Every file a group watches (its watch globs, less its skip globs), sorted. */
export function filesOf(group) {
  const out = new Set(), skip = (group.skip || []).map(globRe);
  for (const g of group.watch) {
    const segs = g.split('/'), k = segs.findIndex(s => s.includes('*')), base = k < 0 ? g : segs.slice(0, k).join('/');
    const re = globRe(g), found = [];
    const abs = path.join(ROOT, base);
    if (base === g) { if (fs.existsSync(abs) && fs.statSync(abs).isFile()) found.push(g); else walk(abs, found); }
    else walk(abs, found);
    for (const f of found) if ((base === g || re.test(f)) && !skip.some(r => r.test(f))) out.add(f);
  }
  return [...out].sort();
}
/** A file's hash: sha256 of its bytes with CRLF made LF (so a checkout on Windows hashes the same), 16 hex. */
export function fileHash(rel) {
  const b = fs.readFileSync(path.join(ROOT, rel));
  const text = !b.subarray(0, 8000).includes(0);
  return crypto.createHash('sha256').update(text ? Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n')) : b).digest('hex').slice(0, 16);
}
export const loadManifest = () => JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
export const loadLock = () => { try { return JSON.parse(fs.readFileSync(LOCK, 'utf8')); } catch { return { groups: {} }; } };
/** Every group's files and hashes now: { id: { file: hash } }. */
export function current(manifest = loadManifest()) {
  return Object.fromEntries(manifest.groups.map(g => [g.id, Object.fromEntries(filesOf(g).map(f => [f, fileHash(f)]))]));
}
/** The groups that changed since the lock: [{ group, changed, added, removed }]. */
export function drift(manifest = loadManifest(), lock = loadLock(), now = current(manifest)) {
  const out = [];
  for (const g of manifest.groups) {
    const was = (lock.groups || {})[g.id] || {}, is = now[g.id];
    const changed = Object.keys(is).filter(f => f in was && was[f] !== is[f]);
    const added = Object.keys(is).filter(f => !(f in was)), removed = Object.keys(was).filter(f => !(f in is));
    if (changed.length || added.length || removed.length) out.push({ group: g, changed, added, removed });
  }
  for (const id of Object.keys(lock.groups || {})) if (!manifest.groups.some(g => g.id === id)) out.push({ group: { id, guidance: [], note: '' }, changed: [], added: [], removed: Object.keys(lock.groups[id]) });
  return out;
}
/** The message for one group that changed. */
export function message(d) {
  const files = [...d.changed, ...d.added.map(f => `${f} (new)`), ...d.removed.map(f => `${f} (removed)`)];
  const list = files.slice(0, 8).join(', ') + (files.length > 8 ? `, and ${files.length - 8} more` : '');
  return `${d.group.id}: ${list} changed: check the builder guidance in ${d.group.guidance.join('; ') || '(none: the group was removed)'} still matches (it says: "${d.group.note}"), then run \`npm run guidance:sync\``;
}
/** The lock file's text for these hashes (sorted, one file a line: a change shows as the files it touched). */
export const lockText = now => `${JSON.stringify({ _: 'Written by npm run guidance:sync (scripts/guidance-sync.js). Do not edit: check the guidance named in guidance-sync.json, then run it.', groups: now }, null, 1)}\n`;

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const m = loadManifest(), now = current(m), d = drift(m, loadLock(), now);
  if (process.argv.includes('--check')) {
    for (const x of d) console.error(message(x));
    if (d.length) process.exit(1);
    console.log(`guidance-sync: ${m.groups.length} groups up to date`);
  } else {
    fs.writeFileSync(LOCK, lockText(now));
    for (const x of d) console.log(`re-recorded ${x.group.id} (${x.changed.length} changed, ${x.added.length} new, ${x.removed.length} removed). Its note: "${x.group.note}". Update the note in server/builder/guidance-sync.json if the guidance now says something else.`);
    console.log(`guidance-sync: ${m.groups.length} groups recorded`);
  }
}
