'use strict';

const { randomUUID } = require('node:crypto');
const { XMLBuilder, XMLParser, XMLValidator } = require('fast-xml-parser');
const { version: productVersion } = require('../../../package.json');
const courts = require('./courts.json');

// https://xjustiz.justiz.de/XJustiz-Versionen/ (GDS 0005005).
// Die Typ-3-Codelisten haben eigene Versionen, siehe XRepository, jeweils
// urn:xoev-de:xjustiz:codeliste:gds.{sachgebiet,dokumentklasse,gerichte}.
const NS = 'http://www.xjustiz.de';
const SGO = 'nachricht.gds.uebermittlungSchriftgutobjekte.0005005';
const { areas, formatXJustizSubject } = require('./xjustiz-codes');
const CLASSES = new Set('001 003 006 007 008 009 010 011 012 013 014 015 016 017 018 019 020 021'.split(' '));
// urn:xoev-de:xjustiz:codeliste:gds.sendungsprioritaet_1.2
const priorities = new Set(['001', '010', '020', '030', '040', '050']);
const validPriority = value => value === '' || priorities.has(value);
const validDocumentClass = value => CLASSES.has(value);
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const COURT = /^(?:[A-Z]\d{4}[A-Z]?|\d[A-Z]\d{4})$/;
const FILE = /^[a-z0-9äöüß_-]+\.(?:pdf|tiff?)$/i;
const unsafe = /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ufffe\uffff\p{Cs}]/u;

// Einzeilige Angaben, nach NFC. DIN 91379, gemeinsame Einzelzeichen aus C und D
// sowie die zusätzlichen Zeichen für Namen (D). Nicht stillschweigend ersetzen.
const COMMON = /[ -~¡-¬®-žƇƈƏƗƠơƯưƷǍ-ǜǞǟǢ-ǰǴǵǸ-ǿȒȓȘ-țȞȟȧ-ȳəɨʒʹʺʾʿˈˌḂḃḆḇḊ-ḑḗḜ-ḫḯ-ḷḺḻṀ-ṉṒ-ṛṞ-ṣṪ-ṯẀ-ẇẌ-ẗẞẠ-ỹ’‡€]/u;
const EXTRA_NAME = /[ƒʰʳˆ˜ˢΆΈ-ΊΌΎ-ΡΣ-ώᵈᵗ‘-‚“-„†…‰′″‹›⁰⁴-⁹ⁿ-₉™∞≤≥]/u;

function invalid(message = 'Die Datei enthält keine lesbare XJustiz-Nachricht.') {
  throw Object.assign(new Error(message), { status: 400, code: 'EBO_XJUSTIZ_INVALID' });
}

function field(value, { required = false, name = false } = {}) {
  if (typeof value !== 'string' || value.length > 1024 || unsafe.test(value) ||
      (required && !value.trim())) {
    invalid('Bitte Namen, Aktenzeichen und Verfahrensgegenstand für XJustiz prüfen.');
  }
  const normalized = value.trim().normalize('NFC');
  for (const char of normalized) {
    if (!COMMON.test(char) && !(name ? EXTRA_NAME.test(char) : char === '\u00a0')) {
      invalid('XJustiz unterstützt ein Zeichen in Name, Aktenzeichen oder Betreff nicht. Bitte Sonderzeichen und Gedankenstriche prüfen.');
    }
  }
  return normalized;
}

function reference(value) {
  if (!value || /^unbekannt$/i.test(value)) return { 'tns:aktenzeichen.unbekannt': true };
  if (/^neu$/i.test(value)) return { 'tns:aktenzeichen.neu': true };
  return { 'tns:aktenzeichen.freitext': value };
}

const BASE = 'nachricht.gds.basisnachricht.0005006';
const EEB = 'nachricht.eeb.zuruecklaufend.2200007';
const HISTORICAL = /^xjustiz_nachricht_([a-fA-F0-9-]+)\.xml$/;
const SIGNATURE = /\.(?:pkcs7|p7s)$/i;
const MAX_XML = 8 * 1024 * 1024;

