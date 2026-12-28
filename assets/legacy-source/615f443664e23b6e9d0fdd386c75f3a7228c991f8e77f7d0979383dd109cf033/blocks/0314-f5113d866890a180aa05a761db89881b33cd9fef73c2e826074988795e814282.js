
(function(){
'use strict';
/* Nutzerfrage: "wie lassen sich Kalender und To-Do-Daten im lokalen Modus gut backuppen, welches
   Dateiformat?" - Antwort (mit Nutzer abgestimmt): JSON, exakt nach demselben Muster wie
   "Zugangsdaten (JSON)" (credentials-buero-sync-script-v1). Kein Excel (kein vorhandenes Blattlayout,
   die Daten sind ohnehin nicht tabellarisch - verschachtelte Wiederholungsregeln/Anlagen/Fall-
   Zuordnung), kein ICS (dieses Projekt nutzt bewusst KEIN RRULE fuer Wiederholungen, siehe
   calendar-todo-script-v1 - eine Konvertierung waere verlustbehaftet und ICS bildet Anlagen/eigene
   Felder wie Fall-Zuordnung ohnehin nur umstaendlich ab). JSON sichert beide localStorage-Schluessel
   (betreuungsbuero.calendarEvents.v1/.todos.v1) verlustfrei 1:1.
   Hintergrund: der automatische Schliessen-Wipe im lokalen Modus (OFFICE_KEYS, Abschnitt AN) loescht
   diese beiden Schluessel bereits mit, bisher ohne dass sie von irgendeiner Sicherungsfunktion je
   gesichert wurden - echtes, dem Nutzer aktiv zurueckgemeldetes Datenverlust-Risiko. */

function calendarTodoLocalPayload(){
  function loadArr(key){try{const raw=localStorage.getItem(key);const parsed=raw?JSON.parse(raw):[];return Array.isArray(parsed)?parsed:[]}catch(_e){return []}}
  return {
    events:loadArr(window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1'),
    todos:loadArr(window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1'),
    // Handsortierung der Aufgabenliste (betreuungsbuero.todoManualOrder.v1, reine id-Liste,
    // Voll-Audit 25.08.2026 abends): ohne sie käme die Reihenfolge nach einem Rechnerwechsel
    // in Anlege-Reihenfolge zurück. Konsumenten lesen nur events/todos - das Zusatzfeld stört nicht.
    todoOrder:loadArr('betreuungsbuero.todoManualOrder.v1')
  };
}
function calendarTodoHasAny(){
  const p=calendarTodoLocalPayload();
  return !!((p.events&&p.events.length)||(p.todos&&p.todos.length));
}
window.__calendarTodoJsonPayload=calendarTodoLocalPayload;

// Mode-aware: online liegen Termine/Aufgaben in der Server-DB (nicht in localStorage), lokal in
// localStorage. Diese Fassung liest je Modus die richtige Quelle - Basis für Export/Import und die
// Gesamtsicherung im ONLINE-Modus.
async function calendarTodoPayloadAny(){
  let payload;
  if(window.__appMode==='online'){
    try{
      const [ev,td]=await Promise.all([
        fetch('/api/calendar/events',{credentials:'same-origin'}),
        fetch('/api/todos',{credentials:'same-origin'})
      ]);
      payload={events:ev.ok?((await ev.json()).events||[]):[],todos:td.ok?((await td.json()).todos||[]):[]};
    }catch(_e){payload={events:[],todos:[]}}
  }else{
    payload=calendarTodoLocalPayload();
  }
  return window.__boArbeitsdatenOhneDemo?window.__boArbeitsdatenOhneDemo(payload):payload;
}
window.__calendarTodoPayloadAny=calendarTodoPayloadAny;

function stableHashCalTodoV1(data){
  const json=JSON.stringify(data);
  let h=0;
  for(let i=0;i<json.length;i++)h=(h*31+json.charCodeAt(i))|0;
  return String(h);
}

const CAL_TODO_JSON_HASH_KEY='betreuungsbuero.calendarTodoJsonHash.v1';
// Online-Modus: eigener Hash-Schluessel (Server-Daten via fetch, nicht localStorage) - exakt dasselbe
// Muster wie der Online-Büroorganisation-Indikator (__markBuerverwaltungExcelSynced).
const CAL_TODO_JSON_HASH_KEY_ONLINE='betreuungsbuero.calendarTodoJsonHash.online.v1';
window.calendarTodoJsonIsCurrent=function(){
  if(!calendarTodoHasAny())return true;
  try{return localStorage.getItem(CAL_TODO_JSON_HASH_KEY)===stableHashCalTodoV1(calendarTodoLocalPayload())}catch(_e){return false}
};
window.__markCalendarTodoJsonSynced=function(){
  if(!calendarTodoHasAny())return;
  try{localStorage.setItem(CAL_TODO_JSON_HASH_KEY,stableHashCalTodoV1(calendarTodoLocalPayload()))}catch(_e){}
  updateCalendarTodoSyncIndicators();
};
// Online-Pendant: speichert den Hash der aktuellen Server-Daten und schaltet den Indikator grün.
// Wird nach direktem Export UND nach der Gesamtsicherung aufgerufen (bleibt über Reloads grün, bis
// sich Termine/Aufgaben wieder ändern - refreshCalendarTodoOnlineIndicator vergleicht denselben Hash).
window.__markCalendarTodoJsonSyncedOnline=async function(){
  if(window.__appMode!=='online')return;
  try{const data=await calendarTodoPayloadAny();localStorage.setItem(CAL_TODO_JSON_HASH_KEY_ONLINE,stableHashCalTodoV1(data))}catch(_e){}
  document.querySelectorAll('[data-calendar-todo-json-sync]').forEach(b=>calendarTodoSetButtonState(b,'green','Kalender & Aufgaben (JSON)'));
};
async function refreshCalendarTodoOnlineIndicator(){
  if(window.__appMode!=='online')return;
  const saved=localStorage.getItem(CAL_TODO_JSON_HASH_KEY_ONLINE);
  if(!saved){document.querySelectorAll('[data-calendar-todo-json-sync]').forEach(b=>calendarTodoSetButtonState(b,'neutral','Kalender & Aufgaben (JSON)'));return;}
  let state='neutral';
  try{const data=await calendarTodoPayloadAny();state=stableHashCalTodoV1(data)===saved?'green':'red';}catch(_e){state='neutral';}
  document.querySelectorAll('[data-calendar-todo-json-sync]').forEach(b=>calendarTodoSetButtonState(b,state,'Kalender & Aufgaben (JSON)'));
}
window.__refreshCalendarTodoOnlineIndicator=refreshCalendarTodoOnlineIndicator;

// Nutzerwunsch "immer alles runterladen, auch wenn leer": kein Abbruch mehr bei leeren Daten.
// Mode-aware (online = Server-DB, lokal = localStorage).
window.downloadCalendarTodoJSON=async function(){
  if(window.__demoModus)throw new Error('Demo-Daten werden nicht exportiert.');
  const payload=await calendarTodoPayloadAny();
  downloadText(`Kalender_Aufgaben_${yymmdd()}.json`,JSON.stringify(payload,null,2),'application/json');
  if(window.__appMode==='online')await window.__markCalendarTodoJsonSyncedOnline();
  else window.__markCalendarTodoJsonSynced();
  toast(`Kalender & Aufgaben (JSON) heruntergeladen (${(payload.events||[]).length} Termin(e), ${(payload.todos||[]).length} Aufgabe(n)).`);
};

window.importCalendarTodoJSON=async function(file){
  try{
    const text=await file.text();
    const data=JSON.parse(text);
    const events=Array.isArray(data.events)?data.events:[];
    const todos=Array.isArray(data.todos)?data.todos:[];
    if(window.__appMode==='online'){
      // Online: additive Wiederherstellung in die Server-DB (je Eintrag POST, Server vergibt neue IDs).
      // Server-verwaltete Felder werden entfernt, damit keine Konflikte entstehen.
      const strip=o=>{const c={...o};['id','createdAt','updatedAt','created_at','updated_at','connectionId','connection_id','externalUid','external_uid','source'].forEach(k=>delete c[k]);return c};
      let okE=0,okT=0,fail=0;
      for(const ev of events){try{const r=await fetch('/api/calendar/events',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(strip(ev))});r.ok?okE++:fail++}catch(_e){fail++}}
      for(const t of todos){try{const r=await fetch('/api/todos',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(strip(t))});r.ok?okT++:fail++}catch(_e){fail++}}
      if(typeof window.scheduleMiniRender==='function')window.scheduleMiniRender();
      if(typeof window.__refreshCalendarTodoIndicators==='function')window.__refreshCalendarTodoIndicators();
      toast(`Kalender & Aufgaben importiert: ${okE} Termin(e), ${okT} Aufgabe(n)${fail?`, ${fail} fehlgeschlagen`:''}.`);
      return;
    }
    localStorage.setItem(window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1',JSON.stringify(events));
    localStorage.setItem(window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1',JSON.stringify(todos));
    // Handsortierung NUR bei Leerstand zurückspielen - eine gepflegte Reihenfolge schlägt die
    // Sicherung (Muster der 25.08.-Merges). Ids fremder Typen werden verworfen, nie geraten.
    try{
      const orderSic=Array.isArray(data.todoOrder)?data.todoOrder.filter(x=>typeof x==='string'||typeof x==='number'):[];
      if(orderSic.length){
        let orderDa=null;try{orderDa=JSON.parse(localStorage.getItem('betreuungsbuero.todoManualOrder.v1')||'[]');}catch(_e){}
        if(!Array.isArray(orderDa)||!orderDa.length)localStorage.setItem('betreuungsbuero.todoManualOrder.v1',JSON.stringify(orderSic));
      }
    }catch(_e){/* Sortierung ist optional - der Kernimport ist durch */}
    window.__markCalendarTodoJsonSynced();
    window.__startWizardDone=window.__startWizardDone||{};
    window.__startWizardDone.calendarTodo=true;
    if(typeof window.updateStartImportRowState==='function')window.updateStartImportRowState();
    if(typeof window.scheduleMiniRender==='function')window.scheduleMiniRender();
    if(typeof window.__refreshCalendarTodoIndicators==='function')window.__refreshCalendarTodoIndicators();
    toast(`Kalender & Aufgaben importiert: ${events.length} Termin(e), ${todos.length} Aufgabe(n).`);
  }catch(e){console.error(e);toast('Kalender-/Aufgaben-Import fehlgeschlagen: '+(e.message||e))}
};

function calendarTodoSetButtonState(button,stateName,label){
  if(!button)return;
  button.classList.remove('sync-status-red','sync-status-green','sync-status-neutral');
  button.classList.add('sync-status-'+stateName);
  const mark=stateName==='red'?'!':stateName==='green'?'✓':'•';
  button.innerHTML=`<span>${label}</span><span class="sync-mark">${mark}</span>`;
}
function updateCalendarTodoSyncIndicators(){
  if(window.__appMode==='online'){refreshCalendarTodoOnlineIndicator();return;}
  const stateName=!calendarTodoHasAny()?'neutral':(window.calendarTodoJsonIsCurrent()?'green':'red');
  document.querySelectorAll('[data-calendar-todo-json-sync]').forEach(b=>calendarTodoSetButtonState(b,stateName,'Kalender & Aufgaben (JSON)'));
}
window.updateCalendarTodoSyncIndicators=updateCalendarTodoSyncIndicators;

// Re-anchor-bei-jedem-Aufruf-Muster (wie addressbookInstallSyncButton/installBueroLocalMenu). Der
// Export-Button existiert jetzt in BEIDEN Modi (Nutzerwunsch) und wird zwischen Büroorganisation
// (oben) und Zugangsdaten (unterhalb) platziert - vor '[data-credentials-json-sync]'. Die kanonische
// Reihenfolge erzwingt zusätzlich backup-menu-order-v1.
function installCalendarTodoJsonButton(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    const body=box.querySelector('.backup-status-body');
    if(!body)return;
    let b=body.querySelector('[data-calendar-todo-json-sync]');
    if(!b){
      b=document.createElement('button');
      b.type='button';b.dataset.calendarTodoJsonSync='1';b.onclick=()=>window.downloadCalendarTodoJSON();
    }
    const cred=body.querySelector('[data-credentials-json-sync]');
    const buero=body.querySelector('[data-buerverwaltung-excel-sync]')||body.querySelector('[data-buero-local-export]');
    if(cred)cred.insertAdjacentElement('beforebegin',b);       // direkt VOR Zugangsdaten
    else if(buero)buero.insertAdjacentElement('afterend',b);    // sonst direkt NACH Büroorganisation
    else if(!b.isConnected)body.appendChild(b);
  });
  updateCalendarTodoSyncIndicators();
}
window.__installCalendarTodoJsonButton=installCalendarTodoJsonButton;
window.addEventListener('appLoginReady',()=>{
  installCalendarTodoJsonButton();
  if(window.__appMode==='online')refreshCalendarTodoOnlineIndicator();
});
setInterval(()=>{if(window.__appMode==='online')refreshCalendarTodoOnlineIndicator()},60000);

const calendarTodoFileImportInput=document.getElementById('calendarTodoFileImport');
if(calendarTodoFileImportInput){
  calendarTodoFileImportInput.addEventListener('change',e=>{
    const file=e.target.files&&e.target.files[0];
    if(file)window.importCalendarTodoJSON(file);
    e.target.value='';
  });
}

// saveLocal() in calendar-todo-script-v1 ist die EINZIGE Stelle, die tatsaechlich in die beiden
// localStorage-Schluessel schreibt (dortiger Kommentar bestaetigt das) - ein einziger Hook-Punkt
// dort (window.__calendarTodoLocalSaved, siehe dortige Ergaenzung) genuegt statt vieler einzelner
// Aufrufstellen ueber Termin-/Aufgaben-Speichern/Loeschen/Verschieben/Abhaken hinweg.
window.__calendarTodoLocalSaved=function(){queueMicrotask(updateCalendarTodoSyncIndicators)};
})();
