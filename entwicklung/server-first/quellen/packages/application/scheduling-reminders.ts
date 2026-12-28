import type {ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {scheduleId} from '@betreuungsbuero/contracts/scheduling';
import {occurrences,deadlineAttention,type Occurrence} from '@betreuungsbuero/domain/scheduling-recurrence';
import {zoned,LocalTimeError} from '@betreuungsbuero/domain/scheduling-time';
import type {ScheduleRepository} from './scheduling.ts';
export type ReminderDelivery={id:string;actor:string;route:string;itemId:string;day:string;remindAt:string;critical?:boolean};
export interface ReminderQueue {
 stage(actor:string,route:string,entry:ScheduleEntry,occurrence:Occurrence):Promise<void>;
 pending(actor:string,route:string):Promise<string[]>;
 backlog(actor:string,route:string):Promise<number>;
 claim(id:string,token:string):Promise<ReminderDelivery|null>;
 finish(id:string,token:string,accepted:boolean):Promise<void>;
 checkpoint(actor:string,route:string,at:string):Promise<string|null>;
}
export type ReminderSender=(delivery:ReminderDelivery)=>Promise<'accepted'>;
export type ReminderSubscription={actor:string;route:string;catchupHours:number};
const day=(ms:number)=>new Date(ms).toISOString().slice(0,10);
// Reminders use a separate delivery receipt. SMTP acceptance never acknowledges the task.
export function schedulingReminders(repo:ScheduleRepository,queue:ReminderQueue,send:ReminderSender){return {
 async once(subscription:ReminderSubscription,now=new Date()){
  const {actor,route,catchupHours}=subscription;
  if(typeof actor!=='string'||!actor||actor.length>200||typeof route!=='string'||!/^[a-f0-9]{64}$/.test(route)||!Number.isInteger(catchupHours)||catchupHours<1||catchupHours>8760||!Number.isFinite(now.getTime()))throw Error('REMINDER_CONFIG');
  const time=now.getTime(),from=time-catchupHours*3600000,fromDay=day(from-2*86400000),today=day(time);
  let after='',revision:number|undefined,staged=0,pages=0,timeIssues=0;
  do{
   if(++pages>1000)throw Error('REMINDER_SCAN_LIMIT');
   const page=await repo.read(actor,{from:today,through:today,caseId:'',kind:'',after});
   if(revision===undefined)revision=page.revision;if(revision!==page.revision)throw Error('REMINDER_SCAN_CHANGED');
   const enabled=new Set(page.sources.filter(s=>s.enabled&&s.selected).map(s=>s.id));
   for(const entry of page.entries){
    if(entry.deleted||!enabled.has(entry.sourceId)||!entry.value.warnings&&entry.value.reminderMinutes===null&&Object.values(entry.exceptions).every(v=>!v||!v.warnings&&v.reminderMinutes===null))continue;
    const maxLead=[entry.value,...Object.values(entry.exceptions)].reduce((max,v)=>
     Math.max(max, v?.warnings?Math.max(...v.warnings.days)+31:Math.ceil((v?.reminderMinutes??0)/1440)),0);
    const horizon=day(time+(maxLead+2)*86400000);
    // Keep an open critical deadline visible every civil day, even after an
    // earlier warning was acknowledged. No burst of missed daily notices.
    if(entry.value.kind==='deadline'&&[entry.value,...Object.values(entry.exceptions)].some(v=>v?.warnings?.critical&&v.warnings.recipients==='assigned')){
     const zone=entry.value.timeZone;
     const localToday=new Intl.DateTimeFormat('en-CA',{timeZone:zone}).format(now);
     for(const occurrence of deadlineAttention(entry,localToday,()=>{})){
      const {value}=occurrence,plan=value.warnings;
      if(!plan?.critical||plan.recipients!=='assigned'||value.endDate>=localToday)continue;
      let reminder:string;
      try{reminder=zoned(localToday,plan.time,zone,value.disambiguation);}
      catch(error){if(!(error instanceof LocalTimeError))throw error;timeIssues++;continue;}
      const at=Date.parse(reminder);
      if(at>time||at<from)continue;
      if(++staged>10000)throw Error('REMINDER_SCAN_LIMIT');
      await queue.stage(actor,route,entry,{...occurrence,reminder});
     }
    }
    for(const occurrence of occurrences(entry,fromDay,horizon,()=>{timeIssues++;})){
     for(const reminder of occurrence.warnings??[occurrence.reminder]){
      const at=Date.parse(reminder);
      if(!Number.isFinite(at)||at<from||at>time)continue;
      if(++staged>10000)throw Error('REMINDER_SCAN_LIMIT');
      await queue.stage(actor,route,entry,{...occurrence,reminder});
     }
    }
   }
   if(page.next&&page.next<=after)throw Error('REMINDER_SCAN_CURSOR');after=page.next??'';
  }while(after);
  const final=await repo.read(actor,{from:today,through:today,caseId:'',kind:'',after:''});if(final.revision!==revision)throw Error('REMINDER_SCAN_CHANGED');
  // A partial scan must not claim a successful checkpoint. Unaffected reminders
  // can still be delivered and remain idempotent on a later complete scan.
  const previous=timeIssues?null:await queue.checkpoint(actor,route,now.toISOString());let accepted=0,unconfirmed=0;
  for(const id of await queue.pending(actor,route)){
   const token=crypto.randomUUID(),delivery=await queue.claim(scheduleId(id),token);if(!delivery)continue;
   let result=false;try{result=await send(delivery)==='accepted';}catch{/* A lost SMTP reply stays pending with the same Message-ID. */}
   await queue.finish(id,token,result);if(result)accepted++;else unconfirmed++;
  }
  return {staged,accepted,unconfirmed,timeIssues,backlog:await queue.backlog(actor,route),missedWindow:previous!==null&&Date.parse(previous)<from,firstScan:!timeIssues&&previous===null,catchupHours};
 }
};}
