import {debtBankRepository} from './finance-bank-debt.ts';
import {legacyBankOrders} from './finance-legacy-orders.ts';
import {withBankAssets} from '@betreuungsbuero/domain/finance-bank-report';
import {bankReportRepository} from './finance-bank-report.ts';
import {financeTemplate} from './finance-template.ts';
import {carePermission} from './care-permissions.ts';
import {bankOrderRepository} from './finance-orders.ts';
import {importStatement} from './finance-statement.ts';
import {debtFollowUps} from '@betreuungsbuero/domain/finance-deadlines';
import {debtSources,importDebt} from './finance-debt-import.ts';
import {debtOverview} from './finance-overview.ts';
import {bankAssignments} from './finance-assignment.ts';
import {cashDocumentation} from './finance-documentation.ts';
import {financeReport} from './finance-report.ts';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {normalizedIban} from '@betreuungsbuero/contracts/finance-bank';
import {financeSection,type FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import type {FinanceRepository} from '@betreuungsbuero/application/finance';
import {collection,index,set,object,debtMirrors,validateFinanceRow,at,financeTotals} from '@betreuungsbuero/domain/finance-ledger';
import {commitMutation,readReceipt} from './mutation.ts';
import {financeState,financeRead} from './finance-read.ts';
import {financeSeries} from './finance-series.ts';
import {savedWindow,bankAccount,bankTransactions,bankSync,hibiscusCandidate,restoreHibiscus,officeBankHistory} from './finance-bank.ts';
const conflict=()=>new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Ihre Eingaben bleiben erhalten.');
export function postgresFinance(pool:Pool):FinanceRepository{return {
 bankReports:bankReportRepository(pool),
 orders:bankOrderRepository(pool),
 debtBanking:debtBankRepository(pool),
 officeBankHistory:(...args)=>officeBankHistory(pool,...args),
 legacyOrders:(...args)=>legacyBankOrders(pool,...args),
 template:(...args)=>financeTemplate(pool,...args),
 async proposalDocument(actor,id,version){await carePermission(pool,actor,'report-initial');await financeState(pool,actor,id);const {rows}=await pool.query("SELECT 1 FROM poc_document_versions v JOIN poc_access a ON a.case_id=v.case_id AND a.actor=$1 AND a.can_write WHERE v.case_id=$2 AND v.id=$3 AND v.state='available'",[actor,id,version]);if(!rows.length)throw new Fault(404,'NOT_FOUND','Belegversion nicht verfügbar.');},
 importStatement:(...args)=>importStatement(pool,...args),
 debtSources:(...args)=>debtSources(pool,...args),importDebt:(...args)=>importDebt(pool,...args),
 overview:(...args)=>debtOverview(pool,...args),
 bankAssignments:(...args)=>bankAssignments(pool,...args),
 report:(...args)=>financeReport(pool,...args),
 hibiscusCandidate:(...args)=>hibiscusCandidate(pool,...args),
 restoreHibiscus:(...args)=>restoreHibiscus(pool,...args),
 bankWindow:(...args)=>savedWindow(pool,...args),
 bankAccount:(...args)=>bankAccount(pool,...args),bankTransactions:(...args)=>bankTransactions(pool,...args),bankSync:(...args)=>bankSync(pool,...args),
 read:(...args)=>financeRead(pool,...args),
 async receipt(actor,id,mutation){for(const operation of ['finance.change.v1','finance.snapshot.v1','finance.sync.v1','finance.debt-import.v1','finance.statement.v1','finance.order.v1','finance.order-result.v1']){try{return await readReceipt<FinanceReceipt>(pool,actor,id,mutation,operation);}catch(error){if(!(error instanceof Fault)||![404,409].includes(error.status))throw error;}}throw new Fault(404,'NOT_FOUND','Quittung nicht vorhanden.');},
 async change(actor,c){return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'finance.change.v1',payload:[c]},async db=>{
  const r=await financeState(db,actor,c.caseId,c.section);if(r.revision!==c.expectedRevision)throw conflict();
  if(c.action==='series'){
   if(!r.can_write)throw new Fault(403,'WRITE_FORBIDDEN','Folgebuchungen sind für diesen Fall nicht erlaubt.');
   return financeSeries(db,actor,c,r.data);
  }
  const data=structuredClone(r.data),list=collection(data,c.section,c.parent),i=c.action==='add'?list.length:index(list,c.entry),previous=list[i],identity=randomUUID(),next={...previous};
  for(const [key,value] of Object.entries(c.changes))set(next,key.split('.'),value);
  if(c.section==='accounts'&&previous?.fintsIban&&(c.action==='remove'||next.providerKey!==previous.providerKey||normalizedIban(next.iban)!==previous.fintsIban)){
   throw new Fault(409,'FINANCE_CONFLICT','Ein direkt verbundenes Konto kann nicht entfernt oder umgewidmet werden.');
  }
  if(!next.__sfCareIdentity)next.__sfCareIdentity=identity;if(c.action==='add')next.id=identity;
  if(c.action!=='remove')validateFinanceRow(c,next);
  if(c.action==='remove')list.splice(i,1);else list[i]=next;
  if(c.section!=='payments')set(data,financeSection(c.section).path,list);else {const debts=collection(data,'debts');debts[index(debts,c.parent)].payments=list;}
  let mirrors={};if(['debts','payments'].includes(c.section)){
   const debts=collection(data,'debts'),debt=c.section==='debts'?(c.action==='remove'?previous:next):debts[index(debts,c.parent)];
   debtMirrors(data,debt,c.section==='debts'&&c.action==='remove');const source=debt.id??debt.__sfCareIdentity;
   mirrors=Object.fromEntries([['cash',['handkasse']],['expenses',['livelihood','expenses']],['debtsBegin',['assets','debtsBegin']],['debtsEnd',['assets','debtsEnd']]].map(([key,path])=>[key,(at(data,path as string[]) as Record<string,unknown>[]).filter(v=>v.source==='schuldenregulierung'&&v.sourceId===source)]));
  }
  const row=(await db.query('SELECT * FROM public.poc_finance_apply($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',[actor,c.caseId,c.expectedRevision,c.section,c.parent,c.entry,c.action,c.changes,identity,c.mutationId,c.reason,mirrors])).rows[0];if(!row)throw conflict();
  if(['debts','payments'].includes(c.section)){const debts=collection(data,'debts'),debt=c.section==='debts'?(c.action==='remove'?previous:next):debts[index(debts,c.parent)];await db.query('SELECT public.poc_finance_followups_apply($1,$2,$3,$4,$5)',[actor,c.caseId,c.mutationId,debt.id??debt.__sfCareIdentity,debtFollowUps(debt,c.section==='debts'&&c.action==='remove')]);}
  if(c.section==='cash')await cashDocumentation(db,actor,c.caseId,c.mutationId,c.action==='remove'?previous:next,c.action==='remove');
  if(c.section==='payments'&&(next.ausHandkasse||previous?.ausHandkasse)){const debt=collection(data,'debts')[index(collection(data,'debts'),c.parent)];await cashDocumentation(db,actor,c.caseId,c.mutationId,{...next,date:next.datum,amount:next.betrag,type:'ausgabe',recipient:debt.glaeubiger,purpose:next.hinweis,category:'Schuldenregulierung'},c.action==='remove'||!next.ausHandkasse);}
  if(c.section==='debts'&&c.action==='remove')for(const payment of Array.isArray(previous.payments)?previous.payments:[])if(payment.ausHandkasse)await cashDocumentation(db,actor,c.caseId,c.mutationId,payment,true);
  return {receipt:{caseId:c.caseId,mutationId:c.mutationId,revision:row.revision,status:'committed' as const,committedAt:new Date().toISOString(),operation:'finance.change.v1' as const,section:c.section,entry:row.entry},eventType:'case.finance.changed',event:{caseId:c.caseId,section:c.section,entry:row.entry,revision:row.revision}};
 });},
 async history(actor,id,before){await financeState(pool,actor,id);const bank=(await financeState(pool,actor,id)).bank_view;const {rows}=await pool.query('SELECT revision,section,entry,reason,actor,at,before_record,after_record FROM poc_finance_history WHERE case_id=$1 AND ($2=0 OR revision<$2) AND ($3 OR section<>\'accounts\') ORDER BY revision DESC LIMIT 20',[id,before,bank]);return rows.map(r=>({revision:r.revision,section:r.section,entry:r.entry,reason:r.reason,actor:r.actor,at:r.at.toISOString(),changes:financeSection(r.section).fields.flatMap(f=>{const before=at(r.before_record,f.key.split('.'))??null,after=at(r.after_record,f.key.split('.'))??null;return JSON.stringify(before)===JSON.stringify(after)?[]:[{label:f.label,before,after}];})}));},
 async snapshot(actor,c){return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'finance.snapshot.v1',payload:[c]},async db=>{
  const r=await financeState(db,actor,c.caseId);if(r.revision!==c.expectedRevision)throw conflict();
  // All amounts must be understood before issuing a versioned financial statement.
  for(const section of ['assets-begin','assets-end','debts-begin','debts-end'])if(Object.values(financeTotals(r.data,section)).some(v=>v===null))throw new Fault(422,'INVALID_INPUT','Unklare Vermögensbeträge vor dem Schnappschuss prüfen.');
  const id=randomUUID(),row=(await db.query('SELECT public.poc_finance_freeze($1,$2,$3,$4,$5,$6) revision',[actor,c.caseId,c.expectedRevision,id,c.day,c.label])).rows[0];if(!row.revision)throw conflict();
  return {receipt:{caseId:c.caseId,mutationId:c.mutationId,revision:row.revision,status:'committed' as const,committedAt:new Date().toISOString(),operation:'finance.snapshot.v1' as const,section:'snapshots',entry:id},eventType:'case.finance.snapshot',event:{caseId:c.caseId,snapshotId:id,revision:row.revision}};
 });},
 async snapshots(actor,id,before){await financeState(pool,actor,id);const {rows}=await pool.query('SELECT id,revision,day::text,label,data,at FROM poc_finance_snapshots WHERE case_id=$1 AND (NOT data ? \'bankPeriod\' OR public.poc_bank_report_visible($3,case_id)) AND ($2=\'\' OR id<nullif($2,\'\')::uuid) ORDER BY id DESC LIMIT 10',[id,before,actor]);return rows.map(r=>({...r,data:withBankAssets(r.data)})).map(r=>({...r.data.bankPeriod?{bankFrom:r.data.bankPeriod.from}:{},id:r.id,revision:r.revision,day:r.day,label:r.label,at:r.at.toISOString(),assets:{},totals:Object.fromEntries(['assets-begin','assets-end','debts-begin','debts-end'].map(s=>[s,financeTotals(r.data,s).total]))}));},
};}
