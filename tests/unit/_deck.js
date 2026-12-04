// A real PowerPoint deck for the tests (docs/decisions.md "Hub: PowerPoint slides open (4 Dec 2026)"): a flat
// OpenDocument presentation, one slide per title, saved as .pptx by LibreOffice itself, so no binary file is kept in the
// repository. -> Buffer | null (LibreOffice is not installed here: the tests that need a deck skip).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import * as OP from '../../server/services/office-pdf.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function deckOf(titles = ['Halves', 'Thirds', 'Fourths']) {
  if (!OP.binary()) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oomba-deck-'));
  try {
    const pages = titles.map((t, i) => `<draw:page draw:name="p${i + 1}"><draw:frame svg:x="2cm" svg:y="2cm" svg:width="20cm" svg:height="3cm"><draw:text-box><text:p>${esc(t)}</text:p></draw:text-box></draw:frame></draw:page>`).join('');
    fs.writeFileSync(path.join(dir, 'deck.fodp'), `<?xml version="1.0" encoding="UTF-8"?><office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.presentation"><office:body><office:presentation>${pages}</office:presentation></office:body></office:document>`);
    spawnSync(OP.binary(), ['--headless', '--norestore', `-env:UserInstallation=file://${path.join(dir, 'profile')}`, '--convert-to', 'pptx:Impress MS PowerPoint 2007 XML', '--outdir', dir, path.join(dir, 'deck.fodp')], { stdio: 'ignore', timeout: 120e3, env: { ...process.env, HOME: dir } });
    const out = path.join(dir, 'deck.pptx');
    return fs.existsSync(out) ? fs.readFileSync(out) : null;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
/** How many pages a PDF has (LibreOffice writes each page as its own /Type /Page object). */
export const pagesOf = pdf => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
/** A real zip of these { name: text } files (stored, with their CRCs). */
export function zipOf(files) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const nb = Buffer.from(name), data = Buffer.from(text), crc = zlib.crc32(data);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt32LE(crc, 14); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    locals.push(l, nb, data); centrals.push(c, nb); off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(centrals), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(centrals.length / 2, 8); e.writeUInt16LE(centrals.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}
