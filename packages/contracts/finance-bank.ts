import {financeInvalid} from './finance.ts';
import {validDay} from './values.ts';
export type BankTransaction={id:string;bookingDate:string;valueDate:string;amount:string;currency:'EUR';counterparty:string;purpose:string};
export type BankBatch={providerAccountKey:string;transactions:BankTransaction[]};
// Provider adapters must supply exact decimal strings. A lossy float is not repaired by formatting it.
export function bankBatch(value:unknown):BankBatch{
 if(!value||typeof value!=='object')throw financeInvalid('Ungültiger Kontoauszug.');const b=value as BankBatch;
 if(Object.keys(b).sort().join(',')!=='providerAccountKey,transactions'||typeof b.providerAccountKey!=='string'||!b.providerAccountKey.trim()||b.providerAccountKey.length>200||b.providerAccountKey.includes('\0')||!Array.isArray(b.transactions)||b.transactions.length>5000)throw financeInvalid('Kontoauszug ist zu groß oder unvollständig.');
 const ids=new Set<string>();for(const t of b.transactions){if(!t||typeof t!=='object'||Object.keys(t).sort().join(',')!=='amount,bookingDate,counterparty,currency,id,purpose,valueDate'||typeof t.id!=='string'||!t.id||t.id.length>200||t.id.includes('\0')||ids.has(t.id)||!validDay(t.bookingDate)||!validDay(t.valueDate)||typeof t.amount!=='string'||! /^-?(?:0|[1-9][0-9]{0,14})\.[0-9]{2}$/.test(t.amount)||t.amount.trim()!==t.amount||t.currency!=='EUR'||typeof t.counterparty!=='string'||t.counterparty.length>2000||typeof t.purpose!=='string'||t.purpose.length>8000||t.counterparty.includes('\0')||t.purpose.includes('\0'))throw financeInvalid('Buchungskennung, Datum, Währung oder Betrag ist ungeklärt.');ids.add(t.id);}
 return b;
}

export type ProviderAccount={providerAccountKey:string;iban:string;bic:string;name:string;holder:string;currency:string;balance:string|null;balanceDay:string|null};
export function normalizedIban(value:unknown){return typeof value==='string'?value.replace(/\s/g,'').toUpperCase():'';}
export function validIban(value:unknown){
 const iban=normalizedIban(value);if(!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban))return false;
 let rest=0;for(const c of iban.slice(4)+iban.slice(0,4)){const digits=/[A-Z]/.test(c)?String(c.charCodeAt(0)-55):c;for(const d of digits)rest=(rest*10+Number(d))%97;}
 return rest===1;
}
export function providerAccounts(value:unknown):ProviderAccount[]{
 if(!Array.isArray(value)||value.length>5000)throw financeInvalid('Kontoliste ist unvollständig.');const ids=new Set<string>();
 return value.map(v=>{
  if(!v||typeof v!=='object'||Object.keys(v).sort().join(',')!=='balance,balanceDay,bic,currency,holder,iban,name,providerAccountKey')throw financeInvalid();
  const a=v as ProviderAccount;if(['providerAccountKey','iban','bic','name','holder','currency'].some(k=>typeof a[k as keyof ProviderAccount]!=='string'||a[k as keyof ProviderAccount]!.length>2000||a[k as keyof ProviderAccount]!.includes('\0'))||!a.providerAccountKey||a.providerAccountKey.length>200||ids.has(a.providerAccountKey)||a.balance!==null&&(typeof a.balance!=='string'||! /^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$/.test(a.balance))||a.balanceDay!==null&&!validDay(a.balanceDay))throw financeInvalid();
  ids.add(a.providerAccountKey);return {...a,iban:normalizedIban(a.iban)};
 });
}
export type BankAssignment={entry:string;label:string;iban:string;providerAccountKey:string|null;status:'matched'|'missing'|'ambiguous'|'bound'|'invalid';balance:string|null;balanceDay:string|null};

export type BankWindow={from:string;through:string};
export function bankWindow(value:unknown):BankWindow{if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='from,through')throw financeInvalid();const w=value as BankWindow;if(!validDay(w.from)||!validDay(w.through)||w.from>w.through)throw financeInvalid('Beide Grenzen des Buchungszeitraums prüfen.');return w;}
