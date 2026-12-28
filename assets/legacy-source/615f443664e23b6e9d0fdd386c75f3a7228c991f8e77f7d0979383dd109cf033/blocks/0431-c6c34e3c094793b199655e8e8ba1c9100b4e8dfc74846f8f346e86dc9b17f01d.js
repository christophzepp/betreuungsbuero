
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 4 — Rückgabe einlesen und vergleichen
   ----------------------------------------------------------------------------
   Läuft nur in der BÜRO-Datei. Liest die Rückgabedatei, stellt jede Änderung dem
   aktuellen Bürostand gegenüber und zeigt eine Empfehlung. Etappe 5 hängt den
   Schreibpfad an dieselbe Tabelle: Man sieht also erst, was passieren würde, und
   schreibt danach gezielt die ausgewählten Zeilen.

   DIE BEWERTUNG IST DER KORREKTHEITSKERN.
   Drei Werte je Feld: Basis (Stand beim Snapshot, steckt als `from` in der
   Änderung), Büro (jetzt, frisch gelesen), Unterwegs (`to`).

     Büro == Basis          -> nur unterwegs geändert      -> ÜBERNEHMEN, vorausgewählt
     Unterwegs == Büro      -> beide beim selben Ergebnis  -> nichts zu tun
     alle drei verschieden  -> echter Konflikt             -> NICHTS vorausgewählt, rot

   Das feldweise Zusammenführen ergibt sich daraus von selbst: Ändert die Kollegin
   die Anschrift und du die Telefonnummer, sind das ZWEI Zeilen, für jede gilt
   „Büro == Basis" — beide werden vorausgewählt und zusammen angewendet. Ein
   Konflikt entsteht nur, wenn wirklich DASSELBE Feld doppelt angefasst wurde.
   ========================================================================== */
