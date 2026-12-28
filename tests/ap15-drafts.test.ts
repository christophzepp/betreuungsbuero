import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialCareDraft,parseCareDraft,careDraftOperations as state,type CareTarget,type CareDraft} from '../packages/offline/care-draft.ts';
import {DraftController,type WorkPorts} from '../packages/offline/draft-controller.ts';
import {DraftRecovery,type RecoveryPorts} from '../packages/offline/draft-recovery.ts';
import {MutationTransferError} from '../packages/offline/mutation-client.ts';
import {careFormChanges} from '../packages/contracts/care-form.ts';
import type {CareReceipt} from '../packages/contracts/care.ts';
import type {Envelope} from '../packages/offline/model.ts';
const target:CareTarget={kind:'care',caseId:'11111111-1111-4111-8111-111111111111',section:'health',entryId:''};
const session={actor:'editor',installationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',csrf:'fresh',draftRecoveryAllowed:true};
const receipt=(w:CareDraft):CareReceipt=>({caseId:w.target.caseId,section:w.target.section,entry:w.pending!.entry,mutationId:w.pending!.id,revision:w.revision+3,action:w.pending!.action,operation:'care.change.v1',status:'committed',committedAt:new Date().toISOString()});
const fresh=()=>initialCareDraft(target,4,{bloodType:'Altwert',allergies:''},{bloodType:'Altwert',allergies:'eigener Text'});
function memory(){let envelope:Envelope|null=null;const ports:RecoveryPorts={read:async()=>structuredClone(envelope),write:async(_s,next,expected)=>{assert.deepEqual(envelope,expected);envelope=structuredClone(next);},persist:async()=>true};return {ports,get:()=>envelope};}
function control(work=fresh(),override:Partial<WorkPorts<CareDraft>>={},store=memory()){
 const recovery=new DraftRecovery<CareDraft>('https://synthetic.invalid',{...session},work.target,store.ports,parseCareDraft);
 const ports:WorkPorts<CareDraft>={session:async()=>({...session}),current:async()=>({revision:8,values:{bloodType:'Server',allergies:''}}),send:async w=>receipt(w),...override};
 return {c:new DraftController(work,{...session},recovery,()=>{},ports,state),store};
}
test('AP15 drafts: raw invalid dates and historical values remain rescuable; only changed fields become commands',()=>{
 const w=initialCareDraft({...target,section:'person'},4,{birthDate:'31.12.1950',firstName:'Alt'},{birthDate:'morgen',firstName:'Neu'});
 assert.equal(parseCareDraft(w).values.birthDate,'morgen');assert.throws(()=>state.freeze(w));
 const fixed=state.freeze(state.edit(w,{birthDate:'31.12.1950',firstName:'Neu'}));assert.deepEqual(fixed.pending!.changes,{firstName:'Neu'});
 assert.deepEqual(careFormChanges('income',{total:'12,5'},{total:'0.00'}),{total:'12.50'});
});
test('AP15 drafts: late receipt preserves newer text and accepts case revisions with multiple atomic derivations',()=>{
 const w=state.freeze(fresh()),later=state.edit(w,{...w.values,allergies:'spätere Eingabe'}),r=receipt(w),next=state.accept(later,r);
 assert.equal(next.revision,7);assert.equal(next.values.allergies,'spätere Eingabe');assert.equal(next.base.allergies,'eigener Text');assert.equal(next.pending,null);
 for(const patch of [{section:'person'},{action:'add'},{entry:'0'},{revision:4},{caseId:crypto.randomUUID()},{mutationId:crypto.randomUUID()}])assert.throws(()=>state.accept(w,{...r,...patch}));
});
test('AP15 drafts: documentation creation adopts the acknowledged identity at revision one and never creates twice',()=>{
 const t:CareTarget={...target,section:'documentation',entryId:`new:${crypto.randomUUID()}`};
 const w=state.freeze(initialCareDraft(t,9,{freeDetail:''},{freeDetail:'Angelegt'}));const id=crypto.randomUUID();
 const next=state.accept(w,{...receipt(w),entry:id,revision:1});assert.equal(next.entry,id);assert.equal(next.target.entryId,t.entryId);
 const change=state.freeze(state.edit(next,{freeDetail:'Bearbeitet'}));assert.equal(change.pending!.entry,id);assert.equal(change.pending!.action,'change');assert.equal(change.pending!.revision,1);
});
test('AP15 drafts: a shifted positional list cannot be rebased onto the successor entry',()=>{
 const w=state.freeze(initialCareDraft({...target,section:'income',entryId:'0@4'},4,{description:'Alt'},{description:'Neu'}));
 assert.throws(()=>state.rebase(w,{revision:5,values:{description:'anderer Eintrag'}}),/Liste/);
 assert.equal(state.rebase(w,{revision:4,values:{description:'Alt'}}).history.length,1);
 const next=state.accept(w,receipt(w));assert.equal(next.entry,'0@7');
});
test('AP15 drafts: encrypted recovery preserves pending identity and newer typing across controller restart',async()=>{
 const {c,store}=control();await c.protect('Synthetische lange Passphrase');c.work=state.freeze(c.work);const id=c.work.pending!.id;c.edit({...c.work.values,allergies:'später, unbestätigt'});await c.persist();
 assert.equal(c.local,true);assert.ok(!JSON.stringify(store.get()).includes('unbestätigt'));
 const next=control(initialCareDraft(target,8,{bloodType:'Server',allergies:''}),{},store).c;await next.restore('Synthetische lange Passphrase');
 assert.equal(next.work.pending!.id,id);assert.equal(next.work.values.allergies,'später, unbestätigt');assert.equal(next.work.revision,4);assert.equal(next.local,true);
});
test('AP15 drafts: uncertain command repeats identical changes; subsequent typing is sent only as a new command',async()=>{
 const seen:CareDraft[]=[];const {c}=control(fresh(),{send:async w=>{seen.push(structuredClone(w));if(seen.length===1)throw new MutationTransferError(0);return receipt(w);}});
 await c.save();c.edit({...c.work.values,allergies:'später'});await c.save();assert.deepEqual(seen[0].pending,seen[1].pending);assert.equal(c.work.values.allergies,'später');
 await c.save();assert.notEqual(seen[2].pending!.id,seen[0].pending!.id);assert.deepEqual(seen[2].pending!.changes,{allergies:'später'});
});
test('AP15 drafts: revoked access cannot unlock, and another account cannot send the retained form',async()=>{
 const {c,store}=control();await c.protect('Synthetische lange Passphrase');
 const denied=control(initialCareDraft(target,4,{bloodType:'Altwert',allergies:''}),{authorize:async()=>{throw new MutationTransferError(404);}},store).c;
 await denied.restore('Synthetische lange Passphrase');assert.equal(denied.recovery.vault,undefined);assert.equal(denied.work.pending,null);
 const other=control(fresh(),{session:async()=>({...session,actor:'reader'}),send:async()=>{assert.fail('must not send');}}).c;await other.save();assert.match(other.error,/Zugang/);assert.equal(other.work.pending,null);
});
test('AP15 drafts: restored ciphertext is bound to section and original form, malformed content is rejected',async()=>{
 const {c}=control();const encrypted=await c.recovery.export(c.work,'Synthetische lange Passphrase');
 const other=new DraftRecovery<CareDraft>('https://synthetic.invalid',session,{...target,section:'person'},memory().ports,parseCareDraft);
 await assert.rejects(other.restore('Synthetische lange Passphrase',encrypted),/anderen Zugang, Büro oder Formular/);
 for(const patch of [{revision:0},{pending:false},{values:{unknown:'x'}},{entry:'0@4'},{target:{...target,entryId:'evil'}}])assert.throws(()=>parseCareDraft({...fresh(),...patch}));
});
test('AP15 drafts: explicit rebase keeps unrelated new server values and retains the rejected command',()=>{
 const w=state.freeze(fresh()),next=state.rebase(w,{revision:8,values:{bloodType:'Neu auf dem Server',allergies:'Server-Allergie'}});
 assert.equal(next.values.bloodType,'Neu auf dem Server');assert.equal(next.values.allergies,'eigener Text');assert.deepEqual(next.history[0],w.pending);
 assert.deepEqual(state.freeze(next).pending!.changes,{allergies:'eigener Text'});
});
