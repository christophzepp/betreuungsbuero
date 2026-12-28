'use strict';
// Echte Vorschau und Downloads aus dem lokalen Editor, ausschließlich künstliche Fall- und Kontaktdaten.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=process.env.QA_PREVIEW_HTML||path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const browserName=process.env.QA_BROWSER||'chromium';
const url='http://recipient-qa.invalid/';
const contacts=['Alpha','Beta','Gamma'].map((name,i)=>({
 id:'qa-'+name,key:'qa-key-'+name,status:'Aktiv',role:'Bank',institution:'Institut '+name,
 street:'Weg '+name,house:String(11+i),postal:String(12340+i),city:'Teststadt '+name,
 email:name.toLowerCase()+'@example.invalid',fax:'555000'+i,fileNumber:'AZ'+(701+i)
}));
contacts[0]._standardRecipients={document:''};

async function editor(browser){
 const page=await browser.newPage({locale:'de-DE',timezoneId:'Europe/Berlin',serviceWorkers:'block',viewport:{width:1500,height:1000}});
 page.setDefaultTimeout(15000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.routeWebSocket('**/*',ws=>ws.close());
 await page.route('**/*',route=>{
  const u=route.request().url();
  if(u===url)return route.fulfill({contentType:'text/html',path:app});
  if(u.startsWith(url)&&/^(ocr-assets\/)?pdf(\.worker)?\.min\.js$/.test(u.slice(url.length)))
   return route.fulfill({contentType:'application/javascript',path:path.join(__dirname,'../assets/ocr',path.basename(u))});
  if(u.startsWith('blob:'))return route.continue();
  return route.abort();
 });
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
 await page.addScriptTag({url:url+'pdf.min.js'});
 await page.addStyleTag({content:'#modeIntroOverlay{display:none!important}'});
 await page.evaluate(rows=>{
  window.__appMode='local';window.__currentUser={id:1,isAdmin:true};
  pdfjsLib.GlobalWorkerOptions.workerSrc='/pdf.worker.min.js';
  state.ui.caseLoaded=true;
  state.caseData.person={firstName:'Marie',lastName:'Muster'};
  state.caseData.contacts=rows;
  Object.assign(state.caseData.care,{courtName:'Testgericht',courtStreet:'Gerichtsweg 10',courtPostal:'55555',courtCity:'Testort',startDate:'05.02.2020'});
  ensureState();enterWorkspace();
  document.getElementById('loginGateOverlay')?.classList.add('hidden');
  window.qaReadPdf=async bytes=>{
   const pdf=await pdfjsLib.getDocument({data:bytes,verbosity:0}).promise;
   try{
    const first=await pdf.getPage(1),content=await first.getTextContent();
    return content.items.map(i=>i.str).join(' ').replace(/\s+/g,' ').trim();
   }finally{await pdf.destroy()}
  };
 },contacts);
 return {page,errors};
}

async function setup(page,id,bulk){
 await page.evaluate(({id,bulk})=>{
  closeModal();openReport(id);
  const a=state.caseData.contacts[0];
  const field=value=>({value,source:'manual',reviewed:true});
  const fields=state.reports[id].fields;
  const text=field(bulk?'<p>Abgleich der Serienbriefe.</p>':'<p>Abgleich der Empfaengerauswahl.</p>');
  if(id==='free_document'){
   fields.free_text=text;
   fields.free_reference=field('Testanschreiben');
  }else{
   fields.letter_body=text;
   if(id==='letter_bank_registration'){
    fields.letter_recipient_institution={value:'Vorbelegung',source:'master'};
    fields.letter_recipient_street={value:'Altweg 99',source:'master'};
   }
  }
  state.ui.documentOptions[id]={...getDocumentOptions(id),ownSignature:false,signatureId:'none'};
  state.ui.exportOptions[id]={recipientType:'export',recipientContactKey:'',defaultMode:'letterhead',subject:'Pruefversand'};
  if(bulk)phase5ChooseExportRecipient(a.key);
  openExportDialog();selectExportMode('letterhead');
 },{id,bulk});
 await page.locator('#modal:not(.v15726-export-opening) #bulkRecipientList').first().waitFor();
}
async function choose(page,selected){
 const rows=page.locator('#modalBody .bulk-recipient-item:visible');
 for(const c of contacts){
  await rows.filter({hasText:c.institution}).locator('input[type=checkbox]').setChecked(selected.includes(c));
 }
}
async function preview(page){
 const dialog=page.locator('dialog.pdf-preview');
 await page.locator('#modalBody').getByRole('button',{name:'PDF-Vorschau',exact:true}).click();
 const link=dialog.locator('a[href^="blob:"]');
 await link.waitFor();
 const text=await link.evaluate(async a=>qaReadPdf(new Uint8Array(await (await fetch(a.href)).arrayBuffer())));
 await dialog.locator('[data-preview-close]').click();
 await dialog.waitFor({state:'detached'});
 return text;
}
async function download(page){
 const before=await page.evaluate(()=>phase4History().map(h=>h.id));
 const [file]=await Promise.all([page.waitForEvent('download',{timeout:30000}),
  page.locator('#modalBody button[onclick="runSelectedExport()"]:visible').click()]);
 const name=file.suggestedFilename(),bytes=fs.readFileSync(await file.path()).toString('base64');
 const files=await page.evaluate(async({name,bytes})=>{
  const data=Uint8Array.from(atob(bytes),c=>c.charCodeAt(0));
  if(!/\.zip$/i.test(name))return [{name,text:await qaReadPdf(data)}];
  const zip=XLSX.open(data.buffer),files=[];
  for(const entry of Object.keys(zip.entries)){
   files.push({name:entry,text:await qaReadPdf(new Uint8Array(await zip.read(entry)))});
  }
  return files;
 },{name,bytes});
 // Der Download und die Historie müssen zum selben Vorgang gehören.
 await page.waitForFunction(ids=>phase4History().some(h=>!ids.includes(h.id)),before);
 const history=await page.evaluate(ids=>phase4History().filter(h=>!ids.includes(h.id)).map(h=>({
  name:h.recipient,email:h.recipientEmail,fax:h.recipientFax,subject:h.subject,options:h.documentJsonSnapshot?.exportOptions
 })),before);
 return {files,history};
}
function assertLetter(text,recipient,id){
 for(const c of contacts){
  for(const value of [c.institution,c.street,c.city])assert.equal(text.includes(value),c===recipient,'Empfänger '+recipient.institution+' – '+value);
  if(c!==recipient||id==='letter_care_notice')assert.equal(text.includes(c.fileNumber),c===recipient,'Zeichen '+c.fileNumber);
 }
 assert.doesNotMatch(text,/Vorbelegung|Altweg 99/);
}
async function check(page,id,bulk){
 const [,b,c]=contacts;
 await setup(page,id,bulk);
 await choose(page,[b]);
 const first=await preview(page);
 await choose(page,bulk?[b,c]:[c]);
 const second=await preview(page);
 const {files,history}=await download(page);
 const brief=t=>t.match(/Institut \w+|AZ\d+|Altweg|Vorbelegung/g);
 if(process.env.QA_RECIPIENT_DETAILS)console.log(id,bulk,JSON.stringify({first:brief(first),second:brief(second),files:files.map(f=>[f.name,brief(f.text)]),history}));
 assertLetter(first,b,id);
 assertLetter(second,bulk?b:c,id);
 const selected=bulk?[b,c]:[c];
 assert.equal(files.length,selected.length);
 assert.equal(history.length,selected.length);
 for(const contact of selected){
  const pdf=files.find(f=>f.name.includes(contact.institution)&&/\.pdf$/i.test(f.name));
  assert.ok(pdf,contact.institution+' PDF');
  assertLetter(pdf.text,contact,id);
  const snapshot=history.find(entry=>entry.email===contact.email)?.options;
  assert.equal(snapshot?.recipientContactKey,contact.key);
  assert.ok(snapshot.recipientLines.includes(contact.institution));
  assert.equal(snapshot.recipientEmail,contact.email);
  const entry=history.find(h=>h.name.includes(contact.institution));
  assert.ok(entry,'Historie '+contact.institution);
  assert.equal(entry.email,contact.email);
  assert.equal(entry.fax,contact.fax);
  assert.equal(entry.subject,'Pruefversand – Ihr Az.: '+contact.fileNumber);
 }
 console.log('PASS',browserName,id,bulk?'Zwei Einzelbriefe im ZIP':'Einzelwahl mit Wechsel');
}
async function checkModes(page){
 const [,b,c]=contacts;
 await setup(page,'letter_care_notice',true);
 await choose(page,[b,c]);
 const mode=name=>page.locator('#modalBody').getByRole('radio',{name}).click();
 await mode(/Betreuungsgericht/);
 const court=await preview(page);
 await mode(/Kein Empfänger/);
 const blank=await preview(page);
 await mode(/^Adressbuch$/);
 await choose(page,[b,c]);
 await page.locator('#modalBody input[name="bulkStrategy"][value="bcc"]').click();
 const shared=await preview(page);
 const {files,history}=await download(page);
 assert.equal(files.length,1);
 assert.equal(history.length,1);
 for(const text of [court,blank,shared,files[0].text])assert.doesNotMatch(text,/Institut |AZ70[123]/);
 assert.match(court,/Gerichtsweg 10/);
 assert.doesNotMatch(blank,/Gerichtsweg 10|Mehrere Empfänger/);
 for(const text of [shared,files[0].text]){
  assert.match(text,/Mehrere Empfänger/);
  assert.doesNotMatch(text,/Gerichtsweg 10/);
 }
 assert.equal(history[0].email,[b.email,c.email].join(', '));
 assert.equal(history[0].fax,[b.fax,c.fax].join(', '));
 assert.equal(history[0].subject,'Pruefversand');
 console.log('PASS',browserName,'Gericht, leeres Adressfeld und gemeinsame PDF');
}
async function checkManual(page){
 await setup(page,'free_document',false);
 await choose(page,[contacts[1]]);
 const body=page.locator('#modalBody');
 await body.getByRole('radio',{name:'Adresse eingeben'}).click();
 const data={institution:'Neue Anschrift',person:'Erika Muster',street:'Querweg 57',postal:'12345',city:'Musterstadt',email:'erika@example.invalid',fax:'44466'};
 for(const [key,value] of Object.entries(data))await body.locator('[data-address-field='+key+']').fill(value);
 const first=await preview(page);
 await body.getByRole('radio',{name:'Adressbuch',exact:true}).click();
 assertLetter(await preview(page),contacts[1],'free_document');
 await body.getByRole('radio',{name:'Adresse eingeben'}).click();
 const {files,history}=await download(page);
 assert.equal(files.length,1);
 for(const text of [first,files[0].text]){
  for(const field of ['institution','person','street','postal','city'])assert.ok(text.includes(data[field]),field);
  assert.doesNotMatch(text,/Institut |AZ70[123]/);
 }
 assert.equal(history[0].email,data.email);
 assert.equal(history[0].fax,data.fax);
 assert.equal(history[0].options.recipientContactKey,'');
 assert.equal(history[0].options.manualRecipient.person,data.person);
 assert.equal(await page.evaluate(()=>state.caseData.contacts.length),contacts.length);
 await page.evaluate(()=>{closeModal();openExportDialog()});
 await page.locator('#modal:not(.v15726-export-opening) #bulkRecipientList').first().waitFor();
 assert.equal(await page.locator('#bulkRecipientList input:checked').count(),0);
 assert.equal(await page.locator('[data-address-field=institution]').inputValue(),'');
 await page.locator('#bulkRecipientList .bulk-recipient-item').filter({hasText:contacts[0].institution}).getByRole('checkbox').check();
 const next=await download(page);
 assert.equal(next.files.length,1);
 assertLetter(next.files[0].text,contacts[0],'free_document');
 assert.equal(next.history[0].email,contacts[0].email);
 assert.doesNotMatch(next.files[0].text,/Neue Anschrift|Erika Muster/);
 console.log('PASS',browserName,'Einmaladresse, Wechsel und Versandhistorie');
}
async function checkPackage(page){
 const id='annual_assets', [,b,c]=contacts;
 await setup(page,id,false);
 await page.evaluate(()=>{
  const subject='Paketbetreff – Ihr Az.: AZ701';
  state.ui.phase3[currentReport]={subject,body:'Ein Anschreiben',letterSignatureId:'none',formSignature:'none'};
  closeModal();openExportDialog();selectExportMode('combined');
 });
 await choose(page,[b]);
 const field=page.locator('#phase3Subject');
 assert.equal(await field.inputValue(),'Paketbetreff – Ihr Az.: '+b.fileNumber);
 const check=(text,contact)=>{
  assertLetter(text,contact,id);
  assert.ok(text.includes('Paketbetreff')&&text.includes(contact.fileNumber),text.slice(0,320));
 };
 check(await preview(page),b);
 await choose(page,[b,c]);
 const {files,history}=await download(page);
 assert.equal(files.length,2);
 for(const contact of [b,c]){
  check(files.find(f=>f.name.includes(contact.institution)).text,contact);
  assert.equal(history.find(h=>h.email===contact.email).subject,'Paketbetreff – Ihr Az.: '+contact.fileNumber);
 }
 assert.equal(await page.evaluate(()=>state.ui.phase3[currentReport].subject),'Paketbetreff');
 console.log('PASS',browserName,'Paket mit Anschreiben, Erstvorschau und zwei Referenzen');
}
async function checkAttachment(page){
 await setup(page,'letter_bank_registration',false);
 await page.evaluate(async()=>{
  state.reports[currentReport].fields.letter_body.value='<p>Ein Schreiben mit Anlage.</p>';
  const doc=await PDFLib.PDFDocument.create();
  doc.addPage().drawText('Anlage');
  await window.addDocumentAttachments({files:[new File([await doc.save()],'Probe.pdf',{type:'application/pdf'})]});
 });
 await choose(page,[contacts[1]]);
 assertLetter(await preview(page),contacts[1],'letter_bank_registration');
 await choose(page,[contacts[2]]);
 const {files,history}=await download(page);
 assert.equal(files.length,1);
 assertLetter(files[0].text,contacts[2],'letter_bank_registration');
 assert.equal(history[0].email,contacts[2].email);
 assert.equal(history[0].options.recipientContactKey,contacts[2].key);
 console.log('PASS',browserName,'Schreiben mit PDF-Anlage und Wechsel nach der Vorschau');
}
(async()=>{
 const browser=await require('playwright')[browserName].launch({headless:true});
 try{
  const {page,errors}=await editor(browser);
  const failures=[];
  for(const id of ['free_document','letter_bank_registration','letter_care_notice']){
   for(const bulk of [false,true]){
    try{await check(page,id,bulk)}
    catch(e){failures.push(id+' '+(bulk?'ZIP':'PDF')+' '+e.message);console.error(failures.at(-1).slice(0,420));await page.keyboard.press('Escape')}
   }
  }
  for(const test of [checkModes,checkManual,checkPackage,checkAttachment]){
   try{await test(page)}
   catch(error){failures.push(test.name+' '+error.message);console.error(failures.at(-1).slice(0,430),error.stack?.split('\n').filter(l=>l.includes('qa-recipient-pdf')).slice(0,2));await page.keyboard.press('Escape')}
  }
  assert.deepEqual(errors,[]);
  assert.equal(failures.length,0);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
