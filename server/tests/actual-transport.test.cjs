'use strict';
const {test,beforeEach,afterEach} = require('node:test');
const assert = require('node:assert/strict');
const dns = require('node:dns');
const https = require('node:https');
const {EventEmitter} = require('node:events');
const {Readable} = require('node:stream');
const {fromBinary,toBinary,create,SyncRequestSchema,MessageEnvelopeSchema} = require('@actual-app/crdt');
const {baseURL,readOnlyFetch} = require('../src/integrations/actual/transport');

const config={url:'https://budget.example.org/office',token:'synthetic'};
const budget={fileId:'7c1fe9ac-77ad-4110-9e08-ebd82ddd7c93',groupId:'1b32822a-5011-4b1f-9189-445522db1af7'};
const pull={...budget,keyId:'current',since:'2024-01-01T00:00:00.000Z-0000-0000000000000000'};
const encode = fields=>toBinary(SyncRequestSchema,create(SyncRequestSchema,fields));
const fileHeaders={'X-ACTUAL-FILE-ID':budget.fileId};
const prior=process.env.ACTUAL_LAN_HOSTS;
beforeEach(()=>{delete process.env.ACTUAL_LAN_HOSTS;});
afterEach(()=>{
  if(prior===undefined) delete process.env.ACTUAL_LAN_HOSTS;
  else process.env.ACTUAL_LAN_HOSTS=prior;
});

function transport(data=budget) {
  const calls=[];
  const {fetch,scope}=readOnlyFetch(config,async(url,request)=>{
    calls.push({url:url.href,...request});
    return Response.json({data});
  });
  return {calls,scope,request:(path,options)=>fetch(config.url+path,options),fetch};
}

test('Actual verlangt HTTPS und prüft explizit freigegebene lokale Adressen inklusive Port',()=>{
  assert.equal(baseURL('https://BUDGET.example.org/office/'),config.url);
  for(const url of [null,'','http://budget.example.org','file:///box','https://user:pass@budget.example.org',
    'https://budget.example.org?a=1','https://budget.example.org#top','https://budget.example.org/a%20b',
    'https://127.0.0.1:5006','https://[::1]:5006','https://10.1.1.12','https://[fd12::1]','https://localhost:5006']) {
    assert.throws(()=>baseURL(url),{code:'ADDRESS'},String(url));
  }
  process.env.ACTUAL_LAN_HOSTS=' localhost:5006, 10.1.1.12, [fd12::1], 169.254.0.1, [::1]:5006';
  for(const url of ['http://localhost:5006','https://10.1.1.12','https://[fd12::1]','http://[::1]:5006']) {
    assert.equal(baseURL(url),url);
  }
  for(const url of ['http://localhost:5050','https://10.1.1.12:5006','http://10.1.1.12','https://169.254.0.1']) {
    assert.throws(()=>baseURL(url),{code:'ADDRESS'},url);
  }
});

test('Actual übermittelt bei der Erkennung nur den vorgesehenen Schlüssel an den eingestellten Dienst',async()=>{
  const {request,calls}=transport();
  for(const path of ['/account/validate','/sync/list-user-files']) {
    await request(path,{headers:{Cookie:'browser',Authorization:'external','X-ACTUAL-TOKEN':'other'},body:'local'});
    assert.deepEqual(calls.at(-1),{url:config.url+path,method:'GET',headers:{'X-ACTUAL-TOKEN':config.token},body:undefined});
  }
  const out=transport();
  for(const url of ['https://other.example.org/office/account/validate','https://budget.example.org/account/validate',
    config.url+'-backup/account/validate',config.url+'/account/validate?scope=all',config.url+'/account/validate#other']) {
    await assert.rejects(out.fetch(url),{code:'ADDRESS'});
  }
  assert.equal(out.calls.length,0);
});

test('Actual sperrt Schreibendpunkte, Bankabgleich und Abrufe fremder Dateien',async()=>{
  const {request,scope,calls}=transport();
  await assert.rejects(request('/sync/download-user-file',{headers:fileHeaders}),{code:'SCOPE'});
  Object.assign(scope,budget);
  for(const [path,opts] of [
    ['/sync/upload-user-file',{method:'POST'}],['/sync/delete-user-file',{method:'POST'}],
    ['/sync/user-create-key',{method:'POST'}],['/bank-sync/sync',{method:'POST'}],
    ['/sync/download-user-file',{method:'DELETE',headers:fileHeaders}],
    ['/sync/get-user-file-info',{headers:{'X-ACTUAL-FILE-ID':'other'}}],
    ['/sync/download-user-file',{}],['/sync/user-get-key',{method:'POST',body:'{"fileId":"other"}'}],
    ...[{fileId:'unrelated'},{groupId:'other'},{since:''}].map(fields=>['/sync/sync',{method:'POST',body:encode({...pull,...fields})}])
  ]) await assert.rejects(request(path,opts),{code:'SCOPE'},path);
  assert.equal(calls.length,0);
  assert.equal(scope.error,'SCOPE');
  assert.ok(!scope.received);
});

