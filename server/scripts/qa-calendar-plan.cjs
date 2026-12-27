'use strict';
// Vollständige HTML, echte Statusrouten mit SQLite. Kein Zugriff auf produktive Konten.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.db'),DOCUMENTS_DATA_ROOT:path.join(root,'files'),
  ENCRYPTION_KEY:'8'.repeat(64),SESSION_SECRET:'test-only-overview-status',MAILBOX_WATCH:'0'});
const db=require('../src/database'),app=require('express')(),pw=require('playwright');
const user={id:1,isAdmin:true,displayName:'Testnutzer'};
const cases=[{id:'a',label:'Mara Beispiel'},{id:'b',label:'Jonas Muster'}];
const now=process.env.QA_CALENDAR_DETAILS==='1'?new Date('2027-03-01T12:00:00'):new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
const fr={id:'deadline',title:'Testfrist',dueDate:date,category:'sonstige',status:'offen',routing:'none',source:'manual'};
const first={person:{firstName:'Mara',lastName:'Beispiel'},fristen:[]};
const second={person:{firstName:'Jonas',lastName:'Muster'},fristen:[fr]};
db.prepare("INSERT INTO users(id,username,password_hash,is_admin,active,allow_online) VALUES (1,'test','x',1,1,1)").run();
for(const c of cases)db.prepare('INSERT INTO cases(id,label,owner_user_id,stammdaten_json) VALUES(?,?,1,?)').run(c.id,c.label,JSON.stringify(c.id==='a'?first:{...second,large:'x'.repeat(2000000)}));
for(let i=1;i<=50;i++)db.prepare("INSERT INTO todos(id,title,due_at,case_id,case_label,item_type) VALUES(?,?,?,'b',?,?)").run('t'+i,'Aufgabe '+i,date,cases[1].label,'task');
for(let i=1;i<=4;i++)db.prepare("INSERT INTO todos(id,title,due_at,case_id,case_label,item_type) VALUES(?,?,?,'b',?,?)").run('f'+i,'Wiedervorlage '+i,date,cases[1].label,'followup');
for(const type of ['followup'])db.prepare("INSERT INTO todos(id,title,due_at,case_id,case_label,item_type) VALUES(?,?,?,'b',?,?)").run(type,type==='task'?'Aufgabe prüfen':'Wiedervorlage: Unterlagen prüfen',date,cases[1].label,type);

