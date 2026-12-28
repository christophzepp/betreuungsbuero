import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {sqliteSnapshot} from './migration-source.ts';
import type {Pool,PoolClient} from 'pg';
import {scheduleCommand,scheduleValue,type ScheduleReceipt} from '@betreuungsbuero/contracts/scheduling';
import {uuidPattern,validZone} from '@betreuungsbuero/contracts/values';
import {scheduleInstants} from '@betreuungsbuero/domain/scheduling-time';
import {canonical,digest} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
import {scheduleImportIdentity,type ScheduleImportPlan} from './scheduling-import-project.ts';

type Row=Record<string,unknown>;
// The caller obtains shared from the separately verified R84 pair. The source
// adapter supplies the five reviewed rows, never raw email or provider secrets.
export type HeldFollowupInput={snapshot:string;shared:{source:string;plans:{schedule:string};caseMap:string;mirror:string;held:{reason:string;sha256:string}}};
type FollowupEvidence={shared:HeldFollowupInput['shared'];
 message:Row;task:Row;taskLink:Row;event:Row;eventLink:Row;timeZone:string;
};
function check(ok:unknown,reason:string):asserts ok {if(!ok)throw Error('SCHEDULING_FOLLOWUP_'+reason);}
const hash=(v:unknown)=>digest(canonical(v));
const matches=(actual:Row,expected:Row)=>Object.entries(expected).every(([k,v])=>actual[k]===v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&uuidPattern.test(v);
function key(parts:unknown[]){
 const h=hash(parts);
 return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);
}

// A previously authenticated pair is required. The source copy stays sealed
// and is re-opened on confirmation. We only need five rows and the office zone.
async function readHeld({snapshot,shared}:HeldFollowupInput):Promise<FollowupEvidence>{
 const source=await sqliteSnapshot(snapshot);
 try{
  check(source.sourceIdentity===shared.source,'SOURCE');
  const db=new DatabaseSync(join(snapshot,'source.sqlite'),{readOnly:true,allowExtension:false});
  try{
   db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN');
   const one=(query:string)=>{
    const rows=db.prepare(query+' LIMIT 2').all();
    check(rows.length===1,'COUNT');
    return rows[0];
   };
   const message=one('SELECT id,user_id,case_id,kind,revision FROM ebo_messages');
   const task=one('SELECT * FROM todos'),event=one('SELECT * FROM calendar_events');
   const links=db.prepare('SELECT * FROM calendar_plan_links ORDER BY kind LIMIT 3').all();
   check(links.length===2,'COUNT');
   const zones=db.prepare("SELECT data_json FROM office_json WHERE key='system_time' LIMIT 2").all();
   check(zones.length<=1,'ZONE');
   const timeZone=zones.length?(parseJson(String(zones[0].data_json)) as Row).timeZone:'Europe/Berlin';
   check(typeof timeZone==='string'&&validZone(timeZone),'ZONE');
   return {message,task,event,taskLink:links[1],eventLink:links[0],timeZone,shared};
  }finally{db.close();}
 }finally{await source.close();}
}

