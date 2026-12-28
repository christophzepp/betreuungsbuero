import {schedulingWorkbookOutput} from './scheduling-workbook.ts';import type {SchedulingWorkbook} from '@betreuungsbuero/contracts/scheduling-workbook';
import {schedulingReviews} from './scheduling-review.ts';
import type {ScheduleRemote} from '@betreuungsbuero/contracts/scheduling-review';
import {Fault} from '@betreuungsbuero/contracts';
import {scheduleCommand,scheduleQuery,scheduleId,type ScheduleCommand,type ScheduleEntry,type ScheduleSource,type ScheduleReceipt,type ScheduleQuery} from '@betreuungsbuero/contracts/scheduling';
import {moveOccurrence,validateBlockSlot,blockSlot} from '@betreuungsbuero/domain/scheduling-time';
import {selectedOccurrences,validException,occurrenceValue,validateScheduleTimes,type TimeIssue} from '@betreuungsbuero/domain/scheduling-recurrence';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';
import {actorId} from './access.ts';
import {schedulingAttention} from './scheduling-attention.ts';
export type {SchedulePage,ScheduleRepository,ProviderResult,ScheduleProvider} from './scheduling-types.ts';
import type {ScheduleRepository,ScheduleProvider,ProviderResult} from './scheduling-types.ts';
export function scheduling(repo:ScheduleRepository,provider?:ScheduleProvider,workbook?:(m:SchedulingWorkbook)=>Promise<Uint8Array>){return {...schedulingReviews(repo,provider),blockSlot,
 attention:(actor:string|null,today:string,caseId='',office=false,offset=0)=>schedulingAttention(repo,actorId(actor),today,caseId,office,offset),
 async caseLabels(actor:string|null,entries:ScheduleEntry[]){
  const who=actorId(actor),ids=[...new Set(entries.filter(e=>!e.deleted&&e.value.caseId).map(e=>e.value.caseId))];
  return repo.caseLabels?.(who,ids)??new Map<string,string>();
 },
 originalWorkbook:(actor:string|null,includeFieldHistory=false,includeRemoved=false,includeSourceHistory=false,includeReminders=false,includePersonal=false)=>{const who=actorId(actor);if(!workbook)throw new Fault(503,'SCHEDULING_UNAVAILABLE','Arbeitsmappenausgabe ist nicht eingerichtet.');return schedulingWorkbookOutput(repo,who,workbook,includeFieldHistory,includeRemoved,includeSourceHistory,includeReminders,includePersonal);},
 async ical(actor:string|null,id:string){return scheduleIcal(await repo.entry(actorId(actor),scheduleId(id)));},
 async exceptionValue(actor:string|null,id:string,day:string,mode:string,moveDate:string){
  const e=await repo.entry(actorId(actor),scheduleId(id));
  if(!['cancel','done','move'].includes(mode))throw new Fault(422,'INVALID_INPUT','Serienaktion prüfen.');
  if(mode==='cancel')return null;
  // The key stays on the original occurrence even after a move. Completing it only changes status.
  const previous=e.exceptions[day];
  if(mode==='done'&&previous)return {...previous,status:'done' as const};
  const v=previous??occurrenceValue(e.value,day);
  return mode==='move'?moveOccurrence(v,moveDate):{...v,status:'done' as const};
 },
 async read(actor:string|null,query:unknown){
  const q=scheduleQuery(query),page=await repo.read(actorId(actor),q),timeIssues:TimeIssue[]=[];
  const occurrences=selectedOccurrences(page.entries.filter(e=>!e.deleted),q,item=>timeIssues.push(item));
  return {...page,occurrences,timeIssues};
 },
 history:(actor:string|null,id:string)=>repo.history(actorId(actor),scheduleId(id)),
 entry:(actor:string|null,id:string)=>repo.entry(actorId(actor),scheduleId(id)),
 receipt:(actor:string|null,id:string)=>repo.receipt(actorId(actor),scheduleId(id)),
 async change(actor:string|null,value:unknown){const who=actorId(actor),c=scheduleCommand(value);
  try{await repo.receipt(who,c.mutationId);return publicScheduleReceipt(await repo.change(who,c));}catch(e){if(!(e instanceof Fault)||e.status!==404)throw e;}
  if(c.slot)validateBlockSlot(c.slot);
  if(c.value)validateScheduleTimes(c.value);
  if(c.action==='exception')validException(await repo.entry(who,c.id),c.day!,c.exception!);
  if(c.action==='ack'||c.action==='ackWarning'){const e=await repo.entry(who,c.id),day=e.exceptions[c.day!]?.startDate||c.day!;if(e.deleted||!selectedOccurrences([e],{from:day,through:day,caseId:'',kind:'',after:''}).some(o=>o.day===c.day&&(c.action==='ackWarning'?o.warnings?.includes(c.at!):o.reminder)))throw new Fault(422,'INVALID_INPUT','Keine Erinnerung für dieses Vorkommen.');}
  if(!['dispatch','reconcile'].includes(c.action))return repo.change(who,c);
  if(!provider)throw new Fault(503,'SCHEDULING_UNAVAILABLE','Der Kalender-/Aufgabenanbieter ist nicht eingerichtet.');
  if(c.action==='reconcile'&&!provider.reconcile)throw new Fault(503,'SCHEDULING_UNAVAILABLE','Anbieterprüfung ist nicht eingerichtet.');
  const target=await repo.target(who,c.id);if(target.entry.syncState!=='synced')provider.prepare?.(target.source,target.entry);
  const token=crypto.randomUUID(),receipt=await repo.change(who,c,token);if(receipt.claimToken===token){const claim=await repo.claim(who,c.id,token);if(claim){
   let result:ProviderResult|null;
   try{result=c.action==='reconcile'?await provider.reconcile!(claim.source,claim.entry):await provider.write(claim.source,claim.entry);}catch{return publicScheduleReceipt(receipt);}
   if(result&&typeof result.remoteId==='string'&&typeof result.etag==='string'&&result.remoteId.length<=2000&&result.etag.length<=2000&&(result.retry===true||result.conflict===true||result.remoteId&&result.etag))await repo.finish(c.id,token,result);
  }}return publicScheduleReceipt(receipt);
 },
};}
export function publicScheduleReceipt(receipt:ScheduleReceipt&{claimToken?:string}){const {claimToken:_,...safe}=receipt;return safe;}
export type Scheduling=ReturnType<typeof scheduling>;
