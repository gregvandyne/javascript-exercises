// Hub: PowerPoint slides open, drawn as PowerPoint draws them (docs/decisions.md "Hub: PowerPoint slides: missing
// pictures and fonts (4 Dec 2026)"). Office often stores a picture pasted from Excel or another app as an EMF file
// holding only EMF+ records: one bitmap and one "draw it here". LibreOffice draws nothing for those, so whole charts went
// missing from slides. Before a deck is converted (services/office-pdf.js) each such picture is unwrapped: its bitmap
// becomes a PNG under the same name inside the deck (LibreOffice reads a picture by its bytes, not its name). Nothing
// else in the deck is touched; anything this does not understand is left as it was.
import zlib from 'node:zlib';

const MAX_ENTRIES = 5000, MAX_UNPACKED = 200 * 1024 * 1024, MAX_PIXELS = 40e6;

/** A zip's files: [{ name, data }] (stored or deflated only), or null (not a zip, zip64, encrypted, too big). */
export function readZip(b) {
  if (!Buffer.isBuffer(b) || b.length < 22) return null;
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) return null;
  const count = b.readUInt16LE(e + 10), start = b.readUInt32LE(e + 16);
  if (count === 0xffff || start === 0xffffffff || count > MAX_ENTRIES) return null;
  const out = []; let p = start, total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) return null;
    const flags = b.readUInt16LE(p + 8), method = b.readUInt16LE(p + 10), csize = b.readUInt32LE(p + 20), usize = b.readUInt32LE(p + 24);
    const nl = b.readUInt16LE(p + 28), xl = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + nl);
    if (flags & 1 || (method !== 0 && method !== 8) || off + 30 > b.length || b.readUInt32LE(off) !== 0x04034b50) return null;
    total += usize; if (total > MAX_UNPACKED) return null;
    const ds = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28);
    const raw = b.subarray(ds, ds + csize);
    let data;
    try { data = method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw, { maxOutputLength: usize + 1 }); } catch { return null; }
    if (data.length !== usize) return null;
    out.push({ name, data });
    p += 46 + nl + xl + cl;
  }
  return out;
}
/** A zip of these files (deflated). */
export function writeZip(files) {
  const locals = [], centrals = []; let off = 0;
  for (const { name, data } of files) {
    const nb = Buffer.from(name, 'utf8'), crc = zlib.crc32(data), z = zlib.deflateRawSync(data);
    const stored = z.length >= data.length, body = stored ? data : z, method = stored ? 0 : 8;
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x800, 6); l.writeUInt16LE(method, 8); l.writeUInt32LE(0x00210000, 10);
    l.writeUInt32LE(crc, 14); l.writeUInt32LE(body.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(method, 10); c.writeUInt32LE(0x00210000, 12);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    locals.push(l, nb, body); centrals.push(c, nb); off += 30 + nb.length + body.length;
  }
  const cd = Buffer.concat(centrals), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}

/** A PNG of BGRA (or BGR) pixels. */
function png(w, h, stride, px, bpp, alpha) {
  const row = w * (alpha ? 4 : 3), raw = Buffer.alloc((row + 1) * h);
  for (let y = 0; y < h; y++) {
    const src = stride >= 0 ? y * stride : (h - 1 - y) * -stride, dst = y * (row + 1) + 1;
    for (let x = 0; x < w; x++) {
      const s = src + x * bpp, d = dst + x * (alpha ? 4 : 3);
      raw[d] = px[s + 2]; raw[d + 1] = px[s + 1]; raw[d + 2] = px[s];
      if (alpha) raw[d + 3] = px[s + 3];
    }
  }
  const chunk = (type, data) => { const t = Buffer.from(type, 'latin1'), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PIXEL = { 0x0026200a: [4, true], 0x000e200b: [4, true], 0x00022009: [4, false], 0x00021808: [3, false] };   // ARGB, PARGB, RGB 32 bpp; RGB 24 bpp

/**
 * An EMF that is only EMF+ records drawing one bitmap -> that bitmap as a PNG (or its own PNG, JPEG or GIF), or null
 * (anything else: plain EMF records, more than one object, a metafile inside, a pixel format not handled).
 */
export function emfPlusBitmap(b) {
  if (!Buffer.isBuffer(b) || b.length < 108 || b.readUInt32LE(0) !== 1 || b.toString('latin1', 40, 44) !== ' EMF') return null;
  const objects = new Map(); let draws = 0, p = 0;
  while (p + 8 <= b.length) {
    const t = b.readUInt32LE(p), s = b.readUInt32LE(p + 4);
    if (s < 8 || p + s > b.length) return null;
    if (t === 14) break;                                                   // EOF
    if (t === 70) {                                                        // a comment: EMF+ records, or GDI+ / other notes
      if (b.toString('latin1', p + 12, p + 16) === 'EMF+') {
        let q = p + 16; const end = p + 12 + b.readUInt32LE(p + 8);
        while (q + 12 <= end) {
          const et = b.readUInt16LE(q), ef = b.readUInt16LE(q + 2), es = b.readUInt32LE(q + 4), ed = b.readUInt32LE(q + 8);
          if (es < 12 || q + es > end) return null;
          if (et === 0x4008) {                                             // an object
            const id = ef & 0xff, kind = (ef >> 8) & 0x7f, more = !!(ef & 0x8000);
            const chunk = b.subarray(q + 12 + (more ? 4 : 0), q + 12 + ed);
            if (kind === 5) objects.set(id, Buffer.concat([objects.get(id) || Buffer.alloc(0), chunk]));   // 5: an image
          } else if (et === 0x401a || et === 0x401b) draws++;              // DrawImage, DrawImagePoints
          else if (et >= 0x400a && et <= 0x401c) return null;              // anything else drawn (fills, lines, text); the rest only set state
          q += es;
        }
      }
    } else if (t !== 1) return null;                                     // plain EMF drawing: LibreOffice draws it itself
    p += s;
  }
  if (objects.size !== 1 || draws !== 1) return null;
  const d = [...objects.values()][0];
  if (d.length < 28 || d.readUInt32LE(4) !== 1) return null;             // 1: a bitmap (2 would be a metafile)
  const w = d.readInt32LE(8), h = d.readInt32LE(12), stride = d.readInt32LE(16), pf = d.readUInt32LE(20), type = d.readUInt32LE(24), px = d.subarray(28);
  if (type === 1) {                                                        // compressed: its own PNG, JPEG or GIF
    const sig = px.subarray(0, 4).toString('latin1');
    return sig.startsWith('\x89PNG') || sig.startsWith('\xff\xd8\xff') || sig.startsWith('GIF8') ? Buffer.from(px) : null;
  }
  const f = PIXEL[pf];
  if (!f || w <= 0 || h <= 0 || w * h > MAX_PIXELS || Math.abs(stride) < w * f[0] || px.length < Math.abs(stride) * h) return null;
  return png(w, h, stride, px, f[0], f[1]);
}

/** A deck (or Word file) with every EMF+-only picture unwrapped -> { bytes, unwrapped } (bytes unchanged when none). */
export function unwrapPictures(bytes) {
  const files = readZip(bytes);
  if (!files) return { bytes, unwrapped: 0 };
  let n = 0;
  for (const f of files) {
    if (!/^(ppt|word|xl)\/media\/[^/]+\.emf$/i.test(f.name)) continue;
    let img = null; try { img = emfPlusBitmap(f.data); } catch { img = null; }
    if (img) { f.data = img; n++; }
  }
  return n ? { bytes: writeZip(files), unwrapped: n } : { bytes, unwrapped: 0 };
}
