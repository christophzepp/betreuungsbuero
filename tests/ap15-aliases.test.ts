import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
test('AP15: separated phone parts, address aliases and mark displays preserve manual and differing historical values',{timeout:60000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool));
 await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[{healthInfo:{notes:''},person:{street:'Altstraße',streetOnly:'Altstraße',houseNumber:'1',house:'1',postalCode:'12345',postal:'54321',city:'Testort',landlineArea:'0123',landlineNumber:'456',landline:'0123 456',phone:'0123 456',mobile:'Eigene Nummer',extra:{preserve:true}},health:{marks:['G'],marksText:'G'}},caseId]);
 const change=async(section:string,changes:Record<string,unknown>)=>service.change('editor',{caseId,section,entry:'',action:'change',changes,expectedRevision:(await service.read('editor',caseId,section)).revision,mutationId:randomUUID()});
 await change('person',{streetOnly:'Neustraße',postalCode:'99999',landlineNumber:'789',mobileArea:'0456',mobileNumber:'777'});
 let data=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;assert.equal(data.person.street,'Neustraße');assert.equal(data.person.postal,'54321');assert.equal(data.person.landline,'0123 789');assert.equal(data.person.phone,'0123 789');assert.equal(data.person.mobile,'Eigene Nummer');assert.deepEqual(data.person.extra,{preserve:true});
 await change('person-legacy',{street:''});await change('person',{streetOnly:'Dritte Straße'});data=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;assert.equal(data.person.street,'');
 await change('health-master',{marks:['G','B']});assert.equal((await service.read('editor',caseId,'health-master')).record!.values.marksText,'G, B');
 await change('health-master',{marksText:''});await change('health-master',{marks:['H']});assert.equal((await service.read('editor',caseId,'health-master')).record!.values.marksText,'');
});
