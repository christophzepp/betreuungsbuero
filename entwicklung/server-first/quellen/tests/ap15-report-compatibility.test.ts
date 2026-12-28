import {projectCareImport} from '@betreuungsbuero/domain/care-import-project';
import {parseCareImportMapping} from '@betreuungsbuero/contracts/care-import';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {careReportProposals} from '@betreuungsbuero/domain/care-reports';
import {selectReportEntries} from '@betreuungsbuero/domain/report-selection';
import {postgresReports} from '@betreuungsbuero/persistence/postgres-report';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {entryId} from '../tools/test-lab/documentation-fixture.ts';

const date='2024-02-29',target='annual.contact_description' as const;
const request={target,exportId:randomUUID(),caseId,from:date,to:date};
const data={date,reportRelevant:true,reportTargets:[target],topicCodes:'historisches Fremdformat',reportSummary:'Sachstand'};
const select=(changes:Record<string,unknown>)=>selectReportEntries([{id:entryId,revision:1,data:{...data,...changes}}],request);
const proposals=(meta:Record<string,unknown>,entries:Record<string,unknown>[],section='report-annual_assets')=>
 Object.fromEntries(careReportProposals(section,{}, {meta},entries).map(r=>[r.key,r.value]));

test('AP15 initial, annual and closing reports use civil dates consistently with the independent excerpt',()=>{
 const meta={periodFrom:'29.2.2024',periodTo:'2024-2-29'};
 for(const occurredAt of ['29.02.2024','2024-2-29',date+'T23:59:59-11:00',date+'T00:01:00+14:00',date+'T13:25']){
  assert.equal(select({occurredAt})[0].date,date);
  assert.equal(proposals(meta,[{...data,occurredAt}]).contact_description,'Sachstand');
 }
 for(const occurredAt of ['2024-03-01T00:59:00+02:00','2024-02-28T23:59:59-02:00']){
  assert.throws(()=>select({occurredAt}),{code:'REPORT_EMPTY'});
  assert.equal(proposals(meta,[{...data,occurredAt}]).contact_description,'');
 }
 for(const occurredAt of ['30.2.2024','2024-02-29T24:00:00Z','2024-02-29T12:66','2024-02-29T10:00:00+123',false,0,{}]){
  assert.throws(()=>select({occurredAt}),{code:'REPORT_SOURCE_INVALID'});
  assert.throws(()=>proposals(meta,[{...data,occurredAt}]),{code:'CARE_DATA_UNSUPPORTED'});
 }
 assert.throws(()=>select({reportTargets:[]}),{code:'REPORT_SOURCE_INVALID'});
 for(const periodFrom of ['31.2.2024','unknown','2024-03-01',false,{}])
  assert.throws(()=>proposals({...meta,periodFrom},[data]),{code:'CARE_DATA_UNSUPPORTED'});
 const initial=proposals(meta,[{...data,countsAsPersonalContact:true,date:'2024-01-15',occurredAt:'2024-2-29'}],'report-initial');
 assert.equal(initial.first_contact,date);
 assert.equal(initial.contact_count,'1');
});

test('AP15 distinct released records survive even when their text is identical or differs only by diacritics',()=>{
 const entries=['Übernahme','Übernahme','Ubernahme'].map(reportSummary=>({...data,reportSummary,reportTargets:[target,'closing.changes_since_last']}));
 const expected='Übernahme\nÜbernahme\nUbernahme';
 for(const section of ['report-annual_assets','report-annual_noassets'])assert.equal(proposals({},entries,section).contact_description,expected);
 assert.equal(proposals({},entries,'report-closing').changes_since_last,expected);
});

test('AP15 v2 freezes normalized excerpt and references while a retry keeps the original revision',async t=>{
 const db=await fixture();t.after(()=>db.close());
 const repo=postgresReports(db.writerPool);
 await db.pool.query("UPDATE poc_documentation SET data=$3 WHERE id=$1 AND case_id=$2",[entryId,caseId,{...data,date:'29.2.2024',note:'INTERNE_NOTIZ'}]);
 const first=(await repo.reserve('editor',request)).record.snapshot;
 assert.equal(first.selectionVersion,'documentation-selection.v2');
 assert.equal(first.entries[0].date,date);
 assert.doesNotMatch(JSON.stringify(first),/INTERNE_NOTIZ/);
 await db.pool.query("UPDATE poc_documentation SET revision=revision+1,data=$3 WHERE id=$1 AND case_id=$2",[entryId,caseId,{...data,date:'30.2.2024'}]);
 assert.deepEqual((await repo.reserve('editor',request)).record.snapshot,first);
 await assert.rejects(repo.reserve('editor',{...request,exportId:randomUUID()}),{code:'REPORT_SOURCE_INVALID'});
});

test('AP15 one runtime copy of each embedded report, legacy letter, protected unknown report and collision handling',()=>{
 const mapping=parseCareImportMapping({version:1,sourceIdentity:'a'.repeat(64),cases:[{legacyId:'old',runtimeId:caseId,documentation:[]}],actors:[{legacyId:'2',local:'reader',online:null}]});
 const initial={fields:{health_notes:{value:'Geprüft',source:'manual',promptNotes:'Intern'}}};
 const raw={reports:{initial,custom:{fields:{unknown:42}}}};
 const input={cases:[{id:'old',label:'Fall',owner_user_id:'2',stammdaten_json:JSON.stringify(raw)}],users:[{id:'2',allow_local:1,allow_online:0}],case_access:[]};
 const letter={fields:{free_text:{value:'<p>Text</p>'}}};
 const row=(report_id:string,value:unknown)=>({case_id:'old',report_id,data_json:JSON.stringify(value)});
 const projection=(...case_reports:ReturnType<typeof row>[])=>projectCareImport({...input,case_reports},mapping).cases[0];
 const imported=projection(row('initial',initial),row('free_document',letter));
 assert.deepEqual(imported.reports,[{section:'report-initial',data:initial}]);
 assert.deepEqual(imported.data.reports,{custom:raw.reports.custom,free_document:letter});
 assert.equal(imported.raw.stammdaten_json,JSON.stringify(raw));
 assert.deepEqual(projection().reports,imported.reports);
 assert.throws(()=>projection(row('initial',{fields:{health_notes:{value:'Andere Fassung'}}})),{status:422});
 assert.throws(()=>projection(row('free_document',letter),row('free_document',letter)),{status:422});
});
