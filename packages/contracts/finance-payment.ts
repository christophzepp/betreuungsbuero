import {financeInvalid} from './finance.ts';
import {validIban,normalizedIban} from './finance-bank.ts';
import {validDay,uuidPattern} from './values.ts';
export type PaymentDraft={id:string;date:string;name:string;iban:string;bic:string;amount:string;purpose:string;debtorName:string;debtorIban:string;debtorBic:string};
export const paymentFields=['id','date','name','iban','bic','amount','purpose','debtorName','debtorIban','debtorBic'] as const;
export function paymentDraft(value:unknown,debtorRequired=false):PaymentDraft{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!==[...paymentFields].sort().join(','))throw financeInvalid();
 const p={...value} as PaymentDraft;
 if(paymentFields.some(k=>typeof p[k]!=='string'||p[k].length>200||/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(p[k])))throw financeInvalid('Zahlungsangaben enthalten ungültige Zeichen oder sind zu lang.');
 p.iban=normalizedIban(p.iban);p.debtorIban=normalizedIban(p.debtorIban);p.bic=p.bic.toUpperCase();p.debtorBic=p.debtorBic.toUpperCase();
 if(!uuidPattern.test(p.id)||!validDay(p.date)||!p.name.trim()||p.name.length>70||p.purpose.length>140||!validIban(p.iban)||! /^(?:0|[1-9][0-9]{0,8})\.[0-9]{2}$/.test(p.amount)||p.amount==='0.00')throw financeInvalid('Empfänger, IBAN, Datum und positiven EUR-Betrag prüfen.');
 for(const bic of [p.bic,p.debtorBic])if(bic&&!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic))throw financeInvalid('BIC prüfen.');
 const eea=['AT','BE','BG','HR','CY','CZ','DE','DK','EE','ES','FI','FR','GR','HU','IE','IS','IT','LI','LT','LU','LV','MT','NL','NO','PL','PT','RO','SE','SI','SK'];
 if(!p.bic&&!eea.includes(p.iban.slice(0,2)))throw financeInvalid('Für dieses Empfängerkonto ist ein BIC erforderlich.');
 if(p.debtorName.length>70||p.debtorIban&&!validIban(p.debtorIban)||debtorRequired&&(!p.debtorName.trim()||!validIban(p.debtorIban)))throw financeInvalid('Für die SEPA-Datei werden Name und IBAN des Auftraggebers benötigt.');
 return p;
}