// Empfänger von XML müssen die übergebenen Namen bytegetreu wiederfinden.
// Deshalb die optionale Benennung nur vor der Paketbildung vornehmen.
function attachments(names, allowSignatureTrim = false) {
  if (!Array.isArray(names) || names.length > 1000) invalid('Bitte höchstens 1000 Anlagen angeben.');
  const used = new Set();
  const originals = new Map();
  for (const name of names) {
    if (typeof name !== 'string' || (allowSignatureTrim ? name.replace(SIGNATURE, '') : name).length > 90 ||
        used.has(name.toLowerCase())) {
      invalid('Bitte eindeutige Dateinamen mit höchstens 90 Zeichen verwenden.');
    }
    used.add(name.toLowerCase());
    const base = name.replace(SIGNATURE, '');
    if (!FILE.test(base) && !UUID.test(HISTORICAL.exec(base)?.[1] || '')) {
      invalid('Dateiname oder Endung ist für XJustiz ungültig. Bitte auch Punkte und Leerzeichen prüfen.');
    }
    if (base === name) originals.set(name, []);
  }
  for (const name of names) {
    const base = name.replace(SIGNATURE, '');
    if (base === name) continue;
    if (!originals.has(base)) invalid('Zu einer getrennten Signatur fehlt die gleichnamige Datei.');
    originals.get(base).push(name);
  }
  return originals;
}

function numberAttachments(names) {
  const originals = attachments(names, true);
  const documents = [...originals.keys()].filter(name => FILE.test(name));
  const width = Math.max(2, String(documents.length).length);
  const renamed = new Map();
  for (const [index, name] of documents.entries()) {
    const prefix = documents.length > 1 ? String(index + 1).padStart(width, '0') + '_' : '';
    const dot = name.lastIndexOf('.');
    const end = name.slice(dot);
    const signatures = originals.get(name);
    const reserve = Math.max(0, ...signatures.map(file => file.length - name.length));
    const stem = name.slice(0, dot);
    const numbered = (stem.startsWith(prefix) ? stem : prefix + stem).slice(0, 90 - end.length - reserve) + end;
    renamed.set(name, numbered);
    for (const file of signatures) renamed.set(file, numbered + file.slice(name.length));
  }
  return names.map(name => renamed.get(name) || name);
}

