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
    const errors=[],external=[],preferences=[];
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
      if(p==='/api/user-prefs/text-editor'&&req.method()==='PUT'){
        preferences.push(data.prefs.mode);
        result={ok:true,prefs:data.prefs};
      }
      if(p==='/api/todos')result={todos:[]};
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
    const choose=async mode=>{
      await page.evaluate(()=>openEinstellungenApp('darstellung'));
      const section=page.locator('#einInhalt .bn-choice');
      const button=section.locator('[data-editor-mode="'+mode+'"]');
      await button.click();
      await section.locator('[data-editor-mode="'+mode+'"][aria-pressed=true]').waitFor();
      assert.equal(await page.evaluate(()=>__currentUser.textEditorMode),mode);
      if(process.env.MOBILE_QA_OUTPUT)await page.screenshot({path:path.join(process.env.MOBILE_QA_OUTPUT,'einstellung-'+(mobile?'mobile':'desktop')+'.png')});
      await page.evaluate(()=>closeModal());
    };
    await choose('rich');
    await page.evaluate(()=>{openDocumentationView()});
    await page.locator('.fd-shell').waitFor();
    await page.evaluate(()=>openDokuEntryForm('a',-1));
    await page.locator('#dokuFreeDetail + .bn-rich .ProseMirror').waitFor();
    assert.ok(!await page.locator('#dokuFreeDetail').isVisible());
    await page.evaluate(()=>{fdFormAbbrechen();closeModal()});
    const legacy=await page.evaluate(()=>{
      const input=document.createElement('textarea');input.id='covActionNote';
      const wrapper=document.createElement('div');wrapper.append(input);document.body.append(wrapper);
      const text='1. **Alter Text**\n\n\n# 12.000,- € (alt)';
      input.value=text;
      __caseNotes.attach('covActionNote',{freeDetail:text});
      const result={freeDetail:input.value};
      __caseNotes.apply(result,__caseNotes.capture(true));
      wrapper.remove();
      return result;
    });
    assert.deepEqual(legacy,{freeDetail:'1. **Alter Text**\n\n\n# 12.000,- € (alt)'});
    await page.evaluate(async()=>{
      await openTodoFullView();
      await __todoShowNewForm({title:'Konto',description:'Vorgabe'});
    });
    const todo=page.locator('#todoNewDescription');
    const mirror=page.locator('#todoNewDescription + .bn-prose');
    await mirror.locator('.ProseMirror').waitFor();
    assert.equal(await mirror.locator('.ProseMirror').innerText(),'Vorgabe');
    await todo.evaluate(n=>n.value='Später ergänzt');
    assert.equal(await mirror.locator('.ProseMirror').innerText(),'Später ergänzt');
    await mirror.locator('.ProseMirror').click();
    await page.keyboard.press('End');
    await page.keyboard.insertText(' Rechnung prüfen');
    await page.waitForTimeout(150);
    await page.waitForFunction(()=>document.getElementById('todoNewDescription').value.includes('Rechnung prüfen'));
    assert.ok((await todo.inputValue()).includes('Rechnung prüfen'));
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('Zweite Zeile');
    await page.waitForFunction(()=>document.getElementById('todoNewDescription').value.includes('Zweite Zeile'));
    await page.evaluate(()=>{closeModal()});
    await choose('markdown');
    await page.evaluate(()=>{
      enterWorkspace();openReport('free_document');
      if(window.__mobileDocumentEditor&&document.querySelector('.mobile-document-editor'))__mobileDocumentEditor.sections();
    });
    const expand=page.getByRole('button',{name:'Alle Abschnitte aufklappen',exact:true});
    if(mobile&&await expand.isVisible())await expand.click();
    const free=page.locator('#field_free_text');
    const markdownBody=page.locator('.free-rich-editor textarea.bn-source').first();
    await markdownBody.waitFor();
    assert.ok(!await free.isVisible());
    await markdownBody.fill('## Prüfbericht\n\n**Frist** bis Freitag\n\n- Antrag');
    assert.match(await free.innerHTML(),/<strong>Frist<\/strong>/);
    assert.ok(await page.evaluate(()=>getReportValue('free_text').includes('<strong>Frist</strong>')));
    if(process.env.MOBILE_QA_OUTPUT)await page.screenshot({path:path.join(process.env.MOBILE_QA_OUTPUT,'dokument-'+(mobile?'mobile':'desktop')+'.png')});
    await page.locator('.free-rich-editor .bn-native').first().getByText('Rich-Text',{exact:true}).click();
    assert.ok(await free.isVisible());
    await page.evaluate(()=>renderReport());
    await markdownBody.waitFor({state:'attached'});
    assert.match(await markdownBody.inputValue(),/\*\*Frist\*\*/);
    await page.evaluate(()=>openReport('court_approval'));
    const item=page.locator('#field_ca_ergaenzung + .bn-prose');
    await item.waitFor({state:'attached'});
    await item.locator('textarea').evaluate(n=>{n.value='**Wichtig** und _klar_';n.dispatchEvent(new Event('input',{bubbles:true}))});
    assert.equal(await page.evaluate(()=>getReportValue('ca_ergaenzung')),'Wichtig und klar');
    await page.evaluate(()=>renderReport());
    assert.match(await item.locator('textarea').inputValue(),/\*\*Wichtig\*\*/);
    if(!mobile){
      const size=await page.evaluate(async()=>{
        const saved=window.__drawEditorPdf;let styled=false;
        window.__drawEditorPdf=(pdf,raw,options)=>{if(raw.includes('<strong>Wichtig</strong>'))styled=true;return saved(pdf,raw,options)};
        try { const bytes=await createUnifiedDocumentPrintPdf('court_approval');return styled&&bytes.length; }
        finally {window.__drawEditorPdf=saved}
      });
      assert.ok(size>1024);
    }
    await page.evaluate(()=>{
      const fixture=document.createElement('section');fixture.id='editorFixture';document.body.append(fixture);
      fixture.innerHTML=__mxSigEditor('qaSig','<div>Beste Grüße</div>')+
        '<div><div id="imailBody" contenteditable="true"><p>Guten Tag</p><table><tbody><tr><td>12</td></tr></tbody></table></div></div>'+
        '<textarea id="calNewDescription"></textarea><textarea id="frF_note" name="note"></textarea>'+
        '<textarea data-draft="note"></textarea><textarea id="amEdit_note"></textarea><textarea id="dokNotizFeld" data-combo="dok_dateiNotiz"></textarea>'+
        '<textarea readonly></textarea><textarea name="closed"></textarea><textarea id="aiChatInput"></textarea>';
      fixture.querySelector('#aiChatInput').addEventListener('keydown',event=>{
        if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();event.target.dataset.submitted=event.target.value}
      });
      fixture.querySelectorAll('textarea').forEach(t=>{t.onchange=()=>t.dataset.changed='yes'});
    });
    const check=await page.evaluate(()=>{
      const f=document.getElementById('editorFixture');
      const src=f.querySelector('#imailBody').previousElementSibling;
      const write=(node,s)=>{node.value=s;node.dispatchEvent(new Event('input',{bubbles:true}))};
      write(src,src.value.replace('Guten','**Guten**'));
      const html=f.querySelector('#imailBody').innerHTML;
      write(src,'Versehentlich gelöscht');
      const preserved=f.querySelector('#imailBody').innerHTML===html&&src.value.includes('⟦BB:');
      const sig=f.querySelector('#qaSig').previousElementSibling;
      write(sig,'**Viele** Grüße');
      const filled=[];
      for(const editor of f.querySelectorAll('.bn-prose')){
        const input=editor.shadowRoot.querySelector('textarea');
        write(input,'**Beispiel**\nZweite Zeile');
        editor.dispatchEvent(new Event('focusout'));
        filled.push([editor.previousElementSibling.value,editor.previousElementSibling.dataset.changed]);
      }
      const input=f.querySelector('#aiChatInput');
      const chat=input.nextElementSibling.shadowRoot.querySelector('textarea');
      chat.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true}));
      const noSend=!input.dataset.submitted;
      chat.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      return {html,preserved,signature:f.querySelector('#qaSig').innerHTML,filled,noSend,submitted:input.dataset.submitted};
    });
    assert.match(check.signature,/<strong>Viele<\/strong>/);
    assert.match(check.html,/<strong>Guten<\/strong>/);
    assert.match(check.html,/<td>12<\/td>/);
    assert.ok(check.preserved);
    assert.deepEqual(check.filled,Array(6).fill(['Beispiel\nZweite Zeile','yes']));
    assert.ok(check.noSend);assert.equal(check.submitted,'Beispiel\nZweite Zeile');
    assert.deepEqual(preferences,['rich','markdown']);
    assert.deepEqual(errors,[]);
    console.log('PASS',browserType.name(),'Zentrale Wahl, Doku, Aufgabe, Freidokument, Bericht, E-Mail, Signatur und Klartextziele');
  } finally { await b.close(); }
}
(async()=>{if(!process.env.QA_MOBILE_ONLY)await scenario(chromium,false);await scenario(webkit,true)})().catch(err=>{console.error(err);process.exitCode=1});
