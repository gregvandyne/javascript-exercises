// Read-only audit: saved Builder games whose own code still has a setting that cycles through values on one button (the
// Class Quiz Timer before the dropdown, or one the model wrote by hand), and which classroom look each carries
// (docs/decisions.md "Readable buttons and timer dropdowns in every Builder game"). The readable-button fix reaches a
// game with an unchanged earlier style block wherever it is played (activity-data.js playedHtml); a cycling button is
// the game's own code, which is never changed without its owner, so this lists how many there are and of what kind.
//   node scripts/audit-builder-timers.js [path/to/brb.db]      counts by kind, then the game ids (no titles, no names)
// Opens the database read-only: nothing is written, nothing is sent anywhere.
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const STYLE_OPEN = '<style id="oomba-classroom-style">';
/** One game's page -> { cycling: 'classquiz-timer' | 'timer' | 'other' | '', look: 'style2-old' | 'style2-current' |
 *  'style2-changed' | 'style1' | 'none' }. oldHashes, currentHash: the style 2 blocks' sha256 (templates/index.js). */
export function classify(html, { oldHashes = new Set(), currentHash = '' } = {}) {
  const s = String(html || '');
  let cycling = '';
  if (/id=["']timerBtn["']/.test(s) && /TIMERS\[\(TIMERS\.indexOf\(/.test(s)) cycling = 'classquiz-timer';
  else {
    const re = /\[\s*\(\s*([\w$.]+)\.indexOf\([^)]*\)\s*\+\s*1\s*\)\s*%\s*([\w$.]+)\.length\s*\]/g;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      if (m[1] !== m[2]) continue;
      const near = s.slice(Math.max(0, m.index - 300), m.index + 300);
      const kind = /timer|time\b|seconds|secs|countdown/i.test(near) ? 'timer' : 'other';
      if (kind === 'timer' || !cycling) cycling = kind;
      if (kind === 'timer') break;
    }
  }
  let look = 'none';
  const at = s.indexOf(STYLE_OPEN);
  if (at >= 0) {
    const end = s.indexOf('</style>', at);
    const css = s.slice(at + STYLE_OPEN.length, end < 0 ? undefined : end).replace(/\r\n/g, '\n').trim();
    const h = crypto.createHash('sha256').update(css).digest('hex');
    look = !/Oomba classroom style 2\b/.test(css) ? 'style1' : h === currentHash ? 'style2-current' : oldHashes.has(h) ? 'style2-old' : 'style2-changed';
  }
  return { cycling, look };
}

async function main() {
  const { OLD_STYLE2_BLOCKS, classroomStyle } = await import('../server/builder/templates/index.js');
  const current = classroomStyle().replace(/^<style[^>]*>\n?/, '').replace(/\n?<\/style>$/, '').trim();
  const currentHash = crypto.createHash('sha256').update(current).digest('hex');
  const file = process.argv[2] || process.env.BRB_DB || path.join(process.env.BRB_DATA_DIR || 'data', 'brb.db');
  const { default: Database } = await import('better-sqlite3');
  const db = new Database(file, { readonly: true, fileMustExist: true });
  const rows = db.prepare("SELECT g.id, v.html FROM games g JOIN game_versions v ON v.id = g.current_version_id WHERE g.status <> 'deleted'").all();
  const counts = new Map(), ids = new Map();
  for (const r of rows) {
    const c = classify(r.html, { oldHashes: OLD_STYLE2_BLOCKS, currentHash });
    if (!c.cycling) continue;
    const k = `${c.cycling} | ${c.look}`;
    counts.set(k, (counts.get(k) || 0) + 1);
    if (!ids.has(k)) ids.set(k, []); ids.get(k).push(r.id);
  }
  console.log(`${rows.length} games read. Games with a setting that cycles on one button (kind | look):`);
  for (const [k, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${k}`);
  if (!counts.size) console.log('  none');
  console.log('\nLooks: style2-old plays with the fixed block (readable hover); style2-changed and style1 keep their own.');
  for (const [k, list] of ids) console.log(`\n${k}:\n  ${list.join(' ')}`);
  db.close();
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().catch(e => { console.error(e.message); process.exit(1); });
