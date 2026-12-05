// A Science or Math Lab activity (labkit) in real Chromium inside the production game frame (frameDocument + frameCsp,
// the real sandbox), on a stand-in for the play page. Used by the labkit browser tests and the screenshots; skipped
// when there is no Chromium.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromiumPath } from '../../scripts/chromium.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const exe = chromiumPath();
export const skip = !exe && !process.env.PLAYWRIGHT_BROWSERS_PATH ? 'no Chromium on this machine' : false;
export const SHOTS = process.env.LAB_SHOTS || '';
const HOST = 'http://game.invalid';
let browser;
export async function closeBrowser() { if (browser) { await browser.close(); browser = null; } }

/** Open an activity. o: { width, height, lang, theme, params, save, reduce } */
export async function open(slug, o = {}) {
  const { frameDocument, frameCsp, SANDBOX } = await import('../../server/services/frame.js');
  const { chromium } = await import('playwright-core');
  browser ||= await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] });
  const width = o.width || 1280, height = o.height || 820, lang = o.lang || 'en';
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: o.scale || 1, hasTouch: width < 700, isMobile: width < 700, colorScheme: o.theme === 'dark' ? 'dark' : 'light', reducedMotion: o.reduce ? 'reduce' : 'no-preference' });
  const init = {
    user: { displayName: 'Student', avatar: 'x', lang, dir: ['ar', 'he'].includes(lang) ? 'rtl' : 'ltr', isGuest: false },
    game: { id: 'g', title: slug, url: `${HOST}/play/${slug}` }, save: o.save || {}, canSave: true, tts: { langs: [] }, theme: o.theme || '',
    ...(o.params ? { params: o.params } : {}),
  };
  const doc = frameDocument(fs.readFileSync(path.join(ROOT, `seed-games/${slug}.html`), 'utf8'), init);
  const page = `<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="${SANDBOX}" src="${HOST}/frame"></iframe>
<script>window.__msgs = []; addEventListener('message', e => { const d = e.data; if (!d || d.brb !== 1) return; window.__msgs.push(d);
  if (d.type === 'brb:tts') e.source.postMessage({ brb: 1, type: 'brb:tts', id: d.id, ok: false, check: d.check === true, why: 'off' }, '*'); });</script>`;
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u === HOST + '/') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: page });
    if (u === HOST + '/frame') return route.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': frameCsp(HOST) }, body: doc });
    return route.abort();
  });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(HOST + '/');
  const frame = p.frames().find(f => f.url() === HOST + '/frame');
  await frame.waitForFunction(() => window.__brbTest && window.__brbTest.labState, null, { timeout: 60_000 });
  const state = () => frame.evaluate(() => window.__brbTest.labState());
  const inst = () => frame.evaluate(() => { const i = window.__brbTest.labInst(); return i && i.debug ? i.debug() : null; });
  const msgs = type => p.evaluate(t => window.__msgs.filter(m => m.type === t), type);
  const until = (fn, arg, timeout = 20_000) => frame.waitForFunction(fn, arg, { timeout });
  /** The frame's offset in the page, to turn stage coordinates into mouse coordinates. */
  const stageAt = async () => frame.evaluate(() => { const r = document.querySelector('.stage canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const drag = async (x1, y1, x2, y2) => {
    const s = await stageAt();
    await p.mouse.move(s.x + x1, s.y + y1); await p.mouse.down();
    for (let k = 1; k <= 8; k++) await p.mouse.move(s.x + x1 + ((x2 - x1) * k) / 8, s.y + y1 + ((y2 - y1) * k) / 8);
    await p.mouse.up();
  };
  const click = async (x, y) => { const s = await stageAt(); await p.mouse.click(s.x + x, s.y + y); };
  const shot = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(120); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
  const noSideScroll = () => frame.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  return { ctx, p, frame, state, inst, msgs, until, errors, drag, click, shot, noSideScroll };
}
