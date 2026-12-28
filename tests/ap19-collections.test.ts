import {installCarePermissions} from '../ops/care-permissions-install.ts';
import {fileDebtAnalysis} from '@betreuungsbuero/persistence/file-debt-analysis';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {filesRuntime} from '../ops/files-runtime.ts';
import {communicationRuntime} from '../ops/communication-runtime.ts';
import {documents} from '@betreuungsbuero/application/documents';
import {postgresDocuments} from '@betreuungsbuero/persistence/postgres-documents';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {fileToChat} from '@betreuungsbuero/application/file-chat';
import {fileArchive} from '@betreuungsbuero/application/file-zip';
import {blankFile} from '@betreuungsbuero/contracts/files';
async function setup(t:import('node:test').TestContext){const db=await fixture();t.after(()=>db.close());await mkdir(db.artifactDirectory);await db.pool.query("INSERT INTO poc_file_grants VALUES('editor',true,true),('reader',true,false);INSERT INTO poc_comm_grants VALUES('editor',true,true,true),('reader',true,true,true)");const s=await filesRuntime(db.writerPool,db.artifactDirectory),change=async(scope:string,id:string,action:string,extra={})=>s.change('editor',{scope,id,action,expectedRevision:(await s.read('editor',scope)).revision,mutationId:randomUUID(),...extra});return {db,s,change};}
test('AP19 folder batches are atomic and replay-safe; folder restoration excludes previously trashed children',async t=>{
 const {s,change}=await setup(t),mid=randomUUID(),c={scope:'office',id:randomUUID(),action:'folders',expectedRevision:1,mutationId:mid,paths:['A/B','A/C']};const receipt=await s.change('editor',c);assert.deepEqual(await s.change('editor',c),receipt);const rows=(await s.read('editor','office')).entries;assert.equal(rows.length,3);const a=rows.find(e=>e.value.name==='A')!,b=rows.find(e=>e.value.name==='B')!,child=randomUUID();await change('office',child,'save',{value:{...blankFile(),name:'Datei',parentId:b.id}});await change('office',child,'remove');await change('office',a.id,'remove');await change('office',a.id,'restore');assert.equal((await s.entry('editor','office',child)).deleted,true);assert.equal((await s.entry('editor','office',b.id)).deleted,false);const before=(await s.read('editor','office')).revision;await assert.rejects(s.change('editor',{...c,id:randomUUID(),mutationId:randomUUID(),expectedRevision:before,paths:['Neu','A/B/../ungültig']}),(e:any)=>e.status===422);assert.equal((await s.read('editor','office')).revision,before);await change('office',randomUUID(),'save',{value:{...blankFile(),name:'Kollision'}});const revision=(await s.read('editor','office')).revision;await assert.rejects(s.change('editor',{...c,id:randomUUID(),mutationId:randomUUID(),expectedRevision:revision,paths:['Unbestätigt/Kind','Kollision']}),(e:any)=>e.status===409);assert.equal((await s.read('editor','office')).revision,revision);assert.ok(!(await s.read('editor','office')).entries.some(e=>e.value.name==='Unbestätigt'));
});
test('AP19 annotations can be edited and retired with history; upload mismatch never advances the head',async t=>{
 const {db,s,change}=await setup(t),id=randomUUID(),version=randomUUID(),annotation=randomUUID(),geometry={x:3,y:4,width:40,height:8,color:'#ffcc00'};await change('office',id,'save',{value:{...blankFile(),name:'Prüfdatei'}});await s.receive('editor','office',id,version,'t.txt',4,null,Readable.from([Buffer.from('Text')]));await change('office',id,'annotation',{versionId:version,annotationId:annotation,page:1,text:'Erster Kommentar',geometry});await change('office',id,'annotation',{versionId:version,annotationId:annotation,page:2,text:'Korrigierter Kommentar',geometry});await change('office',id,'annotationRemove',{annotationId:annotation});const d=await s.details('editor','office',id);assert.equal(d.annotations[0].deleted,true);assert.equal(d.history.find(h=>h.action==='annotation'&&h.before_value.annotation)?.before_value.annotation.body,'Erster Kommentar');await assert.rejects(s.receive('editor','office',id,randomUUID(),'t.txt',5,version,Readable.from([Buffer.from('xx')])),(e:any)=>e.status===422);assert.equal((await s.entry('editor','office',id)).head,version);assert.equal((await db.pool.query('SELECT count(*) n FROM poc_file_uploads')).rows[0].n,'1');
});
test('AP19 ZIP is readable by an independent extractor and duplicate discovery excludes private inaccessible files',async t=>{
 const {db,s,change}=await setup(t);for(const visibility of ['office','office','private'] as const){const id=randomUUID();await change('office',id,'save',{value:{...blankFile(),name:'Datei '+id,visibility}});await s.receive('editor','office',id,randomUUID(),'Original.txt',4,null,Readable.from([Buffer.from('Text')]));}const groups=await s.duplicates('reader','office') as any[];assert.equal(groups[0].entries.length,2);assert.equal((await s.duplicates('editor','office') as any[])[0].entries.length,3);const chunks:Buffer[]=[];for await(const b of await fileArchive(s,'reader','office'))chunks.push(b);const path=join(db.artifactDirectory,'test.zip');await writeFile(path,Buffer.concat(chunks));const result=execFileSync('python3',['-c','import json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; m=json.loads(z.read("manifest.json")); assert len(m["entries"])==2; assert all(z.read(e["path"])==b"Text" for e in m["entries"]); print("verified")',path],{encoding:'utf8'});assert.match(result,/verified/);
});
test('AP19 file-to-chat adoption copies fixed bytes once, records provenance and rechecks current participant rights',async t=>{
 const {db,s,change}=await setup(t),comm=await communicationRuntime(db.writerPool,await documentFiles(db.artifactDirectory)),id=randomUUID(),version=randomUUID(),thread=randomUUID();await change(caseId,id,'save',{value:{...blankFile(),name:'Scan'}});await s.receive('editor',caseId,id,version,'scan.txt',4,null,Readable.from([Buffer.from('Text')]));await comm.change('editor',{id:thread,action:'save',expectedRevision:1,mutationId:randomUUID(),value:{kind:'thread',caseId,visibility:'office',title:'Fallchat',data:{mode:'case',participants:[]}}});const c={scope:caseId,id,versionId:version,threadId:thread,attachmentId:randomUUID(),communicationMutationId:randomUUID(),communicationRevision:(await comm.read('editor')).revision,expectedRevision:(await s.read('editor',caseId)).revision,mutationId:randomUUID()};const r=await fileToChat(s,comm,'editor',c);assert.deepEqual(await fileToChat(s,comm,'editor',c),r);assert.equal((await comm.attachments('editor',thread)).length,1);const download=await comm.download('editor',thread,c.attachmentId),chunks:Buffer[]=[];for await(const chunk of download.stream)chunks.push(Buffer.from(chunk));assert.equal(Buffer.concat(chunks).toString(),'Text');assert.equal((await s.details('editor',caseId,id)).history[0].action,'chatLink');await db.pool.query("DELETE FROM poc_comm_grants WHERE actor='editor'");await assert.rejects(fileToChat(s,comm,'editor',c));assert.equal(await s.text('reader',caseId,id,version),'Text');
});

