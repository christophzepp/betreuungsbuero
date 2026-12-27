'use strict';
// Optionaler echter DAV-Client. Der Server lauscht nur auf Loopback. Sämtliche
// Dateien, Datenbank und Zugang werden einmalig im Testverzeichnis erzeugt.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto'), {promisify}=require('node:util');
const execFile=promisify(require('node:child_process').execFile);
const assert=require('node:assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-vdirsyncer-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.db'),
  DOCUMENTS_DATA_ROOT:path.join(root,'files'),ENCRYPTION_KEY:randomBytes(32).toString('hex')});
const db=require('../src/database');
const express=require('express'),app=express();
app.use('/dav-feed',require('../src/modules/feeds/dav-routes'));
app.use('/api/admin',express.json(),(req,res,next)=>{req.session={userId:1,isAdmin:true,mode:'online'};next()},require('../src/modules/admin/routes'));
(async()=>{
  const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s))});
  try {
    process.env.PUBLIC_BASE_URL='http://127.0.0.1:'+server.address().port;
    db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'qa','x',1,1,1)");
    db.exec("INSERT INTO todos(id,title,done,item_type,visibility) VALUES ('public-1','Öffentliche Aufgabe',0,'task','public'),('ignored','Privat',0,'task','private')");
    const response=await fetch(process.env.PUBLIC_BASE_URL+'/api/admin/feed-tokens',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({label:'Lesezugang Test',readOnly:true})});
    assert.equal(response.status,201);
    const {token,feedUrl}=await response.json();
    assert.equal(feedUrl,process.env.PUBLIC_BASE_URL+'/dav-feed/readonly/');
    const config=path.join(root,'config'),target=path.join(root,'todos');
    fs.mkdirSync(target);
    fs.writeFileSync(config,`[general]
status_path = "${root}/state"
[pair office]
a = "dav"
b = "local"
collections = null
partial_sync = "ignore"
[storage dav]
type = "caldav"
url = "${feedUrl}"
username = "buero"
password = "${token}"
read_only = true
item_types = ["VTODO"]
[storage local]
type = "filesystem"
path = "${target}"
fileext = ".ics"
`,{mode:0o600});
    const client=async command=>execFile(process.env.VDIRSYNCER_BIN||'vdirsyncer',['-c',config,command,'office'],{cwd:root,timeout:30000,env:{PATH:process.env.PATH,HOME:root,LANG:'en_US.UTF-8'}});
    await client('discover');
    await client('sync');
    const read=()=>{
      const files=fs.readdirSync(target).filter(file=>file.endsWith('.ics'));
      assert.equal(files.length,1);
      return fs.readFileSync(path.join(target,files[0]),'utf8');
    };
    assert.match(read(),/SUMMARY:Öffentliche Aufgabe/);
    db.exec("UPDATE todos SET done=1 WHERE id='public-1'");
    await client('sync');
    assert.match(read(),/STATUS:COMPLETED/);
    assert.doesNotMatch(read(),/Privat/);
    console.log('PASS vdirsyncer erkennt und liest den DAV-Feed einschließlich Aktualisierung, private Aufgaben bleiben ausgeschlossen.');
  } finally {server.close();db.close();fs.rmSync(root,{recursive:true,force:true});}
})().catch(error=>{console.error(String(error.message).replace(/read\.[a-zA-Z0-9_-]+/g,'[Testzugang]'));process.exitCode=1;});
