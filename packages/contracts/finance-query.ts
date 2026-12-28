import {Fault} from './errors.ts';
const financeInvalid=(message='Bitte die Auswahl prüfen.')=>new Fault(422,'INVALID_INPUT',message);
import {uuidPattern} from './values.ts';
export type FinanceQuery = {q:string;year:string;category:string;status:string;receiptAfter:string};
export type FinanceDocument = {documentId:string;versionId:string;filename:string};
export const financeQueryKeys = ['q','year','category','status','receiptAfter'] as const;
export function financeQuery(value:unknown = {}):FinanceQuery {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw financeInvalid();
  const input = value as Record<string,unknown>;
  if (Object.keys(input).some(k => !financeQueryKeys.includes(k as typeof financeQueryKeys[number]))) throw financeInvalid();
  const result = Object.fromEntries(financeQueryKeys.map(k => [k,input[k] ?? ''])) as FinanceQuery;
  if (Object.values(result).some(v => typeof v !== 'string' || v.length > 200 || v.includes('\0'))) throw financeInvalid();
  if (result.year && !/^[0-9]{4}$/.test(result.year)) throw financeInvalid('Bitte ein vierstelliges Jahr eingeben.');
  if (result.status && !['offen','ratenzahlung','pausiert','erledigt'].includes(result.status)) throw financeInvalid('Unbekannter Schuldenstatus.');
  if (result.receiptAfter && !uuidPattern.test(result.receiptAfter)) throw financeInvalid();
  return result;
}

export type DebtOverview={items:{caseId:string;title:string;revision:number;entry:string;creditor:string;status:string;reference:string;totals:Record<string,string|null>}[];next:string|null};
