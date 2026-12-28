
/* ==== UI-Feinheiten (Nutzerwunsch 2026-07-17) ====
   1) Seitenleisten-Sprungverhalten: Aufgeklappte <details>-Menüs im unteren, scrollbaren Bereich
      (.sidebar-bottom, z. B. das User-Menü) öffneten UNTERHALB des sichtbaren Fensters. Ein
      document-weiter toggle-Listener in der CAPTURE-Phase (toggle blubbert nicht!) scrollt den
      Bereich nach dem Aufklappen gerade so weit, dass der Inhalt sichtbar wird - der Menükopf
      bleibt dabei immer im Bild. Deckt auch später eingefügte Menüs ab (Login-Reihenfolge).
   2) Dateinamen-Stil für ALLE Exporte: wahlweise wie bisher mit Leerzeichen oder mit Unterstrichen
      (ohne Leerzeichen). Zentral über einen click-Listener in der Capture-Phase, der JEDES
      a[download] unmittelbar vor dem Auslösen umschreibt - alle 48 Export-Stellen laufen über
      solche Anker (die zentralen Helfer triggerDownload/daDownload/downloadBlob hängen den Anker
      ins Dokument, wodurch der Klick hier vorbeikommt). Einstellung: bueroLocal.fileNameStyle
      ('spaces' | 'underscore'), gepflegt im Menü „Export- und Versandkonten". */
