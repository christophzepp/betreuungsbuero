import {annualHistoryBackup} from './helpers/annual-history-backup.ts';
import {schedulingHistoryBackup} from './helpers/scheduling-history-backup.ts';
import {officeRegisterBackup} from './helpers/office-register-backup.ts';
import {preferenceFixture} from '../tools/test-lab/preference-fixture.ts';import {preparePreferences,applyPreferences} from '@betreuungsbuero/persistence/file-preference-import';
import {scheduling} from '@betreuungsbuero/application/scheduling';import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {filesRuntime} from '../ops/files-runtime.ts';
import {workerRuntime} from '../ops/worker-runtime.ts';
import {blankFile} from '@betreuungsbuero/contracts/files';
import {Readable} from 'node:stream';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,realpath,symlink,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,win32} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import {drainingPool} from '../tools/test-lab/draining-pool.ts';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {postgresDocuments} from '@betreuungsbuero/persistence/postgres-documents';
import {documents} from '@betreuungsbuero/application/documents';
import {pdfRuntime,pdfTemplateJob} from '../ops/pdf-runtime.ts';
import {jobWorker} from '@betreuungsbuero/application/jobs';
import {jobQueue} from '@betreuungsbuero/persistence/jobs';
import {pdfExportStore,fileAnnotationStore} from '@betreuungsbuero/pdf/export-store';
import {pdfRequestFixture} from './helpers/pdf-fixture.ts';
import {backup,beginBackupView} from '../ops/backup/snapshot.ts';
import {restore,verifyBackup} from '../ops/restore/restore.ts';
import {assertRestoreReleased} from '../ops/restore/gate.ts';
import {digest,safePath,authenticate,pathsOverlap} from '../ops/backup/files.ts';
import {secretCipher} from '@betreuungsbuero/persistence/identity-crypto';
import {sealBackup,unsealBackup} from '../ops/backup/sealed.ts';
import {sealRecoveryKey,openRecoveryKey} from '../ops/backup/key-recovery.ts';

