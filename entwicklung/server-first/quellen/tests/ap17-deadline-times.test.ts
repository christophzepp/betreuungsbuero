import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {schedulingReviewInstall} from '../ops/scheduling-review-install.ts';
import {scheduleValue,defaultDeadlineWarnings,type ScheduleEntry,type ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {caldavScheduling} from '@betreuungsbuero/persistence/scheduling-caldav';
import {deadlineInstant,deadlineElapsed,moveOccurrence,scheduleInstants} from '@betreuungsbuero/domain/scheduling-time';
import {occurrences,validateScheduleTimes} from '@betreuungsbuero/domain/scheduling-recurrence';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';
import {schedulingWorkbook} from '@betreuungsbuero/pdf/scheduling-workbook';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {warningSummary} from '../apps/web/scheduling-warnings.ts';

const sourceId='17171717-0000-4000-8000-000000000002',day='2026-10-24';
const deadline=(overrides:Partial<ScheduleValue>={})=>scheduleValue({
 ...blankSchedule(caseId,day),title:'Fristzeit',kind:'deadline',endTime:'00:15',...overrides
});
const entry=(value:ScheduleValue):ScheduleEntry=>({
 id:randomUUID(),sourceId,owner:'editor',value,exceptions:{},deleted:false,syncState:'local',remoteId:'',etag:'',canWrite:true
});

test('AP17 explicit deadline cut-off has no start time or duration and never changes the calendar day or warning clock',()=>{
 const due=deadline({warnings:defaultDeadlineWarnings()});
 const [o]=occurrences(entry(due),day,day);
 assert.equal(o.dueAt,'2026-10-23T22:15:00.000Z');
 assert.equal(o.start,day);assert.equal(o.end,day);assert.equal(o.day,day);
 assert.equal(o.warnings?.at(-1),'2026-10-24T06:00:00.000Z');
 assert.equal(deadlineElapsed(due,day,'2026-10-23T22:14:59.999Z'),false);
 assert.equal(deadlineElapsed(due,day,'2026-10-23T22:15:00.001Z'),true);
 const date=deadline({endTime:''});
 assert.deepEqual(scheduleInstants(date),{start:day,end:day});
 assert.equal(deadlineElapsed(date,day,'2026-10-24T21:59:59.999Z'),false);
 assert.equal(deadlineElapsed(date,'2026-10-25','2026-10-24T22:00:00.000Z'),true);
 assert.match(scheduleIcal(entry(date)),/DUE;VALUE=DATE:20261024/);
 for(const bad of [{endDate:''},{timeZone:''},{startTime:'00:00'},{endTime:'24:00'},{allDay:false},
  {kind:'task' as const},{kind:'followup' as const,endDate:''},{kind:'event' as const}])assert.throws(()=>deadline(bad),{status:422});
});

test('AP17 gap and fold validation includes local series, timed moves and exceptions',()=>{
 const spring='2026-03-28',cutoff=deadline({startDate:spring,endDate:spring,endTime:'02:10'});
 const recurrence={freq:'daily' as const,interval:1,count:3,until:''};
 assert.throws(()=>moveOccurrence(cutoff,'2026-03-29'),/existiert/);
 assert.throws(()=>validateScheduleTimes({...cutoff,recurrence}),/existiert/);
 const autumn=deadline({endTime:'02:10',recurrence});
 assert.throws(()=>validateScheduleTimes(autumn),/zweimal/);
 const series=entry({...autumn,disambiguation:'later'});
 validateScheduleTimes(series.value);
 const days=occurrences(series,day,'2026-10-26');
 assert.deepEqual(days.map(o=>o.dueAt),['2026-10-24T00:10:00.000Z','2026-10-25T01:10:00.000Z','2026-10-26T01:10:00.000Z']);
 series.exceptions['2026-10-25']={...days[1].value,disambiguation:'earlier'};
 series.exceptions['2026-10-26']=null;
 assert.deepEqual(occurrences(series,day,'2026-10-26').map(o=>o.dueAt),['2026-10-24T00:10:00.000Z','2026-10-25T00:10:00.000Z']);
 assert.throws(()=>scheduleIcal(series),/Fristenserien/);
});

test('AP17 CalDAV VTODO round trips midnight, earlier civil starts, both folds and rejects mixed types, extra precision and guests',async()=>{
 const source={id:sourceId,provider:'caldav' as const,account:'Prüfung',remote:'https://calendar.example.invalid/due/',kind:'task' as const,
  name:'Fristen',enabled:true,writable:true,visibility:'public' as const};
 let raw='';
 const adapter=caldavScheduling([{sourceId,collectionUrl:source.remote,authorization:'SYNTHETIC'}],async(_,init)=>{
  assert.equal(init?.method,'GET');return new Response(raw,{headers:{etag:'"2"'}});
 });
 for(const value of [deadline({startDate:'',endTime:'00:00'}),deadline({startDate:'2026-10-22'}),
  ...(['earlier','later'] as const).map(disambiguation=>deadline({startDate:'',endDate:'2026-10-25',endTime:'02:30',disambiguation}))]){
  const e=entry(value);raw=scheduleIcal(e);const read=()=>adapter.review!(source,e);
  assert.match(raw,/BEGIN:VTODO/);assert.doesNotMatch(raw,/DURATION|DTEND|DUE;VALUE=DATE/);
  if(!value.startDate)assert.doesNotMatch(raw,/DTSTART/);
  assert.deepEqual((await read()).value,value);
  assert.equal(deadlineInstant(value),scheduleInstants(value).dueAt);
  for(const field of ['DUE;VALUE=DATE:20261024','DTSTART;VALUE=DATE:20261023','ATTENDEE:mailto:guest@example.invalid']){
   raw=scheduleIcal(e).replace('END:VTODO',field+'\r\nEND:VTODO');
   await assert.rejects(read(),{status:422});
  }
  raw=scheduleIcal(e).replace(/(DUE:\d{8}T\d{4})00Z/,'$159Z');
  await assert.rejects(read(),{status:422});
 }
});

test('AP17 additive upgrade, database, warning overview, workbook and durable date-only fallback',async t=>{
 const db=await fixture();t.after(()=>db.close());
 const serviceForPool=()=>scheduling(postgresScheduling(db.writerPool),undefined,schedulingWorkbook);
 let service=serviceForPool();
 const client=await db.pool.connect();
 try{
  for(const target of ['poc_schedule_validate(jsonb)','poc_schedule_review_choose(text,jsonb)']){
   await client.query('COMMENT ON FUNCTION public.'+target+' IS NULL');
   assert.equal(await schedulingReviewInstall(client,'poc_writer'),true);
   assert.equal(await schedulingReviewInstall(client,'poc_writer'),false);
  }
  for(const bad of [{endDate:''},{endTime:'24:00'},{startTime:'09:00'},{timeZone:''},{kind:'task'}])
   await assert.rejects(client.query('SELECT public.poc_schedule_validate($1::jsonb)',[{...deadline(),...bad}]),{code:'P0422'});
 }finally{client.release();}
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true)");
 const id=randomUUID(),value=deadline({warnings:defaultDeadlineWarnings()});
 const save=(value:ScheduleValue,expectedRevision:number)=>service.change('editor',{action:'save',sourceId,id,mutationId:randomUUID(),expectedRevision,value});
 const saved=await save(value,1);
 await db.restart();service=serviceForPool();
 assert.deepEqual((await service.entry('editor',id)).value,value);
 const attention=await service.attention('editor','2026-10-25',caseId);
 assert.equal(attention.overdue,1);
 assert.match(warningSummary(attention),/2026-10-24 um 00:15 Uhr · Europe\/Berlin/);
 const book=readLegacyWorkbook(await service.originalWorkbook('editor'));
 for(const [name,column] of [['Fristen',22],['Aufgaben',16]] as const){
  const sheet=book.sheets.find(s=>s.name===name)!;
  assert.equal(sheet.rows.find(row=>row[1]?.text===value.title)?.[column-1]?.text,'00:15');
 }
 await save({...value,endTime:''},saved.revision);
 assert.match(await service.ical('editor',id),/DUE;VALUE=DATE:20261024/);
 assert.equal((await service.entry('editor',id)).value.endTime,'');
});
