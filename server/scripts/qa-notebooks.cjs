'use strict';
// Vollständige 0.7-Oberfläche mit abgefangenen Serverantworten. Keine echten
// Konten, Dateien oder Netzwerkzugriffe und keine Schreibvorgänge am Büroserver.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'));
async function scenario(browserType,mobile) {
  const b=await browserType.launch({headless:true});
  const page=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1400,height:950},isMobile:mobile,hasTouch:mobile,
    ...(mobile?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}:{})});
  const screenshot=async suffix=>{
    if(process.env.MOBILE_QA_OUTPUT)await page.screenshot({path:path.join(process.env.MOBILE_QA_OUTPUT,'notizbuch-'+(mobile?'mobile':'desktop')+'-'+suffix+'.png')});
  };
  try {
    page.setDefaultTimeout(7500);
    const errors=[],external=[],sent=[],entries=[],mappings=new Map(),confirmations=[];
    const note={id:'remote-7',title:'Rückruf <i>planen</i>',markdown:'## Rückruf\n\n**Frist** bis Freitag\n\n- Antrag\n- Prüfen',modified:'2026-03-20T08:30:00Z',
      sourceKey:'1'.repeat(64),sourceRevision:'2'.repeat(64)};
    let deferPreview,requestArrived,rejectDuplicate=false;
    page.on('pageerror',e=>{errors.push(e.message);console.log('Page error',e.message.slice(0,200))});
    page.on('dialog',async dialog=>{confirmations.push(dialog.message());await dialog.accept()});
    await page.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url()),p=url.pathname;
      if(url.origin!=='http://notes.invalid'){external.push(url.origin);return r.abort()}
      if(p==='/')return r.fulfill({contentType:'text/html',body:html});
      const data=req.postData()?req.postDataJSON():{};
      let result={};
      if(p==='/api/documents/backup-health')result={status:'ok',warnings:[]};
      if(p==='/api/cases')result={cases:[{id:'a',label:'Lea Beispiel'},{id:'b',label:'Eva Mustermann'}]};
      if(p.endsWith('/contacts'))result={contacts:[]};
      if(p.includes('/doku-entries')){
        if(req.method()==='POST'){
          if(rejectDuplicate)return r.fulfill({status:409,json:{code:'duplicate_note_import',
            error:'Diese Fassung wurde bereits in diesem Fall gespeichert. Bitte die Falldokumentation aktualisieren.'}});
          const id='n'+(entries.length+1);
          entries.push({p,id,data:data.data});result={id};
        }else if(req.method()==='GET')result={entries:[]};
        else errors.push('Unerwartetes Ändern einer Aktennotiz');
      }
      if(p.startsWith('/api/note-backups/')){
        sent.push({p,data,method:req.method()});
        const found=p.match(/^\/api\/note-backups\/cases\/([ab])\/(joplin|nextcloud)(?:\/(folders|notes|preview))?$/);
        if(found){
          const [,caseId,provider,action]=found,key=caseId+'/'+provider;
          const state=mappings.get(key)||{revision:'start',configured:true,mapped:false,folderTitle:'Standard',folderId:'',linkCount:2};
          if(req.method()!=='GET'&&data.revision!==state.revision)return r.fulfill({status:409,json:{error:'Veraltete Fassung.'}});
          if(req.method()==='PUT'){
            if(!data.confirm)errors.push('Bestätigung fehlt');
            const change={...state,revision:'r'+sent.length,mapped:!!data.folderId,folderId:data.folderId,folderTitle:data.folderId||'Standard',linkCount:0};
            mappings.set(key,change);result=change;
          }else if(action==='folders')result={folders:[{id:'Privat',title:'Privat'},{id:'Akte',title:'Akte'}]};
          else if(action==='notes')result={notes:[{id:note.id,title:note.title,modified:note.modified},{id:'other',title:'Richtige Auswahl prüfen'}]};
          else if(action==='preview'){
            if(data.id!==note.id)errors.push('Falsche Notiz');
            if(deferPreview){requestArrived();await deferPreview}
            result=note;
          }else result=state;
        }else if(p==='/api/note-backups/entries/n1'){
          result={title:'Aktennotiz',revision:'x',markdown:'Text',destinations:{
            joplin:{configured:true,blocked:true,message:'Standard für anderen Fall reserviert.'},nextcloud:{configured:false}}};
        }else errors.push('Unerwarteter Sicherungsaufruf '+p);
      }
      return r.fulfill({json:result});
    });
    await page.goto('http://notes.invalid/',{waitUntil:'domcontentloaded',timeout:90000});
    await page.locator('#modeIntroNext').click();
    await page.waitForTimeout(300);
    await page.evaluate(mobile=>{
      window.__currentUser={id:1,isAdmin:true,displayName:'Testperson',textEditorMode:'rich'};
      window.__appMode='online';window.__activeServerCaseId='a';
      window.caseIdentityOf=()=> 'lokal-a';window.findCaseEntry=()=>null;
      state.caseData.person.firstName='Lea';state.caseData.person.lastName='Beispiel';state.caseData.documentationEntries=[];
      window.__onlineCaseCache=new Map([['a',{label:'Lea Beispiel',data:state.caseData}],['b',{label:'Eva Mustermann',data:{person:{},documentationEntries:[]}}]]);
      if(window.__onlineCaseSync)window.__onlineCaseSync.preloadCache=async()=>{};
      if(mobile)AppTheme.setPreference('dark',{persist:false});
      for(const id of ['loginGateOverlay','modeIntroOverlay'])document.getElementById(id)?.remove();
      const start=document.getElementById('startPage');start.hidden=false;start.classList.remove('hidden');
      dispatchEvent(new Event('resize'));
    },mobile);
    if(mobile)await page.locator('#mobileOnlineShell').waitFor();
    await page.evaluate(()=>openDocumentationView());
    const dlg=page.locator('dialog.bn-notebooks'),launch=page.locator('.bn-open:visible');
    const btn=name=>dlg.getByRole('button',{name,exact:true});
    const open=async()=>{await launch.click();await dlg.waitFor()};
    const close=async()=>{await btn('Schließen').click();await dlg.waitFor({state:'detached'})};
    const showPreview=async()=>{await btn('Notizen laden').click();await btn('Vorschau').click();await dlg.locator('pre').waitFor()};
    const accept=btn('Als neuen Eintrag übernehmen');
    const back=async()=>{if(mobile)await page.evaluate(()=>fdMobilZurueck())};
    const save=async()=>{
      await page.locator('#fdFormSaveBtn').click();
      await page.locator('#dokuFreeDetail').waitFor({state:'detached'});
    };
    await launch.waitFor();
    await screenshot('liste');
    assert.equal(sent.length,0);
    await open();
    await btn('Ordner laden').click();
    await dlg.getByLabel('Notizbuch auswählen').selectOption('Akte');
    await btn('Mit Fall verbinden').click();
    await btn('Notizen laden').waitFor();
    assert.match(confirmations[0],/Automatik endet/);
    assert.equal(mappings.get('a/joplin').folderId,'Akte');
    await showPreview();
    assert.equal(await dlg.locator('.bn-import-preview h4').innerText(),note.title);
    assert.equal(await dlg.locator('.bn-import-preview i').count(),0);
    assert.equal(entries.length,0);
    await screenshot('vorschau');
    assert.ok(await dlg.evaluate(e=>e.scrollWidth<=e.clientWidth+2));
    await dlg.getByLabel('Notiz auswählen').selectOption('other');
    assert.equal(await accept.count(),0);
    await dlg.getByLabel('Notiz auswählen').selectOption(note.id);
    await btn('Vorschau').click();
    await accept.click();
    await dlg.waitFor({state:'detached'});
    assert.equal(entries.length,0);
    assert.ok(await page.locator('#dokuFormCaseSelect').isDisabled());
    assert.equal(await page.locator('#dokuDetail').inputValue(),note.title);
    assert.equal(await page.locator('#dokuFreeDetail').inputValue(),note.markdown);
    assert.equal(await page.locator('.fd-form .ProseMirror strong').first().textContent(),'Frist');
    // Simulierter Fallwechsel im Entwurf darf keinen Schreibvorgang auslösen.
    await page.evaluate(async()=>{document.getElementById('dokuFormCaseSelect').value='b';await fdFormSpeichern()});
    assert.equal(entries.length,0);
    await page.evaluate(()=>{document.getElementById('dokuFormCaseSelect').value='lokal-a'});
    await save();
    assert.equal(entries.length,1);
    assert.equal(entries[0].p,'/api/cases/a/doku-entries');
    assert.deepEqual(entries[0].data.noteImport,{provider:'joplin',sourceKey:note.sourceKey,sourceRevision:note.sourceRevision});
    assert.equal(entries[0].data.noteMarkup.freeDetail.markdown,note.markdown);
    assert.equal(JSON.stringify(entries[0]).includes(note.id),false);
    await page.locator('.bn-backup summary').click();
    await page.getByText('Standard für anderen Fall reserviert.').waitFor();
    assert.equal(await page.getByText('Jetzt sichern',{exact:true}).count(),0);
    await back();
    await open();await showPreview();
    await dlg.getByText(/bereits vorhanden/).waitFor();
    assert.equal(await accept.count(),0);
    await close();
    note.markdown='Geänderte **Notiz**';note.sourceRevision='3'.repeat(64);
    await open();await showPreview();
    await dlg.getByText(/weiterer Eintrag/).waitFor();
    mappings.get('a/joplin').revision='changed';
    await accept.click();await dlg.getByText(/Zuordnung hat sich geändert/).waitFor();
    assert.equal(entries.length,1);
    await close();
    await open();await showPreview();
    rejectDuplicate=true;
    await accept.click();
    await page.locator('#fdFormSaveBtn').click();
    await page.getByText(/^Diese Fassung wurde bereits in diesem Fall gespeichert/).first().waitFor();
    assert.equal(entries.length,1);
    assert.equal(await page.evaluate(()=>window.__onlineCaseCache.has('a')),true);
    await page.evaluate(async()=>{fdFormAbbrechen();await fdFrageAntwort('verwerfen')});
    rejectDuplicate=false;
    await open();await showPreview();
    await accept.click();
    await save();
    assert.match(confirmations.at(-1),/bereits importiert/);
    assert.equal(entries.length,2);
    assert.equal(entries[1].data.freeDetail,'Geänderte Notiz');
    assert.ok(entries[0].data.freeDetail.includes('Frist'));
    await back();await open();
    await btn('Nextcloud Notes').click();
    await btn('Ordner laden').click();
    await dlg.getByLabel('Oder neue private Kategorie').fill('Büro/Fall 017');
    await btn('Mit Fall verbinden').click();
    await btn('Notizen laden').waitFor();
    assert.equal(mappings.get('a/nextcloud').folderId,'Büro/Fall 017');
    await btn('Zuordnung lösen').click();
    await btn('Ordner laden').waitFor();
    assert.equal(mappings.get('a/nextcloud').mapped,false);
    await page.keyboard.press('Escape');
    await dlg.waitFor({state:'detached'});
    await open();
    let release;
    deferPreview=new Promise(done=>{release=done});
    const arrived=new Promise(done=>{requestArrived=done});
    await btn('Notizen laden').click();await btn('Vorschau').click();
    await arrived;
    await page.evaluate(()=>renderDokuList('b'));
    release();
    await dlg.waitFor({state:'detached'});
    assert.equal(await page.locator('#dokuFreeDetail').count(),0);
    await open();
    await btn('Ordner laden').waitFor();
    assert.equal(sent.at(-1).p,'/api/note-backups/cases/b/joplin');
    await btn('Datei').click();
    const file=dlg.locator('input[type=file]');
    await file.setInputFiles({name:'ungeeignet.md',mimeType:'text/plain',buffer:Buffer.from([255,0,254])});
    await dlg.getByText(/UTF-8-Text gelesen/).waitFor();
    const text='**Klartext**\nWichtig';
    await file.setInputFiles({name:'Hinweis.txt',mimeType:'text/plain',buffer:Buffer.from(text)});
    await accept.click();
    await save();
    assert.equal(entries[2].p,'/api/cases/b/doku-entries');
    assert.equal(entries[2].data.freeDetail,text);
    assert.deepEqual(entries[2].data.noteImport,{provider:'file'});
    await back();
    await page.evaluate(()=>{window.__currentUser={id:1,canEditCases:true,canViewCases:true,canManageCredentials:false,textEditorMode:'rich'}});
    const count=sent.length;
    await open();
    assert.equal(await btn('Joplin').count(),0);
    await file.setInputFiles({name:'Hinweis.md',mimeType:'text/markdown',buffer:Buffer.from('<img src="https://tracking.invalid/a"> ![Foto](https://tracking.invalid/b)')});
    await accept.click();
    await page.locator('.fd-form .ProseMirror').first().waitFor({state:'attached'});
    assert.equal(await page.locator('.fd-form .ProseMirror img').count(),0);
    assert.equal(sent.length,count);
    assert.equal(entries.length,3);
    await page.evaluate(async()=>{
      fdFormAbbrechen();await fdFrageAntwort('verwerfen');
      window.__currentUser={id:1,isAdmin:true,textEditorMode:'markdown'};
    });
    deferPreview=null;
    Object.assign(note,{title:'Wiedervorlage',id:'172',sourceKey:'4'.repeat(64),sourceRevision:'5'.repeat(64),
      markdown:'Antrag **versandt**'});
    await open();
    await btn('Nextcloud Notes').click();
    await btn('Ordner laden').click();
    await dlg.getByLabel('Kategorie auswählen').selectOption('Privat');
    await btn('Mit Fall verbinden').click();
    await showPreview();
    await accept.click();
    await page.locator('#dokuFreeDetail').waitFor();
    await page.locator('#dokuFreeDetail').fill('Antrag **versandt**, Bestätigung erhalten');
    await save();
    assert.equal(entries.length,4);
    assert.equal(entries[3].data.freeDetail,'Antrag versandt, Bestätigung erhalten');
    assert.equal(entries[3].data.noteImport.provider,'nextcloud');
    assert.equal(entries[3].p,'/api/cases/b/doku-entries');
    assert.equal(mappings.get('b/nextcloud').folderId,'Privat');
    assert.equal(mappings.get('a/nextcloud').mapped,false);
    const networkCount=sent.length;
    await page.evaluate(()=>{
      closeModal();
      window.__appMode='local';
      window.__activeServerCaseId=null;
      window.__currentUser=null;
      window.__localWrites=0;
      window.saveState=()=>window.__localWrites++;
      openDocumentationView();
    });
    await open();
    assert.equal(await btn('Nextcloud Notes').count(),0);
    await file.setInputFiles({name:'Lokal.md',mimeType:'text/markdown',buffer:Buffer.from('**Lokale** Notiz')});
    await accept.click();
    await save();
    assert.equal(sent.length,networkCount);
    assert.equal(entries.length,4);
    assert.equal(await page.evaluate(()=>state.caseData.documentationEntries.at(-1).freeDetail),'Lokale Notiz');
    assert.ok(await page.evaluate(()=>window.__localWrites>0));
    assert.deepEqual(external,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS',browserType.name(),mobile?'Mobil':'Desktop','Fallzuordnung, Vorschau, Import, gesperrtes Ziel, Fallwechsel, Duplikate, lokaler Dateiimport');
  }catch(error){await screenshot('fehler');throw error}
  finally{await b.close()}
}
(async()=>{await scenario(chromium,false);await scenario(webkit,true)})().catch(err=>{console.error(err);process.exitCode=1});
