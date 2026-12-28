'use strict';
// Echte Fallwechsel der ausgelieferten Anwendung mit synthetischen Serverantworten.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=process.env.QA_PICKER_HTML||path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const browserName=process.env.QA_BROWSER||'chromium';
(async()=>{
  const browser=await require(process.env.PLAYWRIGHT_MODULE||'playwright')[browserName].launch({headless:true});
  const page=await browser.newPage({locale:'de-DE',timezoneId:'Europe/Berlin',viewport:{width:1380,height:840},
    isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7500);
  const picker=page.locator('.dp-dialog:not(.dp-switch)[open]'),list=page.locator('.dp-switch[open]');
  const mobile=page.locator('.mobile-document-library');
  const current=()=>page.evaluate(()=>window.__activeServerCaseId);
  const checkDropdown=async trigger=>{
    const card=await trigger.boundingBox(),menu=await list.boundingBox();
    assert.ok(card&&menu&&Math.abs(menu.y-card.y-card.height-4)<1.1,'Fallauswahl direkt am Auslöser');
    assert.ok(menu.x+menu.width>card.x&&menu.x<card.x+card.width);
    assert.equal(await list.evaluate(el=>el.matches(':modal')),false);
    assert.equal(await trigger.getAttribute('aria-controls'),await list.getAttribute('id'));
  };
  try{
    await page.routeWebSocket('**/*',()=>{});
    await page.route('**/*',r=>r.request().url()==='http://auswahl.invalid/'?
      r.fulfill({contentType:'text/html',body:fs.readFileSync(app)}):r.abort());
    await page.addInitScript(()=>{window.__onlineInitialCaseNativeFetch=(...args)=>window.__qaApi?.(...args)||Promise.resolve(new Response('{}'))});
    await page.goto('http://auswahl.invalid/',{waitUntil:'domcontentloaded',timeout:90000});
    await page.addStyleTag({content:'#modeIntroOverlay,.toast-stack,#mobileOnlineToast{display:none!important}'});
    await page.evaluate(async()=>{
      window.__requests=[];
      window.__qaApi=window.fetch=async (input,params={})=>{
        const url=String(input),method=params.method||'GET';
        __requests.push([url,method]);
        const data=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
        if(url.startsWith('/api/documents/editor-index?'))return data({caseId:new URL(url,location.href).searchParams.get('caseId'),files:[]});
        if(url==='/api/cases'){
          if(window.failList)return data({},403);
          return data({cases:[{id:'a',label:'Beispiel, Eva',fileNumber:window.__activeServerCaseId==='a'?'':'XY 1'},{id:'b',label:'Müller, Eva',fileNumber:'XY 2'},
            {id:'x',label:'Archiviert',archived:true}]});
        }
        if(method==='PATCH'&&url.includes('/reports/')&&window.failReport)return data({ok:false},503);
        if(method==='PATCH'&&url.endsWith('/reports/free_document')&&window.holdSave){
          window.heldSaves++;
          await new Promise(resolve=>window.releaseSave=resolve);
        }
        if(url==='/api/cases/a/load'||url==='/api/cases/b/load'){
          if(window.deny)return data({},403);
          if(window.delay)await new Promise(resolve=>window.releaseLoad=resolve);
          const a=url.endsWith('/a/load');
          return data({stammdaten:{data:{person:{firstName:'Eva',lastName:a?'Beispiel':'Müller'},care:{fileNumber:a?'XY 1':'XY 2'},
            archives:[{id:'same',reportId:'initial',archivedAt:'2026-02-02',title:a?'Bekanntgabe':'Mitteilung'}]}},
            reports:{reports:[]},contacts:{contacts:[]},dokuEntries:{entries:[]}});
        }
        if(url.startsWith('/api/templates/'))return data({},404);
        return data({ok:true});
      };
      window.__appMode='online';window.__currentUser={id:1,isAdmin:true};window.__activeServerCaseId='';
      window.__onlineCaseCache=new Map([['forgotten',{label:'Kein Zugriff'}],['b',{label:'Veraltet',data:{stammdaten:{person:{lastName:'Veraltet'}}}}]]);
      document.getElementById('loginGateOverlay')?.classList.add('hidden');
      window.__startWizardHadCaseAtBoot=true;goStart();
      await __onlineCaseSync.open('a','Beispiel, Eva');
      window.dispatchEvent(new Event('resize'));
    });
    const button=page.locator('#startNav [data-document-picker]');
    await button.click();
    await picker.locator('.dp-who').click();
    const rows=list.locator('.dp-switch-row'),search=list.getByRole('searchbox');
    assert.deepEqual(await rows.allTextContents(),['Beispiel, Eva (XY 1)','Müller, Eva (XY 2)']);
    await checkDropdown(picker.locator('.dp-who'));
    if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'switch-desktop-'+browserName+'.png')});
    await search.fill('mueller XY 2');
    assert.equal(await rows.count(),1);
    await page.keyboard.press('Escape');
    await list.waitFor({state:'detached'});
    assert.equal(await current(),'a');
    console.log('PASS aktive, berechtigte Serverfälle mit Namens- und Aktenzeichensuche, Escape');
    await picker.locator('[data-template="free_document"]').click();
    await page.locator('#nav [data-document-picker]').click();
    await picker.locator('.dp-who').click();
    const target=rows.filter({hasText:'Müller'});
    await page.evaluate(()=>{
      window.failReport=true;
      setReportValue('free_document','free_reference','Nicht gesichert','manual',true,false);
    });
    await target.click();
    const status=list.locator('[role=status]');
    await status.filter({hasText:'Dokumentänderungen'}).waitFor();
    assert.equal(await current(),'a');
    await page.evaluate(()=>{window.failReport=false;window.deny=true});
    await target.click();
    await status.filter({hasText:'Berechtigung'}).waitFor();
    assert.equal(await current(),'a');
    assert.equal(await page.evaluate(()=>getReportValue('free_reference','free_document')),'Nicht gesichert');
    console.log('PASS fehlgeschlagene Speicherung und verweigerter Zugriff behalten den bisherigen Fall');
    await page.evaluate(()=>{
      window.deny=false;window.delay=true;window.holdSave=true;window.heldSaves=0;
      setReportValue('free_document','free_reference','Entwurf','manual',true,false);
    });
    await page.waitForFunction(()=>!!window.releaseSave);
    await target.click();
    await status.filter({hasText:'Fall wird geöffnet'}).waitFor();
    assert.equal(await page.evaluate(()=>heldSaves),1);
    await page.evaluate(()=>{window.holdSave=false;window.releaseSave()});
    await page.waitForFunction(()=>!!window.releaseLoad);
    console.log('PASS laufende Dokumentänderung wird abgewartet');
    await page.keyboard.press('Escape');
    await page.evaluate(()=>{window.delay=false;window.releaseLoad()});
    await list.waitFor({state:'detached'});
    assert.equal(await current(),'a');
    await picker.locator('.dp-who').click();
    await page.evaluate(()=>{window.delay=true;window.releaseLoad=null});
    await target.click();
    await page.waitForFunction(()=>!!window.releaseLoad);
    await page.evaluate(()=>{
      window.delay=false;
      setReportValue('free_document','free_reference','Zwischenzeitlich geändert','manual',true,false);
      window.releaseLoad();
    });
    await status.filter({hasText:'noch nicht gespeichert'}).waitFor();
    assert.equal(await current(),'a');
    assert.equal(await page.evaluate(()=>getReportValue('free_reference','free_document')),'Zwischenzeitlich geändert');
    console.log('PASS Änderungen während der Ladezeit bleiben im alten Fall');
    await target.click();
    await picker.locator('.dp-who').filter({hasText:'Müller'}).waitFor();
    assert.equal(await current(),'b');
    assert.match(await picker.locator('.dp-last').innerText(),/Mitteilung/);
    assert.doesNotMatch(await picker.locator('.dp-last').innerText(),/Bekanntgabe|Nicht gesichert/);
    await picker.locator('.dp-close').click();
    assert.equal(await page.locator('#workspace').isVisible(),false);
    console.log('PASS Abbruch verwirft die verspätete Antwort, erneuter Wechsel aktualisiert Liste und Arbeitsbereich');
    await page.evaluate(()=>{window.failList=true});
    await button.click();await picker.locator('.dp-who').click();
    await status.filter({hasText:'nicht geladen'}).waitFor();
    assert.equal(await rows.count(),0);
    await page.keyboard.press('Escape');
    await picker.locator('.dp-close').click();
    await page.evaluate(()=>{window.failList=false;window.__currentUser={id:1,canMenuCaseOrgCases:false}});
    await button.click();
    assert.equal(await picker.locator('button.dp-who').count(),0);
    await picker.locator('.dp-close').click();
    console.log('PASS keine fremden Fallnamen aus dem Cache bei Fehler oder fehlendem Menürecht');
    await page.evaluate(()=>{window.__currentUser={id:1,isAdmin:true}});
    await page.setViewportSize({width:320,height:780});
    await page.waitForFunction(()=>document.documentElement.classList.contains('mobile-online-active'));
    await page.evaluate(()=>openMobileDocumentLibrary());
    await mobile.locator('.dp-mobile-switch').click();
    await rows.first().waitFor();
    await checkDropdown(mobile.locator('.dp-mobile-switch'));
    if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'switch-mobile-'+browserName+'.png')});
    assert.ok(await list.evaluate(el=>el.offsetWidth<=innerWidth&&el.scrollWidth<=el.clientWidth+1));
    await rows.filter({hasText:'Beispiel'}).click();
    await mobile.locator('.dp-mobile-switch').waitFor();
    await mobile.locator('.dp-mobile-last summary').click();
    assert.equal(await current(),'a');
    assert.match(await mobile.locator('.dp-last').innerText(),/Bekanntgabe/);
    assert.doesNotMatch(await mobile.locator('.dp-last').innerText(),/Mitteilung/);
    console.log('PASS mobiler Wechsel bei 320 px');
    await page.evaluate(()=>closeModal());
    await page.setViewportSize({width:1350,height:830});
    await page.waitForFunction(()=>!document.documentElement.classList.contains('mobile-online-active'));
    await page.evaluate(()=>{
      window.__onlineRealtime.leaveCase();window.__appMode='local';window.__activeServerCaseId='';
      window.caseRegistry=[];state.ui.localCaseId='localA';window.updateActiveCaseSnapshot();
      const other=structuredClone(state);
      other.ui.localCaseId='localB';other.caseData.person.lastName='Winter';other.archives[0].title='Lokales Archiv';
      other.caseData.person.photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      window.caseRegistry.push({id:'localB',label:'Winter, Eva',state:other});
      buildStartNav();
    });
    const header=page.locator('#startSidebar .case-mini');
    let remotePictures=0;
    page.on('request',req=>{if(req.url().endsWith('/portrait'))remotePictures++});
    await header.press('Enter');
    await rows.filter({hasText:'Winter'}).locator('.case-foto img').waitFor();
    assert.equal(remotePictures,0);
    await page.keyboard.press('Escape');
    await list.waitFor({state:'detached'});
    await button.click();await picker.locator('.dp-who').click();
    assert.equal(await rows.count(),2);
    await rows.filter({hasText:'Winter'}).click();
    await picker.locator('.dp-who').filter({hasText:'Winter'}).waitFor();
    assert.match(await picker.locator('.dp-last').innerText(),/Lokales Archiv/);
    assert.equal(await page.evaluate(()=>caseIdentityOf(state)),'localB');
    await page.waitForFunction(()=>document.querySelector('#startMiniFoto img')?.naturalWidth===1);
    assert.equal(await picker.locator('.case-foto').count(),0);
    console.log('PASS lokaler Wechsel über die Fallablage');
    await picker.locator('.dp-who').click();
    await page.evaluate(()=>{
      window.__saveRegistry=window.saveCaseRegistry;
      window.saveCaseRegistry=()=>{throw Error('Kein Speicherplatz')};
    });
    await rows.filter({hasText:'Beispiel'}).click();
    await status.filter({hasText:'Kein Speicherplatz'}).waitFor();
    assert.equal(await page.evaluate(()=>caseIdentityOf(state)),'localB');
    await page.evaluate(()=>window.saveCaseRegistry=window.__saveRegistry);
    await page.keyboard.press('Escape');
    await picker.locator('.dp-close').click();
    // Nur die lokale Zugangsvoraussetzung simulieren. Es wird keine Nachricht gesendet.
    await page.evaluate(()=>{
      window.__qaProviderCheck=aiProviderKeyConfigured;aiProviderKeyConfigured=()=>true;
      openCaseChat();
    });
    const chat=page.locator('#caseChatInput'),chooseChatCase=async()=>{
      await page.locator('.cc2-fallchip').click();
      await page.locator('#caseChatCaseList button').click();
      await rows.first().waitFor();
      await checkDropdown(page.locator('.cc2-fallchip'));
    };
    await chat.fill('Lokaler Entwurf Winter');
    await chooseChatCase();
    const otherCase=rows.filter({hasText:'Beispiel'}),prompts=[];
    const cancel=d=>{prompts.push(d.message());return d.dismiss()};
    page.on('dialog',cancel);
    await otherCase.click();
    assert.equal(prompts.length,1);assert.match(prompts[0],/Eingabe und Anhänge/);
    assert.equal(await chat.inputValue(),'Lokaler Entwurf Winter');
    assert.equal(await page.evaluate(()=>caseIdentityOf(state)),'localB');
    await page.evaluate(()=>document.getElementById('caseChatSend').disabled=true);
    await otherCase.click();
    assert.equal(prompts.length,1);
    assert.equal(await page.evaluate(()=>caseIdentityOf(state)),'localB');
    assert.equal(await chat.inputValue(),'Lokaler Entwurf Winter');
    page.off('dialog',cancel);
    await page.evaluate(()=>document.getElementById('caseChatSend').disabled=false);
    page.once('dialog',d=>d.accept());
    await otherCase.click();
    await list.waitFor({state:'detached'});
    await page.locator('#caseChatScopeLbl').filter({hasText:'Beispiel'}).waitFor();
    assert.equal(await page.evaluate(()=>caseIdentityOf(state)),'localA');
    assert.equal(await chat.inputValue(),'');
    await chooseChatCase();
    await rows.filter({hasText:'Winter'}).click();
    await list.waitFor({state:'detached'});
    await page.locator('#caseChatScopeLbl').filter({hasText:'Winter'}).waitFor();
    await page.evaluate(()=>{closeCaseChat();aiProviderKeyConfigured=window.__qaProviderCheck;delete window.__qaProviderCheck});
    console.log('PASS Fallchat behält abgebrochene Entwürfe, sperrt laufende Antworten und wechselt erst nach Bestätigung');
    await page.evaluate(()=>{
      window.__adSnapshotId='ad';window.__adFallAktuell='localB';
      window.findCaseEntry('localB').adCaseId='serverB';
      window.__adDokumente={serverB:{dateien:[{name:'Reise.pdf'}]},localA:{dateien:[{name:'Fremd.pdf'}]}};
      openDocumentPicker();
    });
    assert.equal(await picker.locator('button.dp-who').count(),0);
    assert.deepEqual(await picker.locator('[data-recent=offline] .dp-copy').allTextContents(),['Reise.pdf']);
    console.log('PASS lokaler Speicherfehler und Außendienstschutz');
    assert.deepEqual(errors,[]);
  }catch(error){
    console.error(errors);
    console.error(await page.evaluate(()=>[__activeServerCaseId,document.querySelector('.dp-switch-status')?.textContent,document.querySelector('.dp-who')?.textContent,window.__requests?.slice(-8)]));
    if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'switch-'+browserName+'.png')});
    throw error;
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
