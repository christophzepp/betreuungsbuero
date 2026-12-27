'use strict';
// Echtes Anmeldemenü und echte Wechselwege. Standort und Serverantworten sind synthetisch.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=process.env.QA_PICKER_HTML||path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const browserName=process.env.QA_BROWSER||'chromium';
(async()=>{
  const browser=await require('playwright')[browserName].launch({headless:true});
  const page=await browser.newPage({locale:'de-DE',timezoneId:'Europe/Berlin',viewport:{width:1280,height:720},serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7500);
  const capture=async name=>{
    if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'main-menu-'+browserName+'-'+name+'.png')});
  };
  let hasCase=false;
  const example={id:'a',label:'Beispiel, Eva',fileNumber:'XY 1'};
  try{
    await page.routeWebSocket('**/*',()=>{});
    await page.route('**/*',r=>{
      const {origin,pathname}=new URL(r.request().url());
      if(origin!=='http://navigation.invalid')return r.abort();
      if(r.request().headers().accept?.includes('text/event-stream'))return r.fulfill({status:204,body:''});
      if(pathname==='/')return r.fulfill({contentType:'text/html',body:fs.readFileSync(app)});
      if(pathname==='/api/me')return r.fulfill({json:{user:{id:1,isAdmin:true,displayName:'Mara Muster',username:'muster'},mode:'online'}});
      if(pathname==='/api/cases')return r.fulfill({json:{cases:hasCase?[example]:[]}});
      if(pathname==='/api/cases/a/load')return r.fulfill({json:{stammdaten:{data:{person:{firstName:'Eva',lastName:'Beispiel'},care:{fileNumber:'XY 1'}}},
        reports:{reports:[]},contacts:{contacts:[]},dokuEntries:{entries:[]}}});
      if(pathname==='/api/documents/editor-index')return r.fulfill({json:{caseId:'a',files:[]}});
      if(pathname.startsWith('/api/templates/'))return r.fulfill({status:404,json:{}});
      return r.fulfill({json:{ok:true}});
    });
    await page.goto('http://navigation.invalid/',{waitUntil:'domcontentloaded',timeout:90000});
    await page.locator('#startSidebar [data-user-menu]').waitFor();
    await page.locator('#loginGateOverlay').waitFor({state:'hidden'});
    await page.locator('#modeIntroOverlay').getByRole('button',{name:'Weiter'}).click();
    const start=page.locator('#startSidebar .main-menu-scroll'),form=page.locator('#workspace>.sidebar .main-menu-scroll');
    const frames=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    const inView=async el=>{
      await el.waitFor();
      assert.equal(await el.evaluate(node=>{
        const r=node.getBoundingClientRect(),box=node.closest('.main-menu-scroll').getBoundingClientRect();
        return r.top>=box.top-1&&r.bottom<=box.bottom+1&&r.left>=box.left-1&&r.right<=box.right+1&&
          node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      }),true,'Erreichbarkeit von '+el);
    };
    const inspect=async (menu,name)=>{
      const account=menu.locator('.sidebar-bottom>[data-user-menu]');
      await frames();
      assert.equal(await account.locator('[data-user-menu-name]').textContent(),'Mara Muster');
      assert.ok(await menu.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().bottom<=innerHeight+1));
      assert.ok(await account.evaluate(el=>{
        const box=el.closest('.main-menu-scroll').getBoundingClientRect(),r=el.getBoundingClientRect();
        return r.bottom<=box.bottom+1&&box.bottom-r.bottom<24&&getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)';
      }),'Konto muss am unteren Rand lesbar sein');
      await inView(account.locator('summary').first());
      await inView(account.locator('[data-user-menu-settings-quick]'));
      await inView(account.locator('[data-user-menu-logout-quick]'));
      await capture(name);
    };
    const openAccount=async (menu,name)=>{
      await menu.locator('[data-user-menu-name]').click();
      await inspect(menu,name);
      await inView(menu.locator('[data-user-menu-settings]'));
      await inView(menu.locator('[data-user-menu-logout]'));
      await menu.locator('[data-user-menu-name]').click();
    };
    await page.locator('#startPage.no-case').waitFor();
    await inView(start.locator('[data-document-picker]'));
    await start.locator('[data-document-picker]').click();
    await page.locator('.dp-switch-status').filter({hasText:'Keine aktiven Fälle'}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.dp-switch').waitFor({state:'detached'});
    await inspect(start,'empty');
    await openAccount(start,'empty-account');
    console.log('PASS ohne Fall sind Konto und Einstellungen erreichbar');
    hasCase=true;
    await start.locator('[data-document-picker]').click();
    await page.locator('.dp-switch-row').filter({hasText:'Beispiel'}).click();
    await page.locator('.dp-dialog:not(.dp-switch) .dp-who').filter({hasText:'Beispiel'}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.dp-dialog').waitFor({state:'detached'});
    console.log('PASS Erster Einstieg über den Dokumenteneditor öffnet die gewählte Akte');
    await page.locator('#startPage:not(.no-case)').waitFor();
    await inspect(start,'start');
    await inView(start.locator('[data-document-picker]'));
    await page.locator('#startSidebar .case-mini').press('Enter');
    await page.locator('.dp-switch-row[aria-current=true]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.dp-switch').waitFor({state:'detached'});
    const search=start.locator('[data-nav-search]');
    await search.fill('Beispiel');
    await start.locator('[data-nav-case]').waitFor();
    assert.equal(await start.locator('[data-nav-case],[data-switch-case]').count(),1);
    await search.fill('Anfangsbericht');
    await start.locator('[data-report=initial]').waitFor();
    await search.press('Escape');
    await inView(start.locator('[data-document-picker]'));
    console.log('PASS Fallkopf mit Tastatur, eindeutige Falltreffer und Vorlagensuche');
    const group=start.locator('[data-group-fallakte]');
    await group.locator(':scope>summary').click();
    await group.locator('[data-group-body]').waitFor();
    await inspect(start,'group');
    await inView(group.locator(':scope>summary'));
    await inView(group.locator('[data-group-body] button:visible').last());
    await openAccount(start,'account');
    console.log('PASS Fallakte scrollt ins Bild und Konto bleibt bedienbar');
    await start.locator('[data-document-picker]').click();
    await page.locator('dialog[open] [data-template="free_document"]').click();
    await form.locator('[data-document-picker].active').waitFor();
    await inspect(form,'form');
    await inView(form.locator('[data-document-picker]'));
    await form.evaluate(el=>{el.scrollTop=el.scrollHeight});
    await inView(form.locator('[data-group-buero]>summary'));
    await form.locator('[data-group-buero]>summary').click({position:{x:18,y:15}});
    await inspect(form,'form-group');
    await inView(form.locator('[data-group-buero] [data-group-body] button:visible').last());
    await openAccount(form,'form-account');
    console.log('PASS Formular mit aktivem Dokumenteneditor, Büroorganisation und Konto bei 1280 × 720');
    if(process.env.QA_OUTPUT){
      await page.setViewportSize({width:1440,height:900});
      await page.evaluate(()=>goStart());
      await start.evaluate(el=>{el.scrollTop=0;el.querySelectorAll('details[open]').forEach(item=>item.open=false)});
      await page.mouse.move(1100,850);
      await page.locator('#caseSaveStatus').waitFor({state:'hidden',timeout:11000});
      await inspect(start,'preview');
    }
    assert.deepEqual(errors,[]);
  }catch(error){
    console.error(errors);
    await capture('failure');
    throw error;
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
