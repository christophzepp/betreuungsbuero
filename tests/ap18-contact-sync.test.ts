import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {fixture} from '../tools/test-lab/fixture.ts';
import {communication} from '@betreuungsbuero/application/communication';
import {communicationCarddav} from '@betreuungsbuero/application/communication-carddav';
import {postgresCommunication} from '@betreuungsbuero/persistence/communication';
import {postgresCommunicationCarddav} from '@betreuungsbuero/persistence/communication-carddav';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {exportContactVcard,importContactVcard} from '@betreuungsbuero/contracts/communication-vcard';
import {contactSync} from '../packages/application/communication-contact-sync.ts';
const value={kind:'contact' as const,caseId:'',visibility:'private' as const,title:'Kontakt',data:{firstName:'Anna',lastName:'Muster',title:'Dr.',email:'a@example.invalid',phone:'123',note:'Notiz'}};
test('AP18 contact three-way comparison merges independent fields, preserves unknown vCard properties and reports actual conflicts',()=>{
 const base=exportContactVcard(value),local={...value,data:{...value.data,email:'local@example.invalid'}},remote={href:'/book/a',etag:'"v2"',vcard:exportContactVcard({...value,data:{...value.data,phone:'456',title:'Prof.'}}).replace('END:VCARD','X-OTHER:keep\r\nEND:VCARD')},plan=contactSync(local,base,remote);assert.deepEqual(plan.conflicts,[]);assert.equal(plan.value.data.email,'local@example.invalid');assert.equal(plan.value.data.phone,'456');assert.equal(plan.value.data.title,'Prof.');assert.equal(plan.value.title,'Kontakt');assert.match(plan.writeVcard,/X-OTHER:keep/);
 const conflict=contactSync(local,base,{...remote,vcard:exportContactVcard({...value,data:{...value.data,email:'remote@example.invalid'}})});assert.deepEqual(conflict.conflicts,['email']);
});
test('AP18 automatic contact sync needs opt-in, merges atomically, stops on conflict and never repeats uncertain provider writes',async t=>{
 const db=await fixture();t.after(()=>db.close());await db.pool.query("INSERT INTO poc_comm_grants VALUES('editor',true,true,true)");await mkdir(db.artifactDirectory,{recursive:true});const repo=postgresCommunication(db.writerPool),source=randomUUID(),id=randomUUID();let writes=0,reads=0,lose=false,remote={href:'/book/a',etag:'"v1"',vcard:exportContactVcard(value)};
 const provider={list:async()=>[],read:async()=>{reads++;return {...remote};},write:async(_s:any,r:typeof remote)=>{writes++;remote={...r,etag:'"write'+writes+'"'};if(lose)throw Error('lost');return {etag:remote.etag,conflict:false};}},s=communication(repo,await documentFiles(db.artifactDirectory),undefined,undefined,communicationCarddav(repo,postgresCommunicationCarddav(db.writerPool),provider)),run=async(action:string,key:string,extra={})=>s.change('editor',{action,id:key,mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision,...extra});
 await run('save',source,{value:{kind:'addressbook',caseId:'',visibility:'private',title:'Buch',data:{connector:'test',enabled:true}}});await run('cardPull',id,{sourceId:source,href:remote.href,etag:remote.etag,value});assert.equal((await s.runContacts()).contacts,0);await run('cardWatch',id,{sourceId:source,enabled:true});
 await run('save',id,{value:{...value,data:{...value.data,email:'local@example.invalid'}}});remote={...remote,etag:'"v2"',vcard:exportContactVcard({...value,data:{...value.data,phone:'456'}})};assert.equal((await s.runContacts()).contacts,1);assert.equal(writes,1);const current=(await s.entry('editor',id)).value;assert.equal(current.data.phone,'456');assert.equal(importContactVcard(remote.vcard).data.email,'local@example.invalid');assert.equal((await s.cardBinding('editor',id))?.state,'confirmed');
 await run('save',id,{value:{...current,data:{...current.data,note:'Lokal'}}});remote={...remote,etag:'"v3"',vcard:exportContactVcard({...current,data:{...current.data,note:'Extern'}})};await run('cardSync',id,{sourceId:source});assert.equal(writes,1);assert.equal((await s.entry('editor',id)).value.data.note,'Lokal');assert.equal((await s.cardBindings('editor',id))[0].conflicts[0],'note');assert.equal((await s.runContacts()).contacts,0);
 await run('cardPull',id,{sourceId:source,href:remote.href,etag:remote.etag,value:{...current,data:{...current.data,note:'Extern'}}});await run('save',id,{value:{...current,data:{...current.data,note:'Gemeinsam'}}});lose=true;const c={action:'cardSync',id,sourceId:source,mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision};await s.change('editor',c);const before=reads;await s.change('editor',c);assert.equal(reads,before);assert.equal(writes,2);assert.equal((await s.cardBinding('editor',id))?.state,'unknown');assert.equal((await s.runContacts()).contacts,0);await run('cardCheck',id,{sourceId:source});assert.equal((await s.cardBinding('editor',id))?.state,'confirmed');
 await run('cardWatch',id,{sourceId:source,enabled:false});assert.equal((await s.runContacts()).contacts,0);assert.equal(writes,2);
});
