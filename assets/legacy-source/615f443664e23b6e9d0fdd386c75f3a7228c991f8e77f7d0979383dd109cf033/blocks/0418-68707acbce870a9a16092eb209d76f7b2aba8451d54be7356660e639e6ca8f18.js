
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 1 — Snapshot erzeugen
   ----------------------------------------------------------------------------
   Menueeintrag im Nutzer-Menue + quadratischer Icon-Button, Export-Dialog mit
   Fallauswahl und Zugangsdaten-Haekchen, Erzeugung der autarken HTML-Datei.

   BAUPLAN uebernommen von `downloadAllCredentialsHTML()` (Klon -> Injektion ->
   outerHTML -> Blob). Datenziel ist der neue Block #embeddedFieldData, der
   derselben Konvention folgt wie die vier Zugangsdaten-Bloecke.

   ZUGANGSDATEN — WICHTIGE EINSCHRAENKUNG, die die Oberflaeche abbildet:
   Einbetten laesst sich nur, was der Client ueberhaupt im Klartext hat. Das sind
   genau VIER Bereiche (die vier #embedded*Config-Bloecke): KI, Simple-Fax, eBO
   und Karten. Mail-Konten, Kalenderverbindungen und Bankzugaenge liegen
   serverseitig VERSCHLUESSELT (*_encrypted, server/crypto.js) und werden von
   keiner Route im Klartext herausgegeben - sie koennen hier gar nicht angeboten
   werden. Statt zwei Haekchen zu zeigen, die still nichts tun, benennt der
   Dialog das ausdruecklich.
   ========================================================================== */
(function(){
  'use strict';

  var SICHT={mail:{an:true,anhaenge:true,wochen:4},schutz:{an:true}}; /* Zustand des offenen Dialogs */
  var MAIL_VORGABE={an:true,anhaenge:true,wochen:4};

  /* Fallauswahl wird ausschließlich über die dauerhafte Fall-ID geführt. */
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function z2(v){return String(v).padStart(2,'0');}
  function stempel(){var d=new Date();return String(d.getFullYear()).slice(2)+z2(d.getMonth()+1)+z2(d.getDate())+'-'+z2(d.getHours())+z2(d.getMinutes());}
  function adFallId(entry,index){
    return String((entry&&(entry.caseId||entry.id))||index);
  }

  /* ---------- Zugangsdaten-Bereiche (genau die vier einbettbaren) ---------- */
  var ZUGAENGE=[
    {id:'ai',   node:'embeddedAIConfig',        label:'KI-Zugang',        hinweis:'Nur nötig, wenn du unterwegs über einen Hotspot KI-Funktionen nutzen willst.'},
    {id:'fax',  node:'embeddedSimpleFaxConfig', label:'Simple-Fax',       hinweis:'Faxversand braucht ohnehin Internet.'},
    {id:'ebo',  node:'embeddedEboConfig',       label:'eBO.connect',      hinweis:'Nachrichtenversand braucht ohnehin Internet.'},
    {id:'map',  node:'embeddedMapConfig',       label:'Karten-Schlüssel', hinweis:'Kartendienste laden Kacheln aus dem Netz.'}
  ];

  /* ---------- Kompression + Base64 ---------- */
  async function packen(text){
    if(typeof CompressionStream==='undefined')return {enc:'plain',data:text};
    try{
      var cs=new CompressionStream('deflate-raw');
      var buf=await new Response(new Blob([text]).stream().pipeThrough(cs)).arrayBuffer();
      return {enc:'deflate-raw',data:b64(new Uint8Array(buf))};
    }catch(_e){ return {enc:'plain',data:text}; }
  }
  /* Stueckweise, sonst sprengt String.fromCharCode.apply bei grossen Daten den Stapel. */
  function b64(bytes){
    var s='',i,SCHRITT=0x8000;
    for(i=0;i<bytes.length;i+=SCHRITT)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+SCHRITT));
    return btoa(s);
  }

  /* ---------- Fallliste ---------- */
  async function faelleLesen(warnungen){
    if(window.__appMode==='online'&&typeof window.__adCaseEntries==='function'){
      try{ return await window.__adCaseEntries(warnungen)||[]; }
      catch(e){ warnungen.push('Die Fallliste konnte nicht geladen werden: '+(e&&e.message||e)); return []; }
    }
    var reg=Array.isArray(window.caseRegistry)?window.caseRegistry:[];
    return reg.map(function(r){return {caseId:r.id,label:r.label||'Fall',archived:!!r.archived,state:r.state||null};});
  }

  /* Dokumente des Dokumenteneditors. Die Liste wird beim Öffnen frisch aus dem tatsächlich
     installierten Katalog aufgebaut, damit auch später ergänzte amtliche Dokumente automatisch
     in der Außendienstauswahl erscheinen. */
  function dokumenteLesen(){
    var gruppen={};
    try{(typeof REPORT_GROUPS!=='undefined'?REPORT_GROUPS:[]).forEach(function(g){gruppen[g.id]=g.title||g.id;});}catch(_e){}
    try{
      return (typeof REPORTS!=='undefined'?REPORTS:[]).filter(function(r){
        if(!(r&&r.id&&typeof SCHEMAS!=='undefined'&&SCHEMAS[r.id]))return false;
        /* Eigenformulare (custom_) reisen ab Bauabschnitt 7 mit: der Generator bettet ihre
           Definition (#embeddedCustomForms) und - bei eigenem Vordruck - die PDF-Bytes
           (pdf-base64-Bloecke) in die erzeugte Datei ein. Sie gehoeren also in die Mitnahmeliste. */
        return true;
      }).map(function(r){return {id:String(r.id),title:r.title||r.id,group:gruppen[r.group]||''};});
    }catch(_e){return [];}
  }

  /* ---------- Bürodaten ----------
     BEFUND AUS DEM PRAXISTEST (21.07.): Die erste Fassung las nur die Lokalmodus-Schlüssel aus
     dem Browserspeicher. Im ONLINE-Betrieb sind die aber leer — Kalender, Aufgaben, Finanzen,
     Fahrtenbuch, Bürostammdaten, Unterschriften und das Büro-Adressbuch liegen auf dem SERVER
     (Muster überall: `if(isBueroLocalMode()) bueroLocal.X else fetch('/api/…')`). Die Datei kam
     unterwegs also ohne Kalender und ohne Aufgaben an, während Fristen (die in den Falldaten
     stecken) da waren. Genau dieses Bild hat der Nutzer gemeldet.

     Jetzt wird online von den Server-Endpunkten gelesen und in die Lokalmodus-Form gebracht.
     Für die Kernbereiche gibt es dafür bereits `loadAllBueroData()` (Z. ~41177) — die
     Zuordnung wird nicht ein zweites Mal geschrieben.

     WICHTIG: Jeder Bereich wird GEZÄHLT und im Dialog angezeigt. Ein leeres Ergebnis fällt damit
     vor dem Herunterladen auf, statt erst beim Klienten. */
  async function holen(url,feld){
    try{
      var r=await fetch(url,{credentials:'same-origin'});
      if(!r.ok)return {fehler:'HTTP '+r.status};
      var d=await r.json();
      var v=d&&feld?d[feld]:d;
      return {wert:v};
    }catch(e){ return {fehler:String(e&&e.message||e)}; }
  }

  /* `mailOpt` kommt als Parameter herein statt aus dem Dialogzustand: Der Sammler soll ohne
     offenen Dialog aufrufbar und für sich prüfbar bleiben. */
  async function bueroLesen(bericht,mailOpt){
    var raus={localStorage:{},uiPrefs:null,bueroLocal:null};
    function melde(name,wert,fehler){
      var n=Array.isArray(wert)?wert.length:(wert&&typeof wert==='object'?Object.keys(wert).length:(wert?1:0));
      bericht.push({name:name,anzahl:n,fehler:fehler||''});
      return wert;
    }
    function stammdatenVorschlaege (){
      try{return window.__stammdatenSuggestions?JSON.parse(JSON.stringify(window.__stammdatenSuggestions)):{};}
      catch(_e){return {};}
    }
    function ausgewaehlteIntakes(entries){
      var ids=new Set(Object.keys(SICHT.gewaehlt||{}).filter(function(id){return SICHT.gewaehlt[id];}).map(String));
      return (Array.isArray(entries)?entries:[]).filter(function(entry){
        var id=String(entry&&entry.state&&entry.state.targetCaseId||'');
        return !!id&&ids.has(id);
      });
    }

    try{ if(window.__uiPrefs)raus.uiPrefs=JSON.parse(JSON.stringify(window.__uiPrefs)); }catch(_e){}

    if(window.__appMode!=='online'){
      /* Lokalmodus: alles steht ohnehin im Browserspeicher. */
      ['betreuungsbuero.bueroLocal.v1','betreuungsbuero.calendarEvents.v1','betreuungsbuero.todos.v1',
       'betreuungsbuero.todoManualOrder.v1','betreuungsbuero.signatures.v1','betreuungsbuero.bueroAdress.v1',
       'betreuungsbuero.bueroDocs.v1','betreuungsbuero.addressbook.cache.v1','bb_suggestion_registry_v1'].forEach(function(k){
        try{ var v=localStorage.getItem(k); if(v!=null)raus.localStorage[k]=v; }catch(_e){}
      });
      try{ raus.bueroLocal=window.bueroLocal?JSON.parse(JSON.stringify(window.bueroLocal)):null; }catch(_e){}
      if(!raus.bueroLocal||typeof raus.bueroLocal!=='object')raus.bueroLocal={};
      var lokaleIntakes=ausgewaehlteIntakes(raus.bueroLocal.caseIntakes||[]);
      if(window.__ciHydrateAll)lokaleIntakes=await window.__ciHydrateAll(lokaleIntakes);
      if(window.__ciVerifyEntries)await window.__ciVerifyEntries(lokaleIntakes);
      raus.bueroLocal.caseIntakes=melde('Fallbeginn-OCR',lokaleIntakes);
      raus.bueroLocal.stammdatenSuggestions=melde('Stammdaten-Vorschläge',stammdatenVorschlaege());
      melde('Bürodaten (lokal)',raus.bueroLocal||{});
      return raus;
    }

    /* --- Online: vom Server holen --- */
    var kern=null;
    try{ if(typeof loadAllBueroData==='function')kern=await loadAllBueroData(); }
    catch(e){ bericht.push({name:'Büro-Kerndaten',anzahl:0,fehler:String(e&&e.message||e)}); }
    kern=kern||{};

    var termine=await holen('/api/calendar/events','events');
    var aufgaben=await holen('/api/todos','todos');
    var raten=await holen('/api/mileage/rates','rates');
    var unterschriften=await holen('/api/signatures?all=1','signatures');
    var bKontakte=await holen('/api/office-contacts','contacts');
    var posteingang=await holen('/api/inbox','documents');
    var km=await holen('/api/office-json/kontaktmonitor','data');
    var qm=await holen('/api/office-json/qualifikationen','data');
    var sr = await holen('/api/office-json/suggestion_registry','data');
    var ci=await holen('/api/office-json/case_intakes?hydrateOcr=1','data');
    var ciEntries=ausgewaehlteIntakes(ci.wert&&ci.wert.entries||[]);
    if(window.__ciVerifyEntries)await window.__ciVerifyEntries(ciEntries);

    raus.localStorage['betreuungsbuero.calendarEvents.v1']=JSON.stringify(melde('Termine',termine.wert||[],termine.fehler));
    raus.localStorage['betreuungsbuero.todos.v1']=JSON.stringify(melde('Aufgaben',aufgaben.wert||[],aufgaben.fehler));
    raus.localStorage['betreuungsbuero.signatures.v1']=JSON.stringify(melde('Unterschriften',unterschriften.wert||[],unterschriften.fehler));
    /* Büro-Adressbuch: Server liefert {id,data} - der Lokalmodus erwartet flache Einträge. */
    var bk=(bKontakte.wert||[]).map(function(x){return Object.assign({},x&&x.data,{id:x&&x.id});});
    raus.localStorage['betreuungsbuero.bueroAdress.v1']=JSON.stringify(melde('Büro-Kontakte',bk,bKontakte.fehler));

    raus.bueroLocal={
      financeEntries:melde('Finanz-Posten',kern.financeEntries||[]),
      invoiceEntries:melde('Ausgangsrechnungen',kern.invoiceEntries||[]),
      mileageVehicles:melde('Fahrzeuge',kern.vehicles||[]),
      mileageTrips:melde('Fahrten',kern.trips||[]),
      mileageRates:melde('Kilometersätze',raten.wert||[],raten.fehler),
      buOverviewEntries:melde('Betreuungsübersicht',kern.buItems||[]),
      officeProfile:kern.officeProfile||null,
      officeBankAccounts:melde('Bürokonten',kern.officeBankAccounts||[]),
      officeEmployees:melde('Mitarbeitende',kern.officeEmployees||[]),
      /* Personenregister (Etappe 2): die Fallfelder tragen Personen-IDs - ohne die mitgereiste
         Liste zeigte der Aussendienst rohe IDs statt Namen (gatherPersons faellt unterwegs auf
         bueroLocal.persons zurueck). */
      persons:await (async()=>{try{const r=await fetch('/api/persons',{credentials:'same-origin'});
        return melde('Personen',r.ok?(((await r.json()).persons)||[]):[]);}catch(_e){return melde('Personen',[])}})(),
      mapSettings:(window.bueroLocal&&window.bueroLocal.mapSettings)||null,
      inboxDocuments:melde('Posteingang',posteingang.wert||[],posteingang.fehler),
      /* `office_json` liefert `{entries:[…]}`, `loadBueroLocal()` erwartet aber ein ARRAY und
         verwirft alles andere stillschweigend. Ohne dieses Auspacken war der Kontaktmonitor
         unterwegs leer UND der Rückgabe-Vergleich zeigte 18 Phantom-Löschungen. */
      kontaktmonitor:melde('Kontaktmonitor',
        (km.wert&&Array.isArray(km.wert.entries))?km.wert.entries:(Array.isArray(km.wert)?km.wert:[]),
        km.fehler),
      /* MUSS über melde() laufen: Vorher stand hier nur der stille Rückfall `||{entries:{}}`.
         Ein 404 des Servers (etwa weil er die Schlüssel-Whitelist noch nicht kennt) blieb damit
         unsichtbar - die Datei reiste ohne Qualifikationen ab, ohne dass es jemand merkte. */
      qualifikationen:melde('Qualifikationen',qm.wert||{entries:{}},qm.fehler),
      stammdatenSuggestions:melde('Stammdaten-Vorschläge',stammdatenVorschlaege()),
      suggestionRegistry : melde('Vorschlagslisten',sr.wert||{fields:{}},sr.fehler),
      caseIntakes:melde('Fallbeginn-OCR',ciEntries,ci.fehler)
    };
    melde('Bürostammdaten',kern.officeProfile?[1]:[],kern.officeProfile?'':'nicht geladen');

    /* Kontoauszüge, Buchungen, Belege: Die Finanzansicht bezieht sie NICHT aus `bueroLocal`,
       sondern aus einer eigenen Sitzungsablage. Sie reisen daher als eigener Zweig mit und
       werden beim Laden dort eingesetzt. Ohne das war die Finanzansicht unterwegs leer,
       obwohl „Finanz-Posten ✓" gemeldet wurde - die Posten sind nur ein Teil des Moduls. */
    var ausz=await holen('/api/finance/statements','statements');
    var buch=await holen('/api/finance/transactions','transactions');
    var bel =await holen('/api/finance/receipts','receipts');
    raus.finance={
      statements:melde('Kontoauszüge',ausz.wert||[],ausz.fehler),
      transactions:melde('Buchungen',buch.wert||[],buch.fehler),
      receipts:melde('Belege',bel.wert||[],bel.fehler)
    };

    /* --- E-Mail ---
       Als einziger Bereich nicht aus dem Browserspeicher, sondern Nachricht für Nachricht
       vom Server. Das dauert spürbar, deshalb steht es unter eigener Kontrolle im Dialog. */
    /* --- Falldateien (D16): Nur-Lesen-Kopien aus dem Dokumentenspeicher --- */
    var dokWert=String(window.__adDokWert||'');
    if(dokWert && typeof window.__adDokSammeln==='function'){
      try{
        var dokFaelle=Object.keys(SICHT.gewaehlt||{}).filter(function(k){return SICHT.gewaehlt[k];})
          .map(function(id){var e=(window.__onlineCaseCache&&window.__onlineCaseCache.get)?window.__onlineCaseCache.get(id):null;return {id:id,label:(e&&e.label)||String(id)};});
        var dok=await window.__adDokSammeln(dokWert,dokFaelle,melden);
        raus.dokumente=dok.daten;
        bericht.push({name:'Falldateien (Dokumente)',anzahl:dok.bericht.dateien,
                      fehler:dok.bericht.fehler.length
                        ?(dok.bericht.fehler.length+' Problem(e): '+dok.bericht.fehler.join(' · ')):''});
      }catch(eDok){bericht.push({name:'Falldateien (Dokumente)',anzahl:0,fehler:String((eDok&&eDok.message)||eDok)});}
    }
    if((mailOpt||{}).an && typeof window.__adMailSammeln==='function'){
      try{
        var post=await window.__adMailSammeln(mailOpt,melden);
        raus.mail=post.daten;
        bericht.push({name:'E-Mail-Nachrichten',anzahl:post.bericht.nachrichten,
                      fehler:post.bericht.fehler.length?post.bericht.fehler[0]:''});
        if((mailOpt||{}).anhaenge)
          bericht.push({name:'E-Mail-Anhänge',anzahl:post.bericht.anhaenge,
                        fehler:post.bericht.uebersprungen.length?(post.bericht.uebersprungen.length+' ausgelassen (zu groß)'):''});
      }catch(e){ bericht.push({name:'E-Mail-Postfach',anzahl:0,fehler:String(e&&e.message||e)}); }
    }
    return raus;
  }

  /* Der aktuelle Bürostand fuer den Rueckgabe-Vergleich.
     NOETIG, weil `window.bueroLocal` im ONLINE-Betrieb NICHT die Bürodaten enthaelt - dort
     kommen sie von den Server-Endpunkten. Der Vergleich las bisher diese leere Ablage und
     meldete deshalb alles als geloescht. Ohne Postfach (das dauert und aendert am Vergleich
     nichts). */
	  window.__adBueroJetzt=async function(){
	    var bericht=[];
	    var r=await bueroLesen(bericht,{an:false});
	    var root={};
	    try{ root=JSON.parse(JSON.stringify((r&&r.bueroLocal)||{})); }catch(_e){ root=(r&&r.bueroLocal)||{}; }
	    function arr(key){
	      try{
	        var raw=r&&r.localStorage&&r.localStorage[key];
	        var v=typeof raw==='string'?JSON.parse(raw):raw;
	        return Array.isArray(v)?v:[];
	      }catch(_e){return [];}
	    }
	    root.calendarEvents=arr('betreuungsbuero.calendarEvents.v1');
	    root.todos=arr('betreuungsbuero.todos.v1');
	    /* Buero-Kontakte auch HIER - ohne sie waere die "Buero jetzt"-Spalte fuer jede
	       bueroKontakte-Zeile leer und die Konflikt-Erkennung wirkungslos (Kartierungsbefund
	       Kontakt-Rueckweg 30.08.2026). */
	    try{
	      var kroh=r&&r.localStorage&&r.localStorage['betreuungsbuero.bueroAdress.v1'];
	      var knorm=window.__adKontakteAusRoh?window.__adKontakteAusRoh(kroh):{contacts:[],merges:[]};
	      root.bueroKontakte=knorm.contacts;
	      root.bueroKontaktMerges=knorm.merges;
	    }catch(_e){root.bueroKontakte=[];root.bueroKontaktMerges=[];}
	    return root;
	  };

  /* ---------- Dialog ---------- */
  window.__adOpen=async function(){
    if(typeof window.__menuPermissionAllowed==='function'&&!window.__menuPermissionAllowed('useFieldService')){
      toast('Keine Berechtigung, den Außendienstmodus zu nutzen.');
      return;
    }
    var modal=document.getElementById('modal');
    if(!modal)return;
    document.getElementById('modalTitle').textContent='Außendienst – Datei für unterwegs';
    document.getElementById('modalBody').innerHTML='<p class="ad-lade">Fälle werden geladen …</p>';
    modal.classList.remove('hidden');

    var warnungen=[];
    SICHT.faelle=await faelleLesen(warnungen);
    SICHT.warnungen=warnungen;
    SICHT.gewaehlt={};
    SICHT.dokumentListe=dokumenteLesen();
    SICHT.dokumente={};
    SICHT.dokumentListe.forEach(function(d){SICHT.dokumente[d.id]=true;});
    SICHT.zugaenge={};
    SICHT.mail=Object.assign({},MAIL_VORGABE);
    SICHT.schutz={an:true};
    zeichnen();
    /* Ordnerliste nachladen, ohne den Dialog aufzuhalten (Nutzerwunsch 30.08.2026). */
    try{if(window.__adMailKontenLaden)window.__adMailKontenLaden();}catch(_e){}
  };

  function zeichnen(){
    var b=document.getElementById('modalBody'); if(!b)return;
    var f=SICHT.faelle||[];
    var h='<div class="ad-dialog">';

    h+='<p class="ad-intro">Lädt die Software mitsamt den gewählten Falldaten als <b>einzelne HTML-Datei</b> '
     + 'herunter. Diese Datei arbeitet ohne Internet und ohne Server — unterwegs per Doppelklick öffnen. '
     + 'Nach der Rückkehr lassen sich die Änderungen kontrolliert zurückspielen.</p>';

    if((SICHT.warnungen||[]).length){
      h+='<div class="ad-warn"><b>Hinweise beim Laden:</b><ul>'
        + SICHT.warnungen.map(function(w){return '<li>'+esc(w)+'</li>';}).join('')+'</ul></div>';
    }

    /* --- Fallauswahl --- */
    h+='<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>1. Welche Fälle sollen mit?</h4></div>'
     + '<div class="ad-bulk-actions" aria-label="Fallauswahl bearbeiten">'
     + '<button type="button" class="ad-bulk-btn" onclick="window.__adAlle(true)">Alle auswählen</button>'
     + '<span class="ad-bulk-sep">·</span>'
     + '<button type="button" class="ad-bulk-btn" onclick="window.__adAlle(false)">Alle abwählen</button></div>';
    h+='<p class="ad-hint">Nur ausgewählte Fälle reisen mit. Das ist bewusst so: Geht das Gerät verloren, '
     + 'ist nur betroffen, wen du ohnehin besucht hättest.</p>';
    if(!f.length){
      h+='<p class="ad-leer">Keine Fälle gefunden.</p>';
    }else{
      h+='<div class="ad-liste">'+f.map(function(x,i){
        return '<label class="ad-zeile"><input type="checkbox" data-ad-fall="'+i+'" onchange="window.__adFall('+i+',this.checked)">'
             + '<span class="ad-name">'+esc(x.label||('Fall '+(i+1)))+'</span>'
             + (x.archived?'<span class="ad-tag">archiviert</span>':'')+'</label>';
      }).join('')+'</div>';
    }
    h+='</div>';

    /* --- Dokumente des Dokumenteneditors --- */
    var dokumente=SICHT.dokumentListe||[];
    h+='<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>2. Welche Dokumente sollen mit?</h4></div>'
     + '<div class="ad-bulk-actions" aria-label="Dokumentauswahl bearbeiten">'
     + '<button type="button" class="ad-bulk-btn" onclick="window.__adDokAlle(true)">Alle auswählen</button>'
     + '<span class="ad-bulk-sep">·</span>'
     + '<button type="button" class="ad-bulk-btn" onclick="window.__adDokAlle(false)">Alle abwählen</button></div>';
    h+='<p class="ad-hint">Standardmäßig sind alle Dokumente des Dokumenteneditors ausgewählt. '
     + 'Abgewählte Dokumente, ihre Berichtsdaten und ihre amtlichen PDF-Vorlagen werden nicht in die Außendienst-Datei aufgenommen.</p>';
    if(!dokumente.length){
      h+='<p class="ad-leer">Keine Dokumente im Dokumenteneditor gefunden.</p>';
    }else{
      h+='<div class="ad-liste ad-dokument-liste">'+dokumente.map(function(d,i){
        return '<label class="ad-zeile"><input type="checkbox" data-ad-dokument="'+i+'" checked onchange="window.__adDokument('+i+',this.checked)">'
             + '<span class="ad-name">'+esc(d.title)+'</span>'
             + (d.group?'<span class="ad-sub">'+esc(d.group)+'</span>':'')+'</label>';
      }).join('')+'</div>';
    }
    h+='</div>';

    /* --- Zugangsdaten --- */
    h+='<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>3. Zugangsdaten mitnehmen?</h4></div>';
    h+='<p class="ad-hint">Standard ist <b>aus</b>. Offline brauchst du sie nicht — Mailversand und '
     + 'Kalenderabgleich laufen erst zu Hause wieder über den Server.</p>';
    h+='<div class="ad-liste">'+ZUGAENGE.map(function(z){
      return '<label class="ad-zeile"><input type="checkbox" data-ad-zug="'+z.id+'" onchange="window.__adZug(\''+z.id+'\',this.checked)">'
           + '<span class="ad-name">'+esc(z.label)+'</span><span class="ad-sub">'+esc(z.hinweis)+'</span></label>';
    }).join('')+'</div>';
    h+='<p class="ad-hint ad-hint-warn"><b>Nicht anwählbar:</b> Mail-Konten, Kalenderverbindungen und '
     + 'Bankzugänge liegen auf dem Server verschlüsselt und werden von dort nie im Klartext '
     + 'herausgegeben — sie lassen sich technisch nicht einbetten. Du siehst und schreibst unterwegs '
     + 'trotzdem Termine, Aufgaben und Mails; übertragen wird zu Hause.</p>';
    /* D16: Falldateien aus dem Dokumentenspeicher mitnehmen (Nur-Lesen-Kopien). */
    var dokW=String(window.__adDokWert||'');
    h+='<label class="ad-zeile"><span class="ad-name">Falldateien (Dokumentenspeicher) mitnehmen</span>'
     + '<select data-ad-dok onchange="window.__adDokWert=this.value" style="margin-left:auto">'
     + '<option value=""'+(dokW===''?' selected':'')+'>Nicht mitnehmen</option>'
     + '<option value="7"'+(dokW==='7'?' selected':'')+'>Letzte 7 Tage</option>'
     + '<option value="31"'+(dokW==='31'?' selected':'')+'>Letzte 31 Tage</option>'
     + '<option value="180"'+(dokW==='180'?' selected':'')+'>Letzte 180 Tage</option>'
     + '<option value="365"'+(dokW==='365'?' selected':'')+'>Letzte 365 Tage</option>'
     + '<option value="alle"'+(dokW==='alle'?' selected':'')+'>Alle Dateien</option>'
     + '</select>'
     + '<span class="ad-sub">Nur-Lesen-Kopien der oben gewählten Fälle (Zeitraum = letzte Änderung der Datei). Unterwegs über die Dokumente-Kachel lesbar; große Bestände machen die Datei schwer - über 250 MB kommt eine Rückfrage.</span></label>';
    h+='</div>';

    /* --- E-Mail ---
       Anders als der Rest wird das Postfach nicht aus dem Browserspeicher gelesen, sondern
       Nachricht für Nachricht vom Server geholt. Das dauert, deshalb ist es begrenzbar. */
    h+='<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>4. E-Mail-Postfach</h4></div>';
    h+='<p class="ad-hint">Nachrichten werden einzeln vom Server geholt und in die Datei gelegt. '
     + 'Unterwegs sind sie dann <b>lesbar samt Anhängen</b>. Antworten und neue Mails wandern in einen '
     + '<b>Postausgang</b> und werden mit der Rückgabedatei ins Büro gebracht — gesendet wird von hier aus.</p>';
    h+='<div class="ad-liste">'
     + '<label class="ad-zeile"><input type="checkbox" data-ad-mail="an"'+(SICHT.mail.an?' checked':'')
     + ' onchange="window.__adMailOpt(\'an\',this.checked)"><span class="ad-name">Postfach mitnehmen</span>'
     + '<span class="ad-sub">Ohne Häkchen bleibt der E-Mail-Bereich unterwegs leer.</span></label>'
     + '<label class="ad-zeile"><input type="checkbox" data-ad-mail="anhaenge"'+(SICHT.mail.anhaenge?' checked':'')
     + ' onchange="window.__adMailOpt(\'anhaenge\',this.checked)"><span class="ad-name">Anhänge mitnehmen</span>'
     + '<span class="ad-sub">Bis 5 MB je Datei. Größere werden ausgelassen und beim Öffnen als fehlend gekennzeichnet.</span></label>'
     + '</div>';
    h+='<p class="ad-hint" style="margin-top:8px">Zeitfenster: '
     + '<select onchange="window.__adMailOpt(\'wochen\',this.value)" style="font:inherit;padding:2px 6px">'
     + [1,2,4,8,12].map(function(w){
         return '<option value="'+w+'"'+(SICHT.mail.wochen===w?' selected':'')+'>'
              + (w===1?'1 Woche':w+' Wochen')+'</option>';
       }).join('')
     + '</select> — je größer, desto länger dauert das Erzeugen. '
     + 'Je Ordner reisen höchstens die <b>neuesten 100 Nachrichten</b> mit (Nutzerentscheid 30.08.2026: '
     + 'das reicht unterwegs; ältere holt im Büro die Suche).</p>';
    /* Ordner-Auswahl je Konto (Nutzerwunsch 30.08.2026): Standard ist alles an außer
       Papierkorb und Spam. Die Liste kommt vom Server und wird nach dem Zeichnen des
       Dialogs nachgeladen - der Dialog bleibt dadurch sofort bedienbar. */
    h+='<div id="adMailKonten" class="ad-liste" style="margin-top:8px"><span class="ad-sub">Konten und Ordner werden geladen …</span></div>';
    h+='</div>';

    /* --- Schutz (Etappe 6) --- */
    h+='<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>5. Schutz</h4></div>'
     + '<p class="ad-hint">Die Verschlüsselung schützt die <b>Datei</b> im Downloads-Ordner oder auf dem Stick. '
     + 'Im laufenden Betrieb liegen die Daten im Browserspeicher; das Gerät selbst muss weiterhin gesperrt und verschlüsselt sein.</p>'
     + '<div class="ad-liste">'
     + '<label class="ad-zeile"><input type="checkbox" data-ad-schutz="an" checked onchange="window.__adSchutz(this.checked)">'
     + '<span class="ad-name">Datei mit Passwort verschlüsseln</span><span class="ad-sub">PBKDF2/SHA-256 + AES-GCM-256.</span></label>'
     + '<div id="adPwZeile" class="ad-zeile" style="align-items:flex-start"><span class="ad-name">Passwort</span>'
     + '<span class="ad-sub" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;min-width:300px">'
     + '<input id="adPw1" type="password" autocomplete="new-password" placeholder="Passwort" style="font:inherit;padding:6px 8px;border:1px solid #cbd6e0;border-radius:6px">'
     + '<input id="adPw2" type="password" autocomplete="new-password" placeholder="Wiederholen" style="font:inherit;padding:6px 8px;border:1px solid #cbd6e0;border-radius:6px"></span></div>'
     + '</div></div>';

    h+='<div class="ad-fuss"><div id="adFortschritt" class="ad-fortschritt"></div>'
     + '<button type="button" class="btn" id="adStart"'+(window.__demoModus?' disabled title="In der Vorführung wird keine mitnehmbare Datei erzeugt."':'')+' onclick="window.__adErzeugen()">Außendienst-Datei erzeugen</button></div>'
     + (window.__demoModus?'<p style="margin:8px 0 0;font-size:12px;color:#8a6d3b">Vorführbetrieb: Die mitnehmbare Datei enthielte die vollständige Anwendung – sie wird hier nicht erzeugt.</p>':'');
    h+='</div>';
    b.innerHTML=h;
    standAktualisieren();
  }

  function standAktualisieren(){
    var n=Object.keys(SICHT.gewaehlt||{}).filter(function(k){return SICHT.gewaehlt[k];}).length;
    var d=Object.keys(SICHT.dokumente||{}).filter(function(k){return SICHT.dokumente[k];}).length;
    var btn=document.getElementById('adStart'); if(!btn)return;
    btn.disabled=!n;
    btn.textContent=n?('Außendienst-Datei mit '+n+' Fall'+(n===1?'':'en')+' und '+d+' Dokument'+(d===1?'':'en')+' erzeugen'):'Bitte mindestens einen Fall wählen';
  }

  window.__adFall=function(i,an){
    var id=adFallId((SICHT.faelle||[])[i],i);
    if(an)SICHT.gewaehlt[id]=true;else delete SICHT.gewaehlt[id];
    standAktualisieren();
  };
  window.__adZug =function(id,an){SICHT.zugaenge[id]=!!an;};
  window.__adDokument=function(i,an){
    var d=(SICHT.dokumentListe||[])[i]; if(!d)return;
    SICHT.dokumente[d.id]=!!an;
    standAktualisieren();
  };
  window.__adDokAlle=function(an){
    SICHT.dokumente={};
    (SICHT.dokumentListe||[]).forEach(function(d){SICHT.dokumente[d.id]=!!an;});
    document.querySelectorAll('[data-ad-dokument]').forEach(function(el){el.checked=!!an;});
    standAktualisieren();
  };
  window.__adMailOpt=function(feld,wert){
    SICHT.mail=SICHT.mail||Object.assign({},MAIL_VORGABE);
    SICHT.mail[feld]=(feld==='wochen')?Math.max(1,+wert||4):!!wert;
  };
  /* --- Ordner-Auswahl je Konto (Nutzerwunsch 30.08.2026) ---
     SICHT.mail.konten = { kontoId: { an:true/false, ordner:{ pfad:true/false } } }
     Fehlt ein Eintrag, gilt er als angewählt - so nehmen auch Konten/Ordner teil, die erst
     nach dem Zeichnen des Dialogs entstehen. Nur ein ausdrückliches false lässt aus. */
  function adMailKontenZeichnen(konten,ordnerJeKonto){
    var wrap=document.getElementById('adMailKonten');
    if(!wrap)return;
    if(!konten.length){wrap.innerHTML='<span class="ad-sub">Kein Mailkonto eingerichtet — der Abschnitt bleibt wirkungslos.</span>';return;}
    var wahl=SICHT.mail.konten=SICHT.mail.konten||{};
    var h='';
    konten.forEach(function(acc){
      var k=wahl[acc.id]=wahl[acc.id]||{an:true,ordner:{}};
      var ordner=ordnerJeKonto[acc.id]||[];
      ordner.forEach(function(f){
        if(!(f.path in k.ordner)){
          /* Vorgabe: Papierkorb und Spam bleiben zu Hause - wer sie braucht, hakt sie an. */
          k.ordner[f.path]=!(f.specialUse==='\\Trash'||f.specialUse==='\\Junk');
        }
      });
      h+='<details class="ad-mail-konto" style="margin:2px 0"><summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:7px">'
       + '<input type="checkbox" '+(k.an!==false?'checked':'')+' onclick="event.stopPropagation()" onchange="window.__adMailKonto(\''+String(acc.id).replace(/'/g,'')+'\',this.checked)">'
       + '<span class="ad-name">'+(acc.label||acc.email||acc.id)+'</span>'
       + '<span class="ad-sub">'+ordner.length+' Ordner — aufklappen zum Auswählen</span></summary>'
       + '<div style="padding:4px 0 4px 26px">'
       /* Nutzerwunsch 30.08.2026 (Praxis-Screenshot mit 67 Outlook-Ordnern): je Konto
          zwei Sammel-Knoepfe im Stil der Fall-/Dokumentabschnitte. */
       + '<div class="ad-bulk-actions" style="margin:0 0 5px">'
       + '<button type="button" class="ad-bulk-btn"'+(k.an===false?' disabled':'')+' onclick="window.__adMailOrdnerAlle(\''+String(acc.id).replace(/'/g,'')+'\',true,this)">Alle auswählen</button>'
       + '<span class="ad-bulk-sep">·</span>'
       + '<button type="button" class="ad-bulk-btn"'+(k.an===false?' disabled':'')+' onclick="window.__adMailOrdnerAlle(\''+String(acc.id).replace(/'/g,'')+'\',false,this)">Alle abwählen</button>'
       + '</div>'
       + ordner.map(function(f){
           var an=k.ordner[f.path]!==false;
           return '<label class="ad-zeile" style="padding:2px 0"><input type="checkbox" '+(an?'checked':'')+(k.an===false?' disabled':'')
             + ' onchange="window.__adMailOrdnerWahl(\''+String(acc.id).replace(/'/g,'')+'\',this.getAttribute(\'data-pfad\'),this.checked)" data-pfad="'+String(f.path).replace(/"/g,'&quot;')+'">'
             + '<span class="ad-name">'+(f.name||f.path)+'</span>'
             + '<span class="ad-sub">'+(typeof f.total==='number'?f.total+' Nachrichten':'')+'</span></label>';
         }).join('')
       + '</div></details>';
    });
    wrap.innerHTML=h;
  }
  async function adMailKontenLaden(){
    var wrap=document.getElementById('adMailKonten');
    if(!wrap)return;
    try{
      var r=await fetch('/api/mailbox/accounts',{credentials:'same-origin'});
      if(!r.ok)throw new Error('Serverfehler '+r.status);
      var konten=((await r.json())||{}).accounts||[];
      var ordnerJeKonto={};
      for(var i=0;i<konten.length;i++){
        try{
          var fr=await fetch('/api/mailbox/accounts/'+encodeURIComponent(konten[i].id)+'/folders',{credentials:'same-origin'});
          ordnerJeKonto[konten[i].id]=fr.ok?(((await fr.json())||{}).folders||[]):[];
        }catch(_e){ordnerJeKonto[konten[i].id]=[];}
      }
      window.__adMailOrdnerListe=ordnerJeKonto; /* fuers Neuzeichnen nach Konto-Umschalten */
      window.__adMailKontenListe=konten;
      adMailKontenZeichnen(konten,ordnerJeKonto);
    }catch(_e){
      wrap.innerHTML='<span class="ad-sub">Die Ordnerliste ist von hier nicht abrufbar (Online-Modus nötig). Ohne Auswahl reist das Postfach vollständig mit — außer Papierkorb und Spam.</span>';
    }
  }
  window.__adMailKontenLaden=adMailKontenLaden;
  window.__adMailKonto=function(accId,an){
    SICHT.mail.konten=SICHT.mail.konten||{};
    (SICHT.mail.konten[accId]=SICHT.mail.konten[accId]||{an:true,ordner:{}}).an=!!an;
    adMailKontenZeichnen(window.__adMailKontenListe||[],window.__adMailOrdnerListe||{});
  };
  window.__adMailOrdnerWahl=function(accId,pfad,an){
    SICHT.mail.konten=SICHT.mail.konten||{};
    var k=SICHT.mail.konten[accId]=SICHT.mail.konten[accId]||{an:true,ordner:{}};
    (k.ordner=k.ordner||{})[String(pfad)]=!!an;
  };
  window.__adMailOrdnerAlle=function(accId,an,knopf){
    SICHT.mail.konten=SICHT.mail.konten||{};
    var k=SICHT.mail.konten[accId]=SICHT.mail.konten[accId]||{an:true,ordner:{}};
    ((window.__adMailOrdnerListe||{})[accId]||[]).forEach(function(f){k.ordner[String(f.path)]=!!an;});
    /* Haekchen direkt im aufgeklappten Kaestchen nachziehen statt neu zu zeichnen -
       ein Neuzeichnen klappte die (bis zu 67 Eintraege lange) Liste wieder zu. */
    try{
      var kasten=knopf&&knopf.closest?knopf.closest('details'):null;
      if(kasten)kasten.querySelectorAll('input[data-pfad]').forEach(function(c){c.checked=!!an;});
    }catch(_e){}
  };
  window.__adSchutz=function(an){
    SICHT.schutz=SICHT.schutz||{};
    SICHT.schutz.an=!!an;
    var z=document.getElementById('adPwZeile');
    if(z)z.style.display=an?'flex':'none';
  };
  window.__adAlle=function(an){
    SICHT.gewaehlt={};
    (SICHT.faelle||[]).forEach(function(x,i){if(an)SICHT.gewaehlt[adFallId(x,i)]=true;});
    document.querySelectorAll('[data-ad-fall]').forEach(function(el){el.checked=!!an;});
    standAktualisieren();
  };

  function melden(text){
    var el=document.getElementById('adFortschritt');
    if(el)el.textContent=text;
    try{window.__workToast&&window.__workToast.update('ad-create',{title:'Außendienst-Datei',message:text||'Bitte warten …',progress:.35});}catch(_e){}
    /* Dem Browser Zeit zum Neuzeichnen geben - sonst friert die Oberflaeche
       waehrend des Klonens sichtbar ein (Datei ist ~70 MB). */
    return new Promise(function(r){setTimeout(r,16);});
  }
  /* Fehlermeldung des Nutzers 29.08.2026 (Screenshot): nach jedem Abbruch blieb die
     Fortschrittsanzeige unten rechts auf "Bitte warten ..." stehen - der Arbeits-Toast
     'ad-create' wurde nur im catch-Zweig geschlossen, nicht an den neun fruehen returns. */
  function meldeAbbruch(kurz){
    try{window.__workToast&&window.__workToast.error('ad-create',kurz||'Abgebrochen - es wurde keine Datei erzeugt.',{title:'Außendienst-Datei'});}catch(_e){}
  }
  function adDokuPayloadKind(p){
    var mt=String(p&&p.mimeType||'').toLowerCase(),fn=String(p&&p.filename||'').toLowerCase();
    if(/^image\//.test(mt)||/\.(jpe?g|png|webp|gif|heic)$/i.test(fn))return 'image';
    if(/^audio\//.test(mt)||/\.(mp3|m4a|wav|aac|ogg)$/i.test(fn))return 'audio';
    if(/^video\//.test(mt)||/\.(mp4|mov|webm)$/i.test(fn))return 'video';
    return 'document';
  }
  function adDokuTransportState(st,dokumentIds){
    var out=JSON.parse(JSON.stringify(st||{}));
    if(Array.isArray(dokumentIds)){
      var erlaubt=new Set(dokumentIds.map(String));
      if(out.reports&&typeof out.reports==='object')Object.keys(out.reports).forEach(function(id){if(!erlaubt.has(String(id)))delete out.reports[id];});
      if(Array.isArray(out.archives))out.archives=out.archives.filter(function(a){return erlaubt.has(String(a&&a.reportId||''));});
    }
    var docs=out&&out.caseData&&Array.isArray(out.caseData.documentationEntries)?out.caseData.documentationEntries:[];
    docs.forEach(function(e){
      e.photos=(Array.isArray(e.photos)?e.photos:[]).map(function(p){
        var q=JSON.parse(JSON.stringify(p||{})),kind=q.kind||adDokuPayloadKind(q);
        q.kind=kind;
        if(kind==='image'){
          if(q.previewDataUrl)q.dataUrl=q.previewDataUrl;
        }else if(kind==='audio'||kind==='video'){
          delete q.dataUrl; delete q.previewDataUrl;
          q.excludedFromAussendienst=true;
          q.aussendienstHinweis='Audio-/Videodatei wurde nicht in die Außendienst-Datei übertragen.';
        }
        return q;
      });
    });
    return out;
  }

  /* ---------- Erzeugung ---------- */
  window.__adErzeugen=async function(){
    /* Vorführung: die mitnehmbare Datei enthielte die vollständige Anwendung samt Vorlagen. */
    if(window.__demoModus){try{toast('In der Vorführung wird keine mitnehmbare Datei erzeugt.')}catch(_e){}return;}
    var btn=document.getElementById('adStart'); if(btn)btn.disabled=true;
    try{window.__workToast&&window.__workToast.start('ad-create',{title:'Außendienst-Datei',message:'Außendienst-Datei wird vorbereitet …',progress:.05});}catch(_e){}
    try{
      var gewaehlt=(SICHT.faelle||[]).filter(function(x,i){return !!SICHT.gewaehlt[adFallId(x,i)];});
      if(!gewaehlt.length){await melden('Kein Fall ausgewählt.');meldeAbbruch('Kein Fall ausgewählt.');return;}
      var dokumente=(SICHT.dokumentListe||[]).filter(function(d){return !!SICHT.dokumente[d.id];});
      var dokumentIds=dokumente.map(function(d){return d.id;});

      await melden('Falldaten werden gesammelt …');
      var snapId='AD-'+stempel()+'-'+Math.abs(Date.now()%100000);
      var kopf={
        snapshotId:snapId,
        erstellt:new Date().toISOString(),
        ersteller:(window.__currentUser&&(window.__currentUser.displayName||window.__currentUser.username))||'unbekannt',
        /* Nacharbeit 06.09.2026 (Befund 2): Identitaet des Erstellers fuer den Fallbezug der Briefkopf-Anpassung
           unterwegs (bkEigenBefund): Nutzer-ID und Vor-/Nachname - der Anzeigename oben ist frei
           ("Zepp, Christoph") und darf als Vergleichswert nie sperren. */
        erstellerUserId:(window.__currentUser&&window.__currentUser.id!=null)?String(window.__currentUser.id):null,
        erstellerVorname:(window.__currentUser&&window.__currentUser.firstName)||'',
        erstellerNachname:(window.__currentUser&&window.__currentUser.lastName)||'',
        modus:window.__appMode||'local',
        faelle:gewaehlt.map(function(x){return {caseId:x.caseId,label:x.label};}),
        dokumente:dokumente.map(function(d){return {id:d.id,title:d.title};}),
        schema:1
      };
      var alleVorlagenIds={},mitVorlagenIds={};
      try{
        /* customtpl:-Vordrucke eigener Formulare sind KEINE statischen DOM-Vorlagenbloecke -
           sie werden als eigene pdf-base64-Bloecke (cfpdf:) eingebettet, nicht ueber diese
           Nachlade-/Entfern-/Pruef-Maschinerie. Kopien mitgelieferter Vordrucke behalten ihren
           statischen elementId (tpl_...) und reisen hier ganz normal mit. */
        var istStatisch=function(elementId){return elementId&&elementId.indexOf('customtpl:')!==0;};
        /* Nutzerfund 29.08.2026: Die Kuratierung (care-application-*-defaults v221/v222) legt
           einzelne Originalvorlagen bewusst still - sie ENTFERNT deren pdf-base64-Block aus dem
           laufenden Dokument (die Dokumente arbeiten seither als eigene Druckfassung). Die
           Registry behaelt aber die elementId, und dieser Sammler verlangte den Block weiter:
           Auswahl "Betreuungsantrag" -> Selbstpruefung bricht mit "fehlt oder ist leer" ab.
           Was im Dokument nicht (mehr) existiert, kann keine Datei einbetten - solche
           Eintraege werden hier ehrlich uebergangen; alles Uebrige bleibt unveraendert streng. */
        var imDokument=function(elementId){try{return !!document.getElementById(elementId);}catch(_e){return false;}};
        Object.keys(OFFICIAL_TEMPLATE_REGISTRY||{}).forEach(function(id){
          var elementId=OFFICIAL_TEMPLATE_REGISTRY[id]&&OFFICIAL_TEMPLATE_REGISTRY[id].elementId;
          if(istStatisch(elementId)&&imDokument(elementId))alleVorlagenIds[elementId]=true;
        });
        dokumentIds.forEach(function(id){
          var elementId=OFFICIAL_TEMPLATE_REGISTRY[id]&&OFFICIAL_TEMPLATE_REGISTRY[id].elementId;
          if(istStatisch(elementId)&&imDokument(elementId))mitVorlagenIds[elementId]=true;
        });
      }catch(_e){}
      kopf.pdfVorlagen=Object.keys(mitVorlagenIds);

      /* Marker der Menü-Einbauer. Muss VOR der Serialisierung stehen: `kopf` wandert gleich
         in die Nutzlast, spätere Zuweisungen kämen nie in der Datei an. */
      var MENUE_MARKER=['data-admin-lock-banner','data-approvals-menu','data-case-admin-menu',
        'data-caseintake-menu',
        'data-caseouttake-menu','data-case-overview-menu','data-doku-menu','data-finance-menu','data-finance-status',
        'data-fristen-menu','data-handkasse-menu','data-health-menu','data-inbox-menu',
        'data-invoice-menu','data-kontakt-menu','data-lebensunterhalt-menu',
        'data-mail-settings-menu','data-mail-settings-status','data-mailx-menu',
        'data-map-settings-menu','data-mileage-menu','data-office-profile-menu',
        'data-online-forms-menu','data-ordnergenerator-menu','data-phase4-history',
        'data-phase5-addressbook','data-phase6-menu','data-quali-menu','data-schulden-menu',
        'data-user-menu','data-v96-excel-sync','data-vermoegen-menu'];
      var MENUE_MARKER_NICHT_PRUEFEN={
        'data-admin-lock-banner':1,
        'data-finance-status':1,
        'data-mail-settings-menu':1,
        'data-mail-settings-status':1,
        'data-online-forms-menu':1,
        'data-user-menu':1
      };
      function menueMarkerPruefen(m){return !MENUE_MARKER_NICHT_PRUEFEN[m];}

      /* Auflösung eines Eigenschafts-Handlers in einen globalen Aufruf. Gelingt sie, wird der
         Handler beim Klonen als Inline-Attribut festgeschrieben und überlebt; sonst muss das
         Element entfernt und vom Einbau nachgebaut werden. Die Entscheidung hängt allein am
         ORIGINAL - deshalb steht sie hier, vor der Serialisierung, und nicht erst beim Klon. */
      var nameVon=new Map();
      try{
        Object.getOwnPropertyNames(window).forEach(function(k){
          var v; try{ v=window[k]; }catch(_e){ return; }
          if(typeof v==='function'&&!nameVon.has(v))nameVon.set(v,k);
        });
      }catch(_e){}
      function alsAufruf(fn){
        if(typeof fn!=='function')return '';
        var n=nameVon.get(fn);
        if(n)return 'window['+JSON.stringify(n)+']()';
        var src=''; try{ src=String(fn); }catch(_e){ return ''; }
        var t=/window\.([A-Za-z_$][\w$]*)\s*\(\s*\)/.exec(src);          /* ()=>window.foo() */
        if(t)return 'window['+JSON.stringify(t[1])+']()';
        t=/^\s*\(\s*\)\s*=>\s*([A-Za-z_$][\w$]*)\s*\(\s*\)\s*$/.exec(src);  /* ()=>foo()  */
        if(t&&typeof window[t[1]]==='function')return 'window['+JSON.stringify(t[1])+']()';
        return '';
      }
      function musstNachgebaut(el){
        return !!el && !el.hasAttribute('onclick') && !alsAufruf(el.onclick);
      }
      /* Erwartet wird nur, was sich NICHT retten lässt - gerettete hängen an keinem Einbau mehr.
         Und nur, was hier auch wirklich eingebaut ist, sonst meldet die Datei unterwegs
         Einträge als fehlend, die es in diesem Büro gar nicht gibt. */
      kopf.menueMarker=MENUE_MARKER.filter(function(m){
        return menueMarkerPruefen(m)&&[].slice.call(document.querySelectorAll('['+m+']')).some(musstNachgebaut);
      });

      await melden('Bürodaten werden vom Server geholt …');
      var bericht=[];
      var buero=await bueroLesen(bericht,SICHT.mail);
      try{
        kopf.buero=(buero&&buero.bueroLocal&&buero.bueroLocal.officeProfile
          &&(buero.bueroLocal.officeProfile.companyName||buero.bueroLocal.officeProfile.name))||'';
      }catch(_e){}
      var nutzlast={kopf:kopf,faelle:gewaehlt.map(function(x){
        return {caseId:x.caseId,label:x.label,archived:!!x.archived,state:x.state?adDokuTransportState(x.state,dokumentIds):null};
      }),buero:buero};

      /* Inhaltsverzeichnis anzeigen. Der Praxistest hat gezeigt, warum: Eine Datei ohne Kalender
         und ohne Aufgaben sah beim Erzeugen genauso aus wie eine vollständige — der Mangel fiel
         erst beim Klienten auf. Leere Bereiche und Fehler stehen jetzt VOR dem Download da. */
      var leer=bericht.filter(function(b){return b.fehler||!b.anzahl;});
      if(leer.length){
        var text=bericht.map(function(b){
          return (b.fehler?'✗ ':(b.anzahl?'✓ ':'– '))+b.name+': '+(b.fehler?b.fehler:b.anzahl);
        }).join('\n');
        if(!confirm('Diese Bereiche sind LEER oder konnten nicht geladen werden:\n\n'
                   +leer.map(function(b){return '• '+b.name+(b.fehler?' ('+b.fehler+')':'');}).join('\n')
                   +'\n\n─────────────\nVollständige Übersicht:\n'+text
                   +'\n\nTrotzdem herunterladen?')){
          await melden('Abgebrochen.');
          meldeAbbruch();
          if(btn)btn.disabled=false;
          return;
        }
      }
      window.__adLetzterBericht=bericht;

      await melden('Daten werden komprimiert …');
      var roh=JSON.stringify(nutzlast);
      var pak=await packen(roh);
      var blockObj={v:1,enc:pak.enc,kopf:kopf,data:pak.data};
      var zugaengeAn=Object.keys(SICHT.zugaenge||{}).some(function(k){return !!SICHT.zugaenge[k];});
      if(SICHT.schutz&&SICHT.schutz.an){
        var pw1=(document.getElementById('adPw1')||{}).value||'';
        var pw2=(document.getElementById('adPw2')||{}).value||'';
        if(!pw1){await melden('');meldeAbbruch('Es fehlt ein Passwort.');alert('Bitte ein Passwort für die Außendienst-Datei eingeben.');if(btn)btn.disabled=false;return;}
        if(pw1!==pw2){await melden('');meldeAbbruch('Die Passwörter stimmen nicht überein.');alert('Die beiden Passwörter stimmen nicht überein.');if(btn)btn.disabled=false;return;}
        if(!window.__adKrypto||!window.__adKrypto.verfuegbar())throw new Error('Dieser Browser kann die Außendienst-Datei nicht verschlüsseln.');
        await melden('Daten werden verschlüsselt …');
        blockObj=await window.__adKrypto.verschluesseln(blockObj,pw1);
      }else if(zugaengeAn){
        if(!confirm('Diese Außendienst-Datei enthält ausgewählte Zugangsdaten unverschlüsselt.\n\n'
          +'Das ist erlaubt, aber nur sinnvoll auf einem verschlüsselten und gesperrten Gerät.\n\n'
          +'Unverschlüsselt fortfahren?')){
          await melden('Abgebrochen.');
          meldeAbbruch();
          if(btn)btn.disabled=false;
          return;
        }
      }
      var block=JSON.stringify(blockObj);

      await melden('Programmdatei wird kopiert (das dauert einen Moment) …');
      var klon=document.documentElement.cloneNode(true);
    /* `eo-vereint` verbirgt online die Einzel-Eintraege der Einstellungen-Gruppe zugunsten
       von „Alle Einstellungen". cloneNode uebertraegt das class-Attribut des <html>; anders
       als `app-mode-online` wird die Klasse nie zurueckgesetzt und wuerde im Aussendienst-
       Exemplar dauerhaft die ganze Gruppe ausblenden - inklusive der Eintraege, die der
       Aussendienst ausdruecklich behalten will (Buerostammdaten, Systemdiagnose). */
    klon.classList.remove('eo-vereint');

      /* Nur die amtlichen PDF-Vorlagen der ausgewählten Editordokumente mitnehmen. Öffentliche
         Blankovorlagen enthalten zwar keine Falldaten, machen die Datei aber groß und würden
         ein abgewähltes Dokument technisch weiterhin verfügbar halten. */
      Object.keys(alleVorlagenIds).forEach(function(id){
        if(mitVorlagenIds[id])return;
        var node=klon.querySelector('#'+(window.CSS&&CSS.escape?CSS.escape(id):id));
        if(node)node.remove();
      });

      /* Schlanke Online-Auslieferung (PDF-Umbauplan Phase 2): laeuft diese Sitzung mit vom
         Server geleerten Vorlagen-Bloecken (data-server-template), werden nur die Vorlagen der
         ausgewaehlten Dokumente geholt und in den KLON geschrieben. Offline ist kein Nachladen
         moeglich; scheitert ein Abruf, wird statt einer unvollstaendigen Datei abgebrochen. */
      /* Pflichtbloecke (Fund 30.08.2026 beim Fehlertest): die DejaVu-Schriften (Phase 5.2)
         haengen an KEINEM Dokument - sie gehoeren zu jedem PDF-Export. Vor der schlanken
         Auslieferung reisten sie automatisch mit (Datei auf Platte = befuellt); seither klonte
         der Export ihre GELEERTEN Bloecke, und unterwegs fiel jeder PDF-Bau still auf
         Helvetica zurueck (Umlaute/Sonderzeichen kaputt, unifiedDocumentFonts faengt das
         lautlos). Sie werden jetzt wie gewaehlte Vorlagen nachgeladen und mitgeprueft.
         Nacharbeit 06.09.2026 P1 (Fund 14): auch die Kursivschnitte Oblique/Bold-Oblique
         (+1,6 MB Base64) - sonst faellt Kursiv im Briefkopf unterwegs auf Helvetica-Oblique
         zurueck. Aeltere Aussendienst-Dateien ohne diese Bloecke bleiben nutzbar: die
         Pflichtliste wirkt nur beim Erzeugen (pruefeInhalt), unifiedDocumentFonts faengt
         den fehlenden Kursivschnitt unterwegs als Rueckfall ab. */
      var AD_PFLICHT_VORLAGEN=['tpl_font_dejavu_regular','tpl_font_dejavu_bold','tpl_font_dejavu_oblique','tpl_font_dejavu_bold_oblique'];
      var adPflicht={};AD_PFLICHT_VORLAGEN.forEach(function(id){adPflicht[id]=true;});
      var leereVorlagen=Array.prototype.slice.call(klon.querySelectorAll('script[data-server-template]')).filter(function(x){return (!!mitVorlagenIds[x.id]||adPflicht[x.id])&&!x.textContent.trim();});
      for(var vi=0;vi<leereVorlagen.length;vi++){
        var vLog='Formularvorlagen werden geholt ('+(vi+1)+'/'+leereVorlagen.length+') …';
        if(vi===0||vi%10===9)await melden(vLog);
        var vAntwort=null;
        try{vAntwort=await fetch('/api/pdf-vorlagen/'+encodeURIComponent(leereVorlagen[vi].id)+'?format=base64',{credentials:'same-origin'});}catch(_e){}
        if(!vAntwort||!vAntwort.ok){
          await melden('');
          meldeAbbruch('Eine Formularvorlage war nicht ladbar.');
          alert('Die Datei wurde NICHT erzeugt.\n\nDie Formularvorlage "'+leereVorlagen[vi].id+'" konnte nicht vom Server geladen werden'+(vAntwort?' ('+vAntwort.status+')':'')+'.\nBitte Verbindung prüfen und erneut versuchen.');
          if(btn)btn.disabled=false;
          return;
        }
        leereVorlagen[vi].textContent=await vAntwort.text();
      }

      var cfPdfEingebettet=[];
      var cfDefErwartet=false;
      /* ---- Eigene Formulare (Bauabschnitt 7) ----
         Die AUSGEWAEHLTEN Eigenformulare (custom_) reisen mit: ihre Definition kommt in
         #embeddedCustomForms, ihre PDF-Vordrucke als je ein pdf-base64-Block (cfpdf:<id>).
         Der Registrierungs-Leser (embeddedCustomForms) haengt sie beim Oeffnen VOR dem
         kopf.dokumente-Filter ins Laufzeitmodell; embeddedPdfBytes liest die Bytes offline aus
         dem cfpdf-Block. Kopien mit quelleElementId auf eine statische Amtsvorlage (tpl_...)
         reisen ueber den normalen Vorlagen-Weg oben; Kopien, die auf den Upload eines anderen
         Eigenformulars zeigen (customtpl:custom_...), loesen wir hier auf die Quell-Bytes auf. */
      try{
        var customIds=dokumentIds.filter(function(id){return String(id).indexOf('custom_')===0;});
        if(customIds.length){
          cfDefErwartet=true;
          await melden('Eigene Formulare werden eingebettet …');
          var cfStand=null;
          try{var rDef=await fetch('/api/office-json/custom_forms',{credentials:'same-origin'});
              if(rDef&&rDef.ok){var jDef=await rDef.json(); if(jDef&&jDef.data)cfStand=jDef.data;}}catch(_e){}
          if(!cfStand&&window.__customFormsStand)cfStand=window.__customFormsStand();
          cfStand=cfStand||{version:1,forms:[],hiddenBuiltins:[]};
          var cfErlaubt={}; customIds.forEach(function(id){cfErlaubt[id]=true;});
          var cfAlleErlaubt={}; dokumentIds.forEach(function(id){cfAlleErlaubt[id]=true;});
          var cfForms=(cfStand.forms||[]).filter(function(f){return f&&cfErlaubt[f.id];});
          /* Fail-closed: ist ein gewaehltes Eigenformular nicht (mehr) im Stand (Def-Fetch
             gescheitert oder in einem anderen Fenster geloescht), NICHT still eine Datei ohne
             dieses Formular erzeugen, sondern abbrechen. */
          var cfGefunden={}; cfForms.forEach(function(f){cfGefunden[f.id]=true;});
          var cfFehlend=customIds.filter(function(id){return !cfGefunden[id];});
          if(cfFehlend.length){
            await melden('');
            meldeAbbruch('Ein eigenes Formular fehlt.');
            alert('Die Datei wurde NICHT erzeugt.\n\nEin ausgewähltes eigenes Formular ist nicht mehr vorhanden ('
                 +cfFehlend.join(', ')+').\nBitte die Auswahl aktualisieren und erneut versuchen.');
            if(btn)btn.disabled=false;
            return;
          }
          /* Ein AUSGEWAEHLTES Builtin darf nie ueber hiddenBuiltins ausgeblendet reisen. */
          var cfHidden=(Array.isArray(cfStand.hiddenBuiltins)?cfStand.hiddenBuiltins:[]).filter(function(hb){return !cfAlleErlaubt[hb];});
          var cfDef={version:cfStand.version||1,forms:cfForms,hiddenBuiltins:cfHidden};
          /* Definitionsknoten dynamisch anlegen (nicht im Quelltext - haelt die Blockzahl stabil)
             und direkt HINTER #embeddedFieldData einhaengen, also VOR dem Parse-Zeit-Leser in
             mode-intro-script-v1; sonst faende getElementById('embeddedCustomForms') beim Oeffnen
             nichts. id VOR type setzen (id-first-Konvention wie die statischen Vorlagenbloecke). */
          var cfDefNode=klon.querySelector('#embeddedCustomForms');
          if(!cfDefNode){
            cfDefNode=document.createElement('script');
            cfDefNode.id='embeddedCustomForms'; cfDefNode.type='application/json';
            var cfAnker=klon.querySelector('#embeddedFieldData');
            if(cfAnker&&cfAnker.parentNode)cfAnker.parentNode.insertBefore(cfDefNode,cfAnker.nextSibling);
            else (klon.querySelector('body')||klon).appendChild(cfDefNode);
          }
          /* JSON in einen script-Block: </ wird zu <\/ entschaerft (JSON.parse liest es zurueck),
             Freitexte sind ohnehin per __cfText von <> bereinigt. */
          cfDefNode.textContent=JSON.stringify(cfDef).replace(/<\//g,'<\\/');
          /* Benoetigte Vordruck-Bytes je AUSGEWAEHLTEM Formular AUFLOESEN: eigener Upload -> f.id;
             Kopie eines Eigen-Uploads (customtpl:custom_X) -> die Quell-id X (auch wenn X selbst
             nicht mitgewaehlt ist); tpl_-Amtsvorlagen ueberspringen (reisen statisch). */
          var cfByteIds={};
          cfForms.forEach(function(f){
            if(!f||!f.pdf)return;
            var q=f.pdf.quelleElementId;
            if(!q){cfByteIds[f.id]=true;return;}
            if(String(q).indexOf('customtpl:')===0)cfByteIds[String(q).slice('customtpl:'.length)]=true;
          });
          var cfByteListe=Object.keys(cfByteIds);
          var cfZiel=klon.querySelector('body')||klon;
          for(var cfi=0;cfi<cfByteListe.length;cfi++){
            var cfId=cfByteListe[cfi];
            if(cfi===0||cfi%5===4)await melden('Vordrucke der eigenen Formulare werden geholt ('+(cfi+1)+'/'+cfByteListe.length+') …');
            var cfAntwort=null;
            try{cfAntwort=await fetch('/api/formular-vorlagen/'+encodeURIComponent(cfId),{credentials:'same-origin'});}catch(_e){}
            var cfBytes=null;
            if(cfAntwort&&cfAntwort.ok){try{cfBytes=new Uint8Array(await cfAntwort.arrayBuffer());}catch(_e){cfBytes=null;}}
            if(!cfBytes||!cfBytes.length){
              await melden('');
              meldeAbbruch('Ein eigener Vordruck war nicht ladbar.');
              alert('Die Datei wurde NICHT erzeugt.\n\nDer PDF-Vordruck des eigenen Formulars "'+cfId+'" konnte nicht geladen werden'+(cfAntwort?' ('+cfAntwort.status+')':'')+'.\nBitte Verbindung prüfen und erneut versuchen.');
              if(btn)btn.disabled=false;
              return;
            }
            var cfPdfNode=document.createElement('script');
            cfPdfNode.id='cfpdf:'+cfId; cfPdfNode.type='application/pdf-base64';
            cfPdfNode.textContent=b64(cfBytes);
            cfZiel.appendChild(cfPdfNode);
            cfPdfEingebettet.push(cfId);
          }
        }
      }catch(cfFehler){
        /* Unerwartete Fehler der Eigenformular-Einbettung NICHT verschlucken - sonst entstuende
           eine Datei ohne die gewaehlten Eigenformulare, ohne Alarm. Sauber abbrechen. */
        await melden('');
        meldeAbbruch('Die eigenen Formulare ließen sich nicht einbetten.');
        alert('Die Datei wurde NICHT erzeugt.\n\nDie eigenen Formulare konnten nicht eingebettet werden'
             +((cfFehler&&cfFehler.message)?': '+cfFehler.message:'')+'.\nBitte erneut versuchen.');
        if(btn)btn.disabled=false;
        return;
      }

      /* ---- Menü-Schaltflächen zurücksetzen ----
         `cloneNode`+`outerHTML` überträgt nur ATTRIBUTE. Handler, die als Eigenschaft gesetzt
         wurden (`b.onclick=…`) oder per `addEventListener` hängen, überleben NICHT. Die
         Schaltfläche kommt also da an, tut aber nichts.
         Schlimmer: Jede Einbau-Funktion prüft „schon vorhanden?" an ihrem `data-*`-Marker —
         der überlebt. Sie steigt deshalb aus und baut den Handler nie nach. Ergebnis war,
         dass Falldokumentation, Export-/Versandhistorie & Co. unterwegs tot waren.
         Lösung: die markierten Elemente aus dem Klon ENTFERNEN. Beim Öffnen der
         Außendienst-Datei findet der Einbau seinen Marker nicht und baut alles frisch auf —
         mit Beschriftung, Zähler, Position und funktionierendem Handler.
         Die Liste stammt maschinell aus dem Quelltext: gesucht wurde das Wächter-Muster der
         Einbau-Funktionen (Abbruch, sobald das eigene data-Attribut schon im Baum steht).
         `scratchpad/menue_test.js` leitet dieselbe Liste erneut ab und schlägt Alarm, wenn
         ein neuer Marker dazukommt — sonst wäre der Eintrag unterwegs wieder still tot.
         (Der Mustertext steht hier bewusst NICHT wörtlich: er würde sich sonst selbst als
         Fundstelle zählen.) */
      /* Zuerst RETTEN, erst dann entfernen.
         Der erste Anlauf entfernte ALLE markierten Elemente und setzte darauf, dass jeder
         Einbau erneut anläuft. Im Praxistest meldete die Datei „13 Menüeinträge fehlt" - die
         Wette geht für einen guten Teil nicht auf (manche Einbauten laufen nur nach
         `enterWorkspace` oder beim Öffnen ihres Moduls).
         Jetzt wird der Handler nach Möglichkeit als Inline-Attribut festgeschrieben; das
         überlebt die Serialisierung und hängt von keinem Einbau mehr ab. Entfernt wird nur,
         was sich nicht auflösen lässt (etwa `addEventListener`).
         Erst alle Entscheidungen sammeln, dann anwenden: Ein Entfernen mitten in der Schleife
         würde Original und Klon in der Reihenfolge auseinanderlaufen lassen. */
      var zuEntfernen=[], gerettet=0;
      MENUE_MARKER.forEach(function(m){
        var orig=document.querySelectorAll('['+m+']');
        var kop=klon.querySelectorAll('['+m+']');
        for(var i=0;i<kop.length;i++){
          var o=orig[i], k=kop[i];
          if(!k)continue;
          if(o&&o.hasAttribute('onclick'))continue;          /* überlebt ohnehin */
          var ruf=o?alsAufruf(o.onclick):'';
          if(ruf){ k.setAttribute('onclick',ruf); gerettet++; }
          else { zuEntfernen.push(k); }
        }
      });
      zuEntfernen.forEach(function(el){ el.remove(); });
      window.__adMenueBilanz={gerettet:gerettet,entfernt:zuEntfernen.length};

      /* Laufende Oberflaeche aus dem Klon raeumen (Muster downloadAllCredentialsHTML). */
      klon.querySelectorAll('#modal,.toast').forEach(function(el){el.classList.add('hidden');});
      var cm=klon.querySelector('#modal');
      if(cm){var mt=cm.querySelector('#modalTitle');if(mt)mt.textContent='';
             var mb=cm.querySelector('#modalBody');if(mb)mb.innerHTML='';}
      klon.querySelectorAll('input[type=password]').forEach(function(el){el.value='';el.removeAttribute('value');});
      var reportContainer=klon.querySelector('#reportContainer');
      if(reportContainer)reportContainer.innerHTML='';

      await melden('Zugangsdaten werden nach deiner Auswahl gesetzt …');
      /* Der Klon traegt die Bloecke MIT Inhalt - Weglassen ist eine aktive Handlung.
         Nicht gewaehlte Bereiche werden daher ausdruecklich geleert. */
      var sollBefuellt={};
      ZUGAENGE.forEach(function(z){
        var an=!!SICHT.zugaenge[z.id];
        var node=klon.querySelector('#'+z.node);
        if(!node)return;
        if(!an)node.textContent='{}';
        sollBefuellt[z.node]=an;
      });

      var datenNode=klon.querySelector('#embeddedFieldData');
      if(!datenNode)throw new Error('Der Datenblock #embeddedFieldData fehlt in der Datei.');
      datenNode.textContent=block;

      await melden('Datei wird zusammengesetzt …');
      var inhalt='<!doctype html>\n'+klon.outerHTML;

      /* --- Selbstpruefung: enthaelt die Datei genau das, was gewaehlt wurde? --- */
      await melden('Datei wird geprüft …');
      var pruefung=pruefeInhalt(inhalt,sollBefuellt,snapId,Object.keys(mitVorlagenIds).concat(AD_PFLICHT_VORLAGEN),Object.keys(alleVorlagenIds).filter(function(id){return !mitVorlagenIds[id];}),cfPdfEingebettet,cfDefErwartet);
      if(!pruefung.ok){
        await melden('');
        meldeAbbruch('Die Selbstprüfung fand eine Abweichung.');
        alert('Die Datei wurde NICHT heruntergeladen.\n\nDie Prüfung hat eine Abweichung gefunden:\n\n'
             +pruefung.fehler.join('\n')+'\n\nBitte melde diesen Stand – so wie es aussieht, würde die '
             +'Datei etwas anderes enthalten als angezeigt.');
        if(btn)btn.disabled=false;
        return;
      }

      var mb2=Math.round(inhalt.length/1048576);
      await melden('Fertig – '+mb2+' MB. Der Download startet.');
	      var baseName='';
	      try{if(typeof window.__fnTplName==='function')baseName=window.__fnTplName('aussendienstHtml',{});}catch(_e){}
	      var name=(baseName||((stempel().replace('-',' '))+' Aussendienst'))+'.html';
	      if(typeof downloadText==='function')downloadText(name,inhalt,'text/html');
      else{
        var a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([inhalt],{type:'text/html'}));
        a.download=name;document.body.appendChild(a);a.click();
        setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);
      }
      if(typeof toast==='function')toast('Außendienst-Datei erzeugt ('+mb2+' MB, Kennung '+snapId+').');
      try{window.__workToast&&window.__workToast.success('ad-create','Außendienst-Datei erzeugt ('+mb2+' MB).',{title:'Außendienst-Datei'});}catch(_e){}
    }catch(e){
      await melden('');
      try{window.__workToast&&window.__workToast.error('ad-create','Außendienst-Datei konnte nicht erzeugt werden: '+(e&&e.message||e),{title:'Außendienst-Datei'});}catch(_e){}
      alert('Die Außendienst-Datei konnte nicht erzeugt werden.\n\n'+(e&&e.message||e));
    }finally{
      if(btn)btn.disabled=false;
      standAktualisieren();
    }
  };

  /* Prueft den ERZEUGTEN Text, nicht die Absicht. Sichtpruefung reicht hier nicht:
     der Klon traegt die Zugangsdaten automatisch mit, ein vergessenes Leeren faellt
     sonst niemandem auf. */
  function pruefeInhalt(inhalt,sollBefuellt,snapId,mitVorlagen,ohneVorlagen,customPdf,defErwartet){
    var fehler=[];
    Object.keys(sollBefuellt).forEach(function(nodeId){
      var m=new RegExp('<script id="'+nodeId+'" type="application/json">([\\s\\S]*?)<\\/script>').exec(inhalt);
      if(!m){fehler.push('Block '+nodeId+' fehlt in der erzeugten Datei.');return;}
      var inhaltLeer=(m[1].trim()===''||m[1].trim()==='{}');
      if(sollBefuellt[nodeId]&&inhaltLeer)fehler.push(nodeId+': sollte Zugangsdaten enthalten, ist aber leer.');
      if(!sollBefuellt[nodeId]&&!inhaltLeer)fehler.push(nodeId+': sollte LEER sein, enthält aber Daten.');
    });
    if(inhalt.indexOf(snapId)<0)fehler.push('Die Snapshot-Kennung steht nicht in der Datei.');
    /* Nutzerfund 29.08.2026, zwei Dinge auf einmal:
       1. Fuenf Altbestands-Bloecke tragen type="application/pdf;base64" (Strichpunkt; u. a.
          tpl_kg1/kg11e/kgan) - diese Pruefung bestand auf dem Bindestrich und lehnte korrekt
          befuellte Kindergeld-Vorlagen als "fehlt oder ist leer" ab. Jetzt zaehlen beide
          Schreibweisen, wie in der schlanken Auslieferung und allen Lesern.
       2. Die bisherigen RegExp-Suchen liefen ueber die GANZE ~70-MB-Datei. Chromes
          Regex-Maschine sprengt dabei ihren Rueckverfolgungs-Stapel ("Maximum call stack
          size exceeded" - am Pruefstand gemessen, erst beim ECHTEN Treffer, also genau dann,
          wenn alles stimmt); Safari kam durch. Deshalb scanfrei: indexOf schneidet den Block
          heraus, geprueft wird nur noch die kurze Scheibe. */
    function vorlagenInhalt(inhalt,elementId){
      var such='id="'+elementId+'"', von=0;
      for(var runde=0;runde<20;runde++){
        var p=inhalt.indexOf(such,von);
        if(p<0)return null;
        von=p+such.length;
        var tagA=inhalt.lastIndexOf('<script',p);
        var tagE=inhalt.indexOf('>',p);
        if(tagA<0||tagE<0||tagE-tagA>500)continue; /* Fundstelle war kein Vorlagen-Tag (z. B. Code) */
        var tag=inhalt.slice(tagA,tagE+1);
        if(!/type="application\/pdf[;-]base64"/.test(tag))continue;
        var ende=inhalt.indexOf('</'+'script>',tagE);
        if(ende<0)return null;
        return inhalt.slice(tagE+1,ende);
      }
      return null;
    }
    function istBase64(text){return !!text&&text.length>=100&&/^[A-Za-z0-9+\/=]+$/.test(text);}
    (mitVorlagen||[]).forEach(function(id){
      if(!istBase64(vorlagenInhalt(inhalt,id)))fehler.push('Ausgewählte Formularvorlage '+id+' fehlt oder ist leer.');
    });
    (ohneVorlagen||[]).forEach(function(id){
      if(istBase64(vorlagenInhalt(inhalt,id)))fehler.push('Abgewählte Formularvorlage '+id+' ist dennoch enthalten.');
    });
    /* Eigene Vordrucke (Bauabschnitt 7): je aufgeloester Byte-Quelle ein cfpdf-Block.
       Die cfpdf:-id ist eindeutig; der Block wird wie oben herausgeschnitten, nur ohne die
       type-Anforderung (cfpdf-Bloecke tragen ihre eigene Kennzeichnung). */
    function cfInhalt(inhalt,id){
      var p=inhalt.indexOf('id="cfpdf:'+id+'"');
      if(p<0)return null;
      var tagE=inhalt.indexOf('>',p);
      var ende=tagE<0?-1:inhalt.indexOf('</'+'script>',tagE);
      return ende<0?null:inhalt.slice(tagE+1,ende);
    }
    (customPdf||[]).forEach(function(id){
      if(!istBase64(cfInhalt(inhalt,id)))fehler.push('Eigener Vordruck '+id+' fehlt oder ist leer in der Datei.');
    });
    /* Wurden Eigenformulare gewaehlt, MUSS die Definition eingebettet und nicht leer sein. */
    if(defErwartet){
      var md=/<script[^>]*id="embeddedCustomForms"[^>]*>([\s\S]*?)<\/script>/.exec(inhalt);
      if(!md||md[1].trim()===''||md[1].trim()==='{}')fehler.push('Die Definition der eigenen Formulare fehlt in der Datei.');
    }
    return {ok:!fehler.length,fehler:fehler};
  }

  /* ---------- Einbau ins Nutzer-Menü ---------- */
  var ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13">'
          +'<path d="M5 17h14M5 17a2 2 0 0 1-2-2v-4l2-5h11l3 5v4a2 2 0 0 1-2 2"></path>'
          +'<circle cx="8" cy="17" r="2"></circle><circle cx="16" cy="17" r="2"></circle></svg>';

  function einbauen(){
    document.querySelectorAll('[data-user-menu]').forEach(function(menu){
      /* Icon-Button in die Kopfzeile - VOR das Abmelden, damit die Dienstfahrt nicht direkt
         neben dem Modus-Punkt sitzt und das Abmelden am Rand bleibt (Nutzerwunsch). */
      var sum=menu.querySelector('summary');
      if(sum&&!sum.querySelector('[data-user-menu-aussendienst]')){
        var b=document.createElement('button');
        b.type='button'; b.className='summary-icon-btn';
        b.setAttribute('data-user-menu-aussendienst','');
        b.title='Außendienst – Datei für unterwegs';
        b.innerHTML=ICON;
        b.addEventListener('click',function(ev){ev.preventDefault();ev.stopPropagation();window.__adOpen();});
        var theme=sum.querySelector('[data-user-menu-theme]');
        var abmelden=sum.querySelector('[data-user-menu-logout-quick]');
        var punkt=sum.querySelector('[data-user-menu-mode]');
        if(theme)sum.insertBefore(b,theme);
        else if(abmelden)sum.insertBefore(b,abmelden);
        else if(punkt)sum.insertBefore(b,punkt);
        else sum.appendChild(b);
      }
      /* Menüeintrag im aufgeklappten Bereich. */
      var body=menu.querySelector('.ai-direct-body');
      if(body&&!body.querySelector('[data-ad-menu]')){
        var e=document.createElement('button');
        e.type='button'; e.setAttribute('data-ad-menu','');
        e.textContent='Außendienst';
        e.addEventListener('click',function(){window.__adOpen();});
        /* Reihenfolge nach Nutzervorgabe 30.08.2026: hinter "Erweiterungs-Zugaenge",
           vor dem Modus-Wechsler. Der ist optional (nur mit Wechselrecht sichtbar), daher
           Abmelden als zweiter Anker - sonst rutschte der Eintrag ans Menue-Ende. */
        var anker=body.querySelector('[data-user-menu-mode-switch]')
          ||body.querySelector('[data-user-menu-logout]');
        if(anker)body.insertBefore(e,anker); else body.appendChild(e);
      }
    });
  }

  window.addEventListener('appLoginReady',function(){setTimeout(einbauen,60);});
  setTimeout(einbauen,900);
  /* Das Nutzer-Menü wird bei Moduswechseln neu gebaut - der Beobachter haelt den
     Eintrag stabil, ohne dass showBadge angefasst werden muss. */
  try{
    new MutationObserver(function(){einbauen();})
      .observe(document.body,{childList:true,subtree:true});
  }catch(_e){}
})();