(function(){
  'use strict';
  if(window.__adSnapshotId)return;              /* in der Außendienst-Datei nicht laden */

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function kanon(v){try{return window.__ad.kanon(v,true);}catch(_e){return JSON.stringify(v);}}
  function kurz(v){
    if(v===undefined)return '—';
    if(v===null||v==='')return 'leer';
    var s=typeof v==='object'?JSON.stringify(v):String(v);
    return s.length>70?s.slice(0,70)+'…':s;
  }

  /* ---------- Bewertung (rein, ohne DOM — deshalb prüfbar) ---------- */
  function bewerte(basis,buero,unterwegs,kind){
    var gleichBB=kanon(basis)===kanon(buero);
    var gleichUB=kanon(unterwegs)===kanon(buero);
    if(gleichUB)      return {status:'gleich',   text:'Steht im Büro schon so',        wahl:false};
    if(gleichBB)      return {status:kind==='del'?'loeschen':'uebernehmen',
                              text:kind==='del'?'Löschen übernehmen':'Übernehmen',    wahl:true};
    return              {status:'konflikt', text:'Konflikt – im Büro wurde dasselbe Feld geändert', wahl:false};
  }
  window.__adBewerte=bewerte;

  /* ---------- Rückgabedatei lesen ---------- */
  async function entpacken(huelle){
    if(huelle&&huelle.enc==='aes-gcm-256'){
      if(!window.__adKrypto||typeof window.__adKrypto.oeffnen!=='function')
        throw new Error('Diese Rückgabedatei ist verschlüsselt, aber die Krypto-Schicht fehlt.');
      huelle=await window.__adKrypto.oeffnen(huelle,{titel:'Außendienst-Rückgabe öffnen',
        okText:'Rückgabe öffnen',abbruchText:'Ohne Passwort bleibt die Rückgabedatei gesperrt.'});
    }
    if(huelle.enc==='deflate-raw'){
      var bin=atob(huelle.data),arr=new Uint8Array(bin.length),i;
      for(i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
      var ds=new DecompressionStream('deflate-raw');
      var buf=await new Response(new Blob([arr]).stream().pipeThrough(ds)).arrayBuffer();
      return JSON.parse(new TextDecoder().decode(buf));
    }
    return JSON.parse(huelle.data);
  }

  async function dateiLesen(datei){
    var text=await datei.text();
    var huelle;
    /* Nur noch die Aenderungsdatei (.json) - der HTML-Rueckweg ist entfernt. */
      if(/\.html?$/i.test(datei.name)||/^\s*<!doctype/i.test(text))
        throw new Error('Das ist eine vollständige Programmdatei, keine Änderungsdatei. '
          +'Erzeuge unterwegs über „Zwischenstand sichern" die .json-Datei und lies diese ein.');
      huelle=JSON.parse(text);
    if(huelle.typ!=='aussendienst-rueckgabe')throw new Error('Das ist keine Außendienst-Rückgabedatei.');
    var inhalt=await entpacken(huelle);
    return {kopf:huelle.kopf||{},aenderungen:(inhalt&&inhalt.aenderungen)||[],
            mail:(inhalt&&inhalt.mail)||null};
  }

  /* ---------- aktuellen Bürostand besorgen ---------- */
  async function bueroStaende(caseIds,warnungen){
    var raus={};
    if(window.__appMode==='online'&&typeof window.__adCaseEntries==='function'){
      var liste=await window.__adCaseEntries(warnungen)||[];
      liste.forEach(function(e){ if(e&&e.caseId)raus[String(e.caseId)]=(e.state&&e.state.caseData)||{}; });
    }else{
      (window.caseRegistry||[]).forEach(function(e){
        if(e&&e.id)raus[String(e.id)]=(e.state&&e.state.caseData)||{};
      });
    }
    caseIds.forEach(function(id){
      if(id!=='__buero'&&!raus[id])warnungen.push('Der Fall mit der Kennung '+id+' ist im Büro nicht (mehr) vorhanden.');
    });
    return raus;
  }

  /* ---------- Zeilen bauen ---------- */
  var SICHT=null;
  var AD_ANSICHT='menschlich';

  async function adApi(url,opt){
    var r=await fetch(url,Object.assign({credentials:'same-origin'},opt||{}));
    var d;
    try{d=await r.json();}
    catch(_e){throw new Error('Ungültige Serverantwort (HTTP '+r.status+'). Bitte Verbindung und Anmeldung prüfen.');}
    if(!r.ok)throw new Error((d&&d.error)||('HTTP '+r.status));
    return d;
  }
  async function adLedgerLoad(){
    var d,l;
    try{
      d=await adApi('/api/office-json/aussendienst_ledger');
      l=(d&&d.data)||{};
    }catch(e){
      /* v184: Grund mitfuehren. Vorher wurde JEDER Lesefehler still zu einem abgeschalteten
         Gedaechtnis - man arbeitete ohne Wiedererkennung, ohne es zu merken. */
      l={applied:{},rejected:{},proposed:{},__fallback:true,__grund:(e&&e.message)||String(e)};
    }
    if(!l.applied)l.applied={};
    if(!l.rejected)l.rejected={};
    if(!l.proposed)l.proposed={};
    return l;
  }
  async function adLedgerSave(l){
    if(!l||l.__fallback)return;
    await adApi('/api/office-json/aussendienst_ledger',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:l})});
  }
  function ledgerText(state){
    return state==='applied'?'Bereits umgesetzt'
      :state==='rejected'?'Bereits abgelehnt'
      :state==='proposed'?'Schon vorgeschlagen':'';
  }
  async function ledgerAnnotieren(sicht){
    if(!sicht||!Array.isArray(sicht.zeilen)||!sicht.zeilen.length)return;
    var ledger=await adLedgerLoad();
    var snapshotId=(sicht.kopf&&sicht.kopf.snapshotId)||'';
    var now=new Date().toISOString(), neu=false;
    sicht.zeilen.forEach(function(z){
      if(!z.changeId)return;
      if(window.__ad.ledgerEntry(ledger,'applied',snapshotId,z)){
        z.ledgerState='applied';
        z.wahl=false;
        if(kanon(z.buero)===kanon(z.unterwegs)){
          z.status='gleich'; z.empfehlung='Bereits umgesetzt';
        }else{
          z.status='konflikt'; z.empfehlung='Bereits umgesetzt, Büro inzwischen anders';
        }
      }else if(window.__ad.ledgerEntry(ledger,'rejected',snapshotId,z)){
        z.ledgerState='rejected';
        z.wahl=false; z.empfehlung='Bereits abgelehnt';
      }else if(window.__ad.ledgerEntry(ledger,'proposed',snapshotId,z)){
        z.ledgerState='proposed';
      }else{
        ledger.proposed[window.__ad.ledgerKey(snapshotId,z)]={at:now,snapshotId:snapshotId,caseId:z.caseId,addr:z.addr,label:z.label||''};
        neu=true;
      }
    });
    /* v184: Der Schreibversuch ist NEBENSACHE - er merkt sich nur, was schon vorgeschlagen
       wurde. Vorher verliess sein Wurf ledgerAnnotieren, zeichnenAbgleich() wurde nie
       erreicht, und die ganze Rueckgabe blieb wortlos stehen. */
    if(ledger.__fallback&&ledger.__grund)hinweis(sicht,'Das Gedächtnis für bereits vorgeschlagene Änderungen konnte nicht gelesen werden ('+ledger.__grund+'). Der Abgleich unten stimmt; früher übernommene oder abgelehnte Zeilen werden aber nicht als solche erkannt.');
    if(neu){
      try{ await adLedgerSave(ledger); }
      catch(e){
        hinweis(sicht,'Das Gedächtnis für bereits vorgeschlagene Änderungen konnte nicht gespeichert werden ('+((e&&e.message)||e)+'). Der Abgleich unten stimmt und lässt sich übernehmen; beim nächsten Einlesen derselben Datei erscheinen dieselben Zeilen aber erneut als neu.');
      }
    }
  }
  /* v184: Hinweise landen in derselben Liste, die zeichnenAbgleich() oben ausgibt. */
  function hinweis(sicht,text){
    try{ if(!sicht)return; if(!Array.isArray(sicht.warnungen))sicht.warnungen=[];
         if(sicht.warnungen.indexOf(text)<0)sicht.warnungen.push(text); }catch(_e){}
  }
  /* v184-ENDE */

  async function auswerten(datei){
    var warnungen=[];
    var r=await dateiLesen(datei);
    /* Ein leerer Änderungsteil heißt NICHT leere Datei — der Postausgang zählt eigenständig. */
	    var postN=((r.mail||{}).postausgang||[]).length+((r.mail||{}).entwuerfe||[]).length;
	    if(!r.aenderungen.length&&!postN)
	      return {kopf:r.kopf,zeilen:[],mail:r.mail,warnungen:['Die Datei enthält keine Änderungen.']};
    if(!r.aenderungen.length)return {kopf:r.kopf,zeilen:[],mail:r.mail,warnungen:[]};

    var ids={}; r.aenderungen.forEach(function(a){ids[a.caseId]=1;});
    var staende=await bueroStaende(Object.keys(ids),warnungen);

    /* Bürostände EINMAL flachklopfen statt je Zeile - sonst wird das bei
       hunderten Änderungen unnötig langsam. */
    var flach={};
    Object.keys(staende).forEach(function(id){ flach[id]=window.__ad.flatten(staende[id]); });
    if(ids['__buero']){
      /* Online den ECHTEN Bürostand holen; `window.bueroLocal` ist dort leer. */
      var bJetzt=null;
      if(window.__appMode==='online'&&typeof window.__adBueroJetzt==='function'){
        try{ bJetzt=await window.__adBueroJetzt(); }
        catch(e){ warnungen.push('Der aktuelle Bürostand konnte nicht geladen werden ('
                  +((e&&e.message)||e)+') - die Spalte „Büro jetzt" ist deshalb unzuverlässig.'); }
      }
      flach['__buero']=window.__ad.flatten(bJetzt||window.bueroLocal||{});
    }

    var zeilen=r.aenderungen.map(function(a,i){
      var f=flach[a.caseId];
      var vorhanden=f&&Object.prototype.hasOwnProperty.call(f,a.addr);
      var bueroWert=vorhanden?f[a.addr]:undefined;
      var b=bewerte(a.from,bueroWert,a.to,a.kind);
      var teile=window.__ad.parse(a.addr);
      return {i:i,caseId:a.caseId,label:a.label||a.caseId,addr:a.addr,kind:a.kind,
              feld:teile.field||teile.list,liste:teile.list,schluessel:teile.key||'',
              basis:a.from,buero:bueroWert,unterwegs:a.to,
              status:b.status,empfehlung:b.text,wahl:b.wahl,changeId:a.id,
              unbekannt:!f};
    });
    return {kopf:r.kopf,zeilen:zeilen,mail:r.mail,warnungen:warnungen};
  }

  /* ---------- Oberfläche ---------- */
  function importSektionHTML(){
    return '<div class="ad-sekt" id="adImportSekt"><div class="ad-sekt-kopf"><h4>Rückgabe aus dem Außendienst einlesen</h4></div>'
      +'<p class="ad-hint">Die <b>Außendienstdatei (.html)</b> ist die Arbeitsdatei für unterwegs und kann hier nicht zurückgeladen werden. '
      +'Öffne sie unterwegs und speichere dort über <b>„Zwischenstand sichern“</b> die Rückgabe-Datei (<code>.json</code>). '
      +'Diese enthält die Änderungen und wird vor dem Übernehmen zunächst geprüft.</p>'
     +'<label class="btn light" style="cursor:pointer">Rückgabe-Datei (.json) wählen …'
     +'<input type="file" accept=".json,application/json" style="display:none" onchange="window.__adImport(this)"></label>'
      +'<div id="adImportMeldung" class="ad-hint"></div></div>';
  }

  window.__adImport=async function(input){
    var datei=input&&input.files&&input.files[0]; if(!datei)return;
    var m=document.getElementById('adImportMeldung');
    if(m)m.textContent='Datei wird gelesen …';
    try{
      SICHT=await auswerten(datei);
      SICHT.dateiname=datei.name;
      await ledgerAnnotieren(SICHT);
      zeichnenAbgleich();
    }catch(e){
      if(m)m.innerHTML='<span style="color:#b4432c"><b>Einlesen fehlgeschlagen:</b> '+esc(e&&e.message||e)+'</span>';
    }
    try{input.value='';}catch(_e){}
  };

  function zaehle(){
    var n={gesamt:SICHT.zeilen.length,gewaehlt:0,konflikt:0,gleich:0,applied:0,rejected:0,proposed:0};
    SICHT.zeilen.forEach(function(z){
      if(z.wahl)n.gewaehlt++;
      if(z.status==='konflikt')n.konflikt++;
      if(z.status==='gleich')n.gleich++;
      if(z.ledgerState==='applied')n.applied++;
      if(z.ledgerState==='rejected')n.rejected++;
      if(z.ledgerState==='proposed')n.proposed++;
    });
    return n;
  }

  var AD_ROOT_LABELS={
    person:'Stammdaten',care:'Betreuung',budget:'Finanzen',health:'Gesundheit',
    insurance:'Versicherung',housing:'Wohnen',legal:'Rechtliches',assets:'Vermögen',
    family:'Familie',work:'Arbeit',settings:'Einstellungen'
  };
  var AD_LIST_LABELS={
    documentationEntries:'Falldokumentation',contacts:'Kontakte',fristen:'Fristen',
    deadlines:'Fristen',tasks:'Aufgaben',taskEntries:'Aufgaben',calendar:'Kalender',
    calendarEntries:'Kalender',appointments:'Kalender',benefits:'Leistungen',
    banks:'Bankverbindungen',handkasse:'Handkasse',debts:'Schulden',
    schuldenregulierung:'Schuldenregulierung',qualificationEntries:'Qualifikationen',
    qualifications:'Qualifikationen',contactMonitor:'Kontaktmonitor',
    approvals:'Betreuungsgerichtliche Genehmigungen',permissions:'Berechtigungen',
    invoices:'Ausgangsrechnungen',trips:'Fahrtkostennachweis'
  };
  var AD_FIELD_LABELS={
    birthName:'Geburtsname',firstName:'Vorname',lastName:'Nachname',title:'Titel',
    address:'Adresse',street:'Straße',streetOnly:'Straße',house:'Hausnummer',
    houseNumber:'Hausnummer',zip:'PLZ',postalCode:'PLZ',city:'Ort',phone:'Telefon',
    mobile:'Mobil',email:'E-Mail',date:'Datum',detail:'Details',freeDetail:'Freitext',
    actorGroup:'Personengruppe',contactType:'Kontaktart',status:'Status',note:'Notiz',
    subject:'Betreff',description:'Beschreibung',amount:'Betrag',account:'Konto',
    recipient:'Empfänger/Sender',purpose:'Zweck',courtName:'Gericht',
    court:'Gericht',fileNumber:'Aktenzeichen',caseNumber:'Aktenzeichen',
    role:'Rolle',active:'Aktiv',start:'Beginn',end:'Ende',dueDate:'Fälligkeit'
  };
  function menschenwort(s){
    s=String(s||'');
    if(!s)return 'Feld';
    if(AD_FIELD_LABELS[s])return AD_FIELD_LABELS[s];
    return s.replace(/[_-]+/g,' ')
      .replace(/([a-z])([A-Z])/g,'$1 $2')
      .replace(/\b\w/g,function(c){return c.toUpperCase();});
  }
  function pfadLabel(z){
    var teile=String(z.addr||'').split('.');
    var letzte=z.feld||teile[teile.length-1]||z.addr;
    if(AD_FIELD_LABELS[z.addr])return AD_FIELD_LABELS[z.addr];
    return menschenwort(letzte);
  }
  function bereichLabel(z){
    if(z.caseId==='__buero')return 'Bürodaten';
    if(z.liste)return AD_LIST_LABELS[z.liste]||menschenwort(z.liste);
    var root=String(z.addr||'').split('.')[0];
    return AD_ROOT_LABELS[root]||'Falldaten';
  }
  function eintragLabel(z){
    if(!z.liste)return '';
    var basis=AD_LIST_LABELS[z.liste]||menschenwort(z.liste);
    if(z.schluessel)return basis+' · Eintrag '+kurz(z.schluessel);
    return basis;
  }
  function aenderungsTitel(z){
    var feld=pfadLabel(z);
    if(z.liste&&z.feld===z.liste){
      feld=(AD_LIST_LABELS[z.liste]||menschenwort(z.liste))+'-Eintrag';
    }
    if(z.kind==='add')return feld+' neu angelegt';
    if(z.kind==='del')return feld+' gelöscht';
    return feld+' geändert';
  }
  function clusterKey(z){
    if(z.liste)return z.caseId+'|liste|'+z.liste+'|'+(z.schluessel||'__neu')+'|'+(z.kind||'set');
    var p=String(z.addr||'').split('.');
    if(p[0]==='person'){
      if(/^(street|streetOnly|house|houseNumber|address|zip|postalCode|city|country|email|phone|mobile|fax)$/i.test(p[1]||''))return z.caseId+'|person|anschrift';
      if(/^(title|firstName|lastName|birthName|birthDate|gender|birthPlace|birthCountry|nationality|religion)$/i.test(p[1]||''))return z.caseId+'|person|identitaet';
    }
    return z.caseId+'|scalar|'+(p[0]||z.addr)+'|'+(p[1]||z.addr);
  }
  function clusterTitel(rows){
    var z=rows[0];
    if(rows.length===1)return aenderungsTitel(z);
    if(z.liste){
      var name=AD_LIST_LABELS[z.liste]||menschenwort(z.liste);
      if(rows.some(function(r){return r.kind==='add';}))return name+'-Eintrag neu angelegt';
      if(rows.every(function(r){return r.kind==='del';}))return name+'-Eintrag gelöscht';
      return name+'-Eintrag geändert';
    }
    var key=clusterKey(z);
    if(/\|person\|anschrift$/.test(key))return 'Kontakt und Anschrift geändert';
    if(/\|person\|identitaet$/.test(key))return 'Person und Identität geändert';
    return bereichLabel(z)+' geändert';
  }
  function clusterMeta(rows){
    var z=rows[0], meta=bereichLabel(z);
    if(z.liste&&z.schluessel)meta+=' · Eintrag '+kurz(z.schluessel);
    return meta;
  }
  function clusterStatus(rows){
    if(rows.some(function(r){return r.status==='konflikt';}))return 'konflikt';
    if(rows.every(function(r){return r.status==='gleich';}))return 'gleich';
    if(rows.some(function(r){return r.status==='loeschen';}))return 'loeschen';
    return 'uebernehmen';
  }
  function clusterEmpfehlung(rows){
    if(rows.some(function(r){return r.status==='konflikt';}))return 'Bitte entscheiden';
    if(rows.every(function(r){return r.ledgerState==='applied';}))return 'Bereits umgesetzt';
    if(rows.every(function(r){return r.ledgerState==='rejected';}))return 'Bereits abgelehnt';
    if(rows.every(function(r){return r.status==='gleich';}))return 'Schon im Büro';
    if(rows.some(function(r){return r.kind==='del';}))return 'Übernehmen / Löschen';
    return 'Übernehmen';
  }
  function wertBlock(label,wert,klasse){
    return '<div class="ad-human-value '+(klasse||'')+'"><span>'+esc(label)+'</span><strong>'+esc(kurz(wert))+'</strong></div>';
  }
  function ledgerBadge(z){
    var t=ledgerText(z.ledgerState);
    return t?'<span class="ad-ledger ad-ledger-'+z.ledgerState+'">'+esc(t)+'</span>':'';
  }
  function checkboxSync(i,an){
    document.querySelectorAll('[data-ad-z="'+i+'"],[data-ad-human-z="'+i+'"]').forEach(function(el){el.checked=!!an;});
  }

  function ansichtSchalter(){
    return '<div class="ad-viewbar">'
      + '<div class="ad-viewseg" role="tablist" aria-label="Ansicht">'
      + '<button type="button" class="'+(AD_ANSICHT==='menschlich'?'active':'')+'" onclick="window.__adAnsicht(&quot;menschlich&quot;)">Verständlich</button>'
      + '<button type="button" class="'+(AD_ANSICHT==='technik'?'active':'')+'" onclick="window.__adAnsicht(&quot;technik&quot;)">Technisch</button>'
      + '</div>'
      + '<div class="ad-viewhint">'+(AD_ANSICHT==='menschlich'
          ?'Nach Fall gruppiert, mit Klartext und Vorher/Neu-Werten.'
          :'Technische Feldadressen für Kontrolle und Fehlersuche.')+'</div>'
      + '</div>';
  }

  function technischeTabelle(gruppen){
    var h='';
    Object.keys(gruppen).forEach(function(cid){
      var g=gruppen[cid];
      h+='<div class="ad-gruppe"><div class="ad-gruppe-kopf">'+esc(g[0].label)+' <small>'+g.length+' Änderung'+(g.length===1?'':'en')+'</small></div>';
      h+='<table class="ad-tab"><thead><tr><th class="ad-c-hk"></th><th>Feld</th><th>Ausgangsstand</th><th>Büro jetzt</th><th>Unterwegs</th><th>Empfehlung</th></tr></thead><tbody>';
      g.forEach(function(z){
        h+='<tr class="ad-r-'+z.status+'">'
         + '<td class="ad-c-hk"><input type="checkbox" data-ad-z="'+z.i+'"'+(z.wahl?' checked':'')+' onchange="window.__adWahl('+z.i+',this.checked)"></td>'
         + '<td class="ad-c-feld"><span class="ad-feldname">'+esc(z.feld)+'</span>'
         /* Ohne den Eintragsschlüssel stand in 18 Zeilen nur „active/baseline/caseId …" unter
            demselben Listennamen — man konnte nicht erkennen, WELCHER Eintrag gemeint war. */
         + (z.liste?'<span class="ad-feldpfad">'+esc(z.liste)
              +(z.schluessel?' · '+esc(kurz(z.schluessel)):'')+'</span>':'')
         + (z.kind==='add'?'<span class="ad-badge neu">neu</span>':'')
         + (z.kind==='del'?'<span class="ad-badge weg">gelöscht</span>':'')
         + ledgerBadge(z)+'</td>'
         + '<td class="ad-c-wert">'+esc(kurz(z.basis))+'</td>'
         + '<td class="ad-c-wert'+(z.status==='konflikt'?' ad-w-konflikt':'')+'">'+esc(kurz(z.buero))+'</td>'
         + '<td class="ad-c-wert ad-w-neu">'+esc(kurz(z.unterwegs))+'</td>'
         + '<td class="ad-c-emp"><span class="ad-emp ad-emp-'+z.status+'">'+esc(z.empfehlung)+'</span></td>'
         + '</tr>';
      });
      h+='</tbody></table></div>';
    });
    return h;
  }

  function menschlicheListe(gruppen){
    var h='<div class="ad-human">';
    Object.keys(gruppen).forEach(function(cid){
      var g=gruppen[cid];
      var gew=g.filter(function(z){return z.wahl;}).length;
      h+='<section class="ad-human-case"><div class="ad-human-casehead">'
      +'<div><h4>'+esc(g[0].label)+'</h4><span>'+g.length+' Änderung'+(g.length===1?'':'en')+(gew?' · '+gew+' ausgewählt':'')+'</span></div>'
        +(g.some(function(z){return z.status==='konflikt';})?'<strong class="ad-human-alert">Konflikt</strong>':'')
        +'</div><div class="ad-human-list">';
      var buckets={};
      g.forEach(function(z){(buckets[clusterKey(z)]=buckets[clusterKey(z)]||[]).push(z);});
      Object.keys(buckets).forEach(function(k){
        var rows=buckets[k], st=clusterStatus(rows);
        h+='<article class="ad-human-change ad-human-'+st+'">'
          +'<div class="ad-human-main ad-human-main-full"><div class="ad-human-rowtop">'
          +'<div><div class="ad-human-title">'+esc(clusterTitel(rows))+'</div>'
          +'<div class="ad-human-meta">'+esc(clusterMeta(rows))+(rows.length>1?'<span>'+rows.length+' Felder</span>':'')+'</div></div>'
          +'<span class="ad-emp ad-emp-'+st+'">'+esc(clusterEmpfehlung(rows))+'</span></div>';
        rows.forEach(function(z){
          var bueroIstAnders=kanon(z.basis)!==kanon(z.buero);
          h+='<div class="ad-human-field">'
            +'<div class="ad-human-fieldhead"><input type="checkbox" data-ad-human-z="'+z.i+'"'+(z.wahl?' checked':'')+' onchange="window.__adWahl('+z.i+',this.checked)">'
            +'<strong>'+esc(pfadLabel(z))+'</strong>'+ledgerBadge(z)+'</div>'
            +'<div class="ad-human-values">'
            +wertBlock('Vorher',z.basis,'old')
            +(bueroIstAnders?wertBlock('Büro jetzt',z.buero,z.status==='konflikt'?'conflict':'office'):'')
            +wertBlock(z.kind==='del'?'Danach':'Neu',z.unterwegs,'new')
            +'</div></div>';
        });
        h+='</div></article>';
      });
      h+='</div></section>';
    });
    return h+'</div>';
  }

  function zeichnenAbgleich(){
    var b=document.getElementById('modalBody'); if(!b)return;
    document.getElementById('modalTitle').textContent='Außendienst – Änderungen prüfen';
    var n=zaehle();
    var h='<div class="ad-dialog">';

    h+='<p class="ad-intro">Aus <b>'+esc(SICHT.dateiname||'Rückgabedatei')+'</b>'
     + (SICHT.kopf.zurueck?' · zurückgegeben am '+esc(String(SICHT.kopf.zurueck).slice(0,10).split('-').reverse().join('.')):'')
     + (SICHT.kopf.snapshotId?' · Kennung '+esc(SICHT.kopf.snapshotId):'')+'</p>';

    if((SICHT.warnungen||[]).length)
      h+='<div class="ad-warn"><b>Hinweise:</b><ul>'+SICHT.warnungen.map(function(w){return '<li>'+esc(w)+'</li>';}).join('')+'</ul></div>';

    h+='<div class="ad-bilanz">'
     + '<span class="ad-pill ok">'+n.gewaehlt+' vorausgewählt</span>'
     + (n.konflikt?'<span class="ad-pill konflikt">'+n.konflikt+' Konflikt'+(n.konflikt===1?'':'e')+'</span>':'')
     + (n.gleich?'<span class="ad-pill neutral">'+n.gleich+' schon im Büro</span>':'')
     + (n.applied?'<span class="ad-pill ok">'+n.applied+' bereits umgesetzt</span>':'')
     + (n.rejected?'<span class="ad-pill konflikt">'+n.rejected+' bereits abgelehnt</span>':'')
     + (n.proposed?'<span class="ad-pill neutral">'+n.proposed+' schon vorgeschlagen</span>':'')
     + '<span class="ad-pill neutral">'+n.gesamt+' insgesamt</span></div>';

    /* --- Postausgang ---
       Steht VOR der Änderungstabelle und vor deren Leer-Abbruch: Unterwegs geschriebene Mails
       sind das Einzige, was noch gar nicht passiert ist. Wer sie übersieht, verschickt sie nie. */
	    var pa=((SICHT.mail||{}).postausgang)||[];
	    var drafts=((SICHT.mail||{}).entwuerfe)||[];
	    if(pa.length||drafts.length){
	      h+='<div class="ad-gruppe"><div class="ad-gruppe-kopf">Postausgang aus dem Außendienst '
	       + '<small>'+(pa.length+drafts.length)+' Nachricht'+((pa.length+drafts.length)===1?'':'en')+' – noch nicht versendet</small></div>';
	      h+='<table class="ad-tab"><thead><tr><th>Betreff</th><th>An</th><th>Verfasst</th></tr></thead><tbody>';
	      h+=pa.concat(drafts).map(function(m){
	        var an=[].concat(m.to||[]).map(function(a){return typeof a==='string'?a:(a&&(a.address||a.name)||'');}).join(', ');
	        return '<tr><td><span class="ad-feldname">'+esc(m.subject||'(ohne Betreff)')+'</span></td>'
	             + '<td class="ad-c-wert">'+esc(an||'—')+'</td>'
             + '<td class="ad-c-emp">'+esc(String(m.angelegtAm||'').slice(0,16).replace('T',' '))+'</td></tr>';
      }).join('');
      h+='</tbody></table></div>';
	      h+='<p class="ad-hint ad-hint-warn">Diese Nachrichten werden beim Übernehmen im Büro als '
	       + '<b>Postausgang/Entwurf</b> abgelegt. Sie werden nicht automatisch verschickt; bitte im E-Mail-Bereich prüfen und senden.</p>';
	    }

	    if(!SICHT.zeilen.length){
	      h+='<p class="ad-hint">'+((pa.length||drafts.length)?'Sonst nichts zu vergleichen.':'Nichts zu vergleichen.')+'</p>';
	      if(pa.length||drafts.length)
	        h+='<div class="ad-fuss"><div id="adApplyMsg" class="ad-fortschritt"></div>'
	         + '<button type="button" class="btn" onclick="window.__adApplySelected&&window.__adApplySelected()">Mail-Rückgabe übernehmen</button></div>';
	      h+='</div>';
	      b.innerHTML=h;return;
	    }

    h+='<div class="ad-links" style="margin:0 0 8px">'
     + '<button type="button" class="ad-txtlink" onclick="window.__adWahlAlle(true)">Alle auswählen</button>'
     + '<button type="button" class="ad-txtlink" onclick="window.__adWahlAlle(false)">Alle abwählen</button>'
     + '<button type="button" class="ad-txtlink" onclick="window.__adWahlEmpfehlung()">Empfehlung wiederherstellen</button></div>';
    h+=ansichtSchalter();

    /* nach Fall gruppieren */
    var gruppen={};
    SICHT.zeilen.forEach(function(z){ (gruppen[z.caseId]=gruppen[z.caseId]||[]).push(z); });
    h+=(AD_ANSICHT==='technik'?technischeTabelle(gruppen):menschlicheListe(gruppen));

    h+='<div class="ad-sekt" style="margin-top:14px"><p class="ad-hint ad-hint-warn">'
     + '<b>Schreiben revalidiert jede Zeile frisch.</b> Was im Büro seit dem Anzeigen erneut geändert wurde, '
     + 'springt zurück in die Tabelle und wird nicht überschrieben.</p>'
     + '<div class="ad-fuss"><div id="adApplyMsg" class="ad-fortschritt"></div>'
     + '<button type="button" class="btn" onclick="window.__adApplySelected&&window.__adApplySelected()">Ausgewählte Änderungen übernehmen</button></div></div>';
    h+='</div>';
    b.innerHTML=h;
  }

  window.__adWahl=function(i,an){ if(SICHT&&SICHT.zeilen[i])SICHT.zeilen[i].wahl=!!an; checkboxSync(i,an); aktualisiereBilanz(); };
  window.__adWahlAlle=function(an){
    if(!SICHT)return;
    SICHT.zeilen.forEach(function(z){z.wahl=!!an;});
    document.querySelectorAll('[data-ad-z],[data-ad-human-z]').forEach(function(el){el.checked=!!an;});
    aktualisiereBilanz();
  };
  window.__adWahlEmpfehlung=function(){
    if(!SICHT)return;
    SICHT.zeilen.forEach(function(z){
      var b=bewerte(z.basis,z.buero,z.unterwegs,z.kind);
      z.wahl=b.wahl;
      checkboxSync(z.i,b.wahl);
    });
    aktualisiereBilanz();
  };
  function aktualisiereBilanz(){
    var n=zaehle(), el=document.querySelector('.ad-bilanz .ad-pill.ok');
    if(el)el.textContent=n.gewaehlt+' ausgewählt';
  }

  /* Für Etappe 5 und für die Prüfung erreichbar. */
  window.__adAbgleichStand=function(){return SICHT;};
  window.__adAuswerten=auswerten;
  window.__adAbgleichNeuZeichnen=zeichnenAbgleich;
  window.__adAnsicht=function(modus){
    AD_ANSICHT=modus==='technik'?'technik':'menschlich';
    if(SICHT)zeichnenAbgleich();
  };

  /* ---------- Import-Abschnitt an den Büro-Dialog hängen ---------- */
  var vorher=window.__adOpen;
  if(typeof vorher==='function'){
    window.__adOpen=async function(){
      var r=await vorher.apply(this,arguments);
      try{
        var b=document.getElementById('modalBody');
        var d=b&&b.querySelector('.ad-dialog');
        if(d&&!b.querySelector('#adImportSekt'))d.insertAdjacentHTML('beforeend',importSektionHTML());
      }catch(_e){}
      return r;
    };
  }
})();
