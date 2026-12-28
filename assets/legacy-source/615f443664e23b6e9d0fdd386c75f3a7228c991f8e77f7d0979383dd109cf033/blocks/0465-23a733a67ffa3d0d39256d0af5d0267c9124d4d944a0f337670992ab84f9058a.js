
(function(){
'use strict';
const PREF_KEY='mode-intro';
const PREF_VERSION=1;
const FALLBACK_PREFIX='betreuungsbuero.modeIntroSeen.v1';
const LOCAL_DESC='Stammdaten und Adressverzeichnis lokal einlesen, prüfen und anschließend alle Formulare (z. B. Anfangsbericht, Jahresberichte, Rechnungslegung, Schlussbericht, Vergütungsantrag) in einer gemeinsamen Offline-Anwendung bearbeiten. Für die Büroorganisation stehen Kalender, Aufgabenverwaltung, ein Fallarchiv und eine automatisch erstellte Betreuungsübersicht fürs Gericht bereit. Die Finanzverwaltung erfasst laufende Einnahmen und Ausgaben, Ausgangsrechnungen und Fahrtkostenerstattungen und erzeugt geprüfte PDF-Exporte für die Rechnungslegung. Optional unterstützt eine direkte KI-Verbindung offene Formularfragen, die Fallbesprechung sowie die automatische Erkennung von Rechnungen, Belegen und Kontoauszügen. Bei geeigneter Konfiguration, sorgfältiger Auswahl des Dienstes und Beachtung der datenschutzrechtlichen Anforderungen ist auch ein DSGVO-konformer Einsatz möglich.';
const ONLINE_DESC='Fälle werden zentral auf dem Server verwaltet: Ein Fall wird über die Datenadministration geladen, Stammdaten und Adressverzeichnis werden geprüft und anschließend alle Formulare (z. B. Anfangsbericht, Jahresberichte, Rechnungslegung, Schlussbericht, Vergütungsantrag) in einer gemeinsamen Anwendung bearbeitet – mehrere berechtigte Nutzer können gleichzeitig arbeiten, Änderungen werden laufend synchronisiert und gespeichert. Für die Büroorganisation stehen Kalender, Aufgabenverwaltung, ein Fallarchiv und eine automatisch erstellte Betreuungsübersicht fürs Gericht bereit. Die Finanzverwaltung erfasst laufende Einnahmen und Ausgaben, Ausgangsrechnungen und Fahrtkostenerstattungen und erzeugt geprüfte PDF-Exporte für die Rechnungslegung. Optional unterstützt eine direkte KI-Verbindung offene Formularfragen, die Fallbesprechung sowie die automatische Erkennung von Rechnungen, Belegen und Kontoauszügen. Bei geeigneter Konfiguration, sorgfältiger Auswahl des Dienstes und Beachtung der datenschutzrechtlichen Anforderungen ist auch ein DSGVO-konformer Einsatz möglich.';
/* Demo-Modus (Nutzerauftrag 30.08.2026): eigene Einfuehrung mit eigener Beschreibung. */
const DEMO_DESC='Ein Vorführbetrieb zum gefahrlosen Kennenlernen: Fünf fiktive Betreuungsfälle samt Terminen, Aufgaben, Fristen, Dokumenten, Demo-Postfach und Finanzdaten stehen bereit, und alle Funktionen dürfen ausprobiert werden. Sämtliche Änderungen bleiben nur im Arbeitsspeicher dieses Browser-Tabs – nach dem Abmelden oder Neuladen ist der Ausgangsstand wiederhergestellt, gespeichert oder versendet wird nichts. Das E-Mail-Postfach ist eine Attrappe ohne echten Versand. Nur der Nutzerchat ist echt: Wer sich in einem weiteren Fenster mit einem anderen Demo-Konto anmeldet (Demo1 bis Demo20), kann sich im Chat gegenseitig schreiben. Diese Einführung erscheint einmal je Anmeldung – weitere Fenster zeigen sie nicht erneut.';
let activeRun=0;
let serverPrefs={version:PREF_VERSION,localSeen:false,onlineSeen:false};

function userKey(){
  const u=window.__currentUser||{};
  if(u.id!==undefined&&u.id!==null&&String(u.id)!=='')return 'id-'+String(u.id);
  if(u.username)return 'name-'+String(u.username).toLowerCase();
  return 'local-browser';
}
function fallbackKey(mode){return FALLBACK_PREFIX+':'+userKey()+':'+mode}
function fallbackSeen(mode){try{return localStorage.getItem(fallbackKey(mode))==='1'}catch(_e){return false}}
function setFallbackSeen(mode){try{localStorage.setItem(fallbackKey(mode),'1')}catch(_e){}}
function localIntroState(){
  window.bueroLocal=window.bueroLocal||{};
  const current=window.bueroLocal.modeIntroSeen;
  if(!current||typeof current!=='object'||Array.isArray(current))window.bueroLocal.modeIntroSeen={version:PREF_VERSION,users:{}};
  const state=window.bueroLocal.modeIntroSeen;
  state.version=PREF_VERSION;
  if(!state.users||typeof state.users!=='object'||Array.isArray(state.users))state.users={};
  return state;
}
function localSeen(){
  try{return !!localIntroState().users[userKey()]?.localSeen}catch(_e){return false}
}
function storeLocalSeen(){
  try{
    const state=localIntroState();
    state.users[userKey()]={...(state.users[userKey()]||{}),localSeen:true};
    if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
  }catch(_e){}
}
function apiFetch(input,init){
  const fn=window.__onlineInitialCaseNativeFetch||window.fetch;
  return fn.call(window,input,init);
}
async function readServerPrefs(){
  if(!window.__currentUser)return serverPrefs;
  try{
    const res=await apiFetch('/api/user-prefs/'+PREF_KEY,{credentials:'same-origin'});
    if(!res.ok)return serverPrefs;
    const data=await res.json();
    const p=data&&data.prefs;
    if(p&&p.version===PREF_VERSION&&typeof p.localSeen==='boolean'&&typeof p.onlineSeen==='boolean'){
      serverPrefs={version:PREF_VERSION,localSeen:p.localSeen,onlineSeen:p.onlineSeen};
    }
  }catch(_e){}
  return serverPrefs;
}
async function writeServerSeen(mode){
  if(!window.__currentUser)return;
  serverPrefs={...serverPrefs,version:PREF_VERSION,[mode+'Seen']:true};
  try{
    await apiFetch('/api/user-prefs/'+PREF_KEY,{
      method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({prefs:serverPrefs})
    });
  }catch(_e){}
}
async function refreshBranding(){
  try{
    if(window.__officeProfile&&typeof window.__officeProfile.refreshCache==='function'){
      await Promise.race([
        window.__officeProfile.refreshCache(),
        new Promise(resolve=>setTimeout(resolve,1200))
      ]);
    }
  }catch(_e){}
}
function sourceTitle(){
  return document.querySelector('#startHeroCard .hero-copy h1')?.textContent?.trim()
    ||'Betreuungsbüro – Betreuungssoftware';
}
function sourceLogo(){
  const img=document.querySelector('#heroLogo img')||document.querySelector('#workspaceBrandSource img');
  return img?img.outerHTML:'<div class="mode-intro-monogram" aria-hidden="true">BS</div>';
}
function introEsc(value){
  return String(value==null?'':value).replace(/[&<>"']/g,(char)=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]);
}
function buildOverlay(mode){
  const overlay=document.createElement('div');
  overlay.id='modeIntroOverlay';
  overlay.className='mode-intro-overlay';
  overlay.setAttribute('role','dialog');
  overlay.setAttribute('aria-modal','true');
  overlay.setAttribute('aria-labelledby','modeIntroTitle');
  overlay.innerHTML=`<div class="mode-intro-card">
    <div class="mode-intro-content">
      <div class="mode-intro-copy">
        <div class="mode-intro-mode">${mode==='online'?'Online-Modus':mode==='demo'?'Demo-Modus':'Lokal-Modus'}</div>
        <h1 id="modeIntroTitle">${introEsc(sourceTitle())}</h1>
        <p>${mode==='online'?ONLINE_DESC:mode==='demo'?DEMO_DESC:LOCAL_DESC}</p>
      </div>
      <div class="mode-intro-logo">${sourceLogo()}</div>
    </div>
    <div class="mode-intro-footer"><button id="modeIntroNext" class="mode-intro-next" type="button">Weiter</button></div>
  </div>`;
  document.body.appendChild(overlay);
  return overlay;
}
async function launch(detail){
  const run=++activeRun;
  /* Demo-Modus: die Einfuehrung erscheint bei JEDER Anmeldung (Nutzerauftrag 30.08.) -
     Gesehen-Merker und Buerovorgabe gelten dort bewusst nicht. Der Wegwerf-Speicher
     vergaesse sie ohnehin, und genau dieses Verhalten wuenscht der Vorfuehrbetrieb. */
  const demo=!!(detail&&detail.demo)||!!window.__demoModus;
  const mode=demo?'demo':(detail&&detail.mode==='online'?'online':'local');
  const visualReady=window.__appVisualReady;
  const prefs=demo?serverPrefs:await readServerPrefs();
  if(run!==activeRun)return;
  /* Vorführung: einmal pro Anmeldung. Der Merker liegt im ECHTEN Sitzungsspeicher - ein
     weiteres Fenster erbt ihn (window.open kopiert sessionStorage), das Abmelden löscht ihn
     zusammen mit dem Demo-Marker. Damit erscheint die Einführung beim Anmelden, aber nicht
     erneut in jedem geöffneten Fenster (Nutzerwunsch 30.08.2026). */
  let demoGesehen=false;
  if(demo){try{demoGesehen=window.__demoEchtesSession&&window.__demoEchtesSession.getItem('betreuungsbuero.demoIntroGesehen.v1')==='1';}catch(_e){}}
  const seen=demo?demoGesehen:(mode==='online'
    ?(prefs.onlineSeen||fallbackSeen(mode))
    :(prefs.localSeen||localSeen()||fallbackSeen(mode)));
  /* Bürovorgabe „Willkommensbildschirm" (Einstellungen › Darstellung & Bedienung, 27.08.2026).
     Erst die Vorgaben abwarten - beide haengen am selben appLoginReady. */
  try{if(!demo&&window.__einVorgabenBereit)await window.__einVorgabenBereit();}catch(_ev){}
  if(run!==activeRun)return;
  let vorgabe;
  try{if(!demo)vorgabe=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('darstellung.willkommen');}catch(_ev2){}
  if(vorgabe&&vorgabe.zwingend){
    /* Zwingend „aus": niemand sieht die Einfuehrung. Zwingend „ein": alle sehen sie, auch
       wer sie laengst weggeklickt hat - solange die Vorgabe steht. */
    if(vorgabe.wert===false)return;
  }else{
    if(seen)return;
    /* Ueberschreibbar „aus": gilt fuer alle, die noch keine eigene Wahl getroffen haben. */
    if(vorgabe&&vorgabe.wert===false)return;
  }
  // Das einmalige Intro erst nach dem stabilen App-Start einblenden. Andernfalls wuerden sich
  // Startabdeckung, Fallaufbau und Intro beim ersten Aufruf sichtbar ueberlagern.
  if(visualReady&&typeof visualReady.then==='function'){
    try{await visualReady}catch(_e){}
  }
  await refreshBranding();
  if(run!==activeRun||document.getElementById('modeIntroOverlay'))return;
  const overlay=buildOverlay(mode);
  const button=overlay.querySelector('#modeIntroNext');
  button.addEventListener('click',async()=>{
    button.disabled=true;
    if(mode==='demo'){
      try{if(window.__demoEchtesSession)window.__demoEchtesSession.setItem('betreuungsbuero.demoIntroGesehen.v1','1');}catch(_e){}
    }else{
      setFallbackSeen(mode);
      if(mode==='local')storeLocalSeen();
      await writeServerSeen(mode);
    }
    overlay.remove();
    if(document.documentElement.classList.contains('mobile-online-active')){
      document.querySelector('.mobile-online-shell')?.classList.remove('is-hidden');
    }
  },{once:true});
  requestAnimationFrame(()=>button.focus());
}
/* Brücke für das einheitliche Einstellungsmenü (27.08.2026): Nur hier sind ALLE drei
   Merkmale bekannt, mit denen dieser Block entscheidet - Server-Pref, localStorage-Rückfall
   und (lokal) bueroLocal. Wer nur eines davon zurücksetzt, bewirkt nichts. */
window.__modeIntro={
  gesehen(modus){
    const m=modus==='online'?'online':'local';
    try{
      if(fallbackSeen(m))return true;
      if(m==='local'&&localSeen())return true;
      const p=serverPrefs||{};
      return m==='online'?!!p.onlineSeen:!!p.localSeen;
    }catch(_e){return false}
  },
  merken(modus,gesehen){
    const m=modus==='online'?'online':'local';
    try{
      if(gesehen){setFallbackSeen(m);if(m==='local')storeLocalSeen();return}
      localStorage.removeItem(fallbackKey(m));
      if(m==='local'){
        const st=localIntroState();
        if(st&&st.users)delete st.users[userKey()];
        if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
      }
      if(serverPrefs&&typeof serverPrefs==='object'){
        if(m==='online')serverPrefs.onlineSeen=false;else serverPrefs.localSeen=false;
      }
    }catch(_e){}
  }
};
window.addEventListener('appLoginReady',(event)=>{launch((event&&event.detail)||{});});
})();
/* Kompakter, datengetriebener Tagesüberblick als Nachfolger des dauerhaft sichtbaren Hero-Panels. */
(function(){
'use strict';
const root=document.getElementById('startTodayOverview');
if(!root)return;
const metricsHost=document.getElementById('startTodayMetrics');
const caseButton=document.getElementById('startTodayScopeCase');
const allButton=document.getElementById('startTodayScopeAll');
const dateHost=document.getElementById('startTodayDate');
const SCOPE_KEY='betreuungsbuero.startTodayScope.v1';
/* Nutzerwunsch 30.08.2026: Die Leiste startet mit „Alle Fälle" - der Überblick über das
   ganze Büro ist der Normalfall, „Dieser Fall" die bewusste Verengung. Eine früher per
   Klick gespeicherte Wahl (SCOPE_KEY) bleibt in beide Richtungen erhalten. */
let requestedScope='all';
let refreshRun=0;
let initialized=false;
try{requestedScope=localStorage.getItem(SCOPE_KEY)==='case'?'case':'all'}catch(_e){}

const METRICS=[
  {key:'calendar',label:'Termine',title:'Heutige Termine',icon:'<rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path>'},
  {key:'task',label:'Aufgaben',title:'Heute fällige offene Aufgaben',icon:'<path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>'},
  {key:'deadline',label:'Fristen',title:'Heute fällige offene Fristen',icon:'<circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l3 2M9 2h6"></path>'},
  {key:'followup',label:'Wiedervorlagen',title:'Heute fällige offene Wiedervorlagen',icon:'<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"></path><path d="M3 3v5h5M12 8.5V12l2.5 1.6"></path>'},
  {key:'mail',label:'E-Mails',title:'Ungelesene E-Mails',icon:'<rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="m22 7-10 6L2 7"></path>'}
];
function safeText(value){return String(value==null?'':value)}
function dateKey(value){
  const d=value instanceof Date?value:new Date(value);
  if(!d||Number.isNaN(d.getTime()))return '';
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function isToday(value){return dateKey(value)===dateKey(new Date())}
async function safeCall(fn,fallback){
  try{const value=typeof fn==='function'?fn():fn;const result=await value;return result==null?fallback:result}catch(_e){return fallback}
}
function currentAppState(){
  try{return typeof window.__appState==='function'?(window.__appState()||{}):(window.state||{})}catch(_e){return window.state||{}}
}
function activeContext(cases){
  const state=currentAppState();
  let id=safeText(window.__activeServerCaseId||state.activeCaseId||state.currentCaseId||'');
  try{if(!id&&typeof window.caseIdentityOf==='function')id=safeText(window.caseIdentityOf(state)||'')}catch(_e){}
  let label='';
  const found=(cases||[]).find(c=>safeText(c&&(c.id||c.caseId))===id);
  if(found)label=safeText(found.label);
  try{if(!label&&typeof window.caseLabelOf==='function')label=safeText(window.caseLabelOf(state)||'')}catch(_e){}
  try{if(!label&&typeof window.fullName==='function')label=safeText(window.fullName()||'')}catch(_e){}
  if(!id&&(cases||[]).length===1){id=safeText(cases[0].id||cases[0].caseId);label=safeText(cases[0].label)}
  return {id,label,state};
}
function itemMatches(item,ctx,cases){
  if(!ctx||!ctx.id)return false;
  try{
    if(typeof window.__caseRefMatches==='function'){
      return !!window.__caseRefMatches(item,ctx.id,ctx.label,cases||[]);
    }
  }catch(_e){}
  const itemId=safeText(item&&(item.caseId||item.case_id));
  if(itemId)return itemId===ctx.id;
  return !!ctx.label&&safeText(item&&(item.caseLabel||item.case_label))===ctx.label;
}
function caseMatches(record,ctx){
  if(!ctx||!ctx.id)return false;
  const recordId=safeText(record&&(record.id||record.caseId));
  return recordId===ctx.id
    ||(!recordId&&!!ctx.label&&safeText(record&&record.label)===ctx.label);
}
function syncBranding(){
  const sourceTitle=document.querySelector('#startHeroCard .hero-copy h1');
  const title=(sourceTitle&&sourceTitle.textContent||'Betreuungsbüro')
    .replace(/\s+[-–]\s+Betreuungssoftware\s*$/i,'').trim();
  const titleHost=document.getElementById('startTodayOverviewTitle');
  if(titleHost)titleHost.textContent=title||'Betreuungsbüro';
  const target=document.getElementById('startTodayBrandLogo');
  const source=document.querySelector('#heroLogo img')||document.querySelector('#workspaceBrandSource img');
  if(target&&source){
    const clone=source.cloneNode(true);
    clone.removeAttribute('id');clone.alt='';clone.setAttribute('aria-hidden','true');
    target.classList.add('has-image');
    target.replaceChildren(clone);
  }else if(target){
    target.classList.remove('has-image');
    target.replaceChildren('BS');
  }
}
function updateScopeButtons(hasCase,effectiveScope){
  caseButton.disabled=!hasCase;
  caseButton.setAttribute('aria-pressed',String(effectiveScope==='case'));
  allButton.setAttribute('aria-pressed',String(effectiveScope==='all'));
  caseButton.title=hasCase?'Nur Einträge des geöffneten Falls':'Zurzeit ist kein Fall geöffnet';
}
function metricHTML(item,value){
  const addLabel=item.key==='mail'?'Neue E-Mail verfassen':'Neu anlegen: '+item.label;
  return '<div class="start-today-metric">'
    +'<button type="button" class="start-today-metric-open" data-start-today-open="'+item.key+'" title="'+item.title+' öffnen">'
    +'<span class="start-today-metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24">'+item.icon+'</svg></span>'
    +'<span class="start-today-metric-copy"><span class="start-today-metric-value">'+Number(value||0).toLocaleString('de-DE')+'</span>'
    +'<span class="start-today-metric-label">'+item.label+'</span></span></button>'
    +'<button type="button" class="start-today-metric-add" data-start-today-open="'+item.key+'" data-start-today-quick="true" title="'+addLabel+'" aria-label="'+addLabel+'">+</button>'
    +'</div>';
}
async function collect(){
  const loaded=await Promise.all([
    safeCall(()=>window.__calEventsAll?window.__calEventsAll():[],[]),
    safeCall(()=>window.__todoItemsAll?window.__todoItemsAll():[],[]),
    safeCall(()=>window.__dashAllCases?window.__dashAllCases():[],[])
  ]);
  let events=Array.isArray(loaded[0])?loaded[0]:[];
  let todos=Array.isArray(loaded[1])?loaded[1]:[];
  let cases=(Array.isArray(loaded[2])?loaded[2]:[]).map(record=>({
    ...record,id:record&&(record.id||record.caseId)||''
  }));
  const ctx=activeContext(cases);
  if(!cases.length&&ctx.state&&ctx.state.caseData){
    cases=[{id:ctx.id,label:ctx.label,caseData:ctx.state.caseData}];
  }
  const effective=requestedScope==='case'&&ctx.id?'case':'all';
  if(effective==='case'){
    events=events.filter(item=>itemMatches(item,ctx,cases));
    todos=todos.filter(item=>itemMatches(item,ctx,cases));
    cases=cases.filter(record=>caseMatches(record,ctx));
  }
  const todoType=item=>{
    try{return typeof window.__todoItemType==='function'?window.__todoItemType(item):safeText(item&&item.itemType||'task')}catch(_e){return 'task'}
  };
  const counts={
    calendar:events.filter(item=>item&&isToday(item.startAt)).length,
    task:todos.filter(item=>item&&!item.done&&todoType(item)==='task'&&isToday(item.dueAt)).length,
    followup:todos.filter(item=>item&&!item.done&&todoType(item)==='followup'&&isToday(item.dueAt)).length,
    deadline:0,
    mail:0
  };
  cases.forEach(record=>{
    const data=record&&record.caseData||{};
    (Array.isArray(data.fristen)?data.fristen:[]).forEach(item=>{
      if(!item||safeText(item.status).toLowerCase()==='erledigt'||!isToday(item.dueDate))return;
      counts.deadline+=1;
    });
  });
  counts.mail=await safeCall(
    ()=>window.__mxOverviewUnreadCount?window.__mxOverviewUnreadCount(effective==='case'?ctx.id:''):0,
    0
  );
  return {counts,ctx,effective};
}
async function refresh(){
  const run=++refreshRun;
  metricsHost.setAttribute('aria-busy','true');
  const now=new Date();
  dateHost.textContent='Heute · '
    +now.toLocaleDateString('de-DE',{day:'numeric',month:'long',year:'numeric'})
    +' · '+now.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})+' Uhr';
  dateHost.title='Aktueller Tag und lokale Uhrzeit';
  syncBranding();
  const result=await collect();
  if(run!==refreshRun)return null;
  updateScopeButtons(!!result.ctx.id,result.effective);
  metricsHost.innerHTML=METRICS.map(item=>metricHTML(item,result.counts[item.key])).join('');
  metricsHost.removeAttribute('aria-busy');
  return result;
}
async function initialize(detail){
  try{
    // Im Online-Modus erst nach dem vollstaendigen Einlesen des aktiven Falls zaehlen. So wird
    // weder kurz „Alle Fälle“ aktiviert noch eine Null-Zeile fuer den noch leeren Fall gezeigt.
    if(detail&&detail.mode==='online'){
      try{await Promise.resolve(window.__onlineInitialCaseReady)}catch(_e){}
    }
    // Das Profil ist kein harter Daten-Blocker; wenn sein Start-Promise bereits existiert, kurz
    // mitnehmen, damit Titel und Logo schon im ersten sichtbaren Frame stimmen.
    const officeReady=window.__officeProfileReadyPromise;
    if(officeReady&&typeof officeReady.then==='function'){
      await Promise.race([officeReady.catch(()=>null),new Promise(resolve=>setTimeout(resolve,1800))]);
    }
    await refresh();
  }finally{
    initialized=true;
    try{window.dispatchEvent(new CustomEvent('startTodayOverviewReady'))}catch(_e){}
  }
}
function openArea(kind,quick){
  try{
    if(kind==='calendar'&&typeof window.openCalendarFullView==='function'){
      const result=window.openCalendarFullView();
      if(quick)Promise.resolve(result).then(()=>window.__calendarShowNewForm&&window.__calendarShowNewForm());
      return result;
    }
    if(kind==='task'&&typeof window.openTodoFullView==='function'){
      const result=window.openTodoFullView();
      if(quick)Promise.resolve(result).then(()=>setTimeout(()=>window.__todoShowNewForm&&window.__todoShowNewForm(),80));
      return result;
    }
    if(kind==='deadline'&&typeof window.openFristenModal==='function'){
      const result=window.openFristenModal();
      if(quick)Promise.resolve(result).then(()=>setTimeout(()=>window.__frNew&&window.__frNew(),80));
      return result;
    }
    if(kind==='followup'&&quick&&window.__caseOverview&&typeof window.__caseOverview.openFollowupQuick==='function'){
      return window.__caseOverview.openFollowupQuick();
    }
    if(kind==='followup'){
      if(typeof window.__dashOpenFollowups==='function')return window.__dashOpenFollowups();
      if(typeof window.openCaseOverview==='function')return window.openCaseOverview();
    }
    if(kind==='mail'&&quick&&typeof window.__mxQuickCompose==='function')return window.__mxQuickCompose();
    if(kind==='mail'&&typeof window.openMailApp==='function')return window.openMailApp();
  }catch(_e){}
}
root.addEventListener('click',event=>{
  const scopeButton=event.target.closest('[data-scope]');
  if(scopeButton&&root.contains(scopeButton)&&!scopeButton.disabled){
    requestedScope=scopeButton.dataset.scope==='all'?'all':'case';
    try{localStorage.setItem(SCOPE_KEY,requestedScope)}catch(_e){}
    refresh();return;
  }
  const opener=event.target.closest('[data-start-today-open]');
  if(opener&&root.contains(opener))openArea(
    opener.dataset.startTodayOpen,
    opener.dataset.startTodayQuick==='true'||opener.closest('.start-today-quick')!==null
  );
});
window.__startTodayOverviewRefresh=refresh;
window.addEventListener('appLoginReady',event=>{
  window.__startTodayOverviewReadyPromise=initialize((event&&event.detail)||{});
});
window.addEventListener('focus',()=>{if(initialized)setTimeout(refresh,80)});
document.addEventListener('visibilitychange',()=>{if(initialized&&!document.hidden)refresh()});
const brandSource=document.getElementById('startHeroCard');
if(brandSource)new MutationObserver(syncBranding).observe(brandSource,{subtree:true,childList:true,characterData:true,attributes:true});
setInterval(()=>{if(initialized&&!document.hidden)refresh()},60000);
})();
/* Version 1.60 - Wohnungsbegehung/Inventarisierung und neutralisierte MV-Mitteilung. */
(function(){
  'use strict';
  const moduleStyle=document.createElement('style');
  moduleStyle.id='housing-inspection-and-court-notice-v160';
  moduleStyle.textContent=`
    .housing-protocol-head{margin-bottom:18px;padding:18px 20px;border-radius:10px;background:#173f66;color:#fff}
    .housing-protocol-head h1{margin:0 0 5px;font-size:23px;color:#fff}
    .housing-protocol-head p{margin:0;font-size:11px;opacity:.88}
    .housing-table-wrap{width:100%;overflow-x:auto;border:1px solid #b8c9d6;border-radius:8px;background:#fff}
    .housing-table{min-width:720px}
    .housing-table th{background:#173f66;color:#fff;font-size:10px;white-space:normal}
    .housing-table td{min-width:105px}
    .housing-table td:last-child{min-width:34px;width:34px;text-align:center}
    .housing-table textarea{min-height:42px!important;resize:vertical}
    .housing-table select{min-width:105px}
    .housing-empty-row td{padding:14px;color:#6f7f8a;text-align:center;font-style:italic}
    .housing-table-actions{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-top:7px}
    .housing-table-actions small{color:#6e7f8a}
    .court-notice-editor-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;align-items:start;margin-bottom:18px;padding-bottom:14px;border-bottom:2px solid #173f66}
    .court-notice-editor-head h1{margin:0;color:#173f66;font-size:22px}
    .court-notice-editor-head p{margin:5px 0 0;color:#61717d;font-size:11px;line-height:1.4}
    .court-notice-editor-badge{padding:5px 9px;border-radius:999px;background:#e8f1f7;color:#173f66;font-size:10px;font-weight:800;white-space:nowrap}
    @media print{
      .housing-protocol-head,.housing-table th{print-color-adjust:exact;-webkit-print-color-adjust:exact}
      .housing-table-wrap{overflow:visible;border-radius:0}
      .housing-table{min-width:0;font-size:7.5pt}
      .housing-table th,.housing-table td{padding:1mm}
      .housing-table td:last-child,.housing-table th:last-child{display:none}
      .housing-table-actions{display:none!important}
      .housing-protocol-head{border-radius:0;padding:5mm}
      .court-notice-editor-badge{display:none}
    }`;
  document.head.appendChild(moduleStyle);
  const HOUSING_ID='housing_inspection_inventory';
  const NOTICE_ID='court_payment_notice';

  const housingDefinition={
    id:HOUSING_ID,title:'Wohnungsbegehung & Inventarisierung',icon:'WB',group:'cat_06',
    template:'Modulares Wohnungsbegehungs- und Inventarisierungsprotokoll',
    templateDate:'interne, aus einer Strukturvorlage abgeleitete Arbeitsfassung',
    pages:'dynamisch',author:'Betreuungsbüro',
    authority:'interne Dokumentation; keine amtliche Originalvorlage',sourceUrl:'',sourceLabel:''
  };
  const noticeDefinition={
    id:NOTICE_ID,title:'Mitteilung nach Mitteilungsverordnung',icon:'MV',group:'cat_03',
    template:'Neutralisierte Mitteilung von Zahlungsdaten',
    templateDate:'interne, aus einer Strukturvorlage abgeleitete Arbeitsfassung',
    pages:'1 Seite',author:'Betreuungsbüro',
    authority:'Empfangendes Amtsgericht / zuständige Behördenleitung',sourceUrl:'',sourceLabel:''
  };
  if(!REPORTS.some(report=>report.id===HOUSING_ID))REPORTS.push(housingDefinition);
  if(!REPORTS.some(report=>report.id===NOTICE_ID))REPORTS.push(noticeDefinition);

  const table=(id,label,columns,addLabel='Zeile hinzufügen',hint='Zeilen können jederzeit ergänzt oder gelöscht werden.')=>({
    id,label,type:'housingTable',columns,addLabel,hint,full:true
  });
  const col=(key,label,type='text',options=[])=>({key,label,type,options});

  SCHEMAS[HOUSING_ID]={sections:[
    {title:'1. Termin und Anlass',fields:[
      {id:'hi_date',label:'Datum',type:'date',required:true},{id:'hi_start',label:'Beginn (Uhrzeit)',type:'text'},
      {id:'hi_end',label:'Ende (Uhrzeit)',type:'text'},{id:'hi_reason',label:'Anlass der Begehung / Öffnung',type:'textarea',full:true}
    ]},
    {title:'2. Objekt- und Wohnungsdaten',fields:[
      {id:'hi_address',label:'Straße / Hausnummer',type:'text',sourcePath:'person.address',required:true},
      {id:'hi_postal_city',label:'PLZ / Ort',type:'text',sourcePath:'person.postalCity'},
      {id:'hi_building',label:'Gebäude / Hauseingang / Aufgang',type:'text'},
      {id:'hi_unit',label:'Wohnungsnummer',type:'text'},{id:'hi_floor',label:'Geschoss / Etage',type:'text'},
      {id:'hi_main_rooms',label:'Haupträume',type:'text'},
      {id:'hi_access_notes',label:'Zugangssituation / Besonderheiten',type:'textarea',full:true}
    ]},
    {title:'3. Nebenräume und Außenbereiche',fields:[
      table('hi_ancillary','Zugeordnete Bereiche',[
        col('area','Bereich'),col('location','Lage / Zugang'),col('condition','Zustand / Auflagen'),col('rentalInventory','Mietinventar')
      ],'Bereich hinzufügen')
    ]},
    {title:'4. Beteiligte und anwesende Personen',fields:[
      table('hi_participants','Beteiligte Personen',[
        col('name','Name'),col('role','Funktion / Beziehung'),col('organization','Organisation / Kontakt'),
        col('present','Anwesend von/bis'),col('signatureNote','Unterschrift / Vermerk')
      ],'Person hinzufügen')
    ]},
    {title:'5. Grundlage, Zutritt und Öffnung',fields:[
      {id:'hi_legal_basis',label:'Grundlage des Zutritts',type:'checks',options:['Betreuerbestellung / Aufgabenkreis geprüft','Einverständnis / Schlüsselübergabe','Schlüsseldienst','Polizei / Behörde beteiligt','Zeuginnen / Zeugen anwesend'],full:true},
      table('hi_access_log','Dokumentation von Zutritt und Öffnung',[
        col('time','Zeit'),col('action','Handlung / Zugang'),col('performedBy','Ausgeführt durch'),col('witness','Zeuge / Vermerk')
      ],'Vorgang hinzufügen')
    ]},
    {title:'6. Foto- und Videodokumentation',fields:[
      {id:'hi_media_types',label:'Dokumentationsarten',type:'checks',options:['Fotos gefertigt','Video gefertigt','Übersichtsaufnahmen','Detailaufnahmen'],full:true},
      {id:'hi_media_notes',label:'Datei-/Foto-Nummern, Speichermedium und Besonderheiten',type:'textarea',full:true}
    ]},
    {title:'7. Schlüsselverzeichnis',fields:[
      table('hi_keys','Schlüssel',[
        col('number','Nr.'),col('type','Schlüsselart / Kennzeichnung'),col('count','Anzahl','number'),
        col('found','Vorgefunden / erhalten von'),col('whereabouts','Weiterer Verbleib / Übergabe')
      ],'Schlüsselzeile hinzufügen')
    ]},
    {title:'8. Zählerstände und Versorgung',fields:[
      table('hi_meters','Zählerstände',[
        col('utility','Versorgung'),col('meterNumber','Zählernummer'),col('reading','Stand'),
        col('unit','Einheit'),col('dateTime','Abgelesen am / Uhrzeit'),col('photo','Foto-Nr.')
      ],'Zähler hinzufügen'),
      {id:'hi_supply_state',label:'Versorgungszustand',type:'checks',options:['Strom eingeschaltet','Wasser geöffnet','Gas / Heizung in Betrieb','Abgestellt / gesichert'],full:true}
    ]},
    {title:'9. Unmittelbare Gefahren und dringender Handlungsbedarf',fields:[
      table('hi_hazards','Festgestellte Gefahren / Sofortmaßnahmen',[
        col('hazard','Gefahr / Feststellung'),col('location','Ort'),col('measure','Sofortmaßnahme'),
        col('responsible','Verantwortlich'),col('deadline','Frist / Status')
      ],'Feststellung hinzufügen')
    ]},
    {title:'10. Raumbezogene Zustandsaufnahme',fields:[
      table('hi_rooms','Wohnungszustand je Raum / Bereich',[
        col('room','Raum / Bereich'),col('condition','Allgemeiner Zustand'),col('damage','Schäden / Mängel / Auffälligkeiten'),
        col('items','Inhalt / Inventar'),col('photo','Foto-Nr.'),col('action','Weiterer Handlungsbedarf')
      ],'Raum hinzufügen')
    ]},
    {title:'11. Persönliche Dokumente und sensible Unterlagen',fields:[
      table('hi_documents','Dokumente und Unterlagen',[
        col('number','Nr.'),col('foundAt','Fundort'),col('document','Dokument / Unterlage'),
        col('period','Zeitraum / Aktenzeichen'),col('condition','Zustand / Bemerkung'),col('photo','Foto-Nr.')
      ],'Dokument hinzufügen')
    ]},
    {title:'12. Medikamente, Hilfsmittel und Versorgung',fields:[
      table('hi_medication','Medikamente und Hilfsmittel',[
        col('number','Nr.'),col('item','Gegenstand / Medikament'),col('foundAt','Fundort'),
        col('quantity','Menge / Bestand'),col('expiry','Verfall / Hinweise')
      ],'Eintrag hinzufügen'),
      {id:'hi_health_notes',label:'Besondere Hinweise (Datenschutz, Gesundheit, dringende Versorgung)',type:'textarea',full:true}
    ]},
    {title:'13. Inventar- und Sicherstellungsliste für Wertgegenstände',fields:[
      table('hi_valuables','Einzelgegenstände',[
        col('inventoryNo','Inventar-Nr.'),col('foundAt','Fundort'),col('description','Genaue Beschreibung / Merkmale'),
        col('serial','Marke / Modell / Seriennummer'),col('condition','Zustand / Funktion'),
        col('ownership','Vermutetes Eigentum / Nachweis'),col('packaging','Verpackung / Siegel-Nr.'),
        col('whereabouts','Verbleib / Übernahme')
      ],'Wertgegenstand hinzufügen','Jeder Gegenstand ist eine eigene, frei ergänz- oder löschbare Zeile.')
    ]},
    {title:'14. Bargeldzählung',fields:[
      table('hi_cash','Bargeld',[
        col('currency','Währung'),col('denomination','Stückelung'),col('count','Anzahl','number'),
        col('subtotal','Zwischensumme'),col('foundAt','Fundort'),col('countedBy','Gezählt von / im Beisein von'),
        col('packaging','Verpackung / Siegel-Nr.')
      ],'Bargeldzeile hinzufügen'),
      {id:'hi_cash_total_notes',label:'Gesamtsummen / Zählhinweise',type:'textarea',full:true}
    ]},
    {title:'15. Zahlungsmittel, Kontenhinweise und Datenträger',fields:[
      table('hi_payment_media','Zahlungsmittel und Datenträger',[
        col('number','Nr.'),col('type','Art / Beschreibung'),col('foundAt','Fundort'),
        col('identifier','Kennzeichnung / letzte Ziffern'),col('security','Sicherung / Verbleib'),col('photo','Foto-/Siegel-Nr.')
      ],'Eintrag hinzufügen')
    ]},
    {title:'16. Verwahrung und Rechte Dritter',fields:[
      {id:'hi_lien_status',label:'Mögliche Verwahrungs- oder Pfandrechte',type:'select',options:['','keine Hinweise','Recht ausdrücklich erklärt','unklar / zu prüfen']},
      {id:'hi_lien_notes',label:'Betroffene Räume / Gegenstände, Erklärung und weitere Schritte',type:'textarea',full:true},
      table('hi_chain','Übergabe- und Verwahrungskette',[
        col('dateTime','Datum / Uhrzeit'),col('item','Inventar / Siegel-Nr.'),col('from','Übergeben von'),
        col('to','Übernommen durch'),col('purpose','Aufbewahrungsort / Zweck'),col('receipt','Quittung / Vermerk')
      ],'Übergabe hinzufügen')
    ]},
    {title:'17. Abschlussfeststellungen',fields:[
      {id:'hi_final_state',label:'In der Wohnung verbleibende Gegenstände / Sicherungsmaßnahmen / Verschlusszustand',type:'textarea',full:true},
      {id:'hi_open_points',label:'Offene Punkte, Widersprüche und weitere Mitwirkung',type:'textarea',full:true}
    ]},
    {title:'18. Abschluss und Unterschriften',fields:[
      table('hi_signatures','Bestätigung des protokollierten Ablaufs',[
        col('name','Name / Funktion'),col('placeDate','Ort, Datum und Uhrzeit'),col('signature','Unterschrift / Vermerk')
      ],'Unterschriftszeile hinzufügen'),
      {id:'hi_signature_notes',label:'Ergänzende Bemerkungen zu Unterschriften oder Verweigerungen',type:'textarea',full:true}
    ]}
  ]};

  SCHEMAS[NOTICE_ID]={sections:[
    {title:'Empfangsstelle',fields:[
      {id:'mv_recipient',label:'Empfangendes Amtsgericht / Behördenleitung',type:'text',required:true,sourcePath:'care.courtName'},
      {id:'mv_reference',label:'Aktenzeichen / Bezug',type:'text',sourcePath:'care.fileNumber'}
    ]},
    {title:'Natürliche Person',fields:[
      {id:'mv_last_name',label:'Familienname',type:'text',required:true,sourcePath:'person.lastName'},
      {id:'mv_first_name',label:'Vorname',type:'text',required:true,sourcePath:'person.firstName'},
      {id:'mv_birth_date',label:'Geburtsdatum',type:'text',required:true,sourcePath:'person.birthDate'},
      {id:'mv_birth_name',label:'Geburtsname',type:'text'},
      {id:'mv_tax_id',label:'Steuerliche Identifikationsnummer',type:'text',sourcePath:'person.taxId'}
    ]},
    {title:'Juristische Person / Personenvereinigung / Vermögensmasse',fields:[
      {id:'mv_company',label:'Firma oder Name',type:'text'},
      {id:'mv_business_id',label:'Wirtschafts-Identifikationsnummer',type:'text'},
      {id:'mv_elster_tax_no',label:'Steuernummer im ELSTER-Format (falls Wirtschafts-ID noch nicht bekannt)',type:'text',full:true}
    ]},
    {title:'Anschrift und Rückmeldung',fields:[
      {id:'mv_street',label:'Straße',type:'text',sourcePath:'person.street'},
      {id:'mv_house_no',label:'Hausnummer / Zusatz',type:'text',sourcePath:'person.houseNumber',combo:'sd_hausnummer'},
      {id:'mv_postal',label:'Postleitzahl',type:'text',sourcePath:'person.postalCode',combo:'sd_plz'},
      {id:'mv_city',label:'Ort',type:'text',sourcePath:'person.city',combo:'sd_ort'},
      {id:'mv_postbox',label:'Postfach (optional)',type:'text'},
      {id:'mv_postbox_city',label:'Postfach-PLZ / Ort',type:'text'},
      {id:'mv_email',label:'E-Mail-Adresse für Empfangsbestätigung',type:'text',sourcePath:'person.email'}
    ]},
    {title:'Einwilligung und Abschluss',fields:[
      {id:'mv_consent',label:'Einwilligung zur Speicherung und regelmäßigen Übermittlung der Daten',type:'select',options:['','erteilt','nicht erteilt'],required:true},
      {id:'mv_place',label:'Ort',type:'text',sourcePath:'person.city',combo:'sd_ort'},
      {id:'mv_date',label:'Datum',type:'date',required:true}
    ]}
  ]};

  const housingTableFields=SCHEMAS[HOUSING_ID].sections.flatMap(section=>section.fields).filter(field=>field.type==='housingTable');
  const priorSeed=seedReport;
  seedReport=function(reportId){
    priorSeed(reportId);
    if(reportId!==HOUSING_ID)return;
    const report=state.reports[HOUSING_ID];
    if(report.meta.housingTablesInitialized)return;
    housingTableFields.forEach(field=>{
      if(!report.fields[field.id])report.fields[field.id]={value:[{}],source:'empty',reviewed:true};
    });
    report.meta.housingTablesInitialized=true;
    report.meta.updatedAt=new Date().toISOString();
    saveState();
  };
  window.seedReport=seedReport;

  function housingCell(field,row,rowIndex,column){
    const value=row?.[column.key]??'',common=`data-table="${escAttr(field.id)}" data-row="${rowIndex}" data-col="${escAttr(column.key)}"`;
    if(column.type==='textarea')return `<textarea ${common}>${esc(value)}</textarea>`;
    if(column.type==='select')return `<select ${common}>${(column.options||[]).map(option=>`<option ${String(value)===String(option)?'selected':''}>${esc(option)}</option>`).join('')}</select>`;
    return `<input ${common} type="${column.type==='number'?'number':column.type==='date'?'date':'text'}" ${column.type==='number'?'step="0.01"':''} value="${escAttr(value)}">`;
  }
  function renderHousingTable(field,value){
    const rows=Array.isArray(value)?value:[];
    const body=rows.length?rows.map((row,index)=>`<tr>${field.columns.map(column=>`<td>${housingCell(field,row,index,column)}</td>`).join('')}<td class="no-print"><button type="button" title="Zeile löschen" onclick="removeTableRow('${escAttr(field.id)}',${index})">×</button></td></tr>`).join(''):`<tr class="housing-empty-row"><td colspan="${field.columns.length+1}">Noch keine Zeile vorhanden.</td></tr>`;
    return `<div class="housing-table-wrap"><table class="data-table housing-table"><thead><tr>${field.columns.map(column=>`<th>${esc(column.label)}</th>`).join('')}<th class="no-print"></th></tr></thead><tbody>${body}</tbody></table></div><div class="housing-table-actions no-print"><small>${rows.length} Zeile${rows.length===1?'':'n'}</small><button type="button" class="btn light" onclick="addTableRow('${escAttr(field.id)}',{})">${esc(field.addLabel||'Zeile hinzufügen')}</button></div>`;
  }

  const priorRenderField=renderField;
  renderField=function(field){
    if(field.type!=='housingTable')return priorRenderField(field);
    const entry=state.reports[currentReport].fields[field.id]||{value:[],source:'empty',reviewed:true};
    const source=isEmpty(entry.value)?'empty':(entry.source||'manual');
    return `<div class="field full" data-wrap="${escAttr(field.id)}"><label class="main-label"><span class="source-badge source-${source}" data-sourcebadge="${escAttr(field.id)}">${SOURCE_LABELS[source]||'-'}</span><span>${esc(field.label)}</span></label>${renderHousingTable(field,entry.value)}${field.hint?`<div class="hint">${esc(field.hint)}</div>`:''}</div>`;
  };
  window.renderField=renderField;

  const priorRenderHeader=renderReportHeader;
  renderReportHeader=function(def,report){
    if(def?.id===HOUSING_ID)return `<div class="housing-protocol-head"><h1>${esc(def.title)}</h1><p>Modulares Protokoll für Zutritt, Zustand, Unterlagen, Inventar, Wertgegenstände, Verwahrung und Abschluss. Alle Tabellenzeilen sind im Editor frei ergänz- und löschbar.</p></div>`;
    if(def?.id===NOTICE_ID)return `<div class="court-notice-editor-head"><div><h1>${esc(def.title)}</h1><p>Neutralisierte Arbeitsfassung. Beim Originalexport wird ein eigenständig aufgebautes A4-Dokument erzeugt; Inhalte und Unterschrift der Referenz-PDF werden nicht übernommen.</p></div><span class="court-notice-editor-badge">A4-Originalexport</span></div>`;
    return priorRenderHeader(def,report);
  };
  window.renderReportHeader=renderReportHeader;

  OFFICIAL_PDF_TEMPLATES[NOTICE_ID]={
    elementId:'',fileName:'Mitteilung_nach_Mitteilungsverordnung.pdf',
    title:'Mitteilung nach Mitteilungsverordnung',version:'interne Arbeitsfassung',
    pages:1,authority:'Amtsgericht / zuständige Behördenleitung',mappingVersion:1,
    status:'programmatic-layout',tested:true,ready:true,mode:'generated',
    note:'Eigenständig erzeugtes A4-Layout ohne eingebettete personenbezogene Quelldaten.'
  };

  const priorGetExportOptions=window.getExportOptions||getExportOptions;
  const patchedGetExportOptions=function(id){
    const options=priorGetExportOptions(id);
    if(id===HOUSING_ID){
      options.print=true;options.letterhead=false;options.original=false;options.combined=false;options.defaultMode='print';
    }
    if(id===NOTICE_ID){
      const saved=state.ui?.exportOptions?.[id]||{};
      options.original=true;options.originalTemplateReady=true;
      if(!saved.defaultMode)options.defaultMode='original';
    }
    return options;
  };
  window.getExportOptions=patchedGetExportOptions;
  getExportOptions=patchedGetExportOptions;

  function noticeValue(id){return String(state.reports?.[NOTICE_ID]?.fields?.[id]?.value??'').trim()}
  function noticeSafe(value){return typeof pdfSafeText==='function'?pdfSafeText(String(value??'')):String(value??'').replace(/[^\x20-\x7e\u00c0-\u00ff]/g,' ')}
  function noticeWrap(text,font,size,width){
    const words=noticeSafe(text).split(/\s+/).filter(Boolean),lines=[];let line='';
    for(const word of words){const next=line?`${line} ${word}`:word;if(font.widthOfTextAtSize(next,size)<=width)line=next;else{if(line)lines.push(line);line=word}}
    if(line)lines.push(line);return lines.length?lines:[''];
  }
  async function createCourtNoticePdf(){
    if(!window.PDFLib)throw new Error('PDF-Bibliothek konnte nicht geladen werden.');
    const pdf=await PDFLib.PDFDocument.create(),page=pdf.addPage([595.28,841.89]);
    const regular=await pdf.embedFont(PDFLib.StandardFonts.Helvetica),bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const blue=PDFLib.rgb(23/255,63/255,102/255),soft=PDFLib.rgb(235/255,242/255,247/255),ink=PDFLib.rgb(.08,.11,.14),muted=PDFLib.rgb(.36,.42,.47),line=PDFLib.rgb(.55,.62,.68);
    const x=47,width=501;let y=806;
    const drawText=(text,dx,dy,size=9,font=regular,color=ink)=>page.drawText(noticeSafe(text),{x:dx,y:dy,size,font,color});
    const drawSection=(title,rows)=>{
      page.drawRectangle({x,y:y-19,width,height:21,color:soft,borderColor:line,borderWidth:.55});
      drawText(title,x+7,y-12,10,bold,blue);y-=21;
      for(const row of rows){
        const labelWidth=row.labelWidth||168,rowHeight=row.height||24,value=noticeValue(row.id);
        page.drawRectangle({x,y:y-rowHeight,width,height:rowHeight,borderColor:line,borderWidth:.55});
        page.drawLine({start:{x:x+labelWidth,y},end:{x:x+labelWidth,y:y-rowHeight},thickness:.55,color:line});
        drawText(row.label,x+7,y-15,8.4,row.emphasis?bold:regular,ink);
        const lines=noticeWrap(value,regular,9.2,width-labelWidth-14).slice(0,rowHeight>26?2:1);
        lines.forEach((text,index)=>drawText(text,x+labelWidth+7,y-15-index*11,9.2,regular,ink));
        y-=rowHeight;
      }
      y-=10;
    };

    const court=noticeValue('mv_recipient')||state.caseData?.care?.courtName||'Amtsgericht / Behördenleitung';
    drawText('An die Behördenleitung',x,y,10.2,bold,ink);y-=14;
    drawText(court,x,y,10.2,regular,ink);y-=27;
    drawText('Mitteilung von Zahlungen nach der Mitteilungsverordnung',x,y,15,bold,blue);y-=19;
    drawText('Datenerfassung für steuerlich relevante Zahlungsmitteilungen',x,y,9.2,regular,muted);
    const ref=noticeValue('mv_reference');if(ref)drawText(`Bezug / Aktenzeichen: ${ref}`,380,y,8.2,regular,muted);
    y-=25;

    drawSection('Natürliche Person',[
      {label:'Familienname *',id:'mv_last_name'},{label:'Vorname *',id:'mv_first_name'},
      {label:'Geburtsdatum *',id:'mv_birth_date'},{label:'Geburtsname',id:'mv_birth_name'},
      {label:'Steuerliche Identifikationsnummer',id:'mv_tax_id',height:27}
    ]);
    drawSection('Juristische Person / Personenvereinigung / Vermögensmasse',[
      {label:'Firma oder Name',id:'mv_company'},
      {label:'Wirtschafts-Identifikationsnummer',id:'mv_business_id',height:27},
      {label:'Alternativ: Steuernummer im ELSTER-Format',id:'mv_elster_tax_no',height:28}
    ]);
    drawSection('Anschrift und Empfangsbestätigung',[
      {label:'Straße',id:'mv_street'},{label:'Hausnummer / Zusatz',id:'mv_house_no'},
      {label:'Postleitzahl',id:'mv_postal'},{label:'Ort',id:'mv_city'},
      {label:'Postfach (optional)',id:'mv_postbox'},{label:'Postfach-PLZ / Ort',id:'mv_postbox_city'},
      {label:'E-Mail-Adresse',id:'mv_email',height:27}
    ]);

    const consent=noticeValue('mv_consent')||'nicht ausgewählt';
    drawText(`Einwilligung zur Speicherung und regelmäßigen Übermittlung: ${consent}`,x,y,8.7,bold,ink);y-=24;
    const place=noticeValue('mv_place'),rawDate=noticeValue('mv_date');
    const date=/^\d{4}-\d{2}-\d{2}$/.test(rawDate)?rawDate.split('-').reverse().join('.'):rawDate;
    drawText([place,date].filter(Boolean).join(', '),x,y,9.2,regular,ink);
    page.drawLine({start:{x,y:y-8},end:{x:x+205,y:y-8},thickness:.65,color:line});
    drawText('Ort, Datum',x,y-20,7.5,regular,muted);

    const docOptions=typeof getDocumentOptions==='function'?getDocumentOptions(NOTICE_ID):{};
    let signatureDrawn=false;
    if(docOptions?.signatureId&&docOptions.signatureId!=='none'&&docOptions.signatureId!=='blank'&&typeof phase3EmbedSignature==='function'){
      try{
        const signature=await phase3EmbedSignature(pdf);
        if(signature){const dimensions=signature.scaleToFit(145,42);page.drawImage(signature,{x:365,y:y-8,width:dimensions.width,height:dimensions.height});signatureDrawn=true}
      }catch(_error){}
    }
    page.drawLine({start:{x:330,y:y-8},end:{x:x+width,y:y-8},thickness:.65,color:line});
    drawText(signatureDrawn?`${OFFICE.name} - Unterschrift`:'Unterschrift',330,y-20,7.5,regular,muted);
    page.drawLine({start:{x,y:43},end:{x:x+width,y:43},thickness:.7,color:blue});
    /* Angleichung an den Briefkopf (Nutzerentscheidung 06.09.2026): die eine Fusszeile entsteht aus
       denselben Bausteinen wie die Briefzeile, damit Kontaktdaten nur an einer Stelle gepflegt werden.
       Der Resolver laesst leere Abschnitte samt Trenner wegfallen; ohne Kartenblock bleibt es beim
       bisherigen Literal. Bank, Steuernummer und Telefon gehoeren NICHT auf dieses Behoerdenformular. */
    const fussZeile=(()=>{
      try{
        if(typeof window.__briefkopfZeile==='function'){
          const t=window.__briefkopfZeile('INHABER (TITEL) | ANSCHRIFT | E-MAIL',{});
          if(t&&String(t).trim())return t;
        }
      }catch(_e){}
      return `${officeNameWithDegree()} | ${OFFICE.address} | ${OFFICE.email}`;
    })();
    drawText(fussZeile,x,29,7.2,regular,muted);
    return {bytes:new Uint8Array(await pdf.save({useObjectStreams:false})),log:{filled:[],missing:[]},unmapped:[]};
  }
  window.createCourtNoticePdf=createCourtNoticePdf;

  const priorCreateOfficialPdf=createOfficialPdf;
  createOfficialPdf=async function(reportId){
    if(reportId===NOTICE_ID)return createCourtNoticePdf();
    return priorCreateOfficialPdf(reportId);
  };
  window.createOfficialPdf=createOfficialPdf;

  const priorDiagnostics=officialTemplateDiagnostics;
  officialTemplateDiagnostics=function(reportId){
    if(reportId!==NOTICE_ID)return priorDiagnostics(reportId);
    const fields=allSchemaFields(reportId),requiredMissing=fields.filter(field=>field.required&&isEmpty(reportFieldValue(reportId,field.id))).map(field=>field.label);
    return {
      cfg:OFFICIAL_PDF_TEMPLATES[NOTICE_ID],schemaTotal:fields.length,mappedApp:fields.length,mappedPdf:fields.length,pdfTotal:fields.length,
      requiredMissing,filledUnmapped:[],schemaUnmapped:[],invalidPdfNames:[],pdfUnused:[],formatWarnings:[]
    };
  };
  window.officialTemplateDiagnostics=officialTemplateDiagnostics;

  const priorOfficialHtml=officialDiagnosticsHTML;
  officialDiagnosticsHTML=function(reportId){
    if(reportId!==NOTICE_ID)return priorOfficialHtml(reportId);
    const diagnostics=officialTemplateDiagnostics(reportId),missing=diagnostics.requiredMissing;
    return `<div class="official-template-status"><h4>Eigenständig erzeugtes A4-Dokument</h4><div class="official-status-grid"><div class="official-status-item"><strong>${diagnostics.mappedApp}/${diagnostics.schemaTotal}</strong><span>Arbeitsfelder im Layout</span></div><div class="official-status-item"><strong>1</strong><span>Ausgabeseite</span></div><div class="official-status-item"><strong>${missing.length}</strong><span>fehlende Pflichtangaben</span></div><div class="official-status-item"><strong>0</strong><span>Quelldaten eingebettet</span></div></div><div class="official-status-line ${missing.length?'warn':'ok'}">${missing.length?`Vor dem Versand noch ausfüllen: ${esc(missing.join(', '))}.`:'Alle Pflichtangaben sind vorhanden. Das PDF wird ohne Inhalte oder Unterschrift der Referenzdatei erzeugt.'}</div></div>`;
  };
  window.officialDiagnosticsHTML=officialDiagnosticsHTML;

  /* ══════════════ Formulareditor (Bauabschnitte 1–3, 24.08.2026) ══════════════
     Eigene Formulare des Bueros: Datenhaltung in der bueroweiten Sammlung 'custom_forms'
     (office_json; Lokal-/Aussendienstdateien erhalten sie spaeter eingebettet), Registrierung
     zur Laufzeit nach dem Vorbild der Housing/Notice-Bloecke weiter oben. Die Engine ist
     datengetrieben: REPORTS-Eintrag + SCHEMAS[id] genuegen, alles Weitere (Seitenleiste, KI,
     Export, Betreff, Dateinamen) speist sich generisch daraus. Die V159-Katalogzeile wird
     NIE beschrieben. */
  /* formulareditor-registrierung-start */
  const CF_GRUPPE='cat_custom';
  const CF_GRUNDTYPEN=['text','textarea','select','checks','date','number'];
  let __cfSammlung={version:1,forms:[],hiddenBuiltins:[]};
  const __cfVersteckt=new Map(); /* id -> {eintrag,index}: ausgeblendete Mitgelieferte, fuer das Wieder-Einblenden */

  /* Freitexte werden auch von einem direkten PUT (unter Umgehung des Editors) angenommen; da die
     Kuerzel in der Seitenleiste und Titel/Labels an vielen Stellen gerendert werden, werden hier
     ausbruchgefaehrliche Zeichen entfernt und Laengen begrenzt. So ist die Sammlung schon vor dem
     Rendern unschaedlich, unabhaengig vom Ausgabeort. */
  function __cfText(wert,grenze){
    return String(wert==null?'':wert).replace(/[<>]/g,'').replace(/\s+/g,' ').trim().slice(0,grenze||400);
  }
  function __cfKatalogSaeubern(id,katalog){
    const k=(katalog&&typeof katalog==='object')?katalog:{};
    return {
      id,title:__cfText(k.title,120)||'Formular',icon:__cfText(k.icon,6)||'EF',
      group:__cfText(k.group,40),groupLabel:__cfText(k.groupLabel,80),
      template:__cfText(k.template,120)||'--',templateDate:__cfText(k.templateDate,60)||'--',
      pages:__cfText(k.pages,40)||'dynamisch',author:__cfText(k.author,80)||'Betreuungsbüro',
      authority:__cfText(k.authority,120),sourceUrl:__cfText(k.sourceUrl,300),sourceLabel:__cfText(k.sourceLabel,160),
      templateKind:'custom'
    };
  }
  function __cfFeldSaeubern(feld){
    if(!feld||typeof feld!=='object'||!/^custom_[a-z0-9_]+$/.test(String(feld.id||'')))return null;
    const erlaubt=CF_GRUNDTYPEN.includes(feld.type)||feld.type==='customTable'||feld.type==='signatureExternal';
    const rein={id:feld.id,label:__cfText(feld.label,160)||'Feld',
      type:erlaubt?feld.type:'text',
      required:!!feld.required,full:!!feld.full||feld.type==='customTable',ai:!!feld.ai,hint:__cfText(feld.hint,300)};
    /* Unterschriftenzeile (Bestandstyp signatureExternal): reines Anzeige-/Druckelement -
       nie Pflicht, nie KI, keine Stammdaten-Quelle; signer + defaultValue gehoeren dazu. */
    if(rein.type==='signatureExternal'){
      rein.required=false;rein.ai=false;rein.full=feld.full!==false;
      rein.signer=__cfText(feld.signer,80)||'Unterzeichnende Person';
      rein.signatureRole='external';rein.defaultValue=feld.defaultValue!==false;
      return rein;
    }
    if(typeof feld.sourcePath==='string'&&/^[a-zA-Z0-9_.]{0,40}$/.test(feld.sourcePath)&&feld.sourcePath)rein.sourcePath=feld.sourcePath;
    if((rein.type==='select'||rein.type==='checks')&&Array.isArray(feld.options))
      rein.options=feld.options.map(o=>__cfText(o,120)).filter(o=>o).slice(0,60);
    if(rein.type==='customTable'){
      const spalten=(Array.isArray(feld.columns)?feld.columns:[]).map((c,i)=>({
        key:(String((c&&c.key)||'').replace(/[^a-z0-9_]/gi,'').slice(0,20)||('c'+(i+1))),
        label:__cfText(c&&c.label,60)||('Spalte '+(i+1)),
        type:['text','number','money'].includes(c&&c.type)?c.type:'text'
      })).slice(0,12);
      /* Spaltenschluessel muessen eindeutig sein, sonst ueberschreiben sich Zellen. */
      const gesehen=new Set();
      spalten.forEach((c,i)=>{while(gesehen.has(c.key))c.key=c.key+'_'+i;gesehen.add(c.key);});
      rein.columns=spalten.length?spalten:[{key:'c1',label:'Angabe',type:'text'}];
    }
    return rein;
  }
  /* Vordruck-Metadaten eines Eigenformulars (die Bytes liegen serverseitig, nicht hier). */
  function __cfPdfSaeubern(pdf){
    if(!pdf||typeof pdf!=='object')return null;
    const name=__cfText(pdf.fileName,300)||'vordruck.pdf';
    const rein={fileName:name,size:Math.max(0,Number(pdf.size)||0),seiten:Math.max(1,Math.min(60,Math.round(Number(pdf.seiten)||1)))};
    /* Verweis auf fremde PDF-Bytes: entweder einen statischen Amtsvorlagen-Block (tpl_...) beim
       Kopieren eines mitgelieferten Formulars, oder den Upload eines anderen Eigenformulars
       (customtpl:custom_...). Ohne Verweis nutzt die Registrierung den eigenen customtpl:id. */
    if(typeof pdf.quelleElementId==='string'&&/^([a-z0-9_]+|customtpl:custom_[a-z0-9_]+)$/.test(pdf.quelleElementId))
      rein.quelleElementId=pdf.quelleElementId;
    return rein;
  }
  /* Koordinatenkarte: gleiche Form wie OFFICIAL_COORDINATE_MAPS (text/checks). Streng gefiltert,
     damit nur endliche Positionen zu echten Feldkennungen ins Laufzeitmodell wandern. */
  function __cfPositionSaeubern(v){
    if(!v||typeof v!=='object')return null;
    const x=Number(v.x),y=Number(v.y),seite=Math.max(0,Math.round(Number(v.page)||0));
    if(!Number.isFinite(x)||!Number.isFinite(y))return null;
    const rein={page:seite,x:Math.round(x*10)/10,y:Math.round(y*10)/10,
      width:Math.max(10,Math.min(540,Math.round(Number(v.width)||150))),
      size:Math.max(5,Math.min(18,Math.round((Number(v.size)||9)*10)/10))};
    if(v.font==='courier')rein.font='courier';
    if(['money','date','upper'].includes(v.transform))rein.transform=v.transform;
    if(v.maxLines){rein.maxLines=Math.max(1,Math.min(6,Math.round(Number(v.maxLines)||1)));}
    /* Weitere Spec-Felder mitgelieferter Karten erhalten, damit kopierte Amtsvordrucke exakt
       so beschriftet werden wie das Original (Vorspann, Zeilenhoehe, Zeichenraster, Weissdeckung). */
    if(typeof v.prefix==='string'&&v.prefix)rein.prefix=v.prefix.replace(/[<>]/g,'').slice(0,40);
    if(Number.isFinite(Number(v.lineHeight)))rein.lineHeight=Math.max(4,Math.min(40,Number(v.lineHeight)));
    if(Number.isFinite(Number(v.charStep))&&Number(v.charStep)>0)rein.charStep=Math.max(1,Math.min(40,Number(v.charStep)));
    if(v.clear)rein.clear=true;
    return rein;
  }
  /* Erlaubte Kartenschluessel: eigene Feldkennungen (custom_...) ODER Stammdaten-Anker (stamm.key),
     Letztere entstehen beim Kopieren mitgelieferter Amtsvordrucke und werden zur Laufzeit von
     __stammwertV262 aufgeloest (createCoordinatePdf getValue). */
  function __cfKarteSchluesselOk(fid){return /^custom_[a-z0-9_]+$/.test(fid)||/^stamm\.[a-zA-Z]+$/.test(fid);}
  function __cfKarteSaeubern(karte){
    if(!karte||typeof karte!=='object')return null;
    let anzahl=0; const grenze=400;
    const text={};
    const qtext=(karte.text&&typeof karte.text==='object')?karte.text:{};
    for(const [fid,spec] of Object.entries(qtext)){
      if(anzahl>=grenze)break;
      if(!__cfKarteSchluesselOk(fid))continue;
      const rein=__cfPositionSaeubern(spec); if(!rein)continue;
      text[fid]=rein; anzahl++;
    }
    const checks={};
    const qchecks=(karte.checks&&typeof karte.checks==='object')?karte.checks:{};
    for(const [fid,opts] of Object.entries(qchecks)){
      if(anzahl>=grenze)break;
      if(!__cfKarteSchluesselOk(fid)||!opts||typeof opts!=='object')continue;
      const rein={};
      for(const [wert,spec] of Object.entries(opts)){
        if(anzahl>=grenze)break;
        const pos=__cfPositionSaeubern(spec); if(!pos)continue;
        rein[__cfText(wert,120)]={page:pos.page,x:pos.x,y:pos.y}; anzahl++;
      }
      if(Object.keys(rein).length)checks[fid]=rein;
    }
    if(!Object.keys(text).length&&!Object.keys(checks).length)return null;
    const ergebnis={text}; if(Object.keys(checks).length)ergebnis.checks=checks;
    return ergebnis;
  }
  function __cfNormalisieren(roh){
    const quelle=(roh&&typeof roh==='object')?roh:{};
    const forms=(Array.isArray(quelle.forms)?quelle.forms:[]).filter(f=>
      f&&typeof f.id==='string'&&/^custom_[a-z0-9_]+$/.test(f.id)
      &&f.katalog&&typeof f.katalog==='object'
      &&f.schema&&Array.isArray(f.schema.sections)).map(f=>({
        id:f.id,
        katalog:__cfKatalogSaeubern(f.id,f.katalog),
        schema:{sections:f.schema.sections.filter(a=>a&&Array.isArray(a.fields)).map(a=>({
          title:__cfText(a.title,120),fields:a.fields.map(__cfFeldSaeubern).filter(Boolean)}))},
        naechsteFeldnummer:Number(f.naechsteFeldnummer)||0,
        pdf:__cfPdfSaeubern(f.pdf),
        karte:__cfKarteSaeubern(f.karte),
        geaendertAm:__cfText(f.geaendertAm,40),geaendertVon:__cfText(f.geaendertVon,80)
      }));
    const hiddenBuiltins=Array.isArray(quelle.hiddenBuiltins)
      ?quelle.hiddenBuiltins.filter(x=>typeof x==='string'&&!x.startsWith('custom_')&&/^[a-z0-9_]+$/.test(x)):[];
    return {version:1,forms,hiddenBuiltins};
  }

  function __cfNeueFeldId(form){
    /* Stabile Kennungen: fortlaufende Nummer je Formular, wird beim Umbenennen nie neu vergeben,
       damit gespeicherte Falldaten (state.reports) erhalten bleiben. */
    const vergeben=new Set();
    for(const abschnitt of (form.schema&&form.schema.sections)||[])
      for(const feld of abschnitt.fields||[])if(feld&&feld.id)vergeben.add(feld.id);
    let n=(Number(form.naechsteFeldnummer)||0);
    let kandidat;
    do{n+=1;kandidat=form.id+'_f'+String(n).padStart(2,'0');}while(vergeben.has(kandidat));
    form.naechsteFeldnummer=n;
    return kandidat;
  }

  function __eigenformulareRegistrieren(sammlung){
    if(sammlung!==undefined)__cfSammlung=__cfNormalisieren(sammlung);
    const stand=__cfSammlung;

    /* 1) Verwaiste Eigenformulare abbauen (im Editor geloescht). Falldaten bleiben:
          normalizeState raeumt unbekannte report-Schluessel bewusst nicht ab. */
    const bekannt=new Set(stand.forms.map(f=>f.id));
    for(let i=REPORTS.length-1;i>=0;i--){
      const id=REPORTS[i]&&REPORTS[i].id;
      if(typeof id==='string'&&id.startsWith('custom_')&&!bekannt.has(id)){
        REPORTS.splice(i,1);
        /* Das Schema nur wegwerfen, wenn zu diesem Formular keine Falldaten mehr existieren.
           Sonst blieben archivierte Staende unrenderbar und exportierten als leere PDF. */
        let hatDaten=false;
        try{hatDaten=!!(typeof state!=='undefined'&&state.reports&&state.reports[id]);}catch(_e){}
        if(!hatDaten)delete SCHEMAS[id];
        /* Vordruck-Zuordnung eines geloeschten Eigenformulars entfernen. */
        try{if(typeof OFFICIAL_PDF_TEMPLATES!=='undefined')delete OFFICIAL_PDF_TEMPLATES[id];}catch(_e){}
        try{if(typeof OFFICIAL_COORDINATE_MAPS!=='undefined')delete OFFICIAL_COORDINATE_MAPS[id];}catch(_e){}
        try{if(window.__cfPdfBytesCache)window.__cfPdfBytesCache.delete(id);}catch(_e){}
      }
    }

    /* 2) Eigene Formulare registrieren bzw. aktualisieren — immer PAARWEISE mit Schema,
          denn renderReport greift ungeprueft auf SCHEMAS[id].sections zu. */
    /* Aussendienst: eine spaete Nachregistrierung (Online-Nachladen, Buero-Ereignis) darf
       abgewaehlte Eigenformulare nicht wieder einsetzen. Beim Parsen ist die Liste noch nicht
       gesetzt (der Lader fuellt sie asynchron) - dann gilt keine Einschraenkung. */
    const adErlaubt=Array.isArray(window.__adDokumentIds)?new Set(window.__adDokumentIds):null;
    for(const form of stand.forms){
      if(adErlaubt&&!adErlaubt.has(form.id))continue;
      const eintrag=Object.assign({templateKind:'custom'},form.katalog,{id:form.id});
      if(!eintrag.group||!(REPORT_GROUPS.some(g=>g.id===eintrag.group)||eintrag.group===CF_GRUPPE))eintrag.group=CF_GRUPPE;
      const vorhandenIdx=REPORTS.findIndex(r=>r&&r.id===form.id);
      if(vorhandenIdx>=0)Object.assign(REPORTS[vorhandenIdx],eintrag);
      else REPORTS.push(eintrag);
      SCHEMAS[form.id]=form.schema;
      /* 2b) Vordruck + Koordinatenkarte in die amtlichen Laufzeit-Register haengen, sobald beide
             vorliegen. mode:'flat' laesst createOfficialPdf ueber createCoordinatePdf laufen -
             genau wie bei den kuratierten Koordinaten-Vordrucken. Fehlt eines von beiden, bleibt
             das Formular ein reines Beiblatt-Dokument (kein Original-Export). */
      try{
        if(typeof OFFICIAL_PDF_TEMPLATES!=='undefined'&&typeof OFFICIAL_COORDINATE_MAPS!=='undefined'){
          const hatKarte=form.karte&&(Object.keys(form.karte.text||{}).length||Object.keys(form.karte.checks||{}).length);
          /* Bytes-Quelle: eigener Upload (customtpl:id) oder - beim Kopieren eines mitgelieferten
             Vordrucks - der statische Amtsvorlagen-Block/Upload des Originals (quelleElementId). */
          const elementId=(form.pdf&&form.pdf.quelleElementId)||('customtpl:'+form.id);
          if(form.pdf&&hatKarte){
            OFFICIAL_PDF_TEMPLATES[form.id]={ready:true,elementId,mode:'flat',
              pages:form.pdf.seiten||1,fileName:form.pdf.fileName||'vordruck.pdf',
              version:'Eigenvordruck',status:'custom',templateKind:'custom',tested:false,mappingVersion:1};
            OFFICIAL_COORDINATE_MAPS[form.id]=form.karte;
          }else{
            /* PDF hochgeladen, aber noch keine Position gesetzt (oder umgekehrt): Zuordnung ruht. */
            if(form.pdf)OFFICIAL_PDF_TEMPLATES[form.id]={ready:false,elementId,mode:'flat',
              pages:form.pdf.seiten||1,fileName:form.pdf.fileName||'vordruck.pdf',version:'Eigenvordruck',
              status:'custom',templateKind:'custom',note:'Die Positionszuordnung ist noch nicht abgeschlossen.'};
            else delete OFFICIAL_PDF_TEMPLATES[form.id];
            delete OFFICIAL_COORDINATE_MAPS[form.id];
          }
        }
      }catch(_e){}
    }

    /* 3) Gruppe "Eigene Formulare" nur fuehren, wenn sie gebraucht wird (leere Gruppen
          wuerden mitgerendert). */
    const brauchtGruppe=REPORTS.some(r=>r&&r.group===CF_GRUPPE);
    const gi=REPORT_GROUPS.findIndex(g=>g&&g.id===CF_GRUPPE);
    if(brauchtGruppe&&gi<0)REPORT_GROUPS.push({id:CF_GRUPPE,title:'Eigene Formulare'});
    if(!brauchtGruppe&&gi>=0)REPORT_GROUPS.splice(gi,1);

    /* 4) Ausblendliste anwenden. Nur die Laufzeitliste — Katalogzeile, Falldaten und
          Archivstaende bleiben unberuehrt; Wieder-Einblenden stellt den gemerkten Eintrag
          an seiner alten Stelle zurueck. */
    const verstecken=new Set(stand.hiddenBuiltins);
    for(const [id,info] of Array.from(__cfVersteckt.entries())){
      if(!verstecken.has(id)){
        if(!REPORTS.some(r=>r&&r.id===id))REPORTS.splice(Math.min(info.index,REPORTS.length),0,info.eintrag);
        __cfVersteckt.delete(id);
      }
    }
    for(let i=REPORTS.length-1;i>=0;i--){
      const r=REPORTS[i];
      if(r&&verstecken.has(r.id)&&!String(r.id).startsWith('custom_')){
        if(!__cfVersteckt.has(r.id))__cfVersteckt.set(r.id,{eintrag:r,index:i});
        REPORTS.splice(i,1);
      }
    }

    /* 5) Oberflaeche nachziehen. */
    try{if(typeof currentReport!=='undefined'&&currentReport&&!REPORTS.some(r=>r&&r.id===currentReport))currentReport=REPORTS[0]?REPORTS[0].id:'';}catch(_fehler){}
    try{ensureState()}catch(_fehler){}
    try{buildNav()}catch(_fehler){}
    try{if(typeof renderReport==='function'&&typeof currentReport!=='undefined'&&currentReport&&document.getElementById('reportContainer'))renderReport()}catch(_fehler){}
    return stand;
  }

  async function __customFormsSpeichern(neu){
    const sammlung=__cfNormalisieren(neu);
    if(!/^https?:$/.test(location.protocol))
      throw new Error('Eigene Formulare lassen sich nur im Online-Betrieb bearbeiten. Lokal- und Außendienstdateien erhalten sie beim Erzeugen.');
    const antwort=await fetch('/api/office-json/custom_forms',{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({data:sammlung})});
    if(!antwort.ok){
      const fehler=await antwort.json().catch(()=>({}));
      throw new Error(fehler.error||('Speichern fehlgeschlagen (HTTP '+antwort.status+').'));
    }
    __eigenformulareRegistrieren(sammlung);
    return sammlung;
  }

  /* Read-Modify-Write gegen verlorene Aenderungen bei zwei offenen Fenstern: erst den aktuellen
     Serverstand holen, die eine Aenderung darauf anwenden, dann schreiben. So loescht ein PUT nie
     Formulare, die inzwischen ein anderer Nutzer angelegt hat. Faellt der Refetch aus, wird der
     lokale Stand als Basis genommen (kein Datenverlust gegenueber dem alten Verhalten). */
  async function __customFormsMutieren(mutator){
    let basis=__cfSammlung;
    if(/^https?:$/.test(location.protocol)){
      try{
        const r=await fetch('/api/office-json/custom_forms',{credentials:'same-origin'});
        if(r.ok){const j=await r.json();if(j&&j.data)basis=__cfNormalisieren(j.data);}
      }catch(_fehler){}
    }
    const naechster=__cfNormalisieren(JSON.parse(JSON.stringify(basis)));
    mutator(naechster);
    return __customFormsSpeichern(naechster);
  }

  window.__eigenformulareRegistrieren=__eigenformulareRegistrieren;
  window.__customFormsSpeichern=__customFormsSpeichern;
  window.__customFormsMutieren=__customFormsMutieren;
  window.__customFormsStand=function(){return __cfSammlung};
  window.__cfNeueFeldId=__cfNeueFeldId;
  /* formulareditor-registrierung-ende */

  /* ─── Tabellenbaustein 'customTable' (Bauabschnitt 4): Eingabetabelle mit frei benannten
     Spalten. state, Zeilen-Hinzufuegen/-Loeschen und der delegierte [data-table]-Listener sind
     generisch (updateTableCell/addTableRow/removeTableRow) — nur das Rendern ist neu. ─── */
  function cfSpaltenEines(feld){
    const s=Array.isArray(feld&&feld.columns)?feld.columns:[];
    return s.length?s:[{key:'c1',label:'Angabe',type:'text'}];
  }
  function cfRenderCustomTable(feld,wert){
    const zeilen=Array.isArray(wert)?wert:[];
    const spalten=cfSpaltenEines(feld);
    const kopf=spalten.map(c=>`<th>${esc(c.label||c.key)}</th>`).join('')+'<th class="no-print"></th>';
    const leer=JSON.stringify(spalten.reduce((o,c)=>{o[c.key]='';return o},{})).replace(/"/g,'&quot;');
    const zellen=zeilen.map((r,i)=>`<tr>${spalten.map(c=>{
      const wertRoh=r&&r[c.key]!=null?r[c.key]:'';
      const typ=(c.type==='number'||c.type==='money')?'number':'text';
      const schritt=c.type==='money'?' step="0.01"':(c.type==='number'?' step="any"':'');
      return `<td><input type="${typ}"${schritt} data-table="${escAttr(feld.id)}" data-row="${i}" data-col="${escAttr(c.key)}" value="${escAttr(wertRoh)}"></td>`;
    }).join('')}<td class="no-print"><button type="button" title="Zeile löschen" onclick="removeTableRow('${escAttr(feld.id)}',${i})">×</button></td></tr>`).join('');
    return `<table class="data-table"><thead><tr>${kopf}</tr></thead><tbody>${zellen}</tbody></table>`
      +`<div class="table-actions no-print"><button type="button" onclick="addTableRow('${escAttr(feld.id)}',JSON.parse('${leer}'))">Zeile ergänzen</button></div>`;
  }
  window.cfRenderCustomTable=cfRenderCustomTable;
  if(typeof renderField==='function'&&!renderField.__cfCustomTable){
    const cfPriorRenderField=renderField;
    renderField=function(feld){
      if(!feld||feld.type!=='customTable')return cfPriorRenderField.apply(this,arguments);
      const eintrag=(state.reports[currentReport]&&state.reports[currentReport].fields[feld.id])||{value:[],source:'empty',reviewed:true};
      const quelle=isEmpty(eintrag.value)?'empty':(eintrag.source||'manual');
      return `<div class="field full" data-wrap="${escAttr(feld.id)}"><label class="main-label"><span class="source-badge source-${quelle}" data-sourcebadge="${escAttr(feld.id)}">${SOURCE_LABELS[quelle]||'-'}</span><span>${esc(feld.label)}</span></label>${cfRenderCustomTable(feld,eintrag.value)}${feld.hint?`<div class="hint">${esc(feld.hint)}</div>`:''}</div>`;
    };
    renderField.__cfCustomTable=true;
    try{window.renderField=renderField}catch(_e){}
  }

  /* ─── Ladewege: eingebettete Nutzlast (Lokal/Aussendienst, Bauabschnitt 7 schreibt sie)
         sofort; im Online-Betrieb buerodaten nachladen und nachregistrieren. ─── */
  try{
    const eingebettetEl=document.getElementById('embeddedCustomForms');
    if(eingebettetEl){
      const text=(eingebettetEl.textContent||'').trim();
      if(text)__eigenformulareRegistrieren(JSON.parse(text));
    }
  }catch(_fehler){}
  if(/^https?:$/.test(location.protocol)){
    fetch('/api/office-json/custom_forms',{credentials:'same-origin'})
      .then(r=>r.ok?r.json():null)
      .then(j=>{if(j&&j.data)__eigenformulareRegistrieren(j.data)})
      .catch(()=>{});
    /* Aendert ein anderes Fenster die Sammlung, kommt das per Buero-Ereignis an: neu laden und
       registrieren, damit die Dokumentliste und ein offener Formulareditor aktuell bleiben. */
    document.addEventListener('betreuung:office-event',function(ev){
      try{
        const d=(ev&&ev.detail)||{};
        if(d.area==='officeJson'&&String((d.payload&&d.payload.path)||'').indexOf('custom_forms')>=0){
          fetch('/api/office-json/custom_forms',{credentials:'same-origin'})
            .then(r=>r.ok?r.json():null)
            .then(j=>{if(j&&j.data){__eigenformulareRegistrieren(j.data);
              if(window.__formulareditor&&typeof window.__formulareditor.aktualisieren==='function')window.__formulareditor.aktualisieren();}})
            .catch(()=>{});
        }
      }catch(_fehler){}
    });
  }

  /* ══════════════ Formulareditor: Verwaltung und Baukasten (Admin-Tab "Formulare") ══════════════ */
  (function(){
    'use strict';
    /* Vorbefuellungs-Quellen, kuratiert aus den Pfaden, die valueAt() heute aufloest (dieselben
       Pfade nutzen die mitgelieferten Schemata via masterAutoValue). betreuer./buero./datum. sind
       eigene valueAt-Namensraeume (siehe dort). */
    const STAMMDATEN_GRUPPEN=[
      ['Betreute Person',[
        ['person.fullName','Name (vollständig)'],
        ['person.firstName','Vorname'],
        ['person.lastName','Nachname'],
        ['person.title','Titel'],
        ['person.birthName','Geburtsname'],
        ['person.birthDate','Geburtsdatum'],
        ['person.birthPlace','Geburtsort'],
        ['person.nationality','Staatsangehörigkeit'],
        ['person.gender','Geschlecht'],
        ['person.maritalStatus','Familienstand'],
        ['person.address','Anschrift (vollständig)'],
        ['person.street','Straße und Hausnummer'],
        ['person.postalCity','PLZ und Ort'],
        ['person.city','Ort'],
        ['person.phone','Telefon'],
        ['person.email','E-Mail'],
        ['person.taxId','Steuer-ID'],
        ['person.pensionInsuranceNumber','Rentenversicherungsnummer'],
        ['person.institution','Einrichtung / Aufenthaltsort']
      ]],
      ['Gesundheit',[
        ['health.insurer','Krankenkasse'],
        ['health.insuranceNumber','Versichertennummer'],
        ['health.careLevel','Pflegegrad'],
        ['health.disabilityDegree','Grad der Behinderung (GdB)'],
        ['health.marksText','Merkzeichen'],
        ['healthInfo.allergies','Allergien'],
        ['derived.personalCircumstances','Persönliche Verhältnisse (Wohnform, Pflegegrad, GdB)']
      ]],
      ['Wohnen',[
        ['wohnen.aktuell','Aktuelle Wohnsituation (Einrichtung + Anschrift)'],
        ['wohnen.meldeadresse','Meldeadresse'],
        ['wohnen.art','Wohnform / Aufenthaltsart'],
        ['wohnen.verlauf','Wohnen: Verlauf (mehrzeilig)'],
        ['accommodation.basicRent','Grundmiete (EUR)'],
        ['accommodation.totalHousingCost','Wohnkosten gesamt (EUR)']
      ]],
      ['Bedarfe & Wille',[
        ['bw.wuensche','Wünsche (Liste)'],
        ['bw.ziele','Ziele (Liste)'],
        ['bw.bedarfe','Bedarfe (Liste)'],
        ['bw.massnahmen','Maßnahmen (Liste)'],
        ['bw.entscheidungen','Entscheidungen (Liste)'],
        ['bw.berichtsnotizen','Berichtsnotizen zu Zielen und Maßnahmen']
      ]],
      ['Fähigkeiten',[
        ['faehigkeiten.ressourcen','Fähigkeiten und Ressourcen (je Lebensbereich)'],
        ['faehigkeiten.einschraenkungen','Einschränkungen (je Lebensbereich)'],
        ['faehigkeiten.alltag','Gestaltung der Alltagssituation'],
        ['faehigkeiten.willensaeusserung','Kann Wünsche äußern (ja/nein/bedingt)']
      ]],
      ['Gericht & Betreuung',[
        ['care.courtName','Betreuungsgericht'],
        ['care.courtAddress','Gericht mit Anschrift (mehrzeilig)'],
        ['care.fileNumber','Aktenzeichen des Gerichts'],
        ['care.startDate','Beginn der Betreuung'],
        ['care.orderDate','Datum der Bestellung'],
        ['derived.approvalsSummary','Gerichtliche Genehmigungen (Übersicht)']
      ]],
      ['Leistungen & Versicherungen',[
        ['derived.benefitSummary','Laufende Leistungen (Übersicht)'],
        ['derived.insuranceSummary','Versicherungen (Übersicht)']
      ]],
      ['Vorsorge',[
        ['provisions.patientenverfuegung.status','Patientenverfügung (Status)'],
        ['provisions.vorsorgevollmacht.status','Vorsorgevollmacht (Status)'],
        ['provisions.betreuungsverfuegung.status','Betreuungsverfügung (Status)'],
        ['provisions.testament.status','Testament (Status)']
      ]],
      ['Finanzen (abgeleitet)',[
        ['finanzen.vermoegen','Vermögen gesamt (EUR, formatiert)'],
        ['finanzen.einnahmenMonat','Monatliche Einnahmen (EUR, formatiert)'],
        ['finanzen.ausgabenMonat','Monatliche Ausgaben (EUR, formatiert)'],
        ['budget.amount','Verfügungsbudget (Betrag)'],
        ['budget.type','Verfügungsbudget (Art)']
      ]],
      ['Bankverbindung',[
        ['banks.0.iban','IBAN (Hauptkonto)'],
        ['banks.0.bankName','Bank (Hauptkonto)'],
        ['banks.0.accountHolder','Kontoinhaber']
      ]],
      ['Kontakte (abgeleitet)',[
        ['derived.doctors','Behandelnde Ärztinnen und Ärzte'],
        ['derived.relatives','Angehörige mit Anschriften'],
        ['derived.socialContacts','Soziale Kontakte (ohne Angehörige)'],
        ['derived.careProviders','Pflege- und Betreuungsdienste / Einrichtung'],
        ['kontakte.haushalt','Im Haushalt lebende Personen']
      ]],
      ['Betreuer & Büro',[
        ['betreuer.name','Betreuer: Name'],
        ['betreuer.anschrift','Betreuer: Anschrift'],
        ['betreuer.strasse','Betreuer: Straße'],
        ['betreuer.plzOrt','Betreuer: PLZ und Ort'],
        ['betreuer.telefon','Betreuer: Telefon'],
        ['buero.name','Büro: Name'],
        ['buero.anschrift','Büro: Anschrift'],
        ['buero.telefon','Büro: Telefon'],
        ['buero.mail','Büro: E-Mail']
      ]],
      ['Datum',[
        ['datum.heute','Heutiges Datum'],
        ['datum.ortDatum','Ort, Datum']
      ]]
    ];
    const STAMMDATEN_PFADE=[['','— keine —']].concat(STAMMDATEN_GRUPPEN.flatMap(([,eintraege])=>eintraege));
    const TYP_NAMEN={text:'Textzeile',textarea:'Textfeld',select:'Auswahlliste',checks:'Ankreuzliste',date:'Datum',number:'Zahl',customTable:'Tabelle',signatureExternal:'Unterschriftenzeile'};

    let host=null;
    let modus='verwaltung';       /* 'verwaltung' | 'baukasten' */
    let filter='alle';
    let suche='';
    let entwurf=null;             /* tiefe Kopie des bearbeiteten Formulars */
    let entwurfNeu=false;
    let gewaehlt=null;            /* {s:Abschnittsindex,f:Feldindex} */
    let schmutzig=false;

    function klon(x){return JSON.parse(JSON.stringify(x))}
    function sichtbareGruppen(){
      return REPORT_GROUPS.filter(g=>g&&!g.parent).map(g=>[g.id,g.title]);
    }
    function slug(text){
      return String(text||'').toLowerCase()
        .replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss')
        .replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,24)||'formular';
    }
    function idBelegt(id){
      if(window.__customFormsStand().forms.some(f=>f.id===id))return true;
      if(REPORTS.some(r=>r&&r.id===id))return true;
      /* Auch schon geloeschte Formulare gelten als belegt, solange ihre Falldaten oder ihr
         Schatten-Schema noch existieren — sonst erbte ein neues, gleichnamiges Formular die alten
         Feldwerte des geloeschten. */
      try{if(typeof state!=='undefined'&&state.reports&&state.reports[id])return true;}catch(_e){}
      try{if(typeof SCHEMAS!=='undefined'&&SCHEMAS[id])return true;}catch(_e){}
      return false;
    }
    function freieFormId(basis){
      const start='custom_'+slug(basis);
      let id=start,n=1;
      while(idBelegt(id)){n+=1;id=start+'_'+n;}
      return id;
    }

    function leeresFormular(){
      const id=freieFormId('neues_formular');
      return {
        id,
        katalog:{id,title:'Neues Formular',icon:'EF',group:CF_GRUPPE,groupLabel:'Eigene Formulare',
          template:'--',templateDate:'--',pages:'dynamisch',author:'Betreuungsbüro',
          authority:'Empfänger laut Anschreiben',sourceUrl:'',sourceLabel:'',templateKind:'custom'},
        schema:{sections:[{title:'1. Angaben',fields:[]}]},
        naechsteFeldnummer:0,
        geaendertAm:'',geaendertVon:''
      };
    }

    /* ─── Verwaltung ─── */
    function ausgabeText(id){
      try{
        const eo=getExportOptions(id);
        const teile=[];
        if(eo.print)teile.push('Druck');
        if(eo.letterhead)teile.push('Briefkopf');
        if(eo.original)teile.push('Original');
        if(eo.combined)teile.push('Anschreiben');
        return teile.join(' · ')||'—';
      }catch(_fehler){return '—'}
    }
    function zeilenDaten(){
      const stand=window.__customFormsStand();
      const eigeneIds=new Set(stand.forms.map(f=>f.id));
      const zeilen=[];
      for(const form of stand.forms){
        zeilen.push({art:'eigen',id:form.id,titel:form.katalog.title||form.id,kuerzel:form.katalog.icon||'EF',
          gruppe:form.katalog.groupLabel||form.katalog.group||'',hinweis:(function(){
            const felder=form.schema.sections.reduce((n,s)=>n+(s.fields||[]).length,0);
            const anker=(form.karte&&(Object.keys(form.karte.text||{}).length+Object.keys(form.karte.checks||{}).length))||0;
            const vordruck=form.pdf?(anker?(' · Vordruck + '+anker+' Position'+(anker===1?'':'en')):' · Vordruck (Positionen offen)'):'';
            return felder+' Felder in '+form.schema.sections.length+' Abschnitten'+vordruck+(form.geaendertAm?' · geändert '+form.geaendertAm:'');
          })()});
      }
      for(const r of REPORTS){
        if(!r||eigeneIds.has(r.id)||String(r.id).startsWith('custom_'))continue;
        zeilen.push({art:'mitgeliefert',id:r.id,titel:r.title||r.id,kuerzel:r.icon||'?',
          gruppe:r.groupLabel||'',hinweis:[r.template,r.templateDate].filter(x=>x&&x!=='--').join(' · ')});
      }
      for(const id of stand.hiddenBuiltins){
        const info=__cfVersteckt.get(id);
        zeilen.push({art:'ausgeblendet',id,titel:(info&&info.eintrag&&info.eintrag.title)||id,
          kuerzel:(info&&info.eintrag&&info.eintrag.icon)||'?',gruppe:(info&&info.eintrag&&info.eintrag.groupLabel)||'',hinweis:'ausgeblendet'});
      }
      return zeilen;
    }
    function verwaltungHTML(){
      const alle=zeilenDaten();
      const s=suche.trim().toLowerCase();
      const zeilen=alle.filter(z=>
        (filter==='alle'||z.art===filter.replace('eigene','eigen').replace('mitgelieferte','mitgeliefert').replace('ausgeblendete','ausgeblendet'))
        &&(!s||z.titel.toLowerCase().includes(s)||z.gruppe.toLowerCase().includes(s)));
      const n={alle:alle.length,eigen:alle.filter(z=>z.art==='eigen').length,
        mitgeliefert:alle.filter(z=>z.art==='mitgeliefert').length,ausgeblendet:alle.filter(z=>z.art==='ausgeblendet').length};
      const chip=(wert,text)=>'<button type="button" class="'+(filter===wert?'an':'')+'" onclick="window.__formulareditor.filtern(\''+wert+'\')">'+text+'</button>';
      const zeile=z=>{
        const tag=z.art==='eigen'?'<span class="cf-tag eigen">eigenes Formular</span>'
          :z.art==='ausgeblendet'?'<span class="cf-tag aus">ausgeblendet</span>'
          :'<span class="cf-tag mit">mitgeliefert</span>';
        const eigenschaftenKnopf='<button type="button" class="btn mini light" onclick="window.__cfDokEigenschaften(\''+escAttr(z.id)+'\')" title="Ausgabearten, Standardempfänger, Betreff und Unterschriften dieses Dokuments">Eigenschaften</button>';
        const aktionen=z.art==='eigen'
          ?'<button type="button" class="btn mini" onclick="window.__formulareditor.bearbeiten(\''+escAttr(z.id)+'\')">Bearbeiten</button>'
           +'<button type="button" class="btn mini light" onclick="window.__cfPdfEditor.oeffnen(\''+escAttr(z.id)+'\')" title="PDF-Vordruck hochladen und die Felder auf dem Vordruck positionieren">Vordruck &amp; Positionen</button>'
           +eigenschaftenKnopf
           +'<button type="button" class="btn mini light" onclick="window.__formulareditor.kopieren(\''+escAttr(z.id)+'\')">Kopieren</button>'
           +'<button type="button" class="btn mini danger" onclick="window.__formulareditor.loeschen(\''+escAttr(z.id)+'\')">Löschen</button>'
          :z.art==='ausgeblendet'
          ?'<button type="button" class="btn mini light" onclick="window.__formulareditor.einblenden(\''+escAttr(z.id)+'\')">Wieder einblenden</button>'
          :eigenschaftenKnopf
           +'<button type="button" class="btn mini light" onclick="window.__formulareditor.kopieren(\''+escAttr(z.id)+'\')">Kopieren</button>'
           +'<button type="button" class="btn mini secondary" onclick="window.__formulareditor.ausblenden(\''+escAttr(z.id)+'\')">Ausblenden</button>';
        return '<tr'+(z.art==='ausgeblendet'?' class="cf-aus"':'')+(z.art==='eigen'?' class="cf-eigen"':'')+'>'
          +'<td><span class="cf-kuerzel">'+esc(z.kuerzel)+'</span></td>'
          +'<td><strong>'+esc(z.titel)+'</strong>'+(z.hinweis?'<div class="cf-hinweis">'+esc(z.hinweis)+'</div>':'')+'</td>'
          +'<td>'+esc(z.gruppe)+'</td><td>'+tag+'</td>'
          +'<td>'+(z.art==='ausgeblendet'?'—':esc(ausgabeText(z.id)))+'</td>'
          +'<td><div class="cf-aktionen">'+aktionen+'</div></td></tr>';
      };
      return '<div class="cf-kopfzeile"><div><h3 style="margin:0;color:var(--blue);font-size:16px">Formulare verwalten</h3>'
        +'<div class="cf-hinweis" style="margin-top:3px">Eigene Formulare anlegen, bearbeiten und löschen. Mitgelieferte bleiben unveränderlich — sie lassen sich kopieren und ausblenden.</div></div>'
        +'<div style="margin-left:auto;display:flex;gap:8px;flex-shrink:0"><button type="button" class="btn" onclick="window.__formulareditor.neu()">+ Neues Formular</button></div></div>'
        +'<div class="cf-filterzeile"><input type="search" placeholder="Formulare durchsuchen …" value="'+escAttr(suche)+'" oninput="window.__formulareditor.suchen(this.value)">'
        +'<div class="cf-chips">'+chip('alle','Alle ('+n.alle+')')+chip('eigene','Eigene ('+n.eigen+')')+chip('mitgelieferte','Mitgelieferte ('+n.mitgeliefert+')')+chip('ausgeblendete','Ausgeblendete ('+n.ausgeblendet+')')+'</div></div>'
        /* 28.08.2026: Die Tabelle hatte einen EIGENEN Rollkasten (max-height:56vh). Dadurch klebte
           der Speicherwege-Hinweis darunter dauerhaft am unteren Rand, und es gab zwei Rollbalken
           uebereinander. Gemeldet: „Die Erklaerung zu den Speicherwegen muss nicht angeheftet
           bleiben, sondern kann einfach unten stehen." Jetzt rollt nur noch die Seite; quer bleibt
           die Tabelle rollbar, weil sie breiter werden kann als der Bereich. */
        +'<div style="overflow-x:auto"><table class="cf-liste"><thead><tr><th style="width:52px">Kürzel</th><th>Formular</th><th>Gruppe</th><th>Herkunft</th><th>Ausgabe</th><th style="width:330px;text-align:right">Aktionen</th></tr></thead>'
        +'<tbody>'+(zeilen.map(zeile).join('')||'<tr><td colspan="6" style="text-align:center;color:#8a97a1;padding:18px">Keine Treffer.</td></tr>')+'</tbody></table></div>'
        +'<div class="doc-info-note" style="margin-top:10px;font-size:12px"><strong>Speicherwege:</strong> Im Online-Betrieb liegen eigene Formulare als Bürodaten auf dem Dokumentenserver und wandern automatisch in jede Sicherung. Lokal- und Außendienstdateien erhalten sie beim Erzeugen eingebettet.</div>';
    }

    /* ─── Baukasten ─── */
    function feldBadge(feld){
      if(feld.sourcePath)return '<span class="source-badge source-master">ST</span>';
      if(feld.ai)return '<span class="source-badge source-ai">KI</span>';
      return '<span class="source-badge source-empty">–</span>';
    }
    function feldTypText(feld){
      const teile=[TYP_NAMEN[feld.type]||feld.type];
      if(feld.sourcePath)teile.push('Stammdaten');
      if(feld.ai)teile.push('KI');
      return teile.join(' · ');
    }
    function strukturHTML(){
      const teile=[];
      entwurf.schema.sections.forEach((abschnitt,si)=>{
        teile.push('<div class="cf-abschnitt"><header><input type="text" value="'+escAttr(abschnitt.title||'')+'" onchange="window.__formulareditor.abschnittTitel('+si+',this.value)">'
          +'<button type="button" title="Abschnitt nach oben" onclick="window.__formulareditor.abschnittSchieben('+si+',-1)">▲</button>'
          +'<button type="button" title="Abschnitt nach unten" onclick="window.__formulareditor.abschnittSchieben('+si+',1)">▼</button>'
          +'<button type="button" title="Abschnitt löschen" onclick="window.__formulareditor.abschnittLoeschen('+si+')">×</button></header>');
        (abschnitt.fields||[]).forEach((feld,fi)=>{
          const aktiv=gewaehlt&&gewaehlt.s===si&&gewaehlt.f===fi;
          teile.push('<div class="cf-feld'+(aktiv?' gewaehlt':'')+'" onclick="window.__formulareditor.waehlen('+si+','+fi+')">'
            +'<span>'+esc(feld.label||feld.id)+'</span><span class="typ">'+esc(feldTypText(feld))+'</span>'
            +'<span class="cf-feldknoepfe"><button type="button" title="nach oben" onclick="event.stopPropagation();window.__formulareditor.feldSchieben('+si+','+fi+',-1)">▲</button>'
            +'<button type="button" title="nach unten" onclick="event.stopPropagation();window.__formulareditor.feldSchieben('+si+','+fi+',1)">▼</button>'
            +'<button type="button" title="Feld löschen" onclick="event.stopPropagation();window.__formulareditor.feldLoeschen('+si+','+fi+')">×</button></span></div>');
        });
        teile.push('</div>');
      });
      const palette=CF_GRUNDTYPEN.map(t=>'<button type="button" onclick="window.__formulareditor.feldNeu(\''+t+'\')">'+esc(TYP_NAMEN[t])+'</button>').join('')
        +'<button type="button" style="grid-column:1/-1" onclick="window.__formulareditor.feldNeu(\'customTable\')">⊞ Tabelle mit eigenen Spalten</button>'
        +'<button type="button" style="grid-column:1/-1" onclick="window.__formulareditor.feldNeu(\'signatureExternal\')">✎ Unterschriftenzeile</button>';
      return teile.join('')+'<button type="button" class="btn light" style="width:100%;margin-top:4px" onclick="window.__formulareditor.abschnittNeu()">+ Abschnitt</button>'
        +'<h4 style="margin:14px 0 8px;color:#244f6d;font-size:13px">Baustein hinzufügen</h4><div class="cf-palette">'+palette+'</div>'
        +'<div class="cf-hinweis" style="margin-top:8px">Der Baustein landet im Abschnitt des gewählten Felds.</div>';
    }
    function vorschauFeldHTML(feld,si,fi){
      const aktiv=gewaehlt&&gewaehlt.s===si&&gewaehlt.f===fi;
      const pflicht=feld.required?' <span style="color:var(--bad)" title="Pflichtfeld">*</span>':'';
      let steuer='';
      if(feld.type==='textarea')steuer='<textarea readonly placeholder="'+escAttr(feld.hint||'')+'"></textarea>';
      else if(feld.type==='select')steuer='<select disabled><option></option>'+(feld.options||[]).map(o=>'<option>'+esc(o)+'</option>').join('')+'</select>';
      else if(feld.type==='checks')steuer='<div class="cf-checkliste">'+((feld.options||[]).map(o=>'<label><input type="checkbox" disabled> '+esc(o)+'</label>').join('')||'<span class="cf-hinweis">noch keine Möglichkeiten</span>')+'</div>';
      else if(feld.type==='date')steuer='<input type="text" readonly placeholder="TT.MM.JJJJ">';
      else if(feld.type==='number')steuer='<input type="text" readonly placeholder="0,00">';
      else if(feld.type==='signatureExternal'){
        steuer='<div style="border:1px solid #dbe4e9;border-radius:7px;background:#fbfcfd;padding:26px 12px 8px">'
          +'<div style="border-top:1.5px solid #52626e;padding-top:4px;font-size:11px;color:#52626e;max-width:280px">'+esc(feld.signer||'Unterzeichnende Person')+' – Unterschrift</div></div>';
      }
      else if(feld.type==='customTable'){
        const spalten=(Array.isArray(feld.columns)&&feld.columns.length?feld.columns:[{label:'Angabe'}]);
        steuer='<table class="cf-minitabelle"><thead><tr>'+spalten.map(c=>'<th>'+esc(c.label||c.key||'')+'</th>').join('')+'</tr></thead>'
          +'<tbody><tr>'+spalten.map(()=>'<td>&nbsp;</td>').join('')+'</tr>'
          +'<tr><td colspan="'+spalten.length+'" style="text-align:center;color:#aeb6bd">+ Zeile ergänzen</td></tr></tbody></table>';
      }
      else steuer='<input type="text" readonly>';
      const griff=feld.type==='customTable'?'':'<span class="cf-breitgriff" data-si="'+si+'" data-fi="'+fi+'" title="Ziehen: halbe oder volle Breite" onclick="event.stopPropagation()"></span>';
      return '<div class="field'+(feld.full?' full':'')+' cf-vorschaufeld'+(aktiv?' gewaehlt':'')+'" onclick="window.__formulareditor.waehlen('+si+','+fi+')">'
        +'<label class="main-label">'+feldBadge(feld)+' '+esc(feld.label||feld.id)+pflicht+'</label>'+steuer
        +(feld.hint?'<div class="hint">'+esc(feld.hint)+'</div>':'')+griff+'</div>';
    }
    function vorschauHTML(){
      return '<div class="paper" style="padding:16px 20px">'+entwurf.schema.sections.map((abschnitt,si)=>
        '<div class="section"><h2 style="font-size:13.5px;padding:6px 10px;border-radius:5px">'+esc(abschnitt.title||'Abschnitt')+'</h2>'
        +'<div class="field-grid">'+((abschnitt.fields||[]).map((feld,fi)=>vorschauFeldHTML(feld,si,fi)).join('')||'<div class="cf-leerfeld">Noch keine Felder in diesem Abschnitt.<br>Links unter „Baustein hinzufügen" ein Feld anlegen — es erscheint hier.</div>')+'</div></div>'
      ).join('')+'</div>';
    }
    function eigenschaftenHTML(){
      if(!gewaehlt)return '<div class="cf-leerhinweis"><span class="cf-leersymbol">☰</span>Noch kein Baustein gewählt.<br>In der Struktur links oder direkt in der Vorschau ein Feld anklicken — hier erscheinen dann Beschriftung, Art, Pflicht- und KI-Schalter.</div>';
      const abschnitt=entwurf.schema.sections[gewaehlt.s];
      const feld=abschnitt&&abschnitt.fields[gewaehlt.f];
      if(!feld)return '<div class="cf-leerhinweis"><span class="cf-leersymbol">☰</span>Noch kein Baustein gewählt.</div>';
      const istTabelle=feld.type==='customTable';
      const istUnterschrift=feld.type==='signatureExternal';
      const optionenBlock=(feld.type==='select'||feld.type==='checks')
        ?'<label>'+(feld.type==='select'?'Auswahlmöglichkeiten':'Ankreuzmöglichkeiten')+'</label><div class="cf-optionen">'
          +(feld.options||[]).map((o,oi)=>'<div class="opt"><input type="text" value="'+escAttr(o)+'" onchange="window.__formulareditor.option('+oi+',this.value)"><button type="button" class="btn mini secondary" onclick="window.__formulareditor.optionWeg('+oi+')">×</button></div>').join('')
          +'<button type="button" class="btn mini light" style="align-self:flex-start" onclick="window.__formulareditor.optionNeu()">+ Möglichkeit</button></div>'
        :'';
      const spaltenBlock=istTabelle
        ?'<label>Tabellenspalten</label><div class="cf-optionen">'
          +cfSpaltenEines(feld).map((c,ci)=>'<div class="opt"><input type="text" value="'+escAttr(c.label||'')+'" onchange="window.__formulareditor.spalte('+ci+',\'label\',this.value)">'
            +'<select style="width:92px" onchange="window.__formulareditor.spalte('+ci+',\'type\',this.value)">'
            +[['text','Text'],['number','Zahl'],['money','Betrag']].map(([w,t])=>'<option value="'+w+'"'+(c.type===w?' selected':'')+'>'+t+'</option>').join('')+'</select>'
            +'<button type="button" class="btn mini secondary" onclick="window.__formulareditor.spalteWeg('+ci+')">×</button></div>').join('')
          +'<button type="button" class="btn mini light" style="align-self:flex-start" onclick="window.__formulareditor.spalteNeu()">+ Spalte</button></div>'
        :'';
      const pfadOption=([wert,text])=>'<option value="'+escAttr(wert)+'"'+(feld.sourcePath===wert||(!feld.sourcePath&&!wert)?' selected':'')+'>'+esc(text)+'</option>';
      const pfade=pfadOption(['','— keine —'])+STAMMDATEN_GRUPPEN.map(([titel,eintraege])=>'<optgroup label="'+escAttr(titel)+'">'+eintraege.map(pfadOption).join('')+'</optgroup>').join('');
      const schalter=(name,text,erkl,an)=>'<div class="cf-schalter"><input type="checkbox" '+(an?'checked ':'')+'onchange="window.__formulareditor.schalter(\''+name+'\',this.checked)"><span><strong>'+text+'</strong><small>'+erkl+'</small></span></div>';
      const artOptionen=CF_GRUNDTYPEN.concat(['customTable','signatureExternal']).map(t=>'<option value="'+t+'"'+(feld.type===t?' selected':'')+'>'+TYP_NAMEN[t]+'</option>').join('');
      const unterschriftBlock=istUnterschrift
        ?'<label>Unterschreibende Person</label><input type="text" value="'+escAttr(feld.signer||'')+'" placeholder="z. B. Betreute Person" onchange="window.__formulareditor.unterzeichner(this.value)">'
        :'';
      return '<label>Beschriftung</label><input type="text" value="'+escAttr(feld.label||'')+'" onchange="window.__formulareditor.beschriften(this.value)">'
        +'<label>Baustein-Art</label><select onchange="window.__formulareditor.typWechseln(this.value)">'+artOptionen+'</select>'
        +optionenBlock+spaltenBlock+unterschriftBlock
        +(istTabelle||istUnterschrift?'':'<label>Vorbefüllung aus den Stammdaten</label><select onchange="window.__formulareditor.stammdaten(this.value)">'+pfade+'</select>')
        +(istUnterschrift?'':schalter('required','Pflichtfeld','zählt für die Prozentanzeige in der Seitenleiste',!!feld.required))
        +(istTabelle?'':schalter('full','Volle Breite','Feld läuft über beide Spalten — auch per Ziehen am rechten Feldrand änderbar',!!feld.full))
        +(istUnterschrift?'':schalter('ai','KI-Unterstützung','Feld erscheint in der KI-Werkbank mit Stichpunkt-Box',!!feld.ai))
        +'<label>Hinweistext unter dem Feld</label><textarea rows="2" onchange="window.__formulareditor.hinweis(this.value)">'+esc(feld.hint||'')+'</textarea>'
        +'<div class="doc-info-note" style="font-size:11px;margin-top:12px">Feldkennung: <code>'+esc(feld.id)+'</code> — bleibt beim Umbenennen stabil, damit gespeicherte Falldaten erhalten bleiben.</div>';
    }
    /* Dokumenteigenschaften & Voreinstellungen (Nutzerwunsch 24.08.): oeffnet den BESTEHENDEN
       Dokumenteninformationen-Dialog (Ausgabearten, Standardausgabe/-empfaenger, Betreff,
       Unterschriften) fuer ein Formular. Der Dialog teilt sich das Modal mit dem Admin-Panel -
       ein einmaliger closeModal-Haken bringt den Nutzer danach in den Formulare-Tab zurueck. */
    function __cfDokEigenschaften(id){
      if(typeof window.showDocumentInfo!=='function'&&typeof showDocumentInfo!=='function'){toast('Der Eigenschaften-Dialog ist nicht verfügbar.');return;}
      const echtes=window.closeModal;
      if(typeof echtes==='function'&&!echtes.__cfRueckweg){
        const haken=function(){
          window.closeModal=echtes;
          try{echtes.apply(this,arguments)}catch(_fehler){}
          try{
            /* Online fuehrt der Rueckweg in den Bereich „Vorlagen & Formulare" des
               Einstellungsmenues - dort kam der Nutzer her. Der frueher fest gesetzte Titel
               „Admin-Panel" haette ueber dem Einstellungsmenue gestanden und ein Panel
               versprochen, das es online nicht mehr gibt (geprueft 27.08.). */
            if(!window.__adSnapshotId&&window.openEinstellungenApp){
              window.openEinstellungenApp('formulare');
            }else if(window.__adminPanel&&window.__adminPanel.switchTab){
              const titel=document.getElementById('modalTitle');
              if(titel)titel.textContent='Admin-Panel';
              const modal=document.getElementById('modal');
              if(modal)modal.classList.remove('hidden');
              window.__adminPanel.switchTab('forms');
            }
          }catch(_fehler){}
        };
        haken.__cfRueckweg=true;
        window.closeModal=haken;
      }
      try{(window.showDocumentInfo||showDocumentInfo)(id)}catch(fehler){window.closeModal=echtes;toast(fehler.message||'Dialog konnte nicht geöffnet werden.')}
    }

    /* Breite per Ziehen (Nutzerwunsch 24.08.): der Griff am rechten Feldrand schaltet beim
       Ueberschreiten von ~58 % der Vorschau-Gitterbreite live zwischen halber und voller Spalte
       um (Schnapp-Verhalten - das Formulargitter kennt nur diese zwei Breiten). Ein document-
       weiter Delegat, weil malen() die Vorschau komplett neu aufbaut. */
    function __cfBreitzieherAnmelden(){
      if(window.__cfBreitzieherAktiv)return;window.__cfBreitzieherAktiv=true;
      let zieh=null;
      document.addEventListener('pointerdown',function(ev){
        const griff=ev.target&&ev.target.closest?ev.target.closest('.cf-breitgriff'):null;
        if(!griff)return;
        const feldEl=griff.closest('.cf-vorschaufeld'),gitter=griff.closest('.field-grid');
        if(!feldEl||!gitter)return;
        ev.preventDefault();ev.stopPropagation();
        const voll=feldEl.classList.contains('full');
        zieh={feldEl,gitter,si:+griff.dataset.si,fi:+griff.dataset.fi,voll,startVoll:voll};
        feldEl.classList.add('cf-ziehen');document.body.classList.add('cf-zieht');
      },true);
      document.addEventListener('pointermove',function(ev){
        if(!zieh)return;
        const r=zieh.gitter.getBoundingClientRect();
        const voll=(ev.clientX-r.left)>r.width*0.58;
        if(voll!==zieh.voll){zieh.voll=voll;zieh.feldEl.style.gridColumn=voll?'1 / -1':'auto';}
      });
      const ende=function(){
        if(!zieh)return;
        const z=zieh;zieh=null;
        z.feldEl.classList.remove('cf-ziehen');document.body.classList.remove('cf-zieht');
        z.feldEl.style.gridColumn='';
        if(z.voll!==z.startVoll&&window.__formulareditor&&window.__formulareditor.breite)window.__formulareditor.breite(z.si,z.fi,z.voll);
      };
      document.addEventListener('pointerup',ende);
      document.addEventListener('pointercancel',ende);
    }
    function baukastenHTML(){
      const gruppen=sichtbareGruppen();
      if(!gruppen.some(([id])=>id===CF_GRUPPE))gruppen.push([CF_GRUPPE,'Eigene Formulare']);
      return '<div class="cf-kopfzeile"><div><h3 style="margin:0;color:var(--blue);font-size:16px">Baukasten: '+esc(entwurf.katalog.title||'')+'</h3>'
        +'<div class="cf-hinweis" style="margin-top:3px">Links die Struktur, in der Mitte die Vorschau (klickbar), rechts die Eigenschaften. Am rechten Feldrand lässt sich die Breite ziehen (halbe/volle Spalte).</div></div>'
        +'<div style="margin-left:auto;display:flex;gap:8px;flex-shrink:0">'
        +(entwurfNeu
          ?'<button type="button" class="btn light" disabled title="Erst speichern — die Eigenschaften hängen an der endgültigen Dokument-Kennung.">Dokumenteigenschaften</button>'
          :'<button type="button" class="btn light" onclick="window.__cfDokEigenschaften(\''+escAttr(entwurf.id)+'\')" title="Ausgabearten, Standardempfänger, Betreff und Unterschriften dieses Formulars">Dokumenteigenschaften</button>')
        +'<button type="button" class="btn secondary" onclick="window.__formulareditor.zurueck()">'+(schmutzig?'Verwerfen':'Zurück')+'</button>'
        +'<button type="button" class="btn" onclick="window.__formulareditor.speichern()">Speichern</button></div></div>'
        +'<div class="cf-dokukopf">'
        +'<div><label>Titel des Formulars</label><input type="text" value="'+escAttr(entwurf.katalog.title||'')+'" onchange="window.__formulareditor.kopf(\'title\',this.value)"></div>'
        +'<div><label>Kürzel</label><input type="text" maxlength="6" value="'+escAttr(entwurf.katalog.icon||'')+'" onchange="window.__formulareditor.kopf(\'icon\',this.value)"></div>'
        +'<div><label>Gruppe</label><select onchange="window.__formulareditor.kopf(\'group\',this.value)">'
        +gruppen.map(([id,titel])=>'<option value="'+escAttr(id)+'"'+(entwurf.katalog.group===id?' selected':'')+'>'+esc(titel)+'</option>').join('')+'</select></div>'
        +'<div><label>Zuständige Stelle</label><input type="text" value="'+escAttr(entwurf.katalog.authority||'')+'" onchange="window.__formulareditor.kopf(\'authority\',this.value)"></div></div>'
        +'<div class="cf-baukasten"><div class="cf-spalte">'+strukturHTML()+'</div>'
        +'<div class="cf-vorschau">'+vorschauHTML()+'</div>'
        +'<div class="cf-spalte cf-eigenschaften"><h4 style="margin:0 0 9px;color:#244f6d;font-size:13px">Eigenschaften</h4>'+eigenschaftenHTML()+'</div></div>';
    }

    function malen(){
      if(!host)return;
      host.innerHTML=modus==='baukasten'&&entwurf?baukastenHTML():verwaltungHTML();
    }
    function feldAktuell(){
      if(!gewaehlt||!entwurf)return null;
      const abschnitt=entwurf.schema.sections[gewaehlt.s];
      return abschnitt?abschnitt.fields[gewaehlt.f]||null:null;
    }
    function anfassen(){schmutzig=true}

    const api={
      render(ziel){
        host=ziel;
        modus='verwaltung';entwurf=null;gewaehlt=null;schmutzig=false;
        malen();
        /* Buerodaten koennten seit dem Start veraltet sein: beim Oeffnen einmal nachladen. */
        if(/^https?:$/.test(location.protocol)){
          fetch('/api/office-json/custom_forms',{credentials:'same-origin'})
            .then(r=>r.ok?r.json():null)
            .then(j=>{if(j&&j.data){__eigenformulareRegistrieren(j.data);if(modus==='verwaltung')malen()}})
            .catch(()=>{});
        }
      },
      aktualisieren(){if(modus==='verwaltung')malen()},
      filtern(wert){filter=wert;malen()},
      suchen(wert){suche=wert;const merker=document.activeElement;malen();
        const feld=host&&host.querySelector('input[type=search]');
        if(feld&&merker&&merker.type==='search'){feld.focus();feld.setSelectionRange(feld.value.length,feld.value.length)}},
      neu(){entwurf=leeresFormular();entwurfNeu=true;gewaehlt=null;schmutzig=false;modus='baukasten';malen()},
      bearbeiten(id){
        const form=window.__customFormsStand().forms.find(f=>f.id===id);
        if(!form)return;
        entwurf=klon(form);entwurfNeu=false;gewaehlt=null;schmutzig=false;modus='baukasten';malen();
      },
      kopieren(id){
        const stand=window.__customFormsStand();
        const eigen=stand.forms.find(f=>f.id===id);
        const basisSchema=eigen?klon(eigen.schema):(SCHEMAS[id]?klon(SCHEMAS[id]):null);
        const basisEintrag=eigen?klon(eigen.katalog):klon(REPORTS.find(r=>r&&r.id===id)||{});
        if(!basisSchema){toast('Für dieses Dokument liegt kein Schema vor.');return}
        const form=leeresFormular();
        form.id=freieFormId((basisEintrag.title||id)+'_kopie');
        form.katalog=Object.assign(form.katalog,{
          id:form.id,title:(basisEintrag.title||id)+' (Kopie)',icon:basisEintrag.icon||'EF',
          group:CF_GRUPPE,groupLabel:'Eigene Formulare',authority:basisEintrag.authority||'Empfänger laut Anschreiben'});
        let umgewandelt=0;
        /* Alte -> neue Feld-Kennung mitfuehren, damit eine mitgelieferte/eigene Koordinatenkarte
           auf die Kopie umgeschrieben werden kann. */
        const remap={};
        form.schema={sections:basisSchema.sections.map(abschnitt=>({title:abschnitt.title||'',
          fields:(abschnitt.fields||[]).map(alt=>{
            const feld={id:__cfNeueFeldId(form),label:alt.label||alt.id,type:alt.type,
              required:!!alt.required,full:!!alt.full,ai:!!alt.ai,hint:alt.hint||''};
            if(alt.id)remap[alt.id]=feld.id;
            if(alt.sourcePath)feld.sourcePath=alt.sourcePath;
            if(Array.isArray(alt.options))feld.options=alt.options.filter(o=>o);
            /* Tabellenbaustein (Bauabschnitt 4) beim Kopieren erhalten - er ist kein Grundtyp,
               wuerde sonst zu einem Textfeld degradiert. */
            if(alt.type==='customTable'){
              feld.type='customTable';feld.full=true;
              feld.columns=(Array.isArray(alt.columns)?alt.columns:[]).map(c=>({key:c&&c.key,label:c&&c.label,type:c&&c.type}));
            }else if(alt.type==='signatureExternal'||alt.type==='signatureOwn'){
              /* Unterschriften mitgelieferter Formulare werden zur externen Unterschriftenzeile. */
              feld.type='signatureExternal';feld.full=true;feld.required=false;feld.ai=false;
              feld.signer=alt.signer||'Unterzeichnende Person';feld.signatureRole='external';feld.defaultValue=alt.defaultValue!==false;
            }else if(!CF_GRUNDTYPEN.includes(feld.type)){
              feld.type='textarea';umgewandelt+=1;
              feld.hint=(feld.hint?feld.hint+' · ':'')+'aus einem im Baukasten nicht unterstützten Bausteintyp übernommen';
            }
            return feld;
          })}))};
        /* Statische PDF-Zuordnung uebernehmen (Bauabschnitt 6): mitgelieferte flat-Koordinaten-
           Vordrucke bzw. eigene Vordrucke. Die Karte wird per Feld-ID-Remap umgeschrieben, die
           PDF-Bytes bleiben ueber quelleElementId beim Original (keine Byte-Kopie noetig). */
        let tabellenVerloren=false;
        try{
          const quellKarte=eigen?(eigen.karte||null):((typeof OFFICIAL_COORDINATE_MAPS!=='undefined'&&OFFICIAL_COORDINATE_MAPS[id])||null);
          const quellTpl=eigen?(eigen.pdf||null):((typeof OFFICIAL_PDF_TEMPLATES!=='undefined'&&OFFICIAL_PDF_TEMPLATES[id])||null);
          if(quellKarte&&quellTpl&&(Object.keys(quellKarte.text||{}).length||Object.keys(quellKarte.checks||{}).length)){
            const schluesselNeu=(k)=>k.indexOf('stamm.')===0?k:remap[k];
            const text={};
            for(const [k,v] of Object.entries(quellKarte.text||{})){const nk=schluesselNeu(k);if(nk)text[nk]=v;}
            const checks={};
            for(const [k,opts] of Object.entries(quellKarte.checks||{})){const nk=schluesselNeu(k);if(nk)checks[nk]=opts;}
            form.karte={text};if(Object.keys(checks).length)form.karte.checks=checks;
            const quelleElementId=eigen?((eigen.pdf&&eigen.pdf.quelleElementId)||('customtpl:'+id)):(quellTpl.elementId);
            form.pdf={fileName:quellTpl.fileName||'vordruck.pdf',seiten:quellTpl.seiten||quellTpl.pages||1,quelleElementId};
            if(Object.keys(quellKarte.tables||{}).length)tabellenVerloren=true;
          }
        }catch(_e){}
        entwurf=form;entwurfNeu=true;gewaehlt=null;schmutzig=true;modus='baukasten';malen();
        const hinweise=[];
        if(umgewandelt)hinweise.push(umgewandelt+' Spezialfeld(er) wurden in Textfelder umgewandelt.');
        if(form.pdf)hinweise.push('Die PDF-Zuordnung des Originals wurde übernommen'+(tabellenVerloren?' (ohne Tabellenpositionen).':'.'));
        if(hinweise.length)toast(hinweise.join(' '));
      },
      async ausblenden(id){
        try{await __customFormsMutieren(stand=>{if(!stand.hiddenBuiltins.includes(id))stand.hiddenBuiltins.push(id)});
          toast('Das Dokument ist ausgeblendet. Falldaten und Archivstände bleiben erhalten.');malen()}
        catch(fehler){toast(fehler.message)}
      },
      async einblenden(id){
        try{await __customFormsMutieren(stand=>{stand.hiddenBuiltins=stand.hiddenBuiltins.filter(x=>x!==id)});
          toast('Das Dokument ist wieder eingeblendet.');malen()}
        catch(fehler){toast(fehler.message)}
      },
      async loeschen(id){
        const form=window.__customFormsStand().forms.find(f=>f.id===id);
        if(!form)return;
        if(!confirm('„'+(form.katalog.title||id)+'“ löschen?\n\nBereits erfasste Falldaten bleiben gespeichert, das Formular verschwindet aus der Dokumentliste.'))return;
        try{await __customFormsMutieren(stand=>{stand.forms=stand.forms.filter(f=>f.id!==id)});
          toast('Das Formular wurde gelöscht.');malen()}
        catch(fehler){toast(fehler.message)}
      },
      zurueck(){
        if(schmutzig&&!confirm('Änderungen verwerfen?'))return;
        modus='verwaltung';entwurf=null;gewaehlt=null;schmutzig=false;malen();
      },
      async speichern(){
        if(!entwurf||api.__speichertGerade)return;
        api.__speichertGerade=true;
        try{await api.__speichernAusfuehren()}finally{api.__speichertGerade=false}
      },
      async __speichernAusfuehren(){
        if(!entwurf)return;
        const probleme=[];
        if(!String(entwurf.katalog.title||'').trim())probleme.push('Der Titel fehlt.');
        if(!String(entwurf.katalog.icon||'').trim())probleme.push('Das Kürzel fehlt.');
        const felder=entwurf.schema.sections.reduce((n,s)=>n+(s.fields||[]).length,0);
        if(!felder)probleme.push('Das Formular hat noch kein Feld.');
        entwurf.schema.sections.forEach(abschnitt=>(abschnitt.fields||[]).forEach(feld=>{
          if((feld.type==='select'||feld.type==='checks')&&!(feld.options||[]).filter(o=>String(o).trim()).length)
            probleme.push('„'+(feld.label||feld.id)+'“ braucht mindestens eine Möglichkeit.');
        }));
        if(probleme.length){toast(probleme[0]);return}
        /* Beim ERSTEN Speichern die Kennung aus dem endgueltigen Titel ableiten (statt des
           Platzhalters von neu()). Gefahrlos, weil noch keine Falldaten unter der alten Kennung
           liegen; die Feld-Kennungen ziehen mit um. Danach bleibt die Kennung fuer immer stabil. */
        if(entwurfNeu){
          const alteId=entwurf.id,neueId=freieFormId(entwurf.katalog.title);
          if(neueId!==alteId){
            entwurf.id=neueId;entwurf.katalog.id=neueId;
            entwurf.schema.sections.forEach(abschnitt=>(abschnitt.fields||[]).forEach(feld=>{
              if(feld.id&&feld.id.startsWith(alteId+'_'))feld.id=neueId+feld.id.slice(alteId.length);
            }));
          }
        }
        entwurf.katalog.groupLabel=(sichtbareGruppen().find(([id])=>id===entwurf.katalog.group)||[,'Eigene Formulare'])[1];
        entwurf.geaendertAm=new Date().toLocaleDateString('de-DE');
        const titel=entwurf.katalog.title;
        try{
          await __customFormsMutieren(vorhanden=>{
            const i=vorhanden.forms.findIndex(f=>f.id===entwurf.id);
            if(i>=0)vorhanden.forms[i]=klon(entwurf);else vorhanden.forms.push(klon(entwurf));
          });
          schmutzig=false;entwurfNeu=false;
          toast('„'+titel+'“ wurde gespeichert und steht in der Dokumentliste.');
          modus='verwaltung';entwurf=null;gewaehlt=null;malen();
        }catch(fehler){toast(fehler.message)}
      },
      /* Baukasten-Bedienung */
      waehlen(s,f){gewaehlt={s,f};malen()},
      kopf(name,wert){entwurf.katalog[name]=name==='icon'?String(wert).trim().slice(0,6):wert;anfassen();if(name==='title')malen()},
      abschnittNeu(){entwurf.schema.sections.push({title:(entwurf.schema.sections.length+1)+'. Abschnitt',fields:[]});anfassen();malen()},
      abschnittTitel(s,wert){entwurf.schema.sections[s].title=wert;anfassen();malen()},
      abschnittLoeschen(s){
        const abschnitt=entwurf.schema.sections[s];
        if((abschnitt.fields||[]).length&&!confirm('Abschnitt samt '+abschnitt.fields.length+' Feld(ern) löschen?'))return;
        entwurf.schema.sections.splice(s,1);gewaehlt=null;anfassen();malen();
      },
      abschnittSchieben(s,richtung){
        const ziel=s+richtung;
        if(ziel<0||ziel>=entwurf.schema.sections.length)return;
        const [ab]=entwurf.schema.sections.splice(s,1);entwurf.schema.sections.splice(ziel,0,ab);
        gewaehlt=null;anfassen();malen();
      },
      feldNeu(typ){
        if(!entwurf.schema.sections.length)entwurf.schema.sections.push({title:'1. Angaben',fields:[]});
        const s=gewaehlt?gewaehlt.s:entwurf.schema.sections.length-1;
        const tabelle=typ==='customTable',unterschrift=typ==='signatureExternal';
        const feld={id:__cfNeueFeldId(entwurf),label:tabelle?'Neue Tabelle':(unterschrift?'Unterschrift der betreuten Person':'Neues Feld'),type:typ,
          required:false,full:typ==='textarea'||tabelle||unterschrift,ai:typ==='textarea',hint:''};
        if(typ==='select'||typ==='checks')feld.options=[];
        if(tabelle)feld.columns=[{key:'c1',label:'Bezeichnung',type:'text'},{key:'c2',label:'Betrag',type:'money'}];
        if(unterschrift){feld.signer='Betreute Person';feld.signatureRole='external';feld.defaultValue=true;}
        entwurf.schema.sections[s].fields.push(feld);
        gewaehlt={s,f:entwurf.schema.sections[s].fields.length-1};anfassen();malen();
      },
      feldLoeschen(s,f){entwurf.schema.sections[s].fields.splice(f,1);gewaehlt=null;anfassen();malen()},
      feldSchieben(s,f,richtung){
        const felder=entwurf.schema.sections[s].fields,ziel=f+richtung;
        if(ziel<0||ziel>=felder.length)return;
        const [feld]=felder.splice(f,1);felder.splice(ziel,0,feld);
        gewaehlt={s,f:ziel};anfassen();malen();
      },
      beschriften(wert){const feld=feldAktuell();if(feld){feld.label=wert;anfassen();malen()}},
      typWechseln(typ){const feld=feldAktuell();if(!feld)return;
        feld.type=typ;
        if(typ==='select'||typ==='checks'){if(!Array.isArray(feld.options))feld.options=[]}
        else delete feld.options;
        if(typ==='customTable'){if(!Array.isArray(feld.columns)||!feld.columns.length)feld.columns=[{key:'c1',label:'Bezeichnung',type:'text'},{key:'c2',label:'Betrag',type:'money'}];feld.full=true;delete feld.sourcePath;}
        else delete feld.columns;
        if(typ==='signatureExternal'){feld.signer=feld.signer||'Betreute Person';feld.signatureRole='external';feld.defaultValue=true;feld.required=false;feld.ai=false;feld.full=true;delete feld.sourcePath;}
        else{delete feld.signer;delete feld.signatureRole;delete feld.defaultValue;}
        anfassen();malen()},
      stammdaten(pfad){const feld=feldAktuell();if(!feld)return;if(pfad)feld.sourcePath=pfad;else delete feld.sourcePath;anfassen();malen()},
      schalter(name,an){const feld=feldAktuell();if(feld){feld[name]=!!an;anfassen();malen()}},
      hinweis(wert){const feld=feldAktuell();if(feld){feld.hint=wert;anfassen();malen()}},
      option(oi,wert){const feld=feldAktuell();if(feld&&feld.options){feld.options[oi]=wert;anfassen();malen()}},
      optionNeu(){const feld=feldAktuell();if(feld){(feld.options=feld.options||[]).push('');anfassen();malen()}},
      optionWeg(oi){const feld=feldAktuell();if(feld&&feld.options){feld.options.splice(oi,1);anfassen();malen()}},
      spalte(ci,eig,wert){const feld=feldAktuell();if(!feld||!Array.isArray(feld.columns)||!feld.columns[ci])return;
        if(eig==='label')feld.columns[ci].label=wert;else if(eig==='type')feld.columns[ci].type=['text','number','money'].includes(wert)?wert:'text';
        anfassen();malen()},
      spalteNeu(){const feld=feldAktuell();if(!feld)return;feld.columns=feld.columns||[];
        feld.columns.push({key:'c'+(feld.columns.length+1),label:'Spalte '+(feld.columns.length+1),type:'text'});anfassen();malen()},
      spalteWeg(ci){const feld=feldAktuell();if(feld&&Array.isArray(feld.columns)&&feld.columns.length>1){feld.columns.splice(ci,1);anfassen();malen()}},
      unterzeichner(wert){const feld=feldAktuell();if(feld&&feld.type==='signatureExternal'){feld.signer=wert;anfassen();malen()}},
      breite(si,fi,voll){const abschnitt=entwurf&&entwurf.schema.sections[si];const feld=abschnitt&&abschnitt.fields[fi];if(!feld)return;
        if(feld.type==='customTable')return;/* Tabellen sind immer vollbreit */
        feld.full=!!voll;gewaehlt={s:si,f:fi};anfassen();malen()}
    };
    window.__formulareditor=api;
    window.__cfDokEigenschaften=__cfDokEigenschaften;
    try{__cfBreitzieherAnmelden()}catch(_fehler){}
  })();

  /* ══════════════════════════════════════════════════════════════════════════════════════
     Formulareditor · Bauabschnitt 5: PDF-Vordruck hochladen + Felder darauf positionieren.
     Kein pdf.js (Netzsandbox): die Seitenvorschau ist ein Drahtgitter, das die Linien und die
     Textlagen des Vordrucks direkt aus dem Inhaltsstrom von pdf-lib liest. Geklickte Positionen
     werden 1:1 in PDF-Punkte umgerechnet und als OFFICIAL_COORDINATE_MAPS-taugliche Karte
     (text/checks) im Formular gespeichert. Der Export laeuft danach ueber createCoordinatePdf.
     ══════════════════════════════════════════════════════════════════════════════════════ */
  (function(){
    const escP=(s)=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

    /* ---- Inhaltsstrom in Token zerlegen (Portierung aus server/tools/.../pdf-textlage.js) ---- */
    function tokenize(text){
      const out=[]; let i=0; const n=text.length;
      while(i<n){
        const c=text[i];
        if(c==='('){
          let depth=1,j=i+1,s='';
          while(j<n&&depth>0){
            const ch=text[j];
            if(ch==='\\'){
              const nx=text[j+1];
              const map={n:'\n',r:'\r',t:'\t',b:'\b',f:'\f','(':'(',')':')','\\':'\\'};
              if(map[nx]!==undefined){s+=map[nx];j+=2;continue;}
              if(/[0-7]/.test(nx)){const m=/^[0-7]{1,3}/.exec(text.slice(j+1));s+=String.fromCharCode(parseInt(m[0],8));j+=1+m[0].length;continue;}
              j+=2;continue;
            }
            if(ch==='(')depth++;
            if(ch===')'){depth--;if(!depth){j++;break;}}
            s+=ch;j++;
          }
          out.push({t:'str',v:s});i=j;continue;
        }
        if(c==='<'&&text[i+1]!=='<'){
          const end=text.indexOf('>',i); if(end<0)break;
          const hex=text.slice(i+1,end).replace(/\s+/g,''); let s='';
          for(let k=0;k+1<hex.length;k+=2)s+=String.fromCharCode(parseInt(hex.substr(k,2),16));
          out.push({t:'str',v:s});i=end+1;continue;
        }
        if(/\s/.test(c)){i++;continue;}
        if(c==='['||c===']'){out.push({t:'op',v:c});i++;continue;}
        const m=/^[^\s()<>\[\]{}\/%]+|^\/[^\s()<>\[\]{}\/%]*/.exec(text.slice(i));
        if(!m){i++;continue;}
        const tok=m[0];
        if(/^[-+.\d]+$/.test(tok))out.push({t:'num',v:parseFloat(tok)});
        else out.push({t:'op',v:tok});
        i+=tok.length;
      }
      return out;
    }

    const mul=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]];

    /* Text- UND Grafiklagen einer Seite (PDF-Koordinaten, Ursprung unten links). */
    function extractPage(bytes,hoehe){
      let text=''; const CHUNK=8192;
      for(let k=0;k<bytes.length;k+=CHUNK)text+=String.fromCharCode.apply(null,bytes.subarray(k,k+CHUNK));
      const toks=tokenize(text);
      const texte=[],linien=[];
      let tm=[1,0,0,1,0,0],tlm=[1,0,0,1,0,0],leading=0,size=0;
      let ctm=[1,0,0,1,0,0]; const stack=[];
      let cx=0,cy=0,sx=0,sy=0; /* aktueller/Startpunkt in Benutzerkoordinaten */
      const dev=(x,y)=>[x*ctm[0]+y*ctm[2]+ctm[4],x*ctm[1]+y*ctm[3]+ctm[5]];
      const linie=(x1,y1,x2,y2)=>{if(linien.length<8000){const a=dev(x1,y1),b=dev(x2,y2);linien.push({x1:a[0],y1:a[1],x2:b[0],y2:b[1]});}};
      const zeige=(s)=>{if(!s)return;const m=mul(tm,ctm);texte.push({x:Math.round(m[4]*10)/10,y:Math.round(m[5]*10)/10,size:Math.round(size*Math.abs(m[3]||1)*10)/10,text:s});};
      for(let i=0;i<toks.length;i++){
        const tk=toks[i]; if(tk.t!=='op')continue;
        const zahl=(cnt)=>{const z=[];for(let k=i-cnt;k<i;k++)z.push(toks[k]&&toks[k].t==='num'?toks[k].v:0);return z;};
        switch(tk.v){
          case 'BT': tm=[1,0,0,1,0,0]; tlm=tm.slice(); break;
          case 'Tf': {const sN=toks[i-1]; if(sN&&sN.t==='num')size=sN.v; break;}
          case 'TL': {const sN=toks[i-1]; if(sN&&sN.t==='num')leading=sN.v; break;}
          case 'Tm': {const a=zahl(6); tm=a.slice(); tlm=a.slice(); break;}
          case 'Td': {const [dx,dy]=zahl(2); tlm=mul([1,0,0,1,dx,dy],tlm); tm=tlm.slice(); break;}
          case 'TD': {const [dx,dy]=zahl(2); leading=-dy; tlm=mul([1,0,0,1,dx,dy],tlm); tm=tlm.slice(); break;}
          case 'T*': {tlm=mul([1,0,0,1,0,-leading],tlm); tm=tlm.slice(); break;}
          case 'Tj': case "'": case '"': {if(tk.v!=='Tj'){tlm=mul([1,0,0,1,0,-leading],tlm); tm=tlm.slice();} const sN=toks[i-1]; if(sN&&sN.t==='str')zeige(sN.v); break;}
          case 'TJ': {let k=i-1,teile=[]; while(k>=0&&!(toks[k].t==='op'&&toks[k].v==='[')){if(toks[k].t==='str')teile.unshift(toks[k].v);k--;} zeige(teile.join('')); break;}
          case 'q': stack.push(ctm.slice()); break;
          case 'Q': if(stack.length)ctm=stack.pop(); break;
          case 'cm': {const a=zahl(6); ctm=mul(a,ctm); break;}
          case 'm': {const [x,y]=zahl(2); cx=x;cy=y;sx=x;sy=y; break;}
          case 'l': {const [x,y]=zahl(2); linie(cx,cy,x,y); cx=x;cy=y; break;}
          case 'c': {const a=zahl(6); linie(cx,cy,a[4],a[5]); cx=a[4];cy=a[5]; break;}
          case 'v': {const a=zahl(4); linie(cx,cy,a[2],a[3]); cx=a[2];cy=a[3]; break;}
          case 'y': {const a=zahl(4); linie(cx,cy,a[2],a[3]); cx=a[2];cy=a[3]; break;}
          case 're': {const [x,y,w,h]=zahl(4); linie(x,y,x+w,y); linie(x+w,y,x+w,y+h); linie(x+w,y+h,x,y+h); linie(x,y+h,x,y); cx=x;cy=y;sx=x;sy=y; break;}
          case 'h': {linie(cx,cy,sx,sy); cx=sx;cy=sy; break;}
        }
      }
      return {breite:0,hoehe,texte,linien};
    }

    async function wireframe(bytes){
      const P=window.PDFLib; if(!P)throw new Error('PDF-Bibliothek nicht geladen.');
      const pdf=await P.PDFDocument.load(bytes,{ignoreEncryption:true,throwOnInvalidObject:false});
      const seiten=[];
      const pages=pdf.getPages();
      for(let idx=0;idx<pages.length&&idx<60;idx++){
        const page=pages[idx]; const {width,height}=page.getSize();
        let teile=[];
        try{
          const contents=page.node.get(P.PDFName.of('Contents'));
          const roh=[];
          const sammeln=(ref)=>{const st=pdf.context.lookup(ref); if(st instanceof P.PDFRawStream){try{roh.push(P.decodePDFRawStream(st).decode())}catch(_e){try{roh.push(st.getContents())}catch(_e2){}}}};
          if(contents instanceof P.PDFArray){for(let k=0;k<contents.size();k++)sammeln(contents.get(k));}
          else if(contents)sammeln(contents);
          /* Bytes zusammenfuegen (mit Leerzeichen dazwischen, damit kein Token zwei Stroeme ueberbrueckt). */
          let gesamt=0; roh.forEach(b=>gesamt+=b.length+1);
          const buf=new Uint8Array(gesamt); let off=0;
          roh.forEach(b=>{buf.set(b,off);off+=b.length;buf[off]=32;off++;});
          teile=buf;
        }catch(_e){teile=new Uint8Array(0);}
        const daten=extractPage(teile,height);
        daten.breite=width; daten.hoehe=height; daten.nr=idx+1;
        seiten.push(daten);
      }
      return {seiten};
    }
    window.__cfPdfWireframe=wireframe;

    /* ─────────────────────────── Zuordnungs-Overlay ─────────────────────────── */
    const Z={offen:false,formId:'',form:null,bytes:null,wf:null,seite:0,feld:'',option:'',
      karte:{text:{},checks:{}},skala:1,schmutzig:false,speichert:false};

    function alleFelder(form){
      const out=[];
      (form.schema&&form.schema.sections||[]).forEach(sec=>(sec.fields||[]).forEach(f=>{
        /* Unterschriftenzeilen tragen keine Textwerte - fuers Koordinaten-Ankern ungeeignet. */
        if(f&&f.type!=='signatureExternal'&&f.type!=='signatureOwn')out.push(f);
      }));
      return out;
    }
    function istKreuzFeld(feld){return feld&&(feld.type==='checks'||feld.type==='select');}

    function toast(t){try{if(typeof window.toast==='function')return window.toast(t);}catch(_e){} try{if(typeof toast==='function')return toast(t);}catch(_e){} }

    function schliessen(){
      if(Z.schmutzig&&!confirm('Die Positionszuordnung wurde geändert und noch nicht gespeichert. Wirklich schließen?'))return;
      const el=document.getElementById('cfPdfOverlay'); if(el)el.remove();
      Z.offen=false;Z.form=null;Z.bytes=null;Z.wf=null;
      try{if(window.__formulareditor&&typeof window.__formulareditor.aktualisieren==='function')window.__formulareditor.aktualisieren();}catch(_e){}
    }

    async function oeffnen(formId){
      if(!/^https?:$/.test(location.protocol)){toast('Vordrucke lassen sich nur im Online-Betrieb hochladen und zuordnen.');return;}
      const stand=window.__customFormsStand?window.__customFormsStand():null;
      const form=stand&&stand.forms.find(f=>f.id===formId);
      if(!form){toast('Bitte das Formular zuerst speichern, dann den Vordruck zuordnen.');return;}
      Z.offen=true;Z.formId=formId;Z.form=JSON.parse(JSON.stringify(form));Z.seite=0;Z.feld='';Z.option='';
      Z.karte=JSON.parse(JSON.stringify(form.karte&&typeof form.karte==='object'?{text:form.karte.text||{},checks:form.karte.checks||{}}:{text:{},checks:{}}));
      Z.bytes=null;Z.wf=null;Z.schmutzig=false;
      baue();
      if(form.pdf){try{await ladeBytes(formId);await parse();}catch(e){toast(e.message||'Vordruck konnte nicht geladen werden.');}malen();}
    }

    async function ladeBytes(formId){
      const cache=(window.__cfPdfBytesCache=window.__cfPdfBytesCache||new Map());
      if(cache.has(formId)){Z.bytes=cache.get(formId);return;}
      const r=await fetch('/api/formular-vorlagen/'+encodeURIComponent(formId),{credentials:'same-origin'});
      if(!r.ok)throw new Error('Der hinterlegte Vordruck konnte nicht geladen werden.');
      Z.bytes=new Uint8Array(await r.arrayBuffer()); cache.set(formId,Z.bytes);
    }
    async function parse(){ Z.wf=await window.__cfPdfWireframe(Z.bytes); if(Z.seite>=Z.wf.seiten.length)Z.seite=0; }

    function baue(){
      let el=document.getElementById('cfPdfOverlay');
      if(!el){el=document.createElement('div');el.id='cfPdfOverlay';document.body.appendChild(el);}
      el.className='cf-pdf-overlay';
      el.innerHTML='<div class="cf-pdf-box"><div class="cf-pdf-kopf">'
        +'<div><strong id="cfPdfTitel"></strong><div class="cf-pdf-sub" id="cfPdfSub"></div></div>'
        +'<div class="cf-pdf-kopfaktion">'
        +'<label class="btn light" style="cursor:pointer">PDF-Vordruck wählen…<input id="cfPdfDatei" type="file" accept="application/pdf" style="display:none"></label>'
        +'<button type="button" class="btn" id="cfPdfSpeichern">Zuordnung speichern</button>'
        +'<button type="button" class="btn secondary" id="cfPdfSchliessen">Schließen</button>'
        +'</div></div>'
        +'<div class="cf-pdf-haupt"><div class="cf-pdf-buehne" id="cfPdfBuehne"></div>'
        +'<aside class="cf-pdf-seite"><div id="cfPdfFelder"></div></aside></div></div>';
      el.querySelector('#cfPdfSchliessen').onclick=schliessen;
      el.querySelector('#cfPdfSpeichern').onclick=speichern;
      el.querySelector('#cfPdfDatei').onchange=(ev)=>{const f=ev.target.files&&ev.target.files[0]; if(f)hochladen(f);};
    }

    async function hochladen(file){
      if(file.type&&file.type!=='application/pdf'&&!/\.pdf$/i.test(file.name)){toast('Bitte eine PDF-Datei wählen.');return;}
      if(file.size>5*1024*1024){toast('Der Vordruck ist größer als 5 MB.');return;}
      const puffer=new Uint8Array(await file.arrayBuffer());
      if(String.fromCharCode(puffer[0],puffer[1],puffer[2],puffer[3],puffer[4])!=='%PDF-'){toast('Die Datei ist keine gültige PDF.');return;}
      /* Base64 in Bloecken, damit der Aufrufstapel bei grossen Dateien nicht ueberlaeuft. */
      let bin=''; for(let k=0;k<puffer.length;k+=8192)bin+=String.fromCharCode.apply(null,puffer.subarray(k,k+8192));
      const b64=btoa(bin);
      const sub=document.getElementById('cfPdfSub'); if(sub)sub.textContent='Vordruck wird übertragen…';
      try{
        const r=await fetch('/api/formular-vorlagen/'+encodeURIComponent(Z.formId),{method:'PUT',credentials:'same-origin',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:file.name,mimeType:'application/pdf',dataBase64:b64})});
        if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||('Upload fehlgeschlagen (HTTP '+r.status+').'));}
      }catch(e){toast(e.message||'Upload fehlgeschlagen.');malen();return;}
      const cache=(window.__cfPdfBytesCache=window.__cfPdfBytesCache||new Map());
      cache.set(Z.formId,puffer); Z.bytes=puffer;
      try{await parse();}catch(e){toast('Der Vordruck ließ sich nicht auswerten: '+(e.message||e));}
      Z.form.pdf={fileName:file.name,size:puffer.length,seiten:(Z.wf&&Z.wf.seiten.length)||1};
      Z.schmutzig=true; Z.seite=0; malen();
      toast('Vordruck übertragen. Jetzt links ein Feld wählen und in den Vordruck klicken.');
    }

    function feldwahlHTML(){
      const felder=alleFelder(Z.form);
      const zeilen=felder.map(f=>{
        const kreuz=istKreuzFeld(f);
        const gesetzt=kreuz?Object.keys(Z.karte.checks[f.id]||{}).length:(Z.karte.text[f.id]?1:0);
        const aktiv=Z.feld===f.id;
        const status=kreuz
          ?(gesetzt?('<span class="cf-pin-an">'+gesetzt+' Kreuz'+(gesetzt===1?'':'e')+'</span>'):'<span class="cf-pin-aus">—</span>')
          :(gesetzt?('<span class="cf-pin-an">Seite '+((Z.karte.text[f.id].page||0)+1)+'</span>'):'<span class="cf-pin-aus">—</span>');
        let inner='<div class="cf-feldkopf"><span class="cf-feldname">'+escP(f.label||f.id)+'</span>'+status+'</div>'
          +'<div class="cf-feldmeta">'+escP(f.type)+(kreuz?' · je Auswahl ein Kreuz':'')+'</div>';
        if(aktiv&&kreuz){
          const opts=(f.options||[]);
          inner+='<div class="cf-optionwahl">'+opts.map(o=>{
            const an=Z.option===o; const hat=(Z.karte.checks[f.id]||{})[o];
            return '<button type="button" class="cf-optbtn'+(an?' an':'')+(hat?' hat':'')+'" data-opt="'+escP(o)+'">'+escP(o)+(hat?' ✓':'')+'</button>';
          }).join('')+'</div>';
        }
        const knopf=gesetzt?'<button type="button" class="cf-pinweg" data-weg="'+escP(f.id)+'" title="Positionen dieses Feldes entfernen">Position löschen</button>':'';
        return '<div class="cf-feldzeile'+(aktiv?' aktiv':'')+'" data-feld="'+escP(f.id)+'">'+inner+knopf+'</div>';
      }).join('');
      return '<div class="cf-pdf-anleit">Feld anklicken, dann die Stelle im Vordruck anklicken. Bei Auswahl-/Ankreuzfeldern zuerst die Option wählen.</div>'
        +(felder.length?zeilen:'<div class="cf-pin-aus" style="padding:10px">Dieses Formular hat noch keine Felder.</div>');
    }

    function malen(){
      const el=document.getElementById('cfPdfOverlay'); if(!el)return;
      const titel=el.querySelector('#cfPdfTitel'); if(titel)titel.textContent='Vordruck & Positionen · '+(Z.form.katalog.title||Z.formId);
      const sub=el.querySelector('#cfPdfSub');
      if(sub){
        const anzahl=Object.keys(Z.karte.text).length+Object.values(Z.karte.checks).reduce((n,o)=>n+Object.keys(o||{}).length,0);
        sub.textContent=Z.form.pdf?((Z.form.pdf.fileName||'vordruck.pdf')+' · '+((Z.wf&&Z.wf.seiten.length)||Z.form.pdf.seiten||1)+' Seite(n) · '+anzahl+' Position(en)'):'Noch kein Vordruck hochgeladen.';
      }
      el.querySelector('#cfPdfFelder').innerHTML=feldwahlHTML();
      el.querySelectorAll('#cfPdfFelder .cf-feldzeile').forEach(row=>{
        row.addEventListener('click',(ev)=>{
          if(ev.target.closest('[data-weg]')||ev.target.closest('[data-opt]'))return;
          const fid=row.getAttribute('data-feld'); Z.feld=(Z.feld===fid?'':fid); Z.option='';
          const felder=alleFelder(Z.form); const f=felder.find(x=>x.id===fid);
          if(Z.feld&&istKreuzFeld(f)&&(f.options||[]).length)Z.option=f.options[0];
          malen();
        });
      });
      el.querySelectorAll('#cfPdfFelder [data-opt]').forEach(b=>b.addEventListener('click',(ev)=>{ev.stopPropagation();Z.option=b.getAttribute('data-opt');malen();}));
      el.querySelectorAll('#cfPdfFelder [data-weg]').forEach(b=>b.addEventListener('click',(ev)=>{
        ev.stopPropagation(); const fid=b.getAttribute('data-weg');
        delete Z.karte.text[fid]; delete Z.karte.checks[fid]; Z.schmutzig=true; malen();
      }));
      maleBuehne();
    }

    function maleBuehne(){
      const buehne=document.getElementById('cfPdfBuehne'); if(!buehne)return;
      if(!Z.form.pdf||!Z.wf){buehne.innerHTML='<div class="cf-pdf-leer">Noch kein Vordruck. Oben rechts „PDF-Vordruck wählen…" – danach erscheint hier das Drahtgitter des Vordrucks zum Anklicken.</div>';return;}
      const seiten=Z.wf.seiten; const seite=seiten[Z.seite]||seiten[0];
      const reiter=seiten.length>1?('<div class="cf-pdf-reiter">'+seiten.map((p,i)=>'<button type="button" class="'+(i===Z.seite?'an':'')+'" data-seite="'+i+'">Seite '+(i+1)+'</button>').join('')+'</div>'):'';
      const ZIEL=640; const skala=ZIEL/seite.breite; Z.skala=skala;
      const cw=Math.round(seite.breite*skala), ch=Math.round(seite.hoehe*skala);
      buehne.innerHTML=reiter+'<div class="cf-pdf-canvaswrap"><canvas id="cfPdfCanvas" width="'+cw+'" height="'+ch+'"></canvas><div id="cfPdfMarker" class="cf-pdf-marker" style="width:'+cw+'px;height:'+ch+'px"></div></div>';
      buehne.querySelectorAll('[data-seite]').forEach(b=>b.addEventListener('click',()=>{Z.seite=parseInt(b.getAttribute('data-seite'),10)||0;maleBuehne();}));
      const cv=document.getElementById('cfPdfCanvas'); const g=cv.getContext('2d');
      g.fillStyle='#ffffff'; g.fillRect(0,0,cw,ch);
      /* Linien */
      g.strokeStyle='#c4c9d0'; g.lineWidth=1; g.beginPath();
      seite.linien.forEach(l=>{g.moveTo(l.x1*skala,ch-l.y1*skala);g.lineTo(l.x2*skala,ch-l.y2*skala);});
      g.stroke();
      /* Textlagen: lesbar rendern, sonst als graue Leiste (Subset-Fonts) */
      seite.texte.forEach(t=>{
        if(!t.text)return; const gr=Math.max(4,(t.size||8)*skala);
        const druck=[...t.text].filter(ch=>{const c=ch.charCodeAt(0);return c>=32&&c<127;}).length;
        const lesbar=t.text.length&&druck/t.text.length>=0.6;
        const y=ch-t.y*skala;
        if(lesbar){g.fillStyle='#8a929c';g.font=gr+'px "Helvetica Neue",Arial,sans-serif';g.fillText(t.text,t.x*skala,y);}
        else{g.strokeStyle='#dfe3e8';g.lineWidth=Math.max(1,gr*0.6);g.beginPath();g.moveTo(t.x*skala,y-gr*0.3);g.lineTo((t.x+ (t.size? t.text.length*t.size*0.5:20))*skala,y-gr*0.3);g.stroke();}
      });
      cv.style.cursor='crosshair';
      cv.onclick=(ev)=>klickAufSeite(ev,cv,skala,ch);
      maleMarker(seite,skala,cw,ch);
    }

    function maleMarker(seite,skala,cw,ch){
      const lay=document.getElementById('cfPdfMarker'); if(!lay)return;
      const stuecke=[];
      Object.entries(Z.karte.text).forEach(([fid,spec])=>{if((spec.page||0)!==Z.seite)return;stuecke.push({fid,spec,label:kurz(fid),typ:'text'});});
      Object.entries(Z.karte.checks).forEach(([fid,opts])=>Object.entries(opts||{}).forEach(([o,spec])=>{if((spec.page||0)!==Z.seite)return;stuecke.push({fid,spec,label:kurz(fid)+': '+o,typ:'check'});}));
      lay.innerHTML=stuecke.map(m=>{
        const x=m.spec.x*skala, y=ch-m.spec.y*skala;
        return '<div class="cf-marker '+m.typ+'" style="left:'+x+'px;top:'+y+'px"><span class="cf-marker-punkt"></span><span class="cf-marker-tag">'+escP(m.label)+'</span></div>';
      }).join('');
    }
    function kurz(fid){const felder=alleFelder(Z.form);const f=felder.find(x=>x.id===fid);return (f&&f.label)||fid;}

    function klickAufSeite(ev,cv,skala,ch){
      if(!Z.feld){toast('Zuerst links ein Feld wählen.');return;}
      const felder=alleFelder(Z.form); const f=felder.find(x=>x.id===Z.feld); if(!f)return;
      const rect=cv.getBoundingClientRect();
      const px=(ev.clientX-rect.left)*(cv.width/rect.width);
      const py=(ev.clientY-rect.top)*(cv.height/rect.height);
      const x=Math.round((px/skala)*10)/10;
      const y=Math.round(((ch-py)/skala)*10)/10;
      if(istKreuzFeld(f)){
        if(!Z.option){toast('Bitte zuerst eine Option wählen.');return;}
        Z.karte.checks[f.id]=Z.karte.checks[f.id]||{};
        Z.karte.checks[f.id][Z.option]={page:Z.seite,x,y};
      }else{
        const alt=Z.karte.text[f.id]||{};
        Z.karte.text[f.id]={page:Z.seite,x,y,width:alt.width||160,size:alt.size||9};
      }
      Z.schmutzig=true; malen();
    }

    async function speichern(){
      if(Z.speichert)return;
      if(!Z.form.pdf){toast('Es ist noch kein Vordruck hochgeladen.');return;}
      Z.speichert=true;
      const knopf=document.getElementById('cfPdfSpeichern'); if(knopf){knopf.disabled=true;knopf.textContent='Speichert…';}
      try{
        const pdfMeta=Z.form.pdf, karte=Z.karte;
        await window.__customFormsMutieren((sammlung)=>{
          const f=sammlung.forms.find(x=>x.id===Z.formId);
          if(!f)throw new Error('Das Formular wurde inzwischen gelöscht.');
          f.pdf=pdfMeta; f.karte={text:karte.text,checks:karte.checks};
        });
        Z.schmutzig=false;
        toast('Zuordnung gespeichert. Das Formular kann jetzt als Originalvordruck exportiert werden.');
        malen();
      }catch(e){toast(e.message||'Speichern fehlgeschlagen.');}
      finally{Z.speichert=false; const k=document.getElementById('cfPdfSpeichern'); if(k){k.disabled=false;k.textContent='Zuordnung speichern';}}
    }

    window.__cfPdfEditor={oeffnen,schliessen,__zustand:Z};
  })();



  ensureState();
  if(document.readyState!=='loading'){
    try{buildNav()}catch(_error){}
  }else{
    document.addEventListener('DOMContentLoaded',()=>{try{ensureState();buildNav()}catch(_error){}},{once:true});
  }
})();