function project(e:FollowupEvidence,fr:Row,caseId:string,actor:string,plan:ScheduleImportPlan){
 const {shared,message:m,task:t,taskLink,event,eventLink,timeZone}=e;
 check(shared.held.reason==='EXPLICIT_TIME_MAPPING'&&shared.held.sha256===hash([m,t,taskLink])&&
       shared.caseMap===hash([m.case_id,caseId])&&shared.mirror===hash([m,{...fr,calEventId:event.id},event,eventLink,shared.held]),'EVIDENCE');
 check(uuid(m.id)&&m.kind==='inbox'&&typeof m.case_id==='string'&&m.case_id&&typeof m.user_id==='number'&&Number.isSafeInteger(m.user_id)&&
       m.user_id>0&&plan.policy.actors[String(m.user_id)]===actor&&fr.responsibleUserId===m.user_id,'ACTOR');
 check(validZone(timeZone)&&plan.policy.deadlineOffice?.timeZone===timeZone,'ZONE');
 check(uuid(fr.id)&&uuid(t.id)&&uuid(event.id)&&new Set([m.id,t.id,event.id,fr.id]).size===4&&
       matches(fr,{source:'ebo',sourceModule:'ebo',sourceId:m.id,sourceType:'ebo',sourceRef:'ebo:'+m.id,
        status:'offen',todoId:'',calEventId:'',pendingCompletion:false,linkSyncError:'',occurrenceDate:fr.dueDate,routing:'calendar',calendarPlan:1}),'ORIGIN');
 const due=fr.dueDate+'T'+fr.dueTime+':00';
 const local={case_id:m.case_id,case_label:t.case_label,source:'local',connection_id:null,external_uid:'',external_href:'',
  external_etag:'',calendar_ref:'',owner_user_id:null,visibility:'public',updated_by:m.user_id,recurrence_rule:''};
 check(typeof t.case_label==='string'&&t.case_label&&matches(t,{...local,title:'Wiedervorlage: '+fr.title,description:'',
  item_type:'followup',start_at:'',due_at:due,done:0,priority:'normal',source_module:'ebo',source_type:'ebo',source_id:m.id,source_ref:'ebo:'+m.id})&&
  !t.reminder_at&&t.reminder_minutes==null&&!t.reminder_time,'TASK');
 check(matches(event,{...local,title:'Frist: '+fr.title,description:'Kategorie: Sonstige Frist',location:'',online_url:'',
  all_day:0,reminder_at:'',start_at:due,end_at:due,color:'red'}),'EVENT');
 const link={case_id:m.case_id,connection_id:'',calendar_ref:'',actor:m.user_id,external_uid:'',external_href:'',external_etag:'',
  local_digest:'',confirmed_json:'',remote_json:'',status:'local',reason:'',block_type:'',block_id:'',allow_location:0,has_guests:0,
  include_link:0,identity:'',request_id:'',request_hash:digest('{}'),revision:1,managed:1};
 check(canonical([taskLink,eventLink])===canonical([
  {...link,kind:'task',local_id:t.id,source_type:'followup',source_id:t.id,occurrence:''},
  {...link,kind:'event',local_id:event.id,source_type:'deadline',source_id:fr.id,occurrence:fr.dueDate}]),'LINKS');
 const value=scheduleValue({kind:'followup',caseId,title:t.title,description:'',location:'',url:'',color:'',visibility:'public',
  status:'open',priority:'normal',startDate:'',startTime:'',endDate:fr.dueDate,endTime:fr.dueTime,timeZone,allDay:true,
  disambiguation:'reject',recurrence:null,reminderMinutes:null,reminderTime:'',attachments:[]});
 const dueAt=scheduleInstants(value).dueAt;
 check(dueAt,'TIME');
 return {id:key(['AP17.eBO.followup',caseId,m.id]),value,dueAt};
}

