import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {careLink,type CareCommand} from '@betreuungsbuero/contracts/care';
import {initialCareDraft,parseCareDraft,careDraftOperations as drafts} from '../packages/offline/care-draft.ts';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP15 collections: legacy projection, custom map entries and stable list references',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool));
 const initial={provisions:{patientDirective:{status:'fest'},alt:{label:'Alte Vorsorge',status:'vorhanden',unknown:{zero:0}},z:{label:'Zweite',fileNumber:'X'}},accommodation:{housingSecurity:{status:'gesichert',details:'Alttext',extra:false},supportForms:['Familie'],supportDetails:'Ohne Zeitraum'},healthInfo:{notes:'',diagnoses:[]}};
 await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[initial,caseId]);
 const stored=async()=>(await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0];
 async function change(section:string,entry:string,action:CareCommand['action'],changes:CareCommand['changes']){
  return service.change('editor',{caseId,section,entry,action,changes,expectedRevision:(await stored()).revision,mutationId:randomUUID()});
 }
 await t.test('old housing singleton and support are readable without rewriting or invented dates/IDs',async()=>{
  const page=await service.read('reader',caseId,'housing-security','0');assert.equal(page.record!.values.details,'Alttext');assert.equal(page.record!.values.entryDate,null);assert.equal(page.record!.legacyId,null);
  const support=await service.read('reader',caseId,'housing-support','0');assert.deepEqual(support.record!.values.forms,['Familie']);
  assert.deepEqual((await stored()).data,initial);
  const r=await change('housing-security','0','change',{details:'Bearbeitet'});const data=(await stored()).data;
  assert.deepEqual(data.accommodation.housingSecurity,initial.accommodation.housingSecurity);assert.equal(data.accommodation.housingSecurityEntries[0].extra,false);assert.equal(data.accommodation.housingSecurityEntries[0].id,undefined);
  assert.equal((await service.read('reader',caseId,'housing-security',careLink(r.entry,r.revision,r.section,r.identity))).record!.values.details,'Bearbeitet');
  const snapshot=(await db.pool.query('SELECT before_value FROM poc_care_history WHERE mutation_id=$1',[r.mutationId])).rows[0].before_value;assert.deepEqual(snapshot,initial.accommodation.housingSecurity);
 });
 await t.test('custom provisions rename in place, add with stable key and remove with full history',async()=>{
  assert.equal((await service.read('editor',caseId,'custom-provisions')).total,3); // unknown fixed spelling remains custom
  const old=(await service.read('editor',caseId,'custom-provisions')).items.find(i=>i.label.includes('Alte Vorsorge'))!;
  const r=await change('custom-provisions',old.entry.split('@')[0],'change',{label:'Umbenannt'});
  assert.deepEqual((await stored()).data.provisions.alt.unknown,{zero:0});assert.equal((await stored()).data.provisions.alt.label,'Umbenannt');
  const added=await change('custom-provisions','new','add',{label:'Zusätzlich',status:'geplant'});
  const link=careLink(added.entry,added.revision,added.section,added.identity);assert.match(link,/^ref:/);
  assert.equal((await service.read('editor',caseId,'custom-provisions',link)).record!.values.label,'Zusätzlich');
  await change('custom-provisions',link,'remove',{});assert.deepEqual((await stored()).data.provisions.z,initial.provisions.z);
  await assert.rejects(service.read('editor',caseId,'custom-provisions',link),status(404));
  assert.ok((await service.history('reader',caseId,'custom-provisions')).some(h=>h.action==='remove'&&h.changes.label.before==='Zusätzlich'));
  await assert.rejects(change('custom-provisions','new','add',{status:'x'}),status(422));
  await assert.rejects(service.change('reader',{caseId,section:'custom-provisions',entry:'new',action:'add',changes:{label:'Nein'},expectedRevision:r.revision,mutationId:randomUUID()}),status(403));
 });
 await t.test('malformed historical containers never become editable empty defaults',async()=>{
  const before=await stored();
  await db.pool.query("UPDATE poc_cases SET data=jsonb_set(jsonb_set(jsonb_set(data,'{provisions}','null'),'{person}','null'),'{accommodation,accessibility}','false') WHERE id=$1",[caseId]);
  for(const section of ['custom-provisions','person','accessibility'])await assert.rejects(service.read('editor',caseId,section),status(503));
  assert.equal((await stored()).data.person,null);await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[before.data,caseId]);
 });
 await t.test('stable references survive preceding deletion; revision and missing/duplicate targets still fail closed',async()=>{
  await change('diagnoses','new','add',{text:'Erster'});const second=await change('diagnoses','new','add',{text:'Zweiter'});
  const link=careLink(second.entry,second.revision,second.section,second.identity);assert.equal((await service.read('editor',caseId,'diagnoses')).items[1].entry,link);
  await change('diagnoses','0','remove',{});
  assert.equal((await service.read('editor',caseId,'diagnoses',link)).record!.values.text,'Zweiter');
  await assert.rejects(service.change('editor',{caseId,section:'diagnoses',entry:link,action:'change',changes:{text:'Falsch'},expectedRevision:second.revision,mutationId:randomUUID()}),status(412));
  const changed=await change('diagnoses',link,'change',{text:'Noch immer Zweiter'});assert.equal(changed.identity,second.identity);
  await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{healthInfo,diagnoses}',(data#>'{healthInfo,diagnoses}')||(data#>'{healthInfo,diagnoses}')) WHERE id=$1",[caseId]);
  await assert.rejects(service.read('editor',caseId,'diagnoses',link),status(503));
  await assert.rejects(change('diagnoses',link,'change',{text:'Nein'}),status(503));
 });
});
test('AP15 collections: acknowledged stable identity rebases drafts without adopting a different entry',()=>{
 const identity=randomUUID(),target={kind:'care' as const,caseId,section:'diagnoses',entryId:`new:${randomUUID()}`};
 const pending=drafts.freeze(initialCareDraft(target,1,{text:''},{text:'Erstellt'}));
 const work=drafts.accept(pending,{caseId,section:'diagnoses',mutationId:pending.pending!.id,operation:'care.change.v1',action:'add',entry:'0',identity,revision:2,status:'committed',committedAt:new Date().toISOString()});
 const bound=initialCareDraft({...target,entryId:`ref:${identity}`},2,{text:'Alt'});assert.throws(()=>parseCareDraft({...bound,entry:`ref:${randomUUID()}`}));
 assert.equal(work.entry,`ref:${identity}`);assert.equal(work.target.entryId,target.entryId);
 const edited=drafts.freeze(drafts.edit(work,{text:'Eigene Änderung'}));
 const next=drafts.rebase(edited,{revision:5,values:{text:'Erstellt',icd:'Neu'}});
 assert.deepEqual(drafts.freeze(next).pending!.changes,{text:'Eigene Änderung'});assert.equal(next.entry,work.entry);assert.equal(next.values.icd,'Neu');
 assert.throws(()=>drafts.accept(edited,{...work.receipt,mutationId:edited.pending!.id,action:'change',entry:`ref:${randomUUID()}`,revision:6}));
});
