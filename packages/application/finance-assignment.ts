import {Fault} from '@betreuungsbuero/contracts';
import {parseFinance,financeTarget,financeInvalid} from '@betreuungsbuero/contracts/finance';
import {providerAccounts,type BankAssignment,type ProviderAccount} from '@betreuungsbuero/contracts/finance-bank';
import {actorId,resourceId} from './access.ts';
import type {FinanceRepository,BankProvider} from './finance-ports.ts';
export type AssignmentCommand={caseId:string;mutationId:string;expectedRevision:number;entry:string;providerAccountKey:string;reason:string};
export function financeAssignments(repo:FinanceRepository,provider:BankProvider|undefined){
  async function candidates(actor:string|null,id:string,expected:number){
    const who=actorId(actor),caseId=resourceId(id),before=await repo.bankAssignments(who,caseId);
    if(!Number.isSafeInteger(expected)||before.revision!==expected)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert.');
    if(!provider?.listAccounts)throw new Fault(503,'FINANCE_UNAVAILABLE','Die Kontenabfrage ist noch nicht eingerichtet.');
    const result=await repo.bankAssignments(who,caseId,providerAccounts(await provider.listAccounts()));
    if(result.revision!==expected)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde während der Kontenabfrage geändert.');
    return result;
  }
  return {assignments:candidates,async assign(actor:string|null,c:AssignmentCommand){
    if(!c||Object.keys(c).sort().join(',')!=='caseId,entry,expectedRevision,mutationId,providerAccountKey,reason'||typeof c.providerAccountKey!=='string'||!financeTarget(c.entry))throw financeInvalid();
    const who=actorId(actor),command=parseFinance({caseId:c.caseId,mutationId:c.mutationId,expectedRevision:c.expectedRevision,section:'accounts',parent:'',entry:c.entry,action:'change',changes:{providerKey:c.providerAccountKey},reason:c.reason});
    await repo.bankAssignments(who,command.caseId);
    try{await repo.receipt(who,command.caseId,command.mutationId);return await repo.change(who,command);}catch(e){if(!(e instanceof Fault)||e.status!==404)throw e;}
    const preview=await candidates(who,command.caseId,command.expectedRevision),item=preview.items.find(r=>r.entry===c.entry);
    if(!item||item.status!=='matched'||item.providerAccountKey!==c.providerAccountKey)throw new Fault(409,'KEY_REUSED','Die Kontozuordnung ist nicht mehr eindeutig. Bitte erneut prüfen.');
    return repo.change(who,command);
  }};
}
