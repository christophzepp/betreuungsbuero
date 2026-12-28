import {debtIntervals} from './finance-fields.ts';
import {paymentDraft,type PaymentDraft} from './finance-payment.ts';
import {financeInvalid,financeTarget} from './finance.ts';
import {uuidPattern,maxRevision,validDay} from './values.ts';
export type BankOrder={booking?:{id:string;date:string;exact:boolean};direct?:boolean;batch?:true;id:string;caseId:string;account:string;revision:number;state:'draft'|'approved'|'unknown'|'submitted'|'cancelled'|'settled';payments:PaymentDraft[];providerId:string;note:string};
export type OrderCommand={caseId:string;mutationId:string;expectedRevision:number;id:string;action:'create'|'approve'|'cancel'|'submit'|'resolve';account:string;payments:PaymentDraft[];note:string;batch?:true;recurrence?:{interval:string;through:string}};

export function paymentTotal(payments:PaymentDraft[]){
 const cents=payments.reduce((sum,p)=>sum+BigInt(p.amount.replace('.','')),0n).toString().padStart(3,'0');
 return cents.slice(0,-2)+','+cents.slice(-2)+' EUR';
}

// A bank-side batch is explicitly requested, never inferred from the number of items.
export function checkBatch(id:string,payments:PaymentDraft[]){
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
 const first=payments[0];
 if(payments.length<2||payments.length>50||new Set([id,...payments.map(p=>p.id)].map(k=>k.toLowerCase())).size!==payments.length+1||
   payments.some(p=>p.date!==today||p.debtorIban!==first.debtorIban||p.debtorName!==first.debtorName||p.debtorBic!==first.debtorBic||
     /[\u2028-\u202e\u2066-\u2069]/u.test(p.name+p.purpose+p.debtorName)))
   throw financeInvalid('Ein FinTS-Sammelauftrag benötigt 2 bis 50 Zahlungen für heute, eindeutige Kennungen und denselben Auftraggeber.');
}
export function orderCommand(value:unknown):OrderCommand{
 if(!value||typeof value!=='object'||Array.isArray(value))throw financeInvalid();const c=value as OrderCommand;
 if(Object.keys(c).filter(k=>k!=='recurrence'&&k!=='batch').sort().join(',')!=='account,action,caseId,expectedRevision,id,mutationId,note,payments'||!uuidPattern.test(c.caseId)||!uuidPattern.test(c.mutationId)||!uuidPattern.test(c.id)||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision||!['create','approve','cancel','submit','resolve'].includes(c.action)||typeof c.note!=='string'||c.note.length>2000||c.note.includes('\0')||!Array.isArray(c.payments))throw financeInvalid();
 if(c.batch!==undefined&&(c.batch!==true||c.action!=='create'||c.recurrence!==undefined))throw financeInvalid('Ein FinTS-Sammelauftrag ist nur als einmalige Zahlung möglich.');
 if(c.recurrence!==undefined&&(!c.recurrence||typeof c.recurrence!=='object'||Object.keys(c.recurrence).sort().join(',')!=='interval,through'||c.action!=='create'||!debtIntervals.includes(c.recurrence.interval)||!validDay(c.recurrence.through)))throw financeInvalid('Intervall und Ende der Zahlungsserie prüfen.');
 if(c.action==='create'){
  if(!financeTarget(c.account)||c.payments.length<1||c.payments.length>100)throw financeInvalid('Ein Auftrag benötigt ein Konto und 1 bis 100 Zahlungen.');
  c.payments=c.payments.map(p=>paymentDraft(p,true));if(new Set(c.payments.map(p=>p.id)).size!==c.payments.length||new Set(c.payments.map(p=>p.date)).size!==1||new Set(c.payments.map(p=>p.debtorIban)).size!==1)throw financeInvalid('Sammelaufträge benötigen eindeutige Zahlungskennungen, dasselbe Konto und dasselbe Datum.');
  if(c.batch)checkBatch(c.id,c.payments);
 }else if(c.payments.length||c.account!=='')throw financeInvalid();
 if(['cancel','resolve'].includes(c.action)&&!c.note.trim())throw financeInvalid('Bankprüfung oder Stornogrund dokumentieren.');return c;
}

// Always calculate from the first instruction. A February clamp must not
// change the original day for March, even with leap years or annual payments.
export function orderDates(first:string,recurrence:{interval:string;through:string}){
 const {interval,through}=recurrence;
 if(!validDay(first)||!validDay(through)||first>through||!debtIntervals.includes(interval))throw financeInvalid('Beginn, Rhythmus und Ende der Zahlungsserie prüfen.');
 const dates:string[]=[];
 for(let i=0;i<=100;i++){
  const day=orderDate(first,interval,i);
  if(!day)break;
  if(day>through)break;
  if(i===100)throw financeInvalid('Höchstens 100 Termine je bestätigter Zahlungsserie.');
  dates.push(day);
 }
 return dates;
}

export function orderDate(first:string,interval:string,index:number):string{
 if(!validDay(first)||!debtIntervals.includes(interval)||!Number.isSafeInteger(index)||index<0||index>10000)throw financeInvalid('Das Zahlungsdatum ist ungültig.');
 const days:Record<string,number>={'täglich':1,'wöchentlich':7,'14-tägig':14};
 const months:Record<string,number>={'monatlich':1,'vierteljährlich':3,'halbjährlich':6,'jährlich':12};
  const d=new Date(first+'T00:00:00Z');
  if(days[interval])d.setUTCDate(d.getUTCDate()+index*days[interval]);
  else {
   const anchor=d.getUTCDate();
   d.setUTCMonth(d.getUTCMonth()+index*months[interval]+1,0);
   d.setUTCDate(Math.min(anchor,d.getUTCDate()));
  }
 return d.getUTCFullYear()>9999?'':d.toISOString().slice(0,10);
}
