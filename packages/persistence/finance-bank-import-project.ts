import {projectLegacyOrders} from './finance-legacy-order-project.ts';
import type {LegacyBankEntry} from '@betreuungsbuero/contracts/finance-legacy-orders';
import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import type {BankSourceRow} from '@betreuungsbuero/contracts/finance-legacy-orders';
export type {BankSourceRow} from '@betreuungsbuero/contracts/finance-legacy-orders';
import {bankBatch,normalizedIban,validIban,type BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import {cents,decimal,object,rows} from '@betreuungsbuero/domain/finance-ledger';
import {scalar,canonical,digest} from './migration-values.ts';
export type BankImportPlan={version:1;sourceIdentity:string;careIdentity:string;caseMapping?:{caseId:string;legacyId:string}[];sourceRows:BankSourceRow[];paymentHistory?:LegacyBankEntry[];accounts:{legacyId:string;providerKey:string;caseId:string;entry:number;originalAccount:Record<string,unknown>;transactions:BankTransaction[]}[];archived:{table:string;ordinal:number;reason:string}[]};
const invalid=()=>new Error('FINANCE_IMPORT_UNCLEAR_SOURCE');
function value(row:BankSourceRow,key:string){const cell=row.values[key];if(!cell)return null;return cell.type==='real'?Buffer.from(cell.value,'hex').readDoubleBE():scalar(cell);}
function money(row:BankSourceRow,key:string){const n=cents(value(row,key));if(n===null)throw invalid();return decimal(n);}
export function projectBankImport(care:{identity:string;plan:CareImportPlan},sourceRows:BankSourceRow[]):BankImportPlan{
  const plan:BankImportPlan={version:1,sourceIdentity:care.plan.sourceIdentity,careIdentity:care.identity,caseMapping:care.plan.cases.map(c=>({caseId:c.runtimeId,legacyId:c.legacyId})),sourceRows,accounts:[],archived:[]};
  const accounts=sourceRows.filter(r=>r.table==='bank_accounts_discovered'),transactions=sourceRows.filter(r=>r.table==='bank_transactions');
  const keys=new Set<string>();const assigned=new Set<string>();
  for(const row of accounts){
    const legacyId=String(value(row,'id')??''),iban=normalizedIban(value(row,'iban')),id=String(value(row,'hibiscus_id')??''),mode=value(row,'case_assignment_mode'),manual=value(row,'manual_case_id');
    const archive=(reason:string)=>plan.archived.push({table:row.table,ordinal:row.ordinal,reason});
    if(value(row,'enabled')==='0'){archive('disabled-account');continue;}
    if(value(row,'enabled')!=='1')throw invalid();
    if(mode==='manual'&&!manual){archive('explicit-office-account');continue;}
    if(value(row,'connection_id')!=='hibiscus-gateway'||!/^\d+$/.test(id)){archive('other-provider');continue;}
    if(!legacyId||!validIban(iban)||!['auto','manual',null,''].includes(mode as string|null))throw invalid();
    const matches=care.plan.cases.flatMap(c=>rows(c.data.banks).flatMap((a,entry)=>normalizedIban(a.iban)===iban&&(!manual||mode!=='manual'||c.legacyId===manual)?[{c,a,entry}]:[]));
    if(matches.length!==1)throw new Error('FINANCE_IMPORT_ASSIGNMENT_AMBIGUOUS');
    const {c,a,entry}=matches[0],providerKey='hibiscus:'+id,scope=c.runtimeId+':'+entry;
    if(keys.has(providerKey)||assigned.has(scope)||a.providerKey&&a.providerKey!==providerKey)throw new Error('FINANCE_IMPORT_ASSIGNMENT_AMBIGUOUS');
    keys.add(providerKey);assigned.add(scope);
    const selected=transactions.filter(t=>normalizedIban(value(t,'account_iban'))===iban&&value(t,'connection_id')==='hibiscus-gateway');
    if(accounts.filter(a=>normalizedIban(value(a,'iban'))===iban).length!==1&&selected.length)throw new Error('FINANCE_IMPORT_ASSIGNMENT_AMBIGUOUS');
    const normalized=selected.map(t=>{
      const id=value(t,'dedupe_hash'),hx=value(t,'hibiscus_id');if(typeof id!=='string'||!id||hx&&id!=='hx:'+hx)throw invalid();
      return {id,bookingDate:String(value(t,'booking_date')??''),valueDate:String(value(t,'value_date')??''),amount:money(t,'amount'),currency:String(value(t,'currency')??''),counterparty:String(value(t,'counterparty')??''),purpose:String(value(t,'purpose')??'')} as BankTransaction;
    });
    // Validate in bounded chunks while preserving identity uniqueness across the entire archive.
    const ids=new Set<string>();for(const t of normalized){if(ids.has(t.id))throw invalid();ids.add(t.id);}
    for(let start=0;start<normalized.length;start+=5000)bankBatch({providerAccountKey:providerKey,transactions:normalized.slice(start,start+5000)});
    plan.accounts.push({legacyId,providerKey,caseId:c.runtimeId,entry,originalAccount:object(a),transactions:normalized});
  }
  const activeIbans=new Set(plan.accounts.map(a=>normalizedIban(a.originalAccount.iban)));
  for(const row of transactions)if(value(row,'connection_id')!=='hibiscus-gateway'||!activeIbans.has(normalizedIban(value(row,'account_iban'))))plan.archived.push({table:row.table,ordinal:row.ordinal,reason:'outside-active-case-account'});
  const history=projectLegacyOrders(care.plan,sourceRows);plan.paymentHistory=history.entries;plan.archived.push(...history.archived);
  return plan;
}
export const bankImportIdentity=(plan:BankImportPlan)=>digest(canonical(plan));
