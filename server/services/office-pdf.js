// Hub: PowerPoint slides open (docs/decisions.md "Hub: PowerPoint slides open (4 Dec 2026)"). The owner chose to turn a
// dropped deck into a PDF on our own server (LibreOffice, headless, in the image: Dockerfile), so it opens in the Hub's
// PDF viewer with every slide as a page. Nothing is sent anywhere else.
//
// One file at a time (a deck can take a few seconds and a few hundred MB), at most QUEUE_MAX waiting (then 'busy'), each
// killed after TIMEOUT_MS. Every run has its own empty folder and its own fresh LibreOffice profile, which turns macros off
// (never run, whatever the file asks) and sends every web fetch to a closed port (a deck's linked pictures from other
// sites are never fetched: no tracking, nothing reached from inside our network). The folder goes when the run ends.
// SLIDES_TO_PDF=0 turns it off; without LibreOffice installed it is off too, and the Hub asks for a PDF as before.
// Before a run, pictures LibreOffice cannot draw are unwrapped (office-unwrap.js), and the run's fonts follow
// office-fonts/fonts.conf (docs/decisions.md "Hub: PowerPoint slides: missing pictures and fonts (4 Dec 2026)").
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { unwrapPictures } from './office-unwrap.js';

// The Office fonts a deck names, drawn with the free fonts of the same widths (office-fonts/fonts.conf).
const FONTS = fileURLToPath(new URL('./office-fonts/fonts.conf', import.meta.url));

export const TIMEOUT_MS = 90e3;
export const QUEUE_MAX = 4;
/** A PDF made from a deck may be larger than the deck (fonts, pictures drawn out): at most this. */
export const MAX_OUT = 40 * 1024 * 1024;
const BINS = ['/usr/bin/soffice', '/usr/lib/libreoffice/program/soffice', '/opt/libreoffice/program/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'];
let found;
/** The LibreOffice program, or '' when it is not installed (SOFFICE_PATH names another place). */
export function binary() {
  if (found !== undefined) return found;
  const list = process.env.SOFFICE_PATH ? [process.env.SOFFICE_PATH] : BINS;
  found = list.find(p => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || '';
  return found;
}
/** Does the server turn decks into PDFs here? */
export const enabled = () => config.slidesToPdf !== false && !!binary();

// The profile: macros off and never run; links from outside never followed; every web fetch to a closed local port.
const PROFILE = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
${[
    ['/org.openoffice.Office.Common/Security/Scripting', 'MacroSecurityLevel', 'int', '3'],
    ['/org.openoffice.Office.Common/Security/Scripting', 'DisableMacrosExecution', 'boolean', 'true'],
    ['/org.openoffice.Office.Common/Security/Scripting', 'BlockUntrustedRefererLinks', 'boolean', 'true'],
    ['/org.openoffice.Inet/Settings', 'ooInetProxyType', 'int', '2'],
    ['/org.openoffice.Inet/Settings', 'ooInetHTTPProxyName', 'string', '127.0.0.1'],
    ['/org.openoffice.Inet/Settings', 'ooInetHTTPProxyPort', 'int', '9'],
    ['/org.openoffice.Inet/Settings', 'ooInetHTTPSProxyName', 'string', '127.0.0.1'],
    ['/org.openoffice.Inet/Settings', 'ooInetHTTPSProxyPort', 'int', '9'],
    ['/org.openoffice.Inet/Settings', 'ooInetFTPProxyName', 'string', '127.0.0.1'],
    ['/org.openoffice.Inet/Settings', 'ooInetFTPProxyPort', 'int', '9'],
    ['/org.openoffice.Inet/Settings', 'ooInetNoProxy', 'string', ''],
  ].map(([p, n, t, v]) => `<item oor:path="${p}"><prop oor:name="${n}" oor:op="fuse" oor:type="xs:${t}"><value>${v}</value></prop></item>`).join('\n')}
</oor:items>
`;
// The name LibreOffice reads the file under (it also looks at the bytes): from what hub-files.js sniffed.
const EXT = { pptx: 'pptx', odf: 'odp', oldOffice: 'ppt' };

let running = 0;
const waiting = [];
const next = () => { if (running || !waiting.length) return; running = 1; const job = waiting.shift(); job().finally(() => { running = 0; next(); }); };

/**
 * A deck (or another office file LibreOffice opens) as a PDF. kind: 'pptx', 'odf' or 'oldOffice' (hub-files.js sniff).
 * -> Promise<{ ok: true, pdf: Buffer } | { ok: false, code }> (code: off, busy, convert: it did not open or took too long,
 * tooBig: the PDF came out over MAX_OUT).
 */
export function toPdf(bytes, kind = 'pptx') {
  if (!enabled()) return Promise.resolve({ ok: false, code: 'off' });
  if (waiting.length >= QUEUE_MAX) return Promise.resolve({ ok: false, code: 'busy' });
  return new Promise(resolve => { waiting.push(() => run(bytes, EXT[kind] || 'pptx').then(resolve, () => resolve({ ok: false, code: 'convert' }))); next(); });
}

async function run(bytes, ext) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'oomba-slides-'));
  try {
    const prof = path.join(dir, 'profile'), out = path.join(dir, 'out'), src = path.join(dir, `deck.${ext}`);
    await fsp.mkdir(path.join(prof, 'user'), { recursive: true });
    await fsp.mkdir(out);
    await fsp.writeFile(path.join(prof, 'user', 'registrymodifications.xcu'), PROFILE);
    let deck = bytes; try { deck = unwrapPictures(bytes).bytes; } catch { deck = bytes; }
    await fsp.writeFile(src, deck);
    const env = { PATH: process.env.PATH || '/usr/bin:/bin', HOME: dir, TMPDIR: dir, LANG: 'C.UTF-8', SAL_USE_VCLPLUGIN: 'svp', ...(fs.existsSync(FONTS) ? { FONTCONFIG_FILE: FONTS } : {}), http_proxy: 'http://127.0.0.1:9', https_proxy: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', no_proxy: '' };
    const args = ['--headless', '--invisible', '--nologo', '--nodefault', '--nofirststartwizard', '--nolockcheck', '--norestore', `-env:UserInstallation=${new URL(`file://${prof}`).href}`, '--convert-to', 'pdf', '--outdir', out, src];
    const code = await new Promise(res => {
      let p;
      try { p = spawn(binary(), args, { cwd: dir, env, stdio: 'ignore', detached: true }); } catch { res(-1); return; }
      const kill = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* gone */ } } };
      const t = setTimeout(() => { kill(); res(-2); }, TIMEOUT_MS);
      p.on('error', () => { clearTimeout(t); res(-1); });
      p.on('exit', c => { clearTimeout(t); kill(); res(c ?? -1); });
    });
    const file = path.join(out, 'deck.pdf');
    let st = null; try { st = await fsp.stat(file); } catch { /* not made */ }
    if (code !== 0 || !st || !st.size) return { ok: false, code: 'convert' };
    if (st.size > MAX_OUT) return { ok: false, code: 'tooBig' };
    const pdf = await fsp.readFile(file);
    return pdf.subarray(0, 5).toString('latin1') === '%PDF-' ? { ok: true, pdf } : { ok: false, code: 'convert' };
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
/** (tests) forget the found program, so SOFFICE_PATH is looked at again */
export const _reset = () => { found = undefined; };
