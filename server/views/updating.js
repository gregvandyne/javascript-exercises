// /updating.html and /sw-updating.js (docs/decisions.md "Deploys: the Oomba is updating screen (3 Dec 2026)").
// The worker (public/sw-updating.js) saves this page when it installs, and shows it in place of a page load that gets
// the edge's 502/503/504 while a deploy restarts the server. The server is down then, so the page asks it nothing but
// /health: it is one self-contained file (inline style and script, the logo inline), its words for every language of
// the site inline (layout.updating.*), picked by the saved language (the lang cookie) or the browser's, English
// otherwise. Its one script is allowed by its hash in the page's own CSP. Built once per boot from the locale files.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODES, DEFAULT_LOCALE, localeInfo, lookup } from '../i18n/index.js';
import { COOKIE as LANG_COOKIE } from '../i18n/index.js';
import { COOKIE as THEME_COOKIE } from '../theme.js';
import { wordmark } from './brand.js';
import { esc } from './html.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SW_FILE = path.join(ROOT, 'public/sw-updating.js');
export const PAGE_PATH = '/updating.html';

/** { code: { dir, title, text } } for every locale, without the ones that read exactly as English (en-GB). */
export function updatingWords() {
  const en = { title: lookup(DEFAULT_LOCALE, 'layout.updating.title'), text: lookup(DEFAULT_LOCALE, 'layout.updating.text') };
  const out = {};
  for (const code of CODES) {
    const w = { dir: localeInfo(code).dir, title: lookup(code, 'layout.updating.title'), text: lookup(code, 'layout.updating.text') };
    if (code !== DEFAULT_LOCALE && w.title === en.title && w.text === en.text) continue;
    out[code] = w;
  }
  return out;
}

// Picks the language, writes the words, then polls /health (1 s, 2 s, 4 s, then every 8 s) and reloads when it is 200:
// the reload goes through the worker again, to the network first, so it lands on the real page. Opened at its own
// address (no page behind it), it goes to the home page instead of reloading itself.
const script = words => `(function(){
var W=${JSON.stringify(words).replace(/</g, '\\u003c')};
function ck(n){var m=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]*)'));try{return m?decodeURIComponent(m[1]):'';}catch(e){return '';}}
function pick(c){if(!c)return '';c=String(c).toLowerCase();for(var k in W)if(k.toLowerCase()===c)return k;var b=c.split('-')[0];for(var k2 in W)if(k2.toLowerCase()===b)return k2;return '';}
var lang=pick(ck(${JSON.stringify(LANG_COOKIE)}));
if(!lang){var ls=navigator.languages||[navigator.language];for(var i=0;i<ls.length&&!lang;i++)lang=pick(ls[i]);}
if(!lang)lang=${JSON.stringify(DEFAULT_LOCALE)};
var w=W[lang]||W[${JSON.stringify(DEFAULT_LOCALE)}],d=document.documentElement;
d.lang=lang;d.dir=w.dir;document.title=w.title;document.getElementById('t').textContent=w.title;document.getElementById('x').textContent=w.text;
var th=ck(${JSON.stringify(THEME_COOKIE)});if(th==='light'||th==='dark')d.setAttribute('data-theme',th);
var S=[1000,2000,4000,8000],n=0;
function poll(){setTimeout(function(){fetch('/health',{cache:'no-store'}).then(function(r){if(r.status===200){if(location.pathname==='/updating.html')location.replace('/');else location.reload();}else{n++;poll();}},function(){n++;poll();});},S[Math.min(n,S.length-1)]);}
poll();
})();`;

const css = `:root{color-scheme:light dark;--bg:#F4F1E6;--card:#FFFDF2;--text:#141414;--muted:#5B584F;--line:#E2DDCB;--leaf:#1F9D63;--spark:#FFD23F;--edge:#141414}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#141414;--card:#1E1E1B;--text:#FFFDF2;--muted:#B8B3A1;--line:#36352F;--leaf:#66C792;--edge:transparent}}
:root[data-theme=dark]{color-scheme:dark;--bg:#141414;--card:#1E1E1B;--text:#FFFDF2;--muted:#B8B3A1;--line:#36352F;--leaf:#66C792;--edge:transparent}
:root[data-theme=light]{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;background:var(--bg);color:var(--text);font:18px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;text-align:center}
main{max-width:480px;width:100%;background:var(--card);border:1px solid var(--line);border-radius:32px;padding:40px 28px}
.wordmark{display:block;width:150px;height:auto;margin:0 auto 24px;color:var(--leaf)}
.wordmark .spark{fill:var(--spark);stroke:var(--edge)}
h1{font-size:28px;line-height:1.2;margin:0 0 12px}
p{margin:0;color:var(--muted)}
.dots{display:flex;gap:8px;justify-content:center;margin-top:24px}
.dots i{width:10px;height:10px;border-radius:50%;background:var(--leaf);opacity:.3;animation:b 1.2s infinite ease-in-out}
.dots i:nth-child(2){animation-delay:.2s}.dots i:nth-child(3){animation-delay:.4s}
@keyframes b{0%,80%,100%{opacity:.3}40%{opacity:1}}
@media (prefers-reduced-motion:reduce){.dots i{animation:none;opacity:.6}}`;

let built = null;
/** -> { html, csp, hash (of the page, for the worker's address) }. */
export function updatingPage() {
  if (built) return built;
  const words = updatingWords();
  const en = words[DEFAULT_LOCALE];
  const js = script(words);
  const sha = crypto.createHash('sha256').update(js).digest('base64');
  const body = `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(en.title)}</title>
<style>${css}</style>
</head>
<body>
<main>
${wordmark()}
<h1 id="t">${esc(en.title)}</h1>
<p id="x">${esc(en.text)}</p>
<div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>
</main>
<script>${js}</script>
</body>
</html>
`;
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${sha}'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`;
  built = { html: body, csp, hash: crypto.createHash('sha256').update(body).digest('hex').slice(0, 12) };
  return built;
}
/** The worker's source, with the page's address (and so its hash) filled in. */
let swBuilt = null;
export function updatingWorker() {
  if (!swBuilt) swBuilt = fs.readFileSync(SW_FILE, 'utf8').replace('__PAGE_HASH__', updatingPage().hash);
  return swBuilt;
}

/** GET /updating.html */
export function updatingRoute(req, res) {
  const p = updatingPage();
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': p.csp, 'X-Frame-Options': 'SAMEORIGIN', 'X-Robots-Tag': 'noindex' });
  res.send(p.html);
}
/** GET /sw-updating.js: never from a cache without asking (a kill switch has to reach browsers at once). */
export function workerRoute(req, res) {
  res.set({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache, no-store, must-revalidate', 'X-Robots-Tag': 'noindex' });
  res.send(updatingWorker());
}
