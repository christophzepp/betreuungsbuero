
(function(){
'use strict';
/* Nutzerwunsch Runde 8: kombinierte "Büroverwaltung"-Excel (Finanzen/Ausgangsrechnungen/
   Fahrtkostennachweis/Betreuungsübersicht als eigene Sheets EINER Arbeitsmappe statt vier
   getrennter Dateien), unter Sicherung im Seitenmenü, mit rotem/grünem Download-Indikator wie bei
   den anderen Sicherungs-Einträgen (gleiches sync-status-Klassen/sync-mark-Muster wie v96SetButtonState,
   html:6858 - hier eigenständig nachgebaut statt v96UpdateSyncIndicators() mitzunutzen, da dessen
   Hash-/Pending-Logik an die case-lokale Stammdaten-Archive-Struktur gebunden ist, während die
   Büroverwaltung büroweite Serverdaten aus vier unabhängigen, jeweils in eigener IIFE gekapselten
   Modulen zusammenführt und daher ihre eigenen Datenzugriffe/Hash-Berechnung braucht).

   Kombinierte Vorlage (server/templates/Buerverwaltung_blank.xlsx) wurde EINMALIG offline aus den
   vier bestehenden Einzel-Vorlagen zusammengesetzt (siehe scratchpad/build_combined_template.py) -
   ein Laufzeit-Merge mehrerer .xlsx-Archive würde eine styles.xml-Neuindizierung über vier
   unterschiedliche cellXfs-Tabellen hinweg erfordern (unnötig riskant für reine Formatierung, siehe
   Recherche vor dieser Änderung). XLSX.workbook() ist bereits sheet-anzahl-agnostisch (iteriert
   generisch über <sheet>-Elemente), phase4SetCell/phase4ZipStore brauchen daher KEINE Änderung -
   lediglich eine größere replacements-Map (vier Einträge statt einem) im finalen Zusammenbau. */

const HASH_KEY='betreuungsbuero.buerverwaltungExcelHash.v1';
const FREQUENZ_LABELS={monatlich:'Monatlich',jaehrlich:'Jährlich',halbjaehrlich:'Halbjährlich',einmalig:'Einmalig'};

function isoToGermanDateLocal(iso){
  if(!iso)return '';
  const parts=String(iso).split('-');
  return parts.length===3?`${parts[2]}.${parts[1]}.${parts[0]}`:iso;
}
// Fahrtkostennachweis-Datumswerte werden ueber __dateFieldValue tatsaechlich immer im deutschen
// Format (TT.MM.JJJJ) gespeichert, NICHT ISO - ein reines slice(0,4) auf den Rohwert (wie zuvor an
// beiden Stellen unten verwendet) traf daher nie das Jahr, sondern "TT." und filterte dadurch JEDE
// Fahrt aus dem Export heraus. Gefunden beim Verifizieren des neuen Lokal-Modus-Excel-Rundlaufs
// (Runde 10) - betrifft identisch auch den Online-Modus, da dieselbe Speicherfunktion beide Modi
// bedient. Robuste Extraktion ueber die letzten 4 Ziffern, analog zu tripYear() in mileage-script-v1.
function mileageTripYearLocal(datum){
  const m=/(\d{4})/.exec(String(datum||''));
  return m?m[1]:'';
}
// Duplikat von deDateSortKey (mileage-script-v1) - dort IIFE-privat, hier eigenstaendig
// nachgebaut statt das bereits verifizierte Skript dort anzufassen (gleiches Muster wie kontoLabel()
// in finance-belege-script-v1).
function deDateSortKeyLocal(datum){
  const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(datum||''));
  return m?`${m[3]}${m[2].padStart(2,'0')}${m[1].padStart(2,'0')}`:String(datum||'');
}
function currentHalfYearStartLocal(){
  const now=new Date(),month=now.getMonth();
  return `${now.getFullYear()}-${month<6?'01':'07'}-01`;
}
async function fetchJsonSafe(url){
  try{const res=await fetch(url,{credentials:'same-origin'});if(!res.ok)return null;return await res.json()}
  catch(_e){return null}
}
async function loadAllBueroData(){
  // Die zeitabhängige Betreuungsübersicht bleibt absichtlich eine eigene
  // Anfrage. Die sieben stabilen Büroquellen kommen bevorzugt aus der
  // Sammelroute; ältere Serverstände fallen ohne Datenverlust auf die
  // Einzelrouten zurück. Authentifizierungsfehler lösen keinen Rückfall aus.
  const overviewPromise=fetchJsonSafe(
    `/api/betreuungsuebersicht?periodStart=${encodeURIComponent(currentHalfYearStartLocal())}&scope=active`
  );
  let bundle=null;
  try{
    const response=await fetch('/api/office-profile/load',{credentials:'same-origin'});
    if(response.status===401||response.status===403){
      const authError=new Error('Keine Berechtigung, die Bürodaten zu laden.');
      authError.noBundleFallback=true;
      throw authError;
    }
    if(response.ok){
      const candidate=await response.json();
      const required=['finance','invoices','vehicles','trips','profile','bankAccounts','employees'];
      if(candidate&&typeof candidate==='object'
        &&required.every(key=>Object.prototype.hasOwnProperty.call(candidate,key))){
        bundle=candidate;
      }
    }
  }catch(error){
    if(error&&error.noBundleFallback)throw error;
    bundle=null;
  }
  if(!bundle){
    const [finance,invoices,vehicles,trips,profile,bankAccounts,employees]=await Promise.all([
      fetchJsonSafe('/api/finance/entries'),
      fetchJsonSafe('/api/invoices'),
      fetchJsonSafe('/api/mileage/vehicles'),
      fetchJsonSafe('/api/mileage/trips'),
      fetchJsonSafe('/api/office-profile'),
      fetchJsonSafe('/api/office-profile/bank-accounts'),
      fetchJsonSafe('/api/office-profile/employees')
    ]);
    bundle={finance,invoices,vehicles,trips,profile,bankAccounts,employees};
  }
  const overviewData=await overviewPromise;
  return {
    financeEntries:bundle.finance?.entries||[],
    invoiceEntries:bundle.invoices?.invoices||[],
    vehicles:bundle.vehicles?.vehicles||[],
    trips:bundle.trips?.trips||[],
    buItems:overviewData?.items||[],
    officeProfile:bundle.profile?.profile||null,
    officeBankAccounts:bundle.bankAccounts?.bankAccounts||[],
    officeEmployees:bundle.employees?.employees||[]
  };
}
/* Der Außendienst-Snapshot (Block aussendienst-1-v1) braucht dieselbe Zusammenstellung - dieser
   Block ist eine IIFE, daher expliziter Export. Ohne ihn lief die dortige Prüfung
   `typeof loadAllBueroData==='function'` ins Leere und die Datei reiste OHNE Finanzen,
   Fahrtenbuch, Bürostammdaten und Mitarbeitende (im Praxistest am 21.07. aufgefallen). */
window.loadAllBueroData=loadAllBueroData;
// Einfacher, nicht-kryptografischer Streu-Hash ueber die Rohdaten - reicht als Aenderungserkennung
// fuer den Downloaded/Nicht-mehr-aktuell-Indikator, gleiche Absicht wie das bestehende
// v96StableHash-Muster fuer die JSON-Datensicherung, nur ueber andere Quelldaten.
function stableHashOf(data){
  const json=JSON.stringify(data);
  let h=0;
  for(let i=0;i<json.length;i++)h=(h*31+json.charCodeAt(i))|0;
  return String(h);
}

// Baut nur die rohen ZIP-Bytes der kombinierten Arbeitsmappe (ohne Download/Indikator-Nebeneffekte)
// - eigenständig aufrufbar, damit downloadAllCasesZip() (Komplettsicherung) dieselbe Logik
// mitnutzen kann, ohne den eigentlichen Download-/Indikator-Ablauf von __buerverwaltungExport zu
// duplizieren (Nutzerwunsch: "füge zudem die Sicherung der Büroverwaltungs-Excel in die
// Gesamtsicherung (ZIP) mit ein").
// dataOverride (Nutzerwunsch Runde 10): erlaubt buero-local-mode-script-v1, dieselbe Zellbefuellung
// mit lokal (statt per REST) geladenen Daten wiederzuverwenden, ohne die Fuellogik zu duplizieren.
async function buildBuerverwaltungZip(dataOverride){
    const data=dataOverride||await loadAllBueroData();
    const res=await fetch('/api/templates/buerverwaltung',{credentials:'same-origin'});
    if(!res.ok)throw new Error('Kombinierte Vorlage konnte nicht geladen werden.');
    const buf=await res.arrayBuffer();
    const file=new File([buf],'Buerverwaltung.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const book=await XLSX.workbook(file);
    const findSheet=(needle)=>book.sheets.find(s=>norm(s.name).includes(needle));
    const replacements=new Map();
    const readDoc=async(sh)=>{
      const source=await book.archive.read(sh.path);
      if(!source)throw new Error('Tabellenblatt konnte nicht gelesen werden.');
      const doc=new DOMParser().parseFromString(new TextDecoder().decode(source),'application/xml');
      if(doc.querySelector('parsererror'))throw new Error('XML eines Tabellenblatts ist ungültig.');
      return doc;
    };
    const stashDoc=(sh,doc)=>{
      const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/,'');
      replacements.set(sh.path,new TextEncoder().encode(xml));
    };

    const financeSheet=findSheet('finanzen');
    if(financeSheet?.path){
      const doc=await readDoc(financeSheet);
      phase4SetCell(doc,2,'B',new Date().toLocaleDateString('de-DE'),false);
      const writeBlock=(rows,startRow,maxRow,cols)=>{
        rows.slice(0,maxRow-startRow+1).forEach((e,i)=>{
          const rn=startRow+i;
          cols.forEach(colInfo=>phase4SetCell(doc,rn,colInfo.col,colInfo.value(e)||'',false));
        });
      };
      writeBlock(data.financeEntries.filter(e=>e.kind==='ausgabe'&&e.frequenz!=='einmalig'),6,20,[
        {col:'A',value:e=>e.posten},{col:'B',value:e=>e.partner},{col:'C',value:e=>FREQUENZ_LABELS[e.frequenz]},
        {col:'D',value:e=>e.summeGesamt},{col:'E',value:e=>e.summeMonatlich}
      ]);
      writeBlock(data.financeEntries.filter(e=>e.kind==='einnahme'&&e.frequenz!=='einmalig'),6,18,[
        {col:'I',value:e=>e.posten},{col:'J',value:e=>e.partner},{col:'K',value:e=>FREQUENZ_LABELS[e.frequenz]},
        {col:'L',value:e=>e.summeGesamt},{col:'M',value:e=>e.summeMonatlich}
      ]);
      writeBlock(data.financeEntries.filter(e=>e.kind==='ausgabe'&&e.frequenz==='einmalig'),29,43,[
        {col:'A',value:e=>e.posten},{col:'B',value:e=>e.partner},{col:'C',value:e=>FREQUENZ_LABELS[e.frequenz]},
        {col:'D',value:e=>e.summeGesamt},{col:'E',value:e=>e.datum}
      ]);
      writeBlock(data.financeEntries.filter(e=>e.kind==='einnahme'&&e.frequenz==='einmalig'),29,43,[
        {col:'I',value:e=>e.posten},{col:'J',value:e=>e.partner},{col:'K',value:e=>FREQUENZ_LABELS[e.frequenz]},
        {col:'L',value:e=>e.summeGesamt},{col:'M',value:e=>e.datum}
      ]);
      stashDoc(financeSheet,doc);
    }

    const invoiceSheet=findSheet('ausgangsrechnungen');
    if(invoiceSheet?.path){
      if(data.invoiceEntries.length>999)throw new Error('Zu viele Rechnungen für die Vorlage (max. 999).');
      const doc=await readDoc(invoiceSheet);
      data.invoiceEntries.forEach((inv,i)=>{
        const rn=2+i;
        const cols=[inv.reDatum,inv.reNummer,inv.empfaenger,inv.verwendungszweck,inv.caseLabel,inv.rechnungszeitraum,inv.summe,inv.eingangDatum,inv.eingangsbetrag];
        cols.forEach((val,ci)=>phase4SetCell(doc,rn,String.fromCharCode(65+ci),val==null?'':val,false));
      });
      stashDoc(invoiceSheet,doc);
    }

    // Fahrtkostennachweis-Sheet ist im Original je Fahrzeug/Jahr gedacht (siehe window.__mileageExport)
    // - fuer die Uebersicht hier bewusst auf ALLE Fahrzeuge des laufenden Jahres zusammengefasst
    // (Kennzeichen als Praefix in der Fahranlass-Spalte), max. 60 Zeilen wie die Vorlage vorgibt.
    // Die volle, unverkuerzte Detailsicht je Fahrzeug/Jahr bleibt ueber den bestehenden Einzelexport
    // im Fahrtkostennachweis-Modul selbst erreichbar.
    const mileageSheet=findSheet('fahrtkostennachweis');
    if(mileageSheet?.path){
      const year=String(new Date().getFullYear());
      const vehicleById=new Map(data.vehicles.map(v=>[v.id,v]));
      const trips=data.trips.filter(t=>mileageTripYearLocal(t.datum)===year).sort((a,b)=>deDateSortKeyLocal(a.datum).localeCompare(deDateSortKeyLocal(b.datum))).slice(0,60);
      const doc=await readDoc(mileageSheet);
      phase4SetCell(doc,2,'B','Alle Fahrer/innen (Übersicht)',false);
      phase4SetCell(doc,3,'B','Alle Fahrzeuge',false);
      phase4SetCell(doc,5,'B',year,false);
      trips.forEach((t,i)=>{
        const rn=8+i;
        const vehicle=vehicleById.get(t.vehicleId);
        const fahranlass=(vehicle?.kennzeichen?`[${vehicle.kennzeichen}] `:'')+(t.fahranlass||'');
        const cols=[i+1,t.datum,fahranlass,t.startAdresse,t.zielAdresse,t.kilometer,t.erstattungsbetrag];
        cols.forEach((val,ci)=>phase4SetCell(doc,rn,String.fromCharCode(65+ci),val==null?'':val,false));
      });
      stashDoc(mileageSheet,doc);
    }

    const buSheet=findSheet('betreuungsubersicht');
    if(buSheet?.path){
      const doc=await readDoc(buSheet);
      phase4SetCell(doc,2,'B',new Date().toLocaleDateString('de-DE'),false);
      phase4SetCell(doc,3,'B',isoToGermanDateLocal(currentHalfYearStartLocal()),false);
      data.buItems.forEach((item,i)=>{
        const rn=6+i;
        const cols=[item.court,item.fileNumber,item.lastName,item.firstName,item.authority,item.preliminaryOrderDate,item.homePlacement,item.startDate,item.takeoverDate,item.nextAccountingDue,item.aenderungsart,item.uebergabeAn];
        cols.forEach((val,ci)=>phase4SetCell(doc,rn,String.fromCharCode(65+ci),val||'',false));
      });
      stashDoc(buSheet,doc);
    }

    // Nutzerwunsch Runde 11: Buerostammdaten als 5. Sheet - feste Zeilenpositionen, exakt
    // spiegelbildlich zum Leser in buero-local-mode-script-v1 (importBueroverwaltungWorkbook) und
    // dem Vorlagen-Aufbau in scratchpad/add_buerostammdaten_sheet.py.
    const officeSheet=findSheet('burostammdaten')||findSheet('burostamm');
    if(officeSheet?.path){
      const doc=await readDoc(officeSheet);
      const p=data.officeProfile||{};
      phase4SetCell(doc,2,'B',new Date().toLocaleDateString('de-DE'),false);
      const fieldRows=[[4,'companyName'],[5,'salutation'],[6,'firstName'],[7,'lastName'],[8,'street'],[9,'postalCode'],[10,'city'],[11,'country'],[12,'phone'],[13,'mobile'],[14,'email'],[15,'fax'],[16,'website'],[17,'taxNumber'],[18,'vatId']];
      fieldRows.forEach(([row,key])=>phase4SetCell(doc,row,'B',p[key]||'',false));
      (data.officeBankAccounts||[]).slice(0,20).forEach((b,i)=>{
        const rn=22+i;
        [[b.bankName,'A'],[b.iban,'B'],[b.bic,'C'],[b.accountHolder,'D'],[b.accountType,'E']].forEach(([val,col])=>phase4SetCell(doc,rn,col,val||'',false));
      });
      (data.officeEmployees||[]).slice(0,20).forEach((e,i)=>{
        const rn=45+i;
        [[e.firstName,'A'],[e.lastName,'B'],[e.role,'C'],[e.email,'D'],[e.phone,'E']].forEach(([val,col])=>phase4SetCell(doc,rn,col,val||'',false));
      });
      stashDoc(officeSheet,doc);
    }

    const entries=[];
    for(const name of Object.keys(book.archive.entries)){
      const bytes=replacements.get(name)||await book.archive.read(name);
      if(bytes)entries.push({name,data:bytes});
    }
    const zip=phase4ZipStore(entries);
    return {zip,data};
}
window.__buerverwaltungBuildZip=buildBuerverwaltungZip;
window.__buerverwaltungBuildZipFromData=buildBuerverwaltungZip;

window.__buerverwaltungExport=async function(){
  try{
    const {zip,data}=await buildBuerverwaltungZip();
    const filename=`Buerverwaltung_${new Date().toISOString().slice(0,10)}.xlsx`;
    const url=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    try{localStorage.setItem(HASH_KEY,stableHashOf(data))}catch(_e){}
    updateBuerverwaltungIndicator('excel','green');
    toast('Büroverwaltung-Excel exportiert.');
  }catch(e){
    console.error(e);
    toast('Export fehlgeschlagen: '+(e.message||e));
  }
};

// Nutzerwunsch Runde 8 ("ODS wird immer noch nicht 1 zu 1 nachgebaut"): die vier Büroorganisation-
// Module hatten bisher UEBERHAUPT keine ODS-Ausgabe (nur die vier Einzel-Excel-Exporte). Nutzt
// dieselbe rowsToOdsMulti()-Mehrblatt-Infrastruktur wie die neue Stammdaten-ODS (siehe
// csv-ods-export-script-v1) - eigene, einfache Tabellen-Spalten je Modul statt Zellposition-
// genauer Vorlagen-Befuellung, da es hierfuer keine feste Excel-Zellstruktur nachzubilden gibt,
// die ueber die bereits vorhandenen vier Einzel-Excel-Exporte hinausgeht.
const HASH_KEY_ODS='betreuungsbuero.buerverwaltungOdsHash.v1';
function buildBuerverwaltungOdsSheets(data){
  const financeRows=[['Art','Posten','Partner','Frequenz','Summe gesamt','Summe monatlich','Datum']];
  for(const e of data.financeEntries){
    financeRows.push([e.kind==='ausgabe'?'Ausgabe':'Einnahme',e.posten,e.partner,FREQUENZ_LABELS[e.frequenz]||e.frequenz,e.summeGesamt,e.summeMonatlich,e.datum]);
  }
  const invoiceRows=[['RE-Datum','RE-Nummer','Rechnungsempfänger','Verwendungszweck','Fall','Zeitraum','Summe in €','Eingang','Eingangsbetrag in €']];
  for(const inv of data.invoiceEntries){
    invoiceRows.push([inv.reDatum,inv.reNummer,inv.empfaenger,inv.verwendungszweck,inv.caseLabel,inv.rechnungszeitraum,inv.summe,inv.eingangDatum,inv.eingangsbetrag]);
  }
  const year=String(new Date().getFullYear());
  const vehicleById=new Map(data.vehicles.map(v=>[v.id,v]));
  const mileageRows=[['Datum','Fahrzeug','Fahranlass','Startadresse','Zieladresse','Km','Erstattung in €']];
  for(const t of data.trips.filter(t=>mileageTripYearLocal(t.datum)===year).sort((a,b)=>deDateSortKeyLocal(a.datum).localeCompare(deDateSortKeyLocal(b.datum)))){
    mileageRows.push([t.datum,vehicleById.get(t.vehicleId)?.kennzeichen||'',t.fahranlass,t.startAdresse,t.zielAdresse,t.kilometer,t.erstattungsbetrag]);
  }
  const buRows=[['Amts-/Betreuungsgericht','Aktenzeichen','Name','Vorname','Betreuungsbehörde','Einstw. Anordnung','Heimunterbringung','Beginn','Übernahme','Abrechnung','Änderungsart','Übergabe an']];
  for(const item of data.buItems){
    buRows.push([item.court,item.fileNumber,item.lastName,item.firstName,item.authority,item.preliminaryOrderDate,item.homePlacement,item.startDate,item.takeoverDate,item.nextAccountingDue,item.aenderungsart,item.uebergabeAn]);
  }
  return [
    {name:'Finanzen',rows:financeRows},
    {name:'Ausgangsrechnungen',rows:invoiceRows},
    {name:'Fahrtkostennachweis',rows:mileageRows},
    {name:'Betreuungsübersicht',rows:buRows}
  ];
}
window.__buerverwaltungExportOds=async function(){
  try{
    const data=await loadAllBueroData();
    const bytes=rowsToOdsMulti(buildBuerverwaltungOdsSheets(data));
    const filename=`Buerverwaltung_${new Date().toISOString().slice(0,10)}.ods`;
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.oasis.opendocument.spreadsheet'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    try{localStorage.setItem(HASH_KEY_ODS,stableHashOf(data))}catch(_e){}
    updateBuerverwaltungIndicator('ods','green');
    toast('Büroverwaltung-ODS exportiert.');
  }catch(e){
    console.error(e);
    toast('Export fehlgeschlagen: '+(e.message||e));
  }
};

const BUERVERWALTUNG_INDICATOR_KINDS={
  excel:{attr:'data-buerverwaltung-excel-sync',label:'Büroorganisation (Excel)',hashKey:HASH_KEY},
  ods:{attr:'data-buerverwaltung-ods-sync',label:'Büroverwaltung (ODS)',hashKey:HASH_KEY_ODS}
};
function updateBuerverwaltungIndicator(kind,state){
  const cfg=BUERVERWALTUNG_INDICATOR_KINDS[kind];
  document.querySelectorAll(`[${cfg.attr}]`).forEach(b=>{
    b.classList.remove('sync-status-red','sync-status-green','sync-status-neutral');
    b.classList.add('sync-status-'+(state||'neutral'));
    const mark=state==='red'?'!':state==='green'?'✓':'•';
    b.innerHTML=`<span>${cfg.label}</span><span class="sync-mark">${mark}</span>`;
  });
}

async function refreshBuerverwaltungIndicator(){
  if(window.__appMode!=='online')return;
  const savedExcel=localStorage.getItem(HASH_KEY),savedOds=localStorage.getItem(HASH_KEY_ODS);
  if(!savedExcel)updateBuerverwaltungIndicator('excel','neutral');
  if(!savedOds)updateBuerverwaltungIndicator('ods','neutral');
  if(!savedExcel&&!savedOds)return;
  const data=await loadAllBueroData();
  const currentHash=stableHashOf(data);
  if(savedExcel)updateBuerverwaltungIndicator('excel',currentHash===savedExcel?'green':'red');
  if(savedOds)updateBuerverwaltungIndicator('ods',currentHash===savedOds?'green':'red');
}

// Nutzerwunsch: die Gesamtsicherung soll den "Büroorganisation (Excel)"-Indikator online genauso auf
// grün+Haken schalten wie ein direkter Büroorganisation-Export. Speichert denselben Hash wie
// refreshBuerverwaltungIndicator vergleicht (bleibt daher über Reloads grün, bis sich die Daten
// wieder ändern).
window.__markBuerverwaltungExcelSynced=async function(){
  if(window.__appMode!=='online')return;
  try{const data=await loadAllBueroData();localStorage.setItem(HASH_KEY,stableHashOf(data))}catch(_e){}
  updateBuerverwaltungIndicator('excel','green');
};

function installBuerverwaltungButton(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    const body=box.querySelector('.backup-status-body');
    if(!body)return;
    const gesamtBtn=[...body.querySelectorAll('button')].find(x=>x.textContent.includes('Gesamtsicherung (ZIP)'));
    let anchor=gesamtBtn;
    if(!body.querySelector('[data-buerverwaltung-excel-sync]')){
      const b=document.createElement('button');
      b.type='button';b.dataset.buerverwaltungExcelSync='1';b.onclick=()=>window.__buerverwaltungExport();
      if(anchor)anchor.insertAdjacentElement('afterend',b);else body.appendChild(b);
      anchor=b;
    }else anchor=body.querySelector('[data-buerverwaltung-excel-sync]');
    // Nutzerwunsch Runde 13: die separate "Büroverwaltung (ODS)"-Schaltflaeche wird NICHT mehr in
    // der Sidebar installiert (redundant zur Excel-Variante, wirkte als "unerwuenschtes Feld").
    // Falls ein frueher gerendertes ODS-Button-Element noch im DOM haengt (z. B. vor diesem Update),
    // wird es hier einmalig entfernt.
    const legacyOds=body.querySelector('[data-buerverwaltung-ods-sync]');if(legacyOds)legacyOds.remove();
  });
  if(!localStorage.getItem(HASH_KEY))updateBuerverwaltungIndicator('excel','neutral');
}

window.addEventListener('appLoginReady',(e)=>{
  if(e.detail.mode!=='online')return;
  installBuerverwaltungButton();
  refreshBuerverwaltungIndicator();
});
setInterval(()=>{if(window.__appMode==='online')refreshBuerverwaltungIndicator()},60000);
})();