for(let i=1;i<=3;i++)db.prepare("INSERT INTO calendar_events(id,title,start_at,end_at,all_day,case_id,case_label) VALUES(?,?,?,?,?,'b',?)").run('e'+i,'Termin '+i,date+'T'+(i===3?'00':'10')+':00:00',date+'T'+(i===3?'00':'11')+':00:00',i===3?1:0,cases[1].label);
second.fristen=Array.from({length:9},(_,i)=>({...fr,id:'d'+i,title:'Frist '+i,officeDeadline:i<2,calendarPlan:1,routing:'calendar',dueTime:i===1?'14:30':'',todoId:i===0?'previous-task':''}));
db.prepare("INSERT INTO todos(id,title,due_at,case_id,case_label,item_type) VALUES('previous-task','Alte Zusatzaufgabe',?,'b',?,'task')").run(date,cases[1].label);
db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='b'").run(JSON.stringify(second));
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
for(const [url,file] of [['cleanup','cleanup-routes'],['reminders','reminder-routes'],['series','series'],['day-index','day-index'],['','routes']]){
 const mod=require('../src/modules/calendar/'+file);app.use('/api/calendar/'+url,mod.router||mod);
}
app.use('/api',(req,res)=>res.json({items:[],messages:[],events:[],snoozes:[],files:[],connections:[]}));
let server,browser;
(async()=>{
 try{
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await pw[process.env.QA_BROWSER||'chromium'].launch({headless:true});

  const mobile=process.env.QA_MOBILE==='1';
   const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile,locale:'de-DE',serviceWorkers:'block',
     ...(mobile?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}:{})});
   const errors=[];
   page.setDefaultTimeout(7000);
   page.on('pageerror',err=>errors.push(err.message));
   await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
   await page.goto(origin,{waitUntil:'domcontentloaded',timeout:90000});
   await page.locator('#loginGateForm').waitFor({state:'attached'});
   await page.waitForFunction(()=>performance.now()-performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd>2600);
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

   page.on('response',r=>{if(r.status()>=400)console.error(r.status(),new URL(r.url()).pathname)});
   const shot=async label=>{if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT, (process.env.QA_BROWSER||'chromium')+(mobile?'-mobile-':'-')+label+'.png')})};
   try{
    if(mobile){
      await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
      await page.waitForSelector('#mobileOnlineShell');
      if(await page.locator('#modeIntroNext').isVisible())await page.locator('#modeIntroNext').click();
    }
    if(process.env.QA_CALENDAR_DETAILS==='1'){
      await require('./qa-calendar-details.cjs')(page,db,shot,mobile);
      assert.deepEqual(errors,[]);
      return;
    }
    await page.evaluate(async mobile=>{
      await window.openCalendarFullView();
      await window.__calendarSetView('day');
    },mobile);
    const counts=page.locator('.kp-counts:visible').first();
    await counts.waitFor();
    for(const [k,n] of [['fristen',9],['tasks',50],['followups',5]])assert.equal(await counts.locator('[data-kind="'+k+'"]').getAttribute('title').then(t=>Number(t.split(' ')[0])),n);
    await shot('day');
    await counts.locator('[data-kind="tasks"]').click();
    assert.equal(await page.locator('.kp-panel section').count(),50);
    await page.locator('.kp-panel [data-kp="block"]').first().click();
    await page.locator('#kp-duration').fill('45');
    await page.locator('.kp-panel [data-kp="create"]').click();
    await page.locator('.kp-panel').waitFor({state:'hidden'});
    const block=db.prepare("SELECT start_at,end_at FROM calendar_events WHERE title='Bearbeitungszeit'").get();
    assert.equal((Date.parse(block.end_at)-Date.parse(block.start_at))/60000,45);
    assert.equal(db.prepare("SELECT count(*) n FROM todos").get().n,56);
    console.log('Zeitblock 45 min OK');
    await page.evaluate(()=>window.openFristenModal());
    await page.locator('#fristenWorkspace [data-action=new]:visible').first().click();
    console.log('Fallauswahl',await page.evaluate(()=>[window.__appMode,[...window.__onlineCaseCache.keys()],[...document.querySelectorAll('#frF_case option')].map(e=>e.value)]));
    await page.locator('#fd-editor [name=caseId]').selectOption('b');
    await page.locator('#frF_title').fill('Zehnte Frist');
    await page.locator('#frF_dueDate').fill(date);
    await page.locator('#fd-editor [data-cr-field=critical]').check();
    await page.locator('#fd-editor [data-cr-field=officeDeadline]').check();
    await shot('editor');
    await page.locator('#fd-editor [data-action=save]').click();
    await page.locator('#fd-editor').waitFor({state:'hidden'});
    const deadlines=()=>JSON.parse(db.prepare("SELECT stammdaten_json FROM cases WHERE id='b'").get().stammdaten_json).fristen;
    const saved=deadlines().find(f=>f.title==='Zehnte Frist');
    assert(saved);assert.equal(saved.critical,true);assert.equal(saved.officeDeadline,true);
    assert.deepEqual(saved.warningDays,[7,1,0]);assert.equal(saved.warningTime,'08:00');
    assert.equal(saved.routing,'calendar');assert.equal(saved.todoId,'');
    assert.equal(db.prepare('SELECT all_day FROM calendar_events WHERE id=?').get(saved.calEventId).all_day,1);
    assert.deepEqual(await page.evaluate(()=>__qaOpened),[]);
    console.log('10 Fristen, 3 Bürofristen, keine neue Aufgabe, kein Fallwechsel');
    await page.evaluate(()=>window.openCalendarFullView());
    await page.locator('[data-kp-day][data-kind=fristen][title="10 Fristen"]:visible').first().click();
    assert.equal(await page.locator('.kp-panel section').count(),10);
    await page.locator('.kp-panel section').filter({hasText:'Zehnte Frist'}).locator('[data-kp=open]').click();
    await page.locator('#fristenWorkspace [data-action=edit]:visible').first().click();
    await page.locator('#fd-editor [name=dueTime]').fill('11:30');
    await page.locator('#fd-editor [data-action=save]').click();
    await page.locator('#fd-editor').waitFor({state:'hidden'});
    const changed=deadlines().find(f=>f.id===saved.id);
    assert.equal(changed.calEventId,saved.calEventId);
    assert.equal(changed.dueTime,'11:30');
    assert.equal(changed.critical,true);
    assert.equal(changed.officeDeadline,true);
    assert.equal(db.prepare('SELECT all_day FROM calendar_events WHERE id=?').get(saved.calEventId).all_day,0);
    assert.deepEqual(await page.evaluate(()=>__qaOpened),[]);
    console.log('Frist aus Zähler geöffnet und Zeit geändert, gleiche Kennung, keine doppelte Altaufgabe');
    await page.evaluate(()=>window.openCalendarFullView());
    for(const mode of ['week','month','agenda']){
      await page.evaluate(m=>window.__calendarSetView(m),mode);
      if(mode==='agenda'){
        await page.locator('[data-kp-filter]').selectOption('fristen');
        await page.waitForFunction(()=>document.querySelectorAll('.calagenda-card,.cal-mobile-event').length===10);
      }else if(!mobile||mode==='week')await page.locator('[data-kp-day][title="10 Fristen"]:visible').first().waitFor();
      await shot(mode);
    }
    await page.locator('[data-kp=menu]:visible').first().click();
    await page.locator('[data-kp=privacy]').click();
    await page.getByText('Keine externen Ziele verfügbar.').first().waitFor();
    await page.locator('.kp-panel [data-kp=close]').click();
    // Arbeitskalender und Fristen aus einem bislang nicht geöffneten Fall.
    // Beim sofortigen Feldwechsel darf der Startfokus den Ort nicht nachträglich
    // verlassen. In WebKit landete so der Ort im Titel und wurde dort gespeichert.
    const focused=await page.evaluate(async()=>{
      await window.__calendarShowNewForm();
      const location=document.getElementById('calNewLocation');
      location.focus();
      await new Promise(resolve=>setTimeout(resolve,150));
      return document.activeElement?.id;
    });
    assert.equal(focused,'calNewLocation','Der Startfokus hat die Ortsangabe unterbrochen');
    await page.locator('#calNewTitle').fill('Hausbesuch');
    await page.locator('#calNewStartDate').fill(date);
    await page.locator('#calNewEndDate').fill(date);
    await page.locator('#calNewStartTime').fill('16:00');
    await page.locator('#calNewEndTime').fill('17:00');
    await page.locator('#calNewLocation').fill('Nur im Büro sichtbar');
    await page.locator('#calNewhasGuests').check();
    assert.equal(await page.locator('#calNewTitle').inputValue(),'Hausbesuch');
    assert.equal(await page.locator('#calNewLocation').inputValue(),'Nur im Büro sichtbar');
    await page.evaluate(()=>window.__calendarSaveForm());
    await page.locator('#calNewTitle').waitFor({state:'hidden'});
    const visit=db.prepare("SELECT start_at,end_at,location,has_guests,allow_location FROM calendar_events JOIN calendar_plan_links ON kind='event' AND local_id=calendar_events.id WHERE title='Hausbesuch'").get();
    assert.ok(visit,'Hausbesuch wurde nicht mit dem eingegebenen Titel gespeichert');
    assert.equal(visit.location,'Nur im Büro sichtbar');
    assert.equal(visit.start_at,date+'T16:00:00');
    assert.equal(visit.end_at,date+'T17:00:00');
    assert.equal(visit.has_guests,1);
    assert.equal(visit.allow_location,0);
    const info=await page.evaluate(async date=>{
      window.__dokAnalyseFristen={caseId:'b',label:'Jonas Muster',liste:[{datum:date,was:'Aktennachweis'}]};
      const notice=window.toast,log=[];
      window.toast=msg=>log.push(msg);
      try{await window.__dok.fristUebernehmen(0);return log;}finally{window.toast=notice;}
    },date);
    const ai=deadlines().find(f=>f.title==='Aktennachweis');
    assert.ok(ai?.calEventId,info.join(' '));
    assert.equal(ai.dueDate,date);
    assert.equal(ai.source,'ki');
    assert.equal(ai.todoId,'');
    assert.equal(ai.routing,'calendar');
    assert.deepEqual(await page.evaluate(()=>__qaOpened),[]);
    assert.equal(db.prepare("SELECT count(*) n FROM todos").get().n,56);
    console.log('Neuer Termin mit Gästen und interne Ortsangabe, KI-Frist im zweiten Fall ohne Wechsel OK');
    assert.deepEqual(errors,[]);
    console.log('OK',process.env.QA_BROWSER,mobile?'mobil':'Desktop');
   }catch(error){
     console.log('Fehler',errors.slice(0,5),await page.evaluate(()=>[document.querySelector('#fd-notice')?.textContent,document.querySelector('.kp-error')?.textContent,document.querySelector('.cal-workspace,.cal-mobile-view')?.innerText?.slice(0,380),document.querySelector('#fd-editor .fd-form-error')?.textContent]),traffic.slice(-6));
     await shot('error');throw error;
   }
 }finally{
  await browser?.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  db.close();fs.rmSync(root,{recursive:true,force:true});
 }
})().catch(error=>{console.error(error);process.exitCode=1});
