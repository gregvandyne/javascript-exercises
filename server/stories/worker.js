// Story Builder worker core (docs/story-builder.md): runs ONE story job through every stage, or one change to a
// finished story (a remake). The loop around it is stories/loop.js (one job at a time). Kept apart from the loop so
// tests can drive it.
import fs from 'node:fs';
import path from 'node:path';
import { log } from '../services/log.js';
import { background } from '../db/background.js';
import * as J from '../services/story-jobs.js';
import { writeStory } from '../services/story-writer.js';
import { validateScript } from '../services/story-script.js';
import { optionsOf, choiceFields } from '../services/story-options.js';
import { produce, WEIGHTS, sceneVisuals, sceneKeys, QUALITY } from './pipeline.js';
import { planRemake, sceneKey } from './remake.js';
import * as SF from './files.js';

const writeArgs = (s, o) => ({ idea: s.idea, ageBand: s.age_band, seconds: s.seconds, locale: s.locale, style: o.style, tone: o.tone, characters: s.characters || '', lesson: s.lesson || '' });

/**
 * Run a claimed job. A story in 'writing' is made from the start; a finished story whose remake_status is 'working'
 * gets its change (runRemake). -> the final status ('done' | 'failed' | 'queued' when stopped).
 * deps: { renderer, worker (name), signal, write (writeStory, for tests), quality, voice }
 */
export async function runStory(story, deps) {
  if (story.status === 'done' && story.remake_status === 'working') return runRemake(story, deps);
  const { renderer, worker, signal = null, write = writeStory, quality = process.env.STORY_QUALITY || 'full', voice = null } = deps;
  let state = 'writing';
  const move = async (to, fields = {}) => { if (await J.transition(story.id, state, to, fields)) { state = to; return true; } return false; };
  const t0 = Date.now();
  const o = optionsOf(story);
  // Built in a temporary folder, then put through the blobstore (stories/files.js): kept clips are fetched first and
  // new ones kept afterwards, even when a later stage fails, so a retry never renders a scene twice.
  const work = SF.newWork(story.id), dir = path.join(work, 'version'), clips = path.join(work, 'clips');
  let fetched = new Set(), keepClips = false;
  try {
    // 1. the script (kept from an earlier try, so a retry never pays for writing twice)
    let script = J.scriptOf(story);
    if (script) { const v = validateScript(script); script = v.ok ? v.script : null; }
    if (!script) {
      const r = await write(writeArgs(story, o));
      if (!r.ok) { await J.fail(story.id, state, r.code); log('info', 'story failed', { id: story.id, stage: 'writing', code: r.code }); return 'failed'; }
      script = r.script;
    }
    await J.progress(story.id, worker, WEIGHTS.writing[1]);
    if (!(await move('voicing', { script: JSON.stringify(script), title: script.title }))) return (await J.get(story.id))?.status || 'failed';
    // 2..6. voice, music, words, render, build
    let stage = 'voicing';
    if (!renderer.assembles) fetched = await SF.fetchClips(story.id, clips, sceneKeys(script, { id: story.id, quality }));
    keepClips = true;
    let stages = Promise.resolve();
    const res = await produce({
      id: story.id, script, locale: story.locale, workDir: dir, clipCache: clips, renderer, quality, voice, narrator: o.voice, mood: o.music, signal,
      onStage: s => {
        // the pipeline reports and goes on (it never waits): the job's row moves one stage after the other, and the
        // worker waits for the last move once the pipeline is done
        stages = stages.then(async () => {
          if (s === 'rendering' && state === 'voicing') { await move('rendering'); stage = 'rendering'; }
          if (s === 'assembling' && state === 'rendering') { await move('assembling'); stage = 'assembling'; }
        });
        stages.catch(() => {}); // seen by the await below; never unhandled when the pipeline fails first
      },
      onProgress: p => background('story progress', async () => await J.progress(story.id, worker, p)),
    }).catch(e => { e.stage = stage; throw e; });
    await stages;
    const meta = { ...res.meta, wallSeconds: Math.round((Date.now() - t0) / 1000) };
    // Checked work: "done" only when the video, its poster and its captions are really there and not empty.
    const missing = versionMissing(dir);
    if (missing.length) throw Object.assign(new Error(`not on disk: ${missing.join(', ')}`), { stage: 'assembling' });
    keepClips = false; await SF.saveClips(story.id, clips, fetched);
    await SF.putVersion(story.id, dir).catch(e => { e.stage = 'assembling'; throw e; });
    const stored = await SF.storedMissing(story.id);
    if (stored.length) throw Object.assign(new Error(`not stored: ${stored.join(', ')}`), { stage: 'assembling' });
    await move('done', { progress: 1, meta: JSON.stringify(meta), finished_at: Date.now(), worker: '' });
    log('info', 'story done', { id: story.id, seconds: meta.total, render: meta.render });
    return 'done';
  } catch (e) {
    if ((signal && signal.aborted) || e.code === 'stopped') {
      await J.transition(story.id, state, 'queued', { worker: '', progress: 0 });
      return 'queued';
    }
    const code = { writing: 'aiFailed', voicing: 'voice', rendering: 'render', assembling: 'assemble' }[e.stage || state] || 'other';
    log('error', 'story failed', { id: story.id, stage: e.stage || state, error: String(e.message || e).slice(0, 500) });
    await J.fail(story.id, state, code);
    return 'failed';
  } finally {
    if (keepClips) await SF.saveClips(story.id, clips, fetched).catch(e => log('warn', 'story clips not kept', { id: story.id, error: String(e.code || e.name || 'error') }));
    SF.dropWork(work);
  }
}

