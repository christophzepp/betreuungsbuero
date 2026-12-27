'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {randomBytes} = require('node:crypto');
const express = require('express');

test('Fachanlagen in der Cloud mit Fallgrenzen, Abbruch, Bytebereichen und lokalem Rückwechsel',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-modules-cloud-'));
  const data=path.join(root,'data');
  fs.mkdirSync(data);
  Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'db.sqlite3'),DOCUMENTS_DATA_ROOT:data,
    ENCRYPTION_KEY:randomBytes(32).toString('hex')});
  const db=require('../src/database');
  const docs=require('../src/modules/documents/routes').intern;
  const app=express();
  app.use(express.json(),(req,res,next)=>{
    const userId=Number(req.get('X-User')||1);
    req.session={userId,mode:'online',isAdmin:userId===1,canViewCases:true,canEditCases:true,
      canViewDocuments:true,canEditDocuments:true,canViewFinance:true,canEditFinance:true};
    next();
  });
  app.use('/cases',require('../src/modules/cases/routes'));
  app.use('/calendar',require('../src/modules/calendar/routes'));
  app.use('/todos',require('../src/modules/calendar/todo-routes'));
  app.use('/inbox',require('../src/modules/mail/inbox-routes'));
  app.use('/finance',require('../src/modules/finance/routes'));
  app.use('/ext',require('../src/integrations/extensions/routes'));
  const server=app.listen(0,'127.0.0.1');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    db.close();fs.rmSync(root,{recursive:true,force:true});
  });
  await new Promise(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const remote=new Map(), request=global.fetch;
  let outage=false, onRead=null, hits=0;
  t.mock.method(global,'fetch',async(address,options={})=>{
    const location=new URL(address);
    assert.equal(location.origin,'https://dav.invalid');
    assert.equal(db.inTransaction,false,'Kein externer Zugriff innerhalb einer SQLite-Transaktion');
    hits++;
    const key=location.pathname;
    if(outage)return new Response('private provider text',{status:503});
    if(options.method==='MKCOL')return new Response(null,{status:201});
    if(options.method==='PUT'){remote.set(key,Buffer.from(options.body));return new Response(null,{status:201});}
    if(options.method==='DELETE'){remote.delete(key);return new Response(null,{status:204});}
    if(onRead){const action=onRead;onRead=null;action();}
    if(!remote.has(key))return new Response(null,{status:404});
    return new Response(remote.get(key));
  });
  db.exec(`
    INSERT INTO users (id,username,password_hash,is_admin,allow_online,active)
      VALUES(1,'qa','x',1,1,1),(2,'qa2','x',0,1,1);
    INSERT INTO cases(id,label,created_by,owner_user_id) VALUES('sample','Testfall',1,1);
    INSERT INTO case_doku_entries(id,case_id) VALUES('note','sample');
    INSERT INTO calendar_events(id,case_id,start_at,end_at) VALUES('event','sample','2026-07-01','2026-07-02');
    INSERT INTO todos(id,visibility,owner_user_id) VALUES('task','private',1);
  `);
  db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online:{viewFinance:false,editFinance:false}}));
  db.prepare('INSERT INTO doc_mounts(id,kind,label,config_json) VALUES(?,?,?,?)')
    .run('remote','webdav','Test',JSON.stringify({url:'https://dav.invalid'}));
  const {hashToken,generateToken}=require('../src/integrations/extensions/authentication');
  const tokens=[null,generateToken(),generateToken()];
  for(const id of [1,2])db.prepare('INSERT INTO api_tokens(id,user_id,token_hash) VALUES(?,?,?)').run('t'+id,id,hashToken(tokens[id]));
  async function send(route,method='GET',body,status=200,user=1,headers={}) {
    const r=await request(url+route,{method,headers:{'Content-Type':'application/json','X-User':String(user),
      ...(route.startsWith('/ext/')?{Authorization:'Bearer '+tokens[user]}:{}),...headers},body:JSON.stringify(body)});
    const result=r.headers.get('Content-Type')?.includes('application/json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    assert.equal(r.status,status,method+' '+route+' '+JSON.stringify(result).slice(0,240));
    return result;
  }
  await docs.cloudStorage.set({localFiles:false,mountId:'remote'},1,()=>true);
  const bytes=Buffer.from('Synthetische vertrauliche Testdaten');
  const payload={filename:'sample.pdf',mimeType:'application/pdf',dataBase64:bytes.toString('base64')};
  const upload=(route,extras={})=>send(route,'POST',{...payload,...extras},201);
  const before=fs.readdirSync(data,{recursive:true}).sort();
  const doc=(await upload('/cases/sample/documents')).document;
  const pathDoc='/cases/sample/documents/'+doc.id;
  const photoArgs={snapshotId:'s',attachmentId:'a',changeId:'c',previewDataUrl:'data:image/png;base64,'+payload.dataBase64};
  const photo=(await upload('/cases/sample/doku-entries/note/photos',photoArgs)).photo;
  assert.equal(photo.previewDataUrl,undefined);
  assert.equal((await send('/cases/sample/doku-entries/note/photos','POST',{...payload,...photoArgs})).duplicate,true);
  const pathPhoto='/cases/sample/doku-entries/note/photos/'+photo.id;
  const task=(await upload('/todos/task/attachments')).attachment;
  const event=(await upload('/calendar/events/event/attachments')).attachment;
  const inbox=(await upload('/inbox',{caseId:'sample',fileName:payload.filename})).document;
  const statement=(await upload('/finance/statements')).statement;
  const receipt=(await upload('/finance/receipts')).receipt;
  const protocol=await send('/ext/cases/sample/form-protocol','POST',{pdfBase64:payload.dataBase64},201);
  await send('/ext/cases/sample/form-protocol','POST',{pdfBase64:payload.dataBase64},403,2);
  const list=(await send('/ext/cases/sample/documents')).documents;
  assert.ok(list.length>=4 && list.every(doc=>doc.available));
  const paths=[pathDoc,pathPhoto,'/todos/task/attachments/'+task.id,'/calendar/events/event/attachments/'+event.id,
    '/inbox/'+inbox.id+'/file','/finance/statements/'+statement.id+'/file','/finance/receipts/'+receipt.id+'/file',
    '/ext/cases/sample/documents/'+protocol.documentId+'/file','/ext/cases/sample/documents/'+list[0].id+'/file'];
  for(const route of paths){
    assert.deepEqual(await send(route),bytes,route);
    const previous=hits;
    await send(route,'GET',undefined,403,2);
    assert.equal(hits,previous,'Kein Cloud-Zugriff ohne Berechtigung');
  }
  assert.deepEqual(await send(pathPhoto,'GET',undefined,206,1,{Range:'bytes=2-6'}),bytes.subarray(2,7));
  await send(pathPhoto,'GET',undefined,416,1,{Range:'bytes=9999-'});
  assert.equal(remote.size,8);
  assert.ok([...remote.values()].every(value=>!value.includes(bytes)));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM doc_files WHERE cloud_mount_id='remote' AND storage_relpath=''").get().n,8);
  const renamed=await send('/finance/statements/'+statement.id,'PUT',{filename:'Umbenannt.pdf'});
  assert.match(renamed.statement.filename,/Umbenannt\.pdf$/);
  const link=db.prepare('SELECT f.* FROM doc_links l JOIN doc_files f ON f.id=l.file_id WHERE l.owner_id=?');
  assert.equal(link.get(statement.id).name,renamed.statement.filename);
  await send('/inbox/'+inbox.id,'PUT',{caseId:'',caseLabel:''});
  assert.equal(link.get(inbox.id).area,'office');
  assert.deepEqual(await send('/inbox/'+inbox.id+'/file'),bytes);
  await send('/inbox/'+inbox.id,'PUT',{caseId:'sample'});
  assert.equal(link.get(inbox.id).case_id,'sample');
  assert.deepEqual(fs.readdirSync(data,{recursive:true}).sort(),before);
  let attached;
  const service=require('../src/modules/mail/service');
  t.mock.method(service,'sendDocumentMail',async message=>{attached=message.attachments[0].content;});
  await send('/cases/sample/send-mail','POST',{to:'qa@example.invalid',attachmentIds:[doc.id]});
  assert.deepEqual(attached,bytes);
  db.exec("INSERT INTO calendar_connections(id,provider) VALUES('remote-task','openproject');" +
    "UPDATE todos SET connection_id='remote-task',external_uid='r1' WHERE id='task';");
  let transmitted;
  const tasks=require('../src/modules/calendar/sync').taskApiAdapter('openproject');
  t.mock.method(tasks,'uploadAttachment',async (_connection,uid,attachment)=>{
    assert.equal(uid,'r1');transmitted=attachment.bytes;
  });
  const action='/todos/task/attachments/'+task.id+'/send-remote';
  await send(action,'POST',{});
  assert.deepEqual(transmitted,bytes);
  transmitted=null;
  onRead=()=>db.exec("UPDATE calendar_connections SET enabled=0 WHERE id='remote-task'");
  await send(action,'POST',{},403);
  assert.equal(transmitted,null);
  const legacy=path.join(data,'case-documents','sample');
  fs.mkdirSync(legacy,{recursive:true});
  fs.writeFileSync(path.join(legacy,doc.id),'Stale');
  outage=true;
  const failed=await send(pathDoc,'GET',undefined,502);
  assert.doesNotMatch(failed.error,/provider text|Stale/);
  await send('/finance/receipts','POST',payload,500);
  outage=false;
  onRead=()=>db.exec("UPDATE api_tokens SET revoked=1 WHERE id='t1'");
  await send('/ext/cases/sample/documents/'+protocol.documentId+'/file','GET',undefined,403);
  onRead=()=>db.exec('UPDATE users SET active=0 WHERE id=1');
  await send(pathDoc,'GET',undefined,403);
  db.exec('UPDATE users SET active=1 WHERE id=1');
  onRead=()=>db.exec("UPDATE case_doku_entries SET data_json='{\"note\":\"zwischenzeitlich bearbeitet\"}' WHERE id='note'");
  await send('/cases/sample/doku-entries/note/photos','POST',payload,500);
  assert.equal(remote.size,8);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM doc_links').get().n,8);
  assert.match(db.prepare("SELECT data_json FROM case_doku_entries WHERE id='note'").get().data_json,/bearbeitet/);
  db.exec("CREATE TEMP TRIGGER fail_upload BEFORE INSERT ON finance_receipts BEGIN SELECT RAISE(ABORT,'Test'); END;");
  await send('/finance/receipts','POST',payload,500);
  db.exec('DROP TRIGGER fail_upload');
  assert.equal(remote.size,8);
  for(const name of ['doc_files','doc_links'])assert.equal(db.prepare('SELECT COUNT(*) n FROM '+name).get().n,8);
  await docs.cloudStorage.set({localFiles:true},1,()=>true);
  assert.deepEqual(await send(pathDoc),bytes);
  const local=(await upload('/finance/receipts')).receipt;
  assert.deepEqual(await send('/finance/receipts/'+local.id+'/file'),bytes);
  assert.equal(remote.size,8);
});
