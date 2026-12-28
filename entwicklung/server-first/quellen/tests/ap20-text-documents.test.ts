import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {pdfTemplateJob} from '../ops/pdf-runtime.ts';
import {jobQueue} from '@betreuungsbuero/persistence/jobs';
import {jobWorker} from '@betreuungsbuero/application/jobs';
import {pdfRequestFixture,pdfSnapshotFixture,syntheticSignature} from './helpers/pdf-fixture.ts';
import {blankLetterhead} from '@betreuungsbuero/contracts/settings';
import {pdfRequest} from '@betreuungsbuero/contracts/pdf-export';
import {pdfPayload} from '@betreuungsbuero/domain/pdf-payload';
import {pdfCatalog} from '@betreuungsbuero/pdf/catalog';
import {templateRender} from '@betreuungsbuero/pdf/template-render';
import {pdfExportStore} from '@betreuungsbuero/pdf/export-store';
import {postgresPdfExports} from '@betreuungsbuero/persistence/pdf-exports';
import {pdfExports} from '@betreuungsbuero/application/pdf-exports';
import {workingCopy} from '../packages/pdf/text-docx.ts';
import {archivedParagraphs,capturedLetterhead,legacyLetter} from '../packages/persistence/pdf-legacy-text.ts';
import {pdfForm} from '../apps/web/pdf-html.ts';
import type {AppContext} from '@betreuungsbuero/http-context';

const header={heading:'Büro ÄÖÜ',band:'Erreichbarkeit',senderLine:'Musterweg 1',information:'Mo bis Fr',footer:'Fußzeile',continuation:'Folgeseite'};
const archive={reportId:'free_document',data:{fields:{
 free_subject:{value:'INTERN_VERSAND'},free_reference:{value:'Betreff des Briefs'},
 free_text:{value:'<p>Text &amp; mehr</p><p><br></p><p>Absatz<br>nächste Zeile</p><ul><li>Punkt</li></ul>',promptNotes:'INTERN_KI'}
}}};
const template=async()=>(await pdfCatalog()).find(t=>t.id==='free_document')!;
const expected='Text & mehr\n\nAbsatz\nnächste Zeile\n• Punkt';

test('AP20 archived editor paragraphs preserve line breaks and separate reference from internal metadata',async()=>{
 const before=JSON.stringify(archive),t=await template();
 const mapped=pdfPayload(t,{...pdfRequestFixture(),source:{kind:'report'},values:{}},legacyLetter(archive));
 assert.deepEqual(mapped.values,{body:expected,reference:'Betreff des Briefs'});
 assert.equal(JSON.stringify(archive),before);
 assert.doesNotMatch(JSON.stringify(mapped),/INTERN|<p>/);
 assert.equal(archivedParagraphs('<ol><li>Erste</li><li>Zweite</li></ol>'),'1. Erste\n2. Zweite');
 for(const markup of ['<img src="https://invalid.example/">','<script>text</script>','<table><tr><td>Wert</td></tr></table>','<p hidden>intern</p>','<p style="display:none">intern</p>','<div>'.repeat(40)])
  assert.throws(()=>archivedParagraphs(markup),{code:'PDF_INPUT_INVALID'});
 assert.throws(()=>legacyLetter({...archive,data:{fields:{...archive.data.fields,body:'Zweiter Text'}}}),{code:'PDF_INPUT_INVALID'});
 assert.throws(()=>legacyLetter({...archive,data:{fields:{...archive.data.fields,reference:'Zweiter Betreff'}}}),{code:'PDF_INPUT_INVALID'});
 const plain={...archive,data:{fields:{free_subject:'INTERN',signatureId:'INTERN',body:'Dokument'}}};
 assert.deepEqual(legacyLetter(plain).data,{fields:{body:'Dokument'}});
 for(const data of [null,5,false,[], 'unknown'])
  assert.throws(()=>pdfPayload(t,{...pdfRequestFixture(),source:{kind:'report'},values:{}},{reportId:t.reportId,data}),{code:'PDF_INPUT_INVALID'});
 for(const fields of [true,'invalid',[],{body:{unknown:'ignored'}},{secret:'no automatic print'}])
  assert.throws(()=>pdfPayload(t,{...pdfRequestFixture(),source:{kind:'report'},values:{}},{reportId:t.reportId,data:{fields}}),{code:'PDF_INPUT_INVALID'});
});

