
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 2b — Daten laden, Arbeit absichern
   ----------------------------------------------------------------------------
   Läuft nur in einer Außendienst-Datei.

   ABLAUF (ohne Neuladen — das ging mit dem Arbeitsspeicher-Ansatz aus 2a nicht
   mehr und ist auch die bessere Lösung: eine 70-MB-Datei zweimal zu laden war
   spürbar): Die Anwendung startet mit leerem Zustand, dieser Block entpackt die
   eingebetteten Daten und übergibt sie danach über `switchToCase()` — genau den
   Weg, den auch der Fallwechsel im Lokalmodus geht.

   ABSICHERUNG DER ARBEIT — der eigentliche Zweck:
   Weil der Zustand nur im Arbeitsspeicher liegt (Begründung in 2a), überlebt er
   kein Neuladen und kein Schließen. Dagegen drei Vorkehrungen:
     1. Warnung beim Schließen, sobald es ungesicherte Änderungen gibt.
     2. Eine Leiste unten mit Zähler und „Zwischenstand sichern".
     3. Eine Zweitschrift in IndexedDB, FALLS der Browser sie zulässt. Ob das
        klappt, wird geprüft und in der Leiste ehrlich angezeigt — statt eine
        Sicherheit zu behaupten, die es womöglich nicht gibt.
   ========================================================================== */
