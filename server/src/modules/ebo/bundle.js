'use strict';

const { crc32, inflateRawSync } = require('node:zlib');
const { MailParser } = require('mailparser');
const { MAX_FILES,MAX_BYTES,budget } = require('./limits');
const utf8 = new TextDecoder('utf-8', { fatal: true });

function invalid() {
  throw Object.assign(new Error('Das Dateipaket ist ungültig oder wird nicht unterstützt.'), {
    status: 400, code: 'EBO_BUNDLE_INVALID'
  });
}
function limit() {
  throw Object.assign(new Error('Höchstens 1.000 Anlagen und 200 MB, das ZIP- oder EML-Original separat bis 300 MB.'), {
    status: 413, code: 'EBO_BUNDLE_LIMIT'
  });
}

// Kein Dateisystemzugriff. Erst den gesamten Pfad prüfen, dann erst abflachen.
function basename(value) {
  if (typeof value !== 'string' || value.length > 4096 ||
      /[:\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value)) invalid();
  const parts = value.normalize('NFC').replaceAll('\\', '/').split('/');
  if (parts.some(s => !s || s.trim() !== s || s.endsWith('.'))) invalid();
  const name = parts.at(-1);
  if (Buffer.byteLength(name) > 255) invalid();
  return name;
}

function collection(files,original) {
  if (!Array.isArray(files) || (!files.length && !original)) invalid();
  if (files.length > MAX_FILES) limit();
  const seen = new Set();
  if(original)seen.add(original.name.toLowerCase());
  const result = {
    files: [], remaining: MAX_BYTES,
    add(name, bytes) {
      name = basename(name);
      if (!Buffer.isBuffer(bytes) || !bytes.length) invalid();
      if (this.files.length >= MAX_FILES || bytes.length > this.remaining) limit();
      const key = name.toLowerCase();
      if (seen.has(key)) invalid();
      seen.add(key);
      this.remaining -= bytes.length;
      this.files.push({ name, bytes });
    }
  };
  for (const file of files) result.add(file?.name, file?.bytes);
  return result;
}

// Unkomprimiertes ZIP mit UTF-8-Namen und nativer CRC. Je eine Anlage laden.
function* zipChunks(files,read=f=>f,archive=false) {
  if(!files.length || files.length>(archive?MAX_FILES*3+100:MAX_FILES))limit();
  const directory=[],names=new Set();
  let offset=0,total=0;
  for(const entry of files) {
    const file=read(entry), data=file.bytes, name=basename(file.name);
    if(!Buffer.isBuffer(data)||!data.length||names.has(name.toLowerCase()))invalid();
    names.add(name.toLowerCase());
    if((total+=data.length)>(archive?700_000_000:MAX_BYTES))limit();
    const raw=Buffer.from(name), local=Buffer.alloc(30), central=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(2048,6);
    local.writeUInt32LE(crc32(data),14);local.writeUInt32LE(data.length,18);
    local.writeUInt32LE(data.length,22);local.writeUInt16LE(raw.length,26);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);
    local.copy(central,6,4);central.writeUInt32LE(offset,42);
    directory.push(central,raw);
    offset+=local.length+raw.length+data.length;
    yield local;yield raw;yield data;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);
  end.writeUInt32LE(directory.reduce((n,f)=>n+f.length,0),12);end.writeUInt32LE(offset,16);
  yield* directory;yield end;
}
function pack(files) { return Buffer.concat([...zipChunks(files)]); }