test('AP19 file-to-chat commits both histories and receipts together or neither, including late failures and retries',async t=>{
 const {db,s,change}=await setup(t);
 const comm=await communicationRuntime(db.writerPool,await documentFiles(db.artifactDirectory));
 const id=randomUUID(),versionId=randomUUID(),threadId=randomUUID(),bytes=Buffer.from('Falltext Ä');
 await change(caseId,id,'save',{value:{...blankFile(),name:'Original'}});
 await s.receive('editor',caseId,id,versionId,'Original.txt',bytes.length,null,Readable.from([bytes]));
 const thread=await comm.change('editor',{id:threadId,action:'save',expectedRevision:1,mutationId:randomUUID(),
  value:{kind:'thread',caseId,visibility:'office',title:'Künstlicher Fallchat',data:{mode:'case',participants:[]}}});
 const c={scope:caseId,id,versionId,threadId,mutationId:randomUUID(),communicationRevision:thread.revision,
  expectedRevision:(await s.read('editor',caseId)).revision,communicationMutationId:randomUUID(),attachmentId:randomUUID()};
 const transfer=(overrides={})=>fileToChat(s,comm,'editor',{...c,...overrides});
 const state=async()=> (await db.pool.query(`SELECT
  (SELECT revision FROM poc_comm_state) AS communication,
  (SELECT revision FROM poc_file_state) AS files,
  (SELECT count(*)::int FROM poc_comm_attachments) AS attachments,
  (SELECT count(*)::int FROM poc_comm_history) AS messages,
  (SELECT count(*)::int FROM poc_comm_outbox) AS communication_events,
  (SELECT count(*)::int FROM poc_comm_receipts) AS communication_receipts,
  (SELECT count(*)::int FROM poc_file_history) AS history,
  (SELECT count(*)::int FROM poc_file_outbox) AS file_events,
  (SELECT count(*)::int FROM poc_file_receipts) AS file_receipts`)).rows[0];
 const before=await state();
 await assert.rejects(transfer({expectedRevision:c.expectedRevision-1}),{status:412});
 assert.deepEqual(await state(),before);
 await assert.rejects(transfer({communicationRevision:c.communicationRevision-1}),{status:412});
 assert.deepEqual(await state(),before);
 await db.pool.query("UPDATE poc_file_grants SET can_write=false WHERE actor='editor'");
 await assert.rejects(transfer(),{status:403});
 assert.deepEqual(await state(),before);
 await db.pool.query("UPDATE poc_file_grants SET can_write=true WHERE actor='editor'");
 const revokeDuringCopy=await communicationRuntime(db.writerPool,await documentFiles(db.artifactDirectory,{
  async checkpoint(point){
   if(point==='file-synced')await db.pool.query("UPDATE poc_file_grants SET can_write=false WHERE actor='editor'");
  }
 }));
 await assert.rejects(fileToChat(s,revokeDuringCopy,'editor',c),{status:403});
 assert.deepEqual(await state(),before);
 await db.pool.query("UPDATE poc_file_grants SET can_write=true WHERE actor='editor'");
 await db.pool.query(`CREATE FUNCTION refuse_chat_file_event() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NOT EXISTS(SELECT FROM public.poc_comm_attachments) THEN RAISE EXCEPTION 'expected staged attachment'; END IF;
    RAISE EXCEPTION 'late file event failure';
  END $$;
  CREATE TRIGGER reject_file_event BEFORE INSERT ON poc_file_outbox FOR EACH ROW EXECUTE FUNCTION refuse_chat_file_event()`);
 await assert.rejects(transfer(),/late file event failure/);
 assert.deepEqual(await state(),before);
 assert.deepEqual(await comm.attachments('editor',threadId),[]);
 await db.pool.query('DROP TRIGGER reject_file_event ON poc_file_outbox');
 const [confirmed,repeat]=await Promise.all([transfer(),transfer()]);
 assert.deepEqual(repeat,confirmed);
 assert.deepEqual(confirmed.result,{threadId,attachmentId:c.attachmentId,versionId});
 const after=await state();
 for(const key of Object.keys(before))assert.equal(after[key],before[key]+1,key);
 await assert.rejects(transfer({communicationMutationId:randomUUID(),attachmentId:randomUUID(),communicationRevision:after.communication}),{status:409});
 assert.deepEqual(await state(),after);
 assert.equal((await comm.receipt('editor',c.communicationMutationId)).id,threadId);
 assert.deepEqual(await s.receipt('editor',c.mutationId),confirmed);
 assert.equal(await s.text('reader',caseId,id,versionId),bytes.toString());
 const {communicationRevision,...link}=c;
 const direct={...link,action:'chatLink'};
 assert.deepEqual(await s.change('editor',direct),confirmed);
 const second={...direct,mutationId:randomUUID(),expectedRevision:after.files};
 await assert.rejects(s.change('editor',{...second,communicationMutationId:thread.mutationId}),{status:409});
 assert.deepEqual(await state(),after);
 const other={attachmentId:randomUUID(),communicationMutationId:randomUUID(),communicationRevision:after.communication,
  expectedRevision:after.files,mutationId:randomUUID()};
 const secondReceipt=await transfer(other);
 const latest=await state();
 await assert.rejects(s.change('editor',{...second,expectedRevision:latest.files,communicationMutationId:other.communicationMutationId}),{status:409});
 assert.deepEqual(await state(),latest);
 assert.deepEqual(await transfer(other),secondReceipt);
 await db.pool.query("UPDATE poc_comm_grants SET can_write=false WHERE actor='editor'");
 await assert.rejects(s.change('editor',direct),{status:403});
 assert.deepEqual(await state(),latest);
 await db.pool.query("UPDATE poc_comm_grants SET can_write=true WHERE actor='editor'");
 const blockDuringCopy=await communicationRuntime(db.writerPool,await documentFiles(db.artifactDirectory,{
  async checkpoint(point){
   if(point==='file-synced')await db.pool.query('SELECT public.poc_block_document($1)',[versionId]);
  }
 }));
 await assert.rejects(fileToChat(s,blockDuringCopy,'editor',{...c,attachmentId:randomUUID(),communicationMutationId:randomUUID(),
  mutationId:randomUUID(),communicationRevision:latest.communication,expectedRevision:latest.files}),{status:422});
 assert.deepEqual(await state(),latest);
});

