import {timezoneComponent} from './scheduling-timezone.ts';
import {occurrences} from './scheduling-recurrence.ts';
import {validZone} from '@betreuungsbuero/contracts/values';
import type {ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {scheduleInvalid} from '@betreuungsbuero/contracts/scheduling';
import {scheduleInstants,dayAdd,zoned,reminderInstant} from './scheduling-time.ts';
const text=(v:string)=>v.replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
const stamp=(v:string)=>v.replace(/[-:]/g,'').replace('.000','');
const utf8=new TextEncoder();
function fold(line:string){let part='',bytes=0;const parts:string[]=[];for(const ch of line){const n=utf8.encode(ch).length;if(bytes+n>75){parts.push(part);part=' ';bytes=1;}part+=ch;bytes+=n;}parts.push(part);return parts.join('\r\n');}
// RFC 5545 §3.8.5.3: DUE fixes the elapsed duration for the whole series.
// Our civil cut-off can have a different elapsed duration across a clock
// change. Emit those instances as overrides under the same UID.
function timedDeadlines(e:ScheduleEntry){
 const v=e.value,r=v.recurrence!;
 const invalid=()=>scheduleInvalid('Fristenserien mit Uhrzeit benötigen einen eindeutigen Tagesbeginn vor der Fälligkeit, ein begrenztes Ende und passende Ausnahmen. Abweichende Fristen einzeln prüfen.');
 if(!v.endTime||!v.startDate||!validZone(v.timeZone)||!r.until&&!r.count||r.count>2000)throw invalid();
 // The local warning schedule is independent and never sent to the provider.
 const original=occurrences({id:e.id,value:{...v,warnings:undefined},exceptions:{}},v.startDate,r.until||'9999-12-31');
 if(!original.length||r.count&&original.length!==r.count)throw invalid();
 const missing=new Set(Object.keys(e.exceptions)),overrides=new Map<string,typeof v|null>();
 let duration=0;
 for(const {day,value,dueAt} of original){
  const start=zoned(day,'00:00',v.timeZone),elapsed=Date.parse(dueAt!)-Date.parse(start);
  if(!(elapsed>0))throw invalid();
  if(day===v.startDate){
   // A local time in a fold denotes the first instant in iCalendar.
   if(dueAt!==zoned(value.endDate,value.endTime,v.timeZone,'earlier'))throw invalid();
   duration=elapsed;
  }
  if(missing.delete(day)){
   const changed=e.exceptions[day];
   if(changed){
    if(changed.kind!=='deadline'||!changed.allDay||changed.recurrence||!changed.startDate||!changed.endTime||
       changed.contactId!==v.contactId||changed.caseId!==v.caseId||changed.visibility!==v.visibility||
       changed.timeZone!==v.timeZone||changed.disambiguation!==v.disambiguation||
       changed.reminderMinutes!==null&&changed.status==='open'||
       zoned(changed.startDate,'00:00',v.timeZone)>=scheduleInstants(changed).dueAt!)throw invalid();
   }
   overrides.set(day,changed);
  }else if(elapsed!==duration)overrides.set(day,value);
 }
 if(missing.size)throw invalid();
 const until=original.at(-1)!.value.endDate;
 return {overrides,zone:timezoneComponent({...v,recurrence:{...r,count:0,until}})};
}
// CalDAV writes use a timezone component so recurrence keeps civil time through DST.
export function scheduleIcal(e:ScheduleEntry){
 const v=e.value,r=v.recurrence;
 if(r&&v.allDay&&v.reminderMinutes!==null&&v.status==='open')throw scheduleInvalid('Ganztägige externe Serien mit minutengenauer Erinnerung benötigen eine ausdrücklich getaktete Uhrzeit; die lokale Erinnerung bleibt erhalten.');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Betreuungsbuero//Scheduling 0.8//DE','CALSCALE:GREGORIAN'];
 const series=r&&v.kind==='deadline'&&v.endTime?timedDeadlines(e):null;
 if(series)lines.push(...series.zone);
 if(!v.allDay&&r)lines.push(...timezoneComponent(v));
 const component=(value:typeof v,recurrenceId?:string)=>{
  const event=value.kind==='event',kind=event?'VEVENT':'VTODO',times=scheduleInstants(value);lines.push('BEGIN:'+kind,'UID:'+text(e.externalUid||e.id+'@betreuungsbuero'),'DTSTAMP:20000101T000000Z','SUMMARY:'+text(value.title),'DESCRIPTION:'+text(value.description),'CLASS:'+(value.visibility==='private'?'PRIVATE':'PUBLIC'));
  const due=times.dueAt;
  if(due){
   if(r&&!series)throw scheduleInvalid('Fristenserien mit gemischten Fälligkeitsarten bitte einzeln prüfen.');
   if(series&&!recurrenceId){
    lines.push('DTSTART;TZID='+v.timeZone+':'+stamp(value.startDate)+'T000000',
               'DUE;TZID='+v.timeZone+':'+stamp(value.endDate+'T'+value.endTime+':00'));
   }else{
    // Detached instances carry UTC instants to preserve both sides of a fold.
    if(value.startDate&&(series||value.startDate<value.endDate))lines.push('DTSTART:'+stamp(zoned(value.startDate,'00:00',value.timeZone,'earlier')));
    lines.push('DUE:'+stamp(due));
   }
  }else if(value.allDay){if(value.startDate)lines.push('DTSTART;VALUE=DATE:'+stamp(value.startDate));if(value.endDate)lines.push((event?'DTEND':'DUE')+';VALUE=DATE:'+stamp(event?dayAdd(value.endDate,1):value.endDate));}
  else if(r)lines.push('DTSTART;TZID='+v.timeZone+':'+stamp(value.startDate+'T'+value.startTime+':00'),'DTEND;TZID='+v.timeZone+':'+stamp(value.endDate+'T'+value.endTime+':00'));
  else lines.push('DTSTART:'+stamp(times.start),'DTEND:'+stamp(times.end));
  const anchor=(field:string,day:string)=>{
   if(v.allDay&&!series)return field+';VALUE=DATE:'+stamp(day);
   return field+';TZID='+v.timeZone+':'+stamp(day+'T'+(series?'00:00':v.startTime)+':00');
  };
  if(recurrenceId)lines.push(anchor('RECURRENCE-ID',recurrenceId));
  else if(r){
   const until=r.until&&(v.allDay&&!series?r.until:zoned(r.until,'23:59',v.timeZone,'later'));
   const limit=r.count?';COUNT='+r.count:until?';UNTIL='+stamp(until):'';
   lines.push('RRULE:FREQ='+r.freq.toUpperCase()+';INTERVAL='+r.interval+limit);
   for(const [day,exception] of series?.overrides??Object.entries(e.exceptions))
    if(exception===null)lines.push(anchor('EXDATE',day));
  }
  if(value.location)lines.push('LOCATION:'+text(value.location));if(value.url)lines.push('URL:'+value.url);
  lines.push('STATUS:'+(value.status==='cancelled'?'CANCELLED':event?'CONFIRMED':value.status==='done'?'COMPLETED':'NEEDS-ACTION'));
  if(value.reminderMinutes!==null&&value.status==='open'){
   const at=reminderInstant(value,times.start);
   lines.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+text(value.title),value.allDay?'TRIGGER;VALUE=DATE-TIME:'+stamp(at):'TRIGGER:-PT'+value.reminderMinutes+'M','END:VALARM');
  }
  lines.push('END:'+kind);
 };
 component(v);
 const tooLarge=()=>scheduleInvalid('Fristenserien über 1 MiB bitte aufteilen.');
 let bytes=0;
 for(const [day,value] of series?.overrides??Object.entries(e.exceptions)){
  if(!value)continue;
  const before=lines.length;
  component(value,day);
  if(series){
   bytes+=utf8.encode(lines.slice(before).join('\r\n')).length;
   if(bytes>1024*1024)throw tooLarge();
  }
 }
 lines.push('END:VCALENDAR');
 const output=lines.map(fold).join('\r\n')+'\r\n';
 if(series&&utf8.encode(output).length>1024*1024)throw tooLarge();
 return output;
}
