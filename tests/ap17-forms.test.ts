import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {action,loader} from '../apps/web/routes/scheduling.ts';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';

test('AP17 native forms save new warning plans, share marks, preserve filter, and display permission-scoped acknowledgements',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true)");
 const service=scheduling(postgresScheduling(db.writerPool)),origin='https://office.example.invalid';
 const context=createAppContext({actor:'editor',origin,scheduling:service,csrf:'test',closeUnreadBody(){},
  settings:{async read(){return {timeZone:'Europe/Berlin'};}}} as unknown as AppContext);
 const base=origin+'/organisation?from=2027-01-01&through=2027-01-31&kind=deadline&caseId='+caseId;
 const read=async(suffix='')=>{
  const response=await loader({context,request:new Request(base+suffix),url:new URL(base+suffix),pattern:'/organisation',params:{}});
  assert.equal(response.status,200);return response.text();
 };
 const submit=async(fields:Record<string,string>)=>{
  const request=new Request(base,{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf:'test',mutationId:randomUUID(),...fields})});
  const response=await action({context,request,url:new URL(base),pattern:'/organisation',params:{}});
  assert.equal(response.status,302,await response.text());return response.headers.get('location')!;
 };
 const form=await read('&entry=new');
 assert.match(form,/name="leadDays"[^>]+value="7, 1, 0"/);
 assert.match(form,/name="warnTime"[^>]+value="08:00"/);
 assert.match(form,/value="assigned" selected/);
 assert.match(form,/name="timeZone"[^>]+value="Europe\/Berlin"/);
 const id=randomUUID(),value=blankSchedule(caseId,'2027-01-18');
 const fields=Object.fromEntries(Object.entries(value).filter(([k])=>k!=='recurrence').map(([k,v])=>[k,String(v??'')]));
 await submit({...fields,id,sourceId:'17171717-0000-4000-8000-000000000002',title:'Warnung <Test>',kind:'deadline',action:'save',revision:'1',
  warnings:'yes',leadDays:'7,1,0',warnTime:'08:00',workingDays:'1,2,3,4,5',holidays:'2027-01-15',critical:'yes',
  recipients:'assigned',region:'BE',substituteFrom:'2027-01-01',substituteThrough:'2027-01-31'});
 const plan=(await service.entry('editor',id)).value.warnings!;
 assert.equal(plan.region,'BE');assert.equal(plan.substituteThrough,'2027-01-31');assert.equal(plan.recipients,'assigned');
 const first=await read();assert.match(first,/2027-01-14T07:00:00.000Z/);assert.match(first,/Kritisch/);
 assert.equal(first.match(/Diese Warnung bestätigen/g)?.length,4);assert.doesNotMatch(first,/Warnung <Test>/);
 assert.doesNotMatch(await read('&office=1'),/Warnung &lt;Test&gt;/);
 const location=await submit({id,action:'officeDeadline',enabled:'true',revision:'2',returnKind:'deadline',returnOffice:'1'});
 assert.match(location,/office=1/);
 assert.match(await read('&office=1'),/Warnung &lt;Test&gt;/);
 await submit({id,action:'ackWarning',revision:'3',day:'2027-01-18',at:'2027-01-14T07:00:00.000Z'});
 const marked=await read('&office=1');
 assert.match(marked,/Bestätigt durch editor/);
 assert.equal(marked.match(/Diese Warnung bestätigen/g)?.length,3);
 assert.equal((await service.entry('editor',id)).value.status,'open');
});
