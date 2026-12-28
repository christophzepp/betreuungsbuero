import {databaseFault} from './occ.ts';
import {debtWarnings,debtPayoff} from '@betreuungsbuero/domain/finance-deadlines';
import type {FinanceQuery} from '@betreuungsbuero/contracts/finance-query';
import {financeMatches} from '@betreuungsbuero/domain/finance-filter';
import type {Pool,PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {financeSection,type FinancePage} from '@betreuungsbuero/contracts/finance';
import {requireCaseGrant} from '@betreuungsbuero/application/access';
import {at,object,collection,index,set,financeTotals,cashReview} from '@betreuungsbuero/domain/finance-ledger';
export async function financeState(db:Pool|PoolClient,actor:string,id:string,section='cash'){
 try{const row=(await db.query(`SELECT c.title,c.revision,(a.can_write AND public.poc_case_capability($1,'editCases') AND public.poc_case_capability($1,'editFinance')) can_write,coalesce(b.can_view,false) bank_view,coalesce(b.can_manage,false) bank_manage,public.poc_finance_snapshot($1,$2) AS data FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 LEFT JOIN poc_bank_grants b ON b.actor=$1 WHERE c.id=$2 AND public.poc_catalog_case(c.id) AND public.poc_case_capability($1,'viewCases')`,[actor,id])).rows[0];
 requireCaseGrant(row);if(section==='accounts'&&!row.bank_view)throw new Fault(403,'WRITE_FORBIDDEN','Für Bankdaten fehlt die Berechtigung.');return row;}catch(error){if((error as {code?:string})?.code==='P0403')throw new Fault(403,'WRITE_FORBIDDEN','Für die Finanzdaten fehlt die Berechtigung.');throw databaseFault(error);}
}
export function revisionBound(value:string,revision:number){const [entry,rev]=value.split('@');if(rev!==undefined&&Number(rev)!==revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Bitte den aktuellen Stand vergleichen.');return entry;}
export async function financeRead(db:Pool|PoolClient,actor:string,id:string,section:string,parent:string,entry:string,cursor:string,query:FinanceQuery):Promise<FinancePage>{
 const r=await financeState(db,actor,id,section),spec=financeSection(section),target=revisionBound(entry,r.revision),p=revisionBound(parent,r.revision),offset=Number(revisionBound(cursor,r.revision));
 if(!Number.isSafeInteger(offset)||offset<0)throw new Fault(422,'INVALID_INPUT','Ungültige Seite.');
 const list=collection(r.data,section,p),raw=target==='new'?{}:target?list[index(list,target)]:null;
 const ref=(i:number)=>typeof list[i].__sfCareIdentity==='string'&&list.filter(x=>x.__sfCareIdentity===list[i].__sfCareIdentity).length===1?'ref:'+list[i].__sfCareIdentity:`${i}@${r.revision}`;
 const document=typeof raw?.receiptVersion==='string'?(await db.query("SELECT d.document_id FROM poc_document_versions d JOIN poc_access a ON a.case_id=d.case_id AND a.actor=$1 WHERE d.case_id=$2 AND d.id::text=$3 AND public.poc_case_capability($1,'viewDocuments')",[actor,id,raw.receiptVersion])).rows[0]?.document_id:undefined;
 const readOnly=raw?.source==='schuldenregulierung'||raw?.source==='bank-provider';
 const selected=list.map((value,i)=>({value,i})).filter(({value})=>financeMatches(value,section,query));
 const selection=structuredClone(r.data);if(section==='payments')selection.schuldenregulierung[index(selection.schuldenregulierung,p)].payments=selected.map(v=>v.value);else set(selection,spec.path,selected.map(v=>v.value));
 const receiptChoices=raw&&section!=='accounts'?(await db.query(`SELECT d.id AS "documentId",v.id AS "versionId",v.spec->>'filename' filename FROM poc_documents d JOIN poc_document_versions v ON v.id=d.head JOIN poc_access a ON a.case_id=d.case_id AND a.actor=$1 WHERE d.case_id=$2 AND public.poc_case_capability($1,'viewDocuments') AND v.state='available' AND ($3::uuid IS NULL OR d.id>$3) ORDER BY d.id LIMIT 26`,[actor,id,query.receiptAfter||null])).rows:[];
 const moreReceipts=receiptChoices.length>25;if(moreReceipts)receiptChoices.pop();
 const cashHints=section!=='cash'||target==='new'?[]:raw?cashReview(raw):selected.slice(offset,offset+25).flatMap(({value,i})=>{
  const issues=cashReview(value);
  return issues.length?['Buchung '+(i+1)+' · '+issues.join(' ')]:[];
 });
 const warnings=section==='debts'?selected.flatMap(({value})=>debtWarnings(value).map(w=>String(value.glaeubiger||'Schuld')+': '+w)).slice(0,50):cashHints;let payoff='';if(section==='debts'&&raw?.fristLinked)try{payoff=debtPayoff(raw);}catch{warnings.push('Bezugsdatum und Ratenende prüfen.');}
 return {warnings,payoff,caseId:id,title:r.title,revision:r.revision,canWrite:r.can_write&&!readOnly&&(section!=='accounts'||r.bank_manage),section,parent:p?`${p.split('@')[0]}@${r.revision}`:'',fields:spec.fields.filter(f=>f.key!=='fintsIban'),items:raw?[]:selected.slice(offset,offset+25).map(({value:v,i})=>({entry:ref(i),label:spec.fields.map(f=>at(v,f.key.split('.'))).filter(v=>(typeof v==='string'||typeof v==='number')&&String(v).trim()).slice(0,3).join(' · ').slice(0,240)||`Eintrag ${offset+i+1}`})),record:raw?{entry:target,legacyId:typeof raw.id==='string'?raw.id:null,readOnly,...(document?{receiptDocumentId:document}:{}),values:Object.fromEntries(spec.fields.map(f=>[f.key,at(raw,f.key.split('.'))??null]))}:null,total:selected.length,next:!raw&&offset+25<selected.length?`${offset+25}@${r.revision}`:null,totals:financeTotals(r.data,section,p),query,selectionTotals:financeTotals(selection,section,p),allCount:list.length,receiptChoices,receiptNext:moreReceipts?receiptChoices.at(-1).documentId:null};
}
