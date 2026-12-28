'use strict';

const { InputError, hash, pdf, detached, safeId } = require('./exchange');
const { parseXJustiz,normalizeExtras } = require('./xjustiz');
const { tiff } = require('./formats');
const { MAX_FILES,MAX_BYTES } = require('./limits');
const {isDeepStrictEqual}=require('node:util');

const XML = 'xjustiz_nachricht.xml';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function verify(condition) {
  if (!condition) throw new InputError('Das vorbereitete XJustiz-Paket ist unvollständig oder widersprüchlich.', 409);
}

// Der Aufrufer autorisiert den gespeicherten Stand und bindet den Leser
// an ihn (fid => store.file(actor, entry, fid)). Das Ergebnis bleibt im
// Arbeitsspeicher des Servers. Die Funktion führt keinen Versand durch.
function preparePackage(entry, readFile, summaryOnly=false) {
  if (entry?.kind !== 'prepared') {
    throw new InputError('Zuerst ein XJustiz-Paket vorbereiten.', 409);
  }
  verify(typeof entry.messageId === 'string' && UUID.test(entry.messageId));
  verify(Array.isArray(entry.files) && typeof readFile === 'function');
  const ids = new Set();
  const names = new Set();
  const documents = [];
  let xml;
  let total = 0;
  for (const f of entry.files) {
    verify(f && typeof f.id === 'string' && f.id && !ids.has(f.id));
    ids.add(f.id);
    // Auch PDF- und XML-Belege gehören nicht zur ursprünglichen Sendung.
    if (f.receipt === true) continue;
    verify(!f.original && !f.receipt && typeof f.name === 'string' && !names.has(f.name.toLowerCase()));
    names.add(f.name.toLowerCase());
    verify(Number.isSafeInteger(f.size) && f.size > 0);
    total += f.size;
    verify(total <= MAX_BYTES);
    if (f.name === XML) xml = f;
    else {
      verify(documents.length < MAX_FILES-1 && f.name.length <= 90 && /^[a-z0-9äöüß_-]+\.(pdf|tiff?)(\.(pkcs7|p7s))?$/i.test(f.name));
      documents.push(f);
    }
  }
  const basis=entry.messageType==='0005006';
  const receipt=entry.messageType==='2200007';
  verify(xml && (basis||receipt?!documents.length:documents.some(f=>/\.pdf$/i.test(f.name))));
  if (entry.documentClasses !== undefined) {
    verify(Array.isArray(entry.documentClasses) && documents.length === entry.documentClasses.length);
  }

  function read({ id, name, size, sha256 }) {
    let file;
    try {
      file = readFile(id);
    } catch {
      throw new InputError('Die freigegebene Datei konnte nicht geprüft werden.', 409);
    }
    verify(file && file.id === id && file.name === name && !file.original && !file.receipt &&
      file.size === size && file.sha256 === sha256 && Buffer.isBuffer(file.bytes) && file.bytes.length === size);
    // Eigenständige Kopie, auch wenn der Leser einen Puffer mehrfach verwendet.
    const bytes = summaryOnly ? file.bytes : Buffer.from(file.bytes);
    verify(hash(bytes) === sha256);
    return { name, bytes, size, sha256 };
  }

  const original = read(xml);
  let meta;
  try {
    meta = parseXJustiz(original.bytes);
  } catch {
    throw new InputError('Die gespeicherte XJustiz-Nachricht lässt sich nicht prüfen.', 409);
  }
  verify(meta.messageId === entry.messageId && meta.version === entry.version);
  verify(basis===(meta.messageType==='0005006'));
  verify(receipt===(meta.messageType==='2200007'));
  if (receipt) {
    // Das EEB-Fachmodul übermittelt keine Instanzdaten. Die außerhalb
    // des XML gespeicherte Ziel-ID stammt aus der konkreten Anforderung.
    verify(isDeepStrictEqual(meta.eeb, entry.eeb) && typeof entry.replyId === 'string' && UUID.test(entry.replyId) &&
      entry.eebSource?.messageId === meta.replyTo && entry.eebSource.fromSafeId === entry.toSafeId &&
      /^[a-f0-9]{64}$/.test(entry.eebSource.sha256));
  }
  try { verify(isDeepStrictEqual(normalizeExtras(meta),normalizeExtras(entry))); }
  catch { verify(false); }
  verify(meta.files.length === documents.length && !meta.eebRequested);
  for (const key of ['from', 'to', 'toCourtCode', 'toSafeId', 'subject', 'ownRef', 'replyTo',
    'priority', 'confidentialReason', 'subjectArea']) {
    if (receipt && key === 'toSafeId') continue;
    const expected = entry[key] ?? '';
    verify(typeof expected === 'string' && meta[key] === expected.normalize('NFC'));
  }
  const ref = entry.otherRef;
  verify(typeof ref === 'string' && ref && meta.otherRef ===
    (/^(neu|unbekannt)$/i.test(ref) ? ref.toLowerCase() : ref.normalize('NFC')));
  // Die SAFE-ID des Absenders stammt aus dem festgeschriebenen Profil.
  // Auch syntaktisch passende IDs müssen vor echtem Versand in SAFE geprüft werden.
  let fromSafeId, toSafeId;
  try {
    fromSafeId = safeId(entry.fromSafeId);
    toSafeId = safeId(receipt ? entry.toSafeId : meta.toSafeId);
  } catch {
    throw new InputError('Die gespeicherten Postfachkennungen sind ungültig.', 409);
  }
  verify(!toSafeId || toSafeId !== fromSafeId);
  verify(!meta.fromSafeId || meta.fromSafeId === fromSafeId);

  // Vor dem ersten PDF-Zugriff sämtliche Referenzen abgleichen.
  for (const [index, descriptor] of documents.entries()) {
    verify(meta.files[index] === descriptor.name);
    verify(meta.documentClasses[index] === (entry.documentClasses?.[index] ?? '001'));
  }
  const files = documents.map(descriptor => {
    const file = read(descriptor);
    verify(pdf(file)||tiff(file)||(detached(file)&&names.has(file.name.slice(0,file.name.lastIndexOf('.')).toLowerCase())));
    return summaryOnly?{name:file.name,size:file.size}:file;
  });
  // XML niemals neu erzeugen. Das würde u.a. die Dokument-UUIDs ändern.
  files.push(original);
  return {
    messageId: meta.messageId, version: meta.version, from: meta.from, fromSafeId,
    to: meta.to, toSafeId, toCourtCode: meta.toCourtCode, files
  };
}

module.exports = { preparePackage };
