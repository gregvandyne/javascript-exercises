// Reading fluency: the AudioWorklet that records one reading (public/js/reading-fluency-mic.js). It keeps the raw samples
// in memory on the audio thread while recording and reports the level about 20 times a second; on stop it hands the
// whole recording to the page once (transferred, not copied) and keeps nothing. Nothing here stores or sends sound.
const LEVEL_INTERVAL_SECONDS = 0.05;

class RecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false; this.chunks = []; this.sinceLevel = 0; this.peak = 0;
    this.port.onmessage = e => {
      if (e.data === 'start') { this.chunks = []; this.recording = true; }
      else if (e.data === 'stop') {
        this.recording = false;
        const total = this.chunks.reduce((n, c) => n + c.length, 0), out = new Float32Array(total);
        let offset = 0;
        for (const c of this.chunks) { out.set(c, offset); offset += c.length; }
        this.chunks = [];
        this.port.postMessage({ type: 'capture', samples: out, sampleRate }, [out.buffer]);
      } else if (e.data === 'drop') { this.recording = false; this.chunks = []; }
    };
  }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    if (this.recording) this.chunks.push(new Float32Array(input));
    for (let i = 0; i < input.length; i++) { const a = Math.abs(input[i]); if (a > this.peak) this.peak = a; }
    this.sinceLevel += input.length;
    if (this.sinceLevel >= sampleRate * LEVEL_INTERVAL_SECONDS) { this.port.postMessage({ type: 'level', level: this.peak }); this.sinceLevel = 0; this.peak = 0; }
    return true;
  }
}
registerProcessor('rf-recorder', RecorderProcessor);
