import {scheduleInvalid,type ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {validateScheduleTimes} from '@betreuungsbuero/domain/scheduling-recurrence';
import {zoned} from '@betreuungsbuero/domain/scheduling-time';

const stamp=(time:string)=>time.replace(/[-:]/g,'').replace('.000','');
// Only a new, directly representable master is created. A Google master ETag
// cannot establish that its detached instances are safe to edit or delete.
export function googleSeries(entry:ScheduleEntry){
 const v=entry.value,r=v.recurrence;
 if(!r)return undefined;
 if(Object.keys(entry.exceptions).length||entry.externalUid||entry.remoteId&&entry.remoteId!==entry.id.replaceAll('-',''))
  throw scheduleInvalid('Für übernommene Google-Serien und einzelne Ausnahmen ist ein eigener Vergleich erforderlich.');
 if(!v.allDay&&(v.disambiguation==='later'||v.startDate!==v.endDate))
  throw scheduleInvalid('Mehrtagestermine mit Uhrzeit und die spätere doppelte Ortszeit erfordern bei Google einen eigenen Vergleich.');
 validateScheduleTimes(v);
 let rule='RRULE:FREQ='+r.freq.toUpperCase()+';INTERVAL='+r.interval;
 if(r.count)rule+=';COUNT='+r.count;
 if(r.until)rule+=';UNTIL='+stamp(v.allDay?r.until:zoned(r.until,'23:59',v.timeZone,'later'));
 return [rule];
}
export function sameSeries(raw:unknown,expected?:string[]){
 if(!expected)return raw===undefined||Array.isArray(raw)&&raw.length===0;
 if(!Array.isArray(raw)||raw.length!==1||typeof raw[0]!=='string'||!raw[0].startsWith('RRULE:'))return false;
 // Google may reorder the properties and drop the default interval.
 const normal=(r:string)=>r.slice(6).split(';').filter(p=>p!=='INTERVAL=1').sort().join(';');
 return new Set(raw[0].slice(6).split(';').map(p=>p.split('=')[0])).size===raw[0].slice(6).split(';').length
  &&normal(raw[0])===normal(expected[0]);
}
