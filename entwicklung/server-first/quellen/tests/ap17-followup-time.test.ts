import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {AppContext} from '@betreuungsbuero/http-context';
import type {MigrationPolicy} from '@betreuungsbuero/contracts/migration';
import {scheduleValue,type ScheduleValue,type ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {scheduleInstants} from '@betreuungsbuero/domain/scheduling-time';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';
import {validateScheduleTimes} from '@betreuungsbuero/domain/scheduling-recurrence';
import {caldavScheduling} from '@betreuungsbuero/persistence/scheduling-caldav';
import {canonical,digest,textCell} from '@betreuungsbuero/persistence/migration-values';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
import {prepareCareImport} from '@betreuungsbuero/persistence/care-import-source';
import {applyCareImport} from '@betreuungsbuero/persistence/care-import-target';
import {prepareScheduleImport,applyScheduleImport} from '@betreuungsbuero/persistence/scheduling-import';
import {projectScheduleImport} from '@betreuungsbuero/persistence/scheduling-import-project';
import {previewHeldFollowup,applyHeldFollowup,type HeldFollowupInput} from '@betreuungsbuero/persistence/scheduling-followup';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {schedulingWorkbook} from '@betreuungsbuero/pdf/scheduling-workbook';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {providerReviewHtml} from '../apps/web/scheduling-review-html.ts';
import {blankSchedule,scheduleForm} from '../apps/web/scheduling-html.ts';
import {deadlinePanel} from '../apps/web/scheduling-warnings.ts';
import {fixture} from '../tools/test-lab/fixture.ts';
import {careImportFixture} from '../tools/test-lab/care-import-fixture.ts';
import {migrationTarget,migrationCase,migrationSnapshot} from '../tools/test-lab/migration-fixture.ts';
import {schedulingReviewInstall} from '../ops/scheduling-review-install.ts';

const actor='legacy-local-91',day='2027-01-08',utc='2027-01-08T09:15:00.000Z',timeZone='Europe/Berlin';
const sourceId='17171717-0000-4000-8000-000000000002',ctx={csrf:'SYNTHETIC'} as AppContext;
const followup=(changes:Partial<ScheduleValue>={})=>scheduleValue({...blankSchedule('',day),title:'Wiedervorlage: Antwort',
 kind:'followup',startDate:'',endTime:'10:15',reminderTime:'',...changes});
const hash=(v:unknown)=>digest(canonical(v));
const message={id:randomUUID(),case_id:migrationCase,user_id:91,kind:'inbox',revision:2};
const deadline={id:randomUUID(),title:'Antwort',category:'sonstige',source:'ebo',sourceModule:'ebo',sourceType:'ebo',
 sourceId:message.id,sourceRef:'ebo:'+message.id,dueDate:day,dueTime:'10:15',warningDays:[7,1,0],warningTime:'08:00',
 officeDeadline:false,critical:false,calendarPlan:1,status:'offen',routing:'calendar',responsibleUserId:91,todoId:'',
 calEventId:'',pendingCompletion:false,linkSyncError:'',occurrenceDate:day};

// Same five projections and two shared fingerprints as the verified R84 example.
async function sample(root:string,caseId:string,schedule:string,bad=''):Promise<HeldFollowupInput>{
 const local={case_id:migrationCase,case_label:'Prüfung',source:'local',connection_id:null,external_uid:'',external_href:'',
  external_etag:'',calendar_ref:'',owner_user_id:null,visibility:'public',updated_by:91,recurrence_rule:''};
 const timestamp=day+'T10:15:00';
 const task={...local,id:randomUUID(),title:'Wiedervorlage: Antwort',description:'',item_type:'followup',start_at:'',due_at:bad==='shifted'?day+'T10:16:00':timestamp,
  done:0,priority:'normal',source_module:'ebo',source_type:'ebo',source_id:message.id,source_ref:'ebo:'+message.id};
 const event={...local,id:randomUUID(),title:'Frist: Antwort',description:'Kategorie: Sonstige Frist',location:'',online_url:'',
  all_day:0,reminder_at:'',start_at:timestamp,end_at:timestamp,color:'red'};
 const link={case_id:migrationCase,connection_id:'',calendar_ref:'',actor:91,external_uid:'',external_href:'',external_etag:'',
  local_digest:'',confirmed_json:'',remote_json:'',status:'local',reason:'',block_type:'',block_id:'',allow_location:0,
  has_guests:0,include_link:0,identity:'',request_id:'',request_hash:digest('{}'),revision:1,managed:1};
 const taskLink={...link,kind:'task',local_id:task.id,source_type:'followup',source_id:task.id,occurrence:''};
 const eventLink={...link,kind:'event',local_id:event.id,source_type:'deadline',source_id:deadline.id,occurrence:day};
 const held={reason:'EXPLICIT_TIME_MAPPING',sha256:hash([message,task,taskLink])};
 const mirror=hash([message,{...deadline,calEventId:event.id},event,eventLink,held]);
 const snapshot=await migrationSnapshot(join(root,randomUUID()),sql=>{
  const rows=(table:string,values:Record<string,string|number|null>[])=>{
   const keys=Object.keys(values[0]);
   assert.ok([table,...keys].every(k=>/^[a-z_]+$/.test(k)));
   sql.exec('CREATE TABLE '+table+'('+keys.join(',')+')');
   for(const v of values)sql.prepare('INSERT INTO '+table+' VALUES('+keys.map(()=>'?').join(',')+')').run(...keys.map(k=>v[k]));
  };
  rows('ebo_messages',[message]);rows('todos',bad==='duplicate'?[task,task]:[task]);
  rows('calendar_events',[event]);rows('calendar_plan_links',[eventLink,taskLink]);
  if(bad==='zone')sql.prepare('INSERT INTO office_json VALUES(?,?)').run('system_time',JSON.stringify({timeZone:'UTC'}));
  if(bad==='link')sql.exec("UPDATE calendar_plan_links SET actor=92 WHERE kind='task'");
 });
 const source=hash(JSON.parse(await readFile(join(snapshot,'snapshot.json'),'utf8')));
 return {snapshot,shared:{source,held,mirror,plans:{schedule},caseMap:hash([migrationCase,caseId])}};
}

test('AP17 single timed follow-up preserves its civil date, explicit midnight and zone, rejects gaps, folds and missing data',()=>{
 assert.deepEqual(scheduleInstants(followup()),{start:day,end:day,dueAt:utc});
 assert.deepEqual(scheduleInstants(followup({endTime:'00:00'})),{start:day,end:day,dueAt:'2027-01-07T23:00:00.000Z'});
 assert.deepEqual(scheduleInstants(followup({endTime:'',timeZone:''})),{start:day,end:day});
 for(const bad of [{endDate:''},{timeZone:''},{timeZone:'+03:00'},{endTime:'24:00'},{endTime:'10:15:00'},{startTime:'10:15'},
   {kind:'task' as const},{allDay:false},{disambiguation:'earlier' as const},{disambiguation:'later' as const},
   {startDate:day,recurrence:{freq:'daily' as const,interval:1,count:2,until:''}}])assert.throws(()=>followup(bad),{status:422});
 for(const endDate of ['2027-03-28','2027-10-31'])assert.throws(()=>validateScheduleTimes(followup({endDate,endTime:'02:10'})),{status:422});
});

test('AP17 generic import cannot coerce an eBO timestamp via explicit values or the legacy midnight convention',()=>{
 const care={identity:'b'.repeat(64),plan:{version:1 as const,sourceIdentity:'a'.repeat(64),mappingIdentity:'c'.repeat(64),cases:[],managers:[],sourceRows:[]}};
 for(const due_at of [day+'T10:15:00',day+'T00:00:00',day+'T10:15:59',day+'T10:15:00Z']){
  const values=Object.fromEntries(Object.entries({id:'1',owner_user_id:'91',item_type:'followup',source_module:'ebo',title:'Antwort',due_at}).map(([k,v])=>[k,textCell(v)]));
  const rows=[{table:'todos',ordinal:1,values}],base={version:1 as const,actors:{'91':actor},values:{},attachments:{}};
  for(const policy of [base,{...base,legacyFormIds:['todos:1']},{...base,values:{'todos:1':followup({endTime:''})}},
     {...base,values:{'todos:1':followup({endTime:'',kind:'task'})}},{...base,values:{'todos:1':followup()}}])
   assert.throws(()=>projectScheduleImport(care,rows,policy),/EXPLICIT_TIME_MAPPING/);
 }
});

test('AP17 CalDAV VTODO minute-precise round trip and read-back, no alarm, no silent external downgrade',async()=>{
 const source={id:sourceId,provider:'caldav' as const,account:'Prüfung',remote:'https://calendar.example.invalid/due/',kind:'task' as const,
  name:'Wiedervorlagen',enabled:true,writable:true,visibility:'public' as const};
 const entry:ScheduleEntry={id:randomUUID(),sourceId,owner:actor,value:followup(),exceptions:{},deleted:false,syncState:'pending',remoteId:'',etag:'',canWrite:true};
 const body=scheduleIcal(entry),stamp='DUE:20270108T091500Z';
 assert.ok(body.includes(stamp));assert.match(body,/BEGIN:VTODO/);assert.doesNotMatch(body,/VALARM|VEVENT|DTSTART|DTEND/);
 let raw=body;const requests:string[]=[];
 const provider=caldavScheduling([{sourceId,collectionUrl:source.remote,authorization:'SYNTHETIC'}],async(_,init)=>{
  const method=init?.method!;requests.push(method);
  if(method==='PUT')assert.equal(init?.body,body);else assert.equal(method,'GET');
  return new Response(method==='PUT'?null:raw,{headers:{etag:'"2"'}});
 });
 assert.equal((await provider.write(source,entry)).conflict,undefined);
 assert.deepEqual(requests,['PUT','GET']);
 assert.deepEqual((await provider.review!(source,entry)).value,entry.value);
 for(const replacement of ['DUE;VALUE=DATE:20270108','DUE:20270108T091600Z','DUE:20270108T091501Z','',stamp+'\r\nDUE;VALUE=DATE:20270108']){
  raw=body.replace(stamp,replacement);
  await assert.rejects(provider.review!(source,entry),{status:422});
  assert.equal((await provider.write(source,entry)).conflict,true);
 }
});

test('AP17 R84 held eBO follow-up joins the existing imported deadline once, survives restart and preserves alerts',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());
 const target=await migrationTarget(db.pool,db.adminOptions);
 await mkdir(db.artifactDirectory);
 const f=await careImportFixture(join(db.artifactDirectory,'source'),sql=>{
  sql.prepare('UPDATE cases SET stammdaten_json=?,owner_user_id=91 WHERE id=?').run(JSON.stringify({fristen:[deadline]}),migrationCase);
 });
 const policy:MigrationPolicy=JSON.parse(f.policy),rule=policy.tables.cases.columns.stammdaten_json.json;
 assert.ok(rule?.type==='object');
 rule.properties.fristen={type:'array',items:{type:'object',properties:{
  ...Object.fromEntries('title category dueTime source sourceModule sourceId sourceType sourceRef status warningTime id routing todoId calEventId linkSyncError'.split(' ').map(k=>[k,{type:'string'}])),
  dueDate:{type:'string',format:'day'},occurrenceDate:{type:'string',format:'day'},warningDays:{type:'array',items:{type:'number'}},
  officeDeadline:{type:'boolean'},pendingCompletion:{type:'boolean'},critical:{type:'boolean'},responsibleUserId:{type:'number'},calendarPlan:{type:'number'}
 }}};
 f.policy=JSON.stringify(policy);
 const output=join(db.artifactDirectory,'archive');
 const run=await migrateSqlite(target.pool,{snapshot:f.snapshot,policy:f.policy,output});assert.equal(run.status,'verified');
 f.mapping.sourceIdentity=run.sourceIdentity;
 const opts={snapshot:f.snapshot,objects:join(output,'objects'),mapping:f.mapping,policy:f.policy};
 const care=await prepareCareImport(target.pool,opts);
 const schedule=await prepareScheduleImport(target.pool,opts,{version:1,actors:{'91':actor},attachments:{},values:{},
  deadlineOffice:{timeZone,region:'DE',workingDays:[1,2,3,4,5],holidays:[]}});
 await target.close();
 await db.pool.query('TRUNCATE poc_cases,poc_case_managers CASCADE');
 await applyCareImport(db.pool,care,care.identity);
 await applyScheduleImport(db.pool,schedule,schedule.identity);
 const client=await db.pool.connect();
 try{
  for(const name of ['poc_schedule_validate(jsonb)','poc_schedule_review_choose(text,jsonb)'])
   await client.query("COMMENT ON FUNCTION public."+name+" IS 'AP17 deadline-time-v1'");
  assert.equal(await schedulingReviewInstall(client,'poc_writer'),true);
  assert.equal(await schedulingReviewInstall(client,'poc_writer'),false);
  for(const bad of [{timeZone:''},{timeZone:'Invalid/Zone'},{endDate:''},{endTime:'25:00'},{disambiguation:'later'},
    {endDate:'2027-03-28',endTime:'02:15'},{endDate:'2027-10-31',endTime:'02:15'}])
   await assert.rejects(client.query('SELECT public.poc_schedule_validate($1::jsonb)',[{...followup(),...bad}]),{code:'P0422'});
 }finally{client.release();}
 const caseId=f.mapping.cases[0].runtimeId,proof=await sample(db.artifactDirectory,caseId,schedule.identity),id=schedule.plan.items[0].id;
 const readDeadline=async()=>hash((await db.pool.query('SELECT * FROM poc_schedule_items WHERE id=$1',[id])).rows[0]);
 const before=await readDeadline();
 const preview=(e=proof)=>previewHeldFollowup(db.pool,actor,caseId,e);
 await assert.rejects(preview(),/ACCESS/);
 await db.pool.query('INSERT INTO poc_schedule_grants VALUES($1,true,true,false)',[actor]);
 await assert.rejects(previewHeldFollowup(db.writerPool,actor,caseId,proof),/OWNER_REQUIRED/);
 await assert.rejects(previewHeldFollowup(db.pool,'legacy-online-91',caseId,proof),/ACCESS/);
 await assert.rejects(previewHeldFollowup(db.pool,actor,randomUUID(),proof),/ACCESS/);
 for(const field of ['source','mirror','caseMap'] as const){
  const copy=structuredClone(proof);copy.shared[field]='0'.repeat(64);
  await assert.rejects(preview(copy),/SOURCE|EVIDENCE/);
 }
 for(const bad of ['shifted','duplicate','zone','link']){
  const altered=await sample(db.artifactDirectory,caseId,schedule.identity,bad);
  await assert.rejects(preview(altered),/TASK|COUNT|ZONE|EVIDENCE/);
 }
 const query={from:day,through:day,caseId,kind:'',after:''};
 const prior=await scheduling(postgresScheduling(db.writerPool)).read(actor,query);
 assert.equal(prior.occurrences.length,1);
 // 1 January is a holiday. The previous working day remains an extra warning.
 assert.deepEqual(prior.occurrences[0].warnings,['2026-12-31','2027-01-01','2027-01-07',day].map(d=>d+'T07:00:00.000Z'));
 const initial=await preview();
 assert.equal(initial.deadlineId,id);assert.equal(initial.dueAt,utc);assert.equal(initial.alreadyImported,false);
 assert.deepEqual(initial.value,followup({caseId}));
 const apply=(expected=initial.identity)=>applyHeldFollowup(db.pool,actor,caseId,proof,expected);
 await assert.rejects(apply('0'.repeat(64)),/PREVIEW_CHANGED/);
 await db.pool.query("INSERT INTO poc_schedule_items(id,source_id,owner,value) VALUES($1,$2,$3,$4)",[randomUUID(),sourceId,actor,initial.value]);
 await assert.rejects(apply(),/DUPLICATE/);
 await db.pool.query("DELETE FROM poc_schedule_items WHERE value->>'kind'='followup'");
 await db.pool.query('UPDATE poc_schedule_state SET revision=revision+1');
 await assert.rejects(apply(),/PREVIEW_CHANGED/);
 await db.pool.query('UPDATE poc_schedule_state SET revision=revision-1');
 await db.pool.query("UPDATE poc_schedule_items SET value=jsonb_set(value,'{endTime}','\"10:16\"') WHERE id=$1",[id]);
 await assert.rejects(apply(),/CHANGED/);
 await db.pool.query('UPDATE poc_schedule_items SET value=$2 WHERE id=$1',[id,schedule.plan.items[0].value]);
 await db.pool.query('INSERT INTO poc_schedule_preferences VALUES($1,$2,false)',[actor,sourceId]);
 await assert.rejects(apply(),/CHANGED/);
 await db.pool.query('DELETE FROM poc_schedule_preferences WHERE actor=$1',[actor]);
 await db.pool.query("CREATE FUNCTION fail_local_transfer() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'synthetic rollback';END$$;CREATE TRIGGER test_rollback BEFORE INSERT ON poc_schedule_receipts FOR EACH ROW EXECUTE FUNCTION fail_local_transfer()");
 await assert.rejects(apply(),/synthetic rollback/);
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_schedule_items')).rows[0].n,'1');
 await db.pool.query('DROP TRIGGER test_rollback ON poc_schedule_receipts');
 await db.pool.query("INSERT INTO poc_schedule_warning_acks(item_id,day,remind_at,actor) VALUES($1,$2,$3,$4)",[id,day,prior.occurrences[0].warnings![0],actor]);
 const saved=await apply();
 assert.equal((await preview()).alreadyImported,true);
 assert.equal(saved.id,initial.id);assert.deepEqual(await apply(),saved);
 await db.restart();
 assert.deepEqual(await apply(),saved);assert.equal(await readDeadline(),before);
 await db.pool.query('UPDATE poc_access SET can_write=false WHERE actor=$1 AND case_id=$2',[actor,caseId]);
 await assert.rejects(apply(),/ACCESS/);
 await db.pool.query('UPDATE poc_access SET can_write=true WHERE actor=$1 AND case_id=$2',[actor,caseId]);
 const service=scheduling(postgresScheduling(db.writerPool),undefined,schedulingWorkbook);
 const page=await service.read(actor,query);
 assert.equal(page.entries.length,2);assert.equal(page.occurrences.length,2);
 const item=page.occurrences.find(o=>o.id===saved.id)!;
 assert.equal(item.dueAt,utc);assert.equal(item.reminder,'');assert.equal(item.warnings,undefined);
 assert.deepEqual(page.occurrences.find(o=>o.id===id)!.warnings,prior.occurrences[0].warnings);
 assert.match(deadlinePanel(page,item,actor,()=>'',day),/Fällig um 10:15 Uhr.*Europe\/Berlin/);
 assert.match(scheduleForm(ctx,item.id,page.revision,randomUUID(),item.value,sourceId,page.sources),/Fällig um.*name="endTime".*value="10:15"/);
 const book=readLegacyWorkbook(await service.originalWorkbook(actor)),sheet=book.sheets.find(s=>s.name==='Aufgaben')!;
 const row=sheet.rows.find(r=>r[1]?.text===item.value.title)!;
 assert.equal(row[15]?.text,'10:15');assert.equal(row[16]?.text,timeZone);
 const ical=await service.ical(actor,item.id);
 assert.match(ical,/DUE:20270108T091500Z/);assert.doesNotMatch(ical,/VALARM|VEVENT/);
 for(const table of ['receipts','history','outbox','reminders','warning_acks']){
  const expected=table==='reminders'?0:1;
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_schedule_'+table)).rows[0].n,expected);
 }
 assert.equal((await db.pool.query("SELECT count(*)::int n FROM poc_schedule_items WHERE sync_state<>'local' OR value->>'kind'='event'")).rows[0].n,0);
 assert.equal(page.warningAcks?.length,1);assert.equal(page.warningAcks![0].id,id);
 const edit=await service.change(actor,{id:item.id,action:'save',sourceId,value:{...item.value,status:'done'},expectedRevision:page.revision,mutationId:randomUUID()});
 assert.equal((await service.entry(actor,item.id)).value.endTime,'10:15');
 await assert.rejects(apply(),/DUPLICATE/);
 assert.equal((await service.entry(actor,item.id)).value.status,'done');
 assert.equal(edit.revision,saved.revision+1);
 assert.equal(await readDeadline(),before);
 // A captured legacy/provider proposal must not downgrade the time even if
 // supplied by the lower-level database writer, bypassing the CalDAV decoder.
 const external=randomUUID(),remoteItem=randomUUID(),qid=randomUUID();
 await db.pool.query("INSERT INTO poc_schedule_sources VALUES($1,'caldav','local-test','test','task','Prüfung',true,true,'','public')",[external]);
 await db.pool.query('INSERT INTO poc_schedule_items(id,source_id,owner,value) VALUES($1,$2,$3,$4)',[remoteItem,external,actor,item.value]);
 const remote={remoteId:'review.ics',etag:'"2"',value:{...item.value,endTime:'',status:'done'}};
 const stored=await db.writerPool.query('SELECT public.poc_schedule_review_store($1,$2,$3,$4,$5) review',[actor,remoteItem,edit.revision,qid,remote]);
 assert.doesNotMatch(providerReviewHtml(ctx,stored.rows[0].review),/value="remote"/);
 const choose=(choice:string)=>service.providerReviewChoose(actor,{reviewId:qid,expectedRevision:edit.revision,mutationId:randomUUID(),choice});
 await assert.rejects(choose('remote'),{status:409});
 await choose('remoteStatus');
 const updated=await service.entry(actor,remoteItem);
 assert.equal(updated.value.endTime,'10:15');assert.equal(updated.value.status,'done');
});
