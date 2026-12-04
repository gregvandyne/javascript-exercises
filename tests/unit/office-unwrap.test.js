// Hub: PowerPoint slides: missing pictures and fonts (docs/decisions.md; services/office-unwrap.js, office-pdf.js). A
// picture Office stored as an EMF of only EMF+ records (one bitmap, drawn once) is unwrapped into a PNG before LibreOffice
// draws the deck (it drew nothing for those, so charts pasted from Excel went missing); anything else is left alone; the
// deck's own zip comes back whole. With LibreOffice installed: such a picture is in the PDF, and "Calibri Light" is drawn
// with Carlito (same widths), never a wider fallback.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const U = await import('../../server/services/office-unwrap.js');
const OP = await import('../../server/services/office-pdf.js');
const { deckOf } = await import('./_deck.js');

/** An EMF holding only EMF+ records: one 32 bpp ARGB bitmap (w x h, all one colour), drawn once. */
function emfPlus(w = 4, h = 3, bgra = [0x20, 0x80, 0xe0, 0xff], { extraDraw = false, plainGdi = false } = {}) {
  const px = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) px.set(bgra, i * 4);
  const img = Buffer.alloc(28); img.writeUInt32LE(0xdbc01002, 0); img.writeUInt32LE(1, 4); img.writeInt32LE(w, 8); img.writeInt32LE(h, 12); img.writeInt32LE(w * 4, 16); img.writeUInt32LE(0x0026200a, 20); img.writeUInt32LE(0, 24);
  const rec = (type, flags, data) => { const r = Buffer.alloc(12); r.writeUInt16LE(type, 0); r.writeUInt16LE(flags, 2); r.writeUInt32LE(12 + data.length, 4); r.writeUInt32LE(data.length, 8); return Buffer.concat([r, data]); };
  const plus = Buffer.concat([
    rec(0x4001, 0, Buffer.alloc(16)),                       // header
    rec(0x4008, (5 << 8) | 0, Buffer.concat([img, px])),    // object 0: an image
    rec(0x401a, 0, Buffer.alloc(40)),                       // DrawImage
    ...(extraDraw ? [rec(0x400a, 0, Buffer.alloc(8))] : []),  // a FillRects too
    rec(0x4002, 0, Buffer.alloc(0)),                        // EOF
  ]);
  const comment = Buffer.alloc(16); comment.writeUInt32LE(70, 0); comment.writeUInt32LE(16 + plus.length, 4); comment.writeUInt32LE(4 + plus.length, 8); comment.write('EMF+', 12, 'latin1');
  const head = Buffer.alloc(108); head.writeUInt32LE(1, 0); head.writeUInt32LE(108, 4); head.write(' EMF', 40, 'latin1');
  const gdi = Buffer.alloc(24); gdi.writeUInt32LE(43, 0); gdi.writeUInt32LE(24, 4);   // a plain EMF Rectangle
  const eof = Buffer.alloc(20); eof.writeUInt32LE(14, 0); eof.writeUInt32LE(20, 4);
  return Buffer.concat([head, comment, plus, ...(plainGdi ? [gdi] : []), eof]);
}

test('an EMF+-only picture of one bitmap becomes that bitmap as a PNG; anything else is left alone', () => {
  const p = U.emfPlusBitmap(emfPlus(4, 3));
  assert.ok(p && p.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'a PNG');
  assert.equal(p.readUInt32BE(16), 4); assert.equal(p.readUInt32BE(20), 3);
  assert.equal(U.emfPlusBitmap(emfPlus(4, 3, undefined, { extraDraw: true })), null, 'more than the one picture drawn');
  assert.equal(U.emfPlusBitmap(emfPlus(4, 3, undefined, { plainGdi: true })), null, 'plain EMF drawing: LibreOffice draws those');
  assert.equal(U.emfPlusBitmap(Buffer.from('not an emf at all, not an emf at all, not an emf at all, not an emf at all, not an emf at all, ok')), null);
});

