'use strict';
// Browserprüfung ohne Server, Login oder echte Fallakten.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { workbook,zipStore } = require('../src/shared/simple-xlsx');
const {compare,apply} = require('../src/shared/excel-compare');

const frontend = name => path.resolve(__dirname,'../frontend',name+'.js');
const html = fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8');
function slice(start,end='\n',source=html) {
  const pos = source.indexOf(start), finish = source.indexOf(end,pos+start.length);
  assert.ok(pos>=0 && finish>pos,start);
  return source.slice(pos,finish);
}
const helpers = [
  slice('function norm(v){return String(v??'),
  slice('function cleanTown(v)'),
  slice('function fmtDEDate(v)'),
  slice('function provisionKey(label)'),
  slice('const XLSX={','async function classifyWorkbook(file)'),
  slice('async function classifyWorkbook(file)'),
  slice('function luBlank(value)','function luMonthlyRaw(row,key)'),
  slice('function luExcelDate(v)','function parsePromptHints(rows)'),
  slice('window.__careVerguetungsAuswahl={','function caseReviewAuswahlHTML('),
  slice('const ADDRESSBOOK_STATUS_DEFAULT=', 'const ADDRESSBOOK_COLUMNS='),
  slice('const ADDRESSBOOK_EXTRA_COLUMNS='),
  slice('const DOMAIN_LABELS={communication:'),
  'window.__housingV255={domainLabels:DOMAIN_LABELS};',
  slice('const DIRECTIVES=[','/* Export für den Posteingang:'),
  slice('window.__provisionSheetMap=function()'),
  slice("const STATES=[['beabsichtigt'"),'window.__apStates=STATES;'
].join('\n');

