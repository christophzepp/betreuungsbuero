
(function(){
'use strict';
/* GROSSE BUERO-RUNDE: 1:1-Nachbau der zentralen Betreuungsorganisations-Excel des Nutzers.
   Vorlage: server/assets/templates/Bueroorganisation_blank.xlsx (21 Blaetter, kuratierte Nutzerdatei
   eingefroren - Werte geleert, Layout/Formeln/x14-Dropdowns erhalten). Dieser Block baut daraus die
   VOLL BEFUELLTE Mappe aus allen Programmdaten beider Modi. Besonderheiten gegenueber dem aelteren
   buerverwaltung-export-script-v1:
   - ECHTE Datumszellen (Serial + geerbtes Zahlenformat) statt deutscher Datums-Strings - die
     Nutzerdatei fuehrt echte Datumswerte, der Nachbau soll identisch sein. Stil-Vererbung je Block
     ueber eine Saatzeile der Vorlage; ohne Saat faellt der Writer auf TT.MM.JJJJ-Text zurueck.
   - BLATT-KLONEN: die Vorlage enthaelt zwei Fahrtenbuch-PROTOTYPEN ('Fahrtenbuch KFZ' /
     'Fahrtenbuch Fahrer'); je Fahrzeug bzw. Fahrer/in wird der Prototyp umbenannt bzw. als neuer
     Worksheet-Part kopiert (workbook.xml + rels + [Content_Types].xml auf Textebene erweitert -
     Klonen INNERHALB eines Archivs teilt styles.xml, das frueher dokumentierte Risiko des
     Archiv-Merges besteht hier nicht).
   - Zeilenwachstum ueber window.stammdatenInsertRows (generisch, nimmt doc) + eigener
     Merge-Verschiebung; Fusszeilen-Formeln (SUM, x Fahrzeuge!$C$10) werden danach deterministisch
     neu geschrieben. */

const BO_NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';

// ===== Deutsche Wertelisten (deckungsgleich mit dem Daten-Blatt der Vorlage) =====
const BO_FREQ_OUT={monatlich:'monatlich',halbjaehrlich:'halbjährlich',jaehrlich:'jährlich',einmalig:'einmalig'};
const BO_FREQ_IN={'monatlich':'monatlich','halbjährlich':'halbjaehrlich','jährlich':'jaehrlich','einmalig':'einmalig','monatlich ':'monatlich','halbjaehrlich':'halbjaehrlich','jaehrlich':'jaehrlich'};
const BO_COLORS=[{key:'',label:'Standard (Blau)'},{key:'red',label:'Rot'},{key:'orange',label:'Orange'},{key:'green',label:'Grün'},{key:'teal',label:'Türkis'},{key:'purple',label:'Violett'},{key:'pink',label:'Pink'},{key:'gray',label:'Grau'}];
const BO_RECUR={daily:'Täglich',weekly:'Wöchentlich',monthly:'Monatlich',yearly:'Jährlich'};
const BO_PRIO={high:'Hoch',normal:'Normal',low:'Niedrig'};
const BO_TRIP_STATUS={entwurf:'Entwurf',eingereicht:'Eingereicht',geprueft:'Geprüft',genehmigt:'Genehmigt',abgelehnt:'Abgelehnt',ausgezahlt:'Ausgezahlt'};
const BO_INBOX_STATUS={neu:'Neu',ocr:'Text erkannt',analysiert:'Analysiert',verarbeitet:'Verarbeitet'};
// Rechtematrix-Spalten des Mitarbeitende-Blatts (R..CM) in Vorlagen-Reihenfolge.
const BO_RIGHT_COLS=[['R','viewCases'],['S','editCases'],['T','caseManagement'],['U','viewDocuments'],['V','editDocuments'],['W','viewFinance'],['X','editFinance'],['Y','approveMileage'],['Z','manageOfficeProfile'],['AA','manageMapSettings'],['AB','manageMailSettings'],['AC','manageCalendarConnections'],['AD','manageCredentials'],['AE','viewAuditLog'],
// Rechte-Audit: AF..AI sind im Mitarbeitende-Blatt bereits belegt (Erstellt/Aktiv/
// MA-Kennung/Anrede), daher haengen neue Rechte-Spalten am Ende an.
['AJ','useAi'],['AK','sendMail'],['AL','viewAllQualifications'],// Menue-Rechte: ebenfalls am Ende, damit bestehende Mitarbeitende-Spalten stabil bleiben.
['AM','menuDashboard'],['AN','menuStammdaten'],['AO','menuAiCase'],['AP','menuDocumentation'],['AQ','menuCalendar'],['AR','menuTasks'],['AS','menuDeadlines'],['AT','menuEmail'],['AU','menuAddressbook'],['AV','menuCaseFile'],['AW','menuCaseOrganization'],['AX','menuOfficeOrganization'],['AY','menuBackup'],['AZ','menuSettings'],['BA','menuAdmin'],
// Untermenue-Rechte ab BB.
['BB','menuCaseFileArchive'],['BC','menuCaseFileSendHistory'],['BD','menuCaseFileCash'],['BE','menuCaseFileAssets'],['BF','menuCaseFileLivelihood'],['BG','menuCaseFileDebtRegulation'],['BH','menuCaseFileHealth'],['BI','menuCaseFileApprovals'],['BJ','menuCaseFileFolderGenerator'],
['BK','menuCaseOrgCases'],['BL','menuCaseOrgArchive'],['BM','menuCaseOrgOverview'],['BN','menuCaseOrgContactMonitor'],['BO','menuCaseOrgIntake'],['BP','menuCaseOrgOuttake'],
['BQ','menuOfficeInbox'],['BR','menuOfficeOnlineForms'],['BS','menuOfficeFinance'],['BT','menuOfficeInvoices'],['BU','menuOfficeMileage'],['BV','menuOfficeQualifications'],
['BW','menuSettingsDataAdmin'],['BX','menuSettingsOfficeProfile'],['BY','menuSettingsSendAccounts'],['BZ','menuSettingsMail'],['CA','menuSettingsCalendarContacts'],['CB','menuSettingsMaps'],['CC','menuSettingsAi'],['CD','menuSettingsSystem'],
['CE','menuAdminPanel'],['CF','menuAdminModeSwitch'],['CG','menuAdminFieldService'],['CH','menuAdminPassword'],['CI','menuAdminMySettings'],['CJ','menuAdminExtensionTokens'],['CK','menuAdminLogout'],
['CL','useFieldService'],['CM','useExtension'],
// 2026-07-26: docsAllCases lag auf AM, viewAllCases auf AN - beide Buchstaben waren bereits durch
// menuDashboard/menuStammdaten belegt, die Liste schrieb also zwei Rechte in dieselbe Spalte.
// Ans Ende verschoben; zusaetzlich die drei nachgetragenen Menue-Rechte.
['CN','docsAllCases'],['CO','viewAllCases'],
['CP','menuFileExplorer'],['CQ','menuCaseFileGoalPlanning'],['CR','menuSettingsFileExplorer'],
// Banking (2026-07-26): drei Inhalts- und zwei Menue-Rechte, wie immer NUR am Ende anhaengen.
['CS','viewBankData'],['CT','manageBankConnections'],['CU','initiatePayments'],['CV','menuCaseFileBanking'],['CW','menuSettingsBanking'],
// Wohnprofil (2026-08-13): neues Recht ausschließlich am Ende anhängen, damit alle bisherigen Spalten stabil bleiben.
['CX','menuCaseFileHousing'],
// Controlling (2026-08-25): neues Recht wie immer NUR am Ende anhaengen, damit die bisherigen
// Spalten des Mitarbeitende-Blatts stabil bleiben.
['CY','viewControlling'],
// Personalkosten-Klarnamen (Etappe 3, 29.08.2026): dito, nur am Ende.
['CZ','financePersonNames']];
/* Rollen-Vorlagen (30.08.2026): der vollstaendige Rechte-Katalog als Key-Liste. BO_RIGHT_COLS
   wird vom Wachhund-Test gegen PERMISSION_KEYS gehalten - ein neues Recht landet damit
   automatisch auch in den Vorlagen-Matrizen (dort als false, bis die Vorlage es nennt). */
if(typeof window!=='undefined')window.__alleRechteKeys=BO_RIGHT_COLS.map(x=>x[1]);

const BO_RIGHT_LABELS={
  viewCases:'Fallansicht',viewAllCases:'Alle Fälle sehen',editCases:'Fallbearbeitung',caseManagement:'Fallverwaltung',viewDocuments:'Dokumentenansicht',editDocuments:'Dokumentenbearbeitung',viewFinance:'Finanzenansicht',editFinance:'Finanzenbearbeitung',viewControlling:'Controlling einsehen',approveMileage:'Fahrtkosten prüfen',manageOfficeProfile:'Bürostammdaten bearbeiten',manageMapSettings:'Karten bearbeiten',manageMailSettings:'Mail-Einstellungen',manageCalendarConnections:'Kalender-Verbindungen',manageCredentials:'Zugangsdaten/API-Keys',viewAuditLog:'Audit-Log',useAi:'KI nutzen',sendMail:'Mail/Fax senden',docsAllCases:'Dokumente: alle Fallakten',viewAllQualifications:'Qualifikationsmanager: alle Einträge',financePersonNames:'Personalkosten: Klarnamen',useFieldService:'Außendienstmodus nutzen',useExtension:'Browser-Erweiterung nutzen',
  menuFileExplorer:'Menü: Datei-Explorer',menuCaseFileGoalPlanning:'Menü: Bedarfe & Wille',menuSettingsFileExplorer:'Menü: Datei-Explorer-Einstellungen',menuCaseFileHousing:'Menü: Fallakte > Wohnen',
  viewBankData:'Bankdaten ansehen',manageBankConnections:'Banking-Verbindung verwalten',initiatePayments:'Überweisungen erstellen/freigeben',menuCaseFileBanking:'Menü: Fallakte > Banken',menuSettingsBanking:'Menü: Einstellungen > Banking',
  menuDashboard:'Menü: Dashboard',menuStammdaten:'Menü: Stammdaten',menuAiCase:'Menü: KI-Fallbesprechung',menuDocumentation:'Menü: Falldokumentation',menuCalendar:'Menü: Kalender',menuTasks:'Menü: Aufgaben',menuDeadlines:'Menü: Fristen',menuEmail:'Menü: E-Mail',menuAddressbook:'Menü: Adressbuch',menuCaseFile:'Menü: Fallakte',menuCaseOrganization:'Menü: Fallorganisation',menuOfficeOrganization:'Menü: Büroorganisation',menuBackup:'Menü: Sicherung',menuSettings:'Menü: Einstellungen',menuAdmin:'Menü: Admin-Panel',
  menuCaseFileArchive:'Untermenü: Fallakte > Archiv',menuCaseFileSendHistory:'Untermenü: Fallakte > Export- und Versandhistorie',menuCaseFileCash:'Untermenü: Fallakte > Handkasse',menuCaseFileAssets:'Untermenü: Fallakte > Vermögensaufstellung',menuCaseFileLivelihood:'Untermenü: Fallakte > Lebensunterhalt',menuCaseFileDebtRegulation:'Untermenü: Fallakte > Schuldenregulierung',menuCaseFileHealth:'Untermenü: Fallakte > Gesundheit',menuCaseFileApprovals:'Untermenü: Fallakte > Genehmigungen',menuCaseFileFolderGenerator:'Untermenü: Fallakte > Ordnergenerator',
  menuCaseOrgCases:'Untermenü: Fallorganisation > Fälle',menuCaseOrgArchive:'Untermenü: Fallorganisation > Fallarchiv',menuCaseOrgOverview:'Untermenü: Fallorganisation > Betreuungsübersicht',menuCaseOrgContactMonitor:'Untermenü: Fallorganisation > Kontaktmonitor',menuCaseOrgIntake:'Untermenü: Fallorganisation > Fallbeginn (Intake)',menuCaseOrgOuttake:'Untermenü: Fallorganisation > Fallabschluss (Outtake)',
  menuOfficeInbox:'Untermenü: Büroorganisation > Posteingang',menuOfficeOnlineForms:'Untermenü: Büroorganisation > Online-Formulare',menuOfficeFinance:'Untermenü: Büroorganisation > Finanzverwaltung',menuOfficeInvoices:'Untermenü: Büroorganisation > Ausgangsrechnungen',menuOfficeMileage:'Untermenü: Büroorganisation > Fahrtkostennachweis',menuOfficeQualifications:'Untermenü: Büroorganisation > Qualifikationsmanager',
  menuSettingsDataAdmin:'Untermenü: Einstellungen > Datenadministration',menuSettingsOfficeProfile:'Untermenü: Einstellungen > Bürostammdaten',menuSettingsSendAccounts:'Untermenü: Einstellungen > Export- und Versandkonten',menuSettingsMail:'Untermenü: Einstellungen > Mail-Einstellungen',menuSettingsCalendarContacts:'Untermenü: Einstellungen > Kalender, Aufgaben & Kontakte',menuSettingsMaps:'Untermenü: Einstellungen > Karten-Einstellungen',menuSettingsAi:'Untermenü: Einstellungen > KI-Direktverbindung',menuSettingsSystem:'Untermenü: Einstellungen > Systemdiagnose',
  menuAdminPanel:'Untermenü: Admin-Menü > Admin-Panel',menuAdminModeSwitch:'Untermenü: Admin-Menü > Modus wechseln',menuAdminFieldService:'Untermenü: Admin-Menü > Außendienst',menuAdminPassword:'Untermenü: Admin-Menü > Passwort ändern',menuAdminMySettings:'Untermenü: Admin-Menü > Meine Zugangsdaten',menuAdminExtensionTokens:'Untermenü: Admin-Menü > Erweiterungs-Zugänge',menuAdminLogout:'Untermenü: Admin-Menü > Abmelden'
};
window.__bueroorgMaps={BO_FREQ_OUT,BO_FREQ_IN,BO_COLORS,BO_RECUR,BO_PRIO,BO_TRIP_STATUS,BO_INBOX_STATUS,BO_RIGHT_COLS,BO_RIGHT_LABELS};

// ===== Datums-/Zahlen-Helfer =====
const BO_DAY0=Date.UTC(1899,11,30);
function boDateSerial(value){
  if(typeof value==='number'&&isFinite(value))return value;
  const s=String(value||'').trim();if(!s)return null;
  if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
  let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(m)return Math.round((Date.UTC(+m[1],+m[2]-1,+m[3])-BO_DAY0)/86400000);
  m=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if(m)return Math.round((Date.UTC(+m[3],+m[2]-1,+m[1])-BO_DAY0)/86400000);
  return null;
}
function boGermanDate(value){
  const s=String(value||'').trim();
  const m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m?`${m[3]}.${m[2]}.${m[1]}`:s;
}
function boIsoOf(value){
  const s=String(value||'').trim();
  const g=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return g?`${g[3]}-${g[2].padStart(2,'0')}-${g[1].padStart(2,'0')}`:s;
}
function boTimeFraction(iso){
  const m=String(iso||'').match(/[T ](\d{2}):(\d{2})/);if(!m)return null;
  return ((+m[1])*60+(+m[2]))/1440;
}
function boTodaySerial(){const d=new Date();return Math.round((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-BO_DAY0)/86400000)}
function boYearOf(value){const m=/(\d{4})/.exec(String(value||''));return m?m[1]:''}
function boHalfYearStart(){const now=new Date();return `${now.getFullYear()}-${now.getMonth()<6?'01':'07'}-01`}
function boNum(value){return typeof value==='number'?value:Number(String(value).replace(/\./g,(m,o,s)=>/\d,\d/.test(s)?'':m).replace(',','.'))}

// ===== Zell-Writer mit blockweiser Stil-Vererbung =====
function boCellEl(doc,rowNum,col){
  const sheetData=doc.getElementsByTagNameNS(BO_NS,'sheetData')[0];if(!sheetData)return null;
  const row=[...sheetData.getElementsByTagNameNS(BO_NS,'row')].find(r=>r.getAttribute('r')===String(rowNum));
  if(!row)return null;
  const ref=col+rowNum;
  return [...row.getElementsByTagNameNS(BO_NS,'c')].find(c=>c.getAttribute('r')===ref)||null;
}
function boClearCell(doc,rn,col){
  const cell=boCellEl(doc,rn,col);
  if(cell){cell.removeAttribute('t');while(cell.firstChild)cell.removeChild(cell.firstChild);}
}
function boMakeWriter(doc){
  function stylesOf(rowNum){
    const out={};
    const sheetData=doc.getElementsByTagNameNS(BO_NS,'sheetData')[0];if(!sheetData)return out;
    const row=[...sheetData.getElementsByTagNameNS(BO_NS,'row')].find(r=>r.getAttribute('r')===String(rowNum));
    if(!row)return out;
    for(const c of row.getElementsByTagNameNS(BO_NS,'c')){
      const m=(c.getAttribute('r')||'').match(/^([A-Z]+)\d+$/);const s=c.getAttribute('s');
      if(m&&s!=null)out[m[1]]=s;
    }
    return out;
  }
  function block(seedRow){
    const seeds=stylesOf(seedRow);
    return function set(rn,col,value,kind){
      kind=kind||'text';
      if(value===null||value===undefined||value===''){
        // Die kuratierte Vorlage markiert jeweils die erste Tabellenzeile als Rahmen-
        // Prototyp. Auch leere Felder muessen deshalb als echte, formatierte Zellen
        // angelegt werden; sonst endet der Rahmen mitten in einer exportierten Zeile.
        let blank=boCellEl(doc,rn,col);
        if(!blank&&seeds[col]!==undefined){phase4BlankCell(doc,rn,col);blank=boCellEl(doc,rn,col)}
        else if(blank)boClearCell(doc,rn,col);
        if(blank&&seeds[col]!==undefined)blank.setAttribute('s',seeds[col]);
        return;
      }
      if(kind==='date'){
        const serial=boDateSerial(value);
        if(serial===null)phase4SetCell(doc,rn,col,String(value),false);
        else if(seeds[col]===undefined)phase4SetCell(doc,rn,col,boGermanDate(value),false);
        else phase4SetCell(doc,rn,col,serial,true);
      }else if(kind==='time'){
        const f=boTimeFraction(value);
        if(f===null){if(boCellEl(doc,rn,col))boClearCell(doc,rn,col);return;}
        phase4SetCell(doc,rn,col,f,true);
      }else if(kind==='num'||kind==='numf'){
        const n=boNum(value);
        if(!isFinite(n))phase4SetCell(doc,rn,col,String(value),false);
        else phase4SetCell(doc,rn,col,n,true);
      }else{
        phase4SetCell(doc,rn,col,String(value),false);
      }
      const cell=boCellEl(doc,rn,col);
      // Bestehende, aber ungerahmte Reservezeilen (z.B. Zeile 6 ff.) werden beim
      // Befuellen bewusst auf den Rahmen-Prototyp der ersten Datenzeile umgestellt.
      if(cell&&seeds[col]!==undefined)cell.setAttribute('s',seeds[col]);
    };
  }
  return {block};
}

// Zeilen einfuegen inkl. Verbundzellen-Verschiebung (stammdatenInsertRows zieht Zeilen/Zellrefs/
// x14-sqrefs nach, kennt aber keine mergeCells - die Fahrtenbuch-Fusszeilen sind verbunden).
function boInsertRows(doc,fromRow,count,growFromRow){
  if(!count)return;
  window.stammdatenInsertRows(doc,fromRow,count,growFromRow);
  for(const mc of [...doc.getElementsByTagNameNS(BO_NS,'mergeCell')]){
    const ref=mc.getAttribute('ref')||'';const m=ref.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    if(!m)continue;
    const r1=+m[2],r2=+m[4];
    if(r1>=fromRow)mc.setAttribute('ref',`${m[1]}${r1+count}:${m[3]}${r2+count}`);
  }
}

// ===== Blatt-Klonen auf Textebene =====
function boEscXml(s){return ((typeof window!=='undefined'&&window.__xmlSauber)?window.__xmlSauber(s):String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function boSheetName(s){
  let n=String(s||'').replace(/[\[\]\*\?:\/\\]/g,'-').trim();
  if(n.length>31)n=n.slice(0,31);
  return n||'Blatt';
}
function boAttrs(tag){
  return Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map(x=>[x[1],x[2]]));
}
function boCloneWorksheetUid(path){
  const m=/\/sheet(?:B)?(\d+)\.xml$/i.exec(String(path||''));
  const n=m?Math.max(1,Number(m[1])||1):1;
  // Excel verwendet xr:uid als semantisch eindeutige Blattkennung. Das bloße Kopieren des
  // Prototyp-XMLs dupliziert diese Kennung und löst beim Öffnen die Reparaturmeldung aus.
  return `{B0C10E00-0000-4000-8000-${n.toString(16).toUpperCase().padStart(12,'0')}}`;
}
function boFormulaCellRef(ref){
  const m=/^(\$?)([A-Z]{1,3})(\$?)(\d+)$/i.exec(String(ref||''));
  if(!m)return null;
  const col=[...m[2].toUpperCase()].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0);
  return {absCol:!!m[1],col,absRow:!!m[3],row:Number(m[4])};
}
function boFormulaColName(n){
  let out='';n=Math.max(1,Math.min(16384,Number(n)||1));
  while(n){const r=(n-1)%26;out=String.fromCharCode(65+r)+out;n=Math.floor((n-1)/26)}
  return out;
}
function boShiftSharedFormula(formula,fromRef,toRef){
  const from=boFormulaCellRef(fromRef),to=boFormulaCellRef(toRef);
  if(!from||!to)return String(formula||'');
  const dc=to.col-from.col,dr=to.row-from.row;
  /* Nur ausserhalb von Excel-Stringliteralen verschieben. So bleibt z.B. "A1" Text, waehrend
     relative A1-Bezuege der Shared Formula mitwandern; $A$1 bleibt absolut. */
  return String(formula||'').split(/("(?:[^"]|"")*")/).map((part,i)=>{
    if(i%2)return part;
    return part.replace(/(^|[^A-Z0-9_.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Z0-9_(])/gi,
      (all,pre,absC,col,absR,row)=>{
        const c0=[...col.toUpperCase()].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0);
        const c=absC?c0:c0+dc,r=absR?Number(row):Number(row)+dr;
        if(c<1||c>16384||r<1||r>1048576)return all;
        return pre+absC+boFormulaColName(c)+absR+r;
      });
  }).join('');
}
function boNormalizeWorksheetFormulas(doc){
  const groups=new Map();
  const direct=(node,name)=>[...node.childNodes].find(n=>n.nodeType===1&&n.localName===name);
  for(const cell of [...doc.getElementsByTagNameNS(BO_NS,'c')]){
    const f=direct(cell,'f');if(!f||f.getAttribute('t')!=='shared')continue;
    const si=f.getAttribute('si');
    if(si===null)throw Object.assign(new Error('Shared Formula ohne si in '+(cell.getAttribute('r')||'?')+'.'),{code:'BO_SHARED_FORMULA'});
    if(!groups.has(si))groups.set(si,{master:null,cells:[]});
    const item={cell,f,ref:cell.getAttribute('r')||''};groups.get(si).cells.push(item);
    if(String(f.textContent||'').trim()){
      if(groups.get(si).master)throw Object.assign(new Error('Mehrere Urspruenge der Shared Formula si='+si+'.'),{code:'BO_SHARED_FORMULA'});
      groups.get(si).master=item;
    }
  }
  for(const [si,group] of groups){
    if(!group.master)throw Object.assign(new Error('Verwaiste Shared Formula si='+si+' (z.B. '+(group.cells[0]&&group.cells[0].ref||'?')+').'),{code:'BO_SHARED_FORMULA'});
    const seed=String(group.master.f.textContent||''),origin=group.master.ref;
    for(const item of group.cells){
      item.f.removeAttribute('t');item.f.removeAttribute('si');item.f.removeAttribute('ref');
      item.f.textContent=boShiftSharedFormula(seed,origin,item.ref);
      item.cell.removeAttribute('t');
      for(const v of [...item.cell.childNodes].filter(n=>n.nodeType===1&&n.localName==='v'))item.cell.removeChild(v);
    }
  }
  /* Auch regulaere Formeln bekommen keinen veralteten Cache. Excel berechnet sie beim Oeffnen
     aus der Formel neu; ein leerer oder typfalscher <v>-Wert darf nie den Reparaturdialog ausloesen. */
  for(const cell of [...doc.getElementsByTagNameNS(BO_NS,'c')]){
    if(!direct(cell,'f'))continue;
    for(const v of [...cell.childNodes].filter(n=>n.nodeType===1&&n.localName==='v'))cell.removeChild(v);
  }
  return doc;
}
function boNextWorksheetPartPath(ctx){
  let max=0;
  const paket=String(ctx&&ctx.relsXml||'')+'\n'+String(ctx&&ctx.ctXml||'');
  for(const m of paket.matchAll(/worksheets\/sheet(\d+)\.xml/g))max=Math.max(max,Number(m[1])||0);
  return `xl/worksheets/sheet${max+1}.xml`;
}
function boSyncAppSheetProperties(xml,wbXml){
  const names=[...String(wbXml||'').matchAll(/<sheet\b[^>]*\/>/g)]
    .map(m=>boAttrs(m[0]).name).filter(n=>n!==undefined);
  let out=String(xml||'');
  out=out.replace(/(<HeadingPairs>[\s\S]*?<vt:lpstr>Arbeitsblätter<\/vt:lpstr>[\s\S]*?<vt:i4>)\d+(<\/vt:i4>)/,
    `$1${names.length}$2`);
  const titel='<TitlesOfParts><vt:vector size="'+names.length+'" baseType="lpstr">'+
    names.map(n=>'<vt:lpstr>'+n+'</vt:lpstr>').join('')+'</vt:vector></TitlesOfParts>';
  out=out.replace(/<TitlesOfParts>[\s\S]*?<\/TitlesOfParts>/,titel);
  return out;
}
function boClonePlan(ctx,protoName,names){
  if(!names.length)return [];
  const escRe=protoName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const tagRe=new RegExp(`<sheet\\b[^>]*name="${escRe}"[^>]*/>`);
  const m0=ctx.wbXml.match(tagRe);
  if(!m0)throw new Error('Prototyp-Blatt fehlt in der Vorlage: '+protoName);
  let protoTag=m0[0];
  const protoRid=boAttrs(protoTag)['r:id'];
  const relRe=new RegExp(`<Relationship\\b[^>]*Id="${protoRid}"[^>]*/>`);
  const relTag=(ctx.relsXml.match(relRe)||[])[0];
  if(!relTag)throw new Error('Beziehung des Prototyp-Blatts fehlt: '+protoName);
  const rawTarget=boAttrs(relTag).Target||'';
  const protoPath='xl/'+rawTarget.replace(/^\//,'').replace(/^xl\//,'');
  const out=[{name:names[0],path:protoPath}];
  const renamed=protoTag.replace(/name="[^"]*"/,`name="${boEscXml(names[0])}"`);
  ctx.wbXml=ctx.wbXml.replace(protoTag,renamed);
  let insertAfter=renamed;
  for(let i=1;i<names.length;i++){
    let maxRid=0;for(const mm of ctx.relsXml.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+mm[1]);
    let maxSid=0;for(const mm of ctx.wbXml.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+mm[1]);
    const rid='rId'+(maxRid+1);
    // Excel akzeptiert laut OPC zwar beliebige Partnamen, speichert Arbeitsblätter selbst aber
    // strikt als sheetN.xml. Die Klone verwenden dasselbe Schema, damit Beziehungen,
    // Content-Types und Dokumenteigenschaften auch in Mac-Excel stabil zusammenpassen.
    const path=boNextWorksheetPartPath(ctx);
    const tag=`<sheet name="${boEscXml(names[i])}" sheetId="${maxSid+1}" r:id="${rid}"/>`;
    ctx.wbXml=ctx.wbXml.replace(insertAfter,insertAfter+tag);
    insertAfter=tag;
    ctx.relsXml=ctx.relsXml.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${path.split('/').pop()}"/></Relationships>`);
    ctx.ctXml=ctx.ctXml.replace('</Types>',`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
    ctx.partSources.set(path,protoPath);
    out.push({name:names[i],path});
  }
  return out;
}

// ===== Fristen-Arbeitsmappe (Nutzerwunsch) =====
// Eigenes Blatt „Fristen" in der Büroorganisations-Excel. Basic-Layout wie die übrigen Listenblätter
// (Titelzeile, Stand, Kopfzeile, Datenzeilen als inlineStr). Quelle = die Fristen des aktuell
// geöffneten Falls (state.caseData.fristen), mit „Fall"-Spalte zur eindeutigen Zuordnung.
const BO_FR_CATL={widerspruch:'Widerspruch / Rechtsmittel',antrag:'Antrag / Klage',anfangsbericht:'Anfangs-/Erstbericht',vermoegensverzeichnis:'Vermögensverzeichnis',jahresbericht:'Jahresbericht',rechnungslegung:'Rechnungslegung',verguetung:'Vergütung / Abrechnung',ueberpruefung:'Überprüfung / Verlängerung',genehmigung:'Betreuungsgerichtliche Genehmigung',behoerde:'Behörde / Sozialleistung',gesundheit:'Gesundheit / Reha / Pflege',steuer:'Steuer / Finanzamt',wiedervorlage:'Wiedervorlage / interne Prüfung',sonstige:'Sonstige Frist'};
const BO_FR_INTL={'':'einmalig',weekly:'wöchentlich',biweekly:'14-tägig',monthly:'monatlich',quarterly:'vierteljährlich',halfyear:'halbjährlich',yearly:'jährlich'};
const BO_FR_ROUTL={both:'Kalender + Aufgabe',calendar:'nur Kalender',todo:'nur Aufgabe',none:'nur Fristenliste'};
function boFrColL(i){let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26);}return s;}
function boFrDeDate(v){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(v||''));return m?`${m[3]}.${m[2]}.${m[1]}`:String(v||'');}
function boFrSheetXml(items){
  // items: [{caseLabel, fr}] über ALLE Fälle (büroweit). Rückwärtskompatibel: ein reines Fristen-Array
  // (ältere Aufrufer) wird als Fälle-ohne-Label behandelt.
  const list=(Array.isArray(items)?items:[]).map(x=>(x&&x.fr)?{caseLabel:x.caseLabel||'',fr:x.fr}:{caseLabel:'',fr:x});
  const rows=[];
  rows.push(['Fristen & Wiedervorlagen (alle Fälle)']);
  rows.push(['Stand: '+new Date().toLocaleDateString('de-DE')]);
  rows.push([]);
  rows.push(['Fall','Titel','Kategorie','Formular / Verfahren','Institution / Gegenüber','Bescheiddatum','Fällig am','Wiederholung','Eintrag in','Erinnerung vor Fristablauf (Tage)','Priorität','Status','Notiz']);
  list.slice().sort((a,b)=>{const cl=String(a.caseLabel||'').localeCompare(String(b.caseLabel||''),'de',{sensitivity:'base'});if(cl)return cl;const da=String(a.fr.dueDate||''),db=String(b.fr.dueDate||'');return da<db?-1:da>db?1:0;}).forEach(({caseLabel,fr})=>{
    rows.push([
      caseLabel||'',
      fr.title||BO_FR_CATL[fr.category]||'Frist',
      BO_FR_CATL[fr.category]||fr.category||'',
      fr.formName||'',
      fr.institution||'',
      boFrDeDate(fr.baseDate),
      boFrDeDate(fr.dueDate),
      BO_FR_INTL[fr.interval||'']||'einmalig',
      BO_FR_ROUTL[fr.routing||'both']||'Kalender + Aufgabe',
      String(Number(fr.remindDays)||0),
      fr.priority==='high'?'hoch':'normal',
      fr.status==='erledigt'?'erledigt':'offen',
      fr.note||''
    ]);
  });
  let maxCol=1;
  const body=rows.map((cells,ri)=>{
    const rn=ri+1;
    if(!cells.length)return `<row r="${rn}"/>`;
    maxCol=Math.max(maxCol,cells.length);
    const cs=cells.map((v,ci)=>{const val=String(v==null?'':v);if(val==='')return '';return `<c r="${boFrColL(ci)}${rn}" t="inlineStr"><is><t xml:space="preserve">${boEscXml(val)}</t></is></c>`;}).join('');
    return `<row r="${rn}">${cs}</row>`;
  }).join('');
  const dim=`A1:${boFrColL(maxCol-1)}${rows.length}`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    `<dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews>`+
    '<sheetFormatPr defaultRowHeight="15"/>'+
    '<cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="2" width="30" customWidth="1"/><col min="3" max="3" width="26" customWidth="1"/><col min="4" max="5" width="24" customWidth="1"/><col min="6" max="7" width="14" customWidth="1"/><col min="8" max="9" width="18" customWidth="1"/><col min="10" max="10" width="22" customWidth="1"/><col min="11" max="12" width="12" customWidth="1"/><col min="13" max="13" width="42" customWidth="1"/></cols>'+
    `<sheetData>${body}</sheetData></worksheet>`;
}
// Registriert das Blatt „Fristen" in workbook.xml/rels/[Content_Types].xml und stellt den Part-Inhalt
// über replacements bereit (der Zusammenbau schreibt partSources-Pfade aus replacements).
function boInjectFristenSheet(ctx,replacements,items){
  if(ctx.wbXml.indexOf('name="Fristen"')>=0)return; // Idempotenz
  const path='xl/worksheets/sheetFR1.xml';
  let maxRid=0;for(const mm of ctx.relsXml.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+mm[1]);
  let maxSid=0;for(const mm of ctx.wbXml.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+mm[1]);
  const rid='rId'+(maxRid+1);
  const tag=`<sheet name="Fristen" sheetId="${maxSid+1}" r:id="${rid}"/>`;
  ctx.wbXml=ctx.wbXml.replace('</sheets>',tag+'</sheets>');
  ctx.relsXml=ctx.relsXml.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheetFR1.xml"/></Relationships>`);
  ctx.ctXml=ctx.ctXml.replace('</Types>',`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
  ctx.partSources.set(path,path);
  replacements.set(path,new TextEncoder().encode(boFrSheetXml(items)));
}

// ===== Büro-Adressbuch-Blatt (Block 1, Nutzerwunsch) =====
// Orientiert am Adressverzeichnis-Blatt (gleiche Stammdatenspalten), aber FLACH (keine Zwischenkapitel)
// + Zusatzspalten „Fälle" (zugeordnete Fälle) und „ID(merge)" (Zusammenführungs-Kennung).
const BO_BA_COLS=['Status','Rolle','Anrede','Titel','Vorname','Nachname','Institution','Straße','Hausnummer','Hausbuchstabe','PLZ','Ort','Postfach','Telefon','Mobil','Mail','Fax','Fälle','ID(merge)'];
const BO_BA_FIELDS=['status','role','salutation','title','firstName','lastName','institution','street','house','houseLetter','postal','city','postbox','phone','mobile','email','fax','__cases','__mergeId'];
function boBaSheetXml(rows){
  const list=Array.isArray(rows)?rows:[];
  const data=[];
  data.push(['Büro-Adressbuch (alle Fälle)']);
  data.push(['Stand: '+new Date().toLocaleDateString('de-DE')]);
  data.push([]);
  data.push(BO_BA_COLS.slice());
  list.slice().sort((a,b)=>String((a.institution||a.lastName||'')).localeCompare(String(b.institution||b.lastName||''),'de')).forEach(r=>{
    data.push(BO_BA_FIELDS.map(f=>String(r[f]==null?'':r[f])));
  });
  let maxCol=1;
  const body=data.map((cells,ri)=>{
    const rn=ri+1;
    if(!cells.length)return `<row r="${rn}"/>`;
    maxCol=Math.max(maxCol,cells.length);
    const cs=cells.map((v,ci)=>{const val=String(v==null?'':v);if(val==='')return '';return `<c r="${boFrColL(ci)}${rn}" t="inlineStr"><is><t xml:space="preserve">${boEscXml(val)}</t></is></c>`;}).join('');
    return `<row r="${rn}">${cs}</row>`;
  }).join('');
  const dim=`A1:${boFrColL(maxCol-1)}${data.length}`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    `<dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews>`+
    '<sheetFormatPr defaultRowHeight="15"/>'+
    '<cols><col min="1" max="2" width="14" customWidth="1"/><col min="3" max="6" width="14" customWidth="1"/><col min="7" max="7" width="30" customWidth="1"/><col min="8" max="8" width="24" customWidth="1"/><col min="9" max="13" width="12" customWidth="1"/><col min="14" max="17" width="18" customWidth="1"/><col min="18" max="18" width="34" customWidth="1"/><col min="19" max="19" width="16" customWidth="1"/></cols>'+
    `<sheetData>${body}</sheetData></worksheet>`;
}
function boInjectBueroAddressSheet(ctx,replacements,rows){
  if(ctx.wbXml.indexOf('name="Büro-Adressbuch"')>=0)return;
  const path='xl/worksheets/sheetBA1.xml';
  let maxRid=0;for(const mm of ctx.relsXml.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+mm[1]);
  let maxSid=0;for(const mm of ctx.wbXml.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+mm[1]);
  const rid='rId'+(maxRid+1);
  const tag=`<sheet name="Büro-Adressbuch" sheetId="${maxSid+1}" r:id="${rid}"/>`;
  ctx.wbXml=ctx.wbXml.replace('</sheets>',tag+'</sheets>');
  ctx.relsXml=ctx.relsXml.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheetBA1.xml"/></Relationships>`);
  ctx.ctXml=ctx.ctXml.replace('</Types>',`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
  ctx.partSources.set(path,path);
  replacements.set(path,new TextEncoder().encode(boBaSheetXml(rows)));
}

// ===== Büro-Dokumente: Archiv- und Versandhistorie-Blätter (fallunabhängig, Nutzerwunsch) =====
// Sichert den fallunabhängigen Büro-Dokumente-Speicher (localStorage betreuungsbuero.bueroDocs.v1) als
// eigenständige Arbeitsblätter in der Büroorganisations-Excel – so sind Archiv und Versandhistorie der
// bürobezogenen Dokumente portabel/backupfähig.
// docs seit dem Voll-Audit 25.08.2026 abends mit dabei (Spiegel von bdocStore, buerodocs-script-v1):
// Archiv/Versand allein reichen für einen Restore nicht - ein nie archiviertes Büro-Dokument
// ginge beim Rechnerwechsel ersatzlos verloren.
function boLoadBdocStore(){try{const raw=localStorage.getItem('betreuungsbuero.bueroDocs.v1');const v=raw?JSON.parse(raw):null;if(v&&typeof v==='object')return {docs:(v.docs&&typeof v.docs==='object')?v.docs:{},archives:Array.isArray(v.archives)?v.archives:[],sends:Array.isArray(v.sends)?v.sends:[]};}catch(_e){}return {docs:{},archives:[],sends:[]};}
function boBdocField(entry,fid){try{const f=entry&&entry.fields&&entry.fields[fid];return String(f&&f.value!=null?f.value:'');}catch(_e){return '';}}
function boBdocStripHtml(html){try{const d=document.createElement('div');d.innerHTML=String(html||'');return (d.textContent||d.innerText||'').replace(/\s+/g,' ').trim();}catch(_e){return String(html||'');}}
function boSimpleSheetXml(titleLines,header,rows){
  const data=[];titleLines.forEach(t=>data.push([t]));data.push([]);data.push(header.slice());rows.forEach(r=>data.push(r.map(v=>String(v==null?'':v))));
  let maxCol=1;const body=data.map((cells,ri)=>{const rn=ri+1;if(!cells.length)return `<row r="${rn}"/>`;maxCol=Math.max(maxCol,cells.length);const cs=cells.map((v,ci)=>{const val=String(v==null?'':v);if(val==='')return '';return `<c r="${boFrColL(ci)}${rn}" t="inlineStr"><is><t xml:space="preserve">${boEscXml(val)}</t></is></c>`;}).join('');return `<row r="${rn}">${cs}</row>`;}).join('');
  const dim=`A1:${boFrColL(Math.max(0,maxCol-1))}${data.length}`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+`<dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="5" width="22" customWidth="1"/><col min="6" max="6" width="60" customWidth="1"/></cols><sheetData>${body}</sheetData></worksheet>`;
}
function boInjectExtraSheet(ctx,replacements,sheetName,fileBase,xml){
  if(ctx.wbXml.indexOf('name="'+sheetName+'"')>=0)return;
  const path='xl/worksheets/'+fileBase+'.xml';
  let maxRid=0;for(const mm of ctx.relsXml.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+mm[1]);
  let maxSid=0;for(const mm of ctx.wbXml.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+mm[1]);
  const rid='rId'+(maxRid+1);
  ctx.wbXml=ctx.wbXml.replace('</sheets>',`<sheet name="${sheetName}" sheetId="${maxSid+1}" r:id="${rid}"/></sheets>`);
  ctx.relsXml=ctx.relsXml.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${fileBase}.xml"/></Relationships>`);
  ctx.ctXml=ctx.ctXml.replace('</Types>',`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
  ctx.partSources.set(path,path);
  replacements.set(path,new TextEncoder().encode(xml));
}
function boInjectBdocArchiveSheet(ctx,replacements,archives){
  const list=Array.isArray(archives)?archives:[];
  const rows=list.map(a=>[String(a.docTitle||''),String(a.label||''),String(a.atDE||a.at||''),boBdocField(a,'bl_subject'),boBdocField(a,'bl_recipient_name'),boBdocStripHtml(boBdocField(a,'bl_body')).slice(0,600)]);
  const xml=boSimpleSheetXml(['Büro-Dokumente – Archiv (Versionen, fallunabhängig)','Stand: '+new Date().toLocaleDateString('de-DE')],['Dokument','Bezeichnung','Archiviert am','Betreff','Empfänger','Textauszug'],rows);
  boInjectExtraSheet(ctx,replacements,'Büro-Dokumente Archiv','sheetBD1',xml);
}
function boInjectBdocSendsSheet(ctx,replacements,sends){
  const list=Array.isArray(sends)?sends:[];
  const rows=list.map(s=>[String(s.docTitle||''),String(s.atDE||s.at||''),String(s.method||''),String(s.recipient||''),String(s.subject||'')]);
  const xml=boSimpleSheetXml(['Büro-Dokumente – Versand-/Exporthistorie (fallunabhängig)','Stand: '+new Date().toLocaleDateString('de-DE')],['Dokument','Datum','Ausgabeart','Empfänger','Betreff'],rows);
  boInjectExtraSheet(ctx,replacements,'Büro-Dokumente Versand','sheetBD2',xml);
}

// ===== Datensammlung (beide Modi) =====
async function boFetch(url){
  try{const r=await fetch(url,{credentials:'same-origin'});if(!r.ok)return null;return await r.json()}
  catch(_e){return null}
}
function boLoadLocalList(key){
  try{const raw=localStorage.getItem(key);const v=raw?JSON.parse(raw):[];return Array.isArray(v)?v:[]}
  catch(_e){return []}
}
const BO_DEMO_FAELLE=Object.freeze([
  Object.freeze({id:'de300001-0000-4000-8000-000000000001',label:'Auerbach, Margarete'}),
  Object.freeze({id:'de300002-0000-4000-8000-000000000002',label:'Kilic, Emre'}),
  Object.freeze({id:'de300003-0000-4000-8000-000000000003',label:'Rothenberg, Dieter'}),
  Object.freeze({id:'de300004-0000-4000-8000-000000000004',label:'Nowak, Halina'}),
  Object.freeze({id:'de300005-0000-4000-8000-000000000005',label:'Weidmann, Jonas'})
]);
const BO_DEMO_FALL_IDS=new Set(BO_DEMO_FAELLE.map(f=>f.id));
const BO_DEMO_FALL_LABELS=new Set(BO_DEMO_FAELLE.map(f=>f.label.toLocaleLowerCase('de')));
function boIstDemoNutzer(u){
  return !!(u&&(u.isDemo||u.is_demo))||/^Demo(?:Admin)?(?:[1-9]\d*)?$/i.test(String(u&&u.username||'').trim());
}
function boIstDemoFallId(v){return BO_DEMO_FALL_IDS.has(String(v||'').trim())}
function boIstDemoFallLabel(v){return BO_DEMO_FALL_LABELS.has(String(v||'').trim().toLocaleLowerCase('de'))}
function boIstDemoFallVerweis(v){
  const s=String(v||'').trim();
  return boIstDemoFallId(s)||BO_DEMO_FAELLE.some(f=>s===f.label||s.startsWith(f.label+' ('));
}
const BO_DEMO_WEG=Symbol('bo-demo-weg');
function boHatDirektenDemoBezug(o){
  if(!o||typeof o!=='object'||Array.isArray(o))return false;
  if(o.isDemo||o.is_demo)return true;
  const nutzer=[o.username,o.actorUsername,o.actor_username,o.fahrerUsername,o.fahrer_username,o.extra&&o.extra.username,o.details&&o.details.username];
  if(nutzer.some(v=>/^Demo(?:Admin)?(?:[1-9]\d*)?$/i.test(String(v||'').trim())))return true;
  if(boIstDemoFallId(o.id))return true;
  if([o.caseId,o.case_id,o.fallId,o.fall_id].some(boIstDemoFallId))return true;
  if((o.scopeType==='case'||o.scope_type==='case')&&boIstDemoFallId(o.scopeId||o.scope_id))return true;
  if((o.targetType==='case'||o.target_type==='case')&&boIstDemoFallId(o.targetId||o.target_id))return true;
  if([o.caseLabel,o.case_label,o.fallLabel,o.fall_label,o.betreuungsfall].some(boIstDemoFallLabel))return true;
  if(typeof o.__cases==='string'){
    const refs=o.__cases.split(';').map(s=>s.trim()).filter(Boolean);
    if(refs.length&&refs.every(boIstDemoFallVerweis))return true;
  }
  return false;
}
function boDemoWertBereinigen(v,key){
  if(typeof v==='string'&&['caseLabel','case_label','fallLabel','fall_label','fristenCaseLabel'].includes(String(key||''))&&boIstDemoFallVerweis(v))return BO_DEMO_WEG;
  if(typeof v==='string'&&key==='__cases'){
    const refs=v.split(';').map(s=>s.trim()).filter(s=>s&&!boIstDemoFallVerweis(s));
    return refs.length?refs.join('; '):BO_DEMO_WEG;
  }
  if(typeof v==='string'&&/_json$/i.test(String(key||''))){
    try{const p=JSON.parse(v);const c=boDemoWertBereinigen(p,'');return JSON.stringify(c===BO_DEMO_WEG?{}:c)}catch(_e){return v}
  }
  if(Array.isArray(v))return v.map(e=>boDemoWertBereinigen(e,'')).filter(e=>e!==BO_DEMO_WEG);
  if(!v||typeof v!=='object')return v;
  if(boHatDirektenDemoBezug(v))return BO_DEMO_WEG;
  const out={};
  Object.entries(v).forEach(([k,w])=>{
    if(boIstDemoFallId(k)||boIstDemoFallLabel(k))return;
    const c=boDemoWertBereinigen(w,k);if(c!==BO_DEMO_WEG)out[k]=c;
  });
  return out;
}
function boArbeitsdatenOhneDemo(data){
  const sauber=boDemoWertBereinigen(data,'');
  return sauber===BO_DEMO_WEG||!sauber||typeof sauber!=='object'?{}:sauber;
}
window.__boArbeitsdatenOhneDemo=boArbeitsdatenOhneDemo;
async function boCollectData(){
  const local=!!(window.isBueroLocalMode&&window.isBueroLocalMode());
  const L=local?(window.loadBueroLocal?window.loadBueroLocal():(window.bueroLocal||{})):null;
  const period=boHalfYearStart();
  const [finance,invoices,vehicles,trips,rates,drivers,transactions,receipts,inbox,events,todos,buActive,buArchive,profile,banks,employees,usersResp,sigResp,sigImgAllResp,mailTplResp]=await Promise.all([
    local?null:boFetch('/api/finance/entries'),
    local?null:boFetch('/api/invoices'),
    local?null:boFetch('/api/mileage/vehicles'),
    local?null:boFetch('/api/mileage/trips'),
    /* Fehlertest 30.08.2026: Diese sechs Abrufe (vier hier, zwei weiter unten) waren als
       EINZIGE in dieser Liste nicht modusbewusst. Lokal liegen alle /api-Routen hinter
       requireOnlineMode (server/index.js), im Datei-Betrieb gibt es überhaupt keinen Server -
       es waren also sechs sichere 403 je Aufruf, und aufgerufen wird beim Start UND bei jedem
       Besuch von „Datenverwaltung" (daBueroPresent, 3-Sekunden-Cache). Am Ergebnis ändert das
       Gate nichts: boFetch liefert bei 403 ohnehin null, und die Felder unten fallen damit auf
       denselben Wert zurück wie vorher (lokale Liste bzw. [] / null / ''). */
    local?null:boFetch('/api/mileage/rates'),
    local?null:boFetch('/api/mileage/drivers'),
    local?null:boFetch('/api/finance/transactions'),
    local?null:boFetch('/api/finance/receipts'),
    local?null:boFetch('/api/inbox'),
    local?null:boFetch('/api/calendar/events'),
    local?null:boFetch('/api/todos'),
    local?null:boFetch(`/api/betreuungsuebersicht?periodStart=${encodeURIComponent(period)}&scope=active`),
    local?null:boFetch(`/api/betreuungsuebersicht?periodStart=${encodeURIComponent(period)}&scope=archived`),
    local?null:boFetch('/api/office-profile'),
    local?null:boFetch('/api/office-profile/bank-accounts'),
    local?null:boFetch('/api/office-profile/employees'),
    /* ebenso (Begründung oben): Nutzerliste und Mail-Signatur sind reine Server-Werte -
       `users` bleibt lokal null, `mailSignature` leer, so wie schon vorher nach dem 403. */
    local?null:boFetch('/api/admin/users'),
    local?null:boFetch('/api/send-mail/signature'),
    // Unterschriften-BILDER (Nutzerwunsch 2026-07-17: Signaturen in der Büroorganisation-JSON
    // sichern/wiederherstellen). ?all=1 liefert als Admin ALLE (inkl. privater, mit Besitzer);
    // ohne Admin-Recht antwortet die Route 403 -> boFetch null -> Fallback unten auf die eigene Sicht.
    local?null:boFetch('/api/signatures?all=1'),
    // E-Mail-Vorlagen des Büros (Nutzerwunsch: neu angelegte Vorlagen in der Büro-JSON sichern).
    local?null:boFetch('/api/mailbox/templates')
  ]);
  // Voll-Audit 25.08.2026 abends: im Lokalmodus leben die Unterschriften-Bilder im Signatur-
  // Store (localStorage betreuungsbuero.signatures.v1, signatures-store-v1) - hier stand ein
  // leeres Array, obwohl der ZIP-Kommentar die signatureImages ausdrücklich als Restore-
  // Argument der JSON nennt. Jetzt trägt auch der Lokal-Export die Bilder; der Kommentar
  // der Gesamtsicherung stimmt damit wieder.
  const sigImages=local?boLoadLocalList('betreuungsbuero.signatures.v1'):((sigImgAllResp&&sigImgAllResp.signatures)||((await boFetch('/api/signatures'))||{}).signatures||[]);
  const buLocalItems=()=>{try{return window.__buLocalItems?window.__buLocalItems():[]}catch(_e){return []}};
  return boArbeitsdatenOhneDemo({
    isLocal:local,
    financeEntries:local?(L.financeEntries||[]):(finance?.entries||[]),
    invoiceEntries:local?(L.invoiceEntries||[]):(invoices?.invoices||[]),
    vehicles:local?(L.mileageVehicles||[]):(vehicles?.vehicles||[]),
    trips:local?(L.mileageTrips||[]):(trips?.trips||[]),
    rates:(local&&Array.isArray(L.mileageRates)&&L.mileageRates.length?L.mileageRates:null)||(rates?.rates||[]),
    drivers:drivers?.drivers||[],
    transactions:transactions?.transactions||[],
    receipts:receipts?.receipts||[],
    inboxDocs:local?(L.inboxDocuments||[]):(inbox?.documents||[]),
    events:local?boLoadLocalList(window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1'):(events?.events||[]),
    todos:local?boLoadLocalList(window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1'):(todos?.todos||[]),
    buActive:local?buLocalItems():(buActive?.items||[]),
    buArchive:local?[]:(buArchive?.items||[]),
    // Betreuungsübersicht-HISTORIE (Lokalmodus, Voll-Audit 25.08.2026 abends): buActive trägt
    // nur den AKTUELLEN Meldezeitraum - ältere (caseId,periodStart)-Einträge lebten bisher NUR
    // im Browser und fehlten in jeder Sicherung. Landet nur im JSON; online führt der Server.
    buOverviewEntries:local?(L.buOverviewEntries||[]):[],
    officeProfile:local?(L.officeProfile||{}):(profile?.profile||{}),
    officeBankAccounts:local?(L.officeBankAccounts||[]):(banks?.bankAccounts||[]),
    /* Personenregister (Etappe 1): online kommt das Mitarbeiter-Blatt aus /api/persons - ALLE
       aktiven internen Personen, auch die mit Konto (frueher fehlten Konto-Personen, wenn sie
       nicht als Mitarbeiter dupliziert waren). username im extra laesst boMatchUser exklusiv
       binden; Fallback bleibt Kennung/Name. */
    officeEmployees:local?(L.officeEmployees||[]):await (async()=>{try{
      const r=await fetch('/api/persons',{credentials:'same-origin'});
      if(!r.ok)return employees?.employees||[];
      /* Sicherungs-Audit 30.08.2026: die Profilfelder der PERSON (salutation, mobile,
         joinedAt/leftAt, notes - notes liefert die API nur Admins) reisen mit, und fuer
         Konto-lose kommt das VOLLE extra_json aus der employees-API dazu - vorher warf das
         Mapping beides weg, und der naechste Rundlauf ersetzte den gepflegten Bestand durch
         Leerfelder. */
      const extraJeId=new Map(((employees?.employees)||[]).map(e=>[e.id,e.extra||null]));
      return ((await r.json()).persons||[]).filter(p=>p.aktiv&&p.art!=='extern').map(p=>({
        id:p.id,firstName:p.firstName,lastName:p.lastName,role:p.funktion,email:p.email,
        phone:p.phone,mobile:p.mobile||'',salutation:p.salutation||'',joinedAt:p.joinedAt||'',
        leftAt:p.leftAt||'',notes:p.notes||'',maKennung:p.kennung,
        extra:p.username?{username:p.username}:(extraJeId.get(p.id)||null)}));
    }catch(_e){return employees?.employees||[]}})(),
    // Demo1..20 und DemoAdmin1..20 sind technische Vorführkonten. Reale Sitzungen sehen sie
    // serverseitig nicht; dieser zweite Filter hält auch ältere Serverstände aus dem Export.
    users:Array.isArray(usersResp?.users)?usersResp.users.filter(u=>!boIstDemoNutzer(u)):null,
    /* Ehrlichkeit der Sicherung (Audit 30.08.2026): ohne Admin-Nutzerliste fehlen die
       Konto-Spalten, ohne Klarnamen-Recht die Kennungen - der Export sagt es, statt eine
       vermeintlich vollstaendige Datei zu liefern. */
    exportHinweis:(!local&&!(usersResp?.users))?'Hinweis: Konto-Spalten (Rechte, Notizen, Kennungen …) sind in dieser Sicherung leer – vollständig exportiert nur ein Admin.':'',
    mailSignature:sigResp?.signature||'',
    // Unterschriften-Bilder (name/dataUrl/visibility/ownerUserId/ownerName) - landen NUR im
    // JSON-Export (der Excel-Bau liest gezielt und ignoriert dieses Feld).
    signatureImages:sigImages,
    // E-Mail-Vorlagen (nur die im Server hinterlegten büroweit/eigenen; die Standardvorlagen sind
    // fest eingebaut und müssen nicht gesichert werden). Landet nur im JSON, der Excel-Bau ignoriert es.
    mailTemplates:local?[]:((mailTplResp&&mailTplResp.templates)||[]),
    // Eigene Fristen ALLER Fälle (büroweit aggregiert, je Zeile mit Fall-Label) für das Blatt „Fristen".
    // Fällt (z.B. wenn die Fristen-Engine noch nicht geladen ist) auf den aktuellen Fall zurück.
    fristenItems:(typeof window.__frAllOwnFristen==='function')
      ? window.__frAllOwnFristen()
      : ((typeof state!=='undefined'&&state&&state.caseData&&Array.isArray(state.caseData.fristen))?state.caseData.fristen.map(fr=>({caseLabel:(window.caseLabelOf&&window.caseLabelOf(state))||'',fr})):[]),
    // Büro-Adressbuch (aggregiert über alle Fälle) für das Blatt „Büro-Adressbuch".
    bueroAddress:(typeof window.__baCollectRows==='function')?(window.__baCollectRows()||[]):[],
    // Fallunabhängige Büro-Dokumente: Archiv (Versionen) + Versand-/Exporthistorie für eigene Blätter.
    bdocArchives:boLoadBdocStore().archives,
    bdocSends:boLoadBdocStore().sends,
    // AKTUELLE Stände der Büro-Dokumente (st.docs): landet nur im JSON (der Excel-Bau liest
    // gezielt und ignoriert das Feld) - die JSON ist der Restore-Weg, die Blätter bleiben Ausgaben.
    bdocDocs:boLoadBdocStore().docs,
    fristenCaseLabel:(window.caseLabelOf&&typeof state!=='undefined'&&state&&state.caseData&&(state.caseData.person&&(state.caseData.person.firstName||state.caseData.person.lastName)))?window.caseLabelOf(state):''
  });
}

function boTripDriverName(data,t){
  if(t.fahrerName)return t.fahrerName;
  if(t.fahrerUserId!=null){
    const d=(data.drivers||[]).find(x=>String(x.id)===String(t.fahrerUserId));
    if(d)return d.name;
  }
  return '';
}
function boInitialsOf(name){return String(name||'').trim().split(/\s+/).map(w=>(w[0]||'')).join('').toUpperCase()}
function boUserByName(data,name){
  const nm=String(name||'').trim().toLowerCase();if(!nm)return null;
  return (data.users||[]).find(u=>{
    const full=((u.firstName||'')+' '+(u.lastName||'')).trim().toLowerCase();
    return full===nm||String(u.displayName||'').trim().toLowerCase()===nm;
  })||null;
}
function boMatchUser(data,e,x){
  const users=data.users||[];if(!users.length)return null;
  const uname=String(x.username||'').trim().toLowerCase();
  // Explizit gesetzter Nutzername BINDET exklusiv: existiert kein solches Login, wird bewusst
  // NICHT auf Kennung/Name zurueckgefallen (sonst wuerde z.B. "CZ" faelschlich am "admin"-Konto
  // haengen, nur weil die Klarnamen uebereinstimmen).
  if(uname)return users.find(u=>String(u.username).toLowerCase()===uname)||null;
  const mk=String(e.maKennung||'').trim().toLowerCase();
  if(mk){const u=users.find(u=>String(u.maKennung||'').trim().toLowerCase()===mk);if(u)return u;}
  return boUserByName(data,((e.firstName||'')+' '+(e.lastName||'')).trim());
}
function boYNLO(perms,key){
  const l=!!(perms&&perms.local&&perms.local[key]),o=!!(perms&&perms.online&&perms.online[key]);
  return l&&o?'Y':(l?'L':(o?'O':'N'));
}
function boYN(v){return v?'Y':'N'}
function boColorLabel(key){const c=BO_COLORS.find(c=>c.key===String(key||''));return c&&c.key?c.label:''}
function boParseRec(raw){
  if(!raw)return null;
  try{const v=typeof raw==='string'?JSON.parse(raw):raw;return v&&typeof v==='object'&&v.freq?v:null}
  catch(_e){return null}
}

// ===== Hauptbau =====
// ===== Qualifikationen-Blatt (Qualifikationsmanager) =====
// Gleiches erprobtes Muster wie boInjectFristenSheet/boInjectBueroAddressSheet: das Blatt wird zur
// LAUFZEIT in die Arbeitsmappe eingehängt (neue rId + sheetId + Content-Type-Override). Die
// Server-Binärvorlage bleibt dadurch unangetastet – bestehende Blätter können nicht beschädigt werden.
function boQualiSheetXml(rows){
  const data=[];
  data.push(['Qualifikationsmanager – Mitarbeitende und Betreuer']);
  data.push(['Stand: '+new Date().toLocaleDateString('de-DE')]);
  data.push([]);
  (Array.isArray(rows)?rows:[]).forEach(r=>data.push((r||[]).map(v=>String(v==null?'':v))));
  let maxCol=1;
  const body=data.map((cells,ri)=>{
    const rn=ri+1;
    if(!cells.length)return `<row r="${rn}"/>`;
    maxCol=Math.max(maxCol,cells.length);
    const cs=cells.map((v,ci)=>{const val=String(v==null?'':v);if(val==='')return '';return `<c r="${boFrColL(ci)}${rn}" t="inlineStr"><is><t xml:space="preserve">${boEscXml(val)}</t></is></c>`;}).join('');
    return `<row r="${rn}">${cs}</row>`;
  }).join('');
  const dim=`A1:${boFrColL(Math.max(0,maxCol-1))}${data.length}`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    `<dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews>`+
    '<sheetFormatPr defaultRowHeight="15"/>'+
    '<cols><col min="1" max="1" width="26" customWidth="1"/><col min="2" max="2" width="22" customWidth="1"/><col min="3" max="4" width="16" customWidth="1"/><col min="5" max="5" width="32" customWidth="1"/><col min="6" max="6" width="20" customWidth="1"/><col min="7" max="7" width="34" customWidth="1"/><col min="8" max="8" width="30" customWidth="1"/><col min="9" max="11" width="16" customWidth="1"/><col min="12" max="12" width="40" customWidth="1"/></cols>'+
    `<sheetData>${body}</sheetData></worksheet>`;
}
function boSanitizeXlsxEntries(entries){
  const enc=new TextEncoder(),dec=new TextDecoder();
  const out=[];
  const colNo=col=>String(col||'').split('').reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0);
  const sortWorksheetRowsAndCells=xml=>{
    try{
      const doc=new DOMParser().parseFromString(xml,'application/xml');
      if(doc.querySelector('parsererror'))return xml;
      /* Shared Formulas sind Paketlogik, keine blosse XML-Syntax. Sobald fillInvoices einen
         Gruppenursprung (z.B. J5) durch eine Einzel-Formel ersetzt, waeren die unveraenderten
         Folgezellen (z.B. J19 mit si=0) verwaist. Vor dem Packen wird jede Gruppe deshalb in
         vollstaendige Einzel-Formeln aufgeloest; fehlende Urspruenge brechen den Export ab. */
      boNormalizeWorksheetFormulas(doc);
      const rows=[...doc.getElementsByTagNameNS(BO_NS,'row')];
      rows.forEach(row=>{
        const cells=[...row.childNodes].filter(n=>n.nodeType===1&&n.localName==='c');
        if(cells.length<2)return;
        const sorted=cells.slice().sort((a,b)=>{
          const ca=((a.getAttribute('r')||'').match(/^([A-Z]+)/)||[])[1]||'';
          const cb=((b.getAttribute('r')||'').match(/^([A-Z]+)/)||[])[1]||'';
          return colNo(ca)-colNo(cb);
        });
        if(cells.every((c,i)=>c===sorted[i]))return;
        sorted.forEach(c=>row.appendChild(c));
      });
      /* Excel verlangt innerhalb von <sheetData> streng aufsteigende row/@r-Werte. Unsere
         Zeileninsertion passte die Referenzen korrekt an, liess verschobene DOM-Knoten aber an
         ihrer alten Position stehen (z. B. 90 vor 48). Genau das loeste den Reparaturdialog aus. */
      const sheetData=[...doc.getElementsByTagNameNS(BO_NS,'sheetData')][0];
      if(sheetData){
        const sortedRows=rows.slice().sort((a,b)=>(Number(a.getAttribute('r'))||0)-(Number(b.getAttribute('r'))||0));
        sortedRows.forEach(row=>sheetData.appendChild(row));
      }
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/,'');
    }catch(e){if(e&&e.code==='BO_SHARED_FORMULA')throw e;return xml;}
  };
  (Array.isArray(entries)?entries:[]).forEach(e=>{
    if(!e||!e.name)return;
    if(e.name==='xl/calcChain.xml')return;
    if(!/(\.xml|\.rels)$/i.test(e.name)){out.push(e);return;}
    let xml=dec.decode(e.data);
    const old=xml;
    // Excel repariert Arbeitsmappen mit leeren Formel-Caches (<v/>). Ohne Cache rechnet Excel sauber neu.
    xml=xml.replace(/(<c\b[^>]*>\s*<f\b[\s\S]*?<\/f>)\s*<v\s*\/>\s*(<\/c>)/g,'$1$2');
    // Die Vorlage enthaelt x14-Datenvalidierungs-Erweiterungen. Mac-Excel repariert diese nach
    // unseren Blattklon-/Zeilenwachstumsoperationen teils als "entfernte Features"; Nutzdaten
    // haengen nicht daran, daher entfernen wir sie im Export zugunsten einer stabilen Arbeitsmappe.
    if(/^xl\/worksheets\/[^/]+\.xml$/i.test(e.name)){
      xml=xml.replace(/<extLst>[\s\S]*?<\/extLst>/g,'');
      xml=sortWorksheetRowsAndCells(xml);
    }
    if(e.name==='[Content_Types].xml')xml=xml.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/g,'');
    if(e.name==='xl/_rels/workbook.xml.rels')xml=xml.replace(/<Relationship\b[^>]*Target="calcChain\.xml"[^>]*\/>/g,'');
    out.push(xml===old?e:{name:e.name,data:enc.encode(xml)});
  });
  /* Der Generator schreibt neue Texte bewusst als inlineStr und leert dabei alte Shared-String-
     Zellen. Dadurch ist sharedStrings/@count aus der Vorlage nicht mehr wahr. Excel wertet diese
     paketweite Anzahl strenger als LibreOffice und meldet eine Reparatur, obwohl jedes XML einzeln
     wohlgeformt ist. Deshalb werden count UND uniqueCount aus den fertigen Parts neu bestimmt. */
  let sharedCount=0,maxSharedIndex=-1;
  for(const e of out){
    if(!/^xl\/worksheets\/[^/]+\.xml$/i.test(e.name))continue;
    const doc=new DOMParser().parseFromString(dec.decode(e.data),'application/xml');
    if(doc.querySelector('parsererror'))continue;
    for(const cell of [...doc.getElementsByTagNameNS(BO_NS,'c')]){
      if(cell.getAttribute('t')!=='s')continue;
      sharedCount++;
      const v=[...cell.childNodes].find(n=>n.nodeType===1&&n.localName==='v');
      if(v)maxSharedIndex=Math.max(maxSharedIndex,Number(v.textContent)||0);
    }
  }
  const sstEntry=out.find(e=>e.name==='xl/sharedStrings.xml');
  if(sstEntry){
    const sst=new DOMParser().parseFromString(dec.decode(sstEntry.data),'application/xml');
    if(!sst.querySelector('parsererror')){
      const uniqueCount=sst.getElementsByTagNameNS(BO_NS,'si').length;
      if(maxSharedIndex>=uniqueCount)throw new Error('Die Arbeitsmappe waere beschaedigt gewesen: Shared-String-Index '+maxSharedIndex+' bei nur '+uniqueCount+' Eintraegen.');
      sst.documentElement.setAttribute('count',String(sharedCount));
      sst.documentElement.setAttribute('uniqueCount',String(uniqueCount));
      const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(sst).replace(/^<\?xml[^>]*\?>/,'');
      sstEntry.data=enc.encode(xml);
    }
  }
  return out;
}
function boNormalizeWorkbookSheetIds(xml){
  let n=1;
  return String(xml||'').replace(/<sheet\b[^>]*\/>/g,tag=>{
    let out=tag.replace(/sheetId="\d+"/,`sheetId="${n++}"`);
    if(!/\sstate=/.test(out))out=out.replace('/>',' state="visible"/>');
    return out;
  });
}
function boInjectQualifikationenSheet(ctx,replacements,rows){
  if(ctx.wbXml.indexOf('name="Qualifikationen"')>=0)return; // Idempotenz
  const path='xl/worksheets/sheetQM1.xml';
  let maxRid=0;for(const mm of ctx.relsXml.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+mm[1]);
  let maxSid=0;for(const mm of ctx.wbXml.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+mm[1]);
  const rid='rId'+(maxRid+1);
  ctx.wbXml=ctx.wbXml.replace('</sheets>',`<sheet name="Qualifikationen" sheetId="${maxSid+1}" r:id="${rid}"/></sheets>`);
  ctx.relsXml=ctx.relsXml.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheetQM1.xml"/></Relationships>`);
  ctx.ctXml=ctx.ctXml.replace('</Types>',`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
  ctx.partSources.set(path,path);
  replacements.set(path,new TextEncoder().encode(boQualiSheetXml(rows)));
}
/* Nutzerlauf 25.08.2026 20:58 („Prototyp-Blatt fehlt in der Vorlage: Fahrtenbuch KFZ"): die am
   28.07.2026 neu generierte 21-Blatt-Servervorlage schreibt workbook.xml im OpenXML-SDK-Stil -
   Namespace-Praefix (<x:sheet .../>) und xmlns:r NUR je Element statt am Root. SAEMTLICHE
   Text-Anker dieses Blocks (boClonePlan, sheetMap, boNormalizeWorkbookSheetIds, die
   </sheets>-Injektionen) erwarten aber praefixfreie Tags; und neu eingefuegte Tags
   (<sheet ... r:id="rIdN"/>) tragen kein eigenes xmlns:r - ohne Root-Deklaration waere das
   fertige workbook.xml Namespace-ungueltig und das ODS-/CSV-Ruecklesen (DOMParser) fiele still
   leer aus. Deshalb wird die Vorlage EINMAL beim Laden normalisiert (Praefix der
   spreadsheetml-Hauptnamespace entfernen, xmlns:r am Root sicherstellen), statt jeden
   Text-Anker einzeln praefix-tolerant aufzuweichen. */
function boNormalizeTemplateWorkbookXml(xml){
  let s=String(xml||'');
  const m=s.match(/xmlns:([A-Za-z][\w.-]*)="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/);
  if(m){
    const p=m[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    s=s.replace(new RegExp('<'+p+':','g'),'<').replace(new RegExp('</'+p+':','g'),'</');
    s=s.replace(m[0],'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"');
  }
  if(!/<workbook\b[^>]*\sxmlns:r=/.test(s))
    s=s.replace(/<workbook\b/,'<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
  return s;
}
async function boLoadTemplateBytes(){
  const local=!!(window.isBueroLocalMode&&window.isBueroLocalMode());
  /* Patch 0.7.4: Eine per Doppelklick geoeffnete file://-HTML besitzt keinen
     /api/templates-Endpunkt. Die kuratierte Bueroorganisations-Vorlage ist bereits
     vollstaendig in der HTML eingebettet; lokal muss genau diese Rohvorlage verwendet
     werden. Bewusst nur die rohe eingebettete Vorlage lesen: der asynchrone Upgrade-
     Weg baut wiederum eine Bueroorganisationsmappe und wuerde hier rekursiv werden. */
  if(local&&typeof window.__curatedTemplateBytes==='function'){
    const embedded=window.__curatedTemplateBytes('bueroorganisation');
    if(embedded&&embedded.byteLength){
      return embedded.buffer.slice(embedded.byteOffset,embedded.byteOffset+embedded.byteLength);
    }
  }
  const res=await fetch('/api/templates/bueroorganisation',{credentials:'same-origin'});
  if(!res.ok)throw new Error('Büroorganisations-Vorlage konnte nicht geladen werden.');
  return await res.arrayBuffer();
}
async function boBuildWorkbook(dataOverride){
  if(window.__demoModus)throw new Error('Demo-Daten werden nicht exportiert.');
  const data=boArbeitsdatenOhneDemo(dataOverride||await boCollectData());
  const buf=await boLoadTemplateBytes();
  const archive=XLSX.open(buf);
  const dec=new TextDecoder();
  const readText=async(p)=>dec.decode(await archive.read(p));
  const ctx={
    wbXml:boNormalizeTemplateWorkbookXml(await readText('xl/workbook.xml')),
    relsXml:await readText('xl/_rels/workbook.xml.rels'),
    ctXml:await readText('[Content_Types].xml'),
    appXml:await readText('docProps/app.xml'),
    partSources:new Map(),cloneCounter:1
  };

  // --- Fahrtenbuch-Plaene (vor dem sheetMap-Aufbau, da sie workbook.xml veraendern) ---
  const vehicles=data.vehicles||[];
  const trips=data.trips||[];
  const vehicleById=new Map(vehicles.map(v=>[v.id,v]));
  // Dateiweite Jahresblock-Zuordnung (siehe fillTrip): Block 1 = aeltestes Fahrtenjahr,
  // Block 2 = naechstes; ohne Fahrten aktuelles + naechstes Jahr.
  const allTripYears=[...new Set(trips.map(t=>boYearOf(t.datum)).filter(Boolean))].sort();
  const blockYears=allTripYears.slice(0,2);
  if(!blockYears.length){const y=new Date().getFullYear();blockYears.push(String(y))}
  if(blockYears.length===1)blockYears.push(String(Number(blockYears[0])+1));
  const usedNames=new Set(['Bürostammdaten','Organisation','Betreuungsübersicht','Archiv','Finanzen','Ausgangsrechnungen','Buchhaltung','Eingangsrechnungen','Kalender','Aufgaben','Fristen','Büro-Adressbuch','Büro-Dokumente Archiv','Büro-Dokumente Versand','Qualifikationen','Posteingang','Fahrzeuge','Promptübersicht','Daten']);
  const hasProtoSheet=name=>ctx.wbXml.indexOf(`name="${boEscXml(name)}"`)>=0;
  function uniqueName(base){
    let n=boSheetName(base),i=2;
    while(usedNames.has(n)){n=boSheetName(base.slice(0,27)+' '+i);i++}
    usedNames.add(n);return n;
  }
  let kfzPlan=vehicles.map((v,i)=>({vehicle:v,trips:trips.filter(t=>t.vehicleId===v.id),name:uniqueName('Fahrtenbuch '+(v.kennzeichen||('KFZ '+(i+1))))}));
  if(data.blankTemplate&&!kfzPlan.length&&hasProtoSheet('Fahrtenbuch KFZ'))kfzPlan=[{vehicle:{kennzeichen:''},trips:[],name:uniqueName('Fahrtenbuch KFZ')}];
  const drvMap=new Map();
  trips.forEach(t=>{
    const n=boTripDriverName(data,t);if(!n)return;
    if(!drvMap.has(n))drvMap.set(n,[]);
    drvMap.get(n).push(t);
  });
  function driverOrder(name){
    const ui=(data.users||[]).findIndex(u=>((u.firstName||'')+' '+(u.lastName||'')).trim()===name||u.displayName===name);
    if(ui>=0)return ui;
    const ei=(data.officeEmployees||[]).findIndex(e=>((e.firstName||'')+' '+(e.lastName||'')).trim()===name);
    return ei>=0?100+ei:1000;
  }
  let drvPlan=[...drvMap.entries()].map(([name,ts])=>{
    const u=boUserByName(data,name);
    return {driverName:name,trips:ts,kuerzel:(u&&u.initials)||boInitialsOf(name)};
  }).sort((a,b)=>driverOrder(a.driverName)-driverOrder(b.driverName)||a.driverName.localeCompare(b.driverName));
  if(data.blankTemplate&&!drvPlan.length&&hasProtoSheet('Fahrtenbuch Fahrer'))drvPlan=[{driverName:'',trips:[],kuerzel:'',name:uniqueName('Fahrtenbuch Fahrer')}];
  else drvPlan.forEach(p=>{p.name=uniqueName('Fahrtenbuch '+(p.kuerzel||boInitialsOf(p.driverName)))});
  const kfzSheets=boClonePlan(ctx,'Fahrtenbuch KFZ',kfzPlan.map(p=>p.name));
  const drvSheets=boClonePlan(ctx,'Fahrtenbuch Fahrer',drvPlan.map(p=>p.name));
  kfzSheets.forEach((s,i)=>{kfzPlan[i].path=s.path});
  drvSheets.forEach((s,i)=>{drvPlan[i].path=s.path});

  // --- Blattverzeichnis (nach dem Klonen, damit auch Klone enthalten sind) ---
  function sheetMap(){
    const rel={};
    for(const mm of ctx.relsXml.matchAll(/<Relationship\b[^>]*\/>/g)){
      const a=boAttrs(mm[0]);if(a.Id&&a.Target)rel[a.Id]=a.Target;
    }
    const out={};
    for(const mm of ctx.wbXml.matchAll(/<sheet\b[^>]*\/>/g)){
      const a=boAttrs(mm[0]);const t=rel[a['r:id']];if(!t)continue;
      const p=t.replace(/^\//,'').replace(/^xl\//,'');
      const name=String(a.name||'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"');
      out[name]='xl/'+p;
    }
    return out;
  }
  const SM=sheetMap();
  const replacements=new Map();
  async function docFor(path){
    const srcPath=ctx.partSources.get(path)||path;
    const src=await archive.read(srcPath);
    if(!src)throw new Error('Blatt fehlt in der Vorlage: '+path);
    const d=new DOMParser().parseFromString(dec.decode(src),'application/xml');
    if(d.querySelector('parsererror'))throw new Error('Blatt-XML ungültig: '+path);
    /* Muss VOR der Datenbefuellung laufen: Die kuratierte Vorlage speichert J5:J1004 als
       Shared-Formula-Gruppen. fillInvoices ersetzt reale Rechnungszeilen einzeln; ohne diese
       Aufloesung blieben darunter Folgezellen ohne Gruppenursprung und Excel reparierte die Mappe. */
    boNormalizeWorksheetFormulas(d);
    if(ctx.partSources.has(path)){
      // Jeder Fahrtenbuchklon braucht eine eigene Excel-Revisionskennung. Ohne diese Änderung
      // sind ZIP und XML zwar formal gültig, Excel erkennt aber doppelte Blattidentitäten.
      d.documentElement.setAttributeNS(
        'http://schemas.microsoft.com/office/spreadsheetml/2014/revision',
        'xr:uid',boCloneWorksheetUid(path)
      );
    }
    return d;
  }
  function stash(path,doc){
    const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/,'');
    replacements.set(path,new TextEncoder().encode(xml));
  }
  function writeDimension(doc){
    try{if(typeof window.updateSheetDimension==='function')window.updateSheetDimension(doc);}catch(_e){}
  }
  let rateRowOff=0;
  const warnings=[];
  if(data.exportHinweis)warnings.push(data.exportHinweis);
  if(allTripYears.length>2)warnings.push(`Fahrten aus ${allTripYears.length} Jahren vorhanden - die Vorlage fasst 2 Jahresblöcke, geschrieben wurden ${blockYears.join(' und ')}.`);

  // --- Bürostammdaten ---
  async function fillBuero(){
    const path=SM['Bürostammdaten'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    w.block(2)(2,'B',boTodaySerial(),'date');
    const p=data.officeProfile||{};
    const pw=w.block(5);
    [[5,p.companyName],[6,p.salutation],[7,p.firstName],[8,p.lastName],[9,p.academicDegree],[10,p.street],[12,p.city],[13,p.country],[14,p.phone],[15,p.mobile],[16,p.email],[17,p.fax],[18,p.website],[19,p.taxNumber],[20,p.vatId]].forEach(([r,v])=>pw(r,'B',v||'','text'));
    // PLZ: fuehrende-Null-freie 5-Steller als ZAHL (so haelt sie auch die Nutzerdatei), sonst Text.
    const plz=String(p.postalCode||'').trim();
    pw(11,'B',/^[1-9]\d{4}$/.test(plz)?Number(plz):plz,/^[1-9]\d{4}$/.test(plz)?'num':'text');
    const banks=data.officeBankAccounts||[];
    let off1=0;
    // Neue kuratierte Vorlage: Bankzeilen 33/34, Mitarbeitende beginnt in Zeile 35.
    if(banks.length>2){off1=banks.length-2;boInsertRows(doc,35,off1,33)}
    const bw=w.block(33);
    banks.forEach((b,i)=>{
      const rn=33+i;
      bw(rn,'A',b.bankName||'','text');bw(rn,'B',b.iban||'','text');bw(rn,'C',b.bic||'','text');bw(rn,'D',b.accountHolder||'','text');bw(rn,'E',b.accountType||'','text');
    });
    const emps=data.officeEmployees||[];
    const eBase=39+off1;
    // Neue kuratierte Vorlage: Datenzeile 39, Zeile 40 bleibt IMMER als sichtbarer
    // Abstand frei, Mail-Signatur beginnt in Zeile 41. Weitere Mitarbeitende werden
    // vor dem Signaturblock eingeschoben; die letzte neu entstandene Zeile bleibt frei.
    const empCap=(41+off1)-eBase-1;
    let off2=0;
    if(emps.length>empCap){off2=emps.length-empCap;boInsertRows(doc,41+off1,off2,eBase)}
    const ew=w.block(eBase);
    const headRow=eBase-1,headW=w.block(headRow);
    for(const [col,key] of BO_RIGHT_COLS)headW(headRow,col,BO_RIGHT_LABELS[key]||key,'text');
    try{
      const src=boCellEl(doc,headRow,'AK');
      for(const [col] of BO_RIGHT_COLS){
        const dst=boCellEl(doc,headRow,col);
        if(src&&dst&&src.getAttribute('s'))dst.setAttribute('s',src.getAttribute('s'));
      }
    }catch(_e){}
    emps.forEach((e,i)=>{
      const rn=eBase+i;
      const x=(e.extra&&typeof e.extra==='object')?e.extra:(typeof e.extra==='string'?(function(){try{return JSON.parse(e.extra)}catch(_e){return {}}})():{});
      const u=boMatchUser(data,e,x);
      ew(rn,'A',e.firstName||(u?u.firstName:'')||'','text');
      ew(rn,'B',e.lastName||(u?u.lastName:'')||'','text');
      ew(rn,'C',(u?u.username:'')||x.username||'','text');
      ew(rn,'D',(u?u.displayName:'')||x.displayName||'','text');
      ew(rn,'E',(u?u.initials:'')||x.initials||'','text');
      ew(rn,'F',e.role||(u?u.jobTitle:'')||'','text');
      ew(rn,'G',e.email||(u?u.email:'')||'','text');
      ew(rn,'H',e.phone||(u?u.phone:'')||'','text');
      ew(rn,'I',e.mobile||(u?u.mobile:'')||x.mobile||'','text');
      // Die kuratierte Mitarbeitendenzeile hat in J/K bewusst Allgemeinformat. Als
      // Excel-Serial waeren Daten deshalb als 43831 o.ae. sichtbar; hier lesbar als
      // deutscher Datumstext schreiben (Import akzeptiert dieses Format ebenfalls).
      ew(rn,'J',boGermanDate(e.joinedAt||(u?u.joinedAt:'')||x.joinedAt||''),'text');
      ew(rn,'K',boGermanDate(e.leftAt||(u?u.leftAt:'')||x.leftAt||''),'text');
      ew(rn,'L',(u?u.calendarColor:'')||x.calendarColor||'','text');
      ew(rn,'M',e.notes||(u?u.notes:'')||x.notes||'','text');
      ew(rn,'N',u?boYN(u.isAdmin):(x.admin||''),'text');
      ew(rn,'O',u?boYN(u.allowLocal):(x.allowLocal||''),'text');
      ew(rn,'P',u?boYN(u.allowOnline):(x.allowOnline||''),'text');
      ew(rn,'Q',u?boYN(u.allowModeSwitch):(x.modeSwitch||''),'text');
      for(const [col,key] of BO_RIGHT_COLS){
        ew(rn,col,u?boYNLO(u.permissions,key):((x.rights&&x.rights[key])||''),'text');
      }
      try{
        const src=boCellEl(doc,rn,'AK');
        for(const [col] of BO_RIGHT_COLS){
          const dst=boCellEl(doc,rn,col);
          if(src&&dst&&src.getAttribute('s'))dst.setAttribute('s',src.getAttribute('s'));
        }
      }catch(_e){}
      ew(rn,'AF',(u?u.createdAt:'')||x.createdAtText||'','text');
      ew(rn,'AG',u?boYN(u.active):(x.active||''),'text');
      ew(rn,'AH',e.maKennung||(u?u.maKennung:'')||'','text');
      ew(rn,'AI',e.salutation||(u?u.salutation:'')||x.salutation||'','text');
    });
    const sigRow=43+off1+off2;
    w.block(sigRow)(sigRow,'A',data.mailSignature||'','text');
    try{if(typeof window.updateSheetDimension==='function')window.updateSheetDimension(doc);}catch(_e){}
    stash(path,doc);
  }

  // --- Betreuungsübersicht / Archiv ---
  async function fillBu(name,items,withPeriod){
    const path=SM[name];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    w.block(2)(2,'B',boTodaySerial(),'date');
    if(withPeriod)w.block(3)(3,'B',boHalfYearStart(),'date');
    const rw=w.block(6);
    (items||[]).forEach((it,i)=>{
      const rn=6+i;
      [['A',it.court],['B',it.fileNumber],['C',it.lastName],['D',it.firstName],['E',it.authority],['F',it.preliminaryOrderDate],['G',it.homePlacement],['H',it.startDate],['I',it.takeoverDate],['J',it.nextAccountingDue],['K',it.aenderungsart],['L',it.uebergabeAn]].forEach(([c,v])=>rw(rn,c,v||'','text'));
    });
    stash(path,doc);
  }

  // --- Finanzen ---
  async function fillFinanzen(){
    const path=SM['Finanzen'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    w.block(2)(2,'B',boTodaySerial(),'date');
    const E=data.financeEntries||[];
    const la=E.filter(e=>e.kind==='ausgabe'&&e.frequenz!=='einmalig');
    const le=E.filter(e=>e.kind==='einnahme'&&e.frequenz!=='einmalig');
    const ea=E.filter(e=>e.kind==='ausgabe'&&e.frequenz==='einmalig');
    const ee=E.filter(e=>e.kind==='einnahme'&&e.frequenz==='einmalig');
    const ins=Math.max(la.length-15,le.length-13,0);
    if(ins>0){
      boInsertRows(doc,21,ins,6);
      phase4SetFormula(doc,23+ins,'E',`SUM(E6:E${20+ins})`);
      phase4SetFormula(doc,23+ins,'M',`SUM(M6:M${18+ins})`);
      phase4SetFormula(doc,25+ins,'E',`SUM(M${23+ins}-E${23+ins})`);
    }
    // Platzhalter-Zeilen (nur Posten, keine Betraege/Partner/Datum - z.B. "Steuerberatung" als
    // Merkposten) schreiben NUR den Posten zurueck, sonst wuerden Frequenz-Default/0-Betrag die
    // bewusst leeren Zellen der Nutzerdatei fuellen.
    const isStub=(e)=>!String(e.partner||'').trim()&&!(Number(e.summeGesamt)||0)&&(e.summeMonatlich===null||e.summeMonatlich===undefined||e.summeMonatlich==='')&&!e.datum;
    const wa=w.block(6);
    /* Personen-Spalte (Etappe 3, 29.08.2026): Spalte G traegt die KENNUNG der zugeordneten
       Person - nie den Namen. Das Blatt bleibt damit pseudonym ("Gehalt" + "MA 1"), genau wie
       die alte Betreff-Konvention, nur maschinenlesbar. Der Server liefert die Kennung jedem
       Finanzberechtigten, der Export ist also unabhaengig vom Klarnamen-Recht vollstaendig.
       Nur bei AUSGABEN (Personalkosten); Einnahmen kennen keine Personen-Zuordnung. */
    if(la.some(e=>e.personKennung)||ea.some(e=>e.personKennung))w.block(5)(5,'G','Person (Kennung)','text');
    la.forEach((e,i)=>{const rn=6+i;
      wa(rn,'A',e.posten,'text');
      if(e.personKennung)wa(rn,'G',e.personKennung,'text');
      if(isStub(e))return;
      wa(rn,'B',e.partner,'text');wa(rn,'C',BO_FREQ_OUT[e.frequenz]||e.frequenz||'','text');wa(rn,'D',e.summeGesamt,'num');wa(rn,'E',e.summeMonatlich,'num');
    });
    le.forEach((e,i)=>{const rn=6+i;
      wa(rn,'I',e.posten,'text');
      if(isStub(e))return;
      wa(rn,'J',e.partner,'text');wa(rn,'K',BO_FREQ_OUT[e.frequenz]||e.frequenz||'','text');wa(rn,'L',e.summeGesamt,'num');wa(rn,'M',e.summeMonatlich,'num');
    });
    const oBase=29+ins;
    const wo=w.block(oBase);
    ea.forEach((e,i)=>{const rn=oBase+i;
      wo(rn,'A',e.posten,'text');
      if(e.personKennung)wo(rn,'G',e.personKennung,'text');
      if(isStub(e))return;
      wo(rn,'B',e.partner,'text');wo(rn,'C',BO_FREQ_OUT.einmalig,'text');wo(rn,'D',e.summeGesamt,'num');wo(rn,'E',e.datum,'date');
    });
    ee.forEach((e,i)=>{const rn=oBase+i;
      wo(rn,'I',e.posten,'text');
      if(isStub(e))return;
      wo(rn,'J',e.partner,'text');wo(rn,'K',BO_FREQ_OUT.einmalig,'text');wo(rn,'L',e.summeGesamt,'num');wo(rn,'M',e.datum,'date');
    });
    stash(path,doc);
  }

  // --- Ausgangsrechnungen ---
  async function fillInvoices(){
    const path=SM['Ausgangsrechnungen'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    w.block(2)(2,'B',boTodaySerial(),'date');
    const iw=w.block(5);
    (data.invoiceEntries||[]).forEach((v,i)=>{
      const rn=5+i;
      iw(rn,'A',v.reDatum,'date');iw(rn,'B',v.reNummer,'text');iw(rn,'C',v.empfaenger,'text');iw(rn,'D',v.verwendungszweck,'text');iw(rn,'E',v.caseLabel,'text');iw(rn,'F',v.rechnungszeitraum,'text');iw(rn,'G',v.summe,'numf');iw(rn,'H',v.eingangDatum,'date');iw(rn,'I',v.eingangsbetrag,'numf');
      // J gehoert zum selben dynamischen Tabellenrahmen; Formel auch jenseits der
      // in der Vorlage vorbereiteten Reservezeilen immer erzeugen.
      iw(rn,'J','','numf');
      phase4SetFormula(doc,rn,'J',`IF(I${rn}="","",I${rn}-G${rn})`);
    });
    stash(path,doc);
  }

  // --- Buchhaltung (Kontobewegungen) ---
  async function fillBuchhaltung(){
    const path=SM['Buchhaltung'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    w.block(2)(2,'B',boTodaySerial(),'date');
    const bw=w.block(6);
    const entryById=new Map((data.financeEntries||[]).map(e=>[e.id,e]));
    const list=[...(data.transactions||[])].sort((a,b)=>String(a.bookingDate||'').localeCompare(String(b.bookingDate||'')));
    list.forEach((t,i)=>{
      const rn=6+i;
      bw(rn,'A',t.bookingDate,'date');bw(rn,'B',t.konto,'text');bw(rn,'C',t.counterparty,'text');bw(rn,'D',t.purpose,'text');bw(rn,'E',t.amount,'numf');bw(rn,'F',t.isPrivateSuspect?'Y':'N','text');bw(rn,'G',t.privateReason,'text');bw(rn,'H',(entryById.get(t.matchedEntryId)||{}).posten||'','text');bw(rn,'I',t.status,'text');
    });
    stash(path,doc);
  }

  // --- Eingangsrechnungen (Belege) ---
  async function fillBelege(){
    const path=SM['Eingangsrechnungen'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    w.block(2)(2,'B',boTodaySerial(),'date');
    const bw=w.block(6);
    const entryById=new Map((data.financeEntries||[]).map(e=>[e.id,e]));
    const txById=new Map((data.transactions||[]).map(t=>[t.id,t]));
    const list=[...(data.receipts||[])].sort((a,b)=>String(a.invoiceDate||'').localeCompare(String(b.invoiceDate||'')));
    list.forEach((r,i)=>{
      const rn=6+i;
      const tx=txById.get(r.matchedTransactionId);
      bw(rn,'A',r.invoiceDate,'date');bw(rn,'B',r.invoiceNumber,'text');bw(rn,'C',r.issuer,'text');bw(rn,'D',r.totalAmount,'numf');bw(rn,'E',r.filename,'text');bw(rn,'F',tx?`${boGermanDate(tx.bookingDate)} / ${tx.amount}`:'','text');bw(rn,'G',(entryById.get(r.matchedEntryId)||{}).posten||'','text');bw(rn,'H',r.status,'text');
    });
    stash(path,doc);
  }

  // --- Kalender ---
  async function fillKalender(){
    const path=SM['Kalender'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    const kw=w.block(5);
    const evs=[...(data.events||[])].sort((a,b)=>String(a.startAt||'').localeCompare(String(b.startAt||'')));
    evs.forEach((ev,i)=>{
      const rn=5+i;
      const rec=boParseRec(ev.recurrenceRule);
      const sd=String(ev.startAt||'').slice(0,10),ed=String(ev.endAt||'').slice(0,10);
      kw(rn,'A',ev.caseLabel,'text');
      kw(rn,'B',ev.title,'text');
      kw(rn,'C',ev.startAt,'date');
      kw(rn,'D',(ed&&ed!==sd)?ev.endAt:'','date');
      kw(rn,'E',ev.allDay?'':ev.startAt,'time');
      kw(rn,'F',ev.allDay?'':ev.endAt,'time');
      kw(rn,'G',ev.allDay?'Y':'','text');
      kw(rn,'H',rec?(BO_RECUR[rec.freq]||''):'','text');
      kw(rn,'I',rec&&Number(rec.interval)>1?Number(rec.interval):'','numf');
      kw(rn,'J',rec&&rec.count?Number(rec.count):'','numf');
      kw(rn,'K',rec&&rec.until?rec.until:'','date');
      kw(rn,'L',ev.location,'text');
      kw(rn,'M',ev.onlineUrl,'text');
      kw(rn,'N',boColorLabel(ev.color),'text');
      kw(rn,'O',ev.description,'text');
      kw(rn,'P',ev.id||'','text');
    });
    stash(path,doc);
  }

  // --- Aufgaben ---
  async function fillAufgaben(){
    const path=SM['Aufgaben'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    const tw=w.block(5);
    const list=[...(data.todos||[])].sort((a,b)=>String(a.dueAt||'9999').localeCompare(String(b.dueAt||'9999')));
    list.forEach((t,i)=>{
      const rn=5+i;
      const rec=boParseRec(t.recurrenceRule);
      tw(rn,'A',t.caseLabel,'text');
      tw(rn,'B',t.title,'text');
      tw(rn,'C',t.startAt,'date');
      tw(rn,'D',t.dueAt,'date');
      tw(rn,'E',BO_PRIO[t.priority]||'Normal','text');
      tw(rn,'F',rec?(BO_RECUR[rec.freq]||''):'','text');
      tw(rn,'G',rec&&Number(rec.interval)>1?Number(rec.interval):'','numf');
      tw(rn,'H',rec&&rec.count?Number(rec.count):'','numf');
      tw(rn,'I',rec&&rec.until?rec.until:'','date');
      tw(rn,'J',t.done?'Y':'N','text');
      tw(rn,'K',t.description,'text');
      tw(rn,'L',t.id||'','text');
    });
    stash(path,doc);
  }

  // --- Posteingang ---
  async function fillPosteingang(){
    const path=SM['Posteingang'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    const pw=w.block(5);
    const list=[...(data.inboxDocs||[])].sort((a,b)=>String(a.receivedDate||'').localeCompare(String(b.receivedDate||'')));
    list.forEach((d,i)=>{
      const rn=5+i;
      let renamed='';
      try{renamed=window.__inboxRenamedName?window.__inboxRenamedName(d):''}catch(_e){renamed=''}
      const ret=d.retention||{};
      pw(rn,'A',d.receivedDate,'date');
      pw(rn,'B',d.caseLabel,'text');
      pw(rn,'C',d.sender,'text');
      pw(rn,'D',d.shortDesc,'text');
      pw(rn,'E',renamed||d.fileName||'','text');
      pw(rn,'F',BO_INBOX_STATUS[d.status]||d.status||'','text');
      pw(rn,'G',d.summary,'text');
      pw(rn,'H',ret.paper==='erforderlich'?'Y':(ret.paper==='nicht_erforderlich'?'N':''),'text');
      pw(rn,'I',ret.digital==='aufbewahren'?'Y':(ret.digital==='nicht_noetig'?'N':''),'text');
      pw(rn,'J',ret.reason,'text');
      pw(rn,'K',d.aiNotes,'text');
    });
    stash(path,doc);
  }

  // --- Fahrzeuge (setzt rateRowOff fuer die Fahrtenbuch-Formeln) ---
  async function fillFahrzeuge(){
    const path=SM['Fahrzeuge'];if(!path)return;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    const vs=vehicles;
    let vIns=0;
    // Neue kuratierte Vorlage: zwei Fahrzeugzeilen (4/5), Kilometersaetze ab 6.
    if(vs.length>2){vIns=vs.length-2;boInsertRows(doc,6,vIns,4)}
    rateRowOff=vIns;
    const vw=w.block(4);
    vs.forEach((v,i)=>{
      const rn=4+i;
      const halter=v.halterName||boTripDriverName(data,{fahrerUserId:v.ownerUserId})||'';
      vw(rn,'A',v.kennzeichen,'text');vw(rn,'B',v.herstellerModell,'text');vw(rn,'C',v.status==='inaktiv'?'Inaktiv':'Aktiv','text');vw(rn,'D',halter,'text');vw(rn,'E',v.note,'text');
    });
    const rBase=8+vIns;
    const rw=w.block(rBase);
    (data.rates||[]).forEach((r,i)=>{
      const rn=rBase+i;
      rw(rn,'A',r.gueltigAb,'date');rw(rn,'B',r.gueltigBis,'date');rw(rn,'C',r.betragProKm,'numf');rw(rn,'D',r.grundlage,'text');
    });
    stash(path,doc);
  }

  // --- Fahrtenbuecher (KFZ-Sicht + Fahrer-Sicht aus denselben Fahrten) ---
  function tripsByYear(list){
    const byY=new Map();
    [...list].sort((a,b)=>boIsoOf(a.datum).localeCompare(boIsoOf(b.datum))).forEach(t=>{
      const y=boYearOf(t.datum)||'0000';
      if(!byY.has(y))byY.set(y,[]);
      byY.get(y).push(t);
    });
    return [...byY.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  }
  async function fillTrip(path,cfg){
    const doc=await docFor(path);const w=boMakeWriter(doc);
    const mw=w.block(2);
    if(cfg.kfz){
      mw(2,'A','Marke/Modell: '+(cfg.vehicle.herstellerModell||''),'text');
      mw(3,'A','Kennzeichen: '+(cfg.vehicle.kennzeichen||''),'text');
    }else{
      mw(2,'A','Fahrer/in: '+cfg.driverName,'text');
      mw(3,'A','Kennzeichen: '+cfg.kennzeichen,'text');
    }
    // Jahresblöcke sind DATEIWEIT fixiert (blockYears aus allen Fahrten): jedes Blatt traegt beide
    // Jahreslabels, auch wenn es fuer eines keine Fahrten hat - exakt die Konvention der Nutzerdatei
    // (z.B. MMZ: Block 1 "2025" leer, Block 2 "2026" mit Fahrten).
    const byYear=new Map(tripsByYear(cfg.trips));
    const blocks=[{year:5,first:7,cap:15},{year:25,first:27,cap:15}];
    const cols=cfg.kfz?{fall:'C',anlass:'D',fahrer:'E',start:'F',ziel:'G',km:'H',erst:'I',status:'J'}:{fall:'C',anlass:'D',start:'E',ziel:'F',km:'G',erst:'H',status:'I'};
    let off=0;
    blockYears.slice(0,2).forEach((year,bi)=>{
      const ts=byYear.get(year)||[];
      const B=blocks[bi];
      const yearRow=B.year+off,firstRow=B.first+off;
      let ins=0;
      if(ts.length>B.cap){ins=ts.length-B.cap;boInsertRows(doc,firstRow+B.cap,ins,firstRow)}
      w.block(yearRow)(yearRow,'A',Number(year)||year,'numf');
      const tw=w.block(firstRow);
      ts.forEach((t,i)=>{
        const rn=firstRow+i;
        tw(rn,'A',i+1,'numf');
        tw(rn,'B',t.datum,'date');
        tw(rn,cols.fall,t.caseLabel,'text');
        tw(rn,cols.anlass,t.fahranlass,'text');
        if(cfg.kfz)tw(rn,cols.fahrer,boTripDriverName(data,t),'text');
        tw(rn,cols.start,t.startAdresse,'text');
        tw(rn,cols.ziel,t.zielAdresse,'text');
        tw(rn,cols.km,t.kilometer,'num');
        tw(rn,cols.erst,t.erstattungsbetrag,'numf');
        // Status "entwurf" (Programm-Standard) erscheint als leere Zelle - die Excel-Konvention des
        // Nutzers laesst den Status offen, bis wirklich geprueft/genehmigt wurde. Import: leer -> entwurf.
        tw(rn,cols.status,(t.status&&t.status!=='entwurf')?(BO_TRIP_STATUS[t.status]||t.status):'','text');
      });
      const sumRow=firstRow+B.cap+ins,calcRow=sumRow+2,lastRow=sumRow-1;
      if(ins>0||off>0||rateRowOff>0){
        phase4SetFormula(doc,sumRow,cols.km,`SUM(${cols.km}${firstRow}:${cols.km}${lastRow})`);
        phase4SetFormula(doc,sumRow,cols.erst,`SUM(${cols.erst}${firstRow}:${cols.erst}${lastRow})`);
        phase4SetFormula(doc,calcRow,cols.km,`${cols.km}${sumRow}*Fahrzeuge!$C$${8+rateRowOff}`);
      }
      off+=ins;
    });
    stash(path,doc);
  }

  function boTemplateRowsFristen(items){
    const list=(Array.isArray(items)?items:[]).map(x=>(x&&x.fr)?{caseLabel:x.caseLabel||'',fr:x.fr}:{caseLabel:'',fr:x});
    return list.slice().sort((a,b)=>{const cl=String(a.caseLabel||'').localeCompare(String(b.caseLabel||''),'de',{sensitivity:'base'});if(cl)return cl;const da=String(a.fr.dueDate||''),db=String(b.fr.dueDate||'');return da<db?-1:da>db?1:0;}).map(({caseLabel,fr})=>[
      caseLabel||'',
      fr.title||BO_FR_CATL[fr.category]||'Frist',
      BO_FR_CATL[fr.category]||fr.category||'',
      fr.formName||'',
      fr.institution||'',
      boGermanDate(fr.baseDate||''),
      boGermanDate(fr.dueDate||''),
      BO_FR_INTL[fr.interval||'']||'einmalig',
      BO_FR_ROUTL[fr.routing||'both']||'Kalender + Aufgabe',
      Number(fr.remindDays)||0,
      fr.priority==='high'?'hoch':'normal',
      fr.status==='erledigt'?'erledigt':'offen',
      fr.note||''
    ]);
  }
  function boTemplateRowsBueroAddress(rows){
    return (Array.isArray(rows)?rows:[]).slice().sort((a,b)=>String((a.institution||a.lastName||'')).localeCompare(String(b.institution||b.lastName||''),'de')).map(r=>BO_BA_FIELDS.map(f=>String(r[f]==null?'':r[f])));
  }
  function boTemplateRowsBdocArchive(archives){
    return (Array.isArray(archives)?archives:[]).map(a=>[String(a.docTitle||''),String(a.label||''),String(a.atDE||a.at||''),boBdocField(a,'bl_subject'),boBdocField(a,'bl_recipient_name'),boBdocStripHtml(boBdocField(a,'bl_body')).slice(0,600)]);
  }
  function boTemplateRowsBdocSends(sends){
    return (Array.isArray(sends)?sends:[]).map(s=>[String(s.docTitle||''),String(s.atDE||s.at||''),String(s.method||''),String(s.recipient||''),String(s.subject||'')]);
  }
  async function fillTemplateSheetRows(name,rows,kindByCol){
    const path=SM[name];if(!path)return false;
    const doc=await docFor(path);const w=boMakeWriter(doc);
    w.block(2)(2,'B',boTodaySerial(),'date');
    const rw=w.block(5);
    (rows||[]).forEach((row,i)=>{
      const rn=5+i;
      (row||[]).forEach((v,ci)=>rw(rn,boFrColL(ci),v,kindByCol&&kindByCol[boFrColL(ci)]||'text'));
    });
    writeDimension(doc);stash(path,doc);return true;
  }
  async function fillFristenTemplate(){return fillTemplateSheetRows('Fristen',boTemplateRowsFristen(data.fristenItems||[]),{J:'numf'});}
  async function fillBueroAddressTemplate(){return fillTemplateSheetRows('Büro-Adressbuch',boTemplateRowsBueroAddress(data.bueroAddress||[]),{});}
  async function fillBdocArchiveTemplate(){return fillTemplateSheetRows('Büro-Dokumente Archiv',boTemplateRowsBdocArchive(data.bdocArchives||[]),{});}
  async function fillBdocSendsTemplate(){return fillTemplateSheetRows('Büro-Dokumente Versand',boTemplateRowsBdocSends(data.bdocSends||[]),{});}
  async function fillQualifikationenTemplate(rows){
    const dataRows=(Array.isArray(rows)?rows:[]).slice();
    if(dataRows.length&&String((dataRows[0]||[])[0]||'')==='Name')dataRows.shift();
    return fillTemplateSheetRows('Qualifikationen',dataRows,{D:'numf',F:'numf',I:'numf',J:'numf'});
  }

  await fillBuero();
  await fillBu('Betreuungsübersicht',data.buActive,true);
  await fillBu('Archiv',data.buArchive,false);
  await fillFinanzen();
  await fillInvoices();
  await fillBuchhaltung();
  await fillBelege();
  await fillKalender();
  await fillAufgaben();
  await fillPosteingang();
  await fillFahrzeuge();
  for(const p of kfzPlan)await fillTrip(p.path,{kfz:true,vehicle:p.vehicle,trips:p.trips});
  for(const p of drvPlan){
    const kennz=[...new Set(p.trips.map(t=>(vehicleById.get(t.vehicleId)||{}).kennzeichen).filter(Boolean))].join(', ');
    await fillTrip(p.path,{kfz:false,driverName:p.driverName,kennzeichen:kennz||(vehicles[0]?vehicles[0].kennzeichen:''),trips:p.trips});
  }

  // --- Neue Vorlagenblätter befüllen; alte 16-Blatt-Vorlagen bekommen weiter den XML-Fallback. ---
  try{if(!await fillFristenTemplate())boInjectFristenSheet(ctx,replacements,data.fristenItems||[]);}catch(e){warnings.push('Fristen-Blatt konnte nicht erzeugt werden: '+(e&&e.message||e));}
  try{if(!await fillBueroAddressTemplate())boInjectBueroAddressSheet(ctx,replacements,data.bueroAddress||[]);}catch(e){warnings.push('Büro-Adressbuch-Blatt konnte nicht erzeugt werden: '+(e&&e.message||e));}
  try{if(!await fillBdocArchiveTemplate())boInjectBdocArchiveSheet(ctx,replacements,data.bdocArchives||[]);}catch(e){warnings.push('Büro-Dokumente-Archiv-Blatt konnte nicht erzeugt werden: '+(e&&e.message||e));}
  try{if(!await fillBdocSendsTemplate())boInjectBdocSendsSheet(ctx,replacements,data.bdocSends||[]);}catch(e){warnings.push('Büro-Dokumente-Versand-Blatt konnte nicht erzeugt werden: '+(e&&e.message||e));}
  try{
    const qRows=Array.isArray(data.qualifikationenRows)?data.qualifikationenRows:(await boQualifikationenRows());
    if(!await fillQualifikationenTemplate(qRows))boInjectQualifikationenSheet(ctx,replacements,qRows);
  }catch(e){warnings.push('Qualifikationen-Blatt konnte nicht erzeugt werden: '+(e&&e.message||e));}

  // --- Zusammenbau ---
  ctx.wbXml=boNormalizeWorkbookSheetIds(ctx.wbXml);
  ctx.appXml=boSyncAppSheetProperties(ctx.appXml,ctx.wbXml);
  const enc=new TextEncoder();
  const metaRepl={'xl/workbook.xml':ctx.wbXml,'xl/_rels/workbook.xml.rels':ctx.relsXml,'[Content_Types].xml':ctx.ctXml,'docProps/app.xml':ctx.appXml};
  const entries=[];
  const emitted=new Set();
  for(const name of Object.keys(archive.entries)){
    let bytes;
    if(replacements.has(name))bytes=replacements.get(name);
    else if(metaRepl[name]!==undefined)bytes=enc.encode(metaRepl[name]);
    else bytes=await archive.read(name);
    if(bytes&&!emitted.has(name)){entries.push({name,data:bytes});emitted.add(name);}
  }
  for(const [path] of ctx.partSources){
    const bytes=replacements.get(path)||await archive.read(ctx.partSources.get(path));
    if(bytes&&!emitted.has(path)){entries.push({name:path,data:bytes});emitted.add(path);}
  }
  /* Schlusspruefung (Nutzerfund 30.08.2026: „Betreuungsorganisation laesst sich nicht oeffnen").
     Lieber gar keine Datei als eine, die Excel nur noch reparieren kann: Jeder XML-Teil wird vor
     dem Packen geparst. Bricht einer, nennt die Meldung den Teil und - beim haeufigsten Fall -
     das verbotene Steuerzeichen samt Textstelle, statt eine unbrauchbare Mappe auszuliefern.
     Der Aufrufer zeigt die Meldung an (Einzelexport) bzw. legt sie der Sicherung als
     „FEHLER Betreuungsorganisation.txt" bei. */
  const worksheetUids=new Map();
  for(const teil of entries){
    if(!/\.(xml|rels)$/i.test(teil.name))continue;
    let text='';
    try{text=new TextDecoder().decode(teil.data instanceof Uint8Array?teil.data:new Uint8Array(teil.data))}catch(_e){continue}
    if(/^xl\/worksheets\/[^/]+\.xml$/i.test(teil.name)){
      const uid=(text.match(/\bxr:uid="([^"]+)"/)||[])[1];
      if(uid&&worksheetUids.has(uid)){
        throw new Error('Die Arbeitsmappe waere beschaedigt gewesen und wurde deshalb nicht erzeugt: doppelte Excel-Blattkennung '+uid+' in '+worksheetUids.get(uid)+' und '+teil.name+'.');
      }
      if(uid)worksheetUids.set(uid,teil.name);
    }
    if(!new DOMParser().parseFromString(text,'application/xml').querySelector('parsererror'))continue;
    const zeichen=text.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    let hinweis='';
    if(zeichen){
      const pos=text.indexOf(zeichen[0]);
      const umfeld=text.slice(Math.max(0,pos-60),pos+60).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
      hinweis=' Verbotenes Steuerzeichen U+'+zeichen[0].charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')+' im Text „'+umfeld+'".';
    }
    throw new Error('Die Arbeitsmappe waere beschaedigt gewesen und wurde deshalb nicht erzeugt ('+teil.name+').'+hinweis);
  }
  return {bytes:phase4ZipStore(boSanitizeXlsxEntries(entries)),data,warnings,sheetNames:Object.keys(sheetMap())};
}

function boStamp(){
  const d=new Date();
  return String(d.getFullYear()).slice(2)+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
}

// ===== ODS-/CSV-Nachbau: die fertig gebaute Excel zurücklesen, Datums-Serials zu deutschen
// Datumstexten, Uhrzeit-Brueche zu HH:MM, Formelzellen (ohne gecachten Wert) berechnen. =====
function boSerialToGerman(n){
  const d=new Date(BO_DAY0+Math.round(n)*86400000);
  return `${String(d.getUTCDate()).padStart(2,'0')}.${String(d.getUTCMonth()+1).padStart(2,'0')}.${d.getUTCFullYear()}`;
}
function boFracToTime(f){
  const mins=Math.round(f*1440);
  return `${String(Math.floor(mins/60)).padStart(2,'0')}:${String(mins%60).padStart(2,'0')}`;
}
function boColIdx(letter){let n=0;for(const ch of letter)n=n*26+ch.charCodeAt(0)-64;return n-1}
function boCellGet(rows,r,colLetter){const row=rows[r-1];return row?row[boColIdx(colLetter)]:undefined}
function boCellSet(rows,r,colLetter,v){
  const idx=boColIdx(colLetter);
  if(!rows[r-1])rows[r-1]=[];
  rows[r-1][idx]=v;
}
function boFindRowByA(rows,startsWith){
  for(let r=1;r<=rows.length;r++){
    const v=boCellGet(rows,r,'A');
    if(typeof v==='string'&&v.startsWith(startsWith))return r;
  }
  return 0;
}
function boConvCol(rows,colLetter,kind,fromRow,toRow){
  for(let r=fromRow;r<=(toRow||rows.length);r++){
    const v=boCellGet(rows,r,colLetter);
    if(typeof v!=='number')continue;
    boCellSet(rows,r,colLetter,kind==='time'?boFracToTime(v):boSerialToGerman(v));
  }
}
function boRound2(n){return Math.round(n*100)/100}
function boPostprocessRows(name,rows,data){
  const conv=(cells)=>{for(const [ref,kind] of cells){const m=ref.match(/^([A-Z]+)(\d+)$/);const v=boCellGet(rows,+m[2],m[1]);if(typeof v==='number')boCellSet(rows,+m[2],m[1],kind==='time'?boFracToTime(v):boSerialToGerman(v));}};
  if(name==='Bürostammdaten'||name==='Organisation'||name==='Archiv')conv([['B2','date']]);
  else if(name==='Betreuungsübersicht')conv([['B2','date'],['B3','date']]);
  else if(name==='Finanzen'){
    conv([['B2','date']]);
    // einmalige Bloecke: Datumsspalten E/M ab dem Blockheader (positionsunabhaengig, Zeilenwachstum)
    const once=boFindRowByA(rows,'3. Einmalige');
    if(once){boConvCol(rows,'E','date',once+2);boConvCol(rows,'M','date',once+2);}
    // Summenzeilen (Formeln ohne gecachten Wert) aus den Programmdaten berechnen
    const E=(data&&data.financeEntries)||[];
    const sumA=boRound2(E.filter(e=>e.kind==='ausgabe'&&e.frequenz!=='einmalig').reduce((a,e)=>a+(Number(e.summeMonatlich)||0),0));
    const sumE=boRound2(E.filter(e=>e.kind==='einnahme'&&e.frequenz!=='einmalig').reduce((a,e)=>a+(Number(e.summeMonatlich)||0),0));
    const rA=boFindRowByA(rows,'Gesamsumme Ausgabe');
    if(rA){boCellSet(rows,rA,'E',sumA);boCellSet(rows,rA,'M',sumE);}
    const rB=boFindRowByA(rows,'Monatliche Gesamtbilanz');
    if(rB)boCellSet(rows,rB,'E',boRound2(sumE-sumA));
  }
  else if(name==='Ausgangsrechnungen'){
    boConvCol(rows,'A','date',5);boConvCol(rows,'H','date',5);
    ((data&&data.invoiceEntries)||[]).forEach((v,i)=>{
      const s=Number(v.summe),e=Number(v.eingangsbetrag);
      boCellSet(rows,5+i,'J',(isFinite(e)&&v.eingangsbetrag!==null&&v.eingangsbetrag!==undefined&&isFinite(s))?boRound2(e-s):'');
    });
  }
  else if(name==='Buchhaltung'||name==='Eingangsrechnungen')boConvCol(rows,'A','date',6);
  else if(name==='Kalender'){boConvCol(rows,'C','date',5);boConvCol(rows,'D','date',5);boConvCol(rows,'K','date',5);boConvCol(rows,'E','time',5);boConvCol(rows,'F','time',5);}
  else if(name==='Aufgaben'){boConvCol(rows,'C','date',5);boConvCol(rows,'D','date',5);boConvCol(rows,'I','date',5);}
  else if(name==='Posteingang')boConvCol(rows,'A','date',5);
  else if(name==='Fahrzeuge'){
    const km=boFindRowByA(rows,'Kilometersätze');
    if(km){boConvCol(rows,'A','date',km+2);boConvCol(rows,'B','date',km+2);}
  }
  else if(name.startsWith('Fahrtenbuch')){
    // KFZ-Sicht hat die Fahrer/in-Spalte E im Blockheader -> km/Erstattung eine Spalte weiter rechts
    let kfz=false;
    for(let r=1;r<=rows.length;r++){const row=rows[r-1]||[];if(row[0]==='Nr.'){kfz=row[4]==='Fahrer/in';break}}
    const kmCol=kfz?'H':'G',erCol=kfz?'I':'H';
    boConvCol(rows,'B','date',1);
    // Fusszeilen je Block berechnen: Datenbereich = zwischen Header-Zeile ('Nr.') und Summenzeile
    const rate=(data&&data.rates&&data.rates[0]&&Number(data.rates[0].betragProKm))||0.30;
    let blockStart=0;
    for(let r=1;r<=rows.length;r++){
      const a=boCellGet(rows,r,'A');
      if(a==='Nr.'){blockStart=r+1;continue}
      if(typeof a==='string'&&a.startsWith('Gesamtfahrstrecke')&&blockStart){
        let km=0,er=0;
        for(let i=blockStart;i<r;i++){
          const kv=boCellGet(rows,i,kmCol),ev=boCellGet(rows,i,erCol);
          if(typeof kv==='number')km+=kv;
          if(typeof ev==='number')er+=ev;
        }
        boCellSet(rows,r,kmCol,boRound2(km));boCellSet(rows,r,erCol,boRound2(er));
        boCellSet(rows,r+2,kmCol,boRound2(km*rate));
      }
    }
  }
}
function boTrimRows(rows){
  // Array.from statt map: XLSX.sheet liefert SPARSE-Arrays (Luecken fuer leere Zeilen/Zellen),
  // map ueberspringt Loecher und liesse undefined-Zeilen im Ergebnis stehen.
  const out=Array.from(rows||[],row=>{
    const r=Array.from(row||[],v=>v===undefined||v===null?'':v);
    while(r.length&&r[r.length-1]==='')r.pop();
    return r;
  });
  while(out.length&&!out[out.length-1].length)out.pop();
  return out;
}
async function boSheetRows(bytes,data){
  const file=new File([bytes],'Bueroorganisation.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const book=await XLSX.workbook(file);
  const out=[];
  for(const sh of book.sheets){
    const rows=await XLSX.sheet(book,sh)||[];
    boPostprocessRows(sh.name,rows,data);
    out.push({name:sh.name,rows:boTrimRows(rows)});
  }
  return out;
}
// Qualifikationsmanager-Blatt (büroweit, office_json 'qualifikationen'): je Person eine Zeile.
// Fließt in ODS + CSV (template-frei über sheets). Betreuungszahl aus caseData.rechtlicherBetreuer.
async function boQualifikationenRows(){
  const rows=[['Name','Funktion / Rolle','Rechtl. Betreuer','Betreute Personen','Vergütungsstufe (VBVG)','Stundenumfang (Std./Woche)','Qualifikation / Abschluss','Sonderaufgaben','Fortbildungen (Anzahl)','Nachweise (Anzahl)','Darf alle Einträge sehen','Notizen']];
  try{
    const store=(window.__qmStoreLoad&&await window.__qmStoreLoad())||{entries:{}};
    const persons=(window.__qmGatherPersons&&await window.__qmGatherPersons())||[];
    const counts=(window.__qmCaseCounts&&await window.__qmCaseCounts())||{};
    let allow={};
    try{const ur=await fetch('/api/admin/users',{credentials:'same-origin'});if(ur.ok){const ud=await ur.json();const nrm=(a,b)=>(String(a||'').trim()+' '+String(b||'').trim()).toLowerCase().replace(/\s+/g,' ').trim();(ud.users||[]).forEach(u=>{allow['user:'+u.id]=!!(u.isAdmin||u.canViewAllQualifications);});}}catch(_e){}
    const EIN={A:'1',B:'1',C:'2','1':'1','2':'2'};
    persons.forEach(p=>{
      const e=(store.entries&&store.entries[p.key])||{};
      const fb=(e.fortbildungen||[]).length;
      const nw=(e.qualiFiles||[]).length+(e.fortbildungen||[]).reduce((n,f)=>n+((f.files||[]).length),0);
      rows.push([
        p.name, p.role||'', p.isBetreuer?'Ja':'Nein', p.isBetreuer?(counts[p.key]||0):'',
        (p.isBetreuer&&e.einstufung)?(EIN[e.einstufung]||e.einstufung):'',
        e.stundenumfang||'', e.qualification||'', (e.sonderaufgaben||[]).join(', '),
        fb, nw, (p.userId!=null&&allow['user:'+p.userId])?'Ja':'Nein', e.notes||''
      ]);
    });
  }catch(_e){}
  return rows;
}
window.__qmBuildRows=boQualifikationenRows;
/* Der Blatt-Bauer wird auch vom Qualifikationsmanager (eigener Block) fuer dessen
   Einzel-.xlsx gebraucht - dieser Block ist eine IIFE, daher expliziter Export. */
window.__boQualiSheetXml=boQualiSheetXml;
// Baut Excel + ODS (ALLE Arbeitsblaetter) + CSV-Satz (eine Datei je Blatt, reine Werte) in einem Zug.
async function boBuildAll(dataOverride){
  if(window.__demoModus)throw new Error('Demo-Daten werden nicht exportiert.');
  const data=boArbeitsdatenOhneDemo(dataOverride||await boCollectData());
  const {bytes,warnings}=await boBuildWorkbook(data);
  const sheets=await boSheetRows(bytes,data);
  // Qualifikationen-Blatt anhängen - aber NUR, wenn die Mappe es nicht schon selbst trägt: die
  // 21-Blatt-Vorlage (28.07.2026) führt „Qualifikationen" bereits, boSheetRows liefert es dann mit.
  // Ein unbedingtes push ergäbe ein doppeltes Blatt in ODS/CSV. Der Anhang bleibt als Rückfall
  // für alte 16-Blatt-Vorlagen, falls dort auch der XML-Injektionsweg gescheitert sein sollte.
  try{if(!sheets.some(s=>s.name==='Qualifikationen'))sheets.push({name:'Qualifikationen',rows:await boQualifikationenRows()});}catch(_e){}
  // ODS aus derselben fertig befuellten XLSX ableiten: Werte kommen aus der fuer Formeln/Datum
  // nachbereiteten Zellmatrix, sichtbares Layout (Breiten, Hoehen, Stile, verbundene Bereiche)
  // direkt aus der Arbeitsmappe. Damit gilt derselbe Vertrag wie bei Stammdaten/Adressverzeichnis.
  const ods=await workbookBytesToOds(bytes,{fileName:'Betreuungsorganisation.xlsx',excludeSheets:[],sheetsOverride:sheets});
  const csvs=sheets.map(s=>({name:s.name,text:rowsToCsv(s.rows)}));
  return {xlsx:bytes,ods,csvs,sheets,data,warnings};
}
window.__bueroorgBuildAll=boBuildAll;
window.__bueroorgCollectData=boCollectData;
window.__bueroorgBuildWorkbook=boBuildWorkbook;
window.__bueroorgExport=async function(){
  if(window.__demoModus){toast('Demo-Daten werden nicht exportiert.');return;}
  try{
    const {bytes,warnings}=await boBuildWorkbook();
    const filename=`${boStamp()} Betreuungsorganisation.xlsx`;
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    try{if(typeof updateBuerverwaltungIndicator==='function')updateBuerverwaltungIndicator('excel','green')}catch(_e){}
    try{window.__markBueroLocalSynced&&window.__markBueroLocalSynced()}catch(_e){}
    if(warnings&&warnings.length)toast(warnings[0]);
    else toast('Büroorganisation-Excel exportiert.');
  }catch(e){
    console.error(e);
    toast('Export fehlgeschlagen: '+(e.message||e));
  }
};

/* ===================== IMPORT: Excel / ODS / CSV -> Programmdaten (beide Modi) =====================
   Spiegelbild des Exports. Grundsaetze:
   - Ersetzen (Finanzen, Ausgangsrechnungen, Kilometersaetze, Fahrten) NUR wenn das Blatt Daten
     enthaelt - ein leeres Blatt laesst den Bestand unangetastet (Schutz vor halbleeren Dateien).
   - Kalender/Aufgaben/Posteingang/Fahrzeuge/Banken/Mitarbeitende werden per Schluessel
     aktualisiert/ergaenzt (Sync-ID, Kennzeichen, IBAN, Kennung/Name); Kalender/Aufgaben loeschen
     NIE (extern synchronisierte Eintraege duerfen nicht sterben).
   - Nutzerkonten: nur BESTEHENDE Logins (Nutzername-Spalte) werden aktualisiert (Profil + Rechte-
     matrix); niemand wird angelegt/deaktiviert, isAdmin bleibt unangetastet. Konto-Spalten ohne
     passendes Login bleiben verlustfrei im extra-Feld des Mitarbeitenden-Eintrags. */

function bvStr(v){return v==null?'':String(v).trim()}
function bvIso(v){
  if(typeof v==='number'&&isFinite(v)){const d=new Date(BO_DAY0+Math.round(v)*86400000);return d.toISOString().slice(0,10)}
  const s=bvStr(v);
  if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);
  const g=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if(g)return `${g[3]}-${g[2].padStart(2,'0')}-${g[1].padStart(2,'0')}`;
  return '';
}
function bvTime(v){
  if(typeof v==='number'&&isFinite(v))return boFracToTime(v);
  const m=bvStr(v).match(/^(\d{1,2}):(\d{2})/);
  return m?`${m[1].padStart(2,'0')}:${m[2]}`:'';
}
function bvNum(v){
  if(v===null||v===undefined||v==='')return null;
  const n=boNum(v);
  return isFinite(n)?n:null;
}
function bvYN(v){const s=bvStr(v).toUpperCase();return s==='Y'?true:(s==='N'?false:null)}
function bvLower(v){return bvStr(v).toLowerCase()}
const BO_RECUR_IN={'täglich':'daily','wöchentlich':'weekly','monatlich':'monthly','jährlich':'yearly'};
const BO_PRIO_IN={'hoch':'high','normal':'normal','niedrig':'low'};
const BO_TRIP_STATUS_IN=Object.fromEntries(Object.entries(BO_TRIP_STATUS).map(([k,v])=>[v.toLowerCase(),k]));
const BO_INBOX_STATUS_IN=Object.fromEntries(Object.entries(BO_INBOX_STATUS).map(([k,v])=>[v.toLowerCase(),k]));
function bvColorKey(label){const c=BO_COLORS.find(c=>c.label.toLowerCase()===bvLower(label));return c?c.key:''}
function bvRecurrence(freqLabel,interval,count,until){
  const freq=BO_RECUR_IN[bvLower(freqLabel)];
  if(!freq)return '';
  const r={freq,interval:Math.max(1,Number(bvNum(interval))||1)};
  const c=bvNum(count);if(c)r.count=c;
  const u=bvIso(until);if(u)r.until=u;
  return JSON.stringify(r);
}
async function bvJson(url,method,body){
  try{
    const r=await fetch(url,{method:method||'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
    const d=await r.json().catch(()=>({}));
    return {ok:r.ok,status:r.status,data:d};
  }catch(_e){return {ok:false,status:0,data:{}}}
}
function bvRowsUntil(rows,fromRow,stopFn,maxRows){
  const out=[];
  for(let r=fromRow;r<=rows.length&&(!maxRows||r<fromRow+maxRows);r++){
    const row=rows[r-1]||[];
    const a=row[0];
    if(stopFn&&stopFn(a,row))break;
    const hasAny=row.some(v=>v!==undefined&&v!==null&&String(v).trim()!=='');
    if(hasAny)out.push({r,row});
  }
  return out;
}
function bvCell(row,colLetter){return row[boColIdx(colLetter)]}

// Alle Tabellen einer ODS lesen (odsToRows liest nur die erste - hier die Mehrblatt-Variante).
async function boOdsTables(bytes){
  const buf=bytes instanceof ArrayBuffer?bytes:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const arch=XLSX.open(buf);
  const content=await arch.read('content.xml');
  if(!content)throw new Error('content.xml fehlt in der ODS-Datei.');
  const doc=new DOMParser().parseFromString(new TextDecoder().decode(content),'application/xml');
  const T='urn:oasis:names:tc:opendocument:xmlns:table:1.0';
  const OT='urn:oasis:names:tc:opendocument:xmlns:text:1.0';
  const out=[];
  for(const table of [...doc.getElementsByTagNameNS(T,'table')]){
    const name=table.getAttributeNS(T,'name')||table.getAttribute('table:name')||'';
    const rows=[];
    for(const tr of [...table.getElementsByTagNameNS(T,'table-row')]){
      const rrep=Math.min(Number(tr.getAttributeNS(T,'number-rows-repeated')||1)||1,1000);
      const cells=[];
      for(const tc of [...tr.children]){
        if(tc.localName!=='table-cell'&&tc.localName!=='covered-table-cell'){continue}
        const crep=Math.min(Number(tc.getAttributeNS(T,'number-columns-repeated')||1)||1,1000);
        const ps=[...tc.getElementsByTagNameNS(OT,'p')].map(p=>p.textContent).join('\n');
        for(let i=0;i<crep;i++)cells.push(ps===''?undefined:ps);
      }
      while(cells.length&&cells[cells.length-1]===undefined)cells.pop();
      for(let i=0;i<rrep;i++)rows.push([...cells]);
    }
    while(rows.length&&!rows[rows.length-1].some(v=>v!==undefined&&String(v??'').trim()!==''))rows.pop();
    out.push({name,rows});
  }
  return out;
}

function boClassifyNames(names){
  const n=names.map(x=>norm(x));
  return n.includes(norm('Bürostammdaten'))&&n.includes('kalender')&&n.includes('buchhaltung');
}
window.__classifyBueroorgWorkbook=function(book){return boClassifyNames((book.sheets||[]).map(s=>s.name))};

async function boImportCore(getRows,names){
  const local=!!(window.isBueroLocalMode&&window.isBueroLocalMode());
  const L=local?(window.loadBueroLocal?window.loadBueroLocal():window.bueroLocal):null;
  const report=[];
  const rep=(m,t)=>report.push(`${m}: ${t}`);
  const has=(nm)=>names.some(x=>norm(x)===norm(nm));
  const R=async(nm)=>has(nm)?(await getRows(nm))||[]:null;

  // ---------- Bürostammdaten ----------
  const bs=await R('Bürostammdaten');
  let importedEmployees=null;
  if(bs){
    const profile={companyName:bvStr(boCellGet(bs,5,'B')),salutation:bvStr(boCellGet(bs,6,'B')),firstName:bvStr(boCellGet(bs,7,'B')),lastName:bvStr(boCellGet(bs,8,'B')),academicDegree:bvStr(boCellGet(bs,9,'B')),street:bvStr(boCellGet(bs,10,'B')),postalCode:bvStr(boCellGet(bs,11,'B')),city:bvStr(boCellGet(bs,12,'B')),country:bvStr(boCellGet(bs,13,'B')),phone:bvStr(boCellGet(bs,14,'B')),mobile:bvStr(boCellGet(bs,15,'B')),email:bvStr(boCellGet(bs,16,'B')),fax:bvStr(boCellGet(bs,17,'B')),website:bvStr(boCellGet(bs,18,'B')),taxNumber:bvStr(boCellGet(bs,19,'B')),vatId:bvStr(boCellGet(bs,20,'B'))};
    if(profile.companyName||profile.lastName){
      if(local){L.officeProfile={...L.officeProfile,...profile}}
      else{const r=await bvJson('/api/office-profile','PUT',profile);if(!r.ok)rep('Bürostammdaten',`Profil nicht gespeichert (${r.status})`)}
    }
    // Banken (Kopfzeile suchen: A=Bank, B=IBAN)
    let bankHdr=0;
    for(let r=1;r<=bs.length;r++){if(bvStr(boCellGet(bs,r,'A'))==='Bank'&&bvStr(boCellGet(bs,r,'B'))==='IBAN'){bankHdr=r;break}}
    if(bankHdr){
      const bankRows=bvRowsUntil(bs,bankHdr+1,(a)=>typeof a==='string'&&a.startsWith('Mitarbeitende'),12)
        .map(({row})=>({bankName:bvStr(bvCell(row,'A')),iban:bvStr(bvCell(row,'B')),bic:bvStr(bvCell(row,'C')),accountHolder:bvStr(bvCell(row,'D')),accountType:bvStr(bvCell(row,'E'))}))
        .filter(b=>b.bankName||b.iban);
      if(bankRows.length){
        if(local){L.officeBankAccounts=bankRows.map(b=>({id:window.newBueroLocalId?window.newBueroLocalId():String(Math.random()),...b}))}
        else{
          const ex=(await bvJson('/api/office-profile/bank-accounts')).data.bankAccounts||[];
          const used=new Set();
          for(const b of bankRows){
            const m=ex.find(e=>!used.has(e.id)&&((b.iban&&e.iban===b.iban)||(e.bankName===b.bankName&&e.accountHolder===b.accountHolder)));
            if(m){used.add(m.id);await bvJson(`/api/office-profile/bank-accounts/${m.id}`,'PUT',b)}
            else await bvJson('/api/office-profile/bank-accounts','POST',b);
          }
          for(const e of ex)if(!used.has(e.id))await bvJson(`/api/office-profile/bank-accounts/${e.id}`,'DELETE');
        }
        rep('Bürostammdaten',`${bankRows.length} Bankverbindung(en)`);
      }
    }
    // Mitarbeitende (Kopfzeile: A=Vorname, C=Nutzername)
    let empHdr=0;
    for(let r=1;r<=bs.length;r++){if(bvStr(boCellGet(bs,r,'A'))==='Vorname'&&bvStr(boCellGet(bs,r,'C'))==='Nutzername'){empHdr=r;break}}
    if(empHdr){
      const empRows=bvRowsUntil(bs,empHdr+1,(a)=>typeof a==='string'&&a.startsWith('Mail-Signatur'),24)
        .map(({row})=>{
          const rights={};
          for(const [col,key] of BO_RIGHT_COLS){const v=bvStr(bvCell(row,col));if(v)rights[key]=v.toUpperCase()}
          return {
            firstName:bvStr(bvCell(row,'A')),lastName:bvStr(bvCell(row,'B')),
            role:bvStr(bvCell(row,'F')),email:bvStr(bvCell(row,'G')),phone:bvStr(bvCell(row,'H')),
            maKennung:bvStr(bvCell(row,'AH')),
            extra:{username:bvStr(bvCell(row,'C')),displayName:bvStr(bvCell(row,'D')),initials:bvStr(bvCell(row,'E')),mobile:bvStr(bvCell(row,'I')),joinedAt:bvIso(bvCell(row,'J')),leftAt:bvIso(bvCell(row,'K')),calendarColor:bvStr(bvCell(row,'L')),notes:bvStr(bvCell(row,'M')),admin:bvStr(bvCell(row,'N')).toUpperCase(),allowLocal:bvStr(bvCell(row,'O')).toUpperCase(),allowOnline:bvStr(bvCell(row,'P')).toUpperCase(),modeSwitch:bvStr(bvCell(row,'Q')).toUpperCase(),rights,createdAtText:bvStr(bvCell(row,'AF')),active:bvStr(bvCell(row,'AG')).toUpperCase(),salutation:bvStr(bvCell(row,'AI'))}
          };
        }).filter(e=>e.firstName||e.lastName||e.extra.username);
      importedEmployees=empRows;
      if(empRows.length){
        if(local){L.officeEmployees=empRows.map((e,i)=>({id:window.newBueroLocalId?window.newBueroLocalId():String(Math.random()),firstName:e.firstName,lastName:e.lastName,role:e.role,email:e.email,phone:e.phone,maKennung:e.maKennung,sortOrder:i,extra:e.extra}))}
        let usersResp={ok:false,data:{}};
        if(!local){
          /* Bugjagd 30.08.2026: das Blatt traegt seit dem Register AUCH Konto-Personen, die
             employees-API aber nur Personen OHNE Konto. Konto-Zeilen (Nutzername gehoert zu
             einem bestehenden Login) duerfen deshalb NICHT in den employees-Zweig - vorher
             legte jeder Rundlauf pro Konto-Person eine Namens-Dublette an (bzw. lief bei
             Kennung in ein stilles 409). Sie werden unten ueber die Nutzerverwaltung
             aktualisiert. Dafuer braucht es die Nutzerliste VOR dem Abgleich. */
          usersResp=await bvJson('/api/admin/users');
          const kontoNamen=new Set(((usersResp.ok&&usersResp.data.users)||[]).map(u=>String(u.username).toLowerCase()));
          const kontoZeile=(e)=>!!(e.extra.username&&kontoNamen.has(e.extra.username.toLowerCase()));
          const ohneKonto=empRows.filter(e=>!kontoZeile(e));
          if(!usersResp.ok){
            const mitLogin=empRows.filter(e=>e.extra.username).length;
            if(mitLogin)rep('Bürostammdaten',`${mitLogin} Zeile(n) mit Nutzername übersprungen – die Nutzerliste ist ohne Admin-Recht nicht lesbar (sonst entstünden Dubletten)`);
          }
          const ex=(await bvJson('/api/office-profile/employees')).data.employees||[];
          const used=new Set();
          for(let i=0;i<ohneKonto.length;i++){
            const e=ohneKonto[i];
            const m=ex.find(x=>!used.has(x.id)&&((e.maKennung&&(x.maKennung||'')===e.maKennung)||((x.firstName||'')===e.firstName&&(x.lastName||'')===e.lastName)));
            if(!usersResp.ok&&e.extra.username){if(m)used.add(m.id);continue;}
            /* Sicherungs-Audit 30.08.2026: Kennung nur setzen, wenn das Blatt eine traegt
               (leer = keine Angabe, siehe users-Zweig); extra nur mitschicken, wenn es
               ueberhaupt Gehalt hat - sonst putzte JEDER Rundlauf das gepflegte extra_json
               (Rechte-Planspalten, Eintritt, Notizen) konto-loser Personen weg. */
            const body={firstName:e.firstName,lastName:e.lastName,role:e.role,email:e.email,phone:e.phone,sortOrder:i};
            if(String(e.maKennung||'').trim())body.maKennung=e.maKennung;
            const extraGehalt=e.extra&&(Object.keys(e.extra.rights||{}).length||['username','displayName','initials','mobile','joinedAt','leftAt','calendarColor','notes','admin','allowLocal','allowOnline','modeSwitch','createdAtText','active','salutation'].some(k=>String(e.extra[k]||'').trim()));
            if(extraGehalt)body.extra=e.extra;
            const r=m?await bvJson(`/api/office-profile/employees/${m.id}`,'PUT',body):await bvJson('/api/office-profile/employees','POST',body);
            if(m)used.add(m.id);
            if(!r.ok)rep('Bürostammdaten',`"${[e.firstName,e.lastName].filter(Boolean).join(' ')}" nicht übernommen${r.data&&r.data.error?': '+r.data.error:' ('+r.status+')'}`);
          }
          for(const x of ex)if(!used.has(x.id))await bvJson(`/api/office-profile/employees/${x.id}`,'DELETE');
        }
        rep('Bürostammdaten',`${empRows.length} Mitarbeitende`);
        if(window.__boLeerFelderUebersprungen){rep('Bürostammdaten','Leere Zellen wurden nicht übernommen (kein Löschen per Import – Felder leert man im Formular)');window.__boLeerFelderUebersprungen=false;}
        // Nutzerkonten aktualisieren (nur bestehende Logins, nur Admin)
        if(usersResp.ok){
          const users=usersResp.data.users||[];
          const ynlo=(v)=>v==='Y'?{local:true,online:true}:v==='L'?{local:true,online:false}:v==='O'?{local:false,online:true}:v==='N'?{local:false,online:false}:null;
          for(const e of empRows){
            if(!e.extra.username)continue;
            const u=users.find(u=>String(u.username).toLowerCase()===e.extra.username.toLowerCase());
            if(!u){rep('Nutzer',`Login "${e.extra.username}" existiert nicht - Konto-Spalten im Mitarbeitenden-Eintrag gesichert`);continue}
            const perms={local:{},online:{}};
            let hasPerm=false;
            for(const [,key] of BO_RIGHT_COLS){
              const b=ynlo(e.extra.rights[key]);
              if(b){perms.local[key]=b.local;perms.online[key]=b.online;hasPerm=true}
            }
            /* Sicherungs-Audit 30.08.2026: LEERE Blattzellen heissen "keine Angabe", NIE
               "loeschen" - eine von einem Nicht-Admin (oder ohne Klarnamen-Recht) exportierte
               Datei traegt diese Spalten systembedingt leer, und ein Admin-Import loeschte
               damit Kennung, Notizen, Ein-/Austritt, Mobil, Initialen, Anrede und
               Kalenderfarbe ALLER Konten. Geloescht wird nur noch im Formular. */
            const body={firstName:e.firstName,lastName:e.lastName,email:e.email,phone:e.phone,jobTitle:e.role};
            const nurGefuellt={salutation:e.extra.salutation,mobile:e.extra.mobile,initials:e.extra.initials,maKennung:e.maKennung,joinedAt:e.extra.joinedAt,leftAt:e.extra.leftAt,notes:e.extra.notes,calendarColor:e.extra.calendarColor};
            let leerUebersprungen=false;
            for(const k in nurGefuellt){if(String(nurGefuellt[k]||'').trim())body[k]=nurGefuellt[k];else leerUebersprungen=true;}
            if(leerUebersprungen)window.__boLeerFelderUebersprungen=true;
            if(e.extra.displayName)body.displayName=e.extra.displayName;
            if(e.extra.allowLocal==='Y'||e.extra.allowLocal==='N')body.allowLocal=e.extra.allowLocal==='Y';
            if(e.extra.allowOnline==='Y'||e.extra.allowOnline==='N')body.allowOnline=e.extra.allowOnline==='Y';
            if(e.extra.modeSwitch==='Y'||e.extra.modeSwitch==='N')body.allowModeSwitch=e.extra.modeSwitch==='Y';
            if(e.extra.active==='Y'||e.extra.active==='N')body.active=e.extra.active==='Y';
            if(hasPerm)body.permissions=perms;
            const r=await bvJson(`/api/admin/users/${u.id}`,'PUT',body);
            if(!r.ok)rep('Nutzer',`"${u.username}" nicht aktualisiert (${r.status})`);
          }
        }
      }
    }
    // Mail-Signatur
    const sigHdr=boFindRowByA(bs,'Mail-Signatur');
    if(sigHdr){
      const sig=bvStr(boCellGet(bs,sigHdr+2,'A'));
      if(sig){
        const r=await bvJson('/api/admin/smtp-config','PUT',{signature:sig});
        rep('Mail-Signatur',r.ok?'übernommen':`nicht übernommen (${r.status}, Admin-Recht nötig)`);
      }
    }
  }

  // ---------- Betreuungsübersicht / Archiv (nur Änderungsart/Übergabe je Fall) ----------
  async function importBu(name){
    const rows=await R(name);
    if(!rows)return;
    const period=bvIso(boCellGet(rows,3,'B'))||boHalfYearStart();
    const dataRows=bvRowsUntil(rows,6,null,500).filter(({row})=>bvStr(bvCell(row,'K'))||bvStr(bvCell(row,'L')));
    if(!dataRows.length)return;
    if(local){
      L.buOverviewEntries=L.buOverviewEntries||[];
      const reg=window.caseRegistry||[];
      for(const {row} of dataRows){
        const fn=bvStr(bvCell(row,'B')),ln=bvLower(bvCell(row,'C')),fnm=bvLower(bvCell(row,'D'));
        const c=reg.find(e=>{const cd=e.state?.caseData||{};return (fn&&(cd.care?.fileNumber||'')===fn)||((cd.person?.lastName||'').toLowerCase()===ln&&(cd.person?.firstName||'').toLowerCase()===fnm)});
        if(!c){rep(name,`kein Fall zu "${bvStr(bvCell(row,'C'))}, ${bvStr(bvCell(row,'D'))}"`);continue}
        const idx=L.buOverviewEntries.findIndex(o=>o.caseId===c.id&&o.periodStart===period);
        const entry={caseId:c.id,periodStart:period,aenderungsart:bvStr(bvCell(row,'K')),uebergabeAn:bvStr(bvCell(row,'L'))};
        if(idx>=0)L.buOverviewEntries[idx]=entry;else L.buOverviewEntries.push(entry);
      }
    }else{
      const cases=(await bvJson('/api/cases')).data.cases||[];
      for(const {row} of dataRows){
        const fn=bvStr(bvCell(row,'B')),ln=bvLower(bvCell(row,'C')),fnm=bvLower(bvCell(row,'D'));
        const c=cases.find(c=>(fn&&(c.fileNumber||'')===fn)||norm(c.label||'').includes(norm(`${bvStr(bvCell(row,'C'))}, ${bvStr(bvCell(row,'D'))}`)));
        if(!c){rep(name,`kein Fall zu "${bvStr(bvCell(row,'C'))}, ${bvStr(bvCell(row,'D'))}"`);continue}
        await bvJson(`/api/betreuungsuebersicht/entries/${c.id}`,'PUT',{periodStart:period,aenderungsart:bvStr(bvCell(row,'K')),uebergabeAn:bvStr(bvCell(row,'L'))});
      }
      rep(name,`${dataRows.length} Meldezeile(n)`);
    }
  }
  await importBu('Betreuungsübersicht');
  await importBu('Archiv');

  // ---------- Finanzen ----------
  const fin=await R('Finanzen');
  if(fin){
    const sumRow=boFindRowByA(fin,'Gesamsumme');
    const onceRow=boFindRowByA(fin,'3. Einmalige');
    const entries=[];
    const freq=(v)=>BO_FREQ_IN[bvLower(v)]||'monatlich';
    bvRowsUntil(fin,6,(a,row)=>typeof a==='string'&&a.startsWith('Gesamsumme'),Math.max(1,(sumRow||23)-6-2)).forEach(({row})=>{
      if(bvStr(bvCell(row,'A')))entries.push({kind:'ausgabe',posten:bvStr(bvCell(row,'A')),partner:bvStr(bvCell(row,'B')),frequenz:freq(bvCell(row,'C')),summeGesamt:bvNum(bvCell(row,'D'))||0,summeMonatlich:bvNum(bvCell(row,'E')),datum:null,konto:'geschaeftlich',_kennung:bvStr(bvCell(row,'G'))});
      if(bvStr(bvCell(row,'I')))entries.push({kind:'einnahme',posten:bvStr(bvCell(row,'I')),partner:bvStr(bvCell(row,'J')),frequenz:freq(bvCell(row,'K')),summeGesamt:bvNum(bvCell(row,'L'))||0,summeMonatlich:bvNum(bvCell(row,'M')),datum:null,konto:'geschaeftlich'});
    });
    if(onceRow){
      bvRowsUntil(fin,onceRow+2,null,500).forEach(({row})=>{
        if(bvStr(bvCell(row,'A')))entries.push({kind:'ausgabe',posten:bvStr(bvCell(row,'A')),partner:bvStr(bvCell(row,'B')),frequenz:'einmalig',summeGesamt:bvNum(bvCell(row,'D'))||0,summeMonatlich:null,datum:bvIso(bvCell(row,'E'))||null,konto:'geschaeftlich',_kennung:bvStr(bvCell(row,'G'))});
        if(bvStr(bvCell(row,'I')))entries.push({kind:'einnahme',posten:bvStr(bvCell(row,'I')),partner:bvStr(bvCell(row,'J')),frequenz:'einmalig',summeGesamt:bvNum(bvCell(row,'L'))||0,summeMonatlich:null,datum:bvIso(bvCell(row,'M'))||null,konto:'geschaeftlich'});
      });
    }
    if(entries.length){
      if(local){L.financeEntries=entries.map(e=>{const {_kennung,...rein}=e;
        /* Audit 30.08.2026: die Kennung aus Spalte G bleibt als personKennung am lokalen
           Posten - im Aussendienst haengt die Personalkosten-ANZEIGE daran, und jede weitere
           lokale Sicherung truege sonst den amputierten Stand. (Eine ID-Zuordnung gibt es
           lokal bewusst nicht - die vergibt der Server.) */
        return {id:window.newBueroLocalId?window.newBueroLocalId():String(Math.random()),...rein,...(String(_kennung||'').trim()?{personKennung:String(_kennung).trim()}:{})}})}
      else{
        /* Personen-Spalte G (Etappe 3, umgebaut Bugjagd 30.08.2026): die Kennung geht als
           personKennung ROH an den Server, der sie selbst aufloest - fuer JEDEN Finanz-
           Bearbeiter, auch ohne Klarnamen-Recht. Vorher loeste der Client sie nur MIT dem
           Recht auf: der Rundlauf eines Unberechtigten (Ersetzen = alles loeschen + neu
           anlegen) vernichtete damit saemtliche Personen-Zuordnungen, und die Meldung
           klang auch noch nach "uebersprungen". Der Kennung-Weg verraet keine Klarnamen -
           Serverantworten enthalten ohne Recht weiterhin nur die Kennung. */
        entries.forEach(e=>{
          const k=String(e._kennung||'').trim();
          delete e._kennung;
          e.personKennung=k;
        });
        const ex=(await bvJson('/api/finance/entries')).data.entries||[];
        for(const e of ex)await bvJson(`/api/finance/entries/${e.id}`,'DELETE');
        // sortOrder = Blattreihenfolge - der Server liefert die Liste danach sortiert zurueck,
        // damit der Export die Handsortierung des Nutzers exakt reproduziert.
        for(let i=0;i<entries.length;i++){
          const r=await bvJson('/api/finance/entries','POST',{...entries[i],sortOrder:i+1});
          if(!r.ok)rep('Finanzen',`"${entries[i].posten}" nicht angelegt (${r.status})`);
          else if(r.data&&r.data.personHinweis)rep('Finanzen',r.data.personHinweis);
        }
      }
      rep('Finanzen',`${entries.length} Posten (ersetzt)`);
    }else rep('Finanzen','Blatt leer - Bestand unverändert');
  }

  // ---------- Ausgangsrechnungen ----------
  const inv=await R('Ausgangsrechnungen');
  if(inv){
    const rowsI=bvRowsUntil(inv,4,null,1200).filter(({row})=>bvStr(bvCell(row,'B'))||bvStr(bvCell(row,'C')));
    const list=rowsI.map(({row})=>({reDatum:bvIso(bvCell(row,'A')),reNummer:bvStr(bvCell(row,'B')),empfaenger:bvStr(bvCell(row,'C')),verwendungszweck:bvStr(bvCell(row,'D')),caseLabel:bvStr(bvCell(row,'E')),rechnungszeitraum:bvStr(bvCell(row,'F')),summe:bvNum(bvCell(row,'G')),eingangDatum:bvIso(bvCell(row,'H')),eingangsbetrag:bvNum(bvCell(row,'I'))}));
    if(list.length){
      if(local){
        /* 25.08.2026: auch im Lokalbetrieb NICHT mehr ersetzen. Der lokale Datensatz traegt
           dieselben Felder wie der Server - caseId/reportId aus dem Verguetungsantrag, Status,
           Zahlungsziel, Bewilligungsdatum -, das Blatt kennt aber nur neun Spalten. Ersetzen
           hat all das stillschweigend vernichtet und zusaetzlich neue Kennungen vergeben,
           sodass der Rueckverweis report.meta.invoiceId ins Leere zeigte. Abgeglichen wird
           ueber die RE-Nummer, mit derselben Dublettensperre wie online: jede vorhandene Zeile
           kann hoechstens einmal getroffen werden. Zeilen ohne RE-Nummer sind nicht
           abgleichbar und werden neu angelegt. */
        L.invoiceEntries=Array.isArray(L.invoiceEntries)?L.invoiceEntries:[];
        const nr=(x)=>String(x||'').trim().toLowerCase();
        const vergeben=new Set();
        let neu=0,akt=0;
        for(const v of list){
          const schluessel=nr(v.reNummer);
          const m=schluessel?L.invoiceEntries.find(r0=>nr(r0.reNummer)===schluessel&&!vergeben.has(r0.id)):null;
          if(m){vergeben.add(m.id);Object.assign(m,v);akt++;}
          else{L.invoiceEntries.push({id:window.newBueroLocalId?window.newBueroLocalId():String(Math.random()),...v});neu++;}
        }
        rep('Ausgangsrechnungen',`${neu} neu, ${akt} aktualisiert, ${L.invoiceEntries.length-neu-vergeben.size} unberührt`);
      }
      else{
        /* 25.08.2026: NICHT mehr loeschen-und-neu-anlegen. Das Blatt kennt neun Spalten, der
           Datensatz kennt mehr - Status, Zahlungsziel, Bewilligungsdatum und seit heute die
           Verknuepfung caseId/reportId. Ein Reimport haette all das stillschweigend vernichtet.
           Abgeglichen wird ueber die RE-Nummer, genau wie es das Nachbarblatt der Belege schon
           tut; PUT laesst nicht gesendete Felder unangetastet. Zeilen OHNE RE-Nummer koennen
           nicht abgeglichen werden und werden neu angelegt. */
        const ex=(await bvJson('/api/invoices')).data.invoices||[];
        const nr=(x)=>String(x||'').trim().toLowerCase();
        const vergeben=new Set();
        let neu=0,akt=0;
        for(const v of list){
          const schluessel=nr(v.reNummer);
          const m=schluessel?ex.find(r0=>nr(r0.reNummer)===schluessel&&!vergeben.has(r0.id)):null;
          if(m){
            vergeben.add(m.id);
            const r=await bvJson(`/api/invoices/${m.id}`,'PUT',v);
            if(r.ok)akt++;else rep('Ausgangsrechnungen',`"${v.reNummer}" nicht aktualisiert (${r.status})`);
          }else{
            const r=await bvJson('/api/invoices','POST',v);
            if(r.ok)neu++;else rep('Ausgangsrechnungen',`"${v.reNummer}" nicht angelegt (${r.status})`);
          }
        }
        rep('Ausgangsrechnungen',`${neu} neu, ${akt} aktualisiert, ${ex.length-vergeben.size} unberührt`);
      }
    }else rep('Ausgangsrechnungen','Blatt leer - Bestand unverändert');
  }

  // ---------- Buchhaltung (Kontobewegungen: aktualisieren/ergaenzen) ----------
  const bh=await R('Buchhaltung');
  if(bh&&!local){
    const rowsB=bvRowsUntil(bh,5,null,3000).filter(({row})=>bvStr(bvCell(row,'C'))||bvNum(bvCell(row,'E'))!==null);
    if(rowsB.length){
      const ex=(await bvJson('/api/finance/transactions')).data.transactions||[];
      const entriesNow=(await bvJson('/api/finance/entries')).data.entries||[];
      const entryByPosten=(p)=>entriesNow.find(e=>bvLower(e.posten)===bvLower(p));
      let neu=0,akt=0;
      for(const {row} of rowsB){
        const d=bvIso(bvCell(row,'A')),amount=bvNum(bvCell(row,'E')),cp=bvStr(bvCell(row,'C'));
        const m=ex.find(t=>bvIso(t.bookingDate)===d&&Math.abs((Number(t.amount)||0)-(amount||0))<0.005&&bvLower(t.counterparty)===bvLower(cp));
        const fields={isPrivateSuspect:bvYN(bvCell(row,'F'))===true,privateReason:bvStr(bvCell(row,'G')),status:bvStr(bvCell(row,'I'))||undefined,matchedEntryId:(entryByPosten(bvStr(bvCell(row,'H')))||{}).id||null};
        if(m){await bvJson(`/api/finance/transactions/${m.id}`,'PUT',fields);akt++}
        else{
          const r=await bvJson('/api/finance/transactions','POST',{konto:bvStr(bvCell(row,'B'))||'geschaeftlich',bookingDate:d,counterparty:cp,purpose:bvStr(bvCell(row,'D')),amount:amount||0});
          if(r.ok){await bvJson(`/api/finance/transactions/${r.data.transaction.id}`,'PUT',fields);neu++}
        }
      }
      rep('Buchhaltung',`${akt} aktualisiert, ${neu} ergänzt`);
    }
  }else if(bh&&local)rep('Buchhaltung','Kontobewegungen liegen serverseitig - im Lokal-Modus übersprungen');

  // ---------- Eingangsrechnungen (Belege: nur aktualisieren, Dateien liegen im ZIP/Server) ----------
  const er=await R('Eingangsrechnungen');
  if(er&&!local){
    const rowsE=bvRowsUntil(er,5,null,3000).filter(({row})=>bvStr(bvCell(row,'C'))||bvStr(bvCell(row,'B')));
    if(rowsE.length){
      const ex=(await bvJson('/api/finance/receipts')).data.receipts||[];
      const txs=(await bvJson('/api/finance/transactions')).data.transactions||[];
      const entriesNow=(await bvJson('/api/finance/entries')).data.entries||[];
      let akt=0,skip=0;
      for(const {row} of rowsE){
        const nr=bvStr(bvCell(row,'B')),amount=bvNum(bvCell(row,'D')),fname=bvStr(bvCell(row,'E'));
        const m=ex.find(r0=>(fname&&r0.filename===fname)||((nr&&(r0.invoiceNumber||'')===nr)&&Math.abs((Number(r0.totalAmount)||0)-(amount||0))<0.005));
        if(!m){skip++;continue}
        const fRef=bvStr(bvCell(row,'F'));
        let matchedTx=null;
        const fm=fRef.match(/^(\d{1,2}\.\d{1,2}\.\d{4})\s*\/\s*(-?[\d.,]+)/);
        if(fm){const fd=bvIso(fm[1]),fa=bvNum(fm[2]);matchedTx=txs.find(t=>bvIso(t.bookingDate)===fd&&Math.abs((Number(t.amount)||0)-(fa||0))<0.005)||null}
        await bvJson(`/api/finance/receipts/${m.id}`,'PUT',{issuer:bvStr(bvCell(row,'C')),invoiceNumber:nr,invoiceDate:bvIso(bvCell(row,'A')),totalAmount:amount,status:bvStr(bvCell(row,'H'))||undefined,matchedTransactionId:matchedTx?matchedTx.id:null,matchedEntryId:(entriesNow.find(e=>bvLower(e.posten)===bvLower(bvCell(row,'G')))||{}).id||null});
        akt++;
      }
      rep('Eingangsrechnungen',`${akt} aktualisiert${skip?`, ${skip} ohne hinterlegte Beleg-Datei übersprungen`:''}`);
    }
  }else if(er&&local)rep('Eingangsrechnungen','Belege liegen serverseitig - im Lokal-Modus übersprungen');

  // ---------- Kalender (Upsert per Sync-ID, kein Löschen) ----------
  const kal=await R('Kalender');
  if(kal){
    const rowsK=bvRowsUntil(kal,5,null,3000).filter(({row})=>bvStr(bvCell(row,'B')));
    let neu=0,akt=0;
    const exist=local?boLoadLocalList(window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1'):((await bvJson('/api/calendar/events')).data.events||[]);
    for(const {row} of rowsK){
      const dStart=bvIso(bvCell(row,'C')),dEnd=bvIso(bvCell(row,'D'))||dStart;
      const tStart=bvTime(bvCell(row,'E')),tEnd=bvTime(bvCell(row,'F'));
      const allDay=bvYN(bvCell(row,'G'))===true;
      const ev={
        title:bvStr(bvCell(row,'B')),caseLabel:bvStr(bvCell(row,'A')),
        startAt:dStart?(allDay||!tStart?dStart:`${dStart}T${tStart}`):'',
        endAt:dEnd?(allDay||!tEnd?(dEnd!==dStart?dEnd:(allDay?dStart:'')):`${dEnd}T${tEnd}`):'',
        allDay,recurrenceRule:bvRecurrence(bvCell(row,'H'),bvCell(row,'I'),bvCell(row,'J'),bvCell(row,'K')),
        location:bvStr(bvCell(row,'L')),onlineUrl:bvStr(bvCell(row,'M')),color:bvColorKey(bvCell(row,'N')),description:bvStr(bvCell(row,'O'))
      };
      if(!ev.endAt)ev.endAt=ev.startAt;
      const sid=bvStr(bvCell(row,'P'));
      const m=sid?exist.find(e=>String(e.id)===sid):null;
      if(local){
        if(m){Object.assign(m,ev);akt++}
        else{exist.push({id:sid||('id-'+Math.random().toString(36).slice(2)),attachments:[],...ev});neu++}
      }else{
        if(m){const r=await bvJson(`/api/calendar/events/${m.id}`,'PUT',ev);r.ok?akt++:rep('Kalender',`"${ev.title}" nicht aktualisiert (${r.status})`)}
        else{const r=await bvJson('/api/calendar/events','POST',ev);r.ok?neu++:rep('Kalender',`"${ev.title}" nicht angelegt (${r.status})`)}
      }
    }
    if(local&&rowsK.length){try{localStorage.setItem(window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1',JSON.stringify(exist))}catch(_e){}}
    if(rowsK.length)rep('Kalender',`${akt} aktualisiert, ${neu} neu`);
  }

  // ---------- Aufgaben ----------
  const auf=await R('Aufgaben');
  if(auf){
    const rowsT=bvRowsUntil(auf,5,null,3000).filter(({row})=>bvStr(bvCell(row,'B')));
    let neu=0,akt=0;
    const exist=local?boLoadLocalList(window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1'):((await bvJson('/api/todos')).data.todos||[]);
    for(const {row} of rowsT){
      const t={
        title:bvStr(bvCell(row,'B')),caseLabel:bvStr(bvCell(row,'A')),
        startAt:bvIso(bvCell(row,'C'))||'',dueAt:bvIso(bvCell(row,'D'))||'',
        priority:BO_PRIO_IN[bvLower(bvCell(row,'E'))]||'normal',
        recurrenceRule:bvRecurrence(bvCell(row,'F'),bvCell(row,'G'),bvCell(row,'H'),bvCell(row,'I')),
        done:bvYN(bvCell(row,'J'))===true,description:bvStr(bvCell(row,'K'))
      };
      const sid=bvStr(bvCell(row,'L'));
      const m=sid?exist.find(e=>String(e.id)===sid):null;
      if(local){
        if(m){Object.assign(m,t);akt++}
        else{exist.push({id:sid||('id-'+Math.random().toString(36).slice(2)),attachments:[],...t});neu++}
      }else{
        if(m){const r=await bvJson(`/api/todos/${m.id}`,'PUT',t);r.ok?akt++:rep('Aufgaben',`"${t.title}" nicht aktualisiert (${r.status})`)}
        else{const r=await bvJson('/api/todos','POST',t);r.ok?neu++:rep('Aufgaben',`"${t.title}" nicht angelegt (${r.status})`)}
      }
    }
    if(local&&rowsT.length){try{localStorage.setItem(window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1',JSON.stringify(exist))}catch(_e){}}
    if(rowsT.length)rep('Aufgaben',`${akt} aktualisiert, ${neu} neu`);
    try{window.__calendarTodoLocalSaved&&window.__calendarTodoLocalSaved()}catch(_e){}
  }

  // ---------- Fristen (Rücklesung in den aktuell geöffneten Fall) ----------
  const frRows=await R('Fristen');
  if(frRows){
    const openCase=(typeof state!=='undefined'&&state&&state.caseData&&state.caseData.person&&(state.caseData.person.firstName||state.caseData.person.lastName));
    if(!openCase){rep('Fristen','übersprungen – kein Fall geöffnet');}
    else{
      const catBy={},intBy={},routeBy={};
      for(const k in BO_FR_CATL)catBy[BO_FR_CATL[k].toLowerCase()]=k;
      for(const k in BO_FR_INTL)intBy[BO_FR_INTL[k].toLowerCase()]=k;
      for(const k in BO_FR_ROUTL)routeBy[BO_FR_ROUTL[k].toLowerCase()]=k;
      if(!Array.isArray(state.caseData.fristen))state.caseData.fristen=[];
      const target=state.caseData.fristen;
      const key=fr=>((fr.title||'').trim().toLowerCase()+'|'+(fr.dueDate||''));
      const seen=new Set(target.map(key));
      let neu=0;
      bvRowsUntil(frRows,5,null,3000).filter(({row})=>bvStr(bvCell(row,'B'))).forEach(({row})=>{
        const fr={
          id:'fr'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
          title:bvStr(bvCell(row,'B')),
          category:catBy[bvStr(bvCell(row,'C')).toLowerCase()]||'sonstige',
          formName:bvStr(bvCell(row,'D')),
          institution:bvStr(bvCell(row,'E')),
          baseDate:bvIso(bvCell(row,'F'))||'',
          dueDate:bvIso(bvCell(row,'G'))||'',
          interval:intBy[bvStr(bvCell(row,'H')).toLowerCase()]||'',
          routing:routeBy[bvStr(bvCell(row,'I')).toLowerCase()]||'both',
          remindDays:Number(bvStr(bvCell(row,'J')))||0,
          priority:/hoch/i.test(bvStr(bvCell(row,'K')))?'high':'normal',
          status:/erledigt/i.test(bvStr(bvCell(row,'L')))?'erledigt':'offen',
          note:bvStr(bvCell(row,'M')),source:'import',calEventId:'',todoId:''
        };
        if(seen.has(key(fr)))return;
        seen.add(key(fr));target.push(fr);neu++;
      });
      if(neu){try{if(typeof saveState==='function')saveState()}catch(_e){}}
      rep('Fristen',`${neu} neu übernommen`);
    }
  }

  // ---------- Büro-Adressbuch (Rücklesung nur der büro-EIGENEN Kontakte; Spalte „Fälle" leer) ----------
  const baRows=await R('Büro-Adressbuch');
  if(baRows){
    try{
      const KEY='betreuungsbuero.bueroAdress.v1';
      let store;try{store=JSON.parse(localStorage.getItem(KEY)||'null');}catch(_e){store=null;}
      if(!store||typeof store!=='object')store={contacts:[],merges:[]};
      store.contacts=Array.isArray(store.contacts)?store.contacts:[];store.merges=Array.isArray(store.merges)?store.merges:[];
      const sig=c=>[c.institution,c.lastName,c.firstName,c.postal,c.city,c.email].map(v=>String(v||'').trim().toLowerCase()).join('|');
      const seen=new Set(store.contacts.map(sig));
      let neu=0;
      // Spalten: A Status B Rolle C Anrede D Titel E Vorname F Nachname G Institution H Straße
      // I Hausnr J Hausb K PLZ L Ort M Postfach N Telefon O Mobil P Mail Q Fax R Fälle S ID(merge)
      bvRowsUntil(baRows,5,null,5000).filter(({row})=>bvStr(bvCell(row,'B'))||bvStr(bvCell(row,'G'))||bvStr(bvCell(row,'F'))).forEach(({row})=>{
        if(bvStr(bvCell(row,'R')))return; // gehört zu einem Fall -> nicht als Büro-Kontakt zurücklesen
        const c={id:'ba'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),status:bvStr(bvCell(row,'A'))||'aktiv',role:bvStr(bvCell(row,'B')),salutation:bvStr(bvCell(row,'C')),title:bvStr(bvCell(row,'D')),firstName:bvStr(bvCell(row,'E')),lastName:bvStr(bvCell(row,'F')),institution:bvStr(bvCell(row,'G')),street:bvStr(bvCell(row,'H')),house:bvStr(bvCell(row,'I')),houseLetter:bvStr(bvCell(row,'J')),postal:bvStr(bvCell(row,'K')),city:bvStr(bvCell(row,'L')),postbox:bvStr(bvCell(row,'M')),phone:bvStr(bvCell(row,'N')),mobile:bvStr(bvCell(row,'O')),email:bvStr(bvCell(row,'P')),fax:bvStr(bvCell(row,'Q')),caseRefs:[]};
        if(seen.has(sig(c)))return;seen.add(sig(c));store.contacts.push(c);neu++;
      });
      if(neu)localStorage.setItem(KEY,JSON.stringify(store));
      rep('Büro-Adressbuch',`${neu} büro-eigene Kontakt(e) übernommen`);
    }catch(e){rep('Büro-Adressbuch','Fehler: '+(e&&e.message||e));}
  }

  // ---------- Posteingang (nur Metadaten bestehender Dokumente) ----------
  const pe=await R('Posteingang');
  if(pe){
    const rowsP=bvRowsUntil(pe,5,null,2000).filter(({row})=>bvStr(bvCell(row,'E'))||bvStr(bvCell(row,'C')));
    if(rowsP.length){
      const exist=local?(L.inboxDocuments||[]):((await bvJson('/api/inbox')).data.documents||[]);
      let akt=0,skip=0;
      for(const {row} of rowsP){
        const fname=bvStr(bvCell(row,'E'));
        const m=exist.find(d=>{
          if(fname&&d.fileName===fname)return true;
          try{return fname&&window.__inboxRenamedName&&window.__inboxRenamedName(d)===fname}catch(_e){return false}
        });
        if(!m){skip++;continue}
        const paper=bvYN(bvCell(row,'H')),digital=bvYN(bvCell(row,'I'));
        const upd={
          caseLabel:bvStr(bvCell(row,'B')),sender:bvStr(bvCell(row,'C')),shortDesc:bvStr(bvCell(row,'D')),
          receivedDate:bvIso(bvCell(row,'A')),summary:bvStr(bvCell(row,'G')),aiNotes:bvStr(bvCell(row,'K')),
          status:BO_INBOX_STATUS_IN[bvLower(bvCell(row,'F'))]||undefined,
          retention:(paper===null&&digital===null&&!bvStr(bvCell(row,'J')))?undefined:{paper:paper===true?'erforderlich':paper===false?'nicht_erforderlich':'',digital:digital===true?'aufbewahren':digital===false?'nicht_noetig':'',reason:bvStr(bvCell(row,'J'))}
        };
        if(local){Object.assign(m,upd);akt++}
        else{const r=await bvJson(`/api/inbox/${m.id}`,'PUT',upd);r.ok?akt++:skip++}
      }
      rep('Posteingang',`${akt} aktualisiert${skip?`, ${skip} ohne vorhandenes Dokument übersprungen`:''}`);
    }
  }

  // ---------- Fahrzeuge + Kilometersätze ----------
  const fz=await R('Fahrzeuge');
  const vehicleIdByKennz={};
  if(fz){
    const kmRow=boFindRowByA(fz,'Kilometersätze');
    const vRows=bvRowsUntil(fz,4,(a)=>typeof a==='string'&&a.startsWith('Kilometersätze'),20)
      .map(({row})=>({kennzeichen:bvStr(bvCell(row,'A')),herstellerModell:bvStr(bvCell(row,'B')),status:bvLower(bvCell(row,'C'))==='inaktiv'?'inaktiv':'aktiv',halterName:bvStr(bvCell(row,'D')),note:bvStr(bvCell(row,'E'))}))
      .filter(v=>v.kennzeichen);
    if(local){
      L.mileageVehicles=L.mileageVehicles||[];
      for(const v of vRows){
        const m=L.mileageVehicles.find(x=>x.kennzeichen===v.kennzeichen);
        if(m)Object.assign(m,v);
        else L.mileageVehicles.push({id:window.newBueroLocalId?window.newBueroLocalId():String(Math.random()),ownerUserId:null,...v});
      }
      L.mileageVehicles.forEach(v=>{vehicleIdByKennz[v.kennzeichen]=v.id});
    }else{
      const ex=(await bvJson('/api/mileage/vehicles')).data.vehicles||[];
      for(const v of vRows){
        const m=ex.find(x=>x.kennzeichen===v.kennzeichen);
        if(m){await bvJson(`/api/mileage/vehicles/${m.id}`,'PUT',v);vehicleIdByKennz[v.kennzeichen]=m.id}
        else{const r=await bvJson('/api/mileage/vehicles','POST',v);if(r.ok){await bvJson(`/api/mileage/vehicles/${r.data.vehicle.id}`,'PUT',{status:v.status,halterName:v.halterName,note:v.note});vehicleIdByKennz[v.kennzeichen]=r.data.vehicle.id}}
      }
      ex.forEach(x=>{if(!vehicleIdByKennz[x.kennzeichen])vehicleIdByKennz[x.kennzeichen]=x.id});
    }
    if(vRows.length)rep('Fahrzeuge',`${vRows.length} Fahrzeug(e)`);
    if(kmRow){
      const rates=bvRowsUntil(fz,kmRow+2,null,50)
        .map(({row})=>({gueltigAb:bvIso(bvCell(row,'A')),gueltigBis:bvIso(bvCell(row,'B'))||'',betragProKm:bvNum(bvCell(row,'C')),grundlage:bvStr(bvCell(row,'D'))}))
        .filter(r=>r.gueltigAb&&r.betragProKm!==null);
      if(rates.length){
        if(local){L.mileageRates=rates}
        else{
          const ex=(await bvJson('/api/mileage/rates')).data.rates||[];
          for(const r0 of ex)await bvJson(`/api/mileage/rates/${r0.id}`,'DELETE');
          for(const r0 of rates)await bvJson('/api/mileage/rates','POST',r0);
        }
        rep('Kilometersätze',`${rates.length} Satz/Sätze (ersetzt)`);
      }
    }
  }

  // ---------- Fahrtenbücher (Union aus KFZ- und Fahrer-Blättern, Bestand ersetzen) ----------
  const fbNames=names.filter(n=>/^fahrtenbuch /i.test(bvStr(n)));
  if(fbNames.length){
    const union=[];
    const key=(t)=>[t.datum,t.kilometer,norm(t.startAdresse||''),norm(t.zielAdresse||'')].join('|');
    const seen=new Set();
    const parseSheet=async(nm)=>{
      const rows=(await getRows(nm))||[];
      const metaA2=bvStr(boCellGet(rows,2,'A')),metaA3=bvStr(boCellGet(rows,3,'A'));
      const isKfz=/^marke\/modell/i.test(metaA2);
      const metaFahrer=isKfz?'':metaA2.replace(/^fahrer\/in:\s*/i,'').trim();
      const metaKennz=metaA3.replace(/^kennzeichen:\s*/i,'').trim();
      const out=[];
      let inBlock=false,kfzCols=isKfz;
      for(let r=1;r<=rows.length;r++){
        const a=boCellGet(rows,r,'A');
        if(a==='Nr.'){inBlock=true;kfzCols=bvStr(boCellGet(rows,r,'E'))==='Fahrer/in';continue}
        if(typeof a==='string'&&a.startsWith('Gesamtfahrstrecke')){inBlock=false;continue}
        if(!inBlock)continue;
        const row=rows[r-1]||[];
        const datum=bvIso(bvCell(row,'B'));
        if(!datum)continue;
        const c=kfzCols?{fall:'C',anlass:'D',fahrer:'E',start:'F',ziel:'G',km:'H',erst:'I',status:'J'}:{fall:'C',anlass:'D',start:'E',ziel:'F',km:'G',erst:'H',status:'I'};
        out.push({
          datum,caseLabel:bvStr(bvCell(row,c.fall)),fahranlass:bvStr(bvCell(row,c.anlass)),
          fahrerName:kfzCols?bvStr(bvCell(row,c.fahrer)):metaFahrer,
          startAdresse:bvStr(bvCell(row,c.start)),zielAdresse:bvStr(bvCell(row,c.ziel)),
          kilometer:bvNum(bvCell(row,c.km))||0,erstattung:bvNum(bvCell(row,c.erst)),
          status:BO_TRIP_STATUS_IN[bvLower(bvCell(row,c.status))]||'entwurf',
          kennzeichen:(metaKennz.split(',')[0]||'').trim()
        });
      }
      return {isKfz,trips:out};
    };
    const parsed=[];
    for(const nm of fbNames)parsed.push(await parseSheet(nm));
    for(const p of parsed.filter(p=>p.isKfz))for(const t of p.trips){const k=key(t);if(!seen.has(k)){seen.add(k);union.push(t)}}
    for(const p of parsed.filter(p=>!p.isKfz))for(const t of p.trips){const k=key(t);if(!seen.has(k)){seen.add(k);union.push(t)}}
    if(union.length){
      if(local){
        L.mileageTrips=union.map(t=>({id:window.newBueroLocalId?window.newBueroLocalId():String(Math.random()),vehicleId:vehicleIdByKennz[t.kennzeichen]||((L.mileageVehicles||[])[0]||{}).id||null,fahrerUserId:null,fahrerName:t.fahrerName,datum:t.datum,fahranlass:t.fahranlass,caseLabel:t.caseLabel,startAdresse:t.startAdresse,zielAdresse:t.zielAdresse,kilometer:t.kilometer,erstattungsbetrag:t.erstattung!==null?t.erstattung:Math.round(t.kilometer*30)/100,status:t.status}));
      }else{
        const drivers=(await bvJson('/api/mileage/drivers')).data.drivers||[];
        const ex=(await bvJson('/api/mileage/trips')).data.trips||[];
        for(const t0 of ex)await bvJson(`/api/mileage/trips/${t0.id}`,'DELETE');
        let fails=0;
        for(const t of union){
          const vid=vehicleIdByKennz[t.kennzeichen]||Object.values(vehicleIdByKennz)[0];
          if(!vid){fails++;continue}
          const drv=drivers.find(d=>bvLower(d.name)===bvLower(t.fahrerName));
          const r=await bvJson('/api/mileage/trips','POST',{vehicleId:vid,datum:t.datum,fahranlass:t.fahranlass,caseLabel:t.caseLabel,startAdresse:t.startAdresse,zielAdresse:t.zielAdresse,kilometer:t.kilometer,fahrerUserId:drv?drv.id:undefined,fahrerName:drv?'':t.fahrerName});
          if(r.ok&&t.status&&t.status!=='entwurf')await bvJson(`/api/mileage/trips/${r.data.trip.id}`,'PUT',{status:t.status});
          if(!r.ok)fails++;
        }
        if(fails)rep('Fahrtenbücher',`${fails} Fahrt(en) nicht angelegt`);
      }
      rep('Fahrtenbücher',`${union.length} Fahrt(en) aus ${fbNames.length} Blatt/Blättern vereinigt (ersetzt)`);
    }
  }

  if(local){
    Object.assign(window.bueroLocal,L);
    window.saveBueroLocal&&window.saveBueroLocal();
    try{window.__officeProfile&&window.__officeProfile.refreshCache&&window.__officeProfile.refreshCache()}catch(_e){}
  }
  return {ok:true,report};
}

async function boImportWorkbook(file,prebook){
  const book=prebook||await XLSX.workbook(file);
  const names=book.sheets.map(s=>s.name);
  return boImportCore((nm)=>XLSX.sheet(book,nm),names);
}
async function boImportOds(bytes){
  const tables=await boOdsTables(bytes);
  const byName=new Map(tables.map(t=>[norm(t.name),t.rows]));
  return boImportCore(async(nm)=>byName.get(norm(nm))||[],tables.map(t=>t.name));
}
async function boImportCsvFiles(files){
  const byName=new Map();
  const names=[];
  for(const f of files){
    const base=f.name.replace(/\.csv$/i,'').replace(/^\d+\s+Betreuungsorganisation\s*-\s*/i,'');
    const rows=csvToRows(await f.text());
    byName.set(norm(base),rows);
    names.push(base);
  }
  if(!boClassifyNames(names))throw new Error('CSV-Satz nicht als Büroorganisation erkannt (Dateien nach den Blattnamen benennen).');
  return boImportCore(async(nm)=>byName.get(norm(nm))||[],names);
}
function boImportToast(res){
  const lines=(res&&res.report)||[];
  console.log('Büroorganisation-Import:',lines);
  toast(lines.length?`Büroorganisation importiert – ${lines.slice(0,2).join(' · ')}${lines.length>2?` (+${lines.length-2} weitere, s. Konsole)`:''}`:'Büroorganisation importiert.');
}
window.__bueroorgImportWorkbook=async function(file,prebook){const r=await boImportWorkbook(file,prebook);boImportToast(r);return r};
window.__bueroorgImportOds=async function(bytes){const r=await boImportOds(bytes);boImportToast(r);return r};
window.__bueroorgImportCsvFiles=async function(files){const r=await boImportCsvFiles(files);boImportToast(r);return r};

// Bestehende Buero-Import-Einstiege (Startseite, Ordner/ZIP-Laden, Gesamtimport) auf das neue
// 16-Blatt-Format erweitern: die Erkennung akzeptiert beide Formate, der Import verzweigt
// automatisch - KEINE Callsite-Aenderungen noetig. Der spaetere Wizard-Wrap (markiert den
// Startseiten-Button gruen) wickelt diese Fassung mit ein, da er am Dateiende installiert wird.
const boLegacyClassify=window.__classifyBueroverwaltungWorkbook;
const boLegacyImport=window.__importBueroverwaltungWorkbook;
window.__classifyBueroverwaltungWorkbook=async function(book){
  if(window.__classifyBueroorgWorkbook(book))return true;
  return boLegacyClassify?boLegacyClassify(book):false;
};
window.__importBueroverwaltungWorkbook=async function(file,prebook){
  const book=prebook||await XLSX.workbook(file);
  if(window.__classifyBueroorgWorkbook(book)){
    const r=await boImportWorkbook(file,book);
    boImportToast(r);
    return r;
  }
  return boLegacyImport?boLegacyImport(file,book):undefined;
};
// Die beiden Sicherungsmenue-Buttons (online '[data-buerverwaltung-excel-sync]', lokal
// '[data-buero-local-export]') zeigen ab jetzt auf den neuen 16-Blatt-Export - die alten
// Builder bleiben fuer Alt-Dateien-Import erreichbar, werden aber nicht mehr ausgeloest.
window.__buerverwaltungExport=window.__bueroorgExport;
window.__bueroLocalExportDownload=window.__bueroorgExport;
})();
