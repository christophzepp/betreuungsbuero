'use strict';

const { randomUUID } = require('node:crypto');
const { buildXJustiz, parseXJustiz } = require('./xjustiz');
const { InputError, check, hash, safeId } = require('./exchange');

const XML = 'xjustiz_nachricht.xml';
const invalid = 'Die gespeicherte eEB-Anforderung ist nicht eindeutig oder unvollständig.';
const permitted = new Set(['revision', 'profileRevision', 'confirm', 'representative', 'receivedOn', 'reasonCode', 'reason']);

// Stets das hinterlegte Original und seine gespeicherten Anlagen verwenden.
// Die Einschätzung zu Absender und Dokumenten bleibt eine Angabe des Imports.
function requestData(source, read) {
  check(!source.simulation, 'Aus einer simulierten Zustellung kann kein eEB vorbereitet werden.', 409);
  check(source.kind === 'inbox' && source.eebRequested && !source.eebReplyId,
    'Für diesen Eingang ist keine offene eEB-Anforderung vorhanden.', 409);
  const documents = source.files.filter(f => !f.original && !f.receipt);
  const xml = documents.filter(f => f.name.toLowerCase() === XML);
  check(xml.length === 1, invalid, 409);
  const original = read(xml[0]);
  check(original.name === xml[0].name && hash(original.bytes) === xml[0].sha256, invalid, 409);
  let request;
  try { request = parseXJustiz(original.bytes); }
  catch { throw new InputError(invalid, 422); }
  check(request.messageType === '0005005' && request.eebRequested && request.eebFiles?.length &&
    request.messageId === source.messageId && request.version === source.version &&
    request.from === source.from && request.to === source.to &&
    request.ownRef === source.ownRef && request.otherRef === source.otherRef, invalid, 422);
  const byName = new Map(documents.map(file => [file.name,file]));
  check(byName.size === documents.length && !request.files.some(name =>
    /^(?:xjustiz_nachricht\.xml|vhn\.xml(?:\.p7s|\.pkcs7)?)$/i.test(name)), invalid, 422);
  const missing = request.files.filter(name => !byName.has(name));
  return {request, byName, sha256:xml[0].sha256, preview:{
    revision:source.revision, eebFiles:request.eebFiles, eebIssuedOn:request.eebIssuedOn || '', missing
  }};
}

function prepareEeb(source, profile, body, read, now = new Date()) {
  check(profile.from, 'Bitte zuerst das Absenderprofil einrichten.');
  check(body && body.confirm === true, 'Bitte die Entscheidung zum eEB ausdrücklich bestätigen.');
  check(Object.keys(body).every(key => permitted.has(key)), 'Diese Angabe ist für eine eEB-Antwort nicht vorgesehen.');
  const {request, byName, sha256, preview} = requestData(source, read);
  const {receivedOn, reasonCode, reason, representative} = body;
  if (receivedOn !== undefined) {
    check(!preview.missing.length, 'Eine Bestätigung ist bei fehlenden Dateien gesperrt.', 422);
    check(!preview.eebIssuedOn || (typeof receivedOn === 'string' && receivedOn >= preview.eebIssuedOn),
      'Das Empfangsdatum liegt vor dem Erstellungsdatum der Anforderung.', 422);
    // Vollständigkeit und Integrität erneut prüfen, auch bei älteren Importen.
    for (const name of request.files) {
      const file = byName.get(name);
      const content = read(file);
      check(content.name === name && content.bytes.length === file.size && hash(content.bytes) === file.sha256,
        'Die angeforderten Dokumente konnten nicht vollständig geprüft werden.', 409);
    }
  }
  const fromSafeId = safeId(profile.fromSafeId);
  const toSafeId = safeId(request.fromSafeId);
  check(!fromSafeId || !toSafeId || fromSafeId.toLowerCase() !== toSafeId.toLowerCase(),
    'Absender und Empfänger des eEB haben dieselbe SAFE-ID.', 422);
  check(!fromSafeId || !request.toSafeId || fromSafeId.toLowerCase() === request.toSafeId.toLowerCase() ||
    representative === true, 'Die Empfängerkennung der Anforderung weicht vom Profil ab. Bitte die Berechtigung prüfen.', 422);
  const messageId = randomUUID();
  const createdAt = now.toISOString();
  let bytes, result;
  try {
    bytes = Buffer.from(buildXJustiz({
      messageType:'2200007', messageId, createdAt, files:[], replyTo:request.messageId,
      from:profile.from, to:request.from, toCourtCode:request.fromCourtCode,
      ownRef:/^(neu|unbekannt)$/i.test(request.otherRef) ? '' : request.otherRef,
      otherRef:request.ownRef || 'unbekannt',
      eeb:{receivedOn, reasonCode, reason, representative}
    }));
    result = parseXJustiz(bytes);
  } catch (error) {
    if (error.code === 'EBO_XJUSTIZ_INVALID') throw new InputError(error.message, 422);
    throw error;
  }
  check(result.messageType === '2200007' && result.messageId === messageId && result.replyTo === request.messageId &&
    result.toCourtCode === request.fromCourtCode && !result.files.length, invalid, 422);
  const {files, ...metadata} = result;
  // 2200007 hat keine Grunddaten. Die Adresse bleibt außerhalb des XML an
  // die gespeicherte Anforderung gebunden und ist nicht per SAFE verifiziert.
  const fields = {...metadata, createdAt, replyId:source.id, fromSafeId, toSafeId,
    eebSource:{messageId:request.messageId, fromSafeId:toSafeId, sha256}};
  return {fields, preview, file:{name:XML, bytes}};
}

module.exports = {requestData, prepareEeb};
