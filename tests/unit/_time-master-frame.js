// Time Master in real Chromium inside the production game frame (frameDocument + frameCsp, the real sandbox), on a
// stand-in for the play page that answers the SDK's messages (save a set, find a code, print, copy, the AI voice).
// Used by the time-master browser tests and the screenshots; skipped when there is no Chromium.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromiumPath } from '../../scripts/chromium.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const exe = chromiumPath();
export const skip = !exe && !process.env.PLAYWRIGHT_BROWSERS_PATH ? 'no Chromium on this machine' : false;
export const HTML = () => fs.readFileSync(path.join(ROOT, 'seed-games/time-master.html'), 'utf8');
export const SHOTS = process.env.TM_SHOTS || '';
const HOST = 'http://game.invalid';
export const SETID = 's-abcdefghjk';
let browser;
export async function closeBrowser() { if (browser) { await browser.close(); browser = null; } }

/**
 * Open the game. o: { width, height, lang, theme, set (BRB.questionSet), save, canAssign, print, mySets, voice (the AI
 * voice says yes), guest, params, reduce }
 */
export async function open(o = {}) {
  const { frameDocument, frameCsp, SANDBOX } = await import('../../server/services/frame.js');
  const { vendorFile } = await import('../../server/services/snapshot.js');
  const { chromium } = await import('playwright-core');
  browser ||= await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] });
  const width = o.width || 1280, height = o.height || 900, lang = o.lang || 'en';
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, isMobile: width < 700, colorScheme: o.theme === 'dark' ? 'dark' : 'light', reducedMotion: o.reduce ? 'reduce' : 'no-preference' });
  const init = {
    user: { displayName: 'Student', avatar: 'x', lang, dir: ['ar', 'he'].includes(lang) ? 'rtl' : 'ltr', isGuest: !!o.guest },
    game: { id: 'g', title: 'Time Master', url: `${HOST}/play/time-master` }, save: o.save || {}, canSave: !o.guest,
    tts: { langs: o.voice ? [lang] : [] }, theme: o.theme || '',
    ...(o.set ? { set: o.set } : {}), ...(o.canAssign ? { canAssign: true } : {}), ...(o.print ? { print: true } : {}), ...(o.mySets ? { mySets: true } : {}),
    ...(o.params ? { params: o.params } : {}),
  };
  const doc = frameDocument(HTML(), init);
  const page = `<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="${SANDBOX}" src="${HOST}/frame"></iframe>
<script>window.__msgs = []; window.__sets = ${JSON.stringify(o.sets || [])}; addEventListener('message', e => { const d = e.data; if (!d || d.brb !== 1) return; window.__msgs.push(d);
  const back = m => e.source.postMessage(Object.assign({ brb: 1 }, m), '*');
  if (d.type === 'brb:tts') back({ type: 'brb:tts', id: d.id, ok: ${o.voice ? 'd.check === true' : 'false'}, check: d.check === true, why: 'off' });
  if (d.type === 'brb:set-save') back({ type: 'brb:set-saved', id: d.id, set: '${SETID}' });
  if (d.type === 'brb:set-find') back(d.code.replace(/[^a-z0-9]/gi, '').toLowerCase() === 'abcdefghjk' ? { type: 'brb:set-found', id: d.id, set: '${SETID}', items: window.__setItems } : { type: 'brb:set-found', id: d.id, error: 'none' });
  if (d.type === 'brb:print') back({ type: 'brb:printed', id: d.id, ok: true });
  if (d.type === 'brb:copy') back({ type: 'brb:copied', id: d.id, ok: true });
  if (d.type === 'brb:sets') back(d.op === 'list' ? { type: 'brb:sets-done', id: d.id, sets: window.__sets } : { type: 'brb:sets-done', id: d.id, ok: true });
}); window.__setItems = ${JSON.stringify(o.set && o.set.items ? o.set.items : [{ b: '35', p: ['l2'], n: 4, s: 7 }])};</script>`;
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u === HOST + '/') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: page });
    if (u === HOST + '/frame') return route.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': frameCsp(HOST) }, body: doc });
    const f = u.startsWith(HOST + '/vendor/') && vendorFile(u);
    if (f) return route.fulfill({ status: 200, headers: { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream', 'access-control-allow-origin': '*' }, body: fs.readFileSync(f) });
    return route.abort();
  });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto(HOST + '/');
  const frame = p.frames().find(f => f.url() === HOST + '/frame');
  await frame.waitForFunction(() => window.__brbTest && window.__brbTest.tmState, null, { timeout: 60_000 });
  const state = () => frame.evaluate(() => window.__brbTest.tmState());
  const msgs = type => p.evaluate(t => window.__msgs.filter(m => m.type === t), type);
  const until = (fn, arg, timeout = 20_000) => frame.waitForFunction(fn, arg, { timeout });
  const screenIs = want => until(w => window.__brbTest.tmState().screen === w, want);
  const shot = async name => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    const h = await frame.evaluate(() => Math.max(document.documentElement.scrollHeight, innerHeight));
    await p.setViewportSize({ width, height: Math.min(4000, h) });
    await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(SHOTS, `${name}.png`) });
    await p.setViewportSize({ width, height });
  };
  const noSideScroll = () => frame.evaluate(() => {
    const w = document.documentElement.clientWidth;
    // a scene's pictures fly in from outside its box while they play; the box clips them (overflow: hidden)
    const wide = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1) && getComputedStyle(e).position !== 'fixed' && !e.closest('.tm-scene'); }).map(e => String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className) || e.tagName).slice(0, 5);
    return { ok: document.documentElement.scrollWidth <= w + 1 && !wide.length, wide, sw: document.documentElement.scrollWidth, w };
  });
  /** A real pointer drag on the clock: from the middle-ish start to an angle (degrees from 12) at radius r (0 to 1). */
  const dragClock = async (sel, fromDeg, toDeg, { r = 0.7, steps = 8, touch = false, fromR } = {}) => {
    const box = await frame.locator(sel).first().boundingBox();
    const at = (deg, rr) => ({ x: box.x + box.width / 2 + Math.sin(deg * Math.PI / 180) * rr * box.width / 2 * 0.94, y: box.y + box.height / 2 - Math.cos(deg * Math.PI / 180) * rr * box.height / 2 * 0.94 });
    const a = at(fromDeg, fromR || r);
    await p.mouse.move(a.x, a.y); await p.mouse.down();
    for (let i = 1; i <= steps; i++) { const d = fromDeg + (toDeg - fromDeg) * i / steps, q = at(d, r); await p.mouse.move(q.x, q.y); }
    await p.mouse.up();
    void touch;
  };
  return { ctx, p, frame, state, msgs, until, screenIs, errors, shot, noSideScroll, dragClock };
}
