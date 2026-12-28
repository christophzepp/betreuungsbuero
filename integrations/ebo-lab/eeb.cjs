'use strict';
// Nach smoke.cjs über stdin im isolierten Bürocontainer ausführen:
// docker compose exec -T office node - < eeb.cjs
// Beide Laufzettel liegen bereits im Status ready vor. Der Abruf der Testkopie
// gehört zur Automatik, ihr 15-Minuten-Abstand bleibt unangetastet.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash,randomUUID,X509Certificate}=require('node:crypto');
const {setTimeout:wait}=require('node:timers/promises');
const {PDFDocument}=require('@cantoo/pdf-lib');
const {buildXJustiz,parseXJustiz}=require('./src/modules/ebo/xjustiz');
const {pack,unpack}=require('./src/modules/ebo/bundle');

const root='http://127.0.0.1:8935/api';
const office='DE.Test.Buero',court='DE.Test.Gericht';
const xmlName='xjustiz_nachricht.xml',pdfName='Laborbeschluss.pdf';
const date='2026-04-30';
const hash=b=>createHash('sha256').update(b).digest('hex');
let phase='Laborkonfiguration';

async function login() {
  assert.equal(process.env.EBO_LAB,'isolated-test');
  assert.equal(process.env.EBO_LAB_DIRECTORY,'/run/secrets/directory');
  assert.equal(process.env.EBO_LAB_TOKEN_FILE,'/run/secrets/osci');
  assert.equal(process.env.DB_PATH,'/app/state/database/betreuungsbuero.sqlite3');
  const lab=JSON.parse(fs.readFileSync('/app/runtime-secrets/labor-konto.json','utf8'));
  assert.equal(lab.username,'ebo-lab-synthetic');
  assert.ok(lab.password&&lab.output&&lab.inbox&&lab.proof,'Zuerst smoke.cjs abschließen.');
  phase='Laboranmeldung';
  const response=await fetch(root+'/login',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username:lab.username,password:lab.password,mode:'online'})});
  assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie').split(';')[0];
  const uid=String((await response.json()).user.id);
  async function api(route,body,status=200,binary=false) {
    const res=await fetch(root+'/ebo'+route,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{cookie,'Content-Type':'application/json','X-Ebo-User':uid},body:body?JSON.stringify(body):undefined});
    assert.equal(res.status,status,route+' HTTP '+res.status+' erwartet '+status);
    return binary?Buffer.from(await res.arrayBuffer()):res.json();
  }
  phase='OSCI-Dienst und Profil aus smoke.cjs';
  const state=await api('/');
  assert.equal(state.canSend,false);
  assert.equal(state.labEnabled,true);
  assert.equal((await api('/control')).health,'ready');
  assert.ok(state.jobs.some(j=>j.id===lab.output&&j.state==='collected'&&j.inboxId===lab.inbox&&
    j.messageId===lab.proof&&j.simulation===true&&j.sent===false));
  assert.equal(state.safeStatus.consented,true);
  assert.equal(state.profile.fromSafeId,office);
  assert.equal(state.profile.from,'Laborbüro');
  return {api,profileRevision:state.profile.revision};
}

async function fixture(complete) {
  const messageId=randomUUID();
  // Synthetischer Hinlauf im 3.6.2-Format mit eindeutigen Instanzverweisen.
  const xml=buildXJustiz({messageId,createdAt:date+'T09:00:00Z',from:'Amtsgericht Bonn',to:'Laborbüro',
    toSafeId:office,ownRef:'LAB XVII 1/26',otherRef:'LAB 2/26',subject:'Laboranforderung eEB',
    files:[pdfName],documentClasses:['007']})
    .replace('<tns:sonstige>Amtsgericht Bonn</tns:sonstige>',
      '<tns:gericht listVersionID="3.7"><code>R3201</code></tns:gericht>')
    .replace('</tns:informationen>','<tns:auswahl_verweisGrunddaten><tns:ref.instanznummer>2</tns:ref.instanznummer>'+
      '</tns:auswahl_verweisGrunddaten></tns:informationen>')
    .replace('</tns:verfahrensdaten>','<tns:instanzdaten><tns:instanznummer>2</tns:instanznummer>'+
      '<tns:auswahl_instanzbehoerde><tns:gericht listVersionID="3.7"><code>R3201</code></tns:gericht></tns:auswahl_instanzbehoerde>'+
      '<tns:telekommunikation><tns:telekommunikationsart><code>008</code></tns:telekommunikationsart>'+
      '<tns:verbindung>'+court+'</tns:verbindung></tns:telekommunikation></tns:instanzdaten></tns:verfahrensdaten>')
    .replace('</tns:datei>','</tns:datei><tns:ruecksendungEEB.erforderlich>true</tns:ruecksendungEEB.erforderlich>');
  const files=[{name:xmlName,bytes:Buffer.from(xml)}];
  if(complete){
    const pdf=await PDFDocument.create();
    pdf.addPage().drawText('Synthetische eEB-Probe im isolierten Labor.');
    files.push({name:pdfName,bytes:Buffer.from(await pdf.save())});
  }
  return {messageId,sourceHash:hash(files[0].bytes),file:{name:'Labor.zip',base64:pack(files).toString('base64')}};
}

