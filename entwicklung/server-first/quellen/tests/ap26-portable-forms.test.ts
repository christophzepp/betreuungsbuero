import {initialWork,draft} from '@betreuungsbuero/offline/model';
import {pack,unpack,upgrade,suggestedName} from '../apps/portable/transport.ts';
import {decodeTranscript} from '../apps/portable/transcript.ts';
import {formPdf} from '../apps/portable/form-pdf.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {careSections} from '@betreuungsbuero/contracts/care';
import {initialDraft,freezeDraft,parseFormDraft} from '@betreuungsbuero/offline/draft-state';
import {initialCaseDraft,parseCaseDraft} from '@betreuungsbuero/offline/case-draft';
import {initialCareDraft,parseCareDraft,careDraftOperations,type CareDraft} from '@betreuungsbuero/offline/care-draft';
import {DraftRecovery,type RecoveryPorts} from '@betreuungsbuero/offline/draft-recovery';
import {DraftController} from '@betreuungsbuero/offline/draft-controller';
import {createVault} from '@betreuungsbuero/offline/vault-crypto';
import type {Envelope,Scope} from '@betreuungsbuero/offline/vault-model';
import {openFormFile,changeFormFile,captureFormFile,formRestriction,returnChanges} from '@betreuungsbuero/offline/portable';
import {inspectFiles} from '../apps/portable/preflight.ts';

const origin='https://buero.invalid',password='synthetische Passphrase',caseId=crypto.randomUUID();
const grantedUntil=new Date(Date.now()+3600000).toISOString();
const session={installationId:crypto.randomUUID(),actor:'editor',draftRecoveryAllowed:true,csrf:'current',
  offlinePolicy:{allowed:true,revision:1,grantedUntil,reason:'',hours:1}};
