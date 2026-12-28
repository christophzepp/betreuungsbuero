
(function(){
'use strict';
/* Nutzerwunsch Runde 10: das gesamte Buerorganisations-Modul (Finanzen inkl. Detailliste,
   Ausgangsrechnungen, Fahrtkostennachweis, Betreuungsuebersicht) soll auch im Lokal-Modus nutzbar
   sein - dort OHNE Server-Datenbank, Speicherung ausschliesslich ueber die bereits bestehende
   kombinierte Buerverwaltung.xlsx (siehe buerverwaltung-export-script-v1) + localStorage als
   Zwischenspeicher, exakt analog zum bestehenden Fall-Import/-Export im Lokal-Modus. Original-
   Belegdateien (Kontoauszuege/Rechnungen der Finanzen-Detailliste) werden dabei NIE dauerhaft
   gespeichert (weder localStorage noch Excel) - dasselbe Datenschutzprinzip wie die bestehende
   Rechnungslegung (state.accounting): nur abgeleitete Buchungsdaten ueberleben einen Fallwechsel,
   Original-Bytes leben ausschliesslich als Session-Objekte und sind nach einem Neuladen weg. */

const BUERO_LOCAL_KEY='betreuungsbuero.bueroLocal.v1';
const FREQUENZ_LABELS_REV={'Monatlich':'monatlich','Jährlich':'jaehrlich','Halbjährlich':'halbjaehrlich','Einmalig':'einmalig'};

// Nutzerwunsch Runde 11: Buerostammdaten (Firmenname/Ansprechpartner/Adresse/Kontakt/Logo) sowie
// Bankverbindungen/Mitarbeitende als weitere lokale Datenbereiche - gleiches Schema wie das
// Server-Pendant (routes/office-profile.js), aber flach in localStorage abgelegt statt in einer DB.
// logoDataUrl liegt NUR lokal im Klartext (kein Verschluesselungs-Backend im Lokal-Modus vorhanden) -
// gleiches, bereits etabliertes Muster wie state.ui.aiDirect (jede/r Nutzer/in pflegt eigene
// Zugangsdaten lokal im eigenen Browser). Karten-/Navigationseinstellungen (Nutzerwunsch Runde 12)
// sind bewusst ein EIGENES emptyMapSettings()-Objekt statt eines Feldes in emptyOfficeProfile() -
// eigenstaendiges Modul, siehe map-settings-script-v1.
function emptyOfficeProfile(){
  return {companyName:'',salutation:'',firstName:'',lastName:'',academicDegree:'',street:'',postalCode:'',city:'',country:'',phone:'',mobile:'',email:'',fax:'',website:'',taxNumber:'',vatId:'',logoDataUrl:''};
}
// Nutzerwunsch Runde 14: liest den neuen #embeddedMapConfig-Block (siehe downloadAllCredentialsHTML,
// Hauptskript) - eine per "Zugangsdatenexport (HTML)" heruntergeladene, vorkonfigurierte Datei soll
// die Karten-Einstellungen beim ersten Öffnen (noch leerer localStorage) automatisch übernehmen,
// exakt nach demselben Muster wie readEmbeddedAIConfig/readEmbeddedSimpleFaxConfig/
// readEmbeddedEboConfig weiter oben im Hauptskript.
function readEmbeddedMapConfig(){
  try{return JSON.parse(document.getElementById('embeddedMapConfig')?.textContent||'{}')}catch(e){return {}}
}
function emptyMapSettings(){
  const e=readEmbeddedMapConfig();
  return {activeProvider:e.activeProvider||'osm',googleMapsApiKey:e.googleMapsApiKey||'',hereApiKey:e.hereApiKey||''};
}
function loadBueroLocal(){
  const empty={financeEntries:[],invoiceEntries:[],mileageVehicles:[],mileageTrips:[],mileageRates:[],buOverviewEntries:[],officeProfile:emptyOfficeProfile(),officeBankAccounts:[],officeEmployees:[],persons:[],mapSettings:emptyMapSettings(),inboxDocuments:[],kontaktmonitor:[],qualifikationen:{entries:{}},caseIntakes:[],stammdatenSuggestions:{},suggestionRegistry:{version:1,fields:{}},modeIntroSeen:{version:1,users:{}},aiChats:[],caseOuttakes:[],fileNameStyle:'',fileNameTemplates:{},subjectTemplates:{},downloadTarget:'',aiPromptPresets:{},aiPromptOverrides:{},defaultSendAccount:'',defaultCalendar:null,defaultTaskList:null,defaultFristCalendar:null,defaultFristTaskList:null,datenschutz:null,briefkopf:null,briefkopfEigen:null};
  try{
    const raw=localStorage.getItem(BUERO_LOCAL_KEY);
    const parsed=raw?JSON.parse(raw):null;
    if(!parsed||typeof parsed!=='object')return empty;
    return {
      financeEntries:Array.isArray(parsed.financeEntries)?parsed.financeEntries:[],
      invoiceEntries:Array.isArray(parsed.invoiceEntries)?parsed.invoiceEntries:[],
      mileageVehicles:Array.isArray(parsed.mileageVehicles)?parsed.mileageVehicles:[],
      mileageTrips:Array.isArray(parsed.mileageTrips)?parsed.mileageTrips:[],
      // Kilometersaetze (grosse Buero-Runde): das Fahrzeuge-Blatt der Buero-Excel fuehrt die
      // Satz-Historie - im Lokal-Modus leben sie hier (Import befuellt sie, Export liest sie).
      mileageRates:Array.isArray(parsed.mileageRates)?parsed.mileageRates:[],
      buOverviewEntries:Array.isArray(parsed.buOverviewEntries)?parsed.buOverviewEntries:[],
      officeProfile:{...emptyOfficeProfile(),...(parsed.officeProfile&&typeof parsed.officeProfile==='object'?parsed.officeProfile:{})},
      officeBankAccounts:Array.isArray(parsed.officeBankAccounts)?parsed.officeBankAccounts:[],
      officeEmployees:Array.isArray(parsed.officeEmployees)?parsed.officeEmployees:[],
      /* Personenregister (Etappe 2): reist in der Aussendienst-Datei mit - OHNE diesen
         Whitelist-Eintrag wuerde loadBueroLocal() die Liste still verwerfen (die bekannte
         Whitelist-Falle, siehe sicherungs-audit). */
      persons:Array.isArray(parsed.persons)?parsed.persons:[],
      mapSettings:{...emptyMapSettings(),...(parsed.mapSettings&&typeof parsed.mapSettings==='object'?parsed.mapSettings:{})},
      inboxDocuments:Array.isArray(parsed.inboxDocuments)?parsed.inboxDocuments:[],
      // Kontaktmonitor-Turnus/-Verlauf (§1863) + Qualifikationsmanager: fehlten in der Whitelist,
      // wurden bei jedem Reload verworfen (Turnus sprang auf 90 zurück, Qualifikationen leer).
      kontaktmonitor:Array.isArray(parsed.kontaktmonitor)?parsed.kontaktmonitor:[],
      qualifikationen:(parsed.qualifikationen&&typeof parsed.qualifikationen==='object')?parsed.qualifikationen:{entries:{}},
      // v185: DRITTER Fall derselben Falle. Diese Liste baut window.bueroLocal komplett neu -
      // was hier fehlt, ist nach jedem Laden weg. Der Außendienst schreibt den VOLLEN Bürostand
      // in den Speicher (84303) und liest ihn hier GEFILTERT zurück (84306); die fehlenden
      // caseIntakes ließen den Rückgabevergleich 88.234 Phantom-Löschungen melden - jedes Blatt
      // des OCR-Speichers einzeln. Lokal gingen zugleich Fallbeginn (62094) und die
      // Vorschlaglisten-Verwaltung (56351) bei jedem Neuladen verloren.
      caseIntakes:Array.isArray(parsed.caseIntakes)?parsed.caseIntakes:[],
      stammdatenSuggestions:(parsed.stammdatenSuggestions&&typeof parsed.stammdatenSuggestions==='object')?parsed.stammdatenSuggestions:{},
      suggestionRegistry:(parsed.suggestionRegistry&&typeof parsed.suggestionRegistry==='object')?parsed.suggestionRegistry:{version:1,fields:{}},
      // Einmaliger Willkommensbildschirm je lokal angemeldetem Nutzer. Das Feld ist Teil derselben
      // Büro-JSON wie die übrigen lokalen Bürodaten und wandert dadurch mit Export/Import mit.
      modeIntroSeen:(parsed.modeIntroSeen&&typeof parsed.modeIntroSeen==='object')
        ?parsed.modeIntroSeen
        :{version:1,users:{}},
      // Vorbefund 25.08.2026 (FÜNFTER Fall derselben Falle, Datenverlust): KI-Chat-Verläufe
      // (caseChatStore), Fallabschluss-Läufe (caseOuttakes) und die eigene Dateinamen-Wahl
      // (fileNameStyle) schreiben längst per saveBueroLocal in genau diesen Speicher - diese
      // Whitelist baut window.bueroLocal aber komplett neu auf und verwarf alle drei Felder
      // bei JEDEM Neuladen. Der Büro-JSON-Export las sie deshalb systematisch leer.
      aiChats:Array.isArray(parsed.aiChats)?parsed.aiChats:[],
      caseOuttakes:Array.isArray(parsed.caseOuttakes)?parsed.caseOuttakes:[],
      // fileNameStyle kennt nur zwei gesetzte Werte; alles andere (auch das nach „Büro-Vorgabe“
      // gelöschte Feld) wird zu '' - für alle Leser gleichbedeutend mit „keine eigene Wahl“.
      fileNameStyle:(parsed.fileNameStyle==='spaces'||parsed.fileNameStyle==='underscore')?parsed.fileNameStyle:'',
      // Voll-Audit 25.08.2026 abends (SECHSTE Ausprägung derselben Falle): eigene Dateinamen-
      // Vorlagen, Betreff-Vorlagen (Betreff-Editor!), Export-Speicherort sowie eigene KI-
      // Schnellprompts und Prompt-Anpassungen schreiben längst per saveBueroLocal in genau
      // diesen Speicher - ohne diese Zeilen baute die Whitelist sie bei JEDEM Neuladen wieder
      // aus und jede Anpassung hielt nur bis zum nächsten Reload.
      fileNameTemplates:(parsed.fileNameTemplates&&typeof parsed.fileNameTemplates==='object')?parsed.fileNameTemplates:{},
      subjectTemplates:(parsed.subjectTemplates&&typeof parsed.subjectTemplates==='object')?parsed.subjectTemplates:{},
      // downloadTarget kennt nur drei gesetzte Werte; alles andere (auch die per „Büro-Vorgabe“
      // gelöschte Wahl) wird zu '' - für dlTarget() gleichbedeutend mit „keine eigene Wahl“.
      downloadTarget:(parsed.downloadTarget==='ask'||parsed.downloadTarget==='downloads'||parsed.downloadTarget==='intern')?parsed.downloadTarget:'',
      aiPromptPresets:(parsed.aiPromptPresets&&typeof parsed.aiPromptPresets==='object')?parsed.aiPromptPresets:{},
      aiPromptOverrides:(parsed.aiPromptOverrides&&typeof parsed.aiPromptOverrides==='object')?parsed.aiPromptOverrides:{},
      // SIEBTE Auspraegung der Whitelist-Falle (27.08.2026, beim Bau des einheitlichen
      // Einstellungsmenues gefunden): die Setter fuer Standard-Sendekonto und Standard-Kalender/
      // -Aufgabenlisten (__setDefaultSendAccountLocal, __setDefaultCalendar, ...) schreiben laengst
      // per saveBueroLocal in diesen Speicher - ohne diese Zeilen verwarf jeder Reload die Wahl.
      defaultSendAccount:(typeof parsed.defaultSendAccount==='string')?parsed.defaultSendAccount:'',
      defaultCalendar:(parsed.defaultCalendar&&typeof parsed.defaultCalendar==='object')?parsed.defaultCalendar:null,
      defaultTaskList:(parsed.defaultTaskList&&typeof parsed.defaultTaskList==='object')?parsed.defaultTaskList:null,
      defaultFristCalendar:(parsed.defaultFristCalendar&&typeof parsed.defaultFristCalendar==='object')?parsed.defaultFristCalendar:null,
      defaultFristTaskList:(parsed.defaultFristTaskList&&typeof parsed.defaultFristTaskList==='object')?parsed.defaultFristTaskList:null,
      // Datenschutz-Dokumentation (Art. 30/32/15/33 DSGVO): VIERTER Fall derselben Falle wie
      // oben - diese Liste baut window.bueroLocal komplett neu, was hier fehlt ist nach jedem
      // Laden weg. Ein Buero im Lokalbetrieb hat dieselbe Pflicht aus Art. 30 wie ein Buero am
      // Server; ohne diese Zeile waere das Verzeichnis nach jedem Neuladen wieder leer.
      datenschutz:(parsed.datenschutz&&typeof parsed.datenschutz==='object')?parsed.datenschutz:null,
      // Briefkopf-Editor (06.09.2026): Buero-Vorgabe (Karte, version:1) und persoenliche Abweichung
      // (Name/Titel/Funktionszeile) - ohne diese Zeilen verwuerfe die Whitelist beide bei jedem
      // Neuladen (die dokumentierte Falle; Export/Import in daBueroDatenAngereichert/importBueroJsonText).
      briefkopf:(parsed.briefkopf&&typeof parsed.briefkopf==='object'&&!Array.isArray(parsed.briefkopf))?parsed.briefkopf:null,
      briefkopfEigen:(parsed.briefkopfEigen&&typeof parsed.briefkopfEigen==='object'&&!Array.isArray(parsed.briefkopfEigen))?parsed.briefkopfEigen:null
    };
  }catch(_e){return empty}
}
function saveBueroLocal(options){
  try{localStorage.setItem(BUERO_LOCAL_KEY,JSON.stringify(window.bueroLocal))}catch(error){if(options&&options.strict)throw error}
}
window.bueroLocal=loadBueroLocal();
window.saveBueroLocal=saveBueroLocal;
window.loadBueroLocal=loadBueroLocal;
window.BUERO_LOCAL_KEY=BUERO_LOCAL_KEY;
window.isBueroLocalMode=function(){return window.__appMode!=='online'};

function newLocalId(){
  return (window.crypto&&crypto.randomUUID)?crypto.randomUUID():('id-'+Date.now()+'-'+Math.random().toString(36).slice(2));
}
window.newBueroLocalId=newLocalId;

/* ===== Buerverwaltung.xlsx erkennen + einlesen (Ordner/ZIP-Import, analog Stammdaten/
   Adressverzeichnis via classifyWorkbook) - feste Zeilen-/Spaltenbereiche, exakt spiegelbildlich
   zu den Schreibpositionen aus buildBuerverwaltungZip (buerverwaltung-export-script-v1) statt
   eines allgemeineren, label-gesteuerten Lesers - bewusst eng begrenzt auf Dateien, die aus dieser
   App selbst stammen (kein Fremdformat-Import), da der Funktionsumfang dieser Runde bereits sehr
   gross ist. */

async function classifyBueroverwaltungWorkbook(book){
  const names=book.sheets.map(s=>norm(s.name));
  const hits=['finanzen','ausgangsrechnungen','fahrtkostennachweis','betreuungsubersicht'].filter(n=>names.includes(n));
  return hits.length>=2;
}
window.__classifyBueroverwaltungWorkbook=classifyBueroverwaltungWorkbook;

function readBlock(rows,startRow,endRow,cols){
  const out=[];
  for(let r=startRow;r<=endRow;r++){
    const row=rows[r-1];
    if(!row)continue;
    const rec={};
    let hasAny=false;
    for(const c of cols){
      const idx=c.col.charCodeAt(0)-65;
      const v=row[idx];
      rec[c.key]=v??'';
      if(v!==undefined&&v!==null&&String(v).trim()!=='')hasAny=true;
    }
    if(hasAny)out.push(rec);
  }
  return out;
}

async function importBueroverwaltungWorkbook(file,prebook){
  const book=prebook||await XLSX.workbook(file);
  const data=loadBueroLocal();

  const financeRows=await XLSX.sheet(book,'Finanzen');
  if(financeRows&&financeRows.length){
    const entries=[];
    readBlock(financeRows,6,20,[{key:'posten',col:'A'},{key:'partner',col:'B'},{key:'frequenz',col:'C'},{key:'summeGesamt',col:'D'},{key:'summeMonatlich',col:'E'}])
      .forEach(r=>entries.push({id:newLocalId(),kind:'ausgabe',posten:r.posten,partner:r.partner,frequenz:FREQUENZ_LABELS_REV[r.frequenz]||'monatlich',summeGesamt:Number(r.summeGesamt)||0,summeMonatlich:r.summeMonatlich!==''?Number(r.summeMonatlich)||0:null,datum:null,konto:'geschaeftlich'}));
    readBlock(financeRows,6,18,[{key:'posten',col:'I'},{key:'partner',col:'J'},{key:'frequenz',col:'K'},{key:'summeGesamt',col:'L'},{key:'summeMonatlich',col:'M'}])
      .forEach(r=>entries.push({id:newLocalId(),kind:'einnahme',posten:r.posten,partner:r.partner,frequenz:FREQUENZ_LABELS_REV[r.frequenz]||'monatlich',summeGesamt:Number(r.summeGesamt)||0,summeMonatlich:r.summeMonatlich!==''?Number(r.summeMonatlich)||0:null,datum:null,konto:'geschaeftlich'}));
    readBlock(financeRows,29,43,[{key:'posten',col:'A'},{key:'partner',col:'B'},{key:'frequenz',col:'C'},{key:'summeGesamt',col:'D'},{key:'datum',col:'E'}])
      .forEach(r=>entries.push({id:newLocalId(),kind:'ausgabe',posten:r.posten,partner:r.partner,frequenz:'einmalig',summeGesamt:Number(r.summeGesamt)||0,summeMonatlich:null,datum:r.datum||null,konto:'geschaeftlich'}));
    readBlock(financeRows,29,43,[{key:'posten',col:'I'},{key:'partner',col:'J'},{key:'frequenz',col:'K'},{key:'summeGesamt',col:'L'},{key:'datum',col:'M'}])
      .forEach(r=>entries.push({id:newLocalId(),kind:'einnahme',posten:r.posten,partner:r.partner,frequenz:'einmalig',summeGesamt:Number(r.summeGesamt)||0,summeMonatlich:null,datum:r.datum||null,konto:'geschaeftlich'}));
    data.financeEntries=entries;
  }

  const invoiceRows=await XLSX.sheet(book,'Ausgangsrechnungen');
  if(invoiceRows&&invoiceRows.length){
    data.invoiceEntries=readBlock(invoiceRows,2,1001,[
      {key:'reDatum',col:'A'},{key:'reNummer',col:'B'},{key:'empfaenger',col:'C'},{key:'verwendungszweck',col:'D'},
      {key:'caseLabel',col:'E'},{key:'rechnungszeitraum',col:'F'},{key:'summe',col:'G'},{key:'eingangDatum',col:'H'},{key:'eingangsbetrag',col:'I'}
    ]).map(r=>({id:newLocalId(),...r,summe:Number(r.summe)||0,eingangsbetrag:r.eingangsbetrag!==''?Number(r.eingangsbetrag):null,eingangDatum:r.eingangDatum||null}));
  }

  /* Fahrtkostennachweis: die kombinierte Vorlage fasst Kennzeichen als "[Kennzeichen] Fahranlass"
     in einer Spalte zusammen (siehe buildBuerverwaltungZip) - beim Reimport wird das Kennzeichen
     wieder abgetrennt und ein evtl. noch unbekanntes Fahrzeug automatisch angelegt. */
  const mileageRows=await XLSX.sheet(book,'Fahrtkostennachweis');
  if(mileageRows&&mileageRows.length){
    const vehicleByKennzeichen=new Map(data.mileageVehicles.map(v=>[v.kennzeichen,v]));
    const trips=[];
    readBlock(mileageRows,8,67,[{key:'nr',col:'A'},{key:'datum',col:'B'},{key:'fahranlass',col:'C'},{key:'start',col:'D'},{key:'ziel',col:'E'},{key:'km',col:'F'},{key:'erstattung',col:'G'}]).forEach(r=>{
      const m=String(r.fahranlass||'').match(/^\[([^\]]+)\]\s*(.*)$/);
      const kennzeichen=m?m[1]:'';
      const fahranlass=m?m[2]:(r.fahranlass||'');
      let vehicle=kennzeichen?vehicleByKennzeichen.get(kennzeichen):null;
      if(kennzeichen&&!vehicle){
        vehicle={id:newLocalId(),kennzeichen,herstellerModell:'',status:'aktiv'};
        data.mileageVehicles.push(vehicle);
        vehicleByKennzeichen.set(kennzeichen,vehicle);
      }
      trips.push({id:newLocalId(),vehicleId:vehicle?vehicle.id:null,fahrerUserId:null,datum:r.datum||null,fahranlass,caseLabel:'',startAdresse:r.start||'',zielAdresse:r.ziel||'',kilometer:Number(r.km)||0,erstattungsbetrag:Number(r.erstattung)||0,status:'genehmigt'});
    });
    data.mileageTrips=trips;
  }

  /* Betreuungsuebersicht: nur aenderungsart/uebergabeAn je Fall werden hier gelesen - die uebrigen
     Spalten werden im Lokal-Modus live aus window.caseRegistry abgeleitet (siehe
     betreuungsuebersicht-script-v1-Lokalmodus-Anpassung) und beim Reimport verworfen. Periode wird
     nicht aus der Datei rekonstruiert (steht dort nicht als Rohwert) - importierte Eintraege werden
     der aktuell im Modul gewaehlten Periode zugeordnet. */
  const buRows=await XLSX.sheet(book,'Betreuungsübersicht');
  if(buRows&&buRows.length){
    const periodStart=(typeof window.__buCurrentPeriodStart==='function')?window.__buCurrentPeriodStart():null;
    const parsed=readBlock(buRows,6,505,[
      {key:'fileNumber',col:'B'},{key:'lastName',col:'C'},{key:'firstName',col:'D'},
      {key:'aenderungsart',col:'K'},{key:'uebergabeAn',col:'L'}
    ]).filter(r=>r.aenderungsart||r.uebergabeAn);
    if(periodStart&&parsed.length){
      const registry=window.caseRegistry||[];
      parsed.forEach(r=>{
        const match=registry.find(e=>String(e?.state?.caseData?.care?.fileNumber||'')===String(r.fileNumber||'')&&String(e?.state?.caseData?.person?.lastName||'')===String(r.lastName||''));
        if(!match)return;
        const idx=data.buOverviewEntries.findIndex(e=>e.caseId===match.id&&e.periodStart===periodStart);
        const rec={caseId:match.id,periodStart,aenderungsart:r.aenderungsart||'',uebergabeAn:r.uebergabeAn||''};
        if(idx>=0)data.buOverviewEntries[idx]=rec;else data.buOverviewEntries.push(rec);
      });
    }
  }

  // Nutzerwunsch Runde 11: Buerostammdaten (Firmenname/Ansprechpartner/Adresse/Kontakt/
  // Bankverbindungen/Mitarbeitende) - feste Zeilenpositionen, exakt spiegelbildlich zum Schreiber
  // in buildBuerverwaltungZip (buerverwaltung-export-script-v1). Logo/Google-Maps-Schluessel werden
  // bewusst NICHT ueber die Excel-Datei transportiert (Logo ist Bilddaten, kein Tabellenwert; der
  // Maps-Schluessel bleibt aus Datenschutzgruenden lokal auf dem jeweiligen Geraet).
  const officeRows=await XLSX.sheet(book,'Bürostammdaten');
  if(officeRows&&officeRows.length){
    const field=(row,col)=>{const r=officeRows[row-1];return r?(r[col.charCodeAt(0)-65]??''):''};
    const profile={...emptyOfficeProfile(),...window.bueroLocal.officeProfile};
    const FIELD_ROWS={companyName:4,salutation:5,firstName:6,lastName:7,street:8,postalCode:9,city:10,country:11,phone:12,mobile:13,email:14,fax:15,website:16,taxNumber:17,vatId:18};
    Object.entries(FIELD_ROWS).forEach(([key,row])=>{const v=field(row,'B');if(v!=null&&v!=='')profile[key]=String(v)});
    data.officeProfile=profile;
    data.officeBankAccounts=readBlock(officeRows,22,41,[{key:'bankName',col:'A'},{key:'iban',col:'B'},{key:'bic',col:'C'},{key:'accountHolder',col:'D'},{key:'accountType',col:'E'}]).map(r=>({id:window.newBueroLocalId(),...r}));
    data.officeEmployees=readBlock(officeRows,45,64,[{key:'firstName',col:'A'},{key:'lastName',col:'B'},{key:'role',col:'C'},{key:'email',col:'D'},{key:'phone',col:'E'}]).map(r=>({id:window.newBueroLocalId(),...r}));
  }

  Object.assign(window.bueroLocal,data);
  saveBueroLocal();
  // Buerostammdaten-Cache (fuer Briefkopf/App-Marke, siehe office-branding-wiring-script-v1) nach
  // einem Reimport sofort neu aufbauen statt auf den naechsten Login zu warten.
  window.__officeProfile?.refreshCache?.();
  return data;
}
window.__importBueroverwaltungWorkbook=importBueroverwaltungWorkbook;

async function exportBueroverwaltungLocalBytes(){
  const data={
    financeEntries:window.bueroLocal.financeEntries,
    invoiceEntries:window.bueroLocal.invoiceEntries,
    vehicles:window.bueroLocal.mileageVehicles,
    trips:window.bueroLocal.mileageTrips,
    buItems:(typeof window.__buLocalItems==='function')?window.__buLocalItems():[],
    officeProfile:window.bueroLocal.officeProfile,
    officeBankAccounts:window.bueroLocal.officeBankAccounts,
    officeEmployees:window.bueroLocal.officeEmployees
  };
  const {zip}=await window.__buerverwaltungBuildZipFromData(data);
  return zip;
}
window.__exportBueroverwaltungLocalBytes=exportBueroverwaltungLocalBytes;

window.__bueroLocalExportDownload=async function(){
  try{
    const zip=await exportBueroverwaltungLocalBytes();
    const filename=`Buerverwaltung_${todayDE().split('.').reverse().join('-')}.xlsx`;
    const url=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    toast('Büroverwaltung-Excel exportiert.');
  }catch(e){console.error(e);toast('Export fehlgeschlagen: '+(e.message||e));}
};

// Nutzerwunsch: Platzierung von "direkt hinter Gesamtsicherung (ZIP)" auf "direkt hinter
// Adressverzeichnis (Excel)" geaendert, Label von "Büroverwaltung (Excel) exportieren" auf
// "Büroverwaltung (Excel)" gekuerzt. Bei JEDEM Aufruf neu einsortiert (statt nur einmalig beim
// ersten Einfuegen) - exakt dasselbe, bereits bewaehrte Muster wie addressbookInstallSyncButton()
// (Zeile ~10821), da die Installationsreihenfolge der verschiedenen Sidebar-Erweiterungen variiert
// und "Adressverzeichnis (Excel)" seinerseits erst nachtraeglich eingefuegt werden kann.
function installBueroLocalMenu(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    const body=box.querySelector('.backup-status-body');
    if(!body)return;
    let b=body.querySelector('[data-buero-local-export]');
    if(!b){
      b=document.createElement('button');
      b.type='button';b.dataset.bueroLocalExport='1';b.onclick=()=>window.__bueroLocalExportDownload();
    }
    const addressBtn=body.querySelector('[data-addressbook-excel-sync]');
    if(addressBtn)addressBtn.insertAdjacentElement('afterend',b);
    else if(!b.isConnected)body.appendChild(b);
  });
  if(typeof window.bueroLocalUpdateSyncIndicators==='function')window.bueroLocalUpdateSyncIndicators();
}
window.addEventListener('appLoginReady',(e)=>{
  /* Der lokale Arbeitsdaten-Export sitzt IM Sicherungs-Sammelmenü, das es online (und damit
     auch in der Vorführung) nicht gibt - dort also gar nicht erst einbauen. */
  if(e.detail.mode==='online'||e.detail.demo===true)return;
  installBueroLocalMenu();
});
})();
