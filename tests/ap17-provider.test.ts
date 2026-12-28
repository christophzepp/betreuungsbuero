import {withProviderNetwork} from '@betreuungsbuero/persistence/provider-network';
import {providerFetch} from '@betreuungsbuero/persistence/provider-fetch';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {fixture} from '../tools/test-lab/fixture.ts';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {caldavScheduling} from '@betreuungsbuero/persistence/scheduling-caldav';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';
import {timezoneComponent} from '../packages/domain/scheduling-timezone.ts';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {scheduleValue} from '@betreuungsbuero/contracts/scheduling';
const value={...blankSchedule('','2026-10-02'),title:'Synthetischer Kalender'};
test('AP17 real HTTP CalDAV transport uses conditional identity, durable uncertainty and read-only reconciliation',{timeout:90000},async t=>{
 let raw='',etag='"1"',writes=0,reads=0,lose=true;const calls:{method:string;path:string;match:string|undefined}[]=[];
 const server=createServer(async(req,res)=>{assert.equal(req.headers.authorization,'Bearer SYNTHETIC_ONLY');calls.push({method:req.method!,path:req.url!,match:req.headers['if-match'] as string});if(req.method==='GET'){reads++;if(!raw){res.writeHead(404);res.end();return;}res.setHeader('etag',etag);res.end(raw);return;}
  writes++;if(req.method==='PUT'){assert.equal(req.headers['if-none-match'],'*');for await(const c of req)raw+=c;res.statusCode=201;if(!lose)res.setHeader('etag',etag);res.end();}else if(req.method==='DELETE'){assert.equal(req.headers['if-match'],etag);raw='';res.statusCode=204;res.end();}
 });await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise<void>(r=>server.close(()=>r())));const address=server.address();if(!address||typeof address==='string')throw Error('listener');
 const db=await fixture();t.after(()=>db.close());await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true)");const sourceId=randomUUID(),id=randomUUID(),provider=caldavScheduling([{sourceId,collectionUrl:`http://127.0.0.1:${address.port}/calendar/`,authorization:'Bearer SYNTHETIC_ONLY'}],(url,init)=>withProviderNetwork({privateTargets:[{host:'127.0.0.1',port:address.port,addresses:['127.0.0.1']}]},()=>providerFetch(url,init)));const s=scheduling(postgresScheduling(db.writerPool),provider);
 const run=async(action:string,extra={})=>s.change('editor',{action,id,expectedRevision:(await db.pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision,mutationId:randomUUID(),...extra});
 await run('source',{id:sourceId,source:{id:sourceId,provider:'caldav',account:'synthetic',remote:'calendar',kind:'event',name:'Gleich',enabled:true,writable:true,visibility:'public'}});await run('save',{sourceId,value});
 const dispatch=await run('dispatch');assert.equal((await s.entry('editor',id)).syncState,'unknown');assert.equal(writes,1);assert.equal((await s.receipt('editor',dispatch.mutationId)).status,'committed');
 await assert.rejects(run('dispatch'),(e:any)=>e.status===409);assert.equal(writes,1);await run('reconcile');assert.equal(reads,1);assert.equal(writes,1);assert.equal((await s.entry('editor',id)).syncState,'synced');
 await run('remove');lose=false;const removed=await run('dispatch');assert.equal(writes,2);assert.equal((await s.entry('editor',id)).syncState,'synced');assert.ok(calls.every(c=>c.path===`/calendar/${id}.ics`));assert.equal((await s.history('editor',id)).filter(h=>h.action==='provider-result').length,2);
 // Receipts never expose claim tokens; unknown effects remain persisted across service reconstruction.
 assert.equal((await scheduling(postgresScheduling(db.writerPool)).receipt('editor',removed.mutationId) as any).claimToken,undefined);
});
test('AP17 provider preflight, timeout, conflict and absent-object reconciliation do not cause extra effects',async()=>{
 const id=randomUUID(),source={id:randomUUID(),provider:'caldav' as const,account:'test',remote:'test',kind:'event' as const,name:'test',enabled:true,writable:true,visibility:'public' as const};const entry={id,sourceId:source.id,owner:'editor',value,exceptions:{},deleted:false,syncState:'unknown' as const,remoteId:'',etag:'',canWrite:true};let count=0;
 const adapter=caldavScheduling([{sourceId:source.id,collectionUrl:'https://calendar.example.invalid/list/',authorization:'Basic synthetic'}],async()=>{count++;return new Response(null,{status:412});});assert.equal((await adapter.write(source,entry)).conflict,true);assert.equal(count,1);
 assert.throws(()=>adapter.prepare!(source,{...entry,remoteId:'../foreign.ics',etag:'"1"'}));assert.throws(()=>adapter.prepare!(source,{...entry,remoteId:'valid.ics',etag:'W/"1"'}));assert.equal(count,1);
 const missing=caldavScheduling([{sourceId:source.id,collectionUrl:'https://calendar.example.invalid/list/',authorization:'synthetic'}],async()=>new Response(null,{status:404}));assert.equal((await missing.reconcile!(source,entry))?.retry,true);assert.equal((await missing.reconcile!(source,{...entry,deleted:true}))?.etag,'deleted');
 const different=caldavScheduling([{sourceId:source.id,collectionUrl:'https://calendar.example.invalid/list/',authorization:'synthetic'}],async()=>new Response('BEGIN:VCALENDAR\r\nremote edit\r\nEND:VCALENDAR',{headers:{etag:'"other"'}}));assert.equal((await different.reconcile!(source,entry))?.conflict,true);
 const unavailable=caldavScheduling([{sourceId:source.id,collectionUrl:'https://calendar.example.invalid/list/',authorization:'synthetic'}],async()=>{throw Error('synthetic network timeout');});await assert.rejects(unavailable.write(source,entry),/timeout/);
});
test('AP17 timed iCalendar series carry explicit timezone transitions and preserve imported UID',()=>{
 const timed=scheduleValue({...value,allDay:false,startDate:'2026-03-28',endDate:'2026-03-28',startTime:'09:00',endTime:'10:00',recurrence:{freq:'daily',interval:1,count:4,until:''},reminderMinutes:15});
 const e={id:randomUUID(),sourceId:randomUUID(),owner:'editor',value:timed,exceptions:{},deleted:false,syncState:'local' as const,remoteId:'',externalUid:'historical-uid@example.invalid',etag:'',canWrite:true};const ics=scheduleIcal(e);assert.match(ics,/BEGIN:VTIMEZONE/);assert.match(ics,/TZOFFSETFROM:\+0100\r\nTZOFFSETTO:\+0200/);assert.match(ics,/DTSTART;TZID=Europe\/Berlin:20260328T090000/);assert.match(ics,/UID:historical-uid@example.invalid/);assert.match(ics,/TRIGGER:-PT15M/);
 const unlimited=timezoneComponent({...timed,recurrence:{freq:'weekly',interval:1,count:0,until:''}}).join('\n');assert.match(unlimited,/RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU/);assert.match(unlimited,/RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU/);
});
