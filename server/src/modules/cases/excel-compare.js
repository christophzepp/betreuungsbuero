'use strict';

// Manueller Abgleich einer bestehenden Akte. Die Arbeitsmappe bleibt im Browser.
// Der Client liefert ausschließlich die Auswahl und die Revision aus der Vorschau.
const { createHash, randomUUID } = require('node:crypto');
const { isDeepStrictEqual: same } = require('node:util');
const db = require('../../database/index');
const { parseUserPermissions } = require('../../middleware/authorization');
const { segmentVerboten } = require('../../shared/safe-path');
const { apply } = require('../../shared/excel-compare');
const { darfSehen, darfBearbeiten } = require('./case-visibility');
const addressbook = require('../contacts/addressbook');

const account = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1');
const findCase = db.prepare(`SELECT id, label, file_number, archived, stammdaten_json, stammdaten_updated_at,
  stammdaten_updated_by FROM live_cases WHERE id=?`);
const contacts = db.prepare(`SELECT c.id,c.data_json,c.updated_at,c.updated_by,l.office_contact_id
  FROM live_case_contacts c LEFT JOIN addressbook_links l ON l.case_contact_id=c.id
  WHERE c.case_id=? ORDER BY c.created_at,c.id`);
const entries = db.prepare(`SELECT id,data_json,updated_at,updated_by FROM live_case_doku_entries
  WHERE case_id=? ORDER BY created_at,id`);
const saveCase = db.prepare(`UPDATE cases SET label=?,file_number=?,stammdaten_json=?,
  stammdaten_updated_at=datetime('now'),stammdaten_updated_by=? WHERE id=? AND archived=0`);
const audit = db.prepare(`INSERT INTO audit_log
  (actor_user_id,actor_username,action,target_type,target_id,details_json,case_id,kategorie,zweck)
  VALUES (?,?,'case.excel-compare','case',?,?,?,'aenderung','betreuungsfuehrung')`);
const tables = {};
for (const [area,table] of [['contacts','case_contacts'],['documentationEntries','case_doku_entries']]) {
  tables[area] = {
    add:db.prepare('INSERT INTO '+table+'(data_json,updated_by,id,case_id) VALUES(?,?,?,?)'),
    edit:db.prepare('UPDATE '+table+" SET data_json=?, updated_by=?,updated_at=datetime('now') WHERE id=? AND case_id=?")
  };
}

class CompareError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function invalid() { throw new CompareError(400,'Ungültige Auswahl für den Excel-Abgleich. Bitte die Vorschau prüfen.'); }
function stale() { throw new CompareError(409,'Der Datenbankstand hat sich geändert. Bitte den Vergleich erneut laden.'); }
function protectedRow() { throw new CompareError(409,'Verknüpfte oder automatisch erzeugte Einträge bitte im zugehörigen Modul ändern.'); }
function checked(result) {
  if (result.changes !== 1) throw new CompareError(500,'Änderung nicht gespeichert. Der gesamte Abgleich wurde zurückgenommen.');
}
function authorize(req, writing) {
  const { userId, mode, isDemo } = req.session;
  const user = account.get(userId);
  if (!user || mode !== 'online' || isDemo) throw new CompareError(403,'Kein aktives Online-Konto für den Fallabgleich.');
  const rights = parseUserPermissions(user).online;
  const allowed = key => !!user.is_admin || rights[key] === true;
  const actor = { userId, isAdmin:!!user.is_admin, canViewAllCases:allowed('viewAllCases') };
  if (!allowed('viewCases') || !allowed('caseManagement') ||
      !darfSehen(actor,req.params.id) || (writing && (!allowed('editCases') || !darfBearbeiten(actor,req.params.id)))) {
    throw new CompareError(403,'Keine Berechtigung für diesen Fallabgleich.');
  }
  return {...actor,displayName:user.display_name || user.username};
}
function load(caseId) {
  const row = findCase.get(caseId);
  if (!row) throw new CompareError(404,'Fall nicht gefunden.');
  if (row.archived) throw new CompareError(409,'Archivierte Fälle können nicht abgeglichen werden.');
  const raw = {contacts:contacts.all(caseId),documentationEntries:entries.all(caseId)};
  // Einschließlich Fall-ID, Zuordnungen und der ganzen Originalzeilen. Auch
  // zwei Änderungen innerhalb einer SQLite-Zeitstempelsekunde sind erkennbar.
  const revision = createHash('sha256').update(JSON.stringify([row,raw])).digest('hex');
  return { row, raw, revision };
}
function record(json) {
  let value;
  try { value = JSON.parse(json); } catch { /* Der betroffene Bestand muss zuerst geklärt werden. */ }
  if (!object(value)) throw new CompareError(409,'Unvollständige Falldaten. Bitte vor dem Abgleich prüfen.');
  return value;
}
function current({row,raw}, publicDokuEntry) {
  return {
    stammdaten:record(row.stammdaten_json),
    contacts:raw.contacts.map(c => {
      const data = record(c.data_json);
      if (c.office_contact_id) data.centralContactId = c.office_contact_id;
      return {...data,id:c.id};
    }),
    documentationEntries:raw.documentationEntries.map(e => {
      record(e.data_json);
      return {...publicDokuEntry(e).data,id:e.id};
    })
  };
}

