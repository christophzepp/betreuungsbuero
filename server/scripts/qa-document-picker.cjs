'use strict';
// Synthetic fixture, delivered application, no server or persistent browser profile.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixture=fs.readFileSync(path.join(__dirname,'qa-mobile-completion.cjs'),'utf8');
const setup=new Function('require','__dirname',fixture.split('(async()=>{const{browser,page}=await setup()')[0]+';return setup;')(require,__dirname);
const output=process.env.MOBILE_QA_OUTPUT||path.join(require('node:os').tmpdir(),'qa-document-picker');
const mockup=path.resolve(__dirname,'../../mockups/0.8.1/dokumenteneditor.html');
function example(){
  window.__activeServerCaseId='case-a';window.__offenerFallId=()=>window.__activeServerCaseId;
  window.__qaFiles=['Kontoauszug','Rentenbescheid','Betreuerausweis','Versicherung','Mietvertrag',
    'Kostenzusage','Abrechnung','Rückmeldung','Betriebskosten','Änderungsbescheid','Bankbestätigung',
    'Unterlagen','Verfügung','Entgeltbescheid','Vertragsanlage'].map((name,i)=>({
    id:'file-'+i,caseId:'case-a',area:'case',name:name+'.pdf',mimeType:'application/pdf',pages:1,
    updatedAt:'2026-11-'+(25-i)+'T12:15:00Z',folderId:'f-1',pfad:'Posteingang/Belege'
  }));
  window.fetch=async (u,opt)=>{
    const url=new URL(u,location.href);
    if(url.pathname==='/api/cases')return Response.json({cases:[{id:'case-a',label:'Mara Beispiel'}]});
    if(url.pathname==='/api/documents/editor-index'){
      const caseId=url.searchParams.get('caseId');
      return Response.json({caseId,files:__qaFiles.filter(f=>f.caseId===caseId)});
    }
    if(url.pathname.endsWith('/meta'))return Response.json({file:__qaFiles.find(f=>f.id===url.pathname.split('/')[4])});
    if(url.pathname.match(/^\/api\/documents\/files\/file-\d+$/)){
      const doc=await window.PDFLib.PDFDocument.create();doc.addPage().drawText('Beispieldokument');
      return new Response(await doc.save(),{headers:{'Content-Type':'application/pdf'}});
    }
    return window.__qaHttp(u,opt);
  };
  state.ui.caseLoaded=true;
  state.caseData.person={firstName:'Mara',lastName:'Beispiel'};
  state.caseData.care.fileNumber='XVII 142/24';
  state.caseData.care.courtName='AG Koblenz';
  const date=d=>'2026-12-'+d+'T10:15:00Z';
  const fill=(id,key,value,d)=>{
    state.reports[id].fields[key]={source:'manual',value,updatedAt:date(d),reviewed:true};
  };
  fill('annual_assets','goals','Selbstständige Haushaltsführung',23);
  fill('free_document','free_reference','Rückfrage zur Nebenkostenabrechnung',22);
  fill('free_document','free_text','<p>Sehr geehrte Damen und Herren,</p>',22);
  fill('court_approval','ca_art','Wohnungsangelegenheit',17);
  state.archives=[
    ['asset_inventory','Vermögensverzeichnis',21],
    ['free_document','Anfrage zur Zuzahlungsbefreiung',18],
    ['letter_bank_registration','Anmeldung bei der Hausbank',16],
    ['initial','Anfangsbericht',14],
    ['free_document','Schreiben an die Hausverwaltung',13],
    ['initial','Ältere Fassung',11]
  ].map(([reportId,customName,d])=>({id:'arch-'+d,reportId,customName,title:customName,archivedAt:date(d),data:{fields:{},meta:{}}}));
  state.ui.exportHistory=[
    ['rent_certificate','Mietbescheinigung',20],
    ['letter_care_notice','Betreuungsanzeige',15],
    ['housing_benefit_application','Wohngeldantrag',12],
  ].map(([reportId,documentTitle,d])=>({id:'out-'+d,reportId,documentTitle,status:'sent',createdAt:date(d),sentAt:date(d),confirmedChannels:['email'],events:[]}));
  goStart();
}
async function demoPage(){
  const {browser,page}=await setup();
  page.setDefaultTimeout(7500);
  await page.setViewportSize({width:1440,height:940});
  await page.waitForFunction(()=>!document.documentElement.classList.contains('mobile-online-active'));
  await page.evaluate(example);
  await page.locator('#startNav [data-document-picker]').click();
  await page.locator('dialog.dp-dialog').waitFor();
  return {browser,page};
}
// Use the same DOM renderer and fixture. The mockup contains only display metadata,
// not the application, the database, or any of the application's persistence code.
async function exportDemo(page){
  const js=fs.readFileSync(path.resolve(__dirname,'../frontend/document-picker.js'),'utf8');
  const css=fs.readFileSync(path.resolve(__dirname,'../frontend/document-picker.css'),'utf8');
  const read=(from,to)=>{
    const start=js.indexOf(from),end=js.indexOf(to,start);
    assert.ok(start>=0&&end>start,'Abschnitt für die Vorschau fehlt zwischen '+from+' und '+to);
    return js.slice(start,end);
  };
  const model=await page.evaluate(code=>{
    const make=new Function('state',code+'; const {all,categories}=catalog(); return {all,categories,items:recent(all),name:fullName(),reference:[state.caseData.care.courtName,state.caseData.care.fileNumber].join(" · ")};');
    return make(state);
  },read('  const node =','  function openRecent('));
  assert.equal(model.items.length,12);
  model.items.push(...await page.evaluate(()=>__qaFiles.map(f=>({kind:'file',title:f.name,
    path:f.pfad,status:'Datei',date:Date.parse(f.updatedAt)}))));
  const local=read('  const node =','  const shortcuts =')+read('  const norm =','  const titles=')+
    read('  const filters=', '  function openRecent(')+read('  function renderPicker(', '  function caseGuard(');
  const payload=JSON.stringify(model).replace(/</g,'\\u003c');
  const demo=`<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dokumenteneditor · Betreuungsbüro 0.8.1 · Entwurf</title>
<style>
html{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#e6edf2;color:#233f55}
body{margin:0;min-height:100dvh;display:grid;place-items:center}
main,.dp-preview{background:white;border:1px solid #d5e0e8;padding:26px;border-radius:16px;max-width:min(440px,80vw);color:#18374e}
.dp-preview h2,.dp-preview p{overflow-wrap:anywhere}
main button,.dp-preview button{background:#155685;color:white;border:0;border-radius:8px;padding:12px 18px;font:inherit;cursor:pointer}
.dp-preview::backdrop{background:#10283970}
html[data-theme=dark]{background:#10202c}
html[data-theme=dark] :is(main,.dp-preview){background:#192935;color:#e7f2f9;border-color:#344b5c}
${css}
.dp-dialog::backdrop{background:inherit}
body:has(.dp-dialog[open]) main{visibility:hidden}
.dp-dialog[open]{box-shadow:0 12px 40px #0e233a15}
</style></head>
<body><main><small>Betreuungsbüro 0.8.1 · Entwurf</small>
<h1>Mara Beispiel</h1><p>Beispielfall · AG Koblenz · XVII 142/24</p>
<button type="button" id="start">Dokumenteneditor</button>
<button type="button" id="theme">Hell / Dunkel</button></main>
<dialog id="picker"></dialog>
<dialog id="cases" class="dp-dialog dp-switch" aria-label="Fall wechseln">
<header class="dp-head"><h2>Fall wechseln</h2><form method="dialog"><button class="dp-close">Schließen</button></form></header>
<input class="dp-switch-search" type="search" placeholder="Name oder Aktenzeichen" aria-label="Fälle durchsuchen">
<div class="dp-switch-list"></div></dialog>
<dialog class="dp-preview" aria-labelledby="selected"><small>Betreuungsbüro 0.8.1 · Entwurf</small><h2 id="selected"></h2>
<p id="info"></p><form method="dialog"><button>Zurück zur Auswahl</button></form></dialog>
<script>
'use strict';
const primary=${payload};
const models=[primary,{...primary,name:'Jonas Muster',reference:'AG Mainz · XVII 37/25',
  all:primary.all.map(v=>({...v,draft:0,completion:v.completion===null?null:0})),
  items:[{kind:'file',title:'Bewilligungsbescheid.pdf',date:Date.parse('2026-12-20'),status:'Datei'}]}];
let model=primary;
${local}
const picker=document.getElementById('picker'),preview=document.querySelector('.dp-preview');
function selection(title,text){
  document.getElementById('selected').textContent=title;
  document.getElementById('info').textContent=text;
  preview.showModal();
}
function choose(id,info){
  const r=model.all.find(item=>item.id===id);
  selection(r.title,info?[r.category,r.original?'Originalvordruck verfügbar':'Arbeitsvorlage',r.completion!==null?r.completion+' % der Pflichtfelder ausgefüllt':''].filter(Boolean).join(' · '):'In der Anwendung öffnet sich hier die Vorlage im Dokumenteneditor.');
}
const cases=document.getElementById('cases'),query=cases.querySelector('input'),rows=cases.querySelector('.dp-switch-list');
query.oninput=()=>{
  rows.replaceChildren();
  for(const entry of models){
    const label=entry.name+' · '+entry.reference;
    if(!norm(label).includes(norm(query.value)))continue;
    const row=button('dp-switch-row',label,()=>{model=entry;cases.close();drawPicker()},entry===model?'check':'person');
    if(entry===model)row.setAttribute('aria-current','true');
    rows.append(row);
  }
};
function drawPicker(){
  document.querySelector('main h1').textContent=model.name;
  document.querySelector('main p').textContent='Beispielfall · '+model.reference;
  renderPicker(picker,model,{switchCase:()=>{query.value='';query.oninput();cases.showModal()},close:()=>picker.close(),open:id=>choose(id,false),info:id=>choose(id,true),recent:r=>selection(r.title,r.status+' · '+new Date(r.date).toLocaleDateString('de-DE')+' · '+model.name)});
}
drawPicker();
document.getElementById('start').onclick=()=>picker.showModal();
document.getElementById('theme').onclick=()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
if(location.hash==='#dark')document.documentElement.dataset.theme='dark';
picker.showModal();
</script></body></html>`;
  new (require('node:vm').Script)(demo.split('<script>')[1].split('</script>')[0]);
  fs.mkdirSync(path.dirname(mockup),{recursive:true});
  fs.writeFileSync(mockup,demo);
}
async function main(){
  fs.mkdirSync(output,{recursive:true});
  const {browser,page}=await demoPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const picker=page.locator('dialog.dp-dialog');
  const catalog=picker.locator('[data-template]');
  const last=picker.locator('[data-recent]');
  const launch=()=>page.locator('#startNav [data-document-picker]').click();
  const check=(name,value)=>{assert.ok(value,name);console.log('PASS '+name);};
  try{
    await picker.locator('[data-recent=file]').first().waitFor({state:'attached'});
    await page.screenshot({path:output+'/desk.png'});
    if(process.argv.includes('--demo'))await exportDemo(page);
    check('Vorlagenliste durch Button ersetzt',await page.locator('#startNav .nav-doc-row,#nav .nav-group').count()===0);
    check('Alle registrierten Vorlagen',await catalog.count()===await page.evaluate(()=>REPORTS.length));
    check('Alle 27 Einträge ohne automatische Felder',await last.count()===27&&
      (await last.first().innerText()).includes('Jahresbericht')&&(await last.last().innerText()).includes('Vertragsanlage'));
    await last.last().scrollIntoViewIfNeeded();
    check('Rechte Liste scrollt unabhängig',await picker.evaluate(p=>p.querySelector('.dp-file-list').scrollTop>0&&p.querySelector('.dp-results').scrollTop===0));
    const files=picker.getByLabel('Falldokumente durchsuchen');
    await files.fill('ältere Fassung');
    check('Auch ältere Fassungen direkt auffindbar',await last.count()===1&&await last.first().getAttribute('data-recent')==='archive');
    await files.fill('belege');
    await picker.getByLabel('Falldokumente filtern').selectOption('file');
    check('Filter und Ordnersuche',await last.count()===15);
    await files.fill('');
    await picker.getByLabel('Falldokumente filtern').selectOption('');
    for (const [width,height] of [[1440,940],[1280,800],[1025,768]]){
      await page.setViewportSize({width,height});
      check('Layout '+width,await picker.evaluate(p=>[p,...p.querySelectorAll('.dp-area,.dp-tools,.dp-side,.dp-last')]
        .every(el=>el.scrollWidth<=el.clientWidth+1)));
    }
    await page.setViewportSize({width:1366,height:840});
    await picker.locator('[data-category="cat_02"]').click();
    check('Kategorie',await catalog.count()===5);
    const search=picker.getByRole('searchbox',{name:'Vorlagen durchsuchen'});
    await search.fill('Abschlussbericht');
    check('Synonym für Schlussbericht',await catalog.count()===1&&await catalog.first().getAttribute('data-template')==='closing');
    await search.fill('Jahresbericht mit Vermoegenssorge');
    check('Suche mit umschriebenen Umlauten',await catalog.count()===1);
    await picker.locator('.dp-reset').click();
    await picker.locator('.dp-filter select').selectOption('draft');
    check('Bearbeitete Formulare',await catalog.count()===3);
    await picker.locator('.dp-filter select').selectOption('office');
    check('Bürovorlagen getrennt',await catalog.evaluateAll(btns=>btns.length>0&&btns.every(b=>b.dataset.template.startsWith('buero_'))));
    await page.keyboard.press('Escape');
    await picker.waitFor({state:'detached'});
    check('Fokus wieder am Einstieg',await page.evaluate(()=>document.activeElement?.hasAttribute('data-document-picker')));
    await launch();
    await picker.locator('.dp-close').click();
    await picker.waitFor({state:'detached'});
    await launch();
    await picker.locator('[data-template="initial"] + .dp-info').click();
    check('Vorlageninfos erreichbar',(await page.locator('#modalTitle').textContent()).includes('Anfangsbericht'));
    await page.evaluate(()=>window.closeModal());
    await launch();
    await picker.locator('[data-recent=archive]').first().click();
    check('Konkreter Archivstand',await page.locator('#archiveItemV152-arch-21.expanded').isVisible());
    await page.evaluate(()=>window.closeModal());
    await launch();
    await picker.locator('[data-recent=history]').first().click();
    check('Konkreter Versand',await page.locator('[data-phase4-history-id="out-20"].phase4-history-target-v1').isVisible());
    await page.evaluate(()=>window.closeModal());
    await launch();
    await picker.locator('[data-recent=file]').last().click();
    await page.locator('.dok-lese').waitFor();
    check('Datei im Unterordner öffnet die Leseansicht',
      (await page.locator('#dokLdocs').innerText()).includes('Vertragsanlage')&&
      (await page.locator('.dok-lkopf .titel').innerText()).includes('Belege'));
    await page.evaluate(()=>window.closeModal());
    await page.evaluate(()=>{
      window.__filesBefore=__qaFiles;
      window.__qaFiles=Array.from({length:300},(_,i)=>({...__filesBefore[0],id:'f'+i,name:'Anlage Nr. '+i+'.pdf'}));
    });
    await launch();
    await picker.locator('[data-recent=file]').first().waitFor({state:'attached'});
    check('Große Akte zählt alle Einträge sofort',await last.count()===100&&await picker.locator('.dp-files-head .dp-count').innerText()==='312');
    await files.fill('Nr. 299');
    check('Suche bis ans Ende der Akte',await last.count()===1);
    await files.fill('');
    for(const n of [200,300,312]){
      await last.last().scrollIntoViewIfNeeded();
      await last.nth(n-1).waitFor({state:'attached'});
    }
    check('Weitere Abschnitte beim Scrollen',await last.count()===312);
    await picker.locator('.dp-close').click();
    await page.evaluate(()=>{
      window.__qaFiles=__filesBefore;
      const original=window.fetch;
      window.fetch=(u,options)=>{
        if(!String(u).includes('editor-index'))return original(u,options);
        window.fetch=original;
        return Promise.resolve(Response.json({caseId:'case-b',files:[{id:'false',name:'Fremd'}]}));
      };
    });
    await launch();
    await picker.locator('.dp-retry').waitFor();
    check('Falsche Zuordnung verworfen',await last.count()===12&&!(await picker.locator('.dp-last').innerText()).includes('Fremd'));
    await picker.locator('.dp-retry').click();
    await picker.locator('[data-recent=file]').first().waitFor({state:'attached'});
    check('Erneutes Laden nach Fehler',await last.count()===27);
    await page.evaluate(()=>{window.__qaFiles[0].caseId='case-b'});
    await picker.locator('[data-recent=file]').first().click();
    await picker.locator('.dp-file-note').filter({hasText:'nicht mehr verfügbar'}).waitFor();
    check('Inzwischen verschobene Datei bleibt gesperrt',await picker.isVisible()&&!await page.locator('.dok-lese').isVisible());
    await page.evaluate(()=>{window.__qaFiles[0].caseId='case-a'});
    await picker.locator('.dp-close').click();
    await page.evaluate(()=>{
      window.__currentUser={id:'limited',canMenuFileExplorer:false,canMenuCaseFileArchive:false,canMenuCaseFileSendHistory:false};
      buildStartNav();
    });
    await launch();
    check('Entwürfe ohne Explorer-, Archiv- und Versandrechte',await last.count()===3&&
      await last.evaluateAll(entries=>entries.every(row=>row.dataset.recent==='draft')));
    await picker.locator('.dp-close').click();
    await page.evaluate(()=>{
      window.__currentUser={id:1,isAdmin:true};buildStartNav();
      state.archives.push({id:'arch-legacy',reportId:'legacy_form',title:'Altes Formular',archivedAt:'2020-05-04',data:{fields:{}}});
    });
    await launch();
    await files.fill('Altes Formular');
    await picker.locator('[data-recent=archive]').click();
    check('Archivierbare Fassung nach Entfernen einer Vorlage',await page.locator('#archiveItemV152-arch-legacy.expanded').isVisible()&&
      await page.locator('#archiveReportSelect').inputValue()==='legacy_form');
    await page.evaluate(()=>{window.closeModal();state.archives=state.archives.filter(a=>a.id!=='arch-legacy')});
    await launch();
    await last.nth(1).click();
    check('Bearbeiteter Stand bleibt erhalten',await page.evaluate(()=>currentReport==='free_document'&&getReportValue('free_reference')==='Rückfrage zur Nebenkostenabrechnung'));
    await page.locator('#nav [data-document-picker]').click();
    await picker.locator('[data-template="annual_assets"]').click();
    check('Wechsel direkt im Editor',await page.evaluate(()=>currentReport==='annual_assets'));
    await page.evaluate(()=>{
      goStart();
      state.archives.push({id:'invalid',reportId:'initial',caseId:'case-b',title:'Anderer Fall',archivedAt:'2035-01-01'});
      state.ui.exportHistory.push({id:'x',reportId:'free_document',documentTitle:'Verworfen',createdAt:'2035-01-01',status:'cancelled',confirmedChannels:['email']});
      state.archives.push({id:'y',reportId:'buero_freidokument',title:'Büro',archivedAt:'2035-01-02'});
      REPORTS.push({id:'test_picker',title:'Vorlage <b>Test</b>',icon:'<b>Kürzel</b>',group:'cat_02'});
      SCHEMAS.test_picker={sections:[]};
    });
    await launch();
    check('Keine fremden oder verworfenen Vorgänge',!(/Anderer Fall|Verworfen|Büro/.test(await picker.locator('.dp-last').innerText())));
    check('Titel werden als Text gerendert',await picker.locator('[data-template=test_picker] .dp-copy b').count()===0&&
      (await picker.locator('[data-template=test_picker]').innerText()).includes('<b>Test</b>'));
    await page.evaluate(()=>{window.__activeServerCaseId='case-b';window.__offenerFallId=()=> 'case-b';buildStartNav();});
    await picker.waitFor({state:'detached'});
    check('Bei Fallwechsel geschlossen',await picker.count()===0);
    await page.evaluate(()=>{
      state.archives=[];state.ui.exportHistory=[];state.reports={};state.accounting=null;
      ensureState();seedAllReports();buildStartNav();
    });
    await launch();
    check('Vorbelegungen erscheinen nicht im Verlauf',await last.count()===0);
    await page.keyboard.press('Escape');
    await picker.waitFor({state:'detached'});
    await page.evaluate(()=>Object.assign(state.reports.initial.meta,{
      periodFrom:'2026-09-11',periodSource:{mode:'manual'},updatedAt:'2026-10-12T10:00:00Z'
    }));
    await launch();
    check('Manuell bearbeiteter Zeitraum zählt als Entwurf',await last.count()===1&&(await last.first().innerText()).includes('Anfangsbericht'));
    await page.keyboard.press('Escape');
    await picker.waitFor({state:'detached'});
    await page.evaluate(()=>{window.__currentUser={id:'blocked',canViewDocuments:false};buildStartNav();});
    check('Berechtigungsprüfung',await page.locator('#startNav [data-document-picker]').count()===0);
    await page.evaluate(()=>{window.__currentUser={id:1,isAdmin:true};state.reports.initial.meta.periodSource={mode:'auto'};});
    await page.evaluate(example);
    await page.setViewportSize({width:320,height:780});
    await page.waitForFunction(()=>document.documentElement.classList.contains('mobile-online-active'));
    await page.evaluate(()=>openMobileDocumentLibrary());
    const phone=page.locator('.mobile-document-library');
    await phone.locator('.dp-mobile-last summary').click();
    await phone.locator('[data-recent=file]').first().waitFor({state:'attached'});
    check('Mobil alle Dokumente',await phone.locator('[data-recent]').count()===27);
    await page.locator('#mobileOnlineToast.is-visible').waitFor({state:'hidden',timeout:5000});
    await page.locator('#caseSaveStatus').waitFor({state:'hidden',timeout:11000});
    check('Überschrift bei 320 Pixeln bleibt lesbar',await phone.locator('.mobile-ui-heading h2').evaluate(el=>el.offsetHeight<1.6*parseFloat(getComputedStyle(el).fontSize)));
    await page.screenshot({path:output+'/mobil.png'});
    await phone.locator('[data-recent=archive]').first().click();
    await page.locator('.mc-view [id="archiveItemV152-arch-21"]').first().waitFor({state:'attached'});
    check('Mobil gezielter Archivaufruf',await page.locator('#archiveItemV152-arch-21').first().isVisible());
    await page.evaluate(()=>{window.closeModal();openMobileDocumentLibrary()});
    if(!await phone.locator('.dp-mobile-last').evaluate(el=>el.open))await phone.locator('summary').first().click();
    await phone.getByLabel('Falldokumente durchsuchen').fill('Vertragsanlage');
    await phone.locator('[data-recent=file]').click();
    await page.locator('#modalBody .dok-mobile-reader').waitFor();
    check('Mobil direkt in die Leseansicht', (await page.locator('#dokLdocs').textContent()).includes('Vertragsanlage'));
    assert.deepEqual(errors,[]);
    if (fs.existsSync(mockup)) {
      const demo=await browser.newPage({viewport:{width:1366,height:900}});
      demo.setDefaultTimeout(5000);
      demo.on('pageerror',e=>errors.push(e.message));
      await demo.route(/^https?:/,r=>r.abort());
      await demo.goto(require('node:url').pathToFileURL(mockup).href+'#dark');
      await demo.locator('[data-template="initial"]').click();
      check('Klickbares Mockup',await demo.locator('.dp-preview').isVisible());
      await demo.keyboard.press('Escape');
      await demo.locator('[data-category="cat_02"]').click();
      check('Kategorien des Entwurfs',await demo.locator('[data-template]').count()===5);
      await demo.screenshot({path:output+'/demo-dark.png'});
      await demo.locator('.dp-who').click();
      await demo.getByLabel('Fälle durchsuchen').fill('Mainz');
      await demo.locator('.dp-switch-row').click();
      check('Fallwechsel im Entwurf',await demo.locator('[data-recent]').count()===1&&
        (await demo.locator('.dp-who').textContent()).includes('Jonas Muster'));
      for (const [width,height] of [[920,720],[760,530],[390,844],[320,730]]){
        await demo.setViewportSize({width,height});
        check('Schmale Ansicht '+width,await demo.locator('#picker').evaluate(p=>[p,...p.querySelectorAll('.dp-area,.dp-tools,.dp-side,.dp-last')]
          .every(el=>el.scrollWidth<=el.clientWidth+1)));
      }
      await demo.close();
    }
    assert.deepEqual(errors,[]);
    console.log('OK');
  }catch(error){
    console.error(errors);
    await page.screenshot({path:output+'/failure.png'});throw error;
  }finally{await browser.close();}
}
module.exports={example,demoPage,exportDemo};
if(require.main===module)main().catch(e=>{console.error(e);process.exit(1);});
