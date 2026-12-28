'use strict';

// Internes Prüfmodell für das gewöhnliche eBO. Es gibt keinen Netzwerkadapter,
// keine übernommenen Nutzer-URLs und keinen Pfad vom Prüfergebnis zum Versand.
const { check, safeId, InputError } = require('./exchange');
const { validateCard, sameCard, status, preflight, assertSingleRecipient } = require('./safe');

const POLL_INTERVAL_MS = 15 * 60 * 1000;
const FILTERS = Object.freeze({
  egvp_justiz:'Justiz', egvp_bebpo:'Behörden', egvp_bea:'Berufsstand Rechtsanwälte',
  egvp_ben:'Berufsstand Notare', egvp_best:'Berufsstand Steuerberater'
});
const unavailable = 'Das Verzeichnis konnte nicht aktuell und eindeutig geprüft werden.';
const denied = 'Das Postfach ist nicht verfügbar oder für diese Übergabe nicht zugelassen.';
const providers = new WeakMap();

// A2 betrifft Hintergrundabfragen. Ein zuvor abgerufenes Suchergebnis darf
// niemals eine frische Prüfung unmittelbar vor der Übergabe ersetzen (A14).
function pollDue(lastAttempt,now=Date.now()) {
  return Number.isSafeInteger(now) && now >= 0 && (lastAttempt === null ||
    (Number.isSafeInteger(lastAttempt) && lastAttempt >= 0 && now - lastAttempt >= POLL_INTERVAL_MS));
}

function id(value) {
  check(typeof value === 'string' && value.length && safeId(value) === value,denied);
  return value.toLowerCase();
}

/**
 * @typedef {{fingerprint:string,validFrom:number,validUntil:number,trusted:boolean,revoked:boolean}} TestCertificate
 * @typedef {{safeId:string,roles:string[],card:object,registered:boolean,active:boolean,
 *   identified:boolean,revoked:boolean,certificate:TestCertificate,
 *   intermediary:{url:string,certificate:TestCertificate},courtCode?:string}} TestRecord
 * @typedef {{request:object,complete:boolean,records:TestRecord[]}} TestResponse
 * @param {{senderId:string,intermediaries:string[],read:(request:object)=>TestResponse}} options
 *
 * Nur im Test zusammensetzen. Ein JSON-Objekt kann keinen Provider ersetzen.
 * read modelliert eine synchrone, vollständige Antwort für genau diese Abfrage.
 */
function createTestDirectory({senderId,intermediaries,read}) {
  check(typeof read === 'function' && Array.isArray(intermediaries) && intermediaries.length &&
    intermediaries.every(url=>typeof url === 'string' && /^https:\/\/[a-z0-9.-]+\.invalid\/[a-z0-9/_-]*$/i.test(url)),
    unavailable);
  const provider = Object.freeze({mode:'test'});
  providers.set(provider,{senderId,owner:id(senderId),urls:new Set(intermediaries),read});
  return provider;
}

function readFresh(adapter,params) {
  const request = Object.freeze(params);
  const start = Date.now();
  try {
    const response = adapter.read(request);
    check(response?.request === request && response.complete === true &&
      Array.isArray(response.records) && Date.now() >= start && Date.now() - start <= 5000,unavailable,503);
    return structuredClone(response.records);
  } catch {
    // Fremde Fehler (etwa mit Inhalten oder Kennungen) bleiben intern.
    throw new InputError(unavailable,503);
  }
}

function validCertificate(cert,now) {
  return cert?.trusted === true && cert.revoked === false &&
    Number.isSafeInteger(cert.validFrom) && Number.isSafeInteger(cert.validUntil) &&
    cert.validFrom <= now && now < cert.validUntil &&
    typeof cert.fingerprint === 'string' && /^[a-f0-9]{64}$/i.test(cert.fingerprint);
}

function mailbox(record,adapter,now,own=false) {
  try {
    const key = id(record.safeId);
    if ((adapter.owner === key) !== own || record.registered !== true || record.identified !== true ||
        record.active !== true || record.revoked !== false || !Array.isArray(record.roles) ||
        !record.roles.length || !validCertificate(record.certificate,now) ||
        !adapter.urls.has(record.intermediary?.url) || !validCertificate(record.intermediary.certificate,now) ||
        (record.readerCertificate !== undefined && !validCertificate(record.readerCertificate,now))) return null;
    const roles = Array.from(record.roles,r=>r.toLowerCase());
    // Unbekannte bzw. gemischte Rollen nicht stillschweigend freigeben.
    if (own ? !roles.includes('egvp_ebo') || !roles.every(r=>['egvp_ebo','zuzu'].includes(r))
      : !roles.every(r=>Object.hasOwn(FILTERS,r))) return null;
    const card = validateCard(record.card);
    if (!sameCard(card,record.card)) return null;
    const courtCode = record.courtCode ?? '';
    if (typeof courtCode !== 'string' || (courtCode &&
      (!roles.includes('egvp_justiz') || !/^[a-z0-9_-]{1,255}$/i.test(courtCode)))) return null;
    return {safeId:record.safeId,card,courtCode,filters:[...new Set(roles.map(r=>FILTERS[r]).filter(Boolean))]};
  } catch { return null; }
}

