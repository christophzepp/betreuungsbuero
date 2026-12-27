'use strict';
// Real delivered HTML with synthetic users/providers. Never sends an external request.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let fixture=fs.readFileSync(path.join(__dirname,'qa-mobile-completion.cjs'),'utf8').split('(async()=>{const{browser,page}=await setup()')[0];
fixture=fixture.replace("fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'))", "fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8').replace('function showBadge(user,mode){','window.__qaShowBadge=showBadge;function showBadge(user,mode){')");
const setup=new Function('require','__dirname',fixture+';return setup;')(require,__dirname);
(async()=>{const {browser,page}=await setup();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
const check=(name,value)=>{assert.ok(value,name);console.log('PASS '+name)};
try{
 await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>{__currentUser.permissions={online:{menuAdmin:false,menuAdminLogout:false,menuSettings:false,menuSettingsAi:false}};__currentUser.isAdmin=false;__qaShowBadge(__currentUser,'online')});
 const menu=page.locator('[data-user-menu]:visible').first();await menu.locator(':scope > summary').click({position:{x:40,y:15}});
 check('User menu opens even when administrative menu permissions are disabled',await menu.evaluate(e=>e.open));
 check('Logout remains reachable for restricted users',await menu.locator('[data-user-menu-logout]').isVisible());
 await page.evaluate(()=>{__currentUser.isAdmin=true;__currentUser.systemTime={timeZone:'Europe/Berlin'};});
 check('SQL UTC timestamp displays summer time',await page.evaluate(()=>__formatOfficeTime('2026-07-01 10:00:00').includes('12:00')));
 check('SQL UTC timestamp displays winter time',await page.evaluate(()=>__formatOfficeTime('2026-01-01 10:00:00').includes('11:00')));
 await page.evaluate(()=>{
   window.__testKey='';window.__savedKeyCalls=0;window.__qaProviderCalls=[];
   const previousFetch=window.fetch;
   window.fetch=async(url,options={})=>{
     if(String(url).startsWith('/api/admin/ai-config/')&&options.method==='PUT'){
       const data=JSON.parse(options.body);if(window.__failKeySave)return new Response(JSON.stringify({error:'Test: Speichern abgelehnt'}),{status:503});
       await new Promise(resolve=>setTimeout(resolve,60));if(data.apiKey)__testKey=data.apiKey;__savedKeyCalls++;return new Response('{}');
     }
     if(url==='/api/me')return new Response(JSON.stringify({mode:'online',user:{id:__currentUser.id},aiConfig:{openai:{apiKey:__testKey,endpoint:'https://api.openai.com/v1/responses'}},aiBueroAnbieter:__testKey?['openai']:[]}));
     if(url==='/api/my-settings/ai-geprueft')return new Response('{}');
     return previousFetch(url,options);
   };
   window.__aiFetch=async(url,options)=>{__qaProviderCalls.push({url,authorization:options?.headers?.Authorization});return new Response(JSON.stringify({data:[{id:'gpt-5.2'},{id:'gpt-4.1'}]}))};
   openEinstellungenApp('ki');
 });
 await page.locator('#aiCfgKey').fill('synthetic-api-key');await page.evaluate(()=>saveAISettings());
 check('Saved key is acknowledged immediately without reopening settings',await page.locator('#aiCfgKey').getAttribute('placeholder').then(v=>/gesetzt|gespeichert/.test(v)));
 check('Office key stays out of editable fields and local case config',await page.evaluate(()=>!document.getElementById('aiCfgKey').value&&!ensureAIConfig().openai.apiKey));
 await page.evaluate(()=>testAIConnection());
 check('Connection test uses saved office key',await page.evaluate(()=>__qaProviderCalls.at(-1)?.authorization==='Bearer synthetic-api-key'));
 check('Connection test makes models available immediately',await page.evaluate(()=>ensureAIConfig().openai.models.includes('gpt-5.2')));
 const denied=await page.evaluate(async()=>{
   const before=window.__aiFetch,calls=[];
   window.__aiFetch=async(url,options)=>{
     calls.push(options.headers.Authorization===('Bearer '+__testKey));
     return Response.json({error:{message:'Incorrect API key provided: sk-proj-SYNTHETIC',code:'invalid_api_key'}},{status:401});
   };
   try{
     const cfg=structuredClone(ensureAIConfig());
     cfg.openai.apiKey='stale-personal';
     await providerCall('Test',{type:'object',properties:{text:{type:'string'}}},cfg,[],'analysis',[{name:'Test.png',mime:'image/png',dataUrl:'data:image/png;base64,QQ=='}]);
   }catch(error){return {message:error.message,calls,status:ensureAIConfig().status.openai}}
   finally{window.__aiFetch=before}
 });
 check('Document analysis stops after one denied office request',denied&&denied.calls.length===1&&denied.calls[0]);
 check('401 provides recovery guidance without provider details',denied.status==='error'&&/401/.test(denied.message)&&/KI-Direktverbindung/.test(denied.message)&&!/sk-proj|SYNTHETIC|invalid_api_key/.test(denied.message));
 await page.evaluate(()=>testAIConnection());
 check('A successful retest restores the verified status',await page.evaluate(()=>ensureAIConfig().status.openai==='verified'&&!window.__openAIRejected()));
 const livelihood=await page.evaluate(async()=>{
   const before=window.__aiFetch,work=window.__workToast;
   let calls=0,message='';
   window.__aiFetch=async()=>{
     calls++;
     return Response.json({error:{code:'invalid_api_key',message:'Incorrect API key provided: sk-proj-SYNTHETIC'}},{status:401});
   };
   window.__workToast={start(){},update(){},error(id,text){if(id==='lu-ai')message=text}};
   try{
     await window.__luAnalyzeDocuments([new File(['Testbeleg 12,00 EUR'],'Test.txt',{type:'text/plain'})]);
     return {calls,message,rejected:window.__openAIRejected()};
   }finally{window.__aiFetch=before;window.__workToast=work}
 });
 check('Livelihood analysis shows actionable 401 without leaking the key',livelihood.rejected&&livelihood.calls===1&&/401/.test(livelihood.message)&&/KI-Direktverbindung/.test(livelihood.message)&&!/sk-proj|SYNTHETIC|invalid_api_key/.test(livelihood.message));
 await page.evaluate(()=>testAIConnection());
 await page.evaluate(()=>window.__failKeySave=true);await page.locator('#aiCfgKey').fill('rejected-key');await page.evaluate(()=>saveAISettings());
 check('Failed save displays error instead of success',await page.locator('#aiConfigProgress').innerText().then(v=>v.includes('Speichern abgelehnt')));
 await page.evaluate(()=>{closeModal();enterWorkspace();openReport('free_document');AppTheme.setPreference('dark',{persist:false})});
 const editor=page.locator('.free-rich-editor:visible').first();await page.waitForTimeout(100);
 check('Document editor follows global dark mode',await editor.getAttribute('data-editor-view')==='work');
 await page.locator('[data-free-editor-view=paper]:visible').first().click();check('White paper can be selected in dark mode',await editor.getAttribute('data-editor-view')==='paper');
 await page.evaluate(()=>AppTheme.setPreference('light',{persist:false}));await page.waitForTimeout(80);
 check('Global light mode returns editor to paper',await editor.getAttribute('data-editor-view')==='paper');
 await page.evaluate(()=>AppTheme.setPreference('dark',{persist:false}));await page.waitForTimeout(80);
 check('New global theme switch resets manual paper override',await editor.getAttribute('data-editor-view')==='work');
 const png=await require('./qa-settings-logo.cjs')(page);
 const logo=await page.evaluate(async data=>{
   const previous=fetch;window.__logoBytes=0;
   window.fetch=async(url,opts)=>{if(url==='/api/office-profile/logo'){__logoBytes=atob(JSON.parse(opts.body).dataBase64).length;return new Response('{}')}return previous(url,opts)};
   const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
   const result=await __officeProfile.uploadLogo(new File([bytes],'large.png',{type:'image/png'}));return {result,bytes:__logoBytes};
 },png);check('Large logo reaches upload endpoint without call-stack overflow',logo.result.ok&&logo.bytes>=400000&&logo.bytes===Buffer.from(png,'base64').length);
 await page.evaluate(async()=>{await openMailApp();await __mx.compose()});const mail=page.locator('#mxBody');await mail.waitFor({state:'visible'});
 check('Mail text editor uses dark background in global dark mode',await mail.evaluate(e=>getComputedStyle(e).backgroundColor==='rgb(23, 38, 48)'));
 await page.evaluate(()=>AppTheme.setPreference('light',{persist:false}));
 check('Mail text color follows global light mode',await mail.evaluate(e=>getComputedStyle(e).color==='rgb(34, 50, 62)'));
 check('No runtime errors',errors.length===0);
 console.log('Browser checks completed.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
