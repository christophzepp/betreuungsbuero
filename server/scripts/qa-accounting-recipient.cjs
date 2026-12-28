'use strict';
// Ausschließlich erfundene Daten. PDF.js liest die ausgelieferten PDF-Bytes
// aus der Vorschau, dem Einzeldownload und jedem ZIP-Eintrag zurück.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const browserName = process.env.QA_BROWSER || 'chromium';
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const app = process.env.QA_PREVIEW_HTML || path.join(__dirname, '../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const url = 'http://rechnungslegung.invalid/';

async function setup(page) {
  page.setDefaultTimeout(15000);
  await page.route('**/*', route => {
    const u = route.request().url();
    if (u === url) return route.fulfill({ contentType:'text/html', body:fs.readFileSync(app) });
    if (u === url+'pdf.min.js' || u === url+'pdf.worker.min.js') {
      return route.fulfill({ contentType:'application/javascript', path:path.join(__dirname,'../assets/ocr',path.basename(u)) });
    }
    if (u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.goto(url, { waitUntil:'domcontentloaded', timeout:90000 });
  await page.addScriptTag({ url:url+'pdf.min.js' });
  await page.addStyleTag({ content:'#modeIntroOverlay,#loginGateOverlay,.toast-stack{display:none!important}' });
  await page.evaluate(() => {
    pdfjsLib.GlobalWorkerOptions.workerSrc='/pdf.worker.min.js';
    window.__appMode='local';
    window.__currentUser={id:1,isAdmin:true};
    Object.assign(state.caseData.person,{firstName:'Eva',lastName:'Muster'});
    Object.assign(state.caseData.care,{courtName:'Gericht Probe',courtPostbox:'34',courtCity:'Probeort',courtPostal:'01234'});
    state.ui.caseLoaded=true;
    ensureState();enterWorkspace();openReport('accounting');
    Object.assign(state.reports.accounting.meta,{periodFrom:'01.01.2025',periodTo:'31.12.2025'});
    accReport().accounts=[{id:'one',name:'Konto',openingBalance:50,transactions:[
      {id:'t',amount:3,bookingDate:'2025-01-02',purpose:'Eingang'}
    ]}];
    const contacts=state.caseData.contacts=['Altadresse','Birke',"O'Connor",'Institut','Institut'].map((institution,i)=>({
      institution,id:'id'+i,status:'Aktiv',street:'Weg '+i,postal:'02345',city:'Musterort',
      email:i<3?'post'+i+'@example.invalid':'',fax:'Fax'+i,people:[{id:'p',name:'Person '+i,email:'p'+i+'@example.invalid'}]
    }));
    contacts[1].preferredAddressId='zweite';
    contacts[1].addresses=[{id:'zweite',street:'Birkenweg',house:'7',houseLetter:'a',postal:'12345',city:'Birkenort'}];
    contacts[0].key='alt';
    state.ui.exportOptions.accounting={
      recipientType:'contact',recipientContactKey:'alt',recipientPersonId:'p',
      recipientEmail:'p0@example.invalid',recipientFax:'Fax0',_effectiveContact:contacts[0],
      _resolvedRecipientType:'contact',subject:'Altadresse',bcc:'alt@example.invalid'
    };
    window.readAddress=async bytes=>{
      const doc=await pdfjsLib.getDocument({data:new Uint8Array(bytes),verbosity:0}).promise;
      try{
        if(doc.numPages<2)throw Error('Anschreiben oder Buchungsliste fehlt');
        const text=await (await doc.getPage(1)).getTextContent();
        // Im Betreff ist der Name des Gerichts auch ohne Gerichtsanschrift korrekt.
        return text.items.filter(({transform:[,,,,x,y]})=>x>=79&&x<320&&y>615&&y<710)
          .map(item=>item.str.trim()).filter(Boolean).join(' ');
      }finally{await doc.destroy()}
    };
    window.accDownload=(bytes,name)=>{window.files=[{bytes,name}]};
    window.downloadZip=entries=>{window.files=entries};
    window.showPostExportDialog=(eo,d,result)=>{
      const h=phase4CreateHistory(eo,d,result);
      window.sent={recipient:h.recipient,email:h.recipientEmail,fax:h.recipientFax,bcc:eo.bcc,
        person:eo.recipientPersonId,key:eo.recipientContactKey,report:h.reportId,
        bound:result.bytes===window.files[0]?.bytes};
    };
    accOpenExportDialog();accuMode('lists');accuLetter(true);
  });
}

async function preview(page) {
  const dialog=page.locator('dialog.pdf-preview');
  await page.locator('#accstdPreviewBtn').click();
  const text=await dialog.locator('a[href^="blob:"]').evaluate(async a=>
    readAddress(await (await fetch(a.href)).arrayBuffer()));
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
  return text;
}

async function output(page) {
  await page.evaluate(()=>{window.files=[];window.sent=null});
  await page.locator('#modalBody .accu-footer button[onclick="accstdRun()"]').click();
  await page.waitForFunction(()=>window.sent);
  const result=await page.evaluate(async()=>({
    ...sent,addresses:await Promise.all(files.map(f=>readAddress(f.bytes)))
  }));
  assert.equal(result.report,'accounting');
  assert.equal(result.bound,result.addresses.length===1);
  assert.doesNotMatch(JSON.stringify(result),/Altadresse|Weg 0|Person 0|alt@example|Fax0/);
  await page.evaluate(()=>accOpenExportDialog());
  return result;
}

(async()=>{
  const browser=await playwright[browserName].launch({headless:true});
  try{
    const page=await browser.newPage({locale:'de-DE',serviceWorkers:'block'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await setup(page);
    const select=label=>page.locator('#accuContacts .accu-contact').filter({hasText:label}).locator('input').check();
    const mode=label=>page.locator('.accu-recipient-modes label').filter({hasText:label}).click();
    const birke='Birke Birkenweg 7a 12345 Birkenort',connor="O'Connor Weg 2 02345 Musterort";
    await select('Birke');
    assert.equal(await preview(page),birke);
    let out=await output(page);
    assert.deepEqual(out.addresses,[birke]);
    assert.match(out.recipient,/Birke/);
    assert.deepEqual([out.email,out.fax,out.person,out.bcc],['post1@example.invalid','Fax1','','']);
    await select("O'Connor");
    assert.equal(await preview(page),birke);
    out=await output(page);
    assert.deepEqual(out.addresses,[birke,connor]);
    assert.deepEqual([out.email,out.fax,out.key,out.bcc],['','','','']);
    await page.locator('.accu-bulk select').selectOption('combined');
    assert.equal(await preview(page),'');
    assert.deepEqual((await output(page)).addresses,['']);
    for (const [label,expected] of [['Kein Empfänger',''],['Betreuungsgericht','Gericht Probe Postfach 34 01234 Probeort']]) {
      await mode(label);
      assert.equal(await preview(page),expected);
      out=await output(page);
      assert.deepEqual(out.addresses,[expected]);
      assert.deepEqual([out.email,out.fax,out.key,out.bcc],['','','','']);
    }
    await mode('Adressbuch');
    await page.locator('.accu-contact-actions button').filter({hasText:'Auswahl leeren'}).click();
    await page.locator('#accuSearch').fill('Weg 4');
    await page.locator('.accu-contact-actions button').filter({hasText:'Treffer wählen'}).click();
    assert.deepEqual((await output(page)).addresses,['Institut Weg 4 02345 Musterort']);
    await page.evaluate(()=>{
      const contact=state.caseData.contacts[1];
      state.ui.exportOptions.accounting={
        recipientType:'contact',recipientContactKey:phase5ContactKey(contact),recipientPersonId:'p'
      };
      accuSelect('none');
    });
    await select('Birke');
    assert.match(await page.locator('#modalBody .export-summary').innerText(),/Person 1/);
    out=await output(page);
    assert.deepEqual(out.addresses,['Birke Person 1 Birkenweg 7a 12345 Birkenort']);
    assert.deepEqual([out.email,out.person],['p1@example.invalid','p']);
    await select("O'Connor");
    await page.evaluate(()=>{Sacc.bulkStrategy='bcc'});
    out=await output(page);
    assert.deepEqual(out.addresses,['']);
    assert.equal(out.bcc,'p1@example.invalid, post2@example.invalid');
    assert.equal(out.email,'');
    const changed=await page.evaluate(async()=>{
      window.files=[];window.sent=null;
      const generating=accstdRun();
      accuRecipient('court');
      await generating;
      return [files.length,sent];
    });
    assert.deepEqual(changed,[0,null],'Eine zwischenzeitlich geänderte Auswahl muss die Ausgabe stoppen');
    assert.deepEqual(errors,[]);
    console.log('PASS',browserName,'Rechnungslegung – Vorschau, PDF, ZIP, Versand, gemeinsame Ausgabe, Gericht, leeres Adressfeld und gleichnamige Einträge');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
