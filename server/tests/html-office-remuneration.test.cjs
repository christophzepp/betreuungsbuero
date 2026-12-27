'use strict';
// Vollständige lokale Anwendung. Chromium kann keine Anfragen nach außen schicken.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const app=path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const browserName=process.env.OFFICE_QA_BROWSER || 'chromium';

test('Stammdaten, Briefkopf und Bürologo in der Produktdatei',{timeout:150000},async t=>{
  let engine;
  try {
    engine=require('playwright')[browserName];
    assert.ok(fs.existsSync(engine.executablePath()));
  } catch(e) {
    if(process.env.OFFICE_QA_BROWSER) throw e;
    return t.skip('Playwright mit Browser fehlt.');
  }
  const browser=await engine.launch({headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({serviceWorkers:'block',locale:'de-DE'});
  const url='https://office-test.invalid/',errors=[];
  let logo=null;
  const changes=[];
  const failed=[];
  page.on('requestfailed',req=>failed.push([req.method(),new URL(req.url()).pathname,req.failure()?.errorText]));
  page.on('pageerror',err=>errors.push(err.stack||err.message));
  await page.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if(req.url()===url)return route.fulfill({contentType:'text/html',body:fs.readFileSync(app)});
    if(u.origin+'/'!==url)return route.abort();
    // Beim Wechsel in den Online-Modus kann die Fallübersicht parallel zum Büroformular
    // ihre Anlagen laden. Der synthetische Bestand enthält keine Termine oder Aufgaben.
    if(req.method()==='GET'&&['/api/calendar/events/attachments-map','/api/todos/attachments-map'].includes(u.pathname))
      return route.fulfill({json:{map:{}}});
    if(req.method()!=='GET') changes.push(req.method()+' '+u.pathname);
    if(u.pathname==='/api/office-profile/logo'){
      if(req.method()==='POST')logo=Buffer.from(req.postDataJSON().dataBase64,'base64');
      if(req.method()==='DELETE')logo=null;
      if(req.method()==='GET')return logo?route.fulfill({contentType:'image/png',body:logo}):route.fulfill({status:404});
    }
    const profile={companyName:'Gespeichert',hasLogo:!!logo,updatedAt:String(changes.length)};
    if(u.pathname.startsWith('/api/office-profile')||u.pathname==='/api/persons'||u.pathname==='/api/office-json/qualifikationen')
      return route.fulfill({json:{profile,bankAccounts:[],employees:[],persons:[],data:{entries:{}}}});
    return route.abort();
  });
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:85000});
  await page.evaluate(()=>{
    window.__appMode='local';
    const host=document.createElement('div');host.id='fixture';document.body.appendChild(host);
  });

  await t.test('Echte Stammdatenfelder folgen Wohnmenü, Vermögensposition und Betreuerwechsel. Manuelle Auswahl bleibt erhalten',async()=>{
    const result=await page.evaluate(async()=>{
      const cd=window.__appState().caseData;
      cd.rechtlicherBetreuer='betreuer';
      window.bueroLocal.persons=[{id:'betreuer',firstName:'Test',lastName:'Eins'},{id:'zweiter',firstName:'Bea',lastName:'Zwei'}];
      await window.__qmStoreSave({entries:{betreuer:{einstufung:'C'},zweiter:{einstufung:'A'}}});
      cd.assets.begin=[{id:'konto',amount:5000}];
      cd.accommodation.currentResidence={type:'Pflegeheim'};
      window.renderCaseReview();
      const field=k=>document.querySelector('#caseReview select[data-casepath="care.'+k+'"]');
      const read=()=>['remStage','assetStatus','housingCategory'].map(k=>field(k)?.value);
      const initial=read();
      window.__vaField('begin','konto','amount','15000');
      cd.rechtlicherBetreuer='zweiter';
      cd.accommodation.currentResidence.type='Eigene Häuslichkeit';
      saveState();
      const changed=read();
      const stage=field('remStage');
      stage.value='2';stage.dispatchEvent(new Event('input',{bubbles:true}));
      await Promise.resolve();
      window.renderCaseReview();
      const manual=read();
      field('remStage').parentElement.querySelector('[data-remuneration-hint] button')?.click();
      const auto=read();
      await window.__qmStoreSave({entries:{zweiter:{einstufung:'C'}}});
      const qualification=read(),saved=JSON.parse(localStorage.getItem(STORAGE_KEY)).caseData.care.remStage;
      return {initial,changed,manual,auto,qualification,saved};
    });
    assert.deepEqual(result,{initial:['2','M','S'],changed:['1','NM','A'],manual:['2','NM','A'],auto:['1','NM','A'],
      qualification:['2','NM','A'],saved:'2'});
  });

  await t.test('Signaturfeld und Land-Schalter im Editor speichern und im PDF ausgeben',async()=>{
    const result=await page.evaluate(async()=>{
      await window.__officeProfile.saveProfile({street:'Teststraße 1',city:'Teststadt',postalCode:'12345',country:'Deutschland'});
      const host=document.querySelector('#fixture');
      window.__briefkopfEditor.render(host,{readOnly:false});
      host.querySelector('[data-sel="signatur"]').click();
      const label=host.querySelector('input[data-z="signatur"]');
      label.value='Vertretung Testbüro';label.dispatchEvent(new Event('input',{bubbles:true}));
      const country=()=>host.querySelector('[data-opt="landAnzeigen"]');
      const preview=()=>host.querySelector('[data-zone="absender"]').textContent;
      const off=preview();country().click();const on=preview();
      host.querySelector('[data-act="save"]').click();
      await Promise.resolve();
      const saved=window.loadBueroLocal().briefkopf;
      const texts=[],draw=PDFLib.PDFPage.prototype.drawText;
      let signature,visible,hidden;
      try{
        PDFLib.PDFPage.prototype.drawText=function(s,opts){texts.push(s);return draw.call(this,s,opts)};
        const pdf=await window.__briefkopfEditor.musterbriefPdf(saved);
        signature=documentSignatureLabel();
        visible=[String.fromCharCode(...pdf.slice(0,4)),texts.join(' ')];
        texts.length=0;
        await window.__briefkopfEditor.musterbriefPdf({...saved,landAnzeigen:false,signatur:{...saved.signatur,an:false}});
        hidden=texts.join(' ');
      }finally{PDFLib.PDFPage.prototype.drawText=draw}
      return {off,on,label:saved.signatur.text,country:saved.landAnzeigen,signature,visible,hidden};
    });
    assert.doesNotMatch(result.off,/Deutschland/);assert.match(result.on,/Deutschland/);
    assert.equal(result.label,'Vertretung Testbüro');assert.equal(result.signature,result.label);
    assert.equal(result.country,true);assert.equal(result.visible[0],'%PDF');
    assert.match(result.visible[1],/Vertretung Testbüro/);assert.match(result.visible[1],/Deutschland/);
    assert.doesNotMatch(result.hidden,/Vertretung Testbüro|Deutschland/);
  });

  await t.test('Lokale Bilddatei bleibt nach Neuladen erhalten. Speichermangel darf keine Erfolgsmeldung auslösen',async()=>{
    const result=await page.evaluate(async()=>{
      const api=window.__officeProfile;
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      ctx.fillStyle='navy';ctx.fillRect(0,0,20,20);
      const png=await new Promise(r=>canvas.toBlob(r));
      const first=await api.uploadLogo(new File([png],'Test.png'));
      const read=()=>window.loadBueroLocal().officeProfile.logoDataUrl;
      const old=read();
      const image=document.querySelector('#heroLogo img');await image.decode();
      const broken=await api.uploadLogo(new File(['kein Bild'],'kaputt.png',{type:'image/png'}));
      const set=Storage.prototype.setItem;
      let write,remove,failed=false;
      const card=window.bueroLocal.briefkopf;
      try {
        Storage.prototype.setItem=function(k,v){
          if(k===window.BUERO_LOCAL_KEY)throw new DOMException('Test','QuotaExceededError');
          return set.call(this,k,v);
        };
        write=await api.uploadLogo(new File([png],'Test.png',{type:'image/png'}));
        remove=await api.deleteLogo();
        try{await window.__briefkopfSpeichern({...card,landAnzeigen:false})}catch(_){failed=true}
      }finally{Storage.prototype.setItem=set}
      return {ok:first.ok,stored:old.startsWith('data:image/png;base64,')&&image.src===old,
        card:failed&&card===window.bueroLocal.briefkopf,
        write:write.ok,remove:remove.ok,broken:broken.ok,reverted:window.bueroLocal.officeProfile.logoDataUrl===old&&read()===old};
    });
    assert.deepEqual(result,{ok:true,stored:true,card:true,write:false,remove:false,broken:false,reverted:true});
  });
  await t.test('Ein Einzelwert im Land-Feld lässt sich ausblenden. Ein zusätzlicher LAND-Baustein druckt es nur einmal',async()=>{
    const result=await page.evaluate(async()=>{
      const card=window.__briefkopfStandardKarte();
      const read=()=>window.__briefkopfKlartext('ANSCHRIFT, LAND',{karte:card});
      const full=()=>window.__briefkopfAdresse({karte:card});
      card.landAnzeigen=true;
      const once=read();
      await window.__officeProfile.saveProfile({street:'',postalCode:'',city:'',country:'Deutschland'});
      const only=full();
      card.landAnzeigen=false;
      return {once,only,hidden:full()};
    });
    assert.deepEqual(result,{once:'Teststraße 1, 12345 Teststadt, Deutschland',only:'Deutschland',hidden:''});
  });
  await t.test('Ein Moduswechsel beim Dateilesen sendet ein lokales Logo nicht ans Büro',async()=>{
    const result=await page.evaluate(async()=>{
      const png=await new Promise(r=>document.createElement('canvas').toBlob(r));
      const upload=window.__officeProfile.uploadLogo(new File([png],'Lokal.png',{type:'image/png'}));
      window.__appMode='online';
      try{return (await upload).ok}finally{window.__appMode='local'}
    });
    assert.equal(result,false);
    assert.equal(changes.filter(x=>x.includes('/api/office-profile')).length,0);
  });
  await t.test('Online-Upload und Entfernen verwerfen keine offenen Büro- oder Bankangaben',async()=>{
    const result=await page.evaluate(async()=>{
      window.__appMode='online';
      const host=document.getElementById('fixture');
      await window.__officeProfileForm.renderInto(host,false);
      host.querySelector('#opCompanyName').value='Offene Änderung';
      host.querySelector('#opNewBankName').value='Baustelle';
      const canvas=document.createElement('canvas');
      const png=await new Promise(r=>canvas.toBlob(r));
      const input=host.querySelector('input[type="file"]'),data=new DataTransfer();
      data.items.add(new File([png],'Test.png',{type:'image/png'}));
      input.files=data.files;
      const read=()=>[host.querySelector('#opCompanyName')?.value,host.querySelector('#opNewBankName')?.value,!!host.querySelector('img[alt=Logo]')];
      await window.__officeProfileForm.uploadLogo(input);
      const afterUpload=read();
      const confirm=window.confirm;window.confirm=()=>true;
      try{await window.__officeProfileForm.deleteLogo()}finally{window.confirm=confirm;window.__appMode='local'}
      return [afterUpload,read()];
    });
    assert.deepEqual(result,[['Offene Änderung','Baustelle',true],['Offene Änderung','Baustelle',false]]);
    assert.deepEqual(changes.filter(x=>x.includes('/api/office-profile')),['POST /api/office-profile/logo','DELETE /api/office-profile/logo']);
  });
  assert.deepEqual(errors,[],'Browserfehler und fehlgeschlagene Abrufe '+JSON.stringify({errors,failed}));
});
