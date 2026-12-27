'use strict';
// Vollständig lokaler Graph-Ersatz, keine Konten oder Anbieterdaten.
const test=require('node:test');
const assert=require('node:assert/strict');
process.env.ENCRYPTION_KEY=require('node:crypto').randomBytes(32).toString('hex');
const {encrypt}=require('../src/security/crypto');
const ms=require('../src/integrations/calendar/microsoft-calendar');
const conn=Object.freeze({
  calendar_id:'Case/Ab+CD==',task_list_id:'List/Ab+EF==',
  access_token_encrypted:encrypt('old'),refresh_token_encrypted:encrypt('refresh'),
  client_id:'local-test',client_secret_encrypted:encrypt('secret')
});
const graph='https://graph.microsoft.com/v1.0';
const taskPath='/me/todo/lists/List%2FAb%2BEF%3D%3D/tasks';
const eventPath='/me/calendars/Case%2FAb%2BCD%3D%3D/events';
const task=graph+taskPath;
const pageQuery=n=>'?%24skiptoken=Q%2f+Ab%3d%26%2B%25&$top=50&$skip='+n;
const more=(value,next)=>Response.json({value,'@odata.nextLink':next});
const rows=(start,n)=>Array.from({length:n},(_,i)=>({id:'i'+(start+i),title:'Titel '+(start+i),status:'notStarted'}));

