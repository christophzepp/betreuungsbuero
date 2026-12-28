import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {careLinkedSections} from '@betreuungsbuero/contracts/care-linked';
import type {CareCommand} from '@betreuungsbuero/contracts/care';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP15: concrete linked care actions are atomic, replayable and preserve manually edited follow-ups',{timeout:60000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool));
 await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[{healthInfo:{notes:''}},caseId]);
 const change=async(section:string,entry:string,action:CareCommand['action'],changes:CareCommand['changes'])=>service.change('editor',{caseId,section,entry,action,changes,expectedRevision:(await service.read('editor',caseId,section)).revision,mutationId:randomUUID()});
 const source=await change('planning','new','add',{type:'decision',title:'Synthetische Planung',description:'Angaben prüfen',responsible:'Testperson',targetDate:'2026-10-05','decision.will':'Nicht standardisierter Wille'}),entry='ref:'+source.identity;
 const results=[];
 for(const section of Object.keys(careLinkedSections)){const command={caseId,section:'planning',entry,action:'link',changes:{targetSection:section},expectedRevision:(await service.read('editor',caseId,'planning')).revision,mutationId:randomUUID()};
  const receipt=await service.change('editor',command);assert.deepEqual(await service.change('editor',command),receipt);assert.equal(receipt.result!.section,section);results.push(receipt.result!);
  assert.equal((await service.read('editor',caseId,section)).total,1);
 }
 let page=await service.read('editor',caseId,'planning',entry);assert.equal(page.linkedEntries!.length,Object.keys(careLinkedSections).length);assert.ok(page.linkedEntries!.every(v=>v.available));
 const approval=results.find(r=>r.section==='approvals')!;let target=await service.read('editor',caseId,'approvals','ref:'+approval.identity);assert.equal(target.record!.values.wille,'');assert.match(String(target.record!.values.note),/Nicht standardisierter Wille/);
 await change('approvals','ref:'+approval.identity,'change',{note:'Eigene Ergänzung nach der Anlage'});
 const task=results.find(r=>r.section==='linked-tasks')!;await change(task.section,'ref:'+task.identity,'change',{status:'open',description:'Bewusst ergänzt'});
 assert.equal((await db.pool.query("SELECT data ? 'followUps' duplicate FROM poc_cases WHERE id=$1",[caseId])).rows[0].duplicate,false);
 assert.equal((await service.summary('editor',caseId,{area:'wuensche',from:'',to:''})).sections.find(v=>v.id==='linked-tasks')!.entries.length,1);
 await t.test('later outbox failure rolls back source, target, link and automatic documentation',async()=>{
  const before=(await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0],links=(await db.pool.query('SELECT count(*)::int n FROM poc_care_links')).rows[0].n;
  await db.pool.query("CREATE FUNCTION fail_link() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic link failure'; END $$; CREATE TRIGGER fail_link BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION fail_link()");
  await assert.rejects(change('planning',entry,'link',{targetSection:'approvals'}),/synthetic link failure/);assert.deepEqual((await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0],before);assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_care_links')).rows[0].n,links);await db.pool.query('DROP TRIGGER fail_link ON poc_outbox');
 });
 await change('planning',entry,'remove',{});
 for(const section of Object.keys(careLinkedSections))assert.equal((await service.read('editor',caseId,section)).total,['approvals','linked-tasks'].includes(section)?1:0);
 target=await service.read('editor',caseId,'approvals','ref:'+approval.identity);assert.equal(target.record!.values.note,'Eigene Ergänzung nach der Anlage');
 assert.equal((await db.pool.query("SELECT count(*)::int n FROM poc_documentation d JOIN poc_care_mirrors m ON m.case_id=d.case_id AND m.entry_id=d.id WHERE m.source LIKE 'care:appointments:%' AND d.care_removed_at IS NULL")).rows[0].n,0);
 await assert.rejects(service.change('reader',{caseId,section:'planning',entry,action:'link',changes:{targetSection:'approvals'},mutationId:randomUUID(),expectedRevision:1}),status(403));
});
test('AP15: unfit source values and legacy link metadata are retained without truncation or guessed assignment',{timeout:60000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool)),unknown={targetModule:'calendar',targetId:'original-external',title:'Originaltermin',extra:{keep:true}};
 await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[{healthInfo:{notes:''},goalDecisionPlanning:{records:[{id:'original-plan',title:'Alt',description:'x'.repeat(501),linkedEntries:[unknown]}]}},caseId]);
 const before=(await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0];await assert.rejects(service.change('editor',{caseId,section:'planning',entry:'0',action:'link',changes:{targetSection:'medications'},mutationId:randomUUID(),expectedRevision:1}),status(422));assert.deepEqual((await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0],before);
 const page=await service.read('editor',caseId,'planning','0');assert.equal(page.linkedEntries![0].available,false);assert.equal(page.linkedEntries![0].label,'Originaltermin');
 await assert.rejects(service.change('editor',{caseId,section:'planning',entry:'0',action:'link',changes:{targetSection:'unknown'},mutationId:randomUUID(),expectedRevision:1}),status(422));
});