test('AP20 only archived dates may use German notation and historic scalar values',async()=>{
 const t=(await pdfCatalog()).find(t=>t.mode==='coordinate'&&t.fields.some(f=>f.type==='date'))!;
 const id=t.fields.find(f=>f.type==='date')!.id;
 const request={...pdfRequestFixture(t.id),source:{kind:'report'} as const,values:{}};
 const project=(raw:unknown)=>pdfPayload(t,request,{reportId:t.reportId,data:{fields:{[id]:raw}}});
 for(const v of ['29.02.2024',{value:'29.2.2024'},'2024-2-29'])assert.equal(project(v).values[id],'2024-02-29');
 for(const v of ['29.2.2025','2024-02-29T13:00','2024-02-31'])assert.throws(()=>project(v));
 assert.throws(()=>pdfPayload(t,{...pdfRequestFixture(t.id),values:{[id]:'29.2.2024'}},{}));
 assert.throws(()=>pdfPayload(t,{...pdfRequestFixture(t.id),values:{},includeLetterhead:true},{}));
});

test('AP20 office stationery is explicit, editable copy omits image, name, actor, case and active content',async()=>{
 const t=await template(),r=pdfRequest({...pdfRequestFixture(),includeLetterhead:true});
 const html=pdfForm({csrf:'csrf'} as AppContext,t,r,[['manual','Manuell']],'manual');
 assert.match(html,/name="includeLetterhead" value="include" checked/);
 for(const v of [false,null,{},header])assert.throws(()=>pdfRequest({...r,includeLetterhead:v}));
 for(const v of [undefined,blankLetterhead(),{...header,extra:'x'}])assert.throws(()=>capturedLetterhead(v));
 const font=await readFile('assets/fonts/DejaVuSans.ttf'),s=pdfSnapshotFixture(t,{body:'<script> & "Wort"\n\n'+('Ein Absatz.\n'.repeat(90))});
 s.payload.letterhead=capturedLetterhead(header);
 const base=workingCopy(s.payload);
 assert.match(Buffer.from(base).toString(),/&lt;script&gt; &amp;/);
 for(const signature of [{mode:'name',value:'NUR_PDF_NAME'},{mode:'image',value:syntheticSignature},{mode:'blank'}] as const){
  s.payload.signature=signature;
  const output=await templateRender(s,t,null,font);
  assert.ok(output.pages>=2);
  assert.equal((await PDFDocument.load(output.bytes)).getPageCount(),output.pages);
  assert.deepEqual(workingCopy(s.payload),base);
  assert.doesNotMatch(Buffer.from(base).toString(),/NUR_PDF_NAME|base64|synthetic-review|Künstlicher Referenzfall|<script>|TargetMode/);
 }
 await assert.rejects(templateRender({...s,payload:{...s.payload,letterhead:{...header,footer:'X\n'.repeat(8)}}},t,null,font),/FOOTER_OVERFLOW/);
});

