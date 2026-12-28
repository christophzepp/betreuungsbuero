import type {ScheduleReviewRepository} from './scheduling-types.ts';
export type {ScheduleReviewRepository} from './scheduling-types.ts';
import {Fault} from '@betreuungsbuero/contracts';import {scheduleId} from '@betreuungsbuero/contracts/scheduling';import {reviewRevision,scheduleRemote,scheduleReviewChoice,type ScheduleRemote,type ScheduleReview,type ScheduleReviewChoice} from '@betreuungsbuero/contracts/scheduling-review';import {scheduleInstants,reminderInstant} from '@betreuungsbuero/domain/scheduling-time';import type {ScheduleReceipt} from '@betreuungsbuero/contracts/scheduling';import {actorId} from './access.ts';import type {ScheduleRepository,ScheduleProvider} from './scheduling-types.ts';
export function schedulingReviews(repo:ScheduleRepository,provider?:ScheduleProvider){
 const repository=()=>{if(!repo.providerReviews)throw new Fault(503,'SCHEDULING_UNAVAILABLE','Anbietervergleich ist nicht eingerichtet.');return repo.providerReviews;};
 return {
  providerReviewRead(actor:string|null,id:string){return repository().read(actorId(actor),scheduleId(id));},
  async providerReview(actor:string|null,itemId:string,revision:number,id:string){const who=actorId(actor),rid=scheduleId(itemId),qid=scheduleId(id),expected=reviewRevision(revision),reviews=repository();
   try{const prior=await reviews.read(who,qid);if(prior.itemId!==rid||prior.revision!==expected)throw new Fault(409,'SCHEDULING_CONFLICT','Vergleichskennung wurde anders verwendet.');return prior;}catch(e){if(!(e instanceof Fault)||e.status!==404)throw e;}
   if(!provider?.review)throw new Fault(503,'SCHEDULING_UNAVAILABLE','Dieser Anbieter unterstützt hier noch keinen vollständigen Wertevergleich.');const target=await repo.target(who,rid);if(!target.source.enabled||!target.source.writable||target.entry.deleted||target.entry.timeBlock)throw new Fault(409,'SCHEDULING_CONFLICT','Für diese Quelle oder den gelöschten Eintrag ist kein Vergleich möglich.');provider.prepare?.(target.source,target.entry);
   const remote=scheduleRemote(await provider.review(target.source,target.entry));scheduleInstants(remote.value);reminderInstant(remote.value);return reviews.store(who,rid,expected,qid,remote);
  },
  providerReviewChoose(actor:string|null,raw:unknown){return repository().choose(actorId(actor),scheduleReviewChoice(raw));},
 };
}
