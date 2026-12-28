import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {scheduleValue,defaultDeadlineWarnings,type ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
import {occurrences,validateScheduleTimes} from '@betreuungsbuero/domain/scheduling-recurrence';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {schedulingReminders} from '@betreuungsbuero/application/scheduling-reminders';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {postgresReminders} from '@betreuungsbuero/persistence/scheduling-reminders';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {readWarnings} from '../apps/web/scheduling-warnings.ts';
import {installReminders} from '../ops/reminders/install.ts';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
const sourceId='17171717-0000-4000-8000-000000000002',actor='editor';
const query={from:'2026-01-01',through:'2026-12-31',kind:'deadline',caseId,after:''};
const due='2026-01-19';
function deadline(day=due):ScheduleValue{
 return {...blankSchedule(caseId,day),title:'Prüffrist',kind:'deadline',warnings:defaultDeadlineWarnings()};
}
async function setup(t:TestContext){
 const db=await fixture();t.after(()=>db.close());
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true),('delegate',true,true,false),('reader',true,false,false)");
 await db.pool.query("INSERT INTO poc_access(case_id,actor,can_write) VALUES($1,'delegate',true)",[caseId]);
 const repo=postgresScheduling(db.writerPool),s=scheduling(repo),id=randomUUID();
 const change=async(action:string,extra={},who=actor)=>s.change(who,{id,action,expectedRevision:(await db.pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision,mutationId:randomUUID(),...extra});
 return {db,s,repo,id,change};
}

test('AP17 7/1/0 at 08:00, extra previous workday, holidays, due day anchor and disabled reminders',()=>{
 const id=randomUUID(),v={...deadline('2027-01-18'),startDate:'2027-01-10'};
 const times=(v:ScheduleValue)=>occurrences({id,value:scheduleValue(v),exceptions:{}},'2027-01-01','2027-02-01')[0].warnings;
 const at=(days:number[])=>days.map(d=>'2027-01-'+d+'T07:00:00.000Z');
 assert.deepEqual(times(v),at([11,15,17,18]));
 v.warnings!.holidays=['2027-01-15'];
 assert.deepEqual(times(v),at([11,14,17,18]));
 v.warnings!.days=[1,2,0];
 assert.deepEqual(times(v),at([14,16,17,18]));
 assert.deepEqual(times({...v,status:'done'}),[]);
 assert.deepEqual(times({...v,status:'cancelled'}),[]);
 for(const change of [{days:[]},{days:[1,1]},{days:[-1]},{workingDays:[8]},{holidays:['2026-02-30']},{time:'24:00'},{critical:'true'}])
  assert.throws(()=>scheduleValue({...v,warnings:{...v.warnings,...change}}),{status:422});
 assert.throws(()=>scheduleValue({...v,reminderMinutes:90}),{status:422});
 const x=deadline('2026-03-30');x.warnings!.time='02:30';assert.throws(()=>validateScheduleTimes(x),/2026-03-29/);
 const blank={...blankSchedule(caseId,due),kind:'deadline' as const};
 readWarnings(new URLSearchParams({warnings:'yes',workingDays:'1,2, 3, 4,5',leadDays:'7,1,0',warnTime:'08:00',critical:'no'}),blank);
 assert.deepEqual(scheduleValue({...blank,title:'Übung'}).warnings,defaultDeadlineWarnings());
});

test('AP17 shared office filter is internal, revision guarded, independent of critical warnings and revoked case rights',async t=>{
 const {db,s,change,id}=await setup(t);
 const v=deadline();v.warnings!.critical=true;
 await change('save',{sourceId,value:v});
 const page=await s.read(actor,query),at=page.occurrences[0].warnings![0];
 await assert.rejects(change('ackWarning',{day:due,at:'2026-01-02T00:00:00.000Z'}),{status:422});
 await change('ackWarning',{day:due,at});
 const mark={action:'officeDeadline',id,expectedRevision:page.revision+1,mutationId:randomUUID(),enabled:true};
 const receipt=await s.change('delegate',mark);
 assert.deepEqual(await s.change('delegate',mark),receipt);
 await assert.rejects(s.change(actor,{...mark,mutationId:randomUUID()}),{status:412});
 const e=await s.entry(actor,id);assert.equal(e.officeDeadline,true);assert.equal(e.syncState,'local');
 assert.equal(e.value.warnings?.critical,true);assert.equal(e.value.status,'open');
 assert.deepEqual((await s.read('delegate',query)).warningAcks,[{id,actor,at,day:due}]);
 await change('officeDeadline',{enabled:false});
 assert.ok(!(await s.entry('delegate',id)).officeDeadline);
 await assert.rejects(change('officeDeadline',{enabled:true},'reader'),{status:403});
 await db.pool.query("DELETE FROM poc_access WHERE actor='delegate' AND case_id=$1",[caseId]);
 await assert.rejects(s.change('delegate',mark),{status:404});
 assert.deepEqual((await s.read('delegate',query)).warningAcks,[]);
 await change('save',{sourceId,value:{...v,status:'done'}});
 assert.deepEqual((await s.read(actor,query)).warningAcks,[]);
 assert.deepEqual((await s.read(actor,query)).occurrences[0].warnings,[]);
 await assert.rejects(db.writerPool.query('DELETE FROM poc_schedule_warning_acks'),{code:'42501'});
});

test('AP17 one warning acknowledgement suppresses only that instant for that actor, including staged deliveries',async t=>{
 const {db,repo,s,change,id}=await setup(t);
 assert.deepEqual(await installReminders(db.pool,'poc_writer'),{installed:true});
 await db.pool.query('COMMENT ON FUNCTION public.poc_schedule_delivery_claim(uuid,uuid) IS NULL');
 assert.deepEqual(await installReminders(db.pool,'poc_writer'),{installed:true});
 assert.deepEqual(await installReminders(db.pool,'poc_writer'),{installed:false});
 await change('save',{sourceId,value:deadline()});
 const queue=postgresReminders(db.writerPool),route='b'.repeat(64),sent:string[]=[];
 const page=await s.read(actor,query),o=page.occurrences[0],all=o.warnings!;
 await queue.stage(actor,route,page.entries[0],{...o,reminder:all[0]});
 await change('ackWarning',{day:due,at:all[0]});
 const service=schedulingReminders(repo,queue,async d=>{sent.push(d.remindAt);return 'accepted';});
 const scan=(who:string)=>service.once({actor:who,route,catchupHours:240},new Date('2026-01-19T10:00:00Z'));
 assert.equal((await scan(actor)).accepted,3);
 assert.deepEqual(sent,all.slice(1));assert.equal((await scan(actor)).accepted,0);
 assert.equal((await scan('delegate')).accepted,4);
 assert.deepEqual(sent.slice(3),all);assert.equal((await s.entry(actor,id)).value.status,'open');
});

test('AP17 legacy reminder gaps degrade explicitly without losing the agenda or suppressing adjacent deliveries',async t=>{
 const {db,s,repo,id,change}=await setup(t);
 await installReminders(db.pool,'poc_writer');
 const v={...deadline('2026-03-28'),recurrence:{freq:'daily' as const,count:3,interval:1,until:''},warnings:{...defaultDeadlineWarnings(),days:[0],time:'02:30'}};
 await assert.rejects(change('save',{sourceId,value:v}),{status:422});
 await db.pool.query("INSERT INTO poc_schedule_items(id,source_id,owner,value) VALUES($1,$2,'editor',$3)",[id,sourceId,v]);
 const page=await s.read(actor,query);assert.equal(page.timeIssues.length,1);assert.equal(page.occurrences.length,3);
 assert.equal(page.occurrences[1].warnings!.length,0);
 const sent:string[]=[],queue=postgresReminders(db.writerPool);
 const service=schedulingReminders(repo,queue,async d=>{sent.push(d.day);return 'accepted';});
 const result=await service.once({actor,route:'e'.repeat(64),catchupHours:72},new Date('2026-03-30T06:00:00Z'));
 assert.equal(result.timeIssues,1);assert.equal(result.accepted,2);
 assert.deepEqual(sent,['2026-03-28','2026-03-30']);
 assert.equal((await db.pool.query('SELECT * FROM poc_schedule_delivery_scans')).rowCount,0);
});
