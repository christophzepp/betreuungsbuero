'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-logo-size-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'test.sqlite3'),
  DOCUMENTS_DATA_ROOT:path.join(root,'docs'),ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('hex')});
const db=require('../src/database');
const express=require('express'),app=express();
let allowed=true;
app.use(express.json({limit:'8mb'}));
app.use((req,res,next)=>{req.session={userId:1,isAdmin:allowed,mode:'online'};next()});
app.use('/office',require('../src/modules/office/profile-routes'));
test('Bürologo mit exakt 5 MiB speichern, abrufen und ersetzen. Übergröße und fehlende Rechte lassen es unverändert',async t=>{
  let server;
  t.after(async()=>{
    if(server?.listening)await new Promise(r=>server.close(r));
    db.close();fs.rmSync(root,{recursive:true,force:true});
  });
  db.exec("INSERT INTO users (id,username,password_hash,is_admin,allow_online,active) VALUES(1,'test','x',1,1,1)");
  await new Promise((resolve,reject)=>{server=app.listen(0,'127.0.0.1',resolve).once('error',reject)});
  const url='http://127.0.0.1:'+server.address().port+'/office/logo';
  const post=bytes=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({filename:'test.svg',mimeType:'image/svg+xml',dataBase64:bytes.toString('base64')})});
  const read=async()=>{
    const response=await fetch(url);
    assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/svg+xml');
    return Buffer.from(await response.arrayBuffer());
  };
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="navy"/>';
  const bytes=n=>Buffer.from(svg.padEnd(n-6,' ')+'</svg>');
  const max=5*1024*1024,exact=bytes(max);
  assert.equal((await post(exact)).status,200);
  assert.ok((await read()).equals(exact));
  assert.equal((await post(bytes(max+1))).status,400);
  allowed=false;db.exec('UPDATE users SET is_admin=0 WHERE id=1');
  assert.equal((await post(bytes(180))).status,403);
  assert.equal((await fetch(url,{method:'DELETE'})).status,403);
  assert.ok((await read()).equals(exact));
  allowed=true;db.exec('UPDATE users SET is_admin=1 WHERE id=1');
  assert.equal((await post(bytes(180))).status,200);
  assert.ok((await read()).equals(bytes(180)));
  assert.equal((await fetch(url,{method:'DELETE'})).status,200);
  assert.equal((await fetch(url)).status,404);

  await t.test('Cloud-Logo über die echte WebDAV-Anbindung mit simuliertem Transport, Rücklesen und Fehlerfällen',async t=>{
    const docs=require('../src/modules/documents/routes').intern;
    const actual=global.fetch;
    const remote=new Map();
    let breakRead=false,revoke=false,hold;
    t.mock.method(global,'fetch',async(address,options={})=>{
      if(address===url)return actual(address,options);
      const request=new URL(address);
      assert.equal(request.origin,'https://dav.invalid');
      const key=request.pathname;
      if(options.method==='MKCOL')return new Response(null,{status:201});
      if(options.method==='PUT'){
        remote.set(key,Buffer.from(options.body));
        if(revoke)db.exec('UPDATE users SET is_admin=0 WHERE id=1');
        if(hold){const wait=hold;hold=null;await wait()}
        return new Response(null,{status:201});
      }
      if(options.method==='DELETE'){remote.delete(key);return new Response(null,{status:204})}
      return breakRead?new Response(null,{status:502}):new Response(remote.get(key));
    });
    db.prepare("INSERT INTO doc_mounts(id,label,kind,config_json,created_by) VALUES('remote','Test','webdav',?,1)")
      .run(JSON.stringify({url:'https://dav.invalid/',username:'test',passEnc:require('../src/security/crypto').encrypt('test')}));
    await docs.cloudStorage.set({localFiles:false,mountId:'remote'},1,()=>true);
    const link=()=>db.prepare("SELECT f.* FROM doc_links l JOIN doc_files f ON f.id=l.file_id WHERE l.module='office-logo' AND l.owner_id='default' AND l.slot=''").get();
    const cloud=await post(bytes(180));
    assert.equal(cloud.status,201);
    assert.equal((await cloud.json()).profile.hasLogo,true);
    assert.equal(remote.size,1);
    const first=link();
    assert.equal(first.cloud_mount_id,'remote');
    assert.equal(docs.findBlobPath(first),null);
    assert.ok(![...remote.values()][0].includes(bytes(180)));
    assert.ok((await read()).equals(bytes(180)));
    breakRead=true;
    assert.equal((await fetch(url)).status,502);
    assert.equal((await post(bytes(190))).status,502);
    assert.equal(link().id,first.id);assert.equal(remote.size,1);
    breakRead=false;revoke=true;
    assert.equal((await post(bytes(192))).status,502);
    assert.equal(link().id,first.id);assert.equal(remote.size,1);
    revoke=false;db.exec('UPDATE users SET is_admin=1 WHERE id=1');
    // Der ältere Upload darf nach dem verzögerten PUT die neue Zuordnung nicht überholen.
    let resume;
    const paused=new Promise(ready=>{hold=()=>new Promise(resolve=>{resume=resolve;ready()})});
    const stale=post(bytes(199));
    await Promise.race([paused,stale.then(()=>assert.fail('Erster Upload nicht angehalten'))]);
    try { assert.equal((await post(bytes(200))).status,201); }
    finally { resume(); }
    assert.equal((await stale).status,502);
    assert.equal(remote.size,2);
    assert.notEqual(link().id,first.id);
    assert.ok((await read()).equals(bytes(200)));
    await docs.cloudStorage.set({localFiles:true},1,()=>true);
    assert.ok((await read()).equals(bytes(200)));
    assert.equal((await post(bytes(220))).status,200);
    assert.ok(!link().cloud_mount_id);
    assert.ok((await read()).equals(bytes(220)));
    await docs.cloudStorage.set({localFiles:false,mountId:'remote'},1,()=>true);
    assert.equal((await post(bytes(240))).status,201);
    assert.ok((await read()).equals(bytes(240)));
    assert.equal((await fetch(url,{method:'DELETE'})).status,200);
    assert.equal(link(),undefined);
    assert.equal((await fetch(url)).status,404);
  });
});