const identifiedLists = [
  'fristen','handkasse','approvals','schuldenregulierung','assets.begin','assets.end','assets.debtsBegin','assets.debtsEnd',
  'livelihood.income','livelihood.expenses','healthInfo.appointments','healthInfo.hospital','healthInfo.procedures',
  'accommodation.housingSecurityEntries','accommodation.accessibilityEntries','accommodation.currentProblemEntries',
  'accommodation.supportEntries','goalDecisionPlanning.records'
];
function identify(before, after, path) {
  const get = row => path.split('.').reduce((value,key) => value?.[key],row);
  const prior = get(before), list = get(after);
  if (!Array.isArray(list)) return;
  for (let i=Array.isArray(prior) ? prior.length : 0;i<list.length;i++) {
    if (!object(list[i]) || Object.hasOwn(list[i],'id')) invalid();
    list[i].id = randomUUID();
  }
}
function preferredWays(before,after) {
  if (!Array.isArray(after?.contactWays)) return;
  for (const way of after.contactWays) {
    if (!way?.preferred || !['email','phone','mobile','fax'].includes(way.type)) continue;
    const prior = Array.isArray(before?.contactWays) && before.contactWays.find(w => w?.preferred && w.type === way.type);
    const main = after[way.type];
    if (!main || main === way.value || (main === before?.[way.type] && prior?.value === way.value)) continue;
    throw new CompareError(400,'Hauptangabe und bevorzugter Kontaktweg weichen ab. Bitte beide Angaben im Adressbuch prüfen.');
  }
}
function checkContact(before, after) {
  if (after.centralContactId !== before?.centralContactId || (before?.centralContactId &&
      addressbook.SHARED.some(key => !same(before[key],after[key])))) {
    throw new CompareError(409,'Gemeinsame Kontaktdaten bitte im zentralen Adressbuch ändern.');
  }
  for (const key of ['addresses','people','contactWays','customFields']) identify(before,after,key);
  preferredWays(before,after);
  if (Array.isArray(after.people)) after.people.forEach((person,i) => {
    identify(before?.people?.[i],person,'contactWays');
    preferredWays(before?.people?.[i],person);
  });
  try {
    const changed = {};
    for (const field of addressbook.FIELDS) {
      if (Object.hasOwn(after,field) && !same(before?.[field],after[field])) changed[field] = after[field];
    }
    addressbook.validatePatch(changed);
    require('../contacts/addressbook-fields').validate(after);
  } catch { throw new CompareError(400,'Die ausgewählten Kontaktangaben sind ungültig.'); }
}
function checkSource(group, before) {
  if (group === 'fristen' && (before.calEventId || before.todoId || before.calendarPlan || before.derivedKey ||
      (before.source && before.source !== 'manual'))) protectedRow();
  if (before.source === 'schuldenregulierung') protectedRow();
}
function masterPatches(before, after) {
  const patches = [];
  function diff(old, value, path, item = false) {
    if (same(old,value)) return;
    if (Array.isArray(old) && Array.isArray(value)) {
      if (value.length < old.length) invalid();
      value.forEach((item,index) => {
        if (old[index] && !same(old[index],item)) checkSource(path,old[index]);
        diff(old[index],item,path+'.'+index,true);
      });
    } else if (object(value) && (object(old) || (!item && (old == null || old === '')))) {
      // Ein fehlender Abschnitt in der Datenbank kann im Editor bereits
      // Standardwerte oder neue Eingaben enthalten. Nur Fachfelder melden.
      for (const key of Object.keys(value)) {
        if (same(old?.[key],value[key])) continue;
        if (segmentVerboten(key) || !key || key.includes('.')) invalid();
        diff(old?.[key],value[key],path ? path+'.'+key : key);
      }
    } else {
      // Bei einer vormals fehlenden Liste muss die erste Meldung eine echte
      // Liste anlegen. Weitere Änderungen betreffen nur Zeilen oder Einzelwerte.
      patches.push({path,value});
    }
  }
  diff(before,after,'');
  return patches;
}
function saveMaster(caseId,actor,row,before,after,events) {
  for (const path of identifiedLists) identify(before,after,path);
  const patches = masterPatches(before,after);
  if (!patches.length) return false;
  const beforeName = before.person || {}, afterName = after.person || {};
  const name = p => [p.lastName,p.firstName].filter(Boolean).join(', ');
  const inverse = p => [p.firstName,p.lastName].filter(Boolean).join(' ');
  // Eine frei gewählte Fallbezeichnung bleibt unverändert.
  let label = row.label;
  if (name(beforeName) !== name(afterName)) {
    if (!label || label === name(beforeName)) label = name(afterName) || label;
    else if (label === inverse(beforeName)) label = inverse(afterName) || label;
  }
  const file = before.care?.fileNumber === after.care?.fileNumber ? row.file_number : String(after.care.fileNumber).trim();
  checked(saveCase.run(label,file,JSON.stringify(after),actor.userId,caseId));
  events.push({type:'patch',scope:'stammdaten',patches});
  return name(beforeName) !== name(afterName) || beforeName.birthDate !== afterName.birthDate || file !== row.file_number;
}
function saveRows(caseId,actor,area,raw,prior,next,events) {
  if (!Array.isArray(next) || next.length < prior.length) invalid();
  const contact = area === 'contacts';
  for (let i=0;i<next.length;i++) {
    const before = prior[i], after = next[i];
    if (same(before,after)) continue;
    if (!object(after) || (before ? before.id !== after.id : Object.hasOwn(after,'id'))) invalid();
    if (contact) checkContact(before,after);
    else if (before?._autoDoku || before?.sourceExportId || before?.sourceProfileId) protectedRow();
    const id = before ? before.id : randomUUID();
    // Bei Ergänzungen das Original behalten, auch wenn die Vorschau einzelne
    // technische Felder (z. B. Metadaten von Anlagen) nur gekürzt ausliefert.
    const original = before ? record(raw[i].data_json) : null;
    const data = {...original};
    for (const [key,value] of Object.entries(after)) {
      if (key !== 'id' && !same(before?.[key],value)) data[key] = value;
    }
    const statement = before ? tables[area].edit : tables[area].add;
    checked(statement.run(JSON.stringify(data),actor.userId,id,caseId));
    if (contact) addressbook.record('case',caseId,id,original,data,actor);
    const action = before ? 'update' : 'create';
    if (contact) events.push({type:'contact',action,contact:{id,data}});
    else {
      const {id:ignored,...visible} = after;
      events.push({type:'doku-entry',action,entry:{id,data:visible}});
    }
  }
}