function normalizeExtras(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Bitte die Zusatzangaben prüfen.');
  const { participants = [], relatedCases = [], eventCodes = [] } = input;
  if (!Array.isArray(participants) || participants.length > 100 ||
      !Array.isArray(relatedCases) || relatedCases.length > 50 ||
      !Array.isArray(eventCodes) || eventCodes.length > 10 || new Set(eventCodes).size !== eventCodes.length ||
      eventCodes.some(code => typeof code !== 'string' || !/^\d{3}$/.test(code) || +code < 1 || +code > 347)) {
    invalid('Bitte Beteiligte, weitere Verfahren und Ereignisse prüfen.');
  }
  function item(value, name = false) {
    const result = field(value, { name, required: true });
    if (result.length > 255) invalid('Bitte höchstens 255 Zeichen je Zusatzangabe verwenden.');
    return result;
  }
  function personalName(value) {
    const result = item(value);
    // DIN 91379 Datentyp A, Teilmenge der oben geprüften Zeichen.
    if (!/^[\p{L} ',.\x60~¨´·ʹʺʾʿˈˌ’‡-]+$/u.test(result) || /[ªºµ]/.test(result)) invalid('Bitte Vor- und Nachnamen prüfen.');
    return result;
  }
  return {
    participants: participants.map(person => {
      if (!person || (person.organization && (person.firstName || person.lastName))) invalid('Bitte Person oder Organisation angeben.');
      if (person.organization) return { organization: item(person.organization, true) };
      return { ...(person.firstName && { firstName: personalName(person.firstName) }), lastName: personalName(person.lastName) };
    }),
    relatedCases: relatedCases.map(record => {
      if (!record || (record.courtCode && (record.authority || typeof record.courtCode !== 'string' || !COURT.test(record.courtCode)))) {
        invalid('Bitte je Verfahren eine aktenführende Stelle oder einen Gerichtscode angeben.');
      }
      return { ...(record.courtCode ? { courtCode: record.courtCode } : { authority: item(record.authority, true) }),
        reference: item(record.reference) };
    }),
    eventCodes: eventCodes.slice()
  };
}

function participantXml(person, index) {
  const choice = person.organization
    ? { 'tns:organisation': { 'tns:bezeichnung': { 'tns:bezeichnung.aktuell': person.organization } } }
    : { 'tns:natuerlichePerson': { 'tns:vollerName': {
      ...(person.firstName && { 'tns:vorname': person.firstName }), 'tns:nachname': person.lastName
    } } };
  return { 'tns:beteiligter': { 'tns:beteiligtennummer': index + 1, 'tns:auswahl_beteiligter': choice } };
}

function instanceRef(value) {
  return { 'tns:aktenzeichen': { 'tns:auswahl_aktenzeichen': { 'tns:aktenzeichen.freitext': value } } };
}

function documentsXml(files, documentClasses) {
  const originals = attachments(files);
  return [...originals].map(([name, signatures], index) => {
    const category = documentClasses[files.indexOf(name)] ?? '001';
    if (!CLASSES.has(category)) invalid('Bitte die XJustiz-Dokumentklasse prüfen.');
    return {
      'tns:identifikation': { 'tns:id': randomUUID(), 'tns:nummerImUebergeordnetenContainer': index + 1 },
      'tns:xjustiz.fachspezifischeDaten': {
        'tns:dokumentklasse': { '@_listVersionID': '1.4', code: category },
        'tns:datei': [
          { 'tns:dateiname': name, 'tns:bestandteil': { code: '001' } },
          ...signatures.map(signature => ({
            'tns:dateiname': signature, 'tns:bestandteil': { code: '003' }, 'tns:dateiname.bezugsdatei': name
          }))
        ]
      }
    };
  });
}

function versionsAt(timestamp) {
  const day = berlinDay(timestamp);
  return {version:day >= '2027-04-30' ? '4.0.0' : '3.6.2',
    courtVersion:day >= '2026-12-31' ? '3.8' : '3.7', eventVersion:day >= '2027-01-05' ? '1.15' : '1.14'};
}

function currentProfile(entry,now=new Date()) {
  if(!Number.isFinite(Date.parse(entry.createdAt)))return false;
  const previous=versionsAt(new Date(entry.createdAt)), current=versionsAt(now);
  const hasCourt=entry.toCourtCode || entry.relatedCases?.some(r=>r.courtCode);
  return entry.version===current.version && previous.version===current.version &&
    (!hasCourt || previous.courtVersion===current.courtVersion) &&
    (!entry.eventCodes?.length || previous.eventVersion===current.eventVersion);
}

// Fachmodul EEB 3.1.1. Als Bezugs-ID gilt die XJustiz-ID der Anforderung,
// nicht die OSCI-ID und auch nicht die ID eines einzelnen Dokuments.
function eebValue(value, timestamp) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Bitte eine eEB-Antwort auswählen.');
  const {receivedOn, reasonCode, reason = '', representative = false} = value;
  if (typeof representative !== 'boolean') invalid('Bitte die Vertretung prüfen.');
  if (receivedOn !== undefined) {
    if (typeof receivedOn !== 'string' || reasonCode !== undefined || value.reason !== undefined ||
        !/^\d{4}-\d{2}-\d{2}$/.test(receivedOn) || receivedOn.startsWith('0000') ||
        !Number.isFinite(Date.parse(receivedOn)) || new Date(receivedOn).toISOString().slice(0,10) !== receivedOn) {
      invalid('Bitte ein gültiges Empfangsdatum ohne Störungsangaben eintragen.');
    }
    if (timestamp && receivedOn > berlinDay(timestamp)) invalid('Das Empfangsdatum darf nicht in der Zukunft liegen.');
    return {receivedOn, representative};
  }
  if (!['1','2','3'].includes(reasonCode) || typeof reason !== 'string' ||
      reason.length > (timestamp ? 500 : 2048) || unsafe.test(reason)) {
    invalid('Bitte einen eEB-Störungsgrund auswählen und die Erläuterung prüfen.');
  }
  return {reasonCode, reason:timestamp ? field(reason) : reason, representative};
}

function berlinDay(timestamp) {
  return new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Berlin'}).format(timestamp);
}

function eebXml(input, timestamp) {
  const value = eebValue(input, timestamp);
  return {
    ...(value.receivedOn ? {'tns:empfangsbestaetigung':value.receivedOn} : {
      'tns:stoerungsmeldung': {
        'tns:stoerungsID': {'@_listVersionID':'2.1', code:value.reasonCode},
        ...(value.reason && {'tns:stoerungsGrund':value.reason})
      }
    }),
    ...(value.representative && {'tns:zustellungsempfaenger.abweichend':true})
  };
}

function serialize(tag, header, body) {
  // XÖV-Kindelemente „code“ sind im Gegensatz zu den GDS-Elementen unqualifiziert.
  const xml = new XMLBuilder({ignoreAttributes:false, format:true}).build({
    ['tns:' + tag]: {'@_xmlns:tns':NS, 'tns:nachrichtenkopf':header, ...body}
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + xml;
}

function buildXJustiz({
  messageId, createdAt, from, to, toSafeId = '', toCourtCode = '', ownRef = '', otherRef = '',
  subject = '', subjectArea = '004', files, documentClasses = [], replyTo = '',
  priority = '', confidentialReason = '', messageType = '0005005', participants, relatedCases, eventCodes, eeb
} = {}) {
  if (typeof messageId !== 'string' || !UUID.test(messageId) ||
      typeof replyTo !== 'string' || (replyTo && !UUID.test(replyTo)) ||
      typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) {
    invalid('Nachrichtenkennung oder Erstellungszeitpunkt fehlt oder ist ungültig.');
  }
  const timestamp = new Date(createdAt);
  const {version,courtVersion,eventVersion}=versionsAt(timestamp);
  if (typeof subjectArea !== 'string' || !Object.hasOwn(areas, subjectArea)) invalid('Bitte ein gültiges XJustiz-Sachgebiet wählen.');
  if (!validPriority(priority)) invalid('Bitte die Sendungspriorität prüfen.');
  const reason = field(confidentialReason);
  if (typeof toCourtCode !== 'string' || (toCourtCode && !COURT.test(toCourtCode))) {
    invalid('Der XJustiz-Gerichtscode ist ungültig.');
  }
  const basis = messageType === '0005006';
  const receipt = messageType === '2200007';
  if (receipt && (!replyTo || replyTo.toLowerCase() === messageId.toLowerCase() || files?.length ||
      documentClasses?.length || participants?.length || relatedCases?.length || toSafeId || subject)) {
    invalid('Ein rücklaufendes eEB benötigt eine eigene ID und den Bezug zum Eingang. Anlagen und Grunddaten sind ausgeschlossen.');
  }
  if (!receipt && eeb !== undefined) invalid('Die eEB-Angaben passen nicht zum Nachrichtentyp.');
  if (!Array.isArray(files) || !Array.isArray(documentClasses) || (!basis && !receipt && messageType !== '0005005') ||
      (basis || receipt ? files.length || documentClasses.length : !files.length)) {
    invalid('Die Basisnachricht ist nur ohne Anlagen möglich. Für Schriftgut bitte Dokumente hinzufügen.');
  }
  const documents = documentsXml(files, documentClasses);
  const extras = normalizeExtras({ participants, relatedCases, eventCodes });
  if (eventVersion === '1.14' && extras.eventCodes.some(code => +code > 345)) invalid('Ereignis noch nicht gültig.');
  const recipientRef = field(otherRef);

  // SAFE-ID und sprechender Name sind verschiedene Angaben. Absenderidentität und
  // die tatsächliche Adressierung sind Sache der Transportkomponente (VHN/SAFE).
  const recipient = toCourtCode
    ? { 'tns:gericht': { '@_listVersionID': courtVersion, code: toCourtCode } }
    : { 'tns:sonstige': field(to, { required: true, name: true }) };
  const sender = { 'tns:sonstige': field(from, { required: true, name: true }) };
  const senderRef = field(ownRef);
  const topic = field(subject);
  const header = {
    '@_xjustizVersion': version,
    'tns:erstellungszeitpunkt': timestamp.toISOString(),
    'tns:absender': {
      'tns:informationen': { 'tns:auswahl_kommunikationspartner': sender },
      ...(senderRef && { 'tns:aktenzeichen': senderRef }),
      'tns:eigeneNachrichtenID': messageId
    },
    'tns:empfaenger': {
      'tns:informationen': {
        'tns:auswahl_kommunikationspartner': recipient,
        ...(!receipt && { 'tns:auswahl_verweisGrunddaten': version === '4.0.0'
          ? { 'tns:verweisInstanz': '1' } : { 'tns:ref.instanznummer': '1' } })
      },
      'tns:auswahl_aktenzeichen': reference(recipientRef),
      ...(replyTo && { 'tns:fremdeNachrichtenID': replyTo })
    },
    'tns:ereignis': extras.eventCodes.map(code => ({ '@_listVersionID': eventVersion, code })),
    'tns:herstellerinformation': {
      'tns:nameDesProdukts': 'Betreuungsbüro',
      'tns:herstellerDesProdukts': 'Betreuungsbüro',
      'tns:version': productVersion
    },
    ...(priority && { 'tns:sendungsprioritaet': { '@_listVersionID': '1.2', code: priority } }),
    ...(reason && { 'tns:auswahl_vertraulichkeit': { 'tns:vertraulichZuBehandelnGrund': reason } })
  };
  if (receipt) return serialize(EEB, header, {'tns:fachdaten':eebXml(eeb, timestamp)});
  const instance = {
    'tns:instanznummer': '1',
    'tns:sachgebiet': { '@_listVersionID': '2.6', code: subjectArea },
    'tns:auswahl_instanzbehoerde': recipient,
    ...(recipientRef && !/^(neu|unbekannt)$/i.test(recipientRef) && instanceRef(recipientRef)),
    ...(topic && { 'tns:verfahrensgegenstand': { 'tns:gegenstand': topic } }),
    ...(toSafeId && { 'tns:telekommunikation': {
      'tns:telekommunikationsart': { code: '008' }, 'tns:verbindung': field(toSafeId, { required: true })
    } })
  };
  const otherInstances = extras.relatedCases.map((record, index) => ({
    'tns:instanznummer': index + 2,
    'tns:auswahl_instanzbehoerde': record.courtCode
      ? { 'tns:gericht': { '@_listVersionID': courtVersion, code: record.courtCode } }
      : { 'tns:sonstige': record.authority },
    ...instanceRef(record.reference)
  }));
  return serialize(basis ? BASE : SGO, header, {
    'tns:grunddaten': { 'tns:verfahrensdaten': {
      'tns:instanzdaten': [instance, ...otherInstances], 'tns:beteiligung': extras.participants.map(participantXml)
    } },
    ...(!basis && { 'tns:schriftgutobjekte': { 'tns:dokument': documents } })
  });
}

// Eingehende Daten sind unbestätigte Metadaten. Keine Versionssperre (A21),
// keine DTDs, keine Auflösung von schemaLocation, keine Pfade aus den Daten.
// Nur Felder im XJustiz-Namensraum und die unqualifizierten XÖV-Codes auswerten.
function elements(nodes, parent = null) {
  const result = Object.create(null);
  for (const node of nodes) {
    const tag = Object.keys(node)[0];
    if (tag === '#text') continue;
    const attrs = node[':@'] || {};
    const ns = Object.create(parent);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === '@_xmlns') ns[''] = value;
      if (key.startsWith('@_xmlns:')) ns[key.slice(8)] = value;
    }
    const i = tag.indexOf(':');
    const prefix = i < 0 ? '' : tag.slice(0, i);
    const name = tag.slice(i + 1);
    if (ns[prefix] !== NS && !(name === 'code' && !prefix && !ns[''])) continue;
    const children = node[tag];
    const value = elements(children, ns);
    value['#text'] = children.map(child => child['#text'] || '').join('').trim();
    if (name === 'nachrichtenkopf') value['@version'] = attrs['@_xjustizVersion'] || '';
    if (name === 'gericht' || name.endsWith('.gericht')) value['@listVersion'] = attrs['@_listVersionID'];
    (result[name] ??= []).push(value);
  }
  return result;
}

function one(node, name) {
  const entries = node?.[name];
  if (entries?.length > 1) invalid();
  return entries?.[0];
}

function text(node, name) {
  return one(node, name)?.['#text'] || '';
}

function readXml(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_XML) invalid();
  try {
    const xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) invalid();
    let count = 0;
    const parser = new XMLParser({
      preserveOrder: true, ignoreAttributes: false, parseTagValue: false, trimValues: false,
      htmlEntities: true, ignoreDeclaration: true, ignorePiTags: true, maxNestedTags: 48,
      updateTag(name) {
        if (++count > 30000) invalid();
        return name;
      }
    });
    // Nach einer ignorierten Stylesheet-Anweisung kann zwischen den
    // Kommentaren vor dem Wurzelelement ein leerer Textknoten stehen.
    const parsed = parser.parse(xml).filter(node => typeof node['#text'] !== 'string' || node['#text'].trim());
    if (parsed.length !== 1) invalid();
    const root = elements(parsed);
    const [tag] = Object.keys(root);
    if (!tag || !/^nachricht\.[a-zA-Z0-9._-]+\.\d{7}$/.test(tag)) invalid();
    const message = one(root, tag);
    message['@type'] = tag;
    return message;
  } catch {
    invalid();
  }
}