test('AP19 connects verified local OCR to AP16 debt proposals without changing financial data or guessing among OCR revisions',async t=>{
 const {db,s,change}=await setup(t),id=randomUUID(),v=randomUUID();await change(caseId,id,'save',{value:{...blankFile(),name:'Gläubigerschreiben'}});await s.receive('editor',caseId,id,v,'scan.txt',4,null,Readable.from([Buffer.from('Text')]));await change(caseId,id,'proposal',{versionId:v,proposalId:randomUUID(),origin:'ocr',text:'Gläubiger: Muster\nHauptforderung: 123,45 EUR'});const f=finance(postgresFinance(db.writerPool),undefined,undefined,undefined,fileDebtAnalysis(db.writerPool,s)),proposal=await f.proposeDebt('editor',caseId,v);assert.equal(proposal.values.hauptforderung,'123.45');assert.equal((await f.read('editor',caseId,'debts')).total,0);await change(caseId,id,'proposal',{versionId:v,proposalId:randomUUID(),origin:'ocr',text:'Hauptforderung: 456,78 EUR'});await assert.rejects(f.proposeDebt('editor',caseId,v),(e:any)=>e.status===422);await db.pool.query("DELETE FROM poc_file_grants WHERE actor='editor'");await assert.rejects(f.proposeDebt('editor',caseId,v),(e:any)=>e.status===404);
});