const scope:Scope={origin,installationId:session.installationId,actor:session.actor,deviceId:crypto.randomUUID(),mode:'form-draft',lease:[grantedUntil,1]};
function memory(){
  let stored:Envelope|null=null;
  const ports:RecoveryPorts={read:async()=>stored,persist:async()=>true,
    write:async(_slot,value,expected)=>{assert.deepEqual(expected,stored);stored=value;}};
  return ports;
}
const fresh=()=>initialDraft({kind:'health',caseId,entryId:null},4,{note:'Alt'});
test('AP13/26 office export, portable edit, authenticated import and explicit submit preserve the original revision',async()=>{
  const work=fresh(),ports=memory(),recovery=new DraftRecovery(origin,session,work.target,ports);
  const original=await recovery.export(work,password),opened=await openFormFile(JSON.stringify(original),password);
  const changed=await changeFormFile(opened,{note:'Neu – synthetisch'});
  assert.equal(changed.work.pending,null);assert.equal(changed.work.sequence,1);
  assert.deepEqual(changed.work.base,work.base);assert.deepEqual(changed.envelope.scope,original.scope);
  assert.equal(changed.envelope.vaultId,original.vaultId);assert.equal(changed.envelope.generation,original.generation+1);
  assert(!JSON.stringify(changed.envelope).includes('synthetisch'));
  let writes=0,reads=0;
  const controller=new DraftController(work,session,recovery,()=>{},{
    session:async()=>session,current:async()=>{reads++;return {values:work.base,revision:4};},
    send:async w=>{writes++;assert.equal(w.pending!.revision,4);return {caseId,revision:5,mutationId:w.pending!.id,status:'committed',committedAt:new Date().toISOString()};}});
  await controller.restore(password,changed.envelope);
  assert.equal(controller.local,true);assert.equal(controller.work.values.note,'Neu – synthetisch');assert.equal(reads,1);assert.equal(writes,0);
  await controller.save();assert.equal(writes,1);assert.equal(controller.work.revision,5);
  await assert.rejects(new DraftRecovery(origin,session,work.target,ports).restore(password,changed.envelope),/verdrängen/);
  await assert.rejects(new DraftRecovery(origin,{...session,draftRecoveryAllowed:false},work.target,memory()).restore(password,changed.envelope),/nicht freigegeben/);
  await assert.rejects(new DraftRecovery(origin,session,{...work.target,caseId:crypto.randomUUID()},memory()).restore(password,changed.envelope),/anderen Zugang/);
});
test('AP14/26 care drafts use the existing catalogue and only include actual changes in their command',async()=>{
  const work=initialCareDraft({caseId,kind:'care',section:'person',entryId:''},7,{firstName:'Alt',lastName:'Unverändert\r\nbleiben'});
  const recovery=new DraftRecovery<CareDraft>(origin,session,work.target,memory(),parseCareDraft);
  const file=await recovery.export(work,password),opened=await openFormFile(JSON.stringify(file),password);
  await assert.rejects(changeFormFile(opened,{title:'nicht im Export'}));
  const next=await changeFormFile(opened,{firstName:'Neu'});
  const restored=await recovery.restore(password,next.envelope);
  assert.equal(restored.values.lastName,work.values.lastName);
  assert.deepEqual(careDraftOperations.freeze(restored).pending!.changes,{firstName:'Neu'});
  for(const section of careSections){
    const target={...work.target,section:section.id,entryId:section.list?'new:'+crypto.randomUUID():''};
    const values=Object.fromEntries(section.fields.map(f=>[f.key,'']));
    assert.deepEqual(initialCareDraft(target,7,values).values,values);
  }
});
test('AP14/26 case title and reference stay editable without allowing archive changes',async()=>{
  const draft=initialCaseDraft({caseId,kind:'case',create:false},1,{title:'Ausgang',archived:false,fileNumber:'A1'});
  const vault=await createVault(draft,scope,password,parseCaseDraft);
  await assert.rejects(changeFormFile(vault,{archived:true}));
  const next=await changeFormFile(vault,{title:'Änderung',fileNumber:'A2'});
  assert.deepEqual((await openFormFile(JSON.stringify(next.envelope),password)).work.values,{title:'Änderung',archived:false,fileNumber:'A2'});
});
test('AP12/26 pending, historical and expired drafts remain readable and resist writes, mismatched origins fail',async()=>{
  for(const [work,lease] of [[fresh(),undefined],[fresh(),['2000-01-01T00:00:00Z',1]],[freezeDraft(fresh()),scope.lease]] as const){
    const s={...scope};if(lease)s.lease=[...lease];else delete s.lease;
    const vault=await createVault(work,s,password,parseFormDraft),v=await openFormFile(JSON.stringify(vault.envelope),password);
    assert.ok(formRestriction(v));await assert.rejects(changeFormFile(v,{note:'Neu'}));
  }
  const v=await createVault(fresh(),scope,password,parseFormDraft);
  await assert.rejects(openFormFile(JSON.stringify({...v.envelope,scope:{...scope,origin:'https://anderes.invalid'}}),password),/Passphrase/);
});
test('AP25/26 preflight identifies diverging branches, unsupported versions and duplicates without displaying content',async()=>{
  const base=await createVault(fresh(),scope,password,parseFormDraft);
  const file=(value:unknown)=>new File([JSON.stringify(value)],'geheimer Dateiname.json');
  const siblings=await Promise.all(['Eins','Zwei'].map(note=>changeFormFile(base,{note})));
  const report=await inspectFiles([file(base.envelope),...siblings.map(s=>file(s.envelope)),file({format:33})],password);
  assert.match(report[0],/Mehrere Fassungen/);for(const r of report.slice(1,3))assert.match(r,/Abweichende Dateien/);
  assert.match(report[3],/Unbekannte Dateifassung/);assert.doesNotMatch(report.join(''),/geheimer|Eins|Zwei/);
  assert.match((await inspectFiles([file(base.envelope),file(base.envelope)],password))[0],/Bytegleiche/);
  await assert.rejects(inspectFiles(Array(11).fill(file(null)),password),/zehn/);
});

test('AP24/26 transport verifies all files and keeps exact original bytes without reissuing offline access',async()=>{
  const base=await createVault(fresh(),scope,password,parseFormDraft);
  const target={...fresh().target,caseId:crypto.randomUUID()};
  const other=await createVault(initialDraft(target,3,{note:'Zweite Notiz'}),scope,password,parseFormDraft);
  const file=(value:unknown)=>new File([JSON.stringify(value,null,2)],'Dateiname privat.json');
  const files=[file(base.envelope),file(other.envelope)],data=await pack(files,password);
  assert(!/Dateiname privat|Zweite Notiz/.test(await data.text()));
  const opened=await unpack(data,password);assert.equal(opened.records.length,2);
  for(const [i,record] of opened.records.entries()){
    assert.equal(new TextDecoder().decode(record.bytes),await files[i].text());
    assert.deepEqual(record.scope.lease,scope.lease);
  }
  await assert.rejects(unpack(data,'Sicher ein anderer Schlüssel'),/Passphrase/);
  const damaged=new Uint8Array(await data.arrayBuffer());damaged[damaged.length-10]^=1;
  await assert.rejects(unpack(new Blob([damaged]),password),/verändert/);
  await assert.rejects(unpack(data.slice(0,data.size-1),password),/verändert/);
  await assert.rejects(unpack(new Blob([data,'?']),password),/Paketende/);
  await assert.rejects(pack([files[0],files[0]],password),/Mehrere Fassungen/);
  const foreign=await createVault(fresh(),{...scope,actor:'foreign'},password,parseFormDraft);
  await assert.rejects(pack([files[1],file(foreign.envelope)],password),/Zugangs/);
});
test('AP14/26 transcript decode is strict and PDF selection never pulls in notes by default',()=>{
  const bytes=(value:string)=>new TextEncoder().encode(value);
  assert.equal(decodeTranscript(bytes('Zeile\r\nNächste')),'Zeile\nNächste');
  for(const v of [bytes(' \n'),bytes('\0'),bytes('X'.repeat(8001)),new Uint8Array([0xff])])assert.throws(()=>decodeTranscript(v));
  const work=initialDraft({kind:'documentation',caseId,entryId:crypto.randomUUID()},3,
    {note:'Vertraulich',freeDetail:'Öffentlich',reportRelevant:false,topicCodes:[],reportTargets:[]});
  for(const selection of [[],['note','note'],['history']])assert.throws(()=>formPdf(work,selection));
  const result=formPdf(work,['freeDetail']);assert.equal(result.sections.length,1);
  assert.equal(result.sections[0][1],'Öffentlich');assert(!JSON.stringify(result).includes('Vertraulich'));
});

