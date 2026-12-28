import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { link, mkdir, readFile, realpath, symlink, unlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { blankFile } from '@betreuungsbuero/contracts/files';
import { fileToChat } from '@betreuungsbuero/application/file-chat';
import { documents } from '@betreuungsbuero/application/documents';
import { documentMaintenance } from '@betreuungsbuero/application/document-maintenance';
import { documentFiles } from '@betreuungsbuero/persistence/document-files';
import { postgresDocuments } from '@betreuungsbuero/persistence/postgres-documents';
import { caseId, fixture, otherCaseId } from '../tools/test-lab/fixture.ts';
import { communicationRuntime } from '../ops/communication-runtime.ts';
import { filesRuntime } from '../ops/files-runtime.ts';
import { inspectDocuments } from '../ops/backup/document-preview.ts';
import { digest } from '../ops/backup/files.ts';
import { verifyReferences } from '../ops/backup/references.ts';

const body = Buffer.from('Künstlicher Akteninhalt'), name = 'Synthetischer Name.txt';
const spec = {schemaVersion:1 as const, filename:name, bytes:body.length, sha256:digest(body), baseVersionId:null};
const stream = () => Readable.from([body]);
const object = (id: string) => 'objects/'+id+'.blob';
const old = new Date(Date.now()-48*3600000);
async function setup(t: TestContext) {
  const db = await fixture();
  t.after(()=>db.close());
  const root = join(db.artifactDirectory,'documents');
  await mkdir(root,{recursive:true});
  await db.pool.query("INSERT INTO poc_file_grants VALUES('editor',true,true);INSERT INTO poc_comm_grants VALUES('editor',true,true,true)");
  const store = await documentFiles(root), repo = postgresDocuments(db.writerPool);
  const files = await filesRuntime(db.writerPool,root), comm = await communicationRuntime(db.writerPool,store);
  const create = async (scope:string,id:string) => files.change('editor',{scope,id,action:'save',
    expectedRevision:(await files.read('editor',scope)).revision,mutationId:randomUUID(),value:{...blankFile(),name}});
  const inspect = () => inspectDocuments(db.adminOptions,root);
  const backupReferences = async () => {
    const client = await db.pool.connect();
    try { return await verifyReferences(client,{documents:await realpath(root),artifacts:await realpath(db.artifactDirectory)}); }
    finally { client.release(); }
  };
  return {db,root,repo,store,files,comm,create,inspect,backupReferences};
}

test('AP09/AP18/AP19: committed and interrupted chat copies, older versions, both directions and office namespace',async t=>{
  const {db,root,repo,store,files,comm,create,inspect,backupReferences} = await setup(t);
  const id=randomUUID(), versionId=randomUUID(), threadId=randomUUID(), attachmentId=randomUUID();
  await create(caseId,id);
  await files.receive('editor',caseId,id,versionId,name,body.length,null,stream());
  const second=Buffer.from('Neuer Inhalt');
  await files.receive('editor',caseId,id,randomUUID(),name,second.length,versionId,Readable.from([second]));
  const thread=await comm.change('editor',{id:threadId,action:'save',expectedRevision:1,mutationId:randomUUID(),
    value:{kind:'thread',caseId,visibility:'office',title:'Künstlicher Fallchat',data:{mode:'case',participants:[]}}});
  const c={scope:caseId,id,versionId,threadId,mutationId:randomUUID(),communicationRevision:thread.revision,
    expectedRevision:(await files.read('editor',caseId)).revision,communicationMutationId:randomUUID(),attachmentId};
  await db.pool.query(`CREATE FUNCTION refuse_proof() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'synthetic rollback'; END $$;
    CREATE TRIGGER reject_link BEFORE INSERT ON poc_file_outbox FOR EACH ROW EXECUTE FUNCTION refuse_proof()`);
  const transfer=()=>fileToChat(files,comm,'editor',c);
  await assert.rejects(transfer(),/synthetic rollback/);
  const file=join(root,object(attachmentId));
  assert.deepEqual(await readFile(file),body);
  const active=await inspect();
  assert.equal(active.inProgress,1);
  assert.equal(active.unreferenced,0);
  await utimes(file,old,old);
  const aborted=await inspect();
  assert.equal(aborted.unreferenced,1);
  assert.equal(aborted.unreferencedBytes,body.length);
  assert.equal(aborted.suspects[0].key,object(attachmentId));
  assert.equal(aborted.deletionAuthorized,false);
  assert.doesNotMatch(JSON.stringify(aborted),/Akteninhalt|Synthetischer Name|Fallchat|editor/);
  assert.deepEqual(await readFile(file),body);
  await db.pool.query('DROP TRIGGER reject_link ON poc_file_outbox');
  await transfer();
  assert.equal(await repo.knownVersion(attachmentId),true);
  const maintenance=[];
  for await (const item of documentMaintenance(repo,store).reconcile()) {
    if ('key' in item && item.key===object(attachmentId)) maintenance.push(item.result);
  }
  assert.deepEqual(maintenance,['referenced-retained']);
  await comm.change('editor',{id:threadId,action:'copyDocument',caseId,documentId:randomUUID(),versionId:randomUUID(),
    attachmentId,mutationId:randomUUID(),expectedRevision:(await comm.read('editor')).revision});
  const office=randomUUID();
  await create('office',office);
  await files.receive('editor','office',office,attachmentId,name,second.length,null,Readable.from([second]));
  const ok=await inspect();
  assert.deepEqual(ok.references,{caseVersions:3,officeVersions:1,caseUploads:2,attachments:1,staged:0});
  assert.equal(ok.unreferenced,0);
  assert.equal(ok.verified,5);
  assert.equal((await backupReferences()).length,5);
  const head=(await db.pool.query('SELECT head FROM poc_documents WHERE id=$1',[id])).rows[0].head;
  await db.pool.query('UPDATE poc_documents SET head=$1 WHERE id=$2',[versionId,id]);
  await assert.rejects(inspect(),/VERSION_CHAIN_INVALID/);
  await db.pool.query('UPDATE poc_documents SET head=$1 WHERE id=$2',[head,id]);
  await db.pool.query("UPDATE poc_file_history SET after_value=jsonb_set(after_value,'{threadId}',to_jsonb($1::text)) WHERE action='chatLink'",[randomUUID()]);
  await assert.rejects(inspect(),/DOCUMENT_LINK_INVALID/);
  await assert.rejects(backupReferences(),/DOCUMENT_LINK_INVALID/);
});

test('AP09/AP28: reservations, temporary links, blocked uploads and corrupted bytes never become cleanup candidates',async t=>{
  const {db,root,store,repo,files,create,inspect,backupReferences} = await setup(t);
  const doc = documents(repo,store), key={caseId,documentId:randomUUID(),versionId:randomUUID()};
  await doc.reserve('editor',key,spec);
  await store.stage(key.versionId,spec,stream());
  const officeId=randomUUID(), officeVersion=randomUUID();
  await create('office',officeId);
  await files.reserve('editor','office',officeId,officeVersion,spec);
  const partial=randomUUID(), fragment=join(root,'staging',partial+'.blob.'+randomUUID()+'.part');
  await writeFile(fragment,body);
  await link(fragment,join(root,object(partial)));
  await utimes(fragment,old,old);
  await utimes(join(root,object(key.versionId)),old,old);
  const result=await inspect();
  assert.equal(result.references.staged,2);
  assert.equal(result.reservedWithoutBytes,1);
  assert.equal(result.parts,1);
  assert.equal(result.inProgress,1);
  assert.equal(result.verified,1);
  assert.equal(result.unreferenced,0);
  assert.equal((await repo.read('editor',key)).manifest,null);
  assert.deepEqual(await readFile(fragment),body);
  await files.upload('editor','office',officeId,officeVersion,stream());
  await files.finalize('editor','office',officeId,officeVersion);
  assert.equal((await inspect()).verified,2);
  const target=join(root,'office',object(officeVersion));
  await writeFile(target,Buffer.alloc(body.length));
  await assert.rejects(inspect(),/REFERENCE_INTEGRITY/);
  await assert.rejects(backupReferences(),/REFERENCE_INTEGRITY/);
  await unlink(target);
  await assert.rejects(inspect(),/DOCUMENT_MISSING/);
  await db.pool.query("UPDATE poc_file_uploads SET state='blocked' WHERE scope='office'");
  await assert.rejects(inspect(),/BLOCKED_DOCUMENT/);
  await assert.rejects(backupReferences(),/BLOCKED_DOCUMENT/);
});

test('AP09/AP28: owner-only CLI, private configuration, no source path or case data, no symlinks or stale case links',async t=>{
  const {db,root,repo,store,inspect} = await setup(t);
  const doc=documents(repo,store), key={caseId,documentId:randomUUID(),versionId:randomUUID()};
  await doc.reserve('editor',key,spec);
  await doc.upload('editor',key,stream());
  await doc.finalize('editor',key);
  await assert.rejects(inspectDocuments(db.options,root),/OWNER_REQUIRED/);
  await assert.rejects(inspectDocuments({...db.adminOptions,host:'remote.invalid'},root),/DB_LOCAL_ONLY/);
  const path=join(db.artifactDirectory,'private.json');
  const cli=()=>promisify(execFile)(process.execPath,['--import','tsx','ops/backup-main.ts','inspect-documents',path]);
  await writeFile(path,JSON.stringify({documents:root,database:db.adminOptions}),{mode:0o600});
  const {stdout,stderr}=await cli();
  assert.equal(JSON.parse(stdout).verified,1);
  assert.equal(stderr,'');
  for(const secret of [root,caseId,db.adminOptions.password,name,key.versionId]) assert.ok(!stdout.includes(secret));
  const alias=join(root,object(randomUUID()));
  await symlink(join(root,object(key.versionId)),alias);
  await assert.rejects(inspect(),/NOT_REGULAR/);
  await unlink(alias);
  await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{handkasse}',$1::jsonb) WHERE id=$2",
    [JSON.stringify([{receiptVersion:key.versionId}]),otherCaseId]);
  await assert.rejects(inspect(),/CASE_DOCUMENT_LINK_INVALID/);
  await db.pool.query("UPDATE poc_cases SET data=data-'handkasse' WHERE id=$1",[otherCaseId]);
  const scheduleId=randomUUID();
  await db.pool.query("INSERT INTO poc_schedule_items(id,source_id,owner,value,sync_state) VALUES($1,'17171717-0000-4000-8000-000000000001','editor',$2,'local')",
    [scheduleId,{caseId,attachments:[key.versionId]}]);
  assert.equal((await inspect()).verified,1);
  await db.pool.query("UPDATE poc_schedule_items SET exceptions=$1 WHERE id=$2", [{'2026-02-01':{caseId:otherCaseId,attachments:[key.versionId]}},scheduleId]);
  await assert.rejects(inspect(),/CASE_DOCUMENT_LINK_INVALID/);
});
