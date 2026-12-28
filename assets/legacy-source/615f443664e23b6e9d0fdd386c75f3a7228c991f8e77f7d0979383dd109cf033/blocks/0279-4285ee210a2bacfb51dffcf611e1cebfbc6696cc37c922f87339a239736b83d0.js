
/* Version 1.61 – Sicherungsmenü für Mehrfall-Betrieb: "Alle Fälle als ZIP sichern" durchläuft
   jeden Registry-Eintrag (inkl. des gerade aktiven Falls), sichert je Fall JSON + Stammdaten-
   Excel + Adressverzeichnis-Excel in einem gemeinsamen Ordner-Präfix und lädt am Ende EIN
   gemeinsames ZIP herunter. "Nur aktuellen Fall als ZIP sichern" bleibt das bestehende
   `downloadAllBackupsZip()` unverändert. Nutzt `captureDownloadDuring()` (window-exponiert,
   siehe address-book-Skript) und tauscht dafür `state`/`parsedMasterArchive`/
   `parsedAddressArchive` je Fall NUR TEMPORÄR aus - der sichtbare Fall bleibt danach exakt
   derselbe wie vorher. */
(function(){
  'use strict';

  const ARBEITSDATEN_VERTRAG_V170='arbeitsdaten-v1';
  function arbeitsdatenJsonV170(value){return new TextEncoder().encode(JSON.stringify(value,null,2))}
  function arbeitsdatenCsvV170(rows){
    const cell=value=>{const raw=value==null?'':(typeof value==='object'?JSON.stringify(value):String(value));return /[",\r\n]/.test(raw)?'"'+raw.replace(/"/g,'""')+'"':raw};
    return new TextEncoder().encode('\ufeff'+(rows||[]).map(row=>(row||[]).map(cell).join(',')).join('\r\n'));
  }
  function arbeitsdatenSichererNameV170(value,fallback){
    const out=String(value||fallback||'Datei').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim();
    return out||String(fallback||'Datei');
  }
  function arbeitsdatenDataUrlV170(path,value,index,source){
    const raw=String(value||'');const m=/^data:([^;,]+)?(?:;charset=[^;,]+)?(;base64)?,([\s\S]*)$/i.exec(raw);if(!m)return null;
    try{
      let bytes;
      if(m[2]){const bin=atob(m[3]);bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i)}
      else bytes=new TextEncoder().encode(decodeURIComponent(m[3]));
      if(!bytes.length)return null;
      if(Array.isArray(index))index.push({path,source:source||'',mimeType:m[1]||'application/octet-stream',bytes:bytes.length});
      return {name:path,data:bytes};
    }catch(_e){return null}
  }
  function arbeitsdatenFallMedienV170(folder,caseData,index){
    const out=[];
    (caseData&&caseData.documentationEntries||[]).forEach((entry,ei)=>{
      const candidates=[];
      for(const key of ['photos','images','attachments','media']){
        const value=entry&&entry[key];if(Array.isArray(value))value.forEach((item,ii)=>candidates.push({item,key,ii}));
      }
      candidates.forEach(({item,key,ii})=>{
        const dataUrl=typeof item==='string'?item:(item&&(item.dataUrl||item.previewDataUrl||item.url));
        if(!String(dataUrl||'').startsWith('data:'))return;
        const mime=(String(dataUrl).match(/^data:([^;,]+)/)||[])[1]||'';
        const ext=mime.includes('png')?'png':(mime.includes('webp')?'webp':(mime.includes('pdf')?'pdf':'jpg'));
        const label=arbeitsdatenSichererNameV170(item&&item.name,`Dokumentation_${String(ei+1).padStart(3,'0')}_${String(ii+1).padStart(2,'0')}`);
        const path=`${folder}/Medien/${label.replace(/\.[A-Za-z0-9]+$/,'')}.${ext}`;
        const file=arbeitsdatenDataUrlV170(path,dataUrl,index,`caseData.documentationEntries[${ei}].${key}[${ii}]`);if(file)out.push(file);
      });
    });
    return out;
  }
  async function arbeitsdatenSha256V170(data){
    try{
      if(!globalThis.crypto||!globalThis.crypto.subtle)return '';
      const bytes=data instanceof Uint8Array?data:new Uint8Array(data);
      const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
      return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
    }catch(_e){return ''}
  }

  /* ONLINE-Fallsammlung (Fix 2026-07-21, Nutzerbefund „Gesamtsicherung defekt").
     Liefert Pseudo-Registry-Eintraege in GENAU der Form, die die Schleife unten erwartet
     ({label,state,masterArchive,addressArchive,archived}) - nur eben aus der Server-Fallliste
     statt aus dem lokalen window.caseRegistry. */
  const ARBEITSDATEN_DEMO_FALL_IDS_V171=new Set([
    'de300001-0000-4000-8000-000000000001','de300002-0000-4000-8000-000000000002',
    'de300003-0000-4000-8000-000000000003','de300004-0000-4000-8000-000000000004',
    'de300005-0000-4000-8000-000000000005'
  ]);
  function arbeitsdatenIstDemoFallV171(id){return ARBEITSDATEN_DEMO_FALL_IDS_V171.has(String(id||''))}
  async function onlineCaseEntriesV161(warnungen,optionen){
    const out=[];
    const opt=optionen||{};
    if(window.__demoModus){
      warnungen.push('Vorführfälle werden grundsätzlich nicht exportiert.');
      return out;
    }
    try{
      const sync=window.__onlineCaseSync;
      /* Die Blanko-Vorlagen EINMAL besorgen: im Online-Modus sind parsedMasterArchive/
         parsedAddressArchive ohnehin nur die leeren Vorlagen - befuellt werden sie beim Export
         aus state.caseData. Fehlen sie, entstehen gar keine .xlsx (zweiter Teil des Befunds:
         bei nicht-aktiven Faellen lag nur Datensicherung.json + csv/ + ods/ im Ordner). */
      let mArch=(parsedMasterArchive&&parsedMasterArchive.archive)?parsedMasterArchive:null;
      let aArch=(parsedAddressArchive&&parsedAddressArchive.archive)?parsedAddressArchive:null;
      if((!mArch||!aArch)&&sync&&typeof sync.loadBlankTemplates==='function'){
        try{
          await sync.loadBlankTemplates();
          if(!mArch&&parsedMasterArchive&&parsedMasterArchive.archive)mArch=parsedMasterArchive;
          if(!aArch&&parsedAddressArchive&&parsedAddressArchive.archive)aArch=parsedAddressArchive;
        }catch(_e){}
      }
      if(!mArch||!aArch)warnungen.push('Die Excel-Vorlagen konnten nicht geladen werden – Stammdaten/Adressverzeichnis fehlen als .xlsx (CSV und ODS sind enthalten).');
      /* Gleiche Zerlegung wie applyServerCaseToState: exportHistory/archives gehoeren zu ui bzw.
         state.archives, nicht in caseData. EIN Helfer fuer beide Quellwege (frisch/Cache),
         damit die Formen nicht auseinanderlaufen. */
      const eintragAusDaten=function(id,label,archiviert,d){
        const {exportHistory,archives,...caseDataOnly}=(d.stammdaten||{});
        return {
          caseId:id,label:label||'Fall',archived:!!archiviert,
          masterArchive:mArch,addressArchive:aArch,
          state:{
            caseData:Object.assign({},caseDataOnly,{documentationEntries:d.documentationEntries||[],contacts:d.contacts||[],derived:{}}),
            reports:d.reports||{},
            archives:Array.isArray(archives)?archives:[],
            files:{},
            ui:{caseLoaded:true,exportHistory:Array.isArray(exportHistory)?exportHistory:[]}
          }
        };
      };
      /* Der gerade geoeffnete Fall kann ungespeicherte Aenderungen haben - sein LIVE-Zustand
         schlaegt den Server-/Cache-Stand (gleiches Muster wie __dashAllCases). */
      const liveEintrag=function(id,labelErsatz,archiviert){
        return {caseId:id,label:(typeof fullName==='function'&&fullName())||labelErsatz||'Aktueller Fall',
                archived:!!archiviert,masterArchive:mArch,addressArchive:aArch,
                state:JSON.parse(JSON.stringify(state))};
      };
      if(opt.frisch&&sync&&typeof sync.fetchState==='function'&&typeof sync.list==='function'){
        /* Nutzerentscheidung 25.08.2026: fuer die Gesamtsicherung jeden Fall FRISCH vom Server
           laden statt aus dem Sitzungs-Cache - der Cache verwirft die Rechnungslegung bewusst
           (addCaseToCache, accDropped) und kann veralten; eine Sicherung daraus waere still
           unvollstaendig. SEQUENZIELL wie der v195-Vorlader: Safari laesst ueber HTTP/1.1 nur
           wenige parallele Verbindungen zu, ein Promise.all-Sturm wuerde alles andere blockieren.
           mitArchiv nimmt archivierte Faelle mit (/api/cases listet sie samt archived-Kennzeichen;
           GET /api/cases/:id/load filtert serverseitig nicht nach archived). */
        let liste=[];
        try{liste=(await sync.list(true))||[];}catch(_e){liste=[];}
        if(!liste.length){warnungen.push('Die Fallliste vom Server ist leer oder konnte nicht gelesen werden.');return out;}
        const aktivId=window.__activeServerCaseId||null;
        let nr=0;
        for(const fall of liste){
          nr++;
          if(!fall||!fall.id)continue;
          if(arbeitsdatenIstDemoFallV171(fall.id))continue;
          if(fall.archived&&!opt.mitArchiv)continue;
          try{if(typeof opt.fortschritt==='function')opt.fortschritt(nr,liste.length,fall.label||String(fall.id));}catch(_e){}
          if(aktivId&&String(fall.id)===String(aktivId)&&state&&state.caseData){
            out.push(liveEintrag(fall.id,fall.label,fall.archived));
            continue;
          }
          try{
            const d=await sync.fetchState(fall.id);
            if(!d||!d.stammdaten){warnungen.push('Fall „'+(fall.label||fall.id)+'“ lieferte keine Stammdaten und wurde übersprungen.');continue;}
            out.push(eintragAusDaten(fall.id,fall.label,fall.archived,d));
          }catch(error){
            console.error('Fall konnte für die Gesamtsicherung nicht frisch geladen werden',fall.id,error);
            warnungen.push('Fall „'+(fall.label||fall.id)+'“'+(fall.archived?' (archiviert)':'')+' konnte nicht vom Server geladen werden.');
          }
        }
        return out;
      }
      /* Cache-Pfad (bisheriges Verhalten): der Aussendienst-Modus (__adCaseEntries) ruft ohne
         Optionen auf und bleibt bewusst beim Sitzungs-Cache samt Vorlader. */
      if(sync&&typeof sync.preloadCache==='function'){
        try{await sync.preloadCache();}catch(_e){warnungen.push('Die Fallliste konnte nicht vollständig vom Server geladen werden.');}
      }
      const cache=window.__onlineCaseCache;
      if(!cache||typeof cache.forEach!=='function'){warnungen.push('Der Online-Fallspeicher ist nicht verfügbar.');return out;}
      cache.forEach(function(v,id){
        if(arbeitsdatenIstDemoFallV171(id))return;
        const d=(v&&v.data)||null;
        if(!d||!d.stammdaten){warnungen.push('Fall „'+((v&&v.label)||id)+'“ lieferte keine Stammdaten und wurde übersprungen.');return;}
        out.push(eintragAusDaten(id,v.label,false,d));
      });
      try{
        const actId=window.__activeServerCaseId;
        if(actId&&!arbeitsdatenIstDemoFallV171(actId)&&state&&state.caseData){
          const eintrag=liveEintrag(actId,'Aktueller Fall',false);
          const i=out.findIndex(function(x){return String(x.caseId)===String(actId);});
          if(i>=0)out[i]=eintrag;else out.unshift(eintrag);
        }
      }catch(_e){}
    }catch(error){
      console.error('Online-Fallsammlung für die Gesamtsicherung fehlgeschlagen',error);
      warnungen.push('Die Fallliste vom Server konnte nicht gelesen werden.');
    }
    return out;
  }

  /* Der Aussendienst-Modus (Block aussendienst-1-v1) braucht dieselbe Fallliste wie die
     Gesamtsicherung - dieser Block ist eine IIFE, daher expliziter Export statt einer zweiten,
     mit der Zeit auseinanderlaufenden Sammel-Logik. */
  window.__adCaseEntries=onlineCaseEntriesV161;
  window.downloadAllCasesZip=async function(){
    const backupMode=typeof window.__runtimeMode==='function'?window.__runtimeMode():(window.__appMode==='online'?'online':'local');
    /* Vorführdaten leben absichtlich nur im flüchtigen Demo-Paket. Ein Export aus dieser
       Sitzung würde fiktive Fälle/Fahrten wie echte Arbeitsdaten aussehen lassen. Fail closed:
       noch vor Serverabruf, Fallsammlung oder ZIP-Bau abbrechen. */
    if(backupMode==='demo'||window.__demoModus){
      toast('Demo-Daten werden nicht gesichert. Bitte für einen Arbeitsdatenexport im Online- oder Lokalmodus anmelden.');
      return;
    }
    if(backupMode==='online'){
      /* Nutzerwunsch 15.08.2026: auch online ein DIREKTER Download. Bevorzugte Quelle ist die
         serverseitige Gesamtsicherung (fail-closed veröffentlichte Snapshots) — nur sie enthält
         Dokumente/Ablage und Server-Datenbank. Gesamt-Sicherungslinien haben Vorrang; je Job
         wird vor dem Klick geprüft, ob ein abgeschlossener Snapshot vorliegt.
         Der fruehere stumme catch unterschied dabei nicht einmal "keine Sicherung vorhanden"
         von "keine Berechtigung" - die 403-Antwort der download-latest-Vorpruefung (nur
         Administratoren duerfen die Serversicherung laden) wird jetzt festgehalten und im
         Hinweis benannt. */
      let zugriffVerweigert=false;
      try{
        const antwort=await fetch('/api/documents/backup-jobs',{credentials:'same-origin'});
        if(antwort.status===403)zugriffVerweigert=true;
        const daten=antwort.ok?await antwort.json():null;
        const jobs=Array.isArray(daten?.jobs)?daten.jobs:[];
        const kandidaten=jobs.filter(j=>j&&j.id&&j?.ziel?.art==='gesamt').concat(jobs.filter(j=>j&&j.id&&j?.ziel?.art!=='gesamt'));
        for(const job of kandidaten){
          const url='/api/documents/backup-jobs/'+encodeURIComponent(job.id)+'/download-latest';
          const kontrolle=await fetch(url,{credentials:'same-origin',headers:{'Range':'bytes=0-1'}});
          try{kontrolle.body?.cancel?.()}catch(_e){}
          if(kontrolle.ok||kontrolle.status===206){
            const anker=document.createElement('a');anker.href=url;anker.download='';anker.rel='noopener';
            document.body.appendChild(anker);anker.click();anker.remove();
            toast('Die jüngste serverseitige Gesamtsicherung wird heruntergeladen.');
            return;
          }
          if(kontrolle.status===403)zugriffVerweigert=true;
        }
      }catch(_e){}
      /* Nutzerentscheidung 25.08.2026: keine Sackgasse mehr. Ist keine Serversicherung abrufbar,
         faehrt der Online-Zweig nach EINER ehrlichen Rueckfrage in den Browser-ZIP-Bau unten
         fort (gleiche Struktur wie im Lokalmodus); Abbrechen bleibt moeglich. */
      const grund=zugriffVerweigert
        ?'Der Abruf der serverseitigen Gesamtsicherung wurde verweigert – sie dürfen nur Administratoren herunterladen.'
        :'Es liegt keine abgeschlossene serverseitige Gesamtsicherung vor.';
      if(!confirm(grund
        +'\n\nDer Export wird jetzt direkt im Browser aus den Serverdaten gebaut. Er enthält die Arbeitsdaten aller Fälle und der Büro-Organisation.'
        +'\n\nNICHT enthalten sind die Dateien des Dokumentenspeichers und die Server-Datenbank – die gibt es nur in der serverseitigen Gesamtsicherung (Datei-Explorer → Einstellungen → Sicherung & Synchronisation).'
        +'\n\nExport im Browser bauen?'))return;
    }
    if(backupMode==='fieldService'){
      toast('Eine Außendienstdatei ist keine Gesamtsicherung.');
      return;
    }
    if(typeof window.updateActiveCaseSnapshot==='function')window.updateActiveCaseSnapshot();
    if(typeof window.captureDownloadDuring!=='function'){toast('Sammel-Sicherung ist nicht verfügbar.');return}

    const originalState=state,originalMaster=parsedMasterArchive,originalAddress=parsedAddressArchive;
    const originalPicker=window.showSaveFilePicker;
    const allEntries=[];
    const warnungen=[];
    const arbeitsMedienIndex=[];
    let casesWithData=0;
    const localRequiredCounts={json:0,master:0,address:0};
    /* ECHTER BUG (Nutzerbefund 2026-07-21): hier wurde AUSSCHLIESSLICH window.caseRegistry
       durchlaufen - ein rein lokaler Zwischenspeicher, in den serverseitig angelegte Faelle NIE
       gelangen (openServerCase ruft updateActiveCaseSnapshot nicht auf). Die Fallliste der
       Datenadministration daneben liest dagegen /api/cases. Folge: von Hand angelegte Faelle
       fehlten still im ZIP, ohne jede Warnung. Online daher jetzt die SERVER-Liste als Quelle. */
    let registrySnapshot=[...(window.caseRegistry||[])];
    let boJsonNutzerlisteFehlt=false,boJsonModuldatenFehlen=false,boJsonModuldatenGrund='',boArbeitsdatenFehlen=false;
    /* Nutzerlauf 25.08.2026: der Bau der Betreuungsorganisation scheiterte, und die ZIP sah trotzdem
       nach einer vollstaendigen Sicherung aus - der Fehler wanderte nur in die Konsole. Deshalb wird
       jeder Fehlschlag hier festgehalten und weiter unten SICHTBAR gemacht (FEHLER-Datei in der ZIP,
       Warn-Toast statt Erfolgs-Toast, Zusatzzeile ganz oben in WAS-FEHLT.txt). */
    let boFehlschlag=null;
    if(window.__appMode==='online'){
      /* Nutzerentscheidung 25.08.2026: FRISCH je Fall vom Server laden (statt des Cache-Stands,
         dem die Rechnungslegung fehlt - siehe addCaseToCache/accDropped) und MIT archivierten
         Faellen - deren archived-Kennzeichen fuehrt sie unten in die vorhandene Archiv/-Ordner-
         Logik. Fortschritt sichtbar wie bei anderen langen Ablaeufen (__workToast, vgl. OCR/Export),
         weil das sequenzielle Laden vieler Faelle dauern kann. */
      try{window.__workToast&&window.__workToast.start('gesamtexport',{title:'Gesamtexport (ZIP)',message:'Falldaten werden vom Server geladen …',progress:.03});}catch(_e){}
      const serverEntries=await onlineCaseEntriesV161(warnungen,{frisch:true,mitArchiv:true,fortschritt:function(nr,gesamt,label){
        try{window.__workToast&&window.__workToast.update('gesamtexport',{title:'Gesamtexport (ZIP)',message:'Fall '+nr+' von '+gesamt+' wird geladen: '+label,current:nr,total:gesamt});}catch(_e){}
      }});
      try{window.__workToast&&window.__workToast.update('gesamtexport',{title:'Gesamtexport (ZIP)',message:'ZIP-Datei wird zusammengestellt …',progress:.9});}catch(_e){}
      if(serverEntries.length)registrySnapshot=serverEntries;
      else warnungen.push('Es konnten keine Fälle vom Server gelesen werden – gesichert wurde nur, was lokal vorlag.');
    }
    if(!registrySnapshot.length){
      // Nutzerfund Runde 8: ein leerer caseRegistry (haeufigster Fall bei nur einem geladenen Fall)
      // delegierte bisher per fruehem return komplett an downloadAllBackupsZip() - dabei wurde der
      // gesamte nachfolgende Code dieser Funktion (buero-weite Buerverwaltung-Excel, Zugangsdaten-JSON)
      // uebersprungen, sodass "Gesamtsicherung" fuer diesen haeufigen Fall unvollstaendig blieb. Jetzt:
      // dieselbe Einzelfall-Sammlung wie "Fallsicherung (ZIP)" nutzen, aber ohne fruehe Rueckkehr -
      // die Funktion laeuft danach normal in den buero-weiten Abschnitt weiter.
      if(caseHasData()&&typeof window.__collectSingleCaseBackupEntries==='function'){
        try{
          const singleEntries=await window.__collectSingleCaseBackupEntries();
          allEntries.push(...singleEntries);
          if(singleEntries.length){
            casesWithData++;
            if(singleEntries.some(e=>/Datensicherung\.json$/.test(e.name)))localRequiredCounts.json++;
            if(singleEntries.some(e=>/Stammdaten\.xlsx$/.test(e.name)))localRequiredCounts.master++;
            if(singleEntries.some(e=>/Adressverzeichnis\.xlsx$/.test(e.name)))localRequiredCounts.address++;
          }
        }catch(error){console.error('Einzelfall-Sicherung für Komplettsicherung fehlgeschlagen',error);warnungen.push('Der aktuell geöffnete Fall konnte nicht gesichert werden.')}
      }
    }else{
    try{
      window.showSaveFilePicker=undefined;
      for(const regEntry of registrySnapshot){
        if(!regEntry?.state)continue;
        state=JSON.parse(JSON.stringify(regEntry.state));
        parsedMasterArchive=regEntry.masterArchive||null;
        parsedAddressArchive=regEntry.addressArchive||null;
        const ensuredLocal=(backupMode==='local'&&window.__ensureLocalWorkbookArchives073)
          ?await window.__ensureLocalWorkbookArchives073({forBackup:true})
          :{masterCreated:false,addressCreated:false};
        const stamp=fileTimestamp(),person=fileNamePerson();
        // Plan Abschnitt AL, Phase 1: archivierte Faelle landen in einem eigenen Archiv/-Unterordner
        // der Komplettsicherung-ZIP-Datei statt lose neben den aktuellen Faellen. regEntry.archived
        // kommt lokal aus der caseRegistry (siehe sortedRegistryV161-Kommentar) und seit 25.08.2026
        // auch online: die frische Fallsammlung (onlineCaseEntriesV161, mitArchiv) nimmt archivierte
        // Server-Faelle mit archived-Kennzeichen auf, damit sie hier in denselben Ordner laufen.
        // Fallordner nach Nutzerwunsch: „Nachname, Vorname (Aktenzeichen)" - aus den Personendaten des
        // Falls rekonstruiert (regEntry.label ist zwar meist schon „Nachname, Vorname", enthält aber kein
        // Aktenzeichen). Fällt ohne Namen auf label/person zurück.
        const azFolder=String((state.caseData&&state.caseData.care&&state.caseData.care.fileNumber)||'').trim();
        const persFolder=(state.caseData&&state.caseData.person)||{};
        const nameLV=[persFolder.lastName,persFolder.firstName].filter(Boolean).join(', ')||String(regEntry.label||person);
        const folderName=(nameLV+(azFolder?` (${azFolder})`:'')).replace(/[\\/:*?"<>|]/g,'_');
        const folder=(regEntry.archived?'Archiv/':'')+folderName;
        let addedForCase=0;
        let masterBytesForOds=null,addressBytesForOds=null;
        try{
          const jsonBytes=await window.captureDownloadDuring(()=>exportProject());
          if(jsonBytes){allEntries.push({name:`${folder}/${stamp} ${person} Datensicherung.json`,data:jsonBytes});addedForCase++;if(backupMode==='local')localRequiredCounts.json++}
        }catch(error){console.error('JSON-Sicherung für',regEntry.label,'fehlgeschlagen',error);warnungen.push('Datensicherung (JSON) für „'+(regEntry.label||'Fall')+'“ fehlgeschlagen.')}
        if(parsedMasterArchive?.archive){
          try{
            if(backupMode==='local'&&(ensuredLocal.masterCreated||state.files?.masterOrigin==='embedded')){
              const storageKey=typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02';
              localStorage.removeItem(storageKey+':last-stammdaten-excel-hash');
              localStorage.removeItem(storageKey+':last-doku-excel-hash');
            }
            masterBytesForOds=await window.captureDownloadDuring(()=>phase4DownloadUpdatedWorkbook())||new Uint8Array(parsedMasterArchive.archive.buffer);
            allEntries.push({name:`${folder}/${stamp} ${person} Stammdaten.xlsx`,data:masterBytesForOds});addedForCase++;if(backupMode==='local')localRequiredCounts.master++;
            try{const _p=regEntry?.state?.caseData?.person?.photo;if(_p){const _b64=String(_p).split(',')[1]||'';if(_b64){const _bin=atob(_b64);const _u=new Uint8Array(_bin.length);for(let _i=0;_i<_bin.length;_i++)_u[_i]=_bin.charCodeAt(_i);allEntries.push({name:`${folder}/${stamp} ${person} Passfoto.jpg`,data:_u});}}}catch(_e){}
          }catch(error){console.error('Stammdaten-Excel für',regEntry.label,'fehlgeschlagen',error);warnungen.push('Stammdaten-Excel für „'+(regEntry.label||'Fall')+'“ fehlgeschlagen.')}
        }
        if(parsedAddressArchive?.archive){
          try{
            if(backupMode==='local'&&(ensuredLocal.addressCreated||state.files?.addressOrigin==='embedded'))window.addressbookReflowAllForBlankTemplate?.();
            addressBytesForOds=await window.captureDownloadDuring(()=>addressbookDownloadUpdated())||new Uint8Array(parsedAddressArchive.archive.buffer);
            allEntries.push({name:`${folder}/${stamp} ${person} Adressverzeichnis.xlsx`,data:addressBytesForOds});addedForCase++;if(backupMode==='local')localRequiredCounts.address++;
          }catch(error){console.error('Adressverzeichnis-Excel für',regEntry.label,'fehlgeschlagen',error);warnungen.push('Adressverzeichnis-Excel für „'+(regEntry.label||'Fall')+'“ fehlgeschlagen.')}
        }
        try{allEntries.push(...arbeitsdatenFallMedienV170(folder,state.caseData||{},arbeitsMedienIndex))}
        catch(error){console.error('Gespeicherte App-Medien für',regEntry.label,'fehlgeschlagen',error);warnungen.push('Gespeicherte App-Medien für „'+(regEntry.label||'Fall')+'“ konnten nicht vollständig exportiert werden.')}
        /* LOKALER MODUS: die rohen Excel-Bytes werden bewusst nicht im localStorage gehalten
           (siehe caseRegistry-Laden, masterArchive:null). Nach einem Reload hat deshalb nur der
           AKTIVE Fall seine Arbeitsmappen - fuer alle uebrigen entstehen keine .xlsx. Das wurde
           bisher stillschweigend uebersprungen; hier bewusst NICHT die Mappe eines anderen Falls
           als Ersatz nehmen (das wuerde fremde Falldaten in die Datei tragen), sondern melden. */
        if(!parsedMasterArchive?.archive||!parsedAddressArchive?.archive){
          warnungen.push('Für „'+(regEntry.label||'Fall')+'“ fehlen die Excel-Dateien (Fall war nicht geöffnet – CSV und ODS sind enthalten).');
        }
        try{
          const enc=new TextEncoder();
          const stammdatenRows=flattenStammdatenToRows(state.caseData||{});
          allEntries.push({name:`${folder}/csv/${stamp} ${person} Stammdaten.csv`,data:enc.encode(rowsToCsv(stammdatenRows))});
          allEntries.push({name:`${folder}/ods/${stamp} ${person} Stammdaten.ods`,data:await stammdatenToOdsBytes(state.caseData||{},masterBytesForOds)});
          const contactRows=contactsToRows(state.caseData?.contacts||[]);
          allEntries.push({name:`${folder}/csv/${stamp} ${person} Adressverzeichnis.csv`,data:enc.encode(rowsToCsv(contactRows))});
          allEntries.push({name:`${folder}/ods/${stamp} ${person} Adressverzeichnis.ods`,data:await adressverzeichnisToOdsBytes(state.caseData?.contacts||[],addressBytesForOds)});
          for(const e of curatedFachCsvEntries(state.caseData||{},n=>`${folder}/csv/${stamp} ${person} ${n}.csv`))allEntries.push(e);
          addedForCase+=4;
        }catch(error){console.error('CSV/ODS-Ausgabe für',regEntry.label,'fehlgeschlagen',error);warnungen.push('CSV/ODS-Ausgabe für „'+(regEntry.label||'Fall')+'“ fehlgeschlagen.')}
        if(addedForCase)casesWithData++;
      }
    }finally{
      state=originalState;parsedMasterArchive=originalMaster;parsedAddressArchive=originalAddress;
      window.showSaveFilePicker=originalPicker;
    }
    }
    // Nutzerfund: exportProject() wird in der obigen Schleife zwar bereits pro Fall aufgerufen (inkl.
    // der mehrfach gewrappten Hash-Schreibfunktionen, die den "sicher zu schliessen"-Status steuern -
    // siehe v96-status-and-history-fixes/v15713 weiter oben in der Datei) - dabei wird `state` aber pro
    // Fall komplett ausgetauscht, sodass am Ende der Schleife der ZULETZT verarbeitete Registry-Eintrag
    // den Hash "gewinnt", nicht zwingend der gerade aktiv geoeffnete Fall. Ergebnis (per Nutzer gemeldet):
    // selbst direkt NACH einer vollstaendigen Komplettsicherung blieb die Schliessen-Sicherheitspruefung
    // (window.v15772ClosingStatus/beforeunload-Warnung/automatischer Wipe) auf "nicht gesichert", weil
    // fuer GENAU den jetzt wieder aktiven Zustand nie ein passender Hash geschrieben wurde. Hier nach der
    // Wiederherstellung des aktiven Zustands ein zusaetzlicher, per captureDownloadDuring unterdrueckter
    // exportProject()-Aufruf (exakt dieselbe Technik wie oben je Fall in der Schleife) - schreibt dieselben
    // Hash-Schluessel wie eine manuelle "Datensicherung (JSON)" fuer den aktiven Fall, ohne einen zweiten
    // sichtbaren Download auszuloesen.
    if(caseHasData()&&typeof window.captureDownloadDuring==='function'){
      try{await window.captureDownloadDuring(()=>exportProject())}
      catch(error){console.error('Schliess-Sicherheitsstatus nach Komplettsicherung konnte nicht aktualisiert werden.',error)}
    }
    // Nutzerwunsch Runde 8: die buero-weite (nicht fall-gebundene) Buerverwaltung-Excel gehoert mit
    // in die Komplettsicherung - einmalig auf oberster ZIP-Ebene, nicht pro Fall-Unterordner, da sie
    // Finanzen/Ausgangsrechnungen/Fahrtkostennachweis/Betreuungsuebersicht buero-weit zusammenfasst.
    // Nur im Online-Modus verfuegbar (buerverwaltung-export-script-v1 haengt an Server-Endpunkten).
    // Grosse Buero-Runde: die Komplettsicherung traegt die zentrale Betreuungsorganisations-Mappe
    // in ALLEN drei Formaten - Excel (1:1-Nachbau inkl. Datenvorgaben), ODS (alle Arbeitsblaetter)
    // und CSV-Satz (eine Datei je Blatt, reine Werte). Ein Aufruf bedient beide Modi.
    if(typeof window.__bueroorgBuildAll==='function'){
      try{
        const {xlsx:boXlsx,ods:boOds,csvs:boCsvs}=await window.__bueroorgBuildAll();
        const boEnc=new TextEncoder();
        allEntries.push({name:`Büroorganisation/${fileTimestamp()} Betreuungsorganisation.xlsx`,data:boXlsx});
        allEntries.push({name:`Büroorganisation/${fileTimestamp()} Betreuungsorganisation.ods`,data:boOds});
        for(const c of (boCsvs||[]))allEntries.push({name:`Büroorganisation/csv/Betreuungsorganisation/${c.name}.csv`,data:boEnc.encode(c.text)});
        // Backup-Audit 2026-07-17: die Betreuungsorganisation auch als JSON beilegen - sie trägt
        // (anders als die Excel) zusätzlich die Unterschriften-Bilder (signatureImages) und ist der
        // verlustfreie Restore-Weg über Datenadministration -> Büroorganisation-JSON-Import.
        // Vervollständigt 25.08.2026: bisher lief hier die ROHE Sammlung (__bueroorgCollectData) -
        // der JSON in der ZIP fehlten damit genau die Bestände, die den verlustfreien Weg ausmachen:
        // KI-Chat-Verläufe, Fallbeginn/-abschluss-Läufe, Kontaktmonitor, Qualifikationen,
        // Vorschlagslisten, Karten-Einstellungen, Stammdaten-Vorschläge und die Datenschutz-
        // Dokumentation. Jetzt sammelt dieselbe angereicherte Funktion wie der Einzel-Export der
        // Datenadministration. Seit 25.08.2026 wird die ZIP auch ONLINE im Browser gebaut
        // (Rückfall, wenn keine Serversicherung abrufbar ist) - die Sammel-Funktion trägt die
        // Modus-Weiche selbst (isBueroLocalMode) und liest online die Server-Endpunkte. Rückfall auf die
        // rohe Sammlung, falls der später in der Datei definierte Datenadministrations-Block
        // (Blockreihenfolge!) einmal nicht geladen sein sollte.
        if(typeof window.__bueroorgCollectDataAngereichert==='function'||typeof window.__bueroorgCollectData==='function'){
          try{
            const boData=await (typeof window.__bueroorgCollectDataAngereichert==='function'?window.__bueroorgCollectDataAngereichert():window.__bueroorgCollectData());
            /* Fuer die WAS-FEHLT-Datei festhalten, ob die Nicht-Admin-Schranken griffen: boFetch
               liefert bei 403 still null (Nutzerliste/Moduldaten) - das soll die ZIP ehrlich
               benennen statt still zu fehlen. */
            if(window.__appMode==='online'){
              boJsonNutzerlisteFehlt=!(boData&&Array.isArray(boData.users)&&boData.users.length);
              boJsonModuldatenFehlen=!(boData&&boData.moduleData);
              boJsonModuldatenGrund=(boData&&boData.__moduleDatenStatus)||'';
              boArbeitsdatenFehlen=!(boData&&boData.workExport);
            }
            const boPayload={type:'bueroorganisation',version:1,exportedAt:new Date().toISOString(),data:boData};
            allEntries.push({name:`Büroorganisation/${fileTimestamp()} Betreuungsorganisation.json`,data:boEnc.encode(JSON.stringify(boPayload,null,2))});

            const lokalAssignments=(registrySnapshot||[]).map(entry=>({caseId:entry.caseId||'',caseLabel:entry.label||'',archived:!!entry.archived,ownerUserId:null,ownerUsername:'',access:[]}));
            const work=boData.workExport||{
              type:'betreuungsbuero-arbeitsdaten-zusatz',version:1,exportedAt:new Date().toISOString(),
              users:Array.isArray(boData.users)?boData.users:[],caseAssignments:lokalAssignments,
              processingHistory:[],documentIndex:Array.isArray(boData.moduleData&&boData.moduleData.docFiles)?boData.moduleData.docFiles:[],
              exclusions:{documentBytes:true,databaseImage:true,sessions:true,serverCredentials:true,recoveryFiles:true,synchronizationJournal:true,demoModeData:true}
            };
            allEntries.push({name:'Büroorganisation/Arbeitsdaten/Benutzer Rollen Zuständigkeiten.json',data:arbeitsdatenJsonV170({type:'benutzer-rollen-zustaendigkeiten',version:1,exportedAt:work.exportedAt,users:work.users||[],caseAssignments:work.caseAssignments||[]})});
            allEntries.push({name:'Büroorganisation/Arbeitsdaten/Verarbeitungsverlauf.json',data:arbeitsdatenJsonV170({type:'verarbeitungsverlauf',version:1,exportedAt:work.exportedAt,entries:work.processingHistory||[]})});
            allEntries.push({name:'Büroorganisation/Arbeitsdaten/Dokumentenindex.json',data:arbeitsdatenJsonV170({type:'dokumentenindex-ohne-dateien',version:1,exportedAt:work.exportedAt,documents:work.documentIndex||[]})});
            const diRows=[['ID','Bereich','Fall-ID','Fall','Ordner','Dateiname','MIME-Typ','Bytes','Seiten','SHA-256','OCR-Status','Gelöscht am','Erstellt am','Geändert am']];
            (work.documentIndex||[]).forEach(item=>diRows.push([item.id,item.area,item.caseId,item.caseLabel,item.folderPath||item.folderId,item.name,item.mimeType||item.mime_type,item.size,item.pages,item.sha256,item.ocrStatus||item.ocr_status,item.deletedAt||item.deleted_at,item.createdAt||item.created_at,item.updatedAt||item.updated_at]));
            allEntries.push({name:'Büroorganisation/Arbeitsdaten/Dokumentenindex.csv',data:arbeitsdatenCsvV170(diRows)});
            (boData.signatureImages||[]).forEach((signature,index)=>{
              const dataUrl=typeof signature==='string'?signature:(signature&&(signature.dataUrl||signature.url));
              if(!String(dataUrl||'').startsWith('data:'))return;
              const mime=(String(dataUrl).match(/^data:([^;,]+)/)||[])[1]||'';
              const ext=mime.includes('png')?'png':(mime.includes('webp')?'webp':'jpg');
              const label=arbeitsdatenSichererNameV170(signature&&signature.name,`Unterschrift_${String(index+1).padStart(2,'0')}`);
              const path=`Büroorganisation/Arbeitsdaten/Medien/Unterschriften/${label.replace(/\.[A-Za-z0-9]+$/,'')}.${ext}`;
              const file=arbeitsdatenDataUrlV170(path,dataUrl,arbeitsMedienIndex,`signatureImages[${index}]`);if(file)allEntries.push(file);
            });
          }catch(error){console.error('Büroorganisation-JSON für Komplettsicherung fehlgeschlagen',error);boFehlschlag={teile:'die JSON (verlustfreier Restore-Weg)',message:String(error&&error.message||error)};}
        }
      }catch(error){console.error('Büroorganisation für Komplettsicherung fehlgeschlagen',error);boFehlschlag={teile:'die Mappe (xlsx/ods/csv) UND die JSON',message:String(error&&error.message||error)};}
    }
    /* Fail-visible statt Konsolen-Fluestern: eine unuebersehbare Textdatei DIREKT im
       Büroorganisation-Ordner der ZIP benennt Zeitpunkt, Fehler und Tragweite - und der
       Fehlschlag laeuft zusaetzlich in die warnungen-Liste (UNVOLLSTAENDIG-Hinweis nach dem
       Download). BOM + CRLF wie WAS-FEHLT.txt, damit der Windows-Editor sauber anzeigt. */
    if(boFehlschlag){
      const boFzeilen=[
        'FEHLER: Betreuungsorganisation in dieser Sicherung UNVOLLSTÄNDIG',
        '================================================================',
        '',
        'Zeitpunkt: '+new Date().toLocaleString('de-DE'),
        'Fehlermeldung: '+boFehlschlag.message,
        '',
        'In DIESEM Export fehlen: '+boFehlschlag.teile+' der Betreuungsorganisation.',
        'Dieser Export darf deshalb NICHT als vollständige Sicherung gelten.',
        'Bitte die Sicherung nach Behebung der Ursache wiederholen.'
      ];
      allEntries.push({name:'Büroorganisation/FEHLER Betreuungsorganisation.txt',data:new TextEncoder().encode('\ufeff'+boFzeilen.join('\r\n'))});
      warnungen.push('Betreuungsorganisation: '+boFehlschlag.teile+' fehlt/fehlen im ZIP ('+boFehlschlag.message+').');
    }
    // Nutzerwunsch: büroweite Fahrtenbuch-/Fahrtkosten-Daten (mileageTrips/mileageVehicles) einmalig auf
    // oberster ZIP-Ebene mitsichern - als CSV (Fahrten + Fahrzeuge) und 2-Blatt-ODS. KEIN Einzeldownload
    // im Fahrtenbuch-Modul; nur hier in der Gesamtsicherung.
    if(typeof window.__mileageBackupFiles==='function'){
      try{
        const mb=await window.__mileageBackupFiles();
        const mEnc=new TextEncoder();
        if(mb.xlsx&&mb.xlsx.length)allEntries.push({name:`Büroorganisation/Fahrtenbuch/${fileTimestamp()} Fahrtenbuch (alle Fahrten).xlsx`,data:mb.xlsx});
        allEntries.push({name:`Büroorganisation/Fahrtenbuch/${fileTimestamp()} Fahrtenbuch (alle Fahrten).csv`,data:mEnc.encode('\ufeff'+mb.csv)});
        allEntries.push({name:`Büroorganisation/Fahrtenbuch/${fileTimestamp()} Fahrzeuge.csv`,data:mEnc.encode('\ufeff'+mb.vcsv)});
        if(mb.ods&&mb.ods.length)allEntries.push({name:`Büroorganisation/Fahrtenbuch/${fileTimestamp()} Fahrtenbuch (alle Fahrten).ods`,data:mb.ods});
      }catch(error){console.error('Fahrtenbuch-Sicherung für Komplettsicherung fehlgeschlagen',error)}
    }
    // Kuratierte Basis-Vorlagen (leer) mitsichern (Nutzerwunsch): Ordner Büroorganisation/Vorlagen -
    // NUR Sicherung, wird NICHT wieder eingelesen. Aus dem eingebetteten Vorlagen-Speicher.
    try{
      if(typeof window.__curatedTemplateKinds==='function'){
        for(const kind of window.__curatedTemplateKinds()){
          const tb=(typeof window.__curatedTemplateBytesAsync==='function')?await window.__curatedTemplateBytesAsync(kind):window.__curatedTemplateBytes(kind);
          if(tb&&tb.length)allEntries.push({name:`Büroorganisation/Vorlagen/${window.__curatedTemplateName(kind)} (Vorlage).xlsx`,data:tb});
        }
      }
    }catch(_e){}
    // Das Bürologo bleibt im lokalen Modus Teil seines vorhandenen Browserzustands;
    // ein Serverabruf gehört nicht in diesen lokalen Arbeitsdatenexport.
    // Nutzerwunsch "immer alles runterladen, auch wenn leer": Zugangsdaten (JSON) IMMER mit in die
    // Komplettsicherung - unabhaengig vom Modus, auch wenn keine hinterlegt sind (leere Struktur).
    if(typeof window.__credentialsJsonPayloadAlways==='function'){
      try{
        const credPayload=window.__credentialsJsonPayloadAlways();
        // Der lokale Arbeitsdatenexport enthält ausschließlich die ausdrücklich
        // im lokalen Browserzustand vorhandenen Zugangsdaten. Admin-/Server-Secrets
        // werden weder abgefragt noch als Klartextdatei erzeugt.
        const enc=new TextEncoder();
        allEntries.push({name:`Büroorganisation/${fileTimestamp()} Zugangsdaten.json`,data:enc.encode(JSON.stringify(credPayload,null,2))});
      }catch(error){console.error('Zugangsdaten-JSON für Komplettsicherung fehlgeschlagen',error)}
    }
    // Nutzerwunsch: Kalender-/Aufgaben-JSON IMMER mitsichern - in BEIDEN Modi (online serverseitig
    // gelesen, lokal aus localStorage) und auch wenn leer.
    if(typeof window.__calendarTodoPayloadAny==='function'){
      try{
        const calTodoPayload=await window.__calendarTodoPayloadAny();
        const enc=new TextEncoder();
        allEntries.push({name:`Büroorganisation/${fileTimestamp()} Kalender Aufgaben.json`,data:enc.encode(JSON.stringify(calTodoPayload,null,2))});
      }catch(error){console.error('Kalender-/Aufgaben-JSON für Komplettsicherung fehlgeschlagen',error)}
    }
    if(window.__tabellenvertraegeV170){
      allEntries.push({name:'Büroorganisation/Arbeitsdaten/Tabellenvertraege.json',data:arbeitsdatenJsonV170(window.__tabellenvertraegeV170)});
    }
    allEntries.push({name:'Büroorganisation/Arbeitsdaten/Medienindex.json',data:arbeitsdatenJsonV170({type:'app-medienindex',version:1,exportedAt:new Date().toISOString(),entries:arbeitsMedienIndex})});
    // Sitzungen, Sync-Journal und Sicherheits-/Recovery-Daten gehören weiterhin ausschließlich
    // in die serverseitige Gesamtsicherung. Portabel enthalten sind dagegen Nutzer-/Rollen-
    // Zuordnungen und der fachliche Verarbeitungsverlauf (ohne Passwort-Hashes oder Tokens).
    /* Nutzerentscheidung 25.08.2026: der online im Browser gebaute Export benennt seine Grenzen
       selbst - eine kleine Textdatei im Wurzelordner sagt ehrlich, was konstruktionsbedingt fehlt
       und was enthalten ist (die Rueckfrage vor dem Bau nennt nur die Kurzfassung). BOM + CRLF,
       damit der Windows-Editor Umlaute und Zeilenumbrueche korrekt zeigt (wie die CSV-Ausgaben). */
    if(backupMode==='online'&&allEntries.length){
      try{
        const fehltZeilen=[
          'WAS DIESER EXPORT ENTHÄLT – UND WAS NICHT',
          '=========================================',
          '',
          'Diese ZIP wurde direkt im Browser aus den Serverdaten gebaut („Gesamtexport (ZIP)“ im',
          'Online-Modus, ohne abrufbare serverseitige Gesamtsicherung).',
          '',
          'ENTHALTEN:',
          '- Je Fall (archivierte Fälle unter „Archiv/“): Datensicherung.json mit dem kompletten',
          '  Arbeitsstand (inkl. Rechnungslegung – je Fall frisch vom Server geladen), Stammdaten',
          '  und Adressverzeichnis als .xlsx (aus den Blanko-Vorlagen befüllt), CSV- und ODS-',
          '  Ausgaben, ggf. Passfoto.',
          '- Büroorganisation: Betreuungsorganisation als .xlsx/.ods/.csv und als JSON, Fahrtenbuch,',
          '  Kalender/Aufgaben, Zugangsdaten (nur die im Browser hinterlegten), leere Vorlagen.',
          '- Nutzer, Rollen, Fallzuständigkeiten und der fachliche Verarbeitungsverlauf als',
          '  lesbare JSON-Dateien; Dokumentenindex als JSON und CSV (jeweils ohne Datei-Bytes).',
          '- Bereits im App-Zustand gespeicherte Medien samt Medienindex.',
          '',
          'NICHT ENTHALTEN (konstruktionsbedingt):',
          '- Die Dateien des Dokumentenspeichers (Aktenordner/Ablage auf dem Server).',
          '- Das vollständige Abbild der Server-Datenbank, Sitzungen und das technische Sync-Journal.',
          '- Server-Zugangsdaten und Karten-API-Schlüssel: bewusster Grundsatz – Admin-/Server-',
          '  Geheimnisse werden nie als Klartextdatei erzeugt.',
          '- Die verschlüsselten Recovery-Dateien Sicherheit.json.enc und Zugangsdaten.json.enc.',
          '- Vorführdaten des Demo-Modus (bewusst vollständig ausgeschlossen).',
          '- Anlagen der Dokumentation nur in der bereits im App-Zustand gespeicherten Form',
          '  (Bilder können verkleinert sein).'
        ];
        /* Bau-Fehlschlag der Betreuungsorganisation gehoert als ERSTE Zeile in die Datei -
           wer nur WAS-FEHLT.txt oeffnet, darf die Luecke nicht uebersehen. */
        if(boFehlschlag)fehltZeilen.unshift('ACHTUNG: Die Betreuungsorganisation fehlt in dieser ZIP – der Bau schlug fehl ('+boFehlschlag.teile+' fehlt/fehlen). Details: „Büroorganisation/FEHLER Betreuungsorganisation.txt“.','');
        if(boJsonNutzerlisteFehlt)fehltZeilen.push('- Die Büroorganisation-JSON enthält KEINE Nutzerliste – der Abruf blieb leer (Admin-Recht erforderlich).');
        if(boJsonModuldatenFehlen)fehltZeilen.push('- Die Büroorganisation-JSON enthält KEINE Moduldaten (Personenregister mit den Personen-IDs, Dokumentenspeicher-Metadaten, Editorstände u. a.) – '
          +(boJsonModuldatenGrund?('der Abruf scheiterte: '+boJsonModuldatenGrund+'.'):'der Abruf blieb leer (bei fehlendem Admin-Recht ist das der Normalfall).')
          +' Die Personenliste zur Auflösung der IDs liegt als Feld „persons“ in der JSON.');
        if(boArbeitsdatenFehlen)fehltZeilen.push('- Rollen/Zuständigkeiten, Verarbeitungsverlauf und Dokumentenindex konnten nicht vom Server gelesen werden (Admin-Recht erforderlich).');
        fehltZeilen.push('','Vollständig sind diese Bestände nur in der serverseitigen Gesamtsicherung:','Datei-Explorer → Einstellungen → Sicherung & Synchronisation.');
        allEntries.push({name:'Büroorganisation/WAS-FEHLT.txt',data:new TextEncoder().encode('\ufeff'+fehltZeilen.join('\r\n'))});
      }catch(error){console.error('WAS-FEHLT.txt konnte nicht erzeugt werden',error);}
    }
    if(backupMode==='local'&&window.__ensureLocalWorkbookArchives073){
      const hasOfficeJson=allEntries.some(entry=>/^Büroorganisation\/.*Betreuungsorganisation\.json$/i.test(entry.name));
      const hasOfficeXlsx=allEntries.some(entry=>/^Büroorganisation\/.*Betreuungsorganisation\.xlsx$/i.test(entry.name));
      const missing=[];
      if(localRequiredCounts.json<casesWithData)missing.push('Fall-Datensicherung.json');
      if(localRequiredCounts.master<casesWithData)missing.push('Stammdaten.xlsx');
      if(localRequiredCounts.address<casesWithData)missing.push('Adressverzeichnis.xlsx');
      if(!hasOfficeJson)missing.push('Betreuungsorganisation.json');
      if(!hasOfficeXlsx)missing.push('Betreuungsorganisation.xlsx');
      if(boFehlschlag||missing.length){
        const detail=missing.length?missing.join(', '):(boFehlschlag?.teile||'Betreuungsorganisation');
        console.error('Lokaler Arbeitsdatenexport abgebrochen: Pflichtbestand fehlt.',detail,boFehlschlag);
        toast(`Sicherung abgebrochen: Der vollständige lokale Pflichtbestand fehlt (${detail}). Bitte erneut versuchen.`,{type:'error'});
        return;
      }
    }
    if(!allEntries.length){try{window.__workToast&&window.__workToast.close('gesamtexport');}catch(_e){}toast('Es gibt aktuell nichts zu sichern.');return}
    /* Inventar und kryptografische Prüfsummen werden ganz zuletzt aus den tatsächlich gepackten
       Einträgen berechnet. EXPORT-INFO und die Prüfsummendatei listen sich nicht selbst, damit
       kein zirkulärer Hashvertrag entsteht. */
    const inventar=[];
    for(const entry of allEntries){
      const data=entry.data instanceof Uint8Array?entry.data:new Uint8Array(entry.data);
      inventar.push({path:entry.name,bytes:data.byteLength,sha256:await arbeitsdatenSha256V170(data)});
    }
    const checksumLines=inventar.filter(item=>item.sha256).map(item=>item.sha256+'  '+item.path);
    allEntries.push({name:'Büroorganisation/Pruefsummen.sha256',data:new TextEncoder().encode(checksumLines.join('\n')+(checksumLines.length?'\n':''))});
    const exportInfo={
      type:'betreuungsbuero-arbeitsdatenexport',version:1,dataContract:ARBEITSDATEN_VERTRAG_V170,
      createdAt:new Date().toISOString(),mode:backupMode,cases:casesWithData,
      listedFileCount:inventar.length,checksums:{algorithm:'SHA-256',complete:checksumLines.length===inventar.length,file:'Büroorganisation/Pruefsummen.sha256'},
      includes:{caseWorkingData:true,officeWorkingData:true,portableUsersRolesAssignments:!boArbeitsdatenFehlen,processingHistory:!boArbeitsdatenFehlen,documentIndex:!boArbeitsdatenFehlen,appStateMedia:true,tableContracts:!!window.__tabellenvertraegeV170},
      excludes:{documentStoreBytes:true,serverDatabaseImage:true,sessions:true,synchronizationJournal:true,serverCredentialsAndMapApiKeys:true,encryptedRecoveryFiles:true,demoModeData:true},
      formatPurposes:window.__tabellenvertraegeV170&&window.__tabellenvertraegeV170.formats||{},
      warnings:warnungen.slice(),files:inventar
    };
    allEntries.push({name:'Büroorganisation/EXPORT-INFO.json',data:arbeitsdatenJsonV170(exportInfo)});
    const stamp=fileTimestamp();
    /* Nutzerentscheidung 25.08.2026: der online im Browser gebaute Export heißt nicht „lokal“.
       Der lokale Dateiname bleibt wortgleich bestehen (Prüfstands-Pin html-runtime-modes). */
    const zip=phase4ZipStore(allEntries),filename=backupMode==='online'?`${stamp} Arbeitsdatenexport (online).zip`:`${stamp} Lokaler Arbeitsdatenexport.zip`;
    const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'})),a=document.createElement('a');
    a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    if(typeof window.markAllCasesBackedUp==='function')window.markAllCasesBackedUp();
    if(typeof window.updateBackupStatusIndicator==='function')window.updateBackupStatusIndicator();
    if(typeof window.__markCredentialsSynced==='function')window.__markCredentialsSynced();
    if(typeof window.updateCredentialsSyncIndicators==='function')window.updateCredentialsSyncIndicators();
    if(typeof window.__markBueroLocalSynced==='function')window.__markBueroLocalSynced();
    // Online-Büroorganisation-Indikator (eigenes Hash-System) ebenfalls auf grün schalten.
    if(typeof window.__markBuerverwaltungExcelSynced==='function')window.__markBuerverwaltungExcelSynced();
    if(typeof window.__markCalendarTodoJsonSynced==='function')window.__markCalendarTodoJsonSynced();
    if(typeof window.__markCalendarTodoJsonSyncedOnline==='function')window.__markCalendarTodoJsonSyncedOnline();
    /* Fehlgeschlagener Betreuungsorganisations-Bau: Warn-Toast (amber, bleibt stehen) statt
       Erfolgs-Toast - der Nutzer darf den Download nicht fuer eine vollstaendige Sicherung halten. */
    try{if(backupMode==='online'){if(boFehlschlag)window.__workToast&&window.__workToast.warn&&window.__workToast.warn('gesamtexport',`ZIP erstellt, ABER die Betreuungsorganisation fehlt (${boFehlschlag.teile}). Keine vollständige Sicherung!`,{title:'Gesamtexport (ZIP) – unvollständig'});else window.__workToast&&window.__workToast.success('gesamtexport',`ZIP mit ${allEntries.length} Datei(en) erstellt.`,{title:'Gesamtexport (ZIP)'});}}catch(_e){}
    if(boFehlschlag)toast(`${backupMode==='online'?'Arbeitsdatenexport (online)':'Lokaler Arbeitsdatenexport'} heruntergeladen – UNVOLLSTÄNDIG: Betreuungsorganisation fehlt (${boFehlschlag.teile}). Siehe „Büroorganisation/FEHLER Betreuungsorganisation.txt“ im ZIP „${filename}“.`,{type:'error'});
    else toast(`${backupMode==='online'?'Arbeitsdatenexport (online)':'Lokaler Arbeitsdatenexport'} heruntergeladen: ${casesWithData} Fall/Fälle, ${allEntries.length} Datei(en) im ZIP „${filename}“.`);
    /* Bisher meldete die Erfolgsmeldung NUR, was gesichert wurde - fehlende Faelle/Dateien liefen
       still in console.error. Genau deshalb blieb der Nutzer im Glauben, eine vollstaendige
       Sicherung zu haben. Probleme jetzt sichtbar und nicht wegklickbar (Sicherungs-Relevanz). */
    if(warnungen.length){
      const liste=warnungen.slice(0,12).map(function(w){return '• '+w;}).join('\n');
      const rest=warnungen.length>12?`\n… und ${warnungen.length-12} weitere.`:'';
      try{
        alert('Die Sicherung ist UNVOLLSTÄNDIG.\n\nFolgende Punkte konnten nicht gesichert werden:\n\n'
              +liste+rest
              +'\n\nBitte prüfe das ZIP, bevor du dich darauf verlässt.');
      }catch(_e){}
      try{console.warn('Gesamtsicherung – unvollständig:',warnungen);}catch(_e){}
    }
  };

  /* ===== Sammel-Indikator: "Alle Fälle gesichert" als ZUSÄTZLICHER, alternativer grüner Zustand
     (nicht als zusätzliche Pflichtbedingung) - der bestehende Einzelfall-Sicherheitsstatus bleibt
     als eigenständiger Weg zu grün erhalten, damit Nutzer mit nur einem geladenen Fall sich nicht
     plötzlich eine "alle Fälle"-Sicherung erzwingen lassen müssen. ===== */
  function fnv1aBackupV161(str){let h=0x811c9dc5;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,0x01000193)}return(h>>>0).toString(16)}
  const ALL_CASES_HASH_KEY_V161=(typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02')+':last-all-cases-backup-hash';
  function allCasesFingerprintV161(){
    try{return fnv1aBackupV161(JSON.stringify({active:state?.caseData,registry:(window.caseRegistry||[]).map(e=>({id:e.id,state:e.state}))}))}
    catch(_e){return Math.random().toString(36)}
  }
  window.allCasesBackupPending=function(){
    if(!(window.caseRegistry||[]).length)return false;
    try{return allCasesFingerprintV161()!==localStorage.getItem(ALL_CASES_HASH_KEY_V161)}catch(_e){return true}
  };
  window.markAllCasesBackedUp=function(){
    try{localStorage.setItem(ALL_CASES_HASH_KEY_V161,allCasesFingerprintV161())}catch(_e){}
  };
  const oldUpdateBackupStatusIndicatorV161=window.updateBackupStatusIndicator;
  if(typeof oldUpdateBackupStatusIndicatorV161==='function'){
    window.updateBackupStatusIndicator=function(){
      if(typeof window.__runtimeMode==='function'&&window.__runtimeMode()==='online')return;
      oldUpdateBackupStatusIndicatorV161.apply(this,arguments);
      // Nutzerfund ("Indikator muss sich entsprechend verändern"): dieser alternative Gruen-Pfad
      // ("alle Faelle zuletzt vollstaendig gesichert") zwang den Kopf-Indikator vorher auch dann
      // auf gruen, wenn (a) die Registry LEER war - allCasesBackupPending() liefert bei leerer
      // Registry false ("nichts ausstehend"), was hier faelschlich als "alles gesichert" durchging
      // und den soeben von der Basis-Logik (v15772ClosingStatus().safe===false) gesetzten roten
      // Zustand direkt wieder ueberschrieb - oder (b) NACH einer Gesamtsicherung buero-weite Daten
      // (Zugangsdaten/Büroverwaltung/Kalender & Aufgaben) erneut geaendert wurden: der
      // Fall-Fingerabdruck (allCasesFingerprintV161: caseData+Registry) sieht diese Kategorien
      // gar nicht. Ergebnis war ein gruener Kopf-Indikator bei gleichzeitig roten Untereintraegen
      // und aktiver Schliessen-Warnung. Jetzt: alternativer Gruen-Pfad NUR bei nicht-leerer
      // Registry UND wenn zusaetzlich alle buero-weiten Kategorien aktuell sind (dieselben
      // Ist-aktuell-Pruefungen und Modus-Bedingungen wie in der Schliessen-Kette, siehe
      // credentials-buero-closing-guard-v1/calendar-todo-json-closing-guard-v1).
      const registryHasEntries=(window.caseRegistry||[]).length>0;
      const isLocal=!(typeof window.isBueroLocalMode==='function'&&!window.isBueroLocalMode());
      const officeWideCurrent=
        (typeof window.credentialsIsCurrent!=='function'||window.credentialsIsCurrent())&&
        (!isLocal||typeof window.bueroLocalIsCurrent!=='function'||window.bueroLocalIsCurrent())&&
        (!isLocal||typeof window.calendarTodoJsonIsCurrent!=='function'||window.calendarTodoJsonIsCurrent());
      const allOk=registryHasEntries&&typeof window.allCasesBackupPending==='function'&&!window.allCasesBackupPending()&&officeWideCurrent;
      if(!allOk)return;
      document.querySelectorAll('[data-backup-status]').forEach(el=>{
        if(el.classList.contains('verified'))return;
        el.className='ai-status-indicator verified';
        el.textContent='✓';
        el.title='Alle geladenen Fälle wurden zuletzt vollständig gesichert.';
      });
    };
    try{updateBackupStatusIndicator=window.updateBackupStatusIndicator}catch(_e){}
  }
})();
