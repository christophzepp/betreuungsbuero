'use strict';
// Delivered HTML in an isolated browser. All four sources use synthetic deferred responses.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {demoPage}=require('./qa-document-picker.cjs');
const engine=process.env.MOBILE_QA_BROWSER||'chromium';
const out=process.env.MOBILE_QA_OUTPUT||path.join(require('node:os').tmpdir(),'qa-sidebar');
const start='#startSidebar',editor='#workspace>.sidebar';
const sizes=[[1512,859],[1280,720],[1080,620]];
const sources=['cases','connections','events','todos'];
const cal='[data-calendar-body]',todo='[data-todo-body]';
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
const shot=async(page,root,label)=>{
  await frames(page);
  await page.locator(root).screenshot({animations:'disabled',path:path.join(out,engine+'-'+label+'.png')});
};

function installFixtures(){
  const previous=window.fetch;
  const routes={'/api/calendar/events':'events','/api/todos':'todos','/api/calendar/connections':'connections','/api/cases':'cases'};
  const cases=[{id:'case-a',label:'Mara Beispiel'},{id:'case-b',label:'Jens Muster'}];
  const requests=[];
  window.fetch=(url,options)=>{
    const key=routes[new URL(url,location.href).pathname];
    if(!key)return previous(url,options);
    return new Promise(resolve=>requests.push({key,round:window.__side.round,id:window.__activeServerCaseId,resolve}));
  };
  window.__side={
    requests,round:0,
    change(id){
      this.round++;
      window.__activeServerCaseId=id;
      window.scheduleMiniRender();
      // Multiple synchronous callers and both sidebars must share the same request.
      window.scheduleMiniRender();
      window.__refreshCalendarTodoIndicators();
    },
    respond(round,keys,failed){
      const now=new Date(),date=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(x=>String(x).padStart(2,'0')).join('-');
      const records=cases.map(({id:caseId,label:caseLabel})=>({caseId,caseLabel,id:caseId+'-'+round}));
      const payload={cases:{cases},connections:{connections:[]},
        events:{events:records.map(r=>({...r,title:'Besuch '+r.id,startAt:date+'T12:00:00',endAt:date+'T13:00:00'}))},
        todos:{todos:records.map(r=>({...r,title:'Anruf '+r.id,dueAt:date+'T00:00:00',done:false,itemType:'task'}))}};
      for(const key of keys){
        const request=requests.find(r=>r.round===round&&r.key===key&&!r.done);
        if(!request)throw new Error('Unbekannter Abruf '+round+' '+key);
        request.done=true;
        request.resolve(key===failed?new Response('',{status:503}):Response.json(payload[key]));
      }
    }
  };
}

async function layout(page,root,label){
  await page.locator(root+' [data-document-picker]').waitFor();
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await frames(page);
    const stats=await page.locator(root).evaluate(side=>{
      const panel=side.querySelector('.main-menu-scroll'),nav=panel.querySelector('.nav');
      const bounds=panel.getBoundingClientRect();
      const rows=[...panel.querySelectorAll('.nav>button,.nav .dp-launch,.sidebar-bottom>button,.sidebar-bottom>details')].filter(e=>e.clientHeight);
      const doc=nav.querySelector('[data-document-picker]');
      const distance=host=>{
        const arrow=host.querySelector('.disclosure-arrow'),label=arrow.previousElementSibling;
        const line=document.createRange();line.selectNodeContents(label);
        const text=line.getBoundingClientRect(),box=arrow.getBoundingClientRect();
        return {text:label.textContent.trim(),gap:box.left-text.right,offset:Math.abs(box.top+box.height/2-text.top-text.height/2),width:box.width};
      };
      return {
        count:nav.querySelectorAll('[data-document-picker]').length,old:nav.querySelectorAll('[data-report],.nav-groups-root>:not([data-document-picker])').length,
        doc:distance(doc),calendar:distance(panel.querySelector('[data-calendar-menu]>summary')),
        navOverflow:nav.scrollHeight-nav.clientHeight,overflow:panel.scrollWidth-panel.clientWidth,
        top:bounds.top,bottom:bounds.bottom,viewport:innerHeight,
        rows:rows.map(e=>{const box=e.getBoundingClientRect();return [e.innerText.trim().slice(0,20),box.left,box.width,box.height];}),
        reachable:rows.every(e=>{e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.left+10,r.top+r.height/2));})
      };
    });
    await page.locator(root+' .main-menu-scroll').evaluate(p=>p.scrollTop=0);
    await shot(page,root,label+'-'+width);
    const name=engine+' '+label+' '+width;
    assert.equal(stats.count,1,name+' genau ein Dokumenteneditor');
    assert.equal(stats.old,0,name+' keine Dokumentenliste');
    assert.equal(stats.doc.text,'Dokumenteneditor');
    assert.equal(stats.calendar.text,'Kalender');
    for(const arrow of [stats.doc,stats.calendar]){
      assert.ok(arrow.width>0&&arrow.gap>=0&&arrow.gap<=12&&arrow.offset<=3,name+' Pfeil '+JSON.stringify(arrow));
    }
    assert.ok(Math.abs(stats.doc.gap-stats.calendar.gap)<=1,name+' Pfeilabstand wie Kalender');
    assert.ok(stats.overflow<=1&&stats.navOverflow<=1&&stats.top>=0&&stats.bottom<=stats.viewport+1,name+' Scrollbereich '+JSON.stringify(stats));
    assert.ok(stats.rows.length>=7&&stats.reachable,name+' Menüzeilen erreichbar '+JSON.stringify(stats.rows));
    const [,left,rowWidth]=stats.rows[0];
    for(const row of stats.rows)assert.ok(Math.abs(left-row[1])<=1&&Math.abs(rowWidth-row[2])<=1&&row[3]>=34,name+' Zeile '+JSON.stringify(row)+' erwartet '+left+' '+rowWidth);
    console.log('PASS',name,stats.rows.length,'Zeilen, Pfeilabstand in Pixeln',stats.doc.gap,stats.calendar.gap);
  }
}

