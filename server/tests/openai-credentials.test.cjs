'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {normalizeOpenAIKey}=require('../src/integrations/ai/credentials');
const html=fs.readFileSync(path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8');
function section(start,end){
 const at=html.indexOf(start),to=html.indexOf(end,at);
 assert.ok(at>=0&&to>at,start);
 return html.slice(at,to);
}
const access=section('/* OPENAI-ZUGANG-START */','/* OPENAI-ZUGANG-ENDE */');
const code=[
 access,
 section('async function msReloadOffice(){','// ---- Editoren + Sammler'),
 section('async function saveAISettings(silent=false){','/* Büro-Schlüssel anzeigen/entfernen'),
 section('window.__aiFetch=async function','async function testAIConnection(){'),
 section('window.__aiFetchStream=async function','/* Progressive Extraktion'),
 section('function openAIErrorV1566','function migrateOpenAIConfigOnLoadV1566')
].join('\n');
const model='gpt-4o-mini',url='https://api.openai.com/v1/responses';
function setup({office=true,mode='online',key='test-old',next=key,status=401,stream=false,relay=false,id=17}={}){
 const config={provider:'openai',status:{openai:'verified'},openai:{apiKey:'',model,models:[model]}};
 const history=[],settings=[],fields={aiCfgProvider:{value:'openai'},aiCfgKey:{value:''}};
 const session=value=>({mode,user:{id},aiBueroAnbieter:office?['openai']:[],aiConfig:{openai:{apiKey:value}}});
 let refreshes=0;
 const ctx={__currentUser:{id:17},__appMode:mode,__officeCredentials:session(key),
  __aiBueroSchluessel:()=>office,__aiIstAdmin:()=>false,__einKiDarfEigene:()=>true,
  ensureAIConfig:()=>config,updateAIMenuUI(){},saveState(){},aiProgress(){},resolveAIModelForPhase:()=>model,
  document:{getElementById:name=>fields[name]},AI_PROVIDERS:['openai','gemini'],
  __aiStreamOnDelta:stream?()=>{}:null,
  __aiConsumeOpenAIStream:async()=>({ok:true,text:'{"done":true}'}),
  openAIModelIdV1566:x=>x,uniqueModelsV1566:list=>[...new Set(list)],openAIModelSupportsStructuredV1566:()=>true,
  compatibleOpenAIModelsV1566:()=>[model],fallbackOpenAIModelV1566:()=>model,
  openAIOutputText:obj=>obj.output_text,parseJSONAnswer:JSON.parse,
  console:{warn(){}},
  async fetch(target,opts){
   if(target==='/api/me'){refreshes++;return Response.json(session(next))}
   if(target==='/api/my-settings/ai'){settings.push(JSON.parse(opts.body));return Response.json({ok:true})}
   if(relay&&target===url)throw new TypeError('Failed to fetch');
   if(relay){assert.equal(target,'/api/ai-relay');opts=JSON.parse(opts.body)}
   const authorization=opts.headers.Authorization;
   history.push({authorization,body:opts.body});
   const code=authorization==='Bearer test-new'?200:status;
   const body=code===200?{output_text:'{"done":true}'}:{error:{message:'Incorrect API key provided: sk-proj-SYNTHETIC',code:'invalid_api_key'}};
   return relay?Response.json({status:code,body:JSON.stringify(body)}):Response.json(body,{status:code});
  }
 };
 ctx.window=ctx;
 vm.runInNewContext(code,ctx);
 const invoke=()=>ctx.callOpenAI('Test',{},{
   openai:{apiKey:key,model},_supplementalNativeV45:true,_supplementalFilesV45:[{mime:'image/png',dataUrl:'data:image/png;base64,QQ=='}]
 },[]);
 return {invoke,ctx,config,history,settings,fields,refreshes:()=>refreshes};
}
test('Browser und Server normalisieren die gleiche Eingabe und lehnen Masken ab',()=>{
 assert.ok(access.includes(normalizeOpenAIKey.toString()));
 assert.equal(normalizeOpenAIKey('  Bearer sk-proj-\n A\u200b_B_ '),'sk-proj-A_B_');
 for(const bad of ['sk-proj-***','•••• (gespeichert)','sk-…','sk-...','Bearer Bearer TEST','\r\n',{},123])assert.throws(()=>normalizeOpenAIKey(bad),/vollständigen/);
});
for(const relay of [false,true])for(const stream of [false,true]){
 test('401 ohne Schlüsselwechsel beendet auch die Dateianalyse, Relay '+relay+', Stream '+stream,async()=>{
  const t=setup({relay,stream});
  await assert.rejects(t.invoke(),err=>{
   assert.equal(err.status,401);
   assert.match(err.message,/Bürovertretung/);
   assert.doesNotMatch(err.message+JSON.stringify(err),/SYNTHETIC|sk-proj|test-old|invalid_api_key/);
   return true;
  });
  assert.equal(t.history.length,1);assert.equal(t.refreshes(),1);
  assert.equal(t.config.status.openai,'error');
 });
}
test('Gewechselter Büro-Schlüssel wiederholt nur denselben Auftrag, personalisierte Daten bleiben schlüsselfrei',async()=>{
 const t=setup({next:' Bearer test-\nnew '});
 assert.equal((await t.invoke()).done,true);
 assert.equal(t.history.length,2);
 assert.equal(t.history[0].body,t.history[1].body);
 assert.equal(t.history[1].authorization,'Bearer test-new');
 assert.equal(t.config.openai.apiKey,'');
 assert.equal(t.refreshes(),1);
});
test('Kein Wechsel bei anderer Sitzung, anderer Herkunft, Offlinebetrieb, fremdem Endpunkt oder 403',async()=>{
 for(const options of [{id:18},{mode:'local'},{status:403}]){
  const t=setup({...options,next:'test-new'});
  await assert.rejects(t.invoke(),{status:options.status||401});
  assert.equal(t.history.length,1);
  assert.equal(t.refreshes(),options.id?1:0);
  assert.equal(t.ctx.__officeCredentials.aiConfig.openai.apiKey,'test-old');
 }
 const t=setup({next:'test-new'});
 await assert.rejects(t.ctx.__openAIRequest('https://example.invalid/v1/responses','test-old',async()=>new Response('',{status:401})),{status:401});
 assert.equal(t.refreshes(),0);
 t.ctx.__aiBueroSchluessel=()=>t.refreshes()===0;
 await assert.rejects(t.invoke(),{status:401});assert.equal(t.history.length,1);
});
test('Unvollständige Schlüssel gelangen weder in die Anfrage noch in den Speicher',async()=>{
 const t=setup({office:false,key:'sk-*****'});
 t.fields.aiCfgKey.value='sk-*****';
 await assert.rejects(t.invoke(),{code:'OPENAI_ACCESS'});
 assert.equal(await t.ctx.saveAISettings(true),null);
 assert.equal(t.history.length+t.settings.length,0);
});
test('Nach persönlichem Speichern gilt der neue Sitzungswert. Leere Eingabe behält ihn bei.',async()=>{
 const t=setup({office:false,next:'test-new'});
 t.fields.aiCfgKey.value=' Bearer test-new ';
 t.config.gemini={apiKey:'other'};
 await t.ctx.saveAISettings(true);
 assert.equal(t.settings[0].value.openai.apiKey,'test-new');
 assert.equal(t.settings[0].value.gemini.apiKey,undefined);
 assert.equal(t.config.openai.apiKey,'');
 assert.equal(t.ctx.__officeCredentials.aiConfig.openai.apiKey,'test-new');
 await t.ctx.saveAISettings(true);
 assert.equal(t.settings[1].keepMissingKeys,true);
 assert.equal(t.settings[1].value.openai.apiKey,undefined);
});
