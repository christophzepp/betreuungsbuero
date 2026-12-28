import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {cashReview,financeTotals} from '@betreuungsbuero/domain/finance-ledger';
import {financeTemplateData} from '@betreuungsbuero/domain/finance-template';

const handkasse=[
 {amount:'1,23'},{amount:'1.234,56'},{amount:'EUR'},{amount:0.1+0.2},{amount:'0.001'},
 {amount:'1.00',currency:'USD'},{amount:'5.00',type:'unknown'},
 {amount:'-1.00'},{amount:'1.00',type:['ausgabe']},{amount:'1.00',currency:'EUR',waehrung:'USD'}
].map((row,i)=>({date:'2026-01-01',purpose:'Test '+i,type:'ausgabe',...row}));

test('AP16 ambiguous old cash rows need review in totals and accounting templates, without automatic conversion',()=>{
 const meta={snapshotId:randomUUID(),caseId,sourceRevision:1,day:'2026-01-01',title:'Kassenprüfung'};
 const copy=structuredClone(handkasse);
 for(const row of handkasse){
  const data={handkasse:[row]};
  assert.equal(financeTotals(data,'cash').balance,null);
  assert.ok(cashReview(row).length);
  assert.throws(()=>financeTemplateData(meta,data),{status:422});
 }
 assert.match(cashReview(handkasse[0])[0],/1\.23 EUR/);
 assert.match(cashReview(handkasse[1])[0],/1234\.56 EUR/);
 assert.deepEqual(handkasse,copy);
 const confirmed={handkasse:[{...handkasse[0],amount:'1.23'},{...handkasse[1],amount:'1234.56'}]};
 assert.equal(financeTotals(confirmed,'cash').balance,'-1235.79');
 assert.equal(financeTemplateData(meta,confirmed).accounting.accounts[0].closingBalance,'-1235.79');
});

test('AP16 PostgreSQL cash review locates each uncertain record and blocks a misleading running balance',async t=>{
 const db=await fixture();t.after(()=>db.close());
 const service=finance(postgresFinance(db.writerPool));
 await db.pool.query("UPDATE poc_cases SET data=data||$1::jsonb WHERE id=$2",[{handkasse},caseId]);
 const page=await service.read('editor',caseId,'cash');
 assert.equal(page.warnings?.length,handkasse.length);
 assert.equal(page.totals.balance,null);
 const item=await service.read('editor',caseId,'cash','',page.items[0].entry);
 assert.deepEqual(item.warnings,cashReview(handkasse[0]));
 const snap=await service.snapshot('editor',{caseId,mutationId:randomUUID(),expectedRevision:1,day:'2026-01-01',label:'Übernahme'});
 const report=await service.report('reader',caseId,snap.entry,'cash');
 assert.match(report.sections[0].total,/ungeklärt/);
 assert.ok(report.tables?.[0].rows.every(row=>row.at(-1)==='ungeklärt'));
 assert.deepEqual((await db.pool.query("SELECT data->'handkasse' AS cash FROM poc_cases WHERE id=$1",[caseId])).rows[0].cash,handkasse);
});
