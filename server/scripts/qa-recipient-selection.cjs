'use strict';
// Echte Dokumentdialoge mit einem frischen, isolierten Fall je Szenario.
// Alle Adressen sind erfunden. Der Browser erhält ausschließlich die lokale HTML-Datei.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const app = fs.readFileSync(path.resolve(__dirname, '../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'));
const origin = 'http://empfaenger.invalid/';
const titles = {A:'Praxis Adler', B:'Kanzlei Birke', C:'Büro Cooper', D:"Kanzlei O'Connor"};
const court = 'Amtsgericht Probefeld';

async function setup(page, report, preset) {
  page.setDefaultTimeout(7500);
  await page.route(/.*/, r => r.request().url() === origin
    ? r.fulfill({contentType:'text/html', body:app}) : r.abort());
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.goto(origin, {waitUntil:'domcontentloaded', timeout:90000});
  await page.addStyleTag({content:'#modeIntroOverlay,.toast-stack,#mobileOnlineToast{display:none!important}'});
  await page.evaluate(({report, preset, titles, court}) => {
    window.__appMode='local';
    window.__currentUser={id:1,isAdmin:true};
    state.caseData.person={firstName:'Eva',lastName:'Muster'};
    state.ui.caseLoaded=true;
    state.caseData.care.courtName=court;
    ensureState();
    enterWorkspace();
    openReport(report);
    if(currentReport!==report)throw Error('Dokument lässt sich nicht öffnen');
    const data=state.caseData.contacts=Object.entries(titles).map(([id,institution])=>({
      id, institution, status:'Aktiv', street:'Testweg '+id, postal:'01234',city:'Musterstadt',
      fileNumber:'VORGANG-'+id, email:id+'@example.invalid',fax:'Fax-'+id,
      people:[{id:'p1',name:'Person '+id,email:'person'+id+'@example.invalid',fax:'Personenfax-'+id}]
    }));
    state.ui.documentOptions[report]={...getDocumentOptions(report),ownSignature:false,signatureId:'none'};
    const [a]=data;
    const saved=state.ui.exportOptions[report]={recipientType:'export'};
    if(preset==='standard')a._standardRecipients={document:'p1'};
    if(preset==='court')saved.recipientType='court';
    if(preset==='old')Object.assign(saved,{
      recipientContactKey:phase5ContactKey(a),recipientEmail:a.email,recipientFax:a.fax,
      recipientPersonId:'p1',_effectiveContact:a,_resolvedRecipientType:'contact'
    });
  }, {report,preset,titles,court});
}

function controls(page) {
  const body=page.locator('#modalBody');
  const box=id=>body.locator('.bulk-recipient-item').filter({hasText:titles[id]}).getByRole('checkbox');
  const open=async()=>{
    await page.locator('button[onclick="openExportDialog()"]:visible').click();
    await page.waitForFunction(()=>document.querySelector('#modalBody .bulk-recipient-item')
      && !document.getElementById('modal').classList.contains('v15726-export-opening'));
    await box('A').waitFor();
  };
  const close=()=>page.locator('#modal').getByRole('button',{name:'Schließen',exact:true}).click();
  const toggle=async(id,on=true)=>{
    await box(id).setChecked(on);
    assert.equal(await box(id).isChecked(),on);
  };
  const mode=name=>body.locator('.unified-recipient-choice label').filter({hasText:name}).getByRole('radio').check();
  const person=async()=>{
    await page.evaluate(()=>showImportedAddressbook());
    await page.locator('.am-row-open').filter({hasText:titles.A}).click();
    await page.locator('#amPerson').selectOption('p1');
    await page.getByRole('button',{name:'Für aktuelles Dokument verwenden',exact:true}).click();
    await page.locator('#modal').waitFor({state:'hidden'});
  };
  const snapshot=(preview=false)=>page.evaluate(preview=>{
    const temporary=preview?window.bulkPreviewApply():null;
    try {
      const summary=document.querySelector('#modalBody .export-summary')?.innerText||'';
      const eo=getExportOptions(currentReport);
      const node=document.createElement('div');
      node.innerHTML=exportRecipientHTML(eo);
      return {
        summary:summary.split('\n').find(line=>line.includes('Empfänger:'))||'',
        label:resolveExportRecipientLabel(eo),lines:phase3RecipientLines(eo),html:node.textContent,
        email:eo.recipientEmail||'',fax:eo.recipientFax||'',subject:eo.subject||'',
        reference:eo.recipientReference,field:state.reports[currentReport]?.fields?.letter_reference?.value,
        effective:eo._effectiveContact?.institution||''
      };
    } finally {if(temporary)window.bulkPreviewRestore(temporary)}
  },preview);
  return {open,close,toggle,mode,person,snapshot,body,page};
}

