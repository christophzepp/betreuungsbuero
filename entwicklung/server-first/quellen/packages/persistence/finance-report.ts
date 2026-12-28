import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {financeSection} from '@betreuungsbuero/contracts/finance';
import {validDay} from '@betreuungsbuero/contracts/values';
import type {FinanceReport} from '@betreuungsbuero/contracts/finance-report';
import {financeTemplateData} from '@betreuungsbuero/domain/finance-template';
import {accountingReport,withBankAssets} from '@betreuungsbuero/domain/finance-bank-report';
import {financeState} from './finance-read.ts';
import {rows,at,financeTotals,cashDelta,cents,decimal} from '@betreuungsbuero/domain/finance-ledger';
export async function financeReport(pool:Pool,actor:string,id:string,snapshot:string,kind:'assets'|'cash'|'accounting'):Promise<FinanceReport>{
 await financeState(pool,actor,id);
 const r=(await pool.query('SELECT s.*,s.day::text AS day_text FROM poc_finance_snapshots s JOIN poc_access a ON a.case_id=s.case_id AND a.actor=$1 WHERE s.case_id=$2 AND s.id=$3 AND (NOT s.data ? \'bankPeriod\' OR public.poc_bank_report_visible($1,s.case_id))',[actor,id,snapshot])).rows[0];if(!r)throw new Fault(404,'NOT_FOUND','Schnappschuss nicht verfügbar.');
 if(kind==='accounting')return accountingReport(financeTemplateData({snapshotId:snapshot,caseId:id,sourceRevision:r.revision,day:r.day_text,title:r.data.title??r.label},r.data),r.at.toISOString());
 if(kind==='assets')r.data=withBankAssets(r.data);
 const sections=kind==='assets'?['assets-begin','assets-end','debts-begin','debts-end']:['cash'];
 const tables:NonNullable<FinanceReport['tables']>=[];
 return {tables,id:snapshot,caseId:id,title:`${kind==='assets'?'Vermögensaufstellung':'Kassenbuch'} – ${r.data.title??r.label}`,revision:r.revision,day:r.day_text,capturedAt:r.at.toISOString(),sections:sections.map(s=>{
  const spec=financeSection(s);let list=rows(at(r.data,spec.path));if(list.length>5000)throw new Fault(422,'REPORT_LIMIT','Zu viele Positionen für einen Finanzbericht.');
  if(s==='cash')list=list.filter(v=>!validDay(v.date)||v.date<=r.day_text).map((v,i)=>({...v,date:v.date,index:i})).sort((a,b)=>String(a.date).localeCompare(String(b.date))||Number(a.index)-Number(b.index));
  let balance=0n,uncertain=false;const balances:string[]=[];
  const reportRows=list.map(v=>{const currency=String(v.currency||v.waehrung||'EUR'),fields=spec.fields.filter(f=>!['interval','receiptVersion'].includes(f.key)).map(f=>`${f.label.replace('in EUR','in '+currency)}: ${f.kind==='money'&&cents(at(v,f.key.split('.')))!==null?decimal(cents(at(v,f.key.split('.')))!) : String(at(v,f.key.split('.'))??'')}`);
   if(s==='cash'){const amount=cashDelta(v);if(amount===null||!validDay(v.date))uncertain=true;else balance+=amount;balances.push(uncertain?'ungeklärt':decimal(balance));fields.push('Saldo: '+(uncertain?'ungeklärt':decimal(balance)+' EUR'));}return fields;});
  const total='Summe: '+(s==='cash'?(uncertain?'ungeklärt':decimal(balance)+' EUR'):Object.values(financeTotals(r.data,s)).map(v=>v===null?'ungeklärt':v+' EUR').join(' / '));
  const fields=spec.fields;
  tables.push({title:spec.label,columns:['Originalkennung','Stabile Referenz','Währung',...fields.map(f=>f.label.replace(' in EUR','')),...(s==='cash'?['Laufender Saldo in EUR']:[])],rows:list.map((v,i)=>[String(v.id??''),String(v.__sfCareIdentity??''),String(v.currency??v.waehrung??'EUR'),...fields.map(f=>{const raw=at(v,f.key.split('.'));return f.kind==='money'?(cents(raw)===null?'ungeklärt: '+String(raw??''):decimal(cents(raw)!)):String(raw??'');}),...(s==='cash'?[balances[i]]:[])]),total});
  return {title:spec.label,rows:reportRows,total};
 })};
}
