'use strict';

// Schnellerfassung aus der Fallübersicht. Ausschließlich einen Datensatz am
// Listenende anfügen, ohne einen vorher gelesenen Fall zurückzuschreiben.
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const db = require('../../database/index');
const { hasPermission } = require('../../middleware/authorization');
const { darfBearbeiten } = require('./case-visibility');

const assetLists = ['begin', 'end', 'debtsBegin', 'debtsEnd'];
const approvalStates = ['beabsichtigt','erwogen','beantragt','genehmigt','abgelehnt','erledigt','nicht_erforderlich'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const scalar = value => value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);
const flat = row => object(row) && Object.entries(row).every(([key, value]) =>
  !['__proto__', 'constructor', 'prototype', 'caseId', 'case_id'].includes(key) && scalar(value));

class EntryError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function invalid(message) { throw new EntryError(400, message); }
function conflict() {
  throw new EntryError(409, 'Die Kennung oder der verknüpfte Vermerk ist bereits anders belegt. Bitte den Fall aktualisieren.');
}
function amount(value) {
  if (Number.isFinite(value)) return value;
  if (text(value) && /^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value.trim())) return Number(value.replace(',', '.'));
  return NaN;
}
function validate(body) {
  if (!object(body) || Object.keys(body).some(k => !['section','list','entry','documentation'].includes(k))) {
    invalid('Ungültige Schnellerfassung.');
  }
  const { section, list = '', entry, documentation } = body;
  if (!['assets','handkasse','approvals'].includes(section) ||
      (section === 'assets' ? !assetLists.includes(list) : list !== '')) invalid('Ungültiger Zielbereich.');
  if (!flat(entry) || typeof entry.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(entry.id)) {
    invalid('Eintrag oder Eintragskennung fehlt oder ist ungültig.');
  }
  if (section === 'handkasse') {
    if (!['einnahme','ausgabe'].includes(entry.type) || !text(entry.purpose) ||
        !Number.isFinite(amount(entry.amount)) || amount(entry.amount) <= 0) invalid('Die Buchung ist unvollständig.');
  } else if (section === 'assets') {
    if (!text(entry.category) || !Number.isFinite(amount(entry.amount))) invalid('Kategorie und Wert sind erforderlich.');
  } else if (!text(entry.category) || !text(entry.matter) || (entry.status && !approvalStates.includes(entry.status))) {
    invalid('Der Genehmigungsvorgang ist unvollständig.');
  }
  const source = section === 'handkasse' ? 'cash' : section === 'approvals' ? 'approval' : '';
  if (documentation !== undefined) {
    if (!source || !object(documentation)) invalid('Ungültige automatische Dokumentation.');
    const { _autoDoku: meta, ...fields } = documentation;
    if (!flat(fields) || Object.hasOwn(fields,'id') || Object.hasOwn(fields,'photos') ||
        fields.source !== 'auto:' + source || !flat(meta) || meta.sourceModule !== source || meta.sourceId !== entry.id ||
        !(source === 'cash' ? meta.action === 'booked' : ['created','processed'].includes(meta.action)) ||
        meta.key !== [source,entry.id,meta.action].join(':').toLowerCase()) {
      invalid('Dokumentation und Quelle stimmen nicht überein.');
    }
  }
  return { section, list, entry, documentation, source };
}

const actor = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1');
const read = db.prepare(`SELECT archived, json_type(stammdaten_json) AS root,
  json_type(stammdaten_json,@path) AS kind, json_extract(stammdaten_json,@path) AS data
  FROM live_cases WHERE id=@caseId`);
const append = db.prepare(`UPDATE cases SET stammdaten_json=json_insert(stammdaten_json,?,json(?)),
  stammdaten_updated_by=?, stammdaten_updated_at=datetime('now') WHERE id=? AND archived=0`);
const findNotes = db.prepare(`SELECT data_json FROM live_case_doku_entries WHERE case_id=@caseId
  AND ((json_extract(data_json,'$._autoDoku.sourceId')=@id AND json_extract(data_json,'$._autoDoku.sourceModule')=@source)
    OR json_extract(data_json,'$._autoDoku.key')=@key) LIMIT 2`);
const addNote = db.prepare('INSERT INTO case_doku_entries(id,case_id,data_json,updated_by) VALUES(?,?,?,?)');
// Dies ist ein einzelner bestätigter Vorgang. Auch ein fehlgeschlagener
// Protokolleintrag muss die Buchung und den Vermerk zurückrollen.
const audit = db.prepare(`INSERT INTO audit_log
  (actor_user_id,actor_username,action,target_type,target_id,details_json,case_id,kategorie,zweck)
  VALUES (?,?,'case.quick-entry','case',?,?,?,'aenderung','betreuungsfuehrung')`);

