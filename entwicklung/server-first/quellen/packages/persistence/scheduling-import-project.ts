import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import {deadlineWarnings,scheduleValue,scheduleSource,type DeadlineWarnings,type ScheduleValue,type ScheduleSource} from '@betreuungsbuero/contracts/scheduling';
import {dayAdd,zoned} from '@betreuungsbuero/domain/scheduling-time';
import {occurrences,validateScheduleTimes} from '@betreuungsbuero/domain/scheduling-recurrence';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {validDay,validInstant,validZone} from '@betreuungsbuero/contracts/values';
import {scalar,canonical,digest,jsonNumbersExact} from './migration-values.ts';
import type {BankSourceRow} from './finance-bank-import-project.ts';
type DeadlineOffice={timeZone:string;region:NonNullable<DeadlineWarnings['region']>;workingDays:number[];holidays:string[]};
type ImportAck={itemId:string;day:string;at:string;actor:string};
type ArchiveRow=Record<string,string|null>;
export type ScheduleImportPolicy={version:1;actors:Record<string,string>;values:Record<string,ScheduleValue>;attachments:Record<string,string>;legacyFormIds?:string[];deadlineOffice?:DeadlineOffice};
export type ScheduleImportPlan={version:1;sourceIdentity:string;careIdentity:string;policy:ScheduleImportPolicy;raw:BankSourceRow[];sources:(ScheduleSource&{owner:string})[];acknowledgements:ImportAck[];items:{officeDeadline?:boolean;syncState?:'conflict';id:string;legacyId:string;table:string;sourceId:string;owner:string;value:ScheduleValue;remoteId:string;etag:string;externalUid:string}[];defaults:{actor:string;kind:string;sourceId:string}[];preferences:{actor:string;sourceId:string;enabled:boolean}[]};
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
 if(policy?.version!==1||![policy.actors,policy.values,policy.attachments].every(record)||
    !['actors,attachments,values,version','actors,attachments,legacyFormIds,values,version'].includes(Object.keys(policy).filter(k=>k!=='deadlineOffice').sort().join(',')))throw fail('POLICY');
 if(Object.hasOwn(policy,'legacyFormIds')&&!Array.isArray(policy.legacyFormIds))throw fail('POLICY');
 if(Object.hasOwn(policy,'deadlineOffice'))checkOffice(policy.deadlineOffice);
 const selected=new Set(policy.legacyFormIds),explicit=new Set(Object.keys(policy.values));
 if(selected.size!==(policy.legacyFormIds?.length??0))throw fail('POLICY');
 const rows=(table:string)=>raw.filter(r=>r.table===table).map(r=>Object.fromEntries(Object.entries(r.values).map(([k,v])=>[k,scalar(v)]))),connections=rows('calendar_connections'),lists=rows('connection_calendars');
 const p:ScheduleImportPlan={version:1,sourceIdentity:care.plan.sourceIdentity,careIdentity:care.identity,policy,raw,sources:[],items:[],preferences:[],defaults:[],acknowledgements:[]};
 const actor=(id:unknown)=>{const key=String(id??'');if(!key||!Object.hasOwn(policy.actors,key))throw fail('ACTOR_MAPPING');const result=policy.actors[key];if(typeof result!=='string'||!result||result.length>500||result.includes('\0'))throw fail('ACTOR_MAPPING');return result;};
 const local=(kind:string)=>'17171717-0000-4000-8000-00000000000'+(kind==='event'?'1':'2');
 for(const c of connections)for(const kind of ['event','task']){
  const found=lists.filter(l=>l.connection_id===c.id&&l.kind===kind);if(!found.length){const remote=['nextcloud','icloud','vikunja'].includes(String(c.provider))?c[kind==='event'?'calendar_url':'todo_url']:c[kind==='event'?'calendar_id':'task_list_id'];if(remote)found.push({remote_id:remote,name:kind,selected:'1'});}
  for(const l of found){const provider=['nextcloud','icloud','vikunja'].includes(String(c.provider))?'caldav':c.provider==='vikunja-api'?'vikunja':String(c.provider),id=identity(p.sourceIdentity+':source:'+c.id+':'+kind+':'+l.remote_id),visibility=c.visibility==='private'?'private':'public';
   const source=scheduleSource({id,provider,account:String(c.id),remote:String(l.remote_id),kind,name:String(l.name||c.display_name||kind),enabled:c.enabled==='1'&&l.selected==='1',writable:true,visibility});p.sources.push({...source,owner:visibility==='private'?actor(c.owner_user_id):''});
  }
 }
 const links=new Map<string,ArchiveRow>();
 for(const link of rows('calendar_plan_links')){
  const key=(link.kind==='event'?'calendar_events:':'todos:')+link.local_id;
  if(!['event','task'].includes(link.kind||'')||!link.local_id||links.has(key))throw fail('PLAN_LINK');
  links.set(key,link);
 }
 for(const table of ['calendar_events','todos'])for(const r of rows(table)){
  const legacyId=String(r.id??'');if(!legacyId)throw fail();const id=identity(p.sourceIdentity+':'+table+':'+legacyId),kind=table==='calendar_events'?'event':['deadline','followup'].includes(String(r.item_type))?String(r.item_type):'task',sourceKind=kind==='event'?'event':'task';
  const sourceId=!r.connection_id?local(sourceKind):p.sources.find(s=>s.account===String(r.connection_id)&&s.remote===String(r.calendar_ref)&&s.kind===sourceKind)?.id;if(!sourceId)throw fail('SOURCE_MAPPING');
  const key=table+':'+legacyId,form=selected.delete(key);
  if(form&&(Object.hasOwn(policy.values,key)||r.connection_id))throw fail('POLICY');
  let value=policy.values[key];
  if(explicit.delete(key)&&!record(value))throw fail('POLICY');
  // A generic mapping or the old midnight convention must never discard
  // a held eBO due instant. Use the separately verified local transfer.
  const ebo=r.source_module==='ebo'||r.source_type==='ebo'||r.source_ref?.startsWith('ebo:');
  if(table==='todos'&&(kind==='followup'||ebo||value?.kind==='followup')&&
     ((r.due_at&&!validDay(r.due_at)&&(!form||ebo))||value?.endTime))
   throw fail('EXPLICIT_TIME_MAPPING');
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
  value=scheduleValue(value);validateScheduleTimes(value);
  if(r.case_id&&value.caseId!==care.plan.cases.find(c=>c.legacyId===r.case_id)?.runtimeId||
     r.visibility==='private'&&value.visibility!=='private')throw fail('CASE_MAPPING');
  if(value.caseId&&!care.plan.cases.some(c=>c.runtimeId===value.caseId))throw fail('CASE_MAPPING');
  const attachments=rows(table==='calendar_events'?'calendar_event_attachments':'todo_attachments').filter(a=>a[table==='calendar_events'?'event_id':'todo_id']===legacyId);for(const a of attachments){const mapped=policy.attachments[table+':'+String(a.id)];if(!mapped)throw fail('ATTACHMENT_MAPPING');if(!value.attachments.includes(mapped))value.attachments.push(mapped);}value=scheduleValue(value);
  let remoteId=String(r.external_href||'');const source=p.sources.find(s=>s.id===sourceId);
  if(remoteId&&source?.provider==='caldav'&&/^https?:/.test(remoteId)){const url=new URL(remoteId),collection=new URL(source.remote);if(url.origin!==collection.origin||!url.pathname.startsWith(collection.pathname)||url.search||url.hash||url.username||url.password)throw fail('REMOTE_ID_MAPPING');remoteId=url.pathname.slice(collection.pathname.length);}
  if(source?.provider==='caldav'&&(!remoteId||!r.external_uid||!/^"[^"\r\n]+"$/.test(String(r.external_etag??''))))throw fail('REMOTE_ID_MAPPING');
  const link=links.get(key);
  links.delete(key);
  // A prior unresolved provider operation is never evidence of a successful synchronization.
  let conflict=false;
  if(link){
   if(['case_id','connection_id','calendar_ref','external_uid'].some(k=>(link[k]||'')!==(r[k]||'')))throw fail('PLAN_LINK');
   if(link.source_type==='deadline'||link.source_type==='frist')throw fail('DEADLINE_MIRROR');
   if(link.status==='held'||link.status==='review'){
    if(!source)throw fail('PLAN_LINK');
    conflict=true;source.enabled=false;source.writable=false;
   }else if(link.status!==(source?'synced':'local'))throw fail('PLAN_LINK');
  }
  if(r.source_type==='frist'||r.source_type==='deadline'||r.source_module==='deadlines')throw fail('DEADLINE_MIRROR');
  p.items.push({...(conflict?{syncState:'conflict' as const}:{}),id,legacyId,table,sourceId,owner:actor(r.owner_user_id??r.updated_by),value,remoteId:source?.provider==='caldav'?remoteId:String(r.external_uid||remoteId),externalUid:String(r.external_uid??''),etag:String(r.external_etag??'')});
 }
 if([...links.values()].some(l=>l.status!=='removed'))throw fail('PLAN_LINK');
 if(selected.size)throw fail('FORM_ROW_MISSING');
 if(explicit.size)throw fail('EXPLICIT_ROW_MISSING');
 for(const r of rows('user_ui_prefs')){let prefs;try{prefs=parseJson(String(r.data_json)) as Record<string,any>;}catch{throw fail('PREFERENCES');}if(!prefs)throw fail('PREFERENCES');for(const [key,kind] of [['localCalendar','event'],['localTasks','task']]){if(typeof prefs[key]!=='boolean')throw fail('PREFERENCES');p.preferences.push({actor:actor(r.user_id),sourceId:local(kind),enabled:prefs[key]});}
  for(const [key,kind] of [['defaultCalendar','event'],['defaultTasks','task']]){const target=prefs[key];if(target){const sourceId=target.connectionId==='local'?local(kind):p.sources.find(s=>s.account===String(target.connectionId)&&s.remote===String(target.calendarRef)&&s.kind===kind)?.id;if(!sourceId)throw fail('DEFAULT_MAPPING');p.defaults.push({actor:actor(r.user_id),kind,sourceId});}}
 }
 appendDeadlines(p,care.plan,rows,actor,local('task'));
 if(new Set(p.items.map(i=>i.id)).size!==p.items.length||new Set(p.sources.map(s=>s.id)).size!==p.sources.length)throw fail('DUPLICATE_ID');return p;
}
export const scheduleImportIdentity=(plan:ScheduleImportPlan)=>digest(canonical(plan));

