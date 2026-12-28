'use strict';
// Über stdin an "docker compose exec -T office node -" übergeben.
// Nur eine neue leere Laborinstanz oder deren vollständige Wiederherstellung.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomBytes,createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root='http://127.0.0.1:8935/api';
const secret='/app/runtime-secrets/labor-konto.json';
const qa='ebo-lab-synthetic';
const hash=data=>createHash('sha256').update(data).digest('hex');
const wait=n=>new Promise(r=>setTimeout(r,n));
async function main(){
  assert.equal(process.env.EBO_LAB,'isolated-test');
  assert.equal(process.env.DB_PATH,'/app/state/database/betreuungsbuero.sqlite3');
  assert.equal(process.env.EBO_LAB_DIRECTORY,'/run/secrets/directory');
  const db=require('./src/database');
  const restore=process.env.EBO_RESTORE_TEST==='1';
  const count=db.prepare('SELECT count(*) n FROM users').get().n;
  const password=randomBytes(28).toString('hex');
  let fixture;
  if(!count&&!restore) {
    fixture={username:qa,password};
    fs.writeFileSync(secret,JSON.stringify(fixture),{flag:'wx',mode:0o600});
    const {hashPassword}=require('./src/middleware/authentication');
    db.prepare('INSERT INTO users(username,password_hash,allow_online,is_admin) VALUES(?,?,1,1)').run(qa,await hashPassword(password));
  } else {
    assert.equal(count,1,'Abbruch außerhalb der Testinstanz');
    fixture=JSON.parse(fs.readFileSync(secret));
    assert.equal(fixture.username,qa);
  }
  const login=await fetch(root+'/login',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username:fixture.username,password:fixture.password,mode:'online'})});
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const uid=String((await login.json()).user.id);
  async function api(route,body,method=body?'POST':'GET',binary=false){
    const res=await fetch(root+'/ebo'+route,{method,headers:{cookie,'Content-Type':'application/json','X-Ebo-User':uid},
      body:body?JSON.stringify(body):undefined});
    if(!res.ok)throw Error(method+' '+route+' HTTP '+res.status+' '+(await res.text()).slice(0,200));
    return binary?Buffer.from(await res.arrayBuffer()):res.json();
  }
  let overview=await api('/control');
  assert.equal(overview.health,'ready');
  assert.equal(overview.dssEnabled,true);
  assert.equal((await api('/')).canSend,false);
  const archive=async(message)=>{
    const b=await api('/messages/'+message.id+'/archive',{revision:message.revision,confirm:true},'POST',true);
    const files=await require('./src/modules/ebo/bundle').unpack([{name:'archiv.zip',bytes:b}]);
    const file=name=>files.find(f=>f.name===name).bytes;
    const manifest=JSON.parse(file('Manifest.json'));
    for(const f of [...manifest.message.files,...manifest.evidence])assert.equal(hash(file(f.archiveName||f.name)),f.sha256);
    assert.ok(manifest.evidence.some(f=>f.name==='Test-Eingang.mime'));
    assert.ok(manifest.evidence.some(f=>f.name==='Test-Abholung.mime'));
    assert.ok(manifest.evidence.some(f=>f.name==='Test-Manager.der'));
    return manifest;
  };
  if(restore){
    const {messages,jobs}=await api('/');
    assert.ok(messages.some(m=>m.id===fixture.inbox&&m.simulation));
    const job=jobs.find(j=>j.id===fixture.output);
    assert.equal(job.state,'collected');
    assert.equal(job.messageId,fixture.proof);
    assert.equal(overview.control.certs[0].fingerprint,fixture.fingerprint);
    assert.equal(overview.control.auto,true);
    const {message}=await api('/messages/'+fixture.output);
    assert.equal(message.revision,fixture.revision);
    assert.ok(Object.values(message.signatureChecks)[0].signatures[0].integrity);
    const recovered=await archive(message);
    assert.deepEqual(recovered.evidence,fixture.evidence);
    await wait(6000);
    assert.equal((await api('/')).messages.length,messages.length);
    console.log('PASS Rücksicherung im neuen Projekt, Konto, Zertifikat, Testkopie, Zeitplan, DSS-Bericht, Archiv, kein doppelter Eingang');
    return;
  }
  const sample=JSON.parse(Buffer.from(process.env.EBO_SAMPLE,'base64'));
  const current=await api('/');
  const {profile}=await api('/profile',{revision:current.profile.revision,from:'Laborbüro',fromSafeId:'DE.Test.Buero'},'PUT');
  const card=JSON.parse(fs.readFileSync(process.env.EBO_LAB_DIRECTORY)).records[0].card;
  const saved=await api('/profile/safe',{revision:profile.revision,action:'save',...card},'PUT');
  const {profile:confirmed}=await api('/profile/safe',{revision:saved.profile.revision,action:'consent',version:saved.safeStatus.version,confirm:true},'PUT');
  if(!overview.control.certs.length) {
    overview=await api('/control',{revision:overview.control.revision,action:'watch',purpose:'Signatur',
      label:'Kurzlebiges Testzertifikat',data:sample.cert},'PUT');
  }
  const cert=overview.control.certs[0];
  assert.equal(cert.state,'urgent');
  fixture.fingerprint=cert.fingerprint;
  assert.ok((await api('/certificates/'+cert.id,null,'GET',true)).length>250);
  console.log('PASS Zertifikatsüberwachung und Abruf des öffentlichen Zertifikats');
  const submission={subject:'Laborprüfung',to:'Amtsgericht Bonn',toSafeId:'DE.Test.Gericht',toCourtCode:'R3201',
    otherRef:'neu',files:[{name:'Probe.pdf',base64:sample.pdf},{name:'Probe.pdf.p7s',base64:sample.sig}]};
  const {message:draft}=await api('/drafts',submission);
  const path='/messages/'+draft.id;
  const {message:prepared}=await api(path+'/prepare',{revision:draft.revision,confirm:true,profileRevision:confirmed.revision});
  const signature=prepared.files.find(f=>f.name.endsWith('p7s'));
  const {message}=await api(path+'/verify/'+signature.id,{revision:prepared.revision,confirm:true});
  const result=message.signatureChecks[signature.id];
  assert.equal(result.qesVerified,false);
  assert.equal(result.signatures[0].integrity,true);
  assert.ok(result.report.includes('SimpleReport'));
  console.log('PASS DSS prüft die abgesetzte Signatur im Container. Qualifikation offen.');
  const {job}=await api(path+'/lab',{revision:message.revision,profileRevision:confirmed.revision,confirmTest:true});
  assert.equal(job.state,'queued');
  async function waitFor(state) {
    for(let i=0;i<100;i++){
      const updated=(await api('/')).jobs.find(j=>j.id===message.id);
      if(updated.state===state)return updated;
      if(['error','retry','uncertain'].includes(updated.state))throw Error('Auftrag '+updated.state);
      await wait(1000);
    }
    throw Error('Zeitüberschreitung '+state);
  }
  const ready=await waitFor('ready');
  assert.equal(ready.sent,false);
  console.log('PASS OSCI-Test über Java-Dienst mit beiden Laufzetteln');
  await api('/control',{revision:overview.control.revision,action:'schedule',minutes:15,auto:true},'PUT');
  const complete=await waitFor('collected');
  const inbox=(await api('/messages/'+complete.inboxId)).message;
  assert.ok(inbox.simulation);
  assert.deepEqual(message.files.map(f=>f.sha256),inbox.files.map(f=>f.sha256));
  assert.equal((await api('/lab/pickup',{})).waiting,true);
  const out=await archive(message);
  const received=await archive(inbox);
  assert.equal(received.job.messageId,out.job.messageId);
  Object.assign(fixture,{output:message.id,revision:message.revision,inbox:inbox.id,proof:complete.messageId,evidence:out.evidence});
  fs.writeFileSync(secret,JSON.stringify(fixture),{mode:0o600});
  console.log('PASS Automatischer Abruf, 15-Minuten-Sperre, beide Originalbestände und sämtliche Archivprüfsummen');
}
main().catch(e=>{console.error(e.message,e.stack.split('\n')[1]);process.exitCode=1;});
