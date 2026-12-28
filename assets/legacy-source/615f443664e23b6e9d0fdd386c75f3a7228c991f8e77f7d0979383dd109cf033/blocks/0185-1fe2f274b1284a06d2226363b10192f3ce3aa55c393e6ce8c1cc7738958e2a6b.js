
(function(){
'use strict';
/* Nutzerwunsch: Büroorganisation war das einzige Sidebar-Hauptmenü ohne Indikator. Sinnvollster,
   handlungsrelevanter Wert ist der POSTEINGANG-Rückstand: noch nicht "verarbeitete" Eingangs-
   dokumente (analog zum Aufgaben-Überfällig-Zähler = "hier wartet Arbeit"). Online per einmaligem
   /api/inbox-Abruf, lokal aus bueroLocal.inboxDocuments. Bewusst KEIN Fetch bei jedem Klick (anders
   als der rein DOM-basierte Gruppen-Refresher oben) - nur Intervall (90s), Login, Tab-Fokus und ein
   von der Posteingang-Logik ausgelöster Sofort-Refresh (window.__refreshBueroIndicator). */
// Eine offene Frist gilt als DRINGEND, wenn sie überfällig oder in <=7 Tagen fällig ist (erledigte/
// mit Widerspruch abgeschlossene zählen nicht). Solche Fristen dominieren den Indikator (rot),
// weil eine verpasste Widerspruchsfrist ein Haftungsrisiko ist.
function bueroFristUrgent(f){
  if(!f||!f.type||f.status==='erledigt'||f.status==='widerspruch_eingelegt')return false;
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(f.dueDate||'');if(!m)return false;
  const today=new Date();today.setHours(0,0,0,0);
  const due=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
  /* Vorlauf konfigurierbar (Einstellungen > Benachrichtigungen); Standard bleibt 7 Tage. */
  var vorlauf=7;try{if(typeof window.__fristenVorlaufTage==='function')vorlauf=window.__fristenVorlaufTage();}catch(_e){}
  return Math.round((due-today)/86400000)<=vorlauf;
}
async function bueroInboxDocs(){
  try{
    if(window.isBueroLocalMode&&window.isBueroLocalMode()){
      const L=window.loadBueroLocal?window.loadBueroLocal():(window.bueroLocal||{});
      return Array.isArray(L.inboxDocuments)?L.inboxDocuments:[];
    }
    if(window.__appMode!=='online')return null;
    const r=await fetch('/api/inbox',{credentials:'same-origin'});
    if(!r.ok)return null;
    return (await r.json()).documents||[];
  }catch(_e){return null}
}
let bueroInflight=false;
async function refreshBueroIndicator(){
  const els=document.querySelectorAll('[data-group-buero-status]');
  if(!els.length||bueroInflight)return;
  bueroInflight=true;
  let docs=null;
  try{docs=await bueroInboxDocs()}finally{bueroInflight=false}
  const n=Array.isArray(docs)?docs.filter(d=>d&&d.status!=='verarbeitet').length:null;
  const urgent=Array.isArray(docs)?docs.filter(d=>d&&bueroFristUrgent(d.frist)).length:0;
  document.querySelectorAll('[data-group-buero-status]').forEach(el=>{
    if(urgent>0){el.className='ai-status-indicator error';el.textContent=String(urgent);el.title=`${urgent} Widerspruchs-/Antragsfrist(en) überfällig oder in den nächsten 7 Tagen fällig - im Posteingang prüfen`;return}
    el.className='ai-status-indicator';
    if(typeof n==='number'&&n>0){el.textContent=String(n);el.title=`${n} noch nicht verarbeitete(s) Dokument(e) im Posteingang`}
    else{el.textContent='•';el.title=(n===0)?'Posteingang: alles verarbeitet':'Büroorganisation'}
  });
}
window.__refreshBueroIndicator=refreshBueroIndicator;
setInterval(refreshBueroIndicator,90000);
window.addEventListener('appLoginReady',()=>{try{refreshBueroIndicator();}catch(_e){}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshBueroIndicator()});
setTimeout(refreshBueroIndicator,1500);
})();
