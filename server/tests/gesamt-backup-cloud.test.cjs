'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const Database=require('better-sqlite3');
const script=path.resolve(__dirname,'../tools/gesamt-backup.sh');

function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-cloud-check-'));
  const file=path.join(root,'büro mit leerzeichen.sqlite3'),target=path.join(root,'backup'),data=path.join(root,'data');
  fs.mkdirSync(target);fs.mkdirSync(data);
  const db=new Database(file);
  t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
  function run(options={}) {
    const result=spawnSync('bash',[script,'--db',file,'--data-dir',data,'--destination',target,
      '--allow-missing-recovery-images',...(options.args||[])],{encoding:'utf8',timeout:30000,
      env:{...process.env,ENCRYPTION_KEY:'',...options.env}});
    assert.ifError(result.error);
    return result;
  }
  return {root,db,file,target,run};
}

test('Externe Dateien sperren lokale Gesamtsicherung vor Staging, auch im Papierkorb und mit Ausnahmeoption',t=>{
  const {db,target,run}=fixture(t);
  db.exec("CREATE TABLE doc_files(id TEXT PRIMARY KEY,cloud_mount_id TEXT NOT NULL DEFAULT '',deleted_at TEXT DEFAULT '');"+
    "INSERT INTO doc_files(id,cloud_mount_id) VALUES('private-id','vertrauliches-ziel')");
  for(const deleted of ['', '2035-09-10']) {
    db.prepare('UPDATE doc_files SET deleted_at=?').run(deleted);
    const result=run();
    assert.equal(result.status,64,result.stderr);
    assert.match(result.stderr,/Gesamtsicherung gesperrt.+1 Datei.+Cloud-Verknüpfung/);
    assert.doesNotMatch(result.stdout+result.stderr,/vertrauliches-ziel|private-id|LOCAL_COMPLETE=1/);
    assert.deepEqual(fs.readdirSync(target),[]);
    assert.equal(db.prepare('SELECT count(*) n FROM doc_files').get().n,1);
  }
});

test('Cloud-Vorprüfung einer geschlossenen WAL-Datenbank erhält die Hauptdatei und übersieht keine Cloud-Dateien',t=>{
  const {db,file,run}=fixture(t);
  db.pragma('journal_mode=WAL');
  db.exec("CREATE TABLE doc_files(id TEXT,cloud_mount_id TEXT NOT NULL);INSERT INTO doc_files VALUES('a','extern')");
  db.close();
  const before=fs.readFileSync(file);
  assert.equal(fs.existsSync(file+'-wal'),false);
  const result=run();
  assert.equal(result.status,64,result.stderr);
  assert.match(result.stderr,/Gesamtsicherung gesperrt.+1 Datei.+Cloud-Verknüpfung/);
  assert.deepEqual(fs.readFileSync(file),before);
});

test('Altbestand und rein lokale Dateien passieren dieselbe Vorprüfung',t=>{
  const {db,run}=fixture(t);
  db.exec("CREATE TABLE doc_files(id TEXT PRIMARY KEY);INSERT INTO doc_files VALUES('local')");
  for(const schema of ['old','new']) {
    if (schema==='new') db.exec("ALTER TABLE doc_files ADD COLUMN cloud_mount_id TEXT NOT NULL DEFAULT ''");
    // Bewusst fehlender Zielmarker stoppt den Test unmittelbar nach der Vorprüfung.
    const result=run({args:['--require-marker']});
    assert.notEqual(result.status,0);
    assert.doesNotMatch(result.stderr,/Cloud/);
    assert.match(result.stderr,/marker|zielmarke|backup-ziel|Zielkennung/i);
  }
});

