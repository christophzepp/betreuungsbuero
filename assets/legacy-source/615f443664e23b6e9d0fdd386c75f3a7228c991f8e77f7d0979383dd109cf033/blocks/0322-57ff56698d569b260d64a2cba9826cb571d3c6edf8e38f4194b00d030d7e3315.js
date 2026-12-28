
(function(){
'use strict';
/* Nutzerwunsch Runde 11: Buerostammdaten dynamisch im Briefkopf (OFFICE-Objekt, siehe
   renderReportHeader/createLetterheadPdf-Familie weiter oben im Hauptskript, sowie die ~20 zuvor
   hartkodierten "Christoph Zepp"-Textstellen, die in dieser Runde auf OFFICE.name umgestellt
   wurden) sowie als App-Marke (Sidebar-Logo, Login-Hero) nutzen. OFFICE bleibt bewusst 'const'
   (siehe etabliertes Cross-Script-Scope-Wissen dieser Session: bare top-level const/function
   teilen sich EINE globale Umgebung ueber alle <script>-Bloecke hinweg) - nur dessen Eigenschaften
   werden hier gezielt ueberschrieben, damit alle bereits bestehenden, zur AUFRUFZEIT lesenden
   Briefkopf-Funktionen automatisch die neuen Werte sehen, ohne diese Funktionen selbst anzufassen.
   NUR nicht-leere Profilfelder ueberschreiben die hartkodierten Standardwerte - ein noch nicht
   befuelltes Buerostammdaten-Profil (frische Installation) darf bestehende Dokumente nicht mit
   leeren Feldern "kaputt machen". */

async function applyOfficeBranding(profile){
  if(!profile)return;
  if(profile.contactName)OFFICE.name=profile.contactName;
  // Studienabschluesse/akademische Grade aus den Buerostammdaten (Abschnitt BC) - leerer Wert
  // laesst den hartkodierten Standardgrad unangetastet (frische Installation "kaputt"-Schutz).
  if(profile.academicDegree)OFFICE.degree=profile.academicDegree;
  if(profile.formattedAddress)OFFICE.address=profile.formattedAddress;
  /* 13.08.2026: Buero-Ort separat merken - Standardwert der editierbaren Ort/Datum-Zeile
     im Unterschriftsbereich aller Dokumente. */
  if(profile.city)OFFICE.city=profile.city;
  if(profile.phone)OFFICE.phone=profile.phone;
  if(profile.email)OFFICE.email=profile.email;
  if(profile.taxNumber)OFFICE.tax=profile.taxNumber;

  // Sichtbare App-Marke sofort anwenden. Bankdaten sind fuer PDF-/Briefkoepfe relevant, duerfen
  // aber weder Logo noch Namen der Startseite bis zu ihrem eigenen Netzwerkabruf blockieren.
  const heroTitle=document.querySelector('.hero-copy h1');
  if(heroTitle)heroTitle.textContent=profile.companyName
    ?`${profile.companyName} - Betreuungssoftware`
    :'Betreuungsbüro - Betreuungssoftware';

  /* Patch 0.7.5: Die veröffentlichte Programmdatei enthält keine statische Büromarke mehr.
     Das Logo wird ausschließlich aus dem aktuell geladenen Büroprofil erzeugt. Dadurch zeigt
     eine neue lokale Installation ohne gepflegtes Logo auch wirklich kein Bild; Speichern,
     Löschen und Wiederherstellen wirken ohne Neuladen sofort auf Quelle und Start-Hero. */
  const sourceHost=document.getElementById('workspaceBrandSource');
  const hero=document.getElementById('heroLogo');
  if(profile.logoUrl){
    const logo=document.createElement('img');
    logo.src=profile.logoUrl;
    logo.alt=profile.companyName||'Bürologo';
    if(sourceHost)sourceHost.replaceChildren(logo);
    if(hero)hero.replaceChildren(logo.cloneNode(true));
  }else{
    if(sourceHost)sourceHost.replaceChildren();
    if(hero)hero.replaceChildren();
  }

  if(window.__officeProfile){
    try{
      const banks=await window.__officeProfile.fetchBankAccounts();
      const primary=banks?.[0];
      if(primary){
        if(primary.bankName)OFFICE.bank=primary.bankName;
        if(primary.iban)OFFICE.iban=primary.iban;
        if(primary.bic)OFFICE.bic=primary.bic;
      }
    }catch(_e){/* Bankdaten optional - Fehler hier duerfen den Briefkopf nicht blockieren */}
  }
}

window.addEventListener('officeProfileReady',(e)=>{applyOfficeBranding(e.detail);});
})();
