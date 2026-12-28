import {Fault} from '@betreuungsbuero/contracts';import {scheduleInvalid} from '@betreuungsbuero/contracts/scheduling';import type {ScheduleRepository} from './scheduling-types.ts';
export type SchedulingHistoryBudget={events:number;bytes:number};
export async function schedulingWorkbookHistory(repo:Pick<ScheduleRepository,'history'>,actor:string,id:string,revision:number,budget:SchedulingHistoryBudget){
 const result:Awaited<ReturnType<ScheduleRepository['history']>>=[];let before=0;
 for(;;){const page=await repo.history(actor,id,before);if(!Array.isArray(page)||page.length>100)throw new Fault(412,'REVISION_CONFLICT','Der Organisationsverlauf lässt sich nicht vollständig lesen.');if(!page.length)break;
  for(const value of page){if(!Number.isSafeInteger(value.revision)||value.revision<1||value.revision>revision||before&&value.revision>=before||typeof value.action!=='string'||typeof value.at!=='string')throw new Fault(412,'REVISION_CONFLICT','Der Organisationsverlauf hat sich geändert oder lässt sich nicht eindeutig fortsetzen.');
   const row={revision:value.revision,action:value.action,at:value.at};budget.events++;budget.bytes+=Buffer.byteLength(JSON.stringify(row));if(budget.events>10000||budget.bytes>4*1024*1024)throw scheduleInvalid('Der Organisationsverlauf überschreitet 10.000 Ereignisse oder 4 MiB Daten. Es wird keine unvollständige Arbeitsmappe ausgegeben.');result.push(row);before=row.revision;
  }
 }
 return result;
}
