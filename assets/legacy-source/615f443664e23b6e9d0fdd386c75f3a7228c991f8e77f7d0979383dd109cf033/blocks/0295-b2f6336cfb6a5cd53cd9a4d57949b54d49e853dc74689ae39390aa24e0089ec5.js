
(function(){
'use strict';
/* Plan Abschnitt AL, Phase 2: Betreuungsübersicht + Halbjahresmeldung. Rein büroweites, aus den
   bereits geladenen Fällen automatisch zusammengesetztes Modul (server/routes/betreuungsuebersicht.js)
   - Gericht/Aktenzeichen/Name/... kommen direkt aus cases.stammdaten_json, nur Änderungsart/Übergabe an
   sind je Meldezeitraum separat gepflegt (betreuung_overview_entries). Bewusst nur im Online-Modus
   verfuegbar (haengt vollstaendig an der Server-Fallliste), gleiches Muster wie Falladministration/
   Fallarchiv (siehe caseAdminTriggerHTML/caseArchiveTriggerHTML weiter oben in online-case-sync-script-v1). */

const AENDERUNGSART_OPTIONS=['','Neuaufnahme','Abgabe','Aufhebung','Betreuerwechsel','Gerichtsbezirkswechsel','Namenveränderung','Pausierend','Verstorben'];

let buPeriodStart=currentHalfYearStart();
let buPeriodEnd=defaultPeriodEnd(buPeriodStart);
let buScope='active';
let buItems=[];

function currentHalfYearStart(){
  const now=new Date();
  const month=now.getMonth();
  return `${now.getFullYear()}-${month<6?'01':'07'}-01`;
}
// Standard-Enddatum = letzter Tag des 6-Monats-Fensters ab dem Startdatum (Halbjahr). Der Nutzer
// kann Start UND Ende frei ueberschreiben (Nutzerwunsch: Zeitraum der Uebersicht waehlbar).
function defaultPeriodEnd(startIso){
  const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(startIso||''));
  if(!m)return '';
  const d=new Date(Number(m[1]),Number(m[2])-1+6,Number(m[3]));
  d.setDate(d.getDate()-1);
  const p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}

// Nutzerwunsch Runde 10: im Lokal-Modus wird die Betreuungsübersicht direkt aus window.caseRegistry
// (lokales Multi-Fall-Register) abgeleitet statt aus der Server-Fallliste + stammdaten_json - die
// dafuer noetigen care.*/person.*-Felder existieren dort bereits identisch (siehe Recherche vor
// dieser Aenderung). Aenderungsart/Übergabe an (einzige tatsaechlich pro Meldezeitraum GESPEICHERTEN
// Werte) leben lokal in window.bueroLocal.buOverviewEntries, per (caseId,periodStart) nachgeschlagen -
// ein Fall kann je Halbjahr eine andere Aenderungsart haben, daher KEIN einfaches Feld auf der
// Registry-Eintragung selbst. Lokal existiert kein Fallarchiv-Konzept (siehe Recherche) - die
// Archiv-Ansicht liefert dort bewusst immer eine leere Liste statt eines Fehlers.
function buLocalItemsFor(periodStart,scope){
  if(scope==='archived')return [];
  const registry=window.caseRegistry||[];
  return registry.filter(e=>!e.archived).map(e=>{
    const cd=e.state?.caseData||{};
    const care=cd.care||{};
    const person=cd.person||{};
    const overview=(window.bueroLocal.buOverviewEntries||[]).find(o=>o.caseId===e.id&&o.periodStart===periodStart);
    return {
      caseId:e.id,
      court:care.courtName||'',
      fileNumber:care.fileNumber||'',
      lastName:person.lastName||'',
      firstName:person.firstName||'',
      authority:care.authorityName||'',
      preliminaryOrderDate:care.preliminaryOrderDate||care.requestDate||'',
      reviewDate:care.reviewDate||'',
      homePlacement:care.homePlacement||'',
      startDate:care.startDate||'',
      takeoverDate:care.takeoverDate||'',
      nextAccountingDue:care.nextAccountingDue||'',
      aenderungsart:overview?overview.aenderungsart:'',
      uebergabeAn:overview?overview.uebergabeAn:''
    };
  });
}
// Wiederverwendet vom lokalen Buerverwaltung-Excel-Export (buero-local-mode-script-v1), damit der
// dortige Export auch ohne geoeffnetes Betreuungsübersicht-Modal dieselben Zeilen liefert.
window.__buLocalItems=function(){return buLocalItemsFor(buPeriodStart,'active')};

async function fetchOverview(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode())return {items:buLocalItemsFor(buPeriodStart,buScope)};
  try{
    const res=await fetch(`/api/betreuungsuebersicht?periodStart=${encodeURIComponent(buPeriodStart)}&scope=${buScope}`,{credentials:'same-origin'});
    if(!res.ok){toast('Betreuungsübersicht konnte nicht geladen werden.');return{items:[]}}
    return await res.json();
  }catch(_e){toast('Server nicht erreichbar.');return{items:[]}}
}