test('Zwischen Vorprüfung und SQLite-Kopie hinzugefügte Cloud-Datei verhindert die Veröffentlichung',t=>{
  const {root,db,file,target,run}=fixture(t);
  db.exec("CREATE TABLE doc_files(id TEXT PRIMARY KEY,cloud_mount_id TEXT NOT NULL DEFAULT '')");
  // Nur im Test den Zeitpunkt unmittelbar vor der echten .backup-Operation treffen.
  const real=spawnSync('sh',['-c','command -v sqlite3'],{encoding:'utf8'}).stdout.trim();
  const fake=path.join(root,'sqlite3');
  fs.writeFileSync(fake,`#!/usr/bin/env bash
set -eu
if [[ $# == 2 && $1 == -batch && $2 == "$TEST_DB" ]]; then
  "$TEST_SQLITE" "$TEST_DB" "INSERT INTO doc_files VALUES ('late','external')"
fi
exec "$TEST_SQLITE" "$@"
`,{mode:0o700});
  const result=run({env:{PATH:root+path.delimiter+process.env.PATH,TEST_SQLITE:real,TEST_DB:fs.realpathSync(file)}});
  assert.equal(result.status,64,result.stderr);
  assert.match(result.stderr,/Gesamtsicherung gesperrt.+1 Datei.+Cloud-Verknüpfung/);
  assert.equal(db.prepare("SELECT count(*) n FROM doc_files WHERE id='late'").get().n,1);
  assert.equal(fs.readdirSync(target).filter(file=>file.startsWith('Gesamtsicherung_') || file.startsWith('.gesamt-backup-stage-')).length,0);
  assert.doesNotMatch(result.stdout,/LOCAL_COMPLETE=1/);
});

const crypto=require('node:crypto');
const secrets=require('../src/security/crypto');
const {backup}=require('../tools/cloud-backup');
const cli=path.resolve(__dirname,'../tools/cloud-backup.js');
function cloudFixture(t, kinds=['webdav','onedrive','gdrive']) {
  const x=fixture(t);
  const old=process.env.ENCRYPTION_KEY;
  process.env.ENCRYPTION_KEY=crypto.randomBytes(32).toString('hex');
  t.after(()=>{ if(old===undefined) delete process.env.ENCRYPTION_KEY; else process.env.ENCRYPTION_KEY=old; });
  x.db.exec(`CREATE TABLE office_json(key TEXT PRIMARY KEY,data_json TEXT);
    CREATE TABLE doc_files(id TEXT PRIMARY KEY, area TEXT DEFAULT 'office',case_id TEXT DEFAULT '',cloud_mount_id TEXT NOT NULL DEFAULT '',size INTEGER,sha256 TEXT,deleted_at TEXT DEFAULT '');
    CREATE TABLE doc_mounts(id TEXT PRIMARY KEY, kind TEXT,config_json TEXT,enabled INTEGER DEFAULT 1);`);
  const objects=[];
  for(const [i,kind] of kinds.entries()){
    const id=crypto.randomUUID();
    const bytes=Buffer.from('vertraulich-und-nur-im-ram-'+i);
    const encrypted=secrets.sealDocument(bytes,id);
    const cfg={url:'https://dav.invalid/wurzel',username:'dav-test-user',passEnc:secrets.encrypt('passwort'),
      accessEnc:secrets.encrypt('zugriff'),accessBis:Date.now()+60000,refreshEnc:secrets.encrypt('nichterlaubt')};
    x.db.prepare('INSERT INTO doc_mounts(id,kind,config_json) VALUES(?,?,?)').run('mount-'+i,kind,JSON.stringify(cfg));
    x.db.prepare('INSERT INTO doc_files(id,cloud_mount_id,size,sha256,deleted_at) VALUES(?,?,?,?,?)').run(
      id,'mount-'+i,bytes.length,crypto.createHash('sha256').update(bytes).digest('hex'),i===0?'2030-01-03':'');
    objects.push({id,bytes,encrypted});
  }
  return {...x,objects,out:path.join(x.root,'cloud')};
}

