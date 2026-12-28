
/* Anzeige-Helfer (Nutzerentscheid 30.08.2026, „Demo zeigt den Online-Modus"): Oberflächen,
   die nur der Online-Modus zeigt, fragen hierüber ab - die Vorführung zählt mit. Ehrliche
   SPEICHER-Beschreibungen fragen weiterhin __appMode (in der Demo stimmt die Lokal-Aussage).
   Steht ganz vorn, weil Blöcke oberhalb des Modus-Blocks ihn ebenfalls rufen; die Werte
   werden erst beim AUFRUF gelesen, die frühe Definition ist deshalb gefahrlos. */
window.__wieOnline=function(){return window.__appMode==='online'||!!window.__demoModus;};
/* XML 1.0 kennt von den Steuerzeichen nur Tabulator, Zeilenvorschub und Wagenruecklauf. Aus
   Word oder PDF eingefuegter Text bringt aber regelmaessig U+000B mit (der Umbruch per
   Umschalt+Enter), seltener U+000C oder Reste wie U+001F. Landen sie unbesehen in einer
   Excel-Zelle, ist die erzeugte Mappe kein gueltiges XML mehr: Excel meldet beim Oeffnen
   „Wir haben ein Problem bei einigen Inhalten erkannt" und will reparieren (Nutzerfund
   30.08.2026 an der Betreuungsorganisation). U+000B/U+000C sind echte Umbrueche und werden
   deshalb zu \n; alle uebrigen verbotenen Zeichen und einzelne Ersatzzeichen fallen weg,
   gueltige Emoji-Paare bleiben erhalten. */
window.__xmlSauber=function(wert){
  const s=String(wert==null?'':wert);
  if(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/.test(s))return s;
  return s.replace(/[\u000B\u000C]/g,'\n')
          .replace(/[\u0000-\u0008\u000E-\u001F\uFFFE\uFFFF]/g,'')
          .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g,m=>m.length===2?m:'');
};
/* Kennung des GEÖFFNETEN Falls - modusübergreifend und nur für die Anzeige. Online ist das
   __activeServerCaseId; in der Vorführung bleibt das bewusst leer (daran hängen die
   Server-Schreibwege), dort gilt die Registry-Kennung des geladenen Zustands.
   Ohne diesen Helfer verlor die Vorführung ihren Fallbezug: die Fall-Umschalter
   („Alle / Dieser Fall") in Kalender und Aufgaben verschwanden, weil ihre Quelle
   activeCaseRef() null lieferte (Nutzerfund 30.08.2026). */