export { VERSION_FILES, NEEDED_FILES } from './files.js';
/** Checked work (docs/decisions.md "Builders check their work"): the needed files (files.js NEEDED_FILES) that are not
 *  in a work folder, or are empty. [] when the version is complete. */
export function versionMissing(dir) {
  return SF.NEEDED_FILES.filter(f => { try { return fs.statSync(path.join(dir, f)).size === 0; } catch { return true; } });
}

/**
 * Make the change waiting on a finished story (docs/story-builder.md "Changing a story"). The new version is built in a
 * temporary folder while the old one keeps playing; only when it is complete are its files put over the old ones
 * (stories/files.js putVersion, the video last) and the row updated (J.finishRemake). A rewrite asks Claude first; every scene with a kept clip is reused; a failure
 * leaves the old video exactly as it was. -> 'done' (the story stays done either way) | 'queued' when stopped.
 */
export async function runRemake(story, { renderer, worker, signal = null, write = writeStory, quality = process.env.STORY_QUALITY || 'full', voice = null }) {
  const t0 = Date.now();
  const rm = J.remakeOf(story) || {};
  const before = { script: J.scriptOf(story), options: optionsOf(story) };
  const options = choiceFields(rm.options || {}, before.options);
  const work = SF.newWork(story.id), next = path.join(work, 'next'), clips = path.join(work, 'clips');
  let stage = 'writing', fetched = new Set(), keepClips = false;
  try {
    if (!before.script) throw Object.assign(new Error('no script to change'), { stage: 'writing' });
    // 1. the new words: Claude's rewrite, or the owner's own (checked when they were sent; checked again here)
    let script;
    if (rm.kind === 'rewrite') {
      const r = await write({ ...writeArgs(story, options), previous: before.script, note: rm.note || '' });
      if (!r.ok) { await J.failRemake(story.id, r.code); log('info', 'story change failed', { id: story.id, stage: 'writing', code: r.code }); return 'done'; }
      script = r.script;
    } else {
      const v = validateScript(rm.script || before.script);
      if (!v.ok) { await J.failRemake(story.id, 'invalid'); return 'done'; }
      script = v.script;
    }
    const q = QUALITY[quality] || QUALITY.full;
    const kept = await SF.keptClipKeys(story.id);
    const plan = planRemake({ kind: 'remake', before, after: { script, options, scenes: sceneVisuals(script, { id: story.id }) }, cached: kept, keyOf: s => sceneKey(s, q) });
    await J.remakeProgress(story.id, worker, WEIGHTS.writing[1]);
    // 2..6. into the work folder, reusing every kept clip
    stage = 'voicing';
    if (!renderer.assembles) fetched = await SF.fetchClips(story.id, clips, sceneKeys(script, { id: story.id, quality }), kept);
    keepClips = true;
    const res = await produce({
      id: story.id, script, locale: story.locale, workDir: next, clipCache: clips, renderer, quality, voice, narrator: options.voice, mood: options.music, signal,
      onStage: s => { stage = s; },
      onProgress: p => background('story progress', async () => await J.remakeProgress(story.id, worker, p)),
    });
    // Checked work: the new version is complete before anything is swapped, and the change is still wanted (not
    // dismissed or taken back meanwhile), so the video on the page always matches the words the row says it has.
    const missing = versionMissing(next);
    if (missing.length) throw Object.assign(new Error(`not on disk: ${missing.join(', ')}`), { stage: 'assembling' });
    if (((await J.get(story.id)) || {}).remake_status !== 'working') {
      log('info', 'story change dropped: no longer wanted', { id: story.id });
      return 'done';
    }
    // 7. swap in the new version, file by file (the video last), then the row
    stage = 'assembling';
    keepClips = false; await SF.saveClips(story.id, clips, fetched);
    await SF.putVersion(story.id, next);
    const meta = { ...res.meta, wallSeconds: Math.round((Date.now() - t0) / 1000), change: { kind: rm.kind, planned: plan.render.length, rendered: res.meta.render.rendered, reused: res.meta.render.reused } };
    const done = await J.finishRemake(story.id, { script, options, meta });
    if (done.ok && res.meta.clips && res.meta.clips.length) await SF.pruneKept(story.id, res.meta.clips);
    // Read back: the row says the new version (its title and words), and the files are there.
    const after = await J.get(story.id);
    if (!done.ok || !after || after.title !== script.title || (await SF.storedMissing(story.id)).length) log('warn', 'story change did not land as made', { id: story.id, finished: !!done.ok });
    log('info', 'story changed', { id: story.id, kind: rm.kind, rendered: res.meta.render.rendered, reused: res.meta.render.reused, share: done.share });
    return 'done';
  } catch (e) {
    if ((signal && signal.aborted) || e.code === 'stopped') {
      await J.requeueRemake(story.id);   // back in line, to be made again
      return 'queued';
    }
    const code = { writing: 'aiFailed', voicing: 'voice', rendering: 'render', assembling: 'assemble' }[e.stage || stage] || 'other';
    log('error', 'story change failed', { id: story.id, stage: e.stage || stage, error: String(e.message || e).slice(0, 500) });
    await J.failRemake(story.id, code);
    return 'done';
  } finally {
    if (keepClips) await SF.saveClips(story.id, clips, fetched).catch(e => log('warn', 'story clips not kept', { id: story.id, error: String(e.code || e.name || 'error') }));
    SF.dropWork(work);
  }
}
