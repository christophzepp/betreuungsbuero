'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {hash}=require('../src/modules/ebo/exchange');
const {registration,CONSENT_VERSION}=require('../src/modules/ebo/safe');
const {compare}=require('../scripts/qa-ebo-report.cjs');
const {localReport}=require('../src/modules/ebo/report');
const {reportHtml}=require('../src/modules/ebo/report-html');
const {inspectFiles}=require('../src/modules/ebo/formats');
const {currentProfile}=require('../src/modules/ebo/xjustiz');

const messageId=randomUUID();
const roles=Object.fromEntries(['originator','author','reader','addressee','manager','vhnSigner'].map(k=>[k,hash(k)]));
const files=['a','b','a'].map(name=>({bytes:Buffer.from(name)}));
const proof={demo:true,sent:false,messageId:'OSCI-DEMO-'+randomUUID(),xjustizId:messageId,roles,
  creation:'2026-03-01T04:05:06Z',reception:'2026-03-01T04:05:07Z',
  files:files.map(f=>({sha256:hash(f.bytes),bytes:f.bytes.length}))};

test('XJustiz-Stichtage berücksichtigen nur verwendete Codelisten und den Berliner Tageswechsel',()=>{
  const entry={createdAt:'2026-12-01T10:00:00Z',version:'3.6.2'};
  const court={...entry,toCourtCode:'R3201'};
  assert.equal(currentProfile(court,new Date('2026-12-30T22:59:59Z')),true);
  assert.equal(currentProfile(court,new Date('2026-12-30T23:00:00Z')),false);
  assert.equal(currentProfile({...entry,relatedCases:[{courtCode:'R3201'}]},new Date('2027-01-03T08:00:00Z')),false);
  assert.equal(currentProfile({...entry,eventCodes:['029']},new Date('2027-01-04T23:00:00Z')),false);
  assert.equal(currentProfile(entry,new Date('2027-04-29T21:59:59Z')),true);
  assert.equal(currentProfile(entry,new Date('2027-04-29T22:00:00Z')),false);
});

test('OSCI-Protokoll nur für das zugehörige synthetische Paket mit allen Anlagenduplikaten',()=>{
  const entry={messageId};
  assert.equal(compare(entry,[...files].reverse(),proof).messageId,proof.messageId);
  for(const invalid of [{demo:false},{sent:true},{xjustizId:randomUUID()},{messageId:'OSCI-DEMO-'+'-'.repeat(36)},
    {creation:'2026-02-31T02:03:04Z'},{reception:'2026-03-01T04:05:05Z'},{roles:{...roles,reader:roles.author}},
    {files:proof.files.slice(1)},{files:proof.files.map(f=>({...f,bytes:2}))}])
    assert.throws(()=>compare(entry,files,{...proof,...invalid}));
  assert.throws(()=>compare(entry,[files[0],files[1],files[1]],proof));
});

test('Zwei leere SAFE-IDs bestätigen keinen Absender und HTML gibt keine fremden Inhalte aktiv aus',async()=>{
  const from='Testbüro';
  const card=registration(null,{action:'save',name:from,street:'Musterweg',houseNumber:'1',postalCode:'10000',city:'Teststadt'});
  const safe=registration(card,{action:'consent',version:CONSENT_VERSION,confirm:true});
  const entry={kind:'prepared',messageId,files:[],from,fromSafeId:'',to:'<script>test()</script>',subject:'A & B'};
  const profile={safe,from,fromSafeId:''};
  const check=()=>localReport(entry,profile,()=>assert.fail(),()=>{});
  const report=await check();
  assert.equal(report.address.senderMatches,false);
  const html=reportHtml(report);
  assert.match(html,/&lt;script&gt;/);
  assert.doesNotMatch(html,/<script|Test-VHN|Lokal übereinstimmend/);
  assert.match(html,/Absender-ID aus Profil/);
  assert.match(html,/Kein amtlicher Prüfvermerk/);
  profile.fromSafeId=entry.fromSafeId='DE.TEST.123456';
  assert.equal((await check()).address.senderMatches,true);
  profile.fromSafeId='DE.TEST.987654';
  assert.equal((await check()).address.senderMatches,false);
});

test('Weitere Daten nach dem letzten PDF-Signaturbereich sind ein Hinweis, keine Signaturprüfung',async()=>{
  const {PDFDocument,PDFHexString,PDFName}=require('pdf-lib');
  const pdf=await PDFDocument.create();
  pdf.addPage();
  pdf.catalog.set(PDFName.of('Test'),pdf.context.obj({Type:'Sig',ByteRange:[0,10,20,30],Contents:PDFHexString.of('00')}));
  const bytes=Buffer.from(await pdf.save({useObjectStreams:false}));
  const str=bytes.toString('latin1');
  assert.match(str,/0 10 20 30/);
  const invalid=Buffer.from(str.replace('0 10 20 30','0 10 05 30'),'latin1');
  const files=[bytes,invalid].map(bytes=>({bytes,name:'Test.pdf'}));
  const observations=await inspectFiles(files,f=>f);
  assert.deepEqual(observations.map(o=>o.signatureRange),['trailing','invalid']);
  const r=await localReport({kind:'inbox',files:[files[0]],subject:'Test'}, {},f=>f,()=>{});
  assert.equal(r.qesVerified,false);
  assert.match(reportHtml(r),/folgen weitere Daten/);
});
