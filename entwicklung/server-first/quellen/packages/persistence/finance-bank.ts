import {HibiscusReview,StatementReview,type HibiscusDecisions} from '@betreuungsbuero/contracts/finance-statement';
import {compareSources} from './finance-file-match.ts';
import type {OfficeBankHistory,OfficeBankHistoryRow} from '@betreuungsbuero/contracts/finance-legacy-orders';
import type {Cell} from '@betreuungsbuero/contracts/migration';
import {validIban} from '@betreuungsbuero/contracts/finance-bank';
import {cents,decimal} from '@betreuungsbuero/domain/finance-ledger';
import {canonical,digest,scalar} from './migration-values.ts';
import {databaseFault} from './occ.ts';
import type {Pool,PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {bankBatch,type BankBatch} from '@betreuungsbuero/contracts/finance-bank';
import type {FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import type {BankSyncCommand,FinanceRepository} from '@betreuungsbuero/application/finance';
import {collection,index} from '@betreuungsbuero/domain/finance-ledger';
import {financeState,revisionBound} from './finance-read.ts';
import {commitMutation} from './mutation.ts';
export async function bankAccount(pool:Pool|PoolClient,actor:string,id:string,entry:string,write=false){
 const r=await financeState(pool,actor,id,'accounts');if(write&&(!r.can_write||!r.bank_manage))throw new Fault(403,'WRITE_FORBIDDEN','Banksynchronisierung ist nicht erlaubt.');const list=collection(r.data,'accounts'),account=list[index(list,revisionBound(entry,r.revision))];
 if(typeof account.providerKey!=='string'||!account.providerKey)throw new Fault(422,'INVALID_INPUT','Zuerst eine eindeutige Anbieter-Kontokennung zuordnen.');
 const binding=(await pool.query('SELECT * FROM poc_bank_bindings WHERE provider_key=$1 AND case_id=$2 AND account_id=$3',[account.providerKey,id,account.__sfCareIdentity])).rows[0];if(!binding)throw new Fault(409,'KEY_REUSED','Die Kontozuordnung ist nicht bestätigt.');
 const direct=!!account.fintsIban||account.providerKey.startsWith('fints:');
 return {providerAccountKey:account.providerKey,revision:r.revision,direct};
}
export async function savedWindow(pool:Pool,actor:string,id:string,entry:string,window:{from:string;through:string},write=true,offset=0){
 const {providerAccountKey}=await bankAccount(pool,actor,id,entry,write);
 // Only the bank reconciliation sees the FinTS identity. Historical views
 // continue to show the original booking with its unmodified source fields.
 const {rows}=await pool.query(`SELECT coalesce(l.incoming,t.data) AS data FROM poc_bank_transactions t
  LEFT JOIN poc_fints_booking_links l ON $6 AND l.provider_key=t.provider_key AND l.source_id=t.source_id
  JOIN poc_bank_bindings b ON b.provider_key=t.provider_key
  JOIN poc_access a ON a.case_id=b.case_id AND a.actor=$1 AND (NOT $6 OR a.can_write)
  JOIN poc_bank_grants g ON g.actor=a.actor AND g.can_view AND (NOT $6 OR g.can_manage)
  WHERE b.case_id=$2 AND t.provider_key=$3 AND t.data->>'bookingDate' BETWEEN $4 AND $5
  ORDER BY t.data->>'bookingDate' DESC,t.source_id COLLATE "C" LIMIT $7 OFFSET $8`,[actor,id,providerAccountKey,window.from,window.through,write,write?50001:101,write?0:offset]);
 if(rows.length>50000)throw new Fault(422,'REPORT_LIMIT','Bitte den Zeitraum für den Buchungsabgleich aufteilen.');
 return rows.map(t=>t.data);
}
export async function bankTransactions(pool:Pool,actor:string,id:string,entry:string,after:string){
 const {providerAccountKey}=await bankAccount(pool,actor,id,entry);const {rows}=await pool.query('SELECT t.data FROM poc_bank_transactions t JOIN poc_bank_bindings b ON b.provider_key=t.provider_key JOIN poc_access a ON a.case_id=b.case_id AND a.actor=$3 JOIN poc_bank_grants g ON g.actor=a.actor AND g.can_view WHERE b.case_id=$4 AND t.provider_key=$1 AND t.source_id>$2 COLLATE "C" ORDER BY t.source_id COLLATE "C" LIMIT 100',[providerAccountKey,after,actor,id]);return rows.map(r=>r.data);
}
export async function bankSync(pool:Pool,actor:string,c:BankSyncCommand,value:BankBatch,links:Parameters<FinanceRepository['bankSync']>[3]=[],references:Parameters<FinanceRepository['bankSync']>[4]=[],review?:HibiscusDecisions){
 const batch=bankBatch(value);
 if(links.length)bankBatch({providerAccountKey:batch.providerAccountKey,transactions:links.map(l=>l.incoming)});
 return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'finance.sync.v1',payload:references.length?[c,batch,links,references]:links.length?[c,batch,links]:[c]},async db=>{
  let transactions=batch.transactions;
  let hibiscusLinks:NonNullable<typeof links>=[];
  if(batch.providerAccountKey.startsWith('hibiscus:')&&transactions.length&&transactions.every(t=>t.id.startsWith('hx:'))){
   // A previous FinTS or statement booking keeps its identity. Match at most
   // once per provider. Re-read the provider on each review, never trust submitted booking fields.
   const current=await bankAccount(db,actor,c.caseId,c.entry,true);
   if(current.revision!==c.expectedRevision||current.direct||current.providerAccountKey!==batch.providerAccountKey)throw stale();
   const hash=digest(canonical(batch));
   if(review&&hash!==review.digest)throw new Fault(409,'FINANCE_CONFLICT','Hibiscus hat den Auszug geändert. Bitte Abgleich neu beginnen.');
   const {rows}=await db.query(`SELECT t.data,h.incoming,f.incoming AS direct FROM poc_bank_transactions t
    JOIN poc_bank_bindings b USING(provider_key) JOIN poc_access a ON a.case_id=b.case_id AND a.actor=$1 AND a.can_write
    JOIN poc_bank_grants g ON g.actor=a.actor AND g.can_view AND g.can_manage
    LEFT JOIN poc_hibiscus_links h ON h.provider_key=t.provider_key AND h.source_id=t.source_id
    LEFT JOIN poc_fints_booking_links f ON f.provider_key=t.provider_key AND f.source_id=t.source_id
    WHERE b.case_id=$2 AND t.provider_key=$3 AND (t.data->>'bookingDate'=ANY($4::text[])
      OR t.source_id=ANY($5::text[]) OR h.incoming_id=ANY($5::text[]))
    ORDER BY t.source_id COLLATE "C" LIMIT 50001`,[actor,c.caseId,batch.providerAccountKey,
      [...new Set(transactions.map(t=>t.bookingDate))],transactions.map(t=>t.id)]);
   try{
    const matched=compareSources(review??{},{format:'hx',transactions},rows);
    transactions=matched.rows;hibiscusLinks=matched.links;
   }catch(e){if(e instanceof StatementReview)throw new HibiscusReview(e.incoming,e.candidates,hash);throw e;}
  }
  const row=(await db.query('SELECT public.poc_finance_bank_sync($1,$2,$3,$4,$5) revision',[actor,c.caseId,c.expectedRevision,batch.providerAccountKey,JSON.stringify(transactions)])).rows[0];
  if(!row.revision)throw new Fault(412,'REVISION_CONFLICT','Die Kontozuordnung oder der Fall wurde inzwischen geändert. Bitte erneut prüfen.');
  if(hibiscusLinks.length)await db.query('SELECT public.poc_hibiscus_link($1,$2,$3,$4,$5)',
    [actor,c.caseId,c.entry,row.revision,JSON.stringify(hibiscusLinks)]);
  if(links.length)await db.query('SELECT public.poc_fints_link($1,$2,$3,$4,$5,$6)',
   [actor,c.caseId,c.entry,row.revision,batch.providerAccountKey,JSON.stringify(links)]);
  if(references.length)await db.query('SELECT public.poc_bank_references_save($1,$2,$3,$4,$5)',
   [actor,c.caseId,c.entry,row.revision,JSON.stringify(references)]);
  const receipt:FinanceReceipt={caseId:c.caseId,mutationId:c.mutationId,revision:row.revision,status:'committed',committedAt:new Date().toISOString(),operation:'finance.sync.v1',section:'accounts',entry:c.entry};
  return {receipt,eventType:'case.finance.bank-synced',event:{caseId:c.caseId,revision:row.revision,section:'accounts'}};
 });
}

