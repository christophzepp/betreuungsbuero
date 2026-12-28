import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initialCaseDraft,parseCaseDraft,caseDraftOperations as op,type CaseDraft} from '@betreuungsbuero/offline/case-draft';
import {DraftRecovery} from '@betreuungsbuero/offline/draft-recovery';
const target={kind:'case' as const,caseId:randomUUID(),create:true},blank={title:'',fileNumber:'',archived:false};
const receipt=(w:CaseDraft)=>({status:'committed' as const,caseId:w.target.caseId,mutationId:w.pending!.id,revision:w.pending!.revision+1,committedAt:new Date().toISOString()});
test('AP01–23 case drafts preserve incomplete text; a lost creation uses one immutable command and keeps later typing',()=>{
 let w=initialCaseDraft(target,0,blank);assert.equal(op.unsettled(w),false);assert.throws(()=>op.freeze(w));
 w=op.edit(w,{...blank,title:'Fallanlage'});w=op.freeze(w);const pending=structuredClone(w.pending);
 w=op.edit(w,{...w.values,title:'Spätere Eingabe'});assert.deepEqual(op.freeze(w).pending,pending);assert.throws(()=>op.accept(w,{...receipt(w),caseId:randomUUID()}));
 w=op.accept(w,receipt(w));assert.equal(w.revision,1);assert.equal(w.base.title,'Fallanlage');assert.equal(w.values.title,'Spätere Eingabe');assert.equal(w.target.create,true);
 w=op.freeze(w);assert.equal(w.pending?.revision,1);assert.notEqual(w.pending?.id,pending?.id);w=op.accept(w,receipt(w));assert.equal(w.revision,2);assert.equal(op.unsettled(w),false);
});
test('AP01–23 case draft conflicts merge only locally changed fields and never rebind case creation',()=>{
 const initial=initialCaseDraft({...target,create:false},2,{title:'Basis',fileNumber:'Alt',archived:false});
 let w=op.freeze(op.edit(initial,{...initial.values,title:'Eigene Änderung'}));const pending=w.pending;
 w=op.rebase(w,{revision:3,values:{title:'Fremde Änderung',fileNumber:'Neues Aktenzeichen',archived:true}});
 assert.deepEqual(w.values,{title:'Eigene Änderung',fileNumber:'Neues Aktenzeichen',archived:true});assert.deepEqual(w.history,[pending]);assert.equal(w.pending,null);
 const creation=op.freeze(initialCaseDraft(target,0,blank,{...blank,title:'Kollision'}));assert.throws(()=>op.rebase(creation,{revision:1,values:w.values}));
 assert.throws(()=>parseCaseDraft({...creation,pending:{...creation.pending,values:{...blank,title:''}}}));
});
test('AP01–23 case metadata survives encrypted rescue with binding to user, office and original new-case ID',async()=>{
 const session={actor:'editor',installationId:randomUUID(),csrf:'csrf',draftRecoveryAllowed:true},origin='https://office.invalid',passphrase='Synthetische sichere Passphrase!';
 const work=initialCaseDraft(target,0,blank,{...blank,title:'Noch ungespeicherte Fallanlage',fileNumber:'AZ1'}),empty={read:async()=>null,write:async()=>{},persist:async()=>false};
 const recovery=new DraftRecovery(origin,session,target,empty,parseCaseDraft),envelope=await recovery.export(work,passphrase);
 assert.doesNotMatch(JSON.stringify(envelope),/Noch ungespeicherte|AZ1|Synthetische sichere/);
 assert.deepEqual(await new DraftRecovery(origin,session,target,empty,parseCaseDraft).restore(passphrase,envelope),work);
 await assert.rejects(new DraftRecovery(origin,{...session,actor:'other'},target,empty,parseCaseDraft).restore(passphrase,envelope));
 await assert.rejects(new DraftRecovery(origin,session,{...target,caseId:randomUUID()},empty,parseCaseDraft).restore(passphrase,envelope));
});
