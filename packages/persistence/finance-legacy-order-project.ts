import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import type {LegacyBankEntry} from '@betreuungsbuero/contracts/finance-legacy-orders';
import {legacyBankLabels} from '@betreuungsbuero/contracts/finance-legacy-orders';
import type {BankSourceRow} from '@betreuungsbuero/contracts/finance-legacy-orders';
import {scalar,digest,canonical} from './migration-values.ts';
import {decimal} from '@betreuungsbuero/domain/finance-ledger';
// Archived states remain evidence. Import never creates a sendable order or starts a series.
export function projectLegacyOrders(care:CareImportPlan,source:BankSourceRow[]){
 const entries:LegacyBankEntry[]=[],archived:{table:string;ordinal:number;reason:string}[]=[],seen=new Set<string>();
 for(const row of source){if(!['bank_payment_orders','bank_recurring_payments'].includes(row.table))continue;
  const read=(key:string)=>{const c=row.values[key];if(!c||c.type==='null')return null;if(!['text','integer'].includes(c.type))throw Error('FINANCE_IMPORT_ORDER_VALUE_INVALID');const v=scalar(c);if(typeof v!=='string'||v.length>20000||v.includes('\0'))throw Error('FINANCE_IMPORT_ORDER_VALUE_INVALID');return v;};
  const legacyId=read('id'),legacyCase=read('case_id'),kind=row.table==='bank_payment_orders'?'order':'recurring';if(!legacyId||legacyId.length>500)throw Error('FINANCE_IMPORT_ORDER_ID_INVALID');
  const key=digest(canonical([kind,legacyId]));if(seen.has(key))throw Error('FINANCE_IMPORT_ORDER_ID_DUPLICATE');seen.add(key);
  if(!legacyCase){archived.push({table:row.table,ordinal:row.ordinal,reason:'office-payment-history'});continue;}
  const matches=care.cases.filter(c=>c.legacyId===legacyCase);if(matches.length!==1)throw Error('FINANCE_IMPORT_ORDER_CASE_AMBIGUOUS');
  const cents=read('betrag_cents');if(cents===null||!/^[-]?(?:0|[1-9][0-9]{0,18})$/.test(cents))throw Error('FINANCE_IMPORT_ORDER_AMOUNT_INVALID');
  const values=Object.fromEntries(Object.keys(legacyBankLabels).map(k=>[k,k==='amount'?decimal(BigInt(cents)):read(k)]));
  if(kind==='order'&&!['entwurf','freigegeben','eingereicht','ausgefuehrt','fehler','storniert'].includes(values.status??''))throw Error('FINANCE_IMPORT_ORDER_STATE_INVALID');
  if(kind==='recurring'&&!['0','1'].includes(values.aktiv??''))throw Error('FINANCE_IMPORT_ORDER_STATE_INVALID');
  entries.push({key,kind,legacyId,caseId:matches[0].runtimeId,values});
 }return {entries,archived};
}
