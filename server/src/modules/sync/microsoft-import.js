'use strict';

// Eine neue Graph-ID darf nie über den Betreff mit einer alten ID
// verknüpft werden. Bei möglichen zusätzlichen Fristkopien wird nur der
// automatische Import angehalten. Das Original bleibt bei Microsoft.
const legacyLabel = /^\s*(?:frist|wiedervorlage)\s*:/i;
function key(title, date) {
  const day = String(date || '').slice(0, 10);
  return title && /^\d{4}-\d\d-\d\d$/.test(day) ? JSON.stringify([title, day]) : '';
}

function beforeImport(db, conn, kind, ref, entries, references) {
  const event = kind === 'event';
  const rows = db.prepare(event
    ? 'SELECT id,external_uid,title,start_at AS day FROM calendar_events WHERE connection_id=? AND calendar_ref=?'
    : 'SELECT id,external_uid,title,due_at AS day,item_type,source_type FROM todos WHERE connection_id=? AND calendar_ref=?'
  ).all(conn.id, ref);
  if (!references) {
    references = new Set();
    const field = event ? 'calEventId' : 'todoId';
    for (const row of db.prepare("SELECT json_extract(stammdaten_json,'$.fristen') fr FROM cases WHERE json_valid(stammdaten_json)").iterate()) {
      const list = JSON.parse(row.fr || '[]');
      if (Array.isArray(list)) for (const item of list) if (item?.[field]) references.add(item[field]);
    }
  }
  const incomingKey = x => key(x.title, event ? x.startAt : x.dueAt);
  const protectedIds = new Set(), suspect = new Set(), labels = new Set();
  for (const row of rows) {
    if (!row.external_uid) continue;
    if (references.has(row.id) || legacyLabel.test(row.title) ||
        ['deadline', 'followup'].includes(row.item_type) || ['frist', 'deadline', 'followup', 'retained-deadline'].includes(row.source_type)) {
      protectedIds.add(row.external_uid);
      suspect.add(key(row.title, row.day));
    }
  }
  // Auch eine bereits umbenannte externe Fassung und weitere gleichlautende
  // Altvorlagen auf späteren Seiten berücksichtigen, unabhängig von der Reihenfolge.
  for (const entry of entries) {
    const k = incomingKey(entry);
    if (!k) continue;
    if (protectedIds.has(entry.uid)) suspect.add(k);
    if (legacyLabel.test(entry.title)) {
      if (labels.has(k)) suspect.add(k);
      labels.add(k);
    }
  }
  suspect.delete('');
  return entry => !entry.cancelled && !entry.hasExceptions && !suspect.has(incomingKey(entry));
}

module.exports = { beforeImport };
