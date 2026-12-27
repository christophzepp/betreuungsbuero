'use strict';
// Full server + browser smoke test, exclusively against an isolated temporary runtime.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawn,execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const engine=require(process.env.PLAYWRIGHT_MODULE||'playwright')[process.env.QA_BROWSER||'chromium'];
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-db-first-')),serverRoot=path.resolve(__dirname,'..');
const port=20000+Math.floor(Math.random()*20000),url='http://127.0.0.1:'+port;
const env={...process.env,RUNTIME_ROOT:root,DB_PATH:path.join(root,'database/app.sqlite3'),DATA_DIR:path.join(root,'data'),DOCUMENTS_DATA_ROOT:path.join(root,'data'),RUNTIME_SECRETS_DIR:path.join(root,'secrets'),DOCUMENT_RECOVERY_KEY_FILE:path.join(root,'secrets/document-key'),TOTAL_BACKUP_DESTINATION:path.join(root,'backups'),RUNTIME_ARTIFACT_RESTORE_STATE_DIR:path.join(root,'restore'),EXTENSION_ARTIFACTS_DIR:path.join(root,'extensions'),SESSION_SECRET:crypto.randomBytes(32).toString('hex'),ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),COOKIE_SECURE:'0',PORT:String(port)};
let child,browser,logs='';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function start(){child=spawn(process.execPath,['index.js'],{cwd:serverRoot,env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);for(let i=0;i<150;i++){try{if((await fetch(url+'/api/setup/state')).ok)return}catch(_){}if(child.exitCode!==null)throw new Error(logs);await delay(100)}throw new Error('Server start timed out: '+logs)}
async function stop(){if(!child||child.exitCode!==null)return;await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM')})}
(async()=>{try{
 execFileSync(process.execPath,['tools/admin/create-admin.js','--username','qa-admin','--password','Synthetic-only-Password-2846!','--admin','--online'],{cwd:serverRoot,env,stdio:'pipe'});
 await start();browser=await engine.launch({headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'UTC'});
 await page.route('**/*',route=>route.request().url().startsWith(url)?route.continue():route.abort());
 const login=await page.request.post(url+'/api/login',{data:{username:'qa-admin',password:'Synthetic-only-Password-2846!',mode:'online'}});assert.equal(login.status(),200);assert.equal((await login.json()).user.id,1);console.log('PASS Initial administrator has ID 1');
 async function api(endpoint,data,method='POST'){
   const response=await page.request.fetch(url+'/api/'+endpoint,{method,data});
   assert.ok(response.ok(),endpoint+' HTTP '+response.status());
   return response.json();
 }

 const errors=[],templates=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')console.log('Browser:',m.text().slice(0,260))});
 page.on('request',req=>{
   const pathname=new URL(req.url()).pathname;
   if(pathname.startsWith('/api/templates/'))templates.push(pathname);
   if(pathname.startsWith('/api/cases'))requests.push([req.method(),pathname]);
 });
 const prepare=async(name)=> (await api('cases/import-new',{
   label:name+', Eva',fileNumber:'AZ '+name,
   stammdaten:{person:{lastName:name,firstName:'Eva'},care:{fileNumber:'AZ '+name},
     livelihood:{income:[{description:name+' Rente',total:'125',frequency:'monatlich',monthly:'125'}],expenses:[]},
     handkasse:[{date:'2026-04-04',type:'einnahme',amount:11,purpose:name+' Barkasse'}],
     approvals:[{matter:name+' Vertrag'}],
     healthInfo:{diagnoses:[{text:name+' Testdiagnose'}]},
     fristen:[{title:name+' Meldung',dueDate:'2026-10-12'}],
     assets:{begin:[{category:'Sonstiges',details:name+' Sammlung',amount:123}]},
     goalDecisionPlanning:{records:[{type:'need',title:name+' Hilfsmittel'}]}
   },
   contacts:[{role:'Vermieter',institution:name+' Immobilien'}],
   dokuEntries:[{date:'2026-10-10',type:'Telefonat',note:name+' Gespräch',row:4}]
 })).case.id;
 const a=await prepare('Beispiel'),b=await prepare('Muster');
 const bulkIds=[a,b],groups=[];
 if(process.env.QA_BULK_ONLY){
   for(let i=2;i<60;i++)bulkIds.push(await prepare('Test'+i));
   // The global start-up gate releases optional UI after 4.5 s, including on a
   // slow server. The case already being opened still needs only one request.
   if(process.env.QA_SLOW_START)await page.route(url+'/api/cases/*/load',async route=>{
     await delay(6500);
     return route.continue();
   },{times:1});
   page.on('request',req=>{
     const parsed=new URL(req.url());
     if(parsed.pathname==='/api/cases/cross-case')groups.push(parsed.searchParams.getAll('id'));
   });
 }
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__currentUser?.id===1);
 await page.evaluate(()=>window.__appVisualReady);
 const intro=page.locator('#modeIntroNext');
 await intro.waitFor({state:'visible'});await intro.click();
 page.setDefaultTimeout(40000);
 await page.evaluate(()=>{
   window.__qaWorkbookCalls=[];
   for(const name of ['open','workbook','sheet']){
     const prior=XLSX[name];
     XLSX[name]=function(...args){window.__qaWorkbookCalls.push(name);return prior.apply(this,args)};
   }
 });
 await delay(2800);
 if(process.env.QA_BULK_ONLY){
   await page.waitForFunction(()=>window.__activeServerCaseId&&window.__onlineCaseCache?.size===60,null,{timeout:60000});
   const {active,ids,overview,calls}=await page.evaluate(()=>({
     active:window.__activeServerCaseId,ids:[...window.__onlineCaseCache.keys()],
     overview:[...window.__onlineCaseCache.values()].filter(c=>c.overview).length,
     calls:window.__qaWorkbookCalls
   }));
   const loads=requests.filter(([,p])=>p.endsWith('/load'));
   console.log({loads:loads.length,groups:groups.map(g=>g.length),overview,templates:templates.length,calls:calls.length});
   assert.deepEqual(loads,[['GET','/api/cases/'+active+'/load']]);
   assert.deepEqual(groups.map(g=>g.length).sort((a,b)=>a-b),[11,24,24]);
   assert.deepEqual([...groups.flat(),active].sort(),bulkIds.sort());
   assert.deepEqual(ids.sort(),bulkIds);
   assert.equal(overview,59);
   assert.deepEqual(templates,[]);
   assert.deepEqual(calls,[]);
   assert.deepEqual(errors,[]);
   console.log('PASS 60 echte SQLite-Akten beim Start, alle 59 Übersichten genau einmal geladen');
   return;
 }
 const times=await page.evaluate(async ids=>{
   const metrics=[];
   for(const id of ids){
     const t=performance.now();
     await window.__onlineCaseSync.open(id);
     if(window.__activeServerCaseId!==id)throw Error('Fallwechsel fehlgeschlagen');
     metrics.push(Math.round(performance.now()-t));
   }
   return metrics;
 },[a,b,a,b,a]);
 const check=await page.evaluate(()=>({
   mode:window.__appMode,calls:__qaWorkbookCalls,master:!!parsedMasterArchive,address:!!parsedAddressArchive,
   suggestions:__dokuSuggestions.actor?.length,contacts:state.caseData.contacts.length,
   pending:window.dokuPendingExcelChanges(),id:__activeServerCaseId
 }));
 console.log({times,check,templates:templates.length,loads:requests.filter(([,p])=>p.endsWith('/load')).length});
 if(process.env.QA_BASELINE)return;
 assert.deepEqual(templates,[]);
 assert.deepEqual(check,{mode:'online',calls:[],master:false,address:false,suggestions:46,contacts:1,pending:false,id:a});
 if(process.env.QA_MODULES_ONLY){
   // Exercise the real entry points separately from import/export. In this run
   // neither a template request nor local workbook parsing should be necessary.
   const modules=[
     'HousingModal','GoalDecisionPlanning','HealthModal','LebensunterhaltModal',
     'VermoegenModal','SchuldenModal','HandkasseModal','ApprovalsModal',
     'DocumentationView','KontaktMonitor','BueroAddressModal','DokumenteModal',
     'InboxModal','BetreuungsuebersichtModal','BueroFinanzenModal','FinanceModal',
     'InvoiceModal','MileageModal','BankingModal','OfficeBankingModal',
     'QualifikationsManager','CalendarFullView','TodoFullView','FristenModal'
   ];
   const dialogs=[];
   page.on('dialog',async dialog=>{dialogs.push(dialog.message());await dialog.dismiss()});
   for(const name of modules){
     await page.evaluate(async name=>{await window['open'+name]()},name);
     await delay(400);
     await page.evaluate(()=>closeModal());
     assert.deepEqual(templates,[],name+' hat Vorlagen abgerufen');
     assert.deepEqual(await page.evaluate(()=>__qaWorkbookCalls),[],name+' hat Excel geöffnet');
     assert.equal(await page.evaluate(()=>__activeServerCaseId),a);
     assert.deepEqual(errors,[]);
     assert.deepEqual(dialogs,[]);
     console.log('PASS Modulaufruf ohne Excel',name);
   }
   await delay(3000);
   assert.deepEqual(templates,[]);
   assert.deepEqual(await page.evaluate(()=>__qaWorkbookCalls),[]);
   assert.deepEqual(errors,[]);
   return;
 }
 // Keep A active. A lost acknowledgement must not cause a second debit in B.
 await page.evaluate(async()=>{closeModal();await window.__onlineCaseSync.preloadCache(true);await openCaseOverview(true)});
 const quickStart=requests.length;
 const sent=[];
 const quickRoute='**/stammdaten/quick-entries';
 await page.route(quickRoute,async route=>{
   sent.push(route.request().postDataJSON());
   const response=await route.fetch();
   if(sent.length===1&&response.ok())return route.fulfill({status:200,json:{}});
   return route.fulfill({response});
 });
 async function quick(key,variant,fields){
   await page.evaluate(({key,variant,id})=>window.__caseOverview.covqOpen(key,variant,{id,label:'Muster, Eva'}),{key,variant,id:b});
   const picker=page.locator('#covActionCase');
   if(await picker.count())await picker.selectOption(b);
   for(const [field,value] of Object.entries(fields))await page.locator('#covq_'+field).fill(value);
   const save=()=>page.evaluate(async key=>{
     await __caseOverview.covqSave(key);
     return document.getElementById('covqStatus')?.textContent||'';
   },key);
   if(key==='cash')assert.match(await save(),/Bestätigung fehlt/);
   assert.equal(await save(),'');
   assert.equal(await page.evaluate(()=>window.__activeServerCaseId),a);
 }
 await quick('cash','ausgabe',{purpose:'Direkte Auszahlung',amount:'15.33'});
 await quick('asset','begin',{category:'Sonstiges',details:'Direkte Position',amount:'33'});
 await quick('approval','beantragt',{category:'Sonstiges',matter:'Direkter Antrag'});
 await page.unroute(quickRoute);
 assert.equal(sent.length,4);
 assert.deepEqual(sent[0],sent[1]);
 assert.ok(!requests.slice(quickStart).some(([,p])=>p.endsWith('/load')));
 assert.deepEqual(templates,[]);
 for(const [id,count] of [[a,1],[b,2]]){
   const {data}=await api('cases/'+id+'/stammdaten',undefined,'GET');
   assert.equal(data.handkasse.length,count);
   assert.equal(data.assets.begin.length,count);
   assert.equal(data.approvals.length,count);
   const {entries}=await api('cases/'+id+'/doku-entries',undefined,'GET');
   assert.equal(entries.length,id===a?1:3);
 }
 await page.evaluate(()=>closeModal());
 assert.deepEqual(errors,[]);
 console.log('PASS Drei direkte Erfassungen in B bei aktiver Akte A, einschließlich Wiederholung nach fehlender Bestätigung');
 if(process.env.QA_QUICK_ONLY)return;
 await page.evaluate(async()=>{
   window.openAddressbookContactEditor(null);
   if(!document.querySelector('#modalBody .addressbook-editor-grid'))throw Error('Adressbuch gesperrt');
   closeModal();
   await window.__onlineRealtime.flush();
 });
 await delay(1400);
 const readCase=id=>api('cases/'+id+'/load',undefined,'GET');
 const serverBefore=await Promise.all([readCase(a),readCase(b)]);
 const startIndex=requests.length;
 const exported=await page.evaluate(async id=>{
   const current=state,contacts=JSON.stringify(state.caseData.contacts),doku=JSON.stringify(state.caseData.documentationEntries);
   const other=window.__onlineExportState(await __onlineCaseSync.fetchState(id));
   const snapshot=__onlineCaseSync.activeSnapshot();
   const files=await __onlineCaseSync.exportEntries(snapshot);
   const books=__onlineCaseSync.exportBooks();
   async function strings(bytes){
     const book=await XLSX.workbook(new File([bytes],'probe.xlsx')),text=[];
     for(const sh of book.sheets)text.push((await XLSX.sheet(book,sh)).flat().join(' '));
     return text.join('\n');
   }
   const result=[];
   for(const [name,value] of [['Beispiel',snapshot],['Muster',other]]){
     const {master,address}=await __onlineCaseSync.onlineWorkingFiles(value,books);
     const text=await strings(master);
     const tabs=['Rente','Barkasse','Vertrag','Testdiagnose','Meldung','Sammlung','Hilfsmittel','Gespräch'];
     const addresses=await strings(address);
     result.push({name,missing:tabs.filter(t=>!text.includes(name+' '+t)),contact:addresses.includes(name+' Immobilien'),other:(text+addresses).includes(name==='Beispiel'?'Muster Immobilien':'Beispiel Immobilien')});
   }
   const single=files.filter(f=>f.name.endsWith('.xlsx'));
   window.__qaMasterPair=single;
   const contents=JSON.parse(new TextDecoder().decode(files.find(f=>f.name.endsWith('Datensicherung.json')).data));
   const before={contacts:JSON.parse(contacts),doku:JSON.parse(doku)};
   const after={contacts:state.caseData.contacts,doku:state.caseData.documentationEntries};
   return {result,books:single.length,master:!!parsedMasterArchive,address:!!parsedAddressArchive,
     correct:contents.caseData.person.lastName==='Beispiel',unchanged:state===current,before,after};
 },b);
 const {before,after,...report}=exported;
 console.log('Excel, JSON und Fachblätter',JSON.stringify(report));
 for(const item of exported.result){
   assert.deepEqual(item.missing,[]);
   assert.equal(item.contact,true);
   assert.equal(item.other,false);
 }
 assert.equal(exported.books,2);
 assert.ok(exported.correct&&exported.unchanged&&!exported.master&&!exported.address);
 assert.deepEqual(JSON.parse(JSON.stringify(after)),before);
 assert.deepEqual(await Promise.all([readCase(a),readCase(b)]),serverBefore);
 assert.deepEqual(requests.slice(startIndex).filter(([method])=>method!=='GET'),[]);
 assert.deepEqual(errors,[]);
 console.log('PASS Onlinebetrieb ohne Excel und getrennter Export für beide Akten');
 // Exercise the real download and change the visible case while the browser is packing.
 const {unzipSync,strFromU8}=require('fflate');
 const [download]=await Promise.all([
   page.waitForEvent('download',{timeout:140000}),
   page.evaluate(async id=>{
     const exporting=window.downloadAllCasesZip({workingData:true});
     await __onlineCaseSync.open(id);
     await exporting;
     if(window.__activeServerCaseId!==id||state.caseData.person.lastName!=='Muster')throw Error('Export hat den Fall gewechselt');
   },b)
 ]);
 assert.match(download.suggestedFilename(),/Arbeitsdatenexport \(online\)\.zip$/);
 const bundle=unzipSync(fs.readFileSync(await download.path()));
 const info=JSON.parse(strFromU8(bundle['Büroorganisation/EXPORT-INFO.json']));
 assert.equal(info.cases,2);
 assert.deepEqual(info.warnings,[]);
 assert.ok(Object.keys(bundle).some(k=>k.endsWith(' Betreuungsorganisation.xlsx')));
 for(const name of ['Beispiel','Muster']){
   const files=Object.keys(bundle).filter(k=>k.startsWith(name+', Eva'));
   const json=JSON.parse(strFromU8(bundle[files.find(k=>k.endsWith(' Datensicherung.json'))]));
   assert.equal(json.caseData.person.lastName,name);
   for(const [suffix,term] of [['Stammdaten','Rente'],['Adressverzeichnis','Immobilien']]){
     const sheet=unzipSync(bundle[files.find(k=>k.endsWith(' '+suffix+'.xlsx'))]);
     const xml=Object.keys(sheet).filter(k=>k.startsWith('xl/worksheets/')).map(k=>strFromU8(sheet[k])).join('');
     assert.ok(xml.includes(name+' '+term));
     assert.ok(!xml.includes((name==='Muster'?'Beispiel':'Muster')+' '+term));
   }
 }
 console.log('PASS Echter ZIP-Gesamtexport bei gleichzeitigem Fallwechsel');
 // Exercise the real chooser and import dialog with the two newly exported files.
 await page.evaluate(async()=>{
   if(await __onlineCaseSync.close()===false)throw Error('Fall konnte nicht geschlossen werden');
   await __onlineCaseSync.openAdmin();
 });
 const uploads=await page.evaluate(async()=>{
   const encode=bytes=>new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(reader.result.split(',')[1]);
     reader.onerror=()=>reject(reader.error);
     reader.readAsDataURL(new Blob([bytes]));
   });
   return {zip:await encode(phase4ZipStore(window.__qaMasterPair)),
     pair:await Promise.all(window.__qaMasterPair.map(async f=>({name:f.name,data:await encode(f.data)})))};
 });
 async function importPair(direct=false){
   const [chooser]=await Promise.all([
     page.waitForEvent('filechooser'),
     page.evaluate(direct=>{window.__qaImport=direct?__onlineCaseSync.migrateFromFiles():__onlineCaseSync.importSingleZip()},direct)
   ]);
   if(direct){
     const files=uploads.pair.slice().sort((a,b)=>a.name.localeCompare(b.name));
     assert.match(files[0].name,/Adressverzeichnis/);
     await chooser.setFiles(files.map(f=>({name:f.name,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(f.data,'base64')})));
   }else await chooser.setFiles({name:'Fall.zip',mimeType:'application/zip',buffer:Buffer.from(uploads.zip,'base64')});
   const last=page.locator('#migCaseLastName');
   await last.waitFor({state:'attached'});
   assert.equal(await last.inputValue(),'Beispiel');
   assert.equal(await page.locator('#migCaseFirstName').inputValue(),'Eva');
   await page.evaluate(()=>window.__renderOnlineCasesPanel());
   await last.fill('Neuanlage');
   await page.locator('#migCaseFileNumber').fill('AZ Neuanlage');
   await page.evaluate(async()=>{
     __onlineCaseSync.__migConfirm();
     await Promise.race([window.__qaImport,new Promise((_,reject)=>setTimeout(()=>reject(Error('Import nicht abgeschlossen')),30000))]);
   });
 }
 await importPair();
 const created=await page.evaluate(()=>({
   person:state.caseData.person.lastName,contact:state.caseData.contacts[0]?.institution,
   id:__activeServerCaseId,books:!!(parsedMasterArchive||parsedAddressArchive||state.files.masterBinary||state.files.addressBinary)
 }));
 assert.ok(created.id&&created.id!==a&&created.id!==b);
 assert.deepEqual(created,{id:created.id,person:'Neuanlage',contact:'Beispiel Immobilien',books:false});
 await page.evaluate(async()=>{await __onlineCaseSync.close();__onlineCaseSync.openAdmin()});
 const dialogs=[];
 page.once('dialog',async dialog=>{dialogs.push(dialog.message());await dialog.dismiss()});
 await importPair(true);
 assert.match(dialogs[0],/bleibt unverändert/);
 assert.ok(await page.evaluate(()=>!window.__activeServerCaseId&&!state.caseData.person?.lastName&&!state.caseData.contacts?.length));
 assert.equal((await api('cases',undefined,'GET')).cases.length,3);
 assert.equal(requests.filter(([verb,p])=>verb==='POST'&&p==='/api/cases/import-new').length,1);
 assert.ok(!requests.some(([,p])=>p.endsWith('/migrate')));
 console.log('PASS Excel-Neuanlage und Abbruch bei Dublette ohne Überschreiben');
 const local=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'UTC'});
 await local.route('**/*',route=>route.request().url().startsWith('file:')?route.continue():route.abort());
 await local.goto(require('node:url').pathToFileURL(path.resolve(serverRoot,'../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html')).href,{waitUntil:'domcontentloaded'});
 await local.waitForFunction(()=>window.__appMode==='local');
 const localCheck=await local.evaluate(async()=>{
   await window.__localEmptyCase073.create();
   state.caseData.person={firstName:'Eva',lastName:'Lokal'};
   state.caseData.contacts=[{institution:'Lokaler Kontakt',_pendingWrite:true}];
   const files=await window.__collectSingleCaseBackupEntries();
   return {master:!!parsedMasterArchive?.archive,address:!!parsedAddressArchive?.archive,
     books:files.filter(x=>x.name.endsWith('.xlsx')).length,json:files.some(x=>x.name.endsWith('Datensicherung.json'))};
 });
 assert.deepEqual(localCheck,{master:true,address:true,books:2,json:true});
 assert.deepEqual(errors,[]);
 console.log('PASS Lokale Einzeldatei mit beiden Arbeitsmappen und JSON');
}finally{if(browser)await browser.close();await stop();fs.rmSync(root,{recursive:true,force:true})}})().catch(error=>{console.error(error);process.exitCode=1});

