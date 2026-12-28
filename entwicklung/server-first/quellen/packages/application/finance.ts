import {bankReports} from './finance-bank-report.ts';
export type {BankReports} from './finance-bank-report.ts';
import {debtBanking} from './finance-bank-debt.ts';
export {debtPlan,type DebtBankRepository,type DebtDraft,type DebtAllocation,type DebtOptions,type DebtAttribution} from './finance-bank-debt.ts';
import {debtProposal} from '@betreuungsbuero/domain/finance-proposal';
import {proposalSource,type DebtAnalysisPort} from '@betreuungsbuero/contracts/finance-proposal';
import {bankOrders} from './finance-orders.ts';
import {statementCommand} from '@betreuungsbuero/contracts/finance-statement';
import {paymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {paymentQr,paymentXml} from '@betreuungsbuero/domain/finance-payment';
import {parseDebtImport} from '@betreuungsbuero/contracts/finance-import';
import type {FinanceRepository,BankProvider,BankSyncCommand,SnapshotCommand} from './finance-ports.ts';
import {financeAssignments} from './finance-assignment.ts';
import {financeQuery,type FinanceQuery} from '@betreuungsbuero/contracts/finance-query';
import type {FinanceReport,FinanceExportFormat} from '@betreuungsbuero/contracts/finance-report';
import {parseFinance,financeSection,financeInvalid,financeTarget,type FinanceCommand,type FinancePage,type FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {validDay,maxRevision} from '@betreuungsbuero/contracts/values';
import {actorId,resourceId} from './access.ts';
import {Fault} from '@betreuungsbuero/contracts';
import {providerAccounts,validIban,bankWindow,bankBatch,type BankBatch,type BankTransaction,type ProviderAccount} from '@betreuungsbuero/contracts/finance-bank';
export type {FinanceRepository,BankProvider,BankSyncCommand,SnapshotCommand,FinanceSnapshot,FinanceHistory} from './finance-ports.ts';
type BankPeriod=(report:FinanceReport,format:'pdf'|'csv')=>Promise<{bytes:Uint8Array;archive:boolean}>;
export function finance(repo:FinanceRepository,provider?:BankProvider,render?:(report:FinanceReport)=>Promise<Uint8Array>,exportTable?:(report:FinanceReport,format:FinanceExportFormat)=>Promise<Uint8Array>,analysis?:DebtAnalysisPort,period?:BankPeriod){return {
 hasAccountProvider:!!provider?.listAccounts,
 ...financeAssignments(repo,provider),
 async invoiceText(actor:string|null,id:string,version:string){
  if(!analysis)throw new Fault(503,'FINANCE_UNAVAILABLE','Dokumentanalyse ist nicht eingerichtet.');
  await repo.read(actorId(actor),resourceId(id),'accounts','','','0',financeQuery());
  return analysis.readText(actorId(actor),id,resourceId(version));
 },
 bankPeriod:period?(actor:string|null,report:FinanceReport,format:'pdf'|'csv')=>{actorId(actor);return period(report,format);}:undefined,
 async bankOutput(actor:string|null,report:FinanceReport,format:'pdf'|'csv'){
  actorId(actor);
  if(format==='pdf'&&render)return render(report);
  if(format==='csv'&&exportTable)return exportTable(report,'csv');
  throw new Fault(503,'FINANCE_UNAVAILABLE','Bankausgabe ist nicht eingerichtet.');
 },
 ...debtBanking(repo.debtBanking),
 ...bankReports(repo.bankReports),
 officeBankHistory(actor:string|null,cursor=''){
  if(cursor&&!/^[1-9]\d{0,7}$/.test(cursor))throw financeInvalid();
  return repo.officeBankHistory(actorId(actor),Number(cursor));
 },
 legacyOrders:(actor:string|null,id:string,cursor='')=>{if(cursor.length>2000)throw financeInvalid();return repo.legacyOrders(actorId(actor),resourceId(id),cursor);},
 template:(actor:string|null,id:string,snapshot:string)=>repo.template(actorId(actor),resourceId(id),resourceId(snapshot)),
 ...bankOrders(repo.orders,provider?.submitOrders),
 async proposeDebt(actor:string|null,id:string,version:string,text?:string){const who=actorId(actor);resourceId(id);resourceId(version);await repo.proposalDocument(who,id,version);if(text===undefined){if(!analysis)throw new Fault(503,'FINANCE_UNAVAILABLE','Dokumenttexterkennung ist noch nicht eingerichtet.');text=await analysis.readText(who,id,version);}proposalSource(version,text);await repo.proposalDocument(who,id,version);return debtProposal(version,text);},
 importStatement:(actor:string|null,c:unknown)=>repo.importStatement(actorId(actor),statementCommand(c)),
 async paymentFile(actor:string|null,id:string,draft:unknown,format:string){await repo.read(actorId(actor),resourceId(id),'debts','','','0',financeQuery({}));if(!['qr','xml'].includes(format))throw financeInvalid();const value=paymentDraft(draft,format==='xml');return format==='xml'?paymentXml(value):paymentQr(value);},
 debtSources:(actor:string|null,id:string)=>repo.debtSources(actorId(actor),resourceId(id)),
 importDebt:(actor:string|null,command:unknown)=>repo.importDebt(actorId(actor),parseDebtImport(command)),
 overview(actor:string|null,query:unknown={},after=''){if(after&&!/^[0-9a-f-]{36}:[1-9][0-9]{0,8}$/i.test(after))throw financeInvalid();if(after)resourceId(after.split(':')[0]);return repo.overview(actorId(actor),financeQuery(query),after);},
 async table(actor:string|null,id:string,snapshot:string,kind:'assets'|'cash'|'accounting',format:FinanceExportFormat){const report=await repo.report(actorId(actor),resourceId(id),resourceId(snapshot),kind);if(!exportTable)throw new Fault(503,'FINANCE_UNAVAILABLE','Tabellenausgabe ist nicht eingerichtet.');return exportTable(report,format);},
 report:(actor:string|null,id:string,snapshot:string,kind:'assets'|'cash'|'accounting')=>repo.report(actorId(actor),resourceId(id),resourceId(snapshot),kind),
 async pdf(actor:string|null,id:string,snapshot:string,kind:'assets'|'cash'|'accounting'){const report=await repo.report(actorId(actor),resourceId(id),resourceId(snapshot),kind);if(!render)throw new Fault(503,'FINANCE_UNAVAILABLE','PDF-Ausgabe ist nicht eingerichtet.');return render(report);},
 transactions:(actor:string|null,id:string,entry:string,after='')=>{if(!financeTarget(entry)||typeof after!=='string'||after.length>200)throw financeInvalid();return repo.bankTransactions(actorId(actor),resourceId(id),entry,after);},
 async bookingHistory(actor:string|null,id:string,entry:string,window:unknown,cursor=''){
  if(!financeTarget(entry)||cursor&&!/^[1-9][0-9]{0,8}$/.test(cursor))throw financeInvalid();
  const start=Number(cursor),rows=await repo.bankWindow(actorId(actor),resourceId(id),entry,bankWindow(window),false,start);
  return {rows:rows.slice(0,100),next:rows.length>100?String(start+100):null};
 },
 async restoreHibiscus(actor:string|null,c:BankSyncCommand){
  const who=actorId(actor);resourceId(c.caseId);resourceId(c.mutationId);
  if(Object.keys(c).sort().join(',')!=='caseId,entry,expectedRevision,mutationId'||!financeTarget(c.entry)||!c.entry.startsWith('ref:')||
    !Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision)throw financeInvalid();
  await repo.bankAccount(who,c.caseId,c.entry,true);
  try{await repo.receipt(who,c.caseId,c.mutationId);return await repo.restoreHibiscus(who,c);}
  catch(e){if(!(e instanceof Fault)||e.status!==404)throw e;}
  if(!provider?.listAccounts)throw new Fault(503,'FINANCE_UNAVAILABLE','Die Administration muss den bisherigen Hibiscus-Zugang einrichten.');
  const known=await repo.hibiscusCandidate(who,c);
  const match=providerAccounts(await provider.listAccounts()).filter(a=>a.iban===known.iban||a.providerAccountKey===known.providerAccountKey);
  if(!validIban(known.iban)||match.length!==1||match[0].currency!=='EUR'||match[0].iban!==known.iban||match[0].providerAccountKey!==known.providerAccountKey)
   throw new Fault(409,'FINANCE_CONFLICT','Die frühere Hibiscus-Kennung und die IBAN sind nicht eindeutig bestätigt. FinTS bleibt aktiv.');
  return repo.restoreHibiscus(who,c,known);
 },
 async sync(actor:string|null,c:BankSyncCommand,review?:import('@betreuungsbuero/contracts/finance-statement').HibiscusDecisions){
  if(review&&(!/^[a-f0-9]{64}$/.test(review.digest)||!Array.isArray(review.decisions)||review.decisions.length>5000||
    review.decisions.some(v=>typeof v!=='string'||!v||v.length>200)))throw financeInvalid();
  const who=actorId(actor);resourceId(c.caseId);resourceId(c.mutationId);if(Object.keys(c).filter(k=>k!=='window').sort().join(',')!=='caseId,entry,expectedRevision,mutationId'||!financeTarget(c.entry)||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision)throw financeInvalid();
  if(c.window!==undefined)bankWindow(c.window);
  const account=await repo.bankAccount(who,c.caseId,c.entry,true);
  try{const receipt=await repo.receipt(who,c.caseId,c.mutationId);if(receipt.operation!=='finance.sync.v1'||receipt.entry!==c.entry)throw new Fault(409,'KEY_REUSED','Vorgangskennung bereits belegt.');return repo.bankSync(who,c,{providerAccountKey:account.providerAccountKey,transactions:[]});}catch(error){if(!(error instanceof Fault)||error.status!==404)throw error;}
  if(account.direct)throw financeInvalid('Dieses Konto wird im direkten Onlinebanking synchronisiert.');
  if(!provider)throw new Fault(503,'FINANCE_UNAVAILABLE','Der Bankanbieter ist noch nicht eingerichtet.');
  if(account.revision!==c.expectedRevision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert.');
  // No network call while holding a database transaction; the binding and rights are checked again at commit.
  const batch=bankBatch(await provider.readTransactions(account.providerAccountKey,c.window));if(batch.providerAccountKey!==account.providerAccountKey)throw financeInvalid('Der Anbieter hat einen anderen Kontoauszug geliefert.');
  if(c.window&&batch.transactions.some(t=>t.bookingDate<c.window!.from||t.bookingDate>c.window!.through))throw financeInvalid('Der Anbieter hat Buchungen außerhalb des gewählten Zeitraums geliefert.');
  return repo.bankSync(who,c,batch,undefined,undefined,review);
 },
 read(actor:string|null,id:string,section:string,parent='',entry='',cursor='0',query:unknown={}){
  financeSection(section);for(const value of [parent,entry,cursor]){const [target,rev,...rest]=value.split('@');if(rest.length||rev!==undefined&&!/^[1-9][0-9]{0,9}$/.test(rev)||target&&!['new'].includes(target)&&!financeTarget(target))throw financeInvalid();}
  if(section==='payments'?!parent:!!parent)throw financeInvalid();return repo.read(actorId(actor),resourceId(id),section,parent,entry,cursor,financeQuery(query));
 },
 change(actor:string|null,c:unknown){
  const command=parseFinance(c);
  if(command.section==='accounts'&&('fintsIban' in command.changes||String(command.changes.providerKey??'').startsWith('fints:')))throw financeInvalid('FinTS-Zuordnungen werden im Onlinebanking bestätigt.');
  return repo.change(actorId(actor),command);
 },
 receipt:(actor:string|null,id:string,mutation:string)=>repo.receipt(actorId(actor),resourceId(id),resourceId(mutation)),
 history:(actor:string|null,id:string,before=0)=>{if(!Number.isSafeInteger(before)||before<0)throw financeInvalid();return repo.history(actorId(actor),resourceId(id),before);},
 snapshot(actor:string|null,c:SnapshotCommand){
  const who=actorId(actor);if(Object.keys(c).sort().join(',')!=='caseId,day,expectedRevision,label,mutationId'||!validDay(c.day)||typeof c.label!=='string'||!c.label.trim()||c.label.length>200||c.label.includes('\0')||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision)throw financeInvalid();
  return repo.snapshot(who,{...c,caseId:resourceId(c.caseId),mutationId:resourceId(c.mutationId)});
 },
 snapshots:(actor:string|null,id:string,before='')=>repo.snapshots(actorId(actor),resourceId(id),before?resourceId(before):''),
};}
export type Finance=ReturnType<typeof finance>;

export type {AssignmentCommand} from './finance-assignment.ts';
