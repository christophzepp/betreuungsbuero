
(function(){
'use strict';
/* Fristen-/Wiedervorlage-Management (Nutzerwunsch, große Überarbeitung).
   - Eigener editierbarer Speicher pro Fall: state.caseData.fristen[] (synct online über den
     Stammdaten-Blob, lokal über den State). Jede Frist: Titel, Kategorie, Formularname,
     Institution (Gegenüber), Bescheiddatum, Fällig am, Intervall (Wiederholung),
     Routing (Kalender/Aufgabe/beides/nur Liste), Wiedervorlage-Vorlauf, Priorität, Status, Notiz.
   - Fristen werden automatisch ROT in Kalender + Aufgabenliste eingetragen (Farbe 'red' ->
     roter Punkt im Kalender-Widget). Routing steuert Ziel; Wiedervorlage = Aufgabe X Tage vor Ablauf.
   - Fallwechsler: aktueller Fall (bearbeitbar) / alle Fälle bzw. ein einzelner Fall (gesetzliche
     Fristen aus der Betreuungsübersicht, schreibgeschützt, mit „Übernehmen").
   - Automatisch aus dem Betreuungsbeginn abgeleitete gesetzliche Fristen + aus dem Posteingang
     erkannte Widerspruchs-/Antragsfristen können übernommen werden (window.__frImportFrist).
   - KI-Button: Datei-Upload -> OCR -> KI erkennt Fristen und legt sie an.
   - Backup als eigene Arbeitsmappe „Fristen" in der Büroorganisations-Excel. */
function esc2(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s)}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
function today0(){const d=new Date();d.setHours(0,0,0,0);return d}
function daysUntil(d){return d?Math.round((d-today0())/86400000):null}
function parseIso(v){if(!v)return null;const s=String(v).trim();let m=/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T|\s)/.exec(s),y,mo,day;if(m){y=+m[1];mo=+m[2];day=+m[3];}else{m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);if(!m)return null;y=+m[3];mo=+m[2];day=+m[1];}const d=new Date(y,mo-1,day);return d.getFullYear()===y&&d.getMonth()===mo-1&&d.getDate()===day?d:null;}
function isoOf(d){return d?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`:''}
function toIso(v){const d=parseIso(v);return d?isoOf(d):''}
function fmtDE(d){d=d instanceof Date?d:parseIso(d);return d?d.toLocaleDateString('de-DE'):''}
// Kalendermonate nach § 188 Abs. 2/3 BGB: Monatsende begrenzen, nicht in den Folgemonat rollen.
function plusMonths(iso,n){const b=parseIso(iso);if(!b)return null;const day=b.getDate();b.setDate(1);b.setMonth(b.getMonth()+n);b.setDate(Math.min(day,new Date(b.getFullYear(),b.getMonth()+1,0).getDate()));return b;}
function annualDue(iso){const b=parseIso(iso);if(!b)return null;let years=Math.max(1,today0().getFullYear()-b.getFullYear()),d=plusMonths(iso,years*12);if(daysUntil(d)<-60)d=plusMonths(iso,(years+1)*12);return d;}
function plusDays(iso,n){const b=parseIso(iso);if(!b)return null;b.setDate(b.getDate()+n);return b}
function plusYears(iso,n){return plusMonths(iso,n*12)}
// Nach Ablauf des ersten Dreimonatszeitraums; jeder Termin bleibt am Ursprungsdatum verankert.
function quarterlyDue(iso){const b=parseIso(iso);if(!b)return null;const t=today0(),months=(t.getFullYear()-b.getFullYear())*12+t.getMonth()-b.getMonth();let n=Math.max(1,Math.floor(months/3)-1),d;do{d=plusDays(isoOf(plusMonths(iso,n++*3)),1);}while(daysUntil(d)<-30);return d;}
function halfYearStart(){const d=today0();return d.getMonth()<6?`${d.getFullYear()}-01-01`:`${d.getFullYear()}-07-01`}
function newId(){return 'fr'+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function frOnline(){return window.__appMode==='online'}
function frCaseLabel(){try{return (window.caseLabelOf&&typeof state!=='undefined'&&state)?window.caseLabelOf(state):(typeof fullName==='function'?fullName():'')}catch(_e){return ''}}
function frActiveName(){try{return (typeof fullName==='function'?fullName():'')||''}catch(_e){return ''}}

const FR_CATS=[
  ['widerspruch','Widerspruch / Rechtsmittel'],
  ['antrag','Antrag / Klage'],
  ['anfangsbericht','Anfangs-/Erstbericht'],
  ['vermoegensverzeichnis','Vermögensverzeichnis'],
  ['jahresbericht','Jahresbericht'],
  ['rechnungslegung','Rechnungslegung'],
  ['verguetung','Vergütung / Abrechnung'],
  ['ueberpruefung','Überprüfung / Verlängerung'],
  ['genehmigung','Betreuungsgerichtliche Genehmigung'],
  ['behoerde','Behörde / Sozialleistung'],
  ['gesundheit','Gesundheit / Reha / Pflege'],
  ['steuer','Steuer / Finanzamt'],
  ['wiedervorlage','Wiedervorlage / interne Prüfung'],
  ['sonstige','Sonstige Frist']
];
const FR_INTERVALS=[['','einmalig'],['weekly','wöchentlich'],['biweekly','14-tägig'],['monthly','monatlich'],['quarterly','vierteljährlich'],['halfyear','halbjährlich'],['yearly','jährlich']];
const FR_ROUTING=[['both','Kalender + Aufgabe'],['calendar','nur Kalender'],['todo','nur Aufgabe'],['none','nur Fristenliste']];
try{window.__frIntervals=FR_INTERVALS;window.__frRouting=FR_ROUTING;window.__frCats=FR_CATS;}catch(_e){}
function catLabel(c){const f=FR_CATS.find(x=>x[0]===c);return f?f[1]:(c||'Sonstige Frist')}
function intervalLabel(v){const f=FR_INTERVALS.find(x=>x[0]===(v||''));return f?f[1]:'einmalig'}

function frData(){try{if(typeof state!=='undefined'&&state&&state.caseData){if(!Array.isArray(state.caseData.fristen))state.caseData.fristen=[];return state.caseData.fristen;}}catch(_e){}return [];}
function frSave(){try{if(typeof saveState==='function')saveState()}catch(_e){}}
function refreshInd(){try{window.__refreshCalendarTodoIndicators&&window.__refreshCalendarTodoIndicators()}catch(_e){}}
function urgency(due){const dt=due instanceof Date?due:parseIso(due);const n=daysUntil(dt);if(n==null)return {k:'later',n:null,badge:'ohne Datum'};if(n<0)return {k:'over',n,badge:`überfällig seit ${-n} Tg.`};if(n<=30)return {k:'soon',n,badge:n===0?'heute fällig':`in ${n} Tg.`};if(n<=90)return {k:'up',n,badge:`in ${n} Tg.`};return {k:'later',n,badge:`in ${n} Tg.`}}
function frUrg(fr){if(fr.status==='erledigt')return {k:'done',badge:'erledigt'};return urgency(fr.dueDate);}

// ---- Wiederkehrende gesetzliche Fristen aus der Betreuungsübersicht (schreibgeschützt) ----
function caseName(it){return [it.firstName,it.lastName].filter(Boolean).join(' ')||it.label||'Unbenannter Fall'}
function caseLabel(it){const n=caseName(it);return it.fileNumber?`${n} (${it.fileNumber})`:n}
async function fristCases(strict=false){
  const ps=halfYearStart();
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    try{return (typeof window.__buLocalItems==='function'?window.__buLocalItems(ps,'active'):[])||[]}catch(_e){if(strict)throw _e;return []}
  }
  try{const r=await fetch('/api/betreuungsuebersicht?periodStart='+encodeURIComponent(ps)+'&scope=active',{credentials:'same-origin'});if(!r.ok)throw new Error('Fristenvorschläge konnten nicht geladen werden ('+r.status+'). Bitte erneut aktualisieren.');const d=await r.json();return d.items||[]}catch(_e){if(strict)throw _e;return []}
}
// ======================================================================================
// EINZIGE QUELLE DER WAHRHEIT für gesetzlich abgeleitete Fristen (ein Kern, zwei Kanäle).
// Kanal 1 = buildDeadlines() → „Gesetzlich abgeleitete Fristen"-Panel.  Kanal 2 = window.__remDeadlinesFor /
// window.__startDeadlinesFor → proaktiver Push (Fall-Anlage, Posteingang, Fallintake).
// Eingabe: {startDate,nextAccountingDue,preliminaryOrderDate,reviewDate} (Datumsstrings, ISO ODER TT.MM.JJJJ).
// Ausgabe: [{cat,label,dueIso,remindDays,note,interval}] – bereits zeitfenster-gefiltert.
function __caseDeadlines(src){
  src=src||{};
  const start=src.startDate||'',out=[];
  const add=(cat,label,d,rem,note,interval,rule=cat,anchor=start)=>{if(d)out.push({cat,label,dueIso:isoOf(d),remindDays:rem,note,interval:interval||'',derivedKey:rule+':'+toIso(anchor),derivedDueDate:isoOf(d)});};
  // Rechtsstand geprüft am 16.09.2026; Quellen und Grenzen: docs/analysen/gesetzliche-fristen.md.
  if(start){const d=plusMonths(start,3),du=daysUntil(d);if(du!=null&&du>=-180&&du<=180){
    add('anfangsbericht','Anfangsbericht einreichen (§ 1863 BGB)',d,30,'Soll innerhalb von drei Monaten nach Bestellung übersandt werden (§ 1863 Abs. 1 BGB). Ausnahme: ehrenamtliche Betreuung mit familiärer Beziehung oder persönlicher Bindung (§ 1863 Abs. 2). Betreuungsbeginn als Bestellungsdatum und gerichtliche Vorgaben prüfen.');
    add('vermoegensverzeichnis','Vermögensverzeichnis einreichen (§ 1835 BGB)',d,30,'Bei Vermögensverwaltung im Aufgabenkreis: Vermögensstand zum Zeitpunkt der Bestellung erfassen (§ 1835 BGB) und dem Anfangsbericht beifügen, dessen Sollfrist drei Monate beträgt (§ 1863 Abs. 1 BGB). Ohne Anfangsberichtspflicht gilt keine eigenständige gesetzliche Dreimonatsfrist; gerichtliche Vorgaben prüfen.');
  }}
  if(start)add('jahresbericht','Jahresbericht – jährlichen Termin prüfen (§ 1863 BGB)',annualDue(start),30,'Mindestens einmal jährlich berichten (§ 1863 Abs. 3 BGB). Plantermin ab Betreuungsbeginn; Berichtszeitraum und gerichtlichen Abgabetermin prüfen.','yearly');
  if(src.nextAccountingDue)add('rechnungslegung','Rechnungslegung fällig (§ 1865 BGB)',parseIso(src.nextAccountingDue),30,'Erfasster Abgabetermin. Bei Vermögensverwaltung ist jährlich Rechnung zu legen; das Gericht bestimmt das Rechnungsjahr (§ 1865 Abs. 1/2 BGB). Befreiungen und gerichtliche Vorgaben prüfen.','yearly','rechnungslegung',src.nextAccountingDue);
  else if(start)add('rechnungslegung','Rechnungslegung – jährlichen Termin prüfen (§ 1865 BGB)',annualDue(start),30,'Plantermin ab Betreuungsbeginn. Bei Vermögensverwaltung ist jährlich Rechnung zu legen; das Gericht bestimmt das Rechnungsjahr (§ 1865 Abs. 1/2 BGB). Gerichtlichen Abgabetermin und etwaige Befreiungen prüfen.','yearly');
  if(start){const d=quarterlyDue(start),du=daysUntil(d);if(d&&du>=-30&&du<=120)add('verguetung','Vergütungsabrechnung möglich (§ 14 VBVG)',d,0,'Vergütung kann nach Ablauf von jeweils drei Monaten geltend gemacht werden (§ 14 VBVG). Abrechnungsbeginn, kein letzter Antragstag. Ansprüche erlöschen grundsätzlich 15 Monate nach Entstehung (§ 15 Abs. 3 VBVG); dies wird hier nicht als eigene Ausschlussfrist berechnet.','quarterly');}
  if(src.preliminaryOrderDate){const d=plusMonths(src.preliminaryOrderDate,6),du=daysUntil(d);if(d&&du>=-60&&du<=120)add('ueberpruefung','Ablauf der einstweiligen Betreuung (§ 302 FamFG)',d,30,'Ohne früheren gerichtlichen Endtermin tritt die einstweilige Anordnung nach sechs Monaten außer Kraft. Weitere einstweilige Anordnungen können die Gesamtdauer auf bis zu ein Jahr verlängern (§ 302 FamFG). Wirksamkeitsdatum und Beschluss prüfen.','','einstweilige-betreuung',src.preliminaryOrderDate);}
  if(src.reviewDate){const d=parseIso(src.reviewDate),du=daysUntil(d);if(d&&du>=-60&&du<=365)add('ueberpruefung','Überprüfung/Verlängerung der Betreuung (§ 295 FamFG)',d,30,'Erfasster gerichtlicher Überprüfungstermin (§ 295 FamFG); Entscheidung über die Verlängerung durch das Gericht.','','betreuungspruefung',src.reviewDate);}
  else if(start){const d=plusYears(start,7),du=daysUntil(d);if(d&&du>=-60&&du<=365)add('ueberpruefung','Überprüfungstermin der Betreuung prüfen (§ 295 FamFG)',d,30,'Orientierung an der allgemeinen Höchstfrist von sieben Jahren ab Anordnung (§ 295 Abs. 2 FamFG). Bei Anordnung gegen den erklärten Willen ist die erstmalige Verlängerung spätestens nach zwei Jahren zu entscheiden. Ein früherer Beschlusstermin ist maßgeblich; Betreuungsbeginn und Anordnungsdatum können abweichen.','','betreuungspruefung',start);}
  return out;
}
window.__caseDeadlines=__caseDeadlines;
// Fall-ID hat Vorrang: namensgleiche Personen dürfen sich keine Vorschläge ausblenden.
function frDerivedIsActive(it){
  const active=String(frMobileCaseId()||'');
  if(it.caseId)return String(it.caseId)===active;
  const name=frActiveName().trim().toLocaleLowerCase('de');
  return !!name&&caseName(it).trim().toLocaleLowerCase('de')===name;
}
function frDerivedCaseData(it){
  if(frDerivedIsActive(it))return (typeof state!=='undefined'&&state.caseData)||{};
  if(frOnline())return window.__onlineCaseCache?.get(it.caseId)?.data?.stammdaten||{};
  return (window.caseRegistry||[]).find(c=>String(c.id)===String(it.caseId))?.state?.caseData||{};
}
function frDerivedMatches(d,fr){
  if(!fr||fr.source==='schuldenregulierung')return false;
  const due=d.dueIso||isoOf(d.due),once=!d.interval;
  if(fr.derivedKey){
    if(fr.derivedKey!==d.derivedKey)return false;
    return once||toIso(fr.derivedDueDate||fr.dueDate)===due||(fr.status!=='erledigt'&&fr.interval===d.interval);
  }
  if(fr.category!==d.cat)return false;
  // Bestand ohne Herkunftsschlüssel: nur passende Titel oder nachweislich übernommene Fristen.
  const title=String(fr.title||'').trim(),label=String(d.label||'').trim();
  const known={anfangsbericht:/^Anfangsbericht einreichen(?: \(|$)/i,vermoegensverzeichnis:/^Vermögensverzeichnis einreichen(?: \(|$)/i,jahresbericht:/^Jahresbericht (?:fällig|– jährlichen Termin prüfen)/i,rechnungslegung:/^Rechnungslegung (?:fällig|– jährlichen Termin prüfen)/i,verguetung:/^Vergütungsabrechnung (?:fällig|möglich)/i};
  const reviewTitle=d.cat==='ueberpruefung'&&String(d.derivedKey||'').startsWith('betreuungspruefung:')&&/^Überprüfung(?:\/Verlängerung| der Betreuung|stermin der Betreuung)/i.test(title);
  const sameTitle=title===label||!!known[d.cat]?.test(title)||reviewTitle;
  if(!sameTitle&&!(fr.source==='derived'&&d.cat!=='ueberpruefung'))return false;
  if(toIso(fr.dueDate)===due)return true;
  // Ältere Vergütungsvorschläge bezeichneten den letzten Periodentag als Fälligkeit.
  if(d.cat==='verguetung'&&toIso(fr.dueDate)===isoOf(plusDays(due,-1)))return true;
  if(!once)return fr.status!=='erledigt'&&fr.interval===d.interval;
  if(['anfangsbericht','vermoegensverzeichnis'].includes(d.cat)){
    const start=String(d.derivedKey||'').split(':').slice(1).join(':');
    const legacy=isoOf(plusDays(start,d.cat==='anfangsbericht'?28:42));
    return toIso(fr.dueDate)===legacy||(fr.source==='derived'&&toIso(fr.dueDate)>=toIso(start)&&toIso(fr.dueDate)<=isoOf(plusMonths(start,12)));
  }
  return false;
}
function buildDeadlines(items){
  const out=[];
  (items||[]).forEach(it=>{
    const cd=frDerivedCaseData(it),src={...it,...(cd.care||{})},stored=Array.isArray(cd.fristen)?cd.fristen:[];
    __caseDeadlines(src).forEach(d=>{
      if(stored.some(fr=>frDerivedMatches(d,fr)))return;
      const due=parseIso(d.dueIso);if(due)out.push({...d,it,due});
    });
  });
  return out.sort((a,b)=>a.due-b.due);
}

// ---- Kalender-/Aufgaben-Anbindung (rot markiert) ----
function frTitle(fr){return fr.title||catLabel(fr.category)||'Frist'}
function frDesc(fr){const p=[];if(fr.formName)p.push('Formular/Verfahren: '+fr.formName);if(fr.institution)p.push('Institution/Gegenüber: '+fr.institution);p.push('Kategorie: '+catLabel(fr.category));if(fr.interval)p.push('Wiederholung: '+intervalLabel(fr.interval));if(fr.note)p.push(fr.note);return p.join('\n');}
function frTodoDueIso(fr){const base=parseIso(fr.dueDate);if(!base)return '';const n=Number(fr.remindDays)||0;if(n>0){const d=new Date(base);d.setDate(d.getDate()-n);return isoOf(d);}return isoOf(base);}
function frTarget(kind){
  try{
    const fn=kind==='task'?window.__defaultFristTaskList:window.__defaultFristCalendar;
    const v=(typeof fn==='function')?fn():null;
    return v&&v.calendarRef?{connectionId:v.connectionId||'',calendarRef:v.calendarRef||''}:null;
  }catch(_e){return null}
}
function frWithTarget(payload,kind){const t=frTarget(kind);return t?Object.assign(payload,t):payload;}
function frCalPayload(fr){const date=toIso(fr.dueDate);return frWithTarget({title:'Frist: '+frTitle(fr),description:frDesc(fr),location:'',onlineUrl:'',color:'red',startAt:date+'T09:00',endAt:date+'T09:30',allDay:false,recurrenceRule:'',caseId:window.__activeServerCaseId||'',caseLabel:frCaseLabel(),isFrist:true},'event');}
function frTodoPayload(fr){const wv=(Number(fr.remindDays)||0)>0;const u=frUrg(fr),kind=wv?'followup':'deadline',sourceId=String(fr.id||[frTitle(fr),fr.dueDate].filter(Boolean).join('@')||'frist');return frWithTarget({title:(wv?'Erinnerung vor Fristablauf: ':'Frist: ')+frTitle(fr),description:frDesc(fr)+(wv?`\n(Erinnerung vor Fristablauf: ${fr.remindDays} Tage vor dem ${fmtDE(fr.dueDate)})`:''),dueAt:frTodoDueIso(fr),startAt:'',priority:fr.priority||((u.k==='over'||u.k==='soon')?'high':'normal'),recurrenceRule:'',caseId:window.__activeServerCaseId||'',caseLabel:frCaseLabel(),itemType:kind,followupKind:kind,linkedActionKind:kind,...(wv?{source:'Fristenverwaltung',sourceType:'frist',sourceId,sourceModule:'deadlines',sourceRef:'frist:'+sourceId}:{})},'task');}
async function frPushCal(fr){
  const payload=frCalPayload(fr);
  if(!frOnline()){
    const key=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1';
    let list=[];try{list=JSON.parse(localStorage.getItem(key)||'[]')||[]}catch(_e){list=[]}
    const id=newId();list.push({id,...payload,source:'local',externalUid:''});
    localStorage.setItem(key,JSON.stringify(list));
    try{window.__calendarTodoLocalSaved&&window.__calendarTodoLocalSaved()}catch(_e){}
    return id;
  }
  const res=await fetch('/api/calendar/events',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!res.ok)throw new Error('Kalendereintrag fehlgeschlagen');
  const d=await res.json().catch(()=>({}));return (d.event&&d.event.id)||'';
}
async function frDelCal(id){
  if(!id)return;
  if(!frOnline()){
    const key=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1';
    let list=[];try{list=JSON.parse(localStorage.getItem(key)||'[]')||[]}catch(_e){list=[]}
    localStorage.setItem(key,JSON.stringify(list.filter(x=>x.id!==id)));
    try{window.__calendarTodoLocalSaved&&window.__calendarTodoLocalSaved()}catch(_e){}
    return;
  }
  try{await fetch('/api/calendar/events/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'})}catch(_e){}
}
async function frPushTodo(fr){
  const payload=frTodoPayload(fr);
  if(!frOnline()){
    const key=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';
    let list=[];try{list=JSON.parse(localStorage.getItem(key)||'[]')||[]}catch(_e){list=[]}
    const id=newId();list.push({id,...payload,done:false,source:'local',externalUid:''});
    localStorage.setItem(key,JSON.stringify(list));
    try{window.__calendarTodoLocalSaved&&window.__calendarTodoLocalSaved()}catch(_e){}
    return id;
  }
  const res=await fetch('/api/todos',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!res.ok)throw new Error('Aufgabe fehlgeschlagen');
  const d=await res.json().catch(()=>({}));return (d.todo&&d.todo.id)||'';
}
async function frDelTodo(id){
  if(!id)return;
  if(!frOnline()){
    const key=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';
    let list=[];try{list=JSON.parse(localStorage.getItem(key)||'[]')||[]}catch(_e){list=[]}
    localStorage.setItem(key,JSON.stringify(list.filter(x=>x.id!==id)));
    try{window.__calendarTodoLocalSaved&&window.__calendarTodoLocalSaved()}catch(_e){}
    return;
  }
  try{await fetch('/api/todos/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'})}catch(_e){}
}
// Kalender/Aufgabe je Frist neu abgleichen (abreißen + gemäß Routing/Status neu anlegen).
async function frReconcile(fr,opts){
  opts=opts||{};
  try{if(fr.calEventId){await frDelCal(fr.calEventId);fr.calEventId='';}}catch(_e){}
  try{if(fr.todoId){await frDelTodo(fr.todoId);fr.todoId='';}}catch(_e){}
  if(!opts.remove&&fr.status!=='erledigt'&&toIso(fr.dueDate)){
    const r=fr.routing||'both';
    if(r==='both'||r==='calendar'){try{fr.calEventId=await frPushCal(fr)||''}catch(_e){console.error(_e);}}
    if(r==='both'||r==='todo'){try{fr.todoId=await frPushTodo(fr)||''}catch(_e){console.error(_e);}}
  }
  frSave();refreshInd();
}

// ---------- Zustand des Menüs ----------
let frHorizon=180, frItems=[], frScope='self', frEditing=null;
/* D74: Textfilter der Fristenliste. Leer = alles. Wird vom Dashboard-Panel
   „Vergütungsanträge" vorbelegt, weil es dafür kein eigenes Modul gibt. */
let frSuche='';
function frPasstSuche(fr,fallName){
  if(!frSuche)return true;
  const q=frSuche.toLowerCase();
  const f=fr||{};
  return [f.title,f.category,f.formName,f.institution,f.note,fallName].some(function(v){
    return String(v||'').toLowerCase().indexOf(q)>=0;
  });
}
// Fallübergreifendes Bearbeiten aus dem „Alle Fälle"-Überblick: wenn gesetzt, bezieht sich der
// gerade offene Editor NICHT auf den aktiven Fall, sondern auf diesen (anderen) Fall. Das Speichern/
// Löschen läuft dann über frWithCase() garantiert in genau diesen Fall (siehe unten).
let frEditCaseId=null;
let frCasesLoaded=false;
let frRetainedDeadlines=[];
async function frLoadRetainedDeadlines(){
  if(!frOnline()){frRetainedDeadlines=[];return}
  const response=await fetch('/api/todos',{credentials:'same-origin'});
  if(!response.ok)throw new Error('Fristen ohne Fallzuordnung konnten nicht geladen werden.');
  const data=await response.json();
  frRetainedDeadlines=(data.todos||[]).filter(item=>item.sourceType==='retained-deadline'&&item.sourceModule==='case-deletion').map(item=>{
    let original={};try{original=JSON.parse(item.sourceRef||'{}').deadline||{}}catch(_e){}
    let interval='';try{const r=JSON.parse(item.recurrenceRule||'{}');interval=r.freq==='monthly'?({1:'monthly',3:'quarterly',6:'halfyear'}[r.interval||1]||''):r.freq==='weekly'?(r.interval===2?'biweekly':'weekly'):r.freq==='yearly'?'yearly':''}catch(_e){}
    return {caseId:'',caseLabel:'Ohne Fallzuordnung',fr:{...original,id:item.id,title:item.title,dueDate:String(item.dueAt||'').slice(0,10),status:item.done?'erledigt':'offen',priority:item.priority||'normal',note:item.description||'',interval,source:'manual',sourceType:'retained-deadline',routing:'none',calEventId:'',todoId:'',linkSyncError:'',pendingCompletion:false}};
  });
}
async function frOpenRetainedDeadline(id){await window.openTodoFullView();await window.__todoShowEditForm(id);}


// ----- Büroweite Aggregation: eigene (manuell/erkannt angelegte) Fristen ALLER Fälle -----
// Der aktive Fall kommt aus dem Live-state (aktuellster Stand), alle anderen aus dem beim Login
// vorgeladenen Fall-Cache (window.__onlineCaseCache -> data.stammdaten.fristen). Liefert Objekte
// {caseId, caseLabel, fr}. Lokal-/Einzelmodus: nur der aktuelle Fall.
function frAllOwnFristen(){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  const out=[];
  const cache=window.__onlineCaseCache;
  if(window.__appMode==='online'&&cache&&cache.size){
    cache.forEach((entry,id)=>{
      const label=(entry&&entry.label)||'(ohne Bezeichnung)';
      const list=(id===activeId)
        ?((state.caseData&&Array.isArray(state.caseData.fristen))?state.caseData.fristen:[])
        :((entry&&entry.data&&entry.data.stammdaten&&Array.isArray(entry.data.stammdaten.fristen))?entry.data.stammdaten.fristen:[]);
      list.forEach(fr=>{if(fr)out.push({caseId:id,caseLabel:label,fr});});
    });
  }else{
    (frData()||[]).forEach(fr=>{if(fr)out.push({caseId:activeId,caseLabel:frCaseLabel()||'Aktueller Fall',fr});});
  }
  if(frOnline())out.push(...frRetainedDeadlines);
  return out;
}
// Für die Büroorganisations-Excel (Blatt „Fristen"): eigene Fristen ALLER Fälle als {caseLabel,fr}.
window.__frAllOwnFristen=function(){try{return frAllOwnFristen().map(x=>({caseLabel:x.caseLabel,fr:x.fr}));}catch(_e){return [];}};
// Führt eine Mutation (Anlegen/Ändern/Löschen einer Frist) garantiert im Kontext des Zielfalls aus:
// Zielfall laden -> mutieren+reconcilen -> SOFORT flushen (nicht auf den 600ms-Debounce warten) ->
// Cache konsistent halten -> zurück zum Ursprungsfall. Für den aktiven Fall (oder lokal) ohne Umweg.
window.__frWithCase=frWithCase;   /* D15: Frist-Uebernahme aus der Dokumente-KI-Analyse */
async function frWithCase(caseId, mutate){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  if(!caseId||caseId===activeId||window.__appMode!=='online'||!(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function')){
    await mutate();frSave();return;
  }
  await window.__onlineCaseSync.open(caseId);await new Promise(r=>setTimeout(r,160));
  try{
    await mutate();frSave();
    if(window.__onlineRealtime&&typeof window.__onlineRealtime.flush==='function')await window.__onlineRealtime.flush();
    // Generischer Cache-Sync (2026-07-20): den GESAMTEN Stammdaten-Blob des Zielfalls im
    // __onlineCaseCache nachziehen – nicht nur fristen. Sonst zeigt ein Wiederöffnen des Fremdfalls
    // (lädt aus dem Cache) für JEDES andere Modul (Schulden, Vermögen, Gesundheit, …) veraltete Daten,
    // obwohl der Server bereits korrekt ist. Spiegelt combinedStammdatenView()/flushStammdatenSync:
    // alle Top-Level-Sektionen außer STAMMDATEN_EXCLUDE, plus exportHistory/archives.
    try{
      const tc=window.__onlineCaseCache&&window.__onlineCaseCache.get(caseId);
      if(tc&&tc.data&&tc.data.stammdaten){
        const blob=tc.data.stammdaten,cd=state.caseData||{},EXCL=['documentationEntries','derived','contacts'];
        for(const k of Object.keys(cd)){if(EXCL.indexOf(k)>=0)continue;blob[k]=JSON.parse(JSON.stringify(cd[k]==null?null:cd[k]));}
        if(state.ui&&Array.isArray(state.ui.exportHistory))blob.exportHistory=JSON.parse(JSON.stringify(state.ui.exportHistory));
        if(Array.isArray(state.archives))blob.archives=JSON.parse(JSON.stringify(state.archives));
        /* V1.59.0: sonst zeigt das Wiederoeffnen eines fallübergreifend beschriebenen Falls eine
           veraltete Rechnungslegung (der Cache ist die Ladequelle von openServerCase). */
        try{if(typeof window.__accPack==='function'){const accPacked=window.__accPack();if(accPacked){blob.accounting=accPacked;tc.accDropped=false;}}}catch(_e){}
        /* V1.59.2 (Nachtrags-Audit N1): auch die BERICHTE des Zielfalls nachziehen. Der Cache ist
           die Ladequelle von openServerCase; ohne das zeigte ein fallübergreifend geschriebener
           Freidokument-Entwurf nach dem Zurückschalten wieder den alten Stand, obwohl der Server
           ihn bereits hatte. */
        try{if(typeof state!=='undefined'&&state&&state.reports&&typeof state.reports==='object')tc.data.reports=JSON.parse(JSON.stringify(state.reports));}catch(_e){}
      }
    }catch(_e){}
  }finally{
    await window.__onlineCaseSync.open(activeId);await new Promise(r=>setTimeout(r,160));
  }
}
// Öffentlicher Name des generischen Cross-Case-Schreibhelfers (voller Blob-Cache-Sync, s. oben).
// Jedes Blob-Modul kann damit in einen FREMDEN Fall schreiben: __withCaseWrite(caseId, async()=>{ …state.caseData ändern… }).
try{window.__withCaseWrite=frWithCase;}catch(_e){}

function normFrist(o){
  o=o||{};
  return {id:o.id||newId(),title:String(o.title||'').trim(),category:o.category||'sonstige',formName:String(o.formName||'').trim(),institution:String(o.institution||'').trim(),baseDate:toIso(o.baseDate)||'',dueDate:toIso(o.dueDate)||'',interval:o.interval||'',routing:o.routing||'both',remindDays:Number(o.remindDays)||0,priority:o.priority||'normal',status:o.status==='erledigt'?'erledigt':'offen',note:String(o.note||''),source:o.source||'manual',srcRef:o.srcRef||'',derivedKey:String(o.derivedKey||''),derivedDueDate:toIso(o.derivedDueDate)||'',calEventId:o.calEventId||'',todoId:o.todoId||'',sourceModule:o.sourceModule||'',sourceId:o.sourceId||'',sourceType:o.sourceType||'',sourceRef:o.sourceRef||'',linkedActionKind:o.linkedActionKind||o.followupKind||'',followupKind:o.followupKind||'',previousId:o.previousId||'',linkSyncError:o.linkSyncError||'',pendingCompletion:!!o.pendingCompletion};
}
function frAutoDokuV168(fr,action,completionDetail){
  if(!fr||typeof window.createAutoDokuEntry!=='function')return Promise.resolve(null);
  return window.createAutoDokuEntry({
    sourceModule:'deadline',sourceId:String(fr.id||''),action,
    payload:{caseId:window.__activeServerCaseId||'',caseLabel:typeof frCaseLabel==='function'?frCaseLabel():'',
      date:fr.dueDate||fr.baseDate||'',title:fr.title||fr.formName||'',dueDate:fr.dueDate||'',
      institution:fr.institution||'',note:fr.note||'',completionDetail:completionDetail||''}
  });
}
function frCompletionDetailV168(fr){
  const text=[fr&&fr.title,fr&&fr.formName,fr&&fr.category,fr&&fr.note].filter(Boolean).join(' ');
  if(/widerspruch|einspruch|beschwerde/i.test(text))return 'Widerspruch eingelegt';
  if(/unterlag|nachreich|beleg|nachweis|antrag/i.test(text))return 'Unterlagen eingereicht';
  if(/bericht|stellungnahme|rechnungslegung|vermögensverzeichnis/i.test(text))return 'Bericht versendet';
  return '';
}
window.__frAutoDokuCompleteV168=function(fr){
  const detail=frCompletionDetailV168(fr);
  return detail?frAutoDokuV168(fr,'completed',detail):Promise.resolve(null);
};

// ---------- Editor ----------
// Fall-Wähler beim Anlegen im „Alle Fälle"-Modus (Nutzerwunsch): in welchen Fall soll die neue Frist?
function frCaseDisplay(e){
  const label=String(e&&e.label||'(ohne Bezeichnung)');
  let raw=String(e&&e.birthDate||'');
  try{if(!raw){const d=e&&e.data||{},cd=(d.stammdaten&&(d.stammdaten.person||d.stammdaten.care))?d.stammdaten:(d.caseData||d.stammdaten||d);raw=String(cd&&cd.person&&cd.person.birthDate||'');}}catch(_e){}
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  return label+(m?' (geb. '+m[3]+'.'+m[2]+'.'+m[1]+')':'');
}
function frCaseFieldHTML(isNew){
  if(!(isNew&&frScope==='all'&&window.__wieOnline()&&window.__onlineCaseCache&&window.__onlineCaseCache.size))return '';
  const active=window.__activeServerCaseId||'';
  const opts=[...window.__onlineCaseCache.entries()].sort((a,b)=>String((a[1]&&a[1].label)||'').localeCompare(String((b[1]&&b[1].label)||''),'de',{sensitivity:'base'})).map(([id,e])=>`<option value="${att(id)}" ${id===active?'selected':''}>${esc2(frCaseDisplay(e))}</option>`).join('');
  return `<div class="fr-fld fr-wide"><label>Fall – in welchen Fall soll die neue Frist eingetragen werden?</label><select id="frF_case">${opts}</select></div>`;
}
function editorHTML(fr){
  const isNew=!fr.id||frEditing==='__new';
  const opt=(arr,v)=>arr.map(o=>`<option value="${att(o[0])}" ${String(v||'')===o[0]?'selected':''}>${esc2(o[1])}</option>`).join('');
  // Beim fallübergreifenden Bearbeiten aus dem Überblick: welchen Fall betrifft der Editor?
  const editCaseLabel=(frEditCaseId&&window.__onlineCaseCache&&window.__onlineCaseCache.get(frEditCaseId)&&window.__onlineCaseCache.get(frEditCaseId).label)||'';
  const caseIdForEditor=frEditCaseId||(window.__activeServerCaseId||'');
  return `<div class="fr-editor"><div class="fr-editor-head"><h4>${isNew?'Neue Frist anlegen':'Frist bearbeiten'}${editCaseLabel?` <span class="fr-editcase">– Fall: ${esc2(editCaseLabel)}</span>`:''}</h4><div class="fr-status-inline"><label for="frF_status">Status</label><select id="frF_status"><option value="offen" ${fr.status!=='erledigt'?'selected':''}>offen</option><option value="erledigt" ${fr.status==='erledigt'?'selected':''}>erledigt</option></select></div></div>
    <div class="fr-grid">
      ${frCaseFieldHTML(isNew)}
      <div class="fr-fld fr-wide"><label>Titel der Frist</label><input id="frF_title" type="text" placeholder="z. B. Widerspruch gegen Ablehnungsbescheid" value="${att(fr.title||'')}"></div>
      <div class="fr-fld"><label>Kategorie</label><select id="frF_category">${opt(FR_CATS,fr.category)}</select></div>
      <div class="fr-fld"><label>Formular / Verfahren</label><input id="frF_formName" type="text" placeholder="z. B. Widerspruch, Klageschrift" value="${att(fr.formName||'')}"></div>
      <div class="fr-fld"><label>Institution / Gegenüber</label><input id="frF_institution" type="text" data-combo="sd_institution" autocomplete="off" placeholder="z. B. Jobcenter, Sozialgericht" value="${att(fr.institution||'')}"></div>
      <div class="fr-fld"><label>Auslöse-/Bescheiddatum</label><input id="frF_baseDate" type="date" value="${att(fr.baseDate||'')}" onchange="window.__frBaseChanged()"></div>
      <div class="fr-fld"><label>Fällig am</label><input id="frF_dueDate" type="date" value="${att(fr.dueDate||'')}"> <span class="fr-hint"><a href="#" onclick="window.__frPlusMonth();return false">+1 Monat aus Bescheiddatum</a></span></div>
      <div class="fr-fld"><label>Wiederholung</label><select id="frF_interval">${opt(FR_INTERVALS,fr.interval)}</select></div>
      <div class="fr-fld"><label>Eintragen in</label><select id="frF_routing">${opt(FR_ROUTING,fr.routing)}</select></div>
      <div class="fr-fld"><label>Erinnerung vor Fristablauf (Tage)</label><input id="frF_remindDays" type="number" min="0" max="365" value="${att(String(fr.remindDays||0))}"><span class="fr-hint">Aufgabe wird so viele Tage vor Ablauf fällig (0 = am Ablauftag).</span></div>
      <div class="fr-fld"><label>Priorität</label><select id="frF_priority"><option value="normal" ${fr.priority!=='high'?'selected':''}>normal</option><option value="high" ${fr.priority==='high'?'selected':''}>hoch</option></select></div>
      <div class="fr-fld fr-wide"><label>Notiz</label><textarea id="frF_note" oninput="window.__frGrow&&window.__frGrow(this)" placeholder="Interne Notiz, KI-Einschätzung, Aktenzeichen …">${esc2(fr.note||'')}</textarea></div>
    </div>
    <div class="fr-editor-actions"><button type="button" class="btn" onclick="window.__frSaveEdit()">Speichern</button><button type="button" class="btn secondary" onclick="window.__frCancelEdit()">Abbrechen</button>${isNew?'':`<button type="button" class="btn danger" style="margin-left:auto" onclick="window.__frDeleteAny('${att(caseIdForEditor)}','${att(fr.id)}')">Löschen</button>`}</div>
  </div>`;
}
function readEditor(existing){
  const g=id=>{const el=document.getElementById(id);return el?el.value:''};
  const fr=Object.assign({},existing||{});
  fr.title=g('frF_title').trim();fr.category=g('frF_category');fr.formName=g('frF_formName').trim();fr.institution=g('frF_institution').trim();
  fr.baseDate=g('frF_baseDate');fr.dueDate=g('frF_dueDate');fr.interval=g('frF_interval');fr.routing=g('frF_routing');
  fr.remindDays=Number(g('frF_remindDays'))||0;fr.priority=g('frF_priority');fr.status=g('frF_status');fr.note=g('frF_note');
  return normFrist(fr);
}
window.__frBaseChanged=function(){const b=document.getElementById('frF_baseDate'),d=document.getElementById('frF_dueDate');if(b&&d&&b.value&&!d.value){const dd=plusDays(b.value,30);if(dd)d.value=isoOf(dd);}};
window.__frPlusMonth=function(){const b=document.getElementById('frF_baseDate'),d=document.getElementById('frF_dueDate');if(!b||!b.value){toast('Bitte zuerst ein Bescheiddatum eintragen.');return}const dd=plusDays(b.value,30);if(dd&&d)d.value=isoOf(dd);};
window.__frNew=function(){frEditCaseId=null;frEditing='__new';renderEditor(normFrist({dueDate:'',routing:'both'}));};
window.__frEditRow=function(id){if(frRetainedDeadlines.some(item=>item.fr.id===id))return frOpenRetainedDeadline(id);const fr=frData().find(x=>x.id===id);if(!fr)return;if(fr.source==='schuldenregulierung'){if(window.toast)toast('Diese Frist stammt aus der Schuldenregulierung und wird dort bearbeitet – hier nur Kalender-/Aufgabeneintrag steuerbar.');return;}frEditCaseId=null;frEditing=id;renderEditor(fr);};
// Fallübergreifend aus dem Überblick bearbeiten: gehört die Frist zum aktiven Fall, normal; sonst
// den Editor aus dem Cache des Zielfalls vorbefüllen (der aktive Fall bleibt geladen; erst das
// Speichern/Löschen wechselt über frWithCase kurz in den Zielfall und wieder zurück).
window.__frEditAny=function(caseId,id){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  if(!caseId||caseId===activeId||window.__appMode!=='online'){frEditCaseId=null;return window.__frEditRow(id);}
  let src=null;try{const tc=window.__onlineCaseCache&&window.__onlineCaseCache.get(caseId);src=(tc&&tc.data&&tc.data.stammdaten&&Array.isArray(tc.data.stammdaten.fristen))?tc.data.stammdaten.fristen.find(x=>x&&x.id===id):null;}catch(_e){}
  if(!src){toast('Die Frist konnte nicht geladen werden.');return;}
  frEditCaseId=caseId;frEditing=id;renderEditor(normFrist(src));
};
window.__frCancelEdit=function(){const editor=document.querySelector('.fr-editor'),token=editor&&editor.dataset.gdpLinkedToken||'';if(token&&typeof window.__goalDecisionPlanningCancelLinkedAction==='function')window.__goalDecisionPlanningCancelLinkedAction('deadline',token);if(editor)delete editor.dataset.gdpLinkedToken;frEditing=null;frEditCaseId=null;renderEditor(null);};
window.__frSaveEdit=async function(){
  const isNew=frEditing==='__new';
  // Die bestehende Frist aus der RICHTIGEN Quelle laden - sonst ginge beim Bearbeiten einer Frist
  // eines ANDEREN Falls (frEditCaseId) die ID/calEventId/todoId verloren (frData() ist der aktive
  // Fall) und readEditor legte fälschlich eine NEUE Frist statt eines Updates an.
  let existing=null;
  if(!isNew){
    if(frEditCaseId){try{const tc=window.__onlineCaseCache&&window.__onlineCaseCache.get(frEditCaseId);existing=(tc&&tc.data&&tc.data.stammdaten&&Array.isArray(tc.data.stammdaten.fristen))?tc.data.stammdaten.fristen.find(x=>x&&x.id===frEditing):null;}catch(_e){existing=null;}}
    else existing=frData().find(x=>x.id===frEditing);
  }
  const fr=readEditor(existing);
  if(!fr.title&&!fr.dueDate){toast('Bitte mindestens Titel oder Fälligkeitsdatum angeben.');return}
  const linkedToken=isNew?(document.querySelector('.fr-editor')?.dataset.gdpLinkedToken||''):'';
  const linkedMeta=linkedToken&&typeof window.__goalDecisionPlanningGetLinkedAction==='function'
    ?window.__goalDecisionPlanningGetLinkedAction('deadline',linkedToken)
    :null;
  if(linkedMeta)Object.assign(fr,{sourceModule:linkedMeta.sourceModule,sourceId:linkedMeta.sourceId,sourceType:linkedMeta.sourceType,sourceRef:linkedMeta.sourceRef,linkedActionKind:linkedMeta.actionKind||linkedMeta.followupKind,followupKind:linkedMeta.followupKind});
  // „Alle Fälle": neue Frist in den gewählten (ggf. anderen) Fall schreiben – Fall laden, eintragen,
  // Kalender/Aufgabe mit dessen Fall-Bezug erzeugen, dann zurück zum Ursprungsfall.
  const caseSel=isNew?document.getElementById('frF_case'):null;
  const targetId=caseSel?caseSel.value:'';
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  if(targetId&&targetId!==activeId&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){
    const btns=document.querySelectorAll('.fr-editor-actions button');btns.forEach(b=>b.disabled=true);
    try{
      await window.__onlineCaseSync.open(targetId);await new Promise(r=>setTimeout(r,160));
      frData().push(fr);await frReconcile(fr);frSave();
      await frAutoDokuV168(fr,'created');
      if(fr.status==='erledigt')await window.__frAutoDokuCompleteV168(fr);
      // Sofort (nicht erst nach dem 600ms-Debounce) in den Zielfall schreiben, WEIL wir gleich
      // zurückwechseln - sonst diffte der Timer gegen den Ursprungsfall und die Frist ginge verloren.
      if(window.__onlineRealtime&&typeof window.__onlineRealtime.flush==='function')await window.__onlineRealtime.flush();
      // Cache des Zielfalls konsistent halten, damit die neue Frist sofort im „Alle Fälle"-Überblick
      // und beim erneuten Öffnen des Zielfalls erscheint (der Cache hält die Server-Momentaufnahme).
      try{const tc=window.__onlineCaseCache&&window.__onlineCaseCache.get(targetId);if(tc&&tc.data&&tc.data.stammdaten)tc.data.stammdaten.fristen=(state.caseData&&Array.isArray(state.caseData.fristen))?state.caseData.fristen.map(x=>({...x})):[];}catch(_e){}
      await window.__onlineCaseSync.open(activeId);await new Promise(r=>setTimeout(r,160));
      if(linkedMeta&&typeof window.__goalDecisionPlanningLinkedActionSaved==='function')window.__goalDecisionPlanningLinkedActionSaved(linkedMeta,fr);
      frEditing=null;render();toast('Frist im gewählten Fall angelegt.');
    }catch(_e){btns.forEach(b=>b.disabled=false);toast('Die Frist konnte nicht im gewählten Fall gespeichert werden.');}
    return;
  }
  // Bestehende Frist eines ANDEREN Falls aus dem Überblick bearbeitet: garantiert in genau diesen
  // Fall zurückschreiben (laden -> ersetzen -> reconcile -> flush -> Cache -> zurück).
  if(!isNew&&frEditCaseId&&frEditCaseId!==activeId){
    const btns=document.querySelectorAll('.fr-editor-actions button');btns.forEach(b=>b.disabled=true);
    const tgt=frEditCaseId;
    try{
      await frWithCase(tgt, async()=>{const list=frData();const i=list.findIndex(x=>x.id===frEditing);if(i>=0)list[i]=fr;else list.push(fr);await frReconcile(fr);await frAutoDokuV168(fr,'created');if(fr.status==='erledigt')await window.__frAutoDokuCompleteV168(fr);});
      frEditing=null;frEditCaseId=null;render();toast('Frist im betreffenden Fall aktualisiert.');
    }catch(_e){btns.forEach(b=>b.disabled=false);toast('Die Frist konnte nicht gespeichert werden.');}
    return;
  }
  const list=frData();
  if(isNew){list.push(fr);}
  else{const i=list.findIndex(x=>x.id===frEditing);if(i>=0)list[i]=fr;else list.push(fr);}
  frEditing=null;frEditCaseId=null;
  await frReconcile(fr);
  await frAutoDokuV168(fr,'created');
  if(fr.status==='erledigt')await window.__frAutoDokuCompleteV168(fr);
  if(isNew&&linkedMeta&&typeof window.__goalDecisionPlanningLinkedActionSaved==='function')window.__goalDecisionPlanningLinkedActionSaved(linkedMeta,fr);
  render();
  toast(isNew?'Frist angelegt.':'Frist aktualisiert.');
};
window.__frDelete=async function(id,silent){
  const list=frData();const i=list.findIndex(x=>x.id===id);if(i<0)return false;
  const fr=list[i];
  await frReconcile(fr,{remove:true});
  list.splice(i,1);frSave();
  if(frEditing===id)frEditing=null;
  render();if(!silent)toast('Frist gelöscht.');
  return true;
};
window.__gdpFristGet=async id=>frData().find(item=>String(item&&item.id)===String(id))||null;
window.__gdpFristList=async sourceId=>frData().filter(item=>
  String(item&&item.sourceModule||'')==='goalDecisionPlanning'&&String(item&&item.sourceId||'')===String(sourceId)
);
window.__gdpFristDelete=async id=>window.__frDelete(id,true);
window.__frToggleDone=async function(id){
  const list=frData();const fr=list.find(x=>x.id===id);if(!fr)return;
  if(fr.status!=='erledigt'){
    fr.status='erledigt';
    await frReconcile(fr,{remove:true});
    await window.__frAutoDokuCompleteV168(fr);
    // Wiederkehrende Frist: nächste Fälligkeit als neue offene Frist anlegen
    if(fr.interval){const nd=frNextDue(fr);const nb=fr.baseDate?advance(fr.baseDate,fr.interval):'';if(nd){const next=normFrist(Object.assign({},fr,{id:newId(),status:'offen',dueDate:isoOf(nd),derivedDueDate:fr.derivedKey?isoOf(nd):'',baseDate:nb?isoOf(nb):'',calEventId:'',todoId:'',source:fr.source}));list.push(next);await frReconcile(next);await frAutoDokuV168(next,'created');toast('Frist erledigt – Folgetermin ('+intervalLabel(fr.interval)+') angelegt.');}else toast('Frist als erledigt markiert.');}
    else toast('Frist als erledigt markiert.');
  }else{
    fr.status='offen';
    await frReconcile(fr);
    toast('Frist wieder geöffnet.');
  }
  frSave();render();
};
// Fallübergreifende Varianten (aus dem „Alle Fälle"-Überblick): schreiben garantiert in den Fall der
// jeweiligen Frist. Für den aktiven Fall (oder lokal) direkt, sonst über frWithCase (laden/zurück).
window.__frToggleDoneAny=async function(caseId,id){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  if(!caseId||caseId===activeId||window.__appMode!=='online'){return window.__frToggleDone(id);}
  await frWithCase(caseId, ()=>window.__frToggleDone(id));
  render();
};
window.__frDeleteAny=async function(caseId,id){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  if(!caseId||caseId===activeId||window.__appMode!=='online'){return window.__frDelete(id);}
  if(!confirm('Diese Frist wirklich löschen?'))return;
  await frWithCase(caseId, ()=>window.__frDelete(id));
  if(frEditing===id){frEditing=null;frEditCaseId=null;}
  render();
};
function advance(iso,interval){const d=parseIso(iso);if(!d)return null;if(interval==='weekly'||interval==='biweekly'){d.setDate(d.getDate()+(interval==='weekly'?7:14));return d}const months={monthly:1,quarterly:3,halfyear:6,yearly:12}[interval];if(!months)return null;const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+months);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return d;}

// Gesetzliche Serien bleiben am ursprünglichen Monatstag verankert. Eine manuell
// geänderte Fälligkeit/Serie folgt dagegen weiterhin der gewählten Wiederholung.
function frNextDue(fr){
  const match=/^(jahresbericht|rechnungslegung|verguetung):(.+)$/.exec(fr.derivedKey||'');
  if(!match||!parseIso(match[2])||toIso(fr.dueDate)!==toIso(fr.derivedDueDate))return advance(fr.dueDate,fr.interval);
  const quarter=match[1]==='verguetung',step=quarter?3:12;
  if(fr.interval!==(quarter?'quarterly':'yearly'))return advance(fr.dueDate,fr.interval);
  const anchor=parseIso(match[2]),current=parseIso(fr.dueDate);if(!current)return null;
  let n=Math.max(1,Math.floor(((current.getFullYear()-anchor.getFullYear())*12+current.getMonth()-anchor.getMonth())/step)),next;
  do{next=plusMonths(match[2],n++*step);if(quarter)next=plusDays(isoOf(next),1);}while(next<=current);
  return next;
}

// ---------- Übernahme abgeleiteter/erkannter Fristen ----------
function addFrist(o,silent){
  o=o||{};const fr=normFrist(o);frData().push(fr);frSave();frReconcile(fr);
  if(!o._suppressAutoDoku)Promise.resolve(frAutoDokuV168(fr,'created')).catch(()=>{});
  if(!silent){render();}return fr;
}
function frDefaultInterval(cat){return cat==='verguetung'?'quarterly':((cat==='jahresbericht'||cat==='rechnungslegung')?'yearly':'');}
try{window.__frDefaultInterval=frDefaultInterval;}catch(_e){}
function frNormKeyPart(v){return String(v||'').trim().toLowerCase();}
function frFindMatch(o,fr){
  if(!fr||fr.source==='schuldenregulierung')return false;
  o=o||{};
  if(o.derivedKey)return frDerivedMatches({cat:o.category,label:o.title,dueIso:o.derivedDueDate||o.dueDate,interval:o.interval||frDefaultInterval(o.category),derivedKey:o.derivedKey},fr);
  const src=frNormKeyPart(o.srcRef);
  if(src&&src===frNormKeyPart(fr.srcRef))return true;
  const title=frNormKeyPart(o.title),ftitle=frNormKeyPart(fr.title);
  const cat=frNormKeyPart(o.category),fcat=frNormKeyPart(fr.category||'sonstige');
  const due=toIso(o.dueDate),fdue=toIso(fr.dueDate);
  const inst=frNormKeyPart(o.institution),finst=frNormKeyPart(fr.institution);
  if(!title||title!==ftitle)return false;
  if(cat&&cat!==fcat)return false;
  if(due&&due!==fdue)return false;
  if(inst&&finst&&inst!==finst)return false;
  if(!due&&!cat&&!inst&&!o.looseTitle)return false;
  return true;
}
window.__frTakeDerived=function(cat,title,dueIso,interval){
  const d=__caseDeadlines((typeof state!=='undefined'&&state.caseData?.care)||{}).find(x=>x.cat===cat&&x.dueIso===dueIso&&x.label===title)||{cat,label:title,dueIso,interval:interval||frDefaultInterval(cat)};
  const existing=frData().find(fr=>frDerivedMatches(d,fr));
  if(existing){render();toast('Diese Frist wurde bereits übernommen.');return existing;}
  const fr=addFrist({category:cat,title,dueDate:dueIso,interval:d.interval||'',routing:'both',source:'derived',remindDays:d.remindDays||0,note:d.note||'',derivedKey:d.derivedKey,derivedDueDate:d.derivedDueDate});
  toast('Als eigene Frist übernommen.');return fr;
};
// Öffentliche Schnittstelle für den Posteingang: erkannte Widerspruchs-/Antragsfrist übernehmen.
window.__frImportFrist=function(fr){
  try{
    if(!fr)return false;
    const cat=fr.type==='widerspruch'?'widerspruch':(fr.type==='antrag'?'antrag':'sonstige');
    const title=fr.title||(cat==='widerspruch'?'Widerspruchsfrist':cat==='antrag'?'Antragsfrist':'Frist')+(fr.sender?(' – '+fr.sender):'');
    const o={category:cat,title,formName:fr.formName||'',institution:fr.institution||fr.sender||'',baseDate:toIso(fr.baseDate)||'',dueDate:toIso(fr.dueDate)||'',routing:'both',remindDays:cat==='widerspruch'?3:0,priority:'high',note:fr.note||'',source:'inbox'};
    addFrist(o,true);
    toast('Frist ins Fristenmenü übernommen.');
    refreshInd();
    return true;
  }catch(e){console.error(e);return false;}
};
// Öffentliche Fristen-API für den Posteingang (Neu/Ändern/Löschen im GEÖFFNETEN Fall). Anders als
// __frImportFrist erwartet __frAddFromInbox die echten Frist-Felder (category aus FR_CATS) und
// erledigt Normalisierung + Reconcile (Kalender+Aufgabe). Liefert die neue id.
window.__frNormalize=function(o){return normFrist(o);};
const FR_INBOX_KEYS=['derivedKey','derivedDueDate','title','category','formName','institution','baseDate','dueDate','interval','routing','remindDays','priority','note','status'];
window.__frAddFromInbox=function(o){
  o=o||{};
  const clean={source:'inbox'};FR_INBOX_KEYS.forEach(k=>{if(o[k]!=null&&o[k]!=='')clean[k]=o[k];});
  clean._suppressAutoDoku=!!o._suppressAutoDoku;
  if(!FR_CATS.some(c=>c[0]===clean.category))clean.category='sonstige';
  if(clean.routing&&!FR_ROUTING.some(r=>r[0]===clean.routing))clean.routing='both';
  if(!clean.interval)clean.interval=frDefaultInterval(clean.category);
  if(clean.derivedKey){clean.source='derived';const existing=frData().find(fr=>frDerivedMatches({cat:clean.category,label:clean.title,dueIso:clean.derivedDueDate||clean.dueDate,interval:clean.interval,derivedKey:clean.derivedKey},fr));if(existing)return existing.id;}
  const fr=addFrist(clean,true);
  refreshInd();
  return fr?fr.id:'';
};
window.__frFindFrist=function(o){
  o=o||{};
  if(!frNormKeyPart(o.title)&&!frNormKeyPart(o.institution)&&!frNormKeyPart(o.srcRef))return null;
  return frData().find(fr=>frFindMatch(o,fr))||null;
};
window.__frUpdateFrist=function(id,o){
  const fr=frData().find(x=>x&&x.id===id);if(!fr||fr.source==='schuldenregulierung')return false;
  o=o||{};const prevDue=fr.dueDate;
  FR_INBOX_KEYS.forEach(k=>{if(o[k]!=null&&o[k]!=='')fr[k]=(k==='baseDate'||k==='dueDate')?(toIso(o[k])||fr[k]):o[k];});
  if(!FR_CATS.some(c=>c[0]===fr.category))fr.category='sonstige';
  const norm=normFrist(fr);Object.assign(fr,norm);
  frReconcile(fr);
  if(!o._suppressAutoDoku)Promise.resolve(frAutoDokuV168(fr,'created')).catch(()=>{});
  if(fr.status==='erledigt'&&!o._suppressAutoDoku)Promise.resolve(window.__frAutoDokuCompleteV168(fr)).catch(()=>{});
  refreshInd();
  return true;
};
window.__frDeleteFrist=function(id){
  const list=frData();const fr=list.find(x=>x&&x.id===id);if(!fr||fr.source==='schuldenregulierung')return false;
  try{frReconcile(fr,{remove:true});}catch(_e){}
  const i=list.indexOf(fr);if(i>=0)list.splice(i,1);
  frSave();refreshInd();
  return true;
};
// Fristenliste des geöffneten Falls für die Auswahl im Posteingang (Ändern/Löschen); SR-Fristen ausblenden.
window.__frListFristen=function(){try{return frData().filter(fr=>fr&&fr.source!=='schuldenregulierung').map(fr=>({id:fr.id,label:(fr.title||'(ohne Titel)')+(fr.dueDate?(' · fällig '+fmtDE(fr.dueDate)):'')}));}catch(_e){return [];}};
// Fristen eines (nicht geöffneten) Zielfalls für die Cross-Fall-Auswahl im Posteingang (Fetch).
window.__frListForCase=async function(caseId){
  try{const sd=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{credentials:'same-origin'})).json();
    const arr=(sd&&sd.data&&Array.isArray(sd.data.fristen))?sd.data.fristen:[];
    return arr.filter(fr=>fr&&fr.source!=='schuldenregulierung').map(fr=>({id:fr.id,label:(fr.title||'(ohne Titel)')+(fr.dueDate?(' · fällig '+fmtDE(fr.dueDate)):''),data:fr}));
  }catch(_e){return [];}
};
// Cross-Fall-Mutation für Schuld/Frist im Posteingang: reicht durch frWithCase (Zielfall öffnen →
// über die normalen Modul-APIs mutieren, damit Spiegel/Kalender/Aufgaben sauber mitgezogen werden →
// flushen → Cache konsistent → zurück zum Ursprungsfall). Die SR-Spiegel werden – während der Zielfall
// aktiv ist – ebenfalls im Fall-Cache nachgeführt (frWithCase pflegt selbst nur fristen).
window.__inboxCrossCaseReady=function(){return !!(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function');};
window.__inboxCrossCaseMutate=async function(caseId,mutate){
  await frWithCase(caseId, async()=>{
    await mutate();
    try{const tc=window.__onlineCaseCache&&window.__onlineCaseCache.get(caseId);if(tc&&tc.data&&tc.data.stammdaten&&state&&state.caseData){['schuldenregulierung','assets','livelihood','handkasse'].forEach(k=>{if(state.caseData[k]!=null)tc.data.stammdaten[k]=JSON.parse(JSON.stringify(state.caseData[k]));});}}catch(_e){}
  });
};
// Verknüpfung Schuldenregulierung ↔ Fristen (→ Kalender + Aufgaben): genau EINE Frist je Quelle (srcRef).
// Upsert legt an ODER aktualisiert; Kalender/Aufgabe werden nur bei NEUER/geänderter Fälligkeit neu
// abgeglichen (frReconcile → ICS-Event + Todo), sonst nur Feld-Update. Ohne dueDate → vorhandene Frist entfernen.
window.__frUpsertLinked=async function(o){
  try{
    if(!o||!o.srcRef)return false;
    const due=toIso(o.dueDate)||'';
    const list=frData();
    let fr=list.find(x=>x&&x.source==='schuldenregulierung'&&x.srcRef===o.srcRef);
    if(!due){ if(fr){await window.__frRemoveLinked(o.srcRef);} return false; }
    if(!fr){
      fr=normFrist({category:o.category||'sonstige',title:o.title||'Schuldenregulierung',institution:o.institution||'',baseDate:toIso(o.baseDate)||'',dueDate:due,routing:'both',remindDays:Number(o.remindDays)||0,priority:o.priority||'normal',note:o.note||'',status:'offen',source:'schuldenregulierung',srcRef:o.srcRef});
      list.push(fr);
      await frReconcile(fr);
    }else{
      const prevDue=fr.dueDate;
      fr.title=o.title||fr.title; fr.institution=o.institution||fr.institution; fr.baseDate=toIso(o.baseDate)||fr.baseDate; fr.dueDate=due; if(o.note)fr.note=o.note; if(o.category)fr.category=o.category;
      if(prevDue!==due||(!fr.calEventId&&!fr.todoId&&fr.status!=='erledigt')){await frReconcile(fr);}else{frSave();refreshInd();}
    }
    return true;
  }catch(e){console.error(e);return false;}
};
window.__frRemoveLinked=async function(srcRef){
  try{
    const list=frData();
    const fr=list.find(x=>x&&x.source==='schuldenregulierung'&&x.srcRef===srcRef);
    if(!fr)return false;
    await frReconcile(fr,{remove:true});
    const i=list.indexOf(fr); if(i>=0)list.splice(i,1);
    frSave(); refreshInd();
    return true;
  }catch(e){console.error(e);return false;}
};

// ---------- KI-/OCR-Erkennung ----------
function frOcrStatus(msg,kind){if(frWork.active())return frWork.ocrStatus(msg,kind);const h=document.getElementById('frOcrHint');if(!h)return;if(!frOcrStatus._orig)frOcrStatus._orig=h.getAttribute('data-orig')||h.textContent;if(msg==null){h.textContent=frOcrStatus._orig;h.className='fr-ocrhint';}else{h.textContent=msg;h.className='fr-ocrhint'+(kind==='err'?' err':(kind==='ok'?' ok':''));}}
function frSchema(){return {type:'object',additionalProperties:false,required:['fristen'],properties:{fristen:{type:'array',items:{type:'object',additionalProperties:false,required:['title','category','institution','baseDate','dueDate','interval','note'],properties:{title:{type:'string'},category:{type:'string',enum:FR_CATS.map(c=>c[0])},institution:{type:'string'},baseDate:{type:'string'},dueDate:{type:'string'},interval:{type:'string',enum:FR_INTERVALS.map(i=>i[0])},note:{type:'string'}}}}}};}
function frPrompt(text){return window.__aiTpl('fr.system') + `${String(text||'').slice(0,16000)}
"""`;}
async function frAnalyzeFiles(files,reviewOnly=false){
  const frProgressToast=reviewOnly?null:window.__workToast;
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)){frOcrStatus('Bitte zuerst die KI-Direktverbindung einrichten (Einstellungen → KI-Direktverbindung).','err');toast('Bitte zuerst die KI-Direktverbindung einrichten.');return;}
  const btn=document.getElementById('frOcrBtn');if(btn)btn.disabled=true;
  try{frProgressToast&&frProgressToast.start('fr-ocr-ai',{title:'Fristen: OCR/KI',message:`${files.length} Dokument(e) werden vorbereitet …`,progress:.04});}catch(_e){}
  const prog={_p:0,_s:''};
  Object.defineProperty(prog,'__ocrToastId',{value:'fr-ocr-ai'});
  Object.defineProperty(prog,'__ocrToastTitle',{value:'Fristen: OCR/KI'});
  Object.defineProperty(prog,'__ocrToastGrouped',{value:true});
  Object.defineProperty(prog,'ocrProgress',{get(){return this._p},set(v){this._p=v;frOcrStatus(`Texterkennung … ${Math.max(0,Math.min(100,Math.round(v)))} %`);try{frProgressToast&&frProgressToast.update('fr-ocr-ai',{title:'Fristen: OCR/KI',message:`Texterkennung … ${Math.max(0,Math.min(100,Math.round(v)))} %`,current:Math.max(0,Math.min(100,Math.round(v))),total:100});}catch(_e){}}});
  Object.defineProperty(prog,'ocrStatus',{get(){return this._s},set(v){this._s=v;if(v)frOcrStatus(`${v}${Number.isFinite(this._p)?` … ${Math.round(this._p)} %`:''}`);if(v)try{frProgressToast&&frProgressToast.update('fr-ocr-ai',{title:'Fristen: OCR/KI',message:`${v}${Number.isFinite(this._p)?` … ${Math.round(this._p)} %`:''}`,current:Number.isFinite(this._p)?this._p:20,total:100});}catch(_e){}}});
  try{
    // „Load failed" / „Failed to fetch" sind nichtssagende Fetch-Netzwerkfehler – hier in klare,
    // handlungsleitende Meldungen übersetzt und nach Ursache (OCR-Laden vs. KI-Verbindung) getrennt.
    const isNetErr=(er)=>{const m=String((er&&er.message)||er||'').toLowerCase();return m.includes('load failed')||m.includes('failed to fetch')||m.includes('networkerror')||m.includes('network error')||m.includes('load error')||m.includes('fetch');};
    let text='';
    try{ if(typeof accEnsureLocalOcrV1575==='function')await accEnsureLocalOcrV1575(); }
    catch(ocrErr){ console.error(ocrErr); frOcrStatus(isNetErr(ocrErr)?'Texterkennung (OCR) konnte nicht geladen werden – vermutlich keine Internetverbindung für das Sprachpaket. Bitte Verbindung prüfen und erneut versuchen.':('Texterkennung konnte nicht gestartet werden: '+((ocrErr&&ocrErr.message)||ocrErr)),'err'); try{frProgressToast&&frProgressToast.error('fr-ocr-ai','Texterkennung konnte nicht geladen werden: '+((ocrErr&&ocrErr.message)||ocrErr),{title:'Fristen: OCR/KI'});}catch(_e){} toast('Texterkennung konnte nicht geladen werden.',{type:'error'}); return; }
    for(let i=0;i<files.length;i++){
      frOcrStatus(`Dokument ${i+1} von ${files.length}: Texterkennung …`);
      try{frProgressToast&&frProgressToast.update('fr-ocr-ai',{title:'Fristen: OCR/KI',message:`Dokument ${i+1} von ${files.length}: Texterkennung …`,current:i,total:files.length});}catch(_e){}
      try{const r=await window.accLocalOcrTextV1575(files[i],prog);text+=(text?'\n\n':'')+String((r&&r.text)||'');}catch(e){console.error(e);}
    }
    if(!text.trim()){frOcrStatus('Aus den Dokumenten konnte kein Text erkannt werden.','err');try{frProgressToast&&frProgressToast.error('fr-ocr-ai','Aus den Dokumenten konnte kein Text erkannt werden.',{title:'Fristen: OCR/KI'});}catch(_e){}toast('Kein Text erkannt.',{type:'error'});return;}
    frOcrStatus('KI sucht nach Fristen …');
    try{frProgressToast&&frProgressToast.update('fr-ocr-ai',{title:'Fristen: OCR/KI',message:'KI sucht nach Fristen …',progress:.78});}catch(_e){}
    let out;
    window.__aiModuleKey='deadlines';const frSupp=await aiModuleOriginalsV45('deadlines',files);try{ out=await providerCall(frPrompt(text),frSchema(),c,[],'extract',frSupp); }
    catch(aiErr){ console.error(aiErr); frOcrStatus(isNetErr(aiErr)?'KI-Verbindung fehlgeschlagen (Netzwerk/CORS). Bitte Internetverbindung und KI-Direktverbindung prüfen. Hinweis: Gemini, Anthropic und IONOS erlauben direkte Browser-Zugriffe; bei OpenAI ist ggf. ein Proxy nötig. Auch versehentliche Leerzeichen im API-Schlüssel führen zu diesem Fehler.':('KI-Anfrage fehlgeschlagen: '+((aiErr&&aiErr.message)||aiErr)),'err'); try{frProgressToast&&frProgressToast.error('fr-ocr-ai','KI-Fristerkennung fehlgeschlagen: '+((aiErr&&aiErr.message)||aiErr),{title:'Fristen: OCR/KI'});}catch(_e){} toast('KI-Fristerkennung fehlgeschlagen.',{type:'error'}); return; }
    if(typeof out==='string'){try{out=JSON.parse(out)}catch(_e){out=null}}
    const arr=out&&Array.isArray(out.fristen)?out.fristen:[];
    if(!arr.length){frOcrStatus('Es wurden keine Fristen erkannt. Bitte prüfen Sie das Dokument oder legen Sie die Frist manuell an.','err');try{frProgressToast&&frProgressToast.error('fr-ocr-ai','Es wurden keine Fristen erkannt.',{title:'Fristen: OCR/KI'});}catch(_e){}toast('Keine Fristen erkannt.',{type:'error'});return;}
    if(reviewOnly){const results=arr.filter(f=>f&&(f.title||toIso(f.dueDate))).map(f=>normFrist({...f,id:newId(),source:'ki',routing:'both',priority:'high'}));results.sourceText=text;try{frProgressToast?.success('fr-ocr-ai',results.length+' Fristen zur Prüfung bereit.')}catch(_e){}return results;}
    let added=0;
    for(const f of arr){if(!f)continue;const dd=toIso(f.dueDate);if(!f.title&&!dd)continue;addFrist({category:f.category||'sonstige',title:f.title||'Erkannte Frist',institution:f.institution||'',baseDate:toIso(f.baseDate)||'',dueDate:dd,interval:f.interval||'',routing:'both',priority:'high',note:(f.note||'')+' (KI-Erkennung)',source:'ki'},true);added++;}
    frSave();render();
    frOcrStatus(`Fertig – ${added} Frist(en) erkannt und angelegt.`,'ok');
    try{frProgressToast&&frProgressToast.success('fr-ocr-ai',`${added} Frist(en) erkannt und angelegt.`,{title:'Fristen: OCR/KI'});}catch(_e){}
    toast(`${added} Frist(en) aus dem Dokument angelegt.`);
  }catch(e){console.error(e);frOcrStatus('KI-Fristerkennung fehlgeschlagen: '+(e&&e.message||e),'err');try{frProgressToast&&frProgressToast.error('fr-ocr-ai','KI-Fristerkennung fehlgeschlagen: '+(e&&e.message||e),{title:'Fristen: OCR/KI'});}catch(_e){}toast('KI-Fristerkennung fehlgeschlagen.',{type:'error'});}
  finally{const b=document.getElementById('frOcrBtn');if(b)b.disabled=false;}
}
window.__frUploadDoc=function(inp){const files=inp&&inp.files?[...inp.files]:[];if(inp)inp.value='';if(files.length)frAnalyzeFiles(files);};

// ---------- Rendering ----------
// SVG-Icons im Stil der übrigen Software (Strich-Icons statt Emoji) für Kalender/Aufgabe (Nutzerwunsch).
const FR_ICON_CAL='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="17" rx="2"/><line x1="16" y1="2.5" x2="16" y2="6.5"/><line x1="8" y1="2.5" x2="8" y2="6.5"/><line x1="3" y1="9.5" x2="21" y2="9.5"/></svg>';
const FR_ICON_TODO='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>';
function routeIcon(fr){const r=fr.routing||'both';if(r==='both')return FR_ICON_CAL+FR_ICON_TODO;if(r==='calendar')return FR_ICON_CAL;if(r==='todo')return FR_ICON_TODO;return '<span style="color:#b0bcc7">—</span>';}
// Aus der Schuldenregulierung erzeugte Fristen (source==='schuldenregulierung') werden im Fristenmenü
// NICHT inhaltlich bearbeitet (die Schuld ist die Quelle) – nur Kalender-/Aufgabeneintrag ist steuerbar.
function frApplyRouteToggle(fr,which){
  let hasCal=fr.routing==='both'||fr.routing==='calendar',hasTodo=fr.routing==='both'||fr.routing==='todo';
  if(which==='calendar')hasCal=!hasCal;else hasTodo=!hasTodo;
  fr.routing=(hasCal&&hasTodo)?'both':hasCal?'calendar':hasTodo?'todo':'none';
}
window.__frToggleRoute=function(id,which){const fr=frData().find(x=>x.id===id);if(!fr)return;frApplyRouteToggle(fr,which);frReconcile(fr);render();};
window.__frToggleRouteAny=async function(caseId,id,which){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  if(!caseId||caseId===activeId||window.__appMode!=='online'){return window.__frToggleRoute(id,which);}
  await frWithCase(caseId,async()=>{const fr=frData().find(x=>x.id===id);if(fr){frApplyRouteToggle(fr,which);await frReconcile(fr);}});
  render();
};
function frRowActions(fr,cid){
  if(fr&&fr.source==='schuldenregulierung'){
    const hasCal=fr.routing==='both'||fr.routing==='calendar',hasTodo=fr.routing==='both'||fr.routing==='todo';
    const on='background:#e6f0fb;color:#2f6fb0;border-color:#8fb4d8';
    const calCall=cid?`window.__frToggleRouteAny('${cid}','${att(fr.id)}','calendar')`:`window.__frToggleRoute('${att(fr.id)}','calendar')`;
    const todoCall=cid?`window.__frToggleRouteAny('${cid}','${att(fr.id)}','todo')`:`window.__frToggleRoute('${att(fr.id)}','todo')`;
    return `<span class="fr-srlock" title="Aus dem Modul „Schuldenregulierung“ – Inhalt und Datum werden dort gepflegt. Hier nur der Kalender-/Aufgabeneintrag steuerbar.">🔒 Schuldenregulierung</span>`
      +`<button type="button" class="btn light fr-btn" style="${hasCal?on:''}" title="Kalendereintrag an/aus" onclick="${calCall}">Kalender</button>`
      +`<button type="button" class="btn light fr-btn" style="${hasTodo?on:''}" title="Aufgabeneintrag an/aus" onclick="${todoCall}">Aufgabe</button>`;
  }
  const doneCall=cid?`window.__frToggleDoneAny('${cid}','${att(fr.id)}')`:`window.__frToggleDone('${att(fr.id)}')`;
  const editCall=cid?`window.__frEditAny('${cid}','${att(fr.id)}')`:`window.__frEditRow('${att(fr.id)}')`;
  return `<span class="fr-row-actions"><button type="button" class="btn light fr-btn fr-action-done" onclick="${doneCall}">${fr.status==='erledigt'?'Öffnen':'Erledigt'}</button>`
    +`<button type="button" class="btn light fr-btn fr-action-edit" onclick="${editCall}">Bearbeiten</button></span>`;
}
// Zeile für eine eigene Frist als {caseId,caseLabel,fr}-Item. Zeigt das Fall-Label nur, wenn gesetzt
// (im „Alle Fälle"-Überblick). Aktionen laufen über die *Any-Varianten und schreiben so garantiert in
// den Fall der jeweiligen Frist – auch wenn dieser gerade nicht der aktive ist.
function storedRowHTMLItem(item){
  const fr=item.fr,cl=item.caseLabel||'',cid=att(item.caseId||'');
  const u=frUrg(fr);
  const parts=[];
  if(cl)parts.push(`<span class="fr-caselabel">${esc2(cl)}</span>`);
  const sub=[fr.formName,fr.institution].filter(Boolean).join(' · ');if(sub)parts.push(esc2(sub));
  if(fr.interval)parts.push(esc2(intervalLabel(fr.interval)));
  if((Number(fr.remindDays)||0)>0)parts.push(`Erinnerung vor Fristablauf: ${esc2(String(fr.remindDays))} T. vorher`);
  if(fr.note)parts.push(esc2(fr.note.slice(0,80)));
  return `<div class="fr-row fr-${u.k}">
    <div class="fr-main"><span class="fr-kind">${esc2(frTitle(fr))} <span class="fr-cat">· ${esc2(catLabel(fr.category))}</span></span><span class="fr-sub">${parts.join(' · ')}</span></div>
    <div class="fr-meta"><span class="fr-route" title="${att(FR_ROUTING.find(x=>x[0]===(fr.routing||'both'))[1])}">${routeIcon(fr)}</span><span class="fr-date">${esc2(fmtDE(fr.dueDate))}</span><span class="fr-badge fr-${u.k}">${esc2(u.badge)}</span>
    ${frRowActions(fr,cid)}</div>
  </div>`;
}
function derivedRowHTML(x,editable){
  const u=urgency(x.due);
  return `<div class="fr-row fr-derived fr-${u.k}">
    <div class="fr-main"><span class="fr-kind">${esc2(x.label)} <span class="fr-cat">· gesetzlich abgeleitet</span></span><span class="fr-sub">${esc2(caseLabel(x.it))}</span></div>
    <div class="fr-meta"><span class="fr-date">${esc2(fmtDE(x.due))}</span><span class="fr-badge fr-${u.k}">${esc2(u.badge)}</span>${editable?`<button type="button" class="btn light fr-btn" title="Als eigene, bearbeitbare Frist übernehmen" onclick="window.__frTakeDerived('${att(x.cat)}','${att(x.label)}','${att(isoOf(x.due))}','${att(x.interval||'')}')">Übernehmen</button>`:'<span class="fr-hint">Fall öffnen zum Übernehmen</span>'}</div>
  </div>`;
}
// Auto-Grow für das Notizfeld: klein starten, mit dem Inhalt mitwachsen; manuelles Ziehen bleibt möglich.
window.__frGrow=function(el){if(!el)return;el.style.height='auto';el.style.height=Math.max(36,el.scrollHeight)+'px';};
function renderEditor(fr){
  if(frWork.active()){if(fr)return frWork.edit(fr,frEditCaseId,frEditing==='__new');return frWork.back()}
  if(frMobileActive())return frMobileEditor(fr);
  const box=document.getElementById('frEditor');if(!box)return;
  const editorOpen=!!(frEditing&&fr);
  const modal=document.getElementById('modal');
  if(modal)modal.classList.toggle('fr-mobile-editor-open',editorOpen);
  box.innerHTML=editorOpen?editorHTML(fr):'';
  const ta=box.querySelector('#frF_note');if(ta)window.__frGrow(ta);
}
function withinHorizon(dueIso){const n=daysUntil(parseIso(dueIso));return n==null?true:(n<0||n<=frHorizon);}
function render(){
  if(frWork.active())return frWork.refresh();
  if(frMobileActive())return frMobileRender();
  const listEl=document.getElementById('frList');if(!listEl)return;
  // Die gerade editierte Frist aus der RICHTIGEN Quelle auflösen: aktiver Fall aus dem Live-state,
  // ein anderer Fall (Überblick-Bearbeitung) aus dessen Cache-Momentaufnahme.
  let editingFr=null;
  if(frEditing==='__new')editingFr=normFrist({routing:'both'});
  else if(frEditing){
    if(frEditCaseId){try{const tc=window.__onlineCaseCache&&window.__onlineCaseCache.get(frEditCaseId);const s=(tc&&tc.data&&tc.data.stammdaten&&Array.isArray(tc.data.stammdaten.fristen))?tc.data.stammdaten.fristen.find(x=>x&&x.id===frEditing):null;editingFr=s?normFrist(s):null;}catch(_e){editingFr=null;}}
    else editingFr=frData().find(x=>x.id===frEditing)||null;
  }
  renderEditor(editingFr);
  const activeName=frActiveName();
  // Aktiven Fall mit erst kürzlich erfassten Stammdatenfeldern anreichern, die die Server-Übersicht evtl. noch
  // nicht mitliefert (z.B. gerichtlicher Überprüfungstermin für § 295 FamFG).
  try{const _cc=(typeof state!=='undefined'&&state&&state.caseData&&state.caseData.care)||null;
    if(_cc){const _aid=window.__activeServerCaseId||'',_an=(activeName||'').trim().toLowerCase();
      (frItems||[]).forEach(function(it){const match=frDerivedIsActive(it);
        if(match){if(!it.reviewDate&&_cc.reviewDate)it.reviewDate=_cc.reviewDate;if(!it.preliminaryOrderDate&&_cc.preliminaryOrderDate)it.preliminaryOrderDate=_cc.preliminaryOrderDate;}});}
  }catch(_e){}
  // gesetzliche (abgeleitete) Fristen aus der Übersicht
  let derived=buildDeadlines(frItems).filter(x=>{const n=daysUntil(x.due);return n<0||n<=frHorizon;});
  const anLower=(activeName||'').trim().toLowerCase();
  // Aktiven Fall zuerst anhand der Fall-ID zuordnen.
  const isActiveDerived=x=>frDerivedIsActive(x.it);
  const aggMode=(frScope==='all');
  let derivedShown;
  if(frScope==='self'){
    // Nur die abgeleiteten Fristen des aktuell geöffneten Falls – diese sind direkt übernehmbar.
    derivedShown=derived.filter(isActiveDerived);
  }else if(aggMode){
    derivedShown=derived;
  }else{
    derivedShown=derived.filter(x=>caseLabel(x.it)===frScope||caseName(x.it)===frScope);
  }
  const isActiveScope=(frScope==='self')||aggMode||(frScope===frCaseLabel())||(frScope===activeName);
  // Eigene Fristen als {caseId,caseLabel,fr}-Items. „Alle Fälle": büroweite Aggregation ALLER Fälle;
  // sonst nur der aktive Fall (fremder Einzel-Fall: keine eigenen Fristen, nur abgeleitete).
  let ownItems;
  if(aggMode){
    ownItems=frAllOwnFristen();
  }else if(isActiveScope){
    const aid=window.__activeServerCaseId||'';
    ownItems=(frData()||[]).map(fr=>({caseId:aid,caseLabel:'',fr}));
  }else{
    ownItems=[];
  }
  ownItems=ownItems.filter(it=>it&&it.fr).filter(it=>it.fr.status==='erledigt'?true:withinHorizon(it.fr.dueDate));
  /* D74: Textfilter greift auf beide Listen, sonst blieben die abgeleiteten Fristen stehen. */
  if(frSuche){
    ownItems=ownItems.filter(it=>frPasstSuche(it.fr,caseName(it)));
    derivedShown=derivedShown.filter(x=>frPasstSuche({title:x.title,note:x.note},caseName(x.it)));
  }
  // Sortierung nach Fälligkeit
  const sortIt=(a,b)=>{const da=parseIso(a.fr.dueDate),db=parseIso(b.fr.dueDate);if(!da&&!db)return 0;if(!da)return 1;if(!db)return -1;return da-db;};
  const openItems=ownItems.filter(it=>it.fr.status!=='erledigt').sort(sortIt);
  const doneItems=ownItems.filter(it=>it.fr.status==='erledigt').sort(sortIt);
  const editableDerived=isActiveScope;
  let html='';
  if(openItems.length){
    const order=[['over','Überfällig'],['soon','In den nächsten 30 Tagen'],['up','In 31–90 Tagen'],['later','Später / ohne Datum']];
    const byK={over:[],soon:[],up:[],later:[]};
    openItems.forEach(it=>{byK[frUrg(it.fr).k].push(it)});
    const secs=order.map(([k,t])=>{const rows=byK[k];if(!rows.length)return '';return `<div class="fr-sec"><h4 class="fr-sec-h fr-sec-${k}">${esc2(t)} <span>(${rows.length})</span></h4>${rows.map(storedRowHTMLItem).join('')}</div>`;}).join('');
    html+=`<div class="fr-sec"><h4 class="fr-sec-h">Eigene Fristen${aggMode?' – alle Fälle':''} <span>(${openItems.length})</span></h4></div>`+secs;
  }
  if(derivedShown.length){
    html+=`<div class="fr-sec"><h4 class="fr-sec-h">Gesetzlich abgeleitete Fristen <span>(${derivedShown.length}${aggMode?', alle Fälle':''})</span></h4>${derivedShown.slice().sort((a,b)=>a.due-b.due).map(x=>derivedRowHTML(x,editableDerived&&isActiveDerived(x))).join('')}</div>`;
  }
  if(doneItems.length){
    html+=`<div class="fr-sec"><h4 class="fr-sec-h" style="color:#7fa88f">Erledigt <span>(${doneItems.length})</span></h4>${doneItems.map(storedRowHTMLItem).join('')}</div>`;
  }
  if(!html){
    if(frScope==='self'&&!anLower){
      html='<p class="fr-empty">Es ist aktuell kein Fall geöffnet. Bitte öffnen Sie einen Fall, um dessen Fristen anzulegen und zu bearbeiten – oder wählen Sie oben „Alle Fälle (Überblick)".</p>';
    }else{
      if(frSuche)html='<p class="fr-empty">Keine Fristen passen zum Filter „'+esc2(frSuche)+'". <button type="button" class="btn light" style="margin-left:8px" onclick="window.__frSuche(\'\')">Filter aufheben</button></p>';
      else html='<p class="fr-empty">Keine Fristen im gewählten Zeitraum. Legen Sie über „+ Neue Frist" eine Frist an, übernehmen Sie eine gesetzlich abgeleitete Frist (Knopf „Übernehmen") oder erkennen Sie Fristen aus einem Dokument.</p>';
    }
  }
  listEl.innerHTML=html;
}

function caseSelectHTML(){
  const opts=[`<option value="self" ${frScope==='self'?'selected':''}>${window.__casePickerCurrentLabel()}</option>`,`<option value="all" ${frScope==='all'?'selected':''}>Alle Fälle (Überblick)</option>`];
  const seen=new Set();
  frItems.forEach(it=>{const l=caseLabel(it);if(seen.has(l))return;seen.add(l);opts.push(`<option value="${att(l)}" ${frScope===l?'selected':''}>${esc2(l)}</option>`);});
  return opts.join('');
}
function toolbarHTML(){
  return `<div class="fr-view">
    <p class="fr-ocrhint fr-subtitle" id="frOcrHint" data-orig="Eigene Fristen werden automatisch rot in Kalender und Aufgabenliste eingetragen; an Fristtagen färbt sich der Punkt im Kalender-Widget rot. Die Erinnerung vor Fristablauf legt die Aufgabe entsprechend früher an.">Eigene Fristen werden automatisch rot in Kalender und Aufgabenliste eingetragen; an Fristtagen färbt sich der Punkt im Kalender-Widget rot. Die Erinnerung vor Fristablauf legt die Aufgabe entsprechend früher an.</p>
    <div class="fr-toolbar fr-toolbar-main">
      <label class="fr-filter-case">Fall <select id="frCaseSel" onchange="window.__frScope(this.value)">${caseSelectHTML()}</select></label>
      <label class="fr-filter-horizon">Zeitraum <select onchange="window.__frHorizon(this.value)">${[['30','Überfällig + 30 Tage'],['90','+ 90 Tage'],['180','+ 180 Tage'],['3650','Alle']].map(o=>`<option value="${o[0]}" ${String(frHorizon)===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></label>
      <label class="fr-filter-search">Suche <input type="search" id="frSucheFeld" value="${escAttr(frSuche)}" placeholder="Titel, Institution, Notiz …" oninput="window.__frSuche(this.value)" style="min-width:180px"></label>
    </div>
    <div class="fr-toolbar fr-toolbar-actions">
      <button type="button" class="btn" onclick="window.__frNew()">+ Neue Frist</button>
      <button type="button" class="btn light" id="frOcrBtn" title="Dokument(e) hochladen, Text erkennen (OCR) und Fristen durch die KI erkennen lassen" onclick="document.getElementById('frOcrFile').click()">Fristen aus Dokument erkennen</button>
      <input type="file" id="frOcrFile" multiple accept="image/*,application/pdf,.pdf,.png,.jpg,.jpeg,.tif,.tiff,.txt" hidden onchange="window.__frUploadDoc(this)">
    </div>
    <div id="frEditor"></div>
    <div id="frList" class="modal-scroll"></div>
  </div>`;
}
/* Echtzeit-Kollaboration: Patches anderer Fenster/Nutzer zeichnen dieses Modul neu, wenn es
   gerade offen ist (Marker verhindert das Kapern fremder Modale). Tipp-Schutz: während in einem
   Feld des Modals getippt wird, wird NICHT neu gezeichnet (sonst ginge die Eingabe verloren). */
document.addEventListener('betreuung:remote-change',function(ev){
  try{
    var ps=(ev&&ev.detail&&ev.detail.paths)||[];
    if(ps.length&&!ps.some(function(p){return /^fristen/.test(String(p))}))return;
    var b=document.getElementById('modalBody');
    if(!b||!b.querySelector('.fr-view'))return;
    /* Fokus-Schutz (Nutzerfund 2026-07-19): tippt der Nutzer gerade im Modal, wird das
       Neuzeichnen aufgeschoben und beim Verlassen des Feldes nachgeholt statt verworfen. */
    var doRender=function(){var b2=document.getElementById('modalBody');if(b2&&b2.querySelector('.fr-view'))render()};
    if(typeof window.__uiSyncWhenIdle==='function'){window.__uiSyncWhenIdle('remoteModal:fr',function(){return document.getElementById('modalBody')},doRender);return;}
    var ae=document.activeElement;
    if(ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
    render();
  }catch(_e){}
});
/* D74: Filter setzen. Nur die Liste wird neu gezeichnet - das Suchfeld behaelt so den Fokus. */
window.__frSuche=function(v){
  if(frWork.active())return frWork.setFilter({query:String(v||'')});
  frSuche=String(v||'').trim();
  try{const f=document.getElementById('frSucheFeld');if(f&&f.value!==frSuche)f.value=frSuche;}catch(_e){}
  render();
};
/* D74: Einstieg aus dem Dashboard-Panel „Verguetungsantraege". Verguetungsantraege sind Fristen;
   deshalb Fristenliste oeffnen, auf alle Faelle schalten und den Filter setzen. */
window.__frOpenVerguetung=async function(){await frWork.open();frWork.setFilter({scope:'all',query:'Vergütung'});};
window.__frHorizon=function(v){if(frWork.active())return frWork.setFilter({due:String(v)});frHorizon=Number(v)||180;frMobile.due=String(frHorizon);render();};
window.__frScope=function(v){if(frWork.active())return frWork.setFilter({scope:v||'self'});frScope=v||'self';render();};

/* ===== Fristen: mobiles Modulpaket ===== */
const frMobile={screen:'list',status:'open',due:'180',category:'all',priority:'all',source:'all',searchOpen:false,selected:null,scroll:0,form:null,guard:null,busy:false};
function frMobileActive(){return document.documentElement.classList.contains('mobile-online-active')&&!!window.__mobileUI}
function frMobileCaseId(){return window.__offenerFallId?.()||window.__activeServerCaseId||''}
function frMobileItems(){
  const active=frMobileCaseId(),name=frActiveName().trim().toLocaleLowerCase('de');
  const own=frAllOwnFristen();
  if(!own.some(it=>String(it.caseId)===String(active)))frData().forEach(fr=>own.push({caseId:active,caseLabel:frCaseLabel(),fr}));
  const rows=own.map(it=>({...it,key:'own:'+it.caseId+':'+it.fr.id,kind:it.fr.sourceType==='retained-deadline'?'retained':'own'}));
  buildDeadlines(frItems).forEach(x=>{
    const isSelf=x.it.caseId?String(x.it.caseId)===String(active):!!name&&caseName(x.it).trim().toLocaleLowerCase('de')===name;
    rows.push({key:'derived:'+(x.it.caseId||(isSelf?active:caseLabel(x.it)))+':'+(x.derivedKey||x.cat)+':'+isoOf(x.due),caseId:x.it.caseId||(isSelf?active:''),caseLabel:caseName(x.it),scopeLabel:caseLabel(x.it),kind:'derived',derived:x,editable:isSelf,
      fr:{id:'',title:x.label,category:x.cat,dueDate:isoOf(x.due),interval:x.interval,status:'offen',priority:'normal',remindDays:x.remindDays||0,note:x.note||'Gesetzlich abgeleitete Frist. Fälligkeit vor der Übernahme prüfen.',source:'derived',derivedKey:x.derivedKey,derivedDueDate:x.derivedDueDate}});
  });return rows;
}
function frMobileFilter(rows,filter={...frMobile,scope:frScope,search:frSuche}){
  const now=today0(),today=isoOf(now),end=new Date(now.getFullYear(),now.getMonth()+1,0),query=String(filter.search||'').toLocaleLowerCase('de');
  return rows.filter(it=>{
    const fr=it.fr,done=fr.status==='erledigt',scope=filter.scope??frScope;
    if(scope==='self'&&String(it.caseId)!==String(frMobileCaseId()))return false;
    if(!['self','all'].includes(scope)&&scope!==it.caseId&&scope!==it.caseLabel&&scope!==it.scopeLabel)return false;
    if(filter.status==='open'&&done||filter.status==='done'&&!done)return false;
    if(filter.category!=='all'&&fr.category!==filter.category||filter.priority!=='all'&&(fr.priority||'normal')!==filter.priority)return false;
    if(filter.source==='derived'&&it.kind!=='derived'||filter.source==='own'&&it.kind!=='own'||filter.source==='debt'&&fr.source!=='schuldenregulierung'||filter.source==='ki'&&fr.source!=='ki')return false;
    const n=daysUntil(parseIso(fr.dueDate));
    if(filter.due==='overdue'&&(n==null||n>=0||done))return false;
    if(filter.due==='next7'&&(n==null||n<0||n>7))return false;
    if(filter.due==='month'&&(!fr.dueDate||fr.dueDate<today||fr.dueDate>isoOf(end)))return false;
    if(/^\d+$/.test(filter.due)&&!done&&n!=null&&n>Number(filter.due))return false;
    return !query||[fr.title,catLabel(fr.category),fr.formName,fr.institution,fr.note,it.caseLabel].join(' ').toLocaleLowerCase('de').includes(query);
  }).sort((a,b)=>String(a.fr.dueDate||'9999').localeCompare(String(b.fr.dueDate||'9999')));
}
function frMobileMount(options){
  return window.__mobileUI.mount('deadlines',window.__mobileUI.createView(options),'fr-view fr-mobile-view');
}
function frMobileRender(){
  if(!document.querySelector('#modalBody .fr-view')||document.querySelector('[data-mobile-chat-layer]'))return;
  if(frMobile.busy)return;
  if(frEditing&&frMobile.form?.isConnected)return;
  if(frMobile.screen==='detail'&&frMobile.selected){const item=frMobileItems().find(it=>it.key===frMobile.selected);if(item)return frMobileDetail(item)}
  frMobileList();
}
function frMobileList(){
  const ui=window.__mobileUI;
  frMobile.guard?.release();frMobile.form=null;frMobile.screen='list';frEditing=null;frEditCaseId=null;
  document.getElementById('modal').classList.remove('fr-mobile-editor-open');
  const rows=ui.node('div','mobile-module-rows');rows.id='frList';
  const view=frMobileMount({kind:'list',title:'Fristen',subtitle:frScope==='all'?'Alle Fälle':frScope==='self'?frCaseLabel()||'Kein Fall geöffnet':frScope,body:rows,actions:[
    {label:'Fristen durchsuchen',icon:'search',iconOnly:true,onClick:()=>{frMobile.searchOpen=!frMobile.searchOpen;frMobileList();document.getElementById('frSucheFeld')?.focus()}},
    {label:'Fristen filtern',icon:'filter',iconOnly:true,onClick:frMobileOpenFilter},
    {label:'Weitere Fristenaktionen',icon:'more',iconOnly:true,onClick:frMobileMore}
  ]});
  const controls=ui.node('div','mobile-module-controls');view.header.after(controls);
  if(frMobile.searchOpen||frSuche){const search=ui.node('div','mobile-module-search'),input=ui.node('input');input.type='search';input.id='frSucheFeld';input.value=frSuche;input.placeholder='Titel, Institution, Notiz oder Fall';input.setAttribute('aria-label','Fristen durchsuchen');input.oninput=()=>{frSuche=input.value;draw()};search.append(input,ui.button({label:'Suche löschen',icon:'close',iconOnly:true,onClick:()=>{input.value='';frSuche='';draw();input.focus()}}));controls.append(search)}
  const segments=ui.node('div','mobile-module-segments');
  [['open','Offen'],['done','Erledigt'],['all','Alle']].forEach(([value,label])=>{const b=ui.button({label,onClick:()=>{frMobile.status=value;frMobile.scroll=0;frMobileList()}});b.setAttribute('aria-pressed',String(frMobile.status===value));segments.append(b)});controls.append(segments);
  const count=ui.node('span','mobile-module-count');count.setAttribute('role','status');controls.append(count);
  function draw(){rows.replaceChildren();const items=frMobileFilter(frMobileItems());count.textContent=items.length+' Fristen · nach Fälligkeit';let last='';
    items.forEach(it=>{const group=it.fr.status==='erledigt'?'Erledigt':it.kind==='derived'?'Gesetzlich abgeleitet':frUrg(it.fr).k==='over'?'Überfällig':'Eigene Fristen';if(group!==last){rows.append(ui.node('h3','mobile-module-group',group));last=group}
      const row=ui.node('button','mobile-module-row');row.type='button';row.dataset.fristKey=it.key;row.setAttribute('aria-label','Details: '+frTitle(it.fr));row.onclick=()=>{frMobile.scroll=view.content.scrollTop;frMobileDetail(it)};
      const copy=ui.node('span','mobile-module-row-copy');copy.append(ui.node('strong','',frTitle(it.fr)),ui.node('small','',[it.caseLabel||frCaseLabel(),catLabel(it.fr.category)].filter(Boolean).join(' · ')),ui.node('small','',[it.fr.institution,it.fr.priority==='high'?'Hohe Priorität':'',it.fr.source==='schuldenregulierung'?'Schuldenregulierung':'',it.fr.remindDays?'Erinnerung '+it.fr.remindDays+' Tage vorher':''].filter(Boolean).join(' · ')));
      const date=ui.node('time',frUrg(it.fr).k==='over'?'mobile-module-overdue':'',fmtDE(it.fr.dueDate)||'Ohne Datum');date.append(ui.node('small','',frUrg(it.fr).badge));row.append(copy,date);rows.append(row)});
    if(!items.length)rows.append(ui.node('p','mobile-module-empty','Keine Fristen für diese Auswahl. Über Filter können Sie Zeitraum und Fall ändern.'));
  }draw();view.content.scrollTop=frMobile.scroll;
  const fab=ui.button({label:'Neue Frist',icon:'plus',iconOnly:true,primary:true,onClick:()=>window.__frNew()});fab.classList.add('mobile-module-fab');view.root.append(fab);
  const host=ui.node('div');host.id='frEditor';view.root.append(host);
}
function frMobileOpenFilter(){
  const ui=window.__mobileUI,draft={...frMobile,scope:frScope,search:frSuche},body=ui.node('div','mobile-module-filter');let apply;
  const count=()=>{if(apply){apply.textContent='Anwenden · '+frMobileFilter(frMobileItems(),draft).length+' Fristen';apply.setAttribute('aria-label',apply.textContent)}};
  const defaults=()=>{Object.assign(draft,{due:'all',status:'open',category:'all',priority:'all',source:'all',scope:'all',search:''});draw();count()};
  function draw(){body.replaceChildren();
    ui.field(body,'Fälligkeit',[['all','Alle Termine'],['overdue','Überfällig'],['next7','Nächste 7 Tage'],['month','Rest dieses Monats'],['30','Überfällig + 30 Tage'],['90','Überfällig + 90 Tage'],['180','Überfällig + 180 Tage'],['3650','Überfällig + 10 Jahre']],draft.due,v=>{draft.due=v;count()});
    ui.field(body,'Kategorie',[['all','Alle Kategorien'],...FR_CATS],draft.category,v=>{draft.category=v;count()});
    ui.field(body,'Priorität',[['all','Alle Prioritäten'],['normal','Normal'],['high','Hoch']],draft.priority,v=>{draft.priority=v;count()});
    const cases=new Map(frMobileItems().filter(it=>it.caseId).map(it=>[it.caseId,it.caseLabel]));
    ui.field(body,'Fall',[['self',window.__casePickerCurrentLabel()],['all','Alle Fälle'],...[...cases]],draft.scope,v=>{draft.scope=v;count()});
    ui.field(body,'Herkunft',[['all','Alle Fristen'],['own','Eigene Fristen'],['derived','Gesetzlich abgeleitet'],['debt','Schuldenregulierung'],['ki','Dokumentenerkennung']],draft.source,v=>{draft.source=v;count()});
    ui.field(body,'Status',[['open','Offen'],['done','Erledigt'],['all','Alle']],draft.status,v=>{draft.status=v;count()});
    if(draft.search)body.append(ui.node('p','mobile-module-notice','Suche: '+draft.search));
  }draw();ui.openFilter({title:'Fristen filtern',content:body,onReset:defaults,applyLabel:'Anwenden',onApply:()=>{for(const k of ['due','status','category','priority','source'])frMobile[k]=draft[k];frScope=draft.scope;frSuche=draft.search;frHorizon=/^\d+$/.test(draft.due)?Number(draft.due):3650;frMobile.scroll=0;frMobileList()}});apply=document.querySelector('#mobileOnlineSheet .mobile-ui-actions .primary');count();
}
function frMobileDetail(item){
  const ui=window.__mobileUI,fr=item.fr;frMobile.screen='detail';frMobile.selected=item.key;
  const content=ui.node('div');content.append(ui.section(frTitle(fr),[['Fall',item.caseLabel||frCaseLabel()],['Fällig am',fmtDE(fr.dueDate)],['Status',fr.status==='erledigt'?'Erledigt':frUrg(fr).badge],['Kategorie',catLabel(fr.category)],['Priorität',fr.priority==='high'?'Hoch':'Normal']]),ui.section('Einordnung',[['Institution / Gegenüber',fr.institution],['Formular / Verfahren',fr.formName],['Auslöse-/Bescheiddatum',fmtDE(fr.baseDate)],['Herkunft',item.kind==='derived'?'Gesetzlich abgeleitet':fr.source==='schuldenregulierung'?'Schuldenregulierung':fr.source==='ki'?'Dokumentenerkennung':fr.source==='derived'?'Übernommene Frist':'Von Hand erfasst']]),ui.section('Erinnern',[['Wiederholung',intervalLabel(fr.interval)],['Erinnerung vor Fristablauf',fr.remindDays?fr.remindDays+' Tage vorher':'Am Fristtag'],['Eintragen in',FR_ROUTING.find(r=>r[0]===fr.routing)?.[1]||'Noch nicht übernommen']]),ui.section('Notiz',[['Inhalt',fr.note]]));
  const footer=[];
  if(item.kind==='derived'){
    if(item.editable)footer.push({label:'Übernehmen',primary:true,onClick:()=>{window.__frTakeDerived(item.derived.cat,item.derived.label,isoOf(item.derived.due),item.derived.interval);frMobileList()}});
    else content.append(ui.node('p','mobile-module-notice','Zum Übernehmen zunächst diesen Fall öffnen.'));
  }else if(fr.source==='schuldenregulierung'){
    content.append(ui.node('p','mobile-module-notice','Inhalt und Datum werden in der Schuldenregulierung gepflegt. Hier steuern Sie die Einträge in Kalender und Aufgaben.'));
    for(const [which,label] of [['calendar','Kalender'],['todo','Aufgabe']])footer.push({label:label+((fr.routing==='both'||fr.routing===which)?' aus':' an'),onClick:()=>frMobileAction(()=>window.__frToggleRouteAny(item.caseId,fr.id,which))});
  }else footer.push({label:fr.status==='erledigt'?'Wieder öffnen':'Erledigen',primary:true,onClick:()=>frMobileAction(()=>window.__frToggleDoneAny(item.caseId,fr.id))},{label:'Bearbeiten',onClick:()=>window.__frEditAny(item.caseId,fr.id)},{label:'Mehr',icon:'more',onClick:()=>ui.openSheet('Frist',body=>{body.classList.add('mobile-module-menu');body.append(ui.button({label:'Frist löschen',onClick:()=>{ui.closeSheet();frMobileRemove(item)}}))})});
  frMobileMount({kind:'detail',title:'Frist',subtitle:item.caseLabel||frCaseLabel(),body:content,onBack:frMobileList,footer});
}
async function frMobileAction(action){if(frMobile.busy)return;frMobile.busy=true;const buttons=[...document.querySelectorAll('.fr-mobile-view button')];buttons.forEach(b=>b.disabled=true);try{await action()}catch(error){window.toast?.(error.message||'Frist konnte nicht aktualisiert werden.')}finally{frMobile.busy=false;buttons.forEach(b=>b.disabled=false);frMobileRender()}}
async function frMobileRemove(item){if(!confirm('Diese Frist wirklich löschen?'))return;frMobile.guard?.release();frEditing=null;frMobile.form=null;frMobile.screen='list';await frMobileAction(()=>frWithCase(item.caseId,()=>window.__frDelete(item.fr.id)));}
function frMobileMore(){
  const ui=window.__mobileUI;ui.openSheet('Fristenaktionen',body=>{body.classList.add('mobile-module-menu');
    const hint=ui.node('p','mobile-module-notice','Dokumente hochladen und Fristen mit OCR / KI erkennen.');hint.id='frOcrHint';body.append(hint);
    const input=ui.node('input');input.type='file';input.id='frOcrFile';input.hidden=true;input.multiple=true;input.accept='image/*,application/pdf,.pdf,.png,.jpg,.jpeg,.tif,.tiff,.txt';input.onchange=()=>window.__frUploadDoc(input);
    const button=ui.button({label:'Fristen aus Dokument erkennen',icon:'upload',onClick:()=>input.click()});button.id='frOcrBtn';body.append(button,input,ui.button({label:'Filter & Fallauswahl',icon:'filter',onClick:()=>{ui.closeSheet();frMobileOpenFilter()}}),ui.button({label:'Fristen neu laden',onClick:async()=>{button.disabled=true;await loadCases();ui.closeSheet();frMobileRender()}}));
  });
}
function frMobileEditor(fr){
  if(!fr){frMobile.guard?.release();frMobile.form=null;return frMobileList()}
  if(frMobile.form?.isConnected&&frMobile.form.dataset.editId===String(frEditing))return;
  const ui=window.__mobileUI,holder=ui.node('div');holder.innerHTML=editorHTML(fr);const form=holder.firstElementChild;form.dataset.editId=frEditing;
  frMobile.form=form;frMobile.screen='form';
  const actions=form.querySelector('.fr-editor-actions'),status=form.querySelector('.fr-status-inline'),grid=form.querySelector('.fr-grid');
  const fields=[...grid.children];form.replaceChildren();
  const groups=[['Frist',['frF_case','frF_title','frF_category','frF_formName','frF_institution']],['Datum und Erinnerung',['frF_baseDate','frF_dueDate','frF_interval','frF_routing','frF_remindDays','frF_priority']],['Notiz und Status',['frF_note']]];
  for(const [title,ids] of groups){const section=ui.section(title,[]);for(const id of ids){const field=fields.find(f=>f.querySelector('#'+id));if(field)section.append(field)}if(title==='Notiz und Status')section.append(status);form.append(section)}
  // Neue Fachfelder bleiben auch ohne erneute Anpassung des Adapters erreichbar.
  fields.filter(f=>!form.contains(f)).forEach(f=>form.lastElementChild.append(f));
  form.querySelectorAll('.fr-fld').forEach(field=>{const label=field.querySelector('label'),input=field.querySelector('input,select,textarea');if(label&&input)label.htmlFor=input.id});
  const remove=actions.querySelector('.danger');remove?.remove();
  const save=actions.querySelector('button');actions.append(save);
  const extra=remove?[{label:'Weitere Fristaktionen',icon:'more',iconOnly:true,onClick:()=>ui.openSheet('Frist bearbeiten',host=>host.append(ui.button({label:'Frist löschen',onClick:()=>{ui.closeSheet();frMobileRemove({caseId:frEditCaseId||frMobileCaseId(),fr})}})))}]:[];
  const view=frMobileMount({kind:'form',title:frEditing==='__new'?'Neue Frist':'Frist bearbeiten',subtitle:frEditCaseId?window.__onlineCaseCache?.get(frEditCaseId)?.label||'Ausgewählter Fall':frCaseLabel(),body:form,onBack:()=>window.__frCancelEdit(),actions:extra,footer:[actions]});
  document.getElementById('modal').classList.add('fr-mobile-editor-open');
  frMobile.guard=ui.guardForm({root:view.root,discard:()=>{const token=form.dataset.gdpLinkedToken;if(token)window.__goalDecisionPlanningCancelLinkedAction?.('deadline',token);delete form.dataset.gdpLinkedToken;frEditing=null;frEditCaseId=null;frMobile.form=null}});
}
const frMobileSaveOriginal=window.__frSaveEdit,frMobileCancelOriginal=window.__frCancelEdit;
window.__frSaveEdit=async function(){
  if(!frMobileActive()||!frMobile.form?.isConnected)return frMobileSaveOriginal();
  if(frMobile.busy)return;
  const invalid=[...frMobile.form.querySelectorAll('input,select,textarea')].find(el=>!el.disabled&&!el.checkValidity());if(invalid){invalid.reportValidity();return}
  const oldId=frEditing;frMobile.busy=true;frMobile.guard.busy=true;const buttons=[...document.querySelectorAll('.fr-mobile-view button')];buttons.forEach(b=>b.disabled=true);
  try{await frMobileSaveOriginal();if(!frEditing){frMobile.guard.release();frMobile.form=null;frMobile.screen='list'}}
  catch(error){frEditing=oldId;window.toast?.(error.message||'Frist konnte nicht gespeichert werden.')}
  finally{frMobile.busy=false;if(frMobile.guard)frMobile.guard.busy=false;buttons.forEach(b=>b.disabled=false);frMobileRender()}
};
window.__frCancelEdit=function(){if(frMobileActive()&&frMobile.form?.isConnected)return frMobile.guard.leave(()=>frMobileCancelOriginal());return frMobileCancelOriginal()};
/* ===== Ende Fristen-Modulpaket ===== */

async function loadCases(strict=false){try{const next=await fristCases(strict);await frLoadRetainedDeadlines();frItems=next||[];frCasesLoaded=true}catch(_e){if(strict)throw _e;frItems=[];frCasesLoaded=true}}
window.openFristenModal=async function(){return frWork.open()};
// Abgleich für den Fristen-Arbeitsbereich: vorhandene Verknüpfungen aktualisieren,
// Fehler sichtbar machen und erfolgreiche Teilschritte beim Wiederholen erhalten.
async function frWorkspaceReconcile(fr,options={}){
  const errors=[],enabled=!options.remove&&fr.status!=='erledigt'&&!!toIso(fr.dueDate);
  for(const [kind,key,route,payloadFn,storageKey] of [
    ['Kalender','calEventId','/api/calendar/events',frCalPayload,window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1'],
    ['Aufgabe','todoId','/api/todos',frTodoPayload,window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1']
  ]){
    const wanted=enabled&&(fr.routing==='both'||fr.routing===(key==='calEventId'?'calendar':'todo'));
    try{
      if(!frOnline()){
        let list;try{list=JSON.parse(localStorage.getItem(storageKey)||'[]')}catch(_e){throw new Error('Lokale Einträge konnten nicht gelesen werden.')}
        if(!Array.isArray(list))throw new Error('Der lokale Speicher enthält kein gültiges Verzeichnis.');
        const index=list.findIndex(x=>String(x.id)===String(fr[key]));let savedId=fr[key];
        if(!wanted){if(index>=0)list.splice(index,1);savedId=''}
        else{const id=fr[key]||newId(),entry={...(index>=0?list[index]:{}),id,...payloadFn(fr),caseId:frMobileCaseId()||'',source:'local',externalUid:'',...(key==='todoId'?{done:false}:{})};if(index>=0)list[index]=entry;else list.push(entry);savedId=id;}
        const serialized=JSON.stringify(list);localStorage.setItem(storageKey,serialized);if(localStorage.getItem(storageKey)!==serialized)throw new Error('Lokale Speicherung wurde nicht bestätigt.');fr[key]=savedId;window.__calendarTodoLocalSaved?.();
      }else if(!wanted){
        if(fr[key]){const res=await fetch(route+'/'+encodeURIComponent(fr[key]),{method:'DELETE',credentials:'same-origin'});if(!res.ok&&res.status!==404)throw new Error('Entfernen fehlgeschlagen ('+res.status+').');fr[key]=''}
      }else{
        const payload={...payloadFn(fr),...(key==='todoId'?{done:false}:{})},request=(id)=>fetch(route+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        let res=await request(fr[key]);if(res.status===404&&fr[key]){fr[key]='';res=await request('')}
        if(!res.ok)throw new Error('Speichern fehlgeschlagen ('+res.status+').');
        const data=await res.json(),id=(data.event||data.todo)?.id||fr[key];if(!id)throw new Error('Der Server hat keine Eintragskennung zurückgegeben.');fr[key]=id;
      }
    }catch(error){errors.push(kind+': '+error.message)}
    frSave();
  }
  fr.linkSyncError=errors.join(' ');frSave();refreshInd();
  if(errors.length)throw new Error('Frist gespeichert, Abgleich noch unvollständig. '+errors.join(' ')+' Bitte erneut speichern.');
}
async function frWorkspaceNext(fr){
  const nextDate=frNextDue(fr);if(!nextDate)return null;
  const list=frData(),dueDate=isoOf(nextDate);let next=list.find(x=>x.previousId===fr.id&&x.dueDate===dueDate);
  if(!next){next=normFrist({...fr,id:newId(),status:'offen',dueDate,derivedDueDate:fr.derivedKey?dueDate:'',baseDate:fr.baseDate?isoOf(advance(fr.baseDate,fr.interval)):'',calEventId:'',todoId:'',previousId:fr.id,linkSyncError:'',pendingCompletion:false});list.push(next);frSave();}
  await frWorkspaceReconcile(next);await frAutoDokuV168(next,'created');return next;
}

async function frWorkspaceComplete(fr){
  await frWorkspaceReconcile(fr);
  await window.__frAutoDokuCompleteV168(fr);
  await frWorkspaceNext(fr);
  fr.pendingCompletion=false;frSave();
}

function frWorkspaceActivity(item){
  const entries=String(item.caseId||'')===String(frMobileCaseId())?state.caseData?.documentationEntries:frOnline()?window.__onlineCaseCache?.get(item.caseId)?.data?.documentationEntries:(window.caseRegistry||[]).find(c=>String(c.id)===String(item.caseId))?.state?.caseData?.documentationEntries;
  return (entries||[]).filter(e=>e?._autoDoku?.sourceModule==='deadline'&&String(e._autoDoku.sourceId)===String(item.fr.id)).sort((a,b)=>String(a._autoDoku.updatedAt||'').localeCompare(String(b._autoDoku.updatedAt||''))).map(e=>[fmtDE(e.date),e.detail,e.freeDetail].filter(Boolean).join(' · '));
}


const frWork = (() => {
  const workspaceShell="<header class=\"fd-header\"><div><h1>Fristen &amp; Wiedervorlagen</h1><p>Fälligkeiten erkennen. Rechtzeitig handeln.</p></div><div class=\"fd-header-actions\"><button type=\"button\" class=\"fd-button\" data-action=\"scan\"><i data-lucide=\"scan-text\" aria-hidden=\"true\"></i><span>Aus Dokument erkennen</span></button><button type=\"button\" class=\"fd-button fd-primary\" data-action=\"new\"><i data-lucide=\"plus\" aria-hidden=\"true\"></i><span>Neue Frist</span></button><button type=\"button\" class=\"fd-icon-button\" data-action=\"exit\" aria-label=\"Fristen schließen\"><i data-lucide=\"x\" aria-hidden=\"true\"></i></button></div></header>\n    <div class=\"fd-searchbar\"><label class=\"fd-search\"><i data-lucide=\"search\" aria-hidden=\"true\"></i><input id=\"fd-search\" type=\"search\" aria-label=\"Fristen durchsuchen\" placeholder=\"Titel, Institution, Notiz oder Fall suchen\"><button type=\"button\" class=\"fd-icon-button\" data-action=\"clear\" aria-label=\"Suche löschen\" hidden><i data-lucide=\"x\" aria-hidden=\"true\"></i></button></label><button type=\"button\" class=\"fd-button\" data-action=\"filter\"><i data-lucide=\"sliders-horizontal\" aria-hidden=\"true\"></i>Filter<span id=\"fd-filter-count\"></span></button></div>\n    <div id=\"fd-notice\" class=\"fd-notice\" role=\"status\" aria-live=\"polite\" hidden></div>\n    <div class=\"fd-layout\"><aside class=\"fd-sidebar\" aria-label=\"Fristen eingrenzen\"></aside><main class=\"fd-main\"><div class=\"fd-toolbar\"><div class=\"fd-status\" aria-label=\"Fristenstatus\"></div><button type=\"button\" class=\"fd-icon-button\" data-action=\"refresh\" aria-label=\"Fristen neu laden\" data-tooltip=\"Fristen neu laden\"><i data-lucide=\"refresh-cw\" aria-hidden=\"true\"></i></button></div><div class=\"fd-chips\"></div><div class=\"fd-result\"><span id=\"fd-result-count\" role=\"status\"></span><span class=\"fd-result-date\"></span></div><div class=\"fd-rows\"></div></main><aside class=\"fd-panel\" aria-label=\"Fristendetails\" hidden></aside></div>\n    <footer class=\"fd-footer\"><span><i data-lucide=\"flag\" aria-hidden=\"true\"></i><span id=\"fd-footer-context\">Alle Fälle</span></span><span><span id=\"fd-footer-status\"></span></span></footer>";
  let root=null;
  const $=s=>root.querySelector(s), $$=s=>[...root.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const iconData={"inbox":[["polyline",{"points":"22 12 16 12 14 15 10 15 8 12 2 12"}],["path",{"d":"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"}]],"calendar":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}]],"form":[["path",{"d":"M4 14h6"}],["path",{"d":"M4 2h10"}],["rect",{"x":"4","y":"18","width":"16","height":"4","rx":"1"}],["rect",{"x":"4","y":"6","width":"16","height":"4","rx":"1"}]],"chevron-down":[["path",{"d":"m6 9 6 6 6-6"}]],"text":[["path",{"d":"M21 5H3"}],["path",{"d":"M15 12H3"}],["path",{"d":"M17 19H3"}]],"circle-check":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]],"circle-alert":[["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"12","x2":"12","y1":"8","y2":"12"}],["line",{"x1":"12","x2":"12.01","y1":"16","y2":"16"}]],"layers":[["path",{"d":"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"}],["path",{"d":"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"}],["path",{"d":"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"}]],"flag":[["path",{"d":"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"}]],"scale":[["path",{"d":"M12 3v18"}],["path",{"d":"m19 8 3 8a5 5 0 0 1-6 0zV7"}],["path",{"d":"M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1"}],["path",{"d":"m5 8 3 8a5 5 0 0 1-6 0zV7"}],["path",{"d":"M7 21h10"}]],"link":[["path",{"d":"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"}],["path",{"d":"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"}]],"scan-text":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}],["path",{"d":"M7 8h8"}],["path",{"d":"M7 12h10"}],["path",{"d":"M7 16h6"}]],"history":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}],["path",{"d":"M12 7v5l4 2"}]],"lock-keyhole":[["circle",{"cx":"12","cy":"16","r":"1"}],["rect",{"x":"3","y":"10","width":"18","height":"12","rx":"2"}],["path",{"d":"M7 10V7a5 5 0 0 1 10 0v3"}]],"calendar-days":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 14h.01"}],["path",{"d":"M12 14h.01"}],["path",{"d":"M16 14h.01"}],["path",{"d":"M8 18h.01"}],["path",{"d":"M12 18h.01"}],["path",{"d":"M16 18h.01"}]],"square-check-big":[["path",{"d":"M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344"}],["path",{"d":"m9 11 3 3L22 4"}]],"chevron-right":[["path",{"d":"m9 18 6-6-6-6"}]],"calendar-range":[["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M16 2v4"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 2v4"}],["path",{"d":"M17 14h-6"}],["path",{"d":"M13 18H7"}],["path",{"d":"M7 14h.01"}],["path",{"d":"M17 18h.01"}]],"chevron-up":[["path",{"d":"m18 15-6-6-6 6"}]],"search":[["path",{"d":"m21 21-4.34-4.34"}],["circle",{"cx":"11","cy":"11","r":"8"}]],"rotate-ccw":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}]],"arrow-left":[["path",{"d":"m12 19-7-7 7-7"}],["path",{"d":"M19 12H5"}]],"list":[["path",{"d":"M3 5h.01"}],["path",{"d":"M3 12h.01"}],["path",{"d":"M3 19h.01"}],["path",{"d":"M8 5h13"}],["path",{"d":"M8 12h13"}],["path",{"d":"M8 19h13"}]],"plus":[["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],"folder-open":[["path",{"d":"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"}]],"check":[["path",{"d":"M20 6 9 17l-5-5"}]],"edit":[["path",{"d":"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"}],["path",{"d":"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"}]],"pencil":[["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}],["path",{"d":"m15 5 4 4"}]],"delete":[["path",{"d":"M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z"}],["path",{"d":"m12 9 6 6"}],["path",{"d":"m18 9-6 6"}]],"file-text":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M10 9H8"}],["path",{"d":"M16 13H8"}],["path",{"d":"M16 17H8"}]],"git-branch":[["path",{"d":"M15 6a9 9 0 0 0-9 9V3"}],["circle",{"cx":"18","cy":"6","r":"3"}],["circle",{"cx":"6","cy":"18","r":"3"}]],"notebook-pen":[["path",{"d":"M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"}],["path",{"d":"M2 6h4"}],["path",{"d":"M2 10h4"}],["path",{"d":"M2 14h4"}],["path",{"d":"M2 18h4"}],["path",{"d":"M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"}]],"calendar-plus":[["path",{"d":"M16 19h6"}],["path",{"d":"M16 2v4"}],["path",{"d":"M19 16v6"}],["path",{"d":"M21 12.598V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8.5"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 2v4"}]],"save":[["path",{"d":"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"}],["path",{"d":"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"}],["path",{"d":"M7 3v4a1 1 0 0 0 1 1h7"}]],"filter":[["path",{"d":"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"}]],"scan":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}]],"files":[["path",{"d":"M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8"}],["path",{"d":"M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z"}],["path",{"d":"M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1"}]],"upload":[["path",{"d":"M12 3v12"}],["path",{"d":"m17 8-5-5-5 5"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}]],"file":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}]],"sparkles":[["path",{"d":"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"}],["path",{"d":"M20 2v4"}],["path",{"d":"M22 4h-4"}],["circle",{"cx":"4","cy":"20","r":"2"}]],"file-search":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["circle",{"cx":"11.5","cy":"14.5","r":"2.5"}],["path",{"d":"M13.3 16.3 15 18"}]],"calendar-check":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}],["path",{"d":"m9 16 2 2 4-4"}]],"phone":[["path",{"d":"M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"}]],"panels-top-left":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M9 21V9"}]],"sliders-horizontal":[["path",{"d":"M10 5H3"}],["path",{"d":"M12 19H3"}],["path",{"d":"M14 3v4"}],["path",{"d":"M16 17v4"}],["path",{"d":"M21 12h-9"}],["path",{"d":"M21 19h-5"}],["path",{"d":"M21 5h-7"}],["path",{"d":"M8 10v4"}],["path",{"d":"M8 12H3"}]],"refresh-cw":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],"x":[["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],"repeat-2":[["path",{"d":"m2 9 3-3 3 3"}],["path",{"d":"M13 18H7a2 2 0 0 1-2-2V6"}],["path",{"d":"m22 15-3 3-3-3"}],["path",{"d":"M11 6h6a2 2 0 0 1 2 2v10"}]],"clock-3":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 6v6h4"}]],"trash-2":[["path",{"d":"M10 11v6"}],["path",{"d":"M14 11v6"}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"}],["path",{"d":"M3 6h18"}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"}]],"building-2":[["path",{"d":"M10 12h4"}],["path",{"d":"M10 8h4"}],["path",{"d":"M14 21v-3a2 2 0 0 0-4 0v3"}],["path",{"d":"M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"}],["path",{"d":"M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"}]]};
  const icon=name=>`<svg viewBox="0 0 24 24" data-lucide="${name}" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${(iconData[name]||iconData.flag).map(([tag,attrs])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'/>').join('')}</svg>`;
  const icons=()=>{for(const el of $$('[data-lucide]:not(svg)'))el.outerHTML=icon(el.dataset.lucide)};
  let today=isoOf(new Date());const dayMs=86400000;
  const parse=d=>d?new Date(d+'T12:00:00'):null;
  const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const date=d=>d?parse(d).toLocaleDateString('de-DE'):'Ohne Datum';
  const delta=d=>d?Math.round((parse(d)-parse(today))/dayMs):null;
  const shift=(d,n)=>{if(!d)return '';const x=parse(d);x.setDate(x.getDate()+n);return iso(x)};
  const intervalOptions=[['','Einmalig'],['weekly','Wöchentlich'],['biweekly','14-tägig'],['monthly','Monatlich'],['quarterly','Vierteljährlich'],['halfyear','Halbjährlich'],['yearly','Jährlich']];
  const categories=[['widerspruch','Widerspruch / Rechtsmittel'],['antrag','Antrag / Klage'],['anfangsbericht','Anfangs-/Erstbericht'],['vermoegensverzeichnis','Vermögensverzeichnis'],['jahresbericht','Jahresbericht'],['rechnungslegung','Rechnungslegung'],['verguetung','Vergütung / Abrechnung'],['ueberpruefung','Überprüfung / Verlängerung'],['genehmigung','Betreuungsgerichtliche Genehmigung'],['behoerde','Behörde / Sozialleistung'],['gesundheit','Gesundheit / Reha / Pflege'],['steuer','Steuer / Finanzamt'],['wiedervorlage','Wiedervorlage / interne Prüfung'],['sonstige','Sonstige Frist']];
  const dueOptions=[['all','Alle Termine'],['overdue','Überfällig'],['next7','Nächste 7 Tage'],['month','Rest dieses Monats'],['30','30 Tage'],['90','90 Tage'],['180','180 Tage'],['3650','10 Jahre']];
  const sourceOptions=[['all','Alle Fristen'],['own','Eigene Fristen'],['derived','Gesetzlich abgeleitet'],['debt','Schuldenregulierung'],['ki','Dokumentenerkennung']];
  let cases=[];
  const label=(arr,id)=>arr.find(x=>x[0]===id)?.[1]||id;
  const blank={caseId:'',title:'',category:'sonstige',institution:'',formName:'',baseDate:'',dueDate:'',interval:'',routing:'both',remindDays:0,priority:'normal',status:'open',source:'manual',note:'',kind:'own'};
  let items=[];
  const state={activeCase:'',scope:'all',due:'180',source:'all',category:'all',priority:'all',status:'open',query:'',selected:null,panel:'',draft:null,filter:null,confirm:'',files:[],scanStep:0,scanResults:[],collapsed:new Set(['up','later','derived']),dirty:false,busy:false,generation:0,baseline:'',snapshot:'',linkedToken:''};
  const design={density:'comfortable',detail:'side',appearance:'auto',width:'auto'};
  const caseOptions=()=>[['self','Dieser Fall · '+label(cases,state.activeCase)],['all','Alle Fälle'],...cases];
  const urgency=x=>{const n=delta(x.dueDate);return x.status==='done'?{key:'done',text:'Erledigt'}:n===null?{key:'later',text:'Ohne Datum'}:n<0?{key:'over',text:`${-n} ${n===-1?'Tag':'Tage'} überfällig`}:n===0?{key:'soon',text:'Heute fällig'}:n<=30?{key:'soon',text:`In ${n} ${n===1?'Tag':'Tagen'}`}:n<=90?{key:'up',text:`In ${n} Tagen`}:{key:'later',text:`In ${n} Tagen`}};
  const sourceText=x=>x.sourceModule==='goalDecisionPlanning'?'Wünsche und Bedarfe':x.kind==='derived'?'Gesetzlich abgeleitet':({manual:'Von Hand erfasst',inbox:'Posteingang',ki:'Dokumentenerkennung',debt:'Schuldenregulierung',derived:'Übernommener Vorschlag',goal:'Wünsche und Bedarfe'}[x.source]||'Eigene Frist');
  const hasCal=x=>['both','calendar'].includes(x.routing),hasTodo=x=>['both','todo'].includes(x.routing);
  const route=(cal,todo)=>cal&&todo?'both':cal?'calendar':todo?'todo':'none';
  const current=()=>items.find(x=>x.id===state.selected);
  function matches(x,f=state){
    if(f.scope==='self'&&x.caseId!==state.activeCase)return false;
    if(!['self','all'].includes(f.scope)&&x.caseId!==f.scope)return false;
    if(f.status!=='all'&&x.status!==f.status)return false;
    if(f.category!=='all'&&x.category!==f.category||f.priority!=='all'&&x.priority!==f.priority)return false;
    if(f.source==='own'&&!['own','retained'].includes(x.kind)||f.source==='derived'&&x.kind!=='derived'||f.source==='debt'&&x.source!=='debt'||f.source==='ki'&&x.source!=='ki')return false;
    const n=delta(x.dueDate);
    if(f.due==='overdue'&&(n===null||n>=0||x.status==='done'))return false;
    if(f.due==='next7'&&(n===null||n<0||n>7))return false;
    if(f.due==='month'&&(!x.dueDate||x.dueDate<today||x.dueDate>iso(new Date(new Date().getFullYear(),new Date().getMonth()+1,0))))return false;
    if(/^\d+$/.test(f.due)&&x.status!=='done'&&n!==null&&n>Number(f.due))return false;
    const q=String(f.query||'').trim().toLocaleLowerCase('de');
    return !q||[x.title,x.note,x.institution,x.formName,label(cases,x.caseId),label(categories,x.category)].join(' ').toLocaleLowerCase('de').includes(q);
  }
  const filtered=f=>items.filter(x=>matches(x,f)).sort((a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999'));
  const button=(action,text,ico='',className='',extra='')=>`<button type="${action==='save'?'submit':'button'}" class="fd-button ${className}" data-action="${action}" ${extra}>${ico?icon(ico):''}${text}</button>`;
  const countLabel=n=>`${n} ${n===1?'Frist':'Fristen'}`;
  function selectField(name,text,options,value,mode='form',extra=''){
    return `<label class="fd-field ${extra}"><span>${text}</span><span class="fd-select"><select id="${mode==='form'?'frF_'+(name==='caseId'?'case':name):'fd-'+mode+'-'+name}" name="${name}" data-mode="${mode}" aria-label="${text}">${options.map(([v,l])=>`<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(l)}</option>`).join('')}</select>${icon('chevron-down')}</span></label>`;
  }
  const inputField=(name,text,value,type='text',extra='')=>`<label class="fd-field ${extra}"><span>${text}</span><input id="frF_${name}" name="${name}" data-mode="form" type="${type}" value="${esc(value)}" ${name==='remindDays'?'min="0" max="365" step="1"':''}></label>`;
  function tell(text,tone='success'){const notice=$('#fd-notice');notice.dataset.tone=tone;notice.innerHTML=`<span>${icon(tone==='success'?'circle-check':'circle-alert')}<span>${esc(text)}</span></span><button type="button" class="fd-icon-button" data-action="dismiss" aria-label="Hinweis schließen">${icon('x')}</button>`;notice.hidden=false;icons()}
  function renderSide(){
    $('.fd-sidebar').innerHTML=`<section><div class="fd-side-heading"><h3>Mein Überblick</h3><button type="button" class="fd-icon-button fd-quiet" data-action="reset" aria-label="Alle Filter zurücksetzen" data-tooltip="Alle Filter zurücksetzen">${icon('rotate-ccw')}</button></div>${selectField('scope','Fall auswählen',caseOptions(),state.scope,'side')}${selectField('due','Zeitraum',dueOptions,state.due,'side')}${/^\d+$/.test(state.due)?'<p class="fd-help">Überfällige eingeschlossen</p>':''}</section><section><h3>Herkunft</h3><nav class="fd-side-nav" aria-label="Herkunft filtern">${sourceOptions.map(([v,t],i)=>{const count=items.filter(x=>matches(x,{...state,source:v})).length;return `<button type="button" data-source="${v}" aria-pressed="${v===state.source}" aria-label="${esc(t)}: ${countLabel(count)}">${icon(['layers','flag','scale','link','scan-text'][i])}<span class="fd-source-label">${esc(t)}</span><span class="fd-source-count ${count?'':'fd-source-empty'}" aria-hidden="true">${count}</span></button>`}).join('')}</nav></section><section>${selectField('category','Kategorie',[['all','Alle Kategorien'],...categories],state.category,'side')}${selectField('priority','Priorität',[['all','Alle Prioritäten'],['normal','Normal'],['high','Hoch']],state.priority,'side')}</section><section><div class="fd-side-note">${icon('history')}<span>Erinnerungen vor Fristablauf erscheinen in den Aufgaben.</span></div></section>`;
  }
  function row(x){const u=urgency(x),isDerived=x.kind==='derived',done=x.status==='done',ico=done?'circle-check':isDerived?'scale':x.source==='debt'?'link':'flag',title=x.title||label(categories,x.category);
    const routingLabel=[hasCal(x)?'Kalendereintrag':'',hasTodo(x)?'Aufgabeneintrag':''].filter(Boolean).join(' und ');
    return `<article class="fd-row ${done?'fd-done':''} ${state.selected===x.id?'fd-selected':''}" data-row="${esc(x.id)}"><span class="fd-marker fd-${u.key}">${icon(ico)}</span><button type="button" class="fd-open" data-open="${esc(x.id)}" aria-label="Details: ${esc(title)}"><span class="fd-title">${esc(title)}</span><span class="fd-context"><span class="fd-case">${esc(label(cases,x.caseId))}</span><span>${esc(label(categories,x.category))}</span></span>${x.institution?`<span class="fd-subtitle">${esc(x.institution)}</span>`:''}<span class="fd-row-meta">${x.linkSyncError||x.pendingCompletion?`<span class="fd-danger">${icon('circle-alert')}Abgleich ausstehend</span>`:''}${x.priority==='high'&&!done?`<span class="fd-danger">${icon('circle-alert')}Hohe Priorität</span>`:''}${!done&&x.dueDate&&x.remindDays&&hasTodo(x)?`<span>${icon('history')}${x.remindDays} ${Number(x.remindDays)===1?'Tag':'Tage'} vorher</span>`:''}${x.interval?`<span>${icon('repeat-2')}${esc(label(intervalOptions,x.interval))}</span>`:''}${x.source==='debt'?`<span>${icon('lock-keyhole')}Schuldenregulierung</span>`:isDerived?`<span>${icon('scale')}Vorschlag</span>`:!done&&x.dueDate?`<span role="img" aria-label="${routingLabel||'Nur Fristenliste'}" data-tooltip="${routingLabel||'Nur Fristenliste'}">${hasCal(x)?icon('calendar-days'):''}${hasTodo(x)?icon('square-check-big'):''}${x.routing==='none'?'Nur Fristenliste':''}</span>`:''}</span></button><div class="fd-row-side">${x.dueDate?`<time datetime="${x.dueDate}">${date(x.dueDate)}</time>`:''}<span class="fd-badge fd-${u.key}">${esc(u.text)}</span><button type="button" class="fd-icon-button" data-open="${esc(x.id)}" aria-label="${esc(title)} öffnen">${icon('chevron-right')}</button></div></article>`;
  }
  function drawRows(){
    const list=filtered(state),groups=[['over','Überfällig','circle-alert'],['soon','In den nächsten 30 Tagen','clock-3'],['up','In 31–90 Tagen','calendar-days'],['later','Später / ohne Datum','calendar-range'],['derived','Gesetzlich abgeleitet','scale'],['done','Erledigt','circle-check']];
    const key=x=>x.status==='done'?'done':x.kind==='derived'?'derived':urgency(x).key;
    $('.fd-rows').innerHTML=list.length?groups.map(([k,t,ico])=>{const rows=list.filter(x=>key(x)===k);return rows.length?`<section class="fd-group"><button type="button" class="fd-group-head fd-${k}" data-group="${k}" aria-expanded="${!state.collapsed.has(k)}" aria-controls="fd-group-${k}">${icon(ico)}<span>${t}</span><span>${rows.length}</span>${icon(state.collapsed.has(k)?'chevron-down':'chevron-up')}</button><div id="fd-group-${k}" ${state.collapsed.has(k)?'hidden':''}>${k==='derived'?'<p class="fd-derived-intro">Aus Betreuungsdaten vorgeschlagen. Vor der Übernahme prüfen.</p>':''}${rows.map(row).join('')}</div></section>`:''}).join(''):`<div class="fd-empty">${icon('search')}<h2>Keine passenden Fristen</h2><p>Ändern Sie die Suche oder die gewählten Filter.</p>${button('reset','Filter zurücksetzen','rotate-ccw')}</div>`;
    $('#fd-result-count').textContent=`${list.length} ${list.length===1?'Frist':'Fristen'} · nach Fälligkeit`;
    $('.fd-status').innerHTML=[['open','Offen'],['done','Erledigt'],['all','Alle']].map(([v,t])=>`<button type="button" data-status="${v}" aria-pressed="${v===state.status}">${t}<span>${items.filter(x=>matches(x,{...state,status:v})).length}</span></button>`).join('');
    const chips=[];
    for(const [k,opts] of [['scope',caseOptions()],['due',dueOptions],['source',sourceOptions],['category',[['all','Alle Kategorien'],...categories]],['priority',[['all','Alle Prioritäten'],['high','Hoch'],['normal','Normal']]]])if(state[k]!=='all')chips.push(`<button type="button" class="fd-chip" data-reset="${k}" aria-label="Filter ${esc(label(opts,state[k]))} entfernen">${esc(label(opts,state[k]))}${icon('x')}</button>`);
    $('.fd-chips').innerHTML=chips.join('');$('#fd-filter-count').textContent=chips.length?String(chips.length):'';
    $('#fd-footer-context').textContent=label(caseOptions(),state.scope);$('[data-action=clear]').hidden=!state.query;
    icons();
  }
  function render(){if(!root?.isConnected)return;syncData();frScope=state.scope;frSuche=state.query;renderSide();drawRows();if(!['form','scan','filter'].includes(state.panel)||!$('.fd-panel-head')||root.dataset.panel!==state.panel)renderPanel()}
  function panelShell(title,sub,content,actions=''){
    return `<div class="fd-panel-head"><button type="button" class="fd-icon-button fd-quiet" data-action="back" aria-label="Zur Fristenliste">${icon('arrow-left')}</button><div><h2>${title}</h2><small>${esc(sub)}</small></div><button type="button" class="fd-icon-button fd-quiet" data-action="close" aria-label="Detailansicht schließen">${icon('x')}</button></div>${content}${actions?`<div class="fd-panel-actions">${actions}</div>`:''}`;
  }
  function dt(ico,title,value,wide=false){return `<div ${wide?'class="fd-wide"':''}><dt>${icon(ico)}<span>${title}</span></dt><dd>${esc(value||'Nicht angegeben')}</dd></div>`}
  function routes(x){
    if(x.kind==='retained')return `<div class="fd-info">${icon('flag')}<span>Nach der Falllöschung als eigenständige Frist erhalten. Datum, Wiederholung und Status können ohne Fallzuordnung bearbeitet werden. Separat behaltene Termine und Wiedervorlagen bleiben unabhängig bestehen.</span></div>`;
    if(x.linkSyncError||x.pendingCompletion)return `<div class="fd-info fd-sync-error" role="alert">${icon('circle-alert')}<span>${esc(x.linkSyncError||'Der Abschluss ist noch unvollständig.')} Bitte den Abgleich erneut versuchen.</span></div>`;
    if(x.kind==='derived')return `<div class="fd-info">${icon('scale')}<span>Dieser Vorschlag ist noch nicht als eigene Frist gespeichert und hat keinen Kalender- oder Aufgabeneintrag.</span></div>`;
    if(x.status==='done')return `<div class="fd-info">${icon('circle-check')}<span>Erledigt. Die verknüpften Kalender- und Aufgabeneinträge sind entfernt.</span></div>`;
    const cal=hasCal(x),todo=hasTodo(x),due=x.dueDate;
    return `${cal?`<div class="fd-flow">${icon('calendar-days')}<div>Kalender<small>${due?date(due)+' · 09:00–09:30 Uhr · rot markiert':'Wird eingetragen, sobald ein Datum feststeht.'}</small></div></div>`:''}${todo?`<div class="fd-flow">${icon(x.remindDays?'history':'square-check-big')}<div>${x.remindDays?'Erinnerung vor Fristablauf':'Aufgabe am Fristtag'}<small>${due?date(shift(due,-Number(x.remindDays)))+(x.remindDays?' · '+x.remindDays+(Number(x.remindDays)===1?' Tag vorher':' Tage vorher'):''):'Wird eingetragen, sobald ein Datum feststeht.'}</small></div></div>`:''}${!cal&&!todo?`<div class="fd-flow">${icon('list')}<div>Nur in der Fristenliste<small>Kein Eintrag in Kalender oder Aufgaben.</small></div></div>`:''}`;
  }
  function detail(x){
    if(!x)return '';
    const u=urgency(x),debt=x.source==='debt',derived=x.kind==='derived';
    const needsSync=!!(x.linkSyncError||x.pendingCompletion);
    let actions=derived?button(x.caseId===state.activeCase?'adopt':'open-case',x.caseId===state.activeCase?'Als eigene Frist übernehmen':'Fall öffnen zum Übernehmen',x.caseId===state.activeCase?'plus':'folder-open','fd-primary'):debt?button('route-cal',hasCal(x)?'Kalender an':'Kalender aus','calendar-days',hasCal(x)&&!needsSync?'fd-primary':'',`aria-pressed="${hasCal(x)}"`)+button('route-todo',hasTodo(x)?'Aufgabe an':'Aufgabe aus','square-check-big',hasTodo(x)&&!needsSync?'fd-primary':'',`aria-pressed="${hasTodo(x)}"`):(needsSync?'':button('complete',x.status==='done'?'Wieder öffnen':'Erledigen',x.status==='done'?'rotate-ccw':'check','fd-primary'))+button('edit','Bearbeiten','pencil')+button('delete','Löschen','trash-2','fd-danger');
    if(x.kind==='retained')actions=button('edit-retained','Frist bearbeiten','pencil','fd-primary');
    if(needsSync)actions=button('retry-sync','Abgleich wiederholen','refresh-cw','fd-primary')+actions;
    return panelShell(derived?'Fristenvorschlag':debt?'Verknüpfte Frist':'Fristendetails',label(cases,x.caseId),`<div class="fd-panel-body"><span class="fd-badge fd-${u.key}">${icon(derived?'scale':x.status==='done'?'circle-check':'flag')}${derived?'Vorschlag · ':''}${esc(u.text)}</span><h2>${esc(x.title||label(categories,x.category))}</h2><p>${esc(label(categories,x.category))}</p><dl class="fd-detail-grid">${dt('calendar-days','Fällig am',date(x.dueDate))}${dt('circle-alert','Priorität',x.priority==='high'?'Hoch':'Normal')}${dt('building-2','Institution / Gegenüber',x.institution,true)}${dt('file-text','Formular / Verfahren',x.formName)}${dt('calendar','Auslöse-/Bescheiddatum',x.baseDate?date(x.baseDate):'Nicht angegeben')}${dt('repeat-2','Wiederholung',label(intervalOptions,x.interval))}${dt('git-branch','Herkunft',sourceText(x))}</dl><section><h3>Kalender &amp; Aufgaben</h3>${routes(x)}</section><section><h3>Notiz</h3><div class="fd-note">${esc(x.note||'Keine Notiz hinterlegt.')}</div></section>${debt?`<div class="fd-info">${icon('lock-keyhole')}<span>Inhalt und Datum werden in der Schuldenregulierung gepflegt. Hier steuern Sie die Einträge in Kalender und Aufgaben.</span></div>`:''}${x.interval&&x.dueDate&&!['derived','retained'].includes(x.kind)&&x.status==='open'?`<div class="fd-info">${icon('repeat-2')}<span>Beim Erledigen wird die nächste offene Frist für den ${date(isoOf(frNextDue(x)))} angelegt.</span></div>`:''}${x.activity?.length?`<section style="margin-top:22px"><h3>Automatische Falldokumentation</h3><div class="fd-flow">${icon('notebook-pen')}<div>${esc(x.activity.at(-1))}<small>Vermerk in der Fallchronik</small></div></div></section>`:''}${state.confirm==='delete'?`<div class="fd-confirm"><p>Frist und verknüpfte Kalender-/Aufgabeneinträge löschen?</p><div class="fd-confirm-actions">${button('cancel-delete','Behalten')}${button('confirm-delete','Frist löschen','trash-2','fd-danger')}</div></div>`:''}</div>`,actions);
  }
  function advance(value,type){if(!value||!type)return '';const d=parse(value);if(type==='weekly'||type==='biweekly')return shift(value,type==='weekly'?7:14);const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+({monthly:1,quarterly:3,halfyear:6,yearly:12}[type]||0));const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));return iso(d)}
  function formView(){
    const d=state.draft;
    const content=`<form id="fd-editor" class="fr-editor" novalidate><input id="frF_routing" type="hidden" value="${d.routing}"><div class="fd-panel-body"><div class="fd-form-error" role="alert" hidden></div><section class="fd-form-section"><h3>Frist</h3><div class="fd-form-grid">${d.id?`<label class="fd-field fd-wide"><span>Fall</span><input aria-label="Fall" value="${esc(label(cases,d.caseId))}" readonly></label>`:selectField('caseId','Fall',cases,d.caseId,'form','fd-wide')}${inputField('title','Titel',d.title,'text','fd-wide')}${selectField('category','Kategorie',categories,d.category,'form','fd-wide')}${inputField('formName','Formular / Verfahren',d.formName,'text','fd-wide')}<label class="fd-field fd-wide"><span>Institution / Gegenüber</span><input id="frF_institution" data-combo="sd_institution" name="institution" data-mode="form" list="fd-institutions" value="${esc(d.institution)}" autocomplete="off"></label><datalist id="fd-institutions">${[...new Set(items.map(x=>x.institution).filter(Boolean))].map(x=>`<option>${esc(x)}</option>`).join('')}</datalist></div></section><section class="fd-form-section"><h3>Datum &amp; Wiederholung</h3><div class="fd-form-grid">${inputField('baseDate','Auslöse-/Bescheiddatum',d.baseDate,'date')}${inputField('dueDate','Fällig am',d.dueDate,'date')}<div class="fd-wide">${button('plus30','30 Tage ab Bescheiddatum','calendar-plus','fd-quiet')}<p class="fd-help">Trägt ein Datum ein. Der konkrete Fristablauf kann abweichen.</p></div>${selectField('interval','Wiederholung',intervalOptions,d.interval,'form','fd-wide')}</div></section><section class="fd-form-section"><h3>Kalender &amp; Aufgaben</h3><div class="fd-routing"><label><input type="checkbox" data-route="calendar" ${hasCal(d)?'checked':''}>${icon('calendar-days')}Kalender</label><label><input type="checkbox" data-route="todo" ${hasTodo(d)?'checked':''}>${icon('square-check-big')}Aufgabe</label></div><div class="fd-form-grid" style="margin-top:16px">${inputField('remindDays','Erinnerung vor Fristablauf',d.remindDays,'number','fd-wide')}<p class="fd-help fd-wide">Vorlauf in Tagen: 0 = am Fristtag · bis zu 365 Tage vorher. Die Erinnerung erscheint als Aufgabe.</p></div><div class="fd-form-preview">${routes(d)}</div></section><section class="fd-form-section"><h3>Einordnung</h3><div class="fd-form-grid">${selectField('priority','Priorität',[['normal','Normal'],['high','Hoch']],d.priority)}${selectField('status','Status',[['offen','Offen'],['erledigt','Erledigt']],d.status==='done'?'erledigt':'offen')}<label class="fd-field fd-wide"><span>Notiz</span><textarea id="frF_note" name="note" data-mode="form" placeholder="Interne Notiz, Aktenzeichen, Bearbeitungshinweise …">${esc(d.note)}</textarea></label></div></section></div><div class="fd-panel-actions">${button('close','Abbrechen')}${button('save','Frist speichern','check','fd-primary')}</div></form>`;
    return panelShell(d.id?'Frist bearbeiten':'Neue Frist',label(cases,d.caseId),content);
  }
  function filterView(){const f=state.filter;return panelShell('Fristen filtern','Auswahl für die Fristenliste',`<div class="fd-panel-body"><div class="fd-filter-grid">${selectField('scope','Fall',caseOptions(),f.scope,'filter','fd-wide')}${selectField('due','Fälligkeit',dueOptions,f.due,'filter','fd-wide')}<p class="fd-help fd-wide">Bei 30, 90 oder 180 Tagen sowie 10 Jahren sind überfällige Fristen eingeschlossen.</p>${selectField('category','Kategorie',[['all','Alle Kategorien'],...categories],f.category,'filter','fd-wide')}${selectField('priority','Priorität',[['all','Alle Prioritäten'],['high','Hoch'],['normal','Normal']],f.priority,'filter')}${selectField('status','Status',[['open','Offen'],['done','Erledigt'],['all','Alle']],f.status,'filter')}${selectField('source','Herkunft',sourceOptions,f.source,'filter','fd-wide')}</div>${f.query?`<div class="fd-info">${icon('search')}<span>Suche: ${esc(f.query)}</span></div>`:''}</div>`,button('reset-draft','Zurücksetzen','rotate-ccw')+button('apply-filter',`${countLabel(filtered(f).length)} anzeigen`,'check','fd-primary'))}
  function scanView(){
    const steps=`<div class="fd-steps" aria-label="Dokumentenerkennung">${['Dokumente','Prüfen','Übernehmen'].map((t,i)=>`<span ${state.scanStep===i?'aria-current="step"':''}>${i+1}. ${t}${i<2?icon('chevron-right'):''}</span>`).join('')}</div>`;
    let body=steps,actions='';
    if(state.scanStep===0){body+=`${selectField('scanCase','Fristen anlegen für',cases,state.scanCase||state.activeCase,'scan')}<div class="fd-drop" style="margin-top:18px">${icon('files')}<strong>Dokumente hinzufügen</strong><p>PDF, Bild oder Text · mehrere Dateien möglich</p>${button('pick-files','Dateien auswählen','upload')}<input id="fd-upload" type="file" multiple accept="image/*,application/pdf,.pdf,.png,.jpg,.jpeg,.tif,.tiff,.txt" hidden><p>oder hier ablegen</p></div><div class="fd-files">${state.files.map((f,i)=>`<div class="fd-file">${icon('file-text')}<span>${esc(f.name)}</span><button type="button" class="fd-icon-button" data-file-remove="${i}" aria-label="${esc(f.name)} entfernen">${icon('x')}</button></div>`).join('')}</div><div class="fd-info">${icon('scan-text')}<span>${state.scanTargetLocked?'Ein Teil der Übernahme ist bereits gespeichert. Dokumente und Zielfall bleiben für diesen Vorgang festgelegt. Setzen Sie die Prüfung fort, um den Abgleich erneut zu versuchen.':'Die Texterkennung liest die ausgewählten Dokumente. Anschließend prüfen Sie die erkannten Fristen vor der Übernahme.'}</span></div>`;actions=button('close','Abbrechen')+button('analyze',state.scanResults.length?'Prüfung fortsetzen':'Erkennung starten','sparkles','fd-primary',state.files.length?'':'disabled');}
    else if(state.scanStep===1){body+=`<p class="fd-help">Erkannte Angaben · Datum und Zuordnung vor der Übernahme prüfen.</p>${state.scanResults.map((r,i)=>`<section class="fd-scan-result"><label><input type="checkbox" data-scan-check="${i}" ${r.selected?'checked':''}><span>${esc(r.title)}</span></label><div class="fd-form-grid"><label class="fd-field fd-wide"><span>Titel</span><input data-scan-field="title" data-index="${i}" value="${esc(r.title)}"></label><label class="fd-field fd-wide"><span>Kategorie</span><span class="fd-select"><select data-scan-field="category" data-index="${i}">${categories.map(([v,t])=>`<option value="${v}" ${r.category===v?'selected':''}>${t}</option>`).join('')}</select>${icon('chevron-down')}</span></label><label class="fd-field"><span>Bescheiddatum</span><input type="date" data-scan-field="baseDate" data-index="${i}" value="${r.baseDate}"></label><label class="fd-field"><span>Fällig am</span><input type="date" data-scan-field="dueDate" data-index="${i}" value="${r.dueDate}"></label><label class="fd-field fd-wide"><span>Institution / Gegenüber</span><input data-scan-field="institution" data-index="${i}" value="${esc(r.institution)}"></label><label class="fd-field fd-wide"><span>Notiz</span><textarea data-scan-field="note" data-index="${i}">${esc(r.note)}</textarea></label></div><div class="fd-source-quote">${icon('file-search')}<span>${esc(state.scanText?state.scanText.slice(0,700):'Ergebnis aus den ausgewählten Dokumenten')}</span></div></section>`).join('')}<div class="fd-info">${icon('calendar-check')}<span>Die Auswahl wird für ${esc(label(cases,state.scanCase||state.activeCase))} als eigene Frist mit hoher Priorität sowie Kalender- und Aufgabeneintrag angelegt.</span></div>`;actions=button('scan-back','Zurück','arrow-left')+button('import-scan',`${countLabel(state.scanResults.filter(x=>x.selected).length)} übernehmen`,'check','fd-primary',state.scanResults.some(x=>x.selected)?'':'disabled');}
    else{body+=`<div class="fd-empty">${icon('circle-check')}<h2>Übernommen</h2><p>Die ausgewählten Fristen sind gespeichert und mit Kalender und Aufgaben abgeglichen.</p></div>`;actions=button('show-import','Frist ansehen','flag','fd-primary')+button('scan-again','Weitere Dokumente','files');}
    return panelShell('Fristen aus Dokument erkennen','Texterkennung & KI',`<div class="fd-panel-body">${body}</div>`,actions);
  }
  function renderPanel(){
    captureForm();
    if(state.panel==='detail'&&!current()){state.panel='';state.selected=null;}const p=$('.fd-panel'),open=!!state.panel;
    root.dataset.panel=state.panel;root.dataset.mobileScreen=(state.panel||'list')+(state.confirm?':'+state.confirm:'')+(state.panel==='scan'?':'+state.scanStep:'');
    p.hidden=!open;$('.fd-layout').classList.toggle('fd-has-panel',open);
    p.innerHTML=!open?'':state.panel==='detail'?detail(current()):state.panel==='form'?formView():state.panel==='filter'?filterView():scanView();if(open)p.setAttribute('aria-label',$('.fd-panel-head h2').textContent);if(state.panel==='scan'&&state.scanTargetLocked)for(const el of $$('#fd-scan-scanCase,#fd-upload,[data-action=pick-files],[data-file-remove]'))el.disabled=true;if(state.panel==='form'){$('#fd-editor').dataset.gdpLinkedToken=state.linkedToken||'';updateFormPreview();}icons();
  }
  function openPanel(mode){state.panel=mode;state.confirm='';$('.fd-panel').replaceChildren();if($('#fd-notice').dataset.tone!=='error')$('#fd-notice').hidden=true;render();focusPanel()}
  function focusPanel(){const head=$('.fd-panel-head');if(!head)return;head.querySelector('button').focus({preventScroll:true});if(root.clientWidth<=880||design.detail==='full')head.scrollIntoView({block:'nearest'})}
  function closePanel(){return leave(()=>{const id=state.selected;releaseDraft();state.panel='';state.selected=null;state.confirm='';state.pending=null;render();const target=$$('[data-open]').find(el=>el.dataset.open===id&&el.getClientRects().length)||$('[data-action=new]');target?.focus({preventScroll:true});if(root.clientWidth<=880)target?.scrollIntoView({block:'nearest'})})}
  function startForm(x){$('.fd-panel').replaceChildren();state.draft=x?{...x}:{...blank,caseId:['all','self'].includes(state.scope)?state.activeCase:state.scope};state.baseline=x?JSON.stringify(x._raw||null):'';state.snapshot=JSON.stringify(draftFields(state.draft));state.dirty=false;frEditing=x?.nativeId||'__new';frEditCaseId=x?.caseId||null;openPanel('form')}
  function updateFormPreview(){const d=state.draft;if(!d)return;$('.fd-form-preview').innerHTML=routes(d);$('#frF_routing').value=d.routing;$('[name=remindDays]').disabled=!hasTodo(d)||d.status==='done';$('.fd-panel-head small').textContent=label(cases,d.caseId);icons()}
  function reset(){Object.assign(state,{scope:'all',due:'all',category:'all',source:'all',priority:'all',status:'open',query:''});$('#fd-search').value='';render()}
  function bindEvents(){
  root.addEventListener('focusin',e=>{if(e.target.matches('#fd-editor input,#fd-editor select,#fd-editor textarea,[data-scan-field],[data-scan-check]'))state.editFocus=e.target;if(e.target.closest('#fd-editor')&&state.draft){captureForm();updateFormPreview()}});
  root.addEventListener('input',e=>{
    const t=e.target;
    if(t.id==='frF_routing'){captureForm();updateFormPreview();return}
    if(t.id==='fd-search'){state.query=t.value;if(state.query)state.collapsed.clear();drawRows();renderSide();if(state.panel==='filter'){state.filter.query=t.value;renderPanel()}icons();return}
    if(t.dataset.mode==='form'){state.draft[t.name]=t.name==='remindDays'?Number(t.value):t.name==='status'?(t.value==='erledigt'?'done':'open'):t.value;state.dirty=true;if(t.name==='baseDate'&&t.value&&!state.draft.dueDate){state.draft.dueDate=shift(t.value,30);$('[name=dueDate]').value=state.draft.dueDate}updateFormPreview();if(t.name==='title'||t.name==='dueDate')$('.fd-form-error').hidden=true;}
    if(t.dataset.scanField){const r=state.scanResults[Number(t.dataset.index)];r[t.dataset.scanField]=t.value;if(t.dataset.scanField==='title')t.closest('.fd-scan-result').querySelector(':scope > label span').textContent=t.value||'Ohne Titel';}
  });
  root.addEventListener('change',e=>{
    const t=e.target;
    if(t.dataset.mode==='side'){state[t.name]=t.value;state.collapsed.clear();render();return}
    if(t.dataset.mode==='filter'){state.filter[t.name]=t.value;const b=$('[data-action=apply-filter]');b.innerHTML=icon('check')+countLabel(filtered(state.filter).length)+' anzeigen';icons();return}
    if(t.dataset.mode==='scan'&&!state.scanTargetLocked)state.scanCase=t.value;
    if(t.dataset.route){const d=state.draft;d.routing=route($('[data-route=calendar]').checked,$('[data-route=todo]').checked);state.dirty=true;updateFormPreview()}
    if(t.id==='fd-upload'&&!state.scanTargetLocked){state.files.push(...t.files);state.scanResults=[];renderPanel()}
    if(t.dataset.scanCheck!==undefined){state.scanResults[Number(t.dataset.scanCheck)].selected=t.checked;const n=state.scanResults.filter(x=>x.selected).length,b=$('[data-action=import-scan]');b.disabled=!n;b.innerHTML=icon('check')+countLabel(n)+' übernehmen';icons()}
  });
  root.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='fd-editor')save()});
  root.addEventListener('click',e=>{
    const t=e.target.closest('button');if(!t||t.disabled||state.busy)return;
    if(t.dataset.open)return leave(()=>{releaseDraft();state.selected=t.dataset.open;openPanel('detail')});
    if(t.dataset.group){const k=t.dataset.group;state.collapsed.has(k)?state.collapsed.delete(k):state.collapsed.add(k);drawRows();return}
    if(t.dataset.status){state.status=t.dataset.status;render();return}
    if(t.dataset.source){state.source=t.dataset.source;state.collapsed.clear();render();return}
    if(t.dataset.reset){state[t.dataset.reset]='all';render();return}
    if(t.dataset.fileRemove!==undefined&&!state.scanTargetLocked){state.files.splice(Number(t.dataset.fileRemove),1);state.scanResults=[];renderPanel();return}
    const a=t.dataset.action,x=current();
    if(['new','scan','filter'].includes(a))return leave(()=>{
      releaseDraft();state.pending=null;state.confirm='';
      if(a==='new'){state.selected=null;startForm()}
      else if(a==='filter'){state.filter={...state};openPanel('filter')}
      else{state.files=[];state.scanResults=[];state.scanStep=0;state.scanCase=['all','self'].includes(state.scope)?state.activeCase:state.scope;state.scanTargetLocked=false;openPanel('scan')}
    });
    switch(a){
      case 'edit-retained':if(x?.kind==='retained')leave(()=>run(()=>frOpenRetainedDeadline(x.nativeId)));break;
      case 'edit':if(x&&x.source!=='debt'&&!['derived','retained'].includes(x.kind))startForm(x);break;
      case 'apply-filter':for(const k of ['scope','due','category','source','priority','status','query'])state[k]=state.filter[k];$('#fd-search').value=state.query;state.collapsed.clear();state.panel='';render();break;
      case 'reset-draft':Object.assign(state.filter,{scope:'all',due:'all',category:'all',source:'all',priority:'all',status:'open',query:''});renderPanel();break;
      case 'clear':state.query='';$('#fd-search').value='';drawRows();renderSide();if(state.panel==='filter'){state.filter.query='';renderPanel()}icons();$('#fd-search').focus();break;
      case 'reset':reset();break;
      case 'refresh':open();break;
      case 'exit':window.closeModal();break;
      case 'close':case 'back':closePanel();break;
      case 'dismiss':$('#fd-notice').hidden=true;break;
      case 'keep-edit':state.pending=null;state.confirm='';renderDiscard();break;
      case 'discard':{const pending=state.pending;state.pending=null;releaseDraft();if(pending)pending();else closePanel();break}
      case 'save':if(t.type!=='submit')save();break;
      case 'retry-sync':if(x)retry(x);break;
      case 'plus30':if(!state.draft.baseDate){$('.fd-form-error').hidden=false;$('.fd-form-error').textContent='Bitte zuerst ein Bescheiddatum eintragen.';$('[name=baseDate]').focus();break}state.draft.dueDate=shift(state.draft.baseDate,30);state.dirty=true;$('[name=dueDate]').value=state.draft.dueDate;$('.fd-form-error').hidden=true;$('.fd-form-preview').innerHTML=routes(state.draft);icons();break;
      case 'complete':if(x&&x.kind!=='derived'&&x.source!=='debt')changeStatus(x);break;
      case 'delete':state.confirm='delete';renderPanel();$('.fd-confirm')?.scrollIntoView({block:'nearest'});break;
      case 'cancel-delete':state.confirm='';renderPanel();break;
      case 'confirm-delete':if(x&&x.kind!=='derived'&&x.source!=='debt')remove(x);break;
      case 'route-cal':case 'route-todo':if(x?.source==='debt')changeRoute(x,a==='route-cal'?'calendar':'todo');break;
      case 'open-case':if(x)openCase(x);break;
      case 'adopt':if(x?.kind==='derived')adopt(x);break;
      case 'pick-files':$('#fd-upload').click();break;
      case 'analyze':analyze();break;
      case 'scan-back':state.scanStep=0;renderPanel();break;
      case 'import-scan':importScan();break;
      case 'show-import':state.selected=state.importedId;openPanel('detail');break;
      case 'scan-again':state.files=[];state.scanResults=[];state.scanStep=0;state.scanTargetLocked=false;renderPanel();focusPanel();break;
    }
  });
  root.addEventListener('keydown',e=>{if(e.key==='Escape'&&state.panel){e.preventDefault();e.stopImmediatePropagation();if(state.confirm){state.pending=null;state.confirm='';if($('.fd-discard-confirm'))renderDiscard();else renderPanel()}else closePanel()}},true);
  root.addEventListener('dragover',e=>{const d=e.target.closest('.fd-drop');if(d){e.preventDefault();d.classList.add('fd-drag-over')}});
  root.addEventListener('dragleave',e=>e.target.closest('.fd-drop')?.classList.remove('fd-drag-over'));
  root.addEventListener('drop',e=>{if(e.target.closest('.fd-drop')){e.preventDefault();if(state.busy||state.scanTargetLocked)return;state.files.push(...e.dataTransfer.files);state.scanResults=[];renderPanel()}});
  }
  function syncData(){
    today=iso(new Date());state.activeCase=frMobileCaseId();
    const rows=frMobileItems(),known=new Map();
    if(!frOnline()&&window.__demoModus)for(const c of window.caseRegistry||[]){if(c.archived||String(c.id)===String(state.activeCase))continue;for(const fr of c.state?.caseData?.fristen||[])rows.push({caseId:String(c.id),caseLabel:c.label,key:'own:'+c.id+':'+fr.id,kind:'own',fr})}
    if(frOnline()&&window.__onlineCaseCache)for(const [id,c] of window.__onlineCaseCache)known.set(String(id),frCaseDisplay(c));
    if(!frOnline()&&window.__demoModus)for(const c of window.caseRegistry||[])if(!c.archived)known.set(String(c.id),c.label||'Unbenannter Fall');
    for(const row of rows)if(!known.has(String(row.caseId)))known.set(String(row.caseId),row.caseLabel||frCaseLabel()||'Aktueller Fall');
    if(!known.has(state.activeCase))known.set(state.activeCase,frCaseLabel()||'Aktueller Fall');
    cases=[...known].sort((a,b)=>a[1].localeCompare(b[1],'de'));
    items=rows.map(it=>({...normFrist(it.fr),id:it.key,nativeId:it.fr.id,caseId:String(it.caseId||''),kind:it.kind,status:it.fr.status==='erledigt'?'done':'open',source:it.fr.source==='schuldenregulierung'?'debt':it.fr.source,remindDays:it.fr.remindDays||0,routing:it.kind==='derived'?'none':it.fr.routing||'both',activity:frWorkspaceActivity(it),_entry:it,_raw:it.fr}));
    $('.fd-result-date').textContent=new Date().toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'long',year:'numeric'});
    $('#fd-footer-status').textContent=window.__demoModus?'Demo-Modus':frOnline()?'Mit Online-Speicher verbunden':'In dieser Software gespeichert';
  }
  function captureForm(){
    const form=$('#fd-editor');if(!form||!state.draft)return;
    for(const el of form.querySelectorAll('[data-mode=form]'))state.draft[el.name]=el.name==='remindDays'?Number(el.value):el.name==='status'?(el.value==='erledigt'?'done':'open'):el.value;
    const cal=form.querySelector('[data-route=calendar]'),todo=form.querySelector('[data-route=todo]'),stored=form.querySelector('#frF_routing');if(cal&&todo){if(stored&&stored.value!==state.draft.routing){cal.checked=['both','calendar'].includes(stored.value);todo.checked=['both','todo'].includes(stored.value)}state.draft.routing=route(cal.checked,todo.checked);}
    state.linkedToken=form.dataset.gdpLinkedToken||state.linkedToken||'';
  }
  function dirty(){captureForm();return state.panel==='scan'?state.scanStep<2&&(state.files.length>0||state.scanResults.length>0):state.panel==='form'&&!!state.draft&&JSON.stringify(draftFields(state.draft))!==state.snapshot}
  function draftFields(d){return d?['caseId','title','category','formName','institution','baseDate','dueDate','interval','routing','remindDays','priority','status','note'].map(k=>d[k]):null}
  function releaseDraft(){const token=$('#fd-editor')?.dataset.gdpLinkedToken||state.linkedToken;if(token)window.__goalDecisionPlanningCancelLinkedAction?.('deadline',token);state.linkedToken='';state.dirty=false;state.draft=null;state.snapshot='';if(state.panel==='scan'){state.files=[];state.scanResults=[];state.scanStep=0;state.scanText='';state.importedId='';state.scanTargetLocked=false}frEditing=null;frEditCaseId=null;}
  function renderDiscard(){
    root.dataset.mobileScreen=(state.panel||'list')+(state.confirm?':'+state.confirm:'')+(state.panel==='scan'?':'+state.scanStep:'');
    const body=$('.fd-panel-body');if(!body)return;
    body.querySelector('.fd-discard-confirm')?.remove();
    if(state.confirm==='discard'){
      state.editScroll=body.scrollTop;
      const box=document.createElement('div');box.className='fd-confirm fd-discard-confirm';
      box.innerHTML=`<p>${state.panel==='scan'?'Die ausgewählten Dokumente und geprüften Angaben wurden noch nicht vollständig übernommen.':'Die Änderungen wurden noch nicht gespeichert.'}</p><div class="fd-confirm-actions">${button('keep-edit',state.panel==='scan'?'Weiter prüfen':'Weiter bearbeiten')}${button('discard','Verwerfen','x','fd-danger','aria-label="Änderungen verwerfen"')}</div>`;
      body.prepend(box);body.scrollTop=0;box.querySelector('button').focus({preventScroll:true});
    }else{body.scrollTop=state.editScroll||0;if(state.editFocus?.isConnected)state.editFocus.focus({preventScroll:true})}
  }
  function leave(next){
    if(state.busy){tell('Bitte warten, bis der Vorgang abgeschlossen ist.','warning');return}
    if(!dirty())return next();state.pending=next;state.confirm='discard';renderDiscard();
  }
  async function run(action){
    if(state.busy)return;state.busy=true;root.setAttribute('aria-busy','true');const controls=$$('button,input,select,textarea').map(el=>[el,el.disabled]);controls.forEach(([el])=>el.disabled=true);
    try{await action()}catch(error){captureForm();tell(error.message||'Der Vorgang konnte nicht abgeschlossen werden.','error');if(state.panel==='form'){$('.fd-form-error').textContent=error.message;$('.fd-form-error').hidden=false;$('.fd-form-error').scrollIntoView({block:'nearest'})}}
    finally{state.busy=false;root.removeAttribute('aria-busy');controls.forEach(([el,disabled])=>el.disabled=disabled);if(state.panel==='form'&&state.draft?.nativeId&&$('#frF_case'))$('#frF_case').disabled=true;if(root.isConnected){syncData();renderSide();drawRows();if(state.panel!=='form')renderPanel()}}
  }
  async function inCase(caseId,mutate){
    let failure=null;
    if(!frOnline()&&caseId&&caseId!==frMobileCaseId()){
      const original=frMobileCaseId(),target=(window.caseRegistry||[]).find(c=>String(c.id)===String(caseId)&&!c.archived);
      if(!window.__demoModus||!original||!target||!window.switchToCase)throw new Error('Bitte den Zielfall zuerst öffnen. Es wurde nichts geändert.');
      try{await window.switchToCase(caseId);if(frMobileCaseId()!==caseId)throw new Error('Der Zielfall konnte nicht geöffnet werden.');await mutate();frSave()}
      finally{await window.switchToCase(original)}
      return;
    }
    if(frOnline()&&caseId&&caseId!==frMobileCaseId()&&!window.__onlineCaseSync?.open)throw new Error('Der Zielfall konnte nicht geöffnet werden. Es wurde nichts geändert.');
    await frWithCase(caseId,async()=>{
      try{if(window.__mwReadOnly)throw new Error('Dieser Fall ist schreibgeschützt.');if(frOnline()&&caseId&&caseId!==frMobileCaseId())throw new Error('Der Zielfall ist nicht geöffnet. Es wurde nichts geändert.');await mutate()}catch(error){failure=error}
      frSave();
      if(frOnline()&&window.__onlineRealtime?.flush)try{await (window.__onlineRealtime.flushFristen?window.__onlineRealtime.flushFristen(caseId||frMobileCaseId()):window.__onlineRealtime.flush())}catch(error){failure=new Error('Die Falländerungen konnten noch nicht online gespeichert werden. Bitte erneut versuchen. '+(failure?.message||error.message||''))}
    });
    if(failure)throw failure;
  }
  function actual(x){return frData().find(f=>String(f.id)===String(x.nativeId))}
  async function save(){
    if(state.busy)return;captureForm();const d=state.draft,form=$('#fd-editor');if(!d||!form.reportValidity())return;
    if(!d.title.trim()&&!d.dueDate){$('.fd-form-error').textContent='Bitte einen Titel oder ein Fälligkeitsdatum angeben.';$('.fd-form-error').hidden=false;$('#frF_title').focus();return}
    const created=!d.nativeId,target=d.caseId||state.activeCase;if(!target&&frOnline()){tell('Bitte zuerst einen Fall auswählen.','error');return}
    const linkedToken=form.dataset.gdpLinkedToken||state.linkedToken||'',linkedMeta=linkedToken?window.__goalDecisionPlanningGetLinkedAction?.('deadline',linkedToken):null;
    await run(async()=>{
      let saved;
      await inCase(target,async()=>{
        const list=frData(),old=d.nativeId?actual(d):null;
        if(d.nativeId&&!old)throw new Error('Diese Frist wurde inzwischen entfernt. Bitte die Fristenliste neu öffnen.');
        if(old?.source==='schuldenregulierung')throw new Error('Diese Frist wird in der Schuldenregulierung bearbeitet.');
        if(old&&state.baseline&&JSON.stringify(old)!==state.baseline)throw new Error('Die Frist wurde inzwischen geändert. Ihre Eingaben bleiben erhalten. Bitte die aktuelle Frist vor dem Speichern erneut öffnen.');
        const wasDone=old?.status==='erledigt';
        saved=normFrist({...old,...Object.fromEntries(['title','category','formName','institution','baseDate','dueDate','interval','routing','remindDays','priority','note'].map(k=>[k,d[k]])),id:old?.id||newId(),status:d.status==='done'?'erledigt':'offen'});
        if(!saved.title)saved.title=catLabel(saved.category);saved.pendingCompletion=saved.status==='erledigt'&&(!wasDone||!!old?.pendingCompletion);if(saved.status==='offen')saved.pendingCompletion=false;
        if(linkedMeta)Object.assign(saved,{sourceModule:linkedMeta.sourceModule,sourceId:linkedMeta.sourceId,sourceType:linkedMeta.sourceType,sourceRef:linkedMeta.sourceRef,linkedActionKind:linkedMeta.actionKind||linkedMeta.followupKind,followupKind:linkedMeta.followupKind});
        if(old)list[list.indexOf(old)]=saved;else list.push(saved);
        d.nativeId=saved.id;d.id='own:'+target+':'+saved.id;state.selected=d.id;
        try{
          await frWorkspaceReconcile(saved);
          await frAutoDokuV168(saved,'created');
          if(saved.pendingCompletion)await frWorkspaceComplete(saved);
          frSave();
        }finally{state.baseline=JSON.stringify(saved)}
      });
      if(linkedMeta)window.__goalDecisionPlanningLinkedActionSaved?.(linkedMeta,saved);
      state.linkedToken='';state.dirty=false;state.draft=null;state.pending=null;frEditing=null;frEditCaseId=null;state.panel='detail';state.confirm='';syncData();renderPanel();tell(created?'Frist angelegt.':'Änderungen gespeichert.');focusPanel();
    });
  }
  function changeStatus(x){return leave(()=>run(async()=>{await inCase(x.caseId,async()=>{const fr=actual(x);if(!fr)throw new Error('Frist nicht mehr vorhanden.');if(fr.source==='schuldenregulierung')throw new Error('Status bitte in der Schuldenregulierung ändern.');if(fr.pendingCompletion){await frWorkspaceComplete(fr)}else if(fr.status==='erledigt'){fr.status='offen';await frWorkspaceReconcile(fr)}else{fr.status='erledigt';fr.pendingCompletion=true;frSave();await frWorkspaceComplete(fr)}frSave()});tell(x.status==='done'?'Frist wieder geöffnet.':'Frist erledigt.')}))}
  function retry(x){return run(async()=>{await inCase(x.caseId,async()=>{const fr=actual(x);if(!fr)throw new Error('Frist nicht mehr vorhanden.');if(fr.pendingCompletion)await frWorkspaceComplete(fr);else await frWorkspaceReconcile(fr)});tell('Abgleich erfolgreich abgeschlossen.')})}
  function remove(x){return run(async()=>{await inCase(x.caseId,async()=>{const fr=actual(x);if(!fr)return;if(fr.source==='schuldenregulierung')throw new Error('Verknüpfte Fristen bitte in der Schuldenregulierung löschen.');await frWorkspaceReconcile(fr,{remove:true});const list=frData();list.splice(list.indexOf(fr),1);frSave()});releaseDraft();state.panel='';state.selected=null;state.confirm='';tell('Frist und zugehörige Einträge gelöscht.')})}
  function changeRoute(x,which){return run(async()=>{await inCase(x.caseId,async()=>{const fr=actual(x);if(!fr)throw new Error('Frist nicht mehr vorhanden.');frApplyRouteToggle(fr,which);await frWorkspaceReconcile(fr);frSave()});tell('Kalender-/Aufgabenzuordnung gespeichert.')})}
  function adopt(x){return run(async()=>{let saved;await inCase(x.caseId,async()=>{const existing=frData().find(f=>frDerivedMatches(x._entry.derived,f));saved=existing||normFrist({...x._raw,id:newId(),routing:'both',source:'derived',status:'offen'});if(!existing)frData().push(saved);await frWorkspaceReconcile(saved);await frAutoDokuV168(saved,'created');frSave()});state.selected='own:'+x.caseId+':'+saved.id;state.source='all';tell('Vorschlag als eigene Frist übernommen.')})}
  function openCase(x){return run(async()=>{if(!x.caseId||(!window.__onlineCaseSync?.open&&!window.switchToCase))throw new Error('Bitte den zugehörigen Fall zuerst über die Fallauswahl öffnen.');if(!frOnline()&&window.__demoModus)await window.switchToCase(x.caseId);else await window.__onlineCaseSync.open(x.caseId);if(frMobileCaseId()!==x.caseId)throw new Error('Der Fall konnte nicht geöffnet werden.');syncData();tell('Fall geöffnet. Der Vorschlag kann jetzt übernommen werden.')})}
  async function analyze(){if(state.scanResults.length){state.scanStep=1;renderPanel();focusPanel();return}await run(async()=>{const results=await frAnalyzeFiles(state.files,true);if(!results)return;state.scanResults=results.map(r=>({...blank,...r,selected:true}));state.scanStep=1;state.scanText=results.sourceText||'';renderPanel();focusPanel()})}
  async function importScan(){
    const rows=state.scanResults.filter(r=>r.selected);if(!rows.length)return;if(rows.some(r=>!r.title.trim()&&!r.dueDate)){tell('Bitte einen Titel oder ein Datum für die Auswahl angeben.','error');return}
    await run(async()=>{await inCase(state.scanCase,async()=>{state.scanTargetLocked=true;for(const r of rows){let fr=r.savedId?frData().find(f=>f.id===r.savedId):null;if(!fr){fr=normFrist({...r,id:newId(),title:r.title.trim()||catLabel(r.category),source:'ki',routing:'both',priority:'high',status:'offen'});frData().push(fr);r.savedId=fr.id}Object.assign(fr,normFrist({...fr,...r,id:fr.id,calEventId:fr.calEventId,todoId:fr.todoId,source:'ki',priority:'high',routing:'both',status:'offen'}));await frWorkspaceReconcile(fr);await frAutoDokuV168(fr,'created');state.importedId='own:'+state.scanCase+':'+fr.id}frSave()});state.scanStep=2;renderPanel();tell(countLabel(rows.length)+' übernommen.');focusPanel()})
  }
  function rootActive(){return !!root?.isConnected&&!document.getElementById('modal').classList.contains('hidden')}
  function initRoot(){
    root=document.createElement('div');root.id='fristenWorkspace';root.className='fr-view fr-workspace mobile-module-view';root.dataset.mobileModule='deadlines';root.lang='de';root.innerHTML=workspaceShell;
    const modal=document.getElementById('modal'),body=document.getElementById('modalBody');body.classList.remove('mobile-top-view-body-v171');body.replaceChildren(root);modal.dataset.mobileView='deadlines';modal.dataset.mobileViewProfile='bespoke';modal.classList.remove('hidden','fr-mobile-editor-open');document.getElementById('modalTitle').textContent='Fristen & Wiedervorlagen';
    bindEvents();new ResizeObserver(()=>{if(root.isConnected)$('#fd-search').placeholder=root.clientWidth<=640?'Fristen suchen':'Titel, Institution, Notiz oder Fall suchen'}).observe(root);
    if(!window.closeModal.__frWorkspace){const previous=window.closeModal;const guarded=function(){if(rootActive())return leave(()=>{releaseDraft();state.panel='';state.generation++;return previous.apply(this,arguments)});return previous.apply(this,arguments)};guarded.__frWorkspace=true;window.closeModal=guarded}
  }
  async function open(){
    if(state.busy||document.querySelector('[data-mobile-chat-layer]'))return;if(rootActive()&&['form','scan','filter'].includes(state.panel))return;
    if(!rootActive()){state.panel='';state.selected=null;state.draft=null;state.pending=null;state.scope='all';state.query='';state.confirm='';initRoot()}
    syncData();render();const generation=++state.generation;
    try{await loadCases(true);if(!rootActive()||generation!==state.generation)return;syncData();render();if(state.loadError){state.loadError=false;$('#fd-notice').hidden=true}}catch(error){state.loadError=true;if(rootActive()&&generation===state.generation)tell(error.message||'Fälle konnten nicht geladen werden.','error')}
  }
  function editExternal(fr,caseId,isNew){
    if(!rootActive())initRoot();syncData();const existing=items.find(x=>x.nativeId===fr.id&&String(x.caseId)===String(caseId||state.activeCase));
    return leave(()=>{state.selected=isNew?null:existing?.id;startForm(isNew?{...blank,...fr,id:null,nativeId:null,caseId:caseId||state.activeCase,status:fr.status==='erledigt'?'done':'open'}:existing)});
  }
  function refresh(){if(!rootActive()||state.busy)return;syncData();renderSide();drawRows();if(!['form','scan','filter'].includes(state.panel))renderPanel()}
  function setFilter(values){Object.assign(state,values);if(rootActive()){$('#fd-search').value=state.query;state.collapsed.clear();refresh()}}
  window.addEventListener('mobileBeforeNavigate',event=>{if(!rootActive()||(!state.busy&&!dirty()))return;event.preventDefault();leave(()=>{releaseDraft();state.panel='';event.detail.proceed()})});
  window.addEventListener('beforeunload',event=>{if(root&&(state.busy||dirty())){event.preventDefault();event.returnValue=''}});
  return {open,active:rootActive,refresh,edit:editExternal,save,back:()=>leave(()=>{releaseDraft();closePanel()}),setFilter,ocrStatus:(msg,kind)=>{if(rootActive())tell(msg||'Texterkennung bereit.',kind==='err'?'error':kind==='ok'?'success':'warning')}};

})();

const frWorkspaceOriginalSave=window.__frSaveEdit,frWorkspaceOriginalCancel=window.__frCancelEdit;
window.__frSaveEdit=function(){return frWork.active()?frWork.save():frWorkspaceOriginalSave()};
window.__frCancelEdit=function(){return frWork.active()?frWork.back():frWorkspaceOriginalCancel()};
function triggerHTML(){return `<details class="ai-direct-menu no-print" data-fristen-menu ontoggle="if(this.open&&window.__frMiniRender)window.__frMiniRender()"><summary><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M12 2h0M9 2h6"/></svg></span><span>Fristen</span><span class="disclosure-arrow">▸</span><span style="margin-left:auto;display:flex;align-items:center;gap:5px"><span class="mx-nav-mini" role="button" tabindex="0" title="Fristen öffnen" onclick="event.preventDefault();event.stopPropagation();window.openFristenModal()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();window.openFristenModal()}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"></path><path d="M10 14 21 3"></path><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path></svg></span><span class="mx-nav-mini" role="button" tabindex="0" title="Neue Frist eintragen" onclick="event.preventDefault();event.stopPropagation();(async()=>{try{await window.openFristenModal();if(window.__frNew)window.__frNew()}catch(_e){}})()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();(async()=>{try{await window.openFristenModal();if(window.__frNew)window.__frNew()}catch(_e){}})()}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></span><span class="ai-status-indicator" data-fristen-count title="Offene Fristen"></span></span></summary><div class="ai-direct-body" data-fristen-body></div></details>`}
function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-fristen-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())})}
// Menü-Indikator (Nutzerwunsch): blau = Anzahl offener (noch zu bearbeitender) Fristen;
// rot = Anzahl bereits ÜBERSCHRITTENER (überfälliger) Fristen (Fälligkeit < heute, nicht erledigt).
function refreshFristenIndicator(){
  let open=0,over=0;
  try{const t=today0();(frData()||[]).forEach(fr=>{if(!fr||fr.status==='erledigt')return;open++;const d=parseIso(fr.dueDate);if(d&&d<t)over++;});}catch(_e){open=0;over=0;}
  document.querySelectorAll('[data-fristen-count]').forEach(el=>{
    if(over){el.className='ai-status-indicator error';el.textContent=String(over);el.title=over+' überschrittene Frist'+(over===1?'':'en');}
    else if(open){el.className='ai-status-indicator';el.textContent=String(open);el.title=open+' offene Frist'+(open===1?'':'en');}
    else{el.className='ai-status-indicator';el.textContent='';el.title='Offene Fristen';}
  });
}
/* v197: Der Fallname des geöffneten Falls, für die Fristen-Schnellliste. Bewusst synchron
   (renderFristenMini ist es auch) und bewusst leer, wenn kein Fall offen ist - dann soll die
   Liste aussehen wie bisher, statt eine leere Zeile zu zeigen. */
function frMiniFallzeile(){
  try{
    const n=(typeof fullName==='function')?String(fullName()||'').trim():'';
    return n?`<div class="case-ref-line"><strong title="${escAttr(n)}">${esc2(n)}</strong></div>`:'';
  }catch(_e){return '';}
}
/* v199/v202: Zustand des Umschalters. Voreinstellung „Alle" (Nutzerwunsch) - eine verpasste
   Frist in einem anderen Fall ist genauso teuer wie im geöffneten.
   Am window, damit __miniScopeToggle ihn von außerhalb setzen kann. */
if(typeof window.__frMiniFilter!=='string')window.__frMiniFilter='all';
/* Die fallübergreifende Liste wird asynchron geholt und hier gemerkt, damit der Neuaufbau
   synchron bleiben kann (er läuft aus mehreren Stellen, teils in Schleifen). */
let frMiniAlle=null, frMiniAlleLaeuft=false, frMiniWartezeitVorbei=false;
function frMiniAlleHolen(){
  if(frMiniAlleLaeuft||typeof window.__dashAllCases!=='function')return;
  /* v202: NICHT vor dem aktiven Fall starten. __dashAllCases stößt online den Vorlader aller
     Fälle an; v195 hat den bewusst dahinter gelegt, weil er dem aktiven Fall sonst die sechs
     gleichzeitigen Verbindungen wegnimmt. Erst warten, bis ein Fall offen ist, dann 900 ms
     nachlegen - so schließen wir uns dem laufenden Vorlader an, statt einen zweiten zu starten. */
  if(window.__appMode==='online'&&!window.__activeServerCaseId){ setTimeout(frMiniAlleHolen,500); return; }
  if(!frMiniWartezeitVorbei){ frMiniWartezeitVorbei=true; setTimeout(frMiniAlleHolen,900); return; }
  frMiniAlleLaeuft=true;
  Promise.resolve().then(function(){return window.__dashAllCases();}).then(function(faelle){
    const out=[];
    (faelle||[]).forEach(function(f){
      const fr=(f&&f.caseData&&Array.isArray(f.caseData.fristen))?f.caseData.fristen:[];
      fr.forEach(function(x){ if(x&&x.status!=='erledigt')out.push(Object.assign({},x,{__fall:f.label||'Fall',__fallId:f.caseId||''})); });
    });
    frMiniAlle=out;
  }).catch(function(){ frMiniAlle=[]; })
   .then(function(){ frMiniAlleLaeuft=false; try{renderFristenMini()}catch(_e){} });
}
/* Beim regulären Anwendungsstart liegt der aktive Fall bereits vor. Danach darf die
   fallübergreifende Fristenliste sofort vorgewärmt werden, sodass sie beim ersten Aufklappen
   genauso unmittelbar bereitsteht wie Kalender und Aufgaben. Der ältere 900-ms-Rückfall bleibt
   nur für ungewöhnlich frühe Aufrufe vor Abschluss des Fallstarts bestehen. */
function frMiniVorwaermen(){
  const start=function(){frMiniWartezeitVorbei=true;frMiniAlleHolen();};
  const ready=window.__onlineInitialCaseReady;
  if(ready&&typeof ready.then==='function')Promise.resolve(ready).then(start,start);
  else start();
}
function renderFristenMini(){
  const bodies=document.querySelectorAll('[data-fristen-body]');
  if(!bodies.length)return;
  const alleModus=window.__frMiniFilter==='all';
  const alleLaedt=alleModus&&frMiniAlle===null;
  let list=[];
  if(alleModus){
    if(frMiniAlle===null){ frMiniAlleHolen(); }          /* erster Aufruf: nachladen */
    list=(frMiniAlle||[]).slice();
  } else {
    try{list=(frData()||[]).filter(fr=>fr&&fr.status!=='erledigt');}catch(_e){list=[];}
  }
  list.sort((a,b)=>String(a.dueDate||'9999-99-99').localeCompare(String(b.dueDate||'9999-99-99')));
  const t=today0();
  const overCount=list.filter(fr=>{const d=parseIso(fr.dueDate);return d&&d<t;}).length;
  const rows=list.slice(0,5).map(fr=>{
    const u=frUrg(fr);
    /* v197/v199: Fallname je Eintrag. Im Modus „Dieser Fall" der geöffnete (frMiniFallzeile),
       im Modus „Alle" der Fall des Eintrags selbst.
       FREMDE Frist: nicht inline bearbeiten, sondern die vollständige Liste öffnen. Inline
       müsste erst den Fall wechseln - genau der Weg, auf dem heute früh Änderungen verloren
       gingen (v178). Ein Klick mehr, dafür kann nichts kaputtgehen. */
    const fremd=!!(fr.__fallId&&fr.__fallId!==(window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId));
    const fallzeile=fr.__fall
      ?`<div class="case-ref-line"><strong title="${escAttr(fr.__fall)}">${esc2(fr.__fall)}</strong></div>`
      :'';   /* v200: im Modus „Dieser Fall" kein Name - er wiederholt nur die Überschrift */
    const klick=fremd
      ?`window.openFristenModal()`
      :`window.__frOpenFromMini('${att(fr.id)}')`;
    /* v203: Aufbau der Aufgabenzeile - Titel links, Datum rechts, zweite Zeile für Hinweis und
       Fall. `todomini-overdue` färbt das Datum rot und fett; das ist dieselbe Regel wie bei den
       Aufgaben, keine eigene Farbe. `has-case-context` setzt die Zeile oben bündig. */
    const ueber=(function(){ try{ const d=parseIso(fr.dueDate); return !!(d&&d<t); }catch(_e){ return false; } })();
    return `<div class="todomini-row fr-mini-row has-case-context${ueber?' todomini-overdue':''}" title="${fremd?'In der vollständigen Fristenliste öffnen':'Frist bearbeiten'}" onclick="event.preventDefault();event.stopPropagation();${klick}">`
      +`<div class="todomini-main">`
      +`<div class="todomini-mainline"><span class="todomini-title">${esc2(frTitle(fr))}</span>`
      +`<span class="todomini-due">${fr.dueDate?esc2(fmtDE(fr.dueDate)):'ohne Datum'}</span></div>`
      +`<div class="fr-mini-sub"><span class="fr-badge fr-${u.k}">${esc2(u.badge)}</span>${fallzeile}</div>`
      +`</div></div>`;
  });
  /* v199: Umschalter oben, wie bei Kalender und Aufgaben. Ohne geöffneten Fall gibt
     miniScopeToggleHTML '' zurück - dann sieht die Liste aus wie bisher. */
  /* v201: hier selbst gebaut. `miniScopeToggleHTML` steht in einem anderen Skriptblock und ist
     von hier aus NICHT erreichbar (Klammertiefe 1) - v199 rief es auf, der ReferenceError lief
     ins try/catch und der Umschalter fehlte still. Klassen identisch mit Kalender/Aufgaben,
     `window.__miniScopeToggle` liegt am window und ist erreichbar. */
  let umschalter='';
  const frFallDa=(function(){ try{ return !!((typeof fullName==='function'&&fullName())||''); }catch(_e){ return false; } })();
  if(frFallDa){
    const an=(w)=>window.__frMiniFilter===w?' active':'';
    umschalter='<div class="mini-scope-toggle">'
      +'<button type="button" class="mini-scope-btn'+an('all')+'" onclick="window.__miniScopeToggle(\'fristen\',\'all\')">Alle</button>'
      +'<button type="button" class="mini-scope-btn'+an('case')+'" onclick="window.__miniScopeToggle(\'fristen\',\'case\')">Dieser Fall</button>'
      +'</div>';
  }
  const summary=alleLaedt
    ?'<div class="todomini-summary"><span class="todomini-badge">Fristen werden geladen …</span></div>'
    :`<div class="todomini-summary">${overCount?`<span class="todomini-badge todomini-badge-overdue">${overCount} überschritten</span>`:''}<span class="todomini-badge">${list.length} offen</span></div>`;
  const content=alleLaedt
    ?'<div class="calmini-agenda-empty" aria-live="polite">Fristen werden geladen …</div>'
    :(rows.length?rows.join(''):'<div class="calmini-agenda-empty">Keine offenen Fristen.</div>');
  const html=`${umschalter}${summary}<div class="todomini-list-wrap">${content}</div><div class="button-row" style="margin-top:8px"><button type="button" class="calmini-open-btn" onclick="event.preventDefault();event.stopPropagation();window.openFristenModal()">Vollständige Fristenliste öffnen</button></div>`;
  bodies.forEach(b=>{b.innerHTML=html});
}
window.__frMiniRender=function(){try{renderFristenMini()}catch(_e){}};
window.__frOpenFromMini=async function(id){try{await window.openFristenModal();if(window.__frEditRow)window.__frEditRow(id);}catch(_e){}};
window.__refreshFristenIndicator=refreshFristenIndicator;
const _frSaveBase=frSave;
frSave=function(){_frSaveBase();try{refreshFristenIndicator();}catch(_e){}try{if(document.querySelector('[data-fristen-menu][open]'))renderFristenMini();}catch(_e){}};
window.addEventListener('appLoginReady',install);
window.addEventListener('appLoginReady',()=>{try{install();}catch(_e){}refreshFristenIndicator();frMiniVorwaermen();});
setTimeout(install,750);
setInterval(refreshFristenIndicator,2000);
setTimeout(refreshFristenIndicator,1200);
})();