const write = db.transaction((caseId, userId, payload) => {
  const { section, list, entry, source, documentation } = payload;
  const user = actor.get(userId);
  if (!hasPermission(user,'online','viewCases') || !hasPermission(user,'online','editCases') ||
      !darfBearbeiten({userId,isAdmin:!!user.is_admin},caseId)) throw new EntryError(403, 'Bearbeitungsrecht fehlt.');
  const row = read.get({caseId, path:'$.' + section});
  if (!row) throw new EntryError(404, 'Fall nicht gefunden.');
  if (row.archived) throw new EntryError(409, 'Der Fall ist archiviert.');
  const invalidList = () => { throw new EntryError(409, 'Der vorhandene Datenbestand ist keine gültige Liste.'); };
  if (row.root !== 'object' || (row.kind !== null && row.kind !== (list ? 'object' : 'array'))) invalidList();
  const data = row.kind === null ? (list ? {} : []) : JSON.parse(row.data);
  const items = list ? (Object.hasOwn(data,list) ? data[list] : []) : data;
  if (!Array.isArray(items) || items.some(item => !object(item))) invalidList();
  if (list && assetLists.some(key => key !== list && Array.isArray(data[key]) && data[key].some(i => i?.id === entry.id))) conflict();
  const existing = items.filter(item => item.id === entry.id);
  const notes = source ? findNotes.all({caseId,id:entry.id,source,key:documentation?._autoDoku.key ?? null}) : [];
  if (existing.length) {
    if (existing.length !== 1 || !isDeepStrictEqual(existing[0],entry) ||
        notes.length !== (documentation ? 1 : 0) || (documentation && !isDeepStrictEqual(JSON.parse(notes[0].data_json),documentation))) conflict();
    return { dedup:true };
  }
  if (notes.length) conflict();
  const path = list ? section + '.' + list : section;
  if (append.run('$.' + path + '[#]',JSON.stringify(entry),userId,caseId).changes !== 1) conflict();
  let note;
  if (documentation) {
    note = { id:randomUUID(), data:documentation };
    if (addNote.run(note.id,caseId,JSON.stringify(documentation),userId).changes !== 1) {
      throw new EntryError(500,'Der Vermerk konnte nicht gespeichert werden. Die Änderung wurde zurückgenommen.');
    }
  }
  const logged = audit.run(userId,user.display_name || user.username,caseId,JSON.stringify({section,list,documentation:!!note}),caseId);
  if (logged.changes !== 1) throw new EntryError(500,'Protokollierung fehlgeschlagen. Die Änderung wurde zurückgenommen.');
  items.push(entry);
  return { patch:{path,value:items}, note };
});

function handler(canEdit, broadcast) {
  return (req,res) => {
    res.set('Cache-Control','private, no-store');
    const caseId = req.params.id, userId = req.session.userId;
    if (req.session.mode !== 'online' || req.session.isDemo) return res.status(403).json({error:'Nur im Online-Modus verfügbar.'});
    if (!canEdit(caseId,userId,req.get('X-Window-Id'))) {
      return res.status(409).json({error:'Dieser Fall ist in einem anderen Fenster zur Bearbeitung geöffnet.'});
    }
    let payload, result;
    try {
      payload = validate(req.body);
      result = write.immediate(caseId,userId,payload);
    } catch (error) {
      if (error instanceof EntryError) return res.status(error.status).json({error:error.message});
      return res.status(500).json({error:'Der Eintrag konnte nicht gespeichert werden. Die Änderung wurde zurückgenommen.'});
    }
    req.__auditGeschrieben = true;
    const { section, list, entry } = payload;
    const reply = {ok:true,entryId:entry.id,caseId,section,list};
    if (result.dedup) return res.json({...reply,dedup:true});
    const send = msg => {
      try { broadcast(caseId,{...msg,updatedBy:req.session.displayName},req); }
      catch { /* Ein getrenntes Fenster ändert den bestätigten Schreibabschluss nicht. */ }
    };
    send({type:'patch',scope:'stammdaten',patches:[result.patch]});
    if (result.note) send({type:'doku-entry',action:'create',entry:result.note});
    res.status(201).json(reply);
  };
}
module.exports = { handler };