function create({canEdit, broadcast, storage, publicDokuEntry}) {
  const preview = db.transaction(req => {
    authorize(req,false);
    const snapshot = load(req.params.id);
    const {row,revision} = snapshot;
    const data = current(snapshot,publicDokuEntry);
    // Diese Bereiche sind in den Fallmappen nicht enthalten. Die vollständige
    // Revision prüft sie dennoch und beim Schreiben bleiben sie unverändert.
    for (const key of ['accounting','archives','exportHistory','promptHints']) delete data.stammdaten[key];
    return {caseId:row.id,label:row.label,fileNumber:row.file_number,revision,current:data};
  });
  const commit = db.transaction(req => {
    const actor = authorize(req,true);
    const caseId = req.params.id, body = req.body;
    if (!canEdit(caseId,actor.userId,req.get('X-Window-Id'))) {
      throw new CompareError(409,'Dieser Fall ist in einem anderen Fenster zur Bearbeitung geöffnet.');
    }
    if (!object(body) || body.caseId !== caseId || Object.keys(body).some(k => !['caseId','revision','changes'].includes(k)) ||
        typeof body.revision !== 'string' || !/^[a-f0-9]{64}$/.test(body.revision) ||
        !Array.isArray(body.changes) || !body.changes.length) invalid();
    const snapshot = load(caseId);
    if (snapshot.revision !== body.revision) stale();
    const before = current(snapshot,publicDokuEntry), events = [];
    let after;
    try { after = apply(before,body.changes); } catch { invalid(); }
    const storageChanged = saveMaster(caseId,actor,snapshot.row,before.stammdaten,after.stammdaten,events);
    for (const area of Object.keys(tables)) saveRows(caseId,actor,area,snapshot.raw[area],before[area],after[area],events);
    if (!events.length) invalid();
    const details = {applied:body.changes.length,contacts:events.filter(e=>e.type==='contact').length,
      entries:events.filter(e=>e.type==='doku-entry').length};
    checked(audit.run(actor.userId,actor.displayName,caseId,JSON.stringify(details),caseId));
    return {response:{ok:true,caseId,revision:load(caseId).revision,applied:details.applied},events,storageChanged,actor};
  });
  function handler(writing) {
    return (req,res) => {
      res.set('Cache-Control','private, no-store');
      try {
        if (!writing) return res.json(preview(req));
        const {response,events,storageChanged,actor} = commit.immediate(req);
        req.__auditGeschrieben = true;
        if (storageChanged) {
          try {
            storage.syncCaseRoot(response.caseId);
            storage.ensureCaseLayout(response.caseId,actor.userId);
          } catch { response.storageWarning = true; }
        }
        // Auch die anderen Fenster sollen genau einen abgeschlossenen Stand
        // sehen und keine separate Vorbelegung pro Excel-Zeile auslösen.
        try { broadcast(response.caseId,{type:'excel-compare',events,updatedBy:actor.displayName},req); }
        catch { /* Verbindungsabbruch nach Commit. Der Datenbankstand bleibt gültig. */ }
        // Das auslösende Fenster erhält kein eigenes WebSocket-Echo. Für die
        // Ansicht dieselben bestätigten Werte einschließlich neuer IDs liefern.
        return res.json({...response,events});
      } catch (e) {
        if (e instanceof CompareError) return res.status(e.status).json({error:e.message});
        return res.status(500).json({error:writing ? 'Der Abgleich wurde zurückgenommen.' : 'Die Fallvorschau konnte nicht geladen werden.'});
      }
    };
  }
  return {preview:handler(false),apply:handler(true)};
}
module.exports = { create };
