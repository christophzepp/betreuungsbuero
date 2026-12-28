import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {careDashboardQuery} from '@betreuungsbuero/contracts/care-dashboard';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP15: contact due dates and supervision views are civil-date correct, authorized and paginated',{timeout:60000},async t=>{
  const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool)),query=careDashboardQuery(new URLSearchParams({asOf:'2026-10-31'}));
  const data={healthInfo:{notes:''},contactProfile:{turnusDays:8,baseline:'2026-10-01',active:true},care:{courtName:'Testgericht',authorityName:'Testbehörde',startDate:'01.02.2020'},careOverviewEntries:[{periodStart:'2026-07-01',periodEnd:'2026-12-31',aenderungsart:'Neuaufnahme',uebergabeAn:'Testperson'},{periodStart:'2025-01-01',periodEnd:'2025-06-30',aenderungsart:'ALT'}]};
  await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[data,caseId]);
  await db.pool.query("INSERT INTO poc_documentation(case_id,id,data) VALUES($1,$2,'{\"date\":\"24.10.2026\",\"countsAsPersonalContact\":true}')",[caseId,randomUUID()]);
  await t.test('contact calculation crosses daylight-saving change as civil days and ignores removed contacts',async()=>{
    const page=await service.dashboard('reader',query);assert.equal(page.total,1);const row=page.items[0];assert.equal(row.lastContact,'2026-10-24');assert.equal(row.dueDate,'2026-11-01');assert.equal(row.remainingDays,1);
    assert.equal((await service.dashboard('reader',{...query,due:'soon'})).total,1);assert.equal((await service.dashboard('reader',{...query,due:'overdue'})).total,0);
    assert.equal((await service.dashboard('reader',{...query,asOf:'2026-11-03',due:'overdue'})).total,1);
    await db.pool.query("INSERT INTO poc_documentation(case_id,id,data,care_removed_at) VALUES($1,$2,'{\"date\":\"2026-10-30\",\"eventKind\":\"contact\"}',now())",[caseId,randomUUID()]);
    assert.equal((await service.dashboard('reader',query)).items[0].lastContact,'2026-10-24');
  });
  await t.test('date interval filters preserve original care dates and never expose foreign matches',async()=>{
    const page=await service.dashboard('reader',{...query,kind:'overview',from:'2026-07-01',to:'2026-12-31'});assert.deepEqual(page.items[0].changes,[{type:'Neuaufnahme',handover:'Testperson'}]);assert.equal(page.items[0].startDate,'01.02.2020');
    assert.equal((await service.dashboard('reader',{...query,q:'Beta'})).total,0);assert.equal((await service.dashboard('outsider',query)).total,0);
    await assert.rejects(service.dashboard(null,query),status(401));assert.throws(()=>careDashboardQuery(new URLSearchParams({asOf:'2026-02-30'})),status(422));
  });
  await t.test('pages and cursors are stable and actor/filter bound; permission removal affects current counts',async()=>{
    await db.pool.query(`INSERT INTO poc_cases(id,title,data) SELECT ('a1500000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Monitor '||n,'{"healthInfo":{"notes":""}}' FROM generate_series(1,70) n;
      INSERT INTO poc_access SELECT 'editor',id,true FROM poc_cases WHERE title LIKE 'Monitor %'`);
    const first=await service.dashboard('editor',{...query,q:'Monitor'});assert.equal(first.items.length,25);assert.equal(first.total,70);assert.ok(first.next);
    await assert.rejects(service.dashboard('reader',{...query,q:'Monitor',cursor:first.next!}),status(422));
    await assert.rejects(service.dashboard('editor',{...query,cursor:first.next!}),status(422));
    const second=await service.dashboard('editor',{...query,q:'Monitor',cursor:first.next!});assert.equal(second.items.length,25);assert.ok(second.items[0].caseId>first.items.at(-1)!.caseId);
    await db.pool.query("DELETE FROM poc_access WHERE actor='reader' AND case_id=$1",[caseId]);assert.equal((await service.dashboard('reader',query)).total,0);
    assert.ok(!(await service.dashboard('reader',query)).items.some(v=>v.caseId===otherCaseId));
  });
});
test('AP15: historic monitor evidence, contact exclusions and open original periods remain faithful',{timeout:60000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool)),q=careDashboardQuery(new URLSearchParams({asOf:'2026-10-15',from:'2026-07-01'}));
 await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[{healthInfo:{notes:''},care:{startDate:'2026-09-01'},contactProfile:{turnusDays:30,lastContact:'2026-09-30'},careOverviewEntries:[{id:'original-77',periodStart:'2026-07-01',aenderungsart:'Neuaufnahme'}]},caseId]);
 for(const data of [{date:'2026-10-15',eventKind:'contact',countsAsPersonalContact:false},{date:'2026-10-15',eventKind:'contact'},{date:'2026-10-15',countsAsPersonalContact:true,participants:['doctor']},{date:'2026-11-01',countsAsPersonalContact:true}])await db.pool.query('INSERT INTO poc_documentation(case_id,id,data) VALUES($1,$2,$3)',[caseId,randomUUID(),data]);
 let page=await service.dashboard('reader',q);assert.equal(page.items[0].lastContact,'2026-09-30');assert.equal(page.items[0].dueDate,'2026-10-30');assert.deepEqual(page.items[0].changes,[]);assert.equal((await service.dashboard('reader',{...q,kind:'overview'})).items[0].changes[0].type,'Neuaufnahme');
 await db.pool.query('INSERT INTO poc_documentation(case_id,id,data) VALUES($1,$2,$3)',[caseId,randomUUID(),{date:'2026-10-02',eventKind:'contact',countsAsPersonalContact:true,participants:['cared_person']}]);
 page=await service.dashboard('reader',q);assert.equal(page.items[0].lastContact,'2026-10-02');assert.equal(page.items[0].dueDate,'2026-11-01');
 await db.pool.query("DELETE FROM poc_documentation WHERE case_id=$1",[caseId]);await db.pool.query("UPDATE poc_cases SET data=data#-'{contactProfile,lastContact}' WHERE id=$1",[caseId]);
 assert.equal((await service.dashboard('reader',q)).items[0].dueDate,'2026-10-01');
});
