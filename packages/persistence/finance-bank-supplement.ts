import type {Pool,PoolClient} from 'pg';
import {normalizedIban,validIban,bankBatch} from '@betreuungsbuero/contracts/finance-bank';
import {uuidPattern} from '@betreuungsbuero/contracts/values';
import {rows} from '@betreuungsbuero/domain/finance-ledger';
import {bankImportIdentity,type BankImportPlan} from './finance-bank-import-project.ts';
import {canonical,digest} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
type Source={identity:string;plan:BankImportPlan};
type TargetAccount={providerKey:string;caseId:string;legacyId:string;entry:number;accountId:string;previous:Record<string,unknown>;next:Record<string,unknown>;transactions:BankImportPlan['accounts'][number]['transactions']};
type SupplementPlan={version:1;kind:'bank-supplement';baseCareIdentity:string;source:Source;targetIdentity:string;accounts:TargetAccount[];history:NonNullable<BankImportPlan['paymentHistory']>;changedCases:string[];summary:{accounts:number;newTransactions:number;existingTransactions:number;newHistory:number;existingHistory:number;archivedRows:number}};
export type BankSupplement={identity:string;plan:SupplementPlan};
const hashPattern=/^[a-f0-9]{64}$/;
const identity=(plan:SupplementPlan)=>digest(canonical(plan));
const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
function validate(source:Source){if(!hashPattern.test(source.identity)||bankImportIdentity(source.plan)!==source.identity||!source.plan.caseMapping)throw Error('FINANCE_IMPORT_SOURCE_CHANGED');}
async function transaction(db:PoolClient){
 await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await db.query("SET LOCAL lock_timeout='5s'");await assertDurability(db);
 const role=(await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.oid IN ('public.poc_cases'::regclass,'public.poc_bank_imports'::regclass) AND r.rolname=current_user")).rows[0];
 if(role.n!==2)throw Error('FINANCE_IMPORT_OWNER_REQUIRED');
 await db.query('SELECT pg_advisory_xact_lock(8016001)');
 // Lock every read/write participant, including the immutable identity bridge. Ordinary writers wait for this short transaction.
 await db.query('LOCK TABLE poc_cases,poc_legacy_cases,poc_bank_bindings,poc_bank_transactions,poc_bank_imports,poc_bank_import_accounts,poc_care_imports,poc_bank_legacy_orders IN EXCLUSIVE MODE');
}
async function inspect(db:PoolClient,source:Source,baseCareIdentity:string):Promise<BankSupplement>{
 validate(source);if(!hashPattern.test(baseCareIdentity)||(await db.query('SELECT 1 FROM poc_care_imports WHERE identity=$1',[baseCareIdentity])).rowCount!==1)throw Error('FINANCE_IMPORT_CARE_SOURCE_MISMATCH');
 const p=source.plan,caseIds=[...new Set([...p.accounts.map(a=>a.caseId),...(p.paymentHistory??[]).map(h=>h.caseId)])].sort();
 const current=(await db.query('SELECT c.id,c.revision,c.data,l.legacy_id,l.import_identity FROM poc_cases c JOIN poc_legacy_cases l ON l.case_id=c.id WHERE c.id=ANY($1::uuid[]) ORDER BY c.id',[caseIds])).rows;
 if(current.length!==caseIds.length||current.some(c=>c.import_identity!==baseCareIdentity||p.caseMapping!.filter(m=>m.caseId===c.id&&m.legacyId===c.legacy_id).length!==1))throw Error('FINANCE_IMPORT_CASE_MAPPING_CHANGED');
 const bindings=(await db.query('SELECT * FROM poc_bank_bindings ORDER BY provider_key')).rows;
 const accounts:TargetAccount[]=[],history:SupplementPlan['history']=[],changed=new Set<string>(),seen=new Set<string>(),snapshot:unknown[]=[current,bindings];
 const summary={accounts:p.accounts.length,newTransactions:0,existingTransactions:0,newHistory:0,existingHistory:0,archivedRows:p.archived.length};
 for(const a of p.accounts){
  const c=current.find(c=>c.id===a.caseId)!,iban=normalizedIban(a.originalAccount.iban);
  if(!validIban(iban)||seen.has(a.providerKey))throw Error('FINANCE_IMPORT_ASSIGNMENT_AMBIGUOUS');seen.add(a.providerKey);
  const matches=rows(c.data.banks).flatMap((v,entry)=>normalizedIban(v.iban)===iban?[{v,entry}]:[]);
  if(matches.length!==1)throw Error('FINANCE_IMPORT_ASSIGNMENT_AMBIGUOUS');const {v:previous,entry}=matches[0];
  if(previous.providerKey&&previous.providerKey!==a.providerKey)throw Error('FINANCE_IMPORT_ASSIGNMENT_CHANGED');
  const h=digest(canonical([baseCareIdentity,a.caseId,a.providerKey])),accountId=typeof previous.__sfCareIdentity==='string'?previous.__sfCareIdentity:`${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
  if(!uuidPattern.test(accountId)||accounts.some(a=>a.caseId===c.id&&a.entry===entry))throw Error('FINANCE_IMPORT_ASSIGNMENT_AMBIGUOUS');
  const binding=bindings.find(b=>b.provider_key===a.providerKey),occupied=bindings.find(b=>b.case_id===c.id&&b.account_id===accountId);
  if(binding&&(binding.case_id!==c.id||binding.account_id!==accountId)||occupied&&occupied.provider_key!==a.providerKey||previous.providerKey&&!binding)throw Error('FINANCE_IMPORT_ASSIGNMENT_CHANGED');
  const next={...previous,__sfCareIdentity:accountId,providerKey:a.providerKey},stored=(await db.query('SELECT source_id,data FROM poc_bank_transactions WHERE provider_key=$1 ORDER BY source_id',[a.providerKey])).rows;
  snapshot.push([a.providerKey,stored]);const byId=new Map(stored.map(t=>[t.source_id,t.data])),transactions:TargetAccount['transactions']=[],ids=new Set<string>();
  for(let i=0;i<a.transactions.length;i+=5000)bankBatch({providerAccountKey:a.providerKey,transactions:a.transactions.slice(i,i+5000)});
  for(const t of a.transactions){if(ids.has(t.id))throw Error('FINANCE_IMPORT_TRANSACTION_DUPLICATE');ids.add(t.id);const old=byId.get(t.id);
   if(old&&!same(old,t))throw Error('FINANCE_IMPORT_TRANSACTION_CONFLICT');if(old)summary.existingTransactions++;else transactions.push(t);
  }
  summary.newTransactions+=transactions.length;if(transactions.length||!same(previous,next))changed.add(c.id);
  accounts.push({providerKey:a.providerKey,caseId:c.id,legacyId:a.legacyId,entry,accountId,previous,next,transactions});
 }
 const oldHistory=(await db.query('SELECT key,kind,legacy_id,case_id,value FROM poc_bank_legacy_orders WHERE case_id=ANY($1::uuid[]) OR key=ANY($2::text[]) ORDER BY key',[caseIds,(p.paymentHistory??[]).map(h=>h.key)])).rows;
 snapshot.push(oldHistory);const oldByKey=new Map(oldHistory.map(h=>[h.key,h])),historyKeys=new Set<string>();
 for(const h of p.paymentHistory??[]){
  if(historyKeys.has(h.key))throw Error('FINANCE_IMPORT_ORDER_ID_DUPLICATE');historyKeys.add(h.key);
  const old=oldByKey.get(h.key);if(old&&!same([old.kind,old.legacy_id,old.case_id,old.value],[h.kind,h.legacyId,h.caseId,h.values]))throw Error('FINANCE_IMPORT_HISTORY_CONFLICT');
  if(old)summary.existingHistory++;else {history.push(h);changed.add(h.caseId);}
 }
 summary.newHistory=history.length;
 const plan:SupplementPlan={version:1,kind:'bank-supplement',baseCareIdentity,source,targetIdentity:digest(canonical(snapshot)),accounts,history,changedCases:[...changed].sort(),summary};
 return {identity:identity(plan),plan};
}
export async function prepareBankSupplement(pool:Pool,source:Source,baseCareIdentity:string){
 const db=await pool.connect();try{await transaction(db);const prepared=await inspect(db,source,baseCareIdentity);await db.query('COMMIT');return prepared;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
export async function applyBankSupplement(pool:Pool,prepared:BankSupplement,expectedIdentity:string){
 if(!hashPattern.test(expectedIdentity)||prepared.identity!==expectedIdentity||identity(prepared.plan)!==expectedIdentity)throw Error('FINANCE_IMPORT_PREVIEW_CHANGED');
 validate(prepared.plan.source);const db=await pool.connect(),p=prepared.plan;
 try{await transaction(db);
  const receipt=(await db.query('SELECT plan FROM poc_bank_imports WHERE identity=$1',[expectedIdentity])).rows[0];
  if(receipt){if(!same(receipt.plan,p))throw Error('FINANCE_IMPORT_RECEIPT_MISMATCH');await db.query('COMMIT');return {identity:expectedIdentity,status:'already-imported' as const,...p.summary};}
  const current=await inspect(db,p.source,p.baseCareIdentity);if(current.identity!==expectedIdentity)throw Error('FINANCE_IMPORT_TARGET_CHANGED');
  const expectedCases=(await db.query('SELECT id,revision,data FROM poc_cases WHERE id=ANY($1::uuid[]) ORDER BY id',[p.changedCases])).rows;
  for(const c of expectedCases){if(c.revision>=2147483647)throw Error('FINANCE_IMPORT_REVISION_EXHAUSTED');c.revision++;for(const a of p.accounts.filter(a=>a.caseId===c.id))c.data.banks[a.entry]=a.next;}
  for(const a of p.accounts){
   if(!same(a.previous,a.next)){await db.query('SELECT public.poc_finance_bind($1,$2,$3)',[a.caseId,a.previous,a.next]);await db.query('UPDATE poc_cases SET data=jsonb_set(data,$2::text[],$3) WHERE id=$1',[a.caseId,['banks',String(a.entry)],a.next]);}
   for(const t of a.transactions)await db.query('INSERT INTO poc_bank_transactions(provider_key,source_id,data) VALUES($1,$2,$3)',[a.providerKey,t.id,t]);
   await db.query('INSERT INTO poc_bank_import_accounts VALUES($1,$2,$3,$4,$5,$6)',[expectedIdentity,a.legacyId,a.caseId,a.accountId,a.previous,a.providerKey]);
  }
  for(const h of p.history)await db.query('INSERT INTO poc_bank_legacy_orders VALUES($1,$2,$3,$4,$5,$6)',[h.key,expectedIdentity,h.kind,h.legacyId,h.caseId,h.values]);
  await db.query('UPDATE poc_cases SET revision=revision+1 WHERE id=ANY($1::uuid[])',[p.changedCases]);
  await db.query('INSERT INTO poc_bank_imports VALUES($1,$2,$3,$4,clock_timestamp())',[expectedIdentity,p.source.plan.sourceIdentity,p.baseCareIdentity,JSON.stringify(p)]);
  // Read committed-to-be values back independently before the transaction can be acknowledged.
  for(const a of p.accounts){const rows=(await db.query('SELECT data FROM poc_bank_transactions WHERE provider_key=$1 AND source_id=ANY($2::text[]) ORDER BY source_id',[a.providerKey,a.transactions.map(t=>t.id)])).rows;
   if(!same(rows.map(r=>r.data).sort((a,b)=>a.id<b.id?-1:1),[...a.transactions].sort((a,b)=>a.id<b.id?-1:1)))throw Error('FINANCE_IMPORT_VERIFY_FAILED');}
  for(const h of p.history){const row=(await db.query('SELECT value FROM poc_bank_legacy_orders WHERE key=$1',[h.key])).rows[0];if(!same(row?.value,h.values))throw Error('FINANCE_IMPORT_VERIFY_FAILED');}
  const confirmedCases=(await db.query('SELECT id,revision,data FROM poc_cases WHERE id=ANY($1::uuid[]) ORDER BY id',[p.changedCases])).rows;if(!same(confirmedCases,expectedCases))throw Error('FINANCE_IMPORT_VERIFY_FAILED');
  await db.query('COMMIT');return {identity:expectedIdentity,status:'imported' as const,...p.summary};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
