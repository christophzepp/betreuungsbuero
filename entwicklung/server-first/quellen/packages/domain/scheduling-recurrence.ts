import {warningTimes} from './scheduling-warnings.ts';
import {scheduleInvalid,type ScheduleValue,type ScheduleEntry,type ScheduleQuery} from '@betreuungsbuero/contracts/scheduling';
import {validDay} from '@betreuungsbuero/contracts/values';
import {LocalTimeError,dayAdd,daysBetween,scheduleInstants,reminderInstant} from './scheduling-time.ts';

export type Occurrence={id:string;day:string;value:ScheduleValue;start:string;end:string;dueAt?:string;reminder:string;warnings?:string[];exception:boolean};
type Series=Pick<ScheduleEntry,'id'|'value'|'exceptions'>;
export type TimeIssue={id:string;day:string;message:string};
type Report=(issue:TimeIssue)=>void;
const lastDay='9999-12-31';
function candidate(day:string,freq:string,step:number){
 if(freq==='daily'||freq==='weekly'){
  const days=step*(freq==='weekly'?7:1);
  return days>daysBetween(day,lastDay)?'':dayAdd(day,days);
 }
 const [y,m,d]=day.split('-').map(Number),month=freq==='monthly'?m-1+step:m-1,year=freq==='yearly'?y+step:y+Math.floor(month/12);
 if(year>9999)return '';
 const value=String(year).padStart(4,'0')+'-'+String(month%12+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
 return validDay(value)?value:null;
}
export function occurrenceValue(v:ScheduleValue,day:string):ScheduleValue{
 const duration=v.startDate&&v.endDate?daysBetween(v.startDate,v.endDate):0;
 return {...v,startDate:v.startDate?day:'',endDate:v.endDate?dayAdd(day,duration):'',recurrence:null};
}
function* expand(entry:Series,from:string,through:string,report?:Report,preview=false,attentionDay=''):Generator<Occurrence>{
 const v=entry.value,r=v.recurrence,first=v.startDate||v.endDate;
 if(!first){yield {id:entry.id,day:'',value:v,start:'',end:'',reminder:'',exception:false};return;}
 const duration=v.startDate&&v.endDate?daysBetween(v.startDate,v.endDate):0;
 // An exception may be moved either into or out of this window. Only extend
 // the window for overrides whose new span actually overlaps the query.
 let earliest=from,latest=through;
 for(const [day,override] of Object.entries(entry.exceptions)){
  if(!override||(override.startDate||override.endDate)>through||(override.endDate||override.startDate)<from)continue;
  if(day<earliest)earliest=day;
  if(day>latest)latest=day;
 }
 let begin=0,seen=0;
 if(r&&(!r.count||v.allDay)&&['daily','weekly'].includes(r.freq)){
  begin=Math.max(0,Math.floor((daysBetween(first,earliest)-duration)/(r.interval*(r.freq==='weekly'?7:1))));
  seen=begin;
 }
 for(let n=begin;;n++){
  if(!r&&n||r?.count&&seen>=r.count)return;
  if(n-begin>=100000)throw scheduleInvalid('Serie überschreitet die Berechnungsgrenze.');
  const day=r?candidate(first,r.freq,n*r.interval):first;
  if(day===null)continue;
  if(!day){
   if(preview&&r?.count&&seen<r.count)throw scheduleInvalid('Die gewünschte Anzahl liegt außerhalb des Kalenders.');
   return;
  }
  if(day>latest||r?.until&&day>r.until)return;
  const changed=Object.hasOwn(entry.exceptions,day);
  const original=occurrenceValue(v,day);
  let times:ReturnType<typeof scheduleInstants>|undefined;
  try{times=scheduleInstants(original);}
  catch(error){
   // Nonexistent local times do not consume COUNT. A fold does count, but its
   // instant remains unresolved until chosen. Never guess a time on read.
   if(n>0&&v.kind!=='deadline'&&error instanceof LocalTimeError&&error.reason==='gap')continue;
   if(!report||!(error instanceof LocalTimeError))throw error;
   if(!changed&&day<=through&&(original.endDate||day)>=from)report({id:entry.id,day,message:error.message});
  }
  seen++;
  if(!times&&!changed)continue;
  const value=changed?entry.exceptions[day]:original;
  if(!value||(value.startDate||value.endDate)>through||(value.endDate||value.startDate)<from)continue;
  // Daily totals need no repeated time-zone conversions for past warnings.
  if(attentionDay){
   if(value.status!=='open'||!value.endDate)continue;
   if(value.endDate<=attentionDay&&!value.endTime){
    yield {id:entry.id,day,value,start:value.startDate,end:value.endDate,reminder:'',exception:changed};
    continue;
   }
  }
  try{
   if(changed)times=scheduleInstants(value);
   let reminder='';
   try{reminder=reminderInstant(value,times!.start);}
   catch(error){
    if(!report||!(error instanceof LocalTimeError))throw error;
    report({id:entry.id,day,message:error.message});
   }
   const warnings=value.warnings?warningTimes(value,report?error=>report({id:entry.id,day,message:error.message}):undefined):undefined;
   yield {id:entry.id,day,value,...times!,reminder,...(warnings?{warnings}:{}),exception:changed};
  }catch(error){
   if(!report||!(error instanceof LocalTimeError))throw error;
   report({id:entry.id,day,message:error.message});
  }
 }
}
export function occurrences(entry:Series,from:string,through:string,report?:Report):Occurrence[]{
 const result:Occurrence[]=[];
 for(const o of expand(entry,from,through,report)){
  result.push(o);
  if(result.length>2000)throw scheduleInvalid('Zu viele Serienvorkommen. Zeitraum eingrenzen.');
 }
 return result.sort((a,b)=>a.start.localeCompare(b.start)||a.day.localeCompare(b.day));
}
// A narrow agenda window would hide older open deadlines and advance warnings
// for deadlines outside it. Stream only the occurrence currently under review.
export function* deadlineAttention(entry:Series,today:string,report:Report){
 const v=entry.value;
 if(v.kind!=='deadline')return;
 const first=v.startDate||v.endDate;
 if(!first)return;
 let from=first,lead=0;
 for(const value of [v,...Object.values(entry.exceptions)]){
  if(!value||value.status!=='open'||!value.endDate)continue;
  if(value.endDate<from)from=value.endDate;
  if(value.warnings)lead=Math.max(lead,Math.max(...value.warnings.days)+31);
 }
 const through=dayAdd(today,Math.min(lead,daysBetween(today,lastDay)));
 if(!v.recurrence&&v.status!=='open')return;
 let formatter:Intl.DateTimeFormat|undefined;
 for(const o of expand(entry,from,through,report,false,today)){
  if(o.value.status!=='open'||!o.value.endDate)continue;
  if(o.value.endDate<=today||o.warnings?.some(at=>
    (formatter??=new Intl.DateTimeFormat('en-CA',{timeZone:o.value.timeZone})).format(new Date(at))===today))yield o;
 }
}

// Checked on import preview and command acceptance. No allocation of a full
// agenda and no dependence on today's date for a reproducible migration.
export function validateScheduleTimes(value:ScheduleValue){
 const r=value.recurrence;
 if(!r){const times=scheduleInstants(value);reminderInstant(value,times.start);warningTimes(value);return;}
 if(!r.count&&!r.until&&value.allDay&&!value.endTime&&value.reminderMinutes===null&&!value.warnings)return;
 const through=r.until||(r.count?lastDay:dayAdd(value.startDate,Math.min(8*366,daysBetween(value.startDate,lastDay))));
 let inspected=0;
 for(const _ of expand({id:'',value,exceptions:{}},value.startDate,through,undefined,true)){
  if(++inspected>10000)throw scheduleInvalid('Über 10.000 Vorkommen bis zum Serienende. Serie unterteilen.');
 }
}
export function validException(entry:ScheduleEntry,day:string,value:ScheduleValue|null){
 const anchor={...entry.value,reminderMinutes:null,warnings:undefined};
 if(!entry.value.recurrence||!occurrences({...entry,value:anchor,exceptions:{}},day,day).some(o=>o.day===day))
  throw scheduleInvalid('Das ursprüngliche Serienvorkommen existiert nicht.');
 if(value&&(value.recurrence!==null||value.kind!==entry.value.kind||value.contactId!==entry.value.contactId||value.caseId!==entry.value.caseId||value.visibility!==entry.value.visibility||value.allDay!==entry.value.allDay||value.timeZone!==entry.value.timeZone))
  throw scheduleInvalid('Eine Serienausnahme muss Art, Fall und Sichtbarkeit erhalten.');
 if(value)validateScheduleTimes(value);
}
export function selectedOccurrences(entries:ScheduleEntry[],q:ScheduleQuery,report?:Report){
 const all:Occurrence[]=[];
 for(const e of entries){
  all.push(...occurrences(e,q.from,q.through,report));
  if(all.length>5000)throw scheduleInvalid('Zu viele Termine. Zeitraum oder Quelle eingrenzen.');
 }
 return all.sort((a,b)=>a.start.localeCompare(b.start)||a.id.localeCompare(b.id));
}
