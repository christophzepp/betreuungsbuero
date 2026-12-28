
(()=>{
'use strict';

// Phase 5: Falladministration (Sidebar-Button) und das Nutzer-Menü (unten, siehe login-gate-
// script-v1) kamen neu hinzu, nachdem dieses Skript geschrieben wurde - beide ueber
// data-Attribute statt Text erkannt (Nutzer-Menü zeigt den variablen Anzeigenamen, kein fester
// Text moeglich). Ohne Eintrag hier wuerden sie beim naechsten reorder() an eine unvorhersehbare
// Stelle geschoben (siehe "Version 1.57.70"-Kommentar unten: appendChild fuer jedes ORDER-Element
// verschiebt es ans Ende - alles NICHT in ORDER Gelistete bleibt einfach irgendwo dazwischen
// stehen, je nachdem wann es eingefuegt wurde).
//
// Version 1.57.80: zwei der bisher zehn flachen Eintraege sind jetzt in Gruppen zusammengefasst
// ("Fallverwaltung": Archiv/Export-und-Versandhistorie/Falladministration; "Verbindungen &
// Systemdiagnose": Export-und-Versandkonten/KI-Direktverbindung/Systemdiagnose) - Sicherung und
// das Nutzer-Menü bleiben bewusst eigenstaendig (siehe Nutzerentscheidung). Die beiden Gruppen-
// Container (<details data-group-fallverwaltung>/<details data-group-verbindungen>) stehen bereits
// LEER im statischen Markup (beide Sidebars). regroup() (neu, laeuft VOR reorder()) verschiebt die
// jeweils zugehoerigen, bereits an anderer Stelle existierenden Elemente in die passende Gruppen-
// Body-<div> hinein - die eigentlichen Elemente (Buttons/<details>) werden dabei unveraendert
// verschoben, nicht neu gebaut, damit alle bestehenden Badges/Status-Indikatoren/Klick-Handler
// unangetastet bleiben. Bewusst als reine INLINE-Verschachtelung umgesetzt (kein position:absolute
// Popover als Gruppen-Huelle) - die einzige bisher aufgetretene Verschachtelungs-Bug in dieser
// Sitzung betraf ausschliesslich das alte, per position:absolute schwebende "Fall migrieren"-Menue
// (siehe Section R), NICHT die hier wiederverwendeten, immer schon inline expandierenden
// .ai-direct-menu-Dropdowns (Sicherung/KI-Direktverbindung) - zwei ineinander verschachtelte
// Inline-Ebenen sind unproblematisch.
// Neue Menü-Ordnung (Nutzerwunsch, Batch D): Falldokumentation, Kalender, Aufgaben, Fristen,
// Adressbuch, Gruppe „Fallakte" (Archiv/Historie/Handkasse/Gesundheit/Genehmigungen/Ordnergenerator),
// Gruppe „Fallorganisation" (Fälle/Fallarchiv/Betreuungsübersicht), Büroorganisation, Sicherung,
// Einstellungen, Benutzerkonto. Handkasse/Gesundheit/Genehmigungen sind KEINE Top-Level-Einträge mehr,
// sondern Kinder der Gruppe „Fallakte" (siehe GROUPS).
const ORDER=[
  {key:'doku', match:text=>text.includes('Falldokumentation')},
  {key:'calendar', match:(text,node)=>!!node?.hasAttribute?.('data-calendar-menu')},
  {key:'todo', match:(text,node)=>!!node?.hasAttribute?.('data-todo-menu')},
  {key:'fristen', match:(text,node)=>!!node?.hasAttribute?.('data-fristen-menu'), optional:true},
  {key:'mailx', match:(text,node)=>!!node?.hasAttribute?.('data-mailx-menu'), optional:true},
  {key:'addressbook', match:text=>text.startsWith('Adressbuch')},
  // Datei-Explorer (frueher "Dokumente", bis 2026-07-25 im Fallakte-Untermenü): eigener
  // Hauptmenüpunkt direkt unter Adressbuch - Nutzerwunsch, das Modul ist bereichsübergreifend
  // (Fallakten UND Büroorganisation) und damit kein reiner Fallakte-Baustein mehr.
  {key:'dokumente', match:(text,node)=>!!node?.hasAttribute?.('data-dokumente-menu'), optional:true},
  {key:'groupFallakte', match:(text,node)=>!!node?.hasAttribute?.('data-group-fallakte')},
  {key:'groupFallverwaltung', match:(text,node)=>!!node?.hasAttribute?.('data-group-fallverwaltung')},
  {key:'groupBuero', match:(text,node)=>!!node?.hasAttribute?.('data-group-buero')},
  {key:'backupStatus', match:text=>text.trim().startsWith('Sicherung')},
  {key:'einDateiEinstieg', match:(text,node)=>!!node?.hasAttribute?.('data-ein-datei-einstieg'), optional:true},
  {key:'groupVerbindungen', match:(text,node)=>!!node?.hasAttribute?.('data-group-verbindungen')},
  {key:'userMenu', match:(text,node)=>!!node?.hasAttribute?.('data-user-menu'), optional:true}
];

const GROUPS=[
  // Gruppe „Fallakte" (Nutzerwunsch Batch D): fallbezogene Ablage/Module – Archiv (Formularversionen),
  // Export-/Versandhistorie, Handkasse, Gesundheit, Genehmigungen, Ordnergenerator.
  {bodySelector:'[data-group-body="fallakte"]', children:[
    {match:(text,node)=>!!node?.hasAttribute?.('data-case-overview-menu'), optional:true},
    // Der Datei-Explorer (data-dokumente-menu) stand hier bis 2026-07-25; er ist jetzt ein
    // eigener Hauptmenüpunkt (siehe ORDER oben) und darf NICHT mehr in die Gruppe gezogen werden.
    {match:text=>text.startsWith('Archiv')},
    {match:text=>text.includes('Export- und Versandhistorie')},
    // Banken (Nutzerwunsch 2026-07-28): direkt hinter der Export- und Versandhistorie, vor der
    // Handkasse. Vorher stand der Eintrag hinter der Schuldenregulierung.
    {match:(text,node)=>!!node?.hasAttribute?.('data-bank-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-handkasse-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-vermoegen-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-lebensunterhalt-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-schulden-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-health-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-housing-menu'), optional:true},
    // Bedarfe & Wille (Nutzerwunsch 2026-07-26: direkt ueber Genehmigungen). Ohne diesen Matcher
    // behandelt regroup() den Knopf als "unbekanntes Kind": die Laengenpruefung scheitert dann bei
    // JEDEM Lauf, alle Knoepfe werden staendig neu angehaengt und der Knopf an den Gruppenanfang
    // gespuelt - exakt dasselbe Muster wie bei data-calconn-menu/data-map-settings-menu (s.o.).
    {match:(text,node)=>!!node?.hasAttribute?.('data-functional-profile-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-goal-planning-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-approvals-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-ordnergenerator-menu'), optional:true}
  ]},
  // Gruppe „Fallorganisation" (intern weiter data-group-body="fallverwaltung"): fallübergreifende
  // Verwaltung – Fälle, Fallarchiv, Betreuungsübersicht.
  {bodySelector:'[data-group-body="fallverwaltung"]', children:[
    {match:(text,node)=>!!node?.hasAttribute?.('data-case-list-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-case-archive-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-betreuungsuebersicht-menu'), optional:true},
    // Kontaktmonitor (§ 1863 BGB, fallübergreifend) – siehe kontaktmonitor-script-v1.
    {match:(text,node)=>!!node?.hasAttribute?.('data-kontakt-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-caseintake-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-caseouttake-menu'), optional:true}
  ]},
  {bodySelector:'[data-group-body="verbindungen"]', children:[
    // Einheitliches Einstellungsmenue (online, 27.08.2026): EIN Einstieg ganz oben. Ohne diesen
    // Matcher wuerde regroup() den Knopf als "unbekanntes Kind" behandeln (Phantommenue-Muster).
    // Datenadministration (vormals Falladministration, aus der Fallverwaltung-Gruppe hierher
    // verschoben - Nutzerwunsch): ganz oben in Einstellungen, VOR Bürostammdaten. Nur im
    // Online-Modus vorhanden (renderServerCasesPanel), daher optional.
    {match:(text,node)=>!!node?.hasAttribute?.('data-case-admin-menu'), optional:true},
    // Nutzerwunsch Runde 15: Buerostammdaten ganz nach oben (vorher hinter Mail-Einstellungen) -
    // nur fuer Admins vorhanden (siehe office-profile-sidebar-script-v1), daher optional.
    {match:(text,node)=>!!node?.hasAttribute?.('data-office-profile-menu'), optional:true},
    {match:text=>text.includes('Export- und Versandkonten')},
    // Nutzerwunsch (Runde 6): direkt hinter Export-und-Versandkonten statt ganz am Ende - nur fuer
    // Admins/per can_manage_mail_settings freigeschaltete Nutzer vorhanden, daher optional.
    {match:(text,node)=>!!node?.hasAttribute?.('data-mail-settings-menu'), optional:true},
    // „Kalender, Aufgaben & Kontakte" (calconn-shortcut): OHNE Matcher blieb der Button, wenn sein
    // Installer vor dem Umgruppieren lief, als "unbekanntes Kind" bis zum Installer-Retry sichtbar
    // GANZ OBEN stehen (Phantommenü beim Aktualisieren, Nutzerfund 2026-07-19).
    {match:(text,node)=>!!node?.hasAttribute?.('data-calconn-menu'), optional:true},
    // Nutzerwunsch Runde 12: Karten-Einstellungen (siehe map-settings-shortcut-script-v1) - ohne
    // diesen Matcher wird der Button von regroup() als "unbekanntes Kind" behandelt und an den
    // ANFANG der Gruppe verschoben statt an seiner eingefuegten Position zu bleiben - exakt
    // dasselbe Muster wie bei den beiden Eintraegen oben.
    {match:(text,node)=>!!node?.hasAttribute?.('data-map-settings-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-dok-settings-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-bank-settings-menu'), optional:true},
    {match:text=>text.includes('KI-Direktverbindung')},
    {match:text=>text.includes('Systemdiagnose')}
  ]},
  // Plan Abschnitt AL, Phase 3-5: Büroorganisation-Untermenüs.
  {bodySelector:'[data-group-body="buero"]', children:[
    {match:(text,node)=>!!node?.hasAttribute?.('data-inbox-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-online-forms-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-finance-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-invoice-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-mileage-menu'), optional:true},
    {match:(text,node)=>!!node?.hasAttribute?.('data-quali-menu'), optional:true}
  ]}
];

function normalizedText(node){
  return String(node?.textContent||'').replace(/\s+/g,' ').trim();
}

function findItem(container, matcher, used){
  return [...container.children].find(child=>{
    if(used.has(child))return false;
    return matcher(normalizedText(child),child);
  })||null;
}

// Sucht ein Gruppenkind sowohl unter den DIREKTEN Kindern von container (noch nicht gruppiert)
// als auch bereits INNERHALB einer der beiden Gruppen-Body-<div>s (schon gruppiert) - dadurch
// findet regroup() jedes Element unabhaengig davon, ob es gerade zum ersten Mal einsortiert wird
// oder schon an seinem Zielort liegt (kein erneutes appendChild bei unveraendertem Zustand noetig).
// Ein Gruppen-WRAPPER selbst darf niemals als Kind-Treffer durchgehen - sonst matcht z.B. der
// text.includes('Systemdiagnose')-Matcher versehentlich den eigenen Gruppentitel "Verbindungen &
// Systemdiagnose" (Substring-Kollision) und appendChild wirft "the new child element contains the
// parent", weil der Body dann versucht wird, in sich selbst (ueber den eigenen Wrapper) verschoben
// zu werden.
function findGroupChild(container, matcher, used){
  const pools=[container, ...container.querySelectorAll('[data-group-body]')];
  for(const pool of pools){
    const found=[...pool.children].find(child=>{
      if(used.has(child))return false;
      if(child.hasAttribute('data-group-fallverwaltung')||child.hasAttribute('data-group-verbindungen')||child.hasAttribute('data-group-buero')||child.hasAttribute('data-group-fallakte'))return false;
      /* Das Nutzer-Menue ist ein CONTAINER mit eigenem ORDER-Eintrag, kein Gruppen-Kind.
         Dieselbe Substring-Kollision wie oben, nur eine Ebene tiefer: seit dort ein Eintrag
         „KI-Direktverbindung" steht, passte der text.includes-Matcher der Einstellungen-Gruppe
         auf das GANZE Menue - der Sortierer verschob es in die Gruppe, die online per
         display:none verborgen ist. Ergebnis beim Nutzer: Nutzerbereich spurlos weg
         (gemessen: Hoehe 0, geerbtes visibility:hidden, nicht mehr Kind der Leiste).
         Grundsaetzlich ausnehmen - so kann KEINE kuenftige Beschriftung das wiederholen. */
      if(child.hasAttribute('data-user-menu'))return false;
      return matcher(normalizedText(child),child);
    });
    if(found)return found;
  }
  return null;
}

function regroup(container){
  if(!container)return false;
  let changed=false;
  for(const group of GROUPS){
    const body=container.querySelector(group.bodySelector);
    if(!body)continue;
    const used=new Set();
    const ordered=[];
    for(const item of group.children){
      const node=findGroupChild(container,item.match,used);
      if(node){used.add(node);ordered.push(node)}
    }
    const current=[...body.children];
    const same=current.length===ordered.length&&current.every((n,i)=>n===ordered[i]);
    if(!same){
      ordered.forEach(node=>body.appendChild(node));
      changed=true;
    }
  }
  return changed;
}

/* v188: Der Befund des ZULETZT gelaufenen Umsortierens. Gemeldet wird er erst, wenn 1,5 s lang
   kein weiterer Lauf mehr stattgefunden hat - dann steht die Leiste, und ein noch fehlender
   Eintrag fehlt wirklich. Genau eine Meldung je Seitenaufbau; sie nennt die fehlenden
   Schlüssel (aus ORDER), nicht mehr die gefundenen - danach musste man vorher selbst suchen. */
let befundFehlend=null, befundTimer=null, befundGemeldet=false;
function befundMerken(fehlend){
  befundFehlend=(fehlend&&fehlend.length)?fehlend:null;
  if(befundGemeldet)return;
  if(befundTimer)clearTimeout(befundTimer);
  befundTimer=setTimeout(befundMelden,1500);
}
function befundMelden(){
  befundTimer=null;
  if(befundGemeldet||!befundFehlend)return;
  befundGemeldet=true;
  console.warn('Version 1.57.80: Untere Menüpunkte fehlen dauerhaft: '+befundFehlend.join(', ')
    +' (geprüft, nachdem die Seitenleiste zur Ruhe gekommen war).');
}
function reorder(container){
  if(!container)return false;

  const used=new Set();
  const ordered=[];
  let requiredTotal=0,requiredFound=0;

  const fehlend=[];
  for(const item of ORDER){
    if(!item.optional)requiredTotal++;
    const node=findItem(container,item.match,used);
    if(node){
      used.add(node);
      ordered.push(node);
      if(!item.optional)requiredFound++;
    }else if(!item.optional)fehlend.push(item.key);
  }

  // userMenu (Phase 5) existiert erst nach abgeschlossenem Login - als optional markiert, damit
  // sein Fehlen (Reorder-Lauf vor dem Login) keine falsche Warnung ausloest.
  // v188: NICHT mehr hier melden. Dieser Lauf findet bei jedem Nachschub statt; im Onlinemodus
  // injizieren viele Skripte über mehrere Frames verteilt, ein früher Lauf MUSS also
  // unvollständig sein. Gemessen: sieben Warnungen je Seitenaufbau, in denen echte Fehler
  // untergingen. Stattdessen den Befund merken - gemeldet wird erst, wenn die Leiste zur Ruhe
  // gekommen ist (siehe befundMelden), und dann genau einmal.
  befundMerken(requiredFound!==requiredTotal?fehlend:null);

  // Nur dann verschieben, wenn die gefundene Reihenfolge tatsächlich abweicht.
  // Ein blindes appendChild bei jedem MutationObserver-Durchlauf erzeugt sonst eine
  // dauerhafte Umsortierschleife und verwirft Klicks zwischen mousedown und mouseup.
  const currentRelevant=[...container.children].filter(node=>ordered.includes(node));
  const alreadyOrdered=currentRelevant.length===ordered.length&&
    currentRelevant.every((node,index)=>node===ordered[index]);
  if(alreadyOrdered)return false;

  ordered.forEach(node=>container.appendChild(node));
  return true;
}

function reorderAll(){
  document.querySelectorAll('.sidebar-bottom').forEach(container=>{
    observer.disconnect();
    // Absicherung: ein Fehler in regroup/reorder darf den MutationObserver NICHT dauerhaft
    // abgeklemmt lassen (sonst werden spät injizierte Menüpunkte nie mehr gruppiert).
    try{
      regroup(container);
      reorder(container);
    }catch(e){
      console.error('Menü-Reorder fehlgeschlagen:', e);
    }finally{
      /* Erst NACH dem Einsortieren sichtbar machen (nav-ok, siehe CSS) - auch im Fehlerfall
         stempeln: sichtbar-aber-unsortiert ist besser als dauerhaft unsichtbar. */
      try{Array.prototype.forEach.call(container.children,function(n){if(n&&n.classList)n.classList.add('nav-ok')})}catch(_e){}
      observeSidebarBottoms();
    }
  });
}

let scheduled=false;
/* Flash beim Seitenladen unterbinden (Nutzerwunsch): waehrend der Umgruppierung wird die untere
   Seitenleiste fuer den einen Frame vor dem Paint verborgen (MutationObserver laeuft VOR dem Paint),
   sofort danach wieder eingeblendet - so wird die flache/ungruppierte Zwischenreihenfolge nie sichtbar.
   Der finally-Zweig garantiert das Einblenden auch bei einem Fehler. */
/* Ueberarbeitet (Nutzerwunsch: Phantommenue beim Laden endgueltig weg): Die untere Seitenleiste
   startet per CSS-Klasse `nav-init` unsichtbar und wird GENAU EINMAL eingeblendet (`nav-ready`) -
   naemlich erst, wenn die Umgruppierung fertig ist UND ~160 ms lang keine weiteren Menuepunkte mehr
   nachgeschoben wurden. Im Online-Modus injizieren viele Skripte ihre Eintraege ueber mehrere Frames
   verteilt; das alte "nach jedem rAF wieder einblenden" zeigte dazwischen die flache/ungruppierte
   Reihenfolge. Nach dem ersten Einblenden wird nie wieder verborgen - spaete Einzel-Injektionen
   sortieren sich unsichtbar-schnell an Ort und Stelle ein. Ein 2500-ms-Sicherheitsnetz blendet
   notfalls trotzdem ein, damit die Leiste nie dauerhaft verborgen bleibt. */
function mxNavInit(){try{document.querySelectorAll('.sidebar-bottom').forEach(b=>b.classList.add('nav-init'))}catch(_e){}}
let mxNavRevealed=false,mxNavRevealTimer=null;
function mxNavReveal(){mxNavRevealed=true;if(mxNavRevealTimer){clearTimeout(mxNavRevealTimer);mxNavRevealTimer=null}try{document.querySelectorAll('.sidebar-bottom').forEach(b=>{Array.prototype.forEach.call(b.children,function(n){if(n&&n.classList)n.classList.add('nav-ok')});b.classList.add('nav-ready');b.classList.remove('nav-grouping')})}catch(_e){}}
function mxNavScheduleReveal(){if(mxNavRevealed)return;if(mxNavRevealTimer)clearTimeout(mxNavRevealTimer);mxNavRevealTimer=setTimeout(mxNavReveal,160)}
function mxNavHide(){if(mxNavRevealed)return;try{document.querySelectorAll('.sidebar-bottom').forEach(b=>b.classList.add('nav-grouping'))}catch(_e){}}
mxNavInit();
function schedule(){
  mxNavHide();
  if(scheduled)return;
  scheduled=true;
  requestAnimationFrame(()=>{
    scheduled=false;
    try{reorderAll()}finally{ if(!mxNavRevealed)mxNavScheduleReveal(); }
  });
}
// Sicherheitsnetz: die Seitenleiste darf nie dauerhaft verborgen bleiben.
setTimeout(mxNavReveal,2500);

document.addEventListener('DOMContentLoaded',schedule);
schedule();

const observer=new MutationObserver(()=>{
  schedule();
});

// Nur die beiden unteren Seitenleisten-Container beobachten, nicht das gesamte
// Dokument. So lösen fremde DOM-Änderungen (z. B. im Exportdialog-Modal) diesen
// Beobachter gar nicht erst aus.
function observeSidebarBottoms(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    observer.observe(box,{childList:true});
  });
}
observeSidebarBottoms();

document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.80');
console.info('Version 1.57.80: Untere Menüpunkte gruppiert (Fallverwaltung, Verbindungen & Systemdiagnose) und exakt neu sortiert.');
})();