test('Actual beschränkt Datei- und Schlüsselabrufe auf die geprüfte Budgetdatei',async()=>{
  const {request,scope,calls}=transport();
  Object.assign(scope,budget);
  for(const path of ['/sync/download-user-file','/sync/get-user-file-info']) {
    await request(path,{headers:{...fileHeaders,Extra:'hidden'}});
    assert.deepEqual(calls.at(-1).headers,{...fileHeaders,'X-ACTUAL-TOKEN':config.token});
  }
  await request('/sync/user-get-key',{method:'POST',body:JSON.stringify({...budget,token:'other',secret:'private'})});
  assert.deepEqual(JSON.parse(calls.at(-1).body),{fileId:budget.fileId,token:config.token});
  for(const change of [{fileId:'new'},{groupId:'new'},{deleted:true}]) {
    const changed=transport({...budget,...change});
    Object.assign(changed.scope,budget);
    await assert.rejects(changed.request('/sync/get-user-file-info',{headers:fileHeaders}),{code:'CHANGED'});
    assert.equal(changed.scope.error,'CHANGED');
  }
});

test('Actual sendet bei der Synchronisierung ausschließlich eine leere Änderungsmenge im echten Protobuf-Format',async()=>{
  const {request,scope,calls}=transport();
  Object.assign(scope,budget);
  const message=create(MessageEnvelopeSchema,{timestamp:pull.since,content:Buffer.from('lokale Änderung')});
  const input=encode({...pull,messages:[message]});
  assert.equal(fromBinary(SyncRequestSchema,input).messages.length,1);
  await request('/sync/sync',{method:'POST',body:input,headers:{'Content-Type':'text/plain',Extra:'secret'}});
  assert.equal(scope.received,true);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].headers,{'Content-Type':'application/actual-sync','X-ACTUAL-TOKEN':config.token});
  assert.deepEqual(calls[0].body,Buffer.from(encode(pull)));
  assert.deepEqual(fromBinary(SyncRequestSchema,calls[0].body).messages,[]);
});

test('Actual markiert einen abgebrochenen Datenabruf nicht als erfolgreiche Synchronisierung',async()=>{
  const {fetch,scope}=readOnlyFetch(config,async()=>{throw new Error('test');});
  Object.assign(scope,budget);
  await assert.rejects(fetch(config.url+'/sync/sync',{method:'POST',body:encode(pull)}));
  assert.ok(!scope.received);
  assert.equal(scope.error,'CONNECTION');
});

test('Actual prüft alle DNS-Antworten, verlangt TLS und folgt keiner Weiterleitung',async t=>{
  const address='93.184.216.34';
  let records=[{address,family:4}],statusCode=200,contacts=0;
  t.mock.method(dns,'lookup',(host,opts,done)=>{
    assert.equal(host,'budget.example.org');
    assert.equal(opts.all,true);
    done(null,records);
  });
  t.mock.method(https,'request',(url,opts,receive)=>{
    assert.equal(opts.rejectUnauthorized,true);
    assert.equal(opts.agent,false);
    const request=new EventEmitter();
    request.end=()=>opts.lookup(url.hostname,{all:true},(error,list)=>{
      if(error) return request.emit('error',error);
      assert.deepEqual(list,records);
      contacts++;
      const response=Readable.from([Buffer.from('{}')]);
      response.statusCode=statusCode;
      response.headers={'content-type':'application/json',location:'https://other.example.org/'};
      receive(response);
    });
    return request;
  });
  const validate=()=>readOnlyFetch(config).fetch(config.url+'/account/validate');
  assert.deepEqual(await (await validate()).json(),{});
  records.push({address:'192.168.10.2',family:4});
  await assert.rejects(validate());
  assert.equal(contacts,1);
  process.env.ACTUAL_LAN_HOSTS='budget.example.org';
  assert.equal((await validate()).status,200);
  records.push({address:'127.0.0.1',family:4});
  await assert.rejects(validate());
  assert.equal(contacts,2);
  records=[{address,family:4}];
  for(const code of [301,302,307,308,401,403,500]) {
    statusCode=code;
    await assert.rejects(validate(),{code:[401,403].includes(code)?'AUTH':'CONNECTION'});
  }
  assert.equal(contacts,9);
});

test('Actual bricht große Antworten vor dem Zusammenfügen der gelesenen Daten ab',async t=>{
  const chunk=Buffer.alloc(1024*1024);
  let response;
  t.mock.method(https,'request',(_url,_opts,receive)=>{
    const req=new EventEmitter();
    req.end=()=>{
      response=Readable.from(Array(100).fill(chunk));
      response.statusCode=200;
      response.headers={};
      receive(response);
    };
    return req;
  });
  for(const path of ['/sync/list-user-files','/sync/download-user-file']){
    const {scope,fetch}=readOnlyFetch(config);
    Object.assign(scope,budget);
    await assert.rejects(fetch(config.url+path,{headers:fileHeaders}),{code:'SIZE'});
    assert.equal(scope.error,'SIZE');
    assert.equal(response.destroyed,true);
  }
});
