import {paymentDraft,type PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {Fault} from '@betreuungsbuero/contracts';
import {xmlText} from './hibiscus-xml.ts';
const value=(v:string|unknown[]|Record<string,unknown>):string=>'<value>'+(typeof v==='string'?'<string>'+xmlText(v)+'</string>':Array.isArray(v)?'<array><data>'+v.map(x=>value(x as string)).join('')+'</data></array>':'<struct>'+Object.entries(v).map(([k,x])=>'<member><name>'+xmlText(k)+'</name>'+value(x as string)+'</member>').join('')+'</struct>')+'</value>';
export function hibiscusPaymentCall(account:string,items:PaymentDraft[],format:'decimal-comma'|'decimal-point'){
 if(!/^[1-9][0-9]*$/.test(account)||items.length<1||items.length>100)throw new Fault(422,'INVALID_INPUT','Zahlungsauftrag prüfen.');
 const payments=items.map(p=>paymentDraft(p,true));if(new Set(payments.map(p=>p.date)).size!==1)throw new Fault(422,'INVALID_INPUT','Ein Sammelauftrag benötigt dasselbe Ausführungsdatum.');
 const day=payments[0].date.split('-').reverse().join('.'),id='SF'+payments[0].id.replaceAll('-','');
 const params={konto:account,name:id,pmtinfid:id,termin:day,buchungen:payments.map(p=>({betrag:format==='decimal-comma'?p.amount.replace('.',','):p.amount,name:p.name,blz:p.bic,kontonummer:p.iban,verwendungszweck:[p.purpose],endtoendid:'SF'+p.id.replaceAll('-','')}))};
 return '<?xml version="1.0" encoding="UTF-8"?><methodCall><methodName>hibiscus.xmlrpc.sepasammelueberweisung.create</methodName><params><param>'+value(params)+'</param></params></methodCall>';
}
