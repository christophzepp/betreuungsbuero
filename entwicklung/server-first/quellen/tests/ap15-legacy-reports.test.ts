import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {care} from '@betreuungsbuero/application/care';
import {parseCareImportMapping} from '@betreuungsbuero/contracts/care-import';
import {projectCareImport} from '@betreuungsbuero/domain/care-import-project';
import {careReportProposals,reportPeriod,reportProjection} from '@betreuungsbuero/domain/care-reports';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {prepareCareImport} from '@betreuungsbuero/persistence/care-import-source';
import {applyCareImport} from '@betreuungsbuero/persistence/care-import-target';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
import {pdfExports} from '@betreuungsbuero/application/pdf-exports';
import {pdfExportStore} from '@betreuungsbuero/pdf/export-store';
import {postgresPdfExports} from '@betreuungsbuero/persistence/pdf-exports';
import {careChanges} from '../apps/web/care-http.ts';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {careImportFixture} from '../tools/test-lab/care-import-fixture.ts';
import {migrationTarget,migrationCase} from '../tools/test-lab/migration-fixture.ts';
import {pdfRequestFixture} from './helpers/pdf-fixture.ts';

const mapping=parseCareImportMapping({version:1,sourceIdentity:'a'.repeat(64),cases:[{legacyId:'alt',runtimeId:caseId,documentation:[]}],actors:[{legacyId:'1',local:'actor',online:null}]});
const row=(report_id:string,value:unknown)=>({case_id:'alt',report_id,data_json:JSON.stringify(value)});
function project(reports:unknown,...case_reports:ReturnType<typeof row>[]){
 return projectCareImport({cases:[{id:'alt',label:'Synthetisch',owner_user_id:'1',stammdaten_json:JSON.stringify({reports})}],users:[{id:'1',allow_local:1,allow_online:0}],case_reports},mapping).cases[0];
}
test('AP15 historic report cells, civil periods, compatible duplicate representations and collision handling',()=>{
 const embedded={initial:{fields:{goals:'Eigen',resources:'',health_notes:{value:'Hinweis',reviewed:true}},meta:{periodFrom:'29.2.2024'}}};
 const db={fields:{health_notes:{reviewed:true,value:'Hinweis'},contact_count:2,extra:{unknown:true}},meta:{periodFrom:'2024-2-29',periodTo:'01.03.2024'}};
 const original=JSON.stringify(embedded),result=project(embedded,row('initial',db));
 assert.equal(result.raw.stammdaten_json,JSON.stringify({reports:embedded}));
 assert.equal(JSON.stringify(embedded),original);
 const r=result.reports[0],record=reportProjection(r.data,r.section);
 assert.equal(record.values.goals,'Eigen');assert.equal(record.values.contact_count,2);assert.equal(record.extraFields,1);
 assert.equal(record.values['meta.periodFrom'],'2024-02-29');assert.equal(record.values['meta.periodTo'],'2024-03-01');
 const flags=careReportProposals(r.section,{},r.data,[]);
 for(const key of ['goals','resources','health_notes','contact_count'])assert.equal(flags.find(p=>p.key===key)?.protected,true);
 for(const other of [{fields:{goals:'Andere Fassung'}},{fields:{health_notes:{value:'Hinweis',reviewed:false}}},{meta:{periodTo:'28.02.2024'}},{meta:{periodFrom:'31.02.2024'}},{__sfCareOrigins:{goals:{source:'care-report',value:'Eigen'}}},{fields:{goals:['Wert']}}])
  assert.throws(()=>project(embedded,row('initial',other)),{status:422});
});
test('AP15 civil office date, explicit reporting period, leap-year cycle and care limits',()=>{
 const annual=(reportPeriodValue:string,more:Record<string,unknown>={},today='2024-02-15')=>{
  const span=reportPeriod('report-annual_assets',{startDate:'2020-07-01',reportPeriod:reportPeriodValue,...more},today);
  return span?[span.from,span.to]:null;
 };
 assert.deepEqual(annual('01.03. – 28.02.'),['2023-03-01','2024-02-29']);
 assert.deepEqual(annual('01.03.2023 – 28.02.2024'),['2023-03-01','2024-02-28']);
 assert.deepEqual(annual('1.7. bis 30.6.2024'),['2023-07-01','2024-06-30']);
 assert.deepEqual(annual('2024',{takeoverDate:'19.2.2024',endDate:'2024-10-12'}),['2024-02-19','2024-10-12']);
 assert.deepEqual(annual('',{takeoverDate:'29.2.2024'},'2025-02-28'),['2025-02-28','2026-02-27']);
 assert.deepEqual(annual('',{endDate:'2022-01-02'}),['2021-07-01','2022-01-02']);
 for(const rule of ['2020-02-31 – 2020-12-30','2024-06-01 – 2024-01-01','2019','31.4. – 3.2.','900','fremd'])assert.equal(annual(rule),null);
 assert.equal(annual('',{takeoverDate:'2023-01-01',endDate:'2022-12-29'}),null);
 const care={startDate:'2.3.2024',takeoverDate:'01.04.2024',endDate:'2024-05-01'};
 assert.equal(reportPeriod('report-closing',care,'2025-01-01')?.from,'2024-04-01');
 assert.equal(reportPeriod('report-initial',care,'2025-01-01')?.to,'2024-05-01');
 assert.equal(reportPeriod('report-initial',care,'2024-04-10')?.to,'2024-04-10');
 assert.equal(reportPeriod('report-closing',{},'2025-01-01'),undefined);
});
test('AP15 explicit approval link survives UUID assignment and rejects ambiguity and missing targets',()=>{
 const meta={approvalId:'legacy:a'},one={id:'a',matter:'Verknüpft',__sfCareIdentity:randomUUID()};
 const links=(approvals:unknown[])=>careReportProposals('report-court_approval',{approvals},{meta},[]);
 assert.equal(links([one]).find(p=>p.key==='ca_vorgang')?.value,'Verknüpft');
 for(const bad of [[],[one,{id:'a'}],[{id:'other'}]])assert.throws(()=>links(bad),{code:'CARE_DATA_UNSUPPORTED'});
});
test('AP15 the period is an explicit, revision-bound action and requires master-data access',async t=>{
 const db=await fixture();t.after(()=>db.close());
 const service=care(postgresCare(db.writerPool));
 await db.pool.query('UPDATE poc_cases SET data=data||$1::jsonb WHERE id=$2',[{care:{startDate:'2021-05-02',endDate:'2024-04-18',reportPeriod:'2024'}},caseId]);
 const read=()=>service.read('editor',caseId,'report-annual_noassets','','0','2024-06-01');
 const page=await read();
 assert.equal(page.periodProposal?.to,'2024-04-18');
 const form=new URLSearchParams({period:'prefill',periodRange:'2024-01-01/2024-04-18',revision:String(page.revision)});
 const changes=careChanges(form,page);
 assert.deepEqual(changes,{'meta.periodFrom':'2024-01-01','meta.periodTo':'2024-04-18'});
 for(const key of ['field.other_report','action','periodRange','revision']){
  const altered=new URLSearchParams(form);altered.set(key,'verändert');assert.throws(()=>careChanges(altered,page));
 }
 const command={caseId,section:page.section,entry:'',expectedRevision:page.revision,action:'change',mutationId:randomUUID(),changes};
 const receipt=await service.change('editor',command);
 assert.deepEqual(await service.change('editor',command),receipt);
 assert.equal((await read()).record?.values['meta.periodTo'],'2024-04-18');
 await assert.rejects(service.change('editor',{...command,mutationId:randomUUID()}),{status:412});
 await assert.rejects(service.change('editor',{...command,section:'report-court_approval',changes:{'meta.approvalId':'legacy:aus-anderem-Fall'},expectedRevision:receipt.revision,mutationId:randomUUID()}),{status:422});
 await db.pool.query("INSERT INTO poc_identity_users(id,username,display_name,online_allowed,revision,permissions) VALUES('editor','editor','Test',true,1,jsonb_build_object('viewCases',true,'viewDocuments',true))");
 assert.equal((await read()).periodProposal,undefined);
});
test('AP10/AP15/AP20 four original forms travel from verified SQLite rows through PostgreSQL to individual PDF snapshots',async t=>{
 const db=await fixture(),target=await migrationTarget(db.pool,db.adminOptions);
 t.after(async()=>{await target.close();await db.close();});await mkdir(db.artifactDirectory);
 const samples=[
  ['care_extension','extension_original_positions','ext_name'],['funeral_directive','funeral_original_positions','fd_name'],
  ['death_notice_court','death_notice_original_positions','death_name'],['care_suggestion','suggestion_original_positions','sug_person']
 ];
 const f=await careImportFixture(join(db.artifactDirectory,'source'),sqlite=>{
  for(const [i,[name,,field]] of samples.entries()){
   sqlite.prepare('INSERT INTO case_reports VALUES(?,?,?,?)').run(i+2,migrationCase,name,JSON.stringify({fields:{[field]:{value:'Synthetisch '+i,promptNotes:'INTERNE_NOTIZ'}}}));
  }
 });
 const policy=JSON.parse(f.policy);
 for(const [,,field] of samples)policy.tables.case_reports.columns.data_json.json.properties.fields.properties[field]={type:'object',properties:{value:{type:'string'},promptNotes:{type:'string'}}};
 const output=join(db.artifactDirectory,'archive'),options={snapshot:f.snapshot,policy:JSON.stringify(policy),output};
 const run=await migrateSqlite(target.pool,options);assert.equal(run.status,'verified');f.mapping.sourceIdentity=run.sourceIdentity;
 const p=await prepareCareImport(target.pool,{...options,objects:join(output,'objects'),mapping:f.mapping});
 await db.pool.query('TRUNCATE poc_cases,poc_case_managers CASCADE');
 assert.equal((await applyCareImport(db.pool,p,p.identity)).status,'imported');
 assert.equal((await applyCareImport(db.pool,p,p.identity)).status,'already-imported');
 const service=pdfExports(postgresPdfExports(db.writerPool),pdfExportStore(db.artifactDirectory));
 for(const [i,[name,templateId,field]] of samples.entries()){
  const request={...pdfRequestFixture(templateId),caseId:f.mapping.cases[0].runtimeId,source:{kind:'report'} as const,exportId:randomUUID(),values:{}};
  const snapshot=(await service.create('legacy-local-91',request)).snapshot;
  assert.deepEqual(snapshot.payload.values,{[field]:'Synthetisch '+i});
  assert.doesNotMatch(JSON.stringify(snapshot),/INTERNE_NOTIZ/);
  assert.throws(()=>project({[name]:{fields:{[field]:'Erste'}}},row(name,{fields:{[field]:'Andere'}})),{status:422});
  assert.throws(()=>project({},row(name,{}),row(name,{})),{status:422});
 }
});