test('AP19 annotation rectangles stay within the page in both application and restricted database writes',async t=>{
 const {db,s,change}=await setup(t),id=randomUUID(),version=randomUUID();await change('office',id,'save',{value:{...blankFile(),name:'Geometrie'}});await s.receive('editor','office',id,version,'t.txt',4,null,Readable.from([Buffer.from('Text')]));
 for(const geometry of [{x:90,y:0,width:20,height:5,color:'#ffff00'},{x:0,y:95,width:20,height:6,color:'#ffff00'},{x:-1,y:0,width:20,height:5,color:'#ffff00'}]){
  const c={scope:'office',id,action:'annotation',mutationId:randomUUID(),expectedRevision:(await s.read('editor','office')).revision,versionId:version,annotationId:randomUUID(),page:1,text:'Synthetisch',geometry};
  await assert.rejects(s.change('editor',c),(e:any)=>e.status===422);await assert.rejects(db.writerPool.query('SELECT public.poc_file_change($1,$2)',['editor',c]),(e:any)=>e.code==='P0422');
 }
 await change('office',id,'annotation',{versionId:version,annotationId:randomUUID(),page:1,text:'Ganze Seite',geometry:{x:0,y:0,width:100,height:100,color:'#ffff00'}});assert.equal((await s.details('editor','office',id)).annotations.length,1);
});


