'use strict';

// Nur für fallübergreifende Ansichten. Eine Arbeitsakte oder Sicherung kommt
// immer von /:id/load. Neue Stammdatenfelder werden hier nicht automatisch verteilt.
const db = require('../../database/index');
const { nurSichtbare } = require('./case-visibility');

const sections = [
  'person', 'care', 'rechtlicherBetreuer', 'vertretung', 'contactProfile', 'contactMerges',
  'fristen', 'approvals', 'goalDecisionPlanning', 'schuldenregulierung', 'accommodation',
  'socialNetwork', 'history', 'health', 'healthInfo', 'healthEntries', 'banks', 'benefits',
  'identifiers', 'insurances', 'provisions', 'assets', 'assetManagement', 'livelihood', 'handkasse',
  'startDate', 'endDate', 'archives', 'exportHistory'
];
const archiveKeys = ['id', 'reportId', 'title', 'archivedAt', 'updatedAt', 'periodFrom', 'periodTo', 'sourceFile'];
const historyKeys = ['id', 'reportId', 'title', 'documentTitle', 'filename', 'createdAt', 'updatedAt', 'sentAt',
  'status', 'channel', 'preparedChannel', 'confirmedChannels', 'recipient', 'recipientEmail', 'recipientFax', 'subject', 'note'];
const pick = (row, keys) => Object.fromEntries(keys.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));
function metadataRows(items, keys, includeEvents = false) {
  if (!Array.isArray(items)) return [];
  const rows = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const meta = pick(item, keys);
    if (includeEvents && Array.isArray(item.events)) meta.events = metadataRows(item.events, ['type', 'label', 'at']);
    if (Object.keys(meta).length) rows.push(meta);
  }
  return rows;
}

// Pro Gruppe drei Abfragen, auch bei vielen Kontakten und Dokumentationen. Für
// deren eigenständige Bearbeitungsmasken bleiben die einzelnen Zeilen vollständig.
const ids = '(SELECT value FROM json_each(?))';
const cases = db.prepare(`
  SELECT id, label, file_number, json_extract(stammdaten_json, ${sections.map(k => "'$." + k + "'").join(',')}) AS sections
  FROM live_cases WHERE archived=0 AND id IN ${ids}`);
const contacts = db.prepare(`SELECT case_id,id,data_json,created_at,updated_at FROM live_case_contacts
  WHERE case_id IN ${ids} ORDER BY case_id,created_at`);
const entries = db.prepare(`SELECT case_id,id,data_json FROM live_case_doku_entries
  WHERE case_id IN ${ids} ORDER BY case_id,created_at`);

function overviewData(row) {
  const data = {};
  JSON.parse(row.sections).forEach((value, i) => { if (value !== null) data[sections[i]] = value; });
  if (data.person && typeof data.person === 'object') delete data.person.photo;
  if (Object.hasOwn(data, 'archives')) data.archives = metadataRows(data.archives, archiveKeys);
  if (Object.hasOwn(data, 'exportHistory')) data.exportHistory = metadataRows(data.exportHistory, historyKeys, true);
  return { stammdaten:data, contacts:[], documentationEntries:[] };
}

function handler(publicContact, publicDokuEntry) {
  const read = db.transaction((session, requested) => {
    // Dieselbe Sichtbarkeit wie die Fallliste. Pro Gruppe höchstens zwei Abfragen
    // für Zuständigkeit und Freigaben, mit erneuter Prüfung in derselben Transaktion.
    const allowed = nurSichtbare(session, requested.map(id => ({ id })), 'id').map(row => row.id);
    if (!allowed.length) return [];
    const result = new Map();
    for (const row of cases.all(JSON.stringify(allowed))) {
      result.set(row.id, { id:row.id, label:row.label, fileNumber:row.file_number, data:overviewData(row) });
    }
    if (!result.size) return [];
    const live = JSON.stringify([...result.keys()]);
    for (const row of contacts.all(live)) result.get(row.case_id).data.contacts.push({ ...publicContact(row).data, id:row.id });
    for (const row of entries.all(live)) result.get(row.case_id).data.documentationEntries.push({ ...publicDokuEntry(row).data, id:row.id });
    return requested.filter(id => result.has(id)).map(id => result.get(id));
  });
  return (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const requested = [].concat(req.query.id ?? []);
    if (!requested.length || requested.length > 24 || new Set(requested).size !== requested.length ||
        requested.some(id => typeof id !== 'string' || !id.trim() || id.length > 128)) {
      return res.status(400).json({ error:'Bitte 1 bis 24 eindeutige Fallkennungen angeben.' });
    }
    try { return res.json({ cases:read(req.session, requested) }); }
    catch { return res.status(503).json({ error:'Die Fallübersicht konnte nicht vollständig gelesen werden.' }); }
  };
}
module.exports = { handler };
