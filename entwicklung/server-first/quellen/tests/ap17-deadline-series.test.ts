import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {scheduleValue,defaultDeadlineWarnings,type ScheduleEntry,type ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';
import {occurrences,occurrenceValue} from '@betreuungsbuero/domain/scheduling-recurrence';
import {caldavScheduling} from '@betreuungsbuero/persistence/scheduling-caldav';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {fixture} from '../tools/test-lab/fixture.ts';
import {blankSchedule} from '../apps/web/scheduling-html.ts';

const sourceId=randomUUID(),collectionUrl='https://calendar.example.invalid/due/';
const source={id:sourceId,provider:'caldav' as const,account:'Prüfung',remote:collectionUrl,kind:'task' as const,
 name:'Fristen',enabled:true,writable:true,visibility:'public' as const};
const config={sourceId,collectionUrl,authorization:'SYNTHETIC'};
const start='2026-03-28',rule={freq:'daily' as const,interval:1,count:3,until:''};
function entry(changes:Partial<ScheduleValue>={}):ScheduleEntry{
 const value=scheduleValue({...blankSchedule('',start),kind:'deadline',title:'Frist',endTime:'09:15',recurrence:rule,...changes});
 return {id:randomUUID(),sourceId,owner:'editor',value,exceptions:{},deleted:false,syncState:'pending',remoteId:'',etag:'',canWrite:true};
}

test('AP17 civil cut-offs retain their wall clock when an exact duration would shift across DST',()=>{
 const e=entry({warnings:defaultDeadlineWarnings()}),before=structuredClone(e);
 const raw=scheduleIcal(e);
 assert.deepEqual(e,before);
 assert.match(raw,/BEGIN:VTIMEZONE\r\nTZID:Europe\/Berlin/);
 assert.match(raw,/DTSTART;TZID=Europe\/Berlin:20260328T000000\r\nDUE;TZID=Europe\/Berlin:20260328T091500/);
 assert.match(raw,/RRULE:FREQ=DAILY;INTERVAL=1;COUNT=3/);
 assert.match(raw,/DTSTART:20260328T230000Z\r\nDUE:20260329T071500Z\r\nRECURRENCE-ID;TZID=Europe\/Berlin:20260329T000000/);
 assert.deepEqual(occurrences(e,start,'2026-03-30').map(o=>o.dueAt),[
  '2026-03-28T08:15:00.000Z','2026-03-29T07:15:00.000Z','2026-03-30T07:15:00.000Z'
 ]);
 assert.deepEqual(raw.split('\r\n').filter(l=>l.startsWith('UID:')),Array(2).fill('UID:'+e.id+'@betreuungsbuero'));
 assert.doesNotMatch(raw,/DURATION|DTEND|VALARM|VEVENT|VALUE=DATE/);
 assert.ok(raw.split('\r\n').every(l=>Buffer.byteLength(l)<=75));
});

test('AP17 multi-day spans and autumn folds produce precise overrides, explicit exceptions take precedence',()=>{
 const e=entry({startDate:'2026-10-23',endDate:'2026-10-24',endTime:'02:10',disambiguation:'later',
  recurrence:{...rule,count:0,until:'2026-10-26'}});
 let raw=scheduleIcal(e);
 assert.match(raw,/RRULE:FREQ=DAILY;INTERVAL=1;UNTIL=20261026T225900Z/);
 assert.match(raw,/DUE:20261025T011000Z\r\nRECURRENCE-ID;TZID=Europe\/Berlin:20261024T000000/);
 assert.match(raw,/DUE:20261026T011000Z\r\nRECURRENCE-ID;TZID=Europe\/Berlin:20261025T000000/);
 e.exceptions['2026-10-24']=null;
 e.exceptions['2026-10-25']={...occurrenceValue(e.value,'2026-10-27'),status:'done'};
 raw=scheduleIcal(e);
 assert.match(raw,/EXDATE;TZID=Europe\/Berlin:20261024T000000/);
 assert.match(raw,/DUE:20261028T011000Z\r\nRECURRENCE-ID;TZID=Europe\/Berlin:20261025T000000\r\nSTATUS:COMPLETED/);
 assert.equal(raw.match(/BEGIN:VTODO/g)?.length,2);
 assert.doesNotMatch(raw,/DUE:2026102[56]/);
});

test('AP17 month end, missing leap days and date-only series keep their own rules and types',()=>{
 const month=entry({startDate:'2026-01-31',endDate:'2026-01-31',recurrence:{...rule,freq:'monthly'}});
 month.exceptions['2026-03-31']=null;
 assert.match(scheduleIcal(month),/RRULE:FREQ=MONTHLY;INTERVAL=1;COUNT=3\r\nEXDATE;TZID=Europe\/Berlin:20260331T000000/);
 const leap=entry({startDate:'2024-02-29',endDate:'2024-02-29',recurrence:{...rule,freq:'yearly'}});
 leap.exceptions['2032-02-29']=null;
 assert.match(scheduleIcal(leap),/EXDATE;TZID=Europe\/Berlin:20320229T000000/);
 const plain=entry({endTime:'',recurrence:{...rule,count:0,until:'2026-03-31'}});
 plain.exceptions['2026-03-29']=null;
 assert.match(scheduleIcal(plain),/DUE;VALUE=DATE:20260328\r\nRRULE:FREQ=DAILY;INTERVAL=1;UNTIL=20260331\r\nEXDATE;VALUE=DATE:20260329/);
});

test('AP17 a nonrepresentable recurrence cannot send even one CalDAV request',async()=>{
 let requests=0;
 const provider=caldavScheduling([config],async()=>{requests++;return new Response(null,{status:201});});
 const original=entry(),moved=occurrenceValue(original.value,'2026-03-29');
 for(const e of [entry({recurrence:{...rule,count:0}}),entry({recurrence:{...rule,count:2001}}),
  entry({endTime:'00:00'}),entry({endTime:'02:30'}),entry({reminderMinutes:20,reminderTime:'08:00'}),
  entry({startDate:'2026-10-25',endDate:'2026-10-25',endTime:'02:10',disambiguation:'later'}),
  {...original,exceptions:{'2026-04-04':null}},
  ...[{endTime:''},{startDate:''},{timeZone:'Europe/London'},{visibility:'private' as const},{reminderMinutes:12,reminderTime:'14:30'}]
    .map(change=>({...original,exceptions:{'2026-03-29':{...moved,...change}}}))
 ]){
  assert.throws(()=>provider.prepare!(source,e),{status:422});
  await assert.rejects(provider.write(source,e),{status:422});
 }
 assert.equal(requests,0);
});

test('AP17 CalDAV series survives response loss and restart, a changed cut-off cannot trigger a duplicate write',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true)");
 const e=entry(),id=e.id;
 let raw='',writes=0,reads=0,condition='';
 const provider=caldavScheduling([config],async(_,init)=>{
  if(init?.method==='PUT'){
   writes++;condition=new Headers(init.headers).get('if-none-match')??'';
   raw=String(init.body);throw Error('LOST');
  }
  reads++;return new Response(raw,{headers:{etag:'"v1"'}});
 });
 let service=scheduling(postgresScheduling(db.writerPool),provider);
 const run=async(action:string,extra={})=>service.change('editor',{action,id,mutationId:randomUUID(),
  expectedRevision:(await db.pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision,...extra});
 await run('source',{id:sourceId,source});
 await run('save',{sourceId,value:e.value});
 await run('dispatch');
 assert.equal((await service.entry('editor',id)).syncState,'unknown');
 assert.equal(condition,'*');assert.equal(raw,scheduleIcal(e));
 await db.restart();service=scheduling(postgresScheduling(db.writerPool),provider);
 assert.equal(await service.ical('editor',id),raw);
 await assert.rejects(run('dispatch'),{status:409});
 await run('reconcile');
 const stored=await service.entry('editor',id);
 assert.equal(stored.syncState,'synced');assert.equal(stored.remoteId,id+'.ics');
 raw=raw.replace('DUE:20260329T071500Z','DUE:20260329T071600Z');
 assert.equal((await provider.reconcile!(source,e))?.conflict,true);
 await assert.rejects(provider.review!(source,stored),{status:422});
 assert.equal(writes,1);assert.equal(reads,2);
});
