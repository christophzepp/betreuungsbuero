
(function(){
'use strict';
/* Nutzerwunsch: die beiden neuen Gruppen-Kopfzeilen (Fallverwaltung / Einstellungen [vormals
   "Verbindungen & Systemdiagnose"], siehe v15770-sidebar-order) sollen den Status ihrer Kinder
   wiederspiegeln, statt leer zu bleiben - Fallverwaltung uebernimmt die Fallanzahl von
   Falladministration, Einstellungen zeigt einen gruenen Haken nur wenn ALLE drei Kinder
   (Versandkonten/KI-Direktverbindung/Systemdiagnose) verifiziert sind, rot bei mindestens einem
   Fehler, sonst neutral. Bewusst als periodischer Refresh umgesetzt (gleiches, bereits an anderer
   Stelle bewaehrtes Muster wie refreshStammdatenExcelSyncIndicator) statt Hooks in alle einzelnen
   Setter-Funktionen der vier Quell-Indikatoren einzubauen - robuster gegen zukuenftige Aenderungen
   an deren jeweiliger eigener Update-Logik. */
function refreshGroupIndicators(){
  // Fallanzahl auf den Fallverwaltung-Gruppenkopf spiegeln - Quelle ist wieder der (neue) "Fälle"-
  // Eintrag in DIESER Gruppe (data-case-list-count). Fehlt er (Lokal-Modus/vor Login), Kopf leeren.
  const sourceCount=document.querySelector('[data-case-list-count]');
  document.querySelectorAll('[data-group-fallverwaltung-count]').forEach(el=>{
    const val=sourceCount?sourceCount.textContent:'';
    if(el.textContent!==val)el.textContent=val;
    if(sourceCount)el.title='Anzahl der Fälle auf dem Server';
  });

  const accounts=document.querySelector('[data-service-accounts-status]');
  const ai=document.querySelector('[data-ai-status]');
  const diag=document.querySelector('[data-phase6-badge]');
  const nodes=[accounts,ai,diag].filter(Boolean);
  document.querySelectorAll('[data-group-verbindungen-status]').forEach(el=>{
    if(!nodes.length){el.className='ai-status-indicator';el.textContent='•';el.title='Noch nicht geprüft.';return}
    const anyError=nodes.some(n=>n.classList.contains('error'));
    const allVerified=nodes.every(n=>n.classList.contains('verified'));
    if(anyError){
      el.className='ai-status-indicator error';el.textContent='!';
      el.title='Mindestens eine Verbindung oder die Systemdiagnose meldet einen Fehler.';
    }else if(allVerified){
      el.className='ai-status-indicator verified';el.textContent='✓';
      el.title='Export- und Versandkonten, KI-Direktverbindung und Systemdiagnose sind in Ordnung.';
    }else{
      el.className='ai-status-indicator';el.textContent='•';
      el.title='Noch nicht alle Verbindungen geprüft.';
    }
  });
}
setInterval(refreshGroupIndicators,1500);
document.addEventListener('click',()=>setTimeout(refreshGroupIndicators,150),true);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',refreshGroupIndicators,{once:true});
else refreshGroupIndicators();
})();
