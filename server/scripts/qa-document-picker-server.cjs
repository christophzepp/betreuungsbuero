'use strict';
// Full server + browser smoke test, exclusively against an isolated temporary runtime.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawn,execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-picker-smoke-')),serverRoot=path.resolve(__dirname,'..');
const port=20000+Math.floor(Math.random()*20000),url='http://127.0.0.1:'+port;
const env={...process.env,RUNTIME_ROOT:root,DB_PATH:path.join(root,'database/app.sqlite3'),DATA_DIR:path.join(root,'data'),DOCUMENTS_DATA_ROOT:path.join(root,'data'),RUNTIME_SECRETS_DIR:path.join(root,'secrets'),DOCUMENT_RECOVERY_KEY_FILE:path.join(root,'secrets/document-key'),TOTAL_BACKUP_DESTINATION:path.join(root,'backups'),RUNTIME_ARTIFACT_RESTORE_STATE_DIR:path.join(root,'restore'),EXTENSION_ARTIFACTS_DIR:path.join(root,'extensions'),SESSION_SECRET:crypto.randomBytes(32).toString('hex'),ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),COOKIE_SECURE:'0',PORT:String(port)};
let child,browser,logs='';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function start(){child=spawn(process.execPath,['index.js'],{cwd:serverRoot,env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);for(let i=0;i<150;i++){try{if((await fetch(url+'/api/setup/state')).ok)return}catch(_){}if(child.exitCode!==null)throw new Error(logs);await delay(100)}throw new Error('Server start timed out: '+logs)}
async function stop(){if(!child||child.exitCode!==null)return;await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM')})}
(async()=>{try{
 execFileSync(process.execPath,['tools/admin/create-admin.js','--username','qa-admin','--password','Synthetic-only-Password-2846!','--admin','--online'],{cwd:serverRoot,env,stdio:'pipe'});
 await start();browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'UTC'});
 await page.route('**/*',route=>route.request().url().startsWith(url)?route.continue():route.abort());
 const login=await page.request.post(url+'/api/login',{data:{username:'qa-admin',password:'Synthetic-only-Password-2846!',mode:'online'}});assert.equal(login.status(),200);assert.equal((await login.json()).user.id,1);console.log('PASS Initial administrator has ID 1');
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__currentUser?.id===1);
 await page.evaluate(()=>window.__appVisualReady);const intro=page.locator('#modeIntroNext');await intro.waitFor({state:'visible'});await intro.click();
 page.setDefaultTimeout(15500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 async function api(endpoint,data,method='POST'){
   const response=await page.request.fetch(url+'/api/'+endpoint,{method,data});
   assert.ok(response.ok(),endpoint+' HTTP '+response.status());
   return response.json();
 }
 const dataBase64=await page.evaluate(async()=>{
   const doc=await window.PDFLib.PDFDocument.create();
   doc.addPage().drawText('Beispieldokument');
   return doc.saveAsBase64();
 });
 async function prepare(lastName,number,amount){
   const {case:{id}}=await api('cases',{label:'Eva '+lastName,fileNumber:number});
   const patches=[{path:'person.firstName',value:'Eva'},{path:'person.lastName',value:lastName},{path:'care.fileNumber',value:number}];
   if(number==='XY 1'){
     const photo=await page.evaluate(()=>{
       const canvas=document.createElement('canvas');
       canvas.width=60;canvas.height=80;
       const ctx=canvas.getContext('2d');
       ctx.fillStyle='#387ea6';ctx.fillRect(0,0,60,80);
       return canvas.toDataURL('image/jpeg',0.85);
     });
     patches.push({path:'person.photo',value:photo});
   }
   await api('cases/'+id+'/stammdaten',{patches},'PATCH');
   const {folders}=await api('documents/tree?area=case&caseId='+id,undefined,'GET');
   const folderId=folders.find(f=>!f.parentId).id;
   for(let i=1;i<=amount;i++){
     await api('documents/files',{area:'case',caseId:id,folderId,fileName:lastName+'-'+i+'.pdf',mimeType:'application/pdf',dataBase64,pages:1});
   }
   return id;
 }
 const source=await prepare('Beispiel','XY 1',14);
 const target=await prepare('Muster','XY 2',1);
 const launch=page.locator('#startNav [data-document-picker]'),picker=page.locator('.dp-dialog:not(.dp-switch)[open]');
 const files=picker.locator('[data-recent=file]');
 await launch.click();
 await page.locator('.dp-switch-row').filter({hasText:'Beispiel'}).click();
 await page.waitForFunction(id=>window.__activeServerCaseId===id,source);
 await files.first().waitFor();
 assert.equal(await files.count(),14);
 console.log('PASS 14 Dokumente im Register der ersten Fallakte');
 async function switchTo(name,id){
   await picker.locator('.dp-who').click();
   await page.locator('.dp-switch-row').filter({hasText:name}).click();
   await page.waitForFunction(id=>window.__activeServerCaseId===id,id);
   await picker.locator('.dp-who').filter({hasText:name}).waitFor();
   await files.first().waitFor();
 }
 await switchTo('Muster',target);
 assert.equal(await files.count(),1);
 assert.ok((await files.innerText()).includes('Muster-1'));
 console.log('PASS Wechsel zur zweiten Akte bei laufender Verbindung');
 await picker.locator('.dp-close').click();
 const head=page.locator('#startSidebar .case-mini'),list=page.locator('.dp-anchored[open]');
 await head.locator('.case-foto svg').waitFor();
 await head.click();
 const portrait=list.locator('.dp-switch-row').filter({hasText:'Beispiel'}).locator('.case-foto img');
 await portrait.waitFor();
 assert.equal(await portrait.evaluate(img=>img.naturalWidth),60);
 await portrait.click();
 await page.waitForFunction(id=>window.__activeServerCaseId===id,source);
 await list.waitFor({state:'detached'});
 await head.locator('.case-foto img').waitFor();
 await head.press('Enter');
 await list.locator('.dp-switch-row').filter({hasText:'Muster'}).locator('.case-foto svg').click();
 await page.waitForFunction(id=>window.__activeServerCaseId===id,target);
 await list.waitFor({state:'detached'});
 await head.locator('.case-foto svg').waitFor();
 assert.equal(await head.locator('img').count(),0);
 console.log('PASS Seitenleiste wechselt mit Serverdaten zwischen JPEG und Ersatzsymbol');
 const query=page.locator('#startNav [data-nav-search]');
 await query.fill('XY 1');
 await page.locator('#startNav [data-nav-case]').click();
 await page.waitForFunction(id=>window.__activeServerCaseId===id,source);
 await page.locator('.dp-switch').waitFor({state:'detached'});
 assert.equal(await picker.count(),0);
 await launch.click();
 await files.first().waitFor();
 assert.equal(await files.count(),14);
 await files.filter({hasText:'Beispiel-14.pdf'}).click();
 const reader=page.locator('#modalBody .dok-lese');
 await reader.waitFor();
 assert.ok((await reader.locator('#dokLdocs').innerText()).includes('Beispiel-14'));
 await reader.locator('canvas').first().waitFor();
 assert.ok(await reader.locator('canvas').first().evaluate(c=>c.width>100&&c.height>100));
 console.log('PASS Rückwechsel und PDF aus der richtigen Fallakte in der Leseansicht');
 assert.deepEqual(errors,[]);
}finally{if(browser)await browser.close();await stop();fs.rmSync(root,{recursive:true,force:true})}})().catch(error=>{console.error(error);process.exitCode=1});
