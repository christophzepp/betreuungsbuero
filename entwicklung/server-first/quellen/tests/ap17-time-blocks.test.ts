import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {scheduleCommand} from '@betreuungsbuero/contracts/scheduling';
import {action,loader} from '../apps/web/routes/scheduling.ts';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {schedulingReviewInstall} from '../ops/scheduling-review-install.ts';

const calendar='17171717-0000-4000-8000-000000000001',tasks='17171717-0000-4000-8000-000000000002';
const startDate='2027-01-18',startTime='14:00',timeZone='Europe/Berlin',disambiguation='reject';
const slot={startDate,startTime,endDate:startDate,endTime:'14:45',timeZone,disambiguation};
const query={from:startDate,through:startDate,caseId,kind:'',after:''};
const deadline={...blankSchedule(caseId,startDate),kind:'deadline',title:'Nur intern',description:'Vertraulicher Text'};
test('AP17 reserve, move and release require distinct confirmations and preserve the original deadline, unrelated event and history',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true)");
 const service=scheduling(postgresScheduling(db.writerPool)),origin='https://office.example.invalid';
 const context=createAppContext({actor:'editor',origin,scheduling:service,csrf:'test',closeUnreadBody(){},
  settings:{async read(){return {timeZone};}}} as unknown as AppContext);
 const base=origin+'/organisation?from='+startDate+'&through='+startDate+'&caseId='+caseId;
 const read=async()=>{
  const response=await loader({context,request:new Request(base),url:new URL(base),pattern:'/organisation',params:{}});
  assert.equal(response.status,200);return response.text();
 };
 const submit=async(fields:Record<string,string>)=>{
  const request=new Request(base,{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf:'test',mutationId:randomUUID(),...fields})});
  return action({context,request,url:new URL(base),pattern:'/organisation',params:{}});
 };
 const id=randomUUID(),parentId=randomUUID(),existing=randomUUID();
 const save=(id:string,expectedRevision:number,sourceId:string,value:unknown)=>service.change('editor',{action:'save',id,sourceId,value,expectedRevision,mutationId:randomUUID()});
 await save(parentId,1,tasks,deadline);
 const ordinary={...blankSchedule(caseId,startDate),title:'Bestand'};
 await save(existing,2,calendar,ordinary);
 const form=await read();
 assert.match(form,/Zeit blocken/);assert.match(form,/name="duration"[^>]+value="30"/);
 const fields={startDate,startTime,duration:'45',timeZone,disambiguation};
 const reserve={id,parentId,sourceId:calendar,revision:'3',action:'reserveTime',mutationId:randomUUID(),...fields};
 assert.equal((await submit(reserve)).status,422);
 assert.equal((await service.read('editor',query)).occurrences.length,2);
 for(let i=0;i<2;i++){
  const result=await submit({...reserve,confirmed:'true'});
  assert.equal(result.status,302,await result.text());assert.match(result.headers.get('location')!,/kind=event/);
 }
 const created=await service.entry('editor',id);
 assert.equal(created.blockParent,parentId);assert.equal(created.timeBlock,true);
 assert.equal(created.value.endTime,'14:45');assert.equal(created.value.caseId,caseId);
 assert.doesNotMatch(await service.ical('editor',id),/Vertraulich|Nur intern/);
 assert.equal((await service.read('editor',query)).occurrences.length,3);
 const article=(await read()).split('<article>').find(s=>s.includes('Bearbeitungszeit')&&!s.includes('Zeit blocken'))!;
 assert.match(article,/Zeitblock verschieben/);assert.match(article,/Zeit freigeben/);assert.doesNotMatch(article,/Eintrag entfernen|Eintrag bearbeiten/);
 await assert.rejects(save(id,4,calendar,ordinary),{status:409});
 await assert.rejects(service.change('editor',{action:'remove',expectedRevision:4,id,mutationId:randomUUID()}),{status:409});
 const move={action:'moveTime',id,revision:'4',...fields,startTime:'23:30'};
 assert.equal((await submit(move)).status,422);
 assert.equal((await submit({...move,confirmed:'true'})).status,302);
 const moved=await service.entry('editor',id);assert.equal(moved.value.endTime,'00:15');assert.equal(moved.value.endDate,'2027-01-19');
 assert.equal((await submit({...move,confirmed:'true'})).status,412);
 assert.deepEqual((await service.entry('editor',parentId)).value,deadline);
 await save(parentId,5,tasks,{...deadline,status:'done'});
 assert.deepEqual(await service.entry('editor',id),moved);
 const release={action:'releaseTime',revision:'6',id};
 assert.equal((await submit(release)).status,422);
 assert.equal((await submit({...release,id:existing,confirmed:'true'})).status,409);
 assert.equal((await submit({...release,confirmed:'true'})).status,302);
 assert.equal((await service.entry('editor',id)).deleted,true);
 assert.deepEqual((await service.entry('editor',parentId)).value,{...deadline,status:'done'});
 assert.deepEqual((await service.entry('editor',existing)).value,ordinary);
 assert.deepEqual((await service.history('editor',id)).map(h=>h.action),['releaseTime','moveTime','reserveTime']);
});
test('AP17 block migration preserves entries, private scope, write grants, idempotency and calendar preference',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true),('other',true,true,true)");
 const service=scheduling(postgresScheduling(db.writerPool)),id=randomUUID(),parentId=randomUUID();
 const original={...deadline,caseId:'',visibility:'private'};
 await service.change('editor',{action:'save',id:parentId,mutationId:randomUUID(),expectedRevision:1,sourceId:tasks,value:original});
 const owner=await db.pool.connect();
 try{
  await owner.query('BEGIN');
  await owner.query('DROP FUNCTION public.poc_schedule_block_change(text,jsonb); ALTER TABLE public.poc_schedule_items DROP COLUMN time_block_for');
  assert.equal(await schedulingReviewInstall(owner,'poc_writer'),true);
  assert.equal(await schedulingReviewInstall(owner,'poc_writer'),false);
  await owner.query('COMMIT');
 }finally{owner.release();}
 const command={action:'reserveTime',parentId,id,expectedRevision:2,sourceId:calendar,mutationId:randomUUID(),confirmed:true,slot};
 assert.throws(()=>scheduleCommand({...command,confirmed:false}));
 await assert.rejects(service.change('other',command),{status:404});
 await assert.rejects(service.change('editor',{...command,slot:{...slot,startDate:'2027-03-28',startTime:'01:30',endDate:'2027-03-28',endTime:'03:30'}}),{status:422});
 await service.change('editor',{action:'preference',id:calendar,expectedRevision:2,mutationId:randomUUID(),enabled:false});
 await assert.rejects(service.change('editor',{...command,expectedRevision:3}),{status:409});
 await service.change('editor',{action:'preference',id:calendar,expectedRevision:3,mutationId:randomUUID(),enabled:true});
 await service.change('editor',{...command,expectedRevision:4});
 await assert.rejects(service.entry('other',id),{status:404});
 await assert.rejects(service.change('editor',{...command,expectedRevision:4,slot:{...slot,endTime:'15:45'}}),{status:409});
 assert.deepEqual((await service.entry('editor',parentId)).value,original);
 await db.pool.query("UPDATE poc_schedule_grants SET can_write=false WHERE actor='editor'");
 await assert.rejects(service.change('editor',{...command,expectedRevision:4}),{status:403});
});
