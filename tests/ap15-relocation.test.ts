import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialCareDraft,careDraftOperations as state,type CareDraft} from '../packages/offline/care-draft.ts';
import {relocateCareDraft,confirmCareRelocation,relocationList,type CareCandidate} from '../packages/offline/care-draft-relocation.ts';
import {DraftController} from '../packages/offline/draft-controller.ts';
import {DraftRecovery} from '../packages/offline/draft-recovery.ts';
import {parseCareDraft} from '../packages/offline/care-draft.ts';
import {careSection,type CarePage} from '../packages/contracts/care.ts';
const session={actor:'editor',installationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',csrf:'fresh',draftRecoveryAllowed:true};
const target={kind:'care' as const,caseId:'11111111-1111-4111-8111-111111111111',section:'income',entryId:'1@4'};
const work=()=>state.freeze(initialCareDraft(target,4,{description:'Zweiter',provider:'Alt'},{description:'Eigener Text',provider:'Alt'}));
const chosen:CareCandidate={entry:'ref:22222222-2222-4222-8222-222222222222',revision:7,values:Object.fromEntries(careSection('income').fields.map(f=>[f.key,f.key==='description'?'Zweiter':f.key==='provider'?'Neu':'']))};
function controller(){const w=work(),recovery=new DraftRecovery<CareDraft>('https://synthetic.invalid',session,target,undefined,parseCareDraft);
 const c=new DraftController(w,{...session},recovery,()=>{},{session:async()=>session,current:async()=>chosen,send:async()=>assert.fail('reassignment must not write')},state);c.outcome='conflict';return c;
}
const page=(p:Partial<CarePage>={}):CarePage=>({caseId:target.caseId,title:'Test',revision:7,canWrite:true,section:'income',items:[],total:1,next:null,record:{entry:chosen.entry,legacyId:'old',values:chosen.values,origins:{},extraFields:0},...p});
test('AP15 relocation: explicit choice retains own differences, newer foreign values, old scope and rejected command',()=>{
 const w=work(),next=relocateCareDraft(w,chosen);assert.equal(next.target.entryId,'1@4');assert.equal(next.entry,chosen.entry);assert.equal(next.values.description,'Eigener Text');assert.equal(next.values.provider,'Neu');assert.deepEqual(next.history,[w.pending]);assert.equal(next.receipt,null);
 const frozen=state.freeze(next);assert.notEqual(frozen.pending!.id,w.pending!.id);assert.deepEqual(frozen.pending!.changes,{description:'Eigener Text'});assert.equal(frozen.pending!.entry,chosen.entry);assert.equal(parseCareDraft(next).entry,chosen.entry);
 const positional=relocateCareDraft(w,{...chosen,entry:'0@7'});assert.equal(positional.entry,'0@7');assert.throws(()=>relocateCareDraft({...w,entry:chosen.entry},chosen));assert.throws(()=>relocateCareDraft(w,{...chosen,entry:'new'}));assert.throws(()=>relocateCareDraft(w,{...chosen,revision:4}));
});
test('AP15 relocation: unconfirmed commands, changed accounts, stale selections and missing rights never reassign',async()=>{
 const c=controller(),original=structuredClone(c.work);c.outcome='unknown';await assert.rejects(confirmCareRelocation(c,chosen,async()=>page()));assert.deepEqual(c.work,original);
 c.outcome='conflict';await assert.rejects(confirmCareRelocation(c,chosen,async()=>page({revision:8})),/inzwischen/);assert.deepEqual(c.work,original);
 await assert.rejects(confirmCareRelocation(c,chosen,async()=>page({record:{...page().record!,values:{...chosen.values,provider:'Noch neuer'}}})),/inzwischen/);assert.deepEqual(c.work,original);
 await assert.rejects(confirmCareRelocation(c,chosen,async()=>{throw new Error('Access revoked');}));assert.deepEqual(c.work,original);
 c.session.actor='reader';await assert.rejects(relocationList(c,undefined,async()=>assert.fail('must authorize first')),/Zugang/);c.session.actor='editor';
 await confirmCareRelocation(c,chosen,async()=>page());assert.equal(c.work.entry,chosen.entry);assert.equal(c.outcome,'idle');assert.equal(c.work.pending,null);
});
