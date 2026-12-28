'use strict';

const { check, hash, safeId } = require('./exchange');

// Lokaler Hinweis, keine amtliche Einwilligung und keine Freischaltung in SAFE.
// Bei Änderungen des Hinweises muss die Bestätigung erneuert werden.
const CONSENT_VERSION = 'lokal-2026-12-28.1';
const noticeUrl = 'https://egvp.justiz.de/buerger_organisationen/index.php';
const notice = 'Ich bestätige die angegebenen Daten für die lokale Vorbereitung. ' +
  'Name und Anschrift bleiben im Postfachprofil. Es werden keine Daten an SAFE übermittelt und kein Postfach eingerichtet. ' +
  'Bei einem späteren amtlichen Eintrag werden Name und Anschrift für Berechtigte sichtbar. ' +
  'Ein Widerruf hier entfernt die lokale Karte und ändert kein bestehendes Postfach bei der Justiz.';

const fields = Object.freeze({name:255, street:255, houseNumber:10, postalCode:20, city:255});
const blocked = /[\p{C}\p{Zl}\p{Zp}<>]/u;
function plain(value) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}
function exactKeys(value, keys) {
  return plain(value) && Object.keys(value).length === keys.length && keys.every(k=>Object.hasOwn(value,k));
}

function validateCard(value) {
  check(plain(value),'Die Postfachdaten fehlen.');
  const result = {};
  for (const [key,limit] of Object.entries(fields)) {
    const raw = value[key];
    check(Object.hasOwn(value,key) && typeof raw === 'string' && raw.length <= limit * 4 &&
      !blocked.test(raw),'Bitte Name, Straße, Hausnummer, Postleitzahl und Ort vollständig angeben.');
    const text = raw.normalize('NFC').trim().replace(/\p{Zs}+/gu,' ');
    check([...text].length <= limit && /[\p{L}\p{N}]/u.test(text),
      'Bitte die Postfachdaten auf Vollständigkeit und zulässige Länge prüfen.');
    result[key] = text;
  }
  check(/[\p{L}]/u.test(result.name) && /[\p{L}]/u.test(result.city),
    'Bitte Name und Ort prüfen.');
  check(/^[\p{L}\p{N} -]+$/u.test(result.postalCode) && /[0-9]/.test(result.postalCode),
    'Bitte die Postleitzahl prüfen.');
  return result;
}

function sameCard(a,b) {
  return Object.keys(fields).every(k=>a?.[k] === b?.[k]);
}

// Bindet die lokale Bestätigung an genau den angezeigten Datenstand.
// Integrität und Nutzerbindung des gesamten Profils gewährleistet der Store.
function confirmationHash(card) {
  return hash(JSON.stringify([CONSENT_VERSION,noticeUrl,notice,...Object.keys(fields).map(k=>card[k])]));
}

function validTime(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    Date.parse(value) <= Date.now() && new Date(value).toISOString() === value;
}

function stateOf(value) {
  if (value == null) return 'empty';
  if (!plain(value) || Object.hasOwn(value,'revokedAt')) return 'revoked';
  try {
    if (!exactKeys(value,['card','consent']) || !exactKeys(value.card,Object.keys(fields)) ||
        !sameCard(validateCard(value.card),value.card)) return 'renew';
  } catch { return 'renew'; }
  if (value.consent === null) return 'draft';
  return exactKeys(value.consent,['version','at','digest']) && value.consent.version === CONSENT_VERSION &&
    validTime(value.consent.at) && value.consent.digest === confirmationHash(value.card) ? 'ready' : 'renew';
}

function status(value) {
  const state = stateOf(value);
  return {state, version:CONSENT_VERSION, consented:state === 'ready', registered:false, canSend:false,
    noticeUrl, notice};
}

// previous stammt immer aus dem entschlüsselten, revisionsgeprüften Profil.
// Auch ein geänderter Name oder eine geänderte Anschrift erfordert neues Bestätigen.
function registration(previous,input) {
  const invalid = 'Ungültige Aktion für die lokale Postfachvorbereitung.';
  check(plain(input),invalid);
  const at = new Date().toISOString();
  switch (input.action) {
    case 'save': {
      check(exactKeys(input,['action',...Object.keys(fields)]),invalid);
      const card = validateCard(input);
      const keep = stateOf(previous) === 'ready' && sameCard(previous.card,card);
      return {card, consent:keep ? {...previous.consent} : null};
    }
    case 'consent': {
      check(exactKeys(input,['action','version','confirm']) && input.confirm === true,
        'Bitte den lokalen Hinweis ausdrücklich bestätigen.');
      check(input.version === CONSENT_VERSION,'Der Hinweis hat sich geändert. Bitte erneut lesen.',409);
      check(['draft','renew'].includes(stateOf(previous)) && exactKeys(previous,['card','consent']),
        'Bitte die Postfachdaten zuerst speichern.',409);
      const card = validateCard(previous.card);
      check(sameCard(previous.card,card),'Bitte die Postfachdaten erneut speichern.',409);
      return {card, consent:{version:CONSENT_VERSION,at,digest:confirmationHash(card)}};
    }
    case 'revoke':
      check(exactKeys(input,['action','confirm']) && input.confirm === true,
        'Bitte den lokalen Widerruf ausdrücklich bestätigen.');
      return {revokedAt:at};
    default:
      check(false,invalid);
  }
}

function assertSingleRecipient(value) {
  check(typeof value === 'string' && value.length && safeId(value) === value,
    'Bitte genau eine SAFE-ID als Empfänger angeben.');
  return value;
}

function preflight(value,packet) {
  let singleRecipient = false;
  try {
    assertSingleRecipient(packet?.toSafeId);
    singleRecipient = !['toSafeIds','recipients','cc','bcc'].some(k=>Object.hasOwn(packet,k));
  } catch { /* Auch Gerichtskennziffern allein ersetzen keine SAFE-ID. */ }
  const current = status(value);
  const senderMatches = current.consented && typeof packet?.from === 'string' &&
    packet.from.normalize('NFC') === value.card.name;
  return {...current, singleRecipient, senderMatches, directoryChecked:false};
}

module.exports = { CONSENT_VERSION, registration, status, preflight, assertSingleRecipient,
  validateCard, sameCard };