function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v);}
function checkOffice(v:unknown):asserts v is DeadlineOffice{
 if(!record(v)||Object.keys(v).sort().join(',')!=='holidays,region,timeZone,workingDays'||
    typeof v.timeZone!=='string'||!validZone(v.timeZone)||!v.region)throw fail('DEADLINE_OFFICE');
 deadlineWarnings({region:v.region,workingDays:v.workingDays,holidays:v.holidays,critical:false,days:[0],time:'00:00'});
}
function readOffice(rows:(name:string)=>ArchiveRow[],reviewed?:DeadlineOffice):DeadlineOffice{
 const settings=(table:string)=>{
  const data=rows(table);
  if(table==='office_json'&&data.some(r=>r.key!=='system_time'))throw fail('DEADLINE_OFFICE');
  if(!data.length)return null;
  if(data.length!==1||!data[0].data_json||!jsonNumbersExact(data[0].data_json))throw fail('DEADLINE_OFFICE');
  const obj=parseJson(data[0].data_json);
  if(!record(obj))throw fail('DEADLINE_OFFICE');
  return obj;
 };
 const time=settings('office_json'),office=settings('calendar_reminder_settings');
 if(office&&office.opened!==undefined&&(!Array.isArray(office.opened)||office.opened.length))throw fail('EXCEPTIONAL_OPEN_DAYS');
 const value={
  timeZone:time?time.timeZone:reviewed?.timeZone,
  region:office?(office.region==='BUND'?'DE':office.region):reviewed?.region,
  workingDays:office?office.workdays:reviewed?.workingDays,
  holidays:office?(office.closed===undefined?[]:office.closed):reviewed?.holidays
 };
 checkOffice(value);
 if(reviewed&&canonical(value)!==canonical(reviewed))throw fail('DEADLINE_OFFICE_MISMATCH');
 return value;
}
function deadlineValue(fr:Record<string,unknown>,caseId:string,office:DeadlineOffice){
 const modern=fr.calendarPlan===1||Array.isArray(fr.warningDays);
 if(fr.calendarPlan!==undefined&&fr.calendarPlan!==1||!validDay(fr.dueDate)||fr.dueTime!=null&&typeof fr.dueTime!=='string'||
    fr.pendingCompletion||fr.interval||fr.calEventId||fr.todoId)throw fail('DEADLINE_REVIEW');
 if(fr.priority!==undefined&&fr.priority!=='normal'&&fr.priority!=='high')throw fail('DEADLINE_PRIORITY');
 if([fr.critical,fr.officeDeadline].some(v=>v!==undefined&&typeof v!=='boolean')||
    fr.critical&&fr.calendarPlan!==1||fr.note!==undefined&&typeof fr.note!=='string')throw fail('DEADLINE_REVIEW');
 if(!modern&&(fr.warningTime!==undefined||fr.warningDays!==undefined||
    fr.remindDays!==undefined&&(!Number.isSafeInteger(fr.remindDays)||Number(fr.remindDays)<0||Number(fr.remindDays)>365)))throw fail('DEADLINE_WARNING');
 // Reproduce the older reminder-model.js lead/zero rule. A modern incomplete warning plan needs review.
 const warnings=deadlineWarnings({
  days:modern?fr.warningDays:fr.remindDays?[fr.remindDays,0]:[0],time:modern?fr.warningTime:'08:00',
  // A pre-plan reminder did not generate an additional office-day warning.
  ...(modern?{workingDays:office.workingDays,holidays:office.holidays,region:office.region}:{workingDays:[1,2,3,4,5,6,7],holidays:[]}),
  critical:fr.critical===true,recipients:'assigned'
 });
 const value=scheduleValue({kind:'deadline',title:fr.title||fr.formName||fr.category,description:fr.note??'',location:'',url:'',color:'',
  caseId,visibility:'public',status:'open',priority:fr.priority??'normal',startDate:'',endDate:fr.dueDate,startTime:'',endTime:fr.dueTime??'',
  timeZone:office.timeZone,disambiguation:'reject',allDay:true,recurrence:null,reminderMinutes:null,reminderTime:'',attachments:[],warnings});
 validateScheduleTimes(value);
 return value;
}

