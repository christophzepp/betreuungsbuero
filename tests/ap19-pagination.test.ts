import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';import {filesRuntime} from '../ops/files-runtime.ts';import {blankFile} from '@betreuungsbuero/contracts/files';
test('AP19 file continuation merges metadata and unprojected originals without omissions, duplicates or foreign/private rows',async t=>{
 const db=await fixture();t.after(()=>db.close());await db.pool.query("INSERT INTO poc_file_grants VALUES('editor',true,true),('reader',true,false)");const s=await filesRuntime(db.writerPool,db.artifactDirectory),ids:string[]=Array.from({length:650},()=>randomUUID()).sort(),parent=randomUUID(),expected:string[]=[];
 await db.pool.query('INSERT INTO poc_file_items VALUES($1,$2,$3,$4,false,1,NULL)',['office',parent,'editor',{...blankFile('folder'),name:'Ordner'}]);
 // Interleave both disjoint catalog sources; some documents already have metadata.
 for(let n=0;n<ids.length;n++){
  const id=ids[n],scope=n%11===0?otherCaseId:caseId,deleted=n%13===0;
  if(n%2===0){const version=randomUUID();await db.pool.query('INSERT INTO poc_documents VALUES($1,$2,$3,1)',[scope,id,version]);await db.pool.query("INSERT INTO poc_document_versions(id,case_id,document_id,actor,spec,fingerprint) VALUES($1,$2,$3,'editor',$4,$5)",[version,scope,id,{filename:'Original '+n},'0'.repeat(64)]);}
  if(n%2||n%10===0)await db.pool.query('INSERT INTO poc_file_items VALUES($1,$2,$3,$4,$5,1,NULL)',[scope,id,'editor',{...blankFile(),name:'Metadaten '+n,description:n%3?'':'Suchtreffer',html:'<b>Nicht in der Liste</b>',archive:{retained:'Originalarchiv'}},deleted]);
  if(scope===caseId&&(!(n%2||n%10===0)||!deleted))expected.push(id);
 }
 const got:string[]=[];let cursor='';do{const page=await s.read('reader',caseId,cursor);assert.ok(page.entries.length<=100);for(const e of page.entries){assert.equal(e.scope,caseId);assert.equal(e.canWrite,false);assert.equal(e.value.html,'');assert.deepEqual(e.value.archive,{});got.push(e.id);}cursor=page.next??'';}while(cursor);assert.deepEqual(got,expected);assert.equal(new Set(got).size,got.length);
 const after=expected[110];assert.deepEqual((await s.read('reader',caseId,after.toUpperCase())).entries.map(e=>e.id),expected.slice(111,211));await assert.rejects(s.read('reader',caseId,'not-a-cursor'),(e:any)=>e.status===422);
 const filtered:string[]=[];cursor='';do{const p=await s.read('reader',caseId,cursor,'','Suchtreffer');filtered.push(...p.entries.map(e=>e.id));cursor=p.next??'';}while(cursor);assert.deepEqual(filtered,expected.filter(id=>{const n=ids.indexOf(id);return (n%2||n%10===0)&&n%3===0;}));
 const before=await s.read('reader',caseId);await db.pool.query("DELETE FROM poc_access WHERE actor='reader'");await assert.rejects(s.read('reader',caseId,before.next!), (e:any)=>e.status===403);
 // A hidden prefix longer than one page must not shorten the authorized page.
 const officeIds=Array.from({length:350},(_,i)=>'00000000-0000-4000-8000-'+(i+1).toString(16).padStart(12,'0'));
 await db.pool.query("INSERT INTO poc_file_items(scope,id,owner,value,revision) SELECT 'office',id,'editor',jsonb_build_object('kind','file','name','Büro '||n,'parentId',$2::text,'description','','tags','[]'::jsonb,'html','','archive','{}'::jsonb,'visibility',CASE WHEN n<=150 THEN 'private' ELSE 'office' END),1 FROM unnest($1::uuid[]) WITH ORDINALITY t(id,n)",[officeIds,parent]);
 const first=await s.read('reader','office','','','',''+parent);assert.deepEqual(first.entries.map(e=>e.id),officeIds.slice(150,250));assert.equal(first.next,officeIds[249]);const next=await s.read('reader','office',first.next!,'','',parent);assert.deepEqual(next.entries.map(e=>e.id),officeIds.slice(250));assert.equal(next.next,null);await assert.rejects(s.read('outsider','office'),(e:any)=>e.status===403);
});
