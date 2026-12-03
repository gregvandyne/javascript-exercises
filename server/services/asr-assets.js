// The reading fluency tool's speech runtime and model on our own origin (scripts/fetch-asr-assets.js writes them under
// public/vendor/asr/ at build time, with ASR.json last, only once every checksum matched; docs/decisions.md "Reading
// fluency (2 Dec 2026)"). The page is told where they are, or that they are not installed (then the teacher marks the
// errors by hand). Read again when ASR.json changes, so a fetch after start is picked up.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ASR_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/vendor/asr');
const BASE = '/vendor/asr/';
const SAFE = /^[A-Za-z0-9._@/-]{1,160}$/;
let cache = { mtime: -1, value: null };

/** -> { transformers (URL of transformers.min.js), ort (URL of the folder with the WASM), models (URL of the models
 *  folder), model (its name) } or null when the speech model is not installed. dir: for tests. */
export function asrAssets(dir = ASR_DIR) {
  const file = path.join(dir, 'ASR.json');
  let st; try { st = fs.statSync(file); } catch { return null; }
  if (dir === ASR_DIR && cache.mtime === st.mtimeMs) return cache.value;
  let value = null;
  try {
    const m = JSON.parse(fs.readFileSync(file, 'utf8'));
    const parts = [m.transformers, m.ort, m.models, m.model];
    const there = [m.transformers, m.ort, `${m.models}${m.model}/config.json`].every(p => SAFE.test(String(p || '')) && !String(p).includes('..') && fs.existsSync(path.join(dir, p)));
    if (parts.every(p => typeof p === 'string' && SAFE.test(p) && !p.includes('..')) && there) value = { transformers: BASE + m.transformers, ort: BASE + m.ort, models: BASE + m.models, model: m.model };
  } catch { value = null; }
  if (dir === ASR_DIR) cache = { mtime: st.mtimeMs, value };
  return value;
}