function buRowHTML(item){
  return `<tr data-case-id="${escAttr(item.caseId)}">
    <td>${esc(item.court)}</td>
    <td>${esc(item.fileNumber)}</td>
    <td>${esc(item.lastName)}</td>
    <td>${esc(item.firstName)}</td>
    <td>${esc(item.authority)}</td>
    <td>${esc(item.preliminaryOrderDate)}</td>
    <td>${esc(item.homePlacement)}</td>
    <td>${esc(item.startDate)}</td>
    <td>${esc(item.takeoverDate)}</td>
    <td>${esc(item.nextAccountingDue)}</td>
    <td><select data-bu-field="aenderungsart" onchange="window.__buSaveEntry(this)">${AENDERUNGSART_OPTIONS.map(o=>`<option value="${escAttr(o)}" ${item.aenderungsart===o?'selected':''}>${o||'—'}</option>`).join('')}</select></td>
    <td><input type="text" data-bu-field="uebergabeAn" value="${escAttr(item.uebergabeAn)}" onchange="window.__buSaveEntry(this)"></td>
  </tr>`;
}

/* Werte-Signatur: derselbe Speicherpfad fuer Modul-Tabelle und Schnelldialog.
   Dieser Speicher liegt NICHT im Fall-Blob - __withCaseWrite ist hier weder noetig noch richtig. */
window.__buSaveValues=async function(v){
  const o=v||{},caseId=String(o.caseId||'');
  if(!caseId)throw new Error('Kein Fall gewählt.');
  const body={periodStart:String(o.periodStart||''),aenderungsart:String(o.aenderungsart||''),uebergabeAn:String(o.uebergabeAn||'')};
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const bl=window.bueroLocal||{};
    const list=bl.buOverviewEntries=bl.buOverviewEntries||[];
    const i=list.findIndex(x=>String(x.caseId)===caseId&&String(x.periodStart||'')===body.periodStart);
    const rec=Object.assign({caseId},body);
    if(i>=0)list[i]=rec;else list.push(rec);
    window.saveBueroLocal();
    return true;
  }
  const res=await fetch('/api/betreuungsuebersicht/entries/'+encodeURIComponent(caseId),
    {method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!res.ok){let m='Eintrag konnte nicht gespeichert werden.';try{m=(await res.json()).error||m}catch(_e){}throw new Error(m)}
  return true;
};
window.__buSaveEntry=async function(el){
  const tr=el.closest('tr');
  const caseId=tr.dataset.caseId;
  const aenderungsart=tr.querySelector('[data-bu-field="aenderungsart"]').value;
  const uebergabeAn=tr.querySelector('[data-bu-field="uebergabeAn"]').value;
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.buOverviewEntries;
    const idx=list.findIndex(o=>o.caseId===caseId&&o.periodStart===buPeriodStart);
    const rec={caseId,periodStart:buPeriodStart,aenderungsart,uebergabeAn};
    if(idx>=0)list[idx]=rec;else list.push(rec);
    window.saveBueroLocal();
    toast('Gespeichert.');
    return;
  }
  try{
    const res=await fetch(`/api/betreuungsuebersicht/entries/${encodeURIComponent(caseId)}`,{
      method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({periodStart:buPeriodStart,aenderungsart,uebergabeAn})
    });
    if(!res.ok){toast('Änderung konnte nicht gespeichert werden.');return}
    toast('Gespeichert.');
  }catch(_e){toast('Server nicht erreichbar.');}
};