async function widgets(page){
  await page.evaluate(installFixtures);
  const waitRound=async(round,id)=>{
    await page.waitForFunction(n=>__side.requests.filter(r=>r.round===n).length>=4,round);
    const calls=await page.evaluate(n=>__side.requests.filter(r=>r.round===n).map(r=>r.key+'/'+r.id).sort(),round);
    assert.deepEqual(calls,sources.map(key=>key+'/'+id),'Genau ein Abruf pro Quelle in Runde '+round);
  };
  const change=async(round,id)=>{
    await page.evaluate(id=>__side.change(id),id);
    await waitRound(round,id);
  };
  const send=async(round,keys=sources,failed='')=>{
    await page.evaluate(args=>__side.respond(...args),[round,keys,failed]);
    await frames(page);
  };
  const text=async(selector,expected,absent)=>{
    for(const root of [start,editor]){
      const value=await page.locator(root+' '+selector).textContent();
      assert.match(value,expected,root+' '+selector+' '+value);
      if(absent)assert.doesNotMatch(value,absent);
    }
  };
  const open=async key=>{
    const host=page.locator(start+' [data-'+key+'-menu]');
    if(!await host.evaluate(e=>e.open))await host.locator(':scope>summary').click();
  };
  const filter=async(selector,label)=>{
    await page.locator(start+' '+selector+' .mini-scope-btn').filter({hasText:label}).click();
    await frames(page);
  };
  const loading=async()=>{
    await text(cal,/Termine werden geladen/,/Besuch/);
    await text(todo,/Aufgaben werden geladen/,/Anruf/);
    for(const root of [start,editor]){
      const body=page.locator(root+' '+cal);
      assert.equal(await body.getAttribute('aria-busy'),'true');
      assert.equal(await body.locator('.calmini-today').count(),1);
      assert.ok(await body.locator('.calmini-cell:not(.calmini-weekday,.calmini-empty)').count()>=28);
    }
  };

  await change(1,'case-b');
  await open('calendar');
  await loading();
  await shot(page,start,'kalender-laden');
  await open('todo');
  await send(1,['cases','connections','todos']);
  await text(todo,/Anruf case-b-1/);
  await text(cal,/Termine werden geladen/);
  await filter(todo,'Dieser Fall');
  await text(todo,/Anruf case-b-1/,/case-a-1/);
  await shot(page,start,'aufgaben');
  await waitRound(1,'case-b');

  await change(2,'case-a');
  await loading();
  await send(2,['cases','connections','events']);
  await text(cal,/Besuch case-a-2/,/case-b-1/);
  await text(todo,/Aufgaben werden geladen/);
  await open('calendar');
  await filter(cal,'Dieser Fall');
  await text(cal,/Besuch case-a-2/,/case-b-2/);
  await send(2,['todos']);
  await text(todo,/Anruf case-a-2/,/case-b-2/);
  await send(1,['events']);
  await text(cal,/Besuch case-a-2/,/case-b-1|case-a-1/);
  await filter(cal,'Alle');
  await text(cal,/Besuch case-b-2/,/case-b-1|case-a-1/);
  await text(todo,/Anruf case-a-2/,/case-b-2/);
  await shot(page,start,'kalender');
  await waitRound(2,'case-a');

  await change(3,'case-b');
  await loading();
  await send(3,sources,'events');
  await text(cal,/Termine nicht verfügbar/,/Heute keine Termine/);
  await text(todo,/Anruf case-b-3/,/case-a-3/);
  await shot(page,start,'kalender-fehler');
  const retry=async(round,selector)=>{
    await page.evaluate(n=>__side.round=n,round);
    await page.locator(start+' '+selector+' [data-mini-retry]').click();
    await waitRound(round,'case-b');
    assert.equal(await page.locator(start+' '+selector).getAttribute('aria-busy'),'true');
  };
  await retry(4,cal);
  await send(4,sources,'todos');
  await text(cal,/Besuch case-b-4/,/Termine nicht verfügbar/);
  await text(todo,/Aufgaben nicht verfügbar/,/0 offen/);
  await open('todo');
  await retry(5,todo);
  await send(5);
  await text(todo,/Anruf case-b-5/,/case-a-5|nicht verfügbar/);
  await text(cal,/Besuch case-b-5/,/nicht verfügbar/);
  await filter(todo,'Alle');
  await text(todo,/Anruf case-a-5/);
  await waitRound(5,'case-b');
  assert.equal(await page.evaluate(()=>__side.requests.length),20);
  console.log('PASS',engine,'Fallwechsel, Monatsraster, unabhängige Antworten und Filter, veraltete Antwort, Fehler und beide Wiederholungen');
}

(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const {browser,page}=await demoPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  try{
    await page.keyboard.press('Escape');
    await page.locator('dialog.dp-dialog[open]').waitFor({state:'detached'});
    await page.evaluate(()=>{document.documentElement.classList.add('app-mode-online');window.__currentUser.displayName='Jan Beispiel';goStart()});
    await layout(page,start,'start');
    await page.evaluate(()=>openReportFromStart('annual_assets'));
    await layout(page,editor,'editor');
    await page.setViewportSize({width:1512,height:859});
    await page.evaluate(()=>goStart());
    await page.locator(start+' [data-document-picker]').waitFor();
    await frames(page);
    await widgets(page);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
