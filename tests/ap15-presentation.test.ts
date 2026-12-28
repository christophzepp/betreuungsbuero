import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {startServer} from '@betreuungsbuero/server/server';
import {careBasicAreas} from '@betreuungsbuero/http-context/care-presentation';
test('AP15: operator switches only one area; the same native write and legacy resolution stay authorized',{timeout:60000},async t=>{
 const db=await fixture();let areas=['gesundheit'];const app=await startServer(healthNotes(postgresNotes(db.writerPool)),0,undefined,undefined,undefined,{authenticate:r=>r.headers['x-test-actor']==='editor'?{actor:'editor',csrf:'synthetic-token'}:undefined,careBasicAreas:()=>areas},undefined,undefined,undefined,care(postgresCare(db.writerPool)));t.after(async()=>{await app.close();await db.close();});
 const req=(path:string)=>fetch(app.origin+path,{headers:{'x-test-actor':'editor'},redirect:'manual'}),base=`/faelle/${caseId}/betreuung/`;
 let html=await(await req(base+'health')).text();assert.match(html,/data-care-presentation="basic"/);assert.doesNotMatch(html,/<script[^>]*type="module"/);assert.match(html,/Künstliche Ausgangsnotiz/);
 assert.match(await(await req(base+'person')).text(),/data-care-presentation="standard"/);areas=[];assert.match(await(await req(base+'health')).text(),/data-care-presentation="standard"/);
 assert.equal((await req(base+'health?view=unexpected')).status,422);assert.throws(()=>careBasicAreas(['gesundheit','gesundheit']));assert.throws(()=>careBasicAreas(['unknown']));
 const identity='a'.repeat(64);await db.pool.query("INSERT INTO poc_care_imports VALUES($1,$1,$1,'{}',now())",[identity]);await db.pool.query("INSERT INTO poc_legacy_cases VALUES($1,'fall_ä_0001',$2,'{}')",[caseId,identity]);
 const path='/altfall?kennung='+encodeURIComponent('fall_ä_0001'),redirect=await req(path);assert.equal(redirect.status,302);assert.equal(redirect.headers.get('location'),`/faelle/${caseId}/uebersicht`);
 assert.equal((await fetch(app.origin+path,{redirect:'manual'})).status,401);await db.pool.query("DELETE FROM poc_access WHERE actor='editor' AND case_id=$1",[caseId]);assert.equal((await req(path)).status,404);
});
