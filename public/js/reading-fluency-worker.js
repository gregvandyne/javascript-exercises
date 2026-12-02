// Reading fluency: the speech model, in a worker (docs/decisions.md "Reading fluency (2 Dec 2026)"). whisper-tiny.en (the
// timestamped export, q8, on WebAssembly) through transformers.js, both served from our own origin (/vendor/asr/,
// fetched and checked at build time: scripts/fetch-asr-assets.js): never Hugging Face, never a CDN. The model files are
// kept in the browser's cache after the first download (about 40 MB) so later readings start at once; the sound is not:
// each recording arrives here, is transcribed and goes out of scope with the call. Messages:
//   in   { type: 'load', assets }                    assets: the page's page-data asr (URLs on our origin)
//        { type: 'transcribe', id, samples, sampleRate }
//   out  { type: 'progress', fraction } | { type: 'loaded' } | { type: 'load-error', message }
//        { type: 'transcript', id, transcript: { text, words: [{ text, start, end }] } } | { type: 'transcribe-error', id, message }
const SAMPLE_RATE = 16000;
const CHUNK_LENGTH_S = 29;   // 30 gave every word the same time on some versions; 29 does not
const STRIDE_LENGTH_S = 5;
let loading = null;

function load(assets) {
  if (!loading) {
    loading = (async () => {
      const { env, pipeline } = await import(assets.transformers);
      // Our origin only: the model from /vendor/asr/models/, the runtime's WebAssembly from /vendor/asr/ort-*/.
      env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = assets.models;
      env.useBrowserCache = true; env.useWasmCache = false;
      env.backends.onnx.wasm.wasmPaths = { mjs: `${assets.ort}ort-wasm-simd-threaded.mjs`, wasm: `${assets.ort}ort-wasm-simd-threaded.wasm` };
      env.backends.onnx.wasm.proxy = false;
      return pipeline('automatic-speech-recognition', assets.model, {
        dtype: 'q8', device: 'wasm',
        // The bundled runtime's DequantizeLinear/MatMulNBits fusion trips over this export's tied decoder weights
        // ("Missing required scale"); the export is dynamically quantized, so the fusion buys nothing: it is off.
        session_options: { extra: { session: { disable_quant_qdq: '1' } } },
        progress_callback: info => { if (info && info.status === 'progress_total' && typeof info.progress === 'number') postMessage({ type: 'progress', fraction: info.progress / 100 }); },
      });
    })().catch(e => { loading = null; throw e; });
  }
  return loading;
}

/** Linear resample to the model's rate when the device recorded at another. */
function resample(samples, from, to) {
  if (from === to) return samples;
  const ratio = from / to, out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) { const pos = i * ratio, j = Math.floor(pos), t = pos - j; out[i] = samples[j] * (1 - t) + (samples[Math.min(j + 1, samples.length - 1)] ?? 0) * t; }
  return out;
}

let assets0 = null;
self.onmessage = async e => {
  const msg = e.data || {};
  if (msg.type === 'load') {
    assets0 = msg.assets;
    try { await load(assets0); postMessage({ type: 'loaded' }); } catch (err) { postMessage({ type: 'load-error', message: String((err && err.message) || err) }); }
  } else if (msg.type === 'transcribe') {
    try {
      const asr = await load(assets0);
      const out = await asr(resample(msg.samples, msg.sampleRate, SAMPLE_RATE), { return_timestamps: 'word', chunk_length_s: CHUNK_LENGTH_S, stride_length_s: STRIDE_LENGTH_S });
      const words = (out.chunks || []).map(c => ({ text: String(c.text || '').trim(), start: c.timestamp[0], end: c.timestamp[1] ?? c.timestamp[0] })).filter(w => w.text);
      postMessage({ type: 'transcript', id: msg.id, transcript: { text: String(out.text || '').trim(), words } });
    } catch (err) {
      postMessage({ type: 'transcribe-error', id: msg.id, message: String((err && err.message) || err) });
    }
  }
};
