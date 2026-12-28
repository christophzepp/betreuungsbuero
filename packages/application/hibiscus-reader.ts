import type {SubmitOrders} from './finance-orders.ts';
import {bankBatch,providerAccounts,type BankWindow,type BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import type {BankProvider} from './finance.ts';
// The installation owns transport, credentials, TLS and timeouts. XML decimal lexical values must survive decoding.
export interface HibiscusReadTransport {submitOrders?:SubmitOrders;listTransactions(accountId:string,window?:BankWindow):Promise<unknown[]>;listAccounts?():Promise<unknown[]>}
export function hibiscusReader(transport:HibiscusReadTransport):BankProvider{return {...(transport.submitOrders?{submitOrders:transport.submitOrders}:{}),...(transport.listAccounts?{async listAccounts(){return providerAccounts((await transport.listAccounts!()).map((v)=>{const r=v as Record<string,unknown>;return {providerAccountKey:'hibiscus:'+String(r.id),iban:String(r.iban??''),bic:String(r.bic??''),name:String(r.bezeichnung??''),holder:String(r.name??''),currency:String(r.waehrung??''),balance:typeof r.saldo==='string'?r.saldo:null,balanceDay:typeof r.saldo_datum==='string'&&r.saldo_datum?r.saldo_datum:null};}));}}:{}),async readTransactions(providerAccountKey,window){
 if(!/^hibiscus:[1-9][0-9]*$/.test(providerAccountKey))throw financeInvalid('Ungültige Hibiscus-Kontokennung.');
 const accountId=providerAccountKey.slice(9),raw=await transport.listTransactions(accountId,window);
 if(!Array.isArray(raw)||raw.length>5000)throw financeInvalid('Hibiscus-Antwort ist zu groß oder unvollständig.');
 const transactions=raw.map((value):BankTransaction=>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw financeInvalid('Ungültige Hibiscus-Buchung.');const r=value as Record<string,unknown>;
  if(String(r.konto_id)!==accountId||typeof r.id!=='string'||!r.id.trim()||typeof r.betrag!=='string')throw financeInvalid('Kontozuordnung oder exakter Originalbetrag fehlt.');
  return {id:'hx:'+r.id,bookingDate:String(r.datum??''),valueDate:String(r.valuta??''),amount:r.betrag,currency:r.waehrung as 'EUR',counterparty:String(r.empfaenger_name??''),purpose:[r.zweck,r.zweck2,...(Array.isArray(r.zweck3)?r.zweck3:[r.zweck3])].filter(v=>v!==undefined&&v!==null&&v!=='').map(String).join(' ')};
 });return bankBatch({providerAccountKey,transactions});
}};}
