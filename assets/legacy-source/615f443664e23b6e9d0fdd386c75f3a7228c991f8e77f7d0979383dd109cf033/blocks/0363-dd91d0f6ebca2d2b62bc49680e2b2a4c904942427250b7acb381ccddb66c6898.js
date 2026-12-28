
(function(){
'use strict';
/* Stammdaten-Excel-Rundlauf für „Fähigkeiten & Alltag“ und die Wohn-Verlaufslisten
   (Nutzerwunsch 15.08.2026, Runde 2 mit der vom Nutzer formatierten Vorlage):
   Die eingebettete Basis enthält jetzt „11 - Fähigkeiten & Alltag“ und „12 - Wohnen“.
   – Blanko-Vorlage: die formatierten Blätter bleiben UNANGETASTET.
   – Befüllter Export (Stammdaten-Excel aktualisieren / Sammel-ZIP): Blatt 11 wird
     ZELLGENAU in der Vorlagen-Formatierung befüllt (Stil-Attribute der Zellen bleiben
     erhalten); Blatt 12 übernimmt ebenfalls Titel-, Kopf-, Spalten- und Rahmenstile der
     Vorlage und erweitert nur seinen Tabellenkörper um die benötigten Zeilen. Alte
     Arbeitsmappen ohne die Blätter bekommen sie ergänzt.
   – Einlesen: beide Blätter werden unscharf über den Namen gefunden (»fähigkeiten«/
     »wohnen«, nummerierte wie unnummerierte Namen) und in den Fall übernommen.
   Die JSON-Datensicherung (exportProject = clone(state)) trägt beide Familien ohnehin.
   Rein additiv: Tabuzonen (v252/v253, Initial-Export) unberührt. */
if(window.__masterZusatzV255)return;window.__masterZusatzV255=true;
const T=v=>String(v??'').trim();
function labelsV255(){return (window.__housingV255&&window.__housingV255.domainLabels)||{}}
function deDatum(iso){const m=T(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}.${m[2]}.${m[1]}`:T(iso)}
function heuteDeV255(){const d=new Date();return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`}
function isoDatum(wert){
  if(typeof wert==='number'&&Number.isFinite(wert)&&wert>20000){const d=new Date(Math.round((wert-25569)*86400000));return d.toISOString().slice(0,10)}
  const v=T(wert);let m=v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if(m)return `${m[3]}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;
  m=v.match(/^(\d{4})-(\d{2})-(\d{2})/);return m?m[0]:'';
}
const JA=v=>norm(T(v))==='ja';
const JN=b=>b?'Ja':'Nein';
const WEGE=[['spoken','gesprochen'],['simple_language','einfache Sprache'],['writing','schriftlich'],['gesture','Gestik / Zeichen'],['device','Kommunikationsgerät'],['third_party','mit Unterstützung einer Person']];
const ALLTAG_FELDER=[['summary','Zusammenfassung des aktuellen Alltags'],['routine','Tagesablauf und Routinen'],['household','Haushaltsführung'],['selfCare','Selbstversorgung'],['occupation','Beschäftigung / Tagesstruktur'],['socialParticipation','Soziale Teilhabe und Interessen'],['assistance','Regelmäßige Unterstützung'],['source','Quelle / Grundlage'],['assessedAt','Stand'],['reviewDate','Wiedervorlage am'],['includeInReports','Für Berichte']];
const WUNSCH_FELDER=[['status','Einschätzung'],['reason','Begründung'],['support','Erforderliche Unterstützung'],['communicationMethods','Kommunikationswege'],['source','Quelle / Grundlage'],['assessedAt','Stand'],['reviewDate','Wiedervorlage am'],['includeInReports','Für Berichte']];
const FAEHIG_KOPF=['Bereich','Fähigkeiten und Ressourcen','Beeinträchtigungen und Schwierigkeiten','Quelle / Grundlage','Stand','Wiedervorlage am','Einschätzung aktuell','Für Berichte','Verknüpfte Bedarfe'];
const WOHNEN_ARTEN=[
  ['housingSecurityEntries','Wohnsicherheit',{secured:'gesichert',at_risk:'gefährdet',temporary:'vorübergehend',unclear:'ungeklärt'},false],
  ['accessibilityEntries','Barrierefreiheit',{accessible:'barrierefrei',partial:'teilweise barrierefrei',not_accessible:'nicht barrierefrei',unclear:'ungeklärt'},false],
  ['currentProblemEntries','Aktuelle Probleme',{none:'keine',present:'vorhanden',unclear:'ungeklärt'},false],
  ['supportEntries','Unterstützungsformen',{active:'aktiv',planned:'geplant',ended:'beendet',unknown:'ungeklärt'},true]
];
function zuUid(art){return `zusatz-${art}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`}
function fp(){const g=state.caseData&&state.caseData.goalDecisionPlanning;return (g&&g.functionalProfile)||{assessments:[],dailyLife:{},wishExpression:{}}}
function needTitel(id){const r=(state.caseData?.goalDecisionPlanning?.records||[]).find(x=>x&&x.id===id&&x.type==='need');return r?T(r.title):''}
function needIdZuTitel(titel){const n=norm(titel);if(!n)return '';const r=(state.caseData?.goalDecisionPlanning?.records||[]).find(x=>x&&x.type==='need'&&norm(x.title)===n);return r?r.id:''}
function findeTitelzeileV255(rows,titel){const n=norm(titel);for(let r=0;r<rows.length;r++){const zeile=rows[r]||[];if(norm(zeile[0])===n&&!T(zeile[1]))return r}return -1}

/* ---------- Werte des Falls als Zellinhalte ---------- */
function faehigkeitenWerteV255(leer){
  const labels=labelsV255(),profil=leer?{assessments:[],dailyLife:{},wishExpression:{}}:fp(),map={};
  (profil.assessments||[]).forEach(a=>{if(a&&a.domain)map[a.domain]=a});
  const domains=Object.keys(labels).map(key=>{
    const it=map[key]||{};
    return {label:labels[key],werte:[T(it.resources),T(it.impairments),T(it.source),deDatum(it.assessedAt),deDatum(it.reviewDate),JN(it.active!==false),JN(it.includeInReports!==false),(Array.isArray(it.linkedNeedIds)?it.linkedNeedIds:[]).map(needTitel).filter(Boolean).join('; ')]};
  });
  const d=profil.dailyLife||{},w=profil.wishExpression||{};
  const paare=(felder,quelle)=>felder.map(([k,l])=>{
    let wert;
    if(k==='includeInReports')wert=JN(quelle[k]!==false);
    else if(k==='assessedAt'||k==='reviewDate')wert=deDatum(quelle[k]);
    else if(k==='communicationMethods')wert=(Array.isArray(quelle[k])?quelle[k]:[]).map(code=>(WEGE.find(p=>p[0]===code)||[])[1]||code).join('; ');
    else wert=T(quelle[k]);
    return [l,wert];
  });
  return {domains,alltag:paare(ALLTAG_FELDER,d),wunsch:paare(WUNSCH_FELDER,w)};
}

/* ---------- Zeilen bauen (für neu angelegte Blätter + Rundlauf-Tests) ---------- */
function faehigkeitenRowsV255(leer){
  const w=faehigkeitenWerteV255(leer);
  const rows=[['Fähigkeiten & Alltag – Istzustand'],['Stand:',leer?'':heuteDeV255()],[]];
  rows.push(FAEHIG_KOPF.slice());
  w.domains.forEach(d=>rows.push([d.label].concat(d.werte)));
  rows.push([],['Gestaltung der Alltagssituation']);
  w.alltag.forEach(p=>rows.push(p.slice()));
  rows.push([],['Wunschäußerung']);
  w.wunsch.forEach(p=>rows.push(p.slice()));
  return rows;
}
function wohnenRowsV255(leer){
  const ac=leer?{}:((state.caseData&&state.caseData.accommodation)||{});
  const rows=[['Wohnsituation'],['Stand:',leer?'':heuteDeV255()]];
  WOHNEN_ARTEN.forEach(([key,titel,statusText,mitFormen])=>{
    rows.push([],[titel],['Von','Bis','Status','Details','Unterstützungsformen']);
    (Array.isArray(ac[key])?ac[key]:[]).forEach(e=>{
      if(!e||typeof e!=='object')return;
      rows.push([deDatum(e.entryDate),deDatum(e.endDate),statusText[T(e.status)]||T(e.status),T(e.details),mitFormen?(Array.isArray(e.forms)?e.forms:[]).map(T).filter(Boolean).join('; '):'']);
    });
  });
  return rows;
}

/* ---------- Zeilen einlesen (Import) ---------- */
function parseFaehigkeitenRowsV255(rows){
  const labels=labelsV255(),rueck={};
  Object.keys(labels).forEach(key=>rueck[norm(labels[key])]=key);
  const kopf=XLSX.header(rows,['Bereich','Fähigkeiten und Ressourcen']);
  const profil=fp();
  if(kopf){
    const idx=name=>kopf.norm.indexOf(norm(name));
    const alt={};(profil.assessments||[]).forEach(a=>{if(a&&a.domain)alt[a.domain]=a});
    const neu=[];
    for(let r=kopf.r+1;r<rows.length;r++){
      const zeile=rows[r]||[],key=rueck[norm(zeile[idx('Bereich')])];
      if(!key)break;
      const wert=n=>zeile[idx(n)];
      const satz={
        id:(alt[key]&&alt[key].id)||zuUid('assessment'),domain:key,
        resources:T(wert('Fähigkeiten und Ressourcen')),impairments:T(wert('Beeinträchtigungen und Schwierigkeiten')),
        source:T(wert('Quelle / Grundlage')),assessedAt:isoDatum(wert('Stand')),reviewDate:isoDatum(wert('Wiedervorlage am')),
        active:JA(wert('Einschätzung aktuell')),includeInReports:JA(wert('Für Berichte')),
        linkedNeedIds:T(wert('Verknüpfte Bedarfe')).split(';').map(x=>needIdZuTitel(x)).filter(Boolean)
      };
      if(satz.resources||satz.impairments||satz.source||satz.assessedAt||satz.reviewDate||satz.linkedNeedIds.length)neu.push(satz);
    }
    profil.assessments=neu;
  }
  const abschnitt=(titel,felder,ziel)=>{
    const zeileNr=findeTitelzeileV255(rows,titel);
    if(zeileNr<0)return;
    const map={};felder.forEach(([k,l])=>map[norm(l)]=k);
    for(let r=zeileNr+1;r<rows.length;r++){
      const zeile=rows[r]||[],k=map[norm(zeile[0])];
      if(!k)break;
      const roh=zeile[1];
      if(k==='includeInReports')ziel[k]=JA(roh);
      else if(k==='assessedAt'||k==='reviewDate')ziel[k]=isoDatum(roh);
      else if(k==='communicationMethods')ziel[k]=T(roh).split(';').map(x=>{const n=norm(x);const p=WEGE.find(q=>norm(q[1])===n);return p?p[0]:''}).filter(Boolean);
      else ziel[k]=T(roh);
    }
  };
  profil.dailyLife=profil.dailyLife||{};profil.wishExpression=profil.wishExpression||{};
  abschnitt('Gestaltung der Alltagssituation',ALLTAG_FELDER,profil.dailyLife);
  abschnitt('Wunschäußerung',WUNSCH_FELDER,profil.wishExpression);
  const status=norm(profil.wishExpression.status||'');
  profil.wishExpression.status=['ja','nein','bedingt'].includes(status)?status:T(profil.wishExpression.status);
}
function parseWohnenRowsV255(rows){
  const ac=state.caseData.accommodation=state.caseData.accommodation||{};
  WOHNEN_ARTEN.forEach(([key,titel,statusText,mitFormen])=>{
    const zeileNr=findeTitelzeileV255(rows,titel);
    if(zeileNr<0)return;
    const rueck={};Object.entries(statusText).forEach(([code,text])=>rueck[norm(text)]=code);
    const neu=[];
    for(let r=zeileNr+2;r<rows.length;r++){
      const zeile=rows[r]||[];
      if(!zeile.some(v=>T(v)))break;
      const eintrag={
        id:zuUid(key),entryDate:isoDatum(zeile[0]),endDate:isoDatum(zeile[1]),
        status:rueck[norm(zeile[2])]||T(zeile[2]),details:T(zeile[3])
      };
      if(mitFormen)eintrag.forms=T(zeile[4]).split(';').map(T).filter(Boolean);
      if(eintrag.entryDate||eintrag.endDate||T(zeile[2])||eintrag.details||(eintrag.forms&&eintrag.forms.length))neu.push(eintrag);
    }
    ac[key]=neu;
  });
}

/* ---------- XML-Bausteine (rein string-basiert, damit App und Prüfstand identisch laufen) ---------- */
function xmlText(v){return ((typeof window!=='undefined'&&window.__xmlSauber)?window.__xmlSauber(v):String(v)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function spaltenName(n){let s='';n++;while(n){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26)}return s}
function sheetXmlV255(rows){
  const zeilen=rows.map((row,ri)=>{
    const zellen=(row||[]).map((v,ci)=>{
      const t=String(v??'');if(!t)return '';
      return `<c r="${spaltenName(ci)}${ri+1}" t="inlineStr"><is><t xml:space="preserve">${xmlText(t)}</t></is></c>`;
    }).join('');
    return zellen?`<row r="${ri+1}">${zellen}</row>`:'';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+zeilen+'</sheetData></worksheet>';
}
function sharedStringsV255(xml){
  if(!xml)return [];
  const liste=[];
  const teile=String(xml).split(/<si[ >]/).slice(1);
  for(const teil of teile){
    const ende=teil.indexOf('</si>');
    const si=ende>=0?teil.slice(0,ende):teil;
    const texte=[...si.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>m[1]);
    liste.push(texte.join('').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&'));
  }
  return liste;
}
function zellWertV255(zellXml,shared){
  const t=(zellXml.match(/\st="([^"]+)"/)||[])[1]||'';
  if(t==='inlineStr'){const m=[...zellXml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)];return m.map(x=>x[1]).join('').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&')}
  const v=(zellXml.match(/<v>([\s\S]*?)<\/v>/)||[])[1];
  if(t==='s'&&v!==undefined)return shared[parseInt(v,10)]??'';
  return v!==undefined?v.replace(/&amp;/g,'&'):'';
}
function blattZeilenkarteV255(sheetXml,shared){
  /* Karte: normierter A-Zellen-Text -> Zeilennummer (für die zellgenaue Befüllung). */
  const karte={};
  for(const m of sheetXml.matchAll(/<c r="A(\d+)"((?:"[^"]*"|[^>])*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
    const wert=zellWertV255(m[0],shared);
    if(T(wert)&&karte[norm(wert)]===undefined)karte[norm(wert)]=Number(m[1]);
  }
  return karte;
}
function ersetzeZelleV255(sheetXml,ref,wert){
  /* Setzt eine Zelle string-basiert; vorhandene Zelle wird ersetzt, ihr Stil (s="…") bleibt. */
  const spalte=ref.match(/^[A-Z]+/)[0],zeile=ref.match(/\d+$/)[0];
  let stil='';
  const alt=new RegExp('<c r="'+ref+'"((?:"[^"]*"|[^>])*?)(?:\\/>|>[\\s\\S]*?<\\/c>)');
  const vorhanden=sheetXml.match(alt);
  if(vorhanden){const s=(vorhanden[1].match(/\ss="(\d+)"/)||[])[1];if(s!==undefined)stil=` s="${s}"`;sheetXml=sheetXml.replace(alt,'<!--ZM255-->')}
  const neu=T(wert)?`<c r="${ref}"${stil} t="inlineStr"><is><t xml:space="preserve">${xmlText(wert)}</t></is></c>`:(stil?`<c r="${ref}"${stil}/>`:'');
  if(vorhanden)return sheetXml.replace('<!--ZM255-->',neu);
  if(!neu)return sheetXml;
  const zeilenRe=new RegExp('(<row r="'+zeile+'"(?:"[^"]*"|[^>])*?>)([\\s\\S]*?)(<\\/row>)');
  const zeileM=sheetXml.match(zeilenRe);
  if(zeileM)return sheetXml.replace(zeilenRe,(_a,kopf,innen,fuss)=>kopf+innen+neu+fuss);
  /* Zeile existiert nicht: vor der nächsthöheren Zeile (oder am Ende) einfügen. */
  const zeilenNr=Number(zeile);let einfuegen=-1;
  for(const m of sheetXml.matchAll(/<row r="(\d+)"/g)){if(Number(m[1])>zeilenNr){einfuegen=m.index;break}}
  const rowXml=`<row r="${zeile}">${neu}</row>`;
  if(einfuegen>=0)return sheetXml.slice(0,einfuegen)+rowXml+sheetXml.slice(einfuegen);
  return sheetXml.replace('</sheetData>',rowXml+'</sheetData>');
}
function fuelleFaehigkeitenXmlV255(sheetXml,shared){
  /* Befüllt das formatierte Vorlagen-Blatt zellgenau; null = Anker fehlen (Rückfall). */
  const karte=blattZeilenkarteV255(sheetXml,shared);
  const kopfZeile=karte[norm('Bereich')];
  if(!kopfZeile)return null;
  const werte=faehigkeitenWerteV255(false);
  if(karte[norm('Stand:')])sheetXml=ersetzeZelleV255(sheetXml,'B'+karte[norm('Stand:')],heuteDeV255());
  for(const d of werte.domains){
    const zeile=karte[norm(d.label)];
    if(!zeile)continue;
    d.werte.forEach((wert,i)=>{sheetXml=ersetzeZelleV255(sheetXml,spaltenName(i+1)+zeile,wert)});
  }
  const paarBloecke=[['Gestaltung der Alltagssituation',werte.alltag],['Wunschäußerung',werte.wunsch]];
  for(const [titel,paare] of paarBloecke){
    const start=karte[norm(titel)];
    if(!start)continue;
    for(const [label,wert] of paare){
      let zeile=0;
      for(const m of sheetXml.matchAll(/<c r="A(\d+)"((?:"[^"]*"|[^>])*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
        const nr=Number(m[1]);
        if(nr>start&&norm(zellWertV255(m[0],shared))===norm(label)){zeile=nr;break}
      }
      if(zeile)sheetXml=ersetzeZelleV255(sheetXml,'B'+zeile,wert);
    }
  }
  return sheetXml;
}
function wohnenDatenStilV255(entries){
  /* Die kuratierte Fähigkeiten-Tabelle enthält bereits genau den gewünschten normalen
     Tabellenkörper-Stil (B5: dünner Rahmen, nicht fett). Dessen Stil-ID gehört zur jeweiligen
     Arbeitsmappe und wird deshalb aus derselben Mappe gelesen statt hart codiert. */
  try{
    const dec=new TextDecoder(),finde=name=>entries.find(e=>e&&e.name===name);
    const wbE=finde('xl/workbook.xml'),relE=finde('xl/_rels/workbook.xml.rels');if(!wbE||!relE)return '';
    const text=e=>dec.decode(e.data instanceof Uint8Array?e.data:new Uint8Array(e.data));
    const blatt=findeBlattV255(text(wbE),text(relE),'fahigkeiten');
    const teilE=blatt?finde(blatt.teil):null;if(!teilE)return '';
    return (text(teilE).match(/<c r="B5"[^>]*\bs="(\d+)"/)||[])[1]||'';
  }catch(_e){return ''}
}
function fuelleWohnenXmlV255(sheetXml,shared,datenStil){
  /* Baut ausschließlich sheetData aus den kuratierten Titel-/Kopfzeilen neu auf. Damit bleiben
     Spaltenbreiten, Druck-/Ansichtseinstellungen und die Kopfstile erhalten; variable Datenzeilen
     bekommen den normalen Tabellenkörper-Rahmen derselben Mappe. */
  const karte=blattZeilenkarteV255(sheetXml,shared);
  const erste=karte[norm(WOHNEN_ARTEN[0][1])];if(!erste)return null;
  if(karte[norm('Stand:')])sheetXml=ersetzeZelleV255(sheetXml,'B'+karte[norm('Stand:')],heuteDeV255());
  const zeilen={};
  for(const m of sheetXml.matchAll(/<row\b(?=[^>]*\br="(\d+)")[^>]*(?:\/>|>[\s\S]*?<\/row>)/g))zeilen[Number(m[1])]=m[0];
  const verschiebe=(xml,rn)=>String(xml||'').replace(/(<row\b[^>]*\br=")\d+("[^>]*>)/,'$1'+rn+'$2').replace(/(<c\b[^>]*\br="[A-Z]+)\d+("[^>]*>)/g,'$1'+rn+'$2');
  const esc=v=>xmlText(v),sA=datenStil?` s="${datenStil}"`:'';
  const zelle=(col,rn,v)=>T(v)?`<c r="${col}${rn}"${sA} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`:`<c r="${col}${rn}"${sA}/>`;
  const ac=(state.caseData&&state.caseData.accommodation)||{};
  const body=[];
  for(let rn=1;rn<erste;rn++)if(zeilen[rn])body.push(zeilen[rn]);
  let rn=erste;
  WOHNEN_ARTEN.forEach(([key,titel,statusText,mitFormen],index)=>{
    if(index)rn+=1; /* sichtbare Leerzeile zwischen den Abschnitten */
    const quelleTitel=karte[norm(titel)],quelleKopf=quelleTitel+1;
    if(!quelleTitel||!zeilen[quelleTitel]||!zeilen[quelleKopf])return;
    body.push(verschiebe(zeilen[quelleTitel],rn));rn+=1;
    body.push(verschiebe(zeilen[quelleKopf],rn));rn+=1;
    (Array.isArray(ac[key])?ac[key]:[]).forEach(e=>{
      if(!e||typeof e!=='object')return;
      const werte=[deDatum(e.entryDate),deDatum(e.endDate),statusText[T(e.status)]||T(e.status),T(e.details),mitFormen?(Array.isArray(e.forms)?e.forms:[]).map(T).filter(Boolean).join('; '):''];
      body.push(`<row r="${rn}" spans="1:5">${werte.map((v,i)=>zelle(spaltenName(i),rn,v)).join('')}</row>`);rn+=1;
    });
  });
  const letzte=Math.max(1,rn-1);
  sheetXml=sheetXml.replace(/<sheetData\b[^>]*>[\s\S]*?<\/sheetData>|<sheetData\b[^>]*\/>/,`<sheetData>${body.join('')}</sheetData>`);
  sheetXml=sheetXml.replace(/<dimension ref="[^"]*"\/>/,`<dimension ref="A1:E${letzte}"/>`);
  return sheetXml;
}

/* ---------- Blätter in der Arbeitsmappe finden / einfügen / befüllen ---------- */
function findeBlattV255(wb,rel,muster){
  const m=[...wb.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"[^>]*\/?>/g)]
    .find(x=>norm(x[1].replace(/&amp;/g,'&')).includes(muster));
  if(!m)return null;
  const relM=rel.match(new RegExp('<Relationship[^>]*Id="'+m[2]+'"[^>]*\\/?>'));
  const ziel=relM?(relM[0].match(/Target="([^"]+)"/)||[])[1]:'';
  const teil=ziel?('xl/'+ziel.replace(/^\//,'').replace(/^xl\//,'')):'';
  return teil?{name:m[1],teil}:null;
}
/* Spalten-Nachrüster Vergütungsangaben (25.08.2026): ergänzt die drei Kopfzellen
   („Vergütungsstufe“/„Vermögensstatus“/„Wohnform (Vergütung)“, Quelle: __careVerguetungSpalten)
   am ENDE der Gerichtszeilen-Kopfzeile in „01 - Stammdaten“, wenn sie fehlen. Bewusst HIER statt
   im eingebetteten Vorlagen-Base64: über den injiziereZusatzblaetterV255-Einstieg läuft der
   Schritt für die Blanko-Vorlage UND für eingelesene Alt-Mappen gleichermaßen, ohne die
   kuratierte Basis neu bauen zu müssen. Nur Kopfzellen — Datenzellen bleiben leer (Leer bleibt
   leer); Mappen ohne Stammdaten-Blatt (z. B. Betreuungsübersicht-/Kombi-Export) bleiben
   unberührt, weil findeBlattV255 dort nichts findet. */
function ergaenzeVerguetungsSpaltenV255(entries){
  try{
    const spalten=(window.__careVerguetungSpalten||[]).map(p=>p[1]);
    if(!spalten.length||!Array.isArray(entries))return entries;
    const dec=new TextDecoder(),enc=new TextEncoder();
    const finde=name=>entries.find(e=>e&&e.name===name);
    const wbE=finde('xl/workbook.xml'),relE=finde('xl/_rels/workbook.xml.rels');
    if(!wbE||!relE)return entries;
    const dekodiere=e=>dec.decode(e.data instanceof Uint8Array?e.data:new Uint8Array(e.data));
    const blatt=findeBlattV255(dekodiere(wbE),dekodiere(relE),'stammdaten');
    const teilE=blatt?finde(blatt.teil):null;
    if(!teilE)return entries;
    let xml=dekodiere(teilE);
    const sharedE=finde('xl/sharedStrings.xml');
    const shared=sharedE?sharedStringsV255(dekodiere(sharedE)):[];
    /* Die Kopfzeile trägt Behörde/Ort/Aktenzeichen — dieselben Anker wie XLSX.header im Export. */
    let kopf=null;
    /* Zeilen über ihre Öffner abklappern statt <row>…</row> in einem Rutsch zu greifen: ein
       gieriger Gesamt-Treffer würde bei einer selbstschließenden Leerzeile (<row r="n"/>) die
       Folgezeile mitverschlucken und sie damit als möglichen Kopfzeilen-Kandidaten überspringen. */
    for(const rm of xml.matchAll(/<row r="(\d+)"(?:"[^"]*"|[^>])*?\/?>/g)){
      if(rm[0].endsWith('/>'))continue; /* leere selbstschließende Zeile */
      const von=rm.index+rm[0].length,bis=xml.indexOf('</row>',von);
      const innen=bis>=0?xml.slice(von,bis):'';
      const zellen=[...innen.matchAll(/<c r="([A-Z]+)\d+"(?:"[^"]*"|[^>])*?(?:\/>|>[\s\S]*?<\/c>)/g)];
      const werte=zellen.map(z=>norm(zellWertV255(z[0],shared)));
      if(werte.includes('behorde')&&werte.includes('ort')&&werte.includes('aktenzeichen')){kopf={nr:Number(rm[1]),zellen,werte};break}
    }
    if(!kopf)return entries;
    const fehlend=spalten.filter(label=>!kopf.werte.includes(norm(label)));
    if(!fehlend.length)return entries;
    /* Hinter der letzten beschrifteten Kopfzelle anbauen (1-basierte Spaltennummern). */
    const spaltenNr=buchstaben=>{let n=0;for(const z of buchstaben)n=n*26+(z.charCodeAt(0)-64);return n};
    let letzte=0;
    kopf.zellen.forEach((z,i)=>{if(kopf.werte[i]){const n=spaltenNr(z[1]);if(n>letzte)letzte=n}});
    /* Stil der Aktenzeichen-Kopfzelle übernehmen: Stil-Indizes DERSELBEN Mappe sind gültig,
       erfundene wären es nicht. ersetzeZelleV255 erhält den Stil ersetzter Zellen selbst;
       nur komplett NEUE Zellen bekommen ihn hier nachgereicht. */
    const vorlage=kopf.zellen[kopf.werte.indexOf('aktenzeichen')];
    const stil=vorlage?((vorlage[0].match(/\ss="(\d+)"/)||[])[1]):undefined;
    for(const label of fehlend){
      letzte+=1;
      const ref=spaltenName(letzte-1)+kopf.nr; /* spaltenName zählt 0-basiert */
      xml=ersetzeZelleV255(xml,ref,label);
      if(stil!==undefined)xml=xml.replace('<c r="'+ref+'" t="inlineStr">','<c r="'+ref+'" s="'+stil+'" t="inlineStr">');
    }
    teilE.data=enc.encode(xml);
  }catch(fehler){try{console.warn('Vergütungs-Spalten konnten nicht nachgerüstet werden:',fehler)}catch(_e){}}
  return entries;
}
/* Einstieg fuer die Stammdaten-Aktualisierung (Nutzerfund 30.08.2026: „11 - Faehigkeiten &
   Alltag" blieb leer). Der grosse Aktualisierer packt seine Mappe mit buildCompatibleZip und
   laeuft damit NICHT durch phase4ZipStore - dort haengt aber die Befuellung der Blaetter 11/12.
   Deshalb ruft er sie jetzt direkt auf, wie er es mit Gesundheit, Vermoegen, Fristen und
   Bedarfe & Wille ohnehin tut. */
window.__zusatzblaetterInjizierenV255=function(entries){
  try{
    const out=injiziereZusatzblaetterV255(entries,false);
    return typeof ordneUndKuriereArbeitsmappeV170==='function'?ordneUndKuriereArbeitsmappeV170(out):out;
  }catch(_e){return entries}
};
window.__zusatzblaetterHabenDatenV255=function(){
  try{
    const profil=fp()||{};
    const text=v=>typeof v==='string'&&T(v);
    const a=(profil.assessments||[]).some(x=>x&&(text(x.resources)||text(x.impairments)||text(x.source)||text(x.assessedAt)));
    const d=Object.values(profil.dailyLife||{}).some(text);
    const w=Object.values(profil.wishExpression||{}).some(v=>Array.isArray(v)?v.length>0:text(v));
    const ac=(typeof state!=='undefined'&&state&&state.caseData&&state.caseData.accommodation)||{};
    const h=WOHNEN_ARTEN.some(([key])=>Array.isArray(ac[key])&&ac[key].length>0);
    return Boolean(a||d||w||h);
  }catch(_e){return false}
};
function injiziereZusatzblaetterV255(entries,leer){
  /* Gemeinsamer Engpass aller Mappen-Wege (phase4ZipStore-Mappenzweig, Sammel-ZIP-Rückfall,
     Vorlagen-Download): Vergütungs-Spalten VOR der Blattinjektion nachrüsten, damit Blanko
     (leer=true) und Alt-Mappen dieselben Kopfzeilen erhalten. */
  entries=ergaenzeVerguetungsSpaltenV255(entries);
  try{
    const dec=new TextDecoder(),enc=new TextEncoder();
    const finde=name=>entries.find(e=>e&&e.name===name);
    const wbE=finde('xl/workbook.xml'),relE=finde('xl/_rels/workbook.xml.rels'),ctE=finde('[Content_Types].xml');
    if(!wbE||!relE||!ctE)return entries;
    const dekodiere=e=>dec.decode(e.data instanceof Uint8Array?e.data:new Uint8Array(e.data));
    let wb=dekodiere(wbE),rel=dekodiere(relE),ct=dekodiere(ctE);
    const sharedE=finde('xl/sharedStrings.xml');
    const shared=sharedE?sharedStringsV255(dekodiere(sharedE)):[];
    const blaetter=[
      ['fahigkeiten','11 - Fähigkeiten & Alltag','xl/worksheets/zusatzFaehigkeitenV255.xml','rIdZusatzF255'],
      ['wohnen','12 - Wohnen','xl/worksheets/zusatzWohnenV255.xml','rIdZusatzW255']
    ];
    for(const [muster,neuName,neuPfad,rid] of blaetter){
      const vorhanden=findeBlattV255(wb,rel,muster);
      if(vorhanden){
        if(leer)continue; /* Blanko: die formatierte Vorlage bleibt unangetastet. */
        const teilE=finde(vorhanden.teil);
        if(!teilE)continue;
        if(muster==='fahigkeiten'){
          const gefuellt=fuelleFaehigkeitenXmlV255(dekodiere(teilE),shared);
          teilE.data=enc.encode(gefuellt!==null?gefuellt:sheetXmlV255(faehigkeitenRowsV255(false)));
        }else{
          const gefuellt=fuelleWohnenXmlV255(dekodiere(teilE),shared,wohnenDatenStilV255(entries));
          teilE.data=enc.encode(gefuellt!==null?gefuellt:sheetXmlV255(wohnenRowsV255(false)));
        }
        continue;
      }
      /* Blatt fehlt (ältere Arbeitsmappe): neu anlegen. */
      const rows=muster==='fahigkeiten'?faehigkeitenRowsV255(leer):wohnenRowsV255(leer);
      const xml=enc.encode(sheetXmlV255(rows));
      const sheetIds=[...wb.matchAll(/sheetId="(\d+)"/g)].map(x=>Number(x[1]));
      const neueId=(sheetIds.length?Math.max(...sheetIds):0)+1;
      wb=wb.replace('</sheets>',`<sheet name="${xmlText(neuName)}" sheetId="${neueId}" r:id="${rid}"/></sheets>`);
      rel=rel.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${neuPfad.replace(/^xl\//,'')}"/></Relationships>`);
      ct=ct.replace('</Types>',`<Override PartName="/${neuPfad}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
      entries.push({name:neuPfad,data:xml});
    }
    wbE.data=enc.encode(wb);relE.data=enc.encode(rel);ctE.data=enc.encode(ct);
  }catch(fehler){try{console.warn('Zusatzblätter konnten nicht eingefügt werden:',fehler)}catch(_e){}}
  return entries;
}

/* ---------- Einhängen: Excel-Schreiben, Sammel-ZIP-Fallback, Blanko-Wächter, Einlesen ---------- */
/* Struktur-Angleich (Nutzerwunsch 15.08.2026 nachmittags): Beim Sichern einer ALTEN
   Arbeitsmappe werden alle Blätter, die die neueste eingebettete Basis kennt und der
   Mappe fehlen, aus der Basis übernommen. Übernommene Blätter werden eigenständig
   gemacht (SharedStrings zu Klartext aufgelöst, Stil-/Erweiterungsverweise entfernt —
   fremde Stil-Indizes würden die Zielmappe beschädigen). Fähigkeiten/Wohnen übernimmt
   weiterhin die Befüll-Injektion. */
async function basisCacheV255(){
  if(window.__basisRohV255!==undefined)return;
  window.__basisRohV255=null;
  try{
    const bytes=typeof window.__curatedTemplateBytes==='function'?window.__curatedTemplateBytes('stammdaten'):null;
    if(!bytes||!bytes.length)return;
    const archive=XLSX.open(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    const roh=[];
    for(const name of Object.keys(archive.entries)){const data=await archive.read(name);if(data)roh.push({name,data});}
    window.__basisRohV255=roh;
  }catch(_e){window.__basisRohV255=null}
}
try{setTimeout(basisCacheV255,2500)}catch(_e){}
function ergaenzeFehlendeBlaetterV255(entries){
  try{
    if(!Array.isArray(window.__basisRohV255)||!window.__basisRohV255.length)return entries;
    const dec=new TextDecoder(),enc=new TextEncoder();
    const finde=name=>entries.find(e=>e&&e.name===name);
    const wbE=finde('xl/workbook.xml'),relE=finde('xl/_rels/workbook.xml.rels'),ctE=finde('[Content_Types].xml');
    if(!wbE||!relE||!ctE)return entries;
    const dekodiere=e=>dec.decode(e.data instanceof Uint8Array?e.data:new Uint8Array(e.data));
    const basis={};window.__basisRohV255.forEach(e=>{basis[e.name]=e.data});
    if(!basis['xl/workbook.xml'])return entries;
    const basisWb=dec.decode(basis['xl/workbook.xml']);
    const basisRel=basis['xl/_rels/workbook.xml.rels']?dec.decode(basis['xl/_rels/workbook.xml.rels']):'';
    const basisShared=basis['xl/sharedStrings.xml']?sharedStringsV255(dec.decode(basis['xl/sharedStrings.xml'])):[];
    let wb=dekodiere(wbE),rel=dekodiere(relE),ct=dekodiere(ctE);
    const vorhandene=[...wb.matchAll(/<sheet[^>]*name="([^"]+)"/g)].map(m=>norm(m[1].replace(/&amp;/g,'&')));
    let zaehler=0;
    for(const m of basisWb.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"[^>]*\/?>/g)){
      const name=m[1].replace(/&amp;/g,'&'),nName=norm(name);
      if(vorhandene.includes(nName))continue;
      if(nName.includes('fahigkeiten')||nName.includes('wohnen'))continue;
      const relM=basisRel.match(new RegExp('<Relationship[^>]*Id="'+m[2]+'"[^>]*\/?>'));
      const ziel=relM?(relM[0].match(/Target="([^"]+)"/)||[])[1]:'';
      const teil=ziel?('xl/'+ziel.replace(/^\//,'').replace(/^xl\//,'')):'';
      if(!teil||!basis[teil])continue;
      let blattXml=dec.decode(basis[teil]);
      blattXml=blattXml.replace(/<extLst>[\s\S]*?<\/extLst>/g,'');
      blattXml=blattXml.replace(/<c ([^>]*?)t="s"([^>]*)>\s*<v>(\d+)<\/v>\s*<\/c>/g,(_a,vor,nach,idx)=>{
        const text=basisShared[Number(idx)]??'';
        const attrs=(vor+' '+nach).replace(/\ss="\d+"/g,'').replace(/\s+/g,' ').trim();
        return '<c '+(attrs?attrs+' ':'')+'t="inlineStr"><is><t xml:space="preserve">'+xmlText(text)+'</t></is></c>';
      });
      blattXml=blattXml.replace(/\ss="\d+"/g,'').replace(/\sstyle="\d+"/g,'');
      zaehler+=1;
      const neuerPfad='xl/worksheets/basisUebernahmeV255_'+zaehler+'.xml';
      const rid='rIdBasisV255_'+zaehler;
      const sheetIds=[...wb.matchAll(/sheetId="(\d+)"/g)].map(x=>Number(x[1]));
      const neueId=(sheetIds.length?Math.max(...sheetIds):0)+1;
      wb=wb.replace('</sheets>',`<sheet name="${xmlText(name)}" sheetId="${neueId}" r:id="${rid}"/></sheets>`);
      rel=rel.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${neuerPfad.replace(/^xl\//,'')}"/></Relationships>`);
      ct=ct.replace('</Types>',`<Override PartName="/${neuerPfad}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
      entries.push({name:neuerPfad,data:enc.encode(blattXml)});
    }
    wbE.data=enc.encode(wb);relE.data=enc.encode(rel);ctE.data=enc.encode(ct);
  }catch(fehler){try{console.warn('Struktur-Angleich übersprungen:',fehler)}catch(_e){}}
  return entries;
}

/* Eine calcChain bindet Formelzellen über workbook/sheetId an ein Blatt. Sobald eine Mappe
   ergänzt oder ihre Blattreihenfolge kuratiert wurde, ist die Kette potenziell veraltet. Excel
   baut sie zuverlässig neu auf; deshalb entfernen wir Part + Paketverweise gemeinsam. */
function bereinigeCalcChainV170(entries){
  if(!Array.isArray(entries))return entries;
  const dec=new TextDecoder(),enc=new TextEncoder();
  for(let i=entries.length-1;i>=0;i--)if(entries[i]&&entries[i].name==='xl/calcChain.xml')entries.splice(i,1);
  entries.forEach(entry=>{
    if(!entry||!entry.data)return;
    let xml='';
    if(entry.name==='[Content_Types].xml'){
      try{xml=dec.decode(entry.data)}catch(_e){return}
      const neu=xml.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/g,'');
      if(neu!==xml)entry.data=enc.encode(neu);
    }else if(entry.name==='xl/_rels/workbook.xml.rels'){
      try{xml=dec.decode(entry.data)}catch(_e){return}
      const neu=xml.replace(/<Relationship\b(?=[^>]*\bTarget="(?:[^"]*\/)?calcChain\.xml")[^>]*\/>/g,'');
      if(neu!==xml)entry.data=enc.encode(neu);
    }
  });
  return entries;
}
/* Verbindliche Blattreihenfolge + vorsichtige Layout-Kuration fuer alle drei Arbeitsmappen.
   Die Vorlagen bleiben die Quelle fuer Breiten, Zahlen-/Datumsformate und Druckbereiche; hier
   werden nur die im Vertrag eindeutig festgelegten Reihenfolgen, Filter und Fixierungen erzwungen. */
function ordneUndKuriereArbeitsmappeV170(entries){
  try{
    if(!Array.isArray(entries)||!window.__tabellenvertraegeV170)return entries;
    const dec=new TextDecoder(),enc=new TextEncoder(),ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const finde=name=>entries.find(e=>e&&e.name===name);
    const wbE=finde('xl/workbook.xml'),relE=finde('xl/_rels/workbook.xml.rels');
    if(!wbE||!relE)return entries;
    const text=e=>dec.decode(e.data instanceof Uint8Array?e.data:new Uint8Array(e.data));
    const wbDoc=new DOMParser().parseFromString(text(wbE),'application/xml');
    if(wbDoc.querySelector('parsererror'))return entries;
    const sheets=[...wbDoc.getElementsByTagNameNS(ns,'sheet')];
    const names=sheets.map(s=>s.getAttribute('name')||'');
    const art=names.includes('Bürostammdaten')?'office':(names.some(n=>/^01 - Stammdaten$/.test(n))?'master':(names.includes('Adressverzeichnis')?'address':''));
    if(!art)return entries;
    bereinigeCalcChainV170(entries);
    const contract=window.__tabellenvertraegeV170.workbooks[art];
    const order=contract&&contract.order||{};
    const byName=new Map(sheets.map(s=>[s.getAttribute('name')||'',s]));
    const ordered=[];
    (order.prefix||[]).forEach(name=>{if(byName.has(name))ordered.push(byName.get(name))});
    if(order.dynamic)names.filter(name=>name.startsWith('Fahrtenbuch ')).forEach(name=>{if(byName.has(name)&&!ordered.includes(byName.get(name)))ordered.push(byName.get(name))});
    const suffixSet=new Set(order.suffix||[]);
    sheets.forEach(sheet=>{const name=sheet.getAttribute('name')||'';if(!ordered.includes(sheet)&&!suffixSet.has(name))ordered.push(sheet)});
    (order.suffix||[]).forEach(name=>{if(byName.has(name)&&!ordered.includes(byName.get(name)))ordered.push(byName.get(name))});
    const sheetsParent=sheets[0]&&sheets[0].parentNode;
    /* sheetId ist eine stabile Identität und KEINE Positionsnummer. Insbesondere calcChain.xml
       verweist darauf. Für eine neue Reihenfolge werden daher nur die Knoten verschoben. */
    if(sheetsParent)ordered.forEach(sheet=>sheetsParent.appendChild(sheet));
    const calcPr=wbDoc.getElementsByTagNameNS(ns,'calcPr')[0];
    if(calcPr){calcPr.setAttribute('fullCalcOnLoad','1');calcPr.setAttribute('forceFullCalc','1')}
    wbE.data=enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(wbDoc).replace(/^<\?xml[^>]*\?>/,''));

    const layout=contract&&contract.layout||{};
    if(!layout.freeze&&!layout.filters)return entries;
    const relDoc=new DOMParser().parseFromString(text(relE),'application/xml');
    const relById=new Map([...relDoc.getElementsByTagNameNS('*','Relationship')].map(r=>[r.getAttribute('Id'),r.getAttribute('Target')||'']));
    const filterSet=new Set(layout.filters||[]);
    const colNumber=letters=>String(letters||'').split('').reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0);
    const colLetters=number=>{let n=number,s='';while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26)}return s||'A'};
    for(const sheet of sheets){
      const name=sheet.getAttribute('name')||'';
      const freeze=Number((layout.freeze||{})[name]||0);
      if(!freeze&&!filterSet.has(name))continue;
      const rid=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
      const target=relById.get(rid)||'';
      const path=target?('xl/'+target.replace(/^\//,'').replace(/^xl\//,'')):'';
      const part=finde(path);if(!part)continue;
      const doc=new DOMParser().parseFromString(text(part),'application/xml');if(doc.querySelector('parsererror'))continue;
      if(freeze){
        const views=doc.getElementsByTagNameNS(ns,'sheetViews')[0];
        const view=views&&views.getElementsByTagNameNS(ns,'sheetView')[0];
        if(view){
          [...view.getElementsByTagNameNS(ns,'pane')].forEach(p=>p.remove());
          const pane=doc.createElementNS(ns,'pane');pane.setAttribute('ySplit',String(freeze));pane.setAttribute('topLeftCell','A'+(freeze+1));pane.setAttribute('activePane','bottomLeft');pane.setAttribute('state','frozen');
          view.insertBefore(pane,view.firstChild);
        }
      }
      if(filterSet.has(name)){
        const header=freeze||1;
        const rows=[...doc.getElementsByTagNameNS(ns,'row')];
        let maxRow=header,maxCol=1;
        rows.forEach(row=>{
          const rn=Number(row.getAttribute('r'))||0;if(rn>maxRow)maxRow=rn;
          if(rn===header)[...row.getElementsByTagNameNS(ns,'c')].forEach(c=>{const m=/^([A-Z]+)/.exec(c.getAttribute('r')||'');if(m)maxCol=Math.max(maxCol,colNumber(m[1]))});
        });
        if(maxRow>header){
          [...doc.getElementsByTagNameNS(ns,'autoFilter')].forEach(f=>f.remove());
          const filter=doc.createElementNS(ns,'autoFilter');filter.setAttribute('ref',`A${header}:${colLetters(maxCol)}${maxRow}`);
          const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];
          if(sheetData){
            /* OpenXML-Reihenfolge: autoFilter steht NACH sheetCalcPr/protection/scenarios,
               aber VOR sortState/mergeCells/conditionalFormatting/Druck- und Zeichnungsteilen. */
            const following=new Set(['sortState','dataConsolidate','customSheetViews','mergeCells','phoneticPr','conditionalFormatting','dataValidations','hyperlinks','printOptions','pageMargins','pageSetup','headerFooter','rowBreaks','colBreaks','customProperties','cellWatches','ignoredErrors','smartTags','drawing','legacyDrawing','picture','oleObjects','controls','webPublishItems','tableParts','extLst']);
            const root=sheetData.parentNode;
            const before=[...root.childNodes].find(node=>node.nodeType===1&&following.has(node.localName));
            root.insertBefore(filter,before||null);
          }
        }
      }
      part.data=enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/,''));
    }
  }catch(fehler){try{console.warn('Tabellenvertrag konnte nicht vollständig angewandt werden:',fehler)}catch(_e){}}
  return entries;
}
window.__ordneUndKuriereArbeitsmappeV170=ordneUndKuriereArbeitsmappeV170;
const zipKernV255=window.phase4ZipStore;
if(typeof zipKernV255==='function'){
  window.phase4ZipStore=function(entries){
    try{
      if(Array.isArray(entries)&&entries.some(e=>e&&e.name==='xl/workbook.xml')){
        /* Befund 25.08.2026 (erster echter Online-Gesamtexport): Dieser Zweig hielt JEDE roh
           gepackte Mappe fuer die Stammdaten-Mappe und haengte ihr die zwoelf Fall-Blaetter an -
           die Betreuungsorganisation trug ploetzlich "01 - Stammdaten" bis "12 - Wohnen", das
           Adressverzeichnis ebenso (seit v255 unbemerkt, weil die Blaetter leer und ganz hinten
           sind). Erkenner: nur eine Mappe, deren Blattverzeichnis die nummerierten
           Stammdaten-Blaetter traegt, bekommt Zusatzblaetter. Alt verseuchte Bestandsdateien
           passieren weiter (sie TRAGEN die Blaetter ja) - neu verseucht wird nichts mehr. */
        const wbEintragV255=entries.find(e=>e&&e.name==='xl/workbook.xml');
        let wbTextV255='';
        try{wbTextV255=new TextDecoder().decode(wbEintragV255.data)}catch(_e){}
        if(/name="0[12] - /.test(wbTextV255)){
          const blanko=entries.__blankoV255===true;
          if(!blanko)entries=ergaenzeFehlendeBlaetterV255(entries);
          entries=injiziereZusatzblaetterV255(entries,blanko);
        }
      }
      else if(Array.isArray(entries)&&window.__masterRohV255&&parsedMasterArchive?.archive){
        entries.forEach(e=>{
          if(e&&/ Stammdaten\.xlsx$/.test(String(e.name||''))&&e.data&&e.data.buffer===parsedMasterArchive.archive.buffer){
            const roh=window.__masterRohV255.map(x=>({name:x.name,data:x.data}));
            e.data=zipKernV255(injiziereZusatzblaetterV255(ergaenzeFehlendeBlaetterV255(roh),false));
          }
        });
      }
    }catch(fehler){try{console.warn('Zusatzblatt-Einbau übersprungen:',fehler)}catch(_e){}}
    try{entries=ordneUndKuriereArbeitsmappeV170(entries)}catch(_e){}
    return zipKernV255(entries);
  };
  try{phase4ZipStore=window.phase4ZipStore}catch(_e){}
}
/* Blanko-Vorlage: die kuratierte Stammdaten-Vorlage läuft durch boSanitizeXlsxEntries →
   phase4ZipStore. Die Markierung sorgt dafür, dass dort NICHTS mit Falldaten befüllt wird. */
const sanKernV255=window.boSanitizeXlsxEntries;
if(typeof sanKernV255==='function'){
  window.boSanitizeXlsxEntries=function(){
    const out=sanKernV255.apply(this,arguments);
    try{Object.defineProperty(out,'__blankoV255',{value:true})}catch(_e){}
    return out;
  };
  try{boSanitizeXlsxEntries=window.boSanitizeXlsxEntries}catch(_e){}
}
/* Gürtel+Hosenträger: Egal welchen internen Weg die Vorlagen-Erzeugung nimmt (oder ob sie
   auf die Roh-Basis zurückfällt) — enthält die Arbeitsmappe keine Fähigkeiten-/Wohnen-
   Blätter, werden sie als Leerstruktur nachinjiziert. */
const vorlagenKernV255=window.__curatedTemplateBytesAsync;
if(typeof vorlagenKernV255==='function'){
  window.__curatedTemplateBytesAsync=async function(kind){
    let bytes=await vorlagenKernV255.apply(this,arguments);
    try{
      if(kind==='stammdaten'&&bytes&&bytes.length){
        const archive=XLSX.open(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
        const wbB=await archive.read('xl/workbook.xml');
        const wb=wbB?new TextDecoder().decode(wbB):'';
        const hat=muster=>[...wb.matchAll(/<sheet[^>]*name="([^"]+)"/g)].some(m=>norm(m[1].replace(/&amp;/g,'&')).includes(muster));
        if(!hat('fahigkeiten')||!hat('wohnen')){
          const entries=[];
          for(const name of Object.keys(archive.entries)){const data=await archive.read(name);if(data)entries.push({name,data});}
          bytes=zipKernV255(injiziereZusatzblaetterV255(entries,true));
        }
      }
    }catch(fehler){try{console.warn('Blanko-Zusatzblätter konnten nicht nachträglich ergänzt werden:',fehler)}catch(_e){}}
    return bytes;
  };
}
async function masterCacheV255(){
  window.__masterRohV255=null;
  try{
    if(!parsedMasterArchive?.archive)return;
    const roh=[];
    for(const name of Object.keys(parsedMasterArchive.archive.entries)){
      const data=await parsedMasterArchive.archive.read(name);
      if(data)roh.push({name,data});
    }
    window.__masterRohV255=roh;
  }catch(_e){}
}
async function leseZusatzblaetterV255(){
  try{
    if(!parsedMasterArchive)return;
    const blattF=(parsedMasterArchive.sheets||[]).find(x=>norm(x.name).includes('fahigkeiten'));
    const blattW=(parsedMasterArchive.sheets||[]).find(x=>norm(x.name).includes('wohnen')&&!norm(x.name).includes('fahigkeiten'));
    const fRows=blattF?await XLSX.sheet(parsedMasterArchive,blattF):[];
    if(fRows.length)parseFaehigkeitenRowsV255(fRows);
    const wRows=blattW?await XLSX.sheet(parsedMasterArchive,blattW):[];
    if(wRows.length)parseWohnenRowsV255(wRows);
    if(fRows.length||wRows.length){try{saveState()}catch(_e){}try{window.__syncInitialPlanningProfileV255?.({save:false})}catch(_e){}}
  }catch(fehler){try{console.warn('Zusatzblätter konnten nicht gelesen werden:',fehler)}catch(_e){}}
}
const importKernV255=window.importMaster;
if(typeof importKernV255==='function'){
  window.importMaster=async function(){
    const ergebnis=await importKernV255.apply(this,arguments);
    try{await masterCacheV255();await leseZusatzblaetterV255()}catch(_e){}
    return ergebnis;
  };
  try{importMaster=window.importMaster}catch(_e){}
}
window.__masterZusatzV255Api={ergaenzeFehlendeBlaetterV255,ergaenzeVerguetungsSpaltenV255,faehigkeitenRowsV255,wohnenRowsV255,parseFaehigkeitenRowsV255,parseWohnenRowsV255,injiziereZusatzblaetterV255,sheetXmlV255,fuelleFaehigkeitenXmlV255,fuelleWohnenXmlV255,ersetzeZelleV255,sharedStringsV255,findeBlattV255,bereinigeCalcChainV170};
})();