test('AP13/26 a valid capture remains rescuable after lease expiry and ignores subsequent changes',async t=>{
  const vault=await createVault(fresh(),scope,password,parseFormDraft);
  const fields={note:'Vor Fristende'},captured=captureFormFile(vault,fields);
  fields.note='Später';
  t.mock.method(Date,'now',()=>Date.parse(grantedUntil)+1);
  assert.throws(()=>captureFormFile(vault,fields),/abgelaufen/);
  const rescued=await captured();
  assert.deepEqual((await openFormFile(JSON.stringify(rescued.envelope),password)).work.values,{note:'Vor Fristende'});
});
test('AP26 return preview distinguishes the prior value from an explicit deletion',()=>{
  const note=initialWork({caseId,title:'Beispielfall',note:'Bisher',revision:4,canWrite:true});
  assert.deepEqual(returnChanges(note),[]);
  assert.deepEqual(returnChanges(draft(note,'')),[{label:'Gesundheitsnotiz',before:'Bisher',after:''}]);
});

async function minimalPackage(mode:'expired'|'pending'|'valid'='valid'){
  const source=await createVault(mode==='pending'?freezeDraft(fresh()):fresh(),
    mode==='expired'?{...scope,lease:['2000-01-01T00:00:00Z',1]}:scope,password,parseFormDraft);
  const original=await pack([new File([JSON.stringify(source.envelope)],'formular.json')],password);
  const {sha256,records}=await unpack(original,password);
  return {original,sha256,parent:records[0].item.sha256};
}

test('AP24/26 mixed encrypted office files and attachments survive v1 to v2 and subsequent additions without changing leases',async()=>{
  const base=await createVault(fresh(),scope,password,parseFormDraft);
  const other=await createVault(initialCareDraft({caseId:crypto.randomUUID(),kind:'care',section:'person',entryId:''},5,
    {lastName:'Zweite Person'}),scope,password,parseCareDraft);
  const selected=[base,other].map(v=>new File([JSON.stringify(v.envelope,null,2)],'Privat.json'));
  const original=await pack(selected,password),v1=await unpack(original,password);
  assert.equal(v1.version,1);assert.equal(v1.source,null);
  const parent=v1.records[0].item.sha256,second=v1.records[1].item.sha256;
  const audio=new File([new Uint8Array([0,5,11,245]),'Vertraulicher Inhalt'],'Privates Gespräch.webm');
  const paper=new File(['Inhalt als Text'],'Transkript.txt');
  const bundle=await upgrade(original,password,v1.sha256,[{parent,file:audio}]);
  const v2=await unpack(bundle,password);assert.equal(v2.version,2);assert.equal(v2.source,v1.sha256);
  const updated=await upgrade(bundle,password,v2.sha256,[{parent:second,file:paper}]);
  assert.doesNotMatch(await updated.text(),/Gespräch|Vertraulicher|Inhalt|Transkript|Zweite Person/);
  const verified=await unpack(updated,password);
  assert.equal(verified.source,v2.sha256);
  assert.deepEqual(verified.records.map(r=>r.item),v1.records.map(r=>r.item));
  assert.deepEqual(verified.attachments.map(a=>a.link.parent),[parent,second]);
  for(const [index,f] of [audio,paper].entries()){
    const item=verified.attachments[index];
    assert.equal(item.link.name,f.name);assert.deepEqual(item.bytes,new Uint8Array(await f.arrayBuffer()));
    assert.match(suggestedName(item.link),/^anhang-[0-9a-f]{16}\.(webm|txt)$/);
    assert.deepEqual(verified.records[index].scope.lease,scope.lease);
    assert.deepEqual(verified.records[index].bytes,new Uint8Array(await selected[index].arrayBuffer()));
  }
  const audit=(await inspectFiles([new File([updated],'privat.bbpack')],password)).join(' ');
  assert.match(audit,/Paketformat 2 .*2 Anhänge/);assert(audit.includes(v2.sha256));
  assert.doesNotMatch(audit,/Gespräch|Vertraulicher|Privat|privat|Inhalt|Transkript|Zweite Person/);
  assert(!audit.includes(caseId));
  const compare=async(a:Blob,b:Blob)=>(await inspectFiles([new File([a],'a.bbpack'),new File([b],'b.bbpack')],password))[0];
  assert.match(await compare(original,bundle),/Paketwechsel 1 → 2 geprüft/);
  assert.match(await compare(updated,bundle),/Paketwechsel 2 → 2 geprüft/);
  assert.match(await compare(original,updated),/nicht unmittelbar zusammen/);
  await assert.rejects(inspectFiles([selected[0],new File([bundle],'v2.bbpack')],password),/Ausgangspaket/);
});