function partner(header, role) {
  // Vor 3.6.2: auswahl_absender/absender.sonstige usw.
  const info = one(one(header, role), 'informationen');
  const current = one(info, 'auswahl_kommunikationspartner');
  const legacy = one(header, 'auswahl_' + role);
  if (current && legacy) invalid();
  const source = current || legacy;
  const prefix = current ? '' : role + '.';
  const choices = ['sonstige', 'gericht', 'rvTraeger', 'polizeibehoerde', 'finanzbehoerde', 'kreditinstitut']
    .filter(key => one(source, prefix + key));
  if (choices.length > 1) invalid();
  if (!choices.length) return { name: '', court: '' };
  const value = one(source, prefix + choices[0]);
  const name = text(value, 'code') || value['#text'];
  if (choices[0] !== 'gericht' || !COURT.test(name)) return { name, court: '' };
  const delta = courts['3.8-delta'];
  const label = value['@listVersion'] === '3.8' && Object.hasOwn(delta, name)
    ? delta[name] : courts['3.7'][name];
  return { name: label || name, court: name };
}

function safeIdFor(header, role, procedure) {
  // Bei mehreren Beteiligten oder Instanzen nie eine beliebige SAFE-ID übernehmen.
  const info = one(one(header, role), 'informationen');
  const ref = one(info, 'auswahl_verweisGrunddaten');
  const instance = text(ref, 'ref.instanznummer') || text(ref, 'verweisInstanz');
  const number = text(one(ref, 'ref.rollennummer') || one(ref, 'verweisBeteiligter'), 'ref.rollennummer');
  let sources = [];
  if (instance && !number) {
    sources = (procedure?.instanzdaten || []).filter(it => text(it, 'instanznummer') === instance);
  } else if (number && !instance) {
    for (const participant of procedure?.beteiligung || []) {
      if (!(participant.rolle || []).some(it => text(it, 'rollennummer') === number)) continue;
      const choice = one(one(participant, 'beteiligter'), 'auswahl_beteiligter');
      for (const key of ['organisation', 'natuerlichePerson', 'ra.kanzlei']) sources.push(...(choice?.[key] || []));
    }
  }
  if (sources.length !== 1) return '';
  const contacts = (sources[0].telekommunikation || [])
    .filter(it => text(one(it, 'telekommunikationsart'), 'code') === '008');
  return contacts.length === 1 ? text(contacts[0], 'verbindung') : '';
}