// Klassisches, einteiliges ZIP (Stored/Deflate). Über das zentrale Verzeichnis
// auch Einträge mit Data Descriptor lesen. Keine Dateinamen als Objektschlüssel.
function unzip(bytes, target) {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]), bytes.length - 22);
  const u16 = at => bytes.readUInt16LE(at);
  const u32 = at => bytes.readUInt32LE(at);
  if (end < 0 || end + 22 + u16(end + 20) !== bytes.length || u32(end + 4) !== 0) invalid();
  const count = u16(end + 10);
  const directory = u32(end + 16);
  if (!count || count !== u16(end + 8) || directory + u32(end + 12) !== end) invalid();
  // Auch leere Verzeichnisse begrenzen, aber nicht als Dateien mitzählen.
  if (count > MAX_FILES * 2) limit();
  let pos = directory;
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50 || u16(pos + 34)) invalid();
    const flags = u16(pos + 8), method = u16(pos + 10);
    if (![0, 8].includes(method) || flags & ~(method === 8 ? 0x080e : 0x0808)) invalid();
    const nameEnd = pos + 46 + u16(pos + 28);
    const next = nameEnd + u16(pos + 30) + u16(pos + 32);
    if (next > end || nameEnd - pos - 46 > 4096) invalid();
    const raw = bytes.subarray(pos + 46, nameEnd);
    const path = utf8.decode(raw);
    const folder = /[\\/]$/.test(path);
    const type = u32(pos + 38) >>> 28;
    if (type && type !== (folder ? 4 : 8)) invalid(); // keine Links oder Geräte
    const name = basename(folder ? path.slice(0, -1) : path);
    entries.push({
      offset: u32(pos + 42), flags, method, raw, name, folder,
      checksum: u32(pos + 16), compressed: u32(pos + 20), size: u32(pos + 24)
    });
    pos = next;
  }
  if (pos !== end) invalid();

  // Lokale Einträge dürfen sich nicht überlappen und müssen mit dem Verzeichnis
  // übereinstimmen. Sonst könnten verschiedene Leser verschiedene Inhalte sehen.
  entries.sort((a, b) => a.offset - b.offset);
  let cursor = 0;
  for (const e of entries) {
    const at = e.offset;
    if (at !== cursor || at + 30 > directory || u32(at) !== 0x04034b50 ||
        u16(at + 8) !== e.method) invalid();
    // Manche ZIP-Schreiber (z. B. fflate) setzen das Descriptor-Bit nur
    // im lokalen Header. Der Descriptor selbst wird unten vollständig geprüft.
    const flags = u16(at + 6);
    if (flags !== e.flags && flags !== (e.flags | 8)) invalid();
    const nameEnd = at + 30 + u16(at + 26);
    if (!e.raw.equals(bytes.subarray(at + 30, nameEnd))) invalid();
    const start = nameEnd + u16(at + 28);
    cursor = start + e.compressed;
    if (cursor > directory || (e.folder && e.size)) invalid();
    const fields = [e.checksum, e.compressed, e.size];
    const descriptor = !!(flags & 8);
    fields.forEach((value, i) => {
      const local = u32(at + 14 + i * 4);
      if (local !== value && !(descriptor && !local)) invalid();
    });
    const data = bytes.subarray(start, cursor);
    if (descriptor) {
      if (u32(cursor) === 0x08074b50) cursor += 4;
      if (cursor + 12 > directory || fields.some((v, i) => u32(cursor + i * 4) !== v)) invalid();
      cursor += 12;
    }
    if (e.size > target.remaining || (!e.folder && target.files.length >= MAX_FILES)) limit();
    let content = data;
    if (e.method === 8) {
      // Das Betriebslimit gilt beim Dekomprimieren, auch wenn beide Header lügen.
      const result = inflateRawSync(data, { maxOutputLength: Math.max(1, e.size), info: true });
      if (result.engine.bytesWritten !== data.length) invalid();
      content = result.buffer;
    }
    if (content.length !== e.size || crc32(content) !== e.checksum) invalid();
    if (!e.folder) target.add(e.name, content);
  }
  if (cursor !== directory) invalid();
}

async function extractMail(bytes, target) {
  const parser = new MailParser({
    ignoreEmbedded: true, skipHtmlToText: true, skipTextToHtml: true,
    skipImageLinks: true, keepDeliveryStatus: true, checksumAlgo: false,
    maxChildNodes: MAX_FILES * 2
  });
  parser.end(bytes);
  for await (const part of parser) {
    if (part.type !== 'attachment') continue;
    try {
      if (target.files.length >= MAX_FILES) limit();
      const chunks = [];
      let size = 0;
      for await (const chunk of part.content) {
        size += chunk.length;
        if (size > target.remaining) limit();
        chunks.push(chunk);
      }
      target.add(part.filename || 'Anlage-' + target.files.length + '.bin', Buffer.concat(chunks, size));
    } finally {
      part.release();
    }
  }
}

async function unpack(files) {
  try {
    if (!Array.isArray(files)||files.length!==1||!/\.(zip|eml)$/i.test(files[0]?.name)) return collection(files).files;
    const original = {name:basename(files[0].name),bytes:files[0].bytes};
    if (!Buffer.isBuffer(original.bytes)||!original.bytes.length) invalid();
    if (original.bytes.length>budget.maxOriginalBytes) limit();
    const target=collection([],original);
    if (/\.zip$/i.test(original.name)) unzip(original.bytes, target);
    else await extractMail(original.bytes, target);
    if (!target.files.length) invalid();
    return [...target.files, { ...original, original: true }];
  } catch (error) {
    if (error.code === 'EBO_BUNDLE_LIMIT') limit();
    invalid(); // Keine Parserdetails, Dateinamen oder Inhalte nach außen geben.
  }
}

module.exports = { pack, unpack,zipChunks };
