import {schedulingPersonalState,schedulingPersonalHistory} from './scheduling-personal-export.ts';
import {schedulingReminderDays,schedulingReminderHistory} from './scheduling-reminder-export.ts';
import {schedulingSourceHistory} from './scheduling-source-history.ts';
import {schedulingFieldHistory} from './scheduling-field-history.ts';
import {postgresScheduleReviews} from './scheduling-review.ts';
import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {ScheduleEntry,ScheduleSource} from '@betreuungsbuero/contracts/scheduling';
import type {ScheduleRepository} from '@betreuungsbuero/application/scheduling';
import {assertOccRole,databaseFault} from './occ.ts';
const sourceAllowed="public.poc_identity_schedule_can($1,'source-'||s.kind,false)";
const visible=`public.poc_schedule_allowed($1,i.value,i.owner,false) AND (s.visibility='public' OR s.owner=$1)`;
const blockParent=`CASE WHEN EXISTS(
 SELECT 1 FROM poc_schedule_items parent JOIN poc_schedule_sources ps ON ps.id=parent.source_id
 WHERE parent.id=i.time_block_for AND NOT parent.deleted AND parent.value->>'caseId'=i.value->>'caseId'
 AND (ps.visibility='public' OR ps.owner=$1) AND public.poc_schedule_allowed($1,parent.value,parent.owner,false)
) THEN i.time_block_for END block_parent`;
function entry(r:Record<string,any>):ScheduleEntry{return {...(r.time_block_for?{timeBlock:true}:{}),...(r.block_parent?{blockParent:r.block_parent}:{}),...(r.office_deadline?{officeDeadline:true}:{}),id:r.id,sourceId:r.source_id,owner:r.owner,value:r.value,exceptions:r.exceptions,deleted:r.deleted,syncState:r.sync_state,remoteId:r.remote_id,externalUid:r.external_uid,etag:r.etag,canWrite:r.can_write,linkChanged:r.link_changed};}
function source(r:Record<string,any>):ScheduleSource{return {id:r.id,provider:r.provider,account:r.account,remote:r.remote,kind:r.kind,name:r.name,enabled:r.enabled,writable:r.writable,visibility:r.visibility};}
async function grant(pool:Pool,actor:string){const r=(await pool.query('SELECT * FROM poc_schedule_grants WHERE actor=$1',[actor])).rows[0];if(!r?.can_view)throw new Fault(403,'WRITE_FORBIDDEN','Der Organisationsbereich ist nicht freigegeben.');return r;}
function fault(e:unknown){const c=(e as {code?:string})?.code;if(c==='P0470'||c==='23505')return new Fault(409,'SCHEDULING_CONFLICT','Quelle, Serienausnahme oder Anbieterwirkung steht im Konflikt. Vor erneutem Speichern prüfen.');if(c==='P0412')return new Fault(412,'REVISION_CONFLICT','Der Organisations- oder Fallstand wurde geändert. Eingaben bleiben erhalten; aktuellen Stand prüfen.');return databaseFault(e);}
export function postgresScheduling(pool:Pool):ScheduleRepository{return {personalState:actor=>schedulingPersonalState(pool,actor),personalHistory:(actor,before)=>schedulingPersonalHistory(pool,actor,before),reminderDays:(actor,id,after)=>schedulingReminderDays(pool,actor,id,after),reminderHistory:(actor,id,before)=>schedulingReminderHistory(pool,actor,id,before),sourceHistory:(actor,id,before)=>schedulingSourceHistory(pool,actor,id,before),fieldHistory:(actor,id,before)=>schedulingFieldHistory(pool,actor,id,before),providerReviews:postgresScheduleReviews(pool),
 async caseLabels(actor,ids){
  if(!ids.length)return new Map();
  // Match the case catalogue's scope. A hidden namesake must never cause a
  // suffix to appear. Expand short identifiers on collision instead of guessing.
  const {rows}=await pool.query(`WITH visible AS (
   SELECT c.id,c.title,lower(trim(c.title)) name,replace(c.id::text,'-','') code
   FROM public.poc_cases c JOIN public.poc_access a ON a.case_id=c.id AND a.actor=$1
   WHERE public.poc_catalog_case(c.id) AND public.poc_case_capability($1,'viewCases')
  ), names AS (
   SELECT *,count(*) OVER (PARTITION BY name) duplicates,count(*) OVER (PARTITION BY left(code,8)) collisions FROM visible
  ) SELECT id,title||CASE WHEN duplicates=1 THEN '' ELSE ' · F-'||CASE WHEN collisions=1 THEN left(code,8) ELSE code END END label
    FROM names WHERE id=ANY($2::uuid[])`,[actor,ids]);
  return new Map(rows.map(r=>[r.id,r.label]));
 },
 async warningRoles(actor,ids){
  if(!ids.length)return new Map();
  const rows=await pool.query('SELECT id,public.poc_schedule_warning_role($1,id) AS role FROM unnest($2::uuid[]) AS id',[actor,ids]);
  return new Map(rows.rows.filter(r=>r.role).map(r=>[r.id,r.role]));
 },
 async read(actor,q){const g=await grant(pool,actor);const revision=(await pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision;
  const sources=(await pool.query(`SELECT s.*,coalesce(p.enabled,true) selected FROM poc_schedule_sources s LEFT JOIN poc_schedule_preferences p ON p.source_id=s.id AND p.actor=$1 WHERE (s.visibility='public' OR s.owner=$1) AND ${sourceAllowed} ORDER BY s.provider,s.account,s.name,s.id LIMIT 501`,[actor])).rows;if(sources.length>500)throw new Fault(422,'INVALID_INPUT','Quellenanzahl überschreitet die Ansicht.');
  const rows=(await pool.query(`SELECT i.*,${blockParent},($5 AND s.writable AND public.poc_schedule_allowed($1,i.value,i.owner,true)) can_write,l.source_hash IS DISTINCT FROM encode(sha256(convert_to(f.data::text,'UTF8')),'hex') AND l.item_id IS NOT NULL link_changed FROM poc_schedule_items i JOIN poc_schedule_sources s ON s.id=i.source_id LEFT JOIN poc_schedule_links l ON l.item_id=i.id LEFT JOIN poc_care_followups f ON f.case_id=l.case_id AND f.section=l.section AND f.id=l.source_id WHERE ${visible} AND ($2='' OR i.value->>'caseId'=$2) AND ($3='' OR i.value->>'kind'=$3) AND ($4::uuid IS NULL OR i.id>$4) ORDER BY i.id LIMIT 101`,[actor,q.caseId,q.kind,q.after||null,g.can_write])).rows;
  const more=rows.length>100;if(more)rows.pop();
  const visibleAcks=`FROM poc_schedule_items i JOIN poc_schedule_sources s ON s.id=i.source_id WHERE ${visible}
   AND i.id=ANY($2::uuid[]) AND i.id=a.item_id AND NOT i.deleted AND
    (a.day BETWEEN $3::date-366 AND $4::date OR i.exceptions ? a.day::text)`;
  const args=[actor,rows.map(r=>r.id),q.from,q.through];
  const acknowledged=(await pool.query(`SELECT a.item_id id,a.day::text FROM poc_schedule_reminders a WHERE a.actor=$1
   AND EXISTS(SELECT 1 ${visibleAcks})`,args)).rows;
  const warningAcks=(await pool.query(`SELECT a.item_id id,a.day::text,a.actor,to_char(a.remind_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at
   FROM poc_schedule_warning_acks a WHERE EXISTS(SELECT 1 ${visibleAcks} AND i.value->>'kind'='deadline')
   ORDER BY a.item_id,a.day,a.remind_at,a.actor LIMIT 50001`,args)).rows;
  if(warningAcks.length>50000)throw new Fault(422,'INVALID_INPUT','Zu viele Warnbestätigungen. Bitte den Zeitraum eingrenzen.');
  const links=q.caseId?(await pool.query(`SELECT f.case_id "caseId",f.section,f.id,c.revision,f.data value,l.item_id "publishedId" FROM poc_care_followups f JOIN poc_cases c ON c.id=f.case_id JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 LEFT JOIN poc_schedule_links l ON l.case_id=f.case_id AND l.section=f.section AND l.source_id=f.id WHERE f.case_id=$2 AND public.poc_identity_care_allowed($1,f.section,false) AND public.poc_identity_schedule_can($1,CASE f.section WHEN 'linked-calendar' THEN 'event' WHEN 'linked-deadlines' THEN 'deadline' ELSE 'task' END,false) ORDER BY f.id LIMIT 100`,[actor,q.caseId])).rows:[];
  const defaults=Object.fromEntries((await pool.query(`SELECT d.kind,d.source_id FROM poc_schedule_defaults d JOIN poc_schedule_sources s ON s.id=d.source_id LEFT JOIN poc_schedule_preferences p ON p.actor=d.actor AND p.source_id=s.id WHERE d.actor=$1 AND s.enabled AND s.writable AND coalesce(p.enabled,true) AND (s.visibility='public' OR s.owner=$1) AND ${sourceAllowed}`,[actor])).rows.map(r=>[r.kind,r.source_id]));
  return {revision,defaults,canWrite:g.can_write,canManage:g.can_manage,sources:sources.map(s=>({...source(s),selected:s.selected})),entries:rows.map(entry),next:more?rows.at(-1).id:null,acknowledged,warningAcks,links};
 },
 async entry(actor,id){const g=await grant(pool,actor),r=(await pool.query(`SELECT i.*,${blockParent},($3 AND s.writable AND public.poc_schedule_allowed($1,i.value,i.owner,true)) can_write FROM poc_schedule_items i JOIN poc_schedule_sources s ON s.id=i.source_id WHERE i.id=$2 AND ${visible}`,[actor,id,g.can_write])).rows[0];if(!r)throw new Fault(404,'NOT_FOUND','Organisationseintrag nicht verfügbar.');return entry(r);},
 async change(actor,c,token){const db=await pool.connect();try{await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await db.query("SET LOCAL lock_timeout='5s'");await assertOccRole(db);const r=(['reserveTime','moveTime','releaseTime'].includes(c.action)
  ?await db.query('SELECT public.poc_schedule_block_change($1,$2) receipt',[actor,JSON.stringify(c)])
  :c.action==='officeDeadline'||c.action==='ackWarning'
  ?await db.query('SELECT public.poc_schedule_deadline_change($1,$2) receipt',[actor,JSON.stringify(c)])
  :await db.query('SELECT public.poc_schedule_change($1,$2,$3) receipt',[actor,JSON.stringify(c),token??null])).rows[0].receipt;await db.query('COMMIT');return r;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw fault(e);}finally{db.release();}},
 async target(actor,id){const g=await grant(pool,actor);const r=(await pool.query(`SELECT i.*,to_jsonb(s) source FROM poc_schedule_items i JOIN poc_schedule_sources s ON s.id=i.source_id WHERE i.id=$2 AND ${visible} AND public.poc_schedule_allowed($1,i.value,i.owner,true)`,[actor,id])).rows[0];if(!g.can_write||!r)throw new Fault(403,'WRITE_FORBIDDEN','Anbieterzugriff verweigert.');return {entry:entry(r),source:source(r.source)};},
 async claim(actor,id,token){await grant(pool,actor);const r=(await pool.query(`SELECT i.*,to_jsonb(s) source FROM poc_schedule_items i JOIN poc_schedule_sources s ON s.id=i.source_id JOIN poc_schedule_grants g ON g.actor=$1 AND g.can_write WHERE i.id=$2 AND i.claim_token=$3 AND i.sync_state='unknown' AND s.enabled AND s.writable AND ${visible} AND public.poc_schedule_allowed($1,i.value,i.owner,true)`,[actor,id,token])).rows[0];return r?{entry:entry(r),source:source(r.source)}:null;},
 async finish(id,token,r){try{await pool.query('SELECT public.poc_schedule_finish($1,$2,$3,$4,$5,$6)',[id,token,r.remoteId,r.etag,r.conflict===true,r.retry===true]);}catch(e){throw fault(e);}},
 async history(actor,id,before=0){if(!Number.isSafeInteger(before)||before<0||before>2147483647)throw new Fault(422,'INVALID_INPUT','Ungültige Verlaufsseite.');await grant(pool,actor);const r=await pool.query(`SELECT h.revision,h.action,h.at FROM poc_schedule_history h JOIN poc_schedule_items i ON i.id=h.id JOIN poc_schedule_sources s ON s.id=i.source_id WHERE i.id=$2 AND ${visible} AND ($3=0 OR h.revision<$3) ORDER BY h.revision DESC LIMIT 100`,[actor,id,before]);return r.rows.map(r=>({...r,at:r.at.toISOString()}));},
 async receipt(actor,id){await grant(pool,actor);const r=(await pool.query(`SELECT r.receipt FROM poc_schedule_receipts r LEFT JOIN poc_schedule_items i ON i.id=(r.receipt->>'id')::uuid JOIN poc_schedule_sources s ON s.id=coalesce(i.source_id,(r.receipt->>'id')::uuid) WHERE r.actor=$1 AND r.mutation_id=$2 AND (s.visibility='public' OR s.owner=$1) AND ${sourceAllowed} AND (i.id IS NULL OR public.poc_schedule_allowed($1,i.value,i.owner,false))`,[actor,id])).rows[0];if(!r)throw new Fault(404,'NOT_FOUND','Quittung nicht verfügbar.');const {claimToken:_,...result}=r.receipt;return result;},
};}