function caseData(procedure, header) {
  const instances = procedure?.instanzdaten || [];
  const info = one(one(header, 'empfaenger'), 'informationen');
  const ref = one(info, 'auswahl_verweisGrunddaten');
  const recipient = text(ref, 'ref.instanznummer') || text(ref, 'verweisInstanz');
  const current = (recipient && instances.find(item => text(item, 'instanznummer') === recipient)) || instances[0];
  const relatedCases = [];
  const participants = [];
  const eventCodes = (header.ereignis || []).map(event => text(event, 'code') || event['#text']).filter(Boolean);
  for (const instance of instances) {
    if (instance === current) continue;
    const office = one(instance, 'auswahl_instanzbehoerde');
    const courtCode = text(one(office, 'gericht'), 'code');
    const authority = text(office, 'sonstige');
    const reference = text(one(one(instance, 'aktenzeichen'), 'auswahl_aktenzeichen'), 'aktenzeichen.freitext');
    if (reference && (courtCode || authority)) {
      relatedCases.push({ ...(courtCode ? { courtCode } : { authority }), reference });
    }
  }
  for (const party of procedure?.beteiligung || []) {
    const choice = one(one(party, 'beteiligter'), 'auswahl_beteiligter');
    const name = one(one(choice, 'natuerlichePerson'), 'vollerName');
    const firstName = text(name, 'vorname');
    const lastName = text(name, 'nachname');
    const organization = text(one(one(choice, 'organisation'), 'bezeichnung'), 'bezeichnung.aktuell');
    if (lastName) participants.push({ ...(firstName && { firstName }), lastName });
    if (organization) participants.push({ organization });
  }
  for (const value of [...eventCodes, ...participants.flatMap(Object.values), ...relatedCases.flatMap(Object.values)]) {
    if (value.length > 2048 || unsafe.test(value)) invalid();
  }
  return { current, extras: {
    ...(participants.length && { participants }), ...(relatedCases.length && { relatedCases }),
    ...(eventCodes.length && { eventCodes })
  } };
}

