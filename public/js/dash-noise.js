// Classroom dashboards, stage 2: the voice / noise meter (docs/decisions.md "Classroom dashboards, stage 2").
// The microphone is used in the teacher's browser only, and only after the teacher taps "Turn the mic on". Sound is
// turned into a loudness number with Web Audio (an AnalyserNode) many times a second, and that number is all this file
// keeps: audio is NEVER stored, recorded or sent anywhere. This module has no network calls of any kind and never
// creates a recorder (tests/unit/dash-stage2.test.js reads this file to check that).

/** Where each target zone ends, on the meter's 0-100 scale. */
export const ZONES = { silent: 18, whisper: 34, talk: 58, busy: 78 };
/** The loudness scale, in dBFS: FLOOR is the bottom of the meter (0), CEIL the top (100). Normal talking near the
 *  computer (about -36 dBFS) sits mid-scale; a quiet room (about -50) is in Silent; a busy room (about -26) is near
 *  the top. More sensitive than the first meter (the square root of the RMS of 8-bit samples), which left talk low on
 *  the bar and read a quiet room as nothing at all (Greg, 4 Dec 2026). */
export const FLOOR_DB = -60, CEIL_DB = -12;
/** Loudness 0-100 from time-domain samples: floats in -1..1 (getFloatTimeDomainData), or bytes 0-255 with 128 as
 *  silence (getByteTimeDomainData). The RMS with its offset removed, in decibels, on the FLOOR..CEIL scale. */
export function levelOf(samples) {
  const n = samples.length; if (!n) return 0;
  const bytes = samples instanceof Uint8Array, at = i => (bytes ? (samples[i] - 128) / 128 : samples[i]);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += at(i);
  mean /= n;
  let sum = 0;
  for (let i = 0; i < n; i++) { const v = at(i) - mean; sum += v * v; }
  const rms = Math.sqrt(sum / n);
  if (rms <= 0) return 0;
  const db = 20 * Math.log10(rms);
  return Math.max(0, Math.min(100, Math.round((db - FLOOR_DB) / (CEIL_DB - FLOOR_DB) * 100)));
}
/** The bar's next value: it rises quickly to a new sound and falls back slowly, so a voice shows at once. */
export const smoothed = (prev, level) => prev + (level - prev) * (level > prev ? 0.45 : 0.08);

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
/** A label that never changes width (Greg, 4 Dec 2026: "Too loud!" and "Nice and calm" made the line rewrap and the
 *  button jump): every text it can show sits in the same grid cell, the one shown visible and the rest hidden but still
 *  taking room, so it is always as wide as its longest text. -> set(key) shows that text ('' shows none). */
function steady(box, texts) {
  const stack = el('span', 'dw-steady');   // inside box, so a button or chip keeps its own display
  box.append(stack);
  const spans = {};
  for (const [k, v] of Object.entries(texts)) { const sp = el('span', null, v); sp.dataset.k = k; stack.append(sp); spans[k] = sp; }
  return key => { for (const [k, sp] of Object.entries(spans)) sp.toggleAttribute('data-on', k === key); };
}

export function noise(body, s, ctx) {
  const W = ctx.type.words, top = ZONES[s.zone] || ZONES.talk;
  body.classList.add('dw-noise');
  const status = el('div', 'dw-noise-status');
  const chip = el('span', 'chip-s dw-micchip');
  const chipSays = steady(chip, { off: W.off, on: `🔴 ${W.on}` }); chipSays('off');
  const face = el('span', 'dw-noise-face'); face.setAttribute('aria-hidden', 'true');
  const word = el('span', 'dw-noise-word');
  const wordSays = steady(word, { quiet: W.quiet, ok: W.ok, loud: W.loud });
  status.append(chip, face, word);
  const meter = el('div', 'dw-meter');
  meter.setAttribute('role', 'meter'); meter.setAttribute('aria-valuemin', '0'); meter.setAttribute('aria-valuemax', '100'); meter.setAttribute('aria-valuenow', '0');
  meter.setAttribute('aria-label', ctx.type.name);
  const zone = el('span', 'dw-meter-zone'); zone.style.inlineSize = `${top}%`;
  const fill = el('span', 'dw-meter-fill');
  meter.append(zone, fill);
  const btn = el('button', 'btn btn-sm btn-primary dw-micbtn'); btn.type = 'button';
  const btnSays = steady(btn, { start: `🎤 ${W.start}`, stop: `⏹ ${W.stop}` }); btnSays('start');
  const note = el('p', 'dw-note small muted', W.note);
  // Why the meter cannot start (the mic is blocked): its own line, so the status line never rewraps for it.
  const msg = el('p', 'dw-noise-msg small'); msg.hidden = true; msg.setAttribute('role', 'status');
  status.append(btn);   // the mic chip, the level in words and the on/off button share one line, each a steady width
  body.append(status, msg, meter, note);

  let stream = null, audio = null, raf = 0, smooth = 0, lastSay = '';
  function show(level) {
    smooth = smoothed(smooth, level);
    const v = Math.round(smooth);
    fill.style.inlineSize = `${v}%`;
    meter.setAttribute('aria-valuenow', String(v));
    const state = v > top ? 'loud' : v > top * 0.7 ? 'ok' : 'quiet';
    meter.dataset.state = state;
    face.textContent = state === 'loud' ? '🙉' : state === 'ok' ? '🙂' : '😌';
    wordSays(state);
    if (state !== lastSay) { lastSay = state; meter.setAttribute('aria-valuetext', `${v} · ${W[state]}`); }
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (stream) for (const tr of stream.getTracks()) tr.stop();
    stream = null;
    if (audio) audio.close().catch(() => {});
    audio = null; smooth = 0;
    chipSays('off'); chip.classList.remove('is-on');
    btnSays('start'); btn.classList.add('btn-primary');
    fill.style.inlineSize = '0%'; meter.setAttribute('aria-valuenow', '0'); delete meter.dataset.state;
    face.textContent = ''; wordSays('');
  }
  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
    } catch { msg.textContent = W.denied; msg.hidden = false; stream = null; return; }
    msg.hidden = true;
    audio = new (window.AudioContext || window.webkitAudioContext)();
    const src = audio.createMediaStreamSource(stream);
    const an = audio.createAnalyser(); an.fftSize = 1024;
    src.connect(an);   // never connected to the speakers or to anything that keeps sound
    // Float samples where the browser has them (finer than bytes, so a quiet room still reads), else bytes.
    const float = typeof an.getFloatTimeDomainData === 'function';
    const buf = float ? new Float32Array(an.fftSize) : new Uint8Array(an.fftSize);
    chipSays('on'); chip.classList.add('is-on');
    btnSays('stop'); btn.classList.remove('btn-primary');
    const loop = () => { if (float) an.getFloatTimeDomainData(buf); else an.getByteTimeDomainData(buf); show(levelOf(buf)); raf = requestAnimationFrame(loop); };
    loop();
    ctx.say(W.on);
  }
  btn.addEventListener('click', () => { if (stream) { stop(); ctx.say(W.off); } else start(); });
  // The mic turns off when the tab is hidden or the widget goes away.
  const onHide = () => { if (document.hidden && stream) stop(); };
  document.addEventListener('visibilitychange', onHide);
  return { destroy() { stop(); document.removeEventListener('visibilitychange', onHide); } };
}