async function renderBetreuungsuebersichtModal(){if(window.__mobileCompletion?.active()){await buMobileOpen();return}
  document.getElementById('modalTitle').textContent='Betreuungsübersicht';
  document.getElementById('modalBody').innerHTML='<div class="calmini-agenda-empty">Lädt …</div>';
  const data=await fetchOverview();
  buItems=data.items||[];
  const rows=buItems.length?buItems.map(buRowHTML).join(''):`<tr><td colspan="12" class="calmini-agenda-empty">Keine ${buScope==='archived'?'archivierten ':''}Fälle vorhanden.</td></tr>`;
  document.getElementById('modalBody').innerHTML=`
    <div class="review-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:10px">
      <div class="review-field"><label>Meldezeitraum von</label><input type="date" id="buPeriodStartInput" value="${escAttr(buPeriodStart)}" onchange="window.__buPeriodChange(this.value)"></div>
      <div class="review-field"><label>Meldezeitraum bis</label><input type="date" id="buPeriodEndInput" value="${escAttr(buPeriodEnd)}" onchange="window.__buPeriodEndChange(this.value)"></div>
      <div class="review-field"><label>Ansicht</label><div class="cal-view-switch bu-scope-switch"><button type="button" class="${buScope==='active'?'active':''}" onclick="window.__buSetScope('active')">Aktuelle Fälle</button><button type="button" class="${buScope==='archived'?'active':''}" onclick="window.__buSetScope('archived')" ${window.isBueroLocalMode&&window.isBueroLocalMode()?'disabled title="Fallarchiv gibt es nur im Online-Modus."':''}>Archiv</button></div></div>
    </div>
    <div class="button-row" style="margin-bottom:10px"><button type="button" class="btn light" onclick="window.__buExport()">Als Excel exportieren</button><button type="button" class="btn light" onclick="window.__buExportPdf()">Als PDF exportieren</button></div>
    <div class="bu-table-wrap modal-scroll"><table class="bu-table"><thead><tr>
      <th>Amts-/Betreuungsgericht</th><th>Aktenzeichen</th><th>Name</th><th>Vorname</th><th>Betreuungsbehörde</th><th>Einstw. Anordnung</th><th>Heimunterbringung</th><th>Beginn</th><th>Übernahme</th><th>Abrechnung</th><th>Änderungsart</th><th>Übergabe an</th>
    </tr></thead><tbody>${rows}</tbody></table></div>`;
}

window.__buPeriodChange=function(v){if(!v)return;buPeriodStart=v;buPeriodEnd=defaultPeriodEnd(v);renderBetreuungsuebersichtModal();};
window.__buPeriodEndChange=function(v){buPeriodEnd=v||'';};
window.__buSetScope=function(s){buScope=s;renderBetreuungsuebersichtModal();};
window.openBetreuungsuebersichtModal=function(){
  document.getElementById('modal').classList.remove('hidden');
  renderBetreuungsuebersichtModal();
};

function isoToGermanDate(iso){
  const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));
  return m?`${m[3]}.${m[2]}.${m[1]}`:'';
}

