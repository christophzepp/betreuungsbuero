'use strict';
// Echte Routen, temporäre Datenbank, ausgehender DAV-Transport vollständig ersetzt.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-dav-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.db'),
  DOCUMENTS_DATA_ROOT:path.join(root,'docs'),ENCRYPTION_KEY:randomBytes(32).toString('hex')});
const db=require('../src/database');
const dav=require('../src/integrations/calendar/caldav');
const sync=require('../src/modules/calendar/sync');
const runner=require('../src/modules/sync/runner');
const queue=require('../src/modules/calendar/status-sync');
const contacts=require('../src/modules/contacts/sync');
const prefs=require('../src/modules/calendar/source-preferences').create(db);
const express=require('express'),app=express();
const request=global.fetch;
let server, origin;
before(async()=>{
  db.exec("INSERT INTO users (id,username,password_hash,is_admin,active,allow_online) VALUES (1,'qa','x',1,1,1),(2,'qa2','x',1,1,1)");
  app.use('/dav-feed',require('../src/modules/feeds/dav-routes'));
  app.use(express.json(),(req,res,next)=>{
    req.session={userId:Number(req.get('Actor')||1),mode:'online',isAdmin:true,canViewCases:true,canEditCases:true};
    next();
  });
  app.use('/admin',require('../src/modules/admin/routes'));
  server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s))});
  origin='http://127.0.0.1:'+server.address().port;
  process.env.PUBLIC_BASE_URL=origin;
});
after(async()=>{
  if(server) await new Promise(resolve=>server.close(resolve));
  db.close();fs.rmSync(root,{recursive:true,force:true});
});
const connections='/admin/calendar-connections';
async function query(url='',body,method=body?'PUT':'GET',actor=1){
  const res=await request(origin+connections+url,{method,headers:{'Content-Type':'application/json','Actor':String(actor)},body:JSON.stringify(body)});
  return {status:res.status,...await res.json()};
}
const nc='https://cloud.example.invalid/unterordner';
const creds={username:'test@example.invalid',password:'geheim-fiktiv',scope:'personal'};
const basic = 'Basic '+Buffer.from(creds.username+':'+creds.password).toString('base64');
const multi=(...parts)=>new Response('<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:r="urn:ietf:params:xml:ns:carddav">'+parts.join('')+'</d:multistatus>',{status:207});
function props(href,data) {
  return '<d:response><d:href>'+href+'</d:href><d:propstat><d:prop>'+data+'</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>';
}
const calendar=(href,name,components)=>props(href,'<d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>'+name+
  '</d:displayname><c:supported-calendar-component-set>'+components.map(c=>'<c:comp name="'+c+'"/>').join('')+'</c:supported-calendar-component-set>');