test('Snapshot verbindet WebDAV, OneDrive und Drive. Offlineprüfung ohne Netzwerk und ohne Klartext',async t=>{
  const {file,out,objects}=cloudFixture(t);
  const before=fs.readFileSync(file);
  const fetch=async (url,options)=>{
    assert.equal(options.redirect,'manual');
    assert.equal(options.method,undefined);
    if(url.hostname==='dav.invalid'){
      assert.equal(options.headers.Authorization,'Basic '+Buffer.from('dav-test-user:passwort').toString('base64'));
      assert.equal(url.pathname,'/wurzel/Betreuungsbuero-Ablage-v1/'+objects[0].id+'.bb');
      return new Response(objects[0].encrypted);
    }
    if(url.hostname==='files.sharepoint.com'){
      assert.deepEqual(options.headers,{});
      return new Response(objects[1].encrypted);
    }
    assert.equal(options.headers.Authorization,'Bearer zugriff');
    if(url.hostname==='graph.microsoft.com'){
      assert.ok(url.pathname.endsWith('/'+objects[1].id+'.bb:/content'));
      return new Response(null,{status:302,headers:{location:'https://files.sharepoint.com/content'}});
    }
    assert.equal(url.hostname,'www.googleapis.com');
    if(url.searchParams.get('alt')==='media')return new Response(objects[2].encrypted);
    return Response.json({files:[{id:'cloudid'}]});
  };
  assert.equal(await backup(file,out,3,fetch),3);
  assert.deepEqual(fs.readFileSync(file),before);
  for(const {id,encrypted,bytes} of objects){
    const archived=fs.readFileSync(path.join(out,id+'.bb'));
    assert.deepEqual(archived,encrypted);
    assert.ok(!archived.includes(bytes));
  }
  const offline=async()=>{throw new Error('kein Netzwerk');};
  assert.equal(await backup(file,out,3,offline,true),3);
  const check=spawnSync(process.execPath,[cli,'verify',file,out,'3'],{encoding:'utf8'});
  assert.equal(check.status,0,check.stderr);
  assert.equal(check.stdout.trim(),'CLOUD_VERIFIED=3');
  fs.writeFileSync(path.join(out,objects[0].id+'.bb'),objects[1].encrypted);
  await assert.rejects(backup(file,out,3,offline,true));
  assert.equal(fs.readdirSync(out).length,3);
});

test('Fehler bei zweiter Datei, GCM, Größe, SHA, Anzahl, Verbindungsstatus und Zugriff brechen die Sicherung ab',async t=>{
  const {file,out,objects,db}=cloudFixture(t,['webdav','webdav']);
  const ok=async url=>new Response(objects.find(x=>url.pathname.endsWith(x.id+'.bb')).encrypted);
  let count=0;
  for(const fetch of [async url=>++count===2?new Response(null,{status:403}):ok(url),
    async()=>new Response(Buffer.alloc(objects[0].encrypted.length)),
    async()=>new Response(Buffer.alloc(objects[0].encrypted.length+1)),
    async()=>new Response(null,{status:302,headers:{location:'https://danger.invalid/'}})]){
    await assert.rejects(backup(file,out,2,fetch));
    assert.equal(fs.existsSync(out),false);
  }
  assert.equal(count,2);
  await assert.rejects(backup(file,out,1,ok));
  for (const sql of ["UPDATE doc_files SET sha256='wrong'","UPDATE doc_files SET size=size+1",
    'UPDATE doc_mounts SET enabled=0',"UPDATE doc_mounts SET kind='localdir'",
    "UPDATE doc_mounts SET config_json=json_set(config_json,'$.url','http://unsicher.invalid')"]){
    db.exec('BEGIN;'+sql+';COMMIT;');
    await assert.rejects(backup(file,out,2,ok));
    assert.equal(fs.existsSync(out),false);
    for(const obj of objects) db.prepare('UPDATE doc_files SET sha256=?,size=? WHERE id=?')
      .run(crypto.createHash('sha256').update(obj.bytes).digest('hex'),obj.bytes.length,obj.id);
    db.exec("UPDATE doc_mounts SET enabled=1,kind='webdav'");
  }
});

