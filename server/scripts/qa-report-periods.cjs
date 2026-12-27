'use strict';
// Die Einzeldatei wird ohne Serverkontakt geladen. Alle Fall- und Versanddaten sind synthetisch.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage({locale:'de-DE',timezoneId:'Europe/Berlin'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/.*/,r=>r.request().url()==='http://periode.invalid/'?r.fulfill({
      contentType:'text/html',body:fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'))
    }):r.abort());
    await page.routeWebSocket('**/*',ws=>ws.close());
    await page.goto('http://periode.invalid/',{waitUntil:'domcontentloaded',timeout:90000});
    const result=await page.evaluate(async()=>{
      window.__appMode='local';window.__currentUser={id:1,isAdmin:true};
      state.caseData.person={firstName:'Marie',lastName:'Muster'};state.ui.caseLoaded=true;
      Object.assign(state.caseData.care,{startDate:'05.02.2020',takeoverDate:'09.09.2023',endDate:'14.02.2025',reportPeriod:'01.01. – 31.12.'});
      const picker=key=>document.querySelector('#caseReview [data-casepath="care.'+key+'"]');
      const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))};
      ensureState();renderCaseReview();
      const p=picker('accountingPeriod').parentElement;
      p.querySelector('[data-period-part="from"]').value='01.07.';
      p.querySelector('[data-period-part="to"]').value='30.06.';
      p.querySelector('button[onclick*="PeriodApply"]').click();
      const out={court:state.caseData.care.accountingPeriod};
      enterWorkspace();
      const val=key=>document.querySelector('[data-meta="'+key+'"]');
      function dates(){return [val('periodFrom').value,val('periodTo').value]}
      for(const id of ['initial','annual_assets','annual_noassets','closing','accounting','discharge','self_management','remuneration','remuneration_pdf','asset_inventory','care_extension']){
        openReport(id);
        out[id]=dates();
      }
      openReport('annual_assets');
      document.querySelector('[data-period-tools] button').click();
      out.previous=dates();
      openReport('annual_assets');
      out.persisted=dates();
      Array.from(document.querySelectorAll('[data-period-tools] button')).find(e=>e.textContent==='Folgejahr').click();
      out.next=dates();
      set(val('periodFrom'),'04.01.2025');
      document.querySelector('[data-period-tools] button[onclick*="apply(0)"]').click();
      out.current=dates();
      openReport('discharge');
      const field=document.querySelector('[data-field="dis_period_from"]');
      set(field,'2023-10-12');
      out.dischargeFields=[val('periodFrom').value,state.reports.discharge.fields.pdf_0008.value];
      openReport('accounting');
      set(val('periodFrom'),'11.01.2025');
      out.header=[state.accounting.periodFrom,document.querySelector('.acc-period-grid input')?.value];
      accSetPeriod('periodTo','2025-02-13');
      out.step1=[state.accounting.periodTo,val('periodTo').value];
      set(val('periodTo'),'');accSave();openReport('accounting');
      out.cleared=[state.accounting.periodTo,val('periodTo').value];
      set(val('periodTo'),'31.02.2025');accSave();
      out.invalid=state.accounting.periodTo;
      const snapshot={status:'sent',sentAt:'2025-01-03T11:00:00Z',confirmedChannels:['post'],reportId:'annual_noassets',
        documentJsonSnapshot:{reportId:'annual_noassets',document:{meta:{periodFrom:'01.01.2024',periodTo:'31.12.2024'}}}};
      state.ui.exportHistory=[snapshot];
      openReport('closing');out.follow=dates();
      out.prompt=!!createPrompt();
      const patches=[];
      window.fetch=async (url,opt={})=>{
        if(opt.method==='PATCH'&&String(url).endsWith('/reports/closing'))patches.push(...JSON.parse(opt.body).patches);
        return new Response('{"ok":true}',{headers:{'Content-Type':'application/json'}});
      };
      window.__appMode='online';window.__activeServerCaseId='fiktiv';
      window.__onlineRealtime.joinCase('fiktiv');
      set(val('periodFrom'),'07.01.2025');
      await window.__onlineRealtime.flush();
      out.synced=Object.fromEntries(patches.filter(p=>p.path.startsWith('meta.')).map(p=>[p.path,p.value]));
      window.__onlineRealtime.leaveCase();
      return out;
    });
    assert.equal(result.court,'01.07. - 30.06.');
    for(const id of ['initial','closing','discharge'])assert.deepEqual(result[id],['09.09.2023','14.02.2025'],id);
    for(const id of ['annual_assets','annual_noassets','remuneration','remuneration_pdf','asset_inventory','care_extension','current','follow'])assert.deepEqual(result[id],['01.01.2025','14.02.2025'],id);
    for(const id of ['accounting','self_management'])assert.deepEqual(result[id],['01.07.2024','14.02.2025'],id);
    assert.deepEqual(result.previous,['01.01.2024','31.12.2024']);
    assert.deepEqual(result.persisted,result.previous);
    assert.deepEqual(result.next,result.annual_assets);
    assert.deepEqual(result.dischargeFields,['12.10.2023','12.10.2023']);
    assert.deepEqual(result.header,['2025-01-11','2025-01-11']);
    assert.deepEqual(result.step1,['2025-02-13','13.02.2025']);
    assert.deepEqual(result.cleared,['','']);
    assert.equal(result.invalid,'');
    assert.equal(result.prompt,true);
    assert.deepEqual(result.synced,{'meta.periodFrom':'07.01.2025','meta.periodTo':'14.02.2025','meta.periodSource':{mode:'manual'}});
    assert.deepEqual(errors,[]);
    console.log('Berichtszeiträume im Browser ✓ Stammdaten, 11 Dokumente, Vorjahr, PDF-Felder, Rechnungslegung, Versandhistorie und Online-PATCH');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