const vtodo=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VTODO','UID:open','STATUS:NEEDS-ACTION','PRIORITY:1','SUMMARY:Aufgabe','DUE;VALUE=DATE:20271120','X-OPENTODO-ENERGY:HIGH','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Alarm','TRIGGER:-PT15M','END:VALARM','END:VTODO','END:VCALENDAR',''].join('\r\n');
function transport(t,extra=()=>{},reportedTask=vtodo){
  const calls=[];
  t.mock.method(global,'fetch',async(url,options)=>{
    const {body,method,headers}=options;
    const u=new URL(url);
    calls.push({url,...options});
    assert.equal(u.origin,'https://cloud.example.invalid');
    assert.equal(headers.Authorization,basic);
    assert.equal(options.redirect,'error');
    const custom=extra(url,options);
    if(custom)return custom;
    if(method==='PROPFIND'){
      if(body.includes('current-user-principal'))return multi(props(u.pathname,'<d:current-user-principal><d:href>/dav/principals/test/</d:href></d:current-user-principal>'));
      if(body.includes('addressbook-home-set'))return multi(props(u.pathname,'<r:addressbook-home-set><d:href>/dav/contacts/</d:href></r:addressbook-home-set>'));
      if(body.includes('calendar-home-set'))return multi(props(u.pathname,'<c:calendar-home-set><d:href>/dav/lists/</d:href></c:calendar-home-set>'));
      if(headers.Depth==='1'&&u.pathname==='/dav/lists/')return multi(
        calendar('/dav/lists/office/','Arbeit',['VEVENT']),calendar('todo/','Aufgaben',['VTODO']),
        calendar('/dav/lists/mixed/','Beides',['VEVENT','VTODO']));
      if(headers.Depth==='1'&&u.pathname==='/dav/contacts/')return multi(props('people/','<d:resourcetype><d:collection/><r:addressbook/></d:resourcetype><d:displayname>Kontakte</d:displayname>'));
      return multi(props(u.pathname,'<d:displayname>Büro</d:displayname>'));
    }
    if(method==='REPORT'){
      if(u.pathname==='/dav/lists/office/')return multi(props('one.ics','<d:getetag>"event"</d:getetag><c:calendar-data>BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:one\nSUMMARY:Besuch\nDTSTART:20271120T093000\nDTEND:20271120T103000\nEND:VEVENT\nEND:VCALENDAR</c:calendar-data>'));
      if(u.pathname==='/dav/lists/todo/')return multi(props('open.ics','<d:getetag>"task"</d:getetag><c:calendar-data>'+reportedTask+'</c:calendar-data>'));
      if(u.pathname==='/dav/contacts/people/')return multi(props('person.vcf','<d:getetag>"person"</d:getetag><r:address-data>BEGIN:VCARD\nVERSION:3.0\nUID:person\nFN:Erika Test\nN:Test;Erika;;;\nEND:VCARD</r:address-data>'));
    }
    if(method==='GET'&&u.pathname==='/dav/lists/todo/open.ics')return new Response(reportedTask,{headers:{ETag:'"task"'}});
    if(method==='PUT')return new Response(null,{status:204,headers:{ETag:'"neu"'}});
    throw Error('Unerwartete DAV-Anfrage.');
  });
  return calls;
}
test('Nextcloud, OpenTodo und freier DAV-Server erkennen Unterordner und lehnen unsichere URLs ab',()=>{
  const base=nc+'/remote.php/dav/';
  for(const url of [nc,nc+'/',base,base+'files/qa/',base+'calendars/qa/office/'])assert.equal(dav.davRoot('nextcloud',url),base);
  for(const url of [nc,nc+'/dav',nc+'/dav/'])assert.equal(dav.davRoot('opentodo',url),nc+'/dav/');
  assert.equal(dav.davRoot('caldav',nc+'/groupware'),nc+'/groupware/');
  for (const url of ['http://cloud.invalid','https://qa:pass@cloud.invalid','https://cloud.invalid/?token=test','https://cloud.invalid/#test',''])assert.throws(()=>dav.davRoot('nextcloud',url));
});
test('Nextcloud mit einer Serveradresse verbindet drei Listen. Abwahl entfernt weder Adressbuch noch DAV-Zugang',async t=>{
  const calls=transport(t);
  const added=await query('',{...creds,provider:'nextcloud',davUrl:nc},'POST');
  assert.equal(added.status,201,added.error);
  assert.ok(!JSON.stringify(added).includes(creds.password));
  assert.equal(added.connection.davUrl,nc+'/remote.php/dav/');
  assert.equal(added.connection.calendarUrl,'');
  const id=added.connection.id,base='/'+id;
  assert.equal((await query(base+'/available-calendars',undefined,'GET',2)).status,403);
  const lists=await query(base+'/available-calendars');
  assert.equal(lists.status,200,lists.error);
  assert.deepEqual(lists.calendars.map(c=>c.name),['Arbeit','Beides']);
  assert.deepEqual(lists.taskLists.map(c=>c.name),['Aufgaben','Beides']);
  assert.equal(lists.taskLists[0].remoteId,'https://cloud.example.invalid/dav/lists/todo/');
  assert.equal(lists.calendars.some(c=>c.selected),false);
  const books=await query(base+'/available-addressbooks');
  assert.equal(books.status,200,books.error);
  assert.deepEqual(books.addressbooks.map(b=>b.name),['Kontakte']);
  assert.equal((await query(base+'/addressbooks',{selectedIds:[],contactsSyncMode:'auto'})).status,400);
  assert.equal((await query(base+'/addressbooks',{selectedIds:[books.addressbooks[0].id],contactsSyncMode:'manual'})).status,200);
  const selectedIds=[lists.calendars[0].id,lists.taskLists[0].id];
  const saved=await query(base+'/calendars',{selectedIds});
  assert.equal(saved.connection.addressbooks[0].selected,true);
  const invalid=await query(base+'/sync-contacts',{addressbookRef:'https://unexpected.invalid/book/'},'POST');
  assert.equal(invalid.status,400);
  const read=await query(base+'/sync-contacts',{},'POST');
  assert.equal(read.status,200,read.error);
  assert.deepEqual(read.errors,[]);
  assert.equal(read.added,1);
  assert.equal(db.prepare("SELECT count(*) n FROM office_contact_imports WHERE status='new'").get().n,1);
  assert.deepEqual((await runner.syncEvents(1)).errors,[]);
  assert.deepEqual((await runner.syncTodos(1)).errors,[]);
  assert.equal(db.prepare('SELECT title FROM calendar_events WHERE connection_id=?').get(id).title,'Besuch');
  assert.equal(db.prepare('SELECT title FROM todos WHERE connection_id=?').get(id).title,'Aufgabe');
  const conn=db.prepare('SELECT * FROM calendar_connections WHERE id=?').get(id);
  await contacts.pushContact(conn,books.addressbooks[0].remoteId,{firstName:'Erika',lastName:'Test'});
  assert.equal(calls.at(-1).method,'PUT');
  assert.match(calls.at(-1).body,/FN:Erika Test/);
  assert.equal(calls.at(-1).headers['If-None-Match'],'*');
  assert.equal((await query(base+'/calendars',{selectedIds:[]})).connection.addressbooks[0].selected,true);
  const rediscovered=await query(base+'/available-calendars');
  assert.equal(rediscovered.calendars.some(c=>c.selected),false);
  assert.equal((await query(base+'/test',{},'POST')).ok,true);
  assert.equal(calls.at(-1).url,added.connection.davUrl);
  assert.equal((await query(base+'/select',{calendarId:'https://unexpected.invalid/calendar/'})).status,400);
  assert.equal((await query(base,{todoUrl:'https://unexpected.invalid/todos/'})).status,409);
  assert.equal((await query(base,{enabled:false})).status,200);
});
test('OpenTodo liefert ausschließlich Aufgaben. Eine Statusänderung behält Alarm und eigene Felder per If-Match',async t=>{
  const calls=transport(t);
  const added=await query('',{...creds,provider:'opentodo',davUrl:nc},'POST');
  assert.equal(added.status,201,added.error);
  const id=added.connection.id,base='/'+id;
  assert.equal(added.connection.davUrl,nc+'/dav/');
  const lists=await query(base+'/available-calendars');
  assert.deepEqual(lists.calendars,[]);
  assert.deepEqual(lists.taskLists.map(c=>c.name),['Aufgaben','Beides']);
  assert.equal((await query(base+'/available-addressbooks')).status,400);
  assert.equal((await query(base+'/addressbooks',{selectedIds:[],contactsSyncMode:'auto'})).status,400);
  await query(base+'/calendars',{selectedIds:[lists.taskLists[0].id]});
  assert.equal(prefs.targets(1,'event').some(x=>x.connectionId===id),false);
  assert.equal(prefs.targets(1,'task').some(x=>x.connectionId===id),true);
  assert.deepEqual((await runner.syncTodos(1)).errors,[]);
  const get=()=>db.prepare('SELECT * FROM todos WHERE connection_id=?').get(id);
  assert.equal(get().external_uid,'open');
  db.prepare("UPDATE todos SET done=1 WHERE connection_id=?").run(id);
  queue.enqueue('task','update',get(),'',1);
  await queue.drain();
  assert.equal(calls.at(-2).method,'GET');
  assert.equal(calls.at(-1).method,'PUT');
  assert.equal(calls.at(-1).headers['If-Match'],'"task"');
  assert.match(calls.at(-1).body,/STATUS:COMPLETED/);
  assert.match(calls.at(-1).body,/X-OPENTODO-ENERGY:HIGH/);
  assert.match(calls.at(-1).body,/DESCRIPTION:Alarm/);
  assert.ok(calls.at(-1).body.indexOf('STATUS:COMPLETED') < calls.at(-1).body.indexOf('BEGIN:VALARM'));
  assert.equal(get().external_etag,'"neu"');
  const conn=db.prepare('SELECT * FROM calendar_connections WHERE id=?').get(id);
  const todo={statusOnly:true,href:get().external_href,uid:'open',etag:'"old"',done:false};
  await assert.rejects(sync.pushTodo(conn,todo),{status:412});
  assert.equal(calls.at(-1).method,'GET');
  await assert.rejects(sync.pushTodo(conn,{...todo,href:'https://unexpected.invalid/open.ics'}),/Unerwartetes DAV-Ziel/);
  await assert.rejects(sync.pushEvent(conn,{title:'Verboten'}),/nur Aufgaben/);
});
test('Ungültige Anmeldung, fremde DAV-Verweise und unvollständiges Adressbuch sind kein Erfolg',async t=>{
  let stage='denied';
  const calls=transport(t,(_url,o)=>{
    if(stage==='denied')return new Response('private Informationen',{status:401});
    if(stage==='html')return new Response('<html><body>Login</body></html>');
    if(stage==='other')return multi(props('/dav/','<d:current-user-principal><d:href>https://unexpected.invalid/</d:href></d:current-user-principal>'));
    if(stage==='broken'&&o.method==='REPORT')return new Response('<d:multistatus xmlns:d="DAV:">',{status:207});
  });
  const create=()=>query('',{...creds,provider:'caldav',davUrl:nc+'/dav/'},'POST');
  const failure=await create();
  assert.equal(failure.status,400);
  assert.doesNotMatch(failure.error,/private Informationen/);
  stage='html';
  assert.equal((await create()).status,400);
  stage='ok';
  const id=(await create()).connection.id;
  stage='other';
  const count=calls.length;
  assert.equal((await query('/'+id+'/available-calendars')).status,400);
  assert.equal(calls.length,count+1);
  stage='ok';
  const {addressbooks}=await query('/'+id+'/available-addressbooks');
  assert.equal(addressbooks.length,1);
  const ref=addressbooks[0].remoteId;
  assert.equal((await query('/'+id+'/sync-contacts',{addressbookRef:ref},'POST')).added,1);
  stage='broken';
  const failed=await query('/'+id+'/sync-contacts',{addressbookRef:ref},'POST');
  assert.equal(failed.errors.length,1);
  assert.equal(db.prepare("SELECT count(*) n FROM office_contact_imports WHERE connection_id=? AND status='new'").get(id).n,1);
});
test('vdirsyncer-Zugang bleibt lesend, ohne Token in der URL und nach Widerruf gesperrt',async()=>{
  const response=await request(origin+'/admin/feed-tokens',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:'Test',readOnly:true})});
  const data=await response.json();
  assert.equal(data.feedUrl,origin+'/dav-feed/readonly/');
  const auth='Basic '+Buffer.from('buero:'+data.token).toString('base64');
  db.exec("INSERT INTO todos(id,title,done,item_type,visibility) VALUES ('public-1','Gemeinsam',0,'task','public')");
  const call=(path,method='GET',token=auth)=>request(origin+'/dav-feed/'+path,{method,headers:{Authorization:token}});
  const r=await call('readonly/','PROPFIND');
  assert.equal(r.status,207);
  const xml=await r.text();
  assert.ok(!xml.includes(data.token));
  assert.match(xml,/readonly\/public-1.ics/);
  for(const path of ['readonly/public-1.ics',data.token+'/public-1.ics'])assert.equal((await call(path,'PUT')).status,403);
  const prev=await call('readonly/public-1.ics');
  db.exec("UPDATE todos SET priority='high' WHERE id='public-1'");
  assert.notEqual((await call('readonly/public-1.ics')).headers.get('ETag'),prev.headers.get('ETag'));
  await request(origin+'/admin/feed-tokens/'+data.id+'/revoke',{method:'POST'});
  assert.equal((await call('readonly/')).status,401);
});
test('Neue und bisherige portable Zugangsabbilder bleiben strikt prüfbar',()=>{
  const backup=require('../src/modules/backup/portable-data'),crypt=require('../src/security/crypto');
  const current=backup.portableCredentialsData(db,crypt);
  backup.validatePortableRecoveryPayload(current,'credentials');
  assert.ok(current.calendarConnections.some(c=>c.dav_url));
  const previous=structuredClone(current);
  previous.recoverySchema.tables.calendar_connections=previous.recoverySchema.tables.calendar_connections.filter(k=>k!=='dav_url');
  for(const c of previous.calendarConnections)delete c.dav_url;
  backup.validatePortableRecoveryPayload(previous,'credentials');
  const restored=backup.rehydratePortableSecrets(previous,crypt);
  assert.ok(restored.calendarConnections.every(c=>c.dav_url===''));
  delete current.calendarConnections[0].dav_url;
  assert.throws(()=>backup.validatePortableRecoveryPayload(current,'credentials'),/vollständigen Spaltenvertrag/);
  previous.recoverySchema.tables.calendar_connections=previous.recoverySchema.tables.calendar_connections.filter(k=>k!=='username');
  assert.throws(()=>backup.validatePortableRecoveryPayload(previous,'credentials'),/Spaltenvertrag/);
});