test('AP28 backup releases writers before fingerprinting and keeps the original read-only view for pg_dump',async t=>{
 const db=await fixture();t.after(()=>db.close());
 const barrier=await db.pool.connect(),reader=await db.pool.connect(),other=await db.pool.connect();
 try{
  await other.query('CREATE TABLE backup_probe (n integer)');
  await other.query('INSERT INTO backup_probe VALUES(1)');
  const id=await beginBackupView(barrier,reader);
  assert.match(id,/^[0-9a-f]+-[0-9a-f]+-[0-9]+$/i);
  await other.query("SET lock_timeout='150ms'");
  await assert.rejects(other.query('INSERT INTO backup_probe VALUES(2)'),{code:'55P03'});
  await barrier.query('COMMIT');
  await other.query('INSERT INTO backup_probe VALUES(3)');
  assert.deepEqual((await other.query('SELECT n FROM backup_probe ORDER BY n')).rows,[{n:1},{n:3}]);
  await assert.rejects(other.query('TRUNCATE backup_probe'),{code:'55P03'});
  await other.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await other.query("SET TRANSACTION SNAPSHOT '"+id+"'");
  for(const client of [reader,other]){
   assert.deepEqual((await client.query('SELECT n FROM backup_probe')).rows,[{n:1}]);
   assert.equal((await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only,'on');
  }
  await other.query('COMMIT');await reader.query('COMMIT');
  await other.query('TRUNCATE backup_probe');
 }finally{other.release(true);reader.release(true);barrier.release(true);}
});

test('AP02/AP09: coherent PostgreSQL, rights, documents and frozen PDF restore with corruption and isolation checks',{timeout:180000},async t=>{
 const db=await fixture();const targets:ReturnType<typeof drainingPool>[]=[];t.after(async()=>{for(const target of targets)await target.close();await db.close();});const root=await realpath(await mkdtemp(join(tmpdir(),'sf-backup-proof-')));t.after(()=>rm(root,{recursive:true,force:true}));
 const docs=join(root,'documents'),artifacts=join(root,'artifacts');await mkdir(docs);await mkdir(artifacts);
 const key=randomBytes(32),id={caseId,documentId:randomUUID(),versionId:randomUUID()},bytes=Buffer.from('Synthetische unveränderliche Dokumentversion'),spec={schemaVersion:1 as const,filename:'beleg.txt',bytes:bytes.length,sha256:digest(bytes),baseVersionId:null};
 const service=documents(postgresDocuments(db.writerPool),await documentFiles(docs));await service.reserve('editor',id,spec);await service.upload('editor',id,(async function*(){yield bytes;})());const receipt=await service.finalize('editor',id);
 const request=pdfRequestFixture(),pdf=pdfRuntime(db.writerPool,artifacts);await pdf.create('editor',request);const worker=jobWorker(jobQueue(db.jobPool),{pdf:pdfTemplateJob(db.jobPool,artifacts)});for(let i=0;i<5&&(await pdf.read('reader',caseId,request.exportId)).status==='pending';i++)await worker.once();assert.equal((await pdf.read('reader',caseId,request.exportId)).status,'ready');
 // A colliding identifier in the two PDF areas must retain two independent immutable artifacts.
 await db.pool.query("INSERT INTO poc_file_grants VALUES('editor',true,true),('reader',true,false)");const files=await filesRuntime(db.writerPool,docs,artifacts),fileId=randomUUID(),versionId=randomUUID(),sourcePdf=await pdf.download('reader',caseId,request.exportId);
 await files.change('editor',{scope:'office',id:fileId,action:'save',mutationId:randomUUID(),expectedRevision:1,value:{...blankFile(),name:'Anmerkungsquelle'}});await files.receive('editor','office',fileId,versionId,'original.pdf',sourcePdf.length,null,Readable.from([sourcePdf]));
 const pageCountCommand={scope:'office',id:fileId,versionId,mutationId:randomUUID(),expectedRevision:(await files.read('editor','office')).revision},pageCountReceipt=await files.pageCount('editor',pageCountCommand);assert.ok(Number((pageCountReceipt.result as any).pages)>0);
 await files.change('editor',{scope:'office',id:fileId,action:'annotation',expectedRevision:(await files.read('editor','office')).revision,mutationId:randomUUID(),versionId,annotationId:randomUUID(),page:1,text:'Gesicherter Kommentar',geometry:{x:10,y:10,width:20,height:10,color:'#ff0000'}});
 await files.annotationExports!.create('editor',{scope:'office',fileId,versionId,exportId:request.exportId,expectedRevision:(await files.read('editor','office')).revision});const allJobs=await workerRuntime(db.jobPool,{artifacts,folders:join(root,'folders'),concurrency:1});for(let n=0;n<10&&(await files.annotationExports!.read('reader','office',fileId,request.exportId)).status==='pending';n++)await allJobs.once();assert.equal((await files.annotationExports!.read('reader','office',fileId,request.exportId)).status,'ready');assert.deepEqual(await pdf.download('reader',caseId,request.exportId),sourcePdf);
 const preferenceSource=await preferenceFixture(db.pool,{id:fileId,owner:'editor',value:(await files.entry('editor','office',fileId)).value},'reader'),preferencePreview=await preparePreferences(db.pool,preferenceSource.sourceImport,preferenceSource.policy);await applyPreferences(db.pool,preferencePreview,preferencePreview.identity);
 const personal={scope:'office',action:'favorite',id:fileId,favorite:true,mutationId:randomUUID(),expectedRevision:4};const personalReceipt=await files.explorerChange('reader',personal);
 const folderId=randomUUID();await files.change('editor',{scope:'office',id:folderId,action:'save',expectedRevision:(await files.read('editor','office')).revision,mutationId:randomUUID(),value:{...blankFile('folder'),name:'Gesicherte Baumansicht'}});const treeCommand={scope:'office',action:'expand',id:folderId,expanded:true,expectedRevision:5,mutationId:randomUUID()},treeReceipt=await files.treeChange('reader',treeCommand);const allTree={scope:'office',action:'expandAll',expectedRevision:6,mutationId:randomUUID()},allTreeReceipt=await files.treeChange('reader',allTree),closedTree={scope:'office',action:'expand',id:folderId,expanded:false,expectedRevision:7,mutationId:randomUUID()},closedTreeReceipt=await files.treeChange('reader',closedTree);
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true)");const schedule=scheduling(postgresScheduling(db.writerPool)),sourceId=randomUUID(),scheduleId=randomUUID(),scheduleValue={...blankSchedule('','2026-10-09'),kind:'task' as const,title:'Gesicherter Vergleich'};await schedule.change('editor',{action:'source',id:sourceId,mutationId:randomUUID(),expectedRevision:1,source:{id:sourceId,provider:'openproject',account:'synthetic',remote:'7',kind:'task',name:'Sicherung',enabled:true,writable:true,visibility:'public'}});await schedule.change('editor',{action:'save',id:scheduleId,sourceId,value:scheduleValue,mutationId:randomUUID(),expectedRevision:2});const reviewId=randomUUID(),preview=(await db.writerPool.query('SELECT public.poc_schedule_review_store($1,$2,$3,$4,$5) value',['editor',scheduleId,3,reviewId,{remoteId:'81',etag:'op:1',value:{...scheduleValue,title:'Geprüfter gesicherter Anbieter'}}])).rows[0].value,decision={reviewId,expectedRevision:3,mutationId:randomUUID(),choice:'remote'};const decisionReceipt=await schedule.providerReviewChoose('editor',decision);
 const checkSchedulingHistory=await schedulingHistoryBackup(db.pool,db.writerPool);
 const checkOfficeRegisters=await officeRegisterBackup(db.pool,db.writerPool,sourcePdf);
 const checkAnnualHistory=await annualHistoryBackup(db.pool,db.writerPool,db.jobPool,artifacts,caseId);
 const secret=secretCipher(key,'test-installation').seal('test/provider','synthetic-secret');await db.pool.query('UPDATE poc_cases SET data=data||$2::jsonb WHERE id=$1',[caseId,{backupSecretFixture:secret}]);
 const pgBin=process.env.BACKUP_PG_BIN;if(!pgBin)throw Error('BACKUP_PG_BIN is required: install matching PostgreSQL client tools; this test must not skip.');
 const input={documents:docs,artifacts,runtime:resolve('dist/runtime'),buildManifest:resolve('test-results/build-manifest.json'),database:db.adminOptions,pgBin,destination:join(root,'snapshot'),key};
 const manifest=await backup(input);assert.ok(manifest.tables.length>100);assert.ok(manifest.references.length>=8);assert.ok(manifest.references.some(r=>r.path==='artifacts/file-annotations-v1/exports/'+request.exportId+'/output.pdf'));assert.equal(manifest.configurationIncluded,false);
 assert.equal((await verifyBackup(input.destination,key)).id,manifest.id);
 await assert.rejects(verifyBackup(input.destination,randomBytes(32)),/AUTHENTICATION_FAILED/);
 await assert.rejects(backup(input),/DESTINATION_EXISTS/);
 await assert.rejects(restore({archive:input.destination,destination:join(root,'bad-target'),database:db.adminOptions,pgBin,key}),/DATABASE_NOT_EMPTY/);
 const saved=await readFile(join(input.destination,'documents','objects',id.versionId+'.blob'));await writeFile(join(input.destination,'documents','objects',id.versionId+'.blob'),'damaged');await assert.rejects(verifyBackup(input.destination,key),/FILE_INTEGRITY/);await writeFile(join(input.destination,'documents','objects',id.versionId+'.blob'),saved);
 const targetName='restore_'+randomUUID().replaceAll('-','');await db.pool.query('CREATE DATABASE '+targetName+' TEMPLATE template0');const target={...db.adminOptions,database:targetName};
 const sealed=join(root,'external-encrypted');await sealBackup(input.destination,sealed,key);const recovery=await sealRecoveryKey(key,'Synthetische getrennte Wiederherstellungsphrase');const recoveredKey=await openRecoveryKey(recovery,'Synthetische getrennte Wiederherstellungsphrase');
 const opened=await unsealBackup(sealed,join(root,'opened-external'),recoveredKey);
 const destination=join(root,'restored'),proof=await restore({archive:opened.archive,destination,database:target,pgBin,key:recoveredKey});recoveredKey.fill(0);assert.equal(proof.verified,true);assert.equal(proof.activated,false);await assert.rejects(assertRestoreReleased(join(destination,'documents')),/RESTORE_QUARANTINED/);
 const admin=drainingPool(target),writer=drainingPool({...db.options,database:targetName});targets.push(writer,admin);const targetAdmin=admin.pool,targetWriter=writer.pool;
 await assert.rejects(targetWriter.query('DELETE FROM poc_cases'),(e:any)=>e.code==='42501');assert.equal((await targetAdmin.query('SELECT can_write FROM poc_access WHERE actor=$1 AND case_id=$2',['reader',caseId])).rows[0].can_write,false);
 assert.deepEqual((await targetAdmin.query('SELECT receipt FROM poc_receipts WHERE mutation_id=$1',[id.versionId])).rows[0].receipt,receipt);
 await checkAnnualHistory(targetWriter,join(destination,'artifacts'));await checkOfficeRegisters(targetWriter);await checkSchedulingHistory(targetWriter);
 const restoredSecret=(await targetAdmin.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data.backupSecretFixture;assert.equal(secretCipher(key,'test-installation').open('test/provider',restoredSecret),'synthetic-secret');
 assert.equal((await pdfExportStore(join(destination,'artifacts')).replay(request.exportId,new AbortController().signal)).identical,true);
 assert.equal((await fileAnnotationStore(join(destination,'artifacts')).replay(request.exportId,new AbortController().signal)).identical,true);assert.equal((await targetWriter.query('SELECT public.poc_file_export_read($1,$2,$3,$4) value',['reader','office',fileId,request.exportId])).rows[0].value.snapshot.annotations[0].body,'Gesicherter Kommentar');
 assert.deepEqual((await targetWriter.query('SELECT public.poc_file_explorer_read($1,$2) value',['reader','office'])).rows[0].value.revision,8);assert.equal((await targetWriter.query("SELECT favorite FROM poc_file_explorer_items WHERE actor='reader' AND scope='office' AND id=$1",[fileId])).rows[0].favorite,true);assert.deepEqual((await targetWriter.query('SELECT public.poc_file_explorer_change($1,$2) value',['reader',personal])).rows[0].value,personalReceipt);
 assert.deepEqual((await targetWriter.query('SELECT public.poc_file_page_count($1,$2,$3,$4) value',['editor',pageCountCommand,(pageCountReceipt.result as any).pages,digest(sourcePdf)])).rows[0].value,pageCountReceipt);assert.equal((await targetWriter.query('SELECT pages FROM poc_file_page_counts WHERE scope=$1 AND id=$2 AND version_id=$3',['office',fileId,versionId])).rows[0].pages,(pageCountReceipt.result as any).pages);
 assert.equal((await applyPreferences(targetAdmin,preferencePreview,preferencePreview.identity)).status,'already-imported');assert.deepEqual((await targetAdmin.query('SELECT plan FROM poc_file_imports WHERE identity=$1',[preferenceSource.sourceImport])).rows[0].plan,preferenceSource.source);
 assert.deepEqual((await targetWriter.query('SELECT public.poc_file_tree_read($1,$2) value',['reader','office'])).rows[0].value,{revision:8,expanded:[],allExpanded:true,collapsed:[folderId]});assert.deepEqual((await targetWriter.query('SELECT public.poc_file_tree_change($1,$2) value',['reader',treeCommand])).rows[0].value,treeReceipt);assert.deepEqual((await targetWriter.query('SELECT public.poc_file_tree_change($1,$2) value',['reader',allTree])).rows[0].value,allTreeReceipt);assert.deepEqual((await targetWriter.query('SELECT public.poc_file_tree_change($1,$2) value',['reader',closedTree])).rows[0].value,closedTreeReceipt);
 assert.deepEqual((await targetWriter.query('SELECT public.poc_schedule_review_read($1,$2) value',['editor',reviewId])).rows[0].value,preview);assert.deepEqual(await scheduling(postgresScheduling(targetWriter)).providerReviewChoose('editor',decision),decisionReceipt);assert.equal((await scheduling(postgresScheduling(targetWriter)).entry('editor',scheduleId)).value.title,'Geprüfter gesicherter Anbieter');
 assert.deepEqual(await readFile(join(destination,'documents','objects',id.versionId+'.blob')),bytes);
 await assert.rejects(documentFiles(join(destination,'documents')),/RESTORE_QUARANTINED/);
 await db.pool.query("UPDATE poc_cases SET title='Änderung nach Sicherung' WHERE id=$1",[caseId]);assert.notEqual((await targetAdmin.query('SELECT title FROM poc_cases WHERE id=$1',[caseId])).rows[0].title,'Änderung nach Sicherung');
 await unlink(join(docs,'objects',id.versionId+'.blob'));await assert.rejects(backup({...input,destination:join(root,'incomplete')}));
 await writeFile(join(docs,'objects',id.versionId+'.blob'),bytes);await symlink(join(root,'outside'),join(docs,'objects','escape'));await assert.rejects(backup({...input,destination:join(root,'symlink')}),/SYMLINK/);
 // An authenticated manifest still cannot select a path outside its archive.
 const body=JSON.stringify({...manifest,files:[{path:'../escape',bytes:1,sha256:'0'.repeat(64)}]});await writeFile(join(input.destination,'manifest.json'),body);await writeFile(join(input.destination,'manifest.hmac'),authenticate(body,key)+'\n');await assert.rejects(verifyBackup(input.destination,key),/PATH_INVALID/);
});
test('AP02/AP09: unsafe paths and authentication are rejected before target mutation',async()=>{
 for(const name of ['../x','/x','a/../x','a//b','a\\b','a\0b','a:stream','C:relative'])assert.throws(()=>safePath('/private/tmp',name),/PATH_INVALID/);
 assert.equal(pathsOverlap('/safe/data','/safe/database'),false);assert.equal(pathsOverlap('/safe/data','/safe/data/copy'),true);
 assert.equal(pathsOverlap('C:\\Store','c:\\store\\copy',win32),true);assert.equal(pathsOverlap('C:\\Store','D:\\Store',win32),false);
 assert.throws(()=>authenticate('x',Buffer.alloc(1)),/KEY_INVALID/);
 const remote={host:'unreachable.example.invalid',user:'synthetic',password:'synthetic',database:'synthetic'};
 // The incomplete remaining inputs prove connection policy runs before filesystem access or a database connection.
 await assert.rejects(backup({database:remote} as any),/BACKUP_DB_LOCAL_ONLY/);
 await assert.rejects(restore({database:{...remote,connectionString:'postgresql://example.invalid/synthetic'}} as any),/BACKUP_DB_EXPLICIT_CONNECTION_REQUIRED/);
});
