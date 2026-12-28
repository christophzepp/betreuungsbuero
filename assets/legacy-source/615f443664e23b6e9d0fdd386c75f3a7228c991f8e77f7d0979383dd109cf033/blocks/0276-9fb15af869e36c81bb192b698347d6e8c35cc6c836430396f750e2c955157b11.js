
/* Version 1.61 – Mehrfall-Erkennung beim Ordner-/ZIP-Laden. Greift NUR, wenn unter den
   erkannten Stammdaten-Dateien mehrere unterscheidbare Fallnamen (aus dem Dateinamensmuster
   "{Datum} {Uhrzeit} {Name} {Dateityp}.xlsx") gefunden werden - andernfalls läuft exakt das
   bisherige Einzelfall-Verhalten unverändert weiter (kein Risiko für den Normalfall). */
(function(){
  'use strict';

  /* Erkennt den Fallnamen-Teil aus Dateinamen wie
     "260707 1054 Mustermann Max Stammdaten (nicht gelöscht).xlsx" -> "mustermann max". Der
     Namensteil kann auch NACH dem Dateityp-Schlüsselwort stehen, z.B. bei einer noch namenlosen
     Testakte "260612 Stammdaten B.xlsx" -> "b" (Unterscheidungsbuchstabe statt echtem Namen) -
     dafür muss der Teil danach aber ein einzelnes kurzes Wort ohne Leerzeichen sein, sonst würde
     eine freie Anmerkung wie "260612 Stammdaten NN vor Bearbeitung.xlsx" fälschlich als
     Unterscheidungsmerkmal gewertet und dadurch nicht mehr zu ihrem unbeschrifteten
     Adressverzeichnis gepaart. Steht weder davor noch ein kurzes Wort danach (alte, namenlose
     Vorlagen-Namenskonvention "260612 Stammdaten.xlsx"), wird ein stabiler Standard-Schlüssel
     vergeben, damit mehrere gleich-unbenannte Dateien trotzdem korrekt zu EINEM Fall gepaart
     werden. Liefert nur dann null, wenn der Dateiname gar nicht dem Datum-[Uhrzeit]-...-Typ-Muster
     entspricht - solche Dateien werden NICHT geraten zugeordnet, sondern bleiben im bisherigen
     Einzelfall-Pfad. */
  function caseKeyFromFilenameV161(name){
    const base=String(name||'').replace(/\.[^.]+$/,'').trim();
    const m=base.match(/^\d{6}(?:\s+\d{3,4})?\s+(.*?)\s*(Stammdaten|Adressverzeichnis|Datensicherung)\b\s*(.*)$/i);
    if(!m)return null;
    const before=(m[1]||'').trim();
    if(before)return norm(before);
    const after=(m[3]||'').trim();
    const isShortSuffix=after&&/^\S{1,12}$/.test(after);
    return norm(isShortSuffix?after:'Standardfall');
  }
  window.caseKeyFromFilenameV161=caseKeyFromFilenameV161;

  const oldHandleFolderFilesV161=window.handleFolderFiles;
  if(typeof oldHandleFolderFilesV161!=='function')return;
  window.handleFolderFiles=async function(files){
    const list=[...files];
    const zipFile=list.find(f=>/\.zip$/i.test(f.name));
    if(zipFile)return oldHandleFolderFilesV161.call(this,files);
    // Nutzerwunsch Runde 16: ODS/CSV-Varianten von Stammdaten/Adressverzeichnis werden jetzt
    // ebenfalls erkannt (Priorität XLSX > ODS > CSV), siehe classifyMasterAddressCandidates.
    const dataFiles=list.filter(f=>/\.(xls(x|m)|ods|csv)$/i.test(f.name));
    const allJsonFiles=list.filter(f=>/\.json$/i.test(f.name));
    // Nutzerwunsch: "Gesamtsicherung (Ordner/ZIP) öffnen" reimportiert jetzt auch Zugangsdaten (JSON)
    // und Kalender & Aufgaben (JSON) - beide muessen per Dateiname VOR der Fall-Datensicherungs-
    // Zuordnung herausgefiltert werden, sonst wuerde eine von ihnen faelschlich als Fall-JSON
    // behandelt (bzw. eine echte Fall-Datensicherung uebersehen).
    const credentialsJsonFile=allJsonFiles.find(f=>/zugangsdaten/i.test(f.name));
    const calendarTodoJsonFile=allJsonFiles.find(f=>/kalender.*aufgaben/i.test(f.name));
    // Sicherheits-JSON (büroweit, nur online restaurierbar) nicht als Fall-Datensicherung behandeln.
    const jsonFiles=allJsonFiles.filter(f=>f!==credentialsJsonFile&&f!==calendarTodoJsonFile&&!/sicherheit/i.test(f.name));
    if(!dataFiles.length&&!allJsonFiles.length){setImportStatus('Im Ordner wurden keine XLSX-, ODS-, CSV-, JSON- oder ZIP-Dateien gefunden.','bad');return}
    let credImported=false;
    if(credentialsJsonFile&&typeof window.importCredentialsJSON==='function'){try{await window.importCredentialsJSON(credentialsJsonFile);credImported=true}catch(error){console.warn(error)}}
    let calTodoImported=false;
    if(calendarTodoJsonFile&&typeof window.importCalendarTodoJSON==='function'){try{await window.importCalendarTodoJSON(calendarTodoJsonFile);calTodoImported=true}catch(error){console.warn(error)}}
    const classified=await classifyMasterAddressCandidates(dataFiles,caseKeyFromFilenameV161);
    const masters=classified.filter(c=>c.isMaster);
    const addresses=classified.filter(c=>c.isAddress);
    const distinctKeys=[...new Set(masters.map(m=>m.key).filter(Boolean))];
    // Nutzerwunsch Runde 10: Ordnerauswahl soll die kombinierte Buerverwaltung-Excel automatisch
    // erkennen wie Stammdaten/Adressverzeichnis - diese hier (nicht in der v159-Basisfunktion
    // handleFolderFiles) pruefen, da genau DIESE Funktion die tatsaechlich aktive ist (siehe
    // window.handleFolderFiles-Override unten). Nur im Lokal-Modus relevant. Buerverwaltung bleibt
    // XLSX-only (kein Mehrblatt-Konzept in ODS/CSV, siehe classifyMasterAddressCandidates-Kommentar) -
    // classifyMasterAddressCandidates nimmt nur bereits als Stammdaten/Adressverzeichnis erkannte
    // XLSX-Dateien NICHT in "classified" auf, daher hier eine eigene, zweite (bewusst erneute)
    // Klassifizierung der restlichen .xlsx/.xlsm-Kandidaten.
    let buero=null;
    if(window.isBueroLocalMode&&window.isBueroLocalMode()){
      const usedFiles=new Set(classified.map(c=>c.file));
      for(const f of dataFiles.filter(f=>/\.xls(x|m)$/i.test(f.name)&&!usedFiles.has(f))){
        try{
          const book=await XLSX.workbook(f);
          if(!buero&&await window.__classifyBueroverwaltungWorkbook(book)){buero={file:f,book};break}
        }catch(error){console.warn(f.name,error)}
      }
    }
    if(masters.length<=1||distinctKeys.length<=1){
      /* Einzelfall-Pfad: dieselbe Logik/Statusmeldung wie das ursprüngliche handleFolderFiles,
         aber OHNE die bereits oben erfolgte Klassifizierung (classifyWorkbook - parst die
         komplette Arbeitsmappe) ein zweites Mal auszuführen. Ein Delegieren an die alte Funktion
         hätte genau das getan und bei größeren Dateien zu spürbaren Verzögerungen geführt, während
         derer die zuvor angezeigte Statuszeile (z.B. von einem vorherigen Versuch) unverändert
         stehen blieb - das sah wie ein "keine Dateien gefunden"-Fehler aus, obwohl nur die
         doppelte Verarbeitung lief. */
      const master=masters[0]||null,address=addresses[0]||null,jsonFile=jsonFiles[0]||null;
      let jsonImported=false;
      if(jsonFile){try{jsonImported=(await importProject(jsonFile))!==false}catch(error){console.warn(error)}}
      if(master)await importMasterCandidate(master);
      if(address)await importAddressCandidate(address);
      let bueroImported=false;
      if(buero){try{await window.__importBueroverwaltungWorkbook(buero.file,buero.book);bueroImported=true}catch(error){console.warn(error)}}
      const parts=[master?'Stammdaten erkannt.':'Stammdaten fehlen.',address?'Adressverzeichnis erkannt.':'Adressverzeichnis fehlt.'];
      if(buero)parts.push(bueroImported?'Büroorganisation erkannt.':'Büroorganisation konnte nicht übernommen werden.');
      if(jsonFile)parts.push(jsonImported?'Datensicherung übernommen.':'Datensicherung konnte nicht übernommen werden.');
      if(credentialsJsonFile)parts.push(credImported?'Zugangsdaten übernommen.':'Zugangsdaten konnten nicht übernommen werden.');
      if(calendarTodoJsonFile)parts.push(calTodoImported?'Kalender & Aufgaben übernommen.':'Kalender & Aufgaben konnten nicht übernommen werden.');
      setImportStatus(`Ordnersuche abgeschlossen. ${parts.join(' ')}`,(master&&address)?'ok':'warn');
      return;
    }

    /* Echter Mehrfall-Ordner: pro erkanntem Namensschlüssel Stammdaten + passendes
       Adressverzeichnis + passende Datensicherung importieren (Reihenfolge wie im bestehenden
       Einzelfall-Pfad: JSON zuerst, dann Stammdaten, dann Adressverzeichnis). Jeder importMaster-
       Aufruf registriert den Fall automatisch in der Registry (siehe case-registry-v161). */
    let importedCount=0;
    const notes=[];
    for(const key of distinctKeys){
      const m=masters.find(x=>x.key===key);
      const a=addresses.find(x=>x.key===key);
      const j=jsonFiles.find(f=>caseKeyFromFilenameV161(f.name)===key);
      if(j){try{await importProject(j)}catch(error){console.warn(error)}}
      try{
        await importMasterCandidate(m);
        if(a)await importAddressCandidate(a);
        importedCount++;
        if(!a)notes.push(`„${m.file.name}“: kein passendes Adressverzeichnis gefunden`);
        // Gleicher Bug wie im ZIP-Mehrfall-Pfad (importMultiCaseBackupZip): importProject() (JSON) oben
        // ersetzt state.files komplett durch den Datensicherungsstand - fehlt in diesem Ordner ein
        // eigenes, frisches Adressverzeichnis fuer den Fall, blieb state.files.address dadurch
        // faelschlich ein wahrer Dateiname, obwohl state.caseData.contacts tatsaechlich leer ist
        // (Adressbuch-Button zeigte "erledigt", Adressbuch-Indikator zeigte "nicht geladen").
        if(!a&&j&&!(state.caseData?.contacts||[]).length)state.files.address='';
      }catch(error){console.warn(error);notes.push(`„${m.file.name}“ konnte nicht eingelesen werden`)}
    }
    const unmatchedMasters=masters.filter(m=>!m.key).length;
    const unmatchedAddresses=addresses.filter(a=>!distinctKeys.includes(a.key)).length;
    if(unmatchedMasters)notes.push(`${unmatchedMasters} Stammdaten-Datei(en) ohne erkennbares Namensmuster übersprungen`);
    if(unmatchedAddresses)notes.push(`${unmatchedAddresses} Adressverzeichnis(se) ohne zugeordneten Fall übersprungen`);
    let bueroImported=false;
    if(buero){try{await window.__importBueroverwaltungWorkbook(buero.file,buero.book);bueroImported=true}catch(error){console.warn(error)}}
    setImportStatus(`${importedCount} Fälle aus dem Ordner eingelesen.${bueroImported?' Büroorganisation übernommen.':''}${credImported?' Zugangsdaten übernommen.':''}${calTodoImported?' Kalender & Aufgaben übernommen.':''}${notes.length?' Hinweis: '+notes.join('; ')+'.':''}`,notes.length?'warn':'ok');
    toast(`${importedCount} Fälle wurden aus dem Ordner eingelesen.`);
    try{if(typeof updateStartImportRowState==='function')updateStartImportRowState()}catch(_e){}
  };
  try{handleFolderFiles=window.handleFolderFiles}catch(_e){}
})();
