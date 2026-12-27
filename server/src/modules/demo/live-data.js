'use strict';

const { DEMO_CASES } = require('./data-identities');
const { createHash } = require('node:crypto');
const quote = value => "'" + String(value).replace(/'/g, "''") + "'";
const ids = DEMO_CASES.map(c => quote(c.id)).join(',');

// Alte Fahrten und Rechnungen haben lediglich ein Label. Der Seed erzeugt
// ihre IDs deterministisch (tools/demo-faelle/seed.js, festeId). So bleibt
// der Vorführbestand selbst bei einer echten gleichnamigen Akte erkennbar.
function seedIds(kind) {
  return DEMO_CASES.flatMap(({ id }) => Array.from({ length: 4 }, (_, n) => {
    const h = createHash('sha1').update([id,kind,n].join('|')).digest('hex');
    return quote([h.slice(0,8),h.slice(8,12),'4'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-'));
  })).join(',');
}
const liveUser = column => `(${column} IS NULL OR ${column} NOT IN (SELECT id FROM main.users WHERE is_demo=1))`;
const liveLabel = table => `NOT EXISTS (SELECT 1 FROM main.cases demo WHERE demo.id IN (${ids}) AND demo.label=${table}.case_label
    AND NOT EXISTS (SELECT 1 FROM live_cases real WHERE real.label=demo.label))`;

// Explicit read boundary. Writes, migrations and recovery use the original tables.
// The isolated demo package has its own DB connection and must see its sample rows.
function install(db) {
  const packageBuild = process.env.DEMO_PACKAGE_BUILD === '1';
  const filters = {
    cases: `id NOT IN (${ids})`,
    users: 'COALESCE(is_demo,0)=0',
    persons: 'user_id IS NULL OR user_id IN (SELECT id FROM live_users)',
    audit_log: `COALESCE(case_id,'') NOT IN (${ids}) AND COALESCE(target_id,'') NOT IN (${ids})
      AND ${liveUser('actor_user_id')} AND (target_type<>'user' OR target_id NOT IN (SELECT CAST(id AS TEXT) FROM main.users WHERE is_demo=1))`,
    signatures: liveUser('owner_user_id'),
    private_vehicles: liveUser('owner_user_id'),
    doc_files: `COALESCE(case_id,'') NOT IN (${ids})`,
    doc_folders: `COALESCE(case_id,'') NOT IN (${ids})`,
    doc_activity: `COALESCE(case_id,'') NOT IN (${ids}) AND ${liveUser('user_id')}`,
    doc_case_roots: `COALESCE(case_id,'') NOT IN (${ids})`,
  };
  for (const table of ['case_documents','case_reports','case_doku_entries','case_contacts','case_access','betreuung_overview_entries']) {
    filters[table] = `COALESCE(case_id,'') NOT IN (${ids})`;
  }
  for (const table of ['calendar_events','todos','outgoing_invoices']) {
    filters[table] = `COALESCE(case_id,'') NOT IN (${ids}) AND (COALESCE(case_id,'')<>'' OR ${liveLabel(table)})`;
  }
  filters.case_access += ' AND ' + liveUser('user_id');
  for (const table of ['calendar_events','todos']) filters[table] += ' AND ' + liveUser('owner_user_id');
  filters.outgoing_invoices += ` AND id NOT IN (${seedIds('rechnung')})`;
  filters.finance_receipts = 'uploaded_by IS NULL OR uploaded_by IN (SELECT id FROM live_users)';
  filters.mileage_trips = `${liveUser('fahrer_user_id')} AND id NOT IN (${seedIds('fahrt')}) AND ${liveLabel('mileage_trips')}`;
  for (const [table, predicate] of Object.entries(filters)) {
    // TEMP views avoid changing backup schemas and are installed for each connection.
    db.exec(`CREATE TEMP VIEW IF NOT EXISTS live_${table} AS SELECT * FROM main.${table} WHERE ${packageBuild ? '1' : '(' + predicate + ')'}`);
  }
}
module.exports = { install };