function appendDeadlines(plan:ScheduleImportPlan,care:CareImportPlan,rows:(name:string)=>ArchiveRow[],actor:(id:unknown)=>string,sourceId:string){
 const key=(caseId:string,id:string)=>canonical([caseId,id]);
 const deadlines=new Map<string,{itemId:string;day:string;zone:string;warnings:Set<string>;actors:Set<string>}|null>();
 const explicitCases=new Set(plan.items.filter(i=>i.value.kind==='deadline').map(i=>i.value.caseId));
 const disabled=new Set(plan.preferences.filter(p=>p.sourceId===sourceId&&!p.enabled).map(p=>p.actor));
 let office:DeadlineOffice|undefined;
 for(const c of care.cases){
  if(!Object.hasOwn(c.data,'fristen'))continue;
  const list=c.data.fristen;
  if(!Array.isArray(list))throw fail('DEADLINE_FORMAT');
  const actors=new Set(c.grants.map(g=>g.actor));
  for(const fr of list){
   if(!record(fr)||typeof fr.id!=='string'||!fr.id.trim()||fr.id.length>500||fr.id.includes('\0'))throw fail('DEADLINE_ID');
   const legacyId=key(c.legacyId,fr.id);
   if(deadlines.has(legacyId))throw fail('DEADLINE_DUPLICATE');
   deadlines.set(legacyId,null);
   if(c.archivedAt||fr.status==='erledigt')continue;
   if(fr.status!=='offen'||explicitCases.has(c.runtimeId))throw fail('DEADLINE_REVIEW');
   const responsible=fr.responsibleUserId??c.raw.owner_user_id;
   if(!['string','number'].includes(typeof responsible)||typeof responsible==='number'&&!Number.isSafeInteger(responsible))throw fail('ACTOR_MAPPING');
   const owner=actor(responsible);
   if(!actors.has(owner))throw fail('DEADLINE_RIGHTS');
   if(disabled.has(owner))throw fail('DEADLINE_SOURCE_DISABLED');
   office??=readOffice(rows,plan.policy.deadlineOffice);
   const id=identity(plan.sourceIdentity+':case-fristen:'+legacyId);
   const value=deadlineValue(fr,c.runtimeId,office);
   const occurrence=occurrences({id,value,exceptions:{}},value.endDate,value.endDate);
   if(occurrence.length!==1||!occurrence[0].warnings?.length)throw fail('DEADLINE_WARNING');
   deadlines.set(legacyId,{itemId:id,day:value.endDate,zone:value.timeZone,warnings:new Set(occurrence[0].warnings),actors});
   plan.items.push({id,legacyId,table:'case-fristen',owner,sourceId,value,officeDeadline:fr.officeDeadline===true,remoteId:'',externalUid:'',etag:''});
  }
 }
 const seen=new Set<string>();
 for(const a of rows('calendar_reminder_ack')){
  const target=deadlines.get(key(a.case_id||'',a.deadline_id||''));
  if(target===null)continue; // Retired deadline, archived confirmation only.
  if(!target||target.day!==a.due_date||!validDay(a.warning_day)||!a.warning_time||
     !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.warning_time)||!a.acknowledged_at||!validInstant(a.acknowledged_at))throw fail('ACK_MAPPING');
  const who=actor(a.user_id),at=zoned(a.warning_day,a.warning_time,target.zone,'reject');
  if(!target.actors.has(who)||!target.warnings.has(at)||at>a.acknowledged_at)throw fail('ACK_MAPPING');
  const token=canonical([target.itemId,who,at]);
  if(seen.has(token))throw fail('ACK_DUPLICATE');
  seen.add(token);
  plan.acknowledgements.push({itemId:target.itemId,actor:who,day:target.day,at});
 }
}