function restoreFault(error:unknown){
 const code=(error as {code?:string}).code;
 if(code==='P0461')return new Fault(409,'FINANCE_CONFLICT','Zuerst offene und eingereichte Zahlungen oder ungeklärte Daueraufträge für dieses Konto prüfen und abschließen.');
 if(code==='P0460')return new Fault(409,'FINANCE_CONFLICT','Eine frühere Hibiscus-Zuordnung für dieses Konto ist nicht eindeutig belegt.');
 return databaseFault(error);
}
const stale=()=>new Fault(412,'REVISION_CONFLICT','Das Konto wurde inzwischen geändert. Bitte neu prüfen.');
export async function hibiscusCandidate(pool:Pool,actor:string,c:BankSyncCommand){
 try{
  const result=await pool.query('SELECT public.poc_hibiscus_return($1,$2,$3,$4) candidate',[actor,c.caseId,c.entry,c.expectedRevision]);
  if(!result.rows[0].candidate)throw stale();
  return result.rows[0].candidate as {providerAccountKey:string;iban:string};
 }catch(e){throw restoreFault(e);}
}
export async function restoreHibiscus(pool:Pool,actor:string,c:BankSyncCommand,verified?:{providerAccountKey:string;iban:string}){
 try{
  return await commitMutation<FinanceReceipt>(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'finance.change.v1',
   payload:['restore-hibiscus',c.caseId,c.entry,c.expectedRevision]},async db=>{
   if(!verified)throw stale();
   const {rows}=await db.query('SELECT public.poc_hibiscus_return($1,$2,$3,$4,$5,$6,$7) revision',
    [actor,c.caseId,c.entry,c.expectedRevision,c.mutationId,verified.providerAccountKey,verified.iban]);
   const revision=rows[0].revision;if(!revision)throw stale();
   return {receipt:{caseId:c.caseId,mutationId:c.mutationId,revision,status:'committed',committedAt:new Date().toISOString(),
     operation:'finance.change.v1',section:'accounts',entry:c.entry},
    eventType:'case.finance.changed',event:{caseId:c.caseId,section:'accounts',entry:c.entry,revision}};
  });
 }catch(e){throw restoreFault(e);}
}

type HistoricRow=Omit<OfficeBankHistoryRow,'amount'>&{amount:Cell|null;cents:string|null};
export async function officeBankHistory(pool:Pool,actor:string,offset:number):Promise<OfficeBankHistory>{
 try{
  const {rows}=await pool.query('SELECT public.poc_hibiscus_office_history($1,$2) items',[actor,offset]);
  const all=rows[0].items as HistoricRow[];
  const items=all.slice(0,50).filter(r=>validIban(r.iban)).map(({amount,cents:units,...row})=>{
   const n=units&&/^-?\d{1,20}$/.test(units)?BigInt(units):amount?
    cents(amount.type==='real'?Buffer.from(amount.value,'hex').readDoubleBE():scalar(amount)):null;
   return {...row,amount:n===null?null:decimal(n)};
  });
  return {items,next:all.length>50?String(offset+50):null};
 }catch(e){if((e as {code?:string}).code==='P0403')throw new Fault(403,'WRITE_FORBIDDEN','Keine Berechtigung für das Bankarchiv des Büros.');
  throw databaseFault(e);}
}
