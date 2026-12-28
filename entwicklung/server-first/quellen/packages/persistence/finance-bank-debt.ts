import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid,type FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {normalizedIban,type BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import {debtPlan,type DebtBankRepository,type DebtOptions,type DebtAttribution} from '@betreuungsbuero/application/finance';
import {debtTotals,debtMirrors,cents,decimal,object,collection,index,at} from '@betreuungsbuero/domain/finance-ledger';
import {debtFollowUps} from '@betreuungsbuero/domain/finance-deadlines';
import {commitMutation} from './mutation.ts';
import {financeState} from './finance-read.ts';
import {databaseFault} from './occ.ts';

const forbidden=()=>new Fault(403,'WRITE_FORBIDDEN','Für die Bankzuordnung fehlt die Berechtigung.');
const stale=()=>new Fault(412,'REVISION_CONFLICT','Bitte die Buchung und den aktuellen Stand der Schuld erneut prüfen.');
type Db=Pool|PoolClient;

async function bankState(db:Db,actor:string,id:string,paying=false){
 const r=await financeState(db,actor,id,'accounts');
 if(!r.can_write||!r.bank_manage)throw forbidden();
 const check=await db.query(`SELECT public.poc_case_capability($1,'manageBankConnections') AND public.poc_case_capability($1,'viewBankData')
  AND (NOT $2 OR public.poc_case_capability($1,'initiatePayments') AND EXISTS(
    SELECT 1 FROM poc_bank_payment_grants WHERE actor=$1 AND can_pay)) AS ok`,[actor,paying]);
 if(!check.rows[0]?.ok)throw forbidden();
 return r;
}
async function options(db:Db,actor:string,id:string,entry:string):Promise<DebtOptions>{
 const r=await bankState(db,actor,id,true);
 const accounts=collection(r.data,'accounts').flatMap(a=>{
  const iban=normalizedIban(a.iban),direct=!!iban&&iban===a.fintsIban;
  if(!a.__sfCareIdentity||!a.providerKey||!direct&&!/^hibiscus:[1-9]\d*$/.test(String(a.providerKey)))return [];
  return [{entry:'ref:'+a.__sfCareIdentity,label:String(a.institution||'Bankkonto'),holder:String(a.accountHolder||''),iban,bic:String(a.bic||''),direct}];
 });
 const result:DebtOptions={revision:r.revision,accounts};
 if(entry){
  const debts=collection(r.data,'debts'),d=debts[index(debts,entry)],rest=debtTotals(d).rest;
  result.debt={rest:rest===null?null:decimal(rest),creditor:String(d.glaeubiger||''),status:String(d.status||''),
   standing:d.dauerauftrag===true,iban:normalizedIban(object(d.bankverbindung).iban)};
 }
 return result;
}
async function attribution(db:Db,actor:string,id:string,entry:string,source:string){
 const r=await bankState(db,actor,id);
 const {rows}=await db.query('SELECT public.poc_bank_debt_view($1,$2,$3,$4) AS result',[actor,id,entry,source]);
 const {booking,links}=rows[0].result as {booking:BankTransaction;links:{paymentId:string;debtId:string;amount:string}[]};
 const total=cents(booking.amount);
 if(booking.currency!=='EUR'||total===null||total>=0n)throw financeInvalid('Nur gebuchte Belastungen in EUR lassen sich einer Schuld zuordnen.');
 const available=-total-links.reduce((s,l)=>s+cents(l.amount)!,0n);
 const view:DebtAttribution={revision:r.revision,booking,available:decimal(available),debts:[],links:[]};
 const data=structuredClone(r.data);
 for(const [i,d] of collection(data,'debts').entries()){
  const debtId=d.id??d.__sfCareIdentity,entry=d.__sfCareIdentity?'ref:'+d.__sfCareIdentity:String(i);
  if(!debtId)continue;
  const label=[d.glaeubiger,d.aktenzeichen].filter(Boolean).join(' · ');
  const link=links.find(l=>l.debtId===debtId),rest=debtTotals(d).rest;
  if(link)view.links.push({amount:link.amount,label,debt:entry,paymentId:link.paymentId});
  else if(rest!==null&&rest>0n&&d.status!=='erledigt')view.debts.push({entry,label,rest:decimal(rest)});
 }
 return {view,data};
}
async function change(db:PoolClient,actor:string,id:string,payload:unknown):Promise<number>{
 const row=(await db.query('SELECT public.poc_bank_debt_change($1,$2,$3) AS rev',[actor,id,payload])).rows[0];
 if(!row.rev)throw stale();
 return row.rev;
}
export function debtBankRepository(pool:Pool):DebtBankRepository{
 return {
  options:(actor,id,entry)=>options(pool,actor,id,entry),
  async view(actor,id,entry,source){
   try{return (await attribution(pool,actor,id,entry,source)).view;}catch(e){throw databaseFault(e);}
  },
  async stage(actor,c){
   const {caseId,mutationId}=c,operation='finance.order.v1' as const;
   await bankState(pool,actor,caseId,true);
   return commitMutation(pool,{actor,caseId,mutationId,operation,payload:['debtDraft',Object.entries(c).sort(([a],[b])=>a<b?-1:1)]},async db=>{
    const plan=debtPlan(c,await options(db,actor,caseId,c.debt));
    const revision=await change(db,actor,caseId,{...c,action:'draft',plan});
    const receipt:FinanceReceipt & {count:number;orderId:string}={caseId,mutationId,revision,operation,entry:plan[0].id,orderId:plan[0].id,
     section:'orders',status:'committed',committedAt:new Date().toISOString(),count:plan.length};
    return {receipt,eventType:'case.finance.changed',event:{caseId,revision,section:'orders'}};
   });
  },
  async allocate(actor,c){
   const {caseId,mutationId}=c,operation='finance.change.v1' as const;
   await bankState(pool,actor,caseId);
   return commitMutation(pool,{actor,caseId,mutationId,operation,payload:['bankDebt',Object.entries(c).sort(([a],[b])=>a<b?-1:1)]},async db=>{
    const {view,data}=await attribution(db,actor,caseId,c.account,c.sourceId);
    if(c.expectedRevision!==view.revision)throw stale();
    const debts=collection(data,'debts'),debt=debts[index(debts,c.debt)],payments=collection(data,'payments',c.debt);
    const paymentId=c.action==='assign'?randomUUID():c.paymentId;
    if(c.action==='assign'){
     const choice=view.debts.find(d=>d.entry===c.debt);
     if(!choice)throw new Fault(409,'FINANCE_CONFLICT','Bitte eine offene, noch nicht zugeordnete Schuld wählen.');
     if(cents(c.amount)!>cents(choice.rest)!||cents(c.amount)!>cents(view.available)!)throw financeInvalid('Die Zuordnung übersteigt den verfügbaren Umsatz oder die Restschuld.');
     payments.push({id:paymentId,__sfCareIdentity:paymentId,betrag:c.amount,datum:view.booking.bookingDate,hinweis:'Zugeordneter Bankumsatz',ausHandkasse:false});
    }else{
     if(!view.links.some(l=>l.paymentId===paymentId&&l.debt===c.debt))throw new Fault(409,'FINANCE_CONFLICT','Die Zuordnung ist nicht mehr aktiv.');
     payments.splice(index(payments,'ref:'+paymentId),1);
    }
    debt.payments=payments;
    debtMirrors(data,debt);
    const source=debt.id??debt.__sfCareIdentity;
    const mirrors=Object.fromEntries([['cash',['handkasse']],['expenses',['livelihood','expenses']],['debtsBegin',['assets','debtsBegin']],['debtsEnd',['assets','debtsEnd']]].map(([key,path])=>
     [key,(at(data,path as string[]) as Record<string,unknown>[]).filter(v=>v.source==='schuldenregulierung'&&v.sourceId===source)]));
    const revision=await change(db,actor,caseId,{...c,paymentId,mirrors,followups:debtFollowUps(debt)});
    const rest=debtTotals(debt).rest!;
    const receipt:FinanceReceipt & {remaining:string;warning:boolean}={caseId,mutationId,revision,operation,entry:'ref:'+paymentId,section:'payments',
     status:'committed',committedAt:new Date().toISOString(),remaining:decimal(rest),warning:!!debt.dauerauftrag&&rest===0n};
    return {receipt,eventType:'case.finance.changed',event:{caseId,revision,section:'payments'}};
   });
  }
 };
}
