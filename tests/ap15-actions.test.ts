import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {parseCareCommand,type CareCommand} from '@betreuungsbuero/contracts/care';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP15 actions: explicit transfer, copy, need creation and derived debt protection',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool));
 const initial={healthInfo:{notes:''},benefits:[{id:'old-benefit',category:'Rente',benefitName:'Rente A',provider:'Träger',fileNumber:'AZ',monthly:0,total:'12.5',extra:false}],livelihood:{income:[],expenses:[{source:'schuldenregulierung',monthly:'0.10',creditor:'Altgläubiger',extra:0}]},goalDecisionPlanning:{records:[{id:'old-plan',type:'goal',title:'Quellziel',eventDate:'2026-09-30',smart:{specific:'Bestehend',unknown:false},legacyExtra:{x:1},linkedEntries:[{id:'extern',module:'task'}],history:[{action:'legacy'}]}],functionalProfile:{assessments:[{id:'old-profile',domain:'communication',resources:'Stärken',impairments:'Unterstützung nötig',linkedNeedIds:['old-need'],extra:null}]}}};
 await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[initial,caseId]);
 const stored=async()=>(await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0];
 async function command(section:string,entry:string,action:CareCommand['action'],changes:CareCommand['changes']={}){return {caseId,section,entry,action,changes,expectedRevision:(await stored()).revision,mutationId:randomUUID()};}
 await t.test('benefit import is explicit, idempotent, exact and respects manual overrides after re-import',async()=>{
  const c=await command('benefits','0','import'),r=await service.change('editor',c);assert.deepEqual(await service.change('editor',c),r);
  assert.equal(r.result!.section,'income');const current=(await stored()).data;assert.equal(current.benefits[0].id,'old-benefit');assert.equal(current.benefits[0].monthly,0);assert.equal(current.livelihood.income[0].monthly,'0.00');assert.equal(current.livelihood.income[0].total,'12.50');
  await service.change('editor',await command('income','0','change',{provider:'Manuell'}));
  await service.change('editor',await command('benefits','0','change',{monthly:'99.99',provider:'Neuer Träger'}));
  await service.change('editor',await command('benefits','0','import'));const latest=(await stored()).data;
  assert.equal(latest.benefits.length,1);assert.equal(latest.livelihood.income.length,1);assert.equal(latest.livelihood.income[0].provider,'Manuell');assert.equal(latest.livelihood.income[0].monthly,'99.99');
  const totals=(await service.read('reader',caseId,'income')).totals;assert.deepEqual(totals,{income:'99.99',expenses:'0.10',available:'99.89'});
  await assert.rejects(service.change('reader',await command('benefits','0','import')),status(403));
  await assert.rejects(service.change('editor',{...c,mutationId:randomUUID()}),status(412));
 });
 await t.test('planning copy retains nested historical fields and creates independent identity and documentation',async()=>{
  const c=await command('planning','0','copy'),r=await service.change('editor',c);assert.deepEqual(await service.change('editor',c),r);
  const entries=(await stored()).data.goalDecisionPlanning.records;assert.equal(entries.length,2);assert.equal(entries[0].id,'old-plan');assert.notEqual(entries[1].id,entries[0].id);assert.deepEqual(entries[1].smart,initial.goalDecisionPlanning.records[0].smart);assert.deepEqual(entries[1].legacyExtra,{x:1});assert.equal(entries[1].linkedEntries,undefined);assert.deepEqual(entries[0].linkedEntries,initial.goalDecisionPlanning.records[0].linkedEntries);assert.match(r.entry,/^ref:/);
  const copy=await service.read('reader',caseId,'planning',r.entry);assert.equal(copy.record!.values.title,'Quellziel');
  assert.equal((await db.pool.query("SELECT count(*)::integer n FROM poc_care_mirrors WHERE source LIKE 'care:planning:%'")).rows[0].n,1);
 });
 await t.test('need creation links both records atomically without removing unknown old links',async()=>{
  const c=await command('abilities','0','need'),r=await service.change('editor',c);assert.deepEqual(await service.change('editor',c),r);
  const data=(await stored()).data,need=data.goalDecisionPlanning.records.at(-1);assert.equal(need.type,'need');assert.equal(need.description,'Unterstützung nötig');
  assert.deepEqual(data.goalDecisionPlanning.functionalProfile.assessments[0].linkedNeedIds,['old-need',need.id]);assert.equal(data.goalDecisionPlanning.functionalProfile.assessments[0].id,'old-profile');
  assert.equal((await service.read('reader',caseId,'planning',`ref:${r.result!.identity}`)).record!.values.type,'need');
 });
 await t.test('report selection and report notes are writable without accepting foreign new identifiers',async()=>{
  await service.change('editor',await command('planning','0','change',{reportNote:'Geprüfte Zusammenfassung'}));
  await service.change('editor',await command('planning-report','','change',{reportSelections:['old-plan']}));
  assert.equal((await service.read('reader',caseId,'planning','0')).record!.values.reportNote,'Geprüfte Zusammenfassung');assert.deepEqual((await stored()).data.goalDecisionPlanning.reportSelections,['old-plan']);
  await assert.rejects(service.change('editor',await command('planning-report','','change',{reportSelections:['fremd']})),status(422));
 });
 await t.test('outbox failure rolls back multi-record action and replay cannot leak its partial work',async()=>{
  const c=await command('abilities','0','need'),before=await stored();await db.pool.query("CREATE FUNCTION ap15_action_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic'; END $$; CREATE TRIGGER ap15_action_fail BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION ap15_action_fail()");
  try{await assert.rejects(service.change('editor',c));assert.deepEqual(await stored(),before);assert.equal((await db.pool.query('SELECT count(*)::integer n FROM poc_care_history WHERE mutation_id=$1',[c.mutationId])).rows[0].n,0);await assert.rejects(service.receipt('editor',caseId,c.mutationId),status(404));}
  finally{await db.pool.query('DROP TRIGGER ap15_action_fail ON poc_outbox; DROP FUNCTION ap15_action_fail()');}
  assert.equal((await service.change('editor',c)).status,'committed');
 });
 await t.test('debt source remains authoritative, unsupported money blocks import, and action contracts reject field injection',async()=>{
  const page=await service.read('editor',caseId,'expenses','0');assert.equal(page.canWrite,false);assert.match(page.record!.readOnlyReason!,/Schuldenregulierung/);
  await assert.rejects(service.change('editor',await command('expenses','0','change',{monthly:'1.00'})),status(422));await assert.rejects(service.change('editor',await command('expenses','0','remove')),status(422));
  const c=await command('benefits','0','import');assert.throws(()=>parseCareCommand({...c,changes:{monthly:'1.00'}}),status(422));assert.throws(()=>parseCareCommand({...c,section:'person'}),status(422));
  await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{benefits,0,monthly}','\"ungeklärt\"') WHERE id=$1",[caseId]);const before=await stored();await assert.rejects(service.change('editor',c),status(422));assert.deepEqual(await stored(),before);
  await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{livelihood,income,0,monthly}','\"ungeklärt\"') WHERE id=$1",[caseId]);assert.equal((await service.read('editor',caseId,'expenses')).totals!.available,null);
 });
});
test('AP15 mirrors: long source text is complete, parts retire safely and approved text survives',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool));
 const note='A'.repeat(7899)+'😀'+'B'.repeat(99),recommendation='C'.repeat(8000);
 const change=async(entry:string,action:CareCommand['action'],changes:CareCommand['changes'])=>service.change('editor',{caseId,section:'appointments',entry,action,changes,expectedRevision:(await service.read('editor',caseId,'appointments')).revision,mutationId:randomUUID()});
 const r=await change('new','add',{from:'2026-09-30',doctor:'Test',note:note.slice(0,8000),recommendation});
 const rows=async()=>(await db.pool.query("SELECT d.id,d.data,d.care_removed_at,m.source FROM poc_documentation d JOIN poc_care_mirrors m ON m.case_id=d.case_id AND m.entry_id=d.id WHERE m.case_id=$1 ORDER BY m.source",[caseId])).rows;
 let parts=await rows();assert.equal(parts.length,3);assert.ok(parts.every(p=>p.data.freeDetail.length<=8000));
 assert.equal(parts.map(p=>p.data.freeDetail.replace(/^\[Teil \d+ von \d+\]\n/,'')).join(''),note.slice(0,8000)+'\nEmpfehlung: '+recommendation);
 assert.ok(parts.every(p=>!/[\uD800-\uDBFF]$/.test(p.data.freeDetail)));
 await db.pool.query("UPDATE poc_documentation SET data=data||'{\"freeDetail\":\"Manuell freigegeben\",\"reportRelevant\":true,\"reportSummary\":\"Manuell freigegeben\"}' WHERE case_id=$1 AND id=$2",[caseId,parts[1].id]);
 await change(`ref:${r.identity}`,'change',{note:'Kurz',recommendation:''});parts=await rows();assert.equal(parts[0].data.freeDetail,'Kurz');assert.equal(parts[1].data.freeDetail,'Manuell freigegeben');assert.equal(parts[1].care_removed_at,null);assert.ok(parts[2].care_removed_at);
 assert.deepEqual((await db.pool.query('SELECT after_value FROM poc_care_documentation_history WHERE entry_id=$1 ORDER BY revision DESC LIMIT 1',[parts[1].id])).rows[0].after_value,parts[1].data);
 await change(`ref:${r.identity}`,'change',{note:note.slice(0,8000),recommendation});parts=await rows();assert.equal(parts[2].care_removed_at,null);assert.equal(parts[1].data.freeDetail,'Manuell freigegeben');
 await change(`ref:${r.identity}`,'change',{doctor:'',note:'',recommendation:''});parts=await rows();assert.ok(parts[0].care_removed_at);assert.equal(parts[1].care_removed_at,null);assert.ok(parts[2].care_removed_at);
 const manual=await service.read('editor',caseId,'documentation',parts[1].id);await service.change('editor',{caseId,section:'documentation',entry:parts[1].id,expectedRevision:manual.revision,mutationId:randomUUID(),action:'remove',changes:{}});
 await change(`ref:${r.identity}`,'change',{note:note.slice(0,8000),recommendation});parts=await rows();assert.equal(parts[0].care_removed_at,null);assert.ok(parts[1].care_removed_at,'A manually removed approved part must not be resurrected');
 await change(`ref:${r.identity}`,'remove',{});parts=await rows();assert.ok(parts[0].care_removed_at);assert.ok(parts[1].care_removed_at);assert.ok(parts[2].care_removed_at);
});
