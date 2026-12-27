'use strict';
// Die echte Verwaltungsroute läuft ohne Listening-Socket. Nur Graph ist simuliert.
const {test,beforeEach,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-discovery-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'pilot.sqlite'),
  DOCUMENTS_DATA_ROOT:path.join(root,'docs'),ENCRYPTION_KEY:'47'.repeat(32)});
const db=require('../src/database');
const {encrypt,decryptStrict}=require('../src/security/crypto');
const router=require('../src/modules/admin/routes');
const route=router.stack.find(x=>x.route?.path==='/calendar-connections/:id/available-calendars').route.stack[0].handle;
async function discover() {
  const res={code:200,status(code){this.code=code;return this;},json(body){this.body=body;}};
  await route({params:{id:'ms'},session:{userId:1,isAdmin:true}},res);
  return res;
}
const current=()=>db.prepare("SELECT * FROM calendar_connections WHERE id='ms'").get();
const saved=()=>db.prepare("SELECT * FROM connection_calendars WHERE connection_id='ms' ORDER BY kind,remote_id").all();
const url='https://graph.microsoft.com/v1.0/me/';
const calendar=url+'calendars',tasks=url+'todo/lists';
beforeEach(t=>{
  db.exec('DELETE FROM connection_calendars;DELETE FROM calendar_connections;');
  db.prepare("INSERT INTO calendar_connections(id,provider,enabled,calendar_id,task_list_id,access_token_encrypted,refresh_token_encrypted,client_id,client_secret_encrypted) VALUES('ms','microsoft',1,'work','list',?,?,'test',?)")
    .run(encrypt('access'),encrypt('refresh'),encrypt('secret'));
  t.mock.method(global,'fetch',async()=>Response.json({error:'kein Abruf erwartet'},{status:400}));
});
after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});

test('Discovery übernimmt vollständig gelesene Kalender und Listen. Altziele bleiben ausgewählt, Abwahlen bestehen',async()=>{
  let exchanges=0;
  global.fetch.mock.mockImplementation(async(address,opts)=>{
    if(opts.method==='POST') {exchanges++;return Response.json({access_token:'neu',refresh_token:'rotation'});}
    if(opts.headers.Authorization==='Bearer access') return new Response(null,{status:401});
    assert.equal(opts.headers.Authorization,'Bearer neu');
    if(address===calendar||address===tasks) return Response.json({value:[{id:'anderer'}],'@odata.nextLink':address+'?$skip=1'});
    return Response.json({value:[{id:address===calendar+'?$skip=1'?'work':'list'}]});
  });
  const result=await discover();
  assert.equal(result.code,200,JSON.stringify(result.body));
  assert.equal(exchanges,1);
  assert.equal(decryptStrict(current().refresh_token_encrypted),'rotation');
  assert.equal(saved().length,4);
  assert.deepEqual(saved().filter(x=>x.selected).map(x=>x.remote_id),['work','list']);
  db.exec('UPDATE connection_calendars SET selected=0');
  assert.equal((await discover()).code,200);
  assert.equal(saved().filter(x=>x.selected).length,0);
});
test('Unvollständige Liste oder Neuanmeldung verwirft auch die zuerst gelesenen Kalender',async()=>{
  for (const changed of [false,true]) {
    global.fetch.mock.mockImplementation(async address=>{
      if(address===calendar)return Response.json({value:[{id:'work'}]});
      if(!changed)return new Response(null,{status:403});
      db.prepare("UPDATE calendar_connections SET access_token_encrypted=? WHERE id='ms'").run(encrypt('gewechselt'));
      return Response.json({value:[{id:'list'}]});
    });
    const result=await discover();
    assert.equal(result.code,400);
    assert.deepEqual(saved(),[]);
  }
});
