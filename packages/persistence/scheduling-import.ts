import type {Pool} from 'pg';
import {prepareCareImport} from './care-import-source.ts';
import {projectScheduleImport,scheduleImportIdentity,type ScheduleImportPolicy,type ScheduleImportPlan} from './scheduling-import-project.ts';
import {canonical,digest} from './migration-values.ts';
import {parseCareImportMapping} from '@betreuungsbuero/contracts/care-import';
import {assertDurability} from './postgres-durability.ts';
export async function prepareScheduleImport(pool:Pool,options:Parameters<typeof prepareCareImport>[1],policy:ScheduleImportPolicy){
 const mapping=parseCareImportMapping(options.mapping);
 const care=await prepareCareImport(pool,{...options,mapping,includeScheduleArchive:true});
 const plan=projectScheduleImport(care,care.scheduleRows??[],policy);
 const actors=new Map(mapping.actors.map(a=>[a.legacyId,a]));
 for(const [id,actor] of Object.entries(policy.actors)){
  const original=actors.get(id);
  if(!original||typeof actor!=='string'||actor!==original.local&&actor!==original.online)throw Error('SCHEDULING_IMPORT_ACTOR_MAPPING');
 }
 return {identity:scheduleImportIdentity(plan),plan};
}
export async function applyScheduleImport(pool:Pool,prepared:{identity:string;plan:ScheduleImportPlan},expected:string){
 const p=structuredClone(prepared.plan);
 if(!/^[a-f0-9]{64}$/.test(expected)||prepared.identity!==expected||scheduleImportIdentity(p)!==expected)throw Error('SCHEDULING_IMPORT_PREVIEW_CHANGED');
 const db=await pool.connect();
 try{await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await db.query("SET LOCAL lock_timeout='5s'");await assertDurability(db);
  const owner=(await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.oid IN ('public.poc_schedule_items'::regclass,'public.poc_schedule_imports'::regclass) AND r.rolname=current_user")).rows[0];if(owner.n!==2)throw Error('SCHEDULING_IMPORT_OWNER_REQUIRED');
  await db.query('LOCK TABLE poc_cases,poc_access,poc_case_assignments,poc_care_imports IN SHARE MODE');
  await db.query('LOCK TABLE poc_schedule_warning_acks,poc_schedule_state,poc_schedule_sources,poc_schedule_items,poc_schedule_preferences,poc_schedule_defaults,poc_schedule_imports IN EXCLUSIVE MODE');
  const summary={identity:expected,items:p.items.length,sources:p.sources.length,rawRows:p.raw.length,acknowledgements:p.acknowledgements.length};
  if((await db.query('SELECT 1 FROM poc_schedule_imports WHERE identity=$1',[expected])).rowCount){await db.query('COMMIT');return {...summary,status:'already-imported'};}
  const imported=(await db.query('SELECT plan FROM poc_care_imports WHERE identity=$1 AND source_identity=$2',[p.careIdentity,p.sourceIdentity])).rows[0];
  if(!imported||digest(canonical(imported.plan))!==p.careIdentity)throw Error('SCHEDULING_IMPORT_CARE_SOURCE_MISMATCH');
  const verified=projectScheduleImport({identity:p.careIdentity,plan:imported.plan},p.raw,p.policy);
  if(scheduleImportIdentity(verified)!==expected)throw Error('SCHEDULING_IMPORT_PREVIEW_CHANGED');
  const changed=await db.query(`SELECT 1 FROM poc_care_imports i CROSS JOIN LATERAL jsonb_array_elements(i.plan->'cases') AS original
   LEFT JOIN poc_cases c ON c.id=(original->>'runtimeId')::uuid
   WHERE i.identity=$1 AND (c.id IS NULL OR c.data->'fristen' IS DISTINCT FROM original->'data'->'fristen'
    OR c.catalog_archived_at IS DISTINCT FROM (original->>'archivedAt')::timestamptz) LIMIT 1`,[p.careIdentity]);
  if(changed.rowCount)throw Error('SCHEDULING_IMPORT_CASE_CHANGED');
  if((await db.query('SELECT revision FROM poc_schedule_state')).rows[0].revision!==1||(await db.query("SELECT 1 FROM poc_schedule_items UNION ALL SELECT 1 FROM poc_schedule_sources WHERE provider<>'local' LIMIT 1")).rowCount)throw Error('SCHEDULING_IMPORT_TARGET_NOT_EMPTY');
  for(const s of p.sources)await db.query('INSERT INTO poc_schedule_sources VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[s.id,s.provider,s.account,s.remote,s.kind,s.name,s.enabled,s.writable,s.owner,s.visibility]);
  for(const i of p.items){for(const id of i.value.attachments)if(!(await db.query("SELECT 1 FROM poc_document_versions WHERE id=$1 AND case_id=$2 AND state='available'",[id,i.value.caseId])).rowCount)throw Error('SCHEDULING_IMPORT_ATTACHMENT_UNAVAILABLE');
   if(i.table==='case-fristen'){
    const allowed=await db.query(`SELECT 1 FROM poc_access a LEFT JOIN poc_case_assignments ca ON a.case_id=ca.case_id
      WHERE a.case_id=$1 AND a.actor=$2 AND coalesce(ca.carer_id,ca.owner_id,a.actor)=a.actor`,[i.value.caseId,i.owner]);
    if(!allowed.rowCount)throw Error('SCHEDULING_IMPORT_DEADLINE_RIGHTS');
   }
   const state=i.syncState??(p.sources.some(s=>s.id===i.sourceId)?'synced':'local');
   await db.query(`INSERT INTO poc_schedule_items(id,source_id,owner,value,sync_state,remote_id,etag,external_uid,office_deadline)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[i.id,i.sourceId,i.owner,i.value,state,i.remoteId,i.etag,i.externalUid,i.officeDeadline??false]);
  }
  for(const ack of p.acknowledgements){
   const inserted=await db.query(`INSERT INTO poc_schedule_warning_acks(item_id,day,remind_at,actor)
    SELECT i.id,$2::date,$3::timestamptz,a.actor FROM poc_schedule_items i JOIN poc_access a ON a.case_id=(i.value->>'caseId')::uuid
    WHERE i.id=$1 AND a.actor=$4`,[ack.itemId,ack.day,ack.at,ack.actor]);
   if(inserted.rowCount!==1)throw Error('SCHEDULING_IMPORT_ACK_RIGHTS');
  }
  for(const pref of p.preferences)await db.query('INSERT INTO poc_schedule_preferences VALUES($1,$2,$3)',[pref.actor,pref.sourceId,pref.enabled]);
  for(const d of p.defaults)await db.query('INSERT INTO poc_schedule_defaults VALUES($1,$2,$3)',[d.actor,d.kind,d.sourceId]);
  await db.query('INSERT INTO poc_schedule_imports VALUES($1,$2,$3,$4,clock_timestamp())',[expected,p.sourceIdentity,p.careIdentity,JSON.stringify(p)]);await db.query('UPDATE poc_schedule_state SET revision=2 WHERE id');
  if(Number((await db.query('SELECT count(*) n FROM poc_schedule_items')).rows[0].n)!==summary.items)throw Error('SCHEDULING_IMPORT_COUNT_MISMATCH');await db.query('COMMIT');return {...summary,status:'imported'};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
