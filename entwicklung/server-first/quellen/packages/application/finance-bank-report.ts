import {bankWindow,type BankWindow} from '@betreuungsbuero/contracts/finance-bank';
import type {BankPeriodCommand,BankReportPreview} from '@betreuungsbuero/contracts/finance-bank-report';
import {financeInvalid,type FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {maxRevision,uuidPattern} from '@betreuungsbuero/contracts/values';
import {actorId,resourceId} from './access.ts';

export interface BankReports {
 preview(actor:string,id:string,period?:BankWindow,ids?:string[]):Promise<BankReportPreview>;
 freeze(actor:string,c:BankPeriodCommand):Promise<FinanceReceipt>;
}

function selected(ids:string[]){
 if(!Array.isArray(ids)||ids.length===0||ids.length>99||new Set(ids).size!==ids.length||
    ids.some(id=>typeof id!=='string'||id!==resourceId(id)))throw financeInvalid('Bitte ein bis 99 verschiedene Bankkonten auswählen.');
 return ids;
}
function amount(value:string){
 if(typeof value!=='string'||! /^-?(?:0|[1-9][0-9]{0,14})(?:[.,]\d{1,2})?$/.test(value.trim()))throw financeInvalid('Bitte die beiden Salden in EUR mit höchstens zwei Nachkommastellen eintragen.');
 const [n,d='']=value.trim().replace(',','.').split('.');
 return n+'.'+d.padEnd(2,'0');
}
export function bankReports(repo:BankReports){return {
 bankReportPreview(actor:string|null,id:string,window?:BankWindow,ids:string[]=[]){
  return repo.preview(actorId(actor),resourceId(id),window?bankWindow(window):undefined,window?selected(ids):[]);
 },
 bankReportFreeze(actor:string|null,c:BankPeriodCommand){
  if(!c||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision||
     typeof c.label!=='string'||!c.label.trim()||c.label.length>200||c.label.includes('\0')||!Array.isArray(c.accounts))
    throw financeInvalid('Bezeichnung und Ausgangsstand prüfen.');
  selected(c.accounts.map(a=>a?.id));
  const accounts=c.accounts.map(a=>{
   if(a.checked!==true)throw financeInvalid('Bitte für jedes Konto die vollständige Übernahme und die Salden bestätigen.');
   if(!Array.isArray(a.receipts)||a.receipts.length>5000||a.receipts.some(v=>typeof v!=='string'||v!==''&&!uuidPattern.test(v)))throw financeInvalid('Belegversion prüfen.');
   let inventory;
   if(a.inventory){
    const {category,begin,end}=a.inventory;
    if(!['Girokonto','Sparguthaben'].includes(category)||![begin,end].every(key=>typeof key==='string'&&/^(?:new|(?:begin|end|debtsBegin|debtsEnd):[0-9]{1,6})$/.test(key)))
     throw financeInvalid('Bitte vorhandene Bankpositionen im Anfangs- und Abschlussvermögen abgleichen oder das Konto nur für die Rechnungslegung auswählen.');
    inventory={category,begin,end};
   }
   return {id:a.id,...inventory?{inventory}:{},openingBalance:amount(a.openingBalance),closingBalance:amount(a.closingBalance),checked:true,receipts:a.receipts};
  });
  return repo.freeze(actorId(actor),{caseId:resourceId(c.caseId),mutationId:resourceId(c.mutationId),expectedRevision:c.expectedRevision,
   ...bankWindow({from:c.from,through:c.through}),label:c.label.trim(),accounts});
 }
};}
