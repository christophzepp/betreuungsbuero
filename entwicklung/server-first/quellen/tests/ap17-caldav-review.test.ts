import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {caldavScheduling} from '@betreuungsbuero/persistence/scheduling-caldav';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';
import {scheduleValue,type ScheduleSource,type ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {providerReviewHtml,providerReviewForm} from '../apps/web/scheduling-review-html.ts';
import type {AppContext} from '@betreuungsbuero/http-context';

const ctx={csrf:'SYNTHETIC'} as AppContext;
const source=(kind:'task'|'event'):ScheduleSource=>({id:randomUUID(),provider:'caldav',account:'Büro',remote:'https://calendar.example.invalid/'+kind+'/',
 kind,name:'Arbeitskalender',enabled:true,writable:true,visibility:'public'});
const entry=(s:ScheduleSource):ScheduleEntry=>({
 id:randomUUID(),sourceId:s.id,owner:'editor',value:scheduleValue({...blankSchedule(caseId,'2026-10-24'),kind:s.kind,title:'Lokal',location:'Büro',priority:'high'}),
 exceptions:{},deleted:false,syncState:'pending',remoteId:'',etag:'',canWrite:true
});
function simulated(s:ScheduleSource,e:ScheduleEntry){
 const state={writes:0,reads:0,match:'',etag:'"2"',status:200,raw:scheduleIcal(e)};
 const provider=caldavScheduling([{sourceId:s.id,collectionUrl:s.remote,authorization:'SYNTHETIC'}],async(url,init)=>{
  assert.equal(String(url),s.remote+e.id+'.ics');assert.equal(init?.redirect,'manual');
  if(init?.method==='GET'){
   state.reads++;return new Response(state.raw,{status:state.status,headers:{etag:state.etag}});
  }
  assert.equal(init?.method,'PUT');state.writes++;
  state.match=new Headers(init.headers).get('if-match')??'';
  if(state.match!==state.etag)return new Response(null,{status:412});
  state.raw=String(init.body);state.etag='"3"';
  return new Response(null,{status:204,headers:{etag:state.etag}});
 });
 return {state,provider};
}

test('AP17 CalDAV review preserves folds, inclusive end dates and protected values. Foreign UIDs, guests, unrepresentable fields and changed alarms stop the comparison',async()=>{
 const s=source('event'),e=entry(s),{provider,state}=simulated(s,e);
 const review=()=>provider.review!(s,e);
 assert.match(providerReviewForm(ctx,e,s,3),/Anbieterwerte vergleichen/);
 const title='Geklappt, ' + 'Text mit äöü; '.repeat(9);
 const changed=scheduleValue({...e.value,title,description:'Zeile eins, \\Ordner\nZeile zwei; Ende',startDate:'2026-10-25',endDate:'2026-10-25',startTime:'02:10',endTime:'02:40',allDay:false,disambiguation:'later'});
 state.raw=scheduleIcal({...e,value:changed});
 assert.deepEqual((await review()).value,changed);
 state.raw=scheduleIcal(e).replace('DTEND;VALUE=DATE:20261025','DTEND;VALUE=DATE:20261027');
 assert.equal((await review()).value.endDate,'2026-10-26');
 const base=state.raw;
 for(const addition of ['ATTENDEE;CN=Fremd:mailto:guest@example.invalid','ORGANIZER:mailto:someone@example.invalid','PRIORITY:1','UID:other','CLASS:PRIVATE',
  'ATTACH:synthetic','RRULE:FREQ=DAILY','SUMMARY:Doppelt','BEGIN:VALARM\r\nACTION:EMAIL\r\nEND:VALARM','DTSTART:20261025T080000Z','END:VEVENT\r\nBEGIN:VEVENT']){
  state.raw=base.replace('END:VEVENT',addition+'\r\nEND:VEVENT');
  await assert.rejects(review(),{status:422});
 }
 const bound={...e,remoteId:e.id+'.ics',etag:state.etag};
 for(const unsafe of [base.replace(e.id,randomUUID()),base.replace('END:VEVENT','ATTEN\r\n DEE:mailto:guest@example.invalid\r\nEND:VEVENT')]){
  state.raw=unsafe;await assert.rejects(review(),{status:422});
  assert.equal((await provider.write(s,bound)).conflict,true);
  assert.equal((await provider.write(s,{...bound,deleted:true})).conflict,true);
 }
 e.value.reminderMinutes=15;state.raw=scheduleIcal(e);assert.equal((await review()).value.reminderMinutes,15);
 state.raw=state.raw.replace('TRIGGER;VALUE=DATE-TIME:', 'TRIGGER;VALUE=OTHER:');await assert.rejects(review(),{status:422});
 state.etag='W/"2"';await assert.rejects(review(),{status:409});
 state.status=404;await assert.rejects(review(),{status:409});
 assert.equal((await provider.reconcile!(s,{...e,remoteId:e.id+'.ics',etag:'"1"'}))?.conflict,true);
 state.status=200;state.raw='a'.repeat(1024*1024+1);await assert.rejects(review(),/SCHEDULING_PROVIDER_SIZE/);
 assert.equal(state.writes,0);
});

test('AP17 CalDAV accepts individual changes only, keeps local title and requires explicit version-checked dispatch',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true)");
 const s=source('event'),e=entry(s),{provider,state}=simulated(s,e);
 const service=scheduling(postgresScheduling(db.writerPool),provider);
 const rev=async()=>Number((await db.pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision);
 const run=async(action:string,extra={})=>service.change('editor',{action,id:e.id,expectedRevision:await rev(),mutationId:randomUUID(),...extra});
 await run('source',{id:s.id,source:s});await run('save',{sourceId:s.id,value:e.value});
 const value=scheduleValue({...e.value,title:'<script>Test</script>',location:'Extern',startDate:'2026-10-28',endDate:'2026-10-28'});
 state.raw=scheduleIcal({...e,value});
 const q=await service.providerReview('editor',e.id,await rev(),randomUUID());
 const html=providerReviewHtml(ctx,q);
 assert.match(html,/Nur externe Terminzeit/);assert.match(html,/Nur externen Ort/);assert.doesNotMatch(html,/<script>/);
 const choice={reviewId:q.id,expectedRevision:q.revision,mutationId:randomUUID(),choice:'remoteTime'};
 const result=await service.providerReviewChoose('editor',choice);
 assert.deepEqual(await service.providerReviewChoose('editor',choice),result);
 const reviewed=await service.entry('editor',e.id);
 assert.deepEqual(reviewed.value,{...e.value,startDate:value.startDate,endDate:value.endDate});
 assert.equal(reviewed.syncState,'pending');assert.equal(state.writes,0);
 state.etag='"newer"';await run('dispatch');
 assert.equal((await service.entry('editor',e.id)).syncState,'conflict');assert.equal(state.writes,0);
 assert.equal(state.raw,scheduleIcal({...e,value}));
 const second=await service.providerReview('editor',e.id,await rev(),randomUUID());
 await service.providerReviewChoose('editor',{reviewId:second.id,expectedRevision:second.revision,mutationId:randomUUID(),choice:'remoteLocation'});
 await run('dispatch');const synced=await service.entry('editor',e.id);
 assert.equal(synced.syncState,'synced');assert.equal(synced.value.location,'Extern');assert.equal(synced.value.title,'Lokal');
 assert.equal(state.raw,scheduleIcal(synced));assert.equal(state.match,'"newer"');
});

