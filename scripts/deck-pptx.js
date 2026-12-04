// One course step's slide deck as an editable PowerPoint file (services/deck-pptx.js lays it out, in a theme from
// services/deck-theme.js). Teachers get the same file from Download as PowerPoint on the step's page, made in their
// browser (public/js/deck-download.js); this script is for trying layouts and themes.
//   node scripts/deck-pptx.js <course> <step> [out.pptx] [--theme=oomba|futuristic|chalkboard|playful|minimal]
//   node scripts/deck-pptx.js number-quest explorer-1.2
//   node scripts/deck-pptx.js cs-quest 1b-0.1 /tmp/welcome.pptx --theme=chalkboard
// Pictures are rasterised to PNG in headless Chromium (playwright-core, as services/snapshot.js uses): a screenshot is
// cut to the slide's view, a drawn diagram is the course page's own SVG (views/courses.js visualSvg) at the frame the
// page shows, in the site's font. A story stage (an animated scene) gives only its cast, in a row; a scene with no cast
// gives no picture.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.BRB_SILENT = '1';
if (process.env.COURSES === undefined) process.env.COURSES = '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { getCourse, getStep } = await import('../server/services/courses.js');
const { visualSvg, frameOf } = await import('../server/views/courses.js');
const { tEn } = await import('../server/i18n/index.js');
const { deckPptx } = await import('../server/services/deck-pptx.js');
const { themeFor, themeSvg, PRESET_IDS } = await import('../server/services/deck-theme.js');
const { config } = await import('../server/config.js');

const args = process.argv.slice(2), themeArg = (args.find(a => a.startsWith('--theme=')) || '').slice(8);
const [slug, key, outArg] = args.filter(a => !a.startsWith('--'));
const course = getCourse(slug || ''), step = course && getStep(course, key);
if (!step || (themeArg && !PRESET_IDS.includes(themeArg))) { console.error(`usage: node scripts/deck-pptx.js <course> <step> [out.pptx] [--theme=${PRESET_IDS.join('|')}]   e.g. number-quest explorer-1.2`); process.exit(1); }
const theme = themeFor(themeArg ? { preset: themeArg } : null);
const out = path.resolve(outArg || `${slug}-${key}.pptx`);

const font = fs.readFileSync(path.join(ROOT, 'public/fonts/bricolage-grotesque-latin-opsz-normal.woff2')).toString('base64');
const MAX_W = 1800;

const { chromium } = await import('playwright-core');
const browser = await chromium.launch({ ...(config.chromiumPath ? { executablePath: config.chromiumPath } : {}), args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setContent('<!doctype html><title>raster</title>');

/** Draw an image (a data: URL) to a canvas, cut to crop (in % of the image, or null), at most MAX_W wide -> PNG. */
const raster = (src, crop, width) => page.evaluate(async ({ src, crop, width, MAX_W }) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const nw = img.naturalWidth, nh = img.naturalHeight;
  const [vx, vy, vw, vh] = crop || [0, 0, 100, 100];
  const sx = nw * vx / 100, sy = nh * vy / 100, sw = nw * vw / 100, sh = nh * vh / 100;
  const w = Math.round(Math.min(width || sw, MAX_W)), h = Math.round(w * sh / sw);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return { data: c.toDataURL('image/png').replace(/^data:/, ''), w, h };
}, { src, crop, width, MAX_W });

async function picture(s) {
  if (s.visual) {
    const f = frameOf(s);
    const w = 1600, h = Math.round(w * f.fh / 100);
    const style = `<style>@font-face{font-family:B;src:url(data:font/woff2;base64,${font}) format('woff2')}text{font-family:B,Arial,sans-serif}</style>`;
    const svg = themeSvg(String(visualSvg(s.visual, f)), theme).replace(/^<svg /, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `).replace(/(<svg[^>]*>)/, `$1${style}`);
    return raster(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, null, w);
  }
  if (s.img) {
    const file = path.join(ROOT, 'public/img', `${s.img}.webp`);
    if (!fs.existsSync(file)) return null;
    return raster(`data:image/webp;base64,${fs.readFileSync(file).toString('base64')}`, s.view || null, null);
  }
  // A story stage with a cast: the characters in a row, as the stage brings them on (the scene itself is animated).
  const chars = (s.story && s.story.chars) || [];
  if (chars.length) {
    const srcs = chars.map(id => `data:image/webp;base64,${fs.readFileSync(path.join(ROOT, 'public/img/csq/chars', `${id}.webp`)).toString('base64')}`);
    return page.evaluate(async srcs => {
      const imgs = await Promise.all(srcs.map(async src => { const i = new Image(); i.src = src; await i.decode(); return i; }));
      const H = 600, gap = 60, ws = imgs.map(i => i.naturalWidth * H / i.naturalHeight);
      const c = document.createElement('canvas');
      c.width = Math.round(ws.reduce((a, b) => a + b, 0) + gap * (imgs.length - 1)); c.height = H;
      let x = 0;
      imgs.forEach((i, k) => { c.getContext('2d').drawImage(i, x, 0, ws[k], H); x += ws[k] + gap; });
      return { data: c.toDataURL('image/png').replace(/^data:/, ''), w: c.width, h: c.height };
    }, srcs);
  }
  return null;
}

try {
  const buf = await deckPptx(step, { course: { title: tEn(`${course.key}.title`) }, picture, theme });
  fs.writeFileSync(out, buf);
  console.log(`${out}: ${step.slides.length + 1} slides, ${Math.round(buf.length / 1024)} KB`);
} finally {
  await browser.close();
}
