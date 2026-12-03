// A story's files in the blobstore (docs/plans/zero-downtime-deploys.md, PR 2a; docs/decisions.md "Zero-downtime
// deploys: every file through the blobstore"). ffmpeg needs real files, so a version is built in a temporary working
// folder (newWork, never under the data folder) and then put through the blobstore under the story's old folder:
//   stories/<id>/story.mp4, poster.jpg, captions.vtt, captions.ass, music.wav, meta.json   (a finished version)
//   stories/<id>/clips/<scene key>.mp4                                                    (kept scene clips)
// The keys are the old folder's paths, so stories already on the disk keep playing and keep their clips. The page reads
// them through the blobstore (routes/stories.js) and deleting a story removes the prefix (story-jobs.js remove).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as blob from '../services/blobstore.js';
import { storyPrefix } from '../services/story-jobs.js';
import { cachedClips } from './remake.js';

/** The files a finished version is made of (put over the old ones when it is ready, the video last). */
export const VERSION_FILES = ['story.mp4', 'poster.jpg', 'captions.vtt', 'captions.ass', 'music.wav', 'meta.json'];
/** Checked work (docs/decisions.md "Builders check their work"): the files a version cannot play without. */
export const NEEDED_FILES = ['story.mp4', 'poster.jpg', 'captions.vtt'];
const TYPES = { 'story.mp4': 'video/mp4', 'poster.jpg': 'image/jpeg', 'captions.vtt': 'text/vtt', 'captions.ass': 'text/plain', 'music.wav': 'audio/wav', 'meta.json': 'application/json' };
const CLIP_RE = /^([0-9a-f]{24})\.mp4$/;

export const fileKey = (id, f) => `${storyPrefix(id)}/${f}`;
export const clipPrefix = id => `${storyPrefix(id)}/clips`;
const clipKey = (id, k) => `${clipPrefix(id)}/${k}.mp4`;

/** A new, empty working folder for one build, in the system's temporary folder. */
export const newWork = id => fs.mkdtempSync(path.join(os.tmpdir(), `oomba-story-${blob.part(id)}-`));
export const dropWork = dir => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); };

/** The scene keys of the clips kept for a story. -> Set */
export async function keptClipKeys(id) {
  const out = new Set(), pre = clipPrefix(id) + '/';
  for (const o of await blob.list(clipPrefix(id))) { const m = CLIP_RE.exec(o.key.slice(pre.length)); if (m && o.key.startsWith(pre)) out.add(m[1]); }
  return out;
}
/** Fetch the kept clips among `want` (scene keys) into dir as <key>.mp4, for pipeline.js's clip cache. -> Set fetched */
export async function fetchClips(id, dir, want, kept = null) {
  const have = kept || await keptClipKeys(id), got = new Set();
  fs.mkdirSync(dir, { recursive: true });
  for (const k of new Set(want)) {
    if (!have.has(k)) continue;
    const bytes = await blob.get(clipKey(id, k));
    if (bytes) { fs.writeFileSync(path.join(dir, `${k}.mp4`), bytes); got.add(k); }
  }
  return got;
}
/** Keep the clips in dir that are not kept yet (newly rendered: rendering is the costly part). -> how many */
export async function saveClips(id, dir, already = new Set()) {
  let n = 0;
  for (const [k, f] of cachedClips(dir)) if (!already.has(k)) { await blob.put(clipKey(id, k), fs.readFileSync(f), { type: 'video/mp4' }); n++; }
  return n;
}
/** Remove kept clips the current version doesn't use. -> how many went */
export async function pruneKept(id, keep) {
  const want = new Set(keep);
  let n = 0;
  for (const k of await keptClipKeys(id)) if (!want.has(k)) { await blob.remove(clipKey(id, k)); n++; }
  return n;
}
/** Put a version built in dir over the story's files, one by one, the video last; then drop the old voice folder (a
 *  story made before this kept its voice lines there). */
export async function putVersion(id, dir) {
  for (const f of VERSION_FILES.filter(f => f !== 'story.mp4').concat('story.mp4')) {
    const from = path.join(dir, f);
    if (fs.existsSync(from)) await blob.put(fileKey(id, f), fs.readFileSync(from), { type: TYPES[f] });
  }
  await blob.removePrefix(`${storyPrefix(id)}/voice`);
}
/** Checked work on what is stored: the needed files that are missing or empty. [] when the version is complete. */
export async function storedMissing(id) {
  const out = [];
  for (const f of NEEDED_FILES) { const h = await blob.head(fileKey(id, f)); if (!h || !h.size) out.push(f); }
  return out;
}