test('AP17 CalDAV task completion preserves all other values and external deadline changes can never close or reschedule the internal deadline',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true)");
 for(const kind of ['deadline','task','followup'] as const){
  const s=source('task'),e=entry(s);s.remote+=kind+'/';e.value.kind=kind;
  const {provider,state}=simulated(s,e),service=scheduling(postgresScheduling(db.writerPool),provider);
  const rev=async()=>Number((await db.pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision);
  const run=async(action:string,extra={})=>service.change('editor',{action,id:e.id,expectedRevision:await rev(),mutationId:randomUUID(),...extra});
  await run('source',{id:s.id,source:s});await run('save',{sourceId:s.id,value:e.value});
  if(kind==='deadline'){
   e.value.endTime='11:30';await run('save',{sourceId:s.id,value:e.value});
   state.raw=scheduleIcal(e);assert.match(state.raw,/DUE:20261024T093000Z/);
   assert.deepEqual((await provider.review!(s,e)).value,e.value);
   for(const time of ['DUE:20261024T094500Z','DUE;VALUE=DATE:20261024']){
    state.raw=scheduleIcal(e).replace('DUE:20261024T093000Z',time);
    const altered=await service.providerReview('editor',e.id,await rev(),randomUUID());
    assert.doesNotMatch(providerReviewHtml(ctx,altered),/value="remote"/);
    await assert.rejects(service.providerReviewChoose('editor',{reviewId:altered.id,expectedRevision:altered.revision,mutationId:randomUUID(),choice:'remote'}),{status:409});
    assert.equal((await service.entry('editor',e.id)).value.endTime,'11:30');
   }
  }
  state.raw=scheduleIcal({...e,value:{...e.value,title:'Extern',endDate:'2026-10-28',status:'done'}}).replace('END:VTODO','COMPLETED:20261026T100000Z\r\nPERCENT-COMPLETE:100\r\nEND:VTODO');
  const q=await service.providerReview('editor',e.id,await rev(),randomUUID());
  const choose=(choice:string)=>service.providerReviewChoose('editor',{reviewId:q.id,expectedRevision:q.revision,mutationId:randomUUID(),choice});
  const html=providerReviewHtml(ctx,q);
  await assert.rejects(choose('remoteTime'));
  if(kind==='deadline'){
   assert.doesNotMatch(html,/value="remote"/);assert.match(html,/interne[n]? Fristenverwaltung/);
   await assert.rejects(choose('remote'),{status:409});await assert.rejects(choose('remoteStatus'));
   assert.deepEqual((await service.entry('editor',e.id)).value,e.value);
   await choose('local');
  }else{
   assert.match(html,/Nur externen Erledigungsstand/);await choose('remoteStatus');
   assert.deepEqual((await service.entry('editor',e.id)).value,{...e.value,status:'done'});
  }
  assert.equal(state.writes,0);
 }
});
