'use strict';
// Anwendungsstart und tatsächliche Wechsel mit 60 synthetischen Fällen.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=process.env.QA_PICKER_HTML||path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const browserName=process.env.QA_BROWSER||'chromium';
(async()=>{
  const browser=await require('playwright')[browserName].launch({headless:true});
  const page=await browser.newPage({locale:'de-DE',timezoneId:'Europe/Berlin',viewport:{width:1280,height:800},serviceWorkers:'block'});
  const errors=[],groups=[],loaded=[],calls=[];
  const cases=Array.from({length:60},(_,i)=>({id:'c'+i,label:'Fall '+i,fileNumber:'AZ '+i}));
  const raw={id:'f',title:'Frist aus anderer Akte',status:'offen',note:'Nur im Detail'};
  const dayRows=cases.map(c=>({caseId:c.id,caseLabel:c.label,caseDisplay:c.label}));
  let denied='',delay='',release;
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  try{
    await page.routeWebSocket('**/*',()=>{});
    await page.route('**/*',async r=>{
      const {origin,pathname,searchParams}=new URL(r.request().url());
      if(origin!=='http://cases.invalid')return r.abort();
      if(r.request().headers().accept?.includes('text/event-stream'))return r.fulfill({status:204,body:''});
      if(pathname==='/')return r.fulfill({contentType:'text/html',body:fs.readFileSync(app)});
      if(r.request().method()==='GET')calls.push(pathname);
      if(pathname==='/api/me')return r.fulfill({json:{user:{id:1,isAdmin:true,displayName:'Mara Muster',username:'muster'},mode:'online'}});
      if(pathname==='/api/cases')return r.fulfill({json:{cases:[...cases,{id:'x',label:'Archiviert',archived:true}]}});
      if(pathname==='/api/calendar/day-index')return r.fulfill({json:{cases:dayRows,
        deadlines:[{caseId:'c17',fr:searchParams.has('detail')?raw:{id:raw.id,title:raw.title}}]}});
      if(pathname==='/api/cases/cross-case'){
        const ids=searchParams.getAll('id');
        groups.push(ids);
        return r.fulfill({json:{cases:ids.map(id=>({...cases.find(c=>c.id===id),data:{
          stammdaten:{person:{lastName:'Übersicht'},fristen:id==='c17'?[raw]:[]},
          contacts:[{id:'k'+id,lastName:'Kontakt'}],documentationEntries:[{id:'d'+id,note:'Test'}]
        }}))}});
      }
      const m=pathname.match(/^\/api\/cases\/(\w+)\/load$/);
      if(m){
        const id=m[1];loaded.push(id);
        if(id===denied)return r.fulfill({status:403,json:{}});
        if(id===delay)await new Promise(resolve=>release=resolve);
        return r.fulfill({json:{stammdaten:{data:{person:{lastName:'DB '+id,photo:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='},care:{fileNumber:'AZ '+id},
          archives:[{id:'version',reportId:'initial',title:'Brief',snapshot:{text:'Nur aktiv'}}]}},
          contacts:{contacts:[]},dokuEntries:{entries:[]},reports:{reports:[]}}});
      }
      if(pathname.startsWith('/api/templates/'))return r.fulfill({status:404,json:{}});
      return r.fulfill({json:{ok:true}});
    });
    await page.goto('http://cases.invalid/',{waitUntil:'domcontentloaded',timeout:90000});
    await page.locator('#loginGateOverlay').waitFor({state:'hidden'});
    await page.waitForFunction(()=>window.__onlineCaseCache?.size===60);
    await page.evaluate(()=>Promise.all([__onlinePreloadCases(),__dashAllCases(),__onlineCaseSync.preloadCache()]));
    assert.deepEqual(loaded,['c0']);
    assert.deepEqual(groups.map(ids=>ids.length),[24,24,11]);
    assert.equal(new Set(groups.flat()).size,59);
    assert.ok(!groups.flat().includes('x'));
    assert.ok(await page.evaluate(()=>Array.from(__onlineCaseCache).every(([id,row])=>id==='c0'||
      row.overview&&!row.data.reports&&row.data.contacts[0].id==='k'+id&&row.data.documentationEntries[0].id==='d'+id)));
    console.log('PASS 60 Fälle mit einem Vollabruf und drei Gruppen von 24, 24 und 11 Übersichten');
    await page.waitForFunction(()=>document.querySelector('[data-fristen-body]')?.textContent.includes('Frist aus anderer Akte'));
    const records=await page.evaluate(()=>__frListForCase('c17'));
    assert.equal(records[0].data.note,raw.note);
    assert.equal(await page.evaluate(()=>__activeServerCaseId),'c0');
    assert.ok(!calls.includes('/api/cases/c17/stammdaten'));
    console.log('PASS Fristenschnellliste und Posteingang ohne Laden der fremden Akte');
    await page.evaluate(()=>__onlineCaseSync.open('c17'));
    assert.deepEqual(loaded,['c0','c17']);
    assert.equal(await page.evaluate(()=>state.caseData.person.lastName),'DB c17');
    assert.ok(await page.evaluate(()=>{
      const old=__onlineCaseCache.get('c0');
      return old.overview&&!old.data.reports&&!old.data.stammdaten.person.photo&&
        !old.data.stammdaten.archives[0].snapshot&&state.archives[0].snapshot.text==='Nur aktiv';
    }));
    denied='c0';
    await assert.rejects(page.evaluate(()=>__onlineCaseSync.open('c0')),/Berechtigung/);
    assert.equal(await page.evaluate(()=>__activeServerCaseId),'c17');
    assert.ok(!calls.includes('/api/cases/c0/stammdaten'));
    console.log('PASS echte Arbeitsakte, Entlastung des alten Falls und verweigerter Zugriff trotz vorheriger Öffnung');
    delay='c29';
    const first=page.evaluate(()=>__onlineCaseSync.open('c29').then(()=>true,()=>false));
    for(let i=0;i<1000&&!release;i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.ok(release,'Der erste Fallabruf wurde nicht begonnen.');
    await page.evaluate(()=>__onlineCaseSync.open('c30'));
    release();
    assert.equal(await first,false);
    assert.equal(await page.evaluate(()=>__activeServerCaseId),'c30');
    assert.equal(await page.evaluate(()=>state.caseData.person.lastName),'DB c30');
    await page.evaluate(()=>__onlineCaseSync.close());
    assert.equal(await page.evaluate(()=>__activeServerCaseId),null);
    assert.ok(await page.evaluate(async()=>(await __frSummaryCases()).some(c=>c.caseId==='c17'&&c.caseData.fristen.length===1)));
    console.log('PASS spätere Antwort überholt keinen Wechsel, Fristen bleiben ohne aktive Akte sichtbar');
    assert.deepEqual(errors,[]);
  }catch(error){
    console.error({errors,loaded,groups:groups.map(g=>g.length),last:calls.slice(-6)});
    throw error;
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
