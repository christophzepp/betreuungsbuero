import {Fault} from '@betreuungsbuero/contracts';import {financeSections,financeInvalid,type FinancePage} from '@betreuungsbuero/contracts/finance';import type {FinanceWorkbook} from '@betreuungsbuero/contracts/finance-workbook';import type {Finance} from './finance.ts';
type Reader=Pick<Finance,'read'|'history'|'transactions'>;
const conflict=()=>new Fault(412,'REVISION_CONFLICT','Die Finanzangaben wurden während der Arbeitsmappenausgabe geändert. Bitte erneut ausgeben.');
export async function financeWorkbookSnapshot(s:Reader,actor:string,id:string):Promise<FinanceWorkbook>{
 const sections:FinanceWorkbook['sections']=[],transactions:FinanceWorkbook['transactions']=[];let revision:number|undefined;
 const check=(p:FinancePage)=>{revision??=p.revision;if(p.caseId!==id||p.revision!==revision)throw conflict();};
 async function section(key:string,parent=''){
  let page=await s.read(actor,id,key,parent);check(page);if(page.total>100)throw financeInvalid('Arbeitsmappe: höchstens 100 Einträge je Finanzabschnitt oder Zahlungsliste.');const records:FinanceWorkbook['sections'][number]['records']=[],cursors=new Set<string>(),total=page.total,totals=page.totals;
  for(;;){check(page);for(const item of page.items){const p=await s.read(actor,id,key,parent,item.entry);check(p);if(!p.record)throw conflict();if(records.some(r=>r.entry===p.record!.entry))throw conflict();records.push(p.record);if(records.length>100)throw financeInvalid('Finanzliste ist zu umfangreich.');}if(!page.next)break;if(cursors.has(page.next))throw conflict();cursors.add(page.next);page=await s.read(actor,id,key,parent,'',page.next);}
  if(records.length!==total)throw conflict();sections.push({id:key,parent,records,totals});return records;
 }
 for(const spec of financeSections.filter(s=>s.id!=='payments'))await section(spec.id);
 for(const debt of sections.find(p=>p.id==='debts')!.records)await section('payments',debt.entry);
 for(const account of sections.find(p=>p.id==='accounts')!.records){if(!account.values.providerKey)continue;const entry=account.entry.split('@')[0],records:FinanceWorkbook['transactions'][number]['records']=[];let after='';
  for(;;){const next=await s.transactions(actor,id,entry,after);for(const t of next){if(Buffer.compare(Buffer.from(t.id),Buffer.from(after))<=0)throw conflict();after=t.id;records.push(t);}if(records.length>5000)throw financeInvalid('Arbeitsmappe: höchstens 5.000 bestätigte Bankbuchungen je Konto.');if(next.length<100)break;}transactions.push({entry:account.entry,records});
 }
 const history:FinanceWorkbook['history']=[];let before=0;
 for(;;){const next=await s.history(actor,id,before);for(const h of next){if(h.revision>revision!||before&&h.revision>=before)throw conflict();before=h.revision;history.push(h);}if(history.length>2000)throw financeInvalid('Arbeitsmappe: höchstens 2.000 Finanzänderungen.');if(next.length<20)break;}
 check(await s.read(actor,id,'accounts'));return {caseId:id,revision:revision!,sections,history,transactions};
}
export async function checkFinanceWorkbook(s:Reader,actor:string,model:FinanceWorkbook){if(JSON.stringify(await financeWorkbookSnapshot(s,actor,model.caseId))!==JSON.stringify(model))throw conflict();}
