// The Voice meter's status line holds still (public/js/dash-noise.js steady; Greg, 4 Dec 2026): as the room goes from
// calm to loud and back, and the mic on and off, the chip, the words, the button and the bar never move or rewrap, at a
// narrow, a middle and a wide widget. A fake microphone (an oscillator through Web Audio) plays each loudness. Skipped
// with no Chromium. NOISE_SHOTS=<dir> saves a picture of each state.
import './_setup.js';
process.env.BRB_DATA_DIR = (await import('node:os')).tmpdir() + '/brb-noise-steady-' + process.pid;
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { createApp } = await import('../../server/app.js');
const { tEn } = await import('../../server/i18n/index.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }); } }

test('the chip, the words, the button and the bar never move as the loudness changes or the mic goes on and off', async t => {
  if (!pw) return t.skip('needs Playwright');
  let browser; try { browser = await launch(); } catch { return t.skip('no Chromium'); }
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const words = Object.fromEntries(['start', 'stop', 'on', 'off', 'denied', 'quiet', 'ok', 'loud', 'note'].map(k => [k, tEn(`dash.w.noise.${k}`)]));
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    const problems = []; page.on('pageerror', e => problems.push(String(e)));
    await page.goto(`${base}/robots.txt`);
    await page.evaluate(async ({ base, words }) => {
      document.head.innerHTML = `<link rel="stylesheet" href="${base}/css/app.css"><link rel="stylesheet" href="${base}/css/dash.css">`;
      document.body.innerHTML = '<div id="box" class="dw-body" style="container-type:size;inline-size:360px;block-size:320px"></div>';
      await new Promise(r => setTimeout(r, 300));
      // A fake microphone: an oscillator whose loudness the test sets (window.setLoud).
      const ac = new AudioContext(), osc = ac.createOscillator(), gain = ac.createGain();
      osc.frequency.value = 300; osc.connect(gain); osc.start(); gain.gain.value = 0;
      window.setLoud = db => { gain.gain.value = db === null ? 0 : Math.pow(10, db / 20) * Math.SQRT2; };
      // (a fresh stream each time: turning the mic off stops the last one's track, as a real mic's)
      navigator.mediaDevices.getUserMedia = async () => { const dest = ac.createMediaStreamDestination(); gain.connect(dest); return dest.stream; };
      const { noise } = await import(`${base}/js/dash-noise.js`);
      noise(document.getElementById('box'), { zone: 'talk' }, { type: { words, name: 'Voice meter' }, say: () => {} });
      // The site's font swaps in when it arrives (font-display: swap): measure only once it is here, or the first
      // measurement is in the fallback font and every later one looks moved (a slow machine).
      await document.fonts.load('800 16px "Bricolage Grotesque"'); await document.fonts.load('700 16px "Bricolage Grotesque"');
      await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, { base, words });
    const where = () => page.evaluate(() => {
      const r = sel => { const b = document.querySelector(sel).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width)]; };
      return { chip: r('.dw-micchip'), word: r('.dw-noise-word'), btn: r('.dw-micbtn'), meter: r('.dw-meter'), state: document.querySelector('.dw-meter').dataset.state || 'off' };
    });
    for (const width of [260, 360, 520]) {
      await page.evaluate(w => { document.getElementById('box').style.inlineSize = `${w}px`; }, width);
      const off = await where();
      await page.click('.dw-micbtn');
      const seen = {};
      for (const db of [-70, -36, -10, -36, -70, -10]) {
        await page.evaluate(d => window.setLoud(d), db);
        await page.waitForTimeout(700);
        const at = await where();
        seen[at.state] = true;
        if (process.env.NOISE_SHOTS) await page.locator('#box').screenshot({ path: `${process.env.NOISE_SHOTS}/noise-${width}-${at.state}.png` });
        for (const k of ['chip', 'word', 'btn', 'meter']) assert.deepEqual(at[k], off[k], `${width}px, ${at.state}: the ${k} has not moved`);
      }
      assert.ok(seen.quiet && seen.loud, `${width}px: both calm and too loud were shown (${Object.keys(seen)})`);
      await page.click('.dw-micbtn');
      const after = await where();
      for (const k of ['chip', 'word', 'btn', 'meter']) assert.deepEqual(after[k], off[k], `${width}px: off again, the ${k} is back where it was`);
    }
    // Only the current words are visible.
    await page.click('.dw-micbtn'); await page.evaluate(() => window.setLoud(-10)); await page.waitForTimeout(700);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.dw-noise-word .dw-steady > span')].filter(s => getComputedStyle(s).visibility === 'visible').map(s => s.textContent)), [words.loud]);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close(); server.close();
  }
});