test('AP19 additive annotation validation upgrade preserves historical geometry and is repeatable',async t=>{
 const {db,s,change}=await setup(t),id=randomUUID(),version=randomUUID();await change('office',id,'save',{value:{...blankFile(),name:'Altmarkierung'}});await s.receive('editor','office',id,version,'t.txt',4,null,Readable.from([Buffer.from('Text')]));
 const current=await readFile(new URL('../packages/persistence/file-validate.sql',import.meta.url),'utf8'),old=current.split('\n').filter(line=>!line.includes('Geometry outside page')&&!line.startsWith('COMMENT ON FUNCTION')).join('\n');await db.pool.query(old);await db.pool.query("COMMENT ON FUNCTION public.poc_file_validate(jsonb) IS NULL");
 const c={scope:'office',id,action:'annotation',mutationId:randomUUID(),expectedRevision:(await s.read('editor','office')).revision,versionId:version,annotationId:randomUUID(),page:1,text:'Historischer Wert',geometry:{x:95,y:0,width:10,height:5,color:'#ffff00'}};
 await db.writerPool.query('SELECT public.poc_file_change($1,$2)',['editor',c]);const before=(await db.pool.query('SELECT * FROM poc_file_annotations')).rows;
 assert.deepEqual(await installCarePermissions(db.pool,'poc_writer'),{installed:true});assert.deepEqual(await installCarePermissions(db.pool,'poc_writer'),{installed:false});assert.deepEqual((await db.pool.query('SELECT * FROM poc_file_annotations')).rows,before);
 await assert.rejects(db.writerPool.query('SELECT public.poc_file_change($1,$2)',['editor',{...c,mutationId:randomUUID(),expectedRevision:(await s.read('editor','office')).revision}]),(e:any)=>e.code==='P0422');
});