async function waitForProof(api,id) {
  for(let i=0;i<100;i++){
    const job=(await api('/')).jobs.find(j=>j.id===id);
    assert.ok(job&&job.simulation===true&&job.sent===false);
    if(['ready','collected'].includes(job.state))return job;
    assert.ok(['queued','working'].includes(job.state),'Laborauftrag im Zustand '+job.state);
    await wait(1000);
  }
  throw Error('Zeitüberschreitung im OSCI-Labor.');
}

async function checkArchive(bytes,message,job) {
  const files=await unpack([{name:'Pruefung.zip',bytes}]);
  const content=name=>files.find(f=>f.name===name&&!f.original).bytes;
  const manifest=JSON.parse(content('Manifest.json'));
  assert.equal(manifest.sent,false);
  assert.equal(manifest.message.id,message.id);
  assert.equal(manifest.job.messageId,job.messageId);
  assert.equal(manifest.message.files.length,1);
  for(const f of [...manifest.message.files,...manifest.evidence]) {
    const data=content(f.archiveName||f.name);
    assert.equal(data.length,f.size);
    assert.equal(hash(data),f.sha256);
  }
  const xml=content(manifest.message.files[0].archiveName);
  const meta=parseXJustiz(xml);
  assert.equal(meta.messageType,'2200007');
  assert.equal(meta.messageId,message.messageId);
  assert.equal(meta.replyTo,message.replyTo);
  assert.deepEqual(meta.eeb,message.eeb);
  assert.equal(hash(xml),message.files[0].sha256);
  const report=JSON.parse(content('OSCI-Test.json'));
  assert.ok(report.demo===true&&report.sent===false);
  assert.equal(report.messageId,job.messageId);
  assert.equal(report.xjustizId,meta.messageId);
  assert.deepEqual(report.files,[{bytes:xml.length,sha256:hash(xml)}]);
  assert.equal(report.creation,job.creation);
  assert.equal(report.reception,job.reception);
  assert.ok(Date.parse(report.creation)<=Date.parse(report.reception));
  assert.equal(hash(new X509Certificate(content('Test-Manager.der')).raw),report.roles.manager);
  // Der Java-Dienst prüft die Signaturen. Hier unabhängig die Zuordnung
  // der archivierten MIME-Belege zur jeweiligen OSCI-Test-ID kontrollieren.
  for(const [name,kind] of [['Test-Eingang.mime','responseToStoreDelivery'],['Test-Abholung.mime','responseToFetchProcessCard']]){
    const mime=content(name).toString('utf8');
    assert.ok(mime.includes(kind)&&mime.includes('SupplierSignature'));
    // OSCI überträgt die Nachrichten-ID Base64-kodiert, Zeitstempel mit Offset.
    const field=key=>mime.split('<osci:'+key+'>')[1]?.split('</osci:'+key+'>')[0];
    assert.equal(field('MessageId'),Buffer.from(job.messageId).toString('base64'));
    const time=key=>Date.parse(field(key)?.match(/<osci:Plain>([^<]+)<\/osci:Plain>/)?.[1]);
    assert.equal(time('Creation'),Date.parse(report.creation));
    if(kind==='responseToFetchProcessCard')assert.equal(time('Reception'),Date.parse(report.reception));
    else assert.equal(field('Reception'),undefined);
  }
}

async function run({api,profileRevision},positive) {
  const label=positive?'Empfangsbekenntnis':'Störungsmeldung';
  phase=label+' · Import';
  const sample=await fixture(positive);
  const {message:entry,duplicate}=await api('/import',{files:[sample.file]});
  assert.equal(duplicate,false);
  assert.equal(entry.messageId,sample.messageId);
  assert.equal(entry.fromSafeId,court);
  assert.equal(entry.toSafeId,office);
  const path='/messages/'+entry.id+'/eeb';
  const preview=await api(path);
  assert.deepEqual(preview.eebFiles,[pdfName]);
  assert.deepEqual(preview.missing,positive?[]:[pdfName]);
  phase=label+' · Freigabe und Bezug';
  const body={revision:preview.revision,profileRevision,confirm:true};
  if(!positive)await api(path,{...body,receivedOn:date},422);
  const choice=positive?{receivedOn:date}:{reasonCode:'2',reason:'Synthetische Anlage fehlt'};
  const {message,source}=await api(path,{...body,...choice});
  assert.equal(source.eebReplyId,message.id);
  assert.equal(message.replyId,entry.id);
  assert.equal(message.replyTo,sample.messageId);
  assert.equal(message.eebSource.sha256,sample.sourceHash);
  assert.deepEqual(message.eeb,{...choice,representative:false});
  assert.equal(message.fromSafeId,office);
  assert.equal(message.toSafeId,court);
  assert.equal(message.toCourtCode,'R3201');
  assert.deepEqual(message.files.map(f=>f.name),[xmlName]);
  phase=label+' · Testtransport';
  const out='/messages/'+message.id;
  const {job}=await api(out+'/lab',{revision:message.revision,profileRevision,confirmTest:true});
  assert.equal(job.state,'queued');
  const proof=await waitForProof(api,message.id);
  phase=label+' · Ausgangsarchiv';
  await checkArchive(await api(out+'/archive',{revision:message.revision,confirm:true},200,true),message,proof);
  console.log('PASS '+label+' · XJustiz 2200007, Testadressierung, OSCI-Eingang und Abholung im Archiv');
  return proof.messageId;
}

async function main(){
  const context=await login();
  const yes=await run(context,true);
  const no=await run(context,false);
  assert.notEqual(yes,no);
}
main().catch(e=>{console.error('FEHLER · '+phase+' · '+e.message);process.exitCode=1;});
