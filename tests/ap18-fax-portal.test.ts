import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {fixture} from '../tools/test-lab/fixture.ts';
import {communication} from '@betreuungsbuero/application/communication';
import {postgresCommunication} from '@betreuungsbuero/persistence/communication';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {faxPortalUrl} from '@betreuungsbuero/contracts/communication-account';
import {contactActions} from '../apps/web/communication-contact-actions.ts';
test('AP18 fax portal rejects active URLs and credentials while private portal settings remain scoped and editable',async t=>{
 for(const url of ['javascript:alert(1)','data:text/html,test','https://user:secret@example.invalid/new','https://example.invalid\\evil','https://example.invalid/\nnew'])assert.throws(()=>faxPortalUrl(url));assert.equal(faxPortalUrl('https://fax.example.invalid/new'),'https://fax.example.invalid/new');
 const db=await fixture();t.after(()=>db.close());await db.pool.query("INSERT INTO poc_comm_grants VALUES('editor',true,true,true),('reader',true,false,false)");await mkdir(db.artifactDirectory,{recursive:true});const s=communication(postgresCommunication(db.writerPool),await documentFiles(db.artifactDirectory)),run=async(id:string,value:any)=>s.change('editor',{id,value,action:'save',mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision}),id=randomUUID(),contact=randomUUID(),account={kind:'account',caseId:'',visibility:'private',title:'Privates Faxportal',data:{address:'office@example.invalid',channel:'fax',connector:'portal',enabled:true,faxPortalUrl:'https://fax.example.invalid/new'}};
 await run(id,account);await run(contact,{kind:'contact',caseId:'',visibility:'office',title:'Kontakt',data:{fax:'0123/45',people:[{id:'p',name:'Abteilung',fax:'0123/46',contactWays:[{id:'w',type:'fax',label:'Vertretung',value:'0123/47'}]}]}});const ctx=(actor:string)=>({actor,communication:s} as any),entry=await s.entry('editor',contact);const own=await contactActions(ctx('editor'),entry),other=await contactActions(ctx('reader'),entry);assert.match(own,/0123\/47/);assert.match(own,/noopener noreferrer/);assert.match(own,/https:\/\/fax.example.invalid\/new/);assert.doesNotMatch(other,/fax.example.invalid/);assert.match(other,/0123\/45/);
 await run(id,{...account,data:{...account.data,faxPortalUrl:'https://fax.example.invalid/compose'}});assert.equal((await s.entry('editor',id)).value.data.faxPortalUrl,'https://fax.example.invalid/compose');await assert.rejects(db.writerPool.query('SELECT poc_comm_change($1,$2)', ['editor',{id,action:'save',value:{...account,data:{...account.data,faxPortalUrl:'javascript:evil'}},mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision}]));
});
