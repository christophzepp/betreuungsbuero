import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identityFixture} from './helpers/identity-fixture.ts';
import {caseId} from '../tools/test-lab/fixture.ts';
import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
import {emptyPermissions} from '@betreuungsbuero/contracts/identity';
test('AP01–23 dated and undated original stock stays scoped before pagination; hidden data and removed documentation stay out',async t=>{
 const f=await identityFixture(t),s=cases(postgresCases(f.db.writerPool));await f.db.pool.query("INSERT INTO poc_access VALUES('100',$1,true)",[caseId]);
 await f.user('7',{onlineAllowed:true,permissions:{...emptyPermissions(),viewCases:true,menuCaseFile:true,menuCaseFileHealth:true}});await f.db.pool.query("INSERT INTO poc_access VALUES('7',$1,false)",[caseId]);
 await f.db.pool.query('UPDATE poc_cases SET data=data||$2::jsonb WHERE id=$1',[caseId,JSON.stringify({
  healthInfo:{notes:'',diagnoses:[{text:'Date ISO',since:'2020-02-29'},{text:'Date DE',since:'03.04.2019'},{text:'Bad date',since:'2020-02-30'},...Array.from({length:53},(_,i)=>({text:'Undated '+i}))]},
  approvals:[{matter:'HIDDEN APPROVAL',date:'2020-02-29'}],history:[{title:'Original history',date:'2020-02-29'},{title:'PRIVATE HISTORY',date:'2020-02-29',visibility:'private'}]
 })]);
 const first=await s.chronicle('7',caseId,{from:'',to:'',cursor:''});assert.equal(first.items.length,50);assert.ok(first.next);const second=await s.chronicle('7',caseId,{from:'',to:'',cursor:first.next!});assert.equal(second.items.length,6);assert.equal(second.next,null);
 const all=[...first.items,...second.items];assert.equal(new Set(all.map(i=>i.id)).size,56);assert.equal(all[0].at,'2020-02-29');assert.equal(all[1].at,'2019-04-03');assert.ok(all.slice(2).every(i=>i.at===''));assert.ok(all.every(i=>i.href.includes('/betreuung/diagnoses?entry=')&&i.href.endsWith('@1')));
 const dates=await s.chronicle('7',caseId,{from:'',to:'2020-12-31',cursor:''});assert.equal(dates.items.length,2);
 const admin=await s.chronicle('100',caseId,{from:'2020-02-29',to:'2020-02-29',cursor:''});assert.ok(admin.items.some(i=>i.title==='HIDDEN APPROVAL'));assert.ok(admin.items.some(i=>i.title==='Original history'));assert.ok(admin.items.every(i=>i.title!=='PRIVATE HISTORY'));
 await f.db.pool.query('UPDATE poc_documentation SET care_removed_at=now() WHERE case_id=$1',[caseId]);assert.ok((await s.chronicle('100',caseId,{from:'2026-01-01',to:'',cursor:''})).items.every(i=>!i.id.startsWith('stock-documentation:')));
 await f.user('7',{onlineAllowed:true,permissions:{...emptyPermissions(),viewCases:true}});assert.equal((await s.chronicle('7',caseId,{from:'',to:'',cursor:''})).items.length,0);
});
test('AP01–23 original finance and export chronology is read-only, revision-bound and respects current domain rights',async t=>{
 const f=await identityFixture(t),s=cases(postgresCases(f.db.writerPool));await f.db.pool.query("INSERT INTO poc_access VALUES('100',$1,true)",[caseId]);
 const exportPermissions={...emptyPermissions(),viewCases:true,viewDocuments:true,menuCaseFileSendHistory:true};await f.user('7',{onlineAllowed:true,permissions:exportPermissions});await f.db.pool.query("INSERT INTO poc_access VALUES('7',$1,false)",[caseId]);
 await f.db.pool.query('UPDATE poc_cases SET data=data||$2::jsonb WHERE id=$1',[caseId,JSON.stringify({handkasse:[{date:'2018-03-02',purpose:'Old cash',amount:'12.34'}],banks:[{institution:'Old bank',balanceDate:'2018-03-01'}],history:[{title:'Legacy change',detail:'Original detail',date:'2018-03-01',unrecognized:{kept:true}},'non-object'],exportHistory:[{documentTitle:'Old letter',status:'sent',sentAt:'2018-03-04T12:34:00Z',recipientEmail:'synthetic@example.invalid',subject:'Original subject'},{title:'PRIVATE',private:true}]})]);
 const admin=await s.chronicle('100',caseId,{from:'2018-01-01',to:'2018-12-31',cursor:''});assert.ok(admin.items.some(i=>i.title==='Old cash'));assert.ok(admin.items.some(i=>i.title==='Old bank'));
 const list=await s.chronicle('7',caseId,{from:'',to:'',cursor:''});assert.deepEqual(list.items.map(i=>i.title),['Old letter']);assert.ok(list.items[0].href.endsWith('/chronik/exportHistory/0/1'));
 const view=await s.chronicleOriginal('7',caseId,'exportHistory','0','1');assert.equal(view.fields.subject,'Original subject');assert.equal(view.fields.recipientEmail,'synthetic@example.invalid');
 const history=await s.chronicleOriginal('100',caseId,'history','0','1');assert.equal(history.fields.detail,'Original detail');assert.equal(history.additional,1);assert.ok(!('unrecognized' in history.fields));
 const denied=(status:number)=>(e:any)=>e.status===status;
 await assert.rejects(s.chronicleOriginal('7',caseId,'history','0','1'),denied(404));await assert.rejects(s.chronicleOriginal('100',caseId,'history','1','1'),denied(404));await assert.rejects(s.chronicleOriginal('100',caseId,'exportHistory','1','1'),denied(404));await assert.rejects(s.chronicleOriginal('100',caseId,'banks','0','1'),denied(422));
 await f.db.pool.query('UPDATE poc_cases SET revision=revision+1 WHERE id=$1',[caseId]);await assert.rejects(s.chronicleOriginal('7',caseId,'exportHistory','0','1'),denied(412));assert.equal((await s.chronicleOriginal('7',caseId,'exportHistory','0','2')).fields.status,'sent');
 await f.user('7',{onlineAllowed:true,permissions:{...exportPermissions,menuCaseFileSendHistory:false}});await assert.rejects(s.chronicleOriginal('7',caseId,'exportHistory','0','2'),denied(404));assert.equal((await s.chronicle('7',caseId,{from:'',to:'',cursor:''})).items.length,0);
 assert.deepEqual((await f.db.pool.query('SELECT data#>\'{history,0,unrecognized}\' AS kept FROM poc_cases WHERE id=$1',[caseId])).rows[0].kept,{kept:true});
});