function checkRecipient(info,id,{person=false,preview=false}={}) {
  const views=[info.label,info.lines.join(' '),info.html];
  if(!preview)views.push(info.summary);
  for(const view of views) {
    assert.ok(view.includes(titles[id]),'Erwartet '+titles[id]+', erhalten '+view);
    for(const [key,name] of Object.entries(titles))if(key!==id)assert.ok(!view.includes(name),view);
  }
  assert.ok(info.lines.includes('Testweg '+id));
  assert.equal(info.email,(person?'person':'')+id+'@example.invalid');
  assert.equal(info.fax,(person?'Personenfax-':'Fax-')+id);
  assert.equal(info.effective,titles[id]);
  assert.deepEqual(info.lines.filter(s=>s.startsWith('Person ')),person?['Person '+id]:[]);
  for(const key of Object.keys(titles))if(key!==id)assert.ok(!info.subject.includes('VORGANG-'+key),info.subject);
}

function noContact(info) {
  for(const name of Object.values(titles))assert.ok(!JSON.stringify(info).includes(name),name);
  assert.equal(info.email,'');
  assert.equal(info.fax,'');
  assert.equal(info.effective,'');
  assert.doesNotMatch(info.subject,/VORGANG-[A-D]/);
}

const cases=[
  ['Freidokument erneut öffnen und wechseln','free_document','',async({open,close,toggle,snapshot})=>{
    await open();await toggle('A');checkRecipient(await snapshot(),'A');
    await close();await open();await toggle('A',false);await toggle('B');checkRecipient(await snapshot(),'B');
  }],
  ['Standardempfänger überstimmen und Auswahl leeren','free_document','standard',async({open,toggle,snapshot})=>{
    await open();await toggle('A',false);await toggle('B');checkRecipient(await snapshot(),'B');
    await toggle('B',false);const empty=await snapshot();noContact(empty);assert.deepEqual(empty.lines,[]);
  }],
  ['Ansprechpartner, Einzelvorschau und gemeinsame Vorschau','free_document','',async({person,open,toggle,snapshot,body})=>{
    await person();await open();checkRecipient(await snapshot(),'A',{person:true});
    await toggle('A',false);await toggle('B');await toggle('C');
    checkRecipient(await snapshot(true),'B',{preview:true});
    await body.locator('.bulk-strategy-option').filter({hasText:'Gemeinsame PDF'}).click();
    const shared=await snapshot(true);noContact(shared);assert.ok(shared.lines.includes('Mehrere Empfänger'));
  }],
  ['Gericht, leeres Adressfeld und zurück zum Adressbuch','free_document','',async({open,toggle,mode,snapshot})=>{
    await open();await toggle('B');await mode('Betreuungsgericht');
    const judicial=await snapshot();noContact(judicial);
    for(const v of [judicial.summary,judicial.label,judicial.lines.join(' '),judicial.html])assert.ok(v.includes(court),v);
    await mode('Kein Empfänger');
    const blank=await snapshot();noContact(blank);assert.deepEqual(blank.lines,[]);
    assert.ok(!JSON.stringify(blank).includes(court));assert.match(blank.summary,/Kein Empfänger/i);
    await mode('Adressbuch');await toggle('B',false);await toggle('C');checkRecipient(await snapshot(),'C');
  }],
  ['Altwert und automatische Referenz der Betreuungsanzeige','letter_care_notice','old',async({open,toggle,snapshot})=>{
    await open();await toggle('A',false);await toggle('B');const choice=await snapshot();
    checkRecipient(choice,'B');assert.equal(choice.reference,'VORGANG-B');assert.equal(choice.field,'VORGANG-B');
  }],
  ['Jahresbericht mit Apostroph im Kontaktschlüssel','annual_assets','court',async({open,toggle,snapshot})=>{
    await open();await toggle('D');checkRecipient(await snapshot(),'D');
  }],
  ['Brief an Bank und archivierte Vorlage behalten ihre eigenen Empfänger','letter_bank_registration','',async({page,open,toggle})=>{
    await page.evaluate(()=>{
      state.reports[currentReport].fields.letter_recipient_institution={source:'manual',value:'Vorherige Bank'};
    });
    await open();await toggle('B');
    const result=await page.evaluate(async()=>{
      const reportId=currentReport, doc=state.reports[reportId], data=structuredClone(doc);
      data.fields.letter_recipient_institution.value='Archivbank';
      const original=PDFLib.PDFPage.prototype.drawText;
      let texts=[];
      PDFLib.PDFPage.prototype.drawText=function(text,options){
        texts.push(String(text));
        return original.call(this,text,options);
      };
      try{
        const cfg=phase3Config();
        await phase3ComponentBytes({type:'current',reportId,formStyle:'letterhead'},cfg);
        const current=texts;
        texts=[];
        await phase3ComponentBytes({type:'archive',reportId,data,formStyle:'letterhead'},cfg);
        return {current,archive:texts,saved:doc.fields.letter_recipient_institution.value};
      }finally{PDFLib.PDFPage.prototype.drawText=original}
    });
    assert.ok(result.current.includes(titles.B)&&result.current.includes('Testweg B'));
    assert.ok(!result.current.includes('Vorherige Bank')&&!result.current.includes('Archivbank'));
    assert.ok(result.archive.includes('Archivbank')&&!result.archive.includes(titles.B));
    assert.equal(result.saved,'Vorherige Bank');
  }],
  ['Fallwechsel verwirft Empfänger, Person und Einmaladresse','free_document','',async({page,open,toggle,person,mode})=>{
    await person();await open();await toggle('B');await page.getByRole('radio',{name:'Adresse eingeben'}).check();
    await page.locator('[data-address-field=institution]').fill('Einmaladresse');
    const changed=await page.evaluate(()=>{
      window.__activeServerCaseId='anderer-fall';
      const eo=getExportOptions(currentReport);
      return {key:eo.recipientContactKey,mail:eo.recipientEmail,person:eo.recipientPersonId,lines:phase3RecipientLines(eo),
        count:window.__bulkExportState.keys.size,manual:window.__exportRecipients.manual()};
    });
    assert.deepEqual(changed,{key:'',mail:'',person:'',lines:[],count:0,manual:{}});
  }],
  ['Beendete Adresse fällt nicht auf Standardkontakt zurück','free_document','standard',async({page,open,toggle,snapshot})=>{
    await open();await toggle('B');
    await page.evaluate(()=>{state.caseData.contacts.find(c=>c.id==='B').status='Beendet'});
    const refused=await page.evaluate(async()=>{
      await window.runSelectedExport();
      return !document.getElementById('modal').classList.contains('hidden')&&phase4History().length===0;
    });
    assert.ok(refused);
    const empty=await snapshot();noContact(empty);assert.deepEqual(empty.lines,[]);
  }],
  ['Eine temporäre Auswahl gilt nur für das aktuelle Dokument','free_document','',async({page,open,toggle})=>{
    const others=()=>page.evaluate(()=>['annual_assets','closing','letter_care_notice'].map(id=>{
      const eo=getExportOptions(id);
      return [id,eo.recipientContactKey,eo.recipientEmail,eo.recipientFax,eo._effectiveContact?.institution,
        eo.subject,eo.recipientReference,state.reports[id]?.fields?.letter_reference?.value];
    }));
    const before=await others();await open();await toggle('A');
    assert.deepEqual(await others(),before);
  }]
];

(async()=>{
  const engine=process.argv[2]||'chromium';
  const browser=await ({chromium,webkit})[engine].launch({headless:true});
  try {
    for(const [name,report,preset,run] of cases){
      const page=await browser.newPage({locale:'de-DE',timezoneId:'Europe/Berlin'});
      const errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      try{
        await setup(page,report,preset);
        await run(controls(page));
        assert.deepEqual(errors,[]);
        console.log('PASS',engine,name);
      }catch(err){
        process.exitCode=1;
        console.error('FAIL',engine,name,err.message,errors);
      }finally{await page.close()}
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
