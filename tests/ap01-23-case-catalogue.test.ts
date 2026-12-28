import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from '../tools/test-lab/fixture.ts';
import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
import {caseQuery} from '@betreuungsbuero/contracts/cases';
test('AP01–23 case sorting stays bounded, actor/query-bound and excludes foreign rows',async t=>{
 const db=await fixture();t.after(()=>db.close());const s=cases(postgresCases(db.writerPool)),names=['Zebra','Öl','Ärger','Apfel','Apfel','Öl'],ids=[];
 for(const title of names){const caseId=randomUUID();await s.create('editor',{caseId,mutationId:randomUUID(),fields:{title:'Rest '+title,fileNumber:'CATALOGUE'}});ids.push(caseId);}
 let cursor='',seen:string[]=[],titles:string[]=[];do{const p=await s.list('editor',caseQuery(new URLSearchParams({q:'CATALOGUE',sort:'name',limit:'2',cursor})));assert.equal(p.total,6);assert.ok(p.items.length<=2);seen.push(...p.items.map(r=>r.caseId));titles.push(...p.items.map(r=>r.title));cursor=p.next??'';if(cursor)await assert.rejects(s.list('editor',caseQuery(new URLSearchParams({q:'CATALOGUE',sort:'updated',cursor}))));}while(cursor);
 assert.equal(new Set(seen).size,6);assert.deepEqual(titles,['Rest Apfel','Rest Apfel','Rest Ärger','Rest Öl','Rest Öl','Rest Zebra']);
 assert.equal((await s.list('reader',caseQuery(new URLSearchParams({q:'CATALOGUE',sort:'name'})))).total,0);
 const first=await s.read('editor',ids[0]);await s.change('editor',{caseId:first.caseId,expectedRevision:first.revision,mutationId:randomUUID(),fields:{title:first.title,fileNumber:first.fileNumber},archived:true});
 for(const sort of ['updated','archived']){const p=await s.list('editor',caseQuery(new URLSearchParams({q:'CATALOGUE',sort,state:'all',limit:'1'})));assert.equal(p.items[0].caseId,first.caseId);assert.ok(p.next);const next=await s.list('editor',caseQuery(new URLSearchParams({q:'CATALOGUE',sort,state:'all',cursor:p.next!})));assert.equal(next.items.length,5);assert.ok(!next.items.some(r=>r.caseId===first.caseId));}
 for(const query of ['sort=other','sort=name&sort=id','cursor='+'x'.repeat(6001)])assert.throws(()=>caseQuery(new URLSearchParams(query)));
});
