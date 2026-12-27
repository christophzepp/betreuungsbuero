'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto');
const express=require('express');

test('Gesonderter Aufgaben-Zugang mit aktuellen Fallrechten, Versionsprüfung und Widerruf',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-sp-'));
  Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'db.sqlite3'),DOCUMENTS_DATA_ROOT:path.join(root,'files'),
    RUNTIME_SECRETS_DIR:path.join(root,'secrets'),ENCRYPTION_KEY:randomBytes(32).toString('hex')});
  const db=require('../src/database');
  const app=express(),routes=require('../src/integrations/extensions/routes');
  app.use(express.json(),(req,res,next)=>{
    if(req.get('X-QA-Session'))req.session={userId:2,mode:'online',canUseExtension:true,canViewCases:true};
    next();
  });
  app.use('/api/ext',routes);
  app.use('/api/ext-tokens',routes.tokensRouter);
  db.exec(`
    INSERT INTO users (id,username,password_hash,is_admin,allow_online,active)
      VALUES (1,'qa1','x',1,1,1),(2,'qa2','x',0,1,1);
    INSERT INTO cases(id,label,created_by,owner_user_id) VALUES('owned','Eigener Name',2,2),('foreign','Fremder Name',1,1);
    INSERT INTO todos(id,title,description,case_id,item_type,visibility) VALUES
      ('a','Büroaufgabe','Vertraulich','','task','public'),
      ('b','Frist im Büro','','','deadline','public'),
      ('c','Eigener Name','Vertraulich','owned','task','public'),
      ('d','Fremder Name','Vertraulich','foreign','task','public'),
      ('e','Privat','','','task','private'),
      ('f','Rückfrage','','','followup','public');
  `);
  db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online:{useExtension:true,viewCases:true,editCases:true,viewAllCases:false}}));
  const server=app.listen(0,'127.0.0.1');
  t.after(async()=>{ await new Promise(resolve=>server.close(resolve)); db.close(); fs.rmSync(root,{recursive:true,force:true}); });
  await new Promise(resolve=>server.once('listening',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  await t.test('Erweiterung und Server melden dieselbe Programmversion', async () => {
    const response = await fetch(origin+'/api/ext/handshake');
    assert.equal(response.status, 200);
    const {serverAppVersion} = await response.json();
    assert.equal(serverAppVersion, require('../package.json').version);
    const lock = require('../package-lock.json');
    assert.equal(lock.version, serverAppVersion);
    assert.equal(lock.packages[''].version, serverAppVersion);
  });
  let token;
  async function send(path,method='GET',body,status=200) {
    const headers={'Content-Type':'application/json',...(path.startsWith('-tokens')?{'X-QA-Session':'yes'}:{Authorization:'Bearer '+token})};
    const res=await fetch(origin+'/api/ext'+path,{method,headers,body:JSON.stringify(body)});
    const result=await res.json();
    assert.equal(res.status,status,method+' '+path+' '+(result.error||''));
    return result;
  }
  await send('-tokens','POST',{scope:'any'},400);
  const grant=await send('-tokens','POST',{scope:'tasks',label:'Gerät'},201);
  token=grant.token;
  assert.match(token,/^bbtasks_[A-Za-z0-9_-]{43}$/);
  assert.equal(grant.tokenInfo.scope,'tasks');
  assert.ok(!JSON.stringify(await send('-tokens')).includes(token));
  await send('/cases','GET',undefined,403);
  await send('/todos','POST',{title:'Fremd'},403);
  await send('/token-check','POST',{},403);
  const feed=await send('/todos');
  assert.equal(feed.scope,'tasks');
  assert.deepEqual(feed.todos.map(row=>row.id).sort(),['a','b','c','f']);
  assert.doesNotMatch(JSON.stringify(feed),/Vertraulich|Eigener Name|Fremder Name|Privat/);
  const ver=id=>feed.todos.find(r=>r.id===id)?.statusVersion;
  await send('/todos/a','PUT',{title:'Änderung ohne Version'},409);
  await send('/todos/a','PUT',{dueAt:'2026-02-31',statusVersion:ver('a')},400);
  await send('/todos/a','PUT',{description:'Notiz',statusVersion:ver('a')},403);
  await send('/todos/a','PUT',{title:'Neuer Titel',dueAt:'2026-02-28',statusVersion:ver('a')});
  assert.equal(db.prepare("SELECT title FROM todos WHERE id='a'").get().title,'Neuer Titel');
  await send('/todos/a','PUT',{done:true,statusVersion:ver('a')},409);
  for (const id of ['b','f']) await send('/todos/'+id,'PUT',{done:true,statusVersion:ver(id)},403);
  for (const id of ['d','e']) await send('/todos/'+id,'PUT',{done:true},404);
  await send('/todos/c','PUT',{title:'Unzulässig',statusVersion:ver('c')},403);
  db.exec(`INSERT INTO user_ui_prefs(user_id,pref_key,data_json) VALUES(2,'calendar-sources','{"localTasks":false}')`);
  assert.equal((await send('/todos')).todos.length,0);
  await send('/todos/c','PUT',{done:true,statusVersion:ver('c')},404);
  db.exec("DELETE FROM user_ui_prefs WHERE pref_key='calendar-sources'");
  const done=await send('/todos/c','PUT',{done:true,statusVersion:ver('c')});
  assert.equal(done.todo.done,true);
  assert.doesNotMatch(JSON.stringify(done),/Vertraulich|Eigener Name|entries|caseId/);
  assert.ok(db.prepare("SELECT 1 FROM case_doku_entries WHERE case_id='owned'").get());
  db.exec("UPDATE cases SET owner_user_id=1 WHERE id='owned'");
  assert.ok(!(await send('/todos')).todos.some(row=>row.id==='c'));
  db.exec("UPDATE users SET allow_online=0 WHERE id=2");
  await send('/todos','GET',undefined,401);
  db.exec("UPDATE users SET allow_online=1 WHERE id=2");
  db.exec("UPDATE api_tokens SET scope='extension'");
  await send('/cases','GET',undefined,403);
  db.exec("UPDATE api_tokens SET scope='tasks'");
  await send('-tokens/'+grant.tokenInfo.id,'DELETE');
  await send('/todos','GET',undefined,401);
});
