'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bb-ai-access-'));
process.env.RUNTIME_ROOT=dir;
process.env.DB_PATH=path.join(dir,'test.sqlite3');
process.env.ENCRYPTION_KEY='6'.repeat(64);
process.env.SESSION_SECRET='test-only-openai-session';
process.env.EXT_AI_PROVIDER='openai';
const db=require('../src/database');
const express=require('express'),app=express();
const request=global.fetch;
let server;
test.before(async()=>{
 db.prepare("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'synthetic','x',1,1,1)").run();
 app.use(express.json(),(req,res,next)=>{req.session={userId:1,isAdmin:true,canUseAi:true,mode:'online'};next()});
 app.use('/admin',require('../src/modules/admin/routes'));
 app.use('/personal',require('../src/modules/settings/my-settings-routes'));
 app.use('/relay',require('../src/integrations/ai/routes'));
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
});
async function call(route,body,method='PUT'){
 const r=await request('http://127.0.0.1:'+server.address().port+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 return {status:r.status,data:await r.json()};
}
test.after(async()=>{
 global.fetch=request;
 if(server)await new Promise(resolve=>server.close(resolve));
 db.close();fs.rmSync(dir,{recursive:true,force:true});
});
test('Büro- und persönliche Schlüssel separat behalten, ungültige Masken vor dem Überschreiben ablehnen',async()=>{
 const route='/admin/ai-config/openai';
 assert.equal((await call(route,{apiKey:' Bearer test-\nAdmin ',model:'synthetic',endpoint:'https://api.openai.com/v1/responses'})).status,200);
 for(const key of ['sk-•••','sk-***','Bearer Bearer X'])assert.equal((await call(route,{apiKey:key})).status,400);
 await call(route,{apiKey:''});
 const stored=()=>require('../src/modules/settings/user-settings').getOverrideRaw(1,'ai');
 assert.equal((await call('/personal/ai',{value:{openai:{apiKey:'Bearer test- Own'},gemini:{apiKey:'other'}}})).status,200);
 assert.equal((await call('/personal/ai',{value:{openai:{apiKey:'***'}}})).status,400);
 await call('/personal/ai',{value:{openai:{model:'synthetic'},gemini:{}},keepMissingKeys:true});
 assert.equal(stored().openai.apiKey,'test-Own');assert.equal(stored().gemini.apiKey,'other');
 await call('/personal/ai',{value:{openai:{apiKey:''}},keepMissingKeys:true});
 assert.equal(stored().openai.apiKey,'');
 assert.equal(require('../src/integrations/ai/proxy').pickProvider().cfg.apiKey,'test-Admin');
});
test('Relay, Transkription und Extension geben bei 401/403 keine Antwortdetails des Dienstes weiter',async()=>{
 const url='https://api.openai.com/v1/';
 assert.equal((await call('/admin/ai-config/openai',{apiKey:'test-Relay',model:'synthetic',endpoint:url+'responses'})).status,200);
 for(const status of [401,403]){
  const calls=[];
  global.fetch=async target=>{
   calls.push(String(target));
   return Response.json({error:{message:'Incorrect API key provided: sk-proj-SYNTHETIC'}},{status});
  };
  const headers={Authorization:'Bearer test-Only'};
  for(const stream of [false,true]){
   const r=await call('/relay',{url:url+'responses',method:'POST',headers,body:'{}',stream},'POST');
   assert.equal(r.data.status,status);assert.doesNotMatch(JSON.stringify(r.data),/sk-proj|SYNTHETIC/);
  }
  const r=await call('/relay/transcription',{url:url+'audio/transcriptions',headers,fileBase64:'QQ=='},'POST');
  assert.equal(r.status,status);assert.doesNotMatch(JSON.stringify(r.data),/sk-proj|SYNTHETIC/);
  await assert.rejects(require('../src/integrations/ai/proxy').aiProxyCall('test',{}),error=>{
   assert.equal(error.status,status);assert.doesNotMatch(error.message,/sk-proj|SYNTHETIC/);return true;
  });
  assert.equal(calls.length,4);assert.equal(calls[3],url+'chat/completions');
 }
});
