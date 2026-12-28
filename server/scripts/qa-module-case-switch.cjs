'use strict';
// The delivered HTML and real calendar run with intercepted requests only.
// Model otherwise independent module controls using their actual native values.
const assert=require('node:assert/strict'),path=require('node:path');
const {demoPage}=require('./qa-document-picker.cjs');
const engine=process.env.MOBILE_QA_BROWSER||'chromium';
const output=process.env.QA_OUTPUT||process.env.MOBILE_QA_OUTPUT;

function setup(){
  const previous=window.fetch;
  window.__filterQA={opened:[],events:[],calendar:[]};
  const cases=[{id:'case-a',label:'Mara Beispiel'},{id:'case-b',label:'Eva Müller'},{id:'archived',label:'Ausgeschieden',archived:true}];
  window.fetch=async (input,params)=>{
    const {pathname}=new URL(input,location.href);
    if(pathname==='/api/cases')return Response.json({cases});
    if(pathname==='/api/calendar/connections')return Response.json({connections:[]});
    if(pathname==='/api/calendar/events')return Response.json({events:[]});
    if(pathname==='/api/calendar/day-index')return Response.json({deadlines:[]});
    if(pathname==='/api/todos')return Response.json({todos:[]});
    return previous(input,params);
  };
  window.__onlineCaseSync.open=async id=>{__filterQA.opened.push(id);return false};
  document.addEventListener('change',e=>{
    if(e.target.matches('#calFullCaseFilter,#mobileOnlineSheet select[aria-label="Fall"]'))__filterQA.calendar.push(e.target.value);
  },true);
}
function fixture(){
  const host=document.createElement('section');
  host.id='qa-filter';
  host.style.cssText='position:fixed;inset:10px;overflow:auto;z-index:2147482900;padding:16px;background:white;color:black';
  host.innerHTML='<label>Bereich <select id="dokBereich"><option value="office">Büroorganisation</option>'+
    '<option disabled value="management">Verwaltung</option><optgroup label="Fallakten">'+
    '<option value="case:case-a" selected>Mara Beispiel (AZ 11)</option><option value="case:case-b">Eva Müller (AZ 22)</option>'+
    '<option hidden value="hidden">Versteckt</option></optgroup><optgroup disabled label="Archivierte Fälle">'+
    '<option value="case:archive">Gesperrt</option></optgroup><optgroup hidden label="Ausgeblendet">'+
    '<option value="hidden2">Privat</option></optgroup></select></label>'+
    '<label>Ansicht <select id="modalCaseSwitcherSel"><option value="__buerowide">Büroweit</option>'+
    '<option value="case-a">Aktueller Fall</option></select></label>'+
    '<label>Aufgaben <select data-tw-filter="caseFilter"><option value="__all__">Alle Fälle</option>'+
    '<option value="case-b">Eva Müller</option></select></label>'+
    '<form><label class="mobile-module-field">Fall <select aria-label="Fall" id="invoiceFormCaseId">'+
    '<option value="">Ohne Fall</option><option value="case-b">Eva Müller</option></select></label>'+
    '<select id="dokuFormCaseSelect"><option value="case-b">Eva Müller</option></select></form>'+
    '<label>Zeitraum <select id="calAgendaScope"><option value="month">Monat</option></select></label>'+
    '<button type="button" id="qa-outside">Außerhalb</button>';
  host.querySelector('#dokBereich').style.display='block';
  host.querySelector('#modalCaseSwitcherSel').parentElement.style.cssText='position:absolute;bottom:15px;right:15px';
  host.querySelector('#qa-outside').onclick=()=>host.dataset.clicked='yes';
  for(const name of ['input','change'])host.addEventListener(name,e=>__filterQA.events.push([name,e.target.value]));
  document.body.append(host);
}
async function checkAnchor(target,label,direction){
  const bounds=await target.evaluate(source=>{
    const dropdown=document.querySelector('dialog.dp-switch.dp-dropdown[open]');
    if(!dropdown||dropdown.matches(':modal'))return null;
    const r=dropdown.getBoundingClientRect(),a=source.getBoundingClientRect();
    return {
      visible:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&dropdown.scrollWidth<=dropdown.clientWidth+1,
      sourceOnTop:source.contains(document.elementFromPoint(a.left+a.width/2,a.top+a.height/2)),
      listOnTop:dropdown.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),
      horizontal:Math.min(r.right,a.right)-Math.max(r.left,a.left),left:r.left-a.left,right:r.right-a.right,
      expanded:source.getAttribute('aria-expanded'),
      below:r.top-a.bottom,above:a.top-r.bottom
    };
  });
  assert.ok(bounds,label+' nicht modales Dropdown ohne Abdunklung');
  const info=label+' '+JSON.stringify(bounds);
  assert.ok(bounds.visible&&bounds.sourceOnTop&&bounds.listOnTop&&bounds.horizontal>0,info);
  assert.equal(bounds.expanded,'true',info);
  if(direction==='above')assert.ok(Math.abs(bounds.right)<=1,info);
  if(direction==='below')assert.ok(Math.abs(bounds.left)<=1,info);
  assert.ok(Math.abs((direction?bounds[direction]:Math.max(bounds.above,bounds.below))-4)<=1,info);
}
async function calendarShots(page,mobile){
  if(!output)return;
  const before=await page.evaluate(()=>document.documentElement.dataset.theme);
  try{
    for(const theme of ['light','dark']){
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      const name=['kalender-dropdown',engine,mobile?'mobil':'desktop',theme].join('-');
      await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled',caret:'hide'});
    }
  }finally{
    await page.evaluate(value=>{
      if(value)document.documentElement.dataset.theme=value;
      else delete document.documentElement.dataset.theme;
    },before);
  }
}
async function run(page,mobile){
  const label=engine+(mobile?' mobil':' Desktop');
  console.log('Prüfe',label);
  const activate=node=>mobile?node.tap():node.click();
  const dialog=page.locator('dialog.dp-switch[open]'),rows=dialog.locator('.dp-switch-row');
  const search=dialog.getByRole('searchbox'),closed=()=>page.locator('dialog.dp-switch').waitFor({state:'detached'});
  const open=async(target,direction)=>{
    assert.ok(await target.evaluate(el=>!el.closest('[hidden],[inert],[aria-hidden=true]')&&!el.matches(':disabled')),label+' aktives Filterfeld');
    await activate(target);
    await dialog.waitFor();
    assert.equal(await dialog.count(),1,label+' eindeutiger Dialog');
    await checkAnchor(target,label,direction);
  };
  const events=()=>page.evaluate(()=>__filterQA.events);
  const original=async()=>{
    assert.equal(await page.evaluate(()=>window.__activeServerCaseId),'case-a');
    assert.deepEqual(await page.evaluate(()=>__filterQA.opened),[],label+' keine vollständige Aktenöffnung');
  };
  await page.setViewportSize(mobile?{width:390,height:844}:{width:1440,height:940});
  await page.waitForFunction(value=>document.documentElement.classList.contains('mobile-online-active')===value,mobile);
  await page.evaluate(()=>{__filterQA.calendar=[];__filterQA.events=[];return window.openCalendarFullView()});
  const field=mobile?page.locator('#mobileOnlineSheet select[aria-label="Fall"]'):page.locator('#calFullCaseFilter');
  if(mobile)await activate(page.getByRole('button',{name:'Kalender filtern',exact:true}));
  await open(field);
  if(!mobile){
    // Nach dem Wechsel zur Desktopbreite muss der Fallfilter auch nach
    // Ablauf des 120-ms-Timers offen bleiben.
    const opened=await dialog.getAttribute('id');
    await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,180)));
    assert.equal(await dialog.count(),1,label+' Fallfilter bleibt nach dem Größenwechsel offen');
    assert.equal(await dialog.getAttribute('id'),opened,label+' Fallfilter wurde nicht ersetzt');
  }
  assert.deepEqual(await rows.allTextContents(),['Alle Fälle','Mara Beispiel','Eva Müller'],label+' erlaubte Fälle');
  assert.equal(await dialog.getByRole('status').textContent(),'3 Einträge',label+' Sammelzeile ist kein weiterer Fall');
  await calendarShots(page,mobile);
  const previous=await field.inputValue();
  await search.fill('mueller eva');
  assert.equal(await rows.count(),1);
  if(mobile)await activate(rows.first());else await search.press('Enter');
  await closed();
  assert.equal(previous,'__all__');
  if(mobile)await activate(page.getByRole('button',{name:'Anwenden',exact:true}));
  await page.waitForFunction(()=>document.querySelector('#calFullCaseFilter')?.value==='case-b');
  assert.deepEqual(await page.evaluate(()=>__filterQA.calendar),['case-b']);
  if(mobile)await activate(page.getByRole('button',{name:'Kalender filtern',exact:true}));
  await open(field);
  assert.equal(await dialog.locator('[aria-current=true]').textContent(),'Eva Müller');
  await activate(rows.filter({hasText:'Alle Fälle'}));
  await closed();
  if(mobile)await activate(page.getByRole('button',{name:'Anwenden',exact:true}));
  await page.waitForFunction(()=>document.querySelector('#calFullCaseFilter')?.value==='__all__');
  assert.deepEqual(await page.evaluate(()=>__filterQA.calendar),['case-b','__all__']);
  await original();
  await page.evaluate(()=>window.closeModal());
  await page.locator('#calFullCaseFilter').waitFor({state:'hidden'});
  console.log('PASS',label,'Kalender mit Fallfilter ohne Aktenwechsel');
  await page.evaluate(fixture);
  const explorer=page.locator('#qa-filter #dokBereich'),office=page.locator('#qa-filter #modalCaseSwitcherSel');
  if(mobile){
    const box=await explorer.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    if(engine==='chromium'){
      const session=await page.context().newCDPSession(page);
      try{
        const drag=(type,dy)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:dy===null?[]:[{x,y:y+dy}]});
        await drag('touchStart',0);
        for(const dy of [10,25,40,65,90])await drag('touchMove',dy);
        await drag('touchEnd',null);
      }finally{await session.detach()}
    }else{
      // Playwright exposes only touch taps in WebKit. Exercise a real mouse drag
      // and the touch cancellation and movement branches with PointerEvents.
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x,y+90,{steps:5});
      await page.mouse.up();
    }
    assert.equal(await dialog.count(),0,label+' Ziehen öffnet keinen Dialog');
    await explorer.evaluate(el=>{
      const fire=(type,y)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
        pointerId:23,pointerType:'touch',button:0,clientX:42,clientY:y}));
      fire('pointerdown',30);fire('pointerup',100);
      el.dispatchEvent(new Event('touchend',{bubbles:true,cancelable:true}));
      fire('pointerdown',30);fire('pointercancel',30);fire('pointerup',30);
      el.dispatchEvent(new Event('touchcancel',{bubbles:true}));
    });
    assert.equal(await dialog.count(),0,label+' Scrollen und abgebrochene Geste');
  }
  await explorer.evaluate(el=>{el.disabled=true;el.dispatchEvent(new MouseEvent('click',{bubbles:true}));el.disabled=false});
  assert.equal(await dialog.count(),0,label+' gesperrtes Filterfeld');
  await open(explorer,'below');
  assert.deepEqual(await dialog.locator('.dp-switch-group').allTextContents(),['Fallakten','Archivierte Fälle']);
  assert.deepEqual(await rows.allTextContents(),['Büroorganisation','Verwaltung','Mara Beispiel (AZ 11)','Eva Müller (AZ 22)','Gesperrt']);
  assert.deepEqual(await dialog.locator('.dp-switch-row:disabled').allTextContents(),['Verwaltung','Gesperrt']);
  assert.equal(await dialog.locator('[aria-current=true]').textContent(),'Mara Beispiel (AZ 11)');
  await activate(dialog.locator('[aria-current=true]'));
  await closed();
  assert.deepEqual(await events(),[]);
  await explorer.press('ArrowDown');
  await dialog.waitFor();
  await search.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Mara Beispiel (AZ 11)',label+' überspringt gesperrte Verwaltung');
  await page.keyboard.press('Escape');
  await closed();
  assert.equal(await explorer.getAttribute('aria-expanded'),'false');
  assert.deepEqual(await events(),[]);
  await open(office,'above');
  await search.fill('Aktuell');
  assert.equal(await rows.count(),1);
  await checkAnchor(office,label,'above');
  await activate(page.locator('#qa-outside'));
  await closed();
  assert.equal(await page.locator('#qa-filter').getAttribute('data-clicked'),'yes',label+' Außenklick erreicht sein Ziel');
  assert.equal(await office.inputValue(),'__buerowide');
  await open(office,'above');
  await activate(office);
  await closed();
  assert.equal(await office.getAttribute('aria-expanded'),'false');
  assert.deepEqual(await events(),[]);
  await explorer.press('e');
  await dialog.waitFor();
  assert.equal(await search.inputValue(),'e');
  await search.press('Escape');
  await closed();
  assert.deepEqual(await events(),[],label+' Eingabe startet die Suche ohne Fallwechsel');
  await open(explorer);
  await search.fill('fallakten 22');
  assert.equal(await rows.count(),1);
  await activate(rows.first());
  await closed();
  assert.equal(await explorer.inputValue(),'case:case-b');
  await open(office);
  await activate(rows.filter({hasText:'Aktueller Fall'}));
  await closed();
  await office.press('Enter');
  await search.fill('buero');
  await search.press('Enter');
  await closed();
  await open(page.locator('#qa-filter [data-tw-filter]'));
  await activate(dialog.getByRole('button',{name:'Schließen',exact:true}));
  await closed();
  const expected=['case:case-b','case-a','__buerowide'].flatMap(id=>[['input',id],['change',id]]);
  assert.deepEqual(await events(),expected,label+' Handler genau einmal');
  await open(explorer);
  await explorer.evaluate(el=>el.options[2].text='Geänderte Auswahl');
  await closed();
  await open(explorer);
  await page.evaluate(()=>{window.__currentUser={...window.__currentUser}});
  await activate(rows.first());
  await closed();
  await open(explorer);
  await page.evaluate(()=>{__currentUser.isAdmin=false;__currentUser.permissions={online:{menuFileExplorer:false}}});
  await activate(rows.first());
  await closed();
  await page.evaluate(()=>{__currentUser.isAdmin=true});
  assert.equal(await explorer.inputValue(),'case:case-b');
  assert.deepEqual(await events(),expected,label+' keine Übernahme nach Änderungen an Liste, Konto oder Rechten');
  for(const id of ['dokuFormCaseSelect','invoiceFormCaseId','calAgendaScope']){
    const native=await page.locator('#qa-filter #'+id).evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));
    assert.ok(native,label+' Zuordnung und Zeitraum bleiben nativ '+id);
    assert.equal(await dialog.count(),0);
  }
  await original();
  await page.locator('#qa-filter').evaluate(root=>root.remove());
  console.log('PASS',label,'Explorer, Büro, Öffnen oben/unten, Außenklick, Tastatur, Abbruch, Konflikte, Zuordnungsfelder');
}

(async()=>{
  const {browser,page}=await demoPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.keyboard.press('Escape');
    await page.locator('dialog.dp-dialog[open]').waitFor({state:'detached'});
    await page.evaluate(setup);
    for(const mobile of [true,false])await run(page,mobile);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
