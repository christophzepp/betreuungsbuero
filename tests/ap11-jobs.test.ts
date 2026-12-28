import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from '../tools/test-lab/fixture.ts';
import {jobQueue,assertJobRole} from '@betreuungsbuero/persistence/jobs';
import {jobWorker} from '@betreuungsbuero/application/jobs';
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
test('AP11: global slots, service isolation, effect identity, backpressure and stale-owner fencing',{timeout:30000},async t=>{
  const db=await fixture();t.after(()=>db.close());const q=jobQueue(db.jobPool);
  await assertJobRole(db.jobPool);await assert.rejects(()=>assertJobRole(db.pool),/WORKER_ROLE_NOT_READY/);await assert.rejects(()=>assertJobRole(db.writerPool));
  await db.pool.query('GRANT UPDATE(state) ON poc_jobs TO poc_job_worker');await assert.rejects(()=>assertJobRole(db.jobPool),/WORKER_ROLE_NOT_READY/);await db.pool.query('REVOKE UPDATE(state) ON poc_jobs FROM poc_job_worker');
  await q.control(false,{maxRunning:2,maxHeavy:1,maxQueued:2});
  const first=await q.enqueue('ocr','local','ocr-1',{});assert.equal(await q.enqueue('ocr','local','ocr-1',{}),first);
  await assert.rejects(()=>q.enqueue('ocr','local','ocr-1',{different:true}),{code:'P0409'});
  await q.enqueue('ocr','local','ocr-2',{});await assert.rejects(()=>q.enqueue('ocr','local','ocr-3',{}),{code:'P0429'});
  await q.enqueue('provider','calendar','provider-1',{});await q.enqueue('provider','calendar','provider-2',{});await q.enqueue('provider','fax','provider-3',{});
  const claims=(await Promise.all(Array.from({length:8},()=>q.claim(3000)))).filter(x=>x!==null);assert.equal(claims.length,2);assert.equal(claims.filter(x=>x.kind==='ocr').length,1);
  const heavy=claims.find(x=>x.kind==='ocr')!,provider=claims.find(x=>x.kind==='provider')!;
  await db.pool.query("UPDATE poc_jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1",[heavy.id]);
  const replacement=await q.claim(3000);assert.ok(replacement);assert.notEqual(replacement.token,heavy.token);
  assert.equal(await q.finish(heavy,'stale'),false);assert.equal(await q.heartbeat(heavy,3000),false);assert.equal(await q.dispatch(heavy),false);
  await q.finish(replacement,'new-result');await q.dispatch(provider);await q.fail(provider,false);assert.equal((await q.status(provider.id))?.state,'unknown');
  const next=await q.claim(3000);assert.ok(next);assert.notEqual(next.id,provider.id);
  await assert.rejects(()=>db.jobPool.query("UPDATE poc_jobs SET state='succeeded'"),{code:'42501'});
});
test('AP11: heartbeats keep ownership; force-stop retains repeatable work and drain stops new claims',{timeout:30000},async t=>{
  const db=await fixture();t.after(()=>db.close());const q=jobQueue(db.jobPool);await q.control(false,{maxRunning:1,maxHeavy:1,maxQueued:10});
  const id=await q.enqueue('ocr','local','heartbeat',{});let entered!:()=>void;const start=new Promise<void>(r=>entered=r);
  const worker=jobWorker(q,{ocr:async(_job,signal)=>{entered();await new Promise<void>(r=>signal.addEventListener('abort',()=>r(),{once:true}));throw new Error('cancelled');}},{leaseMs:300,timeoutMs:5000,pollMs:10});
  worker.start();await start;await delay(650);assert.equal(await q.claim(300),null);assert.equal((await q.status(id))?.attempts,1);
  await worker.stop(true);assert.equal((await q.status(id))?.state,'pending');assert.equal(worker.busy,false);
  await q.control(true);assert.equal(await q.claim(300),null);await q.control(false);await db.pool.query('UPDATE poc_jobs SET available_at=clock_timestamp()');
  const retry=await q.claim(300);assert.equal(retry?.id,id);assert.equal(retry?.attempts,2);
  await q.finish(retry!,'completed');const drainId=await q.enqueue('folder','local','drain-1',{}),waiting=await q.enqueue('folder','local','drain-2',{});
  let enter!:()=>void,release!:()=>void;const began=new Promise<void>(r=>enter=r),held=new Promise<void>(r=>release=r);
  const drain=jobWorker(q,{folder:async()=>{enter();await held;return 'folder:done';}},{pollMs:10});drain.start();await began;
  let stopped=false;const stop=drain.stop().then(()=>{stopped=true;});await delay(20);assert.equal(stopped,false);release();await stop;
  assert.equal((await q.status(drainId))?.state,'succeeded');assert.equal((await q.status(waiting))?.state,'pending');
});
test('AP11: scheduler serializes ticks, coalesces missed intervals and preserves work when full or paused',{timeout:30000},async t=>{
  const db=await fixture();t.after(()=>db.close());const q=jobQueue(db.jobPool);
  await q.control(false,{maxRunning:1,maxHeavy:1,maxQueued:1});
  await db.pool.query("INSERT INTO poc_schedules(id,kind,service,payload,interval_seconds,next_at) VALUES($1,'ocr','local','{}',3600,clock_timestamp()-interval '3 days')",[randomUUID()]);
  assert.equal((await Promise.all([q.tick(),q.tick(),q.tick()])).reduce((a,b)=>a+b,0),1);
  await db.pool.query("UPDATE poc_schedules SET next_at=clock_timestamp()-interval '1 second'");assert.equal(await q.tick(),0);
  assert.equal((await db.pool.query('SELECT sequence::text n FROM poc_schedules')).rows[0].n,'1');
  const job=await q.claim(3000);await q.finish(job!,'artifact:1');await q.control(true);assert.equal(await q.tick(),0);
  await q.control(false);assert.equal(await q.tick(),1);assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_jobs')).rows[0].n,2);
});
test('AP11: retries stop at five; dispatched provider uncertainty never becomes an automatic retry',{timeout:30000},async t=>{
  const db=await fixture();t.after(()=>db.close());const q=jobQueue(db.jobPool),id=await q.enqueue('ocr','local','retry',{});
  for(let i=1;i<=5;i++){const j=await q.claim(3000);assert.equal(j?.attempts,i);await q.fail(j!,false);await db.pool.query('UPDATE poc_jobs SET available_at=clock_timestamp()');}
  assert.equal((await q.status(id))?.state,'failed');assert.equal(await q.claim(3000),null);
  const external=await q.enqueue('provider','mail','send',{});const j=await q.claim(3000);await q.dispatch(j!);await q.fail(j!,false);
  assert.equal((await q.status(external))?.state,'unknown');assert.equal(await q.claim(3000),null);assert.equal(await q.finish(j!,'late'),false);
  assert.equal(await q.reconcile(external,'provider-confirmed:123'),true);assert.equal((await q.status(external))?.state,'succeeded');assert.equal(await q.reconcile(external,'other'),false);
});
