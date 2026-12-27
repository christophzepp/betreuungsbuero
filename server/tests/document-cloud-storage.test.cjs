'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {randomBytes} = require('node:crypto');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-cloud-'));
Object.assign(process.env, {RUNTIME_ROOT:root, DB_PATH:path.join(root,'db.sqlite3'),
  DOCUMENTS_DATA_ROOT:path.join(root,'data'), ENCRYPTION_KEY:randomBytes(32).toString('hex')});
const db = require('../src/database');
const documents = require('../src/modules/documents/routes');
const {ROOT} = require('../src/modules/documents/cloud-storage');
const express = require('express');
const app = express();
app.use((req,res,next) => {
  req.session = {userId:Number(req.get('X-User')||1),mode:'online',isAdmin:true};
  next();
});
app.use('/strom',require('../src/modules/documents/stream'));
app.use(express.json(),documents);

test('Cloud-Ziel, Rechte, lokaler Altbestand, Upload, Export, Fehler und Rückwechsel',async t=>{
  const server = app.listen(0,'127.0.0.1');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    db.close(); fs.rmSync(root,{recursive:true,force:true});
  });
  await new Promise(resolve=>server.once('listening',resolve));
  const url = 'http://127.0.0.1:'+server.address().port;
  const remote = new Map(), request = global.fetch;
  let outage=false, corrupt=false;
  t.mock.method(global,'fetch',async(address,options={})=>{
    const location=new URL(address);
    assert.ok(['https://dav.invalid','https://graph.microsoft.com'].includes(location.origin));
    if(outage)return new Response('private provider text',{status:503});
    const k=location.pathname.replace(/:\/content$/,'');
    if(options.method==='MKCOL'||options.method==='POST')return new Response(null,{status:201});
    if(options.method==='PUT'){remote.set(k,Buffer.from(options.body));return new Response(null,{status:201});}
    if(options.method==='DELETE'){remote.delete(k);return new Response(null,{status:204});}
    if(!remote.has(k))return new Response(null,{status:404});
    return new Response(corrupt?Buffer.alloc(64):remote.get(k));
  });
  db.exec(`INSERT INTO users (id,username,password_hash,is_admin,allow_online,active)
    VALUES(1,'qa','x',1,1,1),(2,'qa2','x',0,1,1);
    INSERT INTO cases(id,label,created_by,owner_user_id) VALUES ('real-case','Synthetic',1,1);`);
  db.prepare("UPDATE users SET permissions_json=? WHERE id=2").run(JSON.stringify({ online:{viewDocuments:true,editDocuments:true,docsAllCases:false,viewAllCases:false} }));
  const insert=db.prepare('INSERT INTO doc_mounts(id,kind,label,config_json) VALUES(?,?,?,?)');
  insert.run('local','localdir','NAS',JSON.stringify({path:root}));
  insert.run('remote','webdav','Nextcloud',JSON.stringify({url:'https://dav.invalid'}));
  insert.run('ms','onedrive','OneDrive',JSON.stringify({accessEnc:require('../src/security/crypto').encrypt('synthetic'),accessBis:Date.now()+600000}));
  async function send(route,method='GET',body,status=200,headers={}) {
    const raw=Buffer.isBuffer(body);
    const r=await request(url+route,{method,headers:{'Content-Type':raw?'application/octet-stream':'application/json',...headers},
      body:raw?body:JSON.stringify(body)});
    const result=r.headers.get('Content-Type')?.includes('application/json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    assert.equal(r.status,status,route+' '+JSON.stringify(result).slice(0,240));
    return result;
  }
  const bytes=Buffer.from('Vertraulich. Synthetischer Inhalt.');
  const sample={area:'office',fileName:'Test.txt',dataBase64:bytes.toString('base64')};
  const target={localFiles:false,mountId:'remote'};
  const local=await send('/files','POST',sample,201);
  const localPath=documents.intern.findBlobPath(documents.intern.dateiZeile(local.id));
  const before=fs.readdirSync(path.join(root,'data'),{recursive:true}).sort();
  assert.equal((await send('/mounts')).storageTarget.localFiles,true);
  await send('/storage-target','PUT',target,403,{'X-User':'2'});
  await send('/storage-target','PUT',{...target,mountId:'local'},400);
  outage=true;
  await send('/storage-target','PUT',target,400);
  assert.equal((await send('/storage-target')).localFiles,true);
  outage=false;
  assert.deepEqual(await send('/storage-target','PUT',target),target);
  assert.equal(remote.size,0);
  await send('/mounts/remote','DELETE',undefined,409);
  await send('/mounts/local/upload','POST',sample,409);
  await send('/mounts/remote/list?pfad='+ROOT,'GET',undefined,403);
  await send('/mounts/remote/upload','POST',{...sample,pfad:ROOT},403);
  assert.deepEqual(await send('/files/'+local.id),bytes);
  const first=await send('/files','POST',sample,201);
  assert.equal(first.name,'Test (2).txt');
  assert.equal(first.cloud,true);
  const row=documents.intern.dateiZeile(first.id);
  assert.equal(row.cloud_mount_id,'remote');
  assert.equal(documents.intern.findBlobPath(row),null);
  assert.equal(remote.size,1);
  assert.ok(![...remote.values()][0].includes(bytes));
  assert.deepEqual(await send('/files/'+first.id),bytes);
  assert.deepEqual(await send('/files/'+first.id,'GET',undefined,206,{Range:'bytes=1-3'}),bytes.subarray(1,4));
  const raw=await send('/strom/files?area=office','POST',bytes,201,{'X-Datei-Name':'probe.bin'});
  assert.equal(raw.cloud,true);
  assert.deepEqual(await send('/files/'+raw.id),bytes);
  await send('/strom/files/'+local.id+'/ersetzen','POST',bytes,409);
  const report=await send('/export-ablage','POST',{...sample,area:'case',caseId:'real-case',historyId:'history',fileName:'Report.pdf'},201);
  assert.equal((await send('/export-ablage/status','POST',{items:[report]})).items[0].stand,'unveraendert');
  await send('/files/'+report.fileId,'GET',undefined,403,{'X-User':'2'});
  const copy=await send('/files/'+raw.id+'/copy','POST',{},201);
  const zipped=await send('/files/zip','POST',{ids:[first.id,raw.id]});
  assert.equal(zipped.subarray(0,2).toString(),'PK');
  const moved=documents.intern.dateiUmhaengen(documents.intern.dateiZeile(copy.id),'case','real-case','','Test.pdf');
  assert.equal(moved.filePath,null);
  assert.deepEqual(await send('/files/'+copy.id),bytes);
  await send('/files/'+copy.id,'GET',undefined,403,{'X-User':'2'});
  await send('/files/'+copy.id,'DELETE');
  await send('/files/'+copy.id+'/restore','POST',{});
  assert.deepEqual(await send('/files/'+copy.id),bytes);
  await send('/files/'+copy.id,'DELETE');
  outage=true;
  await send('/files/'+copy.id+'/purge','DELETE',undefined,502);
  assert.ok(documents.intern.dateiZeile(copy.id));
  const failed=await send('/files','POST',sample,502);
  assert.ok(!failed.error.includes('private provider text'));
  outage=false;
  await send('/files/'+copy.id+'/purge','DELETE');
  assert.equal(remote.size,3);
  corrupt=true;
  await send('/files/'+first.id,'GET',undefined,502);
  await send('/files','POST',sample,502);
  assert.equal(remote.size,3);
  corrupt=false;
  assert.deepEqual(fs.readdirSync(path.join(root,'data'),{recursive:true}).sort(),before);
  assert.deepEqual(fs.readFileSync(localPath),bytes);
  const mat=require('../src/modules/documents/materializations');
  const service=mat.createDocumentMaterializations({db,documents:documents.intern});
  t.mock.method(mat,'current',()=>service);
  const handover=await send('/falluebergabe-zip?caseId=real-case');
  assert.ok(handover.includes('Stammdaten.xlsx'));
  assert.ok(handover.includes('Report.pdf'));
  await send('/storage-target','PUT',{...target,mountId:'ms'});
  const ms=await send('/files','POST',sample,201);
  assert.equal(documents.intern.dateiZeile(ms.id).cloud_mount_id,'ms');
  await send('/storage-target','PUT',{localFiles:true});
  assert.deepEqual(await send('/files/'+ms.id),bytes);
  assert.deepEqual(await send('/files/'+first.id),bytes);
  await send('/mounts/remote','DELETE',undefined,409);
  const next=await send('/files','POST',sample,201);
  assert.ok(documents.intern.findBlobPath(documents.intern.dateiZeile(next.id)));
});
