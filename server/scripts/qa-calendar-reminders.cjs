'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const req=createRequire(path.resolve(__dirname,'../package.json'));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-reminder-browser-'));
Object.assign(process.env,{DB_PATH:path.join(root,'cases.sqlite3'),RUNTIME_ROOT:root,ENCRYPTION_KEY:'8'.repeat(64),PUBLIC_BASE_URL:'https://test.example.invalid'});
const db=req('./src/database/index'),model=req('./src/modules/calendar/reminder-model'),express=req('express'),app=express();
const {chromium,webkit}=req('playwright');
const city='Europe/Berlin';
const now=model.localNow(new Date(),city),overdue=model.shift(now.day,-1);
const user={id:1,isAdmin:true,displayName:'Testnutzer'};
db.exec("INSERT INTO users(id,username,display_name,password_hash,allow_online,is_admin) VALUES(1,'owner','Büro','x',1,1),(2,'sub','Vertretung','x',1,0)");
db.exec("INSERT INTO persons(id,user_id) VALUES('owner',1),('deputy',2)");
db.exec("INSERT INTO cases(id,owner_user_id,label) VALUES('case-a',1,'Fall Test')");
db.exec("INSERT INTO cases(id,owner_user_id,label) VALUES('case-b',1,'Zweiter Test')");
db.exec("INSERT INTO case_access(case_id,user_id,level) VALUES('case-a',2,'write')");
db.prepare("INSERT INTO office_json(key,data_json) VALUES('vertretungsplan',?)").run(JSON.stringify({eintraege:[{person:'owner',vertretung:'deputy'}]}));
const cases=Array.from({length:10},(_,i)=>({id:'id'+i,dueDate:i===0?now.day:i===1?overdue:model.shift(now.day,5+i),calendarPlan:1,status:'offen',title:'Vorgang '+i,warningTime:'00:00',critical:i===0,officeDeadline:i<3}));
const reset=()=>{db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='case-a'").run(JSON.stringify({fristen:cases}));db.exec('DELETE FROM calendar_reminder_ack;DELETE FROM calendar_reminder_settings')};
app.use(express.json(),(r,s,next)=>{const id=Number(r.headers['x-test-user']||1);r.session={userId:id,isAdmin:id===1,displayName:'Test',mode:'online',canEditCases:true,canViewCases:true};next()});
app.use('/api/calendar/reminders',req('./src/modules/calendar/reminder-routes'));
app.get('/application',(r,s)=>s.sendFile(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html')));
app.get('/api/me',(r,s)=>s.status(401).json({error:'Synthetische Anmeldung ausstehend'}));
app.get('/api/cases',(r,s)=>s.json({cases:[{id:'case-a',label:'Fall Test'},{id:'case-b',label:'Zweiter Test'}]}));
app.use('/api/todos',req('./src/modules/calendar/todo-routes'));
app.use('/api/calendar/day-index',req('./src/modules/calendar/day-index'));
app.use('/api/calendar',req('./src/modules/calendar/routes'));
app.use('/api',(r,s)=>s.json({items:[],messages:[],events:[],snoozes:[],files:[],connections:[],map:{}}));
app.get('/calendar-reminder-sw.js',(r,s)=>s.sendFile(path.resolve(__dirname,'../frontend/calendar-reminder-sw.js')));
app.get('/calendar-reminders.js',(r,s)=>s.sendFile(path.resolve(__dirname,'../frontend/calendar-reminders.js')));
app.get('/',(r,s)=>s.type('html').send('<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="startTodayOverview"></div><div id="modalBody"><form id="fd-editor"><select name="priority"><option value="normal">normal</option><option value="high">hoch</option></select><div id="form"></div></form></div><script>window.__appMode="online";window.__currentUser={id:'+(r.headers['x-test-user']==='2'?'2':'1')+'};</script><script src="/calendar-reminders.js"></script></body></html>'));
async function scenario(browser,width,base){
  reset();
  const a=await browser.newPage({viewport:{width,height:824},locale:'de-DE',timezoneId:city,extraHTTPHeaders:{'x-test-user':'1'}});
  const b=await browser.newPage({viewport:{width,height:824},locale:'de-DE',timezoneId:city,extraHTTPHeaders:{'x-test-user':'2'}});
  const errors=[];
  for(const p of [a,b]){
    p.setDefaultTimeout(4500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    await p.goto(base);
    await p.getByRole('button',{name:'Bürofristen (3)'}).waitFor();
    assert.match(await p.locator('#cr-banner').innerText(),/1 fällig · 1 überfällig/);
    await p.getByRole('button',{name:'Bürofristen (3)'}).click();
    await p.locator('.cr-entry').first().waitFor();
    assert.equal(await p.locator('.cr-entry').count(),3);
  }
  await b.getByRole('button',{name:'Aus Bürofristen entfernen'}).first().click();
  await b.waitForFunction(()=>document.querySelectorAll('.cr-entry').length===2);
  await a.evaluate(()=>window.__calendarReminders.refresh());
  assert.equal(await a.locator('.cr-entry').count(),2);
  await a.locator('[data-cr-view=today]').click();
  await a.locator('[data-cr-confirm]').first().click();
  await a.getByText('Bestätigt von Büro.',{exact:false}).first().waitFor();
  await b.evaluate(()=>window.__calendarReminders.refresh());
  await b.locator('[data-cr-view=today]').click();
  assert.equal(await b.getByText('Bestätigt von Büro.',{exact:false}).count(),1);
  await a.locator('[data-cr-view=settings]').click();
  await a.locator('select[name=region]').selectOption('BW');
  await a.locator('[name=closed]').fill('2027-01-15');
  await a.getByRole('button',{name:'Büroarbeitstage speichern'}).click();
  await a.getByText('Die Büroarbeitstage wurden gespeichert.').waitFor();
  assert.equal(await a.locator('select[name=region]').inputValue(),'BW');
  assert.equal(await a.locator('.cr-body').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
  await a.locator('[data-cr-close]').click();
  await a.evaluate(()=>{document.querySelector('#form').innerHTML=__calendarReminders.fields({})});
  await a.locator('select[name=priority]').selectOption('high');
  await a.locator('[data-cr-suggestion]').waitFor({state:'visible'});
  assert.equal(await a.locator('[data-cr-field=critical]').isChecked(),false);
  await a.locator('[data-cr-field=critical]').check();
  await a.locator('[data-cr-field=officeDeadline]').check();
  await a.locator('[data-cr-field=warningDays]').fill('8,1,');
  assert.equal(await a.evaluate(()=>__calendarReminders.capture({}).warningDays),'8,1,');
  assert.equal(await a.evaluate(()=>{try{__calendarReminders.collect({});return false}catch{return true}}),true);
  await a.locator('[data-cr-field=warningDays]').fill('8,1,0');
  await a.locator('[data-cr-field=warningTime]').fill('09:30');
  await a.locator('[data-cr-field=responsibleUserId]').selectOption('2');
  const draft=await a.evaluate(()=>__calendarReminders.collect({}));
  assert.deepEqual(draft,{officeDeadline:true,critical:true,warningDays:[8,1,0],warningTime:'09:30',responsibleUserId:2});
  assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert.deepEqual(errors,[]);
  console.log('PASS',browser.browserType().name(),width,'Dialog, Rollen, Quittung, Einstellungen, Felder, Umbruch');
  await a.close();await b.close();
}

async function integration(browser,base) {
  reset();
  const appPage=await browser.newPage({viewport:{width:1366,height:940},locale:'de-DE',timezoneId:city,serviceWorkers:'block'});
  const errors=[];
  appPage.setDefaultTimeout(7500);
  appPage.on('pageerror',err=>errors.push(err.message));
  await appPage.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await appPage.routeWebSocket(/^wss?:\/\//,()=>{});
  await appPage.goto(base+'application',{waitUntil:'domcontentloaded',timeout:90000});
  await appPage.locator('#loginGateForm').waitFor({state:'attached'});
  await appPage.waitForFunction(()=>performance.now()-performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd>2600);
  const items=cases.map(fr=>({...fr}));
  await appPage.evaluate(async ({user,items})=>{
    window.__appMode='online';window.__demoModus=false;window.__currentUser=user;
    window.__activeServerCaseId='case-b';window.__offenerFallId=()=>window.__activeServerCaseId;
    const remote={person:{firstName:'Mara',lastName:'Test'},fristen:items};
    const active={person:{firstName:'Max',lastName:'Beispiel'},fristen:[]};
    state.caseData=structuredClone(active);
    window.__onlineCaseCache=new Map([['case-a',{label:'Fall Test',data:{stammdaten:remote,documentationEntries:[]}}],
      ['case-b',{label:'Zweiter Test',data:{stammdaten:active,documentationEntries:[]}}]]);
    document.getElementById('loginGateOverlay')?.remove();
    const start=document.getElementById('startPage');start.hidden=false;start.classList.remove('hidden');
    window.__onlineRealtime.joinCase('case-b');
    await window.openFristenModal();
    await window.__calendarReminders.refresh();
  },{user,items});
  const first=appPage.getByRole('button',{name:'Details: Vorgang 0',exact:true});
  await first.waitFor();
  await appPage.locator('#fristenWorkspace [data-cr-open=office]').click();
  const entry=appPage.locator('#cr-dialog .cr-entry').filter({hasText:'Vorgang 0'});
  await entry.locator('[data-cr-mark]').click();
  await entry.waitFor({state:'detached'});
  await appPage.locator('[data-cr-close]').click();
  assert.equal(await appPage.evaluate(()=>__frAllOwnFristen().find(e=>e.caseId==='case-a'&&e.fr.id==='id0').fr.officeDeadline),false);
  assert.equal(await appPage.evaluate(()=>__onlineCaseCache.get('case-a').data.stammdaten.fristen[0].officeDeadline),false);
  assert.equal(await appPage.evaluate(()=>__activeServerCaseId),'case-b');
  await first.click();
  await appPage.locator('#fristenWorkspace [data-action=edit]').first().click();
  await appPage.locator('#fd-editor [data-cr-field=officeDeadline]').waitFor();
  assert.equal(await appPage.locator('#fd-editor [data-cr-field=officeDeadline]').isChecked(),false);
  assert.equal(await appPage.locator('#fd-editor [data-cr-field=critical]').isChecked(),true);
  assert.deepEqual(errors,[]);
  console.log('PASS',browser.browserType().name(),'Markierung aktualisiert Fallindex, Fallcache und geöffneten Arbeitsbereich ohne Fallwechsel');
  await appPage.close();
}

(async()=>{
  const srv=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>srv.once('listening',resolve));
  const base='http://127.0.0.1:'+srv.address().port+'/';
  try{
    for(const browserType of [chromium,webkit]){
      const browser=await browserType.launch({headless:true});
      try{await integration(browser,base);for(const width of [320,390,1366])await scenario(browser,width,base)}
      finally{await browser.close()}
    }
  }finally{srv.close();db.close();fs.rmSync(root,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1});
