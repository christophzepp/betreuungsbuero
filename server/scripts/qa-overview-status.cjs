'use strict';
// Vollständige HTML, echte Statusrouten mit SQLite. Kein Zugriff auf produktive Konten.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-overview-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.db'),DOCUMENTS_DATA_ROOT:path.join(root,'files'),
  ENCRYPTION_KEY:'8'.repeat(64),SESSION_SECRET:'test-only-overview-status',MAILBOX_WATCH:'0'});
const db=require('../src/database'),app=require('express')(),pw=require('playwright');
const user={id:1,isAdmin:true,displayName:'Testnutzer'};
const cases=[{id:'a',label:'Mara Beispiel'},{id:'b',label:'Jonas Muster'}];
const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
const fr={id:'deadline',title:'Testfrist',dueDate:date,category:'sonstige',status:'offen',routing:'none',source:'manual'};
const first={person:{firstName:'Mara',lastName:'Beispiel'},fristen:[]};
const second={person:{firstName:'Jonas',lastName:'Muster'},fristen:[fr]};
db.prepare("INSERT INTO users(id,username,password_hash,is_admin,active,allow_online) VALUES (1,'test','x',1,1,1)").run();
for(const c of cases)db.prepare('INSERT INTO cases(id,label,owner_user_id,stammdaten_json) VALUES(?,?,1,?)').run(c.id,c.label,JSON.stringify(c.id==='a'?first:{...second,large:'x'.repeat(2000000)}));
for(const type of ['task','followup'])db.prepare("INSERT INTO todos(id,title,due_at,case_id,case_label,item_type) VALUES(?,?,?,'b',?,?)").run(type,type==='task'?'Aufgabe prüfen':'Wiedervorlage: Unterlagen prüfen',date,cases[1].label,type);
const traffic=[];
app.use(require('express').json(),(req,res,next)=>{
  req.session={userId:1,isAdmin:true,mode:'online',canEditCases:true,canViewCases:true,displayName:'Testnutzer'};
  traffic.push({method:req.method,path:req.path,bytes:Number(req.headers['content-length']||0)});
  next();
});
app.get('/',(req,res)=>res.sendFile(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html')));
// Die Startprüfung vor der synthetischen Anmeldung muss abgeschlossen sein.
// Eine leere 200-Antwort löst verspätet den Fallback in den lokalen Modus aus.
app.get('/api/me',(req,res)=>res.status(401).json({error:'Testanmeldung ausstehend'}));
app.get('/api/cases',(req,res)=>res.json({cases}));
app.use('/api/todos',require('../src/modules/calendar/todo-routes'));
app.use('/api/cases',require('../src/modules/cases/routes'));
app.get('/api/calendar/events/attachments-map',(req,res)=>res.json({map:{}}));
app.use('/api',(req,res)=>res.json({items:[],messages:[],events:[],snoozes:[],files:[],connections:[]}));
let server,browser;
(async()=>{
 try{
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await pw[process.env.QA_BROWSER||'chromium'].launch({headless:true});
  const taskUrl='/api/todos/task/status',followUrl='/api/todos/followup/status',frUrl='/api/cases/b/stammdaten/fristen/deadline/status';
  for(const [kind,selector,endpoint,overview=false] of [
    ['task','.at-row input[data-tw-complete="task"]',taskUrl],
    ['followup','.wv-row button[data-quick-status="todo:followup"]',followUrl],
    ['deadline','.fd-row button[data-status-id$="b:deadline"]',frUrl],
    ['task','[data-cov-id="b::todo-task"] .cov-followup-complete',taskUrl,true],
    ['followup','[data-cov-id="b::todo-followup"] .cov-followup-complete',followUrl,true],
    ['deadline','[data-cov-id="b::frist-0"] .cov-followup-complete',frUrl,true]
  ]){
   const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'de-DE',serviceWorkers:'block'});
   const errors=[];
   page.setDefaultTimeout(7000);
   page.on('pageerror',err=>errors.push(err.message));
   await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
   await page.goto(origin,{waitUntil:'domcontentloaded',timeout:90000});
   await page.locator('#loginGateForm').waitFor({state:'attached'});
   await page.evaluate(({first,second,cases,user})=>{
    window.__appMode='online';window.__demoModus=false;window.__currentUser=user;
    window.__activeServerCaseId='a';window.__offenerFallId=()=>window.__activeServerCaseId;
    window.__qaActive=state.caseData=structuredClone(first);
    window.__onlineCaseCache=new Map(cases.map((c,i)=>[c.id,{label:c.label,data:{stammdaten:i?second:first,documentationEntries:[]}}]));
    window.__qaOpened=[];window.__qaPreloads=0;
    window.__onlinePreloadCases=async()=>{window.__qaPreloads++};
    window.__onlineCaseSync={preloadCache:window.__onlinePreloadCases,open:async id=>{__qaOpened.push(id);throw Error('Unerwarteter Fallwechsel')}};
    document.getElementById('loginGateOverlay')?.remove();
    const start=document.getElementById('startPage');start.hidden=false;start.classList.remove('hidden');
   },{first,second:{...second,fristen:JSON.parse(db.prepare("SELECT stammdaten_json FROM cases WHERE id='b'").get().stammdaten_json).fristen},cases,user});
   // Zwei Sekunden nach dem Parsen startet die Wiedervorlagen-Kachel ihren
   // eigenen Abruf, falls sie bereits online ist. Bei langsamem Seitenaufbau
   // läuft der Timer noch vor dem Login und es gibt keine Mail-Abfrage.
   await page.waitForFunction(()=>performance.now()-performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd>2600);
   await page.evaluate(async ({kind,overview})=>{
    if(overview){
     await window.openCaseOverview(true);
     window.__caseOverview.setCase('__all_cases__');
     return;
    }
    if(kind==='task')await window.openTodoFullView();
    if(kind==='followup')await window.openFollowupsWorkspace();
    if(kind==='deadline'){await window.openFristenModal();await window.__frScope('all')}
   },{kind,overview});
   const button=page.locator(selector).first();
   try{
    await button.waitFor();
    if(overview)await page.locator('.cov-shell .cov-loading').waitFor({state:'hidden'});
    const before=await page.evaluate(()=>__qaPreloads);
    traffic.length=0;
    const start=performance.now();
    const [response]=await Promise.all([page.waitForResponse(r=>r.url()===origin+endpoint&&r.request().method()==='PATCH'),button.click({timeout:3000})]);
    const body=await response.json();
    assert.equal(response.status(),200,body.error);
    assert.equal(body.caseId,'b');
    if(kind==='deadline'){
     assert.equal(body.fristen[0].status,overview?'offen':'erledigt');
     assert.equal(JSON.parse(db.prepare("SELECT stammdaten_json FROM cases WHERE id='b'").get().stammdaten_json).large.length,2000000);
     await page.waitForFunction(expected=>__onlineCaseCache.get('b').data.stammdaten.fristen[0].status===expected,overview?'offen':'erledigt');
    }else{
     assert.equal(body.todo.done,!overview);
     assert.equal(db.prepare('SELECT done FROM todos WHERE id=?').get(kind).done,overview?0:1);
    }
    const elapsed=Math.round(performance.now()-start);
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(()=>[__qaOpened,__qaPreloads,state.caseData===__qaActive,__activeServerCaseId]),[[],before,true,'a']);
    assert.deepEqual(traffic.filter(t=>t.method!=='GET').map(t=>t.path),[endpoint]);
    assert.deepEqual(traffic.filter(t=>t.method==='GET'&&/^\/api\/cases\/[^/]+\/(?:load|stammdaten|doku-entries)/.test(t.path)),[]);
    // Beim Öffnen können noch Abfragen für die Startansicht laufen. Der
    // Statuswechsel selbst darf anschließend keinen Listenabruf anstoßen.
    const afterPatch=traffic.slice(traffic.findIndex(t=>t.method==='PATCH')+1);
    assert.deepEqual(afterPatch.filter(t=>t.method==='GET'&&['/api/todos','/api/calendar/events'].includes(t.path)),[]);
    assert.ok(traffic.find(t=>t.path===endpoint).bytes<4096);
    assert.ok(JSON.stringify(body).length<12000);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({kind,overview,elapsedMs:elapsed,replyBytes:Buffer.byteLength(JSON.stringify(body)),traffic}));
   }catch(error){
    console.error(kind,errors,traffic.slice(-12),await page.locator('#modalBody').innerText().then(s=>s.slice(0,550)),await page.evaluate(()=>[window.__qaOpened,window.__appMode,[...document.querySelectorAll('[data-cov-id]')].map(e=>e.dataset.covId)]));
    throw error;
   }
   await page.close();
  }
 }finally{
  await browser?.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  db.close();fs.rmSync(root,{recursive:true,force:true});
 }
})().catch(error=>{console.error(error);process.exitCode=1});