function lookup(adapter,safeId) {
  const records = readFresh(adapter,{kind:'lookup',safeId});
  check(records.length === 1 && records[0]?.safeId === safeId,denied,409);
  return records[0];
}

// Reiner Abgleich beider frisch gelesenen, serverseitig bestimmten Datensätze.
// Eine für die Prüfung zugelassene Testidentität berechtigt nie zu Echtbetrieb.
function compare(registration,packet,adapter,sender,target,now) {
  const from = mailbox(sender,adapter,now,true);
  const to = mailbox(target,adapter,now);
  check(from && to && sameCard(from.card,registration.card) && from.card.name === packet.from &&
    from.safeId === packet.fromSafeId && to.safeId === packet.toSafeId && to.card.name === packet.to &&
    (!packet.toCourtCode || to.courtCode === packet.toCourtCode),denied,409);
  return Object.freeze({mode:'test',matched:true,registered:false,canSend:false});
}

function checkHandover(registration,packet,provider) {
  const adapter = providers.get(provider);
  check(adapter,unavailable,503);
  const local = preflight(registration,packet);
  check(local.consented && local.senderMatches,denied,409);
  const allowed = ['from','fromSafeId','to','toSafeId','toCourtCode','version','messageId','files'];
  check(Object.keys(packet).every(key=>allowed.includes(key)) && typeof packet.to === 'string' &&
    (packet.toCourtCode === undefined || typeof packet.toCourtCode === 'string'),denied);
  const targetId = assertSingleRecipient(packet.toSafeId);
  check(id(packet.fromSafeId) === adapter.owner && id(targetId) !== adapter.owner,denied,409);
  const start = Date.now();
  const sender = lookup(adapter,packet.fromSafeId);
  const identity = mailbox(sender,adapter,Date.now(),true);
  check(identity && sameCard(identity.card,registration.card),denied,409);
  const target = lookup(adapter,targetId);
  const now = Date.now();
  check(now >= start && now - start <= 5000,unavailable,503);
  return compare(registration,packet,adapter,sender,target,now);
}

// Bewusst begrenzter Suchumfang der Simulation, SAFE-Standard 1.5, Abschnitte 2–5.
const searchFields = {
  name:[2,255],street:[3,255],houseNumber:[1,10],postalCode:[1,20],city:[2,255],
  safeId:[1,255],courtCode:[1,255]
};
function normalizeQuery(input) {
  check(input && Object.getPrototypeOf(input) === Object.prototype && Object.keys(input).length,
    'Bitte mindestens einen Suchparameter angeben.');
  const result = {};
  for (const [k,v] of Object.entries(input)) {
    if (k === 'filters') {
      check(Array.isArray(v) && v.length && v.length <= Object.keys(FILTERS).length &&
        Array.from(v).every(label=>Object.values(FILTERS).includes(label)),'Bitte die Postfachart prüfen.');
      result.filters = Object.freeze([...new Set(v)]);
      continue;
    }
    check(Object.hasOwn(searchFields,k) && typeof v === 'string' && v.length <= 1024 &&
      !/[\p{C}\p{Zl}\p{Zp}*?<>]/u.test(v),'Die Suchparameter sind ungültig.');
    const text = v.trim().normalize('NFC').toLowerCase();
    const [min,max] = searchFields[k];
    check(text && [...text].length <= max && (k === 'name' || [...text].length >= min),
      'Bitte die Länge der Suchangabe prüfen.');
    if (k === 'safeId') id(text);
    result[k] = text;
  }
  return Object.freeze(result);
}

function matches(item,query) {
  return Object.entries(query).every(([key,expected])=>{
    if (key === 'filters') return expected.some(filter=>item.filters.includes(filter));
    const actual = (item.card[key] ?? item[key]).toLowerCase();
    if (key === 'safeId' || key === 'courtCode' || (key === 'name' && [...expected].length < 2)) {
      return actual === expected;
    }
    if (key === 'postalCode') return actual.startsWith(expected);
    return expected.split(/\s+/u).every(word=>actual.includes(word));
  });
}

function search(registration,input,provider) {
  const adapter = providers.get(provider);
  check(adapter,unavailable,503);
  const query = normalizeQuery(input);
  check(status(registration).consented,denied,409);
  const owner = lookup(adapter,adapter.senderId);
  const from = mailbox(owner,adapter,Date.now(),true);
  check(from && sameCard(from.card,registration.card),denied,409);
  const records = readFresh(adapter,{kind:'search',query});
  const found = [];
  const seen = new Set();
  const now = Date.now();
  for (const row of records) {
    const item = mailbox(row,adapter,now);
    if (!item || !matches(item,query)) continue;
    const key = id(item.safeId);
    check(!seen.has(key),unavailable,503);
    seen.add(key);
    found.push(item);
    check(found.length <= 100,'Mehr als 100 Treffer. Bitte die Suche eingrenzen.');
  }
  return found;
}

module.exports = {pollDue,createTestDirectory,checkHandover,search};
