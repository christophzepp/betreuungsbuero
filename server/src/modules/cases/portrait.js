'use strict';

const { crc32 } = require('node:zlib');
const db = require('../../database/index');

// Der Fallwechsler benötigt weder die Akte noch ein Foto in jeder Listenzeile.
const portraitLimit = 512 * 1024;
const portraitUrlLimit = 4 * Math.ceil(portraitLimit / 3) + 'data:image/jpeg;base64,'.length;
const portraitStmt = db.prepare(`
  SELECT CASE WHEN json_valid(stammdaten_json)
    THEN substr(json_extract(stammdaten_json, '$.person.photo'), 1, ?) END AS photo
  FROM live_cases WHERE id = ? AND archived = 0
`);
const portraitSize = (w, h) => w > 0 && h > 0 && w <= 2048 && h <= 2048;

// Kleine, statische Rasterbilder. Nur Bildblöcke weitergeben, insbesondere keine
// EXIF-Standorte, Textkommentare, Anhänge oder externen Bildquellen. Die normale
// Fotoaufnahme erzeugt ein JPEG mit höchstens 600 × 800 Pixeln.
function portraitBytes(type, b) {
  const parts = [];
  if (type === 'jpeg') {
    if (b.readUInt16BE(0) !== 0xffd8) return;
    parts.push(b.subarray(0, 2));
    let frame = false, scan = false;
    for (let p = 2; p < b.length;) {
      if (b[p] !== 0xff) return;
      const marker = b[p + 1];
      if (marker === 0xd9) return frame && scan && p + 2 === b.length ? Buffer.concat([...parts, b.subarray(p)]) : null;
      const size = b.readUInt16BE(p + 2), end = p + 2 + size;
      if (size < 2 || end > b.length) return;
      if (marker >= 0xc0 && marker <= 0xc2) {
        if (frame || size < 11 || !portraitSize(b.readUInt16BE(p + 7), b.readUInt16BE(p + 5))) return;
        frame = true;
      }
      if (marker === 0xda) {
        if (!frame || size < 8) return;
        let next = end;
        while (next < b.length) {
          if (b[next] !== 0xff) { next++; continue; }
          if (b[next + 1] !== 0 && !(b[next + 1] >= 0xd0 && b[next + 1] <= 0xd7)) break;
          next += 2;
        }
        if (next === end) return;
        scan = true;
        parts.push(b.subarray(p, next));
        p = next;
      } else {
        if ([0xc0,0xc1,0xc2,0xc4,0xdb,0xdd].includes(marker)) parts.push(b.subarray(p, end));
        else if (marker !== 0xfe && !(marker >= 0xe0 && marker <= 0xef)) return;
        p = end;
      }
    }
  } else if (type === 'png') {
    if (b.toString('hex', 0, 8) !== '89504e470d0a1a0a' || !portraitSize(b.readUInt32BE(16), b.readUInt32BE(20))) return;
    parts.push(b.subarray(0, 8));
    let pixels = false;
    for (let p = 8; p + 12 <= b.length;) {
      const kind = b.toString('latin1', p + 4, p + 8), end = p + 12 + b.readUInt32BE(p);
      if (end > b.length || (p === 8 ? kind !== 'IHDR' || end !== 33 : kind === 'IHDR')) return;
      if (['IHDR','PLTE','tRNS','IDAT','IEND'].includes(kind)) {
        if (crc32(b.subarray(p + 4, end - 4)) !== b.readUInt32BE(end - 4)) return;
        parts.push(b.subarray(p, end));
      }
      if (kind === 'IDAT' && end > p + 12) pixels = true;
      if (kind === 'IEND') return pixels && end === b.length && end === p + 12 ? Buffer.concat(parts) : null;
      p = end;
    }
  } else if (type === 'gif') {
    if (!/^GIF8[79]a$/.test(b.toString('latin1', 0, 6)) || !portraitSize(b.readUInt16LE(6), b.readUInt16LE(8))) return;
    const palette = flags => flags & 128 ? 6 << (flags & 7) : 0;
    let p = 13 + palette(b[10]);
    parts.push(b.subarray(0, p));
    while (b[p] === 0x21) {
      const start = p;
      p += 2;
      while (b[p]) p += 1 + b[p];
      p++;
      if (b[start + 1] === 0xf9 && p === start + 8) parts.push(b.subarray(start, p));
    }
    if (b[p] !== 0x2c || !portraitSize(b.readUInt16LE(p + 5), b.readUInt16LE(p + 7))) return;
    const start = p;
    p += 11 + palette(b[p + 9]);
    if (!b[p]) return;
    while (b[p]) p += 1 + b[p];
    if (p + 2 === b.length && b[p + 1] === 0x3b) return Buffer.concat([...parts, b.subarray(start)]);
  } else if (type === 'webp') {
    if (b.toString('latin1', 0, 4) !== 'RIFF' || b.readUInt32LE(4) !== b.length - 8 || b.toString('latin1', 8, 12) !== 'WEBP') return;
    parts.push(b.subarray(0, 12));
    let pixels = false, p = 12;
    while (p + 8 <= b.length) {
      const kind = b.toString('latin1', p, p + 4), size = b.readUInt32LE(p + 4), q = p + 8;
      const end = q + size + (size % 2);
      if (end > b.length) return;
      if (kind === 'VP8X') {
        if (p !== 12 || size !== 10 || b[q] & 2 || !portraitSize(1 + b.readUIntLE(q + 4, 3), 1 + b.readUIntLE(q + 7, 3))) return;
        b[q] &= 0x10; // Nur Transparenz, keine optionalen Metadaten.
      } else if (kind === 'VP8L') {
        if (pixels || size <= 5 || b[q] !== 0x2f) return;
        const dim = b.readUInt32LE(q + 1);
        if (!portraitSize(1 + (dim & 0x3fff), 1 + ((dim >>> 14) & 0x3fff))) return;
        pixels = true;
      } else if (kind === 'VP8 ') {
        if (pixels || size <= 10 || b.readUIntBE(q + 3, 3) !== 0x9d012a ||
            !portraitSize(b.readUInt16LE(q + 6) & 0x3fff, b.readUInt16LE(q + 8) & 0x3fff)) return;
        pixels = true;
      }
      if (['VP8X','ALPH','VP8L','VP8 '].includes(kind)) parts.push(b.subarray(p, end));
      p = end;
    }
    if (pixels && p === b.length) {
      const result = Buffer.concat(parts);
      result.writeUInt32LE(result.length - 8, 4);
      return result;
    }
  }
}

function portrait(req, res) {
  let row;
  try { row = portraitStmt.get(portraitUrlLimit + 1, req.params.id); }
  catch { return res.status(503).end(); }
  if (!row) return res.status(404).end();
  const photo = row.photo;
  if (typeof photo !== 'string' || photo.length > portraitUrlLimit) return res.status(204).end();
  const prefix = /^data:image\/(jpeg|png|gif|webp);base64,/i.exec(photo);
  if (!prefix) return res.status(204).end();
  const type = prefix[1].toLowerCase(), encoded = photo.slice(prefix[0].length);
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length || bytes.length > portraitLimit || bytes.toString('base64') !== encoded) return res.status(204).end();
  let image;
  try { image = portraitBytes(type, bytes); }
  catch { return res.status(204).end(); } // Abgeschnittener Bildkopf
  if (!image) return res.status(204).end();
  return res.type('image/' + type).end(image);
}

module.exports = portrait;
