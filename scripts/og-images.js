// Share pictures (Open Graph / Twitter cards, 1200x630) for the home page, /teachers, the parent pages and each launch
// game: public/og/site.jpg, teachers.jpg, teachers-live.jpg, teachers-host.jpg, teachers-manipulatives.jpg, teachers-figures.jpg, teachers-class-screen.jpg, plans.jpg, parents.jpg, parents-<guide>.jpg, ages-<min>-<max>.jpg, research.jpg, compliance.jpg and <slug>.jpg. Built from the brand (server/views/brand.js, the
// Bricolage font, the brand colors) and the launch games' cover screenshots (public/covers, `npm run covers`); the teacher
// cards show the real screens of the teaching tools instead (public/img/how, `npm run how-shots`). No prices on any card.
// Never made for a game a child built: those pages are not indexed and show no share picture.
//
// Usage: node scripts/og-images.js            (run again after `npm run covers` or a brand change)
//        node scripts/og-images.js parents.jpg  (only the named pictures)
// Needs the Playwright Chromium (pre-installed at /opt/pw-browsers in our cloud sandboxes, or `npx playwright install chromium`).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { appMark, wordmark } from '../server/views/brand.js';
import { chromiumPath } from './chromium.js';
import { LABS } from '../labkit/registry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'og');
const COVERS = path.join(ROOT, 'public', 'covers');
const EXE = chromiumPath();   // BRB_CHROMIUM, else the pre-installed Chromium, else Playwright's own (scripts/chromium.js)
const INK = '#141414', CREAM = '#FFFDF2', MINT = '#66C792', SPARK = '#FFD23F', LEAF = '#1F9D63';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const font = dataUrl(path.join(ROOT, 'public/fonts/bricolage-grotesque-latin-opsz-normal.woff2'), 'font/woff2');
const cover = slug => dataUrl(path.join(COVERS, `${slug}.jpg`), 'image/jpeg');
/** A real screen of the site (public/img/how, light theme): a desktop capture or a phone capture. */
const how = (slug, kind) => dataUrl(path.join(ROOT, 'public', 'img', 'how', `${slug}-${kind === 'phone' ? 'p-780' : 'd-1024'}.webp`), 'image/webp');
const seed = slug => JSON.parse(fs.readFileSync(path.join(ROOT, 'seed-games', `${slug}.json`), 'utf8'));

const CSS = `@font-face{font-family:B;src:url(${font}) format('woff2');font-weight:200 800}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;font-family:B,system-ui,sans-serif;color:${INK};background:${CREAM}}
.card{position:relative;width:1200px;height:630px;display:grid;grid-template-columns:1fr 470px;align-items:center;padding:56px 64px;gap:32px;
  background:radial-gradient(circle at 92% 8%, ${SPARK} 0 120px, transparent 121px), radial-gradient(circle at 105% 105%, ${MINT} 0 260px, transparent 261px), ${CREAM}}
.brand{display:flex;align-items:center;gap:16px;margin-bottom:28px}
.brand .appmark{width:76px;height:76px}
.appmark .am-bg{fill:${MINT}} .appmark .am-eyes{fill:none;stroke:${INK}} .appmark .am-pupils{fill:${INK}} .appmark .am-spark{fill:${SPARK};stroke:${INK}}
.brand .wordmark{height:46px;color:${INK}} .wordmark .spark{fill:${SPARK};stroke:${INK}}
.brand b{font-size:34px;font-weight:700;letter-spacing:-.01em;margin-top:6px}
h1{font-size:68px;line-height:1.02;font-weight:800;letter-spacing:-.03em}
.kicker{display:inline-block;margin-bottom:18px;padding:8px 18px;border-radius:999px;background:${INK};color:${CREAM};font-size:24px;font-weight:700}
.sub{margin-top:22px;font-size:28px;font-weight:600;color:#333}
.pills{display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}
.pills span{padding:8px 16px;border-radius:999px;background:#fff;border:3px solid ${INK};font-size:22px;font-weight:700}
.stack{position:relative;height:520px}
.stack img{position:absolute;width:250px;height:333px;object-fit:cover;object-position:top;border-radius:22px;border:6px solid #fff;box-shadow:0 18px 40px rgba(20,20,20,.28)}
.stack img:nth-child(1){left:0;top:120px;transform:rotate(-8deg)}
.stack img:nth-child(2){left:110px;top:30px;transform:rotate(2deg);z-index:2}
.stack img:nth-child(3){left:215px;top:150px;transform:rotate(9deg);z-index:3}
.one{display:flex;justify-content:center}
.one img{width:330px;height:440px;object-fit:cover;object-position:top;border-radius:26px;border:8px solid #fff;box-shadow:0 22px 50px rgba(20,20,20,.3);transform:rotate(3deg)}
.url{position:absolute;left:64px;bottom:40px;font-size:24px;font-weight:700;color:${LEAF}}
.card.screens{grid-template-columns:500px 1fr;padding-right:0;gap:28px}
.card.screens h1{font-size:54px;line-height:1.03}
.shots{position:relative;height:520px}
.shots .lap{position:absolute;left:0;top:80px;width:540px;border-radius:18px;border:7px solid ${INK};box-shadow:0 22px 50px rgba(20,20,20,.3)}
.shots .ph{position:absolute;left:420px;top:150px;width:160px;border-radius:24px;border:7px solid ${INK};box-shadow:0 22px 50px rgba(20,20,20,.3)}
/* side: the phone beside the board, never over it (a board whose code and buttons must stay readable, as on /teachers/live). */
.shots.side .lap{width:452px;top:96px}
.shots.side .ph{left:470px;top:120px;width:128px}`;

