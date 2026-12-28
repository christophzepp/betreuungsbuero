import {Fault} from '@betreuungsbuero/contracts';
import {officeInvalid} from '@betreuungsbuero/contracts/office';
import type {OfficeWorkbookRecord} from '@betreuungsbuero/contracts/office-workbook';
type OfficeHistoryReader={history(actor:string,id:string,before?:number):Promise<OfficeWorkbookRecord['history']>};
export type OfficeHistoryBudget={events:number;bytes:number};
export async function officeWorkbookHistory(repo:OfficeHistoryReader,actor:string,id:string,revision:number,budget:OfficeHistoryBudget){
 const result:OfficeWorkbookRecord['history']=[];let before=0;
 for(;;){const page=await repo.history(actor,id,before);if(!Array.isArray(page)||page.length>500)throw new Fault(412,'REVISION_CONFLICT','Der Büroverlauf lässt sich nicht vollständig lesen.');if(!page.length)return result;
  for(const value of page){if(!Number.isSafeInteger(value.revision)||value.revision<1||value.revision>revision||before&&value.revision>=before||typeof value.actor!=='string'||typeof value.action!=='string'||typeof value.at!=='string')throw new Fault(412,'REVISION_CONFLICT','Der Büroverlauf hat sich geändert oder lässt sich nicht eindeutig fortsetzen.');
   const row={revision:value.revision,actor:value.actor,action:value.action,at:value.at};budget.events++;budget.bytes+=Buffer.byteLength(JSON.stringify(row));if(budget.events>10000||budget.bytes>4*1024*1024)throw officeInvalid('Der Büroverlauf überschreitet 10.000 Ereignisse oder 4 MiB Daten. Es wird keine unvollständige Arbeitsmappe ausgegeben.');result.push(row);before=row.revision;
  }
 }
}
