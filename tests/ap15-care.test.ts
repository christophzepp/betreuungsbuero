import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {careSections,parseCareCommand,type CareCommand} from '@betreuungsbuero/contracts/care';
import {monthlyTotals} from '@betreuungsbuero/domain/care-derived';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP15: contract rejects arbitrary fields, object replacement, unsafe numbers and invalid days',()=>{
  const c:CareCommand={caseId,mutationId:randomUUID(),section:'person',entry:'',action:'change',expectedRevision:1,changes:{firstName:'Test'}};
  assert.equal(parseCareCommand(c).changes.firstName,'Test');
  for(const changes of [{arbitrary:'x'},{__proto__:null,constructor:'x'},{birthDate:'2026-02-30'},{birthDate:'01.02.2026'},{firstName:{delete:true}}])assert.throws(()=>parseCareCommand({...c,changes}),status(422));
  assert.throws(()=>parseCareCommand({...c,section:'income',action:'add',entry:'new',changes:{monthly:0.3}}),status(422));
  assert.deepEqual(monthlyTotals([{monthly:'0.10'},{monthly:'0.20'}],[{monthly:'0.05'}]),{income:'0.30',expenses:'0.05',available:'0.25'});
  assert.equal(monthlyTotals([{monthly:'1,00'}],[]).available,null);
});
test('AP15: scoped care writes, atomic mirrors, history, legacy preservation and authorization',{timeout:90000},async t=>{
  const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool));
  const initial={healthInfo:{notes:'ALT',careLevel:'',historicalExtra:{zero:0,flag:false,unknown:null},medications:[{name:'Alt',dose:'1',schedule:'morgen',extra:{doseCode:0}}]},person:{firstName:'Bisher',privateHuge:'HIDDEN'.repeat(100000)},health:{careLevel:'2'},goalDecisionPlanning:{records:[{id:'legacy-goal',type:'goal',title:'Alt',smart:{specific:'Erhalten',unknown:{x:1}},decision:{will:'Erhalten'},extra:0}]},unknownLegacy:{a:[0,false,null]}};
  await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[initial,caseId]);
  async function command(section:string,changes:CareCommand['changes'],entry='',action:CareCommand['action']='change'){
    const page=await service.read('editor',caseId,section,entry);return {caseId,section,changes,entry,action,expectedRevision:page.revision,mutationId:randomUUID()};
  }
  const stored=async()=>(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;
  await t.test('database catalogue exactly matches reviewed field registry and direct broad DML is denied',async()=>{
    const rows=(await db.pool.query('SELECT * FROM poc_care_fields')).rows;assert.equal(rows.length,careSections.length);
    for(const spec of careSections){const row=rows.find(r=>r.section===spec.id);assert.deepEqual(row.path,spec.path);assert.equal(row.is_list,spec.list);assert.deepEqual(row.fields,Object.fromEntries(spec.fields.map(f=>[f.key,{kind:f.kind,max:f.max,...(f.choices?{choices:f.choices}:{}),...(f.labels?{labels:f.labels}:{})}])));}
    await assert.rejects(db.writerPool.query("UPDATE poc_care_fields SET fields='{}'"));
    await assert.rejects(db.writerPool.query('DELETE FROM poc_care_history'));
  });
  await t.test('narrow read never includes unrelated values, read-only/foreign/demo access fails closed',async()=>{
    const page=await service.read('reader',caseId,'person');assert.equal(page.canWrite,false);assert.doesNotMatch(JSON.stringify(page),/HIDDEN|medications|historicalExtra/);
    await assert.rejects(service.read('reader',otherCaseId,'person'),status(404));
    await assert.rejects(service.change('reader',await command('person',{firstName:'No'})),status(403));
    await assert.rejects(service.read(null,caseId,'person'),status(401));
  });
  await t.test('same-key replay writes once, health/master prefill is atomic and manual clears resist later prefill',async()=>{
    const c=await command('health-master',{careLevel:'3'});const [a,b]=await Promise.all([service.change('editor',c),service.change('editor',c)]);assert.deepEqual(a,b);
    assert.equal((await stored()).healthInfo.careLevel,'3');assert.equal((await stored()).healthInfo.__sfCareOrigins.careLevel.source,'stammdaten');
    await assert.rejects(service.change('editor',{...c,changes:{careLevel:'4'}}),status(409));
    await service.change('editor',await command('health',{careLevel:''}));
    await service.change('editor',await command('health-master',{careLevel:'5'}));
    assert.equal((await stored()).healthInfo.careLevel,'');assert.deepEqual((await stored()).healthInfo.historicalExtra,initial.healthInfo.historicalExtra);
    assert.deepEqual(await service.receipt('editor',caseId,c.mutationId),a);
  });
  await t.test('edits preserve missing legacy IDs and unknown nested values; type change retains SMART and decision data',async()=>{
    await service.change('editor',await command('medications',{dose:'2'},'0'));
    const med=(await stored()).healthInfo.medications[0];assert.equal(med.id,undefined);assert.deepEqual(med.extra,{doseCode:0});assert.ok(med.__sfCareIdentity);
    await service.change('editor',await command('planning',{type:'need'},'0'));
    const planning=(await stored()).goalDecisionPlanning.records[0];assert.equal(planning.id,'legacy-goal');assert.deepEqual(planning.smart,initial.goalDecisionPlanning.records[0].smart);assert.deepEqual(planning.decision,initial.goalDecisionPlanning.records[0].decision);
    assert.deepEqual((await stored()).unknownLegacy,initial.unknownLegacy);
  });
  await t.test('health event creates exactly one case-bound unapproved mirror; independent notes and reviewed text survive source edits',async()=>{
    const first=await command('appointments',{doctor:'Dr. Test',reason:'Kontrolle',from:'2026-09-30',note:'Quellnotiz'},'new','add');await service.change('editor',first);await service.change('editor',first);
    const rows=(await db.pool.query("SELECT d.* FROM poc_documentation d JOIN poc_care_mirrors m ON m.case_id=d.case_id AND m.entry_id=d.id WHERE m.case_id=$1 AND m.source LIKE 'care:appointments:%'",[caseId])).rows;
    assert.equal(rows.length,1);const doc=rows[0];assert.equal(doc.data.reportRelevant,false);assert.equal(doc.data.note,'');assert.equal(doc.data.freeDetail,'Quellnotiz');
    await db.pool.query("UPDATE poc_documentation SET data=data||'{\"note\":\"Intern\",\"freeDetail\":\"Manuell geprüft\",\"reportRelevant\":true,\"reportSummary\":\"Manuell geprüft\",\"extra\":0}' WHERE case_id=$1 AND id=$2",[caseId,doc.id]);
    await service.change('editor',await command('appointments',{note:'Änderung'},'0'));
    const updated=(await db.pool.query('SELECT data FROM poc_documentation WHERE case_id=$1 AND id=$2',[caseId,doc.id])).rows[0].data;
    assert.equal(updated.freeDetail,'Manuell geprüft');assert.equal(updated.note,'Intern');assert.equal(updated.reportSummary,'Manuell geprüft');assert.equal(updated.extra,0);
    assert.equal(updated.__sfCareGenerated.freeDetail,'Änderung');
  });
  await t.test('income/benefit linkage preserves exact zeros and manually overridden benefits',async()=>{
    await service.change('editor',await command('income',{category:'Rente',description:'Rente',monthly:'0.00',provider:'Kasse'},'new','add'));
    assert.equal((await stored()).benefits[0].monthly,'0.00');
    await service.change('editor',await command('benefits',{provider:'Manuell'},'0'));
    await service.change('editor',await command('income',{monthly:'123.45',provider:'Neu'},'0'));
    assert.equal((await stored()).benefits.length,1);assert.equal((await stored()).benefits[0].monthly,'123.45');assert.equal((await stored()).benefits[0].provider,'Manuell');
  });
  await t.test('list paging is bounded, one entry is loaded on demand; deletion retains complete audit snapshot',async()=>{
    await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{healthInfo,diagnoses}',(SELECT jsonb_agg(jsonb_build_object('icd','T'||n,'text','Diagnose '||n,'extra',n)) FROM generate_series(1,70) n)) WHERE id=$1",[caseId]);
    const page=await service.read('editor',caseId,'diagnoses');assert.equal(page.items.length,25);assert.equal(page.total,70);assert.equal(page.record,null);assert.equal(page.next,`25@${page.revision}`);
    const c=await command('diagnoses',{},'0','remove');await service.change('editor',c);
    await assert.rejects(service.read('editor',caseId,'diagnoses',page.items[0].entry),status(412));await assert.rejects(service.read('editor',caseId,'diagnoses','',page.next!),status(412));
    const history=await service.history('editor',caseId,'diagnoses');assert.equal(history[0].action,'remove');assert.equal(history[0].changes.icd.before,'T1');
    const raw=(await db.pool.query('SELECT before_value FROM poc_care_history WHERE mutation_id=$1',[c.mutationId])).rows[0].before_value;assert.equal(raw.extra,1);
    await assert.rejects(service.change('editor',{...c,mutationId:randomUUID()}),status(412));
  });
  await t.test('outbox failure rolls back field change, derived benefit, mirror, history and receipt together',async()=>{
    const c=await command('contacts',{date:'2026-09-30',art:'Besuch',note:'Rollback'},'new','add'),before=await stored();
    await db.pool.query("CREATE FUNCTION public.ap15_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic failure'; END $$; CREATE TRIGGER ap15_fail BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION ap15_fail()");
    try{await assert.rejects(service.change('editor',c));assert.deepEqual(await stored(),before);
      assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_care_history WHERE mutation_id=$1',[c.mutationId])).rows[0].n,0);
      assert.equal((await db.pool.query("SELECT count(*)::int n FROM poc_care_mirrors WHERE source LIKE 'care:contacts:%'")).rows[0].n,0);
    }finally{await db.pool.query('DROP TRIGGER ap15_fail ON poc_outbox; DROP FUNCTION ap15_fail()');}
    assert.equal((await service.change('editor',c)).status,'committed');
  });
  await t.test('housing compatibility keeps divergent manual amounts and task-area edits keep consent details',async()=>{
    await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{accommodation}','{\"monthlyCost\":\"10.00\",\"basicRent\":\"10.00\",\"serviceCosts\":\"2.00\",\"totalHousingCost\":\"12.00\",\"extra\":0}') WHERE id=$1",[caseId]);
    await service.change('editor',await command('housing',{monthlyCost:'20.00'}));
    assert.equal((await stored()).accommodation.basicRent,'20.00');assert.equal((await stored()).accommodation.totalHousingCost,'22.00');
    await service.change('editor',await command('housing-legacy',{basicRent:'99.00'}));
    await service.change('editor',await command('housing',{monthlyCost:'30.00'}));assert.equal((await stored()).accommodation.basicRent,'99.00');assert.equal((await stored()).accommodation.extra,0);
    await service.change('editor',await command('task-areas',{name:'Gesundheit',consentReservation:true},'new','add'));
    assert.deepEqual((await stored()).care.taskAreas,['Gesundheit']);assert.equal((await stored()).care.taskAreaDetails[0].consentReservation,true);
    await service.change('editor',await command('task-areas',{},'0','remove'));assert.deepEqual((await stored()).care.taskAreas,[]);
  });
  await t.test('removing a source retires only untouched generated dependants and keeps manually enriched history',async()=>{
    await service.change('editor',await command('contacts',{},'0','remove'));
    const contact=(await db.pool.query("SELECT d.care_removed_at FROM poc_documentation d JOIN poc_care_mirrors m ON m.case_id=d.case_id AND m.entry_id=d.id WHERE m.source LIKE 'care:contacts:%'")).rows[0];assert.ok(contact.care_removed_at);
    await service.change('editor',await command('appointments',{},'0','remove'));
    const appointment=(await db.pool.query("SELECT d.care_removed_at,d.data FROM poc_documentation d JOIN poc_care_mirrors m ON m.case_id=d.case_id AND m.entry_id=d.id WHERE m.source LIKE 'care:appointments:%'")).rows[0];assert.equal(appointment.care_removed_at,null);assert.equal(appointment.data.freeDetail,'Manuell geprüft');assert.equal(appointment.data.__sfCareSourceRemoved,true);
    await service.change('editor',await command('income',{},'0','remove'));assert.equal((await stored()).benefits[0].provider,'Manuell');
    await service.change('editor',await command('income',{description:'Nur erzeugt',monthly:'1.00'},'new','add'));
    const count=(await stored()).benefits.length;await service.change('editor',await command('income',{},'0','remove'));assert.equal((await stored()).benefits.length,count-1);
  });
  await t.test('invalid interval/relationship and malformed historical parent fail without replacement',async()=>{
    await assert.rejects(service.change('editor',await command('hospital',{from:'2026-10-02',to:'2026-10-01'},'new','add')),status(422));
    await assert.rejects(service.change('editor',await command('abilities',{linkedNeedIds:['foreign']},'new','add')),status(422));
    await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{person}','null') WHERE id=$1",[caseId]);
    await assert.rejects(service.change('editor',{caseId,section:'person',entry:'',action:'change',changes:{firstName:'No'},expectedRevision:1,mutationId:randomUUID()}));
    assert.equal((await stored()).person,null);
  });
});
