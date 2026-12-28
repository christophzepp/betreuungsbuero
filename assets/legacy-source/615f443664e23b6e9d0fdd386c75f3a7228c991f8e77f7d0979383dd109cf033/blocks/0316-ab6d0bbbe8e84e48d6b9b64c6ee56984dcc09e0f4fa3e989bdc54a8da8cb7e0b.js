
(function(){
'use strict';
/* Nutzerfund: "Das Sicherungsmenü ist durcheinander" - die JS-installierten Export-Buttons
   (Büroverwaltung/Zugangsdaten/Kalender & Aufgaben) landeten HINTER Fallsicherung/Gesamtsicherung
   (ZIP) statt zwischen Adressverzeichnis (Excel) und Fallsicherung (ZIP). Root Cause: jeder dieser
   Installer haengt sich per insertAdjacentElement an einen Anker-Button, der zu seinem Laufzeitpunkt
   evtl. noch gar nicht existiert oder spaeter von SEINEM Installer neu positioniert wird - die
   Installationsreihenfolge der ~6 unabhaengigen Sidebar-Erweiterungen ist nicht deterministisch
   (unterschiedliche Events/Timings), und nur MANCHE davon re-ankern periodisch. Statt jedes
   Anker-Geflecht einzeln zu reparieren (fragil, naechste Ergaenzung bricht es wieder): EINE
   kanonische Soll-Reihenfolge, die periodisch durchgesetzt wird - exakt dasselbe bewaehrte Muster
   wie v15770-sidebar-order fuer die Top-Level-Sidebar, nur eine Ebene tiefer (.backup-status-body).
   DOM wird nur angefasst, wenn die Ist-Reihenfolge tatsaechlich abweicht (kein staendiges
   appendChild-Geflacker, Fokus/offene Popover bleiben erhalten). */
const BACKUP_MENU_ORDER=[
  el=>el.matches('details.folder-zip-menu'),                                   // Gesamtsicherung (Ordner/ZIP) öffnen
  el=>el.tagName==='BUTTON'&&el.textContent.includes('Datensicherung (JSON)'),
  el=>el.matches('[data-v96-excel-sync]'),                                     // Stammdaten (Excel)
  el=>el.matches('[data-addressbook-excel-sync]'),                             // Adressverzeichnis (Excel)
  el=>el.matches('[data-buerverwaltung-excel-sync]'),                          // Büroverwaltung (Excel, online)
  el=>el.matches('[data-buero-local-export]'),                                 // Büroverwaltung (Excel, lokal)
  el=>el.matches('[data-calendar-todo-json-sync]'),                            // Kalender & Aufgaben (JSON)
  el=>el.matches('[data-credentials-json-sync]'),                              // Zugangsdaten (JSON)
  el=>el.tagName==='BUTTON'&&el.textContent.includes('Fallsicherung (ZIP)'),
  el=>el.tagName==='BUTTON'&&el.textContent.includes('Gesamtsicherung (ZIP)')
];
function applyLegacyBackupMode(){
  const mode=typeof window.__runtimeMode==='function'?window.__runtimeMode():'';
  /* Nutzervorgabe 30.08.2026: Die Vorführung zeigt die ONLINE-Oberfläche. Das lokale
     Sicherungs-Sammelmenü gibt es dort nicht - im Demo also auch nicht (meine frühere
     Einordnung „ehrliche Bedienoberfläche der RAM-Ablage" widersprach der Vorgabe). */
  const legacySichtbar=mode!=='online'&&mode!=='fieldService'&&mode!=='demo';
  document.querySelectorAll('[data-backup-status-menu]').forEach(menu=>{
    menu.style.display=legacySichtbar?'':'none';
    menu.toggleAttribute('data-server-backup-hidden',!legacySichtbar);
    if(!legacySichtbar){menu.open=false;return;}
    const shortcut=menu.querySelector('.backup-status-download');
    if(shortcut){
      shortcut.style.display='';
      shortcut.title='Lokalen Arbeitsdatenexport als ZIP herunterladen';
    }
    const body=menu.querySelector('.backup-status-body');
    if(!body)return;
    const folder=body.querySelector('details.folder-zip-menu');
    if(folder){
      folder.style.display='';
      const summary=folder.querySelector('summary');
      if(summary)summary.textContent='Lokale Arbeitsdaten (Ordner/ZIP) öffnen';
    }
    body.querySelectorAll('button[onclick*="downloadAllCasesZip"]').forEach(btn=>{
      btn.style.display='';
      btn.textContent='Lokaler Arbeitsdatenexport (ZIP)';
    });
  });
}
function reorderBackupMenus(){
  applyLegacyBackupMode();
  document.querySelectorAll('.backup-status-body').forEach(body=>{
    const children=[...body.children];
    const matched=[];
    const used=new Set();
    for(const matcher of BACKUP_MENU_ORDER){
      const node=children.find(c=>!used.has(c)&&matcher(c));
      if(node){used.add(node);matched.push(node)}
    }
    // Unbekannte (kuenftige) Eintraege bleiben in ihrer Original-Reihenfolge hinter den bekannten.
    const rest=children.filter(c=>!used.has(c));
    const target=[...matched,...rest];
    const same=children.length===target.length&&children.every((c,i)=>c===target[i]);
    if(!same)target.forEach(node=>body.appendChild(node));
  });
}
window.__reorderBackupMenus=reorderBackupMenus;
window.__applyLegacyBackupMode=applyLegacyBackupMode;
setInterval(reorderBackupMenus,1500);
window.addEventListener('appLoginReady',()=>{setTimeout(reorderBackupMenus,100);setTimeout(reorderBackupMenus,800)});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',reorderBackupMenus,{once:true});
else reorderBackupMenus();
})();