test('AP24/26 fail closed on tampering, swapped attachments, fictitious versions, mismatched source and failed readback',async()=>{
  const {original,sha256,parent}=await minimalPackage();
  const first={parent,file:new File(['AAAA'],'1.txt')},second={parent,file:new File(['BBBB'],'2.txt')};
  const data=await upgrade(original,password,sha256,[first,second]),bytes=new Uint8Array(await data.arrayBuffer());
  await assert.rejects(upgrade(original,password,'0'.repeat(64),[]),/geändert/);
  await assert.rejects(unpack(data,'Sicher ein anderer Schlüssel'),/Passphrase/);
  const corrupt=bytes.slice();corrupt[corrupt.length-1]^=1;
  await assert.rejects(unpack(new Blob([corrupt]),password),/Anhang fehlt/);
  await assert.rejects(unpack(data.slice(0,-1),password),/Anhang fehlt/);
  await assert.rejects(unpack(new Blob([data,'?']),password),/Paketende/);
  await assert.rejects(unpack(new Blob(['BBPACK1\n',data.slice(8)]),password),/Paketfassung/);
  await assert.rejects(unpack(new Blob(['BBPACK3\n',data.slice(8)]),password),/Unbekannte/);
  await assert.rejects(unpack(new Blob([data.slice(0,-64),data.slice(-32),data.slice(-64,-32)]),password),/Anhang fehlt/);
  const audit=await inspectFiles([new File([corrupt],'alt.bbpack')],password);
  assert.equal(audit.length,1);assert.match(audit[0],/Paket nicht bestätigt/);
});

test('AP24/26 new attachments need matched, editable forms and enforce limits, simple names and unique contents',async()=>{
  const {original,sha256,parent}=await minimalPackage();
  const proposal=(name:string)=>({file:new File(['Notiz'],name),parent});
  const sample=proposal('A.txt');
  for(const name of ['../fremd.txt','Befehl.cmd','Befehl.exe\u202e.txt']){
    await assert.rejects(upgrade(original,password,sha256,[proposal(name)]),/Dateinamen/);
  }
  await assert.rejects(upgrade(original,password,sha256,[{...sample,parent:'0'.repeat(64)}]),/Offlinefreigabe/);
  await assert.rejects(upgrade(original,password,sha256,[sample,proposal('B.txt')]),/doppelt/);
  await assert.rejects(upgrade(original,password,sha256,[{parent,file:new File([''],'a.txt')}]),/leer/);
  await assert.rejects(upgrade(original,password,sha256,Array(11).fill(sample)),/zehn/);
  await assert.rejects(upgrade(original,password,sha256,[{parent,file:new File([new Uint8Array(20971521)],'a.jpg')}]),/20 MiB/);
  for(const status of ['expired','pending'] as const){
    const sample=await minimalPackage(status);
    await assert.rejects(upgrade(sample.original,password,sample.sha256,[{...proposal('memo.txt'),parent:sample.parent}]),/Offlinefreigabe/);
    const archive=await upgrade(sample.original,password,sample.sha256,[]);
    const returned=await unpack(archive,password);
    assert.equal(returned.version,2);assert.equal(returned.records[0].restricted,true);
    assert.equal(returned.records[0].item.sha256,sample.parent);
  }
});