// Jede (Teil-)Akte hat eine eigene Nummerierung. Bei fehlenden oder
// mehrdeutigen Positionen die ursprüngliche Reihenfolge beibehalten.
function orderedChildren(group) {
  const children = [];
  for (const key of Object.keys(group)) {
    if (!['akte', 'teilakte', 'dokument', 'ansichtsPDF'].includes(key)) continue;
    for (const item of group[key]) {
      const position = Number(text(one(item, 'identifikation'), 'nummerImUebergeordnetenContainer'));
      children.push({ key, item, position });
    }
  }
  if (children.every(({position}) => Number.isSafeInteger(position) && position > 0) &&
      new Set(children.map(child => child.position)).size === children.length) {
    children.sort((a, b) => a.position - b.position);
  }
  return children;
}

function readEeb(message, header, meta) {
  const response = one(message, 'fachdaten');
  const confirmation = one(response, 'empfangsbestaetigung');
  const issue = one(response, 'stoerungsmeldung');
  const alternate = one(response, 'zustellungsempfaenger.abweichend');
  const recipient = one(header, 'empfaenger');
  const ref = text(recipient || header, 'fremdeNachrichtenID');
  // SCH-EEB-0001 verlangt den Bezug genau einmal im Empfängerblock.
  // Ältere Köpfe führen ihn noch unmittelbar im Nachrichtenkopf.
  if (!response || !!confirmation === !!issue || message.grunddaten || message.schriftgutobjekte ||
      !meta.from || !meta.to || !UUID.test(meta.messageId) || !UUID.test(ref) ||
      meta.messageId.toLowerCase() === ref.toLowerCase() || (recipient && header.fremdeNachrichtenID) ||
      (alternate && !/^(?:true|false|1|0)$/.test(alternate['#text']))) invalid();
  const representative = /^(true|1)$/.test(alternate?.['#text']);
  if (confirmation) {
    // xs:date kann eine Zeitzone enthalten. Das bescheinigte Kalenderdatum bleibt erhalten.
    const date = /^(\d{4}-\d\d-\d\d)(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))?$/.exec(confirmation['#text']);
    if (!date) invalid();
    return eebValue({receivedOn:date[1], representative});
  }
  return eebValue({reasonCode:text(one(issue,'stoerungsID'),'code'), reason:text(issue,'stoerungsGrund'), representative});
}

