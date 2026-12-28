'use strict';
// Full server + browser smoke test, exclusively against an isolated temporary runtime.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawn,execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const project=path.resolve(process.argv[2]||process.cwd());
const engine=require(process.env.PLAYWRIGHT_MODULE||require.resolve('playwright',{paths:[project]}))[process.env.QA_ENGINE||'chromium'];
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-ebo-cases-browser-')),serverRoot=path.resolve(project,'server');
const port=20000+Math.floor(Math.random()*20000),url='http://127.0.0.1:'+port;
const env={...process.env,RUNTIME_ROOT:root,DB_PATH:path.join(root,'database/app.sqlite3'),DATA_DIR:path.join(root,'data'),DOCUMENTS_DATA_ROOT:path.join(root,'data'),RUNTIME_SECRETS_DIR:path.join(root,'secrets'),DOCUMENT_RECOVERY_KEY_FILE:path.join(root,'secrets/document-key'),TOTAL_BACKUP_DESTINATION:path.join(root,'backups'),RUNTIME_ARTIFACT_RESTORE_STATE_DIR:path.join(root,'restore'),EXTENSION_ARTIFACTS_DIR:path.join(root,'extensions'),SESSION_SECRET:crypto.randomBytes(32).toString('hex'),ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),COOKIE_SECURE:'0',PORT:String(port)};
let child,browser,page,logs='';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function start(){child=spawn(process.execPath,['index.js'],{cwd:serverRoot,env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);for(let i=0;i<150;i++){try{if((await fetch(url+'/api/setup/state')).ok)return}catch(_){}if(child.exitCode!==null)throw new Error(logs);await delay(100)}throw new Error('Server start timed out: '+logs)}
async function stop(){if(!child||child.exitCode!==null)return;await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM')})}
(async()=>{try{
 execFileSync(process.execPath,['tools/admin/create-admin.js','--username','qa-admin','--password','Synthetic-only-Password-2846!','--admin','--online'],{cwd:serverRoot,env,stdio:'pipe'});
 await start();browser=await engine.launch({headless:true});page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Europe/Berlin',locale:'de-DE'});
 await page.route('**/*',route=>route.request().url().startsWith(url)?route.continue():route.abort());
 const login=await page.request.post(url+'/api/login',{data:{username:'qa-admin',password:'Synthetic-only-Password-2846!',mode:'online'}});assert.equal(login.status(),200);assert.equal((await login.json()).user.id,1);console.log('PASS Initial administrator has ID 1');
 page.setDefaultTimeout(60000);await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__currentUser?.id===1);
 await page.evaluate(()=>window.__appVisualReady);const intro=page.locator('#modeIntroNext');await intro.waitFor({state:'visible'});await intro.click();
 page.setDefaultTimeout(60000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 async function api(endpoint,data,method='POST'){
   const response=await page.request.fetch(url+'/api/'+endpoint,{method,data});
   assert.ok(response.ok(),endpoint+' HTTP '+response.status());
   return response.json();
 }
 const {buildXJustiz}=require(path.join(serverRoot,'src/modules/ebo/xjustiz'));
 const reference='14 XVII 123/26';
 const {case:{id}}=await api('cases',{label:'Erika Muster',fileNumber:reference});
 const {case:{id:other}}=await api('cases',{label:'Max Test',fileNumber:'14 XVII 124/26'});
 const doc=page.locator('dialog.ebo[open]'),field=k=>doc.locator('[name="'+k+'"]');
 const shot=async n=>{if(process.env.QA_EBO_DIR)await page.screenshot({path:path.join(process.env.QA_EBO_DIR,'cases-'+n+'.png')});};
 page.setDefaultTimeout(9000);
 const wait=async()=>{
   await page.locator('dialog.ebo[open]:not([aria-busy])').waitFor({state:'attached'});
   const message=doc.locator('.eb-error:visible');
   if(await message.count())throw Error(await message.innerText());
 };
 const click=async(key,value)=>{
   await doc.locator('[data-do="'+key+'"]'+(value?'[data-value="'+value+'"]':'')).first().click();await wait();
 };
 const upload=async otherRef=>{
   const xml=buildXJustiz({messageId:crypto.randomUUID(),createdAt:'2026-12-01T10:00:00Z',from:'Amtsgericht Bonn',to:'Testbüro',
     subject:'Testantwort',otherRef,messageType:'0005006',files:[]});
   await click('upload');
   await doc.locator('[data-upload="incoming"]').setInputFiles({name:'xjustiz_nachricht.xml',mimeType:'application/xml',buffer:Buffer.from(xml)});
   await wait();await field('assign').waitFor();
 };
 const slim=async()=>assert.ok(await doc.evaluate(d=>[d,...d.querySelectorAll('.eb-right,.eb-panel,nav')].every(e=>e.scrollWidth<=e.clientWidth+1)));
 await page.evaluate(id=>window.__onlineCaseSync.open(id,'Erika Muster'),id);
 await page.waitForFunction(id=>window.__activeServerCaseId===id && window.__onlineRealtime.applyOverviewFristen(id),id);
 await page.evaluate(()=>window.openEboMailbox());await wait();
 await upload(reference);
 assert.equal(await field('assign').inputValue(),id);
 assert.match(await doc.innerText(),/Automatisch über das eigene Aktenzeichen/);
 await shot('zugeordnet');
 await field('assign').selectOption(other);
 await doc.locator('[data-do="ebcase-open"]').click();
 await doc.locator('.eb-error:visible').waitFor();
 assert.match(await doc.locator('.eb-error').innerText(),/Fallzuordnung/);
 await field('assign').selectOption(id);
 await click('ebcase-open');await click('ebcase-new','deadline');
 assert.equal(await field('caseTitle').inputValue(),'');
 assert.equal(await field('caseDate').inputValue(),'');
 await field('caseTitle').fill('Antwort prüfen');await field('caseDate').fill('2040-04-04');
 await field('caseTime').fill('10:15');await field('caseWarnings').selectOption('1,0');
 await field('caseWarningTime').fill('11:30');await doc.locator('[data-do="ebcase-save"]').click();
 await doc.locator('.eb-error:visible').waitFor();
 assert.match(await doc.locator('.eb-error').innerText(),/Erinnerungszeit/);
 await field('caseWarningTime').fill('08:15');
 await shot('frist');
 page.once('dialog',d=>d.dismiss());await click('ebcase-save');
 const events=async()=>(await api('calendar/events',undefined,'GET')).events.filter(e=>e.caseId===id);
 assert.equal((await events()).length,0);
 let text;
 page.on('dialog',d=>{text=d.message();d.accept();});
 await click('ebcase-save');
 assert.match(text,/Erika Muster/);
 assert.ok(text.includes(reference));
 assert.match(await doc.innerText(),/Frist gespeichert/);
 const [event]=await events();
 assert.equal(event.syncStatus,'local');assert.equal(event.startAt.slice(0,16),'2040-04-04T10:15');
 const {deadline}=await api('calendar/deadlines/'+id+'/'+event.deadlineId,undefined,'GET');
 assert.deepEqual(deadline.warningDays,[1,0]);
 assert.equal(deadline.warningTime,'08:15');
 assert.equal(deadline.sourceModule,'ebo');
 assert.equal(await page.evaluate(id=>window.__onlineCaseCache.get(id).data.stammdaten.fristen[0]?.id,id),deadline.id);
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 await click('ebcase-new','followup');await field('caseTitle').fill('Rückmeldung prüfen');await field('caseDate').fill('2040-04-01');
 await slim();await shot('wiedervorlage-mobil');await click('ebcase-save');
 assert.match(await doc.innerText(),/Wiedervorlage gespeichert/);
 await click('ebcase-new','followup');await field('caseTitle').fill('Rückmeldung prüfen');await field('caseDate').fill('2040-04-01');
 await click('ebcase-save');assert.match(await doc.innerText(),/bereits vorhanden/);
 await click('cancel');await click('ebcase-open');await slim();await shot('liste-mobil');
 assert.match(await doc.innerText(),/01.04.2040/);
 assert.match(await doc.innerText(),/04.04.2040 · 10:15/);
 const list=(await api('todos',undefined,'GET')).todos.filter(it=>it.caseId===id);
 assert.equal(list.length,1);assert.equal(list[0].itemType,'followup');assert.equal(list[0].sourceId,deadline.sourceId);
 await click('cancel');await page.setViewportSize({width:1440,height:1000});
 await upload('Unbekannt-49');
 assert.equal(await field('assign').inputValue(),'');
 await click('ebcase-match');assert.match(await doc.innerText(),/Kein eindeutiger Treffer/);
 assert.deepEqual(errors,[]);
 console.log('PASS eBO Fallbezug, Konflikt, Bestätigungsabbruch, Kalender, Frist, Warnungen, Wiedervorlage, Dublettenschutz, Mobilansicht, Nachprüfung');
}catch(error){
 if(page&&process.env.QA_EBO_DIR){
   await page.screenshot({path:path.join(process.env.QA_EBO_DIR,'failure.png')}).catch(()=>{});
   console.error(await page.locator('dialog.ebo').allInnerTexts().catch(()=>[]));
 }
 throw error;
}finally{if(browser)await browser.close();await stop();fs.rmSync(root,{recursive:true,force:true})}})().catch(error=>{console.error(error);process.exitCode=1});
