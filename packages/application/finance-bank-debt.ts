import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid,financeTarget,type FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {normalizedIban,type BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import {orderDates} from '@betreuungsbuero/contracts/finance-orders';
import {paymentDraft,type PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {maxRevision,validDay} from '@betreuungsbuero/contracts/values';
import {cents,decimal,remainingPaymentEnd} from '@betreuungsbuero/domain/finance-ledger';
import {actorId,resourceId} from './access.ts';

type Command={caseId:string;mutationId:string;expectedRevision:number;account:string;debt:string};
export type DebtDraft=Command & {date:string;amount:string;name:string;iban:string;bic:string;purpose:string;debtorName:string;interval:string;through:string};
export type DebtAllocation=Command & {sourceId:string;action:'assign'|'reverse';amount:string;paymentId:string;reason:string};
export type DebtOptions={
 revision:number;accounts:{entry:string;label:string;iban:string;bic:string;holder:string;direct:boolean}[];
 debt?:{creditor:string;iban:string;rest:string|null;status:string;standing:boolean}
};
export type DebtAttribution={
 revision:number;booking:BankTransaction;available:string;
 debts:{entry:string;label:string;rest:string}[];
 links:{paymentId:string;amount:string;label:string;debt:string}[];
};
export interface DebtBankRepository {
 options(actor:string,id:string,entry:string):Promise<DebtOptions>;
 stage(actor:string,c:DebtDraft):Promise<FinanceReceipt & {count:number}>;
 view(actor:string,id:string,entry:string,sourceId:string):Promise<DebtAttribution>;
 allocate(actor:string,c:DebtAllocation):Promise<FinanceReceipt & {remaining:string;warning:boolean}>;
}
function check(c:Command,fields:string[]){
 resourceId(c.caseId);resourceId(c.mutationId);
 if(!financeTarget(c.account)||c.debt!==''&&!financeTarget(c.debt)||!Number.isSafeInteger(c.expectedRevision)||
    c.expectedRevision<1||c.expectedRevision>=maxRevision||Object.keys(c).sort().join(',')!==['caseId','mutationId','expectedRevision','account','debt',...fields].sort().join(',')||
    fields.some(k=>{const v=(c as unknown as Record<string,unknown>)[k];return typeof v!=='string'||v.length>2000||v.includes('\0');}))throw financeInvalid();
}
function positive(value:string){
 const n=cents(value);
 if(!/^\d+\.\d{2}$/.test(value)||n===null||n<=0n)throw financeInvalid('Bitte einen positiven Betrag angeben.');
 return n;
}
function source(value:string){if(typeof value!=='string'||!value||value.length>200||value.includes('\0'))throw financeInvalid();return value;}

// A debt is credited only during allocation. The bank order is always a draft.
export function debtPlan(c:DebtDraft,options:DebtOptions):PaymentDraft[]{
 const account=options.accounts.find(a=>a.entry===c.account),debt=options.debt;
 if(options.revision!==c.expectedRevision)throw new Fault(412,'REVISION_CONFLICT','Bitte die Kontodaten und die Restschuld neu prüfen.');
 if(!account||!!c.debt!==!!debt)throw financeInvalid('Das ausgewählte Konto ist für diese Zahlung nicht verfügbar.');
 if(debt&&!['offen','ratenzahlung'].includes(debt.status))throw financeInvalid('Der Zahlungsstatus der Schuld lässt keine neuen Entwürfe zu.');
 if(debt&&debt.iban&&normalizedIban(c.iban)!==debt.iban)throw financeInvalid('Die IBAN weicht von der Forderung ab. Bitte zuerst die Gläubigerdaten prüfen.');
 if(!validDay(c.date)||c.date<new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date()))throw financeInvalid('Das Ausführungsdatum liegt in der Vergangenheit oder ist ungültig.');
 const amount=positive(c.amount);
 let rest=debt?cents(debt.rest):null;
 if(debt&&(rest===null||rest<=0n||!c.interval&&amount>rest))throw financeInvalid('Bitte den Betrag mit der offenen Restschuld abgleichen.');
 if(!c.interval&&c.through)throw financeInvalid('Für das Serienende ist ein Rhythmus erforderlich.');
 const end=c.interval&&rest!==null?remainingPaymentEnd({ratenbeginn:c.date,ratenhoehe:c.amount,ratenintervall:c.interval},rest,false):'';
 const through=end&&(!c.through||c.through>end)?end:c.through;
 if(c.interval&&c.through&&!validDay(c.through))throw financeInvalid();
 const dates=c.interval?orderDates(c.date,{interval:c.interval,through}):[c.date];
 return dates.map((date,i)=>{
  const part=rest!==null&&rest<amount?rest:amount;
  if(rest!==null)rest-=part;
  return paymentDraft({id:i===0?c.mutationId:crypto.randomUUID(),date,name:c.name.trim(),iban:c.iban,bic:c.bic.trim(),amount:decimal(part),
   purpose:c.purpose,debtorName:c.debtorName.trim()||account.holder,debtorIban:account.iban,debtorBic:account.bic},true);
 });
}

export function debtBanking(repo:DebtBankRepository){
 return {
  paymentOptions(actor:string|null,id:string,entry:string){
   if(entry!==''&&!financeTarget(entry))throw financeInvalid();
   return repo.options(actorId(actor),resourceId(id),entry);
  },
  async previewDebtDraft(actor:string|null,c:DebtDraft){
   check(c,['date','amount','name','iban','bic','purpose','debtorName','interval','through']);
   const options=await repo.options(actorId(actor),c.caseId,c.debt);
   return {options,plan:debtPlan(c,options)};
  },
  stageDebtDraft(actor:string|null,c:DebtDraft){
   check(c,['date','amount','name','iban','bic','purpose','debtorName','interval','through']);
   return repo.stage(actorId(actor),c);
  },
  bookingAllocation(actor:string|null,id:string,entry:string,sourceId:string){
   if(!financeTarget(entry))throw financeInvalid();return repo.view(actorId(actor),resourceId(id),entry,source(sourceId));
  },
  assignBooking(actor:string|null,c:DebtAllocation){
   check(c,['sourceId','action','amount','paymentId','reason']);source(c.sourceId);
   if(!c.debt||!c.reason.trim())throw financeInvalid('Bitte die Zuordnung begründen.');
   if(c.action==='reverse'&&c.amount==='')resourceId(c.paymentId);
   else if(c.action==='assign'&&c.paymentId==='')positive(c.amount);
   else throw financeInvalid();
   return repo.allocate(actorId(actor),c);
  },
 };
}
