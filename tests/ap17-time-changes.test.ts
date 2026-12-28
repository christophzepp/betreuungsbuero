import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {scheduleValue,type ScheduleValue,type ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {dayAdd,reminderInstant,scheduleInstants,zoned} from '@betreuungsbuero/domain/scheduling-time';
import {occurrences,validateScheduleTimes} from '@betreuungsbuero/domain/scheduling-recurrence';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';
import {scheduling,type ScheduleRepository} from '@betreuungsbuero/application/scheduling';
import {projectScheduleImport} from '@betreuungsbuero/persistence/scheduling-import-project';
import {textCell} from '@betreuungsbuero/persistence/migration-values';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {readWarnings} from '../apps/web/scheduling-warnings.ts';

const id=randomUUID(),sourceId=randomUUID();
function value(day:string,fields:Partial<ScheduleValue>={}){
 return scheduleValue({...blankSchedule('',day),title:'Zeitprobe',...fields});
}
function item(v:ScheduleValue):ScheduleEntry{
 return {id,sourceId,owner:'editor',value:v,exceptions:{},deleted:false,syncState:'local',remoteId:'',etag:'',canWrite:true};
}
const daily={freq:'daily' as const,interval:1,count:3,until:''};
const care={identity:'b'.repeat(64),plan:{version:1 as const,sourceIdentity:'a'.repeat(64),mappingIdentity:'c'.repeat(64),cases:[],managers:[],sourceRows:[]}};
function preview(v:ScheduleValue){
 return projectScheduleImport(care,[{table:'calendar_events',ordinal:1,values:{id:textCell('1'),owner_user_id:textCell('1')}}],
  {version:1,actors:{'1':'editor'},values:{'calendar_events:1':v},attachments:{}});
}

test('AP17 whole-day leads and native event defaults preserve local time for all 100 R71 transition cases',()=>{
 const zones=['UTC','Europe/Berlin','America/New_York','Asia/Kolkata','Pacific/Auckland'];
 const dates=['2024-02-29','2024-12-31',...['2024-03-31','2024-10-27','2024-03-10','2024-11-03','2024-04-07','2024-09-29'].flatMap(day=>[dayAdd(day,-1),day,dayAdd(day,1)])];
 const options=new URLSearchParams({eventReminder:'auto'});
 const old=process.env.TZ;
 try{
  for(const timeZone of zones){
   process.env.TZ=timeZone;
   for(const day of dates){
    const v=value(day,{timeZone}),previous=new Date(dayAdd(day,-1)+'T09:00:00').toISOString();
    readWarnings(options,v);
    assert.equal(reminderInstant(v),previous);
    assert.ok(scheduleIcal(item(v)).includes('TRIGGER;VALUE=DATE-TIME:'+previous.replace(/[-:]/g,'').replace('.000','')));
    const exact=(Date.parse(day+'T09:00:00')-Date.parse(previous))/60000;
    assert.equal(reminderInstant({...v,reminderMinutes:exact}),previous);
    const timed=value(day,{timeZone,allDay:false,startTime:'11:00',endTime:'12:00'});
    readWarnings(options,timed);
    assert.equal(reminderInstant(timed),new Date(day+'T09:00:00').toISOString());
    const disabled=value(day,{timeZone});readWarnings(new URLSearchParams({eventReminder:'off'}),disabled);
    assert.equal(reminderInstant(disabled),'');
   }
  }
 }finally{if(old===undefined)delete process.env.TZ;else process.env.TZ=old;}
 const early=value('2026-03-28',{allDay:false,startTime:'08:15',endTime:'09:45'});
 readWarnings(options,early);assert.equal(early.reminderMinutes,0);
 const explicit=value('2026-03-28',{reminderMinutes:17});readWarnings(options,explicit);assert.equal(explicit.reminderMinutes,17);
});

test('AP17 moves preserve real duration over 30 and 60 minute transitions, repeated moves and completion',async()=>{
 for(const [zone,day,expected] of [
  ['Europe/Berlin','2026-03-28','05:30'],['Europe/Berlin','2026-10-24','03:30'],
  ['America/New_York','2026-03-07','05:30'],['America/New_York','2026-10-31','03:30'],
  ['Pacific/Auckland','2026-04-04','03:30'],['Pacific/Auckland','2026-09-26','05:30'],
  ['Australia/Lord_Howe','2026-04-04','04:00'],['Australia/Lord_Howe','2026-10-03','05:00']
 ]){
  const v=value('2026-01-02',{timeZone:zone,allDay:false,startTime:'22:30',endTime:'04:30',endDate:'2026-01-03',recurrence:daily});
  const e=item(v),service=scheduling({entry:async()=>e} as unknown as ScheduleRepository);
  const moved=scheduleValue(await service.exceptionValue('editor',id,v.startDate,'move',day));
  assert.equal(moved.endTime,expected);
  const t=scheduleInstants(moved);assert.equal(Date.parse(t.end)-Date.parse(t.start),6*3600000);
  e.exceptions[v.startDate]=moved;
  assert.deepEqual(await service.exceptionValue('editor',id,v.startDate,'done',''),{...moved,status:'done'});
  assert.equal((await service.exceptionValue('editor',id,v.startDate,'move','2026-02-01'))?.endTime,'04:30');
 }
});

test('AP10/AP17 preview and writes validate later folds and reminder gaps and never evaluate a day after COUNT',async()=>{
 const v=value('2026-03-28',{recurrence:daily,reminderTime:'02:30',reminderMinutes:0});
 assert.throws(()=>preview(v),/2026-03-29 02:30/);
 assert.throws(()=>preview({...v,recurrence:{...daily,count:0}}),/2026-03-29/);
 assert.throws(()=>preview({...v,reminderMinutes:1440}),/2026-03-29/);
 assert.doesNotThrow(()=>preview({...v,recurrence:{...daily,count:1}}));
 assert.doesNotThrow(()=>preview({...v,recurrence:{...daily,count:0,until:'2026-03-28'}}));
 const timed={...v,allDay:false,startTime:'02:30',endTime:'04:30'};
 assert.deepEqual(occurrences(item(timed),'2026-03-28','2026-04-01').map(o=>o.day),['2026-03-28','2026-03-30','2026-03-31']);
 const fold={...timed,startDate:'2026-10-24',endDate:'2026-10-24'};
 assert.throws(()=>preview(fold),/2026-10-25/);
 for(const disambiguation of ['earlier','later'] as const){
  const e=item(preview({...fold,disambiguation}).items[0].value);
  assert.equal(occurrences(e,'2026-10-25','2026-10-25')[0].start,zoned('2026-10-25','02:30','Europe/Berlin',disambiguation));
 }
 assert.doesNotThrow(()=>validateScheduleTimes({...fold,recurrence:{...daily,count:1}}));
 assert.doesNotThrow(()=>validateScheduleTimes(value('9999-12-31',{recurrence:{...daily,count:1}})));
 assert.throws(()=>validateScheduleTimes(value('9999-12-31',{recurrence:daily})),/Kalenders/);
 assert.throws(()=>dayAdd('',1),{status:422});
});