const brand = () => `<div class="brand">${appMark()}${wordmark()}<b>Academy</b></div>`;
const page = inner => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${inner}</body></html>`;

const CARDS = [
  { file: 'site.jpg', html: page(`<div class="card"><div>${brand()}<h1>Fun learning games for kids</h1><p class="sub">Play free in the browser, and build your own games with AI.</p><div class="pills"><span>Grades K–8</span><span>No ads</span><span>Free</span></div></div>
    <div class="stack"><img src="${cover('castle-clash')}"><img src="${cover('sum-racer')}"><img src="${cover('word-hunt')}"></div><p class="url">oomba.ai</p></div>`) },
  // The teacher pages: the real screens of the tools (a desktop capture with a phone beside it), not game covers.
  ...[
    { file: 'teachers.jpg', kicker: 'For teachers', h1: 'One screen to run your class. Games to make it stick.', pills: ['Class dashboards', 'Math manipulatives', 'Live games'], lap: 'dash-teacher', phone: 'dash-student', url: 'oomba.ai/teachers' },
    { file: 'teachers-live.jpg', kicker: 'Live activities in the Hub', h1: 'Start a live activity from your class Hub. Everyone plays together.', pills: ['Code or QR', 'Any device', 'Grades K–8'], h1Size: 46, lap: 'hub-live', phone: 'live-play', side: true, url: 'oomba.ai/teachers/live' },
    { file: 'teachers-host.jpg', kicker: 'Host a live activity', h1: 'Open your class Hub, start a live activity, play together.', pills: ['Code or QR', 'Any device', 'Grades K–8'], h1Size: 50, lap: 'hub-pick', phone: 'live-play', side: true, url: 'oomba.ai/teachers/host' },
    // The public tool pages (routes/teachers.js toolPage): what each tool's page leads with, the tool on a laptop and a
    // student's (or the teacher's) phone beside it.
    { file: 'teachers-manipulatives.jpg', kicker: 'Free for every teacher', h1: 'Hands-on math tools on the board and every desk.', pills: ['Clocks', 'Fraction bars', 'Live rooms'], h1Size: 50, lap: 'tools-live', phone: 'tools-student', side: true, url: 'oomba.ai/teachers/manipulatives' },
    { file: 'teachers-figures.jpg', kicker: 'Free for every teacher', h1: 'Worksheets and tests with figures drawn to scale.', pills: ['Answer keys', 'Print or assign'], h1Size: 46, lap: 'tools-figures', phone: 'tools-figures', side: true, url: 'oomba.ai/teachers/figures' },
    { file: 'teachers-class-screen.jpg', kicker: 'Comes with every class', h1: 'Your class dashboard on the board.', pills: ['Timers', 'The schedule', 'Class jobs'], lap: 'dash-teacher', phone: 'dash-student', side: true, url: 'oomba.ai/teachers/class-screen' },
    { file: 'plans.jpg', kicker: 'Plans for teachers and schools', h1: 'Free for every class. More when you want it.', pills: ['Free plan', 'Teacher plan', 'Schools and districts'], lap: 'teachers-gradebook', phone: 'teachers-student', url: 'oomba.ai/plans' },
  ].map(c => ({ file: c.file, html: page(`<div class="card screens"><div>${brand()}<span class="kicker">${esc(c.kicker)}</span><h1${c.h1Size ? ` style="font-size:${c.h1Size}px"` : ''}>${esc(c.h1)}</h1><div class="pills">${c.pills.map(p => `<span>${esc(p)}</span>`).join('')}</div></div>
    <div class="shots${c.side ? ' side' : ''}"><img class="lap" src="${how(c.lap, 'desk')}" alt=""><img class="ph" src="${how(c.phone, 'phone')}" alt=""></div><p class="url">${esc(c.url)}</p></div>`) })),
  ...[
    { file: 'parents.jpg', kicker: 'For parents', h1: 'Fun learning games for K–8 kids, safe by design', pills: ['Free', 'No ads', 'No stranger chat'], covers: ['word-hunt', 'sum-racer', 'castle-clash'], url: 'oomba.ai/parents' },
    { file: 'parents-ai-builder-safety.jpg', kicker: 'For parents', h1: 'Is the AI Builder safe for my child?', pills: ['What it sees', 'The rules it follows'], covers: ['hero-of-sunvale', 'loop-lab', 'munch-maze'], url: 'oomba.ai/parents' },
    { file: 'parents-safety-and-screen-time.jpg', kicker: 'A parent’s guide', h1: 'Good screen time for kids 5–14', pills: ['No ads', 'Nothing to buy', 'A checklist'], covers: ['shark-plank', 'word-peek', 'beat-lanes'], url: 'oomba.ai/parents' },
    { file: 'ages-5-7.jpg', kicker: 'Ages 5 to 7', h1: 'Free learning games for 5, 6 and 7 year olds', pills: ['Read aloud', 'First sums', 'Sight words'], covers: ['word-trail', 'shark-plank', 'sum-racer'], url: 'oomba.ai' },
    { file: 'research.jpg', kicker: 'For teachers', h1: 'Does game-based learning work? What the research says', pills: ['Three research reviews', 'Plain words'], covers: ['quest-race', 'sum-racer', 'robo-route'], url: 'oomba.ai/research' },
    { file: 'compliance.jpg', kicker: 'For schools and districts', h1: 'Student privacy and compliance', pills: ['COPPA', 'FERPA', 'GDPR'], covers: ['word-hunt', 'castle-clash', 'data-detective'], url: 'oomba.ai/compliance' },
    { file: 'ages-8-9.jpg', kicker: 'Ages 8 and 9', h1: 'Free learning games for 8 and 9 year olds', pills: ['Times tables', 'Spelling', 'Chess'], covers: ['shark-plank', 'sum-racer', 'word-hunt'], url: 'oomba.ai' },
    { file: 'ages-10-11.jpg', kicker: 'Ages 10 and 11', h1: 'Free learning games for 10 and 11 year olds', pills: ['Division', 'Word puzzles', 'Make a game'], covers: ['word-peek', 'castle-clash', 'brick-drop'], url: 'oomba.ai' },
    { file: 'ages-12-14.jpg', kicker: 'Ages 12 to 14', h1: 'Games for 12 to 14 year olds that aren’t babyish', pills: ['Strategy', 'Music', 'Make a game'], covers: ['loop-lab', 'hero-of-sunvale', 'castle-clash'], url: 'oomba.ai' },
  ].map(c => ({ file: c.file, html: page(`<div class="card"><div>${brand()}<span class="kicker">${esc(c.kicker)}</span><h1 style="font-size:58px">${esc(c.h1)}</h1><div class="pills">${c.pills.map(p => `<span>${esc(p)}</span>`).join('')}</div></div>
    <div class="stack">${c.covers.map(s => `<img src="${cover(s)}">`).join('')}</div><p class="url">${esc(c.url)}</p></div>`) })),
];
// The teacher landing page at "/" (server/routes/landing.js): its own card in the app's dark mode, like the page.
const LANDING_CSS = `.lp{position:relative;width:1200px;height:630px;overflow:hidden;color:#FFFDF2;padding:56px 64px;
  background:radial-gradient(60% 70% at 15% 0%,rgba(102,199,146,.3),transparent 70%),radial-gradient(55% 70% at 100% 20%,rgba(255,210,63,.18),transparent 70%),radial-gradient(50% 60% at 60% 110%,rgba(102,199,146,.2),transparent 70%),#141414}
.lp::before{content:"";position:absolute;inset:auto -10% -40% -10%;height:70%;transform:perspective(500px) rotateX(62deg);transform-origin:50% 0;
  background:linear-gradient(rgba(102,199,146,.3) 2px,transparent 2px) 0 0/70px 70px,linear-gradient(90deg,rgba(102,199,146,.3) 2px,transparent 2px) 0 0/70px 70px;-webkit-mask-image:linear-gradient(transparent,#000 60%)}
.lp .brand .wordmark{color:#FFFDF2} .lp .brand b{color:#66C792} .lp .wordmark .spark{stroke:transparent}
.lp h1{position:relative;width:600px;font-size:60px;line-height:1;letter-spacing:-.035em;background:linear-gradient(100deg,#FFFDF2 0%,#FFFDF2 40%,#9EDDBA 68%,#66C792 100%);-webkit-background-clip:text;color:transparent}
.lp .pills span{background:#1E1E1B;border:2px solid #4A4840;color:#FFFDF2}
.lp .kicker{background:#FFD23F;color:#141414}
.lp .stack{position:absolute;right:20px;top:70px;width:470px;height:500px}
.lp .stack img{border-color:#4A4840;box-shadow:0 20px 40px rgba(0,0,0,.6)}
.lp .url{color:#66C792}`;
CARDS.push({ file: 'landing.jpg', html: page(`<style>${LANDING_CSS}</style><div class="lp">${brand()}<span class="kicker">For teachers · 14 days free</span><h1>One screen to run your class. Games to make it stick.</h1>
  <div class="pills" style="position:relative;width:600px"><span>Class dashboards</span><span>AI game Builder</span><span>Live class games</span></div>
  <div class="stack"><img src="${cover('fraction-factory')}"><img src="${cover('quest-race')}"><img src="${cover('robo-route')}"></div><p class="url">oomba.ai</p></div>`) });

// Grammar Lab, a course rather than a game: its card cover is drawn in code (public/js/grammar-lab-art.js, made by
// `node scripts/grammar-lab-art.js`), not a game screenshot.
if (fs.existsSync(path.join(COVERS, 'grammar-lab.jpg'))) CARDS.push({ file: 'grammar-lab.jpg', html: page(`<div class="card"><div>${brand()}<span class="kicker">Grammar course</span><h1>Grammar Lab</h1><p class="sub">Short lessons, quick practice, real mastery.</p><div class="pills"><span>Parts of speech</span><span>Punctuation</span><span>Sentences</span></div></div>
  <div class="one"><img src="${cover('grammar-lab')}"></div><p class="url">oomba.ai</p></div>`) });

const KICKER = { learning: 'Free learning game', words: 'Free word game', board: 'Free board game', music: 'Free music game', puzzle: 'Free puzzle game', arcade: 'Free arcade game', sports: 'Free sports game', adventure: 'Free adventure game', silly: 'Free silly game' };
for (const f of fs.readdirSync(COVERS).filter(f => f.endsWith('.jpg'))) {
  const slug = f.slice(0, -4); let g; try { g = seed(slug); } catch { continue; }
  // a Science or Math Lab activity: its own grades and the word activity (labkit/registry.js), never "game" or K-8
  const lab = LABS.find(l => l.slug === slug);
  const kicker = lab ? (lab.collection === 'math-lab' ? 'Free math activity' : 'Free science activity') : KICKER[g.category] || 'Free game';
  const grades = lab ? `Grades ${lab.grades[0]}–${lab.grades[1]}` : 'Grades K–8';
  CARDS.push({ file: `${slug}.jpg`, html: page(`<div class="card"><div>${brand()}<span class="kicker">${esc(kicker)}</span><h1>${esc(g.title)}</h1><p class="sub">Free in any browser · ${grades}</p></div>
    <div class="one"><img src="${cover(slug)}"></div><p class="url">oomba.ai</p></div>`) });
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(EXE ? { executablePath: EXE } : {});
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
const tab = await ctx.newPage();
const only = process.argv.slice(2);
for (const c of CARDS.filter(c => !only.length || only.includes(c.file))) {
  await tab.setContent(c.html, { waitUntil: 'load' });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: path.join(OUT, c.file), type: 'jpeg', quality: 84 });
  console.log(`  ✓ public/og/${c.file}`);
}
await browser.close();