window.__offenerFallId=function(){
  try{
    if(window.__activeServerCaseId)return String(window.__activeServerCaseId);
    if(!window.__demoModus)return '';
    if(typeof state==='undefined'||!state||!state.ui||!state.ui.caseLoaded)return '';
    return String(window.caseIdentityOf(state)||'');
  }catch(_e){return ''}
};
/* Label dazu (Registry im Wegwerf-Betrieb, sonst der Server-Cache). */
window.__offenerFallLabel=function(){
  try{
    const id=window.__offenerFallId();
    if(!id)return '';
    const reg=(window.caseRegistry||[]).find(function(r){return String(r.id)===id;});
    if(reg&&reg.label)return String(reg.label);
    const c=window.__onlineCaseCache&&window.__onlineCaseCache.get&&window.__onlineCaseCache.get(id);
    if(c&&c.label)return String(c.label);
    if(typeof window.fullName==='function')return String(window.fullName()||'');
  }catch(_e){}
  return '';
};
// Nutzerwunsch: "Büroorganisationsmodule laden nicht immer zuverlässig beim Neuladen" - Root Cause
// (per Recherche): appLoginReady wird GENAU EINMAL, synchron aus der /api/me-Antwort heraus
// dispatcht (siehe onLoggedIn()/onNoServer() weiter unten). Browser-CustomEvents werden NICHT
// nachträglich an später registrierte Listener zugestellt - registriert ein <script>-Block seinen
// eigenen addEventListener('appLoginReady',...) erst NACH dem Dispatch (bei dieser sehr großen
// Datei realistisch, wenn der HTML-Parser zwischenzeitlich die Kontrolle an den Event-Loop abgibt,
// während die /api/me-Antwort schon eingetroffen ist), verpasst dieser Listener das Ereignis
// DAUERHAFT - ohne Fehlermeldung, ohne erneuten Versuch. Betroffen: Finanzen/Ausgangsrechnungen/
// Fahrtkostennachweis/Betreuungsübersicht/Bürostammdaten/Karten-Einstellungen/Mail-Einstellungen -
// deren Sidebar-Buttons werden NUR aus ihrem appLoginReady-Handler heraus installiert, ohne
// weiteren Selbstheilungs-Mechanismus (anders als z.B. Falladministration, die bei jeder
// Fall-Aktion ohnehin neu rendert). Fix: dieser bewusst als ALLERERSTES Skript der Datei
// platzierte Block merkt sich das zuletzt dispatchte appLoginReady-Detail und spielt es jedem
// SPÄTER registrierten Listener sofort nach, statt es für immer zu verpassen. Muss vor dem
// erstmöglichen addEventListener('appLoginReady',...)-Aufruf im Dokument stehen.
(function(){
  let lastDetail=null;
  const nativeAdd=window.addEventListener.bind(window);
  const nativeFetch=window.__onlineInitialCaseNativeFetch||(window.__onlineInitialCaseNativeFetch=window.fetch.bind(window));
  window.__onlineInitialCaseReady=window.__onlineInitialCaseReady||Promise.resolve();
  window.__onlineInitialCaseBootActive=false;
  window.__onlineInitialCasePriorityDepth=0;
  function apiPathOf(input){try{return new URL(typeof input==='string'?input:(input&&input.url)||'',location.href).pathname}catch(_e){return ''}}
  function fetchMethodOf(input,init){return String((init&&init.method)||(input&&input.method)||'GET').toUpperCase()}
  function releaseInitialCaseGate(){
    if(!window.__onlineInitialCaseBootActive)return;
    window.__onlineInitialCaseBootActive=false;
    clearTimeout(window.__onlineInitialCaseTimer);
    const resolve=window.__onlineInitialCaseReadyResolve;window.__onlineInitialCaseReadyResolve=null;
    if(resolve)resolve();
  }
  if(!window.__onlineInitialCaseFetchWrapped){
    window.fetch=function(input,init){
      const shouldWait=window.__onlineInitialCaseBootActive
        &&!(window.__onlineInitialCasePriorityDepth>0)
        &&fetchMethodOf(input,init)==='GET'
        &&apiPathOf(input).startsWith('/api/')
        &&apiPathOf(input)!=='/api/me';
      if(shouldWait)return window.__onlineInitialCaseReady.catch(()=>{}).then(()=>nativeFetch(input,init));
      return nativeFetch(input,init);
    };
    window.__onlineInitialCaseFetchWrapped=true;
  }
  function startInitialCaseGate(detail){
    if(!detail||detail.mode!=='online'||window.__onlineInitialCaseBootActive)return;
    window.__onlineInitialCaseBootActive=true;
    window.__onlineInitialCaseReady=new Promise(resolve=>{window.__onlineInitialCaseReadyResolve=resolve});
    clearTimeout(window.__onlineInitialCaseTimer);
    window.__onlineInitialCaseTimer=setTimeout(releaseInitialCaseGate,4500);
  }
  window.addEventListener=function(type,listener,options){
    if(type==='appLoginReady'&&lastDetail&&typeof listener==='function'){
      setTimeout(()=>listener(new CustomEvent('appLoginReady',{detail:lastDetail})),0);
    }
    return nativeAdd(type,listener,options);
  };
  window.addEventListener('appLoginReady',(e)=>{lastDetail=(e&&e.detail)||{};startInitialCaseGate(lastDetail);});
})();
