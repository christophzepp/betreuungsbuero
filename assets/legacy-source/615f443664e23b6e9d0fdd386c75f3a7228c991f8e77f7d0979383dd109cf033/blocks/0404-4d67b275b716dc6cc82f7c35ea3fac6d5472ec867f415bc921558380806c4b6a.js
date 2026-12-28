
(function(){
'use strict';
/* D26: Explorer-Einstellungen als eigener Menuepunkt im Einstellungen-Untermenü der
   Seitenleiste + als Admin-Panel-Tab (dort nur Oeffner-Knopf). Muster: map-settings-
   shortcut-script-v1. Der Einstellungsdialog des Explorers haengt an document.body mit
   eigenem z-index und funktioniert deshalb ohne geoeffnetes Dokumente-Modul. Sichtbarkeit
   wie der Dokumente-Menuepunkt: Online-Modus + Dokumente-Leserecht. */
window.__dokSettingsOeffnen=function(){
  if(!(window.__dok&&typeof window.__dok.einstellungen==='function')){
    if(typeof toast==='function')toast('Der Datei-Explorer-Baustein ist nicht geladen.');
    return;
  }
  window.__dok.einstellungen();
};
function install(){
  document.querySelectorAll('.sidebar-bottom').forEach(function(box){
    if(box.querySelector('[data-dok-settings-menu]'))return;
    var btn=document.createElement('button');
    btn.type='button';
    btn.setAttribute('data-dok-settings-menu','1');
    btn.className='service-accounts-btn';
    btn.onclick=function(){window.__dokSettingsOeffnen();};
    btn.innerHTML='<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"></path></svg></span>Datei-Explorer-Einstellungen</span> <span class="ai-status-indicator" data-dok-settings-status>•</span>';
    var karten=box.querySelector('[data-map-settings-menu]');
    if(karten)karten.insertAdjacentElement('afterend',btn);
    else box.appendChild(btn);
  });
}
function setzeIndikator(zustand,titel){
  /* Konvention der Nachbar-Menuepunkte: ai-status-indicator + verified/error, Zeichen ✓ ! • */
  document.querySelectorAll('[data-dok-settings-status]').forEach(function(el){
    el.className='ai-status-indicator'+(zustand==='ok'?' verified':(zustand==='fehler'?' error':''));
    el.textContent=zustand==='ok'?'✓':(zustand==='fehler'?'!':'•');
    el.title=titel;
  });
}
async function statusPruefen(){
  if(!document.querySelector('[data-dok-settings-status]'))return;
  var hol=async function(pfad){
    var r=await fetch('/api/documents'+pfad,{credentials:'same-origin',cache:'no-store'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    return r.json();
  };
  try{ await hol('/config'); }
  catch(_e){ setzeIndikator('neutral','Dokumentenspeicher nicht erreichbar oder keine Berechtigung.'); return; }
  var u=window.__currentUser;
  var darfJobs=!!(u&&u.isAdmin);
  if(!darfJobs){ setzeIndikator('ok','Dokumentenspeicher ist erreichbar.'); return; }
  var schlecht=[];
  var health=null;
  try{
    health=await hol('/backup-health');
    if(health.status!=='ok'){
      (health.warnings||[]).forEach(function(w){schlecht.push(w.message||w.code||'Sicherungsschutz unvollständig');});
      if(!schlecht.length)schlecht.push('Sicherungsschutz: '+String(health.status||'Warnung'));
    }
  }catch(_e){/* ältere Serverfassung: Einzelaufträge bleiben als Rückfallprüfung */}
  var pruefe=async function(pfad,bez,backupListe){
    try{
      var j=backupListe||await hol(pfad);
      (j.jobs||[]).forEach(function(x){
        if(!x.enabled)return;
        if(/FEHLER|ÜBERSPRUNGEN|fehlgeschlagen|Zeitüberschreitung/i.test(String(x.lastResult||'')))schlecht.push(bez+' „'+(x.label||'')+'“');
      });
    }catch(_e){/* Route (noch) nicht da - kein zusätzlicher Alarm */}
  };
  if(!health)await pruefe('/backup-jobs','Sicherung');
  await pruefe('/import-jobs','Import-Eingang');
  await pruefe('/pair-jobs','Paarung');
  if(schlecht.length){
    var titel=schlecht.length+' Sicherungs-/Ablagehinweis(e): '+schlecht.slice(0,3).join(', ')+(schlecht.length>3?' …':'')+'. Details in den Datei-Explorer-Einstellungen.';
    setzeIndikator('fehler',titel);
    try{
      var key='dokBackupWarnung:'+(health?String(health.status)+'|'+(health.warnings||[]).map(function(w){return String(w.code||'')+':'+String(w.jobId||'');}).join(','):schlecht.join('|'));
      if(sessionStorage.getItem('dokBackupWarnungZuletzt')!==key){
        sessionStorage.setItem('dokBackupWarnungZuletzt',key);
        if(typeof window.toast==='function')window.toast(schlecht[0]+' – Details unter Datei-Explorer-Einstellungen.');
      }
    }catch(_e){}
  }else setzeIndikator('ok','Dokumentenspeicher und automatische Sicherungen sind erreichbar und im Soll.');
}
window.__dokSettingsIndikator=function(){ statusPruefen().catch(function(){}); };
document.addEventListener('betreuung:office-event',function(e){
  var d=e&&e.detail||{};
  if(d.area!=='backup-health')return;
  setTimeout(window.__dokSettingsIndikator,60);
  try{if(window.__dok&&typeof window.__dok.bkLaden==='function'&&document.getElementById('dokBkBereich'))window.__dok.bkLaden();}catch(_e){}
});
window.addEventListener('appLoginReady',function(e){
  /* Vorführung inklusive - der Indikator prüft gegen die RAM-Attrappe. */
  if(!e.detail||(e.detail.mode!=='online'&&e.detail.demo!==true))return;
  var u=window.__currentUser;
  if(u&&!u.isAdmin&&u.canViewDocuments===false)return;
  install();
  setTimeout(install,1200);
  setTimeout(window.__dokSettingsIndikator,1400);
});
})();