// Export-Strategie (Plan Abschnitt AL): leere Vorlage laden, NUR Datenzellen befuellen, ZIP neu
// zusammensetzen - identisches Verfahren wie phase4DownloadUpdatedWorkbook (siehe dort), keine neue
// Von-Grund-auf-xlsx-Schreiblogik. Betreuungsuebersicht_blank.xlsx hat keine Formelzellen im
// Datenbereich (reine Werteliste), daher kein Formel-Vermeidungsmuster wie bei Finanzen noetig.
window.__buExport=async function(){
  try{
    const res=await fetch('/api/templates/betreuungsuebersicht',{credentials:'same-origin'});
    if(!res.ok)throw new Error('Leere Vorlage konnte nicht geladen werden.');
    const buf=await res.arrayBuffer();
    const file=new File([buf],'Betreuungsuebersicht.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const book=await XLSX.workbook(file);
    const sh=book.sheets.find(s=>norm(s.name).includes('betreuungsubersicht'))||book.sheets[0];
    if(!sh?.path)throw new Error('Tabellenblatt wurde in der Vorlage nicht gefunden.');
    const source=await book.archive.read(sh.path);
    if(!source)throw new Error('Tabellenblatt konnte nicht gelesen werden.');
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(source),'application/xml');
    if(doc.querySelector('parsererror'))throw new Error('XML der Vorlage ist ungültig.');
    const buWorkbookTitle=buScope==='archived'?'Übersicht über alle Betreuungen (Archiv)':'Übersicht über alle Betreuungen';
    phase4SetCell(doc,1,'A',buWorkbookTitle,false);
    phase4SetCell(doc,2,'B',new Date().toLocaleDateString('de-DE'),false);
    phase4SetCell(doc,3,'B',isoToGermanDate(buPeriodStart)+(buPeriodEnd?' – '+isoToGermanDate(buPeriodEnd):''),false);
    buItems.forEach((item,i)=>{
      const rn=6+i;
      const cols=[item.court,item.fileNumber,item.lastName,item.firstName,item.authority,item.preliminaryOrderDate,item.homePlacement,item.startDate,item.takeoverDate,item.nextAccountingDue,item.aenderungsart,item.uebergabeAn];
      cols.forEach((val,ci)=>phase4SetCell(doc,rn,String.fromCharCode(65+ci),val||'',false));
    });
    const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/,'');
    const replacements=new Map([[sh.path,new TextEncoder().encode(xml)]]);
    // Schriftart einheitlich Arial (Nutzerwunsch): die Kopfzeilen der Vorlage sind bereits Arial, die
    // per phase4SetCell erzeugten Datenzellen nutzen aber die Standard-Schrift (Calibri). Standard-
    // Schrift in styles.xml auf Arial umstellen -> die gesamte Tabelle ist einheitlich Arial.
    try{
      const stylesRaw=await book.archive.read('xl/styles.xml');
      if(stylesRaw){
        const stylesXml=new TextDecoder().decode(stylesRaw).replace(/<name val="Calibri"\s*\/>/g,'<name val="Arial" />').replace(/<scheme val="minor"\s*\/>/g,'');
        replacements.set('xl/styles.xml',new TextEncoder().encode(stylesXml));
      }
    }catch(_e){/* Schriftumstellung ist optional */}
    try{
      const wbRaw=await book.archive.read('xl/workbook.xml');
      if(wbRaw){
        const escAttr=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const tabName=(buScope==='archived'?'Betreuungen Archiv':'Betreuungen').slice(0,31);
        const oldName=String(sh.name||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const wbXml=new TextDecoder().decode(wbRaw).replace(new RegExp('(<sheet\\b[^>]*\\bname=")'+oldName+'("[^>]*/>)'),'$1'+escAttr(tabName)+'$2');
        replacements.set('xl/workbook.xml',new TextEncoder().encode(wbXml));
      }
    }catch(_e){/* Blattname ist optional */}
    const entries=[];
    for(const name of Object.keys(book.archive.entries)){const data=replacements.get(name)||await book.archive.read(name);if(data)entries.push({name,data})}
    const zip=phase4ZipStore(entries);
    const scopeLabel=buScope==='archived'?'Archiv':'Aktuell';
    const filename=(function(){var _b=`${fileTimestamp()} Betreuungsübersicht${buScope==='archived'?' Archiv':''}${(typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)?' '+OFFICE.name:''}.xlsx`;try{if(typeof window.__fnTplName==='function'){var _t=window.__fnTplName(buScope==='archived'?'betreuungsuebersichtArchivXlsx':'betreuungsuebersichtXlsx',{});if(_t)return _t+'.xlsx';}}catch(_e){}return _b;})().replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
    const url=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    toast('Betreuungsübersicht exportiert.');
  }catch(e){console.error(e);toast('Export fehlgeschlagen: '+(e.message||e));}
};

