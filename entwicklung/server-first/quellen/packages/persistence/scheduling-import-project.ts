import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import {scheduleValue,scheduleSource,type ScheduleValue,type ScheduleSource} from '@betreuungsbuero/contracts/scheduling';
import {dayAdd,reminderInstant,scheduleInstants} from '@betreuungsbuero/domain/scheduling-time';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {validDay} from '@betreuungsbuero/contracts/values';
import {scalar,canonical,digest,jsonNumbersExact} from './migration-values.ts';
import type {BankSourceRow} from './finance-bank-import-project.ts';
export type ScheduleImportPolicy={version:1;actors:Record<string,string>;values:Record<string,ScheduleValue>;attachments:Record<string,string>;legacyFormIds?:string[]};
export type ScheduleImportPlan={version:1;sourceIdentity:string;careIdentity:string;policy:ScheduleImportPolicy;raw:BankSourceRow[];sources:(ScheduleSource&{owner:string})[];items:{id:string;legacyId:string;table:string;sourceId:string;owner:string;value:ScheduleValue;remoteId:string;etag:string;externalUid:string}[];defaults:{actor:string;kind:string;sourceId:string}[];preferences:{actor:string;sourceId:string;enabled:boolean}[]};
const identity=(s:string)=>{const h=digest(s);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const fail=(suffix='UNCLEAR_SOURCE')=>new Error('SCHEDULING_IMPORT_'+suffix);
// The v0.7 local form stores wall-clock midnight and an exclusive event end.
// Only explicitly selected rows use that convention. Task due dates are inclusive.
function formDay(raw:string){
 if(!raw)return '';
 const day=raw.slice(0,10);
 if(!validDay(day)||raw!==day+'T00:00:00')throw fail('EXPLICIT_TIME_MAPPING');
 return day;
}
function recurrenceFromArchive(raw:string,start:string,taskDue:string|null){
 let rule:unknown;
 try{rule=parseJson(raw);}catch{throw fail('RECURRENCE');}
 if(!rule||typeof rule!=='object'||Array.isArray(rule)||!jsonNumbersExact(raw))throw fail('RECURRENCE');
 const keys=Object.keys(rule).sort().join(',');
 if(keys!=='count,freq,interval,until'&&keys!=='freq,interval,until')throw fail('RECURRENCE');
 const result={count:0,...rule} as NonNullable<ScheduleValue['recurrence']>;
 // The old form advances with Date.setMonth / setFullYear and can overflow,
 // whereas the new recurrence engine skips impossible dates.
 // Old recurring tasks advance from their due day, not the start of a span.
 // A count or date-only archive cell does not establish different recurrence semantics.
 if(taskDue!==null&&(!start||start!==taskDue)||
    result.freq==='monthly'&&Number(start.slice(8))>28||result.freq==='yearly'&&start.endsWith('-02-29'))
  throw fail('EXPLICIT_RECURRENCE_MAPPING');
 return result;
}
export function projectScheduleImport(care:{identity:string;plan:CareImportPlan},raw:BankSourceRow[],policy:ScheduleImportPolicy):ScheduleImportPlan{
 if(policy?.version!==1||!policy.actors||!policy.values||!policy.attachments||
    !['actors,attachments,values,version','actors,attachments,legacyFormIds,values,version'].includes(Object.keys(policy).sort().join(',')))throw fail('POLICY');
 if(Object.hasOwn(policy,'legacyFormIds')&&!Array.isArray(policy.legacyFormIds))throw fail('POLICY');
 const selected=new Set(policy.legacyFormIds);
 if(selected.size!==(policy.legacyFormIds?.length??0))throw fail('POLICY');
 const rows=(table:string)=>raw.filter(r=>r.table===table).map(r=>Object.fromEntries(Object.entries(r.values).map(([k,v])=>[k,scalar(v)]))),connections=rows('calendar_connections'),lists=rows('connection_calendars');
 const p:ScheduleImportPlan={version:1,sourceIdentity:care.plan.sourceIdentity,careIdentity:care.identity,policy,raw,sources:[],items:[],preferences:[],defaults:[]};
 const actor=(id:unknown)=>{const result=policy.actors[String(id??'')];if(typeof result!=='string'||!result||result.length>500||result.includes('\0'))throw fail('ACTOR_MAPPING');return result;};
 const local=(kind:string)=>'17171717-0000-4000-8000-00000000000'+(kind==='event'?'1':'2');
 for(const c of connections)for(const kind of ['event','task']){
  const found=lists.filter(l=>l.connection_id===c.id&&l.kind===kind);if(!found.length){const remote=['nextcloud','icloud','vikunja'].includes(String(c.provider))?c[kind==='event'?'calendar_url':'todo_url']:c[kind==='event'?'calendar_id':'task_list_id'];if(remote)found.push({remote_id:remote,name:kind,selected:'1'});}
  for(const l of found){const provider=['nextcloud','icloud','vikunja'].includes(String(c.provider))?'caldav':c.provider==='vikunja-api'?'vikunja':String(c.provider),id=identity(p.sourceIdentity+':source:'+c.id+':'+kind+':'+l.remote_id),visibility=c.visibility==='private'?'private':'public';
   const source=scheduleSource({id,provider,account:String(c.id),remote:String(l.remote_id),kind,name:String(l.name||c.display_name||kind),enabled:c.enabled==='1'&&l.selected==='1',writable:true,visibility});p.sources.push({...source,owner:visibility==='private'?actor(c.owner_user_id):''});
  }
 }
 for(const table of ['calendar_events','todos'])for(const r of rows(table)){
  const legacyId=String(r.id??'');if(!legacyId)throw fail();const id=identity(p.sourceIdentity+':'+table+':'+legacyId),kind=table==='calendar_events'?'event':['deadline','followup'].includes(String(r.item_type))?String(r.item_type):'task',sourceKind=kind==='event'?'event':'task';
  const sourceId=!r.connection_id?local(sourceKind):p.sources.find(s=>s.account===String(r.connection_id)&&s.remote===String(r.calendar_ref)&&s.kind===sourceKind)?.id;if(!sourceId)throw fail('SOURCE_MAPPING');
  const key=table+':'+legacyId,form=selected.delete(key);
  if(form&&(Object.hasOwn(policy.values,key)||r.connection_id))throw fail('POLICY');
  let value=policy.values[key];
  if(!value){const caseId=r.case_id?care.plan.cases.find(c=>c.legacyId===String(r.case_id))?.runtimeId:'';if(r.case_id&&!caseId||!r.case_id&&r.case_label)throw fail('CASE_MAPPING');
   let start=String(r.start_at??''),end=String((kind==='event'?r.end_at:r.due_at)??'');
   if(form){
    start=formDay(start);end=formDay(end);
    if(kind==='event'){
     if(!start||end<=start)throw fail('EXPLICIT_TIME_MAPPING');
     end=dayAdd(end,-1);
    }
   }
   // No implicit timezone or all-day convention is invented for historical timestamps.
   if((start&&!/^\d{4}-\d{2}-\d{2}$/.test(start))||(end&&!/^\d{4}-\d{2}-\d{2}$/.test(end))||kind==='event'&&r.all_day!=='1'||r.reminder_at)throw fail('EXPLICIT_TIME_MAPPING');
   const recurrence=r.recurrence_rule?recurrenceFromArchive(r.recurrence_rule,start,kind==='event'?null:end):null;
   if(r.priority&&r.priority!=='normal'&&r.priority!=='high')throw fail('EXPLICIT_PRIORITY_MAPPING');
   value={kind,title:String(r.title??''),description:String(r.description??''),location:String(r.location??''),url:String(r.online_url??''),color:String(r.color??''),caseId:caseId??'',visibility:r.visibility==='private'?'private':'public',status:r.done==='1'?'done':'open',priority:r.priority==='high'?'high':'normal',startDate:start,endDate:end,startTime:'',endTime:'',timeZone:'',disambiguation:'reject',allDay:true,recurrence,reminderMinutes:null,reminderTime:'',attachments:[]} as ScheduleValue;
  }
  value=scheduleValue(value);scheduleInstants(value);reminderInstant(value);
  if(value.caseId&&!care.plan.cases.some(c=>c.runtimeId===value.caseId))throw fail('CASE_MAPPING');
  const attachments=rows(table==='calendar_events'?'calendar_event_attachments':'todo_attachments').filter(a=>a[table==='calendar_events'?'event_id':'todo_id']===legacyId);for(const a of attachments){const mapped=policy.attachments[table+':'+String(a.id)];if(!mapped)throw fail('ATTACHMENT_MAPPING');if(!value.attachments.includes(mapped))value.attachments.push(mapped);}value=scheduleValue(value);
  let remoteId=String(r.external_href||'');const source=p.sources.find(s=>s.id===sourceId);
  if(remoteId&&source?.provider==='caldav'&&/^https?:/.test(remoteId)){const url=new URL(remoteId),collection=new URL(source.remote);if(url.origin!==collection.origin||!url.pathname.startsWith(collection.pathname)||url.search||url.hash||url.username||url.password)throw fail('REMOTE_ID_MAPPING');remoteId=url.pathname.slice(collection.pathname.length);}
  if(source?.provider==='caldav'&&(!remoteId||!r.external_uid||!/^"[^"\r\n]+"$/.test(String(r.external_etag??''))))throw fail('REMOTE_ID_MAPPING');
  p.items.push({id,legacyId,table,sourceId,owner:actor(r.owner_user_id??r.updated_by),value,remoteId:source?.provider==='caldav'?remoteId:String(r.external_uid||remoteId),externalUid:String(r.external_uid??''),etag:String(r.external_etag??'')});
 }
 if(selected.size)throw fail('FORM_ROW_MISSING');
 for(const r of rows('user_ui_prefs')){let prefs;try{prefs=parseJson(String(r.data_json)) as Record<string,any>;}catch{throw fail('PREFERENCES');}if(!prefs)throw fail('PREFERENCES');for(const [key,kind] of [['localCalendar','event'],['localTasks','task']]){if(typeof prefs[key]!=='boolean')throw fail('PREFERENCES');p.preferences.push({actor:actor(r.user_id),sourceId:local(kind),enabled:prefs[key]});}
  for(const [key,kind] of [['defaultCalendar','event'],['defaultTasks','task']]){const target=prefs[key];if(target){const sourceId=target.connectionId==='local'?local(kind):p.sources.find(s=>s.account===String(target.connectionId)&&s.remote===String(target.calendarRef)&&s.kind===kind)?.id;if(!sourceId)throw fail('DEFAULT_MAPPING');p.defaults.push({actor:actor(r.user_id),kind,sourceId});}}
 }
 if(new Set(p.items.map(i=>i.id)).size!==p.items.length||new Set(p.sources.map(s=>s.id)).size!==p.sources.length)throw fail('DUPLICATE_ID');return p;
}
export const scheduleImportIdentity=(plan:ScheduleImportPlan)=>digest(canonical(plan));