function parseXJustiz(bytes) {
  const message = readXml(bytes);
  const header = one(message, 'nachrichtenkopf');
  if (!header || (!header.absender && !header.auswahl_absender)) invalid();
  const procedure = one(one(message, 'grunddaten'), 'verfahrensdaten');
  const sender = one(header, 'absender');
  const from = partner(header, 'absender');
  const to = partner(header, 'empfaenger');
  const recipientRef = one(one(header, 'empfaenger'), 'auswahl_aktenzeichen');
  if (recipientRef && ['aktenzeichen.freitext', 'aktenzeichen.neu', 'aktenzeichen.unbekannt']
    .filter(name => one(recipientRef, name)).length > 1) invalid();
  const legacyRefs = role => (header['aktenzeichen.' + role] || []).map(it => it['#text']).join(', ');
  const files = [];
  const documentClasses = [];
  const eebFiles = [];
  let eebRequested = false;
  let eebUnclear = false;
  const { current, extras } = caseData(procedure, header);
  // Bis einschließlich 3.5.1 waren mehrere Verfahrensgegenstände erlaubt.
  let subject = (current?.verfahrensgegenstand || []).map(item => text(item, 'gegenstand')).filter(Boolean).join(' · ');
  function collect(group) {
    if (!group) return;
    for (const {key, item} of orderedChildren(group)) {
      const details = one(item, 'xjustiz.fachspezifischeDaten');
      if (key === 'akte' || key === 'teilakte') {
        collect(one(details, 'inhalt'));
        continue;
      }
      subject ||= text(details, 'anzeigename');
      const marker = one(details, 'ruecksendungEEB.erforderlich');
      const requested = /^(true|1)$/.test(marker?.['#text']);
      // Ein weiteres angefordertes Dokument ohne Dateiverweis darf in
      // der Vorschau nicht hinter einem vollständigen Dokument verschwinden.
      if (marker && (!requested || !details.datei?.length)) eebUnclear = true;
      eebRequested ||= requested;
      for (const file of details?.datei || []) {
        const name = text(file, 'dateiname').normalize('NFC');
        if (!name || name.endsWith('.') || unsafe.test(name) || /[\\/:]/.test(name) ||
            Buffer.byteLength(name) > 255) invalid();
        files.push(name);
        if (requested) eebFiles.push(name);
        documentClasses.push(text(one(details, 'dokumentklasse'), 'code').slice(0, 20));
      }
    }
  }
  const group = one(message, 'schriftgutobjekte');
  if (message['@type'] === BASE && group) invalid();
  collect(group);
  const confidential = one(header, 'auswahl_vertraulichkeit') || one(header, 'vertraulichkeit');
  const metadata = {
    ...extras,
    ...(message['@type'] === BASE && { messageType: '0005006' }),
    messageId: text(sender, 'eigeneNachrichtenID') || text(header, 'eigeneNachrichtenID'),
    fromSafeId: safeIdFor(header, 'absender', procedure),
    toSafeId: safeIdFor(header, 'empfaenger', procedure),
    from: from.name, fromCourtCode: from.court,
    to: to.name, toCourtCode: to.court,
    ownRef: text(sender, 'aktenzeichen') || legacyRefs('absender'),
    otherRef: text(recipientRef, 'aktenzeichen.freitext') ||
      (one(recipientRef, 'aktenzeichen.neu') ? 'neu' : '') ||
      (one(recipientRef, 'aktenzeichen.unbekannt') ? 'unbekannt' : '') || legacyRefs('empfaenger'),
    replyTo: text(one(header, 'empfaenger'), 'fremdeNachrichtenID') || text(header, 'fremdeNachrichtenID'),
    priority: text(one(header, 'sendungsprioritaet'), 'code'),
    confidentialReason: text(confidential, 'vertraulichZuBehandelnGrund') ||
      text(one(confidential, 'geheimhaltungsgrad'), 'code') || text(confidential, 'vertraulichkeitsgrund') ||
      text(one(confidential, 'vertraulichkeitsstufe'), 'code') || (confidential ? 'Vertraulichkeit laut XJustiz prüfen' : ''),
    subjectArea: text(one(current, 'sachgebiet'), 'code'),
    subject, files, documentClasses, version: header['@version'], eebRequested
  };
  if (eebRequested) {
    metadata.eebFiles = eebFiles;
    const issued = text(header, 'erstellungszeitpunkt');
    if (Number.isFinite(Date.parse(issued)) && /^\d{4}-\d\d-\d\dT/.test(issued)) {
      metadata.eebIssuedOn = /(?:Z|[+-]\d\d:\d\d)$/.test(issued) ? berlinDay(new Date(issued)) : issued.slice(0,10);
    }
    if (message['@type'] === SGO && !message.fachdaten && metadata.from && metadata.to && !eebUnclear &&
        UUID.test(metadata.messageId) && eebFiles.length && new Set(files.map(n=>n.toLowerCase())).size === files.length &&
        !(sender && header.eigeneNachrichtenID) && !(sender && header['aktenzeichen.absender']?.length) &&
        !(header.empfaenger && header['aktenzeichen.empfaenger']?.length) &&
        !(header['aktenzeichen.absender']?.length > 1 || header['aktenzeichen.empfaenger']?.length > 1)) {
      metadata.messageType = '0005005';
    }
  }
  if (message['@type'] === EEB) {
    metadata.messageType = '2200007';
    metadata.eeb = readEeb(message,header,metadata);
    metadata.subject = metadata.eeb.receivedOn ? 'eEB · Empfangsbekenntnis' : 'eEB · Störungsmeldung';
  }
  if (Object.values(metadata).some(v => typeof v === 'string' && (v.length > 2048 || unsafe.test(v)))) invalid();
  return metadata;
}

module.exports = { buildXJustiz, parseXJustiz, validPriority, validDocumentClass, currentProfile, versionsAt,
  normalizeExtras, formatXJustizSubject, numberAttachments };
