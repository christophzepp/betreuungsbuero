import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {defaultDeadlineWarnings,scheduleValue,type ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
import {occurrences} from '@betreuungsbuero/domain/scheduling-recurrence';
import {dayAdd} from '@betreuungsbuero/domain/scheduling-time';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {schedulingReminders} from '@betreuungsbuero/application/scheduling-reminders';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {postgresReminders} from '@betreuungsbuero/persistence/scheduling-reminders';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {loader} from '../apps/web/routes/scheduling.ts';
import {loader as workspace} from '../apps/web/routes/workspace.tsx';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {warningFields,readWarnings,warningSummary,dailyOverview} from '../apps/web/scheduling-warnings.ts';
import {installReminders} from '../ops/reminders/install.ts';
import {schedulingReviewInstall} from '../ops/scheduling-review-install.ts';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
const sourceId='17171717-0000-4000-8000-000000000002',route='c'.repeat(64);
const deadline=(day:string):ScheduleValue=>({...blankSchedule(caseId,day),title:'<Fallprüfung>',kind:'deadline',timeZone:'UTC',
 warnings:{...defaultDeadlineWarnings(),days:[0],time:'00:00',recipients:'assigned'}});
async function setup(t:TestContext){
 const db=await fixture();t.after(()=>db.close());
 await installReminders(db.pool,'poc_writer');
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true),('delegate',true,true,false),('reader',true,false,false)");
 await db.pool.query("INSERT INTO poc_access(case_id,actor,can_write) VALUES($1,'delegate',true)",[caseId]);
 await db.pool.query(`INSERT INTO poc_identity_users(id,display_name,username,revision,online_allowed,permissions)
  SELECT actor,actor,actor,1,true,'{"menuDeadlines":true,"menuCalendar":true,"menuTasks":true,"viewCases":true,"editCases":true}'::jsonb
  FROM unnest(ARRAY['editor','delegate','reader']) AS actor`);
 await db.pool.query("INSERT INTO poc_case_assignments VALUES($1,'reader','editor','delegate')",[caseId]);
 const repo=postgresScheduling(db.writerPool),s=scheduling(repo),queue=postgresReminders(db.writerPool);
 const change=async(action:string,id:string,extra={},actor='editor')=>s.change(actor,{id,action,expectedRevision:(await db.pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision,mutationId:randomUUID(),...extra});
 const save=async(v:ScheduleValue,id=randomUUID())=>{await change('save',id,{sourceId,value:v});return id;};
 return {db,s,repo,queue,change,save};
}

test('AP17 regional prewarnings include Easter, Corpus Christi, state-specific dates and office closures without moving the due day',()=>{
 const alerts=(day:string,region:string,holidays:string[]=[])=>{
  const value=scheduleValue({...deadline(day),warnings:{...defaultDeadlineWarnings(),region,holidays,days:[1]}});
  const o=occurrences({id:randomUUID(),value,exceptions:{}},day,day)[0];
  assert.equal(o.value.endDate,day);return o.warnings!.map(s=>s.slice(0,10));
 };
 assert.deepEqual(alerts('2027-03-30','DE'),['2027-03-25','2027-03-29']);
 assert.deepEqual(alerts('2027-05-28','RP'),['2027-05-26','2027-05-27']);
 assert.deepEqual(alerts('2027-05-28','BE'),['2027-05-27']);
 assert.deepEqual(alerts('2027-11-18','SN',['2027-11-16']),['2027-11-15','2027-11-17']);
 assert.deepEqual(alerts('2027-11-18','ST'),['2027-11-17']);
 assert.deepEqual(alerts('2027-01-07','BY'),['2027-01-05','2027-01-06']);
 assert.throws(()=>alerts('2027-01-07','XX'),{status:422});
 const v=deadline('2027-01-07');
 for(const bad of [{substituteFrom:'2027-01-07'},{substituteFrom:'2027-01-07',substituteThrough:'2027-01-06'},{recipients:'ALL'}])
  assert.throws(()=>scheduleValue({...v,warnings:{...v.warnings,...bad}}),{status:422});
 const html=warningFields(v,true);
 assert.match(html,/Feiertagsregion/);assert.match(html,/value="assigned" selected/);
 readWarnings(new URLSearchParams({warnings:'yes',region:'RP',critical:'no',leadDays:'1',warnTime:'08:00',
  workingDays:'1,2,3,4,5',recipients:'assigned',substituteFrom:'2027-01-01',substituteThrough:'2027-01-09'}),v);
 assert.equal(v.warnings?.region,'RP');assert.equal(v.warnings?.substituteThrough,'2027-01-09');
});

test('AP17 active responsibility, substitution dates, acknowledgements and revocation also control staged reminders',async t=>{
 const {db,s,repo,queue,change,save}=await setup(t);
 const today=new Date().toISOString().slice(0,10),yesterday=dayAdd(today,-1),tomorrow=dayAdd(today,1);
 const v=deadline(yesterday);
 Object.assign(v.warnings!,{region:'RP',substituteFrom:yesterday,substituteThrough:today,critical:true});
 const id=await save(v);
 assert.equal((await s.attention('editor',today)).overdue,1);
 assert.equal((await s.attention('delegate',today)).rows[0].role,'deputy');
 assert.equal((await s.attention('delegate',tomorrow)).rows.length,0);
 assert.equal((await s.attention('reader',today)).rows.length,0);
 const at=yesterday+'T00:00:00.000Z';
 await change('ackWarning',id,{day:yesterday,at});
 assert.equal((await s.attention('editor',today)).overdue,1);
 const sent:string[]=[];
 const service=schedulingReminders(repo,queue,async d=>{assert.equal(d.critical,true);sent.push(d.remindAt);return 'accepted';});
 const scan=(actor:string)=>service.once({actor,route,catchupHours:48});
 assert.equal((await scan('editor')).accepted,1);
 assert.deepEqual(sent,[today+'T00:00:00.000Z']);
 assert.equal((await scan('editor')).accepted,0);
 assert.equal((await scan('reader')).accepted,0);
 const e=await s.entry('editor',id),o=occurrences(e,yesterday,yesterday)[0];
 await queue.stage('delegate',route,e,{...o,reminder:at});
 const [staged]=await queue.pending('delegate',route);assert.ok(staged);
 await db.pool.query('UPDATE poc_case_assignments SET substitute_id=NULL');
 assert.equal(await queue.claim(staged,randomUUID()),null);
 assert.equal((await s.attention('delegate',today)).rows.length,0);
 await db.pool.query("UPDATE poc_case_assignments SET substitute_id='delegate'");
 await queue.stage('delegate',route,e,{...o,reminder:at});
 await db.pool.query("UPDATE poc_identity_users SET active=false WHERE id='delegate'");
 assert.equal(await queue.claim(staged,randomUUID()),null);
 await db.pool.query("UPDATE poc_identity_users SET active=true WHERE id='delegate'");
 assert.equal((await scan('delegate')).accepted,2);
 await db.pool.query("DELETE FROM poc_access WHERE actor='delegate'");
 assert.equal((await s.attention('delegate',today)).rows.length,0);
 await save({...v,status:'done'},id);
 assert.equal((await s.attention('editor',today)).overdue,0);
});

test('AP17 attention crosses 100-item boundaries, honors source preferences, moved occurrences and the office filter',async t=>{
 const {db,s,save,change}=await setup(t);
 const day='2026-03-02',tomorrow=dayAdd(day,1),v=deadline(day);
 const id=await save({...v,recurrence:{freq:'daily',count:3,interval:1,until:''}});
 await change('exception',id,{day,exception:null});
 await change('exception',id,{day:tomorrow,exception:deadline('2026-03-01')});
 await change('officeDeadline',id,{enabled:true});
 await db.pool.query("INSERT INTO poc_schedule_items(id,source_id,owner,value) SELECT gen_random_uuid(),$1,'editor',$2::jsonb FROM generate_series(1,101)",[sourceId,v]);
 const alerts=await s.attention('editor',day);
 assert.equal(alerts.overdue,1);assert.equal(alerts.due,101);
 assert.equal(alerts.rows.length,30);
 assert.equal((await s.attention('editor',day,'',false,90)).rows.length,12);
 assert.equal((await s.attention('editor',day,caseId,true)).rows[0].day,tomorrow);
 const summary=warningSummary(alerts);
 assert.match(summary,/1 überfällig/);assert.match(summary,/warningsAfter=30/);assert.doesNotMatch(summary,/<Fallprüfung>/);
 const q={from:day,through:day,caseId,kind:'deadline',after:''};
 const first=await s.read('editor',q),second={...q,after:first.next!};
 assert.ok(second.after);
 const line=await dailyOverview(await s.read('editor',second),new URLSearchParams(q),second,q=>s.read('editor',q));
 assert.match(line,/101 Fristen/);
 await assert.rejects(dailyOverview(first,new URLSearchParams(q),q,async()=>({...first,revision:first.revision+1})),{status:409});
 await save(deadline(dayAdd(new Date().toISOString().slice(0,10),-2)));
 const ctx=createAppContext({actor:'editor',origin:'https://test.invalid',scheduling:s,csrf:'test',closeUnreadBody(){}} as unknown as AppContext);
 const url=new URL('https://test.invalid/organisation?from=2028-01-01&through=2028-01-02');
 const response=await loader({context:ctx,request:new Request(url),url,pattern:'/organisation',params:{}});
 assert.equal(response.status,200);assert.match(await response.text(),/Fristwarnungen heute/);
 const home=new URL('https://test.invalid/start');
 const homeContext=createAppContext({actor:'editor',origin:home.origin,scheduling:s,csrf:'test',closeUnreadBody(){},
  cases:{async list(){return {items:[],total:0,next:null,canManage:false};}}} as unknown as AppContext);
 const start=await workspace({context:homeContext,request:new Request(home),url:home,pattern:'/start',params:{}});
 assert.equal(start.status,200);
 const compact=await start.text();
 assert.match(compact,/<details><summary>Fristwarnungen heute · <strong>\d+ überfällig · \d+ heute fällig<\/strong> · \d+ Vorwarnungen · \d+ kritisch<\/summary>/);
 assert.match(compact,/#frist-/);
 await change('preference',sourceId,{enabled:false});
 assert.equal((await s.attention('editor',day)).rows.length,0);
});

test('AP17 additive warning upgrade preserves old plans and rejects invalid regions and delegation ranges in PostgreSQL',async t=>{
 const {db,s,save,queue}=await setup(t);
 const value={...deadline('2027-01-18'),warnings:defaultDeadlineWarnings()};
 const id=await save(value);
 const client=await db.pool.connect();
 try{
  await client.query('DROP FUNCTION public.poc_schedule_warning_role(text,uuid)');
  assert.equal(await schedulingReviewInstall(client,'poc_writer'),true);
  assert.equal(await schedulingReviewInstall(client,'poc_writer'),false);
  assert.deepEqual((await s.entry('editor',id)).value.warnings,value.warnings);
  for(const extra of [{region:'XX'},{substituteFrom:'2027-01-01'},{recipients:'assigned',substituteFrom:'2027-01-02',substituteThrough:'2027-01-01'}])
   await assert.rejects(client.query('SELECT public.poc_schedule_validate($1::jsonb)',[{...value,warnings:{...value.warnings,...extra}}]),{code:'P0422'});
 }finally{client.release();}
 await db.pool.query('COMMENT ON FUNCTION public.poc_schedule_delivery_claim(uuid,uuid) IS NULL');
 await assert.rejects(queue.claim(randomUUID(),randomUUID()));
 assert.equal((await installReminders(db.pool,'poc_writer')).installed,true);
 assert.equal(await queue.claim(randomUUID(),randomUUID()),null);
});

test('AP17 internal names and disambiguation follow current rights and renames without changing exports or originals',async t=>{
 const {db,s,save}=await setup(t);
 const day='2027-01-18';
 await db.pool.query("UPDATE poc_cases SET title='Gleicher <Name>'");
 const first=await save(deadline(day));
 await save({...deadline(day),caseId:otherCaseId});
 async function html(actor:string){
  const url=new URL('https://test.invalid/organisation?from='+day+'&through='+day);
  const ctx=createAppContext({actor,origin:url.origin,scheduling:s,csrf:'test',closeUnreadBody(){}} as unknown as AppContext);
  const r=await loader({context:ctx,request:new Request(url),url,pattern:'/organisation',params:{}});
  assert.equal(r.status,200);return r.text();
 }
 const full=await html('editor');
 assert.match(full,/\[Gleicher &lt;Name&gt; · F-11111111\] &lt;Fallprüfung&gt;/);
 assert.match(full,/Fall Gleicher &lt;Name&gt; · F-22222222 · Frist/);
 const limited=await html('delegate');
 assert.match(limited,/Fall Gleicher &lt;Name&gt; · Frist/);assert.doesNotMatch(limited,/F-11111111|F-22222222/);
 await db.pool.query("UPDATE poc_cases SET title='Neuer Name' WHERE id=$1",[caseId]);
 const renamed=await html('editor');
 assert.match(renamed,/Fall Neuer Name · Frist/);assert.doesNotMatch(renamed,/F-11111111|F-22222222/);
 assert.equal((await s.entry('editor',first)).value.title,'<Fallprüfung>');
 assert.doesNotMatch(await s.ical('editor',first),/Neuer Name|Gleicher/);
});

test('AP17 test day shows 10 deadlines, 50 tasks and 5 follow-ups without increasing the 3 actual events',async t=>{
 const {db,s,change}=await setup(t);
 const day='2027-01-18',q={from:day,through:day,caseId,kind:'',after:''};
 for(const [kind,count] of [['task',50],['followup',5],['event',3],['deadline',10]] as const){
  const v=kind==='deadline'?deadline(day):{...blankSchedule(caseId,day),title:'Test',kind};
  await db.pool.query("INSERT INTO poc_schedule_items(id,source_id,owner,value) SELECT gen_random_uuid(),$1,'editor',$2::jsonb FROM generate_series(1,$3::int)",[
   kind==='event'?'17171717-0000-4000-8000-000000000001':sourceId,scheduleValue(v),count]);
 }
 const page=await s.read('editor',q),ids=page.occurrences.filter(o=>o.value.kind==='deadline').map(o=>o.id);
 assert.equal(page.occurrences.filter(o=>o.value.kind==='event').length,3);
 const line=await dailyOverview(page,new URLSearchParams(q),q,q=>s.read('editor',q));
 assert.match(line,/10 Fristen.*50 Aufgaben.*5 Wiedervorlagen/);
 for(const id of ids.slice(0,3))await change('officeDeadline',id,{enabled:true});
 assert.equal((await s.attention('delegate',day,caseId,true)).due,3);
 await change('officeDeadline',ids[0],{enabled:false},'delegate');
 assert.equal((await s.attention('editor',day,caseId,true)).due,2);
 const office=await dailyOverview(await s.read('editor',q),new URLSearchParams({...q,office:'1'}),q,q=>s.read('editor',q));
 assert.match(office,/office=1[^>]*>2 Fristen/);assert.doesNotMatch(office,/Aufgaben|Wiedervorlagen/);
 assert.equal((await db.pool.query("SELECT count(*) FROM poc_schedule_deliveries")).rows[0].count,'0');
 assert.equal((await s.read('editor',q)).occurrences.length,68);
});