test('571 Aufgaben auf Seiten zu 50, originale Query, kanonischer Pfad, nur eine Erneuerung',async t=>{
  const calls=[],updates=[],tokenUrl='https://login.microsoftonline.com/common/oauth2/v2.0/token';
  let refresh=0;
  t.mock.method(global,'fetch',async(url,opts)=>{
    assert.equal(opts.redirect,'error');
    if(url===tokenUrl) {
      refresh++;
      assert.equal(opts.body.get('refresh_token'),'refresh');
      return Response.json({access_token:'new',refresh_token:'new-refresh',expires_in:3600});
    }
    const offset=calls.length*50;
    assert.equal(url,task+(offset?pageQuery(offset):''));
    if(opts.headers.Authorization==='Bearer old') {
      if(offset===50)return new Response(null,{status:401});
      assert.equal(offset,0);
    } else assert.equal(opts.headers.Authorization,'Bearer new');
    calls.push(url);
    const value=rows(offset,Math.min(50,571-offset));
    const owner=offset%100===0?'users/User-1':'Me';
    const next=graph+'/'+owner+'/ToDo/Lists/List%2fAb+EF==/Tasks'+pageQuery(offset+50);
    return offset+50<571?more(value,next):Response.json({value,'@odata.count':571});
  });
  const result=await ms.fetchTodos(conn,data=>updates.push(data));
  assert.equal(result.length,571);
  assert.deepEqual(result.map(r=>r.uid),rows(0,571).map(r=>r.id));
  assert.equal(calls.length,12);
  assert.equal(refresh,1);
  assert.deepEqual(updates,[{access_token:'new',refresh_token:'new-refresh',expires_in:3600}]);
});
for(const [method,path,suffix] of [
  ['listCalendars','/me/calendars','Calendars'],
  ['listTaskLists','/me/todo/lists','ToDo/LISTS'],
  ['fetchEvents',eventPath,'Calendars/Case%2fAb+CD==/EVENTS']
]) test(method+' liest alle Seiten unter derselben Ressource',async t=>{
  const calls=[];
  const span={start:{dateTime:'2030-05-01T10:00:00'},end:{dateTime:'2030-05-01T10:30:00'}};
  t.mock.method(global,'fetch',async(url,opts)=>{
    calls.push(url);
    assert.equal(opts.redirect,'error');
    assert.equal(new URL(url).pathname,'/v1.0'+path);
    if(calls.length===1)return more([{id:'first',...span}],'https://GRAPH.microsoft.com/V1.0/USERS/user-1/'+suffix+'/'+pageQuery(1));
    assert.equal(url,graph+path+pageQuery(1));
    return Response.json({value:[{...span,id:'last',transactionId:'transaction-from-server'}]});
  });
  const result=await ms[method](conn);
  assert.deepEqual(result.map(x=>x.uid||x.id),['first','last']);
  if(method==='fetchEvents'){
    assert.equal(result[1].transactionId,'transaction-from-server');
    assert.equal(Object.hasOwn(result[0],'transactionId'),false);
  }
  assert.equal(calls.length,2);
});
test('Stopp vor Fremdhost, anderer Liste, anderer Großschreibung der ID und Pfadwechsel',async t=>{
  let next;
  const calls=[];
  t.mock.method(global,'fetch',async(url,opts)=>{
    calls.push(url);
    assert.equal(opts.redirect,'error');
    return more(rows(0,1),next);
  });
  for (const unsafe of [
    task.replace('microsoft.com','microsoft.com.other.invalid'),task.replace('https','http'),
    task.replace('graph.','secret@graph.'),task.replace('.com/','.com:444/'),task.replace('v1.0','beta'),
    task.replace('Ab','ab'),task.replace('List%2F','List/'),task.replace('List%2F','List%252F'),
    task.replace('List%2F','%ZZ'),task.replace('tasks','events'),task.replace('/me/','/me/other/../'),
    task.replace('/me/','/users/%2e%2e/'),task.replace('/me/','/users/a%2Fb/'),task+'#other',
    task.replace('/todo/','/mail/'),'/v1.0/me/todo/lists/list/tasks'
  ]) {
    next=unsafe+pageQuery(1);
    const size=calls.length;
    await assert.rejects(ms.fetchTodos(conn),/unvollständig/);
    assert.equal(calls.length,size+1);
    assert.equal(calls.at(-1),task);
  }
  for(const id of ['','..','.',undefined]) await assert.rejects(ms.fetchTodos({...conn,task_list_id:id}),/unvollständig/);
});
test('Ungültige Folgeantwort, HTTP-Fehler, Teillieferung und doppelte Einträge liefern keinen Teilbestand',async t=>{
  let second,calls;
  t.mock.method(global,'fetch',async()=>++calls===1 ? more(rows(0,1),task+pageQuery(1)) : second);
  for(const response of [
    Response.json({value:[]},{status:403}),Response.json({value:[]},{status:206}),
    Response.json({value:[]},{status:302,headers:{Location:'https://other.invalid'}}),
    Response.json({value:[],error:{message:'untrusted'}}),new Response('invalid JSON'),
    ...[{},null,{value:{}},{value:[null]},{value:[{}]},{value:rows(0,1)},{value:[],'@odata.count':4},
      {value:[],'@odata.nextLink':null},{value:[],'@odata.nextLink':''},{value:[],'@odata.nextLink':42},
      {value:[],'@odata.nextLink':task+pageQuery(1)}].map(v=>Response.json(v))
  ]){
    calls=0;second=response;
    await assert.rejects(ms.fetchTodos(conn),/unvollständig/);
    assert.equal(calls,2);
  }
});
test('Wechsel zwischen zwei Benutzerpfaden und Wiederholung mit geänderter Pfadschreibweise werden abgewiesen',async t=>{
  let n,loop;
  t.mock.method(global,'fetch',async()=>{
    n++;
    const path=loop && n>1 ? task.replace('todo','ToDo') : task.replace('/me/','/users/owner-'+n+'/');
    return more(rows(n,1),path+pageQuery(loop?1:n));
  });
  for(loop of [true,false]){
    n=0;
    await assert.rejects(ms.fetchTodos(conn),/unvollständig/);
    assert.equal(n,2);
  }
});
test('Zweites 401 nach Aktualisierung bricht ab, auch wenn erst eine spätere Seite betroffen ist',async t=>{
  let reads=0,refresh=0;
  t.mock.method(global,'fetch',async(url,opts)=>{
    if(opts.method==='POST') {refresh++;return Response.json({access_token:'new'});}
    if(++reads===2) return more(rows(0,1),task+pageQuery(1));
    return new Response(null,{status:401});
  });
  await assert.rejects(ms.fetchTodos(conn),/unvollständig/);
  assert.equal(reads,3);
  assert.equal(refresh,1);
});
test('contactRequest wahrt Graph-Abruf und bedingtes Speichern mit der bisherigen Signatur',async t=>{
  const url=graph+'/me/contactFolders/book/contacts/item',callsForContact=[];
  const signal=AbortSignal.timeout(10000);
  t.mock.method(global,'fetch',async(address,opts)=>{
    callsForContact.push(address);
    assert.equal(address,url);
    assert.equal(opts.headers.Authorization,'Bearer old');
    assert.equal(opts.signal,signal);
    assert.equal(opts.redirect,'error');
    if(opts.method==='PATCH'){
      assert.equal(opts.body,'{}');
      assert.equal(opts.headers['If-Match'],'"v1"');
    }
    return Response.json({id:'item'});
  });
  for(const options of [{signal},{signal,method:'PATCH',headers:{'If-Match':'"v1"'},body:'{}'}]){
    const res=await ms.contactRequest(conn,url,options,()=>assert.fail('kein Refresh'));
    assert.equal((await res.json()).id,'item');
  }
  await assert.rejects(ms.contactRequest(conn,'https://foreign.invalid/me/contacts',{},null),/unvollständig/);
  assert.equal(callsForContact.length,2);
});

test('Unvollständige Einzeldaten auf einer Folgeseite machen die ganze Liste unbrauchbar',async t=>{
  let second;
  t.mock.method(global,'fetch',async url=>url===task?more(rows(0,1),task+pageQuery(1)):Response.json({value:[second]}));
  for (second of [{id:'z'}, {id:'z',title:'Test',status:'unklar'},
      {id:'z',title:'Test',status:'completed',dueDateTime:{dateTime:'2031-02-29T00:00:00'}}]) {
    await assert.rejects(ms.fetchTodos(conn),/unvollständig/);
  }
  second={id:'z',subject:'Uhrzeit fehlt'};
  await assert.rejects(ms.fetchEvents(conn),/unvollständig/);
});
