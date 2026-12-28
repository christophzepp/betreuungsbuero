import {scheduleInvalid,type ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
import {validDay,validInstant} from '@betreuungsbuero/contracts/values';
import {Fault} from '@betreuungsbuero/contracts/errors';

const dayMs=86400000,formatters=new Map<string,Intl.DateTimeFormat>();
export function dayAdd(day:string,n:number){
 if(!validDay(day)||!Number.isSafeInteger(n))throw scheduleInvalid('Kalendertag prüfen.');
 const d=new Date(day+'T00:00:00Z');
 d.setUTCDate(d.getUTCDate()+n);
 if(!Number.isFinite(d.getTime())||d.getUTCFullYear()<1||d.getUTCFullYear()>9999)throw scheduleInvalid('Das Datum liegt außerhalb des Kalenders.');
 return d.toISOString().slice(0,10);
}
export function daysBetween(a:string,b:string){return (Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/dayMs;}
export class LocalTimeError extends Fault{
 constructor(readonly reason:'gap'|'fold',day:string,time:string){
  const message=reason==='gap'?'Diese Ortszeit existiert wegen der Zeitumstellung nicht.':'Diese Ortszeit kommt zweimal vor. Frühere oder spätere Uhrzeit ausdrücklich wählen.';
  super(422,'INVALID_INPUT',day+' '+time+' · '+message);
 }
}
function local(n:number,zone:string){
 let fmt=formatters.get(zone);
 if(!fmt){
  try{fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});}
  catch{throw scheduleInvalid('IANA-Zeitzone prüfen.');}
  if(formatters.size>100)formatters.clear();
  formatters.set(zone,fmt);
 }
 const p=Object.fromEntries(fmt.formatToParts(n).map(x=>[x.type,x.value]));
 return `${p.year.padStart(4,'0')}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}
function checkedInstant(n:number){
 const result=new Date(n).toISOString();
 if(!validInstant(result))throw scheduleInvalid('Der Zeitpunkt liegt außerhalb des Kalenders.');
 return result;
}
// Cache offsets only. Validate each candidate against the actual IANA local time.
// Using the same UTC grid for start/end and adjacent dates avoids repeated Intl work.
const samples=new Map<string,number>();
function offsetAt(n:number,zone:string){
 const key=zone+'|'+n;
 let offset=samples.get(key);
 if(offset===undefined){
  offset=Date.parse(local(n,zone)+'Z')-n;
  if(samples.size>=32768)samples.clear();
  samples.set(key,offset);
 }
 return offset;
}
export function zoned(day:string,time:string,zone:string,choice:ScheduleValue['disambiguation']='reject'){
 if(!validDay(day)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!zone)throw scheduleInvalid('Datum, Uhrzeit und Zeitzone angeben.');
 const wanted=day+'T'+time+':00',base=Date.parse(wanted+'Z'),offsets=new Set<number>();
 const step=21600000,anchor=Math.floor(base/step)*step;
 for(let i=-6;i<=7;i++)offsets.add(offsetAt(anchor+i*step,zone));
 const matches=[...offsets].filter(o=>Number.isFinite(o)&&Math.abs(o)<=dayMs).map(offset=>base-offset)
  .filter(n=>local(n,zone)===wanted).sort((a,b)=>a-b);
 if(!matches.length)throw new LocalTimeError('gap',day,time);
 if(matches.length>1&&choice==='reject')throw new LocalTimeError('fold',day,time);
 return checkedInstant(choice==='later'?matches.at(-1)!:matches[0]);
}
export function deadlineInstant(v:ScheduleValue){
 return (v.kind==='deadline'||v.kind==='followup')&&v.endTime?zoned(v.endDate,v.endTime,v.timeZone,v.disambiguation):'';
}
export function deadlineElapsed(v:ScheduleValue,today:string,now:string){
 if(!v.endDate||v.kind!=='deadline')return false;
 return v.endDate<today||v.endDate===today&&!!v.endTime&&deadlineInstant(v)<now;
}
export function scheduleInstants(v:ScheduleValue){
 // Keep agenda keys and inclusive ranges civil even when the due instant is on a different UTC day.
 if((v.kind==='deadline'||v.kind==='followup')&&v.endTime)return {start:v.startDate||v.endDate,end:v.endDate,dueAt:deadlineInstant(v)};
 if(v.allDay)return {start:v.startDate||v.endDate,end:v.endDate||v.startDate};
 const start=zoned(v.startDate,v.startTime,v.timeZone,v.disambiguation),end=zoned(v.endDate,v.endTime,v.timeZone,v.disambiguation);
 if(start>=end)throw scheduleInvalid('Das Ende muss nach dem Beginn liegen.');
 return {start,end};
}
export function reminderInstant(v:ScheduleValue,timedStart?:string){
 if(v.reminderMinutes===null||v.status!=='open')return '';
 const day=v.startDate||v.endDate;
 // Only an exact multiple of 24 h on a civil date denotes a calendar-day lead.
 // Explicit 1,380/1,500-minute historical offsets and timed events remain elapsed minutes.
 if(v.allDay&&v.reminderMinutes%1440===0)
  return zoned(dayAdd(day,-v.reminderMinutes/1440),v.reminderTime,v.timeZone,v.disambiguation);
 const start=v.allDay?zoned(day,v.reminderTime,v.timeZone,v.disambiguation):timedStart??scheduleInstants(v).start;
 return checkedInstant(Date.parse(start)-v.reminderMinutes*60000);
}

// A move preserves the selected occurrence's actual duration, including a previous move.
// A single fold choice must represent both endpoints exactly.
export function moveOccurrence(v:ScheduleValue,day:string):ScheduleValue{
 if(!validDay(day))throw scheduleInvalid('Gültigen Verschiebungstag angeben.');
 const {start,end}=scheduleInstants(v);
 if(v.allDay){
  const moved={...v,startDate:v.startDate?day:'',endDate:v.endDate?dayAdd(day,daysBetween(start,end)):'',recurrence:null};
  deadlineInstant(moved);
  return moved;
 }
 const next=zoned(day,v.startTime,v.timeZone,v.disambiguation);
 const finish=checkedInstant(Date.parse(next)+(Date.parse(end)-Date.parse(start)));
 const civil=local(Date.parse(finish),v.timeZone);
 const moved={...v,startDate:day,endDate:civil.slice(0,10),endTime:civil.slice(11,16),recurrence:null};
 if(moved.endDate<day||scheduleInstants(moved).end!==finish)
  throw scheduleInvalid('Die Dauer lässt sich mit dieser Zeitwahl nicht eindeutig verschieben. Endzeit prüfen.');
 return moved;
}

type Slot=Pick<ScheduleValue,'startDate'|'startTime'|'endDate'|'endTime'|'timeZone'|'disambiguation'>;
export function validateBlockSlot(slot:Slot){
 const {startDate,startTime,endDate,endTime,timeZone,disambiguation}=slot;
 if(typeof timeZone!=='string'||!timeZone||timeZone.length>2000||typeof startTime!=='string'||typeof endTime!=='string'||
  !['reject','earlier','later'].includes(disambiguation))throw scheduleInvalid('Zeitzone und Uhrzeiten des Zeitblocks prüfen.');
 const start=zoned(startDate,startTime,timeZone,disambiguation),end=zoned(endDate,endTime,timeZone,disambiguation);
 const elapsed=(Date.parse(end)-Date.parse(start))/60000;
 const civil=(Date.parse(endDate+'T'+endTime+':00Z')-Date.parse(startDate+'T'+startTime+':00Z'))/60000;
 if(elapsed!==civil||elapsed<1||elapsed>1440)throw scheduleInvalid('Zeitblock auf höchstens einen Tag ohne Zeitumstellung begrenzen.');
}
export function blockSlot(startDate:string,startTime:string,duration:number,timeZone:string,disambiguation:Slot['disambiguation']){
 if(!validDay(startDate)||!Number.isInteger(duration)||duration<1||duration>1440||!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime))
  throw scheduleInvalid('Beginn und Dauer des Zeitblocks prüfen.');
 const end=new Date(Date.parse(startDate+'T'+startTime+':00Z')+duration*60000).toISOString();
 const slot={startDate,startTime,endDate:end.slice(0,10),endTime:end.slice(11,16),timeZone,disambiguation};
 validateBlockSlot(slot);
 return slot;
}
