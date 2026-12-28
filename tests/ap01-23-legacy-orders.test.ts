import {test} from 'node:test';
import {startInstalledServer} from '../ops/server-runtime.ts';
import assert from 'node:assert/strict';
import {projectLegacyOrders} from '../packages/persistence/finance-legacy-order-project.ts';
import {textCell} from '@betreuungsbuero/persistence/migration-values';
import {identityFixture} from './helpers/identity-fixture.ts';
import {caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {emptyPermissions} from '@betreuungsbuero/contracts/identity';
import {installCarePermissions} from '../ops/care-permissions-install.ts';
import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import type {BankSourceRow} from '../packages/persistence/finance-bank-import-project.ts';
const care={cases:[{legacyId:'old-case',runtimeId:caseId}]} as CareImportPlan;
const row=(table='bank_payment_orders'):BankSourceRow=>({table,ordinal:1,values:{id:textCell('old-1'),case_id:textCell('old-case'),betrag_cents:{type:'integer',value:'9007199254740993'},status:textCell('eingereicht'),hibiscus_auftrag_id:textCell('0000123'),matched_tx_id:textCell('original-id'),end_to_end_id:textCell('old-end-to-end'),aktiv:{type:'integer',value:'1'},end_date:textCell(''),konto_iban:textCell('DE89370400440532013000')}});
test('AP01–23 original payment history retains exact cents, provider identities and unresolved submitted states',()=>{
 const source=row(),p=projectLegacyOrders(care,[source,row('bank_recurring_payments')]);assert.equal(p.entries.length,2);assert.equal(p.entries[0].values.amount,'90071992547409.93');assert.equal(p.entries[0].values.status,'eingereicht');assert.equal(p.entries[0].values.hibiscus_auftrag_id,'0000123');assert.equal(p.entries[1].values.end_date,'');assert.deepEqual(source.values.betrag_cents,{type:'integer',value:'9007199254740993'});
 assert.throws(()=>projectLegacyOrders(care,[source,source]),/ID_DUPLICATE/);
 const office=structuredClone(source);office.values.case_id={type:'null'};assert.equal(projectLegacyOrders(care,[office]).archived[0].reason,'office-payment-history');
 const bad=structuredClone(source);bad.values.case_id=textCell('missing');assert.throws(()=>projectLegacyOrders(care,[bad]),/CASE_AMBIGUOUS/);bad.values.case_id=textCell('old-case');bad.values.status=textCell('guess');assert.throws(()=>projectLegacyOrders(care,[bad]),/STATE_INVALID/);bad.values.status=textCell('entwurf');bad.values.betrag_cents=textCell('12.34');assert.throws(()=>projectLegacyOrders(care,[bad]),/AMOUNT_INVALID/);
});
test('AP01–23 payment history uses a read-only SQL boundary and stable rights-scoped pages; no payment can be dispatched',async t=>{
 const f=await identityFixture(t),s=finance(postgresFinance(f.db.writerPool));await f.db.pool.query("INSERT INTO poc_access VALUES('100',$1,true)",[caseId]);
 await f.user('7',{onlineAllowed:true,permissions:{...emptyPermissions(),viewCases:true,viewFinance:true,viewBankData:true}});await f.db.pool.query("INSERT INTO poc_access VALUES('7',$1,false)",[caseId]);
 const identity='1'.repeat(64),source='2'.repeat(64);await f.db.pool.query('INSERT INTO poc_care_imports(identity,source_identity,mapping_identity,plan) VALUES($1,$2,$2,$3)',[identity,source,{}]);await f.db.pool.query('INSERT INTO poc_bank_imports VALUES($1,$2,$3,$4,clock_timestamp())',[identity,source,identity,{}]);
 for(let n=0;n<53;n++)await f.db.pool.query('INSERT INTO poc_bank_legacy_orders VALUES($1,$2,$3,$4,$5,$6)',[n.toString(16).padStart(64,'0'),identity,'order','original-'+n,caseId,{status:'eingereicht',amount:'12.34',hibiscus_auftrag_id:'0000123'}]);
 await f.db.pool.query('INSERT INTO poc_bank_legacy_orders VALUES($1,$2,$3,$4,$5,$6)',['f'.repeat(64),identity,'order','not-visible',otherCaseId,{status:'ausgefuehrt'}]);
 const first=await s.legacyOrders('7',caseId);assert.equal(first.items.length,50);const rest=await s.legacyOrders('7',caseId,first.next!);assert.equal(rest.items.length,3);assert.equal(rest.next,null);assert.equal(new Set([...first.items,...rest.items].map(i=>i.key)).size,53);assert.equal(first.items[0].values.hibiscus_auftrag_id,'0000123');
 await assert.rejects(s.legacyOrders('7',otherCaseId,first.next!),(e:any)=>e.status===422);await assert.rejects(s.legacyOrders('7',otherCaseId),(e:any)=>e.status===404);
 await assert.rejects(f.db.writerPool.query('DELETE FROM poc_bank_legacy_orders'),/permission denied/);assert.equal((await f.db.pool.query('SELECT count(*) n FROM poc_bank_orders')).rows[0].n,'0');assert.equal((await f.db.pool.query('SELECT count(*) n FROM poc_bank_order_history')).rows[0].n,'0');
 await f.user('7',{onlineAllowed:true,permissions:{...emptyPermissions(),viewCases:true,viewFinance:true}});await assert.rejects(s.legacyOrders('7',caseId,first.next!),(e:any)=>e.status===403);
 assert.deepEqual(await installCarePermissions(f.db.pool,'poc_writer'),{installed:false});await f.db.restart();assert.equal((await finance(postgresFinance(f.db.writerPool)).legacyOrders('100',caseId)).items.length,50);
});

test('AP01–23 missing payment-history upgrade stops installed startup and can be added without touching case data',async t=>{
 const f=await identityFixture(t),before=(await f.db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0];
 await f.db.pool.query('DROP FUNCTION public.poc_bank_legacy_orders_read(text,uuid,text); DROP TABLE public.poc_bank_legacy_orders');
 await assert.rejects(startInstalledServer({database:f.db.options} as any),/SCHEMA_UPGRADE_REQUIRED/);
 assert.deepEqual(await installCarePermissions(f.db.pool,'poc_writer'),{installed:true});assert.deepEqual(await installCarePermissions(f.db.pool,'poc_writer'),{installed:false});
 assert.deepEqual((await f.db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0],before);
 await f.db.pool.query('REVOKE EXECUTE ON FUNCTION public.poc_bank_legacy_orders_read(text,uuid,text) FROM poc_writer');await assert.rejects(startInstalledServer({database:f.db.options} as any),/SCHEMA_UPGRADE_REQUIRED/);await installCarePermissions(f.db.pool,'poc_writer');
});
