import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fixture} from '../tools/test-lab/fixture.ts';
import {careImportFixture} from '../tools/test-lab/care-import-fixture.ts';
import {migrationTarget,migrationCase} from '../tools/test-lab/migration-fixture.ts';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
import {prepareCareImport} from '@betreuungsbuero/persistence/care-import-source';
import {applyCareImport} from '@betreuungsbuero/persistence/care-import-target';
import {prepareBankImport,applyBankImport} from '@betreuungsbuero/persistence/finance-bank-import';
import {bankImportIdentity} from '@betreuungsbuero/persistence/finance-bank-import-project';
import {prepareBankSupplement,applyBankSupplement} from '@betreuungsbuero/persistence/finance-bank-supplement';
import {bankImportCli} from '@betreuungsbuero/persistence/finance-bank-import-cli';
import type {CareImportMapping} from '@betreuungsbuero/contracts/care-import';
const iban='DE89370400440532013000';
async function source(root:string,more:boolean,mapping?:CareImportMapping){
 const f=await careImportFixture(root,sql=>{
  const original=JSON.parse(String(sql.prepare('SELECT stammdaten_json FROM cases WHERE id=?').get(migrationCase)!.stammdaten_json));original.banks=[{id:'bank-original',iban,institution:'Altbank'},...(more?[{id:'other-original',iban:'DE02120300000000202051',institution:'Original zweite Bank'}]:[])];sql.prepare('UPDATE cases SET stammdaten_json=? WHERE id=?').run(JSON.stringify(original),migrationCase);
  sql.exec('CREATE TABLE bank_accounts_discovered(id TEXT,connection_id TEXT,iban TEXT,hibiscus_id INTEGER,enabled INTEGER,case_assignment_mode TEXT,manual_case_id TEXT); CREATE TABLE bank_transactions(id TEXT,connection_id TEXT,account_iban TEXT,booking_date TEXT,value_date TEXT,amount TEXT,currency TEXT,counterparty TEXT,purpose TEXT,dedupe_hash TEXT,hibiscus_id INTEGER); CREATE TABLE bank_payment_orders(id TEXT,case_id TEXT,betrag_cents INTEGER,status TEXT);');
  sql.prepare('INSERT INTO bank_accounts_discovered VALUES(?,?,?,?,?,?,?)').run('original-77','hibiscus-gateway',iban,77,1,'manual',migrationCase);if(more)sql.prepare('INSERT INTO bank_accounts_discovered VALUES(?,?,?,?,?,?,?)').run('original-88','hibiscus-gateway','DE02120300000000202051',88,1,'manual',migrationCase);
  for(let i=1;i<=(more?2:1);i++){sql.prepare('INSERT INTO bank_transactions VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('old-'+i,'hibiscus-gateway',iban,'2026-10-01','2026-10-01','123456789012345.67','EUR','Synthetisch','Buchung '+i,'hx:'+i,i);sql.prepare('INSERT INTO bank_payment_orders VALUES(?,?,?,?)').run('old-order-'+i,migrationCase,12345678901234567n,'eingereicht');}
 });
 const p=JSON.parse(f.policy),table=(fields:string,integers:string[])=>({identity:['id'],columns:Object.fromEntries(fields.split(',').map(k=>[k,{types:integers.includes(k)?['integer']:['text']}]))});
 p.tables.bank_accounts_discovered=table('id,connection_id,iban,hibiscus_id,enabled,case_assignment_mode,manual_case_id',['hibiscus_id','enabled']);
 p.tables.bank_transactions=table('id,connection_id,account_iban,booking_date,value_date,amount,currency,counterparty,purpose,dedupe_hash,hibiscus_id',['hibiscus_id']);
 p.tables.bank_payment_orders=table('id,case_id,betrag_cents,status',['betrag_cents']);
 p.tables.cases.columns.stammdaten_json.json.properties.banks={type:'array',items:{type:'object',properties:{id:{type:'string'},iban:{type:'string'},institution:{type:'string'}}}};
 return {...f,policy:JSON.stringify(p),mapping:structuredClone(mapping??f.mapping)};
}
test('AP16 verified subsequent bank archive merges into used targets without losing later work, rights or original payment states',{timeout:90000},async t=>{
 const db=await fixture(),first=await migrationTarget(db.pool,db.adminOptions),second=await migrationTarget(db.pool,db.adminOptions);t.after(async()=>{await first.close();await second.close();await db.close();});await mkdir(db.artifactDirectory);
 const load=async(f:Awaited<ReturnType<typeof source>>,target:typeof first,name:string)=>{const output=join(db.artifactDirectory,name);const run=await migrateSqlite(target.pool,{snapshot:f.snapshot,policy:f.policy,output});assert.equal(run.status,'verified');f.mapping.sourceIdentity=run.sourceIdentity;return {snapshot:f.snapshot,policy:f.policy,objects:join(output,'objects'),mapping:f.mapping};};
 const f1=await source(join(db.artifactDirectory,'source1'),false),o1=await load(f1,first,'archive1'),care=await prepareCareImport(first.pool,o1),initial=await prepareBankImport(first.pool,o1);
 await db.pool.query('TRUNCATE poc_cases,poc_case_managers CASCADE');await applyCareImport(db.pool,care,care.identity);await applyBankImport(db.pool,initial,initial.identity);
 const id=f1.mapping.cases[0].runtimeId,before=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[id])).rows[0].data;
 before.banks.unshift({id:'new-manual',iban:'DE02120300000000202051',institution:'Später hinzugefügt'});before.banks[1].institution='Neuer Name';before.healthInfo.notes='Neuere Arbeit behalten';await db.pool.query('UPDATE poc_cases SET data=$2,revision=8 WHERE id=$1',[id,before]);
 const rights=(await db.pool.query('SELECT * FROM poc_access ORDER BY actor,case_id')).rows;
 const f2=await source(join(db.artifactDirectory,'source2'),true,f1.mapping),o2=await load(f2,second,'archive2'),incoming=await prepareBankImport(second.pool,o2);assert.notEqual(incoming.plan.careIdentity,care.identity);
 const preview=await prepareBankSupplement(db.pool,incoming,care.identity);assert.deepEqual(preview.plan.summary,{accounts:2,newTransactions:1,existingTransactions:1,newHistory:1,existingHistory:1,archivedRows:0});assert.equal(preview.plan.accounts[0].entry,1);
 await t.test('owner and exact preview required',async()=>{await assert.rejects(prepareBankSupplement(db.writerPool,incoming,care.identity),/OWNER_REQUIRED/);await assert.rejects(applyBankSupplement(db.pool,preview,'0'.repeat(64)),/PREVIEW_CHANGED/);const damaged=structuredClone(preview);damaged.plan.accounts[0].next.institution='Forged';await assert.rejects(applyBankSupplement(db.pool,damaged,preview.identity),/PREVIEW_CHANGED/);});
 await t.test('changed target and ambiguous account are rejected',async()=>{
  await db.pool.query('UPDATE poc_cases SET revision=9 WHERE id=$1',[id]);await assert.rejects(applyBankSupplement(db.pool,preview,preview.identity),/TARGET_CHANGED/);
  const ambiguous=structuredClone(before);ambiguous.banks.push(ambiguous.banks[1]);await db.pool.query('UPDATE poc_cases SET data=$2 WHERE id=$1',[id,ambiguous]);await assert.rejects(prepareBankSupplement(db.pool,incoming,care.identity),/ASSIGNMENT_AMBIGUOUS/);await db.pool.query('UPDATE poc_cases SET data=$2 WHERE id=$1',[id,before]);
 });
 await t.test('changed provider identities and changed historical states require explicit resolution',async()=>{
  const altered=structuredClone(incoming);altered.plan.accounts[0].transactions[0].amount='0.01';altered.identity=bankImportIdentity(altered.plan);await assert.rejects(prepareBankSupplement(db.pool,altered,care.identity),/TRANSACTION_CONFLICT/);
  const h=structuredClone(incoming);h.plan.paymentHistory![0].values.status='ausgefuehrt';h.identity=bankImportIdentity(h.plan);await assert.rejects(prepareBankSupplement(db.pool,h,care.identity),/HISTORY_CONFLICT/);
  const m=structuredClone(incoming);m.plan.caseMapping![0].legacyId='wrong';m.identity=bankImportIdentity(m.plan);await assert.rejects(prepareBankSupplement(db.pool,m,care.identity),/CASE_MAPPING_CHANGED/);
 });
 const ready=await prepareBankSupplement(db.pool,incoming,care.identity);
 await t.test('failure after all writes rolls back the complete supplement',async()=>{
  await db.pool.query("CREATE FUNCTION supplement_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic supplement failure'; END $$; CREATE TRIGGER supplement_failure BEFORE INSERT ON poc_bank_imports FOR EACH ROW EXECUTE FUNCTION supplement_failure()");
  await assert.rejects(applyBankSupplement(db.pool,ready,ready.identity),/synthetic supplement failure/);assert.equal((await db.pool.query('SELECT count(*) n FROM poc_bank_transactions')).rows[0].n,'1');assert.equal((await db.pool.query('SELECT count(*) n FROM poc_bank_legacy_orders')).rows[0].n,'1');assert.equal((await db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[id])).rows[0].revision,9);await db.pool.query('DROP TRIGGER supplement_failure ON poc_bank_imports');
 });
 assert.equal((await applyBankSupplement(db.pool,ready,ready.identity)).status,'imported');const after=(await db.pool.query('SELECT revision,data FROM poc_cases WHERE id=$1',[id])).rows[0];assert.equal(after.revision,10);before.banks[0]=ready.plan.accounts.find(a=>a.providerKey==='hibiscus:88')!.next;assert.equal(before.banks[0].id,'new-manual');assert.equal(before.banks[0].institution,'Später hinzugefügt');assert.deepEqual(after.data,before);assert.deepEqual((await db.pool.query('SELECT * FROM poc_access ORDER BY actor,case_id')).rows,rights);
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_bank_orders')).rows[0].n,'0');assert.equal((await db.pool.query('SELECT count(*) n FROM poc_bank_transactions')).rows[0].n,'2');assert.equal((await db.pool.query('SELECT count(*) n FROM poc_bank_legacy_orders')).rows[0].n,'2');
 assert.deepEqual((await db.pool.query('SELECT plan FROM poc_bank_imports WHERE identity=$1',[ready.identity])).rows[0].plan.source.plan.sourceRows,incoming.plan.sourceRows);
 await db.pool.query('UPDATE poc_cases SET revision=11 WHERE id=$1',[id]);assert.equal((await applyBankSupplement(db.pool,ready,ready.identity)).status,'already-imported');assert.equal((await db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[id])).rows[0].revision,11);
 await t.test('CLI re-verifies the source, writes a private preview and replays without another revision',async()=>{
  const file=async(name:string,value:unknown)=>{const path=join(db.artifactDirectory,name+'.json');await writeFile(path,JSON.stringify(value),{mode:0o600});return path;};const clean=(c:typeof db.adminOptions)=>Object.fromEntries(Object.entries(c).filter(([k])=>['host','port','user','password','database','ssl'].includes(k)));
  const args=['--source',await file('source-config',clean(second.config as typeof db.adminOptions)),'--target',await file('target-config',clean(db.adminOptions)),'--snapshot',f2.snapshot,'--policy',await file('policy',JSON.parse(f2.policy)),'--mapping',await file('mapping',f2.mapping),'--objects',o2.objects];
  const path=join(db.artifactDirectory,'private-preview.json'),result=await bankImportCli(['supplement-prepare',...args,'--base-care',care.identity,'--output',path]);const stored=JSON.parse(await readFile(path,'utf8'));assert.equal(result.identity,stored.identity);assert.deepEqual(stored.plan.changedCases,[]);
  const applied=await bankImportCli(['supplement-apply',...args,'--preview',path,'--expect',stored.identity,'--output',join(db.artifactDirectory,'receipt.json')]);assert.equal(applied.status,'imported');assert.equal((await db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[id])).rows[0].revision,11);
  assert.equal((await bankImportCli(['supplement-apply',...args,'--preview',path,'--expect',stored.identity,'--output',join(db.artifactDirectory,'receipt-retry.json')])).status,'already-imported');
 });
});
