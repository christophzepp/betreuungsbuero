import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {documents} from '@betreuungsbuero/application/documents';
import {postgresDocuments} from '@betreuungsbuero/persistence/postgres-documents';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP15: attachments bind durable AP09 versions, respect revision/rights and retain files and historical photos',{timeout:60000},async t=>{
 const db=await fixture();t.after(()=>db.close());await mkdir(db.artifactDirectory);const files=documents(postgresDocuments(db.writerPool),await documentFiles(db.artifactDirectory)),service=care(postgresCare(db.writerPool));
 const upload=async(cid:string,staged=false)=>{const key={caseId:cid,documentId:randomUUID(),versionId:randomUUID()},bytes=Buffer.from('Synthetic attachment bytes');await files.reserve('editor',key,{schemaVersion:1,filename:'Anlage.txt',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),baseVersionId:null});if(!staged){await files.upload('editor',key,(async function*(){yield bytes;})());await files.finalize('editor',key);}return key;};
 const own=await upload(caseId),foreign=await upload(otherCaseId),staged=await upload(caseId,true);
 const command={caseId,section:'health',entry:'',action:'attach',versionId:own.versionId,mutationId:randomUUID(),expectedRevision:1};
 await assert.rejects(service.attach('editor',{...command,versionId:foreign.versionId}),status(404));await assert.rejects(service.attach('editor',{...command,versionId:staged.versionId}),status(422));await assert.rejects(service.attach('reader',command),status(403));
 const receipt=await service.attach('editor',command);assert.equal(receipt.status,'committed');assert.deepEqual(await service.attach('editor',command),receipt);assert.deepEqual(await service.attachmentReceipt('editor',caseId,command.mutationId),receipt);
 let page=await service.attachments('reader',caseId,'health','');assert.equal(page.files[0].versionId,own.versionId);assert.equal(page.choices.length,1);assert.equal(page.history[0].action,'attach');assert.equal(page.canWrite,false);
 await assert.rejects(service.attach('editor',{...command,mutationId:randomUUID()}),status(412));
 await t.test('a failed outbox rolls back the association and source revision',async()=>{
  await db.pool.query("CREATE FUNCTION fail_attachment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic attachment failure'; END $$; CREATE TRIGGER fail_attachment BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION fail_attachment()");
  await assert.rejects(service.attach('editor',{...command,action:'detach',expectedRevision:page.revision,mutationId:randomUUID()}),/synthetic attachment failure/);assert.equal((await service.attachments('editor',caseId,'health','')).files.length,1);assert.equal((await service.read('editor',caseId,'health')).revision,receipt.revision);await db.pool.query('DROP TRIGGER fail_attachment ON poc_outbox');
 });
 await service.attach('editor',{...command,action:'detach',expectedRevision:page.revision,mutationId:randomUUID()});assert.equal((await service.attachments('editor',caseId,'health','')).files.length,0);assert.equal((await files.read('editor',own)).state,'available');
 const created=await service.change('editor',{caseId,section:'documentation',entry:'new',action:'add',changes:{freeDetail:'Synthetic documentation'},mutationId:randomUUID(),expectedRevision:(await service.read('editor',caseId,'health')).revision});
 await db.pool.query("UPDATE poc_documentation SET data=data||'{\"photos\":[{\"id\":\"old-photo\"}]}' WHERE case_id=$1 AND id=$2",[caseId,created.entry]);
 await service.attach('editor',{...command,section:'documentation',entry:created.entry,expectedRevision:1,mutationId:randomUUID()});assert.deepEqual((await db.pool.query('SELECT data FROM poc_documentation WHERE case_id=$1 AND id=$2',[caseId,created.entry])).rows[0].data.photos,[{id:'old-photo'}]);
 await service.attach('editor',{...command,section:'report-initial',expectedRevision:(await service.read('editor',caseId,'report-initial')).revision,mutationId:randomUUID()});assert.equal((await service.attachments('editor',caseId,'report-initial','')).files.length,1);
 await db.pool.query("DELETE FROM poc_access WHERE actor='reader' AND case_id=$1",[caseId]);await assert.rejects(service.attachments('reader',caseId,'health',''),status(404));await assert.rejects(service.attachmentReceipt('reader',caseId,command.mutationId),status(404));
});
test('AP15: an attachment protects an otherwise untouched automatic documentation mirror from retirement',{timeout:60000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool)),identity=randomUUID();
 await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[{healthInfo:{notes:'',appointments:[{id:'original',__sfCareIdentity:identity,reason:'Synthetic appointment',from:'2026-10-01'}]}},caseId]);
 await service.change('editor',{caseId,section:'appointments',entry:'ref:'+identity,action:'change',changes:{reason:'Synthetic appointment updated'},mutationId:randomUUID(),expectedRevision:1});
 const mirror=(await db.pool.query("SELECT entry_id FROM poc_care_mirrors WHERE case_id=$1 AND source=$2",[caseId,'care:appointments:'+identity])).rows[0].entry_id;
 await db.pool.query("UPDATE poc_documentation SET data=data||'{\"photos\":[{\"id\":\"retained-photo\"}]}' WHERE case_id=$1 AND id=$2",[caseId,mirror]);
 await service.change('editor',{caseId,section:'appointments',entry:'ref:'+identity,action:'remove',changes:{},mutationId:randomUUID(),expectedRevision:(await service.read('editor',caseId,'appointments')).revision});
 assert.equal((await db.pool.query('SELECT care_removed_at FROM poc_documentation WHERE case_id=$1 AND id=$2',[caseId,mirror])).rows[0].care_removed_at,null);
 await mkdir(db.artifactDirectory);const files=documents(postgresDocuments(db.writerPool),await documentFiles(db.artifactDirectory)),key={caseId,documentId:randomUUID(),versionId:randomUUID()},bytes=Buffer.from('Synthetic mirror attachment');
 await files.reserve('editor',key,{schemaVersion:1,filename:'Spiegel.txt',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),baseVersionId:null});await files.upload('editor',key,(async function*(){yield bytes;})());await files.finalize('editor',key);
 const source=await service.change('editor',{caseId,section:'appointments',entry:'new',action:'add',changes:{reason:'New mirror without photos'},mutationId:randomUUID(),expectedRevision:(await service.read('editor',caseId,'appointments')).revision});
 const attached=(await db.pool.query("SELECT entry_id FROM poc_care_mirrors WHERE case_id=$1 AND source=$2",[caseId,'care:appointments:'+source.identity])).rows[0].entry_id;
 await service.attach('editor',{caseId,section:'documentation',entry:attached,action:'attach',versionId:key.versionId,mutationId:randomUUID(),expectedRevision:1});
 await service.change('editor',{caseId,section:'appointments',entry:'ref:'+source.identity,action:'remove',changes:{},mutationId:randomUUID(),expectedRevision:(await service.read('editor',caseId,'appointments')).revision});
 assert.equal((await service.attachments('reader',caseId,'documentation',attached)).files[0].versionId,key.versionId);

});
