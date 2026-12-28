import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {prepareCareImport} from './care-import-source.ts';
import {projectBankImport,bankImportIdentity,type BankImportPlan} from './finance-bank-import-project.ts';
import {canonical} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
export async function prepareBankImport(pool:Pool,options:Parameters<typeof prepareCareImport>[1]){
  const care=await prepareCareImport(pool,{...options,includeBankArchive:true}),plan=projectBankImport(care,care.bankRows??[]);
  return {identity:bankImportIdentity(plan),plan};
}
export async function applyBankImport(pool:Pool,prepared:{identity:string;plan:BankImportPlan},expectedIdentity:string){
  if(!/^[a-f0-9]{64}$/.test(expectedIdentity)||prepared.identity!==expectedIdentity||bankImportIdentity(prepared.plan)!==expectedIdentity)throw new Error('FINANCE_IMPORT_PREVIEW_CHANGED');
  const db=await pool.connect(),p=prepared.plan;
  try{
    await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await db.query("SET LOCAL lock_timeout='5s'");await assertDurability(db);
    const owner=(await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.oid IN ('public.poc_cases'::regclass,'public.poc_bank_imports'::regclass) AND r.rolname=current_user")).rows[0];if(owner.n!==2)throw new Error('FINANCE_IMPORT_OWNER_REQUIRED');
    await db.query('SELECT pg_advisory_xact_lock(8016001)');await db.query('LOCK TABLE poc_cases,poc_bank_bindings,poc_bank_transactions,poc_bank_imports,poc_care_imports,poc_bank_legacy_orders IN EXCLUSIVE MODE');
    const summary={identity:expectedIdentity,accounts:p.accounts.length,transactions:p.accounts.reduce((n,a)=>n+a.transactions.length,0),archivedRows:p.archived.length,paymentHistory:(p.paymentHistory??[]).length};
    if((await db.query('SELECT 1 FROM poc_bank_imports WHERE identity=$1',[expectedIdentity])).rowCount){await db.query('COMMIT');return {...summary,status:'already-imported' as const};}
    if(!(await db.query('SELECT 1 FROM poc_care_imports WHERE identity=$1 AND source_identity=$2',[p.careIdentity,p.sourceIdentity])).rowCount)throw new Error('FINANCE_IMPORT_CARE_SOURCE_MISMATCH');
    if((await db.query('SELECT 1 FROM poc_bank_bindings UNION ALL SELECT 1 FROM poc_bank_imports LIMIT 1')).rowCount)throw new Error('FINANCE_IMPORT_TARGET_NOT_EMPTY');
    for(const a of p.accounts){
      const current=(await db.query('SELECT c.data,c.revision FROM poc_cases c JOIN poc_legacy_cases l ON l.case_id=c.id AND l.import_identity=$2 WHERE c.id=$1',[a.caseId,p.careIdentity])).rows[0];
      const account=current?.data.banks?.[a.entry];if(!account||current.revision!==1||canonical(account)!==canonical(a.originalAccount))throw new Error('FINANCE_IMPORT_CASE_CHANGED');
      const identity=typeof account.__sfCareIdentity==='string'?account.__sfCareIdentity:randomUUID();
      const value={...account,__sfCareIdentity:identity,providerKey:a.providerKey};
      await db.query('SELECT public.poc_finance_bind($1,NULL,$2)',[a.caseId,value]);
      await db.query('UPDATE poc_cases SET data=jsonb_set(data,$2::text[],$3) WHERE id=$1',[a.caseId,['banks',String(a.entry)],value]);
      for(const t of a.transactions)await db.query('INSERT INTO poc_bank_transactions(provider_key,source_id,data) VALUES($1,$2,$3)',[a.providerKey,t.id,t]);
      await db.query('INSERT INTO poc_bank_import_accounts VALUES($1,$2,$3,$4,$5,$6)',[expectedIdentity,a.legacyId,a.caseId,identity,a.originalAccount,a.providerKey]);
    }
    for(const h of p.paymentHistory??[]){
      if(!(await db.query('SELECT 1 FROM poc_legacy_cases l JOIN poc_cases c ON c.id=l.case_id WHERE l.case_id=$1 AND l.import_identity=$2 AND c.revision=1',[h.caseId,p.careIdentity])).rowCount)throw Error('FINANCE_IMPORT_ORDER_CASE_AMBIGUOUS');
      await db.query('INSERT INTO poc_bank_legacy_orders VALUES($1,$2,$3,$4,$5,$6)',[h.key,expectedIdentity,h.kind,h.legacyId,h.caseId,h.values]);
    }
    // This is a gated pre-use migration. Increment each affected case once, never during a replay.
    await db.query('UPDATE poc_cases SET revision=revision+1 WHERE id=ANY($1::uuid[])',[[...new Set([...p.accounts.map(a=>a.caseId),...(p.paymentHistory??[]).map(h=>h.caseId)])]]);
    await db.query('INSERT INTO poc_bank_imports VALUES($1,$2,$3,$4,clock_timestamp())',[expectedIdentity,p.sourceIdentity,p.careIdentity,JSON.stringify(p)]);
    const count=Number((await db.query('SELECT count(*) n FROM poc_bank_transactions')).rows[0].n);if(count!==summary.transactions)throw new Error('FINANCE_IMPORT_COUNT_MISMATCH');
    await db.query('COMMIT');return {...summary,status:'imported' as const};
  }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{db.release();}
}
