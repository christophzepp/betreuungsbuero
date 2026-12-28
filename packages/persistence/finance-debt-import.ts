import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {DebtImportCommand,DebtSources} from '@betreuungsbuero/contracts/finance-import';
import {financeInvalid,type FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {collection,index,cents,decimal,debtMirrors,at} from '@betreuungsbuero/domain/finance-ledger';
import {financeState} from './finance-read.ts';
import {commitMutation} from './mutation.ts';
export async function debtSources(pool:Pool,actor:string,id:string):Promise<DebtSources>{
  const state=await financeState(pool,actor,id);if(!state.can_write)throw new Fault(403,'WRITE_FORBIDDEN','Schuldenübernahme ist nicht erlaubt.');
  const choices=(section:string)=>{
    const rows=collection(state.data,section);if(rows.length>500)throw new Fault(422,'REPORT_LIMIT','Zu viele Vermögenspositionen für diese Übernahme.');
    return rows.flatMap((v,i)=>v.source?[]:[{entry:String(i),label:[v.details,v.institution,v.amount].filter(v=>typeof v==='string'||typeof v==='number').join(' · ').slice(0,240)||`Position ${i+1}`}]);
  };
  return {revision:state.revision,begin:choices('debts-begin'),end:choices('debts-end')};
}
export function importDebt(pool:Pool,actor:string,c:DebtImportCommand):Promise<FinanceReceipt>{
  return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'finance.debt-import.v1',payload:[c]},async db=>{
    const state=await financeState(db,actor,c.caseId);if(state.revision!==c.expectedRevision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert.');
    const source=(section:string,target:string)=>{if(!target)return null;const list=collection(state.data,section),v=list[index(list,target)];if(v.source||(v.currency??v.waehrung??'EUR')!=='EUR'||cents(v.amount)===null||cents(v.amount)!<0n)throw financeInvalid('Die ausgewählte Altposition ist unklar oder bereits zugeordnet.');return v;};
    const begin=source('debts-begin',c.begin),end=source('debts-end',c.end),principal=cents((begin??end)!.amount)!,rest=cents((end??begin)!.amount)!;
    if(rest>principal)throw financeInvalid('Die Restschuld übersteigt die Anfangsforderung. Die beiden Positionen bitte zuerst fachlich prüfen.');
    const identity=randomUUID(),changes={glaeubiger:c.creditor,hauptforderung:decimal(principal),basisGezahlt:decimal(principal-rest),status:rest===0n?'erledigt':'offen',erfasstAm:c.day},debt={...changes,id:identity,__sfCareIdentity:identity};
    const copy=structuredClone(state.data);debtMirrors(copy,debt,false);
    const mirrors=Object.fromEntries([['cash',['handkasse']],['expenses',['livelihood','expenses']],['debtsBegin',['assets','debtsBegin']],['debtsEnd',['assets','debtsEnd']]].map(([key,path])=>[key,(at(copy,path as string[]) as Record<string,unknown>[]).filter(v=>v.source==='schuldenregulierung'&&v.sourceId===identity)]));
    const row=(await db.query('SELECT * FROM public.poc_finance_import_debt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[actor,c.caseId,c.expectedRevision,c.begin,c.end,changes,identity,c.mutationId,c.reason,mirrors])).rows[0];
    if(!row)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert.');
    return {receipt:{caseId:c.caseId,mutationId:c.mutationId,revision:row.revision,status:'committed',committedAt:new Date().toISOString(),operation:'finance.debt-import.v1',section:'debts',entry:row.entry},eventType:'case.finance.debt-imported',event:{caseId:c.caseId,revision:row.revision,section:'debts',entry:row.entry}};
  });
}
