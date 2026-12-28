import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {eventReader} from '@betreuungsbuero/persistence/events';
import {events} from '@betreuungsbuero/application/events';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {startServer} from '../apps/server/server.ts';
async function publish(db:any,id:string,caseKey=caseId){
  const receipt={status:'committed',caseId:caseKey,mutationId:id};
  await db.query('INSERT INTO poc_receipts(actor,mutation_id,case_id,fingerprint,receipt,operation) VALUES($1,$2,$3,$4,$5,$6)',['editor',id,caseKey,'a'.repeat(64),receipt,'test']);
  await db.query('INSERT INTO poc_outbox(actor,mutation_id,event_type,payload) VALUES($1,$2,$3,$4)',['editor',id,'health.note.changed',{caseId:caseKey,revision:2}]);
}
test('AP11: events are commit ordered, rolled-back events vanish, rights precede pagination and gaps require reset',{timeout:30000},async t=>{
  const db=await fixture();t.after(()=>db.close());const service=events(eventReader(db.writerPool)),a=await db.pool.connect(),b=await db.pool.connect();
  try{
    await a.query('BEGIN');await publish(a,randomUUID());assert.deepEqual((await service.read('editor',caseId,'0')).events,[]);
    await b.query('BEGIN');const second=publish(b,randomUUID());await a.query('COMMIT');await second;await b.query('COMMIT');
    assert.deepEqual((await service.read('editor',caseId,'0')).events.map(e=>e.cursor),['1','2']);
    await a.query('BEGIN');await publish(a,randomUUID());await a.query('ROLLBACK');assert.equal((await service.read('editor',caseId,'2')).cursor,'2');
    await publish(a,randomUUID(),otherCaseId);assert.equal((await service.read('reader',caseId,'2')).events.length,0);
    await assert.rejects(()=>service.read('reader',otherCaseId,'0'),{status:404});await assert.rejects(()=>service.read(null,caseId,'0'),{status:401});
    await db.pool.query('UPDATE poc_event_clock SET floor=cursor');const gap=await service.read('editor',caseId,'0');assert.equal(gap.reset,true);assert.equal(gap.cursor,'3');
    assert.equal((await service.read('editor',caseId,'999')).reset,true);
    await assert.rejects(()=>db.writerPool.query('SELECT * FROM poc_events'),{code:'42501'});
  }finally{await a.query('ROLLBACK');await b.query('ROLLBACK');a.release();b.release();}
});
test('AP11 F13: real SSE reconnect catches missed commits; revoked rights and expired sessions close the stream',{timeout:30000},async t=>{
  const db=await fixture();t.after(()=>db.close());const notes=postgresNotes(db.writerPool),service=events(eventReader(db.writerPool));let authenticated=true;
  const app=await startServer(healthNotes(notes),0,undefined,undefined,undefined,{authenticate:()=>authenticated?{actor:'editor',csrf:'synthetic'}:undefined},undefined,service);t.after(()=>app.close());
  const url=app.origin+`/api/v2/cases/${caseId}/events`,controllers:AbortController[]=[];t.after(()=>controllers.forEach(c=>c.abort()));
  const open=async(cursor='0')=>{const abort=new AbortController();controllers.push(abort);const response=await fetch(url,{headers:{Accept:'text/event-stream','Last-Event-ID':cursor},signal:abort.signal});assert.equal(response.status,200);const reader=response.body!.getReader();let buffered='';
    return {abort,async frame(){for(;;){const at=buffered.indexOf('\n\n');if(at>=0){const value=buffered.slice(0,at);buffered=buffered.slice(at+2);return value;}const chunk=await reader.read();if(chunk.done)return '';buffered+=new TextDecoder().decode(chunk.value);}}};};
  const first=await open();await first.frame();await notes.change('editor',{schemaVersion:1,caseId,mutationId:randomUUID(),expectedRevision:1,note:'DO_NOT_STREAM_FIELD'});
  let frame='';for(let n=0;n<10&&!frame.includes('"revision":2');n++)frame=await first.frame();assert.match(frame,/"revision":2/);assert.doesNotMatch(frame,/DO_NOT_STREAM_FIELD/);first.abort.abort();
  await notes.change('editor',{schemaVersion:1,caseId,mutationId:randomUUID(),expectedRevision:2,note:'offline change'});
  const resumed=await open('1');assert.match(await resumed.frame(),/"revision":3/);
  await db.pool.query('DELETE FROM poc_access WHERE actor=$1 AND case_id=$2',['editor',caseId]);
  let revoked='';for(let n=0;n<10&&!revoked.includes('access-revoked');n++)revoked=await resumed.frame();assert.match(revoked,/access-revoked/);assert.doesNotMatch(revoked,/revision|caseId|offline change/);
  assert.equal((await fetch(url)).status,404);
  await db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)',['editor',caseId]);const session=await open('2');await session.frame();authenticated=false;
  let expired='';for(let n=0;n<10&&!expired.includes('session-expired');n++)expired=await session.frame();assert.match(expired,/session-expired/);
  assert.equal((await fetch(url)).status,401);
});