async function current(db:PoolClient,actor:string,caseId:string,e:FollowupEvidence,write:boolean){
 // Lock in the same order as scheduling writes. All rights and provenance checks
 // precede receipt replay. A stale preview cannot add a second item.
 check(actor&&uuid(caseId),'SCOPE');
 const owner=await db.query("SELECT count(*)::int n FROM pg_class WHERE oid IN ('public.poc_schedule_items'::regclass,'public.poc_schedule_imports'::regclass) AND relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)");
 check(owner.rows[0].n===2,'OWNER_REQUIRED');
 const state=await db.query('SELECT revision FROM public.poc_schedule_state WHERE id'+(write?' FOR UPDATE':''));
 check(state.rowCount===1,'STATE');
 const loaded=await db.query(`SELECT i.identity,i.original,c.data->'fristen' AS fristen
   FROM public.poc_schedule_imports i JOIN public.poc_legacy_cases l ON l.import_identity=i.care_identity
   JOIN public.poc_cases c ON c.id=l.case_id JOIN public.poc_access a ON a.case_id=c.id AND a.actor=$1 AND a.can_write
   JOIN public.poc_schedule_grants g ON g.actor=a.actor AND g.can_view AND g.can_write
   WHERE l.case_id=$2 AND l.legacy_id=$3 AND i.identity=$4 AND c.catalog_archived_at IS NULL
   AND public.poc_identity_schedule_can($1,'source-task',false) AND public.poc_identity_schedule_can($1,'deadline',false)
   AND public.poc_schedule_allowed($1,jsonb_build_object('caseId',l.case_id,'kind','followup','visibility','public'),a.actor,true)
   AND NOT EXISTS(SELECT 1 FROM public.poc_case_assignments ca WHERE ca.case_id=c.id AND coalesce(ca.carer_id,ca.owner_id,$1)<>$1)`+
   (write?' FOR SHARE OF i,l,c,a,g':''),[actor,caseId,e.message.case_id,e.shared.plans.schedule]);
 check(loaded.rowCount===1,'ACCESS');
 const {identity,original,fristen}=loaded.rows[0],plan:ScheduleImportPlan=original;
 check(scheduleImportIdentity(plan)===identity&&plan.items.length===1&&Array.isArray(fristen)&&fristen.length===1,'IMPORT');
 const f=project(e,fristen[0],caseId,actor,plan);
 const deadline=plan.items[0];
 check(deadline.table==='case-fristen'&&deadline.legacyId===canonical([e.message.case_id,fristen[0].id])&&deadline.owner===actor&&
   deadline.value.caseId===caseId&&deadline.value.title===fristen[0].title&&deadline.value.kind==='deadline'&&
   deadline.value.status==='open'&&deadline.value.timeZone===f.value.timeZone&&scheduleInstants(deadline.value).dueAt===f.dueAt,'DEADLINE');
 const active=await db.query(`SELECT i.id,i.value,i.deleted,i.owner,i.exceptions,i.sync_state,i.source_id,i.office_deadline,
   i.remote_id,i.external_uid,i.etag,s.provider,s.enabled AND s.writable AND s.kind='task' AND s.visibility='public' AND
   NOT EXISTS(SELECT 1 FROM public.poc_schedule_preferences p WHERE p.actor=$1 AND p.source_id=i.source_id AND NOT p.enabled) AS available FROM public.poc_schedule_items i
   JOIN public.poc_schedule_sources s ON s.id=i.source_id
   WHERE (i.value->>'caseId'=$2 OR i.id=$3)`+(write?' FOR SHARE OF i,s':''),[actor,caseId,f.id]);
 const existing=active.rows.find(r=>r.id===f.id);
 const exact=(id:string,value:unknown,office=false)=>active.rows.some(r=>r.id===id&&r.available&&r.owner===actor&&!r.deleted&&r.sync_state==='local'&&
  r.source_id===deadline.sourceId&&r.office_deadline===office&&!r.remote_id&&!r.external_uid&&!r.etag&&r.provider==='local'&&
  canonical(r.exceptions)==='{}'&&canonical(r.value)===canonical(value));
 check(exact(deadline.id,deadline.value,deadline.officeDeadline),'CHANGED');
 check(active.rows.length===(existing?2:1)&&(!existing||exact(f.id,f.value)),'DUPLICATE');
 const identification={source:e.shared.source,schedule:identity,held:e.shared.held.sha256,mirror:e.shared.mirror,actor,caseId,id:f.id};
 const mutationId=key(['AP17.eBO.save',identification]);
 const prior=await db.query('SELECT receipt FROM public.poc_schedule_receipts WHERE actor=$1 AND mutation_id=$2',[actor,mutationId]);
 const receipt:ScheduleReceipt|undefined=prior.rows[0]?.receipt;
 check(existing?receipt?.id===f.id:!receipt,'RECEIPT');
 const expectedRevision=receipt?receipt.revision-1:state.rows[0].revision;
 const command=scheduleCommand({id:f.id,action:'save',sourceId:deadline.sourceId,mutationId,value:f.value,expectedRevision});
 return {identity:hash([identification,command]),command,receipt,deadlineId:deadline.id,dueAt:f.dueAt};
}

async function transaction<T>(pool:Pool,write:boolean,run:(db:PoolClient)=>Promise<T>){
 const db=await pool.connect();
 try{
  await db.query(write?'BEGIN ISOLATION LEVEL SERIALIZABLE':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await db.query("SET LOCAL lock_timeout='5s'");
  if(write){await db.query('SET LOCAL synchronous_commit=on');await assertDurability(db);}
  const result=await run(db);
  await db.query('COMMIT');
  return result;
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{db.release();}
}
// Owner-side local import only. Never grant a normal application writer direct
// access to archived plans or receipts. No new role or external endpoint.
export async function previewHeldFollowup(pool:Pool,actor:string,caseId:string,input:HeldFollowupInput){
 const evidence=await readHeld(structuredClone(input));
 return transaction(pool,false,async db=>{
  const {identity,command,receipt,deadlineId,dueAt}=await current(db,actor,caseId,evidence,false);
  return {identity,deadlineId,id:command.id,value:command.value!,dueAt,alreadyImported:!!receipt};
 });
}
export async function applyHeldFollowup(pool:Pool,actor:string,caseId:string,input:HeldFollowupInput,expected:string){
 const evidence=await readHeld(structuredClone(input));
 return transaction(pool,true,async db=>{
  const {identity,command,receipt}=await current(db,actor,caseId,evidence,true);
  check(expected===identity,'PREVIEW_CHANGED');
  const result=await db.query('SELECT public.poc_schedule_change($1,$2::jsonb) receipt',[actor,JSON.stringify(command)]);
  const saved:ScheduleReceipt=result.rows[0].receipt;
  check(saved.id===command.id&&saved.mutationId===command.mutationId&&saved.revision===command.expectedRevision+1&&
   (!receipt||canonical(receipt)===canonical(saved)),'WRITE');
  return saved;
 });
}
