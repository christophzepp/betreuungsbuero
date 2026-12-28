import {validDay} from '@betreuungsbuero/contracts/values';
import {debtTotals,cents,object,remainingPaymentEnd} from './finance-ledger.ts';
type Row=Record<string,unknown>;
// The old calculation used the day of every render. An explicit reference day makes it reproducible.
export function debtPayoff(debt:Row){
 const totals=debtTotals(debt);
 if(debt.status==='erledigt'||debt.status==='pausiert'||totals.rest===0n)return '';
 return remainingPaymentEnd(debt,totals.rest,true);
}
export function debtFollowUps(debt:Row,remove=false):Record<string,Row>{
 if(remove)return {};
 if(debt.dauerauftrag&&debtTotals(debt).rest===0n&&Array.isArray(debt.payments)){
  const day=debt.payments.map(p=>p?.datum).filter(validDay).sort().at(-1);
  if(day)return {'linked-tasks':{title:'Restschuld beglichen – Dauerauftrag prüfen',description:'Letzte Zahlung für '+String(debt.glaeubiger||'die Forderung')+' prüfen und Dauerauftrag gegebenenfalls bei der Bank beenden.',priority:'normal',status:'open',itemType:'followup',dueDate:day}};
 }
 if(!debt.fristLinked)return {};
 const day=debtPayoff(debt);if(!day)return {};
 const common={title:`Ratenende ${debt.glaeubiger||'Schuld'} – Dauerauftrag prüfen`,description:'Voraussichtliches Ratenende aus der Schuldenregulierung. Bankauftrag und Restschuld prüfen; diese Frist beendet keinen Bankauftrag.',priority:'normal'};
 return {
  'linked-deadlines':{...common,status:'open',baseDate:debt.fristBasis,dueDate:day,category:'sonstige',institution:debt.glaeubiger||'',remindDays:14},
  'linked-tasks':{...common,status:'open',itemType:'followup',dueDate:day},
  'linked-calendar':{...common,status:'draft',date:day,allDay:true},
 };
}
export function debtWarnings(debt:Row):string[]{
 const t=debtTotals(debt),rate=cents(debt.ratenhoehe,true),warnings:string[]=[];
 if(debt.dauerauftrag&&(debt.status==='erledigt'||t.rest===0n))warnings.push('Dauerauftrag noch als eingerichtet markiert: Beendigung bei der Bank prüfen.');
 if(t.paid!==null&&t.claim!==null&&t.paid>t.claim)warnings.push('Die erfassten Zahlungen übersteigen die Forderung.');
 if(debt.status==='pausiert'&&t.rest!==null&&t.rest>0n)warnings.push('Ratenzahlung pausiert; eine Restschuld bleibt offen.');
 if(debt.status==='ratenzahlung'&&(rate===null||rate<=0n||!debt.ratenintervall))warnings.push('Ratenhöhe oder Ratenintervall ungeklärt.');
 if(debt.dauerauftrag&&!object(debt.bankverbindung).iban)warnings.push('Für den eingerichteten Dauerauftrag fehlt die Gläubiger-IBAN.');
 if(debt.status==='ratenzahlung'&&t.rest!==0n&&rate!==null&&rate>0n&&debt.ratenintervall){
  try{remainingPaymentEnd(debt,t.rest,!!debt.fristLinked);}
  catch{warnings.push('Ratenbeginn oder Bezugsdatum und Ratenintervall prüfen. Ein früheres Enddatum kann veraltet sein.');}
 }
 return warnings;
}
