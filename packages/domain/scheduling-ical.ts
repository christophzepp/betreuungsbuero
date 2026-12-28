import {timezoneComponent} from './scheduling-timezone.ts';
import type {ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {scheduleInvalid} from '@betreuungsbuero/contracts/scheduling';
import {scheduleInstants,dayAdd,zoned,reminderInstant} from './scheduling-time.ts';
const text=(v:string)=>v.replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
const stamp=(v:string)=>v.replace(/[-:]/g,'').replace('.000','');
function fold(line:string){let part='',bytes=0;const parts:string[]=[];for(const ch of line){const n=new TextEncoder().encode(ch).length;if(bytes+n>75){parts.push(part);part=' ';bytes=1;}part+=ch;bytes+=n;}parts.push(part);return parts.join('\r\n');}
// CalDAV writes use a timezone component so recurrence keeps civil time through DST.
export function scheduleIcal(e:ScheduleEntry){
 const v=e.value,r=v.recurrence;
 if(r&&v.allDay&&v.reminderMinutes!==null&&v.status==='open')throw scheduleInvalid('Ganztägige externe Serien mit minutengenauer Erinnerung benötigen eine ausdrücklich getaktete Uhrzeit; die lokale Erinnerung bleibt erhalten.');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Betreuungsbuero//Scheduling 0.8//DE','CALSCALE:GREGORIAN'];
 if(!v.allDay&&r)lines.push(...timezoneComponent(v));
 const component=(value:typeof v,recurrenceId?:string)=>{
  const event=value.kind==='event',kind=event?'VEVENT':'VTODO',times=scheduleInstants(value);lines.push('BEGIN:'+kind,'UID:'+text(e.externalUid||e.id+'@betreuungsbuero'),'DTSTAMP:20000101T000000Z','SUMMARY:'+text(value.title),'DESCRIPTION:'+text(value.description),'CLASS:'+(value.visibility==='private'?'PRIVATE':'PUBLIC'));
  if(value.allDay){if(value.startDate)lines.push('DTSTART;VALUE=DATE:'+stamp(value.startDate));if(value.endDate)lines.push((event?'DTEND':'DUE')+';VALUE=DATE:'+stamp(event?dayAdd(value.endDate,1):value.endDate));}
  else if(r)lines.push('DTSTART;TZID='+v.timeZone+':'+stamp(value.startDate+'T'+value.startTime+':00'),'DTEND;TZID='+v.timeZone+':'+stamp(value.endDate+'T'+value.endTime+':00'));
  else lines.push('DTSTART:'+stamp(times.start),'DTEND:'+stamp(times.end));
  if(recurrenceId)lines.push(value.allDay?'RECURRENCE-ID;VALUE=DATE:'+stamp(recurrenceId):'RECURRENCE-ID;TZID='+v.timeZone+':'+stamp(recurrenceId+'T'+v.startTime+':00'));
  else if(r){lines.push('RRULE:FREQ='+r.freq.toUpperCase()+';INTERVAL='+r.interval+(r.count?';COUNT='+r.count:r.until?';UNTIL='+stamp(v.allDay?r.until:zoned(r.until,'23:59',v.timeZone,'later')):''));for(const [day,exception] of Object.entries(e.exceptions))if(exception===null)lines.push(v.allDay?'EXDATE;VALUE=DATE:'+stamp(day):'EXDATE;TZID='+v.timeZone+':'+stamp(day+'T'+v.startTime+':00'));}
  if(value.location)lines.push('LOCATION:'+text(value.location));if(value.url)lines.push('URL:'+value.url);
  lines.push('STATUS:'+(value.status==='cancelled'?'CANCELLED':event?'CONFIRMED':value.status==='done'?'COMPLETED':'NEEDS-ACTION'));
  if(value.reminderMinutes!==null&&value.status==='open'){
   const at=reminderInstant(value,times.start);
   lines.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+text(value.title),value.allDay?'TRIGGER;VALUE=DATE-TIME:'+stamp(at):'TRIGGER:-PT'+value.reminderMinutes+'M','END:VALARM');
  }
  lines.push('END:'+kind);
 };
 component(v);for(const [day,value] of Object.entries(e.exceptions))if(value)component(value,day);lines.push('END:VCALENDAR');return lines.map(fold).join('\r\n')+'\r\n';
}
