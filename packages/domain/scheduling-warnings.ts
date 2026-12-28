import {scheduleInvalid,type ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
import {dayAdd,zoned,LocalTimeError} from './scheduling-time.ts';
import {holiday} from './scheduling-holidays.ts';

export function warningTimes(value:ScheduleValue,report?:(error:LocalTimeError)=>void):string[]{
 const plan=value.warnings;
 if(!plan||value.status!=='open'||value.kind!=='deadline')return [];
 const holidays=new Set(plan.holidays);
 const working=(day:string)=>plan.workingDays.includes(new Date(day+'T00:00:00Z').getUTCDay()||7)&&!holidays.has(day)&&!holiday(day,plan.region);
 const days=new Set<string>();
 for(const lead of plan.days){
  let day=dayAdd(value.endDate,-lead);
  days.add(day);
  if(!lead||working(day))continue;
  for(let n=0;!working(day);n++){
   if(n>=31)throw scheduleInvalid('Für die Zusatzwarnung wurde innerhalb von 31 Tagen kein Büroarbeitstag gefunden.');
   day=dayAdd(day,-1);
  }
  days.add(day);
 }
 const result:string[]=[];
 for(const day of [...days].sort()){
  try{result.push(zoned(day,plan.time,value.timeZone,value.disambiguation));}
  catch(error){if(!report||!(error instanceof LocalTimeError))throw error;report(error);}
 }
 return result;
}