test('AP20 PostgreSQL freezes selected office text and old report together, retries and checks current read rights',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await mkdir(db.artifactDirectory,{recursive:true});
 await db.pool.query("INSERT INTO poc_identity_users(id,username,display_name,online_allowed,revision,permissions) VALUES('editor','editor','Test',true,1,jsonb_build_object('viewCases',true,'editCases',true,'viewDocuments',true,'editDocuments',true))");
 await db.pool.query("INSERT INTO poc_settings VALUES ('office','letterhead',$1,1)",[header]);
 await db.pool.query('UPDATE poc_cases SET data=data||$2::jsonb WHERE id=$1',[caseId,{reports:{free_document:archive.data}}]);
 const request=pdfRequest({...pdfRequestFixture(),caseId,source:{kind:'report'},includeLetterhead:true,values:{}});
 const repo=postgresPdfExports(db.writerPool),store=pdfExportStore(db.artifactDirectory),service=pdfExports(repo,store);
 const first=await service.create('editor',request);
 assert.equal(first.snapshot.payload.values.body,expected);
 assert.deepEqual(first.snapshot.payload.letterhead,header);
 await db.pool.query("UPDATE poc_settings SET value=$1,revision=2 WHERE kind='letterhead'",[{...header,heading:'Neu'}]);
 assert.deepEqual(await service.create('editor',request),first);
 await assert.rejects(service.create('editor',{...request,includeLetterhead:undefined}),{status:409});
 const second=await service.create('editor',{...request,exportId:randomUUID()});
 assert.equal(second.snapshot.payload.letterhead?.heading,'Neu');
 assert.notEqual(second.snapshot.sourceHash,first.snapshot.sourceHash);
 const off=await service.create('editor',{...request,exportId:randomUUID(),includeLetterhead:undefined});
 assert.equal(off.snapshot.payload.letterhead,undefined);
 await assert.rejects(service.docx('reader',caseId,request.exportId),{status:409});
 await jobWorker(jobQueue(db.jobPool),{pdf:pdfTemplateJob(db.jobPool,db.artifactDirectory)}).once();
 const bytes=await service.docx('reader',caseId,request.exportId);
 assert.match(Buffer.from(bytes).toString(),/Musterweg 1/);
 assert.doesNotMatch(Buffer.from(bytes).toString(),/INTERN_VERSAND/);
 await db.pool.query("DELETE FROM poc_access WHERE actor='reader' AND case_id=$1",[caseId]);
 await assert.rejects(service.docx('reader',caseId,request.exportId),{status:404});
});

test('AP15 to AP20 uses the saved normalized section over stale embedded values and rechecks document access',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await mkdir(db.artifactDirectory,{recursive:true});
 const request=pdfRequest({...pdfRequestFixture('annual_assets_original_positions'),caseId,source:{kind:'report'},values:{}});
 const repo=postgresPdfExports(db.writerPool),store=pdfExportStore(db.artifactDirectory),service=pdfExports(repo,store);
 await db.pool.query("INSERT INTO poc_identity_users(id,username,display_name,online_allowed,revision,permissions) VALUES('editor','editor','Test',true,1,jsonb_build_object('viewCases',true,'editCases',true,'viewDocuments',true,'editDocuments',true))");
 await db.pool.query('UPDATE poc_cases SET data=data||$2::jsonb WHERE id=$1',[caseId,{reports:{annual_assets:{fields:{contact_description:{value:'ALTER_STAND'},other_report:{value:'ALT_GELÖSCHT'}}}}}]);
 await db.pool.query("INSERT INTO poc_care_reports VALUES ($1,'report-annual_assets',$2)",[caseId,{fields:{contact_description:{value:'Aktueller Kontakt',promptNotes:'INTERN'},other_report:{value:'',cleared:true}}}]);
 const first=await service.create('editor',request);
 assert.equal(first.snapshot.payload.values.contact_description,'Aktueller Kontakt');
 assert.doesNotMatch(JSON.stringify(first.snapshot),/ALT_|ALTER_STAND|INTERN/);
 assert.equal((await service.list('editor',caseId)).length,1);
 const manual={...pdfRequestFixture(),caseId,exportId:randomUUID()};
 assert.equal((await service.catalog('editor',caseId)).canWrite,true);
 await db.pool.query("UPDATE poc_identity_users SET permissions=permissions||'{\"editDocuments\":false}'::jsonb WHERE id='editor'");
 assert.equal((await service.catalog('editor',caseId)).canWrite,false);
 await assert.rejects(service.create('editor',manual),{status:403});
 assert.equal((await service.list('editor',caseId)).length,1);
 await db.pool.query("UPDATE poc_identity_users SET permissions=permissions-'viewDocuments' WHERE id='editor'");
 assert.deepEqual(await service.list('editor',caseId),[]);
 await assert.rejects(service.read('editor',caseId,request.exportId),{status:404});
 await assert.rejects(service.create('editor',request),{status:404});
 await assert.rejects(service.create('editor',{...request,exportId:randomUUID()}),{status:403});
});
