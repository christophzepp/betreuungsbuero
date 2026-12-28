import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {parseCareCommand,type CareCommand} from '@betreuungsbuero/contracts/care';
import {careReportProposals,reportProjection} from '@betreuungsbuero/domain/care-reports';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
const proposals=(section:string,data:Record<string,unknown>,report:Record<string,unknown>={},docs:Record<string,unknown>[]=[])=>(Object.fromEntries(careReportProposals(section,data,report,docs).map(p=>[p.key,p.value])));
test('AP15 report mapping: selected planning, health, housing, social consent and period sources preserve originals',()=>{
 const data={person:{address:'Musterweg 1'},health:{careLevel:'2'},healthInfo:{doctors:[{name:'Praxis Test'}],diagnoses:[{text:'Synthetische Diagnose'}],medications:[{name:'Test',dose:'1'}],notes:'Gesundheitshinweis'},accommodation:{currentResidence:{sameAsRegistered:true},housingSecurity:{status:'gesichert',details:'Altobjekt',extra:0}},socialNetwork:[{id:'family',contactClass:'family',firstName:'Test',sameHousehold:'yes',reportRelevant:true,reportNotes:'Freigegeben'},{contactClass:'family',firstName:'Vertraulich',reportNotes:'NICHT FREIGEGEBEN'},{contactClass:'private',firstName:'Freund',status:'inaktiv'}],contactProfile:{turnusDays:90,canInitiateContact:'ja',initiationLimitationReason:'NICHT ÜBERNEHMEN',reportRemarks:'Geprüfter Kontakt'},benefits:[{benefitName:'Pflegegeld',status:'nicht beantragt'}],goalDecisionPlanning:{reportSelections:['goal','wish','closed'],records:[{id:'goal',type:'goal',area:'Wohnen',title:'Wohnziel',smart:{formulation:'Wohnziel konkret'},reportNote:'Nur diese Notiz',unknown:'gegen den Willen'},{id:'wish',type:'wish',area:'Vermögen',description:'Konto behalten'},{id:'closed',type:'goal',title:'Abgeschlossenes Ziel',status:'abgeschlossen'},{id:'unselected',type:'goal',title:'NICHT AUSGEWÄHLT'}],functionalProfile:{assessments:[{domain:'communication',resources:'Kommuniziert',impairments:'Benötigt Hilfe'},{domain:'mobility',includeInReports:false,resources:'NICHT FREIGEGEBEN'}],dailyLife:{routine:'Routine',includeInReports:true},wishExpression:{status:'mit Unterstützung'}}}};
 const docs=[{date:'2026-09-01',reportRelevant:true,reportSummary:'Sozialer Bericht',reportTargets:['initial.social_notes'],note:'INTERNE NOTIZ',countsAsPersonalContact:true},{date:'2026-08-01',reportRelevant:true,reportSummary:'ZU ALT',reportTargets:['initial.social_notes']},{date:'2026-09-02',reportRelevant:false,reportSummary:'NICHT FREIGEGEBEN',reportTargets:['initial.social_notes']}];
 const before=structuredClone(data),v=proposals('report-initial',data,{meta:{periodFrom:'2026-09-01',periodTo:'2026-09-30'}},docs);
 assert.equal(v.registered_address,'Musterweg 1');assert.equal(v.current_residence,'Musterweg 1');assert.match(v.housing_notes,/Altobjekt/);assert.equal(v.care_level,'2');assert.equal(v.care_allowance,'nicht beantragt');assert.equal(v.goals,'Wohnziel konkret');assert.equal(v.wishes_assets,'Konto behalten');assert.equal(v.against_will,'');assert.equal(v.goal_notes,'Nur diese Notiz');assert.match(v.resources,/Kommuniziert/);assert.equal(v.can_express_wishes,'mit Unterstützung');assert.equal(v.contact_limit_reason,'');assert.equal(v.contact_count,'1');assert.equal(v.first_contact,'2026-09-01');assert.equal(v.future_contacts,'vierteljährlich');assert.match(v.social_notes,/Sozialer Bericht/);assert.doesNotMatch(JSON.stringify(v),/NICHT|INTERNE|ZU ALT|Abgeschlossenes Ziel/);assert.deepEqual(data,before);
 const excluded=[{date:'2026-09-02',eventKind:'contact',countsAsPersonalContact:false},{date:'2026-09-02',countsAsPersonalContact:true,participants:['doctor']}];assert.equal(proposals('report-initial',{}, {},excluded).contact_count,'0');for(const status of ['inaktiv','nicht bewilligt','abgelehnt'])assert.equal(proposals('report-initial',{benefits:[{benefitName:'Pflegegeld',status,monthly:'100.00'}]}).care_allowance,'');
});
test('AP15 report mapping: explicit document targets, legacy day parsing and internal approval note stay in their fields',()=>{
 const docs=[{date:'01.09.2026',reportRelevant:true,reportSummary:'Jahreskontakt',reportTargets:['annual.contact_description'],topicCodes:['social_situation'],note:'Intern'},{date:'2026-09-02',reportRelevant:true,reportSummary:'Schluss',reportTargets:['closing.changes_since_last']},{date:'2026-09-03',reportRelevant:true,reportSummary:'Sozial',topicCodes:['social_situation']}];
 assert.deepEqual(proposals('report-annual_assets',{}, {},docs),{contact_description:'Jahreskontakt',other_report:''});assert.equal(proposals('report-closing',{}, {},docs).changes_since_last,'Schluss');assert.equal(proposals('report-initial',{}, {},docs).social_notes,'Sozial');
 const v=proposals('report-court_approval',{approvals:[{id:'original',category:'Geschäft',matter:'Vorgang',wille:'Zustimmung',decisionDate:'2026-09-01',note:'Nur Arbeitsnotiz'}]},{meta:{approvalId:'legacy:original'}});
 assert.equal(v.ca_art,'Geschäft');assert.equal(v['ca_begruendung.promptNotes'],'Nur Arbeitsnotiz');assert.equal(v.ca_begruendung,undefined);
});
test('AP15 report protection: cleared, reviewed, manually changed and unsupported values are never auto-reclaimed',()=>{
 const report={fields:{health_notes:{value:'',cleared:true},care_level:{value:'',reviewed:true},goals:{value:'Eigen',source:'manual'},resources:{value:{legacy:'opaque'}},housing_notes:{value:'Verändert'},treating_doctors:{value:'Alt'}},__sfCareOrigins:{housing_notes:{source:'care-report',value:'Ursprünglich'},treating_doctors:{source:'care-report',value:'Alt'}}};
 const p=careReportProposals('report-initial',{},report,[]);for(const key of ['health_notes','care_level','goals','resources','housing_notes'])assert.equal(p.find(p=>p.key===key)?.protected,true,key);assert.equal(p.find(p=>p.key==='treating_doctors')?.protected,false);assert.equal(reportProjection(report,'report-initial').values.goals,'Eigen');
 assert.throws(()=>proposals('report-initial',{healthInfo:null}),status(503));assert.throws(()=>proposals('report-initial',{socialNetwork:new Array(501).fill({})}),status(422));assert.equal(careReportProposals('report-initial',{healthInfo:{notes:'X'.repeat(8000)}},{},[]).find(p=>p.key==='health_notes')?.tooLong,true);
 const c={caseId,section:'report-initial',entry:'',action:'prefill',expectedRevision:1,mutationId:randomUUID(),changes:{previewHash:'a'.repeat(64)}};assert.equal(parseCareCommand(c).action,'prefill');for(const bad of [{...c,changes:{health_notes:'inject'}},{...c,changes:{}},{...c,section:'health-master'},{...c,entry:'0'}])assert.throws(()=>parseCareCommand(bad),status(422));
});
test('AP15 document proposals resolve legacy calendar dates and block unclear dates only for matching period selections',()=>{
 const report={meta:{periodFrom:'2024-02-01',periodTo:'2024-02-29'}};
 const entry={reportRelevant:true,reportTargets:['initial.social_notes'],reportSummary:'Freigegeben',date:'2024-02-29'};
 const read=(r:Record<string,unknown>)=>proposals('report-initial',{},report,[{...entry,...r}]).social_notes;
 for(const date of ['29.2.2024','2024-2-29','2024-02-29T23:59:59+01:00','2024-02-29T15:00'])assert.equal(read({date}),'Freigegeben');
 for(const date of ['2024-3-1','2024-1-31','1.3.2024'])assert.equal(read({date}),'');
 for(const date of [undefined,'','ungeklärt','2024-02-30','2024-2-30','2024-02-29Tinvalid','2024-02-29T25:00'])assert.throws(()=>read({date}),status(503));
 assert.throws(()=>read({occurredAt:'2024-02-30'}),status(503));
 assert.equal(read({occurredAt:'2024-03-01T00:01:00+02:00'}),'');
 assert.equal(read({date:'unbekannt',reportTargets:['annual.other_report']}),'');
 assert.equal(read({date:'2024-01-15',reportTargets:'initial.social_notes',topicCodes:'contact'}),'');
 assert.equal(read({date:'2024-3-1',reportTargets:['closing.changes_since_last'],topicCodes:'contact'}),'');
 assert.equal(read({date:'unbekannt',reportTargets:['closing.changes_since_last'],topicCodes:'contact'}),'');
 assert.equal(read({topicCodes:'contact'}),'Freigegeben');
 assert.throws(()=>read({reportTargets:[],topicCodes:'contact'}),status(503));
 assert.throws(()=>read({reportTargets:'initial.social_notes'}),status(503));
 assert.equal(read({date:'unbekannt',reportRelevant:false}),'');
 assert.equal(proposals('report-initial',{}, {},[{...entry,date:undefined}]).social_notes,'Freigegeben');
});
test('AP15 normalized report persistence: preview-bound writes, preservation, authorization, replay and atomic failure',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool));
 await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[{healthInfo:{notes:'Quelle A'},person:{address:'Teststraße'},unknown:{keep:false}},caseId]);
 const docId=randomUUID();await db.pool.query('INSERT INTO poc_documentation(case_id,id,data) VALUES($1,$2,$3)',[caseId,docId,{date:'2026-09-01',reportRelevant:true,reportSummary:'Dokumentation A',reportTargets:['initial.social_notes'],note:'NIEMALS INTERN'}]);
 const read=()=>service.read('editor',caseId,'report-initial');
 const command=async(action:CareCommand['action'],changes:CareCommand['changes']={})=>{const page=await read();return {caseId,section:page.section,entry:'',action,expectedRevision:page.revision,mutationId:randomUUID(),changes:action==='prefill'?{previewHash:page.proposalToken!}:changes};};
 const stored=async()=>(await db.pool.query('SELECT c.data,c.revision,r.data report FROM poc_cases c LEFT JOIN poc_care_reports r ON r.case_id=c.id AND r.section=$2 WHERE c.id=$1',[caseId,'report-initial'])).rows[0];
 await t.test('read exposes bounded proposals without internal metadata; direct runtime writes and cross-case reads fail',async()=>{
  const p=await read();assert.equal(p.record?.values.health_notes,null);assert.match(p.proposalToken!,/^[0-9a-f]{64}$/);assert.doesNotMatch(JSON.stringify(p),/NIEMALS INTERN|unknown/);
  assert.equal((await service.read('reader',caseId,'report-initial')).canWrite,false);await assert.rejects(service.read('reader',otherCaseId,'report-initial'),status(404));await assert.rejects(service.change('reader',await command('prefill')),status(403));await assert.rejects(db.writerPool.query("INSERT INTO poc_care_reports(case_id,section,data) VALUES($1,'report-initial','{}')",[caseId]));
  await assert.rejects(db.writerPool.query('SELECT * FROM poc_apply_care($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',['editor',caseId,1,'report-initial','','change',{health_notes:'wrong'},randomUUID(),randomUUID(),'manual']));
 });
 await t.test('normalized documentation changes invalidate the preview even when case revision is unchanged',async()=>{
  const c=await command('prefill'),before=await stored();await db.pool.query("UPDATE poc_documentation SET revision=revision+1,data=jsonb_set(data,'{reportSummary}','\"Dokumentation B\"') WHERE case_id=$1 AND id=$2",[caseId,docId]);
  await assert.rejects(service.change('editor',c),status(412));assert.deepEqual(await stored(),before);await assert.rejects(service.receipt('editor',caseId,c.mutationId),status(404));
 });
 await t.test('reviewed preview is persisted once with a durable receipt, history, audit and no case report duplicate',async()=>{
  const c=await command('prefill'),r=await service.change('editor',c);assert.deepEqual(await service.change('editor',c),r);const value=await stored();assert.equal(value.report.fields.health_notes.value,'Weitere Gesundheitshinweise: Quelle A');assert.match(value.report.fields.social_notes.value,/Dokumentation B/);assert.equal(value.data.reports,undefined);assert.deepEqual(value.data.unknown,{keep:false});assert.equal((await service.history('editor',caseId,'report-initial'))[0].source,'care-report');assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_audit WHERE mutation_id=$1',[c.mutationId])).rows[0].n,1);
  await assert.rejects(service.change('editor',{...c,changes:{previewHash:'0'.repeat(64)}}),status(409));
 });
 await t.test('manual clear, reviewed fields and nested extras survive later source updates',async()=>{
  await service.change('editor',await command('change',{health_notes:''}));await db.pool.query("UPDATE poc_care_reports SET data=jsonb_set(data,'{fields,registered_address}',(data#>'{fields,registered_address}')||'{\"reviewed\":true,\"extra\":false}')||'{\"historical\":{\"keep\":null}}' WHERE case_id=$1",[caseId]);
  const c=await command('prefill');await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{healthInfo,notes}','\"Quelle C\"'),revision=revision+1 WHERE id=$1",[caseId]);await assert.rejects(service.change('editor',c),status(412));
  const p=await read();assert.equal(p.proposals!.find(p=>p.key==='health_notes')!.protected,true);assert.equal(p.proposals!.find(p=>p.key==='registered_address')!.protected,true);
  await db.pool.query("UPDATE poc_documentation SET data=jsonb_set(data,'{reportSummary}','\"Dokumentation C\"') WHERE case_id=$1 AND id=$2",[caseId,docId]);await service.change('editor',await command('prefill'));const value=await stored();assert.equal(value.report.fields.health_notes.value,'');assert.equal(value.report.fields.health_notes.cleared,true);assert.equal(value.report.fields.registered_address.extra,false);assert.deepEqual(value.report.historical,{keep:null});assert.match(value.report.fields.social_notes.value,/Dokumentation C/);
 });
 await t.test('period validation and downstream failure roll back the entire report mutation',async()=>{
  const before=await stored();await assert.rejects(service.change('editor',await command('change',{'meta.periodFrom':'2026-10-01','meta.periodTo':'2026-09-01'})),status(422));assert.deepEqual(await stored(),before);
  const c=await command('change',{goals:'Eigene Ziele'});await db.pool.query("CREATE FUNCTION ap15_report_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic'; END $$; CREATE TRIGGER ap15_report_fail BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION ap15_report_fail()");
  try{await assert.rejects(service.change('editor',c));assert.deepEqual(await stored(),before);assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_care_history WHERE mutation_id=$1',[c.mutationId])).rows[0].n,0);await assert.rejects(service.receipt('editor',caseId,c.mutationId),status(404));}finally{await db.pool.query('DROP TRIGGER ap15_report_fail ON poc_outbox; DROP FUNCTION ap15_report_fail()');}await service.change('editor',c);
 });
 await t.test('an in-flight documentation writer commits before the locked preview is rechecked',async()=>{
  const c=await command('prefill'),writer=await db.pool.connect();let completion:Promise<unknown>|undefined;
  try{await writer.query('BEGIN');await writer.query("UPDATE poc_documentation SET data=jsonb_set(data,'{reportSummary}','\"Concurrent source\"') WHERE case_id=$1 AND id=$2",[caseId,docId]);
   completion=assert.rejects(service.change('editor',c),status(412));let locked=false;
   for(let i=0;i<100;i++){const result=await db.pool.query("SELECT 1 FROM pg_stat_activity WHERE query LIKE 'SELECT public.poc_lock_care_report_source%' AND wait_event_type='Lock'");if(result.rowCount){locked=true;break;}await new Promise(r=>setTimeout(r,10));}
   assert.equal(locked,true,'Report writer must wait for the documentation source lock');await writer.query('COMMIT');await completion;
  }finally{await writer.query('ROLLBACK');writer.release();await completion;}
 });
 await t.test('malformed source prevents prefill but does not hide saved report text or its history',async()=>{
  const previous=(await stored()).data;await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{socialNetwork}','null') WHERE id=$1",[caseId]);
  const p=await read();assert.match(p.proposalError!,/unbekanntes Format/);assert.equal(p.proposalToken,undefined);assert.equal(p.record!.values.goals,'Eigene Ziele');assert.ok((await service.history('editor',caseId,'report-initial')).length);
  await service.change('editor',await command('change',{measures:'Eigene Maßnahme'}));assert.equal((await read()).record!.values.measures,'Eigene Maßnahme');await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[previous,caseId]);
 });
 await t.test('invalid documentation date blocks a bounded stale prefill without changing saved report or issuing a receipt',async()=>{
  await service.change('editor',await command('change',{'meta.periodFrom':'2026-09-01','meta.periodTo':'2026-09-30'}));
  const c=await command('prefill'),before=await stored();
  const date=async(v:string)=>db.pool.query("UPDATE poc_documentation SET data=jsonb_set(data,'{date}',to_jsonb($3::text)) WHERE case_id=$1 AND id=$2",[caseId,docId,v]);
  await date('2026-09-31');
  const p=await read();assert.match(p.proposalError!,/Datum/);assert.equal(p.proposalToken,undefined);assert.deepEqual(p.proposals,[]);
  assert.equal(p.record!.values.goals,'Eigene Ziele');await assert.rejects(service.change('editor',c),status(503));
  assert.deepEqual(await stored(),before);await assert.rejects(service.receipt('editor',caseId,c.mutationId),status(404));
  await date('2026-09-01');assert.ok((await read()).proposalToken);
 });
 await t.test('long proposals are not truncated and rejected before mutation',async()=>{
  await db.pool.query("UPDATE poc_documentation SET data=jsonb_set(data,'{reportSummary}',to_jsonb(repeat('L',8100))) WHERE case_id=$1 AND id=$2",[caseId,docId]);const p=await read();assert.equal(p.proposals!.find(p=>p.key==='social_notes')!.tooLong,true);const before=await stored();await assert.rejects(service.change('editor',await command('prefill')),status(422));assert.deepEqual(await stored(),before);
 });
});
