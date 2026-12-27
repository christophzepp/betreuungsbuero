'use strict';
const {test,before,after,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-notes-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.db'),
  DOCUMENTS_DATA_ROOT:path.join(root,'files'),ENCRYPTION_KEY:randomBytes(32).toString('hex')});
const db=require('../src/database');
const service=require('../src/modules/notes/service');
const transport=require('../src/integrations/notes/transport');
const providers=require('../src/integrations/notes');
const {plain,validMarkup,literal}=require('../src/modules/notes/markdown');
const barrier=require('../src/middleware/application-write-barrier');
const express=require('express'),app=express();
const demo=require('../src/modules/demo/data-identities').DEMO_CASES[0].id;
const credentials={revision:'',url:'https://cloud.example.org',username:'alpha',secret:'synthetic-secret'};
const markdown='## Anliegen\n\n**Frist**\n\n- Antrag';
const original={date:'2026-03-10',detail:'Interner Titel',note:'Rohnotiz geheim',freeDetail:plain(markdown),
  photos:[{id:'intern'}],noteMarkup:{freeDetail:{mode:'rich',markdown},note:{markdown:'Rohnotiz geheim'}}};
let server,origin,calls,remote;
before(async()=>{
  app.use(express.json(),(req,res,next)=>{
    const actor=Number(req.get('Actor')||1);
    req.session={userId:actor,mode:actor===4?'demo':actor===5?'local':'online',isDemo:actor===4,isAdmin:true};next();
  });
  app.use('/api/note-backups',require('../src/modules/notes/routes'));
  app.use('/api/cases',require('../src/modules/cases/routes'));
  server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s))});
  origin='http://127.0.0.1:'+server.address().port+'/api/note-backups/';
  const rights=JSON.stringify({online:{viewCases:true,editCases:true,manageCredentials:true}});
  for(let id=1;id<=5;id++)db.prepare('INSERT INTO users (id,username,password_hash,is_admin,active,allow_online,is_demo,permissions_json) VALUES(?,?,?, ?,1,1,?,?)')
    .run(id,'test'+id,'x',Number(id===1),Number(id===4),id===3?'{}':rights);
  db.prepare('INSERT INTO cases(id,label,owner_user_id) VALUES(?,?,2)').run('case','Private Akte');
  db.prepare('INSERT INTO cases(id,label,owner_user_id) VALUES(?,?,2)').run('other','Zweite Akte');
  db.prepare('INSERT INTO cases(id,label,owner_user_id) VALUES(?,?,1)').run(demo,'Test');
});
after(async()=>{if(server)await new Promise(r=>server.close(r));db.close();fs.rmSync(root,{recursive:true,force:true})});
beforeEach(t=>{
  db.exec(`DELETE FROM note_case_folders; DELETE FROM case_doku_entries; DELETE FROM user_settings_overrides;
    DELETE FROM case_access; DELETE FROM audit_log; UPDATE cases SET owner_user_id=2 WHERE id IN ('case','other')`);
  for(const [id,cid] of [['one','case'],['two','case'],['three',demo]])db.prepare('INSERT INTO case_doku_entries(id,case_id,data_json,updated_by) VALUES(?,?,?,2)').run(id,cid,JSON.stringify(original));
  calls=[];remote=[];
  t.mock.method(transport,'request',async(cfg,{path,method='GET',body,beforeWrite,ifMatch,query})=>{
    if (method!=='GET') beforeWrite();
    calls.push({path,method,body,ifMatch});
    if(path==='/settings')return {notesPath:'Notes',fileSuffix:'.md'};
    if(path==='/folders')return {items:[{id:'f'.repeat(32),title:'Büro',is_shared:0}],has_more:false};
    if(path==='/notes' && method==='GET')return query?.category ? remote.filter(r=>r.category===query.category):remote;
    if(path==='/folders/'+cfg.folderId+'/notes')return {items:remote.filter(r=>r.parent_id===cfg.folderId)};
    if(path==='/notes' && method==='POST'){
      const id=body.id||remote.length+1;
      const item={id,...body,etag:'v1',updated_time:5,is_shared:0};remote.push(item);return item;
    }
    const item=remote.find(r=>path==='/notes/'+r.id);
    if(method==='PUT'){assert.equal(item.etag,ifMatch);Object.assign(item,body,{etag:'v2'})}
    return item||null;
  });
});
async function api(url,body,method=body?'POST':'GET',actor=2,site='same-origin'){
  const r=await fetch(origin+url,{method,headers:{'Content-Type':'application/json',Actor:String(actor),'Sec-Fetch-Site':site},body:JSON.stringify(body)});
  return {status:r.status,...await r.json()};
}
const connect=(actor=2)=>api('connections/nextcloud',credentials,'PUT',actor);
async function approval(automatic=true,name='nextcloud',actor=2) {
  const snapshot=await api('entries/one',undefined,'GET',actor);
  return {revision:snapshot.revision,destinationRevision:snapshot.destinations[name].revision,confirm:true,automatic};
}
const link=()=>db.prepare('SELECT * FROM note_backup_links WHERE entry_id=?').get('one');
function change(freeDetail,actor=2,extra={}){
  db.prepare("UPDATE case_doku_entries SET data_json=?, updated_by=? WHERE id='one'").run(JSON.stringify({...original,freeDetail,...extra}),actor);
}
const tick=async()=>{db.exec('UPDATE note_backup_links SET due=0 WHERE due IS NOT NULL');await service.tick()};
const writes=()=>calls.filter(x=>x.method!=='GET');
test('Markdown und Klartext bleiben getrennt, Änderungen im Altsystem übernehmen keine veralteten Formatierungen',()=>{
  assert.equal(plain(markdown),'Anliegen\n\nFrist\n\n- Antrag');
  assert.equal(plain('3. **Drei**\n4. Vier\n   - Unterpunkt'),'3. Drei\n\n4. Vier\n\n  - Unterpunkt');
  assert.equal(validMarkup(original,'freeDetail'),markdown);
  assert.equal(validMarkup({...original,freeDetail:'geändert'},'freeDetail'),null);
  const old='1. **Alt**\n# Nummer 2 (45 €)';
  assert.equal(plain(literal(old)),old);
  assert.equal(literal('z.B. am 01.05. für 2.350,99 € (netto)!'),'z.B. am 01.05. für 2.350,99 € (netto)!');
  for(const line of ['&copy;', '1) Alt', '---','* Betrag','[Quelle](https://beispiel.de)','<https://beispiel.de>','> Zitat'])assert.equal(plain(literal(line)),line);
});
test('Nur eigenes Online-Konto mit aktuellen Rechten. Gespeicherte Zugangsdaten verlassen den Server nicht',async()=>{
  for(const id of [3,4,5])assert.equal((await connect(id)).status,403);
  assert.equal((await api('connections/nextcloud',credentials,'PUT',2,'cross-site')).status,403);
  assert.equal(calls.length,0);
  const config=await connect();assert.ok(config.configured);
  const status=await api('connections');
  assert.equal(status.nextcloud.username,'alpha');
  assert.ok(!JSON.stringify(status).includes(credentials.secret));
  assert.ok(!db.prepare('SELECT value_encrypted FROM user_settings_overrides').get().value_encrypted.includes(credentials.secret));
  assert.equal((await api('connections',undefined,'GET',1)).nextcloud.configured,false);
  const target={...credentials,secret:'',revision:config.revision,url:'https://other.invalid'};
  assert.equal((await api('connections/nextcloud/test',target)).status,400);
  assert.equal(calls.length,1);
  assert.equal((await api('entries/three')).status,403);
  db.exec("UPDATE cases SET owner_user_id=1;INSERT INTO case_access(case_id,user_id,level) VALUES('case',2,'read')");
  assert.equal((await api('entries/one')).status,403);
  assert.equal((await api('entries/one',undefined,'GET',1)).status,200);
});
test('Explizite Freigabe und genaue Vorschau. Kein Rohtext, Aktenname, Titel oder Anhang. Bestätigung bleibt gebunden',async()=>{
  await connect();
  const preview=await api('entries/one');
  assert.equal(preview.markdown,markdown);
  assert.ok(!/Interner Titel|geheim|photos|Private Akte/.test(JSON.stringify(preview)));
  const body=await approval();
  assert.equal((await api('entries/one/nextcloud',{...body,confirm:false})).status,409);
  assert.equal((await api('entries/two/nextcloud',body)).status,409);
  assert.equal(writes().length,0);
  assert.equal((await api('entries/one/nextcloud',body)).ok,true);
  assert.equal(remote[0].content,markdown);
  assert.ok(!/Interner Titel|geheim|photos|Private Akte|synthetic-secret/.test(JSON.stringify(remote)));
  assert.equal((await api('entries/one/nextcloud',body)).ok,true);
  assert.equal(writes().length,1);
  assert.equal(link().auto,1);
  change('Zweiter Stand');
  assert.equal((await api('entries/one/nextcloud',body)).status,409);
  await tick();assert.equal(remote[0].content,'Zweiter Stand');assert.equal(writes()[1].ifMatch,'v1');
  change('Neue Fassung',1);await tick();assert.equal(link().error_code,'REVIEW');assert.equal(link().auto,0);
  assert.equal(writes().length,2);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM audit_log').all()).includes('Anliegen'));
});
test('Eigene Aktualisierung überlebt Fotoänderung, Konto- oder Rechteentzug stoppt vor dem Schreiben',async t=>{
  await connect();
  assert.ok((await api('entries/one/nextcloud',await approval())).ok);
  change('Änderung');change('Änderung',1,{photos:[]});await tick();assert.equal(remote[0].content,'Änderung');
  change('Dritter Stand');
  const real=providers.backupNote;
  t.mock.method(providers,'backupNote',async(...args)=>{
    db.exec("UPDATE cases SET owner_user_id=1 WHERE id='case'");
    return real(...args);
  });
  await tick();assert.equal(link().auto,0);assert.equal(link().error_code,'ACCESS');assert.equal(writes().length,2);
});
test('Joplin-Ziel fest gebunden, Automatik ausschaltbar, fremder Zielwechsel erfordert Bestätigung',async()=>{
  const cfg={revision:'',url:'http://127.0.0.1:41184',secret:'test-token'};
  const list=await api('connections/joplin/folders',cfg);assert.equal(list.folders[0].title,'Büro');
  const result=await api('connections/joplin',cfg,'PUT');assert.equal(result.folderId,'f'.repeat(32));
  const body=await approval(true,'joplin');
  assert.equal((await api('entries/one/joplin',body)).ok,true);
  assert.equal((await api('entries/one/joplin/pause',body)).ok,true);
  change('Neuer Stand');await tick();assert.equal(writes().length,1);
  const move={...cfg,url:'https://notes.example.org',revision:result.revision};
  assert.equal((await api('connections/joplin',move,'PUT')).status,409);
  assert.ok((await api('connections/joplin',{...move,replace:true},'PUT')).configured);
  assert.equal(link(),undefined);
  assert.equal((await api('entries/one/joplin',body)).status,409);
  assert.equal(remote.length,1);
});
test('Wiederanlauf nach unbestätigter Neuanlage schreibt keine zweite Kopie',async t=>{
  await connect();
  const body=await approval();
  const method=providers.backupNote;
  t.mock.method(providers,'backupNote',async(...args)=>{
    await method(...args);
    throw Object.assign(Error('internes Geheimnis'),{code:'UNCERTAIN'});
  });
  const result=await api('entries/one/nextcloud',body);
  assert.equal(result.status,409);assert.ok(!result.error.includes('Geheimnis'));
  assert.ok(JSON.parse(link().receipt).pending);assert.equal(link().auto,0);
  providers.backupNote.mock.restore();
  assert.ok((await api('entries/one/nextcloud',body)).ok);
  assert.equal(writes().length,1);assert.ok(link().last_ok);
  db.exec("DELETE FROM case_doku_entries WHERE id='one'");assert.equal(link(),undefined);assert.equal(remote.length,1);
});
test('Externe Änderung bleibt erhalten. Erst nach geprüfter Zuordnung darf eine neue Kopie entstehen',async()=>{
  await connect();
  const body=await approval();
  const path='entries/one/nextcloud';
  assert.ok((await api(path,body)).ok);
  remote[0].content='Extern geändert';remote[0].etag='v3';
  assert.equal((await api(path,body)).code,'CONFLICT');
  const {linkRevision}=(await api('entries/one')).destinations.nextcloud;
  assert.ok(linkRevision);
  const unlink=values=>api(path+'/unlink',{...body,linkRevision,...values});
  for(const fields of [{linkRevision:'falsch'},{confirm:false},{destinationRevision:'alt'},{revision:'falsch'}]){
    assert.equal((await unlink(fields)).status,409);
  }
  assert.ok(link());
  assert.ok((await unlink()).ok);assert.equal(link(),undefined);
  await tick();assert.equal(writes().length,1);
  assert.ok((await api(path,body)).ok);
  assert.equal(remote.length,2);
  assert.equal(remote[0].content,'Extern geändert');
  assert.equal((await unlink()).status,409);
});
test('Parallele Klicks, Abmeldung des Ziels und automatischer Abgleich während Gesamtsicherung',async t=>{
  await connect();
  const body=await approval();
  let resolve,start;
  const wait=new Promise(r=>resolve=r),begun=new Promise(r=>start=r);
  const original=providers.backupNote;
  t.mock.method(providers,'backupNote',async(...args)=>{start();await wait;return original(...args)});
  const first=api('entries/one/nextcloud',body);await begun;
  try {
    assert.equal((await api('entries/one/nextcloud',body)).status,409);
    assert.equal((await api('connections/nextcloud',{revision:body.destinationRevision},'DELETE')).status,409);
  } finally { resolve(); }
  assert.ok((await first).ok);change('Fortsetzung');
  const handle=await barrier.begin('Test');
  try { await tick();assert.equal(writes().length,1); } finally {handle.release();}
  await tick();assert.equal(writes().length,2);
  assert.equal((await api('connections/nextcloud',{revision:body.destinationRevision},'DELETE')).ok,true);
  assert.equal(link(),undefined);assert.equal(remote.length,1);
});

