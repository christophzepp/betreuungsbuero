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
import {projectScheduleImport} from '@betreuungsbuero/persistence/scheduling-import-project';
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
 const schema:Record<string,string[]>={calendar_events:['id','title','start_at','end_at','all_day','case_id','owner_user_id','visibility','unknown_legacy'],calendar_connections:['id','provider','display_name','enabled','owner_user_id','visibility','calendar_id','password'],user_ui_prefs:['id','user_id','pref_key','data_json']};
 const f=await careImportFixture(join(db.artifactDirectory,'source'),sql=>{for(const [table,cols] of Object.entries(schema))sql.exec(`CREATE TABLE ${table}(${cols.map(c=>c+' TEXT').join(',')})`);
  sql.prepare('INSERT INTO calendar_events VALUES(?,?,?,?,?,?,?,?,?)').run('legacy-event','Altbestand','2026-10-02','2026-10-03','1',migrationCase,'91','private','preserved extra');
  sql.prepare('INSERT INTO calendar_connections VALUES(?,?,?,?,?,?,?,?)').run('google-1','google','Büro','0','91','private','remote-calendar','DO_NOT_LOG_AP17');
  sql.prepare('INSERT INTO user_ui_prefs VALUES(?,?,?,?)').run('prefs','91','calendar-sources',JSON.stringify({version:1,localCalendar:false,localTasks:true,defaultCalendar:{connectionId:'google-1',calendarRef:'remote-calendar'},defaultTasks:null}));
 });
 const policy:MigrationPolicy=JSON.parse(f.policy);for(const [table,cols] of Object.entries(schema))policy.tables[table]={identity:['id'],columns:Object.fromEntries(cols.map(k=>[k,{types:['text']}]))};f.policy=JSON.stringify(policy);const output=join(db.artifactDirectory,'archive'),run=await migrateSqlite(target.pool,{snapshot:f.snapshot,policy:f.policy,output});assert.equal(run.status,'verified',await readFile(join(output,'diagnostics.ndjson'),'utf8'));f.mapping.sourceIdentity=run.sourceIdentity;
 const options={snapshot:f.snapshot,policy:f.policy,objects:join(output,'objects'),mapping:f.mapping},care=await prepareCareImport(target.pool,options),mapping={version:1 as const,actors:{'91':'legacy-local-91'},values:{},attachments:{}},prepared=await prepareScheduleImport(target.pool,options,mapping);
 assert.equal(prepared.plan.items.length,1);assert.equal(prepared.plan.sources.length,1);assert.equal(prepared.plan.sources[0].enabled,false);assert.equal(prepared.plan.defaults.length,1);assert.doesNotMatch(JSON.stringify(prepared),/DO_NOT_LOG_AP17/);assert.equal(prepared.plan.items[0].value.endDate,'2026-10-03');
 const ambiguous=structuredClone(prepared.plan.raw);ambiguous.find(r=>r.table==='calendar_events')!.values.start_at=textCell('2026-10-02T00:00:00Z');assert.throws(()=>projectScheduleImport(care,ambiguous,mapping),/EXPLICIT_TIME_MAPPING/);
 await assert.rejects(applyScheduleImport(db.writerPool,prepared,prepared.identity),/OWNER_REQUIRED/);await assert.rejects(applyScheduleImport(db.pool,prepared,'0'.repeat(64)),/PREVIEW_CHANGED/);await assert.rejects(applyScheduleImport(db.pool,prepared,prepared.identity),/CARE_SOURCE_MISMATCH/);
 await db.pool.query('TRUNCATE poc_cases,poc_case_managers CASCADE');await applyCareImport(db.pool,care,care.identity);await db.pool.query("CREATE FUNCTION ap17_fail() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'synthetic rollback';END$$;CREATE TRIGGER ap17_fail BEFORE INSERT ON poc_schedule_imports FOR EACH ROW EXECUTE FUNCTION ap17_fail()");await assert.rejects(applyScheduleImport(db.pool,prepared,prepared.identity),/synthetic rollback/);assert.equal((await db.pool.query('SELECT count(*) n FROM poc_schedule_items')).rows[0].n,'0');await db.pool.query('DROP TRIGGER ap17_fail ON poc_schedule_imports');
 assert.equal((await applyScheduleImport(db.pool,prepared,prepared.identity)).status,'imported');assert.equal((await applyScheduleImport(db.pool,prepared,prepared.identity)).status,'already-imported');assert.equal((await db.pool.query('SELECT count(*) n FROM poc_schedule_grants')).rows[0].n,'0');
 const s=scheduling(postgresScheduling(db.writerPool));await assert.rejects(s.read('legacy-local-91',{from:'2026-10-01',through:'2026-10-31',caseId:'',kind:'',after:''}),(e:any)=>e.status===403);await db.pool.query("INSERT INTO poc_schedule_grants VALUES('legacy-local-91',true,true,false)");const page=await s.read('legacy-local-91',{from:'2026-10-01',through:'2026-10-31',caseId:'',kind:'',after:''});assert.equal(page.entries.length,1);assert.equal(page.sources.find(s=>s.provider==='local'&&s.kind==='event')?.selected,false);assert.deepEqual(page.defaults,{});assert.deepEqual((await db.pool.query('SELECT original FROM poc_schedule_imports')).rows[0].original.raw,prepared.plan.raw);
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