for(const upgrade of [false,true])test('AP19 file-to-chat accepts native AP09 versions without a catalogue upload and rejects revoked or foreign sources '+(upgrade?'after R70 upgrade':'on fresh installation'),async t=>{
 const {db,s}=await setup(t);
 const store=await documentFiles(db.artifactDirectory),docs=documents(postgresDocuments(db.writerPool),store);
 const comm=await communicationRuntime(db.writerPool,store),threadId=randomUUID(),id=randomUUID();
 const upload=async(cid:string,documentId:string,content:string,baseVersionId:string|null=null)=>{
  const key={caseId:cid,documentId,versionId:randomUUID()},bytes=Buffer.from(content);
  await docs.reserve('editor',key,{schemaVersion:1,filename:'AP09.txt',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),baseVersionId});
  await docs.upload('editor',key,Readable.from([bytes]));
  assert.equal((await docs.finalize('editor',key)).status,'committed');
  return key.versionId;
 };
 const content='Original aus AP09 Ä',versionId=await upload(caseId,id,content);
 const other=await upload(otherCaseId,id,content),wrongDocument=await upload(caseId,randomUUID(),content);
 const newest=await upload(caseId,id,'Neue Fassung',versionId);
 assert.equal((await s.entry('editor',caseId,id)).head,newest);
 const thread=await comm.change('editor',{id:threadId,action:'save',expectedRevision:1,mutationId:randomUUID(),
  value:{kind:'thread',caseId,visibility:'office',title:'AP09-Fallchat',data:{mode:'case',participants:[]}}});
 const c={scope:caseId,id,versionId,threadId,mutationId:randomUUID(),communicationRevision:thread.revision,
  expectedRevision:(await s.read('editor',caseId)).revision,communicationMutationId:randomUUID(),attachmentId:randomUUID()};
 const send=()=>fileToChat(s,comm,'editor',c);
 const state=async()=> (await db.pool.query(`SELECT (SELECT revision FROM poc_file_state) files,
  (SELECT revision FROM poc_comm_state) communication,(SELECT count(*)::int FROM poc_comm_attachments) attachments,
  (SELECT count(*)::int FROM poc_file_history) history,(SELECT count(*)::int FROM poc_file_receipts) receipts,
  (SELECT count(*)::int FROM poc_comm_receipts) chat_receipts,(SELECT count(*)::int FROM poc_file_uploads) uploads,
  (SELECT count(*)::int FROM poc_file_items) items`)).rows[0];
 const before=await state();
 assert.equal(before.uploads,0);assert.equal(before.items,0);
 const signature='public.poc_file_change(text,jsonb)';
 const definition=async()=>(await db.pool.query(`SELECT pg_get_functiondef(oid) AS ddl,prosrc,proacl,proowner,prosecdef,
  obj_description(oid,'pg_proc') AS version FROM pg_proc WHERE oid=$1::regprocedure`,[signature])).rows[0];
 const fresh=await definition();
 assert.equal(fresh.version,'file-chat-source-v1');
 if(upgrade){
  // Recreate the exact R70 routine in the disposable cluster, including its
  // unversioned state. Verify its entire body before invoking upgrade-rights.
  const legacy=fresh.ddl.replace(/  -- The AP09 catalogue projection[\s\S]+?(?=  result=jsonb_build_object\('threadId')/,
   `  IF old.deleted OR NOT EXISTS(SELECT 1 FROM public.poc_comm_attachments a JOIN public.poc_comm_receipts r ON r.actor=who AND r.mutation_id=(c->>'communicationMutationId')::uuid AND r.receipt->>'id'=a.parent_id::text JOIN public.poc_comm_items i ON i.id=a.parent_id WHERE a.id=(c->>'attachmentId')::uuid AND a.parent_id=(c->>'threadId')::uuid AND NOT i.deleted AND i.value->>'kind'='thread' AND (s='office' OR i.value->>'caseId'=s) AND a.sha256=(SELECT spec->>'sha256' FROM public.poc_file_uploads WHERE scope=s AND id=rid AND version_id=(c->>'versionId')::uuid AND state='available')) THEN RAISE EXCEPTION 'Chat source mismatch' USING ERRCODE='P0422';END IF;\n`);
  await db.pool.query(legacy);
  await db.pool.query('COMMENT ON FUNCTION public.poc_file_change(text,jsonb) IS NULL');
  const previous=await definition();
  assert.equal(createHash('sha256').update(previous.prosrc.replaceAll('\r\n','\n')).digest('hex'),
   '27821f289401052eccd6210947c616517a76c71a35fc66b54ec194e026b9ee11');
  await assert.rejects(send(),{status:422});
  assert.deepEqual(await state(),before);
  assert.deepEqual(await installCarePermissions(db.pool,'poc_writer'),{installed:true});
  assert.deepEqual(await definition(),fresh);
  assert.deepEqual(await state(),before);
 }
 assert.deepEqual(await installCarePermissions(db.pool,'poc_writer'),{installed:false});
 assert.deepEqual(await definition(),fresh);
 for(const wrong of [other,wrongDocument])await assert.rejects(fileToChat(s,comm,'editor',{...c,versionId:wrong}),{status:404});
 const revoked=await communicationRuntime(db.writerPool,await documentFiles(db.artifactDirectory,{
  async checkpoint(point){if(point==='file-synced')await db.pool.query("UPDATE poc_access SET can_write=false WHERE case_id=$1 AND actor='editor'",[caseId]);}
 }));
 await assert.rejects(fileToChat(s,revoked,'editor',c),{status:404});
 assert.deepEqual(await state(),before);
 await db.pool.query("UPDATE poc_access SET can_write=true WHERE case_id=$1 AND actor='editor'",[caseId]);
 const receipt=await send();
 assert.deepEqual(receipt.result,{threadId,attachmentId:c.attachmentId,versionId});
 assert.deepEqual(await send(),receipt);
 const {communicationRevision,...link}=c;
 const direct={...link,action:'chatLink'};
 assert.deepEqual(await s.change('editor',direct),receipt);
 const after=await state();
 assert.equal(after.uploads,0);assert.equal(after.items,0);
 for(const key of ['files','communication','attachments','history','receipts','chat_receipts'])assert.equal(after[key],before[key]+1,key);
 const download=await comm.download('editor',threadId,c.attachmentId),chunks:Buffer[]=[];
 for await(const chunk of download.stream)chunks.push(Buffer.from(chunk));
 assert.equal(Buffer.concat(chunks).toString(),content);
 assert.equal((await s.details('editor',caseId,id)).history[0].after_value.versionId,versionId);
 assert.equal((await s.entry('editor',caseId,id)).head,newest);
 for(const wrong of [other,wrongDocument,newest]){
  const mismatched={...direct,mutationId:randomUUID(),expectedRevision:after.files,versionId:wrong};
  await assert.rejects(s.change('editor',mismatched),{status:422});
  await assert.rejects(db.writerPool.query('SELECT public.poc_file_change($1,$2)',['editor',mismatched]),{code:'P0422'});
 }
 await db.pool.query("DELETE FROM poc_access WHERE case_id=$1 AND actor='editor'",[caseId]);
 await assert.rejects(send(),{status:404});
 await assert.rejects(s.change('editor',direct),{status:403});
 assert.deepEqual(await state(),after);
});
