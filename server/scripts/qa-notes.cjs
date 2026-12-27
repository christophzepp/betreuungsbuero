'use strict';
// Die vollständige 0.7-App, künstliche Akte, keinerlei ausgehende Anbieteranfragen.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'));
async function scenario(browserType,mobile) {
  const b=await browserType.launch({headless:true});
  try {
    const page=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1400,height:950},isMobile:mobile,hasTouch:mobile,
      ...(mobile?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}:{})});
    page.setDefaultTimeout(7500);
    const errors=[],external=[],sent=[],entries=[];
    const connections={nextcloud:{revision:'',configured:false},joplin:{revision:'',configured:false}};
    page.on('pageerror',e=>{errors.push(e.message);console.log('Page error',e.message.slice(0,200))});
    await page.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url()),p=url.pathname;
      if(url.origin!=='http://notes.invalid'){external.push(url.origin);return r.abort()}
      if(p==='/')return r.fulfill({contentType:'text/html',body:html});
      const data=req.postData()?req.postDataJSON():{};
      let result={};
      if(p==='/api/documents/backup-health')result={status:'ok',warnings:[]};
      if (p==='/api/cases')result={cases:[{id:'a',label:'Lea Beispiel'}]};
      if (p.endsWith('/contacts')) result={contacts:[]};
      if (p.includes('/doku-entries')) {
        if(req.method()==='POST') {
          const id='n'+(entries.length+1);
          entries.push({id,data:data.data});result={id};
        } else if(req.method()==='PUT'){
          entries.find(e=>e.id===p.split('/').pop()).data=data.data;result={ok:true};
        } else result={entries};
      }
      if(p==='/api/note-backups/connections')result=connections;
      if(p==='/api/note-backups/connections/nextcloud') {
        assert.equal(data.secret,'synthetic');
        result=connections.nextcloud={configured:true,url:data.url,username:data.username,revision:'connection-1'};
      }
      if(p==='/api/note-backups/entries/n1') result={destinations:connections,title:'Aktennotiz',markdown:entries[0].data.noteMarkup.freeDetail.markdown,revision:'rev-1'};
      if(p.endsWith('/entries/n1/nextcloud')) {
        sent.push(data);result={ok:true,lastOk:new Date().toISOString()};
        connections.nextcloud.lastOk=result.lastOk;
      }
      return r.fulfill({json:result});
    });
    await page.goto('http://notes.invalid/',{waitUntil:'domcontentloaded',timeout:90000});
    await page.locator('#modeIntroNext').click();
    await page.waitForTimeout(300);
    await page.evaluate(mobile=>{
      window.__currentUser={id:1,isAdmin:true,displayName:'Testperson'};
      window.__appMode='online';window.__activeServerCaseId='a';
      window.caseIdentityOf=()=> 'a';window.findCaseEntry=()=>null;
      state.caseData.person.firstName='Lea';state.caseData.person.lastName='Beispiel';state.caseData.documentationEntries=[];
      window.__onlineCaseCache=new Map([['a',{label:'Lea Beispiel',data:state.caseData}]]);
      if(window.__onlineCaseSync)window.__onlineCaseSync.preloadCache=async()=>{};
      if(mobile)AppTheme.setPreference('dark',{persist:false});
      for(const id of ['loginGateOverlay','modeIntroOverlay'])document.getElementById(id)?.remove();
      const start=document.getElementById('startPage');start.hidden=false;start.classList.remove('hidden');
      dispatchEvent(new Event('resize'));
    },mobile);
    if(mobile)await page.locator('#mobileOnlineShell').waitFor();
    await page.evaluate(()=>openEinstellungenApp('notizsicherung'));
    const first=page.locator('.bn-settings .bn-card').first();
    await first.locator('input[type=url]').fill('https://cloud.example.org');
    await first.locator('input[type=text]').fill('beispiel');
    await first.locator('input[type=password]').fill('synthetic');
    await first.getByRole('button',{name:'Speichern',exact:true}).click();
    await first.getByText('Zugang gespeichert.').waitFor();
    assert.equal(await first.locator('input[type=password]').inputValue(),'');
    await page.evaluate(()=>{closeModal();openDocumentationView()});
    await page.locator('.fd-shell').waitFor();
    await page.evaluate(()=>openDokuEntryForm('a',-1));
    const input=page.locator('#dokuFreeDetail'),field=input.locator('..');
    const md='## Rückruf\n\n**Frist** bis Freitag\n\n- Antrag\n- Prüfen';
    await input.fill(md);
    await page.locator('#dokuContactType').fill('Telefon');
    await page.locator('#dokuNote').fill('Intern **geheim**');
    const rich=field.locator('.ProseMirror');
    await field.getByText('Rich-Text',{exact:true}).click();
    assert.equal(await rich.locator('strong').innerText(),'Frist');
    assert.equal(await rich.locator('li').count(),2);
    assert.ok(!await input.isVisible());
    await field.getByText('Markdown',{exact:true}).click();
    assert.equal(await input.inputValue(),md);
    await field.getByText('Rich-Text',{exact:true}).click();
    await rich.locator('li').last().click();
    await page.keyboard.press('End');
    await field.getByRole('button',{name:'Fett',exact:true}).click();
    await page.keyboard.insertText(' Wichtig');
    await page.waitForFunction(()=>document.querySelector('#dokuFreeDetail').value.includes('Wichtig'));
    assert.match(await input.inputValue(),/\*\*Wichtig\*\*/);
    await page.evaluate(()=>document.querySelector('.bn-rich').scrollIntoView({block:'center'}));
    assert.ok(await field.evaluate(e=>e.scrollWidth<=e.clientWidth+2));
    if(process.env.MOBILE_QA_OUTPUT)await page.screenshot({path:path.join(process.env.MOBILE_QA_OUTPUT,'notizen-'+(mobile?'mobile':'desktop')+'.png')});
    await page.locator('#fdFormSaveBtn').click();
    await input.waitFor({state:'detached'});
    assert.equal(entries.length,1);
    const e=entries[0].data;
    assert.equal(e.note,'Intern geheim');assert.ok(e.freeDetail.includes('Frist bis Freitag'));
    assert.ok(!e.freeDetail.includes('**'));assert.equal(e.noteMarkup.freeDetail.mode,'rich');
    await page.evaluate(()=>{fdSetQuick('notizen');fdWaehle(0)});
    await page.locator('.fd-read-body .bn-read strong').first().waitFor();
    await page.locator('.bn-backup summary').click();
    await page.locator('.bn-preview').waitFor();
    assert.ok(!(await page.locator('.bn-preview').innerText()).includes('geheim'));
    assert.equal(sent.length,0);
    await page.locator('.bn-backup input[type=checkbox]').check();
    await page.getByText('Jetzt sichern',{exact:true}).click();
    await page.getByText(/Zuletzt bestätigt am/).waitFor();
    assert.deepEqual(sent,[{revision:'rev-1',destinationRevision:'connection-1',confirm:true,automatic:true}]);
    await page.evaluate(()=>openDokuEntryForm('a',0));
    await rich.waitFor();assert.equal(await rich.locator('strong').first().textContent(),'Frist');
    await field.getByText('Markdown',{exact:true}).click();
    await input.fill('<img src="https://tracking.invalid/a"> ![Foto](https://tracking.invalid/b)');
    await field.getByText('Rich-Text',{exact:true}).click();
    assert.equal(await rich.locator('img').count(),0);
    assert.ok(!external.includes('https://tracking.invalid'));
    await page.evaluate(()=>{
      const old=document.createElement('textarea');old.id='qaOld';old.value='1. **Alt**';document.body.append(old);
      __caseNotes.attach('qaOld',{freeDetail:old.value});
    });
    assert.equal(await page.locator('#qaOld').inputValue(),'1. **Alt**');
    await page.evaluate(async()=>{
      document.querySelector('#qaOld').remove();fdFormAbbrechen();await fdFrageAntwort('verwerfen');
      closeModal();window.__appMode='local';await openCaseOverview(true,'quick');
    });
    await page.locator('.cov-shell').waitFor({state:'attached'});
    await page.evaluate(()=>window.__caseOverview.openQuick('note',{id:'a',label:'Lea Beispiel'}));
    await page.locator('#covActionNote').fill('**Schnell** und einfach');
    await page.locator('#covActionOverlay').getByText('Rich-Text',{exact:true}).click();
    assert.equal(await page.locator('#covActionOverlay strong').last().innerText(),'Schnell');
    await page.evaluate(()=>window.__caseOverview.saveActionNote());
    const quick=await page.evaluate(()=>state.caseData.documentationEntries.find(e=>e.detail==='Aktennotiz erstellt'));
    assert.equal(quick.freeDetail,'Schnell und einfach');
    assert.equal(quick.noteMarkup.freeDetail.markdown,'**Schnell** und einfach');
    await page.evaluate(()=>window.__caseOverview.openQuick('documentation',{id:'a',label:'Lea Beispiel'}));
    await page.locator('#covq_freeDetail').fill('Eine **zweite** Notiz');
    await page.evaluate(()=>window.__caseOverview.covqSave('documentation'));
    const second=await page.evaluate(()=>state.caseData.documentationEntries.find(e=>e.freeDetail==='Eine zweite Notiz'));
    assert.equal(second.noteMarkup.freeDetail.markdown,'Eine **zweite** Notiz');
    assert.equal(sent.length,1);
    assert.deepEqual(errors,[]);
    console.log('PASS',browserType.name(),mobile?'Mobil':'Desktop','Editorwechsel, Lesen, Speichern, ausgeschlossene Rohnotiz, Schnellnotiz und Sicherung');
  } finally { await b.close(); }
}
(async()=>{await scenario(chromium,false);await scenario(webkit,true)})().catch(err=>{console.error(err);process.exitCode=1});
