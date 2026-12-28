'use strict';
// Lokal abgefangener Versand. Es wird keine Nachricht verschickt.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const browser=await (process.env.QA_BROWSER==='webkit'?webkit:chromium).launch();
  try {
    const page=await browser.newPage({locale:'de-DE'});
    page.on('pageerror', e=>console.log(e.message.slice(0,170)));
    await page.route(/.*/, r=>r.request().url()==='http://auswahl.invalid/' ? r.fulfill({contentType:'text/html',body:fs.readFileSync(process.env.QA_PREVIEW_HTML||require('node:path').resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'))}) : r.abort());
    await page.routeWebSocket('**/*',ws=>ws.close());
    await page.goto('http://auswahl.invalid/',{waitUntil:'domcontentloaded'});
    await page.addStyleTag({content:'#modeIntroOverlay,.toast-stack,#mobileOnlineToast{display:none!important}'});
    const result=await page.evaluate(async()=>{
      window.__appMode='local';window.__currentUser={id:1,isAdmin:true};window.__officeCredentials={smtpConfigured:true};
      state.caseData.person={firstName:'Eva',lastName:'Muster'};state.ui.caseLoaded=true;
      ensureState();enterWorkspace();openReport('free_document');
      const sent=[],errors=[];
      const check=(cond,msg)=>{if(!cond)errors.push(msg)};
      const enc=s=>new TextEncoder().encode(s);
      const exported=s=>enc('%PDF-1.6 Test-Haupt-PDF '+s);
      let regenerated=0;
      window.freeDocumentCreateRichPdf=async()=>{regenerated++;return exported('FALSCH')};
      window.__lastExportedPdf={reportId:'free_document',bytes:exported('VERALTET'),at:Date.now()};
      let blocked;
      window.fetch=async (url,options)=>{
        if(url==='/api/send-mail/signature'){
          if(!blocked)await new Promise(resolve=>{blocked=resolve});
          return {ok:true,json:async()=>({signature:'Muster'})};
        }
        if(url==='/api/send-mail'){
          sent.push(JSON.parse(options.body));
          return {ok:true,json:async()=>({ok:true})};
        }
        return {ok:false,status:404,json:async()=>({})};
      };
      const $=id=>document.getElementById(id);
      const tick=()=>new Promise(r=>setTimeout(r,25));
      const show=(id,extra={})=>{
        const eo={recipientType:'manual',manualRecipient:{institution:'Probe '+id},recipientEmail:id+'@example.invalid',subject:'Brief '+id,body:'Mail '+id};
        const d={id:'free_document',title:'Freidokument'};
        const result={bytes:exported(id),reportId:d.id,exportMode:'letterhead',cfg:{filename:'Datei-'+id,body:'Streng vertraulich'},...extra};
        showPostExportDialog(eo,d,result);
        if(result.bytes)result.bytes.fill(0);
        return phase4CurrentHistoryId;
      };
      const first=show('Adler');
      await window.__imSend();
      check(!sent.length,'Versand während Laden');
      const second=show('Birke');
      await tick();
      if(!$('imailTo'))throw new Error('Editor fehlt. '+$('modalBody').innerText.slice(-580));
      check($('imailTo').value==='Birke@example.invalid','An');
      check($('imailAtt').textContent.includes('Datei-Birke.pdf'),'Name');
      check($('imailBody').textContent.includes('Mail Birke')&&!$('imailBody').textContent.includes('Streng vertraulich'),'Text');
      $('imailTo').value='changed@example.invalid';
      $('imailSubject').value='Geänderte Betreffzeile';
      $('imailBody').innerHTML='Mein Text';
      window.__imPdfSchutzToggle(true);window.__imPdfSchutzToggle(false);
      blocked();await tick();
      check($('imailTo').value==='changed@example.invalid','Manuell geändertes An verloren');
      await window.__imSend();
      check(sent.length===1,'Versand fehlt');
      if(sent.length) {
        const {to,subject,extraAttachments,html}=sent[0];
        check(to==='changed@example.invalid'&&subject==='Geänderte Betreffzeile'&&html.includes('Mein Text'),'Nachricht falsch');
        check(extraAttachments.length===1&&extraAttachments[0].filename==='Datei-Birke.pdf'&&atob(extraAttachments[0].dataBase64)==='%PDF-1.6 Test-Haupt-PDF Birke','Falsche Haupt-PDF');
      }
      check(phase4Find(first)?.status!=='sent'&&phase4Find(second)?.status==='sent','Historienstatus');
      show('Cooper',{bytes:null});await tick();check(!$('imailAtt')?.querySelector('input'),'Alte Anlage');
      show('David',{bytes:enc('PKxxxxxx')});await tick();check(!$('imailAtt')?.querySelector('input'),'ZIP als PDF');
      show('Emil',{entryId:'fremd'});await tick();check(!$('imailSendBtn'),'Fremde ID akzeptiert');
      show('Fritz');await tick();window.__activeServerCaseId='fremd';await window.__imSend();check(sent.length===1,'Fallwechsel ignoriert');
      check(!regenerated,'Freidokument neu erzeugt');
      return {errors,sent:sent.length,regenerated};
    });
    console.log(result);
    assert.deepEqual(result.errors,[]);
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