// PDF-Export (Nutzerwunsch): Querformat-A4-Tabelle mit denselben Spalten wie die Excel-Ansicht.
// Nutzt PDFLib (bereits eingebunden, siehe createLetterheadPdf). Kein Vorlagen-xlsx noetig.
function buPdfSafe(s){return (typeof pdfSafeText==='function')?pdfSafeText(String(s||'')):String(s||'').replace(/[^\x00-\xff]/g,'?');}
function buPdfClip(font,text,size,maxW){
  let t=String(text||'');
  if(font.widthOfTextAtSize(t,size)<=maxW)return t;
  while(t.length&&font.widthOfTextAtSize(t+'…',size)>maxW)t=t.slice(0,-1);
  return t+'…';
}
window.__buExportPdf=async function(){
  try{
    if(typeof PDFLib==='undefined'){toast('PDF-Bibliothek nicht verfügbar.');return}
    const pdf=await PDFLib.PDFDocument.create();
    const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const blue=PDFLib.rgb(.12,.31,.47),line=PDFLib.rgb(.78,.82,.86),head=PDFLib.rgb(.92,.95,.98);
    const PW=841.89,PH=595.28,mx=28;
    // Breitere Spalten (nutzen die volle Seitenbreite ~786pt) + kuerzere Kopf-Labels, damit Inhalte
    // nicht mehr abgeschnitten werden. Lange Werte werden auf 2 Zeilen umgebrochen statt mit "…"
    // gekappt (Nutzerbericht "Inhalte abgeschnitten und unlesbar").
    const cols=[
      {h:'Gericht',w:104,k:'court'},{h:'Aktenzeichen',w:64,k:'fileNumber'},
      {h:'Name',w:60,k:'lastName'},{h:'Vorname',w:54,k:'firstName'},{h:'Betr.-Behörde',w:104,k:'authority'},
      {h:'Einstw. AO',w:52,k:'preliminaryOrderDate'},{h:'Heim',w:64,k:'homePlacement'},
      {h:'Beginn',w:48,k:'startDate'},{h:'Übernahme',w:56,k:'takeoverDate'},{h:'Abrechnung',w:58,k:'nextAccountingDue'},
      {h:'Änderungsart',w:60,k:'aenderungsart'},{h:'Übergabe an',w:60,k:'uebergabeAn'}
    ];
    const fs=7,lineH=8;
    const totalW=cols.reduce((a,c)=>a+c.w,0);
    // bis 2 Zeilen umbrechen; ein zu langes Einzelwort wird als letzter Ausweg gekappt
    const wrap2=(font,text,w)=>{const ls=(typeof pdfWrap==='function'?pdfWrap(String(text||''),font,fs,w-4):[String(text||'')]);if(ls.length<=2)return ls.length?ls:[''];return [ls[0],buPdfClip(font,ls.slice(1).join(' '),fs,w-4)];};
    let page,y;
    function newPage(){
      page=pdf.addPage([PW,PH]);
      const buFirma=(typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)?String(OFFICE.name):'';
      page.drawText(buPdfSafe('Betreuungsübersicht'+(buFirma?' '+buFirma:'')+(buScope==='archived'?' (Archiv)':'')),{x:mx,y:PH-34,size:13,font:bold,color:blue});
      // Fußzeile: nur Firmenname (Nutzerwunsch) - der Titel oben trägt bereits "Betreuungsübersicht"/(Archiv).
      if(buFirma)page.drawText(buPdfSafe(buFirma),{x:mx,y:20,size:7.5,font:reg,color:PDFLib.rgb(.5,.55,.6)});
      const range=isoToGermanDate(buPeriodStart)+(buPeriodEnd?' – '+isoToGermanDate(buPeriodEnd):'');
      page.drawText(buPdfSafe('Meldezeitraum: '+range+'   ·   Erstellt: '+new Date().toLocaleDateString('de-DE')),{x:mx,y:PH-48,size:8,font:reg,color:PDFLib.rgb(.35,.42,.47)});
      y=PH-62;
      // Kopfzeile (bis 2 Zeilen)
      const headLines=cols.map(c=>wrap2(bold,c.h,c.w));const headMax=Math.max(...headLines.map(l=>l.length));const headH=6+headMax*lineH;
      page.drawRectangle({x:mx,y:y-headH+4,width:totalW,height:headH,color:head});
      let x=mx;
      cols.forEach((c,ci)=>{headLines[ci].forEach((l,li)=>page.drawText(buPdfSafe(l),{x:x+2,y:y-6-li*lineH,size:fs,font:bold,color:blue}));x+=c.w});
      y-=headH+2;
    }
    newPage();
    buItems.forEach(item=>{
      const cellLines=cols.map(c=>wrap2(reg,item[c.k],c.w));
      const maxLines=Math.max(1,...cellLines.map(l=>l.length));
      const rowH=6+maxLines*lineH;
      if(y<mx+rowH){newPage();}
      let x=mx;
      cols.forEach((c,ci)=>{cellLines[ci].forEach((l,li)=>page.drawText(buPdfSafe(l),{x:x+2,y:y-8-li*lineH,size:fs,font:reg}));x+=c.w});
      page.drawLine({start:{x:mx,y:y-rowH+3},end:{x:mx+totalW,y:y-rowH+3},thickness:.4,color:line});
      y-=rowH;
    });
    if(!buItems.length)page.drawText(buPdfSafe('Keine Fälle vorhanden.'),{x:mx,y:y-9,size:8,font:reg});
    const bytes=await pdf.save({useObjectStreams:false});
    const filename=(function(){var _b=`${fileTimestamp()} Betreuungsübersicht${buScope==='archived'?' Archiv':''}${(typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)?' '+OFFICE.name:''}.pdf`;try{if(typeof window.__fnTplName==='function'){var _t=window.__fnTplName(buScope==='archived'?'betreuungsuebersichtArchivPdf':'betreuungsuebersichtPdf',{});if(_t)return _t+'.pdf';}}catch(_e){}return _b;})().replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    toast('Betreuungsübersicht als PDF exportiert.');
  }catch(e){console.error(e);toast('PDF-Export fehlgeschlagen: '+(e.message||e));}
};

