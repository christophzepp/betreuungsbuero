import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fixture} from '../tools/test-lab/fixture.ts';
import {careImportFixture} from '../tools/test-lab/care-import-fixture.ts';
import {migrationTarget,migrationCase} from '../tools/test-lab/migration-fixture.ts';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
import {prepareCareImport} from '@betreuungsbuero/persistence/care-import-source';
import {applyCareImport} from '@betreuungsbuero/persistence/care-import-target';
import {prepareScheduleImport,applyScheduleImport} from '@betreuungsbuero/persistence/scheduling-import';
import {projectScheduleImport,scheduleImportIdentity} from '@betreuungsbuero/persistence/scheduling-import-project';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {textCell} from '@betreuungsbuero/persistence/migration-values';
import type {MigrationPolicy} from '@betreuungsbuero/contracts/migration';
import type {ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
import {reminderInstant} from '@betreuungsbuero/domain/scheduling-time';

function projectRow(table:'calendar_events'|'todos',data:Record<string,string>,explicit?:ScheduleValue,form=false){
 const care={identity:'b'.repeat(64),plan:{version:1 as const,sourceIdentity:'a'.repeat(64),mappingIdentity:'c'.repeat(64),cases:[],managers:[],sourceRows:[]}};
 const row={id:'1',owner_user_id:'91',visibility:'private',title:'Probe',...data};
 const values=Object.fromEntries(Object.entries(row).map(([k,v])=>[k,textCell(v)]));
 const key=table+':1';
 return projectScheduleImport(care,[{table,ordinal:1,values}],{
  version:1,actors:{'91':'local-91'},values:explicit?{[key]:explicit}:{},attachments:{},legacyFormIds:form?[key]:[]
 });
}

test('AP17 explicit reminder mapping validates local gaps and folds at preview',()=>{
 const row={start_at:'2026-03-29',end_at:'2026-03-29',all_day:'1'};
 const base=projectRow('calendar_events',row).items[0].value;
 const value={...base,timeZone:'Europe/Berlin',reminderTime:'02:30',reminderMinutes:0};
 const mapped=(v:ScheduleValue)=>projectRow('calendar_events',{...row,start_at:v.startDate,end_at:v.endDate,reminder_at:v.startDate+'T02:30:00'},v).items[0].value;
 assert.throws(()=>mapped(value),{status:422});
 const fold={...value,startDate:'2026-10-25',endDate:'2026-10-25'};
 assert.throws(()=>mapped(fold),{status:422});
 assert.equal(reminderInstant(mapped({...fold,disambiguation:'earlier'})),'2026-10-25T00:30:00.000Z');
 assert.equal(reminderInstant(mapped({...fold,disambiguation:'later'})),'2026-10-25T01:30:00.000Z');
 assert.equal(reminderInstant(mapped({...value,reminderTime:'03:30'})),'2026-03-29T01:30:00.000Z');
});

test('AP17 date-only recurrence rules with count still require unambiguous anchors',()=>{
 for(const count of [3,0]){
  const rule=(freq:string)=>JSON.stringify({freq,interval:1,until:'',count});
  for(const [freq,day] of [['monthly','2026-01-31'],['yearly','2024-02-29']]){
   const row={start_at:day,end_at:day,all_day:'1',recurrence_rule:rule(freq)};
   assert.throws(()=>projectRow('calendar_events',row),/EXPLICIT_RECURRENCE_MAPPING/);
  }
  const day='2026-10-04',recurrence_rule=rule('weekly');
  for(const [start_at,due_at] of [[day,''],['',day],[day,'2026-10-05']])
   assert.throws(()=>projectRow('todos',{start_at,due_at,recurrence_rule}),/EXPLICIT_RECURRENCE_MAPPING/);
  const safe=projectRow('todos',{start_at:day,due_at:day,recurrence_rule}).items[0].value;
  assert.equal(safe.recurrence?.count,count);
  assert.deepEqual(projectRow('todos',{start_at:day,due_at:'',recurrence_rule},safe).items[0].value,safe);
 }
});

test('AP17 nonstandard source priorities require an explicit choice and retain the original value',()=>{
 const row={start_at:'2026-03-29',due_at:'2026-03-30'};
 const value=projectRow('todos',row).items[0].value;
 assert.equal(value.priority,'normal');
 for(const priority of ['normal','high'])assert.equal(projectRow('todos',{...row,priority}).items[0].value.priority,priority);
 for(const priority of ['low','urgent','0']){
  assert.throws(()=>projectRow('todos',{...row,priority}),/EXPLICIT_PRIORITY_MAPPING/);
  assert.throws(()=>projectRow('todos',{start_at:row.start_at+'T00:00:00',due_at:row.due_at+'T00:00:00',priority},undefined,true),/EXPLICIT_PRIORITY_MAPPING/);
  const plan=projectRow('todos',{...row,priority},value);
  assert.deepEqual(plan.raw[0].values.priority,textCell(priority));
  assert.equal(plan.items[0].owner,'local-91');assert.equal(plan.items[0].value.visibility,'private');
  assert.equal(plan.items[0].value.priority,'normal');
  assert.throws(()=>projectRow('todos',{...row,priority,owner_user_id:'92'},value),/ACTOR_MAPPING/);
 }
});
test('AP17 verified archive migration retains disabled sources, provider identities and personal defaults; replay and rollback are atomic',{timeout:90000},async t=>{
 const db=await fixture(),target=await migrationTarget(db.pool,db.adminOptions);t.after(async()=>{await target.close();await db.close();});await mkdir(db.artifactDirectory);
 const schema:Record<string,string[]>={
  calendar_reminder_ack:['id','case_id','deadline_id','user_id','due_date','warning_day','warning_time','acknowledged_at'],
  calendar_reminder_settings:['id','data_json'],
  calendar_plan_links:['id','kind','local_id','case_id','connection_id','calendar_ref','external_uid','source_type','source_id','status','remote_json'],
  calendar_events:['id','title','start_at','end_at','all_day','case_id','owner_user_id','visibility','unknown_legacy','connection_id','calendar_ref','external_uid'],calendar_connections:['id','provider','display_name','enabled','owner_user_id','visibility','calendar_id','password'],user_ui_prefs:['id','user_id','pref_key','data_json']};
 const f=await careImportFixture(join(db.artifactDirectory,'source'),sql=>{for(const [table,cols] of Object.entries(schema))sql.exec(`CREATE TABLE ${table}(${cols.map(c=>c+' TEXT').join(',')})`);
  sql.prepare('INSERT INTO calendar_events VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run('legacy-event','Altbestand','2026-10-02','2026-10-03','1',migrationCase,'91','private','preserved extra','google-1','remote-calendar','remote-uid');
  sql.prepare('INSERT INTO calendar_plan_links VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('l','event','legacy-event',migrationCase,'google-1','remote-calendar','remote-uid','event','legacy-event','held','DO_NOT_LOG_RESPONSE');
  const fr={id:'a',title:'Frist',status:'offen',priority:'high',critical:true,officeDeadline:true,responsibleUserId:91,
   dueDate:'2026-10-13',dueTime:'10:00',calendarPlan:1,warningTime:'08:15',warningDays:[3,0]};
  sql.prepare('UPDATE cases SET stammdaten_json=?,owner_user_id=91 WHERE id=?').run(JSON.stringify({fristen:[fr,{...fr,status:'erledigt',id:'closed'}]}),migrationCase);
  sql.prepare('INSERT INTO office_json VALUES(?,?)').run('system_time',JSON.stringify({timeZone:'Europe/Berlin'}));
  sql.prepare('INSERT INTO calendar_reminder_settings VALUES(?,?)').run('1',JSON.stringify({region:'BUND',workdays:[1,2,3,4,5],closed:['2026-10-09'],opened:[]}));
  sql.prepare('INSERT INTO calendar_reminder_ack VALUES(?,?,?,?,?,?,?,?)').run('ack',migrationCase,fr.id,'91',fr.dueDate,'2026-10-08','08:15','2026-10-08T06:16:00.000Z');
  sql.prepare('INSERT INTO calendar_connections VALUES(?,?,?,?,?,?,?,?)').run('google-1','google','Büro','0','91','private','remote-calendar','DO_NOT_LOG_AP17');
  sql.prepare('INSERT INTO user_ui_prefs VALUES(?,?,?,?)').run('prefs','91','calendar-sources',JSON.stringify({version:1,localCalendar:false,localTasks:true,defaultCalendar:{connectionId:'google-1',calendarRef:'remote-calendar'},defaultTasks:null}));
 });
 const policy:MigrationPolicy=JSON.parse(f.policy);
 const caseRule=policy.tables.cases.columns.stammdaten_json.json,officeRule=policy.tables.office_json.columns.data_json.json;
 assert.ok(caseRule?.type==='object'&&officeRule?.type==='object');
 caseRule.properties.fristen={type:'array',items:{type:'object',properties:{
  id:{type:'string'},title:{type:'string'},status:{type:'string'},priority:{type:'string'},critical:{type:'boolean'},officeDeadline:{type:'boolean'},
  responsibleUserId:{type:'number'},dueDate:{type:'string'},dueTime:{type:'string'},calendarPlan:{type:'number'},warningTime:{type:'string'},warningDays:{type:'array',items:{type:'number'}}
 }}};
 officeRule.properties.timeZone={type:'string'};
 for(const [table,cols] of Object.entries(schema))policy.tables[table]={identity:['id'],columns:Object.fromEntries(cols.map(k=>[k,{types:['text']}]))};f.policy=JSON.stringify(policy);const output=join(db.artifactDirectory,'archive'),run=await migrateSqlite(target.pool,{snapshot:f.snapshot,policy:f.policy,output});assert.equal(run.status,'verified',await readFile(join(output,'diagnostics.ndjson'),'utf8'));f.mapping.sourceIdentity=run.sourceIdentity;
 const options={snapshot:f.snapshot,policy:f.policy,objects:join(output,'objects'),mapping:f.mapping},care=await prepareCareImport(target.pool,options),mapping={version:1 as const,actors:{'91':'legacy-local-91'},values:{},attachments:{}},prepared=await prepareScheduleImport(target.pool,options,mapping);
 const raw=prepared.plan.raw,deadline=prepared.plan.items[1],active=care.plan.cases.find(c=>c.legacyId===migrationCase)!;
 assert.equal(deadline.table,'case-fristen');assert.equal(deadline.value.caseId,active.runtimeId);
 assert.equal(deadline.officeDeadline,true);assert.equal(deadline.value.warnings?.region,'DE');assert.equal(deadline.value.warnings?.critical,true);
 assert.equal(deadline.value.warnings?.recipients,'assigned');assert.equal(deadline.owner,'legacy-local-91');
 assert.deepEqual(prepared.plan.acknowledgements,[{itemId:deadline.id,day:'2026-10-13',at:'2026-10-08T06:15:00.000Z',actor:deadline.owner}]);
 assert.equal(prepared.plan.items[0].syncState,'conflict');assert.equal(prepared.plan.sources[0].writable,false);
 assert.equal(raw.find(r=>r.table==='calendar_plan_links')!.values.remote_json,undefined);
 assert.equal(raw.find(r=>r.table==='calendar_connections')!.values.password,undefined);
 assert.equal(prepared.plan.items.length,2);assert.equal(prepared.plan.sources.length,1);assert.equal(prepared.plan.sources[0].enabled,false);assert.equal(prepared.plan.defaults.length,1);assert.doesNotMatch(JSON.stringify(prepared),/DO_NOT_LOG_AP17/);assert.equal(prepared.plan.items[0].value.endDate,'2026-10-03');
 const ambiguous=structuredClone(prepared.plan.raw);ambiguous.find(r=>r.table==='calendar_events')!.values.start_at=textCell('2026-10-02T00:00:00Z');assert.throws(()=>projectScheduleImport(care,ambiguous,mapping),/EXPLICIT_TIME_MAPPING/);
 const change=(table:string,changes:Record<string,string>)=>{
  const copy=structuredClone(raw),row=copy.find(r=>r.table===table)!;
  for(const [k,v] of Object.entries(changes))row.values[k]=textCell(v);
  return projectScheduleImport(care,copy,mapping);
 };
 const invalidAcks:Record<string,string>[]=[{warning_day:'2026-10-09'},{warning_time:'08:16'},{due_date:'2026-10-14'},{case_id:'unknown'},{deadline_id:'unknown'},{acknowledged_at:'2026-10-08T06:14:00.000Z'}];for(const pair of invalidAcks){
  assert.throws(()=>change('calendar_reminder_ack',pair),/ACK_MAPPING/);
 }
 assert.throws(()=>change('calendar_reminder_ack',{user_id:'unknown'}),/ACTOR_MAPPING/);
 assert.throws(()=>projectScheduleImport(care,raw,{...mapping,values:{'todos:missing':deadline.value}}),/EXPLICIT_ROW_MISSING/);
 assert.throws(()=>change('calendar_plan_links',{case_id:'other'}),/PLAN_LINK/);
 assert.throws(()=>change('user_ui_prefs',{data_json:'{"localCalendar":true,"localTasks":false}'}),/DEADLINE_SOURCE_DISABLED/);
 assert.throws(()=>change('office_json',{data_json:'{"timeZone":"no-such-zone"}'}),/DEADLINE_OFFICE/);
 assert.throws(()=>change('calendar_plan_links',{status:'pending'}),/PLAN_LINK/);
 assert.throws(()=>change('calendar_plan_links',{source_type:'deadline'}),/DEADLINE_MIRROR/);
 assert.equal(change('calendar_connections',{enabled:'1'}).sources[0].enabled,false);
 assert.throws(()=>change('calendar_reminder_settings',{data_json:'{"opened":["2026-10-10"]}'}),/EXCEPTIONAL_OPEN_DAYS/);
 const missing=raw.filter(r=>!['office_json','calendar_reminder_settings'].includes(r.table));
 assert.throws(()=>projectScheduleImport(care,missing,mapping),/DEADLINE_OFFICE/);
 const deadlineOffice={timeZone:'Europe/Berlin',region:'DE' as const,workingDays:[1,2,3,4,5],holidays:['2026-10-09']};
 assert.deepEqual(projectScheduleImport(care,missing,{...mapping,deadlineOffice}).items,prepared.plan.items);
 assert.throws(()=>projectScheduleImport(care,raw,{...mapping,deadlineOffice:{...deadlineOffice,timeZone:'UTC'}}),/OFFICE_MISMATCH/);
 const duplicated=[...raw,raw.find(r=>r.table==='calendar_reminder_ack')!];
 assert.throws(()=>projectScheduleImport(care,duplicated,mapping),/ACK_DUPLICATE/);
 const revised=structuredClone(care),original=revised.plan.cases.find(c=>c.legacyId===migrationCase)!;
 const list=original.data.fristen as Record<string,unknown>[];
 list.push(list[0]);assert.throws(()=>projectScheduleImport(revised,raw,mapping),/DEADLINE_DUPLICATE/);list.pop();
 const withoutAck=raw.filter(r=>r.table!=='calendar_reminder_ack');
 const before=list[0];
 assert.equal(deadline.value.endTime,'10:00');
 for(const dueTime of ['',undefined,'00:00']){
  list[0]={...before,dueTime};
  const item=projectScheduleImport(revised,withoutAck,mapping).items[1];
  assert.equal(item.value.endTime,dueTime??'');assert.equal(item.value.endDate,'2026-10-13');
 }
 for(const changes of [{dueDate:'2026-03-29',warningDays:[0],warningTime:'02:10'},
   {dueDate:'2026-10-25',warningDays:[0],warningTime:'02:10'},{warningTime:undefined},{dueTime:'25:00'},{dueTime:0},
   {dueDate:'2026-03-29',dueTime:'02:10'},{dueDate:'2026-10-25',dueTime:'02:10'},
   {id:''},{responsibleUserId:92},{interval:'yearly'},{calEventId:'existing'}]){
  list[0]={...before,...changes};
  assert.throws(()=>projectScheduleImport(revised,withoutAck,mapping));
 }
 list[0]={title:'Vorlauf',id:'legacy',status:'offen',dueDate:'2026-10-13',remindDays:3};
 const lead=projectScheduleImport(revised,withoutAck,mapping).items[1];
 assert.equal(lead.owner,'legacy-local-91');assert.deepEqual(lead.value.warnings?.days,[3,0]);
 assert.equal(lead.value.warnings?.time,'08:00');assert.equal(lead.value.warnings?.region,undefined);
 list[0]=before;
 const sibling=revised.plan.cases.find(c=>c.legacyId!==migrationCase)!;
 sibling.archivedAt=null;sibling.data.fristen=[list[0]];sibling.grants=original.grants;
 const two=projectScheduleImport(revised,raw,mapping);
 assert.notEqual(two.items[1].id,two.items[2].id);assert.equal(two.acknowledgements.length,1);
 original.grants=[];assert.throws(()=>projectScheduleImport(revised,raw,mapping),/DEADLINE_RIGHTS/);
 await assert.rejects(applyScheduleImport(db.writerPool,prepared,prepared.identity),/OWNER_REQUIRED/);await assert.rejects(applyScheduleImport(db.pool,prepared,'0'.repeat(64)),/PREVIEW_CHANGED/);await assert.rejects(applyScheduleImport(db.pool,prepared,prepared.identity),/CARE_SOURCE_MISMATCH/);
 await db.pool.query('TRUNCATE poc_cases,poc_case_managers CASCADE');await applyCareImport(db.pool,care,care.identity);
 const changedPlan=structuredClone(prepared.plan);changedPlan.acknowledgements=[];
 const changedId=scheduleImportIdentity(changedPlan);
 await assert.rejects(applyScheduleImport(db.pool,{identity:changedId,plan:changedPlan},changedId),/PREVIEW_CHANGED/);
 await db.pool.query("UPDATE poc_cases SET data=data-'fristen' WHERE id=$1",[active.runtimeId]);
 await assert.rejects(applyScheduleImport(db.pool,prepared,prepared.identity),/CASE_CHANGED/);
 await db.pool.query("UPDATE poc_cases SET data=$2 WHERE id=$1",[active.runtimeId,active.data]);
 await db.pool.query("CREATE FUNCTION ap17_fail() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'synthetic rollback';END$$;CREATE TRIGGER ap17_fail BEFORE INSERT ON poc_schedule_imports FOR EACH ROW EXECUTE FUNCTION ap17_fail()");await assert.rejects(applyScheduleImport(db.pool,prepared,prepared.identity),/synthetic rollback/);assert.equal((await db.pool.query('SELECT count(*) n FROM poc_schedule_items')).rows[0].n,'0');await db.pool.query('DROP TRIGGER ap17_fail ON poc_schedule_imports');
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_schedule_warning_acks')).rows[0].n,'0');
 assert.equal((await applyScheduleImport(db.pool,prepared,prepared.identity)).status,'imported');assert.equal((await applyScheduleImport(db.pool,prepared,prepared.identity)).status,'already-imported');assert.equal((await db.pool.query('SELECT count(*) n FROM poc_schedule_grants')).rows[0].n,'0');
 const s=scheduling(postgresScheduling(db.writerPool));await assert.rejects(s.read('legacy-local-91',{from:'2026-10-01',through:'2026-10-31',caseId:'',kind:'',after:''}),(e:any)=>e.status===403);await db.pool.query("INSERT INTO poc_schedule_grants VALUES('legacy-local-91',true,true,false)");const page=await s.read('legacy-local-91',{from:'2026-10-01',through:'2026-10-31',caseId:'',kind:'',after:''});assert.equal(page.entries.length,2);
 assert.equal(page.occurrences.find(o=>o.id===deadline.id)?.value.endTime,'10:00');
 assert.deepEqual(page.warningAcks,[{id:deadline.id,actor:'legacy-local-91',day:'2026-10-13',at:'2026-10-08T06:15:00.000Z'}]);
 assert.deepEqual(page.occurrences.find(o=>o.id===deadline.id)?.warnings,
  ['2026-10-08T06:15:00.000Z','2026-10-10T06:15:00.000Z','2026-10-13T06:15:00.000Z']);
 assert.equal(page.entries.find(e=>e.id===deadline.id)?.officeDeadline,true);
 assert.equal((await db.pool.query("SELECT sync_state FROM poc_schedule_items WHERE external_uid='remote-uid'")).rows[0].sync_state,'conflict');
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_schedule_outbox')).rows[0].n,'0');
 const ack=(await db.pool.query('SELECT item_id,day::text,remind_at,actor FROM poc_schedule_warning_acks')).rows;
 assert.equal(ack.length,1);assert.equal(ack[0].actor,deadline.owner);assert.equal(ack[0].item_id,deadline.id);
 assert.equal(ack[0].day,'2026-10-13');assert.equal(ack[0].remind_at.toISOString(),'2026-10-08T06:15:00.000Z');
 assert.equal(page.sources.find(s=>s.provider==='local'&&s.kind==='event')?.selected,false);assert.deepEqual(page.defaults,{});assert.deepEqual((await db.pool.query('SELECT original FROM poc_schedule_imports')).rows[0].original.raw,prepared.plan.raw);
});

test('AP17 explicit local-form dates preserve exclusive midnight and task due day through SQLite archive and restart',async t=>{
 const db=await fixture(),target=await migrationTarget(db.pool,db.adminOptions);
 t.after(async()=>{await target.close();await db.close();});await mkdir(db.artifactDirectory);
 const columns=['id','title','start_at','end_at','due_at','all_day','owner_user_id','recurrence_rule'];
 const rule='{"freq":"weekly","interval":2,"until":"2026-04-26"}';
 const f=await careImportFixture(join(db.artifactDirectory,'source'),sql=>{
  for(const name of ['calendar_events','todos'])sql.exec('CREATE TABLE '+name+'('+columns.map(c=>c+' TEXT').join(',')+')');
  sql.prepare('INSERT INTO calendar_events VALUES(?,?,?,?,?,?,?,?)').run('1','Ganztag','2026-03-29T00:00:00','2026-03-30T00:00:00','','1','91',rule);
  sql.prepare('INSERT INTO todos VALUES(?,?,?,?,?,?,?,?)').run('1','Aufgabe','2026-03-29T00:00:00','','2026-03-30T00:00:00','','91','');
 });
 const policy:MigrationPolicy=JSON.parse(f.policy);
 for(const name of ['calendar_events','todos'])policy.tables[name]={identity:['id'],columns:Object.fromEntries(columns.map(k=>[k,{types:['text']}]))};
 f.policy=JSON.stringify(policy);
 const output=join(db.artifactDirectory,'archive'),run=await migrateSqlite(target.pool,{snapshot:f.snapshot,policy:f.policy,output});
 assert.equal(run.status,'verified');f.mapping.sourceIdentity=run.sourceIdentity;
 const options={snapshot:f.snapshot,policy:f.policy,objects:join(output,'objects'),mapping:f.mapping};
 const care=await prepareCareImport(target.pool,options),base={version:1 as const,actors:{'91':'legacy-local-91'},values:{},attachments:{}};
 await assert.rejects(prepareScheduleImport(target.pool,options,base),/EXPLICIT_TIME_MAPPING/);
 const mapping={...base,legacyFormIds:['calendar_events:1','todos:1']};
 const prepared=await prepareScheduleImport(target.pool,options,mapping),raw=prepared.plan.raw;
 const recurringTask=structuredClone(raw),task=recurringTask.find(r=>r.table==='todos')!.values;
 task.recurrence_rule=textCell(rule);
 for(const day of ['','2026-03-29T00:00:00']){
  task.start_at=textCell(day);
  assert.throws(()=>projectScheduleImport(care,recurringTask,mapping),/EXPLICIT_RECURRENCE_MAPPING/);
 }
 task.start_at=task.due_at;
 assert.equal(projectScheduleImport(care,recurringTask,mapping).items[1].value.recurrence?.interval,2);
 const changed=(edit:Record<string,string>)=>{
  const rows=structuredClone(raw),event=rows.find(r=>r.table==='calendar_events')!;
  for(const [key,value] of Object.entries(edit))event.values[key]=textCell(value);
  return projectScheduleImport(care,rows,mapping).items[0].value;
 };
 assert.equal(changed({start_at:'2024-02-28T00:00:00',end_at:'2024-03-01T00:00:00'}).endDate,'2024-02-29');
 assert.deepEqual(changed({recurrence_rule:'{"freq":"daily","interval":1,"until":""}'}).recurrence,{freq:'daily',interval:1,until:'',count:0});
 for(const end_at of ['2026-03-29T00:00:00','2026-03-30T00:00:00Z','2026-03-30T01:00:00','2026-02-30T00:00:00','2026-03-30'])
  assert.throws(()=>changed({end_at}),/EXPLICIT_TIME_MAPPING/);
 for(const recurrence_rule of ['null',rule.replace('2','2.00000000000000001'),rule.replace('weekly','monthly'),rule.replace('2','2,"count":3,"count":0'),rule.replace('2','2,"byday":"SU"')])
  assert.throws(()=>changed({recurrence_rule}),/RECURRENCE/);
 for(const key of ['calendar_events:1','todos:missing'])assert.throws(()=>projectScheduleImport(care,raw,{...mapping,legacyFormIds:[...mapping.legacyFormIds,key]}),/POLICY|FORM_ROW_MISSING/);
 await db.pool.query('TRUNCATE poc_cases,poc_case_managers CASCADE');
 await applyCareImport(db.pool,care,care.identity);
 assert.equal((await applyScheduleImport(db.pool,prepared,prepared.identity)).status,'imported');
 await target.close();
 await db.restart();
 const values=(await db.pool.query("SELECT value FROM poc_schedule_items ORDER BY value->>'kind'")).rows.map(r=>r.value);
 assert.equal(values[0].startDate,'2026-03-29');assert.equal(values[0].endDate,'2026-03-29');
 assert.deepEqual(values[0].recurrence,{freq:'weekly',interval:2,until:'2026-04-26',count:0});
 assert.equal(values[1].endDate,'2026-03-30');
 assert.deepEqual((await db.pool.query('SELECT original FROM poc_schedule_imports')).rows[0].original,prepared.plan);
 assert.equal((await applyScheduleImport(db.pool,prepared,prepared.identity)).status,'already-imported');
});
