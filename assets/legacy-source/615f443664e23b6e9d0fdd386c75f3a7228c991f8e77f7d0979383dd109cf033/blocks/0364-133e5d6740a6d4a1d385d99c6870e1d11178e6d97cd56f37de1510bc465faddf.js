
(function(){
'use strict';
/* Menü-Zähl-Indikatoren (Nutzerwunsch): Posteingang (unbearbeitet), Online-Formulare (vorhanden),
   Ausgangsrechnungen (offen/unbeglichen), Fahrtkostennachweis (offen/nicht genehmigt),
   Betreuungsübersicht (Veränderungen im laufenden Halbjahr). Alle IMMER sichtbar: neutraler Punkt „•"
   bei 0, sonst die Anzahl. Datenquellen mode-aware (online: REST; lokal: bueroLocal). */
function isLocal(){return !!(window.isBueroLocalMode&&window.isBueroLocalMode());}
function isOnline(){return window.__appMode==='online';}
function localBag(){try{return window.loadBueroLocal?window.loadBueroLocal():(window.bueroLocal||{});}catch(_e){return {};}}
function halfYearStart(){const d=new Date();return d.getMonth()<6?d.getFullYear()+'-01-01':d.getFullYear()+'-07-01';}
async function jget(url){try{const r=await fetch(url,{credentials:'same-origin'});if(!r.ok)return null;return await r.json();}catch(_e){return null;}}
function setBadge(attr,count){document.querySelectorAll('['+attr+']').forEach(el=>{el.className='ai-status-indicator';el.textContent=(typeof count==='number'&&count>0)?String(count):'•';});}
async function refreshNavCounts(){
  const local=isLocal(),online=isOnline();
  // Posteingang: unbearbeitet (status !== 'verarbeitet')
  try{let docs=null;if(local){const L=localBag();docs=Array.isArray(L.inboxDocuments)?L.inboxDocuments:[];}else if(online){const d=await jget('/api/inbox');docs=d?(d.documents||[]):null;}if(docs)setBadge('data-inbox-count',docs.filter(x=>x&&x.status!=='verarbeitet').length);}catch(_e){}
  // Online-Formulare: Anzahl vorhandener Profile (nur online)
  try{if(online||window.__demoModus){const d=await jget('/api/site-profiles');if(d)setBadge('data-online-forms-count',(d.profiles||[]).length);}}catch(_e){}
  // Ausgangsrechnungen: offen = kein Eingangsdatum
  try{let inv=null;if(local){const L=localBag();inv=Array.isArray(L.invoiceEntries)?L.invoiceEntries:[];}else if(online){const d=await jget('/api/invoices');inv=d?(d.invoices||[]):null;}if(inv)setBadge('data-invoice-count',inv.filter(x=>x&&(window.__invoiceOffen?window.__invoiceOffen(x):!x.eingangDatum)).length);}catch(_e){}
  // Fahrtkostennachweis: offen = noch nicht genehmigt/ausgezahlt
  try{let trips=null;if(local){const L=localBag();trips=Array.isArray(L.mileageTrips)?L.mileageTrips:[];}else if(online){const d=await jget('/api/mileage/trips');trips=d?(d.trips||[]):null;}if(trips){const open=trips.filter(t=>t&&!['genehmigt','ausgezahlt','abgelehnt'].includes(String(t.status||'')));setBadge('data-mileage-count',open.length);}}catch(_e){}
  // Betreuungsübersicht: Veränderungen im laufenden Halbjahr (aenderungsart gesetzt)
  try{const ps=halfYearStart();let items=null;if(local){items=(window.__buLocalItems?window.__buLocalItems(ps,'active'):[])||[];}else if(online){const d=await jget('/api/betreuungsuebersicht?periodStart='+encodeURIComponent(ps)+'&scope=active');items=d?(d.items||[]):null;}if(items)setBadge('data-betreuungsuebersicht-count',items.filter(it=>it&&String(it.aenderungsart||'').trim()).length);}catch(_e){}
  // Adressbuch aktuell halten
  try{if(typeof window.phase5UpdateAddressButtons==='function')window.phase5UpdateAddressButtons();}catch(_e){}
}
window.__refreshNavCounts=refreshNavCounts;
window.addEventListener('appLoginReady',()=>setTimeout(refreshNavCounts,1200));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshNavCounts();});
setInterval(refreshNavCounts,60000);
setTimeout(refreshNavCounts,1800);
})();
