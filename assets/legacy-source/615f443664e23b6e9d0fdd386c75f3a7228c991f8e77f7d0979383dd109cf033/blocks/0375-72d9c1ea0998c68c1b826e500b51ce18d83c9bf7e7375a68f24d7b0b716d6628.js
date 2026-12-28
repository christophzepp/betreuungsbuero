
/* Multi-User-Zugangsdaten (Nutzerwunsch): Selbstbedienungs-Menue „Meine Zugangsdaten" (Einstellungsmenue,
   NICHT Admin-Panel). Pro Bereich (KI/Versand/Mail/Karten) ein Segment-Schalter „Admin-Vorgabe / Eigene
   Eingaben". Standard ist die Admin-Vorgabe; Nutzer MIT der jeweiligen Berechtigung koennen eigene Werte
   hinterlegen (nur fuer sich), zuruecksetzen faellt automatisch auf die Admin-Vorgabe zurueck. Spricht
   ausschliesslich /api/my-settings; nach jeder Aenderung werden die effektiven Sitzungs-Zugangsdaten
   (__officeCredentials) ueber /api/me frisch geladen. Nur ONLINE-Modus. */
(function(){
'use strict';
const E=s=>window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s);
const A=s=>window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s);
const T=(m)=>{try{window.toast&&window.toast(m)}catch(_e){}};
const AREAS=[['ai','KI-Verbindung & API'],['send','Versandkonten (eBO / Simple-Fax)'],['mail','Mail-Versand (SMTP)'],['maps','Karten-API']];
const AI_PROV=AI_PROVIDERS.map(p=>[p,providerLabelSafe(p)]);
let msStatus=null;        // {areas:{ai:{source,canOverride,hasOwn,effectiveConfigured},...}}
const msOwn={};           // area -> gecachte eigene Werte
const msEdit={};          // area -> Nutzer will "Eigene" bearbeiten, obwohl (noch) kein Override existiert

const v=id=>{const el=document.getElementById(id);return el?String(el.value||'').trim():'';};
const chk=id=>{const el=document.getElementById(id);return !!(el&&el.checked);};

async function msFetchStatus(){try{const r=await fetch('/api/my-settings',{credentials:'same-origin'});if(r.ok)msStatus=await r.json();}catch(_e){}}
async function msGetOwn(area){try{const r=await fetch('/api/my-settings/'+area,{credentials:'same-origin'});if(r.ok){const d=await r.json();msOwn[area]=d.value||null;return d.value||null;}}catch(_e){}return null;}
async function msPut(area,value){const r=await fetch('/api/my-settings/'+area,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Speichern fehlgeschlagen');}}
async function msDel(area){const r=await fetch('/api/my-settings/'+area,{method:'DELETE',credentials:'same-origin'});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Zurücksetzen fehlgeschlagen');}}
// Effektive Sitzungs-Zugangsdaten nach einer Aenderung neu laden (KI/Versand/SMTP-Quelle aktualisieren).
async function msReloadOffice(){
  const r=await fetch('/api/me',{credentials:'same-origin'});
  if(!r.ok)throw new Error('Gespeicherte Zugangsdaten konnten nicht neu geladen werden.');
  const d=await r.json();
  if(window.__appMode==='online')window.__officeCredentials={aiConfig:d.aiConfig||{},aiBueroAnbieter:d.aiBueroAnbieter||[],sendCredentials:d.sendCredentials||{},sendSources:d.sendSources||{},smtpConfigured:!!d.smtpConfigured,credentialSources:d.credentialSources||{}};
}
window.__reloadOfficeCredentials=msReloadOffice;

// ---- Editoren + Sammler je Bereich ----
function editorHTML(area,val){
  val=val||{};
  if(area==='ai')return AI_PROV.map(([p,l])=>{const pc=val[p]||{},endpoint=pc.endpoint||aiProviderDefaults(p)?.endpoint||'';return `<div class="ms-prov"><strong>${E(l)}</strong><input id="ms_ai_${p}_apiKey" type="password" autocomplete="off" placeholder="API-Schlüssel" value="${A(pc.apiKey||'')}"><input id="ms_ai_${p}_model" type="text" placeholder="Modell (optional)" value="${A(pc.model||'')}"><input id="ms_ai_${p}_endpoint" type="text" placeholder="Endpunkt (optional)" value="${A(endpoint)}"></div>`;}).join('');
  if(area==='send'){const e=val.ebo||{},s=val.simplefax||{};return `<div class="ms-grp"><strong>eBO.connect</strong><input id="ms_send_ebo_username" type="text" placeholder="Benutzer" value="${A(e.username||'')}"><input id="ms_send_ebo_password" type="password" autocomplete="off" placeholder="Passwort" value="${A(e.password||'')}"><input id="ms_send_ebo_loginUrl" type="text" placeholder="Login-URL" value="${A(e.loginUrl||'')}"><input id="ms_send_ebo_inboxUrl" type="text" placeholder="Postfach-URL" value="${A(e.inboxUrl||'')}"></div><div class="ms-grp"><strong>Simple-Fax</strong><input id="ms_send_simplefax_username" type="text" placeholder="Benutzer" value="${A(s.username||'')}"><input id="ms_send_simplefax_password" type="password" autocomplete="off" placeholder="Passwort" value="${A(s.password||'')}"><input id="ms_send_simplefax_loginUrl" type="text" placeholder="Login-URL" value="${A(s.loginUrl||'')}"><input id="ms_send_simplefax_inboxUrl" type="text" placeholder="Postfach-URL" value="${A(s.inboxUrl||'')}"><input id="ms_send_simplefax_composeUrl" type="text" placeholder="Versand-URL" value="${A(s.composeUrl||'')}"></div>`;}
  if(area==='mail'){
    try{setTimeout(()=>{if(window.__msMailAccountsFill)window.__msMailAccountsFill()},40)}catch(_e){}
    return `<select id="ms_mail_account" onchange="window.__msMailAccountToggle(this)" data-saved="${A(val.accountId||'')}"><option value="">Eigene SMTP-Zugangsdaten (Felder unten)</option>${val.accountId?`<option value="${A(val.accountId)}" selected>Gespeichertes Postfach-Konto</option>`:''}</select><span style="font-size:11.5px;color:var(--muted)">Postfach-Konto = Zugangsdaten aus „E-Mail-Konten"; alternativ unten klassisch eintragen.</span><div id="ms_mail_manual" style="display:${val.accountId?'none':'contents'}"><input id="ms_mail_host" type="text" placeholder="SMTP-Host" value="${A(val.host||'')}"><input id="ms_mail_port" type="number" placeholder="Port (587)" value="${A(val.port||'')}"><label style="font-size:12.5px"><input id="ms_mail_secure" type="checkbox" ${val.secure?'checked':''}> SSL/TLS (secure)</label><input id="ms_mail_username" type="text" placeholder="Benutzer" value="${A(val.username||'')}"><input id="ms_mail_password" type="password" autocomplete="off" placeholder="Passwort" value="${A(val.password||'')}"><input id="ms_mail_fromAddress" type="text" placeholder="Absender-Adresse" value="${A(val.fromAddress||'')}"><input id="ms_mail_adminRecipient" type="text" placeholder="Admin-Empfänger-Adresse" value="${A(val.adminRecipient||'')}"></div>`;
  }
  if(area==='maps'){const pv=val.activeProvider||'osm';return `<label style="font-size:12.5px">Anbieter <select id="ms_maps_provider"><option value="osm" ${pv==='osm'?'selected':''}>OpenStreetMap (kostenlos)</option><option value="google" ${pv==='google'?'selected':''}>Google Maps</option><option value="here" ${pv==='here'?'selected':''}>HERE</option></select></label><input id="ms_maps_google" type="password" autocomplete="off" placeholder="Google-Maps-API-Schlüssel" value="${A(val.googleMapsApiKey||'')}"><input id="ms_maps_here" type="password" autocomplete="off" placeholder="HERE-API-Schlüssel" value="${A(val.hereApiKey||'')}">`;}
  return '';
}
function collect(area){
  if(area==='ai'){const out={};AI_PROV.forEach(([p])=>{const k=v('ms_ai_'+p+'_apiKey'),m=v('ms_ai_'+p+'_model'),e=v('ms_ai_'+p+'_endpoint');if(k||m||e)out[p]={apiKey:k,model:m,endpoint:e};});return out;}
  if(area==='send'){const grp=(pfx,fs)=>{const o={};let any=false;fs.forEach(f=>{const x=v('ms_send_'+pfx+'_'+f);o[f]=x;if(x)any=true;});return any?o:null;};const out={};const e=grp('ebo',['username','password','loginUrl','inboxUrl']);if(e)out.ebo=e;const s=grp('simplefax',['username','password','loginUrl','inboxUrl','composeUrl']);if(s)out.simplefax=s;return out;}
  if(area==='mail'){
    const accSel=document.getElementById('ms_mail_account');
    if(accSel&&accSel.value)return {accountId:accSel.value};
    return {host:v('ms_mail_host'),port:Number(v('ms_mail_port'))||587,secure:chk('ms_mail_secure'),username:v('ms_mail_username'),password:v('ms_mail_password'),fromAddress:v('ms_mail_fromAddress'),adminRecipient:v('ms_mail_adminRecipient')};
  }
  if(area==='maps'){const el=document.getElementById('ms_maps_provider');return {activeProvider:(el&&el.value)||'osm',googleMapsApiKey:v('ms_maps_google'),hereApiKey:v('ms_maps_here')};}
  return {};
}

// Postfach-Konto-Auswahl im Bereich "Mail-Versand" (Vereinheitlichung 2026-07-18): Optionen
// kommen von /api/mailbox/accounts (Server filtert nach Sichtbarkeit: eigene + bueroweite).
window.__msMailAccountToggle=function(sel){const d=document.getElementById('ms_mail_manual');if(d)d.style.display=(sel&&sel.value)?'none':'contents'};
window.__msMailAccountsFill=async function(){
  const sel=document.getElementById('ms_mail_account');
  if(!sel||sel.dataset.filled)return;
  sel.dataset.filled='1';
  const saved=sel.dataset.saved||'';
  const eh=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  try{
    const r=await fetch('/api/mailbox/accounts',{credentials:'same-origin'});
    if(!r.ok)return;
    const list=(((await r.json())||{}).accounts)||[];
    sel.innerHTML='<option value="">Eigene SMTP-Zugangsdaten (Felder unten)</option>'
      +list.map(a=>'<option value="'+eh(a.id)+'">'+eh(a.label||a.email||a.id)+(a.email?' – '+eh(a.email):'')+' ('+(a.visibility==='public'?'büroweit':'privat')+')</option>').join('');
    if(saved&&![...sel.options].some(o=>o.value===saved))sel.insertAdjacentHTML('beforeend','<option value="'+eh(saved)+'">Gespeichertes Konto (nicht mehr sichtbar)</option>');
    sel.value=saved||'';
    window.__msMailAccountToggle(sel);
  }catch(_e){}
};

// Links zu den zugehörigen Einstellungsmenüs (Nutzerwunsch: nicht nur Anzeige, auch direkt springen).
function openArea(area){
  try{if(typeof closeModal==='function')closeModal();}catch(_e){}
  try{
    if(area==='ai'&&window.showAISettings)return window.showAISettings();
    if(area==='send'&&window.showGlobalServiceSettings)return window.showGlobalServiceSettings();
    if(area==='maps'&&window.openMapSettingsModal)return window.openMapSettingsModal();
    if(area==='mail'&&window.__adminPanel&&window.__adminPanel.openMailSettingsOnly)return window.__adminPanel.openMailSettingsOnly();
  }catch(_e){}
  T('Das zugehörige Einstellungsmenü konnte nicht geöffnet werden.');
}
window.__msOpenArea=openArea;
const linkBtn=area=>document.getElementById('einMsEinbettHost')?'':`<button type="button" class="btn light" onclick="window.__msOpenArea('${area}')">Im Einstellungsmenü öffnen ↗</button>`;

// Multi-User-Kalender (Nutzerwunsch): eigene + büroweite Kalender-Verbindungen (privat/öffentlich).
// Kein Override-Schalter wie bei den anderen Bereichen (eigenes Verbindungs-/Sichtbarkeitsmodell),
// daher nur Hinweis + Link ins Verwaltungsmenü. Nur online.
window.__msOpenCalendars=function(){
  try{if(typeof closeModal==='function')closeModal();}catch(_e){}
  try{if(window.__adminPanel&&window.__adminPanel.openCalendarConnectionsOnly)return window.__adminPanel.openCalendarConnectionsOnly();
      if(window.__adminPanel&&window.__adminPanel.open)return window.__adminPanel.open();}catch(_e){}
  T('Die Kalender-Verwaltung konnte nicht geöffnet werden.');
};
function calendarCardHTML(){
  /* Vorführung: die Kalender-Attrappe (__calDemoFetch) liefert das Musterkonto - die Karte
     zeigt dieselbe Verwaltung wie online statt des Lokal-Hinweises. */
  if(!window.__wieOnline())return `<div class="ms-card"><h4>Kalender, Aufgaben &amp; Kontakte</h4><p class="ms-note">Die Online-Synchronisation von Kalendern, Aufgaben und Kontakten (Nextcloud/Google/Microsoft/CalDAV) wirkt nur im Online-Modus. Im lokalen Modus bleibt das Adressverzeichnis die Excel-Grundlage.</p></div>`;
  const u=window.__currentUser||{};const can=!!(u.isAdmin||u.canManageCalendarConnections);
  const note=can
    ?'Verbinden Sie eigene Konten für Kalender, Aufgaben <strong>und Kontakte</strong> und stellen Sie jede Verbindung auf <strong>Privat</strong> (nur Sie) oder <strong>Öffentlich</strong> (büroweit). Büroweite Verbindungen gibt der Admin vor.'
    :'Verbindungen werden büroweit vom Admin verwaltet.';
  /* Eingebettet im Einstellungsmenü steht die Verwaltung direkt darunter - der Verweis wäre
     ein Leerlauf auf sich selbst (und führte in den abgelösten Einzeldialog). */
  const eingebettet=!!document.getElementById('einKalKarte');
  /* Die Kontakt-Import-Ablage ist am 28.08.2026 in den Abschnitt „Zugaenge & Pruefung" des
     Kalender-Bausteins gewandert. Diese Karte hier zeigt sie nur noch, wo es diesen Baustein
     NICHT gibt - sonst stuende sie zweimal auf derselben Seite. */
  const link=can?`<div class="button-row" style="margin-top:8px">${eingebettet?'':`<button type="button" class="btn light" onclick="window.__msOpenCalendars()">Kalender, Aufgaben &amp; Kontakte öffnen ↗</button><button type="button" class="btn light" onclick="window.__openContactImports&&window.__openContactImports()">Kontakt-Import-Ablage ↗</button>`}</div>`:'';
  return `<div class="ms-card"><h4>Kalender, Aufgaben &amp; Kontakte <span class="ms-src admin">· mehrere möglich</span></h4><p class="ms-note">${note}</p>${link}</div>`;
}

// ===== Kontakt-Import-Ablage (Nutzerwunsch): synchronisierte Online-Kontakte gezielt übernehmen =====
/* Die Ablage ist ein UNTERdialog des Adressbuchs (der Einstieg „↧ Online-Kontakte importieren" sitzt
   dort, s. showImportedAddressbook ~11733). Deshalb über das bestehende __baBack-Muster (~48013): der
   EINE globale „Schließen"-Knopf der Modal-Fußzeile führt zurück ins Adressbuch statt alles zuzuklappen
   (Nutzerwunsch). Der frühere zweite „Schließen"-Knopf in der Aktionszeile ist entfallen – die Fußzeile
   bringt ihn ohnehin mit (statisches Modal-Markup ~2548).
   __baBack ist EIN-SCHUSS (der Wrapper setzt ihn vor dem Aufruf auf null), darum bei jedem Öffnen neu
   setzen – auch beim Öffnen aus dem Kalender-Dialog nach „Jetzt synchronisieren" (~28121/28137). */
/* ---------- Demo-Modus (Nutzerentscheid 30.08.2026): Kontakt-Sync-Attrappe ----------
   Die Vorführung zeigt den Online-Modus - Import-Ablage, Synchronisation und Online-Export
   gehören dazu. Der Fänger unten beantwortet in der Demo NUR die Ablage-/Sync-/Export-Wege
   (/api/office-contacts/imports*, /sources, /export) aus einem RAM-Bestand; alle übrigen
   Aufrufe laufen unverändert zum Server. „In Bürokontakte übernehmen" trägt den Kontakt
   über den vorhandenen vCard-Weg (__baImportBueroContacts) wirklich ins RAM-Adressbuch ein. */
window.__ciDemoStore=null;
function ciDemoStore(){
  if(window.__ciDemoStore)return window.__ciDemoStore;
  window.__ciDemoStore={naechste:10,nachschub:false,verworfen:[],offen:[
    {id:'ci1',data:{institution:'Zahnarztpraxis Dr. Sommer',title:'Dr.',firstName:'Julia',lastName:'Sommer',role:'Zahnärztin',email:'praxis@dr-sommer.example.de',phone:'01234/330550',postal:'12345',city:'Musterstadt'}},
    {id:'ci2',data:{institution:'Rechtsanwaltskanzlei Winter & Kollegen',firstName:'Thomas',lastName:'Winter',role:'Rechtsanwalt',email:'kanzlei@winter-kollegen.example.de',phone:'01234/220440',postal:'12345',city:'Musterstadt'}},
    {id:'ci3',data:{firstName:'Marek',lastName:'Nowak',role:'Bruder von Frau Nowak',email:'marek.nowak@example.de',mobile:'0171/5554433',city:'Musterstadt'}}
  ]};
  return window.__ciDemoStore;
}
window.__ciDemoFetch=function(url,init){
  const antwort=(obj,status)=>new Response(JSON.stringify(obj),{status:status||200,headers:{'Content-Type':'application/json'}});
  const methode=String((init&&init.method)||'GET').toUpperCase();
  const qi=String(url).indexOf('?'),pfad=qi<0?String(url):String(url).slice(0,qi);
  const st=ciDemoStore();
  /* Dieselbe Verbindung wie die Kalender-Attrappe (id 'demo-conn') - wurde sie dort
     entfernt, darf sie hier nicht weiter angeboten werden. */
  if(pfad==='/api/office-contacts/sources')return antwort({sources:(window.__calDemoStore&&window.__calDemoStore.entfernt)?[]:[{connectionId:'demo-conn',displayName:'Musterkonto (Vorführung)',addressbooks:[{remoteId:'',name:'Kontakte'},{remoteId:'beruf',name:'Ordner Beruf'}]}]});
  if(pfad==='/api/office-contacts/imports'&&methode==='GET'){
    const verworfene=qi>=0&&String(url).slice(qi).indexOf('status=dismissed')>=0;
    return antwort({imports:verworfene?st.verworfen:st.offen});
  }
  if(pfad==='/api/office-contacts/imports/sync'){
    let neu=0;
    if(!st.nachschub){st.nachschub=true;neu=1;st.offen.push({id:'ci'+(st.naechste++),data:{institution:'Betreuungsverein Musterstadt e.V.',firstName:'Anja',lastName:'Herbst',role:'Querschnittsarbeit',email:'a.herbst@btv-musterstadt.example.de',phone:'01234/110220',postal:'12345',city:'Musterstadt'}});}
    return antwort({ok:true,added:neu,errors:[]});
  }
  const m=pfad.match(/^\/api\/office-contacts\/imports\/([^/]+)\/(move|dismiss|restore)$/);
  if(m){
    const id=decodeURIComponent(m[1]);
    if(m[2]==='restore'){
      const i=st.verworfen.findIndex(x=>x.id===id);
      if(i>=0)st.offen.push(st.verworfen.splice(i,1)[0]);
      return antwort({ok:true});
    }
    const i=st.offen.findIndex(x=>x.id===id);
    if(i<0)return antwort({error:'Kontakt nicht gefunden.'},404);
    const eintrag=st.offen.splice(i,1)[0];
    if(m[2]==='dismiss'){st.verworfen.push(eintrag);return antwort({ok:true});}
    let ziel='case';try{ziel=(JSON.parse((init&&init.body)||'{}').target)||'case';}catch(_e){}
    if(ziel==='office'&&typeof window.__baImportBueroContacts==='function'){
      try{Promise.resolve(window.__baImportBueroContacts([Object.assign({status:'Aktiv'},eintrag.data)])).catch(()=>{});}catch(_e){}
    }
    return antwort({ok:true});
  }
  if(pfad==='/api/office-contacts/export'){
    let anzahl=0;
    try{const b=JSON.parse((init&&init.body)||'{}');anzahl=Array.isArray(b.contactIds)?b.contactIds.length:0;
      if(!anzahl){const rows=typeof window.__baCollectRows==='function'?window.__baCollectRows():[];anzahl=Array.isArray(rows)&&rows.length?rows.length:8;}
    }catch(_e){anzahl=8;}
    return antwort({ok:true,exported:anzahl,skipped:0,errors:[]});
  }
  return null; /* alle übrigen office-contacts-Wege unverändert (laufen wie bisher ins Leere/403) */
};
/* ---------- Demo-Modus (Vollausbau 30.08.): Kalender-Verbindungs-Attrappe ----------
   EIN fiktives Musterkonto - bewusst mit derselben connectionId 'demo-conn' und denselben
   Adressbüchern wie die Kontakt-Attrappe oben, damit Kontakt-Export und Kontakt-Sync des
   Dialogs nahtlos über __ciDemoFetch laufen. Verwaltet wird nur der RAM-Bestand; ein
   Neuladen stellt das Musterkonto wieder her. */
function calDemoStore(){
  if(window.__calDemoStore)return window.__calDemoStore;
  window.__calDemoStore={verbindung:{
    id:'demo-conn',provider:'nextcloud',displayName:'Musterkonto (Vorführung)',enabled:true,
    accountLabel:'demo@musterkonto.example.de',username:'demo',hasPassword:true,hasClientCredentials:false,
    authorized:true,calendarUrl:'https://dav.musterkonto.example.de/calendars/demo/',todoUrl:'https://dav.musterkonto.example.de/calendars/demo/aufgaben/',
    calendarId:'',taskListId:'',scope:'personal',ownerUserId:null,visibility:'public',contactsSyncMode:'manual',
    deadlineExport:false,taskStatusOpen:'',taskStatusDone:'',icalUrl:'',hasWebhookSecret:false,updatedAt:new Date().toISOString(),
    calendars:[
      {id:'cal-demo-1',kind:'event',remoteId:'termine',name:'Termine Büro',color:'#2f6fb0',selected:true,position:0},
      {id:'cal-demo-2',kind:'event',remoteId:'privat',name:'Privat',color:'#1f7a3d',selected:false,position:1},
      {id:'cal-demo-3',kind:'task',remoteId:'aufgaben',name:'Aufgaben Büro',color:'#b5711f',selected:true,position:2}
    ],
    addressbooks:[
      {id:'ab-demo-1',kind:'contact',remoteId:'',name:'Kontakte',selected:true,position:0},
      {id:'ab-demo-2',kind:'contact',remoteId:'beruf',name:'Ordner Beruf',selected:false,position:1}
    ]
  }};
  return window.__calDemoStore;
}
window.__calDemoFetch=function(url,init){
  const antwort=(obj,status)=>new Response(JSON.stringify(obj),{status:status||200,headers:{'Content-Type':'application/json'}});
  const methode=String((init&&init.method)||'GET').toUpperCase();
  const qi=String(url).indexOf('?'),pfad=qi<0?String(url):String(url).slice(0,qi);
  const st=calDemoStore(),v=st.verbindung;
  const pub=()=>Object.assign({},v,{calendars:v.calendars.filter(c=>c.kind!=='contact'),addressbooks:v.addressbooks,canManage:true});
  if(pfad==='/api/calendar/connections')return antwort({connections:(v.enabled&&!st.entfernt)?[{id:v.id,provider:v.provider,displayName:v.displayName,calendars:v.calendars.filter(c=>c.selected)}]:[]});
  if(pfad==='/api/admin/calendar-connections'&&methode==='GET')return antwort({connections:st.entfernt?[]:[pub()]});
  if(pfad==='/api/admin/calendar-connections'&&methode==='POST')return antwort({error:'In der Vorführung lassen sich keine echten Konten verbinden.'},400);
  const m=pfad.match(/^\/api\/admin\/calendar-connections\/([^/]+)(?:\/(.+))?$/);
  if(!m)return null;
  if(st.entfernt||decodeURIComponent(m[1])!==v.id)return antwort({error:'Verbindung nicht gefunden.'},404);
  const rest=m[2]||'';
  let body={};try{body=JSON.parse((init&&init.body)||'{}');}catch(_e){}
  if(!rest&&methode==='PUT'){
    if('enabled' in body)v.enabled=body.enabled!==false;
    if('visibility' in body)v.visibility=body.visibility==='private'?'private':'public';
    if('deadlineExport' in body)v.deadlineExport=body.deadlineExport===true;
    v.updatedAt=new Date().toISOString();
    return antwort({connection:pub()});
  }
  /* NICHT den Speicher wegwerfen: calDemoStore() ist ein Lazy-Getter - ein =null wäre ein
     Neu-Seed, kein Löschen (die Verbindung stand sofort wieder da, während der Toast
     „entfernt" meldete). Stattdessen ein Entfernt-Merkmal im RAM; ein Neuladen stellt das
     Musterkonto ohnehin wieder her. Merksatz für alle Attrappen mit Lazy-Getter. */
  if(!rest&&methode==='DELETE'){st.entfernt=true;v.enabled=false;return antwort({ok:true});}
  if(rest==='test')return antwort({ok:true,displayName:v.displayName});
  if(rest==='available-calendars')return antwort({calendars:v.calendars.filter(c=>c.kind==='event'),taskLists:v.calendars.filter(c=>c.kind==='task')});
  if(rest==='calendars'&&methode==='PUT'){
    const ids=new Set(body.selectedIds||[]);
    v.calendars.forEach(c=>{c.selected=ids.has(c.id);if(body.colors&&body.colors[c.id])c.color=body.colors[c.id];});
    return antwort({connection:pub()});
  }
  if(rest==='available-addressbooks')return antwort({addressbooks:v.addressbooks});
  if(rest==='addressbooks'&&methode==='PUT'){
    const ids=new Set(body.selectedIds||[]);
    v.addressbooks.forEach(a=>{a.selected=ids.has(a.id);});
    if('contactsSyncMode' in body)v.contactsSyncMode=body.contactsSyncMode;
    return antwort({connection:pub()});
  }
  if(rest==='sync-contacts')return window.__ciDemoFetch('/api/office-contacts/imports/sync',{method:'POST'});
  return antwort({ok:true});
};
/* ---------- Demo-Modus (Vollausbau 30.08.): Datei-Explorer-Attrappe (NUR-LESE-Listing) ----------
   Je Demofall die 13 Register-Ordner der Fallakte (Wortlaut wie die Server-Taxonomie) mit
   wenigen fallpassenden fiktiven Dateinamen - OHNE Dateiinhalte (/files/... antwortet 404
   mit Vorführ-Hinweis, Schreibrouten 403 „schreibgeschützt"). GET /api/cases beantwortet der
   Fänger in der Demo gleich mit (aus der RAM-Registry) - das versorgt nebenbei alle
   Fallliste-Leser, die bisher still in die 403 liefen. */
function dokDemoStore(){
  if(window.__dokDemoStore)return window.__dokDemoStore;
  const REGISTER=['00 - Eingang','01 - Stammdaten','02 - Kerndokumente','03 - Behörden & Gerichte','04 - Gesundheit & Pflege','05 - Finanzen','06 - Versicherungen','07 - Arbeit & Alltagsstruktur','08 - Unterkunft & Aufenthalt','09 - Persönliches','10 - Berichte & Rechnungslegung','11 - Betreuungsführung','12 - Abschluss & Herausgabe'];
  /* Je Fall ein voller Aktensatz über alle Register (Nutzerfund 30.08.: „kaum Dateien").
     [Registernummer, Dateiname, Größe, Seiten] - die Namen greifen die Fallgeschichte auf. */
  const GEMEINSAM=[[1,'Stammdatenblatt.pdf',72400,2],[2,'Bestellungsurkunde Betreuer.pdf',96800,2],
    [2,'Betreuerausweis.pdf',54200,1],[11,'Betreuungsverlauf (Auszug).pdf',148600,5],
    [0,'Posteingang Woche 34.pdf',63100,2]];
  const DATEIEN=[
    [/Auerbach/,[[8,'Heimvertrag Seniorenresidenz Rheinblick.pdf',412608,6],[3,'Erinnerung Jahresbericht Amtsgericht.pdf',88210,1],
      [4,'Medikationsplan.pdf',45900,1],[10,'Rechnungslegung Vorjahr.pdf',612330,14],[4,'Pflegegutachten Medizinischer Dienst.pdf',238400,9],
      [4,'Pflegebericht Seniorenresidenz.pdf',86300,3],[5,'Kontoauszug Betreuungskonto Q3.pdf',184320,4],
      [5,'Rechnung Sanitätshaus Rollator.pdf',74110,1],[6,'Versicherungsschein Sterbevorsorge.pdf',112700,3],
      [8,'Entgeltanpassung Heim.pdf',102400,2],[9,'Patientenverfügung (Kopie).pdf',96400,3],[10,'Jahresbericht Vorjahr.pdf',421000,11]]],
    [/Kilic/,[[3,'Bescheid Jobcenter Bürgergeld 2026.pdf',96010,3],[4,'Entlassbrief Klinikum Musterstadt.pdf',132000,4],
      [8,'Mietvertrag Wohnbau Musterstadt.pdf',287400,9],[3,'Mitwirkungsschreiben Jobcenter.pdf',88700,2],
      [4,'Soziotherapie Bewilligung.pdf',74300,2],[4,'Terminplan Depotmedikation.pdf',41200,1],
      [5,'Ratenzahlungsvereinbarung Stadtwerke.pdf',63800,2],[5,'Kontoauszug Betreuungskonto Q3.pdf',162400,4],
      [7,'Eingliederungsvereinbarung.pdf',118900,4],[9,'Schwerbehindertenausweis (Kopie).pdf',48200,1],[10,'Jahresbericht Vorjahr.pdf',388000,10]]],
    [/Nowak/,[[5,'Nebenkostenabrechnung 2025.pdf',153200,4],[3,'Wohngeldbescheid.pdf',80200,2],
      [4,'Befundbericht MS-Ambulanz.pdf',91800,3],[4,'Pflegebericht Sonnenschein.pdf',64500,2],
      [4,'Verordnung Krankengymnastik.pdf',38400,1],[5,'Kontoauszug Betreuungskonto Q3.pdf',171200,4],
      [5,'Erbschein (Kopie).pdf',126800,3],[6,'Hausratversicherung Police.pdf',94300,3],
      [8,'Mietvertrag Wohnbau.pdf',248600,8],[10,'Vergütungsantrag Q2.pdf',146200,4],[10,'Jahresbericht Vorjahr.pdf',402100,11]]],
    [/Rothenberg/,[[3,'Beschluss Verlängerung der Betreuung.pdf',112000,2],[7,'Gesamtplan Eingliederungshilfe.pdf',204800,11],
      [5,'Barbetrag Quartalsabrechnung.pdf',54600,2],[3,'Einladung Gesamtplankonferenz.pdf',77300,2],
      [4,'Laborbefund Hausarztpraxis.pdf',68400,2],[4,'Medikationsplan.pdf',44100,1],
      [5,'Kontoauszug Betreuungskonto Q3.pdf',158900,4],[5,'Sammelrechnung Apotheke.pdf',38400,1],
      [8,'Wohn- und Betreuungsvertrag Lindenhof.pdf',263500,9],[8,'Willkommensmappe Wohnverbund.pdf',210000,8],
      [10,'Jahresbericht Vorjahr.pdf',377400,10]]],
    [/Weidmann/,[[7,'Werkstattvertrag WfbM Musterwerkstätten.pdf',176300,7],[3,'Anforderung Kindergeld-Nachweis.pdf',58200,1],
      [5,'Rechnung Brille Optik Sehklar.pdf',52300,1],[3,'Bescheid Grundsicherung.pdf',92600,3],
      [4,'Entwicklungsbericht Begleitender Dienst.pdf',134700,5],[4,'Attest Facharzt.pdf',42800,1],
      [5,'Lohnabrechnung Werkstatt.pdf',48770,1],[5,'Kontoauszug Betreuungskonto Q3.pdf',149300,4],
      [7,'Förderplan Werkstatt.pdf',158200,6],[9,'Sozialbericht Elternhaus.pdf',88900,3],[10,'Jahresbericht Vorjahr.pdf',364800,10]]]
  ];
  const jetzt=new Date().toISOString();
  const folders=[],files=[],wv=[];
  let fId=0,dId=0;
  const fallOrdner={};
  (window.caseRegistry||[]).forEach(function(r){
    fallOrdner[r.id]={};
    REGISTER.forEach(function(name,i){
      const id='dok-demo-f'+(++fId);
      fallOrdner[r.id][i]=id;
      /* parentId MUSS '' sein, nicht null: kinderVon() vergleicht strikt gegen (pid||'') -
         mit null bliebe der ganze Baum leer (adversariale Prüfrunde 30.08.). */
      folders.push({id:id,area:'case',caseId:r.id,parentId:'',name:name,sortOrder:i,createdAt:jetzt});
    });
    const satz=DATEIEN.find(function(e){return e[0].test(String(r.label||''));});
    (satz?satz[1].concat(GEMEINSAM):[]).forEach(function(d){
      files.push({id:'dok-demo-d'+(++dId),area:'case',caseId:r.id,folderId:fallOrdner[r.id][d[0]],name:d[1],
        mimeType:'application/pdf',size:d[2],pages:d[3],sha256:'',ocrStatus:'none',tags:'',note:'',
        resubmitAt:'',resubmitNote:'',deletedAt:null,deletedFrom:null,createdAt:jetzt,updatedAt:jetzt,
        visibility:'standard',artifactKind:'',managed:false,annotations:0});
    });
  });
  ['Vorlagen','Organisation'].forEach(function(name,i){
    folders.push({id:'dok-demo-office'+(i+1),area:'office',caseId:null,parentId:'',name:name,sortOrder:i,createdAt:jetzt});
  });
  files.push({id:'dok-demo-d'+(++dId),area:'office',caseId:null,folderId:'dok-demo-office1',name:'Briefkopf Betreuungsbüro Mustermensch.pdf',
    mimeType:'application/pdf',size:98400,pages:1,sha256:'',ocrStatus:'none',tags:'',note:'',resubmitAt:'',resubmitNote:'',
    deletedAt:null,deletedFrom:null,createdAt:jetzt,updatedAt:jetzt,visibility:'standard',artifactKind:'',managed:false,annotations:0});
  const inTagen=function(n){return new Date(Date.now()+n*86400000).toISOString().slice(0,10);};
  const erste=(window.caseRegistry||[])[0],dritte=(window.caseRegistry||[])[2];
  if(erste)wv.push({id:'dok-demo-wv1',name:'Erinnerung Jahresbericht Amtsgericht.pdf',area:'case',caseId:erste.id,folderId:(fallOrdner[erste.id]||{})[3]||'',datum:inTagen(7),notiz:'Jahresbericht vorbereiten',faellig:false,ort:erste.label});
  if(dritte)wv.push({id:'dok-demo-wv2',name:'Nebenkostenabrechnung 2025.pdf',area:'case',caseId:dritte.id,folderId:(fallOrdner[dritte.id]||{})[5]||'',datum:inTagen(14),notiz:'Belegeinsicht wahrnehmen',faellig:false,ort:dritte.label});
  window.__dokDemoStore={folders:folders,files:files,wiedervorlagen:wv};
  return window.__dokDemoStore;
}
/* Baut ein gültiges, mehrseitiges Vorführ-PDF zu einer Beispieldatei. Ergebnis wird je
   Datei gemerkt - das Blättern soll nicht bei jeder Seite neu rechnen. */
const dokDemoPdfCache={};
async function dokDemoPdf(datei){
  if(dokDemoPdfCache[datei.id])return dokDemoPdfCache[datei.id];
  const lib=window.PDFLib||window['pdf-lib'];
  if(!lib||!lib.PDFDocument)throw new Error('pdf-lib fehlt');
  const doc=await lib.PDFDocument.create();
  const font=await doc.embedFont(lib.StandardFonts.Helvetica);
  /* Bewusst OHNE color-Angaben: Die eingebettete pdf-lib lehnt sie in der Prüfumgebung ab
     (jede Farbe, auch rgb(0,0,0)); ohne Angabe zeichnet sie schwarz - für ein Platzhalter-
     Dokument genau richtig und garantiert lauffähig. */
  const fett=await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const seiten=Math.max(1,Math.min(20,Number(datei.pages)||1));
  const fall=datei.caseId?String(datei.caseId).split('|')[0].replace(/^name:/,''):'Büroorganisation';
  for(let i=1;i<=seiten;i++){
    /* addPage OHNE Argument: die minifizierte pdf-lib lehnt sowohl [595,842] als auch ein
       explizites undefined ab (geprüft). Die Maße kommen deshalb von der erzeugten Seite,
       alle Positionen rechnen relativ - so passt es unabhängig vom Standardformat. */
    const seite=doc.addPage();
    const gr=seite.getSize(), breite=gr.width, hoehe=gr.height, rand=56;
    seite.drawText('Betreuungsbüro Mustermensch',{x:rand,y:hoehe-56,size:11,font:font});
    seite.drawText(String(datei.name||'Dokument').replace(/\.pdf$/i,''),{x:rand,y:hoehe-90,size:16,font:fett});
    seite.drawText('Vorführbetrieb – fiktives Beispieldokument',{x:rand,y:hoehe-112,size:10,font:font});
    /* Trennlinie entfällt: drawLine verlangt ein Objekt {x,y}, dessen Prüfung dieselbe
       Eigenart trifft wie die Farbprüfung. Für ein Platzhalter-Dokument verzichtbar. */
    const zeilen=[
      'Dieses Dokument gehört zur Vorführung der Betreuungssoftware.',
      'Es enthält keine echten Daten und ist nicht zur Verwendung bestimmt.',
      '',
      'Zugeordnet: '+fall,
      'Seite '+i+' von '+seiten,
      '',
      'Im Echtbetrieb steht an dieser Stelle das eingescannte oder erzeugte',
      'Dokument – seitenweise lesbar, mit Volltextsuche, Anmerkungen und',
      'Unterschriftsfeldern. Die Bedienung ringsherum ist dieselbe wie hier.'
    ];
    let y=hoehe-158;
    for(const z of zeilen){ if(z)seite.drawText(z,{x:rand,y:y,size:11,font:font}); y-=18; }
    seite.drawText('Seite '+i+'/'+seiten,{x:breite-105,y:44,size:9,font:font});
  }
  const bytes=await doc.save();
  dokDemoPdfCache[datei.id]=bytes;
  return bytes;
}
window.__dokDemoFetch=function(url,init){
  const antwort=(obj,status)=>new Response(JSON.stringify(obj),{status:status||200,headers:{'Content-Type':'application/json'}});
  const methode=String((init&&init.method)||'GET').toUpperCase();
  const qi=String(url).indexOf('?'),pfad=qi<0?String(url):String(url).slice(0,qi),q={};
  if(qi>=0)String(url).slice(qi+1).split('&').forEach(t=>{const e=t.split('=');q[decodeURIComponent(e[0])]=decodeURIComponent(e[1]||'');});
  if(pfad==='/api/cases'&&methode==='GET')return antwort({cases:(window.caseRegistry||[]).map(r=>({id:r.id,label:r.label,fileNumber:r.fileNumber||'',archived:false}))});
  if(pfad.indexOf('/api/documents')!==0)return null;
  const st=dokDemoStore();
  const imBereich=(x)=>{
    const area=q.area||'office';
    if(String(x.area)!==area)return false;
    if(area==='case')return String(x.caseId)===String(q.caseId||'');
    return true;
  };
  /* REIHENFOLGE: erst der Schreib-Riegel, dann der Datei-Inhalt. Andersherum bekam JEDER
     Schreibversuch an einer Datei (umbenennen, verschieben, löschen) die Meldung „kein
     Dateiinhalt hinterlegt" statt „schreibgeschützt" - und der Posteingang machte daraus
     sogar „Diese Funktion erscheint nach dem nächsten Server-Neustart." */
  /* AUSNAHME vor dem Schreib-Riegel: /files/zip ist trotz POST ein LESEweg (Server:
     requireViewDocuments) - „schreibgeschützt" wäre dort die falsche Auskunft. */
  if(pfad==='/api/documents/files/zip')return antwort({error:'Vorführung: Für die Beispieldateien ist kein Dateiinhalt hinterlegt - ein Herunterladen als ZIP gibt es hier nicht.'},404);
  if(methode!=='GET'&&pfad!=='/api/documents/prefs')return antwort({error:'Vorführung: Der Dokumentenspeicher ist schreibgeschützt.'},403);
  /* Echter PDF-Inhalt statt Fehlmeldung (Nutzerfund 30.08.: „die Leseansicht funktioniert
     nicht, alle Beispieldateien sind leer"). pdf-lib liegt in dieser Datei eingebettet vor -
     die Attrappe baut daraus ein mehrseitiges Vorführdokument mit dem Dateinamen, dem Fall
     und einem sichtbaren Vorführhinweis. Damit zeigt die Leseansicht echte Seiten, das
     Blättern funktioniert, und ein Herunterladen liefert eine gültige Datei. */
  const dateiTreffer=pfad.match(/^\/api\/documents\/files\/([^/]+)$/);
  if(dateiTreffer){
    const datei=st.files.find(f=>String(f.id)===decodeURIComponent(dateiTreffer[1]));
    if(!datei)return antwort({error:'Vorführung: Datei nicht gefunden.'},404);
    /* Promise<Response>: Der fetch-Wrapper reicht den Rückgabewert durch Promise.resolve -
       ein Promise löst sich dort korrekt auf. Der Fänger selbst bleibt SYNCHRON, sonst wäre
       sein Rückgabewert immer truthy und er verschluckte auch fremde Wege. */
    return dokDemoPdf(datei)
      .then(bytes=>new Response(bytes,{status:200,headers:{'Content-Type':'application/pdf','X-Filename':datei.name}}))
      .catch(()=>antwort({error:'Vorführung: Für diese Beispieldatei ließ sich kein Inhalt erzeugen.'},404));
  }
  if(pfad.indexOf('/api/documents/files/')===0)return antwort({error:'Vorführung: Für die Beispieldateien ist kein Dateiinhalt hinterlegt.'},404);
  if(pfad==='/api/documents/config')return antwort({defaultDir:'',storageRoot:'(Vorführung – RAM)',baseDir:'(Vorführung – RAM)',legacyLocations:[],caseDirs:{},autoOcr:false,tags:[],trashDays:30,scanEingang:{an:false,ordner:'',ziel:{art:'inbox'},status:''},eigeneFaelle:null,managementAvailable:false});
  if(pfad==='/api/documents/prefs')return methode==='GET'?antwort({prefs:{}}):antwort({ok:true});
  if(pfad==='/api/documents/tree'){
    const ordner=st.folders.filter(imBereich);
    const zaehler={};
    st.files.filter(imBereich).forEach(f=>{zaehler[f.folderId]=(zaehler[f.folderId]||0)+1;});
    return antwort({folders:ordner,fileCounts:zaehler,trashCount:0});
  }
  if(pfad==='/api/documents/list'){
    /* Der echte Server filtert IMMER auf folder_id - auch auf den LEEREN Wert (Wurzel).
       Ohne das zeigte „(Hauptordner)" den Zähler 0, listete daneben aber alle Dateien des
       Falls (adversariale Prüfrunde 30.08.). */
    const ordner=String(q.folderId||'');
    return antwort({files:st.files.filter(imBereich).filter(f=>String(f.folderId||'')===ordner)});
  }
  if(pfad==='/api/documents/trash')return antwort({files:[]});
  if(pfad==='/api/documents/mounts')return antwort({mounts:[],verwalten:false});
  if(pfad==='/api/documents/wiedervorlagen')return antwort({eintraege:st.wiedervorlagen});
  if(pfad==='/api/documents/ordner-statistik'){
    const stat={};
    st.files.filter(imBereich).forEach(f=>{const e=stat[f.folderId]=stat[f.folderId]||{n:0,bytes:0};e.n++;e.bytes+=Number(f.size)||0;});
    return antwort({stat:stat});
  }
  if(pfad==='/api/documents/aktivitaet')return antwort({eintraege:[]});
  if(pfad==='/api/documents/speicher'){
    const bereiche=(window.caseRegistry||[]).map(r=>{
      const eigene=st.files.filter(f=>f.area==='case'&&String(f.caseId)===String(r.id));
      return {area:'case',caseId:r.id,label:r.label,archiviert:false,anzahl:eigene.length,bytes:eigene.reduce((a,f)=>a+(Number(f.size)||0),0)};
    });
    const office=st.files.filter(f=>f.area==='office');
    bereiche.unshift({area:'office',caseId:null,label:'Büroorganisation',archiviert:false,anzahl:office.length,bytes:office.reduce((a,f)=>a+(Number(f.size)||0),0)});
    return antwort({platte:null,bereiche:bereiche,papierkorb:{anzahl:0,bytes:0}});
  }
  if(pfad==='/api/documents/ocr-ausstehend')return antwort({files:[]});
  if(pfad==='/api/documents/search'){
    const wort=String(q.q||'').toLowerCase();
    const nameHits=wort?st.files.filter(imBereich).filter(f=>String(f.name).toLowerCase().includes(wort)):[];
    return antwort({hits:[],nameHits:nameHits,skipped:[],fts:false});
  }
  if(pfad==='/api/documents/ordner-dateien'){
    const liste=st.files.filter(imBereich).map(f=>({id:f.id,name:f.name,mimeType:f.mimeType,size:f.size,sha256:'',updatedAt:f.updatedAt,pfad:'',available:false}));
    return antwort({files:liste,expectedCount:liste.length,missingCount:liste.length});
  }
  if(pfad==='/api/documents/webdav-zugang')return antwort({pfad:'/webdav/',username:'',tokens:[]});
  if(pfad==='/api/documents/backup-health')return antwort({error:'Den Zustand der Gesamtsicherung dürfen ausschließlich Administratoren einsehen.'},403);
  if(pfad==='/api/documents/backup-jobs')return antwort({error:'Sicherungs-Zeitpläne dürfen ausschließlich Administratoren einsehen.'},403);
  if(pfad==='/api/documents/import-jobs'||pfad==='/api/documents/pair-jobs')return antwort({verwalten:false,jobs:[]});
  if(pfad==='/api/documents/maintenance-plans')return antwort({plans:[]});
  /* KEIN wohlwollendes {ok:true} als Auffangnetz (adversariale Prüfrunde 30.08.): Wege wie
     /falluebergabe-zip liefern im Echtbetrieb eine DATEI. Ein 200 mit JSON-Rumpf ließe die
     Oberfläche Erfolg melden und eine unbrauchbare Datei speichern - schlimmer als ein
     ehrlicher Fehler. Unbekannte Wege enden deshalb sichtbar. */
  return antwort({error:'Vorführung: Diese Serverfunktion des Dokumentenspeichers ist im Vorführbetrieb nicht hinterlegt.'},404);
};
/* ---------- Demo-Modus (Nutzerentscheid 30.08.2026): Verwaltungs-Attrappe ----------
   Die Vorführung zeigt seit der Angleichung ALLE Einstellungsbereiche. Sieben davon holen
   ihre Daten aus Admin-Routen, die der Server für Demo-Sitzungen sperrt - ohne diese
   Attrappe zeigten sie Fehler statt Inhalt. Alles nur im RAM, alles fiktiv, Schreibwege
   antworten wohlwollend, ohne etwas zu verändern. */
function admDemoStore(){
  if(window.__admDemoStore)return window.__admDemoStore;
  const tage=(n)=>new Date(Date.now()-n*86400000).toISOString().slice(0,19).replace('T',' ');
  const rechte={online:{},lokal:{}};
  const nutzer=(id,username,name,vorname,nachname,rolle,admin)=>({
    id:id,username:username,displayName:name,firstName:vorname,lastName:nachname,salutation:'',
    email:(username.toLowerCase()+'@betreuungsbuero-mustermensch.de'),phone:'01234/567890',mobile:'',
    jobTitle:rolle,initials:(vorname[0]||'')+(nachname[0]||''),maKennung:'',joinedAt:'',leftAt:'',notes:'',
    active:true,istBetreuer:rolle.indexOf('Betreu')>=0,calendarColor:'',themePreference:'system',
    themeScheduleEnabled:false,allowLocal:false,allowOnline:false,isAdmin:!!admin,allowModeSwitch:false,
    permissions:rechte,allowCaseManagement:!!admin,canViewCases:true,canEditCases:true,canViewDocuments:true
  });
  window.__admDemoStore={
    nutzer:[
      nutzer(9001,'DemoAdmin1','Demo-Admin 1','Max','Mustermensch','Bürole itung / Rechtlicher Betreuer',true),
      nutzer(9002,'Demo1','Demo 1','Mia','Musterfrau','Rechtliche Betreuerin',false),
      nutzer(9003,'Demo2','Demo 2','Jan','Beispielsohn','Verwaltung',false)
    ],
    smtp:{host:'smtp.betreuungsbuero-mustermensch.de',port:587,secure:false,username:'post@betreuungsbuero-mustermensch.de',
      fromName:'Betreuungsbüro Mustermensch',fromAddress:'post@betreuungsbuero-mustermensch.de',hasPassword:true,replyTo:''},
    audit:[
      {id:1,ts:tage(0),username:'Demo-Admin 1',aktion:'Stammdaten geändert',ziel:'Rothenberg, Dieter',detail:'Kontaktdaten',ort:'Vorführung'},
      {id:2,ts:tage(1),username:'Demo 1',aktion:'Dokument erstellt',ziel:'Nowak, Halina',detail:'Jahresbericht',ort:'Vorführung'},
      {id:3,ts:tage(2),username:'Demo-Admin 1',aktion:'Frist angelegt',ziel:'Kilic, Emre',detail:'Weiterbewilligung',ort:'Vorführung'}
    ],
    feedTokens:[{id:'ft-demo',label:'Aufgaben-Feed (Vorführung)',createdAt:tage(30),lastUsedAt:tage(1),revoked:false}],
    syncJournal:[
      {ts:tage(0),action:'kalender-abgleich',local_type:'event',detail:'3 Termine übernommen'},
      {ts:tage(1),action:'kontakt-abgleich',local_type:'contact',detail:'1 neuer Kontakt'}
    ],
    extTokens:[{id:'ext-demo',label:'Formular-Assistent (Vorführung)',createdAt:tage(20),lastUsedAt:tage(2),revoked:false}]
  };
  return window.__admDemoStore;
}
window.__admDemoFetch=function(url,init){
  const antwort=(obj,status)=>new Response(JSON.stringify(obj),{status:status||200,headers:{'Content-Type':'application/json'}});
  const methode=String((init&&init.method)||'GET').toUpperCase();
  const qi=String(url).indexOf('?'),pfad=qi<0?String(url):String(url).slice(0,qi);
  const st=admDemoStore();
  /* Personenregister: dieselbe Quelle wie der Vertretungsplan (bueroLocal.persons). */
  if(pfad==='/api/persons'&&methode==='GET')return antwort({persons:((window.bueroLocal&&window.bueroLocal.persons)||[]).map(function(p){
    return Object.assign({art:'intern',aktiv:true,istBetreuer:false,funktion:'',kennung:''},p,{name:p.name||((p.firstName||'')+' '+(p.lastName||'')).trim()});
  })});
  if(pfad==='/api/persons'&&methode==='POST'){
    let b={};try{b=JSON.parse((init&&init.body)||'{}');}catch(_e){}
    const neu={id:'demo-pers-'+Date.now(),lastName:String(b.lastName||''),name:String(b.lastName||''),art:b.art||'intern',aktiv:true};
    try{(window.bueroLocal.persons=window.bueroLocal.persons||[]).push(neu);if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();}catch(_e){}
    return antwort({person:neu},201);
  }
  if(pfad.indexOf('/api/persons/')===0)return antwort({ok:true});
  if(pfad==='/api/admin/users'&&methode==='GET')return antwort({users:st.nutzer});
  if(pfad.indexOf('/api/admin/users')===0)return antwort({error:'In der Vorführung lassen sich keine Konten anlegen oder ändern.'},400);
  if(pfad==='/api/admin/audit-log')return antwort({entries:st.audit,eintraege:st.audit,gesamt:st.audit.length});
  if(pfad==='/api/admin/send-credentials'&&methode==='GET')return antwort({services:['fax','ebo','post'].map(function(x){
    return {service:x,username:x==='ebo'?'mustermensch@ebo.example.de':'',loginUrl:'',inboxUrl:'',composeUrl:'',hasPassword:x==='ebo'};})});
  if(pfad.indexOf('/api/admin/send-credentials')===0)return antwort({ok:true});
  if(pfad==='/api/admin/local-defaults'&&methode==='GET')return antwort({defaults:{}});
  if(pfad.indexOf('/api/admin/local-defaults')===0)return antwort({ok:true});
  if(pfad==='/api/admin/feed-tokens'&&methode==='GET')return antwort({tokens:st.feedTokens});
  if(pfad.indexOf('/api/admin/feed-tokens')===0)return antwort({error:'In der Vorführung werden keine Zugänge ausgestellt.'},400);
  if(pfad==='/api/admin/sync-journal')return antwort({entries:st.syncJournal});
  if(pfad==='/api/admin/smtp-config'&&methode==='GET')return antwort(Object.assign({ok:true},st.smtp));
  if(pfad==='/api/admin/smtp-config/reveal')return antwort({password:''});
  if(pfad.indexOf('/api/admin/smtp-config')===0)return antwort({ok:true});
  if(pfad==='/api/ext-tokens'&&methode==='GET')return antwort({tokens:st.extTokens});
  if(pfad.indexOf('/api/ext-tokens')===0)return antwort({error:'In der Vorführung werden keine Zugänge ausgestellt.'},400);
  if(pfad==='/api/ext-artifacts'||pfad.indexOf('/api/ext-artifacts')===0)return antwort({artifacts:[],pakete:[]});
  if(pfad==='/api/admin/ai-config'||pfad.indexOf('/api/admin/ai-config')===0)return antwort({providers:{},anbieter:{}});
  if(pfad==='/api/office-profile/logo')return antwort({ok:true});
  return null;
};
(function(){
  const echtesFetch=window.fetch;
  window.fetch=function(input,init){
    try{
      if(window.__demoModus){
        const url=typeof input==='string'?input:String((input&&input.url)||'');
        if(url.indexOf('/api/admin/')===0||url.indexOf('/api/persons')===0
           ||url.indexOf('/api/ext-tokens')===0||url.indexOf('/api/ext-artifacts')===0
           ||url.indexOf('/api/office-profile/logo')===0){
          /* Kalender-Verbindungen haben ihren eigenen Fänger (weiter unten) - der Verwaltungs-
             Fänger gibt für sie null zurück und lässt sie durch. */
          if(url.indexOf('/api/admin/calendar-connections')!==0){
            const demoA=window.__admDemoFetch(url,init||{});
            if(demoA)return Promise.resolve(demoA);
          }
        }
        if(url.indexOf('/api/office-contacts')===0){
          const demo=window.__ciDemoFetch(url,init||{});
          if(demo)return Promise.resolve(demo);
        }
        if(url.indexOf('/api/documents')===0||url==='/api/cases'||url.indexOf('/api/cases?')===0){
          const demoD=window.__dokDemoFetch(url,init||{});
          if(demoD)return Promise.resolve(demoD);
        }
        if(url.indexOf('/api/admin/calendar-connections')===0||url.indexOf('/api/calendar/connections')===0){
          const demoK=window.__calDemoFetch(url,init||{});
          if(demoK)return Promise.resolve(demoK);
        }
        if(url.indexOf('/api/site-profiles')===0&&window.__ofDemoFetch){
          const demoF=window.__ofDemoFetch(url,init||{});
          if(demoF)return Promise.resolve(demoF);
        }
      }
    }catch(_e){}
    return echtesFetch.apply(this,arguments);
  };
})();
window.__openContactImports=async function(){
  if(window.__appMode!=='online'&&!window.__demoModus){if(window.toast)toast('Die Online-Kontakt-Synchronisation ist nur im Online-Modus verfügbar.');return;}
  const modal=document.getElementById('modal');
  window.__baBack=function(){try{if(window.showImportedAddressbook)window.showImportedAddressbook();}catch(_e){}};
  document.getElementById('modalTitle').textContent='Kontakt-Import-Ablage';
  document.getElementById('modalBody').innerHTML='<p>Lade …</p>';
  modal.classList.remove('hidden');
  await window.__renderContactImports();
};
window.__renderContactImports=async function(){
  const body=document.getElementById('modalBody');if(!body)return;
  let imports=[];
  // Umschalter Offene ⟷ Verworfene (Nutzerwunsch): Verwerfen ist kein Löschen – der Sync respektiert
  // 'dismissed' dauerhaft, deshalb braucht es diese Ansicht zum Einsehen + Wiederherstellen.
  const zeigeVerworfene=!!window.__ciShowDismissed;
  try{const res=await fetch('/api/office-contacts/imports'+(zeigeVerworfene?'?status=dismissed':''),{credentials:'same-origin'});const d=await res.json().catch(()=>({}));imports=d.imports||[];}
  catch(_e){body.innerHTML='<p style="color:#b23">Server nicht erreichbar.</p>';return;}
  const cases=(window.__onlineCaseCache&&window.__onlineCaseCache.entries)?[...window.__onlineCaseCache.entries()].map(([id,e])=>({id,label:(e&&e.label)||id})):[];
  const caseOpts=cases.map(c=>`<option value="${escAttr(c.id)}">${esc(c.label)}</option>`).join('');
  const nameOf=(d)=>[d.institution,[d.title,d.firstName,d.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')||d.email||'Kontakt';
  const rows=imports.map(it=>{const d=it.data||{};return `<div class="card" style="margin-bottom:8px;padding:10px 12px">
    <div style="font-weight:600">${esc(nameOf(d))}${zeigeVerworfene?' <span style="font-size:11px;color:#8a6a5c">(verworfen)</span>':''}</div>
    <div style="font-size:12px;color:#7a8790">${esc([d.email,d.mobile||d.phone,[d.postal,d.city].filter(Boolean).join(' ')].filter(Boolean).join(' · '))}</div>
    <div class="button-row" style="margin-top:6px;flex-wrap:wrap">
      ${zeigeVerworfene?`<button type="button" class="btn" onclick="window.__restoreImport('${it.id}')" title="Zurück zu den offenen Kontakten – danach wie gewohnt übernehmen oder erneut verwerfen">Wiederherstellen</button>`:`<button type="button" class="btn" onclick="window.__moveImport('${it.id}','office')">In Bürokontakte</button>
      ${cases.length?`<select id="impCase-${it.id}" style="max-width:220px">${caseOpts}</select><button type="button" class="btn light" onclick="window.__moveImport('${it.id}','case')">In gewählten Fall</button>`:'<span style="font-size:11px;color:#8a97a1">Für „in Fall" bitte zuerst einen Fall laden</span>'}
      <button type="button" class="btn secondary" onclick="window.__dismissImport('${it.id}')">Verwerfen</button>`}
    </div></div>`;}).join('')||(zeigeVerworfene?'<p style="color:#7a8790">Keine verworfenen Kontakte vorhanden.</p>':'<p style="color:#7a8790">Keine offenen Kontakte in der Ablage. Über „Jetzt synchronisieren" neue Kontakte von den Online-Konten laden.</p>');
  /* Konto-/Listen-Auswahl mit Import- und Export-Knopf (Nutzerwunsch: dieselben Möglichkeiten wie im
     Kalender-Dialog). Quellen kommen aus /api/office-contacts/sources - bewusst NICHT aus der
     Admin-Route, die Nicht-Admins mit 403 abweisen würde (s. Kommentar dort). Die Listen stehen je
     Konto in data-books; der Listen-Wähler wird beim Kontowechsel neu gefüllt (__contactIoBooks).
     Ohne Konto (nichts verbunden) bleibt der Block weg und nur „Jetzt synchronisieren" steht da. */
  let quellen=[];
  try{const r=await fetch('/api/office-contacts/sources',{credentials:'same-origin'});const d=await r.json().catch(()=>({}));quellen=d.sources||[];}catch(_e){}
  window.__contactIoSources=quellen;
  /* Getroffene Wahl über das Neu-Zeichnen retten: __contactIoImport und __moveImport rendern die
     Ablage neu, wodurch die Auswahlfelder frisch entstehen und auf das ERSTE Konto zurückspringen
     würden - wer aus „Ordner Beruf" importiert und dorthin exportieren will, müsste jedes Mal neu
     wählen. Gemerkt wird über die Verbindungs-ID (nicht den Index: die Reihenfolge kann sich ändern). */
  const merk=(()=>{
    const a=document.getElementById('ciAccount'),b=document.getElementById('ciBook'),sc=document.getElementById('ciScope');
    if(!a)return window.__contactIoMerk||null;
    const s=(window.__contactIoSources||[])[Number(a.value)||0];
    return s?{conn:s.connectionId,ref:b?b.value:'',scope:sc?sc.value:'office'}:null;
  })();
  const kontoOpts=quellen.map((s,i)=>`<option value="${i}">${esc(s.displayName)}</option>`).join('');
  // Export-Quelle (Nutzerwunsch: nicht nur alle Büro-Kontakte, sondern auch einzelne Fall-Listen).
  const scopeOpts=['<option value="office">Büro-Adressbuch (alle)</option>'].concat(cases.map(c=>`<option value="case:${escAttr(c.id)}">Fall: ${esc(c.label)}</option>`)).join('');
  const ioBlock=quellen.length?`<div class="contact-io-grid" style="display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:10px;align-items:end;margin:12px 0;padding-top:10px;border-top:1px solid var(--line)">
      <div class="review-field" style="margin:0"><label>Online-Konto</label><select id="ciAccount" onchange="window.__contactIoBooks()">${kontoOpts}</select></div>
      <div class="review-field" style="margin:0"><label>Kontakteliste</label><select id="ciBook"></select></div>
      <div class="review-field" style="margin:0"><label>Export-Quelle</label><select id="ciScope">${scopeOpts}</select></div>
      <div class="button-row" style="margin:0"><button type="button" class="btn" onclick="window.__contactIoImport()">Importieren</button><button type="button" class="btn" onclick="window.__contactIoExport()">Exportieren</button></div>
      <p style="grid-column:1/-1;font-size:11.5px;color:var(--muted);margin:0">Importieren holt die gewählte Liste in diese Ablage. Exportieren schreibt die gewählte <strong>Export-Quelle</strong> (Büro-Adressbuch oder das Adressverzeichnis eines Falls) in die gewählte Liste; bereits mit dem Konto verknüpfte Kontakte werden übersprungen. Einzelne Kontakte: im Adressbuch ankreuzen und dort „In Online-Konto exportieren" nutzen.</p>
    </div>`:'';
  body.innerHTML=`<p style="margin-top:0;color:#5c6d78">${zeigeVerworfene?'Verworfene Kontakte werden bei der Synchronisation dauerhaft übergangen. Hier lassen sie sich einsehen und bei Bedarf in die offene Ablage zurückholen.':'Online synchronisierte Kontakte landen zunächst hier. Übernehmen Sie sie gezielt ins Büro-Adressbuch oder in einen geladenen Fall – so wird keine fallspezifische Kontaktliste versehentlich vollgefüllt.'}</p>
    <div class="button-row" style="margin-bottom:10px"><button type="button" class="btn light" onclick="window.__syncAllContacts()" title="Alle Konten mit aktivierter Kontakt-Synchronisation auf einmal abgleichen">Alle Konten synchronisieren</button><button type="button" class="btn light" onclick="window.__renderContactImports()">Aktualisieren</button><button type="button" class="btn light" onclick="window.__ciShowDismissed=${zeigeVerworfene?'false':'true'};window.__renderContactImports()">${zeigeVerworfene?'Offene anzeigen':'Verworfene anzeigen'}</button></div>
    ${zeigeVerworfene?'':ioBlock}
    ${rows}`;
  // Gemerkte Wahl wiederherstellen: erst das Konto (Reihenfolge kann wechseln → über die id suchen),
  // DANN die Listen füllen, dann die Liste – die Reihenfolge ist zwingend, __contactIoBooks liest acc.
  const acc=document.getElementById('ciAccount');
  if(acc&&merk){const i=quellen.findIndex(s=>s.connectionId===merk.conn);if(i>=0)acc.value=String(i);}
  window.__contactIoBooks();
  const bk=document.getElementById('ciBook');
  if(bk&&merk&&[...bk.options].some(o=>o.value===merk.ref))bk.value=merk.ref;
  const sc=document.getElementById('ciScope');
  if(sc&&merk&&merk.scope&&[...sc.options].some(o=>o.value===merk.scope))sc.value=merk.scope;
  window.__contactIoMerk=merk;
};
// Listen-Wähler zum gewählten Konto füllen. '' ist ein GÜLTIGER Wert (MS-Standardordner) – als
// option value unkritisch, aber nie per Truthiness prüfen.
window.__contactIoBooks=function(){
  const acc=document.getElementById('ciAccount'),book=document.getElementById('ciBook');
  if(!acc||!book)return;
  const s=(window.__contactIoSources||[])[Number(acc.value)||0];
  book.innerHTML=((s&&s.addressbooks)||[]).map(b=>`<option value="${escAttr(b.remoteId)}">${esc(b.name||'Kontakte')}</option>`).join('')||'<option value="">Kontakte</option>';
};
function contactIoWahl(){
  const acc=document.getElementById('ciAccount'),book=document.getElementById('ciBook');
  const s=(window.__contactIoSources||[])[Number(acc&&acc.value)||0];
  if(!s)return null;
  return {conn:s.connectionId,konto:s.displayName,ref:book?book.value:'',liste:(book&&book.options[book.selectedIndex]?.text)||'Kontakte'};
}
window.__contactIoImport=async function(){
  const w=contactIoWahl();if(!w){toast('Kein Online-Konto verbunden.');return}
  toast('Kontakte werden importiert …');
  try{
    const res=await fetch('/api/office-contacts/imports/sync',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({connectionId:w.conn,addressbookRef:w.ref})});
    const d=await res.json().catch(()=>({}));
    if(!res.ok){toast(d.error||'Import fehlgeschlagen.');return}
    const fehler=(d.errors||[]).length?` Fehler: ${d.errors.join('; ')}`:'';
    toast(`Import aus „${w.konto} / ${w.liste}": ${d.added||0} neue(r) Kontakt(e).${fehler}`);
    await window.__renderContactImports();
  }catch(_e){toast('Server nicht erreichbar.');}
};
window.__contactIoExport=async function(){
  const w=contactIoWahl();if(!w){toast('Kein Online-Konto verbunden.');return}
  // Export-Quelle: Büro-Adressbuch (Standard) oder das Adressverzeichnis EINES Falls (Nutzerwunsch).
  const sc=document.getElementById('ciScope');
  const scope=sc?sc.value:'office';
  const source=scope.indexOf('case:')===0?{kind:'case',caseId:scope.slice(5)}:{kind:'office'};
  const quelle=source.kind==='case'?((sc&&sc.options[sc.selectedIndex]&&sc.options[sc.selectedIndex].text)||'Fall-Adressverzeichnis'):'Alle Büro-Kontakte';
  if(!confirm(`${quelle} in die Online-Liste „${w.konto} / ${w.liste}" exportieren?\nBereits verknüpfte Kontakte werden übersprungen.`))return;
  toast('Kontakte werden exportiert …');
  try{
    const res=await fetch('/api/office-contacts/export',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({connectionId:w.conn,addressbookRef:w.ref,source})});
    const d=await res.json().catch(()=>({}));
    if(!res.ok){toast(d.error||'Export fehlgeschlagen.');return}
    const fehler=(d.errors||[]).length?` Fehler (${d.errors.length}): ${d.errors.slice(0,3).join('; ')}`:'';
    toast(`Export nach „${w.konto} / ${w.liste}": ${d.exported||0} exportiert, ${d.skipped||0} übersprungen.${fehler}`);
  }catch(_e){toast('Server nicht erreichbar.');}
};
window.__moveImport=async function(id,target){
  const payload={target};
  if(target==='case'){const sel=document.getElementById('impCase-'+id);payload.caseId=sel?sel.value:'';if(!payload.caseId){toast('Bitte einen Fall auswählen.');return;}}
  try{const res=await fetch(`/api/office-contacts/imports/${encodeURIComponent(id)}/move`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!res.ok){toast('Übernahme fehlgeschlagen.');return;}
    toast(target==='case'?'Kontakt in den Fall übernommen.':'Kontakt ins Büro-Adressbuch übernommen.');
    if(target==='office'&&window.__baLoadServerBuero)try{await window.__baLoadServerBuero();}catch(_e){}
    await window.__renderContactImports();}catch(_e){toast('Server nicht erreichbar.');}
};
window.__dismissImport=async function(id){try{const res=await fetch(`/api/office-contacts/imports/${encodeURIComponent(id)}/dismiss`,{method:'POST',credentials:'same-origin'});if(!res.ok){toast('Konnte nicht verworfen werden.');return;}await window.__renderContactImports();}catch(_e){toast('Server nicht erreichbar.');}};
window.__restoreImport=async function(id){
  try{
    const res=await fetch(`/api/office-contacts/imports/${encodeURIComponent(id)}/restore`,{method:'POST',credentials:'same-origin'});
    const d=await res.json().catch(()=>({}));
    if(!res.ok){toast(d.error||'Konnte nicht wiederhergestellt werden.');return;}
    toast('Kontakt zurück in der offenen Ablage.');
    await window.__renderContactImports();
  }catch(_e){toast('Server nicht erreichbar.');}
};
window.__syncAllContacts=async function(){if(window.toast)toast('Kontakte werden synchronisiert …');try{const res=await fetch('/api/office-contacts/imports/sync',{method:'POST',credentials:'same-origin'});const d=await res.json().catch(()=>({}));if(!res.ok){toast(d.error||'Synchronisation fehlgeschlagen.');return;}toast(`Synchronisiert: ${d.added||0} neue(r) Kontakt(e).`);await window.__renderContactImports();}catch(_e){toast('Server nicht erreichbar.');}};

// ---- Lokal-Modus: Status client-seitig aus Browser-Werten + Admin-Vorgaben (__localDefaults) ----
function may(right){
  /* Datei-Betrieb ohne Konto: KEINE Rechteverwaltung - dieselbe Konvention wie
     permissionValue(null,…)=true. Vorher log der Status dort „keine eigene Eingabe erlaubt /
     nicht gesetzt", obwohl die eigenen Browser-Werte galten und direkt daneben editierbar
     waren (Skeptiker-Fund 30.08.). */
  const u=window.__currentUser;
  if(!u)return true;
  return !!(u.isAdmin||u[right]);}
function msLocalStatus(){
  const d=window.__localDefaults||{};const a={};
  {const c=(typeof ensureAIConfig==='function')?ensureAIConfig():{};const own=AI_PROVIDERS.some(p=>c[p]&&c[p].apiKey&&String(c[p].apiKey).trim());const can=may('canManageCredentials');const adm=!!(d.ai&&Object.values(d.ai).some(x=>x&&x.apiKey));a.ai={canOverride:can,hasOwn:own&&can,source:(own&&can)?'user':'admin',adminConfigured:adm,effectiveConfigured:(own&&can)||adm};}
  {const g=(typeof getExportGlobal==='function')?getExportGlobal():{};const own=!!(g.eboUsername||g.eboPassword||g.simpleFaxUsername||g.simpleFaxPassword);const can=may('canManageCredentials');const adm=!!(d.send&&Object.values(d.send).some(x=>x&&(x.username||x.password)));a.send={canOverride:can,hasOwn:own&&can,source:(own&&can)?'user':'admin',adminConfigured:adm,effectiveConfigured:(own&&can)||adm};}
  {const ms=(window.bueroLocal&&window.bueroLocal.mapSettings)||{};const own=!!(ms.googleMapsApiKey||ms.hereApiKey||(ms.activeProvider&&ms.activeProvider!=='osm'));const can=may('canManageMapSettings');const adm=!!(d.maps&&(d.maps.googleMapsApiKey||d.maps.hereApiKey));
   /* Ehrlicher Kartenstatus (30.08.2026): der frueher angehaengte `||true` machte den Ausdruck
      IMMER wahr - die Karte meldete "konfiguriert", auch wenn Google oder HERE OHNE Schluessel
      gewaehlt war. OpenStreetMap braucht keinen Schluessel und ist fuer sich genommen nutzbar;
      die beiden anderen Anbieter nur mit hinterlegtem Schluessel (eigener oder Admin-Vorgabe). */
   const prov=String(ms.activeProvider||'osm');
   const eigKey=prov==='google'?!!String(ms.googleMapsApiKey||'').trim():prov==='here'?!!String(ms.hereApiKey||'').trim():false;
   const admKey=prov==='google'?!!(d.maps&&d.maps.googleMapsApiKey):prov==='here'?!!(d.maps&&d.maps.hereApiKey):false;
   a.maps={canOverride:can,hasOwn:own&&can,source:(own&&can)?'user':'admin',adminConfigured:adm,effectiveConfigured:prov==='osm'||(eigKey&&can)||admKey};}
  /* Ehrlicher Mailstatus (30.08.2026): SMTP liegt auf dem Server, und eine LOKALE Sitzung
     kommt an die Mail-Routen gar nicht heran - /api/my-settings sitzt hinter requireOnlineMode
     (server/index.js) und antwortet 403. Der Browser KANN den Zustand hier also nicht kennen;
     frueher stand hier fest verdrahtet "konfiguriert" - eine Falschaussage. null = unbekannt.
     Ohne Server (Datei-Betrieb, __currentUser bleibt null) ist Versand dagegen sicher NICHT
     moeglich - deshalb dort false. Gelingt der best-effort-Abruf in openMySettings wider
     Erwarten doch, ueberschreibt sein Ergebnis diese Werte (siehe dort). */
  const ohneServer=!window.__currentUser;
  a.mail={canOverride:may('canManageMailSettings'),hasOwn:false,source:'admin',adminConfigured:ohneServer?false:null,effectiveConfigured:ohneServer?false:null,serverManaged:true,ohneServer:ohneServer};
  return {mode:'local',areas:a};
}
function localReset(area){
  try{
    if(area==='ai'&&typeof ensureAIConfig==='function'){const c=ensureAIConfig();AI_PROVIDERS.forEach(p=>{if(c[p]){c[p].apiKey='';c[p].model='';c[p].models=[];if(c.status)c.status[p]='neutral';}});if(typeof saveState==='function')saveState();}
    else if(area==='send'&&typeof getExportGlobal==='function'){const g=getExportGlobal();['eboUsername','eboPassword','eboLoginUrl','eboInboxUrl','simpleFaxUsername','simpleFaxPassword','simpleFaxLoginUrl','simpleFaxInboxUrl','simpleFaxComposeUrl'].forEach(k=>{g[k]='';});if(typeof saveState==='function')saveState();}
    else if(area==='maps'&&window.bueroLocal){window.bueroLocal.mapSettings={activeProvider:'osm',googleMapsApiKey:'',hereApiKey:''};if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();}
  }catch(_e){}
  try{if(typeof window.__applyLocalDefaults==='function')window.__applyLocalDefaults();}catch(_e){}
}
window.__msLocalReset=function(area){
  if(!confirm('Eigene Werte für diesen Bereich löschen und wieder die Admin-Vorgabe verwenden?'))return;
  localReset(area);msStatus=msLocalStatus();render();T('Auf Admin-Vorgabe zurückgesetzt.');
};

function cardHTML(area,label){
  const st=(msStatus&&msStatus.areas&&msStatus.areas[area])||{source:'admin',canOverride:false,hasOwn:false,effectiveConfigured:false};
  /* Vorführung zählt als online: die Segmentschalter zeigen dieselbe Oberfläche; die Werte
     landen im Wegwerf-Speicher (die Server-Wege dahinter sind eigenständig gegated). */
  const local=!window.__wieOnline();
  const srcTxt=st.source==='user'?'Eigene Eingaben':'Admin-Vorgabe';
  /* Dritter Zustand "unbekannt" (null) - siehe msLocalStatus: lokal ist der Mailzustand nicht
     abfragbar, und ein behauptetes "konfiguriert" waere eine Falschaussage. */
  const cfgTxt=st.effectiveConfigured===null?'von hier nicht prüfbar':(st.effectiveConfigured?'konfiguriert':'nicht gesetzt');
  const link=linkBtn(area);
  const head=`<h4>${E(label)} <span class="ms-src ${st.source}">· ${E(srcTxt)}</span></h4>`;
  if(local&&area==='mail'){
    const mailTxt=st.ohneServer
      ?'Der Mail-Versand (SMTP) läuft über den Server. Diese Datei arbeitet ohne Server – von hier aus kann nichts versendet werden.'
      :'Der Mail-Versand (SMTP) wird serverseitig verwaltet. Im Lokal-Modus lässt sich sein Zustand von hier aus nicht abfragen – er steht im Online-Modus unter „Mail-Einstellungen".';
    return `<div class="ms-card">${head}<p class="ms-note">${mailTxt}</p><div class="button-row" style="margin-top:8px">${link}</div></div>`;
  }
  if(!st.canOverride){
    return `<div class="ms-card">${head}<p class="ms-note">Ihr Konto nutzt hier die <strong>Admin-Vorgabe</strong> (keine eigene Eingabe erlaubt). Status: ${E(cfgTxt)}.</p><div class="button-row" style="margin-top:8px">${link}</div></div>`;
  }
  if(local){
    const canReset=st.source==='user'&&st.adminConfigured;
    const note=st.source==='user'
      ?'Es gelten <strong>Ihre eigenen</strong>, im Browser gespeicherten Werte.'
      :(st.adminConfigured?'Es gilt die <strong>Admin-Vorgabe</strong>. Eigene Werte hinterlegen Sie im verlinkten Menü.':'Keine Admin-Vorgabe – Sie pflegen Ihre Werte frei im verlinkten Menü.');
    return `<div class="ms-card">${head}<p class="ms-note">${note} Status: ${E(cfgTxt)}.</p><div class="button-row" style="margin-top:8px">${link}${canReset?`<button type="button" class="btn secondary" onclick="window.__msLocalReset('${area}')">Auf Admin-Vorgabe zurücksetzen</button>`:''}</div></div>`;
  }
  if(area==='send')return `<div class="ms-card">${head}<p class="ms-note">Gesetzte Büro-Versandwege haben je Dienst Vorrang. Eigene Werte sind für Dienste ohne Bürovorgabe möglich.</p><button type="button" class="btn light" onclick="window.__msOpenArea('send')">Versandwege öffnen</button></div>`;
  // ONLINE: voller Segment-Schalter + Inline-Editor + Link.
  const own=st.source==='user'||msEdit[area];
  const seg=`<div class="ms-seg"><button type="button" class="${own?'':'active'}" onclick="window.__msSet('${area}','admin')">Admin-Vorgabe</button><button type="button" class="${own?'active':''}" onclick="window.__msSet('${area}','user')">Eigene Eingaben</button></div>`;
  let body;
  if(own){
    body=`${seg}<p class="ms-note">Diese Werte gelten NUR für Ihr Konto. Leere Felder = nicht gesetzt.</p><div class="ms-fields">${editorHTML(area,msOwn[area]||{})}</div><div class="button-row" style="margin-top:9px"><button type="button" class="btn" onclick="window.__msSave('${area}')">Als eigene Zugangsdaten speichern</button>${link}</div>`;
  }else{
    body=`${seg}<p class="ms-note">Es gelten die <strong>Admin-Vorgaben</strong> (Status: ${E(cfgTxt)}). Über „Eigene Eingaben" hinterlegen Sie stattdessen eigene Werte.</p><div class="button-row" style="margin-top:8px">${link}</div>`;
  }
  return `<div class="ms-card">${head}${body}</div>`;
}
function themeCardHTML(){
  const st=window.AppTheme?.getState()||{preference:'light',scheduleEnabled:false,effective:'light'};
  return `<div class="ms-card ms-theme-card"><h4>Darstellung</h4>
    <div class="ms-seg">
      <button type="button" data-theme-preference="light" class="${st.preference==='light'?'active':''}" onclick="window.__msThemePreference('light')">Hell</button>
      <button type="button" data-theme-preference="dark" class="${st.preference==='dark'?'active':''}" onclick="window.__msThemePreference('dark')">Dunkel</button>
    </div>
    <label class="ms-theme-schedule"><input type="checkbox" data-theme-schedule ${st.scheduleEnabled?'checked':''} onchange="window.__msThemeSchedule(this.checked)"> Automatisch dunkel von 19:00 bis 07:00 Uhr</label>
    <p class="ms-note">Aktiv: <strong data-theme-state>${st.effective==='dark'?'Dunkel':'Hell'}</strong>. ${window.__appMode==='online'?'Die Vorgabe wird pro Benutzer auf dem Server gespeichert und gilt auf allen Ihren Geräten.':'Die Vorgabe gilt nur in diesem Browser – sie wird nicht auf den Server übertragen.'}</p>
  </div>`;
}
function render(){
  /* Einbettung ins einheitliche Einstellungsmenü (27.08.2026): steht ein einMsEinbettHost im
     DOM, rendern die Zugangsdaten-Karten dort hinein - optional nur einzelne Bereiche
     (data-areas="ai" usw.), ohne Intro/Unterschrift. Standalone (Lokal-Modus) unverändert. */
  const wirt=document.getElementById('einMsEinbettHost');
  const b=wirt||document.getElementById('modalBody');if(!b)return;
  const auswahl=(wirt&&wirt.dataset.areas)?wirt.dataset.areas.split(','):null;
  const cards=AREAS.filter(([k])=>!auswahl||auswahl.indexOf(k)>=0).map(([k,l])=>cardHTML(k,l)).join('')+(auswahl?'':calendarCardHTML());
  if(wirt){b.innerHTML=cards;return}
  /* Unterschriften-Karte (Nutzerwunsch „auch User sollten ihre Unterschrift speichern können – wo?"):
     Der Admin-Panel-Button erscheint nur bei user.isAdmin (showBadge ~23977) – ein normaler Nutzer
     käme an den dortigen Unterschriften-Tab also NIE heran. Dieses Selbstbedienungs-Menü hat jeder
     Nutzer und es gibt es in beiden Modi; deshalb lebt die eigene Unterschrift hier.
     Gerendert wird dieselbe Oberfläche wie im Admin-Panel (__sigUI), nur ohne Verwaltungssicht. */
  b.innerHTML=`<p style="color:#5c6d78;font-size:12.5px;margin:0 0 12px">Hier sehen Sie, woraus Ihre Zugangsdaten je Bereich stammen (<strong>Admin-Vorgabe</strong> oder <strong>eigene</strong>) und springen ins jeweilige Einstellungsmenü. Ohne eigene Werte gilt automatisch die Admin-Vorgabe.</p>${themeCardHTML()}${cards}
    <div class="ms-card"><h4>Meine Unterschrift</h4><div id="msSigHost"><p style="color:#7d8b97;font-size:12.5px;margin:0">Lade …</p></div></div>`;
  try{if(window.__sigUI)window.__sigUI.mount('msSigHost',{verwaltung:false});}catch(_e){}
}
window.__msSet=async function(area,target){
  if(target==='user'){
    const st=msStatus&&msStatus.areas&&msStatus.areas[area];
    if(st&&st.hasOwn&&!msOwn[area])await msGetOwn(area);
    msEdit[area]=true;render();return;
  }
  // target==='admin': eigenen Override loeschen (falls vorhanden), sonst nur Editiermodus verlassen
  const st=msStatus&&msStatus.areas&&msStatus.areas[area];
  if(st&&st.hasOwn){
    if(!confirm('Eigene Zugangsdaten für diesen Bereich löschen und wieder die Admin-Vorgabe verwenden?'))return;
    try{await msDel(area);msOwn[area]=null;msEdit[area]=false;await msFetchStatus();await msReloadOffice();render();T('Auf Admin-Vorgabe zurückgesetzt.');}
    catch(e){T(e.message||'Zurücksetzen fehlgeschlagen.');}
  }else{msEdit[area]=false;render();}
};
window.__msSave=async function(area){
  try{
    const val=collect(area);
    await msPut(area,val);
    msOwn[area]=val;msEdit[area]=false;
    await msFetchStatus();await msReloadOffice();render();
    T('Eigene Zugangsdaten gespeichert (gelten nur für Ihr Konto).');
  }catch(e){T(e.message||'Speichern fehlgeschlagen.');}
};
window.__msThemePreference=async function(value){
  try{
    await window.AppTheme.setPreference(value,{persist:true});
    render();
    T('Darstellung gespeichert.');
  }catch(e){T(e?.message||'Darstellung konnte nicht gespeichert werden.');}
};
window.__msThemeSchedule=async function(value){
  try{
    await window.AppTheme.setScheduleEnabled(value,{persist:true});
    render();
    T('Zeitsteuerung gespeichert.');
  }catch(e){T(e?.message||'Zeitsteuerung konnte nicht gespeichert werden.');}
};
window.openMySettings=async function(){
  const mt=document.getElementById('modalTitle');if(mt)mt.textContent='Meine Einstellungen';
  const b=document.getElementById('modalBody');if(b)b.innerHTML='<p style="color:var(--muted);padding:12px">Lade Zugangsdaten-Status …</p>';
  document.getElementById('modal').classList.remove('hidden');
  for(const k in msEdit)delete msEdit[k];for(const k in msOwn)delete msOwn[k];
  if(window.__appMode==='online'){
    msStatus=null;await msFetchStatus();
    // Eigene Werte der Bereiche mit vorhandenem Override vorab laden (fuer die Vorbelegung).
    if(msStatus&&msStatus.areas)for(const [k] of AREAS){const st=msStatus.areas[k];if(st&&st.source==='user'&&st.hasOwn)await msGetOwn(k);}
  }else{
    // Lokal: Status client-seitig; Mail bleibt serverseitig (best effort ueber /api/my-settings).
    msStatus=msLocalStatus();
    try{const r=await fetch('/api/my-settings',{credentials:'same-origin'});if(r.ok){const d=await r.json();if(d&&d.areas&&d.areas.mail)msStatus.areas.mail={...msStatus.areas.mail,...d.areas.mail,serverManaged:true};}}catch(_e){}
  }
  render();
};
// Der Eintrag "Meine Zugangsdaten" lebt jetzt im Nutzer-Menue (data-user-menu, siehe showBadge) -
// KEIN eigener Sidebar-Button mehr. Nichts weiter zu installieren.

/* einstellungen-online-v1-start */
/* ═══════════════ EINHEITLICHES EINSTELLUNGSMENÜ (NUR ONLINE-MODUS) ═══════════════
   Nutzerwunsch 27.08.2026 (Mockup mockups/einstellungen-online-v1.html, Entwurf 2 freigegeben):
   EINE Anlaufstelle statt verstreuter Menüs. Der Dialog zeigt alle Einstellungs-Bereiche in einer
   Navigation (Muster Admin-Panel, Größe des E-Mail-Fensters) und trägt für die VERDRAHTETEN
   Einstellungen ein Vorgaben-Modell in drei Stufen: Büro → Rolle → Person, das Genauere gewinnt,
   jede Stufe wahlweise „überschreibbar" oder „zwingend". Bereiche, die ihre eigenen, gewachsenen
   Dialoge haben (Bürostammdaten, Banking, Kalender …), BLEIBEN diese Dialoge - der neue Dialog
   ist dort die Anlaufstelle und öffnet sie (Brücken), statt sie zu duplizieren.

   SPEICHER: zwei office_json-Schlüssel (bewusst KEINE neuen Tabellen - office_json wird als ganze
   Tabelle gesichert, über /api/office-json ausgeliefert und per Echtzeit-Kanal verteilt):
     'einstellungs_vorgaben' = {version:1, vorgaben:[{key,stufe:'buero'|'rolle'|'person',
                               ziel:'', wert, zwingend:bool}]}
     'rollen'                = {version:1, rollen:[{id,name,beschreibung,rechte:matrix|null}],
                               zuweisungen:{userId:rolleId}}
   Lesen dürfen ALLE Angemeldeten (sonst könnten Vorgaben nicht wirken), Schreiben nur
   Admin/Bürostammdaten-Recht - siehe LESE_/SCHREIB_SCHRANKEN in server json-routes.js.

   ROLLEN: genau EINE Rolle pro Person (Entscheidung 27.08.: Mehrfachrollen bräuchten eine
   Rangfolge und machen das Rechtesystem unerklärbar; Abweichungen sind Personen-Vorgaben).
   Rollen wirken auf die VORGABEN live; auf die 83 RECHTE wirken sie als Schablone über die
   bestehende, auditierte Route PUT /api/admin/users/:id - authorization.js bleibt unberührt.

   EHRLICHKEIT DER DURCHSETZUNG: „zwingend" wird clientseitig an den Effektiv-Lesern durchgesetzt
   (stil, dlTarget, effectiveTpl, betreffVorlageEffektiv, __defaultSendAccount, AppTheme). Das
   ordnet Oberflächen-VORGABEN, es ist KEINE Sicherheitsschranke - sicherheitsrelevante Dinge
   (Rechte, Zugangsdaten) schützt weiterhin ausschließlich der Server. */

// ---------- Katalog der verdrahteten Einstellungen ----------
// typ 'wahl' = feste Werteliste, 'schalter' = ja/nein, 'konto' = Mail-Ausgangskonto.
// leser() liefert den heute wirksamen Wert (für „Woher kommt was"), eigene() die eigene Wahl.
const EIN_KATALOG=[
  {key:'darstellung.farbschema',bereich:'darstellung',gruppe:'Erscheinungsbild',name:'Farbschema',typ:'wahl',
   werte:[['hell','Hell'],['dunkel','Dunkel']],
   hilfe:'Helles oder dunkles Erscheinungsbild. Ohne Vorgabe wählt jede Person selbst.',
   leser:()=>{try{return window.AppTheme&&window.AppTheme.getState().preference==='dark'?'dunkel':'hell'}catch(_e){return 'hell'}},
   eigene:()=>{try{return window.AppTheme?(window.AppTheme.getState().preference==='dark'?'dunkel':'hell'):''}catch(_e){return ''}}},
  {key:'darstellung.dunkelAutomatik',bereich:'darstellung',gruppe:'Erscheinungsbild',name:'Automatisch dunkel (19–7 Uhr)',typ:'schalter',
   hilfe:'Schaltet abends automatisch auf das dunkle Erscheinungsbild um.',
   leser:()=>{try{return !!(window.AppTheme&&window.AppTheme.getState().scheduleEnabled)}catch(_e){return false}},
   eigene:()=>{try{return !!(window.AppTheme&&window.AppTheme.getState().scheduleEnabled)}catch(_e){return false}}},
  {key:'darstellung.willkommen',bereich:'darstellung',gruppe:'Beim Start',name:'Willkommensbildschirm',typ:'schalter',
   hilfe:'Die Einführungsseite beim ersten Start eines Modus. Wer sie erneut sehen möchte, schaltet sie hier wieder ein. Eine Bürovorgabe „aus" unterdrückt sie für alle; „aus, überschreibbar" nur für alle, die noch nichts eigenes gewählt haben.',
   leser:()=>einWillkommenAn(),
   eigene:()=>einWillkommenAn()},
  {key:'dateinamen.stil',bereich:'dateinamen',name:'Dateinamen-Stil',typ:'wahl',
   /* Drei Moeglichkeiten mit je einem Beispiel - genau der Fall, fuer den .set-beispiel da ist.
      Eine Nachschlage-Klappe braucht es hier nicht; sie bleibt die Ausnahme fuer das
      Download-Ziel mit seinen fuenf Moeglichkeiten und langen Erklaerungen. */
   werte:[['spaces','Mit Leerzeichen'],['underscore','Unterstriche statt Leerzeichen']],
   hilfe:'Wie erzeugte Dokumente benannt werden. Einheitlichkeit hilft der Ablage.',
   leser:()=>{try{return window.__fileNameStyleEffective?window.__fileNameStyleEffective():'spaces'}catch(_e){return 'spaces'}},
   eigene:()=>{try{return (window.bueroLocal&&window.bueroLocal.fileNameStyle)||''}catch(_e){return ''}},
   /* Aus dem WIRKSAMEN Wert gebildet: Gilt eine zwingende Vorgabe, steht hier, was wirklich
      herauskommt - nicht die eigene, wirkungslose Wahl. Dahinter das jeweils andere Muster in
      Klammern, damit man vergleichen kann, ohne umzuschalten (das konnte die alte Karte, und
      genau das sollte nicht verlorengehen). */
   beispiel:()=>{try{
     const stil=window.__fileNameStyleEffective?window.__fileNameStyleEffective():'spaces';
     if(!window.__fileNameStyleExample)return '';
     const jetzt=window.__fileNameStyleExample(stil);
     const anders=window.__fileNameStyleExample(stil==='underscore'?'spaces':'underscore');
     return 'Es gilt: <code>'+E(jetzt)+'</code>'
       +(anders&&anders!==jetzt?' <span class="set-alt">sonst <code>'+E(anders)+'</code></span>':'');
   }catch(_e){return ''}}},
  {key:'dateinamen.downloadZiel',bereich:'dateinamen',name:'Download-Ziel',typ:'wahlklapp',
   /* FUENF Moeglichkeiten wie in der alten Karte. Die Zeile bot bis 28.08.2026 nur drei an -
      „Externer Download und interner Dokumentenspeicher" fehlte ganz. Das ist kein eigener
      Speicherwert, sondern 'ask' PLUS der Ordner-Nachfrage im internen Speicher; deshalb kennt
      nur __setDownloadTarget/__internalExportFolderPromptEnabled die Wahrheit, und deshalb
      fragen und setzen wir genau dort. */
   /* „Vorgabe folgen" erzeugt der Zweig selbst - hier stehen nur die echten Werte. */
   werte:[['downloads','Download-Ordner','Browser-Standard, ohne Rückfrage'],
     ['ask','Ziel bei jedem Export wählen','System-Dialog je Datei – Ordner frei wählbar'],
     ['parallel','Externer Download und interner Dokumentenspeicher','zuerst externen Speicherort wählen, danach Zielordner im Datei-Explorer'],
     ['intern','Nur interner Dokumentenspeicher','kein Download auf diesen PC – jeder Export fragt nach dem Zielordner im Datei-Explorer']],
   /* „parallel" ist kein eigener Speicherwert, sondern 'ask' PLUS die Ordner-Nachfrage im
      internen Speicher - der Zustand wird deshalb aus BEIDEN Quellen zusammengesetzt.
      Geschrieben wird ueber den Normalweg: einEigeneSetzen leitet 'dateinamen.downloadZiel'
      bereits an __setDownloadTarget weiter, das 'parallel' und 'default' selbst versteht. */
   eigene:()=>{try{
     const v=(window.bueroLocal&&window.bueroLocal.downloadTarget)||'';
     if(!['ask','downloads','intern'].includes(v))return '';
     const parallel=typeof window.__internalExportFolderPromptEnabled==='function'&&window.__internalExportFolderPromptEnabled();
     return (v==='ask'&&parallel)?'parallel':v;
   }catch(_e){return ''}},
   beispiel:()=>{try{
     const m=window.__dlTargetInfo?window.__dlTargetInfo().mode:'downloads';
     return 'Es gilt: <code>'+E({downloads:'Download-Ordner',ask:'Ziel bei jedem Export wählen',
       intern:'Nur interner Dokumentenspeicher'}[m]||'Download-Ordner')+'</code>';
   }catch(_e){return ''}},
   /* Der zweite Schalter und die beiden Hinweise stammen wortgleich aus der alten Karte. */
   zusatz:()=>{try{
     const nurExtern=!(typeof window.__internalExportFolderPromptEnabled==='function'&&window.__internalExportFolderPromptEnabled());
     const kann=typeof window.showSaveFilePicker==='function';
     return '<label class="set-zusatzschalter schlank"><input type="checkbox"'+(nurExtern?' checked':'')
       +' onchange="window.__setInternalExportFolderPrompt(!this.checked)">'
       /* Der erste Satz sagt, WAS der Schalter tut - er bleibt sichtbar, ein unerklaertes
          Ankreuzfeld waere schlimmer als eine Zeile mehr. Die beiden Nachsaetze klaeren einen
          Sonderfall und kosteten 38 der 73px dieses Blocks; sie stehen jetzt hinter derselben
          kleinen Klappe wie der Browser-Hinweis darunter. */
       +'<span><strong>Nur externer Download</strong><br>Die Datei wird nicht zusätzlich im internen Dokumentenspeicher abgelegt.'
       +'<details class="set-nachsatz"><summary>Was heißt das genau?</summary>'
       +'<p>Der Ordner-Picker des internen Speichers erscheint dann nicht. „Nur interner Dokumentenspeicher" verwendet weiterhin die notwendige Ordnerwahl.</p></details>'
       +'</span></label>'
       /* BEIDE Hinweise im Nicht-Picker-Zweig, wie bisher: Die gruene Zeile sagt dort etwas
          ANDERES als in Chrome (naemlich, dass der interne Speicher ueberall funktioniert) und
          darf nicht mit der Chrome-Zeile zusammengelegt werden. Der lange Browser-Text steckt
          hinter einer eigenen kleinen Klappe - sichtbar bleibt die Aussage, der Weg dorthin
          kostet einen Klick. */
       +(kann
         ? '<p class="set-notiz gut">Ihr Browser unterstützt den Speichern-Dialog aus der App.</p>'
         : '<p class="set-notiz gut">„Nur interner Dokumentenspeicher" funktioniert in jedem Browser – die Datei geht direkt zum Server, ohne den Umweg über den Download-Ordner.</p>'
          +'<details class="set-notiz warn set-warnklappe"><summary>Dieser Browser öffnet keinen Speichern-Dialog aus der App.</summary>'
          +'<p>Exporte laufen dann als normaler Download. Dasselbe Ergebnis erreichen Sie mit der Browser-Einstellung „Bei jedem Download nachfragen" (Safari: Einstellungen → Allgemein → Speicherort für Downloads; Firefox: Einstellungen → Downloads). In Chrome und Edge funktioniert die Zielauswahl direkt.</p></details>');
   }catch(_e){return ''}},
   hilfe:'Wohin erzeugte Dateien gehen: nachfragen, Download-Ordner oder nur der interne Dokumentenspeicher.',
   leser:()=>{try{return window.__dlTargetInfo?window.__dlTargetInfo().mode:'downloads'}catch(_e){return 'downloads'}},
   /* Die Browser-Abhaengigkeit steht jetzt in zusatz() - dort, wo auch die alte Karte sie hatte. */},
  {key:'dateinamen.eigeneVorlagenErlaubt',bereich:'dateinamen',name:'Eigene Dateinamen-Vorlagen erlaubt',typ:'schalter',
   hilfe:'Dürfen Mitarbeitende eigene Muster je Dokumentart hinterlegen? Bei „aus" gelten nur die Büro-Vorlagen.',
   leser:()=>!(window.__eigeneWahlGesperrt&&window.__eigeneWahlGesperrt('dateinamen.eigeneVorlagenErlaubt')),
   eigene:()=>null,nurVorgabe:true,worte:['erlaubt','gesperrt']},
  {key:'betreff.eigeneErlaubt',bereich:'dateinamen',name:'Eigene Betreff-Bausteine erlaubt',typ:'schalter',
   hilfe:'Dürfen Mitarbeitende die Betreff-Vorlagen des Büros persönlich abwandeln (Betreff-Editor)?',
   leser:()=>!(window.__eigeneWahlGesperrt&&window.__eigeneWahlGesperrt('betreff.eigeneErlaubt')),
   eigene:()=>null,nurVorgabe:true,worte:['erlaubt','gesperrt']},
  /* Briefkopf-Editor (06.09.2026): Sperrschalter fuer die persoenliche Abweichung (Name, Titel,
     Funktionszeile je Person) - gleiches Muster wie Dateinamen und Betreff. Abgefragt in
     __briefkopfEffektiv() ueber __eigeneWahlGesperrt('briefkopf.eigeneErlaubt'); zusaetzlich
     kennt die Karte selbst das Feld eigeneErlaubt (Buerovorgabe-Kasten des Editors). */
  {key:'briefkopf.eigeneErlaubt',bereich:'briefkopf',name:'Eigene Anpassungen am Briefkopf erlaubt',typ:'schalter',
   hilfe:'Dürfen Mitarbeitende Name, Titel und Funktionszeile des Briefkopfs für sich anpassen? Farben, Band und Fußzeile gehören immer dem Büro.',
   leser:()=>!(window.__eigeneWahlGesperrt&&window.__eigeneWahlGesperrt('briefkopf.eigeneErlaubt')),
   eigene:()=>null,nurVorgabe:true,worte:['erlaubt','gesperrt']},
  {key:'benachrichtigung.mail',bereich:'benachrichtigung',gruppe:'Wobei melden',name:'Neue E-Mail',typ:'schalter',
   hilfe:'Hinweis, wenn ein überwachtes Postfach neue Nachrichten hat.',
   leser:()=>einNAn('mail','notifyMail'),eigene:()=>einNPrefs.notifyMail!==false},
  {key:'benachrichtigung.termine',bereich:'benachrichtigung',gruppe:'Wobei melden',name:'Termine',typ:'schalter',
   hilfe:'Erinnerung an anstehende Kalendertermine.',
   leser:()=>einNAn('termine','notifyEvents'),eigene:()=>einNPrefs.notifyEvents!==false},
  {key:'benachrichtigung.aufgaben',bereich:'benachrichtigung',gruppe:'Wobei melden',name:'Aufgaben',typ:'schalter',
   hilfe:'Tägliche Meldung über heute fällige Aufgaben.',
   leser:()=>einNAn('aufgaben','notifyTasks'),eigene:()=>einNPrefs.notifyTasks!==false},
  {key:'benachrichtigung.fristen',bereich:'benachrichtigung',gruppe:'Wobei melden',name:'Fristen',typ:'schalter',
   hilfe:'Tägliche Sammelmeldung über bald fällige Fristen. Eine verpasste Widerspruchsfrist ist ein Haftungsrisiko – deshalb kann das Büro diese Meldung verbindlich einschalten.',
   leser:()=>einNAn('fristen','notifyFristen'),eigene:()=>einNPrefs.notifyFristen!==false},
  {key:'benachrichtigung.tagesmeldung',bereich:'benachrichtigung',gruppe:'Tages-Übersicht (Aufgaben und Fristen)',name:'Zeitpunkt der Tagesmeldung',typ:'wahl',
   werte:[['firstStart','Beim ersten Start des Tages'],['fixed','Zu fester Uhrzeit']],
   hilfe:'Die Sammelmeldungen für Aufgaben und Fristen kommen einmal täglich – entweder beim ersten Start des Tages oder zu einer festen Uhrzeit.',
   leser:()=>{try{return window.__digestModus?window.__digestModus():'firstStart'}catch(_e){return 'firstStart'}},
   eigene:()=>einNPrefs.digestMode==='fixed'?'fixed':(einNPrefs.digestMode?'firstStart':'')},
  {key:'benachrichtigung.tagesmeldungZeit',bereich:'benachrichtigung',gruppe:'Tages-Übersicht (Aufgaben und Fristen)',name:'Uhrzeit der Tagesmeldung',typ:'zeit',
   hilfe:'Gilt nur, wenn oben „Zu fester Uhrzeit" eingestellt ist.',
   leser:()=>{try{return window.__digestZeit?window.__digestZeit():'09:00'}catch(_e){return '09:00'}},
   eigene:()=>einNPrefs.digestTime||''},
  {key:'benachrichtigung.fristenVorlauf',bereich:'benachrichtigung',gruppe:'Fristen-Vorlauf',name:'Fristen-Vorlauf',typ:'wahl',
   werte:[['3','3 Tage'],['7','7 Tage'],['14','14 Tage'],['30','30 Tage']],
   hilfe:'Wie viele Tage im Voraus eine Frist als dringend gilt (roter Zähler) und in die Tagesmeldung kommt. Bei langen Postwegen lohnt mehr Vorlauf.',
   leser:()=>{try{return String(window.__fristenVorlaufTage?window.__fristenVorlaufTage():7)}catch(_e){return '7'}},
   eigene:()=>einNPrefs.fristenVorlauf?String(einNPrefs.fristenVorlauf):''},
  {key:'versand.standardkonto',bereich:'mail',name:'Standard-Ausgangskonto (E-Mail)',typ:'konto',
   hilfe:'Welches Mail-Konto beim Verfassen vorausgewählt ist. Im Einzelfall immer umstellbar. Als Büro-/Rollen-Vorgabe wirkt nur ein ÖFFENTLICHES Konto – private Konten sehen Kolleginnen und Kollegen nicht.',
   leser:()=>{try{return window.__defaultSendAccount?window.__defaultSendAccount():''}catch(_e){return ''}},
   /* Entscheidung 27.08.2026: Die persoenliche Wahl haengt am KONTO (mail_prefs), nicht am
      Browser - sie folgt der Person an jeden Arbeitsplatz. Vorher gab es sie zweimal
      (mail_prefs UND bueroLocal), wobei mail_prefs beim Verfassen gewann; eine Aenderung
      hier wirkte dann scheinbar nicht. */
   eigene:()=>{try{return (einNPrefs&&einNPrefs.defaultAccountId)||''}catch(_e){return ''}}}
];
const EIN_KAT_MAP={};EIN_KATALOG.forEach(k=>{EIN_KAT_MAP[k.key]=k});
/* Zwischenspeicher der persoenlichen Benachrichtigungs-Einstellungen (/api/mailbox/prefs).
   Die Katalog-Leser oben lesen daraus; gefuellt von einBenachrLaden(). */
let einNPrefs={};
let einNPrefsGeladen=false;
/* Eine Meldungsart ist an, wenn eine zwingende Bürovorgabe es sagt - sonst nach eigener Wahl,
   sonst nach überschreibbarer Vorgabe, sonst an. Dieselbe Reihenfolge wie überall. */
function einNAn(vorgabeSchluessel,prefSchluessel){
  try{
    if(window.__benachrichtigungAn)return window.__benachrichtigungAn(vorgabeSchluessel,einNPrefs[prefSchluessel]);
    return einNPrefs[prefSchluessel]!==false;
  }catch(_e){return true}
}
/* Die Route /api/admin/users antwortet {users:[...]}, NICHT als Liste. Wurde die Antwort roh
   zugewiesen, war einNutzerliste ein Objekt und jedes spätere .filter/for-of warf - der
   Dialog blieb bis zum Seiten-Neuladen leer (Review-Befund, zweimal aufgetreten). Deshalb
   genau EINE Stelle, die lädt und normalisiert. */
async function einNutzerLaden(beiFehler){
  try{
    const r=await fetch('/api/admin/users',{credentials:'same-origin'});
    const d=r.ok?await r.json():null;
    const liste=Array.isArray(d)?d:((d&&Array.isArray(d.users))?d.users:null);
    if(liste)einNutzerliste=liste;
    else if(beiFehler!==undefined&&einNutzerliste===null)einNutzerliste=beiFehler;
  }catch(_e){
    if(beiFehler!==undefined&&einNutzerliste===null)einNutzerliste=beiFehler;
  }
  return einNutzerliste;
}
/* Die Benachrichtigungs-Einstellungen werden schon beim Öffnen geladen: die Herkunftstabelle
   liest sie über die Katalog-Leser, und ohne Laden zeigte sie dort Standardwerte statt der
   wirklichen (Review-Befund). */
async function einNPrefsLaden(){
  if(!window.__mxNotify)return;
  try{einNPrefs=await window.__mxNotify.laden(true);einNPrefsGeladen=true;}
  catch(_e){einNPrefsGeladen=false;return;}
  await einSendekontoUebernehmen();
  await einBueroSendekontoUebernehmen();
}
/* Einmalige Übernahme (Entscheidung 27.08.2026): Das Standard-Ausgangskonto lag früher auch im
   Browser (bueroLocal). Steht am Konto noch NICHTS, wandert der Browser-Wert einmalig dorthin
   und wird lokal geräumt - so verliert niemand seine Wahl und es bleibt nur eine Wahrheit.
   Steht am Konto bereits etwas, gewinnt das (es galt schon vorher beim Verfassen). */
let einKontoUebernommen=false;
let einBueroKontoUebernommen=false;
/* Einmalige Übernahme der BÜRO-Ebene (27.08.2026): Bis dahin gab es dafür zwei Admin-Felder -
   die Vorgabe unter „Versandwege" (einstellungs_vorgaben, Rang 1 bzw. 4) und ein zweites im
   Mail-Block, das ui_prefs.defaultSendAccount schrieb (Rang 5, also die schwächste Stufe).
   Wer das zweite benutzte, wurde von jeder Vorgabe still überstimmt. Das Feld ist entfallen;
   ein dort gesetzter Wert wandert einmalig als ÜBERSCHREIBBARE Büro-Vorgabe hinüber - so
   bleibt er wirksam, ohne jemandem die eigene Wahl wegzunehmen. Steht dort schon eine
   Büro-Vorgabe, gewinnt die (sie war ohnehin die stärkere); dann wird nur aufgeräumt. */
async function einBueroSendekontoUebernehmen(){
  if(einBueroKontoUebernommen)return;
  if(!(einIstAdmin()||(window.__currentUser||{}).canManageOfficeProfile))return;
  einBueroKontoUebernommen=true;
  try{
    const alt=(window.__uiPrefs||{}).defaultSendAccount;
    if(!alt)return;
    const schon=(einVorgaben||[]).some(z=>z&&z.key==='versand.standardkonto'&&z.stufe==='buero');
    if(!schon){
      const ok=await einVorgabenSpeichern(liste=>liste.concat([{key:'versand.standardkonto',
        stufe:'buero',ziel:'',wert:String(alt),zwingend:false}]));
      if(!ok){einBueroKontoUebernommen=false;return}
    }
    if(window.__setDefaultSendAccountAdmin)await window.__setDefaultSendAccountAdmin('');
  }catch(_e){einBueroKontoUebernommen=false;}
}
async function einSendekontoUebernehmen(){
  if(einKontoUebernommen)return;
  einKontoUebernommen=true;
  try{
    const lokal=window.bueroLocal&&window.bueroLocal.defaultSendAccount;
    if(!lokal)return;
    if(einNPrefs&&einNPrefs.defaultAccountId){
      /* Am Konto steht schon etwas - der Browser-Wert war ohnehin wirkungslos. Nur räumen. */
      if(window.__setDefaultSendAccountLocal)window.__setDefaultSendAccountLocal('');
      return;
    }
    einNPrefs=await window.__mxNotify.speichern({defaultAccountId:String(lokal)});
    if(window.__setDefaultSendAccountLocal)window.__setDefaultSendAccountLocal('');
  }catch(_e){einKontoUebernommen=false;}
}
/* Willkommensbildschirm (Modus-Einführung): Zustand aus /api/user-prefs/mode-intro.
   „ein" bedeutet: beim nächsten Start dieses Modus wird die Einführung wieder gezeigt. */
let einWillk={version:1,localSeen:false,onlineSeen:false};
function einWillkommenAn(){
  try{
    if(window.__modeIntro&&typeof window.__modeIntro.gesehen==='function')
      return !window.__modeIntro.gesehen(window.__appMode==='online'?'online':'local');
    return window.__appMode==='online'?!einWillk.onlineSeen:!einWillk.localSeen;
  }catch(_e){return false}
}
async function einWillkLaden(){
  try{
    const r=await fetch('/api/user-prefs/mode-intro',{credentials:'same-origin'});
    if(!r.ok)return;
    const d=await r.json();
    const p=d&&d.prefs;
    if(p&&typeof p==='object')einWillk={version:1,localSeen:!!p.localSeen,onlineSeen:!!p.onlineSeen};
  }catch(_e){}
}
function einWillkommenSchalten(an){return einWillkSetzen(an)}
async function einWillkSetzen(an){
  const modus=window.__appMode==='online'?'online':'local';
  const neu={version:1,localSeen:einWillk.localSeen,onlineSeen:einWillk.onlineSeen};
  if(modus==='online')neu.onlineSeen=!an;else neu.localSeen=!an;
  try{
    if(einIstOnline()){
      const r=await fetch('/api/user-prefs/mode-intro',{method:'PUT',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs:neu})});
      if(!r.ok)throw new Error('HTTP '+r.status);
    }
    /* Lokal/Datei-Betrieb: /api/user-prefs liegt hinter requireOnlineMode - der PUT lief in
       eine 403 und der Schalter meldete Fehler, obwohl der localStorage-Weg (merken, unten)
       voellig genuegt. Dort entscheidet der Intro-Block ohnehin per ODER ueber beide Speicher. */
    einWillk=neu;
    /* Der Modus-Intro-Block entscheidet mit ODER (Server ODER localStorage-Rückfall ODER
       bueroLocal). Nur das Server-Merkmal zurückzusetzen wirkte deshalb NIE - wer die
       Einführung je weggeklickt hatte, sah sie nie wieder (Review-Befund). */
    if(window.__modeIntro&&typeof window.__modeIntro.merken==='function')
      window.__modeIntro.merken(modus,!an);
    T(an?'Der Willkommensbildschirm erscheint beim nächsten Start wieder.':'Der Willkommensbildschirm bleibt künftig aus.');
  }catch(_e){T('Der Willkommensbildschirm konnte nicht umgestellt werden.')}
}

// ---------- Datenhaltung ----------
let einVorgaben=null;   // Array der Vorgabe-Zeilen
let einRollenDaten=null;// {rollen:[],zuweisungen:{}}
let einLadefehler=false;
let einNutzerliste=null;// Admin: /api/admin/users (für Personen-Vorgaben + Rollenzuweisung)

async function einLaden(erzwingen){
  if(einVorgaben!==null&&einRollenDaten!==null&&!erzwingen)return;
  einLadefehler=false;
  /* Vorführung: keine Serverabfrage (sie liefe in die 403-Schranke und setzte den
     fail-closed-Schreibwächter). Leere Stände bedeuten: keine Bürovorgaben, keine Rollen -
     jede/r arbeitet mit den eigenen Werten, genau wie es die Vorführung tut. */
  if(window.__demoModus){einVorgaben=einVorgaben||[];einRollenDaten=einRollenDaten||{rollen:[],zuweisungen:{}};return;}
  try{
    const [v,r]=await Promise.all([
      fetch('/api/office-json/einstellungs_vorgaben',{credentials:'same-origin'}),
      fetch('/api/office-json/rollen',{credentials:'same-origin'})
    ]);
    // Review 27.08.: Ein HTTP-Fehler darf einen bereits geladenen Stand NIE durch den
    // Leerstand ersetzen - sonst baut das nächste Speichern den ganzen Blob aus dem Nichts
    // neu auf und löscht alle Vorgaben bzw. Rollen (bestätigter Befund, Schwere hoch).
    if(v.ok){
      const vd=await v.json();
      einVorgaben=(vd&&vd.data&&Array.isArray(vd.data.vorgaben))?vd.data.vorgaben:[];
    }else einLadefehler=true;
    if(r.ok){
      const rd=await r.json();
      einRollenDaten=(rd&&rd.data&&typeof rd.data==='object')?
        {rollen:Array.isArray(rd.data.rollen)?rd.data.rollen:[],zuweisungen:(rd.data.zuweisungen&&typeof rd.data.zuweisungen==='object')?rd.data.zuweisungen:{}}
        :{rollen:[],zuweisungen:{}};
    }else einLadefehler=true;
    if(einVorgaben===null)einVorgaben=[];
    if(einRollenDaten===null)einRollenDaten={rollen:[],zuweisungen:{}};
  }catch(_e){
    // Fail-open nur fürs LESEN (niemand wird ausgesperrt); das SCHREIBEN sperrt der
    // einLadefehler-Wächter in den Speicher-Helfern fail-closed.
    einVorgaben=einVorgaben||[];einRollenDaten=einRollenDaten||{rollen:[],zuweisungen:{}};einLadefehler=true;
  }
}
function einMeineRolleId(userId){
  try{return (einRollenDaten&&einRollenDaten.zuweisungen&&einRollenDaten.zuweisungen[String(userId)])||''}catch(_e){return ''}
}
function einRolleName(rolleId){
  try{const r=(einRollenDaten.rollen||[]).find(x=>x.id===rolleId);return r?r.name:''}catch(_e){return ''}
}
// Auflösung: Person > Rolle > Büro. Liefert die GENAUESTE vorhandene Vorgabe-Zeile oder undefined.
// (Die ui_prefs-Altvorgaben bleiben bewusst außen vor - sie sind der Rückfall der Leser selbst.)
function einAufloesen(key,userId){
  if(!Array.isArray(einVorgaben))return undefined;
  const uid=String(userId==null?'':userId);
  const rolle=einMeineRolleId(uid);
  let beste;
  for(const z of einVorgaben){
    if(!z||z.key!==key)continue;
    if(z.stufe==='person'&&String(z.ziel)===uid)return {wert:z.wert,zwingend:!!z.zwingend,stufe:'person',ziel:z.ziel};
    if(z.stufe==='rolle'&&rolle&&String(z.ziel)===String(rolle)){beste={wert:z.wert,zwingend:!!z.zwingend,stufe:'rolle',ziel:z.ziel};}
    else if(z.stufe==='buero'&&(!beste||beste.stufe!=='rolle')){beste={wert:z.wert,zwingend:!!z.zwingend,stufe:'buero',ziel:''};}
  }
  return beste;
}
// Synchrone Schnittstelle für die Effektiv-Leser im ganzen Programm (stil, dlTarget, …).
window.__einstellungenVorgabe=function(key){
  try{
    if(window.__appMode!=='online'||!window.__currentUser)return undefined;
    return einAufloesen(key,window.__currentUser.id);
  }catch(_e){return undefined}
};
// Sperr-Helfer für die beiden „eigene Abwandlungen erlaubt?"-Schalter (Vorlagen/Betreff):
// gesperrt genau dann, wenn eine Vorgabe existiert und ihr Wert AUS ist.
window.__eigeneWahlGesperrt=function(key){
  try{const v=window.__einstellungenVorgabe(key);return !!(v&&v.wert===false)}catch(_e){return false}
};

// ---------- Anwenden beim Login: Vorgaben laden, Theme-Zwang durchsetzen ----------
/* Je Konto ein eigener Merker: mit EINEM globalen Schlüssel übernahm am gemeinsamen Browser
   die nächste Person die gemerkte Farbwahl der vorherigen - und persist:true schrieb sie ihr
   serverseitig fest (Review-Befund). */
function einThemeMerkerSchluessel(){
  const u=window.__currentUser||{};
  const kennung=(u.id!==undefined&&u.id!==null&&String(u.id)!=='')?('id-'+u.id)
    :(u.username?('name-'+String(u.username).toLowerCase()):'unbekannt');
  return 'betreuungsbuero.theme.vorZwang:'+kennung;
}
function einThemeAnwenden(){
  try{
    if(!window.AppTheme)return;
    const f=window.__einstellungenVorgabe('darstellung.farbschema');
    const a=window.__einstellungenVorgabe('darstellung.dunkelAutomatik');
    const zwang=!!((f&&f.zwingend)||(a&&a.zwingend));
    if(zwang){
      // Review-Befund „Theme-Zwang klebt": setPreference schreibt auch bei persist:false in
      // den localStorage und überschreibt so die eigene Wahl. Deshalb wird die eigene Wahl
      // VOR dem ersten Erzwingen gemerkt und beim Wegfall der Vorgabe wiederhergestellt
      // (persist:true stellt sie auch serverseitig wieder her - ein während des Zwangs
      // gelaufenes save() hätte sonst den Zwangswert als eigene Wahl festgeschrieben).
      try{
        const mk=einThemeMerkerSchluessel();
        if(!localStorage.getItem(mk)){
          const st=window.AppTheme.getState();
          localStorage.setItem(mk,JSON.stringify({preference:st.preference,scheduleEnabled:!!st.scheduleEnabled}));
        }
      }catch(_e2){}
      if(a&&a.zwingend)window.AppTheme.setScheduleEnabled(!!a.wert,{persist:false});
      if(f&&f.zwingend)window.AppTheme.setPreference(f.wert==='dunkel'?'dark':'light',{persist:false});
    }else{
      let roh=null,mk2='';
      try{mk2=einThemeMerkerSchluessel();roh=localStorage.getItem(mk2)}catch(_e3){}
      if(roh){
        try{localStorage.removeItem(mk2)}catch(_e4){}
        const alt=JSON.parse(roh);
        if(alt&&(alt.preference==='light'||alt.preference==='dark'))window.AppTheme.setPreference(alt.preference,{persist:true});
        if(alt)window.AppTheme.setScheduleEnabled(!!alt.scheduleEnabled,{persist:true});
      }
    }
  }catch(_e){}
}
// Der Kopfzeilen-Umschalter (Sonne/Mond) respektiert eine zwingende Farbschema-Vorgabe.
(function(){
  const orig=window.AppTheme&&window.AppTheme.togglePreference;
  if(!orig)return;
  window.AppTheme.togglePreference=async function(){
    const f=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('darstellung.farbschema');
    if(f&&f.zwingend){T('Die Darstellung ist vom Büro festgelegt.');return {locked:true};}
    return orig.apply(window.AppTheme,arguments);
  };
})();
// Auch der klassische Dialog („Meine Einstellungen"; im Lokal-Modus über das Nutzer-Menü, online
// gar nicht erreichbar) respektiert eine zwingende Darstellungs-Vorgabe - sonst wäre der Zwang
// dort in zwei Klicks umgangen (Review-Befund).
['__msThemePreference','__msThemeSchedule'].forEach(name=>{
  const orig=window[name];
  if(typeof orig!=='function')return;
  window[name]=function(){
    const key=name==='__msThemePreference'?'darstellung.farbschema':'darstellung.dunkelAutomatik';
    const v=window.__einstellungenVorgabe&&window.__einstellungenVorgabe(key);
    if(v&&v.zwingend){T('Die Darstellung ist vom Büro festgelegt.');return}
    return orig.apply(this,arguments);
  };
});
// Die Vereinheitlichungs-Klasse gilt NUR online. Sie wird beim Start abgeraeumt, damit ein
// geerbter Zustand (Aussendienst-Datei, Moduswechsel) die Einstellungen nicht dauerhaft
// verbirgt (Review-Befund).
try{document.documentElement.classList.remove('eo-vereint');}catch(_e){}
/* Der Modus-Intro-Block startet auf demselben Ereignis. Ohne dieses Versprechen wäre offen,
   wer zuerst fertig ist - eine Bürovorgabe „Willkommensbildschirm aus" hätte beim ersten
   Start ins Leere gegriffen. */
let einBereitP=null;
window.__einVorgabenBereit=function(){return einBereitP||Promise.resolve()};
function einDateiEinstiegInstall(){
  /* Lokal ersetzt der Nutzer-Menü-Eintrag „Einstellungen" die abgelöste Gruppe. Im DATEI-
     Betrieb (kein Konto) gibt es kein Nutzer-Menü - deshalb ein eigener Knopf an der Stelle
     der versteckten Gruppe. Online existiert er nicht (Einstieg = Nutzer-Menü + Zahnrad). */
  if(window.__currentUser||window.__adSnapshotId)return;
  document.querySelectorAll('details[data-group-verbindungen]').forEach(g=>{
    if(!g.parentElement||g.parentElement.querySelector('[data-ein-datei-einstieg]'))return;
    const b=document.createElement('button');
    b.type='button';b.setAttribute('data-ein-datei-einstieg','1');
    b.className='service-accounts-btn';
    b.textContent='Einstellungen';
    b.addEventListener('click',()=>{if(window.openEinstellungenApp)window.openEinstellungenApp()});
    g.parentElement.insertBefore(b,g);
  });
}
window.addEventListener('appLoginReady',async e=>{
  /* Die Außendienst-Datei behält ihre reduzierte Seitenleiste - ihr Aufräumer regelt sie. */
  if(window.__adSnapshotId){
    try{document.documentElement.classList.remove('eo-vereint');}catch(_e2){}
    return;
  }
  /* Seit 30.08.2026 gilt das in ALLEN Betriebsarten: die abgelöste Einstellungen-Gruppe
     verschwindet auch lokal und im Datei-Betrieb; der Weg ist überall dieses Menü.
     VOR den Netzabrufen setzen: sonst stünde die Gruppe für die Dauer des Ladens sichtbar
     in der Seitenleiste und verschwände dann vor den Augen. */
  try{document.documentElement.classList.add('eo-vereint');}catch(_e3){}
  if(!e||!e.detail||e.detail.mode!=='online'){
    einDateiEinstiegInstall();
    return;
  }
  einBereitP=einLaden(true);
  await einBereitP;
  einThemeAnwenden();
  einSidebarInstall();
});

// ---------- Rechte-Kurzprüfungen ----------
function einIstAdmin(){const u=window.__currentUser||{};return !!u.isAdmin}
function einDarfVorgaben(){
  /* Vorgaben (Buero/Rolle/Person) leben in office_json hinter requireOnlineMode - lokal war
     jede „Setzen"-Box und das Dateinamen-Buero-Panel eine 403-Falle mit irrefuehrendem Rat
     (Skeptiker-Fund 30.08.). Online-only, dann erst die Rechte. */
  if(window.__appMode!=='online')return false;
  const u=window.__currentUser||{};return !!(u.isAdmin||u.canManageOfficeProfile)}
function einDarf(recht){const u=window.__currentUser||{};if(u.isAdmin)return true;return window.__menuPermissionAllowed?window.__menuPermissionAllowed(recht):true}

// Icon-Satz des freigegebenen Entwurfs 2 (mockups/einstellungen-online-v1.html): 24×24,
// Kontur, stroke-width 1.8 – wo die Anwendung ein Zeichen hat, ist der Pfad wortgleich.
const EIN_ICONS={
  audit:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v4l3 2"/>',
  aussendienst:'<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><path d="M5 12h14M7 17h10"/><circle cx="6" cy="17" r="2"/><circle cx="18" cy="17" r="2"/>',
  banking:'<path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 21h20M12 3l9 5H3z"/>',
  benachrichtigung:'<path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  darstellung:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dateinamen:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
  datenadmin:'<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
  datenschutz:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  diagnose:'<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  erweiterung:'<path d="M5 6h3a2.5 2.5 0 1 1 5 0h4a1 1 0 0 1 1 1v3a2.5 2.5 0 1 1 0 5v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/>',
  explorer:'<path d="M3 6h7l2 2h9v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  faelle:'<path d="m12 3 9 4.5-9 4.5-9-4.5L12 3z"/><path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>',
  formulare:'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M8 12h8M8 16h5"/>',
  herkunft:'<path d="M6 3v12"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9v3a6 6 0 0 1-6 6H9"/>',
  kalender:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  karten:'<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  ki:'<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="m19 15 .7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
  konto:'<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M17 6l3 3M14 9l3 3"/>',
  lokal:'<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M8 21h8M12 16v5"/>',
  demo:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M5 3l-2 2M19 3l2 2"/>',
  mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  mcp:'<path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/>',
  nutzer:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  prompts:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M7 8h10M7 12h6"/>',
  rollen:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16.6a3.4 3.4 0 0 1 6.4 0M15 9.5h4M15 13.5h4"/>',
  sicherung:'<path d="M21 8v13H3V8"/><rect x="1" y="3" width="22" height="5" rx="1"/><path d="M10 12h4"/>',
  stammdaten:'<path d="M3 21h18M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M15 21V9h4a2 2 0 0 1 2 2v10"/><path d="M9 7h2M9 11h2M9 15h2"/>',
  briefkopf:'<path d="M4 4h16v16H4z"/><path d="M4 9h16M8 13h8M8 16h5"/>',
  unterschriften:'<path d="M12 19h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  versand:'<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
  vertretung:'<circle cx="9" cy="6.5" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 8h5l-2-2M21 13h-5l2 2"/>',
  vorschlaege:'<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>'
};
function einIc(n){
  return '<svg class="set-nav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    +(EIN_ICONS[n]||EIN_ICONS.dateinamen)+'</svg>';
}
// ---------- Navigation (Struktur aus dem freigegebenen Entwurf 2) ----------
// JEDER Bereich rendert seinen Inhalt IM Dialog (Nutzer-Rückmeldung 27.08.: „die Bereiche
// ziehen IN den Dialog" - keine Verweise auf getrennte Dialoge). Einzige Ausnahme ist der
// Außendienst: der ist ein Arbeitsmodus mit eigenem Ablauf, kein Einstellungsdialog.
/* Gruppenlogik (Nutzerwunsch 30.08.2026 „sortiere die linke Leiste sinnvoll"): vom
   Persönlichen zum Bürolichen zum Technischen. „Büroführung" ist aufgelöst - Personen/
   Rollen/Vertretung gehören ZU den Bürostammdaten, nicht ans Ende hinter die Fachmodule.
   Die drei KI-Einträge stehen als eigene Gruppe beieinander, und alles Daten-/Betriebs-
   lastige (Datenadministration, Datenschutz, Log, Diagnose, Lokal-Modus) bildet den
   Schluss - Systemdiagnose ist Serverzustand, kein Arbeitsplatz-Thema. */
/* Modus-Freigaben (30.08.2026, Beschluss „das Menü ist der Standard ALLER Betriebsarten"):
   lokal:true  = im Lokal-Modus (angemeldete Sitzung) verfügbar,
   datei:true  = auch im Datei-Betrieb ohne Konto (Standalone).
   FAIL-CLOSED: ohne Flag existiert ein Bereich nur online - ein neuer Bereich erscheint
   lokal erst nach bewusster Prüfung, dass seine Bausteine ohne Server tragen. Wichtig,
   weil permissionValue(null,…) im Datei-Betrieb JEDES recht:-Gate mit true beantwortet -
   die Rechte filtern dort nichts, nur diese Flags tun es. */
const EIN_NAV=[
  ['Überblick',[
    {id:'herkunft',name:'Woher kommt was',lokal:true,datei:true}]],
  ['Arbeitsplatz',[
    {id:'darstellung',name:'Darstellung & Bedienung',lokal:true,datei:true},
    {id:'benachrichtigung',name:'Benachrichtigungen'},
    {id:'dateinamen',name:'Dateinamen & Betreff',lokal:true,datei:true},
    {id:'konto',name:'Konto & Anmeldung',lokal:true}]],
  ['Büro',[
    {id:'stammdaten',name:'Bürostammdaten',recht:'menuSettingsOfficeProfile',lokal:true,datei:true},
    /* Briefkopf-Editor (06.09.2026): Aufbau, Felder, Farben und Fusszeile der Briefe. Traegt lokal
       und im Datei-Betrieb (bueroLocal.briefkopf), Bearbeiten lokal fuer jede Person.
       Nacharbeit 06.09.2026 P3: fuer ALLE angemeldeten Personen sichtbar - kein recht:-Gate mehr, das
       Menuerecht menuSettingsOfficeProfile steuert am Briefkopf nichts. Wer die Buerovorgabe nicht
       gestalten darf (weder Admin noch canManageOfficeProfile; Schranke in EIN_EINBETT.briefkopf),
       sieht die Nur-Lese-Ansicht mit dem bedienbaren Abschnitt „Meine Anpassung“ ganz oben. */
    {id:'briefkopf',name:'Briefkopf',lokal:true,datei:true},
    /* Personenregister (Etappe 1, 29.08.2026): aus "Nutzer & Rechte" wird das EINE
       Personenverzeichnis - mit Konto, ohne Konto, extern. */
    {id:'nutzer',name:'Personen',admin:true},
    {id:'rollen',name:'Rollen & Vorgaben',admin:true},
    {id:'vertretung',name:'Vertretung',demo:true,sichtbar:()=>einIstAdmin()||!!window.__demoModus},
    /* Nicht mehr admin-only: die eigene Unterschrift braucht jede Person - genau deshalb
       hatte sie früher einen zweiten Platz unter „Konto & Anmeldung". */
    {id:'unterschriften',name:'Unterschriften',lokal:true,datei:true},
    {id:'formulare',name:'Vorlagen & Formulare',admin:true},
    {id:'vorschlaege',name:'Vorschlagslisten',admin:true,lokal:true}]],
  ['Kommunikation',[
    {id:'mail',name:'Mail-Einstellungen',recht:'menuSettingsMail'},
    {id:'versand',name:'Versandwege',lokal:true,datei:true},
    {id:'kalender',name:'Kalender, Aufgaben & Kontakte',recht:'menuSettingsCalendarContacts'}]],
  ['Fachmodule',[
    {id:'explorer',name:'Datei-Explorer & Ablage',recht:'menuSettingsFileExplorer'},
    {id:'banking',name:'Banking',recht:'menuSettingsBanking'},
    {id:'karten',name:'Karten',recht:'menuSettingsMaps',lokal:true,datei:true},
    {id:'aussendienst',name:'Außendienst',art:'bruecke',recht:'menuAdminFieldService',lokal:true,
     oeffnen:()=>window.__adOpen?window.__adOpen():fehlt()},
    {id:'erweiterung',name:'Browser-Erweiterung',
     sichtbar:()=>einIstAdmin()||einDarf('useExtension')}]],
  ['KI',[
    {id:'ki',name:'KI-Direktverbindung',recht:'menuSettingsAi',lokal:true,datei:true},
    {id:'prompts',name:'Promptbibliothek',admin:true},
    {id:'mcp',name:'KI-Fernzugriff (MCP)',admin:true}]],
  ['Daten & Betrieb',[
    {id:'datenadmin',name:'Datenadministration',recht:'menuSettingsDataAdmin',lokal:true,datei:true},
    // Datenschutz/Audit bewusst admin-only: die eingebetteten Verwaltungs-Tabs sprechen
    // admin-gegatete Routen - ein Nicht-Admin bekäme nur 403-Sackgassen (Review 27.08.).
    {id:'datenschutz',name:'Datenschutz',admin:true,lokal:true},
    {id:'audit',name:'Verarbeitungs-Log',admin:true},
    {id:'diagnose',name:'Systemdiagnose',recht:'menuSettingsSystem',lokal:true,datei:true},
    {id:'systemzeit',name:'Systemzeit & Zeitzone',admin:true},
    {id:'lokal',name:'Lokaler Modus',admin:true,lokal:true},
    /* Demo-Modus (Nutzerentscheid 30.08.2026): eigener Eintrag direkt unter dem Lokalen
       Modus - nur online sichtbar (kein lokal-/datei-Flag), nur fuer Admins: geschaltet
       wird die Vorfuehrung aus der echten Online-Sitzung heraus. */
    {id:'demo',name:'Demo-Modus',admin:true}]]
];
// Einbett-Landkarte der „einfachen" Bereiche: ein Wirt, ein Bauer. Die gemischten Seiten
// (versand, konto, mail, ki, karten, kalender, diagnose) haben eigene Bauer weiter unten.
/* ══════════ Quelle der KI-Zugangsdaten (Nutzerentscheidung 27.08.2026) ══════════ */
/* Der Umschalter „Büro-Vorgabe / Eigene Zugangsdaten" ist ERSATZLOS ENTFALLEN
   (Nutzerentscheidung 30.08.2026). Neue, einfache Regel, an EINER Stelle durchgesetzt:
   Hat das Büro für einen Anbieter einen Schlüssel hinterlegt, gilt der - für alle. Wo das
   Büro nichts hat, trägt jede Person ihren eigenen ein. Die Auflösung passiert je Anbieter
   serverseitig (auth/routes.js: aiJeAnbieter) und im providerCall-Wrapper.
   Warum weg: Es gab drei Speicher, zwei Masken und einen Umschalter für dieselbe Sache -
   niemand konnte mehr sagen, welcher Schlüssel tatsächlich benutzt wird. Wer abweichen soll,
   bekommt vom Büro für diesen Anbieter einfach keinen Schlüssel.
   einKiDarfEigene bleibt: das Recht entscheidet weiterhin, ob eigene Werte SERVERSEITIG
   (geräteübergreifend) hinterlegt werden dürfen. */
function einKiDarfEigene(){
  try{const u=window.__currentUser||{};return !!(u.isAdmin||u.canManageCredentials);}catch(_e){return false}
}
window.__einKiDarfEigene=einKiDarfEigene;

/* Demo-Modus-Seite (Nutzerauftrag 30.08.2026): Schalter + Kontenuebersicht + Spielregeln.
   Der Schalter legt beim Einschalten die zwanzig Vorfuehrkonten an (Server) und raeumt beim
   Ausschalten deren Chats ab; die Login-Seite blendet den Demo-Zugang entsprechend ein/aus. */
async function einSeiteSystemzeit(host){
  host.innerHTML='<p class="set-hilfe">Systemzeit wird geladen …</p>';
  try{
    const response=await fetch('/api/admin/system-time',{credentials:'same-origin'});
    const settings=await response.json();if(!response.ok)throw new Error(settings.error||'Systemzeit nicht verfügbar.');
    const zones=[...new Set(['Europe/Berlin','UTC',settings.timeZone,...(Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):['Europe/Vienna','Europe/Zurich','Europe/London','America/New_York','Asia/Tokyo'])])];
    host.innerHTML='<div class="ms-card"><label for="officeTimeZone">Zeitzone des Büros</label><select id="officeTimeZone"></select><p data-system-time-now></p><p class="set-hilfe">Die Serveruhr wird automatisch synchronisiert. Diese Einstellung bestimmt die Darstellung der Uhrzeit, einschließlich Sommer- und Winterzeit. Gespeicherte Zeitpunkte bleiben erhalten.</p><button type="button" class="btn" data-system-time-save>Speichern</button><p role="status" data-system-time-status></p></div>';
    const select=host.querySelector('select');
    zones.forEach(zone=>select.add(new Option(zone,zone,false,zone===settings.timeZone)));
    const clock=host.querySelector('[data-system-time-now]');
    const preview=()=>{clock.textContent='Serverzeit: '+new Date(settings.now).toLocaleString('de-DE',{timeZone:select.value,timeZoneName:'short'});};
    select.onchange=preview;preview();
    host.querySelector('[data-system-time-save]').onclick=async function(){
      this.disabled=true;const status=host.querySelector('[data-system-time-status]');status.textContent='Wird gespeichert …';
      try{
        const r=await fetch('/api/admin/system-time',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({timeZone:select.value})});
        const saved=await r.json();if(!r.ok)throw new Error(saved.error||'Speichern fehlgeschlagen.');
        if(window.__currentUser)window.__currentUser.systemTime=saved;
        settings.now=saved.now;preview();status.textContent='Zeitzone gespeichert.';
      }catch(error){status.textContent=error.message;}finally{this.disabled=false;}
    };
  }catch(error){host.textContent=error.message;}
}

async function einSeiteDemoModus(host){
  host.innerHTML='<p class="set-hilfe">Der Demo-Zustand wird geladen …</p>';
  let stand=null;
  try{
    const r=await fetch('/api/demo/schalter',{credentials:'same-origin'});
    if(!r.ok)throw new Error('Serverfehler '+r.status);
    stand=await r.json();
  }catch(fehler){
    host.innerHTML='<div class="set-warnung">Der Demo-Zustand ist nicht abrufbar: '+String(fehler&&fehler.message||fehler)+'</div>';
    return;
  }
  const an=!!stand.an;
  const konten=[];
  /* Zwei Reihen (Nutzerentscheid 30.08.2026): Mitarbeitersicht und Verwaltungssicht - nur so
     zeigt die Vorführung auch Personen, Rollen und Bürovorgaben wie der Online-Betrieb. */
  for(let i=1;i<=20;i++)konten.push('<tr><td>Demo'+i+'</td><td>Demopasswort'+i+'</td><td>Mitarbeitende/r</td></tr>');
  for(let i=1;i<=20;i++)konten.push('<tr><td>DemoAdmin'+i+'</td><td>DemoAdminPasswort'+i+'</td><td>Administration</td></tr>');
  host.innerHTML=''
    +'<div class="review-card">'
    +'<h3 style="margin-top:0">Vorführbetrieb '+(an?'<span style="color:#2f8a4c">– eingeschaltet</span>':'<span style="color:#8a6d3b">– ausgeschaltet</span>')+'</h3>'
    +'<p class="set-hilfe" style="margin-top:4px">Auf der Anmeldeseite erscheint ein dritter Zugang „Demo". Wer sich dort anmeldet, sieht das '
    +'<strong>Betreuungsbüro Mustermensch</strong> mit fünf vollständig erfundenen Fällen samt Passfotos, Terminen, Aufgaben, Fahrten, '
    +'Rechnungen und einem Übungspostfach. Alle Änderungen bleiben nur im Arbeitsspeicher des Browsers – Neuladen stellt den Ausgangszustand wieder her. '
    +'Nur der Nutzerchat läuft echt über den Server: die Demo-Konten chatten miteinander (streng getrennt vom Büro-Chat; beim Ausschalten wird er geleert).</p>'
    +'<div class="button-row" style="margin-top:10px">'
    +'<button type="button" class="btn'+(an?' danger':'')+'" onclick="window.__demoSchalterSetzen('+(an?'false':'true')+',this)">'+(an?'Demo-Modus ausschalten':'Demo-Modus einschalten')+'</button>'
    +'</div>'
    +'</div>'
    +'<div class="review-card" style="margin-top:12px">'
    +'<h3 style="margin-top:0">Die zwanzig Vorführkonten</h3>'
    +'<p class="set-hilfe" style="margin-top:4px">Bewusst einfache, öffentliche Zugangsdaten – so können auch mehrere Personen gleichzeitig hinein '
    +'(zum Beispiel, um den Chat auszuprobieren). Die Konten haben keinerlei Rechte außerhalb der Vorführwelt.</p>'
    +'<div style="max-height:260px;overflow:auto;margin-top:8px"><table class="bu-table"><thead><tr><th>Nutzername</th><th>Passwort</th><th>Sicht</th></tr></thead><tbody>'
    +konten.join('')
    +'</tbody></table></div>'
    +'</div>';
}
window.__demoSchalterSetzen=async function(an,knopf){
  if(knopf)knopf.disabled=true;
  try{
    const r=await fetch('/api/demo/schalter',{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({an:!!an})});
    if(!r.ok){let m='Serverfehler '+r.status;try{m=(await r.json()).error||m;}catch(_e){}throw new Error(m);}
    if(typeof T==='function')T(an?'Der Demo-Modus ist eingeschaltet – die Anmeldeseite zeigt jetzt den Demo-Zugang.':'Der Demo-Modus ist ausgeschaltet; die Demo-Chats wurden geleert.');
    const host=document.querySelector('#einInhalt .set-einbett');
    if(host)einSeiteDemoModus(host);
  }catch(fehler){
    if(typeof T==='function')T('Das Umschalten ist fehlgeschlagen: '+(fehler&&fehler.message||fehler));
    if(knopf)knopf.disabled=false;
  }
};

function einAdminEinbetten(tab,host,zusatz){
  /* Umschalter-Zustand haftet nicht am Bereich (Skeptiker-Fund 30.08.) - jeder Bereichs-
     Einstieg beginnt im Online-Zweig. */
  try{if(window.__adminPanel&&window.__adminPanel.settingsModeReset)window.__adminPanel.settingsModeReset();}catch(_sm){}
  if(window.__adminPanel&&window.__adminPanel.renderTabInto)return window.__adminPanel.renderTabInto(tab,host,zusatz);
  host.innerHTML='<p class="set-hilfe">Das Verwaltungsmodul ist nicht geladen.</p>';
}
const EIN_EINBETT={
  stammdaten:{unter:'Die Stammdaten des Büros – gleiche Oberfläche wie bisher, hier eingebettet.',
    bauen:host=>{const u=window.__currentUser||{};
      const local=!!(window.isBueroLocalMode&&window.isBueroLocalMode());
      if(window.__officeProfileForm&&window.__officeProfileForm.renderInto)window.__officeProfileForm.renderInto(host,!(local||u.isAdmin||u.canManageOfficeProfile));
      else host.innerHTML='<p class="set-hilfe">Der Bürostammdaten-Baustein ist nicht geladen.</p>';}},
  /* EIN Ort für Unterschriften (Nutzerwunsch 27.08.): eigene und büroweit geteilte stehen
     ohnehin in DERSELBEN Liste - der frühere zweite Auftritt unter „Konto & Anmeldung" war
     dieselbe Liste mit weniger Rechten. Die Verwaltungsrechte hängen jetzt an der Person
     (Admins dürfen auch fremde Einträge ändern), nicht am Aufrufort. */
  unterschriften:{unter:'Ihre eigenen Unterschriften und alle büroweit geteilten. Sie stehen im Dokumenteneditor und im Exportmenü zur Auswahl.',
    bauen:host=>{host.id='einSigVerwHost';
      if(window.__sigUI&&window.__sigUI.mount)window.__sigUI.mount('einSigVerwHost',{verwaltung:einIstAdmin()});
      else host.innerHTML='<p class="set-hilfe">Der Unterschriften-Baustein ist nicht geladen.</p>';}},
  formulare:{unter:'Vordrucke und eigene Formulare des Büros.',
    bauen:host=>{if(window.__formulareditor&&window.__formulareditor.render)window.__formulareditor.render(host);
      else host.innerHTML='<p class="set-hilfe">Der Formulareditor ist nicht geladen.</p>';}},
  vorschlaege:{unter:'Vorschlagslisten für Eingabefelder.',
    bauen:host=>{if(window.__suggestionRegistry&&window.__suggestionRegistry.renderAdmin)window.__suggestionRegistry.renderAdmin(host);
      else host.innerHTML='<p class="set-hilfe">Der Vorschlagslisten-Baustein ist nicht geladen.</p>';}},
  /* Briefkopf (06.09.2026): Bearbeiten = Admin oder Buerostammdaten-Recht (lokal immer), sonst
     Nur-Lese-Ansicht - dieselbe Schranke wie die Buerostammdaten. Nacharbeit 06.09.2026 P3: die Seite
     ist fuer alle angemeldeten Personen sichtbar (EIN_NAV ohne recht:); readOnly haengt NICHT am
     Menuerecht menuSettingsOfficeProfile, sondern nur an isAdmin/canManageOfficeProfile (bzw. lokal
     nie). In der Nur-Lese-Ansicht bleibt „Meine Anpassung“ bedienbar. Der Editor (P2) haengt sich als
     window.__briefkopfEditor.render(host,{readOnly}) ein; bis dahin zeigt der Bereich den Stand
     der Vorgabe und den Sperrschalter (einBriefkopfVorlaeufig). Reichweiten-Marke wie im Mockup. */
  briefkopf:{unter:'Aufbau, Felder, Farben und Fußzeile der Briefe des Büros. Gilt für Anschreiben, Vorlagenbriefe, Freidokumente, Betreuerwechsel und den Kopf des Berichtsdrucks.',
    kopfAktion:()=>'<span class="set-reich set-reich-buero" title="Wer die Vorgabe setzt und für wen sie gilt"><b>Büro</b> · Vorgabe für alle</span>',
    bauen:host=>{const u=window.__currentUser||{};
      const local=!!(window.isBueroLocalMode&&window.isBueroLocalMode());
      const readOnly=!(local||u.isAdmin||u.canManageOfficeProfile);
      if(window.__briefkopfEditor&&typeof window.__briefkopfEditor.render==='function')return window.__briefkopfEditor.render(host,{readOnly});
      einBriefkopfVorlaeufig(host,readOnly);}},
  datenadmin:{unter:'Fälle einspielen, sichern und verwalten.',bauen:host=>einAdminEinbetten('dataadmin',host)},
  explorer:{unter:'Ablagestruktur, Papierkorb und Aufbewahrung des Datei-Explorers.',
    bauen:host=>{if(window.__dok&&typeof window.__dok.einstellungen==='function')window.__dok.einstellungen(host);
      else host.innerHTML='<p class="set-hilfe">Der Datei-Explorer-Baustein ist nicht geladen.</p>';}},
  banking:{unter:'Banking-Verbindung, Konten und Abruf.',
    bauen:host=>{if(window.__bankRenderSettings)window.__bankRenderSettings(host,{admin:einIstAdmin()});
      else host.innerHTML='<p class="set-hilfe">Der Banking-Baustein ist nicht geladen.</p>';}},
  prompts:{unter:'Die Promptbibliothek des Büros.',
    bauen:host=>{host.innerHTML=window.__aiPromptLibraryHTML?window.__aiPromptLibraryHTML('buero'):'<p class="set-hilfe">Die Promptbibliothek ist nicht geladen.</p>';}},
  mcp:{unter:'Externe KI-Programme wie ChatGPT oder Claude mit diesem Büro verbinden – mit den Rechten eines Nutzerkontos.',
    bauen:host=>{if(window.__mcpAdminRender)window.__mcpAdminRender(host);
      else host.innerHTML='<p class="set-hilfe">Der MCP-Baustein ist nicht geladen.</p>';}},
  /* Die eine Stelle für alles zur Erweiterung (Nutzerwunsch 27.08.): eigene Zugänge für
     jede berechtigte Person, darunter für Admins die Installationspakete. Die Zugangsliste
     kommt aus dem persönlichen Baustein - der kann für Admins ohnehin ALLE Nutzer zeigen,
     eine zweite Liste im Verwaltungsteil wäre eine Dublette (daher dort nurPakete). */
  erweiterung:{unter:'Zugänge und Installationspakete der Browser-Erweiterung „Formular-Assistent".',
    bauen:host=>{
      const admin=einIstAdmin();
      const darfExt=admin||(typeof window.__menuPermissionAllowed!=='function')||window.__menuPermissionAllowed('useExtension');
      host.innerHTML=(darfExt
          ?'<h4 class="set-abschnitt2" style="margin-top:0">Meine Zugänge</h4><div id="einExtEinbettHost" class="set-einbett"><p class="set-hilfe">Lade …</p></div>'
          :'<p class="set-hilfe">Für die Browser-Erweiterung fehlt Ihnen das Recht „Browser-Erweiterung nutzen".</p>')
        +(admin?'<h4 class="set-abschnitt2">Installationspakete (Verwaltung)</h4><div id="einExtPakete" class="set-einbett"></div>':'');
      if(darfExt&&window.__extTokens&&window.__extTokens.open)window.__extTokens.open();
      const pak=document.getElementById('einExtPakete');
      if(pak)einAdminEinbetten('extension',pak,{nurPakete:true});
    }},
  nutzer:{unter:'Alle Personen des Büros — mit Nutzerkonto, ohne Konto und externe — samt Profilen und den 83 Einzelrechten.',bauen:host=>einAdminEinbetten('users',host),
    /* Stand im Admin-Panel in der Kopfzeile der Hülle. Ohne diesen Knopf könnte im
       Einstellungsmenü NIEMAND eine Person anlegen (geprüft 27.08.). */
    kopfAktion:()=>'<button type="button" class="btn" onclick="window.__adminPanel&&window.__adminPanel.showPersonForm&&window.__adminPanel.showPersonForm()">Neue Person anlegen</button>'},
  vertretung:{unter:'Wer vertritt wen — nach Zeitraum bei Abwesenheit und dauerhaft je Fall.',bauen:host=>einAdminEinbetten('vertretung',host)},
  datenschutz:{unter:'VVT, TOM, Auskünfte und Datenpannen.',bauen:host=>einAdminEinbetten('datenschutz',host)},
  /* „Das Verarbeitungs-Log des Büros." sagte nur den Seitentitel noch einmal. Jetzt steht hier
     der Hauptsatz des Bausteins; der Baustein selbst zeigt eingebettet nur noch das
     Kleingedruckte (siehe renderAuditTab). */
  audit:{unter:'Büroweites Protokoll jeder ändernden Aktion und jeder Weitergabe nach außen – mit Nutzer, Zweck und Fallbezug (Art. 30 DSGVO).',bauen:host=>einAdminEinbetten('audit',host)},
  lokal:{unter:'Die Offline-Fassung der Anwendung.',bauen:host=>einAdminEinbetten('localmode',host)},
  demo:{unter:'Ein schaltbarer Vorführbetrieb: zwanzig Demo-Konten, fünf Musterfälle, alle Änderungen flüchtig.',bauen:host=>einSeiteDemoModus(host)},
  systemzeit:{unter:'Zeitzone für Zeitstempel und Protokolle des Büros.',bauen:host=>einSeiteSystemzeit(host)},
  diagnose:{unter:'Systemdiagnose und Qualitätssicherung.',
    bauen:host=>{host.id='einDiagEinbettHost';
      if(typeof showSystemDiagnostics==='function')showSystemDiagnostics();
      else host.innerHTML='<p class="set-hilfe">Die Diagnose ist nicht geladen.</p>';}}
};
function fehlt(){T('Dieser Bereich ist gerade nicht verfügbar.')}
/* Rückfall ohne Editor-Block (P1; seit P2 nur noch, wenn ein Aufräumer den Block entfernt hat):
   Stand der Buerovorgabe, Nur-Lese-Hinweis wie bei den Buerostammdaten und fuer Vorgabeberechtigte
   der Sperrschalter aus dem Katalog. Die Katalogzeile entsteht NACH einSeiteVerdrahten(host) der
   Seite, deshalb wird der Wirt hier eigens verdrahtet. */
function einBriefkopfVorlaeufig(host,readOnly){
  let gepflegt=false;
  try{gepflegt=!!(window.__briefkopfBuero&&window.__briefkopfBuero());}catch(_e){}
  let h=readOnly?'<div class="card" style="margin-bottom:12px;background:#fff8e1;border-color:#e8d18a"><p style="margin:0;font-size:12.5px">Nur-Lese-Ansicht — Änderungen am Briefkopf erfordern die Berechtigung „Bürostammdaten bearbeiten" oder Admin-Rechte.</p></div>':'';
  h+='<p class="set-hilfe"><strong>'+(gepflegt?'Eigener Briefkopf gepflegt':'Standard-Briefkopf gilt')+'.</strong> '
    +(gepflegt?'Das Büro hat eine eigene Vorgabe hinterlegt; sie gilt für alle Ausgaben.':'Gedruckt wird der bisherige Kopf: Name und Funktionszeile links, Kontaktblock rechts, Farbband mit Büroname, vierzeilige Fußzeile.')+'</p>'
    +'<p class="set-hilfe">Der Briefkopf-Editor (Bausteine · Vorschau · Eigenschaften) ist in dieser Auslieferung nicht geladen.</p>';
  const vorgaben=einDarfVorgaben()&&EIN_KAT_MAP['briefkopf.eigeneErlaubt'];
  if(vorgaben)h+='<div class="set-abschnitt">Bürovorgabe</div>'+einZeileHTML(EIN_KAT_MAP['briefkopf.eigeneErlaubt']);
  host.innerHTML=h;
  if(vorgaben)einSeiteVerdrahten(host);
}
/* ══════════ Indikatoren der Navigation (Nutzerwunsch 27.08.2026) ══════════
   Im Lokal-Modus trägt jeder Eintrag der Einstellungsleiste einen Indikator; beim Umbau aufs
   Online-Menü gingen sie verloren. Drei Quellen, in dieser Reihenfolge geprüft:

   1. `fremd`  – der Eintrag trägt DASSELBE data-…-status-Attribut wie der abgelöste
                 Leisten-Eintrag. Die BESTEHENDEN Aktualisierer (setIndicator, updateAIMenuUI …)
                 zielen per querySelectorAll darauf und füllen ihn von selbst. Kein neuer Code,
                 keine zweite Wahrheit über „ist das eingerichtet?".
   2. `eigen`  – eine Funktion, die NUR aus bereits geladenen Daten rechnet (einVorgaben,
                 einNPrefs, __uiPrefs, state). Kostet keinen Netzabruf.
   3. `zahl`   – ein Schlüssel aus GET /api/einstellungen-status (eine Abfrage beim Öffnen).
                 Fehlt das Feld, fehlt das Recht: dann bleibt der neutrale Punkt.

   Wo nichts davon zutrifft, steht ein neutraler Punkt MIT Erklärung im Titel - ein stummer
   grauer Punkt ohne Bedeutung wäre schlimmer als keiner. */
const EIN_STATUS={
  systemzeit:{eigen:()=>({ok:true,titel:'Zeitzone: '+window.__officeTimeZone()})},
  // ── 1. Geerbt von den Leisten-Indikatoren ──
  stammdaten:{fremd:'office-profile-status'},
  briefkopf:{eigen:()=>{
    let k=null;try{k=window.__briefkopfBuero?window.__briefkopfBuero():null;}catch(_e){}
    /* Nacharbeit 06.09.2026 P3: die Seite ist fuer alle sichtbar - auch eine (nur) gespeicherte
       persoenliche Anpassung (__briefkopfEigen) zaehlt als Einrichtungsstand (gruener Haken). */
    let e=null;try{e=window.__briefkopfEigen?window.__briefkopfEigen():null;}catch(_e){}
    /* Nacharbeit 06.09.2026 (Befund 6): eine vom Buero gesperrte Anpassung (Sperrschalter/Kartenfeld) wirkt
       nirgends - der Titel sagt das; der Haken bleibt, gespeichert ist sie. */
    let erlaubt=true;try{if(typeof window.__briefkopfEigenErlaubt==='function')erlaubt=!!window.__briefkopfEigenErlaubt();}catch(_e){}
    const zusatz=erlaubt?' · mit Ihrer Anpassung.':' · Ihre Anpassung ruht (vom Büro gesperrt).';
    if(k)return {ok:true,titel:e?'Eigener Briefkopf gepflegt'+zusatz:'Eigener Briefkopf gepflegt.'};
    return e?{ok:true,titel:'Standard-Briefkopf gilt'+zusatz}:{ok:false,titel:'Standard-Briefkopf gilt.'}}},
  versand:{fremd:'service-accounts-status'},
  mail:{fremd:'mail-settings-status'},
  kalender:{fremd:'calconn-status'},
  explorer:{fremd:'dok-settings-status'},
  banking:{fremd:'bank-status'},
  karten:{fremd:'map-settings-status'},
  /* NICHT mehr geerbt: data-ai-status hängt an state.ui.aiDirect.status - dem KI-Zustand des
     BROWSERS. Online wird die KI serverseitig eingerichtet, dieser Zustand bleibt leer, und der
     Punkt stand dauerhaft auf „Nicht geprüft" (am Prüfstand nachgewiesen). Die Serverzahl sagt,
     was online wirklich zählt. Lokal bleibt der alte Indikator in der Leiste unberührt. */
  /* Gruen erst nach erfolgreichem Verbindungstest (Nutzerwunsch 30.08.2026): ein
     hinterlegter Schluessel kann laengst abgelaufen sein. kiGeprueft zaehlt Anbieter mit
     gespeichertem Testerfolg; gemeldet wird der beim "Verbindung testen" mit Buero-Schluessel. */
  ki:{eigen:()=>{
    const n=einStatusZahlen?einStatusZahlen.ki:undefined;
    if(n===undefined||n===null)return null;
    if(!n)return {ok:false,titel:'Keine KI-Verbindung eingerichtet.'};
    const g=(einStatusZahlen&&einStatusZahlen.kiGeprueft)||0;
    return g?{ok:true,titel:n+' KI-Zugang/Zugänge eingerichtet, '+g+' erfolgreich geprüft.'}
      :{ok:false,titel:n+' KI-Zugang/Zugänge hinterlegt – noch keine Verbindung erfolgreich geprüft. Im Bereich „KI-Direktverbindung" auf „Verbindung testen" gehen.'};
  }},
  // ── 2. Aus bereits geladenen Daten ──
  herkunft:{eigen:()=>{const n=(einVorgaben||[]).length;
    return n?{zahl:n,titel:n+' Vorgabe(n) im Büro gesetzt.'}:{ok:false,titel:'Keine Vorgaben – jede Person wählt selbst.'}}},
  darstellung:{eigen:()=>{
    const eigen=!!(einTheme()||einDunkelAuto());
    return {ok:eigen,titel:eigen?'Eigene Darstellung gewählt.':'Standard-Darstellung.'}}},
  benachrichtigung:{eigen:()=>{
    const an=['notifyMail','notifyEvents','notifyTasks','notifyFristen'].filter(k=>window.__benachrichtigungAn&&window.__benachrichtigungAn(k)).length;
    return an?{zahl:an,titel:an+' von 4 Benachrichtigungen an.'}:{ok:false,titel:'Alle Benachrichtigungen aus.'}}},
  dateinamen:{eigen:()=>{
    let n=0;try{n=((window.__uiPrefs&&window.__uiPrefs.subjectTemplates)||[]).length;}catch(_e){}
    return n?{zahl:n,titel:n+' eigene Betreff-Baustein(e).'}:{ok:false,titel:'Keine eigenen Bausteine – Standard gilt.'}}},
  diagnose:{eigen:()=>{
    let f=0;try{f=((state&&state.ui&&state.ui.systemErrors)||[]).length;}catch(_e){}
    return f?{fehler:true,zahl:f,titel:f+' Eintrag/Einträge im Fehlerprotokoll.'}:{ok:true,titel:'Keine Fehler protokolliert.'}}},
  // ── 3. Aus der Status-Abfrage ──
  unterschriften:{zahl:'unterschriften',einheit:'Unterschrift(en) verfügbar.',leer:'Noch keine Unterschrift hinterlegt.'},
  erweiterung:{zahl:'erweiterung',einheit:'eigene(r) Zugang/Zugänge.',leer:'Noch kein Zugang angelegt.'},
  datenadmin:{zahl:'faelle',einheit:'Fall/Fälle auf dem Server.',leer:'Noch kein Fall auf dem Server.'},
  nutzer:{zahl:'personen',einheit:'aktive Person(en) im Verzeichnis.',leer:'Noch keine Person angelegt.'},
  rollen:{zahl:'rollen',einheit:'Rolle(n) angelegt.',leer:'Noch keine Rolle angelegt.'},
  mcp:{zahl:'mcp',einheit:'Fernzugriff-Zugang/Zugänge.',leer:'Kein Fernzugriff eingerichtet.'},
  audit:{zahl:'audit',einheit:'Eintrag/Einträge im Verarbeitungs-Log.',leer:'Log noch leer.'},
  formulare:{zahl:'formulare',einheit:'eigene Vorlage(n).',leer:'Noch keine eigene Vorlage.'},
  vorschlaege:{zahl:'vorschlaege',einheit:'Vorschlagsliste(n) gepflegt.',leer:'Noch keine Liste gepflegt.'},
  vertretung:{zahl:'vertretung',einheit:'Vertretungseintrag/-einträge.',leer:'Vertretungsplan noch leer.'},
  datenschutz:{zahl:'datenschutz',einheit:'VVT-/TOM-Eintrag/Einträge.',leer:'VVT und TOM noch leer.'},
  // ── Bewusst ohne Zustand: hier gibt es nichts zu melden, und das steht auch dran ──
  konto:{ohne:'Ihr Zugang – hier gibt es keinen Einrichtungsstand zu melden.'},
  prompts:{ohne:'Die Promptbibliothek des Büros – kein Einrichtungsstand.'},
  lokal:{ohne:'Die Offline-Fassung – kein Einrichtungsstand.'},
  demo:{ohne:'Vorführbetrieb mit Wegwerf-Daten – zwanzig Demo-Konten.'},
  aussendienst:{ohne:'Öffnet ein eigenes Modul.'}
};
let einStatusZahlen=null;   // Antwort von /api/einstellungen-status, null = noch nicht geladen

function einTheme(){try{return (window.__uiPrefs&&window.__uiPrefs.theme)||(window.bueroLocal&&window.bueroLocal.theme)||'';}catch(_e){return ''}}
function einDunkelAuto(){try{return !!((window.bueroLocal&&window.bueroLocal.autoDark)||(window.__uiPrefs&&window.__uiPrefs.autoDark));}catch(_e){return false}}

/* Der Indikator-Knoten je Eintrag. Trägt er ein Fremd-Attribut, bleibt er ABSICHTLICH leer -
   der bestehende Aktualisierer füllt Zeichen, Klasse und Titel. */
function einIndikatorHTML(id){
  /* data-ein-nav-ind ist der Aufhänger fürs Layout - KEINE Klasse: die fremden Aktualisierer
     setzen `el.className='ai-status-indicator …'` und wischen damit jede eigene Klasse weg
     (am Prüfstand aufgefallen: fünf Indikatoren verloren ihre Ausrichtung, sobald ihr
     Aktualisierer lief). Attribute überleben das. */
  const st=EIN_STATUS[id];
  const basis='<span class="ai-status-indicator" data-ein-nav-ind="1" ';
  if(!st)return basis+'title="Kein Einrichtungsstand hinterlegt.">•</span>';
  /* Fallback-Titel: bis der fremde Aktualisierer greift (oder wenn er still abbricht, etwa
     ohne Leseberechtigung), soll der Punkt nicht stumm sein. */
  if(st.fremd)return basis+'data-'+st.fremd+' title="Einrichtungsstand wird geprüft …">•</span>';
  return basis+'data-ein-ind="'+A(id)+'">•</span>';
}

/* Alles zeichnen, was NICHT von einem fremden Aktualisierer bedient wird. */
function einIndikatorenZeichnen(){
  document.querySelectorAll('[data-ein-ind]').forEach(el=>{
    const id=el.getAttribute('data-ein-ind');
    const st=EIN_STATUS[id]||{};
    let z;
    if(st.ohne){el.className='ai-status-indicator';el.textContent='•';el.title=st.ohne;return}
    if(st.eigen){try{z=st.eigen()}catch(_e){z=null}}
    else if(st.zahl){
      if(!einStatusZahlen){el.className='ai-status-indicator';el.textContent='•';el.title='Wird geladen …';return}
      const n=einStatusZahlen[st.zahl];
      /* Feld fehlt = Recht fehlt (der Server lässt es dann weg). Kein Zustand, keine Behauptung. */
      if(n===undefined||n===null){el.className='ai-status-indicator';el.textContent='•';
        el.title=einIstOnline()?'Für diesen Bereich dürfen Sie den Stand nicht abfragen.':(window.__demoModus?'In der Vorführung werden keine Serverzahlen abgefragt.':'Ohne Online-Modus keine Statuszahlen.');return}
      /* Der fruehere haken:true-Sonderweg (KI: "eingerichtet ja/nein") ist mit dem
         Pruefstatus-Umbau (30.08.2026) in die eigen-Funktion des KI-Eintrags gewandert. */
      z=n?{zahl:n,titel:n+' '+(st.einheit||'')}:{ok:false,titel:st.leer||''};
    }
    if(!z){el.className='ai-status-indicator';el.textContent='•';el.title='Stand nicht ermittelbar.';return}
    const klasse=z.fehler?'error':((z.zahl||z.ok)?'verified':'');
    el.className='ai-status-indicator'+(klasse?' '+klasse:'');
    /* Zahlen bis 99 direkt zeigen, darüber „99+" - der Kreis ist 18px breit. */
    el.textContent=z.zahl?(z.zahl>99?'99+':String(z.zahl)):(z.ok?'✓':'•');
    el.title=z.titel||'';
  });
}

/* Beim Öffnen: die Zahlen holen und die fremden Aktualisierer anstoßen. Beide Wege sind
   fehlertolerant - ein Indikator darf das Menü nie blockieren. */
/* Einmalige Anzeige der abgelösten Konto-Signaturen (Nutzerentscheidung 28.08.2026: „alle
   verwerfen"). Der Server hat die Texte beim ersten Start beiseitegelegt; hier bekommt das Büro
   sie noch EINMAL zu sehen, um sie bei Bedarf zu kopieren - danach werden sie endgültig
   gelöscht. Ohne diesen Zwischenschritt wäre das Verwerfen unsichtbar und unwiderruflich. */
async function einAbgeloesteSignaturen(){
  if(!einIstAdmin())return '';
  let d=null;
  try{
    const r=await fetch('/api/office-json/mail_signaturen_abgeloest',{credentials:'same-origin'});
    if(!r.ok)return '';
    d=(await r.json()).data;
  }catch(_e){return ''}
  const liste=(d&&Array.isArray(d.konten))?d.konten:[];
  if(!liste.length)return '';
  return '<div class="set-steuer" id="einSigAlt" style="margin:0 0 14px;border-color:var(--warn)">'
    +'<div class="set-steuer-titel">Entfernte Konto-Signaturen – bitte einmal ansehen</div>'
    +'<p class="set-hilfe" style="margin:0 0 8px">Signaturen einzelner Konten gibt es nicht mehr; jedes Konto verwendet jetzt die Büro- oder die persönliche Signatur. Diese Texte wurden dabei entfernt. Kopieren Sie, was Sie noch brauchen: Dieser Kasten verschwindet, sobald unten eine Signatur des Büros gespeichert ist – oder sofort über „Erledigt".</p>'
    +liste.map(k=>'<div style="margin:0 0 8px"><strong>'+E(k.label||k.id)+'</strong>'
      +'<pre style="white-space:pre-wrap;margin:3px 0 0;padding:7px 9px;background:var(--paper);border:1px solid var(--line);border-radius:7px;font:inherit;font-size:12px">'+E(String(k.signature||''))+'</pre></div>').join('')
    +'<button type="button" class="btn" data-ein-sig-alt-weg>Erledigt – Texte endgültig entfernen</button></div>';
}
/* Entscheidung 28.08.2026: „Löschen, sobald die neuen Texte stehen." Genau das - nicht früher.
   Solange die Büro-Signatur leer ist, bleiben die alten Texte stehen, sonst wären sie fort,
   bevor jemand sie übernehmen konnte. Gerufen wird das aus saveBueroSignatur, sobald dort ein
   nicht-leerer Text gespeichert wurde; der Knopf oben bleibt als Weg von Hand daneben. */
window.__einSigAltAbraeumen=async function(){
  const w=document.getElementById('einSigAlt');
  if(!w)return false;
  try{
    await fetch('/api/office-json/mail_signaturen_abgeloest',{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{konten:[]}})});
    w.remove();
    return true;
  }catch(_e){return false}
};
async function einStatusLaden(){
  try{
    const r=await fetch('/api/einstellungen-status',{credentials:'same-origin'});
    einStatusZahlen=r.ok?((await r.json()).status||{}):{};
  }catch(_e){einStatusZahlen={};}
  einIndikatorenZeichnen();
  einKiIndikatorZeichnen();
}
/* Der Schnellzugriff „KI-Direktverbindung" im Nutzer-Menü steht AUSSERHALB des Dialogs - er
   braucht denselben Stand, aber einen eigenen Zeichner. */
function einKiIndikatorZeichnen(){
  document.querySelectorAll('[data-ein-ki-status]').forEach(el=>{
    const n=einStatusZahlen?einStatusZahlen.ki:undefined;
    if(n===undefined||n===null){el.className='ai-status-indicator';el.textContent='•';el.title='KI-Stand nicht abrufbar.';return}
    /* Haken statt Zahl (Nutzerwunsch 29.08.2026 "Hier lieber einen Haken als eine Zahl");
       GRUEN aber erst nach erfolgreichem Verbindungstest (Nutzerwunsch 30.08.2026) - ein
       hinterlegter Schluessel allein beweist keine funktionierende Verbindung. */
    const g=(einStatusZahlen&&einStatusZahlen.kiGeprueft)||0;
    el.className='ai-status-indicator'+((n&&g)?' verified':'');
    el.textContent=(n&&g)?'✓':'•';
    el.title=n?(g?(n+' KI-Zugang/Zugänge eingerichtet, '+g+' erfolgreich geprüft.')
      :(n+' KI-Zugang/Zugänge hinterlegt – noch keine Verbindung erfolgreich geprüft.'))
      :'Keine KI-Verbindung eingerichtet.';
  });
}
/* Von aussen anstossbar: das Nutzer-Menü entsteht nach der Anmeldung, lange bevor jemand die
   Einstellungen öffnet. Holt die Zahlen einmalig nach, wenn sie noch fehlen. */
window.__einKiIndikator=async function(neu){
  if(window.__appMode!=='online')return;
  /* `neu` erzwingt eine frische Abfrage. Ohne das bliebe der Schnellzugriff auf dem Stand von
     vorhin stehen - eingerichtet wird die KI ja IM Menü, und danach ist der Zwischenspeicher
     überholt (am Prüfstand aufgefallen: Zugang angelegt, Punkt blieb grau). */
  if(neu||!einStatusZahlen){
    try{
      const r=await fetch('/api/einstellungen-status',{credentials:'same-origin'});
      einStatusZahlen=r.ok?((await r.json()).status||{}):{};
    }catch(_e){einStatusZahlen={};}
  }
  einKiIndikatorZeichnen();
};
function einFremdeIndikatorenAnstossen(){
  /* Diese Aktualisierer laufen sonst nur auf ihren eigenen Ereignissen (officeProfileReady,
     mapSettingsReady, appLoginReady …). Beim Öffnen des Menüs ist das längst vorbei, also
     hier erneut anstoßen - sonst bliebe der geerbte Indikator auf dem Anfangspunkt stehen. */
  /* Mail mit `sofort`: Der abgelöste Leisten-Eintrag steckt online zwar unter display:none,
     ist aber weiter im DOM - sein Lauf beim Anmelden findet ihn, setzt die 60-Sekunden-Drossel
     und unser Aufruf liefe wirkungslos ins Leere (am Prüfstand aufgefallen: der Indikator blieb
     auf dem Platzhaltertext stehen). Ein Menü-Öffnen ist eine bewusste Handlung - dafür ist
     genau eine Abfrage angemessen.
     NUR ONLINE (Fehlertest 30.08., nach dem Standard-Umbau): einRender läuft jetzt auch lokal,
     und `sofort=true` setzt die endgültige 403-Absage der Mail-Anzeige zurück UND umgeht die
     Minuten-Drossel - jeder Bereichswechsel erntete einen frischen 403 (gemessen: 14 Stück in
     einem Durchlauf). Lokal liegen diese Routen hinter requireOnlineMode, und die Bereiche
     Mail/Explorer/Banking sind dort ohnehin ausgeblendet - die drei netzgehenden Anstöße
     unterbleiben. Kalender-, Büro- und Karten-Anstoß arbeiten lokal aus Zwischenspeichern. */
  if(einIstOnline()){
    try{if(window.__updateMailSettingsIndicator)window.__updateMailSettingsIndicator(true);}catch(_e){}
    try{if(window.__dokSettingsIndikator)window.__dokSettingsIndikator();}catch(_e){}
    try{if(window.__bankRefreshIndicator)window.__bankRefreshIndicator();}catch(_e){}
  }
  try{if(window.__updateCalConnIndicator)window.__updateCalConnIndicator();}catch(_e){}
  try{if(typeof updateAIMenuUI==='function')updateAIMenuUI();}catch(_e){}
  try{window.dispatchEvent(new CustomEvent('officeProfileReady'));}catch(_e){}
  try{window.dispatchEvent(new CustomEvent('mapSettingsReady'));}catch(_e){}
}

function einIstOnline(){return window.__appMode==='online'}
function einNavModusOk(item){
  if(einIstOnline())return true;
  /* Vorführung zeigt dieselben Bereiche wie der Online-Betrieb (Nutzerentscheid 30.08.2026:
     „maximal identisch"). Einzige Ausnahme ist der Demo-Schalter selbst - er gehört der
     echten Online-Administration, sonst könnte sich die Vorführung selbst abschalten.
     Bereiche ohne Serverdaten zeigen ihre eigenen, ehrlichen Hinweise (die Attrappen für
     Banking, Kalender, Kontakte, Formulare, Dokumente und Fallverwaltung greifen davor). */
  if(window.__demoModus)return item.id!=='demo';
  if(!window.__currentUser)return !!item.datei;
  return !!item.lokal;
}
function einNavSichtbar(item){
  if(!einNavModusOk(item))return false;
  if(item.sichtbar)return !!item.sichtbar();
  if(item.admin)return einIstAdmin();
  if(item.recht)return einDarf(item.recht);
  return true;
}
function einNavItem(id){
  for(const g of EIN_NAV)for(const it of g[1])if(it.id===id)return it;
  return null;
}
/* Ein Bereich darf nur aktiv werden, wenn sein Navigations-Eintrag sichtbar waere - sonst
   wirkten die recht:/admin:-Gates nur auf die Knoepfe, nicht auf das Rendern. Erreichbar war
   das ueber die „oeffnen"-Knoepfe der Herkunftstabelle (Review-Befund). */
function einBereichErlaubt(id){
  if(id==='herkunft')return true;
  const it=einNavItem(id);
  return !!(it&&einNavSichtbar(it));
}

// ---------- Dialog ----------
let einAktiv='herkunft';
window.openEinstellungenApp=async function(bereich){
  /* Seit 30.08.2026 der Standard ALLER Betriebsarten. Einzige Ausnahme: die Außendienst-
     Datei - dort wird unterwegs bewusst nichts verstellt, ihr Aufräumer entfernt die
     Einstiege ohnehin (aussendienst-einstellungen-v1). */
  if(window.__adSnapshotId){T('In der Außendienst-Datei gibt es das Einstellungsmenü bewusst nicht - Änderungen laufen über die Rückgabedatei.');return}
  einAktiv=(bereich&&einBereichErlaubt(bereich))?bereich:'herkunft';
  const mt=document.getElementById('modalTitle');if(mt)mt.textContent='Einstellungen';
  const b=document.getElementById('modalBody');
  if(b)b.innerHTML='<div class="set-app"><p style="color:var(--muted);padding:14px">Lade Einstellungen …</p></div>';
  document.getElementById('modal').classList.remove('hidden');
  if(einIstOnline()){
    await einLaden(true);
    await einWillkLaden();
    await einNPrefsLaden();
    await einStatusLaden();
    if(einIstAdmin()&&einNutzerliste===null)await einNutzerLaden([]);
  }else{
    /* Lokal/Datei-Betrieb: KEINE Serverabrufe - sämtliche Einstellungs-Routen liegen hinter
       requireOnlineMode und antworteten einer Lokal-Sitzung mit 403 (dem Datei-Betrieb mit
       Netzfehlern). Leerer Zustand OHNE Fehlerflagge: einLadefehler=true zeigte sonst das
       Warnbanner „Vorgaben konnten nicht geladen werden", obwohl es hier keine gibt. */
    einVorgaben=einVorgaben||[];
    einRollenDaten=einRollenDaten||{rollen:[],zuweisungen:{}};
    einLadefehler=false;
    einStatusZahlen=einStatusZahlen||{};
  }
  // Nach den awaits nur rendern, wenn das Modal noch UNSER Ladeknoten ist - sonst hat der
  // Nutzer inzwischen einen anderen Dialog geöffnet/geschlossen (geteiltes #modalBody).
  const mo=document.getElementById('modal'),bo=document.getElementById('modalBody');
  if(!bo||!mo||mo.classList.contains('hidden')||!bo.querySelector('.set-app'))return;
  einRender();
};
/* Rollstand der Navigationsleiste. einRender() baut die Leiste bei JEDEM Seitenwechsel komplett
   neu - damit ist ihre Scrollposition weg, und sie sprang bei jedem Klick nach ganz oben zurueck
   (Nutzerfund 29.08.). Der Wert lebt ausserhalb der Funktion, damit er den Neuaufbau ueberdauert. */
let einNavRoll=0;
function einRender(){
  const b=document.getElementById('modalBody');if(!b)return;
  let nav='',mobileNav='';
  for(const [gruppe,items] of EIN_NAV){
    const sichtbare=items.filter(einNavSichtbar);
    if(!sichtbare.length)continue;
    nav+='<div class="set-nav-gruppe">'+E(gruppe)+'</div>';
    mobileNav+='<optgroup label="'+A(gruppe)+'">';
    for(const it of sichtbare){
      mobileNav+='<option value="'+A(it.id)+'"'+(it.id===einAktiv?' selected':'')+'>'+E(it.name)+(it.art==='bruecke'?' ↗':'')+'</option>';
      nav+='<button type="button" class="set-nav-btn'+(it.id===einAktiv?' aktiv':'')+'" data-ein-nav="'+A(it.id)+'">'
        +einIc(it.id)+'<span class="set-nav-text">'+E(it.name)+'</span>'
        +(it.art==='bruecke'?'<span class="set-ext">↗</span>':'')
        +einIndikatorHTML(it.id)+'</button>';
    }
    mobileNav+='</optgroup>';
  }
  if(!einIstOnline()){
    /* Sammelhinweis (Beschluss 30.08.2026): Was NUR am Betriebsmodus scheitert, wird unten
       EINMAL benannt - niemand hält die Software für kaputt, und die Leiste bleibt frei von
       einem Dutzend toter Einträge. Bereiche, die zusätzlich an admin:/recht: scheitern,
       werden nicht genannt (die sähe diese Person online genauso wenig). */
    const nurOnline=[];
    for(const g of EIN_NAV)for(const it of g[1]){
      if(einNavModusOk(it))continue;
      let sonst=true;
      if(it.sichtbar)sonst=!!it.sichtbar();
      else if(it.admin)sonst=einIstAdmin();
      else if(it.recht)sonst=einDarf(it.recht);
      if(sonst)nurOnline.push(it.name);
    }
    if(nurOnline.length){
      nav+='<div class="set-nav-gruppe">Nur im Online-Modus</div>'
        +'<p class="set-nav-nuronline" data-ein-nuronline>'+nurOnline.map(E).join(' · ')+'</p>';
    }
  }
  b.innerHTML='<div class="set-app">'
    +'<label class="set-nav-mobil">Einstellungsbereich<select id="einNavigationMobil">'+mobileNav+'</select></label>'
    +'<nav class="set-nav">'+nav+'</nav>'
    +'<div class="set-inhalt" id="einInhalt"></div>'
    +'</div>';
  const navigieren=async(id)=>{
      const it=EIN_NAV.flatMap(g=>g[1]).find(x=>x.id===id);
      if(!it)return;
      /* Lokale Bürofelder gehören zum Fall-/Bürobestand und speichern automatisch.
         Vor dem DOM-Austausch ausdrücklich leeren, damit ein sofortiger Rücksprung
         garantiert bereits die neuen Werte lädt. Online bleibt der Speichern-Knopf
         maßgeblich. */
      if(einAktiv==='stammdaten'&&!einIstOnline()&&window.__officeProfileForm?.flushLocal){
        try{await window.__officeProfileForm.flushLocal(document.getElementById('einEinbettWirt'));}catch(_e){}
      }
      if(it.art==='bruecke'){b.querySelector('#einNavigationMobil').value=einAktiv;it.oeffnen();return}
      einAktiv=it.id;einRender();
  };
  b.querySelector('#einNavigationMobil').addEventListener('change',ev=>navigieren(ev.target.value));
  b.querySelectorAll('[data-ein-nav]').forEach(btn=>{
    btn.addEventListener('click',()=>navigieren(btn.dataset.einNav));
  });
  /* Zwei Schritte, und beide sind noetig:
     (1) Den vorherigen Rollstand wiederherstellen - sonst beginnt die frisch gebaute Leiste bei 0
         und der Nutzer verliert bei jedem Klick seine Stelle in einer 20 Eintraege langen Liste.
     (2) Danach pruefen, ob der GEWAEHLTE Eintrag ueberhaupt im Bild steht. Er kann es nach dem
         Wiederherstellen nicht sein - etwa wenn der Sprung aus einem Querverweis kam
         (__einSpringe) statt aus einem Klick in der Leiste. Dann wird er mittig gestellt.
     Nur mittig stellen, wenn er WIRKLICH ausserhalb liegt: sonst ruckelte die Leiste bei jedem
     Klick, obwohl der Eintrag schon sichtbar war. */
  const navEl=b.querySelector('.set-nav');
  if(navEl){
    navEl.scrollTop=einNavRoll;
    const aktiv=navEl.querySelector('.set-nav-btn.aktiv');
    if(aktiv){
      const nb=navEl.getBoundingClientRect(),ab=aktiv.getBoundingClientRect();
      if(ab.top<nb.top+4||ab.bottom>nb.bottom-4)
        navEl.scrollTop+=(ab.top-nb.top)-(nb.height-ab.height)/2;
    }
    einNavRoll=navEl.scrollTop;
    navEl.addEventListener('scroll',()=>{einNavRoll=navEl.scrollTop;},{passive:true});
  }
  /* Nach JEDEM Neuzeichnen: einRender() baut die Navigation komplett neu, damit sind auch die
     Indikator-Knoten neu und leer. Die Zahlen liegen schon vor (einStatusLaden lief beim
     Öffnen), die fremden Aktualisierer müssen erneut zielen. */
  einIndikatorenZeichnen();
  einFremdeIndikatorenAnstossen();
  einInhaltRender();
}
/* Der dritte Parameter nimmt Kopf-Aktionen auf. Das Admin-Panel hatte solche Knöpfe in seiner
   Hülle (adminShellHTML → head-actions); die Hülle wird beim Einbetten NICHT gerendert, also
   wären sie hier sonst stillschweigend verschwunden - so ging „Neuen Nutzer anlegen" verloren. */
function einKopf(titel,unter,aktionen){
  return '<div class="set-kopf'+(aktionen?' set-kopf-aktiv':'')+'"><div class="set-kopf-text"><h3>'
    +E(titel)+'</h3><p>'+E(unter||'')+'</p></div>'+(aktionen||'')+'</div>';
}
function einNavName(id){
  for(const g of EIN_NAV)for(const it of g[1])if(it.id===id)return it.name;
  return id;
}
let einGeneration=0; // entwertet nachlaufende Einbett-Renderer nach einem Seitenwechsel
function einInhaltRender(){
  const host=document.getElementById('einInhalt');if(!host)return;
  einGeneration++;
  const warnung=einLadefehler?'<p class="set-warnung">Die Vorgaben konnten nicht vollständig geladen werden – gezeigt wird der letzte bekannte Stand. Speichern ist gesperrt, bis das Laden gelingt (Dialog neu öffnen).</p>':'';
  let html='';
  let danach=null; // Einbett-Schritt nach dem HTML-Aufbau
  if(einAktiv==='herkunft')html=einSeiteHerkunft();
  else if(einAktiv==='darstellung')html=einSeiteBereich('darstellung','Darstellung & Bedienung','Erscheinungsbild dieses Arbeitsplatzes. Vorgaben wirken für alle, sofern nicht überschreibbar.');
  else if(einAktiv==='benachrichtigung'){
    html=einKopf('Benachrichtigungen','Wobei die Anwendung sich meldet – und wann.')
      +'<div id="einBenachr"><p class="set-hilfe">Lade Benachrichtigungen …</p></div>';
    danach=einBenachrichtigungenBauen;
  }
  else if(einAktiv==='dateinamen'){
    /* Die zweite Haelfte dessen, was beim Verkleinern von „Versandwege" fehlte: Die Karten dort
       trugen nicht nur den Stil-Schalter, sondern die VORLAGEN JE DOKUMENTART (rund 70 Muster mit
       Bausteinwoertern). Die holt derselbe Erzeuger hierher - einmal fuer die eigene Wahl, und
       fuer Vorgabeberechtigte zusaetzlich die bueroweite. Zugeklappt, damit die Seite nicht
       erschlagen wird. */
    html=einSeiteBereich('dateinamen','Dateinamen & Betreff','Wie erzeugte Dokumente heißen, wohin sie gehen und ob eigene Abwandlungen erlaubt sind.')
      +'<div id="einFnVorlagen"></div>';
    danach=async h=>{
      const w=document.getElementById('einFnVorlagen');
      if(!w||typeof window.__exportNameDetailsHTML!=='function')return;
      /* 28.08. nachgebessert: Hier stand ein eigener <details> UM den <details> des Bausteins -
         zwei Aufklapper ineinander, und der Titel „Vorlagen je Dokumentart" dreimal auf derselben
         Seite (Abschnittsleiste + zwei Zusammenfassungen). Jetzt traegt der Baustein-Titel die
         Zuordnung selbst („Eigene Muster je Dokumentart" / „Buero-Vorgabe je Dokumentart"), und
         hier steht nur noch die Leiste darueber. Eine Ebene, ein Titel je Block. */
      w.innerHTML='<div class="set-abschnitt">Vorlagen je Dokumentart</div>'
        +'<p class="set-hilfe" style="max-width:78ch">Je Dokumentart ein Muster aus Bausteinwörtern – etwa <code>JJMMTT PERSON Bericht</code>. Ohne eigenen Eintrag gilt das Muster des Büros.</p>'
        +window.__exportNameDetailsHTML('user')
        +(einDarfVorgaben()?window.__exportNameDetailsHTML('office'):'');
    };
  }
  else if(einAktiv==='versand'){html=einSeiteVersand();danach=einVersandEinbetten;}
  else if(einAktiv==='konto'){html=einSeiteKonto();danach=einKontoEinbetten;}
  else if(einAktiv==='rollen')html=einSeiteRollen();
  else if(einAktiv==='mail'){
    /* EINE Ebene (Nutzerwunsch 27.08.): Vorher stand oben eine eigene Karte „Admin-Vorgabe /
       Eigene Eingaben" und darunter noch einmal die Büro-Einstellung - zwei Ebenen für
       dieselbe Frage. Jetzt trägt der Mail-Baustein alles, und die persönlichen Zugangsdaten
       sitzen GENAU DORT, wo sie hingehören: im Abschnitt „Systemversand", direkt über der
       Büro-Einstellung. Für Nicht-Verwaltende bleibt nur der persönliche Teil. */
    const darfBuero=einIstAdmin()||!!(window.__currentUser||{}).canManageMailSettings;
    html=einKopf('Mail-Einstellungen','Alles zum Mailverkehr an einer Stelle: Postfächer, Verfassen, Vorlagen und der Systemversand.')
      +'<div id="einSigAltWirt"></div>'
      +(darfBuero
        ?'<div id="einMailAdm" class="set-einbett" style="margin-top:0"></div>'
        :'<div class="set-abschnitt">Systemversand (Passwort-Mails, Direktversand)</div>'
         +'<p class="set-hilfe" style="max-width:78ch">Betrifft die Mails, die das Programm selbst verschickt. Ihr Postfach in der Seitenleiste ist davon nicht betroffen.</p>'
         +'<h4 class="set-abschnitt2">Was für Sie gilt</h4><div id="einMailMs"></div>'
         +'<p class="set-hilfe">Die büroweite Einstellung pflegt die Administration – dafür fehlt Ihnen das Recht „Mail-Einstellungen verwalten".</p>'
         /* Ohne Mail-Recht gibt es den eingebetteten Baustein nicht - das Standard-Ausgangskonto
            darf trotzdem jede Person für sich wählen. Gleiche Kennung, die Zweige schließen
            einander aus.
            Die Zwischenüberschrift „Standard-Ausgangskonto" ist am 28.08. entfallen: direkt
            darunter stand die Zeile mit ihrem eigenen Namen „Standard-Ausgangskonto (E-Mail)" -
            derselbe Titel zweimal untereinander (am Prüfstand mit entzogenem Mail-Recht gesehen).
            Die Karte trennt den Block jetzt sichtbar vom Absatz darüber, genau wie im Zweig mit
            Mail-Recht. */
         +'<div id="einAusgangskontoWirt" class="card" style="margin-top:14px"></div>');
    danach=async h=>{
      /* Einmalige Anzeige der abgelösten Konto-Signaturen - nur solange der Server noch welche
         beiseitegelegt hat (siehe einAbgeloesteSignaturen). */
      try{
        const w=document.getElementById('einSigAltWirt');
        if(w){
          w.innerHTML=await einAbgeloesteSignaturen();
          const weg=w.querySelector('[data-ein-sig-alt-weg]');
          if(weg)weg.addEventListener('click',async()=>{
            try{
              await fetch('/api/office-json/mail_signaturen_abgeloest',{method:'PUT',credentials:'same-origin',
                headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{konten:[]}})});
              w.innerHTML='';T('Entfernte Signaturen endgültig gelöscht.');
            }catch(_e){T('Konnte nicht abgeräumt werden.')}
          });
        }
      }catch(_e){}
      if(darfBuero){
        const a=document.getElementById('einMailAdm');
        if(a)await einAdminEinbetten('mail',a,{eigeneZugang:true});
        /* Der Platz dafür entsteht erst mit dem Reiter - deshalb hier, nicht vorher. */
        const platz=document.getElementById('mailEigeneZugangHost');
        if(platz){platz.id='einMailMs';await einMsKarten('einMailMs','mail');}
      }else{
        await einMsKarten('einMailMs','mail');
      }
      /* Standard-Ausgangskonto: Der Wirt steckt im eingebetteten Baustein (bzw. im eigenen
         Zweig ohne Mail-Recht) und existiert deshalb erst JETZT. einSeiteVerdrahten füllt die
         Kontenauswahl und hängt die Handler - auf den Wirt beschränkt, damit es die bereits
         verdrahteten Zeilen der Seite nicht ein zweites Mal trifft. */
      const ak=document.getElementById('einAusgangskontoWirt');
      const akKat=EIN_KAT_MAP['versand.standardkonto'];
      if(ak&&akKat){ak.innerHTML=einZeileHTML(akKat);einSeiteVerdrahten(ak);
        /* Dieselbe Reichweiten-Marke wie an den Nachbarkarten (29.08.). Sie wird hier NACH dem
           Zeichnen angehaengt statt in einZeileHTML eingebaut: Der Zeilenbauer ist generisch und
           bedient jede Seite des Menues - eine Marke fuer ALLE Zeilen waere Laerm, denn dort steht
           die Reichweite ohnehin in der Vorgabespalte daneben. Nur HIER, mitten unter den
           Mail-Karten, muss die Zeile dieselbe Sprache sprechen wie ihre Nachbarn. */
        const nm=ak.querySelector('.set-name');
        if(nm)nm.insertAdjacentHTML('beforeend','<span class="set-reich set-reich-beide" title="Ihre eigene Wahl – das Büro kann sie vorgeben; die geltende Vorgabe steht rechts daneben.">Sie + Büro</span>');
      }
    };
  }
  else if(einAktiv==='ki'){
    /* Entscheidung 27.08.2026 (Nutzerwunsch): EIN Umschalter ganz oben statt drei Masken.
       Es gibt zwei Ebenen, aber DREI Speicher, und zur Laufzeit gewinnt in dieser Reihenfolge:
         1. der Schlüssel im BROWSER (state.ui.aiDirect) - providerCall nimmt ihn zuerst,
         2. der persönliche Server-Wert (user_settings_overrides 'ai'),
         3. die Büro-Vorgabe (office_ai_config).
       Der Server entscheidet zwischen 2 und 3 per Entweder-Oder; 1 schlägt beide.
       Vorher gab es dafür drei Bedienstellen: diesen Dialog, die Karte „Büro-Vorgabe oder
       eigene" und den Admin-Block. Wer oben speicherte, schaltete unbemerkt auf eigene Werte.
       Jetzt: der Umschalter steuert Browser UND Server-Wert gemeinsam, damit „Büro-Vorgabe"
       auch wirklich Büro-Vorgabe bedeutet. Die mittlere Karte ist ersatzlos entfallen. */
    /* EINE Maske für alle (Nutzerentscheidung 30.08.2026 abends): der frühere zweite Block
       "Zugänge des Büros" ist entfallen - beim Admin schreibt das Schlüsselfeld der Maske
       direkt die Büro-Zugänge (PUT /api/admin/ai-config), bei allen anderen gilt die
       Je-Anbieter-Regel (Büro-Schlüssel vorhanden → Hinweis statt Feld). */
    html=einKopf('KI-Direktverbindung','Anbieter, Modelle und Zugangsdaten.')
      +'<div id="einAiEinbettHost" class="set-einbett"></div>';
    danach=async h=>{
      if(typeof showAISettings==='function')showAISettings();
      else{const w=document.getElementById('einAiEinbettHost');if(w)w.innerHTML='<p class="set-hilfe">Der KI-Baustein ist nicht geladen.</p>';}
    };
  }
  else if(einAktiv==='karten'){
    html=einKopf('Karten','Kartendienst des Büros und Ihre eigene Karten-API.')
      +'<div id="einKarMs"></div>'
      +'<h4 class="set-abschnitt2">Karten-Einstellungen des Büros</h4><div id="einKarForm" class="set-einbett"></div>';
    danach=async h=>{
      await einMsKarten('einKarMs','maps');
      const u=window.__currentUser||{},f=document.getElementById('einKarForm');
      if(f){if(window.__mapSettingsForm&&window.__mapSettingsForm.renderInto)window.__mapSettingsForm.renderInto(f,!(u.isAdmin||u.canManageMapSettings));
        else f.innerHTML='<p class="set-hilfe">Der Karten-Baustein ist nicht geladen.</p>';}
    };
  }
  else if(einAktiv==='kalender'){
    /* 28.08.2026 aufgeraeumt: Die Einleitungskarte trug WORTGLEICH denselben Titel wie die Seite
       („Kalender, Aufgaben & Kontakte") und darin als einzigen Knopf die Kontakt-Import-Ablage -
       ein Aktionsknopf mitten in einem Erklaertext ueber etwas anderes. Die Ablage steht jetzt
       unten bei „Zugaenge & Pruefung", der Erklaertext als Abschnittshilfe im Baustein. Auch die
       Zwischenueberschrift „Verbindungen verwalten" ist weg: Sie fuehrte nicht zu den
       Verbindungen, sondern zur bueroweiten Vorgabe, die darunter stand.
       Ohne Verbindungsrecht bleibt die Karte als Hinweis - dort gibt es keinen Baustein. */
    const darfVerbindungen=einIstAdmin()||!!(window.__currentUser||{}).canManageCalendarConnections;
    html=einKopf('Kalender, Aufgaben & Kontakte','Verbindungen zu Kalendern, Aufgabenlisten und Kontakten – Ihre eigenen und die des Büros.')
      +'<div id="einKalQuellen"></div>'
      +(darfVerbindungen?'<div id="einKalAdm" class="set-einbett"></div>':'<div id="einKalKarte"></div>');
    danach=async h=>{
      const k=document.getElementById('einKalKarte');if(k)k.innerHTML=calendarCardHTML();
      const a=document.getElementById('einKalAdm');if(a)einAdminEinbetten('caldav',a);
      if(window.__calLoadConnections)await window.__calLoadConnections();
      const q=document.getElementById('einKalQuellen');if(q&&window.__calSourceSettingsHTML)q.innerHTML=window.__calSourceSettingsHTML();
    };
  }
  else{
    const eb=EIN_EINBETT[einAktiv];
    if(eb){
      html=einKopf(einNavName(einAktiv),eb.unter,eb.kopfAktion?eb.kopfAktion():'')
        +'<div id="einEinbettWirt" class="set-einbett"></div>';
      danach=async h=>{const w=document.getElementById('einEinbettWirt');if(w)await eb.bauen(w);};
    }
  }
  host.innerHTML=warnung+html;
  einSeiteVerdrahten(host);
  if(danach){
    const meine=einGeneration;
    try{
      const p=danach(host);
      if(p&&p.catch)p.catch(()=>{});
      /* Nach dem Einbettschritt prüfen, ob inzwischen gewechselt wurde: die Fremd-Bauer
         rendern teils nach eigenen awaits und träfen sonst einen toten Wirt. */
      if(p&&p.then)p.then(()=>{if(meine!==einGeneration)return;},()=>{});
    }catch(_e){}
  }
}
// Zugangsdaten-Karten des Selbstbedienungs-Menüs eingebettet rendern: der Wirt bekommt die
// feste Kennung einMsEinbettHost (render() im selben Block zielt darauf), data-areas wählt
// die Bereiche aus. Vorher den Status laden - wie openMySettings es standalone tut.
async function einMsKarten(hostId,areas){
  const el=document.getElementById(hostId);if(!el)return;
  el.id='einMsEinbettHost';el.dataset.areas=areas;
  for(const k in msEdit)delete msEdit[k];for(const k in msOwn)delete msOwn[k];
  try{
    if(window.__appMode==='online'){
      msStatus=null;await msFetchStatus();
      if(msStatus&&msStatus.areas)for(const [k] of AREAS){const st=msStatus.areas[k];if(st&&st.source==='user'&&st.hasOwn)await msGetOwn(k);}
    }else{msStatus=msLocalStatus();}
  }catch(_e){}
  // Seite inzwischen gewechselt? Dann NICHT rendern - der Wirt ist tot bzw. gehört
  // bereits einer anderen Seite (Review-Befund zu nachlaufenden Renderern).
  if(document.getElementById('einMsEinbettHost')!==el||!document.body.contains(el))return;
  render();
}
window.__einSpringe=function(id){
  if(!einBereichErlaubt(id)){
    const it=einNavItem(id);
    T((it&&!einNavModusOk(it))?'Diesen Bereich gibt es nur im Online-Modus.':'Für diesen Bereich fehlt Ihnen die Berechtigung.');
    return;
  }
  einAktiv=id;einRender();
};
// Rückweg für Quer-Verweise aus eingebetteten Verwaltungs-Tabs (z. B. „Zur Daten-
// administration →"): Admin-Tab -> Menüseite. Liefert true, wenn das Menü übernommen hat.
/* 'cases' zeigt auf die Datenadministration: der eigene Bereich „Fälle" ist am 29.08.2026
   abgebaut - er bot zuletzt nichts mehr, was die Datenadministration nicht auch hat (die
   Suche kam als Letztes herueber). Alte Sprungziele landen so richtig statt ins Leere. */
const EIN_TAB_NAV={users:'nutzer',cases:'datenadmin',dataadmin:'datenadmin',vertretung:'vertretung',
  datenschutz:'datenschutz',audit:'audit',localmode:'lokal',extension:'erweiterung',
  forms:'formulare',suggestions:'vorschlaege',signatures:'unterschriften',prompts:'prompts',
  mcpremote:'mcp',banking:'banking',docs:'explorer',office:'stammdaten',maps:'karten',
  ai:'ki',mail:'mail',send:'versand',caldav:'kalender',letterhead:'briefkopf'};
window.__einTabSpringe=function(tab){
  const ziel=EIN_TAB_NAV[tab];
  if(!ziel)return false;
  // Nur springen, wenn die Seite in DIESEM Menü überhaupt sichtbar ist.
  let da=false;
  EIN_NAV.forEach(g=>g[1].forEach(it=>{if(it.id===ziel&&einNavSichtbar(it))da=true;}));
  if(!da)return false;
  einAktiv=ziel;einRender();
  return true;
};
/* Sprunglink „Briefkopf gestalten" (Bürostammdaten-Hinweise, Exportdialog; P4): im offenen
   Menü direkt umschalten, sonst das Menü auf der Briefkopf-Seite öffnen. Gibt false zurück,
   damit ein <a href="#"> nicht springt. */
window.__briefkopfOeffnen=function(){
  try{
    const modal=document.getElementById('modal');
    const offen=!!(modal&&!modal.classList.contains('hidden')&&modal.querySelector('.set-app'));
    if(offen&&window.__einTabSpringe('letterhead'))return false;
    window.openEinstellungenApp('briefkopf');
  }catch(_e){}
  return false;
};
// Dashboard-Schnellzugriff „Meine KI-Zugänge": online in den KI-Bereich dieses Menüs.
window.__einKiZugaenge=function(){
  if(!window.__adSnapshotId)return window.openEinstellungenApp('ki');
  return window.openMySettingsKlassisch?window.openMySettingsKlassisch():undefined;
};

// ---------- Marken & Steuerspalte ----------
const EIN_STUFENWORT={buero:'Büro',rolle:'Rolle',person:'Person'};
/* Diese beiden werden von einThemeAnwenden WIRKLICH erzwungen; eine überschreibbare Vorgabe
   hätte dort keine Wirkung, weil jede Person stets eine eigene Theme-Wahl trägt. */
const EIN_NUR_ZWINGEND=['darstellung.farbschema','darstellung.dunkelAutomatik'];
/* ── Zustand der Vorgabe-Boxen ─────────────────────────────────────────────────────────
   Gleiches Muster und gleicher Grund wie EIN_KLAPPEN_OFFEN: einInhaltRender() baut den
   gesamten Inhalt als Zeichenkette neu; ein im DOM gemerktes [open] waere danach weg -
   genau in dem Moment, in dem man aus der offenen Box heraus etwas gesetzt hat.
     EIN_VORGABE_OFFEN  einzeln aufgeklappte Boxen (Normalfall)
     EIN_VSERIE         Serienbetrieb: alle Boxen offen
     EIN_VORGABE_ZU     im Serienbetrieb einzeln WIEDER zugeklappte Boxen
     EIN_VLETZTE        zuletzt WIRKLICH gesetzte Stufe und ihr Ziel. Wer zehn Zeilen fuer
                        dieselbe Rolle setzt, sucht sie einmal statt zehnmal.
   EIN_VLETZTE wird AUSDRUECKLICH nur im Erfolgszweig von [data-ein-vsetzen] gefuellt, nie
   an einem change-Lauscher: sonst haette schon das blosse Durchblaettern eines
   Auswahlfeldes jede andere Zeile des Menues auf „Einzelne Personen" vorbelegt. */
const EIN_VORGABE_OFFEN=new Set();
const EIN_VORGABE_ZU=new Set();
let EIN_VSERIE=false;
let EIN_VLETZTE={stufe:'buero',zielR:'',zielP:[]};
/* nurVorgabe-Zeilen (die Erlaubnis-Regeln) haben LINKS kein Bedienelement - die Box ist ihr
   einziges Stellrad. Der naheliegende Schluss waere, sie offen zu lassen; am Pruefstand kostet
   das aber 252px Zeilenhoehe gegen 110px zugeklappt, waehrend JEDE andere Zeile durch den
   Umbau flacher wird. Sie bleiben deshalb ebenfalls zu - der Befund vom 28.08. („Wieso kann
   ich das nicht einstellen sondern nur erlaubt?") kehrt dadurch NICHT zurueck, denn seither
   sagt die Zeile links ausdruecklich „Regel fuer das ganze Buero - rechts unter ‚Vorgabe'
   umstellen", und der Auslöser heisst hier nicht „Vorgeben", sondern „Bueroregel festlegen".
   Damals fehlte beides; es gab nur ein namenloses Formular in einem grauen Kasten. */
function einVoffen(kat){
  return EIN_VSERIE?!EIN_VORGABE_ZU.has(kat.key):EIN_VORGABE_OFFEN.has(kat.key);
}
/* Wertbeschriftungen, die neben ihrer Beschriftung nicht in die 330px-Spalte passen,
   bekommen eine eigene Zeile. Konten immer - Kontonamen sind unvorhersehbar lang. */
function einWertBreit(kat){
  if(kat.typ==='konto')return true;
  return (kat.werte||[]).some(w=>String(w[1]||'').length>26);
}
/* Fokuswunsch ueber das Neuzeichnen hinweg. Der Generationsstempel ist der Kern:
   einSeiteVerdrahten laeuft je Neuzeichnen bis zu ZWEIMAL - zuerst fuer den Hauptwirt,
   spaeter aus danach() heraus fuer die Benachrichtigungs- und die Versandkonto-Zeile.
   Wer den Wunsch schon beim ersten Lauf loescht, laesst ihn dort ins Leere laufen. */
let EIN_FOKUS_ID='',EIN_FOKUS_GEN=-1;
function einFokusWunsch(id){EIN_FOKUS_ID=id;EIN_FOKUS_GEN=einGeneration;}
function einMarke(v,fremd){
  if(!v)return '';
  // Im Admin-Personenblick spricht die Marke über die Person, nicht in der Sie-Form.
  const wer=v.stufe==='buero'?'Vom Büro'
    :v.stufe==='rolle'?(fremd?'Über die Rolle':'Für Ihre Rolle')
    :(fremd?'Für diese Person':'Für Sie');
  const txt=v.zwingend?('🔒 '+wer+' festgelegt'):(wer+' vorgegeben');
  return '<span class="set-marke set-m-'+v.stufe+'">'+E(txt)+'</span>';
}
const einKontoNamen={}; // id -> Anzeigename, gefüllt von einKontoFuellen (Review: rohe UUIDs sagen niemandem etwas)
function einWertLabel(kat,wert){
  if(kat.typ==='zeit')return (wert==null||wert==='')?'—':String(wert)+' Uhr';
  /* Manche Schalter sind Erlaubnisse, keine An/Aus-Knoepfe. Dann stand links „erlaubt" und
     rechts im Vorgabefeld „ein" - dieselbe Sache, zwei Woerter (gemeldet 28.08.2026).
     kat.worte gibt beiden Seiten dieselbe Sprache; die WERTE bleiben ein/aus. */
  if(kat.typ==='schalter'){const w=kat.worte||['ein','aus'];return wert===false?w[1]:wert===true?w[0]:'—';}
  /* 'wahlklapp' ist eine 'wahl' mit Nachschlage-Klappe - fuer Beschriftung und Vorgabefeld
     gilt dieselbe Werteliste. Ohne diese Zeile stand im Feld „Vorgabe folgen (ask)" statt
     „(Ziel bei jedem Export wählen)", und die Vorgabespalte fiel auf die Kontoauswahl zurueck. */
  if(kat.typ==='wahl'||kat.typ==='wahlklapp'){const p=(kat.werte||[]).find(w=>w[0]===wert);return p?p[1]:(wert==null||wert===''?'—':String(wert))}
  if(kat.typ==='konto'&&wert)return einKontoNamen[String(wert)]||String(wert);
  return wert==null||wert===''?'—':String(wert);
}
function einWertControl(kat,id,wert){
  if(kat.typ==='schalter'){
    const w=kat.worte||['ein','aus'];
    return '<select id="'+A(id)+'"><option value="ein"'+(wert!==false?' selected':'')+'>'+E(w[0])+'</option><option value="aus"'+(wert===false?' selected':'')+'>'+E(w[1])+'</option></select>';
  }
  if(kat.typ==='wahl'||kat.typ==='wahlklapp'){
    return '<select id="'+A(id)+'">'+(kat.werte||[]).map(w=>'<option value="'+A(w[0])+'"'+(w[0]===wert?' selected':'')+'>'+E(w[1])+'</option>').join('')+'</select>';
  }
  if(kat.typ==='zeit')return '<input type="time" id="'+A(id)+'" value="'+A(wert==null||wert===''?'09:00':wert)+'">';
  // typ 'konto': Auswahl statt Freitext (Review: eine von Hand kopierte UUID ist für die
  // Admin unbeschaffbar und ein Tippfehler eine stille tote Referenz). Gefüllt über
  // einKontoFuellen; data-ein-gewaehlt trägt die Vorbelegung.
  return '<select id="'+A(id)+'" data-ein-konto="1" data-ein-gewaehlt="'+A(wert==null?'':wert)+'"><option value="">– Konto wählen –</option></select>';
}
function einControlWert(kat,el){
  if(!el)return undefined;
  if(kat.typ==='schalter')return el.value==='ein';
  if(kat.typ==='zeit')return /^\d{2}:\d{2}$/.test(el.value||'')?el.value:'09:00';
  return el.value;
}
// Vorgaben-Zeilen eines Schlüssels (für die Admin-Steuerspalte).
function einZeilenFuer(key){return (einVorgaben||[]).filter(z=>z&&z.key===key)}
function einZielName(z){
  if(z.stufe==='buero')return 'ganzes Büro';
  if(z.stufe==='rolle')return einRolleName(z.ziel)||('Rolle '+z.ziel);
  const n=(einNutzerliste||[]).find(u=>String(u.id)===String(z.ziel));
  return n?(n.displayName||n.username):('Person '+z.ziel);
}
function einSteuerHTML(kat){
  if(!einDarfVorgaben())return '';
  /* ═══ 28.08.2026: Ruhezustand zeigt nur den STAND, die Felder erscheinen auf Verlangen ═══
     Vorher war diese Box IMMER 220px hoch und diktierte damit die Hoehe fast jeder Zeile im
     ganzen Menue - am Pruefstand gemessen blieben links 114-151px tote Flaeche. Die Felder
     braucht man selten, den Stand („gibt es eine Vorgabe, welche?") oft. Also: Stand immer
     sichtbar, Formular hinter einem Auslöser.
     .set-steuer bleibt die AEUSSERE Klasse - daran haengt sel.closest('.set-steuer') in
     einSeiteVerdrahten, ueber das der Rollen-Hinweis gefunden wird; eine Umbenennung liesse
     ihn wortlos sterben (closest liefert null, keinen Fehler). */
  const zeilen=einZeilenFuer(kat.key);
  const kid='einV_'+kat.key.replace(/\W/g,'_');
  const offen=einVoffen(kat);
  const nurZwingend=EIN_NUR_ZWINGEND.indexOf(kat.key)>=0;

  /* Eine Marke je gesetzter Vorgabe. Die Stufe steht als WORT darin - die Farbe wiederholt
     sie nur (Farbsehschwaeche, Kontrastmodus). Das Ziel nur, wo es etwas sagt: bei „Büro"
     waere „ganzes Büro" eine Doppelung. Das Loeschkreuz bleibt HIER und wandert nicht ins
     Formular - eine bestehende Vorgabe wegzunehmen darf keinen Klick mehr kosten als bisher.
     Die Marken stehen AUSSERHALB des <details>, damit ein Klick aufs Kreuz nicht zugleich
     die Klappe umschaltet. */
  let stand='';
  for(const z of zeilen){
    const stufeWort=EIN_STUFENWORT[z.stufe]||z.stufe;
    const zielTxt=z.stufe==='buero'?'':einZielName(z);
    stand+='<span class="set-vchip set-m-'+A(z.stufe)+'">'
      +'<span class="set-vchip-stufe">'+E(stufeWort)+'</span>'
      +(zielTxt?'<span class="set-vchip-ziel">'+E(zielTxt)+'</span>':'')
      /* data-ein-vz-konto sitzt auf einem Element, das NUR den Wert traegt: der Nachtrag in
         einSeiteVerdrahten ersetzt darin per textContent die rohe Konto-Id durch den Namen,
         sobald die Kontenliste da ist - der erste Render laeuft davor. */
      +'<span class="set-vchip-wert"'+(kat.typ==='konto'&&z.wert?' data-ein-vz-konto="'+A(z.wert)+'"':'')+'>'
        +E(einWertLabel(kat,z.wert))+'</span>'
      +(z.zwingend?'<span class="set-vchip-zwang">zwingend</span>'
                  :'<span class="set-vchip-offen">überschreibbar</span>')
      +'<button type="button" class="set-vz-weg" data-ein-vweg="'+A(kat.key)+'" data-stufe="'+A(z.stufe)+'" data-ziel="'+A(z.ziel==null?'':z.ziel)+'" title="Vorgabe entfernen" aria-label="'+A('Vorgabe entfernen: '+stufeWort+(zielTxt?' '+zielTxt:''))+'">×</button>'
      +'</span>';
  }

  const rollenListe=(einRollenDaten&&einRollenDaten.rollen)||[];
  const rollen=rollenListe.map(r=>'<option value="'+A(r.id)+'"'+(String(r.id)===String(EIN_VLETZTE.zielR)?' selected':'')+'>'+E(r.name)+'</option>').join('');
  // Aktive Personen; die schon eine EIGENE Vorgabe haben, sind markiert - so sieht man beim
  // Zuweisen sofort, für wen bereits etwas Abweichendes gilt.
  const gesetzt={};zeilen.forEach(z=>{if(z.stufe==='person')gesetzt[String(z.ziel)]=z;});
  const nutzer=(einNutzerliste||[]).filter(u=>u.active!==false&&u.active!==0)
    .map(u=>'<option value="'+A(u.id)+'"'+(EIN_VLETZTE.zielP.indexOf(String(u.id))>=0?' selected':'')+'>'+E(u.displayName||u.username)+(gesetzt[String(u.id)]?' ✓':'')+'</option>').join('');
  /* Das Gedaechtnis nur uebernehmen, wenn die Stufe hier ueberhaupt waehlbar ist - sonst
     stuende die Box auf einem unbedienbaren Punkt. */
  const vorStufe=((EIN_VLETZTE.stufe==='rolle'&&!rollen)||(EIN_VLETZTE.stufe==='person'&&!nutzer))?'buero':EIN_VLETZTE.stufe;
  const sel=w=>vorStufe===w?' selected':'';
  /* nurVorgabe-Zeilen benennen ihr Stellrad beim Namen statt mit dem allgemeinen „Vorgeben". */
  const knopf=kat.nurVorgabe?(zeilen.length?'Büroregel ändern':'Büroregel festlegen')
                            :(zeilen.length?'Ändern':'Vorgeben');
  const paar=lang=>'set-vreihe set-vpaar'+(lang?' set-vlang':'');

  return '<div class="set-steuer set-vbox">'
    /* Der Titel ist nur noch EIN Wort. „(Büro / Rolle / Person)" stand bisher als
       Dauerklammer in jeder Zeile; die Stufen stehen jetzt dort, wo sie etwas aussagen -
       in den Marken und im Auswahlfeld „Gilt für". */
    +'<div class="set-steuer-titel">Vorgabe</div>'
    +(stand?'<div class="set-vstand">'+stand+'</div>'
           :'<div class="set-vz-leer">keine – jede Person wählt selbst</div>')
    /* <details>/<summary> statt selbst gebautem aria-expanded - dieselbe Entscheidung wie
       bei der Nachschlage-Klappe links. */
    +'<details class="set-vklappe" data-ein-vklappe="'+A(kat.key)+'"'+(offen?' open':'')+'>'
    +'<summary class="set-vausloeser" id="'+kid+'_ausl" aria-label="'+A(knopf+': '+kat.name)+'">'+E(knopf)+'</summary>'
    +'<div class="set-vneu">'
    /* Beschriftung NEBEN dem Feld statt darueber - das spart die beiden reinen
       Beschriftungsreihen. Beschriftungstexte und Klasse .set-vlabel bleiben wortgleich:
       der Pruefstand fordert sie, und sie kamen nach einem Nutzerfund vom 27.08. */
    +'<div class="'+paar(false)+'"><span class="set-vlabel">Gilt für</span>'
    +'<select id="'+kid+'_stufe" data-ein-stufe="'+A(kat.key)+'" class="set-vbreit"><option value="buero"'+sel('buero')+'>Alle im Büro</option>'
    /* Die Rollen-Wahl bleibt SICHTBAR, auch wenn es noch keine Rolle gibt - sonst fehlt der
       Punkt wortlos und niemand erfährt, woran es liegt (Nutzerrückfrage 27.08.). */
    +'<option value="rolle"'+(rollen?sel('rolle'):' disabled')+'>Eine Rolle'+(rollen?'':' (noch keine angelegt)')+'</option>'
    +(nutzer?'<option value="person"'+sel('person')+'>Einzelne Personen</option>':'')+'</select>'
    +'</div>'
    /* Ziel-Auswahl auf EIGENER, voller Zeile - nebeneinander wurden beide beschnitten. */
    +'<div class="set-vreihe" id="'+kid+'_rowR" hidden><select id="'+kid+'_zielR" class="set-vbreit">'+rollen+'</select></div>'
    +'<div class="set-vreihe set-vspalte" id="'+kid+'_rowP" hidden>'
    /* Mehrfachauswahl: derselbe Wert lässt sich in einem Zug mehreren Personen zuweisen -
       jede bekommt ihre eigene Zeile, also bleibt jede Person einzeln steuerbar. */
    +'<select id="'+kid+'_zielP" class="set-vpers" multiple size="4">'+nutzer+'</select>'
    +'<span class="set-vhint">Mehrere möglich (Strg/⌘ + Klick) · ✓ = hat schon eine eigene Vorgabe</span>'
    +'</div>'
    +(rollen?'':'<p class="set-vnote" data-ein-rollenhinweis hidden>Rollen legen Sie unter <button type="button" class="set-link" data-ein-zurollen>Büroführung › Rollen &amp; Vorgaben</button> an.</p>')
    +'<div class="'+paar(einWertBreit(kat))+'"><span class="set-vlabel">Wert</span>'
    +einWertControl(kat,kid+'_wert',kat.typ==='schalter'?true:(kat.werte&&kat.werte[0]?kat.werte[0][0]:''))
    +'</div>'
    +'<div class="set-vreihe set-vfuss">'
    +(nurZwingend
      ?'<label class="set-zwingend fest"><input type="checkbox" id="'+kid+'_zwingend" checked disabled> zwingend</label>'
      :'<label class="set-zwingend"><input type="checkbox" id="'+kid+'_zwingend"> zwingend (nicht überschreibbar)</label>')
    +'<button type="button" class="btn" id="'+kid+'_setzen" data-ein-vsetzen="'+A(kat.key)+'">Setzen</button>'
    +'</div>'
    /* Der Preis dieses Umbaus, bezahlbar gemacht: Wer viele Zeilen nacheinander einrichtet,
       zahlt sonst je Zeile einen Klick fuers Aufklappen. Der Schalter steht in der Box, in
       der man gerade arbeitet, und gilt fuers ganze Menue. */
    +'<label class="set-vserie"><input type="checkbox" id="'+kid+'_serie" data-ein-vserie="'+A(kat.key)+'"'+(EIN_VSERIE?' checked':'')+'> Felder in allen Zeilen offen lassen (Serieneinrichtung)</label>'
    /* Der Zwingend-Hinweis stand bis 28.08. abends AUSSERHALB der Klappe und war damit immer
       sichtbar - er kostete 33px und war allein dafuer verantwortlich, dass die drei
       Darstellungs-Zeilen 46px toten Raum links hatten. Er erklaert aber das FORMULAR
       („warum ist das Haekchen fest angehakt?") und gehoert deshalb dorthin. */
    +(nurZwingend?'<p class="set-vnote">Wirkt nur zwingend – jede Person hat hier stets eine eigene Wahl.</p>':'')
    +'</div></details>'
    +'</div>';
}
async function einVorgabenSpeichern(mutator,erfolg){
  // Review 27.08. (fail-closed): VOR jedem Schreiben frisch laden und bei Ladefehler sperren.
  // Der PUT ersetzt den ganzen Blob - aus einem leeren Fehl-Stand heraus zu speichern hieße,
  // alle bestehenden Vorgaben zu löschen. Das frische Laden verengt zugleich das
  // Zwei-Fenster-Fenster (Lost-Update) auf Millisekunden.
  await einLaden(true);
  if(einLadefehler){T('Speichern gesperrt: Die Vorgaben konnten nicht vollständig geladen werden – bitte den Dialog neu öffnen.');return false}
  const neueListe=mutator((einVorgaben||[]).map(z=>Object.assign({},z)));
  if(!Array.isArray(neueListe))return false;
  try{
    const r=await fetch('/api/office-json/einstellungs_vorgaben',{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{version:1,vorgaben:neueListe}})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    einVorgaben=neueListe;
    einThemeAnwenden();
    T(erfolg||'Vorgabe gespeichert.');
    return true;
  }catch(_e){T('Vorgabe konnte nicht gespeichert werden (Admin- oder Bürostammdaten-Recht nötig).');return false}
}
// Büro-Vorgaben der drei ui_prefs-verwandten Schlüssel zusätzlich in ui_prefs spiegeln,
// damit die bestehenden Karten (Admin-Panel, Systemdiagnose) denselben Stand zeigen.
const EIN_UIPREFS_SPIEGEL={'dateinamen.stil':'fileNameStyle','dateinamen.downloadZiel':'downloadTarget','versand.standardkonto':'defaultSendAccount'};
async function einUiPrefsSpiegeln(key,wert,entfernen){
  const feld=EIN_UIPREFS_SPIEGEL[key];if(!feld)return;
  try{
    // Frisch lesen statt dem window.__uiPrefs-Cache zu trauen: der wird nur beim Login
    // gefüllt - ein Ganzblob-PUT aus veraltetem Cache schriebe Felder ANDERER Bereiche
    // (Betreff-Bausteine, Kalender-Vorgaben ...) auf den alten Stand zurück (Review-Befund).
    let basis=null;
    try{
      const cur=await fetch('/api/office-json/ui_prefs',{credentials:'same-origin'});
      if(cur.ok){const cd=await cur.json();basis=(cd&&cd.data&&typeof cd.data==='object')?cd.data:{};}
    }catch(_e2){}
    if(basis===null)basis=Object.assign({},window.__uiPrefs||{});
    const data=Object.assign({},basis);
    if(entfernen)delete data[feld];else data[feld]=wert;
    const r=await fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({data})});
    if(r.ok)window.__uiPrefs=data;
  }catch(_e){}
}
/* Schlanke Rollen-API fuer das Personen-Menue (Umbau 30.08.2026): die WAHL der Rolle je
   Person sitzt jetzt dort - dieser Reiter pflegt nur den Katalog. Beide Wege schreiben
   ueber denselben frisch-laden-fail-closed-Pfad (einRollenAendern). */
window.__einRollenApi={
  async holen(){await einLaden(true);if(einLadefehler)throw new Error('Rollen konnten nicht geladen werden.');
    return {rollen:(einRollenDaten.rollen||[]).map(r=>({id:r.id,name:r.name,beschreibung:r.beschreibung||'',hatSchablone:!!r.rechte})),
      zuweisungen:Object.assign({},einRollenDaten.zuweisungen||{})};},
  async setzen(userId,rolleId){
    return einRollenAendern(d=>{
      const uid=String(userId);
      if(rolleId){if(!(d.rollen||[]).some(r=>r.id===rolleId)){T('Diese Rolle existiert nicht mehr.');return false}
        d.zuweisungen[uid]=rolleId;}
      else delete d.zuweisungen[uid];
    },rolleId?'Rolle zugewiesen – die Rechte-Schablone wenden Sie unter Rollen & Vorgaben an.':'Rollen-Zuweisung entfernt.');
  }
};
async function einRollenAendern(mutator,erfolg){
  // Wie einVorgabenSpeichern: frisch laden, fail-closed, Änderung auf einer KOPIE - der
  // Cache wird erst nach erfolgreichem PUT übernommen (Review: vorher mutierte die
  // Rollen-Seite den Cache und ein Fehlschlag hinterließ divergenten Zustand).
  await einLaden(true);
  if(einLadefehler){T('Speichern gesperrt: Die Rollen konnten nicht vollständig geladen werden – bitte den Dialog neu öffnen.');return false}
  const kopie={rollen:(einRollenDaten.rollen||[]).map(r=>Object.assign({},r)),
    zuweisungen:Object.assign({},einRollenDaten.zuweisungen||{})};
  if(mutator(kopie)===false)return false;
  try{
    const r=await fetch('/api/office-json/rollen',{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({data:{version:1,rollen:kopie.rollen,zuweisungen:kopie.zuweisungen}})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    einRollenDaten=kopie;
    T(erfolg||'Rollen gespeichert.');
    return true;
  }catch(_e){T('Rollen konnten nicht gespeichert werden (Admin- oder Bürostammdaten-Recht nötig).');return false}
}

// ---------- Einstellungs-Zeile (Nutzersicht + Steuerspalte) ----------
/* einInhaltRender() baut den gesamten Inhalt als Zeichenkette neu auf, sobald sich etwas
   aendert. Eine im DOM gemerkte Klappe waere danach zu - und zwar genau in dem Moment, in dem
   man aus der geoeffneten Klappe heraus etwas ausgewaehlt hat. Der Zustand lebt deshalb hier,
   ausserhalb des DOM. Ein einziger Lauscher am Dokument reicht fuer alle Zeilen und ueberlebt
   jedes Neuzeichnen; 'toggle' steigt nicht auf, deshalb in der Einfangphase. */
const EIN_KLAPPEN_OFFEN=new Set();
/* Abgesichert: Der Pruefstand fuehrt diesen Block in einer schlanken Umgebung aus, in der
   document zwar existiert, aber kein addEventListener hat - ohne den Waechter reisst der
   Modulkopf dort ab und ALLE Katalog-Pruefungen fallen mit ihm. */
if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
  document.addEventListener('toggle',ev=>{
    const d=ev.target;
    if(!d||!d.dataset)return;
    if(d.dataset.einKlappe){
      if(d.open)EIN_KLAPPEN_OFFEN.add(d.dataset.einKlappe);
      else EIN_KLAPPEN_OFFEN.delete(d.dataset.einKlappe);
      return;
    }
    /* Zweiter Kunde desselben Lauschers: die Vorgabe-Boxen rechts. Im Serienbetrieb und bei
       nurVorgabe-Zeilen zaehlt nicht, was offen ist, sondern was ausdruecklich wieder
       ZUgeklappt wurde - sonst liesse sich eine einzelne Box dort nicht mehr schliessen. */
    if(d.dataset.einVklappe){
      const k=d.dataset.einVklappe;
      if(d.open){EIN_VORGABE_OFFEN.add(k);EIN_VORGABE_ZU.delete(k);}
      else{EIN_VORGABE_OFFEN.delete(k);EIN_VORGABE_ZU.add(k);}
    }
  },true);
}
function einZeileHTML(kat){
  const v=window.__einstellungenVorgabe(kat.key);
  const gesperrt=!!(v&&v.zwingend)||(kat.nurVorgabe&&!einDarfVorgaben());
  const effektiv=einWertLabel(kat,kat.leser?kat.leser():undefined);
  let feld='';
  if(!kat.nurVorgabe){
    const eid='einE_'+kat.key.replace(/\W/g,'_');
    const eigene=kat.eigene?kat.eigene():'';
    /* Gilt eine ZWINGENDE Vorgabe, zeigt das Feld deren Wert - die eigene Wahl bleibt
       gespeichert, ist aber wirkungslos und darf hier nichts anderes behaupten. */
    const zeige=(v&&v.zwingend)?v.wert:eigene;
    /* typ 'wahlklapp' (28.08.2026, dritter Anlauf). Vorgeschichte in zwei Saetzen: Erst gab es
       nur ein Auswahlfeld - da fehlten die Erklaerungen der uebrigen Moeglichkeiten. Dann
       Optionskarten mit Radios - die Zeile wurde 601px hoch und brach aus der Design-Sprache
       aus („Ne, so geht es ja gar nicht!"). Jetzt beides: Bedient wird ueber ein gewoehnliches
       Auswahlfeld wie in jeder Nachbarzeile; alle Moeglichkeiten mit ihrer Erklaerung liegen
       zugeklappt daneben - erzeugt aus DERSELBEN Liste kat.werte, aus der auch die <option>
       kommen. Damit kann die Nachschlage-Liste nicht von der Auswahl abweichen, und es bleibt
       bei EINEM Schreibweg: Die Klappe ist reiner Lesestoff (<dl>), gesetzt wird nur ueber
       data-ein-eigene -> einEigeneSetzen. */
    if(kat.typ==='wahlklapp'){
      feld='<select id="'+eid+'" data-ein-eigene="'+A(kat.key)+'"'+(gesperrt?' disabled':'')+'>'
        +'<option value=""'+((zeige===''||zeige==null)?' selected':'')+'>Vorgabe folgen ('+E(effektiv)+')</option>'
        +(kat.werte||[]).map(w=>'<option value="'+A(w[0])+'"'+(String(w[0])===String(zeige)?' selected':'')+'>'+E(w[1])+'</option>').join('')
        +'</select>';
    }
    else if(kat.typ==='schalter'){
      feld='<select id="'+eid+'" data-ein-eigene="'+A(kat.key)+'"'+(gesperrt?' disabled':'')+'>'
        +'<option value="ein"'+(zeige!==false?' selected':'')+'>ein</option>'
        +'<option value="aus"'+(zeige===false?' selected':'')+'>aus</option></select>';
    }else if(kat.typ==='wahl'){
      feld='<select id="'+eid+'" data-ein-eigene="'+A(kat.key)+'"'+(gesperrt?' disabled':'')+'>'
        +'<option value=""'+((zeige===''||zeige==null)?' selected':'')+'>Vorgabe folgen ('+E(effektiv)+')</option>'
        +(kat.werte||[]).map(w=>'<option value="'+A(w[0])+'"'+(String(w[0])===String(zeige)?' selected':'')+'>'+E(w[1])+'</option>').join('')
        +'</select>';
    }else if(kat.typ==='zeit'){
      feld='<input type="time" id="'+eid+'" data-ein-eigene="'+A(kat.key)+'" value="'
        +A(zeige==null||zeige===''?(kat.leser?kat.leser():'09:00'):zeige)+'"'+(gesperrt?' disabled':'')+'>';
    }else{
      feld='<select id="'+eid+'" data-ein-eigene="'+A(kat.key)+'" data-ein-konto="1" data-ein-gewaehlt="'+A(zeige==null?'':zeige)+'"'+(gesperrt?' disabled':'')+'>'
        +'<option value="">Vorgabe folgen</option></select>';
    }
  }else{
    /* nurVorgabe heisst: eine Regel UEBER Personen („Duerfen Mitarbeitende ..."), keine eigene
       Wahl - links steht darum nur der geltende Zustand. Gemeldet 28.08.2026: „Wieso kann ich
       das nicht einstellen sondern nur erlaubt?" Der Schalter sass die ganze Zeit rechts in der
       Vorgabespalte, es sagte nur niemand. Jetzt sagt es die Zeile. */
    feld='<span class="set-effektiv">'+E(effektiv)+'</span>'
      +'<p class="set-nurvorgabe">'+(einDarfVorgaben()
        ? 'Regel für das ganze Büro – rechts unter „Vorgabe" umstellen.'
        : 'Das legt die Bürovorgabe fest – eine eigene Wahl gibt es hier nicht.')+'</p>';
  }
  /* Beispiel/Erlaeuterung unter dem Feld (Nutzerwunsch 28.08.2026). Beim Verkleinern der Seite
     „Versandwege" war aufgefallen, dass die Katalogzeile zwar denselben WERT setzt wie die alten
     Karten, aber nicht erklaert, was er bedeutet - die Karten zeigten den fertigen Dateinamen.
     kat.beispiel() liefert FERTIGES HTML (der Erzeuger escapt selbst) und wird aus dem
     EFFEKTIVEN Wert gebildet, nicht aus der Auswahl: Gilt eine zwingende Vorgabe, steht hier,
     was wirklich herauskommt. Aufgefrischt wird es vom Neuzeichnen nach jeder Aenderung
     (siehe einSeiteVerdrahten -> einInhaltRender). */
  let beispiel='';
  if(kat.beispiel){try{const b=kat.beispiel();if(b)beispiel='<p class="set-beispiel">'+b+'</p>';}catch(_e){}}
  /* Nachschlage-Klappe: alle Moeglichkeiten mit ihrer Erklaerung, aus kat.werte erzeugt.
     Markiert wird der WIRKSAME Wert - gilt eine zwingende Vorgabe, steht die Marke auf deren
     Wert und nicht auf der eigenen, wirkungslosen Wahl. */
  let klappe='';
  if(kat.typ==='wahlklapp'){
    const zeigeAls=(v&&v.zwingend)?String(v.wert):String(kat.eigene?(kat.eigene()||''):'');
    const werte=kat.werte||[];
    const txt=w=>{try{return E(typeof w[2]==='function'?w[2]():(w[2]||''))}catch(_e){return ''}};
    const eintrag=(wert,name,hilfe)=>'<div class="set-opt'+(String(wert)===zeigeAls?' ist-gewaehlt':'')+'">'
      +'<dt>'+E(name)+'</dt><dd>'+hilfe+'</dd></div>';
    klappe='<details class="set-klappe" data-ein-klappe="'+A(kat.key)+'"'+(EIN_KLAPPEN_OFFEN.has(kat.key)?' open':'')+'>'
      +'<summary class="set-klappe-knopf">Alle '+(werte.length+1)+' Möglichkeiten</summary>'
      +'<dl class="set-optliste">'
      +eintrag('','Vorgabe folgen','derzeit: '+E(effektiv))
      +werte.map(w=>eintrag(w[0],w[1],txt(w))).join('')
      +'</dl></details>';
  }
  let zusatz='';
  if(kat.zusatz){try{const z=kat.zusatz();if(z)zusatz=z;}catch(_e){}}
  return '<div class="set-zeile'+(gesperrt?' gesperrt':'')+''+'"><div class="set-links">'
    +'<div class="set-name">'+E(kat.name)+einMarke(v)+'</div>'
    +'<p class="set-hilfe">'+E(kat.hilfe)+'</p>'
    +'<div class="set-feld">'+feld+'</div>'
    /* Erklaerzeile und Klappen-Auslöser teilen sich EINE Reihe - so kostet der Auslöser keine
       eigene Zeilenhoehe, solange rechts Platz ist. Aufgeklappt nimmt die Klappe per [open]
       die volle Breite. */
    +((beispiel||klappe)?'<div class="set-unterzeile">'+beispiel+klappe+'</div>':'')
    +zusatz
    +'</div><div class="set-rechts">'+einSteuerHTML(kat)+'</div></div>';
}
function einSeiteBereich(bereich,titel,untertitel){
  // Gruppen-Überschriften wie im freigegebenen Entwurf: Einstellungen ohne eigene Gruppe
  // stehen zuerst, danach je Gruppe ein Abschnitt.
  const liste=EIN_KATALOG.filter(k=>k.bereich===bereich);
  const gruppen=[];
  liste.forEach(k=>{const g=k.gruppe||'';if(gruppen.indexOf(g)<0)gruppen.push(g);});
  let zeilen='';
  gruppen.forEach(g=>{
    if(g)zeilen+='<div class="set-abschnitt">'+E(g)+'</div>';
    zeilen+=liste.filter(k=>(k.gruppe||'')===g).map(einZeileHTML).join('');
  });
  return '<div class="set-kopf"><h3>'+E(titel)+'</h3><p>'+E(untertitel)+'</p></div>'+zeilen;
}

// ---------- Seiten ----------
/* ═══ Benachrichtigungen ═══
   Die vier Schalter und die Tages-Uebersicht liegen serverseitig in mail_prefs und wurden
   bisher NUR im Mail-Einstellungs-Panel angeboten. Hier bekommen sie einen eigenen Bereich;
   gespeichert wird ueber dieselbe Route, es entsteht keine zweite Wahrheit. */
/* Reihenfolge der Meldungsarten auf der Seite; Beschriftung, Hilfe und Vorgabespalte
   kommen aus dem Katalog (EIN_KATALOG), damit es nur EINE Wahrheit gibt. */
const EIN_NARTEN=['benachrichtigung.mail','benachrichtigung.termine',
  'benachrichtigung.aufgaben','benachrichtigung.fristen'];
function einSystemhinweisHTML(){
  try{
    if(!('Notification' in window))
      return '<p class="set-hilfe">Dieser Browser kennt keine System-Benachrichtigungen – die Hinweise erscheinen dann innerhalb der Anwendung.</p>';
    if(Notification.permission==='granted')
      return '<p class="set-hilfe">System-Benachrichtigungen sind für diese Adresse <strong>erlaubt</strong>.</p>';
    if(Notification.permission==='denied')
      return '<p class="set-hilfe">System-Benachrichtigungen sind im Browser <strong>blockiert</strong>. Die Hinweise erscheinen stattdessen in der Anwendung; freigeben lässt sich das nur in den Browser-Einstellungen.</p>';
    return '<p class="set-hilfe">System-Benachrichtigungen sind noch nicht erlaubt. '
      +'<button type="button" class="set-link" data-ein-nperm="1">Jetzt erlauben</button></p>';
  }catch(_e){return ''}
}
async function einBenachrichtigungenBauen(){
  const host=document.getElementById('einBenachr');if(!host)return;
  const meine=einGeneration;
  if(!window.__mxNotify){host.innerHTML='<p class="set-hilfe">Der Benachrichtigungs-Baustein ist nicht geladen.</p>';return}
  await einNPrefsLaden();
  if(!einNPrefsGeladen){host.innerHTML='<p class="set-hilfe">Die Benachrichtigungs-Einstellungen konnten nicht geladen werden – bitte den Dialog neu öffnen.</p>';return}
  if(meine!==einGeneration||!document.body.contains(host))return;
  /* Alle vier Meldungsarten laufen über denselben Bauer wie jede andere Einstellung -
     damit hat jede ihre Vorgabespalte (Nutzerrückfrage 27.08.: „wieso kann ich nicht für
     ALLE Benachrichtigungen Einstellungen setzen?"). */
  const arten=EIN_NARTEN.map(k=>einZeileHTML(EIN_KAT_MAP[k])).join('');
  host.innerHTML='<div class="set-abschnitt">System-Benachrichtigungen</div>'+einSystemhinweisHTML()
    +'<div class="set-abschnitt">Wobei melden</div>'+arten
    +'<div class="set-abschnitt">Tages-Übersicht (Aufgaben und Fristen)</div>'
    +einZeileHTML(EIN_KAT_MAP['benachrichtigung.tagesmeldung'])
    +einZeileHTML(EIN_KAT_MAP['benachrichtigung.tagesmeldungZeit'])
    +'<div class="set-abschnitt">Fristen-Vorlauf</div>'
    +einZeileHTML(EIN_KAT_MAP['benachrichtigung.fristenVorlauf'])
    +'<p class="set-hilfe" style="margin-top:14px">Diese Einstellungen gelten für Ihr Konto. Sie wirken auf die System-Benachrichtigungen und – beim Vorlauf – zusätzlich auf den roten Fristen-Zähler in der Seitenleiste.</p>';
  einBenachrVerdrahten(host);
}
async function einBenachrVerdrahten(host){
  /* Die Zeilen dieser Seite entstehen ERST nach einSeiteVerdrahten (der Bauer laeuft in
     danach()) - die Standard-Verdrahtung (eigene Wahl, Vorgabespalte) muss deshalb hier
     nachgeholt werden, sonst haengen Fristen-Vorlauf und Steuerspalte in der Luft. */
  einSeiteVerdrahten(host);
  const perm=host.querySelector('[data-ein-nperm]');
  if(perm)perm.addEventListener('click',()=>{
    try{
      const r=Notification.requestPermission();
      if(r&&r.then)r.then(()=>einInhaltRender());
    }catch(_e){}
  });
}
function einSeiteVersand(){
  return einSeiteBereich('versand','Versandwege','Zugangsdaten und Adressen für eBO und Simple-Fax.')
    +'<div id="einSvcEinbettHost" class="set-einbett"><p class="set-hilfe">Versandwege werden geladen …</p></div>';
}
async function einVersandEinbetten(){
  const host=document.getElementById('einSvcEinbettHost');if(!host)return;
  try{await window.__loadSendSettings();if(host.isConnected)showGlobalServiceSettings();}
  catch(error){if(host.isConnected)host.innerHTML='<p role="alert" class="set-hilfe">'+E(error.message)+'</p><button type="button" class="btn light" onclick="window.__einSpringe(\'versand\')">Erneut laden</button>';}
}
/* Unterschriften und Erweiterungs-Zugänge haben seit 27.08. ihre eigenen Bereiche in der
   Navigation - hier steht nur noch das Passwort. */
function einSeiteKonto(){
  return einKopf('Konto & Anmeldung','Ihr Zugang zu diesem Büro.')
    +'<h4 class="set-abschnitt2">Passwort ändern</h4><div id="einPwEinbettHost" class="set-einbett"></div>';
}
async function einKontoEinbetten(){
  if(typeof window.openPasswordChangeForm==='function')window.openPasswordChangeForm();
  else{const p=document.getElementById('einPwEinbettHost');if(p)p.innerHTML='<p class="set-hilfe">Das Passwort-Formular ist nicht geladen.</p>';}
}
let einHkFilter='alle';   // alle | selbst | fest
let einHkPerson='';       // Admin-Personenblick: ''=ich, sonst userId
function einSeiteHerkunft(){
  const ich=String((window.__currentUser||{}).id==null?'':(window.__currentUser||{}).id);
  const fremd=einHkPerson&&einHkPerson!==ich;
  const zielId=fremd?einHkPerson:ich;
  // Nach Bereich gruppiert statt als eine lange Liste - so sieht man auf einen Blick, aus
  // welchem Menüpunkt eine Zeile stammt, und springt mit einem Klick dorthin.
  const bereiche=[];
  EIN_KATALOG.forEach(k=>{if(bereiche.indexOf(k.bereich)<0)bereiche.push(k.bereich);});
  let zeilen='';
  for(const bereich of bereiche){
    let block='';
    for(const kat of EIN_KATALOG.filter(k=>k.bereich===bereich)){
      const v=einAufloesen(kat.key,zielId);
      const eigene=(!fremd&&kat.eigene)?kat.eigene():null;
      const hatEigene=!fremd&&eigene!==null&&eigene!==''&&eigene!==undefined;
      let von,bem,selbst=false;
      if(v&&v.zwingend){von=einMarke(v,fremd);bem='zwingend';}
      else if(hatEigene&&!kat.nurVorgabe){von='<span class="set-marke set-m-frei">Sie selbst</span>';bem=v?'Vorgabe überschrieben':'eigene Wahl';selbst=true;}
      else if(v){von=einMarke(v,fremd);bem=fremd?'überschreibbar':'überschreibbar – Sie folgen der Vorgabe';}
      else{von='<span class="set-marke set-m-frei">Standard</span>';bem='keine Vorgabe';}
      if(einHkFilter==='selbst'&&!selbst)continue;
      if(einHkFilter==='fest'&&!(v&&v.zwingend))continue;
      // Fremdblick: die eigene Wahl der Person liegt an DEREN Arbeitsplatz - ehrlich benennen
      // statt zu raten. Sichtbar sind Vorgaben und was ohne eigene Wahl gälte.
      const wert=fremd
        ?(v?einWertLabel(kat,v.wert):'Standard / eigene Wahl der Person')
        :einWertLabel(kat,kat.leser?kat.leser():undefined);
      block+='<tr><td class="set-hk-name"><button type="button" class="set-hk-sprung" data-ein-hkziel="'+A(kat.bereich)+'">'+E(kat.name)+'</button></td>'
        +'<td>'+von+'</td>'
        +'<td class="set-hk-wert">'+E(wert)+'</td><td class="set-hk-bem">'+E(bem)+'</td></tr>';
    }
    if(!block)continue;
    zeilen+='<tr class="set-hk-gruppe"><td colspan="4">'+E(einNavName(bereich))+'</td></tr>'+block;
  }
  const filter='<div class="set-filterleiste">'
    +[['alle','Alles'],['selbst','Nur was ich selbst gesetzt habe'],['fest','Nur was fest vorgegeben ist']]
      .map(f=>'<button type="button" class="set-filt'+(einHkFilter===f[0]?' an':'')+'" data-ein-hkfilter="'+f[0]+'"'+(fremd&&f[0]==='selbst'?' disabled':'')+'>'+f[1]+'</button>').join('')
    +'</div>';
  // Admin-Personenblick (Zusage des Entwurfs: „warum sieht Frau Falkner das anders?" in einem
  // Blick, ohne sich in ihr Konto einzuloggen).
  let personen='';
  if(einIstAdmin()&&Array.isArray(einNutzerliste)&&einNutzerliste.length){
    personen='<label class="set-personenblick">Ansicht für: <select data-ein-hkperson>'
      +einNutzerliste.filter(u=>!(u.active===false||u.active===0)).map(u=>{
        const uid=String(u.id);
        return '<option value="'+A(uid)+'"'+((fremd?einHkPerson:ich)===uid?' selected':'')+'>'
          +E(u.displayName||u.username)+(uid===ich?' (ich)':'')+'</option>';
      }).join('')+'</select></label>';
  }
  const rolle=fremd?einMeineRolleId(zielId):'';
  const fremdHinweis=fremd
    ?'<p class="set-hilfe">Sie sehen die Vorgabenlage für <strong>'+E((einNutzerliste||[]).filter(u=>String(u.id)===zielId).map(u=>u.displayName||u.username)[0]||zielId)+'</strong>'
      +(rolle?' (Rolle: '+E(einRolleName(rolle)||rolle)+')':' (keine Rolle)')
      +'. Die eigene Wahl dieser Person liegt an ihrem Arbeitsplatz und ist hier bewusst nicht einsehbar.</p>'
    :'';
  return '<div class="set-kopf"><h3>Woher kommt was</h3>'
    +'<p>Für jede verdrahtete Einstellung: wer sie festgelegt hat und was für Sie gilt.</p></div>'
    +'<div class="set-hk-leiste">'+filter+personen+'</div>'+fremdHinweis
    +'<table class="set-hktab">'
    +'<colgroup><col style="width:32%"><col style="width:21%"><col style="width:23%"><col style="width:24%"></colgroup>'
    +'<thead><tr><th>Einstellung</th><th>Festgelegt von</th><th>Gilt für '+(fremd?'die Person':'Sie')+'</th><th>Bemerkung</th></tr></thead>'
    +'<tbody id="einHkBody">'+(zeilen||'<tr><td colspan="4" class="set-hk-bem">Nichts in dieser Auswahl.</td></tr>')
    +(fremd?'':'<tr id="einHkZugLade"><td colspan="4" class="set-hk-bem">Lade Zugangsdaten-Status …</td></tr>')
    +'</tbody></table>';
}
/* Die Zugangsdaten sind fachlich dieselbe Frage („woher kommt der Wert?") und stehen deshalb
   als weitere Bereichsgruppe in DERSELBEN Tabelle - eine zweite Tabelle daneben hatte eigene
   Spaltenbreiten und lief sichtbar versetzt (Nutzerfund 27.08.). */
const EIN_ZUGANG_ZIEL={ai:'ki',send:'versand',mail:'mail',maps:'karten'};
async function einHerkunftZugang(){
  const platz=document.getElementById('einHkZugLade');
  if(!platz)return;
  const meine=einGeneration;
  const ersetzen=html=>{
    const p=document.getElementById('einHkZugLade');
    if(!p||meine!==einGeneration)return;
    p.outerHTML=html;
  };
  try{
    let d;
    if(einIstOnline()){
      const r=await fetch('/api/my-settings',{credentials:'same-origin'});
      if(!r.ok)throw new Error('HTTP '+r.status);
      d=await r.json();
    }else{
      /* Lokal/Datei-Betrieb: /api/my-settings ist online-only (requireOnlineMode) -
         msLocalStatus rechnet denselben Stand aus den Browser-Werten (mit ehrlichem
         „unbekannt" fuer den serververwalteten Mail-Versand, siehe dort). */
      d=(typeof msLocalStatus==='function')?msLocalStatus():{areas:{}};
    }
    const NAMEN={ai:'KI-Verbindung & API',send:'Versandkonten (eBO / Simple-Fax)',mail:'Mail-Versand (SMTP)',maps:'Karten-API'};
    let zeilen='';
    for(const k of Object.keys(NAMEN)){
      const a=d.areas&&d.areas[k];if(!a)continue;
      const ziel=EIN_ZUGANG_ZIEL[k]||'konto';
      zeilen+='<tr><td class="set-hk-name"><button type="button" class="set-hk-sprung" data-ein-hkziel="'+A(ziel)+'">'+E(NAMEN[k])+'</button></td>'
        +'<td>'+(a.source==='user'?'<span class="set-marke set-m-frei">Sie selbst</span>':'<span class="set-marke set-m-buero">Vom Büro</span>')+'</td>'
        +'<td class="set-hk-wert">'+(a.effectiveConfigured===null?'von hier nicht prüfbar':(a.effectiveConfigured?'konfiguriert':'nicht gesetzt'))+'</td>'
        +'<td class="set-hk-bem">'+(a.canOverride?'eigene Werte erlaubt':'nur Büro-Vorgabe')+'</td></tr>';
    }
    if(!zeilen){ersetzen('');return}
    ersetzen('<tr class="set-hk-gruppe"><td colspan="4">Zugangsdaten</td></tr>'+zeilen);
    // Die Sprung-Knöpfe entstehen erst jetzt und brauchen ihre Verdrahtung nachgereicht.
    const koerper=document.getElementById('einHkBody');
    if(koerper)koerper.querySelectorAll('[data-ein-hkziel]').forEach(b=>{
      if(b.__einVerdrahtet)return;
      b.__einVerdrahtet=true;
      b.addEventListener('click',()=>window.__einSpringe(b.dataset.einHkziel));
    });
  }catch(_e){ersetzen('<tr><td colspan="4" class="set-hk-bem">Zugangsdaten-Status konnte nicht geladen werden.</td></tr>')}
}
// Vollständige 2-Zweige-Rechte-Matrix? (Die 82 Rechte je Modus; Schwelle 60 lässt Luft für
// künftige Katalog-Erweiterungen, fängt aber jede handgebastelte Teil-Matrix.)
function einMatrixVollstaendig(m){
  try{return !!(m&&m.local&&m.online&&typeof m.local==='object'&&typeof m.online==='object'
    &&Object.keys(m.local).length>=60&&Object.keys(m.online).length>=60)}catch(_e){return false}
}
/* ---------- Rollen-Vorlagen (30.08.2026, Nutzerwunsch) ----------
   Vorgefertigte, TYPISCHE Rollen eines Betreuungsbueros - recherchiert entlang BtOG/BGB und
   der Arbeitshilfe "Betreuungsassistenz" (DCV/SkF/SKM): Hoechstpersoenlich beim Betreuer
   bleiben Entscheidungen und Besprechungspflicht (§ 1821 BGB); delegierbar sind Buero-
   zuarbeiten. Vertretung laeuft ueber den gerichtlich bestellten Verhinderungsbetreuer
   (§ 1817 Abs. 4 BGB). Jede Vorlage wird beim Uebernehmen eine GANZ NORMALE Rolle
   (kopiert, frei bearbeitbar); die Rechte-Schablone ist eine vollstaendige 2-Zweige-Matrix
   ueber window.__alleRechteKeys - Basis false, Positivliste true, lokal = online. */
const EIN_ROLLEN_BASIS=['menuDashboard','menuSettings','menuAdminPassword','menuAdminMySettings','menuAdminLogout'];
const EIN_ROLLEN_FALLARBEIT=['viewCases','editCases','viewDocuments','editDocuments','menuStammdaten','menuDocumentation',
  'menuCalendar','menuTasks','menuDeadlines','menuAddressbook','menuCaseFile','menuCaseFileArchive','menuCaseFileSendHistory',
  'menuCaseFileCash','menuCaseFileAssets','menuCaseFileLivelihood','menuCaseFileDebtRegulation','menuCaseFileHealth',
  'menuCaseFileApprovals','menuCaseFileFolderGenerator','menuCaseFileGoalPlanning','menuCaseFileHousing',
  'menuCaseOrgOverview','menuCaseOrgContactMonitor','menuCaseOrganization','menuFileExplorer'];
const EIN_ROLLEN_VORLAGEN=[
  {name:'Büroleitung / Inhaber:in',
   beschreibung:'Registrierte:r Berufsbetreuer:in mit Büroverantwortung (§§ 23–25 BtOG): führt eigene Betreuungen, leitet Personal und Finanzen und trägt die Gesamtverantwortung – Vollzugriff.',
   an:'*'},
  {name:'Betreuer:in (Fallführung)',
   beschreibung:'Angestellte:r, selbst registrierte:r Betreuer:in mit eigenen, persönlich vom Gericht übertragenen Fällen – volle Fallarbeit samt Vergütungsanträgen und Außendienst, ohne Bürofinanzen und Verwaltung des Büros.',
   an:EIN_ROLLEN_BASIS.concat(EIN_ROLLEN_FALLARBEIT,['caseManagement','menuCaseOrgCases','menuCaseOrgArchive',
     'menuCaseOrgIntake','menuCaseOrgOuttake','menuSettingsDataAdmin','useAi','menuAiCase','sendMail','menuEmail',
     'menuOfficeInbox','menuOfficeOnlineForms','menuOfficeInvoices','menuOfficeMileage','menuOfficeOrganization',
     'useFieldService','menuAdminFieldService','useExtension','viewBankData','initiatePayments','menuCaseFileBanking'])},
  {name:'Betreuungsassistenz / Verwaltung',
   beschreibung:'Qualifizierte Bürofachkraft für Post, Aktenführung, Schriftverkehr nach Muster und Zuarbeit zu Berichten und Rechnungslegung – arbeitet allen Fällen zu, trifft aber keine Entscheidungen und löst keine Zahlungen aus.',
   an:EIN_ROLLEN_BASIS.concat(EIN_ROLLEN_FALLARBEIT,['viewAllCases','docsAllCases','sendMail','menuEmail','useAi',
     'menuCaseOrgIntake','menuCaseOrgOuttake','menuOfficeInbox','menuOfficeOnlineForms','menuOfficeInvoices',
     'menuOfficeMileage','menuOfficeOrganization','useExtension','viewBankData','menuCaseFileBanking'])},
  {name:'Buchhaltung / Vergütung',
   beschreibung:'Wirtschaftliche Seite des Büros: Vergütungsanträge an die Gerichte samt Zahlungsverfolgung, Bürofinanzen, Controlling und Personalkosten (mit Klarnamen-Recht) – Falldaten nur lesend, soweit abrechnungsrelevant.',
   an:EIN_ROLLEN_BASIS.concat(['viewCases','menuStammdaten','viewDocuments','viewFinance','editFinance','viewControlling',
     'financePersonNames','approveMileage','menuOfficeFinance','menuOfficeInvoices','menuOfficeMileage',
     'menuOfficeOrganization','menuCaseOrgOverview','menuCaseOrganization','sendMail','menuEmail','menuAddressbook',
     'viewBankData','initiatePayments'])},
  {name:'Auszubildende / Praktikum',
   beschreibung:'Unterstützung unter enger Anleitung: lesender Einblick in zugewiesene Fälle, Kalender und Ablage – ohne Gesundheits- und Vermögensbereiche, ohne Außenkommunikation, ohne jede Freigabe.',
   an:EIN_ROLLEN_BASIS.concat(['viewCases','viewDocuments','menuStammdaten','menuDocumentation','menuCalendar',
     'menuTasks','menuAddressbook','menuCaseFile'])},
  {name:'Studentische Hilfskraft (HIWI)',
   beschreibung:'Studierende:r (Jura, Soziale Arbeit …) für zeitlich begrenzte Zuarbeit: Recherche, Aufbereitung von Schriftstücken und Digitalisierung in zugewiesenen Fällen – mit KI-Recherche und Ablage, aber ohne Außenkommunikation, ohne Gesundheits- und Vermögensbereiche und ohne jede Entscheidung.',
   an:EIN_ROLLEN_BASIS.concat(['viewCases','viewDocuments','editDocuments','menuStammdaten','menuDocumentation',
     'menuCalendar','menuTasks','menuAddressbook','menuCaseFile','menuFileExplorer','useAi'])},
  {name:'Verhinderungsbetreuung (extern)',
   beschreibung:'Gerichtlich nach § 1817 Abs. 4 BGB bestellte Vertretung für Urlaub und Krankheit: volle Arbeit in den FREIGEGEBENEN Fällen samt Außendienst – ohne jeden Einblick ins Büro (Finanzen, Personal, Einstellungen).',
   an:EIN_ROLLEN_BASIS.concat(EIN_ROLLEN_FALLARBEIT,['sendMail','menuEmail','useFieldService','menuAdminFieldService',
     'viewBankData','initiatePayments','menuCaseFileBanking'])},
  {name:'Datenschutz (intern/extern)',
   beschreibung:'Überwacht die DSGVO-Einhaltung (Art. 37 ff.): Zugriff auf Verarbeitungsverzeichnis, TOM, Auskünfte und Datenpannen über das Prüfprotokoll-Recht – ohne laufenden Zugriff auf Falldaten und Finanzen.',
   an:EIN_ROLLEN_BASIS.concat(['viewAuditLog'])},
  {name:'IT-Administration',
   beschreibung:'Technikbetreuung mit Auftragsverarbeitungsvertrag: Zugangsdaten, Sicherung, Systemeinstellungen, Verbindungen und Erweiterungs-Tokens – ausdrücklich ohne inhaltlichen Zugriff auf Fall- und Finanzdaten.',
   an:EIN_ROLLEN_BASIS.concat(['manageCredentials','menuBackup','manageMailSettings','menuSettingsMail',
     'menuSettingsSendAccounts','manageCalendarConnections','menuSettingsCalendarContacts','manageMapSettings',
     'menuSettingsMaps','menuSettingsAi','menuSettingsSystem','menuSettingsFileExplorer','menuSettingsBanking',
     'manageBankConnections','menuAdmin','menuAdminPanel','menuAdminExtensionTokens','menuAdminModeSwitch','viewAuditLog'])}
];
function einVorlagenMatrix(an){
  const keys=window.__alleRechteKeys||[];
  const satz=an==='*'?null:new Set(an);
  const zweig={};
  for(const k of keys)zweig[k]=satz?satz.has(k):true;
  return {local:Object.assign({},zweig),online:Object.assign({},zweig)};
}
function einSeiteRollen(){
  if(!einIstAdmin())return '<p class="set-hilfe">Rollen verwaltet die Administration.</p>';
  const rollen=einRollenDaten.rollen||[];
  const zu=einRollenDaten.zuweisungen||{};
  let karten='';
  for(const r of rollen){
    // Der Zähler zeigt aktive Konten; die Zuweisung bleibt im Bereich Personen.
    const mitglieder=(einNutzerliste||[]).filter(u=>zu[String(u.id)]===r.id&&!(u.active===false||u.active===0));
    karten+='<article class="set-rolle"><div class="set-rolle-kopf"><h5>'+E(r.name)+'</h5>'
      +'<span class="set-rolle-zahl" title="Aktive zugewiesene Personen">'+mitglieder.length+(mitglieder.length===1?' Person':' Personen')+'</span></div>'
      +'<p class="set-hilfe set-rolle-beschreibung">'+E(r.beschreibung||'Keine Beschreibung hinterlegt.')+'</p>'
      +'<details class="set-rolle-rechte"><summary><span>Rechte-Schablone</span>'
      +'<span class="set-rolle-status'+(r.rechte?' bereit':'')+'">'+(r.rechte?'Hinterlegt':'Nicht hinterlegt')+'</span></summary>'
      +'<div class="set-rolle-rechte-inhalt"><p class="set-hilfe">Übernehmen Sie die Rechte einer Person als Schablone für diese Rolle.</p>'
      +'<div class="set-rolle-rechte-aktionen"><button type="button" class="btn light" data-ein-rolle-schablone="'+A(r.id)+'">Aus Person übernehmen</button>'
      +(r.rechte?'<button type="button" class="btn light" data-ein-rolle-anwenden="'+A(r.id)+'">Auf Mitglieder anwenden</button>':'')+'</div>'
      +(r.rechte?'<p class="set-hilfe">Anwenden ersetzt nach Rückfrage die Rechte der aktiven Mitglieder. Admin-Konten und deaktivierte Konten bleiben unberührt.</p>':'')
      +'</div></details>'
      +'<div class="set-rolle-fuss">'
      +'<button type="button" class="btn light" data-ein-rolle-bearbeiten="'+A(r.id)+'">Bearbeiten</button>'
      +'<button type="button" class="btn light set-rolle-loeschen" data-ein-rolle-loeschen="'+A(r.id)+'">Löschen</button>'
      +'</div></article>';
  }
  /* Umbau 30.08.2026 (Nutzerentscheidung): dieser Reiter pflegt NUR NOCH den Rollen-KATALOG
     des Bueros - ohne direkten Mitarbeiterbezug. Die Wahl der Rolle je Person sitzt jetzt im
     Bereich "Personen" (Nutzerprofil), dem zentralen Menue je Mensch. Hier bleiben nur der
     aggregierte Mitglieder-Zaehler auf der Karte und das Anwenden der Schablone. */
  return '<div class="set-rollen-seite"><div class="set-kopf set-kopf-aktiv"><div class="set-kopf-text"><h3>Rollen &amp; Vorgaben</h3>'
    +'<p>Definieren Sie die Rollen Ihres Büros mit Beschreibung und Rechte-Schablone. '
    +'Die Zuweisung je Person und persönliche Abweichungen verwalten Sie unter „Personen“.</p></div>'
    +'<button type="button" class="btn light" data-ein-zupersonen>Personen verwalten</button></div>'
    +'<section class="set-rollen-anlegen" aria-label="Eigene Rolle anlegen"><h4 class="set-abschnitt">Eigene Rolle anlegen</h4>'
    +'<div class="set-rolle-neu-form"><label class="set-rolle-feld">Rollenname<input type="text" id="einRolleNeuName" placeholder="z. B. Verwaltung"></label>'
    +'<label class="set-rolle-feld">Kurzbeschreibung (optional)<input type="text" id="einRolleNeuBeschreibung" placeholder="Aufgaben und Zuständigkeiten"></label>'
    +'<button type="button" class="btn" id="einRolleNeu">Rolle anlegen</button></div></section>'
    +'<div class="set-rollen-ueberschrift"><h4>Rollen im Büro</h4><span>'+rollen.length+(rollen.length===1?' Rolle':' Rollen')+'</span></div>'
    +'<div class="set-rollen">'+ (karten||'<div class="set-rollen-leer"><strong>Noch keine Rollen angelegt</strong><p class="set-hilfe">Legen Sie oben eine eigene Rolle an oder übernehmen Sie eine der Vorlagen unten.</p></div>') +'</div>'
    +(rollen.length?'<p class="set-hilfe set-rollen-hinweis">Die Personenzahl berücksichtigt aktive Konten mit dieser Rolle. '
      +'Vorgaben für eine Rolle legen Sie beim jeweiligen Thema in den Einstellungen fest.</p>':'')
    /* Vorlagenkatalog (30.08.2026): typische Rollen eines Betreuungsbueros zum Uebernehmen.
       Uebernommene Vorlagen werden normale Rollen (Karten oben) und sind frei bearbeitbar;
       der Katalog selbst bleibt unveraendert stehen. */
    +'<details class="set-vklappe set-vorlagen-klappe" id="einRollenVorlagen"'+(rollen.length?'':' open')+'>'
    +'<summary class="set-vausloeser">Rollenvorlagen <span class="set-rolle-zahl">'+EIN_ROLLEN_VORLAGEN.length+' Vorlagen</span></summary>'
    +'<p class="set-hilfe">Recherchiert entlang BtOG/BGB (Delegationsgrenzen, § 1817 Abs. 4 BGB) und der Arbeitshilfe „Betreuungsassistenz“. '
    +'Übernehmen legt eine <strong>eigene, bearbeitbare Rolle mit fertiger Rechte-Schablone</strong> an.</p>'
    +'<div class="set-rollen">'
    +EIN_ROLLEN_VORLAGEN.map((v,i)=>{
      const schonDa=rollen.some(r=>r.name===v.name);
      const anzahl=v.an==='*'?(window.__alleRechteKeys||[]).length:v.an.length;
      return '<article class="set-rolle set-rolle-vorlage"><div class="set-rolle-kopf"><h5>'+E(v.name)+'</h5>'
        +'<span class="set-rolle-zahl">'+anzahl+'/'+((window.__alleRechteKeys||[]).length)+' Rechte</span></div>'
        +'<p class="set-hilfe">'+E(v.beschreibung)+'</p>'
        +'<div class="set-rolle-fuss">'
        +(schonDa?'<span class="set-hilfe">Bereits als Rolle übernommen.</span>'
                 :'<button type="button" class="btn light" data-ein-vorlage="'+i+'">Als Rolle übernehmen</button>')
        +'</div></article>';
    }).join('')
    +'</div></details></div>';
}

// ---------- Verdrahtung der Seiten ----------
async function einKontoFuellen(sel,gewaehlt){
  try{
    const r=await fetch('/api/mailbox/accounts',{credentials:'same-origin'});
    if(!r.ok)return;
    const d=await r.json();
    const konten=Array.isArray(d)?d:(d.accounts||[]);
    for(const k of konten){
      const id=k.id!=null?String(k.id):'';
      if(!id)continue;
      einKontoNamen[id]=k.label||k.email||k.username||id;
      const o=document.createElement('option');
      o.value=id;o.textContent=einKontoNamen[id];
      if(id===String(gewaehlt||''))o.selected=true;
      sel.appendChild(o);
    }
    if(gewaehlt&&![...sel.options].some(o=>o.value===String(gewaehlt))){
      const o=document.createElement('option');o.value=String(gewaehlt);o.textContent='Gespeichertes Konto ('+gewaehlt+') – hier nicht sichtbar';o.selected=true;sel.appendChild(o);
    }
  }catch(_e){}
}
function einEigeneSetzen(key,wert){
  // Eigene Wahl auf die BESTEHENDEN Speicherwege legen - keine neue Speicherwelt.
  if(key==='darstellung.farbschema'){
    if(wert==='')return T('Für die Darstellung gibt es keinen „Vorgabe folgen"-Zustand – wählen Sie hell oder dunkel.');
    return window.AppTheme&&window.AppTheme.setPreference(wert==='dunkel'?'dark':'light',{persist:true});
  }
  if(key==='darstellung.dunkelAutomatik')return window.AppTheme&&window.AppTheme.setScheduleEnabled(wert===true,{persist:true});
  if(key==='dateinamen.stil')return window.__setFileNameStyle&&window.__setFileNameStyle(wert===''?'default':wert);
  if(key==='dateinamen.downloadZiel')return window.__setDownloadTarget&&window.__setDownloadTarget(wert===''?'default':wert);
  if(key==='versand.standardkonto'){
    if(!window.__mxNotify)return;
    /* Der Browser-Wert wird beim Setzen mit aufgeraeumt, damit nicht wieder zwei Wahrheiten
       nebeneinander stehen (er wird beim Verfassen sonst weiterhin gelesen). */
    try{if(window.__setDefaultSendAccountLocal)window.__setDefaultSendAccountLocal('');}catch(_e){}
    return window.__mxNotify.speichern({defaultAccountId:wert||''})
      .then(p=>{einNPrefs=p;T('Standard-Ausgangskonto gespeichert.');})
      .catch(()=>{T('Standard-Ausgangskonto konnte nicht gespeichert werden.')});
  }
  if(key==='benachrichtigung.fristenVorlauf'){
    // Liegt in den Mail-Prefs (mail_prefs.fristenVorlauf) - leerer Wert heisst „Vorgabe folgen".
    if(!window.__mxNotify)return;
    /* Leere Wahl = „der Vorgabe folgen": den eigenen Wert LÖSCHEN (null), nicht 7 schreiben -
       sonst gäbe es keinen Weg zurück zur Bürovorgabe (Review-Befund). */
    const teil={fristenVorlauf:wert?Number(wert):null};
    return window.__mxNotify.speichern(teil).then(p=>{einNPrefs=p;T('Fristen-Vorlauf gespeichert.');})
      .catch(()=>{T('Fristen-Vorlauf konnte nicht gespeichert werden.')});
  }
  if(key==='darstellung.willkommen')return einWillkommenSchalten(wert===true);
  if(key==='benachrichtigung.tagesmeldung'){
    if(!window.__mxNotify)return;
    return window.__mxNotify.speichern({digestMode:wert==='fixed'?'fixed':'firstStart'})
      .then(p=>{einNPrefs=p;T('Benachrichtigungen gespeichert.');}).catch(()=>{T('Benachrichtigungen konnten nicht gespeichert werden.')});
  }
  if(key==='benachrichtigung.tagesmeldungZeit'){
    if(!window.__mxNotify)return;
    return window.__mxNotify.speichern({digestTime:wert||'09:00'})
      .then(p=>{einNPrefs=p;T('Benachrichtigungen gespeichert.');}).catch(()=>{T('Benachrichtigungen konnten nicht gespeichert werden.')});
  }
  const NFELD={'benachrichtigung.mail':'notifyMail','benachrichtigung.termine':'notifyEvents',
    'benachrichtigung.aufgaben':'notifyTasks','benachrichtigung.fristen':'notifyFristen'};
  if(NFELD[key]){
    if(!window.__mxNotify)return;
    const teil={};teil[NFELD[key]]=(wert===true);
    return window.__mxNotify.speichern(teil).then(p=>{einNPrefs=p;T('Benachrichtigungen gespeichert.');})
      .catch(()=>{T('Benachrichtigungen konnten nicht gespeichert werden.')});
  }
}
function einSeiteVerdrahten(host){
  // Konto-Auswahlen (eigene Wahl UND Vorgabespalte) mit den sichtbaren Mail-Konten füllen;
  // danach in den Vorgabezeilen die rohen Konto-Ids durch die Namen ersetzen (der erste
  // Render läuft, bevor die Kontenliste da ist).
  const kontoFuellungen=[...host.querySelectorAll('select[data-ein-konto]')].map(el=>{
    const kat=el.dataset.einEigene?EIN_KAT_MAP[el.dataset.einEigene]:null;
    /* data-ein-gewaehlt traegt den ANGEZEIGTEN Wert (bei zwingender Vorgabe deren Wert). */
    const vorbelegt=el.dataset.einGewaehlt!==undefined?el.dataset.einGewaehlt
      :((kat&&kat.eigene)?kat.eigene():'');
    return einKontoFuellen(el,vorbelegt);
  });
  if(kontoFuellungen.length)Promise.all(kontoFuellungen).then(()=>{
    host.querySelectorAll('[data-ein-vz-konto]').forEach(sp=>{
      const id=sp.dataset.einVzKonto;
      if(einKontoNamen[id])sp.textContent=sp.textContent.replace(id,einKontoNamen[id]);
    });
  }).catch(()=>{});
  // Eigene Wahl
  host.querySelectorAll('[data-ein-eigene]').forEach(el=>{
    el.addEventListener('change',()=>{
      const kat=EIN_KAT_MAP[el.dataset.einEigene];if(!kat)return;
      einEigeneSetzen(kat.key,einControlWert(kat,el));
      // Bei den Darstellung-Schaltern zeigt die Seite sofort den neuen Effektivwert.
      setTimeout(einInhaltRender,150);
    });
  });
  // Steuerspalte: Stufe -> Zielauswahl zeigen
  host.querySelectorAll('[data-ein-stufe]').forEach(sel=>{
    const kid=sel.id.replace(/_stufe$/,'');
    const zr=document.getElementById(kid+'_rowR'),zp=document.getElementById(kid+'_rowP');
    const kasten=sel.closest('.set-steuer');
    const hinweis=kasten?kasten.querySelector('[data-ein-rollenhinweis]'):null;
    const zeigen=()=>{
      if(zr)zr.hidden=sel.value!=='rolle';
      if(zp)zp.hidden=sel.value!=='person';
      if(hinweis)hinweis.hidden=sel.value!=='rolle';
    };
    sel.addEventListener('change',zeigen);zeigen();
  });
  host.querySelectorAll('[data-ein-zurollen]').forEach(b=>{
    b.addEventListener('click',()=>window.__einSpringe('rollen'));
  });
  // Vorgabe setzen
  host.querySelectorAll('[data-ein-vsetzen]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      const key=btn.dataset.einVsetzen,kat=EIN_KAT_MAP[key];if(!kat)return;
      const kid='einV_'+key.replace(/\W/g,'_');
      const stufe=document.getElementById(kid+'_stufe').value;
      // Personen: Mehrfachauswahl - eine Vorgabe-Zeile JE Person, damit jede einzeln
      // steuerbar bleibt (und einzeln wieder entfernbar ist).
      let ziele=[];
      if(stufe==='rolle')ziele=[document.getElementById(kid+'_zielR').value];
      else if(stufe==='person')ziele=[...document.getElementById(kid+'_zielP').selectedOptions].map(o=>o.value);
      else ziele=[''];
      ziele=ziele.filter(z=>stufe==='buero'||z);
      if(!ziele.length)return T('Bitte zuerst '+(stufe==='rolle'?'eine Rolle':'mindestens eine Person')+' wählen.');
      const ziel=ziele[0];
      const wert=einControlWert(kat,document.getElementById(kid+'_wert'));
      // Darstellungs-Vorgaben wirken nur zwingend (jede Person hat stets eine eigene Wahl,
      // ein „Standard für Unentschiedene" existiert dort nicht - Review-Befund).
      const zwingend=EIN_NUR_ZWINGEND.indexOf(kat.key)>=0?true:!!document.getElementById(kid+'_zwingend').checked;
      if(await einVorgabenSpeichern(liste=>{
        let neu=liste.filter(z=>!(z.key===key&&z.stufe===stufe&&ziele.indexOf(String(z.ziel==null?'':z.ziel))>=0));
        ziele.forEach(zl=>neu.push({key,stufe,ziel:zl,wert,zwingend}));
        return neu;
      },ziele.length>1?(ziele.length+' Vorgaben gespeichert.'):undefined)){
        if(stufe==='buero')await einUiPrefsSpiegeln(key,wert,false);
        /* Gedaechtnis fuer die naechste Zeile - AUSSCHLIESSLICH hier, im Erfolgszweig.
           An einem change-Lauscher haette schon das blosse Durchblaettern eines
           Auswahlfelds jede andere Zeile des Menues vorbelegt. */
        EIN_VLETZTE={stufe:stufe,
          zielR:stufe==='rolle'?String(ziel):EIN_VLETZTE.zielR,
          zielP:stufe==='person'?ziele.map(String):EIN_VLETZTE.zielP};
        /* Ausserhalb des Serienbetriebs schliesst sich die Box: das Ergebnis steht als Marke
           darueber, und die Zeile faellt auf ihre schlanke Hoehe zurueck. Bei nurVorgabe
           bleibt sie offen (einVoffen) - dort ist sie das einzige Stellrad. */
        if(!EIN_VSERIE&&!kat.nurVorgabe)EIN_VORGABE_OFFEN.delete(key);
        einFokusWunsch((EIN_VSERIE||kat.nurVorgabe)?(kid+'_setzen'):(kid+'_ausl'));
        einInhaltRender();
      }
    });
  });
  // Vorgabe entfernen
  host.querySelectorAll('[data-ein-vweg]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      const key=btn.dataset.einVweg,stufe=btn.dataset.stufe,ziel=btn.dataset.ziel;
      if(await einVorgabenSpeichern(
        liste=>liste.filter(z=>!(z.key===key&&z.stufe===stufe&&String(z.ziel==null?'':z.ziel)===String(ziel))),
        'Vorgabe entfernt.')){
        if(stufe==='buero')await einUiPrefsSpiegeln(key,undefined,true);
        einFokusWunsch('einV_'+key.replace(/\W/g,'_')+'_ausl');
        einInhaltRender();
      }
    });
  });
  /* Serienbetrieb: EIN Schalter fuers ganze Menue, bedienbar aus jeder Box. Ohne ihn zahlt
     jemand, der zehn Zeilen nacheinander einrichtet, je Zeile einen Klick fuers Aufklappen -
     das ist der Preis dieses Umbaus, und hier wird er bezahlbar. */
  host.querySelectorAll('[data-ein-vserie]').forEach(cb=>{
    cb.addEventListener('change',()=>{
      const key=cb.dataset.einVserie;
      EIN_VSERIE=cb.checked;
      EIN_VORGABE_OFFEN.clear();EIN_VORGABE_ZU.clear();
      /* Beim Ausschalten bleibt wenigstens die Box offen, in der man gerade steht - sonst
         klappt einem der eigene Klick die Arbeitsstelle unter den Haenden zu. */
      if(!EIN_VSERIE)EIN_VORGABE_OFFEN.add(key);
      einFokusWunsch('einV_'+key.replace(/\W/g,'_')+'_serie');
      einInhaltRender();
    });
  });
  // Herkunft: Filterleiste + Admin-Personenblick + Zugangsdaten-Status
  host.querySelectorAll('[data-ein-hkfilter]').forEach(btn=>{
    btn.addEventListener('click',()=>{einHkFilter=btn.dataset.einHkfilter;einInhaltRender();});
  });
  host.querySelectorAll('[data-ein-hkziel]').forEach(b=>{
    if(b.__einVerdrahtet)return;
    b.__einVerdrahtet=true;
    b.addEventListener('click',()=>window.__einSpringe(b.dataset.einHkziel));
  });
  const pw2=host.querySelector('[data-ein-hkperson]');
  if(pw2)pw2.addEventListener('change',()=>{einHkPerson=pw2.value;einInhaltRender();});
  if(document.getElementById('einHkZugLade'))einHerkunftZugang();
  // Rollen-Seite
  const neuBtn=document.getElementById('einRolleNeu');
  if(neuBtn)neuBtn.addEventListener('click',async()=>{
    const name=(document.getElementById('einRolleNeuName').value||'').trim();
    if(!name)return T('Bitte einen Rollennamen eingeben.');
    const beschreibung=(document.getElementById('einRolleNeuBeschreibung').value||'').trim();
    if(await einRollenAendern(d=>{
      if((d.rollen||[]).some(r=>r.name===name)){T('Diese Rolle gibt es schon.');return false}
      d.rollen.push({id:'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
        name,beschreibung,rechte:null});
    },'Rolle angelegt.'))einInhaltRender();
  });
  host.querySelectorAll('[data-ein-vorlage]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      const v=EIN_ROLLEN_VORLAGEN[parseInt(btn.dataset.einVorlage,10)];
      if(!v)return;
      if(await einRollenAendern(d=>{
        if((d.rollen||[]).some(r=>r.name===v.name)){T('Diese Rolle gibt es schon.');return false}
        d.rollen.push({id:'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
          name:v.name,beschreibung:v.beschreibung,rechte:einVorlagenMatrix(v.an)});
      },'Vorlage „'+v.name+'“ als Rolle übernommen – Rechte-Schablone liegt bei.'))einInhaltRender();
    });
  });
  host.querySelectorAll('[data-ein-rolle-bearbeiten]').forEach(btn=>{
    btn.addEventListener('click',()=>{
      const id=btn.dataset.einRolleBearbeiten;
      const rolle=(einRollenDaten.rollen||[]).find(r=>r.id===id);
      if(!rolle)return;
      const karte=btn.closest('.set-rolle');
      if(!karte||karte.querySelector('.set-rolle-edit'))return;
      /* Inline-Formular IN der Karte - kein Neuzeichnen waehrend des Tippens (die bekannte
         #modalBody-Falle), gespeichert wird ueber denselben frisch-laden-Pfad wie alles hier. */
      const f=document.createElement('div');
      f.className='set-rolle-edit';
      f.innerHTML='<label class="set-rolle-feld">Rollenname<input type="text" class="set-rolle-edit-name" value="'+A(rolle.name)+'"></label>'
        +'<label class="set-rolle-feld">Kurzbeschreibung (optional)<input type="text" class="set-rolle-edit-be" value="'+A(rolle.beschreibung||'')+'"></label>'
        +'<div class="set-rolle-fuss"><button type="button" class="btn set-rolle-edit-ok">Speichern</button>'
        +'<button type="button" class="btn light set-rolle-edit-weg">Abbrechen</button></div>';
      karte.classList.add('wird-bearbeitet');
      karte.appendChild(f);
      f.querySelector('.set-rolle-edit-weg').addEventListener('click',()=>{
        f.remove();karte.classList.remove('wird-bearbeitet');btn.focus();
      });
      f.querySelector('.set-rolle-edit-ok').addEventListener('click',async()=>{
        const name=(f.querySelector('.set-rolle-edit-name').value||'').trim();
        const beschreibung=(f.querySelector('.set-rolle-edit-be').value||'').trim();
        if(!name)return T('Bitte einen Rollennamen eingeben.');
        if(await einRollenAendern(d=>{
          const z=d.rollen.find(r=>r.id===id);
          if(!z){T('Diese Rolle existiert nicht mehr.');return false}
          if(d.rollen.some(r=>r.id!==id&&r.name===name)){T('Diese Rolle gibt es schon.');return false}
          z.name=name;z.beschreibung=beschreibung;
        },'Rolle gespeichert.'))einInhaltRender();
      });
      f.querySelector('.set-rolle-edit-name').focus();
    });
  });
  host.querySelectorAll('[data-ein-rolle-loeschen]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      const id=btn.dataset.einRolleLoeschen;
      // Review-Befund „Rollen-Sackgasse": Nur Zuweisungen EXISTIERENDER Nutzer blockieren
      // (mit Namen, inaktive gekennzeichnet); verwaiste Einträge längst gelöschter Nutzer
      // werden beim Löschen still mitbereinigt - sie waren sonst unsichtbar und unlösbar.
      const traeger=Object.entries(einRollenDaten.zuweisungen||{}).filter(([,rid])=>rid===id).map(([uid])=>uid);
      const vorhandene=traeger.map(uid=>(einNutzerliste||[]).find(u=>String(u.id)===uid)).filter(Boolean);
      if(vorhandene.length){
        const namen=vorhandene.map(u=>(u.displayName||u.username)+((u.active===false||u.active===0)?' (inaktiv)':'')).join(', ');
        return T('Diese Rolle ist noch zugewiesen an: '+namen+' – erst die Zuweisungen im Bereich Personen lösen.');
      }
      if((einVorgaben||[]).some(z=>z.stufe==='rolle'&&z.ziel===id))return T('Für diese Rolle bestehen noch Vorgaben – erst diese entfernen.');
      /* Zuweisungen werden seit dem Umbau im Bereich Personen gepflegt - die Meldung nennt den Ort. */
      if(!window.confirm('Rolle wirklich löschen?'))return;
      if(await einRollenAendern(d=>{
        d.rollen=d.rollen.filter(r=>r.id!==id);
        for(const uid of Object.keys(d.zuweisungen))if(d.zuweisungen[uid]===id)delete d.zuweisungen[uid];
      },'Rolle gelöscht.'))einInhaltRender();
    });
  });
  host.querySelectorAll('[data-ein-zupersonen]').forEach(b=>{
    b.addEventListener('click',()=>window.__einSpringe('nutzer'));
  });
  host.querySelectorAll('[data-ein-rolle-schablone]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      const id=btn.dataset.einRolleSchablone;
      const kandidaten=(einNutzerliste||[]).filter(u=>!u.isAdmin);
      if(!kandidaten.length)return T('Kein Nicht-Admin-Konto als Quelle vorhanden.');
      const namen=kandidaten.map((u,i)=>(i+1)+' = '+(u.displayName||u.username)).join(', ');
      const wahl=window.prompt('Rechte welcher Person als Schablone übernehmen?\n'+namen,'1');
      const idx=parseInt(wahl,10)-1;
      if(!(idx>=0&&idx<kandidaten.length))return;
      const quelle=kandidaten[idx];
      // publicUser liefert für Admins die effektive Alles-wahr-Matrix - deshalb oben nur Nicht-Admins.
      if(!einMatrixVollstaendig(quelle.permissions))return T('Die Rechte dieser Person liegen nicht als vollständige Matrix vor – Schablone nicht übernommen.');
      if(await einRollenAendern(d=>{
        const rolle=d.rollen.find(r=>r.id===id);
        if(!rolle){T('Diese Rolle existiert nicht mehr.');return false}
        rolle.rechte=quelle.permissions;
      },'Rechte-Schablone übernommen (von '+(quelle.displayName||quelle.username)+').'))einInhaltRender();
    });
  });
  host.querySelectorAll('[data-ein-rolle-anwenden]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      const id=btn.dataset.einRolleAnwenden;
      const rolle=einRollenDaten.rollen.find(r=>r.id===id);
      if(!rolle||!rolle.rechte)return T('Diese Rolle hat noch keine Rechte-Schablone.');
      // Wächter (Review-Befund): Die Server-Route merged Teil-Matrizen still über den Bestand
      // ({...alt,...neu} je Zweig) - eine unvollständige Schablone würde also nicht ERSETZEN,
      // sondern punktuell Rechte einstreuen. Deshalb nur vollständige Matrizen anwenden.
      if(!einMatrixVollstaendig(rolle.rechte))return T('Die Rechte-Schablone dieser Rolle ist unvollständig – bitte neu aus einem Nutzer übernehmen.');
      const zu=einRollenDaten.zuweisungen||{};
      // Nur AKTIVE Mitglieder: inaktive Konten kommentarlos umzuschreiben wäre eine stille
      // Fernwirkung (Review-Befund Rollen-Sackgassen).
      const mitglieder=(einNutzerliste||[]).filter(u=>zu[String(u.id)]===id&&!u.isAdmin&&!(u.active===false||u.active===0));
      if(!mitglieder.length)return T('Keine aktiven Nicht-Admin-Mitglieder in dieser Rolle.');
      if(!window.confirm('Rechte-Schablone "'+rolle.name+'" auf '+mitglieder.length+' Konto/Konten anwenden? Das ERSETZT deren Rechte-Matrix.'))return;
      let ok=0;
      for(const u of mitglieder){
        try{
          const r=await fetch('/api/admin/users/'+u.id,{method:'PUT',credentials:'same-origin',
            headers:{'Content-Type':'application/json'},body:JSON.stringify({permissions:rolle.rechte})});
          if(r.ok)ok++;
        }catch(_e){}
      }
      T(ok+' von '+mitglieder.length+' Konten aktualisiert.');
      await einNutzerLaden();
    });
  });
  /* Fokus zurueckgeben. einInhaltRender() ersetzt das ganze DOM; ohne dies faellt der Fokus
     nach jedem Setzen auf <body> und die Tastaturbedienung faengt am Seitenanfang an.
     Der Generationsstempel ist der Kern: einSeiteVerdrahten laeuft je Neuzeichnen bis zu
     ZWEIMAL - zuerst fuer den Hauptwirt, spaeter aus danach() heraus fuer die
     Benachrichtigungs- und die Versandkonto-Zeile. Wer den Wunsch schon beim ersten Lauf
     loescht, laesst ihn dort ins Leere laufen. Eine Generation Gnadenfrist, dann verfaellt
     er - damit er nach einem Seitenwechsel nicht spaeter unerwartet zuschlaegt.
     preventScroll, weil einInhaltRender die Rollposition ohnehin neu bestimmt hat. */
  if(EIN_FOKUS_ID){
    const f=document.getElementById(EIN_FOKUS_ID);
    if(f&&f.focus){EIN_FOKUS_ID='';try{f.focus({preventScroll:true})}catch(_e){f.focus()}}
    else if(einGeneration>EIN_FOKUS_GEN+1)EIN_FOKUS_ID='';
  }
}

// ---------- Sidebar-Eintrag (nur online; Muster mail-settings-shortcut + GROUPS-Matcher) ----------
function einSidebarInstall(){
  if(window.__appMode!=='online')return;
  // EIN Menü statt vieler Einträge (Nutzer-Rückmeldung 27.08.): die alten Einzel-Einträge
  // der Einstellungen-Gruppe werden per CSS verborgen - ihre Funktionen stecken eingebettet
  // in diesem Dialog. Seit 30.08.2026 gilt das in allen Betriebsarten; das Setzen der Klasse
  // übernimmt der appLoginReady-Listener, diese Funktion läuft nur noch im Online-Zweig.
  document.documentElement.classList.add('eo-vereint');
  /* Dritte Rückmeldung 27.08. abends: Der Einstieg ist ins Nutzer-Menü gewandert (Eintrag
     „Einstellungen" neben „Zu Lokal-Modus wechseln"). Die alte Gruppe in der Seitenleiste
     entfällt online komplett - CSS verbirgt sie, das <details> bleibt im DOM, weil Rechte-
     Weiche und Gruppen-Logik es über `details[data-group-verbindungen]` ansprechen. */
}

// Beim Schließen den eigenen Dialoginhalt entfernen: closeModal() leert #modalBody nicht,
// und stehengebliebene Einbett-Wirte (einPwEinbettHost & Co.) fangen sonst spätere Aufrufe
// fremder Dialoge ab, die dann unsichtbar ins verborgene Modal rendern (Review-Befund).
(function(){
  const vorher=window.closeModal;
  window.closeModal=function(){
    try{
      const b=document.getElementById('modalBody');
      if(b&&b.querySelector('.set-app')){
        /* closeModal ist historisch synchron und wird an sehr vielen Stellen direkt
           aufgerufen. flushLocal liest alle Felder und schreibt bueroLocal noch vor
           seinem ersten await; die Promise darf danach im Hintergrund Branding/Cache
           aktualisieren. So bleibt der Vertrag von closeModal unverändert. */
        try{
          if(einAktiv==='stammdaten'&&!einIstOnline()&&window.__officeProfileForm?.flushLocal){
            const p=window.__officeProfileForm.flushLocal(document.getElementById('einEinbettWirt'));
            if(p&&p.catch)p.catch(()=>{});
          }
        }catch(_saveError){}
        /* Der Schnellzugriff „KI-Direktverbindung" im Nutzer-Menü steht ausserhalb des Dialogs -
           nach dem Einrichten hier drin muss er seinen Stand neu holen. */
        try{if(window.__einKiIndikator)window.__einKiIndikator(true);}catch(_e){}
        /* Frisch angelegte Erweiterungs-Token stehen im Klartext in der Seite (einmalige
           Anzeige). Beim Schließen vergessen - sonst überlebt der Klartext im verborgenen
           DOM und in der Modulvariablen (Review-Befund). */
        try{if(window.__extTokens&&typeof window.__extTokens.vergessen==='function')window.__extTokens.vergessen();}catch(_e2){}
        b.innerHTML='';
      }
    }catch(_e){}
    return typeof vorher==='function'?vorher.apply(this,arguments):undefined;
  };
})();

// ---------- Umleitung: „Meine Einstellungen" führt ÜBERALL in das neue Menü (30.08.) ----------
// Der klassische Zugangsdaten-Dialog bleibt unter window.openMySettingsKlassisch bestehen, hat
// aber seit dem Standard-Umbau in KEINEM Modus mehr einen Knopf (der Nutzer-Menü-Eintrag „Meine
// Einstellungen" ist auch lokal entfallen). Er lebt als Notausgang und für die AD-Datei weiter.
// Frühere Fassung dieses Kommentars nannte hier einen „Zugangsdaten-Dialog öffnen" - den gab es nie.
window.openMySettingsKlassisch=window.openMySettings;
window.openMySettings=async function(){
  if(!window.__adSnapshotId)return window.openEinstellungenApp('herkunft');
  return window.openMySettingsKlassisch.apply(this,arguments);
};
/* ═══ BRIEFKOPF-EDITOR (P2, 06.09.2026) ═══════════════════════════════════════════════
   Einstellungen → Büro → Briefkopf, 1:1 nach mockups/briefkopf-editor-mockup-v1.html:
   Werkzeugzeile · Dreispalt (Bausteine 240 | Seite im Maßstab | Eigenschaften 330).
   Daten und Auflösung kommen aus dem Abschnitt BRIEFKOPF-KARTE (P1, Block
   unified-document-print-layout-v230): __briefkopfZeile/__briefkopfRuns lösen jede Zeile mit
   ECHTEN Bürowerten auf; die Musterdaten des Mockups sind nur Rückfall leerer Felder
   (kontext.rueckfall). kontext.marke=true lässt den Resolver eingesetzte Werte mit
   \u0001…\u0002 einfassen – daraus werden hier die blauen Marken (.bk-tok).
   „Vorschau als PDF“ erzeugt einen echten zweiseitigen Musterbrief mit denselben Zeichnern
   wie das Anschreiben (unifiedLetterHead/InfoBlock, Absenderzeile, Fußzeile); für die Dauer
   der Erzeugung liefert __briefkopfEffektiv() die Editor-Karte (__briefkopfVorschauSetzen),
   damit die datengetriebenen Zeichner (P3) genau diesen Stand zeichnen.
   Eingehängt über EIN_EINBETT.briefkopf → window.__briefkopfEditor.render(host,{readOnly}).
   Beim Laden passiert NICHTS außer der Registrierung (der Prüfstand führt diesen Block in
   einer nackten vm aus). */
(function(){
  const W=window;
  const ZONEN=[
    {id:'kopfLinks',nm:'Kopf links',sub:'Name und Funktionszeile',art:'zeilen'},
    {id:'kopfRechts',nm:'Kopf rechts',sub:'Kontaktblock',art:'zeilen'},
    {id:'band',nm:'Farbband / Linie',sub:'mit Büroname',art:'band'},
    {id:'absender',nm:'Absenderzeile',sub:'über dem Anschriftfeld',art:'zeilen'},
    {id:'anschrift',nm:'Anschriftfeld',sub:'DIN 5008 · fest',art:'fest'},
    {id:'info',nm:'Informationsblock',sub:'Zeichen, Ort, Datum',art:'zeilen'},
    {id:'signatur',nm:'Zeile unter der Signatur',sub:'Name, Titel oder eigener Text',art:'signatur'},
    {id:'falz',nm:'Falz- und Lochmarken',sub:'DIN 5008',art:'falz'},
    {id:'fuss',nm:'Fußzeile',sub:'bis vier Zeilen',art:'zeilen'},
    {id:'folge',nm:'Folgeseiten-Kopf',sub:'schmal, mit Seitenzahl',art:'folge'}
  ];
  const zone=id=>ZONEN.find(z=>z.id===id);
  const MAX_ZEILEN_STD={kopfLinks:3,kopfRechts:6,absender:1,info:5,fuss:4};
  const maxZeilen=zid=>((W.__briefkopfMaxZeilen||MAX_ZEILEN_STD)[zid])||6;
  const CHIP_GRUPPEN=[
    {n:'Büro',t:['BÜRO','INHABER','TITEL','ANSCHRIFT','STRASSE','PLZ ORT','LAND','TELEFON','MOBIL','FAX','E-MAIL','WEB']},
    {n:'Konto & Steuer',t:['BANK','IBAN','BIC','STEUERNR','UST-ID']},
    {n:'Fall & Dokument',t:['BETREUER','AZ','GERICHT','IHR ZEICHEN','ORT','DATUM','SEITE','SEITEN']}
  ];
  const AUSGANG_NAMEN=[['klassisch','Balken'],['linie','Linie'],['schlicht','Schlicht']];   /* Nutzerwunsch 06.09.2026: der Ausgangspunkt heißt nach seinem Deko-Element, wie „Linie“ und „Schlicht“ */
  const AUSGANG_IDS=AUSGANG_NAMEN.map(a=>a[0]);
  const FARBNAMEN={ci:'CI-Farbe',grau:'Grauton',schwarz:'Schwarz',weiss:'Weiß'};
  const BUERO_BAUSTEINE=['BÜRO','INHABER','TITEL','ANSCHRIFT','TELEFON','E-MAIL','BANK','IBAN','BIC','STEUERNR'];
  const MM=2.8346;
  const TOKEN_RE=tok=>new RegExp('(^|[^A-ZÄÖÜ0-9])'+tok.replace(/[-\/\\^$*+?.()|[\]{}]/g,'\\$&')+'(?![A-ZÄÖÜ0-9])','g');
  /* Nacharbeit 06.09.2026 P3: die Seite ist fuer alle sichtbar; die Nur-Lese-Karte erklaert, was Buerovorgabe
     ist und dass die eigene Anpassung rechts oben bedienbar bleibt (Wortlaut Bauauftrag §4.2). */
  const RO_KARTE='<div class="card" style="margin-bottom:12px;background:#fff8e1;border-color:#e8d18a"><p style="margin:0;font-size:12.5px">Nur-Lese-Ansicht – Aufbau, Farben und Fußzeile sind Bürovorgabe (Admin oder Recht „Bürostammdaten bearbeiten“). Name, Titel und Funktionszeile für Ihre eigenen Ausgaben passen Sie rechts unter „Meine Anpassung“ an.</p></div>';
  const svg=p=>'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>';
  const I={
    eye:svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    eyeOff:svg('<path d="M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5.2A10 10 0 0 1 22 12s-1.3 2.3-3.5 4.2M6.6 6.6C3.7 8.5 2 12 2 12s4 7 10 7c1.4 0 2.7-.3 3.9-.8"/>'),
    x:svg('<path d="M6 6l12 12M18 6 6 18"/>'),
    plus:svg('<path d="M12 5v14M5 12h14"/>'),
    layout:'<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 13h8M8 16h5"/></svg>'
  };
  const px=v=>(Math.round(Number(v)*100)/100)+'px';
  const de=n=>String(Math.round(Number(n)*10)/10).replace('.',',');
  const idx=s=>(s===''||isNaN(Number(s)))?s:Number(s);
  const BALKEN_FOLGE='<div class="bk-bl l"></div><div class="bk-bl l"></div><div class="bk-bl m"></div><div class="bk-bl l"></div><div class="bk-bl k"></div><div class="bk-bl l"></div><div class="bk-bl m"></div><div class="bk-bl l"></div><div class="bk-bl l"></div><div class="bk-bl k"></div>';
  const BALKEN_BRIEF='<div class="bk-bl m"></div><div class="bk-bl l"></div><div class="bk-bl l"></div><div class="bk-bl k"></div><div class="bk-bl l"></div><div class="bk-bl m"></div><div class="bk-bl l"></div><div class="bk-bl k"></div>';
  const BALKEN_BERICHT='<div class="bk-bl l"></div><div class="bk-bl m"></div><div class="bk-bl l"></div><div class="bk-bl k"></div><div class="bk-bl l"></div><div class="bk-bl l"></div><div class="bk-bl m"></div>';

  /* ── Zugriff auf den Datenabschnitt (P1) ── */
  const muster=()=>W.__briefkopfMusterdaten||{};
  function ausgang(name){
    const A=W.__briefkopfAusgangspunkte||{};
    const f=A[name]||A.klassisch||W.__briefkopfStandardKarte;
    return f?f():null;
  }
  const norm=k=>W.__briefkopfNormalisieren?W.__briefkopfNormalisieren(k):JSON.parse(JSON.stringify(k||{}));
  const farbe=c=>W.__briefkopfFarbe?W.__briefkopfFarbe(S.bk,c):'#1f2933';
  function gepflegt(){try{return !!(W.__briefkopfBuero&&W.__briefkopfBuero())}catch(_e){return false}}
  function gespeicherteKarte(){
    let g=null;try{g=W.__briefkopfBuero?W.__briefkopfBuero():null}catch(_e){}
    return norm(g||ausgang('klassisch'));
  }
  /* Vergleich ohne die Beschriftung „ausgangspunkt“; für die Frage „noch der Ausgangspunkt?“
     zählt auch der Bürovorgabe-Schalter eigeneErlaubt nicht (er ist Regel, nicht Aussehen). */
  function vergleichbar(k,ohneErlaubt){const n=norm(k);delete n.ausgangspunkt;if(ohneErlaubt)delete n.eigeneErlaubt;return JSON.stringify(n)}
  const gleich=(a,b,ohneErlaubt)=>vergleichbar(a,ohneErlaubt)===vergleichbar(b,ohneErlaubt);

  /* ── Zustand: EIN Editor je Wirt ── */
  let S=null,wirt=null,root=null,beobachter=[],lauscherReady=null,lauscherProfil=null,lauscherResize=null;
  function ladeZustand(){
    S.bk=gespeicherteKarte();
    S.preset=AUSGANG_IDS.indexOf(S.bk.ausgangspunkt)>=0?S.bk.ausgangspunkt:'klassisch';
    S.dirty=false;S.fremd=false;
    if(S.sel==='folge'&&S.seite!=='folge')S.sel='kopfLinks';
  }
  function aendere(){S.dirty=!gleich(S.bk,gespeicherteKarte())}
  function istEigen(){const p=ausgang(S.preset);return !p||!gleich(S.bk,p,true)}
  function betreuerOderBuero(){
    const z0=(S.bk.kopfLinks.zeilen||[])[0];
    if(!z0)return 'betreuer';
    return (TOKEN_RE('BÜRO').test(z0.t)&&!TOKEN_RE('BETREUER').test(z0.t))?'buero':'betreuer';
  }

  /* ── Text: Bausteine mit echten Werten + Marken, Auszeichnung als <b>/<i>/<u> ── */
  /* eigen:null - die Seite des Editors zeigt IMMER die Bürovorgabe ohne persönliche Abweichung;
     die eigene Anpassung hat ihre Vorschau im Abschnitt „Meine Anpassung“ (eigenVorschauHTML). */
  /* Die Karte trägt den Stand der Seite: gepflegt=false nur, solange „Standard-Briefkopf gilt“ (keine Bürovorgabe,
     nichts geändert) - dann löst BÜRO wie heute auf (OFFICE.name); ab der ersten Änderung bzw. mit Bürovorgabe
     wie im Mockup als Firmenname. So zeigt die Seite (und „Vorschau als PDF“), was gedruckt wird. */
  function seitenKarte(){return Object.assign({},S.bk,{gepflegt:!!(S.dirty||gepflegt())})}
  function kontext(extra){return Object.assign({rueckfall:muster(),karte:seitenKarte(),marke:true,eigen:null},extra||{})}
  function klartext(tok,extra){
    try{const k=kontext(extra);k.marke=false;const w=W.__briefkopfWert?W.__briefkopfWert(tok,k):null;return w==null?'':String(w)}catch(_e){return ''}
  }
  function zeileHTML(t,marke,extra){
    const k=kontext(extra);k.marke=!!marke;
    let txt='';
    try{txt=W.__briefkopfZeile?W.__briefkopfZeile(t,k):String(t==null?'':t)}catch(_e){txt=String(t==null?'':t)}
    if(!txt)return '';
    const runs=W.__briefkopfRuns?W.__briefkopfRuns(txt):[{text:txt}];
    let inTok=false,h='';
    runs.forEach(r=>{
      let s='';
      String(r.text).split(/([\u0001\u0002])/).forEach(teil=>{
        if(teil==='\u0001'){inTok=true;return}
        if(teil==='\u0002'){inTok=false;return}
        if(!teil)return;
        s+=inTok?'<span class="bk-tok">'+E(teil)+'</span>':E(teil);
      });
      if(!s)return;
      if(r.underline)s='<u>'+s+'</u>';
      if(r.italic)s='<i>'+s+'</i>';
      if(r.bold)s='<b>'+s+'</b>';
      h+=s;
    });
    return h;
  }
  function musterFelder(){
    const leer=[];
    BUERO_BAUSTEINE.forEach(t=>{try{const k=kontext();k.marke=false;k.rueckfall=null;if(!W.__briefkopfWert(t,k))leer.push(t)}catch(_e){}});
    return leer;
  }

  /* ── Seite zeichnen (Mockup sheetHTML, Farben über --zf/--zb) ── */
  function zeilenBlock(z,opts){
    const o=Object.assign({align:'left'},opts||{});
    return (z.zeilen||[]).filter(l=>l&&l.an!==false).map(l=>{
      const h=zeileHTML(l.t,true);
      return h?'<div class="bk-zl" style="--zf:'+farbe(l.color)+';font-size:'+px(l.size)+';text-align:'+o.align+(o.lh?';line-height:'+px(o.lh):'')+'">'+h+'</div>':'';
    }).join('');
  }
  function zoneWrap(id,style,inner,fixed){
    const on=S.sel===id?' on':'';const aus=(S.bk[id]&&S.bk[id].an===false)?' aus':'';
    return '<div class="bk-zone'+on+aus+(fixed?' fixed':'')+'" data-zone="'+id+'" style="'+style+'"><span class="bk-z-lab">'+E(zone(id).nm)+(fixed?' · fest':'')+'</span>'+inner+'</div>';
  }
  const din=(mm,text)=>'<div class="bk-din" style="top:'+px(mm*MM)+'"><small>'+E(text)+'</small></div>';
  /* Kopfkante wie im PDF-Zeichner (P3): Unterkante des Bands (sonst der 22-pt-Zone) bzw. tiefste
     Kopfzeile minus 3, Zeilenabstand Größe × 1,44; Rückgabe = Grundlinie der Absenderzeile
     (Standardkarte 724). So sitzt die Absenderzeile der Seite dort, wo das PDF sie zeichnet. */
  function kopfKante(){
    const bk=S.bk,b=bk.band||{};const an=b.an!==false&&b.stil!=='keins';
    const bandUnten=765-((an&&b.stil==='band')?(Number(b.hoehe)||0):22);
    const abstand=sz=>Math.round(sz*1.44*2)/2;
    let tiefste=Infinity;
    [[bk.kopfLinks,800],[bk.kopfRechts,802]].forEach(([z,y0])=>{
      if(!z||z.an===false)return;
      const zl=(z.zeilen||[]).filter(l=>l&&l.an!==false&&zeileHTML(l.t,false));
      if(!zl.length)return;
      let y=y0;zl.forEach((l,i)=>{if(i>0)y-=abstand(Number(l.size)||9)});
      tiefste=Math.min(tiefste,y);
    });
    return Math.min(bandUnten,tiefste===Infinity?bandUnten:tiefste-3)-19;
  }
  /* Inhaltsbeginn der Folgeseite wie bkFolgeKopf (P3): Zone ab 819, tiefste Kante minus 24
     (Standardkarte ohne Seitenzahl 782, mit Seitenzahl-Zeile 770). */
  function folgeKante(){
    const f=S.bk.folge||{};if(f.an===false)return 782;
    const k={seite:'2',seiten:'3'};const size=Number(f.textSize)||7.5,hh=Number(f.hoehe)||0;
    let u=819;
    if(f.stil==='band')u=819-hh;
    else if(f.stil==='linie')u=819-12-Math.max(.6,hh);
    else if(zeileHTML(f.text,false,k))u=819-size*.8-2;
    if(f.seitenzahl!==false&&zeileHTML(f.seitenText,false,k))u=Math.min(u,819-(Math.max(hh,10)+4)-6-2);
    return u-24;
  }
  function sheetHTML(){
    const bk=S.bk,brief=S.art==='brief',folge=S.seite==='folge';
    const L=brief?78:48,R=brief?517:547,Wd=R-L;
    let h='';
    let top='',left='';
    for(let m=0;m<=200;m+=10){const x=m*MM;if(x<=595)top+='<span style="left:'+px(x)+'">'+(m%50===0?m:'')+'</span>'}
    for(let m=0;m<=290;m+=10){const y=m*MM;if(y<=842)left+='<span style="top:'+px(y)+'">'+(m%50===0?m:'')+'</span>'}
    h+='<div class="bk-lineal top">'+top+'</div><div class="bk-lineal left">'+left+'</div>';
    if(S.din&&brief&&!folge)h+=din(45,'Anschriftfeld 45 mm')+din(90,'Ende Anschriftfeld 90 mm')+din(105,'Falz 105 mm')+din(210,'Falz 210 mm');
    if(bk.falz.an){
      h+='<div class="bk-falz l" style="top:'+px(105*MM)+'"></div><div class="bk-falz l" style="top:'+px(210*MM)+'"></div>';
      if(bk.falz.loch)h+='<div class="bk-falz" style="top:'+px(148.5*MM)+';width:10px"></div>';
    }
    if(folge){
      const f=bk.folge;const k={seite:'2',seiten:'3'};
      const text=zeileHTML(f.text,true,k);
      let inner='';
      if(f.stil==='band')inner='<div class="bk-flaeche" style="--zb:'+bk.farbe+';height:'+px(f.hoehe)+'"></div>'+(text?'<div class="bk-zl bk-abs" style="right:6px;top:'+px((f.hoehe-f.textSize)/2-1)+';font-size:'+px(f.textSize)+';font-weight:700;--zf:#ffffff">'+text+'</div>':'');
      else if(f.stil==='linie')inner='<div class="bk-linie" style="--zb:'+bk.farbe+';--zh:'+px(Math.max(.6,f.hoehe))+';top:12px"></div>'+(text?'<div class="bk-zl bk-abs" style="right:0;top:0;font-size:'+px(f.textSize)+';--zf:'+bk.grau+'">'+text+'</div>':'');
      else inner=text?'<div class="bk-zl bk-abs" style="right:0;top:0;font-size:'+px(f.textSize)+';--zf:'+bk.grau+'">'+text+'</div>':'';
      if(f.seitenzahl){const st=zeileHTML(f.seitenText,true,k);if(st)inner+='<div class="bk-zl bk-abs" style="left:0;top:'+px(Math.max(f.hoehe,10)+4)+';font-size:7.5px;--zf:'+bk.grau+'">'+st+'</div>'}
      h+=zoneWrap('folge','left:'+px(L)+';top:23px;width:'+px(Wd)+';height:'+px(Math.max(f.hoehe,12)+18),inner);
      h+='<div class="bk-dummy" style="top:'+px(brief?842-folgeKante():70)+';left:'+px(L)+';right:'+px(595-R)+'">'+BALKEN_FOLGE.repeat(3)+'</div>';
    }else{
      const kl=bk.kopfLinks;
      h+=zoneWrap('kopfLinks','left:'+px(L)+';top:32px;width:'+px(Math.round(Wd*.55))+';min-height:34px;padding:2px 4px',zeilenBlock(kl,{align:'left'}));
      const kr=bk.kopfRechts;const krW=Math.round(Wd*.42);
      h+=zoneWrap('kopfRechts','left:'+px(R-krW)+';top:36px;width:'+px(krW)+';min-height:30px;padding:2px 4px',zeilenBlock(kr,{align:kr.align||'right'}));
      const b=bk.band;const bText=zeileHTML(b.text,true);let bInner='';
      if(b.stil==='band')bInner='<div class="bk-flaeche voll" style="--zb:'+bk.farbe+'"></div>'+(bText?'<div class="bk-zl bk-abs" style="'+(b.align==='left'?'left:8px':'right:8px')+';top:'+px(Math.max(0,(b.hoehe-b.textSize)/2-1))+';font-size:'+px(b.textSize)+';--zf:'+(b.textFarbe==='weiss'?'#ffffff':bk.farbe)+';font-weight:700">'+bText+'</div>':'');
      else if(b.stil==='linie')bInner='<div class="bk-linie" style="--zb:'+bk.farbe+';--zh:'+px(Math.max(.6,b.hoehe))+';top:50%"></div>'+(bText?'<div class="bk-zl bk-abs" style="'+(b.align==='left'?'left:0':'right:0')+';top:-14px;font-size:'+px(b.textSize)+';--zf:'+bk.farbe+';font-weight:700">'+bText+'</div>':'');
      else bInner='<div class="bk-keins">Kein Band, keine Linie</div>';
      h+=zoneWrap('band','left:'+px(L)+';top:77px;width:'+px(Wd)+';height:'+px(b.stil==='band'?b.hoehe:22),bInner);
      if(brief){
        const ab=bk.absender;
        h+=zoneWrap('absender','left:80px;top:'+px(842-kopfKante()-4)+';width:241px;height:14px',zeilenBlock(ab,{align:'left'})+(ab.linie?'<div class="bk-abs-linie"></div>':''));
        h+=zoneWrap('anschrift','left:78px;top:130px;width:241px;height:108px;padding:6px 4px','<div class="bk-zl bk-anschrift">Amtsgericht Musterstadt<br>– Betreuungsgericht –<br>Gerichtsstraße 12<br>12345 Musterstadt</div>',true);
        const inf=bk.info;const infZeilen=inf.zeilen.filter(l=>l.an!==false).length;
        /* Wie im PDF von unten verankert: letzte Zeile 565, weitere im Abstand 13 (P3). */
        h+=zoneWrap('info','left:'+px(R-200)+';top:'+px(842-(565+13*(Math.max(1,infZeilen)-1))-6)+';width:200px;min-height:'+px(Math.max(28,infZeilen*13+8))+';padding:2px 4px',zeilenBlock(inf,{align:'right',lh:13}));
        h+='<div class="bk-dummy" style="top:'+px(842-538)+'"><div class="bk-zl bk-fall">Betreuungssache Dieter Rothenberg<br>geboren am 05.11.1968<br>wohnhaft in Gelsenkirchen, Musterweg 4<br>'+zeileHTML('Betreuungsgericht GERICHT; Az.: AZ',false)+'</div>'
          +'<div class="bk-zl bk-betreff">Jahresbericht für den Zeitraum 01.08.2025 bis 31.07.2026</div>'
          +'<div style="margin-top:22px">'+BALKEN_BRIEF+'</div>'
          +'<div class="bk-zl bk-platz" style="margin-top:26px;font-size:9.5px">Mit freundlichen Grüßen</div><div class="bk-sig-linie"></div>'+zoneWrap('signatur','position:relative;font-size:9.5px;margin-top:4px;min-height:18px',bk.signatur.an!==false?zeileHTML(bk.signatur.text,false):'')+'</div>';
      }else{
        const kasten=[['Betreute Person','Dieter Rothenberg'],['Geburtsdatum','05.11.1968'],['Aktenzeichen',klartext('AZ')],['Gericht',klartext('GERICHT')],['Erstellt am',klartext('DATUM')]];
        h+='<div class="bk-dummy" style="left:48px;right:48px;top:'+px(77+bk.band.hoehe+18)+'"><div class="bk-zl bk-titel" style="--zf:'+bk.farbe+'">Jahresbericht</div>'
          +'<div class="bk-fallkasten">'+kasten.map(([k,v])=>'<div><div class="bk-grau">'+E(k)+'</div><div style="font-weight:700">'+E(v)+'</div></div>').join('')+'</div>'
          +'<div style="margin-top:18px">'+BALKEN_BERICHT.repeat(3)+'</div></div>';
      }
      if(brief){
        const fz=bk.fuss;const zeilen=fz.zeilen.filter(l=>l&&l.an!==false);const n=Math.max(1,zeilen.length);
        const fussInner=zeilen.map(l=>{const t=zeileHTML(l.t,true);return t?'<div class="bk-zl" style="font-size:'+px(l.size)+';--zf:'+farbe(l.color)+';line-height:13px">'+t+'</div>':''}).join('');
        h+=zoneWrap('fuss','left:'+px(L)+';top:'+px(842-62-(n-1)*13+2)+';width:'+px(Wd)+';min-height:'+px(n*13+6)+';padding:2px 4px',fussInner);
      }else{
        /* Berichtsdruck: der Seitenfuß bleibt fest (createUnifiedDocumentPrintPdf, Linie y=36,
           eine Zeile 6,8 pt bei y=27 mit Seitenzahl) - die Fußzeile der Karte gilt für Briefe. */
        const inh=klartext('INHABER'),ti=klartext('TITEL'),tel=klartext('TELEFON');
        const teile=[inh+(ti?' ('+ti+')':''),klartext('ANSCHRIFT'),tel?'Tel. '+tel:'',klartext('E-MAIL')].filter(Boolean);
        h+=zoneWrap('fuss','left:'+px(L)+';top:'+px(842-36)+';width:'+px(Wd)+';height:20px;padding:0','<div class="bk-bericht-fuss"><span>'+E(teile.join(' · '))+'</span><b>Seite 1 von 3</b></div>',true);
      }
      h+=zoneWrap('falz','left:0;top:'+px(105*MM-12)+';width:22px;height:'+px(105*MM+24)+';border-color:transparent','');
    }
    return '<div class="bk-sheet">'+h+'</div>';
  }

  /* ── Bausteinliste links ── */
  function railHTML(){
    const bk=S.bk,ro=S.readOnly;
    return '<div class="bk-rail-h">Bausteine <span style="font-weight:400;text-transform:none;letter-spacing:0">'+(S.seite==='folge'?'Folgeseite':'Erstseite')+'</span></div>'
      +ZONEN.filter(z=>S.seite==='folge'?z.id==='folge':z.id!=='folge').map(z=>{
        const st=bk[z.id]||{};const an=st.an!==false;const fixed=z.art==='fest';
        return '<button type="button" class="bk-bs'+(S.sel===z.id?' on':'')+(an?'':' aus')+'" data-sel="'+z.id+'"><span class="grip">⋮⋮</span><span class="nm">'+E(z.nm)+'<small>'+E(z.sub)+'</small></span>'
          +(fixed?'<span class="bk-fix">fest</span>':'<span class="bk-eye" role="button" tabindex="0" data-eye="'+z.id+'"'+(ro?' aria-disabled="true"':'')+' title="'+(an?'Ausblenden':'Einblenden')+'">'+(an?I.eye:I.eyeOff)+'</span>')+'</button>';
      }).join('')
      +'<div class="bk-rail-add"><div class="bk-rail-h" style="margin-top:14px">Hinzufügen</div>'
      +'<button type="button" class="bk-btn quiet" data-add="freitext"'+(ro?' disabled':'')+'>'+I.plus+' Freitextzeile in der Fußzeile</button>'
      +'<button type="button" class="bk-btn quiet" data-add="linie"'+(ro?' disabled':'')+'>'+I.plus+' Trennlinie unter dem Kopf</button></div>';
  }

  /* ── Eigenschaften rechts ── */
  function fmtHTML(z,i,l){
    const dis=S.readOnly?' disabled':'';
    const rs=W.__briefkopfRuns?W.__briefkopfRuns(l.t):[];   /* Zustand aus den Runs (auch ***fett kursiv***), Behebung 06.09. */
    const hasB=rs.some(r=>r.bold),hasI=rs.some(r=>r.italic),hasU=rs.some(r=>r.underline);
    return '<div class="bk-fmt" data-z="'+z+'" data-i="'+i+'">'
      +'<button type="button" class="bk-ib b'+(hasB?' on':'')+'" data-fmt="b" title="Fett (Auswahl oder Zeile)"'+dis+'>F</button><button type="button" class="bk-ib i'+(hasI?' on':'')+'" data-fmt="i" title="Kursiv (Auswahl oder Zeile)"'+dis+'>K</button><button type="button" class="bk-ib u'+(hasU?' on':'')+'" data-fmt="u" title="Unterstrichen (Auswahl oder Zeile)"'+dis+'>U</button><span class="sep"></span>'
      +'<span class="bk-stufe"><span class="num" title="Schriftgröße in pt"><button type="button" data-size="-0.5" aria-label="kleiner"'+dis+'>−</button><span>'+de(l.size)+' pt</span><button type="button" data-size="0.5" aria-label="größer"'+dis+'>+</button></span></span><span class="sep"></span>'
      +'<span class="bk-farbe" title="Farbe">'+['ci','grau','schwarz'].map(c=>'<button type="button" data-color="'+c+'" class="'+(l.color===c?'on':'')+'" style="--zb:'+farbe(c)+'" title="'+FARBNAMEN[c]+'" aria-label="'+FARBNAMEN[c]+'"'+dis+'></button>').join('')+'</span></div>';
  }
  function chipsHTML(alle){
    const grp=alle?CHIP_GRUPPEN:CHIP_GRUPPEN.slice(0,1);const dis=S.readOnly?' disabled':'';
    return '<div class="bk-chips">'+grp.flatMap(g=>g.t).map(t=>'<button type="button" class="bk-chip" data-chip="'+A(t)+'" title="Baustein einfügen: '+A(klartext(t)||'(leer)')+'"'+dis+'>'+E(t)+'</button>').join('')
      +(alle?'':'<button type="button" class="bk-chip mehr" data-chips="alle">alle Bausteine …</button>')+'</div>';
  }
  function kontoOptionen(z){
    let liste=[];try{liste=(W.__briefkopfBanken&&W.__briefkopfBanken())||[]}catch(_e){liste=[]}
    if(!liste.length)return '<option value="0" selected>Bankverbindung aus den Bürostammdaten</option>';
    return liste.map((k,i)=>'<option value="'+i+'"'+(Number(z.konto)===i?' selected':'')+'>'+E((k.accountType||('Konto '+(i+1)))+' · '+(k.bankName||'ohne Banknamen'))+'</option>').join('');
  }
  function zeilenPropsHTML(zid){
    const z=S.bk[zid];const max=maxZeilen(zid);const dis=S.readOnly?' disabled':'';
    let h='<div class="bk-pp-sec"><span>Zeilen</span>'+(z.zeilen.length<max&&!S.readOnly?'<button type="button" class="bk-link" data-addline="'+zid+'">+ Zeile</button>':'')+'</div>';
    h+=z.zeilen.map((l,i)=>'<div class="bk-zeile'+(l.an===false?' aus':'')+'"><div class="bk-zeile-kopf"><b>Zeile '+(i+1)+'</b>'
      +(zid==='info'?'<label class="bk-check" style="font-size:11.5px"><input type="checkbox" data-linean="'+zid+':'+i+'"'+(l.an!==false?' checked':'')+dis+'> zeigen</label>':'')
      +(z.zeilen.length>1?'<button type="button" class="bk-ib" data-delline="'+zid+':'+i+'" title="Zeile entfernen" aria-label="Zeile entfernen"'+dis+'>'+I.x+'</button>':'')+'</div>'
      +fmtHTML(zid,i,l)+'<input class="bk-txt" type="text" data-z="'+zid+'" data-i="'+i+'" value="'+A(l.t)+'" spellcheck="false" aria-label="Text Zeile '+(i+1)+'"'+dis+'></div>').join('');
    h+='<div class="bk-pp-sec" style="margin-top:2px"><span>Bausteine einfügen</span><span style="text-transform:none;letter-spacing:0;font-size:11px">an der Cursorposition</span></div>'+chipsHTML(S.chipsAlle);
    if(zid==='kopfRechts')h+='<div class="bk-fld"><label>Ausrichtung des Blocks</label><div class="bk-seg" role="group">'+['left','center','right'].map(a=>'<button type="button" data-align="'+a+'"'+(z.align===a?' class="on"':'')+dis+'>'+({left:'Links',center:'Zentriert',right:'Rechts'})[a]+'</button>').join('')+'</div></div>';
    if(zid==='absender')h+='<label class="bk-check"><input type="checkbox" data-opt="absender.linie"'+(z.linie?' checked':'')+dis+'> Linie unter der Absenderzeile</label><div class="bk-pp-hilfe">Die Absenderzeile steht über dem Anschriftfeld und wird bei Fensterumschlägen sichtbar. Sie ist Teil des Anschriftfelds nach DIN 5008 und deshalb einzeilig.</div>';
    if(zid==='fuss')h+='<div class="bk-fld"><label>Bankverbindung für BANK · IBAN · BIC</label><select data-opt="fuss.konto"'+dis+'>'+kontoOptionen(z)+'</select></div><div class="bk-pp-hilfe">Bis zu vier Zeilen bei y = 58 / 45 / 32 / 19 pt, wie heute. Ein leerer Baustein lässt seinen Abschnitt zwischen den Trennzeichen wegfallen.</div>';
    if(zid==='fuss'&&S.art==='bericht')h+='<div class="bk-pp-hilfe">Im Berichtsdruck bleibt der Seitenfuß fest: eine Zeile mit Inhaber:in, Anschrift, Telefon und E-Mail sowie die Seitenzahl. Diese Fußzeile gilt für Anschreiben, Vorlagenbriefe und Freidokumente.</div>';
    if(zid==='info')h+='<div class="bk-pp-hilfe">Rechtsbündig ab 165 mm von oben. Heute gibt es nur „Ihr Zeichen" und „Ort, Datum"; die weiteren Zeilen sind neu und lassen sich je Zeile ein- und ausblenden.</div>';
    if(zid==='kopfLinks'){const wer=betreuerOderBuero();
      h+='<div class="bk-fld"><label>Erste Zeile zeigt</label><div class="bk-seg" role="group"><button type="button" data-wer="betreuer"'+(wer==='betreuer'?' class="on"':'')+dis+'>Betreuer:in des Falls</button><button type="button" data-wer="buero"'+(wer==='buero'?' class="on"':'')+dis+'>Büro</button></div><div class="bk-pp-hilfe">BETREUER kommt aus dem Unterschriftenspeicher des Falls; ohne Fall (Bürodokumente) steht die Inhaber:in. BÜRO ist der Firmenname.</div></div>'+(S.readOnly?'':eigenHTML());}   // Nacharbeit 06.09.2026 P3: Nur-Lese zeigt ihn oben
    return h;
  }

  /* ── Meine Anpassung: Name, Titel, Funktionszeile je Person (P4) ──
     Persönliche Abweichung nach dem Muster subjectTemplates (eigene Wahl > Bürovorgabe > Standard):
     gespeichert über __briefkopfEigenSpeichern (online /api/user-prefs/briefkopf-eigen, lokal
     bueroLocal.briefkopfEigen), wirksam nur, wenn das Kartenfeld eigeneErlaubt UND der
     Sperrschalter briefkopf.eigeneErlaubt es zulassen (__briefkopfEigenErlaubt). Der Entwurf
     lebt in S.eigen (nicht Teil der Karte, daher kein „Geändert“-Status); die Vorschau zeigt den
     linken Kopf der GESPEICHERTEN Bürovorgabe mit dem Entwurf - genau so zeichnet es das PDF.
     Auch in der Nur-Lese-Ansicht bedienbar: die Abweichung gehört der Person, nicht dem Büro.
     Nacharbeit 06.09.2026 P3: die Briefkopf-Seite ist für alle angemeldeten Personen sichtbar; in der
     Nur-Lese-Ansicht rendert propsHTML diesen Abschnitt IMMER ganz oben in der Eigenschaftenspalte
     (unabhängig vom gewählten Baustein), im Bearbeitungsmodus bleibt er am Ende des kopfLinks-Zweigs. */
  function eigenGespeichert(){try{return (W.__briefkopfEigen&&W.__briefkopfEigen())||null}catch(_e){return null}}
  function eigenErlaubt(){try{return typeof W.__briefkopfEigenErlaubt==='function'?!!W.__briefkopfEigenErlaubt():true}catch(_e){return true}}
  /* Nacharbeit 06.09.2026 P2 (Fund 12): Fallbezug der Anpassung (Befund aus der Karte) und der Live-Hinweis
     zum geöffneten Fall unter der Statuszeile. */
  function eigenBefund(){try{return typeof W.__briefkopfEigenBefund==='function'?W.__briefkopfEigenBefund():null}catch(_e){return null}}
  /* Nacharbeit 06.09.2026 (Befund 8): Statuszeile „Gespeichert – ruht im geöffneten Fall.“ statt „gilt für Ihre
     Ausgaben“, wenn im geöffneten Fall eine andere Person die Betreuung führt (der Live-Hinweis darunter bleibt). */
  function eigenRuht(){const b=eigenBefund();return !!(b&&b.gilt===false&&b.grund==='fremder-fall')}
  function eigenLiveHinweis(){
    const b=eigenBefund();
    if(!b)return '';
    if(b.gilt===false&&b.grund==='fremder-fall')return '<div class="bk-pp-hilfe">Im geöffneten Fall führt '+A(b.betreuer||'eine andere Person')+' die Betreuung – dort wird die Bürovorgabe mit diesem Namen gedruckt.</div>';
    if(b.grund==='identitaet-unbekannt')return '<div class="bk-pp-hilfe">Ohne Anmeldung (Datei-/Außendienstbetrieb) gilt Ihre Anpassung für alle Ausgaben.</div>';
    return '';
  }
  function eigenEntwurf(){
    if(!S.eigen){const g=eigenGespeichert()||{};S.eigen={name:g.name||'',titel:g.titel||'',funktion:g.funktion||''};}
    return S.eigen;
  }
  function eigenKarte(){
    let k=gespeicherteKarte();
    try{if(typeof W.__briefkopfEigenAnwenden==='function')k=W.__briefkopfEigenAnwenden(k,eigenEntwurf());}catch(_e){}
    return k;
  }
  function eigenVorschauHTML(){
    const k=eigenKarte();const e=k.eigen||{};
    const zl=((k.kopfLinks&&k.kopfLinks.zeilen)||[]).filter(l=>l&&l.an!==false).map(l=>{
      const h=zeileHTML(l.t,true,{eigen:e,karte:k});
      return h?'<div class="bk-zl" style="--zf:'+farbe(l.color)+';font-size:'+px(l.size)+'">'+h+'</div>':'';
    }).join('');
    return zl||'<span class="bk-platz">(keine Zeilen im linken Kopf)</span>';
  }
  function funktionsPlatz(){
    const k=gespeicherteKarte();
    const NAMEN=/(^|[^A-ZÄÖÜ0-9])(BETREUER|BÜRO|INHABER)(?![A-ZÄÖÜ0-9])/;
    const zl=(k.kopfLinks&&k.kopfLinks.zeilen)||[];
    const hatNamen=zl.some(l=>NAMEN.test(String((l&&l.t)||'')));
    const z=zl.find((l,i)=>l&&l.an!==false&&!NAMEN.test(String(l.t||''))&&(i>0||!hatNamen));   // wie briefkopfEigenAnwenden
    if(!z)return '';
    try{const kx=kontext({eigen:{},karte:k});kx.marke=false;return W.__briefkopfKlartext?W.__briefkopfKlartext(z.t,kx):String(z.t||'')}catch(_e){return String(z.t||'')}
  }
  function eigenHTML(){
    const e=eigenEntwurf(),g=eigenGespeichert(),erlaubt=eigenErlaubt();
    const hinweisSchalter=(S.dirty&&(S.bk.eigeneErlaubt!==false)!==(gespeicherteKarte().eigeneErlaubt!==false))
      ?'<div class="bk-pp-hilfe">Der Schalter „Eigene Anpassungen erlauben“ ist geändert und gilt nach dem Speichern der Bürovorgabe.</div>':'';
    let h='<div class="bk-pp-sec" style="margin-top:2px"><span>Meine Anpassung</span><span class="set-reich set-reich-ich" title="Gilt für Ihre Ausgaben ohne Fallbezug und für Fälle, die Sie als Betreuer:in führen">Person</span></div><div class="bk-eigen" data-bk="eigen">';
    if(!erlaubt){
      h+='<div class="bk-pp-hilfe">Das Büro erlaubt keine eigenen Anpassungen am Briefkopf; es gilt die Bürovorgabe.'+(g?' Ihre gespeicherte Anpassung bleibt erhalten, wirkt aber nicht.':'')+'</div>'
        +(g?'<div class="bk-eigen-knoepfe"><button type="button" class="bk-btn quiet" data-act="eigen-loeschen">Meine Anpassung entfernen</button></div>':'')+hinweisSchalter+'</div>';
      return h;
    }
    const platz={name:klartext('BETREUER',{eigen:{}})||'wie Bürovorgabe',titel:klartext('TITEL',{eigen:{}})||'wie Bürostammdaten',funktion:funktionsPlatz()||'z. B. Rechtliche Betreuungen'};
    h+='<div class="bk-pp-hilfe">Name, Titel und Funktionszeile für Ihre Ausgaben. Sie erscheinen auf Bürodokumenten ohne Fallbezug und auf Ausgaben zu Fällen, die Sie als rechtliche:r Betreuer:in führen. Bei Fällen anderer Betreuer:innen steht deren Name; Titel und Funktionszeile folgen dann der Bürovorgabe. Leere Felder übernehmen die Vorgabe.</div>'
      +[['name','Name (Baustein BETREUER)',120],['titel','Titel (Baustein TITEL)',120],['funktion','Funktionszeile',160]].map(([f,l,max])=>'<div class="bk-fld"><label>'+l+'</label><input type="text" data-eigen="'+f+'" value="'+A(e[f])+'" placeholder="'+A(platz[f])+'" maxlength="'+max+'" aria-label="'+l+'"></div>').join('')
      +'<div class="bk-fld"><label>So erscheint Ihr Kopf links</label><div class="bk-eigen-vorschau" data-bk="eigen-vorschau">'+eigenVorschauHTML()+'</div></div>'
      +'<div class="bk-eigen-knoepfe"><button type="button" class="bk-btn primary" data-act="eigen-speichern">Für mich speichern</button>'+(g?'<button type="button" class="bk-btn quiet" data-act="eigen-loeschen">Entfernen</button>':'')+'</div>'
      +'<div class="bk-pp-hilfe">'+(g?(eigenRuht()?'Gespeichert – ruht im geöffneten Fall.':'Gespeichert – gilt für Ihre Ausgaben.'):'Keine eigene Anpassung gespeichert.')+'</div>'+eigenLiveHinweis()+hinweisSchalter+'</div>';
    return h;
  }
  async function eigenSpeichern(btn,loeschen){
    if(typeof W.__briefkopfEigenSpeichern!=='function'){T('Die Briefkopf-Ablage ist nicht geladen.');return}
    if(btn)btn.disabled=true;
    S.speichert=true;   // briefkopfReady aus dem eigenen Speichern ist kein fremder Eingriff
    try{
      const e=loeschen?null:eigenEntwurf();
      const erg=await W.__briefkopfEigenSpeichern(e);
      S.eigen=null;
      T(erg?'Meine Anpassung gespeichert – gilt ab jetzt für Ihre Ausgaben.':'Meine Anpassung entfernt – es gilt die Bürovorgabe.');
      try{if(typeof einIndikatorenZeichnen==='function')einIndikatorenZeichnen()}catch(_e){}   // Nacharbeit 06.09.2026 P3: Indikator zählt auch die Anpassung
    }catch(err){T('Speichern fehlgeschlagen: '+((err&&err.message)||err))}
    finally{S.speichert=false;if(btn)btn.disabled=false;render();}
  }
  function propsHTML(){
    const zid=S.sel;const meta=zone(zid);const bk=S.bk;const dis=S.readOnly?' disabled':'';
    /* Nacharbeit 06.09.2026 P3: in der Nur-Lese-Ansicht steht „Meine Anpassung“ IMMER ganz oben in der
       Eigenschaftenspalte - unabhängig vom gewählten Baustein -, darunter die deaktivierten Eigenschaften
       des Bausteins wie bisher. Der Abschnitt am Ende des kopfLinks-Zweigs entfällt dort (keine Doppelung). */
    const eigenOben=S.readOnly?'<div class="bk-pp-body bk-pp-eigen-oben">'+eigenHTML()+'</div>':'';
    if(!meta)return eigenOben+'<div class="bk-pp-leer">'+I.layout+'Baustein links oder auf der Seite anklicken.</div>';
    const st=bk[zid]||{};
    const kopf='<div class="bk-pp-kopf"><h4>'+E(meta.nm)+'<small>'+E(meta.sub)+'</small></h4>'
      +(meta.art==='fest'?'<span class="bk-fix">fest</span>':'<label class="bk-check" style="font-size:12px"><input type="checkbox" data-an="'+zid+'"'+(st.an!==false?' checked':'')+dis+'> sichtbar</label>')+'</div>';
    let body='';
    if(meta.art==='zeilen')body=zeilenPropsHTML(zid);
    else if(meta.art==='band'){const b=bk.band;
      body='<div class="bk-pp-sec"><span>Stil</span></div><div class="bk-seg" role="group">'+[['band','Farbband'],['linie','Linie'],['keins','Keins']].map(([v,n])=>'<button type="button" data-stil="'+v+'"'+(b.stil===v?' class="on"':'')+dis+'>'+n+'</button>').join('')+'</div>'
        +'<div class="bk-row2"><div class="bk-fld"><label>Höhe / Stärke (pt)</label><div class="bk-stufe"><span class="num"><button type="button" data-num="band.hoehe:-1" aria-label="niedriger"'+dis+'>−</button><span>'+de(b.hoehe)+' pt</span><button type="button" data-num="band.hoehe:1" aria-label="höher"'+dis+'>+</button></span></div></div>'
        +'<div class="bk-fld"><label>Farbe</label><div class="bk-hexwert"><input type="color" data-colorpick="farbe" value="'+A(bk.farbe)+'" aria-label="CI-Farbe"'+dis+'><span class="bk-pp-hilfe">CI-Farbe · '+E(bk.farbe)+'<br>gilt für Band, Linien und blaue Zeilen</span></div></div></div>'
        +'<div class="bk-pp-sec"><span>Text im Band</span></div><div class="bk-zeile"><input class="bk-txt" type="text" data-z="band" data-i="text" value="'+A(b.text)+'" spellcheck="false" aria-label="Text im Band"'+dis+'>'
        +'<div class="bk-fmt"><span class="bk-stufe"><span class="num"><button type="button" data-num="band.textSize:-0.5" aria-label="kleiner"'+dis+'>−</button><span>'+de(b.textSize)+' pt</span><button type="button" data-num="band.textSize:0.5" aria-label="größer"'+dis+'>+</button></span></span><span class="sep"></span>'
        +'<span class="bk-farbe">'+[['weiss','#ffffff','Weiß'],['ci',bk.farbe,'CI-Farbe']].map(([v,c,n])=>'<button type="button" data-bandtextfarbe="'+v+'" class="'+(b.textFarbe===v?'on':'')+'" style="--zb:'+c+'" title="'+n+'" aria-label="'+n+'"'+dis+'></button>').join('')+'</span><span class="sep"></span>'
        +'<div class="bk-seg" style="height:26px"><button type="button" data-bandalign="left" style="height:24px;padding:0 8px"'+(b.align==='left'?' class="on"':'')+dis+'>Links</button><button type="button" data-bandalign="right" style="height:24px;padding:0 8px"'+(b.align==='right'?' class="on"':'')+dis+'>Rechts</button></div></div></div>'
        +chipsHTML(false)
        +'<div class="bk-pp-hilfe">Heute: Band 22 pt hoch in CI-Blau mit Büroname in Weiß, rechtsbündig. Linie und „Keins" sind neu.</div>';}
    else if(meta.art==='signatur'){
      body='<div class="bk-fld"><label>Text unter der Unterschrift</label><input class="bk-txt" type="text" data-z="signatur" data-i="text" value="'+A(bk.signatur.text)+'" maxlength="240" aria-label="Text unter der Unterschrift"'+dis+'></div>'
        +chipsHTML(true)+'<div class="bk-pp-hilfe">Freier Text oder Bausteine, z. B. BETREUER · Rechtliche Betreuung. Ein leeres Feld blendet die Beschriftung aus. Die Unterschrift selbst bleibt unverändert.</div>';
    }
    else if(meta.art==='fest'){
      body='<div class="bk-pp-hilfe" style="font-size:12.5px;line-height:1.5">Das Anschriftfeld liegt nach DIN 5008 Form B fest: 45 mm von oben, 20 mm vom linken Rand, 85 × 45 mm, bis sechs Zeilen à 16 pt. Der Inhalt kommt aus dem Empfänger des Dokuments (Gericht, Kontakt oder freie Eingabe) – wie heute.</div>'
        +'<div class="bk-pp-sec" style="margin-top:8px"><span>Zugehörig</span></div><button type="button" class="bk-btn quiet" data-sel="absender" style="justify-content:flex-start">Absenderzeile bearbeiten →</button>';}
    else if(meta.art==='falz'){const f=bk.falz;
      body='<label class="bk-check"><input type="checkbox" data-opt="falz.an"'+(f.an?' checked':'')+dis+'> Falzmarken bei 105 und 210 mm</label><label class="bk-check"><input type="checkbox" data-opt="falz.loch"'+(f.loch?' checked':'')+dis+'> Lochmarke bei 148,5 mm</label>'
        +'<div class="bk-pp-hilfe">Kurze Striche am linken Seitenrand, 0,6 pt in Grau. Sie erleichtern Falten und Lochen und sind heute nicht vorhanden.</div>';}
    else if(meta.art==='folge'){const f=bk.folge;
      body='<div class="bk-pp-sec"><span>Stil</span></div><div class="bk-seg" role="group">'+[['band','Schmales Band'],['linie','Linie'],['keins','Nur Text']].map(([v,n])=>'<button type="button" data-folgestil="'+v+'"'+(f.stil===v?' class="on"':'')+dis+'>'+n+'</button>').join('')+'</div>'
        +'<div class="bk-fld"><label>Höhe / Stärke (pt)</label><div class="bk-stufe"><span class="num"><button type="button" data-num="folge.hoehe:-1" aria-label="niedriger"'+dis+'>−</button><span>'+de(f.hoehe)+' pt</span><button type="button" data-num="folge.hoehe:1" aria-label="höher"'+dis+'>+</button></span></div></div>'
        +'<div class="bk-pp-sec"><span>Text</span></div><div class="bk-zeile"><input class="bk-txt" type="text" data-z="folge" data-i="text" value="'+A(f.text)+'" spellcheck="false" aria-label="Text der Folgeseite"'+dis+'></div>'
        +'<label class="bk-check"><input type="checkbox" data-opt="folge.seitenzahl"'+(f.seitenzahl?' checked':'')+dis+'> Seitenzahl</label><div class="bk-zeile"><input class="bk-txt" type="text" data-z="folge" data-i="seitenText" value="'+A(f.seitenText)+'" spellcheck="false" aria-label="Format der Seitenzahl"'+dis+'></div>'
        +chipsHTML(false)
        +'<div class="bk-pp-hilfe">Heute: Band 13 pt mit Büroname in 7,5 pt Weiß. Die Seitenzahl gibt es bisher nur im Berichtsdruck.</div>';}
    const global='<div class="bk-pp-sec" style="margin-top:6px"><span>Bürovorgabe</span></div><div class="bk-vorgabe"><div class="bk-row2">'
      +'<div class="bk-fld"><label>CI-Farbe</label><div class="bk-hexwert"><input type="color" data-colorpick="farbe" value="'+A(bk.farbe)+'" aria-label="CI-Farbe"'+dis+'><code style="font-size:11px" data-bk="hex-farbe">'+E(bk.farbe)+'</code></div></div>'
      +'<div class="bk-fld"><label>Grauton</label><div class="bk-hexwert"><input type="color" data-colorpick="grau" value="'+A(bk.grau)+'" aria-label="Grauton"'+dis+'><code style="font-size:11px" data-bk="hex-grau">'+E(bk.grau)+'</code></div></div></div>'
      +'<div class="bk-fld"><label>Schrift</label><select disabled aria-label="Schrift"><option>DejaVu Sans (eingebettet, Unicode)</option></select><div class="bk-pp-hilfe">Nur diese Schrift ist im PDF eingebettet. <em>Kursiv</em> nutzt den eingebetteten Schnitt Oblique.</div></div>'
      +'<label class="bk-check"><input type="checkbox" data-opt="landAnzeigen"'+(bk.landAnzeigen?' checked':'')+dis+'> Land in Büroanschrift und LAND-Baustein anzeigen</label><div class="bk-pp-hilfe">Gilt für Kopf, Absenderzeile und Fußzeile. Die Empfängeranschrift bleibt vollständig.</div>'
      +'<label class="bk-check"><input type="checkbox" data-opt="eigeneErlaubt"'+(bk.eigeneErlaubt!==false?' checked':'')+dis+'> Eigene Anpassungen erlauben (Name, Titel, Funktionszeile je Person)</label></div>';
    const foot='<div class="bk-pp-foot"><span>'+(S.readOnly?'Nur-Lese-Ansicht':(S.dirty?'Geändert, noch nicht gespeichert':'Entspricht der gespeicherten Vorgabe'))+'</span><span class="spacer"></span>'
      +(S.readOnly||meta.art==='fest'?'':'<button type="button" class="bk-link" data-act="resetzone">Baustein zurücksetzen</button>')+'</div>';
    return eigenOben+kopf+'<div class="bk-pp-body">'+body+global+'</div>'+foot;
  }

  /* ── Werkzeugzeile ── */
  function toolsHTML(){
    const dis=S.readOnly?' disabled':'';
    return '<span class="bk-lab">Ausgangspunkt</span>'
      +'<select data-bk="preset" aria-label="Ausgangspunkt"'+dis+'>'+AUSGANG_NAMEN.map(([v,n])=>'<option value="'+v+'">'+E(n)+'</option>').join('')+'<option value="eigen" disabled>Eigen (geändert)</option></select>'
      +'<span class="bk-lab">Vorschau</span>'
      +'<div class="bk-seg" role="group" aria-label="Seite"><button type="button" class="on" data-seite="erst">Erstseite</button><button type="button" data-seite="folge">Folgeseite</button></div>'
      +'<div class="bk-seg" role="group" aria-label="Dokumentart"><button type="button" class="on" data-art="brief">Anschreiben</button><button type="button" data-art="bericht">Berichtsdruck</button></div>'
      +'<label class="bk-check" style="font-size:12px"><input type="checkbox" data-bk="din" checked> DIN-Hilfslinien</label>'
      +'<span class="bk-rechts"><span class="bk-status-pill" data-bk="status"><i></i>Standard-Briefkopf gilt</span>'
      +'<button type="button" class="bk-btn quiet" data-act="pdf">Vorschau als PDF</button>'
      +'<button type="button" class="bk-btn quiet" data-act="reset"'+dis+'>Zurücksetzen</button>'
      +'<button type="button" class="bk-btn primary" data-act="save"'+dis+'>Speichern</button></span>';
  }

  /* ── Zeichnen ── */
  function statusZeichnen(){
    if(!root)return;
    const pill=root.querySelector('[data-bk="status"]');
    if(pill){
      const text=S.dirty?'Geändert – nicht gespeichert':(gepflegt()?'Eigener Briefkopf gepflegt':'Standard-Briefkopf gilt');
      pill.className='bk-status-pill'+(S.dirty?' geaendert':'');
      pill.innerHTML='<i></i>'+E(text);
      pill.title=S.fremd?'Die Bürovorgabe wurde inzwischen an anderer Stelle geändert. Speichern überschreibt sie mit diesem Stand.':(S.dirty?'Speichern macht diesen Stand zur Bürovorgabe.':'');
    }
    const ps=root.querySelector('[data-bk="preset"]');
    if(ps){const eigen=istEigen();const o=ps.querySelector('option[value="eigen"]');if(o)o.disabled=!eigen;ps.value=eigen?'eigen':S.preset;}
    root.querySelectorAll('[data-seite]').forEach(b=>b.classList.toggle('on',b.dataset.seite===S.seite));
    root.querySelectorAll('[data-art]').forEach(b=>b.classList.toggle('on',b.dataset.art===S.art));
    const dinBox=root.querySelector('[data-bk="din"]');if(dinBox)dinBox.checked=!!S.din;
  }
  function render(nurSeite){
    if(!root||!S)return;
    const stage=root.querySelector('.bk-stage');
    if(stage){
      const leer=musterFelder();
      const kopf=(S.seite==='folge'?'Folgeseite':'Erstseite')+' · '+(S.art==='brief'?'Anschreiben auf Briefkopf':'Berichtsdruck')+' · Bürodaten „'+(klartext('BÜRO')||'Betreuungsbüro')+'“'+(leer.length?' · Musterwerte für '+leer.join(', '):'');
      stage.innerHTML='<div class="bk-vorschau-kopf"><span>'+E(kopf)+'</span><span>595 × 842 pt · Maßstab <span data-bk="massstab">100 %</span></span></div><div class="bk-sheet-wrap">'+sheetHTML()+'</div>'
        +'<div class="bk-legende"><span><i></i> Baustein (klickbar)</span><span><i class="f"></i> fest nach DIN 5008</span><span>Marke = Baustein-Wert</span></div>';
      fitSheet();
    }
    statusZeichnen();
    if(nurSeite){
      const hf=root.querySelector('[data-bk="hex-farbe"]'),hg=root.querySelector('[data-bk="hex-grau"]');
      if(hf)hf.textContent=S.bk.farbe;if(hg)hg.textContent=S.bk.grau;
      return;
    }
    const rail=root.querySelector('.bk-rail'),props=root.querySelector('.bk-props');
    if(rail)rail.innerHTML=railHTML();
    if(props)props.innerHTML=propsHTML();
  }
  function fitSheet(){
    if(!root)return;
    const st=root.querySelector('.bk-stage'),sh=root.querySelector('.bk-sheet'),wrap=root.querySelector('.bk-sheet-wrap');
    if(!st||!sh)return;
    const breite=st.clientWidth||640;
    const z=Math.max(.5,Math.min(1,(breite-44)/595));
    if('zoom' in document.documentElement.style){sh.style.zoom=String(z);}
    else{sh.style.transform='scale('+z+')';sh.style.transformOrigin='0 0';if(wrap){wrap.style.width=Math.round(595*z)+'px';wrap.style.height=Math.round(842*z)+'px';}}
    const lab=root.querySelector('[data-bk="massstab"]');if(lab)lab.textContent=Math.round(z*100)+' %';
  }
  /* Der Dreispalt füllt die Resthöhe des Einstellungsinhalts (.set-inhalt ist ein
     block-Scroller, deshalb per Messung statt flex). Mindestens 480 px, sonst rollt der Wirt. */
  function hoehe(){
    if(!root)return;
    const app=root.querySelector('.bk-app');if(!app)return;
    const inhalt=root.closest('.set-inhalt');
    if(!inhalt){app.style.height='720px';return}
    const oben=app.getBoundingClientRect().top-inhalt.getBoundingClientRect().top+inhalt.scrollTop;
    const frei=Math.floor(inhalt.clientHeight-oben);
    app.style.height=Math.max(480,frei)+'px';
  }

  /* ── Bedienung ── */
  function pfad(o,p){const t=p.split('.');let c=o;for(let i=0;i<t.length-1;i++)c=c[t[i]];return {obj:c,key:t[t.length-1]}}
  function fokusSetzen(z,i,a,e){
    const inp=root.querySelector('.bk-txt[data-z="'+z+'"][data-i="'+i+'"]');
    if(inp){inp.focus();try{inp.setSelectionRange(a,e==null?a:e)}catch(_e){}}
  }
  function fmtAnwenden(z,i,art){
    const inp=root.querySelector('.bk-txt[data-z="'+z+'"][data-i="'+i+'"]');const l=S.bk[z].zeilen[i];if(!l)return;
    const m={b:'**',i:'*',u:'__'}[art];let v=l.t;
    let a=inp?inp.selectionStart:0,e=inp?inp.selectionEnd:0;
    const re=new RegExp('^'+m.replace(/\*/g,'\\*')+'(.*)'+m.replace(/\*/g,'\\*')+'$');
    if(a===e){const war=re.test(v);v=war?v.replace(re,'$1'):m+v+m;a=e=Math.max(0,Math.min(v.length,a+(war?-m.length:m.length)));}   /* ganze Zeile; der Cursor bleibt an seiner Stelle (Mockup), keine Vollauswahl */
    else{const sel=v.slice(a,e);const neu=re.test(sel)?sel.replace(re,'$1'):m+sel+m;v=v.slice(0,a)+neu+v.slice(e);e=a+neu.length;}
    l.t=v;aendere();render();fokusSetzen(z,i,a,e);
  }
  function chipEinfuegen(tok){
    const f=S.fokus||{z:S.sel,i:0,pos:null};let ziel;
    if(f.z==='band'||f.z==='folge'||f.z==='signatur'){const feld=(f.i==='text'||f.i==='seitenText')?f.i:'text';ziel={get:()=>S.bk[f.z][feld],set:v=>{S.bk[f.z][feld]=v}};f.i=feld;}
    else{const zl=S.bk[f.z]&&S.bk[f.z].zeilen;if(!zl||!zl.length)return;const k=Math.min(Number(f.i)||0,zl.length-1);ziel={get:()=>zl[k].t,set:v=>{zl[k].t=v}};f.i=k;}
    const v=String(ziel.get()||'');const pos=f.pos==null?v.length:Math.min(f.pos,v.length);const vor=v.slice(0,pos),nach=v.slice(pos);
    /* Leerzeichen nur weglassen hinter Leerraum, ( | : oder einer ÖFFNENDEN Marke (am Anfang oder nach Leerraum)
       und vor Leerraum, , . | ) oder einer SCHLIESSENDEN Marke (vor Leerraum oder am Ende): „**BETREUER**“ + TITEL
       wird „**BETREUER** TITEL“, „**|**“ + BÜRO wird „**BÜRO**“ (Mockup, ohne verklebte Marken). */
    const neu=vor+(vor&&!/(\s|[(|:]|(^|\s)[*_]+)$/.test(vor)?' ':'')+tok+(nach&&!/^(\s|[,.|)]|[*_]+(\s|$))/.test(nach)?' ':'')+nach;
    ziel.set(neu);S.fokus={z:f.z,i:f.i,pos:neu.length-nach.length};aendere();render();
    fokusSetzen(f.z,f.i,S.fokus.pos);
  }
  function augeSchalten(zid){
    if(S.readOnly)return;
    const z=S.bk[zid];if(!z)return;
    z.an=z.an===false;
    if(zid==='band'&&z.an&&z.stil==='keins')z.stil='band';
    aendere();render();
  }
  function beiKlick(ev){
    const t=ev.target;
    const eye=t.closest('[data-eye]');if(eye){ev.stopPropagation();augeSchalten(eye.dataset.eye);return}
    const sel=t.closest('[data-sel]');if(sel){S.sel=sel.dataset.sel;S.fokus=null;render();return}
    const zn=t.closest('[data-zone]');if(zn){S.sel=zn.dataset.zone;S.fokus=null;render();return}
    const b=t.closest('button');if(!b||b.disabled)return;
    const d=b.dataset;
    if(d.seite){S.seite=d.seite;if(S.seite==='folge')S.sel='folge';else if(S.sel==='folge')S.sel='kopfLinks';render();return}
    if(d.art){S.art=d.art;render();return}
    if(d.act==='pdf'){vorschauPdf(b);return}
    if(d.chips){S.chipsAlle=true;render();return}
    if(d.act==='eigen-speichern'){eigenSpeichern(b,false);return}
    if(d.act==='eigen-loeschen'){eigenSpeichern(b,true);return}
    if(S.readOnly)return;
    if(d.fmt){const w=b.closest('.bk-fmt');fmtAnwenden(w.dataset.z,Number(w.dataset.i),d.fmt);return}
    if(d.size){const w=b.closest('.bk-fmt');const l=S.bk[w.dataset.z].zeilen[Number(w.dataset.i)];l.size=Math.min(16,Math.max(6,Math.round((l.size+Number(d.size))*2)/2));aendere();render();return}
    if(d.color){const w=b.closest('.bk-fmt');S.bk[w.dataset.z].zeilen[Number(w.dataset.i)].color=d.color;aendere();render();return}
    if(d.chip){chipEinfuegen(d.chip);return}
    if(d.addline){const z=S.bk[d.addline];if(z.zeilen.length>=maxZeilen(d.addline))return;const letzte=z.zeilen[z.zeilen.length-1]||{size:9,color:'schwarz'};z.zeilen.push({t:'',size:letzte.size,color:letzte.color,an:true});aendere();render();S.fokus={z:d.addline,i:z.zeilen.length-1,pos:0};fokusSetzen(d.addline,z.zeilen.length-1,0);return}
    if(d.delline){const [z,i]=d.delline.split(':');if(S.bk[z].zeilen.length>1)S.bk[z].zeilen.splice(Number(i),1);S.fokus=null;aendere();render();return}
    if(d.align){S.bk.kopfRechts.align=d.align;aendere();render();return}
    if(d.stil){const bd=S.bk.band;bd.stil=d.stil;if(d.stil==='band'&&bd.hoehe<8)bd.hoehe=22;if(d.stil==='linie'&&bd.hoehe>4)bd.hoehe=1.2;bd.an=d.stil!=='keins';aendere();render();return}
    if(d.folgestil){const fo=S.bk.folge;fo.stil=d.folgestil;if(d.folgestil==='band'&&fo.hoehe<6)fo.hoehe=13;if(d.folgestil==='linie'&&fo.hoehe>4)fo.hoehe=1;aendere();render();return}
    if(d.bandtextfarbe){S.bk.band.textFarbe=d.bandtextfarbe;aendere();render();return}
    if(d.bandalign){S.bk.band.align=d.bandalign;aendere();render();return}
    if(d.wer){const l=S.bk.kopfLinks.zeilen[0];if(l)l.t=d.wer==='buero'?l.t.replace(TOKEN_RE('BETREUER'),'$1BÜRO'):l.t.replace(TOKEN_RE('BÜRO'),'$1BETREUER');aendere();render();return}
    if(d.num){const [p,step]=d.num.split(':');const {obj,key}=pfad(S.bk,p);const grenzen={'band.hoehe':[0.6,40],'band.textSize':[6,16],'folge.hoehe':[0.6,30]}[p]||[0,99];obj[key]=Math.min(grenzen[1],Math.max(grenzen[0],Math.round((Number(obj[key])+Number(step))*2)/2));aendere();render();return}
    if(d.add==='freitext'){const z=S.bk.fuss;if(z.zeilen.length<maxZeilen('fuss')){z.zeilen.push({t:'Freitext, z. B. Sprechzeiten Mo–Do 9–12 Uhr',size:7.2,color:'grau',an:true});z.an=true;S.sel='fuss';S.seite='erst';aendere();render();}else T('Die Fußzeile hat schon vier Zeilen.');return}
    if(d.add==='linie'){const bd=S.bk.band;bd.stil='linie';bd.hoehe=1.2;bd.an=true;S.sel='band';S.seite='erst';aendere();render();return}
    if(d.act==='save'){speichern(b);return}
    if(d.act==='reset'){const frisch=ausgang(S.preset);if(!frisch)return;frisch.eigeneErlaubt=S.bk.eigeneErlaubt!==false;S.bk=norm(frisch);S.fokus=null;aendere();render();T('Auf den Ausgangspunkt „'+(AUSGANG_NAMEN.find(a=>a[0]===S.preset)||['',''])[1]+'“ zurückgesetzt – noch nicht gespeichert.');return}
    if(d.act==='resetzone'){const frisch=ausgang(S.preset);if(frisch&&frisch[S.sel]){S.bk[S.sel]=frisch[S.sel];S.bk=norm(S.bk);S.fokus=null;aendere();render();T('Baustein „'+zone(S.sel).nm+'“ zurückgesetzt.');}return}
  }
  function beiInput(ev){
    const t=ev.target;
    if(t.dataset&&t.dataset.eigen){
      eigenEntwurf()[t.dataset.eigen]=t.value;
      const v=root.querySelector('[data-bk="eigen-vorschau"]');if(v)v.innerHTML=eigenVorschauHTML();
      return;
    }
    if(S.readOnly)return;
    if(t.classList&&t.classList.contains('bk-txt')){
      const z=t.dataset.z,i=t.dataset.i;
      if(z==='band'||z==='folge'||z==='signatur')S.bk[z][i]=t.value;else if(S.bk[z]&&S.bk[z].zeilen[Number(i)])S.bk[z].zeilen[Number(i)].t=t.value;
      S.fokus={z,i:idx(i),pos:t.selectionStart};aendere();render(true);return;
    }
    if(t.dataset&&t.dataset.colorpick){if(/^#[0-9a-fA-F]{6}$/.test(t.value)){S.bk[t.dataset.colorpick]=t.value.toLowerCase();aendere();render(true);}}
  }
  function beiChange(ev){
    const t=ev.target;const d=t.dataset||{};
    if(d.bk==='preset'){if(S.readOnly)return;if(t.value==='eigen')return;const frisch=ausgang(t.value);if(!frisch)return;S.preset=t.value;frisch.eigeneErlaubt=S.bk.eigeneErlaubt!==false;S.bk=norm(frisch);S.fokus=null;aendere();render();return}
    if(d.bk==='din'){S.din=t.checked;render(true);return}
    if(S.readOnly)return;
    if(d.an){S.bk[d.an].an=t.checked;if(d.an==='band'&&t.checked&&S.bk.band.stil==='keins')S.bk.band.stil='band';aendere();render();return}
    if(d.linean){const [z,i]=d.linean.split(':');S.bk[z].zeilen[Number(i)].an=t.checked;aendere();render();return}
    if(d.opt){
      if(d.opt==='eigeneErlaubt'){S.bk.eigeneErlaubt=t.checked;aendere();render();return}
      const {obj,key}=pfad(S.bk,d.opt);
      obj[key]=t.type==='checkbox'?t.checked:(t.tagName==='SELECT'?Number(t.value):t.value);
      aendere();render();return;
    }
    if(d.colorpick){if(/^#[0-9a-fA-F]{6}$/.test(t.value)){S.bk[d.colorpick]=t.value.toLowerCase();aendere();render();}}
  }
  function beiFocus(ev){const t=ev.target;if(t&&t.classList&&t.classList.contains('bk-txt'))S.fokus={z:t.dataset.z,i:idx(t.dataset.i),pos:t.selectionStart}}
  function beiKeyup(ev){const t=ev.target;if(t&&t.classList&&t.classList.contains('bk-txt')&&S.fokus)S.fokus.pos=t.selectionStart}
  function beiKeydown(ev){
    const t=ev.target;
    if(t&&t.dataset&&t.dataset.eye&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();ev.stopPropagation();augeSchalten(t.dataset.eye)}
  }

  /* ── Speichern, Sperrschalter, Realtime ── */
  async function speichern(btn){
    if(S.readOnly||typeof W.__briefkopfSpeichern!=='function')return;
    if(btn)btn.disabled=true;
    S.speichert=true;
    try{
      const karte=norm(S.bk);
      karte.ausgangspunkt=istEigen()?'eigen':S.preset;
      /* Entspricht die Karte dem Standard (und erlaubt sie eigene Anpassungen wie der Standard), wird die
         Bürovorgabe ENTFERNT statt als Kopie gespeichert - so sagen Statuspille, Nav-Punkt und
         __briefkopfEffektiv().gepflegt dasselbe: „Standard-Briefkopf gilt“. */
      const istStandard=!!(W.__briefkopfIstStandard&&W.__briefkopfIstStandard(karte))&&karte.eigeneErlaubt!==false;
      /* Sperrschalter ZUERST: beide PUTs laufen über den Bereich officeJson, dessen Entprellung in den anderen
         Fenstern (handleOfficeEvent, 450 ms) nur die LETZTE Nutzlast behält - das Briefkopf-Ereignis muss das
         letzte sein, damit dort briefkopfLaden greift. sperrschalterAngleichen liest S.bk.eigeneErlaubt, das den
         Zielwert bereits trägt. */
      await sperrschalterAngleichen();
      if(istStandard&&typeof W.__briefkopfZuruecksetzen==='function'){await W.__briefkopfZuruecksetzen();S.bk=norm(karte);}
      else{const neu=await W.__briefkopfSpeichern(karte);S.bk=norm(neu||karte);}
      S.dirty=false;S.fremd=false;
      T(istStandard?'Standard-Briefkopf gespeichert – die Bürovorgabe ist entfernt, es gilt wieder der bisherige Kopf.':'Briefkopf als Bürovorgabe gespeichert – gilt ab jetzt für alle Ausgaben.');
      try{if(typeof einIndikatorenZeichnen==='function')einIndikatorenZeichnen()}catch(_e){}
      render();
    }catch(e){T('Speichern fehlgeschlagen: '+((e&&e.message)||e))}
    finally{S.speichert=false;if(btn)btn.disabled=!!S.readOnly}
  }
  /* Der Katalog-Sperrschalter briefkopf.eigeneErlaubt (Einstellungs-Vorgaben) und das Kartenfeld
     eigeneErlaubt entscheiden gemeinsam (P1: UND). Damit beide dasselbe sagen, zieht das
     Speichern die Büro-Stufe des Sperrschalters nach - nur online und nur mit Vorgaberecht. */
  async function sperrschalterAngleichen(){
    try{
      if(W.__appMode!=='online'||typeof einDarfVorgaben!=='function'||!einDarfVorgaben()||typeof einVorgabenSpeichern!=='function')return;
      const soll=S.bk.eigeneErlaubt!==false;
      const v=W.__einstellungenVorgabe?W.__einstellungenVorgabe('briefkopf.eigeneErlaubt'):undefined;
      const gesperrt=!!(v&&v.wert===false);
      if(soll===!gesperrt)return;
      if(soll&&v&&v.stufe!=='buero')return;   // Rollen-/Personen-Sperre bleibt Sache der Vorgabenseite
      await einVorgabenSpeichern(liste=>{
        const rest=liste.filter(z=>!(z&&z.key==='briefkopf.eigeneErlaubt'&&z.stufe==='buero'));
        if(!soll)rest.push({key:'briefkopf.eigeneErlaubt',stufe:'buero',ziel:'',wert:false,zwingend:true});
        return rest;
      },soll?'Sperrschalter „Eigene Anpassungen am Briefkopf" freigegeben.':'Sperrschalter „Eigene Anpassungen am Briefkopf" gesetzt: für alle gesperrt.');
    }catch(_e){}
  }
  function beiReady(){
    if(!root||!document.body||!document.body.contains(root)){abbauen();return}
    if(!S||S.speichert)return;
    if(!S.dirty){ladeZustand();render();}
    else{S.fremd=true;statusZeichnen();}
  }
  function beiProfil(){
    if(!root||!document.body||!document.body.contains(root)){abbauen();return}
    const aktiv=document.activeElement;
    if(aktiv&&root.contains(aktiv)){render(true);return}
    render();
  }

  /* ── Vorschau als PDF: echter zweiseitiger Musterbrief ── */
  const MUSTER_EMPFAENGER=['Amtsgericht Musterstadt','– Betreuungsgericht –','Gerichtsstraße 12','12345 Musterstadt'];
  const MUSTER_BETREFF='Jahresbericht für den Zeitraum 01.08.2025 bis 31.07.2026';
  const MUSTER_ABSAETZE=[
    'dies ist ein Musterbrief aus dem Briefkopf-Editor. Er zeigt, wie Anschreiben, Vorlagenbriefe und Freidokumente des Büros mit dem gewählten Briefkopf aussehen: Kopfzeilen links und rechts, Farbband oder Linie, Absenderzeile über dem Anschriftfeld, Informationsblock und Fußzeile.',
    'Die Bausteine des Kopfes sind mit den Bürostammdaten gefüllt; leere Felder zeigen erfundene Musterwerte. Der Fallbezug – betreute Person, Aktenzeichen und Gericht – ist ebenfalls erfunden und dient nur der Anschauung.',
    'Auf der zweiten Seite steht der Folgeseiten-Kopf mit Seitenzahl, wie ihn mehrseitige Dokumente tragen.'
  ];
  const MUSTER_FOLGE=[
    'Fortsetzung des Musterbriefs. Diese Seite zeigt den Folgeseiten-Kopf, den mehrseitige Anschreiben, Freidokumente und Vorlagenbriefe ab der zweiten Seite tragen: schmales Band, Linie oder nur Text, darunter die Seitenzahl im gewählten Format.',
    'Die Fußzeile wiederholt sich auf jeder Seite. Ändern Sie Größe, Farbe oder Text der Bausteine im Editor und erzeugen Sie die Vorschau erneut, um das Ergebnis zu prüfen.'
  ];
  function umbrechen(text,font,size,breite){
    const out=[];
    String(text||'').split(/\n/).forEach(abs=>{
      let zeile='';
      abs.split(/\s+/).filter(Boolean).forEach(wort=>{
        const probe=zeile?zeile+' '+wort:wort;
        if(font.widthOfTextAtSize(probe,size)<=breite)zeile=probe;else{if(zeile)out.push(zeile);zeile=wort;}
      });
      out.push(zeile);
    });
    return out;
  }
  function absatzZeichnen(page,text,opt){
    if(typeof pdfDrawWrapped==='function')return pdfDrawWrapped(page,text,opt);
    let yy=opt.y;
    umbrechen(opt.safe?opt.safe(text):text,opt.font,opt.size,opt.width).slice(0,opt.maxLines||999).forEach(z=>{page.drawText(z,{x:opt.x,y:yy,size:opt.size,font:opt.font,color:opt.color});yy-=opt.lineHeight});
    return yy;
  }
  async function musterbriefPdf(karteRoh){
    if(typeof PDFLib==='undefined')throw new Error('Die PDF-Bibliothek ist nicht geladen.');
    if(['__unifiedDocumentFonts','__unifiedLetterHead','__unifiedLetterSenderLine','__unifiedLetterInfoBlock','__unifiedLetterFooter'].some(f=>typeof W[f]!=='function'))throw new Error('Die Briefkopf-Zeichner sind nicht geladen.');
    const karte=norm(karteRoh);
    if(karteRoh&&karteRoh.gepflegt!==undefined)karte.gepflegt=!!karteRoh.gepflegt;   // Stand der Seite (seitenKarte) in die Zeichner tragen
    const kontextPdf={rueckfall:Object.assign({},muster()),karte,fremdesZeichen:''};
    const wert=t=>{try{return W.__briefkopfWert(t,kontextPdf)||''}catch(_e){return ''}};
    const klar=t=>{try{return W.__briefkopfKlartext?W.__briefkopfKlartext(t,kontextPdf):t}catch(_e){return t}};
    const pdf=await PDFLib.PDFDocument.create();
    const fonts=await W.__unifiedDocumentFonts(pdf);
    const reg=fonts.regular,bold=fonts.bold;
    const safe=fonts.unicode?(W.__unifiedText||(s=>String(s))):(W.__pdfSafeTextOriginal||(s=>String(s)));
    const ink=PDFLib.rgb(.05,.07,.09);
    const fuss=page=>W.__unifiedLetterFooter(page,fonts,{karte,kontext:kontextPdf});
    const absatz=(page,text,y,opt)=>absatzZeichnen(page,text,Object.assign({font:reg,size:10.5,x:80,y,width:438,lineHeight:16,color:ink,maxLines:24,safe},opt||{}));
    /* Seite 1 */
    const page=pdf.addPage([595.28,841.89]);
    let y=W.__unifiedLetterHead(page,fonts,{karte,kontext:kontextPdf,seite:1,seiten:2});
    if(typeof y!=='number')y=724;
    W.__unifiedLetterSenderLine(page,fonts,y,{karte,kontext:kontextPdf});
    let ry=y-20;
    MUSTER_EMPFAENGER.forEach(l=>{page.drawText(safe(l),{x:80,y:ry,size:10.5,font:reg,color:ink});ry-=16});
    const ortDatum=[wert('ORT'),wert('DATUM')].filter(Boolean).join(', ');
    W.__unifiedLetterInfoBlock(page,fonts,{fremdesZeichen:wert('IHR ZEICHEN'),ortDatum,karte,kontext:kontextPdf});
    let cy=538;
    ['Betreuungssache Dieter Rothenberg','geboren am 05.11.1968','wohnhaft in Gelsenkirchen, Musterweg 4',klar('Betreuungsgericht GERICHT; Az.: AZ')].filter(Boolean).forEach(l=>{cy=absatz(page,l,cy,{font:bold,lineHeight:15,maxLines:2})});
    cy-=18;
    cy=absatz(page,MUSTER_BETREFF,cy,{font:bold,size:11,lineHeight:15,maxLines:3});
    cy-=28;
    page.drawText(safe('Sehr geehrte Damen und Herren,'),{x:80,y:cy,size:10.5,font:reg,color:ink});
    cy-=28;
    MUSTER_ABSAETZE.forEach(a=>{cy=absatz(page,a,cy);cy-=8});
    cy-=20;
    page.drawText(safe('Mit freundlichen Grüßen'),{x:80,y:cy,size:10.5,font:reg,color:ink});
    cy-=42;
    if(karte.signatur.an!==false)page.drawText(safe(klar(karte.signatur.text)),{x:80,y:cy,size:10.5,font:reg,color:ink});
    fuss(page);
    /* Seite 2: Folgeseiten-Kopf */
    const page2=pdf.addPage([595.28,841.89]);
    let y2=W.__unifiedLetterHead(page2,fonts,{karte,kontext:kontextPdf,folgeseite:true,seite:2,seiten:2});
    if(typeof y2!=='number')y2=782;
    let fy=y2-6;
    MUSTER_FOLGE.forEach(a=>{fy=absatz(page2,a,fy);fy-=8});
    fuss(page2);
    return new Uint8Array(await pdf.save({useObjectStreams:false}));
  }
  async function vorschauPdf(btn){
    if(btn)btn.disabled=true;
    T('PDF-Vorschau wird erzeugt …');
    const karte=norm(S.bk);karte.gepflegt=!!(S.dirty||gepflegt());   // wie die Seite (seitenKarte)
    try{
      if(typeof W.__briefkopfVorschauSetzen==='function')W.__briefkopfVorschauSetzen(karte,{rueckfall:Object.assign({},muster())});
      const bytes=await musterbriefPdf(karte);
      const blob=new Blob([bytes],{type:'application/pdf'});
      const url=URL.createObjectURL(blob);
      const w=W.open(url,'_blank','noopener');
      if(!w){
        const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';
        document.body.appendChild(a);a.click();a.remove();
        T('Vorschau ist fertig. Falls kein Tab erscheint, bitte Pop-ups für diese Datei erlauben.');
      }else T('Musterbrief geöffnet: Erst- und Folgeseite mit dem aktuellen Briefkopf.');
      setTimeout(()=>{try{URL.revokeObjectURL(url)}catch(_e){}},300000);
    }catch(e){try{console.error(e)}catch(_e){}T('Vorschau fehlgeschlagen: '+((e&&e.message)||e))}
    finally{if(typeof W.__briefkopfVorschauSetzen==='function')W.__briefkopfVorschauSetzen(null);if(btn)btn.disabled=false}
  }

  /* ── Auf- und Abbau ── */
  function beobachten(){
    const stage=root.querySelector('.bk-stage'),inhalt=root.closest('.set-inhalt');
    if(typeof ResizeObserver!=='undefined'){
      if(stage){const ro=new ResizeObserver(()=>fitSheet());ro.observe(stage);beobachter.push(ro);}
      if(inhalt){const ro2=new ResizeObserver(()=>hoehe());ro2.observe(inhalt);beobachter.push(ro2);}
    }
    lauscherResize=()=>{hoehe();fitSheet()};
    W.addEventListener('resize',lauscherResize);
  }
  function abbauen(){
    beobachter.forEach(ro=>{try{ro.disconnect()}catch(_e){}});beobachter=[];
    if(lauscherReady){try{W.removeEventListener('briefkopfReady',lauscherReady)}catch(_e){}lauscherReady=null;}
    if(lauscherProfil){try{W.removeEventListener('officeProfileReady',lauscherProfil)}catch(_e){}lauscherProfil=null;}
    if(lauscherResize){try{W.removeEventListener('resize',lauscherResize)}catch(_e){}lauscherResize=null;}
    root=null;wirt=null;
  }
  function mount(host,opt){
    opt=opt||{};
    abbauen();
    if(!host)return;
    wirt=host;
    S={bk:null,preset:'klassisch',seite:'erst',art:'brief',din:true,sel:'kopfLinks',dirty:false,readOnly:!!opt.readOnly,chipsAlle:false,fokus:null,fremd:false,speichert:false,eigen:null};
    ladeZustand();
    host.innerHTML=(S.readOnly?RO_KARTE:'')
      +'<div class="bk-editor'+(S.readOnly?' bk-ro':'')+'"><div class="bk-tools">'+toolsHTML()+'</div>'
      +'<div class="bk-app"><aside class="bk-rail" aria-label="Bausteine"></aside><div class="bk-stage"></div><aside class="bk-props" aria-label="Eigenschaften"></aside></div></div>';
    root=host.querySelector('.bk-editor');
    root.addEventListener('click',beiKlick);
    root.addEventListener('input',beiInput);
    root.addEventListener('change',beiChange);
    root.addEventListener('focusin',beiFocus);
    root.addEventListener('keyup',beiKeyup);
    root.addEventListener('mouseup',beiKeyup);   /* Klick ins Feld setzt die Einfügestelle der Bausteine (Behebung 06.09.) */
    root.addEventListener('select',beiKeyup);
    root.addEventListener('keydown',beiKeydown);
    render();hoehe();beobachten();
    lauscherReady=beiReady;W.addEventListener('briefkopfReady',lauscherReady);
    lauscherProfil=beiProfil;W.addEventListener('officeProfileReady',lauscherProfil);
    /* Online den Stand frisch holen (Realtime-Wahrheit): das Ereignis briefkopfReady zeichnet neu. */
    try{if(W.__appMode==='online'&&typeof W.__briefkopfLaden==='function')W.__briefkopfLaden().catch(()=>{})}catch(_e){}
  }
  W.__briefkopfEditor={render:mount,zustand:()=>S,musterbriefPdf,ZONEN:ZONEN.map(z=>Object.assign({},z))};
})();
/* ═══ BRIEFKOPF-EDITOR: ENDE ═══ */
/* einstellungen-online-v1-ende */
})();