const address = { name:'a.XLSM', data:workbook([{ name:'Adresssverzeichnis',rows:[
  ['Status','Rolle','Vorname','Institution','PLZ','Ort','ID','Benannte Anschriften','Schlagwörter','Notizen','Vorwahl Telefon','Telefon'],
  ['Behörden & Gerichte'],
  ['Aktiv','Gericht','','Gericht Test','01234','Test, Stadt','K-1','[{"id":"test","label":"Zweigstelle","city":"Test"}]','["Neu"]','Notiz','030','123'],
  ['Aktiv','Gericht','','Doppelt','','','K-1'],
  ['Aktiv','Anwalt','Max','','','','','{kaputt}'],
  ['Aktiv','Betreuung','Erika']
]}]) };
const masterSheets = [
  {name:'12 - Wohnen',rows:[['Wohnsicherheit'],['Von','Bis','Status','Details','Unterstützungsformen'],['01.12.2025','','gefährdet','Notiz'],
    ['Unterstützungsformen'],['Von','Bis','Status','Details','Unterstützungsformen'],['01.01.2026','','aktiv','','Hilfe A; Hilfe B']]},
  {name:'11 - Fähigkeiten & Alltag',rows:[['Bereich','Fähigkeiten und Ressourcen','Einschätzung aktuell','Verknüpfte Bedarfe'],
    ['Mobilität','Fahrrad','Nein','Bedarf A'],[],['Gestaltung der Alltagssituation'],['Haushaltsführung','Hilfe'],[],
    ['Wunschäußerung'],['Einschätzung','Bedingt'],['Kommunikationswege','gesprochen; schriftlich']]},
  {name:'10 - Bedarfe & Wille',rows:[['ID','Art','Titel','SMART - Messbar','Favorit','Fortschritt (%)','Technische Zusatzdaten (JSON)'],
    ['n-1','Bedarf','Bedarf A','Kurz','nein',0,'{"_row":62,"_pendingWrite":true}'],['','Ziel','Ziel B']]},
  {name:'09 - Berichterstattung',rows:[['Frage'],['Prompt:','nicht übernehmen']]},
  {name:'08 - Gesundheit',rows:[['Blutgruppe','A'],['ICD / DSM-Code','Erkrankung','seit…'],['X','Beispiel','1.2.2024'],[],
    ['Name','Fachrichtung','Telefon','E-Mail'],['Muster','Allgemeinmedizin','123'],[],['Testament','ja','Ort']]},
  {name:'07 - Kassenbuch',rows:[['Datum','Art','Betrag (in €)','Verwendungszweck'],[45292,'Ausgabe','2,55 €','Einkauf']]},
  {name:'06 - Lebensunterhalt',rows:[['Art','Kategorie','Bezeichnung','Stelle','Zahlungsfrequenz','Gesamt','Monat'],
    ['Einkommen','Lohn','Test','Arbeit','','1.200,50',0]]},
  {name:'05 - Vermögensaufstellung',rows:[['Vermögensart','Details','Institut','Wert','','Vermögensart','Details','Institut','Wert'],
    ['Konto','','','','','Bargeld'],['','Giro','Bank',0,'','','Bar','','214,56'],['Schuldenart'],['Kredit','Auto','Bank',2400]]},
  {name:'04 - BetrG Genehmigung',rows:[['Art','Status','Antragsdatum','Vorgang / Details'],['Beispiel','beantragt','20.01.2026','Thema']]},
  {name:'03 - Fristen',rows:[['Status','Titel der Frist','Fällig am…','Wiedervorlage (Tage vorher)','Priorität'],['offen','Brief','14.02.2026',0,'hoch']]},
  {name:'02 - Betreuungsverlauf',rows:[['Jahr','Vorgangsart','Vorgangsdetails'],[2025,'Beratung','Test'],[45292,'Besprechung','Inhalt']]},
  {name:'01 - Stammdaten',rows:[['Vorname','Nachname','Anrede'],['Erika','Muster'],['Geburtsdatum','Geburtsort'],['29.02.2023','Ort'],
    ['Behörde','Ort','Aktenzeichen','Betreuung seit…','Vergütungsstufe','Vermögensstatus','Wohnform (Vergütung)'],['Betreuungsgericht','Ort','Ref','01.01.2024',2,'mittellos','stationär'],
    ['Umfang der Betreuung','Aufgabenkreis 1'],['','Finanzen'],['','nein'],
    ['Art','Nummer','Laufzeit bis','Status'],['Steuer-ID','0123'],
    ['Versicherung','Institutionsname','Versicherungsnummer'],['Krankenversicherung','Kasse','K1'],
    ['Kontoart','Institutionsname','IBAN','BIC'],['Girokonto','Bank','TEST-IBAN'],
    ['11. Wohnung und Aufenthalt'],['Unterkunftsart','Miete / Unterbringungskosten monatlich in €'],['Wohnung','1.200,50 €']]}
];
const master = {name:'b.xlsx',data:workbook(masterSheets)};
const template = kind => ({name:kind+'.xlsx',data:fs.readFileSync(path.resolve(__dirname,'../assets/templates',kind+'_blank.xlsx'))});

// Das lokale Testformat ist ZIP ohne Kompression. Zwei XML-Sonderfälle
// nachstellen, die der einfache Writer selbst nicht erzeugt.
function macTemplate() {
  const zip = workbook([
    {name:'01 - Stammdaten',rows:[['Vorname','Nachname'],['Test',1234567],['Geburtsdatum','Geburtsort'],[43830,'Stadt']]},
    {name:'02 - Betreuungsverlauf',rows:[['Datum','Vorgangsart'],[43830,'Test']]},
    {name:'06 - Lebensunterhalt',rows:[['Art','Kategorie','Bezeichnung'],['Ausgabe','Miete','Wohnung','','',0,'','',43830]]}
  ]);
  const parts = [];
  for (let p=0;zip.readUInt32LE(p)===0x04034b50;) {
    const len=zip.readUInt32LE(p+18), start=p+30+zip.readUInt16LE(p+26);
    const name=zip.toString('utf8',p+30,start);
    const data=zip.toString('utf8',start,start+len).replace('<sheets>','<workbookPr date1904="1"/><sheets>')
      .replace('<v>1234567</v>','<f>IF(1=1,"","")</f><v/>');
    parts.push({name,data});
    p=start+len;
  }
  return {name:'mac.xlsx',data:zipStore(parts)};
}