(function(){
  'use strict';
  // ---- 1) Seitenleiste scrollt aufgeklappte Menüs ins Bild ----
  document.addEventListener('toggle',function(ev){
    const d=ev.target;
    if(!d||d.tagName!=='DETAILS'||!d.open)return;
    const box=d.closest&&d.closest('.sidebar-bottom');
    if(!box)return;
    requestAnimationFrame(function(){
      try{
        const dr=d.getBoundingClientRect(),br=box.getBoundingClientRect();
        if(dr.bottom>br.bottom){
          // So weit hochscrollen, dass das Menü-Ende sichtbar ist - aber nie den Kopf hinausschieben.
          box.scrollTop+=Math.min(dr.bottom-br.bottom+8,Math.max(0,dr.top-br.top));
        }
      }catch(_e){}
    });
  },true);

  // ---- 2) Dateinamen-Stil (Leerzeichen ⟷ Unterstriche) ----
  // Vorrang: EIGENE Wahl (bueroLocal.fileNameStyle) > BÜRO-VORGABE aus dem Admin-Panel
  // (office_json 'ui_prefs', online beim Login geladen) > Standard 'spaces'.
  function stil(){
    try{
      // Einheitliches Einstellungsmenue (online): eine ZWINGENDE Vorgabe (Buero/Rolle/Person)
      // schlaegt die eigene Wahl; eine ueberschreibbare Vorgabe zaehlt nur ohne eigene Wahl.
      const zv=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('dateinamen.stil');
      if(zv&&zv.zwingend&&(zv.wert==='underscore'||zv.wert==='spaces'))return zv.wert;
      const eigen=window.bueroLocal&&window.bueroLocal.fileNameStyle;
      if(eigen==='underscore'||eigen==='spaces')return eigen;
      if(zv&&(zv.wert==='underscore'||zv.wert==='spaces'))return zv.wert;
      const vorgabe=window.__uiPrefs&&window.__uiPrefs.fileNameStyle;
      if(vorgabe==='underscore'||vorgabe==='spaces')return vorgabe;
    }catch(_e){}
    return 'spaces';
  }
  window.__fileNameStyleEffective=stil;
  window.__applyFileNameStyle=function(name){
    try{
      if(stil()!=='underscore')return name;
      const s=String(name==null?'':name);
      const i=s.lastIndexOf('.');
      const base=i>0?s.slice(0,i):s,ext=i>0?s.slice(i):'';
      return base.replace(/\s+/g,'_')+ext;
    }catch(_e){return name;}
  };
  window.__setFileNameStyle=function(v){
    try{
      window.bueroLocal=window.bueroLocal||{};
      if(v==='default'){delete window.bueroLocal.fileNameStyle;}
      else window.bueroLocal.fileNameStyle=(v==='underscore')?'underscore':'spaces';
      if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
      if(typeof toast==='function'){
        if(v==='default')toast('Es gilt wieder die Büro-Vorgabe ('+(stil()==='underscore'?'Unterstriche':'Leerzeichen')+').');
        else toast(v==='underscore'?'Exporte werden ab jetzt mit Unterstrichen (ohne Leerzeichen) benannt.':'Exporte werden ab jetzt mit Leerzeichen benannt.');
      }
    }catch(_e){}
  };
  // ---- 2b) Speicherort bei Exporten (Nutzerwunsch: Ziel je Download wählbar) ----
  // Vorrang: EIGENE Wahl (bueroLocal.downloadTarget) > BÜRO-VORGABE (ui_prefs.downloadTarget) > 'downloads'.
  // 'ask' öffnet je Export den System-Speichern-Dialog (File System Access API, Chrome/Edge).
  // Safari/Firefox kennen den Dialog nicht -> normaler Download; dort erledigt die Browser-
  // Einstellung „Bei jedem Download nachfragen" dieselbe Aufgabe.
  const DL_MODI=['ask','downloads','intern'];
  function dlTarget(){
    try{
      // Einheitliches Einstellungsmenue (online): zwingende Vorgabe > eigene Wahl > freie Vorgabe.
      const zv=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('dateinamen.downloadZiel');
      if(zv&&zv.zwingend&&DL_MODI.includes(zv.wert))return zv.wert;
      const eigen=window.bueroLocal&&window.bueroLocal.downloadTarget;
      if(DL_MODI.includes(eigen))return eigen;
      if(zv&&DL_MODI.includes(zv.wert))return zv.wert;
      const vorgabe=window.__uiPrefs&&window.__uiPrefs.downloadTarget;
      if(DL_MODI.includes(vorgabe))return vorgabe;
    }catch(_e){}
    return 'downloads';
  }
  window.__dlTargetInfo=function(){return {mode:dlTarget(),supported:(typeof window.showSaveFilePicker==='function')};};
  window.__setDownloadTarget=function(v){
    try{
      const parallel=v==='parallel';
      const zielwert=parallel?'ask':v;
      window.bueroLocal=window.bueroLocal||{};
      if(zielwert==='default'){delete window.bueroLocal.downloadTarget;}
      else window.bueroLocal.downloadTarget=DL_MODI.includes(zielwert)?zielwert:'downloads';
      if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
      const ablage=window.__dokExportAblage;
      if(ablage&&typeof ablage.lesen==='function'&&typeof ablage.schreiben==='function'){
        const cfg=ablage.lesen()||{modus:'aus',ziel:'Exporte'};
        if(parallel)ablage.schreiben({modus:'fragen'});
        else if(cfg.modus==='fragen')ablage.schreiben({modus:'aus'});
      }
      const aus=document.getElementById('internalExportFolderPromptOff');
      if(aus)aus.checked=!parallel;
      if(typeof toast==='function'){
        const supported=(typeof window.showSaveFilePicker==='function');
        const NAME={ask:'Ziel bei jedem Export wählen',downloads:'Download-Ordner',intern:'nur interner Dokumentenspeicher'};
        if(parallel)toast(supported?'Jeder Export fragt zuerst nach dem externen und danach nach dem internen Speicherort.':'Gespeichert. Für die externe Zielwahl bitte im Browser „Bei jedem Download nachfragen“ aktivieren; danach öffnet die App den internen Ordner-Picker.');
        else if(v==='default')toast('Es gilt wieder die Büro-Vorgabe ('+(NAME[dlTarget()]||'Download-Ordner')+').');
        else if(v==='intern')toast(window.__wieOnline()?'Exporte landen ab jetzt ausschließlich im internen Dokumentenspeicher – nichts mehr im Download-Ordner.':'Gespeichert. Hinweis: Ohne Serververbindung (lokaler Modus) gibt es keinen internen Speicher – dort läuft der Export weiter als Download.');
        else if(v==='ask')toast(supported?'Ab jetzt fragt jeder Export nach dem Speicherort.':'Gespeichert. Hinweis: Dieser Browser kann den Speichern-Dialog nicht aus der App öffnen (Chrome/Edge können es). Gleiches Ergebnis hier: im Browser „Bei jedem Download nachfragen" aktivieren.');
        else toast('Exporte werden ab jetzt direkt in den Download-Ordner gespeichert.');
      }
    }catch(_e){}
  };
  /* Die optionale Explorer-Kopie ist vom eigentlichen Speicherort getrennt. Der Schalter
     synchronisiert den bestehenden Ablagemodus, damit Export- und Explorer-Einstellungen
     denselben Zustand anzeigen. Automatische Ablagen bleiben beim Ausschalten unverändert. */
  window.__internalExportFolderPromptEnabled=function(){
    try{
      const api=window.__dokExportAblage;
      return !!(api&&api.lesen&&api.lesen().modus==='fragen');
    }catch(_e){return false;}
  };
  window.__setInternalExportFolderPrompt=function(an){
    try{
      const api=window.__dokExportAblage;
      if(!api||typeof api.lesen!=='function'||typeof api.schreiben!=='function'){
        if(typeof toast==='function')toast('Die interne Export-Ablage ist noch nicht verfügbar.');
        return;
      }
      const cfg=api.lesen()||{modus:'aus',ziel:'Exporte'};
      if(an)api.schreiben({modus:'fragen'});
      else if(cfg.modus==='fragen')api.schreiben({modus:'aus'});
      if(window.bueroLocal&&window.bueroLocal.downloadTarget==='ask'){
        const radio=document.querySelector('input[name="globalDownloadTarget"][value="'+(an?'parallel':'ask')+'"]');
        if(radio)radio.checked=true;
      }
      if(typeof toast==='function'){
        if(an)toast('Nach normalen Downloads wird wieder nach einer zusätzlichen internen Ablage gefragt.');
        else if(cfg.modus==='auto')toast('Der Ordner-Picker bleibt aus. Die automatische interne Ablage bleibt aktiv.');
        else toast('Der Ordner-Picker für zusätzliche interne Kopien ist ausgeschaltet.');
      }
    }catch(e){
      if(typeof toast==='function')toast('Einstellung konnte nicht gespeichert werden: '+(e&&e.message||e));
    }
  };
  // Büro-Vorgabe (Admin-Panel). MERGEN statt ersetzen - ui_prefs trägt auch fileNameStyle/-Templates.
  window.__setDownloadTargetDefault=async function(v){
    const data=Object.assign({},window.__uiPrefs||{});
    if(DL_MODI.includes(v))data.downloadTarget=v;else delete data.downloadTarget;
    try{
      const r=await fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})});
      if(!r.ok)throw new Error('HTTP '+r.status);
      window.__uiPrefs=data;
      if(typeof toast==='function')toast('Büro-Vorgabe gespeichert: '+(v==='ask'?'Ziel bei jedem Export wählen.':'Download-Ordner.')+' Eigene Wahl einzelner Nutzer geht vor.');
    }catch(e){if(typeof toast==='function')toast('Vorgabe konnte nicht gespeichert werden: '+(e.message||e));}
  };
  /* Speichern-Dialog: Blob SOFORT lesen (viele Exporte widerrufen ihre blob:-URL kurz nach dem
     Klick), den Dialog synchron in der Klick-Geste öffnen (Nutzeraktivierung). Abbruch im Dialog =
     bewusst kein Download; jeder andere Fehler (z. B. Automatik ohne Geste, abgelaufene Aktivierung)
     fällt still auf den normalen Download zurück - aus dem bereits gelesenen Blob. */
  /* Export in den internen Dokumentenspeicher (Speicherort-Modus „intern").
     Zielordner waehlt der Nutzer im Explorer-Picker; ein geoeffneter Fall wird vorgeschlagen,
     bleibt aber im Dialog aenderbar. Schlaegt etwas fehl, wird der Export NICHT still verworfen,
     sondern als normaler Download nachgeholt. */
  /* ---- KEIN Datei-Nachweis am Export-Historieneintrag (entfernt am 2026-07-27) ----
     An dieser Stelle lag die Nachweis-Registry des Merkmals "Datei nachweislich gespeichert":
     der Speicherweg meldete beim Start eine Anmeldung an, der Historieneintrag band sich mit
     der Laufkennung seines Exports daran, das Ergebnis wurde nachtraeglich eingetragen, und
     die Vorgangs-Zusammenfuehrung entwertete veraltete Anmeldungen.
     Vollstaendig ENTFERNT - samt der Felder dateiGespeichert/dateiZiel/dokFileId, der
     Export-Marke und aller Bindungsaufrufe an den Exportwegen. Grund (ausfuehrlich bei
     downloadPdfBytes): die Beweisfuehrung war fensterlokal, der Gegenstand der Behauptung ist
     ein GETEILTER, von anderen Fenstern umschreibbarer Falldatensatz. Zwei Fenster oder zwei
     Nutzer am selben Fall erzeugten damit reproduzierbar ein falsches "gespeichert" an einem
     Eintrag, der eine Druckausgabe beschrieb. Ein falsches Merkmal in einer Betreuungsakte ist
     schlimmer als gar keines.
     BITTE NICHT ERNEUT CLIENTSEITIG AUFBAUEN. Wenn eine Datei-Verknuepfung gewuenscht ist,
     gehoert sie auf den Server: die Ablage-Route quittiert die Historien-Id, der Server setzt
     das Merkmal - weder fensterlokal noch zeitkritisch. */
  /* BEFUND C (echter Datenverlust, gemessen 2026-07-27): downloadPdfBytes widerruft die
     blob:-URL 2000 ms nach dem Klick. Der Blob wurde hier aber ERST NACH der Ordnerwahl
     geholt - wer laenger als zwei Sekunden nach einem Ordner suchte, hatte die Datei danach
     WEDER im Dokumentenspeicher NOCH im Download-Ordner (Picker 2,1 s -> Upload 0, Meldung
     "Ablage fehlgeschlagen"; Picker 4 s -> zusaetzlich toter Notfall-Download, weil der
     Rueckfall denselben widerrufenen Anker klickt).
     Jetzt wie in dlPickSave: der Blob wird SOFORT gelesen - der fetch startet synchron beim
     Eintritt, noch bevor der Picker aufgeht, und wird abgewartet, bevor der Nutzer gefragt
     wird. Der Notfall-Download speist sich aus dem bereits gelesenen Blob und gibt seine
     eigene Objekt-URL nach dem Klick wieder frei (kein Speicherleck); die urspruengliche
     a.href-URL widerruft weiterhin downloadPdfBytes selbst. */
  async function dlSaveIntern(a,name){
    let blobP;
    try{blobP=fetch(a.href,{credentials:'same-origin'}).then(function(r){return r.blob()});}
    catch(_ef){blobP=Promise.reject(_ef);}
    let blob=null;
    const notfall=()=>{try{
      if(blob){
        /* Der urspruengliche Anker ist moeglicherweise laengst widerrufen - aus dem bereits
           gelesenen Blob eine frische URL bauen und sie nach dem Klick wieder freigeben. */
        const u=URL.createObjectURL(blob);
        const a2=document.createElement('a');
        a2.href=u;a2.setAttribute('download',name);a2.__dlNoPick=true;
        document.body.appendChild(a2);a2.click();
        setTimeout(function(){try{URL.revokeObjectURL(u)}catch(_e){}try{a2.remove()}catch(_e){}},1500);
        return;
      }
      a.__dlNoPick=true;a.click();
    }catch(_e){}};
    try{
      try{blob=await blobP;}catch(_eb){blob=null;}
      const ktx=(window.__activeServerCaseId?{area:'case',caseId:String(window.__activeServerCaseId)}:null);
      const ziel=await window.__dokOrdnerPicker('Speicherort im Dokumentenspeicher wählen: '+name,ktx);
      if(!ziel)return;                                   /* bewusst abgebrochen: kein Download */
      if(!blob)throw new Error('Die Exportdatei konnte nicht gelesen werden.');
      await window.__dokDateiAblegen(ziel.area,ziel.caseId||'',ziel.folderId||'',name,blob.type,blob);
      if(typeof toast==='function')toast('Im Dokumentenspeicher abgelegt: '+name);
      try{if(typeof window.__dokReload==='function')window.__dokReload();}catch(_e){}
    }catch(e){
      if(typeof toast==='function')toast('Ablage im Dokumentenspeicher fehlgeschlagen ('+(e&&e.message||e)+') – die Datei wird stattdessen heruntergeladen.');
      notfall();
    }
  }
  function dlPickSave(a,fname){
    const blobP=fetch(a.href,{credentials:'same-origin'}).then(function(r){return r.blob()});
    let pickerP;
    try{pickerP=window.showSaveFilePicker({suggestedName:fname});}
    catch(err){pickerP=Promise.reject(err);}
    (async function(){
      let blob=null;
      try{blob=await blobP;}catch(_e){}
      try{
        const h=await pickerP;
        if(!blob)throw new Error('Die Exportdatei konnte nicht gelesen werden.');
        const w=await h.createWritable();await w.write(blob);await w.close();
        if(typeof toast==='function')toast('Gespeichert: '+(h.name||fname));
      }catch(err){
        if(err&&err.name==='AbortError'){if(typeof toast==='function')toast('Export abgebrochen – nichts gespeichert.');return;}
        try{
          const u=blob?URL.createObjectURL(blob):a.href;
          const a2=document.createElement('a');
          a2.href=u;a2.setAttribute('download',fname);a2.__dlNoPick=true;
          document.body.appendChild(a2);a2.click();
          setTimeout(function(){try{if(blob)URL.revokeObjectURL(u)}catch(_e){}try{a2.remove()}catch(_e){}},1500);
        }catch(_e2){}
      }
    })();
  }
  window.__dlPickSave=dlPickSave;
  /* Gemeinsame Admin-Karte „Dateinamen bei Exporten" – der Versand-Tab des Admin-Panels ist
     ZWEIGETEILT (Lokal-Modus-Vorgaben + Online-Modus-Zugangsdaten, je eigener Renderer); die Karte
     erscheint über BEIDEN Zweigen aus demselben Baustein, damit sie nie wieder auseinanderlaufen. */
  window.__fileNameStyleAdminCardHTML=function(){
    return `<div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">Dateinamen bei Exporten (büroweite Vorgabe)</h3>
      <p style="margin:0 0 8px;font-size:12.5px;color:var(--muted)">Standard für ALLE Nutzer (online, modusunabhängig gespeichert). Die eigene Wahl einzelner Nutzer unter „Export- und Versandkonten" geht vor. Wird sofort gespeichert.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px 16px">
        <label style="display:flex;flex-direction:column;gap:3px;cursor:pointer"><span style="display:flex;align-items:center;gap:7px"><input type="radio" name="adminFileNameStyle" value="" onchange="window.__setFileNameStyleDefault('')"> keine Vorgabe</span><span style="color:#8a97a1;font-size:12px;padding-left:24px">(= mit Leerzeichen)</span></label>
        <label style="display:flex;flex-direction:column;gap:3px;cursor:pointer"><span style="display:flex;align-items:center;gap:7px"><input type="radio" name="adminFileNameStyle" value="spaces" onchange="window.__setFileNameStyleDefault('spaces')"> mit Leerzeichen</span><span style="color:#8a97a1;font-size:12px;padding-left:24px">(${(typeof window.__fileNameStyleExample==='function'?window.__fileNameStyleExample('spaces'):'260117 Bericht.pdf')})</span></label>
        <label style="display:flex;flex-direction:column;gap:3px;cursor:pointer"><span style="display:flex;align-items:center;gap:7px"><input type="radio" name="adminFileNameStyle" value="underscore" onchange="window.__setFileNameStyleDefault('underscore')"> mit Unterstrichen</span><span style="color:#8a97a1;font-size:12px;padding-left:24px">(${(typeof window.__fileNameStyleExample==='function'?window.__fileNameStyleExample('underscore'):'260117_Bericht.pdf')})</span></label>
      </div>${(typeof window.__exportNameDetailsHTML==='function')?window.__exportNameDetailsHTML('office'):''}</div>`+
    `<div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">Speicherort bei Exporten (büroweite Vorgabe)</h3>
      <p style="margin:0 0 8px;font-size:12.5px;color:var(--muted)">Standard für ALLE Nutzer. Die eigene Wahl einzelner Nutzer unter „Export- und Versandkonten" geht vor. „Ziel wählen" öffnet je Export den System-Speichern-Dialog (Chrome/Edge; Safari/Firefox: Browser-Einstellung „Bei jedem Download nachfragen" nutzen).</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px 16px">
        <label style="display:flex;align-items:center;gap:7px;cursor:pointer"><input type="radio" name="adminDownloadTarget" value="downloads" onchange="window.__setDownloadTargetDefault('downloads')"> Download-Ordner (Standard)</label>
        <label style="display:flex;align-items:center;gap:7px;cursor:pointer"><input type="radio" name="adminDownloadTarget" value="ask" onchange="window.__setDownloadTargetDefault('ask')"> Ziel bei jedem Export wählen</label>
        <label style="display:flex;align-items:center;gap:7px;cursor:pointer"><input type="radio" name="adminDownloadTarget" value="intern" onchange="window.__setDownloadTargetDefault('intern')"> Nur interner Dokumentenspeicher (kein Download auf die Arbeitsplatz-PCs)</label>
      </div></div>`;
  };
  window.__fileNameStyleAdminCardInit=function(){
    setTimeout(function(){
      fetch('/api/office-json/ui_prefs',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{
        const v=(d&&d.data&&(d.data.fileNameStyle==='underscore'||d.data.fileNameStyle==='spaces'))?d.data.fileNameStyle:'';
        const el=document.querySelector('input[name=adminFileNameStyle][value="'+v+'"]');if(el)el.checked=true;
        const dv=(d&&d.data&&DL_MODI.includes(d.data.downloadTarget))?d.data.downloadTarget:'downloads';
        const del=document.querySelector('input[name=adminDownloadTarget][value="'+dv+'"]');if(del)del.checked=true;
        if(d&&d.data)window.__uiPrefs=d.data;
        if(typeof window.__fnTplAdminFill==='function')window.__fnTplAdminFill();
      }).catch(function(){});
    },0);
  };
  // Büro-Vorgabe (Admin-Panel): '' = keine Vorgabe. Schreibt office_json 'ui_prefs' + Live-Zustand.
  window.__setFileNameStyleDefault=async function(v){
    /* MERGEN statt ersetzen - sonst gingen die Dateinamen-Vorlagen (fileNameTemplates) verloren. */
    const data=Object.assign({},window.__uiPrefs||{});
    if(v==='underscore'||v==='spaces')data.fileNameStyle=v;else delete data.fileNameStyle;
    try{
      const r=await fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})});
      if(!r.ok)throw new Error('HTTP '+r.status);
      window.__uiPrefs=data;
      if(typeof toast==='function')toast(v?('Büro-Vorgabe gespeichert: Dateinamen mit '+(v==='underscore'?'Unterstrichen':'Leerzeichen')+'. Eigene Wahl einzelner Nutzer geht vor.'):'Büro-Vorgabe entfernt – ohne eigene Wahl gilt „mit Leerzeichen".');
    }catch(e){if(typeof toast==='function')toast('Vorgabe konnte nicht gespeichert werden: '+(e.message||e));}
  };
  // Vorgabe beim Login laden (nur online; im Lokal-Modus zählt allein die eigene Einstellung).
  window.addEventListener('appLoginReady',function(e){
    if(!(e.detail&&e.detail.mode==='online'))return;
    fetch('/api/office-json/ui_prefs',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{if(d&&d.data)window.__uiPrefs=d.data;}).catch(function(){});
  });
  document.addEventListener('click',function(ev){
    try{
      const a=ev.target&&ev.target.closest&&ev.target.closest('a[download]');
      if(!a)return;
      const n=a.getAttribute('download');
      if(!n)return;
      /* __fnFinal: Der Export hat den Namen bereits fertig über __fnTplName gebaut (echte Werte, z. B.
         E-Mail-Absender + Sendedatum) - dann NICHT erneut per re/cap umtemplaten (nur Stil anwenden). */
      const n1=a.__fnFinal?n:((typeof window.__exportRenameByTpl==='function')?window.__exportRenameByTpl(n):n);
      const neu=window.__applyFileNameStyle(n1);
      if(neu!==n)a.setAttribute('download',neu);
      /* Speicherort je Export (Nutzerwunsch): System-Speichern-Dialog statt Download-Ordner. */
      const ziel=dlTarget();
      /* „Nur interner Dokumentenspeicher": gar kein Download auf diesen PC - die Datei geht
         über den Ordner-Picker des Datei-Explorers direkt in den Serverspeicher. Braucht eine
         Serververbindung; im lokalen Modus (file://) faellt es bewusst auf den Download zurueck,
         sonst waere der Export ganz verloren. */
      if(ziel==='intern'&&!a.__dlNoPick&&a.href&&window.__appMode==='online'&&typeof window.__dokOrdnerPicker==='function'){
        ev.preventDefault();
        dlSaveIntern(a,a.getAttribute('download')||'Datei');
        return;
      }
      if(ziel==='ask'&&typeof window.showSaveFilePicker==='function'&&!a.__dlNoPick&&a.href){
        ev.preventDefault();
        dlPickSave(a,a.getAttribute('download')||'Datei');
        return;
      }
    }catch(_e){}
  },true);

  /* ---- 3) OCR-/PDF-Bausteine vom EIGENEN Server (Nutzerentscheid 2026-07-17) ----
     Online-Modus: tesseract.js, Worker, WASM-Kerne, deu/eng-Sprachdaten und pdf.js kommen von
     /ocr-assets (server/ocr-assets/, Versionen fest eingepinnt: tesseract.js 5.1.1, core 5.1.1,
     tessdata 4.0.0, pdf.js 3.11.174) – keine Dritt-CDNs von den Arbeitsplätzen, offline-fähig,
     reproduzierbare Erkennung. FALLBACK auf die bisherigen CDNs, falls die Server-Dateien (noch)
     fehlen (z. B. vor dem ersten Neustart). Lokal-Modus (file://, kein Server): direkt CDN wie
     bisher. Kein Auto-Update: neue Versionen kommen nur bewusst mit einem Software-Update. */
  const OCR_CDN={
    tesseract:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
    pdf:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    pdfWorker:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
    opts:{}
  };
  window.__ocrAssets=function(){
    /* Demo: /ocr-assets ist eine statische Route ausserhalb von /api - der eigene Server
       liefert auch der Vorführung (CDN bleibt Rückfall). */
    if(!window.__wieOnline())return {primary:OCR_CDN,fallback:null};
    // ABSOLUTE URLs (Nutzerfund 2026-07-18): Tesseract startet seinen Worker aus einer Blob-URL -
    // dort sind wurzel-relative Pfade wie '/ocr-assets/…' ungueltig (importScripts: "URL is invalid").
    const B=location.origin;
    return {
      primary:{
        tesseract:B+'/ocr-assets/tesseract.min.js',
        pdf:B+'/ocr-assets/pdf.min.js',
        pdfWorker:B+'/ocr-assets/pdf.worker.min.js',
        opts:{workerPath:B+'/ocr-assets/worker.min.js',corePath:B+'/ocr-assets/core',langPath:B+'/ocr-assets/lang'}
      },
      fallback:OCR_CDN
    };
  };
  // Worker-Erzeugung mit Server-Pfaden, bei Fehlern (fehlende Server-Dateien) einmal per CDN erneut.
  window.__ocrCreateWorker=async function(langs,oem,extraOpts){
    const oa=window.__ocrAssets();
    try{return await Tesseract.createWorker(langs,oem,Object.assign({},extraOpts||{},oa.primary.opts));}
    catch(e){
      if(!oa.fallback)throw e;
      console.warn('OCR-Bausteine vom Server nicht ladbar – weiche auf CDN aus.',e);
      return await Tesseract.createWorker(langs,oem,Object.assign({},extraOpts||{}));
    }
  };
})();
