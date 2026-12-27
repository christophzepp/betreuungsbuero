'use strict';
// Lokaler Vergleich mit identischen rein synthetischen Inhalten. Kein Netzverkehr.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=process.env.QA_PREVIEW_HTML||path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const browserName=process.env.QA_BROWSER||'chromium',baseline=process.env.QA_PREVIEW_BASELINE==='1';
(async()=>{
 const browser=await require('playwright')[browserName].launch({headless:true});
 try{
  const page=await browser.newPage({locale:'de-DE',timezoneId:'Europe/Berlin',serviceWorkers:'block'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const url='http://pdf-qa.invalid/';
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith('blob:'))return r.continue();
    if(u===url)return r.fulfill({contentType:'text/html',body:fs.readFileSync(app)});
    if(['pdf.min.js','pdf.worker.min.js','ocr-assets/pdf.min.js','ocr-assets/pdf.worker.min.js'].includes(u.slice(url.length)))return r.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(__dirname,'../assets/ocr',path.basename(u)))});
    return r.abort();
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  if(!process.env.QA_PREVIEW_UI_ONLY)await page.addScriptTag({url:url+'pdf.min.js'});
  await page.addStyleTag({content:'#modeIntroOverlay{display:none!important}'});
  await page.evaluate(()=>{
    if(window.pdfjsLib)pdfjsLib.GlobalWorkerOptions.workerSrc='/pdf.worker.min.js';
    window.__appMode='local';window.__currentUser={id:1,isAdmin:true};
    state.caseData.person={firstName:'Marie',lastName:'Muster'};state.ui.caseLoaded=true;
    Object.assign(state.caseData.care,{startDate:'05.02.2020',takeoverDate:'09.09.2023',endDate:'14.02.2025',reportPeriod:'01.01. – 31.12.'});
    ensureState();enterWorkspace();
    // Ab dem Klick bis zum fertigen PDF messen. Die tatsächliche Anzeige
    // der ersten Seite wird unten über den sichtbaren Dialog geprüft.
    const realURL=URL.createObjectURL.bind(URL),load=PDFLib.PDFDocument.load,draw=PDFLib.PDFPage.prototype.drawText;
    URL.createObjectURL=blob=>{if(blob?.type==='application/pdf'&&window.probe){probe.blob=blob;probe.ready=performance.now()}return realURL(blob)};
    PDFLib.PDFDocument.load=function(...args){if(window.probe)probe.loads++;return load.apply(this,args)};
    PDFLib.PDFPage.prototype.drawText=function(...args){if(window.probe)probe.draws++;return draw.apply(this,args)};
    window.open=()=>{if(window.probe)probe.popups++;return {document:{write(){},close(){}},location:{replace(){}},close(){}}};
    const revoke=URL.revokeObjectURL.bind(URL);
    window.revoked=[];
    URL.revokeObjectURL=value=>{revoked.push(value);return revoke(value)};
    window.setupPreview=id=>{
      openReport(id);
      // Dieselben Inhalte auch für Vergleichsversionen mit abweichender Datumsvorbelegung.
      if(['annual_assets','annual_noassets','closing'].includes(id)){
        Object.assign(state.reports[id].meta,{
          periodFrom:id==='closing'?'09.09.2023':'01.01.2025',periodTo:'14.02.2025'
        });
      }
      if(id==='free_document')state.reports[id].fields.free_text={source:'manual',value:Array.from({length:110},(_,i)=>
        '<p>Absatz '+(i+1)+' zum Jahresbericht. Die <strong>Unterlagen</strong> wurden am 12. Dezember geprüft. Rückmeldung und weitere Abstimmung mit der zuständigen Stelle.</p>').join('')};
      openExportDialog();selectExportMode('print');
    };
    window.measure=async()=>{
      window.probe={loads:0,popups:0,draws:0};
      const started=performance.now();
      await window.previewStandardExportV15765();
      const p=window.probe;window.probe=null;
      if(!p.blob)throw Error('Keine fertige Vorschau für '+currentReport);
      const startView=performance.now();
      if(document.querySelector('dialog.pdf-preview')){
        while(!document.querySelector('.preview-pages canvas')){
          if(performance.now()-startView>10000)throw Error('Keine erste Seite');
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
      }
      const view=Math.round(performance.now()-startView);
      const doc=await pdfjsLib.getDocument({data:new Uint8Array(await p.blob.arrayBuffer()),verbosity:0}).promise;
      const result={build:Math.round(p.ready-started),view:p.popups?null:view,pages:doc.numPages,size:p.blob.size,loads:p.loads,popups:p.popups,draws:p.draws};
      if(currentReport==='free_document'){
        const last=await doc.getPage(doc.numPages);
        result.complete=(await last.getTextContent()).items.map(i=>i.str).join(' ').includes('110');
      }
      await doc.destroy();return result;
    };
  });
  for(const id of process.env.QA_PREVIEW_UI_ONLY?[]:['annual_assets','annual_noassets','closing','free_document']){
    await page.evaluate(id=>setupPreview(id),id);
    await page.waitForTimeout(330);
    for(let i=0;i<Number(process.env.QA_PREVIEW_RUNS||3);i++){
      const data=await page.evaluate(()=>measure());
      console.log(id,JSON.stringify(data));
      assert.ok(data.pages>0&&data.size>1000);
      if(id==='free_document')assert.equal(data.complete,true);
      if(!baseline){
        assert.equal(data.popups,0);
        if(id==='free_document'){assert.equal(data.loads,0);assert.ok(data.draws<1500)}
        else assert.equal(data.loads,1);
        await page.locator('dialog.pdf-preview [data-preview-close]').click({timeout:4000});
        await page.locator('dialog.pdf-preview').waitFor({state:'detached',timeout:4000});
      }
    }
    await page.evaluate(()=>closeModal());
  }
  if(!baseline){
    const dialog=page.locator('dialog.pdf-preview');
    const preview=page.locator('#modalBody').getByRole('button',{name:'PDF-Vorschau',exact:true});
    async function checkDialog(label){
      await preview.click({timeout:5000});
      await dialog.locator('a[href^="blob:"]').waitFor({timeout:10000}).catch(async e=>{
        throw Error(label+' '+(await dialog.allTextContents()).join(' ')+': '+e.message);
      });
      const link=await dialog.locator('a').getAttribute('href');
      const first=dialog.locator('figure[data-index="1"] canvas');
      await first.waitFor({timeout:10000});
      assert.ok(await first.evaluate(el=>{
        const pixels=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
        let dark=0;
        for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]&&pixels[i]<155&&++dark>300)return true;
        return false;
      }),'Die erste Seite enthält sichtbaren Text');
      if(process.env.QA_PREVIEW_SHOT){
        await page.waitForTimeout(600);
        await page.screenshot({path:path.join(process.env.QA_PREVIEW_SHOT,browserName+'-'+label+'.png')});
      }
      const pages=await page.evaluate(async link=>{
        const bytes=await (await fetch(link)).arrayBuffer();
        const doc=await pdfjsLib.getDocument({data:new Uint8Array(bytes),verbosity:0}).promise;
        const pages=doc.numPages;await doc.destroy();return pages;
      },link);
      assert.ok(pages>0);
      if(pages>3){
        const scroll=dialog.locator('.preview-pages');
        await scroll.evaluate(el=>el.scrollTop=el.scrollHeight);
        await dialog.locator('figure[data-index="'+pages+'"] canvas').waitFor({timeout:5000});
        await first.waitFor({state:'detached',timeout:5000});
        await scroll.evaluate(el=>el.scrollTop=0);
        await first.waitFor({timeout:5000});
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached',timeout:3000});
      assert.equal(await page.locator('#modal:not(.hidden)').count(),1);
      assert.equal(await page.evaluate(link=>revoked.filter(v=>v===link).length,link),1);
      console.log('PASS',label,pages);
      return pages;
    }
    await page.evaluate(()=>{
      getDocumentOptions('free_document');
      state.ui.documentOptions.free_document={signatureId:'none',ownSignature:false};
      setupPreview('free_document');
      document.getElementById('loginGateOverlay')?.classList.add('hidden');
      state.ui.documentAttachmentExportStyles||={};
      state.ui.documentAttachmentExportStyles.free_document='separate';
      window.attachmentsRead=0;
      window.originalMaterialize=window.__docAttMaterializeAll;
      window.__docAttMaterializeAll=async()=>{
        attachmentsRead++;
        const doc=await PDFLib.PDFDocument.create();doc.addPage().drawText('Anlage');
        return [{kind:'pdf',name:'Anlage.pdf',bytes:await doc.save()}];
      };
    });
    const single=await checkDialog('Druckansicht ohne separate Anlage');
    assert.equal(await page.evaluate(()=>attachmentsRead),0);
    await page.evaluate(()=>state.ui.documentAttachmentExportStyles.free_document='combined');
    assert.equal(await checkDialog('Druckansicht mit einer Anlage'),single+1);
    assert.equal(await page.evaluate(()=>attachmentsRead),1);
    await page.evaluate(()=>{window.__docAttMaterializeAll=originalMaterialize;selectExportMode('letterhead')});
    await checkDialog('Briefkopf');
    await page.evaluate(()=>{
      selectExportMode('combined');
      window.beforePreview=JSON.stringify(state.ui.phase3);
      window.previousOptions=JSON.stringify(state.ui.exportOptions.free_document);
      window.__unifiedExportRecipientMode||={};
      window.__unifiedExportRecipientMode.free_document='addressbook';
      Object.assign(window.__bulkExportState,{keys:new Set(['a','b']),strategy:'common'});
    });
    await checkDialog('Anschreiben und Formular');
    assert.equal(await page.evaluate(()=>JSON.stringify(state.ui.phase3)===beforePreview),true);
    assert.equal(await page.evaluate(()=>JSON.stringify(state.ui.exportOptions.free_document)===previousOptions),true);
    for(const cancel of [true,false]){
      const res=await page.evaluate(async cancel=>{
        selectExportMode('print');
        const real=phase3ComponentBytes,originalCase=window.__activeServerCaseId;
        let calls=0,done;
        phase3ComponentBytes=()=>new Promise(resolve=>{calls++;done=resolve});
        window.probe={popups:0};
        const first=previewStandardExportV15765(),second=previewStandardExportV15765();
        if(cancel)document.querySelector('[data-preview-close]').click();
        else window.__activeServerCaseId='changed';
        done(new Uint8Array([0]));await Promise.all([first,second]);
        const result=[calls,!!probe.blob,!!document.querySelector('dialog.pdf-preview'),
          state.ui.exportOptions.free_document?.manualRecipient?.institution==='Mehrere Empfänger'];
        phase3ComponentBytes=real;window.__activeServerCaseId=originalCase;window.probe=null;
        return result;
      },cancel);
      assert.deepEqual(res,[1,false,false,false]);
    }
    console.log('PASS Doppelklick, Abbruch, Fallwechsel');
    await page.evaluate(()=>{
      closeModal();openReport('accounting');
      accReport().accounts=[{id:'one',name:'Konto',openingBalance:50,transactions:[{id:'t',amount:3,bookingDate:'2025-01-02',purpose:'Eingang'}]}];
      accOpenExportDialog();accuMode('lists');accuLetter(false);
    });
    await checkDialog('Rechnungslegung');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