function betreuungsuebersichtTriggerHTML(){
  // Nutzerwunsch: das bisherige Icon (Haekchen-auf-Dokument) ist identisch mit dem Aufgaben-Icon -
  // hier durch ein eindeutiges Balkendiagramm-Icon ersetzt (passt inhaltlich zur zusammenfassenden
  // Halbjahresuebersicht, kollidiert mit keinem anderen Sidebar-Icon).
  return `<button type="button" class="service-accounts-btn no-print" data-betreuungsuebersicht-menu onclick="window.openBetreuungsuebersichtModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg></span><span>Betreuungsübersicht</span></span> <span class="ai-status-indicator" data-betreuungsuebersicht-count title="Veränderungen im aktuellen Halbjahr">•</span></button>`;
}

function installBetreuungsuebersichtMenu(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    const existing=box.querySelector('[data-betreuungsuebersicht-menu]');
    if(existing)return;
    box.insertAdjacentHTML('beforeend',betreuungsuebersichtTriggerHTML());
  });
}

window.addEventListener('appLoginReady',()=>{
  installBetreuungsuebersichtMenu();
});


let buMobile=null;
async function buMobileOpen(){const C=window.__mobileCompletion;if(!C?.active())return false;
 if(buMobile?.state.guard&&!buMobile.state.guard.released){buMobile.state.pending=true;return true}
 if(!buMobile)buMobile=C.collection({id:'supervision',title:'Betreuungsübersicht',rowKind:'person',tabs:()=>[['active','Aktuell'],...((window.isBueroLocalMode?.())?[]:[['archived','Archiv']])].map(([value,label])=>({label,selected:buScope===value,onClick:()=>{buScope=value;buMobile.state.screen='list';buMobileOpen()}})),subtitle:()=>`${buScope==='archived'?'Archiv':'Aktuelle Fälle'} · ${buPeriodStart} – ${buPeriodEnd}`,unit:'Fällen',records:()=>buItems.map(r=>({id:r.caseId,raw:r,title:[r.firstName,r.lastName].filter(Boolean).join(' ')||r.caseId,meta:[r.court,r.fileNumber,r.aenderungsart].filter(Boolean).join(' · '),entries:[['Amts-/Betreuungsgericht',r.court],['Aktenzeichen',r.fileNumber],['Vorname',r.firstName],['Nachname',r.lastName],['Betreuungsbehörde',r.authority],['Einstweilige Anordnung',r.preliminaryOrderDate],['Heimunterbringung',r.homePlacement],['Beginn',r.startDate],['Übernahme',r.takeoverDate],['Abrechnung',r.nextAccountingDue],['Änderungsart',r.aenderungsart],['Übergabe an',r.uebergabeAn]]})),filters:[{key:'court',label:'Gericht',options:()=>[...new Set(buItems.map(r=>r.court).filter(Boolean))],match:(r,v)=>r.raw.court===v},{key:'change',label:'Änderungsart',options:AENDERUNGSART_OPTIONS.filter(Boolean),match:(r,v)=>r.raw.aenderungsart===v},{key:'home',label:'Heimunterbringung',options:()=>[...new Set(buItems.map(r=>r.homePlacement).filter(Boolean))],match:(r,v)=>r.raw.homePlacement===v}],
 edit:r=>({title:'Meldeangaben bearbeiten',fields:[{key:'aenderungsart',label:'Änderungsart',options:AENDERUNGSART_OPTIONS},{key:'uebergabeAn',label:'Übergabe an'}],values:r.raw,commit:async v=>{await window.__buSaveValues({...v,caseId:r.id,periodStart:buPeriodStart});Object.assign(buItems.find(x=>x.caseId===r.id),v)}}),
 tools:api=>[{label:'Meldezeitraum und Ansicht',onClick:()=>{const b=C.node('div');const from=C.input(b,{label:'Meldezeitraum von',type:'date'},buPeriodStart),to=C.input(b,{label:'Meldezeitraum bis',type:'date'},buPeriodEnd),scope=C.input(b,{label:'Ansicht',options:[['active','Aktuelle Fälle'],...((window.isBueroLocalMode?.())?[]:[['archived','Archiv']])]},buScope);window.__mobileUI.openFilter({title:'Meldezeitraum',content:b,onApply:()=>{if(!from.value||!to.value||to.value<from.value){toast('Bitte einen gültigen Meldezeitraum wählen.');return}buPeriodStart=from.value;buPeriodEnd=to.value;buScope=scope.value;window.__mobileUI.closeSheet();api.state.screen='list';buMobileOpen()},applyLabel:'Anwenden'})}},{label:'Als Excel exportieren',onClick:()=>window.__buExport()},{label:'Als PDF exportieren',onClick:()=>window.__buExportPdf()},{label:'Aktualisieren',onClick:()=>buMobileOpen()}]});
 buMobile.render();const root=buMobile.state.view.root;try{let result;if(window.isBueroLocalMode?.())result={items:buLocalItemsFor(buPeriodStart,buScope)};else{const res=await fetch(`/api/betreuungsuebersicht?periodStart=${encodeURIComponent(buPeriodStart)}&scope=${buScope}`,{credentials:'same-origin'});if(!res.ok)throw new Error('Betreuungsübersicht konnte nicht geladen werden.');result=await res.json()}if(!root.isConnected)return true;buItems=result.items||[];buMobile.render()}catch(e){if(root.isConnected){const hint=C.node('p','mc-error',e.message);hint.append(C.button({label:'Erneut laden',onClick:()=>buMobileOpen()}));buMobile.state.view.content.prepend(hint)}}return true;
}
})();
