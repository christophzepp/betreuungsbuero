
/* ===== E-Mail-Baustein (Client) - Nutzerwunsch 2026-07-18 =====================================
   Vollwertiges Postfach im #modal: mehrere Konten (IMAP + Microsoft Graph), Gesamt-Posteingang,
   Ordnerbaum (anlegen, alphabetisch/manuell per Drag&Drop), Nachrichtenliste mit Suche, sicherer
   Lesebereich (sandbox-iframe, externe Bilder blockiert), Antworten/Weiterleiten/Verschieben/
   Archiv/Loeschen/Stern, schwebendes Verfassen-Fenster mit Adressverzeichnis-Chips, Signatur,
   Anhaengen, Entwuerfen/Postausgang (serverseitig je Nutzer) und der Option, den Versand direkt
   in die Falldokumentation eines Falls zu schreiben. Nur Online-Modus (Server = /api/mailbox). */
(function(){
'use strict';
const MX={
  open:false,accounts:[],folders:{},drafts:[],contacts:null,signature:null,cases:null,
  cur:{scope:'unified',accountId:null,folder:'INBOX'},
  list:{messages:[],total:0,loading:false,q:'',searchScope:'folder',limit:40,filter:'',sort:'date',threads:(function(){try{return localStorage.getItem('mailx-threads')==='1'}catch(_e){return false}})(),advOpen:false,adv:{acc:'',prio:'',label:0,from:'',word:'',caseId:''}},
  sel:null,msg:null,msgLoading:false,compose:null,pick:null,newFolderFor:null,renameFor:null,timer:null,prefs:null,templates:null,pendingSend:null,selection:new Set(),dragMail:null,labelsDef:null,expandedThreads:new Set(),minimized:[],popouts:[],caseFiled:{},railCollapsedAcc:new Set(),railCollapsedFolder:new Set()
};
const ACC_COLORS=['#2f6e9f','#7a4f9f','#2f8f6e','#b06a2c','#8f3f5f','#4f7a9f','#6e8f2f','#9f4f4f'];
const esc=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const eat=v=>esc(v).replace(/"/g,'&quot;');
const toast=m=>{try{window.toast?window.toast(m):console.log(m)}catch(_e){console.log(m)}};
function el(id){return document.getElementById(id)}
function accColor(id){const a=accById(id);if(a&&a.color)return a.color;const i=Math.max(0,MX.accounts.findIndex(x=>x.id===id));return ACC_COLORS[i%ACC_COLORS.length]}
function accById(id){return MX.accounts.find(a=>a.id===id)||null}
// Auf-/Zuklapp-Status des Ordnerbaums pro Nutzer+Konto serverseitig merken (an folderPrefs
// angehängt, das bereits per PUT /api/mailbox/accounts/:id/folder-prefs gespeichert wird).
function mxFolderPrefsSave(accId){
  var acc=accById(accId);if(!acc)return;
  acc.folderPrefs=acc.folderPrefs||{};
  var pre=accId+'|',cols=[];
  MX.railCollapsedFolder.forEach(function(k){if(k.indexOf(pre)===0)cols.push(k.slice(pre.length));});
  acc.folderPrefs.collapsed=cols;
  acc.folderPrefs.accCollapsed=MX.railCollapsedAcc.has(accId);
  try{jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folder-prefs',acc.folderPrefs,'PUT').catch(function(){});}catch(_e){}
  // Zusätzlich lokal (pro Browser) sichern – hält den Auf/Zuklapp-Zustand auch OHNE Server-Neustart
  // sitzungsübergreifend, da localStorage bei jedem Umschalten aktualisiert wird.
  try{localStorage.setItem('mxFolderCollapseV1',JSON.stringify({folders:Array.from(MX.railCollapsedFolder),accs:Array.from(MX.railCollapsedAcc)}));}catch(_e){}
}
function mxFolderPrefsApply(){
  var ls=null; try{ls=JSON.parse(localStorage.getItem('mxFolderCollapseV1')||'null');}catch(_e){ls=null;}
  var lsFolders=(ls&&Array.isArray(ls.folders))?ls.folders:null;   // null = noch nie lokal gespeichert
  var lsAccs=(ls&&Array.isArray(ls.accs))?ls.accs:[];
  (MX.accounts||[]).forEach(function(acc){
    if(!acc)return;var pre=acc.id+'|';
    Array.from(MX.railCollapsedFolder).forEach(function(k){if(k.indexOf(pre)===0)MX.railCollapsedFolder.delete(k);});
    MX.railCollapsedAcc.delete(acc.id);
    if(lsFolders){ // localStorage ist im Browser stets aktuell → maßgeblich (auch ohne Server-Neustart)
      lsFolders.forEach(function(k){if(k&&k.indexOf(pre)===0)MX.railCollapsedFolder.add(k);});
      if(lsAccs.indexOf(acc.id)>=0)MX.railCollapsedAcc.add(acc.id);
    } else { // Erststart in diesem Browser: Server-Vorgabe übernehmen
      var fp=acc.folderPrefs||{};
      if(Array.isArray(fp.collapsed))fp.collapsed.forEach(function(p){if(p)MX.railCollapsedFolder.add(acc.id+'|'+p);});
      if(fp.accCollapsed)MX.railCollapsedAcc.add(acc.id);
    }
  });
}

/* ---- Icons (Feather-Stil, stroke currentColor) ---- */
const ICONS={
  /* Aktenkoffer wie in der Seitenleiste bei „Büroorganisation" - steht in dieser Anwendung
     durchgehend für das Büro. Bewusst NICHT das Papierflieger-Symbol ('send'): das meint
     Senden allgemein und stünde direkt neben dem Stern für das Standard-Ausgangskonto -
     zwei Sende-Symbole nebeneinander wären nicht auseinanderzuhalten. */
  buero:'<rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  mail:'<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
  pen:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  refresh:'<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  search:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  reply:'<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  replyAll:'<polyline points="7 17 2 12 7 7"/><polyline points="12 17 7 12 12 7"/><path d="M22 18v-2a4 4 0 0 0-4-4H7"/>',
  forward:'<polyline points="15 17 20 12 15 7"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>',
  archive:'<polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>',
  trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  folder:'<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  folderPlus:'<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/>',
  inbox:'<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  send:'<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  sent:'<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>',
  clip:'<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  x:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  plus:'<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  chevD:'<polyline points="6 9 12 15 18 9"/>',
  chevR:'<polyline points="9 18 15 12 9 6"/>',
  dl:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  mailOpen:'<path d="M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0l8 6z"/><polyline points="22 10 12 16 2 10"/>',
  mailUnread:'<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/><circle cx="19" cy="5" r="3" fill="currentColor" stroke="none"/>',
  move:'<polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/>',
  alpha:'<polyline points="4 17 7 8 10 17"/><line x1="5" y1="14" x2="9" y2="14"/><path d="M14 8h6l-6 9h6"/>',
  save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  sig:'<path d="M3 17c3-6 5-9 6.5-9S12 13 13 15s2.5 2 4 0 3-6 4-8"/><line x1="3" y1="21" x2="21" y2="21"/>',
  bold:'<path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/>',
  italic:'<line x1="19" y1="4" x2="10" y2="4"/><line x1="14" y1="20" x2="5" y2="20"/><line x1="15" y1="4" x2="9" y2="20"/>',
  ul:'<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  img:'<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  underline:'<path d="M6 3v7a6 6 0 0 0 12 0V3"/><line x1="4" y1="21" x2="20" y2="21"/>',
  strike:'<path d="M16 4H9a3 3 0 0 0-2.83 4"/><path d="M14 12a4 4 0 0 1 0 8H6"/><line x1="4" y1="12" x2="20" y2="12"/>',
  ol:'<line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>',
  outdent:'<polyline points="7 8 3 12 7 16"/><line x1="21" y1="12" x2="11" y2="12"/><line x1="21" y1="6" x2="11" y2="6"/><line x1="21" y1="18" x2="11" y2="18"/>',
  indent:'<polyline points="3 8 7 12 3 16"/><line x1="21" y1="12" x2="11" y2="12"/><line x1="21" y1="6" x2="11" y2="6"/><line x1="21" y1="18" x2="11" y2="18"/>',
  alignL:'<line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/>',
  alignC:'<line x1="18" y1="10" x2="6" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="18" y1="18" x2="6" y2="18"/>',
  alignR:'<line x1="21" y1="10" x2="7" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="21" y1="18" x2="7" y2="18"/>',
  link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  eraser:'<path d="M20 20H7L3 16c-.8-.8-.8-2 0-2.8L13.2 3c.8-.8 2-.8 2.8 0l5 5c.8.8.8 2 0 2.8L12 20"/><line x1="6" y1="11" x2="13" y2="18"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  ban:'<circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/>',
  tag:'<path d="M20.59 13.41L11 3H4v7l9.59 10.41a2 2 0 0 0 2.82 0l4.18-4.18a2 2 0 0 0 0-2.82z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  more:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  printer:'<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  task:'<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  calPlus:'<rect x="3" y="4" width="18" height="17" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="12" y1="13" x2="12" y2="18"/><line x1="9.5" y1="15.5" x2="14.5" y2="15.5"/>',
  ai:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  prioHigh:'<line x1="12" y1="4" x2="12" y2="14"/><circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none"/>',
  prioLow:'<polyline points="6 10 12 16 18 10"/><line x1="12" y1="4" x2="12" y2="15"/>',
  filter:'<polygon points="22 3 2 3 10 12.5 10 19 14 21 14 12.5 22 3"/>',
  table:'<rect x="3" y="4" width="18" height="16" rx="1.5"/><line x1="3" y1="9.5" x2="21" y2="9.5"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="4" x2="15" y2="20"/>',
  minimize:'<line x1="6" y1="18" x2="18" y2="18"/>',
  popout:'<path d="M15 3h6v6"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6"/>',
  eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'
};
/* Format-Knopf fuer die Verfassen-Leiste: onmousedown+preventDefault laesst Fokus und
   Textauswahl im Editor (gleiches Muster wie die free-rich-toolbar des Dokumenteneditors). */
function tbtn(cmd,title,icon){return '<button type="button" class="mx-ib" title="'+title+'" onmousedown="event.preventDefault();window.__mxC.fmt(\''+cmd+'\')">'+ic(icon)+'</button>'}
function ic(n,fill){return '<svg viewBox="0 0 24 24" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICONS[n]||'')+'</svg>'}
function mxFontOptionsHTML(){return (window.__richFontOptionsHTML?window.__richFontOptionsHTML():'<option value="">Schrift</option><option value="Arial">Arial</option><option value="Helvetica">Helvetica</option><option value="Times New Roman">Times New Roman</option><option value="Georgia">Georgia</option><option value="Verdana">Verdana</option><option value="Tahoma">Tahoma</option><option value="Courier New">Courier New</option>')}
function mxFontSelectHTML(cls,onMouse,onChange){return '<select class="'+cls+'" title="Schriftart" onmousedown="'+onMouse+'" onchange="'+onChange+'">'+mxFontOptionsHTML()+'</select>'}

/* ---- Server-Zugriff ---- */
/* ---- Demo-Postfach (Nutzerwunsch: GUI ohne echtes Konto testen). Rein clientseitig: ist MX.demo
   aktiv, beantwortet mxDemoApi ALLE /api/mailbox/-Aufrufe aus einer In-Memory-Ablage. Kein Server,
   kein echter Versand; verschwindet beim Neuladen. ---- */
function mxDemoStore(){
  if(MX._demo)return MX._demo;
  /* Komplett neu am 30.08.2026 (Nutzerauftrag Demo-Modus): Das Übungspostfach gehört jetzt zum
     Betreuungsbüro Mustermensch und erzählt die Geschichten der FÜNF Demofälle (Auerbach, Kilic,
     Rothenberg, Nowak, Weidmann) statt der früheren Karteileichen Mustermann/Beispiel. Alle
     Daten sind RELATIV: iso(h) liegt h Stunden zurück, inTagen(n) nennt ein Datum n Tage in der
     ZUKUNFT - genannte Fristen sind damit nie verstrichen, egal wann die Demo läuft. */
  var now=Date.now();
  var iso=function(h){return new Date(now-Math.round(h*3600000)).toISOString();};
  var inTagen=function(n){var d=new Date(now+n*86400000);return ('0'+d.getDate()).slice(-2)+'.'+('0'+(d.getMonth()+1)).slice(-2)+'.'+d.getFullYear();};
  var BUERO='Betreuungsbüro Mustermensch';
  var MAIL='post@betreuungsbuero-mustermensch.de';
  var acc={id:'demo-acc',label:'Postfach '+BUERO,email:MAIL,kind:'imap',imapHost:'imap.betreuungsbuero-mustermensch.de',imapUser:MAIL,visibility:'private',__demo:true};
  var folders=[
    {path:'INBOX',specialUse:'\\Inbox',name:'Posteingang'},
    {path:'Sent',specialUse:'\\Sent',name:'Gesendet'},
    {path:'Drafts',specialUse:'\\Drafts',name:'Entwürfe'},
    {path:'Archiv',specialUse:'\\Archive',name:'Archiv'},
    {path:'Spam',specialUse:'\\Junk',name:'Spam'},
    {path:'Papierkorb',specialUse:'\\Trash',name:'Papierkorb'},
    {path:'Gerichte',name:'Gerichte'},
    {path:'Behörden & Ämter',name:'Behörden & Ämter'},
    {path:'Banken',name:'Banken'},
    {path:'Ärzte & Pflege',name:'Ärzte & Pflege'},
    {path:'Rechnungen & Belege',name:'Rechnungen & Belege'},
    {path:'Betreute Personen',name:'Betreute Personen',delimiter:'/'},
    {path:'Betreute Personen/Auerbach, Margarete',name:'Auerbach, Margarete',delimiter:'/'},
    {path:'Betreute Personen/Kilic, Emre',name:'Kilic, Emre',delimiter:'/'},
    {path:'Betreute Personen/Nowak, Halina',name:'Nowak, Halina',delimiter:'/'},
    {path:'Betreute Personen/Rothenberg, Dieter',name:'Rothenberg, Dieter',delimiter:'/'},
    {path:'Betreute Personen/Weidmann, Jonas',name:'Weidmann, Jonas',delimiter:'/'}
  ];
  var uid=0;
  function fr(n,a){return {name:n,address:a};}
  function M(o){return Object.assign({uid:'demo-'+(++uid),to:[{name:BUERO,address:MAIL}],cc:[],seen:true,flagged:false,hasAttachments:false,priority:'normal',__folder:'INBOX'},o);}
  var msgs=[
    /* --- Fall Auerbach (Demenz, PG 4, stationär, Az. 7 XVII 214/19) --- */
    M({from:fr('Amtsgericht Musterstadt','poststelle@ag-musterstadt.example.de'),subject:'Erinnerung Jahresbericht – Az. 7 XVII 214/19 (Auerbach)',date:iso(3),seen:false,flagged:true,priority:'high',hasAttachments:true,attachments:[{filename:'Verfuegung_Jahresbericht_Auerbach.pdf',size:88210}],preview:'in der Betreuungssache Auerbach wird an den Jahresbericht erinnert – Frist: '+inTagen(21)+' …',html:'<p>Sehr geehrte Damen und Herren,</p><p>in der Betreuungssache <b>Auerbach, Margarete</b> (Az. 7 XVII 214/19) erinnern wir an die Vorlage des <b>Jahresberichts</b> nebst Rechnungslegung. Die Unterlagen sind bis zum <b>'+inTagen(21)+'</b> bei Gericht einzureichen.</p><p>Mit freundlichen Grüßen<br>Amtsgericht Musterstadt<br>– Betreuungsgericht –</p>'}),
    M({__folder:'Betreute Personen/Auerbach, Margarete',from:fr('Seniorenresidenz Rheinblick','verwaltung@residenz-rheinblick.example.de'),subject:'Heimentgelt-Anpassung ab dem kommenden Quartal – Frau Auerbach',date:iso(26),seen:false,hasAttachments:true,attachments:[{filename:'Entgeltanpassung_Auerbach.pdf',size:102400}],preview:'die Pflegesätze werden zum Quartalsbeginn angepasst …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>zum kommenden Quartal passen wir das <b>Heimentgelt</b> für Frau Auerbach an (Steigerung 3,1 %). Die neue Entgeltvereinbarung liegt bei; Widerspruch ist bis zum <b>'+inTagen(28)+'</b> möglich.</p><p>Freundliche Grüße<br>Seniorenresidenz Rheinblick – Verwaltung</p>'}),
    M({__folder:'Banken',from:fr('Musterbank eG','service@musterbank.example.de'),subject:'Kontoauszug – Betreuungskonto Auerbach',date:iso(50),seen:true,hasAttachments:true,attachments:[{filename:'Kontoauszug_Auerbach.pdf',size:184320}],preview:'der aktuelle Kontoauszug zum Betreuungskonto liegt bereit …',html:'<p>Guten Tag,</p><p>der aktuelle <b>Kontoauszug</b> zum Betreuungskonto von Frau Auerbach steht bereit. Bitte für die Rechnungslegung berücksichtigen.</p><p>Ihre Musterbank eG</p>'}),
    /* --- Fall Kilic (Schizophrenie, Bürgergeld, Az. 4 XVII 88/22) --- */
    M({from:fr('Jobcenter Musterstadt','poststelle@jobcenter-musterstadt.example.de'),subject:'Mitwirkung: Weiterbewilligung Bürgergeld – Herr Kilic',date:iso(8),seen:false,flagged:true,priority:'high',hasAttachments:true,attachments:[{filename:'Mitwirkungsschreiben_Kilic.pdf',size:96010}],preview:'zur Weiterbewilligung fehlen Unterlagen – Eingang bis '+inTagen(14)+' …',html:'<p>Sehr geehrte Damen und Herren,</p><p>für die <b>Weiterbewilligung des Bürgergelds</b> von Herrn Kilic fehlen die aktuellen Kontoauszüge der letzten drei Monate. Bitte reichen Sie diese bis zum <b>'+inTagen(14)+'</b> ein.</p><p>Mit freundlichen Grüßen<br>Jobcenter Musterstadt</p>'}),
    M({__folder:'Betreute Personen/Kilic, Emre',from:fr('Gemeinschaftspraxis Dr. Steinbach','praxis@steinbach.example.de'),subject:'Terminbestätigung Depotmedikation – Herr Kilic',date:iso(14),seen:false,preview:'wir bestätigen den Termin zur Depotgabe am '+inTagen(9)+' um 10:30 Uhr …',html:'<p>Sehr geehrtes Betreuungsbüro,</p><p>wir bestätigen den Termin zur <b>Depotmedikation</b> von Herrn Kilic am <b>'+inTagen(9)+' um 10:30 Uhr</b>. Bitte an die Gesundheitskarte denken.</p><p>Mit freundlichen Grüßen<br>Gemeinschaftspraxis Dr. Steinbach</p>'}),
    /* --- Fall Rothenberg (Korsakow, besondere Wohnform, Az. 12 XVII 305/21) --- */
    M({__folder:'Behörden & Ämter',from:fr('Sozialamt Landkreis Muster','eingliederungshilfe@landkreis-muster.example.de'),subject:'Gesamtplanverfahren – Einladung zur Gesamtplankonferenz (Herr Rothenberg)',date:iso(30),seen:false,hasAttachments:true,attachments:[{filename:'Einladung_Gesamtplankonferenz.pdf',size:77300}],preview:'zur Fortschreibung des Gesamtplans laden wir für den '+inTagen(18)+' ein …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>zur Fortschreibung des <b>Gesamtplans</b> für Herrn Rothenberg laden wir zur Konferenz am <b>'+inTagen(18)+' um 14:00 Uhr</b> in unsere Dienststelle ein. Um Bestätigung wird gebeten.</p><p>Mit freundlichen Grüßen<br>Sozialamt – Eingliederungshilfe</p>'}),
    M({__folder:'Betreute Personen/Rothenberg, Dieter',from:fr('Wohnverbund Am Lindenhof','leitung@lindenhof.example.de'),subject:'Rückmeldung aus der Wohngruppe – Herr Rothenberg',date:iso(70),seen:true,preview:'Herr Rothenberg hat sich gut eingelebt; das Punktesystem im Alltagstraining greift …',html:'<p>Hallo Herr Mustermensch,</p><p>eine kurze Rückmeldung: Herr Rothenberg nimmt seit vier Wochen zuverlässig am <b>Alltagstraining</b> teil. Beim nächsten Hausbesuch zeigen wir Ihnen gern den aktuellen Förderplan.</p><p>Viele Grüße<br>Wohnverbund Am Lindenhof</p>'}),
    /* --- Fall Nowak (MS, PG 3, voll entscheidungsfähig, Az. 2 XVII 431/23) --- */
    M({from:fr('Halina Nowak','halina.nowak@example.de'),subject:'Frage zur Nebenkostenabrechnung',date:iso(5),seen:false,preview:'können wir die Abrechnung zusammen durchgehen? Mir kommt die Nachzahlung hoch vor …',html:'<p>Guten Tag Herr Mustermensch,</p><p>die <b>Nebenkostenabrechnung</b> ist gekommen und die Nachzahlung kommt mir hoch vor. Können wir sie beim nächsten Termin zusammen durchgehen? Ich lege die Unterlagen bereit.</p><p>Herzliche Grüße<br>Halina Nowak</p>'}),
    M({__folder:'Ärzte & Pflege',from:fr('Pflegedienst Sonnenschein GmbH','leitung@pflegedienst-sonnenschein.example.de'),subject:'Monatlicher Pflegebericht – Frau Nowak',date:iso(40),seen:true,hasAttachments:true,attachments:[{filename:'Pflegebericht_Nowak.pdf',size:64500}],preview:'der aktuelle Pflegebericht liegt bei; Hilfebedarf unverändert (Pflegegrad 3) …',html:'<p>Sehr geehrte Betreuung,</p><p>im Anhang der aktuelle <b>Pflegebericht</b> für Frau Nowak. Der Hilfebedarf ist unverändert (Pflegegrad 3); die Versorgung läuft stabil.</p><p>Herzliche Grüße<br>Pflegedienst Sonnenschein</p>'}),
    /* --- Fall Weidmann (Autismus, WfbM, Az. 9 XVII 62/23) --- */
    M({__folder:'Betreute Personen/Weidmann, Jonas',from:fr('WfbM Musterwerkstätten','begleitung@musterwerkstaetten.example.de'),subject:'Entwicklungsgespräch Jonas Weidmann – Terminvorschlag',date:iso(22),seen:false,preview:'wir schlagen den '+inTagen(12)+' um 9:00 Uhr für das jährliche Entwicklungsgespräch vor …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>für das jährliche <b>Entwicklungsgespräch</b> mit Jonas schlagen wir den <b>'+inTagen(12)+' um 9:00 Uhr</b> vor. Jonas möchte gern dabei erzählen, dass er jetzt in der Holzgruppe arbeitet.</p><p>Freundliche Grüße<br>Begleitender Dienst</p>'}),
    M({from:fr('Familienkasse Muster','poststelle@familienkasse-muster.example.de'),subject:'Kindergeld: Nachweis Werkstattbeschäftigung – Jonas Weidmann',date:iso(60),seen:true,hasAttachments:true,attachments:[{filename:'Anforderung_Nachweis.pdf',size:58200}],preview:'bitte reichen Sie den aktuellen Nachweis der Werkstattbeschäftigung bis '+inTagen(30)+' ein …',html:'<p>Sehr geehrte Damen und Herren,</p><p>für die Weitergewährung des <b>Kindergelds</b> bitten wir um den aktuellen Nachweis der Werkstattbeschäftigung von Jonas Weidmann bis zum <b>'+inTagen(30)+'</b>.</p><p>Mit freundlichen Grüßen<br>Familienkasse</p>'}),
    /* --- Büroweites --- */
    M({__folder:'Rechnungen & Belege',from:fr('Sanitätshaus Klein','rechnung@sani-klein.example.de'),subject:'Rechnung – Rollator (Eigenanteil), Frau Auerbach',date:iso(90),seen:true,hasAttachments:true,attachments:[{filename:'Rechnung_Rollator.pdf',size:74110}],preview:'Rechnung über den gesetzlichen Eigenanteil von 68,90 € …',html:'<p>Sehr geehrte Damen und Herren,</p><p>für die Lieferung eines <b>Rollators</b> an Frau Auerbach berechnen wir den gesetzlichen Eigenanteil von <b>68,90 €</b>.</p><p>Sanitätshaus Klein</p>'}),
    M({__folder:'Spam',from:fr('Gewinn-Zentrale','info@grosser-gewinn.example-spam.biz'),subject:'HERZLICHEN GLÜCKWUNSCH – Sie haben 950.000 € gewonnen!!!',date:iso(9),seen:false,preview:'Klicken Sie hier, um Ihren Gewinn abzurufen …',html:'<p>Sehr geehrter Gewinner!!!</p><p>Ihre E-Mail-Adresse wurde ausgelost. Um Ihre <b>950.000 €</b> zu erhalten, senden Sie uns bitte umgehend Ihre Bankdaten.</p><p><i>(Übungsbeispiel: So sieht ein typischer Betrugsversuch aus - niemals antworten.)</i></p>'}),
    M({__folder:'Sent',from:fr(BUERO,MAIL),to:[{name:'Amtsgericht Musterstadt',address:'poststelle@ag-musterstadt.example.de'}],subject:'AW: Erinnerung Jahresbericht – Az. 7 XVII 214/19 (Auerbach)',date:iso(1),seen:true,preview:'der Jahresbericht folgt fristgerecht …',html:'<p>Sehr geehrte Damen und Herren,</p><p>vielen Dank für die Erinnerung. Der <b>Jahresbericht</b> nebst Rechnungslegung für Frau Auerbach wird fristgerecht bis zum <b>'+inTagen(21)+'</b> eingereicht.</p><p>Mit freundlichen Grüßen<br>'+BUERO+'</p>'}),
    M({__folder:'Gerichte',from:fr('Amtsgericht Musterstadt','poststelle@ag-musterstadt.example.de'),subject:'Beschluss: Verlängerung der Betreuung – Herr Rothenberg',date:iso(160),seen:true,hasAttachments:true,attachments:[{filename:'Beschluss_Verlaengerung.pdf',size:112000}],preview:'die Betreuung wird verlängert; der Beschluss liegt bei …',html:'<p>Sehr geehrte Damen und Herren,</p><p>anbei der <b>Beschluss über die Verlängerung der Betreuung</b> für Herrn Rothenberg. Aufgabenkreise unverändert.</p><p>Amtsgericht Musterstadt<br>– Betreuungsgericht –</p>'}),
    /* --- Nachschub 30.08. (Nutzerkorrektur: mehr Alltag) - je Fall und je Ordner gefüllt.
       Absender greifen die Personen des Demo-Adressbuchs auf (Beispielmann, Musterfall,
       Probehaus, Testreich, Aktenklar), Fristen weiter NUR über inTagen(). --- */
    M({from:fr('AOK Muster – Pflegekasse','h.aktenklar@aok-muster.example.de'),subject:'Höherstufungsantrag: Begutachtungstermin – Frau Auerbach',date:iso(12),seen:false,hasAttachments:true,attachments:[{filename:'Terminmitteilung_Begutachtung.pdf',size:61200}],preview:'der Medizinische Dienst begutachtet am '+inTagen(6)+' um 10:00 Uhr in der Einrichtung …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>zum Antrag auf Höherstufung des Pflegegrads von Frau Auerbach findet die <b>Begutachtung durch den Medizinischen Dienst</b> am <b>'+inTagen(6)+' um 10:00 Uhr</b> in der Seniorenresidenz Rheinblick statt. Ihre Teilnahme ist erwünscht.</p><p>Mit freundlichen Grüßen<br>Helene Aktenklar<br>AOK Muster – Pflegeleistungen</p>'}),
    M({from:fr('Amtsgericht Musterstadt','p.beispielmann@ag-musterstadt.example.de'),subject:'Anhörungstermin im Verlängerungsverfahren – Az. 4 XVII 88/22 (Kilic)',date:iso(28),seen:false,flagged:true,priority:'high',hasAttachments:true,attachments:[{filename:'Ladung_Anhoerung_Kilic.pdf',size:83400}],preview:'Anhörung am '+inTagen(25)+' um 11:15 Uhr, Zimmer 114 …',html:'<p>Sehr geehrte Damen und Herren,</p><p>im Verfahren über die <b>Verlängerung der Betreuung</b> für Herrn Kilic findet die richterliche Anhörung am <b>'+inTagen(25)+' um 11:15 Uhr</b> (Zimmer 114) statt. Um Begleitung des Betroffenen wird gebeten.</p><p>Mit freundlichen Grüßen<br>Petra Beispielmann, Rechtspflegerin</p>'}),
    M({from:fr('Stadtwerke Musterstadt','kundenservice@stadtwerke-musterstadt.example.de'),subject:'Zahlungserinnerung Abschlag Strom – Herr Kilic',date:iso(20),seen:false,preview:'der Abschlag über 89,00 € ist noch offen – Ausgleich bis '+inTagen(10)+' …',html:'<p>Sehr geehrte Damen und Herren,</p><p>für die Verbrauchsstelle von Herrn Kilic ist der Monatsabschlag über <b>89,00 €</b> noch offen. Wir bitten um Ausgleich bis zum <b>'+inTagen(10)+'</b>, um Mahnkosten zu vermeiden.</p><p>Ihre Stadtwerke Musterstadt</p>'}),
    M({from:fr('Wohnbau Musterstadt eG','verwaltung@wohnbau-musterstadt.example.de'),subject:'AW: Nebenkostenabrechnung – Belegeinsicht möglich (Wohnung Nowak)',date:iso(46),seen:true,preview:'gern können Sie die Belege einsehen – Terminvorschlag: '+inTagen(16)+' …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>zur Nebenkostenabrechnung der Wohnung von Frau Nowak bieten wir eine <b>Belegeinsicht</b> an, zum Beispiel am <b>'+inTagen(16)+' ab 9:00 Uhr</b> in unserer Geschäftsstelle.</p><p>Freundliche Grüße<br>Wohnbau Musterstadt eG</p>'}),
    M({from:fr('Betreuungsbehörde Landkreis Muster','k.musterfall@landkreis-muster.example.de'),subject:'Einladung: Arbeitskreis örtliche Betreuerinnen und Betreuer',date:iso(34),seen:true,preview:'der nächste Arbeitskreis findet am '+inTagen(20)+' um 16:00 Uhr im Kreishaus statt …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>der halbjährliche <b>Arbeitskreis</b> der örtlichen Betreuerinnen, Betreuer und Vereine findet am <b>'+inTagen(20)+' um 16:00 Uhr</b> im Kreishaus statt. Themenvorschläge nehmen wir gern entgegen.</p><p>Mit freundlichen Grüßen<br>Karl Musterfall<br>Fachdienst Betreuungen</p>'}),
    M({__folder:'Betreute Personen/Auerbach, Margarete',from:fr('Seniorenresidenz Rheinblick','pflegedienstleitung@residenz-rheinblick.example.de'),subject:'Pflegevisite und Angehörigennachmittag – Frau Auerbach',date:iso(120),seen:true,preview:'die nächste Pflegevisite ist für den '+inTagen(11)+' um 14:30 Uhr geplant …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>die nächste <b>Pflegevisite</b> bei Frau Auerbach ist für den <b>'+inTagen(11)+' um 14:30 Uhr</b> geplant; im Anschluss findet der Angehörigennachmittag im Wintergarten statt. Frau Auerbach freut sich erfahrungsgemäß sehr über Besuch.</p><p>Herzliche Grüße<br>Pflegedienstleitung</p>'}),
    M({__folder:'Betreute Personen/Auerbach, Margarete',from:fr('AOK Muster – Pflegekasse','h.aktenklar@aok-muster.example.de'),subject:'Bewilligung Entlastungsbetrag § 45b SGB XI – Frau Auerbach',date:iso(200),seen:true,hasAttachments:true,attachments:[{filename:'Bescheid_Entlastungsbetrag.pdf',size:70110}],preview:'der Entlastungsbetrag wird antragsgemäß gewährt …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>der <b>Entlastungsbetrag nach § 45b SGB XI</b> für Frau Auerbach wird antragsgemäß gewährt; der Bescheid liegt bei.</p><p>Mit freundlichen Grüßen<br>AOK Muster – Pflegeleistungen</p>'}),
    M({__folder:'Betreute Personen/Kilic, Emre',from:fr('Sozialpsychiatrischer Dienst Musterstadt','spdi@musterstadt.example.de'),subject:'Soziotherapie bewilligt – Startgespräch Herr Kilic',date:iso(90),seen:true,preview:'die ambulante Soziotherapie kann starten – Vorschlag: '+inTagen(8)+' um 13:00 Uhr …',html:'<p>Sehr geehrtes Betreuungsbüro,</p><p>die <b>ambulante Soziotherapie</b> für Herrn Kilic wurde bewilligt. Für das Startgespräch schlagen wir den <b>'+inTagen(8)+' um 13:00 Uhr</b> vor – gern bei ihm zu Hause.</p><p>Freundliche Grüße<br>Sozialpsychiatrischer Dienst</p>'}),
    M({__folder:'Betreute Personen/Kilic, Emre',from:fr('Stadtwerke Musterstadt','kundenservice@stadtwerke-musterstadt.example.de'),subject:'Ratenzahlung vereinbart – Verbrauchsstelle Kilic',date:iso(140),seen:true,preview:'die Ratenzahlung über sechs Monate ist eingerichtet; erste Rate zum '+inTagen(15)+' …',html:'<p>Sehr geehrte Damen und Herren,</p><p>wie besprochen haben wir für den Zahlungsrückstand von Herrn Kilic eine <b>Ratenzahlung über sechs Monate</b> eingerichtet. Die erste Rate wird zum <b>'+inTagen(15)+'</b> fällig.</p><p>Ihre Stadtwerke Musterstadt</p>'}),
    M({__folder:'Betreute Personen/Nowak, Halina',from:fr('Physiotherapie Vital','termine@physio-vital.example.de'),subject:'Neue Termine Krankengymnastik – Frau Nowak',date:iso(18),seen:false,preview:'ab kommender Woche gilt der neue Terminplan (dienstags 11:00 Uhr) …',html:'<p>Guten Tag,</p><p>die <b>Krankengymnastik</b> von Frau Nowak findet ab kommender Woche <b>dienstags um 11:00 Uhr</b> statt; der Fahrdienst ist informiert. Das Folgerezept liegt uns bereits vor.</p><p>Freundliche Grüße<br>Physiotherapie Vital</p>'}),
    M({__folder:'Betreute Personen/Nowak, Halina',from:fr('MS-Ambulanz Klinikum Musterstadt','ms-ambulanz@klinikum-musterstadt.example.de'),subject:'Verlaufskontrolle: Befundbericht – Frau Nowak',date:iso(170),seen:true,hasAttachments:true,attachments:[{filename:'Befundbericht_Nowak.pdf',size:91800}],preview:'der Verlauf ist stabil; nächste Kontrolle in sechs Monaten …',html:'<p>Sehr geehrte Damen und Herren,</p><p>anbei der <b>Befundbericht</b> zur letzten Verlaufskontrolle von Frau Nowak. Der Verlauf ist stabil, die nächste Kontrolle empfehlen wir in sechs Monaten.</p><p>Mit freundlichen Grüßen<br>MS-Ambulanz</p>'}),
    M({__folder:'Betreute Personen/Rothenberg, Dieter',from:fr('Hausarztpraxis am Musterplatz','praxis@probehaus.example.de'),subject:'Laborwerte und Vitamin-B-Substitution – Herr Rothenberg',date:iso(110),seen:true,preview:'die Werte haben sich gebessert; die Substitution wird fortgesetzt …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>die aktuellen <b>Laborwerte</b> von Herrn Rothenberg haben sich weiter gebessert. Die <b>Vitamin-B-Substitution</b> setzen wir für drei Monate fort; ein Rezept geht direkt an den Wohnverbund.</p><p>Mit freundlichen Grüßen<br>Dr. med. Ines Probehaus</p>'}),
    M({__folder:'Betreute Personen/Rothenberg, Dieter',from:fr('Wohnverbund Am Lindenhof','verwaltung@lindenhof.example.de'),subject:'Quartalsabrechnung Barbetrag – Herr Rothenberg',date:iso(180),seen:true,hasAttachments:true,attachments:[{filename:'Barbetrag_Quartal.pdf',size:54600}],preview:'die Abrechnung des Barbetragskontos liegt bei …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>anbei die <b>Quartalsabrechnung des Barbetragskontos</b> von Herrn Rothenberg samt Belegen für Ihre Rechnungslegung.</p><p>Freundliche Grüße<br>Wohnverbund Am Lindenhof – Verwaltung</p>'}),
    M({__folder:'Betreute Personen/Weidmann, Jonas',from:fr('Sabine Weidmann','familie.weidmann@example.de'),subject:'Wochenendbesuch von Jonas – Absprache',date:iso(38),seen:true,preview:'wir würden Jonas am übernächsten Wochenende gern zu uns holen …',html:'<p>Lieber Herr Mustermensch,</p><p>wir würden Jonas am übernächsten Wochenende gern zu uns holen – die Wohngruppe weiß schon Bescheid. Passt das aus Ihrer Sicht mit dem Fahrdienst zusammen?</p><p>Herzliche Grüße<br>Sabine Weidmann (Mutter)</p>'}),
    M({__folder:'Betreute Personen/Weidmann, Jonas',from:fr('WfbM Musterwerkstätten','lohnbuero@musterwerkstaetten.example.de'),subject:'Werkstattlohn: Abrechnung und neue Fahrdienstzeit – Jonas Weidmann',date:iso(210),seen:true,hasAttachments:true,attachments:[{filename:'Lohnabrechnung_Weidmann.pdf',size:48770}],preview:'die aktuelle Abrechnung liegt bei; der Fahrdienst holt neu um 7:40 Uhr ab …',html:'<p>Sehr geehrte Damen und Herren,</p><p>anbei die aktuelle <b>Werkstattlohn-Abrechnung</b> von Jonas Weidmann. Der Fahrdienst holt ab kommender Woche neu um <b>7:40 Uhr</b> ab.</p><p>Freundliche Grüße<br>Lohnbüro Musterwerkstätten</p>'}),
    M({__folder:'Gerichte',from:fr('Amtsgericht Musterstadt','p.beispielmann@ag-musterstadt.example.de'),subject:'Beschluss Vergütungsfestsetzung – Az. 7 XVII 214/19 (Auerbach)',date:iso(320),seen:true,hasAttachments:true,attachments:[{filename:'Beschluss_Verguetung.pdf',size:66900}],preview:'die Vergütung wird antragsgemäß festgesetzt …',html:'<p>Sehr geehrte Damen und Herren,</p><p>die <b>Betreuervergütung</b> für den zurückliegenden Abrechnungszeitraum wird antragsgemäß festgesetzt; der Beschluss liegt bei.</p><p>Petra Beispielmann, Rechtspflegerin</p>'}),
    M({__folder:'Gerichte',from:fr('Amtsgericht Musterstadt','poststelle@ag-musterstadt.example.de'),subject:'Eingangsbestätigung Jahresbericht – Az. 2 XVII 431/23 (Nowak)',date:iso(400),seen:true,preview:'der Jahresbericht ist eingegangen; Beanstandungen bestehen nicht …',html:'<p>Sehr geehrte Damen und Herren,</p><p>der <b>Jahresbericht</b> in der Betreuungssache Nowak ist eingegangen. Beanstandungen bestehen nicht.</p><p>Amtsgericht Musterstadt<br>– Betreuungsgericht –</p>'}),
    M({__folder:'Behörden & Ämter',from:fr('Wohngeldstelle Musterstadt','wohngeld@musterstadt.example.de'),subject:'Wohngeld: Bewilligungsbescheid – Frau Nowak',date:iso(260),seen:true,hasAttachments:true,attachments:[{filename:'Wohngeldbescheid_Nowak.pdf',size:80200}],preview:'Wohngeld wird für weitere zwölf Monate bewilligt …',html:'<p>Sehr geehrte Damen und Herren,</p><p>für Frau Nowak wird <b>Wohngeld</b> für weitere zwölf Monate bewilligt; der Bescheid liegt bei.</p><p>Wohngeldstelle Musterstadt</p>'}),
    M({__folder:'Behörden & Ämter',from:fr('Grundsicherungsamt Landkreis Muster','grundsicherung@landkreis-muster.example.de'),subject:'Jährliche Überprüfung Grundsicherung – Herr Weidmann',date:iso(300),seen:true,preview:'bitte reichen Sie die aktuellen Nachweise bis '+inTagen(35)+' ein …',html:'<p>Sehr geehrte Damen und Herren,</p><p>zur jährlichen Überprüfung der <b>Grundsicherung</b> von Herrn Weidmann bitten wir um die aktuellen Einkommens- und Vermögensnachweise bis zum <b>'+inTagen(35)+'</b>.</p><p>Grundsicherungsamt Landkreis Muster</p>'}),
    M({__folder:'Banken',from:fr('Musterbank eG','s.testreich@musterbank.example.de'),subject:'Neue Bankkarte zum Betreuungskonto – Herr Rothenberg',date:iso(75),seen:true,preview:'die neue Karte liegt in der Filiale zur Abholung bereit …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>die neue <b>Bankkarte</b> zum Betreuungskonto von Herrn Rothenberg liegt in unserer Filiale Bankgasse zur Abholung bereit. Bitte bringen Sie den Betreuerausweis mit.</p><p>Freundliche Grüße<br>Sabine Testreich<br>Musterbank eG</p>'}),
    M({__folder:'Banken',from:fr('Musterbank eG','service@musterbank.example.de'),subject:'Freistellungsauftrag eingerichtet – Frau Auerbach',date:iso(230),seen:true,preview:'der Freistellungsauftrag über 300 € wurde eingerichtet …',html:'<p>Guten Tag,</p><p>der <b>Freistellungsauftrag</b> über 300 € für das Sparkonto von Frau Auerbach wurde wie beantragt eingerichtet.</p><p>Ihre Musterbank eG</p>'}),
    M({__folder:'Ärzte & Pflege',from:fr('Hausarztpraxis am Musterplatz','praxis@probehaus.example.de'),subject:'Aktualisierter Medikationsplan – Frau Auerbach',date:iso(130),seen:true,hasAttachments:true,attachments:[{filename:'Medikationsplan_Auerbach.pdf',size:45900}],preview:'der Medikationsplan wurde nach der Heimvisite aktualisiert …',html:'<p>Sehr geehrte Damen und Herren,</p><p>nach der Heimvisite wurde der <b>Medikationsplan</b> von Frau Auerbach aktualisiert (Anpassung der Abenddosis). Die Einrichtung hat ein Exemplar erhalten.</p><p>Mit freundlichen Grüßen<br>Dr. med. Ines Probehaus</p>'}),
    M({__folder:'Ärzte & Pflege',from:fr('Klinikum Musterstadt','entlassmanagement@klinikum-musterstadt.example.de'),subject:'Entlassbrief nach stationärem Aufenthalt – Herr Kilic',date:iso(340),seen:true,hasAttachments:true,attachments:[{filename:'Entlassbrief_Kilic.pdf',size:132000}],preview:'Herr Kilic wurde in stabilem Zustand entlassen; der Entlassbrief liegt bei …',html:'<p>Sehr geehrte Damen und Herren,</p><p>Herr Kilic wurde in stabilem Zustand entlassen. Den <b>Entlassbrief</b> mit Medikationsempfehlung finden Sie im Anhang; die ambulante Weiterbehandlung ist organisiert.</p><p>Entlassmanagement Klinikum Musterstadt</p>'}),
    M({__folder:'Rechnungen & Belege',from:fr('Apotheke am Markt','service@apotheke-am-markt.example.de'),subject:'Sammelrechnung Zuzahlungen – Herr Rothenberg',date:iso(240),seen:true,hasAttachments:true,attachments:[{filename:'Sammelrechnung_Zuzahlungen.pdf',size:38400}],preview:'die Quartals-Sammelrechnung über 41,50 € liegt bei …',html:'<p>Sehr geehrte Damen und Herren,</p><p>anbei die <b>Sammelrechnung</b> der Rezept-Zuzahlungen für Herrn Rothenberg über <b>41,50 €</b>.</p><p>Apotheke am Markt</p>'}),
    M({__folder:'Rechnungen & Belege',from:fr('Optik Sehklar','rechnung@optik-sehklar.example.de'),subject:'Rechnung neue Brille – Herr Weidmann',date:iso(280),seen:true,hasAttachments:true,attachments:[{filename:'Rechnung_Brille_Weidmann.pdf',size:52300}],preview:'Eigenanteil 129,00 € nach Kassenzuschuss …',html:'<p>Sehr geehrte Damen und Herren,</p><p>für die neue <b>Brille</b> von Herrn Weidmann berechnen wir nach Kassenzuschuss einen Eigenanteil von <b>129,00 €</b>.</p><p>Optik Sehklar</p>'}),
    M({__folder:'Sent',from:fr(BUERO,MAIL),to:[{name:'Jobcenter Musterstadt',address:'poststelle@jobcenter-musterstadt.example.de'}],subject:'Unterlagen zur Weiterbewilligung – Herr Kilic',date:iso(6),seen:true,hasAttachments:true,attachments:[{filename:'Kontoauszuege_3Monate.pdf',size:154000}],preview:'anbei die angeforderten Kontoauszüge der letzten drei Monate …',html:'<p>Sehr geehrte Damen und Herren,</p><p>anbei die angeforderten <b>Kontoauszüge</b> der letzten drei Monate für Herrn Kilic. Um eine kurze Eingangsbestätigung wird gebeten.</p><p>Mit freundlichen Grüßen<br>'+BUERO+'</p>'}),
    M({__folder:'Sent',from:fr(BUERO,MAIL),to:[{name:'Sozialamt Landkreis Muster',address:'eingliederungshilfe@landkreis-muster.example.de'}],subject:'AW: Gesamtplankonferenz – Teilnahme bestätigt (Herr Rothenberg)',date:iso(24),seen:true,preview:'wir nehmen am '+inTagen(18)+' um 14:00 Uhr teil …',html:'<p>Sehr geehrte Damen und Herren,</p><p>wir bestätigen die Teilnahme an der <b>Gesamtplankonferenz</b> am <b>'+inTagen(18)+' um 14:00 Uhr</b>. Herr Rothenberg wird begleitet.</p><p>Mit freundlichen Grüßen<br>'+BUERO+'</p>'}),
    M({__folder:'Sent',from:fr(BUERO,MAIL),to:[{name:'Halina Nowak',address:'halina.nowak@example.de'}],subject:'AW: Frage zur Nebenkostenabrechnung',date:iso(4),seen:true,preview:'gern gehen wir die Abrechnung gemeinsam durch – Vorschlag: '+inTagen(3)+' um 14:00 Uhr …',html:'<p>Liebe Frau Nowak,</p><p>gern gehen wir die <b>Nebenkostenabrechnung</b> gemeinsam durch. Passt Ihnen der <b>'+inTagen(3)+' um 14:00 Uhr</b> bei Ihnen zu Hause? Die Belegeinsicht beim Vermieter habe ich bereits angefragt.</p><p>Herzliche Grüße<br>Max Mustermensch</p>'}),
    M({__folder:'Sent',from:fr(BUERO,MAIL),to:[{name:'WfbM Musterwerkstätten',address:'begleitung@musterwerkstaetten.example.de'}],subject:'AW: Entwicklungsgespräch Jonas Weidmann – Termin passt',date:iso(21),seen:true,preview:'der '+inTagen(12)+' um 9:00 Uhr passt – die Eltern sind informiert …',html:'<p>Sehr geehrte Damen und Herren,</p><p>der vorgeschlagene Termin am <b>'+inTagen(12)+' um 9:00 Uhr</b> passt. Die Eltern sind informiert und kommen dazu; auf die Holzgruppe sind wir gespannt.</p><p>Mit freundlichen Grüßen<br>Max Mustermensch</p>'}),
    M({__folder:'Drafts',from:fr(BUERO,MAIL),to:[{name:'Betreuungsbehörde Landkreis Muster',address:'k.musterfall@landkreis-muster.example.de'}],subject:'Entwurf: Sachstandsmitteilung – Herr Rothenberg',date:iso(2),seen:true,preview:'kurzer Sachstand nach dem Umzug in die Wohngruppe … (Entwurf)',html:'<p>Sehr geehrter Herr Musterfall,</p><p>zum Sachstand nach dem Umzug von Herrn Rothenberg in den Wohnverbund Am Lindenhof: Die Eingewöhnung verläuft gut, das Alltagstraining … <i>(Entwurf, noch nicht versandt)</i></p>'}),
    M({__folder:'Archiv',from:fr('Amtsgericht Musterstadt','poststelle@ag-musterstadt.example.de'),subject:'Betreuerausweis übersandt – Az. 2 XVII 431/23 (Nowak)',date:iso(2000),seen:true,preview:'der Betreuerausweis für die Betreuungssache Nowak liegt bei …',html:'<p>Sehr geehrte Damen und Herren,</p><p>anbei der <b>Betreuerausweis</b> für die Betreuungssache Nowak.</p><p>Amtsgericht Musterstadt</p>'}),
    M({__folder:'Archiv',from:fr('Amtsgericht Musterstadt','poststelle@ag-musterstadt.example.de'),subject:'Eingangsbestätigung Rechnungslegung Vorjahr – Frau Auerbach',date:iso(2600),seen:true,preview:'die Rechnungslegung für das Vorjahr ist vollständig eingegangen …',html:'<p>Sehr geehrte Damen und Herren,</p><p>die <b>Rechnungslegung</b> für das Vorjahr in der Betreuungssache Auerbach ist vollständig eingegangen und geprüft.</p><p>Amtsgericht Musterstadt<br>– Betreuungsgericht –</p>'}),
    M({__folder:'Archiv',from:fr('Wohnverbund Am Lindenhof','leitung@lindenhof.example.de'),subject:'Willkommensmappe und Ansprechpartner – Einzug Herr Rothenberg',date:iso(2200),seen:true,hasAttachments:true,attachments:[{filename:'Willkommensmappe.pdf',size:210000}],preview:'alle Unterlagen zum Einzug in die Wohngruppe …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>anbei die <b>Willkommensmappe</b> zum Einzug von Herrn Rothenberg mit allen Ansprechpartnern und Zeiten der Wohngruppe.</p><p>Wohnverbund Am Lindenhof</p>'}),
    M({__folder:'Papierkorb',from:fr('Fachverlag Betreuungspraxis','newsletter@fachverlag-betreuung.example.de'),subject:'Newsletter: Neues aus der Betreuungspraxis',date:iso(100),seen:true,preview:'die Themen des Monats: Vergütung, Ehegattenvertretung, Softwaretipps …',html:'<p>Guten Tag,</p><p>die Themen des Monats: <b>Vergütung</b>, Ehegattenvertretung und Softwaretipps. Zum Abbestellen genügt eine kurze Antwort.</p><p>Fachverlag Betreuungspraxis</p>'}),
    M({__folder:'Spam',from:fr('Muster-Bank Sicherheitscenter','sicherheit@musterbank-verify.example-spam.biz'),subject:'Ihr Konto wurde eingeschränkt – jetzt bestätigen',date:iso(33),seen:false,preview:'bestätigen Sie Ihre Zugangsdaten innerhalb von 24 Stunden …',html:'<p>Sehr geehrter Kunde,</p><p>Ihr Konto wurde vorsorglich eingeschränkt. Bestätigen Sie Ihre <b>Zugangsdaten</b> über den Link innerhalb von 24 Stunden.</p><p><i>(Übungsbeispiel: typisches Phishing - Banken fragen nie so nach Zugangsdaten. Nicht klicken, nicht antworten.)</i></p>'}),
    /* Nachschub 30.08. abends (Nutzerfund „kaum Mail"): Der POSTEINGANG hatte nur neun
       Nachrichten - der Rest lag in Ordnern. Diese hier kommen bewusst OHNE __folder,
       landen also im Posteingang, und decken den Wochenalltag aller fünf Fälle ab. */
    M({from:fr('Seniorenresidenz Rheinblick','pflegedienstleitung@residenz-rheinblick.example.de'),subject:'Sturzereignis ohne Verletzung – Frau Auerbach',date:iso(4),seen:false,priority:'high',preview:'Frau Auerbach ist heute Morgen im Flur gestürzt; keine Verletzung …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>Frau Auerbach ist heute Morgen im Flur gestürzt. Es kam zu <b>keiner Verletzung</b>; der Hausarzt hat sie untersucht. Wir haben die Sturzprophylaxe angepasst und informieren Sie wie vereinbart unverzüglich.</p><p>Freundliche Grüße<br>Pflegedienstleitung</p>'}),
    M({from:fr('AOK Muster – Pflegekasse','h.aktenklar@aok-muster.example.de'),subject:'Eingangsbestätigung Höherstufungsantrag – Frau Auerbach',date:iso(11),seen:false,hasAttachments:true,attachments:[{filename:'Eingangsbestaetigung.pdf',size:41200}],preview:'Ihr Antrag ist eingegangen und wird bearbeitet …',html:'<p>Sehr geehrte Damen und Herren,</p><p>Ihr <b>Höherstufungsantrag</b> für Frau Auerbach ist eingegangen. Die Begutachtung wird terminiert.</p><p>AOK Muster</p>'}),
    M({from:fr('Gemeinschaftspraxis Dr. Steinbach','praxis@steinbach.example.de'),subject:'Rezept zur Abholung bereit – Herr Kilic',date:iso(7),seen:false,preview:'das Folgerezept liegt an der Anmeldung bereit …',html:'<p>Guten Tag,</p><p>das <b>Folgerezept</b> für Herrn Kilic liegt an der Anmeldung bereit.</p><p>Gemeinschaftspraxis Dr. Steinbach</p>'}),
    M({from:fr('Sozialpsychiatrischer Dienst','spdi@musterstadt.example.de'),subject:'Kurzbericht nach Hausbesuch – Herr Kilic',date:iso(19),seen:true,hasAttachments:true,attachments:[{filename:'Kurzbericht_Kilic.pdf',size:57800}],preview:'die Wohnsituation ist stabil, die Medikation wird eingehalten …',html:'<p>Sehr geehrtes Betreuungsbüro,</p><p>nach dem Hausbesuch bei Herrn Kilic: Die Wohnsituation ist stabil, die Medikation wird eingehalten. Der Kurzbericht liegt bei.</p><p>Sozialpsychiatrischer Dienst</p>'}),
    M({from:fr('Wohnbau Musterstadt eG','verwaltung@wohnbau-musterstadt.example.de'),subject:'Ankündigung: Heizungswartung im Haus – Frau Nowak',date:iso(16),seen:false,preview:'die jährliche Wartung findet am '+inTagen(10)+' statt …',html:'<p>Sehr geehrte Mieterinnen und Mieter,</p><p>die jährliche <b>Heizungswartung</b> findet am <b>'+inTagen(10)+'</b> zwischen 8 und 16 Uhr statt. Bitte Zugang zur Wohnung ermöglichen.</p><p>Wohnbau Musterstadt eG</p>'}),
    M({from:fr('Physiotherapie Vital','termine@physio-vital.example.de'),subject:'Terminerinnerung Krankengymnastik – Frau Nowak',date:iso(23),seen:true,preview:'wir erinnern an den Termin am '+inTagen(1)+' um 11:00 Uhr …',html:'<p>Guten Tag,</p><p>wir erinnern an die <b>Krankengymnastik</b> von Frau Nowak am <b>'+inTagen(1)+' um 11:00 Uhr</b>.</p><p>Physiotherapie Vital</p>'}),
    M({from:fr('Wohnverbund Am Lindenhof','leitung@lindenhof.example.de'),subject:'Einladung zum Angehörigenabend – Herr Rothenberg',date:iso(29),seen:true,preview:'wir laden zum Angehörigenabend am '+inTagen(17)+' ein …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>wir laden herzlich zum <b>Angehörigenabend</b> am <b>'+inTagen(17)+' um 18:00 Uhr</b> ein. Es gibt einen Rückblick auf das Alltagstraining.</p><p>Wohnverbund Am Lindenhof</p>'}),
    M({from:fr('Sozialamt Landkreis Muster','eingliederungshilfe@landkreis-muster.example.de'),subject:'Zwischennachricht Gesamtplanverfahren – Herr Rothenberg',date:iso(36),seen:true,preview:'die Unterlagen liegen vollständig vor …',html:'<p>Sehr geehrte Damen und Herren,</p><p>die Unterlagen zum <b>Gesamtplanverfahren</b> liegen vollständig vor. Eine Entscheidung ergeht nach der Konferenz.</p><p>Sozialamt – Eingliederungshilfe</p>'}),
    M({from:fr('WfbM Musterwerkstätten','begleitung@musterwerkstaetten.example.de'),subject:'Jonas in der Holzgruppe – kurze Rückmeldung',date:iso(13),seen:false,preview:'Jonas arbeitet seit vier Wochen in der Holzgruppe und blüht auf …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>eine erfreuliche Rückmeldung: Jonas arbeitet seit vier Wochen in der <b>Holzgruppe</b> und geht sichtlich gern hin. Beim Entwicklungsgespräch erzählt er sicher selbst davon.</p><p>Begleitender Dienst</p>'}),
    M({from:fr('Optik Sehklar','service@optik-sehklar.example.de'),subject:'Brille abholbereit – Herr Weidmann',date:iso(31),seen:true,preview:'die neue Brille liegt zur Abholung bereit …',html:'<p>Guten Tag,</p><p>die neue <b>Brille</b> für Herrn Weidmann liegt zur Abholung bereit.</p><p>Optik Sehklar</p>'}),
    M({from:fr('Betreuungsbehörde Landkreis Muster','k.musterfall@landkreis-muster.example.de'),subject:'Fortbildungsangebot: Vermögenssorge in der Praxis',date:iso(44),seen:true,preview:'am '+inTagen(24)+' bieten wir eine Fortbildung an …',html:'<p>Sehr geehrte Betreuerinnen und Betreuer,</p><p>am <b>'+inTagen(24)+'</b> bieten wir die Fortbildung <b>Vermögenssorge in der Praxis</b> an. Anmeldung bis zwei Wochen vorher.</p><p>Karl Musterfall</p>'}),
    M({from:fr('Musterbank eG','s.testreich@musterbank.example.de'),subject:'Terminvorschlag Jahresgespräch Betreuungskonten',date:iso(52),seen:true,preview:'wir schlagen ein Jahresgespräch zu den geführten Konten vor …',html:'<p>Sehr geehrter Herr Mustermensch,</p><p>für die von Ihnen geführten <b>Betreuungskonten</b> schlagen wir ein Jahresgespräch vor. Nennen Sie uns gern zwei Termine.</p><p>Sabine Testreich</p>'})
  ];
  MX._demo={acc:acc,folders:folders,msgs:msgs};
  return MX._demo;
}
async function mxDemoApi(url,opts){
  var store=mxDemoStore();
  var method=((opts&&opts.method)||'GET').toUpperCase();
  var u=url.split('?')[0];
  var qs=new URLSearchParams(url.split('?')[1]||'');
  var body={};try{if(opts&&opts.body)body=JSON.parse(opts.body);}catch(_e){}
  function listItem(m){var c=Object.assign({},m);delete c.html;delete c.attachments;return c;}
  if(u==='/api/mailbox/accounts'&&method==='GET')return {accounts:[store.acc]};
  if(u==='/api/mailbox/drafts')return {drafts:[]};
  if(u==='/api/mailbox/prefs')return {prefs:{}};
  if(u==='/api/mailbox/templates')return {templates:[]};
  if(u==='/api/mailbox/rules')return {rules:[]};
  if(/\/folders$/.test(u)&&method==='GET'){
    return {folders:store.folders.map(function(f){var inF=store.msgs.filter(function(x){return x.__folder===f.path;});return Object.assign({},f,{total:inF.length,unseen:inF.filter(function(x){return !x.seen;}).length});})};
  }
  if(/\/messages$/.test(u)&&method==='GET'){
    var folder=qs.get('folder')||'INBOX',q=(qs.get('q')||'').toLowerCase();
    var list=store.msgs.filter(function(x){return x.__folder===folder;});
    if(q)list=list.filter(function(x){return ((x.subject||'')+' '+((x.from&&x.from.name)||'')+' '+(x.preview||'')).toLowerCase().indexOf(q)>=0;});
    list=list.slice().sort(function(a,b){return String(b.date).localeCompare(String(a.date));});
    var off=+(qs.get('offset')||0),lim=+(qs.get('limit')||40);
    return {total:list.length,messages:list.slice(off,off+lim).map(listItem)};
  }
  if(/\/message$/.test(u)&&method==='GET'){
    var uid=qs.get('uid');var msg=store.msgs.find(function(x){return String(x.uid)===String(uid);});
    return {message:msg?Object.assign({},msg):{}};
  }
  if(/\/flags$/.test(u)){var mf=store.msgs.find(function(x){return String(x.uid)===String(body.uid);});if(mf){if('seen'in body)mf.seen=!!body.seen;if('flagged'in body)mf.flagged=!!body.flagged;}return {ok:true};}
  if(/\/move$/.test(u)){var mm=store.msgs.find(function(x){return String(x.uid)===String(body.uid);});if(mm&&body.target)mm.__folder=body.target;return {ok:true};}
  /* Ordner anlegen (auch Unterordner via body.parent) */
  if(/\/folders$/.test(u)&&method==='POST'){
    var nm=String(body.name||'').trim();if(!nm)return {ok:false};
    var par=String(body.parent||'').replace(/\/+$/,'');
    var np=par?par+'/'+nm:nm;
    if(!store.folders.some(function(f){return f.path===np;}))store.folders.push({path:np,name:nm,delimiter:'/'});
    return {ok:true,path:np};
  }
  /* Ordner umbenennen (Blatt) ODER verschieben (newName mit '/' = voller Zielpfad) */
  function mxDemoReparent(op,np){
    store.folders.forEach(function(f){
      if(f.path===op){f.path=np;f.name=np.indexOf('/')>=0?np.slice(np.lastIndexOf('/')+1):np;f.delimiter='/';}
      else if(f.path.indexOf(op+'/')===0){f.path=np+f.path.slice(op.length);}
    });
    store.msgs.forEach(function(m){var mf=String(m.__folder||'');if(mf===op)m.__folder=np;else if(mf.indexOf(op+'/')===0)m.__folder=np+mf.slice(op.length);});
  }
  if(/\/folder-rename$/.test(u)){
    var op=String(body.path||''),nn=String(body.newName||'').trim();if(!op||!nn)return {ok:false};
    var tp=nn.indexOf('/')>=0?nn:(op.indexOf('/')>=0?op.slice(0,op.lastIndexOf('/'))+'/'+nn:nn);
    mxDemoReparent(op,tp);return {ok:true,path:tp};
  }
  if(/\/folder-move$/.test(u)){
    var mo=String(body.path||''),mpar=String(body.parent||'').replace(/\/+$/,'');if(!mo)return {ok:false};
    var leaf=mo.indexOf('/')>=0?mo.slice(mo.lastIndexOf('/')+1):mo;var mt=mpar?mpar+'/'+leaf:leaf;
    if(mt!==mo)mxDemoReparent(mo,mt);return {ok:true,path:mt};
  }
  if(/\/folder-delete$/.test(u)){
    var dp=String(body.path||'');if(!dp)return {ok:false};
    store.folders=store.folders.filter(function(f){return f.path!==dp&&f.path.indexOf(dp+'/')!==0;});
    store.msgs=store.msgs.filter(function(m){var mf=String(m.__folder||'');return mf!==dp&&mf.indexOf(dp+'/')!==0;});
    return {ok:true};
  }
  /* Kontofarbe (Nutzerwunsch) */
  if(/\/color$/.test(u)){if(body.color)store.acc.color=String(body.color);return {ok:true};}
  return {ok:true};
}
/* Demo-Modus (30.08.2026): Das Übungspostfach ist dort IMMER geladen - der Nutzer soll
   keine Konten einrichten müssen. */
window.addEventListener('appLoginReady',function(ev){
  if(!((ev&&ev.detail&&ev.detail.demo)||window.__demoModus))return;
  /* leise=true: nur die Datenquelle scharfschalten. Die Mail-App darf sich beim Anmelden
     NICHT selbst öffnen - der Nutzer landet auf der Startseite (Nutzerkorrektur 30.08.). */
  setTimeout(function(){try{window.__mxDemoActivate(true);}catch(_e){}},50);
});
window.__mxDemoActivate=async function(leise){
  MX.demo=true;MX._demo=null;
  MX.cur={scope:'unified',accountId:null,folder:'INBOX'};
  try{var ov=el('mxAccOverlay');if(ov)ov.remove();}catch(_e){}
  if(leise===true){
    /* Zähler füllen, ohne die Mail-App zu öffnen (Nutzerfund 30.08.: der E-Mail-Zähler der
       Kopfzeile und das Seitenleisten-Abzeichen standen auf 0/„•", obwohl das Übungspostfach
       ungelesene Nachrichten hat). MXN.counts entsteht erst beim Ordner-Abruf - der lief in
       der stillen Aktivierung nie. Konten und Ordner der Attrappe einmal nachladen. */
    try{
      if(!MX.accounts||!MX.accounts.length)await loadAccounts();
      await Promise.all((MX.accounts||[]).map(a=>loadFolders(a.id,true)));
      mxUpdateNavBadge();
      if(typeof window.__startTodayOverviewRefresh==='function')window.__startTodayOverviewRefresh();
    }catch(_e){}
    return;
  }
  try{await window.openMailApp();}catch(e){toast((e&&e.message)||e);}
  toast('Demo-Postfach neu geladen – nur zum Ausprobieren der Oberfläche (kein echter Versand).');
};
window.__mxDemoActive=function(){return !!MX.demo;};
/* Fallübersicht (Online-Grundlage 30.08.): Fall-E-Mails der Vorführung = die Nachrichten des
   jeweiligen Fallordners „Betreute Personen/<Fall>" im Übungspostfach. */
window.__mxDemoCaseMessages=function(caseLabel){
  try{
    const st=mxDemoStore();
    const pfad='Betreute Personen/'+String(caseLabel||'');
    return st.msgs.filter(function(m){return String(m.__folder||'')===pfad;});
  }catch(_e){return [];}
};
async function api(url,opts){
  if(MX.demo&&(/^\/api\/mailbox\//.test(url)||/^\/api\/cases\/[^/]+\/doku-entries$/.test(url))){return mxDemoApi(url,opts);}
  const res=await fetch(url,Object.assign({credentials:'same-origin'},opts||{}));
  let data={};try{data=await res.json()}catch(_e){}
  if(!res.ok)throw new Error(data.error||('Serverfehler ('+res.status+')'));
  return data;
}
const jpost=(url,body,method)=>api(url,{method:method||'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});

/* ---- Formatierung ---- */
function fmtWhen(iso,long){
  if(!iso)return '';
  const d=new Date(iso);if(isNaN(d))return '';
  const now=new Date(),p=n=>String(n).padStart(2,'0');
  if(long)return p(d.getDate())+'.'+p(d.getMonth()+1)+'.'+d.getFullYear()+', '+p(d.getHours())+':'+p(d.getMinutes())+' Uhr';
  if(d.toDateString()===now.toDateString())return p(d.getHours())+':'+p(d.getMinutes());
  const y=d.getFullYear()===now.getFullYear();
  return p(d.getDate())+'.'+p(d.getMonth()+1)+(y?'.':'.'+String(d.getFullYear()).slice(2));
}
function fmtSize(b){b=Number(b)||0;if(b<1024)return b+' B';if(b<1048576)return Math.round(b/1024)+' KB';return (b/1048576).toFixed(1).replace('.',',')+' MB'}
function addrLabel(a){if(!a)return '';return a.name||a.address||''}
function addrFull(a){if(!a)return '';return a.name?a.name+' <'+a.address+'>':(a.address||'')}
function initialsOf(a){const s=addrLabel(a)||'?';const parts=s.replace(/[<>"']/g,'').trim().split(/[\s.@]+/).filter(Boolean);return ((parts[0]||'?')[0]+((parts[1]||'')[0]||'')).toUpperCase()}
function isMailAddr(v){return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v||'').trim())}

/* ---- Ordner-Helfer ---- */
const SPECIAL_ORDER={'\\Inbox':0,'@drafts':2,'@outbox':3,'\\Sent':4,'\\Drafts':5,'\\Archive':6,'\\Junk':7,'\\Trash':8};
const SPECIAL_NAME={'\\Inbox':'Posteingang','\\Sent':'Gesendet','\\Drafts':'Entwürfe (Server)','\\Trash':'Papierkorb','\\Junk':'Spam','\\Archive':'Archiv'};
const SPECIAL_ICON={'\\Inbox':'inbox','\\Sent':'sent','\\Drafts':'file','\\Trash':'trash','\\Junk':'x','\\Archive':'archive','@drafts':'file','@outbox':'send'};
function folderDisplayName(f){
  if(f.specialUse&&SPECIAL_NAME[f.specialUse]&&(f.specialUse!=='\\Inbox'||/^inbox$/i.test(f.path)||f.specialUse==='\\Inbox'))return SPECIAL_NAME[f.specialUse];
  return f.name||f.path;
}
// Reiner Blattname für den Ordnerbaum: bei verschachtelten Ordnern (v. a. Microsoft/Graph, deren
// Delimiter fehlen kann) nur das letzte Pfadsegment - der Hauptordner-Präfix vor dem Trenner
// entfällt, sobald der Ordner korrekt eingerückt unter seinem Elternordner steht.
function folderLeafName(f){
  if(!f)return '';
  if(f.specialUse&&SPECIAL_NAME[f.specialUse]&&(f.specialUse!=='\\Inbox'||/^inbox$/i.test(f.path)||f.specialUse==='\\Inbox'))return SPECIAL_NAME[f.specialUse];
  var p=String(f.path||'');
  var d=f.delimiter||(p.indexOf('/')>=0?'/':(p.indexOf('.')>=0?'.':''));
  var nm=f.name||p;
  if(d&&nm.indexOf(d)>=0)nm=nm.slice(nm.lastIndexOf(d)+1);
  else if(d&&p.indexOf(d)>=0)nm=p.slice(p.lastIndexOf(d)+1);
  return nm||p;
}
/* Sortierung: Standardordner in fester Reihenfolge vorn, danach alphabetisch ODER manuelle
   Reihenfolge aus den folder_prefs (Drag&Drop). Reine Funktion - wird im Node-Test geprueft. */
function sortFolders(folders,prefs){
  const mode=(prefs&&prefs.sortMode)==='alpha'?'alpha':'manual';
  const order=(prefs&&Array.isArray(prefs.order))?prefs.order:[];
  const rank=f=>{const s=f.virtual?('@'+f.virtual):(f.specialUse||'');return SPECIAL_ORDER[s]!==undefined?SPECIAL_ORDER[s]:50};
  const list=folders.slice();
  list.sort((a,b)=>{
    const ra=rank(a),rb=rank(b);
    if(ra!==rb)return ra-rb;
    if(ra<50)return 0;
    if(mode==='alpha')return folderDisplayName(a).localeCompare(folderDisplayName(b),'de');
    const ia=order.indexOf(a.path),ib=order.indexOf(b.path);
    if(ia<0&&ib<0)return folderDisplayName(a).localeCompare(folderDisplayName(b),'de');
    if(ia<0)return 1;if(ib<0)return -1;return ia-ib;
  });
  return list;
}
function foldersOf(accId){return MX.folders[accId]||[]}
function findSpecial(accId,special){return foldersOf(accId).find(f=>f.specialUse===special)||null}

/* ---- Farbige Labels (R2): 6 feste Farb-Slots, Namen bueroweit in office_json 'mailx-labels' ---- */
const MX_LABEL_COLORS=['#c0392b','#2e86c1','#27ae60','#f1c40f','#8e44ad','#e67e22'];
const MX_LABEL_DEFAULTS=['Wichtig','Warten','Erledigt','Frist','Privat','Klären'];
async function loadLabelsDef(force){
  if(MX.labelsDef&&!force)return MX.labelsDef;
  let names=null;
  try{
    const r=await fetch('/api/office-json/mailx-labels',{credentials:'same-origin'});
    if(r.ok){const d=await r.json();const src=(d&&d.data&&Array.isArray(d.data.names))?d.data:(d&&d.value&&Array.isArray(d.value.names))?d.value:null;names=src?src.names:null}
  }catch(_e){}
  MX.labelsDef={names:(names||MX_LABEL_DEFAULTS).slice(0,6).map((n,i)=>String(n||MX_LABEL_DEFAULTS[i]))};
  while(MX.labelsDef.names.length<6)MX.labelsDef.names.push(MX_LABEL_DEFAULTS[MX.labelsDef.names.length]);
  return MX.labelsDef;
}
function mxLabelName(slot){return (MX.labelsDef&&MX.labelsDef.names[slot-1])||MX_LABEL_DEFAULTS[slot-1]||('Label '+slot)}
/* Label-Slots einer Nachricht: IMAP liefert labels:[n], Graph categories:[Namen] -> Namensabgleich. */
function mxMsgLabels(m){
  if(Array.isArray(m.labels)&&m.labels.length)return m.labels;
  if(Array.isArray(m.categories)&&m.categories.length&&MX.labelsDef){
    const out=[];
    m.categories.forEach(c=>{const i=MX.labelsDef.names.findIndex(n=>n===c);if(i>=0)out.push(i+1)});
    return out;
  }
  return [];
}
/* Threading (R2): Gruppierung ueber den normalisierten Betreff (Re:/Fw:/AW:/WG:-Praefixe weg). */
function mxThreadKey(m){return String(m.subject||'').replace(/^((re|aw|fw|fwd|wg|antw)\s*:\s*)+/i,'').trim().toLowerCase()||('#'+m.uid)}
function mxSelKey(m){return (m.__acc||'')+'|'+m.uid}
/* Anzeige-Filter/-Sortierung (rein clientseitig auf die geladenen Nachrichten). */
function mxAdvActiveCount(){
  const a=MX.list.adv;
  return ['acc','prio','from','word','caseId','seen','attachments'].filter(k=>a[k]).length+(a.label?1:0);
}
function mxVisibleMessages(){
  let list=MX.list.messages.slice();
  const f=MX.list.filter;
  if(f==='unseen')list=list.filter(m=>m.seen===false);
  else if(f==='flagged')list=list.filter(m=>m.flagged);
  else if(f==='attach')list=list.filter(m=>m.hasAttachments);
  const a=MX.list.adv;
  if(a.acc)list=list.filter(m=>(m.__acc||'')===a.acc);
  if(a.prio)list=list.filter(m=>(m.priority||'normal')===a.prio);
  if(a.label)list=list.filter(m=>mxMsgLabels(m).includes(Number(a.label)));
  if(a.from){const q=a.from.toLowerCase();list=list.filter(m=>((addrLabel(m.from)||'')+' '+((m.from&&m.from.address)||'')).toLowerCase().includes(q))}
  if(a.word){const q=a.word.toLowerCase();list=list.filter(m=>String(m.subject||'').toLowerCase().includes(q))}
  if(a.caseId)list=list.filter(m=>{const dc=m.__draft?.data?.caseContext?.id||m.__draft?.data?.dokuCase,fc=dc?{caseId:dc}:mxFiledCase(m),mm=mxMatchCase(m.from&&m.from.address);if(a.caseId==='__none__')return !fc&&!mm;return (fc&&String(fc.caseId)===String(a.caseId))||(mm&&String(mm.caseId)===String(a.caseId))});
  if(a.seen)list=list.filter(m=>a.seen==='unseen'?m.seen===false:m.seen!==false);
  if(a.attachments)list=list.filter(m=>a.attachments==='yes'?!!m.hasAttachments:!m.hasAttachments);
  const so=MX.list.sort;
  if(so==='from')list.sort((a,b)=>addrLabel(a.from).localeCompare(addrLabel(b.from),'de'));
  else if(so==='subject')list.sort((a,b)=>String(a.subject||'').localeCompare(String(b.subject||''),'de'));
  else list.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  return list;
}
/* ---- Externe Bilder blockieren (reine Funktion, Node-getestet) ---- */
function blockRemoteImages(html){
  let n=0;
  const out=String(html||'')
    .replace(/(<img\b[^>]*?)\ssrc\s*=\s*(["'])(https?:\/\/[^"']*)\2/gi,(m,pre,q,url)=>{n++;return pre+' data-mx-src='+q+url+q+' src='+q+'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='+q})
    .replace(/url\(\s*(["']?)(https?:\/\/[^)"']*)\1\s*\)/gi,(m,q,url)=>{n++;return 'url()'});
  return {html:out,blocked:n};
}

/* =============================== Datenbeschaffung =============================== */
async function loadAccounts(){MX.accounts=(await api('/api/mailbox/accounts')).accounts||[]}
async function loadFolders(accId,quiet){
  try{
    const d=await api('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folders');
    MX.folders[accId]=(d.folders||[]);
    try{const inb=(d.folders||[]).find(f=>f.specialUse==='\\Inbox');if(inb)mxSetCount(accId,inb.unseen,inb.total)}catch(_e){}
  }catch(e){MX.folders[accId]=MX.folders[accId]||[];if(!quiet)toast('Ordner ('+ (accById(accId)||{}).label +'): '+e.message)}
}
async function loadDrafts(){try{MX.drafts=(await api('/api/mailbox/drafts')).drafts||[];if(mxMobileActive())MXM.draftError='';return true}catch(e){if(mxMobileActive())MXM.draftError='Entwürfe konnten nicht geladen werden. '+e.message;else MX.drafts=[];return false}}
function draftsFor(accId,kind){return MX.drafts.filter(d=>(kind==='outbox'?(d.kind==='outbox'||d.kind==='scheduled'):d.kind===kind)&&(!accId||d.accountId===accId))}

async function loadList(reset){
  const mobileRequest=mxMobileActive()?++MXM.listRequest:0,context=JSON.stringify(MX.cur),previous={messages:MX.list.messages.slice(),total:MX.list.total};
  const stale=()=>mobileRequest&&(mobileRequest!==MXM.listRequest||context!==JSON.stringify(MX.cur));
  if(mobileRequest)MXM.listError='';
  if(reset){MX.list.messages=[];MX.list.total=0;MX.list.limit=40;MX.list.nachladen=false;MX.sel=null;MX.msg=null}
  MX.list.loading=true;renderList();renderRead();
  const q=MX.list.q,limit=MX.list.limit;
  try{
    const cur=MX.cur;
    if(q&&MX.list.searchScope&&MX.list.searchScope!=='folder'){
      const r=await mxScopedSearch(q,limit);if(stale())return;
      MX.list.messages=r.messages;MX.list.total=r.total;
    }else if(cur.scope==='unified'){
      /* Auch der Gesamt-Posteingang blaettert echt (Nutzerentscheid 30.08.2026): je Konto
         zaehlt der offset die bereits geladenen Nachrichten GENAU DIESES Kontos - jede
         Kontoliste kommt vom Server neueste-zuerst, die naechste Seite schliesst also
         nahtlos an. Vorher wuchs nur das Limit und lief je Konto in die 100er-Leitplanke:
         mit EINEM Konto stand der Gesamt-Posteingang damit bei 100 fest. */
      const anfuegenU=MX.list.nachladen===true&&MX.list.messages.length>0;
      const per=anfuegenU?40:Math.max(20,Math.ceil(limit/Math.max(1,MX.accounts.length)));
      const parts=await Promise.all(MX.accounts.map(async a=>{
        const inbox=(foldersOf(a.id).find(f=>f.specialUse==='\\Inbox')||{path:a.kind==='microsoft'?'inbox':'INBOX'});
        const offU=anfuegenU?MX.list.messages.filter(m=>String(m.__acc)===String(a.id)).length:0;
        try{
          const d=await api('/api/mailbox/accounts/'+encodeURIComponent(a.id)+'/messages?folder='+encodeURIComponent(inbox.path)+'&offset='+offU+'&limit='+per+(q?'&q='+encodeURIComponent(q):''));
          return {acc:a,folder:inbox.path,d};
        }catch(e){return {acc:a,folder:inbox.path,d:{total:0,messages:[]},err:e.message}}
      }));
      if(stale())return;
      let msgs=anfuegenU?MX.list.messages.slice():[],total=0;
      const bekanntU=new Set(msgs.map(m=>String(m.__acc)+'|'+String(m.uid)));
      parts.forEach(p=>{total+=p.d.total||0;(p.d.messages||[]).forEach(m=>{const key=String(p.acc.id)+'|'+String(m.uid);if(bekanntU.has(key))return;bekanntU.add(key);msgs.push(Object.assign({__acc:p.acc.id,__folder:p.folder},m));})});
      msgs.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
      MX.list.messages=msgs;MX.list.total=total;
      const errs=parts.filter(p=>p.err);if(mobileRequest&&errs.length)MXM.listError=errs.map(p=>p.acc.label+': '+p.err).join(' · ');if(errs.length&&!reset)errs.forEach(p=>toast(p.acc.label+': '+p.err));
    }else if(cur.scope==='account'){
      const virt=String(cur.folder||'');
      if(virt==='@drafts'||virt==='@outbox'){
        const loaded=await loadDrafts();if(stale())return;if(mobileRequest&&!loaded)MXM.listError=MXM.draftError;
        const kind=virt==='@drafts'?'draft':'outbox';
        MX.list.messages=draftsFor(cur.accountId,kind).map(d=>({__draft:d,__acc:d.accountId,__folder:virt,priority:d.data?.priority||'normal',uid:'draft:'+d.id,subject:(d.data&&d.data.subject)||'(ohne Betreff)',from:{name:d.kind==='scheduled'?('Geplant · '+fmtWhen(d.sendAt||'',true)):(kind==='draft'?'Entwurf':'Postausgang'),address:''},to:[],date:d.updatedAt?d.updatedAt.replace(' ','T')+'Z':'',seen:true,flagged:false,hasAttachments:!!(d.data&&d.data.attachments&&d.data.attachments.length),preview:(d.data&&d.data.to)||''}));
        MX.list.total=MX.list.messages.length;
      }else{
        try{
          /* Echtes Blaettern (Nutzerentscheid 30.08.2026): Bisher wuchs hier nur das Limit
             (40 -> 80 -> 120 ...) und lief damit gegen die 100er-Leitplanke des Servers -
             ein Ordner konnte NIE mehr als seine 100 neuesten Nachrichten zeigen, und der
             Mehr-Knopf wirkte ab da tot. Jetzt holt „Weitere laden" die naechste Seite
             ueber den offset, den die Route laengst versteht, und haengt sie an. */
          const anfuegen=MX.list.nachladen===true&&MX.list.messages.length>0;
          const offset=anfuegen?MX.list.messages.length:0;
          const seite=anfuegen?40:limit;
          const d=await api('/api/mailbox/accounts/'+encodeURIComponent(cur.accountId)+'/messages?folder='+encodeURIComponent(cur.folder)+'&offset='+offset+'&limit='+seite+(q?'&q='+encodeURIComponent(q):''));
          if(stale())return;
          const neu=(d.messages||[]).map(m=>Object.assign({__acc:cur.accountId,__folder:cur.folder},m));
          if(anfuegen){
            /* Nach uid zusammenfuehren: kommt zwischen zwei Seiten neue Post an, verschiebt
               sich der offset - Dubletten wuerden sonst doppelt gelistet. */
            const bekannt=new Set(MX.list.messages.map(m=>String(m.uid)));
            neu.forEach(m=>{if(!bekannt.has(String(m.uid)))MX.list.messages.push(m);});
          }else{
            MX.list.messages=neu;
          }
          MX.list.total=d.total||MX.list.messages.length;
          MX.list.cached=!!d.cached;
        }catch(err){
          if(!q){
            try{const cd=await api('/api/mailbox/accounts/'+encodeURIComponent(cur.accountId)+'/cache?folder='+encodeURIComponent(cur.folder)+'&limit='+limit);
              if(stale())return;
              if((cd.messages||[]).length){MX.list.messages=cd.messages.map(m=>Object.assign({__acc:cur.accountId,__folder:cur.folder},m));MX.list.total=cd.messages.length;MX.list.cached=true;toast('Offline – gespeicherte Nachrichten angezeigt.')}else throw err;
            }catch(_e){throw err}
          }else throw err;
        }
      }
    }
  }catch(e){if(stale())return;if(mobileRequest)MXM.listError=e.message;toast(e.message)}
  if(stale())return;
  if(mobileRequest){if(MXM.listError&&!MX.list.messages.length&&MXM.listContext===context){MX.list.messages=previous.messages;MX.list.total=previous.total}MXM.listContext=context}
  MX.list.loading=false;renderList();
}

/* Kontakte fuer den Empfaenger-Picker: Fall-Kontakte (aktiver Fall + Online-Fallcache) +
   bueroweites Adressverzeichnis - nur Eintraege MIT E-Mail-Adresse, dedupliziert. */
function mxRememberRecent(c){
  try{
    const all=[].concat(c.to||[],c.cc||[],c.bcc||[]).filter(a=>a&&a.address);
    const cur=JSON.parse(localStorage.getItem('mailx-recent')||'[]');
    all.forEach(a=>{
      const i=cur.findIndex(x=>String(x.address).toLowerCase()===String(a.address).toLowerCase());
      if(i>=0)cur.splice(i,1);
      cur.unshift({name:a.name||'',address:a.address});
    });
    localStorage.setItem('mailx-recent',JSON.stringify(cur.slice(0,50)));
    MX.contacts=null; /* Picker beim naechsten Oeffnen mit frischer "Zuletzt verwendet"-Gruppe */
  }catch(_e){}
}
async function loadContacts(){
  if(MX.contacts)return MX.contacts;
  const out=[],seen=new Set();
  const push=(group,name,email,sub)=>{
    const key=String(email||'').toLowerCase();
    if(!key||seen.has(key))return;seen.add(key);
    out.push({group,name:name||email,email,sub:sub||''});
  };
  const nameOf=c=>{const n=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();return n||c.institution||c.email||''};
  try{JSON.parse(localStorage.getItem('mailx-recent')||'[]').forEach(a=>{if(a&&a.address)push('Zuletzt verwendet',a.name||a.address,a.address,'')})}catch(_e){}
  try{
    const st=window.state;
    (st&&st.caseData&&Array.isArray(st.caseData.contacts)?st.caseData.contacts:[]).forEach(c=>{if(c&&c.email)push('Aktueller Fall',nameOf(c),c.email,[c.role,c.institution].filter(Boolean).join(' · '))});
  }catch(_e){}
  try{
    const cache=window.__onlineCaseCache;
    if(cache&&cache.forEach)cache.forEach((c,id)=>{
      const cd=c&&c.data;if(!cd||!Array.isArray(cd.contacts))return;
      cd.contacts.forEach(k=>{if(k&&k.email)push('Fälle',nameOf(k),k.email,[c.label,k.role].filter(Boolean).join(' · '))});
    });
  }catch(_e){}
  try{
    const d=await api('/api/office-contacts');
    (d.contacts||[]).forEach(r=>{const c=r.data||{};if(c.email)push('Adressverzeichnis (büroweit)',nameOf(c),c.email,[c.role,c.institution].filter(Boolean).join(' · '))});
  }catch(_e){}
  MX.contacts=out;
  return out;
}
async function loadSignature(){
  if(MX.signature!=null)return MX.signature;
  try{MX.signature=String(((await api('/api/send-mail/signature'))||{}).signature||'')}catch(_e){MX.signature=''}
  return MX.signature;
}
/* Die Buero-Signatur hat seit 28.08.2026 einen eigenen Kasten in den Mail-Einstellungen mit
   eigenem Speicherweg. MX.signature wird EINMAL geholt und dann behalten - ohne diesen Weg
   zeigte das Verfassen-Fenster nach dem Speichern noch den alten Text, bis die Seite neu laedt. */
window.__mxSignaturNeu=function(text){
  MX.signature=String(text==null?'':text);
};
async function loadPrefs(force){
  if(MX.prefs&&!force)return MX.prefs;
  try{MX.prefs=(((await api('/api/mailbox/prefs'))||{}).prefs)||{}}catch(_e){MX.prefs=MX.prefs||{}}
  return MX.prefs;
}
/* 22 fest eingebaute Standard-Vorlagen eines Betreuungsbüros (Nutzerwunsch). Client-seitige
   Konstante (immer vorhanden, nicht löschbar); Server-Vorlagen des Büros werden dahinter gemischt.
   Platzhalter [NAME]/[VORNAME]/… füllt mxFillPlaceholders beim Einfügen aus dem aktiven Fall. */
const MX_BUILTIN_TEMPLATES=[{"id":"builtin:01","__builtin":true,"name":"Allgemein – Dokument übersenden","subject":"Betreuungssache [NAME], geb. [GEBURTSDATUM], Az. [AKTENZEICHEN] – Übersendung eines Dokuments","body":"Sehr geehrte Damen und Herren,\n\nanliegend übersende ich das Dokument in der oben genannten Betreuungssache zur weiteren Veranlassung.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:02","__builtin":true,"name":"Betreuungsgericht – Genehmigungsantrag (§§ 1848 ff. BGB)","subject":"Betreuungssache [NAME], Az. [AKTENZEICHEN] – Antrag auf betreuungsgerichtliche Genehmigung","body":"Sehr geehrte Damen und Herren,\n\nin der Betreuungssache [NAME], geb. [GEBURTSDATUM], Az. [AKTENZEICHEN], beantrage ich die betreuungsgerichtliche Genehmigung nach §§ 1848 ff. BGB für folgendes Rechtsgeschäft:\n\n‹genaue Bezeichnung des Rechtsgeschäfts, z. B. Auflösung des Sparkontos, Erbausschlagung, Grundstücksveräußerung›\n\nBegründung: ‹kurze Darstellung, weshalb das Rechtsgeschäft den Wünschen bzw. dem Wohl der betreuten Person entspricht›\n\nAls Anlagen übersende ich: ‹Aufzählung der beigefügten Unterlagen, z. B. Vertragsentwurf, Kontoauszug›.\n\nIch bitte um Erteilung der Genehmigung und stehe für Rückfragen gerne zur Verfügung.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:03","__builtin":true,"name":"Betreuungsgericht – Jahresbericht übersenden","subject":"Betreuungssache [NAME], Az. [AKTENZEICHEN] – Jahresbericht gemäß § 1863 Abs. 3 BGB","body":"Sehr geehrte Damen und Herren,\n\nin der Betreuungssache [NAME], geb. [GEBURTSDATUM], Az. [AKTENZEICHEN], übersende ich anliegend den Jahresbericht gemäß § 1863 Abs. 3 BGB über die persönlichen Verhältnisse der betreuten Person für den Berichtszeitraum ‹Berichtszeitraum von – bis›.\n\nDer Bericht enthält Angaben zur persönlichen Situation, zum Umfang der persönlichen Kontakte, zur Umsetzung der Wünsche der betreuten Person sowie zur weiteren Erforderlichkeit der Betreuung und des Aufgabenkreises.\n\nFür Rückfragen stehe ich gerne zur Verfügung.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:04","__builtin":true,"name":"Betreuungsgericht – Rechnungslegung übersenden","subject":"Betreuungssache [NAME], Az. [AKTENZEICHEN] – Rechnungslegung gemäß § 1865 BGB","body":"Sehr geehrte Damen und Herren,\n\nin der Betreuungssache [NAME], geb. [GEBURTSDATUM], Az. [AKTENZEICHEN], übersende ich anliegend die Rechnungslegung gemäß § 1865 BGB für den Abrechnungszeitraum ‹Abrechnungszeitraum von – bis›.\n\nBeigefügt sind die Vermögensübersicht mit Anfangs- und Endbestand, die Aufstellung der Einnahmen und Ausgaben sowie die zugehörigen Belege ‹ggf. weitere Anlagen benennen›.\n\nIch bitte um Prüfung und stehe für Rückfragen gerne zur Verfügung.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:05","__builtin":true,"name":"Betreuungsgericht – Vergütungsantrag","subject":"Betreuungssache [NAME], Az. [AKTENZEICHEN] – Antrag auf Festsetzung der Betreuervergütung","body":"Sehr geehrte Damen und Herren,\n\nin der Betreuungssache [NAME], geb. [GEBURTSDATUM], Az. [AKTENZEICHEN], beantrage ich die Festsetzung der Betreuervergütung nach den Vorschriften des VBVG für den Abrechnungszeitraum ‹Abrechnungszeitraum von – bis›.\n\nDie Vergütung ist ‹aus der Staatskasse / aus dem Vermögen der betreuten Person› zu zahlen. Der gewöhnliche Aufenthalt der betreuten Person besteht ‹in der eigenen Häuslichkeit / in einer stationären Einrichtung bzw. gleichgestellten Wohnform›.\n\nDie Berechnung der Vergütung füge ich als Anlage bei. Ich bitte um Festsetzung und Auszahlung auf das Ihnen bekannte Konto ‹ggf. IBAN›.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:06","__builtin":true,"name":"Betreuungsgericht – Mitteilung einer Änderung der Verhältnisse","subject":"Betreuungssache [NAME], Az. [AKTENZEICHEN] – Mitteilung einer Änderung","body":"Sehr geehrte Damen und Herren,\n\nin der Betreuungssache [NAME], geb. [GEBURTSDATUM], Az. [AKTENZEICHEN], teile ich Ihnen folgende Änderung der Verhältnisse mit:\n\n‹Beschreibung der Änderung, z. B. Umzug mit neuer Anschrift, Aufnahme in eine Pflegeeinrichtung, Krankenhausaufenthalt, wesentliche Änderung der Vermögensverhältnisse›\n\nDie Änderung ist wirksam seit ‹Datum der Änderung›. Sofern sich hieraus Auswirkungen auf den Aufgabenkreis oder die weitere Führung der Betreuung ergeben, werde ich unaufgefordert berichten.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:07","__builtin":true,"name":"Bank – Anzeige der Betreuung und Unterlagenanforderung","subject":"Betreuung für Ihre Kundin/Ihren Kunden [NAME], geb. [GEBURTSDATUM] – Anzeige und Unterlagenanforderung","body":"Sehr geehrte Damen und Herren,\n\nhiermit zeige ich an, dass mir das Amtsgericht ‹Name des Gerichts› die rechtliche Betreuung für Ihre Kundin/Ihren Kunden [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT], u. a. mit dem Aufgabenbereich Vermögenssorge übertragen hat (Az. [AKTENZEICHEN]). Die Bestellungsurkunde füge ich bei.\n\nIch bitte Sie,\n1. die Betreuung in Ihren Systemen zu vermerken,\n2. mir eine Aufstellung sämtlicher Konten, Depots, Verträge und Schließfächer der betreuten Person zum Stichtag [DATUM] zu übersenden,\n3. mir die Kontoauszüge ab ‹Datum› zur Verfügung zu stellen und\n4. die gesamte Korrespondenz künftig an meine Büroanschrift zu richten.\n\nFür Rückfragen stehe ich gerne zur Verfügung.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:08","__builtin":true,"name":"Jobcenter – Anzeige der Betreuung","subject":"Betreuung für [NAME], geb. [GEBURTSDATUM] – Anzeige und Bitte um Korrespondenzumstellung","body":"Sehr geehrte Damen und Herren,\n\nhiermit zeige ich an, dass mir das Amtsgericht ‹Name des Gerichts› die rechtliche Betreuung für [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT], u. a. mit den Aufgabenbereichen Vermögenssorge und Vertretung gegenüber Behörden übertragen hat (Az. [AKTENZEICHEN]). Die Bestellungsurkunde füge ich bei.\n\nIch bitte Sie, die Betreuung unter der dortigen Kundennummer ‹Kundennummer/BG-Nummer› zu vermerken und sämtliche Bescheide sowie den Schriftverkehr künftig an meine Büroanschrift zu senden.\n\nZudem bitte ich um Mitteilung des aktuellen Leistungsstands sowie um Übersendung des letzten Bewilligungsbescheids.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:09","__builtin":true,"name":"Sozialamt – Antrag auf Sozialleistungen","subject":"Betreuung für [NAME], geb. [GEBURTSDATUM] – Antrag auf ‹Leistungsart›","body":"Sehr geehrte Damen und Herren,\n\nals rechtlicher Betreuer/rechtliche Betreuerin von [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT] (Az. des Betreuungsgerichts: [AKTENZEICHEN]), beantrage ich für die betreute Person ‹Leistungsart, z. B. Hilfe zur Pflege, Grundsicherung im Alter und bei Erwerbsminderung› ab dem ‹gewünschter Leistungsbeginn›.\n\nDie Bestellungsurkunde füge ich bei. Die zur Prüfung erforderlichen Unterlagen ‹Aufzählung, z. B. Einkommensnachweise, Kontoauszüge, Heimvertrag› reiche ich anbei ein bzw. auf Anforderung nach.\n\nIch bitte um Eingangsbestätigung und um Übersendung des Bescheids an meine Büroanschrift.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:10","__builtin":true,"name":"Rentenversicherung – Anzeige der Betreuung / Auskunft","subject":"Betreuung für [NAME], geb. [GEBURTSDATUM] – Anzeige und Bitte um Auskunft","body":"Sehr geehrte Damen und Herren,\n\nhiermit zeige ich an, dass mir das Amtsgericht ‹Name des Gerichts› die rechtliche Betreuung für [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT], u. a. mit den Aufgabenbereichen Vermögenssorge und Vertretung gegenüber Behörden übertragen hat (Az. [AKTENZEICHEN]). Die Bestellungsurkunde füge ich bei.\n\nDie Versicherungsnummer der betreuten Person lautet: ‹Versicherungsnummer›.\n\nIch bitte Sie, die Betreuung zu vermerken, die Korrespondenz künftig an meine Büroanschrift zu richten und mir eine aktuelle Rentenauskunft bzw. Mitteilung über laufende Leistungen zu übersenden. ‹ggf. ergänzen: Zugleich rege ich eine Kontenklärung an.›\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:11","__builtin":true,"name":"Krankenkasse – Anzeige der Betreuung","subject":"Betreuung für Ihre Versicherte/Ihren Versicherten [NAME], geb. [GEBURTSDATUM] – Anzeige","body":"Sehr geehrte Damen und Herren,\n\nhiermit zeige ich an, dass mir das Amtsgericht ‹Name des Gerichts› die rechtliche Betreuung für Ihre Versicherte/Ihren Versicherten [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT], u. a. mit den Aufgabenbereichen Gesundheitssorge und Vertretung gegenüber Behörden und Sozialversicherungsträgern übertragen hat (Az. [AKTENZEICHEN]). Die Bestellungsurkunde füge ich bei.\n\nDie Versichertennummer lautet: ‹Versichertennummer›.\n\nIch bitte Sie, die Betreuung zu vermerken und sämtliche Korrespondenz künftig an meine Büroanschrift zu richten. Über laufende Anträge oder offene Vorgänge bitte ich um kurze Mitteilung.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:12","__builtin":true,"name":"Pflegekasse – Antrag Pflegegrad / Höherstufung","subject":"Betreuung für [NAME], geb. [GEBURTSDATUM] – Antrag auf ‹Feststellung eines Pflegegrades / Höherstufung des Pflegegrades›","body":"Sehr geehrte Damen und Herren,\n\nals rechtlicher Betreuer/rechtliche Betreuerin von [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT] (Az. des Betreuungsgerichts: [AKTENZEICHEN]), beantrage ich ‹die Feststellung eines Pflegegrades / die Höherstufung des bisherigen Pflegegrades ‹bisheriger Pflegegrad››.\n\nDie Versichertennummer lautet: ‹Versichertennummer›. Die Bestellungsurkunde füge ich bei.\n\nZur Begründung: ‹kurze Darstellung der pflegerischen Situation und der Verschlechterung bzw. des Hilfebedarfs›.\n\nIch bitte um Veranlassung der Begutachtung durch den Medizinischen Dienst und um Terminabstimmung über meine Büroanschrift. ‹ggf. ergänzen: Ansprechperson vor Ort ist ‹Name/Einrichtung/Telefon›.›\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:13","__builtin":true,"name":"Pflegeeinrichtung – Anzeige der Betreuung / Zusammenarbeit","subject":"Betreuung für Ihre Bewohnerin/Ihren Bewohner [NAME], geb. [GEBURTSDATUM] – Anzeige","body":"Sehr geehrte Damen und Herren,\n\nhiermit zeige ich an, dass mir das Amtsgericht ‹Name des Gerichts› die rechtliche Betreuung für Ihre Bewohnerin/Ihren Bewohner [NAME], geb. [GEBURTSDATUM], übertragen hat (Az. [AKTENZEICHEN], Aufgabenbereiche: ‹Aufgabenbereiche, z. B. Gesundheitssorge, Vermögenssorge, Aufenthaltsbestimmung›). Die Bestellungsurkunde füge ich bei.\n\nIch bitte Sie, mich als Ansprechperson zu vermerken, Rechnungen und Schriftverkehr an meine Büroanschrift zu richten und mich über wesentliche Änderungen des Gesundheitszustands oder besondere Vorkommnisse zu informieren.\n\nGerne stimme ich mich mit Ihnen zeitnah persönlich ab; um einen Terminvorschlag bitte ich.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:14","__builtin":true,"name":"Arzt/Klinik – Befundanforderung","subject":"Patient/in [NAME], geb. [GEBURTSDATUM] – Bitte um Befundbericht","body":"Sehr geehrte Damen und Herren,\n\nich bin durch das Amtsgericht ‹Name des Gerichts› zur rechtlichen Betreuung von [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT], u. a. mit dem Aufgabenbereich Gesundheitssorge bestellt worden (Az. [AKTENZEICHEN]). Die Bestellungsurkunde füge ich bei; aufgrund des Aufgabenbereichs Gesundheitssorge bin ich zur Entgegennahme der Gesundheitsdaten der betreuten Person berechtigt. ‹ggf. ergänzen: Eine Schweigepflichtentbindungserklärung liegt zusätzlich als Anlage bei.›\n\nIch bitte um Übersendung eines aktuellen Befundberichts bzw. Arztbriefs, insbesondere zu ‹Fragestellung/Zweck, z. B. Diagnosen, Medikation, Verlauf; benötigt für ‹Anlass, z. B. Antrag bei der Pflegekasse››.\n\nEtwaige Kosten für den Bericht übernehme ich nach Rechnungsstellung an meine Büroanschrift.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:15","__builtin":true,"name":"Vermieter – Kündigung des Mietverhältnisses","subject":"Mietverhältnis [NAME], ‹Anschrift der Mietwohnung› – Kündigung","body":"‹Anrede, z. B. Sehr geehrte Damen und Herren, / Sehr geehrte Frau ... / Sehr geehrter Herr ...›\n\nals rechtlicher Betreuer/rechtliche Betreuerin von [NAME], geb. [GEBURTSDATUM] (Az. des Betreuungsgerichts: [AKTENZEICHEN]), kündige ich das Mietverhältnis über die Wohnung ‹Anschrift der Mietwohnung, ggf. Wohnungsnummer› fristgerecht zum nächstmöglichen Zeitpunkt, hilfsweise zum ‹Datum›.\n\nDie für die Kündigung von Wohnraum erforderliche betreuungsgerichtliche Genehmigung nach § 1833 Abs. 3 BGB ‹liegt als Anlage bei / wurde beantragt und wird nachgereicht›. Die Bestellungsurkunde füge ich ebenfalls bei.\n\nIch bitte um schriftliche Bestätigung der Kündigung unter Angabe des Beendigungszeitpunkts sowie um einen Terminvorschlag für die Wohnungsübergabe. Zudem bitte ich um Mitteilung, auf welches Konto etwaige Guthaben (z. B. Kaution, Betriebskostenabrechnung) zu erstatten sind bzw. um Abrechnung an meine Büroanschrift.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:16","__builtin":true,"name":"Energieversorger – An-/Ummeldung","subject":"Kundin/Kunde [NAME] – ‹Anmeldung / Ummeldung› der Energieversorgung","body":"Sehr geehrte Damen und Herren,\n\nals rechtlicher Betreuer/rechtliche Betreuerin von [NAME], geb. [GEBURTSDATUM] (Az. des Betreuungsgerichts: [AKTENZEICHEN]), melde ich die Energieversorgung ‹an / um› für die Verbrauchsstelle ‹Anschrift der Verbrauchsstelle, falls abweichend von [ANSCHRIFT]›.\n\nZählernummer: ‹Zählernummer›\nZählerstand: ‹Zählerstand› zum ‹Ablesedatum›\n‹Einzugs-/Auszugsdatum›: ‹Datum›\nKundennummer (falls vorhanden): ‹Kundennummer›\n\nDie Bestellungsurkunde füge ich bei. Ich bitte Sie, die Vertrags- und Rechnungskorrespondenz künftig an meine Büroanschrift zu richten und mir den Vertragsbeginn sowie die Abschlagshöhe schriftlich zu bestätigen.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:17","__builtin":true,"name":"Gläubiger/Inkasso – Ratenzahlung/Stundung","subject":"Forderung gegen [NAME], Ihr Zeichen ‹Aktenzeichen des Gläubigers/Inkassos› – Ratenzahlungsangebot","body":"Sehr geehrte Damen und Herren,\n\nich bin rechtlicher Betreuer/rechtliche Betreuerin von [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT] (Az. des Betreuungsgerichts: [AKTENZEICHEN], Aufgabenbereich u. a. Vermögenssorge). Die Bestellungsurkunde füge ich bei.\n\nZu Ihrer Forderung, Ihr Zeichen ‹Aktenzeichen des Gläubigers/Inkassos›, teile ich mit, dass die wirtschaftlichen Verhältnisse der betreuten Person derzeit ‹kurze Darstellung, z. B. Bezug von Grundsicherung, kein pfändbares Einkommen› sind.\n\nIch biete an: ‹monatliche Rate in € ab ‹Datum› / Stundung bis ‹Datum››. Ich bitte um schriftliche Bestätigung der Vereinbarung, um Mitteilung der aktuellen Gesamtforderung (aufgeschlüsselt nach Hauptforderung, Zinsen und Kosten) sowie darum, während der Laufzeit von weiteren Beitreibungsmaßnahmen abzusehen.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:18","__builtin":true,"name":"Vertragskündigung (allgemein, z. B. Abo/Rundfunkbeitrag)","subject":"Vertrag ‹Vertragsbezeichnung›, Kunden-/Beitragsnummer ‹Nummer› – Kündigung","body":"Sehr geehrte Damen und Herren,\n\nals rechtlicher Betreuer/rechtliche Betreuerin von [NAME], geb. [GEBURTSDATUM], wohnhaft [ANSCHRIFT] (Az. des Betreuungsgerichts: [AKTENZEICHEN]), kündige ich den Vertrag ‹Vertragsbezeichnung, z. B. Zeitschriften-Abonnement, Mitgliedschaft, Telekommunikationsvertrag› unter der Kunden-/Beitragsnummer ‹Nummer› fristgerecht zum nächstmöglichen Zeitpunkt.\n\nGrund der Kündigung: ‹optional, z. B. Umzug in eine Pflegeeinrichtung, fehlender Bedarf›. Die Bestellungsurkunde füge ich bei.\n\nIch bitte um schriftliche Bestätigung der Kündigung unter Angabe des Beendigungsdatums an meine Büroanschrift. Etwaige Guthaben bitte ich zu erstatten; die Bankverbindung teile ich auf Anforderung mit.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:19","__builtin":true,"name":"Angehörige – Sachstandsmitteilung","subject":"Betreuung [VORNAME] [NACHNAME] – aktueller Sachstand","body":"‹Anrede, z. B. Sehr geehrte Frau ... / Sehr geehrter Herr ...›,\n\ngerne informiere ich Sie über den aktuellen Stand in der Betreuung von [VORNAME] [NACHNAME]:\n\n‹kurze Sachstandsdarstellung, z. B. gesundheitliche Situation in Grundzügen, Wohnsituation, erledigte und anstehende Angelegenheiten›\n\nBitte haben Sie Verständnis, dass ich Auskünfte nur in dem Umfang erteilen kann, wie es die Wünsche der betreuten Person sowie Schweigepflicht und Datenschutz zulassen.\n\nFür Rückfragen erreichen Sie mich über die bekannten Kontaktdaten.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:20","__builtin":true,"name":"Betreute Person – Terminankündigung Hausbesuch","subject":"Ankündigung meines Besuchs","body":"‹Anrede, z. B. Sehr geehrte Frau / Sehr geehrter Herr› [NACHNAME],\n\nich möchte Sie gerne besuchen und mit Ihnen die aktuellen Angelegenheiten besprechen.\n\nAls Termin schlage ich vor: ‹Datum› um ‹Uhrzeit› bei Ihnen zu Hause ([ANSCHRIFT]).\n\nBesprechen möchte ich insbesondere: ‹Themen, z. B. Post, Finanzen, anstehende Anträge, Ihre Wünsche›.\n\nSollte Ihnen der Termin nicht passen, geben Sie mir bitte kurz Bescheid – wir finden dann einen anderen Termin.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:21","__builtin":true,"name":"Allgemein – Sachstandsanfrage / Erinnerung","subject":"Betreuungssache [NAME], geb. [GEBURTSDATUM] – Erinnerung an ‹Vorgang›, Ihr Zeichen ‹Aktenzeichen der Behörde/Stelle›","body":"Sehr geehrte Damen und Herren,\n\nin der Angelegenheit der von mir rechtlich betreuten Person [NAME], geb. [GEBURTSDATUM] (Az. des Betreuungsgerichts: [AKTENZEICHEN]), nehme ich Bezug auf ‹Vorgang, z. B. meinen Antrag / mein Schreiben› vom ‹Datum des Schreibens›, Ihr Zeichen ‹Aktenzeichen der Behörde/Stelle›.\n\nBislang liegt mir hierzu keine Rückmeldung vor. Ich bitte höflich um Mitteilung des aktuellen Bearbeitungsstands bzw. um Bescheidung bis zum ‹Datum›.\n\nSollte sich unser Schreiben mit Ihrer Antwort überschnitten haben, betrachten Sie diese Erinnerung bitte als gegenstandslos.\n\nMit freundlichen Grüßen","visibility":"public"},{"id":"builtin:22","__builtin":true,"name":"Betreuungsgericht – Übersendung Vermögensverzeichnis","subject":"Betreuungssache [NAME], Az. [AKTENZEICHEN] – Vermögensverzeichnis gemäß § 1835 BGB","body":"Sehr geehrte Damen und Herren,\n\nin der Betreuungssache [NAME], geb. [GEBURTSDATUM], Az. [AKTENZEICHEN], übersende ich anliegend das Vermögensverzeichnis gemäß § 1835 BGB mit Stand vom ‹Stichtag des Verzeichnisses›.\n\nDas Verzeichnis umfasst die zum Stichtag vorhandenen Vermögenswerte und Verbindlichkeiten der betreuten Person nebst Belegen ‹ggf. Anlagen benennen›. Sollten sich nachträglich weitere Vermögenswerte ergeben, werde ich das Verzeichnis unaufgefordert ergänzen.\n\nMit freundlichen Grüßen","visibility":"public"}];
async function loadTemplates(force){
  if(MX.templates&&!force)return MX.templates;
  let server=null;
  try{server=(((await api('/api/mailbox/templates'))||{}).templates)||[]}catch(_e){server=null}
  if(server===null)server=(MX.templates||[]).filter(t=>!t.__builtin);
  MX.templates=MX_BUILTIN_TEMPLATES.concat(server);
  return MX.templates;
}
/* Signatur je Konto (Nutzerentscheidung 28.08.2026): KEINE unsichtbare Rangfolge mehr, sondern
   die am Konto hinterlegte Wahl - Büro-Signatur oder die persönliche des angemeldeten Nutzers.
   Die frühere dritte Stufe (eigener Text am Konto) ist entfallen.
   Bewusst OHNE Rückfall: Wer „Meine Signatur" wählt und keine hinterlegt hat, sendet ohne
   Signatur (so entschieden) - sonst wäre die Wahl nicht wörtlich zu nehmen. Bei der Umstellung
   steht jedes Konto auf „Büro", also trifft das zunächst niemanden.
   Ein gemeinsames büroweites Postfach auf „Meine" lässt jede Person mit IHRER eigenen
   Signatur unterschreiben - die Wahl hängt am Konto, der Text an der Person. */
async function mxSignatureText(accountId){
  const acc=accById(accountId);
  if(acc&&acc.signatureSource==='personal'){
    const p=await loadPrefs();
    return String(p.personalSignature||'');
  }
  return await loadSignature();
}
function mxSigToHtml(v){v=String(v||'');return /<[a-z][\s\S]*>/i.test(v)?v:esc(v).replace(/\n/g,'<br>')}
function mxSigBlock(sig){if(!sig)return '';return '<br><br><span>--&nbsp;</span><br>'+mxSigToHtml(sig)}
/* Kleiner Rich-Text-Editor fuer Signaturen (Konto + persoenlich): grazile Leiste (Fett/Kursiv/
   Unterstrichen/Link/Bild), Feld waechst mit dem Text und ist per Hand in der Hoehe verschiebbar. */
function mxSigEditorHTML(refId,value){
  const b=(cmd,title,icon)=>'<button type="button" class="mx-ib" title="'+title+'" onmousedown="event.preventDefault();window.__mxSig.cmd(\''+refId+'\',\''+cmd+'\')">'+ic(icon)+'</button>';
  const rid=String(refId).replace(/'/g,'&#39;');
  return '<div class="mx-sigwrap">'
    +'<div class="mx-sigbar">'+b('bold','Fett','bold')+b('italic','Kursiv','italic')+b('underline','Unterstrichen','underline')
    +mxFontSelectHTML('mx-sig-font-select','window.__mxSig.remember(\''+rid+'\')','window.__mxSig.font(\''+rid+'\',this.value);this.value=""')
    +'<button type="button" class="mx-ib" title="Link einfügen" onmousedown="event.preventDefault();window.__mxSig.link(\''+refId+'\')">'+ic('link')+'</button>'
    +'<label class="mx-ib" title="Bild einfügen" style="cursor:pointer">'+ic('img')+'<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onchange="window.__mxSig.image(\''+refId+'\',this)"></label>'
    +'</div>'
    +'<div class="mx-sigedit" id="'+refId+'" contenteditable="true">'+mxSigToHtml(value)+'</div></div>';
}
window.__mxSig={
  cmd(id,c){const e2=document.getElementById(id);if(!e2)return;e2.focus();try{document.execCommand(c)}catch(_e){}},
  remember(id){const e2=document.getElementById(id),sel=window.getSelection&&window.getSelection();try{if(e2&&sel&&sel.rangeCount&&e2.contains(sel.getRangeAt(0).commonAncestorContainer))e2.__fontRange=sel.getRangeAt(0).cloneRange();}catch(_e){}},
  restore(id){const e2=document.getElementById(id),sel=window.getSelection&&window.getSelection();try{if(e2&&sel&&e2.__fontRange&&e2.contains(e2.__fontRange.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(e2.__fontRange);}}catch(_e){}return e2;},
  font(id,font){const e2=this.restore(id);if(!e2)return;try{if(window.__richApplyFont)window.__richApplyFont(e2,font);else document.execCommand('fontName',false,font);}catch(_e){}},
  link(id){const e2=document.getElementById(id);if(!e2)return;e2.focus();let url=prompt('Link-Adresse (URL):','https://');if(!url)return;url=url.trim();if(!url)return;if(!/^(https?:|mailto:)/i.test(url))url='https://'+url;try{document.execCommand('createLink',false,url)}catch(_e){}},
  image(id,input){const f=input&&input.files&&input.files[0];if(input)input.value='';if(!f)return;if(f.size>1500000){toast('Bild zu groß (max. ca. 1,5 MB für Signaturen).');return}const rd=new FileReader();rd.onload=()=>{const e2=document.getElementById(id);if(!e2)return;e2.focus();try{document.execCommand('insertImage',false,String(rd.result))}catch(_e){}};rd.readAsDataURL(f)},
  read(id){const e2=document.getElementById(id);if(!e2)return '';const html=e2.innerHTML.replace(/<br>\s*$/i,'').trim();return (e2.textContent||'').trim()||e2.querySelector('img')?html:''}
};
window.__mxSigEditor=mxSigEditorHTML;
/* Platzhalter fuer Vorlagen (Tier 1) aus dem AKTIVEN Fall - unbekannte Marker bleiben stehen. */
function mxFillPlaceholders(text,cdOverride,escVals){
  let cd=cdOverride||null;if(!cd){try{cd=(window.state&&window.state.caseData)||null}catch(_e){}}
  const p=(cd&&cd.person)||{};const care=(cd&&cd.care)||{};
  const heute=new Date(),z=v=>String(v).padStart(2,'0');
  const map={
    'DATUM':z(heute.getDate())+'.'+z(heute.getMonth()+1)+'.'+heute.getFullYear(),
    'VORNAME':p.firstName||'',
    'NACHNAME':p.lastName||'',
    'NAME':[p.firstName,p.lastName].filter(Boolean).join(' '),
    'AKTENZEICHEN':care.fileNumber||'',
    'GEBURTSDATUM':p.birthDate||'',
    'ANSCHRIFT':[[p.street,p.house].filter(Boolean).join(' '),[p.postal,p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  };
  const _ev=escVals?(function(s){return esc(s)}):(function(s){return s});
  return String(text||'').replace(/\[([A-ZÄÖÜ]+)\]/g,(m0,k)=>(map[k]!==undefined&&map[k]!=='')?_ev(map[k]):m0);
}
/* Fall-Kontext des Verfassen-Fensters (Nutzerwunsch: Fallwechsler unter dem Betreff): Label +
   Falldaten des gewaehlten Falls fuer die Platzhalter-Fuellung. */
function mxCaseCtxLabel(c){
  if(c&&c.caseCtx&&c.caseCtx.id)return 'Fall: '+esc(c.caseCtx.label||c.caseCtx.id);
  return 'Büroweit – kein Fallbezug';
}
function mxCaseDataById(id){
  try{
    if(window.__appMode==='online'){const cache=window.__onlineCaseCache;const e=(cache&&cache.get)?cache.get(id):null;return (e&&e.data)||{};}
    return (window.state&&window.state.caseData)||{};
  }catch(_e){return {};}
}
function mxCaseDisplay(c){
  const label=String(c&&c.label||'');
  const raw=String(c&&c.birthDate||'');
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  return label+(m?' (geb. '+m[3]+'.'+m[2]+'.'+m[1]+')':'');
}
async function loadCases(){
  if(MX.cases)return MX.cases;
  const out=[];
  try{
    const cache=window.__onlineCaseCache;
    if(cache&&cache.forEach)cache.forEach((c,id)=>{
      const d=c&&c.data||{},cd=(d.stammdaten&&(d.stammdaten.person||d.stammdaten.care))?d.stammdaten:(d.caseData||d.stammdaten||d||{});
      out.push({id:String(id),label:c.label||String(id),birthDate:String((c&&c.birthDate)||(cd.person&&cd.person.birthDate)||'')});
    });
  }catch(_e){}
  if(!out.length){
    try{(((await api('/api/cases'))||{}).cases||[]).forEach(c=>out.push({id:String(c.id),label:c.name||c.label||String(c.id),birthDate:String(c.birthDate||'')}))}catch(_e){}
  }
  out.sort((a,b)=>String(a.label).localeCompare(String(b.label),'de'));
  MX.cases=out;
  return out;
}

/* =============================== Oeffnen / Grundgeruest =============================== */
window.openMailApp=async function(){
  /* `__adMailDaten` setzt der Außendienst-Handler, wenn ein Postfach mitgereist ist. Die
     Modus-Sperre greift dann nicht: Es gibt zwar keinen Server, aber sehr wohl Nachrichten. */
  if(!MX.demo&&!window.__adMailDaten&&(window.__appMode||'')!=='online'){toast('Das E-Mail-Postfach ist nur im Online-Modus (mit Server) verfügbar.');return}
  el('modalTitle').textContent='E-Mail';
  el('modalBody').innerHTML='<div class="mx-app"><div class="mx-load">Postfächer werden geladen …</div></div>';
  el('modal').classList.remove('hidden');
  MX.open=true;MX.contacts=null;MX.cases=null;
  mxLoadCaseLinks(); /* gespeicherte Fall-Zuordnungen laden (übersteht Neuladen) */
  if(window.Notification&&Notification.permission==='default'&&!MXN.asked){
    MXN.asked=true;
    try{const r=Notification.requestPermission();if(r&&r.catch)r.catch(()=>{})}catch(_e){}
  }
  try{await loadAccounts();try{mxFolderPrefsApply()}catch(_e){}}catch(e){toast(e.message)}
  await loadDrafts();
  loadLabelsDef().catch(()=>{});
  await Promise.all(MX.accounts.map(a=>loadFolders(a.id,true)));
  if(!MX.accounts.length){renderShell();openAccountManager();return}
  const mobileEntry=document.documentElement.classList.contains('mobile-online-active');
  if(mobileEntry){
    MX.cur={scope:'unified',accountId:null,folder:'INBOX'};
    MX.sel=null;MX.msg=null;MX.list.q='';MX.list.filter='';MX.selection.clear();
  }else if(MX.cur.scope==='account'&&!accById(MX.cur.accountId))MX.cur={scope:'unified',accountId:null,folder:'INBOX'};
  renderShell();
  loadList(true);
  mxRestoreMinimized();renderComposeDock(); /* minimierte Editoren aus vorheriger Sitzung zurückholen */
  if(MX.timer)clearInterval(MX.timer);
  MX.timer=setInterval(async()=>{
    if(!document.querySelector('.mx-app')){clearInterval(MX.timer);MX.timer=null;return}
    if(MX.compose||MX.list.loading)return;
    await Promise.all(MX.accounts.map(a=>loadFolders(a.id,true)));
    renderRail();
  },120000);
};
function mxShellHTML(){
  return '<div class="mx-app">'
    +'<div class="mx-rail"><div class="mx-rail-head">'
      +'<button type="button" class="mx-btn pri" onclick="window.__mx.compose()">'+ic('pen')+'Verfassen</button>'
      +'<button type="button" class="mx-ib" title="Aktualisieren" onclick="window.__mx.refresh()">'+ic('refresh')+'</button>'
      +'<button type="button" class="mx-ib" title="Konten verwalten" onclick="window.__mx.accounts()">'+ic('gear')+'</button>'
    +'</div><div class="mx-rail-scroll" id="mxRail"></div></div>'
    +'<div class="mx-list"><div class="mx-list-head">'
      +'<div class="mx-list-title"><h3 id="mxListTitle"></h3><span class="mx-count" id="mxListCount"></span></div>'
      +'<div class="mx-search">'+ic('search')+'<input id="mxSearch" placeholder="Suchen (Betreff, Absender, Text) …" oninput="window.__mx.searchInput(this.value)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();window.__mx.search(this.value)}"><button type="button" class="mx-searchscope" id="mxSearchScope" title="Suchbereich: aktueller Ordner / aktuelles Konto / alle Konten – klicken zum Wechseln" onclick="window.__mx.searchScopeCycle()"></button><button type="button" class="mx-ib" style="width:22px;height:22px" title="Suche leeren" onclick="window.__mx.search(\'\')" id="mxSearchClear" hidden>'+ic('x')+'</button></div>'
    +'<div class="mx-listbar" id="mxListBar"></div>'
    +'<div class="mx-bulkbar" id="mxBulkBar" hidden></div>'
    +'</div><div class="mx-list-scroll" id="mxMsgList"></div></div>'
    +'<div class="mx-read" id="mxRead"></div>'
  +'</div>';
}
function renderShell(){
  el('modalBody').innerHTML=mxShellHTML();
  renderRail();renderList();renderRead();
  const si=el('mxSearch');if(si)si.value=MX.list.q;
  const ssb=el('mxSearchScope');if(ssb)ssb.textContent=mxSearchScopeLabel();
}
function mxClose(){if(MX.timer){clearInterval(MX.timer);MX.timer=null}MX.open=false;MX.pick=null;MX.minimized=[];try{const d=el('mxCompDock');if(d)d.remove()}catch(_e){}}
/* Escape-Stufen im Postfach (Nutzerwunsch): erst Untermenüs bis zur Hauptansicht (Liste) schließen,
   dann erst das Modul. Rückgabe true = ein Untermenü wurde geschlossen (Modul offen lassen);
   false = wir sind auf der Hauptansicht (der Aufrufer schließt dann das Modul). */
window.__mxEsc=function(){
  try{
    /* 1) offenes Auswahl-Popup (Verschieben/Label/Snooze/Mehr/Kontakt/Modul-Formular) */
    if(MX.pick){closePick();return true;}
    /* 2) Ordner anlegen/umbenennen (Inline-Eingabe in der Ordnerleiste) */
    if(MX.newFolderFor){if(window.__mx&&window.__mx.cancelNewFolder)window.__mx.cancelNewFolder();return true;}
    if(MX.renameFor){if(window.__mx&&window.__mx.renameCancel)window.__mx.renameCancel();return true;}
    /* 3) Verfassen-Editor: als Entwurf sichern und zurück zur Liste */
    if(MX.compose){if(window.__mxC&&window.__mxC.minimize)window.__mxC.minimize();return true;}
    /* 4) Konten-Verwaltung (Overlay). Ohne eingerichtetes Konto liegt nichts dahinter -> Modul schließen. */
    const ov=el('mxAccOverlay');
    if(ov){if(!(MX.accounts||[]).length)return false;if(window.__mxA&&window.__mxA.close)window.__mxA.close();else ov.remove();return true;}
  }catch(_e){}
  return false; /* Hauptansicht */
};
if(!window.__mxCloseWrapped){
  window.__mxCloseWrapped=true;
  const prev=window.closeModal;
  window.closeModal=function(){try{mxClose()}catch(_e){}return typeof prev==='function'?prev.apply(this,arguments):undefined};
}

/* =============================== Linke Leiste =============================== */
function unifiedUnseen(){let n=0;MX.accounts.forEach(a=>{const f=findSpecial(a.id,'\\Inbox');if(f)n+=f.unseen||0});return n}
function mxFolderTree(accId,folders,prefs){
  var real=folders.filter(function(f){return !f.virtual&&f.path;});
  // Hierarchie steckt bei IMAP im path (INBOX.Sub), bei Microsoft/Graph aber oft im ANGEZEIGTEN
  // name ("Ordner/Unterordner"), während der path eine opake ID ist. Pro Konto erkennen und danach
  // nisten – so werden Graph-Unterordner korrekt eingerückt, nicht nur ihr Blattname angezeigt.
  function delimOf(f){return f.delimiter||(String(f.path||'').indexOf('/')>=0?'/':(String(f.name||'').indexOf('/')>=0?'/':(String(f.path||'').indexOf('.')>=0?'.':'/')));}
  var nameHier=real.some(function(f){var d=f.delimiter||'/';return String(f.name||'').indexOf(d)>=0&&String(f.path||'').indexOf(d)<0;});
  function fullPath(f){return nameHier?String(f.name||f.path||''):String(f.path||'');}
  var byFull={};real.forEach(function(f){byFull[fullPath(f)]=f;});
  function parentOf(f){var d=delimOf(f);var fp=fullPath(f);var i=fp.lastIndexOf(d);if(i<=0)return null;return byFull[fp.slice(0,i)]||null;}
  var childrenOf={};real.forEach(function(f){var pf=parentOf(f);if(pf){var k=fullPath(pf);(childrenOf[k]=childrenOf[k]||[]).push(f);}});
  var roots=folders.filter(function(f){return f.virtual||!parentOf(f);});
  var sortedRoots=sortFolders(roots,prefs);
  var collapsed=MX.railCollapsedFolder;var rows=[];
  function walk(f,depth){
    var kids=f.path?((childrenOf[fullPath(f)]||[]).slice().sort(function(a,b){
      if((prefs&&prefs.sortMode)!=='alpha'){var oo=(prefs&&Array.isArray(prefs.order))?prefs.order:[];var ia=oo.indexOf(a.path),ib=oo.indexOf(b.path);if(ia<0)ia=1e9;if(ib<0)ib=1e9;if(ia!==ib)return ia-ib;}
      return folderLeafName(a).localeCompare(folderLeafName(b),'de');
    })):[];
    rows.push({f:f,depth:depth,hasChildren:kids.length>0});
    if(kids.length&&!collapsed.has(accId+'|'+f.path))kids.forEach(function(k){walk(k,depth+1);});
  }
  sortedRoots.forEach(function(f){walk(f,0);});
  return rows;
}
function railFolderRow(acc,f,depth,hasChildren){
  depth=depth||0;
  const active=MX.cur.scope==='account'&&MX.cur.accountId===acc.id&&MX.cur.folder===(f.virtual?('@'+f.virtual):f.path);
  const nm=f.virtual?(f.virtual==='drafts'?'Entwürfe':'Postausgang'):folderLeafName(f);
  const iconName=f.virtual?SPECIAL_ICON['@'+f.virtual]:(SPECIAL_ICON[f.specialUse]||'folder');
  const badge=f.virtual?(f.count||0):(f.unseen||0);
  const path=f.virtual?('@'+f.virtual):f.path;
  const draggable=!f.virtual&&!f.specialUse;
  const col=hasChildren&&MX.railCollapsedFolder.has(acc.id+'|'+f.path);
  const chev=hasChildren?('<button type="button" class="mx-fchev" title="'+(col?'Unterordner zeigen':'Unterordner ausblenden')+'" onclick="event.stopPropagation();window.__mx.toggleFolder(\''+eat(acc.id)+'\',this.closest(\'.mx-folder\').dataset.path)">'+ic(col?'chevR':'chevD')+'</button>'):'<span class="mx-fchev-sp"></span>';
  return '<div class="mx-folder'+(active?' act':'')+'" style="padding-left:'+(6+depth*15)+'px" data-acc="'+eat(acc.id)+'" data-path="'+eat(path)+'"'
    +(draggable?' draggable="true"':'')
    +' onclick="window.__mx.go(\''+eat(acc.id)+'\',this.dataset.path)">'
    +chev
    +'<span class="ic">'+ic(iconName)+'</span><span class="nm" title="'+eat(f.virtual?nm:f.path)+'">'+esc(nm)+'</span>'
    +(draggable?'<span class="mx-facts"><button type="button" class="mx-ib" title="Unterordner anlegen" onclick="event.stopPropagation();window.__mx.newSubfolder(\''+eat(acc.id)+'\',this.closest(\'.mx-folder\').dataset.path)">'+ic('folderPlus')+'</button><button type="button" class="mx-ib" title="Ordner umbenennen" onclick="event.stopPropagation();window.__mx.renameFolder(\''+eat(acc.id)+'\',this.closest(\'.mx-folder\').dataset.path)">'+ic('pen')+'</button><button type="button" class="mx-ib" title="Ordner löschen" onclick="event.stopPropagation();window.__mx.deleteFolder(\''+eat(acc.id)+'\',this.closest(\'.mx-folder\').dataset.path)">'+ic('trash')+'</button></span>':'')
    +(badge?'<span class="mx-badge">'+badge+'</span>':'')
  +'</div>';
}
function renderRail(){
  const host=el('mxRail');if(!host)return;
  const uniAct=MX.cur.scope==='unified';
  const uniBadge=unifiedUnseen();
  let h='<div class="mx-unified"><div class="mx-folder'+(uniAct?' act':'')+'" onclick="window.__mx.goUnified()">'
    +'<span class="ic">'+ic('inbox')+'</span><span class="nm">Gesamt-Posteingang</span>'+(uniBadge?'<span class="mx-badge">'+uniBadge+'</span>':'')+'</div></div>';
  MX.accounts.forEach(acc=>{
    const prefs=acc.folderPrefs||{};
    const base=foldersOf(acc.id).slice();
    const virt=[{virtual:'drafts',count:draftsFor(acc.id,'draft').length},{virtual:'outbox',count:draftsFor(acc.id,'outbox').length}];
    const alpha=(prefs.sortMode==='alpha');
    const accCol=MX.railCollapsedAcc.has(acc.id);
    h+='<div class="mx-acc" data-acc="'+eat(acc.id)+'">'
      +'<div class="mx-acc-head'+(accCol?' collapsed':'')+'" draggable="true" data-accdrag="'+eat(acc.id)+'">'
        +'<button type="button" class="mx-acchev" title="'+(accCol?'Konto aufklappen':'Konto zuklappen')+'" onclick="event.stopPropagation();window.__mx.toggleAccCollapse(\''+eat(acc.id)+'\')">'+ic(accCol?'chevR':'chevD')+'</button>'
        +'<button type="button" class="mx-dotbtn" title="Kontofarbe ändern" onclick="event.stopPropagation();window.__mx.pickAccColor(\''+eat(acc.id)+'\',event)"><span class="dot" style="background:'+accColor(acc.id)+'"></span></button>'
        +'<span class="nm" title="'+eat(acc.email||acc.label)+'" onclick="window.__mx.go(\''+eat(acc.id)+'\',\'INBOXDEFAULT\')">'+esc(acc.label||acc.email||'Konto')+'</span>'
        +'<button type="button" class="mx-ib'+(alpha?' act':'')+'" title="'+(alpha?'Alphabetische Sortierung aktiv – klicken für manuelle Reihenfolge (Drag &amp; Drop)':'Alphabetisch sortieren')+'" onclick="window.__mx.toggleAlpha(\''+eat(acc.id)+'\')">'+ic('alpha')+'</button>'
        +'<button type="button" class="mx-ib" title="Neuen Ordner anlegen" onclick="window.__mx.newFolder(\''+eat(acc.id)+'\')">'+ic('folderPlus')+'</button>'
      +'</div>';
    if(!accCol){
    if(MX.newFolderFor&&MX.newFolderFor.acc===acc.id&&!MX.newFolderFor.parent){
      h+='<div class="mx-newfolder"><input id="mxNewFolderInput" placeholder="Ordnername" onkeydown="if(event.key===\'Enter\')window.__mx.createFolder(\''+eat(acc.id)+'\',this.value);if(event.key===\'Escape\'){event.stopPropagation();window.__mx.cancelNewFolder()}">'
        +'<button type="button" class="mx-ib" title="Anlegen" onclick="window.__mx.createFolder(\''+eat(acc.id)+'\',document.getElementById(\'mxNewFolderInput\').value)">'+ic('plus')+'</button></div>';
    }
    mxFolderTree(acc.id,base.concat(virt),prefs).forEach(node=>{
      const f=node.f;
      if(MX.renameFor&&MX.renameFor.acc===acc.id&&!f.virtual&&f.path===MX.renameFor.path){
        h+='<div class="mx-newfolder"><input id="mxRenameInput" value="'+eat(MX.renameFor.current)+'" onkeydown="if(event.key===\'Enter\')window.__mx.renameCommit(\''+eat(acc.id)+'\',\''+eat(f.path)+'\',this.value);if(event.key===\'Escape\'){event.stopPropagation();window.__mx.renameCancel()}">'
          +'<button type="button" class="mx-ib" title="Umbenennen" onclick="window.__mx.renameCommit(\''+eat(acc.id)+'\',\''+eat(f.path)+'\',document.getElementById(\'mxRenameInput\').value)">'+ic('pen')+'</button></div>';
      }else h+=railFolderRow(acc,f,node.depth,node.hasChildren);
      if(MX.newFolderFor&&MX.newFolderFor.acc===acc.id&&MX.newFolderFor.parent&&MX.newFolderFor.parent===f.path){
        h+='<div class="mx-newfolder" style="padding-left:'+(6+(node.depth+1)*15)+'px"><input id="mxNewFolderInput" placeholder="Unterordner-Name" onkeydown="if(event.key===\'Enter\')window.__mx.createFolder(\''+eat(acc.id)+'\',this.value);if(event.key===\'Escape\'){event.stopPropagation();window.__mx.cancelNewFolder()}">'
          +'<button type="button" class="mx-ib" title="Anlegen" onclick="window.__mx.createFolder(\''+eat(acc.id)+'\',document.getElementById(\'mxNewFolderInput\').value)">'+ic('plus')+'</button></div>';
      }
    });
    }
    h+='</div>';
  });
  host.innerHTML=h;
  if(MX.newFolderFor){const i=el('mxNewFolderInput');if(i)i.focus()}
  if(MX.renameFor){const i=el('mxRenameInput');if(i){i.focus();try{i.select()}catch(_e){}}}
  installRailDnd(host);
}
/* Drag&Drop: eigene Ordner innerhalb eines Kontos umsortieren (manueller Modus), Konten-Bloecke
   untereinander umsortieren. */
function installRailDnd(host){
  let dragFolder=null,dragAcc=null;
  /* Mail-Drop auf echte Ordner (R2): nur Ordner des passenden Kontos, keine virtuellen. */
  host.querySelectorAll('.mx-folder').forEach(n=>{
    const path=n.dataset.path||'';
    if(!path||path.startsWith('@'))return;
    n.addEventListener('dragover',e=>{
      if(MX.dragMail&&MX.dragMail.items.some(it=>it.acc===n.dataset.acc)){e.preventDefault();n.classList.add('dragover')}
    });
    n.addEventListener('dragleave',()=>{if(MX.dragMail)n.classList.remove('dragover')});
    n.addEventListener('drop',async e=>{
      if(!MX.dragMail)return;
      e.preventDefault();n.classList.remove('dragover');
      const items=MX.dragMail.items;MX.dragMail=null;
      await window.__mx.moveMany(items,n.dataset.acc,n.dataset.path);
    });
  });
  host.querySelectorAll('.mx-folder[draggable=true]').forEach(n=>{
    n.addEventListener('dragstart',e=>{dragFolder={acc:n.dataset.acc,path:n.dataset.path};try{e.dataTransfer.effectAllowed='move'}catch(_e){}});
    n.addEventListener('dragover',e=>{
      if(!dragFolder||dragFolder.acc!==n.dataset.acc||dragFolder.path===n.dataset.path)return;
      e.preventDefault();
      const r=n.getBoundingClientRect();const rel=(e.clientY-r.top)/(r.height||1);
      n.classList.remove('drop-before','drop-into','drop-after');
      n.classList.add(rel<0.28?'drop-before':(rel>0.72?'drop-after':'drop-into'));
    });
    n.addEventListener('dragleave',()=>n.classList.remove('drop-before','drop-into','drop-after'));
    n.addEventListener('drop',e=>{
      e.preventDefault();
      const r=n.getBoundingClientRect();const rel=(e.clientY-r.top)/(r.height||1);
      n.classList.remove('drop-before','drop-into','drop-after');
      if(dragFolder&&dragFolder.acc===n.dataset.acc&&dragFolder.path!==n.dataset.path){
        const mode=rel<0.28?'before':(rel>0.72?'after':'into');
        if(mode==='into')window.__mx.moveFolder(dragFolder.acc,dragFolder.path,n.dataset.path);
        else window.__mx.reorderFolder(dragFolder.acc,dragFolder.path,n.dataset.path,mode);
      }
      dragFolder=null;
    });
  });
  host.querySelectorAll('.mx-acc-head[draggable=true]').forEach(n=>{
    n.addEventListener('dragstart',e=>{dragAcc=n.dataset.accdrag;try{e.dataTransfer.effectAllowed='move'}catch(_e){}});
    n.addEventListener('dragover',e=>{
      if(dragFolder&&dragFolder.acc===n.dataset.accdrag){e.preventDefault();n.classList.add('dragover');return}
      if(dragAcc&&dragAcc!==n.dataset.accdrag){e.preventDefault();n.classList.add('dragover')}
    });
    n.addEventListener('dragleave',()=>n.classList.remove('dragover'));
    n.addEventListener('drop',e=>{
      e.preventDefault();n.classList.remove('dragover');
      if(dragFolder&&dragFolder.acc===n.dataset.accdrag){window.__mx.moveFolder(dragFolder.acc,dragFolder.path,'');dragFolder=null;return}
      if(!dragAcc||dragAcc===n.dataset.accdrag)return;
      window.__mx.reorderAccount(dragAcc,n.dataset.accdrag);
      dragAcc=null;
    });
  });
}

/* =============================== Mittlere Spalte =============================== */
function listTitle(){
  if(MX.cur.scope==='unified')return {t:'Gesamt-Posteingang',c:MX.list.total};
  const acc=accById(MX.cur.accountId)||{};
  if(MX.cur.folder==='@drafts')return {t:'Entwürfe · '+(acc.label||''),c:MX.list.total};
  if(MX.cur.folder==='@outbox')return {t:'Postausgang · '+(acc.label||''),c:MX.list.total};
  const f=foldersOf(MX.cur.accountId).find(x=>x.path===MX.cur.folder);
  return {t:(f?folderDisplayName(f):MX.cur.folder)+' · '+(acc.label||''),c:MX.list.total};
}
function renderListBar(){
  const bar=el('mxListBar');if(!bar)return;
  const f=MX.list.filter,so=MX.list.sort;
  const chip=(key,icon,label,title)=>'<button type="button" class="mx-fchip'+(f===key?' act':'')+'" title="'+title+'" onclick="window.__mx.filter(\''+key+'\')">'+(icon?ic(icon):'')+'<span>'+label+'</span></button>';
  const advN=mxAdvActiveCount();
  bar.innerHTML='<div class="mx-fchips mx-fchips-quick">'
    +chip('','inbox','Alle','Alle Nachrichten')
    +chip('unseen','mailUnread','Ungelesen','Nur ungelesene')
    +chip('flagged','star','Stern','Nur mit Stern')
    +chip('attach','clip','Anhang','Nur mit Anhang')
    +'</div>'
    +'<div class="mx-fchips mx-fchips-tools">'
    +'<button type="button" class="mx-fchip'+(MX.list.advOpen||advN?' act':'')+'" title="Weitere Filter (Konto, Fall, Priorität, Label, Absender, Schlagwort)" onclick="window.__mx.advToggle()">'+ic('filter')+'<span>Filter'+(advN?' · '+advN:'')+'</span></button>'
    +'<button type="button" class="mx-fchip'+(MX.list.threads?' act':'')+'" title="Unterhaltungen gruppieren (gleicher Betreff)" onclick="window.__mx.toggleThreads()">'+ic('replyAll')+'<span>Unterhaltungen</span></button>'
    +'<span class="mx-sortwrap"><select class="mx-sortsel" title="Sortierung" onchange="window.__mx.sort(this.value)">'
    +'<option value="date"'+(so==='date'?' selected':'')+'>Neueste zuerst</option>'
    +'<option value="from"'+(so==='from'?' selected':'')+'>Nach Absender</option>'
    +'<option value="subject"'+(so==='subject'?' selected':'')+'>Nach Betreff</option>'
    +'</select>'+ic('chevD')+'</span></div>'
    +(MX.list.advOpen?mxAdvPanelHTML():'');
}
function mxAdvPanelHTML(){
  const a=MX.list.adv;
  const accOpts='<option value="">Alle Konten</option>'+MX.accounts.map(x=>'<option value="'+eat(x.id)+'"'+(a.acc===x.id?' selected':'')+'>'+esc(x.label||x.email||x.id)+'</option>').join('');
  const caseOpts='<option value="">Alle Fälle</option>'+(MX.cases||[]).map(k=>'<option value="'+eat(k.id)+'"'+(String(a.caseId)===String(k.id)?' selected':'')+'>'+esc(mxCaseDisplay(k))+'</option>').join('');
  const lblOpts='<option value="0">Alle Labels</option>'+[1,2,3,4,5,6].map(sl=>'<option value="'+sl+'"'+(Number(a.label)===sl?' selected':'')+'>'+esc(mxLabelName(sl))+'</option>').join('');
  return '<div class="mx-advpanel">'
    +'<div><label>Konto</label><select onchange="window.__mx.adv(\'acc\',this.value)">'+accOpts+'</select></div>'
    +'<div><label>Ordner</label><select onchange="if(this.value){const p=this.value.split(\'||\');window.__mx.go(p[0],p[1])}"><option value="">'+(MX.cur.scope==='unified'?'Gesamt-Posteingang':'Aktueller Ordner')+'</option>'
      +MX.accounts.map(x=>foldersOf(x.id).filter(fo=>!String(fo.path).startsWith('@')).map(fo=>'<option value="'+eat(x.id)+'||'+eat(fo.path)+'">'+esc((x.label||'')+' · '+folderDisplayName(fo))+'</option>').join('')).join('')+'</select></div>'
    +'<div><label>Fall (Absender-Zuordnung)</label><select onchange="window.__mx.adv(\'caseId\',this.value)">'+caseOpts+'</select></div>'
    +'<div><label>Priorität</label><select onchange="window.__mx.adv(\'prio\',this.value)"><option value=""'+(a.prio===''?' selected':'')+'>Alle</option><option value="high"'+(a.prio==='high'?' selected':'')+'>Hoch</option><option value="normal"'+(a.prio==='normal'?' selected':'')+'>Normal</option><option value="low"'+(a.prio==='low'?' selected':'')+'>Niedrig</option></select></div>'
    +'<div><label>Label</label><select onchange="window.__mx.adv(\'label\',this.value)">'+lblOpts+'</select></div>'
    +'<div><label>Absender enthält</label><input value="'+eat(a.from)+'" placeholder="Name oder Adresse" oninput="window.__mx.adv(\'from\',this.value)"></div>'
    +'<div><label>Schlagwort im Betreff</label><input value="'+eat(a.word)+'" placeholder="z. B. Bescheid" oninput="window.__mx.adv(\'word\',this.value)"></div>'
    +'<div style="display:flex;align-items:flex-end"><button type="button" class="mx-btn" onclick="window.__mx.advReset()">Filter zurücksetzen</button></div>'
    +'</div>';
}
function mxSearchScopeLabel(){return ({folder:'Ordner',account:'Konto',global:'Global'})[MX.list.searchScope||'folder']||'Ordner';}
/* Bereichs-Suche (Nutzerwunsch): über mehrere Ordner/Konten. Fan-out über die Server-Suche je
   Ordner, begrenzt auf 40 Ordner (Rest wird gemeldet), Ergebnis nach Datum gemischt + gekappt. */
async function mxScopedSearch(q,limit){
  const scope=MX.list.searchScope;
  let accs;
  if(scope==='global')accs=MX.accounts.slice();
  else{const accId=MX.cur.scope==='account'?MX.cur.accountId:null;accs=accId?MX.accounts.filter(a=>a.id===accId):MX.accounts.slice();}
  let tasks=[];
  accs.forEach(a=>{foldersOf(a.id).forEach(f=>{if(f.virtual)return;const p=String(f.path||'');if(!p||p.startsWith('@'))return;tasks.push({acc:a,folder:p});});});
  let truncated=0;if(tasks.length>40){truncated=tasks.length-40;tasks=tasks.slice(0,40);}
  const per=Math.max(10,Math.ceil((limit||40)/Math.max(1,Math.min(tasks.length,8))));
  const parts=await Promise.all(tasks.map(async t=>{try{const d=await api('/api/mailbox/accounts/'+encodeURIComponent(t.acc.id)+'/messages?folder='+encodeURIComponent(t.folder)+'&offset=0&limit='+per+'&q='+encodeURIComponent(q));return {acc:t.acc,folder:t.folder,d};}catch(_e){return {acc:t.acc,folder:t.folder,d:{total:0,messages:[]}};}}));
  let msgs=[],total=0;
  parts.forEach(p=>{total+=p.d.total||0;(p.d.messages||[]).forEach(m=>msgs.push(Object.assign({__acc:p.acc.id,__folder:p.folder},m)));});
  msgs.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  if(msgs.length>(limit||40))msgs=msgs.slice(0,limit||40);
  if(truncated&&typeof toast==='function')toast('Suche über '+tasks.length+' Ordner (weitere '+truncated+' ausgelassen).');
  return {messages:msgs,total};
}
function renderBulkBar(){
  const bar=el('mxBulkBar');if(!bar)return;
  const n=MX.selection.size;
  const inJunk=(MX.cur.scope==='account'&&mxIsJunk(MX.cur.accountId,MX.cur.folder));
  const hasMsgs=(MX.list.messages||[]).some(m=>!m.__draft);
  bar.hidden=!hasMsgs;
  if(!hasMsgs){bar.innerHTML='';return}
  bar.innerHTML='<div class="mx-bulk-top"><b>'+n+' ausgewählt</b>'
    +'<button type="button" class="mx-txtlink" onclick="window.__mx.selAll()">Alle auswählen</button><span class="dotsep">·</span>'
    +'<button type="button" class="mx-txtlink" onclick="window.__mx.selNone()">Alle abwählen</button>'
    +'<span class="sp"></span>'
    +(n?'<button type="button" class="mx-ib" title="Auswahl aufheben" onclick="window.__mx.selClear()">'+ic('x')+'</button>':'')
    +'</div>'
    +(n?('<div class="mx-bulk-actions">'
      +'<button type="button" class="mx-btn" onclick="window.__mx.bulk(\'seen\')">Gelesen</button>'
      +'<button type="button" class="mx-btn" onclick="window.__mx.bulk(\'unseen\')">Ungelesen</button>'
      +'<button type="button" class="mx-btn" onclick="window.__mx.bulkMovePick(event)">Verschieben</button>'
      +'<button type="button" class="mx-btn" onclick="window.__mx.bulk(\''+(inJunk?'unjunk':'junk')+'\')">'+(inJunk?'Kein Spam':'Spam')+'</button>'
      +'<button type="button" class="mx-btn" onclick="window.__mx.bulk(\'archive\')">Archivieren</button>'
      +'<button type="button" class="mx-btn danger" onclick="window.__mx.bulk(\'delete\')">Löschen</button>'
      +'</div>'):'');
}
function mxMsgRowHTML(m,opts){
  const o=opts||{};
  const active=MX.sel&&String(MX.sel.uid)===String(m.uid)&&MX.sel.__acc===m.__acc;
  const key=mxSelKey(m);
  const checked=MX.selection.has(key);
  const dot=MX.cur.scope==='unified'?'<span class="accdot" title="'+eat((accById(m.__acc)||{}).label||'')+'" style="background:'+accColor(m.__acc)+'"></span>':'';
  const labels=mxMsgLabels(m).map(sl=>'<span class="mx-lbl" title="'+eat(mxLabelName(sl))+'" style="background:'+MX_LABEL_COLORS[sl-1]+'"></span>').join('');
  return '<div class="mx-msg'+(m.seen?'':' unseen')+(active?' act':'')+(o.sub?' thread-sub':'')+'" data-uid="'+eat(m.uid)+'" data-acc="'+eat(m.__acc||'')+'"'
    +(m.__draft?'':' draggable="true"')
    +' onclick="window.__mx.openMsg(this.dataset.acc,this.dataset.uid)" ondblclick="window.__mx.rowDbl(event,this.dataset.acc,this.dataset.uid)">'
    +(m.__draft?'':'<input type="checkbox" class="mx-chk"'+(checked?' checked':'')+' onclick="event.stopPropagation();window.__mx.selToggle(\''+eat(key)+'\',this.checked)">')
    +dot
    +'<div class="body"><div class="l1"><span class="from">'+esc(addrLabel(m.from)||'(unbekannt)')+'</span>'
    +labels
    +(m.priority==='high'?'<span class="mx-prio hi" title="Hohe Priorität">'+ic('prioHigh')+'</span>':(m.priority==='low'?'<span class="mx-prio lo" title="Niedrige Priorität">'+ic('prioLow')+'</span>':''))
    +(m.hasAttachments?'<span class="clip">'+ic('clip')+'</span>':'')
    +(o.count>1?'<span class="mx-badge" title="Nachrichten in dieser Unterhaltung">'+o.count+'</span>':'')
    +'<span class="date">'+esc(fmtWhen(m.date))+'</span></div>'
    +'<div class="l2"><span class="subj">'+esc(m.subject||'(ohne Betreff)')+'</span>'
    +(m.__draft?'':'<button type="button" class="mx-star'+(m.flagged?' on':'')+'" title="'+(m.flagged?'Markierung entfernen':'Mit Stern markieren')+'" onclick="event.stopPropagation();window.__mx.star(\''+eat(m.__acc||'')+'\',\''+eat(m.uid)+'\')">'+ic('star',m.flagged)+'</button>')
    +'</div>'+(mxMobileActive()?'<div class="mx-mobile-message-context">'+esc([(accById(m.__acc)||{}).label,(mxFiledCase(m)||mxMatchCase(m.from&&m.from.address)||{}).caseLabel||'',m.preview||''].filter(Boolean).join(' · '))+'</div>':'')+'</div></div>';
}
function renderListOnly(){
  const bar=el('mxListBar');
  if(bar){
    /* nur den Filter-Zähler im Chip aktualisieren */
    const n=mxAdvActiveCount();
    const b=bar.querySelector&&bar.querySelector('.mx-fchip .mx-advn');
    if(b)b.textContent=n?(' · '+n):'';
  }
  renderListCore();
}
function renderList(){
  renderListBar();renderBulkBar();
  renderListCore();
}
function renderListCore(){
  const host=el('mxMsgList');if(!host)return;
  const ti=listTitle();
  const tEl=el('mxListTitle');if(tEl)tEl.textContent=ti.t;
  const cEl=el('mxListCount');if(cEl)cEl.textContent=ti.c?String(ti.c)+' Nachricht'+(ti.c===1?'':'en'):'';
  const clr=el('mxSearchClear');if(clr)clr.hidden=!MX.list.q;
  if(MX.list.loading&&!MX.list.messages.length){host.innerHTML='<div class="mx-load">Wird geladen …</div>';return}
  const vis=mxVisibleMessages();
  if(!vis.length){host.innerHTML='<div class="mx-empty">'+(MX.list.q?'Keine Treffer für „'+esc(MX.list.q)+'".':(MX.list.filter?'Keine Nachrichten für diesen Filter.':'Keine Nachrichten in diesem Ordner.'))+'</div>';return}
  let h='';
  const isDraftView=MX.cur.folder==='@drafts'||MX.cur.folder==='@outbox';
  if(MX.list.threads&&!isDraftView&&MX.list.sort==='date'){
    /* Unterhaltungen: nach normalisiertem Betreff gruppiert, neueste vertritt die Gruppe. */
    const groups=new Map();
    vis.forEach(m=>{const k=mxThreadKey(m);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(m)});
    for(const [k,msgs] of groups){
      h+=mxMsgRowHTML(msgs[0],{count:msgs.length});
      if(msgs.length>1&&MX.expandedThreads.has(k)){
        msgs.slice(1).forEach(m=>{h+=mxMsgRowHTML(m,{sub:true})});
        h+='<button type="button" class="mx-btn mx-threadtoggle" onclick="window.__mx.thread(\''+eat(k)+'\',false)">Unterhaltung einklappen</button>';
      }else if(msgs.length>1){
        h+='<button type="button" class="mx-btn mx-threadtoggle" onclick="window.__mx.thread(\''+eat(k)+'\',true)">'+(msgs.length-1)+' weitere anzeigen</button>';
      }
    }
  }else{
    vis.forEach(m=>{h+=mxMsgRowHTML(m,{})});
  }
  if(!MX.list.q&&!isDraftView&&MX.list.messages.length<MX.list.total){
    h+='<button type="button" class="mx-btn mx-more" onclick="window.__mx.more()">'+(MX.list.loading?'Wird geladen …':'Weitere Nachrichten laden')+'</button>';
  }
  host.innerHTML=h;
  installMsgDnd(host);
}
/* Mails per Drag&Drop auf Ordner ziehen (R2): gezogen wird die Zeile bzw. die ganze Auswahl. */
function installMsgDnd(host){
  host.querySelectorAll('.mx-msg[draggable=true]').forEach(n=>{
    n.addEventListener('dragstart',e=>{
      const key=(n.dataset.acc||'')+'|'+n.dataset.uid;
      const keys=MX.selection.has(key)?[...MX.selection]:[key];
      MX.dragMail={items:keys.map(k=>{const i=k.indexOf('|');return {acc:k.slice(0,i),uid:k.slice(i+1)}})};
      try{e.dataTransfer.effectAllowed='move'}catch(_e){}
    });
    n.addEventListener('dragend',()=>{MX.dragMail=null});
  });
}

/* =============================== Lesebereich/* =============================== Lesebereich =============================== */
/* Tier 3: Absender einer eingehenden Mail einem Fall zuordnen (aktiver Fall + Online-Fallcache). */
function mxMatchCase(address){
  const addr=String(address||'').toLowerCase().trim();
  if(!addr)return null;
  const nameOf=c=>{const n=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();return n||c.institution||c.email||''};
  try{
    const st=window.state;
    if(st&&st.caseData&&Array.isArray(st.caseData.contacts)&&typeof window.caseIdentityOf==='function'){
      const hit=st.caseData.contacts.find(k=>k&&String(k.email||'').toLowerCase()===addr);
      const id=window.caseIdentityOf(st);
      if(hit&&id)return {caseId:String(id),caseLabel:(typeof fullName==='function'?fullName():'')||'Aktueller Fall',contact:nameOf(hit)};
    }
  }catch(_e){}
  try{
    const cache=window.__onlineCaseCache;
    const hits=[];
    if(cache&&cache.forEach)cache.forEach((c,id)=>{
      const cd=c&&c.data;
      if(!cd||!Array.isArray(cd.contacts))return;
      const hit=cd.contacts.find(k=>k&&String(k.email||'').toLowerCase()===addr);
      if(hit)hits.push({caseId:String(id),caseLabel:c.label||String(id),contact:nameOf(hit)});
    });
    if(hits.length===1)return hits[0];
  }catch(_e){}
  return null;
}
/* Manuelle Fall-Zuordnung einer Mail (Nutzerwunsch: „In Falldokumentation ablegen" soll die
   Zuordnung merken, damit der Fall-Filter sie findet). Sitzungspersistent in MX.caseFiled,
   verschlüsselt über Message-ID (stabil auch bei Ordnerwechsel) bzw. UID. Der permanente
   Doku-Eintrag wird davon unberührt weiter serverseitig gespeichert. */
function mxMsgKey(m){return (m.__acc||'')+'|'+(m.messageId||m.uid||'');}
function mxFiledCase(m){try{return MX.caseFiled[mxMsgKey(m)]||null;}catch(_e){return null;}}
/* Persistenz der Fall-Zuordnung (Nutzerwunsch: übersteht Neuladen). Büroweit in office_json
   'mailx_case_links' (Server-DB) – wandert dadurch auch in die Büroorganisation-JSON-Sicherung mit.
   Nur online (der Server führt die gemeinsame Ablage); lokal bleibt die Zuordnung sitzungsweit. */
function mxSaveCaseLinks(){
  try{
    if((window.__appMode||'')!=='online')return;
    if(MX.__caseLinkTimer)clearTimeout(MX.__caseLinkTimer);
    MX.__caseLinkTimer=setTimeout(function(){
      fetch('/api/office-json/mailx_case_links',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:MX.caseFiled||{}})}).catch(function(){});
    },800);
  }catch(_e){}
}
function mxLoadCaseLinks(){
  try{
    if((window.__appMode||'')!=='online')return;
    fetch('/api/office-json/mailx_case_links',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{
      if(d&&d.data&&typeof d.data==='object'){MX.caseFiled=Object.assign({},d.data,MX.caseFiled);try{renderList();renderRead();}catch(_e){}}
    }).catch(function(){});
  }catch(_e){}
}
function mxSetFiledCase(m,caseId,caseLabel,contactLink){try{if(!m||!caseId)return;MX.caseFiled[mxMsgKey(m)]={...(contactLink?{contactLink}:{}),caseId:String(caseId),caseLabel:caseLabel||String(caseId),accountId:String(m.__acc||''),folder:String(m.__folder||''),uid:String(m.uid||''),messageId:String(m.messageId||'')};mxSaveCaseLinks();}catch(_e){}}
function mxCaseBarHTML(m){
  const filed=mxFiledCase(m);
  if(m.__dokuDone||filed)return '<div class="mx-casebar done">'+ic('book')+' In Falldokumentation abgelegt: <b>'+esc(m.__dokuDone||(filed&&filed.caseLabel))+'</b></div>';
  const match=mxMatchCase(m.from&&m.from.address);
  if(match)return '<div class="mx-casebar">'+ic('book')+' Absender zugeordnet: <b>'+esc(match.caseLabel)+'</b>'
    +(match.contact?' <span class="mx-count">('+esc(match.contact)+')</span>':'')
    +'<span class="sp"></span><button type="button" class="mx-btn" onclick="window.__mx.dokuFile(\''+eat(match.caseId)+'\')">In Falldokumentation ablegen</button></div>';
  const cases=MX.cases||[];
  if(!cases.length){loadCases().then(()=>{if(MX.msg===m)renderRead()});return ''}
  return '<div class="mx-casebar"><span style="display:inline-flex;align-items:center;gap:6px">'+ic('book')+' Zu Fall zuordnen:</span>'
    +'<select id="mxCaseFileSel">'+cases.map(k=>'<option value="'+eat(k.id)+'">'+esc(mxCaseDisplay(k))+'</option>').join('')+'</select>'
    +'<button type="button" class="mx-btn" onclick="window.__mx.dokuFile(document.getElementById(\'mxCaseFileSel\').value)">In Falldokumentation ablegen</button><span class="sp"></span></div>';
}
function findListMsg(accId,uid){return MX.list.messages.find(m=>String(m.uid)===String(uid)&&(m.__acc||'')===(accId||''))||null}
/* Kontakt aus dem Adressverzeichnis (Nutzerwunsch): Absender per Klick auf die Initialen. */
function mxContactFind(email){
  const addr=String(email||'').toLowerCase().trim();if(!addr)return null;
  /* Im Demo-Postfach gibt es keinen Server – dort im Demo-Ablage nachsehen, damit ein soeben
     angelegter/ergänzter Kontakt gefunden wird (übersteht bewusst kein Neuladen). */
  try{if(MX.demo&&Array.isArray(MX.demoContacts)){const hit=MX.demoContacts.find(c=>c&&String(c.email||'').toLowerCase()===addr);if(hit)return {c:hit,scope:'buero'};}}catch(_e){}
  try{const cs=(window.state&&window.state.caseData&&window.state.caseData.contacts)||[];const hit=cs.find(c=>c&&String(c.email||'').toLowerCase()===addr);if(hit)return {c:hit,scope:'case'};}catch(_e){}
  try{if(typeof window.__baWideRows==='function'){const rows=window.__baWideRows()||[];const hit=rows.find(c=>c&&String(c.email||'').toLowerCase()===addr);if(hit)return {c:hit,scope:'buero'};}}catch(_e){}
  return null;
}
/* Demo-Kontaktablage: fügt hinzu/aktualisiert nach E-Mail (nur MX.demo, in-memory). */
function mxDemoAddContact(c){
  try{if(!MX.demoContacts)MX.demoContacts=[];const addr=String(c&&c.email||'').toLowerCase().trim();
    const i=addr?MX.demoContacts.findIndex(x=>String(x.email||'').toLowerCase()===addr):-1;
    if(i>=0)MX.demoContacts[i]=Object.assign({},MX.demoContacts[i],c);else MX.demoContacts.push(Object.assign({},c));
  }catch(_e){}
}
/* Nach dem Einschieben eines höheren Formulars die Popup-Position neu einklemmen, damit
   die untere Kante (z. B. „Kontakt anlegen") im sichtbaren Bereich bleibt statt abgeschnitten. */
function mxClampPick(wrap){
  if(!wrap)return;
  setTimeout(()=>{try{
    const vh=window.innerHeight||800,vw=window.innerWidth||1200;
    const ph=wrap.offsetHeight||0,pw=wrap.offsetWidth||308;
    let top=parseFloat(wrap.style.top)||8,left=parseFloat(wrap.style.left)||8;
    if(top+ph>vh-8)top=vh-ph-8;
    wrap.style.top=Math.max(8,top)+'px';
    wrap.style.left=Math.max(8,Math.min(left,vw-pw-8))+'px';
  }catch(_e){}},0);
}
function mxContactFormNew(wrap,email,first,last){
  const host=wrap.querySelector('#mxContactForm');if(!host)return;
  try{if(typeof baComboReg==='function')baComboReg();if(window.__suggestionRegistry&&typeof window.__suggestionRegistry.apply==='function')window.__suggestionRegistry.apply();}catch(_e){}
  const inS='width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:7px;padding:5px 8px;font-size:12.5px;margin:0';
  host.innerHTML='<div style="border-top:1px solid #eef2f6;padding:9px 11px;display:grid;grid-template-columns:1fr 1fr;gap:7px">'
    +'<div style="grid-column:1/-1"><input id="mxcInst" placeholder="Institution/Behörde" data-combo="ba_institution" autocomplete="off" style="'+inS+'"></div>'
    +'<div><input id="mxcSal" placeholder="Anrede" data-combo="ba_salutation" autocomplete="off" style="'+inS+'"></div>'
    +'<div><input id="mxcRole" placeholder="Rolle" data-combo="ba_role" autocomplete="off" style="'+inS+'"></div>'
    +'<div><input id="mxcFirst" placeholder="Vorname" value="'+eat(first||'')+'" style="'+inS+'"></div>'
    +'<div><input id="mxcLast" placeholder="Nachname" value="'+eat(last||'')+'" style="'+inS+'"></div>'
    +'<div style="grid-column:1/-1"><input id="mxcPhone" placeholder="Telefon" style="'+inS+'"></div>'
    +'<div style="grid-column:1/-1"><input id="mxcEmail" value="'+eat(email||'')+'" style="'+inS+'"></div>'
    +'<div style="grid-column:1/-1"><button type="button" class="mx-btn pri" data-act="savenew" style="width:100%">Kontakt anlegen</button></div>'
    +'</div>';
  const f=wrap.querySelector('#mxcInst');if(f)setTimeout(()=>{try{f.focus()}catch(_e){}},0);
  mxClampPick(wrap);
}
function mxContactFormAdd(wrap,email){
  const host=wrap.querySelector('#mxContactForm');if(!host)return;
  let rows=[];try{rows=(typeof window.__baWideRows==='function'?window.__baWideRows():[]).filter(r=>r&&r.__buero&&r.id);}catch(_e){}
  if(!rows.length){host.innerHTML='<div style="border-top:1px solid #eef2f6;padding:10px 11px;font-size:12px;color:var(--muted)">Keine büroweiten Kontakte vorhanden – lege den Kontakt über „Neu“ an.</div>';return;}
  const opts=rows.map((r,i)=>'<option value="'+i+'">'+esc([r.salutation,r.firstName,r.lastName].filter(Boolean).join(' ')||r.institution||r.email||('Kontakt '+(i+1)))+'</option>').join('');
  host.innerHTML='<div style="border-top:1px solid #eef2f6;padding:9px 11px;display:flex;flex-direction:column;gap:7px">'
    +'<select id="mxcSel" style="width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:7px;padding:5px 8px;font-size:12.5px">'+opts+'</select>'
    +'<button type="button" class="mx-btn pri" data-act="saveadd" style="width:100%">E-Mail-Adresse übernehmen</button></div>';
  wrap.__baRows=rows;
  mxClampPick(wrap);
}
function mxIsJunk(accId,folderPath){
  if(!accId||!folderPath||String(folderPath).startsWith('@'))return false;
  const j=findSpecial(accId,'\\Junk');if(j&&j.path===folderPath)return true;
  const f=foldersOf(accId).find(x=>x.path===folderPath);return !!(f&&f.specialUse==='\\Junk');
}
function mxAddressItems(value){
  const values=Array.isArray(value)?value:(value?[value]:[]);
  return values.map(v=>{
    if(v&&typeof v==='object')return addrFull(v);
    return String(v||'').trim();
  }).filter(Boolean);
}
function mxAddressLine(label,value){
  const items=mxAddressItems(value);
  if(!items.length)return '';
  const full=items.join(', ');
  const expandable=items.length>2||full.length>110;
  return '<div class="mx-address-row'+(expandable?' is-collapsible':'')+'">'
    +'<span class="mx-address-label">'+esc(label)+'</span>'
    +'<span class="mx-address-values">'+esc(full)+'</span>'
    +(expandable?'<button type="button" class="mx-address-toggle" aria-expanded="false" aria-label="Alle Empfänger anzeigen" title="Alle Empfänger anzeigen" onclick="window.__mx.toggleAddresses(this)">'+ic('chevD')+'</button>':'')
    +'</div>';
}
function renderRead(){
  const host=el('mxRead');if(!host)return;
  if(MX.msgLoading){host.innerHTML='<div class="mx-load">Nachricht wird geladen …</div>';return}
  const m=MX.msg;
  if(!m){host.innerHTML='<div class="mx-empty" style="margin:auto">'+ic('mailOpen').replace('<svg ','<svg style="width:44px;height:44px;color:#c9d6df" ')+'<div style="margin-top:10px">Wähle links eine Nachricht aus.</div></div>';return}
  if(m.__draftView){renderDraftRead(host,m);return}
  const listRow=findListMsg(m.__acc,m.uid)||{};
  const flagged=!!listRow.flagged;
  const seen=listRow.seen!==false;
  const blocked=m.__blocked||0;
  let h='<div class="mx-read-head"><h3>'+(m.priority==='high'?'<span class="mx-prio hi" style="margin-right:6px" title="Hohe Priorität">'+ic('prioHigh')+'</span>':(m.priority==='low'?'<span class="mx-prio lo" style="margin-right:6px" title="Niedrige Priorität">'+ic('prioLow')+'</span>':''))+esc(m.subject||'(ohne Betreff)')+'</h3>'
    +'<div class="mx-read-meta"><button type="button" class="mx-avatar mx-avatar-btn" title="Kontakt anzeigen / hinzufügen" onclick="window.__mx.contactPopup(event)">'+esc(initialsOf(m.from))+'</button>'
    +'<div class="who"><div><b>'+esc((m.from&&(m.from.name||m.from.address))||'')+'</b>'+((m.from&&m.from.address)?' <button type="button" class="mx-copyaddr" title="E-Mail-Adresse kopieren" onclick="window.__mx.copyAddr(\''+eat(m.from.address)+'\')">'+esc(m.from.address)+'</button>':'')+'</div>'
    +'<div class="mx-addresses">'+mxAddressLine('An:',m.to)+mxAddressLine('Cc:',m.cc)+mxAddressLine('Bcc:',m.bcc)+'</div></div>'
    +'<span class="when">'+esc(fmtWhen(m.date,true))+'</span></div></div>'
    +'<div class="mx-actions">'
    +'<button type="button" class="mx-btn" onclick="window.__mx.signatureContact()">Kontakt aus Signatur</button>'
    +'<button type="button" class="mx-ib" title="Antworten" onclick="window.__mx.reply(\'reply\')">'+ic('reply')+'</button>'
    +'<button type="button" class="mx-ib" title="Allen antworten" onclick="window.__mx.reply(\'replyAll\')">'+ic('replyAll')+'</button>'
    +'<button type="button" class="mx-ib" title="Weiterleiten" onclick="window.__mx.reply(\'forward\')">'+ic('forward')+'</button>'
    +'<span class="sep"></span>'
    +'<button type="button" class="mx-ib" title="Archivieren" onclick="window.__mx.archive()">'+ic('archive')+'</button>'
    +'<button type="button" class="mx-ib" title="In Ordner verschieben" onclick="window.__mx.movePick(event)">'+ic('move')+'</button>'
    +'<button type="button" class="mx-ib" title="Löschen (Papierkorb)" onclick="window.__mx.del()">'+ic('trash')+'</button>'
    +(function(){var j=mxIsJunk(m.__acc,m.__folder);return '<button type="button" class="mx-ib'+(j?' mx-nospam':'')+'" title="'+(j?'Kein Spam – zurück in den Posteingang':'Als Spam einsortieren')+'" onclick="window.__mx.junk()">'+ic('ban')+'</button>';})()
    +'<span class="sep"></span>'
    +'<button type="button" class="mx-ib" title="Leseansicht – nur lesen, ruhig formatiert (eigenes Fenster)" onclick="window.__mx.readViewMsg()">'+ic('eye')+'</button>'
    +'<button type="button" class="mx-ib" title="In externem Fenster öffnen – volle Aktionsleiste (auch per Doppelklick in der Liste)" onclick="window.__mx.popoutMsg()">'+ic('popout')+'</button>'
    +'<button type="button" class="mx-ib'+(flagged?' act':'')+'" title="'+(flagged?'Stern entfernen':'Mit Stern markieren')+'" onclick="window.__mx.star(\''+eat(m.__acc)+'\',\''+eat(m.uid)+'\')">'+ic('star',flagged)+'</button>'
    +'<button type="button" class="mx-ib" title="'+(seen?'Als ungelesen markieren':'Als gelesen markieren')+'" onclick="window.__mx.toggleSeen()">'+ic(seen?'mailUnread':'mailOpen')+'</button>'
    +'<span class="sep"></span>'
    +'<button type="button" class="mx-ib" title="Labels" onclick="window.__mx.labelPick(event)">'+ic('tag')+'</button>'
    +'<button type="button" class="mx-ib" title="Wiedervorlage (Snooze) – kommt zum Zeitpunkt zurück in den Posteingang" onclick="window.__mx.snoozePick(event)">'+ic('clock')+'</button>'
    +'<button type="button" class="mx-ib" title="Mehr (.eml, Drucken, Aufgabe, KI-Antwort …)" onclick="window.__mx.morePick(event)">'+ic('more')+'</button>'
    +'<span class="sp"></span>'
    +'<span class="mx-count">'+esc((accById(m.__acc)||{}).label||'')+'</span>'
    +'</div>';
  h+=mxCaseBarHTML(m);
  h+='<div class="mx-read-body"><div class="mx-read-body-content" id="mxReadBody"></div>'
    +(blocked?'<div class="mx-imgbar">'+ic('img')+' '+blocked+' externe'+(blocked===1?'s Bild':' Bilder')+' blockiert (Datenschutz). <button type="button" class="mx-btn" onclick="window.__mx.showImages()">Bilder laden</button></div>':'')
    +'</div>';
  if((m.attachments||[]).length){
    h+='<div class="mx-atts">'+m.attachments.map(a=>
      '<a class="mx-att" href="/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/attachment?folder='+encodeURIComponent(m.__folder)+'&uid='+encodeURIComponent(m.uid)+'&idx='+a.index+'" download="'+eat(a.filename)+'" title="'+eat(a.filename)+'">'
      +ic('clip')+'<span class="nm">'+esc(a.filename)+'</span><span class="sz">'+esc(fmtSize(a.size))+'</span>'+ic('dl')+'</a>').join('')+'</div>';
  }
  h+='<div id="mxReadAiHost"></div>';
  host.innerHTML=h;
  renderReadBody();
  renderReadAi();
  if(mxMobileActive()&&MXM.pane==='read')MXM.readScroll=0;
}
function renderReadBody(){
  const body=el('mxReadBody');const m=MX.msg;if(!body||!m)return;
  if(m.__htmlShown){
    const frame=document.createElement('iframe');
    frame.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox');
    frame.setAttribute('referrerpolicy','no-referrer');
    frame.srcdoc='<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>'+mxMailFrameCSS()+'</style></head><body>'+m.__htmlShown+'</body></html>';
    body.innerHTML='';body.appendChild(frame);
  }else{
    body.innerHTML='<pre class="mx-textmail">'+esc(m.text||'(Kein Inhalt)')+'</pre>';
  }
}
function renderDraftRead(host,m){
  const d=m.__draftView;const data=d.data||{};
  host.innerHTML='<div class="mx-read-head"><h3>'+esc(data.subject||'(ohne Betreff)')+'</h3>'
    +'<div class="mx-read-meta"><div class="mx-avatar">'+(d.kind==='outbox'?ic('send'):ic('file'))+'</div>'
    +'<div class="who"><b>'+(data.__sentReceipt?'Bereits gesendet · Dokumentation ausstehend':d.kind==='scheduled'?('Geplanter Versand: '+esc(fmtWhen(d.sendAt||'',true))):(d.kind==='outbox'?'Postausgang (noch nicht gesendet)':'Entwurf'))+'</b>'
    +'<div class="mx-addresses">'+mxAddressLine('An:',data.to||'–')+mxAddressLine('Cc:',data.cc)+mxAddressLine('Bcc:',data.bcc)+'</div></div>'
    +'<span class="when">'+esc(fmtWhen(m.date,true))+'</span></div></div>'
    +'<div class="mx-actions">'
    +'<button type="button" class="mx-btn pri" onclick="window.__mx.editDraft(\''+eat(d.id)+'\')">'+ic('pen')+(d.kind==='scheduled'?'Zeitplan aufheben &amp; bearbeiten':(d.kind==='outbox'?'Bearbeiten &amp; senden':'Weiterschreiben'))+'</button>'
    +'<button type="button" class="mx-btn danger" onclick="window.__mx.delDraft(\''+eat(d.id)+'\')">'+ic('trash')+'Löschen</button>'
    +'<span class="sp"></span><span class="mx-count">'+esc((accById(d.accountId)||{}).label||'')+'</span></div>'
    +'<div class="mx-read-body"><div class="mx-textmail" style="white-space:normal">'+(data.html||'<span style="color:#8a97a1">(leer)</span>')+'</div></div>';
  if(data.__error)host.insertAdjacentHTML('afterbegin','<p class="mx-muted" role="status">'+esc(data.__error)+'</p>');
  if(data.__sentReceipt)host.querySelectorAll('button').forEach(b=>b.disabled=true);
}

/* =============================== Aktionen =============================== */
function curListRemove(accId,uid){
  MX.list.messages=MX.list.messages.filter(m=>!(String(m.uid)===String(uid)&&(m.__acc||'')===(accId||'')));
  if(MX.list.total>0)MX.list.total--;
  if(MX.sel&&String(MX.sel.uid)===String(uid)&&MX.sel.__acc===accId){MX.sel=null;MX.msg=null}
  renderList();renderRead();
}
function bumpUnseen(accId,folderPath,delta){
  const f=foldersOf(accId).find(x=>x.path===folderPath);
  if(f)f.unseen=Math.max(0,(f.unseen||0)+delta);
  renderRail();
}
/* Mobile Mail-Navigation bewusst steuern: Ordner -> Liste -> Nachricht. Damit hängt der
   Pane-Wechsel nicht mehr davon ab, ob ein verschachteltes Element den Klick weiterreicht. */
function mxMobilePane(pane){
  if(!document.documentElement.classList.contains('mobile-online-active'))return;
  function apply(){
    const app=document.querySelector('#modal .mx-app');if(!app)return;
    if(window.__mxResponsiveCheck)window.__mxResponsiveCheck();
    app.classList.remove('mx-show-rail','mx-show-list');
    if(pane==='rail')app.classList.add('mx-show-rail');
    else if(pane==='list')app.classList.add('mx-show-list');
  }
  apply();setTimeout(apply,80);
}
const A={
  toggleAddresses(btn){
    const row=btn&&btn.closest('.mx-address-row');if(!row)return;
    const expanded=row.classList.toggle('is-expanded');
    btn.setAttribute('aria-expanded',expanded?'true':'false');
    const label=expanded?'Empfängerliste einklappen':'Alle Empfänger anzeigen';
    btn.setAttribute('aria-label',label);btn.title=label;
  },
  goUnified(){MX.cur={scope:'unified',accountId:null,folder:'INBOX'};MX.list.q='';renderShell();mxMobilePane('list');loadList(true)},
  go(accId,path){
    if(path==='INBOXDEFAULT'){const f=findSpecial(accId,'\\Inbox');path=f?f.path:'INBOX'}
    MX.cur={scope:'account',accountId:accId,folder:path};MX.list.q='';MX.newFolderFor=null;MX.renameFor=null;
    renderShell();mxMobilePane('list');loadList(true);
  },
  async refresh(){
    await Promise.all(MX.accounts.map(a=>loadFolders(a.id,true)));
    await loadDrafts();
    renderRail();loadList(true);
  },
  search(q){if(MX.searchTimer){clearTimeout(MX.searchTimer);MX.searchTimer=null}MX.list.q=String(q||'').trim();const i=el('mxSearch');if(i)i.value=MX.list.q;loadList(true)},
  searchInput(v){MX.list.q=String(v||'').trim();const clr=el('mxSearchClear');if(clr)clr.hidden=!MX.list.q;if(MX.searchTimer)clearTimeout(MX.searchTimer);MX.searchTimer=setTimeout(function(){const val=MX.list.q;if(val.length===0||val.length>=2)loadList(true)},350)},
  searchScopeCycle(){const order=['folder','account','global'];const i=order.indexOf(MX.list.searchScope||'folder');MX.list.searchScope=order[(i+1)%order.length];const b=el('mxSearchScope');if(b)b.textContent=mxSearchScopeLabel();if(MX.list.q)loadList(true)},
  filter(f){MX.list.filter=(f===MX.list.filter)?'':f;if(f==='')MX.list.filter='';renderList()},
  sort(so){MX.list.sort=['from','subject'].includes(so)?so:'date';renderList()},
  toggleThreads(){MX.list.threads=!MX.list.threads;try{localStorage.setItem('mailx-threads',MX.list.threads?'1':'0')}catch(_e){}renderList()},
  thread(key,open){if(open)MX.expandedThreads.add(key);else MX.expandedThreads.delete(key);renderList()},
  selToggle(key,on){if(on)MX.selection.add(key);else MX.selection.delete(key);renderBulkBar()},
  selClear(){MX.selection.clear();renderList()},
  selAll(){mxVisibleMessages().filter(m=>!m.__draft).forEach(m=>MX.selection.add(mxSelKey(m)));renderList()},
  selNone(){MX.selection.clear();renderList()},
  advToggle(){MX.list.advOpen=!MX.list.advOpen;if(MX.list.advOpen&&!MX.cases)loadCases().then(()=>{if(MX.list.advOpen)renderList()});renderList()},
  adv(key,val){
    if(key==='label')MX.list.adv.label=Number(val)||0;
    else MX.list.adv[key]=String(val||'');
    const host=el('mxMsgList');
    /* Bei Eingabefeldern nur die Liste neu zeichnen (Panel behaelt den Fokus). */
    if(key==='from'||key==='word'){renderBulkBar();if(host){const keep=host.scrollTop;renderListOnly();host.scrollTop=keep}}
    else renderList();
  },
  advReset(){MX.list.adv={acc:'',prio:'',label:0,from:'',word:'',caseId:''};renderList()},
  /* Sammelaktionen (R2): sequentiell je Nachricht; Konten duerfen gemischt sein - ausser beim
     Verschieben (Ordnerpfade sind kontospezifisch). */
  __selItems(){return [...MX.selection].map(k=>{const i=k.indexOf('|');const acc=k.slice(0,i),uid=k.slice(i+1);const row=findListMsg(acc,uid);return row?{acc,uid,row}:null}).filter(Boolean)},
  async bulk(action){
    const items=A.__selItems();
    if(!items.length)return;
    let done=0,fail=0;
    for(const it of items){
      try{
        if(action==='seen'||action==='unseen'){
          await jpost('/api/mailbox/accounts/'+encodeURIComponent(it.acc)+'/flags',{folder:it.row.__folder,uid:it.uid,seen:action==='seen'});
          if(it.row.seen===false&&action==='seen')bumpUnseen(it.acc,it.row.__folder,-1);
          if(it.row.seen!==false&&action==='unseen')bumpUnseen(it.acc,it.row.__folder,1);
          it.row.seen=action==='seen';
        }else if(action==='delete'){
          await jpost('/api/mailbox/accounts/'+encodeURIComponent(it.acc)+'/message-delete',{folder:it.row.__folder,uid:it.uid});
          if(it.row.seen===false)bumpUnseen(it.acc,it.row.__folder,-1);
          curListRemove(it.acc,it.uid);
        }else if(action==='archive'){
          await A.__toArchive(it.acc,it.row.__folder,it.uid,it.row);
        }else if(action==='junk'){
          await A.__toJunk(it.acc,it.row.__folder,it.uid,it.row);
        }else if(action==='unjunk'){
          const inb=findSpecial(it.acc,'\\Inbox');
          await jpost('/api/mailbox/accounts/'+encodeURIComponent(it.acc)+'/move',{folder:it.row.__folder,uid:it.uid,target:(inb&&inb.path)||'INBOX'});
          if(it.row.seen===false)bumpUnseen(it.acc,it.row.__folder,-1);
          curListRemove(it.acc,it.uid);
        }
        done++;
      }catch(_e){fail++}
    }
    MX.selection.clear();
    renderList();
    Promise.all([...new Set(items.map(i=>i.acc))].map(a=>loadFolders(a,true))).then(renderRail);
    toast(done+' Nachricht'+(done===1?'':'en')+' bearbeitet'+(fail?(' – '+fail+' fehlgeschlagen'):'')+'.');
  },
  bulkMovePick(ev){
    const items=A.__selItems();
    if(!items.length)return;
    const accs=[...new Set(items.map(i=>i.acc))];
    if(accs.length>1){toast('Verschieben geht nur, wenn alle ausgewählten Nachrichten zum selben Konto gehören.');return}
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';
    const opts=foldersOf(accs[0]).filter(f=>!String(f.path).startsWith('@'));
    wrap.innerHTML='<div class="grp">'+items.length+' Nachrichten verschieben nach …</div><div class="rows">'
      +opts.map(f=>'<div class="row" data-p="'+eat(f.path)+'"><b>'+esc(folderDisplayName(f))+'</b></div>').join('')+'</div>';
    positionPick(wrap,ev);
    wrap.addEventListener('mousedown',async e=>{
      const r=e.target.closest('.row');if(!r)return;
      e.preventDefault();closePick();
      await A.moveMany(items.map(i=>({acc:i.acc,uid:i.uid})),accs[0],r.dataset.p);
      MX.selection.clear();
    });
  },
  /* Gemeinsames Verschieben (Sammelaktion + Drag&Drop auf Ordner). */
  async moveMany(items,targetAcc,targetPath){
    let done=0,skip=0;
    for(const it of items){
      if(it.acc!==targetAcc){skip++;continue}
      const row=findListMsg(it.acc,it.uid);
      if(!row){skip++;continue}
      try{
        await jpost('/api/mailbox/accounts/'+encodeURIComponent(it.acc)+'/move',{folder:row.__folder,uid:it.uid,target:targetPath});
        if(row.seen===false)bumpUnseen(it.acc,row.__folder,-1);
        curListRemove(it.acc,it.uid);
        done++;
      }catch(_e){skip++}
    }
    renderList();
    loadFolders(targetAcc,true).then(renderRail);
    toast(done+' Nachricht'+(done===1?'':'en')+' verschoben'+(skip?(' ('+skip+' übersprungen)'):'')+'.');
  },
  /* Spam (R2): in den Junk-Ordner (IMAP: anlegen falls fehlt; Graph: junkemail). */
  /* Sammel-Archivieren: Archiv-Ordner je Konto auflösen/anlegen (Muster __toJunk/archive). */
  async __toArchive(accId,folder,uid,row){
    let arch=findSpecial(accId,'\\Archive');
    const acc=accById(accId)||{};
    if(!arch){
      if(acc.kind==='microsoft')arch={path:'archive'};
      else{await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folders',{name:'Archiv'});await loadFolders(accId,true);arch=findSpecial(accId,'\\Archive')||{path:'Archiv'}}
    }
    await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/move',{folder:folder,uid:uid,target:arch.path});
    if(row&&row.seen===false)bumpUnseen(accId,folder,-1);
    curListRemove(accId,uid);
  },
  async __toJunk(accId,folder,uid,row){
    const acc=accById(accId)||{};
    let junk=findSpecial(accId,'\\Junk');
    if(!junk){
      if(acc.kind==='microsoft')junk={path:'junkemail'};
      else{await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folders',{name:'Spam'});await loadFolders(accId,true);junk=findSpecial(accId,'\\Junk')||{path:'Spam'}}
    }
    await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/move',{folder,uid,target:junk.path});
    if(row&&row.seen===false)bumpUnseen(accId,folder,-1);
    curListRemove(accId,uid);
  },
  async junk(mo){
    const m=mo||MX.msg;if(!m)return false;
    if(mxIsJunk(m.__acc,m.__folder)){
      const inbox=findSpecial(m.__acc,'\\Inbox');const target=(inbox&&inbox.path)||'INBOX';
      try{const row=findListMsg(m.__acc,m.uid);
        await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/move',{folder:m.__folder,uid:m.uid,target:target});
        if(row&&row.seen===false)bumpUnseen(m.__acc,m.__folder,-1);
        curListRemove(m.__acc,m.uid);
        toast('Kein Spam – in den Posteingang verschoben.');loadFolders(m.__acc,true).then(renderRail);
        return true;
      }catch(e){toast(e.message);return false}
    }
    try{await A.__toJunk(m.__acc,m.__folder,m.uid,findListMsg(m.__acc,m.uid));toast('Als Spam einsortiert.');loadFolders(m.__acc,true).then(renderRail);return true}
    catch(e){toast(e.message);return false}
  },
  /* Leseansicht (Nutzerwunsch): volles Lesefenster mit kompletter Aktionsleiste statt der
     früheren reduzierten Ansicht; Antworten & Co. verwandeln DASSELBE Fenster in den Editor. */
  popoutMsg(){
    const m=MX.msg;if(!m||m.__draftView)return;
    openReadPopout(m);
  },
  /* Reine Leseansicht (Nutzerwunsch): ruhig formatierter Text OHNE Aktionsleiste - zum Lesen. */
  readViewMsg(){
    const m=MX.msg;if(!m||m.__draftView)return;
    openReadingView(m);
  },
  /* Einzelordner blaettert per offset (nachladen); Gesamt-Posteingang und
     bereichsuebergreifende Suche arbeiten weiter ueber das wachsende Limit. */
  more(){MX.list.nachladen=true;MX.list.limit+=40;loadList(false).finally(()=>{MX.list.nachladen=false;});},
  async openMsg(accId,uid){
    const mobileRequest=mxMobileActive()?++MXM.readRequest:0;
    const stale=()=>mobileRequest&&(mobileRequest!==MXM.readRequest||MXM.pane!=='read'||MX.sel?.__acc!==accId||String(MX.sel?.uid)!==String(uid));
    if(String(uid).startsWith('draft:')){
      const d=MX.drafts.find(x=>'draft:'+x.id===uid);if(!d)return;
      MX.msgLoading=false;MX.sel={uid,__acc:accId};MX.msg={__draftView:d,date:(d.updatedAt||'').replace(' ','T')+'Z'};
      renderList();renderRead();mxMobilePane('read');return;
    }
    const row=findListMsg(accId,uid);if(!row)return;
    MX.sel={uid,__acc:accId};MX.msgLoading=true;renderList();renderRead();mxMobilePane('read');
    try{
      const d=await api('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/message?folder='+encodeURIComponent(row.__folder)+'&uid='+encodeURIComponent(uid));
      if(stale())return;
      const m=d.message||{};m.__acc=accId;m.__folder=row.__folder;
      if(m.html){const b=blockRemoteImages(m.html);m.__htmlShown=b.html;m.__blocked=b.blocked;m.__htmlRaw=m.html}
      MX.msg=m;
      if(row.seen===false){row.seen=true;bumpUnseen(accId,row.__folder,-1);jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/flags',{folder:row.__folder,uid,seen:true}).catch(()=>{})}
    }catch(e){if(stale())return;toast(e.message);MX.msg=null}
    MX.msgLoading=false;renderList();renderRead();mxMobilePane('read');
  },
  /* Doppelklick in der Liste: Leseansicht in eigenem Fenster. Das Fenster MUSS synchron im
     Klick-Stack geöffnet werden (Pop-up-Blocker), der Inhalt folgt asynchron. */
  async rowDbl(ev,accId,uid){
    try{if(ev&&ev.target&&ev.target.closest&&ev.target.closest('.mx-star,.mx-chk'))return}catch(_e){}
    if(String(uid).startsWith('draft:')){const d=MX.drafts.find(x=>'draft:'+x.id===uid);if(d)A.editDraft(d.id);return}
    const row=findListMsg(accId,uid);if(!row)return;
    const po=openReadPopout(null);
    if(!po)return;
    let m=null;
    if(MX.msg&&!MX.msgLoading&&MX.msg.__acc===accId&&String(MX.msg.uid)===String(uid))m=MX.msg;
    else{
      try{
        const d2=await api('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/message?folder='+encodeURIComponent(row.__folder)+'&uid='+encodeURIComponent(uid));
        m=d2.message||{};m.__acc=accId;m.__folder=row.__folder;
        if(m.html){const b=blockRemoteImages(m.html);m.__htmlShown=b.html;m.__blocked=b.blocked;m.__htmlRaw=m.html}
      }catch(e){toast(e.message)}
    }
    if(!m||!m.uid){rpCloseWin(po);return}
    if(!po.w.closed)mxReadPopFill(po,m);
  },
  async star(accId,uid){
    const row=findListMsg(accId,uid);if(!row)return;
    const target=!row.flagged;row.flagged=target;renderList();if(MX.msg&&String(MX.msg.uid)===String(uid))renderRead();
    try{await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/flags',{folder:row.__folder,uid,flagged:target})}
    catch(e){row.flagged=!target;renderList();toast(e.message)}
  },
  async toggleSeen(){
    const m=MX.msg;if(!m)return;const row=findListMsg(m.__acc,m.uid);if(!row)return;
    const target=!(row.seen!==false);row.seen=target;
    bumpUnseen(m.__acc,m.__folder,target?-1:1);renderList();renderRead();
    try{await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/flags',{folder:m.__folder,uid:m.uid,seen:target})}catch(e){toast(e.message)}
  },
  showImages(){const m=MX.msg;if(!m)return;m.__htmlShown=m.__htmlRaw;m.__blocked=0;renderRead()},
  async archive(mo){
    const m=mo||MX.msg;if(!m)return false;
    let arch=findSpecial(m.__acc,'\\Archive');
    const acc=accById(m.__acc)||{};
    try{
      if(!arch){
        if(acc.kind==='microsoft'){arch={path:'archive'}}
        else{await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/folders',{name:'Archiv'});await loadFolders(m.__acc,true);arch=findSpecial(m.__acc,'\\Archive')||{path:'Archiv'}}
      }
      await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/move',{folder:m.__folder,uid:m.uid,target:arch.path});
      toast('Nachricht archiviert.');
      const row=findListMsg(m.__acc,m.uid);if(row&&row.seen===false)bumpUnseen(m.__acc,m.__folder,-1);
      curListRemove(m.__acc,m.uid);loadFolders(m.__acc,true).then(renderRail);
      return true;
    }catch(e){toast(e.message);return false}
  },
  /* Kern des Verschiebens (auch für die Leseansicht): explizite Nachricht, Rückgabe Erfolg. */
  async moveTo(target,mo){
    const m=mo||MX.msg;if(!m||!target)return false;
    try{
      await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/move',{folder:m.__folder,uid:m.uid,target:target});
      toast('Nachricht verschoben.');
      const row=findListMsg(m.__acc,m.uid);if(row&&row.seen===false)bumpUnseen(m.__acc,m.__folder,-1);
      curListRemove(m.__acc,m.uid);loadFolders(m.__acc,true).then(renderRail);
      return true;
    }catch(err){toast(err.message);return false}
  },
  movePick(ev){
    const m=MX.msg;if(!m)return;
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';
    const opts=foldersOf(m.__acc).filter(f=>f.path!==m.__folder);
    wrap.innerHTML='<div class="grp">In Ordner verschieben</div><div class="rows">'
      +opts.map(f=>'<div class="row" data-p="'+eat(f.path)+'"><b>'+esc(folderDisplayName(f))+'</b></div>').join('')+'</div>';
    positionPick(wrap,ev);
    wrap.addEventListener('click',async e=>{
      const r=e.target.closest('.row');if(!r)return;
      closePick();
      await A.moveTo(r.dataset.p,m);
    });
  },
  async del(mo){
    const m=mo||MX.msg;if(!m)return false;
    try{
      await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/message-delete',{folder:m.__folder,uid:m.uid});
      toast('In den Papierkorb verschoben.');
      const row=findListMsg(m.__acc,m.uid);if(row&&row.seen===false)bumpUnseen(m.__acc,m.__folder,-1);
      curListRemove(m.__acc,m.uid);loadFolders(m.__acc,true).then(renderRail);
      return true;
    }catch(e){toast(e.message);return false}
  },
  newFolder(accId){MX.newFolderFor=(MX.newFolderFor&&MX.newFolderFor.acc===accId&&!MX.newFolderFor.parent)?null:{acc:accId,parent:''};MX.renameFor=null;renderRail()},
  newSubfolder(accId,path){MX.newFolderFor={acc:accId,parent:path};MX.renameFor=null;const k=accId+'|'+path;if(MX.railCollapsedFolder.has(k))MX.railCollapsedFolder.delete(k);renderRail()},
  cancelNewFolder(){MX.newFolderFor=null;renderRail()},
  async moveFolder(accId,path,newParent){
    newParent=String(newParent||'').replace(/\/+$/,'');
    if(newParent===path||(newParent+'/').indexOf(path+'/')===0){toast('Ein Ordner kann nicht in sich selbst verschoben werden.');renderRail();return}
    const leaf=path.indexOf('/')>=0?path.slice(path.lastIndexOf('/')+1):path;
    const target=newParent?newParent+'/'+leaf:leaf;
    if(target===path){renderRail();return}
    try{
      const d=await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folder-move',{path:path,parent:newParent});
      const np=(d&&d.path)||target;
      if(MX.cur.scope==='account'&&MX.cur.accountId===accId){if(MX.cur.folder===path)MX.cur.folder=np;else if(String(MX.cur.folder).indexOf(path+'/')===0)MX.cur.folder=np+MX.cur.folder.slice(path.length);}
      await loadFolders(accId,true);renderRail();renderList();
      toast('Ordner verschoben.');
    }catch(e){toast((e&&e.message)||'Verschieben fehlgeschlagen.')}
  },
  pickAccColor(accId,ev){
    const acc=accById(accId);if(!acc)return;
    closePick();
    const cur=accColor(accId);
    const pal=['#2f6e9f','#7a4f9f','#2f8f6e','#b06a2c','#8f3f5f','#4f7a9f','#6e8f2f','#9f4f4f','#c0392b','#2e86c1','#27ae60','#f1c40f','#8e44ad','#e67e22','#16a085','#34495e'];
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='200px';
    wrap.innerHTML='<div class="grp">Kontofarbe</div>'
      +'<div style="display:flex;flex-wrap:wrap;gap:8px;padding:10px">'
      +pal.map(function(c){return '<button type="button" class="mx-swatch'+(c.toLowerCase()===String(cur).toLowerCase()?' sel':'')+'" data-c="'+c+'" style="background:'+c+'"></button>';}).join('')
      +'</div>'
      +'<div style="display:flex;align-items:center;gap:8px;padding:0 10px 10px"><span style="font-size:11.5px;color:var(--muted)">Eigene Farbe</span><input type="color" id="mxAccColorInput" value="'+esc(cur)+'" style="width:36px;height:24px;border:1px solid var(--line);border-radius:6px;padding:0;background:none;cursor:pointer"></div>';
    positionPick(wrap,ev||{});
    wrap.addEventListener('mousedown',function(e){const b=e.target.closest('.mx-swatch');if(!b)return;e.preventDefault();A.setAccColor(accId,b.dataset.c);closePick();});
    const ci=wrap.querySelector('#mxAccColorInput');
    if(ci)ci.addEventListener('change',function(){A.setAccColor(accId,ci.value);closePick();});
  },
  setAccColor(accId,color){
    const acc=accById(accId);if(!acc||!color)return;
    acc.color=color;renderRail();try{renderList()}catch(_e){}
    jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/color',{color:color},'PUT').catch(function(){});
    toast('Kontofarbe geändert.');
  },
  renameFolder(accId,path){
    const f=foldersOf(accId).find(x=>x.path===path);if(!f)return;
    MX.renameFor={acc:accId,path,current:(f.name||f.path).split('/').pop()};MX.newFolderFor=null;renderRail();
  },
  renameCancel(){MX.renameFor=null;renderRail()},
  async renameCommit(accId,oldPath,newName){
    newName=String(newName||'').trim();
    if(!newName){A.renameCancel();return}
    try{
      const d=await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folder-rename',{path:oldPath,newName});
      const newPath=(d&&d.path)||oldPath;
      const acc=accById(accId);
      if(acc&&acc.folderPrefs&&Array.isArray(acc.folderPrefs.order)){
        const i=acc.folderPrefs.order.indexOf(oldPath);
        if(i>=0){acc.folderPrefs.order[i]=newPath;jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folder-prefs',acc.folderPrefs,'PUT').catch(()=>{})}
      }
      if(MX.cur.scope==='account'&&MX.cur.accountId===accId&&MX.cur.folder===oldPath)MX.cur.folder=newPath;
      MX.renameFor=null;
      toast('Ordner umbenannt.');
      await loadFolders(accId,true);renderRail();renderList();
    }catch(e){toast(e.message)}
  },
  async deleteFolder(accId,path){
    const f=foldersOf(accId).find(x=>x.path===path);
    const acc=accById(accId)||{};
    const hint=acc.kind==='microsoft'?'Der Ordner wird mit Inhalt in „Gelöschte Elemente" verschoben.':'Der Ordner und die enthaltenen Nachrichten werden endgültig gelöscht.';
    if(!confirm('Ordner „'+(f?folderDisplayName(f):path)+'" wirklich löschen?\n'+hint))return;
    try{
      await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folder-delete',{path});
      toast('Ordner gelöscht.');
      if(acc&&acc.folderPrefs&&Array.isArray(acc.folderPrefs.order)){
        const i=acc.folderPrefs.order.indexOf(path);
        if(i>=0){acc.folderPrefs.order.splice(i,1);jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folder-prefs',acc.folderPrefs,'PUT').catch(()=>{})}
      }
      if(MX.cur.scope==='account'&&MX.cur.accountId===accId&&MX.cur.folder===path){A.go(accId,'INBOXDEFAULT');return}
      await loadFolders(accId,true);renderRail();
    }catch(e){toast(e.message)}
  },
  async createFolder(accId,name){
    name=String(name||'').trim();
    const parent=(MX.newFolderFor&&MX.newFolderFor.acc===accId)?(MX.newFolderFor.parent||''):'';
    if(!name){MX.newFolderFor=null;renderRail();return}
    try{
      await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folders',{name:name,parent:parent});
      toast('Ordner „'+name+'" angelegt.');
      MX.newFolderFor=null;
      await loadFolders(accId,true);renderRail();
    }catch(e){toast(e.message)}
  },
  toggleAccCollapse(accId){if(MX.railCollapsedAcc.has(accId))MX.railCollapsedAcc.delete(accId);else MX.railCollapsedAcc.add(accId);mxFolderPrefsSave(accId);renderRail();},
  toggleFolder(accId,path){const k=accId+'|'+path;if(MX.railCollapsedFolder.has(k))MX.railCollapsedFolder.delete(k);else MX.railCollapsedFolder.add(k);mxFolderPrefsSave(accId);renderRail();},
  async toggleAlpha(accId){
    const acc=accById(accId);if(!acc)return;
    const prefs=acc.folderPrefs||{sortMode:'manual',order:[]};
    prefs.sortMode=prefs.sortMode==='alpha'?'manual':'alpha';
    acc.folderPrefs=prefs;renderRail();
    try{await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folder-prefs',prefs,'PUT')}catch(e){toast(e.message)}
  },
  async reorderFolder(accId,fromPath,toPath,mode){
    const acc=accById(accId);if(!acc)return;
    const prefs=acc.folderPrefs||{sortMode:'manual',order:[]};
    prefs.sortMode='manual';
    let plain=sortFolders(foldersOf(accId).filter(f=>!f.specialUse&&!f.virtual),{sortMode:'manual',order:prefs.order||[]}).map(f=>f.path);
    const from=plain.indexOf(fromPath);if(from<0)return;
    plain.splice(from,1);
    let to=plain.indexOf(toPath);if(to<0){prefs.order=plain;acc.folderPrefs=prefs;renderRail();return}
    if(mode==='after')to++;
    plain.splice(to,0,fromPath);
    prefs.order=plain;acc.folderPrefs=prefs;renderRail();
    try{await jpost('/api/mailbox/accounts/'+encodeURIComponent(accId)+'/folder-prefs',prefs,'PUT')}catch(e){toast(e.message)}
  },
  async reorderAccount(fromId,toId){
    const ids=MX.accounts.map(a=>a.id);
    const from=ids.indexOf(fromId),to=ids.indexOf(toId);
    if(from<0||to<0)return;
    MX.accounts.splice(to,0,MX.accounts.splice(from,1)[0]);
    renderRail();
    try{await jpost('/api/mailbox/accounts/order',{ids:MX.accounts.map(a=>a.id)})}catch(e){toast(e.message)}
  },
  signatureContact(){if(MX.msg)window.__abSignatureFromMessage?.(MX.msg)},
  async dokuFile(caseId,mo){
    const m=mo||MX.msg;if(!m||!caseId)return false;
    const atts=(m.attachments||[]).map(a=>a.filename).filter(Boolean);
    const dokuDate=(window.__dokuApplyDate?window.__dokuApplyDate({},String(m.date||new Date().toISOString()).slice(0,10)):{year:String(new Date().getFullYear())});
    const mailText=stripHtmlToText(m.html||m.text||m.__htmlRaw||'').replace(/\s+/g,' ').trim();
    const mailDokuText='Von: '+addrFull(m.from)+' – Betreff: '+(m.subject||'(ohne Betreff)')+(atts.length?' – Anhänge: '+atts.join(', '):'')+(mailText?' – Inhalt: '+mailText.slice(0,4000):'');
    let entry={
      year:dokuDate.year||String(new Date().getFullYear()),date:dokuDate.date||'',actorGroup:'',
      actor:addrLabel(m.from)||'',
      type:'Schriftverkehr',detail:'E-Mail eingegangen',freeDetail:mailDokuText,contactType:'E-Mail',
      note:''
    };
    try{
      const resp=MX.demo?await jpost('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries',{data:entry}):await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/document-message',{caseId,folder:m.__folder||'INBOX',uid:String(m.uid)});
      if(resp?.data)entry={...resp.data,id:resp.id};else if(resp?.id)entry.id=resp.id;
      try{
        const st=window.state;
        if(st&&typeof window.caseIdentityOf==='function'&&window.caseIdentityOf(st)===caseId&&st.caseData){
          st.caseData.documentationEntries=Array.isArray(st.caseData.documentationEntries)?st.caseData.documentationEntries:[];
          const index=st.caseData.documentationEntries.findIndex(e=>e&&String(e.id||'')===String(entry.id||''));if(index<0)st.caseData.documentationEntries.push(entry);else st.caseData.documentationEntries[index]=entry;
          if(typeof window.saveState==='function')window.saveState();
        }
      }catch(_e){}
      const known=(MX.cases||[]).find(k=>String(k.id)===String(caseId));
      const match=mxMatchCase(m.from&&m.from.address);
      m.__dokuDone=(known&&known.label)||(match&&match.caseLabel)||'Fall';
      mxSetFiledCase(m,caseId,m.__dokuDone,entry.contactLink);
      toast('E-Mail dem Fall „'+m.__dokuDone+'" zugeordnet und in der Falldokumentation abgelegt.');
      renderRead();
      return true;
    }catch(e){toast(e.message);return false}
  },
  async labelPick(ev){
    const m=MX.msg;if(!m)return;
    await loadLabelsDef();
    const row=findListMsg(m.__acc,m.uid)||m;
    const cur=new Set(mxMsgLabels(row));
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='290px';
    wrap.innerHTML='<div class="grp">Labels (Häkchen = an dieser Mail)</div><div class="rows">'
      +[1,2,3,4,5,6].map(sl=>'<div class="row" style="flex-direction:row;align-items:center;gap:8px"><span class="mx-lbl" style="background:'+MX_LABEL_COLORS[sl-1]+';width:12px;height:12px"></span><input data-nm="'+sl+'" value="'+eat(mxLabelName(sl))+'" style="flex:1;border:1px solid var(--line);border-radius:6px;padding:2px 7px;font-size:12px;margin:0"><input type="checkbox" data-tg="'+sl+'"'+(cur.has(sl)?' checked':'')+' style="accent-color:'+MX_LABEL_COLORS[sl-1]+'"></div>').join('')
      +'</div><div style="padding:7px 10px;border-top:1px solid #eef2f6;display:flex;gap:6px"><button type="button" class="mx-btn" id="mxLblSave">Namen speichern (büroweit)</button></div>';
    positionPick(wrap,ev);
    wrap.addEventListener('change',async e=>{
      const tg=e.target.closest('input[data-tg]');if(!tg)return;
      await A.setLabel(Number(tg.dataset.tg),tg.checked);
    });
    const sv=wrap.querySelector('#mxLblSave');
    if(sv)sv.addEventListener('click',async()=>{
      const names=[1,2,3,4,5,6].map(sl=>{const i2=wrap.querySelector('input[data-nm="'+sl+'"]');return (i2&&i2.value.trim())||MX_LABEL_DEFAULTS[sl-1]});
      try{
        const r=await fetch('/api/office-json/mailx-labels',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{names}})});
        if(!r.ok)throw new Error();
        MX.labelsDef={names};toast('Label-Namen (büroweit) gespeichert.');renderList();
      }catch(_e){toast('Label-Namen konnten nicht gespeichert werden.')}
    });
  },
  async setLabel(slot,on,mo){
    const m=mo||MX.msg;if(!m)return;
    const row=findListMsg(m.__acc,m.uid);
    try{
      await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/label',{folder:m.__folder,uid:m.uid,slot,on,name:mxLabelName(slot)});
      if(row){
        const acc=accById(m.__acc)||{};
        if(acc.kind==='microsoft'){row.categories=(Array.isArray(row.categories)?row.categories:[]).filter(c=>c!==mxLabelName(slot));if(on)row.categories.push(mxLabelName(slot))}
        else{row.labels=(Array.isArray(row.labels)?row.labels:[]).filter(x=>x!==slot);if(on)row.labels.push(slot)}
      }
      renderList();
    }catch(e){toast(e.message)}
  },
  snoozePick(ev){
    const m=MX.msg;if(!m)return;
    if(!m.messageId){toast('Diese Nachricht hat keine Message-ID – Wiedervorlage nicht möglich.');return}
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='300px';
    const z=v=>String(v).padStart(2,'0');
    const dv=new Date(Date.now()+86400000);dv.setHours(8,0,0,0);
    const defVal=dv.getFullYear()+'-'+z(dv.getMonth()+1)+'-'+z(dv.getDate())+'T08:00';
    wrap.innerHTML='<div class="grp">Wiedervorlage – Mail kommt zurück in den Posteingang</div>'
      +'<div style="padding:9px 10px;display:flex;flex-direction:column;gap:7px">'
      +'<div style="display:flex;gap:6px;flex-wrap:wrap">'
      +'<button type="button" class="mx-btn" data-q="morgen">Morgen 08:00</button>'
      +'<button type="button" class="mx-btn" data-q="3t">In 3 Tagen</button>'
      +'<button type="button" class="mx-btn" data-q="1w">In 1 Woche</button>'
      +'</div>'
      +'<input id="mxSnoozeAt" type="datetime-local" value="'+defVal+'" style="border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:12.5px;margin:0">'
      +'<button type="button" class="mx-btn pri" data-q="ok">Übernehmen</button>'
      +'<div class="mx-hint">Bis dahin liegt die Mail im Ordner „Wiedervorlage".</div></div>';
    positionPick(wrap,ev);
    wrap.addEventListener('mousedown',async e=>{
      const b=e.target.closest('button[data-q]');if(!b)return;
      e.preventDefault();
      let d=null;
      if(b.dataset.q==='morgen'){d=new Date(Date.now()+86400000);d.setHours(8,0,0,0)}
      else if(b.dataset.q==='3t'){d=new Date(Date.now()+3*86400000);d.setHours(8,0,0,0)}
      else if(b.dataset.q==='1w'){d=new Date(Date.now()+7*86400000);d.setHours(8,0,0,0)}
      else{const v=wrap.querySelector('#mxSnoozeAt');d=(v&&v.value)?new Date(v.value):null}
      closePick();
      await A.snoozeAt(d,m);
    });
  },
  /* Kern der Wiedervorlage (auch für die Leseansicht): prüft den Zeitpunkt, Rückgabe Erfolg. */
  async snoozeAt(d,mo){
    const m=mo||MX.msg;if(!m||!m.messageId)return false;
    if(!d||isNaN(d)||d.getTime()<Date.now()+60000){toast('Bitte einen Zeitpunkt in der Zukunft wählen.');return false}
    try{
      await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/snooze',{folder:m.__folder,uid:m.uid,messageId:m.messageId,subject:m.subject||'',wakeAt:d.toISOString()});
      const row=findListMsg(m.__acc,m.uid);
      if(row&&row.seen===false)bumpUnseen(m.__acc,m.__folder,-1);
      curListRemove(m.__acc,m.uid);
      loadFolders(m.__acc,true).then(renderRail);
      toast('Wiedervorlage: '+fmtWhen(d.toISOString(),true)+'.');
      return true;
    }catch(e2){toast(e2.message);return false}
  },
  morePick(ev){
    const m=MX.msg;if(!m)return;
    closePick();
    const hasAtt=(m.attachments||[]).length>0;
    window.__mxDokAblageMail=m;
    const hasIcs=(m.attachments||[]).some(a=>/\.ics$/i.test(a.filename||'')||/calendar/i.test(a.contentType||''));
    const wrap=document.createElement('div');wrap.className='mx-pick mx-pick-contact';wrap.style.width='352px';
    const row2=(act,icon,label)=>'<div class="row" data-act="'+act+'" style="flex-direction:row;align-items:center;gap:9px">'+ic(icon)+'<b>'+label+'</b></div>';
    wrap.innerHTML='<div class="rows">'
      +row2('eml','dl','Als E-Mail-Datei (.eml) speichern')
      +row2('print','printer','Drucken / als PDF sichern')
      +row2('task','task','Aufgabe aus E-Mail erstellen')
      +row2('cal','calPlus','Kalender aus E-Mail erstellen')
      +row2('mfrist','clock','Frist aus E-Mail erstellen')
      +row2('mgen','file','Genehmigung aus E-Mail erstellen')
      +row2('mhk','book','Handkasse aus E-Mail erstellen')
      +row2('mverm','inbox','Vermögen aus E-Mail erstellen')
      +row2('mlu','task','Lebensunterhalt aus E-Mail erstellen')
      +row2('msr','tag','Schuldenregulierung aus E-Mail erstellen')
      +row2('mges','file','Gesundheit aus E-Mail erstellen')
      +row2('ai','ai','KI-Antwortentwurf erstellen')
      +row2('mailinbox','mail','E-Mail in Fall-Posteingang übernehmen')
      +(hasAtt?row2('mailattinbox','inbox','E-Mail und Anlage in Fall-Posteingang übernehmen'):'')
      +(hasAtt?row2('inbox','inbox','Anhänge in Fall-Posteingang übernehmen'):'')
      +(hasAtt?'<div class="row" style="flex-direction:row;align-items:center;gap:9px" onclick="this.closest(\'.mx-pick\').remove();var w=window.__mxDokAblage?window:(window.opener||{});w.__mxDokAblage&&w.__mxDokAblage()">'+ic('inbox')+'<b>Anhänge in Dokumente ablegen</b></div>':'')
      +(hasIcs?row2('ics','calPlus','Termineinladung in Kalender übernehmen'):'')
      +'</div>';
    positionPick(wrap,ev);
    wrap.addEventListener('mousedown',e=>{
      const r=e.target.closest('.row');if(!r)return;
      e.preventDefault();closePick();
      const act=r.dataset.act;
      if(act==='eml')A.emlDownload();
      else if(act==='print')A.printMsg();
      else if(act==='task')A.moduleForm('aufgabe',e);
      else if(act==='cal')A.moduleForm('termin',e);
      else if(act==='mfrist')A.moduleForm('frist',e);
      else if(act==='mgen')A.moduleForm('genehmigung',e);
      else if(act==='mhk')A.moduleForm('handkasse',e);
      else if(act==='mverm')A.moduleForm('vermoegen',e);
      else if(act==='mlu')A.moduleForm('lebensunterhalt',e);
      else if(act==='msr')A.moduleForm('schuld',e);
      else if(act==='mges')A.moduleForm('gesundheit',e);
      else if(act==='ai')A.aiReply();
      else if(act==='mailinbox')A.emailToInbox();
      else if(act==='mailattinbox')A.emailAndAttToInbox();
      else if(act==='inbox')A.attachToInbox();
      else if(act==='ics')A.icsImport();
    });
  },
  emlDownload(mo){
    const m=mo||MX.msg;if(!m)return;
    const subject=String(m.subject||'nachricht').replace(/[^\wäöüÄÖÜß .-]+/g,'_').slice(0,80)||'nachricht';
    const sender=(typeof addrLabel==='function'?addrLabel(m.from):'')||((m.from&&m.from.address)||'');
    let fname=subject;
    try{const d=m.date?new Date(m.date):null;if(typeof window.__fnTplName==='function'){const t=window.__fnTplName('emlMail',{TITEL:subject,ABSENDER:sender},d&&!isNaN(d)?d:null);if(t)fname=t;}}catch(_e){}
    fname=String(fname).replace(/[^\wäöüÄÖÜß .()\-]+/g,'_').slice(0,150)||subject;
    const a=document.createElement('a');
    a.href='/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/raw?folder='+encodeURIComponent(m.__folder)+'&uid='+encodeURIComponent(m.uid)+'&name='+encodeURIComponent(fname);
    a.download=fname+'.eml';
    a.__fnFinal=true;
    document.body.appendChild(a);a.click();
    setTimeout(()=>{try{a.remove()}catch(_e){}},2000);
  },
  printMsg(mo){
    const m=mo||MX.msg;if(!m)return;
    try{
      const fr=document.createElement('iframe');
      fr.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      document.body.appendChild(fr);
      const head='<h2 style="margin:0 0 6px">'+esc(m.subject||'(ohne Betreff)')+'</h2>'
        +'<div style="font:12px Arial;color:#444;margin-bottom:14px">Von: '+esc(addrFull(m.from))+'<br>An: '+esc((m.to||[]).map(addrFull).join(', '))+'<br>Datum: '+esc(fmtWhen(m.date,true))
        +((m.attachments||[]).length?'<br>Anhänge: '+esc(m.attachments.map(a=>a.filename).join(', ')):'')+'</div><hr>';
      const body=(m.__htmlShown||m.html)?(m.__htmlShown||m.html):'<pre style="font:13px Arial;white-space:pre-wrap">'+esc(m.text||'')+'</pre>';
      var __pn='';try{if(typeof window.__fnTplName==='function')__pn=window.__fnTplName('mailAusdruckPdf',{TITEL:(m.subject||'E-Mail'),ABSENDER:(typeof addrLabel==='function'?addrLabel(m.from):'')},m.date?new Date(m.date):null);}catch(_e){}
      if(!__pn)__pn=(m.subject||'E-Mail');
      fr.srcdoc='<html><head><meta charset="utf-8"><title>'+eat(__pn)+'</title></head><body style="font-family:Arial;padding:20px">'+head+body+'</body></html>';
      fr.onload=()=>{try{fr.contentWindow.focus();fr.contentWindow.print()}catch(_e){}setTimeout(()=>{try{fr.remove()}catch(_e2){}},4000)};
    }catch(_e){toast('Druckansicht fehlgeschlagen.')}
  },
  taskFromMail(ev){
    const m=MX.msg;if(!m)return;
    closePick();
    const match=mxMatchCase(m.from&&m.from.address);
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='320px';
    const z=v=>String(v).padStart(2,'0');
    const dv=new Date(Date.now()+86400000);
    wrap.innerHTML='<div class="grp">Aufgabe aus E-Mail</div>'
      +'<div style="padding:9px 10px;display:flex;flex-direction:column;gap:7px">'
      +'<input id="mxTaskTitle" value="'+eat(m.subject||'E-Mail bearbeiten')+'" style="border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:12.5px;margin:0">'
      +'<input id="mxTaskDue" type="date" value="'+dv.getFullYear()+'-'+z(dv.getMonth()+1)+'-'+z(dv.getDate())+'" style="border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:12.5px;margin:0">'
      +'<button type="button" class="mx-btn pri" id="mxTaskGo">Aufgabe anlegen</button></div>';
    positionPick(wrap,ev||{});
    const go=wrap.querySelector('#mxTaskGo');
    if(go)go.addEventListener('click',async()=>{
      const title=(wrap.querySelector('#mxTaskTitle')||{}).value||m.subject||'E-Mail bearbeiten';
      const due=(wrap.querySelector('#mxTaskDue')||{}).value||'';
      closePick();
      await A.taskCreate(title,due,m);
    });
  },
  /* Kern der Aufgaben-Anlage (auch für die Leseansicht): Rückgabe Erfolg. */
  async taskCreate(title,due,mo){
    const m=mo||MX.msg;if(!m)return false;
    const filed=(typeof mxFiledCase==='function')?mxFiledCase(m):null;
    const match=filed?null:mxMatchCase(m.from&&m.from.address);
    const caseId=String((filed&&filed.caseId)||(match&&match.caseId)||'');
    const caseLabel=(filed&&filed.caseLabel)||(match&&match.caseLabel)||'';
    try{
      const body={title:title,description:'Aus E-Mail von '+addrFull(m.from)+' vom '+fmtWhen(m.date,true)+' – Betreff: '+(m.subject||''),dueAt:due?due+'T09:00:00':'',caseId:caseId,caseLabel:caseLabel};
      const out=await jpost('/api/todos',body),todo=(out&&out.todo)||out||{};
      const sourceId=String(todo.id||`mail-${m.uid||m.id||m.date||title}-task-${due||''}`);
      if(caseId&&typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({
        sourceModule:'task',sourceId:sourceId,action:'created',
        payload:{caseId:caseId,caseLabel:caseLabel,date:due,title:body.title,description:body.description,dueDate:body.dueAt}
      });
      toast('Aufgabe angelegt'+(caseLabel?' (Fall: '+caseLabel+')':'')+'.');
      return true;
    }catch(e){toast(e.message);return false}
  },
  async aiReply(mo,po){
    const m=mo||MX.msg;if(!m)return;
    if(typeof ensureAIConfig!=='function'||typeof providerCall!=='function'){toast('Die KI-Direktverbindung ist in dieser Version nicht verfügbar.');return}
    const cfg=ensureAIConfig(),provider=cfg.provider;
    if(typeof aiProviderKeyConfigured==='function'&&!aiProviderKeyConfigured(provider)){toast('Bitte zunächst die KI-Direktverbindung konfigurieren.');return}
    toast('KI erstellt einen Antwortentwurf …');
    const original=(m.text||stripHtmlToText(m.html||'')||'').slice(0,6000);
    const schema={type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false};
    const prompt=window.__aiTpl('mail.quickreply')+addrFull(m.from)+'\nBETREFF: '+(m.subject||'')+'\n\nNACHRICHT:\n'+original;
    try{
      window.__aiModuleKey='mailReply';
      const obj=await providerCall(prompt,schema,cfg,[],'analysis',[]);
      const reply=String((obj&&obj.reply)||'').trim();
      if(!reply)throw new Error('Die KI hat keinen Text geliefert.');
      if(po&&po.w&&!po.w.closed){ /* Leseansicht: dasselbe Fenster wird zum Editor mit KI-Text */
        await mxRpMorphToCompose(po,'reply',reply);
        toast('KI-Antwortentwurf eingefügt – bitte vor dem Senden prüfen.');
        return;
      }
      await openCompose({mode:'reply',src:m});
      const b=el('mxBody');const c=MX.compose;
      if(c&&b){b.innerHTML=esc(reply).replace(/\n/g,'<br>')+'<br><br>'+b.innerHTML;c.html=b.innerHTML}
      toast('KI-Antwortentwurf eingefügt – bitte vor dem Senden prüfen.');
    }catch(e){toast('KI-Antwort fehlgeschlagen: '+(e.message||e))}
  },
  async attachToInbox(quiet,mo){
    const m=mo||MX.msg;if(!m||!(m.attachments||[]).length)return {done:0,fail:0};
    if(MX.demo){const n=(m.attachments||[]).length;if(!quiet)toast(n+' Anhang'+(n===1?'':'e')+' in den Fall-Posteingang übernommen (Demo – ohne echten Schreibzugriff).');return {done:n,fail:0};}
    let done=0,fail=0;
    for(const a of m.attachments){
      try{
        const res=await fetch('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/attachment?folder='+encodeURIComponent(m.__folder)+'&uid='+encodeURIComponent(m.uid)+'&idx='+a.index,{credentials:'same-origin'});
        if(!res.ok)throw new Error();
        const buf=new Uint8Array(await res.arrayBuffer());
        let bin='';for(let i=0;i<buf.length;i+=32768)bin+=String.fromCharCode.apply(null,buf.subarray(i,i+32768));
        const mailDay=String(m.date||'').slice(0,10);
        const r2=await fetch('/api/inbox',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:a.filename,mimeType:a.contentType,dataBase64:btoa(bin),receivedDate:mailDay,inboxDate:mailDay})});
        if(!r2.ok)throw new Error();
        done++;
      }catch(_e){fail++}
    }
    if(!quiet)toast(done+' Anhang'+(done===1?'':'e')+' in den Fall-Posteingang übernommen'+(fail?(' – '+fail+' fehlgeschlagen'):'')+'. Zuordnung/KI: Seitenleiste → Posteingang.');
    return {done:done,fail:fail};
  },
  /* Termin aus E-Mail (Nutzerwunsch): manuelles Anlegen – anders als icsImport (nur bei .ics-Anhang). */
  calFromMail(ev){
    const m=MX.msg;if(!m)return;
    closePick();
    const match=mxMatchCase(m.from&&m.from.address);
    const filed=(typeof mxFiledCase==='function')?mxFiledCase(m):null;
    const caseLabel=(filed&&filed.caseLabel)||(match&&match.caseLabel)||'';
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='320px';
    const z=v=>String(v).padStart(2,'0');
    const dv=new Date(Date.now()+86400000);
    const inS='border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:12.5px;margin:0';
    wrap.innerHTML='<div class="grp">Termin aus E-Mail</div>'
      +'<div style="padding:9px 10px;display:flex;flex-direction:column;gap:7px">'
      +'<input id="mxCalTitle" value="'+eat(m.subject||'Termin aus E-Mail')+'" style="'+inS+'">'
      +'<div style="display:flex;gap:6px"><input id="mxCalDate" type="date" value="'+dv.getFullYear()+'-'+z(dv.getMonth()+1)+'-'+z(dv.getDate())+'" style="flex:1;'+inS+'"><input id="mxCalTime" type="time" value="09:00" style="width:96px;'+inS+'"></div>'
      +(caseLabel?'<div style="font-size:11.5px;color:var(--muted)">Fall: '+esc(caseLabel)+'</div>':'')
      +'<button type="button" class="mx-btn pri" id="mxCalGo">Termin anlegen</button></div>';
    positionPick(wrap,ev||{});
    const go=wrap.querySelector('#mxCalGo');
    if(go)go.addEventListener('click',async()=>{
      const title=(wrap.querySelector('#mxCalTitle')||{}).value||m.subject||'Termin aus E-Mail';
      const date=(wrap.querySelector('#mxCalDate')||{}).value||'';
      const time=(wrap.querySelector('#mxCalTime')||{}).value||'09:00';
      if(!date){toast('Bitte ein Datum wählen.');return}
      closePick();
      await A.calCreate(title,date,time,m);
    });
  },
  /* Kern der Termin-Anlage (auch für die Leseansicht): Fall aus Zuordnung/Absender, Rückgabe Erfolg. */
  async calCreate(title,date,time,mo){
    const m=mo||MX.msg;if(!m)return false;
    if(!date){toast('Bitte ein Datum wählen.');return false}
    const filed=(typeof mxFiledCase==='function')?mxFiledCase(m):null;
    const match=filed?null:mxMatchCase(m.from&&m.from.address);
    const caseId=String((filed&&filed.caseId)||(match&&match.caseId)||'');
    const caseLabel=(filed&&filed.caseLabel)||(match&&match.caseLabel)||'';
    const startAt=date+'T'+(time||'09:00')+':00';
    try{
      const body={title:title,description:'Aus E-Mail von '+addrFull(m.from)+' vom '+fmtWhen(m.date,true)+' – Betreff: '+(m.subject||''),startAt:startAt,endAt:startAt,allDay:false,caseId:caseId,caseLabel:caseLabel};
      const out=await jpost('/api/calendar/events',body),event=(out&&out.event)||out||{};
      const sourceId=String(event.id||`mail-${m.uid||m.id||m.date||title}-calendar-${startAt}`);
      if(caseId&&typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({
        sourceModule:'calendar',sourceId:sourceId,action:'created',
        payload:{caseId:caseId,caseLabel:caseLabel,date:date,title:body.title,description:body.description,startAt:body.startAt,endAt:body.endAt}
      });
      toast('Termin angelegt'+(caseLabel?' (Fall: '+caseLabel+')':'')+': '+title+' – '+fmtWhen(startAt,true)+'.');
      return true;
    }catch(e){toast(e.message);return false}
  },
  /* Modul-Schnellanlage aus der E-Mail (Nutzerwunsch): kleines Formular, Ziel-Fall wählbar
     (Vorbelegung: Fall-Zuordnung → Absender-Treffer → aktiver Fall). Schreibt fallübergreifend
     wie der Fall-Posteingang: Frist/Genehmigung/Schuld über die Modul-Importe im Zielfall
     (mxRunInCase → __inboxCrossCaseMutate), Listen-Sektionen über GET+PATCH /stammdaten. */
  async moduleForm(kind,ev){
    const m=MX.msg;if(!m)return;
    try{await loadCases()}catch(_e){}
    if(kind==='aufgabe'||kind==='termin'){try{await mxCalConnsLoad()}catch(_e){}}
    if(!(MX.cases||[]).length){toast('Keine Fälle verfügbar – bitte zuerst einen Fall anlegen/laden.');return}
    closePick();
    const def=mxModuleFormDef(kind,m);if(!def)return;
    const wrap=document.createElement('div');wrap.className='mx-pick mx-pick-contact mx-mfpop';wrap.style.width='330px';
    wrap.innerHTML=mxModuleFormHTML(def,m);
    positionPick(wrap,ev||{});
    mxClampPick(wrap);
    mxModuleFormWire(wrap,def,m,closePick,toast);
  },
  /* E-Mail selbst (.eml) in den Fall-Posteingang übernehmen. */
  async emailToInbox(quiet,mo){
    const m=mo||MX.msg;if(!m)return false;
    if(MX.demo){if(!quiet)toast('E-Mail in den Fall-Posteingang übernommen (Demo – ohne echten Schreibzugriff).');return true;}
    try{
      const subject=String(m.subject||'nachricht').replace(/[^\wäöüÄÖÜß .-]+/g,'_').slice(0,80)||'nachricht';
      const sender=(typeof addrLabel==='function'?addrLabel(m.from):'')||((m.from&&m.from.address)||'');
      let name=subject;try{const d=m.date?new Date(m.date):null;if(typeof window.__fnTplName==='function'){const n=window.__fnTplName('emlMail',{TITEL:subject,ABSENDER:sender},d&&!isNaN(d)?d:null);if(n)name=n;}}catch(_e){}
      name=String(name).replace(/[^\wäöüÄÖÜß .()\-]+/g,'_').slice(0,150)||subject;
      const res=await fetch('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/raw?folder='+encodeURIComponent(m.__folder)+'&uid='+encodeURIComponent(m.uid)+'&name='+encodeURIComponent(name),{credentials:'same-origin'});
      if(!res.ok)throw new Error();
      const buf=new Uint8Array(await res.arrayBuffer());
      let bin='';for(let i=0;i<buf.length;i+=32768)bin+=String.fromCharCode.apply(null,buf.subarray(i,i+32768));
      const mailDay=String(m.date||'').slice(0,10);
      const r2=await fetch('/api/inbox',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:name+'.eml',mimeType:'message/rfc822',dataBase64:btoa(bin),receivedDate:mailDay,inboxDate:mailDay})});
      if(!r2.ok)throw new Error();
      if(!quiet)toast('E-Mail in den Fall-Posteingang übernommen. Zuordnung/KI: Seitenleiste → Posteingang.');
      return true;
    }catch(_e){if(!quiet)toast('E-Mail konnte nicht übernommen werden.');return false}
  },
  /* E-Mail (.eml) UND alle Anlagen in den Fall-Posteingang. */
  async emailAndAttToInbox(mo){
    const m=mo||MX.msg;if(!m)return;
    const okMail=await A.emailToInbox(true,m);
    const att=(m.attachments||[]).length?await A.attachToInbox(true,m):{done:0,fail:0};
    const parts=[];if(okMail)parts.push('E-Mail');if(att.done)parts.push(att.done+' Anlage'+(att.done===1?'':'n'));
    if(parts.length)toast(parts.join(' und ')+' in den Fall-Posteingang übernommen'+(att.fail?(' – '+att.fail+' Anlage(n) fehlgeschlagen'):'')+'. Zuordnung/KI: Seitenleiste → Posteingang.');
    else toast('Übernahme in den Fall-Posteingang fehlgeschlagen.');
  },
  async icsImport(mo){
    const m=mo||MX.msg;if(!m)return false;
    const att=(m.attachments||[]).find(a=>/\.ics$/i.test(a.filename||'')||/calendar/i.test(a.contentType||''));
    if(!att){toast('Keine Termineinladung (.ics) gefunden.');return false}
    try{
      const res=await fetch('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/attachment?folder='+encodeURIComponent(m.__folder)+'&uid='+encodeURIComponent(m.uid)+'&idx='+att.index,{credentials:'same-origin'});
      const text=await res.text();
      let ev=null;
      if(typeof parseIcsComponents==='function'&&typeof componentToEvent==='function'){
        const comp=parseIcsComponents(text).find(c=>c.type==='VEVENT');
        if(comp)ev=componentToEvent(comp);
      }
      if(!ev){
        /* Mini-Fallback: DTSTART/DTEND/SUMMARY reichen fuer die Uebernahme. */
        const g=k=>{const mm2=text.match(new RegExp('^'+k+'[^:]*:(.+)$','m'));return mm2?mm2[1].trim():''};
        const toIso=v=>{const mm3=String(v).match(/^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2}))?/);return mm3?(mm3[1]+'-'+mm3[2]+'-'+mm3[3]+'T'+(mm3[5]||'09')+':'+(mm3[6]||'00')+':'+(mm3[7]||'00')):''};
        ev={title:g('SUMMARY')||('Termin aus E-Mail: '+(m.subject||'')),description:g('DESCRIPTION'),location:g('LOCATION'),startAt:toIso(g('DTSTART')),endAt:toIso(g('DTEND')),allDay:false};
      }
      if(!ev.startAt){toast('Die Einladung enthält keinen lesbaren Termin.');return false}
      const filed=(typeof mxFiledCase==='function')?mxFiledCase(m):null;
      const match=filed?null:mxMatchCase(m.from&&m.from.address);
      const caseId=String((filed&&filed.caseId)||(match&&match.caseId)||'');
      const caseLabel=(filed&&filed.caseLabel)||(match&&match.caseLabel)||'';
      const body={title:ev.title||'Termin',description:ev.description||'',location:ev.location||'',startAt:ev.startAt,endAt:ev.endAt||ev.startAt,allDay:!!ev.allDay,caseId:caseId,caseLabel:caseLabel};
      const out=await jpost('/api/calendar/events',body),event=(out&&out.event)||out||{};
      const sourceId=String(event.id||`mail-${m.uid||m.id||m.date||ev.title||'ics'}-calendar-${ev.startAt}`);
      if(caseId&&typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({
        sourceModule:'calendar',sourceId:sourceId,action:'created',
        payload:{caseId:caseId,caseLabel:body.caseLabel,date:String(ev.startAt).slice(0,10),title:body.title,description:body.description,location:body.location,startAt:body.startAt,endAt:body.endAt}
      });
      toast('Termin übernommen: '+(ev.title||'Termin')+' – '+fmtWhen(ev.startAt,true)+'.');
      return true;
    }catch(e){toast('Termin-Übernahme fehlgeschlagen: '+(e.message||e));return false}
  },
  copyAddr(addr){
    addr=String(addr||'');if(!addr)return;
    try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(addr).then(()=>toast('E-Mail-Adresse kopiert: '+addr),()=>toast('Kopieren nicht möglich.'));return;}}catch(_e){}
    try{const ta=document.createElement('textarea');ta.value=addr;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();toast('E-Mail-Adresse kopiert: '+addr);}catch(_e){toast('Kopieren nicht möglich.')}
  },
  contactPopup(ev){
    const m=MX.msg;if(!m||!m.from)return;closePick();
    const email=m.from.address||'';
    const found=mxContactFind(email);
    const wrap=document.createElement('div');wrap.className='mx-pick mx-pick-contact';wrap.style.width='308px';
    if(found){
      const c=found.c;
      const name=[c.salutation,c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim()||c.institution||email;
      const line=(lbl,v)=>v?'<div style="display:flex;gap:8px;font-size:12.5px;padding:2px 0"><span style="color:var(--muted);min-width:66px;flex:0 0 auto">'+lbl+'</span><span style="word-break:break-word">'+esc(v)+'</span></div>':'';
      wrap.innerHTML='<div class="grp">Kontakt · '+(found.scope==='case'?'Fall-Adressbuch':'Büro-Adressbuch')+'</div>'
        +'<div style="padding:9px 12px"><div style="font-weight:700;font-size:13px;margin-bottom:5px">'+esc(name)+'</div>'
        +line('Rolle',c.role)+line('Institution',c.institution)+line('E-Mail',c.email)+line('Telefon',c.phone||c.mobile)+line('Ort',[c.postal,c.city].filter(Boolean).join(' '))+'</div>';
    }else{
      const dn=String(m.from.name||'').replace(/[<>"]/g,'').trim();const parts=dn.split(/\s+/).filter(Boolean);
      const gFirst=parts.length>1?parts.slice(0,-1).join(' '):'';const gLast=parts.length?parts[parts.length-1]:'';
      wrap.innerHTML='<div class="grp">Unbekannter Kontakt</div>'
        +'<div style="padding:10px 12px 4px;font-size:12.5px;color:var(--muted)">„'+esc(email)+'“ ist noch nicht im Adressverzeichnis.</div>'
        +'<div style="display:flex;gap:8px;padding:8px 12px 6px"><button type="button" class="mx-btn pri" data-act="new" style="flex:1">Neu</button><button type="button" class="mx-btn" data-act="add" style="flex:1">Zu Kontakt</button></div>'
        +'<div id="mxContactForm"></div>';
      wrap.addEventListener('click',e=>{
        const b=e.target.closest('button[data-act]');if(!b)return;
        const act=b.dataset.act;
        if(act==='new'){mxContactFormNew(wrap,email,gFirst,gLast);}
        else if(act==='add'){mxContactFormAdd(wrap,email);}
        else if(act==='savenew'){
          const g=id=>{const el2=wrap.querySelector('#'+id);return el2?String(el2.value||'').trim():'';};
          const data={status:'aktiv',salutation:g('mxcSal'),role:g('mxcRole'),firstName:g('mxcFirst'),lastName:g('mxcLast'),institution:g('mxcInst'),phone:g('mxcPhone'),email:g('mxcEmail')};
          if(!data.firstName&&!data.lastName&&!data.institution){toast('Bitte mindestens Name oder Institution angeben.');return;}
          closePick();
          if(MX.demo){mxDemoAddContact(data);toast('Kontakt im Büro-Adressbuch angelegt (Demo – nicht dauerhaft gespeichert).');return;}
          fetch('/api/office-contacts',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})}).then(r=>r.ok?r.json():Promise.reject()).then(()=>toast('Kontakt im Büro-Adressbuch angelegt.')).catch(()=>toast('Kontakt konnte nicht gespeichert werden.'));
        }else if(act==='saveadd'){
          const sel=wrap.querySelector('#mxcSel');const rows=wrap.__baRows||[];const r=rows[Number(sel&&sel.value)];
          if(!r){toast('Bitte einen Kontakt wählen.');return;}
          closePick();
          const data=Object.assign({},r,{email:email});delete data.id;delete data.__buero;delete data.__merged;delete data.key;
          if(MX.demo){mxDemoAddContact(data);toast('E-Mail-Adresse dem Kontakt hinzugefügt (Demo – nicht dauerhaft gespeichert).');return;}
          fetch('/api/office-contacts/'+encodeURIComponent(r.id),{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})}).then(r2=>r2.ok?0:Promise.reject()).then(()=>toast('E-Mail-Adresse dem Kontakt hinzugefügt.')).catch(()=>toast('Änderung konnte nicht gespeichert werden.'));
        }
      });
    }
    positionPick(wrap,ev);
  },
  accounts(){openAccountManager()},
  compose(){openCompose({mode:'new'})},
  reply(kind){const m=MX.msg;if(m&&!m.__draftView)openCompose({mode:kind,src:m})},
  async editDraft(id){
    const d=MX.drafts.find(x=>x.id===id);if(!d)return;
    if(d.data?.__sentReceipt){toast(d.data.__error||'Bereits gesendet. Die Falldokumentation wird ergänzt.');return}
    if(d.kind==='scheduled'){
      /* Zeitplan aufheben, sonst wuerde der Server-Scheduler die alte Fassung trotzdem senden. */
      try{await jpost('/api/mailbox/drafts',{id:d.id,accountId:d.accountId,kind:'draft',data:d.data});await loadDrafts();renderRail()}catch(error){toast('Zeitplan konnte nicht aufgehoben werden. Die geplante Nachricht bleibt unverändert. '+error.message);return}
      toast('Zeitplan aufgehoben – als Entwurf geöffnet.');
    }
    if(Array.isArray(MX.minimized)&&MX.minimized.some(c=>c&&String(c.draftId)===String(id))){
      MX.minimized=MX.minimized.filter(c=>!(c&&String(c.draftId)===String(id)));mxPersistMinimized();renderComposeDock();
    }
    openCompose({mode:'draft',draft:d});
  },
  async delDraft(id){
    try{await api('/api/mailbox/drafts/'+encodeURIComponent(id),{method:'DELETE'});MX.drafts=MX.drafts.filter(d=>d.id!==id);if(Array.isArray(MX.minimized)&&MX.minimized.some(c=>c&&String(c.draftId)===String(id))){MX.minimized=MX.minimized.filter(c=>!(c&&String(c.draftId)===String(id)));mxPersistMinimized();renderComposeDock();}MX.msg=null;MX.sel=null;loadList(true);renderRail()}
    catch(e){toast(e.message)}
  }
};
window.__mx=A;

/* Kleines Positions-Popup (Verschieben-Auswahl, Kontakt-Picker) */
function closePick(){if(MX.pick){try{MX.pick.remove()}catch(_e){}MX.pick=null;document.removeEventListener('mousedown',pickOutside,true)}}
function pickOutside(e){if(MX.pick&&!MX.pick.contains(e.target))closePick()}
function positionPick(wrap,ev){
  const hostBody=el('modalBody');hostBody.appendChild(wrap);MX.pick=wrap;
  /* Am angeklickten Element verankern – fixed + Viewport-Koordinaten (modalBody ist nicht positioniert,
     darum landete das Popup vorher oben links). */
  wrap.style.position='fixed';
  const vw=window.innerWidth||1200,vh=window.innerHeight||800;
  const pw=wrap.offsetWidth||340,ph=wrap.offsetHeight||300;
  let x=Math.round(vw/2-pw/2),y=Math.round(vh/2-ph/2),placed=false,anchorBtn=null;
  const t=ev&&(ev.currentTarget||ev.target);
  if(t&&t.getBoundingClientRect){
    const btn=(t.closest&&t.closest('button'))||t;
    const r=btn.getBoundingClientRect();
    if(r.width||r.height){anchorBtn=btn;x=r.left;y=r.bottom+6;placed=true;if(y+ph>vh-8)y=r.top-ph-6;}
  }
  if(!placed&&MX.__pickAnchor&&document.contains(MX.__pickAnchor)){
    const r2=MX.__pickAnchor.getBoundingClientRect();
    if(r2.width||r2.height){x=r2.left;y=r2.bottom+6;placed=true;if(y+ph>vh-8)y=r2.top-ph-6;}
  }
  /* Fallback auf die Maus-Koordinaten: nötig, wenn das Popup aus einem gerade geschlossenen Menü
     geöffnet wird (z. B. „Aufgabe/Termin aus E-Mail" aus dem …-Menü) – dann ist das Zielelement schon
     aus dem DOM entfernt und liefert eine Null-Position. */
  if(!placed&&ev&&typeof ev.clientX==='number'&&(ev.clientX||ev.clientY)){
    x=ev.clientX;y=ev.clientY+8;placed=true;if(y+ph>vh-8)y=ev.clientY-ph-8;
  }
  if(anchorBtn)MX.__pickAnchor=anchorBtn;
  wrap.style.left=Math.max(8,Math.min(x,vw-pw-8))+'px';
  wrap.style.top=Math.max(8,Math.min(y,vh-ph-8))+'px';
  setTimeout(()=>document.addEventListener('mousedown',pickOutside,true),0);
}

/* =============================== Verfassen =============================== */
function stripHtmlToText(html){const d=document.createElement('div');d.innerHTML=String(html||'');return d.textContent||''}
function quoteBlock(src){
  const head='Am '+fmtWhen(src.date,true)+' schrieb '+esc(addrFull(src.from))+':';
  const inner=src.__htmlRaw||src.html||('<pre style="font:inherit;white-space:pre-wrap">'+esc(src.text||'')+'</pre>');
  return '<br><br><div style="color:#66737f;font-size:12px">'+head+'</div><blockquote style="border-left:3px solid #c9d3dc;margin:4px 0 0;padding:4px 0 4px 12px">'+inner+'</blockquote>';
}
function defaultAccountId(){
  /* Einheitliches Einstellungsmenü (27.08.2026): Das ist der WIRKORT des Standard-
     Ausgangskontos. Reihenfolge: zwingende Vorgabe (Büro/Rolle/Person) > eigene Wahl am KONTO
     (MX.prefs.defaultAccountId - dieselbe, die das Einstellungsmenü und der Mail-Block
     schreiben) > überschreibbare Vorgabe > Büro-Altvorgabe (ui_prefs) > aktuelles/erstes Konto.
     Der frühere Browser-Zwischenschritt (bueroLocal) ist entfallen: eine zweite persönliche
     Wahl, die von der ersten stets geschlagen wurde und deshalb wirkungslos aussah. Ein noch
     vorhandener Altwert wird beim Öffnen der Einstellungen einmalig ans Konto übernommen.
     Unbekannte Konto-Ids verwirft accById wie bisher still. */
  try{
    var _zv=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('versand.standardkonto');
    if(_zv&&_zv.zwingend&&_zv.wert&&accById(String(_zv.wert)))return String(_zv.wert);
  }catch(_e){}
  const pref=MX.prefs&&MX.prefs.defaultAccountId;
  if(pref&&accById(pref))return pref;
  /* Altwert aus dem Browser: gilt nur noch, solange am Konto nichts steht (siehe oben). */
  try{var _ew=window.bueroLocal&&window.bueroLocal.defaultSendAccount;if(_ew&&accById(String(_ew)))return String(_ew);}catch(_e){}
  try{if(_zv&&_zv.wert&&accById(String(_zv.wert)))return String(_zv.wert);}catch(_e){}
  /* Büroweite Vorgabe (Admin-Panel, ui_prefs), wenn kein persönliches Standardkonto gesetzt ist. */
  try{var _bv=window.__uiPrefs&&window.__uiPrefs.defaultSendAccount;if(_bv&&accById(_bv))return _bv;}catch(_e){}
  if(MX.cur.scope==='account'&&accById(MX.cur.accountId))return MX.cur.accountId;
  return MX.accounts.length?MX.accounts[0].id:'';
}
async function openCompose(opts){
  opts=opts||{};if((!opts.mode||opts.mode==='new')&&!opts.to){const def=window.__abDefaultRecipient?.('mail');if(def?.email)opts={...opts,to:{name:def.person?.name||def.institution||[def.firstName,def.lastName].filter(Boolean).join(' '),email:def.email,contactLink:window.__abModernLink?.(def.contact,def.person)}};}
  const forPop=!!(opts&&opts.__forPopout); /* Leseansicht-Morph: nur das Compose-Objekt bauen, Modal unberührt */
  if(!forPop){
    closePick();
    /* Ein bereits offenes Verfassen-Fenster nicht verwerfen, sondern minimieren (als Entwurf sichern). */
    if(MX.compose&&window.__mxC&&window.__mxC.minimize){try{await window.__mxC.minimize()}catch(_e){}if(mxMobileActive()&&MX.compose)return}
  }
  const prefs=await loadPrefs();
  const c={contactLink:opts.to?.contactLink||null,accountId:defaultAccountId(),to:[],cc:[],bcc:[],subject:'',html:'',attachments:[],doku:false,dokuCase:'',draftId:null,showCc:false,minimized:false,sendAt:'',priority:'normal',caseCtx:null};
  /* Fallwechsler-Vorbelegung: der aktuell in der App geoeffnete Fall (falls vorhanden). */
  try{if(typeof window.caseIdentityOf==='function'&&window.state&&window.caseIdentityOf(window.state)){const _cid=window.caseIdentityOf(window.state);c.caseCtx={id:String(_cid),label:(window.caseLabelOf&&window.caseLabelOf(window.state))||String(_cid),data:(window.state.caseData||{})};}}catch(_e){}
  const src=opts.src;
  let quote='';
  if(opts.mode==='reply'&&src){
    c.accountId=src.__acc;c.to=[addrPickFrom(src)];c.subject=reSubject(src.subject,'Re');quote=quoteBlock(src);
  }else if(opts.mode==='replyAll'&&src){
    c.accountId=src.__acc;c.to=[addrPickFrom(src)];
    const own=String((accById(src.__acc)||{}).email||'').toLowerCase();
    (src.to||[]).concat(src.cc||[]).forEach(a=>{
      if(a&&a.address&&a.address.toLowerCase()!==own&&!c.to.some(x=>x.address===a.address)&&!c.cc.some(x=>x.address===a.address))c.cc.push({name:a.name||'',address:a.address});
    });
    c.showCc=c.cc.length>0;c.subject=reSubject(src.subject,'Re');quote=quoteBlock(src);
  }else if(opts.mode==='forward'&&src){
    c.accountId=src.__acc;c.subject=reSubject(src.subject,'Fw');quote=quoteBlock(src);
    c.fwd=src;/* Anhaenge der Quelle beim Senden mitschicken (werden serverseitig neu geladen? nein - Client laedt sie) */
  }else if(opts.mode==='draft'&&opts.draft){
    const d=opts.draft.data||{};
    c.accountId=opts.draft.accountId||c.accountId;c.draftId=opts.draft.id;
    c.to=parseAddrList(d.to);c.cc=parseAddrList(d.cc);c.bcc=parseAddrList(d.bcc);
    c.showCc=!!(d.cc||d.bcc);c.subject=d.subject||'';c.html=d.html||'';
    c.contactLink=d.contactLink||null;c.attachments=(d.attachments||[]).slice();c.doku=!!d.dokuCase;c.dokuCase=d.dokuCase||'';c.priority=d.priority||'normal';
    if(mxMobileActive()){c.caseCtx=d.caseContext?{...d.caseContext,data:mxCaseDataById(d.caseContext.id)}:d.dokuCase?{id:d.dokuCase,label:d.dokuCase,data:mxCaseDataById(d.dokuCase)}:null;c.sendAt=d.plannedSendAt||'';c.pendingForward=d.pendingForward||[];c.forwardSource=d.forwardSource||null;}
  }
  /* Tier 1: Signatur nach Rangfolge (Konto > persoenlich > Buero) + Einstellungen fuer
     Signatur-Position und Zitierstil. Entwuerfe bleiben unangetastet (gespeicherter Text zaehlt). */
  if(opts.mode!=='draft'){
    const sigBlock=mxSigBlock(await mxSignatureText(c.accountId));
    const qs=(prefs.quoteStyle==='bottom')?'bottom':'top';
    const sp=(prefs.signaturePosition==='below')?'below':'above';
    if(!quote)c.html=sigBlock;
    else if(qs==='bottom')c.html=quote+(sigBlock||'<br><br>');
    else c.html=(sp==='below')?(quote+sigBlock):(sigBlock+quote);
    if(opts.to&&opts.to.email){
      c.to=[{name:opts.to.name||'',address:opts.to.email}];
      if(opts.to.subject)c.subject=opts.to.subject;
    }
    if(prefs.defaultBcc){
      parseAddrList(prefs.defaultBcc).forEach(a=>{if(!c.bcc.some(x=>x.address.toLowerCase()===a.address.toLowerCase()))c.bcc.push(a)});
      if(c.bcc.length)c.showCc=true;
    }
    try{
      if(prefs.archiveToDoku&&typeof window.caseIdentityOf==='function'&&window.state&&window.caseIdentityOf(window.state)){
        c.doku=true;c.dokuCase=window.caseIdentityOf(window.state);
      }
    }catch(_e){}
  }
  if(forPop)return c; /* Leseansicht-Morph: der Aufrufer verdrahtet das Fenster selbst (mxPopoutInto) */
  loadTemplates().catch(()=>{});
  MX.compose=c;
  renderCompose();
  if(opts.mode==='forward'&&src&&(src.attachments||[]).length)await pullForwardAttachments(src,c);
  loadCases().then(()=>{if(MX.compose===c)renderComposeDoku()});
}
function addrPickFrom(src){const a=(src.replyTo&&src.replyTo[0])||src.from||{};return {name:a.name||'',address:a.address||''}}
function reSubject(s,prefix){s=String(s||'').trim();return new RegExp('^'+prefix+':','i').test(s)?s:prefix+': '+s}
function parseAddrList(v){
  /* Kommata in Anfuehrungszeichen ("Amt, Stadt" <amt@stadt.de>) duerfen NICHT trennen. */
  const parts=[];let cur='',inQ=false,inA=false;
  for(const ch of String(v||'')){
    if(ch==='"')inQ=!inQ;
    else if(ch==='<')inA=true;
    else if(ch==='>')inA=false;
    if((ch===','||ch===';')&&!inQ&&!inA){if(cur.trim())parts.push(cur.trim());cur='';continue}
    cur+=ch;
  }
  if(cur.trim())parts.push(cur.trim());
  return parts.map(x=>{const m=x.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);return m?{name:m[1].trim(),address:m[2].trim()}:{name:'',address:x.replace(/^"|"$/g,'')}});
}
function joinAddrList(list){return (list||[]).map(a=>a.name?a.name+' <'+a.address+'>':a.address).join(', ')}
async function pullForwardAttachments(src,c){
  for(const a of src.attachments||[]){
    try{
      const res=await fetch('/api/mailbox/accounts/'+encodeURIComponent(src.__acc)+'/attachment?folder='+encodeURIComponent(src.__folder)+'&uid='+encodeURIComponent(src.uid)+'&idx='+a.index,{credentials:'same-origin'});
      if(!res.ok)continue;
      const buf=new Uint8Array(await res.arrayBuffer());
      let bin='';for(let i=0;i<buf.length;i+=32768)bin+=String.fromCharCode.apply(null,buf.subarray(i,i+32768));
      c.attachments.push({filename:a.filename,mimeType:a.contentType,dataBase64:btoa(bin)});
    }catch(_e){}
  }
  if(MX.compose===c)renderComposeAtts();
}
function chipHTML(list,field,a,idx){
  return '<span class="mx-chip'+(isMailAddr(a.address)?'':' bad')+'" title="'+eat(a.address)+'"><span class="nm">'+esc(a.name||a.address)+'</span><button type="button" title="Entfernen" onclick="window.__mxC.rmChip(\''+field+'\','+idx+')">×</button></span>';
}
function renderCompose(){
  const hostBody=el('modalBody');if(!hostBody)return;
  let box=el('mxCompose');
  if(!MX.compose){if(box)box.remove();renderComposeDock();return}
  if(!box){box=document.createElement('div');box.className='mx-compose';box.id='mxCompose';hostBody.appendChild(box)}
  const c=MX.compose;
  const accOpts=MX.accounts.map(a=>'<option value="'+eat(a.id)+'"'+(a.id===c.accountId?' selected':'')+'>'+esc(a.label+(a.email?' – '+a.email:''))+'</option>').join('');
  box.innerHTML='<div class="mx-comp-head"><span class="t">'+esc(c.subject||'Neue Nachricht')+'</span>'
    +'<button type="button" class="mx-ib" title="Minimieren – wird als Entwurf gesichert" onclick="window.__mxC.minimize()">'+ic('minimize')+'</button>'
    +'<button type="button" class="mx-ib" title="In neuem Fenster öffnen" onclick="window.__mxC.popout()">'+ic('popout')+'</button>'
    +'<button type="button" class="mx-ib" title="Als Entwurf speichern und schließen" onclick="window.__mxC.saveDraft(true)">'+ic('save')+'</button>'
    +'<button type="button" class="mx-ib" title="Verwerfen" onclick="window.__mxC.discard()">'+ic('x')+'</button></div>'
    +'<div class="mx-comp-fields">'
    +'<div class="mx-field"><label>Von</label><div class="chips"><select style="flex:1;border:none;outline:none;background:transparent;font-size:12.5px;color:#2b3b47" onchange="window.__mxC.set(\'accountId\',this.value)">'+accOpts+'</select></div></div>'
    +'<div class="mx-field"><label>An</label><div class="chips" id="mxToChips"></div>'
      +'<button type="button" class="mx-ib" title="Aus dem Adressverzeichnis wählen" onclick="window.__mxC.pick(event,\'to\')">'+ic('book')+'</button>'
      +(c.showCc?'':'<button type="button" class="mx-btn" style="height:25px;padding:0 10px;font-size:11.5px" onclick="window.__mxC.set(\'showCc\',true)">Cc/Bcc</button>')+'</div>'
    +(c.showCc?'<div class="mx-field"><label>Cc</label><div class="chips" id="mxCcChips"></div><button type="button" class="mx-ib" title="Aus dem Adressverzeichnis wählen" onclick="window.__mxC.pick(event,\'cc\')">'+ic('book')+'</button></div>'
      +'<div class="mx-field"><label>Bcc</label><div class="chips" id="mxBccChips"></div><button type="button" class="mx-ib" title="Aus dem Adressverzeichnis wählen" onclick="window.__mxC.pick(event,\'bcc\')">'+ic('book')+'</button></div>':'')
    +'<div class="mx-field"><label>Betreff</label><input class="plain" id="mxSubject" value="'+eat(c.subject)+'" oninput="window.__mxC.set(\'subject\',this.value,true)"></div>'
    +'<div class="mx-field mx-compcase"><label>Fall</label><button type="button" class="mx-casepick'+(c.caseCtx&&c.caseCtx.id?'':' is-buero')+'" title="Fall für diese E-Mail wählen – füllt die Platzhalter und die Falldokumentation" onclick="window.__mxC.casePick(event)"><span class="mx-casepick-t">'+mxCaseCtxLabel(c)+'</span><span class="mx-casepick-cv">▾</span></button></div>'
    +'</div>'
    +'<div class="mx-comp-tools">'
    +tbtn('bold','Fett','bold')+tbtn('italic','Kursiv','italic')+tbtn('underline','Unterstrichen','underline')+tbtn('strikeThrough','Durchgestrichen','strike')
    +'<span class="sep"></span>'
    +mxFontSelectHTML('mx-font-select','window.__mxC.rememberFont()','window.__mxC.font(this.value);this.value=""')
    +'<span class="sep"></span>'
    +tbtn('insertUnorderedList','Aufzählung','ul')+tbtn('insertOrderedList','Nummerierte Liste','ol')+tbtn('outdent','Einzug verringern','outdent')+tbtn('indent','Einzug erhöhen','indent')
    +'<span class="sep"></span>'
    +tbtn('justifyLeft','Linksbündig','alignL')+tbtn('justifyCenter','Zentriert','alignC')+tbtn('justifyRight','Rechtsbündig','alignR')
    +'<span class="sep"></span>'
    +'<button type="button" class="mx-ib" title="Link einfügen" onmousedown="event.preventDefault();window.__mxC.link(event)">'+ic('link')+'</button>'
    +'<button type="button" class="mx-ib" title="Tabelle einfügen" onmousedown="event.preventDefault();window.__mxC.table(event)">'+ic('table')+'</button>'
    +tbtn('removeFormat','Formatierung entfernen','eraser')
    +'<span class="sep"></span>'
    +'<label class="mx-ib" title="Datei anhängen" style="cursor:pointer">'+ic('clip')+'<input type="file" multiple hidden onchange="window.__mxC.attach(this)"></label>'+'<button type="button" class="mx-ib" title="Aus dem Datei-Explorer anhängen" onclick="window.__dokDateiNeben(this,&quot;Als Anlage anhängen&quot;)">'+ic('folder')+'</button>'
    +'<button type="button" class="mx-ib" title="Signatur einfügen" onclick="window.__mxC.sig()">'+ic('sig')+'</button>'
    +'<button type="button" class="mx-ib" title="Vorlage einfügen" onclick="window.__mxC.tplPick(event)">'+ic('file')+'</button>'
    +'</div>'
    +'<div class="mx-comp-body" id="mxBody" contenteditable="true"></div>'
    +'<div class="mx-comp-atts" id="mxCompAtts"></div>'
    +'<div class="mx-comp-foot">'
    +'<button type="button" class="mx-btn pri" onclick="window.__mxC.send()">'+ic('send')+'Senden</button>'
    +'<button type="button" class="mx-btn" onclick="window.__mxC.saveDraft(false)">'+ic('save')+'Entwurf</button>'
    +'<select class="mx-priosel" title="Priorität der Nachricht" onchange="window.__mxC.set(\'priority\',this.value,true)">'
    +'<option value="normal"'+(c.priority!=='high'&&c.priority!=='low'?' selected':'')+'>Priorität: Normal</option>'
    +'<option value="high"'+(c.priority==='high'?' selected':'')+'>Priorität: Hoch ❢</option>'
    +'<option value="low"'+(c.priority==='low'?' selected':'')+'>Priorität: Niedrig ↓</option>'
    +'</select>'
    +'<button type="button" class="mx-ib" title="Später senden – Zeitpunkt wählen" onclick="window.__mxC.schedulePick(event)">'+ic('clock')+'</button>'
    +(c.sendAt?'<span class="mx-tag" title="Geplanter Versand – der Server sendet zum Zeitpunkt">'+ic('clock')+' '+esc(fmtWhen(c.sendAt,true))+' <button type="button" style="border:none;background:none;cursor:pointer;color:#8f2b25;padding:0 2px;font-size:13px" title="Zeitplan entfernen" onclick="window.__mxC.set(\'sendAt\',\'\')">×</button></span>':'')
    +'<span class="sp"></span>'
    +'<span class="mx-doku" id="mxDoku"></span>'
    +'</div>'
    +'<div id="mxAiHost"></div>';
  el('mxBody').innerHTML=c.html||'';
  el('mxBody').addEventListener('input',()=>{c.html=el('mxBody').innerHTML;mxAiTipToggle(el('mxBody'))});
  el('mxBody').addEventListener('keydown',mxAiInlineKeydown); /* @KI-Inline-Befehl (Enter) */
  mxAiTipToggle(el('mxBody'));
  ['to','cc','bcc'].forEach(f=>renderChips(f));
  renderComposeAtts();renderComposeDoku();renderComposeDock();renderComposeAi();
}
function renderChips(field){
  const host=el('mx'+field[0].toUpperCase()+field.slice(1)+'Chips');
  const c=MX.compose;if(!host||!c)return;
  host.innerHTML=c[field].map((a,i)=>chipHTML(c[field],field,a,i)).join('')
    +'<input placeholder="'+(field==='to'&&!c.to.length?'E-Mail-Adresse oder Name eingeben …':'')+'" data-f="'+field+'"'
    +' onkeydown="window.__mxC.chipKey(event,this)" onblur="window.__mxC.chipCommit(this)" oninput="window.__mxC.chipSuggest(event,this)">';
}
function renderComposeAtts(){
  const host=el('mxCompAtts');const c=MX.compose;if(!host||!c)return;
  host.innerHTML=c.attachments.map((a,i)=>'<span class="mx-att" title="'+eat(a.filename)+'">'+ic('clip')
    +'<span class="nm">'+esc(a.filename)+'</span><span class="sz">'+esc(fmtSize(a.dataBase64?a.dataBase64.length*0.75:0))+'</span>'
    +'<button type="button" style="border:none;background:none;color:#6d87a0;cursor:pointer;padding:0" title="Entfernen" onclick="window.__mxC.rmAtt('+i+')">×</button></span>').join('');
}
function renderComposeDoku(){
  const host=el('mxDoku');const c=MX.compose;if(!host||!c)return;
  const cases=MX.cases||[];
  host.innerHTML='<input type="checkbox" id="mxDokuChk"'+(c.doku?' checked':'')+' onchange="window.__mxC.set(\'doku\',this.checked)"><label for="mxDokuChk">In Falldokumentation</label>'
    +'<select '+(c.doku?'':'disabled ')+'onchange="window.__mxC.set(\'dokuCase\',this.value)">'
    +'<option value="">Fall wählen …</option>'
    +cases.map(k=>'<option value="'+eat(k.id)+'"'+(String(k.id)===String(c.dokuCase)?' selected':'')+'>'+esc(mxCaseDisplay(k))+'</option>').join('')
    +'</select>';
}
/* Tabellen-HTML fuer den Mail-Editor (E-Mail-sicher): Zellen mit Inline-Styles, weil externe
   Clients <style>-Bloecke und Klassen entfernen. */
function mxTableHTML(rows,cols,head){
  const bd='1px solid #c7d2dc';
  let h='<table style="border-collapse:collapse;width:100%;margin:6px 0;font-size:13px" cellspacing="0"><tbody>';
  for(let r=0;r<rows;r++){
    h+='<tr>';
    for(let cc=0;cc<cols;cc++){
      if(head&&r===0)h+='<th style="border:'+bd+';padding:5px 8px;background:#eef3f8;text-align:left;font-weight:600">&nbsp;</th>';
      else h+='<td style="border:'+bd+';padding:5px 8px">&nbsp;</td>';
    }
    h+='</tr>';
  }
  h+='</tbody></table><p><br></p>';
  return h;
}
/* Dock der minimierten Verfassen-Fenster (Nutzerwunsch): je Eintrag ein Tab unten; Klick holt
   die Mail zurueck, das x schliesst nur den Tab (der Entwurf bleibt im Ordner "Entwuerfe"). */
/* Persistenz der minimierten Editoren (Nutzerwunsch): die minimierten Entwürfe liegen als
   kind:'draft' auf dem Server; hier merken wir nur ihre Reihenfolge/IDs, damit der Dock ein
   Schließen+Neuöffnen des Postfachs übersteht. Schlüssel je Nutzer über den Server-Draftbestand
   entkoppelt (fremde IDs werden beim Wiederherstellen einfach nicht gefunden). */
const MX_MIN_KEY='mailx-minimized-v1';
function mxPersistMinimized(){
  try{
    const ids=(Array.isArray(MX.minimized)?MX.minimized:[]).map(c=>c&&c.draftId).filter(Boolean).map(String);
    if(ids.length)localStorage.setItem(MX_MIN_KEY,JSON.stringify(ids));else localStorage.removeItem(MX_MIN_KEY);
  }catch(_e){}
}
/* Compose-Objekt aus einem gespeicherten Entwurf aufbauen (ohne Signatur/Neurendern) - dieselben
   Felder wie der Entwurf-Zweig von openCompose. */
function mxComposeFromDraft(draft){
  const d=(draft&&draft.data)||{};
  return {contactLink:d.contactLink||null,accountId:draft.accountId||defaultAccountId(),to:parseAddrList(d.to),cc:parseAddrList(d.cc),bcc:parseAddrList(d.bcc),
    subject:d.subject||'',html:d.html||'',attachments:(d.attachments||[]).slice(),doku:!!d.dokuCase,dokuCase:d.dokuCase||'',
    draftId:draft.id,showCc:!!(d.cc||d.bcc),minimized:true,pendingForward:d.pendingForward||[],forwardSource:d.forwardSource||null,sendAt:d.plannedSendAt||'',priority:d.priority||'normal',caseCtx:d.caseContext?{...d.caseContext,data:mxCaseDataById(d.caseContext.id)}:null};
}
/* Beim Öffnen des Postfachs: minimierte Editoren aus den gespeicherten IDs + MX.drafts rekonstruieren.
   Setzt voraus, dass loadDrafts() bereits gelaufen ist. Verwaiste IDs (Entwurf inzwischen gesendet/
   gelöscht) werden ausgesiebt und die gespeicherte Liste bereinigt. */
function mxRestoreMinimized(){
  MX.minimized=[];
  let ids=[];
  try{const raw=localStorage.getItem(MX_MIN_KEY);if(raw){const a=JSON.parse(raw);if(Array.isArray(a))ids=a.map(String);}}catch(_e){}
  if(!ids.length)return;
  const byId={};(MX.drafts||[]).forEach(d=>{if(d&&d.id&&d.kind==='draft')byId[String(d.id)]=d;});
  const kept=[];
  ids.forEach(id=>{const dr=byId[id];if(dr){MX.minimized.push(mxComposeFromDraft(dr));kept.push(id);}});
  if(kept.length!==ids.length){try{if(kept.length)localStorage.setItem(MX_MIN_KEY,JSON.stringify(kept));else localStorage.removeItem(MX_MIN_KEY);}catch(_e){}}
}
function renderComposeDock(){
  const hostBody=el('modalBody');if(!hostBody)return;
  let dock=el('mxCompDock');
  const mins=Array.isArray(MX.minimized)?MX.minimized:[];
  if(!mins.length){if(dock)dock.remove();return}
  if(!dock){dock=document.createElement('div');dock.className='mx-compdock';dock.id='mxCompDock';hostBody.appendChild(dock)}
  dock.innerHTML=mins.map((c,i)=>{
    const title=c.subject||'Neue Nachricht';
    return '<div class="mx-mintab" title="'+eat(title)+' – zum Öffnen anklicken" onclick="window.__mxC.restore('+i+')">'
      +ic('mail')+'<span class="t">'+esc(title)+'</span>'
      +'<button type="button" class="mx-minx" title="Schließen – bleibt als Entwurf gespeichert" onclick="event.stopPropagation();window.__mxC.closeMin('+i+')">'+ic('x')+'</button>'
      +'</div>';
  }).join('');
}
const C={
  set(k,v,silent){const c=MX.compose;if(!c)return;c[k]=v;if(k==='showCc'||k==='doku')renderCompose();else if(k==='dokuCase'){}else if(!silent)renderCompose();if(k==='subject'){const t=document.querySelector('#mxCompose .mx-comp-head .t');if(t)t.textContent=v||'Neue Nachricht'}},
  rmChip(field,idx){const c=MX.compose;if(!c)return;c[field].splice(idx,1);renderChips(field)},
  chipKey(ev,input){
    if(ev.key==='Enter'||ev.key===','||ev.key===';'){ev.preventDefault();C.chipCommit(input)}
    else if(ev.key==='Backspace'&&!input.value){const c=MX.compose,f=input.dataset.f;if(c&&c[f].length){c[f].pop();renderChips(f);const ni=document.querySelector('#mx'+f[0].toUpperCase()+f.slice(1)+'Chips input');if(ni)ni.focus()}}
  },
  chipCommit(input){
    const v=String(input.value||'').trim().replace(/[,;]+$/,'');if(!v)return;
    const c=MX.compose,f=input.dataset.f;if(!c)return;
    input.value=''; // Verhindert erneutes Committen beim Blur während des Chip-Neuaufbaus.
    parseAddrList(v).forEach(a=>{if(!c[f].some(x=>x.address.toLowerCase()===a.address.toLowerCase()))c[f].push(a)});
    renderChips(f);
    const ni=document.querySelector('#mx'+f[0].toUpperCase()+f.slice(1)+'Chips input');if(ni)ni.focus();
  },
  async chipSuggest(ev,input){
    const q=String(input.value||'').trim().toLowerCase();
    if(q.length<2){closePick();return}
    const all=await loadContacts();
    const hits=all.filter(k=>(k.name+' '+k.email+' '+k.sub).toLowerCase().includes(q)).slice(0,12);
    closePick();if(!hits.length)return;
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='320px';
    wrap.innerHTML='<div class="rows">'+hits.map((k,i)=>'<div class="row" data-i="'+i+'"><b>'+esc(k.name)+'</b><span>'+esc(k.email)+(k.sub?' · '+esc(k.sub):'')+'</span></div>').join('')+'</div>';
    positionPick(wrap,{target:input});
    wrap.addEventListener('mousedown',e=>{
      const r=e.target.closest('.row');if(!r)return;
      e.preventDefault();
      const k=hits[Number(r.dataset.i)];const c=MX.compose,f=input.dataset.f;
      if(c&&!c[f].some(x=>x.address.toLowerCase()===k.email.toLowerCase()))c[f].push({name:k.name,address:k.email});
      closePick();renderChips(f);
      const ni=document.querySelector('#mx'+f[0].toUpperCase()+f.slice(1)+'Chips input');if(ni)ni.focus();
    });
  },
  async pick(ev,field){
    ev.stopPropagation();
    const all=await loadContacts();
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';
    const rows=list=>list.map((k,i)=>'<div class="row" data-e="'+eat(k.email)+'" data-n="'+eat(k.name)+'"><b>'+esc(k.name)+'</b><span>'+esc(k.email)+(k.sub?' · '+esc(k.sub):'')+'</span></div>').join('');
    const groups=[...new Set(all.map(k=>k.group))];
    const body=()=>groups.map(g=>{
      const list=all.filter(k=>k.group===g&&(!wrap.__q||(k.name+' '+k.email+' '+k.sub).toLowerCase().includes(wrap.__q)));
      return list.length?'<div class="grp">'+esc(g)+'</div>'+rows(list):'';
    }).join('')||'<div class="mx-empty">Keine Kontakte mit E-Mail-Adresse gefunden.</div>';
    wrap.innerHTML='<input placeholder="Kontakte durchsuchen …"><div class="rows">'+body()+'</div>';
    positionPick(wrap,ev);
    const inp=wrap.querySelector('input');inp.focus();
    inp.addEventListener('input',()=>{wrap.__q=inp.value.trim().toLowerCase();wrap.querySelector('.rows').innerHTML=body()});
    wrap.addEventListener('mousedown',e=>{
      const r=e.target.closest('.row');if(!r)return;
      e.preventDefault();
      const c=MX.compose;if(!c)return;
      if(!c[field].some(x=>x.address.toLowerCase()===r.dataset.e.toLowerCase()))c[field].push({name:r.dataset.n,address:r.dataset.e});
      renderChips(field);
    });
  },
  rememberFont(){
    const b=el('mxBody'),sel=window.getSelection&&window.getSelection();
    try{if(b&&sel&&sel.rangeCount&&b.contains(sel.getRangeAt(0).commonAncestorContainer))MX.compose.__fontRange=sel.getRangeAt(0).cloneRange();}catch(_e){}
  },
  restoreFont(){
    const b=el('mxBody'),sel=window.getSelection&&window.getSelection();
    try{if(b&&sel&&MX.compose&&MX.compose.__fontRange&&b.contains(MX.compose.__fontRange.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(MX.compose.__fontRange);}}catch(_e){}
    return b;
  },
  font(font){
    const b=C.restoreFont()||el('mxBody');if(!b)return;
    try{if(window.__richApplyFont)window.__richApplyFont(b,font);else document.execCommand('fontName',false,font);}catch(_e){}
    if(MX.compose)MX.compose.html=b.innerHTML;
    mxAiTipToggle(b);
  },
  fmt(cmd){
    const b=el('mxBody');if(!b)return;
    b.focus();
    try{document.execCommand(cmd)}catch(_e){}
    if(MX.compose)MX.compose.html=b.innerHTML;
  },
  link(ev){
    const c=MX.compose;if(!c)return;
    const b=el('mxBody');if(!b)return;
    /* Auswahl VOR dem Popup sichern - der Klick ins URL-Feld wuerde sie sonst verwerfen. */
    let range=null;
    try{
      const sel=window.getSelection();
      if(sel&&sel.rangeCount&&b.contains(sel.getRangeAt(0).commonAncestorContainer))range=sel.getRangeAt(0).cloneRange();
    }catch(_e){}
    c.__linkRange=range;
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='340px';
    const selText=range?String(range.toString()||'').trim():'';
    wrap.innerHTML='<div class="grp">Link einfügen</div>'
      +'<div style="padding:9px 10px;display:flex;gap:6px"><input id="mxLinkUrl" placeholder="https://…" style="flex:1;margin:0;border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:12.5px"><button type="button" class="mx-btn pri" style="padding:4px 11px">Einfügen</button></div>'
      +(selText?'':'<div class="mx-hint" style="padding:0 10px 9px">Ohne Textauswahl wird die Adresse selbst als Linktext eingefügt.</div>');
    positionPick(wrap,ev);
    const inp=wrap.querySelector('#mxLinkUrl');
    if(inp)inp.focus();
    const apply=()=>{
      let url=String((inp&&inp.value)||'').trim();
      if(!url){closePick();return}
      if(!/^https?:\/\//i.test(url)&&!/^mailto:/i.test(url))url='https://'+url;
      closePick();
      b.focus();
      try{
        const sel=window.getSelection();
        if(c.__linkRange){sel.removeAllRanges();sel.addRange(c.__linkRange)}
        if(c.__linkRange&&String(c.__linkRange.toString()||'').trim())document.execCommand('createLink',false,url);
        else document.execCommand('insertHTML',false,'<a href="'+eat(url)+'">'+esc(url)+'</a>');
      }catch(_e){}
      c.__linkRange=null;c.html=b.innerHTML;
    };
    const btn=wrap.querySelector('button');
    if(btn)btn.addEventListener('mousedown',e=>{e.preventDefault();apply()});
    if(inp)inp.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();apply()}if(e.key==='Escape')closePick()});
  },
  async sig(){
    const sig=await loadSignature();
    if(!sig){toast('Keine Signatur hinterlegt (Mail-Einstellungen).');return}
    const b=el('mxBody');if(!b)return;
    b.innerHTML+=mxSigBlock(sig);
    MX.compose.html=b.innerHTML;
    mxAiTipToggle(b);
  },
  attach(input){
    const files=[...(input.files||[])];input.value='';
    const c=MX.compose;if(!c)return;
    let total=c.attachments.reduce((s,a)=>s+(a.dataBase64?a.dataBase64.length*0.75:0),0);
    files.forEach(f=>{
      if(total+f.size>18*1024*1024){toast('Anhänge zu groß (max. ca. 18 MB): '+f.name);return}
      total+=f.size;
      const rd=new FileReader();
      rd.onload=()=>{c.attachments.push({filename:f.name,mimeType:f.type||'application/octet-stream',dataBase64:String(rd.result).split(',')[1]||''});renderComposeAtts()};
      rd.readAsDataURL(f);
    });
  },
  rmAtt(i){const c=MX.compose;if(!c)return;c.attachments.splice(i,1);renderComposeAtts()},
  /* Tabelle einfuegen: kleiner Zeilen/Spalten-Picker; Auswahl VOR dem Popup sichern (wie link). */
  table(ev){
    const c=MX.compose;if(!c)return;
    const b=el('mxBody');if(!b)return;
    let range=null;
    try{const sel=window.getSelection();if(sel&&sel.rangeCount&&b.contains(sel.getRangeAt(0).commonAncestorContainer))range=sel.getRangeAt(0).cloneRange()}catch(_e){}
    c.__tblRange=range;
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='232px';
    const fld='display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:#4c5b66';
    const num='width:76px;border:1px solid var(--line);border-radius:8px;padding:4px 8px;font-size:12.5px';
    wrap.innerHTML='<div class="grp">Tabelle einfügen</div>'
      +'<div style="padding:9px 10px;display:flex;flex-direction:column;gap:8px">'
      +'<label style="'+fld+'">Zeilen<input id="mxTblRows" type="number" min="1" max="20" value="3" style="'+num+'"></label>'
      +'<label style="'+fld+'">Spalten<input id="mxTblCols" type="number" min="1" max="10" value="3" style="'+num+'"></label>'
      +'<label style="display:flex;align-items:center;gap:7px;font-size:12px;color:#4c5b66"><input id="mxTblHead" type="checkbox" checked>Erste Zeile als Kopfzeile</label>'
      +'<button type="button" class="mx-btn pri" style="justify-content:center">Einfügen</button>'
      +'</div>';
    positionPick(wrap,ev);
    const apply=()=>{
      const rows=Math.max(1,Math.min(20,Number(wrap.querySelector('#mxTblRows').value)||2));
      const cols=Math.max(1,Math.min(10,Number(wrap.querySelector('#mxTblCols').value)||2));
      const head=!!wrap.querySelector('#mxTblHead').checked;
      closePick();
      b.focus();
      try{const sel=window.getSelection();if(c.__tblRange){sel.removeAllRanges();sel.addRange(c.__tblRange)}}catch(_e){}
      try{document.execCommand('insertHTML',false,mxTableHTML(rows,cols,head))}catch(_e){}
      c.__tblRange=null;c.html=b.innerHTML;
    };
    const btn=wrap.querySelector('button');
    if(btn)btn.addEventListener('mousedown',e=>{e.preventDefault();apply()});
    const rowsInp=wrap.querySelector('#mxTblRows');if(rowsInp)setTimeout(()=>{try{rowsInp.focus();rowsInp.select()}catch(_e){}},0);
  },
  /* Minimieren: Fenster als Tab unten ablegen und Inhalt SOFORT als Entwurf sichern (kein Verlust). */
  async minimize(){
    const c=MX.compose;if(!c)return;
    const inputs=document.querySelectorAll('#mxCompose .chips input');inputs.forEach(i=>{if(i.value.trim())C.chipCommit(i)});
    const b=el('mxBody');if(b)c.html=b.innerHTML;
    try{
      const d=await jpost('/api/mailbox/drafts',{id:c.draftId||undefined,accountId:c.accountId,kind:'draft',data:C.composeData()});
      if(d&&d.id)c.draftId=d.id;
      await loadDrafts();renderRail();if(MX.cur.folder==='@drafts')loadList(true);
    }catch(e){toast('Entwurf konnte nicht gespeichert werden: '+((e&&e.message)||e))}
    if(!Array.isArray(MX.minimized))MX.minimized=[];
    if(MX.minimized.indexOf(c)<0)MX.minimized.push(c);
    mxPersistMinimized();
    MX.compose=null;closePick();
    renderCompose();
  },
  /* Minimierten Tab zurueckholen; ein offenes Fenster wird vorher selbst minimiert (nichts geht verloren). */
  restore(i){
    const mins=MX.minimized||[];
    const c=mins[Number(i)];if(!c)return;
    const reopen=()=>{const idx=(MX.minimized||[]).indexOf(c);if(idx>=0)MX.minimized.splice(idx,1);mxPersistMinimized();MX.compose=c;renderCompose()};
    if(MX.compose)Promise.resolve(C.minimize()).then(reopen);
    else reopen();
  },
  closeMin(i){
    const mins=MX.minimized||[];i=Number(i);
    if(i<0||i>=mins.length)return;
    mins.splice(i,1);
    mxPersistMinimized();
    renderComposeDock();
    toast('Nachricht bleibt als Entwurf gespeichert (Ordner „Entwürfe“).');
  },
  /* In neuem Browserfenster oeffnen (Nutzerwunsch): erst als Entwurf sichern (kein Verlust,
     stabile draftId), dann das Popup oeffnen; das Haupt-Tab treibt dessen DOM. */
  async popout(){
    const c=MX.compose;if(!c)return;
    const inputs=document.querySelectorAll('#mxCompose .chips input');inputs.forEach(i=>{if(i.value.trim())C.chipCommit(i)});
    const b=el('mxBody');if(b)c.html=b.innerHTML;
    try{const d=await jpost('/api/mailbox/drafts',{id:c.draftId||undefined,accountId:c.accountId,kind:'draft',data:C.composeData()});if(d&&d.id)c.draftId=d.id;await loadDrafts();renderRail();}catch(_e){}
    const po=await openMailPopout(c);
    if(!po)return;/* Popup blockiert -> Compose bleibt offen */
    MX.compose=null;closePick();renderCompose();
  },
  /* Fallwechsler (moderner Stil, case-switcher-item): Büroweit + alle Fälle. Auswahl setzt den
     Fall-Kontext, füllt Platzhalter aus dem Fall und richtet die Falldokumentation auf ihn aus. */
  casePick(ev){
    const c=MX.compose;if(!c)return;
    closePick();
    let cases=(MX.cases||[]).slice();
    if(window.__appMode!=='online'){try{const id=(typeof caseIdentityOf==='function')?caseIdentityOf(window.state):null;if(id&&!cases.some(x=>String(x.id)===String(id))){const lbl=(window.caseLabelOf&&window.caseLabelOf(window.state))||'Aktueller Fall';cases.unshift({id:String(id),label:lbl});}}catch(_e){}}
    cases.sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
    const cur=c.caseCtx?String(c.caseCtx.id):'';
    const item=(cid,label,active,kind)=>'<div class="case-switcher-item'+(active?' active':'')+'" data-cid="'+eat(cid)+'" data-search="'+eat(String(label).toLocaleLowerCase('de'))+'" role="option" aria-selected="'+(active?'true':'false')+'"><span class="case-switcher-check">'+(active?'✓':'')+'</span><span class="case-switcher-label" title="'+eat(label)+'">'+esc(label)+'</span><span class="case-switcher-kind">'+esc(kind)+'</span></div>';
    const wrap=document.createElement('div');wrap.className='mx-pick mx-case-picker';
    wrap.innerHTML='<div class="mx-case-picker-head"><div><strong>Fallzuordnung</strong><small>Der Fallkontext füllt Platzhalter und aktiviert die Falldokumentation.</small></div></div>'
      +'<div class="mx-case-picker-search"><input id="mxComposeCaseSearch" type="search" autocomplete="off" placeholder="Fall suchen …" aria-label="Fall suchen"></div>'
      +'<div class="rows" role="listbox" aria-label="Fall für diese E-Mail">'
      +'<div class="mx-case-picker-section">Ohne Fallbezug</div>'
      +item('','Büroweit – kein Fallbezug',!cur,'Büro')
      +(cases.length?('<div class="mx-case-picker-section" id="mxComposeCaseSection">Fälle ('+cases.length+')</div>'+cases.map(k=>item(k.id,mxCaseDisplay(k),String(k.id)===cur,'Fall')).join('')):'<div class="case-switcher-empty">Noch keine Fälle geladen.</div>')
      +'<div class="case-switcher-empty" id="mxComposeCaseEmpty" hidden>Kein passender Fall gefunden.</div></div>';
    positionPick(wrap,ev);
    const search=wrap.querySelector('#mxComposeCaseSearch');
    const empty=wrap.querySelector('#mxComposeCaseEmpty');
    const section=wrap.querySelector('#mxComposeCaseSection');
    const filter=()=>{
      const needle=String((search&&search.value)||'').trim().toLocaleLowerCase('de');
      let hits=0,caseHits=0;
      wrap.querySelectorAll('.case-switcher-item').forEach(it=>{
        const show=!needle||String(it.dataset.search||'').includes(needle);
        it.hidden=!show;if(show){hits++;if(it.dataset.cid)caseHits++;}
      });
      if(section)section.hidden=!!needle&&!caseHits;
      if(empty)empty.hidden=!!hits;
    };
    if(search){search.addEventListener('input',filter);setTimeout(()=>{try{search.focus()}catch(_e){}},0);}
    wrap.addEventListener('mousedown',e=>{const it=e.target.closest('.case-switcher-item');if(!it)return;e.preventDefault();const cid=it.dataset.cid||'';closePick();C.setCase(cid);});
  },
  setCase(id){
    const c=MX.compose;if(!c)return;
    if(!id){ c.caseCtx=null; c.doku=false; }
    else{
      const k=(MX.cases||[]).find(x=>String(x.id)===String(id));
      let label=k?k.label:id, data=mxCaseDataById(id);
      if(window.__appMode!=='online'){try{data=(window.state&&window.state.caseData)||{};if(!k)label=(window.caseLabelOf&&window.caseLabelOf(window.state))||label;}catch(_e){}}
      c.caseCtx={id:String(id),label:label,data:data||{}};
      c.doku=true; c.dokuCase=String(id);
      c.subject=mxFillPlaceholders(c.subject||'',c.caseCtx.data,false);
      const b=el('mxBody');if(b)c.html=mxFillPlaceholders(b.innerHTML,c.caseCtx.data,true);
    }
    renderCompose();
  },
  composeData(){
    const c=MX.compose;
    return {contactLink:c.contactLink||null,to:joinAddrList(c.to),cc:joinAddrList(c.cc),bcc:joinAddrList(c.bcc),subject:c.subject,html:el('mxBody')?el('mxBody').innerHTML:c.html,attachments:c.attachments,dokuCase:c.doku?c.dokuCase:'',priority:c.priority||'normal'};
  },
  async saveDraft(close){
    const c=MX.compose;if(!c)return;
    try{
      const d=await jpost('/api/mailbox/drafts',{id:c.draftId||undefined,accountId:c.accountId,kind:'draft',data:C.composeData()});
      c.draftId=d.id;toast('Entwurf gespeichert.');
      await loadDrafts();renderRail();if(MX.cur.folder==='@drafts')loadList(true);
      if(close){MX.compose=null;renderCompose()}
    }catch(e){toast(e.message)}
  },
  discard(){
    const c=MX.compose;if(!c)return;
    const body=el('mxBody');
    const hasContent=(c.to.length||c.subject||(body&&body.textContent.trim()));
    if(hasContent&&!confirm('Nachricht verwerfen?'+(c.draftId?'':' (Nicht als Entwurf gespeichert.)')))return;
    MX.compose=null;closePick();renderCompose();
  },
  /* Warnungen vor dem Versand (Tier 1): fehlender Anhang trotz Anhang-Wortlaut; externe Empfaenger. */
  mxWarnOk(c,data){
    const p=MX.prefs||{};
    if(p.attachmentWarning!==false&&!c.attachments.length){
      const txt=stripHtmlToText(data.html).toLowerCase();
      if(/anbei|im anhang|anhang|anlage|beigef|beiliegend|attached/.test(txt)){
        if(!confirm('Im Text ist von einem Anhang/einer Anlage die Rede, es ist aber keine Datei angehängt.\n\nTrotzdem senden?'))return false;
      }
    }
    if(p.externalWarning){
      const own=String((accById(c.accountId)||{}).email||'').split('@')[1]||'';
      const ext=[].concat(c.to,c.cc,c.bcc).map(a=>a.address).filter(a=>{const d=String(a).split('@')[1]||'';return own&&d&&d.toLowerCase()!==own.toLowerCase()});
      if(ext.length&&!confirm('Diese Nachricht geht an externe Empfänger:\n'+ext.join('\n')+'\n\nTrotzdem senden?'))return false;
    }
    return true;
  },
  /* Tatsaechlicher Sofort-Versand (auch vom Undo-Countdown genutzt). */
  async doSendNow(c,data){
    const sentResult=await jpost('/api/mailbox/accounts/'+encodeURIComponent(c.accountId)+'/send',{to:data.to,cc:data.cc,bcc:data.bcc,subject:data.subject,html:data.html,attachments:data.attachments,priority:data.priority});data.mailMessageId=sentResult.messageId||'';data.mailDispatchId=sentResult.dispatchId||'';data.mailAccountId=sentResult.accountId||c.accountId;
    mxRememberRecent(c);
    if(c.doku&&c.dokuCase){
      const mailSourceId=String(c.draftId||c.autoDokuSourceId||(c.autoDokuSourceId='mail-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)));
      await writeDokuEntry(c.dokuCase,data,mailSourceId);
    }
    if(c.draftId){try{await api('/api/mailbox/drafts/'+encodeURIComponent(c.draftId),{method:'DELETE'});await loadDrafts()}catch(_e){}}
    toast('E-Mail gesendet.'+(c.doku&&c.dokuCase?' Falldokumentation ergänzt.':''));
    renderRail();
    const sent=findSpecial(c.accountId,'\\Sent');
    if(MX.cur.scope==='account'&&sent&&MX.cur.folder===sent.path)loadList(true);
  },
  async mxOutboxFallback(c,data,e){
    try{
      await jpost('/api/mailbox/drafts',{id:c.draftId||undefined,accountId:c.accountId,kind:'outbox',data:data});
      await loadDrafts();renderRail();
      toast('Senden fehlgeschlagen: '+e.message+' – Nachricht liegt im Postausgang.');
    }catch(_e2){toast('Senden fehlgeschlagen: '+e.message)}
  },
  /* Sendeverzoegerung (Tier 1): Fenster schliesst, unten laeuft ein Countdown mit "Rückgängig". */
  startPendingSend(c,data,delay){
    MX.compose=null;renderCompose();closePick();
    const pend={c,data,secs:delay,timer:null,bar:null};
    MX.pendingSend=pend;
    const host=el('modalBody');
    if(host){
      const bar=document.createElement('div');
      bar.className='mx-undo';
      bar.innerHTML='<span class="t">E-Mail wird in '+delay+' s gesendet …</span><button type="button" class="mx-btn">Rückgängig</button>';
      host.appendChild(bar);pend.bar=bar;
      const btn=bar.querySelector('button');
      if(btn)btn.addEventListener('click',()=>C.undoSend());
    }
    pend.timer=setInterval(()=>{
      pend.secs--;
      if(pend.secs<=0){C.flushPendingSend();return}
      try{const t=pend.bar&&pend.bar.querySelector('.t');if(t)t.textContent='E-Mail wird in '+pend.secs+' s gesendet …'}catch(_e){}
    },1000);
  },
  async flushPendingSend(){
    const pend=MX.pendingSend;if(!pend)return;
    MX.pendingSend=null;
    if(pend.timer)clearInterval(pend.timer);
    try{pend.bar&&pend.bar.remove()}catch(_e){}
    try{await C.doSendNow(pend.c,pend.data)}
    catch(e){await C.mxOutboxFallback(pend.c,pend.data,e)}
  },
  undoSend(){
    const pend=MX.pendingSend;if(!pend)return;
    MX.pendingSend=null;
    if(pend.timer)clearInterval(pend.timer);
    try{pend.bar&&pend.bar.remove()}catch(_e){}
    MX.compose=pend.c;renderCompose();
    toast('Versand abgebrochen – die Nachricht ist wieder geöffnet.');
  },
  async send(){
    const c=MX.compose;if(!c)return;
    const inputs=document.querySelectorAll('#mxCompose .chips input');inputs.forEach(i=>{if(i.value.trim())C.chipCommit(i)});
    const data=C.composeData();
    if(mxMobileActive()&&c.pendingForward?.length){mxMobileError('Bitte zunächst die fehlenden Weiterleitungsanlagen erneut laden oder bewusst weglassen.');return}
    if(!data.to){toast('Bitte mindestens einen Empfänger angeben.');return}
    const badChip=[].concat(c.to,c.cc,c.bcc).find(a=>!isMailAddr(a.address));
    if(badChip){toast('Ungültige E-Mail-Adresse: '+badChip.address);return}
    if(c.doku&&!c.dokuCase){toast('Bitte den Fall für die Falldokumentation wählen (oder Häkchen entfernen).');return}
    if(!C.mxWarnOk(c,data))return;
    const btns=document.querySelectorAll('#mxCompose .mx-comp-foot .mx-btn');btns.forEach(b=>b.disabled=true);
    try{
      /* "Später senden": Server uebernimmt (mail-outbox-Scheduler) - auch bei geschlossenem Browser. */
      if(c.sendAt){
        const resp=await jpost('/api/mailbox/accounts/'+encodeURIComponent(c.accountId)+'/send',{to:data.to,cc:data.cc,bcc:data.bcc,subject:data.subject,html:data.html,attachments:data.attachments,sendAt:c.sendAt,dokuCase:(c.doku&&c.dokuCase)?c.dokuCase:'',contactLink:data.contactLink,priority:data.priority});
        if(c.draftId){try{await api('/api/mailbox/drafts/'+encodeURIComponent(c.draftId),{method:'DELETE'})}catch(_e){}}
        mxRememberRecent(c);
        await loadDrafts();renderRail();
        if(MX.cur.folder==='@outbox')loadList(true);
        toast('Versand geplant: '+fmtWhen(resp.sendAt||c.sendAt,true)+' – liegt bis dahin im Postausgang.');
        MX.compose=null;renderCompose();
        return;
      }
      const delay=Number((MX.prefs||{}).sendDelay)||0;
      if(delay>0){C.startPendingSend(c,data,delay);return}
      await C.doSendNow(c,data);
      MX.compose=null;renderCompose();
    }catch(e){
      /* Versand fehlgeschlagen -> Nachricht sichern (Postausgang), nichts geht verloren. */
      if(mxMobileActive()){
        try{const out=await jpost('/api/mailbox/drafts',{id:c.draftId||undefined,accountId:c.accountId,kind:'outbox',data});if(!out?.id)throw new Error('Keine Bestätigung');c.draftId=out.id;await loadDrafts();renderRail();mxMobileError('Senden fehlgeschlagen. Die Nachricht wurde zusätzlich im Postausgang gesichert und bleibt zur Bearbeitung offen. '+e.message)}
        catch(_saveError){mxMobileError('Senden und Sicherung im Postausgang fehlgeschlagen. Die Nachricht bleibt vollständig geöffnet. '+e.message)}
      }else{await C.mxOutboxFallback(c,data,e);MX.compose=null;renderCompose();}
    }finally{btns.forEach(b=>b.disabled=false)}
  },
  /* Vorlagen einfuegen (Tier 1): Betreff nur wenn leer; Body vor den bestehenden Inhalt;
     Platzhalter werden aus dem aktiven Fall gefuellt. */
  async tplPick(ev){
    const list=await loadTemplates(true);
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';
    wrap.innerHTML='<div class="grp">Vorlage einfügen</div><div class="rows">'
      +(list.length?list.map((t,i)=>'<div class="row" data-i="'+i+'"><b>'+esc(t.name)+'</b><span>'+esc(String(t.subject||'').slice(0,60))+(t.__builtin?' · Standard':(t.visibility==='public'?' · büroweit':' · privat'))+'</span></div>').join('')
      :'<div class="mx-empty">Noch keine Vorlagen vorhanden.<br>Anlegen: Mail-Einstellungen → „E-Mail-Vorlagen".</div>')
      +'</div>';
    positionPick(wrap,ev);
    wrap.addEventListener('mousedown',e=>{
      const r=e.target.closest('.row');if(!r)return;
      e.preventDefault();
      const t=list[Number(r.dataset.i)];const c=MX.compose;if(!t||!c)return;
      closePick();
      const _cd=(c.caseCtx&&c.caseCtx.data)?c.caseCtx.data:null;
      if(t.subject&&!String(c.subject||'').trim())c.subject=mxFillPlaceholders(t.subject,_cd);
      const b=el('mxBody');
      const bodyHtml=esc(mxFillPlaceholders(t.body||'',_cd)).replace(/\n/g,'<br>');
      c.html=bodyHtml+(b&&b.innerHTML?'<br>'+b.innerHTML:(c.html?'<br>'+c.html:''));
      renderCompose();
    });
  },
  /* "Später senden"-Zeitpunkt (Tier 2). */
  schedulePick(ev){
    const c=MX.compose;if(!c)return;
    closePick();
    const wrap=document.createElement('div');wrap.className='mx-pick';wrap.style.width='340px';
    const now=new Date(Date.now()+3600000);
    const z=v=>String(v).padStart(2,'0');
    const defVal=now.getFullYear()+'-'+z(now.getMonth()+1)+'-'+z(now.getDate())+'T'+z(now.getHours())+':00';
    wrap.innerHTML='<div class="grp">Später senden</div>'
      +'<div style="padding:9px 10px;display:flex;flex-direction:column;gap:7px">'
      +'<input id="mxSendAt" type="datetime-local" value="'+defVal+'" style="border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:12.5px;margin:0">'
      +'<div style="display:flex;gap:6px;flex-wrap:nowrap">'
      +'<button type="button" class="mx-btn" data-q="1h" style="flex:1;justify-content:center;padding:4px 6px;white-space:nowrap">In 1 Stunde</button>'
      +'<button type="button" class="mx-btn" data-q="morgen" style="flex:1;justify-content:center;padding:4px 6px;white-space:nowrap">Morgen 08:00</button>'
      +'<button type="button" class="mx-btn pri" data-q="ok" style="flex:1;justify-content:center;padding:4px 6px;white-space:nowrap">Übernehmen</button>'
      +'</div><div class="mx-hint">Der Server versendet zum Zeitpunkt – auch wenn der Browser geschlossen ist.</div></div>';
    positionPick(wrap,ev);
    wrap.addEventListener('mousedown',e=>{
      const b=e.target.closest('button[data-q]');if(!b)return;
      e.preventDefault();
      let d=null;
      if(b.dataset.q==='1h')d=new Date(Date.now()+3600000);
      else if(b.dataset.q==='morgen'){d=new Date(Date.now()+86400000);d.setHours(8,0,0,0)}
      else{const v=wrap.querySelector('#mxSendAt');d=(v&&v.value)?new Date(v.value):null}
      closePick();
      if(!d||isNaN(d)||d.getTime()<Date.now()+30000){toast('Bitte einen Zeitpunkt in der Zukunft wählen.');return}
      C.set('sendAt',d.toISOString());
    });
  }
};
window.__mxC=C;

/* =============================== KI-Assistent im Verfassen-Fenster =============================== */
/* Chat ueber den im Fallwechsler der Mail gewaehlten Fall (c.caseCtx) direkt unter der Fussleiste.
   Nutzt die vorhandene KI-Infrastruktur: providerCall (inkl. Verbindungs-Gate), Datei-Aufbereitung
   aiAddFilesToCollectionV45 (Text+Original) und die Original/Text-Wahl (aiRunOriginalsChoice,
   Modulschluessel 'mailChat'). Der Verlauf lebt am Compose-Objekt (ueberlebt Minimieren) und wird
   bewusst NICHT im Entwurf gespeichert. */
function mxAiState(c){c.aiChat=c.aiChat||{open:false,msgs:[],files:[],busy:false,reading:false};return c.aiChat}
function mxAiSchema(){return {type:'object',properties:{reply:{type:'string',description:'Deine Antwort an den Betreuer im Gespräch - ausschließlich der reine Antworttext, ohne Rollenpräfix wie "KI:" oder "BETREUER:".'}},required:['reply'],additionalProperties:false}}
function mxAiCaseJson(cd){
  try{
    const c=Object.assign({},cd||{});
    delete c.derived;
    if(Array.isArray(c.documentationEntries)&&c.documentationEntries.length>40)c.documentationEntries=c.documentationEntries.slice(-40);
    /* 2026-07-26: Der Systemprompt verlangt ausdruecklich "bedarfeUndWille"; die rohe caseData
       fuehrt den Bereich aber unter goalDecisionPlanning. Ohne diese Uebersetzung kamen Wuensche,
       Ziele und Bedarfe in den Mail-Chats nie an. Bevorzugt die Aufbereitung des Moduls, sonst
       ein schlanker Eigenbau - beides mit deutschen Bezeichnungen wie im Fall-Chat. */
    try{
      const gdpCtx=(window.__goalDecisionPlanningBridge&&typeof window.__goalDecisionPlanningBridge.context==='function')
        ?window.__goalDecisionPlanningBridge.context():null;
      if(gdpCtx)c.bedarfeUndWille=gdpCtx;
      else if(c.goalDecisionPlanning&&Array.isArray(c.goalDecisionPlanning.records)){
        const TL={wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Überprüfung'};
        c.bedarfeUndWille=c.goalDecisionPlanning.records.map(function(r){
          return {art:TL[String((r&&r.type)||'')]||'Eintrag',titel:(r&&(r.title||r.statement))||'',
            beschreibung:(r&&r.description)||'',lebensbereich:(r&&r.area)||'',status:(r&&r.status)||'',
            prioritaet:(r&&r.priority)||'',zieldatum:(r&&r.targetDate)||'',pruefdatum:(r&&r.reviewDate)||''};
        });
      }
    }catch(_e){}
    return (window.__aiCompactData?window.__aiCompactData(c):JSON.stringify(c));
  }catch(_e){return '{}'}
}
function mxAiTranscript(msgs){
  const rows=(msgs||[]).filter(m=>m&&!m.err).map(m=>(m.role==='user'?'BETREUER: ':'KI-ASSISTENT: ')+m.content);
  return rows.length?rows.join('\n\n'):'Noch kein bisheriger Verlauf.';
}
function mxAiPrompt(c){
  const ctx=c&&c.caseCtx;
  const draft=('Betreff: '+String((c&&c.subject)||'(leer)')+'\n'+stripHtmlToText((c&&c.html)||'').trim()).slice(0,4000);
  return window.__aiTpl('mail.compose') +'FALLBEZUG: '+(ctx&&ctx.id
      ?('Fall „'+String(ctx.label||ctx.id)+'“ – FALLDATEN:\n'+mxAiCaseJson(ctx.data))
      :'Es ist KEIN Fall gewählt (büroweit) – es liegen keine Falldaten vor. Beantworte allgemeine Fragen und hilf beim Formulieren; weise bei fallspezifischen Fragen darauf hin, dass oben im Fenster ein Fall gewählt werden kann.')
    +(typeof window.__aiOfficeContext==='function'?window.__aiOfficeContext():'')+'\n\nAKTUELLER E-MAIL-ENTWURF (nur Kontext):\n'+draft
    +'\n\nBISHERIGER GESPRÄCHSVERLAUF:\n'+mxAiTranscript(c&&c.aiChat&&c.aiChat.msgs)
    +'\n\nAntworte jetzt auf die letzte Nachricht des Betreuers.';
}
/* Antwort in den Mail-Text uebernehmen: VOR der Signatur einfuegen (Marker aus mxSigBlock), sonst anhaengen. */
function mxAiMergeIntoBody(bodyHtml,answerHtml){
  const cur=String(bodyHtml||'');
  const marker='<br><br><span>--&nbsp;</span>';
  const i=cur.indexOf(marker);
  if(i>=0){const head=cur.slice(0,i);return head+(head.replace(/<br\s*\/?>(\s)*/gi,'').trim()?'<br>':'')+answerHtml+cur.slice(i);}
  return (cur&&cur!=='<br>')?(cur+'<br>'+answerHtml):answerHtml;
}
/* Grauer @KI-Hinweis im Mailtext (Nutzerwunsch): sichtbar, solange ausser der Signatur (und
   Leerzeilen) KEIN eigener Text steht; verschwindet beim Tippen, kehrt nach Loeschen zurueck. */
function mxAiTipVisible(bodyHtml){
  const cur=String(bodyHtml||'');
  const marker='<br><br><span>--&nbsp;</span>';
  const i=cur.indexOf(marker);
  const head=i>=0?cur.slice(0,i):cur;
  return stripHtmlToText(head).trim()==='';
}
function mxAiTipToggle(bodyEl){
  if(!bodyEl)return;
  try{bodyEl.classList.toggle('mx-aitip',mxAiTipVisible(bodyEl.innerHTML))}catch(_e){}
}
(window.__aiChatBridge=window.__aiChatBridge||{}).mail={msgs:function(){return MX.compose&&MX.compose.aiChat&&MX.compose.aiChat.msgs;},input:'mxAiInput',send:function(){return window.__mxAI&&window.__mxAI.send();},rerender:function(){return renderComposeAi();}};
window.__aiVoiceMail=function(bt){window.__aiVoiceToggle('mxAiInput',bt);};
window.__mxAiBarIcons=function(){return '<button type="button" class="mx-ai-tic" title="Hell/Dunkel umschalten" onclick="event.stopPropagation();(window.__mxAiDark||(window.opener&&window.opener.__mxAiDark)||function(){})(this)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/></svg></button>'+'<button type="button" class="mx-ai-tic" title="KI-Einstellungen und Modell" onclick="event.stopPropagation();(window.showAISettings||(window.opener&&window.opener.showAISettings)||function(){})()"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></button>';};
window.__mxAiApplyTheme=function(host,key){
  if(!host)return;
  key=key||host.getAttribute('data-ai-theme-key')||'mxAiDark';
  host.setAttribute('data-ai-theme-key',key);
  var H=window.__AIChatTheme||(window.opener&&window.opener.__AIChatTheme);
  var doc=host.ownerDocument||document;
  var theme=H?H.initial(key,'1',doc):(doc.documentElement.getAttribute('data-theme')==='dark'?'dark':'light');
  if(H)H.apply(host,'mx-ai-dark',theme);
  else{
    host.classList.toggle('mx-ai-dark',theme==='dark');
    host.setAttribute('data-ai-chat-theme',theme);
  }
};
window.__mxAiDark=function(btn){
  try{
    var bar=btn.closest('.mx-ai-bar'),host=bar&&bar.parentNode;if(!host)return;
    var key=host.getAttribute('data-ai-theme-key')||'mxAiDark';
    var theme=host.classList.contains('mx-ai-dark')?'light':'dark';
    var H=window.__AIChatTheme||(window.opener&&window.opener.__AIChatTheme);
    if(H){
      H.apply(host,'mx-ai-dark',theme);
      H.save(key,theme,'1','0');
    }else{
      host.classList.toggle('mx-ai-dark',theme==='dark');
      host.setAttribute('data-ai-chat-theme',theme);
      try{localStorage.setItem(key,theme==='dark'?'1':'0');}catch(_e){}
    }
  }catch(_e){}
};
window.__mxAiWebRow=function(){
  var on=!!((window.opener&&window.opener.__mxAiWebSearch)||window.__mxAiWebSearch);
  return '<div class="mx-ai-webrow"><label class="mx-ai-web" title="Websuche für diese Anfrage – die KI wechselt bei Bedarf automatisch auf einen recherchefähigen Anbieter"><input type="checkbox"'+(on?' checked':'')+' onchange="var w=(window.opener||window);w.__mxAiWebSearch=this.checked"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 4 9 15 15 0 0 1-4 9 15 15 0 0 1-4-9 15 15 0 0 1 4-9z"/></svg><span>Websuche</span></label></div>';
};

window.__mxAiVoiceRow=function(btn){
  try{
    var doc=btn.ownerDocument, win=doc.defaultView||window;
    var row=btn.closest('.mx-ai-inputrow'); var inp=row&&row.querySelector('textarea,input[type=text]');
    if(!inp)return;
    var SR=win.SpeechRecognition||win.webkitSpeechRecognition;
    if(!SR){ try{(window.toast||(window.opener&&window.opener.toast)||function(){})('Spracheingabe wird von diesem Browser nicht unterstützt.');}catch(_e){} return; }
    if(btn.__rec){ try{btn.__rec.stop();}catch(_e){} return; }
    var rec=new SR(); try{rec.lang='de-DE';}catch(_e){} rec.interimResults=true; rec.continuous=false;
    btn.__rec=rec; btn.classList.add('mx-ai-rec');
    var base=String(inp.value||''), finalTxt='';
    rec.onresult=function(ev){
      var interim='';
      for(var i=ev.resultIndex;i<ev.results.length;i++){ var r=ev.results[i]; if(r.isFinal)finalTxt+=r[0].transcript; else interim+=r[0].transcript; }
      inp.value=(base?(base+' '):'')+(finalTxt+interim).replace(/^\s+/,'');
      try{inp.dispatchEvent(new Event('input',{bubbles:true}));}catch(_e){}
    };
    rec.onerror=function(){};
    rec.onend=function(){ btn.__rec=null; btn.classList.remove('mx-ai-rec'); try{inp.focus();}catch(_e){} };
    try{rec.start();}catch(_e){ btn.__rec=null; btn.classList.remove('mx-ai-rec'); }
  }catch(_e){}
};

window.__mxAiComposerCtx=function(scope){
  var rl='<button type="button" class="mx-ib mx-ai-ctxi" title="Fall- und Bürodaten neu laden" onclick="(window.__mxAiCtxReload||(window.opener&&window.opener.__mxAiCtxReload)||function(){})()"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15.5-6.4L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.4L3 16"/><path d="M3 21v-5h5"/></svg></button>';
  var dk='<button type="button" class="mx-ib mx-ai-ctxi" title="Gespräch in die Falldokumentation übernehmen" onclick="(window.__mxAiCtxDoku||(window.opener&&window.opener.__mxAiCtxDoku)||function(){})(\''+scope+'\',window)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H18a1 1 0 0 1 1 1v14.5"/><path d="M19 18.5H7A2 2 0 0 0 5 20.5V4.5"/><path d="M19 18.5v2.5H7A2 2 0 0 1 5 19"/><path d="M9 7.5h6M9 10.5h4"/></svg></button>';
  var mic=(window.__aiVoiceSupported&&window.__aiVoiceSupported())?'<button type="button" class="mx-ib mx-ai-ctxi mx-ai-mic" title="Diktat (Spracheingabe)" onclick="event.stopPropagation();(window.__mxAiVoiceRow||(window.opener&&window.opener.__mxAiVoiceRow)||function(){})(this)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button>':'';
  return rl+dk+mic;
};
window.__mxAiCtxReload=function(){
  try{ if(window.__aiEnsureOfficeContext) window.__aiEnsureOfficeContext(true); }catch(_e){}
  try{ (window.toast||function(){})('Fall- und Bürodaten werden neu geladen und beim nächsten Senden berücksichtigt.'); }catch(_e){}
};
window.__mxAiCtxDoku=function(scope,win){
  win=win||window;
  var msgs=[],caseId='';
  var po=null;
  try{ if(window.MX&&Array.isArray(MX.popouts)) po=MX.popouts.filter(function(p){return p.w===win;})[0]||null; }catch(_e){}
  try{
    if(po){
      if(scope==='read'&&po.m){ var st=mxReadChatState(po.m); msgs=(st&&st.msgs)||[]; var cc=mxReadAiCaseCtx(po.m); caseId=(cc&&cc.caseId)||''; }
      else if(po.c){ var a=mxAiState(po.c); msgs=a.msgs||[]; caseId=(po.c.caseCtx&&po.c.caseCtx.id)||''; }
    } else if(scope==='read'){ var m=window.MX&&MX.msg; if(m){ var st2=mxReadChatState(m); msgs=(st2&&st2.msgs)||[]; var cc2=mxReadAiCaseCtx(m); caseId=(cc2&&cc2.caseId)||''; } }
    else { var c=window.MX&&MX.compose; if(c){ var a2=mxAiState(c); msgs=a2.msgs||[]; caseId=(c.caseCtx&&c.caseCtx.id)||''; } }
  }catch(_e){}
  var T=(window.toast||function(){});
  var transcript=(msgs||[]).filter(function(x){return x&&x.content&&!x.err;}).map(function(x){return (x.role==='user'?'Betreuer:in':'KI')+': '+x.content;}).join('\n\n');
  if(!transcript){ T('Es liegt noch kein Gesprächsverlauf vor, der übernommen werden könnte.'); return; }
  if(typeof window.openDokuEntryForm!=='function'){ T('Die Falldokumentation ist nicht verfügbar.'); return; }
  if(!caseId){ T('Diesem Chat ist kein Fall zugeordnet – bitte zuerst einen Fall im Chat wählen.'); return; }
  try{ if(win!==window&&window.focus) window.focus(); }catch(_e){}
  try{ window.openDokuEntryForm(caseId,-1); }catch(_e){ T('Die Falldokumentation konnte nicht geöffnet werden.'); return; }
  setTimeout(function(){
    var fd=document.getElementById('dokuFreeDetail'),dEl=document.getElementById('dokuDate');
    if(fd){ fd.value=transcript; try{fd.dispatchEvent(new Event('input'))}catch(_e){} }
    if(dEl&&!dEl.value)dEl.value=new Date().toISOString().slice(0,10);
    T('Gesprächsverlauf in den Dokumentationseintrag übernommen – bitte prüfen und speichern.');
  },70);
};
function renderComposeAi(){
  const host=el('mxAiHost');const c=MX.compose;if(!host)return;
  if(!c){host.innerHTML='';return}
  const a=mxAiState(c);
  const box=el('mxCompose');if(box)box.classList.toggle('mx-ai-open',!!a.open);
  const caseLbl=(c.caseCtx&&c.caseCtx.id)?('Fall: '+esc(c.caseCtx.label||c.caseCtx.id)):'Büroweit – kein Fallbezug';
  let h='<div class="mx-ai-bar"><button type="button" class="mx-ai-bartog" onclick="window.__mxAI.toggle()">'+ic('ai')
    +'<span class="t">KI-Assistent</span><span class="mx-ai-case">'+caseLbl+(a.msgs.length?' · '+a.msgs.length+' Nachricht'+(a.msgs.length===1?'':'en'):'')+((window.__aiUsageTotalLine&&window.__aiUsageTotalLine())?'<span class="ai-usage-total">'+window.__aiUsageTotalLine()+'</span>':'')+'</span><span class="cv">'+(a.open?'▾':'▸')+'</span></button>'+(window.__mxAiBarIcons?window.__mxAiBarIcons():'')+'</div>';
  if(a.open){
    const bubbles=a.msgs.map((m,mi)=>{
      const cls=m.role==='user'?'user':('assistant'+(m.err?' err':''));
      let b='<div class="mx-ai-msg '+cls+'">'+window.__aiRenderMsg(m)+'</div>'+(m._usage?'<div class="mx-ai-usage" style="font-size:10px;opacity:.55;margin:-1px 0 5px 3px">'+esc(m._usage)+'</div>':'');
      if(m.role==='assistant'&&!m.err)b+='<button type="button" class="mx-ai-take" onclick="window.__mxAI.insert('+mi+')">In E-Mail übernehmen</button>'+window.__aiMsgActionsHTML('mail',mi);
      return b;
    }).join('');
    const empty='<div class="mx-ai-empty">Stelle eine Frage zum Fall oder lass dir beim Formulieren helfen.<br>Die KI kennt die Falldaten des oben gewählten Falls und deinen aktuellen Entwurf.<br>Tipp: „@KI Anweisung“ direkt im Mailtext + Eingabetaste lässt die KI an Ort und Stelle schreiben.</div>';
    const chips=a.files.map(f=>'<span class="mx-ai-chip" title="'+eat(f.method||f.mime||'')+'"><span class="nm">'+esc(f.name)+'</span><button type="button" title="Entfernen" onclick="window.__mxAI.rmFile(\''+eat(f.id)+'\')">×</button></span>').join('')
      +(a.reading?'<span class="mx-ai-chip"><span class="nm">Dateien werden gelesen …</span></span>':'');
    h+='<div class="mx-ai-body">'
      +'<div class="mx-ai-log" id="mxAiLog">'+(bubbles||empty)+(a.busy?'<div class="mx-ai-busy">Antwort wird erstellt …</div>':'')+'</div>'
      +'<div class="mx-ai-files">'+chips+'</div>'
      +window.__aiPromptChipsHTML('mail','window.__aiPickPrompt')
      +'<div class="mx-ai-inputrow">'
      +'<textarea id="mxAiInput" rows="1" placeholder="Frage zum Fall oder Formulierungswunsch …" oninput="this.style.height=\'auto\';this.style.height=Math.min(this.scrollHeight,120)+\'px\'" onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();window.__mxAI.send()}"></textarea>'+window.__mxAiComposerCtx('compose')+'<button type="button" class="ai-stop-btn" title="Antwort abbrechen" onclick="window.__aiStopActive()">⏹</button>'
      +'<label class="mx-ib" title="Unterlagen für das Gespräch anhängen (nicht an die E-Mail)" style="cursor:pointer">'+ic('clip')+'<input type="file" multiple hidden onchange="window.__mxAI.attach(this)"></label>'
      +'<button type="button" class="mx-ib" title="Senden"'+(a.busy?' disabled':'')+' onclick="window.__mxAI.send()">'+ic('send')+'</button>'
      +'</div>'
      +window.__mxAiWebRow()+'<div class="mx-ai-hint">Falldaten, Entwurf und Gesprächs-Anlagen werden an den gewählten KI-Anbieter übertragen. Anlagen hier gehen NICHT als E-Mail-Anhang mit.</div>'
      +'</div>';
  }
  host.innerHTML=h;
  window.__mxAiApplyTheme(host,'mxAiDark');
  const log=el('mxAiLog');if(log)log.scrollTop=log.scrollHeight;
}
/* ---- Inline-@KI-Befehl (Nutzerwunsch): eine Zeile „@KI <Anweisung>" im Mailtext + Eingabetaste
   laesst die KI genau dort schreiben; die Befehlszeile wird durch den fertigen Text ersetzt.
   Fallbezug = Fallwechsler der Mail (c.caseCtx); Gespraechs-Anlagen des KI-Chats gehen mit. ---- */
function mxAiInlineParse(lineText){
  const m=String(lineText||'').match(/^\s*@ki\b[:,]?\s*(.*)$/i);
  if(!m)return null;
  const cmd=m[1].trim();
  return cmd.length>=3?cmd:null;
}
function mxAiInlineSchema(){return {type:'object',properties:{text:{type:'string',description:'Der fertige E-Mail-Text(-Abschnitt), der die @KI-Anweisung ersetzt - reiner Text mit Zeilenumbrüchen.'}},required:['text'],additionalProperties:false}}
function mxAiInlinePrompt(c,command,draftText){
  const ctx=c&&c.caseCtx;
  let focused='';
  try{
    if(typeof window.__gAiEvidence==='function'&&typeof window.__gAiEvidenceText==='function'){
      focused=window.__gAiEvidenceText(window.__gAiEvidence(command,'E-Mail-Entwurf',draftText,ctx&&ctx.data));
    }
  }catch(_e){}
  return window.__aiTpl('mail.inline') +'ANWEISUNG DES NUTZERS (mitten im E-Mail-Entwurf eingegeben):\n'+String(command||'')+'\n\n'
    +(focused?'VERBINDLICHE, THEMATISCH AUSGEWÄHLTE PRIMÄRDATEN:\n'+focused+'\n\n':'')
    +'FALLBEZUG: '+(ctx&&ctx.id
      ?('Fall „'+String(ctx.label||ctx.id)+'“ – FALLDATEN (erfinde nichts darüber hinaus):\n'+mxAiCaseJson(ctx.data))
      :'Es ist KEIN Fall gewählt – es liegen keine Falldaten vor; schreibe allgemein und kennzeichne unbekannte konkrete Angaben als ‹…›-Platzhalter.')
    +'\n\nBISHERIGER ENTWURF (Kontext – an der Stelle der Anweisung wird dein Text eingefügt):\n'+String(draftText||'(leer)').slice(0,4000)
    +'\n\nLiefere AUSSCHLIESSLICH den fertigen Text, der die Anweisung ersetzt: keine Betreffzeile, keine Erklärungen oder Rückfragen im Text, keine Anführungszeichen um den Text, KEIN Namens-/Signaturblock (die Software hängt die Signatur automatisch an; ein abschließendes „Mit freundlichen Grüßen" ist erlaubt, wenn ein vollständiger Brieftext gefragt ist). Unbekannte konkrete Angaben (Daten, Beträge, Aktenzeichen von Dritten) als ‹…›-Platzhalter kennzeichnen.';
}
/* Zeile des Cursors bestimmen, OHNE das DOM zu veraendern: entweder ein Block-Element (DIV/P/…)
   oder die Knoten einer „nackten" Zeile zwischen <br> direkt im Body. */
function mxAiInlineLineInfo(body,node){
  let n=node;
  while(n&&n!==body&&n.parentNode!==body)n=n.parentNode;
  if(!n||n===body)return null;
  if(n.nodeType===1&&/^(DIV|P|LI|H[1-6]|BLOCKQUOTE)$/.test(n.tagName))return {block:n,nodes:null,text:n.textContent||''};
  const line=[n];
  let p=n.previousSibling;
  while(p&&!(p.nodeType===1&&p.tagName==='BR')){line.unshift(p);p=p.previousSibling}
  let q=n.nextSibling;
  while(q&&!(q.nodeType===1&&q.tagName==='BR')){line.push(q);q=q.nextSibling}
  return {block:null,nodes:line,text:line.map(x=>x.textContent||'').join('')};
}
/* Erst NACH erkannter @KI-Zeile: nackte Zeile in einen DIV heben (einheitlicher Ersetzungspfad). */
function mxAiInlineWrap(body,info){
  if(info.block)return info.block;
  const wrap=(body.ownerDocument||document).createElement('div');
  body.insertBefore(wrap,info.nodes[0]);
  info.nodes.forEach(x=>wrap.appendChild(x));
  return wrap;
}
async function mxAiInlineRun(block){return mxAiInlineRunIn(MX.compose,el('mxBody'),window,block)}
/* Kern des @KI-Laufs, generalisiert auf beliebiges body/window (Haupt-Editor UND Pop-out-Fenster):
   DOM-Erzeugung ueber body.ownerDocument, Selektion ueber das uebergebene win. */
async function mxAiInlineRunIn(c,body,win,block){
  if(!c||c.aiInlineBusy)return;
  if(!body||!block)return;
  const doc=body.ownerDocument||document;
  const original=block.textContent||'';
  const cmd=mxAiInlineParse(original);if(!cmd)return;
  c.aiInlineBusy=true;
  block.setAttribute('contenteditable','false');
  block.innerHTML='<span class="mx-ai-inline-busy">✨ KI schreibt …</span>';
  c.html=body.innerHTML;
  const stripBusy=(rootEl)=>{const s=rootEl.querySelector('.mx-ai-inline-busy');if(s){const sb=(s.closest&&s.closest('div'))||s;try{sb.remove()}catch(_e){}}};
  try{
    const cfg=(typeof ensureAIConfig==='function')?ensureAIConfig():{};
    /* Entwurfstext OHNE die Befehlszeile/Busy-Marker als Kontext */
    const clone2=body.cloneNode(true);
    stripBusy(clone2);
    const draftText='Betreff: '+String(c.subject||'(leer)')+'\n'+stripHtmlToText(clone2.innerHTML).trim();
    window.__aiOriginalsOnce=null;window.__aiModuleKey='mailChat';
    let prompt=mxAiInlinePrompt(c,cmd,draftText);
    const evidence=typeof window.__gAiEvidence==='function'?window.__gAiEvidence(cmd,'E-Mail-Entwurf',draftText,c.caseCtx&&c.caseCtx.data):null;
    let obj=await providerCall(prompt,mxAiInlineSchema(),cfg,[],'draft',(c.aiChat&&c.aiChat.files)||[]);
    let text=String((obj&&obj.text)||'').trim();
    let review=typeof window.__gAiReviewAnswer==='function'?window.__gAiReviewAnswer(text,evidence):{ok:true,missing:[],evasive:false};
    if(!review.ok){
      window.__aiModuleKey='mailChat';
      obj=await providerCall((typeof window.__gAiRetryPrompt==='function'?window.__gAiRetryPrompt(prompt,evidence,review):prompt),mxAiInlineSchema(),cfg,[],'draft',(c.aiChat&&c.aiChat.files)||[]);
      text=String((obj&&obj.text)||'').trim();
      review=typeof window.__gAiReviewAnswer==='function'?window.__gAiReviewAnswer(text,evidence):{ok:true,missing:[],evasive:false};
      if(!review.ok&&typeof window.__gAiGroundAnswer==='function')text=window.__gAiGroundAnswer(text,evidence,review);
    }
    if(!text)throw new Error('Die KI hat keinen Text geliefert.');
    const html=esc(text).replace(/\n/g,'<br>');
    if(body.contains(block)){
      const frag=doc.createElement('div');
      frag.innerHTML=html;
      block.removeAttribute('contenteditable');
      block.parentNode.replaceChild(frag,block);
      try{const r=doc.createRange();r.selectNodeContents(frag);r.collapse(false);const s=win.getSelection();s.removeAllRanges();s.addRange(r);}catch(_e){}
    }else{
      /* Fenster wurde zwischenzeitlich neu aufgebaut: Busy-Marker entfernen, Text vor der Signatur einfuegen */
      stripBusy(body);
      body.innerHTML=mxAiMergeIntoBody(body.innerHTML,html);
    }
    c.html=body.innerHTML;
    toast('KI-Text eingefügt.');
  }catch(e){
    /* Befehl wiederherstellen - nichts geht verloren */
    if(body.contains(block)){block.removeAttribute('contenteditable');block.textContent=original;}
    else{stripBusy(body);body.innerHTML=mxAiMergeIntoBody(body.innerHTML,esc(original));}
    c.html=body.innerHTML;
    toast('KI-Anweisung fehlgeschlagen: '+((e&&e.message)||e));
  }finally{
    c.aiInlineBusy=false;
    try{mxAiTipToggle(body)}catch(_e){}
    try{body.focus()}catch(_e){}
  }
}
function mxAiInlineKeydown(e){
  if(e.key!=='Enter'||e.shiftKey)return;
  const c=MX.compose;if(!c||c.aiInlineBusy)return;
  const body=el('mxBody');if(!body)return;
  let sel=null;try{sel=window.getSelection()}catch(_e){}
  if(!sel||!sel.anchorNode||!body.contains(sel.anchorNode))return;
  const info=mxAiInlineLineInfo(body,sel.anchorNode);
  if(!info||!mxAiInlineParse(info.text))return;
  e.preventDefault();
  const block=mxAiInlineWrap(body,info);
  mxAiInlineRun(block);
}
window.__mxAI={
  toggle(){
    const c=MX.compose;if(!c)return;
    const a=mxAiState(c);a.open=!a.open;
    renderComposeAi();
    if(a.open){const i=el('mxAiInput');if(i)setTimeout(()=>i.focus(),0);}
  },
  async attach(input){
    const c=MX.compose;if(!c)return;const a=mxAiState(c);
    const files=[...((input&&input.files)||[])];if(input)input.value='';
    if(!files.length)return;
    if(typeof aiAddFilesToCollectionV45!=='function'){toast('Datei-Aufbereitung nicht verfügbar.');return}
    a.reading=true;renderComposeAi();
    try{const added=await aiAddFilesToCollectionV45(files,a.files);a.files.push(...added);}
    catch(e){toast('Datei konnte nicht gelesen werden: '+((e&&e.message)||e))}
    a.reading=false;renderComposeAi();
  },
  rmFile(id){
    const c=MX.compose;if(!c)return;const a=mxAiState(c);
    a.files=a.files.filter(f=>f.id!==id);
    renderComposeAi();
  },
  async send(){
    const c=MX.compose;if(!c)return;const a=mxAiState(c);
    const inp=el('mxAiInput');const text=String((inp&&inp.value)||'').trim();
    if(!text||a.busy)return;
    const b=el('mxBody');if(b)c.html=b.innerHTML; /* Entwurf-Kontext aktualisieren */
    a.msgs.push({role:'user',content:text});
    if(inp)inp.value='';
    a.busy=true;renderComposeAi();
    const _mxReq=window.__aiBeginRequest();try{var _mc0=el('mxCompose');if(_mc0)_mc0.classList.add('ai-generating');}catch(_e){}
    try{
      const cfg=(typeof ensureAIConfig==='function')?ensureAIConfig():{};
      if(a.files.length&&typeof aiRunOriginalsChoice==='function')await aiRunOriginalsChoice('mailChat',{moduleLabel:'KI-Assistent (E-Mail)',remember:true});
      else window.__aiOriginalsOnce=null;
      window.__aiModuleKey='mailChat';
      try{await window.__aiEnsureOfficeContext();}catch(_e){}
      const _mxStream=window.__aiChatStream(function(){return document.getElementById('mxAiLog');},{bubbleClass:'mx-ai-msg assistant'});
      if((window.opener&&window.opener.__mxAiWebSearch)||window.__mxAiWebSearch)window.__aiWebSearchOnce=true;let obj;try{obj=await providerCall(mxAiPrompt(c),mxAiSchema(),cfg,[],'chat',a.files);}finally{try{_mxStream.done();}catch(_e){}}
      a.msgs.push({role:'assistant',content:String((obj&&obj.reply)||'').trim()||'Dazu konnte ich keine Antwort erstellen.'});
      try{a.msgs[a.msgs.length-1]._usage=window.__aiUsageSnapshot();}catch(_e){}
    }catch(e){
      if((_mxReq&&_mxReq.aborted)||/abort/i.test((e&&(e.name||e.message))||''))a.msgs.push({role:'assistant',content:'⏹ Antwort abgebrochen.'});
      else a.msgs.push({role:'assistant',err:true,content:'Fehler bei der KI-Anfrage: '+((e&&e.message)||e)});
    }finally{
      try{window.__aiEndRequest(_mxReq);var _mc1=el('mxCompose');if(_mc1)_mc1.classList.remove('ai-generating');}catch(_e){}
      a.busy=false;renderComposeAi();
      const ni=el('mxAiInput');if(ni)ni.focus();
    }
  },
  insert(mi){
    const c=MX.compose;if(!c||!c.aiChat)return;
    const m=c.aiChat.msgs[mi];if(!m||m.role!=='assistant'||m.err)return;
    const b=el('mxBody');if(!b)return;
    const answer=esc(m.content).replace(/\n/g,'<br>');
    b.innerHTML=mxAiMergeIntoBody(b.innerHTML,answer);
    c.html=b.innerHTML;
    mxAiTipToggle(b);
    toast('Antwort in die E-Mail übernommen.');
  }
};

/* =============================== Verfassen im eigenen Fenster =============================== */
/* Opener-getriebenes Popup: Bedienelemente sind Opener-Closures auf po.w.document; Server-Aufrufe
   laufen same-origin. Voraussetzung: das Haupt-Tab bleibt offen. Beim Schliessen wird der neueste
   Stand per sendBeacon als Entwurf gesichert (kein Verlust). */
const MXPO_CSS='*{box-sizing:border-box}html,body{margin:0;height:100%}'
  +'body{display:flex;flex-direction:column;font:13px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;color:#22323e;background:#fff}'
  +'.po-head{display:flex;align-items:center;gap:8px;padding:9px 14px;background:linear-gradient(135deg,#1f4e78,#173a59);color:#fff;font-weight:600;flex:0 0 auto}'
  +'.po-head .po-title{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
  +'.po-fields{padding:4px 14px 2px;border-bottom:1px solid #eef2f6;flex:0 0 auto}'
  +'.po-row{display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #f2f5f8}'
  +'.po-row:last-child{border-bottom:none}.po-row label{width:54px;color:#66737f;font-size:12px;flex:0 0 auto}'
  +'.po-row input,.po-row select{flex:1;border:none;outline:none;font:inherit;background:transparent;min-width:0;color:#22323e}'
  +'.po-tools{display:flex;align-items:center;flex-wrap:wrap;gap:3px;padding:5px 12px;border-bottom:1px solid #eef2f6;background:#fbfdfe;flex:0 0 auto}'
  +'.po-ib{display:inline-flex;align-items:center;justify-content:center;width:30px;height:27px;border:1px solid transparent;border-radius:7px;background:none;color:#4c5b66;cursor:pointer;padding:0}'
  +'.po-ib:hover{background:#eef2f6;color:#1f4e78}.po-ib svg{width:16px;height:16px}'
  +'.po-font-select{height:27px;max-width:128px;border:1px solid #cdd9e3;border-radius:7px;background:#fff;color:#244f6d;font:inherit;font-size:12px;font-weight:700;padding:0 7px}'
  +'.po-tools .sep{width:1px;height:18px;background:#e2e8ee;margin:0 3px}'
  +'.po-body{flex:1;min-height:0;overflow-y:auto;padding:12px 16px;outline:none;font:13px/1.55 Arial,Helvetica,sans-serif;color:#22323e}'
  +'.po-body:empty:before{content:"Nachricht schreiben …";color:#a7b3bc}'
  +'.po-body table{border-collapse:collapse;max-width:100%}.po-body td,.po-body th{border:1px solid #c7d2dc;padding:5px 8px}'
  +'.po-atts{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px;flex:0 0 auto}.po-atts:not(:empty){padding:8px 14px;border-top:1px solid #eef2f6}'
  +'.po-att{display:inline-flex;align-items:center;gap:6px;background:#f1f5f9;border:1px solid #e2e8ee;border-radius:7px;padding:3px 8px;font-size:12px}'
  +'.po-att button{border:none;background:none;color:#6d87a0;cursor:pointer;font-size:15px;padding:0;line-height:1}'
  +'.po-foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:9px 14px;border-top:1px solid #eef2f6;background:#fbfdfe;flex:0 0 auto}'
  +'.po-sp{flex:1}.po-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid #cdd9e3;background:#fff;color:#28323b;border-radius:8px;padding:6px 13px;font:inherit;cursor:pointer}'
  +'.po-btn.pri{background:#1f4e78;border-color:#1f4e78;color:#fff;font-weight:600}.po-btn:disabled{opacity:.55;cursor:default}'
  +'.po-foot select{border:1px solid #cdd9e3;border-radius:7px;padding:5px 7px;font:inherit;background:#fff;color:#28323b}'
  +'.po-doku{display:flex;align-items:center;gap:6px;font-size:12px;color:#4c5b66}'
  +'.po-caserow{position:relative}'
  +'.po-casepick{flex:1;min-width:0;display:inline-flex;align-items:center;justify-content:space-between;gap:8px;border:1px dashed #cdd9e3;background:#f7fafc;border-radius:8px;padding:5px 10px;font:inherit;font-size:12.5px;color:#2b3b47;cursor:pointer;text-align:left}'
  +'.po-casepick:hover{border-color:#2f6e9f;background:#eef6fb}'
  +'.po-casepick .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}'
  +'.po-casepick.is-buero .t{font-weight:400;color:#66737f}'
  +'.po-casepanel{position:absolute;left:64px;right:14px;top:100%;z-index:40;background:#fff;border:1px solid #c7d4dc;border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.24);overflow:hidden;font-size:12px;display:none}'
  +'.po-casehead{padding:10px 12px 8px;border-bottom:1px solid #e2eaf0;background:#f7fafc}.po-casehead strong{display:block;font-size:12.5px;color:#24465e;line-height:1.25}.po-casehead small{display:block;margin-top:2px;font-size:11px;color:#718391;line-height:1.35}'
  +'.po-casesearch{padding:8px 10px 7px;border-bottom:1px solid #e7eef3;background:#fff}.po-casesearch input{display:block;width:100%;height:32px;border:1px solid #cbd9e3;border-radius:8px;padding:5px 9px;font:12.5px inherit;color:#24384a;background:#fff;outline:none}.po-casesearch input:focus{border-color:#4d8fba;box-shadow:0 0 0 3px rgba(47,110,159,.13)}'
  +'.po-caserows{max-height:min(332px,calc(100vh - 250px));overflow:auto;padding:5px 0 7px}.po-casegroup{padding:8px 12px 4px;font-size:10.5px;font-weight:800;letter-spacing:.045em;text-transform:uppercase;color:#708594}.po-caseempty{padding:14px 12px;color:#718391;font-size:12.5px;text-align:center}'
  +'.po-caseitem{display:grid;grid-template-columns:19px minmax(0,1fr) auto;align-items:center;gap:7px;min-height:42px;padding:7px 12px;cursor:pointer;color:#24384a;border-bottom:1px solid #edf2f5}'
  +'.po-casecheck{width:19px;color:#2d719d;font-size:14px;font-weight:800;text-align:center}.po-caselabel{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.po-casekind{font-size:10.5px;font-weight:600;color:#718796;background:#edf3f7;border-radius:999px;padding:2px 7px;white-space:nowrap}'
  +'.po-caseitem:last-child{border-bottom:none}.po-caseitem:hover{background:#eef6fb}.po-caseitem.active{font-weight:700;background:#e8f2fa}'
  +'@keyframes mxAiPulse{50%{opacity:.45}}'
  +'.mx-ai-inline-busy{color:#7a8b98;font-style:italic;animation:mxAiPulse 1.2s ease-in-out infinite}'
  +'.mx-ai-bar{display:flex;align-items:center;gap:7px;width:100%;border:none;border-top:1px solid #eef2f6;background:#fbfdfe;padding:7px 13px;font:inherit;font-size:12px;color:#4c5b66;cursor:pointer;text-align:left;flex:0 0 auto}'
  +'.mx-ai-bar:hover{color:#1f4e78}'
  +'.mx-ai-bar svg{width:14px;height:14px;flex:0 0 auto;color:#2f6e9f}'
  +'.mx-ai-bar .t{font-weight:600;flex:0 0 auto}'
  +'.mx-ai-bar .mx-ai-case{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#8a97a1}'
  +'.mx-ai-bar .cv{flex:0 0 auto;color:#8a97a1}'
  +'.mx-ai-body{display:flex;flex-direction:column;border-top:1px solid #eef2f6;background:#fff;flex:0 0 auto}'
  +'.mx-ai-log{height:190px;overflow-y:auto;padding:10px 14px;display:flex;flex-direction:column;gap:7px;background:#fbfdfe}'
  +'.mx-ai-msg{max-width:82%;border-radius:12px;padding:7px 11px;font-size:12.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word}'
  +'.mx-ai-msg.user{align-self:flex-end;background:#eaf2f8;color:#1f3a52;border:1px solid #cfe0ee;border-bottom-right-radius:4px}'
  +'.mx-ai-msg.assistant{align-self:flex-start;background:#fff;border:1px solid #e2e8ee;color:#22323e;border-bottom-left-radius:4px}'
  +'.mx-ai-msg.err{background:#fdf1f0;border-color:#ecc8c5;color:#8a2b25}'
  +'.mx-ai-take{align-self:flex-start;margin:-2px 0 2px 6px;border:none;background:none;color:#2f6e9f;font-size:11.5px;cursor:pointer;padding:0}'
  +'.mx-ai-take:hover{text-decoration:underline;color:#1f4e78}'
  +'.mx-ai-empty{color:#8a97a1;font-size:12px;text-align:center;margin:auto;padding:12px;line-height:1.5}'
  +'.mx-ai-busy{align-self:flex-start;color:#8a97a1;font-size:12px;padding:2px 5px}'
  +'.mx-ai-files{display:flex;flex-wrap:wrap;gap:5px;padding:0 13px}'
  +'.mx-ai-files:not(:empty){padding:7px 13px 0}'
  +'.mx-ai-chip{display:inline-flex;align-items:center;gap:6px;background:#f1f5f9;border:1px solid #e2e8ee;border-radius:999px;padding:2px 10px;font-size:11.5px;color:#3d4c59;max-width:230px}'
  +'.mx-ai-chip .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
  +'.mx-ai-chip button{border:none;background:none;color:#6d87a0;cursor:pointer;padding:0;font-size:13px;line-height:1;flex:0 0 auto}'
  +'.mx-ai-inputrow{display:flex;align-items:center;gap:6px;padding:8px 13px 5px}'
  +'.mx-ai-inputrow input[type=text]{flex:1;min-width:0;border:1px solid #c9d3dc;border-radius:999px;padding:6px 13px;font-size:12.5px;outline:none;background:#fff}'
  +'.mx-ai-inputrow input[type=text]:focus{border-color:#2f6e9f}'
  +'.mx-ai-hint{padding:2px 14px 8px;font-size:10.5px;color:#a7b3bc}.mx-ai-quick{display:flex;flex-wrap:wrap;gap:5px;padding:8px 13px 0}.mx-ai-quick button{border:1px solid #cdd9e3;background:#fff;color:#2b3b47;border-radius:999px;padding:3px 10px;font-size:11.5px;cursor:pointer}.mx-ai-quick button:hover{border-color:#2f6e9f;color:#1f4e78;background:#eef6fb}'
  +'.po-body{position:relative}'
  +'.po-body.mx-aitip:before{content:"Nachricht schreiben – oder \u201E@KI Ihre Anweisung\u201C + Eingabetaste: die KI schreibt hier direkt los.";position:absolute;top:12px;left:16px;right:16px;color:#a7b3bc;pointer-events:none}'
  +'.mx-mfpop{overflow:hidden}.mx-mfpop .mx-mf-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;padding:9px 12px;display:flex;flex-direction:column;gap:7px}.mx-mfpop .mx-mf-foot{flex:0 0 auto;padding:9px 12px;border-top:1px solid #eef2f6;background:#fff}.mx-mfpop .mx-mf-foot button{width:100%}';
const MXPO_DARK_CSS='body.mx-pop-dark{background:#15232d;color:#e7f0f5;color-scheme:dark}'+'.mx-pop-dark .po-fields,.mx-pop-dark .po-tools,.mx-pop-dark .po-foot{background:#1a2a35;border-color:#405563}'+'.mx-pop-dark .po-row{border-color:#314653}.mx-pop-dark .po-row label,.mx-pop-dark .po-doku{color:#afc0ca}'+'.mx-pop-dark .po-row input,.mx-pop-dark .po-row select{background:transparent!important;color:#e7f0f5!important}'+'.mx-pop-dark .po-row input::placeholder{color:#8ea3b0}.mx-pop-dark .po-tools .sep{background:#405563}'+'.mx-pop-dark .po-ib{color:#b1c5d0}.mx-pop-dark .po-ib:hover{background:#273f4e;color:#edf8ff}'+'.mx-pop-dark .po-font-select,.mx-pop-dark .po-foot select,.mx-pop-dark .po-btn{background:#111d26;color:#e7f0f5;border-color:#496373}'+'.mx-pop-dark .po-btn:hover:not(:disabled){background:#243d4d;border-color:#79b7df;color:#effaff}'+'.mx-pop-dark .po-btn.pri{background:#2b6d98;border-color:#2b6d98;color:#fff}'+'.mx-pop-dark .po-body{background:#172630;color:#e7f0f5}.mx-pop-dark .po-body:empty:before{color:#8ea3b0}'+'.mx-pop-dark .po-body table td,.mx-pop-dark .po-body table th{border-color:#4a6677}'+'.mx-pop-dark .po-atts,.mx-pop-dark .rp-atts{background:#1a2a35;border-color:#405563}'+'.mx-pop-dark .po-att,.mx-pop-dark .rp-att{background:#1e323e;border-color:#496575;color:#c5e4f4}'+'.mx-pop-dark .po-casepick{background:#1b2d38;border-color:#587386;color:#e0edf3}'+'.mx-pop-dark .po-casepick:hover,.mx-pop-dark .po-caseitem:hover{background:#243d4d;border-color:#79b7df}'+'.mx-pop-dark .po-casepick.is-buero .t{color:#a9bbc6}.mx-pop-dark .po-casepanel,.mx-pop-dark .rp-pick{background:#182832;border-color:#4a6677;color:#e7f0f5;box-shadow:0 12px 34px rgba(0,0,0,.56)}'+'.mx-pop-dark .po-casehead{background:#1b2d38;border-color:#405563}.mx-pop-dark .po-casehead strong{color:#b9e1f5}.mx-pop-dark .po-casehead small{color:#9db2bf}.mx-pop-dark .po-casesearch{background:#182832;border-color:#405563}.mx-pop-dark .po-casesearch input{background:#101c25;color:#e7f0f5;border-color:#587386}.mx-pop-dark .po-casesearch input::placeholder{color:#8ea3b0}.mx-pop-dark .po-casegroup{color:#9fc8df}.mx-pop-dark .po-caseempty{color:#a9bbc6}'+'.mx-pop-dark .po-caseitem,.mx-pop-dark .rp-pick .row{color:#e4eef4;border-color:#314653}.mx-pop-dark .po-caseitem.active{background:#315d75;color:#f0faff}.mx-pop-dark .po-casecheck{color:#9fdbfa}.mx-pop-dark .po-casekind{background:#294555;color:#b9d8e8}.mx-pop-dark .po-caseitem.active .po-casekind{background:#1e4359;color:#ccecff}'+'.mx-pop-dark .rp-subj{color:#e9f5fb}.mx-pop-dark .rp-meta{background:#172630;border-color:#405563}.mx-pop-dark .rp-av{background:#29485b;color:#a9ddf8}'+'.mx-pop-dark .rp-who,.mx-pop-dark .rp-who b{color:#dce8ef}.mx-pop-dark .rp-address-label,.mx-pop-dark .rp-when,.mx-pop-dark .rp-cnt{color:#a9bbc6}'+'.mx-pop-dark .rp-address-toggle{color:#a9bbc6}.mx-pop-dark .rp-address-toggle:hover{background:#284353;color:#dff4ff}'+'.mx-pop-dark .rp-casebar{background:#1c3328;border-color:#3e6651;color:#c5e8d0}.mx-pop-dark .rp-casebar.done{background:#1c3041;border-color:#3c6280;color:#c9e5f8}'+'.mx-pop-dark .rp-casebar select{background:#111d26;color:#e7f0f5;border-color:#496373}'+'.mx-pop-dark .rp-bodywrap,.mx-pop-dark .rp-bodycontent{background:#15232d}.mx-pop-dark .rp-bodywrap iframe{background:#15232d}'+'.mx-pop-dark .rp-imgbar{background:#332d1e;border-color:#76653a;color:#f1d78b}.mx-pop-dark .rp-pick .grp{color:#9fc2d5}'+'.mx-pop-dark .mx-ai-bar,.mx-pop-dark .mx-ai-body,.mx-pop-dark .mx-ai-log{background:#131f28;border-color:#405563}'+'.mx-pop-dark .mx-ai-msg.assistant{background:#1c2d38;color:#e4eef4;border-color:#405563}.mx-pop-dark .mx-ai-inputrow textarea{background:#111d26;color:#e7f0f5;border-color:#496373}';
function mxMailDark(){return !!(document.documentElement&&document.documentElement.dataset&&document.documentElement.dataset.theme==='dark');}
function mxMailFrameCSS(){const dark=mxMailDark();return 'body{margin:12px 16px;font:13px/1.55 Arial,Helvetica,sans-serif;color:'+(dark?'#e7f0f5':'#22323e')+';background:'+(dark?'#15232d':'#fff')+';word-break:break-word}img{max-width:100%;height:auto}img[data-mx-src]{display:none!important;width:0!important;height:0!important;max-width:0!important;max-height:0!important}a{color:'+(dark?'#8fcaeb':'#1f4e78')+'}blockquote{border-left:3px solid '+(dark?'#4a6677':'#d5dfe8')+';margin:6px 0;padding:2px 12px;color:'+(dark?'#b8cbd6':'#556')+'}';}

window.__mxAiPopCSS=function(){
  var out=[];
  try{
    var cs=getComputedStyle(document.documentElement);
    var vars=['--blue','--blue2','--line','--surface','--surface-2','--ink','--muted','--bg','--card','--red'];
    var decl=vars.map(function(v){var val=cs.getPropertyValue(v);return (val&&val.trim())?(v+':'+val.trim()):'';}).filter(Boolean).join(';');
    if(decl)out.push(':root{'+decl+'}');
  }catch(_e){}
  var re=/mx-ai|mx-ib|ai-prompt|ai-pm|aipm|(^|[\s,>+~(])\.pc(\b|[.:,)])|ai-icon-btn|ai-stop-btn|ai-usage/;
  try{
    for(var i=0;i<document.styleSheets.length;i++){
      var rules=null; try{rules=document.styleSheets[i].cssRules;}catch(_e){continue;}
      if(!rules)continue;
      for(var j=0;j<rules.length;j++){
        var r=rules[j];
        try{ if(r.type===1 && r.selectorText && re.test(r.selectorText)) out.push(r.cssText); }catch(_e2){}
      }
    }
  }catch(_e3){}
  return out.join('\n');
};

function mxPopoutHTML(){
  return '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Neue Nachricht</title><style>'+MXPO_CSS+MXPO_DARK_CSS+(window.__mxAiPopCSS?window.__mxAiPopCSS():'')+'</style></head><body class="'+(mxMailDark()?'mx-pop-dark':'')+'">'
    +'<div class="po-head"><span class="po-title" id="poTitle">Neue Nachricht</span></div>'
    +'<div class="po-fields">'
      +'<div class="po-row"><label>Von</label><select id="poFrom"></select></div>'
      +'<div class="po-row"><label>An</label><input id="poTo" list="poCList" autocomplete="off" placeholder="E-Mail-Adressen, mit Komma getrennt"></div>'
      +'<div class="po-row"><label>Cc</label><input id="poCc" list="poCList" autocomplete="off"></div>'
      +'<div class="po-row"><label>Bcc</label><input id="poBcc" list="poCList" autocomplete="off"></div>'
      +'<div class="po-row"><label>Betreff</label><input id="poSubject"></div>'
      +'<div class="po-row po-caserow"><label>Fall</label><button type="button" class="po-casepick" id="poCasePick"><span class="t" id="poCaseLbl">Büroweit – kein Fallbezug</span><span style="color:#8a97a1">▾</span></button><div class="po-casepanel" id="poCasePanel"></div></div>'
      +'<datalist id="poCList"></datalist>'
    +'</div>'
    +'<div class="po-tools" id="poTools"></div>'
    +'<div class="po-body" id="poBody" contenteditable="true"></div>'
    +'<div class="po-atts" id="poAtts"></div>'
    +'<input type="file" id="poFile" multiple style="display:none">'
    +'<div class="po-foot">'
      +'<button type="button" class="po-btn pri" id="poSend">Senden</button>'
      +'<button type="button" class="po-btn" id="poDraft">Als Entwurf</button>'
      +'<select id="poPrio"><option value="normal">Priorität: Normal</option><option value="high">Priorität: Hoch</option><option value="low">Priorität: Niedrig</option></select>'
      +'<span class="po-sp"></span>'
      +'<label class="po-doku"><input type="checkbox" id="poDoku"> In Falldokumentation</label>'
      +'<select id="poCase" disabled><option value="">Fall wählen …</option></select>'
    +'</div>'
    +'<div id="poAiHost"></div>'
    +'</body></html>';
}

async function openMailPopout(c){
  const w=window.open('','','width=900,height=800');
  if(!w){toast('Das Pop-up-Fenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.');return null;}
  return await mxPopoutInto(w,c);
}
/* Editor in ein BESTEHENDES Fenster schreiben - genutzt vom normalen Pop-out (frisches Fenster)
   UND vom Leseansicht-Morph (Antworten im selben Fenster; document.open ersetzt das Dokument und
   räumt die alten Listener automatisch ab). */
async function mxPopoutInto(w,c){
  const po={w,c,__sent:false};
  if(!Array.isArray(MX.popouts))MX.popouts=[];
  MX.popouts.push(po);
  try{w.document.open();w.document.write(mxPopoutHTML());w.document.close();}catch(_e){}
  let contacts=[];try{contacts=await loadContacts();}catch(_e){}
  try{await loadCases();}catch(_e){}
  if(w.closed){mxPopForget(po);return po;}
  try{wireMailPopout(po,contacts);}catch(_e){}
  return po;
}

function wireMailPopout(po,contacts){
  const w=po.w,d=w.document,c=po.c;
  const g=(id)=>d.getElementById(id);
  const from=g('poFrom');
  from.innerHTML=MX.accounts.map(a=>'<option value="'+eat(a.id)+'"'+(a.id===c.accountId?' selected':'')+'>'+esc(a.label+(a.email?' – '+a.email:''))+'</option>').join('');
  from.addEventListener('change',()=>{c.accountId=from.value});
  g('poTo').value=joinAddrList(c.to);g('poCc').value=joinAddrList(c.cc);g('poBcc').value=joinAddrList(c.bcc);
  const subj=g('poSubject');subj.value=c.subject||'';
  subj.addEventListener('input',()=>{c.subject=subj.value;const t=g('poTitle');if(t)t.textContent=subj.value||'Neue Nachricht'});
  g('poCList').innerHTML=(contacts||[]).filter(k=>k&&k.email).slice(0,400).map(k=>'<option value="'+eat(k.email)+'">'+eat((k.name||'')+(k.sub?' · '+k.sub:''))+'</option>').join('');
  const body=g('poBody');body.innerHTML=c.html||'';
  body.addEventListener('input',()=>{c.html=body.innerHTML;mxAiTipToggle(body)});
  mxAiTipToggle(body);
  const tools=g('poTools');
  const fmt=(cmd)=>{body.focus();try{d.execCommand(cmd)}catch(_e){}c.html=body.innerHTML};
  const mkBtn=(icon,title,fn)=>{const b=d.createElement('button');b.type='button';b.className='po-ib';b.title=title;b.innerHTML=ic(icon);b.addEventListener('mousedown',e=>{e.preventDefault();fn()});tools.appendChild(b);};
  const mkFont=()=>{const s=d.createElement('select');s.className='po-font-select';s.title='Schriftart';s.innerHTML=mxFontOptionsHTML();s.addEventListener('mousedown',()=>{try{const sel=w.getSelection();if(sel&&sel.rangeCount&&body.contains(sel.getRangeAt(0).commonAncestorContainer))c.__poFontRange=sel.getRangeAt(0).cloneRange();}catch(_e){}});s.addEventListener('change',()=>{body.focus();try{const sel=w.getSelection();if(c.__poFontRange&&sel){sel.removeAllRanges();sel.addRange(c.__poFontRange)}}catch(_e){}try{if(window.__richApplyFont)window.__richApplyFont(body,s.value,d);else d.execCommand('fontName',false,s.value);}catch(_e){}s.value='';c.html=body.innerHTML;});tools.appendChild(s);};
  const sep=()=>{const s=d.createElement('span');s.className='sep';tools.appendChild(s);};
  mkBtn('bold','Fett',()=>fmt('bold'));mkBtn('italic','Kursiv',()=>fmt('italic'));mkBtn('underline','Unterstrichen',()=>fmt('underline'));mkBtn('strike','Durchgestrichen',()=>fmt('strikeThrough'));
  sep();
  mkFont();
  sep();
  mkBtn('ul','Aufzählung',()=>fmt('insertUnorderedList'));mkBtn('ol','Nummerierte Liste',()=>fmt('insertOrderedList'));mkBtn('outdent','Einzug verringern',()=>fmt('outdent'));mkBtn('indent','Einzug erhöhen',()=>fmt('indent'));
  sep();
  mkBtn('alignL','Linksbündig',()=>fmt('justifyLeft'));mkBtn('alignC','Zentriert',()=>fmt('justifyCenter'));mkBtn('alignR','Rechtsbündig',()=>fmt('justifyRight'));
  sep();
  mkBtn('link','Link einfügen',()=>{let url=w.prompt('Link-Adresse (URL):','https://');if(!url)return;url=url.trim();if(!url)return;if(!/^(https?:|mailto:)/i.test(url))url='https://'+url;body.focus();try{d.execCommand('createLink',false,url)}catch(_e){}c.html=body.innerHTML});
  mkBtn('table','Tabelle einfügen',()=>{const r=Math.max(1,Math.min(20,parseInt(w.prompt('Zeilenanzahl:','3'),10)||0));if(!r)return;const cc=Math.max(1,Math.min(10,parseInt(w.prompt('Spaltenanzahl:','3'),10)||0));if(!cc)return;body.focus();try{d.execCommand('insertHTML',false,mxTableHTML(r,cc,true))}catch(_e){}c.html=body.innerHTML});
  mkBtn('eraser','Formatierung entfernen',()=>fmt('removeFormat'));
  sep();
  mkBtn('clip','Datei anhängen',()=>g('poFile').click());
  /* D56: gleiche Anlage, aber aus dem Dokumentenspeicher – speist dasselbe Datei-Feld. */
  mkBtn('folder','Aus dem Datei-Explorer anhängen',()=>window.__dokDateiEinfuegen(g('poFile'),'Als Anlage anhängen'));
  mkBtn('sig','Signatur einfügen',async()=>{let s='';try{s=await mxSignatureText(c.accountId)}catch(_e){}const blk=mxSigBlock(s);if(!blk){try{w.alert('Keine Signatur hinterlegt (Mail-Einstellungen).')}catch(_e){}return}body.innerHTML+=blk;c.html=body.innerHTML});
  /* D67: Vorlage einfügen – dieselbe Liste und dieselbe Platzhalter-Füllung wie im Hauptfenster.
     Die Auswahl wird in DIESEM Fenster gerendert (w.document), nicht im Hauptfenster. */
  mkBtn('file','Vorlage einfügen',async()=>{
    let list=[];
    try{list=(await loadTemplates(true))||[];}catch(_e){list=[];}
    const d=w.document;
    const alt=d.getElementById('poTplWahl');if(alt)alt.remove();
    const ov=d.createElement('div');
    ov.id='poTplWahl';
    ov.style.cssText='position:fixed;inset:0;background:#0006;z-index:99999;display:flex;align-items:center;justify-content:center';
    ov.innerHTML='<div style="background:#fff;border-radius:12px;padding:14px 16px;width:min(560px,92vw);max-height:80vh;overflow:auto;font-family:inherit;font-size:13px;box-shadow:0 20px 70px #0004">'
      +'<h3 style="margin:0 0 10px;color:#1f4e79;font-size:15px">Vorlage einfügen</h3>'
      +(list.length
        ?list.map((tp,i)=>'<button type="button" data-i="'+i+'" style="display:block;width:100%;text-align:left;border:1px solid #dde6ee;background:#fff;border-radius:8px;padding:7px 10px;margin-bottom:6px;cursor:pointer;font-family:inherit;font-size:13px"><b>'+esc(tp.name||'Vorlage')+'</b><br><span style="color:#7b8b99;font-size:11.5px">'+esc(String(tp.subject||'').slice(0,70))+(tp.__builtin?' · Standard':(tp.visibility==='public'?' · büroweit':' · privat'))+'</span></button>').join('')
        :'<div style="color:#5a6b7a;padding:6px 2px 10px">Noch keine Vorlagen vorhanden.<br>Anlegen: Mail-Einstellungen → „E-Mail-Vorlagen".</div>')
      +'<div style="text-align:right;margin-top:6px"><button type="button" id="poTplNein" style="border:1px solid #bdd0df;background:#fff;color:#1f4e79;border-radius:7px;padding:5px 12px;cursor:pointer;font-family:inherit">Abbrechen</button></div></div>';
    d.body.appendChild(ov);
    const zu=()=>{try{ov.remove();}catch(_e){}};
    ov.addEventListener('mousedown',e=>{if(e.target===ov)zu();});
    const nein=ov.querySelector('#poTplNein');if(nein)nein.onclick=zu;
    [].forEach.call(ov.querySelectorAll('[data-i]'),el=>{
      el.onclick=()=>{
        const tp=list[Number(el.getAttribute('data-i'))];
        zu();
        if(!tp)return;
        try{
          if(tp.subject&&!String(c.subject||'').trim()){
            c.subject=mxFillPlaceholders(tp.subject);
            const sf=g('poSubject');if(sf)sf.value=c.subject;
          }
          const html=esc(mxFillPlaceholders(tp.body||'')).replace(/\n/g,'<br>');
          body.innerHTML=html+(body.innerHTML?'<br>'+body.innerHTML:'');
          c.html=body.innerHTML;
        }catch(e){try{w.alert('Vorlage konnte nicht eingefügt werden.');}catch(_e){}}
      };
    });
  });
  const prio=g('poPrio');prio.value=c.priority||'normal';prio.addEventListener('change',()=>{c.priority=prio.value});
  const doku=g('poDoku'),caseSel=g('poCase');
  caseSel.innerHTML='<option value="">Fall wählen …</option>'+(MX.cases||[]).map(k=>'<option value="'+eat(k.id)+'"'+(String(k.id)===String(c.dokuCase)?' selected':'')+'>'+esc(mxCaseDisplay(k))+'</option>').join('');
  doku.checked=!!c.doku;caseSel.disabled=!c.doku;
  doku.addEventListener('change',()=>{c.doku=doku.checked;caseSel.disabled=!doku.checked});
  caseSel.addEventListener('change',()=>{c.dokuCase=caseSel.value});
  g('poFile').addEventListener('change',ev=>{mxPopAttach(po,ev.target.files);ev.target.value=''});
  mxPopRenderAtts(po);
  mxPopCaseUi(po);          /* Fallwechsler (Nutzerwunsch) */
  mxPopAiRender(po);        /* KI-Chat unter der Fussleiste */
  body.addEventListener('keydown',ev=>mxPopAiInlineKeydown(po,ev)); /* @KI-Inline-Befehl */
  g('poSend').addEventListener('click',()=>mxPopSend(po));
  g('poDraft').addEventListener('click',()=>mxPopSaveDraft(po));
  const t=g('poTitle');if(t)t.textContent=c.subject||'Neue Nachricht';
  w.addEventListener('beforeunload',()=>{if(po.__sent){mxPopForget(po);return}try{mxPopSyncFromDom(po);mxPopBeaconDraft(po)}catch(_e){}mxPopForget(po)});
  body.focus();
}

function mxPopSyncFromDom(po){
  const w=po.w,c=po.c;if(!w||w.closed)return;const d=w.document,g=(id)=>d.getElementById(id);
  if(g('poFrom'))c.accountId=g('poFrom').value;
  if(g('poTo'))c.to=parseAddrList(g('poTo').value);
  if(g('poCc'))c.cc=parseAddrList(g('poCc').value);
  if(g('poBcc'))c.bcc=parseAddrList(g('poBcc').value);
  if(g('poSubject'))c.subject=g('poSubject').value;
  if(g('poBody'))c.html=g('poBody').innerHTML;
  if(g('poPrio'))c.priority=g('poPrio').value;
  if(g('poDoku'))c.doku=g('poDoku').checked;
  if(g('poCase'))c.dokuCase=g('poCase').value;
  c.showCc=!!(c.cc.length||c.bcc.length);
}
function mxPopDataFrom(po){
  const c=po.c;
  return {contactLink:c.contactLink||null,to:joinAddrList(c.to),cc:joinAddrList(c.cc),bcc:joinAddrList(c.bcc),subject:c.subject,html:c.html,attachments:c.attachments,dokuCase:c.doku?c.dokuCase:'',priority:c.priority||'normal'};
}
function mxPopAttach(po,files){
  const c=po.c;let total=c.attachments.reduce((s,a)=>s+(a.dataBase64?a.dataBase64.length*0.75:0),0);
  [...(files||[])].forEach(f=>{
    if(total+f.size>18*1024*1024){try{po.w.alert('Anhänge zu groß (max. ca. 18 MB): '+f.name)}catch(_e){}return}
    total+=f.size;const rd=new FileReader();
    rd.onload=()=>{c.attachments.push({filename:f.name,mimeType:f.type||'application/octet-stream',dataBase64:String(rd.result).split(',')[1]||''});mxPopRenderAtts(po)};
    rd.readAsDataURL(f);
  });
}
function mxPopRenderAtts(po){
  const w=po.w;if(!w||w.closed)return;const host=w.document.getElementById('poAtts');if(!host)return;
  host.innerHTML=po.c.attachments.map((a,i)=>'<span class="po-att">'+esc(a.filename)+' <button type="button" data-i="'+i+'" title="Entfernen">×</button></span>').join('');
  host.querySelectorAll('button[data-i]').forEach(b=>b.addEventListener('click',()=>{po.c.attachments.splice(Number(b.dataset.i),1);mxPopRenderAtts(po)}));
}
/* ---- Fallwechsler im Pop-out (Nutzerwunsch): gleicher Look wie im Haupt-Editor; Panel im
   Popup-Dokument, Verdrahtung per addEventListener (Popup kennt die Opener-Funktionen nicht). ---- */
function mxPopCaseUi(po){
  const w=po.w;if(!w||w.closed)return;const d=w.document,g=id=>d.getElementById(id);
  const pick=g('poCasePick'),panel=g('poCasePanel'),lbl=g('poCaseLbl');
  if(!pick||!panel||!lbl)return;
  const refresh=()=>{
    const ctx=po.c.caseCtx;
    lbl.textContent=(ctx&&ctx.id)?('Fall: '+String(ctx.label||ctx.id)):'Büroweit – kein Fallbezug';
    pick.classList.toggle('is-buero',!(ctx&&ctx.id));
  };
  po.__caseRefresh=refresh;
  refresh();
  if(pick.__wired)return;pick.__wired=true;
  pick.addEventListener('click',()=>{
    if(panel.style.display==='block'){panel.style.display='none';return}
    const cases=(MX.cases||[]).slice().sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
    const cur=po.c.caseCtx?String(po.c.caseCtx.id):'';
    const item=(cid,label,active,kind)=>'<div class="po-caseitem'+(active?' active':'')+'" data-cid="'+eat(cid)+'" data-search="'+eat(String(label).toLocaleLowerCase('de'))+'" role="option" aria-selected="'+(active?'true':'false')+'"><span class="po-casecheck">'+(active?'✓':'')+'</span><span class="po-caselabel" title="'+eat(label)+'">'+esc(label)+'</span><span class="po-casekind">'+esc(kind)+'</span></div>';
    panel.innerHTML='<div class="po-casehead"><div><strong>Fallzuordnung</strong><small>Der Fallkontext füllt Platzhalter und aktiviert die Falldokumentation.</small></div></div>'
      +'<div class="po-casesearch"><input id="poCaseSearch" type="search" autocomplete="off" placeholder="Fall suchen …" aria-label="Fall suchen"></div>'
      +'<div class="po-caserows" role="listbox" aria-label="Fall für diese E-Mail">'
      +'<div class="po-casegroup">Ohne Fallbezug</div>'
      +item('','Büroweit – kein Fallbezug',!cur,'Büro')
      +(cases.length?('<div class="po-casegroup" id="poCaseGroup">Fälle ('+cases.length+')</div>'+cases.map(k=>item(k.id,mxCaseDisplay(k),String(k.id)===cur,'Fall')).join('')):'<div class="po-caseempty">Noch keine Fälle geladen.</div>')
      +'<div class="po-caseempty" id="poCaseEmpty" hidden>Kein passender Fall gefunden.</div></div>';
    panel.style.display='block';
    const search=panel.querySelector('#poCaseSearch');
    const empty=panel.querySelector('#poCaseEmpty');
    const group=panel.querySelector('#poCaseGroup');
    const poCaseFilter=()=>{
      const needle=String((search&&search.value)||'').trim().toLocaleLowerCase('de');
      let hits=0,caseHits=0;
      panel.querySelectorAll('.po-caseitem').forEach(it=>{
        const show=!needle||String(it.dataset.search||'').includes(needle);
        it.hidden=!show;if(show){hits++;if(it.dataset.cid)caseHits++;}
      });
      if(group)group.hidden=!!needle&&!caseHits;
      if(empty)empty.hidden=!!hits;
    };
    if(search){search.addEventListener('input',poCaseFilter);setTimeout(()=>{try{search.focus()}catch(_e){}},0);}
  });
  panel.addEventListener('mousedown',e=>{
    const it=e.target.closest('.po-caseitem');if(!it||it.dataset.cid===undefined)return;
    e.preventDefault();panel.style.display='none';
    mxPopSetCase(po,it.dataset.cid||'');
  });
  d.addEventListener('mousedown',e=>{
    if(panel.style.display!=='block')return;
    if(e.target.closest&&(e.target.closest('#poCasePanel')||e.target.closest('#poCasePick')))return;
    panel.style.display='none';
  });
}
function mxPopSetCase(po,id){
  const c=po.c,w=po.w;if(!c||!w||w.closed)return;const d=w.document,g=k=>d.getElementById(k);
  if(!id){c.caseCtx=null;c.doku=false;}
  else{
    const k=(MX.cases||[]).find(x=>String(x.id)===String(id));
    let label=k?k.label:id,data=mxCaseDataById(id);
    if(window.__appMode!=='online'){try{data=(window.state&&window.state.caseData)||{};if(!k)label=(window.caseLabelOf&&window.caseLabelOf(window.state))||label;}catch(_e){}}
    c.caseCtx={id:String(id),label:label,data:data||{}};
    c.doku=true;c.dokuCase=String(id);
    const subj=g('poSubject');
    if(subj){subj.value=mxFillPlaceholders(subj.value||'',c.caseCtx.data,false);c.subject=subj.value;const t=g('poTitle');if(t)t.textContent=subj.value||'Neue Nachricht';}
    const body=g('poBody');
    if(body){body.innerHTML=mxFillPlaceholders(body.innerHTML,c.caseCtx.data,true);c.html=body.innerHTML;mxAiTipToggle(body);}
  }
  const doku=g('poDoku'),caseSel=g('poCase');
  if(doku)doku.checked=!!c.doku;
  if(caseSel){caseSel.disabled=!c.doku;caseSel.value=c.doku?String(c.dokuCase||''):'';}
  if(po.__caseRefresh)po.__caseRefresh();
  mxPopAiRender(po); /* Fall-Label in der Chat-Leiste aktualisieren */
}
/* ---- KI-Chat im Pop-out: gleicher Zustand (c.aiChat) und gleiche Logik wie im Haupt-Editor,
   gerendert ins Popup-DOM. Die Original/Text-Wahl wird hier NICHT als Dialog gestellt (er laege
   im Hauptfenster hinter dem Popup) - es gilt die gemerkte Einstellung des Moduls 'mailChat'. ---- */
function mxPopAiRender(po){
  const w=po.w;if(!w||w.closed)return;const d=w.document;
  const host=d.getElementById('poAiHost');if(!host)return;
  const c=po.c,a=mxAiState(c);
  const caseLbl=(c.caseCtx&&c.caseCtx.id)?('Fall: '+esc(c.caseCtx.label||c.caseCtx.id)):'Büroweit – kein Fallbezug';
  let h='<div class="mx-ai-bar"><button type="button" class="mx-ai-bartog" id="poAiToggle">'+ic('ai')
    +'<span class="t">KI-Assistent</span><span class="mx-ai-case">'+caseLbl+(a.msgs.length?' · '+a.msgs.length+' Nachricht'+(a.msgs.length===1?'':'en'):'')+((window.__aiUsageTotalLine&&window.__aiUsageTotalLine())?'<span class="ai-usage-total">'+window.__aiUsageTotalLine()+'</span>':'')+'</span><span class="cv">'+(a.open?'▾':'▸')+'</span></button>'+(window.__mxAiBarIcons?window.__mxAiBarIcons():'')+'</div>';
  if(a.open){
    const bubbles=a.msgs.map((m,mi)=>{
      const cls=m.role==='user'?'user':('assistant'+(m.err?' err':''));
      let b='<div class="mx-ai-msg '+cls+'">'+window.__aiRenderMsg(m)+'</div>'+(m._usage?'<div class="mx-ai-usage" style="font-size:10px;opacity:.55;margin:-1px 0 5px 3px">'+esc(m._usage)+'</div>':'');
      if(m.role==='assistant'&&!m.err)b+='<button type="button" class="mx-ai-take" data-mi="'+mi+'">In E-Mail übernehmen</button>';
      return b;
    }).join('');
    const empty='<div class="mx-ai-empty">Stelle eine Frage zum Fall oder lass dir beim Formulieren helfen.<br>Tipp: „@KI Anweisung“ direkt im Mailtext + Eingabetaste lässt die KI an Ort und Stelle schreiben.</div>';
    const chips=a.files.map(f=>'<span class="mx-ai-chip" title="'+eat(f.method||f.mime||'')+'"><span class="nm">'+esc(f.name)+'</span><button type="button" data-fid="'+eat(f.id)+'" title="Entfernen">×</button></span>').join('')
      +(a.reading?'<span class="mx-ai-chip"><span class="nm">Dateien werden gelesen …</span></span>':'');
    h+='<div class="mx-ai-body">'
      +'<div class="mx-ai-log" id="poAiLog">'+(bubbles||empty)+(a.busy?'<div class="mx-ai-busy">Antwort wird erstellt …</div>':'')+'</div>'
      +'<div class="mx-ai-files" id="poAiFiles">'+chips+'</div>'
      +'<div class="mx-ai-inputrow">'
      +'<textarea id="poAiInput" rows="1" placeholder="Frage zum Fall oder Formulierungswunsch …" oninput="this.style.height=\'auto\';this.style.height=Math.min(this.scrollHeight,120)+\'px\'"></textarea>'+window.__mxAiComposerCtx('compose')
      +'<label class="po-ib" title="Unterlagen für das Gespräch anhängen (nicht an die E-Mail)" style="cursor:pointer">'+ic('clip')+'<input type="file" id="poAiFile" multiple style="display:none"></label>'
      +'<button type="button" class="po-ib" id="poAiSend" title="Senden"'+(a.busy?' disabled':'')+'>'+ic('send')+'</button>'
      +'</div>'
      +window.__mxAiWebRow()+'<div class="mx-ai-hint">Falldaten, Entwurf und Gesprächs-Anlagen werden an den gewählten KI-Anbieter übertragen. Anlagen hier gehen NICHT als E-Mail-Anhang mit.</div>'
      +'</div>';
  }
  host.innerHTML=h;
  (window.__mxAiApplyTheme||(window.opener&&window.opener.__mxAiApplyTheme)||function(){})(host,'mxAiDark');
  const g=id=>d.getElementById(id);
  const tg=g('poAiToggle');if(tg)tg.addEventListener('click',()=>{a.open=!a.open;mxPopAiRender(po);if(a.open){const i=g('poAiInput');if(i)setTimeout(()=>i.focus(),0);}});
  const inp=g('poAiInput');if(inp)inp.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();mxPopAiSend(po);}});
  const sd=g('poAiSend');if(sd)sd.addEventListener('click',()=>mxPopAiSend(po));
  const fi=g('poAiFile');if(fi)fi.addEventListener('change',async ev=>{
    const files=[...(ev.target.files||[])];ev.target.value='';
    if(!files.length)return;
    if(typeof aiAddFilesToCollectionV45!=='function'){toast('Datei-Aufbereitung nicht verfügbar.');return}
    a.reading=true;mxPopAiRender(po);
    try{const added=await aiAddFilesToCollectionV45(files,a.files);a.files.push(...added);}
    catch(e){toast('Datei konnte nicht gelesen werden: '+((e&&e.message)||e));}
    a.reading=false;mxPopAiRender(po);
  });
  const fbox=g('poAiFiles');if(fbox)fbox.addEventListener('click',e=>{const b=e.target.closest('button[data-fid]');if(!b)return;a.files=a.files.filter(f=>f.id!==b.dataset.fid);mxPopAiRender(po);});
  const log=g('poAiLog');
  if(log){
    log.addEventListener('click',e=>{
      const b=e.target.closest('.mx-ai-take');if(!b)return;
      const m=a.msgs[Number(b.dataset.mi)];if(!m||m.role!=='assistant'||m.err)return;
      const body=d.getElementById('poBody');if(!body)return;
      body.innerHTML=mxAiMergeIntoBody(body.innerHTML,esc(m.content).replace(/\n/g,'<br>'));
      c.html=body.innerHTML;
      mxAiTipToggle(body);
      toast('Antwort in die E-Mail übernommen.');
    });
    log.scrollTop=log.scrollHeight;
  }
}
async function mxPopAiSend(po){
  const w=po.w;if(!w||w.closed)return;const d=w.document,c=po.c,a=mxAiState(c);
  const inp=d.getElementById('poAiInput');const text=String((inp&&inp.value)||'').trim();
  if(!text||a.busy)return;
  mxPopSyncFromDom(po); /* Betreff/Body als Prompt-Kontext aktualisieren */
  a.msgs.push({role:'user',content:text});
  if(inp)inp.value='';
  a.busy=true;mxPopAiRender(po);
  try{
    const cfg=(typeof ensureAIConfig==='function')?ensureAIConfig():{};
    window.__aiOriginalsOnce=null;window.__aiModuleKey='mailChat';
    try{await window.__aiEnsureOfficeContext();}catch(_e){}
    const _poStream=window.__aiChatStream(function(){return po.w&&po.w.document&&po.w.document.getElementById('poAiLog');},{bubbleClass:'mx-ai-msg assistant'});
    if((window.opener&&window.opener.__mxAiWebSearch)||window.__mxAiWebSearch)window.__aiWebSearchOnce=true;let obj;try{obj=await providerCall(mxAiPrompt(c),mxAiSchema(),cfg,[],'chat',a.files);}finally{try{_poStream.done();}catch(_e){}}
    a.msgs.push({role:'assistant',content:String((obj&&obj.reply)||'').trim()||'Dazu konnte ich keine Antwort erstellen.'});
    try{a.msgs[a.msgs.length-1]._usage=window.__aiUsageSnapshot();}catch(_e){}
  }catch(e){
    a.msgs.push({role:'assistant',err:true,content:'Fehler bei der KI-Anfrage: '+((e&&e.message)||e)});
  }finally{
    a.busy=false;mxPopAiRender(po);
    const ni=d.getElementById('poAiInput');if(ni)ni.focus();
  }
}
function mxPopAiInlineKeydown(po,e){
  if(e.key!=='Enter'||e.shiftKey)return;
  const w=po.w;if(!w||w.closed)return;const c=po.c;
  if(!c||c.aiInlineBusy)return;
  const body=w.document.getElementById('poBody');if(!body)return;
  let sel=null;try{sel=w.getSelection()}catch(_e){}
  if(!sel||!sel.anchorNode||!body.contains(sel.anchorNode))return;
  const info=mxAiInlineLineInfo(body,sel.anchorNode);
  if(!info||!mxAiInlineParse(info.text))return;
  e.preventDefault();
  const block=mxAiInlineWrap(body,info);
  mxAiInlineRunIn(c,body,w,block);
}
async function mxPopSaveDraft(po){
  mxPopSyncFromDom(po);const c=po.c,w=po.w;const dBtn=(!w.closed)&&w.document.getElementById('poDraft');
  try{
    const d=await jpost('/api/mailbox/drafts',{id:c.draftId||undefined,accountId:c.accountId,kind:'draft',data:mxPopDataFrom(po)});
    if(d&&d.id)c.draftId=d.id;
    await loadDrafts();renderRail();if(MX.cur.folder==='@drafts')loadList(true);
    if(dBtn&&!w.closed){const o=dBtn.textContent;dBtn.textContent='Gespeichert ✓';setTimeout(()=>{try{if(!w.closed)dBtn.textContent=o}catch(_e){}},1500);}
    return true;
  }catch(e){try{w.alert('Entwurf konnte nicht gespeichert werden: '+((e&&e.message)||e))}catch(_e){}return false}
}
function mxPopBeaconDraft(po){
  const c=po.c;
  try{
    const payload=JSON.stringify({id:c.draftId||undefined,accountId:c.accountId,kind:'draft',data:mxPopDataFrom(po)});
    if(navigator.sendBeacon)navigator.sendBeacon('/api/mailbox/drafts',new Blob([payload],{type:'application/json'}));
  }catch(_e){}
}
async function mxPopSend(po){
  mxPopSyncFromDom(po);const c=po.c,w=po.w;const data=mxPopDataFrom(po);
  if(!data.to){try{w.alert('Bitte mindestens einen Empfänger angeben.')}catch(_e){}return}
  const badChip=[].concat(c.to,c.cc,c.bcc).find(a=>!isMailAddr(a.address));
  if(badChip){try{w.alert('Ungültige E-Mail-Adresse: '+badChip.address)}catch(_e){}return}
  if(c.doku&&!c.dokuCase){try{w.alert('Bitte den Fall für die Falldokumentation wählen (oder Häkchen entfernen).')}catch(_e){}return}
  const p=MX.prefs||{};
  if(p.attachmentWarning!==false&&!c.attachments.length){const txt=stripHtmlToText(data.html).toLowerCase();if(/anbei|im anhang|anhang|anlage|beigef|beiliegend|attached/.test(txt)){if(!w.confirm('Im Text ist von einem Anhang/einer Anlage die Rede, es ist aber keine Datei angehängt.\n\nTrotzdem senden?'))return}}
  if(p.externalWarning){const own=String((accById(c.accountId)||{}).email||'').split('@')[1]||'';const ext=[].concat(c.to,c.cc,c.bcc).map(a=>a.address).filter(a=>{const dm=String(a).split('@')[1]||'';return own&&dm&&dm.toLowerCase()!==own.toLowerCase()});if(ext.length&&!w.confirm('Diese Nachricht geht an externe Empfänger:\n'+ext.join('\n')+'\n\nTrotzdem senden?'))return}
  const sBtn=(!w.closed)&&w.document.getElementById('poSend'),dBtn=(!w.closed)&&w.document.getElementById('poDraft');
  if(sBtn)sBtn.disabled=true;if(dBtn)dBtn.disabled=true;
  try{
    const sentResult=await jpost('/api/mailbox/accounts/'+encodeURIComponent(c.accountId)+'/send',{to:data.to,cc:data.cc,bcc:data.bcc,subject:data.subject,html:data.html,attachments:data.attachments,priority:data.priority});data.mailMessageId=sentResult.messageId||'';data.mailDispatchId=sentResult.dispatchId||'';data.mailAccountId=sentResult.accountId||c.accountId;
    mxRememberRecent(c);
    if(c.doku&&c.dokuCase){
      const mailSourceId=String(c.draftId||c.autoDokuSourceId||(c.autoDokuSourceId='mail-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)));
      await writeDokuEntry(c.dokuCase,data,mailSourceId);
    }
    if(c.draftId){try{await api('/api/mailbox/drafts/'+encodeURIComponent(c.draftId),{method:'DELETE'});await loadDrafts()}catch(_e){}}
    toast('E-Mail gesendet.'+(c.doku&&c.dokuCase?' Falldokumentation ergänzt.':''));
    renderRail();const sent=findSpecial(c.accountId,'\\Sent');if(MX.cur.scope==='account'&&sent&&MX.cur.folder===sent.path)loadList(true);
    po.__sent=true;mxPopForget(po);try{w.close()}catch(_e){}
  }catch(e){
    if(sBtn&&!w.closed)sBtn.disabled=false;if(dBtn&&!w.closed)dBtn.disabled=false;
    try{await jpost('/api/mailbox/drafts',{id:c.draftId||undefined,accountId:c.accountId,kind:'outbox',data:data});await loadDrafts();renderRail();}catch(_e2){}
    toast('Senden fehlgeschlagen: '+((e&&e.message)||e)+' – Nachricht liegt im Postausgang.');
    try{w.alert('Senden fehlgeschlagen: '+((e&&e.message)||e)+'\nDie Nachricht liegt im Postausgang.')}catch(_e){}
    po.__sent=true;mxPopForget(po);try{w.close()}catch(_e){}
  }
}
function mxPopForget(po){if(Array.isArray(MX.popouts)){const i=MX.popouts.indexOf(po);if(i>=0)MX.popouts.splice(i,1)}}

/* =============== Leseansicht: E-Mail in eigenem Fenster (voller Funktionsumfang) ===============
   Nutzerwunsch: Doppelklick in der Liste bzw. „Leseansicht"-Knopf öffnet die Mail in einem eigenen
   Browserfenster MIT kompletter Aktionsleiste; Antworten/Allen antworten/Weiterleiten verwandeln
   DASSELBE Fenster in den Mail-Editor (mxPopoutInto - kein neues Fenster, Größe bleibt erhalten).
   Das Hauptfenster treibt das Popup-DOM (gleiche Technik wie der Verfassen-Pop-out, keine Inline-
   Handler); Aktionen laufen über die A.*-Methoden mit explizitem Nachrichten-Override (mo). */
const MXRP_CSS='.rp-subj{font-size:16px;margin:12px 16px 0;color:#17303f;line-height:1.35}'
 +'.rp-meta{display:flex;gap:10px;align-items:flex-start;padding:8px 16px 10px;border-bottom:1px solid #eef2f6;flex:0 0 auto}'
 +'.rp-av{width:38px;height:38px;border-radius:50%;background:#e7eef4;color:#1f4e78;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;flex:0 0 auto}'
 +'.rp-who{flex:1;min-width:0;font-size:12.5px;color:#4c5b66;line-height:1.5;word-break:break-word}'
 +'.rp-who b{color:#22323e}'
 +'.rp-addresses{margin-top:2px;display:flex;flex-direction:column;gap:1px;max-height:min(32vh,220px);overflow-y:auto;overscroll-behavior:contain}'
 +'.rp-address-row{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px;align-items:start;min-width:0}'
 +'.rp-address-row.is-collapsible{grid-template-columns:auto minmax(0,1fr) 20px}'
 +'.rp-address-label{color:#8a97a1;white-space:nowrap}'
 +'.rp-address-values{min-width:0;overflow-wrap:anywhere}'
 +'.rp-address-row.is-collapsible:not(.is-expanded) .rp-address-values{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden}'
 +'.rp-address-toggle{width:20px;height:20px;padding:0;border:0;background:transparent;color:#8a97a1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;border-radius:4px}'
 +'.rp-address-toggle:hover{color:#1f4e78;background:#eef6fb}'
 +'.rp-address-toggle svg{width:13px;height:13px;transition:transform .15s}'
 +'.rp-address-row.is-expanded .rp-address-toggle svg{transform:rotate(180deg)}'
 +'.rp-when{flex:0 0 auto;font-size:11.5px;color:#8a97a1;padding-top:2px}'
 +'.rp-sp{flex:1}'
 +'.rp-cnt{font-size:11.5px;color:#8a97a1;padding:0 4px;white-space:nowrap}'
 +'.po-ib.rp-on{color:#b8860b}'
 +'.po-ib.rp-nospam{background:#e7f4ea;color:#237a3b}'
 +'.rp-casebar{display:flex;align-items:center;gap:8px;padding:7px 16px;border-bottom:1px solid #e3ecf3;background:#f5f9fc;font-size:12.5px;color:#2b4a63;flex:0 0 auto}'
 +'.rp-casebar.done{background:#eef7ef;border-color:#dcecdc;color:#2c5f2d}'
 +'.rp-casebar svg{width:14px;height:14px;flex:0 0 auto}'
 +'.rp-casebar select{border:1px solid #cdd9e3;border-radius:7px;padding:4px 7px;font:inherit;background:#fff;max-width:260px}'
 +'.rp-casebar .po-btn{padding:4px 10px;font-size:12px}'
 +'.rp-imgbar{position:absolute;left:16px;bottom:12px;z-index:70;max-width:min(360px,calc(100% - 32px));display:inline-flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid #e8d9ad;border-radius:8px;box-shadow:0 5px 18px rgba(50,42,18,.14);background:#fffaf0;font-size:11.5px;line-height:1.25;color:#725c12}'
 +'.rp-bodywrap{flex:1;min-height:0;display:flex;background:#fff;position:relative;overflow:hidden}'
 +'.rp-bodycontent{flex:1;min-height:0;display:flex}'
 +'.rp-bodywrap iframe{flex:1;border:none;background:#fff}'
 +'.rp-load{margin:auto;color:#8a97a1;font-size:13px}'
 +'.rp-atts{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px;flex:0 0 auto}'
 +'.rp-atts:not(:empty){padding:9px 16px;border-top:1px solid #eef2f6}'
 +'.rp-att{display:inline-flex;align-items:center;gap:6px;background:#f1f5f9;border:1px solid #e2e8ee;border-radius:7px;padding:4px 9px;font-size:12px;color:#1f4e78;text-decoration:none}'
 +'.rp-att svg{width:13px;height:13px;flex:0 0 auto}'
 +'.rp-pick{position:fixed;z-index:90;background:#fff;border:1px solid #d5dfe8;border-radius:10px;box-shadow:0 12px 34px rgba(15,42,63,.25);width:300px;max-height:min(84vh,560px);display:flex;flex-direction:column;overflow:hidden auto}'
 +'.rp-pick .grp{font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:#8a97a1;font-weight:700;padding:9px 12px 4px}'
 +'.rp-pick .row{display:flex;align-items:center;gap:9px;padding:7px 12px;font-size:12.5px;cursor:pointer;color:#22323e}'
 +'.rp-pick .row:hover{background:#eef6fb}'
 +'.rp-pick .row svg{width:15px;height:15px;flex:0 0 auto;color:#4c5b66}'
 +'.rp-pick input,.rp-pick select{border:1px solid #cdd9e3;border-radius:7px;padding:5px 8px;font:inherit;font-size:12.5px;margin:0}'
 +'.rp-lbl{width:12px;height:12px;border-radius:4px;flex:0 0 auto}'
 +'.rp-toast{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:#22323e;color:#fff;padding:8px 16px;border-radius:999px;font-size:12.5px;z-index:120;opacity:0;transition:opacity .25s;pointer-events:none;max-width:88%;text-align:center}';
function rpAddressLine(label,value){
  const items=mxAddressItems(value);
  if(!items.length)return '';
  const full=items.join(', ');
  const expandable=items.length>2||full.length>110;
  return '<div class="rp-address-row'+(expandable?' is-collapsible':'')+'">'
    +'<span class="rp-address-label">'+esc(label)+'</span>'
    +'<span class="rp-address-values">'+esc(full)+'</span>'
    +(expandable?'<button type="button" class="rp-address-toggle" aria-expanded="false" aria-label="Alle Empfänger anzeigen" title="Alle Empfänger anzeigen">'+ic('chevD')+'</button>':'')
    +'</div>';
}
function rpWireAddressToggles(root){
  root.querySelectorAll('.rp-address-toggle').forEach(btn=>btn.addEventListener('click',()=>{
    const row=btn.closest('.rp-address-row');if(!row)return;
    const expanded=row.classList.toggle('is-expanded');
    btn.setAttribute('aria-expanded',expanded?'true':'false');
    const label=expanded?'Empfängerliste einklappen':'Alle Empfänger anzeigen';
    btn.setAttribute('aria-label',label);btn.title=label;
  }));
}
function mxReadPopHTML(){
  return '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>E-Mail</title><style>'+MXPO_CSS+MXRP_CSS+MXPO_DARK_CSS+(window.__mxAiPopCSS?window.__mxAiPopCSS():'')+'</style></head><body class="'+(mxMailDark()?'mx-pop-dark':'')+'">'
    +'<div class="po-head"><span class="po-title" id="rpTitle">E-Mail</span></div>'
    +'<h1 class="rp-subj" id="rpSubj"></h1>'
    +'<div class="rp-meta" id="rpMeta" style="display:none"></div>'
    +'<div class="po-tools" id="rpBar" style="display:none"></div>'
    +'<div id="rpCase"></div>'
    +'<div class="rp-bodywrap" id="rpBodyWrap"><div class="rp-bodycontent" id="rpBodyContent"><div class="rp-load">Nachricht wird geladen …</div></div><div id="rpImg"></div></div>'
    +'<div class="rp-atts" id="rpAtts"></div>'
    +'<div id="rpAiHost"></div>'
    +'</body></html>';
}
function openReadPopout(m){
  const w=window.open('','','width=980,height=780');
  if(!w){toast('Das Pop-up-Fenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.');return null}
  const po={w,kind:'read',m:m||null};
  if(!Array.isArray(MX.popouts))MX.popouts=[];
  MX.popouts.push(po);
  try{w.document.open();w.document.write(mxReadPopHTML());w.document.close();}catch(_e){}
  try{w.addEventListener('beforeunload',()=>{rpClosePick(po);mxPopForget(po)})}catch(_e){}
  if(m)mxReadPopFill(po,m);
  return po;
}
function mxReadPopFill(po,m){
  const w=po.w;if(!w||w.closed||po.kind!=='read')return;
  po.m=m;
  const row=findListMsg(m.__acc,m.uid);
  po.flagged=!!((row||m).flagged);
  po.seen=row?(row.seen!==false):true;
  try{wireReadPopout(po)}catch(_e){}
}
function wireReadPopout(po){
  const w=po.w,m=po.m,d=w.document,g=id=>d.getElementById(id);
  const t=g('rpTitle');if(t)t.textContent=m.subject||'(ohne Betreff)';
  try{d.title=m.subject||'E-Mail'}catch(_e){}
  const sj=g('rpSubj');if(sj)sj.textContent=m.subject||'(ohne Betreff)';
  const meta=g('rpMeta');
  if(meta){
    meta.style.display='flex';
    meta.innerHTML='<div class="rp-av">'+esc(initialsOf(m.from))+'</div>'
      +'<div class="rp-who"><b>'+esc(addrLabel(m.from)||'(unbekannt)')+'</b>'+((m.from&&m.from.address)?' &lt;'+esc(m.from.address)+'&gt;':'')
      +'<div class="rp-addresses">'+rpAddressLine('An:',m.to)+rpAddressLine('Cc:',m.cc)+rpAddressLine('Bcc:',m.bcc)+'</div></div>'
      +'<span class="rp-when">'+esc(fmtWhen(m.date,true))+'</span>';
    rpWireAddressToggles(meta);
  }
  rpRenderBar(po);
  rpRenderCaseBar(po);
  rpRenderImgBar(po);
  rpRenderBody(po);
  rpRenderAtts(po);
  rpAiRender(po);
  try{const b=d.body;b.style.opacity='0';setTimeout(()=>{try{b.style.transition='opacity .22s';b.style.opacity='1'}catch(_e){}},20)}catch(_e){}
}
function rpRenderBar(po){
  const w=po.w;if(!w||w.closed)return;const d=w.document,m=po.m;
  const bar=d.getElementById('rpBar');if(!bar)return;
  bar.style.display='flex';bar.innerHTML='';
  const mk=(iconHtml,title,fn,cls)=>{const b=d.createElement('button');b.type='button';b.className='po-ib'+(cls?' '+cls:'');b.title=title;b.innerHTML=iconHtml;b.addEventListener('click',e=>fn(e,b));bar.appendChild(b);return b};
  const sep=()=>{const sx=d.createElement('span');sx.className='sep';bar.appendChild(sx)};
  mk(ic('reply'),'Antworten – dieses Fenster wird zum Editor',()=>mxRpMorphToCompose(po,'reply'));
  mk(ic('replyAll'),'Allen antworten – dieses Fenster wird zum Editor',()=>mxRpMorphToCompose(po,'replyAll'));
  mk(ic('forward'),'Weiterleiten – dieses Fenster wird zum Editor',()=>mxRpMorphToCompose(po,'forward'));
  const signature=mk(ic('book'),'Kontakt aus Signatur',()=>{window.focus();window.__abSignatureFromMessage?.(m)});signature.setAttribute('aria-label','Kontakt aus Signatur');
  sep();
  mk(ic('archive'),'Archivieren',async()=>{if(await A.archive(m))rpCloseWin(po)});
  mk(ic('move'),'In Ordner verschieben',(e,b)=>rpMovePick(po,b));
  mk(ic('trash'),'Löschen (Papierkorb)',async()=>{if(await A.del(m))rpCloseWin(po)});
  const j=mxIsJunk(m.__acc,m.__folder);
  mk(ic('ban'),j?'Kein Spam – zurück in den Posteingang':'Als Spam einsortieren',async()=>{if(await A.junk(m))rpCloseWin(po)},j?'rp-nospam':'');
  sep();
  mk(ic('eye'),'Leseansicht – nur lesen, ruhig formatiert (eigenes Fenster)',()=>openReadingView(m));
  mk(ic('star',po.flagged),po.flagged?'Stern entfernen':'Mit Stern markieren',async()=>{
    const target=!po.flagged;po.flagged=target;rpRenderBar(po);
    try{await rpFlag(po,{flagged:target})}catch(_e){po.flagged=!target;rpRenderBar(po)}
  },po.flagged?'rp-on':'');
  mk(ic(po.seen?'mailUnread':'mailOpen'),po.seen?'Als ungelesen markieren':'Als gelesen markieren',async()=>{
    const target=!po.seen;po.seen=target;rpRenderBar(po);
    try{await rpFlag(po,{seen:target})}catch(_e){po.seen=!target;rpRenderBar(po)}
  });
  sep();
  mk(ic('tag'),'Labels',(e,b)=>rpLabelPick(po,b));
  mk(ic('clock'),'Wiedervorlage (Snooze) – kommt zum Zeitpunkt zurück in den Posteingang',(e,b)=>rpSnoozePick(po,b));
  mk(ic('more'),'Mehr (.eml, Drucken, Aufgabe, KI-Antwort …)',(e,b)=>rpMorePick(po,b));
  const sp=d.createElement('span');sp.className='rp-sp';bar.appendChild(sp);
  const cnt=d.createElement('span');cnt.className='rp-cnt';cnt.textContent=(accById(m.__acc)||{}).label||'';bar.appendChild(cnt);
}
async function rpFlag(po,patch){
  const m=po.m;
  await jpost('/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/flags',Object.assign({folder:m.__folder,uid:m.uid},patch));
  try{
    const row=findListMsg(m.__acc,m.uid);
    if(row){
      if('seen'in patch&&(row.seen!==false)!==patch.seen)bumpUnseen(m.__acc,m.__folder,patch.seen?-1:1);
      Object.assign(row,patch);
      renderList();
      if(MX.msg&&MX.msg.__acc===m.__acc&&String(MX.msg.uid)===String(m.uid))renderRead();
    }
  }catch(_e){}
}
function rpRenderBody(po){
  const w=po.w;if(!w||w.closed)return;const d=w.document,m=po.m;
  const bw=d.getElementById('rpBodyContent')||d.getElementById('rpBodyWrap');if(!bw)return;
  bw.innerHTML='';
  const fr=d.createElement('iframe');
  fr.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox');
  fr.setAttribute('referrerpolicy','no-referrer');
  const inner=(m.__htmlShown||m.html)?(m.__htmlShown||m.html):('<pre style="font:13px/1.55 Arial,Helvetica,sans-serif;white-space:pre-wrap">'+esc(m.text||'(Kein Inhalt)')+'</pre>');
  fr.srcdoc='<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>'+mxMailFrameCSS()+'</style></head><body>'+inner+'</body></html>';
  bw.appendChild(fr);
}
function rpRenderImgBar(po){
  const w=po.w;if(!w||w.closed)return;const d=w.document,m=po.m;
  const host=d.getElementById('rpImg');if(!host)return;
  const n=m.__blocked||0;
  if(!n){host.innerHTML='';return}
  host.innerHTML='<div class="rp-imgbar">'+n+' externe'+(n===1?'s Bild':' Bilder')+' blockiert (Datenschutz). <button type="button" class="po-btn" id="rpImgLoad" style="padding:2px 9px;font-size:12px">Bilder laden</button></div>';
  const b=d.getElementById('rpImgLoad');
  if(b)b.addEventListener('click',()=>{m.__htmlShown=m.__htmlRaw;m.__blocked=0;rpRenderImgBar(po);rpRenderBody(po);try{if(MX.msg===m)renderRead()}catch(_e){}});
}
function rpRenderAtts(po){
  const w=po.w;if(!w||w.closed)return;const d=w.document,m=po.m;
  const host=d.getElementById('rpAtts');if(!host)return;
  const origin=location.origin;
  host.innerHTML=(m.attachments||[]).map(a=>'<a class="rp-att" href="'+origin+'/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/attachment?folder='+encodeURIComponent(m.__folder)+'&uid='+encodeURIComponent(m.uid)+'&idx='+a.index+'" download="'+eat(a.filename)+'">'+ic('clip')+'<span>'+esc(a.filename)+'</span><span style="color:#8a97a1">'+esc(fmtSize(a.size))+'</span></a>').join('');
}
function rpRenderCaseBar(po){
  const w=po.w;if(!w||w.closed)return;const d=w.document,m=po.m;
  const host=d.getElementById('rpCase');if(!host)return;
  const filed=(typeof mxFiledCase==='function')?mxFiledCase(m):null;
  if(m.__dokuDone||filed){host.innerHTML='<div class="rp-casebar done">'+ic('book')+' In Falldokumentation abgelegt: <b>'+esc(m.__dokuDone||(filed&&filed.caseLabel))+'</b></div>';return}
  const match=mxMatchCase(m.from&&m.from.address);
  if(match){
    host.innerHTML='<div class="rp-casebar">'+ic('book')+' Absender zugeordnet: <b>'+esc(match.caseLabel)+'</b><span class="rp-sp"></span><button type="button" class="po-btn" id="rpCaseGo" data-cid="'+eat(match.caseId)+'">In Falldokumentation ablegen</button></div>';
  }else{
    const cases=MX.cases||[];
    if(!cases.length){host.innerHTML='';loadCases().then(()=>{try{if(po.m===m&&!po.w.closed&&po.kind==='read')rpRenderCaseBar(po)}catch(_e){}}).catch(()=>{});return}
    host.innerHTML='<div class="rp-casebar">'+ic('book')+' Zu Fall zuordnen: <select id="rpCaseSel">'+cases.map(k=>'<option value="'+eat(k.id)+'">'+esc(mxCaseDisplay(k))+'</option>').join('')+'</select><button type="button" class="po-btn" id="rpCaseGo">In Falldokumentation ablegen</button><span class="rp-sp"></span></div>';
  }
  const b=d.getElementById('rpCaseGo');
  if(b)b.addEventListener('click',async()=>{
    const cid=b.dataset.cid||((d.getElementById('rpCaseSel')||{}).value||'');
    if(!cid)return;
    b.disabled=true;
    const ok=await A.dokuFile(cid,m);
    if(!po.w.closed){if(ok){rpRenderCaseBar(po);rpToast(po,'In der Falldokumentation abgelegt.')}else{b.disabled=false;rpToast(po,'Ablegen fehlgeschlagen.')}}
  });
}
function rpToast(po,msg){
  try{
    const d=po.w.document;
    let t=d.getElementById('rpToast');
    if(!t){t=d.createElement('div');t.id='rpToast';t.className='rp-toast';d.body.appendChild(t)}
    t.textContent=msg;t.style.opacity='1';
    if(po.__toastTimer)clearTimeout(po.__toastTimer);
    po.__toastTimer=setTimeout(()=>{try{t.style.opacity='0'}catch(_e){}},2600);
  }catch(_e){}
}
function rpPick(po,anchor,html,width){
  rpClosePick(po);
  const d=po.w.document;
  const el2=d.createElement('div');el2.className='rp-pick';if(width)el2.style.width=width+'px';
  el2.innerHTML=html;d.body.appendChild(el2);
  const vw=po.w.innerWidth||960,vh=po.w.innerHeight||760;
  let r={left:20,top:52,bottom:52};
  try{if(anchor&&anchor.getBoundingClientRect){const rr=anchor.getBoundingClientRect();if(rr.width||rr.height)r=rr}}catch(_e){}
  const pw=el2.offsetWidth||Number(width)||300,ph=el2.offsetHeight||220;
  let x=r.left,y=r.bottom+6;
  if(y+ph>vh-8)y=Math.max(8,r.top-ph-6);
  el2.style.left=Math.max(8,Math.min(x,vw-pw-8))+'px';
  el2.style.top=Math.max(8,Math.min(y,vh-ph-8))+'px';
  po.__pick=el2;
  po.__pickOut=(e)=>{if(po.__pick&&!po.__pick.contains(e.target))rpClosePick(po)};
  setTimeout(()=>{try{d.addEventListener('mousedown',po.__pickOut,true)}catch(_e){}},0);
  return el2;
}
function rpClosePick(po){
  try{if(po.__pick)po.__pick.remove()}catch(_e){}
  try{if(po.__pickOut)po.w.document.removeEventListener('mousedown',po.__pickOut,true)}catch(_e){}
  po.__pick=null;po.__pickOut=null;
}
function rpMovePick(po,anchor){
  const m=po.m;
  const opts=foldersOf(m.__acc).filter(f=>f.path!==m.__folder);
  const el2=rpPick(po,anchor,'<div class="grp">In Ordner verschieben</div><div class="rows">'
    +opts.map(f=>'<div class="row" data-p="'+eat(f.path)+'"><b>'+esc(folderDisplayName(f))+'</b></div>').join('')+'</div>',300);
  el2.addEventListener('click',async e=>{
    const r=e.target.closest('.row');if(!r)return;
    rpClosePick(po);
    if(await A.moveTo(r.dataset.p,m))rpCloseWin(po);else rpToast(po,'Verschieben fehlgeschlagen.');
  });
}
async function rpLabelPick(po,anchor){
  const m=po.m;
  try{await loadLabelsDef()}catch(_e){}
  if(po.w.closed)return;
  const row=findListMsg(m.__acc,m.uid)||m;
  const cur=new Set(mxMsgLabels(row));
  const el2=rpPick(po,anchor,'<div class="grp">Labels (Häkchen = an dieser Mail)</div><div class="rows">'
    +[1,2,3,4,5,6].map(sl=>'<div class="row" style="cursor:default"><span class="rp-lbl" style="background:'+MX_LABEL_COLORS[sl-1]+'"></span><span style="flex:1">'+esc(mxLabelName(sl))+'</span><input type="checkbox" data-tg="'+sl+'"'+(cur.has(sl)?' checked':'')+' style="accent-color:'+MX_LABEL_COLORS[sl-1]+'"></div>').join('')
    +'</div><div style="padding:6px 12px 9px;font-size:11px;color:#8a97a1">Label-Namen änderst du im Hauptfenster.</div>',290);
  el2.addEventListener('change',async e=>{
    const tg=e.target.closest('input[data-tg]');if(!tg)return;
    await A.setLabel(Number(tg.dataset.tg),tg.checked,m);
  });
}
function rpSnoozePick(po,anchor){
  const m=po.m;
  if(!m.messageId){rpToast(po,'Diese Nachricht hat keine Message-ID – Wiedervorlage nicht möglich.');return}
  const z=v=>String(v).padStart(2,'0');
  const dv=new Date(Date.now()+86400000);dv.setHours(8,0,0,0);
  const defVal=dv.getFullYear()+'-'+z(dv.getMonth()+1)+'-'+z(dv.getDate())+'T08:00';
  const el2=rpPick(po,anchor,'<div class="grp">Wiedervorlage – Mail kommt zurück in den Posteingang</div>'
    +'<div style="padding:9px 12px;display:flex;flex-direction:column;gap:7px">'
    +'<div style="display:flex;gap:6px;flex-wrap:wrap">'
    +'<button type="button" class="po-btn" data-q="morgen">Morgen 08:00</button>'
    +'<button type="button" class="po-btn" data-q="3t">In 3 Tagen</button>'
    +'<button type="button" class="po-btn" data-q="1w">In 1 Woche</button></div>'
    +'<input id="rpSnoozeAt" type="datetime-local" value="'+defVal+'">'
    +'<button type="button" class="po-btn pri" data-q="ok">Übernehmen</button></div>',300);
  el2.addEventListener('mousedown',async e=>{
    const b=e.target.closest('button[data-q]');if(!b)return;
    e.preventDefault();
    let dd=null;
    if(b.dataset.q==='morgen'){dd=new Date(Date.now()+86400000);dd.setHours(8,0,0,0)}
    else if(b.dataset.q==='3t'){dd=new Date(Date.now()+3*86400000);dd.setHours(8,0,0,0)}
    else if(b.dataset.q==='1w'){dd=new Date(Date.now()+7*86400000);dd.setHours(8,0,0,0)}
    else{const v=el2.querySelector('#rpSnoozeAt');dd=(v&&v.value)?new Date(v.value):null}
    if(!dd||isNaN(dd)||dd.getTime()<Date.now()+60000){rpToast(po,'Bitte einen Zeitpunkt in der Zukunft wählen.');return}
    rpClosePick(po);
    if(await A.snoozeAt(dd,m))rpCloseWin(po);else rpToast(po,'Wiedervorlage fehlgeschlagen.');
  });
}
function rpMorePick(po,anchor){
  const m=po.m;
  const hasAtt=(m.attachments||[]).length>0;
  const hasIcs=(m.attachments||[]).some(a=>/\.ics$/i.test(a.filename||'')||/calendar/i.test(a.contentType||''));
  const row2=(act,icon,label)=>'<div class="row" data-act="'+act+'">'+ic(icon)+'<b>'+label+'</b></div>';
  const el2=rpPick(po,anchor,'<div class="rows">'
    +row2('eml','dl','Als E-Mail-Datei (.eml) speichern')
    +row2('print','printer','Drucken / als PDF sichern')
    +row2('task','task','Aufgabe aus E-Mail erstellen')
    +row2('cal','calPlus','Kalender aus E-Mail erstellen')
    +row2('mfrist','clock','Frist aus E-Mail erstellen')
    +row2('mgen','file','Genehmigung aus E-Mail erstellen')
    +row2('mhk','book','Handkasse aus E-Mail erstellen')
    +row2('mverm','inbox','Vermögen aus E-Mail erstellen')
    +row2('mlu','task','Lebensunterhalt aus E-Mail erstellen')
    +row2('msr','tag','Schuldenregulierung aus E-Mail erstellen')
    +row2('mges','file','Gesundheit aus E-Mail erstellen')
    +row2('ai','ai','KI-Antwortentwurf erstellen')
    +row2('mailinbox','mail','E-Mail in Fall-Posteingang übernehmen')
    +(hasAtt?row2('mailattinbox','inbox','E-Mail und Anlage in Fall-Posteingang übernehmen'):'')
    +(hasAtt?row2('inbox','inbox','Anhänge in Fall-Posteingang übernehmen'):'')
      +(hasAtt?'<div class="row" style="flex-direction:row;align-items:center;gap:9px" onclick="this.closest(\'.mx-pick\').remove();var w=window.__mxDokAblage?window:(window.opener||{});w.__mxDokAblage&&w.__mxDokAblage()">'+ic('inbox')+'<b>Anhänge in Dokumente ablegen</b></div>':'')
    +(hasIcs?row2('ics','calPlus','Termineinladung in Kalender übernehmen'):'')
    +'</div>',340);
  el2.addEventListener('mousedown',async e=>{
    const r=e.target.closest('.row');if(!r)return;
    e.preventDefault();
    const act=r.dataset.act;
    if(act==='task'){rpModuleForm(po,'aufgabe',anchor);return}
    if(act==='cal'){rpModuleForm(po,'termin',anchor);return}
    if(act==='mfrist'||act==='mgen'||act==='mhk'||act==='mverm'||act==='mlu'||act==='msr'||act==='mges'){
      const MAP={mfrist:'frist',mgen:'genehmigung',mhk:'handkasse',mverm:'vermoegen',mlu:'lebensunterhalt',msr:'schuld',mges:'gesundheit'};
      rpModuleForm(po,MAP[act],anchor);return;
    }
    rpClosePick(po);
    const demoTag=MX.demo?' (Demo)':'';
    if(act==='eml'){A.emlDownload(m);rpToast(po,'.eml wird heruntergeladen.')}
    else if(act==='print'){A.printMsg(m);rpToast(po,'Druckdialog geöffnet (im Hauptfenster).')}
    else if(act==='ai'){rpToast(po,'KI erstellt einen Antwortentwurf …');A.aiReply(m,po)}
    else if(act==='mailinbox'){const ok=await A.emailToInbox(true,m);rpToast(po,ok?('E-Mail in den Fall-Posteingang übernommen'+demoTag+'.'):'Übernahme fehlgeschlagen.')}
    else if(act==='mailattinbox'){
      const okM=await A.emailToInbox(true,m);
      const att=hasAtt?await A.attachToInbox(true,m):{done:0,fail:0};
      const parts=[];if(okM)parts.push('E-Mail');if(att.done)parts.push(att.done+' Anlage'+(att.done===1?'':'n'));
      rpToast(po,parts.length?(parts.join(' und ')+' in den Fall-Posteingang übernommen'+demoTag+'.'):'Übernahme fehlgeschlagen.');
    }
    else if(act==='inbox'){const att=await A.attachToInbox(true,m);rpToast(po,att.done?(att.done+' Anhang'+(att.done===1?'':'e')+' übernommen'+(att.fail?(' – '+att.fail+' fehlgeschlagen'):'')+demoTag+'.'):'Übernahme fehlgeschlagen.')}
    else if(act==='ics'){const ok=await A.icsImport(m);rpToast(po,ok?'Termin aus der Einladung übernommen.':'Termin-Übernahme fehlgeschlagen.')}
  });
}
function rpCloseWin(po){rpClosePick(po);try{po.w.close()}catch(_e){}mxPopForget(po)}
/* Antworten/Allen antworten/Weiterleiten aus der Leseansicht: DASSELBE Fenster wird zum Editor.
   openCompose(__forPopout) baut nur das Compose-Objekt (Signatur, Zitat, Empfänger, Fall-Kontext);
   mxPopoutInto ersetzt das Fenster-Dokument (document.open räumt die alten Listener automatisch
   ab - Fenstergröße und Position bleiben erhalten). aiText: vorab erzeugter KI-Antwortentwurf. */
async function mxRpMorphToCompose(po,mode,aiText){
  const m=po.m;if(!m||!po.w||po.w.closed)return null;
  rpClosePick(po);
  let c=null;
  try{c=await openCompose({mode:mode,src:m,__forPopout:true})}catch(_e){}
  if(!c){rpToast(po,'Der Editor konnte nicht vorbereitet werden.');return null}
  if(po.w.closed)return null;
  mxPopForget(po);
  const po2=await mxPopoutInto(po.w,c);
  if(!po2||po.w.closed)return po2;
  if(aiText){
    try{
      const b=po2.w.document.getElementById('poBody');
      if(b){b.innerHTML=esc(aiText).replace(/\n/g,'<br>')+'<br><br>'+b.innerHTML;c.html=b.innerHTML;mxAiTipToggle(b)}
    }catch(_e){}
  }
  if(mode==='forward'&&(m.attachments||[]).length){
    pullForwardAttachments(m,c).then(()=>{try{mxPopRenderAtts(po2)}catch(_e){}}).catch(()=>{});
  }
  try{const b2=po2.w.document.body;b2.style.opacity='0';setTimeout(()=>{try{b2.style.transition='opacity .25s';b2.style.opacity='1'}catch(_e){}},20)}catch(_e){}
  return po2;
}

/* =============== Reine Leseansicht (Nur-Lesen-Fenster, Nutzerwunsch) ===============
   Ruhig formatierte Darstellung wie das frühere Mail-Fenster - bewusst OHNE Aktionsleiste.
   Für Aktionen gibt es daneben „In externem Fenster öffnen" (openReadPopout). */
function openReadingView(m){
  if(!m)return;
  const subj=m.subject||'(ohne Betreff)';
  const w=window.open('','mxread_'+Math.random().toString(36).slice(2),'width=820,height=700,resizable=yes,scrollbars=yes');
  if(!w){toast('Pop-up wurde blockiert – bitte Pop-ups für diese Seite erlauben.');return}
  const origin=location.origin;
  const meta='Von: '+esc(addrFull(m.from))+'<br>An: '+esc((m.to||[]).map(addrFull).join(', ')||'–')+((m.cc||[]).length?'<br>Cc: '+esc(m.cc.map(addrFull).join(', ')):'')+'<br>Datum: '+esc(fmtWhen(m.date,true));
  const bodyHtml=(m.__htmlShown||m.html)?(m.__htmlShown||m.html):('<pre style="font:13px/1.55 -apple-system,Arial;white-space:pre-wrap">'+esc(m.text||'')+'</pre>');
  const frameHtml='<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>'+mxMailFrameCSS()+'</style></head><body>'+bodyHtml+'</body></html>';
  const atts=(m.attachments||[]).length?('<div style="margin-top:16px;border-top:1px solid #e4ebf1;padding-top:10px">'+m.attachments.map(function(a){return '<a href="'+origin+'/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/attachment?folder='+encodeURIComponent(m.__folder)+'&uid='+encodeURIComponent(m.uid)+'&idx='+a.index+'" download="'+eat(a.filename)+'" style="display:inline-flex;gap:6px;align-items:center;margin:3px 12px 3px 0;color:#1f4e78;text-decoration:none">\uD83D\uDCCE '+esc(a.filename)+' ('+esc(fmtSize(a.size))+')</a>';}).join('')+'</div>'):'';
  const simpleDark=mxMailDark();
  const doc='<!doctype html><html lang="de"><head><meta charset="utf-8"><title>'+eat(subj)+'</title>'
    +'<style>body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;margin:0;color:'+(simpleDark?'#e7f0f5':'#22323e')+';background:'+(simpleDark?'#15232d':'#fff')+'}.wrap{max-width:840px;margin:0 auto;padding:22px}h1{font-size:19px;margin:0 0 10px;color:'+(simpleDark?'#e9f5fb':'#17303f')+'}.meta{font-size:12.5px;color:'+(simpleDark?'#a9bbc6':'#5c6d78')+';line-height:1.5;margin-bottom:14px}hr{border:none;border-top:1px solid '+(simpleDark?'#405563':'#e4ebf1')+';margin:0 0 14px}iframe{width:100%;border:none;min-height:440px;background:'+(simpleDark?'#15232d':'#fff')+'}a{color:'+(simpleDark?'#8fcaeb':'#1f4e78')+'}</style></head><body><div class="wrap">'
    +'<h1>'+esc(subj)+'</h1><div class="meta">'+meta+'</div><hr>'
    +'<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc="'+eat(frameHtml)+'"></iframe>'+atts+'</div></body></html>';
  try{w.document.open();w.document.write(doc);w.document.close();}catch(_e){}
}

/* =============== KI-Assistent im LESEbereich (Nutzerwunsch) ===============
   Gleicher Aufbau wie im Editor, unten im Lesebereich UND im Leseansicht-Fenster. Zustand je
   Nachricht (MX.readChats, Schlüssel mxMsgKey) - überlebt Neuzeichnen und reist ins Fenster mit.
   Zusätzlich Schnellaktionen mit vorgefertigten Prompts. */
const MX_READAI_QUICK=[
  ['Zusammenfassen','Fasse die E-Mail kompakt zusammen: Kernaussagen, Anliegen des Absenders sowie alle genannten Beträge, Daten und Fristen als übersichtliche Liste.'],
  ['Übersetzen','Übersetze den vollständigen Inhalt der E-Mail ins Deutsche. Ist sie bereits auf Deutsch, übertrage sie zusätzlich in einfache, klar verständliche Sprache. Struktur und Bedeutung beibehalten.'],
  ['Prioritäten & Handlung','Bewerte Priorität und Handlungsbedarf dieser E-Mail: Dringlichkeit (hoch/mittel/niedrig) mit kurzer Begründung, danach die konkreten nächsten Schritte für das Betreuungsbüro in sinnvoller Reihenfolge.'],
  ['Aufgabenanalyse','Prüfe, welche Einträge sich aus der E-Mail ergeben: Termin(e) mit Datum/Uhrzeit, Aufgabe(n), Frist(en) mit Stichtag und genehmigungspflichtige Vorgänge. Liste jeden Vorschlag mit den konkreten Feldwerten auf.'],
  ['Offene Fragen','Welche Punkte bleiben offen oder unklar? Formuliere die konkreten Rückfragen, die wir dem Absender stellen sollten.'],
  ['Tonanalyse','Analysiere den Ton der E-Mail (z. B. sachlich, fordernd, mahnend, freundlich), die Erwartungshaltung des Absenders und empfiehl Tonfall und Stil für unsere Antwort.']
];
window.__mxReadQuickLabel=prompt=>MX_READAI_QUICK.find(([,text])=>text===prompt)?.[0]||prompt;
window.__mxReadPick=function(kind,i){try{var l=(window.__aiPromptPresets?window.__aiPromptPresets('mailRead'):[])||[];var t=l[i];if(t==null)return;var inp=document.querySelector('[data-rai-input]');if(inp){inp.value=t;try{inp.dispatchEvent(new Event('input',{bubbles:true}));}catch(_e){}}var sb=document.querySelector('[data-rai-send]');if(sb)sb.click();}catch(_e){}};
function mxReadChatState(m){
  MX.readChats=MX.readChats||{};
  const k=mxMsgKey(m);
  const h=MX.readChats[k]=MX.readChats[k]||{};
  return mxAiState(h);
}
function mxReadAiCaseCtx(m){
  const filed=(typeof mxFiledCase==='function')?mxFiledCase(m):null;
  const match=filed?null:mxMatchCase(m.from&&m.from.address);
  const id=(filed&&filed.caseId)||(match&&match.caseId)||'';
  if(!id)return null;
  const k=(MX.cases||[]).find(x=>String(x.id)===String(id));
  const label=(filed&&filed.caseLabel)||(match&&match.caseLabel)||(k&&k.label)||String(id);
  let data=mxCaseDataById(id);
  if(window.__appMode!=='online'){try{data=(window.state&&window.state.caseData)||{}}catch(_e){}}
  return {id:String(id),label:label,data:data||{}};
}
function mxReadAiPrompt(m,a){
  const ctx=mxReadAiCaseCtx(m);
  const mailTxt=(m.text||stripHtmlToText(m.html||'')||'').slice(0,6000);
  const head='VON: '+addrFull(m.from)+'\nAN: '+((m.to||[]).map(addrFull).join(', ')||'–')+'\nDATUM: '+fmtWhen(m.date,true)+'\nBETREFF: '+(m.subject||'(ohne Betreff)');
  return window.__aiTpl('mail.read') +'FALLBEZUG: '+(ctx
      ?('Fall „'+String(ctx.label)+'“ – FALLDATEN:\n'+mxAiCaseJson(ctx.data))
      :'Der E-Mail ist KEIN Fall zugeordnet – es liegen keine Falldaten vor. Beantworte die Fragen anhand der E-Mail; weise bei fallspezifischen Fragen darauf hin, dass die Mail über die Fall-Leiste zugeordnet werden kann.')
    +(typeof window.__aiOfficeContext==='function'?window.__aiOfficeContext():'')+'\n\nEINGEGANGENE E-MAIL:\n'+head+'\n\nINHALT:\n'+mailTxt
    +'\n\nBISHERIGER GESPRÄCHSVERLAUF:\n'+mxAiTranscript(a&&a.msgs)
    +'\n\nAntworte jetzt auf die letzte Nachricht des Betreuers.';
}
async function mxReadAiRun(m,a,text,skipChoice,rerender){
  if(!text||a.busy)return;
  a.msgs.push({role:'user',content:text});
  a.busy=true;rerender();
  try{
    const cfg=(typeof ensureAIConfig==='function')?ensureAIConfig():{};
    if(!skipChoice&&a.files.length&&typeof aiRunOriginalsChoice==='function')await aiRunOriginalsChoice('mailChat',{moduleLabel:'KI-Assistent (E-Mail)',remember:true});
    else window.__aiOriginalsOnce=null;
    window.__aiModuleKey='mailChat';
    try{await window.__aiEnsureOfficeContext();}catch(_e){}
    const _raiStream=window.__aiChatStream(function(){return document.querySelector('[data-rai-log]');},{bubbleClass:'mx-ai-msg assistant'});
    if((window.opener&&window.opener.__mxAiWebSearch)||window.__mxAiWebSearch)window.__aiWebSearchOnce=true;let obj;try{obj=await providerCall(mxReadAiPrompt(m,a),mxAiSchema(),cfg,[],'chat',a.files);}finally{try{_raiStream.done();}catch(_e){}}
    a.msgs.push({role:'assistant',content:String((obj&&obj.reply)||'').trim()||'Dazu konnte ich keine Antwort erstellen.'});
    try{a.msgs[a.msgs.length-1]._usage=window.__aiUsageSnapshot();}catch(_e){}
  }catch(e){
    a.msgs.push({role:'assistant',err:true,content:'Fehler bei der KI-Anfrage: '+((e&&e.message)||e)});
  }finally{
    a.busy=false;rerender();
  }
}
function mxReadAiHTML(m,a){
  const ctx=mxReadAiCaseCtx(m);
  const caseLbl=ctx?('Fall: '+esc(ctx.label)):'Kein Fall zugeordnet';
  let h='<div class="mx-ai-bar"><button type="button" class="mx-ai-bartog" data-rai="toggle">'+ic('ai')
    +'<span class="t">KI-Assistent</span><span class="mx-ai-case">'+caseLbl+(a.msgs.length?' · '+a.msgs.length+' Nachricht'+(a.msgs.length===1?'':'en'):'')+((window.__aiUsageTotalLine&&window.__aiUsageTotalLine())?'<span class="ai-usage-total">'+window.__aiUsageTotalLine()+'</span>':'')+'</span><span class="cv">'+(a.open?'▾':'▸')+'</span></button>'+(window.__mxAiBarIcons?window.__mxAiBarIcons():'')+'</div>';
  if(a.open){
    const quick=(window.__aiPromptChipsHTML?window.__aiPromptChipsHTML('mailRead','window.__mxReadPick'):'');
    const bubbles=a.msgs.map((mm,mi)=>{
      const cls=mm.role==='user'?'user':('assistant'+(mm.err?' err':''));
      let b='<div class="mx-ai-msg '+cls+'">'+window.__aiRenderMsg(mm)+'</div>'+(mm._usage?'<div class="mx-ai-usage" style="font-size:10px;opacity:.55;margin:-1px 0 5px 3px">'+esc(mm._usage)+'</div>':'');
      if(mm.role==='assistant'&&!mm.err)b+='<button type="button" class="mx-ai-take" data-rai-take="'+mi+'">Als Antwort-Entwurf übernehmen</button>';
      return b;
    }).join('');
    const empty='<div class="mx-ai-empty">Frag zur E-Mail oder zum Fall – oder öffne die Schnellaktionen.</div>';
    const chips=a.files.map(f=>'<span class="mx-ai-chip" title="'+eat(f.method||f.mime||'')+'"><span class="nm">'+esc(f.name)+'</span><button type="button" data-rai-file="'+eat(f.id)+'" title="Entfernen">×</button></span>').join('')
      +(a.reading?'<span class="mx-ai-chip"><span class="nm">Dateien werden gelesen …</span></span>':'');
    h+='<div class="mx-ai-body">'
      +'<div class="mx-ai-log" data-rai-log>'+(bubbles||empty)+(a.busy?'<div class="mx-ai-busy">Antwort wird erstellt …</div>':'')+'</div>'
      +'<div class="mx-ai-files">'+chips+'</div>'
      +(mxMobileActive()?'<details class="mx-mobile-ai-prompts"><summary>Schnellaktionen</summary>'+quick+'</details>':quick)
      +'<div class="mx-ai-inputrow">'
      +'<textarea data-rai-input rows="1" placeholder="Frage zur E-Mail oder zum Fall …" oninput="this.style.height=\'auto\';this.style.height=Math.min(this.scrollHeight,120)+\'px\'"></textarea>'+window.__mxAiComposerCtx('read')
      +'<label class="mx-ib po-ib" title="Unterlagen für das Gespräch anhängen" style="cursor:pointer">'+ic('clip')+'<input type="file" data-rai-fileinput multiple style="display:none"></label>'
      +'<button type="button" class="mx-ib po-ib" data-rai-send title="Senden"'+(a.busy?' disabled':'')+'>'+ic('send')+'</button>'
      +'</div>'
      +window.__mxAiWebRow()+'<div class="mx-ai-hint">E-Mail-Inhalt, Falldaten und Gesprächs-Anlagen werden an den gewählten KI-Anbieter übertragen.</div>'
      +'</div>';
  }
  return h;
}
function mxReadAiWire(container,m,a,env){
  const q=sel=>container.querySelector(sel);
  const on=(sel,ev,fn)=>{const el2=q(sel);if(el2)el2.addEventListener(ev,fn)};
  on('[data-rai="toggle"]','click',()=>{if(mxMobileActive()&&container.id==='mxReadAiHost'){mxMobileShow(MXM.pane==='ai'?'read':'ai');return}a.open=!a.open;env.rerender();if(a.open)setTimeout(()=>{const i=q('[data-rai-input]');if(i)try{i.focus()}catch(_e){}},0)});
  container.querySelectorAll('[data-rai-quick]').forEach(b=>b.addEventListener('click',()=>{
    const qd=MX_READAI_QUICK[Number(b.dataset.raiQuick)];
    if(qd)mxReadAiRun(m,a,qd[1],env.skipChoice,env.rerender);
  }));
  const send=()=>{
    const i=q('[data-rai-input]');const text=String((i&&i.value)||'').trim();
    if(!text||a.busy)return;if(i)i.value='';a.draft='';
    mxReadAiRun(m,a,text,env.skipChoice,env.rerender);
  };
  on('[data-rai-send]','click',send);
  on('[data-rai-input]','input',e=>a.draft=e.target.value);
  const draftInput=q('[data-rai-input]');if(draftInput)draftInput.value=a.draft||'';
  on('[data-rai-input]','keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}});
  on('[data-rai-fileinput]','change',async e=>{
    const files=[...(e.target.files||[])];e.target.value='';
    if(!files.length)return;
    if(typeof aiAddFilesToCollectionV45!=='function'){env.toast('Datei-Aufbereitung nicht verfügbar.');return}
    a.reading=true;env.rerender();
    try{const added=await aiAddFilesToCollectionV45(files,a.files);a.files.push(...added)}
    catch(e2){env.toast('Datei konnte nicht gelesen werden: '+((e2&&e2.message)||e2))}
    a.reading=false;env.rerender();
  });
  container.querySelectorAll('[data-rai-file]').forEach(b=>b.addEventListener('click',()=>{a.files=a.files.filter(f=>f.id!==b.dataset.raiFile);env.rerender()}));
  container.querySelectorAll('[data-rai-take]').forEach(b=>b.addEventListener('click',()=>env.insert(Number(b.dataset.raiTake))));
  const log=q('[data-rai-log]');if(log)log.scrollTop=log.scrollHeight;
}
function renderReadAi(){
  const host=el('mxReadAiHost');if(!host)return;
  const m=MX.msg;
  if(!m||m.__draftView){host.innerHTML='';return}
  const a=mxReadChatState(m);
  host.innerHTML=mxReadAiHTML(m,a);
  window.__mxAiApplyTheme(host,'mxAiDark');
  if(document.querySelector('#mobileOnlineSheet.is-open .mx-mobile-prompt-sheet'))host.querySelector('#aiPromptMgr_mailRead')?.remove();
  mxReadAiWire(host,m,a,{rerender:renderReadAi,skipChoice:false,toast:toast,insert:async(mi)=>{
    const msg=a.msgs[mi];if(!msg||msg.role!=='assistant'||msg.err)return;
    await openCompose({mode:'reply',src:m});
    const b=el('mxBody');const c=MX.compose;
    if(c&&b){b.innerHTML=esc(msg.content).replace(/\n/g,'<br>')+'<br><br>'+b.innerHTML;c.html=b.innerHTML;try{mxAiTipToggle(b)}catch(_e){}}
    toast('Antwort-Entwurf in den Editor übernommen – bitte prüfen.');
  }});
  if(mxMobileActive())mxMobileAccess(host);
}
function rpAiRender(po){
  const w=po.w;if(!w||w.closed||po.kind!=='read')return;const d=w.document,m=po.m;
  const host=d.getElementById('rpAiHost');if(!host||!m)return;
  const a=mxReadChatState(m);
  host.innerHTML=mxReadAiHTML(m,a);
  (window.__mxAiApplyTheme||(window.opener&&window.opener.__mxAiApplyTheme)||function(){})(host,'mxAiDark');
  mxReadAiWire(host,m,a,{rerender:()=>rpAiRender(po),skipChoice:true,toast:t=>rpToast(po,t),insert:(mi)=>{
    const msg=a.msgs[mi];if(!msg||msg.role!=='assistant'||msg.err)return;
    mxRpMorphToCompose(po,'reply',msg.content);
  }});
}

/* =============== Modul-Schnellanlagen aus der E-Mail (Nutzerwunsch) ===============
   Frist/Genehmigung/Schuld: über die Modul-Importe des Fall-Posteingangs im Zielfall
   (mxRunInCase → window.__inboxCrossCaseMutate). Listen-Sektionen (Handkasse/Vermögen/
   Lebensunterhalt/Gesundheit): GET+PATCH /api/cases/:id/stammdaten - gleiche Mechanik wie
   inboxApplyStammdaten (Neu-Eintrag), Feldmasken aus INBOX_SECTION_FIELDDEFS (eine Quelle). */
async function mxRunInCase(caseId,fn){
  const active=window.__activeServerCaseId||((typeof window.caseIdentityOf==='function'&&window.state)?window.caseIdentityOf(window.state):'');
  if(!caseId||String(caseId)===String(active)){
    await fn();
    try{if(typeof window.saveState==='function')window.saveState()}catch(_e){}
    return;
  }
  if(typeof window.__inboxCrossCaseMutate==='function'&&(typeof window.__inboxCrossCaseReady!=='function'||window.__inboxCrossCaseReady())){
    await window.__inboxCrossCaseMutate(caseId,async()=>{await fn()});
    return;
  }
  throw new Error('Fallübergreifendes Schreiben ist gerade nicht möglich – bitte den Ziel-Fall öffnen und erneut versuchen.');
}
async function mxCaseAddSectionEntry(caseId,section,entry){
  const at=(o,p)=>String(p).split('.').reduce((x,k)=>(x&&typeof x==='object')?x[k]:undefined,o);
  const setAt=(o,p,v)=>{const segs=String(p).split('.');let cur=o;for(let i=0;i<segs.length-1;i++){cur[segs[i]]=(cur[segs[i]]&&typeof cur[segs[i]]==='object')?cur[segs[i]]:{};cur=cur[segs[i]];}cur[segs[segs.length-1]]=v;};
  if((window.__appMode||'')!=='online'){
    /* Lokal-Modus: nur der geöffnete Fall - direkt in den Zustand schreiben. */
    if(!(window.state&&window.state.caseData))throw new Error('Kein Fall geöffnet.');
    const cur=at(window.state.caseData,section);
    const arr=Array.isArray(cur)?cur.slice():[];
    arr.push(entry);
    setAt(window.state.caseData,section,arr);
    try{if(typeof window.deriveCaseData==='function')window.deriveCaseData()}catch(_e){}
    try{if(typeof window.saveState==='function')window.saveState()}catch(_e){}
    return true;
  }
  const sd=await (await fetch('/api/cases/'+encodeURIComponent(caseId)+'/stammdaten',{credentials:'same-origin'})).json();
  const cur=at((sd&&sd.data)||{},section);
  const arr=Array.isArray(cur)?cur.slice():[];
  arr.push(entry);
  const res=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/stammdaten',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:[{path:section,value:arr}]})});
  if(!res.ok)throw new Error('Speichern im Zielfall fehlgeschlagen.');
  if(String(window.__activeServerCaseId||'')===String(caseId)&&window.state&&window.state.caseData){
    try{
      setAt(window.state.caseData,section,arr.slice());
      if(typeof window.deriveCaseData==='function')window.deriveCaseData();
      if(typeof window.saveState==='function')window.saveState();
      if(typeof window.renderCaseReview==='function')window.renderCaseReview();
    }catch(_e){}
  }
  return true;
}
/* Kalender-Verbindungen samt Kalendern/Aufgabenlisten (kind 'event'|'task') für die
   Konto/Liste-Auswahl in „Termin/Aufgabe aus E-Mail". Einmal je Sitzung geladen. */
async function mxCalConnsLoad(force){
  if(MX.__calConns&&!force)return MX.__calConns;
  if((window.__appMode||'')!=='online'){MX.__calConns=[];return MX.__calConns;}
  try{
    const r=await fetch('/api/calendar/connections',{credentials:'same-origin'});
    const d=r.ok?await r.json():{};
    MX.__calConns=Array.isArray(d.connections)?d.connections:[];
  }catch(_e){MX.__calConns=MX.__calConns||[];}
  return MX.__calConns;
}
/* Ziel-Auswahl „Konto und Liste": '' = Automatisch (bisheriges Verhalten), 'local' = nur lokal,
   sonst 'connId|remoteId'. kindWanted 'event'|'task'. */
function mxMFTargetOpts(kindWanted){
  const opts=[['','Automatisch (Standard)'],['local','Nur lokal (kein Abgleich)']];
  (MX.__calConns||[]).forEach(c=>{
    (c.calendars||[]).filter(k=>String(k.kind||'event')===kindWanted).forEach(k=>{
      opts.push([String(c.id)+'|'+String(k.remoteId||''),String(c.label||c.email||c.kind||'Konto')+' – '+String(k.name||(kindWanted==='task'?'Aufgaben':'Kalender'))]);
    });
  });
  return opts;
}
function mxMFTargetPayload(val){
  if(!val)return {};
  if(val==='local')return {connectionId:''};
  const i=val.indexOf('|');
  return {connectionId:val.slice(0,i),calendarRef:val.slice(i+1)};
}
/* Flache Vorschlagslisten aus den kuratierten Katalogen (__finComboData: gruppiert [[Gruppe,[Werte]]]). */
function mxMFComboVals(){
  const out=[];const seen=new Set();
  for(const key of arguments){
    const groups=(window.__finComboData||{})[key]||[];
    for(const g of groups)for(const v of (g&&g[1])||[]){if(!seen.has(v)){seen.add(v);out.push(v);}}
  }
  return out;
}
const MX_MF_FREQ=((window.__suggestionDefaultsV1&&window.__suggestionDefaultsV1.freq)||[]).slice();
const MX_MF_PRIO=[['normal','Normal'],['high','Hoch'],['low','Niedrig']];
function mxModuleFormDef(kind,m){
  const from=addrLabel(m.from)||'';
  const note='Aus E-Mail von '+addrFull(m.from)+' vom '+fmtWhen(m.date,true)+' – Betreff: '+(m.subject||'');
  const z=v=>String(v).padStart(2,'0');
  const iso=d=>d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate());
  const morgen=iso(new Date(Date.now()+86400000));
  const due14=iso(new Date(Date.now()+14*86400000));
  /* Feld-Format: [key, Label, Vorbelegung, Typ, Extra] – Typ ''|date|time|num|area|select(Extra=Optionen)|
     datalist(Extra=Wertliste). Kataloge kommen aus __finComboData (eine Quelle mit den Modulen). */
  const D={
    aufgabe:{title:'Aufgabe aus E-Mail',cta:'Aufgabe anlegen',done:'Aufgabe angelegt.',allowNoCase:true,
      fields:[
        ['title','Titel',m.subject||'E-Mail bearbeiten'],
        ['dueDate','Fällig am',morgen,'date'],
        ['startDate','Bearbeitungsstart (optional)','','date'],
        ['priority','Priorität','normal','select',MX_MF_PRIO],
        ['target','Aufgabenliste','','select',mxMFTargetOpts('task')],
        ['description','Beschreibung',note,'area']
      ],
      apply:async(caseId,get,ctx)=>{
        const title=get('title');if(!title)throw new Error('Bitte einen Titel angeben.');
        const body=Object.assign({title:title,description:get('description'),dueAt:get('dueDate')?get('dueDate')+'T09:00:00':'',startAt:get('startDate')?get('startDate')+'T09:00:00':'',priority:get('priority')||'normal',caseId:caseId||'',caseLabel:ctx.caseLabel||''},mxMFTargetPayload(get('target')));
        const out=await jpost('/api/todos',body),todo=(out&&out.todo)||out||{};
        const sourceId=String(todo.id||`mail-${m.uid||m.id||m.date||title}-task-${body.dueAt||''}`);
        if(caseId&&typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({
          sourceModule:'task',sourceId:sourceId,action:'created',
          payload:{caseId:caseId,caseLabel:body.caseLabel,date:get('dueDate'),title:body.title,description:body.description,dueDate:body.dueAt}
        });
      }},
    termin:{title:'Termin aus E-Mail',cta:'Termin anlegen',done:'Termin angelegt.',allowNoCase:true,
      fields:[
        ['title','Titel',m.subject||'Termin aus E-Mail'],
        ['date','Datum',morgen,'date'],
        ['from','Von','09:00','time'],
        ['to','Bis','10:00','time'],
        ['allDay','Ganztägig','','select',[['','Nein'],['1','Ja']]],
        ['location','Ort',''],
        ['target','Kalender','','select',mxMFTargetOpts('event')],
        ['reminder','Erinnerung (optional)',morgen+'T09:00','datetime'],
        ['description','Beschreibung',note,'area']
      ],
      apply:async(caseId,get,ctx)=>{
        const title=get('title');const date=get('date');
        if(!title)throw new Error('Bitte einen Titel angeben.');
        if(!date)throw new Error('Bitte ein Datum wählen.');
        const allDay=!!get('allDay');
        const von=get('from')||'09:00';let bis=get('to')||von;if(bis<von)bis=von;
        const startAt=allDay?(date+'T00:00:00'):(date+'T'+von+':00');
        const endAt=allDay?(date+'T23:59:00'):(date+'T'+bis+':00');
        const rem=get('reminder');
        const body=Object.assign({title:title,description:get('description'),location:get('location'),startAt:startAt,endAt:endAt,allDay:allDay,caseId:caseId||'',caseLabel:ctx.caseLabel||'',reminderAt:rem?rem+':00':''},mxMFTargetPayload(get('target')));
        const out=await jpost('/api/calendar/events',body),event=(out&&out.event)||out||{};
        const sourceId=String(event.id||`mail-${m.uid||m.id||m.date||title}-calendar-${startAt}`);
        if(caseId&&typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({
          sourceModule:'calendar',sourceId:sourceId,action:'created',
          payload:{caseId:caseId,caseLabel:body.caseLabel,date:date,title:body.title,description:body.description,location:body.location,startAt:body.startAt,endAt:body.endAt}
        });
      }},
    frist:{title:'Frist aus E-Mail',cta:'Frist anlegen',done:'Frist angelegt – Kalender/Aufgabe entstehen je Eintrag-Einstellung mit.',
      fields:[
        ['title','Titel der Frist',m.subject||''],
        ['category','Kategorie','sonstige','select',(window.__inboxFristCats||[['sonstige','Sonstige Frist']])],
        ['formName','Formular / Verfahren',''],
        ['institution','Institution / Gegenüber',from,'combo','sd_institution'],
        ['baseDate','Auslöse-/Bescheiddatum','','date'],
        ['dueDate','Fällig am',due14,'date'],
        ['interval','Wiederholung','','select',(window.__frIntervals||[['','einmalig']])],
        ['routing','Eintragen in','both','select',(window.__frRouting||[['both','Kalender + Aufgabe']])],
        ['remindDays','Erinnerung vor Fristablauf (Tage)','','num'],
        ['note','Notiz',note,'area']
      ],
      apply:async(caseId,get)=>{
        const p={title:get('title'),category:get('category')||'sonstige',formName:get('formName'),institution:get('institution'),baseDate:get('baseDate'),dueDate:get('dueDate'),interval:get('interval'),routing:get('routing')||'both',remindDays:get('remindDays'),note:get('note')};
        if(!p.title&&!p.dueDate)throw new Error('Bitte mindestens Titel oder Fälligkeitsdatum angeben.');
        if(typeof window.__frAddFromInbox!=='function')throw new Error('Fristen-Modul nicht verfügbar.');
        await mxRunInCase(caseId,()=>{window.__frAddFromInbox(p)});
      }},
    genehmigung:{title:'Genehmigung aus E-Mail',cta:'Genehmigungsvorgang anlegen',done:'Genehmigungsvorgang als Entwurf angelegt.',
      fields:[
        ['art','Art des Geschäfts','','combo','apCats'],
        ['vorgang','Vorgang / Gegenstand',m.subject||''],
        ['status','Status','beabsichtigt','select',(window.__apStates||[['beabsichtigt','beabsichtigt / Entwurf'],['beantragt','beantragt'],['genehmigt','genehmigt']])],
        ['reason','Begründung / Anlass',note,'area']
      ],
      apply:async(caseId,get)=>{
        const p={art:get('art'),vorgang:get('vorgang'),reason:get('reason'),status:get('status')};
        if(!p.art&&!p.vorgang)throw new Error('Bitte Art oder Vorgang angeben.');
        if(typeof window.__apImportFromInbox!=='function')throw new Error('Genehmigungen-Modul nicht verfügbar.');
        await mxRunInCase(caseId,()=>{if(!window.__apImportFromInbox(p))throw new Error('Genehmigungsvorgang konnte nicht angelegt werden.')});
      }},
    schuld:{title:'Schuldenregulierung aus E-Mail',cta:'Schuld anlegen',done:'Schuld in der Schuldenregulierung angelegt.',
      fields:[
        ['glaeubiger','Gläubiger / Inkasso',from],
        ['kategorie','Schuldenart / Kategorie','','combo','vaDebtCats'],
        ['aktenzeichen','Aktenzeichen',''],
        ['forderungsbeginn','Forderungsbeginn','','date'],
        ['hauptforderung','Hauptforderung (€)','','num'],
        ['ratenhoehe','Ratenhöhe (€)','','num'],
        ['ratenintervall','Ratenintervall','monatlich','select',(window.__srIntervals||[['monatlich','monatlich']])],
        ['status','Status','offen','select',(window.__srStatus||[['offen','Offen']])],
        ['verwendungszweck','Verwendungszweck',''],
        ['notizen','Notizen',note,'area']
      ],
      apply:async(caseId,get)=>{
        const p={glaeubiger:get('glaeubiger'),kategorie:get('kategorie'),aktenzeichen:get('aktenzeichen'),forderungsbeginn:get('forderungsbeginn'),hauptforderung:get('hauptforderung'),mahnkosten:'',bearbeitungskosten:'',prozesskosten:'',ratenhoehe:get('ratenhoehe'),ratenintervall:get('ratenintervall')||'monatlich',status:get('status')||'offen',verwendungszweck:get('verwendungszweck'),notizen:get('notizen'),bankverbindung:{iban:'',bic:'',kontoinhaber:'',bank:''}};
        if(!p.glaeubiger&&!(Number(p.hauptforderung)>0))throw new Error('Bitte mindestens Gläubiger oder Hauptforderung angeben.');
        if(typeof window.__srImportDebt!=='function')throw new Error('Schuldenregulierungs-Modul nicht verfügbar.');
        await mxRunInCase(caseId,()=>{window.__srImportDebt(p)});
      }},
    handkasse:{title:'Handkasse aus E-Mail',cta:'Buchung anlegen',done:'Handkassen-Buchung angelegt.',
      sections:[['handkasse','Kassenbuch-Buchung']],
      pre:{date:iso(new Date()),purpose:m.subject||'',recipient:from},
      dl:function(section){return {category:mxMFComboVals('luExpenseCats','luIncomeCats')}}},
    vermoegen:{title:'Vermögen aus E-Mail',cta:'Eintrag anlegen',done:'Vermögens-Eintrag angelegt.',
      sections:[['assets.begin','Anfangsvermögen'],['assets.end','Abschlussvermögen'],['assets.debtsBegin','Schulden (Anfang)'],['assets.debtsEnd','Schulden (Ende)']],
      pre:{details:m.subject||'',institution:from},
      dl:function(section){return {category:mxMFComboVals(/debts/.test(section)?'vaDebtCats':'vaAssetCats')}}},
    lebensunterhalt:{title:'Lebensunterhalt aus E-Mail',cta:'Eintrag anlegen',done:'Lebensunterhalts-Eintrag angelegt.',
      sections:[['livelihood.income','Einnahme'],['livelihood.expenses','Ausgabe']],
      pre:{description:m.subject||'',provider:from,creditor:from},
      dl:function(section){
        const base={frequency:MX_MF_FREQ.slice()};
        if(section==='livelihood.expenses'){base.category=mxMFComboVals('luExpenseCats');base.status=mxMFComboVals('luStatus');}
        else base.category=mxMFComboVals('luIncomeCats');
        return base;
      }},
    gesundheit:{title:'Gesundheit aus E-Mail',cta:'Eintrag anlegen',done:'Gesundheits-Eintrag angelegt.',
      sections:[['healthInfo.diagnoses','Diagnose'],['healthInfo.medications','Medikament'],['healthInfo.doctors','Arzt / Behandler'],['healthInfo.emergency','Notfallkontakt'],['healthInfo.appointments','Arzttermin'],['healthInfo.hospital','Krankenhausaufenthalt / Pflegeleistung'],['healthInfo.procedures','Operation / Eingriff / Behandlung']],
      pre:{name:from,text:m.subject||'',reason:m.subject||''}}
  };
  const _def=D[kind]||null;if(_def)_def.__kind=kind;
  return _def;
}
const MX_MF_IN='width:100%;box-sizing:border-box;border:1px solid #cdd9e3;border-radius:7px;padding:5px 8px;font-size:12.5px;margin:0;background:#fff;color:#22323e';
/* Beschreibungs-Textarea: waechst dynamisch mit dem Text (Standard klein), bleibt aber per Maus
   verstellbar - eine manuell gezogene Hoehe merkt sich das Feld als Untergrenze. */
function mxMFAutoGrow(el){
  if(!el)return;
  const min=el.__mfMin||36,manual=el.__mfManual||0;
  el.style.height='auto';
  el.style.height=Math.max(el.scrollHeight,manual,min)+'px';
}
function mxMFWireTextareas(container){
  if(!container||!container.querySelectorAll)return;
  container.querySelectorAll('.mx-mf-ta').forEach(function(el){
    if(el.__mfWired)return;el.__mfWired=true;el.__mfMin=36;
    el.addEventListener('input',function(){mxMFAutoGrow(el)});
    el.addEventListener('mousedown',function(){el.__mfH0=el.offsetHeight});
    el.addEventListener('mouseup',function(){if(el.__mfH0!=null&&el.offsetHeight!==el.__mfH0)el.__mfManual=el.offsetHeight;});
    mxMFAutoGrow(el);
  });
}
/* ---- Bestehende Einträge in den „… aus E-Mail"-Formularen bearbeiten (Nutzerwunsch) ----
   Ein Eintrag-Wähler über den Feldern lädt vorhandene Einträge des gewählten Falls/Bereichs, füllt bei
   Auswahl die Felder und schaltet den Button auf „Änderung speichern". Quelle je Modul: caseData-Arrays
   (Frist/Schuld/Genehmigung/Bereiche, id- bzw. index-basiert) oder Server (Aufgaben/Termine, PUT auf :id). */
function mxMFAt(o,p){return String(p).split('.').reduce((x,k)=>(x&&typeof x==='object')?x[k]:undefined,o);}
function mxMFDE(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?(m[3]+'.'+m[2]+'.'+m[1]):String(iso||'');}
async function mxMFCaseArray(caseId,path){
  let src;
  if((window.__appMode||'')!=='online'){src=(window.state&&window.state.caseData)||{};}
  else{try{const r=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/stammdaten',{credentials:'same-origin'});const sd=r.ok?await r.json():{};src=(sd&&sd.data)||{};}catch(_e){src={};}}
  const arr=mxMFAt(src,path);return Array.isArray(arr)?arr:[];
}
async function mxMFServerList(url){
  try{const r=await fetch(url,{credentials:'same-origin'});const d=r.ok?await r.json():null;
    if(Array.isArray(d))return d;
    if(d&&Array.isArray(d.items))return d.items;
    if(d&&Array.isArray(d.todos))return d.todos;
    if(d&&Array.isArray(d.events))return d.events;
    return [];
  }catch(_e){return [];}
}
/* Bereichs-Eintrag (Handkasse/Vermögen/LU/Gesundheit) index-basiert aktualisieren – spiegelt
   mxCaseAddSectionEntry, nur mit Merge auf den vorhandenen Eintrag statt Push. */
async function mxCaseUpdateSectionEntry(caseId,section,index,patch){
  const setAt=(o,p,v)=>{const segs=String(p).split('.');let cur=o;for(let i=0;i<segs.length-1;i++){cur[segs[i]]=(cur[segs[i]]&&typeof cur[segs[i]]==='object')?cur[segs[i]]:{};cur=cur[segs[i]];}cur[segs[segs.length-1]]=v;};
  if((window.__appMode||'')!=='online'){
    if(!(window.state&&window.state.caseData))throw new Error('Kein Fall geöffnet.');
    const cur=mxMFAt(window.state.caseData,section);const arr=Array.isArray(cur)?cur.slice():[];
    if(index<0||index>=arr.length)throw new Error('Eintrag nicht gefunden.');
    arr[index]=Object.assign({},arr[index],patch);setAt(window.state.caseData,section,arr);
    try{if(typeof window.deriveCaseData==='function')window.deriveCaseData()}catch(_e){}
    try{if(typeof window.saveState==='function')window.saveState()}catch(_e){}
    return true;
  }
  const sd=await (await fetch('/api/cases/'+encodeURIComponent(caseId)+'/stammdaten',{credentials:'same-origin'})).json();
  const cur=mxMFAt((sd&&sd.data)||{},section);const arr=Array.isArray(cur)?cur.slice():[];
  if(index<0||index>=arr.length)throw new Error('Eintrag nicht gefunden.');
  arr[index]=Object.assign({},arr[index],patch);
  const res=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/stammdaten',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:[{path:section,value:arr}]})});
  if(!res.ok)throw new Error('Speichern im Zielfall fehlgeschlagen.');
  if(String(window.__activeServerCaseId||'')===String(caseId)&&window.state&&window.state.caseData){
    try{setAt(window.state.caseData,section,arr.slice());if(typeof window.deriveCaseData==='function')window.deriveCaseData();if(typeof window.saveState==='function')window.saveState();if(typeof window.renderCaseReview==='function')window.renderCaseReview();}catch(_e){}
  }
  return true;
}
function mxMFSectionLabel(section,e){
  const defs=(window.__inboxSectionFieldDefs&&window.__inboxSectionFieldDefs[section])||[];
  const parts=[];for(const fd of defs){const v=e&&e[fd[0]];if(v){parts.push(String(v));if(parts.length>=2)break;}}
  return parts.join(' · ')||'(Eintrag)';
}
function mxMFFill(container,values){
  if(!container||!values)return;
  Object.keys(values).forEach(k=>{const el2=container.querySelector('#mxMF_f_'+k);if(el2){el2.value=(values[k]==null?'':String(values[k]));if(el2.tagName==='TEXTAREA'){try{el2.__mfManual=0;mxMFAutoGrow(el2)}catch(_e){}}}});
}
/* Editier-Adapter je Modul: {kind:'server'|'case'|'section', url|path, filter?, label(e), toForm(e), update(caseId,ent,fget)}.
   fget(fieldKey) liest das jeweilige Formularfeld. */
function mxMFEditCfg(kind,section){
  switch(kind){
    case 'aufgabe': return {kind:'server',url:'/api/todos',
      label:e=>(e.title||'(ohne Titel)')+(e.dueAt?(' · '+mxMFDE(String(e.dueAt).slice(0,10))):''),
      toForm:e=>({title:e.title||'',dueDate:String(e.dueAt||'').slice(0,10),startDate:String(e.startAt||'').slice(0,10),priority:e.priority||'normal',target:'',description:e.description||''}),
      update:async(caseId,ent,g)=>{const t=g('title');if(!t)throw new Error('Bitte einen Titel angeben.');const body={title:t,description:g('description'),dueAt:g('dueDate')?g('dueDate')+'T09:00:00':'',startAt:g('startDate')?g('startDate')+'T09:00:00':'',priority:g('priority')||'normal',caseId:caseId||'',caseLabel:(ent.data&&ent.data.caseLabel)||''};await jpost('/api/todos/'+encodeURIComponent(ent.id),body,'PUT');if(typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({sourceModule:'task',sourceId:String(ent.id||''),action:'created',payload:{caseId:caseId,caseLabel:body.caseLabel,title:body.title,description:body.description,dueDate:body.dueAt}});}};
    case 'termin': return {kind:'server',url:'/api/calendar/events',
      label:e=>(e.title||'(ohne Titel)')+(e.startAt?(' · '+mxMFDE(String(e.startAt).slice(0,10))):''),
      toForm:e=>{const st=String(e.startAt||''),en=String(e.endAt||'');return {title:e.title||'',date:st.slice(0,10),from:(st.slice(11,16)||'09:00'),to:(en.slice(11,16)||'10:00'),allDay:e.allDay?'1':'',location:e.location||'',target:'',reminder:e.reminderAt?String(e.reminderAt).slice(0,16):'',description:e.description||''};},
      update:async(caseId,ent,g)=>{const t=g('title');const date=g('date');if(!t)throw new Error('Bitte einen Titel angeben.');if(!date)throw new Error('Bitte ein Datum wählen.');const allDay=!!g('allDay');const von=g('from')||'09:00';let bis=g('to')||von;if(bis<von)bis=von;const rem=g('reminder');const body={title:t,description:g('description'),location:g('location'),startAt:allDay?(date+'T00:00:00'):(date+'T'+von+':00'),endAt:allDay?(date+'T23:59:00'):(date+'T'+bis+':00'),allDay:allDay,caseId:caseId||'',caseLabel:(ent.data&&ent.data.caseLabel)||'',reminderAt:rem?rem+':00':''};await jpost('/api/calendar/events/'+encodeURIComponent(ent.id),body,'PUT');if(typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({sourceModule:'calendar',sourceId:String(ent.id||''),action:'created',payload:{caseId:caseId,caseLabel:body.caseLabel,title:body.title,description:body.description,location:body.location,startAt:body.startAt,endAt:body.endAt}});}};
    case 'frist': return {kind:'case',path:'fristen',filter:e=>e&&e.source!=='schuldenregulierung',
      label:e=>(e.title||'(ohne Titel)')+(e.dueDate?(' · fällig '+mxMFDE(e.dueDate)):''),
      toForm:e=>({title:e.title||'',category:e.category||'sonstige',formName:e.formName||'',institution:e.institution||'',baseDate:e.baseDate||'',dueDate:e.dueDate||'',interval:e.interval||'',routing:e.routing||'both',remindDays:(e.remindDays!=null?e.remindDays:''),note:e.note||''}),
      update:(caseId,ent,g)=>mxRunInCase(caseId,()=>{if(typeof window.__frUpdateFrist!=='function'||!window.__frUpdateFrist(ent.id,{title:g('title'),category:g('category')||'sonstige',formName:g('formName'),institution:g('institution'),baseDate:g('baseDate'),dueDate:g('dueDate'),interval:g('interval'),routing:g('routing')||'both',remindDays:g('remindDays'),note:g('note')}))throw new Error('Frist konnte nicht geändert werden.');})};
    case 'genehmigung': return {kind:'case',path:'approvals',
      label:e=>(e.category||e.matter||'(Vorgang)')+(e.status?(' · '+e.status):''),
      toForm:e=>({art:e.category||'',vorgang:e.matter||'',status:e.status||'beabsichtigt',reason:e.note||''}),
      update:(caseId,ent,g)=>mxRunInCase(caseId,()=>{if(typeof window.__apUpdateFromInbox!=='function'||!window.__apUpdateFromInbox(ent.id,{category:g('art'),matter:g('vorgang'),status:g('status'),note:g('reason')}))throw new Error('Genehmigung konnte nicht geändert werden.');})};
    case 'schuld': return {kind:'case',path:'schuldenregulierung',
      label:e=>(e.glaeubiger||'(ohne Gläubiger)')+(e.aktenzeichen?(' · '+e.aktenzeichen):''),
      toForm:e=>({glaeubiger:e.glaeubiger||'',kategorie:e.kategorie||'',aktenzeichen:e.aktenzeichen||'',forderungsbeginn:e.forderungsbeginn||'',hauptforderung:(e.hauptforderung!=null?e.hauptforderung:''),ratenhoehe:(e.ratenhoehe!=null?e.ratenhoehe:''),ratenintervall:e.ratenintervall||'monatlich',status:e.status||'offen',verwendungszweck:e.verwendungszweck||'',notizen:e.notizen||''}),
      update:(caseId,ent,g)=>mxRunInCase(caseId,()=>{if(typeof window.__srUpdateDebt!=='function'||!window.__srUpdateDebt(ent.id,{glaeubiger:g('glaeubiger'),kategorie:g('kategorie'),aktenzeichen:g('aktenzeichen'),forderungsbeginn:g('forderungsbeginn'),hauptforderung:g('hauptforderung'),ratenhoehe:g('ratenhoehe'),ratenintervall:g('ratenintervall')||'monatlich',status:g('status')||'offen',verwendungszweck:g('verwendungszweck'),notizen:g('notizen')}))throw new Error('Schuld konnte nicht geändert werden.');})};
    default: {
      const sec=section||'';
      return {kind:'section',path:sec,
        label:e=>mxMFSectionLabel(sec,e),
        toForm:e=>{const d={};((window.__inboxSectionFieldDefs&&window.__inboxSectionFieldDefs[sec])||[]).forEach(fd=>{d[fd[0]]=(e&&e[fd[0]]!=null)?e[fd[0]]:'';});return d;},
        update:async(caseId,ent,g)=>{const defs=(window.__inboxSectionFieldDefs&&window.__inboxSectionFieldDefs[sec])||[];if(!defs.length)throw new Error('Unbekannter Zielbereich.');const patch={};defs.forEach(fd=>{patch[fd[0]]=g(fd[0]);});await mxCaseUpdateSectionEntry(caseId,sec,ent.idx,patch);}};
    }
  }
}
/* Vorhandene Einträge für den gewählten Fall/Bereich – [{id?,idx?,label,data}] in Anzeige-Reihenfolge. */
async function mxMFListEntries(kind,caseId,section){
  const cfg=mxMFEditCfg(kind,section);if(!cfg)return [];
  if(cfg.kind==='server'){
    const k=(MX.cases||[]).find(x=>String(x.id)===String(caseId));const label=k?String(k.label||''):'';
    let arr=await mxMFServerList(cfg.url);
    arr=arr.filter(e=>e&&e.id!=null&&(typeof window.__caseRefMatches==='function'?window.__caseRefMatches(e,caseId,label,MX.cases||[]):String(e.caseId||'')===String(caseId||'')));
    return arr.map(e=>({id:e.id,label:cfg.label(e),data:e}));
  }
  if(!caseId)return [];
  const raw=await mxMFCaseArray(caseId,cfg.path||section);
  let items=raw.map((e,i)=>({e:e,i:i}));
  if(cfg.filter)items=items.filter(o=>cfg.filter(o.e));
  return items.map(o=>({id:(o.e&&o.e.id),idx:o.i,label:cfg.label(o.e),data:o.e}));
}
function mxModuleFormFieldsHTML(def,m,section){
  const lb=t=>'<label style="font-size:11px;color:#8a97a1;display:block;margin:0 0 2px">'+esc(t)+'</label>';
  let dls={};
  const dlHTML=[];
  const dlAttr=(key,vals)=>{
    if(!Array.isArray(vals)||!vals.length)return '';
    const id='mxMFdl_'+key;
    dlHTML.push('<datalist id="'+id+'">'+vals.map(v=>'<option value="'+eat(v)+'">').join('')+'</datalist>');
    return ' list="'+id+'"';
  };
  const inputHTML=(key,label,val,type,extra)=>{
    if(type==='select'&&Array.isArray(extra))
      return '<div>'+lb(label)+'<select id="mxMF_f_'+key+'" style="'+MX_MF_IN+'">'+extra.map(o=>'<option value="'+eat(o[0])+'"'+(String(o[0])===String(val)?' selected':'')+'>'+esc(o[1])+'</option>').join('')+'</select></div>';
    if(type==='area')
      return '<div>'+lb(label)+'<textarea id="mxMF_f_'+key+'" class="mx-mf-ta" rows="2" style="'+MX_MF_IN+';height:auto;min-height:38px;max-height:none;overflow:hidden;resize:vertical;font-family:inherit;line-height:1.4">'+esc(val||'')+'</textarea></div>';
    if(type==='combo')
      return '<div>'+lb(label)+'<input id="mxMF_f_'+key+'" type="text" data-combo="'+eat(extra||'')+'" autocomplete="off" value="'+eat(val||'')+'" style="'+MX_MF_IN+'"></div>';
    const dl=(type==='datalist')?dlAttr(key,extra):(dls[key]?dlAttr(key,dls[key]):'');
    const t=(type==='date')?'date':(type==='time')?'time':(type==='datetime')?'datetime-local':(type==='num')?'number':'text';
    return '<div>'+lb(label)+'<input id="mxMF_f_'+key+'" type="'+t+'"'+(t==='number'?' step="0.01"':'')+' value="'+eat(val||'')+'" autocomplete="off" style="'+MX_MF_IN+'"'+dl+'></div>';
  };
  let core='';
  if(def.fields){
    core=def.fields.map(f=>inputHTML(f[0],f[1],f[2],f[3]||'',f[4])).join('');
  }else{
    const defs=(window.__inboxSectionFieldDefs&&window.__inboxSectionFieldDefs[section])||[];
    const pre=def.pre||{};
    try{dls=(typeof def.dl==='function')?(def.dl(section)||{}):{}}catch(_e){dls={}}
    core=defs.map(fd=>{
      const key=fd[0],label=fd[1],type=fd[2]||'text',opts=fd[3];
      if(type==='select'&&Array.isArray(opts))return inputHTML(key,label,pre[key]||'','select',opts);
      const combo=(typeof inboxSectionFieldComboKey==='function')?inboxSectionFieldComboKey(section,key,[]):'';
      if(combo)return inputHTML(key,label,pre[key]||'','combo',combo);
      return inputHTML(key,label,pre[key]||'',type==='date'?'date':(type==='num'?'num':(type==='combo'?'combo':'')),opts);
    }).join('');
  }
  return core+dlHTML.join('');
}function mxModuleFormHTML(def,m){
  const lb=t=>'<label style="font-size:11px;color:#8a97a1;display:block;margin:0 0 2px">'+esc(t)+'</label>';
  const cases=(MX.cases||[]).slice().sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
  const filed=(typeof mxFiledCase==='function')?mxFiledCase(m):null;
  const match=filed?null:mxMatchCase(m.from&&m.from.address);
  const pre=(filed&&filed.caseId)||(match&&match.caseId)||window.__activeServerCaseId||'';
  const noCase=def.allowNoCase?'<option value=""'+(pre?'':' selected')+'>(kein Fallbezug)</option>':'';
  const caseSel='<div>'+lb('Fall')+'<select id="mxMF_case" style="'+MX_MF_IN+'">'+noCase+cases.map(k=>'<option value="'+eat(k.id)+'"'+(String(k.id)===String(pre)?' selected':'')+'>'+esc(mxCaseDisplay(k))+'</option>').join('')+'</select></div>';
  const secSel=(def.sections&&def.sections.length>1)?'<div>'+lb('Zielbereich')+'<select id="mxMF_section" style="'+MX_MF_IN+'">'+def.sections.map(sx=>'<option value="'+eat(sx[0])+'">'+esc(sx[1])+'</option>').join('')+'</select></div>':'';
  const entrySel='<div>'+lb('Eintrag')+'<select id="mxMF_entry" style="'+MX_MF_IN+'"><option value="">➕ Neuer Eintrag</option></select></div>';
  const fields='<div id="mxMFFields" style="display:flex;flex-direction:column;gap:7px">'+mxModuleFormFieldsHTML(def,m,def.sections?def.sections[0][0]:'')+'</div>';
  return '<div class="grp">'+esc(def.title)+'</div>'
    +'<div class="mx-mf-scroll">'+caseSel+secSel+entrySel+fields+'</div>'
    +'<div class="mx-mf-foot"><button type="button" class="mx-btn po-btn pri" id="mxMFGo">'+esc(def.cta)+'</button></div>';
}async function mxModuleFormApply(def,m,get,container){
  const caseId=get('mxMF_case');
  const edit=container&&container.__mfEdit;
  if(edit){
    const section=def.sections?((def.sections.length===1)?def.sections[0][0]:get('mxMF_section')):'';
    const cfg=mxMFEditCfg(def.__kind,section);
    if(!cfg||typeof cfg.update!=='function')throw new Error('Bearbeiten wird für dieses Formular nicht unterstützt.');
    await cfg.update(caseId,edit,id=>get('mxMF_f_'+id));
    return true;
  }
  if(!caseId&&!def.allowNoCase)throw new Error('Bitte einen Fall wählen.');
  const k=(MX.cases||[]).find(x=>String(x.id)===String(caseId));
  const ctx={caseLabel:(k&&k.label)||''};
  if(def.apply){await def.apply(caseId,id=>get('mxMF_f_'+id),ctx);return true}
  const section=(def.sections.length===1)?def.sections[0][0]:get('mxMF_section');
  const defs=(window.__inboxSectionFieldDefs&&window.__inboxSectionFieldDefs[section])||[];
  if(!defs.length)throw new Error('Unbekannter Zielbereich.');
  if(!caseId)throw new Error('Bitte einen Fall wählen.');
  const entry={};let any=false;
  for(const fd of defs){const v=get('mxMF_f_'+fd[0]);entry[fd[0]]=v;if(v)any=true}
  if(!any)throw new Error('Bitte mindestens ein Feld ausfüllen.');
  await mxCaseAddSectionEntry(caseId,section,entry);
  return true;
}function mxModuleFormWire(container,def,m,closeFn,toastFn){
  const get=id=>{const el2=container.querySelector('#'+id);return el2?String(el2.value||'').trim():''};
  const q=id=>container.querySelector('#'+id);
  const sectionVal=()=>{const sx=q('mxMF_section');return sx?sx.value:(def.sections?def.sections[0][0]:'');};
  function renderFields(){const fd=q('mxMFFields');if(fd){fd.innerHTML=mxModuleFormFieldsHTML(def,m,sectionVal());mxMFWireTextareas(container);}}
  function setBtn(){const go=q('mxMFGo');if(go)go.textContent=container.__mfEdit?'Änderung speichern':def.cta;}
  async function reloadEntries(){
    container.__mfEdit=null;
    const sel=q('mxMF_entry');if(!sel){setBtn();return;}
    sel.innerHTML='<option value="">➕ Neuer Eintrag</option>';
    let entries=[];try{entries=await mxMFListEntries(def.__kind,get('mxMF_case'),sectionVal());}catch(_e){entries=[];}
    sel.__entries=entries;
    if(entries.length)sel.innerHTML+=entries.map((e,i)=>'<option value="'+i+'">'+esc(e.label)+'</option>').join('');
    setBtn();
  }
  const secEl=q('mxMF_section');
  if(secEl)secEl.addEventListener('change',()=>{renderFields();reloadEntries();});
  const caseEl=q('mxMF_case');
  if(caseEl)caseEl.addEventListener('change',()=>{renderFields();reloadEntries();});
  const entryEl=q('mxMF_entry');
  if(entryEl)entryEl.addEventListener('change',()=>{
    const entries=entryEl.__entries||[];const i=Number(entryEl.value);
    renderFields();
    if(entryEl.value===''||!entries[i]){container.__mfEdit=null;setBtn();return;}
    const ent=entries[i];container.__mfEdit=ent;
    try{const cfg=mxMFEditCfg(def.__kind,sectionVal());mxMFFill(container,cfg.toForm(ent.data,ent));}catch(_e){}
    setBtn();
  });
  mxMFWireTextareas(container);
  reloadEntries();
  const go=q('mxMFGo');
  if(go)go.addEventListener('click',async()=>{
    const editing=!!container.__mfEdit;
    go.disabled=true;
    try{await mxModuleFormApply(def,m,get,container);closeFn();toastFn(editing?'Änderung gespeichert.':(def.done||'Eintrag angelegt.'))}
    catch(e){toastFn((editing?'Ändern':'Anlegen')+' fehlgeschlagen: '+((e&&e.message)||e));go.disabled=false}
  });
}
async function rpModuleForm(po,kind,anchor){
  const m=po.m;
  try{await loadCases()}catch(_e){}
  if(kind==='aufgabe'||kind==='termin'){try{await mxCalConnsLoad()}catch(_e){}}
  Promise.resolve().then(()=>{
    if(!po.w||po.w.closed)return;
    if(!(MX.cases||[]).length){rpToast(po,'Keine Fälle verfügbar – bitte zuerst einen Fall anlegen/laden.');return}
    const def=mxModuleFormDef(kind,m);if(!def)return;
    const el2=rpPick(po,anchor,mxModuleFormHTML(def,m),330);
    el2.classList.add('mx-mfpop');
    mxModuleFormWire(el2,def,m,()=>rpClosePick(po),t=>rpToast(po,t));
  });
}


/* Verfassen mit vorbelegtem Empfaenger (Adressbuch "E-Mail öffnen (Intern)") - oeffnet bei Bedarf
   erst das Postfach. Ohne eingerichtetes Konto bleibt der Konten-Dialog stehen. */
window.__mxComposeTo=async function(t){
  /* Demo-Modus 30.08.: Online ist die Grundlage der Vorführung - die Attrappe kann alles davon. */
  if(!MX.demo&&!window.__adMailDaten&&(window.__appMode||'')!=='online'){toast('Das E-Mail-Postfach ist nur im Online-Modus (mit Server) verfügbar.');return}
  if(!document.querySelector('.mx-app'))await window.openMailApp();
  if(!MX.accounts.length)return;
  await openCompose({mode:'new',to:(t&&t.email)?t:null});
};
/* Dokumente-Modul (D8): Verfassen-Editor mit vorbereiteten Anhaengen oeffnen. Additiv -
   nutzt den normalen Compose-Weg und haengt die Dateien an das frische Compose-Objekt. */
window.__mxComposePopoutMitAnhang=async function(t,anhaenge,wOpt){
  /* Pop-out-Variante (D28c2): nutzt ein bereits geoeffnetes Fenster (Popup-Blocker!) */
  const w=wOpt||window.open('','','width=900,height=800');
  if(!w){toast('Das Pop-up-Fenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.');return false;}
  let c=null;
  try{c=await openCompose({mode:'new',to:(t&&t.email)?t:null,__forPopout:true});}catch(_e){}
  if(!c){try{w.close();}catch(_e){}return false;}
  c.attachments=c.attachments||[];
  (anhaenge||[]).forEach(function(a){
    if(a&&a.filename&&a.dataBase64)c.attachments.push({filename:a.filename,mimeType:a.mimeType||'application/octet-stream',dataBase64:a.dataBase64});
  });
  const po=await mxPopoutInto(w,c);
  return !!po;
};
window.__mxComposeMitAnhang=async function(t,anhaenge){
  await window.__mxComposeTo(t||{});
  if(!MX.compose)return false;
  (anhaenge||[]).forEach(function(a){
    if(a&&a.filename&&a.dataBase64)MX.compose.attachments.push({filename:a.filename,mimeType:a.mimeType||'application/octet-stream',dataBase64:a.dataBase64});
  });
  if(t&&t.subject&&!MX.compose.subject)MX.compose.subject=t.subject;
  try{renderCompose()}catch(_e){}
  return true;
};
/* Dokumente-Modul (D10): Anhaenge der geoeffneten Mail in den Dokumentenspeicher - nutzt
   den Forward-Anhanglader (gleicher Weg wie Weiterleiten) und den Ablage-Dialog des Moduls. */
window.__mxDokAblage=async function(){
  var m=window.__mxDokAblageMail;
  if(!m){toast('Keine E-Mail gewählt.');return;}
  var c={attachments:[]};
  try{await pullForwardAttachments(m,c);}catch(e){toast('Anhänge konnten nicht geladen werden: '+((e&&e.message)||e));return;}
  if(!c.attachments.length){toast('Diese E-Mail hat keine ladbaren Anhänge.');return;}
  if(typeof window.__dokAblageDialog==='function')window.__dokAblageDialog(c.attachments);
  else toast('Das Dokumente-Modul ist nicht geladen.');
};
/* Mail-Links mit Einstellung "Internes Mail-Modul": vorhandenen Verfassen-Editor im eigenen
   Browserfenster nutzen, statt ein Modal/Pop-up im Hauptfenster zu oeffnen. */
window.__mxComposeToPopout=async function(t){
  /* Demo-Modus 30.08.: Online ist die Grundlage der Vorführung - die Attrappe kann alles davon. */
  if(!MX.demo&&!window.__adMailDaten&&(window.__appMode||'')!=='online'){toast('Das E-Mail-Postfach ist nur im Online-Modus (mit Server) verfügbar.');return}
  const w=window.open('','','width=900,height=800');
  if(!w){toast('Das Pop-up-Fenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.');return}
  try{w.document.write('<!doctype html><title>Neue Nachricht</title><body style="font:13px -apple-system,Segoe UI,Roboto,sans-serif;color:#66737f;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">Editor wird geladen …</body>');}catch(_e){}
  try{
    if(!MX.accounts.length){try{await loadAccounts()}catch(_e){}}
    if(!MX.accounts.length){
      try{w.close()}catch(_e){}
      toast('Bitte zuerst ein E-Mail-Konto einrichten – der Konten-Dialog öffnet sich.');
      try{await window.openMailApp()}catch(_e){}
      return;
    }
    const c=await openCompose({mode:'new',to:(t&&t.email)?t:null,__forPopout:true});
    await mxPopoutInto(w,c);
  }catch(e){
    try{w.close()}catch(_e){}
    toast('Verfassen-Fenster konnte nicht geöffnet werden: '+((e&&e.message)||e));
  }
};
/* Sidebar-Schnellknopf (Nutzerwunsch 2026-07-19): öffnet DIREKT den Verfassen-Editor im eigenen
   Browserfenster (Pop-out) - ohne das Postfach-Modal. Fenster MUSS synchron im Klick-Stack
   geöffnet werden (Pop-up-Blocker); Konten/Compose-Objekt werden danach asynchron geladen. */
window.__mxQuickCompose=async function(wOpt){
  /* wOpt (2026-07-26): Aufrufer, die das Fenster schon im Klick-Stack geoeffnet haben (Fallübersicht →
     Schnellaktion „E-Mail / Post"), reichen es hier herein - gleiche Konvention wie __mxComposePopoutMitAnhang. */
  if(!MX.demo&&!window.__adMailDaten&&(window.__appMode||'')!=='online'){try{if(wOpt&&!wOpt.closed)wOpt.close()}catch(_e){}toast('Das E-Mail-Postfach ist nur im Online-Modus (mit Server) verfügbar.');return}
  const w=wOpt||window.open('','','width=900,height=800');
  if(!w){toast('Das Pop-up-Fenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.');return}
  try{w.document.write('<!doctype html><title>Neue Nachricht</title><body style="font:13px -apple-system,Segoe UI,Roboto,sans-serif;color:#66737f;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">Editor wird geladen …</body>');}catch(_e){}
  try{
    if(!MX.accounts.length){try{await loadAccounts()}catch(_e){}}
    if(!MX.accounts.length){
      try{w.close()}catch(_e){}
      toast('Bitte zuerst ein E-Mail-Konto einrichten – der Konten-Dialog öffnet sich.');
      try{await window.openMailApp()}catch(_e){}
      return;
    }
    const c=await openCompose({mode:'new',__forPopout:true});
    await mxPopoutInto(w,c);
  }catch(e){
    try{w.close()}catch(_e){}
    toast('Verfassen-Fenster konnte nicht geöffnet werden: '+((e&&e.message)||e));
  }
};
/* Sidebar-Knopf "Synchronisation anstossen": Ordner/Zaehler aller Konten sofort abrufen; bei
   geoeffnetem Postfach zusaetzlich Liste + Entwuerfe aktualisieren. */
window.__mxQuickSync=async function(){
  /* Abrufen braucht den Server. Unterwegs ist das keine Fehlbedienung, sondern der Normalfall
     - deshalb der zutreffende Satz statt des Online-Modus-Hinweises. */
  if(window.__adMailDaten){toast('Unterwegs wird nicht abgerufen - die Datei zeigt den Stand vom Export.');return}
  if(!MX.demo&&(window.__appMode||'')!=='online'){toast('Das E-Mail-Postfach ist nur im Online-Modus (mit Server) verfügbar.');return}
  try{
    if(!MX.accounts.length)await loadAccounts();
    if(!MX.accounts.length){toast('Noch kein E-Mail-Konto eingerichtet.');window.openMailApp();return}
    await Promise.all(MX.accounts.map(a=>loadFolders(a.id,true)));
    if(MX.open){await loadDrafts();renderRail();loadList(true)}
    const n=mxCountsSum();
    toast('Postfächer synchronisiert – '+(n?n+' ungelesene E-Mail'+(n===1?'':'s')+'.':'keine ungelesenen E-Mails.'));
  }catch(e){toast(e.message)}
};

/* Falldokumentations-Eintrag nach erfolgreichem Versand (gleiche Datenform wie das
   Posteingang-Modul: year/actorGroup/actor/type/detail/freeDetail/contactType/note). */
async function writeDokuEntry(caseId,data,sourceId){
  try{
    if(typeof window.createAutoDokuEntry!=='function')throw new Error('Automatische Dokumentation ist nicht verfügbar. Bitte die Dokumentation prüfen.');
    const contactLink=window.__abMailDokuLink?.(caseId,data.to,data.contactLink)||null;
    const mailText=stripHtmlToText(data.html||data.body||data.text||'').replace(/\s+/g,' ').trim();
    // Auch bei unbestätigtem Abschluss keinen zweiten, unabhängigen Schreibweg starten.
    return await window.createAutoDokuEntry({
      sourceModule:'mail',sourceId:String(sourceId||('mail-'+Date.now().toString(36))),action:'sent',
      payload:{caseId:String(caseId||''),recipient:[data.to,data.cc&&('Cc: '+data.cc)].filter(Boolean).join(' · '),
        subject:data.subject||'(ohne Betreff)',description:mailText,contactLink,mailMessageId:data.mailMessageId||'',mailDispatchId:data.mailDispatchId||'',mailAccountId:data.mailAccountId||''}
    });
  }catch(error){
    toast('Falldokumentation nicht bestätigt: '+(error.message||String(error)));
    return null;
  }
}

/* =============================== Konten-Verwaltung =============================== */
const MAIL_PRESETS={
  gmx:{label:'GMX',imapHost:'imap.gmx.net',imapPort:993,smtpHost:'mail.gmx.net',smtpPort:587},
  webde:{label:'Web.de',imapHost:'imap.web.de',imapPort:993,smtpHost:'smtp.web.de',smtpPort:587},
  tonline:{label:'T-Online',imapHost:'secureimap.t-online.de',imapPort:993,smtpHost:'securesmtp.t-online.de',smtpPort:587},
  gmail:{label:'Gmail (App-Passwort)',imapHost:'imap.gmail.com',imapPort:993,smtpHost:'smtp.gmail.com',smtpPort:587},
  ionos:{label:'IONOS / 1&1',imapHost:'imap.ionos.de',imapPort:993,smtpHost:'smtp.ionos.de',smtpPort:587},
  other:{label:'Anderer Anbieter',imapHost:'',imapPort:993,smtpHost:'',smtpPort:587}
};
let AM={edit:null,conns:null,embedHost:null};
function amHost(){
  if(AM.embedHost&&AM.embedHost.isConnected)return AM.embedHost;
  AM.embedHost=null;return null;
}
/* Nach Konto-Aenderungen: Mail-App nur neu zeichnen, wenn sie wirklich offen ist - eingebettet
   (Mail-Einstellungen/Admin-Panel) wuerde renderShell() sonst den fremden Dialog ueberschreiben. */
function amAfterChange(){
  if(document.querySelector('.mx-app')){renderShell();if(MX.cur.scope==='unified')loadList(true)}
  renderAccountManager();
  try{if(window.__adminPanel&&window.__adminPanel.refreshSendAccountSelect)window.__adminPanel.refreshSendAccountSelect()}catch(_e){}
}
async function loadMsConnections(){
  if(AM.conns)return AM.conns;
  try{AM.conns=(((await api('/api/calendar/connections'))||{}).connections||[]).filter(c=>c.provider==='microsoft')}
  catch(_e){AM.conns=[]}
  return AM.conns;
}
function openAccountManager(){AM.edit=null;AM.embedHost=null;renderAccountManager()}
function amOverlay(inner){
  const embed=amHost();
  if(embed){embed.innerHTML='<div class="mx-card mx-card-embed">'+inner+'</div>';return}
  let ov=el('mxAccOverlay');
  if(!ov){ov=document.createElement('div');ov.className='mx-overlay';ov.id='mxAccOverlay';el('modalBody').appendChild(ov)}
  ov.innerHTML='<div class="mx-card">'+inner+'</div>';
}
/* Einbettbare Konten-Verwaltung (Vereinheitlichung 2026-07-18): dieselbe Liste + derselbe Editor
   wie im Postfach-Zahnrad, gerendert in einen beliebigen Container (Mail-Einstellungen-Dialog und
   Admin-Panel-Tab). Rechte regelt der Server: privat sieht nur der Eigentuemer, bearbeiten darf
   Eigentuemer oder Admin - es gibt hier also nichts Admin-Spezifisches auszublenden. */
window.__mxAccountsPanel=async function(host){
  if(!host)return;
  AM.embedHost=host;AM.edit=null;
  host.innerHTML='<div class="mx-load">E-Mail-Konten werden geladen …</div>';
  try{await loadAccounts()}catch(e){host.innerHTML='<div class="mx-hint">'+esc(e.message||'Konten konnten nicht geladen werden.')+'</div>';return}
  await mxSysLaden();
  renderAccountManager();
};
/* Standard-Ausgangskonto DIREKT in der Kontenliste (Nutzerwunsch 27.08.2026): vorher stand
   die Wahl als eigenes Auswahlfeld weiter unten auf derselben Seite - man verwaltete die Konten
   oben und bestimmte das Standardkonto unten. Jetzt trägt die Kontenzeile selbst den Stern.
   Der Stern zeigt, welches Konto beim Verfassen VORAUSGEWÄHLT ist (Effektivwert), der Titel
   sagt WOHER das kommt. Geschrieben wird die persönliche Wahl - derselbe eine Speicher wie
   überall (mail_prefs.defaultAccountId, siehe Entscheidung „am Server, folgt der Person"). */
function mxStandardZwang(){
  try{const v=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('versand.standardkonto');
      return (v&&v.zwingend&&v.wert)?String(v.wert):'';}catch(_e){return ''}
}
/* Systemversand des Büros DIREKT in der Kontenzeile (Nutzerwunsch 28.08.2026): vorher ein
   Auswahlfeld weiter unten im Systemversand-Block. Nur büroweite Konten kommen infrage - bei
   privaten erscheint das Symbol GESPERRT samt Grund, statt einfach zu fehlen (so entschieden).
   Der Stand kommt aus /api/admin/smtp-config; wer das nicht lesen darf, sieht kein Symbol. */
let mxSysKonto=null;      // aktuelles Systemversand-Konto, null = noch nicht geladen
let mxSysDarf=false;      // darf diese Person es überhaupt ändern?
async function mxSysLaden(){
  try{
    const r=await fetch('/api/admin/smtp-config',{credentials:'same-origin'});
    if(!r.ok){mxSysDarf=false;mxSysKonto=null;return}
    const d=await r.json();
    mxSysKonto=String(d.sendAccountId||'');mxSysDarf=true;
  }catch(_e){mxSysDarf=false;mxSysKonto=null;}
}
function mxSystemversandKnopf(a){
  if(!mxSysDarf)return '';
  const ist=mxSysKonto&&String(a.id)===mxSysKonto;
  const privat=a.visibility!=='public';
  let titel;
  if(ist)titel='Systemversand des Büros: Passwort-Mails, Dokumentversand und Testmails laufen über dieses Konto. Nochmal klicken, um es aufzuheben.';
  else if(privat)titel='Nur büroweite Konten können den Systemversand tragen – ein privates Konto sieht nur, wer es angelegt hat. Sichtbarkeit oben auf „Büroweit" stellen.';
  else titel='Als Systemversand des Büros festlegen (Passwort-Mails, Dokumentversand, Testmails).';
  return '<button type="button" class="mx-ib mx-sys'+(ist?' an':'')+'"'
    +((privat&&!ist)?' disabled':'')+' title="'+eat(titel)+'"'
    +' onclick="window.__mxA.systemversand(\''+eat(a.id)+'\')">'+ic('buero',ist)+'</button>';
}
function mxStandardStern(a){
  const zwang=mxStandardZwang();
  const eigen=String((MX.prefs&&MX.prefs.defaultAccountId)||'');
  const effektiv=(function(){try{return String(window.__defaultSendAccount?window.__defaultSendAccount():'')}catch(_e){return ''}})();
  const istStandard=effektiv&&String(a.id)===effektiv;
  let titel;
  if(zwang)titel=istStandard?'Vom Büro festgelegt – nicht änderbar.':'Das Büro hat ein anderes Konto fest vorgegeben.';
  else if(istStandard&&eigen===String(a.id))titel='Ihr Standard-Ausgangskonto. Nochmal klicken, um wieder der Vorgabe zu folgen.';
  else if(istStandard)titel='Wird derzeit vorausgewählt (aus der Büro-Vorgabe). Klicken, um es fest für sich zu wählen.';
  else titel='Als Standard-Ausgangskonto festlegen.';
  return '<button type="button" class="mx-ib mx-std'+(istStandard?' an':'')+'"'
    +(zwang?' disabled':'')+' title="'+eat(titel)+'"'
    +' onclick="window.__mxA.standard(\''+eat(a.id)+'\')">'+ic('star',istStandard)+'</button>';
}
function renderAccountManager(){
  if(AM.edit){renderAccountEditor();return}
  const rows=MX.accounts.map(a=>'<div class="mx-accrow" draggable="true" data-id="'+eat(a.id)+'">'
    +'<span class="dot" style="background:'+accColor(a.id)+'"></span>'
    +'<div class="info"><b>'+esc(a.label||'(ohne Namen)')+'</b><span>'+esc(a.kind==='microsoft'?('Microsoft 365 · '+(a.graphLabel||'Verbindung'))
      :((a.email||a.imapUser||'')+' · '+(a.imapHost||'?')))+'</span></div>'
    +'<span class="mx-tag">'+(a.visibility==='public'?'büroweit':'privat')+'</span>'
    +mxStandardStern(a)
    +mxSystemversandKnopf(a)
    +'<button type="button" class="mx-ib" title="Bearbeiten" onclick="window.__mxA.edit(\''+eat(a.id)+'\')">'+ic('pen')+'</button>'
    +'<button type="button" class="mx-ib" title="Löschen" onclick="window.__mxA.del(\''+eat(a.id)+'\')">'+ic('trash')+'</button>'
  +'</div>').join('');
  const embedded=!!amHost();
  const mayOpenSettings=!embedded&&window.__adminPanel&&window.__adminPanel.openMailSettingsOnly&&window.__currentUser&&(window.__currentUser.isAdmin||window.__currentUser.canManageMailSettings);
  amOverlay('<div class="mx-card-head"><h3>E-Mail-Konten</h3>'
    +'<button type="button" class="mx-btn pri" onclick="window.__mxA.add()">'+ic('plus')+'Konto hinzufügen</button>'
    /* Nutzerentscheid 30.08.2026: Der Handweg zum Übungspostfach entfällt in den normalen
       Betriebsarten - seit dem Demo-Modus lädt es dort automatisch. Im Demo bleibt der Knopf
       als Zurücksetzer (lädt den Ausgangsbestand frisch). */
    +(embedded||!window.__demoModus?'':'<button type="button" class="mx-btn" title="Lädt das fiktive Demo-Postfach frisch – kein Server, kein echter Versand" onclick="window.__mxDemoActivate()">Demo-Postfach zurücksetzen</button>')
    +(embedded?'':'<button type="button" class="mx-ib" title="Schließen" onclick="window.__mxA.close()">'+ic('x')+'</button>')
    +'</div>'
    +'<div class="mx-card-body">'
    +(rows||'<div class="mx-empty">Noch kein Konto eingerichtet.<br>Lege mit „Konto hinzufügen" dein erstes Postfach an (GMX, Web.de, T-Online, Gmail, IONOS oder Microsoft 365).</div>')
    +(rows?'<div class="mx-hint" style="margin-top:6px">Reihenfolge per Drag &amp; Drop ändern. „Büroweit" = alle Nutzer sehen das Konto, „privat" = nur du.</div>':'')
    +(mayOpenSettings?'<div class="mx-hint" style="margin-top:10px;padding-top:9px;border-top:1px solid #eef2f6">Signatur &amp; büroweiter Systemversand: <button type="button" class="mx-btn" style="margin-left:6px" onclick="window.__mxA.openSendSettings()">Mail-Einstellungen öffnen</button></div>':'')
    +'</div>');
  const ov=amHost()||el('mxAccOverlay');
  let drag=null;
  if(!ov)return;
  ov.querySelectorAll('.mx-accrow').forEach(n=>{
    n.addEventListener('dragstart',()=>{drag=n.dataset.id});
    n.addEventListener('dragover',e=>{if(drag&&drag!==n.dataset.id){e.preventDefault();n.classList.add('dragover')}});
    n.addEventListener('dragleave',()=>n.classList.remove('dragover'));
    n.addEventListener('drop',e=>{e.preventDefault();n.classList.remove('dragover');if(drag&&drag!==n.dataset.id){A.reorderAccount(drag,n.dataset.id).then?0:0;renderAccountManager()}drag=null});
  });
}
async function renderAccountEditor(){
  const e=AM.edit;
  const conns=await loadMsConnections();
  const isMs=e.kind==='microsoft';
  const presetOpts=Object.keys(MAIL_PRESETS).map(k=>'<option value="'+k+'"'+(e.__preset===k?' selected':'')+'>'+esc(MAIL_PRESETS[k].label)+'</option>').join('');
  amOverlay('<div class="mx-card-head"><h3>'+(e.id?'Konto bearbeiten':'Neues E-Mail-Konto')+'</h3>'
    +'<button type="button" class="mx-ib" title="Zurück" onclick="window.__mxA.back()">'+ic('x')+'</button></div>'
    +'<div class="mx-card-body"><div class="mx-grid2">'
    +'<div class="wide"><span class="mx-seg"><button type="button" class="'+(isMs?'':'act')+'" onclick="window.__mxA.setKind(\'imap\')">IMAP/SMTP (GMX, Web.de, Gmail …)</button><button type="button" class="'+(isMs?'act':'')+'" onclick="window.__mxA.setKind(\'microsoft\')">Microsoft 365 / Outlook</button></span></div>'
    +'<div><label>Bezeichnung</label><input id="amLabel" value="'+eat(e.label||'')+'" placeholder="z. B. Büro GMX"></div>'
    +'<div><label>Absender-Anzeigename</label><input id="amFromName" value="'+eat(e.fromName||'')+'" placeholder="Betreuungsbüro Muster"></div>'
    +(isMs
      ?('<div class="wide"><label>Microsoft-Verbindung (aus Kalender &amp; Aufgaben)</label><select id="amGraph">'
        +'<option value="">Bitte wählen …</option>'
        +conns.map(c=>'<option value="'+eat(c.id)+'"'+(String(c.id)===String(e.graphConnectionId)?' selected':'')+'>'+esc(c.displayName||c.accountLabel||c.username||c.id)+'</option>').join('')
        +'</select></div>'
        +'<div class="wide mx-hint">Liest und sendet über Microsoft Graph mit der bestehenden OAuth-Verbindung. Wurde die Verbindung vor der Mail-Erweiterung autorisiert, bitte einmal neu „Verbinden" (Zugänge → Kalender &amp; Aufgaben), damit das Postfach-Recht (Mail.ReadWrite) enthalten ist.</div>'
        +'<div><label>E-Mail-Adresse (Anzeige)</label><input id="amEmail" value="'+eat(e.email||'')+'" placeholder="name@buero.de"></div>')
      :('<div class="wide"><label>Anbieter-Vorlage</label><select id="amPreset" onchange="window.__mxA.preset(this.value)">'+presetOpts+'</select></div>'
        +'<div><label>E-Mail-Adresse</label><input id="amEmail" value="'+eat(e.email||'')+'" placeholder="name@gmx.de"></div>'
        +'<div><label>Benutzername (meist = Adresse)</label><input id="amImapUser" value="'+eat(e.imapUser||'')+'" autocomplete="off"></div>'
        +'<div><label>Passwort'+(e.id&&e.hasImapPass?' <span style="color:#8a97a1">(leer = unverändert)</span>':'')+'</label><input id="amImapPass" type="password" value="" autocomplete="new-password"></div>'
        +'<div></div>'
        +'<div><label>IMAP-Server (Empfang)</label><input id="amImapHost" value="'+eat(e.imapHost||'')+'"></div>'
        +'<div><label>IMAP-Port</label><input id="amImapPort" type="number" value="'+eat(e.imapPort||993)+'"></div>'
        +'<div><label>SMTP-Server (Versand)</label><input id="amSmtpHost" value="'+eat(e.smtpHost||'')+'"></div>'
        +'<div><label>SMTP-Port</label><input id="amSmtpPort" type="number" value="'+eat(e.smtpPort||587)+'"></div>'
        +'<div class="wide mx-hint">Gmail benötigt ein <b>App-Passwort</b> (Google-Konto → Sicherheit → 2-Faktor → App-Passwörter). SMTP-Zugangsdaten = IMAP-Zugangsdaten; Port 587 mit STARTTLS ist Standard.</div>')
    )
    +'<div><label>Antwort-an (Reply-To, optional)</label><input id="amReplyTo" value="'+eat(e.replyTo||'')+'" placeholder="antworten@buero.de"></div>'
    +'<div><label>Mails aus der Vergangenheit nachladen</label><select id="amSyncWin">'+[[0,'Immer (alle)'],[7,'7 Tage'],[31,'31 Tage'],[180,'180 Tage'],[356,'356 Tage']].map(o=>'<option value="'+o[0]+'"'+(Number(e.syncWindowDays||0)===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select></div>'
    +'<div><label>Speicherdauer (Mails auf dem Server mitspeichern)</label><select id="amCacheRet">'+[[7,'7 Tage'],[31,'31 Tage'],[180,'180 Tage'],[356,'356 Tage'],[0,'Immer']].map(o=>'<option value="'+o[0]+'"'+(Number(e.cacheRetentionDays==null?31:e.cacheRetentionDays)===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select></div>'
    +'<div><label>Papierkorb automatisch leeren nach (Tagen, 0 = aus)</label><input id="amTrashDays" type="number" min="0" max="365" value="'+eat(e.trashRetentionDays||0)+'"></div>'
    +'<div><label>Spam automatisch leeren nach (Tagen, 0 = aus)</label><input id="amJunkDays" type="number" min="0" max="365" value="'+eat(e.junkRetentionDays||0)+'"></div>'
    +(isMs
      ?'<div class="wide"><button type="button" class="mx-btn" onclick="window.__mxA.autoreply()">Abwesenheitsnotiz verwalten</button><div id="amAutoReply" style="margin-top:8px"></div></div>'
      :'<div class="wide mx-hint">Abwesenheitsnotiz: Bei IMAP-Anbietern (GMX, Web.de, T-Online …) wird sie direkt in den Einstellungen des Anbieters hinterlegt – eine Fernsteuerung aus der App ist dort technisch nicht möglich. Bei Microsoft-365-Konten geht es hier direkt im Konto-Editor.</div>')
    /* Statt eines dritten Signaturtextes am Konto steht hier die WAHL (Nutzerentscheidung
       28.08.2026). Zwei Texte im ganzen Programm - Büro und persönlich -, und je Konto ist
       sichtbar, welcher darunter steht. Der Hinweis auf den Leerfall steht dabei, weil die
       Wahl wörtlich genommen wird: ohne hinterlegte persönliche Signatur bleibt es leer. */
    +'<div class="wide"><label>Signatur unter Mails aus diesem Konto</label>'
      +'<select id="amSignatureSource">'
      +'<option value="office"'+(e.signatureSource==='personal'?'':' selected')+'>Büro-Signatur</option>'
      +'<option value="personal"'+(e.signatureSource==='personal'?' selected':'')+'>Persönliche Signatur der sendenden Person</option>'
      +'</select>'
      +'<p class="mx-hint" style="margin:4px 0 0">Beide Texte pflegen Sie an einer Stelle: die Büro-Signatur unter „Einstellung des Büros", Ihre eigene unter „Persönliche E-Mail-Einstellungen". Wer „persönliche Signatur" wählt und selbst keine hinterlegt hat, sendet ohne Signatur.</p>'
    +'</div>'
    +'<div class="wide"><label>Sichtbarkeit</label><span class="mx-seg"><button type="button" class="'+(e.visibility==='public'?'':'act')+'" onclick="window.__mxA.setVis(\'private\')">Privat (nur ich)</button><button type="button" class="'+(e.visibility==='public'?'act':'')+'" onclick="window.__mxA.setVis(\'public\')">Büroweit</button></span></div>'
    +'</div></div>'
    +'<div class="mx-card-foot">'
    +'<button type="button" class="mx-btn" onclick="window.__mxA.test()" id="amTestBtn">Verbindung testen</button>'
    +'<span class="mx-hint" id="amTestResult"></span>'
    +'<span class="sp"></span>'
    +'<button type="button" class="mx-btn" onclick="window.__mxA.back()">Abbrechen</button>'
    +'<button type="button" class="mx-btn pri" onclick="window.__mxA.save()">Speichern</button>'
    +'</div>');
}
function amCollect(){
  const e=AM.edit;const v=id=>{const n=el(id);return n?n.value:undefined};
  e.label=v('amLabel')??e.label;e.fromName=v('amFromName')??e.fromName;e.email=v('amEmail')??e.email;
  e.replyTo=v('amReplyTo')??e.replyTo;
  {const ss=el('amSignatureSource');if(ss)e.signatureSource=(ss.value==='personal'?'personal':'office');}
  if(v('amTrashDays')!==undefined)e.trashRetentionDays=Number(v('amTrashDays'))||0;
  if(v('amJunkDays')!==undefined)e.junkRetentionDays=Number(v('amJunkDays'))||0;
  if(v('amSyncWin')!==undefined)e.syncWindowDays=Number(v('amSyncWin'))||0;
  if(v('amCacheRet')!==undefined)e.cacheRetentionDays=Number(v('amCacheRet'))||0;
  if(e.kind==='microsoft'){e.graphConnectionId=v('amGraph')??e.graphConnectionId}
  else{
    e.imapUser=v('amImapUser')??e.imapUser;e.imapHost=v('amImapHost')??e.imapHost;e.imapPort=Number(v('amImapPort'))||993;
    e.smtpHost=v('amSmtpHost')??e.smtpHost;e.smtpPort=Number(v('amSmtpPort'))||587;
    const p=v('amImapPass');if(p)e.__pass=p;
    if(!e.imapUser&&e.email)e.imapUser=e.email;
    if(!e.smtpUser)e.smtpUser=e.imapUser||e.email;
  }
  return e;
}
function amPayload(e){
  return {
    label:e.label,kind:e.kind,email:e.email,fromName:e.fromName,visibility:e.visibility,
    imapHost:e.imapHost,imapPort:e.imapPort,imapSecure:true,imapUser:e.imapUser,imapPass:e.__pass||'',
    smtpHost:e.smtpHost,smtpPort:e.smtpPort,smtpSecure:Number(e.smtpPort)===465,smtpUser:e.smtpUser||e.imapUser||e.email,smtpPass:e.__pass||'',
    graphConnectionId:e.graphConnectionId||'',
    /* signature bleibt leer im Rumpf: die Konto-Signatur als eigener Text ist entfallen
       (28.08.2026). Stattdessen die WAHL - ohne diese Zeile sammelt amCollect() sie zwar ein,
       aber der Rumpf trägt sie nicht zum Server (am Prüfstand aufgefallen: Feld gesetzt,
       Speichern meldete Erfolg, am Server stand weiter 'office'). */
    signature:'',signatureSource:(e.signatureSource==='personal'?'personal':'office'),
    replyTo:e.replyTo||'',
    trashRetentionDays:Number(e.trashRetentionDays)||0,junkRetentionDays:Number(e.junkRetentionDays)||0,
    syncWindowDays:Number(e.syncWindowDays)||0,cacheRetentionDays:(e.cacheRetentionDays==null?31:Number(e.cacheRetentionDays)||0)
  };
}
const AMX={
  add(){AM.edit={kind:'imap',visibility:'private',imapPort:993,smtpPort:587,__preset:'gmx',label:'',email:''};AMX.preset('gmx',true);renderAccountEditor()},
  edit(id){const a=accById(id);if(!a)return;AM.edit=Object.assign({__preset:'other'},a);renderAccountEditor()},
  back(){if(AM.edit){AM.edit=null;renderAccountManager()}else AMX.close()},
  close(){
    if(amHost()){AM.edit=null;renderAccountManager();return}
    const ov=el('mxAccOverlay');if(ov)ov.remove();
    if(!MX.accounts.length&&document.querySelector('.mx-app')){renderShell()}
  },
  async autoreply(){
    const e=AM.edit;if(!e||!e.id){toast('Bitte das Konto zuerst speichern, dann die Abwesenheitsnotiz verwalten.');return}
    const host=document.getElementById('amAutoReply');if(!host)return;
    host.innerHTML='<div class="mx-load">Abwesenheitsnotiz wird geladen …</div>';
    try{
      const d=await api('/api/mailbox/accounts/'+encodeURIComponent(e.id)+'/autoreply');
      const a=d.autoreply||{};
      const z=v=>String(v||'').slice(0,16);
      host.innerHTML='<div class="mx-grid2" style="border:1px solid #e4ebf1;border-radius:10px;padding:10px">'
        +'<div><label>Status</label><select id="arStatus"><option value="disabled"'+(a.status==='disabled'?' selected':'')+'>Aus</option><option value="alwaysEnabled"'+(a.status==='alwaysEnabled'?' selected':'')+'>An (dauerhaft)</option><option value="scheduled"'+(a.status==='scheduled'?' selected':'')+'>Geplant (Zeitraum)</option></select></div>'
        +'<div></div>'
        +'<div><label>Von</label><input id="arStart" type="datetime-local" value="'+eat(z(a.scheduledStartDateTime))+'"></div>'
        +'<div><label>Bis</label><input id="arEnd" type="datetime-local" value="'+eat(z(a.scheduledEndDateTime))+'"></div>'
        +'<div class="wide"><label>Text (intern, an Absender im selben Postfach-System)</label><textarea id="arInternal" rows="3" style="width:100%;resize:vertical;border:1px solid var(--line);border-radius:8px;padding:6px 9px;font-size:13px;font-family:inherit">'+esc(a.internalReplyMessage||'')+'</textarea></div>'
        +'<div class="wide"><label>Text (extern – leer = wie intern)</label><textarea id="arExternal" rows="3" style="width:100%;resize:vertical;border:1px solid var(--line);border-radius:8px;padding:6px 9px;font-size:13px;font-family:inherit">'+esc(a.externalReplyMessage||'')+'</textarea></div>'
        +'<div class="wide"><button type="button" class="mx-btn pri" onclick="window.__mxA.autoreplySave()">Abwesenheitsnotiz speichern</button></div>'
        +'</div>';
    }catch(err){
      host.innerHTML='<div class="mx-hint" style="color:var(--bad)">'+esc(err.message||'Laden fehlgeschlagen.')+'<br>Hinweis: Wurde die Microsoft-Verbindung vor der Mail-Erweiterung autorisiert, bitte unter „Kalender &amp; Aufgaben" einmal neu <b>Verbinden</b> (neues Recht „MailboxSettings").</div>';
    }
  },
  async autoreplySave(){
    const e=AM.edit;if(!e||!e.id)return;
    const host=document.getElementById('amAutoReply');if(!host)return;
    const v=id=>{const n=host.querySelector('#'+id);return n?n.value:''};
    try{
      await jpost('/api/mailbox/accounts/'+encodeURIComponent(e.id)+'/autoreply',{autoreply:{status:v('arStatus'),scheduledStartDateTime:v('arStart'),scheduledEndDateTime:v('arEnd'),internalReplyMessage:v('arInternal'),externalReplyMessage:v('arExternal')}},'PUT');
      toast('Abwesenheitsnotiz gespeichert.');
    }catch(err){toast(err.message)}
  },
  /* Setzt bzw. loest die persoenliche Wahl. Nochmal auf den gesetzten Stern = zurueck zur
     Vorgabe (leerer Wert), damit man nicht in seiner eigenen Wahl gefangen ist. */
  async standard(id){
    if(mxStandardZwang()){toast('Das Standard-Ausgangskonto ist vom Büro festgelegt.');return}
    const eigen=String((MX.prefs&&MX.prefs.defaultAccountId)||'');
    const ziel=(eigen===String(id))?'':String(id);
    try{
      await window.__mxNotify.speichern({defaultAccountId:ziel});
      renderAccountManager();
      toast(ziel?'Standard-Ausgangskonto gesetzt.':'Standard-Ausgangskonto folgt wieder der Vorgabe.');
    }catch(_e){toast('Standard-Ausgangskonto konnte nicht gespeichert werden.')}
  },
  /* Setzt bzw. loest den Systemversand. Nochmal auf das gesetzte Symbol = aufheben; dann
     faellt das Programm auf die Alt-Zugangsdaten zurueck, und der Systemversand-Block sagt
     das auch. Private Konten sind serverseitig ohnehin nicht waehlbar. */
  async systemversand(id){
    if(!mxSysDarf)return;
    const a=accById(id);
    const ist=mxSysKonto&&String(id)===mxSysKonto;
    if(!ist&&a&&a.visibility!=='public'){
      toast('Nur büroweite Konten können den Systemversand tragen.');return;
    }
    try{
      const cfg=await fetch('/api/admin/smtp-config',{credentials:'same-origin'}).then(r=>r.json());
      const r=await fetch('/api/admin/smtp-config',{method:'PUT',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(Object.assign({},cfg,{sendAccountId:ist?'':String(id)}))});
      if(!r.ok)throw new Error(((await r.json().catch(()=>({}))).error)||'Speichern fehlgeschlagen');
      await mxSysLaden();
      renderAccountManager();
      toast(ist?'Systemversand aufgehoben – das Programm nutzt wieder die hinterlegten Alt-Zugangsdaten.':'Systemversand des Büros gesetzt.');
    }catch(e){toast((e&&e.message)||'Systemversand konnte nicht gesetzt werden.')}
  },
  openSendSettings(){
    const ov=el('mxAccOverlay');if(ov)ov.remove();
    /* Online in den Mail-Bereich des Einstellungsmenüs - der abgeloeste Einzeldialog waere
       eine zweite Einstellungsebene neben dem Menue (Nutzerwunsch 27.08.). */
    if(!window.__adSnapshotId&&window.openEinstellungenApp){
      try{return window.openEinstellungenApp('mail')}catch(_e){}
    }
    try{window.__adminPanel.openMailSettingsOnly()}catch(_e){toast('Mail-Einstellungen konnten nicht geöffnet werden.')}
  },
  setKind(k){amCollect();AM.edit.kind=k;renderAccountEditor()},
  setVis(vv){amCollect();AM.edit.visibility=vv;renderAccountEditor()},
  preset(key,skipRender){
    const p=MAIL_PRESETS[key];if(!p)return;
    if(!skipRender)amCollect();
    const e=AM.edit;e.__preset=key;
    if(key!=='other'){e.imapHost=p.imapHost;e.imapPort=p.imapPort;e.smtpHost=p.smtpHost;e.smtpPort=p.smtpPort}
    if(!skipRender)renderAccountEditor();
  },
  async test(){
    const e=amCollect();const btn=el('amTestBtn'),out=el('amTestResult');
    btn.disabled=true;out.textContent='Teste Verbindung …';
    try{
      const d=await jpost('/api/mailbox/accounts/test',Object.assign({id:e.id||undefined},amPayload(e)));
      out.innerHTML='<span style="color:var(--ok)">✓ Verbunden – '+(d.messages||0)+' Nachrichten, '+(d.unseen||0)+' ungelesen.</span>';
    }catch(err){out.innerHTML='<span style="color:var(--bad)">✗ '+esc(err.message)+'</span>'}
    btn.disabled=false;
  },
  async save(){
    const e=amCollect();
    if(!e.label){toast('Bitte eine Bezeichnung angeben.');return}
    try{
      if(e.id)await jpost('/api/mailbox/accounts/'+encodeURIComponent(e.id),amPayload(e),'PUT');
      else await jpost('/api/mailbox/accounts',amPayload(e));
      toast('Konto gespeichert.');
      AM.edit=null;
      await loadAccounts();
      await Promise.all(MX.accounts.map(a=>MX.folders[a.id]?null:loadFolders(a.id,true)));
      amAfterChange();
    }catch(err){toast(err.message)}
  },
  async del(id){
    const a=accById(id);if(!a)return;
    if(!confirm('Konto „'+(a.label||a.email)+'" wirklich entfernen?\n(Es werden nur die Zugangsdaten aus der App entfernt – das Postfach selbst bleibt unberührt.)'))return;
    try{
      await api('/api/mailbox/accounts/'+encodeURIComponent(id),{method:'DELETE'});
      toast('Konto entfernt.');
      await loadAccounts();delete MX.folders[id];
      if(MX.cur.accountId===id)MX.cur={scope:'unified',accountId:null,folder:'INBOX'};
      amAfterChange();
    }catch(e){toast(e.message)}
  }
};
window.__mxA=AMX;

/* ===== E-Mail: mobile Ansichten mit den bestehenden Postfach- und Versandabläufen ===== */
const MXM={readRequest:0,listRequest:0,listError:'',listContext:'',pane:'list',readScroll:0,view:null,app:null,storage:null,search:false,select:false,guard:null,composeView:null,composeRef:null,busy:false};
function mxMobileActive(){return document.documentElement.classList.contains('mobile-online-active')&&!!window.__mobileUI}
function mxMobileNode(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
function mxMobileMark(view){view.root.classList.add('mobile-module-view','mx-mobile-view');view.root.dataset.mobileModule='mail';el('modal').dataset.mobileView='mail';el('modal').dataset.mobileViewProfile='bespoke';return view}
function mxMobileShell(){
  if(!mxMobileActive())return;
  const app=el('modalBody').querySelector('.mx-app');if(!app||!app.querySelector('.mx-list'))return;
  MXM.app=app;app.classList.add('mx-mobile-adapted');MXM.storage=mxMobileNode('div','mx-mobile-storage');MXM.storage.hidden=true;
  MXM.storage.append(...app.children);app.append(MXM.storage);MXM.view=null;MXM.pane='list';mxMobileShow('list');
}
function mxMobileShow(pane){
  if(!mxMobileActive()||!MXM.app?.isConnected||MXM.composeView?.root.isConnected)return;
  if(pane==='rail'){mxMobileFolders();return}
  if(MXM.pane==='read'&&MXM.view)MXM.readScroll=MXM.view.content.scrollTop;
  if(MXM.pane==='ai'){const host=el('mxReadAiHost');if(host)el('mxRead')?.append(host)}
  MXM.pane=pane;if(pane==='list'){MXM.readRequest++;MX.msgLoading=false}
  if(pane==='ai'){if(!MX.msg||MX.msg.__draftView)return;mxReadChatState(MX.msg).open=true;renderReadAi()}
  const source=MXM.app.querySelector(pane==='ai'?'#mxReadAiHost':pane==='read'?'#mxRead':'.mx-list');if(!source)return;
  if(MXM.view){const current=MXM.view.content.firstElementChild;if(current)MXM.storage.append(current);MXM.view.root.remove()}
  const ui=window.__mobileUI,read=pane==='read',ai=pane==='ai';
  const view=mxMobileMark(ui.createView({kind:read||ai?'detail':'list',title:ai?'KI zur E-Mail':read?'Nachricht':'E-Mail',subtitle:ai?MX.msg.subject||'(ohne Betreff)':listTitle().t,onBack:ai?()=>mxMobileShow('read'):read?()=>mxMobileShow('list'):undefined,body:source,actions:ai?[]:read?[{label:'Weitere Nachrichtenaktionen',icon:'more',iconOnly:true,onClick:mxMobileReadActions}]:[
    {label:'E-Mails durchsuchen',icon:'search',iconOnly:true,onClick:()=>{MXM.search=!MXM.search;mxMobileUpdate();if(MXM.search)el('mxSearch')?.focus()}},
    {label:'E-Mails filtern',icon:'filter',iconOnly:true,onClick:mxMobileFilters},
    {label:'Weitere E-Mail-Aktionen',icon:'more',iconOnly:true,onClick:mxMobileListActions}
  ]}));MXM.view=view;MXM.app.append(view.root);view.root.dataset.mailPane=pane;
  if(ai)view.root.classList.add('mx-mobile-ai-view');
  if(!read&&!ai){
    const controls=mxMobileNode('div','mobile-module-controls mx-mobile-controls');
    const tabs=mxMobileNode('div','mobile-module-segments');
    for(const [key,label] of [['inbox','Eingang'],['drafts','Entwürfe'],['sent','Gesendet']]){
      const button=ui.button({label,onClick:()=>mxMobileQuickFolder(key)});button.dataset.mailTab=key;tabs.append(button);
    }
    controls.append(tabs,ui.button({label:'Postfächer und Ordner',icon:'folder',onClick:mxMobileFolders}));view.header.after(controls);
    const fab=ui.button({label:'E-Mail verfassen',icon:'plus',iconOnly:true,primary:true,onClick:()=>A.compose()});fab.classList.add('mobile-module-fab');view.root.append(fab);
  }
  mxMobileUpdate();if(read)view.content.scrollTop=MXM.readScroll;
}
function mxMobileUpdate(){
  if(!mxMobileActive()||!MXM.view?.root.isConnected)return;
  const read=MXM.pane==='read',view=MXM.view;
  if(MXM.pane==='ai'){mxMobileAccess(view.root);return}
  view.header.querySelector('small').textContent=listTitle().t;
  mxMobileAttachmentAccess(view,read);
  if(!read){
    const search=el('mxSearch')?.closest('.mx-search');if(search)search.hidden=!MXM.search&&!MX.list.q;
    const active=MX.cur.folder==='@drafts'?'drafts':MX.cur.scope==='unified'||MX.cur.folder===(findSpecial(MX.cur.accountId,'\\Inbox')?.path||'INBOX')?'inbox':MX.cur.folder===findSpecial(MX.cur.accountId,'\\Sent')?.path?'sent':'';
    view.root.querySelectorAll('[data-mail-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mailTab===active)));
    const count=el('mxListCount');if(count)count.textContent=mxVisibleMessages().length+' angezeigt · '+MX.list.messages.length+' von '+MX.list.total+' geladen'+(MX.list.loading?' · lädt …':'');
    const bar=el('mxBulkBar');if(bar)bar.hidden=!MXM.select&&!MX.selection.size;
    MXM.app.classList.toggle('mx-mobile-selecting',MXM.select||MX.selection.size>0);
    const controls=view.root.querySelector('.mx-mobile-controls');if(controls){let note=controls.querySelector('.mx-mobile-filter-count');if(!note){note=mxMobileNode('small','mobile-module-count mx-mobile-filter-count');controls.append(note)}const n=mxAdvActiveCount()+(MX.list.filter?1:0);note.hidden=!n;note.textContent=n+' Filter aktiv'}
  }else{
    const m=MX.msg;view.actionBar.replaceChildren();view.actionBar.hidden=!m||MX.msgLoading;
    if(m?.__draftView)view.actionBar.append(window.__mobileUI.button({label:m.__draftView.kind==='scheduled'?'Zeitplan aufheben & bearbeiten':m.__draftView.kind==='outbox'?'Bearbeiten & senden':'Weiterschreiben',primary:true,onClick:()=>A.editDraft(m.__draftView.id)}));
    else if(m)view.actionBar.append(window.__mobileUI.button({label:'Antworten',primary:true,onClick:()=>A.reply('reply')}),window.__mobileUI.button({label:'Weiterleiten',onClick:()=>A.reply('forward')}),window.__mobileUI.button({label:'KI-Assistent',icon:'sparkles',onClick:()=>mxMobileShow('ai')}));
  }
  mxMobileAccess(MXM.app);
}
window.__mxReadPromptManager=function(){
  const ui=window.__mobileUI,manager=el('aiPromptMgr_mailRead');if(!manager)return;
  manager.innerHTML=window.__aiPromptMgrHTML('mailRead');manager.hidden=false;
  ui.openSheet('Schnellaktionen verwalten',body=>{body.classList.add('mx-mobile-prompt-sheet');body.append(manager)}, {cleanup:()=>{manager.hidden=true;const wrap=el('mxReadAiHost')?.querySelector('.ai-prompt-wrap');if(wrap){wrap.querySelector('#aiPromptMgr_mailRead')?.remove();wrap.append(manager)}}});
};
function mxMobileAccess(root){
  root.querySelectorAll('button[title],input[title],select[title],textarea[title]').forEach(e=>{if(!e.getAttribute('aria-label'))e.setAttribute('aria-label',e.title)});
  root.querySelectorAll('.mx-msg,.mx-folder').forEach(row=>{row.tabIndex=0;row.setAttribute('role','button');row.onkeydown=e=>{if(e.target===row&&(e.key==='Enter'||e.key===' ')){e.preventDefault();row.click()}}});
  root.querySelectorAll('.mx-chk').forEach(e=>e.setAttribute('aria-label','Nachricht auswählen'));
  const search=el('mxSearch');if(search){search.type='search';search.setAttribute('aria-label','E-Mails durchsuchen')}
}
function mxMobileQuickFolder(kind){
  if(kind==='inbox'&&MX.cur.scope==='unified'){A.goUnified();return}
  const id=MX.cur.accountId||defaultAccountId();if(!id){A.accounts();return}
  const path=kind==='drafts'?'@drafts':findSpecial(id,kind==='sent'?'\\Sent':'\\Inbox')?.path;
  if(path)A.go(id,path);else{toast('Bitte den passenden Ordner des Postfachs wählen.');mxMobileFolders()}
}
function mxMobileFolders(){
  const rail=el('mxRail')?.closest('.mx-rail');if(!rail)return;
  const ui=window.__mobileUI;ui.openSheet('Postfächer und Ordner',body=>{body.classList.add('mx-mobile-folder-sheet');body.append(rail,ui.button({label:'Ordner und Konten anordnen',onClick:mxMobileReorder}));mxMobileAccess(rail)}, {cleanup:()=>{if(MXM.storage?.isConnected)MXM.storage.append(rail)}});
}
function mxMobileReorder(){
  const ui=window.__mobileUI,body=mxMobileNode('div','mobile-module-filter');let kind='folder',account=MX.cur.accountId||defaultAccountId(),from='',to='';
  function draw(){body.replaceChildren();ui.field(body,'Aktion',[['folder','Ordnerreihenfolge'],['parent','Ordner in anderen Ordner verschieben'],['account','Kontoreihenfolge']],kind,v=>{kind=v;from=to='';draw()});if(kind!=='account')ui.field(body,'Postfach',MX.accounts.map(a=>[a.id,a.label]),account,v=>{account=v;from=to='';draw()});
    const opts=kind==='account'?MX.accounts.map(a=>[a.id,a.label]):foldersOf(account).filter(f=>!f.virtual&&!f.specialUse).map(f=>[f.path,f.path]);if(!from)from=opts[0]?.[0]||'';
    ui.field(body,kind==='account'?'Konto':'Ordner',opts,from,v=>{from=v;draw()});
    const targets=kind==='parent'?[['','Auf oberster Ebene'],...foldersOf(account).filter(f=>!f.virtual&&f.path!==from&&!f.path.startsWith(from+'/')).map(f=>[f.path,f.path])]:opts.filter(x=>x[0]!==from);if(!targets.some(x=>x[0]===to))to=targets[0]?.[0]||'';
    ui.field(body,kind==='parent'?'Zielordner':'Vor diesem Eintrag',targets,to,v=>to=v);
  }draw();ui.openFilter({title:'Anordnung ändern',content:body,applyLabel:'Anwenden',onApply:async()=>{if(!from||(kind!=='parent'&&!to))return false;if(kind==='account')await A.reorderAccount(from,to);else if(kind==='parent')await A.moveFolder(account,from,to);else await A.reorderFolder(account,from,to,'before')}});
}
async function mxMobileFilters(){
  await Promise.all([loadCases(),loadLabelsDef()]);if(!MXM.app?.isConnected)return;
  const ui=window.__mobileUI,body=mxMobileNode('div','mobile-module-filter'),draft={...MX.list.adv,filter:MX.list.filter,sort:MX.list.sort,threads:MX.list.threads,scope:MX.list.searchScope};
  if(draft.filter==='unseen'){draft.seen='unseen';draft.filter=''}if(draft.filter==='attach'){draft.attachments='yes';draft.filter=''}
  function draw(){body.replaceChildren();
    const field=(label,opts,key)=>ui.field(body,label,opts,draft[key]??'',v=>draft[key]=v);
    field('Postfach',[['','Alle Postfächer'],...MX.accounts.map(a=>[a.id,a.label])],'acc');
    field('Lesestatus',[['','Alle'],['unseen','Ungelesen'],['seen','Gelesen']],'seen');
    field('Anlagen',[['','Alle'],['yes','Mit Anlagen'],['no','Ohne Anlagen']],'attachments');
    field('Markierung',[['','Alle'],['flagged','Mit Stern']],'filter');
    field('Fallzuordnung',[['','Alle Fälle'],['__none__','Ohne Zuordnung'],...(MX.cases||[]).map(c=>[String(c.id),mxCaseDisplay(c)])],'caseId');
    field('Priorität',[['','Alle'],['high','Hoch'],['normal','Normal'],['low','Niedrig']],'prio');
    field('Label',[['0','Alle Labels'],...[1,2,3,4,5,6].map(n=>[String(n),mxLabelName(n)])],'label');
    for(const [key,label] of [['from','Absender enthält'],['word','Schlagwort im Betreff']]){const wrap=mxMobileNode('label','mobile-module-field',label),input=mxMobileNode('input');input.value=draft[key]||'';input.setAttribute('aria-label',label);input.oninput=()=>draft[key]=input.value;wrap.append(input);body.append(wrap)}
    field('Sortierung',[['date','Neueste zuerst'],['from','Absender'],['subject','Betreff']],'sort');field('Suchbereich',[['folder','Aktueller Ordner'],['account','Aktuelles Konto'],['global','Alle Konten']],'scope');
    const wrap=mxMobileNode('label','mx-mobile-check','Unterhaltungen gruppieren'),input=mxMobileNode('input');input.type='checkbox';input.checked=!!draft.threads;input.onchange=()=>draft.threads=input.checked;wrap.prepend(input);body.append(wrap);
  }draw();ui.openFilter({title:'E-Mails filtern',content:body,applyLabel:'Anwenden',onReset:()=>{Object.assign(draft,{acc:'',prio:'',label:0,from:'',word:'',caseId:'',seen:'',attachments:'',filter:'',sort:'date',threads:false,scope:'folder'});draw()},onApply:()=>{const oldScope=MX.list.searchScope;MX.list.adv={acc:draft.acc,prio:draft.prio,label:Number(draft.label),from:draft.from,word:draft.word,caseId:draft.caseId,seen:draft.seen,attachments:draft.attachments};MX.list.filter=draft.filter;MX.list.sort=draft.sort;MX.list.searchScope=draft.scope;MX.list.threads=!!draft.threads;try{localStorage.setItem('mailx-threads',MX.list.threads?'1':'0')}catch(_e){}renderList();if(el('mxSearchScope'))el('mxSearchScope').textContent=mxSearchScopeLabel();if(MX.list.q&&oldScope!==draft.scope)loadList(true)}});
}
function mxMobileActionSheet(title,buttons){
  const ui=window.__mobileUI;ui.openSheet(title,body=>{body.classList.add('mobile-module-menu');if(!buttons.length)body.append(mxMobileNode('p','','Keine weiteren geöffneten Entwürfe.'));for(const source of buttons){const label=source.getAttribute('aria-label')||source.title||source.textContent.trim();body.append(ui.button({label,disabled:source.disabled,onClick:()=>{ui.closeSheet();source.click()}}))}});
}
function mxMobileListActions(){const ui=window.__mobileUI;ui.openSheet('E-Mail-Aktionen',body=>{body.classList.add('mobile-module-menu');body.append(ui.button({label:MXM.select?'Auswahl beenden':'Nachrichten auswählen',onClick:()=>{ui.closeSheet();MXM.select=!MXM.select;if(!MXM.select)MX.selection.clear();renderList()}}),ui.button({label:'Postfach aktualisieren',onClick:()=>{ui.closeSheet();A.refresh()}}),ui.button({label:'Konten verwalten',onClick:()=>{ui.closeSheet();A.accounts()}}),ui.button({label:'Weitere offene Entwürfe',onClick:()=>{ui.closeSheet();mxMobileActionSheet('Weitere offene Entwürfe',[...el('mxCompDock')?.querySelectorAll('.mx-mintab')||[]])}}))})}
function mxMobileAttachmentAccess(view,read){
  let access=view.root.querySelector('.mx-mobile-attachment-access');
  const atts=read&&!MX.msgLoading&&!MX.msg?.__draftView?(MX.msg?.attachments||[]):[];
  if(!atts.length){access?.remove();return}
  if(!access){access=mxMobileNode('div','mx-mobile-attachment-access');view.header.after(access)}
  const label=atts.length===1?'1 Anlage':atts.length+' Anlagen';
  const button=window.__mobileUI.button({label:label+' anzeigen',icon:'clip',onClick:mxMobileAttachments});
  button.classList.add('mx-mobile-attachment-button');button.setAttribute('aria-haspopup','dialog');
  const names=mxMobileNode('small','',atts.map(a=>a.filename||'Anlage').join(' · '));
  access.replaceChildren(button,names);
}
function mxMobileAttachments(){
  const source=el('mxRead')?.querySelector('.mx-atts');if(!source)return;
  // Use the existing anchors: account, folder, UID, attachment index and download name stay exact.
  window.__mobileUI.openSheet('Anlagen zur E-Mail',body=>{body.classList.add('mx-mobile-attachments');body.append(source.cloneNode(true))});
}
function mxMobileReadActions(){mxMobileActionSheet('Nachrichtenaktionen',[...el('mxRead').querySelectorAll('.mx-actions>button')])}
function mxMobileComposeTools(){mxMobileActionSheet('Nachrichtenentwurf',[...el('mxCompose').querySelectorAll('.mx-comp-head>button'),...el('mxCompose').querySelectorAll('.mx-mobile-sendoptions>button')])}
function mxMobileSyncDraft(){const c=MX.compose;if(!c)return;el('mxCompose')?.querySelectorAll('.chips input').forEach(i=>{if(i.value.trim())C.chipCommit(i)});const b=el('mxBody');if(b)c.html=b.innerHTML}
function mxMobileAdoptCompose(){
  if(!mxMobileActive())return;
  const box=el('mxCompose'),ui=window.__mobileUI,c=MX.compose;
  if(!c){MXM.guard?.release();MXM.guard=null;MXM.composeView?.root.remove();MXM.composeView=null;MXM.composeRef=null;if(MXM.app)MXM.app.hidden=false;if(MXM.pane==='read'&&MX.msg?.__draftView){mxMobileShow('list');loadList(true)}else mxMobileUpdate();return}
  if(!box)return;box.classList.add('mx-mobile-editor');if(MXM.app)MXM.app.hidden=true;
  if(!MXM.composeView?.root.isConnected){MXM.composeView=mxMobileMark(ui.createView({kind:'form',title:'E-Mail verfassen',subtitle:'Noch nicht gespeichert',onBack:()=>C.saveDraft(true),actions:[{label:'Weitere Entwurfsaktionen',icon:'more',iconOnly:true,onClick:mxMobileComposeTools}],body:box}));MXM.composeView.root.classList.add('mx-mobile-compose-view');el('modalBody').append(MXM.composeView.root)}
  const view=MXM.composeView;view.header.querySelector('small').textContent=c.draftId?'Gespeicherter Entwurf':'Noch nicht gespeichert';
  const head=box.querySelector(':scope>.mx-comp-head');head.hidden=true;
  const fields=box.querySelector('.mx-comp-fields');fields.classList.add('mobile-module-section');const heading=mxMobileNode('h3','','Nachricht');fields.prepend(heading);
  for(const row of fields.querySelectorAll('.mx-field')){const label=row.querySelector('label'),input=row.querySelector('input,select');if(label&&input){if(!input.id)input.id='mxMobile'+label.textContent.trim();label.htmlFor=input.id;input.setAttribute('aria-label',label.textContent.trim())}}
  const tools=box.querySelector('.mx-comp-tools'),format=mxMobileNode('details','mx-mobile-format');format.append(mxMobileNode('summary','','Text formatieren'),tools);box.insertBefore(format,el('mxBody'));
  const attachments=mxMobileNode('section','mobile-module-section mx-mobile-attachments');attachments.append(mxMobileNode('h3','','Anlagen und Vorlagen'));
  for(const tool of [...tools.querySelectorAll('button,label')])if(/anhängen|Signatur|Vorlage/i.test(tool.title)){tool.classList.add('mx-mobile-tool-label');tool.append(mxMobileNode('span','',tool.title));attachments.append(tool)}
  attachments.append(el('mxCompAtts'));box.insertBefore(attachments,box.querySelector('.mx-comp-foot'));
  el('mxBody').setAttribute('role','textbox');el('mxBody').setAttribute('aria-label','Nachrichtentext');el('mxBody').setAttribute('aria-multiline','true');
  const foot=box.querySelector('.mx-comp-foot'),options=mxMobileNode('section','mobile-module-section mx-mobile-sendoptions');options.append(mxMobileNode('h3','','Versand und Dokumentation'));
  const buttons=[...foot.querySelectorAll(':scope>.mx-btn')];options.append(...[...foot.children].filter(e=>!buttons.includes(e)));foot.replaceChildren(...buttons);view.actionBar.hidden=false;view.actionBar.replaceChildren(...buttons.map(button=>{button.classList.add('mobile-ui-button');return button}));box.append(options);foot.remove();
  const save=buttons.find(b=>b.textContent.includes('Entwurf'));if(save){save.textContent='Entwurf sichern';save.setAttribute('aria-label','Entwurf sichern')}
  mxMobileAccess(box);mxMobileAccess(view.actionBar);
  if(MXM.composeRef!==c){MXM.guard?.release();MXM.composeRef=c;MXM.guard=ui.guardForm({root:view.root,discard:()=>{MX.compose=null;closePick();renderCompose()},extra:()=>{const d=MX.compose;return d?JSON.stringify({to:d.to,cc:d.cc,bcc:d.bcc,account:d.accountId,html:d.html,attachments:d.attachments,pendingForward:d.pendingForward,caseId:d.caseCtx?.id,doku:d.doku,dokuCase:d.dokuCase,sendAt:d.sendAt,priority:d.priority}):''}})}
}
async function mxMobileOperation(fn,args){
  if(MXM.busy)return false;mxMobileSyncDraft();MXM.busy=true;if(MXM.guard)MXM.guard.busy=true;
  const root=MXM.composeView?.root,editor=el('mxBody'),wasInert=editor?.inert;if(editor)editor.inert=true;const disabled=[...root?.querySelectorAll('button,input,select,textarea')||[]].map(e=>[e,e.disabled]);disabled.forEach(([e])=>e.disabled=true);if(root)root.setAttribute('aria-busy','true');
  try{return await fn(...args)}catch(error){mxMobileError(error.message||'Aktion fehlgeschlagen.');return false}finally{MXM.busy=false;if(MXM.guard)MXM.guard.busy=false;disabled.forEach(([e,v])=>e.disabled=v);if(editor)editor.inert=!!wasInert;if(root)root.setAttribute('aria-busy','false')}
}
function mxMobileError(message){toast(message);const box=el('mxCompose');if(box){let e=box.querySelector('.mx-mobile-error');if(!e){e=mxMobileNode('p','mobile-module-notice mx-mobile-error');e.setAttribute('role','alert');box.prepend(e)}e.textContent=message}}
/* ===== Ende der mobilen E-Mail-Ansichten ===== */

// Bestehende Renderfunktionen liefern weiterhin die Inhalte; der Adapter ordnet ihre echten Knoten an.
const mxDesktopShell=renderShell;renderShell=function(){mxDesktopShell();mxMobileShell()};
const mxDesktopList=renderListCore;renderListCore=function(){mxDesktopList();if(mxMobileActive()&&el('mxMsgList')&&!MX.list.loading&&!MX.list.q&&!mxVisibleMessages().length&&MX.list.messages.length<MX.list.total){el('mxMsgList').append(window.__mobileUI.button({label:'Weitere Nachrichten laden',onClick:()=>A.more()}))}if(mxMobileActive()&&MXM.listError&&el('mxMsgList')){const notice=mxMobileNode('div','mobile-module-notice mx-mobile-load-error',MXM.listError);notice.setAttribute('role','alert');notice.append(window.__mobileUI.button({label:'Erneut laden',onClick:()=>A.refresh()}));el('mxMsgList').prepend(notice)}mxMobileUpdate()};
const mxDesktopBulk=renderBulkBar;renderBulkBar=function(){mxDesktopBulk();mxMobileUpdate()};
const mxDesktopRead=renderRead;renderRead=function(){
  const ai=mxMobileActive()&&MXM.pane==='ai';
  if(ai){const host=el('mxReadAiHost');if(host)el('mxRead')?.append(host)}
  mxDesktopRead();
  if(mxMobileActive()){if(!MX.msg&&!MX.msgLoading&&['read','ai'].includes(MXM.pane))mxMobileShow('list');else if(ai&&MX.msg)mxMobileShow('ai');else mxMobileUpdate()}
};
const mxDesktopRail=renderRail;renderRail=function(){mxDesktopRail();if(mxMobileActive()&&el('mxRail'))mxMobileAccess(el('mxRail'))};
const mxDesktopCompose=renderCompose;renderCompose=function(){mxDesktopCompose();mxMobileAdoptCompose();if(mxMobileActive())mxMobileForwardNotice()};
const mxDesktopPane=mxMobilePane;mxMobilePane=function(pane){if(mxMobileActive()&&MXM.app?.classList.contains('mx-mobile-adapted'))return mxMobileShow(pane);return mxDesktopPane(pane)};
const mxDesktopPositionPick=positionPick;positionPick=function(wrap,ev){if(!mxMobileActive())return mxDesktopPositionPick(wrap,ev);wrap.classList.add('mx-mobile-picker');const title=wrap.querySelector('.grp,strong')?.textContent||'Auswahl';window.__mobileUI.openSheet(title,body=>{body.classList.add('mx-mobile-pick-sheet');body.append(wrap);mxMobileAccess(wrap)},{cleanup:()=>{if(MX.pick===wrap)MX.pick=null;wrap.remove()}});MX.pick=wrap};
const mxDesktopClosePick=closePick;closePick=function(){if(MX.pick?.classList.contains('mx-mobile-picker'))window.__mobileUI.closeSheet();return mxDesktopClosePick()};
for(const name of ['go','goUnified']){const original=A[name];A[name]=function(...args){if(mxMobileActive())window.__mobileUI.closeSheet();return original.apply(A,args)}}
const mxDesktopSaveDraft=C.saveDraft;C.saveDraft=async function(close){
  if(!mxMobileActive())return mxDesktopSaveDraft(close);
  return mxMobileOperation(async()=>{const c=MX.compose;if(!c)return false;const d=await jpost('/api/mailbox/drafts',{id:c.draftId||undefined,accountId:c.accountId,kind:'draft',data:C.composeData()});if(!d?.id)throw new Error('Der Entwurf wurde nicht bestätigt. Bitte erneut speichern.');c.draftId=d.id;await loadDrafts();renderRail();MXM.guard?.accept();if(MXM.composeView)MXM.composeView.header.querySelector('small').textContent='Entwurf gespeichert';boxErrorClear();if(close){MX.compose=null;closePick();renderCompose()}if(MX.cur.folder==='@drafts')loadList(true);toast('Entwurf gespeichert.');return true},[]);
};
function boxErrorClear(){el('mxCompose')?.querySelector('.mx-mobile-error')?.remove()}
const mxDesktopComposeData=C.composeData;C.composeData=function(){const data=mxDesktopComposeData();if(mxMobileActive()&&MX.compose){data.caseContext=MX.compose.caseCtx?{id:MX.compose.caseCtx.id,label:MX.compose.caseCtx.label}:null;data.plannedSendAt=MX.compose.sendAt||'';data.pendingForward=MX.compose.pendingForward||[];data.forwardSource=MX.compose.forwardSource||null}return data};
const mxDesktopMinimize=C.minimize;C.minimize=async function(){if(!mxMobileActive())return mxDesktopMinimize();const c=MX.compose;if(!c)return false;const saved=await C.saveDraft(false);if(!saved)return false;if(!MX.minimized.includes(c))MX.minimized.push(c);mxPersistMinimized();MX.compose=null;closePick();renderCompose();return true};
const mxDesktopRestore=C.restore;C.restore=function(i){if(!mxMobileActive())return mxDesktopRestore(i);const c=MX.minimized?.[Number(i)];if(!c)return;const open=()=>{MX.minimized.splice(MX.minimized.indexOf(c),1);mxPersistMinimized();MX.compose=c;renderCompose()};if(MX.compose)C.minimize().then(ok=>{if(ok)open()});else open()};
for(const name of ['send','popout']){const original=C[name];C[name]=function(...args){return mxMobileActive()?mxMobileOperation((...a)=>original.apply(C,a),args):original.apply(C,args)}}
const mxDesktopAttach=C.attach;C.attach=function(input){if(!mxMobileActive())return mxDesktopAttach(input);const files=[...input.files||[]];input.value='';return mxMobileOperation(async()=>{const c=MX.compose;let total=c.attachments.reduce((sum,a)=>sum+(a.dataBase64?.length||0)*.75,0);for(const file of files){if(total+file.size>18*1024*1024){mxMobileError('Anlagen zu groß (max. ca. 18 MB): '+file.name);continue}const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.onerror=()=>reject(new Error('Datei konnte nicht gelesen werden: '+file.name));reader.readAsDataURL(file)});total+=file.size;c.attachments.push({filename:file.name,mimeType:file.type||'application/octet-stream',dataBase64:data})}renderComposeAtts()},[])};
window.addEventListener('mobileCaseChatReturned',()=>{if(mxMobileActive()&&MXM.app?.isConnected){renderRead();mxMobileUpdate()}});
const mxDesktopOpen=window.openMailApp;window.openMailApp=async function(){if(mxMobileActive()&&(MXM.guard?.active()||document.querySelector('[data-mobile-chat-layer]')))return;return mxDesktopOpen.apply(this,arguments)};

function mxMobileAccounts(){
  if(!mxMobileActive()||amHost())return;
  const overlay=el('mxAccOverlay'),card=overlay?.querySelector('.mx-card');if(!card)return;
  const head=card.querySelector('.mx-card-head'),content=card.querySelector('.mx-card-body'),foot=card.querySelector('.mx-card-foot');if(!head||!content)return;
  const title=head.querySelector('h3')?.textContent||'E-Mail-Konto',buttons=[...head.querySelectorAll('button')].filter(b=>b.title!=='Schließen');
  const view=mxMobileMark(window.__mobileUI.createView({kind:AM.edit?'form':'list',title,subtitle:'Postfach und Versand',onBack:()=>AMX.back(),body:content,footer:foot?[foot]:buttons}));
  view.root.classList.add('mx-mobile-accounts');card.replaceChildren(view.root);mxMobileAccess(card);
  content.querySelectorAll('label').forEach(label=>{const input=label.parentElement.querySelector('input,select,textarea');if(input?.id){label.htmlFor=input.id;input.setAttribute('aria-label',label.textContent.trim())}});
}
const mxDesktopAccountOverlay=amOverlay;amOverlay=function(inner){
  if(mxMobileActive()&&MXM.accountGuard?.active()&&MXM.accountRef===AM.edit)MXM.accountDirty=MXM.accountDirty||MXM.accountGuard.dirty();
  mxDesktopAccountOverlay(inner);mxMobileAccounts();
  if(!mxMobileActive()||amHost())return;
  MXM.accountGuard?.release();
  if(!AM.edit){MXM.accountGuard=null;MXM.accountRef=null;MXM.accountDirty=false;return}
  if(MXM.accountRef!==AM.edit)MXM.accountDirty=false;MXM.accountRef=AM.edit;
  const root=el('mxAccOverlay')?.querySelector('.mx-mobile-accounts');if(!root)return;
  const guard=window.__mobileUI.guardForm({root,discard:()=>{MXM.accountDirty=false}}),dirty=guard.dirty;guard.dirty=()=>!!MXM.accountDirty||dirty();MXM.accountGuard=guard;
};
for(const name of ['back','close']){const original=AMX[name];AMX[name]=function(...args){const g=MXM.accountGuard;if(mxMobileActive()&&g?.active())return g.leave(()=>original.apply(AMX,args));return original.apply(AMX,args)}}
for(const name of ['save','test']){const original=AMX[name];AMX[name]=async function(...args){const g=MXM.accountGuard;if(!mxMobileActive()||!g?.active())return original.apply(AMX,args);if(g.busy)return;g.busy=true;try{return await original.apply(AMX,args)}finally{g.busy=false}}}

function mxMobileForwardNotice(){
  const section=el('mxCompose')?.querySelector('.mx-mobile-attachments'),c=MX.compose;if(!section||!c)return;
  section.querySelector('.mx-mobile-forward-pending')?.remove();if(!c.pendingForward?.length)return;
  const box=mxMobileNode('div','mx-mobile-forward-pending mobile-module-notice');box.setAttribute('role','alert');
  box.append(mxMobileNode('p','',c.pendingForward.length+' weiterzuleitende Anlage(n) konnten noch nicht geladen werden.'),window.__mobileUI.button({label:'Ausstehende Anlagen erneut laden',onClick:()=>pullForwardAttachments(c.forwardSource,c)}),window.__mobileUI.button({label:'Ohne diese Anlagen fortfahren',onClick:()=>{if(confirm('Diese fehlenden Anlagen bewusst aus der Weiterleitung weglassen?')){c.pendingForward=[];mxMobileForwardNotice()}}}));section.append(box);
}
const mxDesktopPullForward=pullForwardAttachments;pullForwardAttachments=async function(src,c){
  if(!mxMobileActive()||MX.compose!==c)return mxDesktopPullForward(src,c);
  return mxMobileOperation(async()=>{
    c.forwardSource={__acc:src.__acc,__folder:src.__folder,uid:src.uid,attachments:src.attachments||[]};
    const pending=c.pendingForward||src.attachments||[],failed=[];
    for(const a of pending){try{const res=await fetch('/api/mailbox/accounts/'+encodeURIComponent(src.__acc)+'/attachment?folder='+encodeURIComponent(src.__folder)+'&uid='+encodeURIComponent(src.uid)+'&idx='+a.index,{credentials:'same-origin'});if(!res.ok)throw new Error('Anlage konnte nicht geladen werden.');const bytes=new Uint8Array(await res.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));c.attachments.push({filename:a.filename,mimeType:a.contentType||'application/octet-stream',dataBase64:btoa(binary)})}catch(_e){failed.push(a)}}
    c.pendingForward=failed;renderComposeAtts();mxMobileForwardNotice();
  },[]);
};
const mxOriginalRenderAttachments=renderComposeAtts;renderComposeAtts=function(){mxOriginalRenderAttachments();if(mxMobileActive()){const host=el('mxCompAtts');if(host)mxMobileAccess(host);mxMobileForwardNotice()}};
/* ===== Push-Kanal: /api/mailbox/events (SSE) - Badge, Live-Aktualisierung, Benachrichtigung ===== */
const MXN={counts:{},es:null,asked:false};
function mxCountsSum(){let n=0;Object.keys(MXN.counts).forEach(k=>{n+=(MXN.counts[k]&&MXN.counts[k].unseen)||0});return n}
function mxNavBadgeState(n){
  n=Number(n)||0;
  return {
    text:n?(n>99?'99+':String(n)):'•',
    title:n?(n+' ungelesene E-Mail'+(n===1?'':'s')+' im Gesamtpostfach'):'Keine ungelesenen E-Mails',
    unread:n>0
  };
}
function mxUpdateNavBadge(){
  const st=mxNavBadgeState(mxCountsSum());
  try{
    document.querySelectorAll('[data-mailx-count]').forEach(b=>{
      b.hidden=false;
      b.textContent=st.text;
      b.title=st.title;
      b.classList.toggle('error',st.unread);
    });
  }catch(_e){}
}
function mxSetCount(accId,unseen,total){MXN.counts[accId]={unseen:Number(unseen)||0,total:Number(total)||0};mxUpdateNavBadge()}
function mxSyncFolderModel(accId,unseen,total){
  const f=findSpecial(accId,'\\Inbox');
  if(f){f.unseen=Number(unseen)||0;f.total=Number(total)||0}
}
async function mxOnMailEvent(d,isNew){
  mxSetCount(d.accountId,d.unseen,d.total);
  mxSyncFolderModel(d.accountId,d.unseen,d.total);
  try{if(document.querySelector('[data-mailx-menu][open]')&&typeof renderMailMini==='function')renderMailMini();}catch(_e){}
  if(MX.open){
    renderRail();
    if(isNew){
      const inbox=findSpecial(d.accountId,'\\Inbox');
      const viewing=MX.cur.scope==='unified'||(MX.cur.scope==='account'&&MX.cur.accountId===d.accountId&&inbox&&MX.cur.folder===inbox.path);
      if(viewing&&!MX.list.loading)loadList(false);
    }
  }
  if(!isNew)return;
  /* Bürovorgabe „Neue E-Mail" (Einstellungen › Benachrichtigungen) schlägt die eigene Wahl,
     wenn sie zwingend ist. */
  if(!(typeof window.__benachrichtigungAn==='function'
    ?window.__benachrichtigungAn('mail',MX.prefs&&MX.prefs.notifyMail)
    :!(MX.prefs&&MX.prefs.notifyMail===false)))return;
  const acc=accById(d.accountId);
  const label=(acc&&(acc.label||acc.email))||'Postfach';
  const hidden=typeof document!=='undefined'&&document.hidden;
  if(hidden&&window.Notification&&Notification.permission==='granted'){
    /* Fenster im Hintergrund: System-Benachrichtigung; Klick holt die App + das Postfach nach vorn. */
    try{
      const note=new Notification('Neue E-Mail – '+label,{body:(d.unseen||0)+' ungelesene Nachricht'+(d.unseen===1?'':'en')+' im Posteingang',tag:'mailx-'+d.accountId});
      note.onclick=()=>{try{window.focus()}catch(_e){}try{note.close()}catch(_e){}try{window.openMailApp()}catch(_e2){}};
    }catch(_e){}
  }else if(!MX.open){
    toast('Neue E-Mail: '+label+' ('+(d.unseen||0)+' ungelesen)');
  }
}
function mxHandleEvent(d){
  if(!d||!d.type)return;
  if(d.type==='snapshot'){const a=d.accounts||{};Object.keys(a).forEach(id=>mxSetCount(id,a[id].unseen,a[id].total));return}
  if(d.type==='mail')return mxOnMailEvent(d,true);
  if(d.type==='update')return mxOnMailEvent(d,false);
}
function mxStartEvents(){
  /* __demoModus zusätzlich: beim Login läuft dieser Weg VOR der (50ms verzögerten) stillen
     Postfach-Aktivierung - MX.demo allein wäre hier noch false und die EventSource liefe an. */
  if(MXN.es||typeof EventSource==='undefined'||MX.demo||window.__demoModus)return;
  try{
    const es=new EventSource('/api/mailbox/events');
    MXN.es=es;
    ['snapshot','mail','update'].forEach(t=>es.addEventListener(t,e=>{let d=null;try{d=JSON.parse(e.data)}catch(_e){}if(d)mxHandleEvent(Object.assign({type:t},d))}));
  }catch(_e){}
}
/* ===== Erinnerungs-Hub (R3): dasselbe Benachrichtigungssystem fuer Termine, Aufgaben und
   Fristen. Terminerinnerung 15 Minuten vorher (je Termin einmal); Aufgaben und Fristen als EINE
   Sammelmeldung pro Tag (kein Benachrichtigungs-Spam). Dedupe ueberlebt Reloads via localStorage. */
const MXR2={done:null,timer:null};
function mxRemindDone(){
  if(MXR2.done)return MXR2.done;
  try{MXR2.done=JSON.parse(localStorage.getItem('mailx-remind-done')||'{}')}catch(_e){MXR2.done={}}
  return MXR2.done;
}
function mxRemindMark(key){
  const d=mxRemindDone();
  d[key]=Date.now();
  const cutoff=Date.now()-2*86400000;
  Object.keys(d).forEach(k=>{if(d[k]<cutoff)delete d[k]});
  try{localStorage.setItem('mailx-remind-done',JSON.stringify(d))}catch(_e){}
}
function mxNotify(title,body,tag,onclick){
  const hidden=typeof document!=='undefined'&&document.hidden;
  if(hidden&&window.Notification&&Notification.permission==='granted'){
    try{
      const n=new Notification(title,{body:body||'',tag:tag||''});
      n.onclick=()=>{try{window.focus()}catch(_e){}try{n.close()}catch(_e){}if(onclick){try{onclick()}catch(_e2){}}};
      return;
    }catch(_e){}
  }
  toast(title+(body?' – '+body:''));
}
function mxDefaultReminder(startAt,allDay){const d=new Date(startAt);if(isNaN(d))return '';if(allDay)d.setDate(d.getDate()-1);d.setHours(9,0,0,0);return d.toISOString();}
async function mxReminderTick(){
  if((window.__appMode||'')!=='online')return;
  await loadPrefs();
  const np=MX.prefs||{};
  const done=mxRemindDone();
  const now=Date.now();
  const today=new Date().toISOString().slice(0,10);
  /* Zeitpunkt aus der Vorgaben-Kette statt direkt aus den eigenen Prefs (Einstellungen >
     Benachrichtigungen > Tages-Uebersicht) - so kann das Buero eine feste Uhrzeit setzen. */
  const digestModus=(typeof window.__digestModus==='function')?window.__digestModus():(np.digestMode||'firstStart');
  const digestZeit=(typeof window.__digestZeit==='function')?window.__digestZeit():(np.digestTime||'09:00');
  const digestReady=(digestModus!=='fixed')||(function(){const pt=String(digestZeit).split(':');const nd=new Date();return (nd.getHours()*60+nd.getMinutes())>=((Number(pt[0])||9)*60+(Number(pt[1])||0));})();
  /* Termine: zur eingestellten Benachrichtigungszeit (Standard 9 Uhr am Termintag; Ganztags am
     Vortag um 9 Uhr) - je Termin einmal. */
  try{
    if(window.__benachrichtigungAn('termine',np.notifyEvents)){
    const evs=(((await api('/api/calendar/events'))||{}).events)||[];
    evs.forEach(e2=>{
      if(!e2||!e2.startAt)return;
      const remAt=e2.reminderAt||mxDefaultReminder(e2.startAt,e2.allDay);
      const rt=Date.parse(remAt);
      if(isNaN(rt)||rt>now||rt<now-12*3600000)return;
      const st=Date.parse(e2.startAt);
      if(!isNaN(st)&&st<now-3600000)return;
      const key='evr|'+e2.id+'|'+remAt;
      if(done[key])return;
      mxRemindMark(key);
      mxNotify('Erinnerung: '+(e2.title||'Termin'),(e2.location?e2.location+' – ':'')+fmtWhen(e2.startAt,true),'mailx-ev-'+e2.id);
    });
    }
  }catch(_e){}
  /* Aufgaben: 1x taeglich Sammelmeldung ueber heute faellige/ueberfaellige */
  try{
    const key='todos|'+today;
    if(window.__benachrichtigungAn('aufgaben',np.notifyTasks)&&digestReady&&!done[key]){
      const todos=(((await api('/api/todos'))||{}).todos)||[];
      const due=todos.filter(t2=>t2&&!t2.done&&((t2.startAt&&String(t2.startAt).slice(0,10)===today)||(t2.dueAt&&String(t2.dueAt).slice(0,10)<=today)));
      mxRemindMark(key);
      if(due.length)mxNotify(due.length+' Aufgabe'+(due.length===1?'':'n')+' heute (Bearbeitungsstart/fällig)','z. B. „'+String(due[0].title||'').slice(0,60)+'"','mailx-todos');
    }
  }catch(_e){}
  /* Fristen: 1x taeglich Sammelmeldung (faellig in den naechsten 7 Tagen, aus dem Fallcache) */
  try{
    const key='fristen|'+today;
    const cache=window.__onlineCaseCache;
    const fristenAn=(typeof window.__benachrichtigungAn==='function')?window.__benachrichtigungAn('fristen',np.notifyFristen):(np.notifyFristen!==false);
    if(fristenAn&&digestReady&&!done[key]&&cache&&cache.forEach&&cache.size){
      let count=0,first='';
      const vorlaufTage=(typeof window.__fristenVorlaufTage==='function')?window.__fristenVorlaufTage():7;
      const limit=new Date(now+vorlaufTage*86400000).toISOString().slice(0,10);
      cache.forEach(c=>{
        const list=(c&&c.data&&Array.isArray(c.data.fristen))?c.data.fristen:[];
        list.forEach(fr=>{
          if(!fr||!fr.dueDate)return;
          if(/erledig|abgeschlossen/i.test(String(fr.status||'')))return;
          if(String(fr.dueDate).slice(0,10)<=limit){count++;if(!first)first=(fr.title||'Frist')+' (fällig '+String(fr.dueDate).slice(0,10)+')'}
        });
      });
      mxRemindMark(key);
      if(count)mxNotify(count+' Frist'+(count===1?'':'en')+' in den nächsten '+vorlaufTage+' Tagen','z. B. '+first,'mailx-fristen',()=>{try{if(window.openFristenModal)window.openFristenModal()}catch(_e){}});
    }
  }catch(_e){}
}
function mxStartReminders(){
  if(MXR2.timer)return;
  MXR2.timer=setInterval(()=>{mxReminderTick().catch(()=>{})},60000);
  MXR2.timer.unref&&MXR2.timer.unref();
  setTimeout(()=>{mxReminderTick().catch(()=>{})},12000);
}
/* ── Benachrichtigungen als eigener Bereich (Einstellungsmenue, 27.08.2026) ────────
   Die Schalter lagen bisher NUR im Mail-Einstellungs-Panel (__mxPrefsPanel) - genau die
   „ueber mehrere Dialoge verstreut"-Lage aus dem Entwurf. Diese schmale Bruecke gibt dem
   Einstellungsmenue Lese- und Schreibzugriff auf dieselben Werte (/api/mailbox/prefs),
   ohne die Oberflaeche zu verdoppeln. */
window.__mxNotify={
  /* Eigener Abruf statt loadPrefs: das verschluckt jeden Fehler und setzt MX.prefs={} -
     der Aufrufer koennte einen Fehlschlag sonst nicht von "alles auf Standard" unterscheiden
     und wuerde auf einem Phantomstand weiterarbeiten (Review-Befund). */
  async laden(){
    const r=await fetch('/api/mailbox/prefs',{credentials:'same-origin'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const d=await r.json();
    MX.prefs=(d&&d.prefs)||{};
    return Object.assign({},MX.prefs);
  },
  /* NUR die geaenderten Schluessel senden - der Server aendert seit 27.08. auch nur die
     mitgeschickten. Ein magerer PUT kann damit nichts mehr stillschweigend loeschen. */
  async speichern(teil){
    const resp=await jpost('/api/mailbox/prefs',{prefs:teil||{}},'PUT');
    MX.prefs=(resp&&resp.prefs)||Object.assign({},MX.prefs||{},teil||{});
    return Object.assign({},MX.prefs);
  },
  /* Synchroner Blick auf die persoenliche Wahl des Ausgangskontos. MX steckt in dieser IIFE,
     es gibt KEIN window.MX - Effektiv-Leser ausserhalb brauchen deshalb diesen Weg.
     Leer, solange die Einstellungen noch nicht geladen sind; der Aufrufer faellt dann weiter
     durch seine Reihenfolge, genau wie das Verfassen-Fenster. */
  standardkonto(){try{return (MX.prefs&&MX.prefs.defaultAccountId)||'';}catch(_e){return '';}}
};
/* Wie weit die Fristen-Vorwarnung reicht. Reihenfolge wie ueberall: zwingende Vorgabe des
   Bueros > eigene Wahl > freie Vorgabe > 7 Tage. Wird vom Fristen-Indikator (bueroFristUrgent)
   UND von der Tages-Sammelmeldung gelesen - vorher stand die 7 an beiden Stellen hart im Code. */
/* Zeitpunkt der Tages-Sammelmeldung. Reihenfolge wie ueberall: zwingende Vorgabe > eigene
   Wahl > ueberschreibbare Vorgabe > Standard. */
window.__digestModus=function(){
  const gut=v=>(v==='fixed'||v==='firstStart')?v:'';
  try{
    const vg=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('benachrichtigung.tagesmeldung');
    if(vg&&vg.zwingend&&gut(vg.wert))return gut(vg.wert);
    const eigen=gut(MX.prefs&&MX.prefs.digestMode);
    if(eigen)return eigen;
    if(vg&&gut(vg.wert))return gut(vg.wert);
  }catch(_e){}
  return 'firstStart';
};
window.__digestZeit=function(){
  const gut=v=>/^\d{2}:\d{2}$/.test(String(v||''))?String(v):'';
  try{
    const vg=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('benachrichtigung.tagesmeldungZeit');
    if(vg&&vg.zwingend&&gut(vg.wert))return gut(vg.wert);
    const eigen=gut(MX.prefs&&MX.prefs.digestTime);
    if(eigen)return eigen;
    if(vg&&gut(vg.wert))return gut(vg.wert);
  }catch(_e){}
  return '09:00';
};
window.__fristenVorlaufTage=function(){
  const zahl=v=>{const n=Number(v);return (n>=1&&n<=60)?Math.round(n):0;};
  try{
    const vg=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('benachrichtigung.fristenVorlauf');
    if(vg&&vg.zwingend){const z=zahl(vg.wert);if(z)return z;}
    const eigen=zahl(MX.prefs&&MX.prefs.fristenVorlauf);
    if(eigen)return eigen;
    if(vg){const z=zahl(vg.wert);if(z)return z;}
  }catch(_e){}
  return 7;
};
/* Darf das Buero eine Benachrichtigungsart verbindlich einschalten? Fuer Fristen ja - eine
   verpasste Widerspruchsfrist ist ein Haftungsrisiko, das nicht an einer persoenlichen
   Einstellung haengen soll. */
window.__benachrichtigungAn=function(schluessel,eigenerWert){
  try{
    const vg=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('benachrichtigung.'+schluessel);
    if(vg&&vg.zwingend)return vg.wert!==false;
    /* Keine eigene Wahl getroffen? Dann greift eine überschreibbare Vorgabe. */
    if(eigenerWert===undefined&&vg)return vg.wert!==false;
  }catch(_e){}
  return eigenerWert!==false;
};
window.__mxEvents={handle:mxHandleEvent,counts:()=>MXN.counts,sum:mxCountsSum,start:mxStartEvents,remind:mxReminderTick,reset(){MXR2.done={};try{localStorage.removeItem('mailx-remind-done')}catch(_e){}}};

/* ===== Einbettbare Einstellungs-Panels (Tier 1-3): persoenliche Einstellungen, Vorlagen,
   Eingangs-Regeln - gerendert in Hosts der Mail-Einstellungen (renderMailTab). ===== */
const MXP={host:null};
window.__mxPrefsPanel=async function(host){
  if(!host)return;
  MXP.host=host;
  host.innerHTML='<div class="mx-load">Einstellungen werden geladen …</div>';
  try{await loadAccounts()}catch(_e){}
  await loadPrefs(true);
  mxpRender();
};
function mxpRender(){
  const host=MXP.host;if(!host||!host.isConnected)return;
  const p=MX.prefs||{};
  const accOpts='<option value="">Automatisch (zuletzt genutztes Konto)</option>'+MX.accounts.map(a=>'<option value="'+eat(a.id)+'"'+(p.defaultAccountId===a.id?' selected':'')+'>'+esc(a.label||a.email||a.id)+'</option>').join('');
  host.innerHTML='<div class="mx-card mx-card-embed"><div class="mx-card-body"><div class="mx-grid2">'
    +'<div><label>Verzögerung zwischen „Senden" und tatsächlichem Versand (Eingreifen/Rückgängig möglich)</label><select id="mxpDelay">'+[[0,'Aus – sofort senden'],[5,'5 Sekunden'],[10,'10 Sekunden'],[15,'15 Sekunden'],[30,'30 Sekunden'],[60,'60 Sekunden']].map(x=>'<option value="'+x[0]+'"'+(Number(p.sendDelay)===x[0]?' selected':'')+'>'+x[1]+'</option>').join('')+'</select></div>'
    /* Das Auswahlfeld „Standard-Versandkonto" stand hier bis 27.08.2026 ein zweites Mal - die
       Wahl sitzt jetzt als Stern direkt in der Kontenliste oben, wo die Konten ohnehin
       verwaltet werden (Nutzerwunsch). Ein Feld weniger, dieselbe eine Wahrheit. */
    +'<div><label>Zitierstil bei Antworten</label><select id="mxpQuote"><option value="top"'+(p.quoteStyle!=='bottom'?' selected':'')+'>Antwort über dem Zitat (Standard)</option><option value="bottom"'+(p.quoteStyle==='bottom'?' selected':'')+'>Antwort unter dem Zitat</option></select></div>'
    +'<div><label>Signatur-Position bei Antworten</label><select id="mxpSigPos"><option value="above"'+(p.signaturePosition!=='below'?' selected':'')+'>Über dem Zitat (Standard)</option><option value="below"'+(p.signaturePosition==='below'?' selected':'')+'>Ganz unten (unter dem Zitat)</option></select></div>'
    +'<div><label>Standard-Bcc (stille Kopie an …)</label><input id="mxpBcc" value="'+eat(p.defaultBcc||'')+'" placeholder="archiv@buero.de"></div>'
    +'<div style="display:flex;flex-direction:column;gap:6px;justify-content:flex-end;padding-bottom:2px">'
    +'<label style="font-size:12.5px;display:flex;gap:7px;align-items:center"><input type="checkbox" id="mxpAttWarn"'+(p.attachmentWarning!==false?' checked':'')+' style="width:auto"> Warnen, wenn vom Anhang die Rede ist, aber keiner anhängt</label>'
    +'<label style="font-size:12.5px;display:flex;gap:7px;align-items:center"><input type="checkbox" id="mxpExtWarn"'+(p.externalWarning?' checked':'')+' style="width:auto"> Vor Versand an fremde Domains warnen</label>'
    +'<label style="font-size:12.5px;display:flex;gap:7px;align-items:center"><input type="checkbox" id="mxpDoku"'+(p.archiveToDoku?' checked':'')+' style="width:auto"> Falldokumentation beim Verfassen automatisch vorschlagen (aktiver Fall)</label>'
    +'</div>'
    +'<div class="wide"><label>Meine Signatur</label>'
      +mxSigEditorHTML('mxpSig',p.personalSignature||'')
      +'<p class="mx-hint" style="margin:4px 0 0">Steht unter Mails aus jedem Konto, das auf „persönliche Signatur" eingestellt ist – die Wahl treffen Sie beim jeweiligen Konto.</p>'
    +'</div>'
    +'</div>'
    +'</div>'
    /* 29.08.2026: In der Fusszeile stand „Gilt nur für Sie." - seit die Karte ihre Reichweite als
       Marke neben dem Titel traegt, sagte diese Zeile dasselbe ein zweites Mal, und zwar an der
       schlechtestmoeglichen Stelle: direkt neben „Speichern", wo sie sich wie eine Eigenschaft des
       Knopfes las (Nutzerrueckfrage „was meint das?"). Die Fusszeile traegt jetzt nur den Knopf. */
    +'<div class="mx-card-foot"><span class="mx-hint">Speichert die Felder dieser Karte – von der Sendeverzögerung bis zur Signatur.</span><span class="sp"></span><button type="button" class="mx-btn pri" onclick="window.__mxP.save()">Speichern</button></div>'
    /* Die Benachrichtigungen haben seit 27.08.2026 einen eigenen Bereich (Einstellungen >
       Benachrichtigungen) - dort mit Buero-/Rollen-/Personen-Vorgaben. Hier standen sie ein
       zweites Mal, auf denselben Werten: eine Dublette, die auseinanderlaufen kann.
       Was blieb, war bis 28.08. eine Sackgasse: eine H4-Ueberschrift „Benachrichtigungen" mit
       einem Satz Fliesstext, der auf den Bereich ZEIGTE, ohne hinzufuehren - und das UEBER der
       Speichern-Fusszeile, also an einer Stelle, die wie ein Formularteil aussah. Genau das ist
       sie nicht: __mxP.save() schickt die Benachrichtigungswerte bewusst NICHT mit (siehe dort).
       Jetzt eine Zeile UNTER der Fusszeile, mit dem Sprungknopf, den die Anwendung auch sonst
       fuer Querverweise nutzt („Zur Datenadministration →"). Sie nennt ausserdem, was dort fuer
       Mail zu holen ist - „Neue E-Mail" (benachrichtigung.mail) findet sonst niemand, der sie
       zuerst in den Mail-Einstellungen sucht. */
    /* Der Knopf nur online: Diese Karte wird AUCH im Lokal-Modus gezeichnet - der
       Seitenleisten-Eintrag „Mail-Einstellungen" haengt nur an Rechten, nicht am Modus (siehe
       mail-settings-shortcut: „in beiden Modi sichtbar"), und openMailSettingsOnly leitet dort
       nicht um. Seit dem Standard-Umbau (30.08.) oeffnet openEinstellungenApp zwar auch lokal -
       der BEREICH „Benachrichtigungen" ist aber online-only (kein lokal:-Flag in EIN_NAV), der
       Sprung endete lokal im Herkunft-Fallback. Ein Knopf, der woanders landet als beschriftet,
       ist genau die Sackgasse, gegen die dieser Verweis gebaut wurde -
       deshalb steht dort der Satz, der im Lokal-Modus wahr ist, und kein Knopf.
       (Im adversarialen Durchgang vom 28.08. gefunden und selbst nachgelesen.) */
    +'<div class="mx-verweis">'
    +'<span class="mx-verweis-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.7 21a2 2 0 0 1-3.4 0"></path></svg></span>'
    /* Der Zielbereich „Benachrichtigungen" ist seit dem Demo-Vollausbau auch in der
       Vorführung sichtbar - der Sprungknopf führt dort also nicht mehr ins Leere. */
    +(window.__wieOnline()
      ?'<span>Ob und wann sich die Anwendung meldet – <strong>Neue E-Mail</strong>, Fristen, Termine, Aufgaben und die Tagesmeldung – steht im eigenen Bereich. Dort gelten auch die Vorgaben des Büros.</span>'
       +'<button type="button" class="mx-btn" onclick="window.__mxP.zuBenachrichtigungen()">Zu den Benachrichtigungen →</button>'
      :'<span>Ob und wann sich die Anwendung meldet – <strong>Neue E-Mail</strong>, Fristen, Termine, Aufgaben und die Tagesmeldung – stellen Sie im Online-Modus unter „Benachrichtigungen" ein.</span>')
    +'</div></div>';
}
/* mxNotifyPermHTML, __mxP.digestMode und __mxP.askPerm sind mit dem Benachrichtigungs-Block
   entfallen - die Berechtigungsfrage stellt jetzt der eigene Bereich (einSystemhinweisHTML). */
window.__mxP={
  /* Querverweis aus der Mail-Karte in den eigenen Benachrichtigungs-Bereich. Steht das
     Einstellungsmenue schon offen (der Regelfall - die Mail-Karte wird darin eingebettet),
     genuegt der Sprung darin; sonst wird das Menue an dieser Stelle geoeffnet. Fehlt beides
     (Lokal-Modus ohne Online-Menue), passiert nichts - der erklaerende Satz daneben steht
     unabhaengig vom Knopf und bleibt lesbar. */
  zuBenachrichtigungen(){
    try{
      if(document.querySelector('.set-app')&&window.__einSpringe)window.__einSpringe('benachrichtigung');
      else if(window.openEinstellungenApp)window.openEinstellungenApp('benachrichtigung');
    }catch(_e){}
  },
  async save(){
    const host=MXP.host;if(!host)return;
    const v=id=>{const n=host.querySelector('#'+id);return n?n.value:undefined};
    const chk=id=>{const n=host.querySelector('#'+id);return !!(n&&n.checked)};
    const prefs={
      sendDelay:Number(v('mxpDelay'))||0,
      quoteStyle:v('mxpQuote')||'top',
      signaturePosition:v('mxpSigPos')||'above',
      defaultBcc:v('mxpBcc')||'',
      attachmentWarning:chk('mxpAttWarn'),
      externalWarning:chk('mxpExtWarn'),
      archiveToDoku:chk('mxpDoku'),
      personalSignature:window.__mxSig.read('mxpSig')
      /* Benachrichtigungen und Tagesmeldung stehen im eigenen Bereich und werden hier NICHT
         mitgeschickt - der PUT aendert seit 27.08. nur die uebergebenen Schluessel. */
    };
    try{
      const resp=await jpost('/api/mailbox/prefs',{prefs},'PUT');
      MX.prefs=(resp&&resp.prefs)||prefs;
      toast('Persönliche E-Mail-Einstellungen gespeichert.');
      mxpRender();
    }catch(e){toast(e.message)}
  }
};

const MXT={host:null,edit:null};
window.__mxTemplatesPanel=async function(host){
  if(!host)return;
  MXT.host=host;MXT.edit=null;
  host.innerHTML='<div class="mx-load">Vorlagen werden geladen …</div>';
  await loadTemplates(true);
  mxtRender();
};
function mxtRender(){
  const host=MXT.host;if(!host||!host.isConnected)return;
  const uid=(window.__currentUser&&window.__currentUser.id)!=null?window.__currentUser.id:null;
  if(MXT.edit){
    const t=MXT.edit;
    host.innerHTML='<div class="mx-card mx-card-embed"><div class="mx-card-head"><h3>'+(t.id?'Vorlage bearbeiten':'Neue Vorlage')+'</h3></div>'
      +'<div class="mx-card-body"><div class="mx-grid2">'
      +'<div><label>Name</label><input id="mxtName" value="'+eat(t.name||'')+'" placeholder="z. B. Bescheid-Eingang bestätigen"></div>'
      +'<div><label>Sichtbarkeit</label><span class="mx-seg"><button type="button" class="'+(t.visibility==='public'?'':'act')+'" onclick="window.__mxT.vis(\'private\')">Privat</button><button type="button" class="'+(t.visibility==='public'?'act':'')+'" onclick="window.__mxT.vis(\'public\')">Büroweit</button></span></div>'
      +'<div class="wide"><label>Betreff</label><input id="mxtSubject" value="'+eat(t.subject||'')+'" placeholder="Ihr Schreiben vom [DATUM]"></div>'
      +'<div class="wide"><label>Text</label><textarea id="mxtBody" rows="7" style="width:100%;resize:vertical;border:1px solid var(--line);border-radius:8px;padding:6px 9px;font-size:13px;font-family:inherit">'+esc(t.body||'')+'</textarea></div>'
      +'<div class="wide mx-hint">Platzhalter (werden beim Einfügen aus dem aktiven Fall gefüllt): [NAME], [VORNAME], [NACHNAME], [AKTENZEICHEN], [GEBURTSDATUM], [ANSCHRIFT], [DATUM]</div>'
      +'</div></div>'
      +'<div class="mx-card-foot"><button type="button" class="mx-btn" onclick="window.__mxT.cancel()">Abbrechen</button><span class="sp"></span><button type="button" class="mx-btn pri" onclick="window.__mxT.save()">Speichern</button></div></div>';
    return;
  }
  const list=MX.templates||[];
  const rows=list.map(t=>{
    const canEdit=(t.ownerUserId===uid||uid==null||(window.__currentUser&&window.__currentUser.isAdmin));
    return '<div class="mx-accrow"><div class="info"><b>'+esc(t.name)+'</b><span>'+esc(String(t.subject||'').slice(0,70))+'</span></div>'
    +'<span class="mx-tag">'+(t.__builtin?'Standard':(t.visibility==='public'?'büroweit':'privat'))+'</span>'
    +(t.__builtin
      ? '<button type="button" class="mx-ib" title="Als bearbeitbare, büroweite Vorlage kopieren" onclick="window.__mxT.copy(\''+eat(t.id)+'\')">'+ic('plus')+'</button>'
      : (canEdit?'<button type="button" class="mx-ib" title="Bearbeiten" onclick="window.__mxT.edit(\''+eat(t.id)+'\')">'+ic('pen')+'</button><button type="button" class="mx-ib" title="Löschen" onclick="window.__mxT.del(\''+eat(t.id)+'\')">'+ic('trash')+'</button>':''))
    +'</div>';
  }).join('');
  host.innerHTML='<div class="mx-card mx-card-embed"><div class="mx-card-head"><h3>Vorlagen</h3><button type="button" class="mx-btn pri" onclick="window.__mxT.add()">'+ic('plus')+'Neue Vorlage</button></div>'
    +'<div class="mx-card-body">'+(rows||'<div class="mx-empty">Noch keine Vorlagen. Lege mit „Neue Vorlage" wiederkehrende Schreiben an – im Verfassen-Fenster per Vorlagen-Knopf einfügbar.</div>')+'</div></div>';
}
/* Büroweite Echtzeit im Postfach: Vorlagen/Regeln-Änderungen anderer Nutzer frischen den
   Client-Cache auf; geänderte Fall-Zuordnungen (office_json mailx_case_links) landen live in
   Liste und Lesebereich. */
document.addEventListener('betreuung:office-event',function(ev){
  try{
    const d=(ev&&ev.detail)||{};
    if(d.area==='mail'&&/^\/(templates|rules)(\/|$)/.test(String((d.payload&&d.payload.path)||''))){
      loadTemplates().catch(function(){});
    }else if(d.area==='officeJson'&&String((d.payload&&d.payload.path)||'').indexOf('mailx_case_links')>=0){
      if(typeof mxLoadCaseLinks==='function')mxLoadCaseLinks();
    }
  }catch(_e){}
});
window.__mxT={
  add(){MXT.edit={id:'',name:'',subject:'',body:'',visibility:'public'};mxtRender()},
  copy(id){const t=(MX.templates||[]).find(x=>x.id===id);if(!t)return;MXT.edit={id:'',name:(t.name||'Vorlage')+' (Kopie)',subject:t.subject||'',body:t.body||'',visibility:'public'};mxtRender()},
  edit(id){const t=(MX.templates||[]).find(x=>x.id===id);if(t&&!t.__builtin){MXT.edit=Object.assign({},t);mxtRender()}},
  vis(v){if(!MXT.edit)return;this.collect();MXT.edit.visibility=v;mxtRender()},
  collect(){
    const host=MXT.host;if(!host||!MXT.edit)return;
    const v=id=>{const n=host.querySelector('#'+id);return n?n.value:undefined};
    if(v('mxtName')!==undefined)MXT.edit.name=v('mxtName');
    if(v('mxtSubject')!==undefined)MXT.edit.subject=v('mxtSubject');
    if(v('mxtBody')!==undefined)MXT.edit.body=v('mxtBody');
  },
  cancel(){MXT.edit=null;mxtRender()},
  async save(){
    this.collect();
    const t=MXT.edit;if(!t)return;
    if(t.id&&String(t.id).indexOf('builtin:')===0)t.id='';
    if(!String(t.name||'').trim()){toast('Bitte einen Namen angeben.');return}
    try{
      if(t.id)await jpost('/api/mailbox/templates/'+encodeURIComponent(t.id),{name:t.name,subject:t.subject,body:t.body,visibility:t.visibility},'PUT');
      else await jpost('/api/mailbox/templates',{name:t.name,subject:t.subject,body:t.body,visibility:t.visibility});
      toast('Vorlage gespeichert.');
      MXT.edit=null;
      await loadTemplates(true);
      mxtRender();
    }catch(e){toast(e.message)}
  },
  async del(id){
    if(!confirm('Vorlage wirklich löschen?'))return;
    try{await api('/api/mailbox/templates/'+encodeURIComponent(id),{method:'DELETE'});await loadTemplates(true);mxtRender();toast('Vorlage gelöscht.')}
    catch(e){toast(e.message)}
  }
};

const MXR={host:null,edit:null,rules:null};
window.__mxRulesPanel=async function(host){
  if(!host)return;
  MXR.host=host;MXR.edit=null;
  host.innerHTML='<div class="mx-load">Regeln werden geladen …</div>';
  try{await loadAccounts()}catch(_e){}
  try{MXR.rules=(((await api('/api/mailbox/rules'))||{}).rules)||[]}catch(_e){MXR.rules=[]}
  mxrRender();
};
function mxrRuleText(r){
  const f={from:'Absender',to:'Empfänger',subject:'Betreff'}[r.matchField]||r.matchField;
  const o={contains:'enthält',equals:'ist genau',domain:'hat Domain'}[r.matchOp]||r.matchOp;
  const act=r.action==='move'?('→ verschieben nach „'+(r.actionTarget||'?')+'"'):(r.action==='markRead'?'→ als gelesen markieren':'→ mit Stern markieren');
  const acc=r.accountId?((accById(r.accountId)||{}).label||'Konto'):'alle Konten';
  return 'Wenn '+f+' '+o+' „'+(r.matchValue||'')+'" '+act+' · '+acc;
}
function mxrRender(){
  const host=MXR.host;if(!host||!host.isConnected)return;
  if(MXR.edit){
    const r=MXR.edit;
    const accOpts='<option value="">Alle Konten</option>'+MX.accounts.map(a=>'<option value="'+eat(a.id)+'"'+(r.accountId===a.id?' selected':'')+'>'+esc(a.label||a.email||a.id)+'</option>').join('');
    host.innerHTML='<div class="mx-card mx-card-embed"><div class="mx-card-head"><h3>'+(r.id?'Regel bearbeiten':'Neue Regel')+'</h3></div>'
      +'<div class="mx-card-body"><div class="mx-grid2">'
      +'<div><label>Konto</label><select id="mxrAcc">'+accOpts+'</select></div>'
      +'<div><label>Sichtbarkeit</label><span class="mx-seg"><button type="button" class="'+(r.visibility==='public'?'':'act')+'" onclick="window.__mxR.vis(\'private\')">Privat</button><button type="button" class="'+(r.visibility==='public'?'act':'')+'" onclick="window.__mxR.vis(\'public\')">Büroweit</button></span></div>'
      +'<div><label>Feld</label><select id="mxrField"><option value="from"'+(r.matchField!=='to'&&r.matchField!=='subject'?' selected':'')+'>Absender</option><option value="to"'+(r.matchField==='to'?' selected':'')+'>Empfänger</option><option value="subject"'+(r.matchField==='subject'?' selected':'')+'>Betreff</option></select></div>'
      +'<div><label>Bedingung</label><select id="mxrOp"><option value="contains"'+(r.matchOp!=='equals'&&r.matchOp!=='domain'?' selected':'')+'>enthält</option><option value="equals"'+(r.matchOp==='equals'?' selected':'')+'>ist genau</option><option value="domain"'+(r.matchOp==='domain'?' selected':'')+'>Absender-Domain ist</option></select></div>'
      +'<div class="wide"><label>Suchwert</label><input id="mxrValue" value="'+eat(r.matchValue||'')+'" placeholder="z. B. justiz.de oder Rechnung"></div>'
      +'<div><label>Aktion</label><select id="mxrAction" onchange="window.__mxR.actionChanged(this.value)"><option value="move"'+(r.action!=='markRead'&&r.action!=='flag'?' selected':'')+'>In Ordner verschieben</option><option value="markRead"'+(r.action==='markRead'?' selected':'')+'>Als gelesen markieren</option><option value="flag"'+(r.action==='flag'?' selected':'')+'>Mit Stern markieren</option></select></div>'
      +'<div id="mxrTargetWrap" style="'+(r.action==='markRead'||r.action==='flag'?'display:none':'')+'"><label>Zielordner (Name/Pfad)</label><input id="mxrTarget" value="'+eat(r.actionTarget||'')+'" placeholder="z. B. Gericht"></div>'
      +'<div class="wide"><label style="font-size:12.5px;display:flex;gap:7px;align-items:center"><input type="checkbox" id="mxrEnabled"'+(r.enabled!==false?' checked':'')+' style="width:auto"> Regel aktiv</label></div>'
      +'</div></div>'
      +'<div class="mx-card-foot"><button type="button" class="mx-btn" onclick="window.__mxR.cancel()">Abbrechen</button><span class="sp"></span><button type="button" class="mx-btn pri" onclick="window.__mxR.save()">Speichern</button></div></div>';
    return;
  }
  const uid=(window.__currentUser&&window.__currentUser.id)!=null?window.__currentUser.id:null;
  const rows=(MXR.rules||[]).map(r=>'<div class="mx-accrow"'+(r.enabled?'':' style="opacity:.55"')+'><div class="info"><b>'+esc(mxrRuleText(r))+'</b><span>'+(r.enabled?'aktiv':'deaktiviert')+' · '+(r.visibility==='public'?'büroweit':'privat')+'</span></div>'
    +((r.ownerUserId===uid||uid==null||(window.__currentUser&&window.__currentUser.isAdmin))?'<button type="button" class="mx-ib" title="Bearbeiten" onclick="window.__mxR.edit(\''+eat(r.id)+'\')">'+ic('pen')+'</button><button type="button" class="mx-ib" title="Löschen" onclick="window.__mxR.del(\''+eat(r.id)+'\')">'+ic('trash')+'</button>':'')
    +'</div>').join('');
  host.innerHTML='<div class="mx-card mx-card-embed"><div class="mx-card-head"><h3>Regeln</h3><button type="button" class="mx-btn pri" onclick="window.__mxR.add()">'+ic('plus')+'Neue Regel</button></div>'
    +'<div class="mx-card-body">'+(rows||'<div class="mx-empty">Noch keine Regeln. Regeln wirken serverseitig auf NEU eingehende Mails im Posteingang – z. B. „Absender-Domain justiz.de → in Ordner Gericht verschieben".</div>')+'</div></div>';
}
window.__mxR={
  add(){MXR.edit={id:'',accountId:'',visibility:'private',matchField:'from',matchOp:'contains',matchValue:'',action:'move',actionTarget:'',enabled:true};mxrRender()},
  edit(id){const r=(MXR.rules||[]).find(x=>x.id===id);if(r){MXR.edit=Object.assign({},r);mxrRender()}},
  vis(v){if(!MXR.edit)return;this.collect();MXR.edit.visibility=v;mxrRender()},
  actionChanged(v){const w=MXR.host&&MXR.host.querySelector('#mxrTargetWrap');if(w)w.style.display=(v==='move')?'':'none'},
  collect(){
    const host=MXR.host;if(!host||!MXR.edit)return;
    const v=id=>{const n=host.querySelector('#'+id);return n?n.value:undefined};
    const chk=id=>{const n=host.querySelector('#'+id);return n?!!n.checked:undefined};
    const e=MXR.edit;
    if(v('mxrAcc')!==undefined)e.accountId=v('mxrAcc');
    if(v('mxrField')!==undefined)e.matchField=v('mxrField');
    if(v('mxrOp')!==undefined)e.matchOp=v('mxrOp');
    if(v('mxrValue')!==undefined)e.matchValue=v('mxrValue');
    if(v('mxrAction')!==undefined)e.action=v('mxrAction');
    if(v('mxrTarget')!==undefined)e.actionTarget=v('mxrTarget');
    if(chk('mxrEnabled')!==undefined)e.enabled=chk('mxrEnabled');
  },
  cancel(){MXR.edit=null;mxrRender()},
  async save(){
    this.collect();
    const r=MXR.edit;if(!r)return;
    if(!String(r.matchValue||'').trim()){toast('Bitte einen Suchwert angeben.');return}
    if(r.action==='move'&&!String(r.actionTarget||'').trim()){toast('Bitte einen Zielordner angeben.');return}
    const payload={accountId:r.accountId,visibility:r.visibility,matchField:r.matchField,matchOp:r.matchOp,matchValue:r.matchValue,action:r.action,actionTarget:r.actionTarget,enabled:r.enabled};
    try{
      if(r.id)await jpost('/api/mailbox/rules/'+encodeURIComponent(r.id),payload,'PUT');
      else await jpost('/api/mailbox/rules',payload);
      toast('Regel gespeichert.');
      MXR.edit=null;
      MXR.rules=(((await api('/api/mailbox/rules'))||{}).rules)||[];
      mxrRender();
    }catch(e){toast(e.message)}
  },
  async del(id){
    if(!confirm('Regel wirklich löschen?'))return;
    try{await api('/api/mailbox/rules/'+encodeURIComponent(id),{method:'DELETE'});MXR.rules=(((await api('/api/mailbox/rules'))||{}).rules)||[];mxrRender();toast('Regel gelöscht.')}
    catch(e){toast(e.message)}
  }
};

/* =============================== Sidebar-Eintrag =============================== */
/* Aufklappbarer Mail-Eintrag (Nutzerwunsch, wie Kalender/Aufgaben): zeigt die 5 letzten Mails des
   gemeinsamen Posteingangs; Klick auf eine Mail öffnet das externe Lese-Fenster (openReadPopout). */
function mxMiniInjectCSS(){
  if(document.getElementById('mailmini-style-v1'))return;
  const st=document.createElement('style');st.id='mailmini-style-v1';
  st.textContent='.mailmini-body{padding:6px 7px!important}'
    +'.mailmini-foot{margin-top:5px}'
    +'.mailmini-openall{width:100%;background:#ffffff14;border:1px solid #ffffff2f;color:#dbe7f0;border-radius:6px;padding:5px 8px;font-size:11.5px;cursor:pointer;text-align:center}'
    +'.mailmini-openall:hover{background:#ffffff26}'
    +'.mailmini-row{border:1px solid #ffffff1f;border-radius:6px;padding:5px 7px;margin:3px 0;cursor:pointer;background:#ffffff0d}'
    +'.mailmini-row:hover{background:#ffffff24}'
    +'.mailmini-row:focus-visible{outline:2px solid #7fb2e0;outline-offset:1px}'
    +'.mailmini-row-top{display:flex;justify-content:space-between;gap:6px;align-items:baseline}'
    +'.mailmini-from{font-size:11.5px;font-weight:600;color:#e7eff6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    +'.mailmini-when{font-size:10px;color:#9fb4c4;flex:0 0 auto}'
    +'.mailmini-subj{font-size:11px;color:#c0cfdb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}'
    +'.mailmini-row.mailmini-unread{border-color:#ffffff45}'
    +'.mailmini-unread .mailmini-from{color:#fff}'
    +'.mailmini-unread .mailmini-from::before{content:"\\2022";color:#7fb2e0;margin-right:7px}'
    +'.mailmini-empty{color:#9fb4c4;font-size:11.5px;padding:5px 4px}';
  (document.head||document.documentElement).appendChild(st);
}
/* Uhrzeit, wenn die Mail von heute ist – sonst Datum (Nutzerwunsch). */
function mxMiniWhen(dateStr){
  const d=new Date(dateStr);if(isNaN(d.getTime()))return '';
  const n=new Date();
  if(d.getFullYear()===n.getFullYear()&&d.getMonth()===n.getMonth()&&d.getDate()===n.getDate())
    return d.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
  return d.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'2-digit'});
}
function mxMiniHTML(msgs,err){
  const foot='<div class="mailmini-foot"><button type="button" class="mailmini-openall" onclick="event.preventDefault();event.stopPropagation();window.openMailApp()">Posteingang öffnen</button></div>';
  if(err)return '<div class="mailmini-empty">Postfach konnte nicht geladen werden.</div>'+foot;
  if(!msgs.length)return '<div class="mailmini-empty">Keine E-Mails im Posteingang.</div>'+foot;
  const rows=msgs.map((m,i)=>{
    const from=(m.from&&(m.from.name||m.from.address))||'(unbekannt)';
    const unread=(m.seen===false);
    return '<div class="mailmini-row'+(unread?' mailmini-unread':'')+'" role="button" tabindex="0" title="Im externen Fenster öffnen"'
      +' onclick="event.preventDefault();event.stopPropagation();window.__mxMiniOpen('+i+')"'
      +' onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();event.stopPropagation();window.__mxMiniOpen('+i+')}">'
      +'<div class="mailmini-row-top"><span class="mailmini-from">'+esc(from)+'</span><span class="mailmini-when">'+esc(mxMiniWhen(m.date))+'</span></div>'
      +'<div class="mailmini-subj">'+esc(m.subject||'(ohne Betreff)')+'</div>'
      +'</div>';
  }).join('');
  return rows+foot;
}
let mxMiniBusy=false;
async function renderMailMini(){
  const bodies=document.querySelectorAll('[data-mailx-body]');
  if(!bodies.length||mxMiniBusy)return;
  mxMiniBusy=true;
  bodies.forEach(b=>{if(!b.innerHTML)b.innerHTML='<div class="mailmini-empty">Lädt…</div>'});
  let msgs=[],err=false;
  try{
    if(!MX.accounts||!MX.accounts.length){try{await loadAccounts()}catch(_e){}}
    const accs=MX.accounts||[];
    if(!accs.length){bodies.forEach(b=>{b.innerHTML='<div class="mailmini-empty">Kein Postfach eingerichtet.</div><div class="mailmini-foot"><button type="button" class="mailmini-openall" onclick="event.preventDefault();event.stopPropagation();window.openMailApp()">Postfach einrichten</button></div>'});mxMiniBusy=false;return;}
    const parts=await Promise.all(accs.map(async a=>{
      const inbox=(foldersOf(a.id).find(f=>f.specialUse==='\\Inbox')||{path:a.kind==='microsoft'?'inbox':'INBOX'});
      try{const d=await api('/api/mailbox/accounts/'+encodeURIComponent(a.id)+'/messages?folder='+encodeURIComponent(inbox.path)+'&offset=0&limit=5');
        return (d.messages||[]).map(m=>Object.assign({__acc:a.id,__folder:inbox.path},m));
      }catch(_e){return []}
    }));
    parts.forEach(list=>list.forEach(m=>msgs.push(m)));
    msgs.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    msgs=msgs.slice(0,5);
  }catch(_e){err=true}
  window.__mxMiniMsgs=msgs;
  const html=mxMiniHTML(msgs,err);
  bodies.forEach(b=>{b.innerHTML=html});
  mxMiniBusy=false;
}
window.__mxMiniRender=function(){try{renderMailMini()}catch(_e){}};
window.__mxLatestInbox=async function(limit){
  limit=limit||6;
  try{
    if(!MX.accounts||!MX.accounts.length){try{await loadAccounts()}catch(_e){}}
    const accs=MX.accounts||[];if(!accs.length)return [];
    const parts=await Promise.all(accs.map(async a=>{
      if(!foldersOf(a.id).length){try{await loadFolders(a.id,true)}catch(_e){}} const inbox=(foldersOf(a.id).find(f=>/inbox/i.test(f.specialUse||f.path||''))||{path:a.kind==='microsoft'?'inbox':'INBOX'});
      try{const d=await api('/api/mailbox/accounts/'+encodeURIComponent(a.id)+'/messages?folder='+encodeURIComponent(inbox.path)+'&offset=0&limit='+limit);return (d.messages||[]).map(m=>Object.assign({__acc:a.id,__folder:inbox.path},m));}catch(_e){return []}
    }));
    const msgs=[];parts.forEach(list=>list.forEach(m=>msgs.push(m)));
    msgs.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    return msgs.slice(0,limit);
  }catch(_e){return [];}
};
/* Kompakter Startseiten-Tagesüberblick: büroweit ist der vom Mail-Pushkanal gelieferte
   Gesamtstand maßgeblich. Für „Dieser Fall“ werden ungelesene Nachrichten berücksichtigt, die
   bereits dem Fall zugeordnet sind oder deren Absender eindeutig zu einem Fallkontakt passt. */
window.__mxOverviewUnreadCount=async function(caseId){
  const wanted=String(caseId||'');
  if(!wanted)return mxCountsSum();
  const msgs=await window.__mxLatestInbox(100);
  return msgs.filter(m=>{
    if(!m||m.seen!==false)return false;
    const filed=mxFiledCase(m);
    const matched=mxMatchCase(m.from&&m.from.address);
    const linked=(filed&&filed.caseId)||(matched&&matched.caseId)||'';
    return String(linked)===wanted;
  }).length;
};
window.__mxOpenMsg=function(acc,folder,uid){
  const po=openReadPopout(null); /* synchron im Klick-Stack (Popup-Blocker); Body folgt asynchron */
  if(!po)return null;
  (async()=>{
    let m={__acc:acc,__folder:folder,uid:uid};
    try{
      const d=await api('/api/mailbox/accounts/'+encodeURIComponent(acc)+'/message?folder='+encodeURIComponent(folder||'INBOX')+'&uid='+encodeURIComponent(uid));
      m=(d&&d.message)||{};m.__acc=acc;m.__folder=folder;
      if(m.html){const b=blockRemoteImages(m.html);m.__htmlShown=b.html;m.__blocked=b.blocked;m.__htmlRaw=m.html}
    }catch(e){try{toast(e.message)}catch(_e){}}
    if(!m||!m.uid){try{rpCloseWin(po)}catch(_e){}return}
    if(po.w&&!po.w.closed)mxReadPopFill(po,m);
  })();
  return po;
};
window.__mxMiniOpen=function(i){
  const row=(window.__mxMiniMsgs||[])[i];if(!row)return;
  const po=openReadPopout(null); /* synchron im Klick-Stack (Popup-Blocker); Body folgt asynchron */
  if(!po)return;
  (async()=>{
    let m=row;
    try{
      const d=await api('/api/mailbox/accounts/'+encodeURIComponent(row.__acc)+'/message?folder='+encodeURIComponent(row.__folder)+'&uid='+encodeURIComponent(row.uid));
      m=(d&&d.message)||{};m.__acc=row.__acc;m.__folder=row.__folder;
      if(m.html){const b=blockRemoteImages(m.html);m.__htmlShown=b.html;m.__blocked=b.blocked;m.__htmlRaw=m.html}
    }catch(e){try{toast(e.message)}catch(_e){}}
    if(!m||!m.uid){try{rpCloseWin(po)}catch(_e){}return}
    if(po.w&&!po.w.closed)mxReadPopFill(po,m);
  })();
};
function mailTriggerHTML(){
  /* Innere Bedienelemente als role=button-Spans mit preventDefault, damit ein Klick auf sie das
     <details> NICHT auf-/zuklappt (der Summary-Klick wäre sonst die Default-Aktion). */
  const OPENIC='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"></path><path d="M10 14 21 3"></path><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path></svg>';
  const mini=(title,fn,icon)=>'<span class="mx-nav-mini" role="button" tabindex="0" title="'+title+'"'
    +' onclick="event.preventDefault();event.stopPropagation();'+fn+'()"'
    +' onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();event.stopPropagation();'+fn+'()}">'+icon+'</span>';
  return '<details class="ai-direct-menu no-print mailx-menu" data-mailx-menu ontoggle="if(this.open&&window.__mxMiniRender)window.__mxMiniRender()">'
    +'<summary><span class="nav-icon-svg">'+ic('mail')+'</span><span>E-Mail</span><span class="disclosure-arrow">▸</span>'
    +'<span style="display:flex;align-items:center;gap:5px;margin-left:auto">'
    +mini('E-Mail-Modul öffnen','window.openMailApp',OPENIC)
    +mini('Neue E-Mail verfassen','window.__mxQuickCompose',ic('pen'))
    +mini('Synchronisation anstoßen – Postfächer jetzt abrufen','window.__mxQuickSync',ic('refresh'))
    +'<span class="ai-status-indicator" data-mailx-count title="Keine ungelesenen E-Mails">•</span>'
    +'</span></summary>'
    +'<div class="ai-direct-body mailmini-body" data-mailx-body></div>'
    +'</details>';
}
function installMailMenu(){
  mxMiniInjectCSS();
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-mailx-menu]'))return;
    /* Endposition (zwischen Fristen und Adressbuch) setzt der zentrale Sidebar-reorder ueber den
       ORDER-Eintrag 'mailx'; die Einfuegestelle hier ist nur der Start-/Fallback-Platz. */
    const fr=box.querySelector('[data-fristen-menu]');
    if(fr)fr.insertAdjacentHTML('afterend',mailTriggerHTML());
    else box.insertAdjacentHTML('beforeend',mailTriggerHTML());
  });
  mxUpdateNavBadge();
}
window.addEventListener('appLoginReady',(e)=>{
  /* Online mit Server; im Außendienst liefert der Snapshot die /api/mailbox-Antworten offline.
     Demo (Nutzerentscheid 30.08.): Online ist die Grundlage - die E-Mail-Karte gehört in die
     Seitenleiste, die Attrappe (MX.demo) beantwortet ihre Abrufe. */
  if(window.__adSnapshotId){installMailMenu();mxStartEvents();mxStartReminders();return;}
  if(!e.detail||(e.detail.mode!=='online'&&e.detail.demo!==true))return;
  installMailMenu();
  mxStartEvents();
  mxStartReminders();
});
if(window.__adSnapshotId)setTimeout(function(){installMailMenu();mxStartEvents();mxStartReminders();},0);

/* Fuer Node-Tests (reine Funktionen ohne DOM-Bezug) */
window.__mxTest={sortFolders,blockRemoteImages,parseAddrList,joinAddrList,fmtSize,reSubject,folderDisplayName,isMailAddr,mxNavBadgeState,mailTriggerHTML,mxFillPlaceholders,mxSigBlock,mxMatchCase,mxCaseBarHTML,mxThreadKey,mxMsgLabels,mxLabelName,mxVisibleMessages,mxMsgRowHTML,mxSigToHtml,mxSigBlock,mxSigEditorHTML,mxDefaultReminder};
})();