const cloudPath='cases/case/nextcloud', clipPath='cases/case/joplin', otherPath='cases/other/nextcloud';
const folderId='Akte/A-17';
const assign=async(path,folder,revision)=>api(path,{revision:revision??(await api(path)).revision,folderId:folder,confirm:true},'PUT');

test('Persönliche Ordnerwahl gilt pro Akte und Dienst, beendet Freigaben nur dort und schützt offene Vorschauen',async()=>{
  const config=await connect();
  const original=await approval();
  assert.ok((await api('entries/one/nextcloud',original)).ok);
  const old=await api(cloudPath);
  assert.equal(old.mapped,false);assert.equal(old.linkCount,1);
  assert.equal((await api(cloudPath,{revision:old.revision,folderId},'PUT')).status,400);
  assert.equal((await assign(otherPath,folderId,old.revision)).status,409);
  assert.equal(link().auto,1);
  const selected=await assign(cloudPath,folderId);
  assert.equal(selected.status,200);assert.equal(selected.folderTitle,folderId);assert.ok(selected.mapped);
  assert.equal(selected.linkCount,0);assert.equal(link(),undefined);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM note_case_folders').all()).includes(folderId));
  assert.equal((await api(cloudPath,undefined,'GET',1)).configured,false);
  assert.equal((await api(cloudPath+'/folders',{revision:old.revision})).status,409);
  assert.equal((await api('entries/one/nextcloud',original)).status,409);
  assert.equal((await assign(otherPath,'akte/a-17')).code,'USED_FOLDER');
  assert.equal((await api('entries/one')).destinations.nextcloud.folderTitle,folderId);
  const fresh=await approval();
  assert.ok((await api('entries/one/nextcloud',fresh)).ok);
  assert.equal(remote.length,2);assert.equal(remote[1].category,folderId);
  assert.equal((await assign(cloudPath,folderId)).linkCount,1);
  change('Nur in verbundener Kategorie');await tick();
  assert.equal(remote[1].content,'Nur in verbundener Kategorie');
  assert.equal(remote[0].content,markdown);
  assert.equal((await assign(otherPath,'Andere')).status,200);
  assert.equal(link().auto,1);
  assert.equal((await assign(cloudPath,'',selected.revision)).status,409);
  assert.equal((await assign(cloudPath,'')).mapped,false);
  assert.equal(link(),undefined);
  assert.equal((await api(otherPath)).folderId,'Andere');
  assert.equal((await api('entries/one/nextcloud',original)).status,409);
  assert.equal((await api('connections/nextcloud',{revision:config.revision},'DELETE')).status,200);
  assert.equal(db.prepare('SELECT count(*) AS n FROM note_case_folders').get().n,0);
  assert.equal(remote.length,2);
});
test('Die Standardablage lässt sich weder anderen Fällen unterschieben noch als aktives Sammelziel umwidmen',async()=>{
  await connect();
  const old=await approval();
  assert.ok((await api('entries/one/nextcloud',old)).ok);
  assert.equal((await assign(otherPath,'Betreuungsbuero')).code,'SHARED_DEFAULT');
  await assign(cloudPath,folderId);
  assert.equal((await assign(otherPath,'Betreuungsbuero')).status,200);
  const result=await assign(cloudPath,'');
  assert.equal(result.blocked,true);
  assert.equal((await api('entries/one')).destinations.nextcloud.blocked,true);
  assert.equal((await api('entries/one/nextcloud',await approval())).code,'USED_FOLDER');
  assert.equal(writes().length,1);
  assert.equal((await assign(cloudPath,folderId)).blocked,false);
});
test('Externe Notizvorschau erfordert Fallwahl und kopiert weder Inhalte noch Dateiverweise oder Anmeldedaten in die Akte',async()=>{
  await connect();
  const before=db.prepare('SELECT * FROM case_doku_entries').all(),old=await api(cloudPath);
  const external={id:71,category:folderId,title:'Externes Gespräch',content:'**Text** aus Nextcloud',modified:1577836800,etag:'privat'};
  remote.push(external,{...external,id:72,category:'Anderer Fall',title:'Anderer Titel'}, {...external,id:73,category:'Offen',isShared:true});
  assert.equal((await api(cloudPath+'/notes',{revision:old.revision})).code,'NO_FOLDER');
  const folders=await api(cloudPath+'/folders',{revision:old.revision});
  assert.deepEqual(folders.folders.map(f=>f.id),['Akte/A-17','Anderer Fall']);
  assert.ok(!JSON.stringify(folders).includes(external.title));
  const {revision}=await assign(cloudPath,folderId);
  const {notes}=await api(cloudPath+'/notes',{revision});
  assert.deepEqual(notes,[{id:'71',title:external.title,modified:'2020-01-01T00:00:00.000Z'}]);
  const preview=id=>api(cloudPath+'/preview',{revision,id});
  const result=await preview('71');
  assert.equal(result.markdown,external.content);
  assert.match(result.sourceKey,/^[a-f0-9]{64}$/);assert.match(result.sourceRevision,/^[a-f0-9]{64}$/);
  assert.equal((await preview('71')).sourceRevision,result.sourceRevision);
  assert.ok(!JSON.stringify(result).includes(external.etag));
  assert.equal((await preview('72')).code,'EXTERNAL_NOTE');
  assert.equal((await preview('../notes')).status,400);
  external.content='Extern bearbeitet';
  const changed=await preview('71');
  assert.equal(changed.sourceKey,result.sourceKey);assert.notEqual(changed.sourceRevision,result.sourceRevision);
  remote.shift();
  assert.equal((await preview('71')).code,'EXTERNAL_NOTE');
  assert.deepEqual(db.prepare('SELECT * FROM case_doku_entries').all(),before);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM audit_log').all()).includes(external.title));
  assert.equal(writes().length,0);assert.equal(link(),undefined);
});
test('Joplin-Mapping übersteht Token-Erneuerung. Wechsel des Kontos entfernt alle Ordner und stoppt die Automatik',async()=>{
  const cfg={revision:'',url:'http://127.0.0.1:41184',secret:'test-token'};
  const config=await api('connections/joplin',cfg,'PUT');
  assert.equal((await assign(clipPath,'e'.repeat(32))).status,400);
  const selected=await assign(clipPath,'f'.repeat(32));
  assert.equal(selected.folderTitle,'Büro');
  assert.ok((await api('entries/one/joplin',await approval(true,'joplin'))).ok);
  const {revision}=await api(clipPath);
  const listing=await api(clipPath+'/notes',{revision});
  assert.equal(listing.notes.length,1);
  const body={revision,id:listing.notes[0].id};
  assert.equal((await api(clipPath+'/preview',body)).markdown,markdown);
  const renewed=await api('connections/joplin',{...cfg,secret:'erneuert',revision:config.revision},'PUT');
  assert.equal((await api(clipPath)).mapped,true);assert.ok(link().auto);
  assert.equal((await api(clipPath+'/preview',body)).status,409);
  assert.ok((await api('connections/joplin',{...cfg,revision:renewed.revision,url:'https://new.example.org',replace:true},'PUT')).configured);
  assert.equal((await api(clipPath)).mapped,false);assert.equal(link(),undefined);
  assert.equal(writes().length,1);
});
test('Keine externen Daten ohne aktuelle Schreibrechte einschließlich Entzug während des Abrufs',async t=>{
  await connect();
  const {revision}=await assign(cloudPath,folderId);
  for(const actor of [3,4,5])assert.equal((await api(cloudPath,undefined,'GET',actor)).status,403);
  for(const id of ['unbekannt',demo])assert.equal((await api('cases/'+id+'/nextcloud',undefined,'GET',1)).status,403);
  assert.equal((await api(cloudPath+'/notes',{revision},'POST',2,'cross-site')).status,403);
  t.mock.method(providers,'previewNote',async()=>{
    db.exec("UPDATE cases SET owner_user_id=1 WHERE id='case'");
    return {title:'Unberechtigt',markdown:'Privat'};
  });
  const result=await api(cloudPath+'/preview',{revision,id:'71'});
  assert.equal(result.status,403);
  assert.ok(!JSON.stringify(result).includes('Unberechtigt'));
  const n=calls.length;
  assert.equal((await api(cloudPath+'/folders',{revision})).status,403);
  assert.equal((await assign(cloudPath,'',revision)).status,403);
  assert.equal(calls.length,n);
});
test('Geänderte Zuordnungen oder eine andere Konto-Sicherung lösen keine unbestätigten Übertragungen aus',async()=>{
  const settings=require('../src/modules/settings/user-settings');
  await connect();
  await assign(cloudPath,folderId);
  await assign(otherPath,'Andere');
  const account=settings.getOverrideRaw(2,'notes.nextcloud');
  const row=db.prepare("SELECT folder_encrypted FROM note_case_folders WHERE case_id='case'").get();
  const replace=db.prepare("UPDATE note_case_folders SET folder_encrypted=? WHERE case_id='case'");
  replace.run(db.prepare("SELECT folder_encrypted FROM note_case_folders WHERE case_id='other'").get().folder_encrypted);
  assert.equal((await api(cloudPath)).status,409);
  replace.run(row.folder_encrypted);
  assert.ok((await api('entries/one/nextcloud',await approval())).ok);
  settings.setOverride(2,'notes.nextcloud',{...account,destination:'anderes-ziel'});
  assert.equal((await api(cloudPath)).status,409);
  change('Änderung');await tick();
  assert.equal(link().auto,0);assert.equal(writes().length,1);
  settings.setOverride(2,'notes.nextcloud',account);
  assert.equal((await assign(cloudPath,'')).mapped,false);
  assert.ok((await api('entries/one/nextcloud',await approval())).ok);
  settings.setOverride(2,'notes.nextcloud',{...account,destination:'anderes-ziel'});
  change('Weitere Änderung');await tick();
  assert.equal(link().auto,0);assert.equal(writes().length,2);
  db.exec("UPDATE case_doku_entries SET case_id='other' WHERE id='one'");
  assert.equal(link(),undefined);
});
test('Parallele Übernahme derselben externen Fassung erzeugt je Fall nur einen Eintrag, spätere Fassungen bleiben getrennt',async()=>{
  await connect();
  const {revision}=await assign(cloudPath,folderId);
  remote.push({id:42,title:'Neue Notiz',category:folderId,content:'Erster Stand'});
  async function draft(){
    const {sourceKey,sourceRevision,markdown}=await api(cloudPath+'/preview',{revision,id:'42'});
    return {data:{freeDetail:markdown,noteImport:{provider:'nextcloud',sourceKey,sourceRevision}}};
  }
  const first=await draft();
  const path='../cases/case/doku-entries';
  const results=await Promise.all([api(path,first),api(path,first)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  assert.equal(results.find(r=>r.status===409).code,'duplicate_note_import');
  const id=results.find(r=>r.status===201).id;
  assert.equal((await api(path+'/'+id,{data:{freeDetail:'Lokal geändert'}},'PUT')).status,200);
  assert.equal((await api(path,first)).status,409);
  remote[0].content='Extern geändert';
  assert.equal((await api(path,await draft())).status,201);
  const local=db.prepare('SELECT data_json FROM case_doku_entries WHERE id=?').get(id);
  assert.equal(JSON.parse(local.data_json).freeDetail,'Lokal geändert');
  assert.equal(JSON.parse(local.data_json).noteImport.sourceRevision,first.data.noteImport.sourceRevision);
  assert.equal(writes().length,0);
});