test('the deck\'s zip comes back whole, with only the EMF+ pictures changed', () => {
  const files = [{ name: '[Content_Types].xml', data: Buffer.from('<Types/>') }, { name: 'ppt/presentation.xml', data: Buffer.from('<p:presentation/>') }, { name: 'ppt/media/image1.emf', data: emfPlus(8, 8) }, { name: 'ppt/media/image2.emf', data: emfPlus(8, 8, undefined, { plainGdi: true }) }, { name: 'ppt/media/image3.png', data: Buffer.from('png') }];
  const { bytes, unwrapped } = U.unwrapPictures(U.writeZip(files));
  assert.equal(unwrapped, 1);
  const back = U.readZip(bytes);
  assert.deepEqual(back.map(f => f.name), files.map(f => f.name), 'the same files, in order');
  assert.equal(back[2].data.subarray(1, 4).toString('latin1'), 'PNG', 'the EMF+ picture is a PNG now');
  for (const i of [0, 1, 3, 4]) assert.ok(back[i].data.equals(files[i].data), `${files[i].name} untouched`);
  const none = U.writeZip(files.filter(f => f.name !== 'ppt/media/image1.emf'));
  assert.equal(U.unwrapPictures(none).bytes, none, 'nothing to unwrap: the very same bytes');
  assert.equal(U.unwrapPictures(Buffer.from('not a zip')).unwrapped, 0);
});

/** The fonts named in a PDF (pdffonts), or null where it is not installed. */
function fontsOf(pdf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oomba-pdff-')); const f = path.join(dir, 'x.pdf'); fs.writeFileSync(f, pdf);
  try { const r = spawnSync('pdffonts', [f], { encoding: 'utf8' }); return r.status === 0 ? r.stdout : null; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
test('with LibreOffice: an EMF+ chart is in the PDF, and Calibri Light titles are drawn with Carlito', { skip: OP.binary() ? false : 'LibreOffice is not installed here', timeout: 120000 }, async () => {
  // a deck whose title asks for Calibri Light
  const deck = deckOf(['Appendix']);
  const files = U.readZip(deck);
  const slide = files.find(f => /^ppt\/slides\/slide1\.xml$/.test(f.name));
  slide.data = Buffer.from(slide.data.toString('utf8').replace(/<a:latin typeface="[^"]*"\/>/g, '<a:latin typeface="Calibri Light"/>'));
  assert.match(slide.data.toString(), /Calibri Light/, 'the title asks for Calibri Light');
  const r = await OP.toPdf(U.writeZip(files), 'pptx');
  assert.ok(r.ok, r.code);
  const fonts = fontsOf(r.pdf);
  if (fonts) { assert.match(fonts, /Carlito/); assert.doesNotMatch(fonts, /DejaVu|Inter/, 'never a wider fallback'); }
  // the picture: the same deck with an EMF+ image in it converts with the image drawn (an /Image XObject in the PDF)
  const withPic = U.readZip(deck);
  withPic.push({ name: 'ppt/media/image9.emf', data: emfPlus(64, 48) });
  const rels = withPic.find(f => f.name === 'ppt/slides/_rels/slide1.xml.rels');
  rels.data = Buffer.from(rels.data.toString('utf8').replace('</Relationships>', '<Relationship Id="rIdPic" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image9.emf"/></Relationships>'));
  const ct = withPic.find(f => f.name === '[Content_Types].xml');
  if (!/Extension="emf"/.test(ct.data.toString())) ct.data = Buffer.from(ct.data.toString().replace('<Default ', '<Default Extension="emf" ContentType="image/x-emf"/><Default '));
  const s1 = withPic.find(f => f.name === 'ppt/slides/slide1.xml');
  s1.data = Buffer.from(s1.data.toString('utf8').replace('</p:spTree>', '<p:pic><p:nvPicPr><p:cNvPr id="99" name="Chart"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdPic"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="914400" y="1828800"/><a:ext cx="3657600" cy="2743200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree>'));
  const pr = await OP.toPdf(U.writeZip(withPic), 'pptx');
  assert.ok(pr.ok, pr.code);
  assert.match(pr.pdf.toString('latin1'), /\/Subtype\s*\/Image/, 'the picture is drawn');
});
