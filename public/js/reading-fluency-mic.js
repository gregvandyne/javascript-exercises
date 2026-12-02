// Reading fluency: the microphone (docs/decisions.md "Reading fluency (2 Dec 2026)", the owner's exception to the site's
// "loudness only" rule). Opened only on the tool's page (the only page whose Permissions-Policy allows it), only after
// the Start tap, for one reading: getUserMedia and an AudioWorklet at 16 kHz (the speech model's rate; a device that
// refuses 16 kHz records at its own rate and the transcriber resamples). The sound stays in this page's memory until it
// is transcribed, then the page drops it: it is never uploaded, never put in IndexedDB, localStorage or the Cache API.
export const SAMPLE_RATE = 16000;

/** Open the microphone. onLevel(0..1) while it is open. -> { start(), stop() -> Promise<{ samples, sampleRate }>,
 *  close() }. Rejects with the browser's error (NotAllowedError: blocked; NotFoundError: no microphone; ...). */
export async function openMic(onLevel, workletUrl) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  let context;
  try { context = new AudioContext({ sampleRate: SAMPLE_RATE }); } catch { context = new AudioContext(); }
  const stopTracks = () => { for (const tr of stream.getTracks()) tr.stop(); };
  try { await context.audioWorklet.addModule(workletUrl); } catch (e) { void context.close(); stopTracks(); throw e; }
  const source = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'rf-recorder');
  let resolveCapture = null;
  node.port.onmessage = e => {
    if (e.data.type === 'level') onLevel(Math.min(1, e.data.level));
    else if (e.data.type === 'capture' && resolveCapture) { const r = resolveCapture; resolveCapture = null; r({ samples: e.data.samples, sampleRate: e.data.sampleRate }); }
  };
  // A worklet with no output connection still runs, so nothing is played to the speakers.
  source.connect(node);
  if (context.state === 'suspended') await context.resume();
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    try { node.port.postMessage('drop'); } catch { /* already gone */ }
    node.port.onmessage = null; source.disconnect(); node.disconnect(); stopTracks(); void context.close();
  };
  return {
    start: () => node.port.postMessage('start'),
    stop: () => new Promise(resolve => { resolveCapture = resolve; node.port.postMessage('stop'); }),
    close,
  };
}
