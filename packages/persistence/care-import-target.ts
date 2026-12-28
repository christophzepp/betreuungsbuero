import {verifyCareImport} from './care-import-verify.ts';
import type {Pool} from 'pg';
import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import {canonical,digest} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
export async function applyCareImport(pool:Pool,prepared:{identity:string;plan:CareImportPlan},expectedIdentity:string){
 if(!/^[a-f0-9]{64}$/.test(expectedIdentity)||prepared.identity!==expectedIdentity||digest(canonical(prepared.plan))!==expectedIdentity)throw new Error('CARE_IMPORT_PREVIEW_CHANGED');
 const db=await pool.connect(),p=prepared.plan;
 try{await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await db.query("SET LOCAL lock_timeout='5s'");await assertDurability(db);
  const role=(await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.oid IN ('public.poc_cases'::regclass,'public.poc_care_imports'::regclass) AND r.rolname=current_user")).rows[0];if(role.n!==2)throw new Error('CARE_IMPORT_OWNER_REQUIRED');
  await db.query('SELECT pg_advisory_xact_lock(8015001)');await db.query('LOCK TABLE poc_cases,poc_access,poc_case_managers,poc_care_imports IN EXCLUSIVE MODE');
  const done=(await db.query('SELECT identity FROM poc_care_imports WHERE identity=$1',[expectedIdentity])).rows[0];if(done){await db.query('COMMIT');return {identity:expectedIdentity,cases:p.cases.length,status:'already-imported' as const};}
  if(Number((await db.query('SELECT (SELECT count(*) FROM poc_cases)+(SELECT count(*) FROM poc_case_managers) n')).rows[0].n)!==0)throw new Error('CARE_IMPORT_TARGET_NOT_EMPTY');
  for(const c of p.cases){if(!(await db.query('SELECT public.poc_catalog_case($1) allowed',[c.runtimeId])).rows[0].allowed)throw new Error('CARE_IMPORT_DEMO_ID_REFUSED');}
  await db.query('INSERT INTO poc_care_imports(identity,source_identity,mapping_identity,plan) VALUES($1,$2,$3,$4)',[expectedIdentity,p.sourceIdentity,p.mappingIdentity,JSON.stringify(p)]);
  for(const c of p.cases){await db.query('INSERT INTO poc_cases(id,title,data,catalog_file_number,catalog_archived_at) VALUES($1,$2,$3,$4,$5)',[c.runtimeId,c.title,c.data,c.fileNumber,c.archivedAt]);
   await db.query('INSERT INTO poc_legacy_cases VALUES($1,$2,$3,$4)',[c.runtimeId,c.legacyId,expectedIdentity,c.raw]);
   for(const d of c.documentation){await db.query('INSERT INTO poc_documentation(case_id,id,data) VALUES($1,$2,$3)',[c.runtimeId,d.runtimeId,d.data]);await db.query('INSERT INTO poc_legacy_documentation VALUES($1,$2,$3)',[c.runtimeId,d.runtimeId,d.legacyId]);}
   for(const r of c.reports)await db.query('INSERT INTO poc_care_reports VALUES($1,$2,$3)',[c.runtimeId,r.section,r.data]);
   for(const a of c.grants)await db.query('INSERT INTO poc_access VALUES($1,$2,$3)',[a.actor,c.runtimeId,a.write]);
  }
  for(const actor of p.managers)await db.query('INSERT INTO poc_case_managers VALUES($1) ON CONFLICT DO NOTHING',[actor]);
  for(const r of p.sourceRows)await db.query('INSERT INTO poc_care_source_rows VALUES($1,$2,$3,$4)',[expectedIdentity,r.table,r.ordinal,r.values]);
  const check=(await db.query('SELECT count(*)::int n FROM poc_legacy_cases WHERE import_identity=$1',[expectedIdentity])).rows[0].n;if(check!==p.cases.length)throw new Error('CARE_IMPORT_COUNT_MISMATCH');
  await verifyCareImport(db,expectedIdentity,p);
  await db.query('COMMIT');return {identity:expectedIdentity,cases:p.cases.length,status:'imported' as const};
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{db.release();}
}