async function run(browserType) {
  const browser = await browserType.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror',err=>errors.push(err.message));
    await page.addScriptTag({content:helpers});
    for (const name of ['addressbook-contact-tools','addressbook-extras-data']) await page.addScriptTag({path:frontend(name)});
    await page.addScriptTag({content:slice('const CHANNELS={...window.__abContactTools.TYPES','function draftStamp(',fs.readFileSync(frontend('addressbook-modern'),'utf8'))});
    await page.addScriptTag({path:frontend('excel-compare-reader')});
    assert.deepEqual(errors,[]);
    await page.evaluate(()=>{
      window.unexpected = [];
      const denied = what=>{window.unexpected.push(what);throw new Error(what);};
      for (const prop of ['state','parsedMasterArchive','parsedAddressArchive']) {
        Object.defineProperty(window,prop,{get:()=>denied(prop),set:()=>denied(prop)});
      }
      for (const name of ['fetch','saveState','newState','renderCaseReview','importAddress','importMaster']) window[name]=()=>denied(name);
    });
    const read = (...files) => page.evaluate(inputs=>window.__readCaseExcelComparison(inputs.map(({name,b64})=>
      new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],name))),files.map(({name,data})=>({name,b64:data.toString('base64')})));
    const result = await read(address,master);
    assert.deepEqual(await read(master,address),result);
    assert.equal(result.hasMaster,true);
    assert.equal(result.hasAddress,true);
    assert.equal((await read(address)).hasMaster,false);
    assert.equal((await read(master)).hasAddress,false);
    assert.equal(result.warnings.length,4,JSON.stringify(result.warnings));
    const d = result.stammdaten;
    assert.deepEqual(d.person,{firstName:'Erika',lastName:'Muster',birthPlace:'Ort',taxId:'0123'});
    assert.deepEqual(d.care.taskAreaDetails,[{name:'Finanzen',consentReservation:false}]);
    assert.equal(d.care.startDate,'01.01.2024');
    assert.equal(d.care.remStage,'2');
    assert.equal(d.care.assetStatus,'M');
    assert.equal(d.care.housingCategory,'S');
    assert.equal(d.identifiers.length,1);
    assert.equal(d.insurances.length,1);
    assert.equal(d.banks.length,1);
    assert.equal(d.health.insurer,'Kasse');
    assert.equal(d.history,undefined);
    assert.equal(d.documentationEntries,undefined);
    assert.equal(d.contacts,undefined);
    assert.equal(d.promptHints,undefined);
    assert.equal(result.contacts.length,2);
    assert.equal(result.contacts[0].id,'K-1');
    assert.equal(result.contacts[0]._category,'behoerden');
    assert.equal(result.contacts[0].phone,'030/123');
    assert.equal(result.contacts[0].addresses[0].city,'Test');
    assert.deepEqual(result.contacts[0].tags,['Neu']);
    assert.equal(result.contacts[1].id,undefined);
    assert.deepEqual(result.documentationEntries[0],{year:'2025',type:'Beratung',detail:'Test'});
    assert.equal(result.documentationEntries[1].date,'01.01.2024');
    assert.deepEqual(d.fristen,[{title:'Brief',status:'offen',dueDate:'2026-02-14',remindDays:0,priority:'high'}]);
    assert.equal(d.approvals[0].status,'beantragt');
    assert.equal(d.assets.begin[0].amount,0);
    assert.equal(d.assets.end[0].amount,214.56);
    assert.equal(d.assets.debtsBegin[0].amount,2400);
    assert.equal(d.livelihood.income[0].total,1200.5);
    assert.equal(d.livelihood.income[0].monthly,0);
    assert.equal(d.handkasse[0].amount,2.55);
    assert.equal(d.healthInfo.diagnoses[0].since,'2024-02-01');
    assert.equal(d.healthInfo.doctors[0].field,'Allgemeinmedizin');
    assert.equal(d.healthInfo.testLoc,'Ort');
    assert.equal(d.accommodation.type,'Wohnung');
    assert.equal(d.accommodation.monthlyCost,1200.5);
    assert.equal(d.accommodation.housingSecurityEntries[0].status,'at_risk');
    assert.deepEqual(d.accommodation.supportEntries[0].forms,['Hilfe A','Hilfe B']);
    const planning = d.goalDecisionPlanning, profile = planning.functionalProfile;
    assert.deepEqual(planning.records[0],{id:'n-1',type:'need',title:'Bedarf A',favorite:false,progress:0,smart:{measurable:'Kurz'}});
    assert.deepEqual(planning.records[1],{type:'goal',title:'Ziel B'});
    assert.deepEqual(profile.assessments[0].linkedNeedIds,['n-1']);
    assert.equal(profile.assessments[0].active,false);
    assert.equal(profile.dailyLife.household,'Hilfe');
    assert.deepEqual(profile.wishExpression.communicationMethods,['spoken','writing']);
    assert.equal(profile.wishExpression.status,'bedingt');
    // Aus der gelesenen Vorschau eine Auswahl erzeugen und mit den Regeln
    // der Datenbank rücklesen. Auch Zeilen mit Betrag 0 müssen erhalten bleiben.
    const emptyCase={stammdaten:{},contacts:[],documentationEntries:[]};
    const diff=compare(emptyCase,result);
    const available=diff.items.filter(i=>i.change).map(i=>i.change);
    const updated=apply(emptyCase,available);
    assert.equal(updated.stammdaten.assets.begin[0].amount,0);
    assert.equal(updated.stammdaten.fristen[0].priority,'high');
    assert.equal(updated.stammdaten.goalDecisionPlanning.records[0].smart.measurable,'Kurz');
    assert.equal(updated.stammdaten.livelihood.income[0].monthly,0);
    assert.equal(updated.stammdaten.healthInfo.diagnoses[0].text,'Beispiel');
    assert.equal(updated.contacts[0].addresses[0].city,'Test');
    assert.equal(updated.documentationEntries.length,2);
    assert.equal(updated.stammdaten.promptHints,undefined);
    assert.equal(updated.stammdaten.goalDecisionPlanning.records[0]._pendingWrite,undefined);
    assert.deepEqual(compare(updated,result).items.filter(i=>i.change),[]);
    await assert.rejects(read(),/Excel-Dateien/);
    await assert.rejects(read(address,address),/höchstens/);
    await assert.rejects(read(master,master),/höchstens/);
    await assert.rejects(read(master,address,address),/Excel-Dateien/);
    await assert.rejects(read({name:'a.xls',data:master.data}),/Excel-Dateien/);
    await assert.rejects(read({name:'a.xlsx',data:Buffer.from('broken')}),/nicht lesbar/);
    await assert.rejects(read({name:'a.xlsx',data:workbook([{name:'Sonstiges',rows:[]}])}),/Betreuungsverlauf/);
    await assert.rejects(read({name:'a.xlsx',data:workbook([{name:'Büro-Adressbuch',rows:[]}])}),/Büroübersichten/);
    const broken = await read({name:'x.xlsx',data:workbook([...masterSheets.slice(-2),{name:'03 - Fristen',rows:[['Falsch']]}])});
    assert.equal(broken.stammdaten.person.firstName,'Erika');
    assert.ok(broken.warnings.some(v=>v.includes('Fristen')));
    const mac = await read(macTemplate());
    assert.deepEqual(mac.stammdaten.person,{firstName:'Test',birthDate:'01.01.2024',birthPlace:'Stadt'});
    assert.equal(mac.documentationEntries[0].date,'01.01.2024');
    assert.equal(mac.stammdaten.livelihood.expenses[0].ratenzahlungBis,'2024-01-01');
    const blank = await read(template('Stammdaten'),template('Adressverzeichnis'));
    assert.deepEqual(blank.stammdaten,{});
    assert.deepEqual(blank.contacts,[]);
    assert.deepEqual(blank.documentationEntries,[]);
    assert.equal(blank.warnings.length,1,JSON.stringify(blank.warnings).slice(0,480));
    assert.deepEqual(await page.evaluate(()=>window.unexpected),[]);
    assert.deepEqual(errors,[]);
    console.log(browserType.name(), 'OK – 12 Fachblätter, Adressverzeichnis, Reihenfolge, leere Vorlagen, Fehler, isoliertes Einlesen.');
  } finally { await browser.close(); }
}

(async()=>{
  for (const type of [chromium,webkit]) await run(type);
})().catch(err=>{console.error(err);process.exitCode=1;});