(function(){
  'use strict';
  var KENN=window.__adSnapshotId;
  if(!KENN)return;

  var offen=0;              /* Anzahl Speichervorgänge seit der letzten Sicherung */
  var idbOk=null;           /* null = noch unbekannt */

  /* ---------- Nutzlast ---------- */
  var puffer=null;
  function nutzlast(){
    if(puffer)return puffer;
    puffer=(async function(){
      var node=document.getElementById('embeddedFieldData');
      var txt=node?String(node.textContent||'').trim():'';
      if(!txt||txt==='{}')return null;
      var huelle=JSON.parse(txt);
      if(huelle.enc==='aes-gcm-256'){
        if(!window.__adKrypto||typeof window.__adKrypto.oeffnen!=='function')
          throw new Error('Diese Außendienst-Datei ist verschlüsselt, aber die Krypto-Schicht fehlt.');
        huelle=await window.__adKrypto.oeffnen(huelle,{titel:'Außendienst-Datei öffnen',
          okText:'Datei öffnen',abbruchText:'Ohne Passwort bleibt die Außendienst-Datei gesperrt.'});
      }
      if(huelle.enc==='deflate-raw'){
        var bin=atob(huelle.data),arr=new Uint8Array(bin.length),i;
        for(i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
        var ds=new DecompressionStream('deflate-raw');
        var buf=await new Response(new Blob([arr]).stream().pipeThrough(ds)).arrayBuffer();
        return JSON.parse(new TextDecoder().decode(buf));
      }
      return JSON.parse(huelle.data);
    })();
    return puffer;
  }
  window.__adPayload=nutzlast;

  window.__adBasisFuerFall=async function(caseId){
    var p=await nutzlast(); if(!p)return null;
    var f=(p.faelle||[]).find(function(x){return String(x.caseId)===String(caseId);});
    return f&&f.state&&f.state.caseData?JSON.parse(JSON.stringify(f.state.caseData)):null;
  };

  /* ---------- Startbildschirm ---------- */
  function schirm(text){
    var d=document.getElementById('adSetup');
    if(!d){
      d=document.createElement('div');
      d.id='adSetup';
      d.style.cssText='position:fixed;inset:0;z-index:99999;background:#f4f8fb;display:flex;'
        +'align-items:center;justify-content:center;font-family:system-ui,sans-serif';
      d.innerHTML='<div style="max-width:460px;text-align:center;padding:24px">'
        +'<div style="font-size:17px;font-weight:600;color:#24384a;margin-bottom:10px">Außendienst-Datei wird geöffnet</div>'
        +'<div id="adSetupText" style="font-size:13px;color:#5a6b7a;line-height:1.5"></div></div>';
      document.body.appendChild(d);
    }
    var t=document.getElementById('adSetupText'); if(t)t.innerHTML=text;
    return new Promise(function(r){setTimeout(r,16);});
  }
  function schirmWeg(){var d=document.getElementById('adSetup');if(d)d.remove();}

  /* ---------- Daten übergeben ---------- */
  async function laden(){
    await schirm('Die Falldaten werden entpackt …');
    var p=await nutzlast();
    if(!p)throw new Error('Der eingebettete Datenblock dieser Datei ist leer.');

    /* Den Dokumenteneditor auf die beim Erzeugen gewählte Mitnahmeliste begrenzen. Alte
       Außendienst-Dateien besitzen `kopf.dokumente` noch nicht und behalten deshalb aus
       Kompatibilitätsgründen den vollständigen Katalog. */
    if(p.kopf&&Array.isArray(p.kopf.dokumente)){
      var dokumentIds=p.kopf.dokumente.map(function(d){return String(d&&d.id||'');}).filter(Boolean);
      var dokumentErlaubt=new Set(dokumentIds);
      window.__adDokumentIds=dokumentIds.slice();
      try{
        if(typeof REPORTS!=='undefined'){
          REPORTS.splice(0,REPORTS.length,...REPORTS.filter(function(r){return dokumentErlaubt.has(String(r&&r.id||''));}));
          if(typeof currentReport!=='undefined'&&!REPORTS.some(function(r){return r.id===currentReport;}))currentReport=REPORTS[0]?REPORTS[0].id:'';
        }
      }catch(e){throw new Error('Die Dokumentenauswahl konnte nicht eingesetzt werden: '+(e&&e.message||e));}
    }

    /* Bürodaten in die Ablage schreiben, danach den Büro-Zustand neu einlesen.
       KEIN stilles catch: Schlägt das Schreiben fehl, fehlen unterwegs Adressbuch,
       Kalender oder Fahrtenbuch — das muss auffallen, nicht verschwinden. */
    var b=p.buero||{}, misslungen=[];
    Object.keys(b.localStorage||{}).forEach(function(k){
      try{ window.localStorage.setItem(k,b.localStorage[k]); }
      catch(e){ misslungen.push(k+' ('+(e&&e.message||e)+')'); }
    });
    if(misslungen.length)throw new Error('Bürodaten konnten nicht übernommen werden: '+misslungen.join(', '));

    /* Die online gesammelten Bürodaten in die Lokalmodus-Ablage schreiben.
       DAS HAT GEFEHLT: `bueroLesen()` baut `raus.bueroLocal` und das Inhaltsverzeichnis zählt
       es auch brav mit — geschrieben wurde es aber nie. `loadBueroLocal()` las danach einen
       Schlüssel, den niemand gefüllt hatte, und lieferte lautlos leere Listen. Ergebnis:
       Finanzen, Fahrtenbuch, Ausgangsrechnungen, Qualifikationen unterwegs leer, obwohl der
       Export „✓" gemeldet hatte. Der Zähler stand auf der EINGESAMMELTEN Menge, nicht auf der
       ausgelieferten — genau die Lücke, die eine Zählung vortäuscht. */
    if(b.bueroLocal&&typeof b.bueroLocal==='object'){
      var schluessel=window.BUERO_LOCAL_KEY||'betreuungsbuero.bueroLocal.v1';
      try{ window.localStorage.setItem(schluessel,JSON.stringify(b.bueroLocal)); }
      catch(e){ throw new Error('Die Bürodaten konnten nicht abgelegt werden: '+(e&&e.message||e)); }
    }
    try{ if(typeof loadBueroLocal==='function')window.bueroLocal=loadBueroLocal(); }catch(_e){}
    try{
      var bl=(b.bueroLocal&&typeof b.bueroLocal==='object')?b.bueroLocal:(window.bueroLocal||{});
      if(bl.suggestionRegistry&&typeof bl.suggestionRegistry==='object'){
        try{ window.localStorage.setItem('bb_suggestion_registry_v1',JSON.stringify(bl.suggestionRegistry)); }catch(_e){}
        if(window.__suggestionRegistry&&typeof window.__suggestionRegistry.adopt==='function')window.__suggestionRegistry.adopt(bl.suggestionRegistry);
        else if(window.__suggestionRegistry&&typeof window.__suggestionRegistry.apply==='function')window.__suggestionRegistry.apply();
      }
      if(bl.stammdatenSuggestions&&typeof bl.stammdatenSuggestions==='object'){
        window.__stammdatenSuggestions=Object.assign({},window.__stammdatenSuggestions||{},bl.stammdatenSuggestions);
        if(typeof window.__stammdatenSyncFinCombo==='function')window.__stammdatenSyncFinCombo();
        if(window.__suggestionRegistry&&typeof window.__suggestionRegistry.apply==='function')window.__suggestionRegistry.apply();
        if(typeof window.enhanceStammdatenSuggestions==='function')setTimeout(function(){window.enhanceStammdatenSuggestions(document);},0);
      }
    }catch(e){ console.warn('Außendienst: Vorschlagslisten konnten nicht vollständig eingesetzt werden:',e); }

    /* Finanz-Detaillisten in die Sitzungsablage der Finanzansicht setzen (siehe Sammler).
       An Ort und Stelle befüllen, NICHT neu zuweisen - das Modul hält die Referenz. */
    try{
      var fs2=window.__financeLocalSession;
      if(fs2&&b.finance){
        fs2.statements=(b.finance.statements||[]).slice();
        fs2.transactions=(b.finance.transactions||[]).slice();
        fs2.receipts=(b.finance.receipts||[]).slice();
      }
    }catch(e){ console.warn('Finanzdaten konnten nicht eingesetzt werden:',e); }

    /* Kontrolle statt Vertrauen: Was der Leser NACH dem Schreiben liefert, muss zu dem passen,
       was mitgereist ist. Sonst wäre die nächste stille Lücke schon gebaut. */
    try{
      var soll=b.bueroLocal||{}, ist=window.bueroLocal||{}, verloren=[];
      Object.keys(soll).forEach(function(k){
        var s=soll[k], i=ist[k];
        if(Array.isArray(s)&&s.length&&(!Array.isArray(i)||!i.length))verloren.push(k);
      });
      if(verloren.length)console.warn('Außendienst: Bürodaten kamen nicht durch den Leser:',verloren.join(', '));
      window.__adBueroVerloren=verloren;
    }catch(_e){}
    try{ if(b.uiPrefs)window.__uiPrefs=b.uiPrefs; }catch(_e){}

    /* E-Mail: Das Postfach wird aus dem Schnappschuss bedient. Der Handler fängt
       `/api/mailbox/*` auf fetch-Ebene ab — das Mail-Modul selbst bleibt unverändert
       und merkt nicht, dass kein Server antwortet. */
    try{
      if(b.mail && typeof window.__adMailOffline==='function') mailAn=!!window.__adMailOffline(b.mail);
    }catch(e){ console.warn('Postfach offline nicht verfügbar:',e); }
    try{
      if(b.dokumente && typeof window.__adDokumenteOffline==='function') window.__adDokumenteOffline(b.dokumente);
    }catch(e){ console.warn('Falldateien offline nicht verfügbar:',e); }

    /* ---- AUSGANGSSTAND EINFRIEREN ----
       `nutzlast()` puffert das geparste Paket und liefert IMMER dasselbe Objekt. Die Registry
       bekam bisher `state:f.state` - also dieselbe Referenz. Der Vergleich beim Rückimport las
       damit als „Basis" genau die Daten, die unterwegs bearbeitet wurden: Die Basis wanderte
       mit, und die Differenz war immer null. Genau das war der Befund vom 21.07. („63
       ungesicherte Änderungen", aber „Die Datei enthält keine Änderungen").
       Deshalb: eine echte, eigene Tiefenkopie als Basis - und die Registry aus einer ZWEITEN
       Kopie, damit keine Bearbeitung sie je erreichen kann. */
    function tief(x){ try{ return JSON.parse(JSON.stringify(x===undefined?null:x)); }catch(_e){ return null; } }
	    window.__adBasis={
	      faelle:(p.faelle||[]).map(function(f){
	        return {caseId:f.caseId,label:f.label,archived:!!f.archived,state:tief(f.state)};
	      }),
	      bueroLocal:tief((p.buero&&p.buero.bueroLocal)||{}),
	      localStorage:tief((p.buero&&p.buero.localStorage)||{}),
	      mail:tief((p.buero&&p.buero.mail)||null)
	    };

    /* Fälle in die Registry, dann den ersten öffnen — über den regulären Weg. */
    await schirm('Die Fälle werden bereitgestellt …');
    /* ---- ZWEI KENNSYSTEME ZUSAMMENFUEHREN ----
       Die Anwendung erkennt Faelle ueber `caseIdentityOf(state)` (Name + Aktenzeichen);
       `updateActiveCaseSnapshot()` sucht den Registry-Eintrag GENAU darueber. Die Registry trug
       hier bisher die Server-UUID als `id` - der Fund schlug also immer fehl, die Funktion legte
       einen ZWEITEN Eintrag an, und alle Bearbeitungen landeten dort. Folgen: Der Rueckweg
       verglich den unberuehrten Ur-Eintrag (immer „keine Aenderungen"), und ein Fallwechsel
       mit Rueckwechsel verlor die Arbeit still.
       Deshalb: `id` = App-Kennung, die Server-Kennung wandert nach `adCaseId` und wird beim
       Vergleich wieder aufgeloest. */
    window.caseRegistry=(p.faelle||[]).map(function(f){
      var st=tief(f.state);
      var kennung='';
      try{ if(typeof window.caseIdentityOf==='function')kennung=window.caseIdentityOf(st)||''; }
      catch(_e){}
      return {id:kennung||String(f.caseId),adCaseId:String(f.caseId),
              label:f.label,state:st,archived:!!f.archived,
              masterArchive:null,addressArchive:null,lastActiveAt:Date.now()};
    });
    try{ if(typeof saveCaseRegistry==='function')saveCaseRegistry(); }catch(_e){}

    /* Nutzerfund 30.08.2026 (Screenshot: Fall geladen, aber keine Dokumente): Der
       Reinladeassistent (Runde 17, nur Lokal-Modus) laesst die volle Ansicht erst nach
       einem "Weiter"-Klick zu, wenn die Sitzung OHNE Fall gebootet ist - und die
       Aussendienst-Datei bootet immer ohne Fall im Browser-Speicher, ihren "Weiter"
       gibt es hier aber nicht. buildStartNav() liess damit reveal dauerhaft auf false:
       Startseite blieb no-case, #startNav (Falldaten/Dokumente) wurde nie gebaut.
       Diese Datei BRINGT ihre Faelle mit - exakt die Bedeutung des Boot-Flags. */
    window.__startWizardHadCaseAtBoot=true;

    var erster=(window.caseRegistry[0]||{}).id;
    if(erster){
      /* `switchToCase` sichert zuerst den AKTUELLEN Zustand in die Registry zurück — beim ersten
         Öffnen ist der aber leer. Träfe seine Fall-Kennung (Name + Aktenzeichen) auf einen Eintrag
         ohne Namen, würde dessen Inhalt mit Leere überschrieben. Für den ersten Aufruf gibt es
         nichts zu sichern, also wird der Schritt hier gezielt ausgesetzt; ab dem ersten Wechsel
         greift er wieder ganz normal und bewahrt die unterwegs gemachten Änderungen. */
      var sichern=window.updateActiveCaseSnapshot;
      try{ window.updateActiveCaseSnapshot=function(){}; fallOeffnen(erster,true); }
      finally{ window.updateActiveCaseSnapshot=sichern; }
    }
    return p;
  }

  /* Fall öffnen — auch der Umschalter unten benutzt diesen Weg.
     `ui.caseLoaded` wird ausdrücklich gesetzt: `buildStartNav()` LEERT den Fallkopf in der
     Seitenleiste, solange `caseHasData()` falsch ist (Z. ~4190), und das hängt genau an diesem
     Schalter. Im Praxistest blieb der Kopf oben links dadurch leer, obwohl der Fall geladen war. */
  function fallOeffnen(id,erstesMal){
    if(typeof window.switchToCase!=='function')return false;
    if(!window.switchToCase(id)){
      if(erstesMal)throw new Error('Der Fall konnte nicht geöffnet werden.');
      return false;
    }
    try{
      if(window.state){ window.state.ui=window.state.ui||{}; window.state.ui.caseLoaded=true; }
      if(typeof buildStartNav==='function')buildStartNav();
      if(typeof updateCaseHeader==='function')updateCaseHeader();
    }catch(_e){}
    aktuellerFall=String(id);
    /* Die Fallsperre (eigener Block) setzt die Modul-Wähler hierauf fest. */
    window.__adFallAktuell=aktuellerFall;
    try{ if(typeof window.__adFallSperreLauf==='function')window.__adFallSperreLauf(); }catch(_e){}
    leisteZeichnen();
    return true;
  }
  var aktuellerFall='';

  window.__adFallWechsel=function(id){
    if(!id||String(id)===aktuellerFall)return;
    var offenVorher=offen;
    if(fallOeffnen(id,false)){
      /* Der Fallwechsel selbst ist keine inhaltliche Änderung — der Zähler darf davon nicht
         hochlaufen, sonst meldet die Leiste ungesicherte Arbeit, die es nicht gibt. */
      offen=offenVorher; leisteZeichnen();
      if(typeof toast==='function')toast('Fall gewechselt.');
    }
  };

  /* ---------- Zweitschrift (nur wenn der Browser sie zulässt) ---------- */
  var dbP=null;
  function db(){
    if(dbP)return dbP;
    dbP=new Promise(function(ok){
      try{
        if(typeof indexedDB==='undefined'){idbOk=false;return ok(null);}
        var rq=indexedDB.open('aussendienst-'+KENN,1);
        rq.onupgradeneeded=function(){try{rq.result.createObjectStore('stand');}catch(_e){}};
        rq.onsuccess=function(){idbOk=true;ok(rq.result);};
        rq.onerror=function(){idbOk=false;ok(null);};
        rq.onblocked=function(){idbOk=false;ok(null);};
        setTimeout(function(){if(idbOk===null){idbOk=false;ok(null);}},3000);
      }catch(_e){idbOk=false;ok(null);}
    });
    return dbP;
  }
  var letzte=0;
  async function spiegeln(){
    if(Date.now()-letzte<3000)return; letzte=Date.now();
    try{
      var d=await db(); if(!d)return;
      /* Vom Postfach nur der VERÄNDERLICHE Teil. Die eingebetteten Nachrichten samt Anhängen
         liegen ohnehin unverändert in der Datei — sie alle drei Sekunden mitzuschreiben wäre
         teuer und brächte nichts. Verloren gehen könnte nur, was unterwegs entsteht. */
	      var md=window.__adMailDaten;
	      function lsPaket(){
	        /* + Buero-Kontakte (Audit 30.08.2026): unterwegs erfasste Kontakte muessen den
	           Browser-Absturz genauso ueberleben wie Termine und Aufgaben. */
	        var o={},ks=[window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1',
	                     window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1',
	                     'betreuungsbuero.bueroAdress.v1'];
	        ks.forEach(function(k){try{o[k]=localStorage.getItem(k)||'[]';}catch(_e){}});
	        return o;
	      }
	      var paket=JSON.stringify({zeit:new Date().toISOString(),
	        registry:window.caseRegistry||[],bueroLocal:window.bueroLocal||null,
	        localStorage:lsPaket(),
	        mail:md?{postausgang:md.postausgang||[],aktionen:md.aktionen||[],
	                 entwuerfe:(md.entwuerfe||[]).filter(function(e){return e&&e.__ad;})}:null});
      var tx=d.transaction('stand','readwrite');
      tx.objectStore('stand').put(paket,'alles');
      tx.onerror=function(){idbOk=false;leisteZeichnen();};
    }catch(_e){idbOk=false;leisteZeichnen();}
  }
  async function zweitschriftLesen(){
    try{
      var d=await db(); if(!d)return null;
      return await new Promise(function(ok){
        var rq=d.transaction('stand','readonly').objectStore('stand').get('alles');
        rq.onsuccess=function(){ok(rq.result?JSON.parse(rq.result):null);};
        rq.onerror=function(){ok(null);};
      });
    }catch(_e){return null;}
  }

  /* ---------- Änderungen zählen ---------- */
  /* Der Zaehler zaehlte `saveState()`-AUFRUFE. Die Anwendung speichert bei praktisch jedem
     Tastendruck - vier bearbeitete Felder ergaben so „63 ungesicherte Aenderungen". Jetzt wird
     die ECHTE Zahl geaenderter Felder ueber denselben Vergleich ermittelt, der auch die
     Rueckgabedatei baut; gedrosselt, damit das Tippen fluessig bleibt. */
  var nachzaehlen=null;
  function neuZaehlen(){
    if(nachzaehlen)return;
    nachzaehlen=setTimeout(function(){
      nachzaehlen=null;
      if(typeof window.__adAnzahlOffen!=='function')return;
      window.__adAnzahlOffen().then(function(n){ offen=n; leisteZeichnen(); })
        .catch(function(e){ console.warn('Aenderungszahl nicht ermittelbar:',e); });
    },1500);
  }
  function zaehlerAn(){
    if(typeof window.saveState!=='function')return;
    var vorher=window.saveState;
    window.saveState=function(){
      var r=vorher.apply(this,arguments);
      if(!offen)offen=1;               /* sofort sichtbar: es ist etwas offen */
      leisteZeichnen(); spiegeln(); neuZaehlen();
      return r;
    };
  }
  window.__adGesichert=function(){offen=0;leisteZeichnen();};   /* ruft Etappe 3 nach dem Sichern */

  /* Der Postfach-Handler meldet hierüber jede Mail-Aktion. Der Postausgang ist die einzige
     davon, die zwingend ins Büro zurückmuss — deshalb steht er als Zahl in der Leiste. */
  var mailAn=false;
  window.__adMailGeaendert=function(){ leisteZeichnen(); spiegeln(); };

  function escHtml(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function markerName(m){
    var map={
      'data-case-list-menu':'Fälle',
      'data-case-archive-menu':'Fallarchiv',
      'data-calconn-menu':'Kalender, Aufgaben & Kontakte',
      'data-online-forms-menu':'Online-Formulare',
      'data-backup-menu':'Sicherung',
      'data-backup-status-menu':'Sicherungsstatus',
      'data-finance-status':'Finanzen-Status',
      'data-mail-settings-menu':'Mail-Einstellungen',
      'data-mail-settings-status':'Mail-Einstellungen-Status',
      'data-map-settings-menu':'Karten-Einstellungen',
      'data-case-admin-menu':'Datenadministration',
      'data-inbox-menu':'Posteingang',
      'data-quali-menu':'Qualifikationsmanager',
      'data-dok-settings-menu':'Datei-Explorer-Einstellungen',
      'data-bank-settings-menu':'Banking-Einstellungen',
      'data-user-menu':'Nutzer-Menü',
      'data-user-menu-settings':'Einstellungen',
      'data-user-menu-settings-quick':'Einstellungen',
      'data-user-menu-admin':'Admin-Panel',
      'data-user-menu-my-settings':'Meine Einstellungen',
      'data-user-menu-theme':'Darstellung wechseln',
      'data-user-menu-ext-tokens':'Erweiterungs-Zugänge',
      'data-user-menu-logout':'Abmelden',
      'data-user-menu-logout-quick':'Abmelden',
      'data-user-menu-newwindow':'Im neuen Fenster öffnen'
    };
    return map[m]||String(m||'').replace(/^data-/,'').replace(/-/g,' ');
  }
  function grundText(g){
    if(g==='server'||g==='aussendienst-reduziert')return 'Im Außendienst bewusst ausgeblendet, weil dieser Weg Server/Internet benötigt oder als zweiter Bearbeitungsweg unterwegs verwirren würde.';
    if(g==='aussendienst-ohne-sicherung')return 'Im Außendienst bewusst ausgeblendet. Rückweg ist die Änderungsdatei über „Zwischenstand sichern“.';
    if(g==='kein-zweitfenster')return 'Im Außendienst bewusst ausgeblendet, weil ein zweites Fenster einen eigenen Arbeitsspeicher hätte.';
    return 'Im Außendienst bewusst ausgeblendet.';
  }
  function versteckteMenues(){
    var gesehen={}, raus=[];
    document.querySelectorAll('[data-ad-weg]').forEach(function(el){
      var txt=String(el.textContent||el.getAttribute('title')||'').replace(/\s+/g,' ').trim();
      txt=txt.replace(/\s*\d+\s*$/,'').trim()||'Eintrag';
      var grund=el.getAttribute('data-ad-weg')||'';
      var key=txt+'|'+grund;
      if(gesehen[key])return;
      gesehen[key]=1;
      raus.push({label:txt,grund:grundText(grund),tech:grund});
    });
    return raus;
  }
  window.__adMenueErklaeren=function(){
    var modal=document.getElementById('modal'); if(!modal)return;
    var fehlt=(window.__adMenueFehlt||[]).slice();
    var versteckt=versteckteMenues();
    document.getElementById('modalTitle').textContent='Außendienst – Menüeinträge';
    var h='<div class="ad-dialog">'
      +'<p class="ad-intro">Der Außendienstmodus ist bewusst reduziert. Diese Übersicht unterscheidet zwischen absichtlich ausgeblendeten Einträgen und Einträgen, die technisch neu aufgebaut werden sollten, aber in dieser Datei nicht erschienen sind.</p>';
    if(fehlt.length){
      h+='<div class="ad-warn"><b>'+fehlt.length+' Menüeintrag'+(fehlt.length===1?'':'e')+' fehlt/fehlen technisch.</b><br>'
       +'Die Arbeit in der Datei ist dadurch nicht automatisch verloren. Wenn du den Eintrag brauchst, erst „Zwischenstand sichern“ nutzen und im Büro eine neue Außendienstdatei erzeugen.</div>'
       +'<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>Nicht neu aufgebaut</h4></div>'
       +'<div class="ad-vorschau"><table><thead><tr><th>Eintrag</th><th>Technischer Marker</th><th>Hinweis</th></tr></thead><tbody>'
       +fehlt.map(function(m){return '<tr><td><strong>'+escHtml(markerName(m))+'</strong></td><td><code>'+escHtml(m)+'</code></td><td>Der ursprüngliche Button wurde für die Offline-Datei entfernt, der Ersatzbutton wurde beim Öffnen aber nicht wieder eingebaut.</td></tr>';}).join('')
       +'</tbody></table></div></div>';
    }else{
      h+='<div class="ad-sekt"><p class="ad-hint"><b>Keine technischen Menüfehler erkannt.</b> Die rot gemeldeten Einträge sind derzeit nicht vorhanden.</p></div>';
    }
    if(versteckt.length){
      h+='<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>Bewusst ausgeblendet</h4></div>'
       +'<p class="ad-hint">Diese Einträge sind im Außendienstmodus absichtlich nicht sichtbar.</p>'
       +'<div class="ad-vorschau"><table><thead><tr><th>Eintrag</th><th>Warum?</th></tr></thead><tbody>'
       +versteckt.map(function(x){return '<tr><td><strong>'+escHtml(x.label)+'</strong><br><span class="ad-feldpfad">'+escHtml(x.tech)+'</span></td><td>'+escHtml(x.grund)+'</td></tr>';}).join('')
       +'</tbody></table></div></div>';
    }
    h+='<div class="ad-final-actions"><button type="button" class="btn secondary" onclick="closeModal()">Schließen</button></div></div>';
    document.getElementById('modalBody').innerHTML=h;
    modal.classList.remove('hidden');
  };

  /* ---------- Leiste unten ---------- */
  function leisteZeichnen(){
    var d=document.getElementById('adLeiste');
    if(!d){
      d=document.createElement('div');
      d.id='adLeiste';
      /* Nutzerwunsch: oben statt unten. Die Leiste liegt über allem, deshalb muss die Seite
         um ihre Höhe nach unten rücken - sonst verdeckt sie die erste Zeile des Inhalts. */
      d.style.cssText='position:fixed;left:0;right:0;top:0;z-index:9990;background:#1f4e79;color:#fff;'
        +'font:12px system-ui,sans-serif;padding:6px 12px;display:flex;gap:14px;align-items:center;justify-content:center;flex-wrap:wrap';
      document.body.appendChild(d);
    }
    var sicher=idbOk===true?'<span title="Zusätzliche Sicherung im Browser ist aktiv">Zweitschrift aktiv</span>'
             :idbOk===false?'<span style="color:#ffd9a8" title="Der Browser lässt keine Hintergrundsicherung zu">ohne Zweitschrift</span>'
             :'<span style="opacity:.7">Zweitschrift wird geprüft …</span>';

    /* Fallwechsler: Offline gibt es die Datenadministration nicht, über die im Büro der Fall
       gewechselt wird — ohne diesen Wähler wäre man auf den ersten Fall festgenagelt. */
    var reg=window.caseRegistry||[];
    var wahl='';
    if(reg.length>1){
      wahl='<label style="display:flex;align-items:center;gap:6px">Fall:'
        +'<select id="adFallWahl" style="max-width:230px;padding:2px 6px;border-radius:5px;border:1px solid #ffffff55;background:#17405f;color:#fff;font-size:12px">'
        +reg.map(function(e){
           var id=String(e.id||'');
           return '<option value="'+id.replace(/"/g,'&quot;')+'"'+(id===aktuellerFall?' selected':'')+'>'
                 +String(e.label||'Fall').replace(/[<>&]/g,'')+'</option>';
         }).join('')
        +'</select></label>';
    }

    /* Postausgang: Offline gesendete Mails liegen hier fest, bis sie im Büro rausgehen.
       Das muss sichtbar sein — sonst hält man sie für versendet. */
    var post='';
    var md=window.__adMailDaten;
    if(mailAn&&md&&(md.postausgang||[]).length){
      var n=md.postausgang.length;
      post='<span style="color:#ffd9a8" title="Diese Mails gehen erst im Büro raus"><b>'
          +n+' Mail'+(n===1?'':'s')+' im Postausgang</b></span>';
    }

    /* Nicht wieder aufgebaute Menüeinträge: lieber sichtbar melden als den Nutzer beim
       Klienten rätseln lassen, warum ein Modul fehlt. */
    var luecke='';
    var fehlt=window.__adMenueFehlt||[];
    if(fehlt.length){
      luecke='<button type="button" id="adLeisteMenues" style="padding:3px 8px;border-radius:5px;border:1px solid #ffb4b4;background:#fff2f2;color:#8d2929;font-size:12px;cursor:pointer" title="'+fehlt.join(', ').replace(/"/g,'')
            +'"><b>'+fehlt.length+' Menüeintrag'+(fehlt.length===1?'':'e')+' fehlt</b></button>';
    }

    d.innerHTML='<span><b>Außendienst</b> · '+KENN+'</span>'
      +wahl
      +'<span>'+(offen?('<b style="color:#ffd9a8">'+offen+' ungesicherte Änderung'+(offen===1?'':'en')+'</b>'):'alles gesichert')+'</span>'
      +post
      +luecke
      +sicher
      +'<button type="button" id="adLeisteReview" style="padding:3px 10px;border-radius:5px;border:0;background:#e8f4ea;color:#245636;font-size:12px;cursor:pointer">Änderungen ansehen</button>'
      +'<button type="button" id="adLeisteSichern" style="padding:3px 10px;border-radius:5px;border:0;background:#fff;color:#1f4e79;font-size:12px;cursor:pointer">Zwischenstand sichern</button>';

    var sel=document.getElementById('adFallWahl');
    if(sel)sel.onchange=function(){window.__adFallWechsel(this.value);};
    var b=document.getElementById('adLeisteSichern');
    if(b)b.onclick=function(){ if(typeof window.__adRueckgabe==='function')window.__adRueckgabe(true); else window.__adOpen&&window.__adOpen(); };
    var r=document.getElementById('adLeisteReview');
    if(r)r.onclick=function(){
      if(typeof window.__adLokaleAenderungen==='function')window.__adLokaleAenderungen();
      else if(typeof window.__adOpen==='function')window.__adOpen();
      else alert('Die Änderungsliste ist noch nicht bereit.');
    };
    var m=document.getElementById('adLeisteMenues');
    if(m)m.onclick=function(){window.__adMenueErklaeren();};

    /* Platz schaffen - NACH dem Setzen des Inhalts gemessen, weil die Leiste je nach Breite
       ein- oder zweizeilig ist. Ohne das verschwindet die oberste Zeile der Seite darunter. */
    try{
      var hoehe=d.offsetHeight||30;
      document.body.style.paddingTop=hoehe+'px';
      document.body.style.boxSizing='border-box';
    }catch(_e){}
  }

  /* ---------- Warnung beim Schließen ---------- */
  window.addEventListener('beforeunload',function(e){
    if(!offen)return;
    e.preventDefault();
    e.returnValue='Es gibt ungesicherte Änderungen. Diese gehen beim Schließen verloren.';
    return e.returnValue;
  });

  /* Beim Erzeugen werden die Menü-Schaltflächen aus dem Klon entfernt, damit die Einbau-
     Funktionen sie hier mit funktionierenden Handlern neu aufbauen (sonst kommen sie tot an).
     Das ist eine Wette darauf, dass jeder Einbau erneut anläuft. Diese Wette wird geprüft:
     Was nicht zurückkommt, steht in der Konsole und in der Leiste — nicht still fehlend. */
  function menuePruefen(p){
    var nichtPruefen={
      'data-admin-lock-banner':1,
      'data-finance-status':1,
      'data-mail-settings-menu':1,
      'data-mail-settings-status':1,
      'data-online-forms-menu':1,
      'data-user-menu':1
    };
    var erwartet=((p&&p.kopf&&p.kopf.menueMarker)||[]).filter(function(m){return !nichtPruefen[m];});
    if(!erwartet.length)return;
    setTimeout(function(){
      var fehlt=erwartet.filter(function(m){return !document.querySelector('['+m+']');});
      window.__adMenueFehlt=fehlt;
      if(fehlt.length){
        console.warn('Außendienst: diese Menüeinträge wurden nicht neu aufgebaut:',fehlt.join(', '));
        leisteZeichnen();
      }
    },2500);   /* nach den Einbau-Zeitgebern (0 ms und 800 ms) mit Reserve */
  }

  /* ---------- Start ---------- */
  (async function(){
    try{
      if(window.__adSpeicherFehler){
        await schirm('<b style="color:#b4432c">Diese Datei kann ihren Arbeitsspeicher nicht einrichten.</b><br><br>'
          +window.__adSpeicherFehler+'<br><br>Bitte im Büro eine neue Außendienst-Datei erzeugen.');
        return;
      }
      var geladen=await laden();
      menuePruefen(geladen);

      /* Gibt es eine neuere Zweitschrift aus einer früheren Sitzung? */
      var alt=await zweitschriftLesen();
      if(alt&&alt.registry&&alt.registry.length){
        schirmWeg();
        var wann=String(alt.zeit||'').replace('T',' ').slice(0,16);
        if(confirm('In diesem Browser liegt ein gesicherter Arbeitsstand vom '+wann+'.\n\n'
                  +'Soll dieser Stand geladen werden?\n\n'
                  +'OK = gesicherten Stand laden\nAbbrechen = mit dem Stand aus der Datei arbeiten')){
          window.caseRegistry=alt.registry;
          if(alt.bueroLocal)window.bueroLocal=alt.bueroLocal;
          /* Sicherungs-Audit 30.08.2026: die Zweitschrift SICHERT vier Teile (registry,
             bueroLocal, Kalender-/Aufgaben-localStorage, Offline-Postfach) - wiederhergestellt
             wurden nur zwei. Unterwegs erfasste Termine, Aufgaben und Postausgangs-Mails der
             Vorsitzung waren nach einem Browser-Absturz stumm weg. Jetzt kommen alle vier
             zurueck; wir sind hier frueh im Boot, spaetere Renders lesen die Keys frisch. */
          try{
            var lsAlt=alt.localStorage||{};
            for(var lk in lsAlt){if(Object.prototype.hasOwnProperty.call(lsAlt,lk))try{localStorage.setItem(lk,lsAlt[lk]);}catch(_e){}}
          }catch(_e){}
          try{
            var mdA=window.__adMailDaten;
            if(alt.mail&&mdA){
              mdA.postausgang=alt.mail.postausgang||[];
              mdA.aktionen=alt.mail.aktionen||[];
              /* Eingebettete Entwuerfe aus der Datei bleiben; die unterwegs entstandenen
                 (__ad-Marker) kommen aus der Zweitschrift zurueck. */
              mdA.entwuerfe=(mdA.entwuerfe||[]).filter(function(e){return !(e&&e.__ad);}).concat(alt.mail.entwuerfe||[]);
            }
          }catch(_e){}
          try{ if(typeof saveCaseRegistry==='function')saveCaseRegistry(); }catch(_e){}
          var id=(window.caseRegistry[0]||{}).id;
          if(id&&typeof window.switchToCase==='function')window.switchToCase(id);
        }
      }
      schirmWeg();
      zaehlerAn();
      leisteZeichnen();
      db().then(function(){leisteZeichnen();});
    }catch(e){
      await schirm('<b style="color:#b4432c">Die Datei konnte nicht geöffnet werden.</b><br><br>'
        +String(e&&e.message||e)+'<br><br>Bitte im Büro eine neue Außendienst-Datei erzeugen.');
    }
  })();
})();
