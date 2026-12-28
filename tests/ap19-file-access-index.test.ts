import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';import {fileAccessInstall} from '../ops/file-access-install.ts';
test('AP19 indexed file scope exactly preserves old access decisions, grants and invalid-scope denial through repeatable upgrade',async t=>{
 const db=await fixture();t.after(()=>db.close());await db.pool.query("INSERT INTO poc_file_grants VALUES('editor',true,true),('reader',true,false),('hidden',false,true)");
 const original=(await readFile(new URL('../packages/persistence/files.sql',import.meta.url),'utf8')).match(/CREATE FUNCTION public\.poc_file_scope[\s\S]+?\$\$;/)![0].replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION');await db.pool.query(original);await db.pool.query("COMMENT ON FUNCTION public.poc_file_scope(text,text,boolean) IS NULL");
 const samples=[caseId,otherCaseId,'office',randomUUID(),'bad-scope','',caseId.replaceAll('-',''),caseId.toUpperCase().replace('1111','AAAA'),null];
 const decisions=async()=>(await db.pool.query("SELECT a,s,w,public.poc_file_scope(a,s,w) allowed FROM unnest($1::text[]) a CROSS JOIN unnest($2::text[]) s CROSS JOIN unnest(ARRAY[true,false]) w ORDER BY a,s,w",[['editor','reader','hidden','outsider'],samples])).rows;
 const before=await decisions(),acl=(await db.pool.query("SELECT proacl,proowner,prosecdef FROM pg_proc WHERE oid='public.poc_file_scope(text,text,boolean)'::regprocedure")).rows;
 const restricted=await db.writerPool.connect();try{await assert.rejects(fileAccessInstall(restricted),(e:any)=>e.code==='42501');}finally{restricted.release();}
 const owner=await db.pool.connect();try{await owner.query('BEGIN');assert.equal(await fileAccessInstall(owner),true);assert.equal(await fileAccessInstall(owner),false);await owner.query('COMMIT');}finally{owner.release();}
 assert.deepEqual(await decisions(),before);assert.deepEqual((await db.pool.query("SELECT proacl,proowner,prosecdef FROM pg_proc WHERE oid='public.poc_file_scope(text,text,boolean)'::regprocedure")).rows,acl);
 await db.restart();assert.deepEqual(await decisions(),before);await db.pool.query("DELETE FROM poc_access WHERE actor='editor' AND case_id=$1",[caseId]);assert.equal((await db.writerPool.query('SELECT public.poc_file_scope($1,$2,false) allowed',['editor',caseId])).rows[0].allowed,false);assert.equal((await db.writerPool.query("SELECT public.poc_file_scope('editor','office',true) allowed")).rows[0].allowed,true);

 // Current scope procedure, but an older installation without the folder index.
 const revoked=await decisions();
 const upgrade=await db.pool.connect();
 try{
  await upgrade.query('BEGIN');
  await upgrade.query('DROP INDEX public.poc_file_items_parent_page');
  assert.equal(await fileAccessInstall(upgrade),true);
  assert.equal(await fileAccessInstall(upgrade),false);
  await upgrade.query('DROP INDEX public.poc_file_items_parent_page');
  await upgrade.query('CREATE INDEX poc_file_items_parent_page ON public.poc_file_items (scope)');
  await assert.rejects(fileAccessInstall(upgrade),/FILE_PARENT_PAGE_INDEX_MISMATCH/);
 }finally{await upgrade.query('ROLLBACK');upgrade.release();}
 assert.deepEqual(await decisions(),revoked);
});