test('Abgelaufene Cloud-Tokens lösen weder Refresh noch andere Schreibzugriffe aus',async t=>{
  const {db,file,out}=cloudFixture(t,['onedrive']);
  db.exec("UPDATE doc_mounts SET config_json=json_set(config_json,'$.accessBis',0)");
  let count=0;
  await assert.rejects(backup(file,out,1,async()=>{count++;}));
  assert.equal(count,0);
  assert.equal(fs.existsSync(out),false);
});

test('Gesamtsicherung veröffentlicht nur verifizierte verschlüsselte Objekte im Manifest', t=>{
  const {file,db,objects,root,run,target}=cloudFixture(t,['webdav']);
  db.exec("UPDATE doc_files SET deleted_at='', area='case',case_id='case';"+
    "CREATE TABLE case_documents(id TEXT,case_id TEXT,size INTEGER);"+
    "CREATE TABLE doc_links(file_id TEXT,module TEXT,owner_id TEXT,slot TEXT,created_at TEXT);"+
    "INSERT INTO case_documents SELECT 'doc','case',size FROM doc_files;"+
    "INSERT INTO doc_links SELECT id,'case-document','doc','','' FROM doc_files;");
  const mock=path.join(root,'mock-fetch.cjs'),server=path.join(root,'server');
  fs.mkdirSync(server);
  fs.writeFileSync(path.join(server,'package.json'),'{"name":"test","version":"0.0.0"}');
  fs.mkdirSync(path.join(server,'src','database'),{recursive:true});
  fs.mkdirSync(path.join(server,'assets','templates'),{recursive:true});
  for(const name of ['package-lock.json','index.js','Dockerfile','docker-compose.yml','.env.example','.dockerignore','src/database/index.js','assets/templates/example','app.html']) {
    fs.writeFileSync(path.join(server,name),'{}');
  }
  fs.writeFileSync(mock,`global.fetch=async()=>new Response(Buffer.from(process.env.MOCK_CLOUD,'hex'));`);
  const execute=bytes=>run({args:['--server-dir',server,'--app-file',path.join(server,'app.html')],env:{
    ENCRYPTION_KEY:process.env.ENCRYPTION_KEY,NODE_OPTIONS:'--require='+mock,MOCK_CLOUD:bytes.toString('hex')
  }});
  const bad=execute(Buffer.alloc(objects[0].encrypted.length));
  assert.equal(bad.status,64,bad.stdout+bad.stderr);
  assert.match(bad.stderr,/Gesamtsicherung gesperrt/);
  assert.equal(fs.readdirSync(target).filter(file=>file.startsWith('Gesamtsicherung_')).length,0);
  const result=execute(objects[0].encrypted);
  assert.equal(result.status,0,result.stderr+result.stdout);
  const folder=path.join(target,fs.readdirSync(target).find(f=>f.startsWith('Gesamtsicherung_')));
  const instructions=fs.readFileSync(path.join(folder,'CLOUD-WIEDERHERSTELLUNG.txt'),'utf8');
  assert.match(instructions,/cloud-backup.js verify/);
  assert.ok(!instructions.includes(process.env.ENCRYPTION_KEY));
  const relative='cloud-wiederherstellung/'+objects[0].id+'.bb';
  assert.deepEqual(fs.readFileSync(path.join(folder,relative)),objects[0].encrypted);
  assert.ok(fs.readFileSync(path.join(folder,'MANIFEST.tsv'),'utf8').includes(Buffer.from(relative).toString('base64')));
  assert.doesNotMatch(result.stdout+result.stderr+bad.stdout+bad.stderr,/dav-test-user|passwort|dav\.invalid|vertraulich-und-nur-im-ram/);
  assert.equal(fs.existsSync(file),true);
});
