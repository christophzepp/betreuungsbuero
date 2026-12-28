import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {googleCalendarScheduling} from '@betreuungsbuero/persistence/scheduling-google';
import {caldavScheduling} from '@betreuungsbuero/persistence/scheduling-caldav';
import {scheduleValue,type ScheduleSource,type ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {blankSchedule} from '../apps/web/scheduling-html.ts';

const source:ScheduleSource={id:randomUUID(),provider:'google',account:'demo',kind:'event',enabled:true,writable:true,remote:'calendar',name:'Kalender',visibility:'private'};
const entry:ScheduleEntry={
 id:randomUUID(),sourceId:source.id,owner:'editor',value:scheduleValue({...blankSchedule('','2026-03-26'),allDay:false,
 startTime:'09:00',endTime:'10:00',title:'Serienprüfung',recurrence:{freq:'daily',interval:1,count:0,until:'2026-03-30'}}),
 deleted:false,canWrite:true,syncState:'pending',remoteId:'',etag:'',exceptions:{}
};

test('AP17 Google creates an owned recurrence once, confirms a lost reply by reading and isolates conflicting rules',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'series-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const tokenFile=join(dir,'token.json');
 await writeFile(tokenFile,JSON.stringify({accessToken:'SYNTHETIC',expiresAt:Date.now()+3600000,refreshToken:'SYNTHETIC_REFRESH',clientId:'SYNTHETIC',clientSecret:'',tokenUrl:'https://oauth2.googleapis.com/token'}),{mode:0o600});
 let stored:any,reads=0,posts=0;
 const provider=googleCalendarScheduling([{provider:'google',sourceId:source.id,calendarId:source.remote,tokenFile}],async(_url,init)=>{
  if(init?.method==='POST'){
   posts++;assert.equal(init.redirect,'manual');
   stored={...JSON.parse(String(init.body)),kind:'calendar#event',etag:'"1"'};
   throw Error('LOST');
  }
  assert.equal(init?.method,'GET');reads++;return Response.json(stored);
 });
 await assert.rejects(provider.write(source,entry),/LOST/);
 assert.equal(stored.id,entry.id.replaceAll('-',''));
 assert.deepEqual(stored.start,{dateTime:'2026-03-26T08:00:00.000Z',timeZone:'Europe/Berlin'});
 assert.deepEqual(stored.recurrence,['RRULE:FREQ=DAILY;INTERVAL=1;UNTIL=20260330T215900Z']);
 stored.recurrence=['RRULE:UNTIL=20260330T215900Z;FREQ=DAILY'];
 assert.deepEqual(await provider.reconcile!(source,entry),{remoteId:stored.id,etag:'"1"'});
 for(const recurrence of [[],['RRULE:FREQ=WEEKLY'],['RRULE:FREQ=DAILY;INTERVAL=1;INTERVAL=1;UNTIL=20260330T215900Z'],[...stored.recurrence,'EXDATE;VALUE=DATE:20260329']]){
  stored.recurrence=recurrence;assert.equal((await provider.reconcile!(source,entry))?.conflict,true);
 }
 for(const change of [{exceptions:{'2026-03-27':null}},{externalUid:'old'},{remoteId:stored.id,etag:'"1"'},{value:{...entry.value,disambiguation:'later' as const}}])
  assert.throws(()=>provider.prepare!(source,{...entry,...change}),{status:422});
 await assert.rejects(provider.review!(source,entry),{status:422});
 assert.equal(posts,1);assert.equal(reads,5);
});

test('AP17 CalDAV rejects mismatched collections, opaque identities and double-encoded paths before sending any request',async()=>{
 const collectionUrl='https://calendar.example.invalid/office/';
 const calendar={...source,provider:'caldav' as const,remote:collectionUrl};
 let requests=0;
 const adapter=caldavScheduling([{sourceId:source.id,collectionUrl,authorization:'SYNTHETIC'}],async()=>{requests++;return new Response(null,{status:409});});
 for(const change of [{sourceId:randomUUID()},{externalUid:'imported'},{remoteId:'%252e%252e.ics',etag:'"1"'},{remoteId:'other%00.ics',etag:'"1"'}])
  assert.throws(()=>adapter.prepare!(calendar,{...entry,...change}));
 assert.throws(()=>adapter.prepare!({...calendar,remote:collectionUrl+'other/'},entry));
 assert.throws(()=>adapter.prepare!({...calendar,kind:'task'},entry));
 assert.equal(requests,0);
 assert.equal((await adapter.write(calendar,entry)).conflict,true);
 assert.equal(requests,1);
});
