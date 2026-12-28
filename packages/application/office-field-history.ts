import {Fault} from '@betreuungsbuero/contracts';
import {officeInvalid,type OfficeKind} from '@betreuungsbuero/contracts/office';
import {officeHistoryValue,type OfficeFieldHistoryEntry} from '@betreuungsbuero/contracts/office-field-history';
import type {OfficeHistoryBudget} from './office-workbook-history.ts';
type Reader={fieldHistory?(actor:string,id:string,before?:number):Promise<OfficeFieldHistoryEntry[]>};
export async function officeWorkbookFieldHistory(repo:Reader,actor:string,id:string,kind:OfficeKind,revision:number,budget:OfficeHistoryBudget){
 if(!repo.fieldHistory)throw new Fault(503,'FINANCE_UNAVAILABLE','Bürofeldverlauf ist nicht eingerichtet.');
 const rows:OfficeFieldHistoryEntry[]=[];let before=0;
 for(;;){const page=await repo.fieldHistory(actor,id,before);if(!Array.isArray(page)||page.length>500)throw new Fault(412,'REVISION_CONFLICT','Der Bürofeldverlauf lässt sich nicht vollständig lesen.');if(!page.length)return rows;
  for(const e of page){if(!Number.isSafeInteger(e.revision)||e.revision<1||e.revision>revision||before&&e.revision>=before||['actor','action','at','owner','state','number','total'].some(k=>typeof e[k as keyof typeof e]!=='string')||typeof e.deleted!=='boolean'||e.value?.kind!==kind||!Number.isSafeInteger(e.omittedUnknownFields)||e.omittedUnknownFields<0)throw new Fault(412,'REVISION_CONFLICT','Der Bürofeldverlauf ist verändert oder uneindeutig.');
   const value=officeHistoryValue(e.value);if(value.omittedUnknownFields)throw new Fault(412,'REVISION_CONFLICT','Der Bürofeldverlauf enthält ungeprüfte Felder.');
   const row={revision:e.revision,actor:e.actor,action:e.action,at:e.at,owner:e.owner,state:e.state,deleted:e.deleted,number:e.number,total:e.total,value:value.value,omittedUnknownFields:e.omittedUnknownFields};budget.bytes+=Buffer.byteLength(JSON.stringify(row));if(rows.length>=10000||budget.bytes>4*1024*1024)throw officeInvalid('Der Bürofeldverlauf überschreitet 10.000 Ereignisse oder zusammen mit den Ereignisangaben 4 MiB. Es wird keine unvollständige Mappe ausgegeben.');rows.push(row);before=row.revision;
  }
 }
}
