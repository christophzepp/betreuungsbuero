import type {PoolClient} from 'pg';
import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import {canonical} from './migration-values.ts';
// Runs under the import transaction and its exclusive locks, before commit.
export async function verifyCareImport(db:PoolClient,identity:string,p:CareImportPlan){
 const equal=(a:unknown,b:unknown)=>{if(canonical(a)!==canonical(b))throw new Error('CARE_IMPORT_WRITE_MISMATCH');};
 for(const c of p.cases){
  const r=(await db.query('SELECT title,data,catalog_file_number AS number,catalog_archived_at AS archived FROM poc_cases WHERE id=$1',[c.runtimeId])).rows[0];
  equal(r&&{title:r.title,data:r.data,fileNumber:r.number,archivedAt:r.archived?.toISOString()??null},{title:c.title,data:c.data,fileNumber:c.fileNumber,archivedAt:c.archivedAt});
  equal((await db.query('SELECT legacy_id AS "legacyId",original AS raw FROM poc_legacy_cases WHERE case_id=$1 AND import_identity=$2',[c.runtimeId,identity])).rows,[{legacyId:c.legacyId,raw:c.raw}]);
  const docs=(await db.query('SELECT l.legacy_id AS "legacyId",d.id AS "runtimeId",d.data FROM poc_documentation d JOIN poc_legacy_documentation l ON l.case_id=d.case_id AND l.entry_id=d.id WHERE d.case_id=$1',[c.runtimeId])).rows;
  const ordered=<T>(v:T[],key:(x:T)=>string)=>[...v].sort((a,b)=>key(a).localeCompare(key(b),'en'));
  equal(ordered(docs,v=>v.runtimeId),ordered(c.documentation,v=>v.runtimeId));
  equal(ordered((await db.query('SELECT section,data FROM poc_care_reports WHERE case_id=$1',[c.runtimeId])).rows,v=>v.section),ordered(c.reports,v=>v.section));
  equal(ordered((await db.query('SELECT actor,can_write AS write FROM poc_access WHERE case_id=$1',[c.runtimeId])).rows,v=>v.actor),ordered(c.grants,v=>v.actor));
 }
 equal((await db.query('SELECT actor FROM poc_case_managers ORDER BY actor COLLATE "C"')).rows.map(r=>r.actor),[...p.managers].sort());
 equal((await db.query('SELECT count(*)::int n FROM poc_care_source_rows WHERE import_identity=$1',[identity])).rows[0].n,p.sourceRows.length);
 for(const r of p.sourceRows)equal((await db.query('SELECT source_value FROM poc_care_source_rows WHERE import_identity=$1 AND table_name=$2 AND ordinal=$3',[identity,r.table,r.ordinal])).rows[0]?.source_value,r.values);
}
